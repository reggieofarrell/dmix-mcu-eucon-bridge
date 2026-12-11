// Keep the 30 Hz browser meter stream on its own connection and event loop.
import {collectMeterPeaks} from './meter-scale.ts';
import {openStripMeterFeed} from './fast-fader.ts';

const [host,allocation,count]=process.argv.slice(2);
const inputs=Number(count);
if (!process.send || !Number.isInteger(inputs) || inputs<16 || inputs>128) throw Error('Invalid meter worker configuration');
let peaks:Record<string,number[]>={};
let fresh=false, sending=false;
let lastPacket=performance.now();
const close=await openStripMeterFeed(host,allocation,reason=>{
    console.error('Meter connection:',reason);
    process.exit(1);
},frame=>{
    collectMeterPeaks(peaks,frame);
    if ((peaks.i?.length ?? 0)<inputs) return;
    fresh=true;
    lastPacket=performance.now();
});
console.log(new Date().toISOString(),'Connected to dMix input meters');
const timer=setInterval(()=>{
    if (performance.now()-lastPacket>6000) {
        console.error('Meter stream timed out');
        close(); process.exit(1);
    }
    if (!fresh || sending || !process.connected) return;
    sending=true;
    process.send!(peaks,()=>{sending=false;});
    peaks={};
    fresh=false;
},100);
function stop() { clearInterval(timer); close(); process.exit(0); }
process.on('SIGTERM',stop);
process.on('disconnect',stop);
