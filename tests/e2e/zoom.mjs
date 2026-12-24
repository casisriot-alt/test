// End-to-end test of the zoom gestures in the app.
//
//  1. Two hands, real pipeline: the fake camera shows the two real hands of
//     right_hands.jpg joined (thumbs touching), then moving apart, then (when
//     the video loops) joined again: the gallery zooms in, then back out.
//  2. One hand: the camera is paused and the engine is fed with real landmarks
//     whose thumb and index close (zoom out) and open (zoom in); in the
//     Cursore app the same pinch is still a click.
//
// Requirements: Playwright with Chromium, ffmpeg. Usage: node tests/e2e/zoom.mjs

import assert from 'node:assert/strict';
import { execFileSync, execSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const out = process.env.E2E_OUT || mkdtempSync(join(tmpdir(), 'gesto-zoom-'));
const port = 8000 + Math.floor(Math.random() * 900);

function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try {
    return require('playwright');
  } catch {
    return createRequire(join(execSync('npm root -g').toString().trim(), 'noop.js'))('playwright');
  }
}

// right_hands.jpg scaled to 60 % (432×229): left hand = x 0..204, right hand =
// x 228..432. Joined for 1.5 s, apart in 0.4 s (100 px each), apart until 4 s.
// When the video loops the hands are joined again at once (zoom out): staying
// joined longer than the "way back" pause makes the next opening a zoom in.
const video = join(out, 'two-hands.y4m');
const x = (from, to) => `'if(lt(t,1.5),${from},if(lt(t,1.9),${from}+(t-1.5)/0.4*(${to}-${from}),${to}))'`;
execFileSync('ffmpeg', [
  '-loglevel', 'error', '-y',
  '-f', 'lavfi', '-i', 'color=white:s=640x480:r=30:d=4',
  '-loop', '1', '-framerate', '30', '-i', join(root, 'tests/fixtures/hands/right_hands.jpg'),
  '-filter_complex',
  `[1]scale=432:229,split[a][b];[a]crop=204:229:0:0[l];[b]crop=204:229:228:0[r];[0][l]overlay=x=${x(104, 4)}:y=125[bg];[bg][r]overlay=x=${x(332, 432)}:y=125,format=yuv420p`,
  '-t', '4', '-r', '30', video,
]);

const results = [];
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
    window.gesto.controller.on('gesture', (g) => window.__log.push({ id: g.id, hands: g.hands, zoom: gallery().zoom }));
  });
  await page.click('#btn-start');
  await page.waitForFunction(() => window.gesto.controller.status === 'running', null, { timeout: 60000 });
  const waitFor = (pred, timeout = 20000) =>
    page.waitForFunction(new Function(`return window.__log.some(${pred})`), null, { timeout });

  // ---- 1. two hands, real video ------------------------------------------
  assert.equal(await page.evaluate(() => window.gesto.controller.maxHands), 2, 'the gallery follows two hands');
  await waitFor("(e) => e.id === 'zoom_in' && e.hands === 2");
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, 'zoom-two-hands.png') });
  await waitFor("(e) => e.id === 'zoom_out' && e.hands === 2");
  const log = await page.evaluate(() => window.__log);
  console.log('two hands:', log.map((e) => `${e.id}${e.hands ? `/${e.hands}` : ''}→${e.zoom.toFixed(2)}`).join(', '));
  const zin = log.find((e) => e.id === 'zoom_in');
  assert.ok(zin.zoom > 1.5, `zoomed in (${zin.zoom})`);
  const zout = log.find((e) => e.id === 'zoom_out' && log.indexOf(e) > log.indexOf(zin));
  assert.ok(zout.zoom < zin.zoom, 'then out');
  assert.ok(!log.some((e) => e.id.startsWith('swipe')), 'hands moving apart are not a swipe');
  assert.ok(!log.some((e) => e.id.startsWith('hold')), 'two hands kept still are not a "hold"');
  results.push('ok   two real hands: joined then apart = zoom in, together again = zoom out');

  // ---- 2. one hand, synthetic landmarks ----------------------------------
  const fixtures = JSON.parse(readFileSync(join(root, 'tests/fixtures/hands-landmarks.json'), 'utf8'));
  await page.evaluate((fx) => {
    const { controller, engine } = window.gesto;
    controller.pause();
    const base = fx['right_hands.jpg'].hands[1];
    const pinch = (pts) => {
      const p = pts.map((q) => [...q]);
      const tip = p[4];
      const mcp = p[5];
      p[8] = [tip[0] + (mcp[0] - tip[0]) * 0.05, tip[1] + (mcp[1] - tip[1]) * 0.05, tip[2]];
      p[7] = [mcp[0] + (p[8][0] - mcp[0]) * 0.8, mcp[1] + (p[8][1] - mcp[1]) * 0.8, tip[2]];
      p[6] = [mcp[0] + (p[8][0] - mcp[0]) * 0.45, mcp[1] + (p[8][1] - mcp[1]) * 0.45, tip[2]];
      return p;
    };
    const closed = { lm: pinch(base.landmarks), world: pinch(base.world) };
    const mix = (a, b, k) => a.map((p, i) => p.map((c, j) => c + (b[i][j] - c) * k));
    let t = performance.now() + 5000;
    // k = 0 open .. 1 closed; from k0 to k1 in n frames.
    window.__fingers = (k0, k1, n) => {
      for (let i = 1; i <= n; i++) {
        const k = k0 + ((k1 - k0) * i) / n;
        t += 33;
        engine.process({
          timestamp: t, width: 720, height: 382,
          hands: [{ landmarks: mix(base.landmarks, closed.lm, k), world: mix(base.world, closed.world, k), category: 'None', score: 0.5 }],
        });
      }
    };
    window.__log = [];
  }, fixtures);
  const zoomNow = () => page.evaluate(() => window.gesto.apps.find((a) => a.id === 'galleria').zoom);

  const before = await zoomNow();
  await page.evaluate(() => {
    window.__fingers(0, 0, 15); // fingers apart, still for 0.5 s
    window.__fingers(0, 1, 6); // close them: a circle
    window.__fingers(1, 1, 6);
  });
  const afterOut = await zoomNow();
  await page.evaluate(() => {
    window.__fingers(1, 1, 45); // keep them touching for 1.5 s (more than the way back of a zoom out)
    window.__fingers(1, 0, 6); // and open them
    window.__fingers(0, 0, 10);
  });
  const afterIn = await zoomNow();
  const oneHand = await page.evaluate(() => window.__log);
  console.log('one hand:', oneHand.map((e) => `${e.id}→${e.zoom.toFixed(2)}`).join(', '), `(zoom before: ${before.toFixed(2)})`);
  assert.deepEqual(oneHand.map((e) => e.id), ['zoom_out', 'zoom_in']);
  assert.ok(afterOut < before || before === 1, `zoom out (${before} -> ${afterOut})`);
  assert.ok(afterIn > afterOut, `zoom in (${afterOut} -> ${afterIn})`);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, 'zoom-one-hand.png') });
  results.push('ok   one hand: closing thumb and index zooms out, opening them zooms in');

  await page.evaluate(() => {
    window.gesto.switchApp('cursore');
    window.__log = [];
    window.__fingers(0, 0, 15);
    window.__fingers(0, 1, 4);
    window.__fingers(1, 0, 4);
    window.__fingers(0, 0, 10);
  });
  const cursor = await page.evaluate(() => window.__log.map((e) => e.id));
  assert.deepEqual(cursor, ['tap'], `in the Cursore app a pinch is a click (${cursor})`);
  results.push('ok   in the Cursore app the same pinch is still a click');
  assert.deepEqual(errors, []);
} catch (err) {
  failed = true;
  console.error('FAIL', err.message);
} finally {
  await browser.close();
  server.kill();
  console.log(results.join('\n'));
  console.log(`screenshots: ${out}`);
}
process.exit(failed ? 1 : 0);
