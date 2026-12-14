// Run against the production build (npm run preview -- --host 127.0.0.1).
// node --experimental-strip-types scripts/browser-workstation-v136.mjs
// Optional AIRHARP_ENGINES=webkit-desktop,webkit for extra desktop WebKit coverage.
// No test-mode URL, injected tracks, camera permissions, or fake audio engines.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium, devices, webkit } from 'playwright';
import { readPianoMidi, writePianoMidi } from '../src/piano-model.ts';

const url = new URL(process.env.AIRHARP_BASE_URL ?? 'http://127.0.0.1:4173/');
url.searchParams.set('studio', 'piano');
const output = process.env.AIRHARP_EVIDENCE ?? 'screenshots';
await mkdir(output, {recursive: true});
const report = { tests: [], limitation: 'Browser engines only; not physical iPhone/Mac, camera accuracy, or speaker latency.' };
const modes = ['harp', 'synth', 'ball', 'rhythm', 'anatomy', 'draw', 'piano', 'vj', 'sound', 'library'];
const stage = (result, step) => { result.steps.push(step); console.log(result.engine, step); };
const selector = key => '.piano-studio [data-p="' + key + '"]';

async function exercise(page, result, touch) {
  const pick = key => page.locator(selector(key));
  const keys = page.locator('.piano-keys button[data-midi]');
  const key = midi => page.locator('.piano-keys button[data-midi="' + midi + '"]');
  const focus = page.locator('.vj-studio.piano-focus');
  const waitFor = (name, text) => page.waitForFunction(([s, text]) =>
    document.querySelector(s).textContent.includes(text), [selector(name), text]);
  const lights = expected => page.waitForFunction(notes => {
    const actual = [...document.querySelectorAll('.piano-keys button.on')].map(b => Number(b.dataset.midi));
    return actual.length === notes.length && notes.every((n, i) => actual[i] === n);
  }, expected);
  const closeDrawer = async () => {
    const close = page.locator('.piano-drawer-close');
    if (await close.isVisible()) await close.click();
  };
  async function reveal(name) {
    const control = pick(name);
    if (await control.isVisible()) return;
    const summary = page.locator('.piano-drawer details:not([open])').filter({has: page.locator('[data-p="'+name+'"]')}).locator('summary');
    if (!await summary.first().isVisible()) await pick('drawer').click();
    if (await summary.first().isVisible()) await summary.first().click();
    await control.waitFor({state:'visible'});
  }
  async function downloadedNotes() {
    await reveal('midi');
    const [file] = await Promise.all([page.waitForEvent('download'), pick('midi').click()]);
    assert.match(file.suggestedFilename(), /\.midi?$/i);
    const bytes = await readFile(await file.path());
    assert.equal(bytes.toString('ascii', 0, 4), 'MThd');
    const notes = readPianoMidi(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    assert.ok(notes.length && notes.every(n => n.duration > 0 && n.velocity > 0 && n.velocity <= 1));
    return notes.map(n => n.midi);
  }

  await page.goto(url.toString(), {waitUntil:'domcontentloaded'});
  await pick('record').waitFor({state:'visible'});
  assert.equal(await pick('gesture').isChecked(), false);
  const inventory = await page.evaluate(names => names.filter(n => !document.getElementById('mode-' + n)), modes);
  assert.deepEqual(inventory, [], 'Missing pre-existing mode entry');
  stage(result, 'Direct entry, gestures off, ten legacy mode entries present');
  await reveal('range');
  await pick('range').selectOption('21,108');
  const pitches = await keys.evaluateAll(items => items.map(k => Number(k.dataset.midi)));
  assert.deepEqual(pitches, Array.from({length:88}, (_, i) => i + 21));
  assert.equal(await page.locator('.piano-keys button.black').count(), 36);
  await pick('range').selectOption('60,71');
  assert.equal(await keys.count(), 12);
  await closeDrawer();
  stage(result, '88 key A0–C8 inventory and central octave selection');

  if (touch) {
    await page.setViewportSize({width:844, height:390});
    await focus.waitFor({state:'visible'});
    await page.waitForFunction(() => {
      const rect = document.querySelector('.piano-keys').getBoundingClientRect();
      return rect.top >= -1 && rect.bottom <= innerHeight + 1 && rect.height > 50;
    });
    assert.equal(await pick('range').inputValue(), '60,71');
    await pick('record').tap();
    await waitFor('record', '结束录制');
    for (const midi of [60, 61, 64]) {
      const box = await key(midi).boundingBox();
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height * .8);
    }
    await pick('record').tap();
    await waitFor('status', '录音 3 个音符');
    await lights([]);
    await page.screenshot({path:output+'/v136-touch.png', scale:'css'});
    stage(result, 'WebKit portrait → landscape, all keys in view, three taps recorded and released');
    return;
  }

  await pick('anatomy').click();
  await pick('record').click();
  await waitFor('record', '结束录制');
  // Physical-key mapping must remain playable while the record button has focus.
  // Observe the note onset before the next slow software-rendered frame can replace it.
  const pcm = page.waitForFunction(s => {
    const label = document.querySelector(s).textContent;
    const match = /RMS ([-.0-9]+) dBFS/.exec(label);
    return label.includes('C4') && match && Number(match[1]) > -85 && label;
  }, selector('analysis-label'));
  const [reading] = await Promise.all([pcm, page.keyboard.down('a').then(() => lights([60]))]);
  result.pcm = await reading.jsonValue();
  await page.keyboard.down('w');
  await lights([60,61]);
  await page.keyboard.up('a');
  await lights([61]);
  await page.keyboard.up('w');
  await lights([]);
  await pick('record').click();
  await waitFor('status', '录音 2 个音符');
  await pick('performance').click();
  result.recorded = await downloadedNotes();
  assert.deepEqual(result.recorded, [60, 61]);
  stage(result, 'Live C4 PCM, A + W chord, independent releases, downloaded MIDI pitches');
  const score = writePianoMidi([{midi:64, at:.3, duration:1, velocity:.7, hand:'right'}]);
  await pick('file').setInputFiles({name:'other.mid', mimeType:'audio/midi', buffer:Buffer.from(score)});
  await waitFor('status', '已导入 1 个音符');
  result.imported = await downloadedNotes();
  assert.deepEqual(result.imported, [64], 'Import must become export source');
  await closeDrawer();
  stage(result, 'Different MIDI import takes priority over previous recording');
  await pick('teaching').click();
  await reveal('wait-note');
  await pick('wait-note').check();
  await closeDrawer();
  await pick('practice').click();
  await waitFor('metrics', '命中 0/1');
  await page.waitForFunction(s => Number(document.querySelector(s).value) >= .29, selector('position'));
  await page.keyboard.press('d');
  await waitFor('metrics', '命中 1/1');
  result.practice = await pick('metrics').textContent();
  await pick('stop').click();
  await reveal('take');
  await pick('take').click();
  assert.deepEqual(await downloadedNotes(), result.recorded);
  await closeDrawer();
  await pick('play').click();
  await waitFor('status', '自动演奏');
  await page.waitForFunction(s => Number(document.querySelector(s).value) > 0, selector('position'));
  await pick('stop').click();
  await lights([]);
  stage(result, 'Wait-for-note practice hit, original take reloaded, transport advances');
  await page.screenshot({path:output+'/v136-desktop.png', scale:'css'});
  await page.locator('#vj-close').click();
  await page.locator('a[data-studio="piano"]').click();
  await pick('record').waitFor({state:'visible'});
  stage(result, 'Exit to the legacy studio and return');
}

const engines = process.env.AIRHARP_ENGINES?.split(',') ?? ['chromium','webkit'];
for (const name of engines) {
  assert.ok(['chromium','webkit','webkit-desktop'].includes(name));
  const touch = name === 'webkit';
  const browser = name.startsWith('webkit') ? await webkit.launch() : await chromium.launch({
    executablePath:process.env.CHROMIUM_PATH || undefined,
    args:['--in-process-gpu','--no-zygote','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']
  });
  const result = {engine:name, version:browser.version(), steps:[], errors:[]};
  report.tests.push(result);
  try {
    const page = await browser.newPage(touch ? devices['iPhone 14'] : {viewport:{width:1280,height:900}});
    page.setDefaultTimeout(35_000);
    page.on('pageerror', error => result.errors.push(error.message));
    await exercise(page, result, touch);
    assert.deepEqual(result.errors, []);
    result.passed = true;
  } finally {
    await browser.close();
    await writeFile(output+'/workstation-v136.json', JSON.stringify(report, null, 2)+'\n');
  }
}
console.log(report.limitation);
