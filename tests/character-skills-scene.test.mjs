import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSave } from '../src/domain/progression.js';
import { advanceRoom, chooseCheckpoint, recordRoomClear, resolveRoomReward, startExpedition } from '../src/domain/expedition.js';
import { createPlayerCombatState, createEnemyCombatState } from '../src/domain/combat-resolution.js';
import { createEnemyEncounter, getEnemyDefinition } from '../src/domain/enemy-encounter.js';
import { createGuardianEncounter } from '../src/domain/guardian-encounter.js';
import { getWandererPassiveEffects, WANDERER_ACTIVES } from '../src/domain/character-skills.js';
import { PlayerActions } from '../src/domain/player-actions.js';
import { PlayerMovement } from '../src/domain/player-movement.js';
import { WEAPONS } from '../src/content/weapons/index.js';

// Only display/Arcade adapters are replaced here. The scene and domain rules
// are real; browser acceptance separately verifies live engine collisions.
globalThis.Phaser = { Scene: class {}, TintModes: { FILL: 1 } };
const { ExpeditionScene } = await import('../src/scenes/expedition-scene.js');

function display() {
  const value = {};
  for (const key of ['setVisible', 'setText', 'clearTint', 'setTint', 'setTintMode', 'clear',
    'lineStyle', 'beginPath', 'moveTo', 'lineTo', 'strokePath', 'destroy']) value[key] = () => value;
  return value;
}

function actor(x = 100, y = 420) {
  const value = { ...display(), x, y };
  const body = { velocity: { x: 0, y: 0 }, center: { x, y }, width: 22,
    left: x - 11, right: x + 11, top: y - 25, bottom: y + 25,
    blocked: { down: true }, touching: { down: false } };
  body.reset = (nextX, nextY) => {
    Object.assign(value, { x: nextX, y: nextY });
    Object.assign(body, { left: nextX - 11, right: nextX + 11, top: nextY - 25, bottom: nextY + 25 });
    Object.assign(body.center, { x: nextX, y: nextY });
  };
  body.setVelocityX = vx => { body.velocity.x = vx; };
  body.setVelocityY = vy => { body.velocity.y = vy; };
  body.setVelocity = (vx, vy) => { body.velocity.x = vx; body.velocity.y = vy; };
  body.setMaxVelocity = body.setDragX = () => body;
  value.body = body;
  value.setPosition = body.reset;
  value.setFlipX = () => value;
  return value;
}

function enemy(id = 'pursuer-a', type = 'pursuer', x = 120, y = 420) {
  return { state: createEnemyEncounter(id, type, { x, y }), typeId: type,
    definition: getEnemyDefinition(type), combat: createEnemyCombatState({ health: 2 }), minX: 24, maxX: 900 };
}

const windWaveRangeCases = [
  ['right-inside', 127, 0, true], ['right-boundary', 128, 0, true], ['right-outside', 129, 0, false],
  ['up-inside', 0, -127, true], ['up-boundary', 0, -128, true], ['up-outside', 0, -129, false],
  ['diagonal-inside', -76.2, 101.6, true], ['diagonal-boundary', -76.8, 102.4, true],
  ['diagonal-outside', -77.4, 103.2, false], ['square-corner-outside', 100, 100, false],
];

function setup(activeId = 'concentration', { passiveId = 'flowing-mind', focus = 100, talents = [], phase = 'combat' } = {}) {
  const characterConfig = { talents, skillLoadout: { passiveId, activeId } };
  const resources = { guard: 2, focus, cooldowns: {} };
  const run = { phase, roomNumber: 1, resources, characterConfig };
  globalThis.window = { __nekaApp: {
    currentScene: 'Expedition', session: { snapshot: () => ({ expedition: run }) },
    updateCharacterSkillHud() {}, setStorageBlocked() {},
    commitCharacterSkillCast: () => ({ ok: true }),
  } };
  const scene = new ExpeditionScene();
  Object.assign(scene, { characterConfig, skillLoadout: characterConfig.skillLoadout,
    passiveSkillEffects: getWandererPassiveEffects(characterConfig), moveSpeedMultiplier: 1,
    roomNumber: 1, focus, focusRewardAttackIds: new Set(), evasionFocusAttackIds: new Set(),
    characterSkillReadyAt: 0, lastSkillCast: null, lastSkillFailureReason: null,
    activeSkillEffect: null, characterSkillFeedback: null, enemySlowUntilTick: 0,
    enemyTimeAccumulator: 0, bossSlowUntilTick: 0, windStep: null, windWavePushes: new Map(),
    metrics: { simulationTicks: 0, jumps: 0 }, pendingEdges: new Set(), weapon: WEAPONS.blade,
    actions: new PlayerActions(WEAPONS.blade), movement: new PlayerMovement(),
    player: actor(), playerCombat: createPlayerCombatState({ guard: 2, maxGuard: 3 }),
    playerFeedback: display(), downedOverlay: display(), downedText: display(),
    enemies: [], projectiles: [], enemyProjectiles: [], guardianProjectiles: [], guardian: null,
    attackSlots: { melee: null, ranged: null }, defeatedEnemyIds: new Set(),
    combatEvents: [], contactEffects: [], combatFeedbackUntil: 0, parryOpeningTick: null, reviveCount: 0,
    solid: { getTileAtWorldXY: () => null }, storageBlocked: false,
  });
  scene.showCombatFeedback = () => {};
  scene.drawEnemy = scene.updateDropPickups = scene.playGuardianCue = () => {};
  scene.stepPhysics = () => {
    for (const value of [scene.player, scene.guardianBody].filter(Boolean)) {
      value.body.reset(value.x + value.body.velocity.x / 60, value.y);
    }
  };
  return { scene, run, app: window.__nekaApp };
}

function probeCreatedScene({ passiveId = 'drifting', talents = ['swift-step'] } = {}) {
  const run = { phase: 'combat', roomNumber: 1, resources: { guard: 2, focus: 100, cooldowns: {} },
    characterConfig: { talents, skillLoadout: { passiveId, activeId: 'wind-step' } } };
  globalThis.window = { __nekaApp: {
    currentScene: 'Expedition', session: { snapshot: () => ({ expedition: run }) },
  } };
  const scene = new ExpeditionScene();
  // Stop at the first display adapter, after the real gameplay initialization.
  const stop = {};
  scene.add = { image: () => { throw stop; } };
  assert.throws(() => scene.create(), error => error === stop);
  return scene;
}

function parry(scene, id = 'pursuer-a:1') {
  scene.actions.start('parry', 1);
  scene.lastAction = { ...scene.actions.snapshot(), parryActive: true, direction: 1 };
  scene.resolveIncomingAttacks([{ id, enemyId: 'pursuer-a', damage: 1, parryable: true, direction: -1 }]);
}

test('live skill effects are adopted only after the cast transaction succeeds', () => {
  const { scene, app } = setup();
  const proposed = [];
  app.commitCharacterSkillCast = resources => { proposed.push(resources); return { ok: false, reason: 'write_failed' }; };
  assert.equal(scene.castCharacterSkill('idle', 0), false);
  assert.equal(proposed[0].focus, 50);
  assert.equal(proposed[0].cooldowns.characterSkill, 180);
  assert.equal(scene.focus, 100);
  assert.equal(scene.resourceSnapshot().cooldowns.characterSkill, 0);
  assert.equal(scene.activeSkillEffect, null);
  assert.equal(scene.lastSkillCast, null);
  assert.equal(scene.lastSkillFailureReason, 'write_failed');
  app.commitCharacterSkillCast = () => ({ ok: true });
  assert.equal(scene.castCharacterSkill('idle', 0), true);
  assert.equal(scene.focus, 50);
  assert.equal(scene.resourceSnapshot().cooldowns.characterSkill, 180);
  assert.equal(scene.activeSkillEffect.skillId, 'concentration');
  assert.equal(scene.characterSkillFeedback, null);
});

test('insufficient focus, busy actions and cooldowns never attempt a save or apply an effect', () => {
  const { scene, app } = setup('wind-step', { focus: 0 });
  let saves = 0;
  app.commitCharacterSkillCast = () => { saves += 1; return { ok: true }; };
  assert.equal(scene.castCharacterSkill('idle', 1), false);
  assert.equal(scene.lastSkillFailureReason, 'insufficient_focus');
  scene.focus = 100;
  assert.equal(scene.castCharacterSkill('heavy', 1), false);
  assert.equal(scene.lastSkillFailureReason, 'action_busy');
  scene.characterSkillReadyAt = 10;
  assert.equal(scene.castCharacterSkill('idle', 1), false);
  assert.equal(scene.lastSkillFailureReason, 'skill_on_cooldown');
  assert.equal(scene.focus, 100);
  assert.equal(scene.windStep, null);
  assert.equal(saves, 0);
});

test('actual parry and dodge outcomes reward the chosen passive, cap and deduplicate focus', () => {
  for (const [passiveId, expected] of [['flowing-mind', 20], ['drifting', 15]]) {
    const { scene } = setup('wind-step', { passiveId, focus: 0, talents: ['evasive-focus'] });
    scene.enemies = [enemy()];
    parry(scene);
    assert.equal(scene.focus, expected);
    parry(scene);
    assert.equal(scene.focus, expected);
    scene.lastAction = { invulnerable: true, direction: 1 };
    const attack = { id: 'arrow:1', damage: 1, parryable: false };
    scene.resolveIncomingAttacks([attack]);
    assert.equal(scene.focus, expected + 20);
    scene.resolveIncomingAttacks([attack]);
    assert.equal(scene.focus, expected + 20);
    scene.focus = 95;
    scene.resolveIncomingAttacks([{ ...attack, id: 'arrow:2' }]);
    assert.equal(scene.focus, 100);
  }
});

test('revival rolls back resources and starts fresh focus deduplication with no temporary effects', () => {
  const { scene, run } = setup('wind-wave', { focus: 10, talents: ['evasive-focus'] });
  scene.enemies = [enemy()];
  parry(scene);
  assert.equal(scene.focus, 30);
  scene.evasionFocusAttackIds.add('1:arrow:1');
  Object.assign(scene, { reviveAllowed: true, enemySlowUntilTick: 90,
    activeSkillEffect: { skillId: 'concentration', untilTick: 90 }, windStep: { remainingDistance: 50 } });
  scene.windWavePushes.set('pursuer-a', { remainingDistance: 40, remainingTicks: 10 });
  run.resources.cooldowns.characterSkill = 12;
  scene.metrics.simulationTicks = 50;
  scene.createEncounterEnemies = () => [enemy()];
  scene.retryEncounter();
  assert.equal(scene.focus, 10);
  assert.equal(scene.resourceSnapshot().cooldowns.characterSkill, 12);
  assert.equal(scene.focusRewardAttackIds.size, 0);
  assert.equal(scene.evasionFocusAttackIds.size, 0);
  assert.equal(scene.windStep, null);
  assert.equal(scene.windWavePushes.size, 0);
  assert.equal(scene.activeSkillEffect, null);
  parry(scene);
  assert.equal(scene.focus, 30, 'a successful parry in a new attempt has the same reward as after reload');
  parry(scene);
  assert.equal(scene.focus, 30, 'repeated active frames within this attempt cannot repeat the reward');
});

test('concentration slows real boss AI and hostile projectiles while player and reflected projectiles run normally', () => {
  const { scene, run } = setup('concentration', { phase: 'boss' });
  run.roomNumber = scene.roomNumber = 4;
  scene.guardian = createGuardianEncounter('guardian', { x: 800, y: 420 });
  scene.guardianBody = actor(800, 420);
  scene.guardianMoveVelocity = 0;
  const projectile = reflected => ({ id: reflected ? 'friendly' : 'hostile', x: reflected ? 400 : 200,
    y: 300, angle: 0, speed: 60, ticks: 100, reflected, damage: 1, graphics: display() });
  const friendly = projectile(true);
  const hostile = projectile(false);
  scene.guardianProjectiles.push(friendly, hostile);
  scene.applyCharacterSkill('concentration', WANDERER_ACTIVES.concentration, 0);
  for (let tick = 0; tick < 60; tick += 1) scene.tick(0);
  assert.equal(scene.actions.tick, 60);
  assert.equal(scene.guardian.tick, 24);
  assert.equal(friendly.x, 460);
  assert.equal(hostile.x, 224);
  assert.equal(friendly.ticks, 40);
  assert.equal(hostile.ticks, 76);
  assert.equal(scene.characterSkillSnapshot().activeEffect, null);
});

test('wind-step stops at living enemies or walls and never leaves dash velocity after stopping', () => {
  const { scene } = setup('wind-step');
  scene.enemies = [enemy('blocker', 'pursuer', 125)];
  scene.applyCharacterSkill('wind-step', WANDERER_ACTIVES['wind-step'], 1);
  assert.deepEqual(scene.getWindStepMovementDistance(), { distance: 4, blocked: true });
  scene.tick(0);
  assert.equal(scene.player.x, 104);
  assert.equal(scene.windStep, null);
  assert.equal(scene.player.body.velocity.x, 0);
  scene.enemies[0].combat.alive = false;
  scene.applyCharacterSkill('wind-step', WANDERER_ACTIVES['wind-step'], 1);
  assert.ok(scene.getWindStepMovementDistance().distance > 4, 'dead actors do not block the dash');
  scene.solid.getTileAtWorldXY = x => x >= 124 ? { collides: true } : null;
  const blocked = scene.getWindStepMovementDistance();
  assert.equal(blocked.blocked, true);
  assert.ok(blocked.distance <= 9);
});

test('wind-step clips the final tick to 5U and a real hit interrupts it without protection', () => {
  const { scene } = setup('wind-step');
  scene.applyCharacterSkill('wind-step', WANDERER_ACTIVES['wind-step'], 1);
  scene.lastSkillCast = { skillId: 'wind-step', tick: 0, distance: 0 };
  for (let tick = 0; tick < 10; tick += 1) scene.tick(0);
  assert.ok(Math.abs(scene.player.x - 260) < 1e-8);
  assert.ok(Math.abs(scene.lastSkillCast.distance - 5) < 1e-8);
  assert.equal(scene.player.body.velocity.x, 0);
  scene.applyCharacterSkill('wind-step', WANDERER_ACTIVES['wind-step'], 1);
  scene.sessionHitRecorded = true;
  scene.lastAction = scene.actions.snapshot();
  scene.resolveIncomingAttacks([{ id: 'hostile:1', damage: 1, parryable: false }]);
  assert.equal(scene.playerCombat.guard, 1);
  assert.equal(scene.windStep, null);
  assert.equal(scene.actions.snapshot().kind, 'hurt');
});

test('scene initialization adds drifting and swift-step to normal movement, while dodge speed stays fixed', () => {
  for (const [passiveId, talents, multiplier] of [
    ['flowing-mind', [], 1], ['drifting', [], 1.1],
    ['flowing-mind', ['swift-step'], 1.05], ['drifting', ['swift-step'], 1.15],
  ]) {
    for (const direction of [-1, 1]) {
      const initialized = probeCreatedScene({ passiveId, talents });
      assert.ok(Math.abs(initialized.moveSpeedMultiplier - multiplier) < 1e-12);
      const { scene } = setup('wind-step', { passiveId, talents });
      scene.moveSpeedMultiplier = initialized.moveSpeedMultiplier;
      for (let tick = 0; tick < 9; tick += 1) scene.tick(direction);
      assert.ok(Math.abs(scene.player.body.velocity.x - direction * 7 * multiplier * 32) < 1e-8);
      scene.pendingEdges.add('dodge');
      scene.tick(direction);
      assert.equal(scene.lastAction.kind, 'dodge');
      assert.equal(scene.player.body.velocity.x, direction * 14 * 32);
      for (let tick = 1; tick < 18; tick += 1) {
        scene.tick(-direction);
        assert.equal(scene.player.body.velocity.x, direction * 14 * 32);
      }
    }
  }
});

test('wind-step uses the initialized additive target speed times five and clips the final boosted tick to 5U', () => {
  for (const direction of [-1, 1]) {
    const initialized = probeCreatedScene();
    const { scene } = setup('wind-step', { passiveId: 'drifting', talents: ['swift-step'] });
    scene.moveSpeedMultiplier = initialized.moveSpeedMultiplier;
    scene.player = actor(400, 420);
    scene.applyCharacterSkill('wind-step', WANDERER_ACTIVES['wind-step'], direction);
    scene.lastSkillCast = { skillId: 'wind-step', tick: 0, distance: 0 };
    const fullStep = 7 * 1.15 * 5 * 32 / 60;
    for (let tick = 0; tick < 7; tick += 1) {
      const before = scene.player.x;
      assert.ok(Math.abs(scene.getWindStepMovementDistance().distance - fullStep) < 1e-8);
      scene.tick(0);
      assert.ok(Math.abs(scene.player.x - before - direction * fullStep) < 1e-8);
    }
    const finalStep = 5 * 32 - fullStep * 7;
    assert.ok(finalStep > 0 && finalStep < fullStep);
    assert.ok(Math.abs(scene.getWindStepMovementDistance().distance - finalStep) < 1e-8);
    scene.tick(0);
    assert.ok(Math.abs(scene.player.x - 400 - direction * 160) < 1e-8);
    assert.ok(Math.abs(scene.lastSkillCast.distance - 5) < 1e-8);
    assert.equal(scene.windStep, null);
    assert.equal(scene.player.body.velocity.x, 0);
  }
});

test('wind-wave interrupts only melee telegraphs and pushes without damage for at most 2U', () => {
  const { scene } = setup('wind-wave');
  const melee = enemy('pursuer-a', 'pursuer', 140, 420);
  const ranged = enemy('archer', 'crossbowman', 160, 380);
  melee.state.phase = ranged.state.phase = 'telegraph';
  scene.enemies = [melee, ranged];
  scene.attackSlots = { melee: 'pursuer-a', ranged: 'archer' };
  scene.applyCharacterSkill('wind-wave', WANDERER_ACTIVES['wind-wave'], 0);
  assert.equal(melee.state.phase, 'staggered');
  assert.equal(scene.attackSlots.melee, null);
  assert.equal(ranged.state.phase, 'telegraph');
  assert.equal(scene.attackSlots.ranged, 'archer');
  for (let tick = 0; tick < 12; tick += 1) scene.updateWindWavePushes();
  assert.ok(Math.abs(melee.state.x - 204) < 1e-8);
  assert.equal(melee.combat.health, 2);
  assert.equal(ranged.combat.health, 2);
  assert.equal(scene.windWavePushes.size, 0);
  melee.state.x = melee.maxX - 2;
  scene.windWavePushes.set('pursuer-a', { direction: 1, remainingDistance: 64, remainingTicks: 12 });
  for (let tick = 0; tick < 12; tick += 1) scene.updateWindWavePushes();
  assert.equal(melee.state.x, melee.maxX, 'the platform activity edge stops the push');
});

test('wind-wave changes boss movement only, without pushing, damage or time slowdown', () => {
  const { scene } = setup('wind-wave', { phase: 'boss' });
  scene.roomNumber = 4;
  scene.guardian = createGuardianEncounter('guardian', { x: 225, y: 420 });
  scene.guardianBody = actor(225, 420);
  scene.guardianMoveVelocity = 0;
  const before = { ...scene.guardian };
  scene.applyCharacterSkill('wind-wave', WANDERER_ACTIVES['wind-wave'], 0);
  assert.equal(scene.guardian.x, before.x);
  assert.equal(scene.guardian.health, before.health);
  assert.equal(scene.bossSlowUntilTick, 180);
  scene.tick(0);
  assert.equal(scene.guardian.tick, 1);
  assert.equal(scene.guardianBody.body.velocity.x, -96 * 0.7);
  assert.equal(scene.enemySlowUntilTick, 0);
});

test('wind-wave uses the player body center and exact Euclidean radius for ordinary enemies', () => {
  for (const [label, dx, dy, affected] of windWaveRangeCases) {
    const { scene } = setup('wind-wave');
    const center = { x: 512, y: 320 };
    Object.assign(scene.player.body.center, center);
    const target = enemy(label, 'pursuer', center.x + dx, center.y + dy);
    scene.enemies = [target];
    const before = { x: target.state.x, y: target.state.y, health: target.combat.health };
    scene.applyCharacterSkill('wind-wave', WANDERER_ACTIVES['wind-wave'], 0);
    assert.equal(scene.windWavePushes.has(label), affected, label);
    assert.equal(target.state.x, before.x, label);
    for (let tick = 0; tick < 12; tick += 1) scene.updateWindWavePushes();
    const expectedX = before.x + (affected ? (Math.sign(dx) || -1) * 64 : 0);
    assert.ok(Math.abs(target.state.x - expectedX) < 1e-8, label);
    assert.equal(target.state.y, before.y, label);
    assert.equal(target.combat.health, before.health, label);
    assert.equal(scene.windWavePushes.size, 0, label);
  }
});

test('wind-wave uses the same 4U Euclidean boundary for Boss movement slow without pushing or damage', () => {
  for (const [label, dx, dy, affected] of windWaveRangeCases) {
    const { scene } = setup('wind-wave', { phase: 'boss' });
    scene.roomNumber = 4;
    const center = { x: 512, y: 320 };
    scene.player = actor(84, 420);
    Object.assign(scene.player.body.center, center);
    scene.guardian = createGuardianEncounter('guardian', { x: center.x + dx, y: center.y + dy });
    const before = { x: scene.guardian.x, y: scene.guardian.y, health: scene.guardian.health };
    scene.applyCharacterSkill('wind-wave', WANDERER_ACTIVES['wind-wave'], 0);
    assert.equal(scene.bossSlowUntilTick, affected ? 180 : 0, label);
    assert.deepEqual({ x: scene.guardian.x, y: scene.guardian.y, health: scene.guardian.health }, before, label);
    assert.equal(scene.windWavePushes.size, 0, label);
    assert.equal(scene.enemySlowUntilTick, 0, label);
    assert.equal(scene.guardian.tick, 0, label);
  }
});

test('wind-wave excludes dead and disabled ordinary targets and a defeated Boss inside its radius', () => {
  const { scene, run } = setup('wind-wave');
  scene.roomNumber = run.roomNumber = 3;
  scene.r3MixedPressure = false;
  const dead = enemy('dead', 'thornlancer', 120);
  dead.combat.alive = false;
  const disabled = enemy('disabled', 'pursuer', 140);
  const enabled = enemy('enabled', 'thornlancer', 160);
  scene.enemies = [dead, disabled, enabled];
  scene.guardian = createGuardianEncounter('guardian', { x: 180, y: 420 });
  scene.guardian.alive = false;
  const deadBefore = structuredClone(dead);
  const disabledBefore = structuredClone(disabled);
  const bossBefore = structuredClone(scene.guardian);
  scene.applyCharacterSkill('wind-wave', WANDERER_ACTIVES['wind-wave'], 0);
  assert.deepEqual([...scene.windWavePushes.keys()], ['enabled']);
  for (let tick = 0; tick < 12; tick += 1) scene.updateWindWavePushes();
  assert.deepEqual(dead, deadBefore);
  assert.deepEqual(disabled, disabledBefore);
  assert.deepEqual(scene.guardian, bossBefore);
  assert.equal(scene.bossSlowUntilTick, 0);
  assert.equal(enabled.combat.health, 2);
});

test('boss entry adopts the latest checkpoint resources atomically and rejects invalid snapshots', () => {
  let save = startExpedition(createInitialSave(), { runId: 'skill-checkpoint' }).save;
  for (let room = 0; room < 3; room += 1) {
    save = recordRoomClear(save).save;
    save = resolveRoomReward(save, { kind: 'upgrade' }).save;
    save = advanceRoom(save).save;
  }
  const before = JSON.stringify(save);
  const resources = { guard: 1, focus: 80, cooldowns: { characterSkill: 14, dodge: 0 } };
  const next = chooseCheckpoint(save, 'continue', resources);
  assert.equal(next.ok, true);
  assert.deepEqual(next.save.expedition.resources, resources);
  assert.deepEqual(next.save.expedition.roomEntryResources, resources);
  resources.cooldowns.characterSkill = 900;
  assert.equal(next.save.expedition.resources.cooldowns.characterSkill, 14);
  assert.equal(JSON.stringify(save), before);
  for (const bad of [null, false, 0, { guard: 2, focus: 101, cooldowns: {} }]) {
    assert.deepEqual(chooseCheckpoint(save, 'continue', bad), { ok: false, reason: 'invalid_resources' });
    assert.equal(JSON.stringify(save), before);
  }
});
