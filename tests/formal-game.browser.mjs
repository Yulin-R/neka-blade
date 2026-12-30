import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createInitialSave } from '../src/domain/progression.js';
import { openCampService } from './helpers/camp-service.mjs';
import { moveMouseToWorldPoint } from './helpers/browser-coordinates.mjs';
import { resumeSavedRun } from './helpers/resume-saved-run.mjs';

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(testDirectory, '..');
const evidenceDirectory = path.join(
  process.env.NEKA_EVIDENCE_ROOT ? path.resolve(process.env.NEKA_EVIDENCE_ROOT) : path.join(projectRoot, 'evidence', 'dev-loop-20261211'),
  process.env.NEKA_EVIDENCE_ROOT ? 't03-formal-app' : 't03-multi-enemy',
);

async function availablePort() {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  const { port } = probe.address();
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  return port;
}

async function startServer() {
  const port = await availablePort();
  const server = spawn(process.execPath, [path.join(projectRoot, 'server.mjs')], {
    cwd: projectRoot,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  server.stdout.setEncoding('utf8');
  server.stderr.setEncoding('utf8');
  server.stdout.on('data', chunk => { output += chunk; });
  server.stderr.on('data', chunk => { output += chunk; });
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (output.includes('http://127.0.0.1:' + port)) return { server, url: 'http://127.0.0.1:' + port };
    if (server.exitCode !== null) throw new Error('Formal app server exited before listening: ' + output);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  server.kill();
  throw new Error('Formal app server did not start in time: ' + output);
}

async function installCombatObservation(page) {
  await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const tick = scene.tick;
    const advance = scene.clock.advance;
    const compactContacts = () => scene.contactEffects.map(effect => ({
      kind: effect.kind,
      tick: effect.tick,
      x: effect.x,
      y: effect.y,
      sourceSide: effect.sourceSide,
    }));
    const observation = window.__combatObservation = { held: false, target: null, match: null, samples: [], input: null };
    const capture = (combat, event = null) => ({
      tick: scene.metrics.simulationTicks,
      ...combat,
      event,
      snapshot: window.__nekaFormal.snapshot(),
      playerTintUntil: scene.playerTintUntil,
      playerHitDirection: scene.playerHitDirection,
      contactEffects: compactContacts(),
    });

    // Polling once per render can miss a whole active window. Observe real ticks,
    // then hold the matched tick for screenshots and the next keyboard input.
    scene.tick = function (...args) {
      if (observation.held) return;

      const result = tick.apply(this, args);
      const combat = { ...this.lastAction };
      const snapshot = window.__nekaFormal.snapshot();
      observation.samples.push({
        tick: this.metrics.simulationTicks,
        ...combat,
        playerTintUntil: this.playerTintUntil,
        playerHitDirection: this.playerHitDirection,
        contactEffects: compactContacts(),
        events: snapshot.combatEvents.slice(-4),
      });

      // Keep the triggering action as well as the latest ticks if a wait fails.
      if (observation.samples.length > 300) observation.samples.splice(150, 1);

      const target = observation.target;
      const actionMatch = target
        && target.kind === combat.kind
        && (!target.flag || combat[target.flag] === true)
        && (target.minFrame === undefined || combat.frame >= target.minFrame);
      const eventMatch = target?.eventType && snapshot.combatEvents.find(event => event.type === target.eventType
        && event.tick > (target.afterTick ?? -Infinity)
        && Object.entries(target.eventFields ?? {}).every(([key, value]) => event[key] === value));
      const tickMatch = target?.minTick !== undefined
        && this.metrics.simulationTicks >= target.minTick
        && (!target.playerTintCleared || this.playerTintUntil === 0);

      if (actionMatch || eventMatch || tickMatch) {
        observation.match = capture(combat, eventMatch ?? null);
        observation.held = true;
      }
      return result;
    };

    // Exercise the maximum catch-up batch that reproduces the missed active window.
    scene.clock.advance = function (_delta, step) {
      return advance.call(this, this.stepMilliseconds * this.maxCatchUpSteps, step);
    };
    observation.restore = () => { scene.tick = tick; scene.clock.advance = advance; };
  });
}

async function observeCombat(page, expected, key) {
  await page.evaluate(target => {
    window.__combatObservation.target = target;
    window.__combatObservation.match = null;
    window.__combatObservation.held = true;
  }, expected);
  if (key) await page.keyboard.press(key);
  await page.evaluate(() => { window.__combatObservation.held = false; });
  await page.waitForFunction(() => window.__combatObservation.match !== null);
  return page.evaluate(() => window.__combatObservation.match);
}

let server;
let browser;
try {
  const started = await startServer();
  server = started.server;
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  browser = await chromium.launch({
    headless: process.env.NEKA_TEST_HEADED !== '1',
    slowMo: Number(process.env.NEKA_TEST_SLOW_MO_MS ?? 0),
    ...(executablePath ? { executablePath } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  const response = await page.goto(started.url);
  assert.equal(response.status(), 200);
  assert.equal(await page.title(), 'Neka Blade | 守望营地');
  for (const path of ['/TODO.md', '/STATUS.md', '/AGENTS.md', '/.gitignore', '/package.json', '/tests/formal-game.browser.mjs', '/docs/PHASER_MIGRATION.md', '/evidence/dev-loop-20261211/t03-formal-app.json', '/demo/index.html', '/art/forest-court/README.md']) {
    assert.equal((await page.request.get(started.url + path)).status(), 404, path + ' must remain private to the workspace');
  }
  await page.waitForFunction(() => window.__nekaFormal?.ready === true);
  assert.equal((await page.request.get(started.url + '/src/domain/player-movement.js')).status(), 200);
  assert.equal(await page.evaluate(() => window.__nekaFormal.phaserVersion), '4.2.1');
  assert.equal(await page.evaluate(() => window.__nekaFormal.snapshot().scene), 'Camp');
  assert.deepEqual(await page.evaluate(() => window.__nekaApp.game.scene.getScenes(true).map(scene => scene.scene.key)), ['Camp']);
  const canvasMetrics = await page.evaluate(() => {
    const canvas = document.querySelector('#game canvas');
    const baseSize = window.__nekaApp.game.scale.baseSize;
    return {
      backing: [canvas.width, canvas.height],
      expectedBacking: [baseSize.width, baseSize.height],
    };
  });
  assert.deepEqual(canvasMetrics.backing, canvasMetrics.expectedBacking,
    'the canvas backing store follows the responsive Phaser base size');
  await mkdir(evidenceDirectory, { recursive: true });
  await page.screenshot({ path: path.join(evidenceDirectory, 't03-actions-camp.png'), fullPage: true });

  await openCampService(page, 'loren');
  await page.getByRole('button', { name: '出征' }).click();
  await page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().phase === 'combat');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().player.grounded === true);
  const initial = await page.evaluate(() => window.__nekaFormal.snapshot());
  assert.deepEqual(await page.evaluate(() => window.__nekaApp.game.scene.getScenes(true).map(scene => scene.scene.key)), ['Expedition']);
  assert.equal(initial.roomNumber, 1);
  assert.equal(initial.weaponId, 'blade');
  assert.deepEqual(initial.enemies.map(enemy => [enemy.id, enemy.type, enemy.lane, enemy.x, enemy.y]), [
    ['pursuer-a', 'pursuer', 'melee', 230, 454],
    ['pursuer-b', 'pursuer', 'melee', 450, 454],
    ['crossbow-a', 'crossbowman', 'ranged', 820, 422],
  ], 'R1 starts with the documented two pursuers and one crossbowman');
  assert.equal(await page.locator('#field-panel').isVisible(), false,
    'combat keeps persistent weapon and skill status in the bottom HUD');
  assert.equal(await page.locator('#run-message').textContent(), '读预警 · 闪避或招架 · 抓住收招。',
    'the single expedition summary gives a concise combat reminder');
  assert.equal(await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return Boolean(scene.hudBackground || scene.hudInstruction || scene.hudRoom);
  }), false, 'expedition does not draw duplicate persistent canvas headers');
  assert.deepEqual(await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return scene.enemies.map(enemy => Boolean(scene.solid.getTileAtWorldXY(enemy.state.x, enemy.state.y + 30)?.collides));
  }), [true, true, true], 'each R1 enemy starts over a colliding floor tile');
  await page.screenshot({ path: path.join(evidenceDirectory, 't03-actions-expedition.png'), fullPage: true });

  // Move away from the encounter: a slow render can overshoot a rightward
  // movement poll into aggro range and let an enemy interrupt the action checks.
  await page.keyboard.down('ArrowLeft');
  await page.waitForFunction(x => window.__nekaFormal.snapshot().player.x < x - 24, initial.player.x);
  await page.keyboard.up('ArrowLeft');
  const moved = await page.evaluate(() => window.__nekaFormal.snapshot());
  assert.ok(moved.player.x < initial.player.x - 24);
  await page.keyboard.press('Space');
  await page.waitForFunction(y => window.__nekaFormal.snapshot().player.y < y - 12, moved.player.y);
  const jumped = await page.evaluate(() => window.__nekaFormal.snapshot());
  assert.ok(jumped.player.y < moved.player.y - 12);
  await page.waitForFunction(() => window.__nekaFormal.snapshot().player.grounded);
  const actionStart = await page.evaluate(() => window.__nekaFormal.snapshot());
  assert.equal(actionStart.enemy.encounterStarted, false, 'action timing checks start outside enemy aggro range');
  assert.equal(actionStart.playerCombat.guard, initial.playerCombat.guard);
  await installCombatObservation(page);
  let lightAction;
  let dodgeAction;
  let actionSamples;
  let actionEnd;
  try {
    lightAction = await observeCombat(page, { kind: 'light1', flag: 'active' }, 'j');
    assert.equal(lightAction.kind, 'light1');
    assert.equal(lightAction.active, true);
    assert.equal(lightAction.movementScale, 0.6);
    await page.screenshot({ path: path.join(evidenceDirectory, 't03-actions-combat.png'), fullPage: true });
    const cancelAction = await observeCombat(page, { kind: 'light1', minFrame: 12 });
    dodgeAction = await observeCombat(page, { kind: 'dodge', flag: 'invulnerable' }, 'Shift');
    assert.equal(dodgeAction.invulnerable, true);
    assert.notEqual(dodgeAction.id, cancelAction.id);
    assert.equal(dodgeAction.tick, cancelAction.tick + 1, 'dodge cancels light1 on the next simulation tick');
    await observeCombat(page, { kind: 'idle' });
    const parryAction = await observeCombat(page, { kind: 'parry', flag: 'parryActive' }, 'q');
    assert.equal(parryAction.parryActive, true);
    actionSamples = await page.evaluate(() => window.__combatObservation.samples);
    actionEnd = await page.evaluate(() => window.__nekaFormal.snapshot());
    assert.equal(actionEnd.enemy.encounterStarted, false, 'isolated action checks never activate the encounter');
    assert.equal(actionEnd.playerCombat.guard, actionStart.playerCombat.guard);
    assert.equal(actionEnd.combatEvents.some(event => event.type === 'player_hit'), false);
  } finally {
    await page.evaluate(() => window.__combatObservation.restore());
  }
  await page.keyboard.press('p');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().paused === true);
  assert.equal(await page.evaluate(() => window.__nekaApp.pauseReason), 'manual');
  assert.deepEqual(await page.evaluate(() => window.__nekaApp.game.scene.getScenes(true).map(scene => scene.scene.key)), ['Pause']);
  assert.equal(await page.evaluate(() => window.__nekaApp.game.scene.isPaused('Expedition')), true);
  const pausedTick = await page.evaluate(() => window.__nekaFormal.snapshot().simulationTicks);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => {
    const canvas = document.querySelector('#game canvas').getBoundingClientRect();
    const game = document.querySelector('#game').getBoundingClientRect();
    const hud = document.querySelector('#hud-strip').getBoundingClientRect();
    const overlay = window.__nekaApp.game.scene.getScene('Pause').overlay;
    return Math.abs(canvas.width - game.width) <= 1
      && Math.abs(canvas.height - game.height) <= 1
      && Math.abs(hud.y - canvas.bottom) <= 1
      && overlay.width === game.width
      && overlay.height === game.height;
  });
  const responsivePause = await page.evaluate(() => ({
    paused: window.__nekaFormal.snapshot().paused,
    canvas: document.querySelector('#game canvas').getBoundingClientRect().toJSON(),
    overlay: {
      x: window.__nekaApp.game.scene.getScene('Pause').overlay.x,
      y: window.__nekaApp.game.scene.getScene('Pause').overlay.y,
      width: window.__nekaApp.game.scene.getScene('Pause').overlay.width,
      height: window.__nekaApp.game.scene.getScene('Pause').overlay.height,
    },
  }));
  assert.equal(responsivePause.paused, true, 'resizing during pause does not resume combat');
  await page.screenshot({ path: path.join(evidenceDirectory, 't03-pause-responsive-390x844.png'), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForFunction(() => {
    const canvas = document.querySelector('#game canvas').getBoundingClientRect();
    const game = document.querySelector('#game').getBoundingClientRect();
    const hud = document.querySelector('#hud-strip').getBoundingClientRect();
    return Math.abs(canvas.width - game.width) <= 1
      && Math.abs(canvas.height - game.height) <= 1
      && Math.abs(hud.y - canvas.bottom) <= 1;
  });
  await page.evaluate(() => { window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus')); });
  assert.equal(await page.evaluate(() => window.__nekaFormal.snapshot().paused), true, 'focus return must not resume a manual pause');
  await page.waitForTimeout(120);
  assert.equal(await page.evaluate(() => window.__nekaFormal.snapshot().simulationTicks), pausedTick);
  await page.getByRole('button', { name: '继续' }).click();
  await page.waitForFunction(tick => !window.__nekaFormal.snapshot().paused && window.__nekaFormal.snapshot().simulationTicks > tick, pausedTick);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForFunction(() => window.__nekaFormal.snapshot().paused && window.__nekaApp.pauseReason === 'focus');
  const focusPausedTick = await page.evaluate(() => window.__nekaFormal.snapshot().simulationTicks);
  await page.waitForTimeout(120);
  assert.equal(await page.evaluate(() => window.__nekaFormal.snapshot().simulationTicks), focusPausedTick, 'simulation must stay stopped while focus-paused');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForFunction(tick => !window.__nekaFormal.snapshot().paused && window.__nekaFormal.snapshot().simulationTicks > tick, focusPausedTick);
  const pauseResumeScenes = await page.evaluate(() => ({
    running: window.__nekaApp.game.scene.getScenes(true).map(scene => scene.scene.key),
    focusPauseAutomaticallyResumed: !window.__nekaFormal.snapshot().paused,
  }));
  assert.deepEqual(pauseResumeScenes.running, ['Expedition']);
  await page.reload();
  await resumeSavedRun(page);
  await page.waitForFunction(() => window.__nekaFormal.snapshot().player.grounded === true);
  const recovered = await page.evaluate(() => window.__nekaFormal.snapshot());
  assert.equal(recovered.phase, 'combat');
  assert.equal(recovered.roomNumber, 1);
  assert.equal(recovered.weaponId, 'blade');
  assert.deepEqual(await page.evaluate(() => window.__nekaApp.game.scene.getScenes(true).map(scene => scene.scene.key)), ['Expedition']);
  const inspectExpeditionHud = () => page.evaluate(() => {
    const button = document.querySelector('#pause-button');
    const rect = button.getBoundingClientRect();
    const canvas = document.querySelector('#game canvas');
    const canvasRect = canvas.getBoundingClientRect();
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const camera = scene.cameras.main;
    const scaleX = canvasRect.width / camera.width;
    const scaleY = canvasRect.height / camera.height;
    let platformOverlapCount = 0;
    scene.oneWay.forEachTile(tile => {
      if (tile.index < 0) return;
      const left = canvasRect.left + (camera.x + (tile.pixelX - camera.worldView.x) * camera.zoom) * scaleX;
      const top = canvasRect.top + (camera.y + (tile.pixelY - camera.worldView.y) * camera.zoom) * scaleY;
      const right = left + tile.width * camera.zoom * scaleX;
      const bottom = top + tile.height * camera.zoom * scaleY;
      if (left < rect.right && right > rect.left && top < rect.bottom && bottom > rect.top) {
        platformOverlapCount += 1;
      }
    });
    const centerTarget = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return {
      pauseVisible: !button.hidden,
      pauseReachable: centerTarget?.closest('button')?.id === 'pause-button',
      pauseBounds: rect.toJSON(),
      headingBounds: document.querySelector('.scene-heading').getBoundingClientRect().toJSON(),
      platformOverlapCount,
      abandonVisible: document.querySelector('#abandon-button').getClientRects().length > 0,
    };
  });
  await page.screenshot({ path: path.join(evidenceDirectory, 'expedition-hud-1280x720.png'), fullPage: true });
  const desktopHud = await inspectExpeditionHud();
  assert.equal(desktopHud.pauseVisible, true);
  assert.equal(desktopHud.pauseReachable, true);
  assert.equal(desktopHud.abandonVisible, false, 'abandon only appears inside the paused menu');
  assert.equal(desktopHud.platformOverlapCount, 0, 'the live pause control does not cover a platform tile');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => {
    const button = document.querySelector('#pause-button').getBoundingClientRect();
    const canvas = document.querySelector('#game canvas').getBoundingClientRect();
    return canvas.width === 390 && button.width > 0 && button.bottom <= 120;
  });
  const mobileHud = await inspectExpeditionHud();
  assert.equal(mobileHud.pauseReachable, true);
  assert.equal(mobileHud.platformOverlapCount, 0, 'the narrow live pause control does not cover a platform tile');
  await page.screenshot({ path: path.join(evidenceDirectory, 'expedition-hud-390x844.png'), fullPage: true });
  await page.locator('#pause-button').click();
  await page.waitForFunction(() => window.__nekaFormal.snapshot().paused === true);
  assert.equal(await page.getByRole('button', { name: '放弃并回营' }).isVisible(), true,
    'return-to-camp is available after pausing');
  await page.screenshot({ path: path.join(evidenceDirectory, 'expedition-pause-390x844.png'), fullPage: true });
  let abandonConfirmation;
  page.once('dialog', dialog => {
    abandonConfirmation = dialog.message();
    dialog.accept();
  });
  await page.locator('#abandon-button').click();
  await page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Camp'
    && window.__nekaApp.session.snapshot().expedition === null);
  assert.equal(abandonConfirmation, '放弃本趟并回到营地？本趟经验会结算，未带回材料按失败规则损失。');
  assert.deepEqual(pageErrors, []);

  const retryContext = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const retryPage = await retryContext.newPage();
  const retryErrors = [];
  let failedAssetRequests = 0;
  let allowAssetRetry = false;
  retryPage.on('pageerror', error => retryErrors.push(error.message));
  await retryPage.route('**/art/forest-court/assets/terrain-baked.png', route => {
    if (allowAssetRetry) return route.continue();
    failedAssetRequests += 1;
    return route.abort('failed');
  });
  await retryPage.goto(started.url);
  await retryPage.waitForFunction(() => document.querySelector('#save-error')?.hidden === false);
  assert.equal(await retryPage.locator('#save-error h2').textContent(), '场景素材暂不可用');
  assert.equal(await retryPage.locator('#error-message').textContent(), '场景素材加载失败。存档未变更，请重试。');
  await retryPage.screenshot({ path: path.join(evidenceDirectory, 't03-actions-resource-retry.png'), fullPage: true });
  allowAssetRetry = true;
  await retryPage.getByRole('button', { name: '重新加载素材' }).click();
  await retryPage.waitForFunction(() => window.__nekaFormal?.ready === true && window.__nekaFormal.snapshot().scene === 'Camp');
  assert.ok(failedAssetRequests >= 1);
  assert.deepEqual(await retryPage.evaluate(() => window.__nekaApp.game.scene.getScenes(true).map(scene => scene.scene.key)), ['Camp']);
  assert.deepEqual(retryErrors, []);
  await retryContext.close();

  const bowSave = createInitialSave();
  bowSave.profile.discoveredWeapons.push('bow');
  bowSave.profile.unlockedStartingWeapons.push('bow');
  const bowContext = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await bowContext.addInitScript(save => localStorage.setItem('neka-blade-save-v1', JSON.stringify(save)), bowSave);
  const bowPage = await bowContext.newPage();
  await bowPage.goto(started.url);
  await bowPage.waitForFunction(() => window.__nekaFormal?.ready === true);
  await openCampService(bowPage, 'loren');
  await bowPage.locator('input[name="weapon"][value="bow"]').check();
  await bowPage.getByRole('button', { name: '出征' }).click();
  await bowPage.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition');
  await bowPage.waitForFunction(() => window.__nekaFormal.snapshot().player.grounded);
  const bowStart = await bowPage.evaluate(() => window.__nekaFormal.snapshot());
  await bowPage.keyboard.down('ArrowLeft');
  await bowPage.waitForFunction(tick => window.__nekaFormal.snapshot().simulationTicks >= tick + 3, bowStart.simulationTicks);
  await bowPage.keyboard.up('ArrowLeft');
  const previousKeyboardLeftAttackId = await bowPage.evaluate(() => window.__nekaFormal.snapshot().combatEvents.filter(event => event.type === 'player_projectile').at(-1)?.attackId ?? null);
  await bowPage.keyboard.press('j');
  await bowPage.waitForFunction(previousAttackId => {
    const shots = window.__nekaFormal.snapshot().combatEvents.filter(event => event.type === 'player_projectile');
    return Boolean(shots.at(-1)?.attackId) && shots.at(-1).attackId !== previousAttackId;
  }, previousKeyboardLeftAttackId);
  const keyboardLeftShot = await bowPage.evaluate(() => window.__nekaFormal.snapshot().combatEvents.filter(event => event.type === 'player_projectile').at(-1));
  const keyboardLeftAttackId = keyboardLeftShot.attackId;
  assert.ok(Math.cos(keyboardLeftShot.angle) < -0.99, 'keyboard left movement sets the bow facing, which persists after releasing movement');
  await bowPage.waitForFunction(() => window.__nekaFormal.snapshot().projectiles.length === 0);
  await bowPage.waitForFunction(() => window.__nekaFormal.snapshot().combat.kind === 'idle');

  const bowPlayer = await bowPage.evaluate(() => window.__nekaFormal.snapshot().player);
  const leftTarget = { x: Math.max(24, bowPlayer.x - 40), y: bowPlayer.y - 100 };
  await moveMouseToWorldPoint(bowPage, 'Expedition', leftTarget);
  const mouseAim = await bowPage.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return { pointerAim: scene.pointerAim, origin: scene.projectileOrigin(), angle: scene.currentAimAngle() };
  });
  assert.ok(mouseAim.pointerAim.x < mouseAim.origin.x, 'mouse target is left of the bow origin');
  assert.ok(Math.cos(mouseAim.angle) < 0, 'mouse world aim angle points left before firing');
  await bowPage.keyboard.press('j');
  await bowPage.waitForFunction(attackId => {
    const shots = window.__nekaFormal.snapshot().combatEvents.filter(event => event.type === 'player_projectile');
    return shots.at(-1)?.attackId !== attackId;
  }, keyboardLeftAttackId);
  const mouseLeftShot = await bowPage.evaluate(() => window.__nekaFormal.snapshot());
  const expectedLeftAngle = Math.atan2(mouseAim.pointerAim.y - mouseAim.origin.y, mouseAim.pointerAim.x - mouseAim.origin.x);
  const mouseLeftEvent = mouseLeftShot.combatEvents.filter(event => event.type === 'player_projectile').at(-1);
  assert.ok(Math.abs(mouseLeftEvent.angle - expectedLeftAngle) < 0.03,
    'the bow follows the mouse world position to the left on its firing tick: ' + JSON.stringify({ actual: mouseLeftEvent.angle, expected: expectedLeftAngle, mouseAim, player: mouseLeftShot.player, combat: mouseLeftShot.combat }));
  assert.ok(Math.cos(mouseLeftEvent.angle) < 0, 'mouse aiming left fires a leftward projectile');
  await bowPage.waitForFunction(() => window.__nekaFormal.snapshot().projectiles.length === 0);
  assert.equal(mouseLeftShot.attackArcVisible, false, 'ranged fire must not show the melee swing arc');
  await bowPage.waitForFunction(() => window.__nekaFormal.snapshot().combat.kind === 'idle');

  await bowPage.waitForFunction(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return Math.abs(scene.player.body.velocity.x) < 0.1;
  });
  const rightOrigin = await bowPage.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').projectileOrigin());
  const rightTarget = { x: rightOrigin.x + 40, y: rightOrigin.y - 100 };
  await moveMouseToWorldPoint(bowPage, 'Expedition', rightTarget);
  const rightAim = await bowPage.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return { pointerAim: scene.pointerAim, origin: scene.projectileOrigin(), angle: scene.currentAimAngle() };
  });
  assert.ok(rightAim.pointerAim.x > rightAim.origin.x, 'mouse target is right of the bow origin');
  await bowPage.keyboard.press('j');
  await bowPage.waitForFunction(attackId => {
    const shots = window.__nekaFormal.snapshot().combatEvents.filter(event => event.type === 'player_projectile');
    if (shots.at(-1)?.attackId === attackId) return false;
    window.__nekaApp.game.loop.sleep();
    return true;
  }, mouseLeftEvent.attackId);
  const bowShot = await bowPage.evaluate(() => window.__nekaFormal.snapshot());
  const bowShotEvent = bowShot.combatEvents.filter(event => event.type === 'player_projectile').at(-1);
  const expectedBowAngle = rightAim.angle;
  assert.ok(Math.abs(bowShotEvent.angle - expectedBowAngle) < 0.03,
    'the bow follows the mouse world position to the right on its firing tick: ' + JSON.stringify({ actual: bowShotEvent.angle, expected: expectedBowAngle, rightAim, rightOrigin }));
  assert.equal(bowShot.attackArcVisible, false, 'ranged fire must not show the melee swing arc');
  await bowPage.screenshot({ path: path.join(evidenceDirectory, 't03-actions-bow-shot.png'), fullPage: true });
  await bowContext.close();

  const combatEvidence = {};
  const startCombatRun = async weaponId => {
    const combatContext = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    if (weaponId === 'bow') {
      const save = createInitialSave();
      save.profile.discoveredWeapons.push('bow');
      save.profile.unlockedStartingWeapons.push('bow');
      await combatContext.addInitScript(initialSave => localStorage.setItem('neka-blade-save-v1', JSON.stringify(initialSave)), save);
    }
    const combatPage = await combatContext.newPage();
    const errors = [];
    combatPage.on('pageerror', error => errors.push(error.message));
    combatPage.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await combatPage.goto(started.url);
    await combatPage.waitForFunction(() => window.__nekaFormal?.ready === true);
    await openCampService(combatPage, 'loren');
    if (weaponId === 'bow') await combatPage.locator('input[name="weapon"][value="bow"]').check();
    await combatPage.getByRole('button', { name: '出征' }).click();
    await combatPage.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition');
    await combatPage.waitForFunction(() => window.__nekaFormal.snapshot().player.grounded);
    return { combatContext, combatPage, errors };
  };

  const bladeRun = await startCombatRun('blade');
  const bladePage = bladeRun.combatPage;
  await bladePage.bringToFront();
  await installCombatObservation(bladePage);
  await bladePage.keyboard.down('ArrowRight');
  await bladePage.waitForFunction(() => window.__nekaFormal.snapshot().enemy.encounterStarted);
  await bladePage.keyboard.up('ArrowRight');
  await bladePage.waitForFunction(() => window.__nekaFormal.snapshot().enemy.phase === 'telegraph', null, { timeout: 5000 });
  // Process Q at the encounter boundary so browser frame throttling cannot skip the parry window.
  await bladePage.keyboard.down('q');
  try {
    await bladePage.evaluate(() => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      const enemy = scene.enemies.find(item => item.state.enemyId === 'pursuer-a');
      enemy.state = { ...enemy.state, x: scene.player.body.center.x + 40, y: scene.player.body.center.y, phaseTick: 22, direction: -1 };
      scene.tick(0);
      scene.tick(0);
    });
  } finally {
    await bladePage.keyboard.up('q');
  }
  const parrySnapshot = await bladePage.evaluate(() => window.__nekaFormal.snapshot());
  assert.ok(parrySnapshot.combatEvents.some(event => event.type === 'parry'),
    'the pursuer telegraph should be parried inside the front arc: ' + JSON.stringify({ enemy: parrySnapshot.enemy, player: parrySnapshot.player, combat: parrySnapshot.combat, playerCombat: parrySnapshot.playerCombat, events: parrySnapshot.combatEvents }));
  assert.equal(parrySnapshot.playerCombat.guard, 2, 'a successful front parry must preserve guard');
  assert.equal(parrySnapshot.enemy.phase, 'staggered', 'a successful parry must interrupt and stagger the pursuer');
  await bladePage.evaluate(() => {
    window.__combatObservation.target = { kind: 'idle' };
    window.__combatObservation.match = null;
    window.__combatObservation.held = false;
  });
  await bladePage.waitForFunction(() => window.__combatObservation.match !== null, null, { timeout: 5000 });
  await bladePage.screenshot({ path: path.join(evidenceDirectory, 't03-combat-parry.png'), fullPage: true });
  try {
    const jInput = await bladePage.evaluate(() => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      const enemy = scene.enemies.find(item => item.state.enemyId === 'pursuer-a');
      enemy.state = { ...enemy.state, x: scene.player.body.center.x + 27 };
      window.__combatObservation.target = { kind: 'light1', flag: 'active' };
      window.__combatObservation.match = null;
      window.__combatObservation.inputTick = scene.metrics.simulationTicks;
      return { tick: scene.metrics.simulationTicks, grounded: scene.player.body.blocked.down || scene.player.body.touching.down,
        phase: scene.flowPhase, pendingEdges: [...scene.pendingEdges] };
    });
    assert.equal(jInput.grounded, true, 'the counterattack starts while the player is grounded');
    assert.equal(jInput.phase, 'combat');
    await bladePage.keyboard.press('j');
    const jReceipt = await bladePage.evaluate(before => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      return { beforeTick: before, deliveredTick: scene.metrics.simulationTicks, received: scene.pendingEdges.has('light') };
    }, jInput.tick);
    assert.equal(jReceipt.deliveredTick, jInput.tick, 'real J input reaches the held simulation tick');
    assert.equal(jReceipt.received, true, 'real J input reaches the game queue');
    await bladePage.evaluate(receipt => { window.__combatObservation.input = receipt; }, jReceipt);
    await bladePage.evaluate(() => { window.__combatObservation.held = false; });
    await bladePage.waitForFunction(() => window.__combatObservation.match !== null, null, { timeout: 5000 }).catch(async error => {
      const state = await bladePage.evaluate(() => ({ snapshot: window.__nekaFormal.snapshot(),
        samples: window.__combatObservation.samples.slice(-20), input: window.__combatObservation.input }));
      throw new Error(error.message + ' | blade action state: ' + JSON.stringify(state));
    });
    const lightAction = await bladePage.evaluate(() => window.__combatObservation.match);
    assert.equal(lightAction.kind, 'light1');
    assert.equal(lightAction.active, true);
    await bladePage.evaluate(actionId => {
      window.__combatObservation.target = {
        eventType: 'enemy_hit',
        eventFields: { enemyId: 'pursuer-a', damage: 1, attackId: 'player-action:' + actionId },
      };
      window.__combatObservation.match = null;
      window.__combatObservation.held = false;
    }, lightAction.id);
    await bladePage.waitForFunction(() => window.__combatObservation.match !== null, null, { timeout: 5000 }).catch(async error => {
      const state = await bladePage.evaluate(() => {
        const scene = window.__nekaApp.game.scene.getScene('Expedition');
        const enemy = scene.enemies.find(item => item.state.enemyId === 'pursuer-a');
        return { snapshot: window.__nekaFormal.snapshot(), action: scene.lastAction,
          segment: scene.playerBladeSegment, enemy: enemy?.state, samples: window.__combatObservation.samples.slice(-20) };
      });
      throw new Error(error.message + ' | blade hit state: ' + JSON.stringify(state));
    });
  } finally {
    await bladePage.evaluate(() => window.__combatObservation.restore());
  }
  const bladeHit = await bladePage.evaluate(() => {
    const snapshot = window.__nekaFormal.snapshot();
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const enemy = scene.enemies.find(item => item.state.enemyId === 'pursuer-a');
    return { snapshot, enemy: { health: enemy.combat.health, phase: enemy.state.phase,
      hitEffectTick: enemy.hitEffectTick, defeatedAt: enemy.defeatedAt, hitSourceSide: enemy.hitSourceSide } };
  });
  const bladeHitEvent = bladeHit.snapshot.combatEvents.find(event => event.type === 'enemy_hit' && event.damage === 1);
  const bladeHitEnemy = bladeHit.enemy;
  assert.ok(bladeHitEvent);
  assert.equal(bladeHitEnemy.hitEffectTick, bladeHitEvent.tick,
    'a real nonlethal enemy hit starts its visual feedback on the resolver tick');
  assert.notEqual(bladeHitEnemy.hitSourceSide, 0,
    'a real nonlethal enemy hit records a readable approach side');
  await bladePage.screenshot({ path: path.join(evidenceDirectory, 't03-combat-counter.png'), fullPage: true });
  assert.deepEqual(bladeRun.errors, []);
  combatEvidence.blade = { parry: parrySnapshot.combatEvents.find(event => event.type === 'parry'), guardAfterParry: parrySnapshot.playerCombat.guard,
    enemyAfterCounter: bladeHitEnemy.health, realEnemyContact: { event: bladeHitEvent, hitEffectTick: bladeHitEnemy.hitEffectTick, hitSourceSide: bladeHitEnemy.hitSourceSide } };
  await bladeRun.combatContext.close();

  const bowRun = await startCombatRun('bow');
  const bowCombatPage = bowRun.combatPage;
  await bowCombatPage.setViewportSize({ width: 390, height: 844 });
  await bowCombatPage.waitForFunction(() => {
    const canvas = document.querySelector('#game canvas').getBoundingClientRect();
    const game = document.querySelector('#game').getBoundingClientRect();
    const hud = document.querySelector('#hud-strip').getBoundingClientRect();
    const player = window.__nekaFormal.snapshot().player;
    const worldView = window.__nekaApp.game.scene.getScene('Expedition').cameras.main.worldView;
    return Math.abs(canvas.width - game.width) <= 1
      && Math.abs(canvas.height - game.height) <= 1
      && Math.abs(hud.y - canvas.bottom) <= 1
      && player.x >= worldView.left && player.x <= worldView.right
      && player.y >= worldView.top && player.y <= worldView.bottom;
  });
  const bowTarget = await bowCombatPage.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return { x: scene.enemies.find(enemy => enemy.state.enemyId === 'pursuer-a').state.x, y: scene.projectileOrigin().y };
  });
  await moveMouseToWorldPoint(bowCombatPage, 'Expedition', bowTarget);
  await bowCombatPage.keyboard.press('j');
  await bowCombatPage.waitForFunction(() => window.__nekaFormal.snapshot().enemy.health === 1);
  const bowHit = await bowCombatPage.evaluate(() => window.__nekaFormal.snapshot());
  assert.ok(bowHit.combatEvents.some(event => event.type === 'enemy_hit' && event.damage === 1));
  assert.equal(bowHit.attackArcVisible, false, 'a bow hit must not show a melee arc');
  await bowCombatPage.screenshot({ path: path.join(evidenceDirectory, 't03-combat-bow-hit-responsive-390x844.png'), fullPage: true });
  assert.deepEqual(bowRun.errors, []);
  combatEvidence.bow = { enemyHealth: bowHit.enemy.health, playerProjectileCount: bowHit.projectiles.length, meleeArcVisible: bowHit.attackArcVisible,
    responsiveViewport: { width: 390, height: 844, canvasCoversWorldArea: true, hudFollowsCanvas: true, mouseTarget: bowTarget } };
  await bowRun.combatContext.close();

  const coordinationRun = await startCombatRun('blade');
  const coordinationPage = coordinationRun.combatPage;
  await coordinationPage.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.player.setPosition(500, 420);
    scene.player.body.reset(500, 420);
    scene.encounterStarted = true;
    const positions = { 'pursuer-a': 430, 'pursuer-b': 455, 'crossbow-a': 720 };
    for (const enemy of scene.enemies) enemy.state = { ...enemy.state, x: positions[enemy.state.enemyId], y: 454 };
  });
  await coordinationPage.waitForFunction(() => {
    const events = window.__nekaFormal.snapshot().combatEvents;
    return events.some(event => event.type === 'enemy_telegraph' && event.lane === 'melee')
      && events.some(event => event.type === 'enemy_telegraph' && event.lane === 'ranged');
  });
  const coordinated = await coordinationPage.evaluate(() => window.__nekaFormal.snapshot());
  const meleeTelegraph = coordinated.combatEvents.find(event => event.type === 'enemy_telegraph' && event.lane === 'melee');
  const rangedTelegraph = coordinated.combatEvents.find(event => event.type === 'enemy_telegraph' && event.lane === 'ranged');
  assert.ok(meleeTelegraph.meleeSlot, 'one melee attacker owns the melee slot');
  assert.equal(rangedTelegraph.rangedSlot, 'crossbow-a', 'the ranged attacker owns the independent ranged slot: ' + JSON.stringify(coordinated));
  assert.equal(rangedTelegraph.meleeSlot, meleeTelegraph.meleeSlot, 'ranged pressure can telegraph alongside only the current melee owner');
  assert.ok(['pursuer-a', 'pursuer-b'].includes(rangedTelegraph.meleeSlot), 'only a pursuer can own the melee lane');
  assert.deepEqual(coordinationRun.errors, []);
  combatEvidence.coordination = { meleeTelegraph, rangedTelegraph, slotsAfterStart: coordinated.attackSlots };
  await coordinationPage.screenshot({ path: path.join(evidenceDirectory, 't03-multi-enemy-coordination.png'), fullPage: true });
  await coordinationRun.combatContext.close();

  const crossbowRun = await startCombatRun('blade');
  const crossbowPage = crossbowRun.combatPage;
  await crossbowPage.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.player.setPosition(790, 383);
    scene.player.body.reset(790, 383);
    scene.encounterStarted = true;
    for (const enemy of scene.enemies) {
      if (enemy.typeId !== 'crossbowman') {
        enemy.combat = { ...enemy.combat, health: 0, alive: false };
        enemy.state = { ...enemy.state, alive: false, phase: 'dead', attackId: null };
      } else {
        enemy.state = { ...enemy.state, x: 820, y: 422, phase: 'approach', phaseTick: 0, waitingTicks: 0, direction: -1, attackSequence: 0, attackId: null };
      }
    }
  });
  await crossbowPage.waitForFunction(() => window.__nekaFormal.snapshot().combatEvents
    .some(event => event.type === 'player_attack_resolved' && event.enemyId === 'crossbow-a' && event.outcome === 'hit'), null, { timeout: 5000 }).catch(async error => {
    const sceneState = await crossbowPage.evaluate(() => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      return { snapshot: window.__nekaFormal.snapshot(), playerBody: { top: scene.player.body.top, bottom: scene.player.body.bottom, left: scene.player.body.left, right: scene.player.body.right }, projectiles: scene.enemyProjectiles.map(({ enemyId, x, y, ticks }) => ({ enemyId, x, y, ticks })) };
    });
    throw new Error(error.message + ' | crossbow hit state: ' + JSON.stringify(sceneState));
  });
  const crossbowHit = await crossbowPage.evaluate(() => window.__nekaFormal.snapshot());
  const crossbowHitEvent = crossbowHit.combatEvents.find(event => event.type === 'player_attack_resolved'
    && event.enemyId === 'crossbow-a' && event.outcome === 'hit');
  assert.equal(crossbowHit.playerCombat.guard, 1, 'the crossbow bolt removes one guard in the live Phaser scene');
  assert.ok(crossbowHit.combatEvents.some(event => event.type === 'enemy_attack' && event.enemyId === 'crossbow-a' && event.kind === 'projectile'));
  assert.deepEqual(crossbowRun.errors, []);
  combatEvidence.crossbow = { hit: crossbowHitEvent, guard: crossbowHit.playerCombat.guard, projectileAttack: crossbowHit.combatEvents.find(event => event.type === 'enemy_attack' && event.enemyId === 'crossbow-a') };
  await crossbowPage.screenshot({ path: path.join(evidenceDirectory, 't03-crossbow-hit.png'), fullPage: true });
  await crossbowRun.combatContext.close();

  const bowCrossbowRun = await startCombatRun('bow');
  const bowCrossbowPage = bowCrossbowRun.combatPage;
  await bowCrossbowPage.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.player.setPosition(790, 383);
    scene.player.body.reset(790, 383);
    scene.encounterStarted = true;
    for (const enemy of scene.enemies) {
      if (enemy.typeId !== 'crossbowman') {
        enemy.combat = { ...enemy.combat, health: 0, alive: false };
        enemy.state = { ...enemy.state, alive: false, phase: 'dead', attackId: null };
      } else {
        enemy.state = { ...enemy.state, x: 820, y: 422, phase: 'staggered', phaseTick: 0, staggerTicks: 600, waitingTicks: 0, direction: -1, attackSequence: 0, attackId: null };
      }
    }
  });
  await moveMouseToWorldPoint(bowCrossbowPage, 'Expedition', { x: 820, y: 422 });
  await bowCrossbowPage.keyboard.press('j');
  await bowCrossbowPage.waitForFunction(() => window.__nekaFormal.snapshot().enemies.find(enemy => enemy.id === 'crossbow-a').health === 1);
  await bowCrossbowPage.waitForFunction(() => window.__nekaFormal.snapshot().combat.kind === 'idle');
  await bowCrossbowPage.keyboard.press('j');
  await bowCrossbowPage.waitForFunction(() => window.__nekaFormal.snapshot().enemies.find(enemy => enemy.id === 'crossbow-a').health === 0, null, { timeout: 5000 }).catch(async error => {
    const state = await bowCrossbowPage.evaluate(() => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      return { snapshot: window.__nekaFormal.snapshot(), playerBody: { top: scene.player.body.top, bottom: scene.player.body.bottom, left: scene.player.body.left, right: scene.player.body.right }, projectiles: scene.projectiles.map(({ x, y, angle, ticks, moveId }) => ({ x, y, angle, ticks, moveId })) };
    });
    throw new Error(error.message + ' | bow crossbow state: ' + JSON.stringify(state));
  });
  const bowCrossbowKill = await bowCrossbowPage.evaluate(() => {
    const snapshot = window.__nekaFormal.snapshot();
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const enemy = scene.enemies.find(item => item.state.enemyId === 'crossbow-a');
    return { snapshot, enemy: { health: enemy.combat.health, phase: enemy.state.phase,
      hitEffectTick: enemy.hitEffectTick, defeatedAt: enemy.defeatedAt, hitSourceSide: enemy.hitSourceSide } };
  });
  const bowKillEvent = bowCrossbowKill.snapshot.combatEvents.find(event => event.type === 'enemy_hit' && event.enemyId === 'crossbow-a' && event.damage === 1
    && event.health === 0);
  const bowKillEnemy = bowCrossbowKill.enemy;
  assert.equal(bowCrossbowKill.snapshot.combatEvents.filter(event => event.type === 'enemy_hit' && event.enemyId === 'crossbow-a' && event.damage === 1).length, 2);
  assert.ok(bowKillEvent);
  assert.equal(bowKillEnemy.hitEffectTick, bowKillEvent.tick,
    'a real lethal enemy hit starts its contact feedback on the resolver tick');
  assert.equal(bowKillEnemy.defeatedAt, bowKillEvent.tick,
    'a real lethal enemy hit starts the defeat visual on the resolver tick');
  assert.equal(bowKillEnemy.phase, 'dead');
  assert.notEqual(bowKillEnemy.hitSourceSide, 0,
    'a real lethal enemy hit records a readable approach side');
  assert.deepEqual(bowCrossbowRun.errors, []);
  combatEvidence.bowCrossbowKill = { weapon: 'bow', enemyHealth: 0, hit: bowKillEvent,
    defeatFeedback: { hitEffectTick: bowKillEnemy.hitEffectTick, defeatedAt: bowKillEnemy.defeatedAt, hitSourceSide: bowKillEnemy.hitSourceSide, phase: bowKillEnemy.phase } };
  await bowCrossbowPage.screenshot({ path: path.join(evidenceDirectory, 't03-bow-crossbow-kill.png'), fullPage: true });
  await bowCrossbowRun.combatContext.close();

  const bladeCrossbowRun = await startCombatRun('blade');
  const bladeCrossbowPage = bladeCrossbowRun.combatPage;
  await bladeCrossbowPage.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.player.setPosition(790, 383);
    scene.player.body.reset(790, 383);
    scene.encounterStarted = true;
    for (const enemy of scene.enemies) {
      if (enemy.typeId !== 'crossbowman') {
        enemy.combat = { ...enemy.combat, health: 0, alive: false };
        enemy.state = { ...enemy.state, alive: false, phase: 'dead', attackId: null };
      } else {
        enemy.state = { ...enemy.state, x: 840, y: 422, phase: 'staggered', phaseTick: 0, staggerTicks: 600, waitingTicks: 0, direction: -1, attackSequence: 0, attackId: null };
      }
    }
  });
  await bladeCrossbowPage.keyboard.press('j');
  await bladeCrossbowPage.waitForFunction(() => window.__nekaFormal.snapshot().enemies.find(enemy => enemy.id === 'crossbow-a').health === 1, null, { timeout: 5000 }).catch(async error => {
    const state = await bladeCrossbowPage.evaluate(() => window.__nekaFormal.snapshot());
    throw new Error(error.message + ' | blade crossbow state: ' + JSON.stringify(state));
  });
  const bladeCrossbowHit = await bladeCrossbowPage.evaluate(() => window.__nekaFormal.snapshot());
  assert.equal(bladeCrossbowHit.combatEvents.filter(event => event.type === 'enemy_hit' && event.enemyId === 'crossbow-a' && event.damage === 1).length, 1);
  assert.deepEqual(bladeCrossbowRun.errors, []);
  combatEvidence.bladeCrossbowHit = { weapon: 'blade', enemyId: 'crossbow-a', health: 1, hit: bladeCrossbowHit.combatEvents.find(event => event.type === 'enemy_hit' && event.enemyId === 'crossbow-a') };
  await bladeCrossbowPage.screenshot({ path: path.join(evidenceDirectory, 't03-blade-crossbow-hit.png'), fullPage: true });
  await bladeCrossbowRun.combatContext.close();

  const secondaryParryRun = await startCombatRun('blade');
  const secondaryParryPage = secondaryParryRun.combatPage;
  await secondaryParryPage.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.player.setPosition(500, 420);
    scene.player.body.reset(500, 420);
    scene.encounterStarted = true;
    scene.actions.facing = 1;
    scene.actions.step({ parry: true, grounded: true });
    scene.lastAction = scene.actions.step({ grounded: true });
    for (const enemy of scene.enemies) {
      if (enemy.state.enemyId !== 'pursuer-b') {
        enemy.combat = { ...enemy.combat, health: 0, alive: false };
        enemy.state = { ...enemy.state, alive: false, phase: 'dead', attackId: null };
      } else {
        enemy.state = { ...enemy.state, x: scene.player.body.center.x + 40, y: scene.player.body.center.y, phase: 'telegraph', phaseTick: 23, direction: -1, attackSequence: 1, attackId: 'pursuer-b:attack:1' };
      }
    }
    scene.attackSlots = { melee: 'pursuer-b', ranged: null };
    scene.resolveIncomingAttacks(scene.stepEnemies());
  });
  const secondaryParry = await secondaryParryPage.evaluate(() => window.__nekaFormal.snapshot());
  assert.ok(secondaryParry.combatEvents.some(event => event.type === 'parry' && event.enemyId === 'pursuer-b'), JSON.stringify(secondaryParry));
  assert.equal(secondaryParry.enemies.find(enemy => enemy.id === 'pursuer-b').phase, 'staggered',
    'the parry interrupts its actual attacker, even when it is the second same-role enemy');
  assert.equal(secondaryParry.playerCombat.guard, 2);
  assert.deepEqual(secondaryParryRun.errors, []);
  combatEvidence.secondaryParry = { enemyId: 'pursuer-b', guard: secondaryParry.playerCombat.guard };
  await secondaryParryPage.screenshot({ path: path.join(evidenceDirectory, 't03-secondary-pursuer-parry.png'), fullPage: true });
  await secondaryParryRun.combatContext.close();

  const simultaneousRun = await startCombatRun('blade');
  const simultaneousPage = simultaneousRun.combatPage;
  await simultaneousPage.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.player.setPosition(500, 420);
    scene.player.body.reset(500, 420);
    scene.encounterStarted = true;
    const pursuer = scene.enemies.find(enemy => enemy.state.enemyId === 'pursuer-b');
    pursuer.state = { ...pursuer.state, x: scene.player.body.center.x + 40, y: scene.player.body.center.y, phase: 'active', phaseTick: 0, direction: -1, attackSequence: 1, attackId: 'pursuer-b:attack:batch' };
    for (const enemy of scene.enemies) {
      if (enemy !== pursuer) {
        enemy.combat = { ...enemy.combat, health: 0, alive: false };
        enemy.state = { ...enemy.state, alive: false, phase: 'dead', attackId: null };
      }
    }
    const body = scene.player.body;
    scene.enemyProjectiles.push({
      id: 'crossbow-a:attack:batch', enemyId: 'crossbow-a', lane: 'ranged', kind: 'projectile',
      damage: 1, direction: 1, parryable: false,
      x: body.left - 2, y: body.center.y, ticks: 10, speed: 8 * 32, graphics: scene.add.graphics().setDepth(17),
    });
    const melee = scene.stepEnemies();
    const ranged = scene.updateEnemyProjectiles();
    scene.resolveIncomingAttacks([...melee, ...ranged]);
  });
  const simultaneous = await simultaneousPage.evaluate(() => window.__nekaFormal.snapshot());
  const simultaneousOutcomes = simultaneous.combatEvents.filter(event => event.type === 'player_attack_resolved'
    && ['pursuer-b:attack:batch', 'crossbow-a:attack:batch'].includes(event.attackId));
  assert.equal(simultaneous.playerCombat.guard, 1, 'two enemy lanes hitting in one simulation tick spend only one guard');
  assert.equal(simultaneousOutcomes.filter(event => event.outcome === 'hit').length, 1);
  assert.equal(simultaneousOutcomes.filter(event => event.outcome === 'same_tick').length, 1);
  assert.deepEqual(simultaneousRun.errors, []);
  combatEvidence.simultaneous = { guard: simultaneous.playerCombat.guard, outcomes: simultaneousOutcomes };
  await simultaneousPage.screenshot({ path: path.join(evidenceDirectory, 't03-simultaneous-hit-protection.png'), fullPage: true });
  await simultaneousRun.combatContext.close();

  const damageRun = await startCombatRun('blade');
  const damagePage = damageRun.combatPage;
  let damageObservationInstalled = false;
  let firstHitObservation;
  let firstHit;
  let firstDamageEvent;
  let firstPlayerContact;
  let firstTintUntil;
  try {
    await installCombatObservation(damagePage);
    damageObservationInstalled = true;
    const hitBaselineTick = await damagePage.evaluate(() => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      window.__combatObservation.target = {
        eventType: 'player_hit',
        afterTick: scene.metrics.simulationTicks,
      };
      window.__combatObservation.match = null;
      window.__combatObservation.held = false;
      return scene.metrics.simulationTicks;
    });
    await damagePage.keyboard.down('ArrowRight');
    await damagePage.waitForFunction(() => window.__nekaFormal.snapshot().enemy.encounterStarted);
    await damagePage.keyboard.up('ArrowRight');
    await damagePage.waitForFunction(() => window.__combatObservation.match !== null, null, { timeout: 5000 }).catch(async error => {
      const state = await damagePage.evaluate(() => ({
        snapshot: window.__nekaFormal.snapshot(),
        target: window.__combatObservation.target,
        samples: window.__combatObservation.samples.slice(-20),
      }));
      throw new Error(error.message + ' | player hit state: ' + JSON.stringify({ hitBaselineTick, ...state }));
    });
    firstHitObservation = await damagePage.evaluate(() => window.__combatObservation.match);
    firstHit = firstHitObservation.snapshot;
    firstDamageEvent = firstHitObservation.event;
    assert.ok(firstDamageEvent);
    assert.equal(firstHit.playerCombat.lastDamageTick, firstDamageEvent.tick,
      'the player damage state and hit event share the resolver tick');
    assert.equal(firstHit.playerCombat.guard, 1, 'a natural nonlethal hit removes one guard');
    assert.notEqual(firstHitObservation.playerHitDirection, 0,
      'a natural player hit carries a readable recoil direction');
    firstPlayerContact = firstHitObservation.contactEffects.find(effect => effect.kind === 'player_hit'
      && effect.tick === firstDamageEvent.tick);
    if (firstPlayerContact) {
      assert.equal(firstPlayerContact.tick, firstDamageEvent.tick,
        'a natural player hit contact effect starts on the resolver tick');
      assert.notEqual(firstPlayerContact.sourceSide, 0, 'a natural player hit must preserve a readable approach side');
      assert.ok(Number.isFinite(firstPlayerContact.x) && Number.isFinite(firstPlayerContact.y));
    } else {
      assert.fail('the player hit contact effect was not captured on its resolver tick');
    }
    assert.equal(firstHit.playerCombat.protectedUntil, firstDamageEvent.tick + 45);
    assert.equal(await damagePage.locator('#revives-value').textContent(), '2', 'a nonlethal hit does not spend a revive');
    await damagePage.screenshot({ path: path.join(evidenceDirectory, 't03-combat-hit.png'), fullPage: true });
    assert.equal(firstHitObservation.playerTintUntil, firstDamageEvent.tick + 8,
      'a natural player hit sets the eight-tick flash deadline');
    firstTintUntil = firstHitObservation.playerTintUntil;
    await damagePage.evaluate(tintUntil => {
      window.__combatObservation.target = { minTick: tintUntil, playerTintCleared: true };
      window.__combatObservation.match = null;
      window.__combatObservation.held = false;
    }, firstTintUntil);
    await damagePage.waitForFunction(() => window.__combatObservation.match !== null, null, { timeout: 5000 }).catch(async error => {
      const state = await damagePage.evaluate(() => ({
        snapshot: window.__nekaFormal.snapshot(),
        target: window.__combatObservation.target,
        samples: window.__combatObservation.samples.slice(-20),
      }));
      throw new Error(error.message + ' | player tint state: ' + JSON.stringify({ firstTintUntil, ...state }));
    });
    const tintCleared = await damagePage.evaluate(() => window.__combatObservation.match);
    assert.equal(tintCleared.playerTintUntil, 0,
      'the player hit flash deadline clears after eight simulation ticks');
  } finally {
    if (damageObservationInstalled) {
      await damagePage.evaluate(() => window.__combatObservation.restore()).catch(() => {});
      damageObservationInstalled = false;
    }
  }
  await damagePage.waitForFunction(tick => window.__nekaFormal.snapshot().simulationTicks >= tick + 44, firstDamageEvent.tick);
  const protectionWindow = await damagePage.evaluate(({ firstTick, protectedUntil }) => {
    const snapshot = window.__nekaFormal.snapshot();
    return {
      snapshot,
      hitsDuringProtection: snapshot.combatEvents.filter(event => event.type === 'player_hit'
        && event.tick > firstTick && event.tick < protectedUntil),
    };
  }, { firstTick: firstDamageEvent.tick, protectedUntil: firstHit.playerCombat.protectedUntil });
  assert.deepEqual(protectionWindow.hitsDuringProtection, [],
    'the same attack and ordinary hits within 45 ticks must not remove another guard');
  await damagePage.waitForFunction(() => window.__nekaFormal.snapshot().playerCombat.dead);
  const downed = await damagePage.evaluate(() => window.__nekaFormal.snapshot());
  assert.equal(downed.playerCombat.guard, 0);
  assert.equal(downed.revivesRemaining, 1, 'the first down spends one of two revives');
  assert.equal(await damagePage.locator('#revives-value').textContent(), '1');
  assert.ok(downed.combatEvents.some(event => event.type === 'player_downed'));
  await damagePage.screenshot({ path: path.join(evidenceDirectory, 't03-combat-downed.png'), fullPage: true });
  const downedTick = downed.combatEvents.find(event => event.type === 'player_downed').tick;
  await damagePage.evaluate(() => { window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus')); });
  assert.equal((await damagePage.evaluate(() => window.__nekaFormal.snapshot())).paused, false,
    'falling or combat downed state cannot be trapped behind a focus-pause overlay');
  await damagePage.waitForFunction(tick => window.__nekaFormal.snapshot().simulationTicks > tick, downedTick);
  await damagePage.waitForFunction(tick => window.__nekaFormal.snapshot().simulationTicks >= tick + 9, downedTick);
  await damagePage.keyboard.press('r');
  await damagePage.waitForFunction(() => {
    const state = window.__nekaFormal.snapshot();
    return state.playerCombat.guard === 2 && state.reviveCount === 1 && state.enemy.health === 2
      && state.revivesRemaining === 1;
  });
  const revived = await damagePage.evaluate(() => window.__nekaFormal.snapshot());
  assert.ok(revived.combatEvents.some(event => event.type === 'revive'));
  assert.deepEqual(damageRun.errors, []);
  await damagePage.screenshot({ path: path.join(evidenceDirectory, 't03-combat-revive.png'), fullPage: true });
  assert.equal(await damagePage.locator('#revives-value').textContent(), '1');

  async function triggerDown() {
    await damagePage.keyboard.down('ArrowRight');
    await damagePage.waitForFunction(() => window.__nekaFormal.snapshot().enemy.encounterStarted);
    await damagePage.keyboard.up('ArrowRight');
    await damagePage.waitForFunction(() => window.__nekaFormal.snapshot().playerCombat.dead);
    return damagePage.evaluate(() => window.__nekaFormal.snapshot());
  }

  const secondDown = await triggerDown();
  assert.equal(secondDown.revivesRemaining, 0, 'the second down consumes the final revive');
  const secondDownTick = secondDown.combatEvents.filter(event => event.type === 'player_downed').at(-1).tick;
  await damagePage.waitForFunction(tick => window.__nekaFormal.snapshot().simulationTicks >= tick + 9, secondDownTick);
  await damagePage.keyboard.press('r');
  await damagePage.waitForFunction(() => {
    const state = window.__nekaFormal.snapshot();
    return state.playerCombat.guard === 2 && state.reviveCount === 2 && state.revivesRemaining === 0;
  });
  assert.equal(await damagePage.locator('#revives-value').textContent(), '0');

  const finalRunId = await damagePage.evaluate(() => window.__nekaApp.session.snapshot().expedition.runId);
  const exhaustedDown = await triggerDown();
  assert.equal(exhaustedDown.phase, 'camp', 'exhausting both revives settles the run');
  assert.equal(exhaustedDown.revivesRemaining, null);
  assert.ok(exhaustedDown.combatEvents.some(event => event.type === 'player_downed'));
  const exhaustedScene = await damagePage.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return { deathCommitted: scene.deathCommitted, reviveAllowed: scene.reviveAllowed,
      storageBlocked: scene.storageBlocked };
  });
  assert.deepEqual(exhaustedScene, { deathCommitted: true, reviveAllowed: false, storageBlocked: false });
  await damagePage.waitForFunction(() => {
    const state = window.__nekaFormal.snapshot();
    return state.phase === 'camp' && state.scene === 'Camp';
  }, undefined, { timeout: 5000 });
  const settledFailure = await damagePage.evaluate(() => ({
    save: window.__nekaApp.session.snapshot(),
    snapshot: window.__nekaFormal.snapshot(),
  }));
  assert.equal(settledFailure.save.expedition, null);
  assert.deepEqual(settledFailure.save.settlementIds, [finalRunId]);
  assert.equal(settledFailure.snapshot.scene, 'Camp');
  await openCampService(damagePage, 'loren');
  assert.equal(await damagePage.locator('#camp-return-text').getAttribute('data-dialogue-id'), 'S10', 'final combat death uses the saved failure response');
  assert.equal(await damagePage.locator('#camp-return-panel').isVisible(), true);
  assert.equal(await damagePage.locator('#launch-button').isEnabled(), true, 'the player can start another expedition after final failure');
  const launchButton = damagePage.locator('#launch-button');
  await launchButton.waitFor({ state: 'visible' });
  assert.equal(await launchButton.isEnabled(), true);
  await launchButton.click();
  await damagePage.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition');
  const restartedRun = await damagePage.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return { deathCommitted: scene.deathCommitted, reviveAllowed: scene.reviveAllowed, dead: scene.playerCombat.dead };
  });
  assert.deepEqual(restartedRun, { deathCommitted: false, reviveAllowed: false, dead: false },
    'a new expedition resets scene-local death state');
  const restartedDown = await triggerDown();
  assert.equal(restartedDown.revivesRemaining, 1, 'the restarted expedition commits its first death and spends one revive');
  const restartedDeath = await damagePage.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return { deathCommitted: scene.deathCommitted, reviveAllowed: scene.reviveAllowed,
      downedEvents: scene.combatEvents.filter(event => event.type === 'player_downed').length };
  });
  assert.deepEqual(restartedDeath, { deathCommitted: true, reviveAllowed: true, downedEvents: 1 });
  assert.deepEqual(damageRun.errors, []);
  combatEvidence.damage = { firstHit: firstDamageEvent, firstPlayerContact, downed: downed.playerCombat, revivesRemainingAfterFirstDown: downed.revivesRemaining, revivesRemainingAfterSecondDown: secondDown.revivesRemaining, revivesRemainingAfterFinalDown: exhaustedDown.revivesRemaining, reviveCountAfterFirstRevive: revived.reviveCount, guardAfterRevive: revived.playerCombat.guard, finalFailureReturnedToCamp: true, restartedRunDeathStateReset: true, restartedRunFirstDeathSpentRevive: true };
  combatEvidence.consoleErrors = damageRun.errors;
  await damageRun.combatContext.close();

  await writeFile(path.join(evidenceDirectory, 't03-actions-formal-app.json'), JSON.stringify({
    browser: await page.evaluate(() => navigator.userAgent),
    viewport: { width: 1280, height: 720, deviceScaleFactor: 1 },
    phaserVersion: await page.evaluate(() => window.__nekaFormal.phaserVersion),
    initialCamp: { scene: 'Camp', screenshot: 't03-actions-camp.png' },
    expedition: { room: initial.roomNumber, weapon: initial.weaponId, xAfterMove: moved.player.x, yAfterJump: jumped.player.y, screenshot: 't03-actions-expedition.png' },
    combatInput: { light: lightAction, dodge: dodgeAction, parryActive: true, catchUpSteps: 5, tickSamples: actionSamples, isolation: { startX: actionStart.player.x, endX: actionEnd.player.x, encounterStartedBefore: actionStart.enemy.encounterStarted, encounterStartedAfter: actionEnd.enemy.encounterStarted, guardBefore: actionStart.playerCombat.guard, guardAfter: actionEnd.playerCombat.guard, playerHitCount: actionEnd.combatEvents.filter(event => event.type === 'player_hit').length }, screenshot: 't03-actions-combat.png' },
    bow: { keyboardLeftAngle: keyboardLeftShot.angle, mouseLeftAngle: mouseLeftEvent.angle, expectedLeftAngle, mouseRightAngle: bowShotEvent.angle, expectedAngle: expectedBowAngle, projectileCount: bowShot.projectiles.length, meleeArcVisible: bowShot.attackArcVisible, screenshot: 't03-actions-bow-shot.png' },
    combatClosure: combatEvidence,
    sceneLifecycle: { campRunning: ['Camp'], expeditionRunning: ['Expedition'], pauseRunning: ['Pause'], expeditionPausedDuringPauseScene: true, refreshedRunRecovered: true },
    pauseResume: { manualPauseTick: pausedTick, manualPauseSurvivedFocusReturn: true, resizedWhilePaused: responsivePause, focusPauseTick: focusPausedTick, focusPauseStoppedSimulation: true, focusPauseAutomaticallyResumed: pauseResumeScenes.focusPauseAutomaticallyResumed },
    resourceRetry: { failedAssetRequests, recoveredToCamp: true, screenshot: 't03-actions-resource-retry.png' },
    pageErrors,
  }, null, 2) + '\n');
  console.log('Formal Phaser app browser acceptance passed.');
  console.log('Verified: lifecycle, movement/actions, pause/recovery, blade and bow hits, telegraphed parry, guard protection, two quick revives, and final failure return at 1280x720.');
  console.log('Evidence: ' + path.relative(projectRoot, path.join(evidenceDirectory, 't03-actions-formal-app.json')) + ' and screenshots.');
} catch (error) {
  await mkdir(evidenceDirectory, { recursive: true });
  const failures = [];
  for (const [index, page] of (browser?.contexts().flatMap(context => context.pages()) ?? []).entries()) {
    failures.push(await page.evaluate(() => ({
      snapshot: window.__nekaFormal?.snapshot(),
      actionObservation: window.__combatObservation,
    })).catch(failure => ({ snapshotError: failure.message })));
    await page.screenshot({ path: path.join(evidenceDirectory, `failure-${index}.png`), fullPage: true }).catch(() => {});
  }
  await writeFile(path.join(evidenceDirectory, 'failure.json'), JSON.stringify({ error: error.stack, browser: browser?.version(), failures }, null, 2) + '\n');
  throw error;
} finally {
  if (browser) await browser.close();
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise(resolve => server.once('exit', resolve));
  }
}
