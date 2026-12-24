import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POINT_SIDE, analyzeHand, classifyFeatures, fusePose, pointDirection } from '../../src/core/classifier.js';
import { allFixtureHands, fixtureHand, makePinch } from './helpers.mjs';

const EXPECTED = {
  'fist.jpg': 'fist',
  'left_hands.jpg': 'open_palm',
  'pointing_left.jpg': 'point',
  'pointing_up.jpg': 'point',
  'pointing_up_ccw.jpg': 'point',
  'pointing_up_cw.jpg': 'point',
  'pointing_up_rotated.jpg': 'point',
  'right_hands.jpg': 'open_palm',
  'right_hands_rotated.jpg': 'open_palm',
  'thumb_up.jpg': 'thumb_up',
  'victory.jpg': 'victory',
};

const classify = (h) => classifyFeatures(analyzeHand(h.landmarks, h.world, h.width / h.height));

test('classifies every real hand of the fixtures', () => {
  for (const h of allFixtureHands()) {
    assert.equal(classify(h), EXPECTED[h.name], `${h.name}#${h.index}`);
  }
});

test('is rotation invariant (hands upside down)', () => {
  const flip = (h) => ({
    ...h,
    landmarks: h.landmarks.map(([x, y, z]) => [x, 1 - y, z]),
    world: h.world.map(([x, y, z]) => [x, -y, z]),
  });
  for (const h of allFixtureHands()) {
    const expected = EXPECTED[h.name] === 'thumb_up' ? 'thumb_down' : EXPECTED[h.name];
    assert.equal(classify(flip(h)), expected, `${h.name}#${h.index} flipped`);
  }
});

test('works without world landmarks (image coordinates only)', () => {
  for (const h of allFixtureHands()) {
    assert.equal(classify({ ...h, world: null }), EXPECTED[h.name], `${h.name}#${h.index}`);
  }
});

test('pinch ratio is small for a pinch and large otherwise', () => {
  const palm = fixtureHand('right_hands.jpg');
  const a = analyzeHand(palm.landmarks, palm.world);
  const b = analyzeHand(makePinch(palm).landmarks, makePinch(palm).world);
  assert.ok(a.pinchRatio > 0.5, `open hand ratio ${a.pinchRatio}`);
  assert.ok(b.pinchRatio < 0.2, `pinch ratio ${b.pinchRatio}`);
  const fist = fixtureHand('fist.jpg');
  assert.ok(analyzeHand(fist.landmarks, fist.world).indexReach < 0.95, 'a fist is not a pinch');
});

test('fusion prefers the confident model, falls back to geometry', () => {
  assert.equal(fusePose('none', 'Thumb_Up', 0.9), 'thumb_up');
  assert.equal(fusePose('open_palm', 'None', 0.9), 'open_palm');
  assert.equal(fusePose('none', 'Victory', 0.55), 'victory');
  assert.equal(fusePose('none', 'Victory', 0.3), 'none');
  assert.equal(fusePose('fist', 'Open_Palm', 0.95, 'geometric'), 'fist');
  assert.equal(fusePose('fist', 'None', 0.95, 'model'), 'none');
});

/** Rotates a hand in the image plane around the wrist (degrees, clockwise on screen). */
function rotate(h, deg) {
  const a = (deg * Math.PI) / 180;
  const aspect = h.width / h.height;
  const [cx, cy] = h.landmarks[0];
  const turn = ([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  return {
    ...h,
    landmarks: h.landmarks.map(([x, y, z]) => {
      const [rx, ry] = turn([(x - cx) * aspect, y - cy]);
      return [cx + rx / aspect, cy + ry, z];
    }),
    world: h.world.map(([x, y, z]) => [...turn([x, y]), z]),
  };
}

const features = (h) => analyzeHand(h.landmarks, h.world, h.width / h.height);

test('tells where a pointing finger points (image and user point of view)', () => {
  // Directions in the image; the selfie camera is mirrored, so for the user they swap.
  const IMAGE_SIDE = {
    'pointing_up.jpg': null,
    'pointing_up_rotated.jpg': 'right',
    'pointing_up_cw.jpg': 'right',
    'pointing_up_ccw.jpg': 'left',
    'pointing_left.jpg': 'left',
  };
  const swap = { left: 'right', right: 'left' };
  for (const [name, side] of Object.entries(IMAGE_SIDE)) {
    const f = features(fixtureHand(name));
    assert.equal(pointDirection(f), side, `${name} (rear camera)`);
    assert.equal(pointDirection(f, { mirror: true }), side ? swap[side] : null, `${name} (front camera)`);
  }
});

test('pointing direction: tolerance on the angle, hysteresis, finger towards the camera', () => {
  const up = fixtureHand('pointing_up.jpg');
  // Finger pointing up, turned clockwise by 90° = pointing right (rear camera).
  for (const tilt of [-30, -15, 0, 15, 30]) {
    const f = features(rotate(up, 90 + tilt));
    assert.equal(classifyFeatures(f), 'point', `tilt ${tilt}`);
    assert.equal(pointDirection(f), 'right', `tilt ${tilt}`);
    assert.equal(pointDirection(features(rotate(up, -90 + tilt))), 'left', `tilt ${tilt}`);
  }
  // Diagonal (45° from the horizontal): not a side yet, but it stays one if it already was.
  const diagonal = features(rotate(up, 45));
  assert.equal(pointDirection(diagonal), null);
  assert.equal(pointDirection(diagonal, { previous: 'right' }), 'right');
  assert.equal(pointDirection(features(rotate(up, 30)), { previous: 'right' }), null, 'clearly up again');
  // A finger that looks very short on screen points at the camera: no direction.
  const f = features(rotate(up, 90));
  assert.equal(pointDirection({ ...f, indexLength: POINT_SIDE.minLength * 0.8 }), null);
});
