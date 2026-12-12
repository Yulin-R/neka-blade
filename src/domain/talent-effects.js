import { TALENTS } from './progression.js';

const LIGHT_ATTACKS = new Set(['light1', 'light2', 'air']);
const BASE_ATTACKS = new Set(['light1', 'light2', 'heavy', 'air']);

function hasTalent(characterConfig, talentId) {
  return Array.isArray(characterConfig?.talents) && characterConfig.talents.includes(talentId);
}

function isTick(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

export function getTalentAttackDamageBonus(characterConfig, moveId, {
  isBaseAttack = false, parryOpeningActive = false,
} = {}) {
  if (!isBaseAttack || !BASE_ATTACKS.has(moveId)) return 0;

  let bonus = 0;
  if (LIGHT_ATTACKS.has(moveId) && hasTalent(characterConfig, 'keen-edge')) {
    bonus += TALENTS['keen-edge'].additiveDamage;
  }
  if (moveId === 'heavy' && hasTalent(characterConfig, 'heavy-commitment')) {
    bonus += TALENTS['heavy-commitment'].additiveDamage;
  }
  if (parryOpeningActive && hasTalent(characterConfig, 'parry-opening')) {
    bonus += TALENTS['parry-opening'].nextBaseAttackDamage;
  }
  return bonus;
}

export function getParryOpeningExpiryTick(characterConfig, parryTick) {
  if (!hasTalent(characterConfig, 'parry-opening') || !isTick(parryTick)) return null;
  return parryTick + TALENTS['parry-opening'].durationTicks;
}

export function isParryOpeningActive(characterConfig, parryTick, tick) {
  const expiresAt = getParryOpeningExpiryTick(characterConfig, parryTick);
  return expiresAt !== null && isTick(tick) && tick >= parryTick && tick < expiresAt;
}

export function getTalentMoveSpeedBonus(characterConfig) {
  return hasTalent(characterConfig, 'swift-step') ? TALENTS['swift-step'].additiveMoveSpeed : 0;
}

export function getTalentEvasionFocusGain(characterConfig, outcome, alreadyRewardedIds = []) {
  if (!hasTalent(characterConfig, 'evasive-focus') || outcome?.kind !== 'dodged'
    || typeof outcome.id !== 'string' || !outcome.id || alreadyRewardedIds.includes(outcome.id)) return 0;
  return TALENTS['evasive-focus'].focus;
}

export function getExpeditionStartingGuard(characterConfig, baseGuard, maxGuard = 3) {
  if (!Number.isSafeInteger(baseGuard) || baseGuard < 0
    || !Number.isSafeInteger(maxGuard) || maxGuard < 0) return baseGuard;
  const bonus = hasTalent(characterConfig, 'guarded-start') ? TALENTS['guarded-start'].initialGuard : 0;
  return Math.min(maxGuard, baseGuard + bonus);
}
