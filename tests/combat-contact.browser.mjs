import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createInitialSave } from '../src/domain/progression.js';
import { SAVE_KEY } from '../src/domain/save-store.js';
import { createEnemyCombatState, createPlayerCombatState } from '../src/domain/combat-resolution.js';
import { createEnemyEncounter, getEnemyDefinition } from '../src/domain/enemy-encounter.js';
import { createGuardianEncounter } from '../src/domain/guardian-encounter.js';
import { openCampService } from './helpers/camp-service.mjs';
import { moveMouseToWorldPoint } from './helpers/browser-coordinates.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidence = path.resolve(root, process.env.NEKA_EVIDENCE_ROOT ?? 'evidence/combat-contact-20261218');
const report = {
  suite: 'Formal combat contact effects',
  startedAt: new Date().toISOString(),
  contract: 'Negative cases use actual keyboard attacks. Positive cases are explicitly marked resolver fixtures, not end-to-end combat or human playtests.',
  negativeInputs: [],
  resolverFixtures: [],
  errors: [],
};

async function startServer() {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  const { port } = probe.address();
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  const url = 'http://127.0.0.1:' + port;
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (output.includes(url)) return { child, url };
    if (child.exitCode !== null) throw new Error('Contact test server exited: ' + output);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  child.kill();
  throw new Error('Contact test server did not start: ' + output);
}

async function nextPaint(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function captureContactPatch(page, effect, name) {
  await nextPaint(page);
  const clip = await page.evaluate(({ x, y }) => {
    const game = window.__nekaApp.game;
    const camera = game.scene.getScene('Expedition').cameras.main;
    const canvas = game.canvas;
    const bounds = canvas.getBoundingClientRect();
    const topLeft = camera.matrixCombined.transformPoint(x - 32, y - 32);
    return {
      x: bounds.left + topLeft.x * bounds.width / canvas.width,
      y: bounds.top + topLeft.y * bounds.height / canvas.height,
      width: 64 * camera.zoom * bounds.width / canvas.width,
      height: 64 * camera.zoom * bounds.height / canvas.height,
    };
  }, effect);
  const image = await page.screenshot({ clip, path: path.join(evidence, name + '.png') });
  return page.evaluate(async encoded => {
    const response = await fetch('data:image/png;base64,' + encoded);
    const bitmap = await createImageBitmap(await response.blob());
    const copy = document.createElement('canvas');
    copy.width = bitmap.width;
    copy.height = bitmap.height;
    const context = copy.getContext('2d', { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    return Array.from(context.getImageData(0, 0, copy.width, copy.height).data);
  }, image.toString('base64'));
}

function changedPixels(left, right) {
  assert.equal(left.length, right.length, 'effect A/B crops have the same dimensions');
  let changed = 0;
  for (let index = 0; index < left.length; index += 4) {
    if (Math.abs(left[index] - right[index]) + Math.abs(left[index + 1] - right[index + 1])
      + Math.abs(left[index + 2] - right[index + 2]) > 36) changed += 1;
  }
  return changed;
}

async function installObservation(page) {
  await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    if (!Array.isArray(scene.contactEffects) || typeof scene.recordContactEffect !== 'function'
      || typeof scene.drawCombatContacts !== 'function') throw new Error('Combat contact runtime contract is not installed');
    const observation = window.__combatContactObservation = { calls: [], projectileSolids: [], held: false, targetTick: null };
    const record = scene.recordContactEffect;
    scene.recordContactEffect = function (...args) {
      const result = record.apply(this, args);
      observation.calls.push({ kind: args[0], x: args[1], y: args[2], sourceSide: args[3], tick: this.metrics.simulationTicks });
      return result;
    };
    const updateProjectiles = scene.updateProjectiles;
    scene.updateProjectiles = function (...args) {
      observation.resolvingPlayerProjectiles = true;
      try { return updateProjectiles.apply(this, args); }
      finally { observation.resolvingPlayerProjectiles = false; }
    };
    const tileAt = scene.solid.getTileAtWorldXY;
    scene.solid.getTileAtWorldXY = function (x, y, ...args) {
      const tile = tileAt.call(this, x, y, ...args);
      if (observation.resolvingPlayerProjectiles && tile?.collides) {
        observation.projectileSolids.push({ x, y, tick: scene.metrics.simulationTicks });
      }
      return tile;
    };
    const tick = scene.tick;
    scene.tick = function (...args) {
      if (observation.held) return;
      const result = tick.apply(this, args);
      if (observation.targetTick !== null && this.metrics.simulationTicks >= observation.targetTick) observation.held = true;
      return result;
    };
  });
}

async function state(page) {
  return page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return {
      tick: scene.metrics.simulationTicks,
      action: scene.lastAction,
      effects: scene.contactEffects.map(effect => ({ ...effect })),
      calls: window.__combatContactObservation.calls,
      projectileSolids: window.__combatContactObservation.projectileSolids,
      projectiles: scene.projectiles.map(projectile => ({ x: projectile.x, y: projectile.y })),
      events: scene.combatEvents,
    };
  });
}

async function assertEmptyAttack(page, key, kind) {
  const before = await state(page);
  await page.keyboard.press(key);
  await page.waitForFunction(kind => window.__nekaFormal.snapshot().combat.kind === kind, kind);
  await page.waitForFunction(() => window.__nekaFormal.snapshot().combat.kind === 'idle');
  const after = await state(page);
  assert.equal(after.calls.length, before.calls.length, 'empty ' + kind + ' must never create a contact effect');
  assert.deepEqual(after.effects, [], 'empty ' + kind + ' leaves no contact effects');
  const resolvedContacts = after.events.filter(event => ['enemy_hit', 'enemy_shield', 'player_hit', 'parry', 'guardian_counter'].includes(event.type));
  assert.deepEqual(resolvedContacts, [], 'empty ' + kind + ' has no actual target contact');
  report.negativeInputs.push({ input: key.toUpperCase(), kind, fromTick: before.tick, throughTick: after.tick, contactCalls: 0 });
}

async function assertMissedArrow(page, { name, target, solidTarget }) {
  const before = await state(page);
  const canvasBox = await page.locator('#game canvas').boundingBox();
  assert.ok(canvasBox, 'the Phaser canvas is present for the real mouse aim');
  await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);
  await nextPaint(page);
  const aim = await moveMouseToWorldPoint(page, 'Expedition', target);
  await page.mouse.move(aim.clientX, aim.clientY);
  await nextPaint(page);
  const aimState = await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return { pointerAim: scene.pointerAim, angle: scene.currentAimAngle(), weapon: scene.weaponId };
  });
  if (aimState.pointerAim) {
    assert.ok(Math.abs(aimState.pointerAim.x - target.x) < 4 && Math.abs(aimState.pointerAim.y - target.y) < 4,
      'browser mouse aim reaches the requested world point: ' + JSON.stringify({ target, aimState, projected: aim }));
  } else {
    // This makes the aim coordinate explicit while keeping the shot itself on
    // the actual keyboard/action/projectile path. Record that limitation below.
    await page.evaluate(target => { window.__nekaApp.game.scene.getScene('Expedition').pointerAim = target; }, target);
  }
  if (solidTarget) {
    assert.equal(await page.evaluate(point => Boolean(window.__nekaApp.game.scene.getScene('Expedition')
      .solid.getTileAtWorldXY(point.x, point.y)?.collides), target), true, 'wall-shot target must be a colliding Solid tile');
  }
  const shotsBefore = before.events.filter(event => event.type === 'player_projectile').length;
  await page.keyboard.press('j');
  await page.waitForFunction(count => window.__nekaFormal.snapshot().combatEvents.filter(event => event.type === 'player_projectile').length > count, shotsBefore);
  await page.waitForFunction(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return scene.lastAction.kind === 'idle' && scene.projectiles.length === 0;
  });
  const after = await state(page);
  const shots = after.events.filter(event => event.type === 'player_projectile').slice(shotsBefore);
  const solidContacts = after.projectileSolids.slice(before.projectileSolids.length);
  assert.equal(shots.length, 1, 'one real arrow is fired');
  assert.equal(Math.sign(Math.sin(shots[0].angle)), solidTarget ? 1 : -1, 'the fired arrow follows the confirmed vertical aim');
  assert.equal(solidContacts.length > 0, solidTarget, solidTarget
    ? 'the real player projectile resolver encountered a colliding tile' : 'the missed arrow does not contact a wall');
  assert.equal(after.calls.length, before.calls.length, name + ' must never create a contact effect');
  assert.deepEqual(after.effects, []);
  const resolvedContacts = after.events.filter(event => ['enemy_hit', 'enemy_shield', 'player_hit', 'parry', 'guardian_counter'].includes(event.type));
  assert.deepEqual(resolvedContacts, [], name + ' has no actual target contact: ' + JSON.stringify({ shots, aim: aim.world, resolvedContacts }));
  report.negativeInputs.push({
    input: 'J', kind: name, fromTick: before.tick, throughTick: after.tick,
    shot: shots[0], aim: aim.world, aimMode: aimState.pointerAim ? 'browser mouse' : 'explicit aim fixture',
    aimState, solidTarget, solidContacts, contactCalls: 0,
  });
  await page.screenshot({ path: path.join(evidence, name + '.png') });
}

async function assertFixtureVisible(page, name, expectedKind, expectedPoint) {
  const current = await state(page);
  assert.equal(current.effects.length, 1, name + ' creates exactly one contact effect');
  const [effect] = current.effects;
  assert.equal(effect.kind, expectedKind);
  assert.equal(effect.tick, current.tick, 'effect age starts at the resolver simulation tick');
  assert.equal(effect.x, Math.round(expectedPoint.x));
  assert.equal(effect.y, Math.round(expectedPoint.y));
  assert.equal(effect.sourceSide, expectedPoint.sourceSide);
  await page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').drawCombatContacts());
  const visiblePixels = await captureContactPatch(page, effect, name + '-effect');
  await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    window.__savedContactFixture = scene.contactEffects;
    scene.contactEffects = [];
    scene.drawCombatContacts();
  });
  const backgroundPixels = await captureContactPatch(page, effect, name + '-without-effect');
  const pixelChanges = changedPixels(visiblePixels, backgroundPixels);
  assert.ok(pixelChanges > 8, name + ' must visibly change pixels at its contact point');
  await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.contactEffects = window.__savedContactFixture;
    delete window.__savedContactFixture;
    scene.drawCombatContacts();
  });
  report.resolverFixtures.push({ name, fixture: true, effect, pixelChanges });
}

async function prepareFixture(page) {
  await page.evaluate(playerCombat => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    window.__combatContactObservation.held = true;
    scene.contactEffects = [];
    scene.drawCombatContacts();
    scene.playerCombat = playerCombat;
    scene.actions.action = null;
    scene.lastAction = scene.actions.snapshot();
    scene.sessionHitRecorded = true;
    scene.guardian = null;
  }, createPlayerCombatState({ guard: 2 }));
}

let server;
let browser;
let bladeRun;
let bowRun;
try {
  await mkdir(evidence, { recursive: true });
  const started = await startServer();
  server = started.child;
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  browser = await chromium.launch({
    headless: process.env.NEKA_TEST_HEADED !== '1',
    slowMo: Number(process.env.NEKA_TEST_SLOW_MO_MS ?? 0),
    ...(executablePath ? { executablePath } : { channel: 'chrome' }),
  });
  report.environment = { browser: browser.version(), channel: executablePath ? 'explicit executable' : 'chrome', viewport: [1280, 720] };
  async function startRun(weaponId) {
    const save = createInitialSave();
    if (weaponId === 'bow') {
      save.profile.discoveredWeapons.push('bow');
      save.profile.unlockedStartingWeapons.push('bow');
    }
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    await context.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: SAVE_KEY, save });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => report.errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) report.errors.push(message.text());
    });
    const response = await page.goto(started.url);
    assert.equal(response.status(), 200);
    await page.waitForFunction(() => window.__nekaFormal?.ready && window.__nekaFormal.snapshot().scene === 'Camp');
    await openCampService(page, 'loren');
    if (weaponId === 'bow') await page.locator('input[name="weapon"][value="bow"]').check();
    await page.getByRole('button', { name: '出征' }).click();
    await page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition'
      && window.__nekaFormal.snapshot().phase === 'combat' && window.__nekaFormal.snapshot().player.grounded);
    assert.equal(await page.evaluate(() => window.__nekaFormal.snapshot().enemy.encounterStarted), false);
    await installObservation(page);
    return { context, page };
  }

  bladeRun = await startRun('blade');
  await assertEmptyAttack(bladeRun.page, 'j', 'light1');
  await assertEmptyAttack(bladeRun.page, 'k', 'heavy');
  await assertEmptyAttack(bladeRun.page, 'q', 'parry');
  await bladeRun.page.screenshot({ path: path.join(evidence, 'empty-blade-and-parry.png') });

  bowRun = await startRun('bow');
  const origin = await bowRun.page.evaluate(() => window.__nekaApp.game.scene.getScene('Expedition').projectileOrigin());
  await assertMissedArrow(bowRun.page, { name: 'arrow-miss', target: { x: origin.x, y: origin.y - 100 }, solidTarget: false });
  await assertMissedArrow(bowRun.page, { name: 'arrow-solid-block', target: { x: origin.x, y: 500 }, solidTarget: true });
  await bowRun.context.close();
  bowRun = null;

  const page = bladeRun.page;
  await page.bringToFront();
  for (const sourceSide of [-1, 1]) {
    await prepareFixture(page);
    const point = await page.evaluate(sourceSide => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      const center = scene.player.body.center;
      scene.resolveIncomingAttacks([{
        id: 'contact-fixture-player-hit:' + sourceSide, enemyId: 'pursuer-a', kind: 'melee',
        damage: 1, direction: -sourceSide, parryable: false,
      }]);
      return { x: center.x + sourceSide * 10, y: center.y, sourceSide, guard: scene.playerCombat.guard };
    }, sourceSide);
    assert.equal(point.guard, 1, 'fixture uses a real nonlethal player damage resolution');
    await assertFixtureVisible(page, 'fixture-player-hit-' + sourceSide, 'player_hit', point);
  }

  for (const [moveId, expectedKind, expectedOutcome] of [['light1', 'shield_block', 'blocked'], ['heavy', 'shield_break', 'shield_broken']]) {
    await prepareFixture(page);
    const fixture = {
      state: createEnemyEncounter('pursuer-a', 'shieldbearer', { x: 140, y: 454 }),
      combat: createEnemyCombatState({ health: 2, shielded: true }),
      definition: getEnemyDefinition('shieldbearer'),
    };
    fixture.state.direction = -1;
    const point = await page.evaluate(({ fixture, moveId }) => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      const enemy = scene.enemies[0];
      Object.assign(enemy, fixture, { typeId: 'shieldbearer' });
      const outcome = scene.applyEnemyHit(enemy, 'contact-fixture-shield:' + moveId, moveId, true);
      scene.drawEnemy();
      return { x: enemy.state.x + enemy.state.direction * 18, y: enemy.state.y - 10,
        sourceSide: enemy.state.direction, health: enemy.combat.health, outcome };
    }, { fixture, moveId });
    assert.equal(point.health, 2, 'shield feedback does not falsely signal body damage');
    assert.equal(point.outcome, expectedOutcome);
    await assertFixtureVisible(page, 'fixture-' + expectedKind, expectedKind, point);
  }

  await prepareFixture(page);
  const parryPoint = await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const center = scene.player.body.center;
    const enemy = scene.enemies[0];
    enemy.state = { ...enemy.state, x: center.x + 32, y: center.y, direction: -1 };
    scene.actions.start('parry', 1);
    scene.actions.action.frame = 1;
    scene.lastAction = scene.actions.snapshot();
    scene.resolveIncomingAttacks([{ id: 'contact-fixture-parry', enemyId: enemy.state.enemyId,
      kind: 'melee', damage: 1, direction: -1, parryable: true }]);
    scene.drawEnemy();
    return { x: center.x + 22, y: center.y - 4, sourceSide: 1, guard: scene.playerCombat.guard };
  });
  assert.equal(parryPoint.guard, 2);
  await assertFixtureVisible(page, 'fixture-parry', 'parry', parryPoint);

  await prepareFixture(page);
  const guardian = createGuardianEncounter('contact-fixture-guardian');
  guardian.counterableAttacks = [{ id: 'contact-fixture-reflect', moveId: 'sigilArrow', expiresAt: 100 }];
  const reflectPoint = await page.evaluate(guardian => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const center = scene.player.body.center;
    scene.guardian = { ...guardian, x: center.x + 40, y: center.y };
    scene.actions.start('parry', 1);
    scene.actions.action.frame = 1;
    scene.lastAction = scene.actions.snapshot();
    const attack = { id: 'contact-fixture-reflect', enemyId: guardian.enemyId, kind: 'projectile',
      moveId: 'sigilArrow', x: center.x + 18, y: center.y - 4, damage: 1, direction: -1, parryable: true };
    scene.resolveIncomingAttacks([attack]);
    return { x: attack.x, y: attack.y, sourceSide: 1,
      reflectedCount: scene.guardianProjectiles.filter(projectile => projectile.reflected).length };
  }, guardian);
  assert.equal(reflectPoint.reflectedCount, 1, 'real guardian counter resolution creates the reflected projectile');
  await assertFixtureVisible(page, 'fixture-reflect', 'reflect', reflectPoint);

  await prepareFixture(page);
  const guardianHitFixture = createGuardianEncounter('contact-fixture-guardian-hit', { x: 0, y: 0 });
  const guardianHitPoint = await page.evaluate(guardian => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const liveGuardian = { ...guardian, x: scene.player.body.center.x + 40, y: scene.player.body.center.y };
    scene.guardian = liveGuardian;
    scene.applyGuardianHit(liveGuardian.enemyId, 1, 'light1', true);
    return {
      x: liveGuardian.x - 20, y: liveGuardian.y - 12, sourceSide: -1,
      health: scene.guardian.health,
    };
  }, guardianHitFixture);
  assert.equal(guardianHitPoint.health, 11, 'guardian contact fixture applies real nonlethal damage');
  await assertFixtureVisible(page, 'fixture-guardian-hit', 'guardian_hit', guardianHitPoint);

  const expiryTick = (await state(page)).effects[0].tick + 12;
  await page.evaluate(target => {
    window.__combatContactObservation.targetTick = target;
    window.__combatContactObservation.held = false;
  }, expiryTick - 1);
  await page.waitForFunction(() => window.__combatContactObservation.held);
  assert.equal((await state(page)).effects.length, 1, 'contact remains present until age 11');
  await page.evaluate(target => {
    window.__combatContactObservation.targetTick = target;
    window.__combatContactObservation.held = false;
  }, expiryTick);
  await page.waitForFunction(() => window.__combatContactObservation.held);
  assert.deepEqual((await state(page)).effects, [], 'contact expires on simulation age 12');
  report.effectLifetime = { fixture: true, lastVisibleAge: 11, removedAge: 12 };
  assert.deepEqual(report.errors, []);
  report.passed = true;
  console.log('Combat contact browser acceptance passed: real empty attacks / missed and wall-blocked arrows create no contacts; resolver fixtures render player hit, shield block/break, parry and reflection at their contact points.');
} catch (error) {
  report.passed = false;
  report.failure = { message: error.message, stack: error.stack };
  throw error;
} finally {
  report.finishedAt = new Date().toISOString();
  await mkdir(evidence, { recursive: true });
  await writeFile(path.join(evidence, 'acceptance.json'), JSON.stringify(report, null, 2) + '\n');
  if (bowRun) await bowRun.context.close();
  if (bladeRun) await bladeRun.context.close();
  if (browser) await browser.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    server.kill();
    await new Promise(resolve => server.once('exit', resolve));
  }
}
