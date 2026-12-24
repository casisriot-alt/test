// End-to-end test of the sideways pointing gestures, on the real pipeline
// (fake camera -> MediaPipe -> engine -> app). The video shows a real index
// finger pointing to the user's right, then no hand, then pointing to the
// user's left: the gallery must go forward and then back.
//
// Requirements: Playwright with Chromium, ffmpeg. Usage: node tests/e2e/pointing.mjs

import assert from 'node:assert/strict';
import { execFileSync, execSync, spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const out = process.env.E2E_OUT || mkdtempSync(join(tmpdir(), 'gesto-point-'));
const port = 8000 + Math.floor(Math.random() * 900);

function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try {
    return require('playwright');
  } catch {
    return createRequire(join(execSync('npm root -g').toString().trim(), 'noop.js'))('playwright');
  }
}

// The selfie camera is mirrored: a finger pointing to the left of the image
// (pointing_up_ccw.jpg) points to the user's right.
const video = join(out, 'pointing.y4m');
const hand = (name) => ['-loop', '1', '-framerate', '30', '-i', join(root, 'tests/fixtures/hands', name)];
execFileSync('ffmpeg', [
  '-loglevel', 'error', '-y',
  '-f', 'lavfi', '-i', 'color=white:s=640x480:r=30:d=6',
  ...hand('pointing_up_ccw.jpg'),
  ...hand('pointing_up_cw.jpg'),
  '-filter_complex',
  "[0][1]overlay=x=132:y=61:enable='between(t,0,2.5)'[a];[a][2]overlay=x=132:y=61:enable='between(t,3.2,5.7)',format=yuv420p",
  '-t', '6', '-r', '30', video,
]);

const server = spawn(process.execPath, [join(root, 'scripts/serve.mjs'), String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 500));
const { chromium, devices } = loadPlaywright();
const browser = await chromium.launch({
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`],
});

let failed = false;
try {
  const context = await browser.newContext({ ...devices['Pixel 7'], permissions: ['camera'] });
  // Headless Chromium has no real GPU: the CPU delegate is much faster there.
  await context.addInitScript(() => localStorage.setItem('gesto.settings.v1', JSON.stringify({ gpu: false, app: 'galleria' })));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${port}/?nosw`);
  await page.waitForFunction(() => window.gesto);
  await page.evaluate(() => {
    window.__log = [];
    const gallery = () => window.gesto.apps.find((a) => a.id === 'galleria');
    window.gesto.controller.on('gesture', (g) => window.__log.push({ id: g.id, repeat: g.repeat, index: gallery().index }));
    window.gesto.controller.on('pose', ({ pose }) => window.__log.push({ pose }));
  });
  await page.click('#btn-start');
  await page.waitForFunction(() => window.gesto.controller.status === 'running', null, { timeout: 60000 });

  const waitFor = (pred, timeout = 20000) =>
    page.waitForFunction(new Function(`return window.__log.some(${pred})`), null, { timeout });

  await waitFor("(e) => e.id === 'point_right'");
  await page.waitForTimeout(150);
  await page.screenshot({ path: join(out, 'point-right.png') });
  await waitFor("(e) => e.id === 'point_left'");
  await page.waitForTimeout(150);
  await page.screenshot({ path: join(out, 'point-left.png') });
  await waitFor("(e) => e.pose === 'none'");

  const log = await page.evaluate(() => window.__log);
  const poses = log.filter((e) => e.pose).map((e) => e.pose);
  console.log('poses:', [...new Set(poses)].join(', '));
  console.log('gestures:', log.filter((e) => e.id).map((e) => `${e.id}${e.repeat ? '(r)' : ''}→${e.index}`).join(', '));

  // The app reacts before this listener: each entry has the photo shown after the gesture.
  const gestures = log.filter((e) => e.id);
  const rights = gestures.filter((e) => e.id === 'point_right');
  const left = gestures.find((e) => e.id === 'point_left');
  assert.equal(rights[0].repeat, false);
  assert.equal(rights[0].index, 1, 'pointing right: next photo');
  assert.ok(rights.length >= 2 && rights.slice(1).every((e) => e.repeat), 'keeps going while pointing');
  assert.equal(rights.at(-1).index, rights.length, 'one photo per repetition');
  assert.equal(gestures[gestures.indexOf(left) - 1]?.id, 'point_right');
  assert.equal(left.index, rights.at(-1).index - 1, 'pointing left: previous photo');
  assert.ok(!gestures.some((e) => e.id === 'hold_point'), 'pointing sideways is not "hold_point"');
  assert.ok(!gestures.some((e) => e.id.startsWith('swipe')), 'no swipes from a still finger');
  assert.deepEqual(errors, []);
  console.log(`ok   pointing right and left drive the gallery (screenshots in ${out})`);
} catch (err) {
  failed = true;
  console.error('FAIL', err.message);
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
