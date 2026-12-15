import test from 'node:test';
import assert from 'node:assert/strict';
import { isMeleeTargetInArc } from '../src/domain/melee-targeting.js';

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
