import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GestureEngine } from '../../src/core/engine.js';
import { ZoomStroke } from '../../src/core/zoom.js';
import { fixtureHand, frame, makePinch, record } from './helpers.mjs';

const STEP = 33; // ~30 fps
const palm = fixtureHand('right_hands.jpg', 0);
const pinch = makePinch(palm);

/** Landmarks between two poses of the same hand (k = 0 → a, 1 → b). */
function blend(a, b, k) {
  const mix = (p, q) => p.map((v, i) => v.map((c, j) => c + (q[i][j] - c) * k));
  return { ...a, landmarks: mix(a.landmarks, b.landmarks), world: mix(a.world, b.world), gesture: 'None', score: 0.5 };
}

const still = (hand, t0, ms) => Array.from({ length: Math.round(ms / STEP) + 1 }, (_, i) => frame(t0 + i * STEP, hand));
/** From hand a to hand b in `ms`. */
const move = (a, b, t0, ms) => {
  const n = Math.round(ms / STEP);
  return Array.from({ length: n }, (_, i) => frame(t0 + (i + 1) * STEP, blend(a, b, (i + 1) / n)));
};
/** A sequence of [hand, ms] (still) or [from, to, ms] (movement), one after the other. */
function script(...parts) {
  const frames = [];
  let t = 0;
  for (const p of parts) {
    const chunk = p.length === 2 ? still(p[0], t, p[1]) : move(p[0], p[1], t, p[2]);
    frames.push(...chunk);
    t = chunk.at(-1).timestamp + STEP;
  }
  return frames;
}

const zoomEngine = () => new GestureEngine({ zoom: { enabled: true } });
const run = (engine, frames) => frames.forEach((f) => engine.process(f));
const ids = (events) => events.filter((e) => e.type === 'gesture').map((e) => e.id);

test('closing thumb and index (a circle) zooms out, and that pinch is not a click', () => {
  const engine = zoomEngine();
  const events = record(engine);
  const progress = [];
  engine.addEventListener('zoomprogress', (e) => progress.push(e.detail));
  run(engine, script([palm, 400], [palm, pinch, 200], [pinch, 300], [pinch, palm, 150], [palm, 300]));
  assert.deepEqual(ids(events), ['zoom_out']);
  const zoom = events.find((e) => e.id === 'zoom_out');
  assert.equal(zoom.hands, 1);
  assert.ok(zoom.x >= 0 && zoom.x <= 1 && zoom.y >= 0 && zoom.y <= 1);
  assert.ok(progress.some((p) => p.direction === 'out' && p.progress > 0.3 && p.progress < 1), 'reports the progress');
});

test('starting with thumb and index touching and opening them zooms in', () => {
  const engine = zoomEngine();
  const events = record(engine);
  run(engine, script([pinch, 800], [pinch, palm, 200], [palm, 300]));
  assert.deepEqual(ids(events), ['zoom_in']);
});

test('a quick pinch while the hand was not still is still a click', () => {
  const engine = zoomEngine();
  const events = record(engine);
  // The hand has just appeared: the open fingers were not held long enough to arm a zoom.
  run(engine, script([palm, 150], [pinch, 150], [palm, 300]));
  assert.deepEqual(ids(events), ['tap']);
});

test('with zoom off (default) the same movement is a click, not a zoom', () => {
  const engine = new GestureEngine();
  const events = record(engine);
  run(engine, script([palm, 400], [pinch, 200], [palm, 300]));
  assert.deepEqual(ids(events), ['tap']);
});

test('the way back after a zoom is ignored, so zooms can be repeated', () => {
  const out = zoomEngine();
  const e1 = record(out);
  // Zoom out, reopen at once (not a zoom in), hold open, zoom out again.
  run(out, script([palm, 400], [palm, pinch, 200], [pinch, 200], [pinch, palm, 200], [palm, 400], [palm, pinch, 200], [pinch, 200]));
  assert.deepEqual(ids(e1), ['zoom_out', 'zoom_out']);

  const inn = zoomEngine();
  const e2 = record(inn);
  // Zoom in, close again at once (not a zoom out), hold closed, zoom in again.
  run(inn, script([pinch, 700], [pinch, palm, 200], [palm, 100], [palm, pinch, 200], [pinch, 700], [pinch, palm, 200], [palm, 200]));
  assert.deepEqual(ids(e2), ['zoom_in', 'zoom_in']);
});

test('no "hold" fires right after a zoom, while the hand stays still', () => {
  const engine = zoomEngine();
  const events = record(engine);
  run(engine, script([pinch, 800], [pinch, palm, 200], [palm, 1300]));
  assert.deepEqual(ids(events), ['zoom_in']);
});

test('a hand that opens very slowly (relaxing) does not zoom', () => {
  const engine = zoomEngine();
  const events = record(engine);
  run(engine, script([pinch, 800], [pinch, palm, 5000], [palm, 200]));
  assert.deepEqual(ids(events).filter((id) => id.startsWith('zoom')), []);
});

// --- two hands -------------------------------------------------------------
// The two hands of right_hands.jpg almost touch: "joined". Moving each one
// sideways by 0.16 of the frame takes them apart.
const left = fixtureHand('right_hands.jpg', 1);
const right = fixtureHand('right_hands.jpg', 0);
function twoHands(t, spread) {
  const f = frame(t, right, { dx: spread });
  f.hands.push({ ...frame(t, left, { dx: -spread }).hands[0] });
  return f;
}
function spreadScript(...parts) {
  const frames = [];
  let t = 0;
  for (const [from, to, ms] of parts) {
    const n = Math.round(ms / STEP);
    for (let i = 0; i <= n; i++) frames.push(twoHands(t + i * STEP, from + ((to - from) * i) / n));
    t += (n + 1) * STEP;
  }
  return frames;
}

test('two hands joined, then moved apart: zoom in (and not a swipe)', () => {
  const engine = zoomEngine();
  const events = record(engine);
  run(engine, spreadScript([0, 0, 300], [0, 0.16, 400], [0.16, 0.16, 300]));
  assert.deepEqual(ids(events), ['zoom_in']);
  assert.equal(events.find((e) => e.id === 'zoom_in').hands, 2);
});

test('two hands apart, then brought together: zoom out; the way back is ignored', () => {
  const engine = zoomEngine();
  const events = record(engine);
  run(engine, spreadScript([0.16, 0.16, 400], [0.16, 0, 400], [0, 0, 100], [0, 0.16, 400], [0.16, 0.16, 300]));
  assert.deepEqual(ids(events), ['zoom_out']);
});

test('two open hands kept still are not a "hold"', () => {
  const engine = zoomEngine();
  const events = record(engine);
  run(engine, spreadScript([0.16, 0.16, 2000]));
  assert.deepEqual(ids(events), []);
});

test('a hand lost for a moment while the hands touch does not cancel the zoom', () => {
  const engine = zoomEngine();
  const events = record(engine);
  const frames = spreadScript([0, 0, 300], [0, 0.16, 400], [0.16, 0.16, 200]);
  // Drop the second hand in 3 frames while the hands are joined.
  for (const i of [4, 5, 6]) frames[i].hands.length = 1;
  run(engine, frames);
  assert.deepEqual(ids(events), ['zoom_in']);
});

test('ZoomStroke: needs the starting position held, and a quick movement', () => {
  const z = new ZoomStroke({ armClosedMs: 300, armOpenMs: 300, strokeMs: 500, returnHoldMs: 1000 });
  const fired = [];
  const feed = (t, state) => z.update(t, state, 0.5).forEach((e) => e.type === 'zoom' && fired.push(`${t}:${e.direction}`));
  feed(0, 'closed');
  feed(100, 'mid'); // held only 100 ms: not armed
  feed(150, 'open');
  assert.deepEqual(fired, []);
  feed(500, 'mid'); // open held 350 ms: arms a zoom out
  feed(700, 'closed');
  assert.deepEqual(fired, ['700:out']);
  feed(1000, 'mid'); // the way back
  feed(1100, 'open');
  assert.deepEqual(fired, ['700:out']);
});
