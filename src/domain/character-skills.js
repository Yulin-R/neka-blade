const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = reason => ({ ok: false, reason });

export const DEFAULT_WANDERER_SKILL_LOADOUT = Object.freeze({
  passiveId: 'flowing-mind',
  activeId: 'wind-step',
});

export const WANDERER_PASSIVES = Object.freeze({
  'flowing-mind': Object.freeze({
    id: 'flowing-mind', name: '游心', parryFocusBonus: 5,
  }),
  drifting: Object.freeze({
    id: 'drifting', name: '漂泊', additiveMoveSpeed: 0.10,
  }),
});

export const WANDERER_ACTIVES = Object.freeze({
  concentration: Object.freeze({
    id: 'concentration', name: '凝神', focusCost: 50, cooldownTicks: 180,
    durationTicks: 60, enemyTimeScale: 0.4,
  }),
  'wind-step': Object.freeze({
    id: 'wind-step', name: '疾风步', focusCost: 25, cooldownTicks: 300,
    speedMultiplier: 5, maxDistance: 5,
  }),
  'wind-wave': Object.freeze({
    id: 'wind-wave', name: '风浪', focusCost: 30, cooldownTicks: 420,
    radius: 4, pushDistance: 2, pushDurationTicks: 12,
    bossMoveSpeedScale: 0.7, bossDurationTicks: 180,
  }),
});

function isSkillLoadout(value) {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  return keys.length === 2 && Object.hasOwn(value, 'passiveId') && Object.hasOwn(value, 'activeId')
    && typeof value.passiveId === 'string' && typeof value.activeId === 'string'
    && Object.hasOwn(WANDERER_PASSIVES, value.passiveId)
    && Object.hasOwn(WANDERER_ACTIVES, value.activeId);
}

// A missing field is the v1-save compatibility path; a present bad value is rejected.
export function resolveWandererSkillLoadout(characterConfig) {
  if (!isRecord(characterConfig)) return fail('invalid_character_config');
  if (!Object.hasOwn(characterConfig, 'skillLoadout')) {
    return { ok: true, loadout: { ...DEFAULT_WANDERER_SKILL_LOADOUT }, isLegacyDefault: true };
  }
  if (!isSkillLoadout(characterConfig.skillLoadout)) return fail('invalid_skill_loadout');
  return { ok: true, loadout: { ...characterConfig.skillLoadout }, isLegacyDefault: false };
}

export function getWandererPassiveEffects(characterConfig) {
  const resolved = resolveWandererSkillLoadout(characterConfig);
  if (!resolved.ok) return resolved;
  const passive = WANDERER_PASSIVES[resolved.loadout.passiveId];
  return {
    ok: true,
    parryFocusBonus: passive.parryFocusBonus ?? 0,
    additiveMoveSpeed: passive.additiveMoveSpeed ?? 0,
  };
}

function isResourceSnapshot(resources) {
  return isRecord(resources)
    && Number.isFinite(resources.focus) && resources.focus >= 0 && resources.focus <= 100
    && isRecord(resources.cooldowns)
    && Object.values(resources.cooldowns).every(ticks => Number.isSafeInteger(ticks) && ticks >= 0);
}

export function attemptWandererSkillCast(characterConfig, resources, { phase, actionKind } = {}) {
  const resolved = resolveWandererSkillLoadout(characterConfig);
  if (!resolved.ok) return resolved;
  if (!isResourceSnapshot(resources)) return fail('invalid_resources');
  if (!['combat', 'boss'].includes(phase)) return fail('not_in_combat');
  if (actionKind !== 'idle') return fail('action_busy');

  const skillId = resolved.loadout.activeId;
  const skill = WANDERER_ACTIVES[skillId];
  const cooldown = Object.hasOwn(resources.cooldowns, 'characterSkill')
    ? resources.cooldowns.characterSkill : 0;
  if (cooldown > 0) return fail('skill_on_cooldown');
  if (resources.focus < skill.focusCost) return fail('insufficient_focus');

  const next = structuredClone(resources);
  next.focus -= skill.focusCost;
  next.cooldowns.characterSkill = skill.cooldownTicks;
  return { ok: true, skillId, skill, resources: next };
}
