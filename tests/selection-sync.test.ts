import test from 'node:test';
import assert from 'node:assert/strict';
import {bankForInput} from '../selection-bank.ts';
import {selectedAddress,selectedInput} from '../fast-fader.ts';

test('Studio selection broadcasts use a domain and a zero-based Mixer A input',()=>{
    const frame={cmd:'BMSG',args:{cmd:'SYNC_ID',id:1,strip:'i.24'}};
    assert.equal(selectedInput(frame,1,64),25);
    assert.equal(selectedInput({...frame,args:{...frame.args,strip:'i.25'}},1,64),26);
    assert.equal(selectedInput(frame,2,64),undefined);
    assert.equal(selectedInput(frame,0,64),undefined);
    for (const strip of ['i.64','i.-1','i.01','a.1','i.2.mix',24,null]) {
        assert.equal(selectedInput({...frame,args:{...frame.args,strip}},1,64),undefined);
    }
    assert.equal(selectedInput({...frame,cmd:'INIT'},1,64),undefined);
});

test('off-bank selections use full banks and visible selections retain a nudged window',()=>{
    assert.equal(bankForInput(1,31,64),17);
    assert.equal(bankForInput(49,2,64),1);
    assert.equal(bankForInput(2,17,64),2);
    assert.equal(bankForInput(2,2,64),2);
    assert.equal(bankForInput(1,35,35),20);
    assert.equal(bankForInput(17,33,33),18);
});

test('mixed-strip selection preserves the return address and sync domain',()=>{
    const event={cmd:'BMSG',args:{cmd:'SYNC_ID',id:1,strip:'r.2'}};
    assert.equal(selectedAddress(event,1),'r.2');
    assert.equal(selectedAddress(event,2),undefined);
    assert.equal(selectedAddress({...event,args:{...event.args,strip:'r.2.mix'}},1),undefined);
});

test('local View membership inserts stereo partners in display order and rejects inconsistent link state', async()=>{
    const {expandViewLinks}=await import('../native-view.ts');
    const state=new Map<string,unknown>([
        ['i.0.linked','i.1.'],['i.0.linkedLR',1],['i.1.linked','i.0.'],['i.1.linkedLR',2]
    ]);
    const view={idx:5,unit:'E',ids:['r.2','i.1','i.0','i.3']};
    assert.deepEqual(expandViewLinks(view,state)?.ids,['r.2','i.0','i.1','i.3']);
    state.delete('i.0.linked');
    assert.equal(expandViewLinks(view,state),undefined);
});
