export const ECHO_BUCKLE_COST = Object.freeze({ ironScrap: 10, forestCrystal: 3, brokenTabletCore: 1 });
export const ECHO_BUCKLE_UPGRADE_COST = Object.freeze({ ironScrap: 8, forestCrystal: 3 });
const fail = reason => ({ ok: false, reason });
const ownsBuckle = profile => Object.hasOwn(profile.trinkets ?? {}, 'echo-buckle');

function pay(save, cost) {
  if (Object.entries(cost).some(([id, amount]) => save.profile.materials[id] < amount)) return fail('insufficient_materials');
  const next = structuredClone(save);
  for (const [id, amount] of Object.entries(cost)) next.profile.materials[id] -= amount;
  return { ok: true, save: next };
}

export function craftEchoBuckle(save) {
  if (save.expedition) return fail('configuration_locked');
  if (ownsBuckle(save.profile)) return fail('already_crafted');
  if (!save.profile.knownRecipes.includes('echo-buckle')) return fail('recipe_unknown');
  const paid = pay(save, ECHO_BUCKLE_COST);
  if (!paid.ok) return paid;
  paid.save.profile.trinkets ??= {};
  paid.save.profile.trinkets['echo-buckle'] = 0;
  return paid;
}

export function upgradeEchoBuckle(save) {
  if (save.expedition) return fail('configuration_locked');
  if (!ownsBuckle(save.profile)) return fail('trinket_not_owned');
  if (save.profile.trinkets['echo-buckle'] === 1) return fail('upgrade_at_cap');
  const paid = pay(save, ECHO_BUCKLE_UPGRADE_COST);
  if (!paid.ok) return paid;
  paid.save.profile.trinkets['echo-buckle'] = 1;
  return paid;
}

export function equipTrinket(save, characterId, trinketId) {
  if (save.expedition) return fail('configuration_locked');
  if (!Object.hasOwn(save.profile.characters, characterId)) return fail('unknown_character');
  if (trinketId !== null && trinketId !== 'echo-buckle') return fail('unknown_trinket');
  if (trinketId !== null && !ownsBuckle(save.profile)) return fail('trinket_not_owned');
  const next = structuredClone(save);
  const character = next.profile.characters[characterId];
  const duplicate = (character.trinketId ?? null) === trinketId;
  character.trinketId = trinketId;
  return { ok: true, save: next, duplicate };
}

export function getEquippedTrinket(profile, character) {
  return character?.trinketId === 'echo-buckle' && ownsBuckle(profile)
    ? { id: 'echo-buckle', level: profile.trinkets['echo-buckle'] } : null;
}

export function isValidTrinketProfile(profile) {
  const items = profile.trinkets;
  if (Object.hasOwn(profile, 'trinkets') && (!items || typeof items !== 'object' || Array.isArray(items)
    || !Object.entries(items).every(([id, level]) => id === 'echo-buckle' && (level === 0 || level === 1)))) return false;
  return Object.values(profile.characters).every(character => !Object.hasOwn(character, 'trinketId')
    || character.trinketId === null || (character.trinketId === 'echo-buckle' && ownsBuckle(profile)));
}

export function getEchoBuckleFocusGain(trinket, { parryTick, tick, moveId, outcome, isBaseAttack = false }) {
  if (trinket?.id !== 'echo-buckle' || ![0, 1].includes(trinket.level)
    || !Number.isSafeInteger(parryTick) || parryTick < 0 || !Number.isSafeInteger(tick)
    || tick < parryTick || tick >= parryTick + 120 || !isBaseAttack || moveId !== 'heavy'
    || !['hit', 'killed'].includes(outcome)) return 0;
  return trinket.level === 1 ? 8 : 5;
}
