// Encoder turns are relative. Keep the accumulated target while one write is in flight.
export class BankPan {
    value?: number;
    private target?: number;
    private pending?: number;
    private timer?: ReturnType<typeof setTimeout>;
    private send: (value: number) => void;
    private fail: (why: string) => void;
    constructor(send: (value: number) => void, fail: (why: string) => void) {
        this.send = send;
        this.fail = fail;
    }
    turn(steps: number) {
        if (this.value === undefined || !Number.isInteger(steps) || !steps || Math.abs(steps)>63) return;
        const next = (this.target ?? this.value) + steps / 100;
        this.target = Math.max(0, Math.min(1, Math.round(next * 1e8) / 1e8));
        this.flush();
    }
    observe(value: number) {
        this.value = value;
        if (this.pending === undefined || Math.abs(this.pending-value)>1e-6) return;
        clearTimeout(this.timer);
        this.pending = undefined;
        this.flush();
    }
    close() {
        clearTimeout(this.timer);
        this.pending=undefined;
        this.target=undefined;
        this.value=undefined;
    }
    private flush() {
        if (this.pending !== undefined || this.target === undefined || this.value === undefined) return;
        if (Math.abs(this.target-this.value)<=1e-6) { this.target=undefined; return; }
        this.pending=this.target;
        this.timer=setTimeout(()=>this.fail('Desk did not confirm pan'),750);
        try { this.send(this.pending); } catch (error) { this.fail(String(error)); }
    }
}

export function panIndicator(pan: number) {
    return 1 + Math.round(pan * 10);
}

export function panText(pan: number) {
    const distance = Math.round(Math.abs(pan - 0.5) * 200);
    if (distance === 0) return 'Pan C';
    const side = pan < 0.5 ? 'L' : 'R';
    return distance === 100 ? 'Hard ' + side : 'Pan ' + side + distance;
}
