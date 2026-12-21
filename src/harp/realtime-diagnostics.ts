import type {AudioEventReport} from '../realtime-sweep';
import type {Vec2} from './geometry';
type Source='camera'|'replay'|'pointer'|'editing';
type CameraMeta=VideoFrameCallbackMetadata&{captureTime?:number};
type Frame={id:number;source:Source;inputMs:number;receivedAtMs:number;captureAtMs:number|null;mediaSec:number|null;inferenceMs:number|null;hands:number|null};
type Finger={sweepId:number;hand:string;raw:Vec2;filtered:Vec2;speed:number|null;referenceIds:number[];acceptedIds:number[];blocked:boolean;collisionMs:number};
type Note={sweepId:number;noteId:number;stringId:number;midi:number;decisionMs:number;dispatchMs:number|null;audioNowSec:number|null;stage?:string;scheduled?:number;frame?:number;sampleRate?:number;reason?:string};
const CAP=240;
const n=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:null;
const push=<T>(r:T[],v:T)=>{if(r.length>=CAP)r.shift();r.push(v);};
export function distribution(values:number[]){
 const a=values.filter(x=>Number.isFinite(x)&&x>=0).sort((x,y)=>x-y);const len=a.length;
 if(!len)return null;
 const q=(p:number)=>a[Math.ceil(len*p)-1];
 return {n:len,mean:a.reduce((x,y)=>x+y,0)/len,p50:q(.5),p95:q(.95),p99:q(.99),max:a.at(-1)};
}
export class HarpRealtimeDiagnostics{
 private serial=0;private videos=0;private skipped=0;private inferred=0;private lost=0;
 private noteRequestsTotal=0;private unmatchedAudioReports=0;
 private started=performance.now();private lastVideo:CameraMeta|null=null;
 private lastVideoWall:number|null=null;private activeVideo:HTMLVideoElement|null=null;private cb:number|null=null;
 private observer:PerformanceObserver|null=null;private stalls:number[]=[];
 private frames:Frame[]=[];private fingers:Finger[]=[];private notes:Note[]=[];
 private tracks=new Map<string,{at:number;p:Vec2}>();
 private lastTracked=new Set<string>();
 private settings:{width:number|null;height:number|null;requestedFps:number;negotiatedFps:number|null;maxAdvertisedFps:number|null;driverExposure:number|null}|null=null;
 watch(video:HTMLVideoElement,track:MediaStreamTrack|null,requestedFps:number){
  this.stop();this.activeVideo=video;this.settings=null;this.started=performance.now();
  this.lastVideo=null;this.lastVideoWall=null;this.videos=0;this.skipped=0;this.inferred=0;this.lost=0;
  this.frames=[];this.fingers=[];this.notes=[];this.stalls=[];this.tracks.clear();this.lastTracked.clear();
  this.noteRequestsTotal=0;this.unmatchedAudioReports=0;
  const s=track?.getSettings?.() as (MediaTrackSettings&{exposureTime?:number})|undefined;
  const caps=track?.getCapabilities?.();
  if(s)this.settings={width:n(s.width),height:n(s.height),requestedFps,negotiatedFps:n(s.frameRate),maxAdvertisedFps:n(caps?.frameRate?.max),driverExposure:n(s.exposureTime)};
  if(typeof video.requestVideoFrameCallback==='function'){
   const cb=(at:number,meta:CameraMeta)=>{if(this.activeVideo!==video)return;this.videos++;if(this.lastVideo)this.skipped+=Math.max(0,meta.presentedFrames-this.lastVideo.presentedFrames-1);
     this.lastVideo=meta;this.lastVideoWall=at;this.cb=video.requestVideoFrameCallback(cb);};
   this.cb=video.requestVideoFrameCallback(cb);
  }
  if(typeof PerformanceObserver!=='undefined'&&PerformanceObserver.supportedEntryTypes?.includes('longtask')){
   this.observer=new PerformanceObserver(list=>{for(const item of list.getEntries())push(this.stalls,item.duration);});
   this.observer.observe({type:'longtask'});
  }
 }
 stop(){
  if(this.activeVideo&&this.cb!==null)this.activeVideo.cancelVideoFrameCallback?.(this.cb);
  this.activeVideo=null;this.cb=null;this.observer?.disconnect();this.observer=null;
 }
 frame(source:Source,inputMs:number,inferenceMs:number|null,hands:readonly string[]|null){
  const id=++this.serial;
  if(source==='camera'){
   this.inferred++;
   const seen=new Set(hands??[]);for(const old of this.lastTracked)if(!seen.has(old))this.lost++;
   this.lastTracked=seen;
  }
  // Latest compositor metadata is reported separately. takeFrame does not
  // bind it to the precise image consumed by the detector.
  push(this.frames,{id,source,inputMs,receivedAtMs:performance.now(),
   captureAtMs:null,mediaSec:null,inferenceMs,hands:hands?.length??null});
  return id;
 }
 finger(sweepId:number,hand:string,raw:Vec2,filtered:Vec2,t:number,referenceIds:number[],acceptedIds:number[],blocked:boolean,collisionMs:number){
  if(![raw.x,raw.y,filtered.x,filtered.y].every(Number.isFinite))return;
  const p=this.tracks.get(hand), dt=p?t-p.at:0;
  const speed=p&&dt>0&&dt<250?Math.hypot(p.p.x-raw.x,p.p.y-raw.y)*1000/dt:null;
  if(blocked)this.tracks.delete(hand);else this.tracks.set(hand,{p:{...raw},at:t});
  push(this.fingers,{sweepId,hand,raw:{...raw},filtered:{...filtered},speed,referenceIds:referenceIds.slice(0,24),acceptedIds:acceptedIds.slice(0,24),blocked,collisionMs});
 }
 lostFinger(hand:string){this.tracks.delete(hand);}
 note(sweepId:number|string|undefined,stringId:number,midi:number,decisionMs:number,audioNowSec:number|null){
  const noteId=++this.serial;this.noteRequestsTotal++;
  push(this.notes,{sweepId:typeof sweepId==='number'?sweepId:0,noteId,stringId,midi,decisionMs,dispatchMs:null,audioNowSec});
  return noteId;
 }
 output(e:AudioEventReport){
  const r=this.notes.find(x=>x.noteId===e.id);if(!r){this.unmatchedAudioReports++;return;}
  if((e.stage==='submitted'||e.stage==='rejected')&&r.dispatchMs===null)r.dispatchMs=performance.now();
  r.stage=e.stage;r.scheduled=e.scheduled??r.scheduled;r.frame=e.frame??r.frame;r.sampleRate=e.sampleRate??r.sampleRate;r.reason=e.reason??r.reason;
 }
 rejectVisual(sweepId:number|undefined,stringId:number,midi:number,reason:string){const id=this.note(sweepId,stringId,midi,performance.now(),null);this.output({id,stage:'rejected',reason});}
 snapshot(renderFps:number,masterPcm:{peak:number;rms:number}|null){
  const seconds=Math.max(.001,(performance.now()-this.started)/1000);
  const camera=this.activeVideo;
  return {schema:1,privacy:'local ephemeral; no camera images or upload',clockUnits:{dom:'ms',audio:'sec'},
   counts:{inferred:this.inferred,videoCompositorCallbacks:this.videos,compositorFrameIdGaps:this.skipped,handsLostTransitions:this.lost,
    noteRequests:this.notes.length,lateBeforeSubmission:this.notes.filter(r=>r.scheduled!==undefined&&r.audioNowSec!==null&&r.scheduled<r.audioNowSec).length,
    rejected:this.notes.filter(r=>r.stage==='rejected'||r.stage==='processor-saturated').length,physicalOnsets:this.notes.filter(r=>r.stage==='excited').length,
    // Partition retained records by last observed outcome. Cancellation is not
    // a missed note; no processor acknowledgement is not an acoustic failure.
    // Submitted without outcome includes engines that do not report onset.
    cancelled:this.notes.filter(r=>r.stage==='cancelled').length,
    submittedWithoutOutcome:this.notes.filter(r=>r.stage==='submitted').length,
    unreported:this.notes.filter(r=>r.stage===undefined).length},
   fps:{cameraExposureSampling:null,videoComposited:camera&&typeof camera.requestVideoFrameCallback==='function'?this.videos/seconds:null,inference:camera?this.inferred/seconds:null,render:n(renderFps)},negotiated:this.settings,
   noteCoverage:{sessionRequests:this.noteRequestsTotal,retainedRecords:this.notes.length,evictedRecords:this.noteRequestsTotal-this.notes.length,capacity:CAP,unmatchedAudioReports:this.unmatchedAudioReports,outcomeCountScope:'retained-note-records',rateWarning:'retained outcome counts are not full-session acoustic or detection accuracy'},
   lastCompositorTimeMs:this.lastVideoWall,lastCompositorMetadata:this.lastVideo?{captureTimeMs:n(this.lastVideo.captureTime),mediaSec:n(this.lastVideo.mediaTime),presentedFrames:n(this.lastVideo.presentedFrames),unpairedWithInference:true}:null,masterPcm,
   distributions:{
    inferenceMs:distribution(this.frames.flatMap(f=>f.inferenceMs===null?[]:[f.inferenceMs])),
    collisionMs:distribution(this.fingers.map(f=>f.collisionMs)),
    collisionDecisionToDispatchMs:distribution(this.notes.flatMap(r=>r.dispatchMs===null?[]:[r.dispatchMs-r.decisionMs])),
    nonnegativeAudioScheduleLeadMs:distribution(this.notes.flatMap(r=>r.scheduled===undefined||r.audioNowSec===null?[]:[1000*(r.scheduled-r.audioNowSec)])),
    processorTimingErrorMs:distribution(this.notes.flatMap(r=>r.scheduled===undefined||r.frame===undefined||!r.sampleRate?[]:[Math.abs(1000*(r.frame/r.sampleRate-r.scheduled))])),
    longTaskMs:typeof PerformanceObserver!=='undefined'&&PerformanceObserver.supportedEntryTypes?.includes('longtask')?distribution(this.stalls):null
   },
   frames:this.frames.map(x=>({...x})),fingers:this.fingers.map(x=>({...x,raw:{...x.raw},filtered:{...x.filtered},referenceIds:[...x.referenceIds],acceptedIds:[...x.acceptedIds]})),
   notes:this.notes.map(x=>({...x})),limitations:'referenceIds are geometry of observed segments only; oscillator onset acknowledgement is not acoustic output; no standalone sensor sampling count; callback and inference samples are not frame-paired'};
 }
}
