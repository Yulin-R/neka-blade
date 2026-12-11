import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEnemyEncounter, defeatEnemyEncounter, getEnemyAttackRequest, getEnemyDefinition, getPlayerAttackDamage,
  interruptEnemyEncounter, stepEnemyEncounter,
} from '../src/domain/enemy-encounter.js';

function beginAttack(typeId = 'pursuer', targetX = 10) {
  const initial = createEnemyEncounter('enemy-a', typeId, { x: 5 });
  return stepEnemyEncounter(initial, { inRange: true, slotGranted: true, targetX });
}

function advanceToActive(state, telegraphTicks) {
  let current = state;
  for (let tick = 1; tick < telegraphTicks; tick += 1) {
    const result = stepEnemyEncounter(current, { inRange: false, targetX: -20 });
    assert.equal(result.events.attack, null);
    current = result.state;
  }
  return stepEnemyEncounter(current, { inRange: false, targetX: -20 });
}

test('enemy definitions keep melee and ranged pressure in separate attack lanes', () => {
  assert.equal(getEnemyDefinition('pursuer').lane, 'melee');
  assert.equal(getEnemyDefinition('pursuer').parryable, true);
  assert.equal(getEnemyDefinition('crossbowman').lane, 'ranged');
  assert.equal(getEnemyDefinition('crossbowman').parryable, false);
  assert.equal(getEnemyDefinition('unknown'), null);
  assert.throws(() => createEnemyEncounter('enemy-a', 'unknown'), TypeError);
  assert.throws(() => createEnemyEncounter('enemy-a', 'pursuer', { y: Number.NaN }), TypeError);
});

test('the first slice configures target-specific blade and bow damage explicitly', () => {
  assert.equal(getPlayerAttackDamage('pursuer', 'blade', 'light1'), 1);
  assert.equal(getPlayerAttackDamage('pursuer', 'blade', 'heavy'), 2);
  assert.equal(getPlayerAttackDamage('pursuer', 'bow', 'light1'), 1);
  assert.equal(getPlayerAttackDamage('pursuer', 'bow', 'heavy'), 2);
  assert.equal(getPlayerAttackDamage('pursuer', 'staff', 'light1'), null);
  assert.equal(getPlayerAttackDamage('crossbowman', 'blade', 'light1'), 1);
  assert.equal(getPlayerAttackDamage('crossbowman', 'blade', 'heavy'), 2);
  assert.equal(getPlayerAttackDamage('crossbowman', 'bow', 'light1'), 1);
  assert.equal(getPlayerAttackDamage('crossbowman', 'bow', 'heavy'), 2);
});

test('out-of-range enemies do not reserve slots and denied attackers age deterministically', () => {
  let state = createEnemyEncounter('enemy-a', 'pursuer');
  assert.equal(getEnemyAttackRequest(state, { inRange: false }), null);
  assert.deepEqual(getEnemyAttackRequest(state, { inRange: true }), {
    enemyId: 'enemy-a', lane: 'melee', waitingTicks: 0,
  });
  state = stepEnemyEncounter(state, { inRange: true, slotGranted: false }).state;
  assert.equal(state.waitingTicks, 1);
  state = stepEnemyEncounter(state, { inRange: false, slotGranted: false }).state;
  assert.equal(state.waitingTicks, 0);
  assert.equal(state.phase, 'approach');
});

test('pursuer locks its telegraph direction and emits one stable, parryable attack across active ticks', () => {
  const started = beginAttack();
  assert.equal(started.events.telegraphStarted, true);
  assert.equal(started.state.phase, 'telegraph');
  assert.equal(started.state.direction, 1);
  assert.equal(started.state.attackId, 'enemy-a:attack:1');

  const active = advanceToActive(started.state, getEnemyDefinition('pursuer').telegraphTicks);
  assert.equal(active.state.phase, 'active');
  assert.deepEqual(active.events.attack, {
    id: 'enemy-a:attack:1', enemyId: 'enemy-a', lane: 'melee', kind: 'melee',
    damage: 1, direction: 1, parryable: true, fatal: false,
  });
  let state = active.state;
  const second = stepEnemyEncounter(state, { inRange: false, targetX: -20 });
  assert.equal(second.events.attack.id, active.events.attack.id);
  assert.equal(second.events.attack.direction, 1);
  assert.equal(second.state.phase, 'active');
  const last = stepEnemyEncounter(second.state, { inRange: false, targetX: -20 });
  assert.equal(last.events.attack.id, active.events.attack.id);
  assert.equal(last.events.attackEnded, true);
  assert.equal(last.state.phase, 'recovery');
});

test('a parry interruption cancels the attack and opens a fixed stagger window', () => {
  const active = advanceToActive(beginAttack().state, getEnemyDefinition('pursuer').telegraphTicks);
  const interrupted = interruptEnemyEncounter(active.state, { staggerTicks: 7 });
  assert.equal(interrupted.releasedSlot, true);
  assert.equal(interrupted.state.phase, 'staggered');
  assert.equal(interrupted.state.attackId, null);
  let state = interrupted.state;
  for (let i = 0; i < 6; i += 1) {
    const result = stepEnemyEncounter(state, { inRange: true, slotGranted: true });
    assert.equal(result.events.attack, null);
    state = result.state;
  }
  state = stepEnemyEncounter(state, { inRange: true, slotGranted: true }).state;
  assert.equal(state.phase, 'approach');
  const restarted = stepEnemyEncounter(state, { inRange: true, slotGranted: true, targetX: -20 });
  assert.equal(restarted.events.telegraphStarted, true);
  assert.equal(restarted.state.direction, -1);
  assert.equal(restarted.state.attackId, 'enemy-a:attack:2');
});

test('crossbow attack is telegraphed, non-parryable, and emits a single projectile event', () => {
  const started = beginAttack('crossbowman');
  const active = advanceToActive(started.state, getEnemyDefinition('crossbowman').telegraphTicks);
  assert.equal(active.events.attack.kind, 'projectile');
  assert.equal(active.events.attack.lane, 'ranged');
  assert.equal(active.events.attack.parryable, false);
  assert.equal(active.events.attack.speed, 8);
  assert.equal(active.events.attack.lifetimeTicks, 90);
  assert.equal(active.events.attackEnded, true);
  assert.equal(active.state.phase, 'recovery');
  assert.equal(stepEnemyEncounter(active.state).events.attack, null);
});

test('recovery releases its slot once and defeat cancels any outstanding attack', () => {
  const started = beginAttack();
  const active = advanceToActive(started.state, getEnemyDefinition('pursuer').telegraphTicks);
  const interrupted = interruptEnemyEncounter(active.state);
  const defeated = defeatEnemyEncounter(interrupted.state);
  assert.equal(defeated.releasedSlot, false, 'parry already released the occupied slot');
  assert.equal(defeated.state.alive, false);
  assert.equal(stepEnemyEncounter(defeated.state).state, defeated.state);

  const complete = beginAttack();
  const attack = advanceToActive(complete.state, getEnemyDefinition('pursuer').telegraphTicks);
  let state = stepEnemyEncounter(attack.state).state;
  state = stepEnemyEncounter(state).state;
  assert.equal(state.phase, 'recovery');
  for (let i = 1; i < getEnemyDefinition('pursuer').recoveryTicks; i += 1) {
    const result = stepEnemyEncounter(state);
    assert.equal(result.events.releaseSlot, false);
    state = result.state;
  }
  const released = stepEnemyEncounter(state);
  assert.equal(released.events.releaseSlot, true);
  assert.equal(released.state.phase, 'approach');
  assert.equal(stepEnemyEncounter(released.state).events.releaseSlot, false);
});
