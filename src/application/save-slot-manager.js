import { createInitialSave, getLevelProgress, MATERIAL_IDS } from '../domain/progression.js';
import { readSave, SAVE_KEY, saveAtomically } from '../domain/save-store.js';

export const ACTIVE_SAVE_SLOT_KEY = 'neka-blade-active-save-slot-v1';
export const SAVE_SLOT_IDS = Object.freeze(['slot-1', 'slot-2', 'slot-3']);
export const SAVE_SLOT_KEYS = Object.freeze({
  'slot-1': SAVE_KEY,
  'slot-2': SAVE_KEY + '-slot-2',
  'slot-3': SAVE_KEY + '-slot-3',
});

const isSaveSlotId = slotId => SAVE_SLOT_IDS.includes(slotId);

function slotStorage(storage, slotId) {
  const key = SAVE_SLOT_KEYS[slotId];
  return {
    getItem(requestedKey) {
      if (requestedKey !== SAVE_KEY) throw new Error('Unsupported save key');
      return storage.getItem(key);
    },
    setItem(requestedKey, value) {
      if (requestedKey !== SAVE_KEY) throw new Error('Unsupported save key');
      storage.setItem(key, value);
    },
  };
}

function summarizeSave(save) {
  const profile = save.profile;
  const character = profile.characters.wanderer;
  const progress = getLevelProgress(character);
  const discoveredMaterials = new Set(profile.discoveredMaterials);
  const discoveredWeapons = profile.discoveredWeapons.filter(id => ['blade', 'bow'].includes(id));
  const expedition = save.expedition;

  return {
    level: progress.level,
    experience: progress.experience,
    currentLevelExperience: progress.currentLevelExperience,
    nextLevelExperience: progress.nextLevelExperience,
    availableTalentPoints: progress.availableTalentPoints,
    materials: Object.fromEntries(MATERIAL_IDS
      .filter(id => discoveredMaterials.has(id))
      .map(id => [id, profile.materials[id]])),
    discoveredWeapons,
    unlockedStartingWeapons: profile.unlockedStartingWeapons.filter(id => discoveredWeapons.includes(id)),
    discoveredRegions: [...profile.discoveredRegions],
    completedNormalDungeons: [...profile.completedNormalDungeons],
    completedMainQuestCount: profile.completedMainQuests.length,
    expedition: expedition ? {
      dungeonId: expedition.dungeonId,
      difficulty: expedition.difficulty,
      roomNumber: expedition.roomNumber,
      phase: expedition.phase,
      weaponId: expedition.weapon.weaponId,
      pendingMaterials: Object.fromEntries(MATERIAL_IDS
        .filter(id => discoveredMaterials.has(id))
        .map(id => [id, expedition.pendingMaterials[id]])),
    } : null,
  };
}

export class SaveSlotManager {
  constructor(storage) {
    this.storage = storage;
    try {
      this.activeSlotMetadata = storage.getItem(ACTIVE_SAVE_SLOT_KEY);
    } catch {
      this.activeSlotMetadata = null;
    }
    this.activeSlotId = isSaveSlotId(this.activeSlotMetadata) ? this.activeSlotMetadata : SAVE_SLOT_IDS[0];
    this.sessionStorage = {
      getItem: key => this.storage.getItem(this.#activeStorageKey(key)),
      setItem: (key, value) => this.storage.setItem(this.#activeStorageKey(key), value),
    };
  }

  #activeStorageKey(key) {
    if (key !== SAVE_KEY) throw new Error('Unsupported save key');
    return SAVE_SLOT_KEYS[this.activeSlotId];
  }

  #inspect(slotId) {
    if (!isSaveSlotId(slotId)) return { id: slotId, status: 'unavailable', reason: 'invalid_slot', active: false };
    const result = readSave(slotStorage(this.storage, slotId));
    if (!result.ok) {
      const status = result.reason === 'corrupt_save' ? 'corrupt'
        : result.reason === 'unsupported_save_version' ? 'unsupported' : 'unavailable';
      return { id: slotId, status, reason: result.reason, active: slotId === this.activeSlotId };
    }
    if (result.isNew) return { id: slotId, status: 'empty', active: slotId === this.activeSlotId };
    return {
      id: slotId,
      status: 'valid',
      active: slotId === this.activeSlotId,
      summary: summarizeSave(result.save),
    };
  }

  #restoreActiveSlotMetadata() {
    try {
      if (this.activeSlotMetadata === null) this.storage.removeItem(ACTIVE_SAVE_SLOT_KEY);
      else this.storage.setItem(ACTIVE_SAVE_SLOT_KEY, this.activeSlotMetadata);
    } catch {
      // The failed selection remains reported; the current in-memory slot is unchanged.
    }
  }

  #rollbackCreatedSlot(slotId, bytes) {
    const key = SAVE_SLOT_KEYS[slotId];
    try {
      if (this.storage.getItem(key) !== bytes) return false;
      this.storage.removeItem(key);
      return this.storage.getItem(key) === null;
    } catch {
      return false;
    }
  }

  listSlots() {
    return SAVE_SLOT_IDS.map(slotId => this.#inspect(slotId));
  }

  select(slotId) {
    const slot = this.#inspect(slotId);
    if (slot.status !== 'valid') {
      return { ok: false, reason: slot.status === 'empty' ? 'slot_empty' : slot.reason };
    }
    if (slotId === this.activeSlotId) return { ok: true, slotId };

    try {
      this.storage.setItem(ACTIVE_SAVE_SLOT_KEY, slotId);
      if (this.storage.getItem(ACTIVE_SAVE_SLOT_KEY) !== slotId) throw new Error('Active slot did not persist');
    } catch {
      this.#restoreActiveSlotMetadata();
      return { ok: false, reason: 'write_failed' };
    }
    this.activeSlotMetadata = slotId;
    this.activeSlotId = slotId;
    return { ok: true, slotId };
  }

  create(slotId) {
    if (!isSaveSlotId(slotId)) return { ok: false, reason: 'invalid_slot' };
    if (this.#inspect(slotId).status !== 'empty') return { ok: false, reason: 'slot_not_empty' };

    const initialSave = createInitialSave();
    const bytes = JSON.stringify(initialSave);
    const written = saveAtomically(slotStorage(this.storage, slotId), initialSave);
    if (!written.ok) return written;

    try {
      if (this.storage.getItem(SAVE_SLOT_KEYS[slotId]) !== bytes) throw new Error('New slot did not persist');
      const loaded = readSave(slotStorage(this.storage, slotId));
      if (!loaded.ok || loaded.isNew) throw new Error('New slot did not validate');
    } catch {
      this.#rollbackCreatedSlot(slotId, bytes);
      return { ok: false, reason: 'write_failed' };
    }

    const selected = this.select(slotId);
    if (!selected.ok) {
      const rolledBack = this.#rollbackCreatedSlot(slotId, bytes);
      return { ...selected, slotCreated: !rolledBack };
    }
    return selected;
  }
}

export { summarizeSave };
