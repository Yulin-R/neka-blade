import test from 'node:test';
import assert from 'node:assert/strict';
import { GameSession } from '../src/application/game-session.js';
import { createInitialSave } from '../src/domain/progression.js';
import { SAVE_KEY, saveAtomically } from '../src/domain/save-store.js';
import { startExpedition } from '../src/domain/expedition.js';

test('new sessions use the formal save and leave the legacy Demo key untouched', () => {
  const storage = new MemoryStorage();
  storage.setItem('forestbound-collection-v1', 'legacy-data');
  storage.writes = 0;

  const session = new GameSession(storage);

  assert.deepEqual(session.snapshot(), createInitialSave());
  assert.equal(session.error, null);
  assert.equal(storage.getItem(SAVE_KEY), null);
  assert.equal(storage.getItem('forestbound-collection-v1'), 'legacy-data');
  assert.equal(storage.writes, 0);
});

test('successful transitions persist once and adopt the result with its metadata', () => {
  const storage = new MemoryStorage();
  const session = new GameSession(storage);

  const result = session.commit((save, runId) => ({
    ...startExpedition(save, { runId }),
    event: 'expedition-started',
  }), 'session-run');

  assert.equal(result.ok, true);
  assert.equal(result.event, 'expedition-started');
  assert.equal(storage.writes, 1);
  assert.deepEqual(session.snapshot(), result.save);
  assert.deepEqual(JSON.parse(storage.getItem(SAVE_KEY)), result.save);
  assert.equal(session.error, null);
});

test('rule and storage failures leave the current state unchanged', () => {
  const storage = new MemoryStorage();
  const session = new GameSession(storage);
  const before = session.snapshot();

  const rejected = session.commit(() => ({ ok: false, reason: 'invalid_run_id' }));
  assert.deepEqual(rejected, { ok: false, reason: 'invalid_run_id' });
  assert.deepEqual(session.snapshot(), before);
  assert.equal(session.error, 'invalid_run_id');
  assert.equal(storage.writes, 0);

  storage.failWrites = true;
  const failed = session.commit(save => startExpedition(save, { runId: 'write-failure' }));
  assert.deepEqual(failed, { ok: false, reason: 'write_failed' });
  assert.deepEqual(session.snapshot(), before);
  assert.equal(session.error, 'write_failed');
  assert.equal(storage.writes, 1);
  assert.equal(storage.getItem(SAVE_KEY), null);
});

test('a failed initial read blocks commits and never replaces the stored bytes', () => {
  const storage = new MemoryStorage();
  storage.setItem(SAVE_KEY, '{broken');
  storage.writes = 0;
  const session = new GameSession(storage);
  let invoked = false;

  assert.equal(session.snapshot(), null);
  assert.equal(session.error, 'corrupt_save');
  assert.deepEqual(session.commit(() => {
    invoked = true;
    return { ok: true, save: createInitialSave() };
  }), { ok: false, reason: 'corrupt_save' });
  assert.equal(invoked, false);
  assert.equal(storage.writes, 0);
  assert.equal(storage.getItem(SAVE_KEY), '{broken');
});

test('snapshots, transition inputs, and returned results cannot mutate session state', () => {
  const session = new GameSession(new MemoryStorage());
  const snapshot = session.snapshot();
  snapshot.profile.materials.ironScrap = 99;
  assert.equal(session.snapshot().profile.materials.ironScrap, 0);

  const result = session.commit(save => {
    save.profile.materials.ironScrap = 7;
    return { ok: true, save };
  });
  result.save.profile.materials.ironScrap = 99;
  assert.equal(session.snapshot().profile.materials.ironScrap, 7);
});

test('reload retries a failed read and recovers after storage becomes readable', () => {
  const storage = new MemoryStorage();
  storage.setItem(SAVE_KEY, '{broken');
  const session = new GameSession(storage);
  storage.writes = 0;

  storage.removeItem(SAVE_KEY);
  const result = session.reload();

  assert.equal(result.ok, true);
  assert.equal(result.isNew, true);
  assert.deepEqual(session.snapshot(), createInitialSave());
  assert.equal(session.error, null);
  assert.equal(storage.writes, 0);
});

test('failed reload preserves an already loaded snapshot and does not rewrite storage', () => {
  const storage = new MemoryStorage();
  assert.deepEqual(saveAtomically(storage, createInitialSave()), { ok: true });
  storage.writes = 0;
  const session = new GameSession(storage);
  const before = session.snapshot();

  storage.values.set(SAVE_KEY, '{broken');
  const result = session.reload();

  assert.deepEqual(result, { ok: false, reason: 'corrupt_save' });
  assert.deepEqual(session.snapshot(), before);
  assert.equal(session.error, 'corrupt_save');
  assert.equal(storage.writes, 0);
  assert.equal(storage.getItem(SAVE_KEY), '{broken');
});

test('a failed reload blocks stale commits until a successful reload restores a trusted snapshot', () => {
  const storage = new MemoryStorage();
  const session = new GameSession(storage);
  const before = session.snapshot();
  const replacement = createInitialSave();
  replacement.profile.materials.ironScrap = 12;
  const replacementBytes = JSON.stringify(replacement);
  storage.values.set(SAVE_KEY, replacementBytes);
  storage.writes = 0;
  storage.failReads = 1;

  assert.deepEqual(session.reload(), { ok: false, reason: 'read_failed' });
  let transitionCalled = false;
  assert.deepEqual(session.commit(save => {
    transitionCalled = true;
    save.profile.materials.ironScrap = 99;
    return { ok: true, save };
  }), { ok: false, reason: 'read_failed' });

  assert.equal(transitionCalled, false);
  assert.deepEqual(session.snapshot(), before);
  assert.equal(storage.getItem(SAVE_KEY), replacementBytes);
  assert.equal(storage.writes, 0);
  assert.equal(session.reload().ok, true);
  assert.equal(session.snapshot().profile.materials.ironScrap, 12);
});

class MemoryStorage {
  values = new Map();
  writes = 0;
  failWrites = false;
  failReads = 0;

  getItem(key) {
    if (this.failReads > 0) {
      this.failReads -= 1;
      throw new Error('read blocked');
    }
    return this.values.get(key) ?? null;
  }
  setItem(key, value) {
    this.writes += 1;
    if (this.failWrites) throw new Error('quota');
    this.values.set(key, String(value));
  }
  removeItem(key) { this.values.delete(key); }
}
