import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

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
  assert.equal(await page.evaluate(() => window.__nekaFormal.phaserVersion), '4.2.1');
  assert.equal(await page.evaluate(() => window.__nekaFormal.snapshot().scene), 'Camp');
  assert.deepEqual(await page.evaluate(() => window.__nekaApp.game.scene.getScenes(true).map(scene => scene.scene.key)), ['Camp']);
  assert.deepEqual(await page.locator('#game canvas').evaluate(canvas => [canvas.width, canvas.height]), [1024, 576]);
  await mkdir(evidenceDirectory, { recursive: true });
  await page.screenshot({ path: path.join(evidenceDirectory, 't03-formal-camp.png'), fullPage: true });

  await page.getByRole('button', { name: '出征' }).click();
  await page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().phase === 'combat');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().player.grounded === true);
  const initial = await page.evaluate(() => window.__nekaFormal.snapshot());
  assert.deepEqual(await page.evaluate(() => window.__nekaApp.game.scene.getScenes(true).map(scene => scene.scene.key)), ['Expedition']);
  assert.equal(initial.roomNumber, 1);
  assert.equal(initial.weaponId, 'blade');
  await page.screenshot({ path: path.join(evidenceDirectory, 't03-formal-expedition.png'), fullPage: true });

  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(x => window.__nekaFormal.snapshot().player.x > x + 24, initial.player.x);
  await page.keyboard.up('ArrowRight');
  const moved = await page.evaluate(() => window.__nekaFormal.snapshot());
  await page.keyboard.press('Space');
  await page.waitForFunction(y => window.__nekaFormal.snapshot().player.y < y - 12, moved.player.y);
  const jumped = await page.evaluate(() => window.__nekaFormal.snapshot());
  assert.ok(jumped.player.y < moved.player.y - 12);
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
  await retryPage.screenshot({ path: path.join(evidenceDirectory, 't03-formal-resource-retry.png'), fullPage: true });
  allowAssetRetry = true;
  await retryPage.getByRole('button', { name: '重新加载素材' }).click();
  await retryPage.waitForFunction(() => window.__nekaFormal?.ready === true && window.__nekaFormal.snapshot().scene === 'Camp');
  assert.ok(failedAssetRequests >= 1);
  assert.deepEqual(await retryPage.evaluate(() => window.__nekaApp.game.scene.getScenes(true).map(scene => scene.scene.key)), ['Camp']);
  assert.deepEqual(retryErrors, []);
  await retryContext.close();

  await writeFile(path.join(evidenceDirectory, 't03-formal-app.json'), JSON.stringify({
    browser: await page.evaluate(() => navigator.userAgent),
    viewport: { width: 1280, height: 720, deviceScaleFactor: 1 },
    phaserVersion: await page.evaluate(() => window.__nekaFormal.phaserVersion),
    initialCamp: { scene: 'Camp', screenshot: 't03-formal-camp.png' },
    expedition: { room: initial.roomNumber, weapon: initial.weaponId, xAfterMove: moved.player.x, yAfterJump: jumped.player.y, screenshot: 't03-formal-expedition.png' },
    sceneLifecycle: { campRunning: ['Camp'], expeditionRunning: ['Expedition'], pauseRunning: ['Pause'], expeditionPausedDuringPauseScene: true, refreshedRunRecovered: true },
    pauseResume: { manualPauseTick: pausedTick, manualPauseSurvivedFocusReturn: true, focusPauseTick: focusPausedTick, focusPauseStoppedSimulation: true, focusPauseAutomaticallyResumed: pauseResumeScenes.focusPauseAutomaticallyResumed },
    resourceRetry: { failedAssetRequests, recoveredToCamp: true, screenshot: 't03-formal-resource-retry.png' },
    pageErrors,
  }, null, 2) + '\n');
  console.log('Formal Phaser app browser acceptance passed.');
  console.log('Verified: camp/expedition scene lifecycle, movement/jump, manual/focus pause, save recovery, asset retry, and public-file boundaries at 1280x720.');
  console.log('Evidence: evidence/dev-loop-20261211/t03-formal-app.json and t03-formal-*.png');
} finally {
  if (browser) await browser.close();
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise(resolve => server.once('exit', resolve));
  }
}
