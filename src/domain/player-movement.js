// Velocities are in world units per second. Arcade owns positions and gravity.
export class PlayerMovement {
  constructor() { this.coyoteTicks = 0; }

  observeGround(grounded) {
    const available = grounded || this.coyoteTicks > 0;
    this.coyoteTicks = grounded ? 6 : Math.max(0, this.coyoteTicks - 1);
    return available;
  }

  consumeJump() { this.coyoteTicks = 0; }

  velocity(current, moveX, action, moveSpeedMultiplier = 1) {
    if (action.kind === 'dodge') return action.dodgeSpeed;
    if (action.movementScale === 0) return 0;
    const target = moveX * 7 * moveSpeedMultiplier * action.movementScale;
    const reversing = current * target < 0;
    const accelerating = !reversing && Math.abs(target) > Math.abs(current)
      && (current === 0 || Math.sign(target) === Math.sign(current));
    const amount = (accelerating ? 60 : 80) / 60;
    const nextTarget = reversing ? 0 : target;
    return current + Math.sign(nextTarget - current) * Math.min(amount, Math.abs(nextTarget - current));
  }
}
