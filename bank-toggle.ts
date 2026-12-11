// The desk subscription drives the LED. A second tap can arrive before it echoes the first.
export class BankToggle {
    value?: boolean;
    held = false;
    private pending?: boolean;
    private queuedToggle = false;
    private timer?: ReturnType<typeof setTimeout>;
    private send: (value: boolean) => void;
    private fail: (reason: string) => void;

    constructor(send: (value: boolean) => void, fail: (reason: string) => void) {
        this.send = send;
        this.fail = fail;
    }
    press(enabled: boolean) {
        if (this.held) return;
        this.held = true;
        if (!enabled || this.value === undefined) return;
        if (this.pending !== undefined) this.queuedToggle = !this.queuedToggle;
        else this.write(!this.value);
    }
    release() { this.held = false; }
    observe(value: boolean) {
        this.value = value;
        if (this.pending !== value) return;
        this.pending = undefined;
        clearTimeout(this.timer);
        if (this.queuedToggle) {
            this.queuedToggle = false;
            this.write(!value);
        }
    }
    close() { clearTimeout(this.timer); }
    private write(value: boolean) {
        this.pending = value;
        this.timer = setTimeout(() => this.fail('Desk did not confirm button change'), 750);
        try { this.send(value); } catch (error) { this.fail(String(error)); }
    }
}
