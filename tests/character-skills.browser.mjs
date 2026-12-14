import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { advanceRoom, recordRoomClear, resolveRoomReward, startExpedition } from '../src/domain/expedition.js';
import { applyExperience, createInitialSave, learnTalent } from '../src/domain/progression.js';
import { SAVE_KEY } from '../src/domain/save-store.js';
import { closeCampService, openCampService } from './helpers/camp-service.mjs';
import { resumeSavedRun } from './helpers/resume-saved-run.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceRoot = process.env.NEKA_EVIDENCE_ROOT ? path.resolve(process.env.NEKA_EVIDENCE_ROOT)
  : path.join(root, 'evidence', 'dev-loop-20261212');
const evidenceDirectory = path.join(evidenceRoot, 't04-character-skills', 'browser');
const contexts = new Set();
const telemetry = { consoleErrors: [], pageErrors: [], failedRequests: [], ignoredFaviconRequests: [] };
const report = {
  suite: 'F04 Wanderer character skills browser acceptance',
  startedAt: new Date().toISOString(),
  fixtureNotes: {
    legacySave: 'A valid schema-v1 save with only the new skillLoadout field removed. It checks compatibility and remains byte-identical until the player selects a skill in camp.',
    combatSkills: 'Each active-skill route begins from a valid startExpedition result with focus=100. This resource fixture isolates affordability; the skill itself is cast with real keyboard input and combat actors are never seeded or mutated.',
  },
  scenarios: {}, telemetry,
};

async function availablePort() {
  const probe = createServer();
  await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(0, '127.0.0.1', resolve); });
  const { port } = probe.address();
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  return port;
}

function waitForExit(child, timeout = 3000) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
  return new Promise(resolve => {
    const timer = setTimeout(() => { child.off('exit', exited); resolve(false); }, timeout);
    const exited = () => { clearTimeout(timer); resolve(true); };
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
    cwd: root, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  let spawnError;
  child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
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
    const target = sourceUrl.toLowerCase().endsWith('/favicon.ico') ? telemetry.ignoredFaviconRequests : telemetry.consoleErrors;
    target.push({ page: label, sourceUrl, message: message.text() });
  });
  page.on('pageerror', error => telemetry.pageErrors.push({ page: label, message: error.message }));
  page.on('requestfailed', request => {
    const target = isFavicon(request.url()) ? telemetry.ignoredFaviconRequests : telemetry.failedRequests;
    target.push({ page: label, url: request.url(), error: request.failure()?.errorText ?? 'request failed' });
  });
  page.on('response', response => {
    if (response.status() < 400) return;
    const target = isFavicon(response.url()) ? telemetry.ignoredFaviconRequests : telemetry.failedRequests;
    target.push({ page: label, url: response.url(), status: response.status() });
  });
}

const snapshot = page => page.evaluate(() => window.__nekaFormal.snapshot());
const saveBytes = page => page.evaluate(key => localStorage.getItem(key), SAVE_KEY);
const saved = async page => JSON.parse(await saveBytes(page));
const synchronizedPages = new WeakMap();

async function synchronizeInputs(page) {
  const inputs = [];
  synchronizedPages.set(page, inputs);
  const press = page.keyboard.press.bind(page.keyboard);
  page.keyboard.press = async (key, options) => {
    const tick = (await snapshot(page)).simulationTicks;
    await press(key, options);
    const receipt = await page.evaluate(({ key, tick }) => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      const edge = { q: 'parry', f: 'characterSkill', r: 'retry' }[key];
      return { key, tick, deliveredTick: scene.metrics.simulationTicks,
        held: window.__skillObservation?.held, received: scene.pendingEdges.has(edge) };
    }, { key, tick });
    inputs.push(receipt);
    assert.equal(receipt.held, true, 'reaction tests hold the observed game tick');
    assert.equal(receipt.deliveredTick, tick, 'real input reaches the observed tick');
    assert.equal(receipt.received, true, 'real input reaches the game queue');
  };
  await waitFor(page, () => true);
}

async function waitFor(page, predicate, argument, timeout = 12_000) {
  if (synchronizedPages.has(page)) {
    const controlled = await page.evaluate(({ source, argument }) => {
      if (window.__nekaApp?.currentScene !== 'Expedition') return false;
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      let observation = window.__skillObservation;
      if (!observation) {
        const tick = scene.tick;
        observation = window.__skillObservation = { held: true, target: null };
        // Only the two reaction scenarios hold simulation time during browser transport.
        // Rendering-rate, pause and focus scenarios keep their original clock controls.
        scene.tick = function (...args) {
          if (observation.held) return;
          const result = tick.apply(this, args);
          if (observation.target()) observation.held = true;
          return result;
        };
        observation.restore = () => { scene.tick = tick; delete window.__skillObservation; };
      }
      observation.target = new Function('argument', 'return (' + source + ')(argument);').bind(null, argument);
      observation.held = Boolean(observation.target());
      return true;
    }, { source: predicate.toString(), argument });
    if (controlled) {
      await page.waitForFunction(() => window.__skillObservation.held, undefined, { timeout });
      return;
    }
  }
  await page.waitForFunction(predicate, argument, { timeout }).catch(async error => {
    let state;
    try { state = await snapshot(page); } catch { state = null; }
    throw new Error(error.message + ' | ' + JSON.stringify(state));
  });
}

async function newPage(browser, url, label, initialSave) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  contexts.add(context);
  if (initialSave) {
    await context.addInitScript(({ key, save }) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(save));
    },
      { key: SAVE_KEY, save: initialSave });
  }
  const page = await context.newPage();
  watchPage(page, label);
  const response = await page.goto(url);
  assert.equal(response?.status(), 200, label + ' should load the formal application');
  await waitFor(page, () => window.__nekaFormal?.ready
    && window.__nekaFormal.snapshot().scene !== 'Boot');
  const initial = await snapshot(page);
  if (initial.activeCampService === 'saved-run') await resumeSavedRun(page);
  return { context, page };
}

async function readyInCamp(page) {
  await waitFor(page, () => window.__nekaFormal?.ready
    && window.__nekaFormal.snapshot().scene === 'Camp' && window.__nekaFormal.snapshot().error === null);
  await openCampService(page, 'lanzhi');
}

async function readyInCombat(page) {
  await resumeSavedRun(page);
  await waitFor(page, () => {
    const state = window.__nekaFormal?.snapshot();
    return window.__nekaFormal?.ready && state?.scene === 'Expedition'
      && state.phase === 'combat' && state.simulationTicks > 0;
  }, undefined, 15_000);
}

async function closeContext(context) {
  if (!context) return;
  contexts.delete(context);
  try {
    for (const page of context.pages()) if (synchronizedPages.has(page)) {
      await page.evaluate(() => window.__skillObservation?.restore());
    }
  } finally { await context.close(); }
}

async function assertSkillChoices(page, passiveId, activeId) {
  const loadout = page.locator('#character-skill-loadout');
  assert.equal(await loadout.isVisible(), true, 'skill loadout is visible in camp');
  const passives = page.locator('input[name="character-passive"][data-skill-passive]');
  const actives = page.locator('input[name="character-active"][data-skill-active]');
  assert.equal(await passives.count(), 2, 'Wanderer has two passive choices');
  assert.equal(await actives.count(), 3, 'Wanderer has three active choices');
  assert.equal(await page.locator('input[name="character-passive"]:checked').count(), 1,
    'exactly one passive is selected');
  assert.equal(await page.locator('input[name="character-active"]:checked').count(), 1,
    'exactly one active is selected');
  assert.equal(await page.locator('[data-skill-passive="' + passiveId + '"]').isChecked(), true);
  assert.equal(await page.locator('[data-skill-active="' + activeId + '"]').isChecked(), true);
}

function createSkillRun(activeId, passiveId = 'flowing-mind', focus = 100, talents = []) {
  let save = createInitialSave();
  if (talents.length) {
    save = applyExperience(save, 'wanderer', 1650);
    for (const talentId of talents) {
      const learned = learnTalent(save, 'wanderer', talentId);
      assert.equal(learned.ok, true);
      save = learned.save;
    }
  }
  save.profile.characters.wanderer.skillLoadout = { passiveId, activeId };
  const result = startExpedition(save, {
    runId: 'character-skills-browser-' + activeId,
    resources: { guard: 2, focus, cooldowns: {} },
  });
  assert.equal(result.ok, true, 'the test setup is a valid expedition created by the domain entry point');
  return result.save;
}

async function openSkillRun(browser, url, activeId, focus = 100) {
  const { context, page } = await newPage(browser, url, 'active-' + activeId, createSkillRun(activeId, 'flowing-mind', focus));
  await readyInCombat(page);
  const state = await snapshot(page);
  assert.equal(state.characterSkill?.activeId, activeId, 'the expedition snapshot should expose the locked active skill');
  assert.equal(state.characterSkill?.passiveId, 'flowing-mind');
  assert.equal(await page.locator('#character-skill-hud').isVisible(), true);
  return { context, page };
}

async function castSkill(page, skillId) {
  const before = await snapshot(page);
  const previousTick = before.characterSkill?.lastCast?.tick ?? null;
  await page.keyboard.press('f');
  await waitFor(page, ({ skillId, previousTick }) => {
    const cast = window.__nekaFormal.snapshot().characterSkill?.lastCast;
    return cast?.skillId === skillId && cast.tick !== previousTick;
  }, { skillId, previousTick });
  return snapshot(page);
}

async function verifyCampAndLegacyFlow(browser, url) {
  const fresh = await newPage(browser, url, 'new-save-defaults');
  try {
    await readyInCamp(fresh.page);
    await assertSkillChoices(fresh.page, 'flowing-mind', 'wind-step');
    assert.equal(await fresh.page.locator('#character-skill-legacy-hint').isVisible(), false);
    await fresh.page.screenshot({ path: path.join(evidenceDirectory, '01-new-save-default-loadout.png'), fullPage: true });

    await closeCampService(fresh.page);
    await openCampService(fresh.page, 'loren');
    await fresh.page.locator('#launch-button').click();
    await readyInCombat(fresh.page);
    const freshRun = await saved(fresh.page);
    assert.deepEqual(freshRun.expedition.characterConfig.skillLoadout,
      { passiveId: 'flowing-mind', activeId: 'wind-step' }, 'a new expedition captures the default loadout');
    assert.equal(await fresh.page.locator('#character-skill-loadout').isHidden(), true,
      'the camp configuration is inaccessible during an expedition');
    assert.equal((await snapshot(fresh.page)).characterSkill.activeId, 'wind-step');
    await fresh.page.screenshot({ path: path.join(evidenceDirectory, '02-default-loadout-locked.png'), fullPage: true });
    report.scenarios.freshDefaultAndExpeditionLock = {
      selected: { passiveId: 'flowing-mind', activeId: 'wind-step' },
      savedExpeditionLoadout: freshRun.expedition.characterConfig.skillLoadout,
      campConfigurationHidden: true,
    };
  } finally { await closeContext(fresh.context); }

  const legacySave = createInitialSave();
  delete legacySave.profile.characters.wanderer.skillLoadout;
  const legacyInitialBytes = JSON.stringify(legacySave);
  const legacy = await newPage(browser, url, 'legacy-v1-defaults', legacySave);
  try {
    await readyInCamp(legacy.page);
    await assertSkillChoices(legacy.page, 'flowing-mind', 'wind-step');
    assert.equal(await legacy.page.locator('#character-skill-legacy-hint').isVisible(), true,
      'a schema-v1 save without a loadout explains the compatibility default');
    assert.equal(await saveBytes(legacy.page), legacyInitialBytes,
      'reading the legacy compatibility default does not rewrite the old save');
    await legacy.page.screenshot({ path: path.join(evidenceDirectory, '03-legacy-v1-defaults.png'), fullPage: true });

    await legacy.page.locator('[data-skill-passive="drifting"]').check();
    await legacy.page.locator('[data-skill-active="concentration"]').check();
    const chosen = { passiveId: 'drifting', activeId: 'concentration' };
    await waitFor(legacy.page, ({ key, chosen }) => {
      const character = JSON.parse(localStorage.getItem(key))?.profile.characters.wanderer;
      return character?.skillLoadout?.passiveId === chosen.passiveId
        && character?.skillLoadout?.activeId === chosen.activeId;
    }, { key: SAVE_KEY, chosen });
    assert.equal(await legacy.page.locator('#character-skill-legacy-hint').isVisible(), false,
      'an explicit choice ends the legacy compatibility state');
    await assertSkillChoices(legacy.page, 'drifting', 'concentration');
    const chosenBytes = await saveBytes(legacy.page);
    await legacy.page.reload();
    await readyInCamp(legacy.page);
    assert.equal(await saveBytes(legacy.page), chosenBytes, 'the explicit skill loadout survives refresh');
    await assertSkillChoices(legacy.page, 'drifting', 'concentration');
    assert.equal(await legacy.page.locator('#character-skill-legacy-hint').isVisible(), false);
    await legacy.page.screenshot({ path: path.join(evidenceDirectory, '04-selected-loadout-after-refresh.png'), fullPage: true });

    await closeCampService(legacy.page);
    await openCampService(legacy.page, 'loren');
    await legacy.page.locator('#launch-button').click();
    await readyInCombat(legacy.page);
    const selectedRun = await saved(legacy.page);
    assert.deepEqual(selectedRun.expedition.characterConfig.skillLoadout, chosen,
      'the selected camp configuration is captured by the new expedition');
    const selectedState = await snapshot(legacy.page);
    assert.equal(selectedState.characterSkill.passiveId, chosen.passiveId);
    assert.equal(selectedState.characterSkill.activeId, chosen.activeId);
    await legacy.page.screenshot({ path: path.join(evidenceDirectory, '05-selected-loadout-locked.png'), fullPage: true });
    report.scenarios.legacySaveSelectionAndLock = {
      legacyBytesPreservedBeforeChoice: true,
      chosen, survivedRefresh: true,
      savedExpeditionLoadout: selectedRun.expedition.characterConfig.skillLoadout,
      legacyHintCleared: true,
    };
  } finally { await closeContext(legacy.context); }
}

async function assertCastCostAndCooldown(page, skillId, focusCost, cooldownTicks) {
  const cast = await castSkill(page, skillId);
  const characterSkill = cast.characterSkill;
  assert.equal(characterSkill.lastCast.skillId, skillId);
  assert.ok(characterSkill.cooldownTicks > 0 && characterSkill.cooldownTicks <= cooldownTicks,
    skillId + ' starts the documented cooldown');
  assert.equal(cast.resources.focus, 100 - focusCost, skillId + ' charges its focus cost');
  const persisted = await saved(page);
  assert.equal(persisted.expedition.resources.focus, 100 - focusCost,
    skillId + ' writes the focus cost to the save');
  assert.ok(persisted.expedition.resources.cooldowns.characterSkill >= characterSkill.cooldownTicks,
    skillId + ' persists the active cooldown at least as high as the live countdown');

  const oldCastTick = characterSkill.lastCast.tick;
  const oldCooldown = characterSkill.cooldownTicks;
  const tickTarget = cast.simulationTicks + 2;
  await waitFor(page, tick => window.__nekaFormal.snapshot().simulationTicks >= tick, tickTarget);
  await page.keyboard.press('f');
  await waitFor(page, () => window.__nekaFormal.snapshot().characterSkill?.lastFailureReason === 'skill_on_cooldown');
  const afterRepeat = await snapshot(page);
  assert.equal(afterRepeat.characterSkill.lastCast.tick, oldCastTick, 'F during cooldown does not recast');
  assert.equal(afterRepeat.resources.focus, 100 - focusCost, 'a rejected repeat does not charge focus again');
  assert.ok(afterRepeat.characterSkill.cooldownTicks < oldCooldown,
    'the cooldown counts down in simulation ticks');
  return cast;
}

async function verifyConcentration(browser, url) {
  const run = await openSkillRun(browser, url, 'concentration');
  try {
    const cast = await assertCastCostAndCooldown(run.page, 'concentration', 50, 180);
    const activeEffect = cast.characterSkill.activeEffect;
    assert.equal(activeEffect?.skillId, 'concentration');
    assert.ok(activeEffect.remainingTicks > 0 && activeEffect.remainingTicks <= 60,
      'concentration remains active for at most its 60-tick duration');
    assert.equal(activeEffect.enemyTimeScale, 0.4, 'enemy time is reduced to 0.4× while concentration is active');
    assert.match(await run.page.locator('#character-skill-state').innerText(), /凝神|冷却/);
    await run.page.screenshot({ path: path.join(evidenceDirectory, '06-concentration-active.png'), fullPage: true });
    report.scenarios.concentration = {
      focusAfterCast: cast.resources.focus,
      cooldownAtCapture: cast.characterSkill.cooldownTicks,
      activeEffect: { skillId: activeEffect.skillId, remainingTicks: activeEffect.remainingTicks,
        enemyTimeScale: activeEffect.enemyTimeScale },
      repeatCastRejected: true,
    };
  } finally { await closeContext(run.context); }
}

async function verifyWindStep(browser, url) {
  const run = await openSkillRun(browser, url, 'wind-step');
  try {
    const before = await snapshot(run.page);
    await castSkill(run.page, 'wind-step');
    await waitFor(run.page, () => {
      const state = window.__nekaFormal.snapshot();
      return state.characterSkill.lastCast?.skillId === 'wind-step' && state.characterSkill.activeEffect === null;
    });
    const after = await snapshot(run.page);
    const distance = Math.abs(after.player.x - before.player.x);
    assert.ok(distance > 32, 'wind-step produces visible horizontal displacement from actual input');
    assert.ok(distance <= 5 * 32 + 1, 'wind-step does not exceed its 5U travel cap');
    assert.ok(after.characterSkill.lastCast.distance <= 5.001,
      'the runtime measured distance stays within the documented 5U cap');
    const blocker = after.enemies.find(enemy => enemy.id === 'pursuer-a');
    assert.ok(blocker.alive && after.player.x <= blocker.x - 20,
      'a living enemy blocks the dash before the player crosses its body');
    assert.equal(after.player.velocityX, 0, 'the stopped dash leaves no residual horizontal speed');
    assert.equal(after.resources.focus, 75);
    assert.ok(after.characterSkill.cooldownTicks > 0);
    assert.match(await run.page.locator('#character-skill-state').innerText(), /疾风步|冷却/);
    await run.page.screenshot({ path: path.join(evidenceDirectory, '07-wind-step-distance.png'), fullPage: true });
    report.scenarios.windStep = {
      focusAfterCast: after.resources.focus, cooldownAtCapture: after.characterSkill.cooldownTicks,
      playerStartX: before.player.x, playerEndX: after.player.x, distancePixels: distance,
      runtimeDistanceUnits: after.characterSkill.lastCast.distance,
      blockedByLivingEnemy: true, remainingVelocityX: after.player.velocityX,
      maxDistanceUnits: 5, input: 'F along the current facing',
    };
  } finally { await closeContext(run.context); }
}

async function verifyRejectionsAndWall(browser, url) {
  const poor = await openSkillRun(browser, url, 'wind-step', 0);
  try {
    const before = await saveBytes(poor.page);
    await poor.page.keyboard.press('f');
    await waitFor(poor.page, () => window.__nekaFormal.snapshot().characterSkill.lastFailureReason === 'insufficient_focus');
    const rejected = await snapshot(poor.page);
    assert.equal(await saveBytes(poor.page), before);
    assert.equal(rejected.liveResources.focus, 0);
    assert.equal(rejected.characterSkill.cooldownTicks, 0);
    assert.equal(rejected.characterSkill.lastCast, null);
    assert.match(await poor.page.locator('#character-skill-state').innerText(), /专注不足/);
    await poor.page.screenshot({ path: path.join(evidenceDirectory, '09-insufficient-focus.png'), fullPage: true });
    report.scenarios.insufficientFocus = { saveUnchanged: true, focus: 0, cooldown: 0, effect: null };
  } finally { await closeContext(poor.context); }

  const failed = await openSkillRun(browser, url, 'concentration');
  try {
    const before = await saveBytes(failed.page);
    await failed.page.evaluate(() => {
      Storage.prototype.setItem = () => { throw new DOMException('F04 acceptance storage failure', 'QuotaExceededError'); };
    });
    await failed.page.keyboard.press('f');
    await waitFor(failed.page, () => window.__nekaFormal.snapshot().storageBlocked
      && window.__nekaFormal.snapshot().characterSkill.lastFailureReason === 'write_failed');
    const rejected = await snapshot(failed.page);
    assert.equal(await saveBytes(failed.page), before);
    assert.equal(rejected.liveResources.focus, 100);
    assert.equal(rejected.characterSkill.cooldownTicks, 0);
    assert.equal(rejected.characterSkill.lastCast, null);
    assert.equal(rejected.characterSkill.activeEffect, null);
    await failed.page.screenshot({ path: path.join(evidenceDirectory, '10-skill-storage-failure.png'), fullPage: true });
    report.scenarios.storageFailure = { saveUnchanged: true, focus: 100, cooldown: 0, effect: null, storageBlocked: true };
  } finally { await closeContext(failed.context); }

  const wall = await openSkillRun(browser, url, 'wind-step');
  try {
    await wall.page.keyboard.down('a');
    try { await castSkill(wall.page, 'wind-step'); }
    finally { await wall.page.keyboard.up('a'); }
    await waitFor(wall.page, () => {
      const state = window.__nekaFormal.snapshot();
      return state.characterSkill.lastCast && state.characterSkill.activeEffect === null;
    });
    const stopped = await snapshot(wall.page);
    assert.ok(stopped.player.x >= 10.9 && stopped.player.x <= 12, 'the world boundary stops a leftward dash');
    assert.equal(stopped.player.velocityX, 0);
    assert.ok(stopped.characterSkill.lastCast.distance < 5);
    await wall.page.screenshot({ path: path.join(evidenceDirectory, '11-wind-step-wall.png'), fullPage: true });
    report.scenarios.windStepWorldBoundary = { x: stopped.player.x,
      measuredDistanceUnits: stopped.characterSkill.lastCast.distance, velocityX: stopped.player.velocityX };
  } finally { await closeContext(wall.context); }
}

function checkpointFixture(activeId, focus = 100, cooldown = 0) {
  // Legal domain progress isolates a boundary; it is not a combat-clear route.
  let save = createSkillRun(activeId, 'flowing-mind', focus);
  const resources = { guard: 2, focus, cooldowns: { characterSkill: cooldown, dodge: 0 } };
  for (let room = 0; room < 3; room += 1) {
    save = recordRoomClear(save, resources).save;
    save = resolveRoomReward(save, { kind: 'upgrade' }).save;
    save = advanceRoom(save).save;
  }
  return save;
}

async function verifyCheckpointCooldown(browser, url) {
  const save = checkpointFixture('wind-step', 80, 300);
  const fixture = await newPage(browser, url, 'checkpoint-skill-cooldown', save);
  try {
    await waitFor(fixture.page, () => {
      const state = window.__nekaFormal?.snapshot();
      return state?.phase === 'checkpoint' && state.simulationTicks >= 35;
    });
    const before = await snapshot(fixture.page);
    assert.ok(before.characterSkill.cooldownTicks < 280);
    await fixture.page.locator('#challenge-boss-button').click();
    await waitFor(fixture.page, () => {
      const state = window.__nekaFormal.snapshot();
      return state.phase === 'boss' && state.roomNumber === 4 && state.simulationTicks > 0;
    });
    const entered = await snapshot(fixture.page);
    const entry = (await saved(fixture.page)).expedition.roomEntryResources;
    assert.ok(entry.cooldowns.characterSkill <= before.characterSkill.cooldownTicks,
      'boss entry keeps cooldown time elapsed at the checkpoint');
    assert.ok(entered.characterSkill.cooldownTicks <= entry.cooldowns.characterSkill);
    assert.equal(entry.focus, 80);
    assert.equal(entered.liveResources.focus, 80);
    await fixture.page.screenshot({ path: path.join(evidenceDirectory, '12-boss-inherited-cooldown.png'), fullPage: true });
    report.scenarios.checkpointCooldown = { fixture: 'three domain clears; no combat actor mutation',
      originalCooldownTicks: 300, beforeContinue: before.characterSkill.cooldownTicks,
      bossEntry: entry.cooldowns.characterSkill, liveAfterEntry: entered.characterSkill.cooldownTicks, focus: entry.focus };
  } finally { await closeContext(fixture.context); }
}

async function openBossSkill(browser, url, activeId) {
  const fixture = await newPage(browser, url, 'boss-skill-' + activeId, checkpointFixture(activeId));
  await waitFor(fixture.page, () => window.__nekaFormal?.snapshot().phase === 'checkpoint');
  await fixture.page.locator('#challenge-boss-button').click();
  await waitFor(fixture.page, () => {
    const state = window.__nekaFormal.snapshot();
    return state.phase === 'boss' && state.simulationTicks > 0 && state.guardian?.alive;
  });
  return fixture;
}

async function observeBossTicks(page, duration) {
  // Read-only samples from a real Phaser Scene; the browser/Arcade loop owns time and positions.
  return page.evaluate(duration => new Promise(resolve => {
    const read = () => {
      const state = window.__nekaFormal.snapshot();
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      return { simulationTick: state.simulationTicks, guardianTick: state.guardian.tick,
        x: state.guardian.x, health: state.guardian.health, phase: state.guardian.phase,
        bodyVelocityX: scene.guardianBody.body.velocity.x };
    };
    const before = read();
    function frame() {
      const after = read();
      if (after.simulationTick - before.simulationTick >= duration) resolve({ before, after });
      else requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }), duration);
}

async function verifyRealBossSkillTiming(browser, url) {
  const concentration = await openBossSkill(browser, url, 'concentration');
  try {
    await castSkill(concentration.page, 'concentration');
    const samples = await observeBossTicks(concentration.page, 20);
    const elapsed = samples.after.simulationTick - samples.before.simulationTick;
    const enemyElapsed = samples.after.guardianTick - samples.before.guardianTick;
    assert.ok(Math.abs(enemyElapsed - elapsed * 0.4) <= 1, 'real boss AI advances at 40% of player simulation time');
    assert.equal(samples.before.phase, 'approach');
    assert.equal(samples.after.phase, 'approach');
    assert.ok(Math.abs(samples.after.bodyVelocityX - 96 * 0.4) < 0.01);
    assert.ok(Math.abs(samples.after.x - samples.before.x - elapsed * 96 * 0.4 / 60) < 2,
      'Arcade boss displacement matches the slowed movement rate');
    await concentration.page.keyboard.press('p');
    await waitFor(concentration.page, () => window.__nekaFormal.snapshot().paused);
    const paused = await snapshot(concentration.page);
    // Observe several live animation frames while the expedition Scene is paused.
    await concentration.page.evaluate(() => new Promise(resolve => {
      let frames = 0;
      const next = () => { if (++frames >= 5) resolve(); else requestAnimationFrame(next); };
      requestAnimationFrame(next);
    }));
    const stillPaused = await snapshot(concentration.page);
    assert.equal(stillPaused.simulationTicks, paused.simulationTicks);
    assert.equal(stillPaused.guardian.tick, paused.guardian.tick);
    assert.equal(stillPaused.characterSkill.cooldownTicks, paused.characterSkill.cooldownTicks);
    assert.deepEqual(stillPaused.characterSkill.activeEffect, paused.characterSkill.activeEffect);
    await concentration.page.locator('#resume-button').click();
    await waitFor(concentration.page, () => !window.__nekaFormal.snapshot().paused);
    await concentration.page.screenshot({ path: path.join(evidenceDirectory, '13-concentration-boss-physics.png'), fullPage: true });
    report.scenarios.realConcentrationTiming = { fixture: 'legal checkpoint; no actor mutation', samples, elapsed, enemyElapsed,
      pauseFrozen: { simulationTick: paused.simulationTicks, cooldown: paused.characterSkill.cooldownTicks,
        effectRemainingTicks: paused.characterSkill.activeEffect.remainingTicks, observedAnimationFrames: 5 } };
  } finally { await closeContext(concentration.context); }

  const wave = await openBossSkill(browser, url, 'wind-wave');
  try {
    await waitFor(wave.page, () => {
      const state = window.__nekaFormal.snapshot();
      return state.guardian.phase === 'approach' && Math.abs(state.guardian.x - state.player.x) < 122;
    });
    await castSkill(wave.page, 'wind-wave');
    assert.ok((await snapshot(wave.page)).combatEvents.some(event => event.type === 'wind_wave' && event.bossSlowed));
    const samples = await observeBossTicks(wave.page, 10);
    const elapsed = samples.after.simulationTick - samples.before.simulationTick;
    assert.equal(samples.after.guardianTick - samples.before.guardianTick, elapsed,
      'wind-wave does not slow boss AI or attack time');
    assert.equal(samples.before.phase, 'approach');
    assert.equal(samples.after.phase, 'approach');
    assert.equal(samples.after.health, 12);
    assert.ok(Math.abs(samples.after.bodyVelocityX - 96 * 0.7) < 0.01);
    assert.ok(Math.abs(samples.after.x - samples.before.x - elapsed * 96 * 0.7 / 60) < 2,
      'Arcade boss displacement uses 70% movement speed without a push');
    await wave.page.screenshot({ path: path.join(evidenceDirectory, '14-wind-wave-boss-physics.png'), fullPage: true });
    report.scenarios.realWindWaveBossTiming = { fixture: 'legal checkpoint; no actor mutation', samples, elapsed, damage: 0 };
  } finally { await closeContext(wave.context); }
}

async function parryFirstEnemy(page) {
  await waitFor(page, () => true);
  const previousTick = (await snapshot(page)).combatEvents.filter(event => event.type === 'parry' && event.enemyId === 'pursuer-a').at(-1)?.tick ?? -1;
  await page.keyboard.down('d');
  try {
    await waitFor(page, () => {
      const state = window.__nekaFormal.snapshot();
      const target = state.enemies.find(enemy => enemy.id === 'pursuer-a');
      return state.player.facing === 1 && target.x - state.player.x <= 42;
    });
  } finally { await page.keyboard.up('d'); }
  await waitFor(page, () => {
    const state = window.__nekaFormal.snapshot();
    const target = state.enemies.find(enemy => enemy.id === 'pursuer-a');
    return target.phase === 'telegraph' && target.phaseTick >= 17 && state.combat.kind === 'idle';
  });
  await page.keyboard.press('q');
  await waitFor(page, previousTick => window.__nekaFormal.snapshot().combatEvents
    .some(event => event.type === 'parry' && event.enemyId === 'pursuer-a' && event.tick > previousTick), previousTick);
  await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
  return snapshot(page);
}

async function verifyEarnCastAndRestore(browser, url) {
  const run = await openSkillRun(browser, url, 'wind-step', 0);
  try {
    await synchronizeInputs(run.page);
    const first = await parryFirstEnemy(run.page);
    assert.equal(first.liveResources.focus, 20);
    const firstId = first.combatEvents.find(event => event.type === 'parry').attackId;
    const second = await parryFirstEnemy(run.page);
    assert.equal(second.liveResources.focus, 40);
    const cast = await castSkill(run.page, 'wind-step');
    assert.equal(cast.liveResources.focus, 15, 'earned focus, rather than seeded focus, pays for this cast');
    await run.page.screenshot({ path: path.join(evidenceDirectory, '16-earned-focus-real-cast.png'), fullPage: true });
    await waitFor(run.page, () => window.__nekaFormal.snapshot().playerCombat.dead);
    const down = await snapshot(run.page);
    await waitFor(run.page, tick => window.__nekaFormal.snapshot().simulationTicks >= tick + 12, down.simulationTicks);
    await run.page.keyboard.press('r');
    await waitFor(run.page, () => {
      const state = window.__nekaFormal.snapshot();
      return state.reviveCount === 1 && !state.playerCombat.dead;
    });
    const restored = await snapshot(run.page);
    assert.equal(restored.liveResources.focus, 0);
    assert.equal(restored.characterSkill.cooldownTicks, 0);
    assert.equal(restored.characterSkill.activeEffect, null);
    assert.equal(restored.characterSkill.lastCast, null);
    const afterRetry = await parryFirstEnemy(run.page);
    const retryParry = afterRetry.combatEvents.filter(event => event.type === 'parry').at(-1);
    assert.equal(retryParry.attackId, firstId);
    assert.equal(retryParry.focusGain, 20);
    assert.equal(afterRetry.liveResources.focus, 20);
    await run.page.screenshot({ path: path.join(evidenceDirectory, '17-parry-focus-after-revive.png'), fullPage: true });
    await run.page.reload();
    await readyInCombat(run.page);
    const reloaded = await snapshot(run.page);
    assert.equal(reloaded.liveResources.focus, 0);
    assert.equal(reloaded.characterSkill.cooldownTicks, 0);
    const afterReload = await parryFirstEnemy(run.page);
    assert.equal(afterReload.liveResources.focus, 20);
    await run.page.screenshot({ path: path.join(evidenceDirectory, '18-parry-focus-after-reload.png'), fullPage: true });
    report.scenarios.earnedFocusAndRestore = { fixture: 'valid initial expedition with zero focus; real D/Q/F/R input; no actor mutations',
      focusAfterParries: [20, 40], focusAfterCast: cast.liveResources.focus,
      focusAfterRevive: restored.liveResources.focus, cooldownAfterRevive: restored.characterSkill.cooldownTicks,
      repeatedAttackId: firstId, retryFocusGain: retryParry.focusGain,
      focusAfterReload: reloaded.liveResources.focus, focusAfterNewParry: afterReload.liveResources.focus,
      clockControl: 'held simulation ticks during browser transport; real input and no actor/resource mutations',
      timing: synchronizedPages.get(run.page) };
  } finally { await closeContext(run.context); }
}

async function verifyRealDodgeFocus(browser, url) {
  const cases = [
    { passiveId: 'flowing-mind', talents: [], focus: 0, expected: 15 },
    { passiveId: 'drifting', talents: [], focus: 0, expected: 15 },
    { passiveId: 'flowing-mind', talents: ['evasive-focus'], focus: 0, expected: 20 },
    { passiveId: 'flowing-mind', talents: ['evasive-focus'], focus: 95, expected: 100 },
  ];
  const results = [];
  for (const [index, entry] of cases.entries()) {
    const run = await newPage(browser, url, 'real-dodge-' + index,
      createSkillRun('wind-step', entry.passiveId, entry.focus, entry.talents));
    try {
      await readyInCombat(run.page);
      await waitFor(run.page, () => window.__nekaFormal.snapshot().player.grounded);
      await stopAtFrameBoundary(run.page);
      await run.page.keyboard.down('a');
      await run.page.keyboard.press('Shift');
      const empty = await driveFrames(run.page, 60, 1);
      assert.equal(empty.combat.kind, 'dodge');
      await run.page.keyboard.up('a');
      await driveUntil(run.page, state => state.combat.kind === 'idle' && state.liveResources.cooldowns.dodge === 0);
      assert.equal((await snapshot(run.page)).liveResources.focus, entry.focus,
        'an empty dodge grants no focus');
      await run.page.keyboard.down('d');
      try {
        await driveUntil(run.page, state => state.player.facing === 1 && state.enemy.x - state.player.x <= 50);
      } finally { await run.page.keyboard.up('d'); }
      const telegraph = await driveUntil(run.page, state => state.enemy.phase === 'telegraph'
        && state.enemy.phaseTick === 23 && state.combat.kind === 'idle');
      // Roll away on the final telegraph tick so the first active frame still reaches the player.
      await run.page.keyboard.down('a');
      await run.page.keyboard.press('Shift');
      const dodged = await driveFrames(run.page, 60, 1);
      await run.page.keyboard.up('a');
      const event = dodged.combatEvents.find(event => event.type === 'dodge' && event.enemyId === 'pursuer-a');
      assert.ok(event, 'an incoming melee attack must intersect during real Shift invulnerability');
      assert.equal(event.tick, telegraph.simulationTicks + 1);
      assert.equal(dodged.liveResources.focus, entry.expected);
      assert.equal(event.focusGain, entry.talents.length ? 20 : 15);
      assert.equal(dodged.playerCombat.guard, 2, 'the incoming attack is dodged without guard loss');
      const after = await driveFrames(run.page, 60, 20);
      assert.equal(after.liveResources.focus, entry.expected);
      assert.equal(after.combatEvents.filter(item => item.type === 'dodge' && item.attackId === event.attackId).length, 1,
        'the same attack cannot reward its later active frames again');
      await run.page.screenshot({ path: path.join(evidenceDirectory, String(19 + index) + '-real-dodge-focus.png'), fullPage: true });
      results.push({ ...entry, event, guard: after.playerCombat.guard, duplicateRewards: 0, emptyDodgeReward: 0 });
    } finally { await closeContext(run.context); }
  }
  report.scenarios.realDodgeFocus = { fixture: 'valid startExpedition resources; talents learned through domain functions; real A/D/Shift input and controlled Phaser frames, no actor mutation', results };
}

async function stopAtFrameBoundary(page) {
  return page.evaluate(() => {
    const app = window.__nekaApp;
    app.game.loop.sleep();
    window.__skillTestTime = performance.now();
    // Use the real pause/resume lifecycle to discard any fractional frame and input.
    app.pause();
    app.game.step(window.__skillTestTime, 0);
    app.resume();
    app.game.step(window.__skillTestTime, 0);
    return window.__nekaFormal.snapshot();
  });
}

async function driveFrames(page, rate, frameCount) {
  return page.evaluate(({ rate, frameCount }) => {
    const game = window.__nekaApp.game;
    if (frameCount === 0) game.step(window.__skillTestTime, 0);
    for (let frame = 0; frame < frameCount; frame += 1) {
      window.__skillTestTime += 1000 / rate;
      game.step(window.__skillTestTime, 1000 / rate);
    }
    return window.__nekaFormal.snapshot();
  }, { rate, frameCount });
}

async function driveUntil(page, predicate, maxFrames = 180) {
  let state = await snapshot(page);
  for (let frame = 0; frame < maxFrames && !predicate(state); frame += 1) state = await driveFrames(page, 60, 1);
  assert.ok(predicate(state), 'controlled input route reached its state within ' + maxFrames + ' frames: ' + JSON.stringify(state));
  return state;
}

async function verifyRenderRateSkillTiming(browser, url) {
  const results = [];
  for (const skillId of ['concentration', 'wind-step', 'wind-wave']) {
    const trials = [];
    for (const rate of [30, 60, 120, 60]) {
      const run = await openSkillRun(browser, url, skillId);
      try {
        await waitFor(run.page, () => window.__nekaFormal.snapshot().player.grounded);
        await stopAtFrameBoundary(run.page);
        // Wind-step heads toward the safe left world edge. The other skills cast at spawn.
        if (skillId === 'wind-step') await run.page.keyboard.down('a');
        await run.page.keyboard.press('f');
        const cast = await driveFrames(run.page, 60, 1);
        if (skillId === 'wind-step') await run.page.keyboard.up('a');
        assert.equal(cast.characterSkill.lastCast?.skillId, skillId);
        const samples = [];
        let previous = 0;
        for (const ticks of [0, 2, 4, 6, 8, 10, 12, 30, 58, 60, 120, 180, 300, 420]) {
          const state = ticks === 0 ? cast : await driveFrames(run.page, rate, (ticks - previous) * rate / 60);
          previous = ticks;
          assert.equal(state.simulationTicks - cast.simulationTicks, ticks);
          assert.equal(state.characterSkill.cooldownTicks, Math.max(0, cast.characterSkill.cooldownTicks - ticks));
          assert.equal(state.playerCombat.dead, false);
          if (skillId === 'concentration') {
            assert.equal(state.characterSkill.activeEffect?.remainingTicks ?? 0, Math.max(0, 60 - ticks));
          }
          const effect = state.characterSkill.activeEffect ? { ...state.characterSkill.activeEffect } : null;
          if (effect?.startTick !== undefined) effect.startTick -= cast.simulationTicks;
          samples.push({ ticks, focus: state.liveResources.focus, cooldown: state.characterSkill.cooldownTicks,
            effect, distance: state.characterSkill.lastCast.distance ?? null,
            guard: state.playerCombat.guard, x: state.player.x, y: state.player.y });
        }
        const dropped = await run.page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').metrics.droppedMilliseconds);
        assert.equal(dropped, 0, 'these supported render deltas drop no simulation time');
        trials.push({ rate, samples, dropped });
        if (rate === 120) {
          await run.page.screenshot({ path: path.join(evidenceDirectory, '23-rate-' + skillId + '.png'), fullPage: true });
        }
      } finally { await closeContext(run.context); }
    }
    for (const trial of trials.slice(1)) assert.deepEqual(trial.samples, trials[0].samples,
      skillId + ' has identical timeline at 30/60/120Hz and a repeated 60Hz run');
    results.push({ skillId, trials });
  }
  report.scenarios.renderRateTiming = {
    method: 'real Phaser Game.step and Arcade with controlled render deltas and monotonic frame timestamps; RAF sleeps; actual F input; no actor or skill-state mutation; frame-boundary pause/resume resets scheduling only; effect startTick normalized relative to cast',
    limitation: 'controlled deltas, not physical monitor refresh measurement; wind-wave at spawn has no target, its active control duration is checked separately', results,
  };
}

async function verifySkillPauseAndFocus(browser, url) {
  const results = [];
  for (const skillId of ['concentration', 'wind-step', 'wind-wave']) {
    const run = skillId === 'wind-wave' ? await openBossSkill(browser, url, skillId) : await openSkillRun(browser, url, skillId);
    try {
      if (skillId === 'wind-wave') {
        await waitFor(run.page, () => {
          const state = window.__nekaFormal.snapshot();
          return state.guardian.phase === 'approach' && Math.abs(state.guardian.x - state.player.x) < 122;
        });
      } else await waitFor(run.page, () => window.__nekaFormal.snapshot().player.grounded);
      await stopAtFrameBoundary(run.page);
      if (skillId === 'wind-step') await run.page.keyboard.down('a');
      await run.page.keyboard.press('f');
      const cast = await driveFrames(run.page, 60, 1);
      if (skillId === 'wind-step') await run.page.keyboard.up('a');
      assert.equal(cast.characterSkill.activeEffect?.skillId, skillId);
      const pauses = [];
      for (const reason of ['manual', 'focus']) {
        await driveFrames(run.page, 120, 1); // Half a pending simulation tick must be discarded on pause.
        if (reason === 'manual') await run.page.keyboard.press('p');
        else await run.page.evaluate(() => window.dispatchEvent(new Event('blur')));
        await driveFrames(run.page, 60, 0); // Flush the real SceneManager pause queue.
        const before = await snapshot(run.page);
        assert.equal(before.paused, true);
        assert.equal(await run.page.evaluate(() => window.__nekaApp.pauseReason), reason);
        const frozen = await driveFrames(run.page, 0.5, 1); // Two seconds of wall time while the Scene is paused.
        const relevant = state => ({ tick: state.simulationTicks, skill: state.characterSkill,
          resources: state.liveResources, player: state.player, guardian: state.guardian });
        assert.deepEqual(relevant(frozen), relevant(before));
        const bytes = await saveBytes(run.page);
        await run.page.keyboard.press('f');
        if (reason === 'manual') {
          await run.page.evaluate(() => window.dispatchEvent(new Event('focus')));
          assert.equal((await snapshot(run.page)).paused, true, 'focus cannot cancel a manual pause');
          await run.page.locator('#resume-button').click();
        } else await run.page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await driveFrames(run.page, 60, 0);
        const resumed = await snapshot(run.page);
        assert.equal(resumed.paused, false);
        assert.deepEqual(relevant(resumed), relevant(before), 'resume cannot consume wall time or the pending half tick');
        assert.equal(await saveBytes(run.page), bytes, 'F while paused cannot recast or charge focus');
        const first = await driveFrames(run.page, 120, 1);
        assert.equal(first.simulationTicks, resumed.simulationTicks);
        const second = await driveFrames(run.page, 120, 1);
        assert.equal(second.simulationTicks, resumed.simulationTicks + 1);
        assert.equal(second.characterSkill.cooldownTicks, resumed.characterSkill.cooldownTicks - 1);
        assert.equal(second.characterSkill.lastCast.tick, cast.characterSkill.lastCast.tick);
        pauses.push({ reason, pausedTick: before.simulationTicks, cooldown: before.characterSkill.cooldownTicks,
          effect: before.characterSkill.activeEffect, pausedDeltaMilliseconds: 2000, firstHalfTick: 0, secondHalfTick: 1, recast: false });
      }
      await run.page.screenshot({ path: path.join(evidenceDirectory, '24-focus-' + skillId + '.png'), fullPage: true });
      results.push({ skillId, pauses });
    } finally { await closeContext(run.context); }
  }
  report.scenarios.skillPauseAndFocus = {
    method: 'real P key, pause UI and SceneManager scheduling; synthetic window blur/focus events; real Phaser Game.step with paused 2000ms delta and 120Hz recovery',
    limitation: 'window event integration, not operating-system app switching or a hidden-tab visibility test', results,
  };
}

async function verifyReflectionDuringConcentration(browser, url) {
  const run = await openBossSkill(browser, url, 'concentration');
  try {
    await synchronizeInputs(run.page);
    await run.page.keyboard.down('a');
    try {
      await waitFor(run.page, () => {
        const state = window.__nekaFormal.snapshot();
        return state.player.facing === -1 && Math.abs(state.guardian.x - state.player.x) <= 42;
      });
    } finally { await run.page.keyboard.up('a'); }
    await waitFor(run.page, () => {
      const state = window.__nekaFormal.snapshot();
      return state.guardian.moveId === 'stoneSlash' && state.guardian.phase === 'telegraph' && state.guardian.phaseTick >= 29;
    });
    await run.page.keyboard.press('q');
    await waitFor(run.page, () => window.__nekaFormal.snapshot().combatEvents.some(event => event.type === 'guardian_counter'));
    await waitFor(run.page, () => {
      const state = window.__nekaFormal.snapshot();
      return state.guardian.moveId === 'sigilArrow' && state.guardian.phase === 'telegraph'
        && state.guardian.phaseTick >= 39 && state.combat.kind === 'idle';
    });
    const cast = await castSkill(run.page, 'concentration');
    await waitFor(run.page, () => {
      const state = window.__nekaFormal.snapshot();
      return state.guardian.moveId === 'sigilArrow' && state.guardian.phase === 'telegraph' && state.guardian.phaseTick >= 44;
    });
    await run.page.keyboard.press('q');
    await waitFor(run.page, () => window.__nekaFormal.snapshot().combatEvents.some(event => event.type === 'guardian_hit' && event.attackId.endsWith(':reflected')));
    const after = await snapshot(run.page);
    const counter = after.combatEvents.find(event => event.type === 'guardian_counter' && event.kind === 'reflect');
    const hit = after.combatEvents.find(event => event.type === 'guardian_hit' && event.attackId.endsWith(':reflected'));
    assert.ok(counter && hit);
    assert.ok(hit.tick - cast.characterSkill.lastCast.tick < 60, 'the real reflection hits while concentration is active');
    assert.ok(hit.tick - counter.tick <= 3, 'the reflected arrow returns at normal speed, without the hostile 0.4 time scale');
    assert.equal(after.guardian.health, 11);
    assert.equal(after.playerCombat.guard, 2);
    await run.page.screenshot({ path: path.join(evidenceDirectory, '15-reflection-during-concentration.png'), fullPage: true });
    report.scenarios.realReflectionDuringConcentration = { fixture: 'legal checkpoint; all boss counters from real Q/F input',
      castTick: cast.characterSkill.lastCast.tick, counterTick: counter.tick, hitTick: hit.tick,
      reflectionTravelTicks: hit.tick - counter.tick, guardianHealth: after.guardian.health, guard: after.playerCombat.guard,
      clockControl: 'held simulation ticks during browser transport; real input and no actor mutations',
      timing: synchronizedPages.get(run.page) };
  } finally { await closeContext(run.context); }
}

async function moveToX(page, targetX) {
  const start = await snapshot(page);
  const direction = start.player.x < targetX ? 1 : -1;
  const key = direction > 0 ? 'd' : 'a';
  await page.keyboard.down(key);
  try {
    await waitFor(page, ({ targetX, direction }) =>
      (window.__nekaFormal.snapshot().player.x - targetX) * direction >= 0, { targetX, direction }, 7000);
  } finally { await page.keyboard.up(key); }
}

async function verifyWindWave(browser, url) {
  const run = await openSkillRun(browser, url, 'wind-wave');
  try {
    await moveToX(run.page, 145);
    // Let the first pursuer leave the right edge of its lane before testing displacement.
    await waitFor(run.page, () => {
      const state = window.__nekaFormal.snapshot();
      const target = state.enemies.find(enemy => enemy.id === 'pursuer-a');
      return target?.alive && target.x <= 210 && target.x > state.player.x + 32;
    });
    const before = await snapshot(run.page);
    const target = before.enemies.find(enemy => enemy.id === 'pursuer-a' && enemy.alive);
    assert.ok(target, 'the live room contains a target');
    assert.ok(Math.hypot(target.x - before.player.x, target.y - before.player.y) < 4 * 32,
      'the target begins inside wind-wave range');

    const cast = await castSkill(run.page, 'wind-wave');
    await waitFor(run.page, tick => window.__nekaFormal.snapshot().simulationTicks >= tick,
      cast.simulationTicks + 14);
    const after = await snapshot(run.page);
    const pushed = after.enemies.find(enemy => enemy.id === target.id);
    assert.ok(pushed, 'the wind-wave target remains observable');
    assert.equal(pushed.health, target.health, 'wind-wave pushes without damaging the target');
    const awayDirection = Math.sign(target.x - before.player.x);
    const awayDistance = (pushed.x - target.x) * awayDirection;
    assert.ok(awayDistance > 24, 'wind-wave physically pushes a nearby enemy away');
    assert.equal(after.resources.focus, 70);
    assert.ok(after.characterSkill.cooldownTicks > 0);
    assert.match(await run.page.locator('#character-skill-state').innerText(), /风浪|冷却/);
    await run.page.screenshot({ path: path.join(evidenceDirectory, '08-wind-wave-push.png'), fullPage: true });
    report.scenarios.windWave = {
      focusAfterCast: after.resources.focus, cooldownAtCapture: after.characterSkill.cooldownTicks,
      target: target.id, targetStartX: target.x, targetEndX: pushed.x,
      awayDirection, awayDistancePixels: awayDistance,
      healthBefore: target.health, healthAfter: pushed.health, damage: 0,
      castEvent: cast.characterSkill.lastCast,
    };
  } finally { await closeContext(run.context); }
}

async function runAcceptance(browser, url) {
  report.environment = { browser: browser.version(), viewport: { width: 1280, height: 720 } };
  await verifyCampAndLegacyFlow(browser, url);
  await verifyConcentration(browser, url);
  await verifyWindStep(browser, url);
  await verifyWindWave(browser, url);
  await verifyRejectionsAndWall(browser, url);
  await verifyCheckpointCooldown(browser, url);
  await verifyRealBossSkillTiming(browser, url);
  await verifyReflectionDuringConcentration(browser, url);
  await verifyEarnCastAndRestore(browser, url);
  await verifyRealDodgeFocus(browser, url);
  await verifyRenderRateSkillTiming(browser, url);
  await verifySkillPauseAndFocus(browser, url);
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
  console.error('F04 character skills browser acceptance failed: ' + failure.message);
  console.error('Evidence: ' + path.relative(root, evidenceDirectory));
  process.exitCode = 1;
} else {
  console.log('F04 character skills acceptance passed: ' + Object.keys(report.scenarios).length + ' scenario groups, including real dodge focus, controlled 30/60/120Hz timelines and pause/focus recovery.');
  console.log('Evidence: ' + path.relative(root, evidenceDirectory));
}
