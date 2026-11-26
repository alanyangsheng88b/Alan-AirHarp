import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {HarpModel} from '../src/harp/geometry.ts';
import {geometryMidi,tensionPitch} from '../src/harp/music.ts';
import {curvePoints,elasticGrab,elasticMove,elasticRelease,stepElastic} from '../src/harp/elastic-string.ts';
test('height and inverse length map monotonically to scale notes',()=>{
 const scale=[0,2,4,5,7,9,11],pitch=(y:number,l:number)=>geometryMidi({x:.1,y},{x:.1+l,y},48,scale);
 assert.ok(pitch(.2,.7)>pitch(.8,.7));assert.ok(pitch(.5,.3)>pitch(.5,.8));
 assert.equal(tensionPitch(.85),0);assert.ok(tensionPitch(0)<tensionPitch(.5));assert.ok(tensionPitch(1)>0);
});
test('high tension restricts pull and accelerates rebound without moving endpoints',()=>{
 const measure=(t:number)=>{
  const m=new HarpModel();m.setTension(t);const s=m.add({x:.1,y:.5},{x:.9,y:.5},60,0)!;
  elasticGrab(s,'left',.5,{x:.5,y:.5},0);elasticMove(s,'left',{x:.5,y:.9},100);
  for(let i=0;i<120;i++)stepElastic(s,1/60);
  const peak=curvePoints(s)[12].y;assert.ok(elasticRelease(s,'left'));
  let cross=-1;
  for(let i=0;i<1000;i++){stepElastic(s,1/240);const p=curvePoints(s);assert.deepEqual(p[0],s.a);assert.deepEqual(p.at(-1),s.b);assert.ok(p.every(v=>Number.isFinite(v.x+v.y)));if(cross<0&&p[12].y<.5)cross=i;}
  assert.ok(cross>=0);return {peak,cross};
 };
 const loose=measure(0),tight=measure(1);assert.ok(tight.peak<loose.peak);assert.ok(tight.cross<loose.cross);
});
