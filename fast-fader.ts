import { auxMembers, auxPanState } from './aux-pan.ts';
export { dbToPosition, positionToDb } from './scale.ts';

export class DeskConnectionError extends Error {}

type MixerProfile = {id: string; mode: string; hasPin: boolean; admin?: boolean};
export async function openFaderWriter(host: string, allocation: string, onLost: (why: string) => void, ceilingDb: -60 | 10 = -60, input = 64) {
    const writer = await openBankWriter(host, allocation, onLost, [input], ceilingDb, true);
    return {write: (value: number) => writer.write(input, value), close: writer.close};
}

type SelectionSync = {domain:number; inputs:number; receive:(input:number)=>void; receiveStrip?:(address:string)=>void};

export function selectedAddress(message:unknown, domain:number):string|undefined {
    if (!Number.isInteger(domain) || domain<1 || domain>6 || !message || typeof message!=='object' ||
        !('cmd' in message) || message.cmd!=='BMSG' || !('args' in message)) return;
    const args=message.args;
    if (!args || typeof args!=='object' || !('cmd' in args) || args.cmd!=='SYNC_ID' ||
        !('id' in args) || args.id!==domain || !('strip' in args) || typeof args.strip!=='string') return;
    if (/^(?:[irafsxv]\.(?:0|[1-9]\d*)|m)$/.test(args.strip)) return args.strip;
}

export function selectedInput(message:unknown, domain:number, inputs:number):number|undefined {
    const match=/^i\.(0|[1-9]\d*)$/.exec(selectedAddress(message,domain) ?? '');
    if (!match) return;
    const input=Number(match[1])+1;
    if (input<=inputs) return input;
}

async function openMixerSession(host:string, allocation:string, onLost:(why:string)=>void,
    validate:(data:Record<string,unknown>)=>boolean, onMeters?:(data:Record<string,unknown>)=>void, selection?:SelectionSync, parameters?:(data:Record<string,unknown>)=>void) {
    const origin = 'http://' + host;
    const options = () => ({signal: AbortSignal.timeout(3000), redirect: 'error' as const});
    const list = await fetch(origin + '/api/profiles', options());
    if (list.status>=500) throw new DeskConnectionError('Mixer profiles unavailable');
    if (!list.ok) throw Error('Could not list mixer profiles');
    const {profiles} = await list.json() as {profiles: MixerProfile[]};
    // The tested desk exposes its global mixer view through one PIN-free Admin profile.
    const matches = profiles.filter(p => p.mode === 'mixer' && p.admin && !p.hasPin);
    if (matches.length !== 1) throw Error('Expected the configured PIN-free mixer profile');
    const login = await fetch(origin + '/api/login', {...options(), method:'POST',
        headers:{'content-type':'application/json'}, body:JSON.stringify({profileId:matches[0].id, pin:''})});
    if (login.status>=500) throw new DeskConnectionError('Mixer login service unavailable');
    if (!login.ok) throw Error('Mixer login failed');
    const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
    if (!cookie) throw Error('Mixer did not establish a session');

    // Node's WebSocket supports request headers as the second argument.
    const socket = new WebSocket('ws://' + host + '/socket.io/?EIO=4&transport=websocket', {headers:{cookie, Origin:origin}});
    const message = (value: object | string) => socket.send('42' + JSON.stringify(['message', value]));
    let online = false, closing = false;
    let lastFrame = performance.now();
    let heartbeatMs = 35000;
    const heartbeat = setInterval(() => {
        if (performance.now() - lastFrame > heartbeatMs) socket.close();
    },1000);
    try {
        await new Promise<void>((resolve,reject) => {
            const timer = setTimeout(() => reject(new DeskConnectionError('dMix browser handshake timed out')), 5000);
            const fail = (why: string, disconnected=false) => {
                clearTimeout(timer);
                if (!online) reject(disconnected ? new DeskConnectionError(why) : Error(why));
                else if (!closing) onLost(why);
            };
            socket.onerror = () => fail('dMix browser transport error',true);
            socket.onclose = () => { clearInterval(heartbeat); fail('dMix browser transport closed',true); };
            socket.onmessage = ({data}) => {
                try {
                    if (typeof data !== 'string') return;
                    lastFrame = performance.now();
                    if (data === '2') { socket.send('3'); return; }
                    if (data.startsWith('0{')) {
                        const hello = JSON.parse(data.slice(1));
                        if (Number.isFinite(hello.pingInterval) && Number.isFinite(hello.pingTimeout))
                            heartbeatMs = hello.pingInterval + hello.pingTimeout + 1000;
                        socket.send('40'); return;
                    }
                    if (data.startsWith('40')) {
                        message(onMeters ? 'vurta' : 'novurta');
                        message({cmd:'INIT',id:1,args:{allocIdentity:allocation}});
                        return;
                    }
                    if (data.startsWith('41') || data.startsWith('44') || data === '1') {
                        fail('Desk ended browser session'); return;
                    }
                    if (!data.startsWith('42') || (online && !onMeters && !selection && !parameters)) return;
                    const [event,raw] = JSON.parse(data.slice(2));
                    if (event !== 'message') return;
                    if (typeof raw==='string' && !/^[\s]*[\[{]/.test(raw)) return;
                    const payload = typeof raw === 'string' ? JSON.parse(raw) : raw;
                    for (const m of Array.isArray(payload) ? payload : [payload]) {
                        if (online) {
                            if (parameters && m && typeof m==='object' && !m.cmd) parameters(m);
                            if (selection && m?.cmd==='BMSG') {
                                const input=selectedInput(m,selection.domain,selection.inputs);
                                if (input!==undefined) selection.receive(input);
                                else {
                                    const address=selectedAddress(m,selection.domain);
                                    if (address && !address.startsWith('i.')) selection.receiveStrip?.(address);
                                }
                            }
                            if (m?.cmd==='VU' && typeof m.data?.['in.pre']==='string') onMeters?.(m.data);
                            continue;
                        }
                        if (m?.cmd !== 'INIT' || Number(m.id) !== 1) continue;
                        const d = m.data;
                        if (m.allocIdentity !== allocation || d?.['version.fw'] !== '2.0.4' ||
                            !validate(d)) {
                            throw Error('Mixer state, firmware or allocation differs from the verified test setup');
                        }
                        online = true;
                        clearTimeout(timer); resolve();
                    }
                } catch (error) { fail(String(error)); }
            };
        });
    } catch (error) {
        closing = true; clearInterval(heartbeat); socket.close(); throw error;
    }
    return {socket,message,close() {closing=true; clearInterval(heartbeat); socket.close();}};
}

export async function openMeterFeed(host:string, allocation:string, onLost:(why:string)=>void, onMeters:(encoded:string)=>void) {
    return openStripMeterFeed(host,allocation,onLost,data=>onMeters(data['in.pre'] as string));
}
export async function openStripMeterFeed(host:string, allocation:string, onLost:(why:string)=>void, onMeters:(data:Record<string,unknown>)=>void) {
    const session=await openMixerSession(host,allocation,onLost,()=>true,onMeters);
    return session.close;
}

export async function openSelectionFollower(host:string, allocation:string, onLost:(why:string)=>void, selection:SelectionSync) {
    const session=await openMixerSession(host,allocation,onLost,()=>true,undefined,selection);
    return session.close;
}

type LevelField = string;

export async function openBankWriter(host: string, allocation: string, onLost: (why: string) => void,
    channels: number[], ceilingDb = 10, requireUnpatched = false, selection?:SelectionSync, levelFields:LevelField|readonly LevelField[]='mix', prefix:'i'|'xi'='i') {
    const fields=typeof levelFields==='string' ? [levelFields] : levelFields;
    const enabled=new Set(channels);
    const keyFor=(channel:number,field:string)=>prefix+'.'+(channel-1)+'.'+field;
    const {socket,message,close}=await openMixerSession(host,allocation,onLost,data=>
        channels.every(channel=>fields.every(field=>Number.isFinite(data[keyFor(channel,field)]))) &&
        (!requireUnpatched || channels.every(channel=>
            data[keyFor(channel,'src')]==='' && data[keyFor(channel,'linked')]==='' && Number(data[keyFor(channel,'linkedLR')])===0)),undefined,selection);
    function writeParameter(channel: number, field: string, value: number) {
        if (!enabled.has(channel)) throw Error('Channel outside the selected write bank');
        if (socket.readyState !== WebSocket.OPEN) throw Error('Mixer disconnected');
        message({[keyFor(channel,field)]: value});
    }
    return {
        write(channel: number, value: number, field:LevelField=fields[0]) {
            if (!enabled.has(channel) || !fields.includes(field)) throw Error('Channel outside the selected write bank');
            if (!Number.isFinite(value) || value < -200 || value > ceilingDb) throw Error('Test fader value outside limits');
            if (socket.readyState !== WebSocket.OPEN) throw Error('Mixer disconnected');
            if (socket.bufferedAmount > 0) return false;
            message({[keyFor(channel,field)]: value});
            return true;
        },
        select(channel:number) {
            if (prefix!=='i' || !selection || !enabled.has(channel) || socket.readyState!==WebSocket.OPEN) return;
            message({cmd:'BMSG',id:Math.floor(Math.random()*0x7fffffff),
                args:{cmd:'SYNC_ID',id:selection.domain,strip:'i.'+(channel-1)}});
        },
        writePan(channel: number, value: number) {
            if (!Number.isFinite(value) || value<0 || value>1) throw Error('Pan outside normalized range');
            writeParameter(channel, 'pan', value);
        },
        writeMute(channel: number, value: boolean) { writeParameter(channel, 'mute', Number(value)); },
        writeSendMute(channel:number,value:boolean,field:string) {
            if (!fields.includes(field+'.value')) throw Error('Send outside the configured allocation');
            writeParameter(channel,field+'.mute',Number(value));
        },
        writeSolo(channel: number, value: boolean) { writeParameter(channel, 'solo', Number(value)); },
        close,
    };
}

// A second session receives the desk broadcast for writes issued by the first.
export async function openStudioDesk(host:string, allocation:string, onLost:(why:string)=>void,
    keys:Set<string>, receive:(key:string,value:unknown)=>void, live:boolean, selection?:SelectionSync, nativeViews=false) {
    const state=new Map<string,unknown>();
    const feedback=await openMixerSession(host,allocation,onLost,data=>{
        for (const key of keys) {
            if (!(key in data)) return false;
            state.set(key,data[key]);
        }
        if (nativeViews) {
            for (const [key,value] of Object.entries(data)) {
                if (/^(?:[irafsxv]\.\d+|m)\.(?:linked|linkedLR)$/.test(key) || /^(?:[rafsxv]\.\d+|m)\.(?:name|mix|mute|solo|pan|(?:aux|fx)\.\d+\.(?:value|mute))$/.test(key)) {
                    keys.add(key);
                    state.set(key,value);
                }
            }
        }
        return true;
    },undefined,selection,changes=>{
        const updates=Object.entries(changes).filter(([key])=>keys.has(key));
        for (const [key,value] of updates) state.set(key,value);
        for (const [key,value] of updates) receive(key,value);
    });
    let control:Awaited<ReturnType<typeof openMixerSession>>|undefined;
    try { if (live) control=await openMixerSession(host,allocation,onLost,()=>true); }
    catch(error) { feedback.close();throw error; }
    function set(key:string,value:number,level=false) {
        if (!keys.has(key) || !Number.isFinite(value)) throw Error('Invalid Studio send address or value');
        if (!control || control.socket.readyState!==WebSocket.OPEN) throw Error('Mixer disconnected');
        if (level && control.socket.bufferedAmount>0) return false;
        control.message({[key]:value});
        return true;
    }
    function sendSetting(source:string, bus:number, setting:string, value:number, level=false) {
        const members=auxMembers(state,bus);
        if (!members.length) return false;
        const changes:Record<string,number>={};
        for (const n of members) {
            const key=source+'.aux.'+n+'.'+setting;
            if (!keys.has(key) || !Number.isFinite(value)) throw Error('Invalid Aux send setting');
            changes[key]=value;
        }
        if (!control || control.socket.readyState!==WebSocket.OPEN) throw Error('Mixer disconnected');
        if (level && control.socket.bufferedAmount>0) return false;
        control.message(changes);
        return true;
    }
    return {state,writeAuxPan(channel:number,bus:number,value:number) {
        const pan=auxPanState(state,channel,bus);
        if (!pan || pan.follow || pan.value===undefined || !Number.isFinite(value) || value<0 || value>1) return;
        sendSetting('i.'+(channel-1),bus,'pan',value);
    },writeGain(key:string,db:number) {
        const trim=/^i\.\d+\.trim$/.test(key);
        if ((!trim && !/^h\.\d+\.gain$/.test(key)) || db<(trim?-50:0) || db>50)
            throw Error('Invalid Gain fader address or level');
        return set(key,db,true);
    },writer(prefix:string,sendField:string,address?:string) {
        const source=(channel:number)=>address ?? prefix+'.'+(channel-1);
        const key=(channel:number,field:string)=>source(channel)+'.'+field;
        const auxBus=(prefix==='i' || address!==undefined) && /^aux\.\d+$/.test(sendField) ? Number(sendField.slice(4)) : undefined;
        return {
            write(channel:number,value:number,field:string) {
                if (value < -200 || value > 10 || (field!=='mix' && field!==sendField+'.value')) throw Error('Invalid Studio level');
                if (auxBus!==undefined && field===sendField+'.value') return sendSetting(source(channel),auxBus,'value',value,true);
                return set(key(channel,field),value,true);
            },
            writeSendMute(channel:number,value:boolean,field:string) {
                if (field!==sendField) throw Error('Unexpected send destination');
                if (auxBus!==undefined) sendSetting(source(channel),auxBus,'mute',Number(value));
                else set(key(channel,field+'.mute'),Number(value));
            },
            writeMute(channel:number,value:boolean) {set(key(channel,'mute'),Number(value));},
            writeSolo(channel:number,value:boolean) {set(key(channel,'solo'),Number(value));},
            writePan(channel:number,value:number) {
                if (value<0 || value>1) throw Error('Invalid pan');
                set(key(channel,'pan'),value);
            },
            select(channel:number) {
                if (selection && (address || prefix==='i') && keys.has(key(channel,'mix')))
                    control?.message({cmd:'BMSG',id:Math.floor(Math.random()*0x7fffffff),
                        args:{cmd:'SYNC_ID',id:selection.domain,strip:source(channel)}});
            }
        };
    },close() {feedback.close();control?.close();}};
}
