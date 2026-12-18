import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createInitialSave } from '../src/domain/progression.js';
import { startExpedition } from '../src/domain/expedition.js';

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(testDirectory, '..');
const evidenceDirectory = process.env.NEKA_EVIDENCE_ROOT
  ? path.resolve(process.env.NEKA_EVIDENCE_ROOT)
  : path.join(projectRoot, 'evidence', 'first-slice-maps-actions', '2026-12-14', 'save-management');
const SAVE_KEY = 'neka-blade-save-v1';
const ACTIVE_SLOT_KEY = 'neka-blade-active-save-slot-v1';
const SLOT_TWO_KEY = SAVE_KEY + '-slot-2';
const SLOT_THREE_KEY = SAVE_KEY + '-slot-3';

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

async function openPage(browser, url, { viewport, storage = {}, blockKey = null }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  const consoleErrors = [];
  const failedRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('requestfailed', request => failedRequests.push(request.url() + ': ' + request.failure()?.errorText));
  await page.addInitScript(({ values, blockedKey }) => {
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
    if (blockedKey) {
      const originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === blockedKey) throw new DOMException('blocked metadata write', 'QuotaExceededError');
        return originalSetItem.call(this, key, value);
      };
    }
  }, { values: storage, blockedKey: blockKey });
  const response = await page.goto(url);
  assert.equal(response.status(), 200);
  await page.waitForFunction(() => window.__nekaFormal?.ready === true, null, { timeout: 10_000 }).catch(async error => {
    const body = await page.locator('body').innerText().catch(() => '');
    const state = await page.evaluate(() => ({
      formalReady: window.__nekaFormal?.ready,
      appReady: window.__nekaApp?.ready,
      scene: window.__nekaApp?.currentScene,
      game: Boolean(window.__nekaApp?.game),
      scenes: window.__nekaApp?.game?.scene.getScenes().map(scene => ({
        key: scene.scene.key, active: scene.sys.isActive(), loading: scene.load?.isLoading(),
      })),
      canvasCount: document.querySelectorAll('#game canvas').length,
    })).catch(() => null);
    throw new Error(error.message + ' | pageErrors=' + errors.join(' | ')
      + ' | consoleErrors=' + consoleErrors.join(' | ') + ' | failedRequests=' + failedRequests.join(' | ')
      + ' | state=' + JSON.stringify(state) + ' | body=' + body.slice(0, 500));
  });
  return { context, page, errors };
}

const runBytes = runId => JSON.stringify(startExpedition(createInitialSave(), { runId }).save);
const slotCard = (page, slotId) => page.locator('#save-slot-list .save-slot-card[data-slot-id="' + slotId + '"]');

let server;
let browser;
const results = [];
const errors = [];
const report = {
  startedAt: new Date().toISOString(),
  browser: null,
  viewportCases: [],
  results,
  errors,
};

try {
  await mkdir(evidenceDirectory, { recursive: true });
  const started = await startServer();
  server = started.server;
  browser = await chromium.launch({
    headless: process.env.NEKA_TEST_HEADED !== '1',
    slowMo: Number(process.env.NEKA_TEST_SLOW_MO_MS ?? 0),
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}),
  });
  report.browser = await browser.version();

  const fresh = await openPage(browser, started.url, { viewport: { width: 1280, height: 720 } });
  assert.equal(await fresh.page.evaluate(() => window.__nekaFormal.snapshot().scene), 'Camp');
  assert.equal(await fresh.page.evaluate(() => window.__nekaApp.saveSlots.activeSlotId), 'slot-1');
  assert.equal(await fresh.page.locator('#save-manager-open').isVisible(), true);
  await fresh.page.screenshot({ path: path.join(evidenceDirectory, 'fresh-camp-1280x720.png'), fullPage: true });
  await fresh.page.locator('#save-manager-open').click();
  assert.equal(await fresh.page.locator('#save-slot-list .save-slot-card').count(), 3);
  assert.deepEqual(await fresh.page.locator('#save-slot-list .save-slot-state').allTextContents(), ['空槽', '空槽', '空槽']);
  await fresh.page.screenshot({ path: path.join(evidenceDirectory, 'save-manager-1280x720.png'), fullPage: true });

  await fresh.page.setViewportSize({ width: 320, height: 568 });
  await fresh.page.waitForFunction(() => {
    const dialog = document.querySelector('#service-window');
    return dialog?.open && dialog.getBoundingClientRect().width > 0;
  });
  const mobileDialog = await fresh.page.locator('#service-window').boundingBox();
  assert.ok(mobileDialog && mobileDialog.x >= 0 && mobileDialog.y >= 0
    && mobileDialog.x + mobileDialog.width <= 320 && mobileDialog.y + mobileDialog.height <= 568,
  'save manager dialog remains within a 320x568 viewport');
  await fresh.page.screenshot({ path: path.join(evidenceDirectory, 'save-manager-320x568.png'), fullPage: true });

  await slotCard(fresh.page, 'slot-1').locator('[data-save-slot-action="create"]').click();
  await fresh.page.locator('#save-create-confirm-button').click();
  await fresh.page.waitForFunction(() => window.__nekaApp.saveSlots.listSlots()[0].status === 'valid');
  const newSlotBytes = await fresh.page.evaluate(key => localStorage.getItem(key), SAVE_KEY);
  assert.equal(JSON.parse(newSlotBytes).schemaVersion, 1);
  assert.equal(await fresh.page.evaluate(key => localStorage.getItem(key), SLOT_TWO_KEY), null);
  await fresh.page.locator('#service-window-close').click();
  assert.equal(await fresh.page.evaluate(key => localStorage.getItem(key), SAVE_KEY), newSlotBytes,
    'opening, viewing, confirming, and closing do not rewrite the new save');
  assert.deepEqual(fresh.errors, []);
  results.push('Fresh boot enters Camp; all three slots list; explicit slot creation is confirmed; 320x568 modal fits.');
  await fresh.context.close();

  const reloadFailureSave = createInitialSave();
  reloadFailureSave.profile.materials.ironScrap = 9;
  reloadFailureSave.profile.discoveredMaterials = ['ironScrap'];
  const reloadFailureBytes = JSON.stringify(reloadFailureSave);
  const createReloadFailure = await openPage(browser, started.url, {
    viewport: { width: 1280, height: 720 },
    storage: { [SAVE_KEY]: reloadFailureBytes },
  });
  await createReloadFailure.page.locator('#save-manager-open').click();
  await createReloadFailure.page.evaluate(slotKey => {
    const slots = window.__nekaApp.saveSlots;
    const create = slots.create.bind(slots);
    const originalGetItem = Storage.prototype.getItem;
    slots.create = slotId => {
      const result = create(slotId);
      if (result.ok) {
        let failNextRead = true;
        Storage.prototype.getItem = function (key) {
          if (key === slotKey && failNextRead) {
            failNextRead = false;
            throw new DOMException('transient slot read failure', 'SecurityError');
          }
          return originalGetItem.call(this, key);
        };
      }
      return result;
    };
  }, SLOT_TWO_KEY);
  await slotCard(createReloadFailure.page, 'slot-2').locator('[data-save-slot-action="create"]').click();
  await createReloadFailure.page.locator('#save-create-confirm-button').click();
  await createReloadFailure.page.waitForFunction(() => window.__nekaApp.saveSlots.activeSlotId === 'slot-1'
    && window.__nekaApp.session.error === null
    && document.querySelector('#save-manager-status').textContent.includes('已恢复到原存档槽'));
  assert.equal(await createReloadFailure.page.evaluate(key => localStorage.getItem(key), ACTIVE_SLOT_KEY), 'slot-1');
  assert.equal(await createReloadFailure.page.evaluate(key => localStorage.getItem(key), SAVE_KEY), reloadFailureBytes);
  assert.equal(await createReloadFailure.page.evaluate(key => localStorage.getItem(key), SLOT_TWO_KEY) !== null, true);
  assert.equal(await createReloadFailure.page.evaluate(() => window.__nekaFormal.snapshot().profileMaterials.ironScrap), 9);
  assert.deepEqual(createReloadFailure.errors, []);
  results.push('A transient read failure after slot creation restores the previous active slot and preserves both saves.');
  await createReloadFailure.context.close();

  const legacyRun = runBytes('legacy-resume-run');
  const legacy = await openPage(browser, started.url, {
    viewport: { width: 1280, height: 720 },
    storage: { [SAVE_KEY]: legacyRun },
  });
  await legacy.page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Camp'
    && window.__nekaFormal.snapshot().activeCampService === 'saved-run');
  assert.deepEqual(await legacy.page.evaluate(() => window.__nekaApp.game.scene.getScenes(true).map(scene => scene.scene.key)), ['Camp']);
  assert.equal(await legacy.page.getByRole('button', { name: '继续本趟' }).isVisible(), true);
  assert.equal(await legacy.page.getByRole('button', { name: '留在营地' }).isVisible(), true);
  await legacy.page.screenshot({ path: path.join(evidenceDirectory, 'saved-run-choice-1280x720.png'), fullPage: true });
  assert.equal(await legacy.page.evaluate(key => localStorage.getItem(key), SAVE_KEY), legacyRun);
  await legacy.page.getByRole('button', { name: '留在营地' }).click();
  await legacy.page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Camp'
    && window.__nekaFormal.snapshot().activeCampService === null);
  assert.equal(await legacy.page.evaluate(() => window.__nekaFormal.snapshot().roomNumber), 1);
  assert.equal(await legacy.page.evaluate(key => localStorage.getItem(key), SAVE_KEY), legacyRun,
    'staying in Camp leaves the unfinished expedition bytes unchanged');
  assert.equal(await legacy.page.locator('#resume-saved-run-button').isVisible(), true);
  const legacyRunId = await legacy.page.evaluate(() => window.__nekaApp.session.snapshot().expedition.runId);
  await legacy.page.locator('#resume-saved-run-button').click();
  await legacy.page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition');
  assert.equal(await legacy.page.evaluate(() => window.__nekaApp.session.snapshot().expedition.runId), legacyRunId);
  await legacy.page.reload();
  await legacy.page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Camp'
    && window.__nekaFormal.snapshot().activeCampService === 'saved-run');
  await legacy.page.getByRole('button', { name: '留在营地' }).click();
  await legacy.page.waitForFunction(() => window.__nekaFormal.snapshot().activeCampService === null);

  await legacy.page.locator('#save-manager-open').click();
  const legacyCard = slotCard(legacy.page, 'slot-1');
  assert.equal(await legacyCard.getAttribute('data-slot-state'), 'valid');
  assert.match(await legacyCard.textContent(), /未结束远征：断碑外缘/);
  assert.equal(await legacyCard.locator('[data-save-slot-action="continue"]').count(), 1);
  await legacy.page.screenshot({ path: path.join(evidenceDirectory, 'legacy-run-summary-1280x720.png'), fullPage: true });
  await legacy.page.locator('[data-save-slot-action="create"][data-slot-id="slot-2"]').click();
  await legacy.page.locator('#save-create-confirm-button').click();
  await legacy.page.waitForFunction(() => window.__nekaApp.saveSlots.activeSlotId === 'slot-2'
    && window.__nekaFormal.snapshot().phase === 'camp');
  const slotTwoBytes = await legacy.page.evaluate(key => localStorage.getItem(key), SLOT_TWO_KEY);
  assert.ok(slotTwoBytes);
  assert.equal(JSON.parse(slotTwoBytes).schemaVersion, 1);
  assert.equal(await legacy.page.evaluate(key => localStorage.getItem(key), ACTIVE_SLOT_KEY), 'slot-2');
  assert.equal(await legacy.page.evaluate(key => localStorage.getItem(key), SAVE_KEY), legacyRun,
    'creating a new slot preserves the legacy run bytes');

  const managerViewports = [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 568, height: 320 },
    { width: 1024, height: 768 },
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
    { width: 2560, height: 1080 },
  ];
  for (const viewport of managerViewports) {
    await legacy.page.setViewportSize(viewport);
    await legacy.page.waitForFunction(() => {
      const dialog = document.querySelector('#service-window');
      return dialog?.open && dialog.getBoundingClientRect().width > 0;
    });
    const layout = await legacy.page.evaluate(() => {
      const rect = document.querySelector('#service-window').getBoundingClientRect();
      const content = document.querySelector('#service-content');
      return {
        x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom,
        scrollHeight: content.scrollHeight, clientHeight: content.clientHeight,
        overflowY: getComputedStyle(content).overflowY,
      };
    });
    assert.ok(layout.x >= 0 && layout.y >= 0 && layout.right <= viewport.width && layout.bottom <= viewport.height,
      'save manager dialog stays within ' + viewport.width + 'x' + viewport.height + ': ' + JSON.stringify(layout));
    assert.ok(['auto', 'scroll'].includes(layout.overflowY), 'dialog content remains scrollable when needed');
    if (viewport.height <= 568) assert.ok(layout.scrollHeight > layout.clientHeight,
      'long slot summaries scroll inside ' + viewport.width + 'x' + viewport.height);
    report.viewportCases.push({
      viewport: viewport.width + 'x' + viewport.height,
      dialogFits: true,
      contentScrollsWhenNeeded: layout.scrollHeight > layout.clientHeight,
      contentOverflowY: layout.overflowY,
    });
    await legacy.page.screenshot({
      path: path.join(evidenceDirectory, 'save-manager-' + viewport.width + 'x' + viewport.height + '.png'),
      fullPage: true,
    });
  }
  await legacy.page.setViewportSize({ width: 1280, height: 720 });

  await legacy.page.reload();
  await legacy.page.waitForFunction(() => window.__nekaFormal?.ready === true
    && window.__nekaFormal.snapshot().scene === 'Camp');
  assert.equal(await legacy.page.evaluate(() => window.__nekaApp.saveSlots.activeSlotId), 'slot-2');
  assert.equal(await legacy.page.evaluate(() => window.__nekaFormal.snapshot().activeCampService), null);
  assert.equal(await legacy.page.evaluate(key => localStorage.getItem(key), SLOT_TWO_KEY), slotTwoBytes,
    'boot and preview do not rewrite the selected new slot');

  await legacy.page.locator('#save-manager-open').click();
  await slotCard(legacy.page, 'slot-1').locator('[data-save-slot-action="select"]').click();
  await legacy.page.waitForFunction(() => window.__nekaApp.saveSlots.activeSlotId === 'slot-1'
    && window.__nekaFormal.snapshot().activeCampService === 'saved-run');
  assert.equal(await legacy.page.evaluate(() => window.__nekaFormal.snapshot().scene), 'Camp');
  await legacy.page.getByRole('button', { name: '继续本趟' }).click();
  await legacy.page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition');
  assert.equal(await legacy.page.evaluate(() => window.__nekaFormal.snapshot().roomNumber), 1);
  assert.equal(await legacy.page.evaluate(key => localStorage.getItem(key), SLOT_TWO_KEY), slotTwoBytes);
  assert.deepEqual(legacy.errors, []);
  results.push('Legacy v1 run stays in Camp until explicitly resumed; staying is read-only; slot creation/switching are isolated.');
  await legacy.context.close();

  const slotOneBytes = JSON.stringify(createInitialSave());
  const alternateRun = runBytes('alternate-slot-run');
  const alternateSlot = await openPage(browser, started.url, {
    viewport: { width: 1280, height: 720 },
    storage: {
      [SAVE_KEY]: slotOneBytes,
      [SLOT_TWO_KEY]: alternateRun,
      [ACTIVE_SLOT_KEY]: 'slot-1',
    },
  });
  await alternateSlot.page.locator('#save-manager-open').click();
  await slotCard(alternateSlot.page, 'slot-2').locator('[data-save-slot-action="select"]').click();
  await alternateSlot.page.waitForFunction(() => window.__nekaApp.saveSlots.activeSlotId === 'slot-2'
    && window.__nekaFormal.snapshot().scene === 'Camp'
    && window.__nekaFormal.snapshot().activeCampService === 'saved-run');
  assert.equal(await alternateSlot.page.evaluate(key => localStorage.getItem(key), SLOT_TWO_KEY), alternateRun);
  assert.equal(await alternateSlot.page.getByRole('button', { name: '继续本趟' }).isVisible(), true);
  assert.equal(await alternateSlot.page.getByRole('button', { name: '留在营地' }).isVisible(), true);
  assert.equal(await alternateSlot.page.evaluate(key => localStorage.getItem(key), SAVE_KEY), slotOneBytes);
  await alternateSlot.page.screenshot({ path: path.join(evidenceDirectory, 'selected-slot-run-choice.png'), fullPage: true });
  results.push('Selecting a slot with an unfinished run opens the explicit resume choice in Camp.');
  await alternateSlot.context.close();

  const corruptBytes = '{bad json';
  const unsupportedBytes = JSON.stringify({ schemaVersion: 99 });
  const invalidSlots = await openPage(browser, started.url, {
    viewport: { width: 1280, height: 720 },
    storage: {
      [SAVE_KEY]: JSON.stringify(createInitialSave()),
      [SLOT_TWO_KEY]: corruptBytes,
      [SLOT_THREE_KEY]: unsupportedBytes,
    },
  });
  await invalidSlots.page.locator('#save-manager-open').click();
  assert.equal(await slotCard(invalidSlots.page, 'slot-2').getAttribute('data-slot-state'), 'corrupt');
  assert.equal(await slotCard(invalidSlots.page, 'slot-3').getAttribute('data-slot-state'), 'unsupported');
  assert.equal(await slotCard(invalidSlots.page, 'slot-2').locator('button').count(), 0);
  assert.equal(await slotCard(invalidSlots.page, 'slot-3').locator('button').count(), 0);
  assert.equal(await invalidSlots.page.evaluate(key => localStorage.getItem(key), SLOT_TWO_KEY), corruptBytes);
  assert.equal(await invalidSlots.page.evaluate(key => localStorage.getItem(key), SLOT_THREE_KEY), unsupportedBytes);
  await invalidSlots.page.screenshot({ path: path.join(evidenceDirectory, 'invalid-slots-1280x720.png'), fullPage: true });
  assert.deepEqual(invalidSlots.errors, []);
  results.push('Corrupt and unsupported slots are labeled, not selectable or overwritable, and retain their original bytes.');
  await invalidSlots.context.close();

  const recovery = await openPage(browser, started.url, {
    viewport: { width: 1280, height: 720 },
    storage: {
      [SAVE_KEY]: corruptBytes,
      [SLOT_TWO_KEY]: JSON.stringify(createInitialSave()),
    },
  });
  assert.equal(await recovery.page.locator('#save-manager-recovery').isVisible(), true);
  await recovery.page.locator('#save-manager-recovery').click();
  assert.equal(await recovery.page.locator('#error-window').evaluate(dialog => dialog.open), false);
  await recovery.page.locator('[data-save-slot-action="select"][data-slot-id="slot-2"]').click();
  await recovery.page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Camp'
    && window.__nekaApp.saveSlots.activeSlotId === 'slot-2');
  assert.equal(await recovery.page.evaluate(key => localStorage.getItem(key), SAVE_KEY), corruptBytes,
    'recovery leaves the damaged legacy bytes untouched');
  assert.equal(await recovery.page.evaluate(key => localStorage.getItem(key), ACTIVE_SLOT_KEY), 'slot-2');
  assert.deepEqual(recovery.errors, []);
  results.push('A damaged active slot can be recovered by selecting a valid slot; the damaged bytes are preserved.');
  await recovery.context.close();

  const writeFailure = await openPage(browser, started.url, {
    viewport: { width: 1280, height: 720 },
    storage: { [SAVE_KEY]: JSON.stringify(createInitialSave()) },
    blockKey: ACTIVE_SLOT_KEY,
  });
  const activeBytes = await writeFailure.page.evaluate(key => localStorage.getItem(key), SAVE_KEY);
  await writeFailure.page.locator('#save-manager-open').click();
  await writeFailure.page.locator('[data-save-slot-action="create"][data-slot-id="slot-2"]').click();
  await writeFailure.page.locator('#save-create-confirm-button').click();
  await writeFailure.page.waitForFunction(() => document.querySelector('#save-manager-status').textContent.includes('写入失败'));
  assert.equal(await writeFailure.page.evaluate(() => window.__nekaApp.saveSlots.activeSlotId), 'slot-1');
  assert.equal(await writeFailure.page.evaluate(key => localStorage.getItem(key), ACTIVE_SLOT_KEY), null);
  assert.equal(await writeFailure.page.evaluate(key => localStorage.getItem(key), SLOT_TWO_KEY), null);
  assert.equal(await writeFailure.page.evaluate(key => localStorage.getItem(key), SAVE_KEY), activeBytes);
  assert.deepEqual(writeFailure.errors, []);
  results.push('Active-slot metadata write failure leaves the current slot and existing bytes unchanged.');
  await writeFailure.context.close();

  report.finishedAt = new Date().toISOString();
  await writeFile(path.join(evidenceDirectory, 'acceptance.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('save-management browser: ' + results.length + ' scenarios passed; errors=0; evidence=' + evidenceDirectory);
} catch (error) {
  errors.push(error.message);
  report.finishedAt = new Date().toISOString();
  await mkdir(evidenceDirectory, { recursive: true });
  await writeFile(path.join(evidenceDirectory, 'acceptance.json'), JSON.stringify(report, null, 2) + '\n');
  throw error;
} finally {
  await browser?.close();
  if (server && server.exitCode === null) server.kill();
}
