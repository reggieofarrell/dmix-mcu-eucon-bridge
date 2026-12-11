import test from 'node:test';
import assert from 'node:assert/strict';
import { faderLevelLabel, faderScale, midiTop, mixerUnity } from '../scale.ts';

test('endpoints, unity, monotonicity and round trip for every S3 step', () => {
    for (const unity of [11520, 12288, 13008, 14080, 14304]) {
        const scale = faderScale(unity);
        assert.equal(scale.toMixer(0), 0);
        assert.equal(scale.toMixer(unity), mixerUnity);
        assert.equal(scale.toMixer(midiTop), 1);
        let previous = -1;
        for (let p=0; p<=midiTop; p+=16) {
            const v = scale.toMixer(p);
            assert.ok(v > previous);
            assert.equal(scale.toSurface(v), p);
            previous = v;
        }
    }
});

import { dbToPosition, positionToDb } from '../fast-fader.ts';
test('native dB conversion matches measured desk values and round-trips every S3 step', () => {
    const observed = [[0,-200], [0.006843005658641209,-84.27341885], [0.0588235294,-60], [mixerUnity,0], [1,10]];
    for (const [pos,db] of observed) assert.ok(Math.abs(positionToDb(pos)-db)<1e-6);
    const scale = faderScale(14304);
    for (let p=0; p<=midiTop; p+=16) assert.equal(scale.toSurface(dbToPosition(positionToDb(scale.toMixer(p)))), p);
});

test('fader levels fit seven OLED cells across the dMix range',()=>{
    assert.equal(faderLevelLabel(-200),'-inf dB');
    assert.equal(faderLevelLabel(-123.4),'-123dB');
    assert.equal(faderLevelLabel(-18.34),'-18.3dB');
    assert.equal(faderLevelLabel(-0.001),'0.0dB');
    assert.equal(faderLevelLabel(10),'+10.0dB');
    for (let tenths=-2000;tenths<=100;tenths++) assert.ok(faderLevelLabel(tenths/10).length<=7);
});

test('the measured S3 −20 mark agrees with desk and motor travel', () => {
    const scale = faderScale(14304);
    assert.ok(Math.abs(positionToDb(scale.toMixer(6160)) + 20) < 0.000001);
    assert.equal(scale.toSurface(dbToPosition(-20)), 6160);
    for (let raw = 0; raw <= midiTop; raw++) {
        assert.equal(scale.toSurface(scale.toMixer(raw)), raw);
    }
    const otherCalibration = faderScale(12288);
    assert.equal(otherCalibration.toMixer(6144), mixerUnity / 2);
});


test('full printed scale from bottom to unity and the shared upper endpoint', () => {
    const scale = faderScale(14080);
    const marks = [[0,-200],[656,-60],[2656,-40],[3984,-30],[6240,-20],
                   [10064,-10],[12080,-5],[14080,0],[16368,10]];
    for (const [raw, db] of marks) {
        assert.ok(Math.abs(positionToDb(scale.toMixer(raw)) - db) < 0.000001);
        assert.equal(scale.toSurface(dbToPosition(db)), raw);
    }
    for (let raw = 0; raw <= midiTop; raw++)
        assert.equal(scale.toSurface(dbToPosition(positionToDb(scale.toMixer(raw)))), raw);
    assert.equal(scale.toMixer(16383), 1);
});
