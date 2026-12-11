// A nudged window stays in place if it already contains the selected input.
export function bankForInput(first:number, input:number, inputCount:number) {
    if (input>=first && input<first+16) return first;
    const aligned=1+16*Math.floor((input-1)/16);
    return Math.min(aligned,inputCount-15);
}
