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

export function isMeleeBladeTouchingRect(current, previous, rect, padding = 0) {
  const { start, end } = current ?? {};
  const { left, right, top, bottom } = rect ?? {};
  if (![start?.[0], start?.[1], end?.[0], end?.[1], left, right, top, bottom, padding]
    .every(Number.isFinite)
    || right < left || bottom < top || padding < 0) return false;
  const box = { left: left - padding, right: right + padding,
    top: top - padding, bottom: bottom + padding };
  const currentPoints = [current.start, current.end];
  const previousPoints = previous?.start && previous?.end
    && [...previous.start, ...previous.end].every(Number.isFinite) ? [previous.start, previous.end] : [];
  const points = [...currentPoints, ...previousPoints];
  if (points.some(([x, y]) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom)) return true;

  const sweep = previousPoints.length ? [...previousPoints, current.end, current.start] : currentPoints;
  for (let index = 0; index < sweep.length; index += 1) {
    if (segmentIntersectsRect(sweep[index], sweep[(index + 1) % sweep.length], box)) return true;
  }
  return previousPoints.length > 0 && [
    [box.left, box.top], [box.right, box.top], [box.right, box.bottom], [box.left, box.bottom],
  ].some(point => pointInPolygon(point, sweep));
}

function segmentIntersectsRect([x1, y1], [x2, y2], rect) {
  let entry = 0;
  let exit = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  for (const [p, q] of [
    [-dx, x1 - rect.left], [dx, rect.right - x1],
    [-dy, y1 - rect.top], [dy, rect.bottom - y1],
  ]) {
    if (Math.abs(p) < Number.EPSILON) {
      if (q < 0) return false;
      continue;
    }
    const ratio = q / p;
    if (p < 0) entry = Math.max(entry, ratio);
    else exit = Math.min(exit, ratio);
    if (entry > exit) return false;
  }
  return true;
}

function pointInPolygon([x, y], polygon) {
  return polygon.reduce((inside, [px, py], index) => {
    const [nextX, nextY] = polygon[(index + 1) % polygon.length];
    return (py > y) !== (nextY > y)
      && x < ((nextX - px) * (y - py)) / (nextY - py) + px ? !inside : inside;
  }, false);
}
