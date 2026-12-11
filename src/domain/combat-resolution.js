const ATTACK_LANES = ['melee', 'ranged'];
const DEFAULT_GUARD = 2;
const DEFAULT_MAX_GUARD = 3;
const HIT_PROTECTION_TICKS = 45;

function compareIds(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function validId(value) {
  return typeof value === 'string' && value.length > 0;
}

function validWaitingTicks(value) {
  return value === undefined || (Number.isSafeInteger(value) && value >= 0);
}

function validTick(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

export function allocateAttackSlots(current = {}, requests = [], released = []) {
  const releaseSet = new Set(released);
  const slots = Object.fromEntries(ATTACK_LANES.map(lane => [
    lane, releaseSet.has(current[lane]) ? null : (current[lane] ?? null),
  ]));
  const candidates = requests.filter(request => request.eligible !== false
    && ATTACK_LANES.includes(request.lane) && validId(request.enemyId)
    && validWaitingTicks(request.waitingTicks)
    && slots[request.lane] !== request.enemyId);
  const granted = [];
  const denied = [];
  const seen = new Set();

  for (const request of candidates.sort((a, b) =>
    ATTACK_LANES.indexOf(a.lane) - ATTACK_LANES.indexOf(b.lane)
      || (b.waitingTicks ?? 0) - (a.waitingTicks ?? 0)
      || compareIds(String(a.enemyId), String(b.enemyId)))) {
    if (seen.has(request.enemyId)) continue;
    seen.add(request.enemyId);
    if (slots[request.lane] === null) {
      slots[request.lane] = request.enemyId;
      granted.push(request.enemyId);
    } else if (slots[request.lane] !== request.enemyId) {
      denied.push(request.enemyId);
    }
  }

  return { slots, granted, denied };
}

export function createPlayerCombatState({ guard = DEFAULT_GUARD, maxGuard = DEFAULT_MAX_GUARD } = {}) {
  const safeMaxGuard = Number.isSafeInteger(maxGuard) && maxGuard > 0 ? maxGuard : DEFAULT_MAX_GUARD;
  const safeGuard = Number.isFinite(guard) ? guard : 0;
  const boundedGuard = Math.max(0, Math.min(safeMaxGuard, Math.floor(safeGuard)));
  return {
    guard: boundedGuard, maxGuard: safeMaxGuard,
    protectedUntil: 0, lastDamageTick: null, dead: boundedGuard <= 0, resolvedAttackIds: [],
  };
}

export function resolvePlayerAttacks(state, attacks, {
  tick, parryActive = false, parryableAttackIds = [], dodgeActive = false,
} = {}) {
  if (!validTick(tick)) {
    return { state, outcomes: attacks.map(attack => ({ id: attack.id ?? null, kind: 'invalid_tick' })), parryConsumed: false };
  }
  const resolved = new Set(state.resolvedAttackIds);
  const outcomes = [];
  let guard = state.guard;
  let dead = state.dead;
  let protectedUntil = state.protectedUntil;
  let lastDamageTick = state.lastDamageTick;
  const parryable = new Set(parryableAttackIds);
  const candidates = [...attacks].sort((a, b) =>
    Number(Boolean(b.fatal)) - Number(Boolean(a.fatal)) || compareIds(String(a.id), String(b.id)));
  const parriedAttack = !dead && !dodgeActive && parryActive
    ? candidates.find(attack => !resolved.has(attack.id) && !attack.fatal
      && attack.parryable !== false && parryable.has(attack.id))
    : undefined;
  const parryConsumed = Boolean(parriedAttack);
  if (parriedAttack) candidates.sort((a, b) =>
    Number(b.id === parriedAttack.id) - Number(a.id === parriedAttack.id));

  for (const attack of candidates) {
    if (!validId(attack.id)) {
      outcomes.push({ id: attack.id ?? null, kind: 'invalid_attack_id' });
      continue;
    }
    if (resolved.has(attack.id)) {
      outcomes.push({ id: attack.id, kind: 'already_resolved' });
      continue;
    }
    if (!Number.isFinite(attack.damage) || attack.damage <= 0) {
      outcomes.push({ id: attack.id, kind: 'invalid_damage' });
      continue;
    }
    resolved.add(attack.id);
    let kind;
    if (attack.id === parriedAttack?.id) kind = 'parried';
    else if (dead) kind = 'ignored_dead';
    else if (dodgeActive) kind = 'dodged';
    else if (attack.fatal) {
      guard = 0;
      dead = true;
      lastDamageTick = tick;
      kind = 'fatal';
    } else if (lastDamageTick === tick) kind = 'same_tick';
    else if (tick < protectedUntil) kind = 'protected';
    else {
      guard = Math.max(0, guard - attack.damage);
      protectedUntil = tick + HIT_PROTECTION_TICKS;
      lastDamageTick = tick;
      dead = guard === 0;
      kind = dead ? 'killed' : 'hit';
    }
    outcomes.push({ id: attack.id, kind });
  }

  return {
    state: { ...state, guard, protectedUntil, lastDamageTick, dead, resolvedAttackIds: [...resolved] },
    outcomes, parryConsumed,
  };
}

export function createEnemyCombatState({ health, shielded = false, shieldBrokenUntil = 0 } = {}) {
  const safeHealth = Number.isFinite(health) && health > 0 ? health : 0;
  const safeShieldBrokenUntil = validTick(shieldBrokenUntil) ? shieldBrokenUntil : 0;
  return { health: safeHealth, alive: safeHealth > 0, shielded, shieldBrokenUntil: safeShieldBrokenUntil, resolvedAttackIds: [] };
}

export function resolveEnemyHit(state, attack, { tick, fromFront = true } = {}) {
  if (!state.alive) return { state, outcome: 'ignored_dead' };
  if (!validTick(tick)) return { state, outcome: 'invalid_tick' };
  if (!validId(attack.id)) return { state, outcome: 'invalid_attack_id' };
  if (state.resolvedAttackIds.includes(attack.id)) return { state, outcome: 'already_resolved' };
  if (!Number.isFinite(attack.damage) || attack.damage <= 0) return { state, outcome: 'invalid_damage' };
  const resolvedAttackIds = [...state.resolvedAttackIds, attack.id];
  const shieldActive = state.shielded && tick >= state.shieldBrokenUntil;

  if (shieldActive && fromFront && attack.shield === 'block') {
    return { state: { ...state, resolvedAttackIds }, outcome: 'blocked' };
  }
  if (shieldActive && fromFront && attack.shield === 'break') {
    if (!Number.isFinite(attack.shieldStaggerTicks) || attack.shieldStaggerTicks <= 0) {
      return { state, outcome: 'invalid_shield_window' };
    }
    return {
      state: { ...state, shieldBrokenUntil: tick + attack.shieldStaggerTicks, resolvedAttackIds },
      outcome: 'shield_broken',
    };
  }

  const health = Math.max(0, state.health - attack.damage);
  return {
    state: { ...state, health, alive: health > 0, resolvedAttackIds },
    outcome: health === 0 ? 'killed' : 'hit',
  };
}
