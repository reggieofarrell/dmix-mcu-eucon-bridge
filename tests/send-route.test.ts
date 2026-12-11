import test from 'node:test';
import assert from 'node:assert/strict';
import { matrixPatchLabel, matrixPatchLabels, sendRoute } from '../send-route.ts';

const setup={matrix:0,instances:[{inputs:64,aux:12,fxRev:1,fxDel:2,fxhr:4}]};

test('Mixer A FX destinations map to their assigned hardware slots',()=>{
    const fields=Array.from({length:7},(_,i)=>sendRoute('fx'+(i+1),setup).field);
    assert.deepEqual(fields,['fx.0','fx.2','fx.3','fx.6','fx.7','fx.8','fx.9']);
});
test('Aux uses inputs and Matrix uses its own twelve source strips',()=>{
    assert.deepEqual(sendRoute('aux3',setup),{label:'Aux3',prefix:'i',field:'aux.2',count:64});
    assert.deepEqual(sendRoute('mtx12',setup),{label:'MTX12',prefix:'xi',field:'mtx.11',count:12});
    assert.throws(()=>sendRoute('mtx1',{...setup,matrix:1}));
    for (const bad of ['aux0','aux13','fx8','mtx13','gain','aux2.1']) assert.throws(()=>sendRoute(bad,setup));
});

test('Matrix source labels resolve console-wide slots in a split allocation',()=>{
    const alloc={matrix:0,cue:[0,1],instances:[
        {...setup.instances[0],sub:6},
        {inputs:64,aux:12,sub:5,fxRev:2,fxDel:1,fxhr:0},
    ]};
    const labels=matrixPatchLabels(alloc);
    for (const [patch,label] of Object.entries({
        '':'None','i.63':'A In64','i.64':'B In1','a.12':'B Aux1','m.1':'A MainR',
        's.11':'A Sub6R','sub.12':'B MainL','sub.14':'B Sub1L','f.4':'A FX2L',
        'r.5':'A FXR2R','r.2':'B FXR1L','hp.3':'B MonR','$desk.i.0':'A In1',
        '$peer.i.0':'Remote','unknown.0':'Other','i.999':'Other',
    })) assert.equal(matrixPatchLabel(patch,labels,'desk'),label);
    assert.equal(matrixPatchLabel('$desk.i.0',labels),'Unit');
    assert.equal(matrixPatchLabels({...alloc,cue:[0,0]}).get('hp.3'),'A Mon2R');
    assert.ok([...labels.values()].every(label=>label.length<=7));
});
