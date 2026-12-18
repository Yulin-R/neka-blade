import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { applyExperience, createInitialSave } from '../src/domain/progression.js';
import { SAVE_KEY, saveAtomically } from '../src/domain/save-store.js';
import { startExpedition, recordDropSpawn, recordDropPickup, recordEncounterHit, recordRoomClear, resolveRoomReward, advanceRoom, chooseCheckpoint, defeatBoss, finishVictory, abandonExpedition, DROP_SLOTS } from '../src/domain/expedition.js';
import { closeCampService, openCampService } from './helpers/camp-service.mjs';
import { resumeSavedRun } from './helpers/resume-saved-run.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidence = path.resolve(root, process.env.NEKA_EVIDENCE_ROOT ?? 'evidence/dev-loop-20261212', 't05-camp-story/browser');
const errors = [];
const contexts = new Set();
const report = { suite: 'F18 camp story', scenarios: [], errors, fixtureNotes: 'Checkpoint and boss-loot saves use legal domain transitions to isolate UI; they are not battle or three-room input evidence.' };
const wait = (page, predicate) => page.waitForFunction(predicate, null, { timeout: 20000 });
const bytes = page => page.evaluate(key => localStorage.getItem(key), SAVE_KEY);
const saved = async page => JSON.parse(await bytes(page));
async function shot(page, name) {
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: path.join(evidence, name + '.png') });
}
const ok = result => { assert.equal(result.ok, true, JSON.stringify(result)); return result.save; };
function checkpoint(id, initial = createInitialSave()) {
  let save = ok(startExpedition(initial, { runId: id }));
  for (let room = 1; room <= 3; room++) {
    for (const slot of Object.keys(DROP_SLOTS).filter(id => DROP_SLOTS[id].roomNumber === room)) {
      save = ok(recordDropSpawn(save, slot));
      save = ok(recordDropPickup(save, slot));
    }
    save = ok(recordEncounterHit(save));
    save = ok(recordRoomClear(save));
    save = ok(resolveRoomReward(save, { kind: 'upgrade' }));
    save = ok(advanceRoom(save));
  }
  return save;
}
function lootSave() {
  let save = ok(chooseCheckpoint(checkpoint('story-victory'), 'continue'));
  save = ok(recordEncounterHit(save));
  save = ok(defeatBoss(save));
  return ok(recordDropPickup(save, 'boss/guardian/core'));
}
async function startServer() {
  const probe = createServer();
  await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(0, '127.0.0.1', resolve); });
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  const child = spawn(process.execPath, ['server.mjs'], { cwd: root, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  const url = 'http://127.0.0.1:' + port;
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  return { child, url, ready: async () => {
    const deadline = Date.now() + 10000;
    while (!output.includes(url)) {
      if (child.exitCode !== null || Date.now() > deadline) throw new Error('Server failed: ' + output);
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  } };
}
async function stopServer(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise(resolve => child.once('exit', resolve));
  child.kill();
  await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 3000))]);
  if (child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await exited; }
  assert.ok(child.exitCode !== null || child.signalCode !== null);
}
async function open(browser, url, save) {
  assert.equal(saveAtomically({ setItem() {} }, save).ok, true, 'valid fixture');
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  contexts.add(context);
  await context.addInitScript(({ key, initial }) => {
    if (sessionStorage.getItem('story-fixture-loaded')) return;
    localStorage.setItem(key, JSON.stringify(initial));
    sessionStorage.setItem('story-fixture-loaded', '1');
  }, { key: SAVE_KEY, initial: save });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text()); });
  page.on('requestfailed', request => { if (!request.url().endsWith('/favicon.ico')) errors.push(request.url()); });
  page.on('response', response => { if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) errors.push(response.status() + ' ' + response.url()); });
  await page.goto(url);
  await wait(page, () => window.__nekaFormal?.ready === true && window.__nekaFormal.snapshot().scene !== 'Boot');
  report.environment ??= await page.evaluate(() => ({ browser: navigator.userAgent, phaser: Phaser.VERSION, width: innerWidth, height: innerHeight }));
  return page;
}
async function reload(page) { await page.reload(); await wait(page, () => window.__nekaFormal?.ready === true && window.__nekaFormal.snapshot().scene !== 'Boot'); }
async function closeContext(page) {
  const context = page.context();
  contexts.delete(context);
  await context.close();
}
async function camp(page) {
  await wait(page, () => window.__nekaFormal.snapshot().scene === 'Camp');
  await openCampService(page, 'loren');
}
async function abandon(page) {
  await resumeSavedRun(page);
  await page.locator('#pause-button').click();
  await wait(page, () => window.__nekaFormal.snapshot().paused === true);
  assert.equal(await page.getByRole('button', { name: '放弃并回营' }).isVisible(), true);
  let confirmation;
  page.once('dialog', dialog => {
    confirmation = dialog.message();
    dialog.accept();
  });
  await page.locator('#abandon-button').click();
  assert.equal(confirmation, '放弃本趟并回到营地？本趟经验会结算，未带回材料按失败规则损失。');
  await camp(page);
}
async function run(browser, url) {
  const initial = createInitialSave();
  const fresh = await open(browser, url, initial);
  await camp(fresh);
  assert.equal(await fresh.locator('#camp-story-prompt').count(), 1);
  assert.equal(await fresh.locator('#camp-story-prompt').getAttribute('data-dialogue-id'), 'S01');
  assert.match(await fresh.locator('#camp-story-text').innerText(), /鹿径的哨线断了/);
  assert.equal(await fresh.locator('#launch-button').isEnabled(), true);
  assert.equal(await bytes(fresh), JSON.stringify(initial), 'render must not write receipts');
  await shot(fresh, '01-fresh-intro');
  await closeCampService(fresh);
  await openCampService(fresh, 'miru');
  await fresh.locator('#camp-archive > summary').click();
  assert.doesNotMatch(await fresh.locator('#camp-archive').innerText(), /命令的源头/);
  await fresh.locator('#camp-archive > summary').press('Enter');
  assert.equal((await saved(fresh)).expedition, null, 'summary Enter must not launch');
  assert.equal(await bytes(fresh), JSON.stringify(initial));
  await closeCampService(fresh);
  await openCampService(fresh, 'loren');
  await fresh.locator('#camp-story-ack').click();
  assert.equal(await fresh.locator('#camp-story-prompt').isVisible(), false);
  assert.deepEqual((await saved(fresh)).profile.campStoryRead, ['S01']);
  await reload(fresh);
  assert.equal(await fresh.locator('#camp-story-prompt').isVisible(), false);
  await openCampService(fresh, 'loren');
  const readBytes = await bytes(fresh);
  await fresh.locator('#camp-briefing > summary').click();
  assert.match(await fresh.locator('#camp-briefing').innerText(), /鹿径/);
  assert.equal(await bytes(fresh), readBytes);
  await shot(fresh, '02-intro-acknowledged-revisit');
  report.scenarios.push('legacy read-only render, explicit acknowledgement, reload and summary keyboard');
  await closeCampService(fresh);
  await openCampService(fresh, 'loren');
  await fresh.locator('#launch-button').click();
  await wait(fresh, () => window.__nekaFormal.snapshot().scene === 'Expedition');
  await abandon(fresh);
  assert.equal(await fresh.locator('#camp-return-text').getAttribute('data-dialogue-id'), 'S10');
  assert.equal((await saved(fresh)).profile.completedMainQuests.includes('outer-edge-survey'), false);
  assert.ok((await fresh.locator('#camp-return-summary').innerText()).includes('经验 +0'));
  await shot(fresh, '03-real-launch-abandon');
  await reload(fresh);
  assert.equal(await fresh.locator('#camp-return-panel').isVisible(), false);
  report.scenarios.push('real UI launch and abandon, S10, no completion and transient result cleared on reload');
  await closeContext(fresh);
  const skipped = await open(browser, url, initial);
  await camp(skipped);
  await skipped.locator('#launch-button').click();
  await wait(skipped, () => window.__nekaFormal.snapshot().scene === 'Expedition');
  assert.equal(Object.hasOwn((await saved(skipped)).profile, 'campStoryRead'), false, 'dialogue acknowledgement is optional');
  await abandon(skipped);
  assert.equal(await skipped.locator('#camp-story-prompt').getAttribute('data-dialogue-id'), 'S01');
  report.scenarios.push('skip intro without receipt and launch normally');
  await closeContext(skipped);
  const withdrawn = await open(browser, url, checkpoint('story-withdraw'));
  await resumeSavedRun(withdrawn);
  const checkpointBytes = await bytes(withdrawn);
  await withdrawn.evaluate(() => { window.__storySetItem = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new Error('controlled settlement failure'); }; });
  await withdrawn.locator('#withdraw-button').click();
  assert.equal(await bytes(withdrawn), checkpointBytes);
  assert.equal(await withdrawn.evaluate(() => window.__nekaApp.campReturn), null, 'failed settlement must not invent a return');
  assert.equal(await withdrawn.locator('#camp-return-panel').isVisible(), false);
  await withdrawn.evaluate(() => { Storage.prototype.setItem = window.__storySetItem; });
  await withdrawn.locator('#retry-button').click();
  await resumeSavedRun(withdrawn);
  await withdrawn.locator('#withdraw-button').click();
  await camp(withdrawn);
  assert.equal(await withdrawn.locator('#camp-return-text').getAttribute('data-dialogue-id'), 'S09');
  assert.deepEqual((await saved(withdrawn)).profile.materials, { ironScrap: 9, forestCrystal: 3, brokenTabletCore: 0 });
  assert.match(await withdrawn.locator('#camp-return-summary').innerText(), /铁屑 9.*林晶 3/);
  assert.match(await withdrawn.locator('#camp-return-summary').innerText(), /损失：无/);
  await shot(withdrawn, '04-withdrawal-fixture');
  report.scenarios.push('legal checkpoint fixture, failed settlement has no response, recovery and exact withdrawal materials');
  await closeContext(withdrawn);
  const failureSave = ok(chooseCheckpoint(checkpoint('story-failure'), 'continue'));
  const expectedFailure = abandonExpedition(failureSave, failureSave.expedition.runId);
  const failed = await open(browser, url, failureSave);
  await abandon(failed);
  assert.deepEqual(await saved(failed), expectedFailure.save);
  assert.match(await failed.locator('#camp-return-summary').innerText(), /损失：铁屑 9、林晶 3/);
  assert.ok((await failed.locator('#camp-return-summary').innerText()).includes('经验 +' + expectedFailure.settlement.experience));
  await shot(failed, '05-failure-loss-fixture');
  report.scenarios.push('legal boss-phase failure fixture with actual retained XP and lost materials');
  await closeContext(failed);
  const loot = lootSave();
  const expectedVictory = finishVictory(loot);
  const winner = await open(browser, url, loot);
  await resumeSavedRun(winner);
  await winner.keyboard.down('ArrowRight');
  await wait(winner, () => window.__nekaFormal.snapshot().nearExit);
  await winner.keyboard.up('ArrowRight');
  await winner.locator('#victory-button').click();
  await camp(winner);
  assert.deepEqual(await saved(winner), expectedVictory.save);
  assert.equal(await winner.locator('#camp-story-prompt').getAttribute('data-dialogue-id'), 'S11');
  await closeCampService(winner);
  await openCampService(winner, 'miru');
  await winner.locator('#camp-archive > summary').click();
  assert.match(await winner.locator('#camp-archive').innerText(), /命令的源头/);
  await shot(winner, '06-victory-ending-archive');
  const victoryBytes = await bytes(winner);
  await winner.locator('#camp-archive > summary').press('Enter');
  assert.equal(await bytes(winner), victoryBytes);
  await reload(winner);
  await camp(winner);
  assert.equal(await winner.locator('#camp-story-prompt').getAttribute('data-dialogue-id'), 'S11');
  await winner.locator('#camp-story-ack').click();
  const acknowledged = await saved(winner);
  await reload(winner);
  assert.equal(await winner.locator('#camp-story-prompt').isVisible(), false);
  await openCampService(winner, 'loren');
  await winner.locator('#camp-briefing > summary').click();
  assert.match(await winner.locator('#camp-briefing').innerText(), /旧路还需要巡查/);
  assert.deepEqual(await saved(winner), acknowledged);
  await shot(winner, '07-ending-acknowledged-repeat-briefing');
  await winner.locator('#launch-button').click();
  await wait(winner, () => window.__nekaFormal.snapshot().scene === 'Expedition');
  await abandon(winner);
  assert.equal((await saved(winner)).profile.completedMainQuests.includes('outer-edge-survey'), true);
  assert.equal(await winner.locator('#camp-story-prompt').isVisible(), false);
  report.scenarios.push('legal boss-loot fixture, real safe-exit UI, ending reload, free archive, S12 and later failure');
  await closeContext(winner);
  const capped = await open(browser, url, checkpoint('story-capped', applyExperience(acknowledged, 'wanderer', 1650)));
  await resumeSavedRun(capped);
  await capped.locator('#withdraw-button').click();
  await camp(capped);
  assert.equal(await capped.locator('#camp-return-text').getAttribute('data-dialogue-id'), '');
  assert.match(await capped.locator('#camp-return-summary').innerText(), /已达经验上限/);
  assert.ok((await capped.locator('#camp-return-summary').innerText()).includes('经验 +0'));
  await shot(capped, '09-completed-withdrawal-experience-cap');
  report.scenarios.push('completed survey withdrawal stays generic and capped experience reports actual credited amount');
  await closeContext(capped);
  const broken = await open(browser, url, initial);
  await camp(broken);
  const old = await bytes(broken);
  await broken.evaluate(() => { window.__storySetItem = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new Error('controlled receipt failure'); }; });
  await broken.locator('#camp-story-ack').click();
  assert.equal(await bytes(broken), old);
  assert.equal(await broken.locator('#save-error').isVisible(), true);
  await shot(broken, '08-receipt-storage-failure');
  await broken.evaluate(() => { Storage.prototype.setItem = window.__storySetItem; });
  await broken.locator('#retry-button').click();
  await camp(broken);
  assert.equal(await broken.locator('#camp-story-prompt').isVisible(), true);
  assert.equal(await bytes(broken), old);
  await broken.locator('#camp-story-ack').click();
  assert.deepEqual((await saved(broken)).profile.campStoryRead, ['S01']);
  report.scenarios.push('failed receipt write retains bytes, global guard, reload recovery and pending prompt');
  await closeContext(broken);
  assert.deepEqual(errors, []);
}
let server, browser, failure;
try {
  await mkdir(evidence, { recursive: true });
  server = await startServer();
  report.serverPid = server.child.pid;
  await server.ready();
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
  if (server) { try { await stopServer(server.child); } catch (error) { failure ??= error; } }
  report.passed = !failure;
  report.finishedAt = new Date().toISOString();
  await writeFile(path.join(evidence, 'acceptance.json'), JSON.stringify(report, null, 2));
}
if (failure) { console.error(failure); process.exitCode = 1; }
else console.log('F18 camp story acceptance passed: ' + report.scenarios.length + ' scenario groups; errors 0. Evidence: ' + path.relative(root, evidence));
