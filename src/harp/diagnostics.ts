export type DiagnosticRecord = {
  camera: string; permission: string; model: string; left: boolean; right: boolean;
  gesture: string; fps: number; inferenceMs: number; audio: string; engine: string;
  peak: number; rms: number; lastError: string;
};
export class DiagnosticsPanel {
  readonly element: HTMLElement;private perf:HTMLElement;get visible(){return Boolean(this.element.parentElement instanceof HTMLDetailsElement&&this.element.parentElement.open);}
  constructor(mount: HTMLElement) {
    const details = document.createElement('details');
    details.className = 'diagnostics';
    details.innerHTML = '<summary>系统诊断 / Diagnostics</summary><pre id="diag-output"></pre><pre id="diag-performance" style="white-space:pre-wrap"></pre><button type="button" id="diag-copy">复制诊断信息</button>';
    mount.append(details);
    this.element = details.querySelector('#diag-output')!;this.perf=details.querySelector('#diag-performance')!;
    details.querySelector('#diag-copy')!.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText((this.element.textContent ?? '')+'\n'+(this.perf.textContent??'')); }
      catch { const range = document.createRange(); range.selectNodeContents(this.element);
        const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(range); }
    });
  }
  updatePerformance(text:string){this.perf.textContent=text;}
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
