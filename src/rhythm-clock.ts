export const meterBeats=(meter:string)=>(()=>{const [n,d]=meter.split('/').map(Number);return Number.isFinite(n)&&n>0&&[4,8,16].includes(d)?n*4/d:4;})();
export const evenly=(n:number)=>Array.from({length:n},(_,i)=>i/n);
export const swingPhase=(p:number,steps:number,swing:number)=>{const k=Math.round(p*steps);return Math.abs(k/steps-p)<.00001&&k%2===1?Math.min(.99999,p+swing/steps):p;};
export const occurrences=(phase:number,from:number,to:number)=>{const out:number[]=[];for(let n=Math.max(0,Math.ceil(from-phase-1e-9));n+phase<to-1e-9;n++)out.push(n+phase);return out;};

/** Balanced cyclic rhythm, with exactly k onsets in n subdivisions. */
export function euclidean(n:number,k:number,rotation=0):boolean[]{
 n=Math.max(1,Math.min(64,Math.trunc(n)));k=Math.max(0,Math.min(n,Math.trunc(k)));
 const r=((Math.trunc(rotation)%n)+n)%n;
 return Array.from({length:n},(_,i)=>{const j=(i-r+n)%n;return Math.floor((j+1)*k/n)!==Math.floor(j*k/n);});
}
export const METERS=['2/4','3/4','4/4','5/4','7/4','6/8','7/8','9/8','12/8'];
export const rhythmGroups=(meter:string):number[]=>({'5/4':[3,2],'7/4':[4,3],'7/8':[2,2,3],'6/8':[3,3],'9/8':[3,3,3],'12/8':[3,3,3,3]} as Record<string,number[]>)[meter]??Array.from({length:Number(meter.split('/')[0])},()=>1);

/** Track cycle in master bars: 12 steps against 16 gives a 3/4-bar loop. */
export function trackOccurrences(phase:number,from:number,to:number,trackSteps:number,masterSteps:number){const cycle=Math.max(1,Math.min(64,trackSteps))/Math.max(1,masterSteps);return occurrences(phase,from/cycle,to/cycle).map(x=>x*cycle);}
export function trackPhase(masterPosition:number,trackSteps:number,masterSteps:number){const cycle=Math.max(1,Math.min(64,trackSteps))/Math.max(1,masterSteps);return ((masterPosition/cycle)%1+1)%1;}

/** Exact repeat interval of master and audible independent track cycles, in master bars. */
export function commonCycleBars(masterSteps:number,trackSteps:readonly number[],maxBars=128){
 const gcd=(a:number,b:number):number=>b===0?a:gcd(b,a%b);
 if(!Number.isSafeInteger(masterSteps)||masterSteps<1||masterSteps>96)throw Error('无效主循环');
 let steps=masterSteps;
 for(const n of trackSteps){if(!Number.isSafeInteger(n)||n<1||n>96)throw Error('无效轨道循环');steps=steps/gcd(steps,n)*n;if(steps/masterSteps>maxBars)throw Error('完整复节奏超过 '+maxBars+' 小节，请调整轨道步数');}
 return steps/masterSteps;
}

/** Explicit arrangement notes are anchored to master bars, not polymetric track cycles. */
export function arrangementOccurrences(bar:number,phase:number,bars:number,from:number,to:number){return occurrences((bar+phase)/bars,from/bars,to/bars).map(x=>x*bars);}
export function inferTriad(pitches:readonly number[],minor=false){const scale=minor?[0,2,3,5,7,8,10]:[0,2,4,5,7,9,11];const candidates=scale.map((root,i)=>{const third=scale[(i+2)%7]+(i+2>=7?12:0),fifth=scale[(i+4)%7]+(i+4>=7?12:0);const tones=[root,third%12,fifth%12];const score=pitches.reduce((a,n,j)=>a+(tones.includes((n%12+12)%12)?(j===0?3:2):-.5),0)+(root===0?.2:0);return{root,third:third-root,fifth:fifth-root,score};});return candidates.sort((a,b)=>b.score-a.score)[0];}

/** Map elapsed master bars to a selected timeline region. */
export function regionPosition(elapsed:number,start:number,end:number){const size=end-start;return size>0?start+((elapsed%size)+size)%size:start;}
/** Repeated occurrences of a timeline event inside a selected loop, on an unwrapped clock. */
export function regionOccurrences(points:readonly number[],start:number,end:number,from:number,to:number){const size=end-start;if(size<=0)return [];return points.filter(p=>p>=start&&p<end).flatMap(p=>occurrences((p-start)/size,from/size,to/size).map(x=>x*size)).sort((a,b)=>a-b);}
export function phraseSection(bar:number,kind:'AABA'|'verse-chorus'){return kind==='AABA'?(bar===4||bar===5?'B':'A'):(bar<4?'主歌':'副歌');}
