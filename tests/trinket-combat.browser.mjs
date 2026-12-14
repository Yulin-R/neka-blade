import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createInitialSave } from '../src/domain/progression.js';
import { craftEchoBuckle, upgradeEchoBuckle, equipTrinket } from '../src/domain/trinkets.js';
import { SAVE_KEY, saveAtomically } from '../src/domain/save-store.js';
import { openCampService } from './helpers/camp-service.mjs';
import { moveMouseToWorldPoint } from './helpers/browser-coordinates.mjs';
import { resumeSavedRun } from './helpers/resume-saved-run.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidence = path.resolve(root, process.env.NEKA_EVIDENCE_ROOT ?? 'evidence/t09-echo-buckle', 'combat-browser');
const errors = [];
const report = { suite: 'T09 trinket real-input combat', scenarios: [], errors,
  fixtureNotes: 'Valid camp fixtures provide an owned/equipped buckle and optional ordinary bow. Launch, movement, parry and heavy attack use real UI/keyboard input; no actor, damage or focus mutations. Simulation ticks are held during browser transport; this does not measure human or wall-clock timing.' };
const state = page => page.evaluate(() => window.__nekaFormal.snapshot());
const trinket = page => page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').trinketSnapshot());
const ok = result => { assert.equal(result.ok, true, JSON.stringify(result)); return result.save; };

function campFixture(level, weapon) {
  let save = createInitialSave();
  if (level !== null) {
    save.profile.knownRecipes.push('echo-buckle');
    save.profile.materials = { ironScrap: 18, forestCrystal: 6, brokenTabletCore: 1 };
    save = ok(craftEchoBuckle(save));
    if (level === 1) save = ok(upgradeEchoBuckle(save));
    save = ok(equipTrinket(save, 'wanderer', 'echo-buckle'));
  }
  if (weapon === 'bow') {
    save.profile.discoveredWeapons.push('bow');
    save.profile.unlockedStartingWeapons.push('bow');
  }
  assert.equal(saveAtomically({ setItem() {} }, save).ok, true);
  return save;
}

async function startServer() {
  const probe = createServer();
  await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(0, '127.0.0.1', resolve); });
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  const child = spawn(process.execPath, ['server.mjs'], { cwd: root, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  const url = 'http://127.0.0.1:' + port;
  const deadline = Date.now() + 10000;
  try {
    while (!output.includes(url)) {
      if (child.exitCode !== null || Date.now() >= deadline) throw new Error('Server failed: ' + output);
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return { child, url };
  } catch (error) { child.kill(); throw error; }
}

async function wait(page, predicate, argument) {
  await page.evaluate(({ source, argument }) => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    let observation = window.__trinketObservation;
    if (!observation) {
      const tick = scene.tick;
      observation = window.__trinketObservation = { held: true, target: () => true };
      scene.tick = function (...args) {
        if (observation.held) return;
        const result = tick.apply(this, args);
        if (observation.target()) observation.held = true;
        return result;
      };
      observation.restore = () => { scene.tick = tick; delete window.__trinketObservation; };
    }
    observation.target = new Function('argument', 'return (' + source + ')(argument);').bind(null, argument);
    observation.held = Boolean(observation.target());
  }, { source: predicate.toString(), argument });
  await page.waitForFunction(() => window.__trinketObservation.held, null, { timeout: 15000 });
}

async function press(page, key, receipts) {
  const tick = (await state(page)).simulationTicks;
  await page.keyboard.press(key);
  const received = await page.evaluate(({ key, tick }) => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return { key, tick, deliveredTick: scene.metrics.simulationTicks,
      received: scene.pendingEdges.has({ q: 'parry', k: 'heavy' }[key]) };
  }, { key, tick });
  assert.equal(received.deliveredTick, tick);
  assert.equal(received.received, true);
  receipts.push(received);
}

async function run(browser, url, level, weapon) {
  const label = (level === null ? 'none' : 'level-' + level) + '-' + weapon;
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const initial = campFixture(level, weapon);
  await context.addInitScript(({ key, save }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(save));
  }, { key: SAVE_KEY, save: initial });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(label + ': ' + error.message));
  page.on('console', message => { if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text()); });
  page.on('requestfailed', request => { if (!request.url().endsWith('/favicon.ico')) errors.push(request.url()); });
  const receipts = [];
  try {
    await page.goto(url);
    await page.waitForFunction(() => window.__nekaFormal?.ready && window.__nekaFormal.snapshot().scene === 'Camp');
    report.environment ??= { node: process.version, browser: browser.version(), phaser: await page.evaluate(() => Phaser.VERSION), viewport: { width: 1280, height: 720 } };
    await openCampService(page, 'loren');
    await page.locator('input[name="weapon"][value="' + weapon + '"]').check();
    await page.locator('#launch-button').click();
    await page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition' && window.__nekaFormal.snapshot().player.grounded);
    await wait(page, () => true);
    await page.keyboard.down('d');
    try {
      await wait(page, () => {
        const state = window.__nekaFormal.snapshot();
        const target = state.enemies.find(enemy => enemy.id === 'pursuer-a');
        return state.player.facing === 1 && target.x - state.player.x <= 42;
      });
    } finally { await page.keyboard.up('d'); }
    await wait(page, () => {
      const state = window.__nekaFormal.snapshot();
      const target = state.enemies.find(enemy => enemy.id === 'pursuer-a');
      return target.phase === 'telegraph' && target.phaseTick === 17 && state.combat.kind === 'idle';
    });
    await press(page, 'q', receipts);
    await wait(page, () => window.__nekaFormal.snapshot().combatEvents.some(event => event.type === 'parry'));
    const afterParry = await state(page);
    assert.equal(afterParry.liveResources.focus, 20);
    assert.equal(afterParry.playerCombat.guard, 2);
    await wait(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
    if (weapon === 'bow') {
      const target = (await state(page)).enemies.find(enemy => enemy.id === 'pursuer-a');
      await moveMouseToWorldPoint(page, 'Expedition', { x: target.x, y: target.y });
    }
    await press(page, 'k', receipts);
    await wait(page, () => window.__nekaFormal.snapshot().combatEvents.some(event => event.type === 'enemy_hit' && event.enemyId === 'pursuer-a'));
    const afterHeavy = await state(page);
    const reward = level === null ? 0 : level === 0 ? 5 : 8;
    assert.equal(afterHeavy.liveResources.focus, 20 + reward);
    assert.equal(afterHeavy.playerCombat.guard, 2);
    const gains = afterHeavy.combatEvents.filter(event => event.type === 'trinket_focus');
    assert.equal(gains.length, level === null ? 0 : 1);
    if (reward) assert.equal(gains[0].focusGain, reward);
    const buckle = await trinket(page);
    await page.screenshot({ path: path.join(evidence, label + '-counter.png') });
    await page.evaluate(() => window.__trinketObservation.restore());
    await page.reload();
    await resumeSavedRun(page);
    await wait(page, () => true);
    const restored = await state(page);
    assert.equal(restored.liveResources.focus, 0, 'reload restores room-entry resources');
    const restoredBuckle = await trinket(page);
    assert.equal(restoredBuckle?.windowRemainingTicks ?? 0, 0, 'reload discards the temporary parry window');
    report.scenarios.push({ label, afterParryFocus: 20, afterHeavyFocus: afterHeavy.liveResources.focus, gains,
      buckle, restoredBuckle, reloadFocus: restored.liveResources.focus, receipts, actorMutations: 0 });
  } catch (error) {
    await page.screenshot({ path: path.join(evidence, label + '-failure.png') }).catch(() => {});
    await writeFile(path.join(evidence, label + '-failure.json'), JSON.stringify({ error: error.message, state: await state(page).catch(() => null) }, null, 2));
    throw error;
  } finally {
    await page.evaluate(() => window.__trinketObservation?.restore()).catch(() => {});
    await context.close();
  }
}

let server;
let browser;
try {
  await mkdir(evidence, { recursive: true });
  server = await startServer();
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  browser = await chromium.launch({
    headless: process.env.NEKA_TEST_HEADED !== '1',
    slowMo: Number(process.env.NEKA_TEST_SLOW_MO_MS ?? 0),
    ...(executablePath ? { executablePath } : {}),
  });
  for (const [level, weapon] of [[null, 'blade'], [0, 'blade'], [1, 'blade'], [1, 'bow']]) await run(browser, server.url, level, weapon);
  assert.deepEqual(errors, []);
  await writeFile(path.join(evidence, 'acceptance.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('Trinket combat: ' + report.scenarios.length + '/4 passed; real parry/heavy inputs, blade/bow, base/+1, reload and zero actor mutations.');
} finally {
  if (browser) await browser.close();
  if (server?.child.exitCode === null) {
    const exited = new Promise(resolve => server.child.once('exit', resolve));
    server.child.kill();
    await exited;
  }
}
