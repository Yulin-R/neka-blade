import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('.', import.meta.url);
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/src/main.js', ['src/main.js', 'text/javascript; charset=utf-8']],
  ['/src/application/game-session.js', ['src/application/game-session.js', 'text/javascript; charset=utf-8']],
  ['/src/application/save-slot-manager.js', ['src/application/save-slot-manager.js', 'text/javascript; charset=utf-8']],
  ['/src/ui/save-manager-view.js', ['src/ui/save-manager-view.js', 'text/javascript; charset=utf-8']],
  ['/src/runtime/fixed-step.js', ['src/runtime/fixed-step.js', 'text/javascript; charset=utf-8']],
  ['/src/runtime/cover-zoom.js', ['src/runtime/cover-zoom.js', 'text/javascript; charset=utf-8']],
  ['/src/presentation/character-animation.js', ['src/presentation/character-animation.js', 'text/javascript; charset=utf-8']],
  ['/src/presentation/weapon-animation.js', ['src/presentation/weapon-animation.js', 'text/javascript; charset=utf-8']],
  ['/src/presentation/wanderer-pixels.js', ['src/presentation/wanderer-pixels.js', 'text/javascript; charset=utf-8']],
  ['/src/scenes/boot-scene.js', ['src/scenes/boot-scene.js', 'text/javascript; charset=utf-8']],
  ['/src/scenes/camp-scene.js', ['src/scenes/camp-scene.js', 'text/javascript; charset=utf-8']],
  ['/src/scenes/expedition-scene.js', ['src/scenes/expedition-scene.js', 'text/javascript; charset=utf-8']],
  ['/src/scenes/pause-scene.js', ['src/scenes/pause-scene.js', 'text/javascript; charset=utf-8']],
  ['/src/domain/expedition.js', ['src/domain/expedition.js', 'text/javascript; charset=utf-8']],
  ['/src/domain/combat-resolution.js', ['src/domain/combat-resolution.js', 'text/javascript; charset=utf-8']],
  ['/src/domain/enemy-encounter.js', ['src/domain/enemy-encounter.js', 'text/javascript; charset=utf-8']],
  ['/src/domain/guardian-encounter.js', ['src/domain/guardian-encounter.js', 'text/javascript; charset=utf-8']],
  ['/src/domain/melee-targeting.js', ['src/domain/melee-targeting.js', 'text/javascript; charset=utf-8']],
  ['/src/domain/player-actions.js', ['src/domain/player-actions.js', 'text/javascript; charset=utf-8']],
  ['/src/domain/player-movement.js', ['src/domain/player-movement.js', 'text/javascript; charset=utf-8']],
  ['/src/domain/talent-effects.js', ['src/domain/talent-effects.js', 'text/javascript; charset=utf-8']],
  ['/src/domain/trinkets.js', ['src/domain/trinkets.js', 'text/javascript; charset=utf-8']],
  ['/src/domain/character-skills.js', ['src/domain/character-skills.js', 'text/javascript; charset=utf-8']],
  ['/src/domain/camp-story.js', ['src/domain/camp-story.js', 'text/javascript; charset=utf-8']],
  ['/src/domain/progression.js', ['src/domain/progression.js', 'text/javascript; charset=utf-8']],
  ['/src/domain/save-store.js', ['src/domain/save-store.js', 'text/javascript; charset=utf-8']],
  ['/src/content/definition.js', ['src/content/definition.js', 'text/javascript; charset=utf-8']],
  ['/src/content/weapons/index.js', ['src/content/weapons/index.js', 'text/javascript; charset=utf-8']],
  ['/src/content/weapons/blade.js', ['src/content/weapons/blade.js', 'text/javascript; charset=utf-8']],
  ['/src/content/weapons/glaive.js', ['src/content/weapons/glaive.js', 'text/javascript; charset=utf-8']],
  ['/src/content/weapons/rapier.js', ['src/content/weapons/rapier.js', 'text/javascript; charset=utf-8']],
  ['/src/content/weapons/hammer.js', ['src/content/weapons/hammer.js', 'text/javascript; charset=utf-8']],
  ['/src/content/weapons/bow.js', ['src/content/weapons/bow.js', 'text/javascript; charset=utf-8']],
  ['/src/content/weapons/staff.js', ['src/content/weapons/staff.js', 'text/javascript; charset=utf-8']],
  ['/src/content/first-slice-room-layouts.js', ['src/content/first-slice-room-layouts.js', 'text/javascript; charset=utf-8']],
  ['/node_modules/phaser/dist/phaser.js', ['node_modules/phaser/dist/phaser.js', 'text/javascript; charset=utf-8']],
  ['/art/forest-court/assets/terrain-baked.png', ['art/forest-court/assets/terrain-baked.png', 'image/png']],
  ['/art/forest-court/assets/props-baked.png', ['art/forest-court/assets/props-baked.png', 'image/png']],
  ['/art/forest-court/assets/props.json', ['art/forest-court/assets/props.json', 'application/json; charset=utf-8']],
  ['/art/forest-court/assets/background-sky.png', ['art/forest-court/assets/background-sky.png', 'image/png']],
  ['/art/forest-court/assets/background-far.png', ['art/forest-court/assets/background-far.png', 'image/png']],
  ['/art/forest-court/assets/background-mid.png', ['art/forest-court/assets/background-mid.png', 'image/png']],
  ['/art/forest-court/assets/reference-hero.png', ['art/forest-court/assets/reference-hero.png', 'image/png']],
  ['/art/forest-court/assets/sample-room.json', ['art/forest-court/assets/sample-room.json', 'application/json; charset=utf-8']],
  ['/art/world-map/forest-preview.png', ['art/world-map/forest-preview.png', 'image/png']],
]);

const requestedPort = Number(process.env.PORT ?? 4174);
if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65535) {
  throw new RangeError('PORT must be an integer between 0 and 65535');
}

const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD', 'X-Content-Type-Options': 'nosniff' });
    response.end();
    return;
  }

  let pathname;
  try { pathname = new URL(request.url ?? '/', 'http://127.0.0.1').pathname; }
  catch { pathname = ''; }
  const file = files.get(pathname);
  if (!file) {
    response.writeHead(404, { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
    response.end('Not found');
    return;
  }

  try {
    const body = await readFile(fileURLToPath(new URL(file[0], root)));
    response.writeHead(200, {
      'Cache-Control': 'no-store',
      'Content-Length': body.byteLength,
      'Content-Type': file[1],
      'X-Content-Type-Options': 'nosniff',
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(500, { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
    response.end('Unable to serve formal app file');
  }
});

server.listen(requestedPort, '127.0.0.1', () => {
  const { port } = server.address();
  console.log('Neka Blade available at http://127.0.0.1:' + port + '/');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
