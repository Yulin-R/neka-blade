import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createInitialSave } from '../src/domain/progression.js';
import { SAVE_KEY } from '../src/domain/save-store.js';
import {
  advanceRoom, chooseCheckpoint, defeatBoss, recordDropPickup, recordRoomClear,
  resolveRoomReward, startExpedition,
} from '../src/domain/expedition.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidence = path.resolve(root, process.env.NEKA_EVIDENCE_ROOT ?? 'evidence/gamepad-input-20261218');
const errors = [];
const report = {
  suite: 'Standard-mapped virtual gamepad through Phaser native GamepadPlugin',
  device: 'Chromium navigator.getGamepads emulator; no physical-device claim',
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
    cwd: root, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  const url = 'http://127.0.0.1:' + port;
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (output.includes(url)) return { child, url };
    if (child.exitCode !== null) throw new Error(output);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  child.kill();
  throw new Error('Server failed to start: ' + output);
}

async function setPad(page, { axes = [0, 0, 0, 0], buttons = [] } = {}) {
  await page.evaluate(({ axes, buttons }) => {
    const pad = window.__virtualGamepad;
    pad.axes = axes;
    pad.buttons.forEach((button, index) => {
      button.pressed = buttons.includes(index);
      button.touched = button.pressed;
      button.value = button.pressed ? 1 : 0;
    });
    pad.timestamp = performance.now();
  }, { axes, buttons });
}

async function frames(page, count = 2) {
  await page.evaluate(count => new Promise(resolve => {
    const next = () => count-- <= 0 ? resolve() : requestAnimationFrame(next);
    next();
  }), count);
}

async function tapPad(page, index) {
  await setPad(page, { buttons: [index] });
  await frames(page, 3);
  await setPad(page);
  await frames(page, 3);
}

async function waitIdle(page) {
  await page.waitForFunction(() => {
    const snapshot = window.__nekaFormal.snapshot();
    return snapshot.combat.kind === 'idle' && snapshot.player.grounded && !snapshot.playerCombat.dead;
  });
}

function unwrap(result) {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.save;
}

function saveAtPhase(phase) {
  let save = unwrap(startExpedition(createInitialSave(), { runId: 'gamepad-menu-' + phase }));
  if (phase === 'reward') return unwrap(recordRoomClear(save));

  for (let room = 1; room <= 3; room += 1) {
    save = unwrap(recordRoomClear(save));
    save = unwrap(resolveRoomReward(save, { kind: 'upgrade' }));
    save = unwrap(advanceRoom(save));
  }
  assert.equal(save.expedition.phase, 'checkpoint');
  if (phase === 'checkpoint') return save;

  save = unwrap(chooseCheckpoint(save, 'continue'));
  save = unwrap(defeatBoss(save));
  save = unwrap(recordDropPickup(save, 'boss/guardian/core'));
  assert.equal(save.expedition.phase, 'boss-loot');
  return save;
}

async function openGamepadPhase(browser, url, save, errors) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.addInitScript(({ key, save }) => {
    localStorage.setItem(key, JSON.stringify(save));
    const pad = {
      id: 'Neka Virtual Standard Gamepad',
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, touched: false, value: 0 })),
    };
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad, null, null, null] });
    window.__virtualGamepad = pad;
  }, { key: SAVE_KEY, save });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__nekaFormal?.ready
    && window.__nekaFormal.snapshot().activeCampService === 'saved-run');
  await page.locator('#continue-button').click();
  await page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition');
  await page.waitForFunction(() => window.__nekaApp.game.scene.getScene('Expedition').input.gamepad.getAll().length === 1);
  return { context, page };
}

async function movePlayerToExit(page) {
  await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.player.setPosition(992, 422);
    scene.player.body.reset(992, 422);
    const app = window.__nekaApp;
    const interact = app.interact.bind(app);
    const pickupDrop = app.pickupDrop.bind(app);
    window.__worldInteractCalls = 0;
    window.__worldPickupCalls = 0;
    app.interact = (...args) => {
      window.__worldInteractCalls += 1;
      return interact(...args);
    };
    app.pickupDrop = (...args) => {
      window.__worldPickupCalls += 1;
      return pickupDrop(...args);
    };
  });
  await page.waitForFunction(() => window.__nekaFormal.snapshot().nearExit);
}

async function assertMenuStateUnchanged(page, before, phase) {
  const after = await page.evaluate(() => ({
    state: window.__nekaFormal.snapshot(),
    settlementIds: window.__nekaApp.session.snapshot().settlementIds,
    actionId: window.__nekaApp.game.scene.getScene('Expedition').actions.nextId,
    interactCalls: window.__worldInteractCalls,
    pickupCalls: window.__worldPickupCalls,
  }));
  assert.equal(after.state.scene, 'Expedition', phase + ' navigation must not leave the expedition');
  assert.equal(after.state.phase, phase, phase + ' navigation must not transition the expedition');
  assert.deepEqual(after.state.spawnedDropSlots, before.spawnedDropSlots);
  assert.deepEqual(after.state.claimedDropSlots, before.claimedDropSlots);
  assert.deepEqual(after.state.pendingMaterials, before.pendingMaterials);
  assert.deepEqual(after.settlementIds, before.settlementIds);
  assert.equal(after.actionId, before.actionId, phase + ' navigation must not leak into combat');
  assert.equal(after.interactCalls, 0, phase + ' navigation must not call world interaction');
  assert.equal(after.pickupCalls, 0, phase + ' navigation must not trigger drop pickup');
}

async function expectAction(page, index, kind) {
  await waitIdle(page);
  await setPad(page, { buttons: [index] });
  await page.waitForFunction(kind => window.__nekaFormal.snapshot().combat.kind === kind, kind);
  const initial = await page.evaluate(() => ({
    action: window.__nekaFormal.snapshot().combat,
    nextId: window.__nekaApp.game.scene.getScene('Expedition').actions.nextId,
  }));
  await page.waitForFunction(kind => window.__nekaFormal.snapshot().combat.kind !== kind, kind);
  await frames(page, 4);
  const held = await page.evaluate(() => ({
    kind: window.__nekaFormal.snapshot().combat.kind,
    nextId: window.__nekaApp.game.scene.getScene('Expedition').actions.nextId,
  }));
  assert.equal(held.nextId, initial.nextId, kind + ' must not auto-repeat while held');
  await setPad(page);
  await frames(page, 2);
  report.scenarios.push({ input: index, action: kind, oneShot: true });
}

let server;
let browser;
let pageForFailure;
const phaseContexts = [];
try {
  await mkdir(evidence, { recursive: true });
  const started = await startServer();
  server = started.child;
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}),
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.addInitScript(({ key, save }) => {
    localStorage.setItem(key, JSON.stringify(save));
    const pad = {
      id: 'Neka Virtual Standard Gamepad',
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, touched: false, value: 0 })),
    };
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad, null, null, null] });
    window.__virtualGamepad = pad;
  }, { key: SAVE_KEY, save: createInitialSave() });
  const page = await context.newPage();
  pageForFailure = page;
  page.setDefaultTimeout(12_000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(started.url);
  await page.waitForFunction(() => window.__nekaFormal?.ready && window.__nekaFormal.snapshot().scene === 'Camp');
  assert.equal((await page.request.get(started.url + '/src/input/gamepad-intent.js')).status(), 200);
  await page.waitForFunction(() => window.__nekaApp.game.scene.getScene('Camp').input.gamepad.getAll().length === 1);
  report.environment = { browser: browser.version(), phaser: await page.evaluate(() => Phaser.VERSION) };

  const campX = await page.evaluate(() => window.__nekaFormal.snapshot().player.x);
  await setPad(page, { axes: [1, 0, 0, 0] });
  await page.waitForFunction(x => window.__nekaFormal.snapshot().player.x >= x + 35, campX);
  await page.waitForFunction(() => window.__nekaFormal.snapshot().player.x > 1060);
  await setPad(page);
  await frames(page, 3);
  await tapPad(page, 12);
  await page.waitForFunction(() => window.__nekaApp.activeCampService === 'loren');
  report.scenarios.push({ campMovement: true, dpadUpService: 'loren' });
  await page.screenshot({ path: path.join(evidence, 'camp-gamepad-service.png') });

  await tapPad(page, 1);
  await page.waitForFunction(() => window.__nekaApp.activeCampService === null);
  await tapPad(page, 12);
  await page.waitForFunction(() => window.__nekaApp.activeCampService === 'loren');
  const launchControlIndex = await page.evaluate(() => {
    const controls = [...document.querySelector('#service-window').querySelectorAll('button, input, select, summary')]
      .filter(control => !control.disabled && control.getClientRects().length > 0);
    return controls.findIndex(control => control.id === 'launch-button');
  });
  assert.ok(launchControlIndex > 0, 'launch button is available inside the camp service window');
  for (let index = 0; index < launchControlIndex; index += 1) {
    await tapPad(page, 13);
  }
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'launch-button',
    'D-pad navigation reaches the focused service-internal expedition action');
  await tapPad(page, 0);
  await page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition'
    && window.__nekaFormal.snapshot().player.grounded);
  await page.waitForFunction(() => window.__nekaApp.game.scene.getScene('Expedition').input.gamepad.getAll().length === 1);
  report.scenarios.push({ serviceLaunch: 'D-pad navigation + A confirm', controlsTraversed: launchControlIndex });
  await expectAction(page, 2, 'light1');
  await expectAction(page, 3, 'heavy');
  await expectAction(page, 4, 'parry');
  await expectAction(page, 1, 'dodge');
  await waitIdle(page);

  const jumpCount = await page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').metrics.jumps);
  await tapPad(page, 0);
  await page.waitForFunction(count => window.__nekaApp.game.scene.getScene('Expedition').metrics.jumps === count + 1, jumpCount);
  await waitIdle(page);
  await tapPad(page, 5);
  await page.waitForFunction(() => window.__nekaFormal.snapshot().characterSkill.lastFailureReason === 'insufficient_focus');
  report.scenarios.push({ jump: true, skillInput: 'insufficient_focus reached real skill resolver' });

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().paused);
  await page.waitForFunction(() => window.__nekaApp.game.scene.getScene('Pause').gamepadResumeArmed);
  const startPauseActionId = await page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').actions.nextId);
  await setPad(page, { buttons: [9] });
  await page.waitForFunction(() => !window.__nekaFormal.snapshot().paused);
  await frames(page, 6);
  assert.equal(await page.evaluate(() => window.__nekaFormal.snapshot().paused), false,
    'holding Start after resume must not immediately pause again');
  assert.equal(await page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').actions.nextId),
    startPauseActionId, 'Start resume does not synthesize a combat action');
  await setPad(page);
  await frames(page, 3);
  report.scenarios.push({ keyboardPauseStartResume: true, heldStartDoesNotRepeatPause: true });

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().paused);
  await page.waitForFunction(() => window.__nekaApp.game.scene.getScene('Pause').gamepadResumeArmed);
  const dodgeActionId = await page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').actions.nextId);
  await setPad(page, { buttons: [1] });
  await page.waitForFunction(() => !window.__nekaFormal.snapshot().paused);
  await frames(page, 6);
  assert.equal(await page.evaluate(() => window.__nekaFormal.snapshot().combat.kind), 'idle',
    'holding B to resume must not trigger a dodge');
  assert.equal(await page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').actions.nextId),
    dodgeActionId, 'B resume does not queue a second action');
  await setPad(page);
  await frames(page, 3);
  report.scenarios.push({ keyboardPauseBResume: true, heldBDoesNotRepeatDodge: true });

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().paused);
  await page.waitForFunction(() => window.__nekaApp.game.scene.getScene('Pause').gamepadMenuArmed);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'resume-button',
    'the pause menu puts controller confirmation on the resume action');
  const jumpsBeforePauseConfirm = await page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').metrics.jumps);
  await tapPad(page, 0);
  await page.waitForFunction(() => !window.__nekaFormal.snapshot().paused);
  await frames(page, 5);
  assert.equal(await page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').metrics.jumps),
    jumpsBeforePauseConfirm, 'A confirms resume without leaking into jump');
  report.scenarios.push({ keyboardPauseAConfirm: true, confirmDoesNotJump: true });

  await setPad(page, { axes: [1, 0, 0, 0] });
  await page.waitForFunction(() => {
    const player = window.__nekaFormal.snapshot().player;
    return player.x >= 470 && player.grounded;
  });
  await setPad(page);
  await page.waitForFunction(() => window.__nekaFormal.snapshot().playerCombat.dead);
  const downed = await page.evaluate(() => window.__nekaFormal.snapshot());
  assert.ok(downed.combatEvents.some(event => event.type === 'player_hit'),
    'the revive route must begin with a natural enemy hit');
  assert.ok(downed.combatEvents.some(event => event.type === 'player_downed'));
  await page.waitForFunction(tick => window.__nekaFormal.snapshot().simulationTicks >= tick + 9,
    downed.combatEvents.filter(event => event.type === 'player_downed').at(-1).tick);
  await tapPad(page, 0);
  await page.waitForFunction(() => {
    const state = window.__nekaFormal.snapshot();
    return state.reviveCount === 1 && !state.playerCombat.dead && state.playerCombat.guard === 2;
  });
  report.scenarios.push({ naturalEnemyDown: true, gamepadARevive: true });

  await setPad(page, { buttons: [9] });
  await page.waitForFunction(() => window.__nekaFormal.snapshot().paused);
  await frames(page, 5);
  assert.equal(await page.evaluate(() => window.__nekaFormal.snapshot().paused), true, 'held Start cannot resume immediately');
  const pausedTick = await page.evaluate(() => window.__nekaFormal.snapshot().simulationTicks);
  await frames(page, 6);
  assert.equal(await page.evaluate(() => window.__nekaFormal.snapshot().simulationTicks), pausedTick);
  await setPad(page);
  await frames(page, 3);
  await tapPad(page, 9);
  await page.waitForFunction(() => !window.__nekaFormal.snapshot().paused);
  await frames(page, 6);
  assert.ok(await page.evaluate(tick => window.__nekaFormal.snapshot().simulationTicks > tick, pausedTick));
  report.scenarios.push({ startPauseResume: true, heldStartDoesNotRepeat: true, simulationFrozen: true });
  await page.screenshot({ path: path.join(evidence, 'expedition-gamepad-input.png') });

  await setPad(page, { axes: [0, 0, 0.6, -0.8] });
  await frames(page, 3);
  const aim = await page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').currentAimAngle());
  assert.ok(aim < -0.7 && aim > -1.2);
  report.scenarios.push({ rightStickAimAngle: aim });
  await setPad(page);

  const checkpointRun = await openGamepadPhase(browser, started.url, saveAtPhase('checkpoint'), errors);
  phaseContexts.push(checkpointRun.context);
  const checkpointPage = checkpointRun.page;
  pageForFailure = checkpointPage;
  await movePlayerToExit(checkpointPage);
  const checkpointBefore = await checkpointPage.evaluate(() => ({
    ...window.__nekaFormal.snapshot(),
    settlementIds: window.__nekaApp.session.snapshot().settlementIds,
    actionId: window.__nekaApp.game.scene.getScene('Expedition').actions.nextId,
    interactCalls: window.__worldInteractCalls,
    pickupCalls: window.__worldPickupCalls,
  }));
  assert.equal(checkpointBefore.phase, 'checkpoint');
  await setPad(checkpointPage, { buttons: [12] });
  await checkpointPage.waitForFunction(() => document.activeElement?.id === 'challenge-boss-button');
  await assertMenuStateUnchanged(checkpointPage, checkpointBefore, 'checkpoint');
  await setPad(checkpointPage);
  await frames(checkpointPage, 3);
  await setPad(checkpointPage, { buttons: [13] });
  await checkpointPage.waitForFunction(() => document.activeElement?.id === 'withdraw-button');
  await assertMenuStateUnchanged(checkpointPage, checkpointBefore, 'checkpoint');
  await setPad(checkpointPage);
  await frames(checkpointPage, 3);
  await setPad(checkpointPage, { buttons: [1] });
  await frames(checkpointPage, 3);
  await assertMenuStateUnchanged(checkpointPage, checkpointBefore, 'checkpoint');
  await setPad(checkpointPage);
  await frames(checkpointPage, 3);
  await setPad(checkpointPage, { buttons: [12] });
  await checkpointPage.waitForFunction(() => document.activeElement?.id === 'challenge-boss-button');
  await setPad(checkpointPage);
  await frames(checkpointPage, 3);
  const checkpointJumps = await checkpointPage.evaluate(() =>
    window.__nekaApp.game.scene.getScene('Expedition').metrics.jumps);
  await tapPad(checkpointPage, 0);
  await checkpointPage.waitForFunction(() => window.__nekaFormal.snapshot().phase === 'boss');
  await frames(checkpointPage, 4);
  assert.equal(await checkpointPage.evaluate(() =>
    window.__nekaApp.game.scene.getScene('Expedition').metrics.jumps), checkpointJumps,
  'A confirms the focused checkpoint action without leaking into jump');
  report.scenarios.push({
    checkpointDpadUp: 'challenge-boss-button',
    checkpointDpadDown: 'withdraw-button',
    dpadNavigationPreservesRun: true,
    heldBDoesNotDodge: true,
    AConfirmsFocusedChallengeWithoutJump: true,
  });

  const bossLootRun = await openGamepadPhase(browser, started.url, saveAtPhase('boss-loot'), errors);
  phaseContexts.push(bossLootRun.context);
  const bossLootPage = bossLootRun.page;
  pageForFailure = bossLootPage;
  await movePlayerToExit(bossLootPage);
  await bossLootPage.waitForFunction(() => !document.querySelector('#victory-button').disabled);
  assert.equal(await bossLootPage.locator('#victory-button').isEnabled(), true);
  const bossLootBefore = await bossLootPage.evaluate(() => ({
    ...window.__nekaFormal.snapshot(),
    settlementIds: window.__nekaApp.session.snapshot().settlementIds,
    actionId: window.__nekaApp.game.scene.getScene('Expedition').actions.nextId,
    interactCalls: window.__worldInteractCalls,
    pickupCalls: window.__worldPickupCalls,
  }));
  await setPad(bossLootPage, { buttons: [12] });
  await bossLootPage.waitForFunction(() => document.activeElement?.id === 'victory-button');
  await assertMenuStateUnchanged(bossLootPage, bossLootBefore, 'boss-loot');
  await setPad(bossLootPage);
  await frames(bossLootPage, 3);
  await setPad(bossLootPage, { buttons: [1] });
  await frames(bossLootPage, 3);
  await assertMenuStateUnchanged(bossLootPage, bossLootBefore, 'boss-loot');
  await setPad(bossLootPage);
  await frames(bossLootPage, 3);
  await tapPad(bossLootPage, 0);
  await bossLootPage.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Camp'
    && window.__nekaFormal.snapshot().phase === 'camp');
  assert.equal(await bossLootPage.evaluate(() => window.__nekaApp.session.snapshot().expedition), null);
  assert.ok(await bossLootPage.evaluate(() =>
    window.__nekaApp.session.snapshot().settlementIds.includes('gamepad-menu-boss-loot')));
  report.scenarios.push({
    bossLootDpadUp: 'victory-button',
    dpadNavigationPreservesRun: true,
    heldBDoesNotDodgeOrSettle: true,
    AConfirmsFocusedVictory: true,
  });

  assert.deepEqual(errors, []);
  report.passed = true;
  await writeFile(path.join(evidence, 'acceptance.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  report.passed = false;
  report.failure = error.stack ?? String(error);
  report.failureSnapshot = await pageForFailure?.evaluate(() => window.__nekaFormal?.snapshot()).catch(() => null);
  await writeFile(path.join(evidence, 'acceptance.json'), JSON.stringify(report, null, 2));
  throw error;
} finally {
  await Promise.all(phaseContexts.map(context => context.close()));
  await browser?.close();
  server?.kill();
}
