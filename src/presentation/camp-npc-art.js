const INK = 0x202923;

const CLOTH = {
  smith: { main: 0x557b70, dark: 0x314e4a, light: 0xa4b08a, accent: 0xd7a85e, skin: 0xc99068, hair: 0x332e29 },
};

export function drawCampNpcBase(graphics, x, groundY, role, pose = {}) {
  if (role === 'trainer') {
    drawTrainer(graphics, x, groundY, pose);
    return;
  }
  if (role === 'warden') {
    drawWarden(graphics, x, groundY, pose);
    return;
  }

  const pixel = (color, left, top, width, height) => {
    graphics.fillStyle(color, 1).fillRect(Math.round(x + left), Math.round(groundY + top), width, height);
  };
  const cloth = CLOTH[role];
  pixel(0x14211c, -12, -2, 24, 4);
  pixel(INK, -7, -12, 6, 11); pixel(INK, 2, -12, 6, 11);
  pixel(0x605347, -8, -3, 8, 3); pixel(0x605347, 1, -3, 8, 3);

  if (role === 'smith') {
    pixel(INK, -15, -34, 30, 23); pixel(cloth.dark, -14, -33, 28, 19);
    pixel(cloth.main, -12, -35, 24, 19); pixel(cloth.light, -12, -33, 5, 10);
    pixel(cloth.dark, -10, -26, 20, 13); pixel(cloth.accent, -8, -25, 16, 10);
    pixel(cloth.light, -6, -24, 12, 2); pixel(cloth.dark, -8, -15, 16, 3);
    pixel(INK, -15, -33, 6, 11); pixel(cloth.main, -14, -32, 4, 9);
    pixel(cloth.main, 10, -33, 6, 12); pixel(cloth.light, 11, -34, 5, 3);
    pixel(INK, -10, -49, 20, 8); pixel(0x8d6440, -12, -44, 24, 4);
    pixel(cloth.light, -10, -50, 6, 3); pixel(cloth.light, 4, -50, 6, 3);
    pixel(0x2e2d29, -7, -44, 14, 8); pixel(cloth.skin, -5, -41, 10, 4);
    pixel(cloth.dark, -5, -24, 2, 8); pixel(cloth.dark, 3, -24, 2, 8);
  }
}

function trainerPose(pose) {
  return {
    mode: pose.mode ?? 'idle',
    bob: pose.bob ?? 0,
    turn: pose.turn ?? 0,
    gesture: pose.gesture ?? 0,
    check: Math.max(0, Math.min(1, pose.trainerCheck ?? 0)),
    greeting: Math.max(0, Math.min(1, pose.trainerGreeting ?? 0)),
    demo: Math.max(0, Math.min(1, pose.trainerDemo ?? 0)),
  };
}

function drawTrainer(graphics, x, groundY, pose) {
  const state = trainerPose(pose);
  const pixel = (color, left, top, width, height) => {
    graphics.fillStyle(color, 1).fillRect(
      Math.round(x + left), Math.round(groundY + top), width, height,
    );
  };
  const line = (fromX, fromY, toX, toY, width, color) => {
    graphics.lineStyle(width, 0x171a26, 1)
      .lineBetween(Math.round(x + fromX), Math.round(groundY + fromY),
        Math.round(x + toX), Math.round(groundY + toY));
    graphics.lineStyle(Math.max(1, width - 2), color, 1)
      .lineBetween(Math.round(x + fromX), Math.round(groundY + fromY),
        Math.round(x + toX), Math.round(groundY + toY));
  };
  const bob = Math.round(state.bob * 0.25);
  const lean = Math.round(state.demo * 2 + state.turn * 0.25);
  const top = offset => offset + bob;
  const gait = Number.isFinite(pose.gait) ? pose.gait : 0;
  const leftLift = Math.round(Math.max(0, pose.gait ?? 0) * 1.5);
  const rightLift = Math.round(Math.max(0, -(pose.gait ?? 0)) * 1.5);
  const leftStep = Math.round(gait * 1.5);
  const rightStep = -leftStep;
  const check = state.mode === 'idle' ? state.check : 0;
  const greeting = state.mode === 'greet' ? state.greeting : 0;
  const demo = state.mode === 'service' ? state.demo : 0;
  const returning = state.mode === 'reset' ? Math.max(0, Math.min(1, state.gesture / 7)) : 0;
  const stance = Math.round(demo * 3 - returning);
  const ink = 0x171a26;
  const hair = 0x39313b;
  const hairLight = 0x5a4950;
  const skin = 0xd3a082;
  const shirt = 0x303c55;
  const shirtShade = 0x222c43;
  const shirtLight = 0x536780;
  const cuff = 0xb6b3ac;
  const sash = 0xa95039;
  const sashLight = 0xd17a4e;
  const wood = 0x8a5637;
  const woodLight = 0xb5814d;
  const brass = 0xc29a61;

  // The staff rests diagonally behind the shoulder, then lowers for teaching.
  if (demo < 0.52) {
    line(-24, -8, 18 - lean, -61 + Math.round(demo * 13), 5, wood);
    line(4, -47, 13, -58 + Math.round(demo * 13), 2, woodLight);
  } else {
    const lift = Math.round((demo - 0.52) * 12);
    line(-25, -26 + lift, 28, -20 - lift, 5, wood);
    line(-16, -26 + lift, 20, -21 - lift, 2, woodLight);
  }

  // Short wrapped legs and broad training boots keep the body compact.
  pixel(ink, -14 + stance + leftStep, top(-13 - leftLift), 12, 11);
  pixel(ink, 3 - stance + rightStep, top(-13 - rightLift), 12, 11);
  pixel(0x303347, -12 + stance + leftStep, top(-12 - leftLift), 9, 8);
  pixel(0x303347, 5 - stance + rightStep, top(-12 - rightLift), 9, 8);
  pixel(cuff, -11 + stance + leftStep, top(-9 - leftLift), 8, 3);
  pixel(cuff, 6 - stance + rightStep, top(-9 - rightLift), 8, 3);
  pixel(ink, -16 + stance + leftStep, top(-4 - leftLift), 14, 5);
  pixel(ink, 3 - stance + rightStep, top(-4 - rightLift), 14, 5);
  pixel(0x443943, -14 + stance + leftStep, top(-3 - leftLift), 11, 3);
  pixel(0x443943, 5 - stance + rightStep, top(-3 - rightLift), 11, 3);
  pixel(brass, -7 + stance + leftStep, top(-2 - leftLift), 4, 1);
  pixel(brass, 8 - stance + rightStep, top(-2 - rightLift), 4, 1);

  // Short training jacket with rolled sleeves, crossed collar and warm sash.
  pixel(ink, -19 + lean, top(-48), 38, 24);
  pixel(shirtShade, -17 + lean, top(-46), 34, 21);
  pixel(shirt, -15 + lean, top(-45), 30, 19);
  pixel(shirtLight, -13 + lean, top(-43), 7, 11);
  pixel(shirtShade, 6 + lean, top(-43), 7, 10);
  pixel(0x7f8994, -4 + lean, top(-44), 8, 13);
  pixel(ink, -18 + lean, top(-30), 36, 5);
  pixel(sash, -16 + lean, top(-29), 32, 4);
  pixel(sashLight, -10 + lean, top(-28), 12, 2);
  pixel(ink, -2 + lean, top(-30), 7, 6);
  pixel(brass, -1 + lean, top(-29), 5, 4);

  // Compact head, tied hair and orange headband; eyes stay readable at sprite scale.
  pixel(ink, -15 + lean, top(-66), 30, 5);
  pixel(hair, -17 + lean, top(-62), 34, 12);
  pixel(hairLight, -14 + lean, top(-61), 7, 5);
  pixel(ink, -14 + lean, top(-56), 28, 15);
  pixel(skin, -11 + lean, top(-55), 22, 12);
  pixel(0x9e4e3a, -14 + lean, top(-58), 28, 4);
  pixel(sashLight, -12 + lean, top(-57), 13, 2);
  pixel(0x8d4c39, -20 + lean, top(-56), 7, 3);
  pixel(sash, -24 + lean, top(-55), 5, 3);
  pixel(ink, -7 + lean, top(-49), 4, 3); pixel(ink, 4 + lean, top(-49), 4, 3);
  pixel(0x323040, -7 + lean, top(-49), 3, 2); pixel(0x323040, 4 + lean, top(-49), 3, 2);
  pixel(0x9e6049, -2 + lean, top(-46), 4, 1);

  // Sleeves remain close to the torso; greeting opens one hand without a long arm.
  pixel(ink, -25 + lean, top(-45), 10, 17);
  pixel(shirt, -23 + lean, top(-43), 7, 12);
  pixel(cuff, -23 + lean, top(-33), 8, 4);
  pixel(ink, 15 + lean, top(-45), 10, 17);
  pixel(shirtLight, 17 + lean, top(-43), 7, 11);
  pixel(cuff, 16 + lean, top(-33), 8, 4);
  const leftHandY = top(-30 - Math.round(greeting * 4 + demo * 2));
  const rightHandY = top(-30 - Math.round(check * 2 + demo * 4));
  pixel(ink, -23 + lean, leftHandY, 7, 6);
  pixel(skin, -22 + lean, leftHandY + 1, 5, 4);
  pixel(ink, 16 + lean, rightHandY, 7, 6);
  pixel(skin, 17 + lean, rightHandY + 1, 5, 4);
  if (greeting > 0.35) {
    pixel(ink, -25 + lean, top(-42 - Math.round(greeting * 3)), 7, 10);
    pixel(shirtLight, -23 + lean, top(-41 - Math.round(greeting * 3)), 4, 7);
    pixel(skin, -24 + lean, top(-48 - Math.round(greeting * 3)), 5, 5);
    pixel(0xf0d6be, -23 + lean, top(-49 - Math.round(greeting * 3)), 3, 2);
  }
  if (demo > 0.25) {
    pixel(ink, 8 + lean, top(-25), 8, 6);
    pixel(skin, 10 + lean, top(-24), 5, 4);
  }

  // Small wood practice blade and wrap ties distinguish training gear from weapons.
  pixel(ink, -20 + lean, top(-19), 6, 10);
  pixel(wood, -19 + lean, top(-18), 4, 8);
  pixel(brass, -20 + lean, top(-16), 6, 2);
  pixel(woodLight, -18 + lean, top(-21), 3, 3);
  pixel(cuff, -15 + lean, top(-10), 3, 2);

  if (demo > 0.25) {
    pixel(0x98a0a8, -30, top(-23), 6, 2);
    pixel(0xb9b1a4, -29, top(-22), 4, 1);
  }
}

function wardenPose(pose) {
  return {
    mode: pose.mode ?? 'idle',
    bob: pose.bob ?? 0,
    turn: pose.turn ?? 0,
    gesture: pose.gesture ?? 0,
    mapOpen: Math.max(0, Math.min(1, pose.wardenMapOpen ?? 0.55)),
    trace: Math.max(0, Math.min(1, pose.wardenTrace ?? 0)),
    point: Math.max(0, Math.min(1, pose.wardenPoint ?? 0)),
  };
}

function drawWarden(graphics, x, groundY, pose) {
  const state = wardenPose(pose);
  const pixel = (color, left, top, width, height) => {
    graphics.fillStyle(color, 1).fillRect(
      Math.round(x + left), Math.round(groundY + top), width, height,
    );
  };
  const line = (fromX, fromY, toX, toY, width, color) => {
    graphics.lineStyle(width, 0x171925, 1)
      .lineBetween(Math.round(x + fromX), Math.round(groundY + fromY),
        Math.round(x + toX), Math.round(groundY + toY));
    graphics.lineStyle(Math.max(1, width - 2), color, 1)
      .lineBetween(Math.round(x + fromX), Math.round(groundY + fromY),
        Math.round(x + toX), Math.round(groundY + toY));
  };
  const bob = Math.round(state.bob * 0.2);
  const turn = Math.round(state.turn * 0.45);
  const top = offset => offset + bob;
  const leftLift = Math.round(Math.max(0, pose.gait ?? 0) * 1.5);
  const rightLift = Math.round(Math.max(0, -(pose.gait ?? 0)) * 1.5);
  const leftStep = Math.round((pose.gait ?? 0) * 1.5);
  const rightStep = -leftStep;
  const returning = state.mode === 'reset' ? Math.max(0, Math.min(1, state.gesture / 6)) : 0;
  const point = state.mode === 'service' ? state.point : 0;
  const trace = state.mode === 'idle' || state.mode === 'service' ? state.trace : 0;
  const mapOpen = state.mode === 'greet' ? state.mapOpen * 0.7
    : state.mode === 'reset' ? 0.55 + (1 - returning) * 0.25
      : state.mapOpen;
  const ink = 0x171925;
  const navy = 0x26324c;
  const blue = 0x354b70;
  const blueLight = 0x617998;
  const slate = 0x7a8798;
  const pale = 0xc9c1ae;
  const parchment = 0xe2d0a4;
  const paperShade = 0xb79b70;
  const leather = 0x684934;
  const leatherLight = 0x9a7047;
  const brass = 0xc39a5e;
  const cyan = 0x65c8d8;
  const skin = 0xd5aa8c;

  // The travel staff and map tube sit beside the silhouette, not across the torso.
  line(22, -5, 22 - point * 2, -66, 5, leather);
  pixel(ink, 17, -67 + bob, 10, 5); pixel(leatherLight, 19, -66 + bob, 6, 2);
  pixel(brass, 19, -48 + bob, 7, 2); pixel(cyan, 20, -43 + bob, 5, 3);
  pixel(ink, 17, -7 + bob, 11, 4); pixel(leatherLight, 19, -6 + bob, 7, 2);
  pixel(ink, -22, top(-23), 9, 19);
  pixel(leather, -20, top(-21), 5, 15);
  pixel(leatherLight, -21, top(-18), 7, 3);
  pixel(brass, -20, top(-14), 6, 2);

  // Short trouser legs and field boots stay visible below the split coat.
  pixel(ink, -11 + leftStep, top(-21 - leftLift), 10, 14);
  pixel(ink, 2 + rightStep, top(-21 - rightLift), 10, 14);
  pixel(navy, -9 + leftStep, top(-19 - leftLift), 7, 11);
  pixel(blue, 4 + rightStep, top(-19 - rightLift), 6, 11);
  pixel(ink, -13 + leftStep, top(-8 - leftLift), 13, 7);
  pixel(ink, 2 + rightStep, top(-8 - rightLift), 13, 7);
  pixel(leather, -11 + leftStep, top(-6 - leftLift), 10, 4);
  pixel(leather, 4 + rightStep, top(-6 - rightLift), 10, 4);
  pixel(brass, -8 + leftStep, top(-5 - leftLift), 4, 2);
  pixel(brass, 7 + rightStep, top(-5 - rightLift), 4, 2);

  // Split patrol coat and the asymmetric pale mantle create a narrow guard silhouette.
  pixel(ink, -16 + turn, top(-45), 32, 28);
  pixel(navy, -14 + turn, top(-43), 28, 24);
  pixel(blue, -12 + turn, top(-42), 24, 21);
  pixel(ink, -17, top(-28), 15, 21);
  pixel(navy, -15, top(-27), 12, 18);
  pixel(slate, -14, top(-25), 8, 14);
  pixel(ink, 2, top(-28), 16, 21);
  pixel(navy, 4, top(-27), 12, 18);
  pixel(blueLight, 8, top(-25), 5, 14);
  pixel(ink, -22, top(-44), 13, 22);
  pixel(slate, -20, top(-42), 9, 18);
  pixel(pale, -19, top(-40), 5, 14);
  pixel(ink, 10, top(-45), 15, 13);
  pixel(blueLight, 12, top(-43), 11, 9);
  pixel(cyan, 19, top(-39), 3, 4);
  pixel(ink, -14, top(-23), 28, 4);
  pixel(leather, -12, top(-22), 24, 3);
  pixel(brass, -2, top(-23), 6, 4);
  pixel(ink, 10, top(-22), 6, 3);
  pixel(brass, 12, top(-21), 3, 1);

  // Large head and pale hair echo the approved v2 while keeping the face quiet.
  pixel(ink, -15 + turn, top(-66), 30, 5);
  pixel(0x697489, -15 + turn, top(-64), 30, 7);
  pixel(slate, -17 + turn, top(-59), 34, 9);
  pixel(ink, -13 + turn, top(-53), 26, 15);
  pixel(0x252435, -11 + turn, top(-51), 22, 11);
  pixel(skin, -9 + turn, top(-45), 18, 7);
  pixel(0xc1c5ca, -6 + turn, top(-48), 12, 2);
  pixel(pale, -8 + turn, top(-53), 3, 3); pixel(pale, 5 + turn, top(-53), 3, 3);
  pixel(0x53647f, -19 + turn, top(-56), 6, 6);
  pixel(0x53647f, 13 + turn, top(-56), 6, 6);

  // High collar and tucked scarf break up the chest without hiding the map.
  pixel(ink, -13 + turn, top(-40), 26, 9);
  pixel(navy, -11 + turn, top(-39), 22, 6);
  pixel(slate, -5 + turn, top(-39), 10, 4);

  const mapLift = Math.round(point * 2 - returning * 2);
  const mapY = top(-36 - mapLift);
  const openedWidth = Math.round(12 + mapOpen * 9);
  const mapLeft = -openedWidth;
  const mapRight = openedWidth;
  pixel(ink, mapLeft - 1, mapY, openedWidth * 2 + 2, 15);
  pixel(leather, mapLeft, mapY + 1, openedWidth * 2, 13);
  pixel(parchment, mapLeft + 2, mapY + 2, Math.max(2, openedWidth * 2 - 4), 10);
  pixel(paperShade, mapLeft + 3, mapY + 3, Math.max(2, openedWidth - 6), 1);
  pixel(paperShade, 2, mapY + 3, Math.max(2, openedWidth - 6), 1);
  pixel(paperShade, mapLeft + 4, mapY + 6, Math.max(2, openedWidth - 8), 1);
  pixel(paperShade, 3, mapY + 6, Math.max(2, openedWidth - 8), 1);
  pixel(brass, mapLeft, mapY + 2, 2, 3);
  pixel(brass, mapRight - 2, mapY + 2, 2, 3);
  line(mapLeft + 4, mapY + 9, 0, mapY + 5 - Math.round(trace * 3), 1, blueLight);
  line(0, mapY + 5 - Math.round(trace * 3), mapRight - 4, mapY + 3, 1, cyan);
  pixel(0xe9d7ad, Math.round(-2 + trace * 4), mapY + 4 - Math.round(trace * 2), 2, 2);

  // Pen hand traces the map at rest, then reaches outward to indicate the road.
  const penStartX = 8 + turn;
  const penStartY = top(-28 - Math.round(trace * 3));
  const penEndX = penStartX + Math.round(5 + point * 18);
  const penEndY = penStartY - Math.round(point * 8);
  line(penStartX, penStartY, penEndX, penEndY, 2, leatherLight);
  pixel(skin, penStartX - 2, penStartY - 2, 5, 4);
  pixel(brass, penEndX - 1, penEndY - 1, 2, 2);
}
