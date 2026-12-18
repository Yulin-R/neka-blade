import test from 'node:test';
import assert from 'node:assert/strict';
import { getWandererFrame } from '../src/presentation/wanderer-pixels.js';

function rasterize(runs) {
  const pixels = new Map();
  for (const [x, y, width, color] of runs) {
    for (let dx = 0; dx < width; dx += 1) pixels.set((x + dx) + ',' + y, color);
  }
  return pixels;
}

function bounds(pixels) {
  const points = [...pixels.keys()].map(point => point.split(',').map(Number));
  return {
    left: Math.min(...points.map(([x]) => x)),
    right: Math.max(...points.map(([x]) => x)),
    top: Math.min(...points.map(([, y]) => y)),
    bottom: Math.max(...points.map(([, y]) => y)),
  };
}

test('authored idle frame counts preserve repeated poses before a later distinct pose', async () => {
  const { getWandererFrameCount } = await import('../src/presentation/wanderer-pixels.js');
  assert.equal(typeof getWandererFrameCount, 'function',
    'atlas export needs the authored sequence length rather than pixel repetition');
  const count = getWandererFrameCount('side', 'idle');
  const poses = Array.from({ length: count }, (_, frame) => getWandererFrame('side', 'idle', frame));

  assert.equal(count, 4, 'all four timed idle entries remain available to the atlas');
  assert.deepEqual(poses[0], poses[1], 'the first repeated pose is an intentional hold');
  assert.notDeepEqual(poses[1], poses[2], 'the held pose must not hide the later head movement');
  assert.deepEqual(poses[0], poses[3], 'the return pose remains part of the authored loop');
  assert.equal(getWandererFrame('side', 'idle', count), poses[0], 'the full loop wraps');
  assert.equal(getWandererFrameCount('side', 'walk'), 6);
  assert.equal(getWandererFrameCount('side', 'heavyStrike'), 3);
});

test('third-edition front silhouette retains its compact 41×47 pixel footprint', () => {
  const pixels = rasterize(getWandererFrame('front'));
  const extent = bounds(pixels);

  assert.deepEqual(extent, { left: 11, right: 51, top: 18, bottom: 64 });
  assert.equal(pixels.size, 1005);
  assert.equal(new Set(pixels.values()).size, 15);
  assert.equal(getWandererFrame('front', 'idle', 4), getWandererFrame('front', 'idle', 0),
    'the idle loop wraps without moving its anchor');
});

test('V18 short shoulder mantle replaces the map case without changing the body footprint', () => {
  const pixels = rasterize(getWandererFrame('side'));
  const backPixels = rasterize(getWandererFrame('back'));
  const palette = new Set(pixels.values());

  assert.deepEqual(bounds(pixels), { left: 13, right: 46, top: 17, bottom: 64 });
  assert.deepEqual(bounds(backPixels), { left: 17, right: 57, top: 14, bottom: 64 });
  assert.ok(palette.size <= 14, 'the side view stays within the limited pixel-art palette');

  const ivoryMantlePixels = [...pixels].filter(([point, color]) => {
    const [x, y] = point.split(',').map(Number);
    return x >= 13 && x <= 29 && y >= 35 && y <= 44 && color === 0xe4ddce;
  });
  assert.ok(ivoryMantlePixels.length >= 14,
    'the pale angular shoulder mantle remains visible at native pixel scale');
  const routePixels = [...pixels].filter(([point, color]) => {
    const [x, y] = point.split(',').map(Number);
    return x >= 16 && x <= 23 && y >= 39 && y <= 44 && color === 0x67d8c5;
  });
  assert.ok(routePixels.length >= 2 && routePixels.length <= 5,
    'one short mint route stroke stays secondary to the mantle');

  const sideWaistBand = [...pixels].filter(([point]) => {
    const [x, y] = point.split(',').map(Number);
    return x >= 11 && x <= 26 && y >= 49 && y <= 54;
  });
  assert.equal(sideWaistBand.length, 0, 'the former lower pack body is gone');
  const backWaistBand = [...backPixels].filter(([point]) => {
    const [x, y] = point.split(',').map(Number);
    return x >= 51 && x <= 63 && y >= 49 && y <= 54;
  });
  assert.equal(backWaistBand.length, 0, 'the back view has no horizontal box or pouch below the shoulder');

  const copperPixels = [...pixels].filter(([point, color]) => {
    const [x, y] = point.split(',').map(Number);
    return x >= 18 && x <= 30 && y >= 37 && y <= 44 && color === 0xca7047;
  });
  assert.ok(copperPixels.length >= 3 && copperPixels.length <= 14,
    'a narrow copper shoulder strap fixes the mantle without forming a pack harness');
  const eyePixels = [...pixels].filter(([point, color]) => {
    const [x, y] = point.split(',').map(Number);
    return x >= 41 && x <= 45 && y >= 32 && y <= 33 && color === 0x67d8c5;
  });
  assert.equal(eyePixels.length, 9, 'the mint mask slit keeps a one-pixel forward tip at native scale');
  assert.equal(pixels.get('45,32'), 0x67d8c5, 'the eye tip points toward the front of the profile');
  assert.equal(pixels.get('40,31'), 0x101721, 'a dark socket keeps the brighter eye mark legible');
});

test('the short shoulder mantle stays visible through movement, dodge, heavy strike, and back view', () => {
  for (const [view, action, frame, minX, maxX] of [
    ['side', 'idle', 0, 12, 30],
    ['side', 'walk', 2, 12, 30],
    ['side', 'dodge', 3, 12, 30],
    ['side', 'heavyStrike', 2, 12, 30],
    ['back', 'idle', 0, 42, 63],
    ['back', 'walk', 2, 42, 63],
  ]) {
    const pixels = rasterize(getWandererFrame(view, action, frame));
    const readableMantlePixels = [...pixels].filter(([point, color]) => {
      const [x, y] = point.split(',').map(Number);
      return color === 0xe4ddce && x >= minX && x <= maxX && y >= 38 && y <= 56;
    });
    const readableRoutePixels = [...pixels].filter(([point, color]) => {
      const [x, y] = point.split(',').map(Number);
      return color === 0x67d8c5 && x >= minX && x <= maxX && y >= 38 && y <= 56;
    });
    assert.ok(readableMantlePixels.length >= 5,
      `${view} ${action} frame ${frame} keeps the shoulder mantle visible behind the body`);
    assert.ok(readableRoutePixels.length >= 2,
      `${view} ${action} frame ${frame} keeps its short route mark readable`);
  }
});

test('side and back walk cycles keep their soles grounded and animate six distinct frames', () => {
  for (const view of ['side', 'back']) {
    const frames = Array.from({ length: 6 }, (_, index) => rasterize(getWandererFrame(view, 'walk', index)));
    const signatures = frames.map(frame => JSON.stringify([...frame].sort(([a], [b]) => a.localeCompare(b))));

    assert.equal(new Set(signatures).size, 6, view + ' walk has six different silhouettes');
    assert.ok(frames.every(frame => bounds(frame).bottom === 64), view + ' last foot row rests one pixel above the shared y=65 anchor');
    assert.notDeepEqual(frames[0], frames[3], view + ' alternates support legs');
  }
});

test('side-profile attack and defense poses have distinct body silhouettes', () => {
  const actions = [
    'light1Windup', 'light1Strike', 'light1Recovery',
    'light2Windup', 'light2Strike', 'light2Recovery',
    'heavyWindup', 'heavyStrike', 'heavyRecovery',
    'airWindup', 'airStrike', 'airRecovery',
    'parry', 'dodge', 'hurt',
  ];
  const signatures = actions.map(action => {
    const pixels = rasterize(getWandererFrame('side', action));
    assert.ok(pixels.size > 300, action + ' keeps a full readable body silhouette');
    return JSON.stringify([...pixels].sort(([a], [b]) => a.localeCompare(b)));
  });

  assert.equal(new Set(signatures).size, actions.length,
    'each attack stage and defensive response must visibly change the body silhouette');
});

test('light one strike is animated through grounded body keyframes inside each action phase', () => {
  for (const action of ['light1Windup', 'light1Strike', 'light1Recovery']) {
    const frames = Array.from({ length: 3 }, (_, index) => rasterize(
      getWandererFrame('side', action, index),
    ));
    const signatures = frames.map(frame => JSON.stringify([...frame].sort(([a], [b]) => a.localeCompare(b))));

    assert.equal(new Set(signatures).size, 3, action + ' has three readable body keyframes');
    assert.ok(frames.every(frame => bounds(frame).bottom === 64),
      action + ' keeps the feet on the y=65 root anchor');
    assert.ok(frames.every(frame => frame.size > 300),
      action + ' keeps the full body silhouette visible');
  }
});

test('light two strike carries three grounded body keyframes through its active window', () => {
  const frames = Array.from({ length: 3 }, (_, index) => rasterize(
    getWandererFrame('side', 'light2Strike', index),
  ));
  const signatures = frames.map(frame => JSON.stringify([...frame].sort(([a], [b]) => a.localeCompare(b))));

  assert.equal(new Set(signatures).size, 3, 'light two strike changes the body on all three active ticks');
  assert.ok(frames.every(frame => bounds(frame).bottom === 64),
    'light two strike keeps the feet on the y=65 root anchor');
  assert.ok(frames.every(frame => frame.size > 300),
    'light two strike keeps the full body silhouette visible');
});

test('heavy attack carries nine grounded body keyframes through wind-up, strike, and recovery', () => {
  for (const action of ['heavyWindup', 'heavyStrike', 'heavyRecovery']) {
    const frames = Array.from({ length: 3 }, (_, index) => rasterize(
      getWandererFrame('side', action, index),
    ));
    const signatures = frames.map(frame => JSON.stringify([...frame].sort(([a], [b]) => a.localeCompare(b))));

    assert.equal(new Set(signatures).size, 3, action + ' has three readable body keyframes');
    assert.ok(frames.every(frame => bounds(frame).bottom === 64),
      action + ' keeps the feet on the y=65 root anchor');
    assert.ok(frames.every(frame => frame.size > 300),
      action + ' keeps the full body silhouette visible');
  }
});

test('dodge carries six distinct grounded body poses across the action', () => {
  const frames = Array.from({ length: 6 }, (_, index) => rasterize(
    getWandererFrame('side', 'dodge', index),
  ));
  const signatures = frames.map(frame => JSON.stringify([...frame].sort(([a], [b]) => a.localeCompare(b))));

  assert.equal(new Set(signatures).size, 6, 'dodge advances through six readable body poses');
  assert.ok(frames.every(frame => bounds(frame).bottom === 64),
    'dodge keeps the support sole on the y=65 root anchor');
  assert.ok(frames.every(frame => frame.size > 300),
    'dodge keeps the full body silhouette visible');
});

test('parry and hurt carry grounded five and four frame body poses', () => {
  for (const [action, count] of [['parry', 5], ['hurt', 4]]) {
    const frames = Array.from({ length: count }, (_, index) => rasterize(
      getWandererFrame('side', action, index),
    ));
    const signatures = frames.map(frame => JSON.stringify([...frame].sort(([a], [b]) => a.localeCompare(b))));
    assert.equal(new Set(signatures).size, count, action + ' has distinct authored body keyframes');
    assert.ok(frames.every(frame => bounds(frame).bottom === 64),
      action + ' keeps the support sole on the y=65 root anchor');
    assert.ok(frames.every(frame => frame.size > 300),
      action + ' keeps the full readable body silhouette');
  }
});

test('side-profile bow idle keeps a grounded, four-frame ready stance', () => {
  const frames = Array.from({ length: 4 }, (_, index) => rasterize(
    getWandererFrame('side', 'bowIdle', index),
  ));
  const signatures = frames.map(frame => JSON.stringify([...frame].sort(([a], [b]) => a.localeCompare(b))));

  assert.equal(new Set(signatures).size, 4, 'bow idle has visible breathing frames');
  assert.ok(frames.every(frame => bounds(frame).bottom === 64),
    'bow idle keeps both soles on the shared y=65 anchor');
  assert.ok(frames.every(frame => frame.size > 300),
    'bow idle keeps the full readable body silhouette');
});

test('bow light, combo, air, and heavy actions keep distinct grounded body keyframes', () => {
  for (const [action, count] of [
    ['bowLight1', 6], ['bowLight2', 6], ['bowAir', 6], ['bowHeavy', 8],
  ]) {
    const frames = Array.from({ length: count }, (_, index) => rasterize(
      getWandererFrame('side', action, index),
    ));
    const signatures = frames.map(frame => JSON.stringify([...frame].sort(([a], [b]) => a.localeCompare(b))));

    assert.equal(new Set(signatures).size, count, action + ' has distinct authored body keyframes');
    const soleRows = frames.map(frame => bounds(frame).bottom);
    if (action === 'bowAir') {
      assert.equal(Math.max(...soleRows), 64, 'bow air returns a boot to the shared root line');
      assert.ok(Math.min(...soleRows) >= 58, 'the airborne boots stay within the character cell');
    } else {
      assert.ok(soleRows.every(row => row === 64),
        action + ' keeps the supported sole aligned to the y=65 anchor');
    }
    assert.ok(frames.every(frame => frame.size > 300),
      action + ' keeps the complete readable body silhouette');
  }
});
