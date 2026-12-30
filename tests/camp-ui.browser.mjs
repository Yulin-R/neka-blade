import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createInitialSave } from '../src/domain/progression.js';
import { SAVE_KEY } from '../src/domain/save-store.js';
import { approachCampNpc, closeCampService, openCampService } from './helpers/camp-service.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidence = path.resolve(root, process.env.NEKA_EVIDENCE_ROOT ?? 'evidence/dev-loop-20261212', 'camp-ui');
const errors = [];
const contexts = new Set();
const report = {
  suite: 'Camp map geometry, walkability, NPC services and camera reach',
  startedAt: new Date().toISOString(),
  scenarios: [],
  errors,
  contract: 'Camp is 1536x576 with a continuous y=448 road, NPCs at x=160/450/1100/1400, player start at x=760 beside the campfire at x=700, and the deer-path arch at x=1500. A/D reaches each endpoint without jumping; a fresh E press opens only a nearby NPC service.',
};

async function startServer() {
  const probe = createServer();
  await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(0, '127.0.0.1', resolve); });
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: root, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  const url = 'http://127.0.0.1:' + port;
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (output.includes(url)) return { child, url };
    if (child.exitCode !== null) throw new Error('Camp UI server failed: ' + output);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  child.kill();
  throw new Error('Camp UI server did not start: ' + output);
}

async function stopServer(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  await new Promise(resolve => child.once('exit', resolve));
}

async function openBrowserPage(browser, url, viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  contexts.add(context);
  await context.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)),
    { key: SAVE_KEY, save: createInitialSave() });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text());
  });
  page.on('requestfailed', request => {
    if (!request.url().endsWith('/favicon.ico')) errors.push(request.url());
  });
  page.on('response', response => {
    if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) errors.push(response.status() + ' ' + response.url());
  });
  const response = await page.goto(url);
  assert.equal(response.status(), 200);
  await page.waitForFunction(() => window.__nekaFormal?.ready
    && window.__nekaFormal.snapshot().scene === 'Camp' && window.__nekaFormal.snapshot().error === null);
  return { context, page };
}

async function waitForViewportLayout(page) {
  await page.waitForFunction(() => {
    const canvas = document.querySelector('#game canvas');
    const game = document.querySelector('#game');
    const hud = document.querySelector('#hud-strip');
    if (!canvas || !game || !hud) return false;
    const canvasBounds = canvas.getBoundingClientRect();
    const gameBounds = game.getBoundingClientRect();
    const hudBounds = hud.getBoundingClientRect();
    return Math.abs(canvasBounds.x - gameBounds.x) <= 1
      && Math.abs(canvasBounds.y - gameBounds.y) <= 1
      && Math.abs(canvasBounds.width - gameBounds.width) <= 1
      && Math.abs(canvasBounds.height - gameBounds.height) <= 1
      && Math.abs(hudBounds.y - canvasBounds.bottom) <= 1;
  });
}

async function assertViewport(page, width, height, screenshot) {
  await waitForViewportLayout(page);
  const boxes = await page.evaluate(() => {
    const canvas = document.querySelector('#game canvas').getBoundingClientRect();
    const world = document.querySelector('#game').getBoundingClientRect();
    const hud = document.querySelector('#hud-strip').getBoundingClientRect();
    return {
      canvas: { x: canvas.x, y: canvas.y, width: canvas.width, height: canvas.height },
      canvasPixels: { width: document.querySelector('#game canvas').width, height: document.querySelector('#game canvas').height },
      world: { x: world.x, y: world.y, width: world.width, height: world.height },
      hud: { x: hud.x, y: hud.y, width: hud.width, height: hud.height },
      document: {
        width: document.documentElement.scrollWidth,
        height: document.documentElement.scrollHeight,
        scrollX,
        scrollY,
      },
      viewport: { width: innerWidth, height: innerHeight },
    };
  });
  assert.deepEqual(boxes.viewport, { width, height });
  assert.ok(Math.abs(boxes.canvas.x - boxes.world.x) <= 1
    && Math.abs(boxes.canvas.y - boxes.world.y) <= 1
    && Math.abs(boxes.canvas.width - boxes.world.width) <= 1
    && Math.abs(boxes.canvas.height - boxes.world.height) <= 1,
  'the Phaser canvas covers the game area: ' + JSON.stringify(boxes));
  assert.ok(Math.abs(boxes.hud.y - (boxes.canvas.y + boxes.canvas.height)) <= 1,
    'the HUD sits directly beneath the canvas: ' + JSON.stringify(boxes));
  assert.equal(Math.round(boxes.hud.y + boxes.hud.height), height, 'the HUD reaches the bottom of the browser');
  assert.ok(boxes.document.width <= width + 1 && boxes.document.height <= height + 1
    && boxes.document.scrollX === 0 && boxes.document.scrollY === 0,
  'the game page has no horizontal or vertical scrolling: ' + JSON.stringify(boxes));
  assert.ok(boxes.canvasPixels.width > 0 && boxes.canvasPixels.height > 0,
    'the Phaser canvas has a non-empty backing store: ' + JSON.stringify(boxes));
  await page.screenshot({ path: path.join(evidence, screenshot), fullPage: false });
  return boxes;
}

async function walkCampToX(page, targetX) {
  const currentX = (await page.evaluate(() => window.__nekaFormal.snapshot())).player.x;
  const direction = targetX > currentX ? 'ArrowRight' : 'ArrowLeft';
  await page.keyboard.down(direction);
  try {
    await page.waitForFunction(({ target, key }) => {
      const x = window.__nekaFormal.snapshot().player.x;
      return key === 'ArrowRight' ? x >= target : x <= target;
    }, { target: targetX, key: direction }, { timeout: 12_000 });
  } finally {
    await page.keyboard.up(direction);
  }
  return (await page.evaluate(() => window.__nekaFormal.snapshot())).player.x;
}

async function waitForCampCameraEdge(page, edge) {
  await page.waitForFunction(targetEdge => {
    const scene = window.__nekaApp.game.scene.getScene('Camp');
    const view = scene.cameras.main.worldView;
    return targetEdge === 'left' ? Math.abs(view.x) < 1 : Math.abs(view.right - 1536) < 1;
  }, edge);
}

async function assertNpcPointerMapping(page, serviceId) {
  await page.evaluate(() => {
    window.__campUiCameraSample = null;
    window.__campUiCameraStableFrames = 0;
  });
  await page.waitForFunction(() => {
    const scene = window.__nekaApp.game.scene.getScene('Camp');
    const camera = scene.cameras.main;
    const sample = [camera.scrollX, camera.scrollY, scene.player.x, scene.player.y];
    const previous = window.__campUiCameraSample;
    const stable = previous && sample.every((value, index) => Math.abs(value - previous[index]) < 0.1);
    window.__campUiCameraStableFrames = stable ? window.__campUiCameraStableFrames + 1 : 0;
    window.__campUiCameraSample = sample;
    return window.__campUiCameraStableFrames >= 3;
  });
  const target = await page.evaluate(id => {
    const game = window.__nekaApp.game;
    const scene = game.scene.getScene('Camp');
    const camera = scene.cameras.main;
    const npc = scene.getNpc(id);
    const canvas = game.canvas;
    const bounds = canvas.getBoundingClientRect();
    const screenX = camera.x + (npc.group.x - camera.worldView.x) * camera.zoom;
    const screenY = camera.y + (npc.group.y - 24 - camera.worldView.y) * camera.zoom;
    const playerScreenX = camera.x + (scene.player.x - camera.worldView.x) * camera.zoom;
    const playerScreenY = camera.y + (scene.player.y - 24 - camera.worldView.y) * camera.zoom;
    return {
      clientX: bounds.left + screenX * bounds.width / canvas.width,
      clientY: bounds.top + screenY * bounds.height / canvas.height,
      playerClientX: bounds.left + playerScreenX * bounds.width / canvas.width,
      playerClientY: bounds.top + playerScreenY * bounds.height / canvas.height,
      worldX: npc.group.x,
      worldY: npc.group.y - 24,
      canvas: { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom },
      camera: { scrollX: camera.scrollX, scrollY: camera.scrollY, zoom: camera.zoom },
    };
  }, serviceId);
  assert.ok(target.clientX > target.canvas.left && target.clientX < target.canvas.right
    && target.clientY > target.canvas.top && target.clientY < target.canvas.bottom,
  serviceId + ' remains inside the canvas before mapping the pointer: ' + JSON.stringify(target));
  assert.ok(target.playerClientX > target.canvas.left && target.playerClientX < target.canvas.right
    && target.playerClientY > target.canvas.top && target.playerClientY < target.canvas.bottom,
  'the camera keeps the player visible beside the nearby service NPC: ' + JSON.stringify(target));

  await page.mouse.move(target.clientX, target.clientY);
  await page.waitForFunction(({ worldX, worldY }) => {
    const pointer = window.__nekaApp.game.scene.getScene('Camp').input.activePointer;
    return Math.abs(pointer.worldX - worldX) < 2.5 && Math.abs(pointer.worldY - worldY) < 2.5;
  }, target);
  const mapped = await page.evaluate(() => {
    const pointer = window.__nekaApp.game.scene.getScene('Camp').input.activePointer;
    return { x: pointer.worldX, y: pointer.worldY };
  });
  assert.ok(Math.abs(mapped.x - target.worldX) < 2.5 && Math.abs(mapped.y - target.worldY) < 2.5,
    serviceId + ' mouse coordinates map through the camera to NPC world coordinates: '
      + JSON.stringify({ target, mapped }));
  assert.equal((await page.evaluate(() => window.__nekaFormal.snapshot())).activeCampService, null,
    'hovering an NPC does not replace the E-key service interaction');
  return { serviceId, camera: target.camera, expected: { x: target.worldX, y: target.worldY }, mapped };
}

async function assertServiceComposition(page, serviceId, screenshot) {
  const layout = await page.evaluate(id => {
    const dialogElement = document.querySelector('#service-window');
    const dialog = dialogElement.getBoundingClientRect();
    const style = getComputedStyle(dialogElement);
    return {
      dialog: { x: dialog.x, y: dialog.y, width: dialog.width, height: dialog.height, right: dialog.right, bottom: dialog.bottom },
      glass: { background: style.backgroundColor, backdropFilter: style.backdropFilter },
      viewport: { width: innerWidth, height: innerHeight },
    };
  }, serviceId);
  assert.ok(Math.abs(layout.dialog.x + layout.dialog.width / 2 - layout.viewport.width / 2) <= 1
    && Math.abs(layout.dialog.y + layout.dialog.height / 2 - layout.viewport.height / 2) <= 1,
  'the service window is centered in the viewport: ' + JSON.stringify(layout));
  assert.match(layout.glass.backdropFilter, /blur\(/,
    'the service window uses a frosted-glass blur: ' + JSON.stringify(layout.glass));
  assert.match(layout.glass.background, /,\s*0\.\d+\)/,
    'the service window background is translucent: ' + JSON.stringify(layout.glass));
  assert.ok(layout.dialog.width <= layout.viewport.width * 0.6,
    'the centered service window stays within its desktop width limit: ' + JSON.stringify(layout));
  await page.screenshot({ path: path.join(evidence, screenshot), fullPage: false });
  return layout;
}

async function run(browser, url) {
  const { context, page } = await openBrowserPage(browser, url, { width: 1280, height: 720 });
  try {
    const initialBytes = await page.evaluate(key => localStorage.getItem(key), SAVE_KEY);
    const initial = await page.evaluate(() => window.__nekaFormal.snapshot());
    assert.equal(initial.scene, 'Camp', 'a fresh start opens in the camp');
    assert.equal(initial.activeCampService, null);
    const map = await page.evaluate(() => {
      const scene = window.__nekaApp.game.scene.getScene('Camp');
      const bounds = scene.cameras.main.getBounds();
      const roadTiles = scene.children.list
        .filter(child => child.texture?.key === 'terrain' && child.y === 448)
        .map(child => child.x)
        .sort((a, b) => a - b);
      return {
        bounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
        player: { x: scene.player.x, y: scene.player.y },
        campfireX: scene.fire.x,
        entranceX: scene.entrance.x,
        npcs: Object.fromEntries(scene.npcs.map(npc => [npc.id, npc.x])),
        roadTiles,
      };
    });
    assert.deepEqual(map.bounds, { x: 0, y: 0, width: 1536, height: 576 },
      'the camera is bounded to the full 1536x576 camp');
    assert.deepEqual(map.player, { x: 760, y: 448 }, 'the player starts beside the campfire on the road');
    assert.equal(map.campfireX, 700);
    assert.equal(map.entranceX, 1500);
    assert.deepEqual(map.npcs, { lanzhi: 160, bulo: 450, loren: 1100, miru: 1400 });
    assert.deepEqual(map.roadTiles, Array.from({ length: 48 }, (_, column) => column * 32),
      'the y=448 ground row has an uninterrupted tile across the full map');
    assert.deepEqual(await page.evaluate(() => window.__nekaApp.game.scene.getScene('Camp')
      .npcs.map(npc => [npc.id, npc.label.visible, npc.focusRing.visible])), [
      ['lanzhi', false, false], ['bulo', false, false], ['loren', false, false], ['miru', false, false],
    ], 'NPC labels stay quiet until the player approaches a service');
    for (const selector of ['#camp-panel', '#workshop-panel', '#talent-panel', '#camp-archive-panel']) {
      assert.equal(await page.locator(selector).isVisible(), false, selector + ' should not be open at camp arrival');
    }
    await assertViewport(page, 1280, 720, 'camp-default-1280.png');

    const actorLayering = [];
    for (const [npcId, npcX] of Object.entries(map.npcs)) {
      const playerX = await walkCampToX(page, npcX);
      assert.ok(Math.abs(playerX - npcX) <= 12,
        'the player can overlap ' + npcId + ' on the road: ' + JSON.stringify({ playerX, npcX }));
      const layers = await page.evaluate(id => {
        const scene = window.__nekaApp.game.scene.getScene('Camp');
        const npc = scene.getNpc(id);
        return {
          playerX: scene.player.x,
          npcX: npc.x,
          playerArt: scene.playerArt.depth,
          npcArt: npc.motionArt.depth,
          npcLabel: npc.label.depth,
        };
      }, npcId);
      assert.ok(layers.npcArt > 8,
        'the ' + npcId + ' body stays above camp environment layers: ' + JSON.stringify(layers));
      assert.ok(layers.playerArt > layers.npcArt,
        'the visible player art renders above ' + npcId + ': ' + JSON.stringify(layers));
      assert.ok(layers.npcLabel > layers.playerArt,
        'the ' + npcId + ' label remains above both actors: ' + JSON.stringify(layers));
      actorLayering.push({ npcId, ...layers });
      if (npcId === 'loren') {
        await page.screenshot({ path: path.join(evidence, 'camp-player-over-loren.png'), fullPage: false });
      }
    }
    report.scenarios.push('visible player art stays above each NPC body at overlapping camp positions, with NPC labels above both actors');
    report.actorLayering = actorLayering;
    await walkCampToX(page, map.player.x);

    const leftX = await walkCampToX(page, 160);
    assert.ok(Math.abs(leftX - 160) <= 62, 'left service area is reachable along the road: ' + leftX);
    await page.waitForFunction(() => window.__nekaFormal.snapshot().nearbyCampNpc === 'lanzhi');
    await waitForCampCameraEdge(page, 'left');
    await page.screenshot({ path: path.join(evidence, 'camp-map-left.png'), fullPage: false });

    const entrancePlayerX = await walkCampToX(page, 1500);
    assert.ok(entrancePlayerX >= 1500 && entrancePlayerX <= map.bounds.width,
      'the player can walk to the entrance without jumping: ' + entrancePlayerX);
    await waitForCampCameraEdge(page, 'right');
    await page.screenshot({ path: path.join(evidence, 'camp-map-entrance.png'), fullPage: false });
    const rightEdge = await page.evaluate(() => {
      const scene = window.__nekaApp.game.scene.getScene('Camp');
      const view = scene.cameras.main.worldView;
      return { player: { x: scene.player.x, y: scene.player.y }, view: { x: view.x, right: view.right } };
    });
    assert.deepEqual(rightEdge.player.y, 448);
    assert.ok(rightEdge.view.x >= 0 && Math.abs(rightEdge.view.right - 1536) < 1,
      'the camera reaches and clamps to the entrance edge: ' + JSON.stringify(rightEdge));
    report.scenarios.push('1536x576 bounds, continuous y=448 ground, exact service/campfire/entrance coordinates, and A/D camera reach to both map edges');

    await page.keyboard.press('e');
    await page.keyboard.press('Enter');
    assert.equal((await page.evaluate(() => window.__nekaFormal.snapshot())).scene, 'Camp',
      'E away from a service and global Enter do not launch');

    await approachCampNpc(page, 'loren');
    assert.equal((await page.evaluate(() => window.__nekaFormal.snapshot())).activeCampService, null,
      'approaching an NPC only shows a prompt');
    assert.deepEqual(await page.evaluate(() => window.__nekaApp.game.scene.getScene('Camp')
      .npcs.filter(npc => npc.label.visible).map(npc => npc.id)), ['loren'],
    'only the nearby NPC receives a world label');
    assert.deepEqual(await page.evaluate(() => window.__nekaApp.game.scene.getScene('Camp')
      .npcs.filter(npc => npc.focusRing.visible).map(npc => npc.id)), ['loren'],
    'only the nearby NPC receives a pulsing interaction ring');
    assert.match(await page.locator('#camp-interaction-hint').innerText(), /洛恩.*按 E 交谈/);
    await page.keyboard.press('e');
    try {
      await page.waitForFunction(() => window.__nekaFormal.snapshot().activeCampService === 'loren');
    } catch (error) {
      report.interactionFailure = await page.evaluate(() => ({
        state: window.__nekaFormal.snapshot(),
        preconditions: {
          currentScene: window.__nekaApp.currentScene,
          sessionError: window.__nekaApp.session.error,
          hasNpc: Boolean(window.__nekaApp.game.scene.getScene('Camp').getNpc('loren')),
          sceneNear: window.__nekaApp.game.scene.getScene('Camp').nearbyNpc?.id,
          serviceWindowOpen: document.querySelector('#service-window').open,
          errorWindowOpen: document.querySelector('#error-window').open,
        },
        key: (({ isDown, _justDown, _justUp }) => ({ isDown, _justDown, _justUp }))(
          window.__nekaApp.game.scene.getScene('Camp').interactKey),
      }));
      throw error;
    }
    assert.equal(await page.locator('#service-window').evaluate(element => element.open), true);
    assert.equal(await page.locator('#service-window-title').innerText(), '洛恩');
    assert.equal(await page.locator('#camp-panel').isVisible(), true);
    assert.equal(await page.locator('#camp-story-panel').isVisible(), true);
    assert.equal(await page.locator('#launch-button').isVisible(), true,
      'the launch action is visible without scrolling at the minimum desktop viewport');
    await assertServiceComposition(page, 'loren', 'service-loren-composition-1280.png');
    const launchBounds = await page.locator('#launch-button').boundingBox();
    const dialogBounds = await page.locator('#service-window').boundingBox();
    assert.ok(launchBounds.y >= dialogBounds.y && launchBounds.y + launchBounds.height < dialogBounds.y + dialogBounds.height - 30,
      'the primary launch action stays inside the visible service window');
    await assertViewport(page, 1280, 720, 'service-loren-1280.png');

    const fixedX = (await page.evaluate(() => window.__nekaFormal.snapshot())).player.x;
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(180);
    await page.keyboard.up('ArrowRight');
    assert.equal((await page.evaluate(() => window.__nekaFormal.snapshot())).player.x, fixedX,
      'camp movement is frozen inside a service');
    assert.equal(await page.evaluate(key => localStorage.getItem(key), SAVE_KEY), initialBytes,
      'opening and closing a service does not write the save');
    await closeCampService(page);
    assert.equal((await page.evaluate(() => window.__nekaFormal.snapshot())).player.x, fixedX,
      'closing returns to the same camp position');

    const services = {
      lanzhi: ['岚枝', '#character-skill-loadout', '#talent-panel'],
      bulo: ['布洛', '#workshop-panel', '#trinket-panel', '#account-section'],
      loren: ['洛恩', '#camp-panel', '#camp-story-panel'],
      miru: ['弥露', '#camp-archive-panel'],
    };
    for (const [id, [name, ...panels]] of Object.entries(services)) {
      await openCampService(page, id);
      assert.equal(await page.locator('#service-window-title').innerText(), name);
      assert.equal((await page.evaluate(() => window.__nekaFormal.snapshot())).activeCampService, id);
      assert.deepEqual(await page.evaluate(() => window.__nekaApp.game.scene.getScene('Camp')
        .npcs.filter(npc => npc.label.visible).map(npc => npc.id)), [id],
      id + ' is the only world-labelled service NPC');
      for (const selector of panels) assert.equal(await page.locator(selector).isVisible(), true, id + ' should show ' + selector);
      for (const otherId of Object.keys(services).filter(item => item !== id)) {
        const unrelated = {
          lanzhi: '#talent-panel', bulo: '#workshop-panel', loren: '#camp-panel', miru: '#camp-archive-panel',
        }[otherId];
        assert.equal(await page.locator(unrelated).isVisible(), false, id + ' must not expose ' + otherId);
      }
      await assertServiceComposition(page, id, 'service-' + id + '-composition-1280.png');
      await closeCampService(page);
      assert.equal(await page.evaluate(key => localStorage.getItem(key), SAVE_KEY), initialBytes);
    }
    report.scenarios.push('real movement, proximity prompt, four service mappings, Escape close without save writes, and explicit expedition launch');

    const viewportCases = [
      { width: 320, height: 568, screenshot: 'camp-fullscreen-320x568.png' },
      { width: 390, height: 844, screenshot: 'camp-fullscreen-390x844.png' },
      { width: 568, height: 320, screenshot: 'camp-fullscreen-568x320.png' },
      { width: 1024, height: 768, screenshot: 'camp-fullscreen-1024x768.png' },
      { width: 1280, height: 720, screenshot: 'camp-fullscreen-1280.png' },
      { width: 1440, height: 900, screenshot: 'camp-fullscreen-1440x900.png' },
      { width: 2560, height: 1080, screenshot: 'camp-fullscreen-ultrawide.png' },
    ];
    report.environment = { browser: browser.version(), phaser: await page.evaluate(() => Phaser.VERSION), viewports: [] };
    for (const viewport of viewportCases) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const layout = await assertViewport(page, viewport.width, viewport.height, viewport.screenshot);
      await approachCampNpc(page, 'loren');
      const pointerMapping = await assertNpcPointerMapping(page, 'loren');
      report.environment.viewports.push({
        size: { width: viewport.width, height: viewport.height },
        canvas: layout.canvas,
        canvasPixels: layout.canvasPixels,
        pointerMapping,
      });
    }
    await page.setViewportSize({ width: 320, height: 568 });
    await waitForViewportLayout(page);
    await openCampService(page, 'loren');
    const narrowService = await page.evaluate(() => {
      const dialogElement = document.querySelector('#service-window');
      const dialog = dialogElement.getBoundingClientRect();
      const hud = document.querySelector('#hud-strip').getBoundingClientRect();
      const canvas = document.querySelector('#game canvas').getBoundingClientRect();
      const style = getComputedStyle(dialogElement);
      return {
        dialog: { x: dialog.x, y: dialog.y, right: dialog.right, bottom: dialog.bottom },
        dialogSize: { width: dialog.width, height: dialog.height },
        glass: { background: style.backgroundColor, backdropFilter: style.backdropFilter },
        hud: { y: hud.y, bottom: hud.bottom },
        canvas: { x: canvas.x, y: canvas.y, right: canvas.right, bottom: canvas.bottom },
        title: document.querySelector('#service-window-title').textContent,
        close: document.querySelector('#service-window-close').getBoundingClientRect().toJSON(),
      };
    });
    assert.equal(narrowService.title, '洛恩');
    assert.ok(Math.abs(narrowService.dialog.x + narrowService.dialogSize.width / 2 - 160) <= 1
      && Math.abs(narrowService.dialog.y + narrowService.dialogSize.height / 2 - 284) <= 1,
    'the compact service window stays centered: ' + JSON.stringify(narrowService));
    assert.match(narrowService.glass.backdropFilter, /blur\(/);
    assert.ok(narrowService.close.x >= 0 && narrowService.close.y >= 0
      && narrowService.close.right <= 320 && narrowService.close.bottom <= narrowService.dialog.bottom,
    'the close control remains reachable in the compact portrait service window: ' + JSON.stringify(narrowService));
    await page.screenshot({ path: path.join(evidence, 'service-loren-320x568.png'), fullPage: false });
    await closeCampService(page);
    report.environment.narrowService = narrowService;
    await page.setViewportSize({ width: 1280, height: 720 });
    await waitForViewportLayout(page);
    await openCampService(page, 'loren');
    await assertServiceComposition(page, 'loren', 'service-loren-composition-responsive.png');
    await page.locator('#launch-button').click();
    await page.waitForFunction(() => window.__nekaFormal.snapshot().scene === 'Expedition');
    await page.keyboard.press('p');
    await page.waitForFunction(() => window.__nekaFormal.snapshot().paused, null, { timeout: 5000 });
    assert.deepEqual(errors, []);
  } finally {
    contexts.delete(context);
    await context.close();
  }
}

let server;
let browser;
let failure;
try {
  await mkdir(evidence, { recursive: true });
  server = await startServer();
  browser = await chromium.launch({
    headless: process.env.NEKA_TEST_HEADED !== '1',
    slowMo: Number(process.env.NEKA_TEST_SLOW_MO_MS ?? 0),
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}),
  });
  await run(browser, server.url);
} catch (error) {
  failure = error;
  report.failure = { message: error.message, stack: error.stack };
} finally {
  for (const context of contexts) {
    try { await context.close(); } catch (error) { failure ??= error; }
  }
  if (browser) { try { await browser.close(); } catch (error) { failure ??= error; } }
  if (server) { try { await stopServer(server.child); } catch (error) { failure ??= error; } }
  report.passed = !failure;
  report.finishedAt = new Date().toISOString();
  await writeFile(path.join(evidence, 'acceptance.json'), JSON.stringify(report, null, 2) + '\n');
}
if (failure) {
  console.error('Camp UI acceptance failed: ' + failure.message);
  console.error('Evidence: ' + path.relative(root, evidence));
  process.exitCode = 1;
} else {
  console.log('Camp UI acceptance passed: movement, proximity-gated services, Escape close, no-write behavior, and seven desktop / portrait / ultrawide full-cover layouts.');
  console.log('Evidence: ' + path.relative(root, evidence));
}
