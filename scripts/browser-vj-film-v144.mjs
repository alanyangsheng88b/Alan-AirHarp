import assert from 'node:assert/strict';
import {build} from 'vite';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {softwareCompositor} from './qa-software-compositor.mjs';

// Bundle the production class in memory. The fixture adds the Three namespace
// for test geometry only, without changing the application or needing a port.
const result=await build({
  configFile:false,logLevel:'error',plugins:[{
    name:'film-fixture',enforce:'pre',transform(code,id){
      if(id.endsWith('/src/vj/film-pipeline.ts'))return code+"\nexport * as T from 'three';";
    },
  }],
  build:{write:false,lib:{entry:'src/vj/film-pipeline.ts',formats:['iife'],name:'Probe'}},
});
const browser=await chromium.launch(softwareCompositor());
try{
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.addScriptTag({content:(Array.isArray(result)?result[0]:result).output[0].code});
  const reports=await page.evaluate(()=>{
    const {T,FilmPipeline}=window.Probe;
    const renderer=new T.WebGLRenderer({preserveDrawingBuffer:true});
    const w=256,h=144,gl=renderer.getContext(),buffer=new Uint8Array(w*h*4);
    renderer.setSize(w,h,false);
    renderer.setClearColor(0);
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.25;
    renderer.info.autoReset=false;
    const camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
    const stage=()=>{
      const scene=new T.Scene(),tint=new T.Vector3(),point={value:1};
      const material=new T.ShaderMaterial({
        depthTest:false,depthWrite:false,uniforms:{tint:{value:tint},point},
        vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader:'uniform vec3 tint;uniform float point;void main(){float d=length(gl_FragCoord.xy-vec2(128.5,72.5));gl_FragColor=vec4(point>.5&&d>.4?vec3(0.):tint,1.);}',
      });
      scene.add(new T.Mesh(new T.PlaneGeometry(2,2),material));
      return {scene,tint,point};
    };
    const a=stage(),b=stage();
    function read(x=0,y=0){return buffer[4*((72+y)*w+128+x)];}
    function stats(){
      let count=0,components=0,far=0;
      const visited=new Set();
      for(let y=-30;y<=30;y++)for(let x=-30;x<=30;x++){
        if(read(x,y)<3)continue;
        count++;
        if(Math.abs(x)>=10||Math.abs(y)>=10)far+=read(x,y);
        if(visited.has(x+y*w))continue;
        components++;
        const frontier=[[x,y]];
        while(frontier.length){
          const [i,j]=frontier.pop();
          if(Math.abs(i)>30||Math.abs(j)>30||visited.has(i+j*w)||read(i,j)<3)continue;
          visited.add(i+j*w);
          for(let u=i-1;u<=i+1;u++)for(let v=j-1;v<=j+1;v++)frontier.push([u,v]);
        }
      }
      return {count,components,far,draws:renderer.info.render.calls};
    }
    const reports=[];
    const supported=renderer.extensions.has('EXT_color_buffer_float');
    for(const hdr of supported?[true,false]:[false]){
      // Force a real RGBA8 target on HDR-capable hosts as a fallback check.
      const has=renderer.extensions.has;
      if(!hdr)renderer.extensions.has=name=>name==='EXT_color_buffer_float'?false:has.call(renderer.extensions,name);
      const film=new FilmPipeline(renderer);
      renderer.extensions.has=has;
      film.resize(w,h);
      function play(settings={},second=false){
        renderer.info.reset();
        film.render(a.scene,camera,second?b.scene:null,camera,{
          mode:'crossfade',mix:0,bloom:1,exposure:1,vignette:0,grain:0,fade:1,time:0,quality:1,...settings,
        });
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,buffer);
        return [...buffer.slice(4*(72*w+128),4*(72*w+128)+3)];
      }
      a.point.value=1;a.tint.setScalar(hdr?8:1);
      const cases={};
      for(const [id,quality,bloom] of [['off',1,0],['legacy',undefined,1],['low',.65,1],['standard',1,1],['high',1.5,1]]){
        play({quality,bloom});cases[id]=stats();
      }
      a.point.value=b.point.value=0;
      a.tint.set(.08,.04,.01);
      const darkPlain=play({bloom:0}),darkBloom=play();
      a.tint.set(3,1.2,.25);b.tint.setScalar(0);
      const screen={mode:'screen',mix:1,bloom:0,exposure:.65};
      const screenA=play(screen,true);
      b.tint.copy(a.tint);a.tint.setScalar(0);
      const screenB=play(screen,true);
      a.tint.setScalar(1);play({feedback:.6,bloom:0});a.tint.setScalar(0);
      const trail=play({feedback:.6,bloom:0})[0];
      film.resetHistory();
      const cleared=play({feedback:.6,bloom:0})[0];
      film.dispose();
      reports.push({hdr,cases,darkPlain,darkBloom,screenA,screenB,trail,cleared,error:gl.getError(),textures:renderer.info.memory.textures});
    }
    renderer.dispose();
    return reports;
  });
  console.log(browser.version(),JSON.stringify(reports));
  assert.deepEqual(errors,[]);
  for(const report of reports){
    const {cases,screenA,screenB,darkPlain,darkBloom,trail,cleared,error,textures}=report;
    assert.equal(error,0,'WebGL errors');
    assert.equal(textures,0,'all effect targets released');
    assert.equal(cases.off.count,1);
    for(const id of ['low','standard','high']){
      assert.equal(cases[id].components,1,id+' should have a continuous halo');
      assert.ok(cases[id].count>1,id+' must extend beyond the source');
    }
    assert.equal(cases.low.draws,2);
    assert.equal(cases.standard.draws,5);
    assert.equal(cases.high.draws,8);
    if(report.hdr)assert.ok(cases.high.far>cases.standard.far,'wide glow reaches beyond the near field');
    assert.deepEqual(darkPlain,darkBloom,'sub-threshold values stay dark');
    assert.ok(screenA.every((v,i)=>Math.abs(v-screenB[i])<=1),'HDR screen blend is symmetric');
    assert.ok(trail>0&&cleared===0,'reset does not retain stale light');
  }
  const folder=process.env.AIRHARP_EVIDENCE??'screenshots';
  await mkdir(folder,{recursive:true});
  await writeFile(folder+'/vj-film-v144.json',JSON.stringify({
    browser:browser.version(),fixture:'256x144, 1 px light, RGB 8 or 1, red >= 3/255, 8-connected',
    reports,
  },null,2));
}finally{await browser.close();}
