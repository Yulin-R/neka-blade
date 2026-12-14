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

test('third-edition front silhouette retains its compact 41×47 pixel footprint', () => {
  const pixels = rasterize(getWandererFrame('front'));
  const extent = bounds(pixels);

  assert.deepEqual(extent, { left: 11, right: 51, top: 18, bottom: 64 });
  assert.equal(pixels.size, 1005);
  assert.equal(new Set(pixels.values()).size, 15);
  assert.equal(getWandererFrame('front', 'idle', 4), getWandererFrame('front', 'idle', 0),
    'the idle loop wraps without moving its anchor');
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
