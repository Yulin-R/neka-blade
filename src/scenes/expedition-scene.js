import { FixedStepClock, SIMULATION_STEP_MS } from '../runtime/fixed-step.js';
import {
  allocateAttackSlots, createEnemyCombatState, createPlayerCombatState,
  resolveEnemyHit, resolvePlayerAttacks,
} from '../domain/combat-resolution.js';
import {
  createEnemyEncounter, defeatEnemyEncounter, enemyMeleeReachesTarget, getEnemyAttackRequest,
  getEnemyDefinition, getPlayerAttackDamage, interruptEnemyEncounter, stepEnemyEncounter,
} from '../domain/enemy-encounter.js';
import { die, recordEncounterHit, DROP_SLOTS } from '../domain/expedition.js';
import {
  createGuardianEncounter, damageGuardianEncounter, getGuardianDefinition, getGuardianHurtbox, getGuardianPlayerDamage,
  guardianAttackReachesTarget, guardianMeleeHits, resolveGuardianCounter, stepGuardianEncounter,
} from '../domain/guardian-encounter.js';
import { PlayerActions } from '../domain/player-actions.js';
import { PlayerMovement } from '../domain/player-movement.js';
import { isMeleeBladeTouchingRect, isMeleeTargetInArc, MELEE_ARC_HALF_ANGLE } from '../domain/melee-targeting.js';
import { getParryOpeningExpiryTick, getTalentAttackDamageBonus, getTalentEvasionFocusGain, getTalentMoveSpeedBonus, isParryOpeningActive } from '../domain/talent-effects.js';
import { attemptWandererSkillCast, getWandererPassiveEffects, resolveWandererSkillLoadout, WANDERER_ACTIVES, WANDERER_PASSIVES } from '../domain/character-skills.js';
import { getFirstSliceRoomLayout } from '../content/first-slice-room-layouts.js';
import { WEAPONS } from '../content/weapons/index.js';
import { getEquippedTrinket, getEchoBuckleFocusGain } from '../domain/trinkets.js';
import { getCoverZoom } from '../runtime/cover-zoom.js';
import { drawPlayerCharacter, getPlayerAnimationPose, getPlayerBladeSegment, getPlayerBladeTrail } from '../presentation/character-animation.js';
import { sampleInputIntent, sampleGamepadMenu } from '../input/gamepad-intent.js';

const WIDTH = 1024;
const HEIGHT = 576;
const UNIT = 32;
const PLAYER_GROUND_Y = 420;
const SAFE_FLOOR_Y = 480;
const JUMP_SPEED = 12 * UNIT;
const GRAVITY = 24 * UNIT;
const EXIT = Object.freeze({ x: 992, y: 422, radius: 2 * UNIT });
const ROOM_ONE_ENEMIES = Object.freeze([
  Object.freeze({ enemyId: 'pursuer-a', typeId: 'pursuer', x: 230, minX: 24, maxX: 248, y: 454, dropSlotId: 'r1/pursuer-a/iron' }),
  Object.freeze({ enemyId: 'pursuer-b', typeId: 'pursuer', x: 450, minX: 426, maxX: 630, y: 454, dropSlotId: 'r1/pursuer-b/iron' }),
  Object.freeze({ enemyId: 'crossbow-a', typeId: 'crossbowman', x: 820, minX: 704, maxX: 1000, y: 422, dropSlotId: 'r1/archer/iron-crystal' }),
]);
const ROOM_TWO_ENEMIES = Object.freeze([
  Object.freeze({ enemyId: 'shield-a', typeId: 'shieldbearer', x: 230, minX: 24, maxX: 248, y: 454, dropSlotId: 'r2/shield/iron' }),
  Object.freeze({ enemyId: 'pursuer-b', typeId: 'pursuer', x: 450, minX: 426, maxX: 630, y: 454, dropSlotId: 'r2/pursuer/iron' }),
  Object.freeze({ enemyId: 'crossbow-a', typeId: 'crossbowman', x: 820, minX: 704, maxX: 1000, y: 390, dropSlotId: 'r2/archer/iron-crystal' }),
]);
const ROOM_THREE_ENEMIES = Object.freeze([
  Object.freeze({ enemyId: 'thorn-a', typeId: 'thornlancer', x: 230, minX: 24, maxX: 248, y: 454, dropSlotId: 'r3/thorn/iron' }),
  Object.freeze({ enemyId: 'shield-a', typeId: 'shieldbearer', x: 450, minX: 426, maxX: 630, y: 454, dropSlotId: 'r3/shield/iron-crystal' }),
  Object.freeze({ enemyId: 'crossbow-a', typeId: 'crossbowman', x: 820, minX: 704, maxX: 1000, y: 390, dropSlotId: 'r3/archer/iron' }),
]);
const ROOM_ROSTERS = Object.freeze([ROOM_ONE_ENEMIES, ROOM_TWO_ENEMIES, ROOM_THREE_ENEMIES]);

function drawEnemyContactSpark(graphics, x, y, sourceSide, age, lethal = false) {
  if (age < 0 || age >= 7) return;
  const alpha = 1 - age / 7;
  const spread = 4 + Math.floor(age / 2);
  const color = lethal ? 0xffc566 : 0xf4d4ae;
  graphics.fillStyle(color, alpha).fillRect(x - 2, y - 2, 5, 5);
  graphics.lineStyle(2, color, alpha)
    .beginPath()
    .moveTo(x - sourceSide * spread, y - spread)
    .lineTo(x + sourceSide * spread, y + spread)
    .strokePath();
}

function segmentRectEntryT(x1, y1, x2, y2, rect) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let entry = 0;
  let exit = 1;
  for (const [origin, delta, min, max] of [[x1, dx, rect.left, rect.right], [y1, dy, rect.top, rect.bottom]]) {
    if (delta === 0) {
      if (origin < min || origin > max) return null;
      continue;
    }
    const a = (min - origin) / delta;
    const b = (max - origin) / delta;
    const near = Math.min(a, b);
    const far = Math.max(a, b);
    entry = Math.max(entry, near);
    exit = Math.min(exit, far);
    if (entry > exit) return null;
  }
  return entry >= 0 && entry <= 1 ? entry : null;
}

function drawEnemyDefeat(graphics, enemy, tick) {
  const age = tick - enemy.defeatedAt;
  if (age < 0 || age >= 18) return;
  const collapse = Math.min(1, age / 5);
  const fade = 1 - Math.max(0, age - 8) / 10;
  const facing = enemy.state.direction;
  const hitSourceSide = enemy.hitSourceSide ?? facing;
  const direction = -hitSourceSide;
  const x = enemy.state.x + direction * Math.round(collapse * 8);
  const bodyWidth = 14 + Math.round(collapse * 10);
  const bodyHeight = 20 - Math.round(collapse * 12);
  const bodyLeft = x - Math.floor(bodyWidth / 2);
  const bodyTop = enemy.state.y - 19 + Math.round(collapse * 11);
  const bodyColor = enemy.typeId === 'crossbowman' ? 0x46605b
    : enemy.typeId === 'shieldbearer' ? 0x626758
      : enemy.typeId === 'thornlancer' ? 0x5d4940 : 0x543d39;
  const headX = x + direction * Math.round(collapse * 10);
  const headY = enemy.state.y - 25 + Math.round(collapse * 11);
  graphics.fillStyle(0x302724, fade).fillRect(bodyLeft - 1, bodyTop, bodyWidth + 2, bodyHeight + 3);
  graphics.fillStyle(bodyColor, fade).fillRect(bodyLeft, bodyTop + 1, bodyWidth, bodyHeight);
  graphics.fillStyle(0xb7a064, fade).fillRect(bodyLeft + 2, bodyTop + 2, Math.max(2, bodyWidth - 8), 2);
  graphics.fillStyle(0x332b28, fade).fillRect(headX - 4, headY - 1, 9, 8);
  graphics.fillStyle(0x806b56, fade).fillRect(headX - 3, headY, 7, 6);
  graphics.fillStyle(0xb85e4d, fade).fillRect(headX + facing, headY + 2, 2, 2);
  graphics.fillStyle(0x302724, fade).fillRect(bodyLeft - 5, bodyTop + bodyHeight, 7, 3);
  graphics.fillStyle(0x302724, fade).fillRect(bodyLeft + bodyWidth - 2, bodyTop + bodyHeight, 7, 3);
  graphics.fillStyle(0x202924, fade).fillRect(bodyLeft - 4, enemy.state.y + 2, bodyWidth + 10, 3);
  drawEnemyContactSpark(graphics, x + hitSourceSide * 10, enemy.state.y - 8, hitSourceSide, age, true);
}

export class ExpeditionScene extends Phaser.Scene {
  constructor() { super('Expedition'); }

  create() {
    this.clock = new FixedStepClock();
    this.gamepadHeld = {};
    this.gamepadMenuHeld = {};
    this.gamepadSuppressedUntilRelease = new Map();
    this.worldTime = 0;
    this.metrics = { droppedMilliseconds: 0, simulationTicks: 0, jumps: 0 };
    this.pendingEdges = new Set();
    this.lastAction = null;
    this.projectiles = [];
    const run = window.__nekaApp.session.snapshot()?.expedition;
    this.roomNumber = run?.roomNumber ?? 1;
    this.flowPhase = run?.phase ?? 'combat';
    this.characterConfig = run?.characterConfig ?? { talents: [] };
    this.trinket = getEquippedTrinket(window.__nekaApp.session.snapshot()?.profile ?? {}, this.characterConfig);
    this.echoBuckleParryTick = null;
    this.echoBuckleRewardedAttackIds = new Set();
    const loadout = resolveWandererSkillLoadout(this.characterConfig);
    this.skillLoadout = loadout.ok ? loadout.loadout : null;
    const passiveEffects = getWandererPassiveEffects(this.characterConfig);
    this.passiveSkillEffects = passiveEffects.ok ? passiveEffects : { parryFocusBonus: 0, additiveMoveSpeed: 0 };
    this.moveSpeedMultiplier = 1 + getTalentMoveSpeedBonus(this.characterConfig) + this.passiveSkillEffects.additiveMoveSpeed;
    this.focus = run?.resources?.focus ?? 0;
    this.focusRewardAttackIds = new Set();
    this.characterSkillReadyAt = Math.max(0, run?.resources?.cooldowns?.characterSkill ?? 0);
    this.lastSkillCast = null;
    this.lastSkillFailureReason = null;
    this.characterSkillFeedback = null;
    this.activeSkillEffect = null;
    this.enemySlowUntilTick = 0;
    this.enemyTimeAccumulator = 0;
    this.bossSlowUntilTick = 0;
    this.windStep = null;
    this.windWavePushes = new Map();
    this.evasionFocusAttackIds = new Set();
    this.parryOpeningTick = null;
    this.baseAttackActionId = null;
    this.baseAttackDamageBonus = 0;
    this.roomRoster = ROOM_ROSTERS[this.roomNumber - 1] ?? [];
    this.r3MixedPressure = this.roomNumber !== 3;
    const weaponId = run?.weapon?.weaponId ?? 'blade';
    this.weaponId = weaponId;
    this.weapon = WEAPONS[weaponId] ?? WEAPONS.blade;
    this.actions = new PlayerActions(this.weapon);
    this.actions.dodgeReadyAt = run?.resources?.cooldowns?.dodge ?? 0;
    this.movement = new PlayerMovement();
    this.playerCombat = createPlayerCombatState({ guard: run?.resources?.guard ?? 2, maxGuard: 3 });
    this.playerWalkPhase = 0;
    this.sessionHitRecorded = Boolean(run?.encounterWasHit);
    this.combatEvents = [];
    this.contactEffects = [];
    this.reviveCount = 0;
    this.deathCommitted = false;
    this.reviveAllowed = false;
    this.retryReadyTick = 0;
    this.defeatedEnemyIds = new Set();
    this.storageBlocked = false;
    this.attackSlots = { melee: null, ranged: null };
    this.encounterStarted = false;
    this.enemies = this.flowPhase === 'combat' ? this.createEncounterEnemies() : [];
    this.enemyProjectiles = [];
    this.guardian = this.flowPhase === 'boss' ? createGuardianEncounter('guardian') : null;
    this.guardianMoveVelocity = 0;
    this.guardianWalkPhase = 0;
    this.guardianBody = null;
    this.guardianProjectiles = [];
    this.dropSprites = new Map();
    this.combatFeedbackUntil = 0;
    this.pointerAim = null;
    this.add.image(0, 0, 'sky').setOrigin(0).setDisplaySize(WIDTH, HEIGHT);
    this.add.image(0, 0, 'far').setOrigin(0).setDisplaySize(WIDTH, HEIGHT).setAlpha(0.86);
    this.add.image(0, 0, 'mid').setOrigin(0).setDisplaySize(WIDTH, HEIGHT).setAlpha(0.96);

    const map = this.make.tilemap({ key: 'court-room' });
    const tileset = map.addTilesetImage('forest-court', 'terrain', 32, 32, 0, 0);
    this.solid = map.createLayer('Solid', tileset, 0, 0).setDepth(5);
    this.oneWay = map.createLayer('OneWay', tileset, 0, 0).setDepth(5);
    this.configureRoomGeometry(map);
    this.solid.setCollisionByExclusion([-1]);
    this.oneWay.forEachTile(tile => { if (tile.index >= 0) tile.setCollision(false, false, true, false); });
    for (const object of map.getObjectLayer('Props').objects) {
      const behind = /court-arch|root-tree|column|banner/.test(object.name);
      this.add.image(object.x, object.y, 'props', object.name).setOrigin(0.5, 1).setDepth(behind ? 4 : 8);
    }

    this.player = this.physics.add.image(this.flowPhase === 'checkpoint' || this.roomNumber === 4 ? 900 : 84, 420, 'hero')
      .setDepth(12).setCollideWorldBounds(true).setVisible(false);
    this.playerArt = this.add.graphics().setDepth(12);
    this.player.body.setSize(22, 50).setOffset(25, 12).setMaxVelocity(448, 700);
    this.physics.add.collider(this.player, this.solid);
    this.physics.add.collider(this.player, this.oneWay);
    if (this.guardian) {
      this.guardianBody = this.physics.add.image(this.guardian.x, this.guardian.y, 'hero').setVisible(false).setCollideWorldBounds(true);
      this.guardianBody.body.setSize(32, 50).setOffset(20, 12);
      this.physics.add.collider(this.guardianBody, this.solid);
      this.physics.add.collider(this.guardianBody, this.oneWay);
    }
    this.physics.world.fixedStep = false;
    this.physics.world.timeScale = 1;
    this.physics.world.gravity.y = GRAVITY;
    this.syncWorldBounds(this.flowPhase);
    this.physics.world.update(0, 0);
    this.physics.world.postUpdate();

    this.lastAction = this.actions.snapshot();
    this.enemyArt = this.add.graphics().setDepth(13);
    this.enemyWarning = this.add.graphics().setDepth(14);
    this.guardianLabel = this.add.text(WIDTH / 2, 66, '', {
      color: '#53e5e9', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '14px',
      backgroundColor: '#1c1d24', padding: { x: 7, y: 4 },
    }).setOrigin(0.5, 0).setScrollFactor(0).setDepth(20).setVisible(this.roomNumber === 4);
    this.enemyLabels = new Map(this.enemies.map(enemy => [enemy.state.enemyId, this.add.text(0, 0, '', {
      color: '#f0d7bb', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '11px',
      backgroundColor: '#1c1d24', padding: { x: 5, y: 3 },
    }).setOrigin(0.5, 1).setDepth(15)]));
    this.playerFeedback = this.add.text(0, 0, '', {
      color: '#f0d7bb', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '13px',
      stroke: '#111116', strokeThickness: 3,
    }).setOrigin(0.5, 0).setScrollFactor(0).setDepth(20).setVisible(false);
    this.downedOverlay = this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0x111116, 0.76)
      .setOrigin(0.5).setScrollFactor(0).setDepth(28).setVisible(false);
    this.downedText = this.add.text(WIDTH / 2, HEIGHT / 2, '倒下\n按 R 快速复起', {
      color: '#f3e5d2', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '24px',
      align: 'center', lineSpacing: 12, stroke: '#111116', strokeThickness: 4,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(29).setVisible(false);
    this.keys = this.input.keyboard.addKeys({
      left: 'A', leftArrow: 'LEFT', right: 'D', rightArrow: 'RIGHT',
      jump: 'SPACE', light: 'J', heavy: 'K', parry: 'Q', dodge: 'SHIFT', pause: 'P',
      aimUp: 'W', aimDown: 'S',
    });
    this.onKeydown = event => {
      if (event.repeat || !this.scene.isActive()) return;
      if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (event.code === 'Space') this.pendingEdges.add(this.playerCombat.dead ? 'retry' : 'jump');
      else if (event.code === 'KeyR' && this.playerCombat.dead) this.pendingEdges.add('retry');
      else if (event.code === 'KeyE') this.pendingEdges.add('interact');
      else if (event.code === 'KeyJ') this.pendingEdges.add('light');
      else if (event.code === 'KeyK') this.pendingEdges.add('heavy');
      else if (event.code === 'KeyQ') this.pendingEdges.add('parry');
      else if (event.code === 'KeyF') this.pendingEdges.add('characterSkill');
      else if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') this.pendingEdges.add('dodge');
      else if (event.key?.toLowerCase() === 'p' || event.key === 'Escape') window.__nekaApp.pause();
    };
    window.addEventListener('keydown', this.onKeydown);
    this.onPointerMove = pointer => { this.pointerAim = { x: pointer.worldX, y: pointer.worldY }; };
    this.onPointerDown = pointer => {
      this.onPointerMove(pointer);
      if (pointer.button === 0 || pointer.button === 2) this.pendingEdges.add(pointer.button === 2 ? 'heavy' : 'light');
    };
    this.onPointerLeave = event => {
      if (event.pointerType !== 'touch') this.pointerAim = null;
    };
    this.onContextMenu = event => event.preventDefault();
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown);
    this.game.canvas.addEventListener('contextmenu', this.onContextMenu);
    this.game.canvas.addEventListener('pointerleave', this.onPointerLeave);
    this.resizeCamera = gameSize => {
      const width = gameSize?.width ?? this.scale.width;
      const height = gameSize?.height ?? this.scale.height;
      const zoom = getCoverZoom(width, height, WIDTH, HEIGHT);
      const visibleHeight = height / zoom;
      const camera = this.cameras.main;
      camera.setBounds(0, 0, WIDTH, HEIGHT);
      camera.setZoom(zoom);
      camera.centerOn(this.player.x, PLAYER_GROUND_Y - visibleHeight / 4);
      this.viewportZoom = zoom;
      this.guardianLabel.setPosition(width / 2, 66).setScale(1 / zoom);
      this.playerFeedback.setPosition(width / 2, 92).setScale(1 / zoom);
      this.downedOverlay.setPosition(width / 2, height / 2).setSize(width, height).setScale(1 / zoom);
      this.downedText.setPosition(width / 2, height / 2).setScale(1 / zoom);
    };
    this.resizeCamera();
    this.cameras.main.startFollow(this.player, true, 0.12, 0);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.resizeCamera, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.resizeCamera, this);
    });
    this.exitArt = this.add.graphics().setDepth(9);
    this.exitLabel = this.add.text(EXIT.x - 8, 376, '', {
      color: '#53e5e9', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '12px',
      backgroundColor: '#1c1d24', padding: { x: 5, y: 3 },
    }).setOrigin(1, 1).setDepth(15);
    this.attackArc = this.add.graphics().setDepth(11).setVisible(false);
    this.contactArt = this.add.graphics().setDepth(19);
    this.aimLine = this.add.graphics().setDepth(16);
    this.onBlur = () => {
      if (!this.focusPaused && !this.playerCombat.dead && window.__nekaApp.currentScene === 'Expedition' && !window.__nekaApp.isPaused()) {
        this.focusPaused = true;
        window.__nekaApp.pause('focus');
      }
    };
    this.onFocus = () => {
      if (this.focusPaused) {
        this.focusPaused = false;
        window.__nekaApp.resume('focus');
      }
    };
    this.onVisibility = () => document.visibilityState === 'visible' ? this.onFocus() : this.onBlur();
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('focus', this.onFocus);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.events.on(Phaser.Scenes.Events.PAUSE, this.resetAfterPause, this);
    this.events.on(Phaser.Scenes.Events.RESUME, this.resetAfterPause, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
    this.restoreRoomDrops();
    this.drawEnemy();
    this.drawExit();
    window.__nekaApp.render();
  }

  configureRoomGeometry(map) {
    const layout = getFirstSliceRoomLayout(this.roomNumber);
    if (!layout) return;

    const tilePattern = (layer, row) => Array.from({ length: map.width }, (_, x) => layer.getTileAt(x, row)?.index)
      .filter(index => Number.isInteger(index) && index >= 0);
    const clearLayer = layer => {
      for (let y = 0; y < map.height; y += 1) {
        for (let x = 0; x < map.width; x += 1) {
          if (layer.getTileAt(x, y)) layer.removeTileAt(x, y);
        }
      }
    };
    const paintRects = (layer, rects, patterns) => {
      for (const rect of rects) {
        for (let y = rect.y; y < rect.y + (rect.height ?? 1); y += 1) {
          const pattern = patterns[y];
          for (let x = rect.x; x < rect.x + rect.width; x += 1) {
            layer.putTileAt(pattern[(x - rect.x) % pattern.length], x, y);
          }
        }
      }
    };
    const solidPatterns = Object.fromEntries([15, 16, 17].map(row => [row, tilePattern(this.solid, row)]));
    const oneWayPattern = tilePattern(this.oneWay, 13);
    clearLayer(this.solid);
    clearLayer(this.oneWay);
    paintRects(this.solid, layout.solid, solidPatterns);
    paintRects(this.oneWay, layout.oneWay, { 13: oneWayPattern });
  }

  update(_time, delta) {
    const pad = this.input.gamepad?.getAll?.()[0];
    const phase = window.__nekaApp.session.snapshot()?.expedition?.phase;
    const menuActive = ['reward', 'checkpoint', 'boss-loot'].includes(phase);
    const keyboardMoveX = Number(this.keys.right.isDown || this.keys.rightArrow.isDown)
      - Number(this.keys.left.isDown || this.keys.leftArrow.isDown);
    const input = sampleInputIntent({
      pad,
      previousGamepadHeld: this.gamepadHeld,
      keyboardMoveX,
      touchInput: window.__nekaApp.touchInput,
      menuActive,
    });
    for (const [name, graceFrames] of this.gamepadSuppressedUntilRelease) {
      if (graceFrames > 0) this.gamepadSuppressedUntilRelease.set(name, graceFrames - 1);
      else if (!input.held[name]) {
        this.gamepadSuppressedUntilRelease.delete(name);
        continue;
      }
      input.pressed[name] = false;
    }
    this.gamepadHeld = input.held;
    const menu = sampleGamepadMenu(pad, this.gamepadMenuHeld);
    this.gamepadMenuHeld = menu.held;
    if (menuActive) {
      window.__nekaApp.handleGamepadMenu(menu.pressed, 'field-panel');
    }
    for (const [name, pressed] of Object.entries(input.pressed)) {
      if (!pressed) continue;
      if (name === 'pause') {
        window.__nekaApp.pause();
        return;
      }
      this.pendingEdges.add(name === 'jump' && this.playerCombat.dead ? 'retry' : name);
    }
    const moveX = input.moveX;
    this.gamepadAim = !menuActive && Math.hypot(input.aimX, input.aimY) > 0
      ? { x: input.aimX, y: input.aimY } : null;
    const result = this.clock.advance(delta, () => this.tick(moveX));
    this.metrics.droppedMilliseconds += result.droppedMilliseconds;
    this.syncAttackArc();
    this.syncAimLine();
    this.drawCombatContacts();
    this.drawExit();
    window.__nekaApp.render();
  }

  tick(moveX) {
    this.metrics.simulationTicks += 1;
    if (this.characterSkillFeedback && this.metrics.simulationTicks >= this.characterSkillFeedback.untilTick) this.characterSkillFeedback = null;
    if (this.playerTintUntil && this.metrics.simulationTicks >= this.playerTintUntil) {
      this.player.clearTint();
      this.playerTintUntil = 0;
    }
    const body = this.player.body;
    if (this.storageBlocked) {
      this.pendingEdges.clear();
      body.setVelocity(0, 0);
      this.guardianBody?.body.setVelocity(0, 0);
      return;
    }
    if (this.playerCombat.dead) {
      if (this.pendingEdges.delete('retry') && this.metrics.simulationTicks >= this.retryReadyTick) {
        this.retryEncounter();
        if (window.__nekaApp.currentScene !== 'Expedition') return;
      }
      this.pendingEdges.clear();
      body.setVelocity(0, 0);
      this.guardianBody?.body.setVelocity(0, 0);
      this.stepPhysics();
      this.syncPlayerAnimation();
      return;
    }
    const grounded = body.blocked.down || body.touching.down;
    const phase = window.__nekaApp.session.snapshot()?.expedition?.phase ?? this.flowPhase;
    const combatActive = ['combat', 'boss'].includes(phase);
    this.syncWorldBounds(phase);
    const skillMoving = Boolean(this.windStep);
    const actionInput = {
      moveX, grounded, jumpAvailable: this.movement.observeGround(grounded),
      aimAngle: this.weapon.kind === 'ranged' ? this.currentAimAngle(moveX) : undefined,
      light: !skillMoving && combatActive && this.pendingEdges.delete('light'),
      heavy: !skillMoving && combatActive && this.pendingEdges.delete('heavy'),
      parry: !skillMoving && this.pendingEdges.delete('parry'),
      dodge: !skillMoving && this.pendingEdges.delete('dodge'),
      jump: this.pendingEdges.delete('jump'),
    };
    this.pendingEdges.delete('light');
    this.pendingEdges.delete('heavy');
    if (skillMoving) {
      this.pendingEdges.delete('parry');
      this.pendingEdges.delete('dodge');
    }
    const action = this.actions.step(actionInput);
    const baseAttack = ['light1', 'light2', 'heavy', 'air'].includes(action.kind);
    if (baseAttack && action.id !== this.baseAttackActionId) {
      const parryOpeningActive = isParryOpeningActive(this.characterConfig, this.parryOpeningTick, this.metrics.simulationTicks);
      this.baseAttackDamageBonus = getTalentAttackDamageBonus(this.characterConfig, action.kind, {
        isBaseAttack: true, parryOpeningActive,
      });
      if (this.parryOpeningTick !== null) this.parryOpeningTick = null;
      this.baseAttackActionId = action.id;
    } else if (!baseAttack) {
      this.baseAttackActionId = null;
      this.baseAttackDamageBonus = 0;
    }
    this.lastAction = { ...action, talentDamageBonus: baseAttack ? this.baseAttackDamageBonus : 0 };
    if (this.pendingEdges.delete('characterSkill')) this.castCharacterSkill(action.kind, moveX);
    this.player.setFlipX((this.windStep?.direction ?? this.actions.facing) < 0);
    const windStepDistance = this.windStep ? this.getWindStepMovementDistance() : null;
    body.setMaxVelocity(this.windStep ? 7 * this.moveSpeedMultiplier * WANDERER_ACTIVES['wind-step'].speedMultiplier * UNIT : 448, 700);
    if (windStepDistance) body.setVelocityX(this.windStep.direction * windStepDistance.distance * 60);
    else body.setVelocityX(this.movement.velocity(body.velocity.x / UNIT, moveX, action, this.moveSpeedMultiplier) * UNIT);
    body.setDragX(0);
    if (action.jump) {
      body.setVelocityY(-JUMP_SPEED);
      this.movement.consumeJump();
      this.metrics.jumps += 1;
    }
    if (action.fireProjectile) this.spawnProjectile(action.aimAngle);
    const playerXBeforePhysics = this.player.x;
    const guardianXBeforePhysics = this.guardian?.x ?? null;
    if (this.guardianBody && this.guardian?.alive) {
      const enemyTimeScale = this.metrics.simulationTicks < this.enemySlowUntilTick ? 0.4 : 1;
      const bossMoveScale = this.metrics.simulationTicks < this.bossSlowUntilTick
        ? WANDERER_ACTIVES['wind-wave'].bossMoveSpeedScale : 1;
      this.guardianBody.body.setVelocityX(this.guardianMoveVelocity * enemyTimeScale * bossMoveScale);
    }
    this.stepPhysics();
    if (['reward', 'exit', 'boss-loot'].includes(phase) && body.blocked.down && body.bottom >= HEIGHT - 0.01) {
      this.returnPlayerToExit();
      this.syncPlayerAnimation();
      return;
    }
    if (combatActive && body.top > HEIGHT) {
      this.playerCombat = { ...this.playerCombat, guard: 0, dead: true };
      this.windStep = null;
      this.actions.hurt();
      this.lastAction = this.actions.snapshot();
      this.commitPlayerDeath({ cause: 'fall' });
      if (window.__nekaApp.currentScene !== 'Expedition') return;
      this.syncPlayerAnimation();
      return;
    }
    this.playerWalkPhase += Math.abs(this.player.x - playerXBeforePhysics) * 0.13;
    this.syncPlayerAnimation();
    if (this.windStep && windStepDistance) {
      const moved = Math.abs(this.player.x - playerXBeforePhysics);
      this.windStep.remainingDistance = Math.max(0, this.windStep.remainingDistance - moved);
      this.windStep.distanceTravelled += moved;
      if (this.lastSkillCast?.skillId === 'wind-step') this.lastSkillCast.distance = this.windStep.distanceTravelled / UNIT;
      this.windStep.elapsedTicks += 1;
      if (windStepDistance.blocked || moved + 0.01 < windStepDistance.distance
        || this.windStep.remainingDistance <= 0.01 || this.windStep.elapsedTicks >= 60) {
        this.windStep = null;
        body.setVelocityX(0);
      }
    }
    if (this.guardianBody && this.guardian?.alive) {
      this.guardian = { ...this.guardian, x: this.guardianBody.x, y: this.guardianBody.y };
      this.guardianWalkPhase += Math.abs(this.guardian.x - guardianXBeforePhysics) * 0.2;
    }
    this.updateDropPickups();
    if (this.storageBlocked) return;
    this.updateWindWavePushes();
    const enemyTimeAdvances = combatActive && this.advanceEnemyTime();
    if (combatActive) {
      if (enemyTimeAdvances) this.updateEnemyApproach();
      this.resolveMeleeHit();
      if (this.storageBlocked) return;
      if (['combat', 'boss'].includes(window.__nekaApp.session.snapshot()?.expedition?.phase)) {
        this.updateProjectiles();
        if (this.storageBlocked) return;
        if (window.__nekaApp.session.snapshot()?.expedition?.phase === 'combat') {
          if (enemyTimeAdvances) {
            const meleeAttacks = this.stepEnemies();
            const projectileAttacks = this.updateEnemyProjectiles();
            this.resolveIncomingAttacks([...meleeAttacks, ...projectileAttacks]);
            if (window.__nekaApp.currentScene !== 'Expedition') return;
          }
        } else if (window.__nekaApp.session.snapshot()?.expedition?.phase === 'boss') {
          if (enemyTimeAdvances) {
            this.resolveIncomingAttacks(this.stepGuardian());
            if (window.__nekaApp.currentScene !== 'Expedition') return;
          } else this.updateGuardianProjectiles('reflected');
        } else this.clearCombatProjectiles();
      } else this.clearCombatProjectiles();
      if (window.__nekaApp.currentScene !== 'Expedition') return;
    }
    if (!['combat', 'boss'].includes(window.__nekaApp.session.snapshot()?.expedition?.phase)) this.clearCombatProjectiles();
    this.drawEnemy();
    if (this.combatFeedbackUntil <= this.metrics.simulationTicks) this.playerFeedback.setVisible(false);
    if (this.metrics.simulationTicks % 6 === 0) window.__nekaApp.updateCharacterSkillHud?.();
    if (this.pendingEdges.delete('interact')) {
      const result = window.__nekaApp.interact();
      if (result?.ok) return;
    }
  }

  syncWorldBounds(phase) {
    if (!this.physics?.world) return;
    const combatActive = ['combat', 'boss'].includes(phase);
    const safeCheckpoint = phase === 'checkpoint';
    const boundsHeight = safeCheckpoint ? SAFE_FLOOR_Y : HEIGHT;
    const mode = boundsHeight + ':' + Number(!combatActive);
    if (this.worldBoundsMode === mode) return;
    this.worldBoundsMode = mode;
    this.physics.world.setBounds(0, 0, WIDTH, boundsHeight);
    this.physics.world.setBoundsCollision(true, true, true, !combatActive);
  }

  returnPlayerToExit() {
    this.player.setPosition(EXIT.x, EXIT.y);
    this.player.body.reset(EXIT.x, EXIT.y);
    this.player.body.setVelocity(0, 0);
    this.pendingEdges.clear();
    this.input?.keyboard?.resetKeys();
    this.actions.clearInput();
    this.actions.action = null;
    this.actions.jumpRequested = false;
    this.movement.consumeJump();
    this.windStep = null;
    this.baseAttackActionId = null;
    this.baseAttackDamageBonus = 0;
    this.lastAction = this.actions.snapshot();
  }

  stepPhysics() {
    this.worldTime += SIMULATION_STEP_MS;
    this.physics.world.update(this.worldTime, SIMULATION_STEP_MS);
    this.physics.world.postUpdate();
  }

  syncPlayerAnimation() {
    if (!this.playerArt || !this.player?.body) return;
    const action = this.lastAction ?? this.actions.snapshot();
    const move = this.weapon.moves[action.kind] ?? null;
    const velocityX = this.player.body.velocity.x / UNIT;
    const pose = getPlayerAnimationPose({
      tick: this.metrics.simulationTicks,
      facing: this.windStep?.direction ?? action.direction ?? this.actions.facing,
      moving: Math.abs(velocityX) > 0.08,
      moveSpeed: Math.abs(velocityX),
      walkPhase: this.playerWalkPhase,
      grounded: this.player.body.blocked.down || this.player.body.touching.down,
      velocityY: this.player.body.velocity.y / UNIT,
      action,
      move,
      weaponId: this.weaponId,
      hurtDirection: this.playerHitDirection,
      downed: this.playerCombat.dead,
      hit: this.metrics.simulationTicks < (this.playerTintUntil ?? 0),
    });
    this.playerAnimationPose = pose;
    const bladeSegment = this.weaponId === 'blade' && ['light1', 'light2', 'heavy', 'air'].includes(action.kind)
      ? getPlayerBladeSegment(this.player.body.center.x, this.player.body.bottom, pose) : null;
    this.previousPlayerBladeSegment = this.playerBladeSegment
      ? { actionId: this.playerBladeActionId, segment: this.playerBladeSegment } : null;
    this.playerBladeSegment = bladeSegment;
    this.playerBladeActionId = action.id;
    drawPlayerCharacter(this.playerArt, this.player.body.center.x, this.player.body.bottom, pose, this.weaponId);
  }

  createEncounterEnemies() {
    return this.roomRoster.map(({ enemyId, typeId, x, minX, maxX, y, dropSlotId }) => {
      const definition = getEnemyDefinition(typeId);
      return {
        typeId, definition, minX, maxX, dropSlotId,
        state: createEnemyEncounter(enemyId, typeId, { x, y }),
        combat: createEnemyCombatState({ health: definition.health, shielded: definition.shielded === true }),
        hitUntil: 0, lastAttackStartedId: null,
      };
    });
  }

  restoreRoomDrops() {
    const run = window.__nekaApp.session.snapshot()?.expedition;
    if (!run) return;
    for (const slotId of run.spawnedDropSlots) {
      const source = DROP_SLOTS[slotId];
      if (source?.roomNumber === this.roomNumber && !run.claimedDropSlots.includes(slotId)) this.createDropSprite(slotId);
    }
  }

  createDropSprite(slotId) {
    const run = window.__nekaApp.session.snapshot()?.expedition;
    if (this.dropSprites.has(slotId) || run?.claimedDropSlots.includes(slotId)) return;
    const anchor = this.roomRoster.find(enemy => enemy.dropSlotId === slotId);
    const position = anchor ?? (slotId === 'boss/guardian/core' ? { x: 790, y: 454 } : null);
    if (!position) return;
    const crystal = DROP_SLOTS[slotId].materials.forestCrystal > 0;
    const core = DROP_SLOTS[slotId].materials.brokenTabletCore > 0;
    const color = core ? 0xf4d981 : crystal ? 0x78cfc1 : 0xc1a16b;
    const graphics = this.add.graphics().setDepth(11);
    graphics.fillStyle(color, 1).fillRect(position.x - 5, position.y - 16, 10, 10);
    graphics.lineStyle(1, 0x111116, 1).strokeRect(position.x - 5, position.y - 16, 10, 10);
    const label = this.add.text(position.x, position.y - 18, core ? '断碑核心' : crystal ? '林晶' : '铁屑', {
      color: crystal ? '#53e5e9' : '#ffb12b', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '9px',
      backgroundColor: '#1c1d24', padding: { x: 3, y: 2 },
    }).setOrigin(0.5, 1).setDepth(12);
    this.dropSprites.set(slotId, { x: position.x, y: position.y - 11, graphics, label });
  }

  removeDropSprite(slotId) {
    const drop = this.dropSprites.get(slotId);
    if (!drop) return;
    drop.graphics.destroy();
    drop.label.destroy();
    this.dropSprites.delete(slotId);
  }

  updateDropPickups() {
    const center = this.player.body.center;
    for (const [slotId, drop] of this.dropSprites) {
      if (Math.hypot(center.x - drop.x, center.y - drop.y) > 1.25 * UNIT) continue;
      const result = window.__nekaApp.pickupDrop(slotId);
      if (!result.ok) {
        this.storageBlocked = true;
        return;
      }
      this.removeDropSprite(slotId);
      const materials = DROP_SLOTS[slotId].materials;
      this.recordCombatEvent('drop_picked', { slotId, materials });
      this.showCombatFeedback(materials.brokenTabletCore ? '拾取 · 3铁屑 + 断碑核心' : materials.forestCrystal ? '拾取 · 铁屑 + 林晶' : '拾取 · 铁屑', '#53e5e9');
    }
  }

  resourceSnapshot() {
    const run = window.__nekaApp.session.snapshot()?.expedition;
    const cooldowns = { ...(run?.resources?.cooldowns ?? {}),
      dodge: this.actions ? Math.max(0, this.actions.dodgeReadyAt - this.actions.tick) : (run?.resources?.cooldowns?.dodge ?? 0),
      characterSkill: this.characterSkillReadyAt === undefined ? (run?.resources?.cooldowns?.characterSkill ?? 0)
        : Math.max(0, this.characterSkillReadyAt - (this.metrics?.simulationTicks ?? 0)) };
    return { guard: this.playerCombat?.guard ?? run?.resources?.guard ?? 2, focus: this.focus ?? run?.resources?.focus ?? 0, cooldowns };
  }

  characterSkillSnapshot() {
    const now = this.metrics?.simulationTicks ?? 0;
    let activeEffect = null;
    if (this.activeSkillEffect && now < this.activeSkillEffect.untilTick) {
      activeEffect = { skillId: this.activeSkillEffect.skillId, remainingTicks: this.activeSkillEffect.untilTick - now };
      if (this.activeSkillEffect.enemyTimeScale !== undefined) activeEffect.enemyTimeScale = this.activeSkillEffect.enemyTimeScale;
    } else if (this.windStep) {
      const speed = 7 * this.moveSpeedMultiplier * WANDERER_ACTIVES['wind-step'].speedMultiplier * UNIT;
      activeEffect = { skillId: 'wind-step', remainingTicks: Math.max(1, Math.ceil(this.windStep.remainingDistance * 60 / speed)),
        remainingDistance: this.windStep.remainingDistance / UNIT, startTick: this.windStep.startTick };
    }
    const passiveId = this.skillLoadout?.passiveId ?? null;
    const activeId = this.skillLoadout?.activeId ?? null;
    return {
      passiveId, activeId,
      passiveName: WANDERER_PASSIVES[passiveId]?.name ?? '',
      activeName: WANDERER_ACTIVES[activeId]?.name ?? '',
      cooldownTicks: this.resourceSnapshot().cooldowns.characterSkill,
      activeEffect,
      lastCast: this.lastSkillCast ? { skillId: this.lastSkillCast.skillId, tick: this.lastSkillCast.tick,
        ...(this.lastSkillCast.skillId === 'wind-step' ? { distance: this.lastSkillCast.distance } : {}) } : null,
      lastFailureReason: this.lastSkillFailureReason,
    };
  }

  castCharacterSkill(actionKind, moveX) {
    const phase = window.__nekaApp.session.snapshot()?.expedition?.phase;
    const cast = attemptWandererSkillCast(this.characterConfig, this.resourceSnapshot(), { phase, actionKind });
    if (!cast.ok) {
      this.lastSkillFailureReason = cast.reason;
      const messages = { insufficient_focus: '专注不足 · 需要' + WANDERER_ACTIVES[this.skillLoadout?.activeId]?.focusCost + '专注',
        skill_on_cooldown: '冷却中 · 剩余' + Math.ceil(this.resourceSnapshot().cooldowns.characterSkill / 60) + '秒',
        action_busy: '动作中 · 空闲后施放', not_in_combat: '当前无法施放' };
      this.characterSkillFeedback = { message: messages[cast.reason] ?? '技能暂不可用', untilTick: this.metrics.simulationTicks + 90 };
      window.__nekaApp.updateCharacterSkillHud?.();
      return false;
    }
    const saved = window.__nekaApp.commitCharacterSkillCast?.(cast.resources);
    if (!saved?.ok) {
      this.lastSkillFailureReason = saved?.reason ?? 'save_failed';
      this.characterSkillFeedback = { message: '保存失败 · 技能未施放', untilTick: this.metrics.simulationTicks + 90 };
      this.showCombatFeedback('技能未保存 · 未消耗专注', '#ff5b58');
      window.__nekaApp.updateCharacterSkillHud?.();
      return false;
    }
    this.focus = cast.resources.focus;
    this.characterSkillReadyAt = this.metrics.simulationTicks + cast.skill.cooldownTicks;
    this.lastSkillCast = { skillId: cast.skillId, tick: this.metrics.simulationTicks, distance: 0 };
    this.lastSkillFailureReason = null;
    this.characterSkillFeedback = null;
    this.applyCharacterSkill(cast.skillId, cast.skill, moveX);
    this.recordCombatEvent('character_skill_cast', { skillId: cast.skillId, focus: this.focus, cooldownTicks: cast.skill.cooldownTicks });
    window.__nekaApp.updateCharacterSkillHud?.();
    return true;
  }

  applyCharacterSkill(skillId, skill, moveX) {
    const tick = this.metrics.simulationTicks;
    if (skillId === 'concentration') {
      this.enemySlowUntilTick = tick + skill.durationTicks;
      this.enemyTimeAccumulator = 0;
      this.activeSkillEffect = { skillId, untilTick: this.enemySlowUntilTick, enemyTimeScale: skill.enemyTimeScale };
      this.showCombatFeedback('凝神 · 敌势放缓', '#53e5e9');
      return;
    }
    if (skillId === 'wind-step') {
      this.windStep = {
        direction: Math.sign(moveX) || this.actions.facing,
        remainingDistance: skill.maxDistance * UNIT, distanceTravelled: 0,
        elapsedTicks: 0, startTick: tick,
      };
      this.activeSkillEffect = null;
      this.showCombatFeedback('疾风步', '#53e5e9');
      return;
    }
    if (skillId !== 'wind-wave') return;

    const center = this.player.body.center;
    const radius = skill.radius * UNIT;
    let affected = false;
    for (const enemy of this.enemies) {
      if (!this.isEnemyEnabled(enemy) || !enemy.combat.alive
        || Math.hypot(enemy.state.x - center.x, enemy.state.y - center.y) > radius) continue;
      affected = true;
      if (enemy.definition.lane === 'melee' && enemy.state.phase === 'telegraph') {
        const interrupted = interruptEnemyEncounter(enemy.state);
        enemy.state = interrupted.state;
        if (interrupted.releasedSlot) this.releaseEnemySlot(enemy.state.enemyId);
      }
      const away = Math.sign(enemy.state.x - center.x) || -this.actions.facing;
      this.windWavePushes.set(enemy.state.enemyId, {
        direction: away, remainingDistance: skill.pushDistance * UNIT,
        remainingTicks: skill.pushDurationTicks,
      });
    }
    let bossAffected = false;
    if (this.guardian?.alive && Math.hypot(this.guardian.x - center.x, this.guardian.y - center.y) <= radius) {
      this.bossSlowUntilTick = tick + skill.bossDurationTicks;
      bossAffected = true;
      affected = true;
    }
    this.activeSkillEffect = affected ? {
      skillId, untilTick: Math.max(tick + skill.pushDurationTicks, bossAffected ? this.bossSlowUntilTick : 0),
    } : null;
    this.recordCombatEvent('wind_wave', { pushedEnemies: [...this.windWavePushes.keys()], bossSlowed: bossAffected });
    this.showCombatFeedback(affected ? '风浪 · 推开威胁' : '风浪 · 无目标', '#53e5e9');
  }

  advanceEnemyTime() {
    const slow = this.metrics.simulationTicks < this.enemySlowUntilTick;
    this.enemyTimeAccumulator += slow ? 0.4 : 1;
    if (this.enemyTimeAccumulator < 1 - 0.000001) return false;
    this.enemyTimeAccumulator -= 1;
    return true;
  }

  updateWindWavePushes() {
    for (const [enemyId, push] of this.windWavePushes) {
      const enemy = this.enemies.find(item => item.state.enemyId === enemyId);
      if (!enemy?.combat.alive || push.remainingTicks <= 0 || push.remainingDistance <= 0.01) {
        this.windWavePushes.delete(enemyId);
        continue;
      }
      const step = push.remainingDistance / push.remainingTicks;
      let x = Math.max(enemy.minX, Math.min(enemy.maxX, enemy.state.x + push.direction * step));
      const leadingX = x + push.direction * 10;
      if ([enemy.state.y - 24, enemy.state.y, enemy.state.y + 7]
        .some(y => this.solid.getTileAtWorldXY(leadingX, y)?.collides)) x = enemy.state.x;
      if (Math.abs(this.player.body.center.y - enemy.state.y) < 33) {
        const playerLeft = this.player.body.left;
        const playerRight = this.player.body.right;
        if (x + 10 > playerLeft && x - 10 < playerRight) x = enemy.state.x;
      }
      if (this.enemies.some(other => other !== enemy && other.combat.alive
        && Math.abs(other.state.y - enemy.state.y) < 33 && Math.abs(other.state.x - x) < 20)) x = enemy.state.x;
      const moved = Math.abs(x - enemy.state.x);
      enemy.state = { ...enemy.state, x };
      push.remainingDistance = Math.max(0, push.remainingDistance - moved);
      push.remainingTicks -= 1;
      if (push.remainingTicks <= 0 || push.remainingDistance <= 0.01) this.windWavePushes.delete(enemyId);
    }
  }

  getWindStepMovementDistance() {
    const dash = this.windStep;
    if (!dash) return null;
    const skill = WANDERER_ACTIVES['wind-step'];
    const requested = Math.min(7 * this.moveSpeedMultiplier * skill.speedMultiplier * UNIT / 60, dash.remainingDistance);
    const body = this.player.body;
    let allowed = requested;
    let blocked = false;
    const samples = Math.max(1, Math.ceil(requested / 4));
    for (let index = 1; index <= samples; index += 1) {
      const distance = requested * index / samples;
      const edgeX = dash.direction > 0 ? body.right + distance : body.left - distance;
      const ySamples = [body.top + 1, (body.top + body.bottom) / 2, body.bottom - 1];
      if (ySamples.some(y => this.solid.getTileAtWorldXY(edgeX, y)?.collides)) {
        allowed = Math.max(0, distance - requested / samples);
        blocked = true;
        break;
      }
    }
    const verticalTop = body.top;
    const verticalBottom = body.bottom;
    const stopAt = (x, halfWidth, top, bottom) => {
      const verticalOverlap = verticalBottom > top && verticalTop < bottom;
      if (!verticalOverlap || (x - body.center.x) * dash.direction <= 0) return;
      const gap = dash.direction > 0 ? x - halfWidth - body.right : body.left - (x + halfWidth);
      if (gap < allowed) { allowed = Math.max(0, gap); blocked = true; }
    };
    for (const enemy of this.enemies) {
      if (!this.isEnemyEnabled(enemy) || !enemy.combat.alive) continue;
      stopAt(enemy.state.x, 10, enemy.state.y - 25, enemy.state.y + 8);
    }
    if (this.guardian?.alive && this.guardianBody?.body) {
      stopAt(this.guardian.x, this.guardianBody.body.width / 2,
        this.guardianBody.body.top, this.guardianBody.body.bottom);
    }
    return { distance: Math.max(0, allowed), blocked };
  }

  registerEnemyDefeat(enemy, resources = this.resourceSnapshot()) {
    const enemyId = enemy.state.enemyId;
    const nextDefeated = new Set(this.defeatedEnemyIds).add(enemyId);
    const clearsRoom = nextDefeated.size === this.enemies.length;
    const result = window.__nekaApp.recordEnemyDefeat(enemy.dropSlotId, clearsRoom, resources);
    if (!result.ok) {
      this.storageBlocked = true;
      return false;
    }
    this.defeatedEnemyIds = nextDefeated;
    this.createDropSprite(enemy.dropSlotId);
    if (clearsRoom) this.flowPhase = 'reward';
    return true;
  }

  isNearExit() {
    const center = this.player?.body?.center;
    return Boolean(center && Math.hypot(center.x - EXIT.x, center.y - EXIT.y) <= EXIT.radius);
  }

  drawExit() {
    const app = window.__nekaApp;
    const phase = app.session.snapshot()?.expedition?.phase;
    const open = ['exit', 'boss-loot'].includes(phase) && app.dropStatus().remaining === 0;
    this.exitArt.clear();
    this.exitLabel.setVisible(phase !== 'checkpoint');
    if (phase === 'checkpoint') return;
    this.exitArt.lineStyle(3, open ? 0x53e5e9 : 0x55535b, open ? 1 : 0.55).strokeRect(EXIT.x - 18, 384, 36, 64);
    if (open) this.exitArt.fillStyle(0x53e5e9, 0.16).fillRect(EXIT.x - 16, 386, 32, 60);
    this.exitLabel.setText(open ? (this.isNearExit() ? (phase === 'boss-loot' ? 'E · 安全带回' : 'E · 通过出口') : '出口 →') : '出口 · 待清房／拾取');
  }

  updateEnemyApproach() {
    const targetX = this.player.body.center.x;
    if (!this.encounterStarted && !this.enemies.some(enemy => this.isEnemyEnabled(enemy) && enemy.combat.alive
      && Math.abs(targetX - enemy.state.x) <= 3.5 * UNIT)) return;
    this.encounterStarted = true;
    for (const enemy of this.enemies) {
      if (!this.isEnemyEnabled(enemy) || !enemy.combat.alive || enemy.state.phase !== 'approach'
        || this.windWavePushes.has(enemy.state.enemyId)) continue;
      const distance = targetX - enemy.state.x;
      const direction = Math.sign(distance) || enemy.state.direction;
      if (enemy.definition.lane === 'ranged') {
        enemy.state = { ...enemy.state, direction };
        continue;
      }
      const stopDistance = enemy.definition.attackRange * UNIT * 0.7;
      if (Math.abs(distance) > stopDistance) {
        const step = Math.min((enemy.definition.approachSpeed ?? 4.2) * UNIT / 60, Math.abs(distance) - stopDistance);
        const x = Math.max(enemy.minX, Math.min(enemy.maxX, enemy.state.x + direction * step));
        enemy.walkPhase = (enemy.walkPhase ?? 0) + Math.abs(x - enemy.state.x) * 0.2;
        enemy.state = { ...enemy.state, x, direction };
      } else if (direction !== enemy.state.direction) {
        enemy.state = { ...enemy.state, direction };
      }
    }
  }

  isEnemyEnabled(enemy) {
    return this.roomNumber !== 3 || this.r3MixedPressure || enemy.typeId === 'thornlancer';
  }

  openR3MixedPressure(reason) {
    if (this.roomNumber !== 3 || this.r3MixedPressure) return;
    this.r3MixedPressure = true;
    this.recordCombatEvent('r3_mixed_pressure_started', { reason });
    this.showCombatFeedback('盾卫与弩手加入 · 注意双路出手', '#ffb12b');
  }

  resolveMeleeHit() {
    const action = this.lastAction;
    if (this.weapon.kind !== 'melee' || !action?.active
      || !['light1', 'light2', 'heavy', 'air'].includes(action.kind)) return;
    const originX = this.player.body.center.x + action.direction * 22;
    const originY = this.player.y - 2;
    const range = (this.weapon.moves[action.kind]?.range ?? 1.8) * UNIT;
    const bladeSegment = this.weaponId === 'blade' ? this.playerBladeSegment : null;
    const previousBladeSegment = this.previousPlayerBladeSegment?.actionId === action.id
      ? this.previousPlayerBladeSegment.segment : null;
    if (this.guardian?.alive) {
      const guardianBox = getGuardianHurtbox(this.guardian, UNIT);
      if (guardianMeleeHits(this.guardian, { x: originX, y: originY, direction: action.direction, range }, UNIT)
        && (!bladeSegment || isMeleeBladeTouchingRect(bladeSegment, previousBladeSegment, guardianBox, 2))) {
        this.applyGuardianHit('player-action:' + action.id, getGuardianPlayerDamage(this.weaponId, action.kind) * (1 + action.talentDamageBonus), action.kind, true);
      }
    }
    for (const enemy of this.enemies) {
      if (!enemy.combat.alive) continue;
      const damage = getPlayerAttackDamage(enemy.typeId, this.weaponId, action.kind);
      if (damage === null) continue;
      if (!isMeleeTargetInArc({
        playerX: this.player.body.center.x,
        originX,
        originY,
        direction: action.direction,
        range,
      }, { x: enemy.state.x, y: enemy.state.y })) continue;
      if (bladeSegment && !isMeleeBladeTouchingRect(bladeSegment, previousBladeSegment, {
        left: enemy.state.x - 9,
        right: enemy.state.x + 9,
        top: enemy.state.y - 25,
        bottom: enemy.state.y + 33,
      }, 2)) continue;
      this.applyEnemyHit(enemy, 'player-action:' + action.id, action.kind,
        (this.player.body.center.x - enemy.state.x) * enemy.state.direction >= 0, action.talentDamageBonus, true);
      if (this.storageBlocked) return;
    }
  }

  applyEnemyHit(enemy, id, moveId, fromFront, talentDamageBonus = 0, isBaseAttack = false) {
    const baseDamage = getPlayerAttackDamage(enemy.typeId, this.weaponId, moveId);
    const damage = baseDamage === null ? null : baseDamage * (1 + talentDamageBonus);
    const move = this.weapon.moves[moveId];
    const interruptTelegraph = enemy.definition.interruptOnTelegraphHit && enemy.state.phase === 'telegraph';
    const result = resolveEnemyHit(enemy.combat, { id, damage, shield: move.shield, shieldStaggerTicks: move.shieldStaggerTicks },
      { tick: this.metrics.simulationTicks, fromFront });
    const echoReward = this.getEchoBuckleReward(id, moveId, result.outcome, isBaseAttack);
    const resources = echoReward ? { ...this.resourceSnapshot(), focus: echoReward.focus } : this.resourceSnapshot();
    if (result.outcome === 'killed' && !this.registerEnemyDefeat(enemy, resources)) return 'save_failed';
    enemy.combat = result.state;
    if (result.outcome === 'blocked' || result.outcome === 'shield_broken') {
      this.recordContactEffect(result.outcome === 'blocked' ? 'shield_block' : 'shield_break',
        enemy.state.x + enemy.state.direction * 18, enemy.state.y - 10, enemy.state.direction);
      this.openR3MixedPressure('disturbed');
      this.recordCombatEvent('enemy_shield', { enemyId: enemy.state.enemyId, attackId: id, outcome: result.outcome,
        health: enemy.combat.health, brokenUntil: enemy.combat.shieldBrokenUntil });
      this.showCombatFeedback(result.outcome === 'blocked' ? '正面格挡 · 重击或绕背' : '破盾 · 反击窗口',
        result.outcome === 'blocked' ? '#fff3dd' : '#53e5e9');
      if (result.outcome === 'shield_broken') {
        const interrupted = interruptEnemyEncounter(enemy.state, { staggerTicks: move.shieldStaggerTicks });
        enemy.state = interrupted.state;
        if (interrupted.releasedSlot) this.releaseEnemySlot(enemy.state.enemyId);
      }
    }
    if (result.outcome === 'hit' || result.outcome === 'killed') {
      this.rewardEchoBuckle(echoReward);
      enemy.hitUntil = this.metrics.simulationTicks + 7;
      enemy.hitSourceSide = fromFront ? enemy.state.direction : -enemy.state.direction;
      enemy.hitEffectTick = this.metrics.simulationTicks;
      this.recordCombatEvent('enemy_hit', { enemyId: enemy.state.enemyId, attackId: id, damage, health: enemy.combat.health });
      this.showCombatFeedback(result.outcome === 'killed' ? '威胁清除' : '命中', '#ffb12b');
      if (enemy.typeId !== 'thornlancer') this.openR3MixedPressure('disturbed');
    }
    if (result.outcome === 'hit' && interruptTelegraph) {
      const interrupted = interruptEnemyEncounter(enemy.state, { staggerTicks: enemy.definition.hitStaggerTicks });
      enemy.state = interrupted.state;
      if (interrupted.releasedSlot) this.releaseEnemySlot(enemy.state.enemyId);
      this.recordCombatEvent('enemy_interrupted', { enemyId: enemy.state.enemyId, attackId: id, reason: 'telegraph_hit' });
      this.openR3MixedPressure('telegraph_hit');
    }
    if (result.outcome === 'killed') {
      enemy.defeatedAt = this.metrics.simulationTicks;
      const defeated = defeatEnemyEncounter(enemy.state);
      enemy.state = defeated.state;
      if (defeated.releasedSlot) this.releaseEnemySlot(enemy.state.enemyId);
      if (enemy.typeId === 'thornlancer') this.openR3MixedPressure('defeated');
    }
    return result.outcome;
  }

  stepEnemies() {
    const targetX = this.player.body.center.x;
    const requests = this.enemies.map(enemy => {
      const dx = targetX - enemy.state.x;
      const dy = this.player.body.center.y - enemy.state.y;
      const inRange = this.isEnemyEnabled(enemy) && this.encounterStarted && Math.abs(dx) <= enemy.definition.attackRange * UNIT
        && Math.abs(dy) <= UNIT;
      return { enemy, inRange, request: getEnemyAttackRequest(enemy.state, { inRange }) };
    });
    const expiring = requests.filter(({ enemy }) => enemy.state.phase === 'recovery'
      && enemy.state.phaseTick + 1 >= enemy.definition.recoveryTicks).map(({ enemy }) => enemy.state.enemyId);
    const allocation = allocateAttackSlots(this.attackSlots, requests.flatMap(item => item.request ? [item.request] : []), expiring);
    this.attackSlots = allocation.slots;
    const attacks = [];
    for (const { enemy, inRange } of requests) {
      const before = enemy.state;
      const result = stepEnemyEncounter(before, {
        inRange, slotGranted: allocation.granted.includes(before.enemyId), targetX,
      });
      enemy.state = result.state;
      if (result.events.telegraphStarted) this.recordCombatEvent('enemy_telegraph', {
        enemyId: before.enemyId, lane: enemy.definition.lane,
        meleeSlot: this.attackSlots.melee, rangedSlot: this.attackSlots.ranged,
      });
      if (result.events.attack && enemy.lastAttackStartedId !== result.events.attack.id) {
        enemy.lastAttackStartedId = result.events.attack.id;
        this.recordCombatEvent('enemy_attack', { enemyId: before.enemyId, lane: enemy.definition.lane, kind: result.events.attack.kind });
      }
      if (result.events.attack && before.typeId === 'thornlancer') this.openR3MixedPressure('thrust');
      if (result.events.releaseSlot) this.releaseEnemySlot(before.enemyId);
      const attack = result.events.attack;
      if (!attack) continue;
      if (attack.kind === 'projectile') {
        this.enemyProjectiles.push({
          ...attack, x: enemy.state.x + attack.direction * 12, y: enemy.state.y - 4,
          ticks: attack.lifetimeTicks, speed: attack.speed * UNIT,
          graphics: this.add.graphics().setDepth(17),
        });
        continue;
      }
      const reachesPlayer = enemyMeleeReachesTarget(enemy.state, this.player.body.center, UNIT);
      if (reachesPlayer) attacks.push(attack);
    }
    return attacks;
  }

  resolveIncomingAttacks(attacks) {
    if (!attacks.length || this.playerCombat.dead) return;
    const action = this.lastAction;
    const parryableAttackIds = attacks.filter(attack => attack.parryable && this.isAttackInParryArc(attack)).map(attack => attack.id);
    const result = resolvePlayerAttacks(this.playerCombat, attacks, {
      tick: this.metrics.simulationTicks, parryActive: Boolean(action?.parryActive),
      parryableAttackIds, dodgeActive: Boolean(action?.invulnerable),
    });
    this.playerCombat = result.state;
    for (const outcome of result.outcomes) {
      const attack = attacks.find(item => item.id === outcome.id);
      if (outcome.kind === 'parried') {
        const attackKey = this.roomNumber + ':' + outcome.id;
        const focusGain = this.focusRewardAttackIds.has(attackKey) ? 0 : 15 + this.passiveSkillEffects.parryFocusBonus;
        this.focusRewardAttackIds.add(attackKey);
        this.focus = Math.min(100, this.focus + focusGain);
        if (this.trinket && focusGain > 0) this.echoBuckleParryTick = this.metrics.simulationTicks;
        this.parryOpeningTick = this.metrics.simulationTicks;
        if (getParryOpeningExpiryTick(this.characterConfig, this.parryOpeningTick) === null) this.parryOpeningTick = null;
        this.actions.confirmParry();
        this.lastAction = this.actions.snapshot();
        if (this.guardian && attack.enemyId === this.guardian.enemyId) this.counterGuardian(attack);
        else this.recordIncomingContact('parry', attack);
        const enemy = this.enemies.find(item => item.state.enemyId === attack.enemyId);
        if (enemy) {
          const interrupted = interruptEnemyEncounter(enemy.state);
          enemy.state = interrupted.state;
          if (interrupted.releasedSlot) this.releaseEnemySlot(attack.enemyId);
          if (enemy.typeId === 'thornlancer') this.openR3MixedPressure('parry');
        }
        this.recordCombatEvent('parry', { attackId: outcome.id, enemyId: attack.enemyId, focusGain, focus: this.focus });
        if (!this.guardian || attack.enemyId !== this.guardian.enemyId) this.showCombatFeedback('招架成功 · 敌人失衡', '#53e5e9');
      } else if (outcome.kind === 'hit' || outcome.kind === 'killed') {
        this.windStep = null;
        this.actions.hurt();
        this.lastAction = this.actions.snapshot();
        // Attack direction points toward the player; the pose leans away from its source.
        this.playerHitDirection = attack?.kind === 'projectile' && Number.isFinite(attack.angle)
          ? Math.sign(Math.cos(attack.angle)) : Math.sign(attack?.direction ?? 0) || -this.lastAction.direction;
        this.recordIncomingContact('player_hit', attack);
        this.player.setTint(0xff7b68).setTintMode(Phaser.TintModes.FILL);
        this.playerTintUntil = this.metrics.simulationTicks + 8;
        this.syncPlayerAnimation();
        this.recordCombatEvent('player_hit', { attackId: outcome.id, enemyId: attack.enemyId, damage: attack?.damage ?? 1, guard: this.playerCombat.guard });
        this.showCombatFeedback(attack?.moveId === 'fallingThunder' ? '落雷命中 · 护势 -' + (attack?.damage ?? 1)
          : '护势 -' + (attack?.damage ?? 1), '#ff5b58');
        if (!this.sessionHitRecorded) {
          const saved = window.__nekaApp.session.commit(recordEncounterHit);
          this.sessionHitRecorded = saved.ok;
          if (!saved.ok) { window.__nekaApp.setStorageBlocked(); return; }
        }
        if (this.playerCombat.dead) {
          this.commitPlayerDeath({ attackId: outcome.id });
          if (this.storageBlocked || window.__nekaApp.currentScene !== 'Expedition') return;
        }
      } else if (outcome.kind === 'dodged') {
        const attackKey = this.roomNumber + ':' + outcome.id;
        const talentFocusGain = getTalentEvasionFocusGain(this.characterConfig, { ...outcome, id: attackKey }, [...this.evasionFocusAttackIds]);
        const focusGain = (this.focusRewardAttackIds.has(attackKey) ? 0 : 15) + talentFocusGain;
        this.focusRewardAttackIds.add(attackKey);
        if (talentFocusGain > 0) {
          this.evasionFocusAttackIds.add(attackKey);
        }
        this.focus = Math.min(100, this.focus + focusGain);
        this.recordCombatEvent('dodge', { attackId: outcome.id, enemyId: attack.enemyId, focusGain, focus: this.focus });
        this.showCombatFeedback('避开攻击', '#53e5e9');
      }
      if (outcome.kind !== 'parried') this.recordCombatEvent('player_attack_resolved', { attackId: outcome.id, enemyId: attack.enemyId, outcome: outcome.kind });
    }
  }

  commitPlayerDeath(details) {
    if (this.deathCommitted || this.storageBlocked) return;
    this.retryReadyTick = this.metrics.simulationTicks + 9;
    this.player.body.setVelocity(0, 0);
    this.downedOverlay.setVisible(true);
    this.downedText.setVisible(true);
    this.recordCombatEvent('player_downed', details);
    const death = window.__nekaApp.commitCampSettlement(die);
    if (!death.ok) { window.__nekaApp.setStorageBlocked(); return; }
    this.deathCommitted = true;
    this.reviveAllowed = death.retry === true;
    if (!this.reviveAllowed) {
      window.__nekaApp.navigate('Camp');
      return;
    }
    this.downedText.setText('倒下\n按 R 快速复起');
  }

  isAttackInParryArc(attack) {
    if (this.guardian && attack.enemyId === this.guardian.enemyId) {
      const point = attack.kind === 'projectile' ? attack : this.guardian;
      const dx = point.x - this.player.body.center.x;
      const dy = point.y - this.player.body.center.y;
      return Math.sign(dx) === this.lastAction?.direction && Math.hypot(dx, dy) <= 1.5 * UNIT + 6;
    }
    const enemy = this.enemies.find(item => item.state.enemyId === attack.enemyId);
    if (!enemy) return false;
    const directionToEnemy = Math.sign(enemy.state.x - this.player.body.center.x);
    if (directionToEnemy !== this.lastAction?.direction) return false;
    const dx = enemy.state.x - this.player.body.center.x;
    const dy = enemy.state.y - this.player.body.center.y;
    return Math.hypot(dx, dy) <= 1.5 * UNIT + 6 && Math.sign(-dx) === attack.direction;
  }

  releaseEnemySlot(enemyId) {
    this.attackSlots = allocateAttackSlots(this.attackSlots, [], [enemyId]).slots;
  }

  trinketSnapshot() {
    return this.trinket ? { ...this.trinket, windowRemainingTicks: this.echoBuckleParryTick === null ? 0
      : Math.max(0, this.echoBuckleParryTick + 120 - this.metrics.simulationTicks) } : null;
  }

  getEchoBuckleReward(attackId, moveId, outcome, isBaseAttack) {
    if (this.echoBuckleRewardedAttackIds?.has(attackId)) return null;
    const reward = getEchoBuckleFocusGain(this.trinket, { parryTick: this.echoBuckleParryTick,
      tick: this.metrics.simulationTicks, moveId, outcome, isBaseAttack });
    return reward ? { attackId, focus: Math.min(100, this.focus + reward) } : null;
  }

  rewardEchoBuckle(reward) {
    if (!reward) return;
    const focusGain = reward.focus - this.focus;
    this.focus = reward.focus;
    this.echoBuckleParryTick = null;
    (this.echoBuckleRewardedAttackIds ??= new Set()).add(reward.attackId);
    this.recordCombatEvent('trinket_focus', { trinketId: 'echo-buckle', attackId: reward.attackId, focusGain, focus: this.focus });
  }

  applyGuardianHit(id, damage, moveId = null, isBaseAttack = false) {
    if (damage === null) return;
    const result = damageGuardianEncounter(this.guardian, { id, damage });
    if (!['hit', 'killed'].includes(result.outcome)) return;
    const echoReward = this.getEchoBuckleReward(id, moveId, result.outcome, isBaseAttack);
    if (result.outcome === 'killed') {
      const resources = echoReward ? { ...this.resourceSnapshot(), focus: echoReward.focus } : this.resourceSnapshot();
      if (!window.__nekaApp.recordBossDefeat(resources).ok) return;
      this.flowPhase = 'boss-loot';
      this.guardianBody.body.setVelocity(0, 0);
      this.createDropSprite('boss/guardian/core');
    }
    this.guardian = result.state;
    this.rewardEchoBuckle(echoReward);
    this.guardianHitUntil = this.metrics.simulationTicks + 7;
    const sourceSide = Math.sign(this.player.body.center.x - this.guardian.x) || this.guardian.direction || 1;
    this.guardianHitSourceSide = sourceSide;
    this.recordContactEffect('guardian_hit',
      this.guardian.x + sourceSide * 20, this.guardian.y - 12, sourceSide);
    this.recordCombatEvent('guardian_hit', { attackId: id, damage: result.baseDamage + result.bonusDamage,
      bonusDamage: result.bonusDamage, health: this.guardian.health });
    this.showCombatFeedback(result.outcome === 'killed' ? '守卫已倒下 · 拾取核心后从出口带回'
      : result.bonusDamage ? '核心命中 · 额外伤害' : '命中守卫', '#ffb12b');
  }

  stepGuardian() {
    if (!this.guardian?.alive) return [];
    const previousStage = this.guardian.stage;
    const result = stepGuardianEncounter(this.guardian, { targetX: this.player.body.center.x, targetY: this.player.body.center.y, unit: UNIT });
    this.guardian = result.state;
    this.guardianMoveVelocity = result.events.approachVelocityX;
    const enemyTimeScale = this.metrics.simulationTicks < this.enemySlowUntilTick ? 0.4 : 1;
    const bossMoveScale = this.metrics.simulationTicks < this.bossSlowUntilTick
      ? WANDERER_ACTIVES['wind-wave'].bossMoveSpeedScale : 1;
    this.guardianBody.body.setVelocityX(result.events.approachVelocityX * enemyTimeScale * bossMoveScale);
    if (previousStage !== this.guardian.stage) this.recordCombatEvent('guardian_stage', { stage: this.guardian.stage });
    if (result.events.telegraphStarted) {
      this.recordCombatEvent('guardian_telegraph', { attackId: result.events.attackId, moveId: result.events.moveId, lockedTarget: { ...result.events.lockedTarget } });
      this.playGuardianCue(result.events.moveId);
      this.showCombatFeedback(result.events.moveId === 'fallingThunder' ? '落雷预警 · 离开标记！'
        : result.events.moveId === 'sigilArrow' ? '符箭锁线 · 移动或反射' : '劈击锁向 · 招架或后撤',
      result.events.moveId === 'fallingThunder' ? '#ff5b58' : '#ffb12b');
    }
    const attacks = [];
    const attack = result.events.attack;
    if (attack) {
      if (attack.kind === 'projectile') {
        const x = this.guardian.x + attack.direction * 22;
        const y = this.guardian.y - 4;
        const angle = Math.atan2(attack.lockedTarget.y - y, attack.lockedTarget.x - x);
        this.guardianProjectiles.push({ ...attack, x, y, angle, speed: attack.speed * UNIT,
          ticks: attack.lifetimeTicks, reflected: false, graphics: this.add.graphics().setDepth(17) });
      } else if (guardianAttackReachesTarget(this.guardian, this.player.body.center, UNIT)) attacks.push(attack);
    }
    attacks.push(...this.updateGuardianProjectiles());
    if (this.storageBlocked || !this.guardian.alive) return [];
    return attacks;
  }

  counterGuardian(attack) {
    const kind = attack.kind === 'projectile' ? 'reflect' : 'parry';
    const result = resolveGuardianCounter(this.guardian, { attackId: attack.id, kind });
    if (result.outcome !== 'countered') return;
    this.guardian = result.state;
    if (result.reflectedAttack) {
      this.recordContactEffect('reflect', attack.x, attack.y,
        -Math.sign(Math.cos(attack.angle ?? (attack.direction < 0 ? Math.PI : 0))));
    } else this.recordIncomingContact('parry', attack);
    if (result.reflectedAttack) {
      this.guardianProjectiles.push({ ...result.reflectedAttack, x: attack.x, y: attack.y,
        angle: Math.atan2(this.guardian.y - attack.y, this.guardian.x - attack.x),
        speed: result.reflectedAttack.speed * UNIT, ticks: 90, reflected: true,
        graphics: this.add.graphics().setDepth(17) });
    }
    this.recordCombatEvent('guardian_counter', { attackId: attack.id, kind, coreOpened: result.events.coreOpened, counters: this.guardian.countersTowardCore });
    this.showCombatFeedback(result.events.coreOpened ? '共鸣三次 · 核心暴露 2 秒！'
      : kind === 'reflect' ? '符箭反射 · 共鸣 ' + this.guardian.countersTowardCore + '/3'
        : '劈击招架 · 共鸣 ' + this.guardian.countersTowardCore + '/3', '#53e5e9');
  }

  updateGuardianProjectiles(selection = 'all') {
    const hits = [];
    for (const projectile of [...this.guardianProjectiles]) {
      if (selection === 'reflected' && !projectile.reflected) continue;
      const dx = Math.cos(projectile.angle);
      const dy = Math.sin(projectile.angle);
      const distance = projectile.speed / 60;
      const steps = Math.max(1, Math.ceil(distance / 4));
      let blocked = false;
      let struck = false;
      for (let step = 1; step <= steps; step += 1) {
        const x = projectile.x + dx * distance * step / steps;
        const y = projectile.y + dy * distance * step / steps;
        if (this.solid.getTileAtWorldXY(x, y)?.collides) { blocked = true; break; }
        const target = projectile.reflected ? getGuardianHurtbox(this.guardian, UNIT) : this.player.body;
        if (x >= target.left - 4 && x <= target.right + 4 && y >= target.top - 4 && y <= target.bottom + 4) {
          projectile.x = x; projectile.y = y; struck = true; break;
        }
      }
      if (struck) {
        if (projectile.reflected) this.applyGuardianHit(projectile.id, projectile.damage);
        else hits.push(projectile);
        blocked = true;
      } else if (!blocked) {
        projectile.x += dx * distance; projectile.y += dy * distance; projectile.ticks -= 1;
        projectile.graphics.clear().lineStyle(4, projectile.reflected ? 0x53e5e9 : 0xc4a4f5, 1).beginPath()
          .moveTo(projectile.x - dx * 8, projectile.y - dy * 8).lineTo(projectile.x + dx * 8, projectile.y + dy * 8).strokePath();
        blocked = projectile.ticks <= 0 || projectile.x < 0 || projectile.x > WIDTH || projectile.y < 0 || projectile.y > HEIGHT;
      }
      if (blocked) {
        projectile.graphics.destroy();
        this.guardianProjectiles.splice(this.guardianProjectiles.indexOf(projectile), 1);
      }
      if (this.storageBlocked || !this.guardian.alive) break;
    }
    return hits;
  }

  clearGuardianProjectiles() {
    for (const projectile of this.guardianProjectiles) projectile.graphics.destroy();
    this.guardianProjectiles.length = 0;
  }

  playGuardianCue(moveId) {
    const context = this.sound.context;
    if (!context || context.state !== 'running') return;
    const thunder = moveId === 'fallingThunder';
    for (let pulse = 0; pulse < (thunder ? 2 : 1); pulse += 1) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime + pulse * 0.12;
      oscillator.type = thunder ? 'triangle' : 'sine';
      oscillator.frequency.value = thunder ? 880 + pulse * 440 : moveId === 'sigilArrow' ? 420 : 180;
      gain.gain.setValueAtTime(0.04, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.09);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start); oscillator.stop(start + 0.1);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    }
  }

  drawGuardian(graphics, warning) {
    const state = this.guardian;
    if (!state?.alive) {
      this.guardianLabel.setText('断碑守卫已倒下 · 拾取核心 → 出口带回');
      return;
    }
    const definition = getGuardianDefinition();
    const exposed = state.tick < state.coreOpenUntil;
    const { x, y, direction } = state;
    const move = definition.moves[state.moveId];
    const telegraph = state.phase === 'telegraph';
    const active = state.phase === 'active';
    const recovery = state.phase === 'recovery';
    const charge = telegraph && move ? Math.min(1, state.phaseTick / move.telegraphTicks) : active ? 1
      : recovery && move ? Math.max(0, 1 - state.phaseTick / move.recoveryTicks) : 0;
    const lunge = active && state.moveId === 'stoneSlash' ? direction * 5 : 0;
    const bodyY = y + (state.phase === 'approach' ? (state.tick % 24 < 12 ? 0 : -1) : telegraph ? charge * 3 : recovery ? 2 : 0);
    const hit = this.metrics.simulationTicks < this.guardianHitUntil;
    const hitRecoil = hit ? -(this.guardianHitSourceSide ?? direction) * 4 : 0;
    const bodyX = x + lunge + hitRecoil;
    const bodyColor = hit ? 0xf6e8c2 : 0x718778;
    const step = state.phase === 'approach' ? Math.round(Math.sin(this.guardianWalkPhase) * 2) : 0;
    graphics.fillStyle(0x243b36, 1).fillRect(bodyX - 19, bodyY - 30, 38, 48);
    graphics.fillStyle(bodyColor, 1).fillRect(bodyX - 17, bodyY - 28, 34, 34);
    graphics.fillStyle(0xb7b08c, 1).fillRect(bodyX - 13, bodyY - 40 + (telegraph ? -Math.round(charge * 2) : 0), 26, 15);
    graphics.fillStyle(0xe8ca75, 1).fillRect(bodyX + direction * 4 - 3, bodyY - 34, 7, 3);
    graphics.fillStyle(0x40584c, 1)
      .fillRect(bodyX - 15 - step, bodyY + 6, 11, 20)
      .fillRect(bodyX + 4 + step, bodyY + 6, 11, 20);
    graphics.fillStyle(exposed ? 0xffdf77 : 0x9bb5ab, 1).fillRect(bodyX - 5, bodyY - 18, 10, 12);
    graphics.fillStyle(0x243b36, 1).fillRect(bodyX - 16, bodyY - 7, 7, 3);
    graphics.fillStyle(exposed ? 0xffdf77 : 0x66786c, 1).fillRect(bodyX - 14, bodyY - 8, 4, 2);

    const leftShoulder = bodyX - direction * 10;
    const rightShoulder = bodyX + direction * 10;
    let leftHand = { x: leftShoulder - direction * 2, y: bodyY - 4 };
    let rightHand = { x: rightShoulder + direction * 2, y: bodyY - 5 };
    if (state.moveId === 'stoneSlash') {
      rightHand = { x: bodyX + direction * (12 + charge * 4), y: bodyY - 18 - charge * 10 + (active ? 18 : 0) };
    } else if (state.moveId === 'sigilArrow') {
      leftHand = { x: bodyX - direction * 7, y: bodyY - 17 - charge * 3 };
      rightHand = { x: bodyX + direction * 7, y: bodyY - 17 - charge * 3 };
    } else if (state.moveId === 'fallingThunder') {
      leftHand = { x: bodyX - direction * 13, y: bodyY - 15 - charge * 8 };
      rightHand = { x: bodyX + direction * 13, y: bodyY - 15 - charge * 8 };
    }
    graphics.lineStyle(8, 0x243b36, 1).lineBetween(leftShoulder, bodyY - 15, leftHand.x, leftHand.y);
    graphics.lineStyle(5, bodyColor, 1).lineBetween(leftShoulder, bodyY - 15, leftHand.x, leftHand.y);
    graphics.lineStyle(8, 0x243b36, 1).lineBetween(rightShoulder, bodyY - 15, rightHand.x, rightHand.y);
    graphics.lineStyle(5, bodyColor, 1).lineBetween(rightShoulder, bodyY - 15, rightHand.x, rightHand.y);
    if (state.moveId === 'stoneSlash') {
      const tipX = rightHand.x + direction * 25;
      const tipY = rightHand.y + (active ? 12 : -7);
      graphics.lineStyle(7, 0x49382e, 1).lineBetween(rightHand.x, rightHand.y, tipX, tipY);
      graphics.lineStyle(4, 0xb7b08c, 1).lineBetween(rightHand.x, rightHand.y, tipX, tipY);
      graphics.fillStyle(0xe8ca75, 1).fillTriangle(tipX, tipY - 5, tipX + direction * 10, tipY, tipX, tipY + 5);
    } else if (state.moveId === 'sigilArrow' && (telegraph || active)) {
      graphics.lineStyle(2, exposed ? 0xffdf77 : 0xc4a4f5, 0.9).lineBetween(leftHand.x, leftHand.y, rightHand.x, rightHand.y);
      graphics.fillStyle(0xc4a4f5, active ? 1 : 0.45 + charge * 0.45)
        .fillTriangle(bodyX + direction * 20, bodyY - 18, bodyX + direction * 13, bodyY - 22, bodyX + direction * 13, bodyY - 14);
    } else if (state.moveId === 'fallingThunder' && (telegraph || active)) {
      graphics.lineStyle(2, 0xf3baff, 0.85).beginPath()
        .moveTo(bodyX, bodyY - 36).lineTo(bodyX - 4, bodyY - 29).lineTo(bodyX + 3, bodyY - 27)
        .lineTo(bodyX - 2, bodyY - 20).strokePath();
    }
    if (exposed) warning.lineStyle(2, 0xffdf77, 1).strokeCircle(x, y - 12, 16);
    this.guardianLabel.setText('断碑守卫 ' + state.health + '/12 · 阶段 ' + state.stage + ' · '
      + (exposed ? '核心暴露 ' + Math.ceil((state.coreOpenUntil - state.tick) / 60) + 's' : '共鸣 ' + state.countersTowardCore + '/3'));
    if (!move || (!telegraph && !active)) return;
    if (state.moveId === 'stoneSlash') {
      const left = x + direction * move.minimumRange * UNIT;
      const right = x + direction * move.maximumRange * UNIT;
      warning.fillStyle(active ? 0xffcc8c : 0xdf8e63, active ? 0.4 : 0.13)
        .fillRect(Math.min(left, right), y - move.halfHeight * UNIT, Math.abs(right - left), move.halfHeight * UNIT * 2);
      warning.lineStyle(active ? 6 : 2, 0xffcc8c, 0.9).lineBetween(left, y, right, y);
    } else if (state.moveId === 'sigilArrow') {
      warning.lineStyle(2, 0xc4a4f5, 0.9).lineBetween(x, y - 4, state.lockedTarget.x, state.lockedTarget.y);
      warning.strokeCircle(state.lockedTarget.x, state.lockedTarget.y, 9);
    } else {
      const lockedX = state.lockedTarget.x;
      const halfWidth = move.halfWidth * UNIT;
      warning.fillStyle(active ? 0xf4d6ff : 0xc583ee, active ? 0.85 : 0.15 + state.phaseTick / move.telegraphTicks * 0.2)
        .fillRect(lockedX - halfWidth, 122, halfWidth * 2, 326);
      warning.lineStyle(active ? 4 : 2, 0xf3baff, 1).strokeRect(lockedX - halfWidth, 122, halfWidth * 2, 326);
      warning.lineStyle(4, 0xf8caff, 1).lineBetween(lockedX - halfWidth, 444, lockedX + halfWidth, 444);
    }
  }

  updateEnemyProjectiles() {
    const hits = [];
    for (const projectile of [...this.enemyProjectiles]) {
      const distance = projectile.speed * SIMULATION_STEP_MS / 1000;
      const steps = Math.max(1, Math.ceil(distance / 4));
      let blocked = false;
      let hitPlayer = false;
      for (let step = 1; step <= steps; step += 1) {
        const x = projectile.x + projectile.direction * distance * step / steps;
        const y = projectile.y;
        if (this.solid.getTileAtWorldXY(x, y)?.collides) { blocked = true; break; }
        const body = this.player.body;
        if (x >= body.left - 5 && x <= body.right + 5 && y >= body.top - 5 && y <= body.bottom + 5) {
          hitPlayer = true;
          projectile.x = x;
          break;
        }
      }
      if (hitPlayer) {
        hits.push(projectile);
        blocked = true;
      } else if (!blocked) {
        projectile.x += projectile.direction * distance;
        projectile.ticks -= 1;
        projectile.graphics.clear().lineStyle(3, 0xed8a67, 1).beginPath()
          .moveTo(projectile.x - projectile.direction * 8, projectile.y)
          .lineTo(projectile.x + projectile.direction * 8, projectile.y).strokePath();
        blocked = projectile.ticks <= 0 || projectile.x < 0 || projectile.x > WIDTH;
      }
      if (blocked) {
        projectile.graphics.destroy();
        this.enemyProjectiles.splice(this.enemyProjectiles.indexOf(projectile), 1);
      }
    }
    return hits;
  }

  clearEnemyProjectiles() {
    for (const projectile of this.enemyProjectiles) projectile.graphics.destroy();
    this.enemyProjectiles.length = 0;
  }

  clearCombatProjectiles() {
    this.clearEnemyProjectiles();
    this.clearGuardianProjectiles();
    for (const projectile of this.projectiles) projectile.graphics.destroy();
    this.projectiles.length = 0;
  }

  recordCombatEvent(type, details = {}) {
    this.combatEvents.push({ type, tick: this.metrics.simulationTicks, ...details });
    if (this.combatEvents.length > 16) this.combatEvents.shift();
  }

  showCombatFeedback(text, color) {
    this.playerFeedback.setText(text).setColor(color).setVisible(true);
    this.combatFeedbackUntil = this.metrics.simulationTicks + 48;
  }

  recordContactEffect(kind, x, y, sourceSide) {
    this.contactEffects.push({ kind, x: Math.round(x), y: Math.round(y), sourceSide,
      tick: this.metrics.simulationTicks });
  }

  recordIncomingContact(kind, attack) {
    const body = this.player.body;
    if (attack.kind === 'ground') {
      this.recordContactEffect(kind, body.center.x, body.bottom - 44, 0);
      return;
    }
    const direction = attack.kind === 'projectile' && Number.isFinite(attack.angle)
      ? Math.sign(Math.cos(attack.angle)) : Math.sign(attack.direction);
    const sourceSide = -direction || this.lastAction.direction;
    const x = body.center.x + sourceSide * (kind === 'parry' ? 22 : 10);
    const y = attack.kind === 'projectile' && Number.isFinite(attack.y)
      ? Math.max(body.bottom - 44, Math.min(body.bottom - 6, attack.y)) : body.center.y;
    this.recordContactEffect(kind, x, y - (kind === 'parry' ? 4 : 0), sourceSide);
  }

  drawCombatContacts() {
    const graphics = this.contactArt;
    graphics.clear();
    this.contactEffects = this.contactEffects.filter(effect =>
      this.metrics.simulationTicks - effect.tick < 12);
    for (const effect of this.contactEffects) {
      const age = this.metrics.simulationTicks - effect.tick;
      if (age < 0) continue;
      const { kind, x, y, sourceSide } = effect;
      const alpha = 1 - age / 12;
      const spread = 4 + Math.floor(age / 2);
      const color = kind === 'player_hit' || kind === 'guardian_hit' ? 0xffa58a
        : kind === 'shield_block' ? 0xf4d4ae : 0x7ef0df;
      const impactSize = kind === 'player_hit' || kind === 'guardian_hit' ? 6 : 4;
      graphics.fillStyle(0xfff3dd, alpha)
        .fillRect(x - impactSize / 2, y - impactSize / 2, impactSize, impactSize);
      graphics.lineStyle(2, color, alpha).beginPath();
      if (kind === 'shield_block') {
        graphics.moveTo(x + sourceSide * spread, y - spread)
          .lineTo(x + sourceSide * 2, y).lineTo(x + sourceSide * spread, y + spread);
      } else if (kind === 'reflect') {
        graphics.moveTo(x, y - spread).lineTo(x + spread, y)
          .lineTo(x, y + spread).lineTo(x - spread, y).lineTo(x, y - spread);
        graphics.moveTo(x, y).lineTo(x + sourceSide * (spread + 7), y);
      } else if (kind === 'parry') {
        graphics.moveTo(x - spread, y - spread).lineTo(x + spread, y + spread)
          .moveTo(x - spread, y + spread).lineTo(x + spread, y - spread);
      } else {
        const dx = sourceSide === 0 ? spread : sourceSide * spread;
        graphics.moveTo(x - dx, y - spread).lineTo(x + dx, y + spread)
          .moveTo(x - spread, y + 2).lineTo(x + spread, y - 2);
      }
      graphics.strokePath();
      if (kind === 'shield_break') {
        graphics.fillStyle(0xe7c184, alpha);
        for (let index = -1; index <= 1; index += 1) {
          graphics.fillRect(x + sourceSide * (spread + 3) - 2,
            y + index * (spread + 3) + Math.floor(age * age / 18), 4, 3);
        }
      }
    }
  }

  drawEnemy() {
    const graphics = this.enemyArt;
    const warning = this.enemyWarning;
    graphics.clear();
    warning.clear();
    if (this.roomNumber === 4) this.drawGuardian(graphics, warning);
    const phases = { approach: '逼近', telegraph: '预警', active: '出手', recovery: '收招', staggered: '失衡', dead: '清除' };
    for (const enemy of this.enemies) {
      const { state, combat, definition } = enemy;
      const label = this.enemyLabels.get(state.enemyId);
      const x = state.x;
      const y = state.y;
      const top = y - 25;
      if (!combat.alive) {
        drawEnemyDefeat(graphics, enemy, this.metrics.simulationTicks);
        label.setText(definition.name + ' · 清除').setPosition(x, top - 11);
        continue;
      }
      const facing = state.direction;
      const phaseTime = state.phase === 'telegraph'
        ? Math.min(1, state.phaseTick / definition.telegraphTicks)
        : state.phase === 'active' ? 1
          : state.phase === 'recovery' ? Math.max(0, 1 - state.phaseTick / definition.recoveryTicks) : 0;
      const walking = state.phase === 'approach' && this.encounterStarted;
      const stride = walking ? Math.round(Math.sin(enemy.walkPhase ?? 0) * 2) : 0;
      const recoil = this.metrics.simulationTicks < enemy.hitUntil
        ? -(enemy.hitSourceSide ?? facing) * 3 : 0;
      const lunge = state.phase === 'active' ? facing * 4 : 0;
      const crouch = state.phase === 'telegraph' ? phaseTime * (enemy.typeId === 'thornlancer' ? 1 : 2)
        : state.phase === 'staggered' ? 2 : state.phase === 'recovery' ? 1 : 0;
      const bodyX = x + recoil + lunge;
      const bodyTop = top + crouch;
      const bodyColor = this.metrics.simulationTicks < enemy.hitUntil ? 0xf4d4ae
        : enemy.typeId === 'crossbowman' ? 0x46605b
          : enemy.typeId === 'shieldbearer' ? 0x626758
            : enemy.typeId === 'thornlancer' ? 0x5d4940 : 0x543d39;
      graphics.fillStyle(0x332b28, 1).fillRect(bodyX - 8, bodyTop + 6, 16, 22);
      graphics.fillStyle(bodyColor, 1).fillRect(bodyX - 7, bodyTop + 9, 14, 15);
      graphics.fillStyle(0x75604e, 1).fillRect(bodyX - 9, bodyTop + 7, 18, 5);
      graphics.fillStyle(0x806b56, 1).fillRect(bodyX - 6, bodyTop, 12, 9);
      graphics.fillStyle(0xb85e4d, 1).fillRect(bodyX + facing * 2 - 1, bodyTop + 4, 4, 2);
      if (enemy.typeId === 'pursuer') {
        graphics.fillStyle(0x2c292b, 1).fillTriangle(
          bodyX + facing * 2, bodyTop - 5,
          bodyX + facing * 8, bodyTop + 2,
          bodyX - facing * 7, bodyTop + 1,
        );
        graphics.fillStyle(0xb85e4d, 1).fillRect(bodyX + facing * 3, bodyTop + 3, 3, 2);
      } else if (enemy.typeId === 'crossbowman') {
        graphics.fillStyle(0x302724, 1).fillRect(bodyX - 8, bodyTop - 2, 16, 4);
        graphics.fillStyle(0x8a765d, 1).fillRect(bodyX - 6, bodyTop - 5, 12, 4);
        graphics.fillStyle(0x9f805b, 1).fillRect(bodyX - facing * 11, bodyTop + 10, 3, 13);
        for (let bolt = 0; bolt < 3; bolt += 1) {
          graphics.lineStyle(1, 0xd8c491, 1).lineBetween(
            bodyX - facing * (10 + bolt * 2), bodyTop + 11,
            bodyX - facing * (10 + bolt * 2), bodyTop + 7,
          );
        }
      } else if (enemy.typeId === 'shieldbearer') {
        graphics.fillStyle(0x827052, 1)
          .fillRect(bodyX - 11, bodyTop + 7, 5, 8)
          .fillRect(bodyX + 6, bodyTop + 7, 5, 8);
        graphics.fillStyle(0xc2aa76, 1).fillRect(bodyX - 2, bodyTop + 13, 4, 8);
      } else if (enemy.typeId === 'thornlancer') {
        graphics.fillStyle(0x9f805b, 1)
          .fillTriangle(bodyX - 4, bodyTop - 2, bodyX - 1, bodyTop - 11, bodyX + 1, bodyTop - 2)
          .fillTriangle(bodyX + 2, bodyTop - 2, bodyX + 6, bodyTop - 8, bodyX + 7, bodyTop - 2);
        graphics.fillStyle(0xb7a064, 1).fillRect(bodyX - 2, bodyTop + 13, 4, 8);
      }
      graphics.fillStyle(0x302724, 1).fillRect(bodyX - 7 + stride, bodyTop + 25, 5, 8 - Math.max(0, stride));
      graphics.fillRect(bodyX + 2 - stride, bodyTop + 25, 5, 8 - Math.max(0, -stride));
      const handX = bodyX + facing * (state.phase === 'active' ? 10 : 7);
      const handY = bodyTop + (enemy.typeId === 'crossbowman' ? 16 : 17)
        + (state.phase === 'telegraph' ? -Math.round(phaseTime * 7) : state.phase === 'recovery' ? 3 : 0);
      graphics.lineStyle(5, 0x332b28, 1).lineBetween(bodyX + facing * 3, bodyTop + 13, handX, handY);
      graphics.lineStyle(3, 0xa17d5d, 1).lineBetween(bodyX + facing * 3, bodyTop + 13, handX, handY);
      if (enemy.typeId === 'thornlancer') {
        const reach = definition.attackRange * UNIT * (state.phase === 'telegraph' ? 0.38 + phaseTime * 0.62
          : state.phase === 'active' ? 1 : state.phase === 'recovery' ? 0.72 : 0.85);
        const tipX = bodyX + facing * reach;
        graphics.lineStyle(4, 0x49382e, 1).lineBetween(handX, handY, tipX, y - 1);
        graphics.lineStyle(2, 0x9eab8b, 1).lineBetween(handX, handY, tipX, y - 1);
        graphics.fillStyle(0xd0c08d, 1).fillTriangle(tipX, y - 5, tipX + facing * 7, y - 1, tipX, y + 3);
      } else if (enemy.typeId === 'crossbowman') {
        graphics.lineStyle(4, 0x403832, 1).lineBetween(handX - facing * 8, handY - 2, handX + facing * 13, handY - 2);
        graphics.lineStyle(2, 0xc2aa76, 1).lineBetween(handX - facing * 7, handY - 2, handX, handY + 7);
        graphics.lineStyle(2, 0xc2aa76, 1).lineBetween(handX, handY + 7, handX + facing * 7, handY - 2);
        if (state.phase === 'telegraph') {
          graphics.lineStyle(1, 0xe8b75f, 1).lineBetween(handX - facing * 3, handY - 2, handX - facing * (8 + phaseTime * 5), handY - 2);
        }
      } else {
        const weaponAngle = state.phase === 'telegraph' ? -1.65 + phaseTime * 0.25
          : state.phase === 'active' ? 0.72 : state.phase === 'recovery' ? 0.72 - phaseTime * 1.1 : 0.12;
        const weaponLength = enemy.typeId === 'shieldbearer' ? 14 : 17;
        const tipX = handX + facing * Math.cos(weaponAngle) * weaponLength;
        const tipY = handY + Math.sin(weaponAngle) * weaponLength;
        graphics.lineStyle(5, 0x342b28, 1).lineBetween(handX, handY, tipX, tipY);
        graphics.lineStyle(3, enemy.typeId === 'shieldbearer' ? 0x9a8061 : 0xc2aa76, 1)
          .lineBetween(handX, handY, tipX, tipY);
        graphics.fillStyle(0xd0c08d, 1).fillTriangle(tipX, tipY - 3, tipX + facing * 6, tipY, tipX, tipY + 3);
      }
      const shieldBroken = combat.shielded && this.metrics.simulationTicks < combat.shieldBrokenUntil;
      if (combat.shielded) {
        const shieldX = bodyX + facing * (14 + Math.round(phaseTime * (state.phase === 'telegraph' ? 2 : 0))) - 4;
        const shieldY = bodyTop + 8 - (state.phase === 'telegraph' ? Math.round(phaseTime * 4) : 0)
          + (state.phase === 'active' ? 2 : 0);
        graphics.fillStyle(shieldBroken ? 0x565f58 : 0x788a80, 1);
        if (shieldBroken) {
          graphics.fillRect(shieldX, shieldY, 8, 8).fillRect(shieldX + facing * 3, shieldY + 12, 8, 10);
        } else {
          graphics.fillRect(shieldX, shieldY - 2, 8, 26);
          graphics.lineStyle(2, 0xd0ba83, 1).strokeRect(shieldX, shieldY - 2, 8, 26);
        }
      }
      const hitAge = this.metrics.simulationTicks - enemy.hitEffectTick;
      if (hitAge >= 0 && hitAge < 7) {
        const sourceSide = enemy.hitSourceSide ?? facing;
        drawEnemyContactSpark(graphics, bodyX + sourceSide * 8, bodyTop + 13, sourceSide, hitAge);
      }
      for (let i = 0; i < definition.health; i += 1) {
        graphics.fillStyle(i < combat.health ? 0xe7c184 : 0x4a4941, 1)
          .fillRect(x - 10 + i * 12, top - 8, 8, 3);
      }
      if (state.phase === 'telegraph') {
        const reach = definition.attackRange * UNIT;
        const minimum = (definition.minAttackRange ?? 0.25) * UNIT;
        const charge = Math.min(1, state.phaseTick / definition.telegraphTicks);
        const color = enemy.typeId === 'thornlancer' ? 0xe8b75f : 0xe8785f;
        const lineY = y + (enemy.typeId === 'thornlancer' ? 0 : 3);
        warning.lineStyle(3, color, enemy.typeId === 'thornlancer' ? 0.35 + charge * 0.65 : 0.9).beginPath().moveTo(x + facing * minimum, lineY)
          .lineTo(x + facing * reach, lineY).strokePath();
        warning.lineStyle(2, 0xf5c18a, 0.9).strokeCircle(x + facing * reach, lineY, 6);
      } else if (state.phase === 'active') {
        const lineY = y + (enemy.typeId === 'thornlancer' ? 0 : 4);
        warning.lineStyle(enemy.typeId === 'thornlancer' ? 6 : 4, enemy.typeId === 'thornlancer' ? 0xffe08a : 0xf3a276, 0.95).beginPath()
          .moveTo(x + facing * ((definition.minAttackRange ?? 0) * UNIT), lineY)
          .lineTo(x + facing * definition.attackRange * UNIT, lineY).strokePath();
      }
      const dormant = this.roomNumber === 3 && !this.r3MixedPressure && enemy.typeId !== 'thornlancer';
      label.setText(definition.name + ' ' + combat.health + ' · ' + (dormant ? '待命' : shieldBroken
        ? '破盾 ' + Math.ceil((combat.shieldBrokenUntil - this.metrics.simulationTicks) / 60) + 's' : phases[state.phase]))
        .setPosition(x, top - 11);
    }
  }

  retryEncounter() {
    if (!this.reviveAllowed) {
      window.__nekaApp.navigate('Camp');
      return;
    }
    const run = window.__nekaApp.session.snapshot()?.expedition;
    if (!run) return;
    this.playerCombat = createPlayerCombatState({ guard: run.resources.guard, maxGuard: 3 });
    this.focus = run.resources.focus ?? 0;
    // A retry restores the room-entry resource snapshot and starts a fresh
    // combat attempt; attack IDs are recreated, so per-attempt rewards reset.
    this.focusRewardAttackIds.clear();
    this.evasionFocusAttackIds.clear();
    this.characterSkillReadyAt = this.metrics.simulationTicks + (run.resources.cooldowns.characterSkill ?? 0);
    this.activeSkillEffect = null;
    this.enemySlowUntilTick = 0;
    this.enemyTimeAccumulator = 0;
    this.bossSlowUntilTick = 0;
    this.windStep = null;
    this.windWavePushes.clear();
    this.lastSkillCast = null;
    this.lastSkillFailureReason = null;
    this.characterSkillFeedback = null;
    this.actions = new PlayerActions(this.weapon);
    this.actions.dodgeReadyAt = run.resources.cooldowns.dodge ?? 0;
    this.movement = new PlayerMovement();
    this.parryOpeningTick = null;
    this.echoBuckleParryTick = null;
    this.echoBuckleRewardedAttackIds?.clear();
    this.baseAttackActionId = null;
    this.baseAttackDamageBonus = 0;
    this.lastAction = this.actions.snapshot();
    this.playerHitDirection = 0;
    this.enemies = this.createEncounterEnemies();
    this.defeatedEnemyIds.clear();
    this.flowPhase = run.phase;
    if (run.phase === 'boss') {
      this.guardian = createGuardianEncounter('guardian');
      this.guardianMoveVelocity = 0;
      this.guardianWalkPhase = 0;
      this.guardianBody.body.reset(this.guardian.x, this.guardian.y);
    }
    this.clearGuardianProjectiles();
    this.r3MixedPressure = this.roomNumber !== 3;
    this.attackSlots = { melee: null, ranged: null };
    this.encounterStarted = false;
    for (const projectile of this.projectiles) projectile.graphics.destroy();
    this.projectiles.length = 0;
    for (const projectile of this.enemyProjectiles) projectile.graphics.destroy();
    this.enemyProjectiles.length = 0;
    this.pendingEdges.clear();
    this.player.setPosition(this.roomNumber === 4 ? 900 : 84, 420);
    this.player.body.reset(this.roomNumber === 4 ? 900 : 84, 420);
    this.player.clearTint();
    this.playerTintUntil = 0;
    this.playerFeedback.setVisible(false);
    this.combatFeedbackUntil = 0;
    this.contactEffects.length = 0;
    this.contactArt?.clear();
    this.downedOverlay.setVisible(false);
    this.downedText.setVisible(false);
    this.reviveCount += 1;
    this.recordCombatEvent('revive', { count: this.reviveCount });
    this.reviveAllowed = false;
    this.deathCommitted = false;
  }

  projectileOrigin() {
    return { x: this.player.body.center.x, y: this.player.body.bottom - this.weapon.baseAttackRules.originHeight * UNIT };
  }

  currentAimAngle(moveX = 0) {
    const origin = this.projectileOrigin();
    if (this.gamepadAim) return Math.atan2(this.gamepadAim.y, this.gamepadAim.x);
    if (this.pointerAim) return Math.atan2(this.pointerAim.y - origin.y, this.pointerAim.x - origin.x);
    const vertical = Number(this.keys.aimDown.isDown) - Number(this.keys.aimUp.isDown);
    return Math.atan2(vertical, moveX || this.actions.facing);
  }

  syncAimLine() {
    this.aimLine.clear();
    if (this.weapon.kind !== 'ranged') return;
    const origin = this.projectileOrigin();
    const angle = this.currentAimAngle();
    const move = this.weapon.moves[this.lastAction?.kind]?.projectile ?? this.weapon.moves.light1.projectile;
    const offset = this.weapon.baseAttackRules.originOffset * UNIT;
    const x = origin.x + Math.cos(angle) * offset;
    const y = origin.y + Math.sin(angle) * offset;
    const range = move.speed * move.lifetimeTicks / 60 * UNIT;
    this.aimLine.lineStyle(2, 0xbcefe2, 0.72).beginPath().moveTo(x, y)
      .lineTo(x + Math.cos(angle) * range, y + Math.sin(angle) * range).strokePath();
  }

  syncAttackArc() {
    this.attackArc.clear();
    const action = this.lastAction;
    const meleeMove = this.weapon.kind === 'melee' && action && ['light1', 'light2', 'heavy', 'air'].includes(action.kind);
    const visible = Boolean(action && ((meleeMove && action.active) || action.parryActive || action.kind === 'dodge'));
    this.attackArc.setVisible(visible);
    if (!visible) return;
    const x = this.player.x + action.direction * 22;
    const y = this.player.y - 2;
    if (meleeMove && action.active) {
      const range = (this.weapon.moves[action.kind]?.range ?? 1.8) * UNIT;
      const start = action.direction > 0 ? -MELEE_ARC_HALF_ANGLE : Math.PI - MELEE_ARC_HALF_ANGLE;
      if (this.weaponId !== 'blade') {
        this.attackArc.lineStyle(1, 0xe7d294, 0.2).beginPath()
          .arc(this.player.body.center.x + action.direction * 22, y, range,
            start, start + MELEE_ARC_HALF_ANGLE * 2, false).strokePath();
      }
      const trail = getPlayerBladeTrail(this.player.body.center.x, this.player.body.bottom,
        this.playerAnimationPose, this.weaponId);
      for (let index = 1; index < trail.length; index += 1) {
        this.attackArc.lineStyle(action.kind === 'heavy' ? 3 : 2, 0xe7d294, 0.15 + index / trail.length * 0.55)
          .beginPath().moveTo(...trail[index - 1]).lineTo(...trail[index]).strokePath();
      }
    } else if (action.parryActive) {
      this.attackArc.lineStyle(4, 0x9be4d2, 0.95);
      this.attackArc.strokeCircle(this.player.x + action.direction * 16, y, 36);
    } else if (action.kind === 'dodge') {
      this.attackArc.lineStyle(4, 0xa2d8c8, action.invulnerable ? 0.8 : 0.35);
      this.attackArc.beginPath();
      this.attackArc.moveTo(this.player.x - action.direction * 18, y);
      this.attackArc.lineTo(this.player.x - action.direction * 36, y);
      this.attackArc.strokePath();
    }
  }

  spawnProjectile(angle) {
    const move = this.weapon.moves[this.lastAction?.kind]?.projectile;
    if (!move) return;
    const moveId = this.lastAction.kind;
    const origin = this.projectileOrigin();
    const offset = this.weapon.baseAttackRules.originOffset * UNIT;
    this.projectiles.push({
      x: origin.x + Math.cos(angle) * offset, y: origin.y + Math.sin(angle) * offset, angle,
      speed: move.speed * UNIT, ticks: move.lifetimeTicks, attackId: 'player-action:' + this.lastAction.id, moveId,
      talentDamageBonus: this.lastAction.talentDamageBonus ?? 0,
      remainingTargets: move.targetsPerProjectile ?? 1,
      hitTargets: new Set(),
      graphics: this.add.graphics().setDepth(17),
    });
    this.recordCombatEvent('player_projectile', { attackId: 'player-action:' + this.lastAction.id, angle });
  }

  updateProjectiles() {
    for (const projectile of [...this.projectiles]) {
      const dx = Math.cos(projectile.angle);
      const dy = Math.sin(projectile.angle);
      const distance = projectile.speed * SIMULATION_STEP_MS / 1000;
      const steps = Math.max(1, Math.ceil(distance / 4));
      const startX = projectile.x;
      const startY = projectile.y;
      const endX = startX + dx * distance;
      const endY = startY + dy * distance;
      const collisions = [];
      const wallCells = new Set();
      for (let step = 1; step <= steps; step += 1) {
        const t = step / steps;
        const x = startX + (endX - startX) * t;
        const y = startY + (endY - startY) * t;
        const tile = this.solid.getTileAtWorldXY(x, y);
        if (!tile?.collides) continue;
        const cell = tile.x + ',' + tile.y;
        if (wallCells.has(cell)) continue;
        wallCells.add(cell);
        const wallT = segmentRectEntryT(startX, startY, endX, endY, {
          left: tile.getLeft(), right: tile.getRight(),
          top: tile.getTop(), bottom: tile.getBottom(),
        });
        if (wallT !== null) collisions.push({ t: wallT, kind: 'wall' });
      }
      const centerBehindWall = (x, y) => {
        const lengthSquared = (endX - startX) ** 2 + (endY - startY) ** 2;
        if (lengthSquared === 0) return false;
        const centerT = ((x - startX) * (endX - startX) + (y - startY) * (endY - startY)) / lengthSquared;
        return collisions.some(collision => collision.kind === 'wall' && collision.t <= centerT + 1e-9);
      };
      for (const enemy of this.enemies) {
        if (!enemy.combat.alive || projectile.hitTargets.has(enemy.state.enemyId)
          || centerBehindWall(enemy.state.x, enemy.state.y)) continue;
        const t = segmentRectEntryT(startX, startY, endX, endY, {
          left: enemy.state.x - 12, right: enemy.state.x + 12,
          top: enemy.state.y - 18, bottom: enemy.state.y + 18,
        });
        if (t !== null) collisions.push({ t, kind: 'target', target: enemy, id: enemy.state.enemyId });
      }
      if (this.guardian?.alive && !projectile.hitTargets.has(this.guardian.enemyId)
        && !centerBehindWall(this.guardian.x, this.guardian.y)) {
        const t = segmentRectEntryT(startX, startY, endX, endY, getGuardianHurtbox(this.guardian, UNIT));
        if (t !== null) collisions.push({ t, kind: 'target', target: this.guardian, id: this.guardian.enemyId });
      }
      collisions.sort((a, b) => Math.abs(a.t - b.t) <= 1e-9
        ? (a.kind === b.kind ? 0 : a.kind === 'wall' ? -1 : 1)
        : a.t - b.t);
      let remove = false;
      for (const collision of collisions) {
        const x = startX + (endX - startX) * collision.t;
        const y = startY + (endY - startY) * collision.t;
        projectile.x = x;
        projectile.y = y;
        if (collision.kind === 'wall') {
          remove = true;
          break;
        }
        if (projectile.remainingTargets <= 0) break;
        projectile.hitTargets.add(collision.id);
        const hitId = projectile.attackId + ':target:' + collision.id;
        if (collision.target === this.guardian) {
          const damage = getGuardianPlayerDamage(this.weaponId, projectile.moveId);
          this.applyGuardianHit(hitId, damage * (1 + projectile.talentDamageBonus), projectile.moveId, true);
        } else {
          const damage = getPlayerAttackDamage(collision.target.typeId, this.weaponId, projectile.moveId);
          if (damage !== null) this.applyEnemyHit(collision.target, hitId, projectile.moveId,
            dx * collision.target.state.direction <= 0, projectile.talentDamageBonus, true);
        }
        projectile.remainingTargets -= 1;
        if (this.storageBlocked || projectile.remainingTargets <= 0) {
          remove = true;
          break;
        }
      }
      if (remove) {
        projectile.graphics.destroy();
        this.projectiles.splice(this.projectiles.indexOf(projectile), 1);
        if (!['combat', 'boss'].includes(window.__nekaApp.session.snapshot()?.expedition?.phase)) return;
        continue;
      }
      projectile.x = endX;
      projectile.y = endY;
      projectile.ticks -= 1;
      if (typeof projectile.graphics.clear === 'function') {
        projectile.graphics.clear().lineStyle(4, 0xffdd8a, 1)
          .beginPath().moveTo(projectile.x - dx * 7, projectile.y - dy * 7)
          .lineTo(projectile.x + dx * 7, projectile.y + dy * 7).strokePath();
      }
      if (projectile.ticks <= 0 || projectile.x < 0 || projectile.x > WIDTH || projectile.y < 0 || projectile.y > HEIGHT) {
        projectile.graphics.destroy();
        this.projectiles.splice(this.projectiles.indexOf(projectile), 1);
      }
    }
  }

  resetAfterPause() {
    this.clock.reset();
    this.pendingEdges.clear();
    this.gamepadHeld = sampleInputIntent({ pad: this.input.gamepad?.getAll?.()[0] }).held;
    this.gamepadMenuHeld = sampleGamepadMenu(this.input.gamepad?.getAll?.()[0]).held;
    this.gamepadAim = null;
    this.actions.clearInput();
    window.__nekaApp.touchInput?.clear?.();
    this.pointerAim = null;
    this.input.keyboard.resetKeys();
  }

  suppressGamepadUntilRelease(intents) {
    for (const intent of intents) this.gamepadSuppressedUntilRelease.set(intent, 3);
  }

  shutdown() {
    this.clearGuardianProjectiles();
    window.removeEventListener('keydown', this.onKeydown);
    this.input.off(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove);
    this.input.off(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown);
    this.game.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.game.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('focus', this.onFocus);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.events.off(Phaser.Scenes.Events.PAUSE, this.resetAfterPause, this);
    this.events.off(Phaser.Scenes.Events.RESUME, this.resetAfterPause, this);
    this.pendingEdges.clear();
    this.gamepadHeld = {};
    window.__nekaApp.touchInput?.clear?.();
    for (const projectile of this.projectiles) projectile.graphics.destroy();
    this.projectiles.length = 0;
    for (const projectile of this.enemyProjectiles) projectile.graphics.destroy();
    this.enemyProjectiles.length = 0;
  }
}
