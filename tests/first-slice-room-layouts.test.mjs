import test from 'node:test';
import assert from 'node:assert/strict';
import { getFirstSliceRoomLayout } from '../src/content/first-slice-room-layouts.js';

const spans = platforms => platforms.map(({ x, width }) => [x * 32, (x + width) * 32]);

test('R2 preserves a continuous lower route and three separated one-way bridge spans', () => {
  const layout = getFirstSliceRoomLayout(2);
  assert.deepEqual(layout.solid, [{ x: 0, y: 15, width: 32, height: 3 }]);
  assert.deepEqual(spans(layout.oneWay), [[256, 416], [480, 672], [736, 896]]);
});

test('R3 keeps an open spear lane between two optional side platforms', () => {
  const layout = getFirstSliceRoomLayout(3);
  assert.deepEqual(layout.solid, [{ x: 0, y: 15, width: 32, height: 3 }]);
  assert.deepEqual(spans(layout.oneWay), [[160, 320], [704, 864]]);
  assert.equal(layout.oneWay.some(({ x, width }) => x <= 16 && x + width > 16), false);
});

test('the Guardian arena has a continuous floor without required platforms', () => {
  const layout = getFirstSliceRoomLayout(4);
  assert.deepEqual(layout.solid, [{ x: 0, y: 15, width: 32, height: 3 }]);
  assert.deepEqual(layout.oneWay, []);
});

test('R1 retains its established sample-room geometry', () => {
  assert.equal(getFirstSliceRoomLayout(1), null);
});
