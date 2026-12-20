import {sweepOffsetsMs,harpInferenceInterval} from './realtime-sweep';
import {HarpRealtimeDiagnostics} from './harp/realtime-diagnostics';
import {performanceVelocity,type PerformanceCurve} from './performance-dynamics';
import {clampWidth,stringWidths,showPlayerMenu,type ContextItem} from './harp/player-controls';
import './harp-player-controls.css';
import {StudioWorkbench} from './studio-workbench';
import {mountStudioCommand} from './studio-command';
import './studio-command.css';
import {readStudio,isClassicStudio} from './studio-routing';
import {version as studioVersion} from '../package.json';
import {CameraSession,type CameraState} from './camera-session';
import {sanitize,type Patch} from './sound-design-model';
import {validateStrings} from './project-timeline';
import './style.css';
import * as THREE from 'three';
import * as Tone from 'tone';
import { HandTracker, type TrackedHand } from './hand-tracking';
import { GestureMapper, SCALES, noteNameToMidi, type ScaleName } from './gesture-mapping';
import { AudioEngine, type EngineType, type FilterType, type Instrument } from './audio-engine';
import { HarpModel, ContinuousStringCollider, distance, type Vec2, type LightString, type StringPhysics } from './harp/geometry';
import { LightStage, type StringFX } from './harp/visual';
import { StageControls } from './harp/stage-controls';
import { drawHands, mapCameraPoint } from './harp/skeleton';
import {toneGestureRatio} from './draw-music-model';
import { SeamlessGestures, pinchRatio, type GestureInput, type StringDraft } from './harp/seamless-gesture';
import {closestCurve,curvePoint,curvePoints,elasticIsHeld,elasticStretch,strainPitchBend,type ElasticRelease} from './harp/elastic-string';
import { CameraStringEditor } from './harp/camera-editor';
import { StringEditor, type Endpoint } from './harp/string-editor';
import { snapToScale, midiName, chordNotes, geometryMidi, tensionPitch, DEFAULT_TENSION, type ChordKind, type ArpDirection } from './harp/music';
import { Arpeggiator } from './harp/sequencer';
import { DiagnosticsPanel } from './harp/diagnostics';
import {FrameMonitor} from './performance-pro.ts';
import { OneEuro2D } from './harp/hand-smoothing';
import { BallStage } from './harp/ball-stage';
import { RhythmLab } from './rhythm-lab';
import {SoundDesignPanel} from './sound-design-panel';
import {DrawMusic} from './draw-music';
import {VJStudio} from './vj/studio';
import './five-studios.css';
import './landscape-workbench.css';
import {GestureCamera,cameraIssues,cameraIssue,type StartPhase,type CameraIssue} from './gesture-camera';

type Mode = 'harp' | 'synth' | 'rhythm' | 'draw';
type Tool = 'play' | 'create' | 'move' | 'erase';
type PinchState = { down: boolean; a: Vec2; b: Vec2; target: number | null; last: Vec2 };
const ENGINES: Record<EngineType,string> = {karplus:'Karplus-Strong',superwave:'Superwave',wavetable:'Wavetable',pad:'Pad',analog:'Analog',physical:'Physical String · 真实拨弦'};
const NOTE_NAMES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const $ = <T extends HTMLElement=HTMLElement>(id:string):T => document.getElementById(id) as T;
const asPercent=(n:number)=>Math.round(n*100)+'%';
const asPoint=(e:Pick<MouseEvent,'clientX'|'clientY'>,el:HTMLElement):Vec2=>{const r=el.getBoundingClientRect();return{x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};};
const slider=(name:string,label:string,value:number)=>'<label class="slider-label"><span>'+label+' <output id="out-'+name+'">'+asPercent(value)+'</output></span><input type="range" id="'+name+'" min="0" max="100" value="'+Math.round(value*100)+'"></label>';
const option=(k:string,label:string,selected=false)=>'<option value="'+k+'"'+(selected?' selected':'')+'>'+label+'</option>';
const selected = (id:string) => $(id) as HTMLSelectElement;

class AirHarpApp {
  private audio = new AudioEngine();
  private realtime=new URLSearchParams(location.search).get('realtime')==='diag'?new HarpRealtimeDiagnostics():null;
  private performanceMode:'quality'|'balanced'|'fast'='balanced';private stringPatches=new Map<number,Patch>();private handPatches:Partial<Record<'left'|'right',Patch>>={};
  private rhythm!:RhythmLab;
  private drawMusic!:DrawMusic;
  private vj?:VJStudio;
  private soundDesign!:SoundDesignPanel;
  private instrument:Instrument='classical';
  private pitchMode:'scale'|'physical'|'free'='scale';
  private pitchFor(s:LightString):number {if(s.manualMidi)return s.midi;const l=Math.max(.06,distance(s.a,s.b));if(this.pitchMode==='physical')return Math.max(24,Math.min(108,this.rootMidi+12-12*Math.log2(l/.65)));if(this.pitchMode==='free')return Math.max(24,Math.min(108,this.rootMidi+12+24*(.5-(s.a.y+s.b.y)/2)));return geometryMidi(s.a,s.b,this.rootMidi,SCALES[this.scale].intervals);}
  private tracker = new HandTracker();
  private mapper = new GestureMapper();
  private model = new HarpModel();
  private balls=new BallStage();
  private ballMode=false;
  private ballDrag:number|null=null;private ballPointerStart:Vec2|null=null;private ballPointerMoved=false;private ballAim=false;private ballHand:{id:string;start:Vec2;at:number;last:Vec2;moved:boolean}|null=null;private ballHandBlocked=new Set<string>();
  private overlayCanvas!:HTMLCanvasElement;
  private editor = new StringEditor(this.model);
  private cameraEditor = new CameraStringEditor(this.editor);
  private anchors:Vec2[]=[];
  private editHighlights: {id:number;a:Vec2;b:Vec2;point:Vec2}[]=[];
  private arp = new Arpeggiator((midi, time) => this.audio.pluckAt(midi, .7, 185, time));
  private smoothing = new OneEuro2D();
  private diagnostics!: DiagnosticsPanel;
  private selectedString: number | null = null;
  private lastError = '';
  private cameraPermission = '未请求';
  private cameraPanel?: GestureCamera;
  private guideCamera = false;
  private inferenceMs = 0;
  private creationPhase = 'IDLE';
  private continuousCreate = false;
  private pinchDown = new Map<string, boolean>();
  private lastDiagnosticsAt = 0;private perfMonitor=new FrameMonitor();private lastPerfAt=0;
  private collider = new ContinuousStringCollider(.14,95,140,.009,id=>this.audio.dampString(id));
  private stage!: LightStage;
  private mode: Mode = 'harp';
  private tool: Tool = 'play';
  private mirror = true;
  private cameraVisible = false;
  private frontCamera = true;
  private hands: TrackedHand[] = [];
  private pinches = new Map<string,PinchState>();
  private creator = new SeamlessGestures();
  private handDrafts: StringDraft[] = [];
  private handCollider = new ContinuousStringCollider(.09, 75, 250, .007,id=>this.audio.dampString(id));
  private strikeCount = 0;
  private pullAudio=new WeakMap<LightString,{strain:number;at:number}>();
  private draft: {a:Vec2;b:Vec2} | null = null;
  private pointerDraft: {a:Vec2;b:Vec2;target:number|null;last:Vec2;endpoint?: Endpoint; pointerId: number} | null = null;
  private stream: MediaStream | null = null;
  private cameraEnabled = false;
  private cameraState:CameraState='off';
  private cameraSession=new CameraSession();
  private pianoOwnedCamera=false;
  private audioReady = false;
  private busy = false;
  private graphOpening: Promise<void> | null = null;
  private scale: ScaleName = 'minorPentatonic';
  private rootNote = 'C';
  private octave = 3;
  private lastFrame = performance.now();
  private lastPaint = 0;
  private harpStageVisible = true;
  private readonly mobile = matchMedia('(max-width: 820px) and (pointer: coarse)').matches;
  private lastMeter = 0;
  private readonly smokeMode = new URLSearchParams(location.search).has('smoke');
  private readonly studioEntry = readStudio(new URL(location.href));
  private readonly classicStudio = isClassicStudio(new URL(location.href));
  private workbench:StudioWorkbench|null=null;
  private lastDetect = 0;
  private fps = 0;
  private recording: MediaRecorder | null = null;
  private recorded: Blob[] = [];
  private recordUrl:string|null=null;
  private recordingStream:MediaStream|null=null;
  private recordCanvas = document.createElement('canvas');
  private recordContext = this.recordCanvas.getContext('2d')!;
  private lastStatus = '';
  private readonly video: HTMLVideoElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly handsCanvas: HTMLCanvasElement;
  constructor(){
    this.renderUI();
    this.diagnostics = new DiagnosticsPanel($('control-body'));
    if(new URLSearchParams(location.search).has('smoke'))(window as unknown as {__airHarpPointerEvents?:string[]}).__airHarpPointerEvents=[];
    this.video=$<HTMLVideoElement>('camera');
    this.canvas=$<HTMLCanvasElement>('light-canvas');
    this.handsCanvas=$<HTMLCanvasElement>('hands-canvas');
    this.stage=new LightStage(this.canvas,this.model);
    if('IntersectionObserver' in window){
      const observer=new IntersectionObserver(([entry])=>{this.harpStageVisible=entry.isIntersecting;},{rootMargin:'24px'});
      observer.observe($('stage-wrap'));
    }
    this.overlayCanvas=$<HTMLCanvasElement>('ball-canvas');
    this.rhythm=new RhythmLab($('stage-wrap'),this.audio,async()=>{if(!this.audioReady)await this.activate();else if(this.audio.audioState!=='running')await this.resumeAudio();},()=>this.soundDesign.getProject(),data=>this.soundDesign.loadProject(data),()=>this.soundDesign.exportStudio());
    this.drawMusic=new DrawMusic($('stage-wrap'),this.audio,async()=>{if(!this.audioReady)await this.activate();else if(this.audio.audioState!=='running')await this.resumeAudio();},()=>this.soundDesign.getProject().patch);
    const vjContainer=document.createElement('div');$('stage-wrap').before(vjContainer);
    const vj=this.vj=new VJStudio(vjContainer,{pianoAnalyze:(samples,scratch)=>this.audio.readAnalysis('track9post','track9post',samples,scratch,'mono','mono','piano-anatomy'),pianoPrepare:(notes,progress)=>this.audio.preparePianoSamples(notes,progress),pianoAttack:(m,v,at)=>this.audio.pianoAttack(m,v,at),pianoSend:notes=>{
      this.rhythm.importPianoNotes(notes);
      if(this.workbench){this.workbench.select('rhythm',true);document.querySelector<HTMLButtonElement>('.rl-workspace-nav [data-workspace=arrange]')?.click();this.status('钢琴音符已发送至节拍工作室的编曲空轨。');}
    },pianoCamera:on=>{if(on==='leave'){if(this.pianoOwnedCamera)this.stopCamera();return;}if(on){if(!this.cameraEnabled&&this.cameraState!=='starting')void this.startCamera(true);else this.vj?.pianoCameraState(this.cameraState);}else if(this.cameraEnabled||this.cameraState==='starting')this.stopCamera();},anatomy:()=>this.rhythm.anatomyVisualState,selectAnatomy:track=>this.rhythm.selectAnatomyTrack(track),anatomyWave:(track,out)=>{const scratch=new Float32Array(out.length);this.audio.readAnalysis('track'+track+'post','track'+track+'post',out,scratch,'mono','mono','vj-anatomy');},levels:()=>this.audio.getVisualLevels(),clock:()=>this.audio.modulationClock,events:this.audio.visualEvents,backing:()=>this.audio.backingBeatMap,timeline:()=>this.audio.backingTimeline,seekBacking:seconds=>this.audio.seekBackingTrack(seconds),toggleBacking:()=>this.audio.toggleBackingTrackPlayback(),bpm:()=>this.rhythm.bpm,beatsPerBar:()=>this.rhythm.beatsPerBar,testHit:(kind,velocity,at,midi)=>this.audio.rhythmHit(kind==='melody'?'pluck':kind,velocity,at,undefined,midi,kind==='bass'?.13:.10),playing:()=>this.mode==='rhythm'&&this.rhythm.isPlaying,phase:()=>this.rhythm.playbackPosition,arrangementCue:()=>this.mode==='rhythm'&&this.rhythm.isPlaying?this.rhythm.arrangementCue:null,automation:()=>this.mode==='rhythm'&&this.rhythm.isPlaying?this.rhythm.vjAutomation:null,unlock:()=>this.unlockStudioPlayback(),recordAudio:()=>this.audio.getRecordingDestinationStream(),tracks:()=>this.audio.getTrackSamples(),waveforms:()=>{const result:Float32Array[]=[];const scratch=new Float32Array(1024);for(const key of ['postlimit',...Array.from({length:10},(_,i)=>'track'+i+'post')]){const x=new Float32Array(1024);this.audio.readAnalysis(key,key,x,scratch,'mono','mono','vj-education');result.push(x);}return result;}});
    vj.mountBackground($('stage-wrap'));$('stage-wrap').addEventListener('anatomy-visual',()=>vj.openAnatomy());
    this.rhythm.attachBackgroundControls(document.querySelector<HTMLElement>('.global-vj-controls')!);
    $('mode-vj').addEventListener('click',()=>vj.open());$('mode-piano').addEventListener('click',()=>vj.openPiano());
    new StageControls($('control-body'),$('stage-wrap'),this.stage);
    const perfSection=document.createElement('section');perfSection.className='control-section';
    perfSection.innerHTML='<div class="section-tag">演奏性能</div><label>性能模式 <select id="harp-realtime-mode"><option value="quality">高画质</option><option value="balanced" selected>均衡</option><option value="fast">极速演奏</option></select></label>';
    $('control-body').append(perfSection);
    perfSection.querySelector('select')?.addEventListener('change',e=>{
      const value=(e.target as HTMLSelectElement).value;
      this.performanceMode=value==='quality'||value==='fast'?value:'balanced';
      this.stage.setRealtimeQuality(this.performanceMode==='quality'?'high':this.performanceMode==='fast'?'power':null);
      this.handCollider.setRapidReturn(this.performanceMode==='fast');
    });
    if(this.realtime){
      const snapshot=()=>this.realtime?.snapshot(this.stage.getStats().fps,this.audioReady?this.audio.getOutputLevels():null);
      (window as unknown as Record<string,unknown>).__airHarpRealtime={snapshot};
      this.audio.setRealtimeAudioObserver(e=>this.realtime?.output(e));
      const button=document.createElement('button');button.type='button';button.textContent='下载本机实时诊断 JSON';
      button.onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot(),null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='airharp-realtime-diagnostics.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
      perfSection.append(button);
    }
    this.bindCameraFX();
    const fx=document.createElement('section');fx.className='control-section';fx.innerHTML='<div class="section-tag">琴弦特效</div><label class="input-label">特效<select id="string-fx"><option value="classic">Classic Neon · 经典霓虹</option><option value="electric">Electric · 电流</option><option value="plasma">Plasma · 等离子</option><option value="stardust">Stardust · 星尘</option><option value="liquid">Liquid Light · 液态</option><option value="minimal">Minimal · 极简</option></select></label>';$('control-body').append(fx);selected('string-fx').addEventListener('change',()=>this.stage.setStringFX(selected('string-fx').value as StringFX));
    // Blank stage on every startup. Presets require an explicit command.
    if (new URLSearchParams(location.search).has('smoke')) {
      (window as unknown as Record<string, unknown>).__airHarpTest = {
        probePhysicalSweep:async (count:number,reverse=false)=>{
          if(!this.audioReady||!this.realtime)throw Error('Audio and realtime diagnostic mode required');
          if(![6,12,24].includes(count))throw Error('Unsupported probe size');
          await this.audio.setEngine('physical');
          const saved=this.model.strings.slice();
          this.model.strings.length=0;this.handCollider.reset();
          for(let i=0;i<count;i++){const y=.16+i*.028;this.model.add({x:.12,y},{x:.88,y},48+i);}
          const ids=this.model.strings.map(s=>s.id);const t=performance.now();
          try{
            this.processHarpHands([this.replayHand(.50,reverse?.90:.07,false)],t);
            this.processHarpHands([this.replayHand(.50,reverse?.07:.90,false)],t+33.3);
            let peak=0;
            await new Promise<void>(resolve=>{let polls=0;const timer=setInterval(()=>{
             peak=Math.max(peak,this.audio.getOutputLevels().peak);
             if(++polls>=18){clearInterval(timer);resolve();}
            },16);});
            return {orderedExpected:reverse?ids.reverse():ids,peak,mode:this.performanceMode,...this.realtime.snapshot(this.stage.getStats().fps,this.audio.getOutputLevels())};
          }finally{this.model.restore(saved);this.handCollider.reset();}
        },
        measure: async (type: EngineType) => {
          const debug = (s: string) => (window as unknown as Record<string, unknown>).__airHarpAudioDebug = s;
          if (!this.audioReady) throw new Error('Audio has not been unlocked');
          debug('starting switch '+type+' from '+this.audio.currentEngine);
          await this.audio.setEngine(type);
          debug('switch complete '+type);
          const before=this.strikeCount;
          const snapshot=this.model.strings.slice();
          this.model.strings.length=0;
          this.model.add({x:.15,y:.5},{x:.85,y:.5},this.rootMidi+7);
          this.creator.reset();this.cameraEditor.reset();this.anchors=[];this.editHighlights=[];this.handCollider.reset();this.smoothing.reset();this.pinchDown.clear();
          const t=performance.now();
          this.processHarpHands([this.replayHand(.5,.25,false)],t);
          this.processHarpHands([this.replayHand(.5,.75,false)],t+35);
          const strikes=this.strikeCount-before;
          if(strikes!==1)throw new Error('Landmark sweep produced '+strikes+' strikes');
          this.model.restore(snapshot);
          debug('pluck triggered '+type);
          let peak = 0, rms = 0;
          const audioStart=this.audio.audioClockSeconds,deadline=performance.now()+5500;
          do {
            await new Promise<void>(resolve => setTimeout(resolve, 25));
            const level = this.audio.getOutputLevels();
            peak = Math.max(peak, level.peak);
            rms = Math.max(rms, level.rms);
          } while(this.audio.audioClockSeconds-audioStart<(type==='pad'?1.25:.95)&&performance.now()<deadline);
          debug('measured '+type+' audio seconds '+(this.audio.audioClockSeconds-audioStart).toFixed(3));
          return { engine: type, peak, rms, strikes };
        },
        offlineMixProbe:async()=>{const {renderProjectMix,renderStem}=await import('./offline-stems'),{defaultMaster}=await import('./audio-engine'),{modularDefaults}=await import('./modular-model'),{defaults}=await import('./sound-design-model'),{sanitizeTrackFx}=await import('./track-fx-model'),{zipStore}=await import('./zip-store');const fx=sanitizeTrackFx(null),layer={...defaults,enabled:true,delayOn:true,time:.24,feedback:.55,wet:.6},notes:import('./offline-stems').StemNote[]=[{track:0,at:.1,duration:.2,midi:60,velocity:.5,patch:modularDefaults},{track:1,at:.3,duration:.2,midi:67,velocity:.5,engine:'analog',sustain:.75,layer}],tracks=[{track:0,fx,mix:{volume:1,bus:0,delaySend:.4}},{track:1,fx,mix:{volume:1,bus:1,reverbSend:.4}}],master={...defaultMaster,distortion:0,delay:0,reverb:0,chorus:0,designDelay:layer};const render=(bus?:0|1)=>renderProjectMix(notes,tracks,1,1,120,[],master,[1,1],44100,16,bus);const mix=await render(),a=await render(0),b=await render(1),stem=await renderStem(notes.filter(n=>n.track===1),1,1,1,120,fx,{volume:1},[],44100,16);const info=async(result:Blob)=>{const d=new DataView(await result.arrayBuffer());let peak=0,tail=0,before=0;for(let i=44;i<d.byteLength;i+=2){const v=Math.abs(d.getInt16(i,true));peak=Math.max(peak,v);if(i>44+44100*4)tail=Math.max(tail,v);if(i<44+4410*4)before=Math.max(before,v);}return{peak,tail,before,frames:(d.byteLength-44)/4,rate:d.getUint32(24,true),channels:d.getUint16(22,true)};};const zip=await zipStore([{name:'mix.wav',blob:mix},{name:'bus-A-pre-master.wav',blob:a},{name:'bus-B-pre-master.wav',blob:b},{name:'track-2.wav',blob:stem},{name:'project.json',blob:new Blob([JSON.stringify(this.soundDesign.exportStudio())])}]);const bytes=new Uint8Array(await zip.arrayBuffer());return {mix:await info(mix),a:await info(a),b:await info(b),stem:await info(stem),zip:await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(new Blob([bytes]));})};},
        offlineProbe: async (type:EngineType|'drum')=>{const {renderStem}=await import('./offline-stems');const {sanitizeTrackFx}=await import('./track-fx-model');const note={track:0,at:.25,duration:.7,midi:60,velocity:.7};const blob=await renderStem([type==='drum'?{...note,drum:'kick'}:{...note,engine:type,sustain:.75}],0,1,1,120,sanitizeTrackFx(null),{volume:1},[],48000,24);const data=new DataView(await blob.arrayBuffer());let peak=0,before=0;for(let i=44;i<data.byteLength;i+=3){const value=(data.getUint8(i)|data.getUint8(i+1)<<8|data.getUint8(i+2)<<16)<<8>>8;peak=Math.max(peak,Math.abs(value));if(i<44+Math.floor(.24*48000)*6)before=Math.max(before,Math.abs(value));}return {peak,before,rate:data.getUint32(24,true),bits:data.getUint16(34,true),channels:data.getUint16(22,true),frames:(data.byteLength-44)/6};},
        transportVoiceProbe:async()=>{
          const {renderModularVoice}=await import('./modular-voice'),{modularDefaults}=await import('./modular-model'),{TransportDispatch}=await import('./transport-dispatch');
          const rate=48000,ctx=new OfflineAudioContext(3,rate,rate),merge=ctx.createChannelMerger(3);merge.connect(ctx.destination);
          const patch={...modularDefaults,wave:'sine' as const,routes:[],attack:.008,decay:.025,sustain:.8,release:.1};
          const destinations=Array.from({length:3},(_,i)=>{const g=ctx.createGain();g.connect(merge,0,i);return g;});
          const q=new TransportDispatch(.4);
          for(const [i,at] of [0.04,0.25].entries())q.enqueue('voice'+i,i,at,time=>{let handle:import('./transport-dispatch').TransportVoiceHandle|undefined;renderModularVoice(ctx,destinations[i],patch,60,.8,time,.65,undefined,120,0,undefined,h=>{handle=h;});return handle;});
          q.flush(0,0);
          renderModularVoice(ctx,destinations[2],patch,67,.8,.04,.65);
          const pause=ctx.suspend(.125),render=ctx.startRendering();await pause;const cancelledAt=ctx.currentTime;q.pause(.25,cancelledAt);await ctx.resume();const audio=await render;
          const peak=(ch:number,a:number,b:number)=>{const x=audio.getChannelData(ch);let p=0;for(let i=Math.ceil(a*rate);i<Math.min(x.length,Math.floor(b*rate));i++)p=Math.max(p,Math.abs(x[i]));return p;};
          return {source:'native browser OfflineAudioContext samples, not real-time hardware voltage',rate:audio.sampleRate,frames:audio.length,cancelledAt,activeBefore:peak(0,.09,.12),activeDuringFade:peak(0,cancelledAt,cancelledAt+.005),activeAfter:peak(0,cancelledAt+.02,.65),futurePeak:peak(1,.22,.65),independentBefore:peak(2,.09,.12),independentAfter:peak(2,.3,.5),diagnostics:q.snapshot()};
        },
        pianoGestureReplay:(hands:import('./vj/gesture').VJHand[],at=performance.now())=>vj.handleHands(hands,at,undefined,false,'test'),
        soundSamples: () => {const s=this.audio.getSoundDesignSamples();return s?{layer:s.layer,left:s.left,right:s.right}:null;},
        playbackPcm: () => {
          const x=new Float32Array(512),y=new Float32Array(512);
          const piano=this.audio.readAnalysis('track9post','track9post',x,y,'mono','mono','piano-cold-start');
          const peak=(v:Float32Array)=>v.reduce((p,s)=>Math.max(p,Math.abs(s)),0);
          const trackPeak=piano?peak(x):0;
          const master=this.audio.readAnalysis('postlimit','postlimit',x,y,'mono','mono','piano-cold-start');
          return {trackPeak,masterPeak:master?peak(x):0};
        },
        trackSamples: () => this.audio.getTrackSamples(),
        analysisStereoCheck: () => {const a=new Float32Array(4096),b=new Float32Array(4096);const frame=this.audio.readAnalysis('voice','voice',a,b,'left','right');return frame?{left:Math.max(...Array.from(a,Math.abs)),right:Math.max(...Array.from(b,Math.abs))}:null;},
        fullProject: () => this.soundDesign.exportStudio(),
        effectivePatch: () => this.audio.effectiveSoundPatch,
        fxSignal: (track:number,kind:import('./track-fx-model').FxKind) => {const s=this.audio.getTrackEffectSamples(track,kind);return s?{pre:Math.max(...Array.from(s.pre,Math.abs)),post:Math.max(...Array.from(s.post,Math.abs))}:null;},
        soundState: () => ({audio:this.audio.audioState,ready:this.audioReady,switching:this.audio.isSwitchingEngine,patch:this.soundDesign.getProject().patch}),
        stageStats: () => this.stage.getStats(),
        rhythmState:()=>this.rhythm.exportProject(),
        drawState:()=>this.drawMusic.exportProject(),
        drawReplay:(frames:{at:number;hands:{id:string;x:number;y:number;ratio:number;toneRatio?:number;indexX?:number;indexY?:number}[]}[])=>{for(const frame of frames)this.drawMusic.hands(frame.hands,frame.at);return this.drawMusic.exportProject();},
        ballState:()=>({emitters:this.balls.exportEmitters(),balls:this.balls.balls.map(b=>({p:{...b.p},v:{...b.v}}))}),
        projectPoint: (p:Vec2) => this.stage.projectPoint(p),
        replay: (frames: {at:number;hands:{x:number;y:number;pinched:boolean;id:'left'|'right'}[]}[]) => {
          const before=this.strikeCount;this.creator.reset();this.cameraEditor.reset();this.anchors=[];this.editHighlights=[];this.handCollider.reset();this.smoothing.reset();this.pinchDown.clear();
          let previous=frames[0]?.at??0;for(const f of frames){this.model.update(Math.max(0,(f.at-previous)/1000));this.processHarpHands(f.hands.map(h=>this.replayHand(h.x,h.y,h.pinched,h.id)),f.at);previous=f.at;}
          return {strikes:this.strikeCount-before,strings:this.model.strings.length,drafts:this.handDrafts.length,anchors:this.anchors.length,phase:this.creationPhase,geometry:this.model.strings.map(s=>({id:s.id,a:{...s.a},b:{...s.b},curve:curvePoints(s).map(p=>({...p}))}))};
        },
        setStageConfig: (config: Parameters<LightStage['setConfig']>[0]) => this.stage.setConfig(config),
        triggerVisual: () => {const string=this.model.strings[0];if(string){const at=performance.now();this.model.strike(string.id,at,.9,.5);this.stage.emitPluck(string,{x:(string.a.x+string.b.x)/2,y:(string.a.y+string.b.y)/2},.9,.5,at);}}
      };
    }
    this.bindUI();
    this.soundDesign=new SoundDesignPanel($('control-body'),this.audio,async()=>{if(!this.audioReady)await this.activate();else if(this.audio.audioState!=='running')await this.resumeAudio();},()=>this.captureProject(),data=>this.restoreProject(data),(scope,patch)=>{if(scope==='node'||scope==='track')return this.rhythm.assignPatch(scope,patch);if(scope==='string'&&this.selectedString!==null){this.stringPatches.set(this.selectedString,patch);return true;}if(scope==='left'||scope==='right'){this.handPatches[scope]=patch;return true;}return false;});
    const gestureSettings=document.createElement('section');gestureSettings.className='control-section';
    gestureSettings.innerHTML='<div class="section-tag">自动手势</div><label class="input-label">捏合距离（掌长比例）<input id="pinch-sensitivity" type="range" min="18" max="48" value="32"></label><label class="input-label">稳定确认时间（毫秒）<input id="pinch-stable" type="range" min="35" max="250" value="65"></label><label><input id="swap-hands" type="checkbox">交换左右手识别（校准）</label>';
    $('control-body').append(gestureSettings);
    const legacy=Array.from($('control-body').children).filter(e=>e.matches('section.control-section:not(#string-editor)'));
    const icons=['♫','♯','◉','▣','≋','✦','◐','⌁'];
    legacy.forEach((section,i)=>{const tag=section.querySelector('.section-tag');if(!tag)return;const details=document.createElement('details');details.className='alan-legacy-group';const summary=document.createElement('summary');summary.textContent=icons[i%icons.length]+' '+(tag.textContent??'设置').replace(/^\d+\s*\/\s*/,'');section.before(details);details.append(summary,section);if(section.querySelector('#camera-button'))details.open=true;});
    $('resume-audio').hidden=true;
    if (matchMedia('(max-width: 820px)').matches) {
      $('control-body').classList.add('collapsed');
      $('collapse-panel').textContent = '▸';
      $('collapse-panel').setAttribute('aria-expanded', 'false');
    }
    this.bindPointer();
    this.setTool('play');
    this.setMode('harp');
    this.bindFirstPlay();
    if(!this.classicStudio){
      const starter=document.createElement('button');starter.type='button';starter.className='studio-empty-starter';starter.innerHTML='<b>试弹八条光弦</b><small>鼠标或触屏即可，无需摄像头</small>';
      starter.setAttribute('aria-label','试弹八条光弦，无需摄像头');
      starter.addEventListener('pointerdown',event=>event.stopPropagation());
      starter.addEventListener('pointerup',event=>event.stopPropagation());
      starter.onclick=()=>void this.quickPlay();$('stage-wrap').append(starter);
      this.workbench=new StudioWorkbench(document.querySelector<HTMLElement>('.shell')!,()=>vj.close(),(next,previous)=>{
       // The shared audio graph and saved project stay intact when the visible workspace changes.
       if(next!=='draw'&&this.mode==='draw'&&next!=='rhythm'&&next!=='anatomy'&&next!=='harp'&&next!=='synth'&&next!=='ball')this.setMode('harp');
       if(next!=='synth'&&this.mode==='synth'&&(next==='sound'||next==='library'||next==='vj'||next==='piano'))this.audio.noteOff();
       if(previous&&next!=='piano'&&next!=='vj'&&!this.mobile&&!(next==='rhythm'&&matchMedia('(orientation:landscape) and (max-height:540px) and (min-width:540px) and (max-width:1050px)').matches))document.querySelector('.studio-context')?.scrollIntoView({block:'nearest',behavior:'instant'});
      });
      this.cameraPanel=new GestureCamera(document.querySelector<HTMLElement>('.shell')!,()=>this.workbench?.refreshCamera());
      this.publishCamera('off');
      this.workbench.select(this.studioEntry);
      mountStudioCommand(document.querySelector<HTMLElement>('.shell')!,tool=>this.workbench?.select(tool,true));
    }else if(this.studioEntry!=='harp')$('mode-'+this.studioEntry).click();
    this.status('空白舞台：点击「＋ 拉弦」创建琴弦，或主动加载八弦预设。摄像头只在本机处理。');
    requestAnimationFrame(this.loop);
  }
  private projectControlIds=['harp-width','harp-opacity','harp-glow','harp-trigger','harp-contact','harp-response','harp-floor','harp-play-volume','harp-backing-level','harp-rhythm-level','harp-quantize','harp-balance','engine','scale','root','octave','string-physics','instrument','pitch-mode','string-tension','damping','elasticity','sensitivity','distortion','eq','compression','sustain','reverb','delay','chorus','volume','filter','cutoff','resonance','pan','ball-gravity','ball-bounce','ball-friction','play-mode','chord-type','arp-direction','arp-bpm','arp-division','continuous-create','string-fx','visual-theme','visual-quality','visual-bloom','visual-ripple','visual-musicReactive','visual-intensity','visual-radius','visual-threshold','visual-exposure','visual-particles','visual-brightness','visual-vibration','camera-fx','camera-brightness','camera-contrast','camera-saturation','camera-opacity','pinch-sensitivity','pinch-stable','swap-hands'];
  private captureProject(){const settings:Record<string,string|boolean>={};for(const id of this.projectControlIds){const e=document.getElementById(id);if(e instanceof HTMLInputElement||e instanceof HTMLSelectElement)settings[id]=e instanceof HTMLInputElement&&e.type==='checkbox'?e.checked:e.value;}return {settings,strings:this.model.strings.map(s=>({id:s.id,a:{...s.a},b:{...s.b},midi:s.midi,color:s.color,volume:s.volume,sustain:s.sustain,locked:s.locked,manualMidi:!!s.manualMidi,...(s.width!==undefined?{width:s.width}:{})})),rhythm:this.rhythm.exportProject(),emitters:this.balls.exportEmitters(),stringPatches:[...this.stringPatches].filter(([id])=>this.model.strings.some(s=>s.id===id)),handPatches:{...this.handPatches},drawing:this.drawMusic.exportProject(),mode:this.ballMode?'ball':this.mode};}
  private restoreProject(raw:unknown){
    if(!raw||typeof raw!=='object')throw Error('无效完整工程');const p=raw as ReturnType<typeof this.captureProject>;
    const strings=validateStrings(p.strings),rhythm=this.rhythm.validateProject(p.rhythm),emitters=p.emitters===undefined?null:this.balls.validateEmitters(p.emitters);
    if(!p.settings||typeof p.settings!=='object'||!['harp','synth','rhythm','ball','draw'].includes(p.mode))throw Error('无效工程设置');
    const settings:{e:HTMLInputElement|HTMLSelectElement;v:string|boolean}[]=[];
    for(const id of this.projectControlIds){const v=p.settings[id],e=document.getElementById(id);if(v===undefined||!(e instanceof HTMLInputElement||e instanceof HTMLSelectElement))continue;if(e instanceof HTMLInputElement&&e.type==='checkbox'){if(typeof v!=='boolean')throw Error('无效开关 '+id);}else if(e instanceof HTMLSelectElement){if(typeof v!=='string'||!Array.from(e.options).some(o=>o.value===v))throw Error('无效选项 '+id);}else if(typeof v!=='string'||!Number.isFinite(Number(v))||Number(v)<Number(e.min||'-Infinity')||Number(v)>Number(e.max||'Infinity'))throw Error('无效参数 '+id);settings.push({e,v});}
    // Decode drawing and patch data before making any live project changes.
    const applyDrawing=this.drawMusic.prepareRestore(p.drawing);
    const stringPatches=new Map<number,Patch>((Array.isArray(p.stringPatches)?p.stringPatches:[])
      .filter(v=>Array.isArray(v)&&strings.some(s=>s.id===v[0])).map(v=>[v[0],sanitize(v[1])]));
    const handPatches:typeof this.handPatches={};
    for(const side of ['left','right'] as const)if(p.handPatches?.[side])handPatches[side]=sanitize(p.handPatches[side]);
    this.rhythm.stop();this.arp.stop();$('arp-toggle').textContent='▶ 开始琶音';this.audio.noteOff();this.audio.stopSoundAudition();this.setTool('play');for(const s of this.model.strings)this.audio.dampString(s.id);
    for(const {e,v} of settings){if(typeof v==='boolean'&&e instanceof HTMLInputElement)e.checked=v;else if(typeof v==='string'){if(e.id==='engine'&&e.value===v)continue;e.value=v;}e.dispatchEvent(new Event(e instanceof HTMLInputElement&&e.type==='range'?'input':'change',{bubbles:true}));}
    this.model.restore(strings.map(s=>({...s,energy:0,born:performance.now(),lastPluck:-Infinity,phase:0,lastPosition:.5})));this.selectString(null);this.updateArpNotes();this.rhythm.restoreProject(rhythm);if(emitters){this.balls.restoreEmitters(emitters);this.syncEmitterUI();}this.stringPatches=stringPatches;this.handPatches=handPatches;
    applyDrawing();if(this.workbench)this.workbench.select(p.mode as Mode|'ball',true,true);else if(p.mode==='ball')$('mode-ball').click();else this.setMode(p.mode as Mode);
  }
  private guideStep=0;
  private guideBusy=false;
  private guideSteps=[
    ['开启声音','先解锁音频，不需要摄像头权限。','开启声音'],
    ['选择操作方式','鼠标和触屏可直接操作；手势演奏才需要摄像头。','鼠标 / 触屏'],
    ['听到第一个音符','点击试听，听听当前真实音色。','♪ 试听音符'],
    ['开始第一段音乐','空舞台可加载八条协调音阶的光弦，划过琴弦演奏；已有作品不会被覆盖。','体验光弦'],
    ['让音乐点亮舞台','开启音乐视觉背景，演奏时观察声音驱动的变化。','开启 VJ']
  ];
  private refreshFirstPlay(){
    const step=this.guideSteps[this.guideStep];
    $('first-play-progress').textContent='FIRST PLAY · '+(this.guideStep+1)+' / '+this.guideSteps.length;
    $('first-play-title').textContent=step[0];$('first-play-description').textContent=step[1];
    $('first-play-next').textContent=step[2];$('first-play-camera').hidden=this.guideStep!==1;
  }
  private finishFirstPlay(){
    if(this.guideCamera)this.stopCamera();
    $('first-play').hidden=true;try{localStorage.setItem('alan-first-play-v27','complete');}catch{}
  }
  private async advanceFirstPlay(camera=false){
    if(this.guideBusy)return;
    // Permission can stay pending forever. Never lock the touch / mouse route.
    if(this.guideStep===1 && camera && !this.cameraEnabled){
      if(this.cameraState==='starting'){this.stopCamera();return;}
      this.guideCamera=true;void this.startCamera();return;
    }
    if(this.guideCamera)this.stopCamera();
    this.guideBusy=true;
    const button=$<HTMLButtonElement>('first-play-next'),cameraButton=$<HTMLButtonElement>('first-play-camera');
    button.disabled=cameraButton.disabled=true;
    try{
      if(this.guideStep===0){if(!this.audioReady)await this.activate();else if(this.audio.audioState!=='running')await this.resumeAudio();if(!this.audioReady||this.audio.audioState!=='running')return;}
      if(this.guideStep===2){if(this.audio.audioState!=='running')await this.resumeAudio();if(this.audio.audioState!=='running')return;await this.testNote();}
      if(this.guideStep===3){if(this.workbench)this.workbench.select('harp',true,true);else this.setMode('harp');if(!this.model.strings.length)$('reset-strings').click();await this.testNote();}
      if(this.guideStep===4){const source=$<HTMLSelectElement>('global-vj-background');source.value='vj';source.dispatchEvent(new Event('change',{bubbles:true}));if(source.value!=='vj')return;this.finishFirstPlay();return;}
      if(!$('first-play').hidden){this.guideStep++;this.refreshFirstPlay();}
    }finally{this.guideBusy=false;button.disabled=cameraButton.disabled=false;}
  }
  private bindFirstPlay(){
    $('first-play-open').onclick=()=>{this.guideStep=0;this.refreshFirstPlay();$('first-play').hidden=false;};
    $('first-play-next').onclick=()=>void this.advanceFirstPlay();
    $('first-play-camera').onclick=()=>void this.advanceFirstPlay(true);
    $('first-play-skip').onclick=()=>this.finishFirstPlay();
    $('quick-play').onclick=()=>void this.quickPlay();
    let seen=false;try{seen=localStorage.getItem('alan-first-play-v27')==='complete';}catch{}
    if(!seen&&!this.smokeMode&&this.studioEntry==='harp')$('first-play-open').click();
  }
  private async quickPlay(){
    if(this.busy||this.guideBusy)return;
    if(!this.audioReady)await this.activate();else if(this.audio.audioState!=='running')await this.resumeAudio();
    if(!this.audioReady||this.audio.audioState!=='running')return;
    if(this.mode==='rhythm'){if(!this.rhythm.isPlaying)$('rl-play').click();return;}
    if(this.mode==='draw'){this.status('在舞台上拖动画线即可实时演奏；已有曲线可扫描回放。');if(this.drawMusic.exportProject().curves.length)document.querySelector<HTMLButtonElement>('[data-dm="play"]')?.click();else await this.testNote();return;}
    if(this.mode==='harp'&&!this.model.strings.length)$('reset-strings').click();
    if(this.ballMode){if(this.balls.paused){this.balls.paused=false;$('ball-pause').textContent='暂停';}$('ball-launch').click();this.status('弹球已发射 · 碰撞光弦即可发声');return;}
    await this.testNote();
  }
  private updateModeTip(){
    const mode=this.ballMode?'ball':this.mode;
    const tips={harp:'划过光弦发声 · 双手捏合创建，鼠标可手动拉弦',synth:'右手旋律 · 左手音色；快速体验可试听音色',ball:'点击发球点发球 · 拖动发球点改变位置',rhythm:this.classicStudio?'播放后拖动圆点改节奏 · 上下拖音符改音高':'点亮格子加鼓点 · 再点一次取消 · 随时播放试听',draw:'拖动画线即发声 · 选择音色，扫描回放'};
    $('mode-tip').textContent=tips[mode];
    for(const id of ['harp','synth','ball','rhythm','draw'])$('mode-'+id).setAttribute('aria-pressed',String(id===mode));
  }
  private get rootMidi(){return noteNameToMidi(this.rootNote,this.octave);}
  private renderUI(){
    const scaleOpts=Object.entries(SCALES).map(([k,v])=>option(k,v.label,k==='minorPentatonic')).join('');
    const engineOpts=(Object.entries(ENGINES) as [EngineType,string][]).map(([k,v])=>option(k,v,k==='physical')).join('');
    $('app').innerHTML=
      '<div class="shell'+(this.classicStudio?'':' studio-workbench')+'"><header class="topbar"><div class="brand"><div class="mark">A<span>✦</span></div><div><div class="eyebrow">ALAN SOUND LAB / V'+studioVersion.replace(/\.0$/,'')+'</div><h1>大A<span>声音实验室</span></h1></div></div>'+
      '<div class="top-actions"><div class="status-pill"><i id="live-dot"></i><span id="status-short">等待启动</span></div><button class="button ghost" id="help-button">使用帮助</button><button class="button primary" id="start-button">▶ 开始演奏</button></div></header>'+
      '<main class="layout"><section class="stage-panel"><nav class="mode-tabs" aria-label="演奏模式"><button id="mode-harp" class="active" title="划过琴弦发声">◈ 空中光弦</button><button id="mode-synth" title="双手塑造连续声音">〰 手势合成</button><button id="mode-ball" title="弹球撞弦演奏">● 弹球音乐</button><button id="mode-rhythm" title="拖动节拍与音符">♫ 节拍音乐</button><button id="mode-anatomy" type="button" title="声音解剖工作台">声音解剖</button><button id="mode-draw" title="画线即演奏">✎ 音乐绘画</button><button id="mode-piano" title="钢琴演奏与乐谱">♬ 钢琴工作台</button><button id="mode-vj" title="音乐驱动的三维舞台">✦ 音乐视觉</button><button id="mode-sound" title="调整声音">◎ 声音实验室</button><button id="mode-library" title="保存和调用音色">▤ 我的音色库</button></nav><div class="first-play-rail"><span id="mode-tip" aria-live="polite">划过琴弦即可演奏</span><button id="quick-play" type="button">♪ 快速体验</button><button id="harp-rhythm-quick" type="button">播放节拍伴奏</button><button id="first-play-open" type="button">新手引导</button></div><section id="first-play" class="first-play" aria-label="首次演奏引导" hidden><div><small id="first-play-progress"></small><h3 id="first-play-title"></h3><p id="first-play-description"></p></div><div class="first-play-actions"><button id="first-play-next" class="button primary" type="button"></button><button id="first-play-camera" class="button" type="button" hidden>启用手势</button><button id="first-play-skip" class="button ghost" type="button">跳过</button></div></section>'+
      '<div class="stage-wrap" id="stage-wrap" tabindex="0" aria-label="音乐演奏舞台"><video id="camera" muted autoplay playsinline></video><canvas id="light-canvas"></canvas><canvas id="ball-canvas"></canvas><canvas id="hands-canvas"></canvas>'+
      '<div class="stage-heading"><div class="stage-kicker">INTERACTIVE LIGHT STRINGS</div><strong id="stage-title">用指尖触碰光的频率</strong><p id="stage-subtitle">左手锚定 · 右手拉弦 · 松开固定 · 食指划过即演奏</p></div>'+
      '<div class="metrics"><span><b id="fps">--</b> FPS</span><span><b id="hands">0</b> HANDS</span><span><b id="strings">0</b> STRINGS</span><span><b id="peak">--</b> PEAK</span></div>'+
      '<div class="touch-hint" id="touch-hint">无需摄像头也可以用鼠标或手指拨奏</div><div class="draft-caption" id="draft-caption" hidden>正在拉伸光弦…张开手指后自动固定</div></div>'+
      '<button id="resume-audio" class="button primary" hidden>点击恢复声音</button><div class="stage-footer"><div class="toolset"><button id="tool-play" class="active" title="摄像头自动拉弦与演奏">⌁ 自动演奏</button><button id="tool-create" title="鼠标或触屏拖动创建">＋ 手动拉弦</button><button id="tool-move" title="拖动现有琴弦">↗ 移动</button><button id="tool-erase" title="点选删除琴弦">⌫ 删除</button></div><div id="ball-tools" class="ball-tools" hidden><button id="ball-launch">● 发球</button><button id="ball-auto">自动发球：关</button><button id="ball-pause">暂停</button><button id="ball-clear">清空球</button><button id="ball-add">＋发球点</button><button id="ball-remove">删除发球点</button><label>发球点 <select id="ball-select"></select></label><label>模式 <select id="ball-mode"><option value="manual">手动</option><option value="auto">连续</option><option value="beat">BPM 同步</option></select></label><label>方向 <input id="ball-angle" type="range" min="0" max="359"></label><label>速度 <input id="ball-speed" type="range" min="5" max="180"></label><label>频率 <input id="ball-frequency" type="range" min="25" max="400"></label><label>球大小 <input id="ball-size" type="range" min="8" max="35"></label><label>颜色 <input id="ball-hue" type="range" min="0" max="359"></label><label>摩擦 <input id="ball-friction" type="range" min="0" max="100"></label><label>重力 <input id="ball-gravity" type="range" min="0" max="200" value="85"></label><label>弹性 <input id="ball-bounce" type="range" min="20" max="100" value="88"></label></div><div class="stage-utils"><button id="undo-strings" title="撤销">↶ 撤销</button><button id="redo-strings" title="重做">↷ 重做</button><button id="cancel-gesture" title="取消拉弦">取消</button><button id="reset-strings">加载八弦</button><button id="clear-strings">清空</button><label><input id="continuous-create" type="checkbox">连续创建</label></div></div>'+
      '<div class="footnote" id="status-detail" role="status"></div></section>'+
      '<aside class="control-panel"><div class="panel-heading"><div><span class="eyebrow">SOUND ENGINE</span><h2>大A声音实验室</h2></div><button class="collapse-button" id="collapse-panel" aria-expanded="true">▾</button></div><div id="control-body">'+
      '<section class="control-section"><div class="section-tag">01 / 音色引擎</div><label class="input-label">合成器类型<select id="engine">'+engineOpts+'</select></label>'+
      '<div class="engine-note" id="engine-note">物理建模拨弦 · Physical String</div><button id="test-note" class="button outline">♪ 试听当前音色</button></section>'+
      '<section class="control-section"><div class="section-tag">02 / 音高与音阶</div><label class="input-label">音阶<select id="scale">'+scaleOpts+'</select></label><div class="inline-fields">'+
      '<label class="input-label">根音<select id="root">'+NOTE_NAMES.map((n)=>option(n,n,n==='C')).join('')+'</select></label>'+
      '<label class="input-label">八度<select id="octave">'+[2,3,4,5].map((n)=>option(String(n),String(n),n===3)).join('')+'</select></label></div></section>'+
      '<section class="control-section"><div class="section-tag">03 / 混音与效果器</div>'+
      '<label class="input-label">琴弦物理模型<select id="string-physics"><option value="elastic">V1.12 · 真实弹性波动</option><option value="classic">V1.0 · 经典驻波</option><option value="hybrid">混合 · 拉弦物理／快速拨弦驻波</option></select></label><label class="input-label">琴弦物理预设<select id="string-material"><option value="harp" selected>竖琴弦</option><option value="nylon">尼龙弦</option><option value="steel">钢弦</option><option value="custom">自定义</option></select></label>'+slider('string-tension','String Tension · 琴弦松紧度',DEFAULT_TENSION)+'<label class="input-label">物理音色<select id="instrument"><option value="classical">古典吉他</option><option value="steel">钢弦吉他</option><option value="harp">竖琴</option><option value="guzheng">古筝</option><option value="electric">电吉他</option><option value="light">电子光弦</option></select></label><label class="input-label">音高模式<select id="pitch-mode"><option value="scale">音阶吸附</option><option value="physical">物理长度</option><option value="free">自由高度</option></select></label><details><summary>高级物理与音频</summary>'+slider('damping','阻尼',.45)+slider('elasticity','弹性',.58)+slider('sensitivity','振动灵敏度',.55)+slider('distortion','失真干湿比',.12)+slider('eq','EQ 亮度',0)+slider('compression','压缩比',2/7)+'<output id="physical-debug"></output></details>'+slider('sustain','Sustain · 延音',.75)+slider('reverb','空间感 · 混响',.28)+slider('delay','回声 · 延迟',.22)+slider('chorus','Chorus · 合唱',.18)+slider('volume','Master · 总音量',.68)+
      '<label class="input-label">滤波器类型<select id="filter"><option value="lowpass">Lowpass</option><option value="bandpass">Bandpass</option><option value="highpass">Highpass</option></select></label>'+
      slider('cutoff','声音明亮程度 · 截止频率',.65)+slider('resonance','Resonance · 共振',.16)+slider('pan','Pan · 声像',.50)+'</section>'+
      '<section class="control-section"><div class="section-tag">04 / 摄像头与录制</div><div class="stack-buttons"><button id="camera-button" class="button outline">◉ 开启摄像头</button><button id="flip-camera" class="button outline">⇄ 切换前后摄像头</button><button id="mirror-toggle" class="button outline active">镜像：开</button><button id="camera-toggle" class="button outline">摄像头画面：隐藏</button></div>'+
      '<label class="input-label file">背景伴奏<input id="backing" type="file" accept="audio/*"></label>'+
      '<div class="stack-buttons"><button id="backing-play" class="button outline" disabled>播放 / 暂停伴奏</button><button id="record-button" class="button outline">● 开始录制</button><button id="record-pause" class="button outline" hidden>暂停录制</button><label>录制比例 <select id="record-aspect"><option value="16:9">16:9 横屏</option><option value="9:16">9:16 竖屏</option><option value="1:1">1:1 方形</option></select></label><label><input id="record-hands" type="checkbox" checked>录制手势骨架</label><video id="record-preview" controls playsinline hidden style="width:100%"></video><a id="record-download" hidden>下载录制视频</a><button id="mute-button" class="button outline">静音</button></div></section>'+
      '<details class="harp-performance-settings" id="harp-display-panel"><summary>琴弦外观与交互</summary><label class="input-label">粗细预设 <select id="harp-width-preset"><option value="thin">细线</option><option value="normal">标准</option><option value="thick" selected>粗线</option><option value="xl">超粗</option><option value="custom">自定义</option></select></label><label class="input-label">自定义粗细 <input id="harp-width" type="range" min="70" max="400" value="250"></label><label class="input-label">不透明度 <input id="harp-opacity" type="range" min="0" max="100" value="92"></label><label class="input-label">发光 <input id="harp-glow" type="range" min="0" max="150" value="100"></label><p class="hint">外观粗细不改变触发范围。下方仅调摄像头手势的触发与接近抓弦。</p><label class="input-label">手势触发灵敏度<input id="harp-trigger" type="range" min="65" max="135" value="100"></label><label class="input-label">接近抓弦范围<input id="harp-contact" type="range" min="70" max="145" value="100"></label><button id="harp-display-reset" type="button">恢复默认外观</button></details>'+
      '<details class="harp-performance-settings" id="harp-mix-panel" open><summary>弹奏与伴奏混音</summary><label class="input-label" for="harp-play-volume">弹奏音量（光弦）<input id="harp-play-volume" type="range" min="0" max="100" value="100"></label><label class="input-label">伴奏音量（导入音频）<input id="harp-backing-level" type="range" min="0" max="100" value="70"></label><label class="input-label">手势力度曲线<select id="harp-response"><option value="soft">轻柔</option><option value="standard" selected>标准</option><option value="strong">强劲</option></select></label><label class="input-label">最低有效力度<input id="harp-floor" type="range" min="0" max="45" value="22"></label><label><input id="harp-balance" type="checkbox"> 物理拨弦音色平衡</label><label class="input-label">节拍伴奏音量<input id="harp-rhythm-level" type="range" min="0" max="100" value="100"></label><button type="button" id="harp-rhythm-toggle">播放节拍伴奏</button><label><input id="harp-quantize" type="checkbox"> 手势对齐节拍（最多等待 80 ms）</label><p class="hint">对齐仅用于正在播放、未开启摇摆的节拍；超过等待上限时立即发声。电平显示总输出峰值。</p><meter id="harp-output-meter" aria-label="总输出峰值" min="0" max="1" value="0"></meter><output id="harp-output-text">等待开启声音</output></details>'+
      '<section class="control-section" id="string-editor" hidden><div class="section-tag">05 / 单弦编辑 · <b id="selected-id">#-</b> <span id="selected-note"></span></div>'+
      '<label class="input-label">MIDI 音高<input id="string-midi" type="number" min="24" max="108" step="1"></label>'+
      '<div class="stack-buttons"><button id="string-semitone-down">− 半音</button><button id="string-semitone-up">+ 半音</button><button id="string-octave-down">− 八度</button><button id="string-octave-up">+ 八度</button><button id="string-snap">吸附音阶</button></div>'+
      '<label class="input-label">单弦宽度（0 表示使用全局）<input id="string-width-override" type="number" min="0" max="4" step="0.05" value="0"></label>'+
      '<label class="input-label">单弦音量<input id="string-volume" type="range" min="0" max="100"></label>'+
      '<label class="input-label">琴弦颜色<input id="string-color" type="color"></label>'+
      '<label class="input-label">振动延音<input id="string-sustain" type="range" min="10" max="300"></label>'+
      '<div class="stack-buttons"><button id="string-lock">锁定琴弦</button><button id="string-copy">复制琴弦</button><button id="string-delete">删除琴弦</button></div></section>'+
      '<section class="control-section"><div class="section-tag">06 / 和弦与琶音</div>'+
      '<label class="input-label">演奏模式<select id="play-mode"><option value="single">单音</option><option value="chord">和弦</option></select></label>'+
      '<label class="input-label">和弦类型<select id="chord-type"><option value="major">大三和弦</option><option value="minor">小三和弦</option><option value="dom7">属七和弦</option><option value="maj7">大七和弦</option><option value="min7">小七和弦</option></select></label>'+
      '<label class="input-label">琶音方向<select id="arp-direction"><option value="up">上行</option><option value="down">下行</option><option value="updown">上下循环</option><option value="random">随机</option></select></label>'+
      '<label class="input-label">BPM<input id="arp-bpm" type="number" min="40" max="240" value="100"></label>'+
      '<label class="input-label">节奏细分<select id="arp-division"><option value="4n">1/4</option><option value="8n" selected>1/8</option><option value="16n">1/16</option></select></label>'+
      '<button class="button outline" id="arp-toggle">▶ 开始琶音</button></section>'+
      '</div></aside></main><footer class="page-footer"><span>ALAN AIRHARP · PRIVATE-BY-DESIGN HAND TRACKING</span><span>BASED ON AIR-SYNTH BY FLAVIA GAGLIO · MIT</span></footer>'+
      '<div id="help-modal" class="modal" hidden><div class="help-card"><div class="help-top"><h2>如何演奏 AirHarp</h2><button id="close-help" aria-label="关闭">×</button></div><p>点击「开始演奏」以解锁声音。即使拒绝摄像头，也可以用鼠标或触屏拨弦。</p><p><b>光弦模式：</b>指尖快速穿过一根光弦会触发音符；左手先捏合锚定，右手再捏合拉伸，右手松开固定琴弦。双手张开时直接拨弦。鼠标或触屏可用「＋ 手动拉弦」。使用「移动」「删除」按钮编辑琴弦。开启摄像头后，可看到双手共 42 个关键点。</p><p><b>Air-Synth 模式：</b>右手拇指和食指捏合触发连续音，右手上下控制音高、左右调声像；左手上下调滤波器，握拳静音。</p><p>为了准确拨弦，请确保摄像头中的手指和光弦在屏幕上相交。该版本使用屏幕空间碰撞检测，不提供真实三维深度测量。</p><button class="button primary" id="help-ok">开始创作</button></div></div></div>';
  }
  private bindCameraFX():void{
    const filters:Record<string,string>={Original:'none',Natural:'contrast(1.08) saturate(1.08)', 'Cinematic Cool':'sepia(.16) hue-rotate(170deg) saturate(.85) contrast(1.12)', 'Cinematic Warm':'sepia(.28) saturate(1.2) contrast(1.08)',Monochrome:'grayscale(1) contrast(1.12)',Cyberpunk:'hue-rotate(35deg) saturate(1.9) contrast(1.2)', 'Vintage Film':'sepia(.5) contrast(.9)', 'Neon Edge':'contrast(1.65) saturate(2.1)',Duotone:'grayscale(1) sepia(1) hue-rotate(195deg) saturate(1.5)', 'Dark Stage':'brightness(.48) contrast(1.25)'};
    const section=document.createElement('section');section.className='control-section';
    section.innerHTML='<div class="section-tag">镜头滤镜</div><label class="input-label">滤镜<select id="camera-fx">'+Object.keys(filters).map(k=>option(k,k)).join('')+'</select></label>'+slider('camera-brightness','亮度',.5)+slider('camera-contrast','对比度',.5)+slider('camera-saturation','饱和度',.5)+slider('camera-opacity','摄像头透明度',1);
    $('control-body').append(section);
    const ids=['camera-fx','camera-brightness','camera-contrast','camera-saturation','camera-opacity'];
    try{const saved=JSON.parse(localStorage.getItem('alan-airharp-v14-camera')||'{}');for(const id of ids)if(typeof saved[id]==='string')$<HTMLInputElement>(id).value=saved[id];}catch{}
    const apply=()=>{
      const value=(id:string)=>Number($<HTMLInputElement>(id).value)/100;
      const preset=filters[selected('camera-fx').value]||'none';
      this.video.style.filter=(preset==='none'?'':preset+' ')+'brightness('+value('camera-brightness')*2+') contrast('+value('camera-contrast')*2+') saturate('+value('camera-saturation')*2+')';
      this.video.style.setProperty('--camera-opacity',String(value('camera-opacity')));
      for(const id of ids.slice(1))$('out-'+id).textContent=asPercent(value(id));
      try{localStorage.setItem('alan-airharp-v14-camera',JSON.stringify(Object.fromEntries(ids.map(id=>[id,$<HTMLInputElement>(id).value]))));}catch{}
    };
    for(const id of ids)$(id).addEventListener('input',apply);apply();
  }
  private status(message:string,error=false):void{
    if(message===this.lastStatus)return;
    this.lastStatus=message;if(error)this.lastError=message;$('status-detail').textContent=message;
    $('status-short').textContent=error?'需要注意':this.audioReady?'声音已就绪':'等待启动';
    $('live-dot').classList.toggle('ok',this.audioReady&&!error);
  }
  private bindUI():void {
    $('start-button').addEventListener('click',()=>void this.activate());
    $('camera-button').addEventListener('click',()=>{
      if(this.cameraEnabled || this.cameraState==='starting'){this.stopCamera();return;}
      // Start both in the trusted click, without awaiting one from the other.
      if(!this.audioReady)void this.activate();
      else if(this.audio.audioState!=='running')void this.resumeAudio();
      void this.startCamera();
    });
    $('flip-camera').addEventListener('click',()=>{this.frontCamera=!this.frontCamera;if(this.cameraEnabled)void this.startCamera(this.pianoOwnedCamera);});
    $('mirror-toggle').addEventListener('click',()=>{this.setTool('play');this.smoothing.reset();this.mirror=!this.mirror;this.video.classList.toggle('mirrored',this.mirror);$('mirror-toggle').textContent='镜像：'+(this.mirror?'开':'关');});
    this.video.classList.toggle('mirrored',this.mirror);
    $('camera-toggle').addEventListener('click',()=>{
      const source=selected('global-vj-background');
      if(source.value==='vj'){source.value='camera';source.dispatchEvent(new Event('change',{bubbles:true}));return;}
      this.setCameraBackground(!this.cameraVisible);
      if(this.cameraVisible&&!this.cameraEnabled&&this.cameraState!=='starting')void this.startCamera();
    });
    // Selecting Camera is an opt-in. Restoring the same background after VJ
    // is not: don't re-prompt or display a stopped stream after a denial.
    $('global-vj-background').addEventListener('change',()=>{
      if(selected('global-vj-background').value==='camera'&&!this.cameraEnabled&&this.cameraState!=='starting')void this.startCamera();
    });
    $('stage-wrap').addEventListener('stage-background-selected',()=>{
      const source=$('stage-wrap').dataset.backgroundSource;
      if(source==='original')this.setCameraBackground(false);
      else if(source==='camera'){if(this.cameraEnabled)this.setCameraBackground(true);}
      else if(source==='vj'){
        this.cameraPanel?.clearPreview();this.cameraVisible=false;this.video.classList.remove('show');
        $('camera-toggle').textContent='摄像头画面：隐藏';
      }
    });
    $('mode-harp').addEventListener('click',()=>this.setMode('harp'));
    $('mode-synth').addEventListener('click',()=>this.setMode('synth'));
    $('mode-draw').addEventListener('click',()=>this.setMode('draw'));
    $('mode-rhythm').addEventListener('click',()=>this.setMode('rhythm'));$('mode-anatomy').addEventListener('click',()=>{if(this.mode!=='rhythm')this.setMode('rhythm');this.rhythm.openAnatomy(!this.workbench);});for(const [id,selector] of [['mode-sound','.sd-lab'],['mode-library','.sd-library']])$(id).addEventListener('click',()=>{if(id==='mode-sound'&&this.mode==='rhythm')this.soundDesign.selectTrack(this.rhythm.arrangementTrack);const target=document.querySelector<HTMLElement>(selector==='.sd-library'?'.sd-library:has([data-lib-select])':selector);if(!this.workbench&&$('control-body').classList.contains('collapsed'))$('collapse-panel').click();const details=target?.closest('details');if(details)details.open=true;if(!this.workbench||id==='mode-library')target?.scrollIntoView({behavior:this.workbench?'instant':'smooth',block:'start'});});
    $('mode-ball').addEventListener('click',()=>{this.setMode('harp');this.ballMode=true;$('mode-harp').classList.remove('active');$('mode-ball').classList.add('active');$('ball-tools').hidden=false;$('stage-title').textContent='弹球画弦';$('stage-subtitle').textContent='捏合拖动发球点 · 点击发球 · 琴弦碰撞演奏';this.status('弹球模式：点击或短捏发球；长捏拖动位置');this.updateModeTip();});
    selected('string-physics').addEventListener('change',()=>{this.setTool('play');this.model.setPhysics(selected('string-physics').value as StringPhysics);});
    $('ball-launch').addEventListener('click',()=>{if(!this.audioReady)void this.activate();this.balls.spawn();});
    $('ball-auto').addEventListener('click',()=>{if(!this.audioReady)void this.activate();this.balls.auto=!this.balls.auto;this.syncEmitterUI();});
    $('ball-pause').addEventListener('click',()=>{this.balls.paused=!this.balls.paused;$('ball-pause').textContent=this.balls.paused?'继续':'暂停';});
    $('ball-clear').addEventListener('click',()=>this.balls.clear());
    $('ball-add').addEventListener('click',()=>{this.balls.addEmitter();this.syncEmitterUI();});
    $('ball-remove').addEventListener('click',()=>{this.balls.removeEmitter();this.syncEmitterUI();});
    $('ball-select').addEventListener('change',()=>{this.balls.selected=Number(selected('ball-select').value);this.syncEmitterUI();});
    $('ball-mode').addEventListener('change',()=>{if(!this.audioReady)void this.activate();this.balls.current.mode=selected('ball-mode').value as 'manual'|'auto'|'beat';this.balls.current.next=0;this.syncEmitterUI();});
    for(const key of ['angle','speed','frequency','size','hue'] as const)$('ball-'+key).addEventListener('input',()=>{const v=Number($<HTMLInputElement>('ball-'+key).value);this.balls.current[key]=v/(key==='speed'||key==='frequency'?100:key==='size'?1000:1);});
    $('ball-friction').addEventListener('input',()=>{this.balls.friction=Number($<HTMLInputElement>('ball-friction').value)/100;});this.syncEmitterUI();
    $('ball-gravity').addEventListener('input',()=>{this.balls.gravity=Number($<HTMLInputElement>('ball-gravity').value)/100;});
    $('ball-bounce').addEventListener('input',()=>{this.balls.bounce=Number($<HTMLInputElement>('ball-bounce').value)/100;});
    for(const tool of ['play','create','move','erase'] as Tool[])$('tool-'+tool).addEventListener('click',()=>this.setTool(tool));
    $('continuous-create').addEventListener('change',()=>{this.continuousCreate=$<HTMLInputElement>('continuous-create').checked;});
    $('reset-strings').addEventListener('click',()=>{this.cameraEditor.reset();this.editor.perform(()=>this.model.defaultStrings(this.rootMidi,SCALES[this.scale].intervals));this.selectString(null);this.updateArpNotes();this.status('八条光弦已恢复');});
    $('clear-strings').addEventListener('click',()=>{this.cameraEditor.reset();this.editor.perform(()=>{this.model.strings.length=0;});this.creator.reset();this.cameraEditor.reset();this.anchors=[];this.editHighlights=[];this.handDrafts=[];this.handCollider.reset();this.selectString(null);this.updateArpNotes();this.status('已清空光弦，支持撤销。');});
    $('undo-strings').addEventListener('click',()=>{this.cameraEditor.reset();if(this.editor.undo()){this.selectString(null);this.updateArpNotes();this.status('撤销成功');}});
    $('redo-strings').addEventListener('click',()=>{this.cameraEditor.reset();if(this.editor.redo()){this.selectString(null);this.updateArpNotes();this.status('重做成功');}});
    $('cancel-gesture').addEventListener('click',()=>{this.pointerDraft=null;this.draft=null;this.creator.reset();this.cameraEditor.reset();this.anchors=[];this.editHighlights=[];this.editor.cancel();this.setTool('play');this.status('已取消当前创建或编辑');});
    selected('engine').addEventListener('change',()=>void this.changeEngine(selected('engine').value as EngineType));
    const onScale=()=>{this.scale=selected('scale').value as ScaleName;this.repitch();};
    selected('scale').addEventListener('change',onScale);
    const onRoot=()=>{this.rootNote=selected('root').value;this.octave=Number(selected('octave').value);this.repitch();};
    selected('root').addEventListener('change',onRoot);
    selected('octave').addEventListener('change',onRoot);
    selected('filter').addEventListener('change',()=>this.audio.setFilterType(selected('filter').value as FilterType));
    const wire=(id:string,fn:(n:number)=>void)=>{$<HTMLInputElement>(id).addEventListener('input',()=>{
      const v=Number($<HTMLInputElement>(id).value)/100;$('out-'+id).textContent=asPercent(v);fn(v);
    });};
    wire('string-tension',v=>{selected('string-material').value='custom';this.model.setTension(v);this.updateArpNotes();this.updateSelected();});
    selected('instrument').addEventListener('change',()=>{this.instrument=selected('instrument').value as Instrument;});
    selected('pitch-mode').addEventListener('change',()=>{this.pitchMode=selected('pitch-mode').value as typeof this.pitchMode;this.updateArpNotes();this.updateSelected();});
    for(const k of ['damping','elasticity','sensitivity'] as const)wire(k,v=>{selected('string-material').value='custom';this.model.setPhysical(k,v);});
    selected('string-material').addEventListener('change',()=>{
      const key=selected('string-material').value;
      const p=key==='nylon'?[.68,.57,.76,.67]:key==='steel'?[.97,.31,.38,.48]:key==='harp'?[DEFAULT_TENSION,.45,.58,.55]:null;
      if(!p)return;
      const ids=['string-tension','damping','elasticity','sensitivity'] as const;
      for(let i=0;i<ids.length;i++){$<HTMLInputElement>(ids[i]).value=String(Math.round(p[i]*100));$('out-'+ids[i]).textContent=asPercent(p[i]);}
      this.model.setTension(p[0]);this.model.setPhysical('damping',p[1]);this.model.setPhysical('elasticity',p[2]);this.model.setPhysical('sensitivity',p[3]);this.updateArpNotes();this.updateSelected();
    });
    wire('distortion',v=>this.audio.setDistortion(v));wire('eq',v=>this.audio.setEQ(v));wire('compression',v=>this.audio.setCompression(v));
    wire('sustain',v=>this.audio.setSustain(v));
    wire('reverb',v=>this.audio.setReverbMix(v));
    wire('delay',v=>this.audio.setDelayMix(v));
    wire('chorus',v=>this.audio.setChorusMix(v));
    wire('volume',v=>this.audio.setMasterVolume(v));
    const filter=()=>this.audio.setFilter(100*Math.pow(120,Number($<HTMLInputElement>('cutoff').value)/100),.35+Number($<HTMLInputElement>('resonance').value)/100*11.5);
    wire('cutoff',filter);wire('resonance',filter);
    wire('pan',v=>this.audio.setPan((v-.5)*2));
    $('test-note').addEventListener('click',()=>void this.testNote());
    $('mute-button').addEventListener('click',()=>{
      const muted=$('mute-button').classList.toggle('active');
      this.audio.setMuted(muted);$('mute-button').textContent=muted?'取消静音':'静音';
    });
    $<HTMLInputElement>('backing').addEventListener('change',()=>void this.loadBacking());
    $('backing-play').addEventListener('click',()=>this.audio.toggleBackingTrackPlayback());
    $('record-button').addEventListener('click',()=>this.toggleRecord());
    $('record-pause').addEventListener('click',()=>{const recorder=this.recording;if(!recorder)return;if(recorder.state==='recording'){recorder.pause();$('record-pause').textContent='继续录制';}else if(recorder.state==='paused'){recorder.resume();$('record-pause').textContent='暂停录制';}});
    $('collapse-panel').addEventListener('click',()=>{
      const b=$('control-body'),closed=b.classList.toggle('collapsed');$('collapse-panel').textContent=closed?'▸':'▾';
      $('collapse-panel').setAttribute('aria-expanded',String(!closed));
    });
    $('help-button').addEventListener('click',()=>$('help-modal').hidden=false);
    for(const key of ['close-help','help-ok'])$(key).addEventListener('click',()=>$('help-modal').hidden=true);
    this.bindStringEditor();this.bindHarpDisplay();this.bindHarpMix();
    $('stage-wrap').addEventListener('airharp-perform-with-beat',()=>{
      this.carryBeatToHarp=true;if(this.workbench)this.workbench.select('harp',true,true);else this.setMode('harp');
      this.status(this.rhythm.isPlaying?'节拍伴奏继续；可关闭或直接拨弦。':'已切到光弦；可点击播放当前节拍伴奏。');
    });
    for(const id of ['harp-rhythm-toggle','harp-rhythm-quick'])$(id).addEventListener('click',()=>void this.rhythm.toggleHarpBacking());
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){this.vj?.silencePianoGesture();this.rhythm.pause();this.setTool('play');this.smoothing.reset();this.audio.noteOff();this.tracker.resetFrames();}
      if(!document.hidden && this.audioReady && this.audio.audioState!=='running'){
        $('resume-audio').hidden=false;
        this.status('声音已暂停，请点击「恢复声音」');
      }
    });
    $('resume-audio').addEventListener('click',()=>void this.resumeAudio());
    window.addEventListener('pagehide',()=>{this.stopCamera(false);this.arp.stop();this.rhythm.stop();this.vj?.shutdown();});
    document.addEventListener('keydown',(e)=>{
      if(e.defaultPrevented||this.mode!=='harp'||(e.target instanceof HTMLElement&&e.target.closest('input,select,textarea,[contenteditable], [role=menu]')))return;
      if((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='z'){
        e.preventDefault();
        this.cameraEditor.reset();const ok=e.shiftKey?this.editor.redo():this.editor.undo();
        if(ok){this.selectString(null);this.updateArpNotes();}
      }
      if(e.key==='Escape'){this.editor.cancel();this.setTool('play');}
      if((e.key==='Delete'||e.key==='Backspace')&&e.target instanceof HTMLElement&&e.target.closest('#stage-wrap,#string-editor')&&this.selected){e.preventDefault();this.deleteHarpString(true);}
    });
  }
  private get selected(): LightString | undefined {
    return this.selectedString===null ? undefined : this.editor.find(this.selectedString);
  }
  private harpGroup=new Set<number>();
  private selectString(id:number|null,extend=false):void {
    if(!extend)this.harpGroup.clear();
    if(id!==null){if(extend&&this.harpGroup.has(id)){this.harpGroup.delete(id);id=[...this.harpGroup].at(-1)??null;}else this.harpGroup.add(id);}
    this.stage.setSelectedGroup(this.harpGroup);
    this.selectedString=id;
    this.stage.setSelected(id);
    this.updateSelected();
  }
  private updateSelected():void {
    const s=this.selected;
    $('string-editor').hidden=!s;
    if(!s) return;
    $<HTMLInputElement>('string-width-override').value=String(s.width??0);
    $('selected-id').textContent='#'+s.id;
    $('selected-note').textContent=midiName(s.midi);
    $<HTMLInputElement>('string-midi').value=String(s.midi);
    $<HTMLInputElement>('string-volume').value=String(Math.round(s.volume*100));
    $<HTMLInputElement>('string-sustain').value=String(Math.round(s.sustain*100));
    $<HTMLInputElement>('string-color').value='#'+new THREE.Color().setHSL(s.color, .98, .68).getHexString();
    $('string-lock').textContent=s.locked?'解除锁定':'锁定琴弦';
  }
  private updateArpNotes():void {
    for(const s of this.model.strings)if(!s.manualMidi)s.midi=this.pitchFor(s);
    this.arp.setNotes(this.model.strings.map(s=>s.midi+tensionPitch(this.model.tension)).sort((a,b)=>a-b));
    if(!this.model.strings.length) this.arp.stop();
  }
  private bindStringEditor():void {
    const apply=(change:(s:LightString)=>void)=>{
      const s=this.selected;if(!s)return;
      this.editor.perform(()=>change(s));this.updateSelected();this.updateArpNotes();
    };
    for(const [id,change] of [
      ['string-semitone-down',-1],['string-semitone-up',1],
      ['string-octave-down',-12],['string-octave-up',12]
    ] as const) $(id).addEventListener('click',()=>apply(s=>this.editor.set(s.id,{midi:s.midi+change})));
    $('string-snap').addEventListener('click',()=>apply(s=>this.editor.set(s.id,{midi:snapToScale(s.midi,this.rootMidi,SCALES[this.scale].intervals)})));
    $('string-lock').addEventListener('click',()=>apply(s=>this.editor.set(s.id,{locked:!s.locked})));
    $('string-delete').addEventListener('click',()=>{
      const s=this.selected;if(!s||s.locked||this.tool!=='erase')return;
      this.editor.perform(()=>this.model.remove(s.id));this.selectString(null);this.updateArpNotes();
    });
    $('string-copy').addEventListener('click',()=>{
      const s=this.selected;if(!s||this.tool!=='create'||this.mode!=='harp')return;
      let copied:LightString|null=null;
      this.editor.perform(()=>{copied=this.editor.duplicate(s.id);});
      if(copied){this.selectString((copied as LightString).id);if(!this.continuousCreate)this.setTool('play');}
      else this.status('复制失败：已达到16条光弦或琴弦位置不合法',true);
      this.updateArpNotes();
    });
    const bind=(id:string,update:(s:LightString,el:HTMLInputElement)=>void)=>{
      const el=$<HTMLInputElement>(id);
      el.addEventListener('focus',()=>this.editor.begin());
      el.addEventListener('pointerdown',()=>this.editor.begin());
      el.addEventListener('input',()=>{
        const s=this.selected;if(!s)return;
        this.editor.begin();update(s,el);
        $('selected-note').textContent=midiName(s.midi);
        this.updateArpNotes();
      });
      el.addEventListener('change',()=>{this.editor.end();this.updateSelected();});
      el.addEventListener('blur',()=>{this.editor.end();this.updateSelected();});
    };
    $<HTMLInputElement>('string-width-override').addEventListener('change',()=>{
      const v=$<HTMLInputElement>('string-width-override').valueAsNumber;
      if(Number.isFinite(v))apply(s=>{if(v===0)delete s.width;else this.editor.set(s.id,{width:v});});
    });
    bind('string-midi',(s,el)=>this.editor.set(s.id,{midi:Number(el.value)}));
    bind('string-volume',(s,el)=>this.editor.set(s.id,{volume:Number(el.value)/100}));
    bind('string-sustain',(s,el)=>this.editor.set(s.id,{sustain:Number(el.value)/100}));
    bind('string-color',(s,el)=>{
      const c=new THREE.Color(el.value);
      this.editor.set(s.id,{color:c.getHSL({h:0,s:0,l:0}).h});
    });
    const configArp=()=>this.arp.configure(
      Number($<HTMLInputElement>('arp-bpm').value),
      selected('arp-division').value as '4n'|'8n'|'16n',
      selected('arp-direction').value as ArpDirection
    );
    for(const id of ['arp-bpm','arp-division','arp-direction'])$(id).addEventListener('change',configArp);
    $('arp-toggle').addEventListener('click',async()=>{
      if(this.arp.active){this.arp.stop();$('arp-toggle').textContent='▶ 开始琶音';return;}
      if(!this.audioReady)await this.activate();
      if(!this.audioReady)return;
      this.updateArpNotes();configArp();this.arp.start();
      $('arp-toggle').textContent=this.arp.active?'■ 停止琶音':'▶ 开始琶音';
    });
  }
  private async resumeAudio():Promise<void> {
    try {
      if(await this.audio.resume()){
        $('resume-audio').hidden=true;
        this.audioReady=true;
        this.status('声音已恢复');
      } else this.status('浏览器仍然阻止音频，请再次点击恢复',true);
    } catch(err){this.status('音频恢复失败：'+String(err),true);}
  }
  private repitch():void{
    this.editor.perform(()=>this.model.strings.forEach(s=>{if(!s.manualMidi)s.midi=this.pitchFor(s);}));
    this.updateSelected();this.updateArpNotes();
  }
  private carryBeatToHarp=false;
  private setMode(mode:Mode):void{
    this.soundDesign?.lost();this.drawMusic.setActive(mode==='draw');$('mode-draw').classList.toggle('active',mode==='draw');this.rhythm.setActive(mode==='rhythm',mode==='harp'&&this.carryBeatToHarp);this.carryBeatToHarp=false;$('mode-rhythm').classList.toggle('active',mode==='rhythm');$('stage-wrap').classList.toggle('rhythm-mode',mode==='rhythm');
    this.ballMode=false;this.ballDrag=null;this.ballPointerStart=null;this.ballHand=null;this.ballHandBlocked.clear();$('mode-ball').classList.remove('active');$('ball-tools').hidden=true;
    if(this.mode==='synth')this.audio.noteOff();
    this.setTool('play');this.mode=mode;$('harp-rhythm-quick').hidden=mode!=='harp';if(mode!=='synth')this.audio.setMuted($('mute-button').classList.contains('active'));this.stage.setHarpVisible(mode==='harp');this.collider.reset();this.pinches.clear();this.creator.reset();this.cameraEditor.reset();this.anchors=[];this.editHighlights=[];this.smoothing.reset();this.draft=null;
    if(mode!=='harp')this.arp.stop();
    $('mode-harp').classList.toggle('active',mode==='harp');$('mode-synth').classList.toggle('active',mode==='synth');
    $('stage-title').textContent=({harp:'用指尖触碰光的频率',synth:'挥动双手，塑造连续声音',rhythm:'创造自己的节奏与旋律',draw:'把音乐画出来'})[mode];
    $('stage-subtitle').textContent=({harp:'左手锚定 · 右手拉弦 · 松开固定 · 张开手指直接拨弦',synth:'右手控制旋律 · 左手塑造滤波与共振',rhythm:'点击播放 · 拖动节拍顶点 · 上下移动音符',draw:'拖动画线即发声 · 双指并拢选择音色 · 扫描回放'})[mode];
    $('stage-wrap').classList.toggle('synth',mode==='synth');
    this.updateModeTip();
    this.status(mode==='draw'?'音乐绘画：单手捏合绘画，扫描线演奏；食指与中指并拢选择音色。':mode==='rhythm'?'节拍音乐：捏合顶点或音符编辑，点击播放开始。':mode==='harp'?'空中琴弦模式':'手势连续音模式');
  }
  private setTool(tool:Tool):void{
    this.tool=tool;this.creationPhase=tool==='create'?'CREATE_ARMED':'IDLE';this.editor.cancel();this.pinches.clear();this.pointerDraft=null;this.draft=null;this.creator.reset();this.cameraEditor.reset();this.anchors=[];this.editHighlights=[];this.handDrafts=[];this.handCollider.reset();this.collider.reset();this.pinchDown.clear();
    for(const t of ['play','create','move','erase'] as Tool[])$('tool-'+t).classList.toggle('active',t===tool);
    $('stage-wrap').dataset.tool=tool;
  }
  private ensureAudioGraph():Promise<void> {
    if(this.audioReady)return Promise.resolve();
    if(!this.graphOpening){
      // Keep the first resume in the user gesture stack; share the graph with
      // other controls, without coupling it to a harp worklet or camera.
      this.graphOpening=this.audio.start().then(()=>{
        this.audio.setMasterVolume(Number($<HTMLInputElement>('volume').value)/100);
        this.audioReady=true;
        this.soundDesign?.refreshMixer();
      }).finally(()=>{this.graphOpening=null;});
    }
    return this.graphOpening;
  }
  private async unlockStudioPlayback():Promise<void>{
    if(!this.audioReady){
      // Preserve the requested light-string engine in the background. Piano
      // attacks use the shared graph and their own buffer sources, not it.
      void this.activate();
      await this.ensureAudioGraph();
    }
    if(this.audio.audioState!=='running')await this.resumeAudio();
    if(this.audio.audioState!=='running')throw new Error('请再次点击或触碰琴键以恢复声音。');
  }
  private async activate():Promise<void> {
    if(this.busy)return;
    this.busy=true;$('start-button').textContent='初始化音频…';
    try{
      await this.ensureAudioGraph();
      await this.changeEngine(selected('engine').value as EngineType);
      $('start-button').textContent='♪ 声音已启动';
      this.status('声音已激活，可直接用鼠标或触屏演奏。');
    }catch(error){this.status('音频初始化失败：'+String(error),true);$('start-button').textContent='↻ 重试启动';}
    finally{this.busy=false;}
  }
  private async changeEngine(type:EngineType):Promise<void> {
    if(!this.audioReady)return;
    this.status('正在载入声音引擎 '+ENGINES[type]+'…');
    try{
      await this.audio.setEngine(type);
      $('engine-note').textContent=type==='karplus'?'物理建模拨弦 · Karplus-Strong':ENGINES[type]+' · 已载入';
      this.status('声音引擎 '+ENGINES[type]+' 已切换');
    }catch(error){this.status('切换声音引擎失败：'+String(error),true);}
  }
  private async testNote():Promise<void>{
    if(!this.audioReady)await this.activate();
    if(!this.audioReady)return;
    if(this.audio.audioState!=='running')await this.resumeAudio();
    if(this.audio.audioState!=='running')return;
    this.audio.pluck(this.rootMidi+7,.7,180,{brightness:.6,decay:.995,pitchBend:0,position:.5,damping:this.model.damping,sustain:1,instrument:this.instrument});
    const first=this.model.strings[0];if(first){const at=performance.now();this.model.strike(first.id,at,.9,.5);this.stage.emitPluck(first,{x:(first.a.x+first.b.x)/2,y:(first.a.y+first.b.y)/2},.9,.5,at);}
  }
  private setCameraBackground(show:boolean){if(!show)this.cameraPanel?.clearPreview();this.cameraVisible=show;this.video.classList.toggle('show',show);$('camera-toggle').textContent='摄像头画面：'+(show?'显示':'隐藏');$('stage-wrap').dispatchEvent(new Event('stage-camera-visibility'));}
  private publishCamera(state:CameraState,issue?:CameraIssue){
    this.cameraState=state;
    const shell=document.querySelector<HTMLElement>('.shell');if(shell)shell.dataset.cameraState=state;
    this.cameraPanel?.state(state,'permission',issue);
    if(state!=='live')this.workbench?.setTrackedHands(0);
    const button=$('camera-button');
    button.textContent=state==='starting'?'取消启动摄像头':state==='live'?'关闭摄像头':state==='error'?'重试摄像头':'开启摄像头';
    button.setAttribute('aria-pressed',String(state==='live'));
    const message=issue?cameraIssues[issue].join('。'):undefined;
    this.vj?.pianoCameraState(state,message);
    if(this.guideCamera){
      $('first-play-camera').textContent=state==='starting'?'取消启动':'启用手势';
      if(state!=='starting'){
        this.guideCamera=false;
        if(state==='live'&&this.guideStep===1)this.guideStep++;
        this.refreshFirstPlay();
        if(message)$('first-play-description').textContent=message;
      }
    }
  }
  private async startCamera(forPiano=false):Promise<void> {
    if(!navigator.mediaDevices?.getUserMedia){this.publishCamera('error','unsupported');this.status('当前环境没有摄像头 API，可用鼠标／触屏演奏。',true);return;}
    const sourceAtStart=$('stage-wrap').dataset.backgroundSource;
    this.stopCamera(false,true);
    this.pianoOwnedCamera=forPiano;
    const revision=this.cameraSession.invalidate();
    this.cameraPermission='请求中';
    let phase:StartPhase='permission';
    this.publishCamera('starting');
    try{
      const mobile=matchMedia('(max-width: 960px), (pointer: coarse)').matches;
      const cameraTrial=this.realtime&&!forPiano?new URLSearchParams(location.search).get('camera-fps'):null;
      const requested= cameraTrial==='60'?60:30;
      const rate=cameraTrial==='30'||cameraTrial==='60'?{ideal:requested,max:requested}:{ideal:requested};
      const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:this.frontCamera?'user':'environment',width:{ideal:mobile?640:960},height:{ideal:mobile?480:540},frameRate:rate}});
      if(!this.cameraSession.accept(revision,stream))return;
      this.cameraPermission='已授权';
      phase='video';this.cameraPanel?.state('starting',phase);
      this.stream=stream;this.video.srcObject=stream;
      for(const track of stream.getVideoTracks())track.addEventListener('ended',()=>{if(this.cameraSession.current(revision)){this.stopCamera(false);this.publishCamera('error','ended');}},{once:true});
      await this.video.play();
      if(!this.cameraSession.current(revision))return;
      phase='model';this.cameraPanel?.state('starting',phase);
      await this.tracker.init();
      if(!this.cameraSession.current(revision))return;
      this.cameraEnabled=true;this.realtime?.watch(this.video,this.stream?.getVideoTracks()[0]??null,requested);const currentSource=$('stage-wrap').dataset.backgroundSource;this.setCameraBackground(currentSource==='camera'||(currentSource===sourceAtStart&&currentSource!=='vj'&&!this.smokeMode));
      this.publishCamera('live');
      this.status('摄像头已连接，手势识别在浏览器本地运行。');
    }catch(err){
      if(!this.cameraSession.current(revision))return;
      this.stopCamera(false,true);
      const reason=cameraIssue(err,phase);
      this.cameraPermission=reason==='denied'?'已拒绝':'启动失败';
      this.publishCamera('error',reason);
      this.status(cameraIssues[reason].join('。'),true);
    }
  }
  private stopCamera(notify=true,preserveBackground=false):void{
    this.cameraSession.invalidate();this.realtime?.stop();this.pianoOwnedCamera=false;
    if(this.cameraPermission==='请求中')this.cameraPermission='未请求';
    this.cameraPanel?.clearPreview();
    this.rhythm.hands([],performance.now());this.drawMusic?.hands([],performance.now());this.vj?.silencePianoGesture();this.vj?.handleHands([],performance.now());
    this.stream?.getTracks().forEach(t=>t.stop());this.stream=null;this.video.srcObject=null;
    this.setTool('play');this.tracker.resetFrames();this.cameraEnabled=false;this.hands=[];this.pinches.clear();this.creator.reset();this.cameraEditor.reset();this.anchors=[];this.editHighlights=[];this.collider.reset();this.smoothing.reset();this.pinchDown.clear();
    this.video.classList.remove('show');this.cameraVisible=false;if(!preserveBackground)$('stage-wrap').dispatchEvent(new Event('stage-camera-visibility'));
    if(!preserveBackground)this.publishCamera('off');
    $('camera-toggle').textContent='摄像头画面：隐藏';
    if(notify)this.status('摄像头已关闭，鼠标／触屏演奏仍可使用。');
  }
  private strike(string:LightString,velocity:number,p:Vec2,release?:ElasticRelease,direction=1,hitPosition?:number,hand?:'left'|'right',cameraRelease=false,sweepStart?:number,sweepId?:number,decisionMs=performance.now(),visualBatch?:(()=>void)[]):void{
    const at=performance.now(),position=release?.position??hitPosition??closestCurve(string,p).t;
    p=curvePoint(string,position);
    this.strikeCount++;
    this.model.strike(string.id,at,velocity,position,!release,direction);
    try{
    if(this.audioReady&&this.audio.audioState==='running'){
      const patch=this.stringPatches.get(string.id)??(hand?this.handPatches[hand]:undefined);
      const cameraHit=!!hand||cameraRelease;
      const rootVelocity=cameraHit&&!this.ballMode?performanceVelocity({input:velocity,curve:selected('harp-response').value as PerformanceCurve,floor:$<HTMLInputElement>('harp-floor').valueAsNumber/100,stringVolume:string.volume}):Math.min(1,velocity*string.volume),duration=release?.durationMs??180*string.sustain;
      if(rootVelocity<=0){this.realtime?.rejectVisual(sweepId,string.id,string.midi,'muted');return;}
      const tuning=tensionPitch(this.model.tension);
      const bend=release?.pitchBend??strainPitchBend(string);
      const profile={performanceSource:this.ballMode?undefined:cameraHit?'gesture' as const:'pointer' as const,brightness:release?.brightness??Math.min(.95,.22+.28*this.model.tension+.35*velocity),decay:Math.min(.9985,.990+.006*Math.min(1,string.sustain/2)+.002*this.model.tension),pitchBend:bend,position,damping:this.model.damping,sustain:string.sustain,instrument:this.instrument,stringId:string.id,visualPosition:{x:p.x,y:p.y,source:this.ballMode?'ball' as const:'harp' as const}};
      const snap=cameraHit&&!this.ballMode&&$<HTMLInputElement>('harp-quantize').checked?this.rhythm.gestureGridTarget(Tone.immediate()):null;
      if(snap){
        const kind=selected('chord-type').value as ChordKind;
        const notes=selected('play-mode').value==='chord'?chordNotes(string.midi,kind):[string.midi];
        for(const note of notes){const diagnosticNoteId=this.realtime?.note(sweepId,string.id,note,decisionMs,Tone.immediate());this.audio.pluckAt(note+tuning,rootVelocity,duration,snap.at,diagnosticNoteId===undefined?profile:{...profile,diagnosticNoteId},undefined,patch,undefined,'melody',undefined,snap.map.secondsAtBeat(snap.beat),{map:snap.map,beat:snap.beat});}
      }else{
        // Unquantized harp notes must not borrow transport's lookahead.
        // Retain the old scheduling policy for physics-driven ball events.
        const starts=sweepStart??(profile.performanceSource||this.audio.currentEngine==='physical'?Tone.immediate()+.008:Tone.now());
        const kind=selected('chord-type').value as ChordKind;
        const notes=selected('play-mode').value==='chord'?chordNotes(string.midi,kind):[string.midi];
        for(const note of notes){const diagnosticNoteId=this.realtime?.note(sweepId,string.id,note,decisionMs,Tone.immediate());this.audio.pluckAt(note+tuning,rootVelocity,duration,starts,diagnosticNoteId===undefined?profile:{...profile,diagnosticNoteId},undefined,patch);}
      }
    }
    else {this.realtime?.rejectVisual(sweepId,string.id,string.midi,'audio-not-running');if(this.audioReady)$('resume-audio').hidden=false;this.status('光弦已触发；请点击开始演奏或恢复声音。');}
    }finally{
      if(visualBatch)visualBatch.push(()=>this.stage.emitPluck(string,p,velocity,position,at));
      else this.stage.emitPluck(string,p,velocity,position,at);
    }
  }
  private commitDraft(a:Vec2,b:Vec2,source:string,now=performance.now()):void {
    // Shared command boundary for all gesture and pointer creation paths.
    if(this.mode!=='harp'||(source!=='手势'&&this.tool!=='create'))return;
    if (distance(a,b) < .06) {
      this.status(source+'未固定：琴弦太短，请至少拉开画面宽度约 10%。',true);
      return;
    }
    if (this.model.strings.length >= this.model.maximum) {
      this.status(source+'未固定：已达到最多 24 条琴弦。',true);
      return;
    }
    const midi=geometryMidi(a,b,this.rootMidi,SCALES[this.scale].intervals);
    const before=this.model.strings.length;
    this.editor.perform(()=>{this.model.add(a,b,midi,now);});
    const string=this.model.strings.length>before?this.model.strings.at(-1):null;
    if(string){this.updateArpNotes();if(source!=='手势'&&!this.continuousCreate)this.setTool('play');}
    this.status(string?source+'已固定光弦 #'+string.id+'，当前共 '+this.model.strings.length+' 条':source+'固定失败，请重试。',!string);
  }
  private syncEmitterUI(){const e=this.balls.current;selected('ball-select').innerHTML=this.balls.emitters.map(v=>option(String(v.id),'发球点 '+v.id,v.id===e.id)).join('');selected('ball-mode').value=e.mode;$('ball-auto').textContent='自动发球：'+(this.balls.auto?'开':'关');for(const key of ['angle','speed','frequency','size','hue'] as const)$<HTMLInputElement>('ball-'+key).value=String(e[key]*(key==='speed'||key==='frequency'?100:key==='size'?1000:1));$<HTMLInputElement>('ball-friction').value=String(this.balls.friction*100);}
  private bindHarpMix(){
    const storage='alan-harp-player-mix-v145';
    const knobs=['harp-play-volume','harp-backing-level','harp-floor','harp-rhythm-level'] as const;
    const curve=selected('harp-response'),balance=$<HTMLInputElement>('harp-balance'),quantize=$<HTMLInputElement>('harp-quantize');
    try{const saved=JSON.parse(localStorage.getItem(storage)??'{}');for(const id of knobs){const el=$<HTMLInputElement>(id);if(Number.isFinite(saved[id])&&saved[id]>=0&&saved[id]<=Number(el.max))el.value=String(saved[id]);}if(['soft','standard','strong'].includes(saved.curve))curve.value=saved.curve;if(typeof saved.balance==='boolean')balance.checked=saved.balance;if(typeof saved.quantize==='boolean')quantize.checked=saved.quantize;}catch{}
    const update=(save=true)=>{
      const state=Object.fromEntries(knobs.map(id=>[id,$<HTMLInputElement>(id).valueAsNumber]));
      this.audio.setPerformanceVolume(state['harp-play-volume']/100);
      this.audio.setBackingVolume(state['harp-backing-level']/100);
      this.audio.setPerformanceBalance(balance.checked);this.rhythm.setHarpBackingGain(state['harp-rhythm-level']/100);
      if(save)try{localStorage.setItem(storage,JSON.stringify({...state,curve:curve.value,balance:balance.checked,quantize:quantize.checked}));}catch{}
    };
    for(const id of knobs){$(id).addEventListener('input',()=>update());$(id).addEventListener('change',()=>update());}
    curve.addEventListener('change',()=>update());balance.addEventListener('change',()=>update());quantize.addEventListener('change',()=>update());update(false);
  }
  private bindHarpDisplay(){
    const ids=['harp-width','harp-opacity','harp-glow','harp-trigger','harp-contact'] as const;
    const preset=selected('harp-width-preset');
    const setting='alan-harp-player-display-v145';
    try{const saved=JSON.parse(localStorage.getItem(setting)??'{}');for(const id of ids){const input=$<HTMLInputElement>(id);if(Number.isFinite(saved[id])&&saved[id]>=Number(input.min)&&saved[id]<=Number(input.max))input.value=String(saved[id]);}}catch{}
    const apply=(save=true)=>{
      const values=Object.fromEntries(ids.map(id=>[id,Number($<HTMLInputElement>(id).value)]));
      const width=clampWidth(values['harp-width']/100);
      preset.value=Object.entries(stringWidths).find(([,p])=>p===width)?.[0]??'custom';
      this.stage.setStringLook({stringWidth:width,stringOpacity:values['harp-opacity']/100,stringGlow:values['harp-glow']/100});
      this.handCollider.configureTrigger(2-values['harp-trigger']/100,values['harp-contact']/100);
      if(save)try{localStorage.setItem(setting,JSON.stringify(values));}catch{}
    };
    for(const id of ids){$(id).addEventListener('input',()=>apply());$(id).addEventListener('change',()=>apply());}
    preset.addEventListener('change',()=>{
      const key=preset.value as keyof typeof stringWidths;
      if(Object.hasOwn(stringWidths,key)){$<HTMLInputElement>('harp-width').value=String(stringWidths[key]*100);apply();}
      else $('harp-width').focus();
    });
    $('harp-display-reset').addEventListener('click',()=>{[250,92,100,100,100].forEach((v,i)=>{$<HTMLInputElement>(ids[i]).value=String(v);});apply();});
    apply(false);
  }
  private deleteHarpString(group=false){
    const s=this.selected;if(!s)return;
    const ids=(group?[...this.harpGroup]:[s.id]).filter(id=>{const item=this.editor.find(id);return item&&!item.locked;});
    if(!ids.length)return;
    this.editor.perform(()=>{for(const id of ids)this.model.remove(id);});
    for(const id of ids)this.audio.dampString(id);this.selectString(null);this.updateArpNotes();this.status('已删除 '+ids.length+' 根琴弦，可撤销。');
  }
  private openHarpContext(owner:HTMLElement,x:number,y:number,string:LightString|null){
    if(string)this.selectString(string.id);
    const focus=(id:string)=>()=>{$(id).scrollIntoView({block:'nearest'});$(id).focus({preventScroll:true});};
    const items:ContextItem[]=string?[
      {label:'试听这根琴弦',run:()=>{void this.auditionHarpString(string.id);}},
      {label:'调整音高',run:focus('string-midi')},{label:'调整单弦音量',run:focus('string-volume')},{label:'调整单弦粗细',run:focus('string-width-override')},
      {label:'更换演奏音色（全局）',run:focus('instrument')},
      {label:'复制琴弦',run:()=>{let copy:LightString|null=null;this.editor.perform(()=>{copy=this.editor.duplicate(string.id);});if(copy)this.selectString((copy as LightString).id);else this.status('琴弦无法复制。',true);this.updateArpNotes();}},
      {label:string.locked?'解锁琴弦':'锁定琴弦',run:()=>{$('string-lock').click();}},
      {label:'删除琴弦',disabled:string.locked,run:()=>this.deleteHarpString()}
    ]:[{label:'手动拉弦',run:()=>this.setTool('create')},{label:'琴弦外观',run:()=>{const el=$<HTMLDetailsElement>('harp-display-panel');el.open=true;focus('harp-width-preset')();}},{label:'撤销上一步',disabled:!this.editor.canUndo,run:()=>{$('undo-strings').click();}}];
    showPlayerMenu(owner,x,y,items);
  }
  private async auditionHarpString(id:number){
    if(!this.audioReady)await this.activate();else if(this.audio.audioState!=='running')await this.resumeAudio();
    const s=this.editor.find(id);if(s&&this.mode==='harp'&&this.audioReady)this.strike(s,.62,curvePoint(s,.5));
  }
  private bindPointer():void{
    const el=$('stage-wrap');
    let tap: {id:number;pointer:number;point:Vec2}|null=null;
    el.style.touchAction='none';
    el.addEventListener('contextmenu',e=>{if(this.mode!=='harp'||this.ballMode||!(e.target instanceof HTMLElement)||e.target.closest('input,select,textarea,button,[contenteditable]'))return;e.preventDefault();this.openHarpContext(el,e.clientX,e.clientY,this.model.nearest(asPoint(e,el),.045));});
    el.addEventListener('keydown',e=>{if(this.mode!=='harp'||this.ballMode||e.target!==el||!(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')))return;e.preventDefault();const r=el.getBoundingClientRect();this.openHarpContext(el,r.left+r.width/2,r.top+r.height/2,this.selected??null);});
    el.addEventListener('dblclick',e=>{if(this.mode!=='harp'||this.ballMode)return;const string=this.model.nearest(asPoint(e,el),.04);if(string){this.selectString(string.id);$('string-midi').focus();}});
    el.addEventListener('pointerleave',()=>this.stage.setHovered(null));
    el.addEventListener('pointerdown',(e:PointerEvent)=>{
      if(this.mode!=='harp'||this.pointerDraft||e.button!==0||(e.pointerType==='mouse'&&e.ctrlKey))return;
      const p=asPoint(e,el);
      if(e.shiftKey&&!this.ballMode){const s=this.model.nearest(p,.04);if(s){this.selectString(s.id,true);el.focus({preventScroll:true});}return;}
      if(this.ballMode&&this.tool==='play'){const hit=this.balls.findEmitter(p);const r=el.getBoundingClientRect(),a=this.balls.current.angle*Math.PI/180,tip={x:this.balls.emitter.x+Math.cos(a)*35/r.width,y:this.balls.emitter.y+Math.sin(a)*35/r.height};this.ballAim=Math.hypot((p.x-tip.x)*r.width,(p.y-tip.y)*r.height)<14&&Math.hypot((p.x-this.balls.emitter.x)*r.width,(p.y-this.balls.emitter.y)*r.height)>20;if(hit||this.ballAim){if(hit&&!this.ballAim)this.balls.selected=hit.id;this.syncEmitterUI();this.ballDrag=e.pointerId;this.ballPointerStart={...p};this.ballPointerMoved=false;el.setPointerCapture(e.pointerId);return;}}
      if(this.smokeMode)(window as unknown as {__airHarpPointerEvents?:string[]}).__airHarpPointerEvents?.push('down '+this.tool+' '+e.pointerId+' '+p.x.toFixed(2)+','+p.y.toFixed(2));
      if(this.tool==='erase'){
        const candidate=this.model.nearest(p);
        if(candidate&&!candidate.locked){
          this.editor.perform(()=>this.model.remove(candidate.id));
          if(this.selectedString===candidate.id)this.selectString(null);
          this.updateArpNotes();
        }
        return;
      }
      if(this.tool==='move'){
        const candidate=this.model.nearest(p);
        if(!candidate){this.status('未选中光弦，请靠近琴弦或端点');return;}
        this.selectString(candidate.id);
        if(candidate.locked){this.status('此琴弦已锁定，请先解除锁定',true);return;}
        const dA=distance(p,candidate.a),dB=distance(p,candidate.b);
        const endpoint:Endpoint=Math.min(dA,dB)<.065?(dA<dB?'a':'b'):'both';
        el.setPointerCapture(e.pointerId);
        this.editor.begin();
        this.pointerDraft={a:p,b:p,target:candidate.id,last:p,endpoint,pointerId:e.pointerId};
        return;
      }
      if(this.tool==='create'){
        el.setPointerCapture(e.pointerId);
        this.pointerDraft={a:p,b:p,target:null,last:p,pointerId:e.pointerId};
        this.draft={a:p,b:p};return;
      }
      const candidate=this.model.nearest(p,.035);
      if(candidate){this.selectString(candidate.id);if(!this.ballMode)tap={id:candidate.id,pointer:e.pointerId,point:p};el.focus({preventScroll:true});}
      el.setPointerCapture(e.pointerId);
      this.collider.sample('pointer-'+e.pointerId,p,performance.now(),this.model.strings);
    });
    el.addEventListener('pointermove',(e:PointerEvent)=>{
      if(this.mode!=='harp')return;
      const p=asPoint(e,el),now=performance.now();
      if(tap?.pointer===e.pointerId&&distance(tap.point,p)>.013)tap=null;
      if(e.pointerType==='mouse'&&!this.ballMode)this.stage.setHovered(this.model.nearest(p,.026)?.id??null);
      if(this.ballDrag===e.pointerId){if(this.ballPointerStart&&distance(p,this.ballPointerStart)>.018)this.ballPointerMoved=true;if(this.ballAim){const r=el.getBoundingClientRect();this.balls.current.angle=(Math.atan2((p.y-this.balls.emitter.y)*r.height,(p.x-this.balls.emitter.x)*r.width)*180/Math.PI+360)%360;this.syncEmitterUI();}else if(this.ballPointerMoved)this.balls.moveEmitter(p);return;}
      if(this.pointerDraft && this.pointerDraft.pointerId===e.pointerId){
        if(this.tool==='move'&&this.pointerDraft.target!==null){
          this.editor.move(this.pointerDraft.target,
            {x:p.x-this.pointerDraft.last.x,y:p.y-this.pointerDraft.last.y},
            this.pointerDraft.endpoint??'both');
        }else if(this.tool==='create'){this.pointerDraft.b=p;this.draft={a:this.pointerDraft.a,b:p};}
        this.pointerDraft.last=p;return;
      }
      if(this.tool!=='play'||(e.buttons===0&&e.pointerType==='mouse'))return;
      for(const hit of this.collider.sample('pointer-'+e.pointerId,p,now,this.model.strings)){
        const string=this.model.strings.find(v=>v.id===hit.id);
        if(string)this.strike(string,hit.velocity,hit.point,hit.release,hit.direction,hit.position);
      }
    });
    const end=(e:PointerEvent,cancel:boolean)=>{
      if(tap?.pointer===e.pointerId){const press=tap;tap=null;if(!cancel&&this.mode==='harp'&&this.tool==='play'&&distance(press.point,asPoint(e,el))<=.013)void this.auditionHarpString(press.id);}
      if(this.ballDrag===e.pointerId){if(!cancel&&!this.ballAim&&!this.ballPointerMoved&&this.ballPointerStart&&distance(asPoint(e,el),this.ballPointerStart)<.018){if(!this.audioReady)void this.activate();this.balls.spawn();}this.ballDrag=null;this.ballPointerStart=null;this.ballAim=false;}
      if(this.smokeMode)(window as unknown as {__airHarpPointerEvents?:string[]}).__airHarpPointerEvents?.push('up '+this.tool+' '+e.pointerId+' cancel='+cancel);
      if(this.pointerDraft?.pointerId===e.pointerId){
        if(this.tool==='create'&&!cancel)this.commitDraft(this.pointerDraft.a,asPoint(e,el),'鼠标／触屏');
        if(this.tool==='move'){cancel?this.editor.cancel():this.editor.end();this.updateArpNotes();this.updateSelected();}
        this.pointerDraft=null;this.draft=null;
      }
      this.collider.lost('pointer-'+e.pointerId);
      if(el.hasPointerCapture(e.pointerId))el.releasePointerCapture(e.pointerId);
    };
    el.addEventListener('pointerup',e=>end(e,false));
    el.addEventListener('pointercancel',e=>end(e,true));
  }
  private processHarpHands(hands:TrackedHand[],now:number,rect=$('stage-wrap').getBoundingClientRect(),cameraFrame?:number):void{
    const trace=this.realtime,sweepId=cameraFrame??trace?.frame('replay',now,null,hands.map(h=>h.hand));
    const threshold=Number($<HTMLInputElement>('pinch-sensitivity').value)/100;
    const stable=Number($<HTMLInputElement>('pinch-stable').value);
    const swap=$<HTMLInputElement>('swap-hands').checked;
    const unique=new Map<string,TrackedHand>();
    for(const h of hands){if(h.landmarks.length<21)continue;const id=swap?(h.hand==='left'?'right':'left'):h.hand;const old=unique.get(id);if(!old||h.score>old.score)unique.set(id,{...h,hand:id});}
    const inputs:GestureInput[]=[...unique.values()].map(h=>{
      const lm=h.landmarks;
      const raw=mapCameraPoint(lm[8],this.video,rect,this.mirror);
      const point=this.smoothing.sample('hand-'+h.hand,raw,now);
      const ratio=pinchRatio(lm,this.video.videoWidth||rect.width,this.video.videoHeight||rect.height);
      const previous=this.pinchDown.get(h.hand)??false;
      const pinched=previous?ratio<threshold+.11:ratio<threshold;
      this.pinchDown.set(h.hand,pinched);
      const thumb=mapCameraPoint(lm[4],this.video,rect,this.mirror);
      const pinchPoint={x:(raw.x+thumb.x)/2,y:(raw.y+thumb.y)/2};
      if(pinched&&!previous)this.smoothing.lost('grip-'+h.hand);
      const grip=this.smoothing.sample('grip-'+h.hand,pinchPoint,now);
      return {id:h.hand,point:pinched?grip:point,raw,pinched};
    });
    let editInputs=inputs;
    if(this.ballMode){
      for(const h of inputs)if(!h.pinched)this.ballHandBlocked.delete(h.id);
      const grip=this.ballHand;
      if(grip){const h=inputs.find(v=>v.id===grip.id);if(!h){if(now-grip.at>220){this.ballHand=null;this.ballHandBlocked.add(grip.id);}}else if(!h.pinched){if(!grip.moved&&now-grip.at>=70&&now-grip.at<700){if(!this.audioReady)void this.activate();this.balls.spawn();}this.ballHand=null;}else{if(distance(h.point,grip.start)>.025)grip.moved=true;if(grip.moved&&now-grip.at>=70)this.balls.moveEmitter(h.point);grip.last=h.point;}}
      if(!this.ballHand&&!this.ballDrag){const h=inputs.find(v=>v.pinched&&!this.ballHandBlocked.has(v.id)&&!!this.balls.findEmitter(v.point));if(h){this.balls.selected=this.balls.findEmitter(h.point)!.id;this.syncEmitterUI();this.ballHand={id:h.id,start:{...h.point},last:{...h.point},at:now,moved:false};this.ballHandBlocked.add(h.id);}}
      editInputs=inputs.filter(h=>h.id!==this.ballHand?.id&&!this.ballHandBlocked.has(h.id));
    }
    const editing=this.pointerDraft?null:this.cameraEditor.update(editInputs,now);
    this.editHighlights=editing?.highlights??[];
    if(editing?.active||this.pointerDraft)this.creator.reset();
    const state=this.creator.update(editing?.active||this.pointerDraft||this.ballHand?[]:editInputs,now,stable);
    this.creationPhase=editing?.phase||state.phase;this.handDrafts=state.drafts;this.anchors=state.anchors;
    if(editing?.committed){this.updateArpNotes();this.updateSelected();}
    for(const release of editing?.releases??[]){const s=this.model.strings.find(s=>s.id===release.id);if(s)this.strike(s,release.velocity,release.point,release,1,undefined,undefined,true);}
    if(state.cancelled)this.status('追踪丢失：未完成琴弦已取消');
    for(const draft of state.commits)this.commitDraft(draft.a,draft.b,'手势',now);
    const sweep:{id:'left'|'right';string:LightString;hit:import('./harp/geometry').Strike;decisionMs:number}[]=[];
    for(const id of ['left','right'] as const){
      const hand=inputs.find(h=>h.id===id);
      if(!hand){trace?.lostFinger(id);this.handCollider.lost(id);this.smoothing.lost('hand-'+id);this.smoothing.lost('grip-'+id);this.pinchDown.delete(id);continue;}
      const strings=editing?.movingIds.length?this.model.strings.filter(s=>!editing.movingIds.includes(s.id)):this.model.strings;
      const blocked=Boolean(this.ballHand?.id===id||this.ballHandBlocked.has(id)||state.blocked.includes(id)||editing?.blocked.includes(id)||hand.pinched);
      const reference=trace?this.handCollider.observedIntersections(id,hand.raw,now,strings):[];
      if(blocked){this.handCollider.lost(id);if(sweepId!==undefined)trace?.finger(sweepId,id,hand.raw,hand.point,now,reference,[],true,0);continue;}
      const started=trace?performance.now():0;
      const hits=this.handCollider.sample(id,hand.raw,now,strings);
      const decisionMs=performance.now();
      if(sweepId!==undefined)trace?.finger(sweepId,id,hand.raw,hand.point,now,reference,hits.map(h=>h.id),false,decisionMs-started);
      for(const hit of hits){
        const string=this.model.strings.find(s=>s.id===hit.id);
        if(string)sweep.push({id,string,hit,decisionMs});
      }
    }
    sweep.sort((a,b)=>(a.hit.observedAt??now)-(b.hit.observedAt??now));
    if(sweep.length){
      const first=Tone.immediate()+.008,visualBatch:(()=>void)[]=[];
      for(const hand of ['left','right'] as const){
        const batch=sweep.filter(x=>x.id===hand);
        const offsets=sweepOffsetsMs(batch.map(x=>x.hit.observedAt??now));
        for(const [i,{id,string,hit,decisionMs}] of batch.entries()){
          this.strike(string,hit.velocity,hit.point,hit.release,hit.direction,hit.position,id,false,this.ballMode?undefined:first+offsets[i]/1000,sweepId,decisionMs,visualBatch);
        }
      }
      for(const draw of visualBatch)draw();
    }
  }
  // Test-only landmark replay: passes through the same mapping, pinch and collision path.
  private replayHand(x:number,y:number,pinched:boolean,id:'left'|'right'='right'):TrackedHand{
    const rect=$('stage-wrap').getBoundingClientRect(),vw=this.video.videoWidth||rect.width,vh=this.video.videoHeight||rect.height;
    const scale=Math.max(rect.width/vw,rect.height/vh),rw=vw*scale,rh=vh*scale;
    const rx=((this.mirror?1-x:x)*rect.width-(rect.width-rw)/2)/rw,ry=(y*rect.height-(rect.height-rh)/2)/rh;
    const point=(x:number,y:number)=>({x,y,z:0,visibility:1});
    const landmarks=Array.from({length:21},()=>point(rx,ry));
    landmarks[0]=point(rx,ry+.15);landmarks[9]=point(rx,ry+.07);
    landmarks[5]=point(rx-.035,ry+.065);landmarks[17]=point(rx+.035,ry+.065);
    landmarks[4]=point(rx+(pinched?.002:.09),ry);
    return {hand:id,score:1,landmarks};
  }
  private processHands(now:number):void{
    const targetInterval = harpInferenceInterval(this.mobile,this.inferenceMs,this.mode==='harp'&&this.performanceMode==='fast');
    if(document.hidden||this.smokeMode||!this.cameraEnabled||this.video.readyState<2||now-this.lastDetect<targetInterval)return;
    if(!this.tracker.takeFrame(this.video))return;
    this.lastDetect=now;
    const start=performance.now();let cameraFrame:number|undefined;
    try{
      this.hands=this.tracker.detect(this.video,now).hands;
      this.inferenceMs=performance.now()-start;
      if(this.realtime)cameraFrame=this.realtime.frame('camera',now,this.inferenceMs,this.hands.map(h=>h.hand));
      this.cameraPanel?.sample(this.hands,this.video,this.mirror,this.cameraVisible,now);
      this.workbench?.setTrackedHands(this.hands.length);
    }catch(err){this.hands=[];this.cameraPanel?.sample([],this.video,this.mirror,false,now);this.workbench?.setTrackedHands(0);this.vj?.silencePianoGesture();this.vj?.handleHands([],now);this.drawMusic.hands([],now);this.soundDesign.lost();this.setTool('play');this.smoothing.reset();this.status('手部跟踪暂时不可用：'+String(err),true);return;}
    if(this.vj&&(this.vj.gestureEnabled||this.vj.pianoGestureEnabled)){
      const points=this.hands.filter(h=>h.landmarks.length>=21).map(h=>{const lm=h.landmarks,point=(i:number)=>({x:this.mirror?1-lm[i].x:lm[i].x,y:lm[i].y});return{id:h.hand,index:point(8),thumb:point(4),middle:point(12),palm:point(9),pinch:pinchRatio(lm,this.video.videoWidth||1,this.video.videoHeight||1),menuRatio:toneGestureRatio(lm,this.video.videoWidth||1,this.video.videoHeight||1),landmarks:lm.map(p=>({x:this.mirror?1-p.x:p.x,y:p.y,z:p.z})),score:h.score};});
      this.vj.handleHands(points,now,this.video,this.mirror);this.soundDesign.lost();this.audio.noteOff();this.drawMusic.hands([],now);this.rhythm.hands([],now);this.creator.reset();this.cameraEditor.reset();this.handCollider.reset();return;
    }
    const captureRect=$('stage-wrap').getBoundingClientRect();
    const capturePoints=this.hands.filter(h=>h.landmarks.length>=21).map(h=>{const lm=h.landmarks,a=mapCameraPoint(lm[8],this.video,captureRect,this.mirror),b=mapCameraPoint(lm[4],this.video,captureRect,this.mirror);return {id:h.hand,x:(a.x+b.x)/2,y:(a.y+b.y)/2,ratio:pinchRatio(lm,this.video.videoWidth||captureRect.width,this.video.videoHeight||captureRect.height),indexX:a.x,indexY:a.y,toneRatio:toneGestureRatio(lm,this.video.videoWidth||captureRect.width,this.video.videoHeight||captureRect.height)};});
    if(this.mode==='draw'){this.drawMusic.hands(capturePoints,now);return;}
    const reserved=this.soundDesign.captureHands(capturePoints,now);
    const performanceHands=this.hands.filter(h=>!reserved.has(h.hand));
    if(this.mode==='rhythm'){
      const rect=$('stage-wrap').getBoundingClientRect();const threshold=Number($<HTMLInputElement>('pinch-sensitivity').value)/100;const seen=new Set<string>();
      const inputs=performanceHands.filter(h=>h.landmarks.length>=21).map(h=>{const id=h.hand;seen.add(id);const lm=h.landmarks,ratio=pinchRatio(lm,this.video.videoWidth||rect.width,this.video.videoHeight||rect.height),pinched=ratio<(this.pinchDown.get(id)?threshold+.11:threshold);this.pinchDown.set(id,pinched);const a=mapCameraPoint(lm[8],this.video,rect,this.mirror),b=mapCameraPoint(lm[4],this.video,rect,this.mirror);return {id,pinched,point:this.smoothing.sample('rhythm-'+id,pinched?{x:(a.x+b.x)/2,y:(a.y+b.y)/2}:a,now)};});for(const id of ['left','right'])if(!seen.has(id)){this.pinchDown.delete(id);this.smoothing.lost('rhythm-'+id);}this.rhythm.hands(inputs,now);return;
    }
    if(this.mode==='synth'){
      const ctrl=this.mapper.update(performanceHands,now,{scale:this.scale,rootMidi:this.rootMidi});
      if(ctrl.note.justTriggered){const hand=capturePoints.find(h=>h.id==='right')??capturePoints[0];this.audio.noteOn(ctrl.note.midi,ctrl.note.velocity,this.handPatches.right,hand?{x:hand.x,y:hand.y,source:'synth'}:undefined);}
      else if(ctrl.note.active)this.audio.glideTo(ctrl.note.midi);
      if(ctrl.note.justReleased)this.audio.noteOff();
      this.audio.setFilter(ctrl.timbre.cutoffHz,ctrl.timbre.resonanceQ);
      this.audio.setPan(ctrl.note.pan);
      this.audio.setMuted(ctrl.timbre.muted);
      return;
    }
    const rect=$('stage-wrap').getBoundingClientRect();
    if(this.tool==='play'||this.tool==='create'){
      this.processHarpHands(performanceHands,now,rect,cameraFrame);
      return;
    }
    const alive=new Set<string>();
    for(const hand of performanceHands){
      const id=hand.hand,lm=hand.landmarks;
      const index=this.smoothing.sample('hand-'+id,mapCameraPoint(lm[8],this.video,rect,this.mirror),now);
      const thumb=mapCameraPoint(lm[4],this.video,rect,this.mirror);
      const wrist=mapCameraPoint(lm[0],this.video,rect,this.mirror);
      const mcp=mapCameraPoint(lm[9],this.video,rect,this.mirror);
      const ratio=distance(index,thumb)/Math.max(distance(wrist,mcp),.0001);
      const prev=this.pinches.get(id),pinched=prev?.down?ratio<.52:ratio<.35;
      alive.add(id);
      if(pinched){
        if(!prev?.down){
          this.collider.lost('hand-'+id);
          const candidate=this.tool==='move'?this.model.nearest(index):null;
          const target=candidate && !candidate.locked?candidate.id:null;
          if(target!==null){this.editor.begin();this.selectString(target);}
          this.pinches.set(id,{down:true,a:index,b:index,target,last:index});
        }else{
          prev.b=index;
          if(this.tool==='move'&&prev.target!==null){
            this.editor.move(prev.target,{x:index.x-prev.last.x,y:index.y-prev.last.y});
          }
          prev.last=index;
        }
      }else if(prev?.down){
        if(this.tool==='erase'){
          const candidate=this.model.nearest(index);
          if(candidate&&!candidate.locked){
            this.editor.perform(()=>this.model.remove(candidate.id));
            if(this.selectedString===candidate.id)this.selectString(null);
            this.updateArpNotes();
          }
        }else if(this.tool==='move')this.editor.end();
        this.pinches.delete(id);this.collider.lost('hand-'+id);
      }
    }
    for(const id of ['left','right'])if(!alive.has(id)){
      this.collider.lost('hand-'+id);this.smoothing.lost('hand-'+id);
      if(this.pinches.has(id)){this.editor.end();this.pinches.delete(id);}
    }
  }
  private async loadBacking():Promise<void>{
    const file=$<HTMLInputElement>('backing').files?.[0];if(!file)return;
    if(!this.audioReady)await this.activate();
    try{await this.audio.loadBackingTrack(file);($('backing-play') as HTMLButtonElement).disabled=false;this.status('已加载伴奏：'+file.name);}
    catch(err){this.status('伴奏加载失败：'+String(err),true);}
  }
  private toggleRecord():void{
    if(this.recording){if(this.recording.state!=='inactive')this.recording.stop();return;}
    if(!this.audioReady){this.status('请先开始演奏再录制。',true);return;}
    if(typeof MediaRecorder==='undefined'||!('captureStream' in this.recordCanvas)){this.status('当前浏览器不支持画面录制。',true);return;}
    try{
      const aspect=selected('record-aspect').value;
      this.recordCanvas.width=aspect==='9:16'?720:1280;
      this.recordCanvas.height=aspect==='9:16'?1280:aspect==='1:1'?1280:720;
      this.paintRecordingFrame();
      const visual=this.recordCanvas.captureStream(30);
      this.recordingStream=visual;
      const audio=this.audio.getRecordingDestinationStream();
      for(const track of audio.getAudioTracks())visual.addTrack(track.clone());
      if(!visual.getAudioTracks().length)throw new Error('未获得混音音轨');
      const types=['video/mp4;codecs=avc1,mp4a.40.2','video/webm;codecs=vp9,opus','video/webm'];
      const mimeType=types.find(t=>MediaRecorder.isTypeSupported(t));
      this.recording=new MediaRecorder(visual,mimeType?{mimeType}:undefined);
      this.recorded=[];
      this.recording.ondataavailable=(e)=>{if(e.data.size)this.recorded.push(e.data);};
      this.recording.onstop=()=>{
        const type=this.recording?.mimeType||this.recorded[0]?.type||'video/webm',ext=type.includes('mp4')?'mp4':'webm';
        const blob=new Blob(this.recorded,{type});
        this.releaseRecording();
        if(!blob.size){this.status('录制未生成有效视频，请重试。',true);return;}
        if(this.recordUrl)URL.revokeObjectURL(this.recordUrl);
        this.recordUrl=URL.createObjectURL(blob);
        const preview=$<HTMLVideoElement>('record-preview');preview.src=this.recordUrl;preview.hidden=false;
        const a=$<HTMLAnchorElement>('record-download');a.href=this.recordUrl;a.download='alan-airharp-'+Date.now()+'.'+ext;a.hidden=false;
        this.status('录制完成，请预览并下载视频。');
      };
      this.recording.onerror=()=>{this.releaseRecording();this.status('录制发生错误，请重试。',true);};
      this.recording.start(250);$('record-button').textContent='■ 结束录制';$('record-pause').hidden=false;$('record-pause').textContent='暂停录制';
      this.status('正在录制演奏画面和声音…');
    }catch(err){this.releaseRecording();this.status('录制启动失败：'+String(err),true);}
  }
  private releaseRecording(){
    this.recordingStream?.getTracks().forEach(t=>t.stop());this.recordingStream=null;this.recording=null;this.recorded=[];
    $('record-button').textContent='● 开始录制';$('record-pause').hidden=true;
  }
  private paintRecordingFrame(){
    const ctx=this.recordContext,w=this.recordCanvas.width,h=this.recordCanvas.height,host=$('stage-wrap'),rect=host.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    const scale=Math.min(w/rect.width,h/rect.height),dx=(w-rect.width*scale)/2,dy=(h-rect.height*scale)/2;
    ctx.save();ctx.fillStyle='#070c1c';ctx.fillRect(0,0,w,h);ctx.translate(dx,dy);ctx.scale(scale,scale);ctx.beginPath();ctx.rect(0,0,rect.width,rect.height);ctx.clip();
    if(host.classList.contains('paper-stage')&&host.dataset.backgroundSource!=='vj'){ctx.fillStyle='#f3f0e7';ctx.fillRect(0,0,rect.width,rect.height);}
    const layer=(el:HTMLCanvasElement|HTMLVideoElement|null,mirror=false)=>{if(!el)return;const style=getComputedStyle(el),r=el.getBoundingClientRect();if(style.display==='none'||style.visibility==='hidden'||!r.width||!r.height)return;if(el instanceof HTMLVideoElement&&el.readyState<2)return;ctx.save();try{ctx.globalAlpha=Number(style.opacity);ctx.filter=style.filter;const x=r.left-rect.left,y=r.top-rect.top;if(mirror){ctx.translate(2*x+r.width,0);ctx.scale(-1,1);}ctx.drawImage(el,x,y,r.width,r.height);}finally{ctx.restore();}};
    try{
      if(host.dataset.backgroundSource==='vj'){layer(host.querySelector<HTMLCanvasElement>('#vj-canvas'));layer(host.querySelector<HTMLCanvasElement>('.global-vj-spatial'));}
      else if(this.cameraVisible&&host.dataset.backgroundSource==='camera')layer(this.video,this.mirror);
      if(this.mode==='rhythm'){layer(host.querySelector<HTMLCanvasElement>('.rl-stage-canvas'));layer(host.querySelector<HTMLCanvasElement>('.rl-piano-canvas'));}
      else if(this.mode==='draw'){layer(host.querySelector<HTMLCanvasElement>('.dm-three'));layer(host.querySelector<HTMLCanvasElement>('.dm-canvas'));}
      else{layer(this.stage.drawingCanvas);layer(this.overlayCanvas);if($<HTMLInputElement>('record-hands').checked)layer(this.handsCanvas);}
    }finally{ctx.restore();}
  }
  private readonly loop = (now:number):void=>{
    requestAnimationFrame(this.loop);
    if(document.hidden){this.perfMonitor.reset();return;}this.perfMonitor.frame(now);const cpuStart=performance.now();try{
    const harpInput=this.mode==='harp';
    // Process newly available harp input before presentation work, even
    // when the mobile paint budget skips the current animation frame.
    if(harpInput)this.processHands(now);
    this.soundDesign.draw(now);
    if(this.mode==='rhythm'){this.soundDesign.setBpm(this.rhythm.bpm);this.soundDesign.tick(this.rhythm.playbackPhase,this.rhythm.isPlaying,now);}else this.soundDesign.tick(0,false,now);
    if(document.hidden)return;
    const targetFrameMs = this.smokeMode ? 68 : this.mode==='harp'&&this.performanceMode==='fast' ? (this.mobile?44:31) : this.mode==='harp'&&this.performanceMode==='quality' ? 0 : this.mobile ? 30 : 0;
    if(now-this.lastPaint<targetFrameMs)return;
    this.lastPaint=now;this.perfMonitor.frame(now,true);
    const dt=Math.min((now-this.lastFrame)/1000,.1);this.lastFrame=now;
    if(dt>0)this.fps+=(1/dt-this.fps)*.08;
    if(!harpInput)this.processHands(now);
    if(this.mode==='draw'){this.drawMusic.draw();if(this.recording?.state==='recording')this.paintRecordingFrame();$('fps').textContent=String(Math.round(this.fps));$('hands').textContent=String(this.hands.length);return;}
    if(this.mode==='rhythm'){this.rhythm.setTheme(this.stage.getConfig().theme);this.rhythm.draw();if(this.recording?.state==='recording')this.paintRecordingFrame();$('fps').textContent=String(Math.round(this.fps));$('hands').textContent=String(this.hands.length);return;}
    this.model.update(dt);
    if(this.ballMode)this.balls.step(dt,Math.max(.2,this.overlayCanvas.clientWidth/Math.max(1,this.overlayCanvas.clientHeight)),this.model.strings,(s,v,point,t,dir)=>this.strike(s,v,point,undefined,dir,t),this.rhythm.bpm,this.audio.modulationClock??0);
    for(const s of this.model.strings){
      if(!elasticIsHeld(s)){this.pullAudio.delete(s);continue;}
      const strain=elasticStretch(s),previous=this.pullAudio.get(s)??{strain:0,at:-Infinity};
      if(this.audioReady&&this.audio.audioState==='running'&&s.volume>0&&Math.abs(strain-previous.strain)>.003&&now-previous.at>45){
        const midi=s.midi+tensionPitch(this.model.tension),bend=strainPitchBend(s);
        const gliding=this.audio.bendString(s.id,midi+bend);
        if(!gliding&&strain>.025)this.audio.pluck(midi,Math.min(.16,.045+strain*.2)*s.volume,90,{brightness:.22,decay:.975,pitchBend:bend,position:.5,damping:this.model.damping,sustain:.35,instrument:this.instrument,stringId:s.id,holdPitch:true});
        this.pullAudio.set(s,{strain,at:now});
      }
    }
    const rhythmLabel=this.rhythm.isPlaying?'暂停节拍伴奏':'播放节拍伴奏';for(const id of ['harp-rhythm-toggle','harp-rhythm-quick'])if($(id).textContent!==rhythmLabel)$(id).textContent=rhythmLabel;
    if(this.audioReady&&now-this.lastMeter>=50){this.stage.setAudio(this.audio.getVisualLevels());const level=this.audio.getOutputLevels();$('peak').textContent=level.peak.toFixed(2);$<HTMLMeterElement>('harp-output-meter').value=Math.min(1,level.peak);$('harp-output-text').textContent=this.audio.audioState==='running'?Math.round(level.peak*100)+'%':'声音未启动';this.lastMeter=now;}
    const paper=this.stage.getConfig().theme==='paper'&&this.mode==='harp';
    $('stage-wrap').classList.toggle('paper-stage',paper);
    // Don't compete with the piano's renderer for an offscreen harp stage.
    // Keep audio, hand inference, physics and recording clocks running.
    if(this.harpStageVisible||(!this.workbench&&!this.vj?.pianoForeground)||this.recording?.state==='recording'){
      if(!paper)this.stage.update(dt,now);
      this.balls.draw(this.overlayCanvas,this.model.strings,paper,this.ballMode,this.cameraVisible,this.stage.getStringLook());
      drawHands(this.handsCanvas,this.video,this.hands,this.mirror);
    }
    
    if(now-this.lastDiagnosticsAt>300){
      $('fps').textContent=String(Math.round(this.fps));$('hands').textContent=String(this.hands.length);$('strings').textContent=String(this.model.strings.length);if(this.workbench){const stage=$('stage-wrap'),value=String(!this.model.strings.length);if(stage.dataset.emptyStrings!==value)stage.dataset.emptyStrings=value;}
      this.lastDiagnosticsAt=now;
      const levels=this.audio.getOutputLevels();
      const s=this.model.strings.find(v=>v.id===this.selectedString);$('physical-debug').textContent='RMS '+levels.rms.toFixed(3)+' · Peak '+levels.peak.toFixed(3)+(s?' · 张力 '+Math.round(this.model.tension*100)+'% · '+(440*Math.pow(2,(s.midi+tensionPitch(this.model.tension)-69)/12)).toFixed(1)+' Hz · 伸长 '+(elasticStretch(s)*100).toFixed(1)+'%':'');
      this.diagnostics.update({
        camera:this.cameraEnabled?'连接':'断开',
        permission:this.cameraPermission,model:this.tracker.ready?'就绪':'未加载',
        left:this.hands.some(h=>h.hand==='left'),right:this.hands.some(h=>h.hand==='right'),
        gesture:this.mode==='synth'?'SYNTH':this.tool==='move'?'EDIT':this.creationPhase,
        fps:Math.round(this.fps),inferenceMs:this.inferenceMs,
        audio:this.audioReady?this.audio.audioState:'未启动',engine:this.audio.currentEngine,
        peak:levels.peak,rms:levels.rms,lastError:this.lastError
      });
      if(this.audioReady&&!document.hidden&&this.audio.audioState!=='running')$('resume-audio').hidden=false;
    }
    const drafts=[...this.handDrafts,...(this.draft?[this.draft]:[])];
    const indicator=$('draft-caption');
    const labels:Record<string,string>={ANCHORPENDING:'左手捏合成功 · 锚点 A',ANCHORED:'锚点 A 已锁定 · 请捏合右手',RIGHTPENDING:'端点 B 已捕获',DRAWING:'正在拉伸光弦 · 松开固定',RELEASE:'正在确认松开',COMMITTED:'琴弦已固定',TRACKING_GRACE:'追踪短暂丢失 · 请保持手势',TRACKING_LOST:'追踪丢失 · 创建取消',ELASTIC_PULL:'弹性拉伸 · 两端固定',ELASTIC_RELEASE:'弹性回弹 · 能量释放',EDITING:'正在编辑琴弦 · 松开保存',EDIT_TRACKING_GRACE:'编辑追踪短暂丢失',EDIT_TRACKING_LOST:'编辑取消 · 已恢复原位置',EDIT_LOCKED:'此琴弦已锁定',EDIT_COMMITTED:'琴弦修改已保存'};
    const label=labels[this.creationPhase];indicator.hidden=!label&&!drafts.length;indicator.textContent=label||'正在拉伸光弦…张开手指后自动固定';
    const overlay=this.handsCanvas.getContext('2d');
    if(overlay){const w=this.handsCanvas.width,h=this.handsCanvas.height;overlay.save();overlay.shadowBlur=18;overlay.shadowColor='#ffe590';overlay.strokeStyle='#ffe590';overlay.fillStyle='#fff5c2';overlay.lineWidth=4;
      
      for(const p of [...this.anchors,...this.editHighlights.map(g=>g.point)]){overlay.beginPath();overlay.arc(p.x*w,p.y*h,8,0,Math.PI*2);overlay.fill();overlay.stroke();}
      overlay.restore();}
    for(const draft of drafts) {
      // Draw preview on the skeleton overlay without allocating a new Three.js object every frame.
      const ctx=this.handsCanvas.getContext('2d');
      if(ctx){ctx.beginPath();ctx.moveTo(draft.a.x*this.handsCanvas.width,draft.a.y*this.handsCanvas.height);
        ctx.lineTo(draft.b.x*this.handsCanvas.width,draft.b.y*this.handsCanvas.height);
        ctx.lineWidth=4;ctx.strokeStyle='#77f5ff';ctx.shadowBlur=22;ctx.shadowColor='#6dbfff';ctx.stroke();ctx.shadowBlur=0;}
    }
    if(this.recording?.state==='recording')this.paintRecordingFrame();
    }finally{this.perfMonitor.work(performance.now()-cpuStart);if(this.diagnostics.collecting&&now-this.lastPerfAt>500){this.lastPerfAt=now;const p=this.perfMonitor.snapshot(),gpu=this.vj?.performanceSnapshot(now),signals=this.audio.signalDiagnostics(),fmt=(x:number|undefined)=>x===undefined?'—':x.toFixed(2),memory=(performance as Performance&{memory?:{usedJSHeapSize:number}}).memory;this.diagnostics.updatePerformance(['Performance Pro · '+this.mode,'rAF '+fmt(p.raf?.fps)+' FPS / P95 '+fmt(p.raf?.p95)+' ms','工作台绘制 '+fmt(p.paint?.fps)+' FPS / P95 '+fmt(p.paint?.p95)+' ms','主线程回调 CPU P95 '+fmt(p.cpu?.p95)+' ms（含未绘制回调）','VJ GPU '+(gpu?.supported?gpu.ms===null?'等待有效样本':fmt(gpu.ms)+' ms':'未启用 / 不支持计时扩展'),'VJ 渲染 '+(gpu?.fps===undefined?'未启用':fmt(gpu.fps)+' FPS')+' · Draw calls '+(gpu?.calls??'—')+' · Triangles '+(gpu?.triangles??'—'),'JS Heap '+(memory?fmt(memory.usedJSHeapSize/1048576)+' MiB':'浏览器未提供'),'AudioWorklet 采集 '+(signals.length?signals.map(s=>'T'+(s.track+1)+': '+(s.error?'错误':s.samples?s.gaps+' 次数据间断 / '+s.rate+' Hz':'等待采样')).join(' · '):'未启用（不代表零间断）')].join('\n'),{time:Date.now(),mode:this.mode,rafFps:p.raf?.fps??null,paintFps:p.paint?.fps??null,paintP95:p.paint?.p95??null,cpuP95:p.cpu?.p95??null,gpuMs:gpu?.ms??null,vjFps:gpu?.fps??null,resolution:gpu?.resolution??null,heapBytes:memory?.usedJSHeapSize??null,signals});}}
  };
}
new AirHarpApp();
