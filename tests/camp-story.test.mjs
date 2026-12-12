import test from 'node:test';
import assert from 'node:assert/strict';
import { acknowledgeCampStory, getCampStoryState } from '../src/domain/camp-story.js';
import { createInitialSave } from '../src/domain/progression.js';
import { startExpedition, abandonExpedition } from '../src/domain/expedition.js';
import { readSave, SAVE_KEY, saveAtomically } from '../src/domain/save-store.js';
import { GameSession } from '../src/application/game-session.js';

class MemoryStorage {
  value = null;
  writes = 0;
  reject = false;
  getItem() { return this.value; }
  setItem(key, value) {
    assert.equal(key, SAVE_KEY);
    if (this.reject) throw new Error('storage unavailable');
    this.value = value;
    this.writes += 1;
  }
}

test('reading camp story uses the saved quest fact without changing a legacy save', () => {
  const save = createInitialSave();
  const bytes = JSON.stringify(save);
  assert.deepEqual(getCampStoryState(save), { completed: false, dialogueId: 'S01', briefingId: 'S01', archiveUnlocked: false });
  assert.equal(JSON.stringify(save), bytes);
  assert.equal(Object.hasOwn(save.profile, 'campStoryRead'), false);
  save.profile.completedMainQuests.push('outer-edge-survey');
  assert.deepEqual(getCampStoryState(save), { completed: true, dialogueId: 'S11', briefingId: 'S12', archiveUnlocked: true });
});

test('explicit camp acknowledgement persists once without rewards or mutation', () => {
  const save = createInitialSave();
  const result = acknowledgeCampStory(save, 'S01');
  assert.equal(result.ok, true);
  assert.equal(Object.hasOwn(save.profile, 'campStoryRead'), false);
  assert.deepEqual(result.save.profile.campStoryRead, ['S01']);
  assert.equal(getCampStoryState(result.save).dialogueId, null);
  const expected = structuredClone(save);
  expected.profile.campStoryRead = ['S01'];
  assert.deepEqual(result.save, expected);
  const duplicate = acknowledgeCampStory(result.save, 'S01');
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.duplicate, true);
  assert.deepEqual(duplicate.save, result.save);
});

test('only the current available camp dialogue can be acknowledged', () => {
  const save = createInitialSave();
  assert.equal(acknowledgeCampStory(save, 'S11').reason, 'dialogue_unavailable');
  assert.equal(acknowledgeCampStory(save, 'S12').reason, 'unknown_dialogue');
  const run = startExpedition(save, { runId: 'camp-story-lock' }).save;
  assert.equal(acknowledgeCampStory(run, 'S01').reason, 'configuration_locked');
  assert.equal(Object.hasOwn(run.profile, 'campStoryRead'), false);
});

test('success unlocks the ending independently of intro acknowledgement and failure preserves it', () => {
  const save = createInitialSave();
  save.profile.completedMainQuests.push('outer-edge-survey');
  const ending = acknowledgeCampStory(save, 'S11');
  assert.equal(ending.ok, true);
  assert.deepEqual(ending.save.profile.campStoryRead, ['S11']);
  assert.equal(getCampStoryState(ending.save).dialogueId, null);
  const run = startExpedition(ending.save, { runId: 'after-survey' }).save;
  const failed = abandonExpedition(run, run.expedition.runId);
  assert.equal(failed.ok, true);
  assert.equal(getCampStoryState(failed.save).archiveUnlocked, true);
  assert.equal(getCampStoryState(failed.save).dialogueId, null);
  assert.equal(getCampStoryState(failed.save).briefingId, 'S12');
});

test('optional v1 read receipts round trip and missing receipts never trigger an automatic write', () => {
  const storage = new MemoryStorage();
  storage.value = JSON.stringify(createInitialSave());
  const original = storage.value;
  const legacy = readSave(storage);
  assert.equal(legacy.ok, true);
  assert.equal(storage.value, original);
  assert.equal(storage.writes, 0);
  const updated = acknowledgeCampStory(legacy.save, 'S01').save;
  assert.equal(saveAtomically(storage, updated).ok, true);
  assert.deepEqual(readSave(storage).save, updated);
});

test('malformed or unknown read receipts cannot overwrite valid bytes', () => {
  for (const receipt of [null, 'S01', ['S01', 'S01'], ['S02'], ['S11']]) {
    const save = createInitialSave();
    save.profile.campStoryRead = receipt;
    const storage = new MemoryStorage();
    storage.value = 'preserved';
    assert.deepEqual(saveAtomically(storage, save), { ok: false, reason: 'invalid_save' });
    assert.equal(storage.value, 'preserved');
    assert.equal(storage.writes, 0);
  }
});

test('failed receipt persistence leaves the pending dialogue and every saved resource unchanged', () => {
  const storage = new MemoryStorage();
  storage.value = JSON.stringify(createInitialSave());
  const session = new GameSession(storage);
  const before = session.snapshot();
  const bytes = storage.value;
  storage.reject = true;
  assert.equal(session.commit(acknowledgeCampStory, 'S01').reason, 'write_failed');
  assert.deepEqual(session.snapshot(), before);
  assert.equal(storage.value, bytes);
  assert.equal(getCampStoryState(session.snapshot()).dialogueId, 'S01');
  storage.reject = false;
  assert.equal(session.reload().ok, true);
  assert.equal(session.commit(acknowledgeCampStory, 'S01').ok, true);
  assert.equal(getCampStoryState(session.snapshot()).dialogueId, null);
});
