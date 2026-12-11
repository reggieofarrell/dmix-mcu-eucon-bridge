import test from 'node:test';
import assert from 'node:assert/strict';
import {collectMeterPeaks,meterSegment} from '../meter-scale.ts';

test('meter levels are monotonic and never encode a latched overload command',()=>{
    assert.deepEqual([0,89,90,190,205,215,235,240,255].map(meterSegment),[0,0,1,5,6,7,11,12,12]);
    for (let n=1;n<256;n++) assert.ok(meterSegment(n)>=meterSegment(n-1));
});

test('custom View meters preserve physical slots and peak both sides of stereo feeds',()=>{
    const frame=(values:number[])=>Buffer.from(values).toString('base64');
    const peaks:Record<string,number[]>={};
    collectMeterPeaks(peaks,{'fxr.pre':frame([15,30,0,0,55,11]),'aux.pre':frame([2,9]),'mxs.pre':frame([32,8]),'m.pre':frame([120,105])});
    collectMeterPeaks(peaks,{'fxr.pre':frame([7,8,64,7,6,60]),'aux.pre':frame([1,10])});
    assert.deepEqual(peaks,{r:[30,64,60],a:[2,10],xi:[32,8],m:[120]});
});
