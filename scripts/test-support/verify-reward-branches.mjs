import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const mode = process.env.REWARD_TEST_MODE ?? 'fixed';
const roll = Number(process.env.REWARD_TEST_ROLL ?? 0.99);
const dir = path.join(root, 'evidence/pr6-fix-20261212/reward', mode + '-' + roll);
await mkdir(dir, { recursive: true });
process.env.NEKA_EVIDENCE_ROOT = dir;
let source = mode === 'baseline'
  ? execFileSync('git', ['show', 'd0ef40b:tests/room-flow.browser.mjs'], { cwd: root, encoding: 'utf8' })
  : await readFile(path.join(root, 'tests/room-flow.browser.mjs'), 'utf8');
source = source.replaceAll("'../src/", "'" + pathToFileURL(path.join(root, 'src')).href + '/');
source = source.replace("const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');", 'const root = ' + JSON.stringify(root) + ';');
// Control only the legal reward RNG input, not the chosen reward or any live game state.
source = source.replaceAll('const page = await context.newPage();', `
  await context.route('**/src/domain/expedition.js', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace('prepareRewardOffers(save, random = Math.random)',
      'prepareRewardOffers(save, random = () => ${roll})');
    await route.fulfill({ response, body });
  });
  const page = await context.newPage();
`);
// Only the transaction/component path changed; unchanged skill routes have separate evidence.
source = source.replace('for (const routeConfig of selectedRoutes) {', 'for (const routeConfig of []) {');
const script = path.join(dir, 'room-flow.instrumented.mjs');
await writeFile(script, source);
await import(pathToFileURL(script).href);
