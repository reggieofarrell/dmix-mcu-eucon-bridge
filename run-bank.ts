// A fresh session rereads desk state and drops unconfirmed gestures after a disconnect.
import { reserveMidiPorts } from './midi-port-ownership.ts';
import { createInterface } from 'node:readline';
import { fork, spawn, type ChildProcess } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const worker = fileURLToPath(new URL('./follow-bank.ts',import.meta.url));
const configRoot=process.platform==='darwin' ? join(homedir(),'Library','Application Support') :
    process.env.APPDATA || process.env.XDG_CONFIG_HOME || join(homedir(),'.config');
const configFile=process.env.DMIX_BRIDGE_CONFIG || join(configRoot,'dMix Surface Bridge','connection.json');
let args=process.argv.slice(2);
const requestViews=args[0]==='--studio-views';
if (requestViews) args.shift();
const viewPreference=requestViews && (args[0]==='on' || args[0]==='off') ? args.shift()==='on' : undefined;
const preferenceFile=configFile+'.views.json';
if (viewPreference!==undefined) {
    if (args.length) throw Error('Usage: --studio-views on|off');
    mkdirSync(dirname(preferenceFile),{recursive:true});
    const temp=preferenceFile+'.'+process.pid+'.tmp';
    writeFileSync(temp,JSON.stringify({enabled:viewPreference})+'\n',{mode:0o600});
    renameSync(temp,preferenceFile);
    console.log('View following '+(viewPreference?'enabled':'disabled')+' for future Studio sessions.');
    process.exit(0);
}
let rememberViews=false;
try {rememberViews=JSON.parse(readFileSync(preferenceFile,'utf8')).enabled===true;}
catch (error) {if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error;}
let selected=0;
let followSelection=false;
const configureFollow=args[0]==='--follow-selection';
if (configureFollow && (args.length!==2 || !['on','off'].includes(args[1])))
    throw Error('Usage: run-follow-bank.sh --follow-selection on|off');
const savedLayer=args[0]==='--layer' ? args[1] : undefined;
if (args[0]==='--layer' && (args.length!==2 || !['main','aux1','studio'].includes(savedLayer!)))
    throw Error('Usage: run-follow-bank.sh --layer main|aux1|studio');
if (!args.length || savedLayer || configureFollow) {
    let stored;
    try { stored=JSON.parse(readFileSync(configFile,'utf8')); }
    catch { throw Error('No readable saved bridge configuration at '+configFile+'. Start once with the connection arguments.'); }
    if (stored.version!==1 || !Array.isArray(stored.args) || ![6,7,8,9].includes(stored.args.length) ||
        !stored.args.every((v:unknown)=>typeof v==='string')) throw Error('Invalid saved bridge configuration');
    followSelection=configureFollow ? args[1]==='on' : stored.followSelection===true;
    args=stored.args;
    if (configureFollow && followSelection && !/^[A-F]$/.test(args[7] ?? ''))
        throw Error('Choose a selection sync domain (A–F) before enabling follow-selection.');
    if (savedLayer) {
        args[6] ??= 'follow';
        args[7] ??= 'off';
        args[8] = savedLayer;
    }
    selected=Number.isInteger(stored.selected) ? stored.selected : 0;
}
if (!args[3] || !args[4] || args[3]===args[4]) throw Error('Select two distinct MIDI ports');
const portLocks = reserveMidiPorts([args[3],args[4]]);
let lastSaved='';
function saveConfig() {
    const json=JSON.stringify({version:1,args,selected,followSelection},null,2)+'\n';
    if (lastSaved===json) return;
    try {
        mkdirSync(dirname(configFile),{recursive:true});
        const temp=configFile+'.'+process.pid+'.tmp';
        writeFileSync(temp,json,{mode:0o600});
        renameSync(temp,configFile);
        lastSaved=json;
    } catch (error) { console.error('Could not save the bridge configuration:',String(error)); }
}
let session: ChildProcess | undefined;
let retry: ReturnType<typeof setTimeout> | undefined;
let waitMs = 500;
let stopping = false;

const studio=args[8]==='studio';
const windowsStudio=studio && process.platform==='win32';
const observerPath=fileURLToPath(new URL(windowsStudio?'./.build/studio-view.exe':'./.build/studio-view',import.meta.url));
const windowsLive=windowsStudio && args[6]==='live';
if (windowsStudio && !existsSync(observerPath))
    throw Error('Run Build Studio Reader.cmd in the Windows kit before starting Studio following.');
const nativeViews=studio && (requestViews || rememberViews);
const windowsViews=windowsStudio && nativeViews;
if ((requestViews && !studio) || (nativeViews && !windowsStudio && process.platform!=='darwin')) throw Error('Studio Views require a Studio configuration');
if (windowsViews && !existsSync(fileURLToPath(new URL('./.build/studio-view-settings.exe',import.meta.url))))
    throw Error('Run the Windows kit with studio-view-settings.exe installed to follow custom Views.');
let group:unknown=null;
let groupRevision=0;
let groupOffset=0;
let groupReader:ChildProcess|undefined;
function sendView() {
    if (workerReady && session?.connected) session.send({view:destination,group,groupRevision,groupOffset});
}
function setGroup(next:unknown) {
    if (JSON.stringify(next)!==JSON.stringify(group)) {
        groupRevision++;
        groupOffset=0;
    }
    group=next;
    sendView();
    if (!group && !stopping && !destination.startsWith('mtx')) status('Hold','Waiting for a Live dMix View recall');
}
function observeGroups() {
    const child=spawn('/usr/bin/python3',['-u',fileURLToPath(new URL('./studio-groups.py',import.meta.url)),args[0]],{stdio:['pipe','pipe','inherit']});
    groupReader=child;
    const reset=()=>setGroup(null);
    child.on('error',reset);
    child.on('close',reset);
    createInterface({input:child.stdout}).on('line',line=>{
        if (stopping) return;
        try {setGroup(JSON.parse(line));} catch {setGroup(null);}
        console.log(new Date().toISOString(),'Studio View group',JSON.stringify(group));
    });
}
let destination='hold';
let viewer:ChildProcess|undefined;
let heartbeat:ReturnType<typeof setInterval>|undefined;
// A new capture can take longer to open than an established 240 ms heartbeat.
const observerStartupMs=5000;
const observerHeartbeatMs=900;
let viewDeadline=0;
let viewRetry:ReturnType<typeof setTimeout>|undefined;
let workerReady=false;
const menu = process.env.DMIX_BRIDGE_MENU === '1' && process.platform === 'darwin'
    ? spawn(fileURLToPath(new URL('./.build/bridge-status', import.meta.url)), [], {stdio:['pipe','ignore','inherit']})
    : undefined;
menu?.on('error', error => console.error('Bridge status menu:', error.message));
menu?.stdin.on('error', () => {});
let lastStatus = '';
function status(title: string, detail: string) {
    const line = title + '\t' + detail + '\n';
    if (line === lastStatus) return;
    lastStatus = line;
    if (menu?.stdin.writable) menu.stdin.write(line);
}
function waitingForView(view: string) {
    if (view === 'hold') status('Hold', 'Waiting for a supported Live dMix view');
    else status('Syncing', 'Waiting for surface feedback');
}
function displayBank(view: string, first: number, last: number, groupNumber?:unknown, offset?:unknown) {
    const match = /^(aux|fx|mtx)(\d+)$/.exec(view);
    const label = match ? ({aux:'Aux', fx:'FX', mtx:'Matrix'}[match[1]] + ' ' + match[2]) :
        view === 'gain' ? 'Gain' : 'Main';
    const source = view.startsWith('mtx') ? 'matrix sources' : 'inputs';
    const area=typeof groupNumber==='number' ? 'View '+groupNumber+(Number(offset)>0 ? ' · offset '+offset : '') :
        'Mixer A '+source+' '+first+'–'+last;
    status(args[6] === 'live' ? 'Live' : 'Read-only', label+' · '+area);
}
function setDestination(view:string) {
    if (view===destination || stopping) return;
    destination=view;
    console.log(new Date().toISOString(),'Studio view',view);
    if (workerReady && session?.connected) {
        waitingForView(view);
        sendView();
    }
}
function observe() {
    const observerArgs=windowsStudio?(windowsViews?['--view-groups',args[0]]:windowsLive?['--live-stream',args[0]]:['--stream']):[args[0],fileURLToPath(new URL('./studio-view-profile.json',import.meta.url))];
    const child=spawn(observerPath,observerArgs,{stdio:['pipe','pipe','inherit'],windowsHide:true});
    viewer=child;
    viewDeadline=performance.now()+observerStartupMs;
    child.stdin.on('error',()=>{});
    createInterface({input:child.stdout}).on('line',view=>{
        if (stopping || viewer!==child || child.killed) return;
        let layoutChanged=false;
        if (windowsViews) {
            const parts=view.split(' ');
            view=parts[0];
            const normal=parts.length===2 && parts[1]==='-1';
            const custom=parts.length===3 && /^[0-5]$/.test(parts[1]) &&
                /^(?:m|[a-z]+\.\d+)(?:,(?:m|[a-z]+\.\d+))*$/.test(parts[2]) && parts[2].split(',').length<=512;
            const next=normal?{unit:'E',idx:-1,ids:null}:custom?{unit:'E',idx:Number(parts[1]),ids:parts[2].split(',')}:null;
            if (!next) view='hold';
            layoutChanged=JSON.stringify(group)!==JSON.stringify(next);
            if (layoutChanged) {group=next;groupRevision++;groupOffset=0;}
        }
        if (!/^(main|gain|hold|(?:aux|fx|mtx)[1-9]\d*)$/.test(view)) return;
        if (layoutChanged && view===destination) sendView();
        viewDeadline=performance.now()+observerHeartbeatMs;
        setDestination(view);
    });
    child.on('error',error=>console.error('Studio window observer:',error.message));
    child.on('close',()=>{
        viewer=undefined;
        setDestination('hold');
        if (!stopping) viewRetry=setTimeout(observe,1500);
    });
}
function start() {
    if (stopping || session) return;
    workerReady=false;
    status('Syncing', 'Connecting to the desk and S3');
    const workerArgs=args.slice();
    if (studio) workerArgs[8]='main';
    const child = fork(worker,workerArgs,{stdio:['ignore','inherit','inherit','ipc',...portLocks],execArgv:[],
        env:{...process.env,DMIX_NATIVE_VIEWS:nativeViews?'1':'0',DMIX_FOLLOW_SELECTION:followSelection?'1':'0',DMIX_INHERITED_MIDI_PORTS:'1',DMIX_STUDIO_LOCK:studio?'1':'0',DMIX_STUDIO_STREAM:studio?'1':'0',DMIX_RESUME_SELECTED_INPUT:String(selected)}});
    session = child;
    child.on('message',message=>{
        if (session!==child || stopping) return;
        if (studio && message==='studio-ready') {
            workerReady=true;
            waitingForView(destination);
            sendView();return;
        }
        if (studio && message && typeof message==='object' && 'heldView' in message && message.heldView===destination) {
            waitingForView('hold');
            return;
        }
        if (studio && message && typeof message==='object' && 'studioKey' in message) {
            if (!windowsStudio && destination!=='hold' && ['main','aux1','prev','next'].includes(String(message.studioKey)))
                viewer?.stdin?.write(message.studioKey+'\n');
            return;
        }
        if (message && typeof message==='object' && 'first' in message &&
            typeof message.first==='number' && Number.isInteger(message.first) && message.first>=1) {
            if (studio && ('view' in message && message.view!==destination || destination==='hold')) return;
            if (nativeViews && 'groupRevision' in message && message.groupRevision!==groupRevision) return;
            if ('groupNumber' in message && typeof message.groupNumber==='number' && 'groupOffset' in message &&
                typeof message.groupOffset==='number' && Number.isSafeInteger(message.groupOffset)) groupOffset=message.groupOffset;
            if ('layer' in message && 'last' in message && typeof message.last==='number') {
                displayBank(String(studio && 'view' in message ? message.view : message.layer), message.first, message.last, 'groupNumber' in message ? message.groupNumber : undefined, 'groupOffset' in message ? message.groupOffset : undefined);
            }
            if (studio && destination.startsWith('mtx')) return;
            args[2]=String(message.first);
            if ('selected' in message && typeof message.selected==='number' && Number.isInteger(message.selected))
                selected=message.selected;
            if (!studio && 'layer' in message && (message.layer==='main' || message.layer==='aux1') &&
                (args[8]!==undefined || message.layer!=='main')) {
                args[6] ??= 'follow';
                args[7] ??= 'off';
                args[8]=message.layer;
            }
            saveConfig();
            waitMs=500;
        }
    });
    child.on('error',error=>console.error('Bridge session:',error.message));
    child.on('close',(code,signal)=>{
        session=undefined;
        if (stopping) return;
        workerReady=false;
        if (signal) console.error('Bridge session ended with',signal);
        if (!signal && code!==75) {
            process.exitCode=code ?? 1;
            stop();
            return;
        }
        status('Reconnecting', 'Waiting to reconnect to the desk and S3');
        console.log(new Date().toISOString(),'Reconnecting bridge in '+waitMs+' ms');
        retry=setTimeout(start,waitMs);
        waitMs=Math.min(waitMs*2,5000);
    });
}
function stop() {
    stopping=true;
    groupReader?.stdin?.end();groupReader?.kill();
    menu?.stdin.end();
    clearInterval(heartbeat);clearTimeout(viewRetry);viewer?.kill('SIGKILL');
    clearTimeout(retry);
    session?.kill('SIGTERM');
}
process.on('SIGTERM',stop);
process.on('SIGINT',stop);
if (studio) {
    saveConfig();
    if (nativeViews && !windowsViews) observeGroups();
    observe();start();
    heartbeat=setInterval(()=>{
        if (!viewer || viewer.killed || performance.now()<viewDeadline) return;
        setDestination('hold');
        console.error('Studio view observer timed out. Reopening capture.');
        // A suspended observer cannot handle a graceful stop. Its close handler
        // starts a fresh capture, which must confirm the current Studio page.
        viewer.kill('SIGKILL');
    },120);
} else start();
