import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createInitialSave, craftStartingBow } from '../src/domain/progression.js';
import { SAVE_KEY, saveAtomically } from '../src/domain/save-store.js';
import { startExpedition, recordDropSpawn, recordDropPickup, recordRoomClear, prepareRewardOffers, resolveRoomReward, advanceRoom, chooseCheckpoint, defeatBoss, finishVictory, DROP_SLOTS } from '../src/domain/expedition.js';
import { closeCampService, openCampService } from './helpers/camp-service.mjs';
import { resumeSavedRun } from './helpers/resume-saved-run.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidence = path.resolve(root, process.env.NEKA_EVIDENCE_ROOT ?? 'evidence/t09-echo-buckle', 'workshop');
const contexts = new Set();
const errors = [];
const report = { suite: 'T09 F08/F18 echo-buckle workshop', startedAt: new Date().toISOString(), scenarios: [], errors,
  fixtureNotes: 'Legal domain transitions construct completed-victory profiles and sufficient inventory. Tests isolate camp UI, storage and equipment locking; they do not establish a fresh-save combat or boss victory route.' };
const ok = result => { assert.equal(result.ok, true, JSON.stringify(result)); return result.save; };
const bytes = page => page.evaluate(key => localStorage.getItem(key), SAVE_KEY);
const saved = async page => JSON.parse(await bytes(page));
const wait = (page, predicate) => page.waitForFunction(predicate, null, { timeout: 15000 });

function victory(id, initial = createInitialSave(), discoverBow = false) {
  let save = ok(startExpedition(initial, { runId: id }));
  for (let room = 1; room <= 3; room++) {
    for (const slotId of Object.keys(DROP_SLOTS).filter(id => DROP_SLOTS[id].roomNumber === room)) {
      save = ok(recordDropSpawn(save, slotId));
      save = ok(recordDropPickup(save, slotId));
    }
    save = ok(recordRoomClear(save));
    if (discoverBow && room === 1) {
      save = ok(prepareRewardOffers(save, () => 0));
      save = ok(resolveRoomReward(save, { kind: 'draw', candidateIndex: 1 }));
    } else save = ok(resolveRoomReward(save, { kind: 'upgrade' }));
    save = ok(advanceRoom(save));
  }
  save = ok(chooseCheckpoint(save, 'continue'));
  save = ok(defeatBoss(save));
  save = ok(recordDropPickup(save, 'boss/guardian/core'));
  return ok(finishVictory(save));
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
  while (!output.includes(url)) {
    if (child.exitCode !== null || Date.now() > deadline) { child.kill(); throw new Error('Server startup: ' + output); }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  return { child, url };
}

async function open(browser, url, save) {
  assert.equal(saveAtomically({ setItem() {} }, save).ok, true, 'fixture must be a valid formal save');
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  contexts.add(context);
  await context.addInitScript(({ key, initial }) => {
    if (sessionStorage.getItem('buckle-fixture')) return;
    localStorage.setItem(key, JSON.stringify(initial));
    sessionStorage.setItem('buckle-fixture', '1');
  }, { key: SAVE_KEY, initial: save });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text()); });
  page.on('requestfailed', request => { if (!request.url().endsWith('/favicon.ico')) errors.push(request.url()); });
  page.on('response', response => { if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) errors.push(response.status() + ' ' + response.url()); });
  await page.goto(url);
  await wait(page, () => window.__nekaFormal?.ready === true && window.__nekaFormal.snapshot().scene === 'Camp');
  await openCampService(page, 'bulo');
  report.environment ??= await page.evaluate(() => ({ browser: navigator.userAgent, phaser: Phaser.VERSION, width: innerWidth, height: innerHeight }));
  return page;
}
async function closePage(page) {
  const context = page.context();
  contexts.delete(context);
  await context.close();
}
async function reload(page) {
  await page.reload();
  await wait(page, () => window.__nekaFormal?.ready === true && window.__nekaFormal.snapshot().scene !== 'Boot');
  const state = await page.evaluate(() => window.__nekaFormal.snapshot());
  if (state.activeCampService === 'saved-run') await resumeSavedRun(page);
  if ((await page.evaluate(() => window.__nekaFormal.snapshot().scene)) === 'Camp') {
    await openCampService(page, 'bulo');
  }
}
async function shot(page, name, panel = true) {
  if (panel) await page.locator('#trinket-panel').scrollIntoViewIfNeeded();
  else await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: path.join(evidence, name + '.png') });
}
async function operation(page, method, args = []) {
  return page.evaluate(({ method, args }) => window.__nekaApp[method](...args), { method, args });
}
async function rejectUnchanged(page, method, reason, args) {
  const before = await bytes(page);
  assert.equal((await operation(page, method, args)).reason, reason);
  assert.equal(await bytes(page), before);
  assert.equal(await page.evaluate(() => window.__nekaApp.session.error), null);
}
async function failThenRetry(page, selector, name) {
  const before = await bytes(page);
  await page.evaluate(() => {
    window.__trinketSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function () { throw new Error('controlled trinket write failure'); };
  });
  await page.locator(selector).click();
  assert.equal(await bytes(page), before);
  assert.deepEqual(await page.evaluate(() => window.__nekaApp.session.snapshot()), JSON.parse(before));
  assert.equal(await page.locator('#save-error').isVisible(), true);
  await shot(page, name + '-failure', false);
  await page.evaluate(() => { Storage.prototype.setItem = window.__trinketSetItem; delete window.__trinketSetItem; });
  await page.locator('#retry-button').click();
  await wait(page, () => window.__nekaFormal.snapshot().scene === 'Camp' && window.__nekaFormal.snapshot().error === null);
  await openCampService(page, 'bulo');
  assert.equal(await bytes(page), before);
  await page.locator(selector).click();
  assert.notEqual(await bytes(page), before);
}

async function run(browser, url) {
  const freshSave = createInitialSave();
  const fresh = await open(browser, url, freshSave);
  const freshBytes = await bytes(fresh);
  assert.equal(await fresh.locator('#craft-trinket-button').isDisabled(), true);
  assert.match(await fresh.locator('#trinket-recipe-state').innerText(), /配方未带回.*尚未制作.*未装备/);
  assert.match(await fresh.locator('#trinket-status').innerText(), /断碑守卫.*成功带回/);
  await rejectUnchanged(fresh, 'craftTrinket', 'recipe_unknown');
  await rejectUnchanged(fresh, 'equipTrinket', 'trinket_not_owned', ['echo-buckle']);
  await shot(fresh, '01-fresh-recipe-unavailable');
  await reload(fresh);
  assert.equal(await bytes(fresh), freshBytes, 'old v1 profile must not be rewritten by rendering or reload');
  report.scenarios.push('old-v1 render/reload preserve bytes; recipe and unowned equipment gates do not become global save errors');
  await closePage(fresh);

  const earned = victory('buckle-ui-first-win', createInitialSave(), true);
  const scarce = ok(craftStartingBow(earned));
  const poor = await open(browser, url, scarce);
  assert.equal(await poor.locator('#craft-trinket-button').isDisabled(), true);
  assert.match(await poor.locator('#trinket-cost').innerText(), /铁屑 10（持有 4）.*林晶 3（持有 1）.*断碑核心 1（持有 1）/);
  await rejectUnchanged(poor, 'craftTrinket', 'insufficient_materials');
  await shot(poor, '02-known-recipe-short-inventory');
  report.scenarios.push('known recipe with legitimately spent bow materials shows exact cost/current inventory and rejects crafting without a debit');
  await closePage(poor);

  const sufficient = victory('buckle-ui-second-win', earned);
  assert.deepEqual(sufficient.profile.materials, { ironScrap: 24, forestCrystal: 6, brokenTabletCore: 2 });
  const page = await open(browser, url, sufficient);
  assert.equal(await page.locator('#craft-trinket-button').isEnabled(), true);
  await shot(page, '03-ready-to-craft');
  await failThenRetry(page, '#craft-trinket-button', '04-craft');
  const crafted = await saved(page);
  assert.deepEqual(crafted.profile.materials, { ironScrap: 14, forestCrystal: 3, brokenTabletCore: 1 });
  assert.equal(crafted.profile.trinkets['echo-buckle'], 0);
  assert.equal(crafted.profile.characters.wanderer.trinketId ?? null, null);
  assert.equal(await page.locator('#trinket-panel').getAttribute('data-equipped'), 'false');
  await rejectUnchanged(page, 'craftTrinket', 'already_crafted');
  await reload(page);
  assert.equal(await page.locator('#trinket-name').innerText(), '返响扣');
  assert.match(await page.locator('#trinket-cost').innerText(), /回报 8 专注/);
  await shot(page, '05-crafted-not-equipped');
  report.scenarios.push('craft failure is atomic; retry debits 10/3/1 once, preserves manual equipment choice and survives refresh');

  await failThenRetry(page, '#equip-trinket-button', '06-equip');
  const equipped = await saved(page);
  assert.equal(equipped.profile.characters.wanderer.trinketId, 'echo-buckle');
  assert.deepEqual(equipped.profile.materials, crafted.profile.materials);
  const equippedBytes = await bytes(page);
  assert.equal((await operation(page, 'equipTrinket', ['echo-buckle'])).duplicate, true);
  assert.equal(await bytes(page), equippedBytes);
  await shot(page, '07-equipped-base-buckle');
  report.scenarios.push('equip failure leaves slot and materials intact; retry equips for free; identical equip writes no bytes');

  await failThenRetry(page, '#upgrade-trinket-button', '08-upgrade');
  const upgraded = await saved(page);
  assert.deepEqual(upgraded.profile.materials, { ironScrap: 6, forestCrystal: 0, brokenTabletCore: 1 });
  assert.equal(upgraded.profile.trinkets['echo-buckle'], 1);
  assert.equal(upgraded.profile.characters.wanderer.trinketId, 'echo-buckle');
  await rejectUnchanged(page, 'upgradeTrinket', 'upgrade_at_cap');
  await reload(page);
  assert.equal(await page.locator('#trinket-name').innerText(), '返响扣 +1');
  assert.match(await page.locator('#trinket-effect').innerText(), /回 8 专注/);
  assert.equal(await page.locator('#upgrade-trinket-button').isDisabled(), true);
  await shot(page, '09-upgraded-equipped-cap');
  report.scenarios.push('upgrade failure is atomic; retry debits 8/3 exactly, keeps equipment and persists +1/eight-focus cap');

  await failThenRetry(page, '#unequip-trinket-button', '10-unequip');
  assert.equal((await saved(page)).profile.characters.wanderer.trinketId, null);
  assert.deepEqual((await saved(page)).profile.materials, upgraded.profile.materials);
  await page.locator('#equip-trinket-button').focus();
  await page.locator('#equip-trinket-button').press('Enter');
  assert.equal((await saved(page)).profile.characters.wanderer.trinketId, 'echo-buckle');
  assert.equal((await saved(page)).expedition, null, 'button Enter must not launch');
  await page.locator('#unequip-trinket-button').press('Enter');
  assert.equal((await saved(page)).profile.characters.wanderer.trinketId, null);
  await page.locator('#equip-trinket-button').click();
  const bounds = await page.locator('#equip-trinket-button').boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 1280);
  assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= 720);
  await shot(page, '11-keyboard-accessible-slot');
  report.scenarios.push('unequip write failure is atomic; keyboard Enter equips/unequips without accidental launch; controls are visible in 1280x720');

  await closeCampService(page);
  await openCampService(page, 'loren');
  await page.locator('#launch-button').click();
  await wait(page, () => window.__nekaFormal.snapshot().scene === 'Expedition');
  assert.equal(await page.locator('#trinket-hud-name').innerText(), '返响扣 +1');
  assert.equal((await saved(page)).expedition.characterConfig.trinketId, 'echo-buckle');
  const lockedBytes = await bytes(page);
  for (const method of ['craftTrinket', 'upgradeTrinket']) await rejectUnchanged(page, method, 'configuration_locked');
  await rejectUnchanged(page, 'equipTrinket', 'configuration_locked', [null]);
  assert.equal(await bytes(page), lockedBytes);
  for (const selector of ['#craft-trinket-button', '#upgrade-trinket-button', '#equip-trinket-button', '#unequip-trinket-button']) {
    assert.equal(await page.locator(selector).isDisabled(), true);
  }
  await shot(page, '12-locked-expedition-hud', false);
  await reload(page);
  await wait(page, () => window.__nekaFormal.snapshot().scene === 'Expedition');
  assert.equal(await page.locator('#trinket-hud-name').innerText(), '返响扣 +1');
  assert.equal((await saved(page)).expedition.characterConfig.trinketId, 'echo-buckle');
  assert.equal(await bytes(page), lockedBytes);
  report.scenarios.push('launch snapshots equipped buckle; every configuration action/control locks; expedition HUD and saved slot survive refresh');
  assert.deepEqual(errors, []);
}

let server, browser, failure;
try {
  await mkdir(evidence, { recursive: true });
  server = await startServer();
  report.serverPid = server.child.pid;
  browser = await chromium.launch({
    headless: process.env.NEKA_TEST_HEADED !== '1',
    slowMo: Number(process.env.NEKA_TEST_SLOW_MO_MS ?? 0),
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}),
  });
  await run(browser, server.url);
} catch (error) { failure = error; report.failure = { message: error.message, stack: error.stack }; }
finally {
  for (const context of contexts) { try { await context.close(); } catch (error) { failure ??= error; } }
  if (browser) { try { await browser.close(); } catch (error) { failure ??= error; } }
  if (server && server.child.exitCode === null && server.child.signalCode === null) {
    const exited = new Promise(resolve => server.child.once('exit', resolve));
    server.child.kill();
    await exited;
  }
  report.serverStopped = !server || server.child.exitCode !== null || server.child.signalCode !== null;
  report.passed = !failure;
  report.finishedAt = new Date().toISOString();
  report.files = {};
  for (const file of ['src/main.js', 'index.html', 'styles.css', 'src/domain/trinkets.js', 'src/domain/save-store.js', 'server.mjs', 'tests/trinkets.browser.mjs', 'package-lock.json']) {
    report.files[file] = createHash('sha256').update(await readFile(path.join(root, file))).digest('hex');
  }
  await writeFile(path.join(evidence, 'acceptance.json'), JSON.stringify(report, null, 2) + '\n');
}
if (failure) { console.error(failure); process.exitCode = 1; }
else console.log('Echo-buckle workshop acceptance passed: ' + report.scenarios.length + ' scenario groups; errors 0. Evidence: ' + path.relative(root, evidence));
