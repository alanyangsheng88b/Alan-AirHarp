import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {HarpModel,ContinuousStringCollider} from '../src/harp/geometry.ts';
import {curvePoints,elasticImpulse} from '../src/harp/elastic-string.ts';
const source=readFileSync(new URL('../public/worklets/physical-string-processor.js',import.meta.url),'utf8');
function render(position:number,velocity=.8,damp=false){
 let C: new()=>{port:{onmessage:(e:unknown)=>void};process:(i:unknown[],o:Float32Array[][])=>boolean};
 const ctx={sampleRate:48000,currentFrame:0,AudioWorkletProcessor:class{port={onmessage:(_e:unknown)=>{}};},registerProcessor:(_n:string,c:unknown)=>{C=c as typeof C;}};
 runInNewContext(source,ctx);const p=new C!();
 p.port.onmessage({data:{type:'pluck',frequency:220,position,velocity,brightness:.8,instrument:'steel',sustain:1}});
 const samples:number[]=[];
 for(let i=0;i<100;i++){if(damp&&i===40)p.port.onmessage({data:{type:'damp'}});const out=new Float32Array(128);p.process([],[[out]]);samples.push(...out);ctx.currentFrame+=128;}
 return samples;
}
function harmonic(a:number[],h:number){let re=0,im=0;for(let i=512;i<4096;i++){const w=.5-.5*Math.cos(2*Math.PI*(i-512)/3584),phase=2*Math.PI*220*h*i/48000;re+=a[i]*w*Math.cos(phase);im+=a[i]*w*Math.sin(phase);}return Math.hypot(re,im);}
test('position-dependent spectrum: central even mode suppression and bright near-end',()=>{
 const middle=render(.5),edge=render(.12);
 const mid=harmonic(middle,2)/harmonic(middle,1),end=harmonic(edge,2)/harmonic(edge,1);
 assert.ok(end>mid*2,'second harmonic should be stronger at the end');
 assert.ok(end>.12);
});
test('touch damping reduces a ringing voice',()=>{
 const dry=render(.2),muted=render(.2,.8,true);
 const energy=(a:number[])=>a.slice(9000).reduce((s,v)=>s+v*v,0);
 assert.ok(energy(muted)<energy(dry)*.15);
});
test('slow approach bends, releases once and preserves fixed endpoints',()=>{
 const m=new HarpModel(),s=m.add({x:.1,y:.5},{x:.9,y:.5},60,0)!;
 const touched:number[]=[],c=new ContinuousStringCollider(.09,75,250,.007,id=>touched.push(id));
 c.sample('r',{x:.5,y:.44},0,[s]);assert.equal(c.sample('r',{x:.5,y:.482},40,[s]).length,0);
 assert.equal(c.sample('r',{x:.5,y:.505},80,[s]).length,0);
 assert.ok(curvePoints(s)[12].y>.51);
 const hit=c.sample('r',{x:.5,y:.53},120,[s]);
 assert.equal(hit.length,1);assert.ok(hit[0].release);assert.equal(touched.length,1);
 assert.deepEqual(curvePoints(s)[0],s.a);assert.deepEqual(curvePoints(s).at(-1),s.b);
});
test('fast sweep deposits directional displacement and superposes',()=>{
 const m=new HarpModel(),s=m.add({x:.1,y:.5},{x:.9,y:.5},60,0)!;
 elasticImpulse(s,.5,.5,-1);const first=curvePoints(s)[12].y;assert.ok(first<.5);
 elasticImpulse(s,.5,.5,-1);assert.ok(curvePoints(s)[12].y<first);
 assert.deepEqual(curvePoints(s)[0],s.a);assert.deepEqual(curvePoints(s).at(-1),s.b);
});
