import test from 'node:test';
import assert from 'node:assert/strict';
import { readSave, saveAtomically, SAVE_KEY } from '../src/domain/save-store.js';
import { createInitialSave, recordSourceClue } from '../src/domain/progression.js';
import { startExpedition, recordRoomClear, resolveRoomReward, advanceRoom, chooseCheckpoint } from '../src/domain/expedition.js';

test('new save uses the formal key and leaves the legacy Demo key untouched', () => {
  const storage = new MemoryStorage();
  storage.setItem('forestbound-collection-v1', 'legacy-data');

  const result = readSave(storage);

  assert.equal(result.ok, true);
  assert.equal(result.isNew, true);
  assert.deepEqual(result.save, createInitialSave());
  assert.equal(storage.getItem(SAVE_KEY), null);
  assert.equal(storage.getItem('forestbound-collection-v1'), 'legacy-data');
});

test('new character skill choices and expedition loadout round trip together', () => {
  const storage = new MemoryStorage();
  const save = createInitialSave();
  assert.deepEqual(save.profile.characters.wanderer.skillLoadout, {
    passiveId: 'flowing-mind', activeId: 'wind-step',
  });
  save.profile.characters.wanderer.skillLoadout = { passiveId: 'drifting', activeId: 'wind-wave' };
  const started = startExpedition(save, { runId: 'saved-skills' });
  assert.equal(started.ok, true);
  assert.deepEqual(started.save.expedition.characterConfig.skillLoadout, save.profile.characters.wanderer.skillLoadout);
  assert.deepEqual(saveAtomically(storage, started.save), { ok: true });
  assert.deepEqual(readSave(storage).save, started.save);
});

test('malformed and unsupported saves fail without being replaced', () => {
  const storage = new MemoryStorage();
  storage.setItem(SAVE_KEY, '{bad json');
  assert.deepEqual(readSave(storage), { ok: false, reason: 'corrupt_save' });
  assert.equal(storage.getItem(SAVE_KEY), '{bad json');

  storage.setItem(SAVE_KEY, JSON.stringify({ schemaVersion: 99 }));
  assert.deepEqual(readSave(storage), { ok: false, reason: 'unsupported_save_version' });
  assert.equal(storage.getItem(SAVE_KEY), JSON.stringify({ schemaVersion: 99 }));
});

test('a save is validated and written with one setItem call', () => {
  const storage = new MemoryStorage();
  const save = createInitialSave();

  assert.deepEqual(saveAtomically(storage, save), { ok: true });
  assert.equal(storage.writes, 1);
  assert.deepEqual(JSON.parse(storage.getItem(SAVE_KEY)), save);
});

test('version-one saves without optional source clues or skill loadout load unchanged without an automatic write', () => {
  const storage = new MemoryStorage();
  const save = createInitialSave();
  delete save.profile.knownClues;
  delete save.profile.characters.wanderer.skillLoadout;
  const contents = JSON.stringify(save);
  storage.values.set(SAVE_KEY, contents);

  const result = readSave(storage);

  assert.equal(result.ok, true);
  assert.equal(result.isNew, false);
  assert.deepEqual(result.save, save);
  assert.equal(Object.hasOwn(result.save.profile, 'knownClues'), false);
  assert.equal(Object.hasOwn(result.save.profile.characters.wanderer, 'skillLoadout'), false);
  assert.equal(storage.writes, 0);
  assert.equal(storage.getItem(SAVE_KEY), contents);
  assert.deepEqual(saveAtomically(storage, result.save), { ok: true });
  assert.equal(storage.getItem(SAVE_KEY), contents);
});

test('legacy character skills resolve at expedition start without rewriting profile configuration', () => {
  const storage = new MemoryStorage();
  const save = createInitialSave();
  delete save.profile.characters.wanderer.skillLoadout;
  const contents = JSON.stringify(save);
  storage.values.set(SAVE_KEY, contents);
  const loaded = readSave(storage);
  assert.equal(loaded.ok, true);
  const started = startExpedition(loaded.save, { runId: 'legacy-skills' });
  assert.equal(started.ok, true);
  assert.equal(Object.hasOwn(started.save.profile.characters.wanderer, 'skillLoadout'), false);
  assert.equal(Object.hasOwn(started.save.expedition.characterConfig, 'skillLoadout'), false);
  assert.deepEqual(saveAtomically(storage, started.save), { ok: true });
  assert.deepEqual(readSave(storage).save, started.save);
});

test('present character skill loadouts must contain one supported passive and active ID', () => {
  const invalidLoadouts = [
    null, {}, { passiveId: 'drifting' },
    { passiveId: 'unknown', activeId: 'wind-step' },
    { passiveId: 'flowing-mind', activeId: 'unknown' },
    { passiveId: 'drifting', activeId: 'wind-wave', extra: true },
  ];
  for (const skillLoadout of invalidLoadouts) {
    const storage = new MemoryStorage();
    const save = createInitialSave();
    save.profile.characters.wanderer.skillLoadout = skillLoadout;
    const contents = JSON.stringify(save);
    storage.values.set(SAVE_KEY, contents);
    assert.deepEqual(readSave(storage), { ok: false, reason: 'corrupt_save' });
    assert.deepEqual(saveAtomically(storage, save), { ok: false, reason: 'invalid_save' });
    assert.equal(storage.writes, 0);
    assert.equal(storage.getItem(SAVE_KEY), contents);
  }
});

test('supported source clues round trip independently of discovery and collection state', () => {
  const storage = new MemoryStorage();
  let save = createInitialSave();
  for (const id of ['bow', 'ironScrap', 'forestCrystal', 'brokenTabletCore']) save = recordSourceClue(save, id).save;

  assert.deepEqual(saveAtomically(storage, save), { ok: true });
  const restored = readSave(storage);
  assert.equal(restored.ok, true);
  assert.deepEqual(restored.save, save);
  assert.deepEqual(restored.save.profile.discoveredWeapons, ['blade']);
  assert.deepEqual(restored.save.profile.discoveredMaterials, []);
  assert.deepEqual(restored.save.profile.unlockedStartingWeapons, ['blade']);
});

test('present source clues must be a unique array of supported IDs before load or write', () => {
  for (const clues of [null, 'bow', {}, ['blade'], ['unknown'], ['bow', 'bow'], [42]]) {
    const storage = new MemoryStorage();
    const save = createInitialSave();
    save.profile.knownClues = clues;
    const contents = JSON.stringify(save);
    storage.values.set(SAVE_KEY, contents);
    assert.deepEqual(readSave(storage), { ok: false, reason: 'corrupt_save' });
    assert.deepEqual(saveAtomically(storage, save), { ok: false, reason: 'invalid_save' });
    assert.equal(storage.writes, 0);
    assert.equal(storage.getItem(SAVE_KEY), contents);
  }
  const save = createInitialSave();
  save.profile.knownClues = undefined;
  const storage = new MemoryStorage();
  assert.deepEqual(saveAtomically(storage, save), { ok: false, reason: 'invalid_save' });
  assert.equal(storage.writes, 0);
});

test('incomplete envelopes cannot load or overwrite an existing save', () => {
  const storage = new MemoryStorage();
  for (const data of [null, [], {}, { schemaVersion: 1 }, { schemaVersion: 1, profile: {}, expedition: [] }]) {
    const contents = JSON.stringify(data);
    storage.setItem(SAVE_KEY, contents);
    assert.deepEqual(readSave(storage), { ok: false, reason: 'corrupt_save' });
    assert.deepEqual(saveAtomically(storage, data), { ok: false, reason: 'invalid_save' });
    assert.equal(storage.getItem(SAVE_KEY), contents);
  }
});

test('write or serialization failure preserves stored bytes and input state', () => {
  const storage = new MemoryStorage();
  storage.setItem(SAVE_KEY, 'previous-save');
  storage.writes = 0;
  storage.failWrites = true;
  const save = createInitialSave();
  const before = JSON.stringify(save);

  assert.deepEqual(saveAtomically(storage, save), { ok: false, reason: 'write_failed' });
  assert.equal(storage.getItem(SAVE_KEY), 'previous-save');
  assert.equal(JSON.stringify(save), before);
  assert.equal(storage.writes, 1);

  storage.failWrites = false;
  storage.writes = 0;
  save.profile.circular = save;
  assert.deepEqual(saveAtomically(storage, save), { ok: false, reason: 'invalid_save' });
  assert.equal(storage.getItem(SAVE_KEY), 'previous-save');
  assert.equal(storage.writes, 0);
});

test('corrupt progress and collections are rejected before any write', () => {
  const mutations = [
    save => { save.profile.materials.ironScrap = -1; },
    save => { delete save.profile.materials.forestCrystal; },
    save => { save.profile.characters.wanderer.level = 5; },
    save => { save.profile.characters.wanderer.experience = 999999; },
    save => { save.profile.characters.wanderer.availableTalentPoints = 4; },
    save => { save.profile.characters.wanderer.talents = ['unknown']; },
    save => { save.profile.discoveredWeapons.push('blade'); },
    save => { delete save.settlementIds; },
  ];
  const storage = new MemoryStorage();
  for (const mutate of mutations) {
    const save = createInitialSave();
    mutate(save);
    assert.deepEqual(saveAtomically(storage, save), { ok: false, reason: 'invalid_save' });
    assert.equal(storage.writes, 0);
    storage.values.set(SAVE_KEY, JSON.stringify(save));
    assert.deepEqual(readSave(storage), { ok: false, reason: 'corrupt_save' });
  }
});

test('corrupt expedition fields and phase relationships cannot turn into rewardable state', () => {
  const mutations = [
    run => { run.phase = 'boss'; },
    run => { run.phase = 'boss'; run.spawnedDropSlots = ['boss/guardian/core']; },
    run => { run.roomNumber = 0; },
    run => { run.rewardedRooms = [1]; },
    run => { run.pendingMaterials.ironScrap = 100; },
    run => { run.revivesRemaining = 3; },
    run => { run.spawnedDropSlots = ['unknown']; },
    run => { run.claimedDropSlots = ['r1/pursuer-a/iron']; },
    run => { run.resources.guard = -1; },
    run => { run.weapon.stage = 5; },
    run => { run.characterConfig.talents = ['guarded-start']; },
    run => { run.experienceEvents = [{ eventId: 'forged', amount: 999 }]; },
  ];
  for (const mutate of mutations) {
    const storage = new MemoryStorage();
    const save = startExpedition(createInitialSave(), { runId: 'corrupt' }).save;
    mutate(save.expedition);
    assert.deepEqual(saveAtomically(storage, save), { ok: false, reason: 'invalid_save' });
    assert.equal(storage.writes, 0);
    storage.values.set(SAVE_KEY, JSON.stringify(save));
    assert.deepEqual(readSave(storage), { ok: false, reason: 'corrupt_save' });
  }
});

test('a live boss snapshot cannot contain the core drop before defeat', () => {
  let save = startExpedition(createInitialSave(), { runId: 'live-boss' }).save;
  for (let room = 0; room < 3; room++) {
    save = recordRoomClear(save).save;
    save = resolveRoomReward(save, { kind: 'upgrade' }).save;
    save = advanceRoom(save).save;
  }
  save = chooseCheckpoint(save, 'continue').save;
  assert.equal(save.expedition.phase, 'boss');
  assert.deepEqual(saveAtomically(new MemoryStorage(), save), { ok: true });

  save.expedition.spawnedDropSlots.push('boss/guardian/core');
  const storage = new MemoryStorage();
  assert.deepEqual(saveAtomically(storage, save), { ok: false, reason: 'invalid_save' });
  assert.equal(storage.writes, 0);
});

test('read permission failures remain failures and never create a replacement save', () => {
  assert.deepEqual(readSave({ getItem: () => { throw Error('denied'); } }), { ok: false, reason: 'read_failed' });
});

test('a cyclic runtime snapshot is rejected without a write or uncaught serialization error', () => {
  const storage = new MemoryStorage();
  const save = startExpedition(createInitialSave(), { runId: 'cycle' }).save;
  save.expedition.characterConfig.circular = save;
  assert.deepEqual(saveAtomically(storage, save), { ok: false, reason: 'invalid_save' });
  assert.equal(storage.writes, 0);
});

class MemoryStorage {
  values = new Map();
  writes = 0;
  failWrites = false;

  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) {
    this.writes += 1;
    if (this.failWrites) throw new Error('quota');
    this.values.set(key, String(value));
  }
}
