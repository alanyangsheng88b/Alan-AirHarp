import type {RhythmProject} from './rhythm-lab.ts';
import {laneValue} from './daw-model.ts';
import {channelColors,drumMidi,drumPads,type DrumPad} from './rhythm-workstation-model.ts';
import {rhythmKind,type VisualEventBus,type VJEvent} from './vj/audio-reactive.ts';

const consumer='rhythm-pulse';
const tracks=10;
const release=.26;
type Extra={channel:number;at:number;velocity:number};
type State={playing:boolean;at:number;project:RhythmProject};

// This is a transport onset display, not a measurement of the output PCM.
// Some kits play more than one sound on a lane. Match drum MIDI + family
// first; never turn a piano note or a plucked E3 into a cowbell.
function drumIndex(e:VJEvent,sound:string){
  if(e.kind==='melody'&&sound!=='bell')return -1;
  for(let i=0;i<drumPads.length;i++){
    const name=drumPads[i];
    if(e.midi===drumMidi[name]&&e.kind===rhythmKind(name))return i;
  }
  return rhythmKind(sound)===e.kind?drumPads.indexOf(sound as DrumPad):-1;
}

export class RhythmPulse{
  private bus:VisualEventBus;
  private active=false;
  private extra:Extra[]=[];
  private starts=new Float64Array(tracks+drumPads.length);
  private velocity=new Float32Array(tracks+drumPads.length);
  readonly levels=new Float32Array(tracks+drumPads.length);

  constructor(bus:VisualEventBus){this.bus=bus;}
  setActive(on:boolean){
    if(on===this.active)return;
    this.active=on;
    if(on)this.bus.subscribe(consumer);
    else this.bus.unsubscribe(consumer);
    this.clear();
  }
  clear(){
    this.bus.clear(consumer);
    this.extra.length=0;this.velocity.fill(0);this.levels.fill(0);
  }
  // The sampled piano does not tag its global event with transport scope.
  // Tap only a successful sequencer attack, not all piano/VJ events.
  schedule(channel:number,velocity:number,at:number){
    if(!this.active||!Number.isFinite(at+velocity)||velocity<=0)return;
    if(this.extra.length>=64)this.extra.shift();
    this.extra.push({channel,velocity,at});
  }
  pad(kind:DrumPad,velocity:number,at:number){
    this.schedule(tracks+drumPads.indexOf(kind),velocity,at);
  }
  private strike(channel:number,at:number,strength:number){
    // Coincident chord voices on one lane use the strongest attack.
    if(at===this.starts[channel]&&this.velocity[channel]>=strength)return;
    this.starts[channel]=at;this.velocity[channel]=Math.min(1,strength);
  }
  update(now:number,{project:p,playing,at}:State){
    if(!this.active||!Number.isFinite(now))return;
    const solo=p.mix?.some(m=>m.solo);
    for(let i=0;i<tracks;i++){
      const mix=p.mix?.[i];
      const bus=p.busLevels?.[mix?.bus===1?1:0]??1;
      if(!playing||mix?.mute||solo&&!mix?.solo||bus<=0)this.velocity[i]=0;
    }
    // Drain independently at audio time. Future, cancelled, suppressed and
    // skipped steps cannot light up just because a note exists in a clip.
    const due=this.bus.drain(now,0,release,consumer);
    for(const e of due){
      if(!playing||e.scope!=='transport'||e.track===undefined)continue;
      this.accept(e.track,e.velocity,e.at,p,at,solo,e);
    }
    let keep=0;
    for(const e of this.extra){
      if(e.channel<tracks&&!playing)continue;
      if(e.at>now){this.extra[keep++]=e;continue;}
      if(e.channel<tracks)this.accept(e.channel,e.velocity,e.at,p,at,solo);
      else this.strike(e.channel,e.at,e.velocity);
    }
    this.extra.length=keep;
    for(let i=0;i<this.levels.length;i++){
      const age=now-this.starts[i];
      const fade=age>=0?Math.max(0,1-age/release):0;
      this.levels[i]=this.velocity[i]*fade*fade;
      if(!fade)this.velocity[i]=0;
    }
  }
  private accept(track:number,v:number,start:number,p:RhythmProject,at:number,solo:boolean|undefined,e?:VJEvent){
    if(!Number.isInteger(track)||track<0||track>=tracks)return;
    const mix=p.mix?.[track];
    if(mix?.mute||solo&&!mix?.solo)return;
    const base=mix?.volume??1;
    const gain=p.keys?.length?laneValue(p.keys,track,'volume',at,base):base;
    const strength=v*gain*(p.busLevels?.[mix?.bus===1?1:0]??1);
    if(strength<=0)return;
    this.strike(track,start,strength);
    if(e){
      const index=drumIndex(e,p.sounds[track]);
      if(index>=0)this.strike(tracks+index,start,strength);
    }
  }
}

// Paint over the existing cached score, never another stage or RAF loop.
// Raster cost depends on the six visible lanes, not project note count.
export function paintPulse(g:CanvasRenderingContext2D,w:number,h:number,s:State,first:number,levels:Float32Array,reduced:boolean){
  const bars=s.project.bars??1,beats=Number.parseInt(s.project.meter,10);
  const x=Math.max(1,Math.min(w-1,s.at/bars*w));
  const beatWidth=w/(bars*beats),row=(h-32)/6;
  g.save();
  if(s.playing){
    const start=Math.min(bars*beats-1,Math.floor(s.at*beats))*beatWidth;
    g.fillStyle='#7df4ff22';g.fillRect(start,0,beatWidth,15);
    g.fillStyle='#8aeaff';g.fillRect(start,13,Math.max(beatWidth,1),2);
    if(!reduced){
      g.fillStyle='#92e7ff0f';g.fillRect(start,32,beatWidth,h-32);
      g.fillStyle='#85dfff24';g.fillRect(x-3,15,6,h-15);
    }
  }
  g.fillStyle=s.playing?'#caffff':'#e4beff';
  g.fillRect(x-.85,14,1.7,h-14);
  g.beginPath();g.moveTo(x-5,15);g.lineTo(x+5,15);g.lineTo(x,21);g.fill();
  if(s.playing&&row>0)for(let lane=0;lane<6;lane++){
    const track=first+lane,level=levels[track];
    if(level<.015)continue;
    const tone=channelColors[track],y=32+row*(lane+.5);
    g.fillStyle=tone;
    // The edge cue stays anchored even when the playhead is at the margin.
    g.globalAlpha=reduced?1:.45+.55*level;
    g.fillRect(0,y-row*.38,3,row*.76);
    if(reduced)continue;
    const radius=Math.min(row*.32,4+Math.sqrt(level)*7);
    g.globalAlpha=.15+.4*level;
    g.beginPath();g.arc(x,y,radius,0,Math.PI*2);g.fill();
    g.globalAlpha=.4+.55*level;
    g.strokeStyle=tone;g.lineWidth=1.4;g.stroke();
    g.fillStyle='#efffff';g.beginPath();g.arc(x,y,1.6+level*2,0,Math.PI*2);g.fill();
  }
  g.restore();
}
