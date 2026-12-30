import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { craftStartingBow, createInitialSave } from '../src/domain/progression.js';
import { advanceRoom, recordDropPickup, recordDropSpawn, recordRoomClear, resolveRoomReward, startExpedition, DROP_SLOTS } from '../src/domain/expedition.js';
import { SAVE_KEY } from '../src/domain/save-store.js';
import { createGuardianEncounter } from '../src/domain/guardian-encounter.js';
import { openCampService } from './helpers/camp-service.mjs';
import { resumeSavedRun } from './helpers/resume-saved-run.mjs';
import { moveMouseToWorldPoint } from './helpers/browser-coordinates.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidence = path.join(process.env.NEKA_EVIDENCE_ROOT ? path.resolve(process.env.NEKA_EVIDENCE_ROOT) : path.join(root, 'evidence/dev-loop-20261211'), 't03-guardian');
const snapshot = page => page.evaluate(() => window.__nekaFormal.snapshot());
const bytes = page => page.evaluate(key => localStorage.getItem(key), SAVE_KEY);

async function waitFor(page, predicate, argument, timeout = 12_000) {
  const controlled = await page.evaluate(({ source, argument }) => {
    if (window.__nekaApp?.currentScene !== 'Expedition') return false;
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    let observation = window.__guardianObservation;
    if (!observation) {
      const tick = scene.tick;
      observation = window.__guardianObservation = { held: true, target: null, inputs: [] };
      // Observe every real simulation tick, holding browser transport outside game time.
      // Actor, encounter, resource and save fields remain under the game rules.
      scene.tick = function (...args) {
        if (observation.held) return;
        const result = tick.apply(this, args);
        if (observation.target()) observation.held = true;
        return result;
      };
      observation.restore = () => { scene.tick = tick; delete window.__guardianObservation; };
    }
    observation.target = new Function('argument', 'return (' + source + ')(argument);').bind(null, argument);
    observation.held = Boolean(observation.target());
    return true;
  }, { source: predicate.toString(), argument });
  try {
    if (controlled) await page.waitForFunction(() => window.__guardianObservation.held, undefined, { timeout });
    else await page.waitForFunction(predicate, argument, { timeout });
  } catch (error) {
    throw new Error(error.message + ' | ' + JSON.stringify(await snapshot(page)));
  }
}

async function waitForExpedition(page, phase) {
  await waitFor(page, phase => {
    const state = window.__nekaFormal?.snapshot();
    const scene = window.__nekaApp?.game.scene.getScene('Expedition');
    return state?.scene === 'Expedition' && state.phase === phase && scene?.scene.isActive()
      && scene.flowPhase === phase && state.simulationTicks > 0 && state.player.grounded
      && !state.storageBlocked && !state.error;
  }, phase);
}

function checkpointSave(weaponId = 'blade') {
  const initial = createInitialSave();
  if (weaponId === 'bow') {
    initial.profile.discoveredWeapons.push('bow');
    initial.profile.unlockedStartingWeapons.push('bow');
  }
  let save = startExpedition(initial, { runId: 'guardian-' + weaponId, weaponId }).save;
  for (let room = 1; room <= 3; room += 1) {
    for (const [id, source] of Object.entries(DROP_SLOTS)) if (source.roomNumber === room) {
      save = recordDropSpawn(save, id).save;
      save = recordDropPickup(save, id).save;
    }
    save = recordRoomClear(save).save;
    save = resolveRoomReward(save, { kind: 'upgrade' }).save;
    save = advanceRoom(save).save;
  }
  return save;
}

async function startServer() {
  const probe = createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  const server = spawn(process.execPath, [path.join(root, 'server.mjs')], { cwd: root, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  server.stdout.on('data', chunk => { output += chunk; });
  server.stderr.on('data', chunk => { output += chunk; });
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (output.includes('http://127.0.0.1:' + port)) return { server, url: 'http://127.0.0.1:' + port };
    if (server.exitCode !== null) throw new Error(output);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  server.kill();
  throw new Error('Guardian test server did not start: ' + output);
}

async function fixture(browser, url, save = checkpointSave()) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await context.addInitScript(({ key, save }) => { if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(save)); }, { key: SAVE_KEY, save });
  const page = await context.newPage();
  const press = page.keyboard.press.bind(page.keyboard);
  page.keyboard.press = async (key, options) => {
    const before = await page.evaluate(() => window.__guardianObservation?.held
      && window.__nekaApp.currentScene === 'Expedition' ? window.__nekaFormal.snapshot().simulationTicks : null);
    await press(key, options);
    if (before === null) return;
    const receipt = await page.evaluate(({ key, tick }) => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      const edge = { q: 'parry', k: 'heavy', j: 'light', Space: 'jump', Shift: 'dodge', r: 'retry', e: 'interact' }[key];
      const receipt = { key, tick, deliveredTick: scene.metrics.simulationTicks, received: scene.pendingEdges.has(edge) };
      window.__guardianObservation.inputs.push(receipt);
      return receipt;
    }, { key, tick: before });
    assert.equal(receipt.deliveredTick, before, 'real keyboard input reaches the observed tick');
    assert.equal(receipt.received, true, 'real keyboard input reaches the game queue');
  };
  const close = context.close.bind(context);
  context.close = async () => {
    try { await page.evaluate(() => window.__guardianObservation?.restore()); }
    finally { await close(); }
  };
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.status() >= 400) errors.push('HTTP ' + response.status() + ' ' + response.url()); });
  await page.goto(url);
  if (save.expedition) await resumeSavedRun(page);
  else await waitFor(page, scene => window.__nekaFormal?.ready && window.__nekaFormal.snapshot().scene === scene, 'Camp').catch(error => {
    throw new Error(error.message + ' | browser errors: ' + JSON.stringify(errors));
  });
  return { context, page, errors };
}

async function verifyEntry(browser, url) {
  const { context, page, errors } = await fixture(browser, url);
  try {
    await enter(page);
    const state = await snapshot(page);
    assert.equal(state.guardian.health, 12);
    assert.equal(state.guardian.stage, 1);
    assert.equal(state.roomNumber, 4);
    assert.ok(state.player.x >= 880);
    await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded);
    const arena = await page.evaluate(() => {
      const { solid, oneWay, player } = window.__nekaApp.game.scene.getScene('Expedition');
      const solidTiles = [];
      const platforms = [];
      solid.forEachTile(tile => { if (tile.collides) solidTiles.push([tile.pixelX, tile.pixelY]); });
      oneWay.forEachTile(tile => { if (tile.collides) platforms.push([tile.pixelX, tile.pixelY]); });
      return { solidTiles, platforms, floor: player.body.bottom };
    });
    assert.deepEqual(arena.solidTiles, [480, 512, 544].flatMap(y =>
      Array.from({ length: 32 }, (_, column) => [column * 32, y])),
    'the only Guardian solids are the three continuous ground rows');
    assert.deepEqual(arena.platforms, [], 'no upper platforms obstruct the Guardian arena');
    assert.equal(arena.floor, 480, 'the player lands on the arena floor');
    await page.screenshot({ path: path.join(evidence, 'entry.png'), fullPage: true });
    await page.reload();
    await resumeSavedRun(page);
    await waitFor(page, () => window.__nekaFormal.snapshot().guardian?.health === 12);
    assert.equal((await snapshot(page)).revivesRemaining, 2);
    assert.deepEqual(errors, []);
    return { entry: true, guardian: state.guardian, arena: { floor: arena.floor, solidTiles: arena.solidTiles.length, platforms: arena.platforms } };
  } finally { await context.close(); }
}

async function walkTo(page, x, floor = null) {
  const direction = (await snapshot(page)).player.x < x ? 1 : -1;
  const key = direction > 0 ? 'd' : 'a';
  await page.keyboard.down(key);
  try {
    await waitFor(page, ({ x, direction, floor }) => {
      const { player } = window.__nekaApp.game.scene.getScene('Expedition');
      return (player.x - x) * direction >= 0 || (floor !== null && player.body.bottom !== floor);
    }, { x, direction, floor }, 7000);
    if (floor !== null) {
      const player = await page.evaluate(() => {
        const { player } = window.__nekaApp.game.scene.getScene('Expedition');
        return { x: player.x, bottom: player.body.bottom };
      });
      assert.equal(player.bottom, floor, 'the player stays on the floor throughout the walk');
      assert.ok((player.x - x) * direction >= 0, 'walking reaches the target on the arena floor');
    }
  }
  finally { await page.keyboard.up(key); }
  await waitFor(page, () => Math.abs(window.__nekaApp.game.scene.getScene('Expedition').player.body.velocity.x) < 0.01);
}

async function approachGuardian(page) {
  const direction = Math.sign((await snapshot(page)).guardian.x - (await snapshot(page)).player.x);
  const key = direction > 0 ? 'd' : 'a';
  await page.keyboard.down(key);
  try { await waitFor(page, direction => { const state = window.__nekaFormal.snapshot(); return state.player.facing === direction && Math.abs(state.guardian.x - state.player.x) <= 42; }, direction); }
  finally { await page.keyboard.up(key); }
}

async function counterMove(page, moveId) {
  await waitFor(page, moveId => { const state = window.__nekaFormal.snapshot(); return state.guardian.moveId === moveId && state.guardian.phase === 'telegraph' && state.combat.kind === 'idle'; }, moveId);
  const before = await snapshot(page);
  const attackId = before.guardian.attackId;
  await waitFor(page, ({ moveId, tick }) => { const g = window.__nekaFormal.snapshot().guardian; return g.moveId === moveId && g.phase === 'telegraph' && g.phaseTick >= tick; }, { moveId, tick: moveId === 'stoneSlash' ? 29 : 42 });
  const ready = await snapshot(page);
  assert.equal(ready.guardian.attackId, attackId, 'counter stays bound to the observed attack');
  assert.equal(ready.guardian.phaseTick, moveId === 'stoneSlash' ? 29 : 42);
  await page.keyboard.press('q');
  await waitFor(page, id => window.__nekaFormal.snapshot().combatEvents.some(event => event.type === 'guardian_counter' && event.attackId === id), attackId);
  return (await snapshot(page)).combatEvents.find(event => event.type === 'guardian_counter' && event.attackId === attackId);
}

async function strikeGuardian(page) {
  await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
  const health = (await snapshot(page)).guardian.health;
  await page.keyboard.press('k');
  try {
    await waitFor(page, health => window.__nekaFormal.snapshot().guardian.health < health || window.__nekaFormal.snapshot().storageBlocked, health);
  } catch (error) {
    const state = await snapshot(page);
    throw new Error(error.message + ' | ' + JSON.stringify({
      phase: state.phase, simulationTicks: state.simulationTicks, player: state.player, combat: state.combat,
      guardian: state.guardian, storageBlocked: state.storageBlocked,
    }));
  }
}

async function readActualContact(page, kind, attackId) {
  return page.evaluate(({ kind, attackId }) => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const eventType = kind === 'guardian_hit' ? 'guardian_hit' : 'player_hit';
    const event = scene.combatEvents.findLast(item => item.type === eventType && item.attackId === attackId);
    const effect = scene.contactEffects.findLast(item => item.kind === kind && item.tick === event?.tick);
    const sourceSide = kind === 'guardian_hit'
      ? Math.sign(scene.player.body.center.x - scene.guardian.x) || scene.guardian.direction || 1
      : -Math.sign(scene.guardian.direction) || scene.lastAction.direction;
    const expected = kind === 'guardian_hit'
      ? { x: scene.guardian.x + sourceSide * 20, y: scene.guardian.y - 12 }
      : { x: scene.player.body.center.x + sourceSide * 10, y: scene.player.body.center.y };
    return {
      event,
      effect,
      simulationTick: scene.metrics.simulationTicks,
      expected: { x: Math.round(expected.x), y: Math.round(expected.y), sourceSide },
      playerTinted: Boolean(scene.player.isTinted),
      playerAction: scene.lastAction.kind,
      feedbackVisible: scene.playerFeedback.visible,
      feedbackText: scene.playerFeedback.text,
    };
  }, { kind, attackId });
}

function assertActualContact(contact, kind, attackId) {
  assert.ok(contact.event, kind + ' must come from a real combat event');
  assert.ok(contact.effect, kind + ' must create a contact effect on the same simulation tick');
  assert.equal(contact.event.attackId, attackId);
  assert.equal(contact.effect.tick, contact.event.tick);
  assert.equal(contact.simulationTick, contact.event.tick);
  assert.equal(contact.effect.x, contact.expected.x);
  assert.equal(contact.effect.y, contact.expected.y);
  assert.equal(contact.effect.sourceSide, contact.expected.sourceSide);
}

async function feedbackPixelDifference(page, screenshotPath) {
  const nextPaint = () => page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const pixels = async () => {
    const image = await page.screenshot();
    return page.evaluate(async encoded => {
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob());
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(bitmap, 0, 0);
      return Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data);
    }, image.toString('base64'));
  };
  await nextPaint(page);
  await page.screenshot({ path: screenshotPath, fullPage: true });
  const visible = await pixels();
  await page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').playerFeedback.setVisible(false));
  try {
    await nextPaint(page);
    const hidden = await pixels();
    let changed = 0;
    for (let index = 0; index < visible.length; index += 4) {
      if (Math.abs(visible[index] - hidden[index]) + Math.abs(visible[index + 1] - hidden[index + 1])
        + Math.abs(visible[index + 2] - hidden[index + 2]) > 36) changed += 1;
    }
    return changed;
  } finally {
    await page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').playerFeedback.setVisible(true));
  }
}

async function setGuardianFixture(page, { health = 12, moveIndex = 0, guard = 2, protectedUntil = 0 } = {}) {
  const guardian = createGuardianEncounter('guardian', { x: 820, y: 422 });
  guardian.health = health; guardian.moveIndex = moveIndex; guardian.stage = health <= 6 ? 2 : 1;
  await page.evaluate(({ guardian, guard, protectedUntil }) => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.guardian = guardian; scene.guardianBody.body.reset(820, 422);
    scene.player.body.reset(862, 422); scene.actions.facing = -1;
    scene.playerCombat.guard = guard; scene.playerCombat.protectedUntil = protectedUntil;
    scene.playerCombat.dead = false; scene.playerCombat.resolvedAttackIds = []; scene.playerCombat.lastDamageTick = null;
  }, { guardian, guard, protectedUntil });
  await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded);
}

async function enter(page) {
  await page.locator('#challenge-boss-button').click();
  await waitForExpedition(page, 'boss');
}

async function verifyCounters(browser, url, weaponId) {
  const { context, page, errors } = await fixture(browser, url, checkpointSave(weaponId));
  try {
    await enter(page);
    await approachGuardian(page);
    await counterMove(page, 'stoneSlash');
    assert.equal((await snapshot(page)).guardian.countersTowardCore, 1);
    const reflectedCounter = await counterMove(page, 'sigilArrow');
    const reflectContact = await page.evaluate(tick => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      const effect = scene.contactEffects.findLast(candidate => candidate.kind === 'reflect' && candidate.tick === tick);
      return effect ? { ...effect } : null;
    }, reflectedCounter.tick);
    assert.ok(reflectContact, 'a real reflected sigil arrow must create a reflect contact effect');
    assert.equal(reflectContact.tick, reflectedCounter.tick);
    assert.ok(Number.isFinite(reflectContact.x) && Number.isFinite(reflectContact.y));
    assert.notEqual(reflectContact.sourceSide, 0);
    await waitFor(page, () => window.__nekaFormal.snapshot().guardian.health === 11);
    const reflected = (await snapshot(page)).combatEvents.find(event => event.type === 'guardian_hit' && event.attackId.endsWith(':reflected'));
    assert.ok(reflected, 'reflection must travel back and hit the guardian');
    const reflectedContact = await readActualContact(page, 'guardian_hit', reflected.attackId);
    assertActualContact(reflectedContact, 'guardian_hit', reflected.attackId);
    await page.screenshot({ path: path.join(evidence, weaponId + '-real-reflection-contact.png'), fullPage: true });
    await page.screenshot({ path: path.join(evidence, weaponId + '-reflection.png'), fullPage: true });
    const third = await counterMove(page, 'stoneSlash');
    assert.equal(third.coreOpened, true);
    const open = await snapshot(page);
    assert.equal(open.guardian.stage, 2);
    assert.ok(open.guardian.tick < open.guardian.coreOpenUntil);
    await strikeGuardian(page);
    const hit = (await snapshot(page)).combatEvents.find(event => event.type === 'guardian_hit' && !event.attackId.endsWith(':reflected'));
    assert.equal(hit.damage, 3); assert.equal(hit.bonusDamage, 1);
    const coreContact = await readActualContact(page, 'guardian_hit', hit.attackId);
    assertActualContact(coreContact, 'guardian_hit', hit.attackId);
    await page.screenshot({ path: path.join(evidence, weaponId + '-real-core-hit-contact.png'), fullPage: true });
    await page.screenshot({ path: path.join(evidence, weaponId + '-core-hit.png'), fullPage: true });
    assert.equal((await snapshot(page)).playerCombat.guard, 2);
    assert.deepEqual(errors, []);
    return { weapon: weaponId, parry: true, realReflectionHit: true, threeCountersExpose: true, heavyCoreDamage: 3,
      realGuardianContacts: { reflection: { counter: reflectedCounter, contact: reflectContact, hit: reflectedContact }, coreHit: coreContact },
      timing: await page.evaluate(() => window.__guardianObservation.inputs), errors };
  } finally { await context.close(); }
}

async function verifyActualPlayerHit(browser, url) {
  const { context, page, errors } = await fixture(browser, url, checkpointSave());
  try {
    await enter(page);
    const start = await snapshot(page);
    assert.equal(start.playerCombat.guard, 2, 'the checkpoint enters the boss encounter with two guard');
    await page.keyboard.down('a');
    try {
      await waitFor(page, x => window.__nekaFormal.snapshot().player.x <= x - 12, start.player.x);
    } finally { await page.keyboard.up('a'); }
    await waitFor(page, () => {
      const state = window.__nekaFormal.snapshot();
      return state.guardian.moveId === 'stoneSlash' && state.guardian.phase === 'telegraph'
        && state.combat.kind === 'idle';
    });
    const telegraph = await snapshot(page);
    const attackId = telegraph.guardian.attackId;
    assert.ok(telegraph.combatEvents.some(event =>
      event.type === 'guardian_telegraph' && event.attackId === attackId && event.moveId === 'stoneSlash'));
    await page.screenshot({ path: path.join(evidence, 'player-real-boss-hit-telegraph.png'), fullPage: true });
    await waitFor(page, id => window.__nekaFormal.snapshot().combatEvents.some(event =>
      event.type === 'player_hit' && event.enemyId === 'guardian' && event.attackId === id), attackId);
    const state = await snapshot(page);
    const contact = await readActualContact(page, 'player_hit', attackId);
    assertActualContact(contact, 'player_hit', attackId);
    assert.equal(state.playerCombat.guard, 1, 'the unavoided natural slash spends one guard');
    assert.equal(contact.event.damage, 1);
    assert.equal(contact.playerTinted, true, 'the player flashes on the real hit tick');
    assert.equal(contact.playerAction, 'hurt', 'the hurt pose is active on the real hit tick');
    assert.equal(contact.feedbackVisible, true);
    assert.match(contact.feedbackText, /护势/);
    const feedbackPixels = await feedbackPixelDifference(page,
      path.join(evidence, 'player-real-boss-hit-contact.png'));
    const feedbackBounds = await page.evaluate(() => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      const bounds = scene.playerFeedback.getBounds();
      return { x: scene.playerFeedback.x, y: scene.playerFeedback.y, width: bounds.width, height: bounds.height,
        depth: scene.playerFeedback.depth, visible: scene.playerFeedback.visible, cameraZoom: scene.cameras.main.zoom };
    });
    assert.ok(feedbackPixels > 4, 'the real hit message changes visible screen pixels: '
      + JSON.stringify({ feedbackPixels, feedbackBounds }));
    assert.deepEqual(errors, []);
    return {
      checkpointSeeded: true,
      actorStateOverrides: 0,
      input: 'A movement followed by an unavoided natural stoneSlash',
      attackId,
      guardBefore: start.playerCombat.guard,
      guardAfter: state.playerCombat.guard,
      contact,
      feedbackPixels,
      errors,
    };
  } finally { await context.close(); }
}

async function verifyThunder(browser, url) {
  const { context, page, errors } = await fixture(browser, url);
  try {
    await enter(page);
    await setGuardianFixture(page, { health: 6, moveIndex: 2 });
    await waitFor(page, () => window.__nekaFormal.snapshot().guardian.moveId === 'fallingThunder' && window.__nekaFormal.snapshot().guardian.phase === 'telegraph');
    const lockedX = (await snapshot(page)).guardian.lockedTarget.x;
    await page.screenshot({ path: path.join(evidence, 'thunder-warning.png'), fullPage: true });
    await walkTo(page, 940);
    assert.equal((await snapshot(page)).guardian.lockedTarget.x, lockedX);
    await waitFor(page, () => window.__nekaFormal.snapshot().guardian.moveId === 'fallingThunder' && window.__nekaFormal.snapshot().guardian.phase === 'recovery');
    assert.equal((await snapshot(page)).playerCombat.guard, 2);
    await page.screenshot({ path: path.join(evidence, 'thunder-walk-escape.png'), fullPage: true });
    await setGuardianFixture(page, { health: 6, moveIndex: 2 });
    await waitFor(page, () => { const g = window.__nekaFormal.snapshot().guardian; return g.moveId === 'fallingThunder' && g.phase === 'telegraph' && g.phaseTick >= 54; });
    await page.keyboard.down('d'); await page.keyboard.press('Shift'); await page.keyboard.up('d');
    await waitFor(page, () => window.__nekaFormal.snapshot().guardian.phase === 'recovery');
    assert.equal((await snapshot(page)).playerCombat.guard, 2);
    const hitThunderAtGuard = async guard => {
      await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
      await setGuardianFixture(page, { health: 6, moveIndex: 2, guard, protectedUntil: 999999 });
      await waitFor(page, () => { const g = window.__nekaFormal.snapshot().guardian; return g.phase === 'telegraph' && g.phaseTick >= 56; });
      await page.keyboard.press('q');
      await waitFor(page, guard => {
        const state = window.__nekaFormal.snapshot();
        return state.playerCombat.guard === guard - 1 || state.playerCombat.dead;
      }, guard);
      const state = await snapshot(page);
      assert.equal(state.playerCombat.guard, guard - 1, 'thunder spends one guard through ordinary protection');
      assert.equal(state.playerCombat.dead, guard === 1, 'only zero remaining guard causes a down');
      return state;
    };
    const fullGuardHit = await hitThunderAtGuard(3);
    assert.equal(fullGuardHit.playerCombat.guard, 2);
    await page.screenshot({ path: path.join(evidence, 'thunder-through-protection-guard-3.png'), fullPage: true });
    const defaultGuardHit = await hitThunderAtGuard(2);
    assert.equal(defaultGuardHit.playerCombat.guard, 1, 'the default two guard survives one thunder hit');
    const firstDown = await hitThunderAtGuard(1);
    assert.equal(firstDown.playerCombat.dead, true);
    await page.screenshot({ path: path.join(evidence, 'thunder-low-guard-down.png'), fullPage: true });
    for (let death = 1; death <= 3; death += 1) {
      if (death > 1) {
        const downed = await hitThunderAtGuard(1);
        assert.equal(downed.playerCombat.dead, true);
      }
      if (death < 3) {
        await waitFor(page, () => {
          const scene = window.__nekaApp.game.scene.getScene('Expedition');
          return scene.metrics.simulationTicks >= scene.retryReadyTick;
        });
        await page.keyboard.press('r');
        await waitFor(page, death => window.__nekaFormal.snapshot().reviveCount === death && !window.__nekaFormal.snapshot().playerCombat.dead, death);
        const revived = await snapshot(page);
        assert.equal(revived.guardian.health, 12); assert.equal(revived.guardian.stage, 1);
        assert.equal(revived.guardian.countersTowardCore, 0); assert.equal(revived.guardianProjectiles.length, 0);
        assert.equal(revived.revivesRemaining, 2 - death);
      } else {
        await waitFor(page, () => window.__nekaFormal.snapshot().scene === 'Camp');
      }
    }
    const failed = JSON.parse(await bytes(page));
    assert.deepEqual(failed.profile.materials, { ironScrap: 0, forestCrystal: 0, brokenTabletCore: 0 });
    assert.deepEqual(failed.profile.completedMainQuests, []);
    assert.ok(!failed.profile.knownRecipes.includes('echo-buckle'));
    assert.equal(failed.profile.characters.wanderer.experience, 330);
    await openCampService(page, 'loren');
    await page.locator('#launch-button').click();
    await waitForExpedition(page, 'combat');
    assert.equal((await snapshot(page)).guardian, null);
    assert.deepEqual(errors, []);
    return { lockedLine: true, walkEscape: true, dodgeEscape: true, cannotParry: true, guardThresholds: [1, 2, 3], protectionPiercingHitSurvivedAtGuard: [2, 3], twoRevives: true, failureNoBossRewards: true, relaunch: true, errors };
  } finally { await context.close(); }
}

async function verifyHeadHits(browser, url) {
  const fixtureState = await fixture(browser, url, checkpointSave('bow'));
  const { context, page, errors } = fixtureState;
  try {
    await enter(page);
    await waitFor(page, () => window.__nekaApp.game.scene.getScene('Expedition').guardianBody.body.blocked.down);
    const { y: groundedY } = (await snapshot(page)).guardian;
    for (const [headOffset, expectedHealth] of [[-32, 11], [-41, 12]]) {
      await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
      const guardian = createGuardianEncounter('guardian', { x: 820, y: groundedY });
      await page.evaluate(({ guardian, headOffset }) => {
        const scene = window.__nekaApp.game.scene.getScene('Expedition');
        scene.guardian = guardian; scene.guardianBody.body.reset(guardian.x, guardian.y);
        scene.player.body.reset(900, guardian.y + headOffset + 9.2); scene.player.body.setAllowGravity(false);
        scene.actions.facing = -1; scene.pointerAim = null;
      }, { guardian, headOffset });
      await page.keyboard.press('j');
      await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind !== 'idle');
      await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle' && window.__nekaFormal.snapshot().projectiles.length === 0);
      assert.equal((await snapshot(page)).guardian.health, expectedHealth,
        expectedHealth === 11 ? 'horizontal head shot must hit' : 'one pixel above the head must miss');
    }
    assert.deepEqual(errors, []);
    return { headShot: true, aboveHeadMiss: true, errors };
  } finally { await context.close(); }
}

async function blockWrites(page) {
  await page.evaluate(saveKey => {
    window.__rejectWrites = true;
    if (window.__originalSetItem) return;
    window.__originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (window.__rejectWrites && key === saveKey) throw new DOMException('Simulated quota failure', 'QuotaExceededError');
      return window.__originalSetItem.call(this, key, value);
    };
  }, SAVE_KEY);
}

async function retryStorage(page, phase) {
  await page.evaluate(() => { window.__rejectWrites = false; });
  await page.locator('#retry-button').click();
  await resumeSavedRun(page);
  await waitForExpedition(page, phase);
}

async function verifyVictoryTransactions(browser, url) {
  const { context, page, errors } = await fixture(browser, url);
  try {
    await enter(page);
    await setGuardianFixture(page, { health: 2 });
    const beforeDefeat = await bytes(page);
    await blockWrites(page);
    await strikeGuardian(page);
    const blocked = await snapshot(page);
    assert.equal(blocked.storageBlocked, true); assert.equal(blocked.phase, 'boss');
    assert.equal(blocked.guardian.health, 2); assert.equal(blocked.guardian.alive, true);
    assert.equal(blocked.experienceEvents.length, 3); assert.equal(blocked.activeDropSlots.length, 0);
    assert.equal(await bytes(page), beforeDefeat);
    await waitFor(page, tick => window.__nekaFormal.snapshot().simulationTicks >= tick + 6, blocked.simulationTicks);
    assert.deepEqual((await snapshot(page)).guardian, blocked.guardian);
    await page.screenshot({ path: path.join(evidence, 'defeat-write-failure.png'), fullPage: true });
    await retryStorage(page, 'boss');
    await setGuardianFixture(page, { health: 2 });
    await strikeGuardian(page);
    await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'boss-loot');
    const loot = await snapshot(page);
    assert.equal(loot.activeDropSlots.length, 1); assert.equal(loot.experienceEvents.length, 5);
    assert.deepEqual(loot.pendingMaterials, { ironScrap: 9, forestCrystal: 3, brokenTabletCore: 0 });
    assert.equal((await page.evaluate(() => window.__nekaApp.finishVictory())).reason, 'exit_out_of_reach');
    await walkTo(page, 982);
    await page.keyboard.press('e');
    assert.equal((await snapshot(page)).phase, 'boss-loot');
    assert.equal((await snapshot(page)).storageBlocked, false);
    assert.equal(await page.locator('#victory-button').isDisabled(), true);
    await page.reload();
    await resumeSavedRun(page);
    await waitFor(page, () => window.__nekaFormal?.ready && window.__nekaFormal.snapshot().phase === 'boss-loot');
    assert.equal((await snapshot(page)).guardian, null);
    assert.equal((await snapshot(page)).activeDropSlots.length, 1);
    const beforePickup = await bytes(page);
    await blockWrites(page);
    await page.keyboard.down('a');
    try { await waitFor(page, () => window.__nekaFormal.snapshot().storageBlocked); }
    finally { await page.keyboard.up('a'); }
    assert.equal(await bytes(page), beforePickup);
    assert.equal((await snapshot(page)).activeDropSlots.length, 1);
    assert.ok(!(await snapshot(page)).claimedDropSlots.includes('boss/guardian/core'));
    await retryStorage(page, 'boss-loot');
    await walkTo(page, 790);
    await waitFor(page, () => window.__nekaFormal.snapshot().claimedDropSlots.includes('boss/guardian/core'));
    await page.screenshot({ path: path.join(evidence, 'core-picked.png'), fullPage: true });
    await page.reload();
    await resumeSavedRun(page);
    await waitFor(page, () => window.__nekaFormal?.ready && window.__nekaFormal.snapshot().phase === 'boss-loot');
    assert.equal((await snapshot(page)).activeDropSlots.length, 0);
    assert.deepEqual((await snapshot(page)).pendingMaterials, { ironScrap: 12, forestCrystal: 3, brokenTabletCore: 1 });
    await walkTo(page, 982);
    const beforeVictory = await bytes(page);
    await blockWrites(page); await page.keyboard.press('e');
    await waitFor(page, () => window.__nekaFormal.snapshot().storageBlocked);
    assert.equal(await bytes(page), beforeVictory);
    assert.equal((await snapshot(page)).phase, 'boss-loot');
    assert.deepEqual((await snapshot(page)).profileMaterials, { ironScrap: 0, forestCrystal: 0, brokenTabletCore: 0 });
    await retryStorage(page, 'boss-loot'); await walkTo(page, 982); await page.keyboard.press('e');
    await waitFor(page, () => window.__nekaFormal.snapshot().scene === 'Camp');
    const settled = JSON.parse(await bytes(page));
    assert.deepEqual(settled.profile.materials, { ironScrap: 12, forestCrystal: 3, brokenTabletCore: 1 });
    assert.ok(settled.profile.knownRecipes.includes('echo-buckle'));
    assert.ok(settled.profile.completedMainQuests.includes('outer-edge-survey'));
    assert.equal(settled.settlementIds.length, 1);
    const settledBytes = await bytes(page);
    await page.screenshot({ path: path.join(evidence, 'victory-camp.png'), fullPage: true });
    await page.reload();
    await waitFor(page, () => window.__nekaFormal?.ready && window.__nekaFormal.snapshot().scene === 'Camp');
    assert.equal(await bytes(page), settledBytes);
    assert.deepEqual(errors, []);
    return { defeatAtomicFailure: true, defeatFreeze: true, lootReload: true, noCoreNoVictory: true, pickupAtomicFailure: true, pickupReload: true, victoryAtomicFailure: true, uniqueVictory: true, materials: settled.profile.materials, errors };
  } finally { await context.close(); }
}

async function jumpTo(page, x) {
  await waitFor(page, () => { const state = window.__nekaFormal.snapshot(); return state.player.grounded && state.combat.kind === 'idle'; });
  const direction = (await snapshot(page)).player.x < x ? 1 : -1;
  const key = direction > 0 ? 'd' : 'a';
  await page.keyboard.down(key); await page.keyboard.press('Space');
  try { await waitFor(page, ({ x, direction }) => (window.__nekaFormal.snapshot().player.x - x) * direction >= 0, { x, direction }, 7000); }
  finally { await page.keyboard.up(key); }
  await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded && Math.abs(window.__nekaApp.game.scene.getScene('Expedition').player.body.velocity.x) < 0.01);
}

async function parryOrdinary(page, enemyId) {
  const state = await snapshot(page);
  const enemy = state.enemies.find(enemy => enemy.id === enemyId);
  const direction = Math.sign(enemy.x - state.player.x);
  const key = direction > 0 ? 'd' : 'a';
  await page.keyboard.down(key);
  try { await waitFor(page, ({ id, direction }) => { const s = window.__nekaFormal.snapshot(); const e = s.enemies.find(e => e.id === id); return s.player.facing === direction && (e.x - s.player.x) * direction <= 42; }, { id: enemyId, direction }); }
  finally { await page.keyboard.up(key); }
  const tick = enemy.type === 'thornlancer' ? 29 : enemy.type === 'shieldbearer' ? 23 : 17;
  await waitFor(page, ({ id, tick }) => { const e = window.__nekaFormal.snapshot().enemies.find(e => e.id === id); return e.phase === 'telegraph' && e.phaseTick >= tick; }, { id: enemyId, tick });
  await page.keyboard.press('q');
  await waitFor(page, id => window.__nekaFormal.snapshot().combatEvents.some(event => event.type === 'parry' && event.enemyId === id), enemyId);
  await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
  if (state.weaponId === 'bow') {
    const target = (await snapshot(page)).enemies.find(candidate => candidate.id === enemyId);
    await moveMouseToWorldPoint(page, 'Expedition', { x: target.x, y: target.y });
  }
  if (enemy.type === 'shieldbearer' && state.weaponId === 'bow') {
    await page.keyboard.press('k');
    await waitFor(page, id => window.__nekaFormal.snapshot().enemies.find(candidate => candidate.id === id).shieldBrokenUntil > 0, enemyId);
    await waitFor(page, () => {
      const combat = window.__nekaFormal.snapshot().combat;
      return combat.kind === 'heavy' && combat.frame >= 50;
    });
    await page.keyboard.press('Shift');
    await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
    const target = (await snapshot(page)).enemies.find(candidate => candidate.id === enemyId);
    await moveMouseToWorldPoint(page, 'Expedition', { x: target.x, y: target.y });
    await page.keyboard.press('j');
    await waitFor(page, id => window.__nekaFormal.snapshot().enemies.find(candidate => candidate.id === id).health < 2, enemyId);
    await waitFor(page, () => {
      const combat = window.__nekaFormal.snapshot().combat;
      return combat.kind === 'light1' && combat.frame >= 22;
    });
    await page.keyboard.press('j');
    await waitFor(page, id => !window.__nekaFormal.snapshot().enemies.find(candidate => candidate.id === id).alive, enemyId);
    return;
  }
  await page.keyboard.press('k');
  if (enemy.type === 'shieldbearer') {
    await waitFor(page, id => window.__nekaFormal.snapshot().enemies.find(e => e.id === id).shieldBrokenUntil > 0, enemyId);
    await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
    await page.keyboard.press('k');
  }
  await waitFor(page, id => !window.__nekaFormal.snapshot().enemies.find(e => e.id === id).alive, enemyId);
}

async function defeatGuardianByInput(page) {
  await approachGuardian(page);
  const moves = [];
  const seen = new Set();
  for (let cycle = 0; cycle < 20 && (await snapshot(page)).guardian.alive; cycle += 1) {
    await waitFor(page, ids => { const s = window.__nekaFormal.snapshot(); return !s.guardian.alive || (s.guardian.phase === 'telegraph' && s.combat.kind === 'idle' && !ids.includes(s.guardian.attackId)); }, [...seen]);
    const state = await snapshot(page);
    if (!state.guardian.alive) break;
    const { moveId, attackId, health } = state.guardian;
    seen.add(attackId); moves.push({ moveId, health, stage: state.guardian.stage });
    if (moveId === 'fallingThunder') {
      const target = state.player.x < 850 ? 960 : 746;
      await walkTo(page, target);
      await waitFor(page, id => { const g = window.__nekaFormal.snapshot().guardian; return g.attackId === id && g.phase === 'recovery'; }, attackId);
      await approachGuardian(page);
    } else {
      await counterMove(page, moveId);
      if (moveId === 'stoneSlash') {
        await strikeGuardian(page);
        if (state.weaponId === 'bow') {
          await waitFor(page, () => {
            const combat = window.__nekaFormal.snapshot().combat;
            return combat.kind === 'heavy' && combat.frame >= 50;
          });
          await page.keyboard.press('Shift');
          await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
          await approachGuardian(page);
        }
      }
      else await waitFor(page, health => window.__nekaFormal.snapshot().guardian.health < health, health);
    }
    assert.equal((await snapshot(page)).playerCombat.dead, false);
  }
  await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'boss-loot');
  return moves;
}

async function verifyFullRoute(browser, url, weaponId) {
  let initial = createInitialSave();
  if (weaponId === 'bow') {
    initial.profile.discoveredWeapons.push('bow');
    initial.profile.discoveredMaterials.push('ironScrap', 'forestCrystal');
    initial.profile.materials = { ironScrap: 8, forestCrystal: 2, brokenTabletCore: 0 };
    initial = craftStartingBow(initial).save;
  }
  const { context, page, errors } = await fixture(browser, url, initial);
  let leg = 'menu';
  try {
    await openCampService(page, 'loren');
    await page.locator('input[name=weapon][value=' + weaponId + ']').check();
    await page.locator('#launch-button').click();
    const rooms = [];
    for (let room = 1; room <= 3; room += 1) {
      await waitFor(page, room => { const s = window.__nekaFormal.snapshot(); return s.roomNumber === room && s.enemies.length === 3 && s.enemies.every(e => e.alive); }, room);
      leg = 'R' + room + ' left enemy';
      const left = (await snapshot(page)).enemies[0];
      await parryOrdinary(page, left.id); await walkTo(page, 225);
      await waitFor(page, slot => window.__nekaFormal.snapshot().claimedDropSlots.includes(slot), left.dropSlotId);
      leg = 'R' + room + ' bridge and central enemy';
      leg = 'R' + room + ' bridge jump to 370';
      await jumpTo(page, 370);
      leg = 'R' + room + ' bridge walk to 479';
      await walkTo(page, 479);
      await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded && window.__nekaFormal.snapshot().player.y > 430);
      const central = (await snapshot(page)).enemies[1];
      leg = 'R' + room + ' central enemy parry';
      if (central.alive) await parryOrdinary(page, central.id);
      await walkTo(page, central.x - 10);
      leg = 'R' + room + ' central drop pickup';
      await waitFor(page, slot => window.__nekaFormal.snapshot().claimedDropSlots.includes(slot), central.dropSlotId);
      if (weaponId === 'bow' && room < 3) {
        const crossbow = (await snapshot(page)).enemies.find(enemy => enemy.id === 'crossbow-a');
        if (crossbow?.alive) {
          leg = 'R' + room + ' bow crossbow heavy';
          await walkTo(page, 440);
          await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
          const target = (await snapshot(page)).enemies.find(enemy => enemy.id === 'crossbow-a');
          await moveMouseToWorldPoint(page, 'Expedition', { x: target.x, y: target.y });
          await page.keyboard.press('k');
          await waitFor(page, id => !window.__nekaFormal.snapshot().enemies.find(enemy => enemy.id === id).alive, 'crossbow-a');
        }
      }
      leg = 'R' + room + ' ruin and crossbow';
      let shortPlatform = null;
      if (room === 3) {
        leg = 'R' + room + ' ruin walk to 550';
        await walkTo(page, 550);
        leg = 'R' + room + ' ruin jump to 760';
        await jumpTo(page, 760);
      } else {
        leg = 'R' + room + ' ruin jump to 417';
        await jumpTo(page, 417);
        leg = 'R' + room + ' ruin jump to 585';
        await jumpTo(page, 585);
        leg = 'R' + room + ' ruin jump to 776';
        await jumpTo(page, 776);
      }
      await waitFor(page, roomNumber => {
        const player = window.__nekaFormal.snapshot().player;
        const expectedY = roomNumber === 1 ? 422 : 390;
        return player.grounded && Math.abs(player.y - expectedY) < 1;
      }, room);
      if (room === 3) {
        const ranged = (await snapshot(page)).enemies[2];
        const player = (await snapshot(page)).player;
        assert.equal(player.y, 390, 'the player lands on the R3 short platform');
        assert.equal(ranged.y, 390, 'the R3 crossbowman occupies the same platform height');
        assert.ok(Math.abs(ranged.x - player.x) <= 110,
          'the platform landing puts the player inside heavy attack range: ' + JSON.stringify({ player, ranged }));
        await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle');
        assert.equal((await snapshot(page)).playerCombat.dead, false,
          'the player remains able to attack after reaching the short platform');
        shortPlatform = {
          playerX: player.x, playerY: player.y, crossbowX: ranged.x, crossbowY: ranged.y,
          horizontalDistance: Math.abs(ranged.x - player.x),
        };
        await page.screenshot({ path: path.join(evidence, weaponId + '-r3-short-platform.png'), fullPage: true });
      }
      if (room === 3 && weaponId === 'bow') {
        const target = (await snapshot(page)).enemies.find(enemy => enemy.id === 'crossbow-a');
        await moveMouseToWorldPoint(page, 'Expedition', { x: target.x, y: target.y });
      }
      await page.keyboard.press('k');
      await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'reward');
      if (room === 3) await walkTo(page, (await snapshot(page)).enemies[2].x);
      await waitFor(page, () => window.__nekaFormal.snapshot().activeDropSlots.length === 0);
      const roomResult = await snapshot(page);
      if (room === 3) {
        assert.equal(roomResult.resources.guard, 1, 'the R3 elevated crossbow lands one real shot before its defeat');
        assert.ok(roomResult.combatEvents.some(event => event.type === 'player_hit' && event.enemyId === 'crossbow-a'),
          'R3 guard loss comes from a real crossbow projectile');
        assert.equal(roomResult.experienceEvents.at(-1)?.amount, 100,
          'the real R3 hit removes its no-hit experience bonus');
        const platformHit = roomResult.combatEvents.findLast(event =>
          event.type === 'enemy_hit' && event.enemyId === 'crossbow-a');
        assert.ok(platformHit?.attackId.startsWith('player-action:'),
          'the short-platform crossbow is defeated by real player input');
        assert.equal(platformHit.damage, 2, 'the horizontal heavy hits the crossbow from actor y=390');
        shortPlatform.attackId = platformHit.attackId;
        shortPlatform.hitDamage = platformHit.damage;
      }
      rooms.push({ room, guard: roomResult.resources.guard, revivesRemaining: roomResult.revivesRemaining,
        experience: roomResult.experienceEvents.at(-1)?.amount, shortPlatform });
      await page.locator('#reward-upgrade').click();
      leg = 'R' + room + ' exit';
      await jumpTo(page, 905); await walkTo(page, 982); await page.keyboard.press('e');
    }
    leg = 'checkpoint';
    await waitFor(page, () => window.__nekaFormal.snapshot().phase === 'checkpoint');
    await page.screenshot({ path: path.join(evidence, weaponId + '-route-checkpoint.png'), fullPage: true });
    await enter(page);
    leg = 'guardian';
    const moves = await defeatGuardianByInput(page);
    await page.screenshot({ path: path.join(evidence, weaponId + '-route-defeated.png'), fullPage: true });
    assert.equal((await snapshot(page)).playerCombat.guard, rooms.at(-1).guard,
      'the Guardian inherits the guard saved after R3');
    assert.equal((await snapshot(page)).revivesRemaining, 2);
    assert.deepEqual((await snapshot(page)).guardianProjectiles, []);
    assert.deepEqual((await snapshot(page)).projectiles, []);
    leg = 'core and victory';
    await walkTo(page, 790);
    await waitFor(page, () => window.__nekaFormal.snapshot().claimedDropSlots.includes('boss/guardian/core'));
    const arenaWalk = weaponId === 'blade' ? { floor: 480, leftTarget: 64, rightTarget: 982 } : null;
    if (arenaWalk) {
      await walkTo(page, arenaWalk.leftTarget, arenaWalk.floor);
      await page.screenshot({ path: path.join(evidence, 'arena-left-ground.png'), fullPage: true });
    }
    await walkTo(page, 982, arenaWalk?.floor); await page.keyboard.press('e');
    await waitFor(page, () => window.__nekaFormal.snapshot().scene === 'Camp');
    const save = JSON.parse(await bytes(page));
    assert.deepEqual(save.profile.materials, { ironScrap: 12, forestCrystal: 3, brokenTabletCore: 1 });
    const expectedExperience = rooms.reduce((total, room) => total + room.experience, 265);
    assert.equal(save.profile.characters.wanderer.experience, expectedExperience);
    assert.deepEqual(errors, []);
    await page.screenshot({ path: path.join(evidence, weaponId + '-route-victory.png'), fullPage: true });
    return { weapon: weaponId, startsAtMenu: true, inputOnly: true, playerOrEnemyMutations: 0,
      clockControl: 'simulation ticks held between matching observations and real keyboard input; not wall-clock timing',
      timing: await page.evaluate(() => window.__guardianObservation.inputs),
      bowStart: weaponId === 'bow' ? 'previously discovered and crafted ordinary bow' : null, rooms,
      guardianMoves: moves, arenaWalk, experience: expectedExperience, materials: save.profile.materials, errors };
  } catch (error) {
    await page.screenshot({ path: path.join(evidence, weaponId + '-route-failure.png'), fullPage: true });
    await writeFile(path.join(evidence, weaponId + '-route-failure.json'), JSON.stringify(await snapshot(page), null, 2));
    throw new Error(weaponId + ' ' + leg + ': ' + error.message);
  } finally { await context.close(); }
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
  const entry = await verifyEntry(browser, started.url);
  const counters = [];
  for (const weapon of ['blade', 'bow']) counters.push(await verifyCounters(browser, started.url, weapon));
  const playerHit = await verifyActualPlayerHit(browser, started.url);
  const thunder = await verifyThunder(browser, started.url);
  const headHits = await verifyHeadHits(browser, started.url);
  const transactions = await verifyVictoryTransactions(browser, started.url);
  await writeFile(path.join(evidence, 'acceptance.json'), JSON.stringify({ browser: browser.version(), phaser: '4.2.1', viewport: { width: 1280, height: 720 }, validationMode: 'component fixtures set initial positions, health and moves; real input produces damage, pickup and settlements; simulation ticks are held between observations; live contact effects are checked on real keyboard routes; full input routes are recorded separately', entry, counters, playerHit, thunder, headHits, transactions }, null, 2) + '\n');
  console.log('Guardian entry, real blade/bow reflection and core-hit contacts, natural player-hit feedback, thunder responses, revives and final failure passed.');
  }
  const routes = [];
  for (const weapon of ['blade', 'bow']) routes.push(await verifyFullRoute(browser, started.url, weapon));
  await writeFile(path.join(evidence, 'playable-routes.json'), JSON.stringify({ browser: browser.version(), viewport: { width: 1280, height: 720 }, routes }, null, 2) + '\n');
  console.log('Actual input blade and bow routes passed: menu, three rooms, upgrades, guardian, core pickup and victory; tick-synchronized real input and no actor/resource fixtures.');
} finally {
  if (browser) await browser.close();
  if (server && server.exitCode === null) { server.kill(); await new Promise(resolve => server.once('exit', resolve)); }
}
