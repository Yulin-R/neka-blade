import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createInitialSave } from '../src/domain/progression.js';
import { SAVE_KEY } from '../src/domain/save-store.js';
import { openCampService } from './helpers/camp-service.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceRoot = path.resolve(root, process.env.NEKA_EVIDENCE_ROOT ?? 'evidence/dev-loop-20261212');
const evidenceDirectory = path.join(evidenceRoot, 't04-map-access');
const telemetry = { consoleErrors: [], pageErrors: [], failedRequests: [], ignoredFaviconRequests: [] };
const contexts = new Set();
const report = {
  suite: 'F17 formal map access browser acceptance',
  startedAt: new Date().toISOString(),
  fixtureNotes: {
    hardAccess: 'completedNormalDungeons only, with the character kept at Lv.1; an access-gate fixture, not a battle or settlement result.',
    questDisplay: 'completedMainQuests is pre-populated in a saved v1 profile to verify display sourcing; it is not battle evidence.',
  },
  scenarios: {},
  telemetry,
};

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

function waitForExit(child, timeout = 3000) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      child.off('exit', exited);
      resolve(false);
    }, timeout);
    const exited = () => {
      clearTimeout(timer);
      resolve(true);
    };
    child.once('exit', exited);
  });
}

async function stopServer(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  if (await waitForExit(child)) return;
  if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  assert.equal(await waitForExit(child), true, 'spawned server PID ' + child.pid + ' did not exit');
}

async function startServer() {
  const port = await availablePort();
  const child = spawn(process.execPath, [path.join(root, 'server.mjs')], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  let spawnError;
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  child.once('error', error => { spawnError = error; });
  const url = 'http://127.0.0.1:' + port;
  const deadline = Date.now() + 10_000;
  try {
    while (Date.now() < deadline) {
      if (output.includes(url)) return { child, url };
      if (spawnError) throw spawnError;
      if (child.exitCode !== null || child.signalCode !== null) throw new Error('Formal server exited early: ' + output);
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error('Formal server did not start in time: ' + output);
  } catch (error) {
    await stopServer(child);
    throw error;
  }
}

function isFavicon(url) {
  try { return new URL(url).pathname.toLowerCase() === '/favicon.ico'; }
  catch { return false; }
}

function watchPage(page, label) {
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const sourceUrl = message.location().url;
    if (sourceUrl.toLowerCase().endsWith('/favicon.ico')) {
      telemetry.ignoredFaviconRequests.push({ page: label, sourceUrl, message: message.text() });
      return;
    }
    telemetry.consoleErrors.push({ page: label, message: message.text(), sourceUrl });
  });
  page.on('pageerror', error => telemetry.pageErrors.push({ page: label, message: error.message }));
  page.on('requestfailed', request => {
    if (isFavicon(request.url())) {
      telemetry.ignoredFaviconRequests.push({ page: label, url: request.url(), error: request.failure()?.errorText ?? 'request failed' });
      return;
    }
    telemetry.failedRequests.push({
      page: label, url: request.url(), error: request.failure()?.errorText ?? 'request failed',
    });
  });
  page.on('response', response => {
    if (response.status() < 400) return;
    if (isFavicon(response.url())) {
      telemetry.ignoredFaviconRequests.push({ page: label, url: response.url(), status: response.status() });
      return;
    }
    telemetry.failedRequests.push({ page: label, url: response.url(), status: response.status() });
  });
}

async function one(locator, label) {
  assert.equal(await locator.count(), 1, label + ' must resolve to exactly one element');
  return locator;
}

async function oneId(page, container, id, containerName) {
  const global = await one(page.locator('#' + id), '#' + id + ' in the document');
  const scoped = await one(container.locator('#' + id), '#' + id + ' inside ' + containerName);
  assert.equal(await global.getAttribute('id'), id);
  return scoped;
}

function levelNumber(value, label) {
  const match = value.match(/Lv\.?\s*(\d+)/i);
  assert.ok(match, label + ' should show a level, received: ' + value);
  return Number(match[1]);
}

async function openCamp(browser, url, save, label) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  contexts.add(context);
  await context.addInitScript(({ key, initialSave }) => {
    localStorage.setItem(key, JSON.stringify(initialSave));
  }, { key: SAVE_KEY, initialSave: save });
  const page = await context.newPage();
  watchPage(page, label);
  const response = await page.goto(url);
  assert.equal(response.status(), 200);
  await page.waitForFunction(() => window.__nekaFormal?.ready === true
    && window.__nekaFormal.snapshot().scene === 'Camp', null, { timeout: 15_000 });
  await openCampService(page, 'loren');
  report.environment ??= await page.evaluate(() => ({
    browser: navigator.userAgent,
    viewport: { width: innerWidth, height: innerHeight, deviceScaleFactor: devicePixelRatio },
    phaserVersion: window.__nekaFormal.phaserVersion,
  }));

  const campPanel = await one(page.locator('#camp-panel'), '#camp-panel');
  assert.equal(await campPanel.isVisible(), true, '#camp-panel should be visible in camp');
  const routeCard = await one(campPanel.locator('.dungeon-card'), '.dungeon-card inside #camp-panel');
  assert.equal(await page.locator('.dungeon-card').count(), 1, 'only the current route is presented as an open route card');
  const regionName = await oneId(page, routeCard, 'dungeon-region-name', '.dungeon-card');
  const minimumLevel = await oneId(page, routeCard, 'dungeon-minimum-level', '.dungeon-card');
  const recommendedLevel = await oneId(page, routeCard, 'dungeon-recommended-level', '.dungeon-card');
  const currentLevel = await oneId(page, routeCard, 'dungeon-current-level', '.dungeon-card');
  const questStatus = await oneId(page, routeCard, 'dungeon-quest-state', '.dungeon-card');
  const accessStatus = await oneId(page, routeCard, 'dungeon-access-status', '.dungeon-card');
  const launchButton = await oneId(page, campPanel, 'launch-button', '#camp-panel');
  const launchByRole = await one(campPanel.getByRole('button', { name: '出征' }), 'accessible 出征 button');
  assert.equal(await launchByRole.evaluate(element => element.id), 'launch-button');

  const difficultyInputs = routeCard.locator('input[name="difficulty"]');
  assert.equal(await difficultyInputs.count(), 2, 'the current route should have normal and hard choices');
  const normalSelector = 'input[name="difficulty"][value="normal"]';
  const hardSelector = 'input[name="difficulty"][value="hard"]';
  const normalGlobal = await one(page.locator(normalSelector), 'normal difficulty input in the document');
  const hardGlobal = await one(page.locator(hardSelector), 'hard difficulty input in the document');
  const normalInput = await one(routeCard.locator(normalSelector), 'normal difficulty input inside .dungeon-card');
  const hardInput = await one(routeCard.locator(hardSelector), 'hard difficulty input inside .dungeon-card');
  assert.equal(await normalInput.getAttribute('value'), await normalGlobal.getAttribute('value'));
  assert.equal(await hardInput.getAttribute('value'), await hardGlobal.getAttribute('value'));
  const normalRadio = await one(routeCard.getByRole('radio', { name: '普通' }), '普通 difficulty radio');
  const hardRadio = await one(routeCard.getByRole('radio', { name: '高难' }), '高难 difficulty radio');
  assert.equal(await normalRadio.getAttribute('value'), 'normal');
  assert.equal(await hardRadio.getAttribute('value'), 'hard');

  const routeName = await one(routeCard.locator('.dungeon-name'), 'current route name');
  const routeText = (await regionName.innerText()) + ' ' + (await routeName.innerText());
  assert.match(routeText, /森之王庭/);
  assert.match(routeText, /断碑外缘/);
  const saveInStorage = async () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), SAVE_KEY);
  const state = async () => ({
    route: routeText,
    difficulty: await normalInput.isChecked() ? 'normal' : await hardInput.isChecked() ? 'hard' : null,
    minimumLevel: await minimumLevel.innerText(),
    recommendedLevel: await recommendedLevel.innerText(),
    currentLevel: await currentLevel.innerText(),
    accessStatus: await accessStatus.innerText(),
    questStatus: await questStatus.innerText(),
    launchEnabled: !(await launchButton.isDisabled()),
    saved: await saveInStorage(),
  });
  return { context, page, normalInput, hardInput, launchButton, state, saveInStorage };
}

async function capture(page, name) {
  await page.screenshot({ path: path.join(evidenceDirectory, name), fullPage: true });
}

async function waitForExpedition(page) {
  await page.waitForFunction(() => {
    const state = window.__nekaFormal?.snapshot();
    return state?.scene === 'Expedition' && state.phase === 'combat' && state.roomNumber === 1;
  }, null, { timeout: 15_000 });
  return page.evaluate(() => window.__nekaFormal.snapshot());
}

async function closeContext(context) {
  if (!context) return;
  contexts.delete(context);
  await context.close();
}

async function runAcceptance(browser, url) {
  const freshSave = createInitialSave();
  assert.equal(freshSave.schemaVersion, 1);
  const fresh = await openCamp(browser, url, freshSave, 'fresh-v1');
  try {
    const freshState = await fresh.state();
    assert.equal(await fresh.normalInput.isChecked(), true, 'normal difficulty is selected on a fresh save');
    assert.equal(levelNumber(freshState.minimumLevel, 'normal minimum'), 1);
    assert.equal(levelNumber(freshState.recommendedLevel, 'normal recommendation'), 1);
    assert.match(freshState.accessStatus, /可以出征|可出征|开放|可进入/);
    assert.match(freshState.questStatus, /尚未完成|未完成/);
    assert.deepEqual(freshState.saved.profile.completedMainQuests, []);
    assert.equal(freshState.saved.expedition, null);
    report.scenarios.freshMap = freshState;
    await capture(fresh.page, '01-fresh-map-normal-open.png');

    await fresh.hardInput.check();
    const blockedHard = await fresh.state();
    assert.equal(levelNumber(blockedHard.minimumLevel, 'hard minimum'), 1);
    assert.equal(levelNumber(blockedHard.recommendedLevel, 'hard recommendation'), 2);
    assert.match(blockedHard.accessStatus, /普通/);
    assert.match(blockedHard.accessStatus, /先|通关|前置/);
    assert.equal(blockedHard.launchEnabled, false, 'hard mode remains blocked until a shared normal clear exists');
    report.scenarios.hardRequiresNormalClear = blockedHard;
    await capture(fresh.page, '02-hard-blocked-before-normal-clear.png');

    await fresh.normalInput.check();
    assert.equal(await fresh.launchButton.isDisabled(), false);
    await capture(fresh.page, '03-normal-ready-to-launch.png');
    await fresh.launchButton.click();
    const normalSnapshot = await waitForExpedition(fresh.page);
    const normalSaved = await fresh.saveInStorage();
    assert.equal(normalSaved.expedition.difficulty, 'normal');
    assert.equal(normalSaved.expedition.dungeonId, 'forest-court-outer-edge');
    assert.deepEqual(normalSaved.profile.completedMainQuests, [], 'starting a run does not settle the main quest');
    report.scenarios.normalLaunch = { snapshot: normalSnapshot, savedDifficulty: normalSaved.expedition.difficulty,
      completedMainQuests: normalSaved.profile.completedMainQuests, settlementIds: normalSaved.settlementIds };
    await capture(fresh.page, '04-normal-expedition-started.png');
  } finally { await closeContext(fresh.context); }

  const hardSave = createInitialSave();
  hardSave.profile.completedNormalDungeons.push('forest-court-outer-edge');
  const hardMode = await openCamp(browser, url, hardSave, 'hard-lv1-access-fixture');
  try {
    const beforeLaunch = await hardMode.state();
    assert.equal(beforeLaunch.saved.profile.characters.wanderer.level, 1);
    assert.deepEqual(beforeLaunch.saved.profile.completedNormalDungeons, ['forest-court-outer-edge']);
    assert.deepEqual(beforeLaunch.saved.profile.completedMainQuests, [], 'the access fixture does not synthesize a quest settlement');
    assert.deepEqual(beforeLaunch.saved.settlementIds, [], 'the access fixture contains no settlement record');
    await hardMode.hardInput.check();
    const availableHard = await hardMode.state();
    assert.equal(levelNumber(availableHard.minimumLevel, 'hard minimum'), 1);
    assert.equal(levelNumber(availableHard.recommendedLevel, 'hard recommendation'), 2);
    assert.equal(levelNumber(availableHard.currentLevel, 'hard current level'), 1);
    assert.match(availableHard.accessStatus, /Lv\.?\s*1/);
    assert.match(availableHard.accessStatus, /推荐/);
    assert.match(availableHard.accessStatus, /Lv\.?\s*2/);
    assert.match(availableHard.accessStatus, /仍可出征|可以出征|可出征|可进入/);
    assert.equal(availableHard.launchEnabled, true, 'being below the recommended level is advisory only');
    assert.match(availableHard.questStatus, /尚未完成|未完成/);
    report.scenarios.hardLv1BelowRecommendation = availableHard;
    await capture(hardMode.page, '05-hard-lv1-recommendation-is-advisory.png');

    await hardMode.launchButton.click();
    const hardSnapshot = await waitForExpedition(hardMode.page);
    const hardSaved = await hardMode.saveInStorage();
    assert.equal(hardSaved.expedition.difficulty, 'hard');
    assert.equal(hardSaved.expedition.dungeonId, 'forest-court-outer-edge');
    assert.equal(hardSaved.profile.characters.wanderer.level, 1);
    report.scenarios.hardLaunch = { snapshot: hardSnapshot, savedDifficulty: hardSaved.expedition.difficulty,
      savedCharacterLevel: hardSaved.profile.characters.wanderer.level, fixture: report.fixtureNotes.hardAccess };
    await capture(hardMode.page, '06-hard-expedition-started.png');
  } finally { await closeContext(hardMode.context); }

  const questSave = createInitialSave();
  questSave.profile.completedMainQuests.push('outer-edge-survey');
  const questDisplay = await openCamp(browser, url, questSave, 'saved-quest-flag-fixture');
  try {
    const questState = await questDisplay.state();
    assert.deepEqual(questState.saved.profile.completedMainQuests, ['outer-edge-survey']);
    assert.deepEqual(questState.saved.profile.completedNormalDungeons, [], 'quest display state alone does not unlock hard mode');
    assert.match(questState.questStatus, /已完成/);
    assert.equal(questState.launchEnabled, true, 'the unrelated selected normal route remains available');
    await questDisplay.hardInput.check();
    const separatedGates = await questDisplay.state();
    assert.match(separatedGates.questStatus, /已完成/);
    assert.match(separatedGates.accessStatus, /普通/);
    assert.equal(separatedGates.launchEnabled, false, 'a quest marker without the shared normal clear does not unlock hard mode');
    report.scenarios.questDisplayReadsSavedCompletion = { state: separatedGates, fixture: report.fixtureNotes.questDisplay };
    await capture(questDisplay.page, '07-saved-quest-flag-and-hard-gate.png');
  } finally { await closeContext(questDisplay.context); }

  report.telemetry = telemetry;
  assert.deepEqual(telemetry.consoleErrors, [], 'application console errors should be empty');
  assert.deepEqual(telemetry.pageErrors, [], 'browser page errors should be empty');
  assert.deepEqual(telemetry.failedRequests, [], 'non-favicon browser request failures should be empty');
}

let server;
let browser;
let failure;
try {
  await mkdir(evidenceDirectory, { recursive: true });
  const started = await startServer();
  server = started.child;
  report.serverPid = server.pid;
  browser = await chromium.launch({
    headless: process.env.NEKA_TEST_HEADED !== '1',
    slowMo: Number(process.env.NEKA_TEST_SLOW_MO_MS ?? 0),
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}),
  });
  await runAcceptance(browser, started.url);
  report.passed = true;
} catch (error) {
  failure = error;
  report.passed = false;
  report.failure = { message: error.message, stack: error.stack };
} finally {
  for (const context of contexts) {
    try { await closeContext(context); }
    catch (error) { report.cleanupErrors ??= []; report.cleanupErrors.push('Browser context: ' + error.message); failure ??= error; }
  }
  if (browser) {
    try { await browser.close(); }
    catch (error) { report.cleanupErrors ??= []; report.cleanupErrors.push('Browser: ' + error.message); failure ??= error; }
  }
  if (server) {
    try { await stopServer(server); }
    catch (error) { report.cleanupErrors ??= []; report.cleanupErrors.push('Server PID ' + server.pid + ': ' + error.message); failure ??= error; }
  }
  report.telemetry = telemetry;
  report.finishedAt = new Date().toISOString();
  try { await writeFile(path.join(evidenceDirectory, 'acceptance.json'), JSON.stringify(report, null, 2) + '\n'); }
  catch (error) { failure ??= error; }
}

if (failure) {
  console.error('F17 map access browser acceptance failed: ' + failure.message);
  console.error('Evidence: ' + path.relative(root, evidenceDirectory));
  process.exitCode = 1;
} else {
  console.log('F17 map access acceptance passed: fresh normal entry, shared normal-clear gate, advisory Lv.2 recommendation, persisted difficulty, and saved quest-state display.');
  console.log('Evidence: ' + path.relative(root, evidenceDirectory));
}
