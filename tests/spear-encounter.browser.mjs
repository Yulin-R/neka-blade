import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createInitialSave } from '../src/domain/progression.js';
import { advanceRoom, recordRoomClear, resolveRoomReward, startExpedition } from '../src/domain/expedition.js';
import { readSave, SAVE_KEY } from '../src/domain/save-store.js';
import { moveMouseToWorldPoint } from './helpers/browser-coordinates.mjs';
import { resumeSavedRun } from './helpers/resume-saved-run.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidence = path.join(
  process.env.NEKA_EVIDENCE_ROOT ? path.resolve(process.env.NEKA_EVIDENCE_ROOT) : path.join(root, 'evidence/dev-loop-20261211'),
  't03-spear-encounter',
);
const ROOM_TYPES = ['thornlancer', 'shieldbearer', 'crossbowman'];

async function startServer() {
  const probe = createServer();
  await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(0, '127.0.0.1', resolve); });
  const { port } = probe.address();
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  const server = spawn(process.execPath, [path.join(root, 'server.mjs')], {
    cwd: root, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  server.stdout.on('data', chunk => { output += chunk; });
  server.stderr.on('data', chunk => { output += chunk; });
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (output.includes('http://127.0.0.1:' + port)) return { server, url: 'http://127.0.0.1:' + port };
    if (server.exitCode !== null) throw new Error('Spear server exited: ' + output);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  server.kill();
  throw new Error('Spear server did not start: ' + output);
}

function roomThreeSave(weaponId) {
  let save = createInitialSave();
  if (weaponId === 'bow') {
    save.profile.discoveredWeapons.push('bow');
    save.profile.unlockedStartingWeapons.push('bow');
  }
  const adopt = result => { assert.equal(result.ok, true, result.reason); save = result.save; };
  adopt(startExpedition(save, { runId: 'r3-browser-' + weaponId, weaponId }));
  for (let room = 1; room <= 2; room += 1) {
    adopt(recordRoomClear(save));
    adopt(resolveRoomReward(save, { kind: 'upgrade' }));
    adopt(advanceRoom(save));
  }
  assert.equal(save.expedition.roomNumber, 3);
  assert.equal(readSave({ getItem: () => JSON.stringify(save) }).ok, true);
  return save;
}

async function waitFor(page, predicate, argument, timeout = 7000) {
  await page.waitForFunction(predicate, argument, { timeout }).catch(async error => {
    throw new Error(error.message + ' | ' + JSON.stringify(await snapshot(page)));
  });
}

async function snapshot(page) { return page.evaluate(() => window.__nekaFormal.snapshot()); }
const enemyOf = (state, type) => state.enemies.find(enemy => enemy.type === type);
const eventOf = (state, type, enemyId) => state.combatEvents.find(event => event.type === type && event.enemyId === enemyId);
async function capture(page, filename) { await page.screenshot({ path: path.join(evidence, filename), fullPage: true }); }

async function armTickObservation(page, target, held = false) {
  await page.evaluate(({ target, held }) => {
    window.__spearObservation?.restore();
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const tick = scene.tick;
    const observation = window.__spearObservation = { held, match: null };
    // Screenshots and browser round trips must not consume the input window.
    // Hold the actual matching simulation tick until the real key is delivered.
    scene.tick = function (...args) {
      if (observation.held) return;
      const result = tick.apply(this, args);
      const enemy = this.enemies.find(enemy => enemy.typeId === (target.enemyType ?? 'thornlancer')).state;
      const matches = target.event ? this.combatEvents.some(event => event.type === target.event
        && event.reason === target.reason && event.tick === this.metrics.simulationTicks)
        : target.rangedAttack ? this.attackSlots.melee && this.attackSlots.ranged === target.rangedAttack
          && this.combatEvents.some(event => event.type === 'enemy_attack' && event.enemyId === target.rangedAttack)
        : target.projectile ? this.projectiles.length > 0
        : enemy.phase === target.phase && enemy.phaseTick >= (target.phaseTick ?? 0);
      if (matches) {
        observation.match = window.__nekaFormal.snapshot();
        observation.held = true;
      }
      return result;
    };
    observation.restore = () => { scene.tick = tick; delete window.__spearObservation; };
  }, { target, held });
}

async function observedTick(page) {
  await waitFor(page, () => window.__spearObservation.match !== null);
  return page.evaluate(() => window.__spearObservation.match);
}

async function observeTick(page, target, key) {
  await armTickObservation(page, target, Boolean(key));
  if (key) {
    await page.keyboard.press(key);
    await page.evaluate(() => { window.__spearObservation.held = false; });
  }
  return observedTick(page);
}

async function resumeTicks(page) {
  return page.evaluate(() => {
    const state = window.__nekaFormal.snapshot();
    window.__spearObservation.restore();
    return state;
  });
}

async function fixture(page, { playerX, facing = 1, enemies = {} }) {
  await page.evaluate(({ playerX, facing, enemies }) => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.player.setPosition(playerX, 415);
    scene.player.body.reset(playerX, 415);
    scene.actions.facing = facing;
    scene.attackSlots = { melee: null, ranged: null };
    for (const enemy of scene.enemies) {
      const position = enemies[enemy.typeId];
      enemy.state = {
        ...enemy.state,
        ...(position?.x === undefined ? {} : { x: position.x }),
        ...(position?.y === undefined ? {} : { y: position.y }),
        direction: position?.direction ?? 1, phase: position?.phase ?? 'approach',
        phaseTick: 0, waitingTicks: 0, staggerTicks: 0, attackId: null, attackSequence: 0,
      };
    }
  }, { playerX, facing, enemies });
  await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded);
}

async function aimAtSpear(page) {
  await moveMouseToWorldPoint(page, 'Expedition', { x: 230, y: 454 });
}

let server;
let browser;
let currentPage;
try {
  const started = await startServer();
  server = started.server;
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  browser = await chromium.launch({
    headless: process.env.NEKA_TEST_HEADED !== '1',
    slowMo: Number(process.env.NEKA_TEST_SLOW_MO_MS ?? 0),
    ...(executablePath ? { executablePath } : {}),
  });
  await mkdir(evidence, { recursive: true });
  const report = { viewport: { width: 1280, height: 720 }, roomTypes: ROOM_TYPES, runs: {} };

  async function openRun(weaponId) {
    const context = await browser.newContext({ viewport: report.viewport, deviceScaleFactor: 1 });
    await context.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: SAVE_KEY, save: roomThreeSave(weaponId) });
    const page = await context.newPage();
    currentPage = page;
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) {
        errors.push(message.text() + ' @ ' + JSON.stringify(message.location()));
      }
    });
    page.on('response', response => {
      if (response.status() >= 400) errors.push('HTTP ' + response.status() + ' ' + response.url());
    });
    await page.goto(started.url);
    await resumeSavedRun(page);
    await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded);
    const initial = await snapshot(page);
    assert.equal(initial.roomNumber, 3);
    assert.equal(initial.phase, 'combat');
    assert.equal(initial.weaponId, weaponId);
    assert.deepEqual(initial.enemies.map(enemy => enemy.type), ROOM_TYPES);
    assert.equal(initial.mixedPressureActive, false);
    const supports = await page.evaluate(() => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      return scene.enemies.map(enemy => {
        const x = enemy.state.x;
        const footY = enemy.state.y + 30;
        const solid = scene.solid.getTileAtWorldXY(x, footY);
        const oneWay = scene.oneWay.getTileAtWorldXY(x, footY);
        return {
          id: enemy.state.enemyId,
          solid: solid?.collides ? solid.index : -1,
          oneWay: oneWay?.collides && oneWay.collideUp ? oneWay.index : -1,
        };
      });
    });
    assert.ok(supports.every(support => support.solid >= 0 || support.oneWay >= 0), JSON.stringify(supports));
    report.platformSupports ??= supports;
    report.browser ??= await page.evaluate(() => navigator.userAgent);
    report.phaserVersion ??= await page.evaluate(() => window.__nekaFormal.phaserVersion);
    return { context, page, errors, initial };
  }

  const sidestepRun = await openRun('blade');
  const sidestepPage = sidestepRun.page;
  await capture(sidestepPage, 'r3-blade-roster.png');
  await fixture(sidestepPage, { playerX: 145, facing: -1 });
  const warning = await observeTick(sidestepPage, { phase: 'telegraph' });
  const spearId = enemyOf(warning, 'thornlancer').id;
  const shieldId = enemyOf(warning, 'shieldbearer').id;
  const crossbowId = enemyOf(warning, 'crossbowman').id;
  assert.equal(warning.mixedPressureActive, false);
  assert.equal(warning.attackSlots.melee, spearId);
  assert.equal(warning.attackSlots.ranged, null);
  assert.equal(enemyOf(warning, 'shieldbearer').phase, 'approach');
  assert.equal(enemyOf(warning, 'crossbowman').phase, 'approach');
  assert.equal(eventOf(warning, 'enemy_telegraph', shieldId), undefined);
  assert.equal(eventOf(warning, 'enemy_telegraph', crossbowId), undefined);
  assert.equal(eventOf(warning, 'enemy_attack', shieldId), undefined);
  assert.equal(eventOf(warning, 'enemy_attack', crossbowId), undefined);
  await capture(sidestepPage, 'r3-spear-locked-telegraph.png');

  await sidestepPage.keyboard.down('ArrowLeft');
  const sidestepInput = await resumeTicks(sidestepPage);
  assert.equal(sidestepInput.simulationTicks, warning.simulationTicks, 'warning capture cannot advance the simulation before sidestep input');
  try {
    await waitFor(sidestepPage, tip => {
      const state = window.__nekaFormal.snapshot();
      return state.player.x < state.enemies.find(enemy => enemy.type === 'thornlancer').x - tip;
    }, 3.4 * 32 + 16);
  } finally {
    await sidestepPage.keyboard.up('ArrowLeft');
  }
  await waitFor(sidestepPage, () => {
    const state = window.__nekaFormal.snapshot();
    return state.mixedPressureActive && state.enemies.find(enemy => enemy.type === 'thornlancer')?.phase === 'recovery';
  });
  const missed = await snapshot(sidestepPage);
  assert.ok(missed.combatEvents.some(event => event.type === 'r3_mixed_pressure_started' && event.reason === 'thrust'));
  assert.equal(missed.combatEvents.some(event => event.type === 'player_hit' && event.enemyId === spearId), false,
    'crossing the locked spear tip before its active frames makes the thrust miss');
  await capture(sidestepPage, 'r3-spear-missed-beyond-tip.png');
  assert.deepEqual(sidestepRun.errors, [], 'sidestep browser errors: ' + JSON.stringify(sidestepRun.errors));
  report.runs.sidestep = { roster: sidestepRun.initial.enemies, warningSlots: warning.attackSlots,
    warningTick: warning.simulationTicks, inputTick: sidestepInput.simulationTicks,
    mixedPressure: missed.combatEvents.find(event => event.type === 'r3_mixed_pressure_started'),
    spearPhaseAfterThrust: enemyOf(missed, 'thornlancer').phase, guard: missed.playerCombat.guard, errors: sidestepRun.errors };
  await sidestepRun.context.close();

  const parryRun = await openRun('blade');
  await fixture(parryRun.page, { playerX: 187, facing: 1 });
  const parryWarning = await observeTick(parryRun.page, { phase: 'telegraph', phaseTick: 30 });
  const parryPhaseTick = enemyOf(parryWarning, 'thornlancer').phaseTick;
  assert.ok(parryPhaseTick >= 30 && parryPhaseTick <= 34, 'parry input keeps the original 30–34 telegraph tick window');
  await parryRun.page.keyboard.press('q');
  const parryInput = await resumeTicks(parryRun.page);
  assert.equal(parryInput.simulationTicks, parryWarning.simulationTicks, 'parry input is delivered on the observed telegraph tick');
  const parrySpearId = enemyOf(parryRun.initial, 'thornlancer').id;
  await waitFor(parryRun.page, id => window.__nekaFormal.snapshot().combatEvents.some(
    event => event.type === 'parry' && event.enemyId === id), parrySpearId);
  const parryState = await snapshot(parryRun.page);
  const parrySpear = enemyOf(parryState, 'thornlancer');
  assert.equal(parrySpear.phase, 'staggered');
  assert.notEqual(parryState.attackSlots.melee, parrySpear.id, 'parrying the spear releases its melee slot');
  assert.ok(parryState.combatEvents.some(event => event.type === 'r3_mixed_pressure_started'
    && ['thrust', 'parry'].includes(event.reason)));
  assert.equal(parryState.playerCombat.guard, 2);
  await capture(parryRun.page, 'r3-spear-parry.png');
  assert.deepEqual(parryRun.errors, [], 'parry browser errors: ' + JSON.stringify(parryRun.errors));
  report.runs.parry = { event: parryState.combatEvents.find(event => event.type === 'parry'),
    warningTick: parryWarning.simulationTicks, inputTick: parryInput.simulationTicks,
    mixedPressure: parryState.combatEvents.find(event => event.type === 'r3_mixed_pressure_started'),
    phase: parrySpear.phase, meleeSlot: parryState.attackSlots.melee, guard: parryState.playerCombat.guard, errors: parryRun.errors };
  await parryRun.context.close();

  for (const phase of ['telegraph', 'recovery']) {
    const run = await openRun('blade');
    await fixture(run.page, { playerX: 187, facing: 1, enemies: { thornlancer: { phase, direction: -1 } } });
    await run.page.evaluate(() => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      const spear = scene.enemies.find(enemy => enemy.typeId === 'thornlancer');
      spear.state.attackId = 'thorn-a:fixture-attack';
      scene.attackSlots.melee = spear.state.enemyId;
    });
    await run.page.keyboard.press('j');
    await waitFor(run.page, () => window.__nekaFormal.snapshot().combatEvents.some(event => event.type === 'enemy_hit'));
    const hit = await snapshot(run.page);
    const spear = enemyOf(hit, 'thornlancer');
    assert.equal(spear.health, 1);
    assert.equal(spear.phase, phase === 'telegraph' ? 'staggered' : 'recovery');
    assert.equal(hit.combatEvents.some(event => event.type === 'enemy_interrupted'), phase === 'telegraph');
    assert.equal(hit.mixedPressureActive, phase === 'telegraph');
    assert.equal(hit.attackSlots.melee === spear.id, phase !== 'telegraph');
    assert.deepEqual(run.errors, []);
    report.runs['bladeHit_' + phase] = { spearPhase: spear.phase, health: spear.health,
      meleeSlot: hit.attackSlots.melee, mixedPressure: hit.mixedPressureActive, errors: run.errors };
    await run.context.close();
  }

  const defeatRun = await openRun('blade');
  await fixture(defeatRun.page, { playerX: 187, facing: 1, enemies: { thornlancer: { phase: 'telegraph' } } });
  await defeatRun.page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const spear = scene.enemies.find(enemy => enemy.typeId === 'thornlancer');
    spear.combat = { ...spear.combat, health: 1 };
    spear.state = { ...spear.state, attackId: 'thorn-a:fixture-defeat' };
    scene.attackSlots.melee = spear.state.enemyId;
  });
  await defeatRun.page.keyboard.press('j');
  await waitFor(defeatRun.page, () => window.__nekaFormal.snapshot().combatEvents.some(
    event => event.type === 'enemy_hit' && event.enemyId === 'thorn-a'));
  const defeated = await snapshot(defeatRun.page);
  assert.equal(enemyOf(defeated, 'thornlancer').health, 0);
  assert.equal(enemyOf(defeated, 'thornlancer').phase, 'dead');
  assert.equal(defeated.attackSlots.melee, null);
  assert.ok(defeated.combatEvents.some(event => event.type === 'r3_mixed_pressure_started'
    && event.reason === 'defeated'));
  assert.deepEqual(defeatRun.errors, []);
  report.runs.defeatedBeforeFirstThrust = { phase: 'dead', meleeSlot: defeated.attackSlots.melee,
    mixedPressure: defeated.combatEvents.find(event => event.type === 'r3_mixed_pressure_started'), errors: defeatRun.errors };
  await capture(defeatRun.page, 'r3-spear-defeated-before-first-thrust.png');
  await defeatRun.context.close();

  const disturbedRun = await openRun('blade');
  await fixture(disturbedRun.page, { playerX: 490, facing: 1, enemies: { shieldbearer: { x: 520, direction: -1 } } });
  await disturbedRun.page.keyboard.press('j');
  await waitFor(disturbedRun.page, () => window.__nekaFormal.snapshot().combatEvents.some(
    event => event.type === 'enemy_shield' && event.outcome === 'blocked'));
  const blockedDormantShield = await snapshot(disturbedRun.page);
  assert.equal(blockedDormantShield.mixedPressureActive, true, 'real shield contact awakens the dormant formation');
  assert.ok(blockedDormantShield.combatEvents.some(event => event.type === 'r3_mixed_pressure_started' && event.reason === 'disturbed'));
  assert.equal(enemyOf(blockedDormantShield, 'shieldbearer').health, 2);
  assert.deepEqual(disturbedRun.errors, []);
  report.runs.disturbedByBlock = { mixedPressure: blockedDormantShield.mixedPressureActive, health: 2, errors: disturbedRun.errors };
  await capture(disturbedRun.page, 'r3-disturbed-shield-block.png');
  await disturbedRun.context.close();

  const shieldBreakRun = await openRun('blade');
  await fixture(shieldBreakRun.page, { playerX: 490, facing: 1, enemies: { shieldbearer: { x: 520, direction: -1 } } });
  await shieldBreakRun.page.keyboard.press('k');
  await waitFor(shieldBreakRun.page, () => window.__nekaFormal.snapshot().combatEvents.some(
    event => event.type === 'enemy_shield' && event.outcome === 'shield_broken'));
  const shieldBroken = await snapshot(shieldBreakRun.page);
  assert.equal(shieldBroken.mixedPressureActive, true);
  assert.ok(shieldBroken.combatEvents.some(event => event.type === 'r3_mixed_pressure_started' && event.reason === 'disturbed'));
  assert.equal(enemyOf(shieldBroken, 'shieldbearer').health, 2);
  assert.notEqual(shieldBroken.attackSlots.melee, 'shield-a');
  assert.deepEqual(shieldBreakRun.errors, []);
  report.runs.disturbedByBreak = { mixedPressure: shieldBroken.mixedPressureActive, health: 2,
    meleeSlot: shieldBroken.attackSlots.melee, errors: shieldBreakRun.errors };
  await capture(shieldBreakRun.page, 'r3-disturbed-shield-break.png');
  await shieldBreakRun.context.close();

  const bowRun = await openRun('bow');
  await fixture(bowRun.page, { playerX: 124, facing: 1 });
  const bowWarning = await observeTick(bowRun.page, { phase: 'telegraph' });
  const bowSpearId = enemyOf(bowWarning, 'thornlancer').id;
  assert.equal(bowWarning.mixedPressureActive, false);
  assert.equal(bowWarning.attackSlots.melee, bowSpearId);
  await aimAtSpear(bowRun.page);
  const shooterX = bowWarning.player.x;
  const arrowFlight = await observeTick(bowRun.page, { projectile: true }, 'j');
  await bowRun.page.keyboard.down('ArrowLeft');
  const bowMoveInput = await resumeTicks(bowRun.page);
  assert.equal(bowMoveInput.simulationTicks, arrowFlight.simulationTicks, 'movement input is delivered while the real arrow is still in flight');
  try {
    await waitFor(bowRun.page, x => window.__nekaFormal.snapshot().player.x < x - 5, shooterX);
  } finally {
    await bowRun.page.keyboard.up('ArrowLeft');
  }
  const movedShooterX = (await snapshot(bowRun.page)).player.x;
  await waitFor(bowRun.page, id => {
    const state = window.__nekaFormal.snapshot();
    return state.combatEvents.some(event => event.type === 'enemy_hit' && event.enemyId === id);
  }, bowSpearId);
  const interrupted = await snapshot(bowRun.page);
  const interruptedSpear = enemyOf(interrupted, 'thornlancer');
  assert.ok(movedShooterX < shooterX - 5, 'the shooter changes position while the arrow is flying');
  assert.equal(interruptedSpear.health, 1, 'the real arrow hit the spear');
  assert.equal(interruptedSpear.phase, 'staggered');
  assert.notEqual(interrupted.attackSlots.melee, bowSpearId, 'the telegraph hit releases the spear melee slot');
  assert.ok(interrupted.combatEvents.some(event => event.type === 'r3_mixed_pressure_started' && event.reason === 'telegraph_hit'));
  await capture(bowRun.page, 'r3-bow-telegraph-interrupt-midflight.png');
  assert.deepEqual(bowRun.errors, [], 'bow browser errors: ' + JSON.stringify(bowRun.errors));
  report.runs.bowInterrupt = { shooterX, movedShooterX, spearHealth: interruptedSpear.health,
    arrowTick: arrowFlight.simulationTicks, movementInputTick: bowMoveInput.simulationTicks,
    mixedPressure: interrupted.combatEvents.find(event => event.type === 'r3_mixed_pressure_started'),
    phase: interruptedSpear.phase, meleeSlot: interrupted.attackSlots.melee, errors: bowRun.errors };
  await bowRun.context.close();

  const mixedRun = await openRun('blade');
  const mixedPage = mixedRun.page;
  await armTickObservation(mixedPage, { event: 'r3_mixed_pressure_started', reason: 'thrust' });
  await fixture(mixedPage, {
    playerX: 500, facing: 1,
    // Same-height component setup exercises lane overlap without claiming cross-platform targeting.
    enemies: { thornlancer: { x: 480 }, shieldbearer: { x: 520 }, crossbowman: { x: 780, y: 454 } },
  });
  await mixedPage.evaluate(() => {
    window.__r3LaneSamples = [];
    window.__r3LaneSampler = setInterval(() => {
      const state = window.__nekaFormal.snapshot();
      const owners = state.enemies.filter(enemy => ['telegraph', 'active', 'recovery'].includes(enemy.phase));
      const melee = owners.filter(enemy => enemy.lane === 'melee').map(enemy => enemy.id);
      const ranged = owners.filter(enemy => enemy.lane === 'ranged').map(enemy => enemy.id);
      window.__r3LaneSamples.push({ tick: state.simulationTicks, melee, ranged, slots: state.attackSlots });
    }, 16);
  });
  const thrustState = await observedTick(mixedPage);
  assert.equal(thrustState.mixedPressureActive, true);
  const mixedSpearId = enemyOf(thrustState, 'thornlancer').id;
  const mixedShieldId = enemyOf(thrustState, 'shieldbearer').id;
  const mixedCrossbowId = enemyOf(thrustState, 'crossbowman').id;
  const thrustEvent = eventOf(thrustState, 'enemy_attack', mixedSpearId);
  assert.ok(thrustEvent, 'the spear must perform its real first attack before enabling the formation');
  assert.equal(enemyOf(thrustState, 'shieldbearer').phase, 'approach');
  assert.equal(enemyOf(thrustState, 'crossbowman').phase, 'approach');
  assert.equal(eventOf(thrustState, 'enemy_telegraph', mixedShieldId), undefined);
  assert.equal(eventOf(thrustState, 'enemy_telegraph', mixedCrossbowId), undefined);

  const concurrent = await observeTick(mixedPage, { rangedAttack: mixedCrossbowId });
  assert.ok(concurrent.attackSlots.melee === mixedSpearId || concurrent.attackSlots.melee === mixedShieldId);
  assert.equal(concurrent.attackSlots.ranged, mixedCrossbowId);
  await capture(mixedPage, 'r3-mixed-melee-ranged-pressure.png');

  const shieldAttack = await observeTick(mixedPage, { phase: 'telegraph', enemyType: 'shieldbearer' });
  await waitFor(mixedPage, shieldId => window.__r3LaneSamples.some(sample => sample.melee.includes(shieldId)), mixedShieldId);
  assert.equal(shieldAttack.attackSlots.melee, mixedShieldId, 'the shieldbearer later takes the shared melee lane');
  assert.ok(eventOf(shieldAttack, 'enemy_telegraph', mixedShieldId));
  assert.ok(concurrent.attackSlots.melee === mixedSpearId || thrustEvent.lane === 'melee');

  const laneSamples = await mixedPage.evaluate(() => {
    clearInterval(window.__r3LaneSampler);
    return window.__r3LaneSamples;
  });
  assert.ok(laneSamples.length > 0);
  assert.ok(laneSamples.every(sample => sample.melee.length <= 1 && sample.ranged.length <= 1),
    'no sample may contain more than one slot-owning enemy in either lane');
  assert.ok(laneSamples.some(sample => sample.melee.includes(mixedSpearId)));
  assert.ok(laneSamples.some(sample => sample.melee.includes(mixedShieldId)), JSON.stringify({ laneSamples, shieldAttack }));
  assert.ok(laneSamples.some(sample => sample.ranged.includes(mixedCrossbowId)));
  assert.ok(laneSamples.some(sample => sample.melee.length === 1 && sample.ranged.length === 1),
    'melee and ranged pressure overlap while each lane has one owner');
  assert.deepEqual(mixedRun.errors, [], 'mixed browser errors: ' + JSON.stringify(mixedRun.errors));
  report.runs.mixedPressure = { firstThrust: thrustEvent, concurrentSlots: concurrent.attackSlots,
    shieldTelegraph: eventOf(shieldAttack, 'enemy_telegraph', mixedShieldId),
    laneOwnerSamples: laneSamples.length,
    meleeOwners: [...new Set(laneSamples.flatMap(sample => sample.melee))],
    rangedOwners: [...new Set(laneSamples.flatMap(sample => sample.ranged))],
    concurrentLaneSample: laneSamples.find(sample => sample.melee.length === 1 && sample.ranged.length === 1),
    errors: mixedRun.errors };
  await resumeTicks(mixedPage);
  await waitFor(mixedPage, () => window.__nekaFormal.snapshot().playerCombat.dead);
  await waitFor(mixedPage, () => {
    const state = window.__nekaFormal.snapshot();
    const downed = state.combatEvents.find(event => event.type === 'player_downed');
    return state.simulationTicks >= downed.tick + 9;
  });
  await mixedPage.keyboard.press('r');
  await waitFor(mixedPage, () => window.__nekaFormal.snapshot().reviveCount === 1);
  const revived = await snapshot(mixedPage);
  assert.equal(revived.mixedPressureActive, false);
  assert.equal(revived.attackSlots.melee, null);
  assert.equal(revived.attackSlots.ranged, null);
  assert.equal(revived.playerCombat.guard, 2);
  assert.equal(revived.enemyProjectiles.length, 0);
  assert.ok(revived.enemies.every(enemy => enemy.phase === 'approach' && enemy.health === 2));
  assert.deepEqual(mixedRun.errors, []);
  report.runs.revive = { mixedPressure: revived.mixedPressureActive, guard: revived.playerCombat.guard,
    slots: revived.attackSlots, enemies: revived.enemies, errors: mixedRun.errors };
  await capture(mixedPage, 'r3-revive-resets-solo-teaching.png');
  await mixedRun.context.close();

  await writeFile(path.join(evidence, 'acceptance.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('R3 spear browser acceptance passed: solo locked thrust, tip sidestep, parry, moving-shooter arrow interrupt and bounded mixed pressure.');
  console.log('Evidence: evidence/dev-loop-20261211/t03-spear-encounter/acceptance.json and screenshots.');
} catch (error) {
  const state = currentPage && !currentPage.isClosed() ? await snapshot(currentPage).catch(() => null) : null;
  await writeFile(path.join(evidence, 'failure.json'), JSON.stringify({ message: error.message, stack: error.stack, state }, null, 2) + '\n').catch(() => {});
  throw error;
} finally {
  if (browser) await browser.close();
  if (server && server.exitCode === null) { server.kill(); await new Promise(resolve => server.once('exit', resolve)); }
}
