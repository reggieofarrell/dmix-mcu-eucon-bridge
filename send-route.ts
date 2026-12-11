export type SendRoute = {
    label: string; prefix: 'i'|'xi'; field: string; count: number;
};

type Instance = {inputs:number; aux:number; sub?:number; fxRev:number; fxDel:number; fxhr:number};
type Allocation = {matrix:number; cue?:(number|null)[]; instances:Instance[]};

export function fxSlots(instance:Instance, revStart=0, delStart=0, rackStart=0) {
    return [...[0,1,5].slice(revStart, revStart+instance.fxRev),
        ...[2,3,4].slice(delStart, delStart+instance.fxDel),
        ...Array.from({length:instance.fxhr}, (_,i)=>6+rackStart+i)];
}

// Matrix patch keys use console-wide slots, even when Studio displays mixer-local numbers.
export function matrixPatchLabels(allocation:Allocation) {
    const labels = new Map<string,string>();
    let input = 0, aux = 0, sub = 0, rev = 0, delay = 0, rack = 0;
    function stereo(prefix:string, pair:number, base:string) {
        if (base.length>6) base=base.replace(' ','');
        labels.set(prefix+'.'+(2*pair), base+'L');
        labels.set(prefix+'.'+(2*pair+1), base+'R');
    }
    allocation.instances.forEach((instance,index)=>{
        const mixer = String.fromCharCode(65+index)+' ';
        for (let i=1;i<=instance.inputs;i++) labels.set('i.'+input++, mixer+'In'+i);
        for (let i=1;i<=instance.aux;i++) labels.set('aux.'+aux++, mixer+'Aux'+i);
        if (index===0) stereo('m',0,mixer+'Main');
        else stereo('sub',sub++,mixer+'Main');
        for (let i=1;i<=(instance.sub ?? 0);i++) stereo('sub',sub++,mixer+'Sub'+i);
        fxSlots(instance,rev,delay,rack).forEach((slot,i)=>{
            stereo('f',slot,mixer+'FX'+(i+1));
            stereo('r',slot,mixer+'FXR'+(i+1));
        });
        rev+=instance.fxRev; delay+=instance.fxDel; rack+=instance.fxhr;
    });
    const cues=allocation.cue ?? [0,1];
    cues.forEach((owner,pair)=>{
        if (owner==null || !allocation.instances[owner]) return;
        const peers=cues.flatMap((v,i)=>v===owner ? [i] : []);
        const number=peers.length>1 ? String(peers.indexOf(pair)+1) : '';
        stereo('hp',pair,String.fromCharCode(65+owner)+' Mon'+number);
    });
    return labels;
}

export function matrixPatchLabel(src:string, labels:ReadonlyMap<string,string>, hostname?:unknown) {
    if (src==='') return 'None';
    const qualified=/^\$([^.]+)\.(.+)$/.exec(src);
    if (qualified && !hostname) return 'Unit';
    if (qualified && qualified[1]!==hostname) return 'Remote';
    const key=(qualified?.[2] ?? src).replace(/^a\./,'aux.').replace(/^s\./,'sub.');
    return labels.get(key) ?? 'Other';
}

export function sendRoute(view:string, allocation:Allocation):SendRoute {
    const match=/^(aux|fx|mtx)([1-9]\d*)$/.exec(view);
    if (!match) throw Error('Unknown send view '+view);
    const [,kind,raw]=match;
    const bus=Number(raw), a=allocation.instances[0];
    let physical=bus-1;
    if (kind==='fx') {
        // 2.0.4 splits internal reverb and delay engines before assigning rack slots.
        physical=fxSlots(a)[bus-1];
    }
    if (!Number.isInteger(physical) || (kind==='aux' && bus>a.aux) ||
        (kind==='mtx' && (allocation.matrix!==0 || bus>12))) throw Error('Send outside Mixer A allocation: '+view);
    return {label:(kind==='aux'?'Aux':kind.toUpperCase())+bus,prefix:kind==='mtx'?'xi':'i',
        field:kind+'.'+physical,count:kind==='mtx'?12:a.inputs};
}
