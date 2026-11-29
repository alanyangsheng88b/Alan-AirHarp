import test from 'node:test';
import assert from 'node:assert/strict';
import {AutoDirector} from '../src/vj/auto-director.ts';
test('silence never cuts and section settles quietly',()=>{const d=new AutoDirector();for(let i=0;i<120;i++){const s=d.update({rms:0,low:0,high:0,onset:0},.1,i*.1,Math.floor(i/10),true);assert.equal(s.switchScene,false);assert.equal(s.section,'quiet');}});
test('energy rise is recognized and cuts only on bar boundaries with cooldown',()=>{const d=new AutoDirector();let drop=false,build=false;const cuts:number[]=[];let prev=-1;for(let i=0;i<300;i++){const strong=i>=60&&i<180;const bar=Math.floor(i/20);const s=d.update(strong?{rms:.22,low:.8,high:.5,onset:.8}:{rms:.02,low:.05,high:.04,onset:.03},.1,i*.1,bar,true);drop||=s.section==='drop';build||=s.section==='build';if(s.switchScene){assert.notEqual(bar,prev);cuts.push(bar);}prev=bar;}assert.ok(drop||build);assert.ok(cuts.length>0);for(let i=1;i<cuts.length;i++)assert.ok(cuts[i]-cuts[i-1]>=4);});
test('manual mode never changes scene',()=>{const d=new AutoDirector();for(let i=0;i<100;i++)assert.equal(d.update({rms:.3,low:.9,high:.8,onset:1},.1,i*.1,Math.floor(i/10),false).switchScene,false);});

test('director power changes smoothly and recognizes intro',()=>{const d=new AutoDirector();let intro=false,prev=.45;for(let i=0;i<80;i++){const s=d.update({rms:.035,low:.1,high:.05,onset:.05},.05,i*.05,Math.floor(i/40),true);intro||=s.section==='intro';assert.ok(Math.abs(s.power-prev)<.2);prev=s.power;}assert.ok(intro);});

test('steady musical section does not cause periodic scene cuts',()=>{
 const d=new AutoDirector();const frame={rms:.12,low:.2,high:.12,onset:.1};let lateCuts=0;
 for(let i=0;i<1200;i++){const s=d.update(frame,.1,i*.1,Math.floor(i/20),true);if(i>=400&&s.switchScene)lateCuts++;}
 assert.equal(lateCuts,0);
});

test('director does not cut when rhythm confidence is too low',()=>{
 const d=new AutoDirector();
 for(let i=0;i<300;i++){
  const s=d.update({rms:i>60?.3:.03,low:i>60?.9:.1,high:.5,onset:.8},.1,i*.1,Math.floor(i/20),true,.5);
  assert.equal(s.switchScene,false);
 }
});
test('sustained low energy after strong groove can enter estimated outro',()=>{
 const d=new AutoDirector();let outro=false;
 for(let i=0;i<240;i++){
  const s=d.update(i<160?{rms:.22,low:.6,high:.3,onset:.3}:{rms:.03,low:.03,high:.01,onset:0},.1,i*.1,Math.floor(i/20),true);
  outro||=s.section==='outro';
 }
 assert.ok(outro);
});
