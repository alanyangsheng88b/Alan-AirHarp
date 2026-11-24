import type { Vec2 } from './geometry';

export type GestureHandId = 'left' | 'right';
export type GestureInput = { id: GestureHandId; point: Vec2; pinched: boolean };
export type StringDraft = { a: Vec2; b: Vec2 };
export type GesturePhase = 'IDLE' | 'PINCH_PENDING' | 'DRAWING' | 'RELEASE_PENDING' | 'COMMITTED' | 'TRACKING_LOST';
export type GestureCreationResult = {
  draft: StringDraft | null; commits: StringDraft[]; released: GestureHandId[];
  phase: GesturePhase; cancelled?: 'tracking-lost';
};
const clone = (p: Vec2): Vec2 => ({ x:p.x,y:p.y });
const dist = (a:Vec2,b:Vec2)=>Math.hypot(a.x-b.x,a.y-b.y);
const empty = (phase:GesturePhase='IDLE'):GestureCreationResult=>({draft:null,commits:[],released:[],phase});
type Tx={id:number;ids:GestureHandId[];origin:StringDraft;draft:StringDraft;since:number;releaseSince:number|null;drawing:boolean};

/** Called only by the explicit CREATE tool. One transaction at a time.
 * A missing participant is cancellation, not release. Re-arm only when all
 * visible hands are open and cooldown has expired. */
export class PinchStringCreator {
  private tx:Tx|null=null;
  private seq=0;
  private blocked=false;
  private until=0;
  private state:GesturePhase='IDLE';
  private stableMs:number;private releaseMs:number;private cooldownMs:number;
  constructor(stableMs=130,releaseMs=85,cooldownMs=300){this.stableMs=stableMs;this.releaseMs=releaseMs;this.cooldownMs=cooldownMs;}
  reset():void{this.tx=null;this.blocked=false;this.until=0;this.state='IDLE';}
  get phase():GesturePhase{return this.state;}
  private out(phase:GesturePhase,draft:StringDraft|null=null):GestureCreationResult{
    this.state=phase;return {...empty(phase),draft};
  }
  update(hands:GestureInput[],now:number):GestureCreationResult{
    const seen=new Map(hands.map(h=>[h.id,h]));
    const pinch=hands.filter(h=>h.pinched);
    if(this.blocked){
      if(hands.length&&pinch.length===0&&now>=this.until)this.blocked=false;
      return this.out('IDLE');
    }
    if(new Set(hands.map(h=>h.id)).size!==hands.length||(this.tx&&this.tx.ids.some(id=>!seen.has(id)))){
      this.tx=null;this.blocked=true;this.until=now+this.cooldownMs;
      return {...this.out('TRACKING_LOST'),cancelled:'tracking-lost'};
    }
    if(!this.tx){
      if(!pinch.length)return this.out('IDLE');
      const ids=pinch.map(h=>h.id);
      const a=clone(pinch[0].point),b=clone((pinch[1]||pinch[0]).point);
      this.tx={id:++this.seq,ids,origin:{a,b},draft:{a,b},since:now,releaseSince:null,drawing:false};
      return this.out('PINCH_PENDING');
    }
    let t=this.tx;
    // A second hand may join before the stable-pinch boundary.
    if(!t.drawing&&t.ids.length===1&&pinch.length===2){
      const a=clone(pinch[0].point),b=clone(pinch[1].point);
      this.tx=t={id:++this.seq,ids:pinch.map(h=>h.id),origin:{a,b},draft:{a,b},since:now,releaseSince:null,drawing:false};
    }
    const parts=t.ids.map(id=>seen.get(id)!);
    const allPinched=parts.every(h=>h.pinched);
    if(!t.drawing){
      if(!allPinched){this.tx=null;return this.out('IDLE');}
      if(now-t.since<this.stableMs)return this.out('PINCH_PENDING');
      t.drawing=true;
    }
    if(allPinched){
      t.releaseSince=null;
      t.draft={a:t.ids.length===2?clone(parts[0].point):t.origin.a,b:clone(parts[parts.length-1].point)};
      return this.out('DRAWING',t.draft);
    }
    if(t.releaseSince===null)t.releaseSince=now;
    if(now-t.releaseSince<this.releaseMs)return this.out('RELEASE_PENDING',t.draft);
    const valid=dist(t.draft.a,t.draft.b)>=.06 &&
      Math.max(dist(t.origin.a,t.draft.a),dist(t.origin.b,t.draft.b))>=.04;
    this.tx=null;this.blocked=true;this.until=now+this.cooldownMs;
    return {...this.out(valid?'COMMITTED':'IDLE'),commits:valid?[t.draft]:[],released:t.ids};
  }
}
