import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createInitialSave } from '../src/domain/progression.js';

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(testDirectory, '..');
const evidenceDirectory = path.join(projectRoot, 'evidence', 'dev-loop-20261211');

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

let server;
let browser;
try {
  const started = await startServer();
  server = started.server;
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  const response = await page.goto(started.url);
  assert.equal(response.status(), 200);
  assert.equal(await page.title(), 'Neka Blade | 守望营地');
  for (const path of ['/STATUS.md', '/package.json', '/tests/formal-game.browser.mjs', '/docs/PHASER_MIGRATION.md', '/evidence/dev-loop-20261211/t03-formal-app.json', '/demo/index.html', '/art/forest-court/README.md']) {
    assert.equal((await page.request.get(started.url + path)).status(), 404, path + ' must remain private to the workspace');
  }
  await page.waitForFunction(() => window.__nekaFormal?.ready === true);
  assert.equal((await page.request.get(started.url + '/src/domain/player-movement.js')).status(), 200);
  assert.equal(await page.evaluate(() => window.__nekaFormal.phaserVersion), '4.2.1');
  assert.equal(await page.evaluate(() => window.__nekaFormal.snapshot().scene), 'Camp');
  assert.deepEqual(await page.evaluate(() => window.__nekaApp.game.scene.getScenes(true).map(scene => scene.scene.key)), ['Camp']);
  assert.deepEqual(await page.locator('#game canvas').evaluate(canvas => [canvas.width, canvas.height]), [1024, 576]);
  await mkdir(evidenceDirectory, { recursive: true });
  await page.screenshot({ path: path.join(evidenceDirectory, 't03-actions-camp.png'), fullPage: true });

  await page.getByRole('button', { name: '出征' }).click();
  await page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().phase === 'combat');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().player.grounded === true);
  const initial = await page.evaluate(() => window.__nekaFormal.snapshot());
  assert.deepEqual(await page.evaluate(() => window.__nekaApp.game.scene.getScenes(true).map(scene => scene.scene.key)), ['Expedition']);
  assert.equal(initial.roomNumber, 1);
  assert.equal(initial.weaponId, 'blade');
  await page.screenshot({ path: path.join(evidenceDirectory, 't03-actions-expedition.png'), fullPage: true });

  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(x => window.__nekaFormal.snapshot().player.x > x + 24, initial.player.x);
  await page.keyboard.up('ArrowRight');
  const moved = await page.evaluate(() => window.__nekaFormal.snapshot());
  await page.keyboard.press('Space');
  await page.waitForFunction(y => window.__nekaFormal.snapshot().player.y < y - 12, moved.player.y);
  const jumped = await page.evaluate(() => window.__nekaFormal.snapshot());
  assert.ok(jumped.player.y < moved.player.y - 12);
  await page.waitForFunction(() => window.__nekaFormal.snapshot().player.grounded);
  await page.keyboard.press('j');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().combat.kind === 'light1');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().combat.active);
  const lightAction = await page.evaluate(() => window.__nekaFormal.snapshot().combat);
  assert.equal(lightAction.kind, 'light1');
  assert.equal(lightAction.movementScale, 0.6);
  await page.evaluate(() => window.__nekaApp.game.loop.sleep());
  await page.screenshot({ path: path.join(evidenceDirectory, 't03-actions-combat.png'), fullPage: true });
  await page.evaluate(() => window.__nekaApp.game.loop.wake());
  await page.waitForFunction(() => {
    const combat = window.__nekaFormal.snapshot().combat;
    return combat.kind === 'light1' && combat.frame >= 12;
  });
  await page.keyboard.press('Shift');
  await page.waitForFunction(() => {
    const combat = window.__nekaFormal.snapshot().combat;
    return combat.kind === 'dodge' && combat.invulnerable;
  });
  const dodgeAction = await page.evaluate(() => window.__nekaFormal.snapshot().combat);
  assert.equal(dodgeAction.invulnerable, true);
  await page.waitForFunction(() => window.__nekaFormal.snapshot().combat.kind === 'idle');
  await page.keyboard.press('q');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().combat.kind === 'parry');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().combat.parryActive);
  assert.equal((await page.evaluate(() => window.__nekaFormal.snapshot().combat)).parryActive, true);
  await page.keyboard.press('p');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().paused === true);
  assert.equal(await page.evaluate(() => window.__nekaApp.pauseReason), 'manual');
  assert.deepEqual(await page.evaluate(() => window.__nekaApp.game.scene.getScenes(true).map(scene => scene.scene.key)), ['Pause']);
  assert.equal(await page.evaluate(() => window.__nekaApp.game.scene.isPaused('Expedition')), true);
  const pausedTick = await page.evaluate(() => window.__nekaFormal.snapshot().simulationTicks);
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
  await page.waitForFunction(() => window.__nekaFormal?.ready === true && window.__nekaFormal.snapshot().scene === 'Expedition');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().player.grounded === true);
  const recovered = await page.evaluate(() => window.__nekaFormal.snapshot());
  assert.equal(recovered.phase, 'combat');
  assert.equal(recovered.roomNumber, 1);
  assert.equal(recovered.weaponId, 'blade');
  assert.deepEqual(await page.evaluate(() => window.__nekaApp.game.scene.getScenes(true).map(scene => scene.scene.key)), ['Expedition']);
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
  await bowPage.locator('input[name="weapon"][value="bow"]').check();
  await bowPage.getByRole('button', { name: '出征' }).click();
  await bowPage.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition');
  await bowPage.waitForFunction(() => window.__nekaFormal.snapshot().player.grounded);
  const bowStart = await bowPage.evaluate(() => window.__nekaFormal.snapshot());
  const canvasBox = await bowPage.locator('#game canvas').boundingBox();
  await bowPage.keyboard.down('ArrowLeft');
  await bowPage.waitForFunction(tick => window.__nekaFormal.snapshot().simulationTicks >= tick + 3, bowStart.simulationTicks);
  await bowPage.keyboard.up('ArrowLeft');
  await bowPage.keyboard.press('j');
  await bowPage.waitForFunction(() => window.__nekaFormal.snapshot().projectiles.length === 1);
  const keyboardLeftShot = await bowPage.evaluate(() => window.__nekaFormal.snapshot().projectiles[0]);
  assert.ok(Math.cos(keyboardLeftShot.angle) < -0.99, 'keyboard left movement sets the bow facing, which persists after releasing movement');
  await bowPage.waitForFunction(() => window.__nekaFormal.snapshot().projectiles.length === 0);

  await bowPage.keyboard.down('ArrowRight');
  await bowPage.waitForFunction(x => window.__nekaFormal.snapshot().player.x > x + 120, bowStart.player.x);
  await bowPage.keyboard.up('ArrowRight');
  await bowPage.waitForFunction(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return Math.abs(scene.player.body.velocity.x) < 0.1;
  });
  const bowPlayer = await bowPage.evaluate(() => window.__nekaFormal.snapshot().player);
  const leftTarget = { x: bowPlayer.x - 120, y: bowPlayer.y - 100 };
  await bowPage.mouse.move(canvasBox.x + leftTarget.x / 1024 * canvasBox.width, canvasBox.y + leftTarget.y / 576 * canvasBox.height);
  const mouseAim = await bowPage.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return { pointerAim: scene.pointerAim, origin: scene.projectileOrigin(), angle: scene.currentAimAngle() };
  });
  assert.ok(mouseAim.pointerAim.x < mouseAim.origin.x, 'mouse target is left of the bow origin');
  assert.ok(Math.cos(mouseAim.angle) < 0, 'mouse world aim angle points left before firing');
  await bowPage.keyboard.press('j');
  await bowPage.waitForFunction(() => window.__nekaFormal.snapshot().projectiles.length === 1);
  const mouseLeftShot = await bowPage.evaluate(() => window.__nekaFormal.snapshot());
  const expectedLeftAngle = Math.atan2(mouseAim.pointerAim.y - mouseAim.origin.y, mouseAim.pointerAim.x - mouseAim.origin.x);
  assert.ok(Math.abs(mouseLeftShot.projectiles[0].angle - expectedLeftAngle) < 0.03,
    'the bow follows the mouse world position to the left on its firing tick: ' + JSON.stringify({ actual: mouseLeftShot.projectiles[0].angle, expected: expectedLeftAngle, mouseAim, player: mouseLeftShot.player, combat: mouseLeftShot.combat }));
  assert.ok(Math.cos(mouseLeftShot.projectiles[0].angle) < 0, 'mouse aiming left fires a leftward projectile');
  assert.equal(mouseLeftShot.attackArcVisible, false, 'ranged fire must not show the melee swing arc');
  await bowPage.waitForFunction(() => window.__nekaFormal.snapshot().projectiles.length === 0);

  const rightTarget = { x: bowPlayer.x + 120, y: bowPlayer.y - 100 };
  await bowPage.mouse.move(canvasBox.x + rightTarget.x / 1024 * canvasBox.width, canvasBox.y + rightTarget.y / 576 * canvasBox.height);
  const rightAim = await bowPage.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return { pointerAim: scene.pointerAim, origin: scene.projectileOrigin(), angle: scene.currentAimAngle() };
  });
  assert.ok(rightAim.pointerAim.x > rightAim.origin.x, 'mouse target is right of the bow origin');
  await bowPage.keyboard.press('j');
  await bowPage.waitForFunction(() => {
    if (window.__nekaFormal.snapshot().projectiles.length !== 1) return false;
    window.__nekaApp.game.loop.sleep();
    return true;
  });
  const bowShot = await bowPage.evaluate(() => window.__nekaFormal.snapshot());
  const expectedBowAngle = rightAim.angle;
  assert.ok(Math.abs(bowShot.projectiles[0].angle - expectedBowAngle) < 0.03, 'the bow follows the mouse world position to the right on its firing tick');
  assert.equal(bowShot.attackArcVisible, false, 'ranged fire must not show the melee swing arc');
  await bowPage.screenshot({ path: path.join(evidenceDirectory, 't03-actions-bow-shot.png'), fullPage: true });
  await bowContext.close();

  await writeFile(path.join(evidenceDirectory, 't03-actions-formal-app.json'), JSON.stringify({
    browser: await page.evaluate(() => navigator.userAgent),
    viewport: { width: 1280, height: 720, deviceScaleFactor: 1 },
    phaserVersion: await page.evaluate(() => window.__nekaFormal.phaserVersion),
    initialCamp: { scene: 'Camp', screenshot: 't03-actions-camp.png' },
    expedition: { room: initial.roomNumber, weapon: initial.weaponId, xAfterMove: moved.player.x, yAfterJump: jumped.player.y, screenshot: 't03-actions-expedition.png' },
    combatInput: { light: lightAction, dodge: dodgeAction, parryActive: true, screenshot: 't03-actions-combat.png' },
    bow: { keyboardLeftAngle: keyboardLeftShot.angle, mouseLeftAngle: mouseLeftShot.projectiles[0].angle, expectedLeftAngle, mouseRightAngle: bowShot.projectiles[0].angle, expectedAngle: expectedBowAngle, projectileCount: bowShot.projectiles.length, meleeArcVisible: bowShot.attackArcVisible, screenshot: 't03-actions-bow-shot.png' },
    sceneLifecycle: { campRunning: ['Camp'], expeditionRunning: ['Expedition'], pauseRunning: ['Pause'], expeditionPausedDuringPauseScene: true, refreshedRunRecovered: true },
    pauseResume: { manualPauseTick: pausedTick, manualPauseSurvivedFocusReturn: true, focusPauseTick: focusPausedTick, focusPauseStoppedSimulation: true, focusPauseAutomaticallyResumed: pauseResumeScenes.focusPauseAutomaticallyResumed },
    resourceRetry: { failedAssetRequests, recoveredToCamp: true, screenshot: 't03-actions-resource-retry.png' },
    pageErrors,
  }, null, 2) + '\n');
  console.log('Formal Phaser app browser acceptance passed.');
  console.log('Verified: camp/expedition lifecycle, movement/jump, light/dodge/parry input, manual/focus pause, save recovery, asset retry, and public-file boundaries at 1280x720.');
  console.log('Evidence: evidence/dev-loop-20261211/t03-actions-formal-app.json and t03-actions-*.png');
} finally {
  if (browser) await browser.close();
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise(resolve => server.once('exit', resolve));
  }
}
