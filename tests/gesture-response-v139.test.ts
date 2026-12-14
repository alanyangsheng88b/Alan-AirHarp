import test from 'node:test';
import assert from 'node:assert/strict';
import {GesturePiano, fingerTips, type GestureMode, type GestureSettings} from '../src/gesture-piano.ts';
import {HandTracker, type Hand} from '../src/hand-tracking.ts';

// Replays fault-injected landmarks, not a camera, a trained model or an audio clock.
const modes: GestureMode[] = ['desk', 'air'];
const settings = (mode: GestureMode): GestureSettings =>
  ({mode, left:0, right:1, top:0, bottom:1, threshold:.16, low:21, high:108});
function pose(id:Hand, x:number, depth:number, mode:GestureMode = 'desk') {
  const landmarks = Array.from({length:21}, (_, i) => ({x, y:i === 0 ? .8 : .6, z:0, visibility:1}));
  for (const [i, tip] of fingerTips.entries()) {
    landmarks[tip].x += (i-2)*.035;
    if (mode === 'air') landmarks[tip].y += .2 * depth;
    else landmarks[tip].z += .2 * depth;
  }
  return {id, score:.95, landmarks};
}
const chord = (depth:number, mode:GestureMode) =>
  [pose('left', .26, depth, mode), pose('right', .74, depth, mode)];

test('a decisive 1.75-threshold attack sounds on its only input frame at fast and normal cadences', () => {
  let presses = 0, releases = 0;
  for (const mode of modes) for (const ms of [16,20,24,28,33,40,55,85]) {
    const piano = new GesturePiano(), s = settings(mode);
    piano.update(chord(0, mode), 0, s);
    const on = piano.update(chord(.28, mode), ms, s);
    presses += on.filter(e => e.down).length;
    const remaining = [2,3,4,5,6].flatMap(i => piano.update(chord(0, mode), i * ms, s));
    assert.ok(remaining.every(e => !e.down), 'never play a delayed tap after the finger lifts');
    releases += remaining.length;
    assert.equal(piano.status.held, 0);
  }
  assert.equal(presses, 160);
  assert.equal(releases, 160);
});

test('a one-frame weak spike stays silent; a depressed finger cannot slide into the keyboard and start a note', () => {
  let extra = 0;
  for (const mode of modes) for (const ms of [16,20,24,28,33,40,55,85]) {
    const piano = new GesturePiano(), s = settings(mode);
    piano.update(chord(0, mode), 0, s);
    assert.deepEqual(piano.update(chord(.25, mode), ms, s), []);
    assert.deepEqual(piano.update(chord(0, mode), 2 * ms, s), []);
    piano.reset();
    piano.update([pose('left', -.12, 0, mode)], 0, s);
    assert.deepEqual(piano.update([pose('left', -.12, .28, mode)], ms, s), []);
    for (let i = 2; i <= 5; i++)
      extra += piano.update([pose('left', .16, .28, mode)], i * ms, s).filter(e => e.down).length;
  }
  assert.equal(extra, 0);
});

test('a fast moving hand returning after one dropped frame cannot trigger the occluded hand’s notes', () => {
  let intended = 0, extra = 0, releases = 0;
  for (const mode of modes) for (const ms of [28,33,40,55,85]) for (const side of ['left','right'] as const) {
    const piano = new GesturePiano(), s = settings(mode);
    const other = side === 'left' ? 'right' : 'left';
    const moving = (i:number, id:Hand = side) =>
      pose(id, side === 'left' ? .16+.08*i : .84-.08*i, i === 0 ? 0 : .5, mode);
    const rest = pose(other, side === 'left' ? .84 : .16, 0, mode);
    piano.update([moving(0),rest], 0, s);
    intended += piano.update([moving(1),rest], ms, s).filter(e => e.down).length;
    const after = [...piano.update([rest], 2 * ms, s),
      ...piano.update([moving(3, other)], 3 * ms, s),
      ...piano.update([moving(4),rest], 4 * ms, s), ...piano.reset()];
    extra += after.filter(e => e.down).length;
    releases += after.filter(e => !e.down).length;
  }
  assert.equal(intended, 100);
  assert.equal(extra, 0);
  assert.equal(releases, 100);
});

test('camera dispatch matches a moving duplicate, but never fabricates a missing palm or relabels a crossing', () => {
  const tracker = new HandTracker();
  let frame: ReturnType<typeof pose>[] = [];
  tracker['landmarker'] = {
    detectForVideo: () => ({
      landmarks:frame.map(h => h.landmarks),
      handedness:frame.map(h => [{categoryName:h.id === 'left' ? 'Left' : 'Right', score:h.score}]),
    }),
  } as unknown as NonNullable<HandTracker['landmarker']>;
  const video = {} as HTMLVideoElement;
  function sample(at:number, ...hands:ReturnType<typeof pose>[]) {
    frame = hands;
    return tracker.detect(video, at).hands.map(h => [h.hand, h.landmarks[9].x]).sort();
  }
  const rest = pose('right', .84, 0);
  sample(0, pose('left', .16, 0), rest);
  sample(40, pose('left', .24, 0), rest);
  assert.deepEqual(sample(80, rest), [['right', .84]]);
  assert.deepEqual(sample(120, rest, pose('right', .40, 0)), [['left', .40], ['right', .84]]);
  assert.deepEqual(sample(160), []);
  assert.deepEqual(sample(330, pose('right', .56, 0)), [['right',.56]]);
  tracker.resetFrames();
  sample(400, pose('left', .2, 0), pose('right', .8, 0));
  sample(440, pose('left', .33, 0), pose('right', .67, 0));
  assert.deepEqual(sample(480, pose('right', .48, 0), pose('left', .52, 0)), [['left', .52], ['right', .48]]);
});
