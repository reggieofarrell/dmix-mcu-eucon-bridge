import test from 'node:test';
import assert from 'node:assert/strict';
import { BankGesture, SurfaceActivity } from '../bank-gesture.ts';

test('simultaneous strips keep independent acknowledgements and final positions after release', () => {
    const writes: number[][] = [];
    const strips = Array.from({length:16}, (_, i) => new BankGesture(
        level => { writes.push([i+1, level]); return true; }, assert.fail));
    for (const strip of strips) {
        strip.observe(-200);
        strip.move(-2);
        strip.down(true);
        strip.move(-30);
        strip.move(-20);
        strip.move(-10);
        strip.up();
    }
    const enabled = Array.from({length:16}, (_, i) => i+1);
    assert.deepEqual(writes, enabled.map(n => [n,-30]));
    for (const n of enabled.toReversed()) {
        const strip = strips[n-1];
        strip.observe(-35);
        assert.ok(strip.blocksMotor);
        strip.observe(-30);
        assert.deepEqual(writes.at(-1), [n,-10]);
        strip.observe(-10);
        assert.equal(strip.blocksMotor, false);
        strip.move(-5);
    }
    assert.equal(writes.length, 32);
});

test('a busy socket retries the last position even after release', async () => {
    let busy = true;
    const writes: number[] = [];
    const strip = new BankGesture(db => {
        if (busy) return false;
        writes.push(db);
        return true;
    }, assert.fail);
    strip.observe(-200);
    strip.down(true);
    strip.move(-25);
    strip.move(-15);
    strip.up();
    busy = false;
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(writes, [-15]);
    strip.observe(-15);
    assert.equal(strip.blocksMotor, false);
});

test('idle wake ignores a missing release on either port until a fresh touch', () => {
    let now = 0;
    const activity = new SurfaceActivity(() => now);
    const writes: number[][] = [];
    const strips = [2, 9].map(id => new BankGesture(db => {
        writes.push([id, db]);
        return true;
    }, assert.fail, activity));

    activity.input();
    for (const strip of strips) {
        strip.down(true);
        strip.move(-60);
        strip.observe(-60);
    }
    // Activity on either port keeps the gesture alive.
    now += 45_000;
    activity.input();
    now += 30_000;
    activity.input();
    strips[0].move(-50);
    strips[0].observe(-50);

    now += 60_000;
    activity.input();
    for (const strip of strips) {
        assert.equal(strip.held, false);
        strip.move(-10);
        strip.up();
    }
    assert.deepEqual(writes, [[2, -60], [9, -60], [2, -50]]);
    for (const strip of strips) {
        activity.input();
        strip.down(true);
        strip.move(-30);
        strip.up();
        strip.observe(-30);
        assert.equal(strip.blocksMotor, false);
    }
    assert.deepEqual(writes.slice(-2), [[2, -30], [9, -30]]);
});

test('a queued pre-idle level is discarded even when desk feedback arrives first', () => {
    let now = 0;
    const activity = new SurfaceActivity(() => now);
    const writes: number[] = [];
    const strip = new BankGesture(db => {
        writes.push(db);
        return true;
    }, assert.fail, activity);

    activity.input();
    strip.down(true);
    strip.move(-40);
    strip.move(-10);
    now += 60_001;
    strip.observe(-40);
    assert.deepEqual(writes, [-40]);

    activity.input();
    strip.down(true);
    strip.move(-20);
    strip.observe(-20);
    strip.up();
    assert.deepEqual(writes, [-40, -20]);
});
