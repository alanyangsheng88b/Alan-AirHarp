export const fxKinds=['eq','distortion','compressor','delay','reverb','chorus','phaser'] as const;
export type FxKind=typeof fxKinds[number];
export type TrackFx={order:FxKind[];enabled:FxKind[];gain:number;eq:number;drive:number;threshold:number;ratio:number;delayTime:number;feedback:number;delayWet:number;sync:'free'|'4n'|'8n'|'8d'|'8t'|'16n';reverbWet:number;chorusWet:number;phaserWet:number};
export const trackFxDefaults:TrackFx={order:[...fxKinds],enabled:[],gain:1,eq:0,drive:.3,threshold:-18,ratio:3,delayTime:.3,feedback:.3,delayWet:.3,sync:'free',reverbWet:.25,chorusWet:.3,phaserWet:.3};
export const fxBounds={gain:[0,1,.01],eq:[-12,12,.5],drive:[0,1,.01],threshold:[-48,0,1],ratio:[1,12,.1],delayTime:[.01,1.5,.005],feedback:[0,.65,.01],delayWet:[0,.8,.01],reverbWet:[0,.7,.01],chorusWet:[0,.6,.01],phaserWet:[0,.6,.01]} as const;
export type FxNumber=keyof typeof fxBounds;
export function sanitizeTrackFx(v:unknown):TrackFx{
 const raw=v&&typeof v==='object'?v as Record<string,unknown>:{},p:TrackFx={...trackFxDefaults,order:[...fxKinds],enabled:[]};
 const valid=(x:unknown):x is FxKind=>typeof x==='string'&&(fxKinds as readonly string[]).includes(x);
 if(Array.isArray(raw.order))p.order=[...new Set([...raw.order.filter(valid),...fxKinds])];
 if(Array.isArray(raw.enabled))p.enabled=[...new Set(raw.enabled.filter(valid))];
 for(const k of Object.keys(fxBounds) as FxNumber[]){const x=raw[k],b=fxBounds[k];if(typeof x==='number'&&Number.isFinite(x))p[k]=Math.max(b[0],Math.min(b[1],x));}
 if(['free','4n','8n','8d','8t','16n'].includes(String(raw.sync)))p.sync=raw.sync as TrackFx['sync'];
 return p;
}
export const TRACK_COUNT=10;
export function sanitizeTrackFxList(v:unknown):TrackFx[]{return Array.from({length:TRACK_COUNT},(_,i)=>sanitizeTrackFx(Array.isArray(v)?v[i]:undefined));}
export function fxDelay(p:TrackFx,bpm:number){const division={'4n':1,'8n':.5,'8d':.75,'8t':1/3,'16n':.25};return Math.max(.01,Math.min(1.5,p.sync==='free'?p.delayTime:60/Math.max(30,Math.min(240,Number.isFinite(bpm)?bpm:120))*division[p.sync]));}
export const rackKey=(p:TrackFx)=>p.order.filter(k=>p.enabled.includes(k)).join(',');
export function moveFx(p:TrackFx,key:FxKind,delta:number){const order=[...p.order],i=order.indexOf(key),j=Math.max(0,Math.min(order.length-1,i+delta));if(i<0||i===j)return p;order.splice(i,1);order.splice(j,0,key);return {...p,order};}
