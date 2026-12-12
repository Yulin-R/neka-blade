import { applyExperience, checkDungeonAccess, MATERIAL_IDS } from './progression.js';
import { getExpeditionStartingGuard } from './talent-effects.js';

const copy = value => structuredClone(value);
const fail = reason => ({ ok: false, reason });
const emptyMaterials = () => ({ ironScrap: 0, forestCrystal: 0, brokenTabletCore: 0 });
const isResourceSnapshot = value => value && Number.isSafeInteger(value.guard) && value.guard >= 0 && value.guard <= 3
  && Number.isFinite(value.focus) && value.focus >= 0 && value.focus <= 100
  && value.cooldowns && typeof value.cooldowns === 'object' && !Array.isArray(value.cooldowns)
  && Object.values(value.cooldowns).every(ticks => Number.isSafeInteger(ticks) && ticks >= 0);
export const ROOM_QUALITY_WEIGHTS = Object.freeze([
  Object.freeze([70, 20, 8, 2]), Object.freeze([50, 30, 15, 5]), Object.freeze([30, 30, 25, 15]),
]);
const slot = (roomNumber, enemyId, ironScrap, forestCrystal = 0, brokenTabletCore = 0) =>
  Object.freeze({ roomNumber, enemyId, materials: Object.freeze({ ironScrap, forestCrystal, brokenTabletCore }) });
export const DROP_SLOTS = Object.freeze({
  'r1/pursuer-a/iron': slot(1, 'pursuer-a', 1),
  'r1/archer/iron-crystal': slot(1, 'archer', 1, 1),
  'r1/pursuer-b/iron': slot(1, 'pursuer-b', 1),
  'r2/shield/iron': slot(2, 'shield', 1),
  'r2/archer/iron-crystal': slot(2, 'archer', 1, 1),
  'r2/pursuer/iron': slot(2, 'pursuer', 1),
  'r3/thorn/iron': slot(3, 'thorn', 1),
  'r3/shield/iron-crystal': slot(3, 'shield', 1, 1),
  'r3/archer/iron': slot(3, 'archer', 1),
  'boss/guardian/core': slot(4, 'guardian', 3, 0, 1),
});

export function startExpedition(save, { runId, difficulty = 'normal', weaponId = 'blade', characterId = 'wanderer', resources = { guard: 2, focus: 0, cooldowns: {} } } = {}) {
  if (save.expedition) return fail('expedition_already_active');
  if (typeof runId !== 'string' || !runId.trim()) return fail('invalid_run_id');
  if (save.settlementIds.includes(runId)) return fail('run_already_settled');
  if (!isResourceSnapshot(resources)) return fail('invalid_resources');
  const access = checkDungeonAccess(save, difficulty, characterId);
  if (!access.ok) return access;
  if (!save.profile.unlockedStartingWeapons.includes(weaponId)) return fail('starting_weapon_locked');
  const next = copy(save);
  const characterConfig = copy(save.profile.characters[characterId]);
  const startingResources = copy(resources);
  startingResources.guard = getExpeditionStartingGuard(characterConfig, startingResources.guard);
  next.expedition = {
    runId, difficulty, characterId, dungeonId: 'forest-court-outer-edge', segment: 1,
    roomNumber: 1, phase: 'combat', weapon: { weaponId, stage: 1 },
    characterConfig, revivesRemaining: 2,
    pendingMaterials: emptyMaterials(), experienceEvents: [], claimedRooms: [], rewardedRooms: [],
    spawnedDropSlots: [], claimedDropSlots: [], pendingMaterialEntries: [], epicMaterialClaims: 0, reward: null,
    resources: copy(startingResources), roomEntryResources: copy(startingResources),
    encounterWasHit: false, pendingRecipes: [],
  };
  return { ok: true, save: next };
}

function dropIsInRoom(run, source) {
  return source.roomNumber === run.roomNumber && (source.roomNumber < 4
    ? ['combat', 'reward', 'exit'].includes(run.phase) : run.phase === 'boss-loot');
}

// Combat reports a real death; rendering a drop or previewing it grants nothing.
export function recordDropSpawn(save, slotId) {
  const run = save.expedition;
  const source = Object.hasOwn(DROP_SLOTS, slotId) && DROP_SLOTS[slotId];
  if (!run) return fail('no_active_expedition');
  if (!source) return fail('unknown_drop_slot');
  if (!dropIsInRoom(run, source)) return fail('drop_not_in_current_room');
  if (source.roomNumber < 4 && run.phase !== 'combat') return fail('not_in_combat');
  if (run.spawnedDropSlots.includes(slotId)) return fail('drop_slot_already_spawned');
  const next = copy(save);
  next.expedition.spawnedDropSlots.push(slotId);
  return { ok: true, save: next };
}

export function recordDropPickup(save, slotId) {
  const run = save.expedition;
  const source = Object.hasOwn(DROP_SLOTS, slotId) && DROP_SLOTS[slotId];
  if (!run) return fail('no_active_expedition');
  if (!source) return fail('unknown_drop_slot');
  if (run.claimedDropSlots.includes(slotId)) return fail('drop_slot_already_claimed');
  if (!dropIsInRoom(run, source)) return fail('drop_not_in_current_room');
  if (!run.spawnedDropSlots.includes(slotId)) return fail('drop_not_spawned');
  const next = copy(save);
  next.expedition.claimedDropSlots.push(slotId);
  for (const id of MATERIAL_IDS) {
    next.expedition.pendingMaterials[id] += source.materials[id];
    if (source.materials[id] > 0 && !next.profile.discoveredMaterials.includes(id)) next.profile.discoveredMaterials.push(id);
  }
  next.expedition.pendingMaterialEntries.push({ slotId, segment: run.segment, materials: copy(source.materials) });
  return { ok: true, save: next };
}

export function recordEncounterHit(save) {
  if (!['combat', 'boss'].includes(save.expedition?.phase)) return fail('not_in_combat');
  const next = copy(save);
  next.expedition.encounterWasHit = true;
  return { ok: true, save: next };
}

function addExperience(run, eventId, baseXp, noHit) {
  if (run.experienceEvents.some(event => event.eventId === eventId)) return;
  run.experienceEvents.push({ eventId, amount: baseXp + (noHit ? Math.floor(baseXp * 0.1) : 0) });
}

export function recordRoomClear(save, resources) {
  const run = save.expedition;
  if (!run) return fail('no_active_expedition');
  if (run.claimedRooms.includes(run.roomNumber)) return fail('room_already_cleared');
  if (run.phase !== 'combat') return fail('not_in_combat');
  if (resources !== undefined && !isResourceSnapshot(resources)) return fail('invalid_resources');
  const next = copy(save);
  const target = next.expedition;
  if (resources !== undefined) target.resources = copy(resources);
  target.claimedRooms.push(target.roomNumber);
  addExperience(target, target.runId + ':r' + target.roomNumber, 100, !target.encounterWasHit);
  target.phase = 'reward';
  target.reward = { kind: 'choice', offers: [] };
  return { ok: true, save: next };
}

function rollStage(random, weights) {
  const roll = random();
  if (!Number.isFinite(roll) || roll < 0 || roll >= 1) throw new Error('invalid_random');
  let ceiling = 0;
  for (let index = 0; index < weights.length; index++) {
    ceiling += weights[index];
    if (roll * 100 < ceiling) return index + 1;
  }
}

export function prepareRewardOffers(save, random = Math.random) {
  const run = save.expedition;
  if (run?.phase !== 'reward' || !run.reward) return fail('reward_unavailable');
  if (run.reward.kind === 'draw') return { ok: true, save: copy(save), offers: copy(run.reward.offers) };
  let offers;
  try {
    offers = ['blade', 'bow'].map(weaponId => ({ weaponId, stage: rollStage(random, ROOM_QUALITY_WEIGHTS[run.roomNumber - 1]) }));
  } catch { return fail('invalid_random'); }
  const next = copy(save);
  next.expedition.reward = { kind: 'draw', offers };
  return { ok: true, save: next, offers: copy(offers) };
}

export function resolveRoomReward(save, { kind, candidateIndex } = {}) {
  const run = save.expedition;
  if (!run) return fail('no_active_expedition');
  if (run.rewardedRooms.includes(run.roomNumber)) return fail('reward_already_used');
  if (run.phase !== 'reward' || !run.reward) return fail('reward_unavailable');
  if (run.reward.kind === 'draw' && !['draw', 'keep'].includes(kind)) return fail('draw_already_committed');
  if (kind === 'draw' && (!Number.isInteger(candidateIndex) || !run.reward.offers[candidateIndex])) return fail('invalid_candidate');
  if (kind === 'keep' && run.reward.kind !== 'draw') return fail('draw_not_prepared');
  if (!['draw', 'keep', 'upgrade'].includes(kind)) return fail('unknown_reward_choice');
  let next = copy(save);
  if (kind === 'draw') {
    next.expedition.weapon = copy(run.reward.offers[candidateIndex]);
    const weaponId = next.expedition.weapon.weaponId;
    if (!next.profile.discoveredWeapons.includes(weaponId)) next.profile.discoveredWeapons.push(weaponId);
  } else if (kind === 'upgrade') {
    if (run.weapon.stage < 4) next.expedition.weapon.stage += 1;
    else if (run.epicMaterialClaims < 3) {
      next.expedition.pendingMaterials.ironScrap += 1;
      next.expedition.pendingMaterialEntries.push({ slotId: 'epic-upgrade-r' + run.roomNumber, segment: run.segment, materials: { ironScrap: 1, forestCrystal: 0, brokenTabletCore: 0 } });
      if (!next.profile.discoveredMaterials.includes('ironScrap')) next.profile.discoveredMaterials.push('ironScrap');
      next.expedition.epicMaterialClaims += 1;
    }
  }
  next.expedition.rewardedRooms.push(run.roomNumber);
  next.expedition.reward = null;
  next.expedition.phase = 'exit';
  return { ok: true, save: next };
}

export function advanceRoom(save, resources) {
  const run = save.expedition;
  if (run?.phase !== 'exit') return fail('exit_locked');
  if (resources !== undefined && !isResourceSnapshot(resources)) return fail('invalid_resources');
  if (run.spawnedDropSlots.some(id => DROP_SLOTS[id]?.roomNumber === run.roomNumber && !run.claimedDropSlots.includes(id))) {
    return fail('unclaimed_room_drops');
  }
  const next = copy(save);
  const target = next.expedition;
  if (resources !== undefined) target.resources = copy(resources);
  if (run.roomNumber === 3) target.phase = 'checkpoint';
  else {
    target.roomNumber += 1;
    target.phase = 'combat';
    target.encounterWasHit = false;
    target.roomEntryResources = copy(target.resources);
  }
  return { ok: true, save: next };
}

export function chooseCheckpoint(save, action, resources) {
  if (save.expedition?.phase !== 'checkpoint') return fail('not_at_checkpoint');
  if (resources !== undefined && !isResourceSnapshot(resources)) return fail('invalid_resources');
  if (action === 'withdraw') return settleExpedition(save, 'withdraw');
  if (action !== 'continue') return fail('unknown_checkpoint_choice');
  const next = copy(save);
  if (resources !== undefined) next.expedition.resources = copy(resources);
  Object.assign(next.expedition, { phase: 'boss', roomNumber: 4, encounterWasHit: false, roomEntryResources: copy(next.expedition.resources) });
  return { ok: true, save: next };
}

export function defeatBoss(save, resources) {
  if (save.expedition?.phase !== 'boss') return fail('not_in_boss_fight');
  if (resources !== undefined && !isResourceSnapshot(resources)) return fail('invalid_resources');
  const next = copy(save);
  const run = next.expedition;
  if (resources !== undefined) run.resources = copy(resources);
  addExperience(run, run.runId + ':boss', 150, !run.encounterWasHit);
  addExperience(run, run.runId + ':completion', 100, false);
  run.pendingRecipes = ['echo-buckle'];
  if (!run.spawnedDropSlots.includes('boss/guardian/core')) run.spawnedDropSlots.push('boss/guardian/core');
  run.phase = 'boss-loot';
  return { ok: true, save: next };
}

export function finishVictory(save) {
  const run = save.expedition;
  if (run?.phase !== 'boss-loot') return fail('boss_not_defeated');
  if (!run.claimedDropSlots.includes('boss/guardian/core')) return fail('boss_core_unclaimed');
  return settleExpedition(save, 'victory');
}

// All three rooms and the boss are one risk segment in this slice.
export function calculateMaterialSettlement(entries, { outcome, difficulty, failedSegment }) {
  const totals = emptyMaterials();
  for (const entry of entries) {
    if (outcome === 'failure' && (difficulty === 'hard' || entry.segment >= failedSegment)) continue;
    for (const id of MATERIAL_IDS) totals[id] += entry.materials[id];
  }
  const lostPercent = outcome === 'failure' ? Math.max(5, 50 - 5 * failedSegment) : 0;
  return Object.fromEntries(MATERIAL_IDS.map(id => [id, Math.floor(totals[id] * (100 - lostPercent) / 100)]));
}

function settleExpedition(save, outcome) {
  const run = save.expedition;
  if (!run) return fail('no_active_expedition');
  const experience = run.experienceEvents.reduce((sum, event) => sum + event.amount, 0);
  const next = applyExperience(save, run.characterId, experience);
  const materials = calculateMaterialSettlement(run.pendingMaterialEntries, { outcome, difficulty: run.difficulty, failedSegment: run.segment });
  for (const id of MATERIAL_IDS) next.profile.materials[id] += materials[id];
  if (outcome !== 'failure') for (const id of run.pendingRecipes) {
    if (!next.profile.knownRecipes.includes(id)) next.profile.knownRecipes.push(id);
  }
  if (outcome === 'victory') {
    if (run.difficulty === 'normal' && !next.profile.completedNormalDungeons.includes(run.dungeonId)) next.profile.completedNormalDungeons.push(run.dungeonId);
    if (!next.profile.completedMainQuests.includes('outer-edge-survey')) next.profile.completedMainQuests.push('outer-edge-survey');
  }
  next.settlementIds.push(run.runId);
  next.expedition = null;
  return { ok: true, save: next, settlement: { settlementId: run.runId, outcome, experience, materials } };
}

export function abandonExpedition(save, runId) {
  if (runId && save.expedition?.runId !== runId && save.settlementIds.includes(runId)) return { ok: true, duplicate: true, save: copy(save) };
  if (runId && save.expedition && save.expedition.runId !== runId) return fail('run_id_mismatch');
  if (!save.expedition && save.settlementIds.includes(runId)) return { ok: true, duplicate: true, save: copy(save) };
  if (save.expedition?.phase === 'boss-loot') return fail('victory_pending');
  return settleExpedition(save, 'failure');
}

export function die(save) {
  if (!['combat', 'boss'].includes(save.expedition?.phase)) return fail('not_in_combat');
  const next = copy(save);
  const run = next.expedition;
  run.encounterWasHit = true;
  if (run.difficulty === 'hard') {
    run.pendingMaterials = emptyMaterials();
    run.pendingMaterialEntries = [];
  }
  if (run.revivesRemaining === 0) return { ...settleExpedition(next, 'failure'), retry: false };
  run.revivesRemaining -= 1;
  run.resources = copy(run.roomEntryResources);
  return { ok: true, save: next, retry: true };
}

export function recoverExpedition(save) {
  if (!save.expedition) return fail('no_active_expedition');
  const next = copy(save);
  if (['combat', 'boss'].includes(next.expedition.phase)) next.expedition.resources = copy(next.expedition.roomEntryResources);
  return { ok: true, save: next };
}

// Reject malformed runtime snapshots instead of repairing them into rewardable state.
export function isValidExpedition(run, profile, settlementIds) {
  const isSet = values => Array.isArray(values) && new Set(values).size === values.length;
  const isSlots = values => isSet(values) && values.every(id => Object.hasOwn(DROP_SLOTS, id));
  const isRoomSet = values => isSet(values) && values.every(id => Number.isInteger(id) && id >= 1 && id <= 3);
  const isWeapon = value => value && ['blade', 'bow'].includes(value.weaponId) && Number.isInteger(value.stage) && value.stage >= 1 && value.stage <= 4;
  if (!run || typeof run !== 'object' || typeof run.runId !== 'string' || !run.runId.trim() || settlementIds.includes(run.runId)
    || !['normal', 'hard'].includes(run.difficulty) || !Object.hasOwn(profile.characters, run.characterId)
    || run.dungeonId !== 'forest-court-outer-edge' || run.segment !== 1
    || !Number.isInteger(run.roomNumber) || run.roomNumber < 1 || run.roomNumber > 4
    || !['combat', 'reward', 'exit', 'checkpoint', 'boss', 'boss-loot'].includes(run.phase)
    || !isWeapon(run.weapon) || !Number.isInteger(run.revivesRemaining) || run.revivesRemaining < 0 || run.revivesRemaining > 2
    || !isResourceSnapshot(run.resources) || !isResourceSnapshot(run.roomEntryResources)
    || typeof run.encounterWasHit !== 'boolean' || JSON.stringify(run.characterConfig) !== JSON.stringify(profile.characters[run.characterId])
    || !isRoomSet(run.claimedRooms) || !isRoomSet(run.rewardedRooms)
    || !isSlots(run.spawnedDropSlots) || !isSlots(run.claimedDropSlots)
    || !run.claimedDropSlots.every(id => run.spawnedDropSlots.includes(id))
    || !Array.isArray(run.pendingMaterialEntries) || !Array.isArray(run.experienceEvents)
    || !isSet(run.pendingRecipes) || !run.pendingRecipes.every(id => id === 'echo-buckle')
    || !Number.isInteger(run.epicMaterialClaims) || run.epicMaterialClaims < 0 || run.epicMaterialClaims > 3) return false;
  if (['boss', 'boss-loot'].includes(run.phase) !== (run.roomNumber === 4)) return false;
  if (run.phase === 'checkpoint' && run.roomNumber !== 3) return false;
  const cleared = run.phase === 'combat' ? run.roomNumber - 1 : Math.min(run.roomNumber, 3);
  const rewarded = run.phase === 'reward' ? cleared - 1 : cleared;
  if (run.claimedRooms.length !== cleared || !run.claimedRooms.every((id, index) => id === index + 1)
    || run.rewardedRooms.length !== rewarded || !run.rewardedRooms.every((id, index) => id === index + 1)) return false;
  if (run.phase === 'reward') {
    if (!run.reward || !['choice', 'draw'].includes(run.reward.kind) || !Array.isArray(run.reward.offers)) return false;
    if (run.reward.kind === 'choice' && run.reward.offers.length !== 0) return false;
    if (run.reward.kind === 'draw' && (run.reward.offers.length !== 2 || !run.reward.offers.every(isWeapon)
      || new Set(run.reward.offers.map(item => item.weaponId)).size !== 2)) return false;
  } else if (run.reward !== null) return false;
  if (!run.spawnedDropSlots.every(id => DROP_SLOTS[id].roomNumber <= run.roomNumber)) return false;
  if (run.phase === 'boss' && run.spawnedDropSlots.includes('boss/guardian/core')) return false;
  if (run.phase === 'boss-loot' && !run.spawnedDropSlots.includes('boss/guardian/core')) return false;
  const totals = emptyMaterials();
  const entryIds = new Set();
  for (const entry of run.pendingMaterialEntries) {
    if (!entry || entry.segment !== 1 || entryIds.has(entry.slotId)) return false;
    entryIds.add(entry.slotId);
    const source = Object.hasOwn(DROP_SLOTS, entry.slotId) ? DROP_SLOTS[entry.slotId].materials : null;
    if (source && !run.claimedDropSlots.includes(entry.slotId)) return false;
    if (!source && !/^epic-upgrade-r[1-3]$/.test(entry.slotId)) return false;
    if (!source && !run.rewardedRooms.includes(Number(entry.slotId.at(-1)))) return false;
    for (const id of MATERIAL_IDS) {
      const expected = source ? source[id] : (id === 'ironScrap' ? 1 : 0);
      if (entry.materials?.[id] !== expected) return false;
      totals[id] += expected;
    }
  }
  if (!MATERIAL_IDS.every(id => run.pendingMaterials?.[id] === totals[id])) return false;
  if (run.difficulty === 'normal' && !run.claimedDropSlots.every(id => entryIds.has(id))) return false;
  const expectedEvents = run.claimedRooms.map(room => [run.runId + ':r' + room, [100, 110]]);
  if (run.phase === 'boss-loot') expectedEvents.push([run.runId + ':boss', [150, 165]], [run.runId + ':completion', [100]]);
  if (run.experienceEvents.length !== expectedEvents.length || !run.experienceEvents.every((event, index) =>
    event?.eventId === expectedEvents[index][0] && expectedEvents[index][1].includes(event.amount))) return false;
  if ((run.phase === 'boss-loot') !== (run.pendingRecipes.length === 1)) return false;
  return true;
}
