import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ProjectTimeline,validateStrings} from '../src/project-timeline.ts';
test('project history restores deep nested edits and preserves redo',()=>{const h=new ProjectTimeline<{sound:{wet:number};rhythm:number[]}>(),a={sound:{wet:.2},rhythm:[1]},b={sound:{wet:.8},rhythm:[1,2]};h.commit(a);h.commit(b);b.rhythm.push(3);assert.deepEqual(h.undo({sound:{wet:.8},rhythm:[1,2]}),a);assert.deepEqual(h.redo(a),{sound:{wet:.8},rhythm:[1,2]});});
test('string snapshots validate geometry and duplicates',()=>{const s={id:1,a:{x:.1,y:.2},b:{x:.8,y:.2},midi:60,color:.3,volume:.7,sustain:1,locked:false,manualMidi:true};assert.deepEqual(validateStrings([s]),[s]);assert.throws(()=>validateStrings([s,s]));assert.throws(()=>validateStrings([{...s,b:s.a}]));});
