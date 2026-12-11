// Hardware proof of concept for the verified two-instance desk allocation.
import { reserveMidiPorts } from './midi-port-ownership.ts';
import { createConnection } from 'node:net';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { channelLabel } from './channel-label.ts';
import { faderScale } from './scale.ts';
import { openFaderWriter, positionToDb, dbToPosition } from './fast-fader.ts';

const [host, allocation, port, rawUnity, mode, rawInput = '64'] = process.argv.slice(2);
const input = Number(rawInput);
if (!Number.isInteger(input) || input < 1 || input > 64 || process.argv.length > 8 || !host || !allocation || !port || !['follow', 'one-gesture', 'live'].includes(mode)) {
    throw Error('Usage: node one-fader.ts HOST ALLOCATION_ID MIDI_PORT S3_UNITY follow|one-gesture|live [MIXER_A_INPUT]');
}
const portLocks = reserveMidiPorts([port]);
const ceilingDb = mode === 'live' ? 10 : -60;
const scale = faderScale(Number(rawUnity));
const channel = 'i.'+(input-1), mix = channel+'.mix';
const fields = [mix, ...['name','src','linked','linkedLR'].map(s => channel+'.'+s)];
const state = new Map<string,string>();
const log = (msg: string) => console.log(new Date().toISOString(), msg);
const trace = (msg: string) => { if (process.env.DMIX_TIMING) console.log('timing', process.hrtime.bigint().toString(), msg); };

async function checkAllocation() {
    const res = await fetch('http://' + host + '/api/setup', {signal: AbortSignal.timeout(2000), redirect:'error'});
    if (!res.ok) throw Error('Desk setup unavailable');
    const data = await res.json();
    const banks = data.alloc?.instances;
    if (data.allocIdentity !== allocation || data.mode !== 'split' || banks?.length !== 2 ||
        banks[0].inputs !== 64 || banks[1].inputs !== 64) throw Error('Desk allocation changed');
}
await checkAllocation();
const writer = mode === 'follow' ? null : await openFaderWriter(host,allocation,why => stop(why),ceilingDb,input);
const midi = spawn(fileURLToPath(new URL(process.platform==='win32' ? './.build/midi-pipe.exe' : './.build/midi-pipe', import.meta.url)), [port], {stdio:['pipe','pipe','inherit',...portLocks]});
const desk = createConnection({host,port:1703});
desk.setNoDelay(true);
let stopped = false, synced = false, midiReady = false, touched = false, armed = !!writer;
let lastMotor = -1, lastLabel = '', lastReply = Date.now();
type Gesture = {checked: boolean; released: boolean; latest?: number};
let gesture: Gesture | undefined;
let pendingDb: number | undefined;
let ackTimer: ReturnType<typeof setTimeout> | undefined;
let retry: ReturnType<typeof setTimeout> | undefined;

function stop(reason: string, code = 1) {
    if (stopped) return;
    stopped = true;
    clearInterval(watchdog); clearTimeout(ackTimer); clearTimeout(retry);
    gesture = undefined;
    log(reason);
    writer?.close(); desk.destroy(); midi.stdin.end(); midi.kill();
    process.exitCode = code;
}
function safeInput() {
    return state.get(channel+'.src') === '' && state.get(channel+'.linked') === '' && state.get(channel+'.linkedLR') === '0';
}
function feedback() {
    if (!synced || !midiReady || stopped) return;
    const label = channelLabel(state.get(channel+'.name'),input);
    if (label !== lastLabel) {
        midi.stdin.write('label '+label+'\n'); lastLabel = label; log('Surface label '+label);
    }
    if (touched || gesture) return;
    const pos = scale.toSurface(dbToPosition(Number(state.get(mix))));
    if (lastMotor === pos) return;
    midi.stdin.write('position '+pos+'\n');
    lastMotor = pos;
    trace('motor-request '+pos);
}
const sameDb = (a: number, b: number) => Math.abs(a-b) < 0.00001;
function pump() {
    const g = gesture;
    if (!writer || stopped || !g?.checked || pendingDb !== undefined) return;
    if (g.latest !== undefined && !sameDb(g.latest, Number(state.get(mix)))) {
        // One unconfirmed command and one replaceable target. The last target
        // survives release until the independent desk subscription confirms it.
        const db = g.latest;
        try {
            if (!writer.write(db)) {
                if (!retry) retry = setTimeout(() => { retry = undefined; pump(); }, 2);
                return;
            }
        } catch (e) { stop(String(e)); return; }
        pendingDb = db; g.latest = undefined;
        trace('write '+db);
        ackTimer = setTimeout(() => stop('Desk did not confirm the fader write. Session disarmed.'),750);
        return;
    }
    g.latest = undefined;
    if (g.released) {
        gesture = undefined;
        if (mode === 'one-gesture') { armed = false; log('Gesture complete. Following the desk.'); }
        feedback();
    }
}
function event(line: string) {
    if (stopped) return;
    if (line.startsWith('motor-sent ')) { trace(line); return; }
    if (line === 'ready') { midiReady = true; feedback(); return; }
    if (line === 'down' && !touched) {
        touched = true; lastMotor = -1;
        if (gesture?.released && mode === 'live') gesture = undefined;
        if (!gesture && synced && armed && safeInput() && Number(state.get(mix)) <= ceilingDb+1e-6) {
            const g = gesture = {checked:false, released:false} as Gesture;
            checkAllocation().then(() => {
                if (gesture === g && !stopped) { g.checked = true; pump(); }
            }).catch(e => stop(String(e)));
        }
    } else if (line === 'up' && touched) {
        touched = false; trace('release');
        if (gesture) { gesture.released = true; pump(); } else feedback();
    } else if (touched && gesture && !gesture.released && line.startsWith('position ')) {
        const raw = Number(line.slice(9));
        if (!Number.isInteger(raw) || raw < 0 || raw > 16383) return;
        gesture.latest = Math.min(ceilingDb, positionToDb(scale.toMixer(raw)));
        trace('input '+raw+' '+gesture.latest);
        pump();
    }
}

const watchdog = setInterval(() => {
    if (Date.now()-lastReply > 9000) stop('Desk readback timed out.');
    else if (!stopped && !desk.connecting) desk.write('?'+channel+'.src\n');
},3000);
desk.on('connect', () => { desk.write(fields.map(key=>'+'+key+'\n').join('')); });
let buffer = '';
desk.setEncoding('utf8');
desk.on('data',(chunk: string) => {
    buffer += chunk;
    if (buffer.length > 65536) { stop('Invalid desk frame'); return; }
    let eol;
    while (!stopped && (eol = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0,eol).replace(/\r$/,'');
        buffer = buffer.slice(eol+1);
        const eq = line.indexOf('=');
        const key = line.slice(0,eq), val = line.slice(eq+1);
        if (eq < 0 || !fields.includes(key)) continue;
        if (key === mix && (!val.trim() || !Number.isFinite(Number(val)) || Number(val)<-200 || Number(val)>10)) {
            stop('Invalid mixer level'); return;
        }
        lastReply = Date.now();
        state.set(key,val);
        if (state.size === fields.length && !synced) {
            if (!safeInput()) { stop('Test input is patched or linked'); return; }
            synced = true; log('Mixer A input '+input+' synchronized. Mode '+mode+', ceiling '+ceilingDb+' dB.');
        }
        if (synced && !safeInput()) { stop('Test input assignment changed'); return; }
        if (key === mix) {
            trace('desk '+val);
            if (pendingDb !== undefined && sameDb(Number(val),pendingDb)) {
                clearTimeout(ackTimer); pendingDb = undefined; pump();
            }
        }
        feedback();
    }
});
createInterface({input:midi.stdout}).on('line',event);
desk.on('close', () => stop('Desk disconnected.'));
desk.on('error', e => stop(String(e)));
midi.on('exit', () => stop('MIDI helper exited.'));
midi.on('error', e => stop(String(e)));
midi.stdin.on('error', e => stop(String(e)));
process.on('SIGTERM', () => stop('Stopped.',0));
process.on('SIGINT', () => stop('Stopped.',0));
