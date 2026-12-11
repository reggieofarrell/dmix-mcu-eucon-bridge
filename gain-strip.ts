import { BankGesture, type SurfaceActivity } from './bank-gesture.ts';

type Target = {key:string; label:string; min:number; step:number};
type DeskState = ReadonlyMap<string,unknown>;

export function gainTarget(channel:number, state:DeskState):Target|undefined {
    const input='i.'+(channel-1);
    const src=state.get(input+'.src'), tracking=state.get(input+'.gtrk');
    if (typeof src!=='string' || (tracking!==0 && tracking!==1)) return;
    const preamp=/^(?:(.+)\.)?h\.(0|[1-9]\d*)$/.exec(src);
    if (!preamp) {
        if (src.split('.').includes('h')) return;
        return {key:input+'.trim',label:'Trim',min:-50,step:0.1};
    }
    const unit=preamp[1]?.replace(/^\$/,'');
    if (unit && unit!==state.get('settings.hostname')) return;
    const key='h.'+preamp[2]+'.gain';
    if (!state.has(key)) return;
    return tracking ? {key:input+'.trim',label:'Trk',min:0,step:1} : {key,label:'Gain',min:0,step:1};
}

// Keep gesture confirmations in the native dB units used by the desk.
export class GainStrip {
    private channel:number;
    private state:DeskState;
    private send:(key:string,db:number)=>boolean;
    private fail:(message:string)=>void;
    private target?:Target;
    private valid=false;
    private activity?:SurfaceActivity;
    gesture:BankGesture;
    constructor(channel:number,state:DeskState,send:(key:string,db:number)=>boolean,fail:(message:string)=>void,activity?:SurfaceActivity) {
        this.channel=channel;this.state=state;this.send=send;this.fail=fail;this.activity=activity;
        this.gesture=this.newGesture();
        this.refresh(true);
    }
    private newGesture() {
        return new BankGesture(value=>{
            const target=this.target;
            const current=gainTarget(this.channel,this.state);
            if (!this.valid || !target || current?.key!==target.key || current?.min!==target.min) throw Error('Gain patch changed');
            return this.send(target.key,value);
        },this.fail,this.activity);
    }
    refresh(repatch:boolean) {
        if (repatch) {
            this.gesture.close();
            this.gesture=this.newGesture();
            this.valid=false;
            this.target=gainTarget(this.channel,this.state);
        }
        if (!this.target) return;
        const db=this.state.get(this.target.key);
        if (typeof db==='number' && Number.isFinite(db) && db>=(this.target.key.endsWith('.gain')?0:-50) && db<=50) {
            this.valid=true;
            this.gesture.observe(db);
        } else {
            this.valid=false;
            this.gesture.close();
            this.gesture=this.newGesture();
        }
    }
    get key() {return this.target?.key;}
    get writable() {return this.valid;}
    get label() {return this.valid && this.target ? this.target.label+' '+this.channel : 'Hold '+this.channel;}
    get readout() {
        const db=this.gesture.observedLevel;
        if (!this.valid || db===undefined) return '';
        const rounded=Number(db.toFixed(1));
        return (rounded>0?'+':'')+rounded.toFixed(1)+'dB';
    }
    get channelReadout() {
        const value=this.readout;
        if (!value) return this.label;
        const db=value.slice(0,-2).replace(/\.0$/,'');
        const spaced=this.channel+' '+db;
        return spaced.length<=7 ? spaced : String(this.channel)+db;
    }
    get position() {
        if (!this.valid || !this.target) return 0;
        const db=this.gesture.observedLevel ?? this.target.min;
        return Math.round(16383*Math.max(0,Math.min(1,(db-this.target.min)/(50-this.target.min))));
    }
    turn(steps: number) {
        if (!this.valid || !this.target || !Number.isInteger(steps) || !steps || Math.abs(steps)>63) return;
        const {min, step} = this.target;
        this.gesture.adjust(base => {
            if (base < min || base > 50) return base;
            // Ignore MCU acceleration on Gain. A fast report is still one fine adjustment.
            const db = (Math.round(base / step) + Math.sign(steps)) * step;
            return Number(Math.max(min, Math.min(50, db)).toFixed(1));
        });
    }
    move(position:number) {
        if (!this.target) return;
        const {min,step}=this.target;
        const db=min+position*(50-min)/16383;
        this.gesture.move(Number((Math.round(db/step)*step).toFixed(1)));
    }
}
