import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {HarpModel} from '../src/harp/geometry.ts';
import {curvePoints,elasticImpulse,stepElastic} from '../src/harp/elastic-string.ts';

const source=readFileSync(new URL('../public/worklets/physical-string-processor.js',import.meta.url),'utf8');
test('all six physical presets ring, decay and stay finite at 48kHz',()=>{
 for(const instrument of ['classical','steel','harp','guzheng','electric','light']){
  const context={sampleRate:48000,currentFrame:0,AudioWorkletProcessor:class{port={onmessage:(_event:unknown)=>{}};},registerProcessor:(_name:string,c:unknown)=>{processor=c as typeof processor;}};
  let processor: new()=>{port:{onmessage:(e:unknown)=>void};process:(i:unknown[],o:Float32Array[][])=>boolean};
  runInNewContext(source,context);
  const p=new processor!();
  p.port.onmessage({data:{type:'pluck',frequency:220,nominalFrequency:220,position:.33,instrument,velocity:.8,damping:.45,sustain:1,at:.02}});
  let early=0,late=0,peak=0;const samples:number[]=[];
  for(let i=0;i<750;i++){const out=new Float32Array(128);p.process([],[[out]]);
   for(const v of out){assert.ok(Number.isFinite(v));if(i<7)assert.equal(v,0);peak=Math.max(peak,Math.abs(v));if(i<75)early+=v*v;if(i>=675)late+=v*v;if(i>=20&&i<70)samples.push(v);}
   context.currentFrame+=128;
  }
  assert.ok(peak>.015&&peak<1);assert.ok(late<early*.1);
  let best=-1,lag=0;for(let k=185;k<250;k++){let s=0,a=0,b=0;for(let j=k;j<samples.length;j++){s+=samples[j]*samples[j-k];a+=samples[j]**2;b+=samples[j-k]**2;}const corr=s/Math.sqrt(a*b);if(corr>best){best=corr;lag=k;}}
  assert.ok(Math.abs(48000/lag-220)<4, instrument+' pitch');
 }
});
test('24 strings, simultaneous impulses, stable fixed endpoints',()=>{
 const model=new HarpModel();
 for(let i=0;i<24;i++)assert.ok(model.add({x:.1,y:.1+i*.03},{x:.9,y:.1+i*.03},60+i,0));
 assert.equal(model.add({x:.1,y:.9},{x:.9,y:.9},60,0),null);
 model.setPhysical('damping',.7);model.setPhysical('elasticity',.9);model.setPhysical('sensitivity',1);
 for(const s of model.strings)elasticImpulse(s,.35,.8);
 for(let i=0;i<120;i++)for(const s of model.strings){stepElastic(s,1/60);const p=curvePoints(s);assert.deepEqual(p[0],s.a);assert.deepEqual(p.at(-1),s.b);assert.ok(p.every(v=>Number.isFinite(v.x+v.y)));}
});
