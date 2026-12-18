import test from 'node:test';
import assert from 'node:assert/strict';
import { isMeleeBladeTouchingRect, isMeleeTargetInArc } from '../src/domain/melee-targeting.js';

const base = {
  playerX: 100,
  originX: 122,
  originY: 418,
  range: 80,
};

test('melee targeting accepts targets in front for either facing direction', () => {
  assert.equal(isMeleeTargetInArc({ ...base, direction: 1 }, { x: 144, y: 418 }), true);
  assert.equal(isMeleeTargetInArc({ ...base, direction: -1 }, { x: 56, y: 418 }), true);
});

test('melee targeting rejects targets behind, beyond reach, or outside the angle', () => {
  assert.equal(isMeleeTargetInArc({ ...base, direction: 1 }, { x: 90, y: 418 }), false);
  assert.equal(isMeleeTargetInArc({ ...base, direction: 1 }, { x: 203, y: 418 }), false);
  const edgeY = 44 * Math.tan(0.95);
  assert.equal(isMeleeTargetInArc({ ...base, direction: 1 }, { x: 144, y: 418 + edgeY - 0.001 }), true);
  assert.equal(isMeleeTargetInArc({ ...base, direction: 1 }, { x: 144, y: 418 + edgeY + 0.001 }), false);
});

test('melee targeting preserves exact distance and angle boundaries', () => {
  assert.equal(isMeleeTargetInArc({ ...base, direction: 1 }, { x: 202, y: 418 }), true);
  assert.equal(isMeleeTargetInArc({ ...base, direction: 1 }, { x: 202.001, y: 418 }), false);
  assert.equal(isMeleeTargetInArc({ ...base, direction: 1, angleLimit: 0 }, { x: 144, y: 418 }), true);
  assert.equal(isMeleeTargetInArc({ ...base, direction: 1, angleLimit: 0 }, { x: 144, y: 418.001 }), false);
});

test('melee targeting rejects malformed geometry inputs', () => {
  assert.equal(isMeleeTargetInArc({ ...base, direction: 0 }, { x: 144, y: 418 }), false);
  assert.equal(isMeleeTargetInArc({ ...base, range: Number.NaN, direction: 1 }, { x: 144, y: 418 }), false);
  assert.equal(isMeleeTargetInArc({ ...base, direction: 1 }, { x: Infinity, y: 418 }), false);
});

test('blade contact requires the current or swept visible edge to cross the target body', () => {
  const rect = { left: 140, right: 158, top: 400, bottom: 450 };
  assert.equal(isMeleeBladeTouchingRect({ start: [122, 424], end: [145, 424] }, null, rect), true);
  assert.equal(isMeleeBladeTouchingRect({ start: [122, 424], end: [139, 424] }, null, rect), false);
  assert.equal(isMeleeBladeTouchingRect({ start: [122, 390], end: [122, 460] }, null, rect, 2), false);
  assert.equal(isMeleeBladeTouchingRect({ start: [122, 451], end: [160, 451] }, null, rect), false);
});

test('blade contact sweeps between adjacent poses and rejects malformed targets', () => {
  const rect = { left: 140, right: 158, top: 400, bottom: 450 };
  const previous = { start: [122, 390], end: [122, 460] };
  const current = { start: [170, 390], end: [170, 460] };
  assert.equal(isMeleeBladeTouchingRect(current, previous, rect), true);
  assert.equal(isMeleeBladeTouchingRect(current, null, rect), false);
  assert.equal(isMeleeBladeTouchingRect(current, previous, { left: 9, right: 0, top: 0, bottom: 1 }), false);
});
