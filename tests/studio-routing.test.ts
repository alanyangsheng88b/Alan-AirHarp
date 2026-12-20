import assert from 'node:assert/strict';
import test from 'node:test';
import {readStudio,studioHref,studioFor,isClassicStudio,studioIds,studios,toolLabels} from '../src/studio-routing.ts';
const url=(path:string)=>new URL(path,'https://airharp.example/');
test('five studios map each of the ten old entries once',()=>{
 assert.equal(studioIds.length,5);
 const all=studioIds.flatMap(id=>[...studios[id].tools]);
 assert.deepEqual([...new Set(all)].sort(),Object.keys(toolLabels).sort());
 assert.equal(all.length,10);
 for(const tool of all)assert.equal(readStudio(url(studioHref(url('/?keep=1'),tool))),tool);
});
test('legacy URLs and invalid mode values resolve without selecting a different studio',()=>{
 assert.equal(readStudio(url('/?studio=piano')),'piano');
 assert.equal(readStudio(url('/?mode=ball')),'ball');
 assert.equal(readStudio(url('/#mode-library')),'library');
 assert.equal(readStudio(url('/?studio=sound&tool=draw')),'sound');
 assert.equal(readStudio(url('/?studio=constructor&tool=__proto__')),'harp');
 assert.equal(studioFor('anatomy'),'sound');
});
test('classic is explicit, or unqualified diagnostic smoke only',()=>{
 assert.equal(isClassicStudio(url('/')),false);
 assert.equal(isClassicStudio(url('/?smoke=1')),true);
 assert.equal(isClassicStudio(url('/?smoke=1&studio=gesture')),false);
 assert.equal(isClassicStudio(url('/?studio=piano&layout=classic')),true);
});
