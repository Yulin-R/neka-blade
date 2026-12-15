export const MELEE_ARC_HALF_ANGLE = 0.95;

export function isMeleeTargetInArc({
  playerX,
  originX,
  originY,
  direction,
  range,
  angleLimit = MELEE_ARC_HALF_ANGLE,
} = {}, target = {}) {
  if (![playerX, originX, originY, direction, range, angleLimit, target.x, target.y]
    .every(Number.isFinite)
    || ![1, -1].includes(direction)
    || range < 0
    || angleLimit < 0) return false;

  const dx = target.x - originX;
  const dy = target.y - originY;
  const distance = Math.hypot(dx, dy);
  const forward = (target.x - playerX) * direction;
  const angle = Math.atan2(Math.abs(dy), Math.max(0.001, forward));
  return forward >= 0 && distance <= range && angle <= angleLimit;
}
