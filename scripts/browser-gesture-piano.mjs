import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { softwareCompositor } from './qa-software-compositor.mjs';
const options = softwareCompositor();
options.args.push('--autoplay-policy=no-user-gesture-required');
const browser = await chromium.launch(options);
try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('http://127.0.0.1:4173/?smoke=1');
    // The harp's Start also prompts for a camera. Start audio in ball mode
    // so the synthetic signal path never depends on a real permission grant.
    await page.locator('#mode-ball').click();
    await page.locator('#start-button').click();
    await page.waitForFunction(() => document.querySelector('#start-button').textContent.includes('声音已启动'));
    await page.locator('#mode-piano').click();
    const signal = page.locator('[data-p=gesture]');
    if (!await signal.isVisible())
        await page.locator('[data-p=drawer]').click();
    await signal.check();
    await page.locator('[data-p=range]').selectOption('60,71');
    const close = page.locator('.piano-drawer-close');
    if (await close.isVisible())
        await close.click();
    const root = page.locator('.piano-studio');
    const guide = page.locator('[data-p=guide]');
    await guide.click();
    assert.equal(await root.getAttribute('data-gesture-calibration'), 'align');
    await page.keyboard.press('Escape');
    assert.equal(await root.getAttribute('data-gesture-calibration'), 'idle', 'Escape dismisses alignment without capturing a pose');
    const frame = z => ['left', 'right'].map((id, j) => { const landmarks = Array.from({ length: 21 }, (_, i) => ({ x: .2 + j * .35 + Math.floor(i / 4) * .04, y: i === 0 ? .85 : i === 9 ? .65 : .75, z: [4, 8, 12, 16, 20].includes(i) ? z : 0 })); return { id, index: landmarks[8], thumb: landmarks[4], middle: landmarks[12], palm: landmarks[9], pinch: 1, menuRatio: 1, landmarks, score: 1 }; });
    await mkdir('screenshots', { recursive: true });
    const canvas = page.locator('#vj-canvas');
    await canvas.screenshot({ path: 'screenshots/piano-v134-before.png' });
    await page.locator('[data-p=calibrate]').click();
    const result = await page.evaluate(([a, b]) => {
        const now = performance.now();
        const replay = window.__airHarpTest.pianoGestureReplay, root = document.querySelector('.piano-studio');
        const states = [];
        let premature = 0;
        for (let i = 6; i > 0; i--) {
            replay(a, now - i * 40);
            states.push(root.dataset.gestureCalibration);
            premature += root.querySelectorAll('.piano-keys button.on').length;
        }
        replay(b, now);
        return { states, premature, held: root.querySelectorAll('.piano-keys button.on').length, points: root.dataset.gesturePoints, source: root.dataset.gestureSource };
    }, [frame(0), frame(.18)]);
    assert.deepEqual(result.states, ['collecting', 'collecting', 'collecting', 'collecting', 'ready', 'ready']);
    assert.equal(result.premature, 0, 'No note may be played during calibration');
    assert.equal(result.points, '42');
    assert.equal(result.source, 'test');
    assert.ok(result.held > 1, 'polyphonic input drives real piano panel');
    const sizing = await canvas.evaluate(c => ({ w: c.width, h: c.height, css: c.getBoundingClientRect().width }));
    assert.ok(sizing.w >= Math.floor(sizing.css), 'piano backing resolution must not fall below CSS width');
    await page.locator('.piano-keys button[data-midi="60"]').scrollIntoViewIfNeeded();
    const box = await page.locator('.piano-keys button[data-midi="60"]').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height * .85);
    await page.mouse.down();
    try {
        await page.waitForFunction(() => document.querySelector('.piano-keys button[data-midi="60"]').classList.contains('on'));
        await canvas.screenshot({ path: 'screenshots/piano-v134-after.png' });
    }
    finally {
        await page.mouse.up();
    }
    await page.waitForFunction(() => document.querySelectorAll('.piano-keys button.on').length === 0, {}, { timeout: 10000 });
    assert.equal(await page.locator('.piano-keys button.on').count(), 0, 'stale camera releases notes');
    assert.deepEqual(errors, []);
    console.log('Synthetic landmarks drove polyphonic piano UI and stale-frame release; not hardware camera validation');
}
finally {
    await browser.close();
}
