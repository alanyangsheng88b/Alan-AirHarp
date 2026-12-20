import {PerformanceHistory,type PerformancePoint} from '../performance-pro.ts';
export type DiagnosticRecord = {
  camera: string; permission: string; model: string; left: boolean; right: boolean;
  gesture: string; fps: number; inferenceMs: number; audio: string; engine: string;
  peak: number; rms: number; lastError: string;
};
export class DiagnosticsPanel {
  readonly element: HTMLElement;private perf:HTMLElement;private chart:HTMLCanvasElement;private history=new PerformanceHistory();private recording=false;private lastSample=0;get collecting(){return this.visible||this.recording;}get visible(){return Boolean(this.element.parentElement instanceof HTMLDetailsElement&&this.element.parentElement.open);}
  constructor(mount: HTMLElement) {
    const details = document.createElement('details');
    details.className = 'diagnostics';
    details.innerHTML = '<summary>系统诊断 / Diagnostics</summary><pre id="diag-output"></pre><pre id="diag-performance" style="white-space:pre-wrap"></pre><canvas id="diag-history" width="640" height="200" style="width:100%;height:auto" aria-label="实际 FPS 与帧耗时历史"></canvas><div class="sd-row"><button type="button" id="diag-record">开始后台采集</button><button type="button" id="diag-export">导出诊断 JSON</button><button type="button" id="diag-clear">清除历史</button><button type="button" id="diag-copy">复制诊断信息</button></div><small>每秒记录一次，最多 600 点；仅当前网页内存，不上传。后台采集指面板关闭时仍采集，网页隐藏时暂停。</small>';
    mount.append(details);
    this.element = details.querySelector('#diag-output')!;this.perf=details.querySelector('#diag-performance')!;this.chart=details.querySelector('#diag-history')!;const record=details.querySelector<HTMLButtonElement>('#diag-record')!;record.onclick=()=>{this.recording=!this.recording;record.textContent=this.recording?'停止后台采集':'开始后台采集';};details.querySelector<HTMLButtonElement>('#diag-clear')!.onclick=()=>{this.history.clear();this.drawHistory();};details.querySelector<HTMLButtonElement>('#diag-export')!.onclick=()=>{const rows=this.history.snapshot(),url=URL.createObjectURL(new Blob([JSON.stringify({schema:'alan-performance-v2',exportedAt:new Date().toISOString(),samples:rows},null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='alan-performance.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};details.addEventListener('toggle',()=>{if(details.open)this.drawHistory();});
    details.querySelector('#diag-copy')!.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText((this.element.textContent ?? '')+'\n'+(this.perf.textContent??'')); }
      catch { const range = document.createRange(); range.selectNodeContents(this.element);
        const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(range); }
    });
  }
  updatePerformance(text:string,point:PerformancePoint){if(this.visible)this.perf.textContent=text;if(point.time-this.lastSample<950)return;this.lastSample=point.time;this.history.append(point);if(this.visible)this.drawHistory();}
  private drawHistory(){const g=this.chart.getContext('2d');if(!g)return;const rows=this.history.snapshot(),w=this.chart.width,h=this.chart.height;g.fillStyle='#101827';g.fillRect(0,0,w,h);g.font='11px system-ui';g.fillStyle='#c6d8e8';g.fillText('FPS (0–120) · P95 / GPU ms (0–100) · '+rows.length+' 样本',12,14);const left=30,right=w-10,top=25,bottom=h-24;g.strokeStyle='#304664';for(let i=0;i<=4;i++){const y=top+(bottom-top)*i/4;g.beginPath();g.moveTo(left,y);g.lineTo(right,y);g.stroke();}const series=[['paintFps','#70dab6',120],['paintP95','#ffb96b',100],['gpuMs','#a78bfa',100]] as const;for(const [key,color,max] of series){g.strokeStyle=color;g.beginPath();let active=false;rows.forEach((p,i)=>{const v=p[key];if(v===null){active=false;return;}const x=left+(right-left)*i/Math.max(1,rows.length-1),y=bottom-(bottom-top)*Math.min(max,Math.max(0,v))/max;if(active)g.lineTo(x,y);else g.moveTo(x,y);active=true;});g.stroke();}g.fillStyle='#70dab6';g.fillText('工作台 FPS',12,h-7);g.fillStyle='#ffb96b';g.fillText('P95 ms',135,h-7);g.fillStyle='#a78bfa';g.fillText('GPU ms',230,h-7);}
  update(record: DiagnosticRecord): void {
    this.element.textContent = [
      '相机: ' + record.camera + ' / 权限: ' + record.permission + ' / 手部模型: ' + record.model,
      '左手: ' + record.left + ' / 右手: ' + record.right + ' / 手势: ' + record.gesture,
      '渲染 FPS: ' + record.fps + ' / 推理耗时: ' + record.inferenceMs.toFixed(1) + ' ms',
      'AudioContext: ' + record.audio + ' / 引擎: ' + record.engine,
      'Peak: ' + record.peak.toFixed(4) + ' / RMS: ' + record.rms.toFixed(4),
      '最近错误: ' + (record.lastError || '无'),
      '时间: ' + new Date().toISOString()
    ].join('\n');
  }
}
