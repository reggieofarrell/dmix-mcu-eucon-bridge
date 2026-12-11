import test from 'node:test';
import assert from 'node:assert/strict';
import {channelLabel,channelLabels} from '../channel-label.ts';

test('short names, accents, empty names and unsupported text fit the MCU',()=>{
    assert.equal(channelLabel('OH-L',1),'OH-L');
    assert.equal(channelLabel('Bass DI',2),'Bass DI');
    assert.equal(channelLabel('Flûte',3),'Flute');
    assert.equal(channelLabel(undefined,64),'A In64');
    assert.equal(channelLabel('合唱',12),'A In12');
    assert.match(channelLabel('Mic\nLead',11),/^[ -~]{1,7}$/);
});
test('long names retain meaningful words, stereo sides and input numbers',()=>{
    for (const [name,label] of Object.entries({
        'Guitar Left':'Gtr L','Guitar Right':'Gtr R','Snare Bottom':'Snr Bot',
        'AcousticGuitarLeft':'AcGtrL','Floor Tom 12':'FlTom12','Lead Vocal 12':'LdVox12',
    })) assert.equal(channelLabel(name,1),label);
    for (const name of ['A very long instrument name from stage Left','Track 000123456789','!!!!!!!!!'])
        assert.match(channelLabel(name,1),/^[ -~]{1,7}$/);
});
test('off-bank collisions reserve short names and refresh after a rename',()=>{
    const inputs=Array.from({length:64},(_,i)=>({channel:i+1,name:''}));
    inputs[0].name='Guitar Left';
    assert.equal(channelLabels(inputs)[0],'Gtr L');
    inputs[60].name='Gtr L';
    const duplicates=channelLabels(inputs);
    assert.equal(duplicates[60],'Gtr L');
    assert.equal(duplicates[0],'Gtr L#1');
    inputs[61].name='Gtr L#1';
    const reserved=channelLabels(inputs);
    assert.equal(reserved[61],'Gtr L#1');
    assert.equal(new Set(reserved.map(s=>s.toLowerCase())).size,64);
    inputs[60].name='Guitar Right';
    assert.equal(channelLabels(inputs)[0],'Gtr L');
});
test('identical long names have distinct printable labels for every input',()=>{
    const inputs=Array.from({length:64},(_,i)=>({channel:i+1,name:'Acoustic Guitar Right'}));
    const labels=channelLabels(inputs);
    assert.equal(new Set(labels).size,64);
    labels.forEach((label,i)=>{
        assert.ok(label.endsWith('#'+(i+1)));
        assert.match(label,/^[ -~]{1,7}$/);
    });
});
