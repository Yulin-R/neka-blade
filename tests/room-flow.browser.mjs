import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createInitialSave } from '../src/domain/progression.js';
import { recordDropSpawn, recordRoomClear, startExpedition } from '../src/domain/expedition.js';
import { SAVE_KEY } from '../src/domain/save-store.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidence = path.join(process.env.NEKA_EVIDENCE_ROOT ? path.resolve(process.env.NEKA_EVIDENCE_ROOT) : path.join(root, 'evidence/dev-loop-20261211'), 't03-room-flow');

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
  await page.waitForFunction(predicate, argument, { timeout }).catch(async error => {
    throw new Error(error.message + ' | ' + JSON.stringify(await snapshot(page)));
  });
}

const snapshot = page => page.evaluate(() => window.__nekaFormal.snapshot());

async function isolateTarget(page, enemyId) {
  await page.evaluate(id => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const target = scene.enemies.find(enemy => enemy.state.enemyId === id);
    const anchor = scene.roomRoster.find(enemy => enemy.enemyId === id);
    target.state = { ...target.state, x: anchor.x, y: anchor.y, direction: -1 };
    const playerX = target.typeId === 'crossbowman' ? 780 : target.state.x > 300 ? 420 : target.state.x - 65;
    scene.player.setPosition(playerX, anchor.y - 10);
    scene.player.body.reset(playerX, anchor.y - 10);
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
    scene.player.setPosition(roster.x - 36, 420);
    scene.player.body.reset(roster.x - 36, 420);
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
  await waitFor(page, scene => window.__nekaFormal?.ready && window.__nekaFormal.snapshot().scene === scene
    && (scene === 'Camp' || window.__nekaFormal.snapshot().simulationTicks > 0), save.expedition ? 'Expedition' : 'Camp');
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
  await page.keyboard.press('Space');
  try {
    await waitFor(page, ({ x, direction }) => (window.__nekaFormal.snapshot().player.x - x) * direction >= 0, { x, direction }, 7000);
  } finally { await page.keyboard.up(key); }
  await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded
    && Math.abs(window.__nekaApp.game.scene.getScene('Expedition').player.body.velocity.x) < 0.01);
}

async function parryAndCounter(page, enemyId) {
  const before = await snapshot(page);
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
  await page.keyboard.press('q');
  await waitFor(page, id => window.__nekaFormal.snapshot().combatEvents.some(event => event.type === 'parry' && event.enemyId === id), enemyId);
  await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
  await page.keyboard.press('k');
  if (enemy.type === 'shieldbearer') {
    await waitFor(page, id => window.__nekaFormal.snapshot().enemies.find(enemy => enemy.id === id).shieldBrokenUntil > 0, enemyId);
    await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
    await page.keyboard.press('k');
  }
  await waitFor(page, id => !window.__nekaFormal.snapshot().enemies.find(enemy => enemy.id === id).alive, enemyId);
}

async function verifyPlayableRoute(browser, url) {
  const fixture = await fixturePage(browser, url, createInitialSave());
  const { page } = fixture;
  const rooms = [];
  let leg = 'launch';
  try {
    await page.getByRole('button', { name: /出征/ }).click();
    for (let room = 1; room <= 3; room += 1) {
      await waitFor(page, room => { const state = window.__nekaFormal.snapshot(); return state.roomNumber === room && state.enemies.length === 3 && state.enemies.every(enemy => enemy.alive); }, room);
      leg = 'R' + room + ': left melee';
      const left = (await snapshot(page)).enemies[0];
      await parryAndCounter(page, left.id);
      await walkTo(page, 225);
      await waitFor(page, slot => window.__nekaFormal.snapshot().claimedDropSlots.includes(slot), left.dropSlotId);
      leg = 'R' + room + ': first bridge';
      await jumpTo(page, 370);
      assert.ok((await snapshot(page)).player.y < 410, 'the first jump lands on the raised one-way bridge');
      await walkTo(page, 479);
      await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded && window.__nekaFormal.snapshot().player.y > 430);
      leg = 'R' + room + ': central melee';
      const central = (await snapshot(page)).enemies[1];
      await parryAndCounter(page, central.id);
      await walkTo(page, central.x - 10);
      await waitFor(page, slot => window.__nekaFormal.snapshot().claimedDropSlots.includes(slot), central.dropSlotId);
      leg = 'R' + room + ': climb back to bridge';
      await jumpTo(page, 417);
      leg = 'R' + room + ': central ruin';
      await jumpTo(page, 585);
      assert.ok((await snapshot(page)).player.y < 340, 'the ruin is reached through the bridge, without teleporting');
      leg = 'R' + room + ': crossbow ledge';
      await jumpTo(page, 776);
      await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded && window.__nekaFormal.snapshot().player.y > 400);
      await page.keyboard.press('k');
      await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'reward');
      await waitFor(page, () => window.__nekaFormal.snapshot().activeDropSlots.length === 0);
      const cleared = await snapshot(page);
      assert.equal(cleared.resources.guard, 2, 'the keyboard route clears R' + room + ' without losing guard');
      assert.equal(cleared.revivesRemaining, 2);
      assert.equal(cleared.reward.kind, 'choice');
      await page.screenshot({ path: path.join(evidence, 'route-r' + room + '-clear.png'), fullPage: true });
      await page.getByRole('button', { name: /升级当前武器/ }).click();
      leg = 'R' + room + ': right exit ledge';
      await jumpTo(page, 905);
      await walkTo(page, 982);
      await waitFor(page, () => window.__nekaFormal.snapshot().nearExit && window.__nekaFormal.snapshot().player.grounded);
      rooms.push({ room, player: (await snapshot(page)).player, guard: cleared.resources.guard, claimed: cleared.claimedDropSlots, revivesRemaining: cleared.revivesRemaining });
      await page.keyboard.press('e');
    }
    await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'checkpoint');
    await page.getByRole('button', { name: '撤离并结算' }).click();
    await waitFor(page, () => window.__nekaFormal.snapshot().scene === 'Camp');
    const settled = await snapshot(page);
    assert.deepEqual(settled.profileMaterials, { ironScrap: 9, forestCrystal: 3, brokenTabletCore: 0 });
    assert.deepEqual(fixture.errors, []);
    return { weapon: 'blade', inputOnly: true, startsAtMenu: true, playerOrEnemyMutations: 0, rooms, settled: settled.profileMaterials, errors: fixture.errors };
  } catch (error) {
    await page.screenshot({ path: path.join(evidence, 'route-failure.png'), fullPage: true });
    throw new Error(leg + ': ' + error.message);
  } finally { await fixture.context.close(); }
}

let server;
let browser;
try {
  const started = await startServer();
  server = started.server;
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  await mkdir(evidence, { recursive: true });
  if (!process.argv.includes('--route-only')) {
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
  await page.screenshot({ path: path.join(evidence, 'r1-reward.png'), fullPage: true });
  assert.equal(r1.reward.kind, 'choice', 'room clear leaves the upgrade option available');
  await page.getByRole('button', { name: '抽取武器 · 两个候选' }).click();

  const lockedBefore = await page.evaluate(() => window.__nekaFormal.snapshot());
  assert.equal(lockedBefore.phase, 'reward');
  await page.reload();
  await waitFor(page, () => window.__nekaFormal?.ready && window.__nekaFormal.snapshot().scene === 'Expedition');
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
  await useExit(page);
  await waitFor(page, () => window.__nekaFormal.snapshot().roomNumber === 2 && window.__nekaFormal.snapshot().phase === 'combat');
  assert.equal((await snapshot(page)).playerCombat.guard, 1, 'remaining guard carries into R2');

  const r2 = await fightRoom(page, 2);
  await page.screenshot({ path: path.join(evidence, 'r2-reward.png'), fullPage: true });
  await page.getByRole('button', { name: /升级当前武器/ }).click();
  await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'exit');
  await page.reload();
  await waitFor(page, () => window.__nekaFormal?.ready && window.__nekaFormal.snapshot().scene === 'Expedition');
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
  await waitFor(page, () => window.__nekaFormal?.ready && window.__nekaFormal.snapshot().scene === 'Expedition');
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
  assert.deepEqual(settled.profileMaterials, { ironScrap: 9, forestCrystal: 3, brokenTabletCore: 0 });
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
    errors,
  };
  await writeFile(path.join(evidence, 'acceptance.json'), JSON.stringify(report, null, 2) + '\n');
  assert.deepEqual(errors, []);
  console.log('Three-room pickup, unique reward, refresh, E-door, cross-room guard and extraction path passed.');
  console.log('Evidence: ' + path.relative(root, evidence));
  await context.close();
  }
  const route = await verifyPlayableRoute(browser, started.url);
  await writeFile(path.join(evidence, 'playable-route.json'), JSON.stringify(route, null, 2) + '\n');
  console.log('Actual keyboard blade route: three rooms, pickups, upgrades, exits and extraction passed without runtime mutations.');
} finally {
  if (browser) await browser.close();
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise(resolve => server.once('exit', resolve));
  }
}
