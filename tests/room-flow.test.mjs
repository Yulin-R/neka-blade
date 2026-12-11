import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSave } from '../src/domain/progression.js';
import { advanceRoom, recordDropPickup, recordDropSpawn, recordRoomClear, recoverExpedition, resolveRoomReward, startExpedition } from '../src/domain/expedition.js';
import { saveAtomically } from '../src/domain/save-store.js';

const start = () => startExpedition(createInitialSave(), { runId: 'room-flow' }).save;

test('clearing a room saves current resources so a reward refresh keeps them', () => {
  const resources = { guard: 1, focus: 37, cooldowns: { focus: 18 } };
  const initial = start();
  const result = recordRoomClear(initial, resources);

  assert.equal(result.ok, true);
  assert.deepEqual(result.save.expedition.resources, resources);
  assert.deepEqual(recoverExpedition(result.save).save.expedition.resources, resources);
  assert.deepEqual(result.save.expedition.roomEntryResources, initial.expedition.roomEntryResources);
});

test('an unclaimed drop in the current room blocks the exit until picked up', () => {
  let save = recordDropSpawn(start(), 'r1/pursuer-a/iron').save;
  save = recordRoomClear(save).save;
  save = resolveRoomReward(save, { kind: 'upgrade' }).save;
  const before = JSON.stringify(save);

  assert.deepEqual(advanceRoom(save), { ok: false, reason: 'unclaimed_room_drops' });
  assert.equal(JSON.stringify(save), before);

  save = recordDropPickup(save, 'r1/pursuer-a/iron').save;
  assert.equal(advanceRoom(save).save.expedition.roomNumber, 2);
});

test('an unclaimed drop from a past room does not block the current exit', () => {
  let save = recordRoomClear(start()).save;
  save = resolveRoomReward(save, { kind: 'upgrade' }).save;
  save = advanceRoom(save).save;
  save.expedition.spawnedDropSlots.push('r1/pursuer-a/iron');
  save = recordRoomClear(save).save;
  save = resolveRoomReward(save, { kind: 'upgrade' }).save;

  const storage = new Map();
  assert.equal(saveAtomically({ getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) }, save).ok, true);
  assert.equal(advanceRoom(save).save.expedition.roomNumber, 3);
});

test('invalid clear resources reject atomically and omitted resources preserve the current snapshot', () => {
  for (const resources of [
    null, false, 0,
    { guard: 4, focus: 0, cooldowns: {} },
    { guard: 1, focus: -1, cooldowns: {} },
    { guard: 1, focus: 0, cooldowns: [] },
  ]) {
    const save = start();
    const before = JSON.stringify(save);
    assert.deepEqual(recordRoomClear(save, resources), { ok: false, reason: 'invalid_resources' });
    assert.equal(JSON.stringify(save), before);
  }

  const save = start();
  const before = structuredClone(save.expedition.resources);
  assert.deepEqual(recordRoomClear(save).save.expedition.resources, before);
});

test('resources carry through all three rooms and into the third-room checkpoint', () => {
  const resourcesByRoom = [
    { guard: 1, focus: 25, cooldowns: { dash: 8 } },
    { guard: 2, focus: 50, cooldowns: { dash: 4, focus: 12 } },
    { guard: 0, focus: 75, cooldowns: {} },
  ];
  let save = start();

  for (let index = 0; index < resourcesByRoom.length; index++) {
    const resources = resourcesByRoom[index];
    save = recordRoomClear(save, resources).save;
    save = resolveRoomReward(save, { kind: 'upgrade' }).save;
    save = advanceRoom(save).save;
    assert.deepEqual(save.expedition.resources, resources);
    if (index < resourcesByRoom.length - 1) assert.deepEqual(save.expedition.roomEntryResources, resources);
  }

  assert.equal(save.expedition.phase, 'checkpoint');
});

test('exit resource updates reject falsey snapshots instead of silently skipping validation', () => {
  let save = recordRoomClear(start()).save;
  save = resolveRoomReward(save, { kind: 'upgrade' }).save;
  const before = JSON.stringify(save);
  for (const resources of [null, false, 0, '']) {
    assert.deepEqual(advanceRoom(save, resources), { ok: false, reason: 'invalid_resources' });
    assert.equal(JSON.stringify(save), before);
  }
  assert.equal(advanceRoom(save).ok, true);
});
