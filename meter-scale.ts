// dMix browser VU scale spans approximately 96 dB with zero dB at byte 240.
// MCU segment thresholds follow the customary 12-segment meter scale.
const thresholds=[-60,-50,-40,-30,-20,-14,-10,-8,-6,-4,-2,0];
export function meterSegment(sample:number) {
    const db=(sample-240)*2/5;
    let segment=0;
    while (segment<thresholds.length && db>=thresholds[segment]) segment++;
    return segment;
}

// One S3 meter per strip. Stereo desk feeds interleave left and right per physical slot.
const meterFamilies = [
    ['i','in',1], ['r','fxr',2], ['f','fx',2], ['s','sub',2],
    ['a','aux',1], ['x','mtx',1], ['xi','mxs',1], ['m','m',2],
] as const;

export function collectMeterPeaks(peaks:Record<string,number[]>, frame:Record<string,unknown>) {
    for (const [family,feed,width] of meterFamilies) {
        const encoded=frame[feed+'.pre'];
        if (typeof encoded!=='string' || encoded.length>4096) continue;
        const bytes=Buffer.from(encoded,'base64');
        const levels=peaks[family] ??= [];
        for (let offset=0;offset+width<=bytes.length;offset+=width) {
            const slot=offset/width;
            levels[slot]=Math.max(levels[slot] ?? 0,bytes[offset],bytes[offset+width-1]);
        }
    }
}
