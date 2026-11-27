import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sanitizeTrackFx,sanitizeTrackFxList,moveFx,rackKey,fxDelay,fxKinds} from '../src/track-fx-model.ts';
test('track FX sanitizes invalid values and orders safely',()=>{const p=sanitizeTrackFx({order:['delay','delay','bad'],enabled:['delay','bad'],feedback:99,gain:-3,eq:Infinity});assert.equal(p.order.length,fxKinds.length);assert.equal(p.order[0],'delay');assert.deepEqual(p.enabled,['delay']);assert.equal(p.feedback,.65);assert.equal(p.gain,0);assert.equal(p.eq,0);assert.equal(rackKey(p),'delay');});
test('track effects are independent, ordered and clock synced',()=>{const list=sanitizeTrackFxList([{enabled:['eq','delay'],sync:'8d'}]);assert.equal(list.length,3);assert.deepEqual(list[1].enabled,[]);assert.equal(fxDelay(list[0],120),.375);const p=moveFx(list[0],'delay',-3);assert.equal(rackKey(p),'delay,eq');assert.equal(rackKey(list[0]),'eq,delay');});
