import { getWandererFrame } from './wanderer-pixels.js';

const PALETTE = {
  outline: 0x161c29,
  wool: 0x314a6a,
  cuff: 0x547a9e,
  steel: 0x94a8b6,
  edge: 0xd2dce0,
  brass: 0xd6b279,
  binding: 0x414b58,
  bow: 0xb88c5e,
};
const ATTACKS = ['light1', 'light2', 'heavy', 'air'];

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const smooth = value => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};
const round = value => Math.round(value);

function fillRect(graphics, x, y, width, height, color, alpha = 1) {
  graphics.fillStyle(color, alpha).fillRect(round(x), round(y), round(width), round(height));
}

function polygon(graphics, points, color, alpha = 1) {
  graphics.fillStyle(color, alpha).beginPath();
  points.forEach(([x, y], index) => {
    if (index === 0) graphics.moveTo(round(x), round(y));
    else graphics.lineTo(round(x), round(y));
  });
  graphics.closePath().fillPath();
}

export function getPlayerAnimationPose({
  tick = 0,
  facing = 1,
  moving = false,
  moveSpeed = 0,
  walkPhase = 0,
  grounded = true,
  velocityY = 0,
  action = { kind: 'idle', frame: 0, active: false, aimAngle: 0 },
  move = null,
  weaponId = 'blade',
  hurtDirection = 1,
  downed = false,
  hit = false,
} = {}) {
  const kind = downed ? 'downed' : action?.kind ?? 'idle';
  const frame = action?.frame ?? 0;
  const facingSign = facing < 0 ? -1 : 1;
  const walking = moving && grounded && kind === 'idle';
  const gait = moving ? Math.sin(walkPhase) * clamp(moveSpeed / 180) : 0;
  const idle = Math.sin(tick * Math.PI / 24);
  const pose = {
    kind, gait, bob: moving ? -Math.abs(Math.cos(walkPhase)) * 1.2 : idle * 0.55,
    lean: 0, crouch: 0, armRaise: 0, swing: 0, weaponAngle: -0.9,
    bowDraw: 0, aimAngle: Number.isFinite(action?.aimAngle) ? action.aimAngle : 0,
    fireProjectile: Boolean(action?.fireProjectile),
    facing: facingSign, airborne: !grounded, hit, downed, walking,
    step: Math.floor((((walkPhase / (2 * Math.PI)) % 1 + 1) % 1) * 6),
    idleFrame: Math.floor((tick % 72) / 18), attackStage: null, recovery: 0,
  };

  if (!grounded) {
    pose.bob = velocityY < 0 ? -1.5 : 1.5;
    pose.crouch = velocityY < 0 ? 0.3 : 0;
    pose.lean = velocityY < 0 ? 0.12 : -0.08;
  }

  if (ATTACKS.includes(kind)) {
    const start = move?.start ?? 0;
    const active = move?.active ?? 1;
    const end = action?.end ?? move?.end ?? start + active + 1;
    const swingProgress = frame < start
      ? 0
      : frame < start + active
        ? smooth((frame - start + 1) / active)
        : 1;
    const recovery = smooth((frame - start - active) / Math.max(1, end - start - active));
    const second = kind === 'light2';
    const heavy = kind === 'heavy';
    pose.attackStage = frame < start ? 'windup' : action?.active ? 'strike' : 'recovery';
    pose.recovery = recovery;
    pose.lean = frame < start ? -0.18 * smooth(frame / Math.max(1, start))
      : 0.16 * swingProgress * (1 - recovery);
    pose.crouch = heavy ? 2 * (frame < start ? smooth(frame / Math.max(1, start)) : 1 - recovery) : 0;
    pose.armRaise = frame < start ? smooth(frame / Math.max(1, start)) : 1 - recovery;
    pose.swing = action?.active ? swingProgress : 0;
    pose.weaponAngle = frame < start
      ? -0.9 - 1.1 * smooth(frame / Math.max(1, start))
      : -2 + 2.85 * swingProgress - 0.45 * recovery;
    if (second) pose.weaponAngle -= frame < start ? 0.22 : 0;
  } else if (kind === 'parry') {
    pose.armRaise = frame < 7 ? 1 : 1 - smooth((frame - 7) / 17);
    pose.weaponAngle = -1.85 + 0.85 * smooth((frame - 7) / 17);
    pose.lean = -0.08 * pose.armRaise;
  } else if (kind === 'dodge') {
    const tuck = smooth(frame / 3) * (1 - smooth((frame - 12) / 5));
    pose.crouch = 7 * tuck;
    pose.lean = 0.22 * (action?.direction ?? facing);
    pose.bob = 0;
    pose.weaponAngle = -1.8 + 1.2 * smooth(frame / 18);
  } else if (kind === 'hurt') {
    const recover = 1 - smooth(frame / Math.max(1, move?.end ?? 15));
    pose.lean = -Math.sign(hurtDirection || 1) * 0.34 * recover;
    pose.crouch = 2 * recover;
    pose.weaponAngle = -0.15;
  } else if (kind === 'downed') {
    pose.lean = facing * 0.8;
    pose.crouch = 13;
    pose.bob = 3;
  } else if (kind === 'jump') {
    pose.crouch = velocityY < 0 ? 0 : 2;
    pose.armRaise = velocityY < 0 ? 0.45 : 0.1;
  } else if (kind === 'idle' && !grounded) {
    pose.kind = 'jump';
  }

  if (move?.projectile && ATTACKS.includes(kind)) {
    const start = move.start ?? 1;
    const draw = smooth(frame / Math.max(1, start));
    const recovery = smooth((frame - start - move.active) / Math.max(1, move.end - start - move.active));
    pose.armRaise = frame < start ? 0.25 + draw * 0.55 : action?.active ? 0.3 : 0.2 * (1 - recovery);
    pose.lean = frame < start ? -0.08 * draw : action?.active ? 0.12 : 0.04 * (1 - recovery);
    if (weaponId === 'bow') pose.bowDraw = frame < start ? draw : 0;
  }
  return pose;
}

// Reference coordinates: [36,65] is the floor anchor in the 72×72 cell.
export function drawPlayerCharacter(graphics, x, groundY, pose, weaponId = 'blade') {
  graphics.clear();
  const f = pose.facing;
  const ox = round(x);
  const oy = round(groundY);
  const resting = pose.kind === 'idle' && !pose.walking && !pose.airborne && weaponId !== 'bow';
  const walking = pose.walking;
  const jumping = pose.kind === 'jump';
  const frame = resting ? getWandererFrame('front', 'idle', pose.idleFrame)
    : pose.downed ? getWandererFrame('side')
    : walking || jumping ? getWandererFrame('side', 'walk', jumping ? 1 : pose.step)
    : getWandererFrame('side', 'combat');
  const flash = color => pose.hit && color !== PALETTE.outline && color !== 0x101722
    ? 0xe8cfae : color;

  if (pose.downed) {
    // Lay the profile on its side while preserving the hood and short boots.
    const left = Math.min(...frame.map(([px]) => px));
    const right = Math.max(...frame.map(([px, , width]) => px + width));
    for (const [px, py, width, color] of frame) {
      const floorDistance = f === 1 ? px - left : right - px - width;
      fillRect(graphics, ox + f * (42 - py) - (f < 0 ? 1 : 0), oy - floorDistance - width,
        1, width, flash(color));
    }
    return;
  }

  const offset = py => {
    const upper = clamp((59 - py) / 19);
    const lean = pose.kind === 'hurt' ? -pose.lean * f * 16 : pose.lean * 16;
    return [round(lean * upper), round(pose.crouch * upper * 0.65)];
  };
  for (const [px, py, width, color] of frame) {
    const [dx, dy] = resting || walking ? [0, 0] : offset(py);
    const localX = px - 36 + dx;
    fillRect(graphics, ox + (resting || f > 0 ? localX : -localX - width), oy + py - 65 + dy,
      width, 1, flash(color));
  }
  if (resting || walking || jumping) return;

  const [dx, dy] = offset(42);
  const shoulder = [ox + f * (1 + dx), oy - 23 + dy];
  const point = (x, y) => [shoulder[0] + x * f, shoulder[1] + y];
  const draw = (hand, forearm, from = shoulder) => {
    const elbow = point(...forearm);
    stroke(graphics, from, elbow, 6, flash(PALETTE.wool));
    stroke(graphics, elbow, hand, 5, flash(PALETTE.cuff));
    fillRect(graphics, hand[0] - 2, hand[1] - 2, 5, 5, PALETTE.outline);
    fillRect(graphics, hand[0] - 1, hand[1] - 1, 3, 3, flash(PALETTE.binding));
    fillRect(graphics, hand[0] - 1, hand[1] - 2, 3, 1, flash(PALETTE.brass));
  };

  if (weaponId === 'bow') {
    const aiming = Boolean(pose.attackStage);
    const forward = aiming ? [Math.cos(pose.aimAngle), Math.sin(pose.aimAngle)] : [f, 0];
    const across = [-forward[1], forward[0]];
    const grip = aiming
      ? [shoulder[0] + forward[0] * 17, shoulder[1] + forward[1] * 13 + 2]
      : point(8, 6);
    const bowPoint = (ahead, side) => [grip[0] + forward[0] * ahead + across[0] * side,
      grip[1] + forward[1] * ahead + across[1] * side];
    const tip1 = bowPoint(-4, -13);
    const tip2 = bowPoint(-4, 13);
    const nock = bowPoint(-4 - pose.bowDraw * 10, 0);
    draw(grip, aiming ? [6, 5] : [6, 8]);
    const span = [tip1, bowPoint(1, -7), grip, bowPoint(1, 7), tip2];
    for (let i = 1; i < span.length; i += 1) stroke(graphics, span[i - 1], span[i], 3, PALETTE.bow);
    line(graphics, tip1, nock, 1, PALETTE.edge);
    line(graphics, tip2, nock, 1, PALETTE.edge);
    if (pose.attackStage === 'windup') {
      draw(nock, [-1, 6], point(4, 1));
      line(graphics, nock, bowPoint(10, 0), 1, PALETTE.brass);
    }
    return;
  }

  const arm = pose.armRaise;
  const hit = pose.attackStage === 'strike';
  const recover = pose.attackStage === 'recovery';
  const second = pose.kind === 'light2';
  const hand = hit ? point(9 + 10 * pose.swing, (second ? 8 : -4) + 7 * pose.swing)
    : recover ? point(19 - 13 * pose.recovery, 4 + pose.recovery * 4)
    : point(6 + arm * 5, 8 - arm * 11);
  draw(hand, hit ? [7, 5] : [2, 6]);
  if (weaponId === 'bow') return;

  let angle = pose.weaponAngle;
  if (pose.attackStage === 'windup') angle = second ? -0.65 - arm * 0.65 : -1.1 - arm * 0.65;
  if (hit) angle = second ? 0.75 - 1.35 * pose.swing : -1.25 + 1.95 * pose.swing;
  if (recover) angle = (second ? -0.6 : 0.7) * (1 - pose.recovery) - pose.recovery * 0.95;
  // A descending visual tip may skim the floor but cannot travel below the actor's sole.
  const length = weaponId === 'glaive' ? 33 : weaponId === 'hammer' ? 18 : weaponId === 'rapier' ? 28 : 23;
  if (!pose.airborne) angle = Math.min(angle, Math.asin(clamp((oy - hand[1] - 2) / length)));
  const axis = weaponId === 'staff' ? [Math.cos(pose.aimAngle), Math.sin(pose.aimAngle)]
    : [f * Math.cos(angle), Math.sin(angle)];
  drawWeapon(graphics, hand, axis, length, weaponId, pose.fireProjectile);
}

function line(graphics, from, to, width, color) {
  graphics.lineStyle(width, color, 1).lineBetween(round(from[0]), round(from[1]), round(to[0]), round(to[1]));
}

function stroke(graphics, from, to, width, color) {
  line(graphics, from, to, width, PALETTE.outline);
  line(graphics, from, to, Math.max(1, width - 2), color);
}

function drawWeapon(graphics, hand, axis, length, id, fired) {
  const at = (along, cross = 0) => [hand[0] + along * axis[0] - cross * axis[1],
    hand[1] + along * axis[1] + cross * axis[0]];
  const grip = at(3);
  const tip = at(length);
  stroke(graphics, at(-3), grip, 4, PALETTE.binding);
  if (id === 'hammer' || id === 'staff') {
    stroke(graphics, grip, tip, 4, PALETTE.brass);
    polygon(graphics, [at(length - 4, -5), at(length + 3, -5), at(length + 3, 5), at(length - 4, 5)], PALETTE.outline);
    polygon(graphics, [at(length - 3, -4), at(length + 2, -4), at(length + 2, 3), at(length - 3, 3)],
      id === 'staff' ? fired ? 0xffd47c : 0xc4a4f5 : PALETTE.steel);
    return;
  }
  line(graphics, at(3, -4), at(3, 4), 3, PALETTE.outline);
  line(graphics, at(3, -3), at(3, 3), 1, PALETTE.brass);
  const start = id === 'glaive' ? 14 : 4;
  if (id === 'glaive') stroke(graphics, grip, at(start), 4, PALETTE.binding);
  const width = id === 'rapier' ? 2 : id === 'glaive' ? 4 : 3;
  polygon(graphics, [at(start, -width), at(length - 6, -width), tip, at(length - 5, width), at(start, width)], PALETTE.outline);
  polygon(graphics, [at(start + 1, 1 - width), at(length - 7, 1 - width), at(length - 2), at(length - 6, width - 1), at(start + 1, width - 1)], PALETTE.steel);
  line(graphics, at(start + 2, width - 1), at(length - 6, width - 1), 1, PALETTE.edge);
}

export function getNpcAnimationPose(role, tick, mode = 'idle') {
  const roleOffset = { trainer: 0, smith: 13, warden: 29, keeper: 47 }[role] ?? 0;
  const phase = ((tick + roleOffset) % 72) / 72;
  const wave = Math.sin(phase * Math.PI * 2);
  const idleAmplitude = { trainer: 1, smith: 0, warden: 2, keeper: 1 }[role] ?? 1;
  const pose = {
    mode, bob: mode === 'idle' ? Math.round(wave * idleAmplitude) : Math.round(wave),
    turn: 0, gesture: 0,
  };
  if (mode === 'idle') {
    pose.gesture = Math.max(0, wave) * ({ trainer: 3, smith: 4, warden: 2, keeper: 3 }[role] ?? 2);
  } else if (mode === 'reset') {
    const returnToRest = 1 - smooth(tick / 18);
    pose.turn = returnToRest * ({ trainer: 2, smith: 4, warden: 1, keeper: 2.5 }[role] ?? 1.5);
    pose.gesture = returnToRest * ({ trainer: 7, smith: 9, warden: 6, keeper: 7 }[role] ?? 6);
  } else if (mode === 'greet') {
    pose.turn = wave * ({ trainer: 1, smith: 0.5, warden: 3, keeper: 1.5 }[role] ?? 1);
    pose.gesture = Math.max(0, wave) * ({ trainer: 4, smith: 3, warden: 6, keeper: 5 }[role] ?? 4);
  } else if (mode === 'service') {
    pose.gesture = (0.5 + wave * 0.5) * ({ trainer: 7, smith: 9, warden: 6, keeper: 7 }[role] ?? 6);
    pose.turn = wave * ({ trainer: 2, smith: 4, warden: 1, keeper: 2.5 }[role] ?? 1.5);
  }
  return pose;
}

export function drawNpcAnimation(graphics, x, groundY, role, pose) {
  graphics.clear();
  const pulse = pose.mode === 'idle' ? 0.38 : 0.7;
  if (role === 'trainer') {
    const staffX = x + 16;
    const staffY = groundY - 28 + pose.bob;
    graphics.lineStyle(2, 0xd3bb79, pulse).lineBetween(staffX, staffY - 18 - pose.gesture, staffX - pose.turn, staffY + 18);
    if (pose.mode !== 'idle') graphics.lineStyle(1, 0xffb12b, pulse * 0.5)
      .lineBetween(x + 8, groundY - 28, staffX + pose.turn * 2, staffY - 14 - pose.gesture);
  } else if (role === 'smith') {
    const hammerX = x + 20 - pose.turn;
    const hammerY = groundY - 40 + pose.bob + pose.gesture;
    graphics.lineStyle(3, 0x554331, 1).lineBetween(x + 14, groundY - 23 + pose.bob, hammerX, hammerY);
    graphics.fillStyle(0xd7a85e, 1).fillRect(round(hammerX - 5), round(hammerY - 5), 10, 5);
    if (pose.mode === 'service' && pose.gesture > 4.5) {
      graphics.fillStyle(0xffb12b, 0.9).fillRect(round(hammerX + 5), round(hammerY + 2), 3, 3);
      graphics.fillStyle(0xfff3dd, 0.85).fillRect(round(hammerX + 8), round(hammerY - 1), 2, 2);
    }
  } else if (role === 'warden') {
    const mapY = groundY - 32 + pose.bob - pose.gesture;
    graphics.fillStyle(0xd5c398, 0.9).fillRect(round(x - 13 - pose.turn), round(mapY), 11, 7);
    graphics.lineStyle(1, 0x6d5741, 0.85).lineBetween(x - 10 - pose.turn, mapY + 2, x - 5 - pose.turn, mapY + 2);
    graphics.lineStyle(2, 0x9a7047, 1).lineBetween(x + 15, groundY - 30 + pose.bob, x + 18, groundY - 12 + pose.bob);
  } else {
    const lampY = groundY - 39 + pose.bob - pose.gesture * 0.25;
    graphics.fillStyle(0x493a35, 1).fillRect(round(x + 14 + pose.turn), round(lampY), 3, 25);
    graphics.fillStyle(0x92c6ae, 0.45 + pulse * 0.5)
      .fillRect(round(x + 11 + pose.turn), round(lampY - 4), 9, 8);
    graphics.fillStyle(0xffe7a6, pulse).fillRect(round(x + 14 + pose.turn), round(lampY - 2), 3, 4);
    graphics.fillStyle(0xe9d9ae, 0.45 + pulse * 0.35)
      .fillRect(round(x - 11), round(groundY - 28 + pose.bob - pose.gesture * 0.2), 8, 9);
  }
}
