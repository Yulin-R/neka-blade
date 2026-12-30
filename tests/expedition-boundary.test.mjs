import test from 'node:test';
import assert from 'node:assert/strict';
import { GameSession } from '../src/application/game-session.js';
import { createInitialSave } from '../src/domain/progression.js';
import { advanceRoom, chooseCheckpoint, defeatBoss, recordRoomClear, resolveRoomReward, startExpedition } from '../src/domain/expedition.js';
import { createPlayerCombatState } from '../src/domain/combat-resolution.js';
import { PlayerActions } from '../src/domain/player-actions.js';
import { PlayerMovement } from '../src/domain/player-movement.js';
import { WEAPONS } from '../src/content/weapons/index.js';
import { SAVE_KEY } from '../src/domain/save-store.js';

globalThis.Phaser = { Scene: class {} };
const { ExpeditionScene } = await import('../src/scenes/expedition-scene.js');

function fixture({ phase = 'combat', top = 577, revives = 2, failWrites = false } = {}) {
  let save = startExpedition(createInitialSave(), { runId: 'boundary-test' }).save;
  if (['checkpoint', 'boss', 'boss-loot'].includes(phase)) {
    for (let room = 1; room <= 3; room++) {
      save = recordRoomClear(save).save;
      save = resolveRoomReward(save, { kind: 'upgrade' }).save;
      save = advanceRoom(save).save;
    }
    if (phase !== 'checkpoint') save = chooseCheckpoint(save, 'continue').save;
    if (phase === 'boss-loot') save = defeatBoss(save).save;
  } else if (['reward', 'exit'].includes(phase)) {
    save = recordRoomClear(save).save;
    if (phase === 'exit') save = resolveRoomReward(save, { kind: 'upgrade' }).save;
  }
  save.expedition.revivesRemaining = revives;
  const storage = {
    bytes: JSON.stringify(save), writes: 0,
    getItem(key) { return key === SAVE_KEY ? this.bytes : null; },
    setItem(_key, bytes) {
      this.writes++;
      if (failWrites) throw new Error('quota');
      this.bytes = bytes;
    },
  };
  const session = new GameSession(storage);
  const scene = new ExpeditionScene();
  const body = {
    top, bottom: top + 50, velocity: { x: 0, y: 0 },
    blocked: { down: false }, touching: { down: false },
    setVelocity(x, y) { this.velocity = { x, y }; },
    setVelocityX(x) { this.velocity.x = x; },
    setVelocityY(y) { this.velocity.y = y; },
    setMaxVelocity() {}, setDragX() {},
  };
  const player = {
    x: 300, y: top + 25, body, setFlipX() {},
    setPosition(x, y) { this.x = x; this.y = y; },
  };
  body.reset = (x, y) => {
    player.x = x;
    player.y = y;
    body.top = y - 25;
    body.bottom = y + 25;
    body.velocity = { x: 0, y: 0 };
    body.blocked.down = false;
    body.touching.down = false;
  };
  const world = {
    bounds: {}, checkCollision: {},
    setBounds(x, y, width, height) { this.bounds = { x, y, width, height }; },
    setBoundsCollision(left, right, up, down) { this.checkCollision = { left, right, up, down }; },
    update() {}, postUpdate() {},
  };
  const visible = () => ({ visible: false, setVisible(value) { this.visible = value; return this; },
    setText(value) { this.text = value; return this; } });
  let keyboardResets = 0;
  Object.assign(scene, {
    metrics: { simulationTicks: 0 }, worldTime: 0, pendingEdges: new Set(),
    player, physics: { world },
    input: { keyboard: { resetKeys() { keyboardResets++; } } },
    playerCombat: createPlayerCombatState(), actions: new PlayerActions(WEAPONS.blade),
    movement: new PlayerMovement(), weapon: WEAPONS.blade, weaponId: 'blade',
    characterConfig: save.expedition.characterConfig, moveSpeedMultiplier: 1,
    downedOverlay: visible(), downedText: visible(), combatEvents: [], playerWalkPhase: 0,
    playerFeedback: visible(), combatFeedbackUntil: 0, pickups: 0,
    syncPlayerAnimation() {}, updateDropPickups() { this.pickups++; },
    updateWindWavePushes() {}, advanceEnemyTime: () => false,
    resolveMeleeHit() {}, updateProjectiles() {}, clearCombatProjectiles() {}, drawEnemy() {},
    guardianProjectiles: [],
  });
  globalThis.window = { __nekaApp: {
    session, currentScene: 'Expedition',
    commitCampSettlement: transition => session.commit(transition),
    setStorageBlocked() { scene.storageBlocked = true; },
    navigate(key) { this.currentScene = key; },
  } };
  return { scene, body, world, session, storage, get keyboardResets() { return keyboardResets; } };
}

test('combat, exit-recovery, and checkpoint phases use their intended world bottoms', () => {
  for (const phase of ['combat', 'boss', 'reward', 'exit', 'checkpoint', 'boss-loot']) {
    const { scene, world } = fixture({ phase, top: 430 });
    scene.tick(0);
    const combat = ['combat', 'boss'].includes(phase);
    const checkpoint = phase === 'checkpoint';
    assert.deepEqual(world.bounds, { x: 0, y: 0, width: 1024, height: checkpoint ? 480 : 576 });
    assert.deepEqual(world.checkCollision, { left: true, right: true, up: true, down: !combat });
    assert.equal(scene.playerCombat.dead, false, phase + ' lower lane remains safe');
  }
});

test('clearing combat switches to exit-recovery bounds before the next physics step', () => {
  const { scene, session, world, body } = fixture({ top: 430 });
  scene.tick(0);
  session.commit(recordRoomClear);
  body.top = 500;
  body.bottom = 550;
  world.update = () => {
    assert.equal(world.bounds.height, 576);
    assert.equal(world.checkCollision.down, true);
  };
  scene.tick(0);
  assert.equal(scene.playerCombat.dead, false);
  assert.equal(session.snapshot().expedition.revivesRemaining, 2);
});

test('reward, exit, and boss loot return to the exit only at the map bottom', () => {
  for (const phase of ['reward', 'exit', 'boss-loot']) {
    for (const bottom of [480, 575.9]) {
      const { scene, body, storage } = fixture({ phase, top: bottom - 50 });
      body.bottom = bottom;
      body.blocked.down = true;
      scene.tick(0);
      assert.equal(scene.player.x, 300, phase + ' does not return at y=' + bottom);
      assert.equal(storage.writes, 0);
    }

    const testCase = fixture({ phase, top: 526 });
    const { scene, body, session, storage } = testCase;
    const beforeBytes = storage.bytes;
    const before = session.snapshot().expedition;
    let returnCount = 0;
    const returnToExit = scene.returnPlayerToExit.bind(scene);
    scene.returnPlayerToExit = () => { returnCount += 1; return returnToExit(); };
    body.bottom = 576;
    body.blocked.down = true;
    scene.pendingEdges.add('jump');
    scene.actions.start('heavy', 1);
    scene.tick(0);

    assert.equal(returnCount, 1, phase + ' returns once');
    assert.deepEqual({ x: scene.player.x, y: scene.player.y }, { x: 992, y: 422 });
    assert.deepEqual(body.velocity, { x: 0, y: 0 });
    assert.equal(testCase.keyboardResets, 1);
    assert.equal(scene.pendingEdges.size, 0);
    assert.equal(scene.actions.action, null);
    assert.equal(scene.playerCombat.dead, false);
    assert.equal(session.snapshot().expedition.phase, phase);
    assert.equal(session.snapshot().expedition.revivesRemaining, before.revivesRemaining);
    assert.deepEqual(session.snapshot().expedition.resources, before.resources);
    assert.deepEqual(session.snapshot().expedition.pendingMaterials, before.pendingMaterials);
    assert.equal(storage.writes, 0);
    assert.equal(storage.bytes, beforeBytes);

    scene.tick(0);
    assert.equal(returnCount, 1, phase + ' does not repeat after teleporting');
  }
});

test('checkpoint remains on its 480px floor and does not use exit fall recovery', () => {
  const { scene, body, session, storage } = fixture({ phase: 'checkpoint', top: 455 });
  body.bottom = 480;
  body.blocked.down = true;
  scene.tick(0);
  assert.equal(scene.player.x, 300);
  assert.equal(session.snapshot().expedition.phase, 'checkpoint');
  assert.equal(storage.writes, 0);
});

test('fall death waits for the entire body to pass the map bottom after physics', () => {
  for (const top of [480, 526, 575.99, 576]) {
    const { scene, storage } = fixture({ top });
    scene.tick(0);
    assert.equal(scene.playerCombat.dead, false, 'body top ' + top);
    assert.equal(storage.writes, 0);
  }
  for (const phase of ['combat', 'boss']) {
    const { scene, world, storage, session, body } = fixture({ phase, top: 575 });
    scene.playerCombat.protectedUntil = 999;
    scene.actions.start('dodge', 1);
    world.update = () => { body.top = 576.01; };
    scene.tick(0);
    assert.equal(scene.playerCombat.dead, true);
    assert.equal(scene.playerCombat.guard, 0);
    assert.equal(scene.downedOverlay.visible, true);
    assert.equal(scene.reviveAllowed, true);
    assert.equal(session.snapshot().expedition.revivesRemaining, 1);
    assert.equal(session.snapshot().expedition.encounterWasHit, true);
    assert.deepEqual(session.snapshot().expedition.resources, session.snapshot().expedition.roomEntryResources);
    assert.equal(scene.pickups, 0, 'a fatal fall cannot collect drops or clear the room');
    for (let tick = 0; tick < 20; tick++) scene.tick(0);
    assert.equal(storage.writes, 1, 'remaining below the map commits death exactly once');
    assert.equal(scene.combatEvents.filter(event => event.type === 'player_downed' && event.cause === 'fall').length, 1);
  }
});

test('successful death settlement blocks duplicate callbacks and returns to camp immediately', () => {
  const { scene, session, storage } = fixture({ revives: 0 });
  scene.playerCombat = createPlayerCombatState({ guard: 0 });
  scene.metrics.simulationTicks = 30;
  scene.commitPlayerDeath({ cause: 'fall' });
  assert.equal(scene.deathCommitted, true);
  assert.equal(scene.reviveAllowed, false);
  assert.equal(window.__nekaApp.currentScene, 'Camp');
  assert.equal(session.snapshot().expedition, null);
  assert.deepEqual(session.snapshot().settlementIds, ['boundary-test']);
  scene.commitPlayerDeath({ cause: 'fall' });
  assert.equal(storage.writes, 1, 'a duplicate death event cannot repeat final settlement');
});

test('failed final death settlement stays storage-blocked and does not navigate to camp', () => {
  const { scene, session, storage } = fixture({ revives: 0, failWrites: true });
  const bytes = storage.bytes;
  scene.playerCombat = createPlayerCombatState({ guard: 0 });
  scene.deathCommitted = false;
  scene.metrics.simulationTicks = 30;
  scene.commitPlayerDeath({ cause: 'fall' });
  assert.equal(scene.storageBlocked, true);
  assert.equal(scene.deathCommitted, false);
  assert.equal(window.__nekaApp.currentScene, 'Expedition');
  assert.deepEqual(session.snapshot().expedition.revivesRemaining, 0);
  assert.equal(storage.bytes, bytes);
  assert.equal(storage.writes, 1);
});

test('exhausted fall death returns to camp immediately from the physics tick', () => {
  const { scene, session, storage } = fixture({ revives: 0 });
  scene.tick(0);
  assert.equal(scene.playerCombat.dead, true);
  assert.equal(scene.deathCommitted, true);
  assert.equal(scene.reviveAllowed, false);
  assert.equal(window.__nekaApp.currentScene, 'Camp');
  assert.equal(session.snapshot().expedition, null);
  assert.deepEqual(session.snapshot().settlementIds, ['boundary-test']);
  assert.equal(storage.writes, 1);
  for (let tick = 0; tick < 10; tick++) scene.tick(0);
  assert.deepEqual(session.snapshot().settlementIds, ['boundary-test']);
  assert.equal(storage.writes, 1);
});

test('failed fall death writes freeze play without spending a revive or changing saved bytes', () => {
  const { scene, session, storage } = fixture({ failWrites: true });
  const bytes = storage.bytes;
  scene.tick(0);
  assert.equal(scene.storageBlocked, true);
  assert.equal(session.snapshot().expedition.revivesRemaining, 2);
  assert.equal(storage.bytes, bytes);
  scene.pendingEdges.add('retry');
  scene.tick(0);
  assert.equal(storage.writes, 1);
  assert.equal(scene.pendingEdges.size, 0);
});
