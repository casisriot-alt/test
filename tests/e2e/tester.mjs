// End-to-end test of the "Test" app: pick a gesture, do it (fake camera with
// real hands), see it recognised, and copy the trace.
//
// Requirements: Playwright with Chromium, ffmpeg. Usage: node tests/e2e/tester.mjs

import assert from 'node:assert/strict';
import { execFileSync, execSync, spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const out = process.env.E2E_OUT || mkdtempSync(join(tmpdir(), 'gesto-tester-'));
const port = 8000 + Math.floor(Math.random() * 900);
const hands = (name) => join(root, 'tests/fixtures/hands', name);

function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try {
    return require('playwright');
  } catch {
    return createRequire(join(execSync('npm root -g').toString().trim(), 'noop.js'))('playwright');
  }
}

function ffmpeg(file, seconds, inputs, filter) {
  execFileSync('ffmpeg', [
    '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=white:s=640x480:r=30:d=${seconds}`,
    ...inputs.flatMap((i) => ['-loop', '1', '-framerate', '30', '-i', i]),
    '-filter_complex', filter, '-t', String(seconds), '-r', '30', file,
  ]);
  return file;
}

// A finger pointing to the user's right (the selfie camera is mirrored).
const pointing = ffmpeg(join(out, 'pointing.y4m'), 2, [hands('pointing_up_ccw.jpg')], '[0][1]overlay=x=132:y=61,format=yuv420p');
// Two real hands joined for 1.5 s, then apart (see zoom.mjs).
const x = (from, to) => `'if(lt(t,1.5),${from},if(lt(t,1.9),${from}+(t-1.5)/0.4*(${to}-${from}),${to}))'`;
const twoHands = ffmpeg(join(out, 'two-hands.y4m'), 4, [hands('right_hands.jpg')],
  `[1]scale=432:229,split[a][b];[a]crop=204:229:0:0[l];[b]crop=204:229:228:0[r];[0][l]overlay=x=${x(104, 4)}:y=125[bg];[bg][r]overlay=x=${x(332, 432)}:y=125,format=yuv420p`);

const server = spawn(process.execPath, [join(root, 'scripts/serve.mjs'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 500));
const { chromium, devices } = loadPlaywright();
const results = [];

async function withCamera(video, fn) {
  const browser = await chromium.launch({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`],
  });
  try {
    const context = await browser.newContext({ ...devices['Pixel 7'], permissions: ['camera', 'clipboard-read', 'clipboard-write'] });
    await context.addInitScript(() => localStorage.setItem('gesto.settings.v1', JSON.stringify({ gpu: false, app: 'test' })));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://localhost:${port}/?nosw`);
    await page.waitForFunction(() => window.gesto);
    await page.click('#btn-start');
    await page.waitForFunction(() => window.gesto.controller.status === 'running', null, { timeout: 60000 });
    await fn(page);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

const result = (page) => page.evaluate(() => {
  const el = document.querySelector('.view.active [data-ref="result"]');
  return { kind: el.dataset.kind, text: el.textContent };
});

let failed = false;
try {
  await withCamera(pointing, async (page) => {
    await page.selectOption('.view.active [data-ref="picker"]', 'point_right');
    assert.equal(await page.evaluate(() => window.gesto.engine.options.zoom.enabled), false, 'no zoom while testing pointing');
    await page.waitForFunction(() => document.querySelector('[data-ref="result"]').dataset.kind === 'ok', null, { timeout: 20000 });
    const meters = await page.$$eval('[data-ref="meters"] li', (li) => li.map((l) => l.textContent));
    console.log('point_right:', (await result(page)).text, '|', meters.join(' | '));
    assert.ok(meters.some((m) => m.includes('Inclinazione')), 'shows the angle of the finger');
    await page.screenshot({ path: join(out, 'tester-point.png') });

    // Now the wrong side: the same finger is "pointing right", not left.
    await page.selectOption('.view.active [data-ref="picker"]', 'point_left');
    await page.waitForFunction(() => document.querySelector('[data-ref="why"]').textContent.includes('dall\'altra parte'), null, { timeout: 10000 });
    await page.waitForFunction(() => document.querySelector('[data-ref="result"]').dataset.kind === 'other', null, { timeout: 10000 });
    console.log('point_left with a finger pointing right:', (await result(page)).text);

    await page.click('.view.active [data-act="copy"]');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(copied.includes('Indica a sinistra') && copied.includes('indice=') && copied.includes('>> GESTO point_right'), 'the trace has frames and gestures');
    console.log(`trace: ${copied.split('\n').length} lines, e.g. "${copied.split('\n').find((l) => l.includes('indice='))}"`);
    results.push('ok   pointing: recognised, the wrong side is explained, the trace is copied');
  });

  await withCamera(twoHands, async (page) => {
    await page.selectOption('.view.active [data-ref="picker"]', 'zoom_in_2');
    assert.equal(await page.evaluate(() => window.gesto.engine.options.zoom.enabled), true, 'zoom on while testing zoom');
    assert.equal(await page.evaluate(() => window.gesto.controller.maxHands), 2);
    await page.waitForFunction(() => document.querySelector('[data-ref="result"]').dataset.kind === 'ok', null, { timeout: 20000 });
    const meters = await page.$$eval('[data-ref="meters"] li', (li) => li.map((l) => l.textContent));
    console.log('zoom_in_2:', (await result(page)).text, '|', meters.join(' | '));
    await page.screenshot({ path: join(out, 'tester-zoom2.png') });
    results.push('ok   two-hand zoom: recognised in the Test app');
  });
} catch (err) {
  failed = true;
  console.error('FAIL', err.message);
} finally {
  server.kill();
  console.log(results.join('\n'));
  console.log(`screenshots: ${out}`);
}
process.exit(failed ? 1 : 0);
