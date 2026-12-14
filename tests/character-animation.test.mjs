import test from 'node:test';
import assert from 'node:assert/strict';
import {
  drawPlayerCharacter,
  getNpcAnimationPose,
  getPlayerAnimationPose,
} from '../src/presentation/character-animation.js';

const npcRoles = ['trainer', 'smith', 'warden', 'keeper'];
const npcModes = ['idle', 'greet', 'service'];

class GraphicsRecorder {
  lines = [];
  rectangles = [];
  color = 0;
  width = 1;

  clear() { return this; }
  fillStyle(color) { this.color = color; return this; }
  fillRect(x, y, width, height) { this.rectangles.push({ color: this.color, x, y, width, height }); return this; }
  lineStyle(width, color) { this.width = width; this.color = color; return this; }
  lineBetween(...points) { this.lines.push({ points, width: this.width, color: this.color }); return this; }
  beginPath() { return this; }
  moveTo() { return this; }
  lineTo() { return this; }
  closePath() { return this; }
  fillPath() { return this; }
}

function npcPoseSignature(pose) {
  return [pose.mode, pose.bob, pose.turn, pose.gesture];
}

function playerPoseSignature(pose) {
  return [pose.kind, pose.gait, pose.bob, pose.lean, pose.crouch,
    pose.armRaise, pose.swing, pose.weaponAngle, pose.bowDraw, pose.facing, pose.downed, pose.hit];
}

test('player idle and movement poses are deterministic and follow the movement phase', () => {
  const idleInput = { tick: 24, action: { kind: 'idle', frame: 0, active: false } };
  assert.deepEqual(getPlayerAnimationPose(idleInput), getPlayerAnimationPose(idleInput));

  const movingForward = getPlayerAnimationPose({
    moving: true, moveSpeed: 90, walkPhase: 0.7,
  });
  const movingOpposite = getPlayerAnimationPose({
    moving: true, moveSpeed: 90, walkPhase: 0.7 + Math.PI,
  });

  assert.notEqual(movingForward.gait, 0, 'movement produces a visible gait');
  assert.ok(Math.abs(movingForward.gait + movingOpposite.gait) < 1e-9,
    'opposite gait phases exchange the supporting step');
  assert.notDeepEqual(playerPoseSignature(movingForward),
    playerPoseSignature(getPlayerAnimationPose({ tick: 24 })));
});

test('player attack poses distinguish wind-up, active strike, recovery, and heavy attacks', () => {
  const move = { start: 4, active: 3, end: 14 };
  const windUp = getPlayerAnimationPose({
    action: { kind: 'light1', frame: 3, active: false }, move,
  });
  const strike = getPlayerAnimationPose({
    action: { kind: 'light1', frame: 5, active: true }, move,
  });
  const recovery = getPlayerAnimationPose({
    action: { kind: 'light1', frame: 9, active: false }, move,
  });
  const heavy = getPlayerAnimationPose({
    action: { kind: 'heavy', frame: 5, active: true }, move,
  });

  assert.equal(windUp.swing, 0);
  assert.ok(strike.swing > 0);
  assert.equal(recovery.swing, 0);
  assert.notDeepEqual(playerPoseSignature(windUp), playerPoseSignature(strike));
  assert.notDeepEqual(playerPoseSignature(strike), playerPoseSignature(recovery));
  assert.notDeepEqual(playerPoseSignature(strike), playerPoseSignature(heavy));
  assert.deepEqual(strike, getPlayerAnimationPose({
    action: { kind: 'light1', frame: 5, active: true }, move,
  }), 'the same action frame always produces the same pose');
});

test('bow draw is released at the shot and does not tense again during recovery', () => {
  const move = { start: 3, active: 3, end: 15, projectile: true };
  const windup = getPlayerAnimationPose({
    action: { kind: 'light1', frame: 2, active: false, aimAngle: Math.PI / 4 }, move, weaponId: 'bow',
  });
  const shot = getPlayerAnimationPose({
    action: { kind: 'light1', frame: 3, active: true, aimAngle: Math.PI / 4, fireProjectile: true },
    move, weaponId: 'bow',
  });
  const recovery = getPlayerAnimationPose({
    action: { kind: 'light1', frame: 9, active: false, aimAngle: Math.PI / 4 }, move, weaponId: 'bow',
  });

  assert.equal(windup.attackStage, 'windup');
  assert.ok(windup.bowDraw > 0);
  assert.equal(shot.attackStage, 'strike');
  assert.equal(shot.bowDraw, 0);
  assert.equal(shot.fireProjectile, true);
  assert.equal(recovery.attackStage, 'recovery');
  assert.equal(recovery.bowDraw, 0);
  assert.equal(recovery.aimAngle, Math.PI / 4);
});

test('the equipped bow stays visible at rest and a diagonal aim turns its bow geometry', () => {
  const idleGraphics = new GraphicsRecorder();
  const idlePose = getPlayerAnimationPose({ weaponId: 'bow', facing: -1 });
  drawPlayerCharacter(idleGraphics, 100, 200, idlePose, 'bow');

  assert.ok(idleGraphics.lines.length >= 12, 'idle pose contains the bow limbs, string and linked grip');

  const aimingGraphics = new GraphicsRecorder();
  const aimingPose = getPlayerAnimationPose({
    weaponId: 'bow',
    facing: 1,
    action: { kind: 'light1', frame: 2, active: false, aimAngle: Math.PI / 4 },
    move: { start: 3, active: 3, end: 15, projectile: true },
  });
  drawPlayerCharacter(aimingGraphics, 100, 200, aimingPose, 'bow');

  assert.ok(aimingGraphics.lines.length > idleGraphics.lines.length,
    'draw pose adds a connected drawing hand and arrow nock');
  assert.notDeepEqual(aimingGraphics.lines.slice(2, 8), idleGraphics.lines.slice(2, 8),
    'bow limbs rotate with the diagonal aim vector');
});

test('player parry, dodge, hurt, and downed states each produce a distinct pose', () => {
  const poses = [
    getPlayerAnimationPose({ action: { kind: 'idle', frame: 0, active: false } }),
    getPlayerAnimationPose({ action: { kind: 'parry', frame: 3, active: true } }),
    getPlayerAnimationPose({ facing: -1, action: { kind: 'dodge', frame: 5, active: true, direction: -1 } }),
    getPlayerAnimationPose({ action: { kind: 'hurt', frame: 2, active: false }, move: { end: 15 } }),
    getPlayerAnimationPose({ action: { kind: 'idle', frame: 0, active: false }, downed: true }),
  ];
  const signatures = poses.map(playerPoseSignature);

  assert.equal(new Set(signatures.map(signature => JSON.stringify(signature))).size, poses.length,
    'idle, parry, dodge, hurt, and downed must not collapse to the same pose');
  assert.equal(poses[1].armRaise, 1, 'parry raises the weapon arm');
  assert.ok(poses[2].crouch > 0, 'dodge tucks the body');
  assert.ok(poses[3].lean < 0, 'hurt recoils the body');
  assert.equal(poses[4].downed, true);
  assert.equal(poses[4].kind, 'downed');
});

test('hurt recoil leans opposite the incoming attack direction', () => {
  const attackFromLeft = getPlayerAnimationPose({
    action: { kind: 'hurt', frame: 2, active: false }, hurtDirection: 1, hit: true,
  });
  const attackFromRight = getPlayerAnimationPose({
    action: { kind: 'hurt', frame: 2, active: false }, hurtDirection: -1, hit: true,
  });

  assert.ok(attackFromLeft.lean < 0, 'a hit originating on the left recoils the torso right');
  assert.ok(attackFromRight.lean > 0, 'a hit originating on the right recoils the torso left');
  assert.equal(attackFromLeft.hit, true, 'the real hit state can drive the flash palette');
  assert.notDeepEqual(playerPoseSignature(attackFromLeft), playerPoseSignature(attackFromRight));
});

test('each NPC role has deterministic and role-specific idle, greeting, and service poses', () => {
  const poses = new Map();
  for (const role of npcRoles) {
    for (const mode of npcModes) {
      const pose = getNpcAnimationPose(role, 17, mode);
      assert.deepEqual(pose, getNpcAnimationPose(role, 17, mode),
        role + ' ' + mode + ' pose is deterministic');
      poses.set(role + ':' + mode, pose);
    }
  }

  for (const role of npcRoles) {
    const idle = poses.get(role + ':idle');
    const greet = poses.get(role + ':greet');
    const service = poses.get(role + ':service');
    assert.notDeepEqual(npcPoseSignature(idle), npcPoseSignature(greet),
      role + ' greeting changes its pose');
    assert.notDeepEqual(npcPoseSignature(greet), npcPoseSignature(service),
      role + ' service action differs from greeting');
    assert.notDeepEqual(npcPoseSignature(service), npcPoseSignature(idle),
      role + ' service action differs from idle');
  }

  for (const mode of npcModes) {
    const signatures = npcRoles.map(role => JSON.stringify(
      npcPoseSignature(poses.get(role + ':' + mode))));
    assert.equal(new Set(signatures).size, npcRoles.length,
      mode + ' poses are distinguishable across all four NPC roles');
  }
});
