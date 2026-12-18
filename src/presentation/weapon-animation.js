const PALETTE = {
  outline: 0x161c29,
  steel: 0x94a8b6,
  edge: 0xd2dce0,
  brass: 0xd6b279,
  binding: 0x414b58,
  bow: 0xb88c5e,
};

const round = value => Math.round(value);
const clamp = value => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
const smooth = value => value * value * (3 - 2 * value);

function polygon(graphics, points, color, alpha = 1) {
  graphics.fillStyle(color, alpha).beginPath();
  points.forEach(([x, y], index) => {
    if (index === 0) graphics.moveTo(round(x), round(y));
    else graphics.lineTo(round(x), round(y));
  });
  graphics.closePath().fillPath();
}

function line(graphics, from, to, width, color) {
  graphics.lineStyle(width, color, 1).lineBetween(round(from[0]), round(from[1]), round(to[0]), round(to[1]));
}

function stroke(graphics, from, to, width, color) {
  line(graphics, from, to, width, PALETTE.outline);
  line(graphics, from, to, Math.max(1, width - 2), color);
}

export function drawBowWeapon(graphics, {
  pose,
  facing,
  shoulder,
  point,
  drawArm,
}) {
  const aiming = Boolean(pose.attackStage);
  const draw = pose.attackStage === 'windup' ? clamp(pose.bowDraw) : 0;
  const recoil = pose.fireProjectile ? 1
    : pose.attackStage === 'recovery' ? 1 - smooth(clamp((pose.recovery ?? 0) / 0.2))
      : 0;
  const forward = aiming ? [Math.cos(pose.aimAngle), Math.sin(pose.aimAngle)] : [facing, 0];
  const across = [-forward[1], forward[0]];
  const grip = aiming
    ? [shoulder[0] + forward[0] * 17, shoulder[1] + forward[1] * 13 + 2]
    : point(8, 6);
  const bowPoint = (ahead, side) => [grip[0] + forward[0] * ahead + across[0] * side,
    grip[1] + forward[1] * ahead + across[1] * side];
  const tip1 = bowPoint(-4, -13);
  const tip2 = bowPoint(-4, 13);
  const nock = bowPoint(-4 - draw * (10 + draw * 4) + recoil * 2, 0);
  drawArm(grip, aiming ? [6 + draw * 2, 5 - draw] : [6, 8]);
  const flex = draw * 5.5 - recoil * 2;
  const span = [tip1, bowPoint(1 + flex, -7), grip, bowPoint(1 + flex, 7), tip2];
  for (let i = 1; i < span.length; i += 1) stroke(graphics, span[i - 1], span[i], 3, PALETTE.bow);
  const stringColor = draw >= 0.42 || recoil > 0 ? PALETTE.brass : PALETTE.edge;
  line(graphics, tip1, nock, 1, stringColor);
  line(graphics, tip2, nock, 1, stringColor);
  if (pose.attackStage === 'windup') {
    drawArm(nock, [-1 - draw * 2, 6], point(4, 1));
    line(graphics, nock, bowPoint(10, 0), 1, PALETTE.brass);
  }
}

export function drawPlayerWeapon(graphics, hand, axis, length, id, fired = false) {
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
