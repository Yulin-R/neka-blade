import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSave } from '../src/domain/progression.js';
import {
  startExpedition, recordRoomClear, resolveRoomReward, advanceRoom, chooseCheckpoint,
  defeatBoss, recordDropSpawn, recordDropPickup, finishVictory, abandonExpedition, recoverExpedition, die, DROP_SLOTS,
} from '../src/domain/expedition.js';
import { readSave, saveAtomically, SAVE_KEY } from '../src/domain/save-store.js';
import { GameSession } from '../src/application/game-session.js';
import { craftEchoBuckle, upgradeEchoBuckle, equipTrinket, getEquippedTrinket, getEchoBuckleFocusGain } from '../src/domain/trinkets.js';

function prepared() {
  const save = createInitialSave();
  save.profile.knownRecipes.push('echo-buckle');
  save.profile.materials = { ironScrap: 18, forestCrystal: 6, brokenTabletCore: 1 };
  return save;
}

const ok = result => {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.save;
};

function checkpoint(initial = createInitialSave()) {
  let save = ok(startExpedition(initial, { runId: 'buckle-journey' }));
  for (let room = 1; room <= 3; room += 1) {
    for (const id of Object.keys(DROP_SLOTS).filter(id => DROP_SLOTS[id].roomNumber === room)) {
      save = ok(recordDropSpawn(save, id));
      save = ok(recordDropPickup(save, id));
    }
    save = ok(recordRoomClear(save));
    save = ok(resolveRoomReward(save, { kind: 'upgrade' }));
    save = ok(advanceRoom(save));
  }
  return save;
}

test('recipe, exact costs and one permanent buckle gate crafting without auto-equipping', () => {
  const save = prepared();
  const original = structuredClone(save);
  const crafted = craftEchoBuckle(save);
  assert.equal(crafted.ok, true);
  assert.deepEqual(save, original);
  assert.deepEqual(crafted.save.profile.materials, { ironScrap: 8, forestCrystal: 3, brokenTabletCore: 0 });
  assert.deepEqual(crafted.save.profile.trinkets, { 'echo-buckle': 0 });
  assert.equal(getEquippedTrinket(crafted.save.profile, crafted.save.profile.characters.wanderer), null);
  assert.equal(craftEchoBuckle(crafted.save).reason, 'already_crafted');
  const exact = prepared();
  exact.profile.materials = { ironScrap: 10, forestCrystal: 3, brokenTabletCore: 1 };
  assert.deepEqual(ok(craftEchoBuckle(exact)).profile.materials, { ironScrap: 0, forestCrystal: 0, brokenTabletCore: 0 });
  save.profile.knownRecipes = ['blade', 'bow'];
  assert.equal(craftEchoBuckle(save).reason, 'recipe_unknown');
  for (const id of ['ironScrap', 'forestCrystal', 'brokenTabletCore']) {
    const poor = prepared();
    poor.profile.materials[id] = 0;
    assert.equal(craftEchoBuckle(poor).reason, 'insufficient_materials');
    assert.equal(Object.hasOwn(poor.profile, 'trinkets'), false);
  }
});

test('upgrade consumes the configured cost once, caps at +1 and preserves the slot', () => {
  const crafted = craftEchoBuckle(prepared()).save;
  const equipped = equipTrinket(crafted, 'wanderer', 'echo-buckle').save;
  const upgraded = upgradeEchoBuckle(equipped);
  assert.equal(upgraded.ok, true);
  assert.deepEqual(upgraded.save.profile.materials, { ironScrap: 0, forestCrystal: 0, brokenTabletCore: 0 });
  assert.deepEqual(getEquippedTrinket(upgraded.save.profile, upgraded.save.profile.characters.wanderer), { id: 'echo-buckle', level: 1 });
  assert.equal(upgradeEchoBuckle(upgraded.save).reason, 'upgrade_at_cap');
  assert.equal(upgradeEchoBuckle(prepared()).reason, 'trinket_not_owned');
  const unequipped = ok(upgradeEchoBuckle(crafted));
  assert.equal(getEquippedTrinket(unequipped.profile, unequipped.profile.characters.wanderer), null);
  crafted.profile.materials.ironScrap = 7;
  assert.equal(upgradeEchoBuckle(crafted).reason, 'insufficient_materials');
});

test('one slot requires ownership and locks craft, upgrade and equip throughout an expedition', () => {
  assert.equal(equipTrinket(prepared(), 'wanderer', 'echo-buckle').reason, 'trinket_not_owned');
  const crafted = craftEchoBuckle(prepared()).save;
  assert.equal(equipTrinket(crafted, 'missing', null).reason, 'unknown_character');
  assert.equal(equipTrinket(crafted, 'wanderer', 'missing').reason, 'unknown_trinket');
  const equipped = equipTrinket(crafted, 'wanderer', 'echo-buckle').save;
  assert.equal(equipTrinket(equipped, 'wanderer', 'echo-buckle').duplicate, true);
  assert.equal(equipTrinket(equipped, 'wanderer', null).save.profile.characters.wanderer.trinketId, null);
  const run = startExpedition(equipped, { runId: 'buckle-lock' }).save;
  assert.equal(run.expedition.characterConfig.trinketId, 'echo-buckle');
  for (const operation of [craftEchoBuckle, upgradeEchoBuckle, value => equipTrinket(value, 'wanderer', null)]) {
    assert.equal(operation(run).reason, 'configuration_locked');
  }
});

test('old v1 saves remain byte-identical and optional trinket data is strictly validated', () => {
  let contents = JSON.stringify(createInitialSave());
  const storage = { getItem: () => contents, setItem: (_, value) => { contents = value; } };
  const oldBytes = contents;
  assert.equal(readSave(storage).ok, true);
  assert.equal(contents, oldBytes);
  assert.equal(getEquippedTrinket(readSave(storage).save.profile, {}), null);
  const equipped = equipTrinket(craftEchoBuckle(prepared()).save, 'wanderer', 'echo-buckle').save;
  assert.equal(saveAtomically(storage, equipped).ok, true);
  assert.deepEqual(readSave(storage).save, equipped);
  const invalid = [
    save => { save.profile.trinkets = null; },
    save => { save.profile.trinkets = []; },
    save => { save.profile.trinkets = { 'echo-buckle': 2 }; },
    save => { save.profile.trinkets = { 'echo-buckle': -1 }; },
    save => { save.profile.trinkets = { 'echo-buckle': 0.5 }; },
    save => { save.profile.trinkets = { 'echo-buckle': '0' }; },
    save => { save.profile.trinkets = { 'echo-buckle': true }; },
    save => { save.profile.trinkets = { unknown: 0 }; },
    save => { save.profile.characters.wanderer.trinketId = 'unknown'; },
    save => { save.profile.characters.wanderer.trinketId = 0; },
    save => { save.profile.trinkets = {}; save.profile.characters.wanderer.trinketId = 'echo-buckle'; },
  ];
  for (const mutate of invalid) {
    const bad = structuredClone(equipped);
    mutate(bad);
    const before = contents;
    assert.equal(saveAtomically(storage, bad).reason, 'invalid_save');
    assert.equal(contents, before);
    contents = JSON.stringify(bad);
    assert.equal(readSave(storage).reason, 'corrupt_save');
    contents = before;
  }
});

test('old active v1 saves load and recover without adding trinket fields or writing on read', () => {
  const legacy = ok(startExpedition(createInitialSave(), { runId: 'legacy-active-buckle' }));
  const bytes = JSON.stringify(legacy);
  let writes = 0;
  const storage = { getItem: () => bytes, setItem: () => { writes += 1; } };
  const loaded = readSave(storage);
  assert.equal(loaded.ok, true);
  assert.deepEqual(loaded.save, legacy);
  const session = new GameSession(storage);
  assert.deepEqual(session.snapshot(), legacy);
  assert.equal(writes, 0);
  const restored = ok(recoverExpedition(loaded.save));
  assert.equal(Object.hasOwn(restored.profile, 'trinkets'), false);
  assert.equal(Object.hasOwn(restored.profile.characters.wanderer, 'trinketId'), false);
  assert.equal(Object.hasOwn(restored.expedition.characterConfig, 'trinketId'), false);
  assert.equal(saveAtomically(storage, restored).ok, true);
  assert.equal(writes, 1);
  assert.equal(JSON.stringify(restored), bytes);
});

test('all legal expedition phases keep trinket ownership and the character slot locked', () => {
  const equipped = ok(equipTrinket(ok(craftEchoBuckle(prepared())), 'wanderer', 'echo-buckle'));
  const phases = [];
  let save = ok(startExpedition(equipped, { runId: 'all-phase-buckle-lock' }));
  const check = () => {
    const original = structuredClone(save);
    assert.equal(saveAtomically({ setItem() {} }, save).ok, true);
    for (const operation of [craftEchoBuckle, upgradeEchoBuckle, value => equipTrinket(value, 'wanderer', null)]) {
      assert.deepEqual(operation(save), { ok: false, reason: 'configuration_locked' });
      assert.deepEqual(save, original);
    }
    assert.deepEqual(save.expedition.characterConfig, equipped.profile.characters.wanderer);
    assert.equal(getEquippedTrinket(save.profile, save.expedition.characterConfig).level, 0);
    phases.push(save.expedition.phase);
  };
  for (let room = 1; room <= 3; room += 1) {
    check();
    save = ok(recordRoomClear(save));
    check();
    save = ok(resolveRoomReward(save, { kind: 'upgrade' }));
    check();
    save = ok(advanceRoom(save));
  }
  check();
  save = ok(chooseCheckpoint(save, 'continue'));
  check();
  save = ok(defeatBoss(save));
  check();
  assert.deepEqual([...new Set(phases)], ['combat', 'reward', 'exit', 'checkpoint', 'boss', 'boss-loot']);
});

test('active trinket slot snapshots reject divergent persisted configuration without overwriting bytes', () => {
  for (const level of [0, 1]) {
    let camp = ok(craftEchoBuckle(prepared()));
    if (level === 1) camp = ok(upgradeEchoBuckle(camp));
    camp = ok(equipTrinket(camp, 'wanderer', 'echo-buckle'));
    const run = ok(startExpedition(camp, { runId: 'equipped-active-' + level }));
    let contents = JSON.stringify(run);
    let writes = 0;
    const storage = { getItem: () => contents, setItem: (_, value) => { contents = value; writes += 1; } };
    assert.deepEqual(readSave(storage).save, run);
    assert.equal(writes, 0);
    const bad = structuredClone(run);
    bad.profile.characters.wanderer.trinketId = null;
    assert.equal(saveAtomically(storage, bad).reason, 'invalid_save');
    assert.equal(contents, JSON.stringify(run));
    assert.equal(writes, 0);
    contents = JSON.stringify(bad);
    const session = new GameSession(storage);
    assert.equal(session.error, 'corrupt_save');
    assert.equal(session.snapshot(), null);
    assert.equal(session.commit(craftEchoBuckle).reason, 'corrupt_save');
    assert.equal(writes, 0);
    assert.equal(contents, JSON.stringify(bad));
  }
});

test('only successful boss extraction unlocks the recipe and failed settlement never creates a craftable item', () => {
  const staging = checkpoint();
  const failed = ok(abandonExpedition(staging));
  assert.equal(craftEchoBuckle(failed).reason, 'recipe_unknown');
  const boss = ok(chooseCheckpoint(staging, 'continue'));
  const loot = ok(recordDropPickup(ok(defeatBoss(boss)), 'boss/guardian/core'));
  assert.equal(loot.profile.knownRecipes.includes('echo-buckle'), false);
  const extracted = ok(finishVictory(loot));
  assert.equal(extracted.profile.knownRecipes.includes('echo-buckle'), true);
  assert.deepEqual(ok(craftEchoBuckle(extracted)).profile.materials, { ironScrap: 2, forestCrystal: 0, brokenTabletCore: 0 });
  let contents = JSON.stringify(loot);
  const storage = { getItem: () => contents, setItem: () => { throw new Error('quota'); } };
  const session = new GameSession(storage);
  assert.equal(session.commit(finishVictory).reason, 'write_failed');
  assert.equal(contents, JSON.stringify(loot));
  assert.deepEqual(session.snapshot(), loot);
  assert.equal(Object.hasOwn(session.snapshot().profile, 'trinkets'), false);
  assert.equal(session.snapshot().profile.knownRecipes.includes('echo-buckle'), false);
});

test('revive, recovery and terminal failure preserve owned trinkets and equipped slot', () => {
  const owned = ok(upgradeEchoBuckle(ok(craftEchoBuckle(prepared()))));
  const camp = ok(equipTrinket(owned, 'wanderer', 'echo-buckle'));
  const run = ok(startExpedition(camp, { runId: 'buckle-lifecycle' }));
  for (const next of [ok(die(run)), ok(recoverExpedition(run)), ok(abandonExpedition(run))]) {
    assert.deepEqual(next.profile.trinkets, { 'echo-buckle': 1 });
    assert.equal(next.profile.characters.wanderer.trinketId, 'echo-buckle');
    assert.equal(saveAtomically({ setItem() {} }, next).ok, true);
  }
});

test('failed writes adopt neither materials nor item or slot, and retries charge once', () => {
  let contents = JSON.stringify(prepared());
  let fail = true;
  const storage = { getItem: key => key === SAVE_KEY ? contents : null, setItem: (_, value) => {
    if (fail) throw new Error('quota');
    contents = value;
  } };
  const session = new GameSession(storage);
  for (const operation of [craftEchoBuckle, upgradeEchoBuckle, save => equipTrinket(save, 'wanderer', 'echo-buckle')]) {
    fail = true;
    const before = contents;
    assert.equal(session.commit(operation).reason, 'write_failed');
    assert.equal(contents, before);
    assert.deepEqual(session.snapshot(), JSON.parse(before));
    fail = false;
    session.reload();
    assert.equal(session.commit(operation).ok, true);
  }
});

test('only timely base-heavy body hits earn the configured 5 or 8 focus', () => {
  const hit = { parryTick: 30, tick: 149, moveId: 'heavy', outcome: 'hit', isBaseAttack: true };
  for (const [level, expected] of [[0, 5], [1, 8]]) {
    const buckle = { id: 'echo-buckle', level };
    assert.equal(getEchoBuckleFocusGain(buckle, hit), expected);
    assert.equal(getEchoBuckleFocusGain(buckle, { ...hit, outcome: 'killed' }), expected);
    for (const difference of [{ tick: 150 }, { tick: 29 }, { parryTick: null }, { moveId: 'light1' },
      { moveId: 'reflect' }, { isBaseAttack: false }, { outcome: 'blocked' }, { outcome: 'shield_broken' }, { outcome: 'already_resolved' }]) {
      assert.equal(getEchoBuckleFocusGain(buckle, { ...hit, ...difference }), 0, JSON.stringify(difference));
    }
  }
  assert.equal(getEchoBuckleFocusGain(null, hit), 0);
});
