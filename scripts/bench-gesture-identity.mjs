// node --experimental-strip-types scripts/bench-gesture-identity.mjs
// Synthetic hand landmarks; no model inference, video, audio, GPU or device timing.
import assert from 'node:assert/strict';
import {HandTracker} from '../src/hand-tracking.ts';
import {GesturePiano, fingerTips} from '../src/gesture-piano.ts';

const settings = {mode:'desk',left:0,right:1,top:0,bottom:1,threshold:.16,low:21,high:108};
const pose = (x, down) => Array.from({length:21}, (_,i) => ({
  x:x + Math.floor(i / 4) * .02, y:i === 0 ? .8 : .6, z:down && fingerTips.includes(i) ? .1 : 0,
}));
const left = [{categoryName:'Left', score:.9}], right = [{categoryName:'Right', score:.9}];
const rest = {landmarks:[pose(.2,false), pose(.7,false)], handedness:[left,right]};
const strike = {landmarks:[pose(.2,true), pose(.7,false)], handedness:[left,right]};
const occlusion = {landmarks:[strike.landmarks[0]], handedness:[right]};
const sequence = [rest, strike, occlusion, strike, rest, rest, rest];
const cycles = 1000, frames = cycles * sequence.length;
const measure = process.threadCpuUsage?.bind(process) ?? process.cpuUsage.bind(process);

function run() {
  const tracker = new HandTracker(), piano = new GesturePiano();
  let current, now = 0, on = 0, off = 0;
  tracker.landmarker = {detectForVideo: () => current};
  const start = measure();
  for (let i = 0; i < cycles; i++) {
    for (current of sequence) {
      const hands = tracker.detect(null, now).hands.map(h => ({id:h.hand, landmarks:h.landmarks, score:h.score}));
      for (const e of piano.update(hands, now, settings)) e.down ? on++ : off++;
      now += 40;
    }
  }
  const {user,system} = measure(start);
  return {on,off,usPerFrame:(user+system)/frames};
}

run();
const trials = Array.from({length:7}, run);
for (const t of trials) {
  assert.equal(t.on, 5 * cycles);
  assert.equal(t.off, t.on);
}
const values = trials.map(t => t.usPerFrame).sort((a,b) => a-b);
console.log(JSON.stringify({node:process.version, source:'synthetic landmarks, no inference, no audio',
  trials:trials.length, framesPerTrial:frames, expectedAttacks:5*cycles, attacks:trials[0].on, releases:trials[0].off,
  cpu:process.threadCpuUsage ? 'thread' : 'process', medianUsPerFrame:+values[3].toFixed(3)}, null, 2));
