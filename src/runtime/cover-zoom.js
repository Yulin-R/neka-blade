export function getCoverZoom(viewWidth, viewHeight, worldWidth, worldHeight) {
  return Math.max(viewWidth / worldWidth, viewHeight / worldHeight);
}
