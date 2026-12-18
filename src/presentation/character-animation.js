import { getWandererFrame } from './wanderer-pixels.js';
import { drawBowWeapon, drawPlayerWeapon } from './weapon-animation.js';
import { drawCampNpcBase } from './camp-npc-art.js';

const PALETTE = {
  outline: 0x161c29,
  wool: 0x314a6a,
  cuff: 0x547a9e,
  brass: 0xd6b279,
  binding: 0x414b58,
};
const ATTACKS = ['light1', 'light2', 'heavy', 'air'];
const PLAYER_ART_SCALE = 1.1;

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const smooth = value => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};
const round = value => Math.round(value);

function fillRect(graphics, x, y, width, height, color, alpha = 1) {
  graphics.fillStyle(color, alpha).fillRect(round(x), round(y), round(width), round(height));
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
    bodyAction: weaponId === 'bow' ? 'bowIdle' : 'idle',
    bodyFrame: 0,
    facing: facingSign, airborne: !grounded, hit, downed, walking,
    step: Math.floor((((walkPhase / (2 * Math.PI)) % 1 + 1) % 1) * 6),
    idleFrame: Math.floor((tick % 72) / 18), attackStage: null, recovery: 0,
  };

  if (!grounded) {
    pose.bob = velocityY < 0 ? -1.5 : 1.5;
    pose.crouch = velocityY < 0 ? 0.3 : 0;
    pose.lean = velocityY < 0 ? 0.12 : -0.08;
    pose.bodyAction = velocityY < 0 ? 'jumpRise' : 'jumpFall';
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
    pose.bodyAction = kind + pose.attackStage[0].toUpperCase() + pose.attackStage.slice(1);
    const stageStart = frame < start ? 0 : frame < start + active ? start : start + active;
    const stageLength = frame < start ? start
      : frame < start + active ? active : Math.max(1, end - start - active);
    const stageFrame = frame - stageStart;
    pose.bodyFrame = Math.min(2, Math.floor(stageFrame / Math.max(1, stageLength) * 3));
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
    pose.bodyAction = 'parry';
    pose.armRaise = frame < 7 ? 1 : 1 - smooth((frame - 7) / 17);
    pose.weaponAngle = -1.85 + 0.85 * smooth((frame - 7) / 17);
    pose.lean = -0.08 * pose.armRaise;
    const end = Math.max(1, action?.end ?? 24);
    pose.bodyFrame = Math.min(4, Math.floor(clamp(frame / end) * 5));
  } else if (kind === 'dodge') {
    pose.bodyAction = 'dodge';
    pose.facing = Math.sign(action?.direction) || facingSign;
    pose.bodyFrame = Math.min(5, Math.floor(clamp(frame / Math.max(1, action?.end ?? move?.end ?? 18)) * 6));
    const tuck = smooth(frame / 3) * (1 - smooth((frame - 12) / 5));
    pose.crouch = 7 * tuck;
    pose.lean = 0.22 * pose.facing;
    pose.bob = 0;
    pose.weaponAngle = -1.8 + 1.2 * smooth(frame / 18);
  } else if (kind === 'hurt') {
    pose.bodyAction = 'hurt';
    const recover = 1 - smooth(frame / Math.max(1, move?.end ?? 15));
    pose.lean = -Math.sign(hurtDirection || 1) * 0.34 * recover;
    pose.crouch = 2 * recover;
    pose.weaponAngle = -0.15;
    const end = Math.max(1, action?.end ?? move?.end ?? 15);
    pose.bodyFrame = Math.min(3, Math.floor(clamp(frame / end) * 4));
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
    if (weaponId === 'bow') {
      pose.bodyAction = 'bow' + kind[0].toUpperCase() + kind.slice(1);
      const keyframeCount = kind === 'heavy' ? 8 : 6;
      pose.bodyFrame = Math.min(keyframeCount - 1,
        Math.floor(frame / Math.max(1, move.end ?? action?.end ?? 1) * keyframeCount));
    }
  }
  return pose;
}

export function getPlayerWeaponGeometry(x, groundY, pose, weaponId = 'blade') {
  if (weaponId === 'bow' || pose.downed) return null;
  const ox = round(x);
  const oy = round(groundY);
  const f = pose.facing;
  const upper = clamp((59 - 42) / 19);
  const lean = pose.kind === 'hurt' ? -pose.lean * f * 16 : pose.lean * 16;
  const shoulder = [ox + f * (1 + round(lean * upper)),
    oy - 23 + round(pose.crouch * upper * 0.65)];
  const point = (x, y) => [shoulder[0] + x * f, shoulder[1] + y];
  const hit = pose.attackStage === 'strike';
  const recover = pose.attackStage === 'recovery';
  const second = pose.kind === 'light2';
  const arm = pose.armRaise;
  let hand = hit ? point(9 + 10 * pose.swing, (second ? 8 : -4) + 7 * pose.swing)
    : recover ? point(19 - 13 * pose.recovery, 4 + pose.recovery * 4)
    : point(6 + arm * 5, 8 - arm * 11);
  let elbow = hit ? point(7, 5) : point(2, 6);
  let angle = pose.weaponAngle;
  if (pose.attackStage === 'windup') angle = second ? -0.65 - arm * 0.65 : -1.1 - arm * 0.65;
  if (hit) angle = second ? -0.75 + 1.35 * pose.swing : -1.25 + 1.95 * pose.swing;
  if (recover) angle = (second ? -0.6 : 0.7) * (1 - pose.recovery) - pose.recovery * 0.95;
  if (weaponId === 'blade' && pose.kind === 'heavy') {
    if (pose.attackStage === 'windup') {
      hand = point(6 - 9 * arm, 8 - 21 * arm);
      elbow = point(2 - 10 * arm, 6 - 13 * arm);
      angle = -0.9 - 0.85 * arm;
    } else if (hit) {
      const swing = pose.swing;
      hand = point(-3 + 23 * swing, -13 + 18 * swing);
      elbow = point(-8 + 18 * swing, -7 + 12 * swing - 8 * Math.sin(Math.PI * swing));
      angle = -1.75 + 2.45 * swing;
    } else if (recover) {
      const recovery = pose.recovery;
      hand = point(20 - 14 * recovery, 5 + 3 * recovery);
      elbow = point(10 - 8 * recovery, 5 + recovery);
      angle = 0.7 - 1.6 * recovery;
    }
  }
  const length = weaponId === 'glaive' ? 33 : weaponId === 'hammer' ? 18 : weaponId === 'rapier' ? 28 : 23;
  // Keep the displayed tip above the sole, using the same clamp as the weapon drawing.
  if (!pose.airborne) angle = Math.min(angle, Math.asin(clamp((oy - hand[1] - 2) / length)));
  const axis = weaponId === 'staff' ? [Math.cos(pose.aimAngle), Math.sin(pose.aimAngle)]
    : [f * Math.cos(angle), Math.sin(angle)];
  const tip = [
    round(ox + (round(hand[0] + axis[0] * length) - ox) * PLAYER_ART_SCALE),
    round(oy + (round(hand[1] + axis[1] * length) - oy) * PLAYER_ART_SCALE),
  ];
  return { hand, elbow, axis, length, tip };
}

export function getPlayerBladeSegment(x, groundY, pose) {
  const geometry = getPlayerWeaponGeometry(x, groundY, pose, 'blade');
  if (!geometry) return null;
  const ox = round(x);
  const oy = round(groundY);
  const start = [
    round(geometry.hand[0] + geometry.axis[0] * 4),
    round(geometry.hand[1] + geometry.axis[1] * 4),
  ];
  const toDisplay = ([px, py]) => [
    round(ox + (px - ox) * PLAYER_ART_SCALE),
    round(oy + (py - oy) * PLAYER_ART_SCALE),
  ];
  return {
    start: toDisplay(start),
    end: geometry.tip,
  };
}

export function getPlayerBladeTrail(x, groundY, pose, weaponId = 'blade') {
  if (!['blade', 'glaive', 'rapier'].includes(weaponId)
    || !ATTACKS.includes(pose.kind) || pose.attackStage !== 'strike' || pose.downed) return [];
  const geometry = getPlayerWeaponGeometry(x, groundY, pose, weaponId);
  const history = weaponId === 'blade' && pose.kind === 'heavy' ? 0.16 : 0.25;
  const start = Math.max(0, pose.swing - history);
  return Array.from({ length: 5 }, (_, index) => {
    if (index === 4) return geometry.tip;
    const swing = start + (pose.swing - start) * index / 4;
    return getPlayerWeaponGeometry(x, groundY, {
      ...pose, swing, lean: 0.16 * swing * (1 - pose.recovery),
    }, weaponId).tip;
  });
}

// Reference coordinates: [36,65] is the floor anchor in the 72×72 cell.
export function drawPlayerCharacter(graphics, x, groundY, pose, weaponId = 'blade') {
  graphics.clear();
  const f = pose.facing;
  const ox = round(x);
  const oy = round(groundY);
  const art = scalePlayerGraphics(graphics, ox, oy, PLAYER_ART_SCALE);
  const walking = pose.walking;
  const jumping = pose.kind === 'jump';
  const bodyAction = pose.downed ? 'combat'
    : walking ? 'walk'
      : jumping ? pose.bodyAction
        : pose.bodyAction ?? 'idle';
  const bodyFrame = walking ? pose.step
    : ATTACKS.includes(pose.kind) || ['dodge', 'parry', 'hurt'].includes(pose.kind)
      ? pose.bodyFrame : pose.idleFrame;
  const frame = getWandererFrame('side', bodyAction, bodyFrame);
  const flash = color => pose.hit && color !== PALETTE.outline && color !== 0x101722
    ? 0xe8cfae : color;

  if (pose.downed) {
    // Lay the profile on its side while preserving the hood and short boots.
    const left = Math.min(...frame.map(([px]) => px));
    const right = Math.max(...frame.map(([px, , width]) => px + width));
    for (const [px, py, width, color] of frame) {
      const floorDistance = f === 1 ? px - left : right - px - width;
      fillRect(art, ox + f * (42 - py) - (f < 0 ? 1 : 0), oy - floorDistance - width,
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
    const [dx, dy] = walking ? [0, 0] : offset(py);
    const localX = px - 36 + dx;
    fillRect(art, ox + (f > 0 ? localX : -localX - width), oy + py - 65 + dy,
      width, 1, flash(color));
  }

  const [dx, dy] = offset(42);
  const shoulder = [ox + f * (1 + dx), oy - 23 + dy];
  const point = (x, y) => [shoulder[0] + x * f, shoulder[1] + y];
  const draw = (hand, elbow, from = shoulder) => {
    stroke(art, from, elbow, 6, flash(PALETTE.wool));
    stroke(art, elbow, hand, 5, flash(PALETTE.cuff));
    fillRect(art, hand[0] - 2, hand[1] - 2, 5, 5, PALETTE.outline);
    fillRect(art, hand[0] - 1, hand[1] - 1, 3, 3, flash(PALETTE.binding));
    fillRect(art, hand[0] - 1, hand[1] - 2, 3, 1, flash(PALETTE.brass));
  };

  if (weaponId === 'bow') {
    drawBowWeapon(art, { pose, facing: f, shoulder, point,
      drawArm: (hand, forearm, from) => draw(hand, point(...forearm), from) });
    return;
  }

  const { hand, elbow, axis, length } = getPlayerWeaponGeometry(x, groundY, pose, weaponId);
  draw(hand, elbow);
  drawPlayerWeapon(art, hand, axis, length, weaponId, pose.fireProjectile);
}

function scalePlayerGraphics(graphics, originX, originY, scale) {
  const point = (x, y) => [
    round(originX + (x - originX) * scale),
    round(originY + (y - originY) * scale),
  ];
  const scaled = {
    fillStyle(color, alpha) { graphics.fillStyle(color, alpha); return scaled; },
    fillRect(x, y, width, height) {
      const [left, top] = point(x, y);
      const [right, bottom] = point(x + width, y + height);
      graphics.fillRect(left, top, Math.max(1, right - left), Math.max(1, bottom - top));
      return scaled;
    },
    lineStyle(width, color, alpha) { graphics.lineStyle(Math.max(1, round(width * scale)), color, alpha); return scaled; },
    lineBetween(x1, y1, x2, y2) {
      const [startX, startY] = point(x1, y1);
      const [endX, endY] = point(x2, y2);
      graphics.lineBetween(startX, startY, endX, endY);
      return scaled;
    },
    beginPath() { graphics.beginPath(); return scaled; },
    moveTo(x, y) { graphics.moveTo(...point(x, y)); return scaled; },
    lineTo(x, y) { graphics.lineTo(...point(x, y)); return scaled; },
    closePath() { graphics.closePath(); return scaled; },
    fillPath() { graphics.fillPath(); return scaled; },
  };
  return scaled;
}

function line(graphics, from, to, width, color) {
  graphics.lineStyle(width, color, 1).lineBetween(round(from[0]), round(from[1]), round(to[0]), round(to[1]));
}

function stroke(graphics, from, to, width, color) {
  line(graphics, from, to, width, PALETTE.outline);
  line(graphics, from, to, Math.max(1, width - 2), color);
}

export function getNpcAnimationPose(role, tick, mode = 'idle') {
  const roleOffset = { trainer: 0, smith: 13, warden: 29, keeper: 47 }[role] ?? 0;
  const phase = ((tick + roleOffset) % 72) / 72;
  const wave = Math.sin(phase * Math.PI * 2);
  // NPCs remain planted at their service point, but their idle loop should
  // still read as a living body instead of a static cutout. Keep the step
  // deliberately small so it never suggests actual movement or changes the
  // interaction distance.
  const gait = mode === 'idle' || mode === 'greet' ? Math.sin(phase * Math.PI * 4) : 0;
  const idleAmplitude = { trainer: 1, smith: 0, warden: 2, keeper: 1 }[role] ?? 1;
  const pose = {
    mode, bob: mode === 'idle' ? Math.round(wave * idleAmplitude) : Math.round(wave),
    gait, turn: 0, gesture: 0, pageActive: false, pages: 1, glow: 0,
    bookOpen: 0, bookPhase: 'closed', leftPageOpen: 0, rightPageOpen: 0,
    trainerCheck: 0, trainerGreeting: 0, trainerDemo: 0,
    wardenMapOpen: 0, wardenTrace: 0, wardenPoint: 0,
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
  if (role === 'keeper') {
    if (mode === 'service') {
      const cycle = ((tick % 240) + 240) % 240 / 240;
      pose.turn = 0;
      pose.gesture = 1;
      // Match the reference strip: the left leaf starts first, then the right leaf follows.
      pose.leftPageOpen = cycle < 0.32
        ? smooth((cycle - 0.16) / 0.10)
        : cycle < 0.64
          ? 1
          : cycle < 0.80
            ? 1 - smooth((cycle - 0.70) / 0.10)
            : 0;
      pose.rightPageOpen = cycle < 0.32
        ? smooth((cycle - 0.22) / 0.10)
        : cycle < 0.64
          ? 1
          : cycle < 0.80
            ? 1 - smooth((cycle - 0.64) / 0.10)
            : 0;
      pose.bookOpen = Math.max(pose.leftPageOpen, pose.rightPageOpen);
      pose.bookPhase = cycle < 0.16
        ? 'closed'
        : cycle < 0.32
          ? 'opening'
          : cycle < 0.64
            ? 'open'
            : cycle < 0.80
              ? 'closing'
              : 'closed';
    }
    pose.pages = 1;
    pose.glow = mode === 'idle' ? 0.35 + Math.max(0, wave) * 0.25 : 0.7 + Math.max(0, wave) * 0.3;
  } else if (role === 'trainer') {
    const servicePhase = ((tick % 180) + 180) % 180 / 180;
    if (mode === 'idle') {
      pose.trainerCheck = 0.5 + 0.5 * Math.sin(tick * Math.PI * 2 / 96);
    } else if (mode === 'greet') {
      pose.trainerGreeting = 0.5 + 0.5 * Math.sin(tick * Math.PI * 2 / 54);
    } else if (mode === 'service') {
      pose.trainerDemo = servicePhase < 0.12
        ? smooth(servicePhase / 0.12)
        : servicePhase < 0.48
          ? 1
          : servicePhase < 0.70
            ? 1 - smooth((servicePhase - 0.48) / 0.22)
            : 0;
    } else if (mode === 'reset') {
      pose.trainerDemo = 1 - smooth(tick / 18);
      pose.trainerGreeting = pose.trainerDemo * 0.25;
    }
  } else if (role === 'warden') {
    if (mode === 'idle') {
      pose.wardenMapOpen = 0.56 + Math.sin(tick * Math.PI * 2 / 96) * 0.04;
      pose.wardenTrace = 0.5 + 0.5 * Math.sin(tick * Math.PI * 2 / 72);
    } else if (mode === 'greet') {
      pose.wardenMapOpen = 0.34;
      pose.turn = 2 + wave;
      pose.gesture = Math.max(2, pose.gesture);
    } else if (mode === 'service') {
      const servicePhase = ((tick % 210) + 210) % 210 / 210;
      pose.wardenMapOpen = 0.56 + 0.44 * smooth(servicePhase / 0.20);
      pose.wardenTrace = servicePhase < 0.20
        ? smooth(servicePhase / 0.20)
        : servicePhase < 0.46
          ? 1
          : servicePhase < 0.64
            ? 1 - smooth((servicePhase - 0.46) / 0.18)
            : 0;
      pose.wardenPoint = servicePhase < 0.18
        ? 0
        : servicePhase < 0.34
          ? smooth((servicePhase - 0.18) / 0.16)
          : servicePhase < 0.58
            ? 1
            : servicePhase < 0.76
              ? 1 - smooth((servicePhase - 0.58) / 0.18)
              : 0;
      pose.turn = pose.wardenPoint * 2;
    } else if (mode === 'reset') {
      const returnToMap = smooth(tick / 18);
      pose.wardenMapOpen = 0.56 + 0.44 * (1 - returnToMap);
      pose.wardenTrace = returnToMap * 0.25;
      pose.wardenPoint = 1 - returnToMap;
      pose.turn = (1 - returnToMap) * 2;
    }
  }
  return pose;
}

export function drawNpcAnimation(graphics, x, groundY, role, pose) {
  graphics.clear();
  const pulse = pose.mode === 'idle' ? 0.38 : 0.7;
  if (role === 'trainer') {
    drawCampNpcBase(graphics, x, groundY, role, pose);
  } else if (role === 'smith') {
    drawSmith(graphics, x, groundY, pose);
  } else if (role === 'warden') {
    drawCampNpcBase(graphics, x, groundY, role, pose);
  } else {
    drawArchivist(graphics, x, groundY, pose);
  }
}

function drawSmith(graphics, x, groundY, pose) {
  const pixel = (color, left, top, width, height, alpha = 1) => {
    graphics.fillStyle(color, alpha).fillRect(round(x + left), round(groundY + top), width, height);
  };
  const ink = 0x171c29;
  const cap = 0x41465b;
  const capLight = 0x69718b;
  const hair = 0x9f4b3d;
  const hairLight = 0xc1644b;
  const skin = 0xd89a7b;
  const shirt = 0x27354b;
  const shirtLight = 0x3e5570;
  const apron = 0x704630;
  const apronLight = 0x966043;
  const leather = 0x4a2d27;
  const brass = 0xd4a45a;
  const steel = 0x8a96a9;
  const ember = 0xffa34a;
  const bob = Math.round(pose.bob * 0.25);
  const turn = Math.round(pose.turn * 0.35);
  const top = offset => offset + bob;
  const leftLift = Math.round(Math.max(0, pose.gait ?? 0) * 1.5);
  const rightLift = Math.round(Math.max(0, -(pose.gait ?? 0)) * 1.5);
  const leftStep = Math.round((pose.gait ?? 0) * 1.5);
  const rightStep = -leftStep;
  const serviceLift = pose.mode === 'service' ? clamp(pose.gesture / 9) : 0;
  const greetLift = pose.mode === 'greet' ? clamp(pose.gesture / 4) : 0;
  const workingLift = Math.max(serviceLift, greetLift * 0.32);

  // Thick boots and short legs preserve the compact camp-NPC proportions.
  pixel(ink, -12 + leftStep, top(-9 - leftLift), 10, 8);
  pixel(ink, 3 + rightStep, top(-9 - rightLift), 10, 8);
  pixel(0x3a3040, -10 + leftStep, top(-8 - leftLift), 7, 5);
  pixel(0x3a3040, 5 + rightStep, top(-8 - rightLift), 7, 5);
  pixel(brass, -8 + leftStep, top(-6 - leftLift), 3, 2);
  pixel(brass, 7 + rightStep, top(-6 - rightLift), 3, 2);
  pixel(ink, -10 + leftStep, top(-20 - leftLift), 8, 13);
  pixel(ink, 2 + rightStep, top(-20 - rightLift), 8, 13);
  pixel(shirt, -8 + leftStep, top(-20 - leftLift), 6, 11);
  pixel(shirt, 4 + rightStep, top(-20 - rightLift), 6, 11);

  // Broad shoulders, layered work shirt and heavy leather apron.
  pixel(ink, -19 + turn, top(-39), 38, 24);
  pixel(shirt, -17 + turn, top(-38), 34, 21);
  pixel(shirtLight, -15 + turn, top(-35), 8, 10);
  pixel(shirtLight, 7 + turn, top(-35), 8, 10);
  pixel(ink, -17 + turn, top(-26), 34, 16);
  pixel(apron, -15 + turn, top(-30), 30, 19);
  pixel(apronLight, -12 + turn, top(-28), 24, 4);
  pixel(ink, -16 + turn, top(-12), 32, 5);
  pixel(apronLight, -13 + turn, top(-13), 26, 3);

  // Head, red hair and the low forge cap from the generated reference.
  pixel(ink, -14 + turn, top(-59), 28, 6);
  pixel(cap, -18 + turn, top(-55), 36, 10);
  pixel(capLight, -14 + turn, top(-53), 28, 3);
  pixel(0x2c3142, -20 + turn, top(-48), 40, 5);
  pixel(ink, -15 + turn, top(-47), 30, 13);
  pixel(hair, -13 + turn, top(-45), 26, 15);
  pixel(hairLight, -12 + turn, top(-44), 7, 8);
  pixel(hairLight, 7 + turn, top(-43), 6, 9);
  pixel(skin, -8 + turn, top(-43), 16, 12);
  pixel(ink, -7 + turn, top(-37), 4, 3); pixel(ink, 3 + turn, top(-37), 4, 3);
  pixel(0x2b2632, -7 + turn, top(-37), 4, 2); pixel(0x2b2632, 3 + turn, top(-37), 4, 2);
  pixel(0x9a4f45, -2 + turn, top(-33), 4, 2);
  pixel(brass, -17 + turn, top(-53), 5, 5); pixel(brass, 12 + turn, top(-53), 5, 5);
  pixel(0xf0bf64, -16 + turn, top(-52), 3, 2); pixel(0xf0bf64, 13 + turn, top(-52), 3, 2);

  // Wrapped forearms keep the hands close to the tools.
  const leftWrapY = top(-29 - Math.round(workingLift * 2));
  const rightWrapY = top(-29 - Math.round(workingLift * 7));
  pixel(ink, -24, leftWrapY, 9, 15); pixel(shirtLight, -22, leftWrapY + 2, 6, 10);
  pixel(0xc3a08a, -21, leftWrapY + 7, 5, 5);
  pixel(ink, 15, rightWrapY, 9, 17); pixel(shirtLight, 16, rightWrapY + 2, 6, 11);
  pixel(0xc3a08a, 17, rightWrapY + 8, 5, 5);

  // Tool belt, buckle and hanging tongs/hammer loop.
  pixel(ink, -16, top(-18), 32, 5);
  pixel(leather, -14, top(-17), 28, 3);
  pixel(brass, -3, top(-18), 6, 5);
  pixel(0xf0bf64, -1, top(-17), 2, 3);
  pixel(leather, -20, top(-17), 7, 12);
  pixel(brass, -18, top(-15), 3, 3);
  pixel(leather, 14, top(-17), 7, 14);
  pixel(brass, 16, top(-15), 3, 3);
  pixel(steel, -8, top(-15), 3, 8);
  pixel(steel, -5, top(-12), 4, 3);

  // Hammer: service raises it, then drops it toward the forge with a readable spark.
  const handX = 14 - Math.round(workingLift * 3) - turn;
  const handY = top(-22 - workingLift * 15);
  const hammerX = 20 - Math.round(workingLift * 8) - turn;
  const hammerY = top(-27 - workingLift * 18);
  graphics.lineStyle(4, ink, 1).lineBetween(round(x + handX), round(groundY + handY), round(x + hammerX), round(groundY + hammerY));
  graphics.lineStyle(2, 0x8d5b3e, 1).lineBetween(round(x + handX), round(groundY + handY), round(x + hammerX), round(groundY + hammerY));
  pixel(ink, hammerX - 6, hammerY - 4, 12, 6);
  pixel(steel, hammerX - 5, hammerY - 3, 10, 4);
  pixel(capLight, hammerX - 2, hammerY - 2, 5, 2);
  pixel(ink, handX - 3, handY - 2, 6, 5);
  pixel(0xc3a08a, handX - 2, handY - 1, 4, 3);
  if (pose.mode === 'service' && serviceLift > 0.78) {
    pixel(ember, 25, top(-8), 3, 3, 0.95);
    pixel(0xffe2a1, 29, top(-12), 2, 2, 0.9);
    pixel(ember, 33, top(-5), 2, 2, 0.8);
  }
}

function drawArchivist(graphics, x, groundY, pose) {
  const pixel = (color, left, top, width, height, alpha = 1) => {
    graphics.fillStyle(color, alpha).fillRect(round(x + left), round(groundY + top), width, height);
  };
  const ink = 0x17152c;
  const hood = 0x29245f;
  const hoodLight = 0x5542a2;
  const robe = 0x342879;
  const robeLight = 0x5140a8;
  const violet = 0x7050c8;
  const parchment = 0xe7c98e;
  const pageShade = 0xb98a5d;
  const bob = Math.round(pose.bob * 0.25);
  const turn = Math.round(pose.turn * 0.45);
  const greeting = pose.mode === 'greet' ? pose.gesture : 0;
  const hem = Math.round(Math.sin((pose.gesture + pose.bob) * 0.4));
  const top = offset => offset + bob;
  const leftLift = Math.round(Math.max(0, pose.gait ?? 0) * 1.25);
  const rightLift = Math.round(Math.max(0, -(pose.gait ?? 0)) * 1.25);
  const leftStep = Math.round((pose.gait ?? 0) * 1.25);
  const rightStep = -leftStep;

  // Boots and layered short robe keep the same compact proportions as the reference.
  pixel(ink, -10 + leftStep, top(-8 - leftLift), 8, 7);
  pixel(ink, 2 + rightStep, top(-8 - rightLift), 8, 7);
  pixel(0x37306b, -8 + leftStep, top(-7 - leftLift), 6, 4);
  pixel(0x37306b, 4 + rightStep, top(-7 - rightLift), 6, 4);
  pixel(ink, -14, top(-37), 28, 27);
  pixel(robe, -12, top(-36), 24, 25);
  pixel(robeLight, -15, top(-25), 30, 8);
  pixel(robe, -17, top(-19), 34, 10 + hem);
  pixel(ink, -19, top(-12), 38, 5);
  pixel(robeLight, -16, top(-12), 32, 4);
  pixel(violet, -7, top(-30), 14, 18);
  pixel(0x8468d5, -5, top(-11), 10, 3);

  // Hood dominates the head; the dark opening leaves exactly two small eye pixels.
  pixel(ink, -7 + turn, top(-57), 14, 4);
  pixel(ink, -13 + turn, top(-54), 26, 4);
  pixel(ink, -17 + turn, top(-50), 34, 7);
  pixel(ink, -19 + turn, top(-44), 38, 9);
  pixel(ink, -17 + turn, top(-37), 34, 7);
  pixel(hood, -14 + turn, top(-54), 28, 13);
  pixel(hoodLight, -11 + turn, top(-52), 22, 3);
  pixel(hoodLight, -15 + turn, top(-47), 30, 3);
  pixel(0x7666ce, -12 + turn, top(-40), 24, 3);
  pixel(ink, -10 + turn, top(-46), 20, 13);
  pixel(0x111126, -8 + turn, top(-44), 16, 9);
  pixel(0x77e9f5, -5 + turn, top(-40), 2, 2, pose.glow);
  pixel(0xd3b8ff, 3 + turn, top(-40), 2, 2, pose.glow);

  // Wide sleeves keep the archivist silhouette while the hands work above the ledger.
  pixel(ink, -22, top(-35), 11, 17);
  pixel(robe, -20, top(-34), 9, 14);
  pixel(robeLight, -21, top(-27), 10, 7);
  pixel(ink, 11, top(-35), 11, 17);
  pixel(robeLight, 12, top(-34), 9, 14);
  pixel(robe, 13, top(-27), 9, 7);
  if (greeting > 0.4) {
    const raise = Math.round(Math.min(5, greeting * 0.8));
    pixel(ink, -23, top(-35 - raise), 7, 10 + raise);
    pixel(robeLight, -21, top(-34 - raise), 5, 8 + raise);
    pixel(ink, -22, top(-41 - raise), 5, 5);
    pixel(0x403582, -21, top(-40 - raise), 3, 3);
  }

  const ledgerLift = pose.mode === 'greet' ? Math.round(greeting * 0.4) : 0;
  const ledgerTop = top(-33 - ledgerLift);
  const bookOpen = clamp(pose.bookOpen ?? 0);
  const leftPageOpen = clamp(pose.leftPageOpen ?? bookOpen);
  const rightPageOpen = clamp(pose.rightPageOpen ?? bookOpen);
  // Narrow belt, ledger and rolled records stay visible in every state.
  pixel(ink, -13, top(-16), 26, 4);
  pixel(0x62458e, -11, top(-15), 22, 2);
  pixel(0xe0ba72, -2, top(-16), 4, 4);
  const closedAlpha = 1 - bookOpen;
  pixel(ink, -9 + turn, ledgerTop + 1, 18, 15, closedAlpha);
  pixel(0x6d3f52, -7 + turn, ledgerTop + 2, 14, 12, closedAlpha);
  pixel(parchment, -6 + turn, ledgerTop + 4, 12, 1, closedAlpha);
  pixel(0xb98a5d, -6 + turn, ledgerTop + 10, 12, 2, closedAlpha);
  pixel(0x61409c, -1 + turn, ledgerTop + 2, 2, 12, closedAlpha);

  const pageHeight = 10 + round(bookOpen * 2);
  const leftWidth = round(10 * leftPageOpen);
  const rightWidth = round(10 * rightPageOpen);
  const spineX = turn;
  for (let row = 0; row <= pageHeight; row += 1) {
    const inset = Math.max(0, 2 - Math.floor(Math.min(row, pageHeight - row) / 2));
    const pageY = ledgerTop + 2 + row;
    const visibleLeftWidth = Math.max(0, leftWidth - inset);
    const visibleRightWidth = Math.max(0, rightWidth - inset);
    if (visibleLeftWidth > 0) {
      pixel(ink, spineX - visibleLeftWidth - 1, pageY, visibleLeftWidth + 1, 1);
      pixel(0x6d3f52, spineX - visibleLeftWidth, pageY, visibleLeftWidth, 1);
      pixel(parchment, spineX - visibleLeftWidth + 1, pageY, Math.max(1, visibleLeftWidth - 2), 1);
    }
    if (visibleRightWidth > 0) {
      pixel(ink, spineX, pageY, visibleRightWidth + 1, 1);
      pixel(0x6d3f52, spineX + 1, pageY, visibleRightWidth, 1);
      pixel(pageShade, spineX + 2, pageY, Math.max(1, visibleRightWidth - 2), 1);
    }
  }
  if (leftWidth > 0) {
    pixel(0xd5b47b, spineX - leftWidth + 1, ledgerTop + pageHeight, Math.max(1, leftWidth - 2), 1);
    pixel(0xb98a5d, spineX - leftWidth + 2, ledgerTop + 5, Math.max(1, leftWidth - 5), 1, 0.8);
    pixel(0xb98a5d, spineX - leftWidth + 2, ledgerTop + 8, Math.max(1, leftWidth - 6), 1, 0.75);
  }
  if (rightWidth > 0) {
    pixel(0xc39a69, spineX + 2, ledgerTop + pageHeight, Math.max(1, rightWidth - 2), 1);
    pixel(0xe7c98e, spineX + 3, ledgerTop + 5, Math.max(1, rightWidth - 5), 1, 0.8);
    pixel(0xe7c98e, spineX + 3, ledgerTop + 8, Math.max(1, rightWidth - 6), 1, 0.75);
  }
  if (bookOpen > 0) pixel(0x61409c, spineX, ledgerTop + 1, 2, pageHeight + 3);

  const handY = ledgerTop + 10;
  for (const handX of [-8, 8]) {
    pixel(ink, handX - 2, handY - 1, 5, 4);
    pixel(0x403582, handX - 1, handY, 3, 2);
    pixel(0xffedc2, handX + (handX < 0 ? 2 : -2), handY, 1, 1);
  }

  const rollLift = pose.mode === 'greet' ? Math.round(greeting * 0.25) : 0;
  const rollY = top(-24 - rollLift);
  pixel(ink, 13, rollY, 7, 15);
  pixel(0xd8ad70, 14, rollY + 1, 5, 12);
  pixel(0xf0d79f, 15, rollY - 1, 3, 3);
  pixel(0x84516f, 14, rollY + 5, 5, 2);
  pixel(ink, 18, rollY + 4, 6, 12);
  pixel(0xe4c78d, 19, rollY + 5, 4, 9);
  pixel(0xf0d79f, 20, rollY + 3, 2, 3);
  pixel(0x84516f, 19, rollY + 8, 4, 2);
}
