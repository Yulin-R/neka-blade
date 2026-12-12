import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSave, getLevelProgress, applyExperience, learnTalent, resetTalents, recordSourceClue, craftStartingBow, checkDungeonAccess } from '../src/domain/progression.js';
import { startExpedition, recordDropSpawn, recordDropPickup, recordEncounterHit, recordRoomClear, prepareRewardOffers, resolveRoomReward, advanceRoom, chooseCheckpoint, defeatBoss, finishVictory, die, abandonExpedition, recoverExpedition, DROP_SLOTS, calculateMaterialSettlement } from '../src/domain/expedition.js';
import { readSave, saveAtomically, persistTransition, SAVE_KEY } from '../src/domain/save-store.js';

const start = (id = 'run-a', options = {}) => startExpedition(createInitialSave(), { runId: id, ...options }).save;
function clear(save, { hit = true, choice = 'upgrade' } = {}) {
  if (hit) save = recordEncounterHit(save).save;
  save = recordRoomClear(save).save;
  save = resolveRoomReward(save, { kind: choice }).save;
  return advanceRoom(save).save;
}
function pickup(save, id) { return recordDropPickup(save.expedition.spawnedDropSlots.includes(id) ? save : recordDropSpawn(save, id).save, id).save; }
function checkpoint(save = start()) { for (let room = 0; room < 3; room++) save = clear(save); return save; }
function victory(save = checkpoint()) {
  save = chooseCheckpoint(save, 'continue').save;
  save = recordEncounterHit(save).save;
  save = defeatBoss(save).save;
  save = pickup(save, 'boss/guardian/core');
  return finishVictory(save);
}

test('new saves give the Wanderer an independent default skill loadout', () => {
  const first = createInitialSave();
  const second = createInitialSave();
  assert.deepEqual(first.profile.characters.wanderer.skillLoadout, {
    passiveId: 'flowing-mind', activeId: 'wind-step',
  });
  first.profile.characters.wanderer.skillLoadout.activeId = 'concentration';
  assert.equal(second.profile.characters.wanderer.skillLoadout.activeId, 'wind-step');
});

test('zero material start has a free ordinary blade; unlocked bow also starts ordinary', () => {
  const save = createInitialSave();
  assert.deepEqual(start().expedition.weapon, { weaponId: 'blade', stage: 1 });
  assert.equal(startExpedition(save, { runId: 'bow', weaponId: 'bow' }).reason, 'starting_weapon_locked');
  save.profile.discoveredWeapons.push('bow');
  save.profile.materials = { ironScrap: 8, forestCrystal: 2, brokenTabletCore: 0 };
  const crafted = craftStartingBow(save);
  assert.equal(crafted.ok, true);
  assert.deepEqual(startExpedition(crafted.save, { runId: 'bow', weaponId: 'bow' }).save.expedition.weapon, { weaponId: 'bow', stage: 1 });
  assert.equal(crafted.save.profile.materials.ironScrap, 0);
  assert.equal(craftStartingBow(crafted.save).reason, 'already_unlocked');
});

test('crafting requires discovery, recipe and materials independently and never mutates on rejection', () => {
  const save = createInitialSave();
  save.profile.materials.ironScrap = 8; save.profile.materials.forestCrystal = 2;
  assert.equal(craftStartingBow(save).reason, 'weapon_not_discovered');
  save.profile.discoveredWeapons.push('bow'); save.profile.knownRecipes = ['blade'];
  assert.equal(craftStartingBow(save).reason, 'recipe_unknown');
  save.profile.knownRecipes.push('bow'); save.profile.materials.ironScrap = 7;
  const before = JSON.stringify(save);
  assert.equal(craftStartingBow(save).reason, 'insufficient_materials');
  assert.equal(JSON.stringify(save), before);
});

test('source clues record knowledge alone for every supported source and are idempotent', () => {
  const initial = createInitialSave();
  assert.deepEqual(initial.profile.knownClues, []);
  assert.ok(initial.profile.knownRecipes.includes('bow'));
  let save = initial;
  for (const id of ['bow', 'ironScrap', 'forestCrystal', 'brokenTabletCore']) {
    const before = structuredClone(save);
    const result = recordSourceClue(save, id);
    assert.equal(result.ok, true);
    assert.deepEqual(save, before);
    save = result.save;
    assert.deepEqual(save, { ...before, profile: { ...before.profile, knownClues: [...before.profile.knownClues, id] } });
    const duplicate = recordSourceClue(save, id);
    assert.equal(duplicate.ok, true);
    assert.deepEqual(duplicate.save, save);
  }
  assert.deepEqual(initial.profile.knownClues, []);
  assert.equal(craftStartingBow(save).reason, 'weapon_not_discovered');
});

test('source clues reject unknown IDs and camp interactions during an expedition without mutation', () => {
  const save = createInitialSave();
  const before = structuredClone(save);
  for (const id of ['blade', 'unknown', '__proto__', '', null, undefined]) {
    assert.deepEqual(recordSourceClue(save, id), { ok: false, reason: 'unknown_source_clue' });
    assert.deepEqual(save, before);
  }
  const active = startExpedition(save, { runId: 'clue-lock' }).save;
  const activeBefore = structuredClone(active);
  assert.deepEqual(recordSourceClue(active, 'bow'), { ok: false, reason: 'configuration_locked' });
  assert.deepEqual(active, activeBefore);
});

test('old version-one saves gain a clue only on interaction and keep it after expedition failure', () => {
  const legacy = createInitialSave();
  delete legacy.profile.knownClues;
  const result = recordSourceClue(legacy, 'bow');
  assert.equal(result.ok, true);
  assert.equal(Object.hasOwn(legacy.profile, 'knownClues'), false);
  assert.deepEqual(result.save.profile.knownClues, ['bow']);
  const active = startExpedition(result.save, { runId: 'keep-clue' }).save;
  const failed = abandonExpedition(active).save;
  assert.deepEqual(failed.profile.knownClues, ['bow']);
  assert.deepEqual(failed.profile.discoveredWeapons, ['blade']);
  assert.deepEqual(failed.profile.materials, { ironScrap: 0, forestCrystal: 0, brokenTabletCore: 0 });
});

test('experience waits for terminal settlement; first room reaches level two and repeat settlement is idempotent', () => {
  let save = clear(start());
  assert.equal(save.profile.characters.wanderer.experience, 0);
  const result = abandonExpedition(save);
  save = result.save;
  assert.equal(save.profile.characters.wanderer.experience, 100);
  assert.equal(save.profile.characters.wanderer.level, 2);
  assert.equal(save.profile.characters.wanderer.availableTalentPoints, 1);
  assert.equal(abandonExpedition(save, 'run-a').duplicate, true);
  assert.equal(startExpedition(save, { runId: 'run-a' }).reason, 'run_already_settled');
});

test('no-hit experience is once per encounter and reviving cannot erase hit history', () => {
  let save = start();
  save = recordEncounterHit(save).save;
  save = die(save).save;
  save = recordRoomClear(save).save;
  assert.equal(save.expedition.experienceEvents[0].amount, 100);
  assert.equal(recordRoomClear(save).reason, 'room_already_cleared');
  const clean = recordRoomClear(start('clean')).save;
  assert.equal(clean.expedition.experienceEvents[0].amount, 110);
});

test('failed unfinished encounter earns zero while full victory grants 550 and no-hit victory grants 595', () => {
  assert.equal(abandonExpedition(start()).save.profile.characters.wanderer.experience, 0);
  assert.equal(victory().save.profile.characters.wanderer.experience, 550);
  let save = start();
  for (let i = 0; i < 3; i++) save = clear(save, { hit: false });
  save = chooseCheckpoint(save, 'continue').save;
  save = defeatBoss(save).save;
  save = pickup(save, 'boss/guardian/core');
  assert.equal(finishVictory(save).save.profile.characters.wanderer.experience, 595);
});

test('victory settlement requires the boss core to be spawned and actually picked up', () => {
  let save = chooseCheckpoint(checkpoint(), 'continue').save;
  save = defeatBoss(save).save;
  const pending = JSON.stringify(save);
  assert.equal(finishVictory(save).reason, 'boss_core_unclaimed');
  assert.equal(JSON.stringify(save), pending);
  save = pickup(save, 'boss/guardian/core');
  assert.equal(finishVictory(save).ok, true);
});

test('level thresholds cap at five with four earned points and six single-point talents reset free', () => {
  let save = applyExperience(createInitialSave(), 'wanderer', 99999);
  assert.equal(save.profile.characters.wanderer.experience, 1650);
  assert.equal(getLevelProgress(save.profile.characters.wanderer).level, 5);
  save = learnTalent(save, 'wanderer', 'keen-edge').save;
  assert.equal(save.profile.characters.wanderer.availableTalentPoints, 3);
  assert.equal(learnTalent(save, 'wanderer', 'keen-edge').reason, 'talent_already_learned');
  for (const id of ['heavy-commitment', 'parry-opening', 'swift-step']) save = learnTalent(save, 'wanderer', id).save;
  assert.equal(learnTalent(save, 'wanderer', 'guarded-start').reason, 'no_talent_points');
  save = resetTalents(save, 'wanderer').save;
  assert.deepEqual(save.profile.characters.wanderer.talents, []);
  assert.equal(save.profile.characters.wanderer.availableTalentPoints, 4);
  assert.equal(learnTalent(save, 'wanderer', 'evasive-focus').ok, true);
  assert.equal(learnTalent(save, 'wanderer', 'guarded-start').ok, true);
});

test('configuration locks in expedition and character snapshot remains independent', () => {
  let save = applyExperience(createInitialSave(), 'wanderer', 100);
  save = learnTalent(save, 'wanderer', 'keen-edge').save;
  save = startExpedition(save, { runId: 'lock' }).save;
  assert.equal(resetTalents(save, 'wanderer').reason, 'configuration_locked');
  assert.equal(learnTalent(save, 'wanderer', 'swift-step').reason, 'configuration_locked');
  assert.equal(craftStartingBow(save).reason, 'configuration_locked');
  save.profile.characters.wanderer.talents = [];
  assert.deepEqual(save.expedition.characterConfig.talents, ['keen-edge']);
});

test('guarded-start adds one guard once to both expedition entry snapshots', () => {
  let save = applyExperience(createInitialSave(), 'wanderer', 100);
  save = learnTalent(save, 'wanderer', 'guarded-start').save;
  const result = startExpedition(save, { runId: 'guarded-start' });
  assert.equal(result.ok, true);
  assert.equal(result.save.expedition.resources.guard, 3);
  assert.equal(result.save.expedition.roomEntryResources.guard, 3);
  assert.equal(save.expedition, null, 'starting an expedition does not mutate the profile save');
});

test('P07 access metadata distinguishes level recommendation from the shared hard-mode gate', () => {
  const save = createInitialSave();
  const normal = checkDungeonAccess(save, 'normal');
  assert.deepEqual(normal, { ok: true, minimumLevel: 1, recommendedLevel: 1, level: 1, recommended: true });
  assert.equal(startExpedition(save, { runId: 'normal', difficulty: 'normal' }).ok, true);

  const hard = checkDungeonAccess(save, 'hard');
  assert.equal(hard.reason, 'normal_clear_required');
  assert.equal(startExpedition(save, { runId: 'blocked-hard', difficulty: 'hard' }).reason, hard.reason);

  save.profile.completedNormalDungeons.push('forest-court-outer-edge');
  const recommended = checkDungeonAccess(save, 'hard');
  assert.deepEqual(recommended, { ok: true, minimumLevel: 1, recommendedLevel: 2, level: 1, recommended: false });
  const launch = startExpedition(save, { runId: 'hard', difficulty: 'hard' });
  assert.equal(launch.ok, true);
  assert.equal(launch.save.expedition.difficulty, 'hard');
});

test('victory alone records shared main quest, normal clear and brought-out recipe', () => {
  const win = victory().save;
  assert.ok(win.profile.completedNormalDungeons.includes('forest-court-outer-edge'));
  assert.ok(win.profile.completedMainQuests.includes('outer-edge-survey'));
  assert.ok(win.profile.knownRecipes.includes('echo-buckle'));
  assert.equal(checkDungeonAccess(win, 'hard').ok, true);
  const failed = abandonExpedition(checkpoint()).save;
  assert.deepEqual(failed.profile.completedNormalDungeons, []);
  assert.deepEqual(failed.profile.completedMainQuests, []);
  assert.equal(failed.profile.knownRecipes.includes('echo-buckle'), false);
});

test('spawn and preview reveal nothing; actual pickup reveals all materials in that slot once', () => {
  let save = start();
  assert.equal(recordDropPickup(save, 'r1/archer/iron-crystal').reason, 'drop_not_spawned');
  save = recordDropSpawn(save, 'r1/archer/iron-crystal').save;
  assert.deepEqual(save.profile.discoveredMaterials, []);
  save = recordDropPickup(save, 'r1/archer/iron-crystal').save;
  assert.deepEqual(save.profile.discoveredMaterials, ['ironScrap', 'forestCrystal']);
  assert.equal(recordDropPickup(save, 'r1/archer/iron-crystal').reason, 'drop_slot_already_claimed');
  assert.equal(recordDropSpawn(save, 'r2/shield/iron').reason, 'drop_not_in_current_room');
});

test('draw choice persists candidates, blocks upgrade immediately and reveals only the actual chosen weapon', () => {
  let save = recordRoomClear(start()).save;
  const offers = prepareRewardOffers(save, () => 0.99);
  assert.equal(offers.offers.length, 2);
  assert.equal(new Set(offers.offers.map(x => x.weaponId)).size, 2);
  save = offers.save;
  assert.deepEqual(save.profile.discoveredWeapons, ['blade']);
  assert.equal(resolveRoomReward(save, { kind: 'upgrade' }).reason, 'draw_already_committed');
  assert.deepEqual(prepareRewardOffers(save, () => 0).offers, offers.offers);
  save = resolveRoomReward(save, { kind: 'draw', candidateIndex: 1 }).save;
  assert.deepEqual(save.expedition.weapon, { weaponId: 'bow', stage: 4 });
  assert.deepEqual(save.profile.discoveredWeapons, ['blade', 'bow']);
  assert.equal(resolveRoomReward(save, { kind: 'upgrade' }).reason, 'reward_already_used');
});

test('keeping a drawn offer consumes the opportunity and cannot upgrade later', () => {
  let save = prepareRewardOffers(recordRoomClear(start()).save, () => 0).save;
  save = resolveRoomReward(save, { kind: 'keep' }).save;
  assert.equal(save.expedition.weapon.stage, 1);
  assert.equal(resolveRoomReward(save, { kind: 'upgrade' }).reason, 'reward_already_used');
  assert.equal(advanceRoom(save).save.expedition.roomNumber, 2);
});

test('three upgrades guarantee epic with no fourth room reward; a new run resets to ordinary', () => {
  let save = checkpoint();
  assert.equal(save.expedition.weapon.stage, 4);
  assert.equal(recordRoomClear(save).ok, false);
  save = chooseCheckpoint(save, 'withdraw').save;
  assert.equal(startExpedition(save, { runId: 'run-b' }).save.expedition.weapon.stage, 1);
});

test('early epic offers at most two later material substitutes and both remain at risk', () => {
  let save = prepareRewardOffers(recordRoomClear(start()).save, () => 0.99).save;
  save = resolveRoomReward(save, { kind: 'draw', candidateIndex: 0 }).save;
  save = advanceRoom(save).save;
  save = clear(clear(save));
  assert.equal(save.expedition.pendingMaterials.ironScrap, 2);
  assert.equal(chooseCheckpoint(save, 'withdraw').save.profile.materials.ironScrap, 2);
  assert.equal(abandonExpedition(save).save.profile.materials.ironScrap, 0);
});

test('epic material substitute records iron discovery, while a living boss cannot spawn or claim its core', () => {
  let save = checkpoint(start());
  save = chooseCheckpoint(save, 'continue').save;
  assert.equal(recordDropSpawn(save, 'boss/guardian/core').reason, 'drop_not_in_current_room');
  assert.equal(recordDropPickup(save, 'boss/guardian/core').reason, 'drop_not_in_current_room');

  save = start();
  save = prepareRewardOffers(recordRoomClear(save).save, () => 0.999).save;
  save = resolveRoomReward(save, { kind: 'draw', candidateIndex: 0 }).save;
  save = advanceRoom(save).save;
  save = clear(clear(save));
  assert.ok(save.profile.discoveredMaterials.includes('ironScrap'));
  assert.equal(save.expedition.pendingMaterials.ironScrap, 2);
  const failed = abandonExpedition(save).save;
  assert.equal(failed.profile.materials.ironScrap, 0);
  assert.ok(failed.profile.discoveredMaterials.includes('ironScrap'));
});

test('fixed drops total 12 iron, 3 crystal, 1 core with no automatic room materials', () => {
  let save = start();
  for (let room = 1; room <= 3; room++) {
    for (const [id, source] of Object.entries(DROP_SLOTS)) if (source.roomNumber === room) save = pickup(save, id);
    save = clear(save);
  }
  assert.deepEqual(save.expedition.pendingMaterials, { ironScrap: 9, forestCrystal: 3, brokenTabletCore: 0 });
  save = chooseCheckpoint(save, 'continue').save;
  save = defeatBoss(save).save;
  save = pickup(save, 'boss/guardian/core');
  const win = finishVictory(save);
  assert.deepEqual(win.save.profile.materials, { ironScrap: 12, forestCrystal: 3, brokenTabletCore: 1 });
});

test('boss defeat preserves final combat resources and rejects invalid snapshots atomically', () => {
  const save = chooseCheckpoint(checkpoint(start()), 'continue').save;
  const resources = { guard: 1, focus: 21, cooldowns: { dodge: 13 } };
  const defeated = defeatBoss(save, resources);
  assert.deepEqual(defeated.save.expedition.resources, resources);
  assert.equal(defeated.save.expedition.phase, 'boss-loot');
  assert.equal(save.expedition.phase, 'boss');
  for (const invalid of [null, false, { ...resources, guard: -1 }]) {
    assert.equal(defeatBoss(save, invalid).reason, 'invalid_resources');
  }
});

test('one risk segment loses all pending materials on final failure, but discovery and experience stay', () => {
  let save = pickup(start(), 'r1/archer/iron-crystal');
  save = clear(save);
  const failed = abandonExpedition(save).save;
  assert.equal(failed.profile.characters.wanderer.experience, 100);
  assert.deepEqual(failed.profile.materials, { ironScrap: 0, forestCrystal: 0, brokenTabletCore: 0 });
  assert.ok(failed.profile.discoveredMaterials.includes('forestCrystal'));
});

test('hard death clears materials but never refunds claimed slots or earned experience', () => {
  const profile = createInitialSave(); profile.profile.completedNormalDungeons.push('forest-court-outer-edge');
  let save = startExpedition(profile, { runId: 'hard', difficulty: 'hard' }).save;
  save = pickup(save, 'r1/pursuer-a/iron');
  save = die(save).save;
  assert.equal(save.expedition.pendingMaterials.ironScrap, 0);
  assert.equal(recordDropPickup(save, 'r1/pursuer-a/iron').reason, 'drop_slot_already_claimed');
  save = recordRoomClear(save).save;
  assert.equal(abandonExpedition(save).save.profile.characters.wanderer.experience, 100);
});

test('two revives keep room rewards independent; third death settles once', () => {
  let save = start();
  for (let i = 0; i < 2; i++) { const result = die(save); assert.equal(result.retry, true); save = result.save; }
  assert.equal(save.expedition.revivesRemaining, 0);
  const final = die(save);
  assert.equal(final.retry, false);
  assert.equal(final.save.expedition, null);
  assert.equal(abandonExpedition(final.save, 'run-a').duplicate, true);
});

test('interruption keeps earned/picked rewards and revive count while restoring room entry resources', () => {
  let save = start();
  save = pickup(save, 'r1/pursuer-a/iron');
  save.expedition.resources.guard = 0;
  save = recoverExpedition(save).save;
  assert.equal(save.expedition.resources.guard, 2);
  assert.equal(save.expedition.pendingMaterials.ironScrap, 1);
  assert.equal(recordDropPickup(save, 'r1/pursuer-a/iron').reason, 'drop_slot_already_claimed');
  save = die(save).save;
  assert.equal(recoverExpedition(save).save.expedition.revivesRemaining, 1);
  save = recordRoomClear(save).save;
  save = prepareRewardOffers(save, () => 0.99).save;
  assert.deepEqual(recoverExpedition(save).save.expedition.reward, save.expedition.reward);
});

test('cross-room resources carry forward instead of refilling', () => {
  let save = recordRoomClear(start()).save;
  save = resolveRoomReward(save, { kind: 'upgrade' }).save;
  save = advanceRoom(save, { guard: 1, focus: 37, cooldowns: { focus: 18 } }).save;
  assert.deepEqual(save.expedition.resources, save.expedition.roomEntryResources);
  assert.equal(recoverExpedition(save).save.expedition.resources.guard, 1);
  assert.equal(die(save).save.expedition.resources.focus, 37);
});

test('saving a settlement failure cannot change the previously saved run; reload can settle once', () => {
  const storage = new Map();
  let failWrites = false;
  const adapter = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => { if (failWrites) throw Error('quota'); storage.set(key, value); } };
  let save = checkpoint();
  assert.equal(saveAtomically(adapter, save).ok, true);
  const before = storage.get(SAVE_KEY);
  failWrites = true;
  assert.equal(saveAtomically(adapter, chooseCheckpoint(save, 'withdraw').save).reason, 'write_failed');
  assert.equal(storage.get(SAVE_KEY), before);
  failWrites = false;
  save = chooseCheckpoint(readSave(adapter).save, 'withdraw').save;
  assert.equal(saveAtomically(adapter, save).ok, true);
  assert.equal(readSave(adapter).save.profile.characters.wanderer.experience, 300);
  assert.deepEqual(readSave(adapter).save.settlementIds, ['run-a']);
});

test('same inputs and fixed random produce byte-identical envelopes without mutating inputs', () => {
  const initial = start(); const before = JSON.stringify(initial);
  const replay = () => prepareRewardOffers(recordRoomClear(initial).save, () => 0.7).save;
  assert.equal(JSON.stringify(replay()), JSON.stringify(replay()));
  assert.equal(JSON.stringify(initial), before);
});

test('normal failure discards failed segment then aggregates each material before rounding', () => {
  const materials = calculateMaterialSettlement([
    { segment: 1, materials: { ironScrap: 7, forestCrystal: 1, brokenTabletCore: 0 } },
    { segment: 1, materials: { ironScrap: 5, forestCrystal: 2, brokenTabletCore: 0 } },
    { segment: 2, materials: { ironScrap: 30, forestCrystal: 30, brokenTabletCore: 1 } },
  ], { outcome: 'failure', difficulty: 'normal', failedSegment: 2 });
  assert.deepEqual(materials, { ironScrap: 7, forestCrystal: 1, brokenTabletCore: 0 });
});

test('quality weights honor every boundary in all three rooms and invalid rolls are atomic', () => {
  const rows = [[70, 90, 98], [50, 80, 95], [30, 60, 85]];
  let save = recordRoomClear(start()).save;
  for (let room = 0; room < 3; room++) {
    const boundaries = [0, ...rows[room].map(x => x / 100)];
    for (let stage = 1; stage <= 4; stage++) {
      const roll = boundaries[stage - 1];
      assert.equal(prepareRewardOffers(save, () => roll).offers[0].stage, stage);
      if (stage > 1) assert.equal(prepareRewardOffers(save, () => roll - 0.000001).offers[0].stage, stage - 1);
    }
    for (const roll of [-1, 1, NaN, Infinity]) assert.equal(prepareRewardOffers(save, () => roll).reason, 'invalid_random');
    save = advanceRoom(resolveRoomReward(save, { kind: 'upgrade' }).save).save;
    if (room < 2) save = recordRoomClear(save).save;
  }
});

test('every legal transition survives complete save and reload without changing the envelope', () => {
  let bytes = null;
  const storage = { getItem: () => bytes, setItem: (_key, value) => { bytes = value; } };
  const reload = result => {
    assert.equal(result.ok, true, result.reason);
    assert.equal(persistTransition(storage, result).ok, true);
    const restored = readSave(storage);
    assert.equal(restored.ok, true, restored.reason);
    assert.deepEqual(restored.save, result.save);
    return restored.save;
  };
  let save = reload(startExpedition(createInitialSave(), { runId: 'persisted' }));
  for (let room = 1; room <= 3; room++) {
    for (const [id, slot] of Object.entries(DROP_SLOTS)) if (slot.roomNumber === room) {
      save = reload(recordDropSpawn(save, id));
      save = reload(recordDropPickup(save, id));
    }
    save = reload(recordRoomClear(save));
    if (room === 1) {
      save = reload(prepareRewardOffers(save, () => 0.99));
      save = reload(recoverExpedition(save));
      save = reload(resolveRoomReward(save, { kind: 'draw', candidateIndex: 1 }));
    } else save = reload(resolveRoomReward(save, { kind: 'upgrade' }));
    save = reload(advanceRoom(save));
  }
  save = reload(chooseCheckpoint(save, 'continue'));
  save = reload(die(save));
  save = reload(defeatBoss(save));
  save = reload(recordDropPickup(save, 'boss/guardian/core'));
  save = reload(finishVictory(save));
  assert.deepEqual(save.profile.materials, { ironScrap: 14, forestCrystal: 3, brokenTabletCore: 1 });
});

test('out-of-order commands and stale abandon confirmations cannot settle another run', () => {
  let save = start();
  assert.equal(advanceRoom(save).reason, 'exit_locked');
  assert.equal(chooseCheckpoint(save, 'withdraw').reason, 'not_at_checkpoint');
  assert.equal(defeatBoss(save).reason, 'not_in_boss_fight');
  assert.equal(finishVictory(save).reason, 'boss_not_defeated');
  assert.equal(checkDungeonAccess(save, 'normal', '__proto__').reason, 'unknown_character');
  assert.equal(abandonExpedition(save, 'different-run').reason, 'run_id_mismatch');
  save = abandonExpedition(save).save;
  save = startExpedition(save, { runId: 'new-run' }).save;
  const duplicate = abandonExpedition(save, 'run-a');
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.save.expedition.runId, 'new-run');
});

test('a second character shares discoveries and access while experience and talent points remain independent', () => {
  const save = createInitialSave();
  save.profile.characters.testCharacter = structuredClone(save.profile.characters.wanderer);
  save.profile.completedNormalDungeons.push('forest-court-outer-edge');
  let result = startExpedition(save, { runId: 'second', characterId: 'testCharacter', difficulty: 'hard' }).save;
  result = clear(result);
  result = abandonExpedition(result).save;
  assert.equal(result.profile.characters.testCharacter.experience, 100);
  assert.equal(result.profile.characters.wanderer.experience, 0);
  assert.equal(checkDungeonAccess(result, 'hard', 'wanderer').ok, true);
});
