import test from 'node:test';
import assert from 'node:assert/strict';
import { GainStrip, gainTarget } from '../gain-strip.ts';

function fixture(source:string,tracking=0) {
    const state=new Map<string,unknown>([['i.0.src',source],['i.0.gtrk',tracking],['i.0.trim',0],
        ['settings.hostname','dmix'],['h.2.gain',25],['h.3.gain',0]]);
    const sent:{key:string;value:number}[]=[];
    const strip=new GainStrip(1,state,(key,value)=>{sent.push({key,value});return true;},assert.fail);
    return {state,strip,sent};
}
test('a patched channel follows its actual shared preamp, with 1 dB steps',()=>{
    const {strip,sent,state}=fixture('$dmix.h.2');
    assert.equal(strip.position,8192);
    assert.equal(strip.readout,'+25.0dB');
    strip.gesture.down(true); strip.move(10000);
    assert.deepEqual(sent,[{key:'h.2.gain',value:31}]);
    state.set('h.2.gain',31);strip.refresh(false);strip.gesture.up();
    assert.equal(strip.position,Math.round(31/50*16383));
});
test('digital and unpatched inputs use bipolar trim, TRACK uses channel trim on its gain scale',()=>{
    for (const src of ['madi.4','']) {
        const {strip,sent}=fixture(src);
        assert.equal(strip.label,'Trim 1');assert.equal(strip.position,8192);
        strip.gesture.down(true);strip.move(4096);strip.gesture.close();
        assert.deepEqual(sent,[{key:'i.0.trim',value:-25}]);
    }
    const {strip,sent}=fixture('h.2',1);
    assert.equal(strip.position,0);strip.gesture.down(true);strip.move(8192);strip.gesture.close();
    assert.deepEqual(sent,[{key:'i.0.trim',value:25}]);
});
test('repatch cancels held and queued movement and remote or unknown preamps hold',()=>{
    const {strip,state,sent}=fixture('h.2');
    strip.gesture.down(true);strip.move(10000);strip.move(10100);
    state.set('i.0.src','h.3');strip.refresh(true);strip.move(11000);strip.gesture.up();
    assert.equal(sent.length,1);assert.equal(strip.position,0);
    for (const source of ['$other.h.2','h.32','h.oops']) {
        state.set('i.0.src',source);assert.equal(gainTarget(1,state),undefined);
    }
});

test('the value field shows confirmed dB within the seven-character MCU field',()=>{
    const {state,strip}=fixture('');
    for (const [db,text] of [[-50,'-50.0dB'],[-0.01,'0.0dB'],[0.5,'+0.5dB'],[50,'+50.0dB']] as const) {
        state.set('i.0.trim',db);strip.refresh(false);
        assert.equal(strip.readout,text);
        assert.ok(text.length<=7);
    }
    state.set('i.0.src','$other.h.2');strip.refresh(true);
    assert.equal(strip.readout,'');
});

test('the Gain strip name keeps the channel and desk value visible at rest',()=>{
    const {state}=fixture('');
    state.set('i.30.src','');state.set('i.30.gtrk',0);state.set('i.30.trim',20);
    const strip=new GainStrip(31,state,()=>true,assert.fail);
    assert.equal(strip.channelReadout,'31 +20');
    state.set('i.30.trim',-49.9);strip.refresh(false);
    assert.equal(strip.channelReadout,'31-49.9');
    state.set('i.30.src','$other.h.0');strip.refresh(true);
    assert.equal(strip.channelReadout,'Hold 31');
});

test('fine trim accumulates detents before confirmation and follows subsequent desk changes',()=>{
    const {strip,state,sent}=fixture('');
    for(const steps of [1,1,63,1,-1]) strip.turn(steps);
    assert.deepEqual(sent,[{key:'i.0.trim',value:0.1}]);
    state.set('i.0.trim',0.1);strip.refresh(false);
    assert.equal(sent.at(-1)?.value,0.3);
    state.set('i.0.trim',0.3);strip.refresh(false);
    assert.equal(strip.channelReadout,'1 +0.3');
    state.set('i.0.trim',-12);strip.refresh(false);
    strip.turn(-1);
    assert.equal(sent.at(-1)?.value,-12.1);
    strip.gesture.close();
});

test('Gain encoders honor limits, fader touches, repatches and remote holds',()=>{
    const {strip,state,sent}=fixture('h.2');
    strip.gesture.down(true);strip.turn(1);strip.gesture.up();
    assert.equal(sent.length,0);
    strip.turn(-63);strip.turn(-1);
    assert.deepEqual(sent,[{key:'h.2.gain',value:24}]);
    state.set('i.0.src','h.3');strip.refresh(true);
    strip.turn(-1);
    assert.equal(sent.length,1);
    strip.turn(1);
    assert.deepEqual(sent.at(-1),{key:'h.3.gain',value:1});
    state.set('i.0.src','h.2');state.set('i.0.gtrk',1);state.set('i.0.trim',50);strip.refresh(true);
    strip.turn(1);strip.turn(-1);
    assert.deepEqual(sent.at(-1),{key:'i.0.trim',value:49});
    state.set('i.0.src','$remote.h.2');strip.refresh(true);strip.turn(-1);
    assert.equal(sent.length,3);
});
