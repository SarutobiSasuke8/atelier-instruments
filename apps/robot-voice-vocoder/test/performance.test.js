import test from 'node:test';
import assert from 'node:assert/strict';
import {Voice,renderPerformance} from '../voice.js';
import {makeDemoVowel} from '../engine.js';
const x=makeDemoVowel(44100,.5);
test('freeze carries vowel over silence, legato keeps oscillator and moves to last note',()=>{
 const v=new Voice(44100),y=new Float32Array(128);
 v.configure({glide:60,notes:[[55,1]]});
 for(let i=0;i<8192;i+=128)v.run(x.subarray(i,i+128),y);
 const o=v.osc.get('lead');
 v.configure({glide:60,notes:[[55,1],[69,.9]],freeze:true,bend:2,vibrato:30});
 const z=new Float32Array(128);
 v.run(z,y);assert.ok(o.hz>196&&o.hz<440);
 for(let i=0;i<120;i++)v.run(z,y);
 assert.equal(o,v.osc.get('lead'));assert.ok(o.hz>439);assert.ok(v.bendNow>1.12);
 assert.ok(y.some(t=>Math.abs(t)>.004));assert.ok(v.e.frozen);
 v.configure({freeze:false,gate:true,notes:[]});
 for(let i=0;i<120;i++)v.run(z,y);
 assert.ok(y.every(t=>Math.abs(t)<.00001));
});
test('editing state, timing and formant changes sequenced audio with a gated rest',()=>{
 const note={time:.12,notes:[[57,.9]],shift:-5};
 const run=n=>renderPerformance(x,44100,[n,{time:.37,notes:[]}],{},.5);
 const y=run(note);assert.ok(y.slice(0,5292).every(t=>t===0));
 assert.ok(y.every(Number.isFinite));assert.deepEqual(y,run(note));
 for(const part of [{shift:5},{bend:-1},{time:0},{vibrato:70}])assert.notDeepEqual(y,run({...note,...part}));
});
