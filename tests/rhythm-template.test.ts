import {test} from 'node:test';
import assert from 'node:assert/strict';
import {beatTemplates,layerTemplate} from '../src/rhythm-template.ts';
import {columns,pattern,StepEditor} from '../src/rhythm-step-model.ts';
import {nightSignal} from '../src/rhythm-workstation-model.ts';
test('quick and professional views are projections of a shared unchanged rhythm',()=>{
 const p=nightSignal(),old=structuredClone(p), E=new StepEditor();
 assert.equal(columns('4/4'),8);assert.equal(columns('4/4',16),16);assert.equal(columns('7/8',16),14);
 assert.equal(pattern(p,1).kick.length,8);assert.equal(pattern(p,1,16).kick.length,16);
 assert.deepEqual(p,old);
 const make=(phase:number,track:number,midi:number)=>({id:9999,phase,track,midi,velocity:.75,length:.02,color:'#aabbcc',muted:false});
 const result=E.edit(p,{bar:1,voice:'kick',first:1,last:1,enable:true,resolution:16},()=>{},make);
 assert.equal(result.count,1);
 assert.equal(pattern(p,1,16).kick[1].hit?.id,9999);
 assert.ok(!pattern(p,1).kick.find(x=>x.hit?.id===9999));
});
test('template apply is additive, bounded and one history step with authored controls preserved',()=>{
 const p=nightSignal(),old=structuredClone(p);let prior:typeof p|undefined;
 let id=9000;
 const make=(phase:number,track:number,midi:number)=>({id:id++,phase,track,midi,velocity:.75,length:.02,color:'#aabbcc',muted:false});
 const response=layerTemplate(p,2,beatTemplates[4],()=>{assert.equal(prior,undefined);prior=structuredClone(p);},make);
 assert.ok(response.count>0);
 assert.deepEqual(prior,old);
 assert.deepEqual(p.nodes.slice(0,old.nodes.length),old.nodes);
 assert.deepEqual({...p,nodes:old.nodes},old);
 assert.ok(p.nodes.slice(old.nodes.length).every(n=>n.bar===2));
 assert.equal(layerTemplate(p,2,beatTemplates[4],()=>assert.fail(),make).count,0);
 p.meter='6/8';assert.equal(layerTemplate(p,2,beatTemplates[4],()=>assert.fail(),make).count,0);
});
