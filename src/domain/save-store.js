import { createInitialSave, getLevelProgress, MATERIAL_IDS, SOURCE_CLUE_IDS, TALENT_IDS } from './progression.js';
import { resolveWandererSkillLoadout } from './character-skills.js';
import { CAMP_STORY_READ_IDS } from './camp-story.js';
import { isValidExpedition } from './expedition.js';
import { isValidTrinketProfile } from './trinkets.js';

export const SAVE_KEY = 'neka-blade-save-v1';
const CURRENT_SCHEMA_VERSION = 1;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isStringSet(value) {
  return Array.isArray(value) && value.every(item => typeof item === 'string' && item.length > 0)
    && new Set(value).size === value.length;
}

function hasValidProfile(profile) {
  if (!isRecord(profile) || !isRecord(profile.materials) || !isRecord(profile.characters)) return false;
  if (!MATERIAL_IDS.every(id => Number.isSafeInteger(profile.materials[id]) && profile.materials[id] >= 0)) return false;
  const collectionFields = ['discoveredWeapons', 'discoveredMaterials', 'knownRecipes',
    'unlockedStartingWeapons', 'completedNormalDungeons', 'discoveredRegions', 'completedMainQuests'];
  if (!collectionFields.every(field => isStringSet(profile[field]))) return false;
  if (Object.hasOwn(profile, 'campStoryRead')
    && (!isStringSet(profile.campStoryRead) || !profile.campStoryRead.every(id => CAMP_STORY_READ_IDS.includes(id))
      || (profile.campStoryRead.includes('S11') && !profile.completedMainQuests.includes('outer-edge-survey')))) return false;
  if (Object.hasOwn(profile, 'knownClues')
    && (!isStringSet(profile.knownClues) || !profile.knownClues.every(id => SOURCE_CLUE_IDS.includes(id)))) return false;
  if (!profile.discoveredWeapons.every(id => ['blade', 'bow'].includes(id))
    || !profile.unlockedStartingWeapons.every(id => profile.discoveredWeapons.includes(id))
    || !profile.discoveredMaterials.every(id => MATERIAL_IDS.includes(id))) return false;
  if (!profile.unlockedStartingWeapons.includes('blade') || !profile.discoveredWeapons.includes('blade')) return false;
  if (!isRecord(profile.characters.wanderer)) return false;
  if (!Object.values(profile.characters).every(isRecord) || !isValidTrinketProfile(profile)) return false;
  if (Object.hasOwn(profile.characters.wanderer, 'skillLoadout')
    && !resolveWandererSkillLoadout(profile.characters.wanderer).ok) return false;
  return Object.values(profile.characters).every(character => {
    if (!isRecord(character) || !Number.isSafeInteger(character.experience) || character.experience < 0
      || !isStringSet(character.talents) || !character.talents.every(id => TALENT_IDS.includes(id))) return false;
    const progress = getLevelProgress(character);
    return character.experience === progress.experience && character.level === progress.level
      && character.availableTalentPoints === progress.availableTalentPoints && character.talents.length <= character.level - 1;
  });
}

function hasValidEnvelope(save) {
  return isRecord(save)
    && save.schemaVersion === CURRENT_SCHEMA_VERSION
    && hasValidProfile(save.profile)
    && isStringSet(save.settlementIds)
    && Object.hasOwn(save, 'expedition')
    && (save.expedition === null || isValidExpedition(save.expedition, save.profile, save.settlementIds));
}

export function readSave(storage) {
  let contents;
  try {
    contents = storage.getItem(SAVE_KEY);
  } catch {
    return { ok: false, reason: 'read_failed' };
  }

  if (contents === null) return { ok: true, isNew: true, save: createInitialSave() };

  let save;
  try {
    save = JSON.parse(contents);
  } catch {
    return { ok: false, reason: 'corrupt_save' };
  }

  if (!isRecord(save)) return { ok: false, reason: 'corrupt_save' };
  if (!Number.isInteger(save.schemaVersion)) return { ok: false, reason: 'corrupt_save' };
  if (save.schemaVersion !== CURRENT_SCHEMA_VERSION) {
    return { ok: false, reason: 'unsupported_save_version' };
  }
  if (!hasValidEnvelope(save)) return { ok: false, reason: 'corrupt_save' };
  return { ok: true, isNew: false, save };
}

export function saveAtomically(storage, save) {
  let contents;
  try {
    if (!hasValidEnvelope(save)) return { ok: false, reason: 'invalid_save' };
    contents = JSON.stringify(save);
    if (typeof contents !== 'string' || !hasValidEnvelope(JSON.parse(contents))) {
      return { ok: false, reason: 'invalid_save' };
    }
  } catch {
    return { ok: false, reason: 'invalid_save' };
  }

  try {
    storage.setItem(SAVE_KEY, contents);
  } catch {
    return { ok: false, reason: 'write_failed' };
  }
  return { ok: true };
}

// The caller adopts the new state only after its single-key write succeeded.
export function persistTransition(storage, result) {
  if (!result.ok) return result;
  const written = saveAtomically(storage, result.save);
  return written.ok ? result : written;
}
