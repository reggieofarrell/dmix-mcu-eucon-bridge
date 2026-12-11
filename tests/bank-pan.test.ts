import test from 'node:test';
import assert from 'node:assert/strict';
import { BankPan, panIndicator, panText } from '../bank-pan.ts';

test('relative turns accumulate through latency, including a reversal, then use the latest desk position', () => {
    const writes: number[]=[];
    const pan=new BankPan(v=>writes.push(v),assert.fail);
    pan.turn(2);
    pan.observe(0.5);
    pan.turn(1);
    pan.turn(3);
    pan.turn(-1);
    assert.deepEqual(writes,[0.51]);
    pan.observe(0.51);
    assert.deepEqual(writes,[0.51,0.53]);
    pan.observe(0.53);
    pan.observe(0);
    pan.turn(-1);
    pan.turn(1);
    pan.observe(0.01);
    pan.observe(0.99);
    pan.turn(5);
    pan.observe(1);
    pan.turn(4);
    assert.deepEqual(writes,[0.51,0.53,0.01,1]);
    assert.deepEqual([0,0.5,1].map(panIndicator),[1,6,11]);
    pan.close();
});

test('pan text fits a strip and rounds either side of center symmetrically', () => {
    assert.deepEqual([0,0.25,0.4983,0.5,0.50396,0.75,1].map(panText),
        ['Hard L','Pan L50','Pan C','Pan C','Pan R1','Pan R50','Hard R']);
    for (let step=0; step<=1000; step++) assert.ok(panText(step/1000).length<=7);
});
