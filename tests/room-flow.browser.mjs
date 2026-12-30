import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createInitialSave } from '../src/domain/progression.js';
import {
  advanceRoom, chooseCheckpoint, defeatBoss, recordDropPickup, recordDropSpawn, recordRoomClear,
  resolveRoomReward, startExpedition,
} from '../src/domain/expedition.js';
import { SAVE_KEY } from '../src/domain/save-store.js';
import { closeCampService, openCampService } from './helpers/camp-service.mjs';
import { resumeSavedRun } from './helpers/resume-saved-run.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidence = path.join(process.env.NEKA_EVIDENCE_ROOT ? path.resolve(process.env.NEKA_EVIDENCE_ROOT) : path.join(root, 'evidence/dev-loop-20261211'), 't03-room-flow');
const routeConfigs = [
  { activeId: 'wind-step', focusCost: 25, cooldownTicks: 300 },
  { activeId: 'concentration', focusCost: 50, cooldownTicks: 180 },
];
const skillArgs = process.argv.slice(2).filter(arg => arg === '--skill' || arg.startsWith('--skill='));
assert.ok(skillArgs.length <= 1, 'use --skill=<id> once');
const selectedSkill = skillArgs[0]?.slice('--skill='.length);
assert.ok(!skillArgs.length || routeConfigs.some(route => route.activeId === selectedSkill),
  '--skill must be wind-step or concentration (use --skill=<id>)');
const selectedRoutes = routeConfigs.filter(route => !skillArgs.length || route.activeId === selectedSkill);
const controlledRoutes = new WeakSet();

async function startServer() {
  const probe = createServer();
  await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(0, '127.0.0.1', resolve); });
  const { port } = probe.address();
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  const server = spawn(process.execPath, [path.join(root, 'server.mjs')], {
    cwd: root, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  server.stdout.on('data', chunk => { output += chunk; });
  server.stderr.on('data', chunk => { output += chunk; });
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (output.includes('http://127.0.0.1:' + port)) return { server, url: 'http://127.0.0.1:' + port };
    if (server.exitCode !== null) throw new Error('Room-flow server exited: ' + output);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  server.kill();
  throw new Error('Room-flow server did not start: ' + output);
}

async function waitFor(page, predicate, argument, timeout = 12_000) {
  if (controlledRoutes.has(page)) {
    const controlled = await page.evaluate(({ source, argument }) => {
      if (window.__nekaApp?.currentScene !== 'Expedition') return false;
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      let observation = window.__routeObservation;
      if (!observation) {
        const tick = scene.tick;
        observation = window.__routeObservation = { held: true, target: null, inputs: [], matches: 0 };
        // Match real simulation ticks, then hold browser transport outside game time.
        // No actor, encounter, resource or save fields are changed.
        scene.tick = function (...args) {
          if (observation.held) return;
          const result = tick.apply(this, args);
          if (observation.target()) { observation.held = true; observation.matches += 1; }
          return result;
        };
        observation.restore = () => { scene.tick = tick; delete window.__routeObservation; };
      }
      observation.target = new Function('argument', 'return (' + source + ')(argument);').bind(null, argument);
      observation.held = Boolean(observation.target());
      return true;
    }, { source: predicate.toString(), argument });
    if (controlled) {
      await page.waitForFunction(() => window.__routeObservation.held, undefined, { timeout }).catch(async error => {
        throw new Error(error.message + ' | ' + JSON.stringify(await snapshot(page)));
      });
      return;
    }
  }
  await page.waitForFunction(predicate, argument, { timeout }).catch(async error => {
    throw new Error(error.message + ' | ' + JSON.stringify(await snapshot(page)));
  });
}

const snapshot = page => page.evaluate(() => window.__nekaFormal.snapshot());

async function routePress(page, key) {
  const before = await snapshot(page);
  await page.keyboard.press(key);
  const delivered = await page.evaluate(({ key, tick }) => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const edge = { q: 'parry', k: 'heavy', f: 'characterSkill', Space: 'jump', r: 'retry', e: 'interact' }[key];
    const receipt = { key, tick, deliveredTick: scene.metrics.simulationTicks,
      held: window.__routeObservation.held, received: scene.pendingEdges.has(edge) };
    window.__routeObservation.inputs.push(receipt);
    return receipt;
  }, { key, tick: before.simulationTicks });
  assert.equal(delivered.held, true, 'browser transport holds the observed game tick');
  assert.equal(delivered.deliveredTick, before.simulationTicks, 'real input reaches the observed tick');
  assert.equal(delivered.received, true, 'the real keyboard event reaches the game input queue');
}

async function isolateTarget(page, enemyId) {
  await page.evaluate(id => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const target = scene.enemies.find(enemy => enemy.state.enemyId === id);
    const anchor = scene.roomRoster.find(enemy => enemy.enemyId === id);
    target.state = { ...target.state, x: anchor.x, y: anchor.y, direction: -1 };
    // Seed close enough for the visible blade to meet the body; ranged tests
    // keep their separate firing position.
    const playerX = target.typeId === 'crossbowman' ? 780 : target.state.x > 300 ? 420 : target.state.x - 42;
    scene.player.setPosition(playerX, anchor.y - 37);
    scene.player.body.reset(playerX, anchor.y - 37);
    scene.actions.facing = 1;
    for (const enemy of scene.enemies) {
      if (!enemy.combat.alive) continue;
      enemy.minX = enemy.state.x;
      enemy.maxX = enemy.state.x;
      enemy.state = { ...enemy.state, phase: 'staggered', phaseTick: 0, staggerTicks: 999, attackId: null };
    }
  }, enemyId);
  await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded);
}

async function positionAtAnchor(page, enemyId) {
  return page.evaluate(id => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const roster = scene.roomRoster.find(enemy => enemy.enemyId === id);
    scene.player.setPosition(roster.x - 36, roster.y - 37);
    scene.player.body.reset(roster.x - 36, roster.y - 37);
    return roster.dropSlotId;
  }, enemyId);
}

async function collectAtAnchor(page, enemyId) {
  const slotId = await positionAtAnchor(page, enemyId);
  await waitFor(page, id => window.__nekaFormal.snapshot().claimedDropSlots.includes(id), slotId);
}

async function killEnemy(page, enemyId, { shield = false } = {}) {
  await isolateTarget(page, enemyId);
  await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
  await page.keyboard.press('k');
  if (shield) {
    await waitFor(page, id => window.__nekaFormal.snapshot().enemies.find(enemy => enemy.id === id)?.shieldBrokenUntil > 0, enemyId);
    await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
    await page.keyboard.press('k');
  }
  await waitFor(page, id => window.__nekaFormal.snapshot().enemies.find(enemy => enemy.id === id)?.alive === false, enemyId);
  await collectAtAnchor(page, enemyId);
}

async function useExit(page) {
  await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.player.setPosition(992, 422);
    scene.player.body.reset(992, 422);
  });
  await waitFor(page, () => window.__nekaFormal.snapshot().nearExit);
  await page.keyboard.press('e');
}

async function fightRoom(page, roomNumber) {
  await waitFor(page, room => {
    const state = window.__nekaFormal.snapshot();
    return state.roomNumber === room && state.phase === 'combat' && state.enemies.length === 3 && state.enemies.every(enemy => enemy.alive);
  }, roomNumber);
  const start = await snapshot(page);
  assert.equal(start.phase, 'combat');
  assert.equal(start.roomNumber, roomNumber);
  for (const enemy of start.enemies) {
    await killEnemy(page, enemy.id, { shield: enemy.type === 'shieldbearer' });
  }
  await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'reward');
  assert.equal(await page.locator('#field-panel').isVisible(), true,
    'room choices remain visible after the combat HUD clears');
  assert.equal(await page.locator('#field-panel > .section-title').isVisible(), false,
    'the room choice card does not repeat the scene heading');
  assert.equal(await page.locator('#field-panel > .weapon-line').isVisible(), false,
    'the room choice card does not repeat the bottom HUD weapon');
  assert.equal(await page.locator('#field-panel > #character-skill-hud').isVisible(), false,
    'the room choice card does not repeat the bottom HUD skills');
  const rewardLayout = await page.evaluate(() => ({
    headingBottom: document.querySelector('.scene-heading').getBoundingClientRect().bottom,
    panelTop: document.querySelector('#field-panel').getBoundingClientRect().top,
  }));
  assert.ok(rewardLayout.panelTop >= rewardLayout.headingBottom + 16,
    'the reward choices clear the persistent scene heading');
  const cleared = await snapshot(page);
  assert.equal(cleared.defeatedEnemyIds.length, 3);
  assert.equal(cleared.spawnedDropSlots.filter(id => id.startsWith('r' + roomNumber + '/')).length, 3);
  assert.equal(cleared.claimedDropSlots.filter(id => id.startsWith('r' + roomNumber + '/')).length, 3);
  return cleared;
}

async function fixturePage(browser, url, save) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.addInitScript(({ key, save }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(save));
  }, { key: SAVE_KEY, save });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text()); });
  await page.goto(url);
  await waitFor(page, () => window.__nekaFormal?.ready && window.__nekaFormal.snapshot().scene === 'Camp');
  if (save.expedition) await resumeSavedRun(page);
  else await openCampService(page, 'lanzhi');
  return { context, page, errors };
}

async function blockWrites(page) {
  await page.evaluate(key => {
    const original = Storage.prototype.setItem;
    window.__rejectWrites = true;
    Storage.prototype.setItem = function (name, value) {
      if (window.__rejectWrites && name === key) throw new DOMException('Test storage failure', 'QuotaExceededError');
      return original.call(this, name, value);
    };
  }, SAVE_KEY);
}

const storedBytes = page => page.evaluate(key => localStorage.getItem(key), SAVE_KEY);

async function retryStorage(page) {
  await page.evaluate(() => { window.__rejectWrites = false; });
  await page.getByRole('button', { name: '重新读取', exact: true }).click();
  await resumeSavedRun(page);
  await waitFor(page, () => window.__nekaFormal.snapshot().error === null && !window.__nekaFormal.snapshot().storageBlocked);
}

async function verifyTransactions(browser, url) {
  const first = await fixturePage(browser, url, startExpedition(createInitialSave(), { runId: 'revive-and-failed-clear' }).save);
  const page = first.page;
  try {
    await killEnemy(page, 'pursuer-a');
    const claimed = await snapshot(page);
    await page.evaluate(() => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      const enemy = scene.enemies.find(enemy => enemy.state.enemyId === 'pursuer-b');
      enemy.state = { ...enemy.state, phase: 'approach', phaseTick: 0, attackId: null };
      scene.player.setPosition(420, 454);
      scene.player.body.reset(420, 454);
    });
    await waitFor(page, () => window.__nekaFormal.snapshot().playerCombat.dead);
    await waitFor(page, () => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      return scene.metrics.simulationTicks >= scene.retryReadyTick;
    });
    await page.keyboard.press('r');
    await waitFor(page, () => window.__nekaFormal.snapshot().reviveCount === 1 && !window.__nekaFormal.snapshot().playerCombat.dead);
    assert.equal((await snapshot(page)).revivesRemaining, 1);
    await killEnemy(page, 'pursuer-a');
    assert.deepEqual((await snapshot(page)).claimedDropSlots, claimed.claimedDropSlots);
    assert.deepEqual((await snapshot(page)).pendingMaterials, claimed.pendingMaterials);
    assert.deepEqual((await snapshot(page)).activeDropSlots, [], 'a claimed slot never returns as a phantom drop after revival');
    await killEnemy(page, 'pursuer-b');
    await isolateTarget(page, 'crossbow-a');
    await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
    const before = await storedBytes(page);
    await blockWrites(page);
    await page.keyboard.press('k');
    await waitFor(page, () => window.__nekaFormal.snapshot().storageBlocked);
    const failed = await snapshot(page);
    assert.equal(failed.error, 'write_failed');
    assert.equal(failed.phase, 'combat');
    assert.equal(failed.enemies.find(enemy => enemy.id === 'crossbow-a').alive, true);
    assert.equal(failed.experienceEvents.length, 0);
    assert.equal(await storedBytes(page), before, 'failed last-enemy transaction keeps the previous saved bytes');
    await waitFor(page, tick => window.__nekaFormal.snapshot().simulationTicks >= tick + 6, failed.simulationTicks);
    assert.deepEqual((await snapshot(page)).enemies, failed.enemies, 'the blocked scene stops enemy simulation');
    await page.screenshot({ path: path.join(evidence, 'last-enemy-save-failure.png'), fullPage: true });
    await retryStorage(page);
    const recovered = await fightRoom(page, 1);
    assert.equal(recovered.experienceEvents.length, 1);
    assert.deepEqual(recovered.pendingMaterials, { ironScrap: 3, forestCrystal: 1, brokenTabletCore: 0 });
    assert.deepEqual(first.errors, []);
  } finally { await first.context.close(); }

  let save = startExpedition(createInitialSave(), { runId: 'pickup-and-draw-failures' }).save;
  for (const slot of ['r1/pursuer-a/iron', 'r1/pursuer-b/iron', 'r1/archer/iron-crystal']) save = recordDropSpawn(save, slot).save;
  save = recordRoomClear(save).save;
  const second = await fixturePage(browser, url, save);
  try {
    const page = second.page;
    const before = await storedBytes(page);
    await blockWrites(page);
    await page.getByRole('button', { name: '抽取武器 · 两个候选' }).click();
    await waitFor(page, () => window.__nekaFormal.snapshot().error === 'write_failed');
    assert.deepEqual((await snapshot(page)).reward, { kind: 'choice', offers: [] });
    assert.equal(await storedBytes(page), before);
    await retryStorage(page);
    await page.evaluate(() => { window.__rejectWrites = true; });
    await positionAtAnchor(page, 'pursuer-a');
    await waitFor(page, () => window.__nekaFormal.snapshot().storageBlocked);
    const failed = await snapshot(page);
    assert.equal(failed.error, 'write_failed');
    assert.deepEqual(failed.claimedDropSlots, []);
    assert.deepEqual(failed.pendingMaterials, { ironScrap: 0, forestCrystal: 0, brokenTabletCore: 0 });
    assert.equal(failed.activeDropSlots.length, 3, 'a failed pickup retains the visible material');
    assert.equal(await storedBytes(page), before);
    await page.screenshot({ path: path.join(evidence, 'pickup-save-failure.png'), fullPage: true });
    await retryStorage(page);
    await page.getByRole('button', { name: /升级当前武器/ }).click();
    await useExit(page);
    assert.equal((await snapshot(page)).phase, 'exit');
    assert.equal((await snapshot(page)).roomNumber, 1);
    assert.equal(await page.locator('#exit-button').isDisabled(), true, 'unclaimed material blocks the exit even within reach');
    for (const enemyId of ['pursuer-a', 'pursuer-b', 'crossbow-a']) await collectAtAnchor(page, enemyId);
    assert.deepEqual((await snapshot(page)).pendingMaterials, { ironScrap: 3, forestCrystal: 1, brokenTabletCore: 0 });
    assert.deepEqual(second.errors, []);
  } finally { await second.context.close(); }
  return { reviveDeduplication: true, lastEnemyAtomicFailure: true, pickupAtomicFailure: true, drawAtomicFailure: true, unclaimedExitGate: true };
}

async function walkTo(page, x) {
  const direction = (await snapshot(page)).player.x < x ? 1 : -1;
  const key = direction > 0 ? 'd' : 'a';
  await page.keyboard.down(key);
  try {
    await waitFor(page, ({ x, direction }) => (window.__nekaFormal.snapshot().player.x - x) * direction >= 0, { x, direction }, 7000);
  } finally { await page.keyboard.up(key); }
  await waitFor(page, () => Math.abs(window.__nekaApp.game.scene.getScene('Expedition').player.body.velocity.x) < 0.01);
}

async function jumpTo(page, x) {
  await waitFor(page, () => { const state = window.__nekaFormal.snapshot(); return state.player.grounded && state.combat.kind === 'idle'; });
  const direction = (await snapshot(page)).player.x < x ? 1 : -1;
  const key = direction > 0 ? 'd' : 'a';
  await page.keyboard.down(key);
  await routePress(page, 'Space');
  try {
    await waitFor(page, ({ x, direction }) => (window.__nekaFormal.snapshot().player.x - x) * direction >= 0, { x, direction }, 7000);
  } finally { await page.keyboard.up(key); }
  await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded
    && Math.abs(window.__nekaApp.game.scene.getScene('Expedition').player.body.velocity.x) < 0.01);
}

async function parryAndCounter(page, enemyId, { counter = true } = {}) {
  const before = await snapshot(page);
  assert.equal(before.playerCombat.guard, 2, 'the real route reaches each melee without losing guard');
  const enemy = before.enemies.find(enemy => enemy.id === enemyId);
  const direction = Math.sign(enemy.x - before.player.x);
  const key = direction > 0 ? 'd' : 'a';
  await page.keyboard.down(key);
  try {
    await waitFor(page, ({ id, direction }) => {
      const state = window.__nekaFormal.snapshot();
      const enemy = state.enemies.find(enemy => enemy.id === id);
      return state.player.facing === direction && (enemy.x - state.player.x) * direction <= 42;
    }, { id: enemyId, direction });
  } finally { await page.keyboard.up(key); }
  const parryAt = enemy.type === 'thornlancer' ? 29 : enemy.type === 'shieldbearer' ? 23 : 17;
  await waitFor(page, ({ id, tick }) => {
    const enemy = window.__nekaFormal.snapshot().enemies.find(enemy => enemy.id === id);
    return enemy.phase === 'telegraph' && enemy.phaseTick >= tick;
  }, { id: enemyId, tick: parryAt });
  const warning = await snapshot(page);
  assert.equal(warning.enemies.find(enemy => enemy.id === enemyId).phaseTick, parryAt, 'observe the original exact parry warning tick');
  await routePress(page, 'q');
  await waitFor(page, ({ id, afterTick }) => window.__nekaFormal.snapshot().combatEvents.some(event =>
    event.type === 'parry' && event.enemyId === id && event.tick > afterTick), { id: enemyId, afterTick: before.simulationTicks });
  await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
  const parryEvent = (await snapshot(page)).combatEvents.find(event =>
    event.type === 'parry' && event.enemyId === enemyId && event.tick > before.simulationTicks);
  assert.equal(parryEvent.focusGain, 20, 'the real parry grants public focus plus the Flowing Mind bonus');
  assert.equal((await snapshot(page)).playerCombat.guard, before.playerCombat.guard, 'the recorded parry loses no guard');
  if (!counter) return parryEvent;
  await routePress(page, 'k');
  if (enemy.type === 'shieldbearer') {
    await waitFor(page, id => window.__nekaFormal.snapshot().enemies.find(enemy => enemy.id === id).shieldBrokenUntil > 0, enemyId);
    await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
    await routePress(page, 'k');
  }
  await waitFor(page, id => !window.__nekaFormal.snapshot().enemies.find(enemy => enemy.id === id).alive, enemyId);
  return parryEvent;
}

const observeRoute = page => page.evaluate(key => ({
  state: window.__nekaFormal.snapshot(),
  run: JSON.parse(localStorage.getItem(key)).expedition,
}), SAVE_KEY);

const focusAfterParries = (focus, parries) => parries.reduce(
  (total, event) => Math.min(100, total + event.focusGain), focus);

async function castEarnedSkill(page, skillId, focusCost, cooldownTicks, expectedFocus) {
  await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle'
    && window.__nekaFormal.snapshot().characterSkill.cooldownTicks === 0);
  const before = await snapshot(page);
  assert.equal(before.phase, 'combat');
  assert.ok(before.enemies.some(enemy => enemy.alive), 'the skill is used before combat ends');
  assert.equal(before.liveResources.focus, expectedFocus, 'all focus before the cast comes from recorded real parries');
  assert.ok(before.liveResources.focus >= focusCost, 'actual parries earned the cast cost');
  await routePress(page, 'f');
  await waitFor(page, ({ skillId, oldTick }) => {
    const skill = window.__nekaFormal.snapshot().characterSkill;
    return skill.lastCast?.skillId === skillId && skill.lastCast.tick !== oldTick;
  }, { skillId, oldTick: before.characterSkill.lastCast?.tick ?? null });
  if (skillId === 'wind-step') {
    await waitFor(page, () => window.__nekaFormal.snapshot().characterSkill.activeEffect === null);
  }
  const { state, run } = await observeRoute(page);
  assert.equal(state.liveResources.focus, before.liveResources.focus - focusCost);
  assert.equal(run.resources.focus, state.liveResources.focus, 'the earned-focus cost is persisted');
  assert.equal(run.resources.cooldowns.characterSkill, cooldownTicks, 'the cast atomically saves its full cooldown');
  assert.equal(state.characterSkill.cooldownTicks, Math.max(0, cooldownTicks - (state.simulationTicks - state.characterSkill.lastCast.tick)));
  let effect = null;
  if (skillId === 'wind-step') {
    assert.ok(state.characterSkill.lastCast.distance > 0 && state.characterSkill.lastCast.distance <= 5, 'real input moves the player within the 5U cap');
  } else if (skillId === 'concentration') {
    effect = state.characterSkill.activeEffect;
    assert.equal(effect?.skillId, 'concentration');
    assert.ok(effect.remainingTicks > 0 && effect.remainingTicks <= 60);
    assert.equal(effect.enemyTimeScale, 0.4);
  }
  return { skillId, beforeFocus: before.liveResources.focus, afterFocus: state.liveResources.focus,
    castTick: state.characterSkill.lastCast.tick, ...(state.characterSkill.lastCast.distance === undefined ? {} : { distance: state.characterSkill.lastCast.distance }),
    savedCooldown: run.resources.cooldowns.characterSkill, liveCooldown: state.characterSkill.cooldownTicks, ...(effect ? { effect } : {}) };
}

async function verifyPlayableRoute(browser, url, { activeId, focusCost, cooldownTicks } = {}) {
  const routeEvidence = path.join(evidence, activeId);
  await mkdir(routeEvidence, { recursive: true });
  const fixture = await fixturePage(browser, url, createInitialSave());
  const { page } = fixture;
  const rooms = [];
  let previousExit = null;
  let refresh;
  let revive;
  let leg = 'launch';
  try {
    await page.locator('[data-skill-active="' + activeId + '"]').check();
    await waitFor(page, ({ key, activeId }) => JSON.parse(localStorage.getItem(key)).profile.characters.wanderer.skillLoadout.activeId === activeId,
      { key: SAVE_KEY, activeId });
    await closeCampService(page);
    await openCampService(page, 'loren');
    await page.getByRole('button', { name: /出征/ }).click();
    controlledRoutes.add(page);
    for (let room = 1; room <= 3; room += 1) {
      await waitFor(page, room => { const state = window.__nekaFormal.snapshot(); return state.roomNumber === room && state.enemies.length === 3 && state.enemies.every(enemy => enemy.alive); }, room);
      const entry = await observeRoute(page);
      const entryResources = entry.run.roomEntryResources;
      assert.deepEqual(entry.run.resources, entryResources);
      assert.equal(entry.state.liveResources.focus, entryResources.focus);
      assert.equal(entry.state.liveResources.guard, entryResources.guard);
      assert.equal(entry.state.characterSkill.cooldownTicks, Math.max(0, (entryResources.cooldowns.characterSkill ?? 0) - entry.state.simulationTicks));
      assert.equal(entry.state.characterSkill.activeEffect, null);
      if (previousExit) {
        assert.equal(entryResources.focus, previousExit.focus, 'focus crosses the real E-door transition');
        assert.ok(entryResources.cooldowns.characterSkill <= previousExit.cooldowns.characterSkill, 'the transition never resets elapsed cooldown');
      } else {
        assert.equal(entryResources.focus, 0, 'the new-save route starts without injected focus');
        assert.equal(entry.state.characterSkill.activeId, activeId);
        assert.equal(entry.state.characterSkill.passiveId, 'flowing-mind');
      }
      if (room === 3) {
        leg = 'R3: earned cast and real death before retry';
        await waitFor(page, () => window.__nekaFormal.snapshot().characterSkill.cooldownTicks === 0);
        const downedParries = [await parryAndCounter(page, 'thorn-a', { counter: false })];
        if (activeId === 'concentration') downedParries.push(await parryAndCounter(page, 'thorn-a', { counter: false }));
        const earnedFocus = focusAfterParries(entryResources.focus, downedParries);
        const spent = await castEarnedSkill(page, activeId, focusCost, cooldownTicks, earnedFocus);
        assert.notEqual(spent.afterFocus, entryResources.focus, 'the attempt changes resources before rollback');
        await waitFor(page, () => window.__nekaFormal.snapshot().playerCombat.dead, undefined, 20_000);
        const downed = await observeRoute(page);
        assert.deepEqual(downed.run.resources, entryResources, 'real death atomically restores the saved room-entry resources');
        assert.equal(downed.run.revivesRemaining, 1);
        assert.equal(downed.state.liveResources.focus, spent.afterFocus, 'the downed attempt still exposes its spent live focus');
        assert.ok(downed.state.combatEvents.some(event => event.type === 'player_hit' && event.enemyId === 'thorn-a'));
        await waitFor(page, tick => window.__nekaFormal.snapshot().simulationTicks >= tick + 10, downed.state.simulationTicks);
        await routePress(page, 'r');
        await waitFor(page, () => window.__nekaFormal.snapshot().reviveCount === 1 && !window.__nekaFormal.snapshot().playerCombat.dead);
        const retried = await observeRoute(page);
        const retryTick = retried.state.combatEvents.find(event => event.type === 'revive').tick;
        assert.deepEqual(retried.run.resources, entryResources);
        assert.equal(retried.state.liveResources.focus, entryResources.focus);
        assert.equal(retried.state.liveResources.guard, entryResources.guard);
        assert.equal(retried.state.characterSkill.cooldownTicks, Math.max(0, entryResources.cooldowns.characterSkill - (retried.state.simulationTicks - retryTick)));
        assert.equal(retried.state.characterSkill.activeEffect, null);
        assert.equal(retried.state.characterSkill.lastCast, null);
        assert.deepEqual(retried.run.pendingMaterials, downed.run.pendingMaterials, 'reviving does not settle or duplicate materials');
        await page.screenshot({ path: path.join(routeEvidence, 'route-r3-skill-revive.png'), fullPage: true });
        revive = { entryResources, parries: downedParries, spent, downedLiveResources: downed.state.liveResources,
          restoredResources: retried.run.resources, liveAfterRetry: retried.state.liveResources, revivesRemaining: retried.run.revivesRemaining };
      }
      leg = 'R' + room + ': left melee';
      const left = (await snapshot(page)).enemies[0];
      const roomParries = [];
      if (activeId === 'concentration') roomParries.push(await parryAndCounter(page, left.id, { counter: false }));
      roomParries.push(await parryAndCounter(page, left.id));
      await walkTo(page, 225);
      await waitFor(page, slot => window.__nekaFormal.snapshot().claimedDropSlots.includes(slot), left.dropSlotId);
      if (room === 1) {
        leg = 'R1: existing sample-room bridge';
        await jumpTo(page, 370);
        assert.ok((await snapshot(page)).player.y < 410, 'the first jump lands on the raised one-way bridge');
        await walkTo(page, 479);
        await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded && window.__nekaFormal.snapshot().player.y > 430);
      }
      leg = 'R' + room + ': central melee';
      const central = (await snapshot(page)).enemies[1];
      roomParries.push(await parryAndCounter(page, central.id));
      await walkTo(page, central.x - 10);
      await waitFor(page, slot => window.__nekaFormal.snapshot().claimedDropSlots.includes(slot), central.dropSlotId);
      if (room === 1) {
        leg = 'R1: central ruin';
        await jumpTo(page, 417);
        await jumpTo(page, 585);
        assert.ok((await snapshot(page)).player.y < 340, 'the ruin is reached through the bridge, without teleporting');
      }
      leg = 'R' + room + ': crossbow lane';
      if (room === 1) await jumpTo(page, 776);
      else if (room === 2) {
        await jumpTo(page, 500);
        await walkTo(page, 650);
        await jumpTo(page, 790);
      } else {
        await walkTo(page, 550);
        await jumpTo(page, 760);
      }
      await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded);
      const ranged = (await snapshot(page)).enemies[2];
      leg = 'R' + room + ': earned-focus skill cast';
      if (activeId === 'wind-step' && room === 2) {
        await walkTo(page, 760);
        await jumpTo(page, 775);
      }
      const skillCast = await castEarnedSkill(page, activeId, focusCost, cooldownTicks, focusAfterParries(entryResources.focus, roomParries));
      leg = 'R' + room + ': close-range heavy after skill';
      await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
      await routePress(page, 'k');
      await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'reward');
      await walkTo(page, ranged.x);
      await waitFor(page, () => window.__nekaFormal.snapshot().activeDropSlots.length === 0);
      const mapLandings = [];
      if (room === 2) {
        leg = 'R2: cross the three optional bridge spans after combat';
        await jumpTo(page, 790);
        mapLandings.push((await snapshot(page)).player);
        await jumpTo(page, 650);
        mapLandings.push((await snapshot(page)).player);
        await walkTo(page, 500);
        await jumpTo(page, 400);
        mapLandings.push((await snapshot(page)).player);
        assert.ok(mapLandings.every(player => player.grounded && player.y === 390),
          'basic jumps land on all three raised bridge spans');
        if (activeId === 'wind-step') await page.screenshot({ path: path.join(routeEvidence, 'route-r2-bridge.png'), fullPage: true });
      } else if (room === 3) {
        leg = 'R3: reach both optional side ledges after combat';
        await walkTo(page, 200);
        await jumpTo(page, 240);
        mapLandings.push((await snapshot(page)).player);
        await jumpTo(page, 370);
        assert.ok((await snapshot(page)).player.y > 430, 'the center is a clear lower lane');
        await walkTo(page, 700);
        await jumpTo(page, 760);
        mapLandings.push((await snapshot(page)).player);
        assert.ok(mapLandings.every(player => player.grounded && player.y === 390),
          'both side ledges are reachable with basic jumps');
        if (activeId === 'wind-step') await page.screenshot({ path: path.join(routeEvidence, 'route-r3-right-ledge.png'), fullPage: true });
      }
      const cleared = await snapshot(page);
      assert.equal(cleared.resources.guard, room === 3 ? 1 : 2,
        room === 3 ? 'the elevated R3 archer can land one real shot during the first exposure' : 'the keyboard route clears R' + room + ' without losing guard');
      assert.equal(cleared.revivesRemaining, room === 3 ? 1 : 2);
      assert.equal(cleared.reward.kind, 'choice');
      const expectedFocus = focusAfterParries(entryResources.focus, roomParries) - focusCost;
      assert.equal(cleared.liveResources.focus, expectedFocus, 'actual parries minus the skill cost accumulate across rooms');
      await page.screenshot({ path: path.join(routeEvidence, 'route-r' + room + '-clear.png'), fullPage: true });
      if (room === 1) {
        leg = 'R1: reward refresh with earned skill resources';
        const beforeBytes = await storedBytes(page);
        await page.reload();
        await resumeSavedRun(page);
        await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'reward'
          && window.__nekaFormal.snapshot().simulationTicks > 0);
        const restored = await observeRoute(page);
        assert.equal(await storedBytes(page), beforeBytes, 'refreshing the reward phase preserves the save bytes');
        assert.deepEqual(restored.state.resources, cleared.resources);
        assert.equal(restored.state.liveResources.focus, cleared.liveResources.focus);
        assert.equal(restored.state.characterSkill.cooldownTicks, Math.max(0, restored.run.resources.cooldowns.characterSkill - restored.state.simulationTicks));
        assert.equal(restored.state.characterSkill.activeEffect, null);
        assert.equal(restored.state.enemies.length, 0, 'reward refresh cannot respawn rewardable enemies');
        await page.screenshot({ path: path.join(routeEvidence, 'route-r1-skill-refresh.png'), fullPage: true });
        refresh = { phase: restored.state.phase, resources: restored.run.resources, liveResources: restored.state.liveResources,
          savedBytesUnchanged: true, claimed: restored.run.claimedDropSlots };
        await walkTo(page, 225);
        await jumpTo(page, 370);
        await walkTo(page, 479);
        await jumpTo(page, 417);
        await jumpTo(page, 585);
        await jumpTo(page, 776);
      }
      await page.getByRole('button', { name: /升级当前武器/ }).click();
      leg = 'R' + room + ': right exit';
      if (room === 1) await jumpTo(page, 905);
      await walkTo(page, 982);
      await waitFor(page, room => {
        const { player, nearExit } = window.__nekaFormal.snapshot();
        return nearExit && player.grounded && (room === 1 || player.y > 430);
      }, room);
      const exit = await observeRoute(page);
      previousExit = exit.state.liveResources;
      rooms.push({ room, player: exit.state.player, guard: cleared.resources.guard, claimed: cleared.claimedDropSlots,
        revivesRemaining: cleared.revivesRemaining, entryResources, parries: roomParries, skillCast,
        mapLandings,
        exitResources: previousExit });
      await routePress(page, 'e');
    }
    await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'checkpoint');
    await page.getByRole('button', { name: '撤离并结算' }).click();
    await waitFor(page, () => window.__nekaFormal.snapshot().scene === 'Camp');
    const settled = await snapshot(page);
    assert.deepEqual(settled.profileMaterials, { ironScrap: 9, forestCrystal: 3, brokenTabletCore: 0 });
    assert.deepEqual(fixture.errors, []);
    const timing = await page.evaluate(() => ({ mode: 'real-tick holds during browser transport',
      matches: window.__routeObservation.matches, inputs: window.__routeObservation.inputs }));
    return { weapon: 'blade', skill: activeId, passive: 'flowing-mind', inputOnly: true, startsAtMenu: true, timing,
      loadoutReadAndSelectedAtCamp: true, focusEarnedFromRecordedParries: true,
      playerOrEnemyMutations: 0, resourceOrProgressFixturesAfterLaunch: 0,
      environment: { browser: browser.version(), phaser: await page.evaluate(() => window.__nekaFormal.phaserVersion), viewport: page.viewportSize() },
      rooms, refresh, revive, settled: settled.profileMaterials, errors: fixture.errors };
  } catch (error) {
    await page.screenshot({ path: path.join(routeEvidence, 'route-failure.png'), fullPage: true });
    throw new Error(leg + ': ' + error.message + ' | ' + JSON.stringify(await observeRoute(page)));
  } finally {
    await page.evaluate(() => window.__routeObservation?.restore());
    controlledRoutes.delete(page);
    await fixture.context.close();
  }
}

async function verifyFallDeath(browser, url) {
  let save = startExpedition(createInitialSave(), { runId: 'fall-death-browser' }).save;
  save = recordDropSpawn(save, 'r1/archer/iron-crystal').save;
  save = recordDropPickup(save, 'r1/archer/iron-crystal').save;
  const fixture = await fixturePage(browser, url, save);
  const { page } = fixture;
  const falls = [];
  await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const commitPlayerDeath = scene.commitPlayerDeath;
    scene.commitPlayerDeath = function (...args) {
      this.deathBodyTopAtCommit = this.player.body.top;
      return commitPlayerDeath.apply(this, args);
    };
  });
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded);
      await page.evaluate(() => {
        const scene = window.__nekaApp.game.scene.getScene('Expedition');
        for (const enemy of scene.enemies) {
          enemy.minX = enemy.state.x;
          enemy.maxX = enemy.state.x;
          enemy.state = { ...enemy.state, phase: 'staggered', phaseTick: 0, staggerTicks: 999, attackId: null };
        }
      });
      await page.keyboard.down('d');
      try { await waitFor(page, () => window.__nekaFormal.snapshot().playerCombat.dead); }
      finally { await page.keyboard.up('d'); }
      const downed = await snapshot(page);
      const bodyTop = await page.evaluate(() =>
        window.__nekaApp.game.scene.getScene('Expedition').deathBodyTopAtCommit);
      assert.ok(bodyTop > 576, 'real keyboard movement falls completely below the map');
      assert.equal(downed.playerCombat.guard, 0);
      assert.equal(downed.combatEvents.filter(event => event.type === 'player_downed' && event.cause === 'fall').length, attempt + 1);
      falls.push({ attempt: attempt + 1, bodyTop, revivesRemaining: downed.revivesRemaining });
      await page.screenshot({ path: path.join(evidence, 'fall-death-' + (attempt + 1) + '.png') });
      if (attempt < 2) {
        await waitFor(page, tick => window.__nekaFormal.snapshot().simulationTicks >= tick + 20, downed.simulationTicks);
        assert.equal((await snapshot(page)).revivesRemaining, 1 - attempt, 'a fall consumes exactly one revive');
        await page.keyboard.press('r');
        await waitFor(page, count => {
          const state = window.__nekaFormal.snapshot();
          return !state.playerCombat.dead && state.reviveCount === count;
        }, attempt + 1);
        const revived = await snapshot(page);
        assert.equal(revived.playerCombat.guard, 2);
        assert.ok(revived.player.x < 100, 'revive returns to the room entrance');
      } else {
        await waitFor(page, () => window.__nekaFormal.snapshot().scene === 'Camp');
        const settled = JSON.parse(await storedBytes(page));
        assert.equal(settled.expedition, null);
        assert.deepEqual(settled.settlementIds, ['fall-death-browser']);
        assert.deepEqual(settled.profile.materials, { ironScrap: 0, forestCrystal: 0, brokenTabletCore: 0 });
      }
    }
    assert.deepEqual(fixture.errors, []);
    return { falls, exhaustedRevivesSettleFailureOnce: true };
  } finally { await fixture.context.close(); }
}

async function verifyReturnToExit(page, phase) {
  const before = await snapshot(page);
  const bytes = await storedBytes(page);
  assert.equal(before.phase, phase);
  await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const original = scene.returnPlayerToExit;
    scene.fallReturnCount = 0;
    scene.fallReturnTick = null;
    scene.returnPlayerToExit = function (...args) {
      this.fallReturnCount += 1;
      this.fallReturnTick = this.metrics.simulationTicks;
      return original.apply(this, args);
    };
  });
  const key = before.player.x < 512 ? 'd' : 'a';
  await page.keyboard.down(key);
  try {
    await waitFor(page, () => window.__nekaApp.game.scene.getScene('Expedition').fallReturnCount === 1);
  } finally { await page.keyboard.up(key); }
  const returnTick = await page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').fallReturnTick);
  await waitFor(page, tick => window.__nekaFormal.snapshot().simulationTicks >= tick + 5, returnTick);
  const after = await snapshot(page);
  assert.equal(after.playerCombat.guard, before.playerCombat.guard);
  assert.equal(after.revivesRemaining, before.revivesRemaining);
  assert.equal(after.playerCombat.dead, false);
  assert.equal(after.phase, phase);
  assert.equal(after.nearExit, true, 'fall recovery leaves the player within the exit interaction range');
  assert.equal(await page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').fallReturnCount), 1,
    'the same fall returns the player exactly once');
  assert.equal(await storedBytes(page), bytes, 'safe recovery does not change saved resources or rewards');
  await page.screenshot({ path: path.join(evidence, phase + '-returned-to-exit.png') });
  await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.player.setPosition(84, 420);
    scene.player.body.reset(84, 420);
  });
  return { phase, mapBottom: 576, exit: { x: 992, y: 422 }, saveUnchanged: true };
}

async function verifyR2LowerLane(browser, url) {
  let save = startExpedition(createInitialSave(), { runId: 'r2-lower-lane-browser' }).save;
  save = recordRoomClear(save).save;
  save = resolveRoomReward(save, { kind: 'upgrade' }).save;
  save = advanceRoom(save).save;
  save = recordRoomClear(save).save;
  const fixture = await fixturePage(browser, url, save);
  const { page } = fixture;
  try {
    await page.evaluate(() => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      scene.player.setPosition(360, 340);
      scene.player.body.reset(360, 340);
      const original = scene.returnPlayerToExit;
      scene.fallReturnCount = 0;
      scene.returnPlayerToExit = function (...args) {
        this.fallReturnCount += 1;
        return original.apply(this, args);
      };
    });
    await waitFor(page, () => {
      const body = window.__nekaApp.game.scene.getScene('Expedition').player.body;
      return body.blocked.down && Math.abs(body.bottom - 416) < 0.1;
    });
    await walkTo(page, 450);
    await waitFor(page, () => {
      const body = window.__nekaApp.game.scene.getScene('Expedition').player.body;
      return body.blocked.down && Math.abs(body.bottom - 480) < 0.1;
    });
    const landed = await snapshot(page);
    assert.equal(landed.phase, 'reward');
    assert.ok(landed.player.x >= 440 && landed.player.x < 500);
    assert.equal(landed.playerCombat.dead, false);
    assert.equal(landed.revivesRemaining, 2);
    assert.equal(landed.combatEvents.some(event => event.type === 'player_downed'), false);
    assert.equal(await page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').fallReturnCount), 0,
      'the R2 physical lower floor is not mistaken for the map bottom');
    assert.deepEqual(fixture.errors, []);
    return { platform: 416, lowerLane: 480, revivesRemaining: landed.revivesRemaining };
  } finally { await fixture.context.close(); }
}

async function verifyBossLootFallReturn(browser, url) {
  let save = startExpedition(createInitialSave(), { runId: 'boss-loot-fall-return-browser' }).save;
  for (let room = 1; room <= 3; room++) {
    save = recordRoomClear(save).save;
    save = resolveRoomReward(save, { kind: 'upgrade' }).save;
    save = advanceRoom(save).save;
  }
  save = chooseCheckpoint(save, 'continue').save;
  save = defeatBoss(save).save;
  const fixture = await fixturePage(browser, url, save);
  const { page } = fixture;
  try {
    const before = await snapshot(page);
    const bytes = await storedBytes(page);
    await page.evaluate(() => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      const original = scene.returnPlayerToExit;
      scene.fallReturnCount = 0;
      scene.fallReturnTick = null;
      scene.returnPlayerToExit = function (...args) {
        this.fallReturnCount += 1;
        this.fallReturnTick = this.metrics.simulationTicks;
        return original.apply(this, args);
      };
      scene.solid.forEachTile(tile => {
        if (tile.index >= 0) tile.setCollision(false, false, false, false);
      });
    });
    await waitFor(page, () => window.__nekaApp.game.scene.getScene('Expedition').fallReturnCount === 1);
    const returnTick = await page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').fallReturnTick);
    await waitFor(page, tick => window.__nekaFormal.snapshot().simulationTicks >= tick + 5, returnTick);
    const after = await snapshot(page);
    assert.equal(after.phase, 'boss-loot');
    assert.equal(after.nearExit, true, 'fall recovery leaves the player within the exit interaction range');
    assert.equal(after.revivesRemaining, before.revivesRemaining);
    assert.deepEqual(after.resources, before.resources);
    assert.equal(await page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').fallReturnCount), 1);
    assert.equal(await storedBytes(page), bytes);
    assert.deepEqual(fixture.errors, []);
    return { phase: 'boss-loot', exit: { x: 992, y: 422 }, saveUnchanged: true };
  } finally { await fixture.context.close(); }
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
  await mkdir(evidence, { recursive: true });
  if (!process.argv.includes('--route-only')) {
  const fallDeath = await verifyFallDeath(browser, started.url);
  const r2LowerLane = await verifyR2LowerLane(browser, started.url);
  const bossLootFallReturn = await verifyBossLootFallReturn(browser, started.url);
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await context.addInitScript(({ key, save }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(save));
  }, { key: SAVE_KEY, save: createInitialSave() });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text());
  });
  page.on('response', response => { if (response.status() >= 400) errors.push('HTTP ' + response.status() + ' ' + response.url()); });
  await page.goto(started.url);
  await waitFor(page, () => window.__nekaFormal?.ready === true);
  await openCampService(page, 'loren');
  await page.getByRole('button', { name: '出征' }).click();
  await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'combat');
  await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded);

  await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.player.setPosition(120, 420);
    scene.player.body.reset(120, 420);
  });
  await waitFor(page, () => window.__nekaFormal.snapshot().playerCombat.guard === 1, undefined, 20_000);
  const hitEvent = (await snapshot(page)).combatEvents.find(event => event.type === 'player_hit');
  assert.ok(hitEvent, 'R1 guard loss comes from a live enemy attack');
  await isolateTarget(page, 'pursuer-a');
  await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
  const r1 = await fightRoom(page, 1);
  assert.equal(r1.resources.guard, 1, 'clearing the room saves the remaining guard');
  const rewardFallReturn = await verifyReturnToExit(page, 'reward');
  await page.screenshot({ path: path.join(evidence, 'r1-reward.png'), fullPage: true });
  assert.equal(r1.reward.kind, 'choice', 'room clear leaves the upgrade option available');
  await page.getByRole('button', { name: '抽取武器 · 两个候选' }).click();

  const lockedBefore = await page.evaluate(() => window.__nekaFormal.snapshot());
  assert.equal(lockedBefore.phase, 'reward');
  await page.reload();
  await resumeSavedRun(page);
  const afterRewardReload = await snapshot(page);
  assert.deepEqual(afterRewardReload.reward, lockedBefore.reward, 'saved candidates survive a reward-stage refresh');
  assert.deepEqual(afterRewardReload.activeDropSlots, []);
  assert.equal(await page.locator('#reward-upgrade').isVisible(), false, 'drawing consumes the upgrade option');
  await page.getByRole('button', { name: /巡行刀 ·|林弦弓 ·/ }).first().click();
  await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'exit');
  const r1Exit = await snapshot(page);
  assert.equal(r1Exit.resources.guard, 1);
  await page.keyboard.press('e');
  assert.equal((await snapshot(page)).roomNumber, 1, 'E away from the exit does not advance');
  assert.equal(await page.locator('#exit-button').isDisabled(), true);
  const exitFallReturn = await verifyReturnToExit(page, 'exit');
  await useExit(page);
  await waitFor(page, () => window.__nekaFormal.snapshot().roomNumber === 2 && window.__nekaFormal.snapshot().phase === 'combat');
  assert.equal((await snapshot(page)).playerCombat.guard, 1, 'remaining guard carries into R2');

  const r2 = await fightRoom(page, 2);
  await page.screenshot({ path: path.join(evidence, 'r2-reward.png'), fullPage: true });
  const weaponBeforeUpgrade = await page.evaluate(() => window.__nekaApp.session.snapshot().expedition.weapon);
  const epicUpgradeMaterial = Number(weaponBeforeUpgrade.stage === 4);
  await page.locator('#reward-upgrade').click();
  await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'exit');
  const upgraded = await page.evaluate(() => window.__nekaApp.session.snapshot().expedition);
  assert.equal(upgraded.weapon.stage, Math.min(4, weaponBeforeUpgrade.stage + 1));
  assert.deepEqual(upgraded.pendingMaterials, { ...r2.pendingMaterials, ironScrap: r2.pendingMaterials.ironScrap + epicUpgradeMaterial });
  assert.equal(upgraded.epicMaterialClaims, epicUpgradeMaterial, 'max-stage upgrade claims exactly one material reward');
  await page.reload();
  await resumeSavedRun(page);
  assert.equal((await snapshot(page)).phase, 'exit', 'exit stage resumes without respawning its encounter');
  assert.deepEqual((await snapshot(page)).enemies, []);
  await useExit(page);
  await waitFor(page, () => window.__nekaFormal.snapshot().roomNumber === 3 && window.__nekaFormal.snapshot().phase === 'combat');

  const r3 = await fightRoom(page, 3);
  await page.screenshot({ path: path.join(evidence, 'r3-reward.png'), fullPage: true });
  await page.getByRole('button', { name: '抽取武器 · 两个候选' }).click();
  await page.getByRole('button', { name: '保留当前配置' }).click();
  await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'exit');
  await useExit(page);
  await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'checkpoint');
  const checkpoint = await snapshot(page);
  assert.equal(checkpoint.experienceEvents.length, 3);
  assert.equal(checkpoint.resources.guard, 1);
  assert.equal(checkpoint.activeDropSlots.length, 0);
  await page.screenshot({ path: path.join(evidence, 'extraction-checkpoint.png'), fullPage: true });
  await page.reload();
  await resumeSavedRun(page);
  assert.equal((await snapshot(page)).phase, 'checkpoint');
  const beforeWithdrawal = await storedBytes(page);
  await blockWrites(page);
  await page.keyboard.press('e');
  await waitFor(page, () => window.__nekaFormal.snapshot().error === 'write_failed');
  assert.equal((await snapshot(page)).phase, 'checkpoint');
  assert.equal((await snapshot(page)).scene, 'Expedition');
  assert.equal(await storedBytes(page), beforeWithdrawal);
  await retryStorage(page);
  await page.keyboard.press('e');
  await waitFor(page, () => window.__nekaFormal.snapshot().scene === 'Camp' && window.__nekaFormal.snapshot().phase === 'camp');
  const settled = await snapshot(page);
  assert.equal(settled.experienceEvents.length, 0);
  assert.deepEqual(settled.profileMaterials, { ironScrap: 9 + epicUpgradeMaterial, forestCrystal: 3, brokenTabletCore: 0 });
  const settledSave = JSON.parse(await storedBytes(page));
  assert.equal(settledSave.profile.characters.wanderer.experience, checkpoint.experienceEvents.reduce((sum, event) => sum + event.amount, 0));
  assert.equal(settledSave.settlementIds.length, 1);
  await page.reload();
  await waitFor(page, () => window.__nekaFormal?.ready && window.__nekaFormal.snapshot().scene === 'Camp');
  assert.deepEqual((await snapshot(page)).profileMaterials, settled.profileMaterials);
  const transactions = await verifyTransactions(browser, started.url);

  const report = {
    browser: browser.version(),
    validationMode: 'component fixtures position players and isolate enemies; real keyboard actions produce all tested damage',
    viewport: { width: 1280, height: 720 },
    rooms: [r1, r2, r3].map(room => ({ roomNumber: room.roomNumber, phase: room.phase, defeated: room.defeatedEnemyIds,
      spawned: room.spawnedDropSlots, claimed: room.claimedDropSlots, resources: room.resources })),
    checkpoint: { phase: checkpoint.phase, experienceEvents: checkpoint.experienceEvents, pendingMaterials: checkpoint.pendingMaterials, resources: checkpoint.resources },
    settled: { phase: settled.phase, scene: settled.scene, materials: settled.profileMaterials ?? null },
    refreshStages: ['reward', 'exit', 'checkpoint'],
    transactions: { ...transactions, withdrawalAtomicFailure: true },
    upgradeReward: { stageBefore: weaponBeforeUpgrade.stage, stageAfter: upgraded.weapon.stage, ironScrapBonus: epicUpgradeMaterial },
    worldBounds: { fallDeath, r2LowerLane, exitFallReturn: [rewardFallReturn, exitFallReturn], bossLootFallReturn },
    errors,
  };
  await writeFile(path.join(evidence, 'acceptance.json'), JSON.stringify(report, null, 2) + '\n');
  assert.deepEqual(errors, []);
  console.log('Three-room pickup, unique reward, refresh, E-door, cross-room guard and extraction path passed.');
  console.log('Evidence: ' + path.relative(root, evidence));
  await context.close();
  }
  for (const routeConfig of selectedRoutes) {
    const route = await verifyPlayableRoute(browser, started.url, routeConfig);
    await writeFile(path.join(evidence, routeConfig.activeId, 'playable-route.json'), JSON.stringify(route, null, 2) + '\n');
    if (routeConfig.activeId === 'wind-step') {
      await writeFile(path.join(evidence, 'playable-route.json'), JSON.stringify(route, null, 2) + '\n');
    }
    console.log('Actual keyboard blade/' + routeConfig.activeId + ' route: three earned-focus casts, cross-room resources/cooldown, reward refresh, R3 real death/revive and extraction passed with tick-synchronized real input and no actor/resource fixtures.');
  }
} finally {
  if (browser) await browser.close();
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise(resolve => server.once('exit', resolve));
  }
}
