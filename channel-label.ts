// Each MCU strip has seven printable ASCII cells.
const width = 7;
const abbreviations = new Map(Object.entries({
    acoustic:'Ac', background:'BG', backing:'Bkg', bottom:'Bot', channel:'Ch', chorus:'Cho',
    condenser:'Cnd', drums:'Dr', electric:'El', floor:'Fl', guitar:'Gtr',
    guitars:'Gtrs', keyboard:'Keys', keyboards:'Keys', lead:'Ld', left:'L',
    microphone:'Mic', overhead:'OH', overheads:'OH', percussion:'Perc',
    piano:'Pno', return:'Rtn', right:'R', rhythm:'Rhy', snare:'Snr',
    synthesizer:'Syn', talkback:'TB', vocal:'Vox', vocals:'Vox',
}));

function printable(name:string|undefined) {
    return (name ?? '').normalize('NFKD').replace(/\p{M}/gu,'')
        .replace(/[^ -~]+/g,' ').trim();
}

function squeeze(word:string, size:number) {
    if (word.length<=size) return word;
    if (/^\d+$/.test(word)) return word.slice(-size);
    const consonants=word[0]+word.slice(1).replace(/[aeiou]/gi,'');
    if (consonants.length>=size) return consonants.slice(0,size);
    // Keep the earliest vowels for which there is space.
    let vowels=size-consonants.length;
    let result=word[0];
    for (const letter of word.slice(1)) {
        if (/[aeiou]/i.test(letter)) {
            if (vowels===0) continue;
            vowels--;
        }
        result+=letter;
    }
    return result;
}

function compact(name:string, size:number):string {
    if (name.length<=size) return name;
    const words=name.replace(/([a-z])([A-Z])/g,'$1 $2').match(/[A-Za-z]+|\d+/g) ?? [];
    if (!words.length) return name.slice(0,size);
    let parts=words.map(word=>abbreviations.get(word.toLowerCase()) ?? word);
    if (parts.join(' ').length<=size) return parts.join(' ');
    if (parts.join('').length<=size) return parts.join('');
    // Keep the start of the name and its qualifiers when even initials would overflow.
    if (parts.length>size) parts=size===1 ? parts.slice(-1) : [parts[0],...parts.slice(1-size)];
    const lengths=parts.map(()=>1);
    let remaining=size-parts.length;
    // Reserve digits first (often a mic, player or take number).
    for (let i=parts.length-1;i>=0 && remaining>0;i--) {
        if (!/^\d+$/.test(parts[i])) continue;
        const extra=Math.min(remaining,parts[i].length-1);
        lengths[i]+=extra;remaining-=extra;
    }
    while (remaining>0) {
        let best=0;
        for (let i=1;i<parts.length;i++) {
            if (parts[i].length/lengths[i]>parts[best].length/lengths[best]) best=i;
        }
        lengths[best]++;remaining--;
    }
    return parts.map((part,i)=>squeeze(part,lengths[i])).join('');
}

export function channelLabel(name:string|undefined, channel:number) {
    return compact(printable(name) || 'A In'+channel,width);
}

// Resolve ambiguity across the whole mixer, so banking cannot change a channel's label.
export function channelLabels(channels:ReadonlyArray<{channel:number;name?:string}>) {
    const labels=channels.map(s=>channelLabel(s.name,s.channel));
    const groups=new Map<string,number[]>();
    labels.forEach((label,i)=>{
        const key=label.toLowerCase();
        if (!groups.has(key)) groups.set(key,[]);
        groups.get(key)!.push(i);
    });
    const used=new Set(groups.keys());
    for (const group of groups.values()) {
        if (group.length===1) continue;
        // Give an existing short name (or an unnamed input's default) first claim.
        const keep=group.find(i=>(printable(channels[i].name) || 'A In'+channels[i].channel)===labels[i]);
        for (const i of group) {
            if (i===keep) continue;
            const source=printable(channels[i].name) || labels[i];
            const number='#'+channels[i].channel;
            let label=compact(source,width-number.length)+number;
            // A user may already have named another input exactly like a generated label.
            for (let n=1;used.has(label.toLowerCase());n++) {
                const suffix=number+'.'+n.toString(36);
                label=compact(source,width-suffix.length)+suffix;
            }
            used.add(label.toLowerCase());
            labels[i]=label;
        }
    }
    return labels;
}
