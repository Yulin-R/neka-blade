import assert from 'node:assert/strict';

export async function moveMouseToWorldPoint(page, sceneKey, worldPoint) {
  const target = await page.evaluate(({ key, point }) => {
    const game = window.__nekaApp.game;
    const scene = game.scene.getScene(key);
    const camera = scene.cameras.main;
    const canvas = game.canvas;
    const bounds = canvas.getBoundingClientRect();
    const logicalSize = game.scale.baseSize;
    const logicalToBackingX = canvas.width / logicalSize.width;
    const logicalToBackingY = canvas.height / logicalSize.height;
    const backingToCssX = bounds.width / canvas.width;
    const backingToCssY = bounds.height / canvas.height;
    const screenX = camera.x + (point.x - camera.worldView.x) * camera.zoom;
    const screenY = camera.y + (point.y - camera.worldView.y) * camera.zoom;
    const withinViewport = screenX >= camera.x && screenX <= camera.x + camera.width
      && screenY >= camera.y && screenY <= camera.y + camera.height;

    return {
      clientX: bounds.left + screenX * logicalToBackingX * backingToCssX,
      clientY: bounds.top + screenY * logicalToBackingY * backingToCssY,
      screen: { x: screenX, y: screenY },
      withinViewport,
      world: point,
      camera: {
        x: camera.x,
        y: camera.y,
        width: camera.width,
        height: camera.height,
        worldView: {
          x: camera.worldView.x,
          y: camera.worldView.y,
          width: camera.worldView.width,
          height: camera.worldView.height,
        },
        zoom: camera.zoom,
      },
      canvas: {
        left: bounds.left,
        top: bounds.top,
        width: bounds.width,
        height: bounds.height,
        backingWidth: canvas.width,
        backingHeight: canvas.height,
        logicalWidth: logicalSize.width,
        logicalHeight: logicalSize.height,
        logicalToBackingX,
        logicalToBackingY,
        backingToCssX,
        backingToCssY,
      },
    };
  }, { key: sceneKey, point: worldPoint });

  assert.ok(Number.isFinite(target.clientX) && Number.isFinite(target.clientY),
    'the world point projects to finite browser coordinates: ' + JSON.stringify(target));
  assert.ok(target.withinViewport,
    'the aimed world point lies inside the active camera viewport: ' + JSON.stringify(target));
  await page.mouse.move(target.clientX, target.clientY);
  return target;
}
