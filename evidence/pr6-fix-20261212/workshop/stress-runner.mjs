import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const base = path.join(root, 'evidence/pr6-fix-20261212/workshop');
const mode = process.env.WORKSHOP_STRESS_MODE ?? 'stress';
const test = process.env.STRESS_TEST ?? 'camp-workshop';
const dir = path.join(base, mode, test);
await mkdir(dir, { recursive: true });
let source = mode === 'baseline'
  ? execFileSync('git', ['show', 'e1f1a4c:tests/' + test + '.browser.mjs'], { cwd: root, encoding: 'utf8' })
  : await readFile(path.join(root, 'tests/' + test + '.browser.mjs'), 'utf8');
source = source.replaceAll("'../src/", "'" + pathToFileURL(path.join(root, 'src')).href + '/');
source = source.replace("const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');",
  'const root = ' + JSON.stringify(root) + ';');
source = 'let stressPageIndex = 0;\n' + source;
if (test === 'character-skills') source = source.replace('await runAcceptance(browser, started.url);',
  'await verifyReflectionDuringConcentration(browser, started.url); await verifyEarnCastAndRestore(browser, started.url);');
source = source.replaceAll('const page = await context.newPage();', `
  await context.route('**/src/runtime/fixed-step.js', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace('advance(frameMilliseconds, step) {',
      'advance(frameMilliseconds, step) { frameMilliseconds = this.stepMilliseconds * this.maxCatchUpSteps;');
    await route.fulfill({ response, body });
  });
  const page = await context.newPage();
  const stressIndex = ++stressPageIndex;
  const stressPress = page.keyboard.press.bind(page.keyboard);
  const transport = [];
  page.keyboard.press = async (key, options) => {
    if (['q', 'k', 'j', 'f', 'Space', 'Shift', 'r'].includes(key)) {
      const before = await snapshot(page);
      for (let capture = 0; capture < 3; capture += 1) await page.screenshot();
      const after = await snapshot(page);
      transport.push({ key, beforeTick: before.simulationTicks, afterTick: after.simulationTicks,
        beforeEnemies: before.enemies, afterEnemies: after.enemies, guard: after.playerCombat?.guard });
      await writeFile(path.join(${JSON.stringify(dir)}, 'transport-' + stressIndex + '.json'), JSON.stringify(transport, null, 2));
    }
    return stressPress(key, options);
  };
`);
const script = path.join(dir, test + '.instrumented.mjs');
await writeFile(script, source);
await import(pathToFileURL(script).href);
