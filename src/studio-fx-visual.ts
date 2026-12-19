import type {FxKind} from './track-fx-model';
export type FxVisual={amount:number;eq?:number;threshold?:number;ratio?:number;time?:number;feedback?:number;enabled:boolean;pre?:Float32Array;post?:Float32Array;reduction?:number};
export const fxDescriptions:Record<FxKind,string>={eq:'频率响应示意 · 左低频、右高频',distortion:'传输曲线示意 · 输入振幅 → 输出振幅',compressor:'静态压缩曲线示意 · 输入 dB → 输出 dB',delay:'回声能量示意 · 时间轴',reverb:'混响尾音示意 · 时间轴',chorus:'调制延时示意 · 周期',phaser:'移相干涉示意 · 频率轴（非实测频响）'};
export function drawFx(c:HTMLCanvasElement,k:FxKind,v:FxVisual){
 const g=c.getContext('2d');if(!g)return;const w=c.width,h=c.height,mid=h*.5,amount=v.enabled?v.amount:0;
 g.clearRect(0,0,w,h);g.strokeStyle='#8884';for(let i=1;i<5;i++){g.beginPath();g.moveTo(0,i*h/5);g.lineTo(w,i*h/5);g.stroke();}
 const curve=(f:(x:number)=>number,col:string,top=0,height=h)=>{g.strokeStyle=col;g.lineWidth=1.5;g.beginPath();for(let i=0;i<w;i++){const y=top+height*(1-Math.max(0,Math.min(1,f(i/(w-1)))));if(i)g.lineTo(i,y);else g.moveTo(i,y);}g.stroke();};
 const measured=!!v.pre&&!!v.post,modelHeight=measured?h*.57:h;
 if(k==='eq')curve(x=>.5+(v.enabled?(v.eq??0):0)/32/(1+Math.exp(-18*(x-.56))),'#468ad0',0,modelHeight);
 else if(k==='distortion'){curve(x=>x,'#8888',0,modelHeight);curve(x=>.5+.5*((2*x-1)*(1-amount)+Math.tanh(3*(2*x-1))/Math.tanh(3)*amount),'#dc7583',0,modelHeight);}
 else if(k==='compressor'){curve(x=>x,'#8888',0,modelHeight);curve(x=>{const db=x*60-60,t=v.threshold??-18,r=v.enabled?v.ratio??3:1;return (Math.min(db,t)+Math.max(0,db-t)/r+60)/60;},'#dc7583',0,modelHeight);}
 else if(k==='delay'){g.fillStyle='#d69b3b';const d=v.time??.3,span=Math.max(1,d*5);for(let i=0;i<5;i++){const a=i===0?1:amount*Math.pow(v.feedback??.3,i-1),x=6+i*d/span*(w-12);g.fillRect(x,modelHeight*(1-a*.88),4,modelHeight*a*.88);}}
 else if(k==='reverb')curve(x=>amount*Math.exp(-x*6),'#468ad0',0,modelHeight);
 else if(k==='chorus')curve(x=>.5+.36*amount*Math.sin(x*Math.PI*4),'#468ad0',0,modelHeight);
 else if(k==='phaser')curve(x=>.8-amount*.7*Math.pow(Math.cos(x*12),6),'#468ad0',0,modelHeight);
 if(measured){g.strokeStyle='#8887';g.beginPath();g.moveTo(0,modelHeight);g.lineTo(w,modelHeight);g.stroke();curve(x=>.5+.48*v.pre![Math.floor(x*(v.pre!.length-1))],'#468ad0',modelHeight,h-modelHeight);curve(x=>.5+.48*v.post![Math.floor(x*(v.post!.length-1))],'#d69b3b',modelHeight,h-modelHeight);}
 if(v.reduction!==undefined){g.fillStyle='#dc7583';g.fillRect(0,mid-2,w*Math.min(1,Math.abs(v.reduction)/24),3);}
}
