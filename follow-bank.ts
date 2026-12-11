// Banked window of Mixer A inputs on the primary and extender MIDI ports.
import { reserveMidiPorts } from './midi-port-ownership.ts';
import { auxMembers, auxPanState } from './aux-pan.ts';
import { bankForInput } from './selection-bank.ts';
import { expandViewLinks, parseNativeView, type NativeView } from './native-view.ts';
import { channelLabel, channelLabels } from './channel-label.ts';
import { GainStrip } from './gain-strip.ts';
import { fxSlots, matrixPatchLabel, matrixPatchLabels, sendRoute } from './send-route.ts';
import net from 'node:net';
import { createInterface } from 'node:readline';
import { spawn, fork, type ChildProcess } from 'node:child_process';
import { meterSegment } from './meter-scale.ts';
import { fileURLToPath } from 'node:url';
import { BankPan, panIndicator, panText } from './bank-pan.ts';
import { BankToggle } from './bank-toggle.ts';
import { BankGesture, SurfaceActivity } from './bank-gesture.ts';
import { DeskConnectionError, dbToPosition, openBankWriter, openSelectionFollower, openStudioDesk, positionToDb } from './fast-fader.ts';
import { faderLevelLabel, faderScale } from './scale.ts';

const [host, allocation, rawFirst, primary, xt, unity, mode = 'follow', domain = 'off', layer = 'main'] = process.argv.slice(2);
let first = Number(rawFirst);
if (!host || !allocation || !primary || !xt || primary === xt || !Number.isInteger(first) || first < 1 || (!['follow','live'].includes(mode) || !/^(off|[A-F])$/.test(domain) || !(layer==='main' || /^(aux|fx|mtx)[1-9]\d*$/.test(layer)) || process.argv.length>11))
    throw Error('Usage: node follow-bank.ts HOST ALLOCATION_ID FIRST_MIXER_A_INPUT MCU_PORT XT_PORT UNITY [follow|live] [off|A-F] [main|aux1]');
const portLocks = reserveMidiPorts([primary,xt], !!process.send && process.env.DMIX_INHERITED_MIDI_PORTS==='1');
let sendMode = layer !== 'main';
const studio = process.env.DMIX_STUDIO_LOCK === '1';
const streaming=studio && process.env.DMIX_STUDIO_STREAM==="1";
let activeView=streaming ? "hold" : layer;
let inputFirst=first;
let matrix = layer.startsWith('mtx');
if (matrix) first=1;
const scale = faderScale(Number(unity));
async function verifyAllocation() {
    const res = await fetch('http://'+host+'/api/setup', {signal:AbortSignal.timeout(3000),redirect:'error'});
    if (res.status>=500) throw new DeskConnectionError('Desk setup service unavailable');
    if (!res.ok) throw Error('Desk setup unavailable');
    const data = await res.json();
    const inputs = data.alloc?.instances?.[0]?.inputs;
    if (data.mode !== 'split' || data.allocIdentity !== allocation || !Number.isInteger(inputs) || first+15 > inputs)
        throw Error('Selected bank is outside the verified Mixer A allocation');
    const hasAux1=Number.isInteger(data.alloc.instances[0].aux) && data.alloc.instances[0].aux>=1;
    if (layer.startsWith('aux') && !hasAux1)
        throw Error('Aux 1 is outside the verified Mixer A allocation');
    return {inputs:inputs as number,hasAux1,alloc:data.alloc,route:(sendMode || hasAux1) ? sendRoute(layer==='main'?'aux1':layer,data.alloc) : undefined};
}
const retryExit = 75;
function connectionFailure(error: unknown) {
    return error instanceof DeskConnectionError ||
        (error instanceof Error && (error.name==='TimeoutError' || error.name==='AbortError')) ||
        (error instanceof TypeError && error.message==='fetch failed');
}
async function initialConnection<T>(open:()=>Promise<T>) {
    try { return await open(); }
    catch (error) {
        if (!connectionFailure(error)) throw error;
        console.error('Desk unavailable:',String(error));
        process.exit(retryExit);
    }
}
let {inputs:deskInputs,hasAux1,route,alloc}=await initialConnection(verifyAllocation);
const patchLabels = matrixPatchLabels(alloc);
let inputCount = matrix ? route!.count : deskInputs;
let prefix = route?.prefix ?? 'i';
let sendField = route?.field ?? 'aux.0';
let sendValue = sendField+'.value';
let sendMute = sendField+'.mute';
let stereoBus:number|undefined;
let auxTopology='';
const sendsOnly = sendMode && (studio || matrix);
const levelFields = sendsOnly ? [sendValue] : route ? ['mix',sendValue] : ['mix'];
let fields = sendsOnly ? [matrix ? 'src' : 'name',sendValue,sendMute] : studio ? ['name','mix','mute','solo','pan'] : ['name','mute','solo','pan',...levelFields,...(route ? [sendMute] : [])];
const resumeSelected=Number(process.env.DMIX_RESUME_SELECTED_INPUT);
let selected=Number.isInteger(resumeSelected) && resumeSelected>=1 && resumeSelected<=inputCount ? resumeSelected : 0;
const log = (s:string) => console.log(new Date().toISOString(),s);
const surfaceActivity=new SurfaceActivity();
type StripReadout='pan'|'level'|'destination';
const followGroups=streaming && process.env.DMIX_NATIVE_VIEWS==='1';
let group:NativeView|undefined;
let localAssignment:NativeView|undefined;
let requestedPage='hold';
const localViews=followGroups && process.platform==='win32';
let groupOffset=0;
let groupRevision=0;
const returnSlots=fxSlots(alloc.instances[0]);
function makeChannel(channel:number,address?:string) {
    const output=()=>address ? studioDesk!.writer(address.split('.')[0],sendField,address) : writer!;
    const failed = (reason:string) => stop('Mixer A input '+channel+': '+reason,
        reason.includes('Desk did not confirm') || reason.includes('Mixer disconnected') ? retryExit : 1);
    const gain=!address && activeView==='gain' && studioDesk ? new GainStrip(channel,studioDesk.state,studioDesk.writeGain,failed,surfaceActivity) : undefined;
    const mainGesture=new BankGesture(db=>output().write(channel,db,'mix'),failed,surfaceActivity);
    const auxGesture=new BankGesture(db=>output().write(channel,db,sendValue),failed,surfaceActivity);
    const mainMute=new BankToggle(value=>output().writeMute(channel,value),failed);
    const auxMute=new BankToggle(value=>output().writeSendMute(channel,value,sendField),failed);
    return {
        channel, address, gain, source:undefined as string|undefined, name:undefined as string|undefined, mainGesture, auxGesture,
        get gesture() { return gain?.gesture ?? (sendMode ? auxGesture : mainGesture); },
        get level() { return this.gesture.observedLevel; },
        pan:new BankPan(value => {
            if (stereoBus!==undefined) studioDesk!.writeAuxPan(channel,stereoBus,value);
            else output().writePan(channel,value);
        },failed),
        followsPan:undefined as boolean|undefined, sendPanValue:undefined as number|undefined, readout:undefined as StripReadout|undefined,
        mainMute, auxMute,
        get mute() { return sendMode ? auxMute : mainMute; },
        solo:new BankToggle(value => output().writeSolo(channel,value),failed),
        valueLabelTimer:undefined as ReturnType<typeof setTimeout>|undefined,
        lights:{mute:undefined, solo:undefined} as Record<'mute'|'solo',boolean|undefined>,
        lastSelected:undefined as boolean|undefined, lastLabel:'', lastMotor:-1, lastRing:-1,
    };
}
let channels = Array.from({length:inputCount},(_,i)=>makeChannel(i+1));
let mainLabels:string[]|undefined;
const labelReadoutMs=1500;
const holdLabelDelayMs=350;
let holdLabelTimer:ReturnType<typeof setTimeout>|undefined;
let holdLabelDue=false;
function showHeldView() {
    if (!midiReady || !holdLabelDue) return;
    for (let n=1;n<=16;n++) {
        displayValue(n-1,'');
        midi.stdin.write(n+' label Hold\n');
    }
}
function clearHeldViewLabel() {
    clearTimeout(holdLabelTimer);
    holdLabelTimer=undefined;
    holdLabelDue=false;
}
let displayedSend:string|undefined;
const sendLabelIntervalMs=500;
let destinationPhase=false;
let sendLabelClock:ReturnType<typeof setInterval>|undefined;
function displaySend(destination:string|undefined) {
    if (destination===displayedSend) return;
    displayedSend=destination;
    clearInterval(sendLabelClock);
    sendLabelClock=undefined;
    destinationPhase=destination!==undefined;
    if (destination) sendLabelClock=setInterval(()=>{
        destinationPhase=!destinationPhase;
        if (synced && midiReady && !stopped) strips.forEach((_,i)=>renderLabel(i,true));
    },sendLabelIntervalMs);
}
function mainLabel(channel:number) {
    mainLabels ??= channelLabels(channels);
    return mainLabels[channel-1];
}
const extras=new Map<string,ReturnType<typeof makeChannel>>();
function mappedStrips() {
    if (matrix || !group?.ids) return channels.slice(first-1,first+15);
    const mapped:typeof channels=[];
    group.ids.slice(groupOffset,groupOffset+16).forEach((id,index)=>{
        const input=/^i\.(0|[1-9]\d*)$/.exec(id);
        const strip=input ? channels[Number(input[1])] : extras.get(id);
        if (strip) mapped[index]=strip;
    });
    return mapped;
}
let strips = mappedStrips();
const enabled = channels.map(s=>s.channel);
let surfaceReady=false, stopped=false;
const followSelection=process.env.DMIX_FOLLOW_SELECTION==='1';
let pendingFollow:number|undefined;
let followRetry:ReturnType<typeof setTimeout>|undefined;
// Touches belong to physical strips, including during view changes that rebuild channels.
const touches=new Set<number>();
let touchEpoch=surfaceActivity.current();
function expireTouches() {
    const epoch=surfaceActivity.current();
    if (touchEpoch!==epoch) {touches.clear();touchEpoch=epoch;}
}
function followPendingInput() {
    if (pendingFollow===undefined || stopped || !surfaceReady || matrix || activeView==='hold') return;
    const next=bankForInput(first,pendingFollow,inputCount);
    if (next===first) {pendingFollow=undefined;return;}
    changeWindow(next,sendMode);
    if (first===next) pendingFollow=undefined;
    else followRetry ??= setTimeout(()=>{
        followRetry=undefined;
        followPendingInput();
    },30);
}
function receiveSelection(input:number) {
    if (followSelection && !group?.ids) pendingFollow=input;
    selectInput(input);
    followPendingInput();
}
let selectedExtra:string|undefined;
function selectInput(input:number, extra?:string) {
    if (stopped || (selected===input && selectedExtra===extra)) return;
    selected=input;
    selectedExtra=extra;
    if (!surfaceReady) return;
    strips.forEach((_,index)=>render(index));
    if (process.connected) process.send?.({first,selected,view:activeView});
    log(extra ? 'Selected '+extra : 'Selected Mixer A input '+selected);
}
const selection=domain==='off' || matrix ? undefined : {domain:domain.charCodeAt(0)-64, inputs:inputCount, receive:receiveSelection,
    receiveStrip:followGroups ? (address:string)=>{pendingFollow=undefined;selectInput(0,address);} : undefined};
let initialized=false;
const lost=(reason:string)=>{
    if (!initialized) {console.error(reason);process.exit(retryExit);}
    stop(reason,retryExit);
};
const routes=new Map<string,ReturnType<typeof sendRoute>>();
const studioKeys=new Set<string>();
if (streaming) {
    const a=alloc.instances[0];
    for (const [kind,count] of [['aux',a.aux],['fx',a.fxRev+a.fxDel+a.fxhr],['mtx',alloc.matrix===0?12:0]] as const)
        for (let n=1;n<=count;n++) {
            const key=kind+n,dest=sendRoute(key,alloc);
            routes.set(key,dest);
            for (let i=0;i<dest.count;i++)
                for (const suffix of kind==='aux' ? ['mute','value','pan','followpan'] : ['mute','value']) studioKeys.add(dest.prefix+'.'+i+'.'+dest.field+'.'+suffix);
        }
    for (let i=0;i<deskInputs;i++)
        for (const field of ['name','mix','mute','solo','pan','src','gtrk','trim']) studioKeys.add('i.'+i+'.'+field);
    for (let i=0;i<a.aux;i++) {
        studioKeys.add('a.'+i+'.linked');
        studioKeys.add('a.'+i+'.linkedLR');
    }
    if (routes.has('mtx1')) for (let i=0;i<routes.get('mtx1')!.count;i++) studioKeys.add('xi.'+i+'.src');
    studioKeys.add('settings.hostname');
    for (let i=0;i<32;i++) studioKeys.add('h.'+i+'.gain');
}
const studioDesk=streaming ? await initialConnection(()=>openStudioDesk(host,allocation,lost,studioKeys,(key,value)=>{
    if (initialized && localAssignment?.ids && /\.(?:linked|linkedLR)$/.test(key)) {
        const expanded=expandViewLinks(localAssignment,studioDesk!.state);
        if (JSON.stringify(expanded)!==JSON.stringify(group)) {
            group=expanded;groupOffset=0;
            applyView(group ? requestedPage : 'hold',true);
        }
    }
    if (!initialized || activeView==='hold') return;
    if (matrix && (/^i\.\d+\.name$/.test(key) || key==='settings.hostname')) {
        if (key!=='settings.hostname') refreshMatrixInputNames();
        strips.forEach((_,i)=>render(i));
    }
    const [family,idx,...parts]=key.split('.');
    if (stereoBus!==undefined) {
        if (family==='a' && (parts[0]==='linked' || parts[0]==='linkedLR')) {
            if (auxMembers(studioDesk!.state,stereoBus).join(',')!==auxTopology) applyView(activeView,true);
            return;
        }
        if (!auxTopology) return;
        if (family==='i' && (parts.join('.')==='pan' ||
            (parts[0]==='aux' && (parts[2]==='followpan' || parts[2]==='pan')))) {
            refreshAuxPan(Number(idx)+1);
            return;
        }
    }
    if (activeView==='gain') {
        for (const s of channels) {
            const input='i.'+(s.channel-1);
            const repatch=key===input+'.src' || key===input+'.gtrk' || key==='settings.hostname';
            if (!s.gain || (!repatch && s.gain.key!==key)) continue;
            s.gain.refresh(repatch);
            if (repatch) s.lastMotor=-1;
            const strip=strips.indexOf(s);
            if (strip>=0 && strip<16) {
                if (repatch) {clearTimeout(s.valueLabelTimer);s.valueLabelTimer=undefined;}
                render(strip);
            }
        }
    }
    const separator=key.indexOf('.');
    const addr=family==='m' ? family : family+'.'+idx;
    const extra=extras.get(addr);
    if (extra) observeValue(extra.channel,family==='m' ? key.slice(separator+1) : parts.join('.'),String(value),extra);
    if (family===prefix) observeValue(Number(idx)+1,parts.join('.'),String(value));
},mode==='live',selection,followGroups)) : undefined;
const manualWriter = !streaming && mode==='live' ? await initialConnection(()=>openBankWriter(host,allocation,lost,enabled,10,false,selection,levelFields,prefix)) : null;
let writer:typeof manualWriter|ReturnType<NonNullable<typeof studioDesk>['writer']>=manualWriter;
const closeSelection = !streaming && !writer && selection ? await initialConnection(()=>openSelectionFollower(host,allocation,lost,selection)) : undefined;
const midi = spawn(fileURLToPath(new URL(process.platform==='win32' ? './.build/midi-pipe.exe' : './.build/midi-pipe',import.meta.url)),[primary,xt],{stdio:['pipe','pipe','inherit',...portLocks]});
const desk = streaming ? undefined : net.createConnection(1703,host);
desk?.setNoDelay(true);
let midiReady=false, synced=false, lastReply=Date.now();
// The lower LCD row belongs to the physical strip across banks and layers.
const displayValues=Array<string|undefined>(16).fill(undefined);
function displayValue(i:number,text:string) {
    if (!streaming || displayValues[i]===text) return;
    midi.stdin.write((i+1)+' value '+text+'\n');
    displayValues[i]=text;
}
let generation=0;
let queuedLayer:boolean|undefined;
const bankButtons=new Set<number>();
let meters:ChildProcess|undefined;
let meterRetry:ReturnType<typeof setTimeout>|undefined;
const lastMeter=Array<number>(16).fill(-1);
function showMeters(samples:Record<string,number[]>) {
    if (!surfaceReady || stopped || midi.stdin.writableLength>1024) return;
    for (let i=0;i<16;i++) {
        const strip=strips[i];
        const family=strip?.address?.split('.')[0] ?? (matrix ? 'xi' : 'i');
        const level=meterSegment(strip ? samples[family]?.[strip.channel-1] ?? 0 : 0);
        // Refresh a steady nonzero signal because MCU meters decay automatically.
        if (level!==0 || lastMeter[i]!==0) midi.stdin.write((i+1)+' meter '+level+'\n');
        lastMeter[i]=level;
    }
}
function startMeters() {
    if (stopped || meters) return;
    const child=fork(fileURLToPath(new URL('./meter-feed.ts',import.meta.url)),[host,allocation,String(deskInputs)],{execArgv:[]});
    meters=child;
    child.on('message',samples=>{
        if (samples && typeof samples==='object') showMeters(samples as Record<string,number[]>);
    });
    child.on('error',error=>log('Meter worker: '+error.message));
    child.on('close',()=>{
        meters=undefined;
        if (stopped) return;
        showMeters({});
        meterRetry=setTimeout(startMeters,3000);
    });
}
function stop(reason:string, code=1) {
    if (stopped) return;
    stopped=true; clearHeldViewLabel(); displaySend(undefined); clearTimeout(followRetry); log(reason); clearInterval(watchdog);
    retireChannels(); manualWriter?.close(); studioDesk?.close(); closeSelection?.();
    clearTimeout(meterRetry); meters?.kill();
    desk?.destroy();
    if ((code===retryExit || studio) && midiReady && !midi.stdin.destroyed) {
        for (let n=1;n<=16;n++) {displayValue(n-1,'');midi.stdin.write(n+(studio?' label Hold\n':' label Offline\n'));}
    }
    midi.stdin.end();
    const reap=setTimeout(()=>midi.kill(),500);
    reap.unref();
    process.exitCode=code;
    if (process.connected) process.disconnect();
}
function showValueBriefly(i:number, readout:StripReadout) {
    const strip=strips[i];
    strip.readout=readout;
    clearTimeout(strip.valueLabelTimer);
    strip.valueLabelTimer=setTimeout(()=>{
        strip.valueLabelTimer=undefined;
        if (strips[i]===strip) render(i);
    },labelReadoutMs);
}
function renderLabel(i:number, periodic=false) {
    const s=strips[i];
    const gainLabel=s.gain?.writable && s.gesture.held ? s.gain.readout : s.gain?.channelReadout;
    const readout=s.valueLabelTimer!==undefined ? s.readout : undefined;
    let label: string;
    if (gainLabel !== undefined) {
        label = gainLabel;
    } else if (s.level!==undefined && (s.gesture.held || readout==='level')) {
        label=faderLevelLabel(s.level);
    } else if (readout==='pan' && stereoBus!==undefined && s.sendPanValue!==undefined) {
        label=panText(s.sendPanValue);
    } else if (sendMode && (destinationPhase || readout==='destination')) {
        label=route!.label;
    } else if (matrix) {
        label=matrixPatchLabel(s.source ?? '',patchLabels,studioDesk?.state.get('settings.hostname'));
    } else if (!sendMode && readout==='pan' && s.pan.value !== undefined) {
        label = panText(s.pan.value);
    } else {
        if (s.address) {
            const [family,index]=s.address.split('.');
            const fallback=family==='r' ? 'FX-R '+(returnSlots.indexOf(Number(index))+1) :
                family==='m' ? 'Main LR' : ({a:'Aux',s:'Sub',v:'DCA',x:'MTX',f:'FX'}[family] ?? family)+' '+(Number(index)+1);
            label=channelLabel(s.name || fallback,s.channel);
        } else label=mainLabel(s.channel);
    }
    if (label!==s.lastLabel) {
        midi.stdin.write((i+1)+(periodic?' cycle ':' label ')+label+'\n'); s.lastLabel=label;
    }
}
function render(i:number) {
    const s=strips[i];
    if (!synced || !midiReady || stopped || (!s.gain && s.level === undefined) || (!sendMode && s.name === undefined)) return;
    displayValue(i,s.gain?.readout ?? '');
    renderLabel(i);
    const selectedHere=!matrix && (s.address ? selectedExtra===s.address : selected===s.channel);
    if (s.lastSelected!==selectedHere) {
        midi.stdin.write((i+1)+' selected '+Number(selectedHere)+'\n'); s.lastSelected=selectedHere;
    }
    for (const button of ['mute','solo'] as const) {
        const value=sendMode && button==='solo' ? false : s[button].value;
        if (value!==s.lights[button]) {
            midi.stdin.write((i+1)+' '+button+' '+Number(value)+'\n'); s.lights[button]=value;
        }
    }
    if (s.gain || sendMode || s.pan.value !== undefined) {
        const pan=sendMode ? s.sendPanValue : s.pan.value;
        const ring=s.gain || pan===undefined ? 0 : panIndicator(pan);
        if (ring!==s.lastRing) {
            midi.stdin.write((i+1)+' ring '+ring+'\n'); s.lastRing=ring;
        }
    }
    expireTouches();
    if (touches.has(i) || s.gesture.blocksMotor) return;
    const pos=s.gain ? s.gain.position : scale.toSurface(dbToPosition(s.level!));
    if (pos!==s.lastMotor) {
        midi.stdin.write((i+1)+' position '+pos+'\n'); s.lastMotor=pos;
    }
}
function ready() {
    if (activeView==='hold' || (stereoBus!==undefined && !auxTopology) || !midiReady || synced || strips.some(s=>(!sendMode && s.name===undefined) || (!s.gain && s.level===undefined) || s.mute.value===undefined || (!sendMode && (s.solo.value===undefined || s.pan.value===undefined)))) return;
    displaySend(sendMode ? route!.label : undefined);
    const assignment=group?.ids && !matrix ? 'View '+(group.idx+1)+' (offset '+groupOffset+')' : (matrix?'matrix sources ':'inputs ')+first+'–'+(first+strips.length-1);
    synced=true; log('Following Mixer A '+assignment+' on MCU and XT. '+(activeView==='gain'?'Gain. ':sendMode ? route!.label+' sends. ' : '')+(writer ? 'Live.' : 'Read-only.'));
    strips.forEach((_,i)=>render(i));
    for (let n=1;n<=16;n++) {
        if (strips[n-1]) continue;
        displayValue(n-1,'');
        for (const command of ['label -','position 0','mute 0','solo 0','selected 0','ring 0','meter 0']) midi.stdin.write(n+' '+command+'\n');
    }
    midi.stdin.write('bank-ready '+(++generation)+'\n');
}

function changeWindow(next:number, nextAux:boolean, nextOffset=groupOffset) {
    if (!surfaceReady || (next===first && nextAux===sendMode && nextOffset===groupOffset) || (nextAux && !sendMode && !hasAux1)) return;
    expireTouches();
    if (touches.size || strips.some(s=>s.gesture.blocksMotor || s.mute.held || s.solo.held)) return;
    for (const s of strips) {
        if (!s) continue;
        clearTimeout(s.valueLabelTimer);
        s.valueLabelTimer=undefined;
    }
    sendMode=nextAux;
    first=next;
    groupOffset=nextOffset;
    strips=mappedStrips();
    synced=false;
    surfaceReady=false;
    lastMeter.fill(-1);
    for (const s of strips) {
        if (!s) continue;
        s.lastSelected=undefined; s.lastLabel=''; s.lastRing=-1; s.lastMotor=-1;
        s.lights.mute=undefined; s.lights.solo=undefined;
    }
    ready();
}

function retireChannels() {
    for (const s of [...channels,...extras.values()]) {
        s.gain?.gesture.close();s.mainGesture.close();s.auxGesture.close();s.mainMute.close();s.auxMute.close();
        s.solo.close();s.pan.close();clearTimeout(s.valueLabelTimer);
    }
}
let hydrating=false;
function refreshAuxPan(channel:number) {
    const strip=channels[channel-1];
    if (!strip || stereoBus===undefined) return;
    const state=auxPanState(studioDesk!.state,channel,stereoBus);
    const i=strips.indexOf(strip);
    const visible=i>=0 && i<strips.length;
    if (strip.followsPan!==state?.follow) {
        strip.pan.close();
        strip.followsPan=state?.follow;
        if (strip.readout==='pan') strip.readout=undefined;
    }
    const value=state?.value;
    strip.sendPanValue=value;
    if (value!==undefined) {
        if (visible && surfaceReady && strip.pan.value!==value) {
            showValueBriefly(i,'pan');
        }
        strip.pan.observe(value);
    }
    if (visible && surfaceReady) render(i);
}
function refreshMatrixInputNames() {
    const inputs=Array.from({length:deskInputs},(_,i)=>({
        channel:i+1,name:String(studioDesk!.state.get('i.'+i+'.name') ?? ''),
    }));
    channelLabels(inputs).forEach((label,i)=>patchLabels.set('i.'+i,label));
}
function applyView(view:string, force=false) {
    if (!studioDesk || stopped || (!force && view===activeView && initialized && view!=='hold')) return;
    const requestedView=view;
    if (view!=='main' && view!=='gain' && !routes.has(view)) view='hold';
    if (!matrix) inputFirst=first;
    surfaceReady=false;synced=false;generation++;bankButtons.clear();queuedLayer=undefined;
    retireChannels();
    extras.clear();
    activeView=view;
    route=routes.get(view);
    stereoBus=view.startsWith('aux') && route ? Number(route.field.slice(4)) : undefined;
    auxTopology=stereoBus===undefined ? '' : auxMembers(studioDesk.state,stereoBus).join(',');
    if (view==='hold' || (stereoBus!==undefined && !auxTopology)) {
        writer=null;
        displaySend(undefined);
        if (process.connected) process.send?.({heldView:requestedView});
        // Hold is already disarmed. Delay only the OLED change during page recognition.
        holdLabelTimer ??= setTimeout(()=>{
            holdLabelDue=true;
            showHeldView();
        },holdLabelDelayMs);
        return;
    }
    clearHeldViewLabel();
    sendMode=!!route;matrix=route?.prefix==='xi';prefix=route?.prefix ?? 'i';
    sendField=route?.field ?? 'aux.0';sendValue=sendField+'.value';sendMute=sendField+'.mute';
    fields=sendMode ? [matrix ? 'src' : 'name',sendValue,sendMute] : view==='gain' ? ['name','mute','solo','pan'] : ['name','mix','mute','solo','pan'];
    inputCount=route?.count ?? deskInputs;
    first=matrix ? 1 : inputFirst;
    expireTouches();
    if (!matrix && !group?.ids && pendingFollow!==undefined && touches.size===0) {
        first=bankForInput(first,pendingFollow,inputCount);
        pendingFollow=undefined;
    }
    writer=mode==='live' ? studioDesk.writer(prefix,sendField) : null;
    mainLabels=undefined;
    channels=Array.from({length:inputCount},(_,i)=>makeChannel(i+1));
    if (group?.ids && !matrix && view!=='gain') {
        for (const id of new Set(group.ids)) {
            if (!/^(?:[rafsxv]\.\d+|m)$/.test(id) || !fields.every(field=>studioDesk.state.has(id+'.'+field))) continue;
            // Return IDs are console-wide FX engine slots, including gaps in split mode.
            const index=Number(id.split('.')[1] ?? 0);
            if (id.startsWith('r.') && !returnSlots.includes(index)) continue;
            extras.set(id,makeChannel(index+1,id));
        }
    }
    strips=mappedStrips();
    lastMeter.fill(-1);
    if (matrix) {
        refreshMatrixInputNames();
        for (let n=1;n<=16;n++) midi.stdin.write(n+' meter 0\n');
    }
    hydrating=true;
    for (let i=0;i<inputCount;i++) for (const field of fields)
        observeValue(i+1,field,String(studioDesk.state.get(prefix+'.'+i+'.'+field)));
    if (stereoBus!==undefined) for (let n=1;n<=inputCount;n++) refreshAuxPan(n);
    for (const [id,strip] of extras) for (const field of fields)
        observeValue(strip.channel,field,String(studioDesk.state.get(id+'.'+field)),strip);
    hydrating=false;ready();
}
desk?.on('connect',()=>{
    desk.write(fields.map(field=>'+'+prefix+'.*.'+field+'\n').join(''));
});
if (desk) createInterface({input:desk}).on('line',line=>{
    const match=/^(i|xi)\.(\d+)\.([^=]+)=(.*)$/.exec(line);
    if (match && match[1]===prefix) observeValue(Number(match[2])+1,match[3],match[4]);
});
function observeValue(channel:number,field:string,raw:string,strip=channels[channel-1]) {
    if (stopped || !fields.includes(field)) return;
    if (!strip) return;
    const i=strips.indexOf(strip);
    const visible=i>=0 && i<16;
    lastReply=Date.now();
    if (field==='src' && matrix) {
        strip.source=raw;
    } else if (field==='name') {
        if (strip.name===raw) return;
        strip.name=raw;
        mainLabels=undefined;
        if (synced && !hydrating && !strip.gain) {
            strips.forEach((_,index)=>render(index));
            return;
        }
    }
    else if (field==='pan') {
        const pan=Number(raw);
        if (!raw.trim() || !Number.isFinite(pan) || pan<0 || pan>1) {stop('Invalid desk pan');return;}
        if (visible && !strip.gain && !sendMode && synced && strip.pan.value!==pan) showValueBriefly(i,'pan');
        strip.pan.observe(pan);
    }
    else if (field==='mute' || field===sendMute || field==='solo') {
        if (raw!=='0' && raw!=='1') {stop('Invalid desk '+field);return;}
        const toggle=field==='solo' ? strip.solo : field==='mute' ? strip.mainMute : strip.auxMute;
        toggle.observe(raw==='1');
    } else {
        const db=Number(raw);
        if (!raw.trim() || !Number.isFinite(db) || db < -200 || db > 10) {stop('Invalid desk level');return;}
        const gesture=field==='mix' ? strip.mainGesture : strip.auxGesture;
        if (gesture===strip.gesture && visible && synced && !hydrating && !gesture.held &&
            gesture.observedLevel!==undefined && gesture.observedLevel!==db) showValueBriefly(i,'level');
        gesture.observe(db);
        if (gesture!==strip.gesture) return;
    }
    if (visible && !hydrating) { ready(); render(i); }
}
createInterface({input:midi.stdout}).on('line',line=>{
    if (line==='ready') { midiReady=true; showHeldView(); ready(); return; }
    const [type,raw,value]=line.split(' ');
    if (stopped) return;
    if (type==='bank-ready') { surfaceReady=Number(raw)===generation;
        if (surfaceReady && activeView==='hold') surfaceReady=false;
        if (surfaceReady) strips.forEach((_,i)=>render(i));
        if (surfaceReady && queuedLayer!==undefined) {
            const requested=queuedLayer;
            queuedLayer=undefined;
            changeWindow(first,requested);
        }
        followPendingInput();
        if (surfaceReady && !meters && !meterRetry) startMeters();
        if (surfaceReady && process.connected) process.send?.({first,last:first+strips.length-1,groupNumber:matrix || !group?.ids ? undefined : group.idx+1,groupRevision,groupOffset,selected,view:activeView,layer:sendMode ? (layer==='main'?'aux1':layer) : 'main'});
        return; }
    if (type==='sent') {log(line);return;}
    surfaceActivity.input();
    if (type==='layer') {
        if (studio) { process.send?.({studioKey:raw}); return; }
        if (raw!=='main' && raw!=='aux1') return;
        if (!surfaceReady && generation>0) queuedLayer=raw==='aux1';
        else changeWindow(first,raw==='aux1');
        return;
    }
    if (['bank-down','bank-up','nudge-down','nudge-up'].includes(type)) {
        if (matrix) return;
        const direction=Number(raw);
        if (direction!==1 && direction!==-1) return;
        const offset=direction*(type.startsWith('bank-') ? 16 : 1);
        if (type.endsWith('-up')) bankButtons.delete(offset);
        else if (!bankButtons.has(offset)) { bankButtons.add(offset);
            if (group?.ids) changeWindow(first,sendMode,Math.max(0,Math.min(Math.max(0,group.ids.length-16),groupOffset+offset)));
            else changeWindow(Math.max(1,Math.min(inputCount-15,first+offset)),sendMode); }
        return;
    }
    const i=Number(raw)-1;
    if (!Number.isInteger(i) || i<0 || i>=16) return;
    if (type==='down' || type==='up') {
        expireTouches();
        if (type==='down' && touches.has(i)) return;
        if (type==='down') touches.add(i);
        else touches.delete(i);
    }
    const strip=strips[i];
    if (!strip) return;
    if (type==='select' && surfaceReady && !matrix) {
        log('S3 Select on strip '+(i+1)+' → '+(strip.address ?? 'Mixer A input '+strip.channel));
        pendingFollow=undefined;
        if (strip.address) {
            selectInput(0,strip.address);
            if (writer) studioDesk!.writer(strip.address.split('.')[0],sendField,strip.address).select(strip.channel);
        } else {
            selectInput(strip.channel);
            writer?.select(strip.channel);
        }
    }
    if (type==='encoder-press' && surfaceReady && !strip.gain &&
        (matrix ? strip.source!==undefined : sendMode ? strip.name!==undefined : strip.pan.value!==undefined)) {
        showValueBriefly(i,sendMode?'destination':'pan');
        render(i);
    }
    if (type==='pan' && !strip.address && studioDesk && stereoBus!==undefined && surfaceReady && writer) {
        const pan=auxPanState(studioDesk.state,strip.channel,stereoBus);
        if (pan && !pan.follow && pan.value!==undefined) strip.pan.turn(Number(value));
    }
    if (type==='pan' && !sendMode && surfaceReady && writer) {
        const gain=strip.gain;
        if (!gain) strip.pan.turn(Number(value));
        else if (gain.writable) {
            // Channels patched to the same preamp share one in-flight target.
            const shared=channels.filter(s=>s.gain?.key===gain.key);
            if (!shared.some(s=>s.gesture.held)) {
                const owner=shared.find(s=>s.gesture.blocksMotor)?.gain ?? gain;
                owner.turn(Number(value));
            }
        }
    }
    if (type==='mute-down') strip.mute.press(surfaceReady && !!writer);
    if (type==='mute-up') strip.mute.release();
    if (type==='solo-down') strip.solo.press(!sendMode && surfaceReady && !!writer);
    if (type==='solo-up') strip.solo.release();
    if (type==='down') {
        const gain=strip.gain;
        const gainAvailable=!gain || (gain.writable && !channels.some(s=>
            s!==strip && s.gain?.key===gain.key && s.gesture.blocksMotor));
        strip.gesture.down(surfaceReady && !!writer && gainAvailable);
        strip.lastMotor=-1;
        if (surfaceReady) render(i);
    }
    if (type==='position') {
        const pos=Number(value);
        if (Number.isInteger(pos) && pos>=0 && pos<=16383) {
            if (strip.gain) strip.gain.move(pos);
            else strip.gesture.move(positionToDb(scale.toMixer(pos)));
        }
    }
    if (type==='up') {
        if (!strip.gain && surfaceReady && strip.gesture.held) showValueBriefly(i,'level');
        strip.gesture.up();
        render(i);
    }
    if (type==='up' || type==='mute-up' || type==='solo-up') followPendingInput();
});
let checking=false;
const watchdog=setInterval(async ()=>{
    if (!streaming && Date.now()-lastReply > 12000) { stop('Desk readback timed out',retryExit); return; }
    if (stopped || checking) return;
    checking=true;
    try {
        if (midiReady) midi.stdin.write('ports-check\n');
        const allocationNow=await verifyAllocation();
        if (allocationNow.inputs!==deskInputs || allocationNow.hasAux1!==hasAux1) throw Error('Mixer A size changed');
        if (!stopped) desk?.write('?'+prefix+'.'+(first-1)+'.'+fields[0]+'\n');
    } catch (e) {stop(String(e),connectionFailure(e)?retryExit:1);}
    finally {checking=false;}
},4000);
desk?.on('error',e=>stop(String(e),retryExit)); desk?.on('close',()=>stop('Desk disconnected',retryExit));
midi.on('error',e=>stop(String(e))); midi.on('exit',code=>stop('MIDI helper exited ('+code+')',[3,4,6].includes(code ?? 0)?retryExit:1));
midi.stdin.on('error',(e:NodeJS.ErrnoException)=>stop(String(e),e.code==='EPIPE'?retryExit:1));
process.on('SIGTERM',()=>stop('Stopped',0)); process.on('SIGINT',()=>stop('Stopped',0));

if (process.connected) process.on('disconnect',()=>stop('Launcher closed',0));

initialized=true;
if (streaming && process.connected) {
    process.on('message',message=>{
        if (!message || typeof message!=='object' || !('view' in message) || typeof message.view!=='string') return;
        if (!followGroups) {applyView(message.view);return;}
        const assignment=parseNativeView('group' in message ? message.group : undefined);
        localAssignment=localViews ? assignment : undefined;
        requestedPage=message.view;
        const next=localAssignment ? expandViewLinks(localAssignment,studioDesk!.state) : assignment;
        const changed=JSON.stringify(next)!==JSON.stringify(group);
        if ('groupRevision' in message && typeof message.groupRevision==='number') groupRevision=message.groupRevision;
        if (changed) {
            const offset='groupOffset' in message ? message.groupOffset : 0;
            const last=Math.max(0,(next?.ids?.length ?? 0)-16);
            groupOffset=typeof offset==='number' && Number.isSafeInteger(offset) ? Math.max(0,Math.min(last,offset)) : 0;
            pendingFollow=undefined;
        }
        group=next;
        applyView(group || routes.get(message.view)?.prefix==='xi' ? message.view : 'hold',changed);
    });
    process.send?.('studio-ready');
}
