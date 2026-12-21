import assert from 'node:assert/strict';
import {test} from 'node:test';
import {HarpRealtimeDiagnostics} from '../src/harp/realtime-diagnostics.ts';
test('retained outcome counts distinguish cancelled, rejected, excitation, submitted-without-outcome and unreported',()=>{
 const d=new HarpRealtimeDiagnostics(),id=()=>d.note(1,1,60,performance.now(),0);
 const unknown=id(),submitted=id(),cancelled=id(),rejected=id(),excited=id(),saturated=id();
 for(const n of [submitted,cancelled,excited,saturated])d.output({id:n,stage:'submitted',scheduled:.1});
 d.output({id:cancelled,stage:'cancelled',reason:'damped-before-onset'});
 d.output({id:rejected,stage:'rejected',reason:'muted'});
 d.output({id:excited,stage:'excited',frame:4800,sampleRate:48000});
 d.output({id:saturated,stage:'processor-saturated'});
 const snap=d.snapshot(0,null),c=snap.counts;
 assert.deepEqual([c.noteRequests,c.cancelled,c.submittedWithoutOutcome,c.unreported,c.rejected,c.physicalOnsets],[6,1,1,1,2,1]);
 assert.equal(snap.notes.find(n=>n.noteId===unknown)?.stage,undefined);
 assert.equal(snap.noteCoverage.outcomeCountScope,'retained-note-records');
 assert.equal(c.cancelled+c.submittedWithoutOutcome+c.unreported+c.rejected+c.physicalOnsets,c.noteRequests);
});
