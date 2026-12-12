import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS } from '../src/content/weapons/index.js';

globalThis.Phaser = { Scene: class {} };
const { ExpeditionScene } = await import('../src/scenes/expedition-scene.js');

function strike({ direction = 1, forward = 21, dy = 2, kind = 'heavy', active = true, alive = true } = {}) {
  const scene = new ExpeditionScene();
  const hits = [];
  Object.assign(scene, {
    weapon: WEAPONS.blade, weaponId: 'blade',
    lastAction: { kind, active, direction, id: 1, talentDamageBonus: 0 },
    player: { x: 999, y: 422, body: { center: { x: 799 } } },
    enemies: [{ typeId: 'crossbowman', combat: { alive },
      state: { x: 799 + direction * forward, y: 420 + dy, direction: -direction } }],
    applyEnemyHit: (...args) => hits.push(args),
  });
  scene.resolveMeleeHit();
  return hits;
}

test('active blade moves hit enemies touching the front of the player in both directions', () => {
  for (const direction of [-1, 1]) {
    for (const kind of ['light1', 'light2', 'air', 'heavy']) {
      const hits = strike({ direction, kind });
      assert.equal(hits.length, 1, `${kind}, direction ${direction}: a target 21px ahead is hittable`);
      assert.equal(hits[0][1], 'player-action:1');
      assert.equal(hits[0][2], kind);
    }
  }
});

test('close melee hits retain facing, action-active and living-target gates', () => {
  for (const direction of [-1, 1]) {
    assert.equal(strike({ direction, forward: -21 }).length, 0);
    assert.equal(strike({ direction, active: false }).length, 0);
    assert.equal(strike({ direction, alive: false }).length, 0);
    assert.equal(strike({ direction, kind: 'parry' }).length, 0);
  }
});

test('melee reach keeps its existing tip origin and its 0.95-radian facing sector', () => {
  const reach = 22 + WEAPONS.blade.moves.heavy.range * 32;
  for (const direction of [-1, 1]) {
    assert.equal(strike({ direction, forward: reach - 0.001, dy: 0 }).length, 1);
    assert.equal(strike({ direction, forward: reach + 0.001, dy: 0 }).length, 0);
    const edgeY = 44 * Math.tan(0.95);
    for (const sign of [-1, 1]) {
      assert.equal(strike({ direction, forward: 44, dy: sign * (edgeY - 0.001) }).length, 1);
      assert.equal(strike({ direction, forward: 44, dy: sign * (edgeY + 0.001) }).length, 0);
    }
  }
});
