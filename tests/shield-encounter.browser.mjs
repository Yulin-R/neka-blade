import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createInitialSave } from '../src/domain/progression.js';
import { advanceRoom, recordRoomClear, resolveRoomReward, startExpedition } from '../src/domain/expedition.js';
import { readSave, SAVE_KEY } from '../src/domain/save-store.js';
import { moveMouseToWorldPoint } from './helpers/browser-coordinates.mjs';
import { resumeSavedRun } from './helpers/resume-saved-run.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidence = path.join(
  process.env.NEKA_EVIDENCE_ROOT ? path.resolve(process.env.NEKA_EVIDENCE_ROOT) : path.join(root, 'evidence/dev-loop-20261211'),
  't03-shield-encounter',
);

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
    if (server.exitCode !== null) throw new Error('Shield server exited: ' + output);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  server.kill();
  throw new Error('Shield server did not start: ' + output);
}

function roomTwoSave(weaponId) {
  let save = createInitialSave();
  if (weaponId === 'bow') {
    save.profile.discoveredWeapons.push('bow');
    save.profile.unlockedStartingWeapons.push('bow');
  }
  const adopt = result => { assert.equal(result.ok, true, result.reason); save = result.save; };
  adopt(startExpedition(save, { runId: 'r2-browser-' + weaponId, weaponId }));
  adopt(recordRoomClear(save));
  adopt(resolveRoomReward(save, { kind: 'upgrade' }));
  adopt(advanceRoom(save));
  assert.equal(readSave({ getItem: () => JSON.stringify(save) }).ok, true);
  return save;
}

async function waitFor(page, predicate, argument) {
  await page.waitForFunction(predicate, argument, { timeout: 5000 }).catch(async error => {
    throw new Error(error.message + ' | ' + JSON.stringify(await page.evaluate(() => window.__nekaFormal.snapshot())));
  });
}

async function snapshot(page) { return page.evaluate(() => window.__nekaFormal.snapshot()); }
const shieldOf = state => state.enemies.find(enemy => enemy.id === 'shield-a');
async function shieldResolution(page, outcome) {
  return page.evaluate(outcome => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const state = window.__nekaFormal.snapshot();
    const event = state.combatEvents.findLast(candidate =>
      candidate.type === 'enemy_shield' && candidate.outcome === outcome);
    const enemy = scene.enemies.find(candidate => candidate.state.enemyId === 'shield-a');
    const contact = event && scene.contactEffects.findLast(candidate => candidate.tick === event.tick);
    return {
      state,
      event,
      contact: contact ? { ...contact } : null,
      shield: enemy ? { x: enemy.state.x, y: enemy.state.y, direction: enemy.state.direction } : null,
    };
  }, outcome);
}
function assertContact(effect, event, kind, expected) {
  assert.ok(effect, kind + ' must create a visible contact effect');
  assert.equal(effect.kind, kind);
  assert.equal(effect.tick, event.tick, kind + ' must share the resolved event tick');
  assert.equal(effect.sourceSide, expected.sourceSide, kind + ' must preserve the resolved approach side');
  assert.ok(Math.abs(effect.x - expected.x) <= 2, kind + ' x must stay at the real contact point');
  assert.ok(Math.abs(effect.y - expected.y) <= 2, kind + ' y must stay at the real contact point');
}

async function assertContactLifetime(page, effectTick, kind) {
  await waitFor(page, ({ effectTick, kind }) => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return scene.metrics.simulationTicks >= effectTick + 12
      && !scene.contactEffects.some(effect => effect.kind === kind && effect.tick === effectTick);
  }, { effectTick, kind });
  assert.equal(await page.evaluate(({ effectTick, kind }) => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return scene.contactEffects.some(effect => effect.kind === kind && effect.tick === effectTick);
  }, { effectTick, kind }), false, kind + ' clears after its short contact animation');
}

// Component fixtures position the actors; keyboard inputs still run the real action, projectile and hit paths.
async function isolateShield(page, { playerX = 198, direction = -1, phase = 'staggered' } = {}) {
  await page.evaluate(({ playerX, direction, phase }) => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.player.setPosition(playerX, 415);
    scene.player.body.reset(playerX, 415);
    scene.actions.facing = 1;
    scene.encounterStarted = true;
    scene.attackSlots = { melee: phase === 'recovery' ? 'shield-a' : null, ranged: null };
    for (const enemy of scene.enemies) {
      if (enemy.state.enemyId !== 'shield-a') {
        enemy.combat = { ...enemy.combat, health: 0, alive: false };
        enemy.state = { ...enemy.state, alive: false, phase: 'dead', attackId: null };
      } else {
        enemy.state = { ...enemy.state, x: 230, y: 454, direction, phase, phaseTick: 0, staggerTicks: 600,
          attackId: phase === 'recovery' ? 'shield-a:fixture-recovery' : null };
      }
    }
  }, { playerX, direction, phase });
  await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded);
}

async function aimAtShield(page) {
  await moveMouseToWorldPoint(page, 'Expedition', { x: 230, y: 454 });
}

async function idle(page) { await waitFor(page, () => window.__nekaFormal.snapshot().combat.kind === 'idle'); }
async function capture(page, filename) { await page.screenshot({ path: path.join(evidence, filename), fullPage: true }); }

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
  const report = { viewport: { width: 1280, height: 720 }, weapons: {} };
  async function startRun(weaponId) {
    const context = await browser.newContext({ viewport: report.viewport, deviceScaleFactor: 1 });
    await context.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: SAVE_KEY, save: roomTwoSave(weaponId) });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) {
        errors.push(message.text() + ' @ ' + JSON.stringify(message.location()));
      }
    });
    page.on('response', response => {
      if (response.status() >= 400) errors.push('HTTP ' + response.status() + ' ' + response.url());
    });
    await page.goto(started.url);
    await resumeSavedRun(page);
    await waitFor(page, () => window.__nekaFormal.snapshot().player.grounded);
    const initial = await snapshot(page);
    assert.equal(initial.roomNumber, 2);
    assert.equal(initial.weaponId, weaponId);
    assert.equal(initial.phase, 'combat');
    assert.deepEqual(initial.enemies.map(enemy => enemy.type), ['shieldbearer', 'pursuer', 'crossbowman']);
    assert.equal(shieldOf(initial).shielded, true);
    report.browser ??= await page.evaluate(() => navigator.userAgent);
    report.phaserVersion ??= await page.evaluate(() => window.__nekaFormal.phaserVersion);
    return { context, page, errors, initial };
  }

  for (const weaponId of ['blade', 'bow']) {
    const run = await startRun(weaponId);
    const { page } = run;
    await capture(page, 'r2-' + weaponId + '-roster.png');
    await isolateShield(page);
    let distantWhiff = null;
    if (weaponId === 'blade') {
      await isolateShield(page, { playerX: 167 });
      await page.keyboard.press('j');
      await idle(page);
      distantWhiff = await snapshot(page);
      assert.equal(shieldOf(distantWhiff).health, 2, 'a short blade cannot hit from the old 63 px test distance');
      assert.equal(distantWhiff.combatEvents.some(event => event.type === 'enemy_shield'
        || event.type === 'enemy_hit'), false, 'a distant blade swing resolves no contact');
      await isolateShield(page);
    }
    if (weaponId === 'bow') await aimAtShield(page);
    await page.keyboard.press('j');
    await waitFor(page, () => window.__nekaFormal.snapshot().combatEvents.some(event => event.type === 'enemy_shield' && event.outcome === 'blocked'));
    const block = await shieldResolution(page, 'blocked');
    const blocked = block.state;
    const blockEvent = block.event;
    const blockContact = block.contact;
    const blockShield = block.shield;
    assert.equal(shieldOf(blocked).health, 2);
    assertContact(blockContact, blockEvent, 'shield_block', {
      x: blockShield.x + blockShield.direction * 18,
      y: blockShield.y - 10,
      sourceSide: blockShield.direction,
    });
    if (weaponId === 'blade') await assertContactLifetime(page, blockEvent.tick, 'shield_block');
    await capture(page, 'r2-' + weaponId + '-blocked.png');
    await idle(page);

    // A recovering enemy still owns its lane; a real heavy must cancel that ownership.
    await isolateShield(page, { phase: 'recovery' });
    await page.keyboard.press('k');
    await waitFor(page, () => window.__nekaFormal.snapshot().combatEvents.some(event => event.type === 'enemy_shield' && event.outcome === 'shield_broken'));
    const brokenResult = await shieldResolution(page, 'shield_broken');
    const broken = brokenResult.state;
    const breakEvent = brokenResult.event;
    const breakContact = brokenResult.contact;
    const breakShield = brokenResult.shield;
    assert.equal(shieldOf(broken).health, 2, 'breaking the shield must not damage its owner');
    assert.equal(shieldOf(broken).phase, 'staggered');
    assert.equal(broken.attackSlots.melee, null);
    assert.equal(breakEvent.brokenUntil, breakEvent.tick + 90);
    assertContact(breakContact, breakEvent, 'shield_break', {
      x: breakShield.x + breakShield.direction * 18,
      y: breakShield.y - 10,
      sourceSide: breakShield.direction,
    });
    if (weaponId === 'blade') await assertContactLifetime(page, breakEvent.tick, 'shield_break');
    await capture(page, 'r2-' + weaponId + '-broken.png');
    await idle(page);
    const afterHeavy = await snapshot(page);
    assert.equal(shieldOf(afterHeavy).health, 2, 'later active ticks cannot resolve the same heavy again');
    assert.equal(afterHeavy.combatEvents.filter(event => event.type === 'enemy_shield' && event.attackId === breakEvent.attackId).length, 1);
    assert.equal(afterHeavy.combatEvents.filter(event => event.type === 'enemy_hit' && event.attackId === breakEvent.attackId).length, 0);

    await page.keyboard.press('j');
    await waitFor(page, () => window.__nekaFormal.snapshot().enemies.find(enemy => enemy.id === 'shield-a').health === 1);
    const exposed = await snapshot(page);
    const followUp = exposed.combatEvents.find(event => event.type === 'enemy_hit' && event.enemyId === 'shield-a');
    assert.ok(followUp.tick < breakEvent.brokenUntil);
    await capture(page, 'r2-' + weaponId + '-exposed-hit.png');
    await idle(page);
    await isolateShield(page);
    await waitFor(page, tick => window.__nekaFormal.snapshot().simulationTicks >= tick, breakEvent.brokenUntil);
    await page.keyboard.press('j');
    await waitFor(page, tick => window.__nekaFormal.snapshot().combatEvents.some(event => event.type === 'enemy_shield' && event.outcome === 'blocked' && event.tick >= tick), breakEvent.brokenUntil);
    const restored = await snapshot(page);
    assert.equal(shieldOf(restored).health, 1);
    await capture(page, 'r2-' + weaponId + '-restored.png');
    await idle(page);
    await isolateShield(page, { direction: 1 });
    await page.keyboard.press('j');
    await waitFor(page, () => window.__nekaFormal.snapshot().enemies.find(enemy => enemy.id === 'shield-a').health === 0);
    const rear = await snapshot(page);
    assert.equal(shieldOf(rear).phase, 'dead');
    assert.deepEqual(run.errors, [], 'browser errors: ' + JSON.stringify(run.errors));
    await capture(page, 'r2-' + weaponId + '-rear-hit.png');
    report.weapons[weaponId] = { roster: run.initial.enemies,
      block: { event: blockEvent, contact: blockContact, lifetimeTicks: 12 },
      break: { event: breakEvent, contact: breakContact, lifetimeTicks: 12 },
      guardAfterBreak: broken.playerCombat.guard, slotAfterBreak: broken.attackSlots.melee,
      bodyHealthAfterHeavy: shieldOf(afterHeavy).health, followUp, restoredHealth: shieldOf(restored).health,
      ...(distantWhiff ? { distantWhiff: { playerX: distantWhiff.player.x, shieldX: shieldOf(distantWhiff).x } } : {}),
      rearHealth: shieldOf(rear).health, errors: run.errors };
    await run.context.close();
  }

  const parryRun = await startRun('blade');
  await isolateShield(parryRun.page, { playerX: 187, phase: 'approach' });
  await waitFor(parryRun.page, () => {
    const enemy = window.__nekaFormal.snapshot().enemies.find(enemy => enemy.id === 'shield-a');
    return enemy.phase === 'telegraph' && enemy.phaseTick >= 24 && enemy.phaseTick <= 27;
  });
  await parryRun.page.keyboard.press('q');
  await waitFor(parryRun.page, () => window.__nekaFormal.snapshot().combatEvents.some(event => event.type === 'parry' && event.enemyId === 'shield-a'));
  const parryObservation = await parryRun.page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const state = window.__nekaFormal.snapshot();
    const event = state.combatEvents.findLast(candidate => candidate.type === 'parry' && candidate.enemyId === 'shield-a');
    const enemy = scene.enemies.find(candidate => candidate.state.enemyId === 'shield-a');
    const contact = event && scene.contactEffects.findLast(candidate => candidate.tick === event.tick);
    return {
      state,
      event,
      contact: contact ? { ...contact } : null,
      shield: enemy ? { x: enemy.state.x, y: enemy.state.y, direction: enemy.state.direction } : null,
      player: { x: scene.player.body.center.x, y: scene.player.body.center.y },
    };
  });
  const parried = parryObservation.state;
  const parryEvent = parryObservation.event;
  const parryContact = parryObservation.contact;
  const parryShield = parryObservation.shield;
  const parryBody = parryObservation.player;
  assert.equal(parried.playerCombat.guard, 2);
  assert.equal(shieldOf(parried).phase, 'staggered');
  assert.equal(parried.attackSlots.melee, null);
  assertContact(parryContact, parryEvent, 'parry', {
    x: parryBody.x - parryShield.direction * 22,
    y: parryBody.y - 4,
    sourceSide: -parryShield.direction,
  });
  assert.deepEqual(parryRun.errors, []);
  await assertContactLifetime(parryRun.page, parryEvent.tick, 'parry');
  await capture(parryRun.page, 'r2-shield-parry.png');
  report.parry = { guard: parried.playerCombat.guard, event: parryEvent, contact: parryContact, lifetimeTicks: 12 };
  await parryRun.context.close();

  const flightRun = await startRun('bow');
  await isolateShield(flightRun.page, { playerX: 84 });
  await aimAtShield(flightRun.page);
  await flightRun.page.keyboard.press('j');
  await waitFor(flightRun.page, () => window.__nekaFormal.snapshot().projectiles.length > 0);
  await flightRun.page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.player.setPosition(300, 415);
    scene.player.body.reset(300, 415);
  });
  await waitFor(flightRun.page, () => window.__nekaFormal.snapshot().combatEvents.some(event => event.type === 'enemy_shield' && event.outcome === 'blocked'));
  const flight = await snapshot(flightRun.page);
  assert.equal(shieldOf(flight).health, 2, 'an arrow keeps its approach direction after the shooter moves behind the shield');
  assert.ok(flight.player.x > shieldOf(flight).x);
  assert.deepEqual(flightRun.errors, []);
  await capture(flightRun.page, 'r2-arrow-approach-direction.png');
  report.arrowApproach = { shooterX: flight.player.x, shieldX: shieldOf(flight).x, event: flight.combatEvents.find(event => event.type === 'enemy_shield') };
  await flightRun.context.close();
  await writeFile(path.join(evidence, 'acceptance.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('R2 shield browser acceptance passed: blade/bow front blocks, heavy breaks without body damage, unique attacks, 90-tick exposure, restoration, rear hits, lane release, live parry and arrow approach direction.');
  console.log('Evidence: evidence/dev-loop-20261211/t03-shield-encounter/acceptance.json and screenshots.');
} finally {
  if (browser) await browser.close();
  if (server && server.exitCode === null) { server.kill(); await new Promise(resolve => server.once('exit', resolve)); }
}
