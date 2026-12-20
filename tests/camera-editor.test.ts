import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {HarpModel} from '../src/harp/geometry.ts';
import {StringEditor} from '../src/harp/string-editor.ts';
import {curvePoints,elasticStretch} from '../src/harp/elastic-string.ts';
import {CameraStringEditor} from '../src/harp/camera-editor.ts';
import {SeamlessGestures,type GestureInput} from '../src/harp/seamless-gesture.ts';
const h=(id:'left'|'right',x:number,y:number,pinched=true):GestureInput=>({id,point:{x,y},raw:{x,y},pinched});
const setup=()=>{const m=new HarpModel();m.add({x:.2,y:.5},{x:.7,y:.5},60,0);const e=new StringEditor(m);return {m,e,c:new CameraStringEditor(e)};};
test('30 endpoint drags preserve fixed end, commit once and undo/redo',()=>{
 for(let i=0;i<30;i++){const {m,e,c}=setup();c.update([h('right',.7,.5)],0);c.update([h('right',.9,.6)],100);
 assert.equal(m.strings[0].a.x,.2);assert.equal(m.strings[0].b.x,.9);
 c.update([h('right',.9,.6,false)],130);assert.equal(c.update([h('right',.9,.6,false)],210).committed,true);
 assert.equal(e.undo(),true);assert.equal(m.strings[0].b.x,.7);assert.equal(e.redo(),true);assert.equal(m.strings[0].b.x,.9);}
});
test('two hands edit opposite endpoints and one undo restores both',()=>{
 const {m,e,c}=setup();c.update([h('left',.2,.5),h('right',.7,.5)],0);
 c.update([h('left',.1,.3),h('right',.9,.7)],100);assert.equal(m.strings[0].a.x,.1);assert.equal(m.strings[0].b.x,.9);
 c.update([h('left',.1,.3,false),h('right',.9,.7,false)],130);
 c.update([h('left',.1,.3,false),h('right',.9,.7,false)],210);assert.equal(e.undo(),true);assert.equal(m.strings[0].a.x,.2);assert.equal(m.strings[0].b.x,.7);
});
test('midpoint elastic pull fixes endpoints and tracking loss cancels silently',()=>{
 const {m,c}=setup(),s=m.strings[0];const a=c.update([h('left',.4,.5),h('right',.8,.2,false)],0);assert.deepEqual(a.blocked,['left']);
 c.update([h('left',.4,.7)],100);for(let i=0;i<20;i++)m.update(.016);
 assert.equal(s.a.y,.5);assert.equal(s.b.y,.5);assert.ok(elasticStretch(s)>.05);
 assert.ok(curvePoints(s).some(p=>p.y>.65));assert.equal(c.update([],200).phase,'EDIT_TRACKING_GRACE');
 assert.equal(c.update([],350).phase,'EDIT_TRACKING_LOST');assert.ok(curvePoints(s).every(p=>p.y===.5));
});
test('two hands independently stretch locked string and release only once each',()=>{
 const {m,c}=setup(),s=m.strings[0];s.locked=true;
 c.update([h('left',.35,.5),h('right',.55,.5)],0);
 c.update([h('left',.35,.72),h('right',.55,.28)],100);
 for(let i=0;i<20;i++)m.update(.016);
 assert.equal(s.a.y,.5);assert.equal(s.b.y,.5);
 assert.ok(curvePoints(s).some(p=>p.y>.65));assert.ok(curvePoints(s).some(p=>p.y<.35));
 c.update([h('left',.35,.72,false),h('right',.55,.28,false)],150);
 const released=c.update([h('left',.35,.72,false),h('right',.55,.28,false)],230);
 assert.equal(released.releases.length,2);assert.ok(released.releases.every(v=>v.energy>0));
 assert.equal(c.update([h('left',.35,.72,false),h('right',.55,.28,false)],300).releases.length,0);
});
test('locked string consumes grab without moving or creating',()=>{const {m,c}=setup();m.strings[0].locked=true;const s=c.update([h('left',.2,.5)],0);assert.equal(s.phase,'EDIT_LOCKED');assert.equal(s.active,true);c.update([h('left',.1,.1)],100);assert.equal(m.strings[0].a.x,.2);});
test('immediate anchor and early second hand, temporary dropout recovery',()=>{const g=new SeamlessGestures();assert.equal(g.update([h('left',.2,.5)],0).anchors.length,1);assert.equal(g.update([h('left',.2,.5),h('right',.3,.5)],30).anchors.length,2);g.update([h('left',.2,.5),h('right',.8,.5)],110);assert.equal(g.update([h('left',.2,.5)],140).phase,'TRACKING_GRACE');g.update([h('left',.2,.5),h('right',.9,.5)],180);g.update([h('left',.2,.5,false),h('right',.9,.5,false)],210);assert.equal(g.update([h('left',.2,.5,false),h('right',.9,.5,false)],290).commits.length,1);});
