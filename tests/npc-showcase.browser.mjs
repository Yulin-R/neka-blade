import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidence = path.resolve(root, process.env.NEKA_EVIDENCE_ROOT ?? 'evidence/npc-showcase-sync-20261217');
const npcRoles = { bulo: 'smith', miru: 'keeper', lanzhi: 'trainer', loren: 'warden' };
const errors = [];
const report = {
  suite: 'Shared NPC review page, animation controls, and archivist alias',
  startedAt: new Date().toISOString(),
  npcs: [],
  errors,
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
  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (output.includes(url)) return { child, url };
    if (child.exitCode !== null) throw new Error(`Showcase server failed: ${output}`);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  child.kill();
  throw new Error(`Showcase server did not start: ${output}`);
}

async function stopServer(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  await new Promise(resolve => child.once('exit', resolve));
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

  const page = await browser.newPage({ viewport: { width: 1440, height: 980 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text());
  });
  page.on('requestfailed', request => {
    if (!request.url().endsWith('/favicon.ico')) errors.push(`${request.url()} ${request.failure()?.errorText ?? ''}`);
  });
  page.on('response', response => {
    if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) {
      errors.push(`${response.status()} ${response.url()}`);
    }
  });

  await page.goto(`${server.url}/archivist-showcase/`);
  await page.waitForFunction(() => location.pathname === '/asset-showcase/'
    && new URLSearchParams(location.search).get('npc') === 'miru');
  report.alias = { source: '/archivist-showcase/', destination: page.url() };

  for (const [id, role] of Object.entries(npcRoles)) {
    await page.goto(`${server.url}/asset-showcase/?npc=${id}`);
    await page.waitForFunction(expectedRole => window.__npcShowcase?.npc === expectedRole, role);
    await page.waitForFunction(() => document.querySelectorAll('#npc-canvas canvas').length === 1);

    const structure = await page.evaluate(async () => {
      const images = [...document.querySelectorAll('.npc-reference-grid img')];
      images.forEach(image => { image.loading = 'eager'; });
      await Promise.all(images.map(image => image.decode()));
      return {
        sections: ['.intro', '.preview-card', '.control-card', '.stage', '.pose-grid',
          '.playback-row', '.auto-button', '.motion-readout', '.note-box', '.npc-assets-section']
          .map(selector => [selector, document.querySelectorAll(selector).length]),
        buttons: [...document.querySelectorAll('[data-mode]')].map(button => button.textContent.trim()),
        images: images.map(image => ({ path: new URL(image.src).pathname, width: image.naturalWidth })),
        canvas: {
          width: document.querySelector('#npc-canvas canvas').width,
          height: document.querySelector('#npc-canvas canvas').height,
        },
        scene: document.querySelector('.stage').dataset.scene,
      };
    });
    for (const [selector, count] of structure.sections) {
      assert.equal(count, 1, `${id} page includes the shared ${selector} section`);
    }
    assert.equal(structure.buttons.length, 4, `${id} page exposes the same four animation controls`);
    assert.ok(structure.images.length >= 3 && structure.images.every(image => image.width > 0),
      `${id} page loads its role reference images`);
    assert.deepEqual(
      { width: structure.canvas.width, height: structure.canvas.height },
      { width: 180, height: 150 },
      `${id} uses the shared archivist canvas scale`,
    );

    await page.locator('#play-toggle').click();
    assert.equal(await page.locator('#play-toggle').getAttribute('aria-pressed'), 'false');
    const actionFrames = {};
    for (const mode of ['idle', 'greet', 'service', 'reset']) {
      await page.locator(`[data-mode="${mode}"]`).click();
      await page.waitForFunction(expected => window.__npcShowcase.state.mode === expected, mode);
      const frame = await page.locator('#npc-canvas canvas').screenshot();
      actionFrames[mode] = createHash('sha256').update(frame).digest('hex');
    }
    assert.equal(new Set(Object.values(actionFrames)).size, 4,
      `${id} renders distinct pixels for all four paused animation poses`);

    await page.locator('#speed-select').selectOption('1.4');
    assert.equal(await page.evaluate(() => window.__npcShowcase.state.speed), 1.4,
      `${id} applies the shared animation speed control`);
    await page.locator('#play-toggle').click();
    assert.equal(await page.locator('#play-toggle').getAttribute('aria-pressed'), 'true');
    if (id === 'bulo') {
      await page.locator('#auto-demo').click();
      await page.waitForFunction(() => window.__npcShowcase.state.automatic
        && window.__npcShowcase.state.mode === 'greet', null, { timeout: 5000 });
      await page.locator('#auto-demo').click();
      assert.equal(await page.locator('#auto-demo').getAttribute('aria-pressed'), 'false',
        'automatic mode can be stopped after advancing to the next pose');
    }
    const referencesLoaded = structure.images.length;
    report.npcs.push({ id, role, scene: structure.scene, referencesLoaded, actionFrames });
    await page.screenshot({ path: path.join(evidence, `${id}.png`), fullPage: true });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${server.url}/asset-showcase/?npc=miru`);
  await page.waitForFunction(() => window.__npcShowcase?.npc === 'keeper');
  const mobileLayout = await page.evaluate(() => ({
    width: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    canvasVisible: document.querySelector('#npc-canvas canvas').getBoundingClientRect().width > 0,
  }));
  assert.ok(mobileLayout.documentWidth <= mobileLayout.width, 'mobile page does not overflow horizontally');
  assert.equal(mobileLayout.canvasVisible, true, 'mobile NPC canvas remains visible');
  report.mobileLayout = mobileLayout;
  assert.deepEqual(errors, [], 'shared NPC pages have no browser or network errors');
  report.browser = await browser.version();
  report.passed = true;
} catch (error) {
  failure = error;
  report.passed = false;
  report.failure = { message: error.message, stack: error.stack };
} finally {
  if (browser) { try { await browser.close(); } catch (error) { failure ??= error; } }
  if (server) { try { await stopServer(server.child); } catch (error) { failure ??= error; } }
  report.finishedAt = new Date().toISOString();
  await writeFile(path.join(evidence, 'acceptance.json'), JSON.stringify(report, null, 2) + '\n');
}

if (failure) {
  console.error('NPC showcase browser acceptance failed: ' + failure.message);
  console.error('Evidence: ' + path.relative(root, evidence));
  process.exitCode = 1;
} else {
  console.log('NPC showcase browser acceptance passed: shared review layout, four actions per NPC, archive alias, and mobile viewport.');
  console.log('Evidence: ' + path.relative(root, evidence));
}
