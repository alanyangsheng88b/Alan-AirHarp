import {test} from 'node:test';
import assert from 'node:assert/strict';
import {trackOccurrences,trackPhase,occurrences} from '../src/rhythm-clock.ts';
import {sanitizeNodeDSP,nodeDSPDefaults} from '../src/node-dsp-model.ts';
test('12 against 16 completes four short cycles and three master cycles',()=>{assert.deepEqual(trackOccurrences(0,0,3,12,16),[0,.75,1.5,2.25]);assert.deepEqual(trackOccurrences(0,0,3,16,16),[0,1,2]);assert.equal(trackPhase(3,12,16),0);});
test('unequal cycles retain phase and do not double fire at scheduling boundaries',()=>{assert.deepEqual(trackOccurrences(.5,0,2,8,16),[.25,.75,1.25,1.75]);assert.deepEqual([...trackOccurrences(0,0,.75,12,16),...trackOccurrences(0,.75,1.5,12,16)],[0,.75]);assert.equal(trackPhase(.375,12,16),.5);});
test('default equal track steps preserve legacy occurrences',()=>{assert.deepEqual(trackOccurrences(.25,0,4,16,16),occurrences(.25,0,4));});
test('node overrides sanitize ranges and preserve disabled old projects',()=>{assert.deepEqual(sanitizeNodeDSP(undefined),nodeDSPDefaults);assert.deepEqual(sanitizeNodeDSP({enabled:true,cutoff:-2,pan:10,drive:2,echo:4,echoTime:0}),{enabled:true,cutoff:20,pan:1,drive:1,echo:.5,echoTime:.03});assert.equal(sanitizeNodeDSP({cutoff:NaN}).cutoff,20000);assert.deepEqual(sanitizeNodeDSP(JSON.parse(JSON.stringify({enabled:true,cutoff:2000,pan:-.4,drive:.3,echo:.2,echoTime:.1}))),{enabled:true,cutoff:2000,pan:-.4,drive:.3,echo:.2,echoTime:.1});});
