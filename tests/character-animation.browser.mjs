import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createInitialSave } from '../src/domain/progression.js';
import { SAVE_KEY } from '../src/domain/save-store.js';
import { getEnemyDefinition, createEnemyEncounter } from '../src/domain/enemy-encounter.js';
import { createGuardianEncounter } from '../src/domain/guardian-encounter.js';
import blade from '../src/content/weapons/blade.js';
import { approachCampNpc, openCampService } from './helpers/camp-service.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidence = path.resolve(root, process.env.NEKA_EVIDENCE_ROOT
  ?? 'evidence/first-slice-maps-actions/2026-12-13/runtime-actions');
const errors = [];
const report = {
  suite: 'Formal game character animation canvas acceptance',
  startedAt: new Date().toISOString(),
  scenarios: [],
  errors,
};
const heavySamples = [
  ['windup-early', 5, false], ['windup-mid', 11, false], ['windup-ready', 17, false],
  ['strike-early', 18, true], ['strike-mid', 20, true], ['strike-late', 21, true],
  ['recovery-early', 22, false], ['recovery-mid', 29, false],
  ['recovery-late', 35, false], ['recovery-end', 41, false],
];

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
    if (child.exitCode !== null) throw new Error('Formal game server exited: ' + output);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  child.kill();
  throw new Error('Formal game server did not start: ' + output);
}

async function stopServer(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  await new Promise(resolve => child.once('exit', resolve));
}

async function nextPaint(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function captureWorldPatch(page, {
  sceneKey, x, y, width = 96, height = 80, saveAs, includeImage = false,
}) {
  await nextPaint(page);
  const clip = await page.evaluate(({ sceneKey, rect }) => {
    const game = window.__nekaApp.game;
    const scene = game.scene.getScene(sceneKey);
    const camera = scene.cameras.main;
    const canvas = game.canvas;
    const bounds = canvas.getBoundingClientRect();
    const topLeft = camera.matrixCombined.transformPoint(rect.x - rect.width / 2, rect.y - rect.height / 2);
    const cssScaleX = bounds.width / canvas.width;
    const cssScaleY = bounds.height / canvas.height;
    return {
      x: bounds.left + topLeft.x * cssScaleX,
      y: bounds.top + topLeft.y * cssScaleY,
      width: rect.width * camera.zoom * cssScaleX,
      height: rect.height * camera.zoom * cssScaleY,
    };
  }, { sceneKey, rect: { x, y, width, height } });
  const image = await page.screenshot({ clip, ...(saveAs ? { path: saveAs } : {}) });
  const patch = await page.evaluate(async encoded => {
    const response = await fetch('data:image/png;base64,' + encoded);
    const bitmap = await createImageBitmap(await response.blob());
    const copy = document.createElement('canvas');
    copy.width = bitmap.width;
    copy.height = bitmap.height;
    const context = copy.getContext('2d', { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    return {
      width: copy.width,
      height: copy.height,
      pixels: Array.from(context.getImageData(0, 0, copy.width, copy.height).data),
    };
  }, image.toString('base64'));
  return includeImage ? { ...patch, image: image.toString('base64') } : patch.pixels;
}

function changedPixels(left, right) {
  // Near a world edge Phaser clips the camera crop to the viewport; compare
  // the overlapping pixels so edge-bound action samples remain inspectable.
  let changed = 0;
  const comparable = Math.min(left.length, right.length);
  for (let index = 0; index < comparable; index += 4) {
    if (Math.abs(left[index] - right[index])
      + Math.abs(left[index + 1] - right[index + 1])
      + Math.abs(left[index + 2] - right[index + 2]) > 36) changed += 1;
  }
  return changed;
}

async function writeContactSheet(page, samples, filename) {
  const image = await page.evaluate(async frames => {
    const images = await Promise.all(frames.map(async frame => {
      const item = new Image();
      item.src = 'data:image/png;base64,' + frame.image;
      await item.decode();
      return item;
    }));
    const padding = 10;
    const labelHeight = 18;
    const frameWidth = Math.max(...images.map(item => item.width));
    const frameHeight = Math.max(...images.map(item => item.height));
    const canvas = document.createElement('canvas');
    canvas.width = images.length * (frameWidth + padding) + padding;
    canvas.height = frameHeight + labelHeight + padding * 2;
    const context = canvas.getContext('2d');
    context.fillStyle = '#101722';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.font = '12px sans-serif';
    context.fillStyle = '#e2d9c9';
    images.forEach((item, index) => {
      const x = padding + index * (frameWidth + padding);
      context.drawImage(item, x, padding + labelHeight);
      context.fillText(frames[index].label, x, padding + 12);
    });
    return canvas.toDataURL('image/png').split(',')[1];
  }, samples);
  await writeFile(filename, Buffer.from(image, 'base64'));
}

async function installActionObserver(page) {
  await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const observation = { target: null, match: null, held: false };
    const tick = scene.tick;
    // Let the real tick run, then hold it through the render and screenshot.
    // Render-frame polling alone can miss the bow's one-tick release.
    scene.tick = function (...args) {
      if (observation.held) return;
      const result = tick.apply(this, args);
      const action = this.lastAction;
      const target = observation.target;
      if (target && action?.kind === target.kind && action.frame === target.frame) {
        observation.match = this.metrics.simulationTicks;
        observation.held = true;
      }
      return result;
    };
    observation.restore = () => {
      scene.tick = tick;
      delete window.__characterAnimationActionObservation;
    };
    window.__characterAnimationActionObservation = observation;
  });
}

async function sampleActionPhase(page, {
  kind, frame, active = false, fireProjectile = false,
}, filename, key, saveCrop = false, includeCropImage = false) {
  await page.evaluate(nextTarget => {
    const observation = window.__characterAnimationActionObservation;
    observation.target = nextTarget;
    observation.match = null;
    observation.held = false;
  }, { kind, frame });
  if (key) await page.keyboard.press(key);
  await page.waitForFunction(() => Number.isInteger(window.__characterAnimationActionObservation?.match));
  const state = await page.evaluate(async () => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const snapshot = window.__nekaFormal.snapshot();
    const { getPlayerWeaponGeometry, getPlayerBladeTrail } = await import('/src/presentation/character-animation.js');
    return {
      tick: snapshot.simulationTicks,
      heldTick: window.__characterAnimationActionObservation.match,
      action: snapshot.combat,
      x: scene.player.body.center.x,
      floor: scene.player.body.bottom,
      facing: scene.actions.facing,
      bodyFrame: scene.playerAnimationPose?.bodyFrame ?? null,
      projectileCount: snapshot.projectiles.length,
      shots: snapshot.combatEvents.filter(event => event.type === 'player_projectile'),
      swingArc: snapshot.attackArcVisible,
      weaponGeometry: getPlayerWeaponGeometry(scene.player.body.center.x, scene.player.body.bottom,
        scene.playerAnimationPose, scene.weaponId),
      bladeTrail: getPlayerBladeTrail(scene.player.body.center.x, scene.player.body.bottom,
        scene.playerAnimationPose, scene.weaponId),
    };
  });
  assert.equal(state.tick, state.heldTick, 'the captured action tick must match the observed runtime tick');
  assert.equal(state.action.kind, kind);
  assert.equal(state.action.frame, frame);
  assert.equal(state.action.active, active);
  assert.equal(state.action.fireProjectile, fireProjectile);
  const crop = await captureWorldPatch(page, {
    sceneKey: 'Expedition', x: state.x, y: state.floor - 42, width: 104, height: 88,
    ...(saveCrop ? { saveAs: path.join(evidence, filename.replace(/\.png$/, '-crop.png')) } : {}),
    includeImage: includeCropImage,
  });
  await page.screenshot({ path: path.join(evidence, filename) });
  return {
    ...state,
    pixels: includeCropImage ? crop.pixels : crop,
    ...(includeCropImage ? { cropImage: crop.image } : {}),
  };
}

async function restoreActionObserver(page) {
  await page.evaluate(() => window.__characterAnimationActionObservation?.restore());
}

function actionStage({ tick, action }) {
  return { tick, frame: action.frame, active: action.active, actionId: action.id };
}

async function captureKeyboardAttack(page, idle, { weapon, kind, key, frames, saveCrop = false, filePrefix }) {
  const prefix = filePrefix ?? 'player-' + weapon + '-' + key;
  const stages = {};
  const renderedPixelChanges = {};
  let previous = idle;
  let previousStage = 'idle';
  const samples = Array.isArray(frames) ? frames
    : Object.entries(frames).map(([stage, frame], index) => [stage, frame, index === 1]);
  for (const [index, [stage, frame, active]] of samples.entries()) {
    const sample = await sampleActionPhase(page, { kind, frame, active, fireProjectile: weapon === 'bow' && active },
      prefix + '-' + stage + '.png', index === 0 ? key : undefined, saveCrop, kind === 'heavy');
    if (index > 0) {
      assert.equal(sample.action.id, previous.action.id, 'all sampled stages must come from the same attack');
      assert.equal(sample.tick - previous.tick, sample.action.frame - previous.action.frame,
        'screenshots must show consecutive stages of the same simulation timeline');
    }
    assert.equal(sample.swingArc, weapon === 'blade' && active);
    const changes = changedPixels(previous.pixels, sample.pixels);
    assert.ok(changes > 8, prefix + ' ' + previousStage + ' to ' + stage + ' changes the rendered pose');
    renderedPixelChanges[previousStage + 'To' + stage[0].toUpperCase() + stage.slice(1)] = changes;
    stages[stage] = sample;
    previous = sample;
    previousStage = stage;
  }
  const end = await sampleActionPhase(page, { kind: 'idle', frame: 0 }, prefix + '-ended.png');
  return { stages, renderedPixelChanges, end };
}

async function verifyHeavyTrajectory(page, stages, filename) {
  const ready = stages['windup-ready'];
  const strike = stages['strike-late'];
  const recovery = stages['recovery-end'];
  assert.ok(ready.weaponGeometry.hand[1] < ready.floor - 34,
    'the real heavy wind-up raises the hand above shoulder height');
  assert.ok(ready.weaponGeometry.tip[1] < ready.floor - 48,
    'the readied heavy blade is held overhead');
  assert.ok(strike.weaponGeometry.tip[1] - ready.weaponGeometry.tip[1] > 35,
    'the heavy swing visibly cuts down from its overhead anticipation');
  assert.ok(recovery.weaponGeometry.hand[1] > ready.weaponGeometry.hand[1] + 15,
    'the hand returns from the overhead position during recovery');
  for (const sample of Object.values(stages)) {
    assert.equal(sample.facing, ready.facing);
    assert.equal(sample.weaponGeometry.length, 23, 'the slash keeps the original blade length');
    assert.equal(sample.floor, ready.floor, 'the heavy animation keeps the same grounded anchor');
    assert.equal(sample.x, ready.x, 'the visual slash adds no player displacement');
    if (sample.action.active) {
      assert.deepEqual(sample.bladeTrail.at(-1), sample.weaponGeometry.tip,
        'the live trail ends at the actual blade tip');
      assert.ok(sample.weaponGeometry.tip[1] <= sample.floor - 1,
        'the grounded blade tip stays above the floor');
    } else {
      assert.deepEqual(sample.bladeTrail, [], 'inactive heavy poses add no damage trail');
    }
  }
  await writeContactSheet(page, Object.entries(stages).map(([stage, sample]) => ({
    image: sample.cropImage, label: stage + ' · ' + sample.action.frame,
  })), path.join(evidence, filename));
  return {
    facing: ready.facing,
    contactSheet: filename,
    sampledFrames: Object.entries(stages).map(([stage, sample]) => ({
      stage, ...actionStage(sample), playerX: sample.x, floor: sample.floor,
      geometry: sample.weaponGeometry, bladeTrail: sample.bladeTrail,
    })),
  };
}

async function setNpcMode(page, id, mode) {
  await page.evaluate(({ id, mode }) => {
    const app = window.__nekaApp;
    const scene = app.game.scene.getScene('Camp');
    const npc = scene.getNpc(id);
    // Capture the archivist's service pose while the ledger is open.
    scene.animationTick = id === 'miru' && mode === 'service' ? 120 : 17;
    scene.nearbyNpc = mode === 'greet' ? npc : null;
    app.activeCampService = mode === 'service' ? id : null;
    for (const item of scene.npcs) item.motionMode = 'idle';
    scene.updateNpcAnimations();
  }, { id, mode });
}

let server;
let browser;
let context;
let bowContext;
try {
  await mkdir(evidence, { recursive: true });
  const started = await startServer();
  server = started.child;
  browser = await chromium.launch({
    headless: process.env.NEKA_TEST_HEADED !== '1',
    slowMo: Number(process.env.NEKA_TEST_SLOW_MO_MS ?? 0),
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}),
  });
  report.environment = {
    browser: browser.version(), phaser: null, viewport: [1280, 720],
  };
  context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await context.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
    { key: SAVE_KEY, save: createInitialSave() });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text());
  });
  page.on('requestfailed', request => {
    if (!request.url().endsWith('/favicon.ico')) errors.push(request.url());
  });
  const response = await page.goto(started.url);
  assert.equal(response.status(), 200);
  await page.waitForFunction(() => window.__nekaFormal?.ready
    && window.__nekaFormal.snapshot().scene === 'Camp' && window.__nekaFormal.snapshot().error === null);
  report.environment.phaser = await page.evaluate(() => window.Phaser?.VERSION ?? null);

  const camp = await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Camp');
    return { playerX: scene.player.x, floor: scene.player.y };
  });
  await page.screenshot({ path: path.join(evidence, 'camp-idle.png') });
  const playerIdle = await captureWorldPatch(page, {
    sceneKey: 'Camp', x: camp.playerX, y: camp.floor - 36, width: 90, height: 84,
  });
  await page.keyboard.down('ArrowRight');
  try {
    await page.waitForFunction(x => window.__nekaFormal.snapshot().player.x >= x + 18, camp.playerX);
    const moved = await page.evaluate(() => window.__nekaFormal.snapshot().player.x);
    const playerWalk = await captureWorldPatch(page, {
      sceneKey: 'Camp', x: moved, y: camp.floor - 36, width: 90, height: 84,
    });
    const walkPixelChanges = changedPixels(playerIdle, playerWalk);
    report.playerWalkPixelChanges = walkPixelChanges;
    report.scenarios.push('camp player idle to walking changes rendered player pixels');
    await page.screenshot({ path: path.join(evidence, 'camp-walking.png') });
    assert.ok(walkPixelChanges > 20, 'walking must change rendered player pixels');
  } finally {
    await page.keyboard.up('ArrowRight');
  }

  const npcIds = process.env.NEKA_PLAYER_ANIMATION_ONLY === '1'
    ? []
    : ['lanzhi', 'bulo', 'loren', 'miru'];
  if (npcIds.length === 0) report.skipped = ['NPC pixel checks skipped for focused player animation acceptance'];
  for (const id of npcIds) {
    await approachCampNpc(page, id);
    await page.waitForFunction(npcId => {
      const scene = window.__nekaApp.game.scene.getScene('Camp');
      const { left, right } = scene.cameras.main.worldView;
      const { x } = scene.getNpc(npcId);
      return left + 43 <= x && x <= right - 43;
    }, id);
    const x = await page.evaluate(npcId => {
      const scene = window.__nekaApp.game.scene.getScene('Camp');
      scene.scene.pause();
      return scene.getNpc(npcId).x;
    }, id);
    const crops = {};
    try {
      for (const mode of ['idle', 'greet', 'service']) {
        await setNpcMode(page, id, mode);
        crops[mode] = await captureWorldPatch(page, {
          sceneKey: 'Camp', x, y: camp.floor - 36, width: 86, height: 84,
        });
        await page.screenshot({ path: path.join(evidence, 'camp-' + id + '-' + mode + '.png') });
      }
    } finally {
      await page.evaluate(() => {
        window.__nekaApp.activeCampService = null;
        window.__nekaApp.game.scene.getScene('Camp').scene.resume();
      });
      await page.waitForFunction(() => window.__nekaApp.game.scene.isActive('Camp'));
    }
    assert.ok(changedPixels(crops.idle, crops.greet) > 8, id + ' greeting must change its rendered pixels');
    assert.ok(changedPixels(crops.greet, crops.service) > 8, id + ' service action must change its rendered pixels');
    report.scenarios.push(id + ' distinct idle, greeting and service pixels');
  }
  await openCampService(page, 'loren');
  await page.getByRole('button', { name: '出征' }).click();
  await page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition'
    && window.__nekaFormal.snapshot().phase === 'combat' && window.__nekaFormal.snapshot().player.grounded);
  const inspectExpeditionLayout = () => page.evaluate(() => {
    const bounds = selector => {
      const { top, bottom, left, right } = document.querySelector(selector).getBoundingClientRect();
      return { top, bottom, left, right };
    };
    const pauseButton = document.getElementById('pause-button');
    const pauseRect = pauseButton.getBoundingClientRect();
    const pauseCenter = document.elementFromPoint(
      pauseRect.left + pauseRect.width / 2, pauseRect.top + pauseRect.height / 2);
    const abandonButton = document.getElementById('abandon-button');
    const abandonRect = abandonButton.getBoundingClientRect();
    const abandonCenter = document.elementFromPoint(
      abandonRect.left + abandonRect.width / 2, abandonRect.top + abandonRect.height / 2);
    return {
      heading: bounds('.scene-heading'),
      fieldPanel: bounds('#field-panel'),
      fieldPanelVisible: !document.querySelector('#field-panel').hidden,
      pauseReachable: !pauseButton.hidden && pauseCenter?.closest('button')?.id === 'pause-button',
      abandonVisible: abandonButton.getClientRects().length > 0,
      abandonReachable: abandonCenter?.closest('button')?.id === 'abandon-button',
    };
  });
  const expeditionLayouts = [];
  for (const viewport of [{ width: 1280, height: 720 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport);
    await nextPaint(page);
    const layout = { viewport, ...await inspectExpeditionLayout() };
    await page.screenshot({ path: path.join(evidence,
      'expedition-layout-' + viewport.width + 'x' + viewport.height + '.png') });
    report.expeditionLayoutDiagnostics ??= [];
    report.expeditionLayoutDiagnostics.push(layout);
    assert.equal(layout.fieldPanelVisible, false,
      'persistent expedition status stays in the bottom HUD during combat at '
        + viewport.width + '×' + viewport.height);
    assert.equal(layout.pauseReachable, true,
      'pause control must remain clickable at ' + viewport.width + '×' + viewport.height);
    assert.equal(layout.abandonVisible, false,
      'abandon must stay inside the paused menu at ' + viewport.width + '×' + viewport.height);
    await page.locator('#pause-button').click();
    await page.waitForFunction(() => window.__nekaFormal.snapshot().paused === true);
    const pausedLayout = await inspectExpeditionLayout();
    assert.equal(pausedLayout.abandonVisible, true,
      'abandon must appear in the paused menu at ' + viewport.width + '×' + viewport.height);
    assert.equal(pausedLayout.abandonReachable, true,
      'abandon control must remain clickable at ' + viewport.width + '×' + viewport.height);
    await page.locator('#resume-button').click();
    await page.waitForFunction(() => window.__nekaFormal.snapshot().paused === false);
    layout.pausedAbandonReachable = pausedLayout.abandonReachable;
    expeditionLayouts.push(layout);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await nextPaint(page);
  report.expeditionLayouts = expeditionLayouts;
  report.scenarios.push('expedition pause stays clickable while abandon is confined to the paused menu at 1280×720 and 844×390');
  await page.screenshot({ path: path.join(evidence, 'expedition-enemies.png') });

  await page.waitForFunction(() => window.__nekaFormal.snapshot().combat.kind === 'idle'
    && window.__nekaFormal.snapshot().enemy.encounterStarted === false);
  await installActionObserver(page);
  const bladeIdle = await sampleActionPhase(page,
    { kind: 'idle', frame: 0 }, 'player-blade-idle.png');
  report.bladeInputActions = {};
  for (const [key, kind, frames] of [
    ['j', 'light1', [
      ['windup-early', 2, false],
      ['windup-ready', 4, false],
      ['strike-early', 5, true],
      ['strike-mid', 6, true],
      ['strike-late', 7, true],
      ['recovery-early', 8, false],
      ['recovery-mid', 12, false],
    ]],
    ['k', 'heavy', heavySamples],
  ]) {
    const { stages, renderedPixelChanges, end } = await captureKeyboardAttack(page, bladeIdle,
      { weapon: 'blade', kind, key, frames, saveCrop: kind === 'heavy' });
    assert.equal(end.shots.length, 0, 'blade attacks do not launch arrows');
    report.bladeInputActions[kind] = {
      key: key.toUpperCase(),
      ...Object.fromEntries(Object.entries(stages).map(([stage, sample]) => [stage, actionStage(sample)])),
      endedAt: end.tick,
      renderedPixelChanges,
    };
    if (kind === 'heavy') {
      report.bladeInputActions.heavy.trajectory = await verifyHeavyTrajectory(page, stages,
        'player-blade-heavy-right-contact-sheet.png');
      report.scenarios.push('actual K input renders nine heavy body keyframes across real wind-up, strike, and recovery frames');
    }
  }
  await page.keyboard.down('ArrowLeft');
  const leftIdle = await sampleActionPhase(page,
    { kind: 'idle', frame: 0 }, 'player-blade-left-idle.png');
  await page.keyboard.up('ArrowLeft');
  assert.equal(leftIdle.facing, -1, 'real movement selects the left-facing heavy profile');
  const leftHeavy = await captureKeyboardAttack(page, leftIdle, {
    weapon: 'blade', kind: 'heavy', key: 'k', frames: heavySamples, saveCrop: true,
    filePrefix: 'player-blade-left-k',
  });
  report.bladeInputActions.heavyLeft = await verifyHeavyTrajectory(page, leftHeavy.stages,
    'player-blade-heavy-left-contact-sheet.png');
  report.scenarios.push('real left and right K inputs raise the blade overhead, cut down and recover with the trail fixed to its tip');
  await page.keyboard.down('ArrowRight');
  await sampleActionPhase(page, { kind: 'idle', frame: 0 }, 'player-blade-combo-ready.png');
  await page.keyboard.up('ArrowRight');
  const comboStart = await sampleActionPhase(page,
    { kind: 'light1', frame: 10, active: false }, 'player-blade-light2-combo-start.png', 'j');
  const comboQueued = await sampleActionPhase(page,
    { kind: 'light1', frame: 11, active: false }, 'player-blade-light2-combo-queued.png', 'j');
  assert.equal(comboQueued.action.id, comboStart.action.id,
    'the second input must queue the combo during the first attack');
  assert.equal(comboQueued.tick - comboStart.tick, 1,
    'the combo input must land on the next real simulation tick');
  const light2Frames = [];
  let previousLight2;
  for (const [index, frame] of [5, 6, 7, 8, 9].entries()) {
    const sample = await sampleActionPhase(page, {
      kind: 'light2', frame,
      active: frame >= blade.moves.light2.start
        && frame < blade.moves.light2.start + blade.moves.light2.active,
    }, 'player-blade-light2-' + ['windup', 'strike-early', 'strike-mid', 'strike-late', 'recovery'][index] + '.png',
    undefined, true);
    if (previousLight2) {
      assert.equal(sample.action.id, previousLight2.action.id, 'all second-hit samples must be the same combo');
      assert.equal(sample.tick - previousLight2.tick, sample.action.frame - previousLight2.action.frame,
        'second-hit screenshots must show consecutive simulation ticks');
      assert.ok(changedPixels(previousLight2.pixels, sample.pixels) > 8,
        'each real second-hit stage must change the rendered pose');
    }
    light2Frames.push(sample);
    previousLight2 = sample;
  }
  const light2StrikeTipY = light2Frames.slice(1, 4).map(sample => sample.weaponGeometry.tip[1]);
  assert.ok(light2StrikeTipY.every((value, index) => index === 0 || value > light2StrikeTipY[index - 1]),
    'the real J-J second cut descends on each of its three active ticks');
  report.bladeInputActions.light2 = {
    key: 'J, J',
    comboQueuedAtFrame: comboQueued.action.frame,
    windup: actionStage(light2Frames[0]),
    strikeEarly: actionStage(light2Frames[1]),
    strikeMid: actionStage(light2Frames[2]),
    strikeLate: actionStage(light2Frames[3]),
    recovery: actionStage(light2Frames[4]),
    strikeTipY: light2StrikeTipY,
    renderedPixelChanges: Object.fromEntries(light2Frames.slice(1).map((sample, index) => {
      const previous = light2Frames[index];
      return ['frame' + previous.action.frame + 'To' + sample.action.frame,
        changedPixels(previous.pixels, sample.pixels)];
    })),
  };
  report.scenarios.push('actual queued J input animates all three active light-two body poses on consecutive ticks');
  report.scenarios.push('the real three-tick light-two slash descends through its visible blade path');

  const dodgeFrames = [0, 3, 6, 9, 13, 17];
  const dodgeSamples = [];
  let previousDodge;
  await page.keyboard.down('ArrowLeft');
  try {
    for (const [index, frame] of dodgeFrames.entries()) {
      const sample = await sampleActionPhase(page,
        { kind: 'dodge', frame, active: frame < 10 },
        'player-blade-dodge-frame-' + frame + '.png',
        index === 0 ? 'Shift' : undefined, true, true);
      assert.equal(sample.bodyFrame, Math.min(5, Math.floor(frame / 3)),
        'the real dodge frame selects its authored body pose');
      assert.equal(sample.action.direction, -1, 'the real Shift dodge locks its initial direction');
      assert.equal(sample.facing, -1, 'the player facing stays locked during the dodge');
      assert.equal(sample.action.invulnerable, frame < 10,
        'the real Shift dodge keeps the existing ten-tick protection window');
      if (previousDodge) {
        assert.equal(sample.action.id, previousDodge.action.id,
          'all dodge samples come from one real Shift input');
        assert.equal(sample.tick - previousDodge.tick,
          sample.action.frame - previousDodge.action.frame,
          'dodge samples follow consecutive simulation ticks');
        assert.ok(sample.x <= previousDodge.x,
          'reversing input cannot reverse the locked dodge movement');
        assert.ok(changedPixels(previousDodge.pixels, sample.pixels) > 8,
          'each sampled dodge pose changes rendered pixels');
      }
      dodgeSamples.push(sample);
      previousDodge = sample;
      if (index === 0) {
        await page.keyboard.up('ArrowLeft');
        await page.keyboard.down('ArrowRight');
      }
    }
  } finally {
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.up('ArrowRight');
  }
  await writeContactSheet(page, dodgeSamples.map((sample, index) => ({
    image: sample.cropImage,
    label: 'frame ' + sample.action.frame + (sample.action.invulnerable ? ' · invulnerable' : ' · recovery'),
  })), path.join(evidence, 'player-blade-dodge-contact-sheet.png'));
  report.bladeInputActions.dodge = {
    key: 'SHIFT',
    inputDirection: 'left, then reversed to right while the action remained locked',
    sampledFrames: dodgeSamples.map(sample => ({
      ...actionStage(sample),
      direction: sample.action.direction,
      facing: sample.facing,
      bodyFrame: sample.bodyFrame,
      invulnerable: sample.action.invulnerable,
      playerX: sample.x,
    })),
    renderedPixelChanges: Object.fromEntries(dodgeSamples.slice(1).map((sample, index) => [
      'frame' + dodgeSamples[index].action.frame + 'To' + sample.action.frame,
      changedPixels(dodgeSamples[index].pixels, sample.pixels),
    ])),
    contactSheet: 'player-blade-dodge-contact-sheet.png',
  };
  report.scenarios.push('actual Shift input renders six locked-direction dodge poses without extending invulnerability');

  await restoreActionObserver(page);
  report.scenarios.push('actual J and K inputs trigger blade wind-up, active and recovery poses on the formal canvas');

  const bowSave = createInitialSave();
  bowSave.profile.discoveredWeapons.push('bow');
  bowSave.profile.unlockedStartingWeapons.push('bow');
  bowContext = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await bowContext.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
    { key: SAVE_KEY, save: bowSave });
  const bowPage = await bowContext.newPage();
  bowPage.setDefaultTimeout(8000);
  bowPage.on('pageerror', error => errors.push(error.message));
  bowPage.on('console', message => {
    if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text());
  });
  bowPage.on('requestfailed', request => {
    if (!request.url().endsWith('/favicon.ico')) errors.push(request.url());
  });
  await bowPage.goto(started.url);
  await bowPage.waitForFunction(() => window.__nekaFormal?.ready
    && window.__nekaFormal.snapshot().scene === 'Camp' && window.__nekaFormal.snapshot().error === null);
  await openCampService(bowPage, 'loren');
  await bowPage.locator('input[name="weapon"][value="bow"]').check();
  await bowPage.getByRole('button', { name: '出征' }).click();
  await bowPage.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition'
    && window.__nekaFormal.snapshot().weaponId === 'bow'
    && window.__nekaFormal.snapshot().player.grounded);
  await bowPage.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.pointerAim = null;
    scene.actions.facing = -1;
  });
  await bowPage.waitForFunction(() => window.__nekaApp.game.scene.getScene('Expedition').actions.facing === -1);
  await installActionObserver(bowPage);
  const bowIdle = await sampleActionPhase(bowPage,
    { kind: 'idle', frame: 0 }, 'player-bow-idle.png');
  const { stages, stages: { pull, release, recovery }, renderedPixelChanges, end } = await captureKeyboardAttack(bowPage, bowIdle,
    {
      weapon: 'bow', kind: 'heavy', key: 'k',
      frames: [
        ['draw-early', 0, false], ['draw-ready', 7, false], ['draw-full', 14, false],
        ['brace', 21, false], ['pull', 29, false], ['release', 30, true],
        ['recovery', 36, false], ['recovery-mid', 42, false], ['recovery-late', 49, false],
      ],
      saveCrop: true,
    });
  assert.equal(pull.projectileCount, 0, 'no arrow exists on the last wind-up tick');
  assert.deepEqual(pull.shots, [], 'the bow does not fire before the release frame');
  assert.equal(release.projectileCount, 1, 'one real arrow exists on the release tick');
  assert.equal(release.shots.length, 1, 'the bow release emits one projectile event');
  const [shot] = release.shots;
  assert.equal(shot.attackId, 'player-action:' + release.action.id);
  assert.equal(shot.tick, release.tick, 'the projectile event tick must match the release tick');
  assert.deepEqual(end.shots, [shot], 'the bow action must not fire a second time during recovery');
  const bowKeyframeSamples = [
    ['draw-early', 0], ['draw-ready', 7], ['draw-full', 14], ['brace', 21],
    ['pull', 29], ['release', 30], ['recovery', 36], ['recovery-mid', 42], ['recovery-late', 49],
  ].map(([stage, frame]) => ({
    stage, frame, bodyFrame: stages[stage].bodyFrame,
    pixelsChanged: Object.entries(renderedPixelChanges)
      .find(([key]) => key.endsWith('To' + stage[0].toUpperCase() + stage.slice(1)))?.[1] ?? null,
  }));
  assert.deepEqual([...new Set(bowKeyframeSamples.map(sample => sample.bodyFrame))],
    [0, 1, 2, 3, 4, 5, 6, 7], 'the live rendered pose traverses all eight bow heavy keyframes');
  await restoreActionObserver(bowPage);
  report.bowInputAction = {
    weapon: 'bow', key: 'K', facing: -1, saveFixture: 'ordinary starting bow already unlocked',
    pull: { ...actionStage(pull), projectileCount: pull.projectileCount },
    release: {
      ...actionStage(release), fireProjectile: release.action.fireProjectile, projectileEvent: shot,
      projectileCount: release.projectileCount,
    },
    recovery: actionStage(recovery),
    endedAt: end.tick,
    projectileEventsAfterRecovery: end.shots.length,
    renderedKeyframes: bowKeyframeSamples,
    renderedPixelChanges,
  };
  assert.equal(bowIdle.facing, -1, 'the animation run exercises the reverse-facing bow profile');
  assert.deepEqual([...new Set(report.bowInputAction.renderedKeyframes.map(frame => frame.bodyFrame))],
    [0, 1, 2, 3, 4, 5, 6, 7], 'the real heavy draw and recovery visit all eight bow body keyframes');
  report.scenarios.push('actual left-facing K bow input renders all eight draw/recovery poses and fires once on its launch frame');
  await bowContext.close();
  bowContext = null;

  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().enemy.encounterStarted);
  await page.keyboard.up('ArrowRight');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().combatEvents.some(event => event.type === 'player_hit'));
  const actualHit = await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const snapshot = window.__nekaFormal.snapshot();
    return {
      action: scene.lastAction?.kind,
      direction: scene.playerHitDirection,
      flashActive: scene.playerTintUntil > scene.metrics.simulationTicks,
      tick: snapshot.simulationTicks,
      playerX: scene.player.body.center.x,
      playerBottom: scene.player.body.bottom,
      event: snapshot.combatEvents.find(event => event.type === 'player_hit'),
      guard: snapshot.playerCombat.guard,
    };
  });
  assert.equal(actualHit.action, 'hurt', 'a real enemy hit enters the hurt action');
  assert.notEqual(actualHit.direction, 0, 'the incoming hit carries a recoil direction');
  assert.equal(actualHit.flashActive, true, 'the real hit activates the brief flash');
  assert.equal(actualHit.guard, 1, 'the sampled hit is nonlethal');
  await page.screenshot({ path: path.join(evidence, 'player-real-hit.png') });
  const hurtPixels = await captureWorldPatch(page, {
    sceneKey: 'Expedition', x: actualHit.playerX, y: actualHit.playerBottom - 42, width: 90, height: 84,
  });
  await page.waitForFunction(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const snapshot = window.__nekaFormal.snapshot();
    return snapshot.combat.kind === 'idle' && Math.abs(snapshot.player.velocityX) < 0.5
      && scene.metrics.simulationTicks >= scene.playerTintUntil;
  });
  const idleReference = await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return { x: scene.player.body.center.x, bottom: scene.player.body.bottom };
  });
  const idlePixels = await captureWorldPatch(page, {
    sceneKey: 'Expedition', x: idleReference.x, y: idleReference.bottom - 42, width: 90, height: 84,
  });
  const hurtPixelChanges = changedPixels(hurtPixels, idlePixels);
  assert.ok(hurtPixelChanges > 8, 'the real hurt pose and flash change rendered player pixels');
  report.actualHit = {
    attackId: actualHit.event.attackId, enemyId: actualHit.event.enemyId, tick: actualHit.event.tick,
    direction: actualHit.direction, guardAfterHit: actualHit.guard, hurtPixelChanges,
  };
  report.scenarios.push('real incoming hit renders hurt recoil and hit flash');

  const hitTick = actualHit.event.tick;
  await page.waitForFunction(tick => window.__nekaFormal.snapshot().simulationTicks >= tick + 46, hitTick);
  await page.waitForFunction(() => window.__nekaFormal.snapshot().playerCombat.dead, undefined, { timeout: 20000 });
  const actualDown = await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return {
      downed: window.__nekaFormal.snapshot().playerCombat.dead,
      action: scene.lastAction?.kind,
      reviveReadyTick: scene.retryReadyTick,
      tick: scene.metrics.simulationTicks,
    };
  });
  assert.equal(actualDown.downed, true);
  await page.screenshot({ path: path.join(evidence, 'player-real-downed.png') });
  await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.downedOverlay.setVisible(false);
    scene.downedText.setVisible(false);
  });
  await page.screenshot({ path: path.join(evidence, 'player-real-downed-pose.png') });
  await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.downedOverlay.setVisible(true);
    scene.downedText.setVisible(true);
  });
  await page.waitForFunction(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    return scene.metrics.simulationTicks >= scene.retryReadyTick;
  });
  await page.keyboard.press('r');
  await page.waitForFunction(() => {
    const snapshot = window.__nekaFormal.snapshot();
    return snapshot.playerCombat.dead === false && snapshot.reviveCount === 1;
  });
  const actualRevive = await page.evaluate(() => ({
    reviveCount: window.__nekaFormal.snapshot().reviveCount,
    downed: window.__nekaFormal.snapshot().playerCombat.dead,
  }));
  assert.equal(actualRevive.reviveCount, 1);
  assert.equal(actualRevive.downed, false);
  await page.screenshot({ path: path.join(evidence, 'player-real-revive.png') });
  report.scenarios.push('real down and retry return the player to the normal action state');

  const enemyTypes = ['pursuer', 'crossbowman', 'shieldbearer', 'thornlancer'];
  const enemyCrops = {};
  const enemyPoint = { x: 430, y: 454 };
  for (const typeId of enemyTypes) {
    const definition = getEnemyDefinition(typeId);
    const state = createEnemyEncounter('pursuer-a', typeId, enemyPoint);
    state.phase = 'telegraph';
    state.phaseTick = Math.floor(definition.telegraphTicks / 2);
    state.direction = 1;
    await page.evaluate(({ typeId, definition, state }) => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      const enemy = scene.enemies[0];
      enemy.typeId = typeId;
      enemy.definition = definition;
      enemy.state = state;
      enemy.combat = { ...enemy.combat, health: definition.health, alive: true,
        shielded: definition.shielded === true, shieldBrokenUntil: 0 };
      scene.encounterStarted = true;
      scene.drawEnemy();
    }, { typeId, definition, state });
    enemyCrops[typeId] = await captureWorldPatch(page, {
      sceneKey: 'Expedition', ...enemyPoint, width: 90, height: 78,
    });
    await page.screenshot({ path: path.join(evidence, 'enemy-' + typeId + '.png') });
  }
  const uniqueEnemies = new Set(Object.values(enemyCrops).map(crop => crop.join(',')));
  assert.equal(uniqueEnemies.size, enemyTypes.length, 'each enemy role must render a distinct silhouette');
  report.scenarios.push('four enemy roles render distinct silhouettes and equipment');

  const defeatPoint = { x: 430, y: enemyPoint.y };
  const defeatBackup = await page.evaluate(point => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const enemy = scene.enemies[0];
    const other = scene.enemies[1];
    const tick = scene.tick;
    scene.tick = () => {};
    window.__restoreEnemyVisualTick = () => {
      scene.tick = tick;
      delete window.__restoreEnemyVisualTick;
    };
    const backup = {
      typeId: enemy.typeId,
      definition: enemy.definition,
      minX: enemy.minX,
      maxX: enemy.maxX,
      state: { ...enemy.state },
      combat: { ...enemy.combat },
      hitUntil: enemy.hitUntil,
      hitSourceSide: enemy.hitSourceSide,
      hitEffectTick: enemy.hitEffectTick,
      defeatedAt: enemy.defeatedAt,
      other: { minX: other.minX, maxX: other.maxX, state: { ...other.state } },
    };
    enemy.minX = point.x;
    enemy.maxX = point.x;
    enemy.state = { ...enemy.state, x: point.x, y: point.y, direction: 1, phase: 'approach' };
    other.minX = 700;
    other.maxX = 700;
    other.state = { ...other.state, x: 700 };
    enemy.combat = { ...enemy.combat, health: 3, alive: true, resolvedAttackIds: [] };
    const frontOutcome = scene.applyEnemyHit(enemy, 'visual-contact-front', 'light1', true, 0, true);
    scene.drawEnemy();
    return { ...backup, frontOutcome };
  }, defeatPoint);
  assert.equal(defeatBackup.frontOutcome, 'hit',
    'the forward-facing impact is produced by the combat resolver');
  const frontHit = await captureWorldPatch(page, {
    sceneKey: 'Expedition', x: defeatPoint.x, y: defeatPoint.y, width: 72, height: 56,
  });
  const rearOutcome = await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const enemy = scene.enemies[0];
    enemy.combat = { ...enemy.combat, health: 3, alive: true, resolvedAttackIds: [] };
    const outcome = scene.applyEnemyHit(enemy, 'visual-contact-rear', 'light1', false, 0, true);
    scene.drawEnemy();
    return outcome;
  });
  assert.equal(rearOutcome, 'hit', 'the rear impact is produced by the combat resolver');
  const rearHit = await captureWorldPatch(page, {
    sceneKey: 'Expedition', x: defeatPoint.x, y: defeatPoint.y, width: 72, height: 56,
  });
  assert.ok(changedPixels(frontHit, rearHit) > 8,
    'contact spark and recoil change with the real attack source side');

  const killOutcome = await page.evaluate(() => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const enemy = scene.enemies[0];
    enemy.combat = { ...enemy.combat, health: 1, alive: true, resolvedAttackIds: [] };
    const outcome = scene.applyEnemyHit(enemy, 'visual-contact-kill', 'heavy', true, 0, true);
    scene.drawEnemy();
    return {
      outcome,
      health: enemy.combat.health,
      alive: enemy.combat.alive,
      defeatedAt: enemy.defeatedAt,
      hitEffectTick: enemy.hitEffectTick,
      direction: enemy.state.direction,
      hitSourceSide: enemy.hitSourceSide,
      phase: enemy.state.phase,
      event: scene.combatEvents.find(event => event.attackId === 'visual-contact-kill'),
    };
  });
  assert.equal(killOutcome.outcome, 'killed');
  assert.equal(killOutcome.health, 0, 'the actual lethal resolver result is zero health');
  assert.equal(killOutcome.alive, false, 'logic death remains immediate');
  assert.equal(killOutcome.defeatedAt, killOutcome.hitEffectTick,
    'the contact and defeat visuals start on the resolver tick');
  assert.equal(killOutcome.phase, 'dead');
  assert.equal(killOutcome.event?.type, 'enemy_hit', 'the kill cue is backed by the real combat event');
  assert.equal(killOutcome.hitSourceSide, killOutcome.direction,
    'this resolver fixture kills from the front of the facing enemy');
  const defeatStart = await captureWorldPatch(page, {
    sceneKey: 'Expedition', x: defeatPoint.x, y: defeatPoint.y, width: 72, height: 56,
    saveAs: path.join(evidence, 'enemy-defeat-start-target.png'), includeImage: true,
  });
  await page.screenshot({ path: path.join(evidence, 'enemy-defeat-start.png') });
  const defeatFrames = new Map([[0, defeatStart]]);
  for (const age of [7, 8, 13, 17, 18, 24]) {
    await page.evaluate(age => {
      const scene = window.__nekaApp.game.scene.getScene('Expedition');
      scene.enemies[0].defeatedAt = scene.metrics.simulationTicks - age;
      scene.drawEnemy();
    }, age);
    const name = age === 8 ? 'collapse' : age === 24 ? 'finished' : 'age-' + age;
    defeatFrames.set(age, await captureWorldPatch(page, {
      sceneKey: 'Expedition', x: defeatPoint.x, y: defeatPoint.y, width: 72, height: 56,
      saveAs: path.join(evidence, 'enemy-defeat-' + name + '-target.png'), includeImage: true,
    }));
    if (age === 8 || age === 24) {
      await page.screenshot({ path: path.join(evidence, 'enemy-defeat-' + name + '.png') });
    }
  }
  const defeatCollapse = defeatFrames.get(8).pixels;
  const defeatFinished = defeatFrames.get(24).pixels;
  const pixelDistance = (left, right) => left.reduce((sum, channel, index) =>
    sum + (index % 4 === 3 ? 0 : Math.abs(channel - right[index])), 0);
  const defeatContrastByAge = Object.fromEntries([7, 8, 13, 17, 18].map(age =>
    [age, pixelDistance(defeatFrames.get(age).pixels, defeatFinished)]));
  assert.ok(changedPixels(defeatStart.pixels, defeatCollapse) > 8,
    'the confirmed kill presentation collapses at the target position');
  assert.equal(pixelDistance(defeatFrames.get(7).pixels, defeatCollapse), 0,
    'the settled body holds its full rendered contrast through tick eight');
  assert.ok(defeatContrastByAge[8] > defeatContrastByAge[13] * 1.25,
    'the held body is visibly stronger than its later fade against the same background');
  assert.ok(defeatContrastByAge[13] > defeatContrastByAge[17] * 1.5,
    'the remaining body fades toward the background before expiry');
  assert.equal(defeatContrastByAge[18], 0, 'tick eighteen already matches the cleared background');
  await writeContactSheet(page, [...defeatFrames].map(([age, frame]) => ({
    label: 'age ' + age, image: frame.image,
  })), path.join(evidence, 'enemy-defeat-contact-sheet.png'));
  await page.evaluate(backup => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    const { other, frontOutcome, ...enemyBackup } = backup;
    Object.assign(scene.enemies[0], enemyBackup);
    Object.assign(scene.enemies[1], other);
    window.__restoreEnemyVisualTick?.();
    scene.drawEnemy();
  }, defeatBackup);
  assert.ok(changedPixels(defeatCollapse, defeatFinished) > 8,
    'the collapsed enemy fades completely after its short visual lifetime');
  report.enemyVisualFeedback = {
    fixture: 'combat resolver; not an end-to-end keyboard kill route',
    frontOutcome: defeatBackup.frontOutcome,
    rearOutcome,
    killOutcome: killOutcome.outcome,
    healthAfterKill: killOutcome.health,
    aliveAfterKill: killOutcome.alive,
    event: killOutcome.event.type,
    direction: killOutcome.direction,
    hitSourceSide: killOutcome.hitSourceSide,
    contrastAgainstClearedBackground: defeatContrastByAge,
  };
  report.scenarios.push('resolver fixture: source-side contacts, settled defeat hold, late fade and tick-eighteen cleanup');

  const pursuer = createEnemyEncounter('pursuer-a', 'pursuer', enemyPoint);
  const pursuerDefinition = getEnemyDefinition('pursuer');
  pursuer.phase = 'approach';
  await page.evaluate(({ state, definition }) => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.enemies[0].typeId = 'pursuer';
    scene.enemies[0].definition = definition;
    scene.enemies[0].state = state;
    scene.encounterStarted = true;
    scene.drawEnemy();
  }, { state: pursuer, definition: pursuerDefinition });
  const approachingEnemy = await captureWorldPatch(page, {
    sceneKey: 'Expedition', ...enemyPoint, width: 90, height: 78,
  });
  pursuer.phase = 'active';
  await page.evaluate(state => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.enemies[0].state = state;
    scene.drawEnemy();
  }, pursuer);
  const strikingEnemy = await captureWorldPatch(page, {
    sceneKey: 'Expedition', ...enemyPoint, width: 90, height: 78,
  });
  assert.ok(changedPixels(approachingEnemy, strikingEnemy) > 8,
    'enemy approach and strike phases must change rendered pixels');
  report.scenarios.push('enemy approach and strike phases render differently');

  const guardian = createGuardianEncounter('guardian', { x: 700, y: 422 });
  guardian.moveId = 'stoneSlash';
  guardian.phase = 'telegraph';
  guardian.phaseTick = 18;
  guardian.lockedTarget = { x: 500, y: 422 };
  await page.evaluate(state => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.roomNumber = 4;
    scene.guardian = state;
    scene.guardianLabel.setVisible(true);
    scene.drawEnemy();
  }, guardian);
  const guardianTelegraph = await captureWorldPatch(page, {
    sceneKey: 'Expedition', x: guardian.x, y: guardian.y - 20, width: 108, height: 100,
  });
  await page.screenshot({ path: path.join(evidence, 'guardian-telegraph.png') });
  guardian.phase = 'active';
  guardian.phaseTick = 1;
  await page.evaluate(state => {
    const scene = window.__nekaApp.game.scene.getScene('Expedition');
    scene.guardian = state;
    scene.drawEnemy();
  }, guardian);
  const guardianStrike = await captureWorldPatch(page, {
    sceneKey: 'Expedition', x: guardian.x, y: guardian.y - 20, width: 108, height: 100,
  });
  await page.screenshot({ path: path.join(evidence, 'guardian-strike.png') });
  assert.ok(changedPixels(guardianTelegraph, guardianStrike) > 8,
    'Guardian telegraph and strike must change rendered pixels');
  report.scenarios.push('Guardian telegraph and strike render differently');

  assert.deepEqual(errors, [], 'animation scenarios must not produce browser errors');
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.failure = { message: error.message, stack: error.stack };
  throw error;
} finally {
  report.finishedAt = new Date().toISOString();
  await writeFile(path.join(evidence, 'acceptance.json'), JSON.stringify(report, null, 2));
  if (context) await context.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  if (server) await stopServer(server).catch(() => {});
}

console.log('Formal character animation browser acceptance ' + (report.passed ? 'passed' : 'failed') + '.');
console.log('Evidence: ' + path.relative(root, evidence));
