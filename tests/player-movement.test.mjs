import test from 'node:test';
import assert from 'node:assert/strict';
import { PlayerMovement } from '../src/domain/player-movement.js';

const idle = { kind: 'idle', movementScale: 1 };

test('ground acceleration, braking and reversal preserve the adopted 60/80 U timing', () => {
  const movement = new PlayerMovement();
  let velocity = 0;
  for (let tick = 1; tick <= 7; tick += 1) {
    velocity = movement.velocity(velocity, 1, idle);
    assert.equal(velocity, tick);
  }
  assert.equal(movement.velocity(velocity, 1, idle), 7);
  for (let tick = 0; tick < 6; tick += 1) velocity = movement.velocity(velocity, -1, idle);
  assert.equal(velocity, 0, 'reversal brakes before accelerating in the other direction');
  assert.equal(movement.velocity(velocity, -1, idle), -1);
  assert.equal(movement.velocity(1, 0, idle), 0);
});

test('movement obeys attack speed caps and defense action overrides', () => {
  const movement = new PlayerMovement();
  assert.equal(movement.velocity(7, 1, { kind: 'heavy', movementScale: 0.2 }), 7 - 80 / 60);
  assert.equal(movement.velocity(7, -1, { kind: 'parry', movementScale: 0 }), 0);
  assert.equal(movement.velocity(-7, 1, { kind: 'hurt', movementScale: 0 }), 0);
  assert.equal(movement.velocity(7, 1, { kind: 'dodge', dodgeSpeed: -14 }), -14);
});

test('swift-step scales ordinary movement but leaves dodge speed unchanged', () => {
  const movement = new PlayerMovement();
  let velocity = 0;
  for (let tick = 0; tick < 8; tick += 1) velocity = movement.velocity(velocity, 1, idle, 1.05);
  assert.ok(Math.abs(velocity - 7.35) < 1e-12);
  assert.equal(movement.velocity(7.35, 1, { kind: 'dodge', dodgeSpeed: 14 }, 1.05), 14);
});

test('a jump is available for six airborne ticks after leaving ground, and consuming it forbids a second jump', () => {
  const movement = new PlayerMovement();
  assert.equal(movement.observeGround(false), false);
  assert.equal(movement.observeGround(true), true);
  for (let tick = 1; tick <= 6; tick += 1) assert.equal(movement.observeGround(false), true, `airborne tick ${tick}`);
  assert.equal(movement.observeGround(false), false);
  movement.observeGround(true);
  movement.consumeJump();
  assert.equal(movement.observeGround(false), false);
});
