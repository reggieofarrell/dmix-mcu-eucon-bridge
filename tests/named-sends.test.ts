import assert from 'node:assert/strict';
import test from 'node:test';
import {fork, type ChildProcess} from 'node:child_process';
import {once} from 'node:events';
import {cp, mkdir, mkdtemp, readdir, rename, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

test('send labels return to current source names across renames, repatches and rapid view changes', async()=>{
    const dir=await mkdtemp(join(tmpdir(),'named-sends-'));
    let worker:ChildProcess|undefined;
    try {
        const root=new URL('../',import.meta.url);
        for (const file of await readdir(root)) {
            if (file.endsWith('.ts')) await cp(new URL(file,root),join(dir,file));
        }
        await rename(join(dir,'fast-fader.ts'),join(dir,'desk-protocol.ts'));
        await writeFile(join(dir,'fast-fader.ts'),`
            export * from './desk-protocol.ts';
            export async function openStudioDesk(host, allocation, lost, keys, receive) {
                const values=new Map([...keys].map(k=>[k,k.endsWith('.name') || k.endsWith('.src') || k.endsWith('.linked') ? '' : 0]));
                values.set('i.1.name','Guitar Left');
                values.set('xi.0.src','i.1');
                process.on('message',m=>{
                    if (m.update) {
                        const [key,value]=m.update;
                        values.set(key,value);
                        receive(key,value);
                    }
                });
                return {state:values,close(){}};
            }
        `);
        await writeFile(join(dir,'setup.mjs'),`
            globalThis.fetch=async()=>Response.json({mode:'split',allocIdentity:'test',
                alloc:{matrix:0,instances:[{inputs:32,aux:2,fxRev:1,fxDel:0,fxhr:0}]}
            });
        `);
        await writeFile(join(dir,'meter-feed.ts'),'setInterval(()=>{},1000);');
        await mkdir(join(dir,'.build'));
        await writeFile(join(dir,'.build','midi-pipe'),`#!/usr/bin/env node
            require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
                if (line.startsWith('bank-ready')) console.log(line);
                if (line.includes(' label ') || line.includes(' cycle ')) console.log('sent '+line.replace(' cycle ',' label '));
            });
            console.log('ready');
        `,{mode:0o755});
        worker=fork(join(dir,'follow-bank.ts'),['desk','test','1','MCU','XT','14304','follow','off','main'],{
            cwd:dir,execArgv:['--import','./setup.mjs'],silent:true,
            env:{...process.env,HOME:dir,DMIX_INHERITED_MIDI_PORTS:'0',DMIX_STUDIO_LOCK:'1',DMIX_STUDIO_STREAM:'1'},
        });
        let output='';
        worker.stdout!.on('data',data=>{output+=data;});
        worker.stderr!.on('data',data=>{output+=data;});
        await once(worker,'message',{signal:AbortSignal.timeout(5000)});
        async function waitFor(line:string,start:number) {
            const until=Date.now()+5000;
            while (!output.slice(start).includes(line+'\n')) {
                assert.ok(worker!.exitCode===null && Date.now()<until,'Missing '+line+'\n'+output.slice(-500));
                await delay(15);
            }
        }
        function send(message:object) {const start=output.length;worker!.send(message);return start;}
        let start=send({view:'aux1'});
        await waitFor('sent 16 label Aux1',start);
        await waitFor('sent 2 label Gtr L',start);
        await waitFor('sent 16 label A In16',start);
        start=output.length;
        await waitFor('sent 2 label Aux1',start);
        await waitFor('sent 16 label Aux1',start);
        start=output.length;
        await waitFor('sent 2 label Gtr L',start);
        await waitFor('sent 16 label A In16',start);
        start=send({update:['i.1.name','Lead Vocal 12']});
        await waitFor('sent 2 label LdVox12',start);
        start=send({update:['i.1.aux.0.value',-18.3]});
        await waitFor('sent 2 label -18.3dB',start);
        start=output.length;
        await waitFor('sent 16 label Aux1',start);
        assert.doesNotMatch(output.slice(start),/sent 2 label (Aux1|LdVox12)\n/);
        await waitFor('sent 2 label LdVox12',start);
        start=send({view:'hold'});
        await delay(60);
        send({view:'fx1'});
        await waitFor('sent 2 label FX1',start);
        start=send({view:'mtx1'});
        await waitFor('sent 12 label MTX1',start);
        await waitFor('sent 1 label LdVox12',start);
        await waitFor('sent 12 label None',start);
        const matrixChange=send({update:['xi.0.mtx.0.value',-6]});
        await waitFor('sent 1 label -6.0dB',matrixChange);
        await waitFor('sent 1 label LdVox12',matrixChange);
        assert.doesNotMatch(output,/ label Hold\n/);
        await waitFor('sent 13 label -',start);
        start=send({update:['i.1.name','Snare Bottom']});
        await waitFor('sent 1 label Snr Bot',start);
        start=send({update:['xi.0.src','a.0']});
        await waitFor('sent 1 label A Aux1',start);
        start=send({view:'hold'});
        await delay(100);
        assert.doesNotMatch(output.slice(start),/ label Hold\n/);
        await waitFor('sent 16 label Hold',start);
        start=send({view:'main'});
        await waitFor('sent 2 label Snr Bot',start);
        start=output.length;
        await delay(600);
        assert.doesNotMatch(output.slice(start),/ label (Aux1|FX1|MTX1|None)\n/);
    } finally {
        if (worker && worker.exitCode===null && !worker.signalCode) {
            const closed=once(worker,'close');worker.kill();await closed;
        }
        await rm(dir,{recursive:true,force:true});
    }
});
