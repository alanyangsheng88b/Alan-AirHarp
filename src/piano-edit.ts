import type { PianoNote } from './piano-model';

export type PianoEdit = {
  semitones?: number;
  /** Milliseconds, not musical ticks; the current piano score is in seconds. */
  gridMs?: number;
  strength?: number;
  hand?: 'both' | PianoNote['hand'];
  from?: number;
  to?: number;
};

/** Edit a copy. Keep the original for undo; reject an invalid edit as a whole. */
export function editPianoNotes(notes: readonly PianoNote[], options: PianoEdit): PianoNote[] {
  const { semitones = 0, gridMs = 0, strength = 1, hand = 'both', from = 0, to = 0 } = options;
  if (!Number.isInteger(semitones) || Math.abs(semitones) > 87) throw Error('移调必须是整数半音，范围为 ±87');
  if (!Number.isFinite(gridMs) || (gridMs !== 0 && (gridMs < 1 || gridMs > 10000))) throw Error('对齐间隔须为 1 至 10000 毫秒');
  if (!Number.isFinite(strength) || strength < 0 || strength > 1) throw Error('对齐力度超出范围');
  if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || (to !== 0 && to <= from)) throw Error('编辑区间无效');
  if (!['both', 'left', 'right'].includes(hand)) throw Error('请选择左手、右手或双手');
  if (notes.length > 10000) throw Error('乐谱超过 10000 音符');
  let selected = 0;
  const result = notes.map(note => {
    if (note.at < from || (to !== 0 && note.at >= to) || (hand !== 'both' && note.hand !== hand)) return { ...note };
    selected++;
    const midi = note.midi + semitones;
    if (!Number.isInteger(midi) || midi < 21 || midi > 108) throw Error('移调超出 88 键音域，未更改乐谱');
    let at = note.at;
    if (gridMs > 0 && strength > 0) {
      // Anchor the grid to the selection. If the nearest grid line is outside
      // the section, leave the last onset alone rather than pull it a beat back.
      const target = from + Math.round((at - from) * 1000 / gridMs) * gridMs / 1000;
      if (to === 0 || target < to - 1e-9) at += (target - at) * strength;
    }
    return { ...note, midi, at };
  });
  if (!selected) throw Error('当前分手或区间内没有可编辑的音符');
  return result.sort((a, b) => a.at - b.at || a.midi - b.midi);
}
