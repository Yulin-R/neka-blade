import assert from 'node:assert/strict';
import test from 'node:test';
import { GameSession } from '../src/application/game-session.js';
import {
  ACTIVE_SAVE_SLOT_KEY,
  SAVE_SLOT_IDS,
  SAVE_SLOT_KEYS,
  SaveSlotManager,
} from '../src/application/save-slot-manager.js';
import { createInitialSave } from '../src/domain/progression.js';
import { SAVE_KEY } from '../src/domain/save-store.js';
import { startExpedition } from '../src/domain/expedition.js';

test('the legacy key remains slot one and empty slots stay empty until explicitly created', () => {
  const storage = new MemoryStorage();
  const legacyBytes = JSON.stringify(createInitialSave());
  storage.values.set(SAVE_KEY, legacyBytes);

  const slots = new SaveSlotManager(storage).listSlots();

  assert.deepEqual(slots.map(slot => slot.status), ['valid', 'empty', 'empty']);
  assert.equal(slots[0].active, true);
  assert.equal(storage.getItem(ACTIVE_SAVE_SLOT_KEY), null);
  assert.equal(storage.getItem(SAVE_KEY), legacyBytes);
  assert.equal(storage.writes, 0);
});

test('legacy saves are read by GameSession without rewrite and later commits stay in slot one', () => {
  const storage = new MemoryStorage();
  const legacyBytes = JSON.stringify(createInitialSave());
  storage.values.set(SAVE_KEY, legacyBytes);
  const slots = new SaveSlotManager(storage);
  const session = new GameSession(slots.sessionStorage);

  assert.deepEqual(session.snapshot(), JSON.parse(legacyBytes));
  assert.equal(storage.getItem(SAVE_KEY), legacyBytes);
  assert.equal(storage.writes, 0);

  const started = session.commit(save => startExpedition(save, { runId: 'legacy-slot-one' }));

  assert.equal(started.ok, true);
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).expedition.runId, 'legacy-slot-one');
  assert.equal(storage.getItem(SAVE_SLOT_KEYS[SAVE_SLOT_IDS[1]]), null);
  assert.equal(storage.getItem(SAVE_SLOT_KEYS[SAVE_SLOT_IDS[2]]), null);
});

test('creating a slot writes a new save and routes later GameSession commits only to that slot', () => {
  const storage = new MemoryStorage();
  const legacyBytes = JSON.stringify(createInitialSave());
  storage.values.set(SAVE_KEY, legacyBytes);
  const slots = new SaveSlotManager(storage);
  const session = new GameSession(slots.sessionStorage);

  assert.deepEqual(slots.create(SAVE_SLOT_IDS[1]), { ok: true, slotId: SAVE_SLOT_IDS[1] });
  assert.equal(storage.getItem(ACTIVE_SAVE_SLOT_KEY), SAVE_SLOT_IDS[1]);
  assert.equal(storage.getItem(SAVE_KEY), legacyBytes);
  assert.equal(session.reload().ok, true);
  assert.equal(session.snapshot().expedition, null);

  assert.equal(session.commit(save => startExpedition(save, { runId: 'slot-two-run' })).ok, true);
  assert.equal(JSON.parse(storage.getItem(SAVE_SLOT_KEYS[SAVE_SLOT_IDS[1]])).expedition.runId, 'slot-two-run');
  assert.equal(storage.getItem(SAVE_SLOT_KEYS[SAVE_SLOT_IDS[2]]), null);
});

test('invalid and unsupported slots cannot become active or overwrite the active-slot metadata', () => {
  const storage = new MemoryStorage();
  storage.values.set(SAVE_KEY, JSON.stringify(createInitialSave()));
  storage.values.set(SAVE_SLOT_KEYS[SAVE_SLOT_IDS[1]], '{bad json');
  storage.values.set(SAVE_SLOT_KEYS[SAVE_SLOT_IDS[2]], JSON.stringify({ schemaVersion: 99 }));
  const corruptBytes = storage.getItem(SAVE_SLOT_KEYS[SAVE_SLOT_IDS[1]]);
  const unsupportedBytes = storage.getItem(SAVE_SLOT_KEYS[SAVE_SLOT_IDS[2]]);
  const slots = new SaveSlotManager(storage);

  assert.equal(slots.select(SAVE_SLOT_IDS[1]).reason, 'corrupt_save');
  assert.equal(slots.select(SAVE_SLOT_IDS[2]).reason, 'unsupported_save_version');
  assert.equal(slots.activeSlotId, SAVE_SLOT_IDS[0]);
  assert.equal(storage.getItem(ACTIVE_SAVE_SLOT_KEY), null);
  assert.equal(storage.getItem(SAVE_SLOT_KEYS[SAVE_SLOT_IDS[1]]), corruptBytes);
  assert.equal(storage.getItem(SAVE_SLOT_KEYS[SAVE_SLOT_IDS[2]]), unsupportedBytes);
});

test('creating an occupied slot never replaces its contents', () => {
  const storage = new MemoryStorage();
  const bytes = JSON.stringify({ schemaVersion: 99 });
  storage.values.set(SAVE_SLOT_KEYS[SAVE_SLOT_IDS[1]], bytes);
  const slots = new SaveSlotManager(storage);

  assert.equal(slots.create(SAVE_SLOT_IDS[1]).reason, 'slot_not_empty');
  assert.equal(storage.getItem(SAVE_SLOT_KEYS[SAVE_SLOT_IDS[1]]), bytes);
  assert.equal(slots.activeSlotId, SAVE_SLOT_IDS[0]);
});

test('a failed active-slot write rolls back a newly created save and keeps the old slot active', () => {
  const storage = new MemoryStorage();
  const legacyBytes = JSON.stringify(createInitialSave());
  storage.values.set(SAVE_KEY, legacyBytes);
  storage.failWritesFor.add(ACTIVE_SAVE_SLOT_KEY);
  const slots = new SaveSlotManager(storage);

  assert.equal(slots.create(SAVE_SLOT_IDS[1]).reason, 'write_failed');
  assert.equal(slots.activeSlotId, SAVE_SLOT_IDS[0]);
  assert.equal(storage.getItem(ACTIVE_SAVE_SLOT_KEY), null);
  assert.equal(storage.getItem(SAVE_SLOT_KEYS[SAVE_SLOT_IDS[1]]), null);
  assert.equal(storage.getItem(SAVE_KEY), legacyBytes);
});

test('a failed slot switch keeps the prior active slot and save bytes', () => {
  const storage = new MemoryStorage();
  const slotOneBytes = JSON.stringify(createInitialSave());
  const slotTwoBytes = JSON.stringify(createInitialSave());
  storage.values.set(SAVE_KEY, slotOneBytes);
  storage.values.set(SAVE_SLOT_KEYS[SAVE_SLOT_IDS[1]], slotTwoBytes);
  storage.failWritesFor.add(ACTIVE_SAVE_SLOT_KEY);
  const slots = new SaveSlotManager(storage);

  assert.equal(slots.select(SAVE_SLOT_IDS[1]).reason, 'write_failed');
  assert.equal(slots.activeSlotId, SAVE_SLOT_IDS[0]);
  assert.equal(storage.getItem(ACTIVE_SAVE_SLOT_KEY), null);
  assert.equal(storage.getItem(SAVE_KEY), slotOneBytes);
  assert.equal(storage.getItem(SAVE_SLOT_KEYS[SAVE_SLOT_IDS[1]]), slotTwoBytes);
});

test('slot summaries hide undiscovered inventory and never write save or time metadata', () => {
  const storage = new MemoryStorage();
  const save = createInitialSave();
  save.profile.materials.ironScrap = 3;
  save.profile.materials.forestCrystal = 99;
  save.profile.discoveredMaterials = ['ironScrap'];
  const bytes = JSON.stringify(save);
  storage.values.set(SAVE_KEY, bytes);
  const slots = new SaveSlotManager(storage);

  const summary = slots.listSlots()[0].summary;

  assert.deepEqual(summary.materials, { ironScrap: 3 });
  assert.deepEqual(summary.discoveredWeapons, ['blade']);
  assert.equal(JSON.stringify(summary).includes('forestCrystal'), false);
  assert.equal(JSON.stringify(summary).includes('bow'), false);
  assert.equal(Object.hasOwn(summary, 'lastPlayed'), false);
  assert.equal(storage.writes, 0);
  assert.equal(storage.getItem(SAVE_KEY), bytes);
  assert.equal(storage.getItem(ACTIVE_SAVE_SLOT_KEY), null);
});

test('invalid active-slot metadata falls back to slot one without rewriting it or any save', () => {
  const storage = new MemoryStorage();
  const metadata = 'slot-9';
  const legacyBytes = JSON.stringify(createInitialSave());
  storage.values.set(ACTIVE_SAVE_SLOT_KEY, metadata);
  storage.values.set(SAVE_KEY, legacyBytes);

  const slots = new SaveSlotManager(storage);

  assert.equal(slots.activeSlotId, SAVE_SLOT_IDS[0]);
  assert.equal(storage.getItem(ACTIVE_SAVE_SLOT_KEY), metadata);
  assert.equal(storage.getItem(SAVE_KEY), legacyBytes);
  assert.equal(storage.writes, 0);
});

class MemoryStorage {
  values = new Map();
  failWritesFor = new Set();
  writes = 0;

  getItem(key) {
    return this.values.get(key) ?? null;
  }

  setItem(key, value) {
    this.writes += 1;
    if (this.failWritesFor.has(key)) throw new Error('write failed');
    this.values.set(key, String(value));
  }

  removeItem(key) {
    this.values.delete(key);
  }
}
