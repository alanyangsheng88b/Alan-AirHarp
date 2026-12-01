/** Two-stage transport dispatch: future events stay cancellable until the audio commit window.
 * Web Audio events already sent to an instrument cannot generically be unscheduled.
 * Musical identity is retained across pause/resume to avoid submitting the same onset twice.
 */
type DispatchEvent={key:string;beat:number;at:number;fire:(at:number)=>void};
export class TransportDispatch{
 private pending=new Map<string,DispatchEvent>();
 private committed=new Map<string,number>();
 private sent=0;private late=0;private dropped=0;private cancelled=0;private maxLateMs=0;
 constructor(privateLead=.03,privateLate=.045){
  this.lead=privateLead;this.maxLate=privateLate;
 }
 private readonly lead:number;
 private readonly maxLate:number;
 get hasCommitted(){return this.committed.size>0;}
 enqueue(key:string,beat:number,at:number,fire:(at:number)=>void){
  if(!Number.isFinite(beat)||!Number.isFinite(at)||beat<0||this.pending.has(key)||this.committed.has(key))return false;
  this.pending.set(key,{key,beat,at,fire});return true;
 }
 flush(now:number,beat:number){
  if(!Number.isFinite(now)||!Number.isFinite(beat))return;
  for(const [k,b] of this.committed)if(b<beat-1)this.committed.delete(k);
  const due=[...this.pending.values()].filter(e=>e.at<=now+this.lead).sort((a,b)=>a.at-b.at||a.key.localeCompare(b.key));
  for(const e of due){
   this.pending.delete(e.key);this.committed.set(e.key,e.beat);
   const delay=Math.max(0,now-e.at);this.maxLateMs=Math.max(this.maxLateMs,delay*1000);
   if(delay>this.maxLate){this.dropped++;continue;}
   if(delay>0)this.late++;
   e.fire(Math.max(now+.003,e.at));this.sent++;
  }
 }
 pause(beat:number){
  this.cancelled+=this.pending.size;this.pending.clear();
  for(const [k,b] of this.committed)if(b<beat-1)this.committed.delete(k);
 }
 reset(){this.pending.clear();this.committed.clear();this.sent=this.late=this.dropped=this.cancelled=this.maxLateMs=0;}
 snapshot(){return {queued:this.pending.size,sent:this.sent,late:this.late,dropped:this.dropped,cancelled:this.cancelled,maxLateMs:this.maxLateMs,commitWindowMs:this.lead*1000};}
}
