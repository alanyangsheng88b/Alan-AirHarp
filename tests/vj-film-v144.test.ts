import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {FilmPipeline,type FilmSettings} from '../src/vj/film-pipeline.ts';
import {validatePreset} from '../src/vj/presets.ts';

// Pass graph/resource checks only. scripts/browser-vj-film-v144.mjs checks
// the compiled shader output on WebGL2 using actual RGBA8 and HDR buffers.
function fixture(hdr=true){
  const stage=new T.Scene(),camera=new T.Camera(),second=new T.Scene();
  const log:(T.WebGLRenderTarget|null)[]=[];
  const released=new Set<T.WebGLRenderTarget>();
  const observed=new Set<T.WebGLRenderTarget>();
  const outer=new T.WebGLRenderTarget(4,4);
  let target:T.WebGLRenderTarget|null=outer;
  const renderer={
    extensions:{has:()=>hdr},getRenderTarget:()=>target,
    setRenderTarget:(value:T.WebGLRenderTarget|null)=>{target=value;},
    render(){
      log.push(target);
      if(target&&!observed.has(target)){
        observed.add(target);
        const ref=target;
        ref.addEventListener('dispose',()=>released.add(ref));
      }
    },
  };
  const film=new FilmPipeline(renderer as unknown as T.WebGLRenderer);
  film.resize(321,181);
  function frame(settings:Partial<FilmSettings>={}){
    log.length=0;
    film.render(stage,camera,settings.mix?second:null,camera,{
      mix:0,mode:'crossfade',bloom:.35,vignette:.25,grain:0,exposure:1,fade:1,time:0,...settings,
    });
    assert.equal(renderer.getRenderTarget(),outer,'restore caller target');
    return log.slice();
  }
  return {film,frame,observed,released};
}

test('existing V1 preset values round trip, undefined and disabled glow need no new passes',()=>{
  const {frame,film}=fixture();
  for(const quality of ['.65','1','1.5']){
    const preset=validatePreset({version:1,quality,bloom:67,feedback:22,blendMode:'screen'});
    assert.deepEqual(validatePreset(JSON.parse(JSON.stringify(preset))),preset);
    assert.equal(preset.quality,quality);
    assert.equal(frame({quality:Number(preset.quality),bloom:preset.bloom/100}).length,
      quality==='.65'?2:quality==='1'?5:8);
  }
  assert.equal(frame().length,2);
  assert.equal(frame({quality:1.5,bloom:0}).length,2);
  film.dispose();
});

test('odd-size half/quarter targets are reused, then released on downgrade and shutdown',()=>{
  const {frame,film,observed,released}=fixture();
  const high=frame({quality:1.5});
  assert.deepEqual(high.map(t=>t&&[t.width,t.height]),[
    [321,181],[161,91],[161,91],[161,91],[81,46],[81,46],[81,46],null,
  ]);
  assert.equal(high[1],high[3]);
  assert.equal(high[4],high[6]);
  const again=frame({quality:1.5});
  high.forEach((t,i)=>assert.equal(again[i],t));
  assert.equal(released.size,0);
  frame({quality:1});
  assert.equal(released.size,2);
  frame({quality:.65});
  assert.equal(released.size,4);
  film.dispose();
  assert.equal(released.size,observed.size);
});

test('RGBA8 fallback retains both decks, alternating history and one final screen pass',()=>{
  const {film,frame,observed,released}=fixture(false);
  const s={quality:1,mode:'screen' as const,mix:.4,feedback:.35};
  const a=frame(s),b=frame(s);
  assert.equal(a.length,7);
  assert.ok(a[0]!==a[1]&&a[2]!==b[2]);
  assert.equal(a.filter(t=>!t).length,1);
  for(const target of observed)assert.equal(target.texture.type,T.UnsignedByteType);
  film.resetHistory();
  assert.equal(frame(s)[2],a[2]);
  film.dispose();
  assert.equal(released.size,observed.size);
});
