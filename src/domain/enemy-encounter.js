const ENEMY_DEFINITIONS = Object.freeze({
  pursuer: Object.freeze({
    id: 'pursuer', name: '追击者', lane: 'melee', health: 2, attackRange: 1.8,
    telegraphTicks: 24, activeTicks: 3, recoveryTicks: 30, damage: 1,
    parryable: true, attackKind: 'melee',
    playerDamage: Object.freeze({
      blade: Object.freeze({ light1: 1, light2: 1, air: 1, heavy: 2 }),
      bow: Object.freeze({ light1: 1, light2: 1, air: 1, heavy: 2 }),
    }),
  }),
  crossbowman: Object.freeze({
    id: 'crossbowman', name: '弩手', lane: 'ranged', health: 2, attackRange: 9,
    telegraphTicks: 36, activeTicks: 1, recoveryTicks: 42, damage: 1,
    parryable: false, attackKind: 'projectile', projectileSpeed: 8, projectileLifetimeTicks: 90,
    playerDamage: Object.freeze({
      blade: Object.freeze({ light1: 1, light2: 1, air: 1, heavy: 2 }),
      bow: Object.freeze({ light1: 1, light2: 1, air: 1, heavy: 2 }),
    }),
  }),
  shieldbearer: Object.freeze({
    id: 'shieldbearer', name: '盾卫', lane: 'melee', health: 2, attackRange: 1.8,
    telegraphTicks: 30, activeTicks: 3, recoveryTicks: 42, damage: 1, approachSpeed: 2.8,
    parryable: true, attackKind: 'melee', shielded: true,
    playerDamage: Object.freeze({
      blade: Object.freeze({ light1: 1, light2: 1, air: 1, heavy: 2 }),
      bow: Object.freeze({ light1: 1, light2: 1, air: 1, heavy: 2 }),
    }),
  }),
  thornlancer: Object.freeze({
    id: 'thornlancer', name: '棘枪卫', lane: 'melee', health: 2, attackRange: 3.4,
    minAttackRange: 0.35, attackHalfHeight: 0.45,
    telegraphTicks: 36, activeTicks: 4, recoveryTicks: 42, damage: 1, approachSpeed: 2.6,
    parryable: true, attackKind: 'melee', interruptOnTelegraphHit: true, hitStaggerTicks: 30,
    playerDamage: Object.freeze({
      blade: Object.freeze({ light1: 1, light2: 1, air: 1, heavy: 2 }),
      bow: Object.freeze({ light1: 1, light2: 1, air: 1, heavy: 2 }),
    }),
  }),
});

export function getEnemyDefinition(typeId) {
  return ENEMY_DEFINITIONS[typeId] ?? null;
}

export function getPlayerAttackDamage(typeId, weaponId, moveId) {
  return ENEMY_DEFINITIONS[typeId]?.playerDamage?.[weaponId]?.[moveId] ?? null;
}

export function enemyMeleeReachesTarget(state, target, unit) {
  const definition = getEnemyDefinition(state?.typeId);
  if (!definition || definition.lane !== 'melee' || !Number.isFinite(unit) || unit <= 0
    || !Number.isFinite(state.x) || !Number.isFinite(state.y) || ![1, -1].includes(state.direction)
    || !Number.isFinite(target?.x) || !Number.isFinite(target?.y)) return false;
  const forward = (target.x - state.x) * state.direction / unit;
  const minimum = definition.minAttackRange;
  const withinReach = minimum === undefined ? forward > 0 && forward <= definition.attackRange
    : forward >= minimum && forward <= definition.attackRange;
  return withinReach && Math.abs(target.y - state.y) / unit <= (definition.attackHalfHeight ?? 1);
}

export function createEnemyEncounter(enemyId, typeId, { x = 0, y = 0 } = {}) {
  const definition = getEnemyDefinition(typeId);
  if (typeof enemyId !== 'string' || !enemyId.length || !definition || !Number.isFinite(x) || !Number.isFinite(y)) {
    throw new TypeError('Enemy encounter requires a known type, non-empty id, and finite position');
  }
  return {
    enemyId, typeId, x, y, alive: true, phase: 'approach', phaseTick: 0,
    waitingTicks: 0, direction: 1, attackSequence: 0, attackId: null,
    staggerTicks: 0,
  };
}

export function getEnemyAttackRequest(state, { inRange = false } = {}) {
  const definition = getEnemyDefinition(state.typeId);
  if (!state.alive || state.phase !== 'approach' || !inRange) return null;
  return { enemyId: state.enemyId, lane: definition.lane, waitingTicks: state.waitingTicks };
}

export function stepEnemyEncounter(state, { inRange = false, slotGranted = false, targetX = state.x } = {}) {
  if (!Number.isFinite(targetX)) throw new TypeError('Enemy target position must be finite');
  if (!state.alive || state.phase === 'dead') return { state, events: emptyEvents() };

  const definition = getEnemyDefinition(state.typeId);
  const next = { ...state };
  const events = emptyEvents();
  let attackFrame = state.phase === 'active';

  if (state.phase === 'approach') {
    if (!inRange) next.waitingTicks = 0;
    else if (!slotGranted) next.waitingTicks += 1;
    else {
      next.phase = 'telegraph';
      next.phaseTick = 0;
      next.waitingTicks = 0;
      next.direction = targetX >= state.x ? 1 : -1;
      next.attackSequence += 1;
      next.attackId = state.enemyId + ':attack:' + next.attackSequence;
      events.telegraphStarted = true;
    }
  } else if (state.phase === 'telegraph') {
    next.phaseTick += 1;
    if (next.phaseTick >= definition.telegraphTicks) {
      next.phase = 'active';
      next.phaseTick = 0;
      attackFrame = true;
    }
  } else if (state.phase === 'recovery') {
    next.phaseTick += 1;
    if (next.phaseTick >= definition.recoveryTicks) {
      next.phase = 'approach';
      next.phaseTick = 0;
      next.attackId = null;
      events.releaseSlot = true;
    }
  } else if (state.phase === 'staggered') {
    next.phaseTick += 1;
    if (next.phaseTick >= state.staggerTicks) {
      next.phase = 'approach';
      next.phaseTick = 0;
      next.staggerTicks = 0;
      next.attackId = null;
    }
  }

  if (attackFrame) {
    events.attack = {
      id: state.attackId, enemyId: state.enemyId, lane: definition.lane,
      kind: definition.attackKind, damage: definition.damage,
      direction: state.direction, parryable: definition.parryable, fatal: false,
      ...(definition.attackKind === 'projectile' ? {
        speed: definition.projectileSpeed, lifetimeTicks: definition.projectileLifetimeTicks,
      } : {}),
    };
    next.phaseTick += 1;
    if (next.phaseTick >= definition.activeTicks) {
      next.phase = 'recovery';
      next.phaseTick = 0;
      events.attackEnded = true;
    }
  }

  return { state: next, events };
}

export function interruptEnemyEncounter(state, { staggerTicks = 30 } = {}) {
  if (!Number.isSafeInteger(staggerTicks) || staggerTicks <= 0) {
    throw new RangeError('Stagger duration must be a positive tick count');
  }
  if (!state.alive || state.phase === 'dead') return { state, releasedSlot: false };
  const ownsSlot = ['telegraph', 'active', 'recovery'].includes(state.phase);
  return {
    state: { ...state, phase: 'staggered', phaseTick: 0, staggerTicks, attackId: null, waitingTicks: 0 },
    releasedSlot: ownsSlot,
  };
}

export function defeatEnemyEncounter(state) {
  return {
    state: { ...state, alive: false, phase: 'dead', phaseTick: 0, attackId: null, waitingTicks: 0 },
    releasedSlot: ['telegraph', 'active', 'recovery'].includes(state.phase),
  };
}

function emptyEvents() {
  return { telegraphStarted: false, attack: null, attackEnded: false, releaseSlot: false };
}
