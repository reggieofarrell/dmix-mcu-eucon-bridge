// CoreMIDI endpoints can survive an S3 idle/wake cycle without a disconnect.
// Only physical control input renews this clock; outgoing meters and desk echoes do not.
export class SurfaceActivity {
    private lastInput?: number;
    private epoch = 0;
    private now: () => number;

    constructor(now: () => number = Date.now) {
        this.now = now;
    }

    current(time = this.now()) {
        if (this.lastInput !== undefined && time - this.lastInput >= 60_000) {
            this.lastInput = undefined;
            this.epoch++;
        }
        return this.epoch;
    }

    input() {
        const time = this.now();
        this.current(time);
        this.lastInput = time;
    }
}

// Each strip keeps its own latest target and independent desk confirmation.
export class BankGesture {
    private touching = false;
    private active = false;
    private latest?: number;
    private pending?: number;
    private level?: number;
    private retry?: ReturnType<typeof setTimeout>;
    private timeout?: ReturnType<typeof setTimeout>;
    private send: (db: number) => boolean;
    private fail: (why: string) => void;
    private activity?: SurfaceActivity;
    private touchEpoch?: number;
    constructor(send: (db: number) => boolean, fail: (why: string) => void, activity?: SurfaceActivity) {
        this.activity = activity;
        this.send = send;
        this.fail = fail;
    }
    get observedLevel() { return this.level; }
    private expireTouch() {
        if (this.touchEpoch !== undefined && this.touchEpoch !== this.activity?.current()) this.close();
    }
    get held() { this.expireTouch(); return this.touching; }
    get blocksMotor() { return this.held || this.active; }
    down(enabled: boolean) {
        this.expireTouch();
        if (this.touching) return;
        this.touchEpoch = this.activity?.current();
        this.touching = true;
        this.active = enabled;
    }
    move(db: number) {
        this.expireTouch();
        if (!this.touching || !this.active) return;
        this.latest = db;
        this.flush();
    }
    // A relative encoder can issue several turns before the first desk echo.
    adjust(nextLevel: (base: number) => number) {
        this.expireTouch();
        const base = this.latest ?? this.pending ?? this.level;
        if (this.touching || base === undefined) return;
        const next = nextLevel(base);
        if (next === base) return;
        this.touchEpoch = this.activity?.current();
        this.active = true;
        this.latest = next;
        this.flush();
    }
    up() {
        this.touching = false;
        this.flush();
    }
    observe(db: number) {
        this.level = db;
        if (this.pending !== undefined && Math.abs(this.pending - db) < 0.00001) {
            this.pending = undefined;
            clearTimeout(this.timeout);
        }
        this.flush();
    }
    close() {
        this.touching = false;
        this.touchEpoch = undefined;
        this.pending = undefined;
        this.latest = undefined;
        this.active = false;
        clearTimeout(this.retry);
        clearTimeout(this.timeout);
        this.retry = undefined;
        this.timeout = undefined;
    }
    private flush() {
        this.expireTouch();
        if (!this.active || this.pending !== undefined) return;
        const db = this.latest;
        if (db !== undefined && (this.level === undefined || Math.abs(db - this.level) >= 0.00001)) {
            try {
                if (!this.send(db)) {
                    this.retry ??= setTimeout(() => { this.retry = undefined; this.flush(); }, 2);
                    return;
                }
            } catch (error) { this.fail(String(error)); return; }
            this.pending = db;
            this.timeout = setTimeout(() => this.fail('Desk did not confirm level ' + db), 750);
        }
        this.latest = undefined;
        if (!this.touching && this.pending === undefined) this.active = false;
    }
}
