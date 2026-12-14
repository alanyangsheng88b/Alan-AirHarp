/**
 * Reuse the active PianoPanel controls. No secondary audio graph, camera,
 * MIDI listeners or keyboard nodes are constructed when the viewport rotates.
 */
const icons: Record<string, string> = {
  performance: 'M3 5h18v14H3z M8 5v8m4-8v8m4-8v8M10 13v6m4-6v6',
  teaching: 'M4 5h16M4 10h8M4 15h5 M18 16V7l3 2 M18 16a3 2.5 0 1 1-6 0 3 2.5 0 0 1 6 0',
  anatomy: 'M3 10v4m4-9v14m5-17v20m5-15v10m4-8v6',
  visual: 'M12 3 3 8v9l9 5 9-5V8z M3 8l9 5 9-5M12 13v9',
  play: 'M6 4 20 12 6 20Z',
  practice: 'M4 17v-5a8 8 0 0 1 16 0v5M4 13h4v7H5q-1 0-1-1zm16 0h-4v7h3q1 0 1-1z',
  pause: 'M8 5v14m8-14v14',
  stop: 'M5 5h14v14H5z',
  record: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  focus: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  'camera-quick': 'M5 6h9q2 0 2 2v8q0 2-2 2H5q-2 0-2-2V8q0-2 2-2ZM16 10l5-3v10l-5-3',
  guide: 'M5 4h4m6 0h5v5m0 6v5h-5m-6 0H4v-5M4 9V4h2m9 8a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  pip: 'M3 5h18v14H3zM12 11h6v5h-6z',
  drawer: 'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11M8 4v4m6 2v4m-8 2v4'
};

export function arrangePianoWorkspace(root: HTMLElement, studio: HTMLElement) {
  const node = (selector: string) => root.querySelector<HTMLElement>(selector)!;
  const control = (name: string) => node('[data-p="' + name + '"]');

  const brand = document.createElement('div');
  brand.className = 'piano-brand';
  brand.innerHTML = '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M3 14v4M9 9v14M15 4v24M21 11v10M27 8v16"/></svg><b>大A声音实验室</b><span>PIANO STUDIO</span>';
  studio.querySelector('.vj-top')!.prepend(brand);

  const deck = document.createElement('div');
  deck.className = 'piano-deck';
  const header = node('header'), modes = node('.piano-mode');
  const transport = node('.piano-primary'), tools = node('.piano-mobile-bar');
  const drawer = node('.piano-drawer'), position = node('.piano-position');
  for (const [group, label] of [[modes, '钢琴视图'], [transport, '播放与录制'], [tools, '舞台与设置']] as const) {
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
  }
  drawer.id = 'piano-settings';
  control('drawer').setAttribute('aria-controls', drawer.id);
  node('.piano-drawer-close').textContent = '完成设置';
  node('.piano-onboarding').textContent = '使用手势时，先开启摄像头，再点「校准」对齐四角。';
  control('status').textContent = '自由演奏';
  position.prepend(control('status'));
  header.innerHTML = '<h2>钢琴演奏</h2><span>点琴键直接弹，或先听一遍示范。</span>';
  const labels: Record<string, string> = {play:'示范',practice:'跟弹',stop:'停止',teaching:'乐谱',anatomy:'解剖',visual:'视觉'};
  for (const [key, path] of Object.entries(icons)) {
    const btn = control(key);
    if (labels[key]) {
      btn.title = btn.textContent!.replace('▶ ', '');
      btn.textContent = labels[key];
    }
    // Mask stays in place when the transport updates a button's textContent.
    const fill = ['play','stop','record'].includes(key) ? 'black' : 'none';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="' + fill + '" stroke="black" stroke-width="' + (key === 'pause' ? 4 : 1.8) + '" stroke-linecap="round" stroke-linejoin="round" d="' + path + '"/></svg>';
    btn.style.setProperty('--p-icon', 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")');
  }
  tools.append(control('focus'));
  transport.insertBefore(control('pause'), control('stop'));
  control('record').setAttribute('aria-pressed','false');
  control('practice').addEventListener('click', () => {
    if (root.dataset.pianoMode !== 'teaching') control('teaching').click();
  });
  node('.piano-quick').append(control('hand').closest('label')!, control('wait-note').closest('label')!);
  // Keep the score and feedback together instead of hiding results inside settings.
  const body = document.createElement('div');
  body.className = 'piano-body';
  body.append(position,control('score'),control('metrics'),control('keys'));
  deck.append(header,modes,transport,tools,drawer);
  root.prepend(deck,body);
}
