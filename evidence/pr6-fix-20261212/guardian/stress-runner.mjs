import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const base = path.join(root, 'evidence/pr6-fix-20261212/guardian');
const mode = process.env.GUARDIAN_STRESS_MODE ?? 'baseline';
await mkdir(path.join(base, mode), { recursive: true });
let source = mode === 'baseline'
  ? execFileSync('git', ['show', '0d6ec58:tests/guardian-encounter.browser.mjs'], { cwd: root, encoding: 'utf8' })
  : await readFile(path.join(root, 'tests/guardian-encounter.browser.mjs'), 'utf8');
source = 'let stressContextIndex = 0;\n' + source;
source = source.replaceAll("from '../src/", "from '" + pathToFileURL(path.join(root, 'src')).href + '/');
source = source.replace("const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');",
  'const root = ' + JSON.stringify(root) + ';');
source = source.replace('const page = await context.newPage();', `
  await context.route('**/src/runtime/fixed-step.js', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace('advance(frameMilliseconds, step) {',
      'advance(frameMilliseconds, step) { frameMilliseconds = this.stepMilliseconds * this.maxCatchUpSteps;');
    await route.fulfill({ response, body });
  });
  const page = await context.newPage();
  const transportIndex = ++stressContextIndex;
  const originalPress = page.keyboard.press.bind(page.keyboard);
  const transport = [];
  page.keyboard.press = async (key, options) => {
    if (['q', 'k', 'Shift', 'Space', 'r'].includes(key)) {
      const before = await snapshot(page);
      for (let capture = 0; capture < 3; capture += 1) await page.screenshot();
      const after = await snapshot(page);
      transport.push({ key, beforeTick: before.simulationTicks, afterTick: after.simulationTicks,
        beforeCombat: before.combat, afterCombat: after.combat,
        beforeGuardian: before.guardian, afterGuardian: after.guardian,
        guard: after.playerCombat?.guard });
    }
    return originalPress(key, options);
  };
  const originalClose = context.close.bind(context);
  context.close = async () => {
    await writeFile(path.join(${JSON.stringify(base)}, ${JSON.stringify(mode)}, 'transport-' + transportIndex + '.json'),
      JSON.stringify({ transport, final: await snapshot(page).catch(() => null) }, null, 2));
    return originalClose();
  };
`);
if (mode === 'baseline') {
  source = source.replace('const entry = await verifyEntry(browser, started.url);', 'const entry = {};');
  source = source.replace("for (const weapon of ['blade', 'bow']) counters.push(await verifyCounters(browser, started.url, weapon));",
    "for (const weapon of ['blade']) counters.push(await verifyCounters(browser, started.url, weapon));");
  source = source.replace('const thunder = await verifyThunder(browser, started.url);', 'const thunder = {};');
  source = source.replace('const headHits = await verifyHeadHits(browser, started.url);', 'const headHits = {};');
  source = source.replace('const transactions = await verifyVictoryTransactions(browser, started.url);', 'const transactions = {};');
  source = source.replace("for (const weapon of ['blade', 'bow']) routes.push(await verifyFullRoute(browser, started.url, weapon));", '');
}
const script = path.join(base, mode, 'guardian.instrumented.mjs');
await writeFile(script, source);
await import(pathToFileURL(script).href);
