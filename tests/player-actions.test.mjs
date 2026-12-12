import test from 'node:test';
import assert from 'node:assert/strict';
import { PlayerActions } from '../src/domain/player-actions.js';
import blade from '../src/content/weapons/blade.js';
import bow from '../src/content/weapons/bow.js';

const advance = (actor, count, input) => Array.from({ length: count }, () => actor.step(input));

test('blade attack preserves the full commitment and exactly three effective ticks', () => {
  const actor = new PlayerActions(blade);
  const states = [actor.step({ light: true }), ...advance(actor, 18)];
  assert.deepEqual(states.filter(state => state.active).map(state => state.frame), [5, 6, 7]);
  assert.equal(states[17].kind, 'light1');
  assert.equal(states[18].kind, 'idle');
  assert.equal(actor.nextId, 1, 'no new edge means no automatic combo');
});

test('each bow move emits one projectile at the adopted launch tick and cannot shorten recovery', () => {
  for (const [input, kind, launchTick, duration] of [
    [{ light: true }, 'light1', 12, 30],
    [{ light: true, grounded: false }, 'air', 12, 30],
    [{ heavy: true }, 'heavy', 30, 54],
  ]) {
    const actor = new PlayerActions(bow);
    const states = [actor.step(input), ...advance(actor, duration)];
    assert.deepEqual(states.filter(state => state.fireProjectile).map(state => state.frame), [launchTick]);
    assert.equal(states[duration - 1].kind, kind);
    assert.equal(states[duration].kind, 'idle');
  }
});

test('bow reads the latest horizontal aim on its projectile launch tick', () => {
  const actor = new PlayerActions(bow);
  actor.step({ light: true });
  advance(actor, 11);
  const launch = actor.step({ aimDirection: -1 });
  assert.equal(launch.fireProjectile, true);
  assert.equal(launch.direction, -1);
});

test('a late light edge buffers second strike but an early edge expires without auto-repeat', () => {
  const actor = new PlayerActions(blade);
  actor.step({ light: true });
  advance(actor, 10);
  actor.step({ light: true });
  advance(actor, 7);
  assert.equal(actor.action.kind, 'light2');
  assert.equal(actor.action.frame, 0, 'the next strike starts on the first tick after light1 ends');
  advance(actor, 22);
  assert.equal(actor.action, null);

  const early = new PlayerActions(blade);
  early.step({ light: true });
  early.step({ light: true });
  advance(early, 20);
  assert.equal(early.nextId, 1);
  assert.equal(early.action, null);
});

test('bow preserves a two-axis aim vector through its shot while vertical aim preserves facing', () => {
  const actor = new PlayerActions(bow);
  actor.step({ light: true, aimAngle: -Math.PI / 4 });
  advance(actor, 11, { aimAngle: -Math.PI / 3 });
  const launch = actor.step({ aimAngle: -Math.PI / 2 });
  assert.equal(launch.fireProjectile, true);
  assert.ok(Math.abs(launch.aimAngle + Math.PI / 2) < 1e-9);
  assert.equal(launch.direction, 1, 'vertical aim keeps the existing facing');
});

test('fresh dodge and heavy edges outrank a queued light combo on the boundary tick', () => {
  for (const intent of ['dodge', 'heavy']) {
    const actor = new PlayerActions(blade);
    actor.step({ light: true });
    advance(actor, 10);
    actor.step({ light: true });
    advance(actor, 6);
    const result = actor.step({ [intent]: true, moveX: intent === 'dodge' ? -1 : 0 });
    assert.equal(result.kind, intent);
    assert.equal(actor.comboQueued, false);
  }
});

test('a simultaneous heavy edge prevents the lower-priority light input from queueing a combo', () => {
  const actor = new PlayerActions(blade);
  actor.step({ light: true });
  advance(actor, 10);
  actor.step({ light: true, heavy: true });
  assert.equal(actor.comboQueued, false);
  assert.equal(actor.buffer.intent, 'heavy');
  advance(actor, 7);
  assert.equal(actor.action, null, 'the six-tick heavy buffer expires before light1 finishes');
});

test('dodge starts only on ground at the cancel boundary, locks direction, and has a real cooldown', () => {
  const actor = new PlayerActions(blade);
  actor.step({ heavy: true });
  advance(actor, 27);
  actor.step({ dodge: true, moveX: -1 });
  advance(actor, 5);
  assert.equal(actor.action.kind, 'heavy', 'six tick cache expires before cancel at frame34');
  const cancelled = actor.step({ dodge: true, moveX: -1 });
  assert.equal(cancelled.kind, 'dodge');
  assert.equal(cancelled.direction, -1);
  assert.equal(cancelled.invulnerable, true);
  advance(actor, 9, { moveX: 1 });
  assert.equal(actor.snapshot().direction, -1);
  assert.equal(actor.snapshot().invulnerable, true);
  assert.equal(actor.step().invulnerable, false);
  advance(actor, 8);
  assert.equal(actor.action, null);
  assert.equal(actor.step({ dodge: true }).kind, 'idle');
  advance(actor, 24);
  assert.equal(actor.step({ dodge: true }).kind, 'dodge');
  assert.equal(new PlayerActions(blade).step({ dodge: true, grounded: false }).kind, 'idle');
});

test('invalid high priority input does not swallow a valid air attack and bow light has no early cancel', () => {
  const actor = new PlayerActions(bow);
  const air = actor.step({ dodge: true, heavy: true, light: true, grounded: false });
  assert.equal(air.kind, 'air');
  advance(actor, 24);
  assert.equal(actor.step({ dodge: true }).kind, 'air');
  advance(actor, 5);
  assert.equal(actor.action.kind, 'dodge', 'cached input executes only after the full shot ends');
});

test('dodge facing follows its starting direction and stays locked through all eighteen ticks', () => {
  for (const weapon of [blade, bow]) {
    const actor = new PlayerActions(weapon);
    actor.step({ heavy: true });
    advance(actor, weapon.moves.heavy.cancel - 1);
    const dodge = actor.step({ dodge: true, moveX: -1, aimDirection: 1 });
    assert.equal(dodge.kind, 'dodge');
    assert.equal(actor.facing, -1, 'starting a dodge turns the body toward the roll');
    for (let frame = 1; frame < 18; frame += 1) {
      const state = actor.step({ moveX: 1, aimDirection: 1 });
      assert.equal(state.direction, -1);
      assert.equal(actor.facing, -1, `body must remain locked at frame ${frame}`);
    }
    actor.step({ moveX: 1, aimDirection: 1 });
    assert.equal(actor.facing, 1, 'direction input applies after the dodge ends');
  }
});

test('melee facing locks through its active interval, and parry succeeds only once', () => {
  const actor = new PlayerActions(blade);
  actor.step({ light: true, moveX: 1 });
  advance(actor, 7, { moveX: -1 });
  assert.equal(actor.action.direction, 1);
  assert.equal(actor.facing, 1);
  advance(actor, 11);
  actor.step({ parry: true });
  assert.equal(actor.confirmParry(), false);
  actor.step();
  assert.equal(actor.confirmParry(), true);
  assert.equal(actor.confirmParry(), false);
  advance(actor, 6);
  assert.equal(actor.action.kind, 'parry');
  assert.equal(actor.step().kind, 'idle');
});

test('hurt interrupts attack and clears queued inputs without changing global move definitions', () => {
  const actor = new PlayerActions(blade);
  actor.step({ light: true });
  advance(actor, 10);
  actor.step({ light: true });
  actor.hurt();
  advance(actor, 15);
  assert.equal(actor.action, null);
  assert.equal(actor.buffer, null);
  assert.equal(actor.comboQueued, false);
  assert.equal(blade.moves.light1.end, 18);
});

test('bow parry direction is fixed while a fresh shot can follow the pointer', () => {
  const actor = new PlayerActions(bow);
  actor.step({ parry: true, aimDirection: 1 });
  for (let frame = 1; frame < 8; frame += 1) {
    const state = actor.step({ aimDirection: -1, moveX: -1 });
    assert.equal(state.direction, 1);
    assert.equal(actor.facing, 1);
  }
});

test('jump respects action priority and cannot interrupt dodge, parry, hurt or an attack', () => {
  for (const kind of ['dodge', 'parry', 'heavy', 'light']) {
    const actor = new PlayerActions(blade);
    const start = actor.step({ [kind]: true, jump: true });
    assert.equal(start.jump, false, kind);
    assert.equal(actor.step({ jump: true }).jump, false, kind);
  }
  const actor = new PlayerActions(blade);
  actor.hurt();
  assert.equal(actor.step({ jump: true }).jump, false);
});

test('jump input is buffered for six ticks, including the input tick, and expires without landing', () => {
  for (const framesBeforeLanding of [4, 5]) {
    const actor = new PlayerActions(blade);
    actor.step({ grounded: false, jump: true });
    advance(actor, framesBeforeLanding, { grounded: false });
    assert.equal(actor.step({ grounded: true }).jump, framesBeforeLanding === 4);
    assert.equal(actor.step().jump, false, 'an edge can jump only once');
  }
  const expired = new PlayerActions(blade);
  expired.step({ grounded: false, jump: true });
  advance(expired, 6, { grounded: false });
  assert.equal(expired.step({ grounded: true }).jump, false);
  assert.equal(new PlayerActions(blade).step({ grounded: false, jumpAvailable: true, jump: true }).jump, true);
});
