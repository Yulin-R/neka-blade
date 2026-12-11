import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEnemyEncounter, defeatEnemyEncounter, enemyMeleeReachesTarget, getEnemyAttackRequest, getEnemyDefinition, getPlayerAttackDamage,
  interruptEnemyEncounter, stepEnemyEncounter,
} from '../src/domain/enemy-encounter.js';
import { createEnemyCombatState, resolveEnemyHit } from '../src/domain/combat-resolution.js';
import { WEAPONS } from '../src/content/weapons/index.js';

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
  assert.equal(getPlayerAttackDamage('shieldbearer', 'blade', 'light1'), 1);
  assert.equal(getPlayerAttackDamage('shieldbearer', 'blade', 'heavy'), 2);
  assert.equal(getPlayerAttackDamage('shieldbearer', 'bow', 'light1'), 1);
  assert.equal(getPlayerAttackDamage('shieldbearer', 'bow', 'heavy'), 2);
});

test('shieldbearer locks its slower telegraph, uses the shared melee lane, and is interruptible', () => {
  const definition = getEnemyDefinition('shieldbearer');
  assert.equal(definition.shielded, true);
  assert.equal(definition.health, 2);
  assert.equal(definition.approachSpeed, 2.8);
  assert.equal(definition.attackRange, 1.8);
  assert.equal(definition.telegraphTicks, 30);
  assert.equal(definition.activeTicks, 3);
  assert.equal(definition.recoveryTicks, 42);
  const initial = createEnemyEncounter('shield-a', 'shieldbearer', { x: 5 });
  assert.equal(getEnemyAttackRequest(initial, { inRange: true }).lane, 'melee');
  const started = stepEnemyEncounter(initial, { inRange: true, slotGranted: true, targetX: -10 });
  const active = advanceToActive(started.state, 30);
  assert.equal(active.events.attack.direction, -1);
  assert.equal(active.events.attack.parryable, true);
  assert.equal(active.events.attack.damage, 1);
  const broken = interruptEnemyEncounter(active.state, { staggerTicks: 90 });
  assert.equal(broken.releasedSlot, true);
  let state = broken.state;
  for (let tick = 1; tick < 90; tick += 1) {
    const result = stepEnemyEncounter(state, { inRange: true, slotGranted: true });
    assert.equal(result.events.attack, null);
    assert.equal(result.state.phase, 'staggered');
    state = result.state;
  }
  assert.equal(stepEnemyEncounter(state).state.phase, 'approach');
});

test('thornlancer locks a narrow mid-range thrust for four stable active ticks', () => {
  const definition = getEnemyDefinition('thornlancer');
  assert.equal(definition.lane, 'melee');
  assert.equal(definition.health, 2);
  assert.equal(definition.damage, 1);
  assert.equal(definition.approachSpeed, 2.6);
  assert.equal(definition.attackRange, 3.4);
  assert.equal(definition.minAttackRange, 0.35);
  assert.equal(definition.attackHalfHeight, 0.45);
  assert.equal(definition.telegraphTicks, 36);
  assert.equal(definition.activeTicks, 4);
  assert.equal(definition.recoveryTicks, 42);
  assert.equal(definition.parryable, true);
  assert.equal(definition.interruptOnTelegraphHit, true);
  assert.equal(definition.hitStaggerTicks, 30);
  for (const weaponId of ['blade', 'bow']) {
    assert.equal(getPlayerAttackDamage('thornlancer', weaponId, 'light1'), 1);
    assert.equal(getPlayerAttackDamage('thornlancer', weaponId, 'light2'), 1);
    assert.equal(getPlayerAttackDamage('thornlancer', weaponId, 'air'), 1);
    assert.equal(getPlayerAttackDamage('thornlancer', weaponId, 'heavy'), 2);
  }

  const initial = createEnemyEncounter('thorn-a', 'thornlancer', { x: 5, y: 10 });
  assert.equal(getEnemyAttackRequest(initial, { inRange: true }).lane, 'melee');
  const started = stepEnemyEncounter(initial, { inRange: true, slotGranted: true, targetX: 20 });
  assert.equal(started.state.direction, 1);
  const active = advanceToActive(started.state, definition.telegraphTicks);
  assert.equal(active.events.attack.direction, 1);
  assert.equal(active.events.attack.parryable, true);
  assert.equal(active.state.phase, 'active');

  let state = active.state;
  for (let tick = 1; tick < definition.activeTicks - 1; tick += 1) {
    const result = stepEnemyEncounter(state, { targetX: -200 });
    assert.equal(result.events.attack.id, active.events.attack.id);
    assert.equal(result.events.attack.direction, 1);
    assert.equal(result.events.attackEnded, false);
    assert.equal(result.state.phase, 'active');
    state = result.state;
  }
  const final = stepEnemyEncounter(state, { targetX: -200 });
  assert.equal(final.events.attack.id, active.events.attack.id);
  assert.equal(final.events.attackEnded, true);
  assert.equal(final.state.phase, 'recovery');
});

test('a telegraph hit interrupts the thornlancer and releases its melee slot for 30 ticks', () => {
  const definition = getEnemyDefinition('thornlancer');
  const started = beginAttack('thornlancer');
  assert.equal(started.state.phase, 'telegraph');
  assert.equal(started.state.direction, 1);
  const interrupted = interruptEnemyEncounter(started.state, { staggerTicks: definition.hitStaggerTicks });
  assert.equal(interrupted.releasedSlot, true);
  assert.equal(interrupted.state.phase, 'staggered');
  assert.equal(interrupted.state.attackId, null);

  let state = interrupted.state;
  for (let tick = 1; tick < definition.hitStaggerTicks; tick += 1) {
    const result = stepEnemyEncounter(state, { inRange: true, slotGranted: true });
    assert.equal(result.events.attack, null);
    assert.equal(result.state.phase, 'staggered');
    state = result.state;
  }
  const recovered = stepEnemyEncounter(state, { inRange: true, slotGranted: true });
  assert.equal(recovered.events.attack, null);
  assert.equal(recovered.state.phase, 'approach');
});

test('melee reach uses the thornlancer shaft bounds and preserves ordinary melee reach', () => {
  const spear = createEnemyEncounter('thorn-a', 'thornlancer', { x: 100, y: 200 });
  const reaches = (x, y, direction = 1) => enemyMeleeReachesTarget({ ...spear, direction }, { x, y }, 100);
  assert.equal(reaches(135, 245), true, 'inclusive shaft and height boundaries reach');
  assert.equal(reaches(440, 155), true, 'inclusive spear tip and height boundaries reach');
  assert.equal(reaches(134.99, 200), false, 'target inside the spear haft is safe');
  assert.equal(reaches(440.01, 200), false, 'target beyond the spear tip is safe');
  assert.equal(reaches(99, 200), false, 'target behind the locked direction is safe');
  assert.equal(reaches(200, 245.01), false, 'target above the narrow thrust line is safe');
  assert.equal(reaches(200, 154.99), false, 'target below the narrow thrust line is safe');
  assert.equal(reaches(65, 200, -1), true, 'the same shaft geometry mirrors when facing left');
  assert.equal(reaches(100, 200, 0), false, 'a zero direction has no forward thrust');

  const pursuer = createEnemyEncounter('pursuer-a', 'pursuer', { x: 100, y: 200 });
  const regularReach = (x, y) => enemyMeleeReachesTarget(pursuer, { x, y }, 100);
  assert.equal(regularReach(100.01, 300), true, 'ordinary melee retains its one-unit vertical tolerance');
  assert.equal(regularReach(280, 200), true, 'ordinary melee retains its configured range');
  assert.equal(regularReach(280.01, 200), false);
  assert.equal(regularReach(100, 200), false, 'ordinary melee still requires positive forward distance');
  assert.equal(enemyMeleeReachesTarget({ ...pursuer, typeId: 'crossbowman' }, { x: 200, y: 200 }, 100), false);
  assert.equal(enemyMeleeReachesTarget(pursuer, { x: Number.NaN, y: 200 }, 100), false);
  assert.equal(enemyMeleeReachesTarget(pursuer, { x: 200, y: 200 }, 0), false);
  assert.deepEqual(pursuer, createEnemyEncounter('pursuer-a', 'pursuer', { x: 100, y: 200 }));
});

test('blade and bow use their own shield rules without damaging the body on a shield break', () => {
  for (const weaponId of ['blade', 'bow']) {
    const weapon = WEAPONS[weaponId];
    const attack = (id, kind) => ({ id, damage: getPlayerAttackDamage('shieldbearer', weaponId, kind),
      shield: weapon.moves[kind].shield, shieldStaggerTicks: weapon.moves[kind].shieldStaggerTicks });
    const initial = createEnemyCombatState({ health: 2, shielded: true });
    let blockedState = initial;
    for (const [index, moveId] of ['light1', 'light2', 'air'].entries()) {
      const block = resolveEnemyHit(blockedState, attack('light-' + index, moveId), { tick: index + 1, fromFront: true });
      assert.equal(block.outcome, 'blocked', weaponId + ' ' + moveId);
      assert.equal(block.state.health, 2);
      blockedState = block.state;
    }
    const broken = resolveEnemyHit(blockedState, attack('heavy', 'heavy'), { tick: 10, fromFront: true });
    assert.equal(broken.outcome, 'shield_broken');
    assert.equal(broken.state.health, 2);
    assert.equal(broken.state.shieldBrokenUntil, 100);
    const repeated = resolveEnemyHit(broken.state, attack('heavy', 'heavy'), { tick: 11, fromFront: true });
    assert.equal(repeated.outcome, 'already_resolved');
    assert.equal(repeated.state.health, 2);
    const exposed = resolveEnemyHit(broken.state, attack('follow-up', 'light1'), { tick: 99, fromFront: true });
    assert.equal(exposed.state.health, 1);
    const restored = resolveEnemyHit(exposed.state, attack('restored', 'light1'), { tick: 100, fromFront: true });
    assert.equal(restored.outcome, 'blocked');
    assert.equal(restored.state.health, 1);
    const rear = resolveEnemyHit(initial, attack('back', 'light1'), { tick: 1, fromFront: false });
    assert.equal(rear.outcome, 'hit');
    assert.equal(rear.state.health, 1);
    const rearHeavy = resolveEnemyHit(initial, attack('back-heavy', 'heavy'), { tick: 1, fromFront: false });
    assert.equal(rearHeavy.outcome, 'killed');
    assert.equal(rearHeavy.state.health, 0);
  }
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
