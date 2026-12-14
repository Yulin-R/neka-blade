import { persistTransition, readSave } from '../domain/save-store.js';

const copy = value => structuredClone(value);

export class GameSession {
  constructor(storage) {
    this.storage = storage;
    this.currentSave = null;
    this.error = null;
    this.readError = null;
    this.reload();
  }

  snapshot() {
    return this.currentSave === null ? null : copy(this.currentSave);
  }

  commit(transition, ...args) {
    if (this.readError) return { ok: false, reason: this.readError };
    if (this.currentSave === null) return { ok: false, reason: this.error ?? 'read_failed' };

    const result = persistTransition(this.storage, transition(copy(this.currentSave), ...args));
    if (!result.ok) {
      this.error = result.reason;
      return result;
    }

    this.currentSave = copy(result.save);
    this.error = null;
    return result;
  }

  reload() {
    const result = readSave(this.storage);
    if (!result.ok) {
      this.error = result.reason;
      this.readError = result.reason;
      return result;
    }

    this.currentSave = copy(result.save);
    this.error = null;
    this.readError = null;
    return result;
  }
}
