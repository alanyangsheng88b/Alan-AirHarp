import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {test} from 'node:test';
const source=readFileSync(new URL('../public/worklets/physical-string-processor.js',import.meta.url),'utf8');
const RATE=48000,FIRST=440,TARGET=659.2551138257398;
function setup(){
 const messages:any[]=[];let Processor:any;
 const scope={sampleRate:RATE,currentFrame:0,AudioWorkletProcessor:class {
   port={onmessage:undefined as any,postMessage:(event:any)=>messages.push(event)};
 },registerProcessor:(name:string,klass:any)=>{assert.equal(name,'physical-string-processor');Processor=klass;}};
 runInNewContext(source,scope);
 const p=new Processor({});
 const send=(data:any)=>p.port.onmessage({data});
 const pluck=(id:number,frame:number)=>send({type:'pluck',frequency:FIRST,at:frame/RATE,velocity:.75,instrument:'classical',diagnosticNoteId:id});
 const glide=()=>send({type:'setFrequency',frequency:TARGET});
 const render=(frame:number)=>{scope.currentFrame=frame;const out=new Float32Array(128);p.process([],[[out]]);return out;};
 return {p,send,pluck,glide,render,messages};
}
test('pre-onset glide is applied at the accepted pending pluck onset',()=>{
 const {p,pluck,glide,render,messages}=setup();
 pluck(1,512);glide();
 assert.ok(render(384).every(v=>v===0));
 render(512);assert.equal(p.target,p.getDelay(TARGET));assert.equal(p.bendEnd,0);
 assert.deepEqual(messages.map(e=>e.stage),['excited']);assert.equal(messages[0].frame,512);
});
test('bend for pending replacement does not retune prior active voice',()=>{
 const {p,pluck,glide,render}=setup();
 pluck(1,0);render(0);const oldTarget=p.target;
 pluck(2,512);glide();render(128);assert.equal(p.target,oldTarget);
 render(512);assert.equal(p.target,p.getDelay(TARGET));
});
test('damping pending pluck removes its glide; later pluck returns to own pitch',()=>{
 const {p,send,pluck,glide,render,messages}=setup();
 pluck(1,512);glide();send({type:'damp'});
 render(512);pluck(2,1024);render(1024);
 assert.equal(p.target,p.getDelay(FIRST));
 assert.deepEqual(messages.map(e=>e.stage),['cancelled','excited']);
});
test('saturated later pluck cannot overwrite accepted pending glide target',()=>{
 const {p,pluck,glide,render,messages}=setup();
 pluck(1,512);glide();pluck(2,640);render(512);
 assert.equal(p.target,p.getDelay(TARGET));
 assert.deepEqual(messages.map(e=>[e.id,e.stage]),[[2,'processor-saturated'],[1,'excited']]);
});
