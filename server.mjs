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
  ['/src/input/gamepad-intent.js', ['src/input/gamepad-intent.js', 'text/javascript; charset=utf-8']],
  ['/src/presentation/character-animation.js', ['src/presentation/character-animation.js', 'text/javascript; charset=utf-8']],
  ['/src/presentation/camp-npc-art.js', ['src/presentation/camp-npc-art.js', 'text/javascript; charset=utf-8']],
  ['/archivist-showcase/', ['art/archivist-npc/showcase.html', 'text/html; charset=utf-8']],
  ['/asset-showcase/', ['art/game-assets-showcase/index.html', 'text/html; charset=utf-8']],
  ['/art/game-assets-showcase/index.html', ['art/game-assets-showcase/index.html', 'text/html; charset=utf-8']],
  ['/art/game-assets-showcase/showcase.css', ['art/game-assets-showcase/showcase.css', 'text/css; charset=utf-8']],
  ['/art/game-assets-showcase/showcase.js', ['art/game-assets-showcase/showcase.js', 'text/javascript; charset=utf-8']],
  ['/art/game-assets-showcase/gallery-assets.json', ['art/game-assets-showcase/gallery-assets.json', 'application/json; charset=utf-8']],
  ['/art/game-assets-showcase/lanzhi-props.svg', ['art/game-assets-showcase/lanzhi-props.svg', 'image/svg+xml; charset=utf-8']],
  ['/art/game-assets-showcase/loren-props.svg', ['art/game-assets-showcase/loren-props.svg', 'image/svg+xml; charset=utf-8']],
  ['/art/archivist-npc/showcase.html', ['art/archivist-npc/showcase.html', 'text/html; charset=utf-8']],
  ['/art/archivist-npc/showcase.css', ['art/archivist-npc/showcase.css', 'text/css; charset=utf-8']],
  ['/art/archivist-npc/showcase.js', ['art/archivist-npc/showcase.js', 'text/javascript; charset=utf-8']],
  ['/art/archivist-npc/archivist-npc-front.png', ['art/archivist-npc/archivist-npc-front.png', 'image/png']],
  ['/art/archivist-npc/archivist-npc-animation-sheet.png', ['art/archivist-npc/archivist-npc-animation-sheet.png', 'image/png']],
  ['/art/archivist-npc/archive-props-sheet.png', ['art/archivist-npc/archive-props-sheet.png', 'image/png']],
  ['/art/smith-npc/smith-npc-front-v2.png', ['art/smith-npc/smith-npc-front-v2.png', 'image/png']],
  ['/art/smith-npc/smith-npc-animation-sheet-v1.png', ['art/smith-npc/smith-npc-animation-sheet-v1.png', 'image/png']],
  ['/art/smith-npc/smith-props-sheet-v1.png', ['art/smith-npc/smith-props-sheet-v1.png', 'image/png']],
  ['/art/smith-npc/smith-npc-concept-v1.png', ['art/smith-npc/smith-npc-concept-v1.png', 'image/png']],
  ['/art/smith-npc/smith-npc-front-v2.prompt.txt', ['art/smith-npc/smith-npc-front-v2.prompt.txt', 'text/plain; charset=utf-8']],
  ['/art/smith-npc/smith-npc-animation-sheet-v1.prompt.txt', ['art/smith-npc/smith-npc-animation-sheet-v1.prompt.txt', 'text/plain; charset=utf-8']],
  ['/art/smith-npc/smith-props-sheet-v1.prompt.txt', ['art/smith-npc/smith-props-sheet-v1.prompt.txt', 'text/plain; charset=utf-8']],
  ['/art/smith-npc/smith-npc-concept-v1.prompt.txt', ['art/smith-npc/smith-npc-concept-v1.prompt.txt', 'text/plain; charset=utf-8']],
  ['/art/trainer-npc/trainer-npc-front-v1.png', ['art/trainer-npc/trainer-npc-front-v1.png', 'image/png']],
  ['/art/trainer-npc/trainer-npc-animation-sheet-v1.png', ['art/trainer-npc/trainer-npc-animation-sheet-v1.png', 'image/png']],
  ['/art/trainer-npc/trainer-props-sheet-v1.png', ['art/trainer-npc/trainer-props-sheet-v1.png', 'image/png']],
  ['/art/trainer-npc/trainer-npc-front-v1.prompt.txt', ['art/trainer-npc/trainer-npc-front-v1.prompt.txt', 'text/plain; charset=utf-8']],
  ['/art/trainer-npc/trainer-npc-animation-sheet-v1.prompt.txt', ['art/trainer-npc/trainer-npc-animation-sheet-v1.prompt.txt', 'text/plain; charset=utf-8']],
  ['/art/trainer-npc/trainer-props-sheet-v1.prompt.txt', ['art/trainer-npc/trainer-props-sheet-v1.prompt.txt', 'text/plain; charset=utf-8']],
  ['/art/warden-npc/warden-npc-front-v2.png', ['art/warden-npc/warden-npc-front-v2.png', 'image/png']],
  ['/art/warden-npc/warden-npc-animation-sheet-v1.png', ['art/warden-npc/warden-npc-animation-sheet-v1.png', 'image/png']],
  ['/art/warden-npc/warden-props-sheet-v1.png', ['art/warden-npc/warden-props-sheet-v1.png', 'image/png']],
  ['/art/warden-npc/warden-npc-front-v2.prompt.txt', ['art/warden-npc/warden-npc-front-v2.prompt.txt', 'text/plain; charset=utf-8']],
  ['/art/warden-npc/warden-npc-animation-sheet-v1.prompt.txt', ['art/warden-npc/warden-npc-animation-sheet-v1.prompt.txt', 'text/plain; charset=utf-8']],
  ['/art/warden-npc/warden-props-sheet-v1.prompt.txt', ['art/warden-npc/warden-props-sheet-v1.prompt.txt', 'text/plain; charset=utf-8']],
  ['/art/forest-court/assets/background-sky.png', ['art/forest-court/assets/background-sky.png', 'image/png']],
  ['/art/forest-court/assets/background-far.png', ['art/forest-court/assets/background-far.png', 'image/png']],
  ['/art/forest-court/assets/background-mid.png', ['art/forest-court/assets/background-mid.png', 'image/png']],
  ['/art/forest-court/assets/terrain-baked.png', ['art/forest-court/assets/terrain-baked.png', 'image/png']],
  ['/art/forest-court/assets/props-baked.png', ['art/forest-court/assets/props-baked.png', 'image/png']],
  ['/art/forest-court/assets/reference-hero.png', ['art/forest-court/assets/reference-hero.png', 'image/png']],
  ['/art/forest-court/preview.png', ['art/forest-court/preview.png', 'image/png']],
  ['/art/forest-court/assets/terrain.png', ['art/forest-court/assets/terrain.png', 'image/png']],
  ['/art/forest-court/assets/terrain-normal.png', ['art/forest-court/assets/terrain-normal.png', 'image/png']],
  ['/art/forest-court/assets/props.png', ['art/forest-court/assets/props.png', 'image/png']],
  ['/art/forest-court/assets/props-normal.png', ['art/forest-court/assets/props-normal.png', 'image/png']],
  ['/art/forest-court/assets/reference-hero-normal.png', ['art/forest-court/assets/reference-hero-normal.png', 'image/png']],
  ['/art/forest-court/assets/sample-room-shadow.png', ['art/forest-court/assets/sample-room-shadow.png', 'image/png']],
  ['/art/forest-court/daylight-review/scene-light-off.png', ['art/forest-court/daylight-review/scene-light-off.png', 'image/png']],
  ['/art/forest-court/daylight-review/scene-light-on.png', ['art/forest-court/daylight-review/scene-light-on.png', 'image/png']],
  ['/art/forest-court/diagnostics/plan.png', ['art/forest-court/diagnostics/plan.png', 'image/png']],
  ['/art/forest-court/diagnostics/terrain-albedo.png', ['art/forest-court/diagnostics/terrain-albedo.png', 'image/png']],
  ['/art/forest-court/diagnostics/terrain-normal.png', ['art/forest-court/diagnostics/terrain-normal.png', 'image/png']],
  ['/art/world-map/assets/forest-base.png', ['art/world-map/assets/forest-base.png', 'image/png']],
  ['/art/world-map/assets/forest-routes.png', ['art/world-map/assets/forest-routes.png', 'image/png']],
  ['/art/world-map/assets/world-base.png', ['art/world-map/assets/world-base.png', 'image/png']],
  ['/art/world-map/assets/world-routes.png', ['art/world-map/assets/world-routes.png', 'image/png']],
  ['/art/world-map/assets/landmark-camp.png', ['art/world-map/assets/landmark-camp.png', 'image/png']],
  ['/art/world-map/assets/landmark-court.png', ['art/world-map/assets/landmark-court.png', 'image/png']],
  ['/art/world-map/assets/landmark-stele.png', ['art/world-map/assets/landmark-stele.png', 'image/png']],
  ['/art/world-map/assets/landmark-unknown.png', ['art/world-map/assets/landmark-unknown.png', 'image/png']],
  ['/art/world-map/forest-preview.png', ['art/world-map/forest-preview.png', 'image/png']],
  ['/art/world-map/world-preview.png', ['art/world-map/world-preview.png', 'image/png']],
  ['/art/world-map/diagnostics/forest-normal.png', ['art/world-map/diagnostics/forest-normal.png', 'image/png']],
  ['/art/world-map/diagnostics/world-normal.png', ['art/world-map/diagnostics/world-normal.png', 'image/png']],
  ['/docs/design/character-references-20261210/revision3/lineup.png', ['docs/design/character-references-20261210/revision3/lineup.png', 'image/png']],
  ['/docs/design/character-references-20261210/revision3/lineup.svg', ['docs/design/character-references-20261210/revision3/lineup.svg', 'image/svg+xml']],
  ['/docs/design/character-references-20261210/revision3/mystic-views.png', ['docs/design/character-references-20261210/revision3/mystic-views.png', 'image/png']],
  ['/docs/design/character-references-20261210/revision3/mystic-views.svg', ['docs/design/character-references-20261210/revision3/mystic-views.svg', 'image/svg+xml']],
  ['/docs/design/character-references-20261210/revision3/mystic-native.png', ['docs/design/character-references-20261210/revision3/mystic-native.png', 'image/png']],
  ['/docs/design/character-references-20261210/revision3/mystic-native.svg', ['docs/design/character-references-20261210/revision3/mystic-native.svg', 'image/svg+xml']],
  ['/docs/design/character-references-20261210/revision3/native-scale.png', ['docs/design/character-references-20261210/revision3/native-scale.png', 'image/png']],
  ['/docs/design/character-references-20261210/revision3/native-scale.svg', ['docs/design/character-references-20261210/revision3/native-scale.svg', 'image/svg+xml']],
  ['/docs/design/weapon-references-20261210/weapons.png', ['docs/design/weapon-references-20261210/weapons.png', 'image/png']],
  ['/docs/design/weapon-references-20261210/weapons.svg', ['docs/design/weapon-references-20261210/weapons.svg', 'image/svg+xml']],
  ['/docs/design/weapon-references-20261210/blade.png', ['docs/design/weapon-references-20261210/blade.png', 'image/png']],
  ['/docs/design/weapon-references-20261210/blade.svg', ['docs/design/weapon-references-20261210/blade.svg', 'image/svg+xml']],
  ['/docs/design/weapon-references-20261210/bow.png', ['docs/design/weapon-references-20261210/bow.png', 'image/png']],
  ['/docs/design/weapon-references-20261210/bow.svg', ['docs/design/weapon-references-20261210/bow.svg', 'image/svg+xml']],
  ['/docs/design/weapon-references-20261210/longblade.png', ['docs/design/weapon-references-20261210/longblade.png', 'image/png']],
  ['/docs/design/weapon-references-20261210/longblade.svg', ['docs/design/weapon-references-20261210/longblade.svg', 'image/svg+xml']],
  ['/docs/design/weapon-references-20261210/hammer.png', ['docs/design/weapon-references-20261210/hammer.png', 'image/png']],
  ['/docs/design/weapon-references-20261210/hammer.svg', ['docs/design/weapon-references-20261210/hammer.svg', 'image/svg+xml']],
  ['/docs/design/weapon-references-20261210/rapier.png', ['docs/design/weapon-references-20261210/rapier.png', 'image/png']],
  ['/docs/design/weapon-references-20261210/rapier.svg', ['docs/design/weapon-references-20261210/rapier.svg', 'image/svg+xml']],
  ['/docs/design/weapon-references-20261210/staff.png', ['docs/design/weapon-references-20261210/staff.png', 'image/png']],
  ['/docs/design/weapon-references-20261210/staff.svg', ['docs/design/weapon-references-20261210/staff.svg', 'image/svg+xml']],
  ['/docs/design/weapon-references-20261210/fits.png', ['docs/design/weapon-references-20261210/fits.png', 'image/png']],
  ['/docs/design/weapon-references-20261210/fits.svg', ['docs/design/weapon-references-20261210/fits.svg', 'image/svg+xml']],
  ['/docs/design/weapon-references-20261210/native-scale.png', ['docs/design/weapon-references-20261210/native-scale.png', 'image/png']],
  ['/docs/design/weapon-references-20261210/native-scale.svg', ['docs/design/weapon-references-20261210/native-scale.svg', 'image/svg+xml']],
  ['/docs/design/ui-visual-system/screens/01-camp.png', ['docs/design/ui-visual-system/screens/01-camp.png', 'image/png']],
  ['/docs/design/ui-visual-system/screens/01-camp.svg', ['docs/design/ui-visual-system/screens/01-camp.svg', 'image/svg+xml']],
  ['/docs/design/ui-visual-system/screens/02-service.png', ['docs/design/ui-visual-system/screens/02-service.png', 'image/png']],
  ['/docs/design/ui-visual-system/screens/02-service.svg', ['docs/design/ui-visual-system/screens/02-service.svg', 'image/svg+xml']],
  ['/docs/design/ui-visual-system/screens/03-combat.png', ['docs/design/ui-visual-system/screens/03-combat.png', 'image/png']],
  ['/docs/design/ui-visual-system/screens/03-combat.svg', ['docs/design/ui-visual-system/screens/03-combat.svg', 'image/svg+xml']],
  ['/docs/design/ui-visual-system/screens/04-settlement.png', ['docs/design/ui-visual-system/screens/04-settlement.png', 'image/png']],
  ['/docs/design/ui-visual-system/screens/04-settlement.svg', ['docs/design/ui-visual-system/screens/04-settlement.svg', 'image/svg+xml']],
  ['/docs/design/ui-visual-system/screens/05-component-states.png', ['docs/design/ui-visual-system/screens/05-component-states.png', 'image/png']],
  ['/docs/design/ui-visual-system/screens/05-component-states.svg', ['docs/design/ui-visual-system/screens/05-component-states.svg', 'image/svg+xml']],
  ['/docs/design/ui-visual-system/references/souls-remnant-camp.jpg', ['docs/design/ui-visual-system/references/souls-remnant-camp.jpg', 'image/jpeg']],
  ['/docs/design/ui-visual-system/references/souls-remnant-field-hud.jpg', ['docs/design/ui-visual-system/references/souls-remnant-field-hud.jpg', 'image/jpeg']],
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
