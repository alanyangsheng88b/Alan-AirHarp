import test from 'node:test';
import assert from 'node:assert/strict';
import {studioCommands} from '../src/studio-command.ts';

test('Quick search defaults to the five real workspace entries',()=>{
 assert.deepEqual(studioCommands('  ').map(x=>x.tool),['harp','piano','rhythm','sound','vj']);
});
test('Exact tool/group titles rank above related keywords and support IME/text case',()=>{
 assert.equal(studioCommands('声音解剖')[0].tool,'anatomy');
 assert.equal(studioCommands('声音实验室')[0].tool,'sound');
 assert.equal(studioCommands('ＤＳＰ')[0].tool,'sound');
 assert.equal(studioCommands(' 钢琴 跟弹 ')[0].tool,'piano');
 assert.equal(studioCommands('自动化 CRYPTO')[0],undefined);
});
test('Draw, arrange, sound presets and visual scene shortcut resolve to real tools',()=>{
 for(const [phrase,tool] of Object.entries({画线:'draw',时间轴:'rhythm',presets:'library',粒子:'vj'}))
  assert.equal(studioCommands(phrase)[0]?.tool,tool);
});
