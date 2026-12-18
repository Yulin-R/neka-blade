import test from 'node:test';
import assert from 'node:assert/strict';
import { drawNpcAnimation, getNpcAnimationPose } from '../src/presentation/character-animation.js';

globalThis.Phaser = { Scene: class {} };
const { CampScene } = await import('../src/scenes/camp-scene.js');

function graphicsRecorder() {
  const graphics = {
    calls: [],
    clear() { this.calls.length = 0; return this; },
  };
  for (const method of ['fillStyle', 'fillRect', 'lineStyle', 'lineBetween',
    'beginPath', 'moveTo', 'lineTo', 'closePath', 'fillPath']) {
    graphics[method] = (...args) => {
      graphics.calls.push([method, ...args]);
      return graphics;
    };
  }
  return graphics;
}

function setup(role) {
  const scene = new CampScene();
  const npc = {
    id: role, role, x: 450, motionMode: 'idle', resetStartedAt: null,
    group: {
      setY(y) { this.y = y; return this; },
      setAngle(angle) { this.angle = angle; return this; },
    },
    motionArt: graphicsRecorder(),
  };
  const app = { activeCampService: role };
  globalThis.window = { __nekaApp: app };
  Object.assign(scene, { npcs: [npc], nearbyNpc: npc, animationTick: 99 });
  scene.updateNpcAnimations();
  assert.equal(npc.motionMode, 'service');
  return { scene, npc, app };
}

function assertPose({ npc }, mode, tick) {
  const pose = getNpcAnimationPose(npc.role, tick, mode);
  const graphics = graphicsRecorder();
  drawNpcAnimation(graphics, 450, 448 + pose.bob, npc.role, pose);
  assert.deepEqual(npc.motionArt.calls, graphics.calls, `renders ${mode} at pose tick ${tick}`);
  assert.equal(npc.group.y, 448 + pose.bob);
  assert.equal(npc.group.angle, pose.turn);
  assert.equal(npc.x, 450, 'animation keeps the NPC at its service point');
}

for (const role of ['trainer', 'smith', 'warden', 'keeper']) {
  for (const nearby of [true, false]) {
    test(`${role} closes service through reset before returning to ${nearby ? 'greet' : 'idle'}`, () => {
      const sample = setup(role);
      sample.app.activeCampService = null;
      sample.scene.nearbyNpc = nearby ? sample.npc : null;
      sample.scene.animationTick = 100;
      sample.scene.updateNpcAnimations();
      assert.equal(sample.npc.resetStartedAt, 100, 'closing service starts reset even while nearby');
      assertPose(sample, 'reset', 0);

      sample.scene.animationTick = 117;
      sample.scene.updateNpcAnimations();
      assertPose(sample, 'reset', 17);
      sample.scene.animationTick = 118;
      sample.scene.updateNpcAnimations();
      assert.equal(sample.npc.resetStartedAt, null);
      assertPose(sample, nearby ? 'greet' : 'idle', 118);
    });
  }

  test(`${role} preserves reset while proximity changes and immediately accepts reopened service`, () => {
    const sample = setup(role);
    sample.app.activeCampService = null;
    sample.scene.animationTick = 100;
    sample.scene.updateNpcAnimations();
    assertPose(sample, 'reset', 0);

    sample.scene.nearbyNpc = null;
    sample.scene.animationTick = 108;
    sample.scene.updateNpcAnimations();
    assert.equal(sample.npc.resetStartedAt, 100, 'leaving interaction range does not restart reset');
    assertPose(sample, 'reset', 8);

    sample.app.activeCampService = role;
    sample.scene.nearbyNpc = sample.npc;
    sample.scene.animationTick = 109;
    sample.scene.updateNpcAnimations();
    assert.equal(sample.npc.resetStartedAt, null, 'reopening service cancels the remaining reset');
    assertPose(sample, 'service', 109);

    sample.app.activeCampService = null;
    sample.scene.animationTick = 110;
    sample.scene.updateNpcAnimations();
    assert.equal(sample.npc.resetStartedAt, 110, 'closing the reopened service starts a fresh reset');
    assertPose(sample, 'reset', 0);
  });
}
