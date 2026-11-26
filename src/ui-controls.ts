import { SCALES, type ScaleName } from './gesture-mapping';
import {
  DEFAULT_REVERB_MIX,
  DEFAULT_DELAY_MIX,
  DEFAULT_CHORUS_MIX,
  DEFAULT_SUSTAIN,
  DEFAULT_BACKING_VOLUME,
  type EngineType,
  type FilterType,
} from './audio-engine';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const ENGINE_LABELS: Record<EngineType, string> = {
  superwave: 'Superwave',
  karplus: 'Karplus-Strong',
  wavetable: 'Wavetable',
  pad: 'Pad',
  analog: 'Analog',
  physical: 'Physical String',
};
const FILTER_LABELS: Record<FilterType, string> = {
  lowpass: 'Lowpass',
  bandpass: 'Bandpass',
  highpass: 'Highpass',
};

export interface UiCallbacks {
  onScaleChange: (scale: ScaleName) => void;
  onRootChange: (note: string, octave: number) => void;
  onEngineChange: (engine: EngineType) => void;
  onFilterTypeChange: (type: FilterType) => void;
  onReverbChange: (mix: number) => void;
  onDelayChange: (mix: number) => void;
  onChorusChange: (mix: number) => void;
  onSustainChange: (value: number) => void;
  onBackingFileSelected: (file: File) => void;
  onBackingToggle: () => void;
  onBackingVolumeChange: (value: number) => void;
  onRecordToggle: () => void;
  onDismissOnboarding: () => void;
}

export class UiControls {
  private onboardingEl: HTMLDivElement;
  private controlsEl: HTMLDivElement;
  private statusEl: HTMLDivElement;
  private recordBtn: HTMLButtonElement;
  private backingToggleBtn: HTMLButtonElement;
  private backingFileLabel: HTMLElement;
  // hasStarted gates the one-time bootstrap callback; onboardingVisible is
  // just the overlay's show/hide state — kept separate so the "?" help
  // button can reopen the card later without re-triggering camera/audio
  // startup (which already guards itself, but this keeps intent explicit).
  private hasStarted = false;
  private callbacks: UiCallbacks;

  constructor(root: HTMLElement, callbacks: UiCallbacks) {
    this.callbacks = callbacks;
    this.onboardingEl = this.buildOnboarding();
    this.controlsEl = this.buildControls();
    this.statusEl = this.buildStatus();
    this.recordBtn = this.controlsEl.querySelector('#btn-record')!;
    this.backingToggleBtn = this.controlsEl.querySelector('#btn-backing-toggle')!;
    this.backingFileLabel = this.controlsEl.querySelector('#backing-file-label')!;

    root.appendChild(this.onboardingEl);
    root.appendChild(this.controlsEl);
    root.appendChild(this.statusEl);
  }

  private buildOnboarding(): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'onboarding';
    el.innerHTML = `
      <div class="onboarding-card">
        <h1>AIR-SYNTH</h1>
        <p class="onboarding-sub">A synth you play with your hands — no instrument, no download. Every note is auto-tuned, so you can't play a wrong one.</p>
        <div class="hand-guide">
          <div class="hand-guide-col">
            <h2><span class="tag">RIGHT HAND</span> Melody</h2>
            <ol>
              <li>Hold it up, palm toward the screen</li>
              <li>Move it up / down to change the note</li>
              <li>Touch thumb + index finger together to play it</li>
            </ol>
          </div>
          <div class="hand-guide-col">
            <h2><span class="tag">LEFT HAND</span> Sound</h2>
            <ol>
              <li>Hold it up too, same as the right</li>
              <li>Move it up / down to change the tone</li>
              <li>Close it into a fist to mute everything</li>
            </ol>
          </div>
        </div>
        <button id="btn-dismiss-onboarding" type="button">Allow camera &amp; start playing</button>
      </div>
    `;
    el.querySelector('#btn-dismiss-onboarding')!.addEventListener('click', () => this.dismissOnboarding());
    return el;
  }

  private buildControls(): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'controls';

    const scaleOptions = Object.entries(SCALES)
      .map(([key, s]) => `<option value="${key}">${s.label}</option>`)
      .join('');
    const rootOptions = NOTE_NAMES.map((n) => `<option value="${n}">${n}</option>`).join('');
    const octaveOptions = [2, 3, 4, 5].map((o) => `<option value="${o}" ${o === 3 ? 'selected' : ''}>${o}</option>`).join('');
    const engineOptions = (Object.keys(ENGINE_LABELS) as EngineType[])
      .map((k) => `<option value="${k}">${ENGINE_LABELS[k]}</option>`)
      .join('');
    const filterOptions = (Object.keys(FILTER_LABELS) as FilterType[])
      .map((k) => `<option value="${k}">${FILTER_LABELS[k]}</option>`)
      .join('');

    el.innerHTML = `
      <div id="controls-body">
        <div class="controls-row">
          <label>Scale<select id="select-scale">${scaleOptions}</select></label>
          <label>Root<select id="select-root">${rootOptions}</select></label>
          <label>Oct<select id="select-octave">${octaveOptions}</select></label>
        </div>
        <div class="controls-row">
          <label>Engine<select id="select-engine">${engineOptions}</select></label>
          <label>Filter<select id="select-filter">${filterOptions}</select></label>
        </div>
        ${this.sliderRow('sustain', 'Sustain', DEFAULT_SUSTAIN)}
        ${this.sliderRow('reverb', 'Reverb', DEFAULT_REVERB_MIX)}
        ${this.sliderRow('delay', 'Delay', DEFAULT_DELAY_MIX)}
        ${this.sliderRow('chorus', 'Chorus', DEFAULT_CHORUS_MIX)}
        <div class="controls-row">
          <label class="slider-label">
            Backing Track
            <span class="slider-row">
              <label id="backing-file-label" for="backing-file" class="file-btn">Choose file…</label>
              <input type="file" id="backing-file" accept="audio/*" class="file-input-hidden" />
              <button id="btn-backing-toggle" type="button" class="help-btn" aria-label="Play or pause backing track" title="Play/pause backing track" disabled>&#9654;</button>
            </span>
          </label>
        </div>
        ${this.sliderRow('backingvol', 'Track Volume', DEFAULT_BACKING_VOLUME)}
        <div class="controls-row">
          <button id="btn-help" type="button" class="help-btn" aria-label="How to play" title="How to play">?</button>
          <button id="btn-record" type="button" class="record-btn">
            <span class="rec-dot"></span>REC
          </button>
        </div>
      </div>
      <button id="btn-collapse" type="button" class="collapse-btn" aria-label="Show or hide controls" title="Show/hide controls">
        <span class="collapse-icon">▾</span> CONTROLS
      </button>
    `;

    el.querySelector('#select-scale')!.addEventListener('change', (e) => {
      this.callbacks.onScaleChange((e.target as HTMLSelectElement).value as ScaleName);
    });
    const rootSelect = el.querySelector('#select-root') as HTMLSelectElement;
    const octaveSelect = el.querySelector('#select-octave') as HTMLSelectElement;
    const emitRoot = () => this.callbacks.onRootChange(rootSelect.value, Number(octaveSelect.value));
    rootSelect.addEventListener('change', emitRoot);
    octaveSelect.addEventListener('change', emitRoot);
    el.querySelector('#select-engine')!.addEventListener('change', (e) => {
      this.callbacks.onEngineChange((e.target as HTMLSelectElement).value as EngineType);
    });
    el.querySelector('#select-filter')!.addEventListener('change', (e) => {
      this.callbacks.onFilterTypeChange((e.target as HTMLSelectElement).value as FilterType);
    });
    this.wireSlider(el, 'sustain', this.callbacks.onSustainChange);
    this.wireSlider(el, 'reverb', this.callbacks.onReverbChange);
    this.wireSlider(el, 'delay', this.callbacks.onDelayChange);
    this.wireSlider(el, 'chorus', this.callbacks.onChorusChange);
    this.wireSlider(el, 'backingvol', this.callbacks.onBackingVolumeChange);
    el.querySelector('#backing-file')!.addEventListener('change', (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) this.callbacks.onBackingFileSelected(file);
    });
    el.querySelector('#btn-backing-toggle')!.addEventListener('click', () => this.callbacks.onBackingToggle());
    el.querySelector('#btn-record')!.addEventListener('click', () => this.callbacks.onRecordToggle());
    el.querySelector('#btn-help')!.addEventListener('click', () => this.openOnboarding());
    el.querySelector('#btn-collapse')!.addEventListener('click', () => el.classList.toggle('controls-collapsed'));

    return el;
  }

  private sliderRow(id: string, label: string, defaultMix: number): string {
    const percent = Math.round(defaultMix * 100);
    return `
      <div class="controls-row">
        <label class="slider-label">
          ${label}
          <span class="slider-row">
            <input type="range" id="range-${id}" min="0" max="100" step="1" value="${percent}" />
            <span id="value-${id}" class="slider-value">${percent}%</span>
          </span>
        </label>
      </div>
    `;
  }

  private wireSlider(root: HTMLElement, id: string, onChange: (mix: number) => void): void {
    const range = root.querySelector(`#range-${id}`) as HTMLInputElement;
    const valueLabel = root.querySelector(`#value-${id}`) as HTMLSpanElement;
    range.addEventListener('input', () => {
      const percent = Number(range.value);
      valueLabel.textContent = `${percent}%`;
      onChange(percent / 100);
    });
  }

  private buildStatus(): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'status';
    el.hidden = true;
    return el;
  }

  dismissOnboarding(): void {
    this.onboardingEl.classList.add('onboarding-hidden');
    if (!this.hasStarted) {
      this.hasStarted = true;
      this.callbacks.onDismissOnboarding();
    }
  }

  openOnboarding(): void {
    this.onboardingEl.classList.remove('onboarding-hidden');
  }

  setRecording(active: boolean): void {
    this.recordBtn.classList.toggle('recording', active);
    this.recordBtn.querySelector('.rec-dot')!.classList.toggle('blink', active);
  }

  setBackingTrackReady(fileName: string): void {
    this.backingFileLabel.textContent = fileName;
    this.backingToggleBtn.disabled = false;
  }

  setBackingPlaying(playing: boolean): void {
    this.backingToggleBtn.innerHTML = playing ? '&#9208;' : '&#9654;'; // pause / play
  }

  showStatus(message: string, kind: 'error' | 'info' = 'info'): void {
    this.statusEl.textContent = message;
    this.statusEl.className = `status status-${kind}`;
    this.statusEl.hidden = false;
  }

  hideStatus(): void {
    this.statusEl.hidden = true;
  }
}
