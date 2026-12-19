import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appendPoint,appendStrokePoint,toneGestureRatio,compileDrawing,compileGlides,compilePerformance,drawingMidi,pentatonic,midiFor,reverseEvents,smoothPoints,finishPoints,type DrawCurve} from '../src/draw-music-model.ts';
const curve=(points:DrawCurve['points'],id=1):DrawCurve=>({id,points,tone:0,color:'#fff'});
test('higher position maps to higher pentatonic note',()=>{assert.ok(midiFor(0)>midiFor(1));assert.equal(midiFor(1),48);assert.equal(midiFor(0),84);});
test('horizontal line merges adjacent steps into a single held gate',()=>{const e=compileDrawing([curve([{x:0,y:.5},{x:1,y:.5}])],16);assert.equal(e.length,1);assert.equal(e[0].length,16);assert.equal(e[0].step,0);});
test('closed shape yields simultaneous distinct notes, deduplicates shared points',()=>{const e=compileDrawing([curve([{x:.1,y:.2},{x:.9,y:.2},{x:.9,y:.8},{x:.1,y:.8},{x:.1,y:.2}])],16);const mid=e.filter(a=>a.step<=8&&a.step+a.length>8);assert.equal(mid.length,2);assert.notEqual(mid[0].midi,mid[1].midi);assert.equal(new Set(e.map(a=>a.curveId+':'+a.step+':'+a.midi)).size,e.length);});
test('vertical segment triggers one bounded event',()=>{const e=compileDrawing([curve([{x:.5,y:.1},{x:.5,y:.9}])],16);assert.equal(e.length,1);assert.equal(e[0].step,8);});
test('two different curves may trigger the same pitch simultaneously',()=>{const p=[{x:.2,y:.5},{x:.7,y:.5}];const e=compileDrawing([curve(p,1),curve(p,2)],16);assert.equal(e.length,2);assert.equal(e[0].step,e[1].step);assert.notEqual(e[0].curveId,e[1].curveId);});
test('reverse scan preserves duration and reverses event start',()=>{const e=compileDrawing([curve([{x:.1,y:.2},{x:.4,y:.2}])],16);const r=reverseEvents(e,16);assert.equal(r[0].step,16-e[0].step-e[0].length);assert.equal(r[0].length,e[0].length);assert.deepEqual(reverseEvents(r,16),e);});
test('point sampling rejects invalid and jitter points; smoothing preserves endpoints',()=>{const p=[{x:0,y:0}];assert.equal(appendPoint(p,{x:.0001,y:.0001}),false);assert.equal(appendPoint(p,{x:NaN,y:0}),false);assert.equal(appendPoint(p,{x:.5,y:.8}),true);appendPoint(p,{x:1,y:1});const q=smoothPoints(p);assert.deepEqual(q[0],p[0]);assert.deepEqual(q[2],p[2]);assert.ok(q[1].y<p[1].y);});
test('densely sampled diagonal has the same scan events as sparse geometry',()=>{const sparse=curve([{x:0,y:1},{x:1,y:0}]);const dense=curve(Array.from({length:101},(_,i)=>({x:i/100,y:1-i/100})));assert.deepEqual(compileDrawing([dense],32).map(({step,midi,length})=>({step,midi,length})),compileDrawing([sparse],32).map(({step,midi,length})=>({step,midi,length})));});
test('continuous glide follows increasing pitch and reverses endpoints',()=>{const e=compileGlides([curve([{x:.1,y:.8},{x:.5,y:.5},{x:.9,y:.2}])],32);assert.equal(e.length,1);assert.ok(e[0].glide![2].midi>e[0].midi);const r=reverseEvents(e,32);assert.equal(r[0].midi,e[0].glide![2].midi);assert.equal(r[0].y,.2);assert.ok(Math.abs(r[0].step+e[0].length+e[0].step-32)<1e-7);});
test('hybrid compiles flat paths to notes and sloped paths to glides',()=>{const e=compilePerformance([curve([{x:0,y:.4},{x:1,y:.4}],1),curve([{x:.1,y:.8},{x:.9,y:.1}],2)],32,48,3,pentatonic,'hybrid');assert.ok(e.some(a=>a.curveId===1&&!a.glide));assert.ok(e.some(a=>a.curveId===2&&a.glide));});
test('MIDI has a valid header, declared track length and end-of-track marker',()=>{const c=curve([{x:0,y:.5},{x:1,y:.5}]);const bytes=drawingMidi(compileDrawing([c],16),[c],100,16);assert.equal(String.fromCharCode(...bytes.slice(0,4)),'MThd');assert.equal(String.fromCharCode(...bytes.slice(14,18)),'MTrk');const len=new DataView(bytes.buffer).getUint32(18);assert.equal(len,bytes.length-22);assert.deepEqual(Array.from(bytes.slice(-4)),[0,255,47,0]);});

test('near-closed large strokes snap without closing open or tiny strokes',()=>{const p=[{x:.2,y:.2},{x:.8,y:.2},{x:.8,y:.8},{x:.2,y:.8},{x:.21,y:.21}];const q=finishPoints(p);assert.deepEqual(q[0],q.at(-1));assert.notDeepEqual(finishPoints(p.slice(0,4))[0],finishPoints(p.slice(0,4)).at(-1));const tiny=p.map(v=>({x:v.x*.02,y:v.y*.02}));assert.notDeepEqual(finishPoints(tiny)[0],finishPoints(tiny).at(-1));assert.notDeepEqual(p[0],p.at(-1));});

test('fast strokes are interpolated without changing endpoints or inventing curvature',()=>{const p=[{x:.1,y:.2}];assert.ok(appendStrokePoint(p,{x:.7,y:.8}));assert.ok(p.length>30);assert.ok(Math.hypot(p.at(-1)!.x-.7,p.at(-1)!.y-.8)<1e-9);assert.ok(p.slice(1).every((q,i)=>Math.hypot(q.x-p[i].x,q.y-p[i].y)<=.012001));});
test('tone gesture requires close extended index and middle fingers',()=>{const lm=Array.from({length:21},()=>({x:.5,y:.5}));lm[0]={x:.5,y:.8};lm[5]={x:.4,y:.5};lm[9]={x:.5,y:.5};lm[17]={x:.7,y:.5};lm[8]={x:.45,y:.25};lm[12]={x:.48,y:.25};assert.ok(toneGestureRatio(lm,1000,1000)<.23);lm[12]={x:.7,y:.25};assert.ok(toneGestureRatio(lm,1000,1000)>.34);lm[8]=lm[5];assert.equal(toneGestureRatio(lm,1000,1000),Infinity);});

import {repairDrawing,optimizeDrawing,nearestScaleNote} from '../src/draw-music-model.ts';
test('shape repair can be disabled, never mutates raw points, and gently smooths jitter',()=>{
 const p=[{x:.1,y:.2},{x:.2,y:.35},{x:.3,y:.19},{x:.4,y:.25}];
 const before=structuredClone(p);assert.deepEqual(repairDrawing(p,'off').points,p);
 const q=repairDrawing(p,'light').points;assert.deepEqual(q[0],p[0]);assert.deepEqual(q.at(-1),p.at(-1));assert.deepEqual(p,before);assert.ok(q.length>=p.length);
});
test('high confidence round loop is detected, closed, and stays in bounds',()=>{
 const p=Array.from({length:100},(_,i)=>({x:.5+.25*Math.cos(i*2*Math.PI/99),y:.5+.25*Math.sin(i*2*Math.PI/99)}));
 const q=repairDrawing(p,'strong');assert.equal(q.kind,'circle');assert.deepEqual(q.points[0],q.points.at(-1));assert.ok(q.points.every(v=>v.x>=0&&v.x<=1&&v.y>=0&&v.y<=1));
});
test('open stroke and tiny gesture are never forced closed',()=>{
 const p=[{x:.1,y:.1},{x:.3,y:.4},{x:.6,y:.7},{x:.9,y:.9}];
 const q=repairDrawing(p,'strong');assert.deepEqual(q.points[0],p[0]);assert.deepEqual(q.points.at(-1),p.at(-1));
 const tiny=[{x:.1,y:.1},{x:.101,y:.101},{x:.1,y:.1}];assert.deepEqual(repairDrawing(tiny,'strong').points,tiny);
});
test('smart melody and rhythm quantize notes, bound gates, preserve inputs',()=>{
 const events=[{step:1,midi:48,curveId:1,length:1,y:.8},{step:3,midi:72,curveId:1,length:1,y:.2},{step:15,midi:65,curveId:1,length:5,y:.4}];
 const before=structuredClone(events),out=optimizeDrawing(events,16,48,pentatonic,16,true,true);
 assert.deepEqual(events,before);assert.ok(out.every(e=>e.step%2===0&&e.step+e.length<=16&&pentatonic.includes((e.midi-48+120)%12)));
 assert.ok(Math.abs(out[1].midi-out[0].midi)<=7);assert.equal(nearestScaleNote(49,48,pentatonic),48);
});
