import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createInitialSave } from '../src/domain/progression.js';
import { SAVE_KEY } from '../src/domain/save-store.js';
import { getEnemyDefinition, createEnemyEncounter } from '../src/domain/enemy-encounter.js';
import { createGuardianEncounter } from '../src/domain/guardian-encounter.js';
import { approachCampNpc, openCampService } from './helpers/camp-service.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidence = path.resolve(root, process.env.NEKA_EVIDENCE_ROOT
  ?? 'evidence/first-slice-maps-actions/2026-12-13/runtime-actions');
const errors = [];
const report = {
  suite: 'Formal game character animation canvas acceptance',
  startedAt: new Date().toISOString(),
  scenarios: [],
  errors,
};

async function startServer() {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  const { port } = probe.address();
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  const url = 'http://127.0.0.1:' + port;
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (output.includes(url)) return { child, url };
    if (child.exitCode !== null) throw new Error('Formal game server exited: ' + output);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  child.kill();
  throw new Error('Formal game server did not start: ' + output);
}

async function stopServer(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  await new Promise(resolve => child.once('exit', resolve));
}

async function nextPaint(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function captureWorldPatch(page, { sceneKey, x, y, width = 96, height = 80 }) {
  await nextPaint(page);
  const clip = await page.evaluate(({ sceneKey, rect }) => {
    const game = window.__nekaApp.game;
    const scene = game.scene.getScene(sceneKey);
    const camera = scene.cameras.main;
    const canvas = game.canvas;
    const bounds = canvas.getBoundingClientRect();
    const topLeft = camera.matrixCombined.transformPoint(rect.x - rect.width / 2, rect.y - rect.height / 2);
    const cssScaleX = bounds.width / canvas.width;
    const cssScaleY = bounds.height / canvas.height;
    return {
      x: bounds.left + topLeft.x * cssScaleX,
      y: bounds.top + topLeft.y * cssScaleY,
      width: rect.width * camera.zoom * cssScaleX,
      height: rect.height * camera.zoom * cssScaleY,
    };
  }, { sceneKey, rect: { x, y, width, height } });
  const image = await page.screenshot({ clip });
  return page.evaluate(async encoded => {
    const response = await fetch('data:image/png;base64,' + encoded);
    const bitmap = await createImageBitmap(await response.blob());
    const copy = document.createElement('canvas');
    copy.width = bitmap.width;
    copy.height = bitmap.height;
    const context = copy.getContext('2d', { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    return Array.from(context.getImageData(0, 0, copy.width, copy.height).data);
  }, image.toString('base64'));
}

function changedPixels(left, right) {
  assert.equal(left.length, right.length, 'the compared canvas crops must have identical dimensions');
  let changed = 0;
  for (let index = 0; index < left.length; index += 4) {
    if (Math.abs(left[index] - right[index])
      + Math.abs(left[index + 1] - right[index + 1])
      + Math.abs(left[index + 2] - right[index + 2]) > 36) changed += 1;
  }
  return changed;
}

async function installActionObserver(page) {
  await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const observation = { target: null, match: null, held: false };
    const tick = scene.tick;
    // Let the real tick run, then hold it through the render and screenshot.
    // Render-frame polling alone can miss the bow's one-tick release.
    scene.tick = function (...args) {
      if (observation.held) return;
      const result = tick.apply(this, args);
      const action = this.lastAction;
      const target = observation.target;
      if (target && action?.kind === target.kind && action.frame === target.frame) {
        observation.match = this.metrics.simulationTicks;
        observation.held = true;
      }
      return result;
    };
    observation.restore = () => {
      scene.tick = tick;
      delete window.__characterAnimationActionObservation;
    };
    window.__characterAnimationActionObservation = observation;
  });
}

async function sampleActionPhase(page, { kind, frame, active = false, fireProjectile = false }, filename, key) {
  await page.evaluate(nextTarget => {
    const observation = window.__characterAnimationActionObservation;
    observation.target = nextTarget;
    observation.match = null;
    observation.held = false;
  }, { kind, frame });
  if (key) await page.keyboard.press(key);
  await page.waitForFunction(() => Number.isInteger(window.__characterAnimationActionObservation?.match));
  const state = await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const snapshot = window.__nekaFormal.snapshot();
    return {
      tick: snapshot.simulationTicks,
      heldTick: window.__characterAnimationActionObservation.match,
      action: snapshot.combat,
      x: scene.player.body.center.x,
      floor: scene.player.body.bottom,
      projectileCount: snapshot.projectiles.length,
      shots: snapshot.combatEvents.filter(event => event.type === 'player_projectile'),
      swingArc: snapshot.attackArcVisible,
    };
  });
  assert.equal(state.tick, state.heldTick, 'the captured action tick must match the observed runtime tick');
  assert.equal(state.action.kind, kind);
  assert.equal(state.action.frame, frame);
  assert.equal(state.action.active, active);
  assert.equal(state.action.fireProjectile, fireProjectile);
  const pixels = await captureWorldPatch(page, {
    sceneKey: 'Expedition', x: state.x, y: state.floor - 42, width: 104, height: 88,
  });
  await page.screenshot({ path: path.join(evidence, filename) });
  return { ...state, pixels };
}

async function restoreActionObserver(page) {
  await page.evaluate(() => window.__characterAnimationActionObservation?.restore());
}

function actionStage({ tick, action }) {
  return { tick, frame: action.frame, active: action.active, actionId: action.id };
}

async function captureKeyboardAttack(page, idle, { weapon, kind, key, frames }) {
  const prefix = 'player-' + weapon + '-' + key;
  const stages = {};
  const renderedPixelChanges = {};
  let previous = idle;
  let previousStage = 'idle';
  for (const [index, [stage, frame]] of Object.entries(frames).entries()) {
    const active = index === 1;
    const sample = await sampleActionPhase(page, { kind, frame, active, fireProjectile: weapon === 'bow' && active },
      prefix + '-' + stage + '.png', index === 0 ? key : undefined);
    if (index > 0) {
      assert.equal(sample.action.id, previous.action.id, 'all sampled stages must come from the same attack');
      assert.equal(sample.tick - previous.tick, sample.action.frame - previous.action.frame,
        'screenshots must show consecutive stages of the same simulation timeline');
    }
    assert.equal(sample.swingArc, weapon === 'blade' && active);
    const changes = changedPixels(previous.pixels, sample.pixels);
    assert.ok(changes > 8, prefix + ' ' + previousStage + ' to ' + stage + ' changes the rendered pose');
    renderedPixelChanges[previousStage + 'To' + stage[0].toUpperCase() + stage.slice(1)] = changes;
    stages[stage] = sample;
    previous = sample;
    previousStage = stage;
  }
  const end = await sampleActionPhase(page, { kind: 'idle', frame: 0 }, prefix + '-ended.png');
  return { stages, renderedPixelChanges, end };
}

async function setNpcMode(page, id, mode) {
  await page.evaluate(({ id, mode }) => {
    const app = window.__nekaApp;
    const scene = app.game.scene.getScene('Camp');
    const npc = scene.getNpc(id);
    scene.animationTick = 17;
    scene.nearbyNpc = mode === 'greet' ? npc : null;
    app.activeCampService = mode === 'service' ? id : null;
    for (const item of scene.npcs) item.motionMode = 'idle';
    scene.updateNpcAnimations();
  }, { id, mode });
}

let server;
let browser;
let context;
let bowContext;
try {
  await mkdir(evidence, { recursive: true });
  const started = await startServer();
  server = started.child;
  browser = await chromium.launch({
    headless: process.env.NEKA_TEST_HEADED !== '1',
    slowMo: Number(process.env.NEKA_TEST_SLOW_MO_MS ?? 0),
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}),
  });
  report.environment = {
    browser: browser.version(), phaser: null, viewport: [1280, 720],
  };
  context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await context.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
    { key: SAVE_KEY, save: createInitialSave() });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text());
  });
  page.on('requestfailed', request => {
    if (!request.url().endsWith('/favicon.ico')) errors.push(request.url());
  });
  const response = await page.goto(started.url);
  assert.equal(response.status(), 200);
  await page.waitForFunction(() => window.__nekaFormal?.ready
    && window.__nekaFormal.snapshot().scene === 'Camp' && window.__nekaFormal.snapshot().error === null);
  report.environment.phaser = await page.evaluate(() => window.Phaser?.VERSION ?? null);

  const camp = await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Camp');
    return { playerX: scene.player.x, floor: scene.player.y };
  });
  await page.screenshot({ path: path.join(evidence, 'camp-idle.png') });
  const playerIdle = await captureWorldPatch(page, {
    sceneKey: 'Camp', x: camp.playerX, y: camp.floor - 36, width: 90, height: 84,
  });
  await page.keyboard.down('ArrowRight');
  try {
    await page.waitForFunction(x => window.__nekaFormal.snapshot().player.x >= x + 18, camp.playerX);
    const moved = await page.evaluate(() => window.__nekaFormal.snapshot().player.x);
    const playerWalk = await captureWorldPatch(page, {
      sceneKey: 'Camp', x: moved, y: camp.floor - 36, width: 90, height: 84,
    });
    const walkPixelChanges = changedPixels(playerIdle, playerWalk);
    report.playerWalkPixelChanges = walkPixelChanges;
    report.scenarios.push('camp player idle to walking changes rendered player pixels');
    await page.screenshot({ path: path.join(evidence, 'camp-walking.png') });
    assert.ok(walkPixelChanges > 20, 'walking must change rendered player pixels');
  } finally {
    await page.keyboard.up('ArrowRight');
  }

  for (const id of ['lanzhi', 'bulo', 'loren', 'miru']) {
    await approachCampNpc(page, id);
    await page.waitForFunction(npcId => {
      const scene = window.__nekaApp.game.scene.getScene('Camp');
      const { left, right } = scene.cameras.main.worldView;
      const { x } = scene.getNpc(npcId);
      return left + 43 <= x && x <= right - 43;
    }, id);
    const x = await page.evaluate(npcId => {
      const scene = window.__nekaApp.game.scene.getScene('Camp');
      scene.scene.pause();
      return scene.getNpc(npcId).x;
    }, id);
    const crops = {};
    try {
      for (const mode of ['idle', 'greet', 'service']) {
        await setNpcMode(page, id, mode);
        crops[mode] = await captureWorldPatch(page, {
          sceneKey: 'Camp', x, y: camp.floor - 36, width: 86, height: 84,
        });
        await page.screenshot({ path: path.join(evidence, 'camp-' + id + '-' + mode + '.png') });
      }
    } finally {
      await page.evaluate(() => {
        window.__nekaApp.activeCampService = null;
        window.__nekaApp.game.scene.getScene('Camp').scene.resume();
      });
      await page.waitForFunction(() => window.__nekaApp.game.scene.isActive('Camp'));
    }
    assert.ok(changedPixels(crops.idle, crops.greet) > 8, id + ' greeting must change its rendered pixels');
    assert.ok(changedPixels(crops.greet, crops.service) > 8, id + ' service action must change its rendered pixels');
    report.scenarios.push(id + ' distinct idle, greeting and service pixels');
  }
  await openCampService(page, 'loren');
  await page.getByRole('button', { name: '出征' }).click();
  await page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition'
    && window.__nekaFormal.snapshot().phase === 'combat' && window.__nekaFormal.snapshot().player.grounded);
  await page.screenshot({ path: path.join(evidence, 'expedition-enemies.png') });

  await page.waitForFunction(() => window.__nekaFormal.snapshot().combat.kind === 'idle'
    && window.__nekaFormal.snapshot().enemy.encounterStarted === false);
  await installActionObserver(page);
  const bladeIdle = await sampleActionPhase(page,
    { kind: 'idle', frame: 0 }, 'player-blade-idle.png');
  report.bladeInputActions = {};
  for (const [key, kind, frames] of [
    ['j', 'light1', { windup: 2, strike: 5, recovery: 11 }],
    ['k', 'heavy', { windup: 12, strike: 18, recovery: 26 }],
  ]) {
    const { stages, renderedPixelChanges, end } = await captureKeyboardAttack(page, bladeIdle,
      { weapon: 'blade', kind, key, frames });
    assert.equal(end.shots.length, 0, 'blade attacks do not launch arrows');
    report.bladeInputActions[kind] = {
      key: key.toUpperCase(),
      ...Object.fromEntries(Object.entries(stages).map(([stage, sample]) => [stage, actionStage(sample)])),
      endedAt: end.tick,
      renderedPixelChanges,
    };
  }
  await restoreActionObserver(page);
  report.scenarios.push('actual J and K inputs trigger blade wind-up, active and recovery poses on the formal canvas');

  const bowSave = createInitialSave();
  bowSave.profile.discoveredWeapons.push('bow');
  bowSave.profile.unlockedStartingWeapons.push('bow');
  bowContext = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await bowContext.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
    { key: SAVE_KEY, save: bowSave });
  const bowPage = await bowContext.newPage();
  bowPage.setDefaultTimeout(8000);
  bowPage.on('pageerror', error => errors.push(error.message));
  bowPage.on('console', message => {
    if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text());
  });
  bowPage.on('requestfailed', request => {
    if (!request.url().endsWith('/favicon.ico')) errors.push(request.url());
  });
  await bowPage.goto(started.url);
  await bowPage.waitForFunction(() => window.__nekaFormal?.ready
    && window.__nekaFormal.snapshot().scene === 'Camp' && window.__nekaFormal.snapshot().error === null);
  await openCampService(bowPage, 'loren');
  await bowPage.locator('input[name="weapon"][value="bow"]').check();
  await bowPage.getByRole('button', { name: '出征' }).click();
  await bowPage.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition'
    && window.__nekaFormal.snapshot().weaponId === 'bow'
    && window.__nekaFormal.snapshot().player.grounded);
  await installActionObserver(bowPage);
  const bowIdle = await sampleActionPhase(bowPage,
    { kind: 'idle', frame: 0 }, 'player-bow-idle.png');
  const { stages: { pull, release, recovery }, renderedPixelChanges, end } = await captureKeyboardAttack(bowPage, bowIdle,
    { weapon: 'bow', kind: 'heavy', key: 'k', frames: { pull: 29, release: 30, recovery: 36 } });
  assert.equal(pull.projectileCount, 0, 'no arrow exists on the last wind-up tick');
  assert.deepEqual(pull.shots, [], 'the bow does not fire before the release frame');
  assert.equal(release.projectileCount, 1, 'one real arrow exists on the release tick');
  assert.equal(release.shots.length, 1, 'the bow release emits one projectile event');
  const [shot] = release.shots;
  assert.equal(shot.attackId, 'player-action:' + release.action.id);
  assert.equal(shot.tick, release.tick, 'the projectile event tick must match the release tick');
  assert.deepEqual(end.shots, [shot], 'the bow action must not fire a second time during recovery');
  await restoreActionObserver(bowPage);
  report.bowInputAction = {
    weapon: 'bow', key: 'K', saveFixture: 'ordinary starting bow already unlocked',
    pull: { ...actionStage(pull), projectileCount: pull.projectileCount },
    release: {
      ...actionStage(release), fireProjectile: release.action.fireProjectile, projectileEvent: shot,
      projectileCount: release.projectileCount,
    },
    recovery: actionStage(recovery),
    endedAt: end.tick,
    projectileEventsAfterRecovery: end.shots.length,
    renderedPixelChanges,
  };
  report.scenarios.push('actual K bow input draws the bow, fires once on its launch frame and recovers on the formal canvas');
  await bowContext.close();
  bowContext = null;

  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().enemy.encounterStarted);
  await page.keyboard.up('ArrowRight');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().combatEvents.some(event => event.type === 'player_hit'));
  const actualHit = await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const snapshot = window.__nekaFormal.snapshot();
    return {
      action: scene.lastAction?.kind,
      direction: scene.playerHitDirection,
      flashActive: scene.playerTintUntil > scene.metrics.simulationTicks,
      tick: snapshot.simulationTicks,
      playerX: scene.player.body.center.x,
      playerBottom: scene.player.body.bottom,
      event: snapshot.combatEvents.find(event => event.type === 'player_hit'),
      guard: snapshot.playerCombat.guard,
    };
  });
  assert.equal(actualHit.action, 'hurt', 'a real enemy hit enters the hurt action');
  assert.notEqual(actualHit.direction, 0, 'the incoming hit carries a recoil direction');
  assert.equal(actualHit.flashActive, true, 'the real hit activates the brief flash');
  assert.equal(actualHit.guard, 1, 'the sampled hit is nonlethal');
  await page.screenshot({ path: path.join(evidence, 'player-real-hit.png') });
  const hurtPixels = await captureWorldPatch(page, {
    sceneKey: 'Expedition', x: actualHit.playerX, y: actualHit.playerBottom - 42, width: 90, height: 84,
  });
  await page.waitForFunction(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const snapshot = window.__nekaFormal.snapshot();
    return snapshot.combat.kind === 'idle' && Math.abs(snapshot.player.velocityX) < 0.5
      && scene.metrics.simulationTicks >= scene.playerTintUntil;
  });
  const idleReference = await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return { x: scene.player.body.center.x, bottom: scene.player.body.bottom };
  });
  const idlePixels = await captureWorldPatch(page, {
    sceneKey: 'Expedition', x: idleReference.x, y: idleReference.bottom - 42, width: 90, height: 84,
  });
  const hurtPixelChanges = changedPixels(hurtPixels, idlePixels);
  assert.ok(hurtPixelChanges > 8, 'the real hurt pose and flash change rendered player pixels');
  report.actualHit = {
    attackId: actualHit.event.attackId, enemyId: actualHit.event.enemyId, tick: actualHit.event.tick,
    direction: actualHit.direction, guardAfterHit: actualHit.guard, hurtPixelChanges,
  };
  report.scenarios.push('real incoming hit renders hurt recoil and hit flash');

  const hitTick = actualHit.event.tick;
  await page.waitForFunction(tick => window.__nekaFormal.snapshot().simulationTicks >= tick + 46, hitTick);
  await page.waitForFunction(() => window.__nekaFormal.snapshot().playerCombat.dead, undefined, { timeout: 20000 });
  const actualDown = await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return {
      downed: window.__nekaFormal.snapshot().playerCombat.dead,
      action: scene.lastAction?.kind,
      reviveReadyTick: scene.retryReadyTick,
      tick: scene.metrics.simulationTicks,
    };
  });
  assert.equal(actualDown.downed, true);
  await page.screenshot({ path: path.join(evidence, 'player-real-downed.png') });
  await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.downedOverlay.setVisible(false);
    scene.downedText.setVisible(false);
  });
  await page.screenshot({ path: path.join(evidence, 'player-real-downed-pose.png') });
  await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.downedOverlay.setVisible(true);
    scene.downedText.setVisible(true);
  });
  await page.waitForFunction(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return scene.metrics.simulationTicks >= scene.retryReadyTick;
  });
  await page.keyboard.press('r');
  await page.waitForFunction(() => {
    const snapshot = window.__nekaFormal.snapshot();
    return snapshot.playerCombat.dead === false && snapshot.reviveCount === 1;
  });
  const actualRevive = await page.evaluate(() => ({
    reviveCount: window.__nekaFormal.snapshot().reviveCount,
    downed: window.__nekaFormal.snapshot().playerCombat.dead,
  }));
  assert.equal(actualRevive.reviveCount, 1);
  assert.equal(actualRevive.downed, false);
  await page.screenshot({ path: path.join(evidence, 'player-real-revive.png') });
  report.scenarios.push('real down and retry return the player to the normal action state');

  const enemyTypes = ['pursuer', 'crossbowman', 'shieldbearer', 'thornlancer'];
  const enemyCrops = {};
  const enemyPoint = { x: 430, y: 454 };
  for (const typeId of enemyTypes) {
    const definition = getEnemyDefinition(typeId);
    const state = createEnemyEncounter('pursuer-a', typeId, enemyPoint);
    state.phase = 'telegraph';
    state.phaseTick = Math.floor(definition.telegraphTicks / 2);
    state.direction = 1;
    await page.evaluate(({ typeId, definition, state }) => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      const enemy = scene.enemies[0];
      enemy.typeId = typeId;
      enemy.definition = definition;
      enemy.state = state;
      enemy.combat = { ...enemy.combat, health: definition.health, alive: true,
        shielded: definition.shielded === true, shieldBrokenUntil: 0 };
      scene.encounterStarted = true;
      scene.drawEnemy();
    }, { typeId, definition, state });
    enemyCrops[typeId] = await captureWorldPatch(page, {
      sceneKey: 'Expedition', ...enemyPoint, width: 90, height: 78,
    });
    await page.screenshot({ path: path.join(evidence, 'enemy-' + typeId + '.png') });
  }
  const uniqueEnemies = new Set(Object.values(enemyCrops).map(crop => crop.join(',')));
  assert.equal(uniqueEnemies.size, enemyTypes.length, 'each enemy role must render a distinct silhouette');
  report.scenarios.push('four enemy roles render distinct silhouettes and equipment');

  const pursuer = createEnemyEncounter('pursuer-a', 'pursuer', enemyPoint);
  const pursuerDefinition = getEnemyDefinition('pursuer');
  pursuer.phase = 'approach';
  await page.evaluate(({ state, definition }) => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.enemies[0].typeId = 'pursuer';
    scene.enemies[0].definition = definition;
    scene.enemies[0].state = state;
    scene.encounterStarted = true;
    scene.drawEnemy();
  }, { state: pursuer, definition: pursuerDefinition });
  const approachingEnemy = await captureWorldPatch(page, {
    sceneKey: 'Expedition', ...enemyPoint, width: 90, height: 78,
  });
  pursuer.phase = 'active';
  await page.evaluate(state => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.enemies[0].state = state;
    scene.drawEnemy();
  }, pursuer);
  const strikingEnemy = await captureWorldPatch(page, {
    sceneKey: 'Expedition', ...enemyPoint, width: 90, height: 78,
  });
  assert.ok(changedPixels(approachingEnemy, strikingEnemy) > 8,
    'enemy approach and strike phases must change rendered pixels');
  report.scenarios.push('enemy approach and strike phases render differently');

  const guardian = createGuardianEncounter('guardian', { x: 700, y: 422 });
  guardian.moveId = 'stoneSlash';
  guardian.phase = 'telegraph';
  guardian.phaseTick = 18;
  guardian.lockedTarget = { x: 500, y: 422 };
  await page.evaluate(state => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.roomNumber = 4;
    scene.guardian = state;
    scene.guardianLabel.setVisible(true);
    scene.drawEnemy();
  }, guardian);
  const guardianTelegraph = await captureWorldPatch(page, {
    sceneKey: 'Expedition', x: guardian.x, y: guardian.y - 20, width: 108, height: 100,
  });
  await page.screenshot({ path: path.join(evidence, 'guardian-telegraph.png') });
  guardian.phase = 'active';
  guardian.phaseTick = 1;
  await page.evaluate(state => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.guardian = state;
    scene.drawEnemy();
  }, guardian);
  const guardianStrike = await captureWorldPatch(page, {
    sceneKey: 'Expedition', x: guardian.x, y: guardian.y - 20, width: 108, height: 100,
  });
  await page.screenshot({ path: path.join(evidence, 'guardian-strike.png') });
  assert.ok(changedPixels(guardianTelegraph, guardianStrike) > 8,
    'Guardian telegraph and strike must change rendered pixels');
  report.scenarios.push('Guardian telegraph and strike render differently');

  assert.deepEqual(errors, [], 'animation scenarios must not produce browser errors');
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.failure = { message: error.message, stack: error.stack };
  throw error;
} finally {
  report.finishedAt = new Date().toISOString();
  await writeFile(path.join(evidence, 'acceptance.json'), JSON.stringify(report, null, 2));
  if (context) await context.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  if (server) await stopServer(server).catch(() => {});
}

console.log('Formal character animation browser acceptance ' + (report.passed ? 'passed' : 'failed') + '.');
console.log('Evidence: ' + path.relative(root, evidence));
