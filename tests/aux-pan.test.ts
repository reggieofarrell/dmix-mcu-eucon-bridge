import test from 'node:test';
import assert from 'node:assert/strict';
import {auxMembers, auxPanState} from '../aux-pan.ts';

test('stereo Aux ownership requires reciprocal links, matching L/R roles and complete send state',()=>{
    const state=new Map<string,unknown>([
        ['a.2.linked','a.3.'],['a.3.linked','a.2.'],['a.2.linkedLR',1],['a.3.linkedLR',2],
        ['i.4.aux.2.pan',0.6],['i.4.aux.3.pan',0.6],['i.4.aux.2.followpan',0],['i.4.aux.3.followpan',0],
        ['i.4.pan',0.3],
    ]);
    assert.deepEqual(auxMembers(state,3),[2,3]);
    const independent=auxPanState(state,5,3)!;
    assert.deepEqual(independent,{follow:false,value:0.6});
    state.set('i.4.aux.3.pan',0.7);
    assert.equal(auxPanState(state,5,2)?.value,undefined);
    state.set('i.4.aux.2.followpan',1);
    assert.equal(auxPanState(state,5,2),undefined);
    state.set('i.4.aux.3.followpan',1);
    assert.equal(auxPanState(state,5,2)?.value,0.3);
    state.set('a.3.linked','');
    assert.deepEqual(auxMembers(state,2),[]);
    assert.equal(auxPanState(state,5,2),undefined);
    state.set('a.3.linkedLR',0);
    assert.deepEqual(auxMembers(state,3),[]);
    state.set('a.2.linked','');state.set('a.2.linkedLR',0);
    assert.deepEqual(auxMembers(state,3),[3]);
    assert.equal(auxPanState(state,5,3),undefined);
});
