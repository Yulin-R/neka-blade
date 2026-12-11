// Action time is measured in 60 Hz ticks; movement and collision remain in Arcade.
const DEFENSE = Object.freeze({
  parry: Object.freeze({ start: 1, active: 7, end: 24, radius: 1.5 }),
  dodge: Object.freeze({ start: 0, active: 10, end: 18, speed: 14, cooldown: 42 }),
  hurt: Object.freeze({ start: 0, active: 0, end: 15 }),
});
const PRIORITY = ['dodge', 'parry', 'heavy', 'light', 'jump'];

export class PlayerActions {
  constructor(weapon) {
    this.weapon = weapon;
    this.action = null;
    this.buffer = null;
    this.comboQueued = false;
    this.facing = 1;
    this.nextId = 0;
    this.tick = 0;
    this.dodgeReadyAt = 0;
    this.aimAngle = 0;
  }

  definition(action = this.action) {
    return action ? (DEFENSE[action.kind] ?? this.weapon.moves[action.kind]) : null;
  }

  start(kind, direction) {
    this.facing = direction;
    this.action = { kind, frame: 0, id: ++this.nextId, direction, hitTargets: new Set(), parried: false };
    if (kind === 'dodge') this.dodgeReadyAt = this.tick + DEFENSE.dodge.cooldown;
  }

  canStart(intent, grounded, jumpAvailable) {
    if (intent === 'jump') return !this.action && jumpAvailable;
    if (intent === 'dodge') {
      const cancel = this.definition()?.cancel;
      return grounded && this.tick >= this.dodgeReadyAt && (!this.action
        || (cancel !== null && cancel !== undefined && this.action.frame >= cancel));
    }
    if (this.action) return false;
    return intent !== 'heavy' || grounded;
  }

  step({ moveX = 0, aimDirection = 0, aimAngle, grounded = true, jumpAvailable = grounded, light = false, heavy = false, parry = false, dodge = false, jump = false } = {}) {
    this.tick += 1;
    this.jumpRequested = false;
    const previous = this.action;
    if (this.action) {
      this.action.frame += 1;
      if (this.action.frame >= (this.action.end ?? this.definition().end)) this.action = null;
    }
    if (this.buffer && this.buffer.expires < this.tick) this.buffer = null;

    const tracksAim = this.weapon.kind === 'ranged' && (!this.action || Boolean(this.definition().projectile));
    if (tracksAim) {
      this.aimAngle = Number.isFinite(aimAngle) ? aimAngle : (aimDirection || moveX || this.facing) < 0 ? Math.PI : 0;
      aimDirection = Math.cos(this.aimAngle);
    }
    if (this.action?.kind !== 'dodge') {
      if (moveX && (!this.action || tracksAim
        || this.action.frame >= (this.definition().start + this.definition().active))) this.facing = Math.sign(moveX);
      if (tracksAim && Math.abs(aimDirection) > 0.000001) this.facing = Math.sign(aimDirection);
    }
    if (this.action && tracksAim) this.action.direction = this.facing;
    const pressed = { light, heavy, parry, dodge, jump };
    const intents = PRIORITY.filter(intent => pressed[intent]);
    let accepted = false;
    for (const intent of intents) {
      if (!this.canStart(intent, grounded, jumpAvailable)) continue;
      if (intent === 'jump') {
        this.jumpRequested = true;
        this.buffer = null;
        accepted = true;
        break;
      }
      const direction = intent === 'dodge' ? Math.sign(moveX) || this.facing : this.facing;
      const kind = intent === 'light' ? (grounded ? (this.comboQueued ? 'light2' : 'light1') : 'air') : intent;
      this.start(kind, direction);
      this.buffer = null;
      this.comboQueued = false;
      accepted = true;
      break;
    }
    if (!accepted && intents.length) {
      if (intents[0] === 'light' && this.action?.kind === 'light1' && this.action.frame >= this.definition().end - 8) this.comboQueued = true;
      else this.buffer = { intent: intents[0], expires: this.tick + 5 };
    }
    if (!accepted && !intents.length && this.buffer && this.canStart(this.buffer.intent, grounded, jumpAvailable)) {
      const intent = this.buffer.intent;
      this.buffer = null;
      if (intent === 'jump') this.jumpRequested = true;
      else {
        this.start(intent === 'light' ? (grounded ? (this.comboQueued ? 'light2' : 'light1') : 'air') : intent,
          intent === 'dodge' ? Math.sign(moveX) || this.facing : this.facing);
        this.comboQueued = false;
      }
    }
    if (!accepted && !this.action && this.comboQueued) {
      this.comboQueued = false;
      this.start(grounded ? 'light2' : 'air', this.facing);
    }
    // A queued combo cannot survive an interruption or an unrelated action.
    if (previous && this.action?.id !== previous.id && this.action?.kind !== 'light2') this.comboQueued = false;
    if (this.action && this.definition().projectile) this.action.aimAngle = this.aimAngle;
    return this.snapshot();
  }

  snapshot() {
    const action = this.action;
    const move = this.definition();
    const active = Boolean(action && action.frame >= move.start && action.frame < move.start + move.active);
    return {
      kind: action?.kind ?? 'idle', frame: action?.frame ?? 0, id: action?.id ?? null,
      direction: action?.direction ?? this.facing, active,
      aimAngle: action?.aimAngle ?? this.aimAngle,
      fireProjectile: Boolean(active && move.projectile && action.frame === move.start),
      parryActive: Boolean(active && action.kind === 'parry' && !action.parried),
      invulnerable: Boolean(active && action.kind === 'dodge'),
      movementScale: !action ? 1 : action.kind === 'heavy' ? 0.2
        : ['parry', 'hurt'].includes(action.kind) ? 0 : action.kind === 'dodge' ? 0 : 0.6,
      dodgeSpeed: action?.kind === 'dodge' ? move.speed * action.direction : 0,
      jump: this.jumpRequested,
    };
  }

  confirmParry() {
    if (!this.snapshot().parryActive) return false;
    this.action.parried = true;
    this.action.end = this.action.frame + 7;
    return true;
  }

  hurt() {
    this.clearInput();
    this.start('hurt', this.facing);
  }

  clearInput() {
    this.buffer = null;
    this.comboQueued = false;
  }
}
