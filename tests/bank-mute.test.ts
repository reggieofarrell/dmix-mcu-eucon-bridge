import test from 'node:test';
import assert from 'node:assert/strict';
import { BankToggle } from '../bank-toggle.ts';

test('confirmed desk state drives feedback and rapid taps survive a pending confirmation', () => {
    const writes: boolean[] = [];
    const mute = new BankToggle(value => writes.push(value), assert.fail);
    mute.observe(false);
    mute.press(true);
    mute.press(true);
    mute.release();
    mute.press(true);
    mute.release();
    assert.deepEqual(writes, [true]);
    assert.equal(mute.value, false);
    mute.observe(true);
    assert.deepEqual(writes, [true,false]);
    mute.observe(false);
    mute.observe(true);
    assert.equal(mute.value, true);
    assert.deepEqual(writes, [true,false]);
    mute.close();
});

test('initialization, desk feedback and read-only presses never write', () => {
    const mute = new BankToggle(assert.fail, assert.fail);
    mute.press(true);
    mute.observe(true);
    mute.press(true);
    mute.release();
    mute.press(false);
    mute.release();
    mute.observe(false);
    mute.close();
});
