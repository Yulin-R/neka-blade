import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGuardianEncounter, damageGuardianEncounter, getGuardianDefinition, getGuardianPlayerDamage, guardianAttackReachesTarget,
  resolveGuardianCounter, stepGuardianEncounter,
} from '../src/domain/guardian-encounter.js';
import { getGuardianHurtbox, guardianMeleeHits } from '../src/domain/guardian-encounter.js';

test('guardian body includes the visible head and melee sectors intersect the body instead of its center', () => {
  const state = createGuardianEncounter('head-test', { x: 736, y: 422 });
  const box = getGuardianHurtbox(state, 32);
  assert.equal(box.top, 382);
  assert.ok(box.left <= 717 && box.bottom >= 448);
  assert.equal(guardianMeleeHits(state, { x: 722, y: 390, direction: 1, range: 50 }, 32), true);
  assert.equal(guardianMeleeHits(state, { x: 750, y: 390, direction: -1, range: 50 }, 32), true);
  assert.equal(guardianMeleeHits(state, { x: 690, y: 400, direction: -1, range: 50 }, 32), false);
  assert.equal(guardianMeleeHits(state, { x: box.left - 32.01, y: 390, direction: 1, range: 32 }, 32), false);
  assert.equal(guardianMeleeHits(state, { x: box.left - 32, y: 390, direction: 1, range: 32 }, 32), true);
  assert.equal(guardianMeleeHits(state, { x: 690, y: 300, direction: 1, range: 32 }, 32), false);
});

function step(state, options = {}) {
  return stepGuardianEncounter(state, { targetX: 900, targetY: 422, unit: 100, ...options });
}

function reachActive(state, telegraphTicks) {
  let current = state;
  for (let tick = 1; tick < telegraphTicks; tick += 1) {
    const result = step(current);
    assert.equal(result.events.attack, null);
    current = result.state;
  }
  return step(current);
}

function finishAttack(state) {
  let current = state;
  while (current.phase === 'active' || current.phase === 'recovery') current = step(current).state;
  return current;
}

function beginMove(state, moveId, telegraphTicks) {
  const started = step(state);
  assert.equal(started.events.telegraphStarted, true);
  assert.equal(started.events.moveId, moveId);
  return reachActive(started.state, telegraphTicks);
}

test('guardian definition fixes the first-slice health, approach speed, and readable move timings', () => {
  const definition = getGuardianDefinition();
  assert.equal(definition.health, 12);
  assert.equal(definition.approachSpeed, 3);
  assert.deepEqual(definition.phaseOneMoves, ['stoneSlash', 'sigilArrow']);
  assert.deepEqual(definition.phaseTwoMoves, ['stoneSlash', 'sigilArrow', 'fallingThunder']);
  assert.deepEqual(definition.moves.stoneSlash, {
    telegraphTicks: 36, activeTicks: 4, recoveryTicks: 42, damage: 1, parryable: true,
    kind: 'melee', minimumRange: 0.3, maximumRange: 2.8, halfHeight: 1.1,
  });
  assert.deepEqual(definition.moves.sigilArrow, {
    telegraphTicks: 45, activeTicks: 1, recoveryTicks: 48, damage: 1, parryable: true,
    kind: 'projectile', projectileSpeed: 7, projectileLifetimeTicks: 90,
  });
  assert.deepEqual(definition.moves.fallingThunder, {
    telegraphTicks: 60, activeTicks: 4, recoveryTicks: 54, damage: 1, parryable: false, bypassProtection: true,
    kind: 'ground', halfWidth: 0.65,
  });
});

test('guardian approach asks Arcade to move at 3 units per second without integrating position', () => {
  const initial = createGuardianEncounter('guardian-a');
  const approaching = stepGuardianEncounter(initial, { targetX: 1300, targetY: 500, unit: 100 });
  assert.equal(approaching.state.x, 736);
  assert.equal(approaching.events.approachVelocityX, 300);
  assert.equal(approaching.state.phase, 'approach');
  assert.equal(approaching.events.telegraphStarted, false);

  const started = stepGuardianEncounter(approaching.state, { targetX: 100, targetY: 500, unit: 100 });
  assert.equal(started.events.telegraphStarted, false);
  assert.equal(started.events.approachVelocityX, -300);
  assert.equal(started.state.x, 736);
  assert.deepEqual(initial, createGuardianEncounter('guardian-a'));
});

test('phase one emits a four-tick locked slash, then cycles to a single locked arrow', () => {
  let state = createGuardianEncounter('guardian-a');
  const slash = beginMove(state, 'stoneSlash', 36);
  assert.equal(slash.events.attack.moveId, 'stoneSlash');
  assert.equal(slash.events.attack.direction, 1);
  assert.equal(slash.events.attack.parryable, true);
  assert.equal(slash.events.attackEnded, false);
  state = slash.state;

  for (let tick = 1; tick < 4; tick += 1) {
    const active = step(state, { targetX: 500 });
    assert.equal(active.events.attack.id, slash.events.attack.id);
    assert.equal(active.events.attack.direction, 1);
    state = active.state;
    if (tick === 3) assert.equal(active.events.attackEnded, true);
  }
  for (let tick = 0; tick < 42; tick += 1) state = step(state).state;

  const arrowStart = step(state, { targetX: 1100, targetY: 390 });
  assert.equal(arrowStart.events.moveId, 'sigilArrow');
  assert.equal(arrowStart.events.telegraphStarted, true);
  assert.deepEqual(arrowStart.events.lockedTarget, { x: 1100, y: 390 });
  const arrow = reachActive(arrowStart.state, 45);
  assert.equal(arrow.events.attack.moveId, 'sigilArrow');
  assert.equal(arrow.events.attack.kind, 'projectile');
  assert.equal(arrow.events.attack.speed, 7);
  assert.equal(arrow.events.attack.lifetimeTicks, 90);
  assert.deepEqual(arrow.events.attack.lockedTarget, { x: 1100, y: 390 });
  assert.equal(arrow.events.attackEnded, true);
  assert.equal(step(arrow.state).events.attack, null);
});

test('one slash cannot be counted repeatedly; three independent counters open the core and unlock phase two', () => {
  const initial = createGuardianEncounter('guardian-a');
  let slash = beginMove(initial, 'stoneSlash', 36);
  const first = resolveGuardianCounter(slash.state, { attackId: slash.events.attack.id, kind: 'parry' });
  assert.equal(first.outcome, 'countered');
  assert.equal(first.state.countersTowardCore, 1);
  assert.equal(first.state.phase, 'recovery');
  assert.equal(first.state.phaseTick, 0);
  assert.equal(step(first.state).events.attack, null, 'a parried slash immediately stops its remaining active frames');
  const duplicate = resolveGuardianCounter(first.state, { attackId: slash.events.attack.id, kind: 'parry' });
  assert.equal(duplicate.outcome, 'already_countered');
  assert.equal(duplicate.state.countersTowardCore, 1);
  let state = finishAttack(first.state);

  const arrow = beginMove(state, 'sigilArrow', 45);
  const reflected = resolveGuardianCounter(arrow.state, { attackId: arrow.events.attack.id, kind: 'reflect' });
  assert.equal(reflected.outcome, 'countered');
  assert.deepEqual(reflected.reflectedAttack, {
    id: arrow.events.attack.id + ':reflected',
    targetEnemyId: 'guardian-a',
    damage: 1,
    speed: 7,
  });
  state = finishAttack(reflected.state);

  slash = beginMove(state, 'stoneSlash', 36);
  const opened = resolveGuardianCounter(slash.state, { attackId: slash.events.attack.id, kind: 'parry' });
  assert.equal(opened.events.coreOpened, true);
  assert.equal(opened.state.coreOpenUntil, opened.state.tick + 120);
  assert.equal(opened.state.stage, 2);
});

test('core grants one bonus damage per attack through the last open tick, then closes', () => {
  let state = createGuardianEncounter('guardian-a');
  let slash = beginMove(state, 'stoneSlash', 36);
  let counter = resolveGuardianCounter(slash.state, { attackId: slash.events.attack.id, kind: 'parry' });
  state = finishAttack(counter.state);
  const arrow = beginMove(state, 'sigilArrow', 45);
  counter = resolveGuardianCounter(arrow.state, { attackId: arrow.events.attack.id, kind: 'reflect' });
  state = finishAttack(counter.state);
  slash = beginMove(state, 'stoneSlash', 36);
  counter = resolveGuardianCounter(slash.state, { attackId: slash.events.attack.id, kind: 'parry' });
  assert.equal(counter.events.coreOpened, true);
  state = counter.state;
  const openUntil = state.coreOpenUntil;
  const hit = damageGuardianEncounter(state, { id: 'blade-heavy-1', damage: 2 });
  assert.equal(hit.outcome, 'hit');
  assert.equal(hit.baseDamage, 2);
  assert.equal(hit.bonusDamage, 1);
  assert.equal(hit.state.health, 9);
  assert.equal(hit.state.stage, 2);
  const duplicate = damageGuardianEncounter(hit.state, { id: 'blade-heavy-1', damage: 2 });
  assert.equal(duplicate.outcome, 'already_resolved');
  assert.equal(duplicate.state.health, 9);
  state = hit.state;

  for (let tick = hit.state.tick; tick < openUntil - 1; tick += 1) state = step(state).state;
  const lastOpen = damageGuardianEncounter(state, { id: 'blade-heavy-2', damage: 2 });
  assert.equal(lastOpen.bonusDamage, 1);
  const closedState = step(lastOpen.state).state;
  const afterClose = damageGuardianEncounter(closedState, { id: 'blade-heavy-3', damage: 2 });
  assert.equal(afterClose.bonusDamage, 0);
  assert.equal(afterClose.state.health, 4);
});

test('six health unlocks phase two immediately; lightning pierces protection and cannot be countered', () => {
  let state = createGuardianEncounter('guardian-a');
  state = damageGuardianEncounter(state, { id: 'heavy-a', damage: 2 }).state;
  state = damageGuardianEncounter(state, { id: 'heavy-b', damage: 2 }).state;
  state = damageGuardianEncounter(state, { id: 'heavy-c', damage: 2 }).state;
  assert.equal(state.health, 6);
  assert.equal(state.stage, 2);

  const slash = beginMove(state, 'stoneSlash', 36);
  state = finishAttack(slash.state);
  const arrow = beginMove(state, 'sigilArrow', 45);
  state = finishAttack(arrow.state);
  const lightning = beginMove(state, 'fallingThunder', 60);
  assert.equal(lightning.events.attack.bypassProtection, true);
  assert.equal(lightning.events.attack.parryable, false);
  assert.equal(lightning.events.attack.lockedX, 900);
  const refused = resolveGuardianCounter(lightning.state, { attackId: lightning.events.attack.id, kind: 'parry' });
  assert.equal(refused.outcome, 'not_counterable');
  state = lightning.state;
  for (let tick = 1; tick < 4; tick += 1) {
    const active = step(state, { targetX: 500 });
    assert.equal(active.events.attack.id, lightning.events.attack.id);
    assert.equal(active.events.attack.lockedX, 900);
    assert.equal(active.events.attackEnded, tick === 3);
    state = active.state;
  }
  for (let tick = 1; tick < 54; tick += 1) {
    const recovery = step(state);
    assert.equal(recovery.state.phase, 'recovery');
    assert.equal(recovery.events.attack, null);
    state = recovery.state;
  }
  const recovered = step(state);
  assert.equal(recovered.state.phase, 'approach');
  assert.equal(recovered.events.releaseSlot, true);
  assert.equal(step(recovered.state).events.moveId, 'stoneSlash');
});

test('slash geometry mirrors its locked direction and lightning stays on its locked ground line', () => {
  const state = { ...createGuardianEncounter('guardian-a', { x: 100, y: 200 }), moveId: 'stoneSlash' };
  const reaches = (x, y, direction = 1) => guardianAttackReachesTarget({ ...state, direction }, { x, y }, 100);
  assert.equal(reaches(130, 310), true);
  assert.equal(reaches(380, 90), true);
  assert.equal(reaches(129.99, 200), false);
  assert.equal(reaches(380.01, 200), false);
  assert.equal(reaches(200, 310.01), false);
  assert.equal(reaches(99, 200), false);
  assert.equal(reaches(70, 200, -1), true);
  assert.equal(reaches(200, 200, 0), false);

  const lightning = { ...state, moveId: 'fallingThunder', lockedTarget: { x: 400, y: 200 } };
  assert.equal(guardianAttackReachesTarget(lightning, { x: 335, y: -100 }, 100), true, 'jumping does not leave the column');
  assert.equal(guardianAttackReachesTarget(lightning, { x: 465, y: 200 }, 100), true);
  assert.equal(guardianAttackReachesTarget(lightning, { x: 465.01, y: 200 }, 100), false);
  assert.equal(guardianAttackReachesTarget(lightning, { x: 334.99, y: 200 }, 100), false);
  assert.equal(guardianAttackReachesTarget({ ...state, moveId: 'sigilArrow' }, { x: 100, y: 200 }, 100), false,
    'arrows require their real projectile path rather than direct target-range hits');
  assert.equal(guardianAttackReachesTarget(state, { x: Number.NaN, y: 200 }, 100), false);
  assert.equal(guardianAttackReachesTarget(state, { x: 200, y: 200 }, 0), false);
});

test('projectile reflection requires the emitted arrow and expires with the 90-tick flight lifetime', () => {
  const slash = beginMove(createGuardianEncounter('guardian-a'), 'stoneSlash', 36);
  const arrow = beginMove(finishAttack(slash.state), 'sigilArrow', 45);
  assert.equal(resolveGuardianCounter(arrow.state, { attackId: 'unknown', kind: 'reflect' }).outcome, 'not_counterable');
  assert.equal(resolveGuardianCounter(arrow.state, { attackId: arrow.events.attack.id, kind: 'parry' }).outcome, 'not_counterable');
  assert.equal(resolveGuardianCounter(arrow.state, { attackId: arrow.events.attack.id, kind: 'reflect' }).state.health, 12,
    'reflection creates a projectile and only a later real hit damages the guardian');
  let state = arrow.state;
  for (let tick = 0; tick < 89; tick += 1) state = step(state).state;
  assert.equal(resolveGuardianCounter(state, { attackId: arrow.events.attack.id, kind: 'reflect' }).outcome, 'countered');
  state = step(state).state;
  assert.equal(resolveGuardianCounter(state, { attackId: arrow.events.attack.id, kind: 'reflect' }).outcome, 'not_counterable');
});

test('blade and bow damage are explicit; invalid or repeated hits cannot kill or advance a dead guardian', () => {
  for (const weaponId of ['blade', 'bow']) {
    for (const moveId of ['light1', 'light2', 'air']) assert.equal(getGuardianPlayerDamage(weaponId, moveId), 1);
    assert.equal(getGuardianPlayerDamage(weaponId, 'heavy'), 2);
  }
  assert.equal(getGuardianPlayerDamage('unknown', 'heavy'), null);
  assert.equal(getGuardianPlayerDamage('blade', 'unknown'), null);
  const initial = createGuardianEncounter('guardian-a');
  for (const damage of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    const invalid = damageGuardianEncounter(initial, { id: 'invalid', damage });
    assert.equal(invalid.outcome, 'invalid_damage');
    assert.strictEqual(invalid.state, initial);
  }
  assert.equal(damageGuardianEncounter(initial, { damage: 1 }).outcome, 'invalid_attack_id');
  const killed = damageGuardianEncounter(initial, { id: 'final', damage: 99 });
  assert.equal(killed.outcome, 'killed');
  assert.equal(killed.state.health, 0);
  assert.equal(killed.state.alive, false);
  assert.equal(killed.state.phase, 'dead');
  assert.strictEqual(step(killed.state).state, killed.state);
  assert.equal(step(killed.state).events.attack, null);
  assert.equal(damageGuardianEncounter(killed.state, { id: 'extra', damage: 1 }).outcome, 'ignored_dead');
  assert.equal(resolveGuardianCounter(killed.state, { attackId: 'unknown', kind: 'parry' }).outcome, 'ignored_dead');
});
