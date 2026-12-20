import test from 'node:test';
import assert from 'node:assert/strict';
import {inputHint} from '../src/piano-input-strip.ts';

const initial={camera:'off',phase:'idle',manual:'keyboard',mode:'air',enabled:false,dismissed:false} as const;
test('manual hints and errors never imply camera tracking',()=>{
  assert.match(inputHint(initial),/白键/);
  assert.match(inputHint({...initial,manual:'touch'}),/多指/);
  assert.match(inputHint({...initial,camera:'starting',enabled:true}),/授权/);
  assert.match(inputHint({...initial,camera:'error',permission:'权限被拒绝'}),/拒绝.*触屏/);
  const permission='此浏览器无法使用摄像头。仍可用键盘或触屏。';
  assert.equal(inputHint({...initial,camera:'error',permission}),permission);
  assert.match(inputHint({...initial,camera:'error',dismissed:true}),/白键/);
  assert.doesNotMatch(inputHint({...initial,enabled:true}),/已校准|已连接/);
});
test('only completed calibration shows a playing direction; pinch needs no alignment',()=>{
  const stream={...initial,camera:'live',enabled:true};
  assert.match(inputHint(stream),/校准/);
  assert.match(inputHint({...stream,phase:'align'}),/四角/);
  assert.match(inputHint({...stream,phase:'collecting'}),/保持静止/);
  assert.match(inputHint({...stream,phase:'ready'}),/画面下方/);
  assert.match(inputHint({...stream,phase:'ready',mode:'desk'}),/桌面/);
  assert.match(inputHint({...stream,mode:'pinch'}),/捏合/);
});
