import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareStudioFile,LatestProjectRead} from '../src/studio-file.ts';
import {prepareDrawing,palette} from '../src/draw-project.ts';

const curve={id:7,tone:1,points:[{x:.2,y:.3},{x:.7,y:.8}]};
const file={version:16,sound:{patch:{wave:'triangle'}},external:{drawing:{curves:[curve]}},fx:{chorus:.4},volume:67};

test('V16 preflight rejects null/array containers and malformed sound before host mutation',()=>{
 const output=prepareStudioFile(file);
 assert.equal(output.sound.patch.wave,'triangle');
 assert.equal(output.fx.chorus,.4);
 assert.equal(output.autoPlay,false);
 for(const bad of [{version:18},{fx:null},{fx:[]},{external:[]},{volume:NaN},{sound:'preset'},{sound:{patch:{wave:{toString:null}}}}])
  assert.throws(()=>prepareStudioFile({...file,...bad}));
});

test('missing legacy drawing, explicit empty drawing and a real curve are distinct',()=>{
 assert.equal(prepareDrawing(undefined),undefined);
 assert.deepEqual(prepareDrawing({curves:[]})?.curves,[]);
 const prepared=prepareDrawing(file.external.drawing)!;
 assert.equal(prepared.curves[0].color,palette[1]);
 assert.equal(prepared.live,true);
 assert.equal(prepared.repair,'standard');
 prepared.curves[0].points[0].x=.9;
 assert.equal(curve.points[0].x,.2);
});

test('drawing preflight rejects invalid ids and geometry; normalizes valid old parameters',()=>{
 for(const curves of [[curve,curve],[null],[{...curve,id:-2}],[{...curve,points:[null,null]}],
   [{...curve,points:[{x:NaN,y:.5},{x:.8,y:1}]}],[{...curve,points:Array(4097).fill({x:.3,y:.2})}]])
  assert.throws(()=>prepareDrawing({curves}));
 const p=prepareDrawing({curves:[{...curve,rawPoints:[null,null]}],root:99,bpm:1,scale:'other',live:false})!;
 assert.deepEqual([p.root,p.bpm,p.scale,p.live,p.curves[0].rawPoints],[59,40,'minorPentatonic',false,undefined]);
});

test('only the last selection can commit or show errors, even when the last read fails',async()=>{
 const reader=new LatestProjectRead(),applied:unknown[]=[],errors:unknown[]=[];
 const submit=(text:Promise<string>)=>reader.read({text:()=>text},v=>applied.push(v),e=>errors.push(e));
 const slow=Promise.withResolvers<string>(),oldFailure=Promise.withResolvers<string>();
 const a=submit(slow.promise),b=submit(oldFailure.promise);
 await submit(Promise.resolve('{"version":16}'));
 slow.resolve('{"version":14}');oldFailure.reject(Error('stale'));
 await Promise.all([a,b]);
 assert.deepEqual(applied,[{version:16}]);assert.deepEqual(errors,[]);
 const obsolete=Promise.withResolvers<string>(),c=submit(obsolete.promise);
 await submit(Promise.resolve('bad json'));obsolete.resolve('1');await c;
 assert.equal(applied.length,1);assert.equal(errors.length,1);
 const canceled=submit(Promise.resolve('2'));reader.cancel();await canceled;
 assert.equal(applied.length,1);
});
