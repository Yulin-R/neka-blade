const GUARDIAN_DEFINITION = Object.freeze({
  id: 'guardian',
  name: '断碑守卫',
  health: 12,
  hurtbox: Object.freeze({ halfWidth: 0.6, above: 1.25, below: 0.82 }),
  approachSpeed: 3,
  phaseOneMoves: Object.freeze(['stoneSlash', 'sigilArrow']),
  phaseTwoMoves: Object.freeze(['stoneSlash', 'sigilArrow', 'fallingThunder']),
  phaseTwoHealth: 6,
  coreCounterTarget: 3,
  coreOpenTicks: 120,
  coreBonusDamage: 1,
  playerDamage: Object.freeze({
    blade: Object.freeze({ light1: 1, light2: 1, air: 1, heavy: 2 }),
    bow: Object.freeze({ light1: 1, light2: 1, air: 1, heavy: 2 }),
  }),
  moves: Object.freeze({
    stoneSlash: Object.freeze({
      telegraphTicks: 36, activeTicks: 4, recoveryTicks: 42, damage: 1, parryable: true,
      kind: 'melee', minimumRange: 0.3, maximumRange: 2.8, halfHeight: 1.1,
    }),
    sigilArrow: Object.freeze({
      telegraphTicks: 45, activeTicks: 1, recoveryTicks: 48, damage: 1, parryable: true,
      kind: 'projectile', projectileSpeed: 7, projectileLifetimeTicks: 90,
    }),
    fallingThunder: Object.freeze({
      telegraphTicks: 60, activeTicks: 4, recoveryTicks: 54, damage: 1, parryable: false, bypassProtection: true,
      kind: 'ground', halfWidth: 0.65,
    }),
  }),
});

export function getGuardianDefinition() {
  return GUARDIAN_DEFINITION;
}

export function getGuardianHurtbox(state, unit) {
  const shape = GUARDIAN_DEFINITION.hurtbox;
  return { left: state.x - shape.halfWidth * unit, right: state.x + shape.halfWidth * unit,
    top: state.y - shape.above * unit, bottom: state.y + shape.below * unit };
}

export function guardianMeleeHits(state, { x, y, direction, range, halfAngle = 0.95 }, unit) {
  const box = getGuardianHurtbox(state, unit);
  if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return true;
  let polygon = [[box.left, box.top], [box.right, box.top], [box.right, box.bottom], [box.left, box.bottom]]
    .map(([px, py]) => ({ x: (px - x) * direction, y: py - y }));
  const slope = Math.tan(halfAngle);
  // Clip the body rectangle to the forward cone, then measure its nearest point to the blade origin.
  for (const distance of [point => point.x, point => slope * point.x - point.y, point => slope * point.x + point.y]) {
    const clipped = [];
    for (let index = 0; index < polygon.length; index += 1) {
      const a = polygon[index]; const b = polygon[(index + 1) % polygon.length];
      const da = distance(a); const db = distance(b);
      if (da >= 0) clipped.push(a);
      if ((da >= 0) !== (db >= 0)) {
        const t = da / (da - db);
        clipped.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    polygon = clipped;
  }
  return polygon.some((a, index) => {
    const b = polygon[(index + 1) % polygon.length];
    const dx = b.x - a.x; const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / lengthSquared)) : 0;
    return Math.hypot(a.x + t * dx, a.y + t * dy) <= range;
  });
}

export function getGuardianPlayerDamage(weaponId, moveId) {
  return GUARDIAN_DEFINITION.playerDamage[weaponId]?.[moveId] ?? null;
}

export function createGuardianEncounter(guardianId, { x = 736, y = 422 } = {}) {
  if (typeof guardianId !== 'string' || !guardianId.length || !Number.isFinite(x) || !Number.isFinite(y)) {
    throw new TypeError('Guardian encounter requires a non-empty id and finite position');
  }
  return {
    enemyId: guardianId, x, y, direction: 1, health: GUARDIAN_DEFINITION.health, alive: true,
    phase: 'approach', phaseTick: 0, tick: 0, stage: 1, moveIndex: 0,
    attackSequence: 0, attackId: null, moveId: null, lockedTarget: null,
    countersTowardCore: 0, coreOpenUntil: 0, counterableAttacks: [], counteredAttackIds: [],
    resolvedAttackIds: [],
  };
}

export function stepGuardianEncounter(state, { targetX = state.x, targetY = state.y, unit = 100 } = {}) {
  if (!Number.isFinite(targetX) || !Number.isFinite(targetY) || !Number.isFinite(unit) || unit <= 0) {
    throw new TypeError('Guardian target and unit must be finite, with a positive unit');
  }
  if (!state.alive || state.phase === 'dead') return { state, events: emptyEvents() };

  const tick = state.tick + 1;
  const next = {
    ...state, tick,
    counterableAttacks: state.counterableAttacks.filter(attack => attack.expiresAt >= tick),
  };
  const events = emptyEvents();
  let attackFrame = state.phase === 'active';

  if (next.stage === 1 && (next.health <= GUARDIAN_DEFINITION.phaseTwoHealth || tick < next.coreOpenUntil)) {
    next.stage = 2;
  }

  if (state.phase === 'approach') {
    const delta = targetX - state.x;
    const distance = Math.abs(delta) / unit;
    const moves = next.stage === 1 ? GUARDIAN_DEFINITION.phaseOneMoves : GUARDIAN_DEFINITION.phaseTwoMoves;
    const moveId = moves[next.moveIndex % moves.length];
    if (moveId === 'stoneSlash' && distance > GUARDIAN_DEFINITION.moves.stoneSlash.maximumRange) {
      events.approachVelocityX = Math.sign(delta) * GUARDIAN_DEFINITION.approachSpeed * unit;
      next.direction = Math.sign(delta) || state.direction;
    } else {
      startNextAttack(state, next, events, targetX, targetY);
      return { state: next, events };
    }
  } else if (state.phase === 'telegraph') {
    next.phaseTick += 1;
    if (next.phaseTick >= GUARDIAN_DEFINITION.moves[state.moveId].telegraphTicks) {
      next.phase = 'active';
      next.phaseTick = 0;
      attackFrame = true;
    }
  } else if (state.phase === 'recovery') {
    next.phaseTick += 1;
    if (next.phaseTick >= GUARDIAN_DEFINITION.moves[state.moveId].recoveryTicks) {
      next.phase = 'approach';
      next.phaseTick = 0;
      next.attackId = null;
      next.moveId = null;
      next.lockedTarget = null;
      events.releaseSlot = true;
    }
  }

  if (attackFrame) {
    const move = GUARDIAN_DEFINITION.moves[state.moveId];
    const attack = {
      id: state.attackId, enemyId: state.enemyId, moveId: state.moveId, kind: move.kind,
      damage: move.damage, direction: state.direction, parryable: move.parryable,
      ...(move.bypassProtection ? { bypassProtection: true } : {}),
      ...(move.kind === 'projectile' ? { speed: move.projectileSpeed, lifetimeTicks: move.projectileLifetimeTicks } : {}),
      ...(state.moveId === 'sigilArrow' ? { lockedTarget: state.lockedTarget } : {}),
      ...(state.moveId === 'fallingThunder' ? { lockedX: state.lockedTarget.x, halfWidth: move.halfWidth } : {}),
    };
    events.attack = attack;
    const expiresAt = state.moveId === 'sigilArrow'
      ? tick + move.projectileLifetimeTicks - 1 : tick;
    if (move.parryable && !next.counterableAttacks.some(candidate => candidate.id === attack.id)) {
      next.counterableAttacks = [...next.counterableAttacks, { id: attack.id, moveId: state.moveId, expiresAt }];
    }
    next.phaseTick += 1;
    if (next.phaseTick >= move.activeTicks) {
      next.phase = 'recovery';
      next.phaseTick = 0;
      events.attackEnded = true;
    }
  }

  return { state: next, events };
}

export function resolveGuardianCounter(state, { attackId, kind } = {}) {
  if (!state.alive || state.phase === 'dead') {
    return { state, outcome: 'ignored_dead', events: { coreOpened: false }, reflectedAttack: null };
  }
  const attack = state.counterableAttacks.find(candidate => candidate.id === attackId && candidate.expiresAt >= state.tick);
  if (!attack) return { state, outcome: 'not_counterable', events: { coreOpened: false }, reflectedAttack: null };
  if (state.counteredAttackIds.includes(attackId)) {
    return { state, outcome: 'already_countered', events: { coreOpened: false }, reflectedAttack: null };
  }
  if ((kind === 'parry' && attack.moveId !== 'stoneSlash')
    || (kind === 'reflect' && attack.moveId !== 'sigilArrow')
    || !['parry', 'reflect'].includes(kind)) {
    return { state, outcome: 'not_counterable', events: { coreOpened: false }, reflectedAttack: null };
  }

  const counteredAttackIds = [...state.counteredAttackIds, attackId];
  const next = { ...state, counteredAttackIds };
  if (kind === 'parry' && state.attackId === attackId) {
    next.phase = 'recovery';
    next.phaseTick = 0;
  }
  const reflectedAttack = kind === 'reflect' ? {
    id: attackId + ':reflected', targetEnemyId: state.enemyId, damage: 1, speed: GUARDIAN_DEFINITION.moves.sigilArrow.projectileSpeed,
  } : null;
  let coreOpened = false;
  if (state.tick >= state.coreOpenUntil) {
    next.countersTowardCore += 1;
    if (next.countersTowardCore >= GUARDIAN_DEFINITION.coreCounterTarget) {
      next.countersTowardCore = 0;
      next.coreOpenUntil = state.tick + GUARDIAN_DEFINITION.coreOpenTicks;
      next.stage = 2;
      coreOpened = true;
    }
  }
  return { state: next, outcome: 'countered', events: { coreOpened }, reflectedAttack };
}

export function guardianAttackReachesTarget(state, target, unit) {
  if (!Number.isFinite(unit) || unit <= 0 || !Number.isFinite(state?.x) || !Number.isFinite(state?.y)
    || !Number.isFinite(target?.x) || !Number.isFinite(target?.y)) return false;
  const move = GUARDIAN_DEFINITION.moves[state.moveId];
  if (state.moveId === 'stoneSlash' && [1, -1].includes(state.direction)) {
    const forward = (target.x - state.x) * state.direction / unit;
    return forward >= move.minimumRange && forward <= move.maximumRange
      && Math.abs(target.y - state.y) / unit <= move.halfHeight;
  }
  if (state.moveId === 'fallingThunder' && Number.isFinite(state.lockedTarget?.x)) {
    return Math.abs(target.x - state.lockedTarget.x) / unit <= move.halfWidth;
  }
  return false;
}

export function damageGuardianEncounter(state, attack) {
  if (!state.alive || state.phase === 'dead') return { state, outcome: 'ignored_dead', baseDamage: 0, bonusDamage: 0 };
  if (typeof attack?.id !== 'string' || !attack.id.length) {
    return { state, outcome: 'invalid_attack_id', baseDamage: 0, bonusDamage: 0 };
  }
  if (state.resolvedAttackIds.includes(attack.id)) {
    return { state, outcome: 'already_resolved', baseDamage: 0, bonusDamage: 0 };
  }
  if (!Number.isFinite(attack.damage) || attack.damage <= 0) {
    return { state, outcome: 'invalid_damage', baseDamage: 0, bonusDamage: 0 };
  }

  const bonusDamage = state.tick < state.coreOpenUntil ? GUARDIAN_DEFINITION.coreBonusDamage : 0;
  const health = Math.max(0, state.health - attack.damage - bonusDamage);
  const stage = state.stage === 1 && health <= GUARDIAN_DEFINITION.phaseTwoHealth ? 2 : state.stage;
  const alive = health > 0;
  return {
    state: {
      ...state, health, alive, stage, phase: alive ? state.phase : 'dead',
      resolvedAttackIds: [...state.resolvedAttackIds, attack.id],
    },
    outcome: alive ? 'hit' : 'killed', baseDamage: attack.damage, bonusDamage,
  };
}

function startNextAttack(state, next, events, targetX, targetY) {
  const moves = next.stage === 1 ? GUARDIAN_DEFINITION.phaseOneMoves : GUARDIAN_DEFINITION.phaseTwoMoves;
  const moveId = moves[state.moveIndex % moves.length];
  next.moveIndex = (state.moveIndex + 1) % moves.length;
  next.phase = 'telegraph';
  next.phaseTick = 0;
  next.moveId = moveId;
  next.attackSequence += 1;
  next.attackId = next.enemyId + ':attack:' + next.attackSequence;
  next.direction = targetX >= state.x ? 1 : -1;
  next.lockedTarget = { x: targetX, y: targetY };
  events.telegraphStarted = true;
  events.moveId = moveId;
  events.attackId = next.attackId;
  events.lockedTarget = next.lockedTarget;
}

function emptyEvents() {
  return { telegraphStarted: false, moveId: null, attackId: null, lockedTarget: null,
    attack: null, attackEnded: false, releaseSlot: false, approachVelocityX: 0 };
}
