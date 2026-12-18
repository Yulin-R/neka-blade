const DEADZONE = 0.24;

const BUTTON_INDEX = Object.freeze({
  jump: 0,
  light: 2,
  heavy: 3,
  parry: 4,
  skill: 5,
  dodge: 1,
  interact: 12,
  pause: 9,
});

function axisValue(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || Math.abs(number) <= DEADZONE) return 0;
  const magnitude = (Math.abs(number) - DEADZONE) / (1 - DEADZONE);
  return Math.sign(number) * Math.min(1, magnitude);
}

function readButton(pad, name) {
  if (name === 'jump') return Boolean(pad?.A ?? pad?.buttons?.[BUTTON_INDEX.jump]?.pressed);
  if (name === 'light') return Boolean(pad?.X ?? pad?.buttons?.[BUTTON_INDEX.light]?.pressed);
  if (name === 'heavy') return Boolean(pad?.Y ?? pad?.buttons?.[BUTTON_INDEX.heavy]?.pressed);
  if (name === 'dodge') return Boolean(pad?.B ?? pad?.buttons?.[BUTTON_INDEX.dodge]?.pressed);
  if (name === 'parry') return Number(pad?.L1 ?? pad?.buttons?.[BUTTON_INDEX.parry]?.value ?? 0) > 0.5;
  if (name === 'skill') return Number(pad?.R1 ?? pad?.buttons?.[BUTTON_INDEX.skill]?.value ?? 0) > 0.5;
  if (name === 'interact') return Boolean(pad?.up ?? pad?.buttons?.[BUTTON_INDEX.interact]?.pressed);
  if (name === 'pause') return Boolean(pad?.buttons?.[BUTTON_INDEX.pause]?.pressed);
  return Boolean(pad?.buttons?.[BUTTON_INDEX[name]]?.pressed);
}

function readAxis(pad, stick, index) {
  const value = pad?.[stick]?.[index % 2 === 0 ? 'x' : 'y']
    ?? pad?.axes?.[index]?.getValue?.()
    ?? pad?.axes?.[index]?.value
    ?? 0;
  return axisValue(value);
}

/**
 * Convert a Phaser Gamepad snapshot into the same edge and analog intents
 * consumed by ExpeditionScene. The previous held state is caller-owned so a
 * held button is consumed once, just like a keyboard edge.
 */
export function sampleGamepad(pad, previous = {}) {
  if (!pad || pad.connected === false) {
    return {
      connected: false,
      moveX: 0,
      aimX: 0,
      aimY: 0,
      held: {},
      pressed: {},
    };
  }

  const stickX = readAxis(pad, 'leftStick', 0);
  const moveX = stickX || (pad.left ? -1 : 0) + (pad.right ? 1 : 0);
  const aimX = readAxis(pad, 'rightStick', 2);
  const aimY = readAxis(pad, 'rightStick', 3);
  const held = Object.fromEntries(Object.keys(BUTTON_INDEX).map(name => [name, readButton(pad, name)]));
  const pressed = Object.fromEntries(Object.entries(held)
    .map(([name, value]) => [name, value && !previous[name]]));

  return { connected: true, moveX, aimX, aimY, held, pressed };
}

const INTENTS = ['jump', 'light', 'heavy', 'parry', 'dodge', 'characterSkill', 'interact', 'pause'];

export function sampleInputIntent({
  pad,
  previousGamepadHeld = {},
  keyboardMoveX = 0,
  touchInput,
  menuActive = false,
} = {}) {
  const gamepad = sampleGamepad(pad, previousGamepadHeld);
  const touchMoveX = Number(touchInput?.isHeld?.('right') ?? false)
    - Number(touchInput?.isHeld?.('left') ?? false);
  const touchPressed = Object.fromEntries(INTENTS.map(name => [name, Boolean(touchInput?.consumeEdge?.(name))]));
  const pressed = {
    ...gamepad.pressed,
    characterSkill: gamepad.pressed.skill,
  };
  delete pressed.skill;
  for (const intent of INTENTS) pressed[intent] = Boolean(pressed[intent] || touchPressed[intent]);
  if (menuActive) {
    for (const intent of INTENTS) {
      if (intent !== 'pause') pressed[intent] = false;
    }
  }

  return {
    moveX: menuActive ? touchMoveX || keyboardMoveX : gamepad.moveX || touchMoveX || keyboardMoveX,
    aimX: menuActive ? 0 : gamepad.aimX,
    aimY: menuActive ? 0 : gamepad.aimY,
    held: gamepad.held,
    pressed,
  };
}

export function sampleGamepadMenu(pad, previous = {}) {
  const available = pad && pad.connected !== false;
  const horizontal = available ? readAxis(pad, 'leftStick', 0) : 0;
  const vertical = available ? readAxis(pad, 'leftStick', 1) : 0;
  const held = {
    previous: Boolean(available && (pad.up || pad.left || vertical < -0.5 || horizontal < -0.5)),
    next: Boolean(available && (pad.down || pad.right || vertical > 0.5 || horizontal > 0.5)),
    confirm: available ? readButton(pad, 'jump') : false,
    cancel: available ? readButton(pad, 'dodge') : false,
  };
  const pressed = Object.fromEntries(Object.entries(held)
    .map(([name, value]) => [name, value && !previous[name]]));
  return { held, pressed };
}

export { DEADZONE, BUTTON_INDEX, INTENTS };
