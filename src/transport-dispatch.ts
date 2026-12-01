/** Two-stage transport dispatch: future events stay cancellable until the audio commit window.
 * Web Audio events already sent to an instrument cannot generically be unscheduled.
 * Musical identity is retained across pause/resume to avoid submitting the same onset twice.
 * A callback returning false explicitly suppresses an onset; exceptions are not retried.
 */
export type TransportVoiceHandle={at:number;end:number;cancel:(now:number)=>void};
function voiceHandle(value:unknown):value is TransportVoiceHandle{if(!value||typeof value!=='object')return false;const v=value as Partial<TransportVoiceHandle>;return typeof v.at==='number'&&Number.isFinite(v.at)&&typeof v.end==='number'&&Number.isFinite(v.end)&&v.end>=v.at&&typeof v.cancel==='function';}
type DispatchEvent={key:string;beat:number;at:number;fire:(at:number)=>unknown};
export class TransportDispatch{
 private pending=new Map<string,DispatchEvent>();
 private committed=new Map<string,number>();
 private voices=new Map<string,TransportVoiceHandle>();private voiceCancelled=0;private voiceCancelFailed=0;
 private sent=0;private late=0;private dropped=0;private cancelled=0;private maxLateMs=0;
 private failed=0;private suppressed=0;
 constructor(privateLead=.03,privateLate=.045){
  if(!Number.isFinite(privateLead)||privateLead<0||!Number.isFinite(privateLate)||privateLate<0)throw new RangeError('Invalid transport dispatch window');
  this.lead=privateLead;this.maxLate=privateLate;
 }
 private readonly lead:number;
 private readonly maxLate:number;
 get hasCommitted(){return this.committed.size>0;}
 enqueue(key:string,beat:number,at:number,fire:(at:number)=>unknown){
  if(!Number.isFinite(beat)||!Number.isFinite(at)||beat<0||this.pending.has(key)||this.committed.has(key))return false;
  this.pending.set(key,{key,beat,at,fire});return true;
 }
 flush(now:number,beat:number){
  if(!Number.isFinite(now)||!Number.isFinite(beat))return;
  for(const [k,b] of this.committed)if(b<beat-1)this.committed.delete(k);
  for(const [k,v] of this.voices)if(v.end<=now)this.voices.delete(k);
  const due=[...this.pending.values()].filter(e=>e.at<=now+this.lead).sort((a,b)=>a.at-b.at||a.key.localeCompare(b.key));
  for(const e of due){
   if(this.pending.get(e.key)!==e)continue;
   this.pending.delete(e.key);this.committed.set(e.key,e.beat);
   const delay=Math.max(0,now-e.at);this.maxLateMs=Math.max(this.maxLateMs,delay*1000);
   if(delay>this.maxLate){this.dropped++;continue;}
   if(delay>0)this.late++;
   try{const result=e.fire(Math.max(now+.003,e.at));if(result===false)this.suppressed++;else{this.sent++;if(voiceHandle(result))this.voices.set(e.key,result);}}catch{this.failed++;}
  }
 }
 private cancelVoices(now:number){if(!Number.isFinite(now))return;for(const [key,v] of this.voices){this.voices.delete(key);if(v.end<=now)continue;try{v.cancel(now);this.voiceCancelled++;if(v.at>now)this.committed.delete(key);}catch{this.voiceCancelFailed++;}}}
 pause(beat:number,now?:number){
  if(now!==undefined)this.cancelVoices(now);
  this.cancelled+=this.pending.size;this.pending.clear();
  for(const [k,b] of this.committed)if(b<beat-1)this.committed.delete(k);
 }
 reset(now?:number){if(now!==undefined)this.cancelVoices(now);this.voices.clear();this.pending.clear();this.committed.clear();this.sent=this.late=this.dropped=this.cancelled=this.maxLateMs=this.failed=this.suppressed=this.voiceCancelled=this.voiceCancelFailed=0;}
 snapshot(){return {queued:this.pending.size,sent:this.sent,late:this.late,dropped:this.dropped,cancelled:this.cancelled,failed:this.failed,suppressed:this.suppressed,activeVoiceHandles:this.voices.size,voiceCancelled:this.voiceCancelled,voiceCancelFailed:this.voiceCancelFailed,maxLateMs:this.maxLateMs,commitWindowMs:this.lead*1000};}
}
