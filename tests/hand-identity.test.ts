import test from 'node:test';
import assert from 'node:assert/strict';
import {HandTracker, type Hand} from '../src/hand-tracking.ts';
import {GesturePiano, fingerTips, type GestureSettings} from '../src/gesture-piano.ts';
import {PianoCalibration} from '../src/piano-calibration.ts';

// Synthetic detector output, not camera recognition or end-to-end latency data.
function pose(id: Hand, x: number, depth = 0, mode: GestureSettings['mode'] = 'desk') {
  const landmarks = Array.from({length:21}, (_, i) => ({x, y:i === 0 ? .8 : .6, z:0, visibility:1}));
  fingerTips.forEach((tip, i) => {
    landmarks[tip].x += (i - 2) * .04;
    landmarks[tip].y += mode === 'air' ? .2 * depth : 0;
    landmarks[tip].z += mode === 'desk' ? .2 * depth : 0;
  });
  return {id, score:.93, landmarks};
}
const pair = () => [pose('left', .28), pose('right', .72)];

function replay() {
  const tracker = new HandTracker();
  const video = {currentTime:0, srcObject:{}} as unknown as HTMLVideoElement;
  let frame: ReturnType<typeof pose>[] = [];
  tracker['landmarker'] = {
    detectForVideo: () => ({
      landmarks: frame.map(h => h.landmarks),
      handedness: frame.map(h => [{categoryName:h.id === 'left' ? 'Left' : 'Right', score:h.score}]),
    }),
  } as unknown as NonNullable<HandTracker['landmarker']>;
  function detect(hands: typeof frame, at: number) {
    frame = hands;
    return tracker.detect(video, at).hands;
  }
  return {tracker, video, detect};
}

test('camera identity is stable before calibration, across order, flips and duplicate reports', () => {
  const {detect} = replay();
  const calibration = new PianoCalibration();
  for (let i = 0; i < 5; i++) {
    const hands = pair();
    if (i) hands[0].id = 'right';
    if (i % 2) { hands[1].id = 'left'; hands.reverse(); }
    const observed = detect(hands, i * 35);
    const sample = calibration.sample(observed.map(h => ({...h, id:h.hand})), i * 35);
    assert.deepEqual(observed.map(h => [h.hand, h.landmarks[9].x]).sort(), [['left', .28], ['right', .72]]);
    assert.equal(sample.count, i + 1);
    if (i === 4) assert.equal(sample.neutral?.length, 2);
  }
});

test('partial occlusion plus a flipped visible label never creates a second five-note attack', () => {
  let extraAttacks = 0, intended = 0, releases = 0;
  for (const mode of ['desk','air'] as const) for (const ms of [28,33,40,55,85]) for (const side of [0,1]) {
    const settings = {mode, left:0, right:1, top:0, bottom:1, threshold:.16, low:21, high:108};
    const piano = new GesturePiano(), chord = pair();
    piano.update(chord, 0, settings);
    const h = chord[side] = pose(chord[side].id, chord[side].landmarks[9].x, .5, mode);
    intended += piano.update(chord, ms, settings).filter(e => e.down).length;
    const mislabeled = {...h, id:chord[1-side].id};
    const events = [...piano.update([mislabeled], 2 * ms, settings),
      ...piano.update(chord, 3 * ms, settings), ...piano.reset()];
    extraAttacks += events.filter(e => e.down).length;
    releases += events.filter(e => !e.down).length;
    assert.equal(mislabeled.id, chord[1-side].id, 'caller owned data is not mutated');
  }
  assert.equal(intended, 100);
  assert.equal(extraAttacks, 0);
  assert.equal(releases, 100);
});

test('do not invent a second hand or prefer the stronger duplicate over a continuing palm', () => {
  const {detect} = replay();
  const nearby = pose('left', .3), far = {...pose('left', .8), score:.99};
  assert.equal(detect([nearby], 0).length, 1);
  for (const frame of [[nearby, far], [far, nearby]]) {
    const selected = detect(frame, frame[0] === nearby ? 40 : 80);
    assert.equal(selected.length, 1);
    assert.equal(selected[0].landmarks[9].x, .3);
  }
  assert.equal(detect([nearby, far], 300)[0].landmarks[9].x, .8);
});

test('malformed detector data is not dispatched as a second hand to gesture consumers', () => {
  const {detect} = replay();
  const [left, right] = pair();
  for (const [i, dropped] of [{...right,score:NaN}, {...right,score:.2},
    {...right,landmarks:right.landmarks.slice(0,20)}, {...right,landmarks:right.landmarks.map((p,j) => j === 8 ? {...p,x:NaN} : p)}].entries()) {
    assert.deepEqual(detect([left,dropped], i * 40).map(h => h.hand), ['left']);
  }
});

test('crossings, stale history and camera switches must not retain the old hand owner', () => {
  const {tracker, video, detect} = replay();
  tracker.takeFrame(video);
  detect(pair(), 0);
  const hand = pose('right', .28);
  assert.equal(detect([hand], 35)[0].hand, 'left');
  assert.equal(detect([hand], 250)[0].hand, 'right');
  detect(pair(), 500);
  video.srcObject = {} as MediaStream;
  tracker.takeFrame(video);
  assert.equal(detect([hand], 540)[0].hand, 'right');
  detect(pair(), 800);
  const crossing = [pose('left', .52), pose('right', .48)];
  assert.equal(detect(crossing, 840).find(h => h.hand === 'left')?.landmarks[9].x, .52);
});

test('switching either keyboard bound in place invalidates the projected strike lookup', () => {
  const settings: GestureSettings = {mode:'desk', left:0, right:1, top:0, bottom:1, threshold:.16, low:60, high:71};
  function strike() {
    const piano = new GesturePiano();
    piano.update([pose('left', .51)], 0, settings);
    return piano.update([pose('left', .51, .5)], 40, settings).find(e => e.id.endsWith(':2'))?.midi;
  }
  assert.equal(strike(), 65);
  settings.high = 83;
  assert.equal(strike(), 72);
  settings.low = 72;
  assert.equal(strike(), 77);
});
