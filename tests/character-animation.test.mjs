import test from 'node:test';
import assert from 'node:assert/strict';
import {
  drawPlayerCharacter,
  drawNpcAnimation,
  getNpcAnimationPose,
  getPlayerAnimationPose,
  getPlayerWeaponGeometry,
  getPlayerBladeSegment,
  getPlayerBladeTrail,
} from '../src/presentation/character-animation.js';
import { PlayerActions } from '../src/domain/player-actions.js';
import blade from '../src/content/weapons/blade.js';
import bow from '../src/content/weapons/bow.js';
import { isMeleeBladeTouchingRect } from '../src/domain/melee-targeting.js';

const npcRoles = ['trainer', 'smith', 'warden', 'keeper'];
const npcModes = ['idle', 'greet', 'service'];

class GraphicsRecorder {
  lines = [];
  rectangles = [];
  paths = [];
  path = [];
  color = 0;
  width = 1;

  clear() { return this; }
  fillStyle(color) { this.color = color; return this; }
  fillRect(x, y, width, height) { this.rectangles.push({ color: this.color, x, y, width, height }); return this; }
  lineStyle(width, color) { this.width = width; this.color = color; return this; }
  lineBetween(...points) { this.lines.push({ points, width: this.width, color: this.color }); return this; }
  beginPath() { this.path = []; return this; }
  moveTo(x, y) { this.path.push([x, y]); return this; }
  lineTo(x, y) { this.path.push([x, y]); return this; }
  closePath() { return this; }
  fillPath() { this.paths.push({ color: this.color, points: this.path }); return this; }
}

function npcPoseSignature(pose) {
  return [pose.mode, pose.bob, pose.gait, pose.turn, pose.gesture];
}

function playerPoseSignature(pose) {
  return [pose.kind, pose.gait, pose.bob, pose.lean, pose.crouch,
    pose.armRaise, pose.swing, pose.weaponAngle, pose.bowDraw, pose.bodyFrame,
    pose.facing, pose.downed, pose.hit];
}

function renderNpc(role, mode, tick) {
  const graphics = new GraphicsRecorder();
  drawNpcAnimation(graphics, 100, 200, role, getNpcAnimationPose(role, tick, mode));
  return graphics;
}

function npcDrawingSignature(graphics) {
  return JSON.stringify({ rectangles: graphics.rectangles, lines: graphics.lines });
}

function npcSilhouetteSignature(graphics) {
  return JSON.stringify({
    rectangles: graphics.rectangles.map(({ x, y, width, height }) => [x, y, width, height]),
    lines: graphics.lines.map(({ points, width }) => [points, width]),
  });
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

test('blade trails end at the actual displayed blade tip throughout both-facing strikes', () => {
  for (const facing of [-1, 1]) {
    for (const kind of ['light1', 'light2', 'heavy', 'air']) {
      const move = blade.moves[kind];
      for (let activeFrame = 0; activeFrame < move.active; activeFrame += 1) {
        const pose = getPlayerAnimationPose({
          facing, grounded: kind !== 'air', move,
          action: { kind, frame: move.start + activeFrame, active: true },
        });
        const geometry = getPlayerWeaponGeometry(100.4, 200.6, pose);
        const trail = getPlayerBladeTrail(100.4, 200.6, pose);
        const graphics = new GraphicsRecorder();
        drawPlayerCharacter(graphics, 100.4, 200.6, pose);
        const bladeOutline = graphics.paths.find(path =>
          path.color === 0x161c29 && path.points.length === 5);

        assert.equal(geometry.length, 23, 'the trail uses the physical art length');
        assert.deepEqual(geometry.tip, bladeOutline.points[2],
          'the shared tip matches the scaled and rounded weapon polygon');
        assert.deepEqual(trail.at(-1), geometry.tip, 'the trail finishes exactly at the sword tip');
        assert.equal(trail.length, 5);
        assert.ok(facing * (geometry.tip[0] - 100.4) > 0, 'the tip follows the actual facing');
        for (const [x, y] of trail) {
          assert.ok(Math.hypot(x - 100.4, y - 200.6) < 65,
            'the trail stays near the player instead of spanning the damage sector');
          assert.ok(Math.hypot(x - geometry.tip[0], y - geometry.tip[1]) < 22,
            'only the most recent short portion of the tip trajectory remains visible');
        }
      }
    }
  }
});

test('blade trails use a short swing history and never inherit damage range or inactive poses', () => {
  const input = {
    facing: -1,
    action: { kind: 'light1', frame: 6, active: true },
  };
  const pose = getPlayerAnimationPose({ ...input, move: { ...blade.moves.light1, range: 0.25 } });
  const wideRangePose = getPlayerAnimationPose({ ...input, move: { ...blade.moves.light1, range: 50 } });
  const trail = getPlayerBladeTrail(100, 200, pose);
  const firstSwing = Math.max(0, pose.swing - 0.25);

  assert.deepEqual(trail, getPlayerBladeTrail(100, 200, wideRangePose),
    'changing a damage range cannot enlarge the visual sword trail');
  assert.deepEqual(trail[0], getPlayerWeaponGeometry(100, 200, {
    ...pose, swing: firstSwing, lean: 0.16 * firstSwing * (1 - pose.recovery),
  }).tip, 'the tail begins no earlier than 0.25 of the current swing');
  for (const inactive of [
    getPlayerAnimationPose(),
    getPlayerAnimationPose({ ...input, action: { kind: 'light1', frame: 3, active: false }, move: blade.moves.light1 }),
    getPlayerAnimationPose({ ...input, action: { kind: 'light1', frame: 10, active: false }, move: blade.moves.light1 }),
    { ...pose, downed: true },
  ]) {
    assert.deepEqual(getPlayerBladeTrail(100, 200, inactive), []);
  }
  for (const weaponId of ['bow', 'staff', 'hammer']) {
    assert.deepEqual(getPlayerBladeTrail(100, 200, pose, weaponId), []);
  }
});

test('巡行刀 active frames only touch bodies crossed by the visible blade sweep', () => {
  for (const direction of [1, -1]) {
    for (const kind of ['light1', 'light2', 'heavy', 'air']) {
      const move = blade.moves[kind];
      let previous = null;
      let nearContact = false;
      let distantContact = false;
      const near = direction * 52;
      const distant = direction * 60;
      for (let frame = move.start; frame < move.start + move.active; frame += 1) {
        const pose = getPlayerAnimationPose({
          facing: direction, grounded: true, weaponId: 'blade', move,
          action: { kind, frame, active: true, direction, end: move.end },
        });
        const segment = getPlayerBladeSegment(0, 25, pose);
        nearContact ||= isMeleeBladeTouchingRect(segment, previous,
          { left: near - 9, right: near + 9, top: -25, bottom: 33 }, 2);
        distantContact ||= isMeleeBladeTouchingRect(segment, previous,
          { left: distant - 9, right: distant + 9, top: -25, bottom: 33 }, 2);
        previous = segment;
      }
      assert.equal(nearContact, true, direction + ' facing ' + kind + ' reaches a nearby target body');
      assert.equal(distantContact, false, direction + ' facing ' + kind + ' cannot hit beyond the visible tip');
    }
  }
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

test('heavy bow draw, full draw, release recoil, and mirrored aim read clearly from weapon geometry', () => {
  const move = bow.moves.heavy;
  const capture = (frame, facing) => {
    const actions = new PlayerActions(bow);
    actions.start('heavy', facing);
    for (let tick = 0; tick < frame; tick += 1) actions.step({ aimDirection: facing });
    const action = actions.snapshot();
    const pose = getPlayerAnimationPose({ action, move, weaponId: 'bow', facing });
    const graphics = new GraphicsRecorder();
    drawPlayerCharacter(graphics, 100, 200, pose, 'bow');
    const handCenters = graphics.rectangles
      .filter(({ color, width, height }) => color === 0x414b58 && width >= 3 && height >= 3)
      .map(({ x, width }) => x + width / 2);
    const projectedHands = handCenters
      .map(x => facing * (x - 100))
      .sort((left, right) => left - right);

    return {
      limbs: graphics.lines.filter(({ color }) => color === 0xb88c5e).map(({ points }) => points),
      drawDistance: projectedHands.length === 2 ? projectedHands[1] - projectedHands[0] : null,
    };
  };

  for (const facing of [-1, 1]) {
    const drawReady = capture(7, facing);
    const drawFull = capture(move.start - 1, facing);
    const release = capture(move.start, facing);
    const recoil = capture(move.start + 1, facing);
    const settled = capture(move.start + 8, facing);

    assert.ok(drawReady.drawDistance > 0, 'both hands remain connected to the drawn bow');
    assert.ok(drawFull.drawDistance > drawReady.drawDistance + 2,
      'the fully drawn hand pulls visibly farther back toward the face');
    assert.notDeepEqual(drawFull.limbs, drawReady.limbs,
      'the bow limbs bend farther forward as the string reaches full draw');
    assert.notDeepEqual(release.limbs, drawFull.limbs,
      'the shot relaxes the bent bow on its existing release frame');
    assert.notDeepEqual(recoil.limbs, settled.limbs,
      'the released bow keeps a brief spring-back shape before settling');
    assert.notDeepEqual(drawFull.limbs, capture(move.start - 1, -facing).limbs,
      'the flexed bow follows the actual left or right aim direction');
  }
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

test('a readied bow uses a distinct idle body silhouette while blades keep the neutral idle', () => {
  const bladePose = getPlayerAnimationPose({ weaponId: 'blade' });
  const bowPose = getPlayerAnimationPose({ weaponId: 'bow' });

  assert.equal(bladePose.bodyAction, 'idle');
  assert.equal(bowPose.bodyAction, 'bowIdle');

  const blade = new GraphicsRecorder();
  const bow = new GraphicsRecorder();
  drawPlayerCharacter(blade, 100, 200, bladePose, 'blade');
  drawPlayerCharacter(bow, 100, 200, bowPose, 'bow');

  assert.notDeepEqual(
    blade.rectangles.map(({ x, y, width, height }) => [x, y, width, height]),
    bow.rectangles.map(({ x, y, width, height }) => [x, y, width, height]),
    'the bow rest stance changes the body raster without changing weapon rules',
  );
});

test('bow shots use six distinct authored silhouettes and the heavy shot uses eight', () => {
  const cases = [
    ['light1', 6],
    ['light2', 6],
    ['air', 6],
    ['heavy', 8],
  ];

  for (const facing of [-1, 1]) {
    for (const [kind, keyframeCount] of cases) {
      const actions = new PlayerActions(bow);
      actions.start(kind, facing);
      const move = bow.moves[kind];
      const bodySignatures = new Map();
      const releaseFrames = [];
      const bodyFrames = [];

      for (let frame = 0; frame < move.end; frame += 1) {
        const action = actions.snapshot();
        const pose = getPlayerAnimationPose({ action, move, weaponId: 'bow', facing });
        bodyFrames.push(pose.bodyFrame);
        if (action.fireProjectile) releaseFrames.push(action.frame);
        const graphics = new GraphicsRecorder();
        drawPlayerCharacter(graphics, 100, 200, pose, 'bow');
        bodySignatures.set(pose.bodyFrame, JSON.stringify({
          body: graphics.rectangles.map(({ x, y, width, height, color }) =>
            [x, y, width, height, color]),
          limbs: graphics.lines.map(({ points, color }) => [points, color]),
        }));
        if (frame < move.end - 1) actions.step();
      }

      assert.deepEqual([...new Set(bodyFrames)], Array.from({ length: keyframeCount }, (_, index) => index),
        kind + ' maps its complete authored bow keyframe sequence to the real action');
      assert.equal(bodySignatures.size, keyframeCount,
        kind + ' changes the complete rendered pose at each keyframe');
      assert.deepEqual(releaseFrames, [move.start],
        kind + ' still releases exactly once on its authoritative fire tick');
    }
  }
});

test('the side-view idle keeps the equipped blade and bow in the player silhouette', () => {
  const blade = new GraphicsRecorder();
  drawPlayerCharacter(blade, 100, 200, getPlayerAnimationPose({ facing: 1 }), 'blade');
  assert.ok(blade.lines.length >= 4, 'the idle blade remains connected to the hand');

  const bow = new GraphicsRecorder();
  drawPlayerCharacter(bow, 100, 200, getPlayerAnimationPose({ facing: 1 }), 'bow');
  assert.ok(bow.lines.length >= 12, 'the idle bow, string, and grip remain visible');
});

test('the short shoulder mantle stays visible with either weapon and facing without a lower case', () => {
  for (const weaponId of ['blade', 'bow']) {
    for (const facing of [-1, 1]) {
      const graphics = new GraphicsRecorder();
      const pose = getPlayerAnimationPose({ weaponId, facing });
      drawPlayerCharacter(graphics, 100, 200, pose, weaponId);
      const [minX, maxX] = facing > 0 ? [70, 99] : [101, 130];
      const mantle = graphics.rectangles.filter(({ color, x, y }) =>
        color === 0xe4ddce && x >= minX && x <= maxX && y >= 168 && y <= 180);
      const visibleRows = new Set(mantle.map(({ y }) => y));
      const visibleArea = mantle.reduce((area, { width, height }) => area + width * height, 0);
      const lowerRear = graphics.rectangles.filter(({ x, y }) =>
        x >= minX && x <= maxX && Math.abs(x - 100) >= 12 && y >= 182 && y <= 189);

      assert.ok(visibleRows.size >= 7 && visibleArea >= 50,
        weaponId + ' keeps a compact pale shoulder mantle visible behind the torso facing ' + facing);
      assert.equal(lowerRear.length, 0,
        weaponId + ' has no separate case below the short mantle facing ' + facing);
    }
  }
});

test('body art follows the same wind-up, strike, and recovery stages as the real action', () => {
  const move = { start: 4, active: 3, end: 14 };
  for (const [frame, active, expected] of [
    [3, false, 'light1Windup'],
    [5, true, 'light1Strike'],
    [9, false, 'light1Recovery'],
  ]) {
    assert.equal(getPlayerAnimationPose({
      action: { kind: 'light1', frame, active }, move,
    }).bodyAction, expected);
  }
});

test('blade light one body keyframes follow the real wind-up, active, and recovery ticks', () => {
  const move = { start: 4, active: 3, end: 14 };
  const frames = Array.from({ length: 14 }, (_, frame) => {
    const action = {
      kind: 'light1',
      frame,
      active: frame >= move.start && frame < move.start + move.active,
    };
    return getPlayerAnimationPose({ tick: 0, action, move });
  });

  assert.deepEqual(frames.slice(0, 4).map(pose => pose.bodyFrame), [0, 0, 1, 2]);
  assert.deepEqual(frames.slice(4, 7).map(pose => pose.bodyFrame), [0, 1, 2]);
  assert.deepEqual(frames.slice(7, 14).map(pose => pose.bodyFrame), [0, 0, 0, 1, 1, 2, 2]);

  for (const [stage, stageFrames] of [
    ['light1Windup', frames.slice(0, 4)],
    ['light1Strike', frames.slice(4, 7)],
    ['light1Recovery', frames.slice(7, 14)],
  ]) {
    const signatures = stageFrames.map(pose => {
      const graphics = new GraphicsRecorder();
      drawPlayerCharacter(graphics, 100, 200, pose, 'blade');
      return JSON.stringify(graphics.rectangles.map(({ x, y, width, height, color }) =>
        [x, y, width, height, color]));
    });
    assert.ok(new Set(signatures).size >= 3, stage + ' changes the rendered body across its real action ticks');
  }
});

test('light two strike body keyframes track the actual action ticks', () => {
  const actions = new PlayerActions(blade);
  actions.start('light2', 1);
  const frames = [];

  for (let frame = 0; frame <= blade.moves.light2.start + blade.moves.light2.active; frame += 1) {
    const action = actions.snapshot();
    frames.push(getPlayerAnimationPose({ action, move: blade.moves.light2 }));
    if (frame < blade.moves.light2.start + blade.moves.light2.active) actions.step();
  }

  assert.deepEqual(
    frames.slice(blade.moves.light2.start, blade.moves.light2.start + blade.moves.light2.active)
      .map(pose => [pose.bodyAction, pose.bodyFrame]),
    [['light2Strike', 0], ['light2Strike', 1], ['light2Strike', 2]],
  );
  assert.equal(frames[blade.moves.light2.start - 1].bodyAction, 'light2Windup',
    'the active motion begins after the real wind-up boundary');
  assert.equal(frames[blade.moves.light2.start + blade.moves.light2.active].bodyAction, 'light2Recovery',
    'the active motion ends at the real recovery boundary');
});

test('light two sword tip descends through each real active frame in both directions', () => {
  for (const facing of [-1, 1]) {
    const actions = new PlayerActions(blade);
    actions.start('light2', facing);
    const move = blade.moves.light2;
    const tipY = [];

    for (let frame = 0; frame < move.start + move.active; frame += 1) {
      const action = actions.snapshot();
      if (action.active) {
        const pose = getPlayerAnimationPose({ action, move, facing });
        tipY.push(getPlayerWeaponGeometry(100, 200, pose).tip[1]);
      }
      if (frame < move.start + move.active - 1) actions.step();
    }

    assert.equal(tipY.length, move.active, 'the original three active ticks remain unchanged');
    assert.ok(tipY.every((value, index) => index === 0 || value > tipY[index - 1]),
      `facing ${facing}: the real second cut moves the blade tip down every active frame`);
  }
});

test('heavy attack samples all nine body keyframes from the real long-form action', () => {
  const actions = new PlayerActions(blade);
  actions.start('heavy', 1);
  const move = blade.moves.heavy;
  const frames = [];

  for (let frame = 0; frame < move.end; frame += 1) {
    frames.push(getPlayerAnimationPose({ action: actions.snapshot(), move }));
    if (frame < move.end - 1) actions.step();
  }

  for (const [stage, stageFrames] of [
    ['heavyWindup', frames.slice(0, move.start)],
    ['heavyStrike', frames.slice(move.start, move.start + move.active)],
    ['heavyRecovery', frames.slice(move.start + move.active)],
  ]) {
    assert.ok(stageFrames.every(pose => pose.bodyAction === stage),
      stage + ' stays aligned to its real PlayerActions phase');
    assert.deepEqual([...new Set(stageFrames.map(pose => pose.bodyFrame))], [0, 1, 2],
      stage + ' uses all three authored body poses');
  }
});

test('blade heavy uses a mirrored overhead wind-up and descending strike on real action ticks', () => {
  const capture = facing => {
    const actions = new PlayerActions(blade);
    actions.start('heavy', facing);
    const frames = [];

    for (let frame = 0; frame < blade.moves.heavy.end; frame += 1) {
      const action = actions.snapshot();
      const pose = getPlayerAnimationPose({ action, move: blade.moves.heavy, facing });
      const geometry = getPlayerWeaponGeometry(100, 200, pose, 'blade');
      frames.push({ action, pose, geometry });
      if (frame < blade.moves.heavy.end - 1) actions.step();
    }
    return frames;
  };
  const right = capture(1);
  const left = capture(-1);
  const idleTip = getPlayerWeaponGeometry(100, 200, getPlayerAnimationPose()).tip;

  assert.ok(right[blade.moves.heavy.start - 1].geometry.tip[1] < idleTip[1] - 18,
    'the last real wind-up frame carries the sword above the head');
  const strike = right.slice(blade.moves.heavy.start,
    blade.moves.heavy.start + blade.moves.heavy.active);
  assert.ok(strike.every(({ pose }) => pose.attackStage === 'strike'));
  assert.ok(strike.every(({ geometry }, index) =>
    index === 0 || geometry.tip[1] >= strike[index - 1].geometry.tip[1]),
  'the sword tip descends continuously through the complete active window');

  for (let frame = 0; frame < right.length; frame += 1) {
    const a = right[frame].geometry;
    const b = left[frame].geometry;
    assert.ok(Math.abs(a.hand[0] + b.hand[0] - 200) <= 1,
      `frame ${frame}: hand mirrors about the player`);
    assert.ok(Math.abs(a.elbow[0] + b.elbow[0] - 200) <= 1,
      `frame ${frame}: elbow mirrors about the player`);
    assert.ok(Math.abs(a.tip[0] + b.tip[0] - 200) <= 1,
      `frame ${frame}: sword tip mirrors about the player`);
    assert.equal(a.hand[1], b.hand[1], `frame ${frame}: mirrored hands keep height`);
    assert.equal(a.elbow[1], b.elbow[1], `frame ${frame}: mirrored elbows keep height`);
    assert.equal(a.tip[1], b.tip[1], `frame ${frame}: mirrored tips keep height`);
    assert.equal(a.length, 23, 'the pose keeps the existing physical blade length');
  }

  for (const frame of [
    blade.moves.heavy.start,
    blade.moves.heavy.start + blade.moves.heavy.active,
    blade.moves.heavy.end - 1,
  ]) {
    const { pose, geometry } = right[frame];
    const graphics = new GraphicsRecorder();
    drawPlayerCharacter(graphics, 100, 200, pose, 'blade');
    const scale = point => [
      Math.round(100 + (Math.round(point[0]) - 100) * 1.1),
      Math.round(200 + (Math.round(point[1]) - 200) * 1.1),
    ];
    assert.deepEqual(graphics.lines[0].points.slice(2, 4), scale(geometry.elbow),
      `frame ${frame}: upper arm ends at its shared elbow geometry`);
    assert.deepEqual(graphics.lines[2].points.slice(0, 2), scale(geometry.elbow),
      `frame ${frame}: forearm begins at the same elbow`);
    assert.deepEqual(graphics.lines[2].points.slice(2, 4), scale(geometry.hand),
      `frame ${frame}: the weapon hand remains connected to the forearm`);
    const bladeOutline = graphics.paths.find(path =>
      path.color === 0x161c29 && path.points.length === 5);
    assert.deepEqual(geometry.tip, bladeOutline.points[2],
      `frame ${frame}: the actual blade tip stays aligned with the outline`);
    if (pose.attackStage === 'strike') {
      assert.deepEqual(getPlayerBladeTrail(100, 200, pose).at(-1), geometry.tip);
    }
  }

  for (const boundary of [
    [blade.moves.heavy.start - 1, blade.moves.heavy.start],
    [blade.moves.heavy.start + blade.moves.heavy.active - 1,
      blade.moves.heavy.start + blade.moves.heavy.active],
    [blade.moves.heavy.end - 1, blade.moves.heavy.end],
  ]) {
    const [before, after] = boundary;
    const next = after === blade.moves.heavy.end
      ? getPlayerWeaponGeometry(100, 200, getPlayerAnimationPose())
      : right[after].geometry;
    const distance = key => Math.hypot(
      right[before].geometry[key][0] - next[key][0],
      right[before].geometry[key][1] - next[key][1],
    );
    assert.ok(distance('hand') <= 12, `${before}→${after}: hand has no stage pop`);
    assert.ok(distance('elbow') <= 12, `${before}→${after}: elbow has no stage pop`);
    assert.ok(distance('tip') <= 20, `${before}→${after}: sword follows a continuous fast swing`);
  }
});

test('dodge body poses follow the real movement and invulnerability ticks', () => {
  const actions = new PlayerActions(blade);
  actions.start('dodge', 1);
  const move = actions.definition();
  const frames = [];

  for (let frame = 0; frame < move.end; frame += 1) {
    const action = actions.snapshot();
    frames.push({ action, pose: getPlayerAnimationPose({ action, move }) });
    if (frame < move.end - 1) actions.step();
  }

  assert.deepEqual(
    [0, 3, 6, 9, 12, 15].map(frame => frames[frame].pose.bodyFrame),
    [0, 1, 2, 3, 4, 5],
  );
  const rendered = [0, 3, 6, 9, 12, 15].map(frame => {
    const graphics = new GraphicsRecorder();
    drawPlayerCharacter(graphics, 100, 200, frames[frame].pose);
    return JSON.stringify(graphics.rectangles.map(({ x, y, width, height, color }) =>
      [x, y, width, height, color]));
  });
  assert.equal(new Set(rendered).size, 6,
    'the real dodge frames reach six different rendered body poses');
  assert.ok(frames.slice(move.start, move.start + move.active)
    .every(({ action, pose }) => pose.bodyAction === 'dodge' && action.active),
    'the authored poses remain a dodge throughout the real invulnerability window');
  assert.ok(frames.slice(move.start + move.active)
    .every(({ action, pose }) => pose.bodyAction === 'dodge' && !action.active),
    'dodge recovery poses continue after invulnerability ends');
  assert.ok(frames.every(({ action, pose }) => pose.facing === action.direction),
    'the dodge silhouette follows the locked direction');
});

test('parry and hurt body poses advance through their authored keyframes', () => {
  const parry = Array.from({ length: 24 }, (_, frame) => getPlayerAnimationPose({
    action: { kind: 'parry', frame, active: frame >= 1 && frame < 8, end: 24 },
  }));
  const hurt = Array.from({ length: 15 }, (_, frame) => getPlayerAnimationPose({
    action: { kind: 'hurt', frame, active: false, end: 15 },
    move: { end: 15 },
  }));

  assert.deepEqual([0, 5, 10, 15, 20].map(frame => parry[frame].bodyFrame), [0, 1, 2, 3, 4]);
  assert.ok(parry.every(pose => pose.bodyAction === 'parry'));
  assert.deepEqual([0, 4, 8, 12].map(frame => hurt[frame].bodyFrame), [0, 1, 2, 3]);
  assert.ok(hurt.every(pose => pose.bodyAction === 'hurt'));
  for (const [kind, poses, sampleFrames] of [
    ['parry', parry, [0, 5, 10, 15, 20]],
    ['hurt', hurt, [0, 4, 8, 12]],
  ]) {
    const rendered = sampleFrames.map(frame => {
      const graphics = new GraphicsRecorder();
      drawPlayerCharacter(graphics, 100, 200, poses[frame], 'blade');
      return JSON.stringify(graphics.rectangles.map(({ x, y, width, height, color }) =>
        [x, y, width, height, color]));
    });
    assert.equal(new Set(rendered).size, rendered.length, kind + ' renders each authored body keyframe');
  }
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

test('NPC idle loops include a planted alternating footstep instead of a static cutout', () => {
  for (const role of npcRoles) {
    const early = getNpcAnimationPose(role, 0, 'idle');
    const later = getNpcAnimationPose(role, 9, 'idle');
    assert.notEqual(early.gait, later.gait, role + ' gait advances over the idle loop');
    assert.equal(Math.abs(early.gait) <= 1 && Math.abs(later.gait) <= 1, true,
      role + ' keeps the idle step bounded');
    assert.equal(getNpcAnimationPose(role, 9, 'service').gait, 0,
      role + ' keeps both feet planted while performing a service');
    assert.notEqual(npcDrawingSignature(renderNpc(role, 'idle', 0)),
      npcDrawingSignature(renderNpc(role, 'idle', 9)),
      role + ' changes feet and weight across idle frames');
  }
});

for (const [role, ticks] of [
  ['trainer', { idle: 36, greet: 18, service: 18, reset: 6 }],
  ['warden', { idle: 43, greet: 61, service: 61, reset: 14 }],
]) {
  test(`${role} renders a full distinct character through idle, greet, service, and reset`, () => {
    const modes = ['idle', 'greet', 'service', 'reset'];
    const frames = modes.map(mode => renderNpc(role, mode, ticks[mode]));

    for (const [index, frame] of frames.entries()) {
      const mode = modes[index];
      assert.ok(frame.rectangles.length >= 18,
        `${role} ${mode} draws a complete pixel body, not just an overlay prop`);
      assert.ok(new Set(frame.rectangles.map(rectangle => rectangle.color)).size >= 5,
        `${role} ${mode} preserves several readable material and outline colors`);
      assert.ok(frame.lines.length >= 1,
        `${role} ${mode} visibly holds or uses its profession tool`);
      const top = Math.min(...frame.rectangles.map(rectangle => rectangle.y));
      const bottom = Math.max(...frame.rectangles.map(rectangle => rectangle.y + rectangle.height));
      assert.ok(top <= 155 && bottom >= 196 && bottom - top <= 90,
        `${role} ${mode} keeps a compact full-body silhouette from head to feet`);
    }

    assert.equal(new Set(frames.map(npcDrawingSignature)).size, modes.length,
      `${role} body and tool geometry change across all four animation modes`);
  });
}

test('trainer and warden use different body silhouettes, not recolors of one shared model', () => {
  const trainer = renderNpc('trainer', 'service', 18);
  const warden = renderNpc('warden', 'service', 61);

  assert.notEqual(npcSilhouetteSignature(trainer), npcSilhouetteSignature(warden),
    'profession identity must come from the drawn silhouette as well as palette');
});

test('keeper animation exposes a readable ledger, records, repeated open-close motion, and archive-light pulse', () => {
  const idle = getNpcAnimationPose('keeper', 12, 'idle');
  const service = getNpcAnimationPose('keeper', 12, 'service');
  assert.ok(idle.glow > 0, 'keeper idle keeps the cyan archive eyes readable');
  assert.equal(service.pages, 1, 'the ledger stack starts at one page');
  assert.equal(service.pageActive, false, 'legacy page flag stays inactive during the open-close gesture');
  assert.notDeepEqual(npcPoseSignature(idle), npcPoseSignature(service));

  const graphics = new GraphicsRecorder();
  drawNpcAnimation(graphics, 100, 200, 'keeper', service);
  const colors = new Set(graphics.rectangles.map(rectangle => rectangle.color));
  assert.ok(colors.has(0x6d3f52), 'the service pose draws the ledger binding');
  assert.ok(colors.has(0xd8ad70), 'the service pose draws the rolled record');
  assert.ok(colors.has(0x77e9f5), 'the service pose draws the cyan archive-light accent');
});

test('keeper repeatedly opens, holds, and closes the ledger with both hands', () => {
  const reading = getNpcAnimationPose('keeper', 48, 'service');
  const closed = getNpcAnimationPose('keeper', 24, 'service');
  const opening = getNpcAnimationPose('keeper', 55, 'service');
  const open = getNpcAnimationPose('keeper', 120, 'service');
  const closing = getNpcAnimationPose('keeper', 180, 'service');
  const closedAgain = getNpcAnimationPose('keeper', 216, 'service');
  const idleEarly = getNpcAnimationPose('keeper', 12, 'idle');
  const idleLater = getNpcAnimationPose('keeper', 312, 'idle');

  assert.equal(closed.bookPhase, 'closed');
  assert.equal(closed.bookOpen, 0);
  assert.equal(opening.bookPhase, 'opening');
  assert.ok(opening.bookOpen > 0 && opening.bookOpen < 1, 'the book opens through an intermediate pose');
  assert.ok(opening.leftPageOpen > opening.rightPageOpen, 'the left page opens before the right page follows');
  assert.equal(open.bookPhase, 'open');
  assert.equal(open.bookOpen, 1, 'the ledger holds fully open');
  assert.equal(closing.bookPhase, 'closing');
  assert.ok(closing.bookOpen > 0 && closing.bookOpen < 1, 'the book closes through an intermediate pose');
  assert.ok(closing.leftPageOpen > closing.rightPageOpen, 'the right page folds back before the left page');
  assert.equal(closedAgain.bookPhase, 'closed');
  assert.equal(closedAgain.bookOpen, 0, 'the cycle returns to the closed book');
  assert.equal(reading.pages, 1, 'the repeated gesture does not change the ledger page count');
  assert.equal(idleEarly.pages, idleLater.pages,
    'the visible page stack stays still while the archivist is idle');

  const atRest = new GraphicsRecorder();
  const closedFrame = new GraphicsRecorder();
  const openFrame = new GraphicsRecorder();
  drawNpcAnimation(atRest, 100, 200, 'keeper', getNpcAnimationPose('keeper', 168, 'idle'));
  drawNpcAnimation(closedFrame, 100, 200, 'keeper', closed);
  drawNpcAnimation(openFrame, 100, 200, 'keeper', open);
  const closedBinding = closedFrame.rectangles.find(rectangle => rectangle.color === 0x6d3f52);
  assert.ok(closedBinding.width > 0 && closedBinding.height > 0, 'the closed book remains visible');
  const openPages = openFrame.rectangles.filter(rectangle => rectangle.color === 0xe7c98e || rectangle.color === 0xb98a5d);
  assert.ok(openPages.length >= 2, 'the open book shows separate left and right pages');
  const handXs = frame => frame.rectangles
    .filter(rectangle => rectangle.color === 0x403582)
    .map(rectangle => rectangle.x)
    .sort((left, right) => left - right);
  assert.ok(handXs(openFrame).length >= 2,
    'both hands remain visible on the open book');
  assert.deepEqual(handXs(openFrame), handXs(closedFrame),
    'both hands stay at the book edges instead of stretching across the body');
});
