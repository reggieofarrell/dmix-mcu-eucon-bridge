import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFile, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

for (const failure of ['disconnect','killed worker']) {
    test('launcher resumes after '+failure+' and stops on a permanent failure',async()=>{
        const dir=await mkdtemp(join(tmpdir(),'dmix-reconnect-'));
        try {
            await copyFile(new URL('../midi-port-ownership.ts',import.meta.url),join(dir,'midi-port-ownership.ts'));
            await copyFile(new URL('../run-bank.ts',import.meta.url),join(dir,'run-bank.ts'));
            await writeFile(join(dir,'follow-bank.ts'),`
                import {appendFileSync} from 'node:fs';
                const first=Number(process.argv[4]);
                appendFileSync('attempts',first+'\\n');
                if (first===1) process.send({first:18,selected:21},()=>{
                    if (process.env.TEST_FAILURE==='disconnect') process.exit(75);
                    else process.kill(process.pid,'SIGKILL');
                });
                else process.exit(process.env.DMIX_RESUME_SELECTED_INPUT==='21' ? 1 : 2);
            `);
            const child=spawn(process.execPath,['run-bank.ts','desk','allocation','1','primary','extender','14304','live'],{
                cwd:dir,stdio:'ignore',timeout:5000,env:{...process.env,HOME:dir,TEST_FAILURE:failure,DMIX_BRIDGE_CONFIG:join(dir,'config.json')},
            });
            const [code]=await once(child,'close');
            assert.equal(code,1);
            const stored=JSON.parse(await readFile(join(dir,'config.json'),'utf8'));
            assert.deepEqual(stored.args,['desk','allocation','18','primary','extender','14304','live']);
            assert.equal(await readFile(join(dir,'attempts'),'utf8'),'1\n18\n');
        } finally {
            await rm(dir,{recursive:true,force:true});
        }
    });
}

test('a silent Studio observer disarms the worker and a fresh capture supplies the new page',async()=>{
    const dir=await mkdtemp(join(tmpdir(),'dmix-view-recovery-'));
    let child:ReturnType<typeof spawn>|undefined;
    try {
        await mkdir(join(dir,'.build'));
        await copyFile(new URL('../midi-port-ownership.ts',import.meta.url),join(dir,'midi-port-ownership.ts'));
        await copyFile(new URL('../run-bank.ts',import.meta.url),join(dir,'run-bank.ts'));
        await writeFile(join(dir,'.build','studio-view'),`#!/usr/bin/env node
            const fs=require('node:fs');
            const first=!fs.existsSync('opened');
            fs.appendFileSync('opened','1');
            if (first) {
                console.log('aux2');
                setInterval(()=>{},10000);
            } else {
                console.log('fx2');
                setInterval(()=>console.log('fx2'),240);
            }
        `,{mode:0o755});
        await writeFile(join(dir,'follow-bank.ts'),`
            import {appendFileSync} from 'node:fs';
            process.send('studio-ready');
            process.on('message',({view})=>{
                appendFileSync('views',view+'\\n');
                if (view==='fx2') process.exit(0);
            });
        `);
        child=spawn(process.execPath,['run-bank.ts','desk','allocation','1','primary','extender','14304','live','A','studio'],{
            cwd:dir,stdio:'ignore',timeout:12000,env:{...process.env,HOME:dir,DMIX_BRIDGE_CONFIG:join(dir,'config.json')},
        });
        const [code]=await once(child,'close');
        assert.equal(code,0);
        assert.deepEqual((await readFile(join(dir,'views'),'utf8')).trim().split('\n').slice(-3),['aux2','hold','fx2']);
        assert.equal(await readFile(join(dir,'opened'),'utf8'),'11');
    } finally {
        child?.kill();
        await rm(dir,{recursive:true,force:true});
    }
});

test('status follows confirmed banks, Hold and reconnection', {skip:process.platform !== 'darwin'}, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dmix-status-'));
    try {
        await mkdir(join(dir, '.build'));
        await copyFile(new URL('../midi-port-ownership.ts',import.meta.url),join(dir,'midi-port-ownership.ts'));
        await copyFile(new URL('../run-bank.ts', import.meta.url), join(dir, 'run-bank.ts'));
        await writeFile(join(dir, '.build', 'bridge-status'), '#!/bin/sh\ncat > states\n', {mode:0o755});
        await writeFile(join(dir, '.build', 'studio-view'), `#!/usr/bin/env node
            const fs = require('node:fs');
            function report() { console.log(fs.existsSync('next') ? 'mtx1' : 'main'); }
            report();
            setInterval(report, 100);
        `, {mode:0o755});
        await writeFile(join(dir, 'follow-bank.ts'), `
            import {existsSync, writeFileSync} from 'node:fs';
            process.send('studio-ready');
            process.on('message', ({view}) => {
                if (view === 'hold') return;
                if (view === 'main') {
                    process.send({first:17, last:32, view, layer:'main'});
                    writeFileSync('next', '');
                } else if (!existsSync('retry')) {
                    process.send({heldView:view}, () => {
                        writeFileSync('retry', '');
                        process.exit(75);
                    });
                } else {
                    process.send({first:1, last:12, view, layer:view}, () => process.exit(0));
                }
            });
        `);
        const child = spawn(process.execPath, ['run-bank.ts','desk','allocation','17','p','x','14304','follow','A','studio'], {
            cwd:dir, stdio:'ignore', timeout:6000,
            env:{...process.env, HOME:dir, DMIX_BRIDGE_CONFIG:join(dir, 'config.json'), DMIX_BRIDGE_MENU:'1'},
        });
        const [code] = await once(child, 'close');
        assert.equal(code, 0);
        const states = (await readFile(join(dir, 'states'), 'utf8')).trim().split('\n');
        const confirmed = states.filter(s => s.startsWith('Read-only') || s.startsWith('Live'));
        assert.deepEqual(confirmed, ['Read-only\tMain · Mixer A inputs 17–32', 'Read-only\tMatrix 1 · Mixer A matrix sources 1–12']);
        const main = states.indexOf(confirmed[0]);
        const hold = states.findIndex((s, i) => i > main && s.startsWith('Hold'));
        const retry = states.findIndex(s => s.startsWith('Reconnecting'));
        assert.ok(hold > main && retry > hold && states.indexOf(confirmed[1]) > retry);
        assert.equal(JSON.parse(await readFile(join(dir,'config.json'),'utf8')).args[2], '17');
    } finally {
        await rm(dir, {recursive:true, force:true});
    }
});

test('remembered View following restores the confirmed View offset across a worker reconnect', {skip:process.platform!=='darwin'}, async()=>{
    const dir=await mkdtemp(join(tmpdir(),'dmix-remember-'));
    const config=join(dir,'connection.json');
    const env={...process.env,HOME:dir,DMIX_BRIDGE_CONFIG:config,DMIX_BRIDGE_MENU:'0'};
    try {
        await mkdir(join(dir,'.build'));
        for (const file of ['run-bank.ts','midi-port-ownership.ts'])
            await copyFile(new URL('../'+file,import.meta.url),join(dir,file));
        await writeFile(config,JSON.stringify({version:1,args:['desk','allocation','1','MCU','XT','14304','live','A','studio']}));
        await writeFile(join(dir,'.build','studio-view'),'#!/bin/sh\nwhile true; do echo main; sleep 0.2; done\n',{mode:0o755});
        await writeFile(join(dir,'studio-groups.py'),`import json,sys
print(json.dumps({'idx':2,'unit':'E','ids':['i.'+str(i) for i in range(32)]}),flush=True)
sys.stdin.read()`);
        await writeFile(join(dir,'follow-bank.ts'),`
            import {existsSync,writeFileSync} from 'node:fs';
            process.on('message',({view,group,groupRevision,groupOffset})=>{
                if (!group || view!=='main') return;
                if (existsSync('retry')) process.exit(process.env.DMIX_NATIVE_VIEWS==='1' && group.idx===2 && groupOffset===16 ? 0 : 1);
                writeFileSync('retry','');
                process.send({view,first:1,last:16,groupNumber:3,groupRevision,groupOffset:16,layer:'main'},()=>process.exit(75));
            });
            process.send('studio-ready');`);
        for (const args of [['--studio-views','on'],[]]) {
            const child=spawn(process.execPath,['run-bank.ts',...args],{cwd:dir,env,stdio:'ignore',timeout:6000});
            assert.deepEqual(await once(child,'close'),[0,null]);
        }
        assert.equal(await readFile(join(dir,'retry'),'utf8'),'');
    } finally {await rm(dir,{recursive:true,force:true});}
});
