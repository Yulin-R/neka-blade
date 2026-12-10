import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const directory = fileURLToPath(new URL('.', import.meta.url));
const evidence = new URL('../../../../evidence/character-reference-revision3-20261210/', import.meta.url);
const digest = data => createHash('sha256').update(data).digest('hex');
const files = ['lineup.svg', 'mystic-views.svg', 'native-scale.svg', 'mystic-native.svg'];

// The same source must regenerate identical pixels before any browser export.
execFileSync(process.execPath, [fileURLToPath(new URL('draw.mjs', import.meta.url))]);
const first = await Promise.all(files.map(name => readFile(new URL(name, import.meta.url))));
execFileSync(process.execPath, [fileURLToPath(new URL('draw.mjs', import.meta.url))]);
const second = await Promise.all(files.map(name => readFile(new URL(name, import.meta.url))));
assert.deepEqual(second, first);
for (const data of second) {
  for (const forbidden of ['<image', '<script', 'data:image']) assert.equal(data.toString().includes(forbidden), false);
}

const views = [...second[1].toString().matchAll(new RegExp('<symbol[^>]*>(.*?)</symbol>', 'gs'))].map(match => match[1]);
assert.equal(views.length, 3);
assert.equal(new Set(views).size, 3);
assert.doesNotMatch(views[2], /#82ced7|#c4e8e0/);
const geometry = JSON.parse(await readFile(new URL('verification.json', import.meta.url), 'utf8'));
for (const shape of geometry.shapes) {
  const [x, y, width, height] = shape.bounds;
  assert.ok([x, y, width, height].every(Number.isInteger));
  assert.ok(x >= 0 && y >= 0 && x + width <= 72 && y + height <= 72);
  assert.ok(shape.colors >= 10 && shape.colors <= 16);
}

await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
const exports = [];
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 1000 }, deviceScaleFactor: 1 });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('requestfailed', request => errors.push(request.url()));
  await page.goto(pathToFileURL(directory + 'index.html').href);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(image => image.decode()));
  });

  for (const scale of [1, 3, 6]) {
    await page.getByRole('button', { name: `${scale}×`, exact: true }).click();
    const actual = await page.locator('.native-art').evaluateAll(images => images.map(image => ({
      width: image.getBoundingClientRect().width, height: image.getBoundingClientRect().height,
      expectedWidth: image.naturalWidth, expectedHeight: image.naturalHeight,
    })));
    assert.equal(actual.length, 2);
    for (const image of actual) {
      assert.equal(image.width, image.expectedWidth * scale);
      assert.equal(image.height, image.expectedHeight * scale);
    }
  }

  for (const file of files) {
    // Capture the SVG at its intrinsic integer size, with fonts fully settled.
    await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${await readFile(new URL(file, import.meta.url), 'utf8')}`);
    await page.evaluate(() => document.fonts.ready);
    const svg = page.locator('svg');
    const png = await svg.screenshot({ omitBackground: true, animations: 'disabled' });
    const repeated = await svg.screenshot({ omitBackground: true, animations: 'disabled' });
    assert.equal(digest(png), digest(repeated));
    const output = file.replace('.svg', '.png');
    await writeFile(new URL(output, import.meta.url), png);
    exports.push({ file: output, width: png.readUInt32BE(16), height: png.readUInt32BE(20), sha256: digest(png) });
  }

  await page.goto(pathToFileURL(directory + 'index.html').href);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(image => image.decode()));
  });
  for (const viewport of [{ width: 1360, height: 1000 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    assert.equal(await page.locator('#pixel-scale').evaluate(element => element.scrollWidth <= element.clientWidth), true);
    await page.screenshot({ path: fileURLToPath(new URL(`preview-${viewport.width}.png`, evidence)), fullPage: true });
  }
  assert.deepEqual(errors, []);
  const result = {
    browser: browser.version(), node: process.version, deviceScaleFactor: 1,
    regenerationIdentical: true, repeatedPngIdentical: true,
    independentMysticViews: 3, backHasEyes: false, nativeScales: [1, 3, 6],
    viewports: [1360, 390], svgHashes: Object.fromEntries(files.map((file, index) => [file, digest(second[index])])),
    exports, errors,
  };
  await writeFile(new URL('acceptance.json', evidence), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}
