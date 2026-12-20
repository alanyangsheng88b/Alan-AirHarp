import {measureScope,scopePhase} from './scope-pro-model.ts';
export type DigitalRCParams={frequency:number;duty:number;resistance:number;capacitance:number};
/** Ideal continuous-time zero-initial-state PWM response; t is seconds. */
export function idealRC(t:number,frequency:number,duty:number,tau:number){
 const period=1/frequency,on=period*duty,n=Math.floor(t/period),phase=t-n*period;
 const steadyHigh=-Math.expm1(-on/tau)/(-Math.expm1(-period/tau)),steadyLow=steadyHigh*Math.exp(-(period-on)/tau);
 const low=steadyLow*(-Math.expm1(-n*period/tau));
 return phase<on?1-(1-low)*Math.exp(-phase/tau):(1-(1-low)*Math.exp(-on/tau))*Math.exp(-(phase-on)/tau);
}
/** OfflineAudioContext executes the actual AudioWorklet. No speaker playback. */
export async function captureDigitalRC(p:DigitalRCParams,rate=48000){
 const frequency=Math.max(1,Math.min(rate/8,p.frequency)),tau=Math.max(1e-9,p.resistance*p.capacitance);
 if(![frequency,tau,p.duty].every(Number.isFinite)||p.duty<.01||p.duty>.99)throw Error('无效实验参数');
 const count=Math.min(rate*3,Math.max(2048,Math.ceil(rate*6/frequency)));
 const ctx=new OfflineAudioContext(2,count,rate);
 if(!ctx.audioWorklet)throw Error('当前浏览器不支持离线 AudioWorklet');
 await ctx.audioWorklet.addModule(import.meta.env.BASE_URL+'worklets/digital-rc-processor.js');
 const node=new AudioWorkletNode(ctx,'alan-digital-rc',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{frequency,duty:p.duty,tau}});
 node.connect(ctx.destination);
 try{const rendered=await ctx.startRendering(),input=rendered.getChannelData(0).slice(),actual=rendered.getChannelData(1).slice(),reference=Float32Array.from({length:count},(_,i)=>idealRC((i+1)/rate,frequency,p.duty,tau));
 const inputMetrics=measureScope(input,rate),outputMetrics=measureScope(actual,rate),phase=scopePhase(input,actual,rate,inputMetrics,outputMetrics);
 return {input,actual,reference,rate,frequency,tau,cutoff:1/(2*Math.PI*tau),inputMetrics,outputMetrics,phase,rmse:Math.sqrt(actual.reduce((a,v,i)=>a+(v-reference[i])**2,0)/count)};
 }finally{node.disconnect();node.port.close();}
}
export function installDigitalRC(root:HTMLElement){
 const d=document.createElement('details');d.innerHTML='<summary>Signal Lab 2.3 · PWM / RC 数字处理实采</summary><small>独立、静音的浏览器 AudioWorklet 离线采集。蓝色 PWM、橙色实际数字滤波输出、绿色连续时间理论参考；不是物理硬件电压。修改参数后重新采集。</small><div class="sd-row"><label>频率 Hz <input data-rc="f" type="number" min="1" max="6000" value="100"></label><label>占空比 % <input data-rc="d" type="number" min="1" max="99" value="25"></label><label>R Ω <input data-rc="r" type="number" min="1" max="1000000" value="1000"></label><label>C µF <input data-rc="c" type="number" min=".001" max="10000" step=".001" value="1"></label><button type="button" data-rc-run>采集数字滤波</button><button type="button" data-rc-export disabled>导出 CSV</button></div><canvas width="640" height="220" style="width:100%;height:auto" aria-label="PWM 和 RC 实际数字采样与理论参考"></canvas><output style="display:block;overflow-wrap:anywhere"></output>';root.append(d);
 const run=d.querySelector<HTMLButtonElement>('[data-rc-run]')!,download=d.querySelector<HTMLButtonElement>('[data-rc-export]')!,out=d.querySelector('output')!,canvas=d.querySelector('canvas')!;
 let result:Awaited<ReturnType<typeof captureDigitalRC>>|null=null,revision=0,busy=false;
 const num=(key:string,min:number,max:number)=>{const el=d.querySelector<HTMLInputElement>('[data-rc="'+key+'"]')!;return Math.max(min,Math.min(max,Number(el.value)||min));};
 const invalidate=()=>{revision++;result=null;download.disabled=true;out.textContent='参数已变更，请重新采集';};
 d.addEventListener('input',invalidate);d.addEventListener('toggle',()=>{if(!d.open&&busy)invalidate();});
 run.onclick=async()=>{if(busy)return;const token=++revision;busy=true;run.disabled=true;download.disabled=true;result=null;out.textContent='AudioWorklet 数字采集中…';
 try{const x=await captureDigitalRC({frequency:num('f',1,6000),duty:num('d',1,99)/100,resistance:num('r',1,1e6),capacitance:num('c',.001,1e4)*1e-6});if(token!==revision)return;result=x;download.disabled=false;const g=canvas.getContext('2d');if(g){g.fillStyle='#101827';g.fillRect(0,0,640,220);g.strokeStyle='#304664';for(let i=0;i<=8;i++){g.beginPath();g.moveTo(20+i*75,12);g.lineTo(20+i*75,190);g.stroke();}for(const [v,color] of [[x.input,'#79b7ff'],[x.actual,'#ffb96b'],[x.reference,'#77dfc4']] as const){g.strokeStyle=color;g.beginPath();const n=v.length;for(let i=0;i<600;i++){const a=Math.floor(i*n/600),b=Math.min(n,Math.max(a+1,Math.floor((i+1)*n/600)));let lo=1,hi=0;for(let j=a;j<b;j++){lo=Math.min(lo,v[j]);hi=Math.max(hi,v[j]);}g.moveTo(20+i,185-lo*150);g.lineTo(20+i,185-hi*150);}g.stroke();}g.fillStyle='#c6d8e8';g.fillText('0 – '+(x.input.length/x.rate*1000).toFixed(2)+' ms',20,210);}
 const f=(v:number|null,digits=3)=>v===null?'—':v.toFixed(digits);out.textContent=x.rate+' Sa/s · '+x.input.length+' 点 · f '+f(x.inputMetrics.frequency)+' Hz · Duty '+f(x.inputMetrics.duty===null?null:x.inputMetrics.duty*100)+'% · τ '+f(x.tau*1000)+' ms · fc '+f(x.cutoff)+' Hz · 滤波 RMS '+f(x.outputMetrics.rms)+' · 基波相位 '+f(x.phase)+'° · 理论 RMSE '+f(x.rmse,6)+'（数字值）';
 }catch(e){if(token===revision)out.textContent='采集失败：'+String(e);}finally{busy=false;run.disabled=false;}};
 download.onclick=()=>{if(!result)return;const x=result,rows=['frame,time_s,pwm_digital,rc_digital,rc_ideal'];for(let i=0;i<x.input.length;i++)rows.push([i,(i+1)/x.rate,x.input[i],x.actual[i],x.reference[i]].join(','));const url=URL.createObjectURL(new Blob([rows.join('\n')],{type:'text/csv'})),a=document.createElement('a');a.href=url;a.download='alan-rc-digital.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
}
