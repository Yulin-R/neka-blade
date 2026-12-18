import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleGamepad, sampleGamepadMenu, sampleInputIntent } from '../src/input/gamepad-intent.js';

function gamepad({
  axes = [0, 0, 0, 0],
  pressed = [],
} = {}) {
  const buttons = Array.from({ length: 16 }, (_, index) => ({
    pressed: pressed.includes(index),
    value: pressed.includes(index) ? 1 : 0,
  }));
  return {
    connected: true,
    buttons,
    axes: axes.map(value => ({ value })),
    leftStick: { x: axes[0] ?? 0, y: axes[1] ?? 0 },
    rightStick: { x: axes[2] ?? 0, y: axes[3] ?? 0 },
  };
}

test('standard gamepad maps combat buttons and d-pad interaction to one-shot intents', () => {
  const pad = gamepad({ pressed: [0, 1, 2, 3, 4, 5, 9, 12] });
  const first = sampleGamepad(pad);
  assert.deepEqual(first.pressed, {
    jump: true,
    dodge: true,
    light: true,
    heavy: true,
    parry: true,
    skill: true,
    interact: true,
    pause: true,
  });

  const held = sampleGamepad(pad, first.held);
  assert.ok(Object.values(held.pressed).every(value => value === false), 'held controls do not repeat as edges');
});

test('stick deadzone filters drift and right-stick aim preserves its direction', () => {
  const drift = sampleGamepad(gamepad({ axes: [0.12, 0, 0, 0] }));
  assert.equal(drift.moveX, 0);

  const intent = sampleGamepad(gamepad({ axes: [-0.75, 0, 0.6, -0.8] }));
  assert.ok(intent.moveX < -0.6);
  assert.ok(intent.aimX > 0.4);
  assert.ok(intent.aimY < -0.7);
});

test('keyboard and touch intents merge while each touch edge is consumed once', () => {
  const edges = new Set(['light', 'jump', 'characterSkill']);
  const directions = new Set(['right']);
  const touch = {
    isHeld: name => directions.has(name),
    consumeEdge: name => {
      if (!edges.has(name)) return false;
      edges.delete(name);
      return true;
    },
  };
  const pad = gamepad({ axes: [-0.8, 0, 0.5, 0.5], pressed: [3] });
  const first = sampleInputIntent({ pad, keyboardMoveX: 1, touchInput: touch });
  assert.ok(first.moveX < 0, 'active gamepad movement takes precedence over other direction sources');
  assert.equal(first.pressed.heavy, true);
  assert.equal(first.pressed.light, true);
  assert.equal(first.pressed.jump, true);
  assert.equal(first.pressed.characterSkill, true);
  assert.ok(Math.hypot(first.aimX, first.aimY) > 0);

  const second = sampleInputIntent({ pad, previousGamepadHeld: first.held, keyboardMoveX: 1, touchInput: touch });
  assert.ok(Object.values(second.pressed).every(value => value === false));
  assert.equal(second.moveX, first.moveX);
});

test('field-panel menu input cannot leak into gameplay movement or actions', () => {
  const pad = gamepad({ axes: [0.8, 0, 0.8, 0.6], pressed: [0, 1, 2, 3, 4, 5, 9, 12] });
  const menuInput = sampleInputIntent({ pad, menuActive: true });

  assert.equal(menuInput.moveX, 0);
  assert.equal(menuInput.aimX, 0);
  assert.equal(menuInput.aimY, 0);
  assert.ok(['jump', 'light', 'heavy', 'parry', 'dodge', 'characterSkill', 'interact']
    .every(intent => menuInput.pressed[intent] === false));
  assert.equal(menuInput.pressed.pause, true, 'Start can still open the pause screen');

  const keyboardInput = sampleInputIntent({ pad, keyboardMoveX: -1, menuActive: true });
  assert.equal(keyboardInput.moveX, -1, 'keyboard movement remains available in the live reward room');
});

test('menu navigation, confirm, and cancel consume one edge per press', () => {
  const pad = gamepad({ axes: [0, 0.8, 0, 0], pressed: [0, 1] });
  const first = sampleGamepadMenu(pad);
  assert.deepEqual(first.pressed, { previous: false, next: true, confirm: true, cancel: true });

  const held = sampleGamepadMenu(pad, first.held);
  assert.deepEqual(held.pressed, { previous: false, next: false, confirm: false, cancel: false });

  const movedBack = sampleGamepadMenu(gamepad({ axes: [0, -0.8, 0, 0] }), held.held);
  assert.deepEqual(movedBack.pressed, { previous: true, next: false, confirm: false, cancel: false });
});

test('a disconnected or absent controller contributes no movement or edges', () => {
  assert.deepEqual(sampleGamepad(null), {
    connected: false,
    moveX: 0,
    aimX: 0,
    aimY: 0,
    held: {},
    pressed: {},
  });
});
