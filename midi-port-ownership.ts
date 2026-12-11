// The macOS bridge holds a kernel lock for each MIDI port it drives. Keep the
// same open file descriptions in the launcher, worker and CoreMIDI child.
import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, mkdirSync, openSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// Darwin <sys/fcntl.h>. Node exposes O_NONBLOCK but omits O_EXLOCK.
const darwinExclusiveLock = 0x20;
export function reserveMidiPorts(ports: string[], inherited = false): number[] {
    if (process.platform !== 'darwin') return []; // The Windows MIDI helper reserves each resolved WinMM endpoint.
    const directory = join(homedir(), 'Library', 'Application Support', 'dMix Surface Bridge', 'ports');
    mkdirSync(directory, {recursive:true, mode:0o700});
    const owned: number[] = [];
    const names = ports.map(port => port.normalize('NFC')).sort();
    try {
        for (const name of names) {
            const key = createHash('sha256').update(name).digest('hex');
            const path = join(directory, key + '.lock');
            if (inherited) {
                // fd 3 carries Node IPC. The remaining descriptors follow in sorted port order.
                const fd = 4 + owned.length;
                const actual = fstatSync(fd, {bigint:true});
                const expected = statSync(path, {bigint:true});
                if (!actual.isFile() || actual.dev !== expected.dev || actual.ino !== expected.ino)
                    throw Error('MIDI reservation does not match ' + name);
                owned.push(fd);
            } else {
                const flags = constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW |
                    constants.O_NONBLOCK | darwinExclusiveLock;
                try {
                    owned.push(openSync(path, flags, 0o600));
                } catch (error) {
                    const code = (error as NodeJS.ErrnoException).code;
                    if (code !== 'EAGAIN' && code !== 'EWOULDBLOCK') throw error;
                    console.error('Another dMix bridge is using MIDI port "' + name + '".');
                    process.exit(1);
                }
            }
        }
    } catch (error) {
        for (const fd of owned) closeSync(fd);
        throw error;
    }
    // Leave lock files in place. Unlinking one could let two owners lock distinct inodes.
    return owned;
}
