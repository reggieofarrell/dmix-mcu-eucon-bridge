import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

test('port reservations survive the launcher and release with the last MIDI child', {
    skip: process.platform !== 'darwin', timeout:10000,
}, async () => {
    const home = await mkdtemp(join(tmpdir(),'dmix-port-test-'));
    const env = {...process.env, HOME:home};
    const moduleURL = new URL('../midi-port-ownership.ts',import.meta.url).href;
    const reserve = 'import {reserveMidiPorts} from ' + JSON.stringify(moduleURL) + ';';
    const probe = (...ports:string[]) => spawnSync(process.execPath, ['--input-type=module','-e',
        reserve+'reserveMidiPorts(process.argv.slice(1));', ...ports], {env, encoding:'utf8',timeout:2000});

    // The leaf holds the same descriptors as the native MIDI helper would.
    const leaf = 'console.log(process.pid); setInterval(()=>{},10000);';
    const owner = spawn(process.execPath,['--input-type=module','-e',reserve+`
        import {spawn} from 'node:child_process';
        const ports = reserveMidiPorts(['primary','extender']);
        spawn(process.execPath,['-e',${JSON.stringify(leaf)}],
            {stdio:['ignore','inherit','inherit',...ports]});
    `], {env,stdio:['ignore','pipe','inherit']});
    let leafPid:number|undefined;
    try {
        const [line] = await once(createInterface({input:owner.stdout}),'line');
        leafPid = Number(line);
        assert.ok(Number.isSafeInteger(leafPid) && leafPid>1);
        for (const ports of [['extender'],['primary'],['extender','primary'],['another','primary']]) {
            const result=probe(...ports);
            assert.equal(result.status,1);
            assert.match(result.stderr,/Another dMix bridge is using MIDI port/);
        }
        assert.equal(probe('another','independent').status,0);
        const exited = once(owner,'exit');
        owner.kill('SIGKILL');
        await exited;
        assert.equal(probe('primary').status,1);
        process.kill(leafPid,'SIGKILL');
        leafPid=undefined;
        await once(owner,'close');
        assert.equal(probe('extender','primary').status,0);
    } finally {
        owner.kill();
        if (leafPid) process.kill(leafPid,'SIGKILL');
        await rm(home,{recursive:true,force:true});
    }
});
