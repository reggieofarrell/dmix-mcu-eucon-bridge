export const midiTop = 16368;
export const mixerUnity = 0.7647058823531552;

// dMix 2.0.4 uses native dB in its browser messages. VSKP's % key uses travel.
export function positionToDb(position: number) {
    if (!Number.isFinite(position) || position < 0 || position > 1) throw Error('Invalid dMix position');
    if (position === 0) return -200;
    if (position === mixerUnity) return 0;
    if (position === 1) return 10;
    const x = position;
    const exponent = x * (23.90844819639692 + x * (-26.23877598214595 + x * (12.195249692570245 - 0.4878099877028098 * x)));
    let gain = 0.0002676529517952372 * Math.exp(exponent);
    if (x < 0.055) gain *= Math.sin(Math.PI * x / 0.11);
    return Math.max(-200, 20 * Math.log10(gain));
}

export function dbToPosition(db: number) {
    if (!Number.isFinite(db) || db < -200 || db > 10) throw Error('Invalid dMix fader level');
    if (db === -200) return 0;
    if (db === 10) return 1;
    let low = 0, high = 1;
    for (let n = 0; n < 32; n++) {
        const mid = (low + high) / 2;
        if (positionToDb(mid) < db) low = mid;
        else high = mid;
    }
    return (low + high) / 2;
}

// Each pair relates physical MIDI travel to native dMix travel. Both directions
// use the same segments so a desk echo returns the motor to the same place.
type ScalePoint = readonly [raw: number, mixer: number];

function interpolate(points: ScalePoint[], value: number, source: 0 | 1) {
    const target = source === 0 ? 1 : 0;
    for (let i = 1; i < points.length; i++) {
        const left = points[i - 1], right = points[i];
        if (value === right[source]) return right[target];
        if (value < right[source]) {
            const fraction = (value - left[source]) / (right[source] - left[source]);
            return left[target] + fraction * (right[target] - left[target]);
        }
    }
    return points[points.length - 1][target];
}

export function faderScale(unity: number) {
    if (!Number.isInteger(unity) || unity <= 0 || unity >= midiTop) throw Error("Invalid S3 unity position");
    const points: ScalePoint[] = [[0, 0]];
    // Mac Studio strip 1, measured in a single pass using the printed ticks.
    // The MCU input saturated at both +6 and +10, so they share one top endpoint.
    if (unity === 14080) {
        for (const [raw, db] of [[656, -60], [2656, -40], [3984, -30],
                                 [6240, -20], [10064, -10], [12080, -5]]) {
            points.push([raw, dbToPosition(db)]);
        }
    }
    // Preserve the earlier calibration for launchers explicitly using its unity.
    if (unity === 14304) points.push([6160, dbToPosition(-20)]);
    points.push([unity, mixerUnity], [midiTop, 1]);
    return {
        toMixer(raw: number) {
            return interpolate(points, Math.min(midiTop, Math.max(0, raw)), 0);
        },
        toSurface(value: number) {
            if (!Number.isFinite(value) || value < 0 || value > 1) throw Error("Invalid mixer position");
            return Math.round(interpolate(points, value, 1));
        },
    };
}

// The S3 strip label has seven printable ASCII cells.
export function faderLevelLabel(db:number) {
    if (db===-200) return '-inf dB';
    const rounded=Number(db.toFixed(1));
    const number=(rounded>0 ? '+' : '')+rounded.toFixed(1);
    return (number.length<=5 ? number : rounded.toFixed(0))+'dB';
}
