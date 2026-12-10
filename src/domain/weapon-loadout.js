// Pure equipment rules: registries are supplied by the composition layer.
const lookup = (registry, id) => typeof id === 'string' && Object.hasOwn(registry, id) ? registry[id] : undefined;

export function createWeaponLoadout(weaponId, instanceId, weapons) {
  const weapon = lookup(weapons, weaponId);
  if (!weapon) return { ok: false, reason: 'unknown_weapon' };
  if (typeof instanceId !== 'string' || !instanceId.trim()) return { ok: false, reason: 'invalid_weapon_instance' };
  return { ok: true, loadout: Object.freeze({ instanceId, weaponId, weaponSkillId: weapon.defaultWeaponSkillId }) };
}

export function replaceWeaponSkill(loadout, skillId, { phase, weapons, skills }) {
  if (phase !== 'camp') return { ok: false, reason: 'loadout_locked' };
  const weapon = lookup(weapons, loadout.weaponId);
  if (!weapon) return { ok: false, reason: 'unknown_weapon' };
  if (skillId !== null) {
    const skill = lookup(skills, skillId);
    if (!skill) return { ok: false, reason: 'unknown_weapon_skill' };
    if (skill.canEquip?.(weapon) !== true) return { ok: false, reason: 'incompatible_weapon_skill' };
  }
  return { ok: true, loadout: Object.freeze({ ...loadout, weaponSkillId: skillId }) };
}

export function requestWeaponSkill(loadout, { weapons, skills }) {
  const weapon = lookup(weapons, loadout.weaponId);
  if (!weapon) return { ok: false, reason: 'unknown_weapon' };
  if (loadout.weaponSkillId === null) return { ok: false, reason: 'weapon_skill_unassigned' };
  const skill = lookup(skills, loadout.weaponSkillId);
  if (!skill) return { ok: false, reason: 'unknown_weapon_skill' };
  if (skill.canEquip?.(weapon) !== true) return { ok: false, reason: 'incompatible_weapon_skill' };
  // Execution, costs and cooldowns must be designed before this can succeed.
  return { ok: false, reason: 'weapon_skill_not_implemented' };
}
