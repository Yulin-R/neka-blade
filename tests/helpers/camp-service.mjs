import assert from 'node:assert/strict';

export async function approachCampNpc(page, id) {
  const state = await page.evaluate(() => window.__nekaFormal.snapshot());
  assert.equal(state.scene, 'Camp', 'NPC services are only available in the camp');
  if (state.activeCampService) await closeCampService(page);

  await page.waitForFunction(npcId => {
    const snapshot = window.__nekaFormal.snapshot();
    return snapshot.scene === 'Camp' && Number.isFinite(snapshot.campNpcPositions?.[npcId]);
  }, id, { timeout: 8000 });
  const current = await page.evaluate(() => window.__nekaFormal.snapshot());
  const target = current.campNpcPositions[id];
  assert.equal(Number.isFinite(target), true, 'the camp snapshot exposes NPC ' + id);
  if (current.nearbyCampNpc !== id) {
    const key = target > current.player.x ? 'ArrowRight' : 'ArrowLeft';
    await page.bringToFront();
    await page.keyboard.down(key);
    try {
      try {
        await page.waitForFunction(npcId => window.__nekaFormal.snapshot().nearbyCampNpc === npcId,
          id, { timeout: 15000 });
      } catch (error) {
        const movementAtTimeout = await page.evaluate(npcId => {
          const snapshot = window.__nekaFormal.snapshot();
          const camp = window.__nekaApp.game.scene.getScene('Camp');
          return {
            requestedNpc: npcId,
            playerX: snapshot.player.x,
            targetNpcX: snapshot.campNpcPositions?.[npcId],
            nearbyCampNpc: snapshot.nearbyCampNpc,
            simulationTicks: snapshot.simulationTicks,
            scene: snapshot.scene,
            appScene: window.__nekaApp.currentScene,
            pageVisibility: document.visibilityState,
            pageHasFocus: document.hasFocus(),
            gameLoopRunning: window.__nekaApp.game.loop.running,
            campSceneStatus: camp.sys.settings.status,
            activeCampService: snapshot.activeCampService,
            keyboardKeyDown: {
              left: camp.cursors.left.isDown || camp.leftKey.isDown,
              right: camp.cursors.right.isDown || camp.rightKey.isDown,
            },
          };
        }, id);
        throw new Error(
          `${error.message}\nCamp NPC approach at timeout:\n${JSON.stringify(movementAtTimeout, null, 2)}`,
          { cause: error },
        );
      }
    } finally {
      await page.keyboard.up(key);
    }
  }
}

export async function openCampService(page, id) {
  const state = await page.evaluate(() => window.__nekaFormal.snapshot());
  if (state.activeCampService === id) return;
  await approachCampNpc(page, id);
  await page.keyboard.press('e');
  await page.waitForFunction(npcId => window.__nekaFormal.snapshot().activeCampService === npcId,
    id, { timeout: 5000 });
}

export async function closeCampService(page) {
  const open = await page.evaluate(() => window.__nekaFormal.snapshot().activeCampService);
  if (!open) return;
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__nekaFormal.snapshot().activeCampService === null,
    null, { timeout: 5000 });
}
