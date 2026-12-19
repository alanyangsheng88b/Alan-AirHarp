import test from 'node:test';
import assert from 'node:assert/strict';
import {RhythmPulse,paintPulse} from '../src/rhythm-pulse.ts';
import {VisualEventBus} from '../src/vj/audio-reactive.ts';
import {nightSignal} from '../src/rhythm-workstation-model.ts';

function fixture(){
  const bus=new VisualEventBus(),pulse=new RhythmPulse(bus);
  pulse.setActive(true);
  const state={project:nightSignal(),playing:true,at:0};
  const hit={at:1,track:0,midi:36,kind:'kick',scope:'transport',velocity:.8} as const;
  const step=(now:number)=>{pulse.update(now,state);return pulse.levels;};
  return {bus,pulse,state,hit,step};
}

test('pulse: audio-time gating, strongest voice, pad family, frame-independent decay and independent consumers',()=>{
  const {bus,pulse,hit,step}=fixture();
  bus.subscribe('vj');
  bus.emit(hit);bus.emit({...hit,velocity:.2});
  assert.ok(!step(.999).some(Boolean));
  assert.ok(Math.abs(step(1)[0]-.8*.74)<1e-6);
  assert.equal(pulse.levels[0],pulse.levels[10]);
  assert.ok(Math.abs(step(1.13)[0]-.8*.74/4)<1e-6);
  assert.equal(bus.drain(1.13,0,.25,'vj').length,2);
  assert.ok(!step(1.27).some(Boolean));
  bus.emit({...hit,at:1.5,midi:38,kind:'snare'});
  assert.ok(step(1.5)[11]>0);
  assert.equal(pulse.levels[10],0);
});

test('pulse: no VJ bleed, muted/soloed-away, zero gain, late or cancelled events',()=>{
  const {bus,state,hit,step}=fixture();
  const p=state.project;
  bus.emit({...hit,scope:undefined});
  bus.emit({...hit,track:undefined});
  bus.emit({...hit,at:.61});
  bus.emit({...hit,at:1.1});
  bus.cancelFuture('transport',1.05);
  assert.ok(!step(1.15).some(Boolean));
  for(const [now,change] of [
    [2,()=>{p.mix![0].mute=true;}],
    [3,()=>{p.mix![0].mute=false;p.mix![1].solo=true;}],
    [4,()=>{p.mix![1].solo=false;p.mix![0].volume=0;}],
    [5,()=>{p.mix![0].volume=1;p.busLevels=[0,1];}],
    [6,()=>{p.busLevels=[1,1];p.keys=[{param:'volume',at:0,track:0,value:0,curve:'hold'}];}],
  ] as const){
    change();bus.emit({...hit,at:now});
    assert.ok(!step(now).some(Boolean));
  }
});

test('pulse: piano attacks, pause/seek clearing, manual audition and suspending the workspace',()=>{
  const {bus,pulse,state,hit,step}=fixture();
  pulse.schedule(3,.9,1);
  assert.equal(step(.99)[3],0);assert.ok(step(1.01)[3]>0);
  bus.emit({...hit,at:1.05});pulse.schedule(3,1,1.05);
  pulse.clear();assert.ok(!step(1.06).some(Boolean));
  state.playing=false;
  pulse.pad('hat',.65,1.1);
  assert.ok(!step(1.09).some(Boolean));
  assert.ok(step(1.1)[12]>.6);assert.equal(pulse.levels[0],0);
  pulse.setActive(false);
  pulse.pad('kick',1,1.12);bus.emit({...hit,at:1.12});
  state.playing=true;pulse.setActive(true);
  assert.ok(!step(1.13).some(Boolean));
});

test('pulse: reduced motion has no expanding rings; beat position respects the meter and track bank',()=>{
  const {bus,pulse,state,hit,step}=fixture();
  state.project.meter='3/4';state.project.bars=2;state.at=1.45;
  bus.emit({...hit,track:7});step(1);
  const arcs:number[]=[],rects:number[][]=[];
  const noop=()=>{};
  const g={save:noop,restore:noop,fill:noop,beginPath:noop,moveTo:noop,lineTo:noop,stroke:noop,
    fillRect:(...args:number[])=>rects.push(args),arc:(_x:number,y:number)=>arcs.push(y),
  } as unknown as CanvasRenderingContext2D;
  const draw=(first:number,reduced:boolean)=>paintPulse(g,300,272,state,first,pulse.levels,reduced);
  draw(4,true);
  assert.equal(arcs.length,0);assert.deepEqual(rects[0],[200,0,50,15]);
  draw(0,false);assert.equal(arcs.length,0);
  draw(4,false);assert.deepEqual(arcs,[172,172]);
});
