import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSave } from '../src/domain/progression.js';
import { createEnemyCombatState, createPlayerCombatState } from '../src/domain/combat-resolution.js';
import { createEnemyEncounter, getEnemyDefinition } from '../src/domain/enemy-encounter.js';
import { createGuardianEncounter } from '../src/domain/guardian-encounter.js';
import { getWandererPassiveEffects } from '../src/domain/character-skills.js';
import { startExpedition, recordRoomClear, recordDropSpawn, resolveRoomReward, advanceRoom, chooseCheckpoint, defeatBoss } from '../src/domain/expedition.js';
import { GameSession } from '../src/application/game-session.js';
import { SAVE_KEY } from '../src/domain/save-store.js';
import { PlayerActions } from '../src/domain/player-actions.js';
import { WEAPONS } from '../src/content/weapons/index.js';

// Scene/domain logic is real. Display adapters isolate combat and storage contracts;
// browser tests separately exercise real engine input and physics.
globalThis.Phaser = { Scene: class {}, TintModes: { FILL: 1 } };
const { ExpeditionScene } = await import('../src/scenes/expedition-scene.js');

function display() {
  const value = {};
  for (const name of ['destroy', 'setVisible', 'setText', 'setColor', 'setPosition', 'clearTint', 'setTint', 'setTintMode']) value[name] = () => value;
  return value;
}
function target(id = 'pursuer-a', health = 6, type = 'pursuer') {
  return { state: createEnemyEncounter(id, type, { x: 130, y: 420 }), typeId: type,
    definition: getEnemyDefinition(type), combat: createEnemyCombatState({ health, shielded: type === 'shieldbearer' }),
    dropSlotId: 'r1/pursuer-a/iron' };
}
function setup({ level = 0, equipped = true, focus = 30, boss = false, weaponId = 'blade' } = {}) {
  let save = createInitialSave();
  save.profile.trinkets = { 'echo-buckle': level };
  if (equipped) save.profile.characters.wanderer.trinketId = 'echo-buckle';
  if (weaponId === 'bow') { save.profile.discoveredWeapons.push('bow'); save.profile.unlockedStartingWeapons.push('bow'); }
  save = startExpedition(save, { runId: 'trinket-scene', weaponId, resources: { guard: 2, focus, cooldowns: {} } }).save;
  if (boss) {
    for (let room = 0; room < 3; room++) {
      save = recordRoomClear(save).save;
      save = resolveRoomReward(save, { kind: 'upgrade' }).save;
      save = advanceRoom(save).save;
    }
    save = chooseCheckpoint(save, 'continue').save;
  }
  const storage = { contents: JSON.stringify(save), fail: false, writes: 0,
    getItem(key) { return key === SAVE_KEY ? this.contents : null; },
    setItem(_, bytes) { this.writes++; if (this.fail) throw new Error('quota'); this.contents = bytes; } };
  const session = new GameSession(storage);
  const scene = new ExpeditionScene();
  const app = { currentScene: 'Expedition', session,
    recordEnemyDefeat(slotId, clears, resources) {
      return session.commit(current => {
        const spawned = recordDropSpawn(current, slotId);
        return spawned.ok && clears ? recordRoomClear(spawned.save, resources) : spawned;
      });
    },
    recordBossDefeat: resources => session.commit(current => defeatBoss(current, resources)),
  };
  globalThis.window = { __nekaApp: app };
  const body = { center: { x: 100, y: 420 }, bottom: 445, setVelocity() {}, reset() {} };
  const run = save.expedition;
  Object.assign(scene, { characterConfig: run.characterConfig, weapon: WEAPONS[weaponId], weaponId,
    actions: new PlayerActions(WEAPONS[weaponId]), player: { ...display(), x: 100, y: 422, body },
    trinket: equipped ? { id: 'echo-buckle', level } : null, echoBuckleParryTick: null, echoBuckleRewardedAttackIds: new Set(),
    roomNumber: boss ? 4 : 1, focus, focusRewardAttackIds: new Set(), evasionFocusAttackIds: new Set(),
    passiveSkillEffects: getWandererPassiveEffects(run.characterConfig),
    playerCombat: createPlayerCombatState(), metrics: { simulationTicks: 30 },
    enemies: boss ? [] : [target()], guardian: boss ? createGuardianEncounter('guardian', { x: 130, y: 420 }) : null,
    guardianBody: { body }, attackSlots: { melee: null, ranged: null }, defeatedEnemyIds: new Set(),
    combatEvents: [], contactEffects: [], storageBlocked: false, flowPhase: run.phase, projectiles: [], enemyProjectiles: [], guardianProjectiles: [],
    solid: { getTileAtWorldXY: () => null }, pendingEdges: new Set(), windWavePushes: new Map(),
    playerFeedback: display(), downedOverlay: display(), downedText: display(), reviveCount: 0,
  });
  scene.showCombatFeedback = scene.createDropSprite = () => {};
  return { scene, app, storage, session };
}
function parry(scene, id = 'attack:1') {
  const enemyId = scene.guardian ? 'guardian' : scene.enemies[0].state.enemyId;
  scene.actions.start('parry', 1);
  scene.lastAction = { ...scene.actions.snapshot(), parryActive: true, direction: 1 };
  scene.resolveIncomingAttacks([{ id, enemyId, damage: 1, parryable: true, direction: -1 }]);
}
const hit = (scene, enemy, id = 'player-action:1', moveId = 'heavy') => scene.applyEnemyHit(enemy, id, moveId, false, 0, true);

test('successful real parry then heavy damage earns 5 or 8 once, with no return event chain', () => {
  for (const [level, reward] of [[0, 5], [1, 8]]) {
    const { scene } = setup({ level });
    parry(scene);
    assert.equal(scene.focus, 50);
    scene.metrics.simulationTicks = 149;
    assert.equal(hit(scene, scene.enemies[0]), 'hit');
    assert.equal(scene.focus, 50 + reward);
    assert.equal(scene.echoBuckleParryTick, null);
    hit(scene, scene.enemies[0]);
    hit(scene, target('second'), 'player-action:1');
    assert.equal(scene.focus, 50 + reward);
    assert.equal(scene.combatEvents.filter(event => event.type === 'trinket_focus').length, 1);
    assert.equal(scene.combatEvents.filter(event => event.type === 'parry').length, 1);
  }
});

test('missing equipment, expired window and non-base sources never return focus', () => {
  const missing = setup({ equipped: false }).scene;
  parry(missing);
  hit(missing, missing.enemies[0]);
  assert.equal(missing.focus, 50);
  const expired = setup().scene;
  parry(expired);
  expired.metrics.simulationTicks = 150;
  hit(expired, expired.enemies[0]);
  assert.equal(expired.focus, 50);
  const source = setup().scene;
  parry(source);
  source.applyEnemyHit(source.enemies[0], 'skill:1', 'heavy', false);
  assert.equal(source.focus, 50);
  assert.equal(source.echoBuckleParryTick, 30);
});

test('light hits, front shield block and break preserve the window for a heavy body hit', () => {
  const { scene } = setup();
  parry(scene);
  hit(scene, scene.enemies[0], 'light:1', 'light1');
  const shield = target('shield', 6, 'shieldbearer');
  assert.equal(scene.applyEnemyHit(shield, 'shield:light', 'light1', true, 0, true), 'blocked');
  assert.equal(scene.applyEnemyHit(shield, 'shield:heavy', 'heavy', true, 0, true), 'shield_broken');
  assert.equal(scene.focus, 50);
  hit(scene, shield, 'body:heavy');
  assert.equal(scene.focus, 55);
});

test('shield contacts distinguish block from break without body damage or duplicate flashes', () => {
  const { scene } = setup();
  const shield = target('shield', 6, 'shieldbearer');
  shield.state.direction = -1;
  assert.equal(scene.applyEnemyHit(shield, 'shield:light', 'light1', true), 'blocked');
  assert.deepEqual(scene.contactEffects, [
    { kind: 'shield_block', x: 112, y: 410, sourceSide: -1, tick: 30 },
  ]);
  assert.equal(scene.applyEnemyHit(shield, 'shield:light', 'light1', true), 'already_resolved');
  assert.equal(scene.contactEffects.length, 1);
  assert.equal(scene.applyEnemyHit(shield, 'shield:heavy', 'heavy', true), 'shield_broken');
  assert.equal(scene.contactEffects.at(-1).kind, 'shield_break');
  assert.equal(shield.combat.health, 6);
  assert.equal(scene.applyEnemyHit(shield, 'shield:heavy', 'heavy', true), 'already_resolved');
  assert.equal(scene.contactEffects.length, 2);
});

test('player contact follows a real hit, suppressing duplicate, protected and same-tick outcomes', () => {
  const { scene } = setup();
  scene.resolveIncomingAttacks([
    { id: 'arrow:1', enemyId: 'crossbow-a', kind: 'projectile', x: 110, y: 414,
      direction: -1, angle: Math.PI, damage: 1, parryable: false },
    { id: 'arrow:2', enemyId: 'crossbow-a', direction: -1, damage: 1, parryable: false },
  ]);
  assert.equal(scene.playerCombat.guard, 1);
  assert.deepEqual(scene.contactEffects, [
    { kind: 'player_hit', x: 110, y: 414, sourceSide: 1, tick: 30 },
  ]);
  scene.resolveIncomingAttacks([{ id: 'arrow:1', direction: -1, damage: 1 }]);
  scene.metrics.simulationTicks++;
  scene.resolveIncomingAttacks([{ id: 'arrow:3', direction: -1, damage: 1 }]);
  assert.equal(scene.contactEffects.length, 1);
  assert.equal(scene.playerCombat.guard, 1);
});

test('a diagonal projectile uses its flight direction and lightning contacts the player from above', () => {
  const projectile = setup().scene;
  projectile.resolveIncomingAttacks([{ id: 'diagonal:1', kind: 'projectile', enemyId: 'guardian',
    x: 90, y: 418, angle: 0.3, direction: -1, damage: 1, parryable: false }]);
  assert.equal(projectile.playerHitDirection, 1);
  assert.equal(projectile.contactEffects[0].sourceSide, -1);
  const lightning = setup().scene;
  lightning.resolveIncomingAttacks([{ id: 'thunder:1', kind: 'ground', moveId: 'fallingThunder',
    enemyId: 'guardian', direction: -1, damage: 1, parryable: false }]);
  assert.deepEqual(lightning.contactEffects, [
    { kind: 'player_hit', x: 100, y: 401, sourceSide: 0, tick: 30 },
  ]);
});

test('an empty parry and a real dodge have no contact flash; a unique successful parry does', () => {
  const { scene } = setup();
  scene.resolveIncomingAttacks([]);
  assert.deepEqual(scene.contactEffects, []);
  scene.lastAction = { invulnerable: true, direction: 1 };
  scene.resolveIncomingAttacks([{ id: 'dodge:1', direction: -1, damage: 1 }]);
  assert.deepEqual(scene.contactEffects, []);
  parry(scene);
  assert.deepEqual(scene.contactEffects.map(effect => effect.kind), ['parry']);
  parry(scene);
  assert.equal(scene.contactEffects.length, 1);
});

test('contact animation freezes at the simulation tick and clears after its short lifetime', () => {
  const { scene } = setup();
  const calls = [];
  const graphics = {};
  for (const name of ['clear', 'fillStyle', 'fillRect', 'lineStyle', 'beginPath', 'moveTo', 'lineTo', 'strokePath']) {
    graphics[name] = (...args) => { calls.push([name, ...args]); return graphics; };
  }
  scene.contactArt = graphics;
  scene.recordContactEffect('shield_break', 100, 420, 1);
  scene.drawCombatContacts();
  const frozen = [...calls];
  calls.length = 0;
  scene.drawCombatContacts();
  assert.deepEqual(calls, frozen, 'rendering without advancing simulation keeps the same contact frame');
  scene.metrics.simulationTicks += 12;
  scene.drawCombatContacts();
  assert.deepEqual(scene.contactEffects, []);
});

test('new unique parry refreshes the window without stacking or rewarding the same heavy action again', () => {
  const { scene } = setup();
  parry(scene);
  hit(scene, scene.enemies[0]);
  scene.metrics.simulationTicks = 160;
  parry(scene, 'attack:2');
  assert.equal(scene.echoBuckleParryTick, 160);
  hit(scene, target('second'), 'player-action:1');
  assert.equal(scene.focus, 75);
  assert.equal(scene.echoBuckleParryTick, 160);
  hit(scene, target('third'), 'player-action:2');
  assert.equal(scene.focus, 80);
});

test('full focus consumes the window and a later hit cannot reclaim it', () => {
  const { scene } = setup({ focus: 100 });
  parry(scene);
  hit(scene, scene.enemies[0]);
  assert.equal(scene.focus, 100);
  assert.equal(scene.echoBuckleParryTick, null);
  scene.focus = 30;
  hit(scene, target('second'), 'player-action:2');
  assert.equal(scene.focus, 30);
});

test('a duplicate parry cannot reopen a consumed window and capped focus never exceeds 100', () => {
  const { scene } = setup({ focus: 78 });
  parry(scene);
  assert.equal(scene.focus, 98);
  hit(scene, scene.enemies[0]);
  assert.equal(scene.focus, 100);
  assert.equal(scene.combatEvents.find(event => event.type === 'trinket_focus').focusGain, 2);
  parry(scene);
  assert.equal(scene.echoBuckleParryTick, null);
});

test('real Guardian sigil reflection opens the window but reflected damage cannot consume it', () => {
  const { scene } = setup({ boss: true });
  const graphic = display();
  graphic.setDepth = () => graphic;
  scene.add = { graphics: () => graphic };
  scene.guardian.counterableAttacks.push({ id: 'sigil:1', moveId: 'sigilArrow', expiresAt: 10 });
  scene.actions.start('parry', 1);
  scene.lastAction = { ...scene.actions.snapshot(), parryActive: true, direction: 1 };
  scene.resolveIncomingAttacks([{ id: 'sigil:1', enemyId: 'guardian', kind: 'projectile',
    x: 120, y: 420, direction: -1, damage: 1, parryable: true }]);
  assert.equal(scene.echoBuckleParryTick, 30);
  assert.equal(scene.guardianProjectiles.length, 1);
  assert.equal(scene.combatEvents.find(event => event.type === 'guardian_counter').kind, 'reflect');
  assert.deepEqual(scene.contactEffects, [
    { kind: 'reflect', x: 120, y: 420, sourceSide: 1, tick: 30 },
  ], 'a confirmed reflection draws one contact at the actual projectile collision point');
  scene.updateGuardianProjectiles();
  assert.equal(scene.guardian.health, 11);
  assert.equal(scene.focus, 50);
  assert.equal(scene.echoBuckleParryTick, 30);
  scene.applyGuardianHit('player-action:1', 2, 'heavy', true);
  assert.equal(scene.focus, 55);
});

test('last ordinary kill stores returned focus in its atomic clear and failure keeps actors and window unchanged', () => {
  for (const fail of [false, true]) {
    const { scene, storage, session } = setup();
    scene.enemies[0].combat = createEnemyCombatState({ health: 2 });
    parry(scene);
    storage.fail = fail;
    const before = storage.contents;
    const result = hit(scene, scene.enemies[0]);
    if (fail) {
      assert.equal(result, 'save_failed');
      assert.equal(storage.contents, before);
      assert.equal(scene.focus, 50);
      assert.equal(scene.echoBuckleParryTick, 30);
      assert.equal(scene.enemies[0].combat.alive, true);
      assert.equal(scene.enemies[0].defeatedAt, undefined,
        'a failed kill settlement never starts the target defeat presentation');
      assert.equal(scene.combatEvents.filter(event => event.type === 'trinket_focus').length, 0);
    } else {
      assert.equal(result, 'killed');
      assert.equal(scene.enemies[0].defeatedAt, scene.metrics.simulationTicks,
        'the defeat cue starts on the authoritative kill tick');
      assert.equal(scene.enemies[0].hitEffectTick, scene.metrics.simulationTicks,
        'the contact cue starts on the actual hit tick');
      assert.equal(scene.enemies[0].hitSourceSide, -1,
        'a rear hit records its real source side for recoil');
      assert.equal(scene.focus, 55);
      assert.equal(session.snapshot().expedition.resources.focus, 55);
      assert.equal(JSON.parse(storage.contents).expedition.resources.focus, 55);
      assert.equal(scene.echoBuckleParryTick, null);
    }
  }
});

test('Boss heavy hits return focus, reflection damage does not, and killing transaction includes the reward', () => {
  for (const fail of [false, true]) {
    const { scene, session, storage } = setup({ boss: true, level: 1 });
    parry(scene);
    scene.applyGuardianHit('reflection:1', 1);
    assert.equal(scene.focus, 50);
    assert.equal(scene.echoBuckleParryTick, 30);
    scene.guardian.health = 1;
    storage.fail = fail;
    const before = storage.contents;
    scene.applyGuardianHit('player-action:1', 2, 'heavy', true);
    assert.equal(scene.focus, fail ? 50 : 58);
    assert.equal(scene.guardian.alive, fail);
    assert.equal(scene.echoBuckleParryTick, fail ? 30 : null);
    if (fail) assert.equal(storage.contents, before);
    else assert.equal(session.snapshot().expedition.resources.focus, 58);
  }
});

test('bow projectile returns focus at its actual hit tick, not its firing tick', () => {
  for (const [tick, expected] of [[149, 55], [150, 50]]) {
    const { scene } = setup({ weaponId: 'bow' });
    parry(scene);
    scene.lastAction = { id: 1, kind: 'heavy', talentDamageBonus: 0 };
    scene.projectileOrigin = () => ({ x: 100, y: 420 });
    const graphic = display();
    graphic.setDepth = () => graphic;
    scene.add = { graphics: () => graphic };
    scene.spawnProjectile(0);
    assert.equal(scene.focus, 50);
    scene.projectiles[0].x = 125;
    scene.metrics.simulationTicks = tick;
    scene.updateProjectiles();
    assert.equal(scene.focus, expected);
    assert.equal(scene.projectiles.length, 1, 'a heavy arrow continues after its first target for remaining pierce slots');
  }
});

test('heavy arrows hit up to three targets in collision order without repeating hits', () => {
  const { scene } = setup({ weaponId: 'bow' });
  const first = target('first', 6);
  const second = target('second', 6);
  const third = target('third', 6);
  const fourth = target('fourth', 6);
  first.state.x = 130;
  second.state.x = 145;
  third.state.x = 160;
  fourth.state.x = 175;
  scene.enemies = [fourth, third, first, second];
  scene.projectiles.push({ x: 125, y: 420, angle: 0, speed: 1200, ticks: 10, attackId: 'heavy:ordered',
    moveId: 'heavy', remainingTargets: 3, hitTargets: new Set(), graphics: display() });
  scene.applyEnemyHit = (enemy, id) => {
    scene.combatEvents.push({ type: 'enemy_hit', id, enemyId: enemy.state.enemyId });
    enemy.combat.alive = false;
    return 'killed';
  };

  for (let tick = 0; tick < 4; tick += 1) scene.updateProjectiles();

  assert.deepEqual(scene.combatEvents.filter(event => event.type === 'enemy_hit').map(event => event.enemyId),
    ['first', 'second', 'third'], 'the fourth target remains untouched at the three-target cap');
  assert.equal(fourth.combat.alive, true);
  assert.deepEqual(scene.projectiles, []);
});

test('a living target consumes only one heavy-arrow hit slot', () => {
  const { scene } = setup({ weaponId: 'bow' });
  const living = target('living', 6);
  living.state.x = 130;
  scene.enemies = [living];
  scene.projectiles.push({ x: 120, y: 420, angle: 0, speed: 120, ticks: 10, attackId: 'heavy:dedupe',
    moveId: 'heavy', remainingTargets: 3, hitTargets: new Set(), graphics: display() });
  const hits = [];
  scene.applyEnemyHit = enemy => { hits.push(enemy.state.enemyId); return 'hit'; };

  for (let tick = 0; tick < 6; tick += 1) scene.updateProjectiles();

  assert.deepEqual(hits, ['living']);
  assert.equal(scene.projectiles.length, 1, 'the arrow continues after its one hit on the living target');
});

test('solid wall collision blocks targets whose centers are behind the wall', () => {
  const { scene } = setup({ weaponId: 'bow' });
  const behind = target('behind', 6);
  behind.state.x = 137;
  scene.enemies = [behind];
  scene.solid.getTileAtWorldXY = x => x >= 132 ? { collides: true, x: 4, y: 12,
    getLeft: () => 128, getRight: () => 160, getTop: () => 416, getBottom: () => 448 } : null;
  scene.projectiles.push({ x: 120, y: 420, angle: 0, speed: 4000, ticks: 10, attackId: 'heavy:wall',
    moveId: 'heavy', remainingTargets: 3, hitTargets: new Set(), graphics: display() });
  const hits = [];
  scene.applyEnemyHit = enemy => { hits.push(enemy.state.enemyId); return 'hit'; };

  scene.updateProjectiles();

  assert.deepEqual(hits, []);
  assert.deepEqual(scene.projectiles, []);
});

test('solid wall collision blocks a Guardian whose center is behind the wall', () => {
  const { scene } = setup({ weaponId: 'bow' });
  scene.guardian = createGuardianEncounter('guardian', { x: 137, y: 420 });
  scene.enemies = [];
  scene.solid.getTileAtWorldXY = x => x >= 132 ? { collides: true, x: 4, y: 13,
    getLeft: () => 128, getRight: () => 160, getTop: () => 416, getBottom: () => 448 } : null;
  scene.projectiles.push({ x: 120, y: 420, angle: 0, speed: 4000, ticks: 10, attackId: 'heavy:wall-guardian',
    moveId: 'heavy', remainingTargets: 3, hitTargets: new Set(), graphics: display() });
  const hits = [];
  scene.applyGuardianHit = id => { hits.push(id); return 'hit'; };

  scene.updateProjectiles();

  assert.deepEqual(hits, []);
  assert.equal(scene.guardian.health, 12);
  assert.deepEqual(scene.projectiles, []);
});

test('targets in front of a wall are hit before the wall truncates the arrow', () => {
  const { scene } = setup({ weaponId: 'bow' });
  const front = target('front', 6);
  front.state.x = 124;
  scene.enemies = [front];
  scene.solid.getTileAtWorldXY = x => x >= 132 ? { collides: true, x: 4, y: 12,
    getLeft: () => 128, getRight: () => 160, getTop: () => 416, getBottom: () => 448 } : null;
  scene.projectiles.push({ x: 120, y: 420, angle: 0, speed: 1200, ticks: 10, attackId: 'heavy:front-wall',
    moveId: 'heavy', remainingTargets: 3, hitTargets: new Set(), graphics: display() });
  const hits = [];
  scene.applyEnemyHit = enemy => { hits.push(enemy.state.enemyId); return 'hit'; };

  for (let tick = 0; tick < 2; tick += 1) scene.updateProjectiles();

  assert.deepEqual(hits, ['front']);
  assert.deepEqual(scene.projectiles, [], 'the wall truncates the arrow after the front target');
});

test('retry restores entry focus, clears the temporary window and resets attack reward memory', () => {
  const { scene } = setup();
  parry(scene);
  hit(scene, scene.enemies[0]);
  scene.echoBuckleParryTick = 31;
  scene.reviveAllowed = true;
  scene.createEncounterEnemies = () => [target()];
  scene.retryEncounter();
  assert.deepEqual(scene.contactEffects, [], 'a fresh attempt cannot inherit old contact effects');
  assert.equal(scene.focus, 30);
  assert.equal(scene.echoBuckleParryTick, null);
  assert.equal(scene.echoBuckleRewardedAttackIds.size, 0);
  parry(scene);
  hit(scene, scene.enemies[0]);
  assert.equal(scene.focus, 55);
});

test('Scene creation/restoration starts with equipped item but never restores a combat window', () => {
  const { scene } = setup({ level: 1 });
  parry(scene);
  const restored = new ExpeditionScene();
  const stopped = {};
  restored.add = { image: () => { throw stopped; } };
  assert.throws(() => restored.create(), error => error === stopped);
  assert.deepEqual(restored.trinketSnapshot(), { id: 'echo-buckle', level: 1, windowRemainingTicks: 0 });
  assert.equal(restored.echoBuckleRewardedAttackIds.size, 0);
  assert.equal(restored.focus, 30);
});
