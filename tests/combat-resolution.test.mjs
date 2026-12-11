import test from 'node:test';
import assert from 'node:assert/strict';
import { allocateAttackSlots, createEnemyCombatState, createPlayerCombatState, resolveEnemyHit, resolvePlayerAttacks } from '../src/domain/combat-resolution.js';

test('attack slots grant one request per lane by wait age and stable enemy id', () => {
  const result = allocateAttackSlots({ melee: null, ranged: null }, [
    { enemyId: 'melee-b', lane: 'melee', waitingTicks: 9 },
    { enemyId: 'melee-a', lane: 'melee', waitingTicks: 9 },
    { enemyId: 'melee-old', lane: 'melee', waitingTicks: 3, eligible: false },
    { enemyId: 'ranged-a', lane: 'ranged', waitingTicks: 2 },
    { enemyId: 'extra', lane: 'invalid', waitingTicks: 99 },
  ]);
  assert.deepEqual(result.slots, { melee: 'melee-a', ranged: 'ranged-a' });
  assert.deepEqual(result.granted, ['melee-a', 'ranged-a']);
  assert.deepEqual(result.denied, ['melee-b']);
});

test('attack slot requests with invalid identities or wait counters cannot reserve a lane', () => {
  const result = allocateAttackSlots({}, [
    { enemyId: '', lane: 'melee', waitingTicks: 100 },
    { enemyId: 'nan-wait', lane: 'melee', waitingTicks: Number.NaN },
    { enemyId: 'fractional-wait', lane: 'melee', waitingTicks: 1.5 },
    { enemyId: 'valid', lane: 'melee', waitingTicks: 1 },
  ]);
  assert.deepEqual(result.slots, { melee: 'valid', ranged: null });
});

test('occupied attack slot remains reserved until its owner releases it', () => {
  const held = allocateAttackSlots({ melee: 'enemy-a', ranged: null }, [
    { enemyId: 'enemy-b', lane: 'melee', waitingTicks: 40 },
  ]);
  assert.deepEqual(held.slots, { melee: 'enemy-a', ranged: null });
  assert.deepEqual(held.granted, []);
  const released = allocateAttackSlots(held.slots, [
    { enemyId: 'enemy-b', lane: 'melee', waitingTicks: 40 },
  ], ['enemy-a']);
  assert.deepEqual(released.slots, { melee: 'enemy-b', ranged: null });
});

test('player loses one guard per ordinary hit and 45 ticks of protection starts at impact', () => {
  const initial = createPlayerCombatState();
  assert.equal(initial.guard, 2);
  const first = resolvePlayerAttacks(initial, [{ id: 'enemy-1-swing', damage: 1 }], { tick: 100 });
  assert.equal(first.state.guard, 1);
  assert.equal(first.state.protectedUntil, 145);
  assert.equal(first.outcomes[0].kind, 'hit');

  const protectedHit = resolvePlayerAttacks(first.state, [{ id: 'enemy-2-swing', damage: 1 }], { tick: 144 });
  assert.equal(protectedHit.state.guard, 1);
  assert.equal(protectedHit.outcomes[0].kind, 'protected');
  const expiredProtection = resolvePlayerAttacks(protectedHit.state, [{ id: 'enemy-2-new-swing', damage: 1 }], { tick: 145 });
  assert.equal(expiredProtection.state.guard, 0);
  assert.equal(expiredProtection.state.dead, true);
});

test('player guard is clamped before alive state is derived and invalid ticks are atomic', () => {
  const empty = createPlayerCombatState({ guard: 0.5 });
  assert.equal(empty.guard, 0);
  assert.equal(empty.dead, true);
  const full = createPlayerCombatState({ guard: 3, maxGuard: 3 });
  const result = resolvePlayerAttacks(full, [{ id: 'attack', damage: 1 }], { tick: Number.NaN });
  assert.equal(result.state, full);
  assert.equal(result.outcomes[0].kind, 'invalid_tick');
});

test('same-tick attack resolution is deterministic and cannot remove a second guard', () => {
  const result = resolvePlayerAttacks(createPlayerCombatState(), [
    { id: 'z-swing', damage: 1 },
    { id: 'a-swing', damage: 1 },
  ], { tick: 8 });
  assert.deepEqual(result.outcomes.map(outcome => [outcome.id, outcome.kind]), [
    ['a-swing', 'hit'],
    ['z-swing', 'same_tick'],
  ]);
  const repeated = resolvePlayerAttacks(result.state, [{ id: 'z-swing', damage: 1 }], { tick: 53 });
  assert.equal(repeated.outcomes[0].kind, 'already_resolved');
});

test('a valid parry consumes only one incoming attack and dodge avoids colliding attacks', () => {
  const parried = resolvePlayerAttacks(createPlayerCombatState(), [
    { id: 'swing-b', damage: 1 }, { id: 'swing-a', damage: 1 },
  ], { tick: 1, parryActive: true, parryableAttackIds: ['swing-a', 'swing-b'] });
  assert.equal(parried.state.guard, 1, 'the un-parried simultaneous attack still deals one ordinary hit');
  assert.equal(parried.parryConsumed, true);
  assert.equal(parried.outcomes[0].kind, 'parried');
  assert.equal(parried.outcomes[1].kind, 'hit');

  const dodged = resolvePlayerAttacks(createPlayerCombatState(), [
    { id: 'marked-strike', damage: 2, bypassProtection: true, parryable: false },
  ], { tick: 3, dodgeActive: true });
  assert.equal(dodged.state.guard, 2);
  assert.equal(dodged.outcomes[0].kind, 'dodged');
});

test('a protection-piercing hit spends its damage normally and is still dodgeable', () => {
  const state = { ...createPlayerCombatState(), protectedUntil: 50 };
  const hit = resolvePlayerAttacks(state, [{ id: 'boss-thunder', damage: 1, bypassProtection: true, parryable: false }], { tick: 10 });
  assert.equal(hit.state.guard, 1);
  assert.equal(hit.state.dead, false);
  assert.equal(hit.outcomes[0].kind, 'hit');
  assert.equal(hit.state.protectedUntil, 55);
  const sameTick = resolvePlayerAttacks({ ...createPlayerCombatState(), lastDamageTick: 10, protectedUntil: 50 }, [
    { id: 'same-tick-thunder', damage: 1, bypassProtection: true, parryable: false },
  ], { tick: 10 });
  assert.equal(sameTick.state.guard, 2, 'protection piercing does not bypass the per-tick guard cap');
  assert.equal(sameTick.outcomes[0].kind, 'same_tick');
  const parryAttempt = resolvePlayerAttacks(createPlayerCombatState(), [
    { id: 'thunder-parry-test', damage: 1, bypassProtection: true, parryable: false },
  ], { tick: 10, parryActive: true, parryableAttackIds: ['thunder-parry-test'] });
  assert.equal(parryAttempt.parryConsumed, false);
  assert.equal(parryAttempt.state.guard, 1);
  assert.equal(parryAttempt.state.dead, false);
  const lowGuard = resolvePlayerAttacks({ ...createPlayerCombatState(), guard: 1, protectedUntil: 50 }, [
    { id: 'low-guard-thunder', damage: 1, bypassProtection: true, parryable: false },
  ], { tick: 10 });
  assert.equal(lowGuard.state.guard, 0);
  assert.equal(lowGuard.state.dead, true);
  assert.equal(lowGuard.outcomes[0].kind, 'killed');
});

test('parry resolution precedes incoming damage independently of attack id order', () => {
  const state = createPlayerCombatState({ guard: 1 });
  const result = resolvePlayerAttacks(state, [
    { id: 'a-unparryable', damage: 1, parryable: false },
    { id: 'z-parryable', damage: 1 },
  ], { tick: 1, parryActive: true, parryableAttackIds: ['z-parryable'] });
  assert.equal(result.parryConsumed, true);
  assert.deepEqual(result.outcomes, [
    { id: 'z-parryable', kind: 'parried' },
    { id: 'a-unparryable', kind: 'killed' },
  ]);
});

test('enemy hit memory prevents repeated damage and a front shield blocks or breaks without health damage', () => {
  const initial = createEnemyCombatState({ health: 2, shielded: true });
  const blocked = resolveEnemyHit(initial, { id: 'light-1', damage: 1, shield: 'block' }, { tick: 5, fromFront: true });
  assert.equal(blocked.state.health, 2);
  assert.equal(blocked.outcome, 'blocked');
  const repeated = resolveEnemyHit(blocked.state, { id: 'light-1', damage: 1, shield: 'block' }, { tick: 6, fromFront: false });
  assert.equal(repeated.outcome, 'already_resolved');

  const broken = resolveEnemyHit(blocked.state, { id: 'heavy-1', damage: 1, shield: 'break', shieldStaggerTicks: 90 }, { tick: 10, fromFront: true });
  assert.equal(broken.state.health, 2);
  assert.equal(broken.state.shieldBrokenUntil, 100);
  const exposed = resolveEnemyHit(broken.state, { id: 'light-2', damage: 1, shield: 'block' }, { tick: 11, fromFront: true });
  assert.equal(exposed.state.health, 1);
  assert.equal(exposed.outcome, 'hit');
});

test('rear attacks bypass shields and lethal damage marks an enemy dead immediately', () => {
  const initial = createEnemyCombatState({ health: 1, shielded: true });
  const result = resolveEnemyHit(initial, { id: 'back-hit', damage: 1, shield: 'block' }, { tick: 0, fromFront: false });
  assert.equal(result.outcome, 'killed');
  assert.equal(result.state.alive, false);
});

test('missing target damage is rejected atomically rather than inferred from another field', () => {
  const state = createEnemyCombatState({ health: 2 });
  const before = JSON.stringify(state);
  const result = resolveEnemyHit(state, { id: 'unconfigured', power: 2 }, { tick: 0 });
  assert.equal(result.outcome, 'invalid_damage');
  assert.equal(result.state, state);
  assert.equal(JSON.stringify(state), before);
});

test('invalid attack identities and shield stagger timing cannot poison future resolution', () => {
  const enemy = createEnemyCombatState({ health: 2, shielded: true });
  const invalidId = resolveEnemyHit(enemy, { id: '', damage: 1 }, { tick: 1 });
  assert.equal(invalidId.outcome, 'invalid_attack_id');
  assert.equal(invalidId.state, enemy);
  const invalidWindow = resolveEnemyHit(enemy, { id: 'break', damage: 1, shield: 'break' }, { tick: 1 });
  assert.equal(invalidWindow.outcome, 'invalid_shield_window');
  assert.equal(invalidWindow.state, enemy);
  const valid = resolveEnemyHit(enemy, { id: 'break', damage: 1, shield: 'break', shieldStaggerTicks: 90 }, { tick: 1 });
  const expired = resolveEnemyHit(valid.state, { id: 'after-stagger', damage: 1, shield: 'block' }, { tick: 91 });
  assert.equal(expired.outcome, 'blocked', 'the shield is active again at the exact expiry tick');
});

test('combat transitions are replayable and never mutate their input state or requests', () => {
  const player = createPlayerCombatState();
  const enemy = createEnemyCombatState({ health: 2, shielded: true });
  const slots = { melee: null, ranged: null };
  const requests = [
    { enemyId: 'b', lane: 'melee', waitingTicks: 1 },
    { enemyId: 'a', lane: 'melee', waitingTicks: 2 },
  ];
  const attacks = [{ id: 'b', damage: 1 }, { id: 'a', damage: 1 }];
  const before = JSON.stringify({ player, enemy, slots, requests, attacks });
  const replay = () => ({
    player: resolvePlayerAttacks(player, attacks, { tick: 3 }),
    enemy: resolveEnemyHit(enemy, { id: 'back', damage: 1 }, { tick: 3, fromFront: false }),
    slots: allocateAttackSlots(slots, requests),
  });
  assert.deepEqual(replay(), replay());
  assert.equal(JSON.stringify({ player, enemy, slots, requests, attacks }), before);
});
