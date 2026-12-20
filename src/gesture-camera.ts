import type {CameraState} from './camera-session.ts';
import type {TrackedHand} from './hand-tracking.ts';
import {handEdges, fingerTips} from './gesture-piano.ts';
import './gesture-camera.css';

export type StartPhase = 'permission' | 'video' | 'model';
export type CameraIssue = 'denied' | 'missing' | 'busy' | 'model' | 'ended' | 'unsupported' | 'unknown';

export const cameraIssues: Record<CameraIssue,[string,string]> = {
  denied: ['未获授权 · 可直接试弹','在浏览器的网站设置中允许摄像头后重试，或直接用鼠标、触屏演奏。'],
  missing: ['未找到摄像头','连接摄像头后重试，或直接用鼠标、触屏演奏。'],
  busy: ['摄像头暂时不可用','关闭占用摄像头的应用后重试，或直接试弹。'],
  model: ['手势模型未能载入','摄像头已关闭。请检查网络再重试，或直接试弹。'],
  ended: ['摄像头已断开','重新连接后再试，或直接用鼠标、触屏演奏。'],
  unsupported: ['摄像头不受支持','请用支持摄像头的浏览器打开安全网址，或直接试弹。'],
  unknown: ['摄像头启动失败','检查设备或浏览器的摄像头设置后重试，或直接试弹。'],
};
const starting: Record<StartPhase,[string,string]> = {
  permission:['等待摄像头授权','请在浏览器中允许访问摄像头。等待期间也可以直接试弹。'],
  video:['正在连接摄像头','已获授权，正在等待摄像头画面。'],
  model:['正在载入手势模型','首次使用需要下载模型。画面只在本机处理。'],
};
export function cameraIssue(err: unknown, phase: StartPhase): CameraIssue {
  if (phase === 'model') return 'model';
  const name = err instanceof Error || err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError') return 'missing';
  if (name === 'NotReadableError' || name === 'AbortError') return 'busy';
  return 'unknown';
}

const instructions: Record<string,string> = {
  synth:'拇指和食指捏合，上下移动改变音高。',
  ball:'在发球点轻捏发球，捏住拖动可调整位置。',
  draw:'捏合拇指和食指画线，松手结束。',
  rhythm:'捏合并拖动节拍点或音符。',
};
const cameraIcon = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="2" y="5" width="14" height="14" rx="3"/><path d="m16 10 6-3v10l-6-3"/></svg>';

// No second media stream, model, clock, or permission. This view observes the
// existing detector's samples and is never captured by the recording canvas.
export class GestureCamera {
  private shell:HTMLElement;
  private card = document.createElement('div');
  private notice = document.createElement('div');
  private preview = document.createElement('canvas');
  private hint = document.createElement('strong');
  private detail = document.createElement('p');
  private hands = document.createElement('div');
  private lastSample = -Infinity;
  private inView = true;
  private lastStatus = '';
  private refresh:()=>void;

  constructor(shell:HTMLElement, refresh:()=>void) {
    this.shell = shell;
    this.refresh = refresh;
    const source = document.getElementById('camera-button')!;
    const row = source.parentElement!;
    row.classList.add('camera-options');
    const file = document.getElementById('backing') as HTMLInputElement;
    const picker = document.createElement('span');
    picker.className='backing-picker';
    picker.textContent='选择本地音频';
    file.before(picker);
    picker.append(file);
    file.addEventListener('change',()=>{picker.firstChild!.textContent=file.files?.[0]?.name ?? '选择本地音频';});
    row.before(this.card);
    this.card.className = 'gesture-camera-card';
    const header = document.createElement('div');
    header.className = 'camera-heading';
    header.innerHTML = cameraIcon;
    header.append(this.hint,source);
    this.detail.id = 'camera-guidance';
    source.setAttribute('aria-describedby',this.detail.id);
    this.preview.width = 448;
    this.preview.height = 252;
    this.preview.className = 'gesture-preview';
    this.preview.setAttribute('aria-label','本机摄像头画面与手部关键点');
    this.preview.hidden = true;
    this.hands.className = 'gesture-readings';
    this.hands.innerHTML = '<span>左手 <b></b></span><span>右手 <b></b></span>';
    this.card.append(header,this.preview,this.hands,this.detail);
    this.notice.className = 'camera-stage-notice';
    this.notice.setAttribute('role','status');
    document.getElementById('stage-wrap')!.before(this.notice);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([e])=>{this.inView=e.isIntersecting;}).observe(this.card);
    }
  }

  state(state: CameraState, phase:StartPhase = 'permission', error: CameraIssue = 'unknown') {
    this.clearPreview();
    this.lastStatus = '';
    this.shell.dataset.cameraPhase = state === 'starting' ? phase : state;
    this.shell.dataset.cameraPoints = '0';
    this.hands.hidden = state !== 'live';
    if (state === 'live') { this.describe([]); return; }
    const [label,detail] = state === 'starting' ? starting[phase] : state === 'error' ? cameraIssues[error] :
      ['摄像头已关闭','画面只在本机识别，不申请麦克风。'];
    this.copy(label,detail,state === 'off' ? '无需摄像头即可演奏' : label);
  }

  private copy(label:string, detail:string, compact:string) {
    this.hint.textContent = label;
    this.detail.textContent = detail;
    this.shell.dataset.cameraHint = compact;
    const state = this.shell.dataset.cameraState;
    this.notice.hidden = state === 'off';
    this.notice.textContent = state === 'live' ? compact : detail;
    this.refresh();
  }

  private describe(frame:readonly TrackedHand[]) {
    const left = frame.find(h=>h.hand==='left')?.landmarks.length ?? 0;
    const right = frame.find(h=>h.hand==='right')?.landmarks.length ?? 0;
    const stage = this.shell.dataset.studioTool ?? '';
    const empty = document.getElementById('stage-wrap')?.dataset.emptyStrings==='true';
    const next = [stage,empty,left,right].join(':');
    if (next === this.lastStatus) return;
    this.lastStatus = next;
    this.shell.dataset.cameraPoints = String(left+right);
    this.hands.querySelectorAll('b').forEach((el,i)=>{
      const n = i ? right : left;
      el.textContent = n ? n+' 点' : '未入镜';
      el.classList.toggle('present',!!n);
    });
    const label = frame.length ? frame.length+' 只手 · '+(left+right)+' 个点' : '已开启 · 请举手入镜';
    const harp = !empty ? '张开手掌，用食指横扫光弦。' : frame.length === 2 ?
      '先捏合左手，再捏合右手拉开，松手固定。' : '先试弹八条光弦，再用食指横扫。';
    const tip = stage === 'harp' ? harp : instructions[stage] ?? '手部关键点在本机识别。';
    this.copy(label,frame.length ? tip : '面向镜头张开手掌，让手腕和指尖一起入镜。',label);
  }

  clearPreview() {
    if (!this.preview.hidden) {
      this.preview.hidden = true;
      this.preview.width = 448; // erase the previous camera image immediately
    }
    this.lastSample = -Infinity;
  }

  sample(frame: readonly TrackedHand[], video: HTMLVideoElement, mirror:boolean, visible:boolean, now:number) {
    this.describe(frame);
    if (!visible) {this.clearPreview();return;}
    if (!this.inView || now-this.lastSample < 65 || !video.videoWidth || !video.videoHeight) return;
    const g = this.preview.getContext('2d');
    if (!g) return;
    this.lastSample=now;
    this.preview.hidden=false;
    // Fit the complete image, including the edges of portrait camera frames.
    const w = this.preview.width, h = this.preview.height;
    const scale = Math.min(w/video.videoWidth,h/video.videoHeight);
    const vw = video.videoWidth*scale, vh = video.videoHeight*scale;
    g.save();
    g.clearRect(0,0,w,h);
    g.translate(w/2,h/2);
    if (mirror) g.scale(-1,1);
    g.translate(-vw/2,-vh/2);
    g.drawImage(video,0,0,vw,vh);
    g.lineWidth = 2.3;
    for (const {hand,landmarks} of frame) {
      g.strokeStyle = hand === 'left' ? '#d79aff' : '#62ebff';
      g.beginPath();
      for (const [a,b] of handEdges) {
        g.moveTo(landmarks[a].x*vw,landmarks[a].y*vh);
        g.lineTo(landmarks[b].x*vw,landmarks[b].y*vh);
      }
      g.stroke();
      landmarks.forEach((p,i)=>{
        const tip=(fingerTips as readonly number[]).includes(i);
        g.fillStyle=tip ? '#fff' : g.strokeStyle;
        g.beginPath();g.arc(p.x*vw,p.y*vh,tip?4:2.5,0,Math.PI*2);g.fill();
      });
    }
    g.restore();
  }
}
