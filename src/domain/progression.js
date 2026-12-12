import { DEFAULT_WANDERER_SKILL_LOADOUT } from './character-skills.js';

export const EXPERIENCE_THRESHOLDS = Object.freeze([0, 100, 400, 950, 1650]);
export const TALENTS = Object.freeze({
  'keen-edge': Object.freeze({ attack: 'light', additiveDamage: 0.05 }),
  'heavy-commitment': Object.freeze({ attack: 'heavy', additiveDamage: 0.05 }),
  'parry-opening': Object.freeze({ trigger: 'successful-parry', durationTicks: 90, nextBaseAttackDamage: 0.1, stacks: 1 }),
  'swift-step': Object.freeze({ additiveMoveSpeed: 0.05 }),
  'evasive-focus': Object.freeze({ trigger: 'successful-evasion', focus: 5, oncePerEnemyAttack: true }),
  'guarded-start': Object.freeze({ initialGuard: 1, maximumGuard: 3, oncePerExpedition: true }),
});
export const TALENT_IDS = Object.freeze(Object.keys(TALENTS));
export const MATERIAL_IDS = Object.freeze(['ironScrap', 'forestCrystal', 'brokenTabletCore']);
export const SOURCE_CLUE_IDS = Object.freeze(['bow', ...MATERIAL_IDS]);
const copy = value => structuredClone(value);

export function createInitialSave() {
  return {
    schemaVersion: 1,
    profile: {
      materials: { ironScrap: 0, forestCrystal: 0, brokenTabletCore: 0 },
      discoveredWeapons: ['blade'], discoveredMaterials: [],
      knownClues: [],
      knownRecipes: ['blade', 'bow'], unlockedStartingWeapons: ['blade'],
      completedNormalDungeons: [], discoveredRegions: ['forest-court'], completedMainQuests: [],
      characters: { wanderer: { experience: 0, level: 1, availableTalentPoints: 0, talents: [],
        skillLoadout: { ...DEFAULT_WANDERER_SKILL_LOADOUT } } },
    },
    expedition: null, settlementIds: [],
  };
}

export function getLevelProgress(character) {
  const experience = Math.max(0, Math.min(EXPERIENCE_THRESHOLDS.at(-1), Number(character?.experience) || 0));
  let level = 1;
  while (level < EXPERIENCE_THRESHOLDS.length && experience >= EXPERIENCE_THRESHOLDS[level]) level += 1;
  const floor = EXPERIENCE_THRESHOLDS[level - 1];
  return { experience, level, currentLevelExperience: experience - floor,
    nextLevelExperience: (EXPERIENCE_THRESHOLDS[level] ?? floor) - floor,
    availableTalentPoints: Math.max(0, level - 1 - (character?.talents?.length ?? 0)) };
}

// Called by final settlement, never by room-clear events.
export function applyExperience(save, characterId, amount) {
  const next = copy(save);
  const character = next.profile.characters[characterId];
  const progress = getLevelProgress({ ...character, experience: character.experience + amount });
  character.experience = progress.experience;
  character.level = progress.level;
  character.availableTalentPoints = progress.availableTalentPoints;
  return next;
}

export function learnTalent(save, characterId, talentId) {
  if (save.expedition) return { ok: false, reason: 'configuration_locked' };
  const character = Object.hasOwn(save.profile.characters, characterId) && save.profile.characters[characterId];
  if (!character) return { ok: false, reason: 'unknown_character' };
  if (!TALENT_IDS.includes(talentId)) return { ok: false, reason: 'unknown_talent' };
  if (character.talents.includes(talentId)) return { ok: false, reason: 'talent_already_learned' };
  if (getLevelProgress(character).availableTalentPoints < 1) return { ok: false, reason: 'no_talent_points' };
  const next = copy(save);
  const target = next.profile.characters[characterId];
  target.talents.push(talentId);
  target.availableTalentPoints = getLevelProgress(target).availableTalentPoints;
  return { ok: true, save: next };
}

export function resetTalents(save, characterId) {
  if (save.expedition) return { ok: false, reason: 'configuration_locked' };
  if (!Object.hasOwn(save.profile.characters, characterId)) return { ok: false, reason: 'unknown_character' };
  const next = copy(save);
  const character = next.profile.characters[characterId];
  character.talents = [];
  character.availableTalentPoints = getLevelProgress(character).availableTalentPoints;
  return { ok: true, save: next };
}

export function recordSourceClue(save, clueId) {
  if (save.expedition) return { ok: false, reason: 'configuration_locked' };
  if (!SOURCE_CLUE_IDS.includes(clueId)) return { ok: false, reason: 'unknown_source_clue' };
  if ((save.profile.knownClues ?? []).includes(clueId)) return { ok: true, save: copy(save), duplicate: true };
  const next = copy(save);
  next.profile.knownClues ??= [];
  next.profile.knownClues.push(clueId);
  return { ok: true, save: next };
}

export function craftStartingBow(save) {
  if (save.expedition) return { ok: false, reason: 'configuration_locked' };
  if (save.profile.unlockedStartingWeapons.includes('bow')) return { ok: false, reason: 'already_unlocked' };
  if (!save.profile.discoveredWeapons.includes('bow')) return { ok: false, reason: 'weapon_not_discovered' };
  if (!save.profile.knownRecipes.includes('bow')) return { ok: false, reason: 'recipe_unknown' };
  if (save.profile.materials.ironScrap < 8 || save.profile.materials.forestCrystal < 2) return { ok: false, reason: 'insufficient_materials' };
  const next = copy(save);
  next.profile.materials.ironScrap -= 8;
  next.profile.materials.forestCrystal -= 2;
  next.profile.unlockedStartingWeapons.push('bow');
  return { ok: true, save: next };
}

export function checkDungeonAccess(save, difficulty = 'normal', characterId = 'wanderer') {
  const character = Object.hasOwn(save.profile.characters, characterId) && save.profile.characters[characterId];
  if (!character) return { ok: false, reason: 'unknown_character' };
  if (!['normal', 'hard'].includes(difficulty)) return { ok: false, reason: 'unknown_difficulty' };
  const level = getLevelProgress(character).level;
  const minimumLevel = 1;
  const recommendedLevel = difficulty === 'hard' ? 2 : 1;
  if (difficulty === 'hard' && !save.profile.completedNormalDungeons.includes('forest-court-outer-edge')) {
    return { ok: false, reason: 'normal_clear_required', minimumLevel, recommendedLevel };
  }
  return { ok: true, minimumLevel, recommendedLevel, level, recommended: level >= recommendedLevel };
}
