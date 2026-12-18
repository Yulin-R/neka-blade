import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createInitialSave } from '../src/domain/progression.js';
import { SAVE_KEY } from '../src/domain/save-store.js';
import { startExpedition } from '../src/domain/expedition.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidence = path.resolve(root, process.env.NEKA_EVIDENCE_ROOT ?? 'evidence/touch-controls-20261218');
const report = { suite: 'Mobile touch controls', startedAt: new Date().toISOString(), scenarios: [], errors: [] };
const contexts = new Set();

async function startServer() {
  const probe = createServer();
  await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(0, '127.0.0.1', resolve); });
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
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
    if (child.exitCode !== null) throw new Error('Server failed: ' + output);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  child.kill();
  throw new Error('Server startup timed out: ' + output);
}

async function stopServer(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  await new Promise(resolve => child.once('exit', resolve));
}

async function tap(page, action) {
  const button = page.locator('[data-touch-action="' + action + '"]');
  const box = await button.boundingBox();
  assert.ok(box, 'touch button is visible: ' + action);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

async function hold(page, action, duration = 300) {
  const button = page.locator('[data-touch-action="' + action + '"]');
  const box = await button.boundingBox();
  assert.ok(box, 'touch button is visible: ' + action);
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart',
    touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 }] });
  try { await page.waitForTimeout(duration); }
  finally {
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await session.detach();
  }
}

async function holdUntil(page, action, predicate, argument, timeout = 10000) {
  const button = page.locator('[data-touch-action="' + action + '"]');
  const box = await button.boundingBox();
  assert.ok(box, 'touch button is visible: ' + action);
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart',
    touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 }] });
  try { await page.waitForFunction(predicate, argument, { timeout }); }
  finally {
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await session.detach();
  }
}

async function testSameButtonMultiTouch(page, action) {
  const button = page.locator('[data-touch-action="' + action + '"]');
  const box = await button.boundingBox();
  assert.ok(box, 'touch button is visible: ' + action);
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const session = await page.context().newCDPSession(page);
  const beforeX = await page.evaluate(() => window.__nekaFormal.snapshot().player.x);
  const first = { ...point, id: 11 };
  const second = { x: point.x + 2, y: point.y + 2, id: 12 };
  let released = false;
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first] });
  try {
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first, second] });
    await page.waitForFunction(name => window.__nekaApp.touchInput.isHeld(name), action);
    await page.waitForTimeout(100);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [second] });
    const heldAfterFirstRelease = await page.evaluate(name => window.__nekaApp.touchInput.isHeld(name), action);
    const xAfterFirstRelease = await page.evaluate(() => window.__nekaFormal.snapshot().player.x);
    await page.waitForTimeout(100);
    const xAfterContinued = await page.evaluate(() => window.__nekaFormal.snapshot().player.x);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    released = true;
    await page.waitForFunction(name => !window.__nekaApp.touchInput.isHeld(name), action);
    return { beforeX, heldAfterFirstRelease, xAfterFirstRelease, xAfterContinued,
      heldAfterLastRelease: await page.evaluate(name => window.__nekaApp.touchInput.isHeld(name), action) };
  } finally {
    if (!released) {
      try { await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); } catch {}
    }
    await session.detach();
  }
}

async function waitForIdle(page) {
  await page.waitForFunction(() => {
    const state = window.__nekaFormal.snapshot();
    return state.combat.kind === 'idle' && state.player.grounded && !state.playerCombat.dead;
  });
}

async function installActionObserver(page) {
  await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    window.__touchActionStarts = [];
    const start = scene.actions.start;
    scene.actions.start = function (...args) {
      const result = start.apply(this, args);
      window.__touchActionStarts.push({
        kind: this.action.kind, id: this.action.id, direction: this.action.direction,
        tick: scene.metrics.simulationTicks,
      });
      return result;
    };
  });
}

async function touchAction(page, action, kind = action) {
  await waitForIdle(page);
  const before = await page.evaluate(() => window.__touchActionStarts.length);
  await tap(page, action);
  await page.waitForFunction(({ before, kind }) => window.__touchActionStarts.slice(before)
    .some(action => action.kind === kind), { before, kind });
  return page.evaluate(before => window.__touchActionStarts.slice(before), before);
}

async function inspectLandscape(page) {
  return page.evaluate(() => {
    const controls = document.querySelector('#touch-controls');
    const hud = document.querySelector('#hud-strip');
    const canvas = document.querySelector('#game canvas');
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const camera = scene.cameras.main;
    const logical = window.__nekaApp.game.scale.baseSize;
    const canvasRect = canvas.getBoundingClientRect();
    const hudRect = hud.getBoundingClientRect();
    const controlsRect = controls.getBoundingClientRect();
    const movement = controls.querySelector('.touch-movement').getBoundingClientRect();
    const actions = controls.querySelector('.touch-actions').getBoundingClientRect();
    const body = scene.player.body;
    const worldToClient = (x, y) => ({
      x: canvasRect.left + (camera.x + (x - camera.worldView.x) * camera.zoom) * canvasRect.width / logical.width,
      y: canvasRect.top + (camera.y + (y - camera.worldView.y) * camera.zoom) * canvasRect.height / logical.height,
    });
    const ground = worldToClient(body.center.x, body.bottom);
    const scaleX = camera.zoom * canvasRect.width / logical.width;
    const scaleY = camera.zoom * canvasRect.height / logical.height;
    const character = {
      left: ground.x - 34 * scaleX,
      right: ground.x + 34 * scaleX,
      top: ground.y - 72 * scaleY,
      bottom: ground.y,
    };
    const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    return {
      viewport: { width: innerWidth, height: innerHeight },
      hidden: controls.hidden,
      controls: controlsRect.toJSON(),
      movement: movement.toJSON(),
      actions: actions.toJSON(),
      hud: hudRect.toJSON(),
      hudHeight: hudRect.height,
      canvas: canvasRect.toJSON(),
      keyboardHintsDisplay: getComputedStyle(document.querySelector('.hud-controls')).display,
      sceneHeadingDisplay: getComputedStyle(document.querySelector('.scene-heading')).display,
      character,
      overlapsCharacter: {
        movement: overlaps(character, movement),
        actions: overlaps(character, actions),
      },
      pauseZIndex: getComputedStyle(controls).zIndex,
      overlayZIndex: getComputedStyle(document.querySelector('#expedition-overlay')).zIndex,
    };
  });
}

function createRunSave({ runId, weaponId = 'blade', focus = 0 }) {
  const save = createInitialSave();
  if (weaponId === 'bow') {
    save.profile.discoveredWeapons.push('bow');
    save.profile.unlockedStartingWeapons.push('bow');
  }
  const started = startExpedition(save, {
    runId, difficulty: 'normal', weaponId, resources: { guard: 2, focus, cooldowns: {} },
  });
  assert.equal(started.ok, true, 'the isolated saved-run fixture is valid');
  return started.save;
}

let server;
let browser;
let failure;
try {
  await mkdir(evidence, { recursive: true });
  server = await startServer();
  browser = await chromium.launch({
    headless: process.env.NEKA_TEST_HEADED !== '1',
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}),
  });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true,
  });
  contexts.add(context);
  await context.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
    { key: SAVE_KEY, save: createInitialSave() });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  page.on('pageerror', error => report.errors.push(error.message));
  await page.goto(server.url);
  await page.waitForFunction(() => window.__nekaFormal?.ready
    && window.__nekaFormal.snapshot().scene === 'Camp');
  await page.waitForFunction(() => !document.querySelector('#touch-controls').hidden);
  const layout = await page.evaluate(() => {
    const controls = document.querySelector('#touch-controls');
    const rect = controls.getBoundingClientRect();
    const actions = controls.querySelector('.touch-actions').getBoundingClientRect();
    const movement = controls.querySelector('.touch-movement').getBoundingClientRect();
    return {
      visible: getComputedStyle(controls).display !== 'none',
      controls: rect.toJSON(), actions: actions.toJSON(), movement: movement.toJSON(),
      windowWidth: innerWidth,
    };
  });
  assert.equal(layout.visible, true);
  assert.ok(layout.actions.right <= layout.windowWidth && layout.movement.left >= 0,
    'touch groups fit the narrow portrait viewport: ' + JSON.stringify(layout));
  const campActionVisibility = await page.locator('[data-touch-action]').evaluateAll(buttons =>
    Object.fromEntries(buttons.map(button => [button.dataset.touchAction, button.hidden])));
  assert.deepEqual(campActionVisibility, {
    left: false, right: false, interact: false, pause: true, jump: true,
    light: true, heavy: true, parry: true, dodge: true, characterSkill: true,
  }, 'Camp presents only movement and interaction controls');
  report.campActionVisibility = campActionVisibility;
  await page.screenshot({ path: path.join(evidence, 'mobile-camp-controls.png') });

  const initialX = await page.evaluate(() => window.__nekaFormal.snapshot().player.x);
  await hold(page, 'right');
  await page.waitForFunction(x => window.__nekaFormal.snapshot().player.x > x + 20,
    initialX, { timeout: 2500 });
  const movedX = await page.evaluate(() => window.__nekaFormal.snapshot().player.x);
  assert.ok(movedX > initialX, 'touch direction moves the camp player');
  const multiTouch = await testSameButtonMultiTouch(page, 'right');
  assert.equal(multiTouch.heldAfterFirstRelease, true,
    'one of two same-action fingers releasing does not stop the other');
  assert.ok(multiTouch.xAfterContinued > multiTouch.xAfterFirstRelease,
    'movement continues while the second finger still holds the button');
  assert.equal(multiTouch.heldAfterLastRelease, false, 'the final finger releases the held movement');
  report.multiTouch = multiTouch;
  await holdUntil(page, 'left', () => window.__nekaFormal.snapshot().player.x <= 180);
  await page.waitForFunction(() => window.__nekaFormal.snapshot().nearbyCampNpc === 'lanzhi');
  await tap(page, 'interact');
  await page.waitForFunction(() => window.__nekaApp.activeCampService === 'lanzhi');
  assert.equal(await page.locator('#service-window').evaluate(dialog => dialog.open), true);
  assert.equal(await page.locator('#touch-controls').evaluate(element => element.hidden), true,
    'service window hides movement controls');
  await page.locator('#service-window-close').tap();
  await page.waitForFunction(() => !document.querySelector('#touch-controls').hidden);

  await holdUntil(page, 'right', () => window.__nekaFormal.snapshot().player.x >= 1080);
  await page.waitForFunction(() => window.__nekaFormal.snapshot().nearbyCampNpc === 'loren');
  await tap(page, 'interact');
  await page.waitForFunction(() => window.__nekaApp.activeCampService === 'loren');
  await page.locator('#launch-button').tap();
  await page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().player.grounded);
  await hold(page, 'left', 300);
  await installActionObserver(page);
  const actions = {};
  actions.light = await touchAction(page, 'light', 'light1');
  actions.heavy = await touchAction(page, 'heavy');
  actions.parry = await touchAction(page, 'parry');
  actions.dodge = await touchAction(page, 'dodge');
  await waitForIdle(page);
  const beforeJumps = await page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').metrics.jumps);
  await tap(page, 'jump');
  await page.waitForFunction(before => window.__nekaApp.game.scene.getScene('Expedition').metrics.jumps > before,
    beforeJumps);
  const jumped = await page.evaluate(() => window.__nekaFormal.snapshot());
  assert.equal(jumped.player.grounded, false, 'touch jump leaves the ground');
  await waitForIdle(page);
  await tap(page, 'characterSkill');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().characterSkill.lastFailureReason === 'insufficient_focus');
  report.actions = { actions, jumped: { y: jumped.player.y, grounded: jumped.player.grounded },
    skillFailure: 'insufficient_focus' };
  await tap(page, 'pause');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().paused);
  assert.equal(await page.locator('[data-touch-action="pause"]').getAttribute('aria-label'), '继续游戏');
  await tap(page, 'pause');
  await page.waitForFunction(() => !window.__nekaFormal.snapshot().paused);
  report.scenarios.push('390×844 real touch movement to both camp services, proximity interaction, light/heavy/parry/dodge/jump/skill input, pause, and resume');
  report.environment = { viewport: { width: 390, height: 844 }, layout, initialX, movedX };
  await page.screenshot({ path: path.join(evidence, 'mobile-expedition-controls.png') });

  report.landscape = [];
  for (const viewport of [{ width: 568, height: 320 }, { width: 844, height: 390 }, { width: 932, height: 430 }]) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(150);
    const landscape = await inspectLandscape(page);
    report.landscape.push(landscape);
    assert.equal(landscape.hidden, false, 'phone landscape keeps touch controls reachable: ' + JSON.stringify(landscape));
    assert.ok(landscape.controls.left >= 0 && landscape.controls.right <= viewport.width
      && landscape.controls.top >= 0 && landscape.controls.bottom <= landscape.hud.top,
    'landscape touch controls fit above the HUD: ' + JSON.stringify(landscape));
    assert.ok(landscape.movement.left >= 0 && landscape.actions.right <= viewport.width,
      'landscape movement and action groups fit horizontally');
    assert.ok(landscape.hudHeight <= 100 && landscape.hud.top >= viewport.height - 100,
      'landscape HUD stays within 100px: ' + JSON.stringify(landscape));
    assert.ok(landscape.canvas.height >= viewport.height - 100,
      'the world view retains at least viewport height minus 100px');
    assert.equal(landscape.keyboardHintsDisplay, 'none', 'duplicate keyboard hints are hidden in landscape');
    assert.equal(landscape.sceneHeadingDisplay, 'none', 'decorative scene heading is hidden in landscape');
    assert.equal(landscape.overlapsCharacter.movement, false,
      'movement buttons do not cover the player: ' + JSON.stringify(landscape));
    assert.equal(landscape.overlapsCharacter.actions, false,
      'action buttons do not cover the player: ' + JSON.stringify(landscape));
    if (viewport.width === 568) {
      assert.equal(landscape.pauseZIndex, '20', 'touch pause control layers above the compact overlay');
      const pauseHitTarget = await page.locator('[data-touch-action="pause"]').evaluate(button => {
        const rect = button.getBoundingClientRect();
        return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)?.dataset.touchAction ?? null;
      });
      assert.equal(pauseHitTarget, 'pause', 'compact overlay does not intercept the touch pause button');
      await page.screenshot({ path: path.join(evidence, 'mobile-landscape-568x320-controls.png') });
      await tap(page, 'pause');
      await page.waitForFunction(() => window.__nekaFormal.snapshot().paused);
      assert.equal(await page.locator('[data-touch-action="pause"]').getAttribute('aria-label'), '继续游戏');
      const resumeHitTarget = await page.locator('[data-touch-action="pause"]').evaluate(button => {
        const rect = button.getBoundingClientRect();
        return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)?.dataset.touchAction ?? null;
      });
      assert.equal(resumeHitTarget, 'pause', 'compact pause panel does not intercept the touch resume button');
      await page.screenshot({ path: path.join(evidence, 'mobile-landscape-568x320-paused.png') });
      const menuResumeHitTarget = await page.locator('#resume-button').evaluate(button => {
        const rect = button.getBoundingClientRect();
        return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)?.id ?? null;
      });
      assert.equal(menuResumeHitTarget, 'resume-button', 'the pause panel Resume button stays reachable');
      await page.locator('#resume-button').tap();
      await page.waitForFunction(() => !window.__nekaFormal.snapshot().paused);
      await tap(page, 'pause');
      await page.waitForFunction(() => window.__nekaFormal.snapshot().paused);
      await tap(page, 'pause');
      await page.waitForFunction(() => !window.__nekaFormal.snapshot().paused);
      report.scenarios.push('568×320 landscape touch pause, pause-panel Resume, and touch continue stay reachable');
    }
    await page.screenshot({ path: path.join(evidence, `mobile-landscape-${viewport.width}x${viewport.height}-controls.png`) });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(100);

  await holdUntil(page, 'right', () => window.__nekaFormal.snapshot().enemy.encounterStarted);
  await page.waitForFunction(() => window.__nekaFormal.snapshot().playerCombat.dead,
    null, { timeout: 20000 });
  const downed = await page.evaluate(() => window.__nekaFormal.snapshot());
  assert.ok(downed.combatEvents.some(event => event.type === 'player_hit'),
    'natural enemy attacks cause the down');
  await page.screenshot({ path: path.join(evidence, 'mobile-touch-downed.png') });
  await page.waitForFunction(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return scene.metrics.simulationTicks >= scene.retryReadyTick;
  });
  await tap(page, 'jump');
  await page.waitForFunction(() => {
    const state = window.__nekaFormal.snapshot();
    return state.reviveCount === 1 && !state.playerCombat.dead;
  });
  const revived = await page.evaluate(() => window.__nekaFormal.snapshot());
  report.revive = { downedGuard: downed.playerCombat.guard, downedRevivesRemaining: downed.revivesRemaining,
    reviveCount: revived.reviveCount, revivedGuard: revived.playerCombat.guard,
    hitEvents: downed.combatEvents.filter(event => event.type === 'player_hit'),
    events: revived.combatEvents.filter(event => ['player_downed', 'revive'].includes(event.type)) };
  await page.screenshot({ path: path.join(evidence, 'mobile-touch-revived.png') });
  report.scenarios.push('natural enemy damage downs the player, then touch jump triggers the real quick-revive route');
  assert.deepEqual(report.errors, []);
  await context.close();
  contexts.delete(context);

  const skillContext = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true,
  });
  contexts.add(skillContext);
  await skillContext.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
    { key: SAVE_KEY, save: createRunSave({ runId: 'touch-skill-focus-fixture', focus: 100 }) });
  const skillPage = await skillContext.newPage();
  skillPage.setDefaultTimeout(7000);
  skillPage.on('pageerror', error => report.errors.push(error.message));
  await skillPage.goto(server.url);
  await skillPage.waitForFunction(() => window.__nekaFormal?.ready
    && window.__nekaFormal.snapshot().activeCampService === 'saved-run');
  await skillPage.locator('#continue-button').tap();
  await skillPage.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition');
  await waitForIdle(skillPage);
  const focusBeforeSkill = await skillPage.evaluate(() => window.__nekaFormal.snapshot().liveResources.focus);
  assert.equal(focusBeforeSkill, 100, 'skill fixture starts with sufficient focus');
  await tap(skillPage, 'characterSkill');
  await skillPage.waitForFunction(() => window.__nekaFormal.snapshot().characterSkill.lastCast?.skillId === 'wind-step');
  const skillAfterCast = await skillPage.evaluate(() => window.__nekaFormal.snapshot());
  assert.equal(skillAfterCast.liveResources.focus, 75, 'touch skill spends its real focus cost');
  assert.equal(skillAfterCast.characterSkill.activeEffect?.skillId, 'wind-step',
    'touch skill starts its real in-game effect');
  report.skillFixture = { initialFocus: focusBeforeSkill, remainingFocus: skillAfterCast.liveResources.focus,
    skill: skillAfterCast.characterSkill.lastCast, fixtureNote: '100 focus is seeded in the saved run; the cast itself uses real touch input.' };
  report.scenarios.push('real touch casts the active skill from a saved-run fixture with sufficient focus');
  await skillContext.close();
  contexts.delete(skillContext);

  const bowContext = await browser.newContext({
    viewport: { width: 568, height: 320 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true,
  });
  contexts.add(bowContext);
  await bowContext.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
    { key: SAVE_KEY, save: createRunSave({ runId: 'touch-bow-unlock-fixture', weaponId: 'bow' }) });
  const bowPage = await bowContext.newPage();
  bowPage.setDefaultTimeout(7000);
  bowPage.on('pageerror', error => report.errors.push(error.message));
  await bowPage.goto(server.url);
  await bowPage.waitForFunction(() => window.__nekaFormal?.ready
    && window.__nekaFormal.snapshot().activeCampService === 'saved-run');
  await bowPage.locator('#continue-button').tap();
  await bowPage.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition');
  await waitForIdle(bowPage);
  await installActionObserver(bowPage);
  const canvas = bowPage.locator('#game canvas');
  const bowInputDiagnostics = await bowPage.evaluate(() => {
    const canvasElement = document.querySelector('#game canvas');
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const counts = { canvasPointerDown: 0, canvasTouchStart: 0, canvasPointerLeave: [], scenePointerDown: 0,
      scenePointerMove: 0, lastScenePointer: null };
    window.__bowInputDiagnostics = counts;
    canvasElement.addEventListener('pointerdown', () => counts.canvasPointerDown++, true);
    canvasElement.addEventListener('touchstart', () => counts.canvasTouchStart++, true);
    canvasElement.addEventListener('pointerleave', event => counts.canvasPointerLeave.push(event.pointerType), true);
    scene.input.on(Phaser.Input.Events.POINTER_DOWN, pointer => {
      counts.scenePointerDown++;
      counts.lastScenePointer = { x: pointer.x, y: pointer.y, worldX: pointer.worldX, worldY: pointer.worldY,
        id: pointer.id, button: pointer.button, wasTouch: pointer.wasTouch, pointerType: pointer.event?.pointerType ?? null };
    });
    scene.input.on(Phaser.Input.Events.POINTER_MOVE, pointer => {
      counts.scenePointerMove++;
      counts.lastScenePointer = { x: pointer.x, y: pointer.y, worldX: pointer.worldX, worldY: pointer.worldY,
        id: pointer.id, button: pointer.button, wasTouch: pointer.wasTouch, pointerType: pointer.event?.pointerType ?? null };
    });
    const rect = canvasElement.getBoundingClientRect();
    return {
      touchManagerPresent: Boolean(window.__nekaApp.game.input.touch),
      touchManagerEnabled: window.__nekaApp.game.input.touch?.enabled ?? false,
      canvasRect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    };
  });
  const bowAimShots = [];
  for (const point of [{ x: 150, y: 20 }, { x: 150, y: 210 }]) {
    await waitForIdle(bowPage);
    const canvasTarget = await bowPage.evaluate(({ x, y }) =>
      document.elementFromPoint(x, y) === document.querySelector('#game canvas'), point);
    assert.equal(canvasTarget, true, 'touch aim point reaches the game canvas without DOM interception');
    const beforeProjectiles = await bowPage.evaluate(() =>
      window.__nekaFormal.snapshot().combatEvents.filter(event => event.type === 'player_projectile').length);
    await bowPage.touchscreen.tap(point.x, point.y);
    await bowPage.waitForFunction(before => window.__nekaFormal.snapshot().combatEvents
      .filter(event => event.type === 'player_projectile').length > before, beforeProjectiles);
    const shot = await bowPage.evaluate(() => window.__nekaFormal.snapshot().combatEvents
      .filter(event => event.type === 'player_projectile').at(-1));
    const aimingState = await bowPage.evaluate(() => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      const pointer = scene.input.activePointer;
      return { pointerAim: scene.pointerAim, origin: scene.projectileOrigin(),
        activePointer: { x: pointer.x, y: pointer.y, worldX: pointer.worldX, worldY: pointer.worldY,
          id: pointer.id, button: pointer.button, wasTouch: pointer.wasTouch, pointerType: pointer.event?.pointerType ?? null },
        inputEvents: { ...window.__bowInputDiagnostics },
        computedAngle: scene.currentAimAngle() };
    });
    bowAimShots.push({ point, angle: shot.angle, tick: shot.tick, bowInputDiagnostics, aimingState });
  }
  report.bowAim = { weaponId: 'bow', shots: bowAimShots,
    fixtureNote: 'the starting bow is unlocked in the saved-run fixture; both aiming touches and shots are real.' };
  assert.ok(Math.abs(bowAimShots[0].angle - bowAimShots[1].angle) > 0.3,
    'touching different canvas positions changes the real bow aim: ' + JSON.stringify(bowAimShots));
  report.scenarios.push('real touch canvas aiming fires bow projectiles in distinct directions');
  assert.deepEqual(report.errors, []);
  await bowContext.close();
  contexts.delete(bowContext);

  const desktop = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  contexts.add(desktop);
  await desktop.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
    { key: SAVE_KEY, save: createInitialSave() });
  const desktopPage = await desktop.newPage();
  await desktopPage.goto(server.url);
  await desktopPage.waitForFunction(() => window.__nekaFormal?.ready
    && window.__nekaFormal.snapshot().scene === 'Camp');
  assert.equal(await desktopPage.locator('#touch-controls').evaluate(element => element.hidden), true,
    'desktop retains keyboard and mouse controls without touch overlay');
  report.scenarios.push('desktop viewport keeps touch overlay hidden');
  await desktop.close();
  contexts.delete(desktop);
} catch (error) {
  failure = error;
  report.failure = { message: error.message, stack: error.stack };
} finally {
  for (const context of contexts) {
    try { await context.close(); } catch (error) { failure ??= error; }
  }
  if (browser) { try { await browser.close(); } catch (error) { failure ??= error; } }
  if (server) { try { await stopServer(server.child); } catch (error) { failure ??= error; } }
  report.passed = !failure;
  report.finishedAt = new Date().toISOString();
  await writeFile(path.join(evidence, 'acceptance.json'), JSON.stringify(report, null, 2) + '\n');
}

if (failure) {
  console.error('Touch controls acceptance failed: ' + failure.message);
  process.exitCode = 1;
} else {
  console.log('Touch controls acceptance passed: camp, expedition, pause, and desktop visibility.');
  console.log('Evidence: ' + path.relative(root, evidence));
}
