import { getCoverZoom } from '../runtime/cover-zoom.js';
import { drawNpcAnimation, drawPlayerCharacter, getNpcAnimationPose, getPlayerAnimationPose } from '../presentation/character-animation.js';

const WIDTH = 1536;
const HEIGHT = 576;
const FLOOR_Y = 448;
const SERVICE_DISTANCE = 62;
const CAMPFIRE_X = 760;
const ENTRANCE_X = 1500;

const NPC_DEFINITIONS = [
  { id: 'lanzhi', name: '岚枝', service: '修习与天赋', x: 160, role: 'trainer' },
  { id: 'bulo', name: '布洛', service: '工坊与装备', x: 450, role: 'smith' },
  { id: 'loren', name: '洛恩', service: '地图与出征', x: 1100, role: 'warden' },
  { id: 'miru', name: '弥露', service: '档案与调查', x: 1400, role: 'keeper' },
];

export class CampScene extends Phaser.Scene {
  constructor() { super('Camp'); }

  create() {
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
    this.playerShadow = this.add.ellipse(CAMPFIRE_X, FLOOR_Y - 1, 26, 8, 0x10201b, 0.55).setDepth(9);
    this.player = this.add.image(CAMPFIRE_X, FLOOR_Y, 'hero').setOrigin(0.5, 1).setScale(0.82).setDepth(10).setVisible(false);
    this.playerArt = this.add.graphics().setDepth(10);
    for (const npc of this.npcs) npc.motionArt = this.add.graphics().setDepth(10);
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
    addProp('flowers', 800, 0.84, 7);
    addProp('grass-b', 1040, 0.92, 7);
    addProp('mushrooms', 1280, 0.75, 7);
    this.drawTrainingYard();
    this.drawForge();
    this.drawMapDesk();
    this.drawArchiveLamp();

    this.fire = this.add.ellipse(CAMPFIRE_X, FLOOR_Y - 8, 30, 17, 0xd77c48, 0.94).setDepth(8);
    this.fireInner = this.add.ellipse(CAMPFIRE_X, FLOOR_Y - 13, 13, 17, 0xf0cf7d, 0.96).setDepth(8);
    this.fireGlow = this.add.circle(CAMPFIRE_X, FLOOR_Y - 10, 26, 0xffc878, 0.08).setDepth(7);
    this.tweens.add({ targets: [this.fire, this.fireInner], scaleY: 0.7, duration: 460, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.tweens.add({ targets: this.fireGlow, alpha: 0.16, scale: 1.2, duration: 820, yoyo: true, repeat: -1 });
    this.add.text(CAMPFIRE_X, FLOOR_Y - 42, '回营点', {
      color: '#ffb12b', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '10px',
      backgroundColor: '#1c1d24',
    }).setOrigin(0.5, 1).setPadding(4, 2).setDepth(12);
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
    this.add.rectangle(1400, FLOOR_Y - 24, 4, 40, 0x493b30).setDepth(7);
    this.add.rectangle(1394, FLOOR_Y - 44, 16, 11, 0x66533b).setDepth(7);
    this.add.rectangle(1397, FLOOR_Y - 42, 10, 7, 0xb6d9a1).setDepth(8);
    this.add.circle(1400, FLOOR_Y - 42, 13, 0x9fd28e, 0.12).setDepth(6);
    this.add.text(1400, FLOOR_Y - 72, '根灯书屋', { color: '#c8d6b5', fontSize: '9px' }).setOrigin(0.5).setDepth(8);
  }

  createNpc(definition) {
    const { id, name, service, role, x } = definition;
    const group = this.add.container(x, FLOOR_Y).setDepth(9);
    const art = this.add.graphics();
    const rect = (color, left, top, width, height) => {
      art.fillStyle(color, 1);
      art.fillRect(left, top, width, height);
    };
    const ink = 0x202923;
    const cloth = {
      trainer: { main: 0x637c69, dark: 0x354d43, light: 0x9aa77c, accent: 0xc97658, skin: 0xd8ae82, hair: 0x382e2b },
      smith: { main: 0x557b70, dark: 0x314e4a, light: 0xa4b08a, accent: 0xd7a85e, skin: 0xc99068, hair: 0x332e29 },
      warden: { main: 0x60734d, dark: 0x37473a, light: 0xb6ad79, accent: 0xd5bd7a, skin: 0xd0a078, hair: 0x302d29 },
      keeper: { main: 0x587b82, dark: 0x354f58, light: 0xa5bbad, accent: 0x92c6ae, skin: 0xc99a78, hair: 0x302e38 },
    }[role];

    // Pixel-cluster silhouette: dark face opening, two light eyes, layered cloth and a role prop.
    rect(0x14211c, -12, -2, 24, 4);
    rect(ink, -7, -12, 6, 11); rect(ink, 2, -12, 6, 11);
    rect(0x605347, -8, -3, 8, 3); rect(0x605347, 1, -3, 8, 3);

    if (role === 'trainer') {
      rect(ink, -10, -36, 20, 24); rect(cloth.dark, -9, -35, 18, 20);
      rect(cloth.main, -7, -36, 14, 18); rect(cloth.light, -5, -34, 4, 8);
      rect(cloth.accent, -10, -25, 20, 4); rect(0xe5d0a0, -3, -25, 6, 4);
      rect(cloth.dark, -13, -34, 5, 15); rect(cloth.main, -12, -33, 3, 11);
      rect(cloth.main, 8, -32, 5, 12); rect(cloth.light, 8, -33, 4, 3);
      rect(ink, -12, -16, 24, 5); rect(cloth.main, -10, -17, 20, 4);
      // Tied headcloth and the upright practice staff establish the instructor read.
      rect(cloth.hair, -7, -51, 14, 5); rect(cloth.accent, -9, -47, 18, 3);
      rect(cloth.light, 5, -49, 7, 2); rect(cloth.accent, 10, -51, 5, 2);
    } else if (role === 'smith') {
      rect(ink, -15, -34, 30, 23); rect(cloth.dark, -14, -33, 28, 19);
      rect(cloth.main, -12, -35, 24, 19); rect(cloth.light, -12, -33, 5, 10);
      rect(cloth.dark, -10, -26, 20, 13); rect(cloth.accent, -8, -25, 16, 10);
      rect(cloth.light, -6, -24, 12, 2); rect(cloth.dark, -8, -15, 16, 3);
      rect(ink, -15, -33, 6, 11); rect(cloth.main, -14, -32, 4, 9);
      rect(cloth.main, 10, -33, 6, 12); rect(cloth.light, 11, -34, 5, 3);
      rect(ink, -10, -49, 20, 8); rect(0x8d6440, -12, -44, 24, 4);
      rect(cloth.light, -10, -50, 6, 3); rect(cloth.light, 4, -50, 6, 3);
      rect(0x2e2d29, -7, -44, 14, 8); rect(cloth.skin, -5, -41, 10, 4);
      // Apron seams and hammer make the broad, low silhouette specific to the smith.
      rect(cloth.dark, -5, -24, 2, 8); rect(cloth.dark, 3, -24, 2, 8);
    } else if (role === 'warden') {
      rect(ink, -12, -38, 24, 27); rect(cloth.dark, -11, -37, 22, 23);
      rect(cloth.main, -8, -38, 17, 24); rect(cloth.light, -7, -36, 4, 9);
      // One long patrol mantle and a narrow tube read at a glance.
      rect(cloth.dark, -15, -37, 7, 18); rect(cloth.main, -14, -36, 5, 14);
      rect(cloth.main, 9, -35, 6, 18); rect(cloth.light, 10, -34, 3, 7);
      rect(ink, -11, -17, 22, 6); rect(cloth.main, -9, -18, 18, 5);
      rect(cloth.accent, -8, -28, 16, 4); rect(cloth.light, -2, -28, 4, 4);
      rect(cloth.hair, -8, -51, 16, 5); rect(cloth.main, -11, -48, 22, 5);
      rect(cloth.light, -10, -48, 7, 2); rect(cloth.skin, -5, -45, 10, 10);
      rect(ink, -6, -44, 12, 8); rect(0xc8e5d4, -3, -41, 2, 2); rect(0xc8e5d4, 2, -41, 2, 2);
      rect(0xd3bd7e, -12, -15, 5, 4);
    } else {
      // Tapered hood and long A-line robe; one book and one cool lamp form the keeper's asymmetry.
      rect(ink, -12, -37, 24, 27); rect(cloth.dark, -11, -36, 22, 22);
      rect(cloth.main, -8, -36, 16, 21); rect(cloth.light, -6, -34, 4, 12);
      rect(cloth.dark, -13, -22, 26, 10); rect(cloth.main, -12, -20, 24, 6);
      rect(ink, -15, -15, 30, 5); rect(cloth.main, -13, -16, 26, 4);
      rect(cloth.accent, -2, -29, 4, 14); rect(cloth.light, -1, -28, 2, 10);
      rect(ink, -10, -49, 20, 12); rect(cloth.main, -8, -48, 16, 9);
      rect(cloth.dark, -11, -46, 4, 10); rect(cloth.dark, 7, -46, 4, 10);
      rect(cloth.skin, -5, -45, 10, 9); rect(ink, -6, -44, 12, 7);
      rect(0xc8e5d4, -3, -42, 2, 2); rect(0xc8e5d4, 2, -42, 2, 2);
      rect(0xd3bd7e, 9, -15, 5, 4);
    }
    group.add(art);
    this.add.ellipse(x, FLOOR_Y - 1, role === 'smith' ? 37 : 30, 8, 0x10201b, 0.48).setDepth(8);
    const label = this.add.text(x, FLOOR_Y - 60, name, {
      color: '#fff3dd', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '11px',
      backgroundColor: '#1c1d24', stroke: '#111116', strokeThickness: 2,
    }).setOrigin(0.5, 1).setPadding(5, 2).setDepth(12).setVisible(false);
    const npc = { ...definition, name, service, group, art, label, motionMode: 'idle', resetStartedAt: null };
    group.setData('npcId', id);
    return npc;
  }

  getNpc(id) { return this.npcs.find(npc => npc.id === id) ?? null; }

  clearInput() {
    this.input.keyboard.resetKeys();
  }

  update(_time, delta) {
    if (!this.player || window.__nekaApp.currentScene !== 'Camp') return;
    this.animationTick += Math.max(0, Math.min(delta, 50)) * 0.06;
    if (window.__nekaApp.activeCampService) {
      this.clearInput();
      this.playerArt.clear();
      drawPlayerCharacter(this.playerArt, this.player.x, FLOOR_Y,
        getPlayerAnimationPose({ tick: Math.floor(this.animationTick), facing: this.facing }), 'blade');
      this.updateNpcAnimations();
      return;
    }

    let direction = 0;
    if (this.cursors.left.isDown || this.leftKey.isDown) direction -= 1;
    if (this.cursors.right.isDown || this.rightKey.isDown) direction += 1;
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
    for (const npc of this.npcs) npc.label.setVisible(npc.id === nearest?.id);
    this.nearbyNpc = nearest;
    this.updateNpcAnimations();
    if (nearest?.id !== previousNearby?.id) {
      window.__nekaApp.setCampInteractionHint(nearest);
    }
  }

  updateNpcAnimations() {
    for (const npc of this.npcs) {
      const targetMode = window.__nekaApp.activeCampService === npc.id ? 'service'
        : this.nearbyNpc?.id === npc.id ? 'greet' : 'idle';
      if (npc.motionMode === 'service' && targetMode === 'idle') npc.resetStartedAt = this.animationTick;
      if (targetMode !== 'idle') npc.resetStartedAt = null;
      npc.motionMode = targetMode;
      const resetting = targetMode === 'idle' && npc.resetStartedAt !== null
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
