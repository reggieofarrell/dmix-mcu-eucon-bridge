// Studio sends mixer addresses in display order, including stereo partners and returns.
export type NativeView = {idx:number; ids:string[]|null; unit:string};

export function parseNativeView(value:unknown):NativeView|undefined {
    if (!value || typeof value!=='object' || !('idx' in value) || !('ids' in value) ||
        !('unit' in value) || !['M','E'].includes(String(value.unit)) ||
        typeof value.idx!=='number' || !Number.isInteger(value.idx)) return;
    if (value.idx===-1 && value.ids===null) return {idx:-1,unit:String(value.unit),ids:null};
    if (!Array.isArray(value.ids) || value.ids.length>512 ||
        !value.ids.every(id=>typeof id==='string' && id.length>0 && id.length<64)) return;
    return {idx:value.idx,unit:String(value.unit),ids:value.ids.slice()};
}

// Studio's local list stores assigned strips. Its displayed list also includes linked partners.
export function expandViewLinks(view:NativeView,state:ReadonlyMap<string,unknown>):NativeView|undefined {
    if (!view.ids) return view;
    const order=new Set<string>();
    for (const id of view.ids) {
        const side=Number(state.get(id+'.linkedLR') ?? 0);
        if (side===0) {order.add(id);continue;}
        const ref=state.get(id+'.linked');
        if (typeof ref!=='string' || !/^[a-z]+\.\d+\.$/.test(ref)) return;
        const mate=ref.slice(0,-1);
        if ((side!==1 && side!==2) || state.get(mate+'.linked')!==id+'.' ||
            Number(state.get(mate+'.linkedLR'))!==3-side) return;
        if (side===2) order.add(mate);
        order.add(id);
        if (side===1) order.add(mate);
    }
    return {...view,ids:[...order]};
}
