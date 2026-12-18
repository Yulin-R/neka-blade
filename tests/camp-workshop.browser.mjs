import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { SAVE_KEY } from '../src/domain/save-store.js';
import { closeCampService, openCampService } from './helpers/camp-service.mjs';
import { moveMouseToWorldPoint } from './helpers/browser-coordinates.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceRoot = process.env.NEKA_EVIDENCE_ROOT ? path.resolve(process.env.NEKA_EVIDENCE_ROOT)
  : path.join(root, 'evidence/dev-loop-20261212');
const evidence = path.join(evidenceRoot, 't03-workshop');
const talentEvidence = path.join(evidenceRoot, 't03-talents');
const snapshot = page => page.evaluate(() => window.__nekaFormal.snapshot());
async function platformSupport(page, x, y) {
  return page.evaluate(({ x, y }) => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const footY = y + 30;
    const solid = scene.solid.getTileAtWorldXY(x, footY);
    const oneWay = scene.oneWay.getTileAtWorldXY(x, footY);
    return {
      solid: solid?.collides ? solid.index : -1,
      oneWay: oneWay?.collides && oneWay.collideUp ? oneWay.index : -1,
    };
  }, { x, y });
}
const bytes = page => page.evaluate(key => localStorage.getItem(key), SAVE_KEY);
const saved = async page => JSON.parse(await bytes(page));
const bowInput = 'input[name="weapon"][value="bow"]';
const clueControls = [
  ['bow', '#ask-bow-clue', '#bow-discovery-state'],
  ['ironScrap', '#ask-iron-clue', '#iron-discovery-state'],
  ['forestCrystal', '#ask-crystal-clue', '#crystal-discovery-state'],
  ['brokenTabletCore', '#ask-core-clue', '#core-discovery-state'],
];
const clueSourceContracts = {
  bow: [/断碑外缘/, /清理后/, /抽取武器/, /实际选中/, /预览不算/],
  ironScrap: [/追击者/, /弩手/, /盾卫/, /棘枪卫/, /死亡掉落/],
  forestCrystal: [/第 1、2 房弩手/, /第 3 房盾卫/],
  brokenTabletCore: [/继续/, /断碑守卫/, /拾取/, /安全出口/],
};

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
    if (server.exitCode !== null) throw new Error('Workshop server exited: ' + output);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  server.kill();
  throw new Error('Workshop server did not start: ' + output);
}

async function waitFor(page, predicate, argument, timeout = 12_000) {
  const controlled = await page.evaluate(({ source, argument }) => {
    if (window.__nekaApp?.currentScene !== 'Expedition') return false;
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    let observation = window.__workshopObservation;
    if (!observation) {
      const tick = scene.tick;
      observation = window.__workshopObservation = { held: true, target: null };
      // Hold matched simulation ticks during browser transport, preserving real input.
      // Actor, resource, encounter and save fields remain under the game rules.
      scene.tick = function (...args) {
        if (observation.held) return;
        const result = tick.apply(this, args);
        if (observation.target()) observation.held = true;
        return result;
      };
      observation.restore = () => { scene.tick = tick; delete window.__workshopObservation; };
    }
    observation.target = new Function('argument', 'return (' + source + ')(argument);').bind(null, argument);
    observation.held = Boolean(observation.target());
    return true;
  }, { source: predicate.toString(), argument });
  try {
    if (controlled) await page.waitForFunction(() => window.__workshopObservation.held, undefined, { timeout });
    else await page.waitForFunction(predicate, argument, { timeout });
  } catch (error) {
    throw new Error(error.message + ' | ' + JSON.stringify(await snapshot(page)));
  }
}

async function readyInCamp(page) {
  await waitFor(page, () => window.__nekaFormal?.ready
    && window.__nekaFormal.snapshot().scene === 'Camp' && window.__nekaFormal.snapshot().error === null);
  await openCampService(page, 'bulo');
}

async function assertMasked(page) {
  for (const [, , state] of clueControls) {
    assert.match(await page.locator(state).innerText(), /[？?]{2}/);
    assert.equal(await page.locator(state).getAttribute('data-discovered'), 'false');
  }
  assert.doesNotMatch(await page.locator('#bow-option').innerText(), /林弦弓/);
  assert.equal(await page.locator(bowInput).isDisabled(), true);
  for (const prefix of ['iron', 'crystal', 'core']) {
    assert.equal(await page.locator('#' + prefix + '-value').innerText(), '？？');
  }
}

// Movement and combat use real input with tick-synchronized observations. No save or actor fixtures are installed.
async function settleMovement(page) {
  const releasedAt = (await snapshot(page)).simulationTicks;
  await waitFor(page, tick => {
    const state = window.__nekaFormal.snapshot();
    return state.simulationTicks >= tick + 8 && state.player.grounded;
  }, releasedAt);
}

async function walkTo(page, x) {
  const direction = (await snapshot(page)).player.x < x ? 1 : -1;
  const key = direction > 0 ? 'd' : 'a';
  await page.keyboard.down(key);
  try {
    await waitFor(page, ({ x, direction }) => (window.__nekaFormal.snapshot().player.x - x) * direction >= 0, { x, direction }, 7000);
  } finally { await page.keyboard.up(key); }
  await settleMovement(page);
}

async function jumpTo(page, x) {
  await waitFor(page, () => { const state = window.__nekaFormal.snapshot(); return state.player.grounded && state.combat.kind === 'idle'; });
  const direction = (await snapshot(page)).player.x < x ? 1 : -1;
  const key = direction > 0 ? 'd' : 'a';
  await page.keyboard.down(key);
  try {
    await page.keyboard.press('Space');
    await waitFor(page, ({ x, direction }) => (window.__nekaFormal.snapshot().player.x - x) * direction >= 0, { x, direction }, 7000);
  } finally { await page.keyboard.up(key); }
  await settleMovement(page);
}

async function aimAtWorldPoint(page, x, y) {
  await moveMouseToWorldPoint(page, 'Expedition', { x, y });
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
      const target = state.enemies.find(enemy => enemy.id === id);
      return state.player.facing === direction && (target.x - state.player.x) * direction <= 42;
    }, { id: enemyId, direction });
  } finally { await page.keyboard.up(key); }
  const parryAt = enemy.type === 'thornlancer' ? 29 : enemy.type === 'shieldbearer' ? 23 : 17;
  await waitFor(page, ({ id, tick }) => {
    const enemy = window.__nekaFormal.snapshot().enemies.find(enemy => enemy.id === id);
    return enemy.phase === 'telegraph' && enemy.phaseTick >= tick;
  }, { id: enemyId, tick: parryAt });
  const ready = await snapshot(page);
  assert.equal(ready.enemies.find(enemy => enemy.id === enemyId).phaseTick, parryAt);
  await page.keyboard.press('q');
  await waitFor(page, id => window.__nekaFormal.snapshot().combatEvents.some(event => event.type === 'parry' && event.enemyId === id), enemyId);
  assert.equal((await snapshot(page)).playerCombat.guard, before.playerCombat.guard, 'parry preserves guard');
  await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
  await page.keyboard.press('k');
  if (enemy.type === 'shieldbearer') {
    await waitFor(page, id => window.__nekaFormal.snapshot().enemies.find(enemy => enemy.id === id).shieldBrokenUntil > 0, enemyId);
    await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
    await page.keyboard.press('k');
  }
  await waitFor(page, id => !window.__nekaFormal.snapshot().enemies.find(enemy => enemy.id === id).alive, enemyId);
}

async function verifyWorkshop(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const inputReceipts = [];
  const press = page.keyboard.press.bind(page.keyboard);
  page.keyboard.press = async (key, options) => {
    const before = await page.evaluate(() => window.__workshopObservation?.held
      && window.__nekaApp.currentScene === 'Expedition' ? window.__nekaFormal.snapshot().simulationTicks : null);
    await press(key, options);
    if (before === null) return;
    const receipt = await page.evaluate(({ key, tick }) => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      const edge = { q: 'parry', k: 'heavy', j: 'light', Space: 'jump', e: 'interact' }[key];
      return { key, tick, deliveredTick: scene.metrics.simulationTicks, received: scene.pendingEdges.has(edge) };
    }, { key, tick: before });
    inputReceipts.push(receipt);
    assert.equal(receipt.deliveredTick, before, 'real keyboard input reaches the observed tick');
    assert.equal(receipt.received, true, 'real keyboard input reaches the game queue');
  };
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text());
  });
  page.on('response', response => { if (response.status() >= 400) errors.push('HTTP ' + response.status() + ' ' + response.url()); });
  let leg = 'fresh camp';
  try {
    await page.goto(url);
    await readyInCamp(page);
    assert.deepEqual((await snapshot(page)).profileMaterials, { ironScrap: 0, forestCrystal: 0, brokenTabletCore: 0 });
    await assertMasked(page);
    assert.equal(await page.locator('#craft-bow-button').isDisabled(), true);
    assert.match(await page.locator('#bow-recipe-state').innerText(), /已知/);
    await page.screenshot({ path: path.join(evidence, 'camp-undiscovered.png'), fullPage: true });

    leg = 'optional clues and refresh';
    for (const [id, button] of clueControls) {
      await page.locator(button).click();
      await waitFor(page, ({ key, id }) => JSON.parse(localStorage.getItem(key))?.profile.knownClues?.includes(id), { key: SAVE_KEY, id });
      const clueText = await page.locator('#source-clue-status').innerText();
      for (const expected of clueSourceContracts[id]) assert.match(clueText, expected);
      await assertMasked(page);
    }
    const cluesSave = await saved(page);
    assert.deepEqual(cluesSave.profile.discoveredWeapons, ['blade']);
    assert.deepEqual(cluesSave.profile.discoveredMaterials, []);
    assert.deepEqual(cluesSave.profile.materials, { ironScrap: 0, forestCrystal: 0, brokenTabletCore: 0 });
    assert.deepEqual(cluesSave.profile.unlockedStartingWeapons, ['blade']);
    const cluesBytes = await bytes(page);
    await page.reload();
    await readyInCamp(page);
    await assertMasked(page);
    assert.equal(await bytes(page), cluesBytes, 'refresh preserves clues without discovering the items');
    await page.screenshot({ path: path.join(evidence, 'camp-clues-still-masked.png'), fullPage: true });

    leg = 'free blade launch';
    assert.equal(await page.locator('input[name="weapon"][value="blade"]').isChecked(), true);
    await closeCampService(page);
    await openCampService(page, 'loren');
    await page.locator('#launch-button').click();
    await waitFor(page, () => window.__nekaFormal.snapshot().scene === 'Expedition' && window.__nekaFormal.snapshot().simulationTicks > 0);
    assert.deepEqual((await saved(page)).expedition.weapon, { weaponId: 'blade', stage: 1 });
    const rooms = [];
    for (let room = 1; room <= 3; room += 1) {
      await waitFor(page, room => {
        const state = window.__nekaFormal.snapshot();
        return state.roomNumber === room && state.phase === 'combat' && state.enemies.length === 3 && state.enemies.every(enemy => enemy.alive);
      }, room);
      const mapLandings = [];
      leg = 'R' + room + ' left melee and pickup';
      const left = (await snapshot(page)).enemies[0];
      await parryAndCounter(page, left.id);
      await walkTo(page, 225);
      await waitFor(page, slot => window.__nekaFormal.snapshot().claimedDropSlots.includes(slot), left.dropSlotId);
      assert.ok((await saved(page)).profile.discoveredMaterials.includes('ironScrap'));
      leg = 'R' + room + ' bridge and central melee';
      if (room < 3) {
        await jumpTo(page, 370);
        assert.ok((await snapshot(page)).player.y < 410, 'the bridge is reached with a real jump');
      }
      await walkTo(page, 479);
      await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded && window.__nekaFormal.snapshot().player.y > 430);
      if (room === 3) {
        leg = 'R3 central lower lane';
        const player = (await snapshot(page)).player;
        const support = await platformSupport(page, player.x, player.y);
        assert.ok(support.solid >= 0 || support.oneWay >= 0, JSON.stringify({ player, support }));
        mapLandings.push({ ...player, support });
      }
      const central = (await snapshot(page)).enemies[1];
      await parryAndCounter(page, central.id);
      await walkTo(page, central.x - 10);
      await waitFor(page, slot => window.__nekaFormal.snapshot().claimedDropSlots.includes(slot), central.dropSlotId);
      if (room === 1) {
        leg = 'R1 ruin and crossbow';
        await jumpTo(page, 417);
        await jumpTo(page, 585);
        assert.ok((await snapshot(page)).player.y < 340, 'the ruin is reached through the bridge');
        await jumpTo(page, 776);
        await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded
          && window.__nekaFormal.snapshot().player.y > 400);
      } else if (room === 2) {
        leg = 'R2 cross all three bridge spans';
        for (const x of [370, 585, 776]) {
          await jumpTo(page, x);
          const player = (await snapshot(page)).player;
          assert.equal(player.grounded, true);
          assert.equal(player.y, 390, 'the player lands on the R2 one-way bridge surface');
          const support = await platformSupport(page, player.x, player.y);
          assert.ok(support.oneWay >= 0 || support.solid >= 0, JSON.stringify({ player, support }));
          assert.ok(support.oneWay >= 0, JSON.stringify({ player, support }));
          mapLandings.push({ ...player, support });
        }
        const crossbow = (await snapshot(page)).enemies.find(enemy => enemy.type === 'crossbowman');
        const support = await platformSupport(page, crossbow.x, crossbow.y);
        assert.ok(support.oneWay >= 0 || support.solid >= 0, JSON.stringify({ crossbow, support }));
        assert.ok(support.oneWay >= 0, JSON.stringify({ crossbow, support }),
          'the R2 crossbow stands on the collidable one-way bridge');
        await page.screenshot({ path: path.join(evidence, 'r2-bridge-landings.png'), fullPage: true });
      } else {
        leg = 'R3 right ledge and crossbow';
        await walkTo(page, 550);
        await jumpTo(page, 760);
        const player = (await snapshot(page)).player;
        assert.equal(player.grounded, true);
        assert.equal(player.y, 390, 'the player lands on the R3 one-way side ledge');
        const support = await platformSupport(page, player.x, player.y);
        assert.ok(support.oneWay >= 0 || support.solid >= 0, JSON.stringify({ player, support }));
        assert.ok(support.oneWay >= 0, JSON.stringify({ player, support }));
        mapLandings.push({ ...player, support });
        const crossbow = (await snapshot(page)).enemies.find(enemy => enemy.type === 'crossbowman');
        const enemySupport = await platformSupport(page, crossbow.x, crossbow.y);
        assert.ok(enemySupport.oneWay >= 0 || enemySupport.solid >= 0,
          JSON.stringify({ crossbow, support: enemySupport }));
        assert.ok(enemySupport.oneWay >= 0, JSON.stringify({ crossbow, support: enemySupport }),
          'the R3 crossbow stands on the collidable one-way side ledge');
      }
      await page.keyboard.press('k');
      await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'reward');
      const ranged = (await snapshot(page)).enemies.find(enemy => enemy.type === 'crossbowman');
      await walkTo(page, ranged.x);
      await waitFor(page, () => window.__nekaFormal.snapshot().activeDropSlots.length === 0);
      const cleared = await snapshot(page);
      assert.equal(cleared.resources.guard, room === 3 ? 1 : 2);
      assert.equal(cleared.revivesRemaining, 2);
      assert.equal(cleared.claimedDropSlots.filter(id => id.startsWith('r' + room + '/')).length, 3);
      assert.deepEqual(cleared.pendingMaterials, { ironScrap: room * 3, forestCrystal: room, brokenTabletCore: 0 });
      assert.deepEqual((await saved(page)).profile.discoveredWeapons, ['blade']);
      if (room === 3) {
        assert.ok(cleared.combatEvents.some(event => event.type === 'player_hit' && event.enemyId === 'crossbow-a'),
          'the R3 crossbow creates the single accepted real-hit tradeoff');
        const crossbowHit = cleared.combatEvents.findLast(event =>
          event.type === 'enemy_hit' && event.enemyId === 'crossbow-a');
        assert.ok(crossbowHit?.attackId.startsWith('player-action:'),
          'the R3 crossbow is defeated with real keyboard attack input');
        assert.equal(crossbowHit.damage, 2, 'the short-platform heavy reaches the crossbow from the lower whitebox route');
      }
      rooms.push({ room, guard: cleared.resources.guard, revivesRemaining: cleared.revivesRemaining,
        claimed: cleared.claimedDropSlots, materials: cleared.pendingMaterials, mapLandings });
      if (room < 3) await page.locator('#reward-upgrade').click();
      else {
        leg = 'R3 bow preview and actual selection';
        await page.locator('#reward-start-draw').click();
        await waitFor(page, () => window.__nekaFormal.snapshot().reward?.kind === 'draw');
        assert.equal((await saved(page)).expedition.reward.offers[1].weaponId, 'bow');
        assert.deepEqual((await saved(page)).profile.discoveredWeapons, ['blade'], 'previewing an offer does not discover its weapon');
        await page.screenshot({ path: path.join(evidence, 'r3-bow-offer-undiscovered.png'), fullPage: true });
        await page.locator('#reward-draw-bow').click();
        await waitFor(page, () => window.__nekaFormal.snapshot().weaponId === 'bow');
        assert.ok((await saved(page)).profile.discoveredWeapons.includes('bow'));
        assert.deepEqual((await saved(page)).profile.unlockedStartingWeapons, ['blade'], 'a found run weapon is not a crafted starting weapon');
      }
      await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'exit');
      leg = 'R' + room + ' exit';
      await jumpTo(page, 905);
      if (room === 2) {
        const player = (await snapshot(page)).player;
        assert.equal(player.grounded, true);
        assert.ok(player.y > 430, 'the route returns from the bridge to the lower solid floor before the exit');
        const support = await platformSupport(page, player.x, player.y);
        assert.ok(support.solid >= 0, JSON.stringify({ player, support }));
      }
      await walkTo(page, 982);
      await waitFor(page, () => window.__nekaFormal.snapshot().nearExit && window.__nekaFormal.snapshot().player.grounded);
      await page.keyboard.press('e');
    }

    leg = 'checkpoint extraction';
    await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'checkpoint');
    await page.locator('#withdraw-button').click();
    await readyInCamp(page);
    const settled = await saved(page);
    assert.deepEqual(settled.profile.materials, { ironScrap: 9, forestCrystal: 3, brokenTabletCore: 0 });
    assert.equal(settled.settlementIds.length, 1);
    assert.deepEqual(settled.profile.discoveredMaterials.toSorted(), ['forestCrystal', 'ironScrap']);
    assert.match(await page.locator('#bow-discovery-state').innerText(), /林弦弓/);
    assert.match(await page.locator('#iron-discovery-state').innerText(), /铁屑/);
    assert.match(await page.locator('#crystal-discovery-state').innerText(), /林晶/);
    assert.match(await page.locator('#core-discovery-state').innerText(), /[？?]{2}/);
    for (const state of ['#bow-discovery-state', '#iron-discovery-state', '#crystal-discovery-state']) {
      assert.equal(await page.locator(state).getAttribute('data-discovered'), 'true');
    }
    assert.equal(await page.locator('#core-discovery-state').getAttribute('data-discovered'), 'false');
    assert.equal(await page.locator(bowInput).isDisabled(), true);
    assert.equal(await page.locator('#craft-bow-button').isEnabled(), true);
    await page.screenshot({ path: path.join(evidence, 'camp-found-and-funded.png'), fullPage: true });

    leg = 'talent guarded-start learning and persistence';
    await openCampService(page, 'lanzhi');
    const earnedCharacter = settled.profile.characters.wanderer;
    assert.ok(earnedCharacter.availableTalentPoints >= 1, 'the real expedition settlement earned a talent point');
    await page.locator('[data-talent="guarded-start"]').click();
    await waitFor(page, ({ key }) => JSON.parse(localStorage.getItem(key))?.profile.characters.wanderer.talents.includes('guarded-start'), { key: SAVE_KEY });
    const guardedSave = await saved(page);
    assert.equal(guardedSave.profile.characters.wanderer.availableTalentPoints, earnedCharacter.availableTalentPoints - 1);
    const guardedBytes = await bytes(page);
    await page.screenshot({ path: path.join(talentEvidence, 'camp-guarded-start.png'), fullPage: true });
    await page.reload();
    await readyInCamp(page);
    await openCampService(page, 'lanzhi');
    assert.equal(await bytes(page), guardedBytes, 'the learned talent survives reload');

    leg = 'talent guarded-start expedition lock and initial guard';
    await closeCampService(page);
    await openCampService(page, 'loren');
    await page.locator('#launch-button').click();
    await waitFor(page, () => {
      const state = window.__nekaFormal.snapshot();
      return state.scene === 'Expedition' && state.roomNumber === 1 && state.phase === 'combat'
        && state.simulationTicks > 0 && state.player.grounded;
    });
    const guardedRun = await saved(page);
    const guardedLive = await snapshot(page);
    assert.deepEqual(guardedRun.expedition.characterConfig.talents, ['guarded-start']);
    assert.equal(guardedRun.expedition.resources.guard, 3);
    assert.equal(guardedRun.expedition.roomEntryResources.guard, 3);
    assert.equal(guardedLive.playerCombat.guard, 3);
    assert.equal(await page.locator('#guard-value').innerText(), '3 / 3');
    const guardedConfigLocked = await page.locator('#talent-panel').isHidden();
    const guardedControlDisabled = await page.locator('[data-talent="keen-edge"]').isDisabled();
    assert.equal(guardedConfigLocked, true);
    assert.equal(guardedControlDisabled, true);
    await page.screenshot({ path: path.join(talentEvidence, 'expedition-guarded-start.png'), fullPage: true });
    await page.locator('#pause-button').click();
    await waitFor(page, () => window.__nekaFormal.snapshot().paused === true);
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#abandon-button').click();
    await readyInCamp(page);
    assert.equal((await saved(page)).expedition, null);

    leg = 'talent free reset and keen-edge learning';
    await openCampService(page, 'lanzhi');
    await page.locator('#reset-talents-button').click();
    await waitFor(page, ({ key, points }) => {
      const character = JSON.parse(localStorage.getItem(key))?.profile.characters.wanderer;
      return character?.talents.length === 0 && character.availableTalentPoints === points;
    }, { key: SAVE_KEY, points: earnedCharacter.availableTalentPoints });
    const resetSave = await saved(page);
    assert.deepEqual(resetSave.profile.characters.wanderer.talents, []);
    assert.equal(resetSave.profile.characters.wanderer.availableTalentPoints, earnedCharacter.availableTalentPoints);
    const resetBytes = await bytes(page);
    await page.screenshot({ path: path.join(talentEvidence, 'camp-talent-reset.png'), fullPage: true });
    await page.reload();
    await readyInCamp(page);
    await openCampService(page, 'lanzhi');
    assert.equal(await bytes(page), resetBytes, 'free reset and refunded point survive reload');
    await page.locator('[data-talent="keen-edge"]').click();
    await waitFor(page, ({ key }) => JSON.parse(localStorage.getItem(key))?.profile.characters.wanderer.talents.includes('keen-edge'), { key: SAVE_KEY });
    const keenSave = await saved(page);
    assert.deepEqual(keenSave.profile.characters.wanderer.talents, ['keen-edge']);
    assert.equal(keenSave.profile.characters.wanderer.availableTalentPoints, earnedCharacter.availableTalentPoints - 1);
    await page.screenshot({ path: path.join(talentEvidence, 'camp-keen-edge.png'), fullPage: true });

    leg = 'craft storage failure';
    await closeCampService(page);
    await openCampService(page, 'bulo');
    const beforeCraft = await bytes(page);
    // Fault injection replaces only the next save write; it never seeds or edits game state.
    await page.evaluate(key => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === key) {
          Storage.prototype.setItem = original;
          throw new DOMException('Workshop acceptance write failure', 'QuotaExceededError');
        }
        return original.call(this, name, value);
      };
    }, SAVE_KEY);
    await page.locator('#craft-bow-button').click();
    await waitFor(page, () => window.__nekaFormal.snapshot().error === 'write_failed');
    assert.equal(await bytes(page), beforeCraft);
    assert.deepEqual((await snapshot(page)).profileMaterials, settled.profile.materials);
    assert.equal(await page.locator(bowInput).isDisabled(), true, 'a failed save does not adopt the starting bow unlock');
    assert.match(await page.locator('#craft-status').textContent(), /存档写入失败/);
    await page.screenshot({ path: path.join(evidence, 'camp-craft-write-failure.png'), fullPage: true });
    await page.locator('#retry-button').click();
    await readyInCamp(page);
    assert.equal(await bytes(page), beforeCraft);

    leg = 'successful craft and duplicate click';
    await page.locator('#craft-bow-button').click();
    await waitFor(page, key => JSON.parse(localStorage.getItem(key))?.profile.unlockedStartingWeapons.includes('bow'), SAVE_KEY);
    const crafted = await saved(page);
    assert.deepEqual(crafted.profile.materials, { ironScrap: 1, forestCrystal: 1, brokenTabletCore: 0 });
    assert.deepEqual((await snapshot(page)).profileMaterials, crafted.profile.materials);
    assert.equal(crafted.profile.unlockedStartingWeapons.filter(id => id === 'bow').length, 1);
    assert.equal(await page.locator(bowInput).isEnabled(), true);
    assert.equal(await page.locator('#craft-bow-button').isDisabled(), true);
    assert.match(await page.locator('#craft-status').innerText(), /已解锁林弦弓/);
    const craftedBytes = await bytes(page);
    // A native pointer click also verifies the disabled-button case without re-enabling it.
    await page.locator('#craft-bow-button').click({ force: true });
    assert.equal(await bytes(page), craftedBytes, 'repeated crafting does not charge again');
    assert.deepEqual((await snapshot(page)).profileMaterials, crafted.profile.materials);
    await page.screenshot({ path: path.join(evidence, 'camp-crafted-bow.png'), fullPage: true });
    await page.reload();
    await readyInCamp(page);
    assert.equal(await bytes(page), craftedBytes);
    await closeCampService(page);
    await openCampService(page, 'loren');
    assert.equal(await page.locator(bowInput).isEnabled(), true);

    leg = 'ordinary bow next expedition';
    await page.locator(bowInput).check();
    await closeCampService(page);
    await openCampService(page, 'loren');
    await page.locator('#launch-button').click();
    await waitFor(page, () => {
      const state = window.__nekaFormal.snapshot();
      return state.scene === 'Expedition' && state.roomNumber === 1 && state.phase === 'combat'
        && state.weaponId === 'bow' && state.simulationTicks > 0 && state.player.grounded;
    });
    const relaunched = await saved(page);
    assert.deepEqual(relaunched.expedition.weapon, { weaponId: 'bow', stage: 1 });
    assert.equal(relaunched.expedition.difficulty, 'normal');
    assert.deepEqual(relaunched.profile.materials, crafted.profile.materials);
    assert.deepEqual(relaunched.expedition.characterConfig.talents, ['keen-edge']);
    assert.equal(await page.locator('#talent-panel').isHidden(), true);
    assert.equal(await page.locator('[data-talent="guarded-start"]').isDisabled(), true);
    leg = 'talent keen-edge ranged base attack damage';
    const firstEnemy = (await snapshot(page)).enemies.find(enemy => enemy.alive && enemy.type === 'pursuer');
    assert.ok(firstEnemy, 'the natural room roster contains a pursuer');
    const { getPlayerAttackDamage } = await import('../src/domain/enemy-encounter.js');
    const baseDamage = getPlayerAttackDamage(firstEnemy.type, 'bow', 'light1');
    assert.equal(typeof baseDamage, 'number');
    const priorHitCount = (await snapshot(page)).combatEvents.filter(event => event.type === 'enemy_hit').length;
    await walkTo(page, 120);
    await waitFor(page, enemyId => {
      const enemy = window.__nekaFormal.snapshot().enemies.find(item => item.id === enemyId);
      return enemy && ['telegraph', 'recovery'].includes(enemy.phase);
    }, firstEnemy.id, 7000);
    const aimedEnemy = (await snapshot(page)).enemies.find(enemy => enemy.id === firstEnemy.id);
    await aimAtWorldPoint(page, aimedEnemy.x, aimedEnemy.y);
    await page.keyboard.press('j');
    await waitFor(page, enemyId => window.__nekaFormal.snapshot().combatEvents.some(event =>
      event.type === 'enemy_hit' && event.enemyId === enemyId && event.attackId.startsWith('player-action:')), firstEnemy.id, 6000);
    const keenHit = (await snapshot(page)).combatEvents.filter(event => event.type === 'enemy_hit'
      && event.enemyId === firstEnemy.id && event.attackId.startsWith('player-action:')).at(-1);
    const expectedDamage = baseDamage * 1.05;
    assert.ok(Math.abs(keenHit.damage - expectedDamage) < 1e-9, 'bow light hit ' + keenHit.damage + ' should equal ' + expectedDamage);
    const talentAcceptance = {
      earnedExperience: settled.profile.characters.wanderer.experience,
      earnedLevel: settled.profile.characters.wanderer.level,
      talentPointsBeforeLearning: earnedCharacter.availableTalentPoints,
      guardedStart: {
        savedTalents: guardedSave.profile.characters.wanderer.talents,
        expeditionTalents: guardedRun.expedition.characterConfig.talents,
        startingGuard: guardedRun.expedition.resources.guard,
        roomEntryGuard: guardedRun.expedition.roomEntryResources.guard,
        liveGuard: guardedLive.playerCombat.guard,
        configurationLocked: guardedConfigLocked,
        controlsDisabled: guardedControlDisabled,
      },
      reset: { savedTalents: resetSave.profile.characters.wanderer.talents,
        refundedPoints: resetSave.profile.characters.wanderer.availableTalentPoints },
      keenEdge: {
        savedTalents: keenSave.profile.characters.wanderer.talents,
        expeditionTalents: relaunched.expedition.characterConfig.talents,
        weapon: relaunched.expedition.weapon.weaponId, attackId: keenHit.attackId,
        enemyId: keenHit.enemyId, baseDamage, actualDamage: keenHit.damage, expectedDamage,
        priorHitCount,
      },
    };
    await page.screenshot({ path: path.join(talentEvidence, 'expedition-keen-edge-bow-hit.png'), fullPage: true });
    await writeFile(path.join(talentEvidence, 'acceptance.json'), JSON.stringify(talentAcceptance, null, 2) + '\n');
    await page.screenshot({ path: path.join(evidence, 'ordinary-bow-relaunch.png'), fullPage: true });
    assert.deepEqual(errors, []);
    return {
      browser: browser.version(), viewport: { width: 1280, height: 720 },
      validationMode: 'Fresh browser context and default save; tick-synchronized real input/UI for every game transition; one injected storage-write failure. Controlled simulation time does not establish wall-clock timing.',
      inputReceipts,
      seededSave: false, playerOrEnemyMutations: 0, inputOnlyGameplay: true,
      clues: { persisted: cluesSave.profile.knownClues, sourceContractsMatched: true, maskedAfterCluesAndRefresh: true },
      discovery: { offerPreviewDoesNotDiscover: true, selectedBowDiscovers: true, actualPickupDiscoversMaterials: true, coreStillUnknown: true },
      rooms, settlement: { materials: settled.profile.materials, settlementCount: settled.settlementIds.length },
      craft: { failedWriteNotAdopted: true, duplicateNotCharged: true, survivesRefresh: true, materials: crafted.profile.materials },
      talents: talentAcceptance,
      nextExpedition: { weapon: relaunched.expedition.weapon, difficulty: relaunched.expedition.difficulty }, errors,
    };
  } catch (error) {
    const failureEvidence = leg.startsWith('talent') ? talentEvidence : evidence;
    await page.screenshot({ path: path.join(failureEvidence, 'workshop-failure.png'), fullPage: true });
    await writeFile(path.join(failureEvidence, 'workshop-failure.json'), JSON.stringify({ leg, snapshot: await snapshot(page), errors }, null, 2) + '\n');
    throw new Error(leg + ': ' + error.message);
  } finally {
    try { await page.evaluate(() => window.__workshopObservation?.restore()); }
    finally { await context.close(); }
  }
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
  await mkdir(talentEvidence, { recursive: true });
  const report = await verifyWorkshop(browser, started.url);
  await writeFile(path.join(evidence, 'acceptance.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('Workshop/talent acceptance passed: fresh blade route, discovery, extraction, atomic craft, persisted talent configuration and bow damage.');
  console.log('Evidence: ' + path.relative(root, evidence) + ' and ' + path.relative(root, talentEvidence));
} finally {
  if (browser) await browser.close();
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise(resolve => server.once('exit', resolve));
  }
}
