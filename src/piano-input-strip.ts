type ManualInput = 'keyboard'|'touch';
type InputState = {
  camera?: string;
  phase?: string;
  permission?: string;
  manual: ManualInput;
  mode: string;
  enabled: boolean;
  dismissed: boolean;
};

/** Never describe a requested stream, a replay or an uncalibrated feed as live tracking. */
export function inputHint(state: InputState) {
  const {camera,phase,permission,manual,mode,enabled,dismissed} = state;
  if (camera === 'starting') return '等待摄像头授权和模型加载，可随时取消';
  if (camera === 'error' && !dismissed) {
    const reason = permission?.trim() || '摄像头未连接';
    return /触屏|弹琴/.test(reason) ? reason : reason + ' · 仍可用键盘或触屏';
  }
  if (enabled) {
    if (mode === 'pinch') return '拇指与食指捏合发声，分开松键';
    if (phase === 'align') return '拖动四角对齐琴键，再点「采集静止姿势」';
    if (phase === 'collecting') return '手指放松，保持静止，等待稳定采样';
    if (phase === 'ready') return mode === 'air'
      ? '已校准 · 指尖向画面下方按，抬起松键'
      : '已校准 · 轻敲桌面，抬起手指松键';
    return camera === 'live' ? '手放入画面，点「校准」对齐演奏区' : '手势输入已选 · 等待画面';
  }
  return manual === 'touch' ? '轻点或滑过琴键，多指可同时弹奏' : '按 A S D 弹白键，W E 弹黑键，也可直接点琴键';
}

export function setupPianoInput(root: HTMLElement, studio: HTMLElement, group: HTMLElement) {
  const control = <T extends HTMLElement>(name:string) => root.querySelector<T>('[data-p="'+name+'"]')!;
  const keyboard = control('input-keyboard'), touch = control('input-touch');
  const camera = control('camera-quick'), gesture = control<HTMLInputElement>('gesture');
  const mode = control<HTMLSelectElement>('gesture-mode'), hint = control('input-status');
  const guide = control<HTMLButtonElement>('guide');
  let manual:ManualInput = matchMedia('(pointer:coarse)').matches ? 'touch' : 'keyboard';
  let dismissed = false;
  function sync() {
    const {cameraState,gestureCalibration,cameraMessage} = root.dataset;
    const enabled = gesture.checked;
    const selected = enabled || cameraState === 'starting' ? 'camera' : manual;
    root.dataset.inputMode = selected;
    camera.title = cameraState === 'starting' ? '取消开启摄像头'
      : enabled ? '停止手势输入' : '开启摄像头，用双手演奏';
    keyboard.setAttribute('aria-pressed',String(selected === 'keyboard'));
    touch.setAttribute('aria-pressed',String(selected === 'touch'));
    // The camera button owns permission. Other routes don't silently request it.
    guide.disabled = !enabled || cameraState === 'starting' || mode.value === 'pinch';
    guide.title = !enabled ? '先选择手势演奏' : mode.value === 'pinch' ? '捏合模式不需要静止校准' : '对齐演奏区并采集静止姿势';
    const text = inputHint({camera:cameraState,phase:gestureCalibration,permission:cameraMessage,
      enabled,mode:mode.value,manual,dismissed});
    if (text !== hint.textContent) hint.textContent = text;
  }
  function useManual(input:ManualInput) {
    manual = input;
    dismissed = true;
    if (gesture.checked || root.dataset.cameraState === 'starting') camera.click();
    sync();
  }
  keyboard.addEventListener('click',()=>useManual('keyboard'));
  touch.addEventListener('click',()=>useManual('touch'));
  camera.addEventListener('click',()=>{dismissed=false;sync();});
  gesture.addEventListener('change',sync);
  mode.addEventListener('change',sync);
  const changes = new MutationObserver(sync);
  changes.observe(root,{attributes:true,attributeFilter:['data-camera-state','data-camera-message','data-gesture-calibration','hidden']});
  changes.observe(camera,{attributes:true,attributeFilter:['aria-pressed']});
  sync();

  // Place the calibration canvas over the existing preview, not over the
  // controls which must remain reachable. No extra media stream or animation loop.
  const screen = studio.querySelector<HTMLElement>('.vj-screen')!;
  function fit() {
    if (root.hidden || !screen.clientWidth || !screen.clientHeight) return;
    const frame = screen.getBoundingClientRect(), box = studio.getBoundingClientRect();
    const rect = {x:frame.left-box.left-studio.clientLeft, y:frame.top-box.top-studio.clientTop,
      w:frame.width, h:frame.height};
    for (const [k,v] of Object.entries(rect)) root.style.setProperty('--p-screen-'+k,v+'px');
  }
  // The displayed canvas is also the hit target. Compute its true bounds
  // rather than stretching the feed or adding untouchable letterbox areas.
  const video = control<HTMLCanvasElement>('gesture-view');
  const sizeFeed = () => {
    if (video.width > 0 && video.height > 0) {
      root.style.setProperty('--p-feed-aspect',String(video.width/video.height));
    }
  };
  new MutationObserver(sizeFeed).observe(video,{attributes:true,attributeFilter:['width','height']});
  sizeFeed();
  const resize = new ResizeObserver(fit);
  for (const el of [screen,group,studio.querySelector('.vj-top')!]) resize.observe(el);
  new MutationObserver(fit).observe(studio,{attributes:true,attributeFilter:['class']});
}
