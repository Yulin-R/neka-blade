import { getCoverZoom } from '../runtime/cover-zoom.js';
import { sampleGamepad, sampleGamepadMenu } from '../input/gamepad-intent.js';
import { drawNpcAnimation, drawPlayerCharacter, getNpcAnimationPose, getPlayerAnimationPose } from '../presentation/character-animation.js';

const WIDTH = 1536;
const HEIGHT = 576;
const FLOOR_Y = 448;
const SERVICE_DISTANCE = 62;
const CAMPFIRE_X = 700;
const PLAYER_START_X = 760;
const ENTRANCE_X = 1500;
const NPC_ART_DEPTH = 10;
const PLAYER_ART_DEPTH = 11;

const NPC_DEFINITIONS = [
  { id: 'lanzhi', name: '岚枝', service: '修习与天赋', x: 160, role: 'trainer' },
  { id: 'bulo', name: '布洛', service: '工坊与装备', x: 450, role: 'smith' },
  { id: 'loren', name: '洛恩', service: '地图与出征', x: 1100, role: 'warden' },
  { id: 'miru', name: '弥露', service: '档案与调查', x: 1400, role: 'keeper' },
];

export class CampScene extends Phaser.Scene {
  constructor() { super('Camp'); }

  create() {
    this.gamepadHeld = {};
    this.gamepadMenuHeld = {};
    this.add.image(0, 0, 'sky').setOrigin(0).setDisplaySize(WIDTH, HEIGHT);
    this.add.image(0, 0, 'far').setOrigin(0).setDisplaySize(WIDTH, HEIGHT).setAlpha(0.82);
    this.add.image(0, 0, 'mid').setOrigin(0).setDisplaySize(WIDTH, HEIGHT).setAlpha(0.94);
    this.drawGround();
    this.drawCampProps();
    this.npcs = NPC_DEFINITIONS.map(definition => this.createNpc(definition));
    this.nearbyNpc = null;
    this.facing = 1;
    this.walkPhase = 0;
    this.animationTick = 0;
    this.cursors = this.input.keyboard.createCursorKeys();
    this.leftKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A);
    this.rightKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D);
    this.interactHeld = false;
    this.input.keyboard.on('keydown-E', () => {
      if (this.interactHeld) return;
      this.interactHeld = true;
      if (!window.__nekaApp.activeCampService && this.nearbyNpc) {
        this.lastInteractionResult = window.__nekaApp.openCampService(this.nearbyNpc.id);
      }
    });
    this.input.keyboard.on('keyup-E', () => { this.interactHeld = false; });
    this.playerShadow = this.add.ellipse(PLAYER_START_X, FLOOR_Y - 1, 26, 8, 0x10201b, 0.55).setDepth(9);
    this.player = this.add.image(PLAYER_START_X, FLOOR_Y, 'hero').setOrigin(0.5, 1).setScale(0.82).setDepth(10).setVisible(false);
    this.playerArt = this.add.graphics().setDepth(PLAYER_ART_DEPTH);
    for (const npc of this.npcs) npc.motionArt = this.add.graphics().setDepth(NPC_ART_DEPTH);
    this.resizeCamera = gameSize => {
      const width = gameSize?.width ?? this.scale.width;
      const height = gameSize?.height ?? this.scale.height;
      const camera = this.cameras.main;
      const zoom = getCoverZoom(width, height, WIDTH, HEIGHT);
      const visibleHeight = height / zoom;
      camera.setBounds(0, 0, WIDTH, HEIGHT);
      camera.setZoom(zoom);
      camera.centerOn(this.player.x, FLOOR_Y - visibleHeight / 4);
    };
    this.resizeCamera();
    this.cameras.main.startFollow(this.player, true, 0.12, 0);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.resizeCamera, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.resizeCamera, this);
      this.gamepadHeld = {};
    });
    this.input.keyboard.resetKeys();
    window.__nekaApp.setCampInteractionHint(null);
    window.__nekaApp.render();
  }

  drawGround() {
    this.add.rectangle(WIDTH / 2, 430, WIDTH, 70, 0x152c27, 0.54).setDepth(3);
    for (let column = 0; column < WIDTH / 32; column += 1) {
      this.add.image(column * 32, FLOOR_Y, 'terrain', column % 4).setOrigin(0).setDepth(5);
      for (let row = 1; row < 4; row += 1) {
        this.add.image(column * 32, FLOOR_Y + row * 32, 'terrain', 8 + ((column + row * 3) % 4))
          .setOrigin(0).setDepth(5);
      }
    }
    this.add.rectangle(WIDTH / 2, FLOOR_Y + 1, WIDTH, 3, 0x9ab86e).setDepth(6);
    this.add.rectangle(WIDTH / 2, FLOOR_Y + 9, WIDTH, 2, 0x385345).setDepth(6);
  }

  drawCampProps() {
    const addProp = (name, x, scale = 1, depth = 4) =>
      this.add.image(x, FLOOR_Y + 1, 'props', name).setOrigin(0.5, 1).setScale(scale).setDepth(depth);

    addProp('root-tree', 38, 0.65);
    this.entrance = addProp('court-arch', ENTRANCE_X, 0.76);
    addProp('column-broken', 610, 0.74);
    addProp('crown-stele', 940, 0.72);
    addProp('canopy-left', 300, 0.57, 3);
    addProp('root-fan', 1230, 0.8);
    addProp('vine-long', 63, 0.9, 6);
    addProp('court-banner', 1450, 0.72, 6);
    addProp('bush-a', 245, 0.72, 7);
    addProp('fern-a', 335, 0.76, 7);
    addProp('flowers', 850, 0.84, 7);
    addProp('grass-b', 1040, 0.92, 7);
    addProp('mushrooms', 1280, 0.75, 7);
    this.drawTrainingYard();
    this.drawForge();
    this.drawMapDesk();
    this.drawArchiveShelf();
    this.drawArchiveLamp();

    this.fireGlow = this.add.circle(CAMPFIRE_X, FLOOR_Y - 10, 26, 0xffc878, 0.08).setDepth(7);
    this.tweens.add({ targets: this.fireGlow, alpha: 0.16, scale: 1.2, duration: 820, yoyo: true, repeat: -1 });
    const hearth = this.add.graphics({ x: CAMPFIRE_X, y: FLOOR_Y - 4 }).setDepth(8);
    hearth.fillStyle(0x28312e).fillRect(-19, -1, 38, 5);
    hearth.fillStyle(0x4e5d55).fillRect(-18, -4, 8, 5).fillRect(11, -4, 7, 5)
      .fillRect(-10, 0, 9, 4).fillRect(2, 0, 9, 4);
    hearth.fillStyle(0x8c9479).fillRect(-17, -4, 6, 2).fillRect(12, -4, 5, 2)
      .fillRect(-9, 0, 7, 1).fillRect(3, 0, 7, 1);
    hearth.fillStyle(0x382b25).fillRect(-13, -7, 26, 5);
    hearth.fillStyle(0x775035).fillRect(-12, -7, 10, 2).fillRect(3, -5, 10, 2);
    hearth.fillStyle(0xca6337).fillRect(-7, -6, 4, 2).fillRect(3, -7, 5, 2);
    this.fire = this.add.graphics({ x: CAMPFIRE_X, y: FLOOR_Y - 10 }).setDepth(8);
    this.fireFrame = -1;
    this.updateCampfire(0);
    this.add.text(CAMPFIRE_X, FLOOR_Y - 68, '回营点', {
      color: '#ffb12b', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '10px',
      backgroundColor: '#1c1d24',
    }).setOrigin(0.5, 1).setPadding(4, 2).setDepth(12);
  }

  updateCampfire(frame) {
    if (frame === this.fireFrame) return;
    this.fireFrame = frame;
    const tipX = [-2, 0, 2, 0][frame];
    const leftHeight = [12, 16, 14, 10][frame];
    const rightHeight = [16, 12, 10, 14][frame];
    const fire = this.fire;
    fire.clear();
    fire.fillStyle(0xb65332).fillRect(-11, -9, 22, 10)
      .fillRect(-9, -15, 18, 8).fillRect(-5, -21, 10, 8)
      .fillRect(tipX, -27, 4, 10)
      .fillRect(-11, -leftHeight, 4, 8).fillRect(7, -rightHeight, 4, 8);
    fire.fillStyle(0xed963d).fillRect(-8, -9, 16, 9)
      .fillRect(-6, -15, 12, 8).fillRect(-2, -21, 6, 8)
      .fillRect(tipX, -25, 2, 8)
      .fillRect(-9, -leftHeight + 2, 2, 6).fillRect(7, -rightHeight + 2, 2, 6);
    fire.fillStyle(0xf8cd70).fillRect(-5, -7, 10, 7)
      .fillRect(-3, -13, 6, 8).fillRect(0, -17, 2, 6);
    fire.fillStyle(0xffedb3).fillRect(-2, -5, 4, 5).fillRect(0, -9, 2, 4);
    fire.fillStyle(0xf8cd70, 0.7).fillRect(frame < 2 ? -6 : 6, -32 - frame * 2, 2, 2);
  }

  drawTrainingYard() {
    this.add.rectangle(160, FLOOR_Y - 37, 4, 51, 0x4a3426).setDepth(7);
    this.add.rectangle(160, FLOOR_Y - 52, 26, 6, 0x76563a).setDepth(7);
    this.add.rectangle(150, FLOOR_Y - 51, 6, 21, 0x78523b).setDepth(7);
    this.add.rectangle(170, FLOOR_Y - 51, 6, 21, 0x78523b).setDepth(7);
    this.add.ellipse(160, FLOOR_Y - 16, 34, 8, 0x292e25, 0.42).setDepth(7);
    this.add.text(160, FLOOR_Y - 82, '修习空地', { color: '#c8d6b5', fontSize: '9px' }).setOrigin(0.5).setDepth(8);
  }

  drawForge() {
    this.add.rectangle(450, FLOOR_Y - 11, 53, 19, 0x574839).setDepth(7);
    this.add.rectangle(450, FLOOR_Y - 25, 39, 11, 0x8d6a43).setDepth(7);
    this.add.rectangle(450, FLOOR_Y - 33, 28, 5, 0xd78952).setDepth(7);
    this.add.rectangle(450, FLOOR_Y - 38, 15, 3, 0xffd580).setDepth(7);
    this.add.ellipse(450, FLOOR_Y - 2, 64, 8, 0x292e25, 0.38).setDepth(7);
    this.add.text(450, FLOOR_Y - 69, '旧炉台', { color: '#c8d6b5', fontSize: '9px' }).setOrigin(0.5).setDepth(8);
  }

  drawMapDesk() {
    this.add.rectangle(1100, FLOOR_Y - 20, 52, 6, 0x704f38).setDepth(7);
    this.add.rectangle(1100, FLOOR_Y - 10, 5, 17, 0x523b2e).setDepth(7);
    this.add.rectangle(1083, FLOOR_Y - 31, 23, 2, 0xcab67d).setDepth(8);
    this.add.rectangle(1114, FLOOR_Y - 30, 16, 2, 0x8aa886).setDepth(8);
    this.add.rectangle(1100, FLOOR_Y - 2, 71, 8, 0x292e25, 0.32).setDepth(7);
    this.add.text(1100, FLOOR_Y - 59, '巡守地图', { color: '#c8d6b5', fontSize: '9px' }).setOrigin(0.5).setDepth(8);
  }

  drawArchiveLamp() {
    this.add.rectangle(1434, FLOOR_Y - 24, 4, 40, 0x342d58).setDepth(7);
    this.add.rectangle(1428, FLOOR_Y - 44, 16, 11, 0x51447f).setDepth(7);
    this.add.rectangle(1431, FLOOR_Y - 42, 10, 7, 0x77dff0).setDepth(8);
    this.add.circle(1434, FLOOR_Y - 42, 13, 0x7d8ee0, 0.12).setDepth(6);
    this.add.text(1400, FLOOR_Y - 72, '根灯书屋', { color: '#d4cdf5', fontSize: '9px' }).setOrigin(0.5).setDepth(8);
  }

  drawArchiveShelf() {
    const x = 1390;
    const wood = 0x493650;
    const edge = 0x241f3d;
    this.add.rectangle(x, FLOOR_Y - 27, 66, 46, edge).setDepth(5);
    this.add.rectangle(x, FLOOR_Y - 27, 60, 42, wood).setDepth(5);
    this.add.rectangle(x - 28, FLOOR_Y - 27, 4, 48, edge).setDepth(6);
    this.add.rectangle(x + 28, FLOOR_Y - 27, 4, 48, edge).setDepth(6);
    this.add.rectangle(x, FLOOR_Y - 39, 58, 3, 0x795374).setDepth(6);
    this.add.rectangle(x, FLOOR_Y - 19, 58, 3, 0x795374).setDepth(6);
    this.add.rectangle(x, FLOOR_Y - 2, 64, 4, edge).setDepth(6);
    for (const [offset, color, height] of [
      [-20, 0x344a8a, 10], [-13, 0x6250ad, 12], [-5, 0x384b85, 9],
      [4, 0x7354ae, 11], [13, 0xc8a779, 8], [20, 0x3f528d, 10],
    ]) {
      this.add.rectangle(x + offset, FLOOR_Y - 40 - height / 2, 5, height, color).setDepth(6);
      this.add.rectangle(x + offset, FLOOR_Y - 40 - height / 2, 5, 1, 0xd9c8e8, 0.55).setDepth(6);
    }
    this.add.rectangle(x - 15, FLOOR_Y - 21, 13, 5, 0x6655a0).setDepth(6);
    this.add.rectangle(x - 14, FLOOR_Y - 22, 11, 2, 0xe4c78d).setDepth(6);
    this.add.rectangle(x + 8, FLOOR_Y - 21, 16, 5, 0x4d477f).setDepth(6);
    this.add.rectangle(x + 8, FLOOR_Y - 22, 12, 2, 0xd7ba83).setDepth(6);
    this.add.rectangle(x - 31, FLOOR_Y - 1, 72, 5, 0x262039, 0.42).setDepth(6);
  }

  createNpc(definition) {
    const { id, name, service, role, x } = definition;
    const group = this.add.container(x, FLOOR_Y).setDepth(9);
    const focusRing = this.add.ellipse(
      x, FLOOR_Y - 2, role === 'smith' ? 42 : 36, 9, 0xffcf77, 0.16,
    ).setStrokeStyle(1, 0xffcf77, 0.86).setDepth(8.5).setVisible(false);
    this.add.ellipse(x, FLOOR_Y - 1, role === 'smith' ? 37 : 30, 8, 0x10201b, 0.48).setDepth(8);
    const label = this.add.text(x, FLOOR_Y - 60, name, {
      color: '#fff3dd', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '11px',
      backgroundColor: '#1c1d24', stroke: '#111116', strokeThickness: 2,
    }).setOrigin(0.5, 1).setPadding(5, 2).setDepth(12).setVisible(false);
    const npc = {
      ...definition, name, service, group, label, focusRing,
      motionMode: 'idle', resetStartedAt: null,
    };
    group.setData('npcId', id);
    return npc;
  }

  getNpc(id) { return this.npcs.find(npc => npc.id === id) ?? null; }

  clearInput() {
    this.input.keyboard.resetKeys();
    window.__nekaApp.touchInput?.clear();
  }

  update(_time, delta) {
    if (!this.player || window.__nekaApp.currentScene !== 'Camp') return;
    const gamepad = sampleGamepad(this.input.gamepad?.getAll?.()[0], this.gamepadHeld);
    this.gamepadHeld = gamepad.held;
    const menu = sampleGamepadMenu(this.input.gamepad?.getAll?.()[0], this.gamepadMenuHeld);
    this.gamepadMenuHeld = menu.held;
    this.animationTick += Math.max(0, Math.min(delta, 50)) * 0.06;
    this.updateCampfire(Math.floor(this.animationTick / 8) % 4);
    if (window.__nekaApp.activeCampService) {
      window.__nekaApp.handleGamepadMenu(menu.pressed, 'service-window');
      this.clearInput();
      for (const npc of this.npcs) npc.focusRing.setVisible(false);
      this.playerArt.clear();
      drawPlayerCharacter(this.playerArt, this.player.x, FLOOR_Y,
        getPlayerAnimationPose({ tick: Math.floor(this.animationTick), facing: this.facing }), 'blade');
      this.updateNpcAnimations();
      return;
    }

    const touch = window.__nekaApp.touchInput;
    const keyboardDirection = Number(this.cursors.right.isDown || this.rightKey.isDown)
      - Number(this.cursors.left.isDown || this.leftKey.isDown);
    const touchDirection = Number(touch?.isHeld('right') ?? false) - Number(touch?.isHeld('left') ?? false);
    const direction = gamepad.moveX || touchDirection || keyboardDirection;
    if (direction) {
      this.facing = direction;
      this.player.x = Phaser.Math.Clamp(this.player.x + direction * 180 * Math.min(delta, 50) / 1000, 28, WIDTH - 28);
      this.walkPhase += Math.abs(direction * 180 * Math.min(delta, 50) / 1000) * 0.13;
    }
    this.player.y = FLOOR_Y;
    this.playerArt.clear();
    drawPlayerCharacter(this.playerArt, this.player.x, FLOOR_Y, getPlayerAnimationPose({
      tick: Math.floor(this.animationTick), facing: this.facing, moving: direction !== 0,
      moveSpeed: direction ? 180 : 0, walkPhase: this.walkPhase,
    }), 'blade');
    this.playerShadow.x = this.player.x;
    this.player.setDepth(9 + this.player.x / 10000);

    const nearest = this.npcs
      .map(npc => ({ npc, distance: Math.abs(npc.x - this.player.x) }))
      .filter(entry => entry.distance <= SERVICE_DISTANCE)
      .sort((a, b) => a.distance - b.distance)[0]?.npc ?? null;
    const previousNearby = this.nearbyNpc;
    const focusPulse = 0.5 + 0.5 * Math.sin(this.animationTick * 0.35);
    for (const npc of this.npcs) {
      const focused = npc.id === nearest?.id;
      npc.label.setVisible(focused);
      npc.focusRing
        .setVisible(focused)
        .setScale(1 + focusPulse * 0.08, 1 + focusPulse * 0.12)
        .setAlpha(0.16 + focusPulse * 0.14);
    }
    this.nearbyNpc = nearest;
    this.updateNpcAnimations();
    const touchInteract = touch?.consumeEdge('interact');
    if ((gamepad.pressed.interact || touchInteract) && nearest) {
      this.lastInteractionResult = window.__nekaApp.openCampService(nearest.id);
      if (window.__nekaApp.activeCampService) return;
    }
    if (nearest?.id !== previousNearby?.id) {
      window.__nekaApp.setCampInteractionHint(nearest);
    }
  }

  updateNpcAnimations() {
    for (const npc of this.npcs) {
      const targetMode = window.__nekaApp.activeCampService === npc.id ? 'service'
        : this.nearbyNpc?.id === npc.id ? 'greet' : 'idle';
      if (npc.motionMode === 'service' && targetMode !== 'service') npc.resetStartedAt = this.animationTick;
      if (targetMode === 'service') npc.resetStartedAt = null;
      npc.motionMode = targetMode;
      const resetting = targetMode !== 'service' && npc.resetStartedAt !== null
        && this.animationTick - npc.resetStartedAt < 18;
      const mode = resetting ? 'reset' : targetMode;
      if (!resetting) npc.resetStartedAt = null;
      const poseTick = mode === 'reset' ? Math.floor(this.animationTick - npc.resetStartedAt)
        : Math.floor(this.animationTick);
      const pose = getNpcAnimationPose(npc.role, poseTick, mode);
      npc.group.setY(FLOOR_Y + pose.bob).setAngle(pose.turn);
      drawNpcAnimation(npc.motionArt, npc.x, FLOOR_Y + pose.bob, npc.role, pose);
    }
  }
}
