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
import { PlayerActions } from '../domain/player-actions.js';
import { PlayerMovement } from '../domain/player-movement.js';
import { WEAPONS } from '../content/weapons/index.js';

const WIDTH = 1024;
const HEIGHT = 576;
const UNIT = 32;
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
  Object.freeze({ enemyId: 'crossbow-a', typeId: 'crossbowman', x: 820, minX: 704, maxX: 1000, y: 422, dropSlotId: 'r2/archer/iron-crystal' }),
]);
const ROOM_THREE_ENEMIES = Object.freeze([
  Object.freeze({ enemyId: 'thorn-a', typeId: 'thornlancer', x: 230, minX: 24, maxX: 248, y: 454, dropSlotId: 'r3/thorn/iron' }),
  Object.freeze({ enemyId: 'shield-a', typeId: 'shieldbearer', x: 450, minX: 426, maxX: 630, y: 454, dropSlotId: 'r3/shield/iron-crystal' }),
  Object.freeze({ enemyId: 'crossbow-a', typeId: 'crossbowman', x: 820, minX: 704, maxX: 1000, y: 422, dropSlotId: 'r3/archer/iron' }),
]);
const ROOM_ROSTERS = Object.freeze([ROOM_ONE_ENEMIES, ROOM_TWO_ENEMIES, ROOM_THREE_ENEMIES]);

export class ExpeditionScene extends Phaser.Scene {
  constructor() { super('Expedition'); }

  create() {
    this.clock = new FixedStepClock();
    this.worldTime = 0;
    this.metrics = { droppedMilliseconds: 0, simulationTicks: 0, jumps: 0 };
    this.pendingEdges = new Set();
    this.lastAction = null;
    this.projectiles = [];
    const run = window.__nekaApp.session.snapshot()?.expedition;
    this.roomNumber = run?.roomNumber ?? 1;
    this.flowPhase = run?.phase ?? 'combat';
    this.roomRoster = ROOM_ROSTERS[this.roomNumber - 1] ?? [];
    this.r3MixedPressure = this.roomNumber !== 3;
    const weaponId = run?.weapon?.weaponId ?? 'blade';
    this.weaponId = weaponId;
    this.weapon = WEAPONS[weaponId] ?? WEAPONS.blade;
    this.actions = new PlayerActions(this.weapon);
    this.actions.dodgeReadyAt = run?.resources?.cooldowns?.dodge ?? 0;
    this.movement = new PlayerMovement();
    this.playerCombat = createPlayerCombatState({ guard: run?.resources?.guard ?? 2, maxGuard: 3 });
    this.sessionHitRecorded = Boolean(run?.encounterWasHit);
    this.combatEvents = [];
    this.reviveCount = 0;
    this.defeatedEnemyIds = new Set();
    this.storageBlocked = false;
    this.attackSlots = { melee: null, ranged: null };
    this.encounterStarted = false;
    this.enemies = this.flowPhase === 'combat' ? this.createEncounterEnemies() : [];
    this.enemyProjectiles = [];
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
    this.solid.setCollisionByExclusion([-1]);
    this.oneWay.forEachTile(tile => { if (tile.index >= 0) tile.setCollision(false, false, true, false); });
    for (const object of map.getObjectLayer('Props').objects) {
      const behind = /court-arch|root-tree|column|banner/.test(object.name);
      this.add.image(object.x, object.y, 'props', object.name).setOrigin(0.5, 1).setDepth(behind ? 4 : 8);
    }

    this.player = this.physics.add.image(this.flowPhase === 'checkpoint' ? 900 : 84, 420, 'hero').setDepth(12).setCollideWorldBounds(true);
    this.player.body.setSize(22, 50).setOffset(25, 12).setMaxVelocity(448, 700);
    this.physics.add.collider(this.player, this.solid);
    this.physics.add.collider(this.player, this.oneWay);
    this.physics.world.fixedStep = false;
    this.physics.world.timeScale = 1;
    this.physics.world.gravity.y = GRAVITY;
    this.physics.world.update(0, 0);
    this.physics.world.postUpdate();

    this.lastAction = this.actions.snapshot();
    this.enemyArt = this.add.graphics().setDepth(13);
    this.enemyWarning = this.add.graphics().setDepth(14);
    this.enemyLabels = new Map(this.enemies.map(enemy => [enemy.state.enemyId, this.add.text(0, 0, '', {
      color: '#f0d7bb', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '11px',
      backgroundColor: '#17201c', padding: { x: 5, y: 3 },
    }).setOrigin(0.5, 1).setDepth(15)]));
    this.playerFeedback = this.add.text(0, 0, '', {
      color: '#f0d7bb', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '13px',
      stroke: '#14201b', strokeThickness: 3,
    }).setOrigin(0.5, 0).setDepth(20).setVisible(false);
    this.downedOverlay = this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0x07110e, 0.68)
      .setDepth(28).setVisible(false);
    this.downedText = this.add.text(WIDTH / 2, HEIGHT / 2, '倒下\n按 R 快速复起', {
      color: '#f3e5d2', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '24px',
      align: 'center', lineSpacing: 12, stroke: '#101814', strokeThickness: 4,
    }).setOrigin(0.5).setDepth(29).setVisible(false);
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
      else if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') this.pendingEdges.add('dodge');
      else if (event.key?.toLowerCase() === 'p' || event.key === 'Escape') window.__nekaApp.pause();
    };
    window.addEventListener('keydown', this.onKeydown);
    this.onPointerMove = pointer => { this.pointerAim = { x: pointer.worldX, y: pointer.worldY }; };
    this.onPointerDown = pointer => {
      this.onPointerMove(pointer);
      if (pointer.button === 0 || pointer.button === 2) this.pendingEdges.add(pointer.button === 2 ? 'heavy' : 'light');
    };
    this.onPointerLeave = () => { this.pointerAim = null; };
    this.onContextMenu = event => event.preventDefault();
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown);
    this.game.canvas.addEventListener('contextmenu', this.onContextMenu);
    this.game.canvas.addEventListener('pointerleave', this.onPointerLeave);
    this.drawHud();
    this.exitArt = this.add.graphics().setDepth(9);
    this.exitLabel = this.add.text(EXIT.x - 8, 376, '', {
      color: '#b5eee5', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '12px',
      backgroundColor: '#17201c', padding: { x: 5, y: 3 },
    }).setOrigin(1, 1).setDepth(15);
    this.attackArc = this.add.graphics().setDepth(18).setVisible(false);
    this.aimLine = this.add.graphics().setDepth(16);
    this.onBlur = () => {
      if (!this.focusPaused && window.__nekaApp.currentScene === 'Expedition' && !window.__nekaApp.isPaused()) {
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

  drawHud() {
    const run = window.__nekaApp.session.snapshot()?.expedition;
    this.add.rectangle(WIDTH / 2, 18, WIDTH, 36, 0x0d1b17, 0.72).setDepth(15);
    this.add.text(24, 10, this.roomNumber === 3 ? '先看枪线 · 越过枪尖或招架' : '读招 · 换位 · 出手', {
      color: '#e5e8d8', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '12px',
    }).setDepth(16);
    this.add.text(WIDTH - 28, 10, '断碑外缘 · 第 ' + (run?.roomNumber ?? 1) + ' 房', { color: '#e2d0a4', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '12px' }).setOrigin(1, 0).setDepth(16);
  }

  update(_time, delta) {
    const moveX = Number(this.keys.right.isDown || this.keys.rightArrow.isDown)
      - Number(this.keys.left.isDown || this.keys.leftArrow.isDown);
    const result = this.clock.advance(delta, () => this.tick(moveX));
    this.metrics.droppedMilliseconds += result.droppedMilliseconds;
    this.syncAttackArc();
    this.syncAimLine();
    this.drawExit();
    window.__nekaApp.render();
  }

  tick(moveX) {
    this.metrics.simulationTicks += 1;
    if (this.playerTintUntil && this.metrics.simulationTicks >= this.playerTintUntil) {
      this.player.clearTint();
      this.playerTintUntil = 0;
    }
    const body = this.player.body;
    if (this.storageBlocked) {
      this.pendingEdges.clear();
      body.setVelocity(0, 0);
      return;
    }
    if (this.playerCombat.dead) {
      if (this.pendingEdges.delete('retry') && this.metrics.simulationTicks >= this.retryReadyTick) {
        this.retryEncounter();
        if (window.__nekaApp.currentScene !== 'Expedition') return;
      }
      this.pendingEdges.clear();
      body.setVelocity(0, 0);
      this.stepPhysics();
      return;
    }
    const grounded = body.blocked.down || body.touching.down;
    const combatActive = window.__nekaApp.session.snapshot()?.expedition?.phase === 'combat';
    const actionInput = {
      moveX, grounded, jumpAvailable: this.movement.observeGround(grounded),
      aimAngle: this.weapon.kind === 'ranged' ? this.currentAimAngle(moveX) : undefined,
      light: combatActive && this.pendingEdges.delete('light'),
      heavy: combatActive && this.pendingEdges.delete('heavy'),
      parry: this.pendingEdges.delete('parry'),
      dodge: this.pendingEdges.delete('dodge'),
      jump: this.pendingEdges.delete('jump'),
    };
    this.pendingEdges.delete('light');
    this.pendingEdges.delete('heavy');
    const action = this.actions.step(actionInput);
    this.lastAction = action;
    this.player.setFlipX(this.actions.facing < 0);
    body.setVelocityX(this.movement.velocity(body.velocity.x / UNIT, moveX, action) * UNIT);
    body.setDragX(0);
    if (action.jump) {
      body.setVelocityY(-JUMP_SPEED);
      this.movement.consumeJump();
      this.metrics.jumps += 1;
    }
    if (action.fireProjectile) this.spawnProjectile(action.aimAngle);
    this.stepPhysics();
    this.updateDropPickups();
    if (this.storageBlocked) return;
    if (combatActive) {
      this.updateEnemyApproach();
      this.resolveMeleeHit();
      if (this.storageBlocked) return;
      if (window.__nekaApp.session.snapshot()?.expedition?.phase === 'combat') {
        this.updateProjectiles();
        if (this.storageBlocked) return;
        if (window.__nekaApp.session.snapshot()?.expedition?.phase === 'combat') {
          const meleeAttacks = this.stepEnemies();
          const projectileAttacks = this.updateEnemyProjectiles();
          this.resolveIncomingAttacks([...meleeAttacks, ...projectileAttacks]);
        } else this.clearCombatProjectiles();
      } else this.clearCombatProjectiles();
    }
    this.drawEnemy();
    if (this.combatFeedbackUntil <= this.metrics.simulationTicks) this.playerFeedback.setVisible(false);
    if (this.pendingEdges.delete('interact')) {
      const result = window.__nekaApp.interact();
      if (result?.ok) return;
    }
  }

  stepPhysics() {
    this.worldTime += SIMULATION_STEP_MS;
    this.physics.world.update(this.worldTime, SIMULATION_STEP_MS);
    this.physics.world.postUpdate();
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
    if (!anchor) return;
    const crystal = DROP_SLOTS[slotId].materials.forestCrystal > 0;
    const color = crystal ? 0x78cfc1 : 0xc1a16b;
    const graphics = this.add.graphics().setDepth(11);
    graphics.fillStyle(color, 1).fillRect(anchor.x - 5, anchor.y - 16, 10, 10);
    graphics.lineStyle(1, 0x17201c, 1).strokeRect(anchor.x - 5, anchor.y - 16, 10, 10);
    const label = this.add.text(anchor.x, anchor.y - 18, crystal ? '林晶' : '铁屑', {
      color: crystal ? '#b5eee5' : '#e8d3a0', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '9px',
      backgroundColor: '#17201c', padding: { x: 3, y: 2 },
    }).setOrigin(0.5, 1).setDepth(12);
    this.dropSprites.set(slotId, { x: anchor.x, y: anchor.y - 11, graphics, label });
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
      this.showCombatFeedback(materials.forestCrystal ? '拾取 · 铁屑 + 林晶' : '拾取 · 铁屑', '#b5eee5');
    }
  }

  resourceSnapshot() {
    const run = window.__nekaApp.session.snapshot()?.expedition;
    const cooldowns = { ...(run?.resources?.cooldowns ?? {}), dodge: Math.max(0, this.actions.dodgeReadyAt - this.actions.tick) };
    return { guard: this.playerCombat.guard, focus: run?.resources?.focus ?? 0, cooldowns };
  }

  registerEnemyDefeat(enemy) {
    const enemyId = enemy.state.enemyId;
    const nextDefeated = new Set(this.defeatedEnemyIds).add(enemyId);
    const clearsRoom = nextDefeated.size === this.enemies.length;
    const result = window.__nekaApp.recordEnemyDefeat(enemy.dropSlotId, clearsRoom, this.resourceSnapshot());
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
    const open = phase === 'exit' && app.dropStatus().remaining === 0;
    this.exitArt.clear();
    this.exitLabel.setVisible(phase !== 'checkpoint');
    if (phase === 'checkpoint') return;
    this.exitArt.lineStyle(3, open ? 0x78cfc1 : 0x66756a, open ? 1 : 0.55).strokeRect(EXIT.x - 18, 384, 36, 64);
    if (open) this.exitArt.fillStyle(0x78cfc1, 0.16).fillRect(EXIT.x - 16, 386, 32, 60);
    this.exitLabel.setText(open ? (this.isNearExit() ? 'E · 通过出口' : '出口 →') : '出口 · 待清房／拾取');
  }

  updateEnemyApproach() {
    const targetX = this.player.body.center.x;
    if (!this.encounterStarted && !this.enemies.some(enemy => this.isEnemyEnabled(enemy) && enemy.combat.alive
      && Math.abs(targetX - enemy.state.x) <= 3.5 * UNIT)) return;
    this.encounterStarted = true;
    for (const enemy of this.enemies) {
      if (!this.isEnemyEnabled(enemy) || !enemy.combat.alive || enemy.state.phase !== 'approach') continue;
      const distance = targetX - enemy.state.x;
      const direction = Math.sign(distance) || enemy.state.direction;
      if (enemy.definition.lane === 'ranged') {
        enemy.state = { ...enemy.state, direction };
        continue;
      }
      const stopDistance = enemy.definition.attackRange * UNIT * 0.7;
      if (Math.abs(distance) > stopDistance) {
        const step = Math.min((enemy.definition.approachSpeed ?? 4.2) * UNIT / 60, Math.abs(distance) - stopDistance);
        enemy.state = { ...enemy.state, x: Math.max(enemy.minX, Math.min(enemy.maxX, enemy.state.x + direction * step)), direction };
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
    this.showCombatFeedback('盾卫与弩手加入 · 注意双路出手', '#f3d18d');
  }

  resolveMeleeHit() {
    const action = this.lastAction;
    if (this.weapon.kind !== 'melee' || !action?.active
      || !['light1', 'light2', 'heavy', 'air'].includes(action.kind)) return;
    const originX = this.player.body.center.x + action.direction * 22;
    const originY = this.player.y - 2;
    const range = (this.weapon.moves[action.kind]?.range ?? 1.8) * UNIT;
    for (const enemy of this.enemies) {
      if (!enemy.combat.alive) continue;
      const damage = getPlayerAttackDamage(enemy.typeId, this.weaponId, action.kind);
      if (damage === null) continue;
      const dx = enemy.state.x - originX;
      const dy = enemy.state.y - originY;
      const distance = Math.hypot(dx, dy);
      const angle = Math.atan2(Math.abs(dy), Math.max(0.001, dx * action.direction));
      if (dx * action.direction < 0 || distance > range || angle > 0.95) continue;
      this.applyEnemyHit(enemy, 'player-action:' + action.id, action.kind,
        (this.player.body.center.x - enemy.state.x) * enemy.state.direction >= 0);
      if (this.storageBlocked) return;
    }
  }

  applyEnemyHit(enemy, id, moveId, fromFront) {
    const damage = getPlayerAttackDamage(enemy.typeId, this.weaponId, moveId);
    const move = this.weapon.moves[moveId];
    const interruptTelegraph = enemy.definition.interruptOnTelegraphHit && enemy.state.phase === 'telegraph';
    const result = resolveEnemyHit(enemy.combat, { id, damage, shield: move.shield, shieldStaggerTicks: move.shieldStaggerTicks },
      { tick: this.metrics.simulationTicks, fromFront });
    if (result.outcome === 'killed' && !this.registerEnemyDefeat(enemy)) return 'save_failed';
    enemy.combat = result.state;
    if (result.outcome === 'blocked' || result.outcome === 'shield_broken') {
      this.openR3MixedPressure('disturbed');
      this.recordCombatEvent('enemy_shield', { enemyId: enemy.state.enemyId, attackId: id, outcome: result.outcome,
        health: enemy.combat.health, brokenUntil: enemy.combat.shieldBrokenUntil });
      this.showCombatFeedback(result.outcome === 'blocked' ? '正面格挡 · 重击或绕背' : '破盾 · 反击窗口',
        result.outcome === 'blocked' ? '#b8c8ce' : '#a8ead7');
      if (result.outcome === 'shield_broken') {
        const interrupted = interruptEnemyEncounter(enemy.state, { staggerTicks: move.shieldStaggerTicks });
        enemy.state = interrupted.state;
        if (interrupted.releasedSlot) this.releaseEnemySlot(enemy.state.enemyId);
      }
    }
    if (result.outcome === 'hit' || result.outcome === 'killed') {
      enemy.hitUntil = this.metrics.simulationTicks + 7;
      this.recordCombatEvent('enemy_hit', { enemyId: enemy.state.enemyId, attackId: id, damage, health: enemy.combat.health });
      this.showCombatFeedback(result.outcome === 'killed' ? '威胁清除' : '命中', '#f3d18d');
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
        this.actions.confirmParry();
        this.lastAction = this.actions.snapshot();
        const enemy = this.enemies.find(item => item.state.enemyId === attack.enemyId);
        if (enemy) {
          const interrupted = interruptEnemyEncounter(enemy.state);
          enemy.state = interrupted.state;
          if (interrupted.releasedSlot) this.releaseEnemySlot(attack.enemyId);
          if (enemy.typeId === 'thornlancer') this.openR3MixedPressure('parry');
        }
        this.recordCombatEvent('parry', { attackId: outcome.id, enemyId: attack.enemyId });
        this.showCombatFeedback('招架成功 · 敌人失衡', '#a8ead7');
      } else if (outcome.kind === 'hit' || outcome.kind === 'killed' || outcome.kind === 'fatal') {
        this.actions.hurt();
        this.lastAction = this.actions.snapshot();
        this.player.setTint(0xff7b68).setTintMode(Phaser.TintModes.FILL);
        this.playerTintUntil = this.metrics.simulationTicks + 8;
        this.recordCombatEvent('player_hit', { attackId: outcome.id, enemyId: attack.enemyId, damage: attack?.damage ?? 1, guard: this.playerCombat.guard });
        this.showCombatFeedback('护势 -' + (attack?.damage ?? 1), '#ffb19e');
        if (!this.sessionHitRecorded) {
          const saved = window.__nekaApp.session.commit(recordEncounterHit);
          this.sessionHitRecorded = saved.ok;
          if (!saved.ok) { window.__nekaApp.setStorageBlocked(); return; }
        }
        if (this.playerCombat.dead) {
          this.retryReadyTick = this.metrics.simulationTicks + 9;
          this.player.body.setVelocity(0, 0);
          this.downedOverlay.setVisible(true);
          this.downedText.setVisible(true);
          this.recordCombatEvent('player_downed', { attackId: outcome.id });
          const death = window.__nekaApp.session.commit(die);
          if (!death.ok) { window.__nekaApp.setStorageBlocked(); return; }
          this.deathCommitted = death.ok;
          this.reviveAllowed = death.ok && death.retry === true;
          this.downedText.setText(this.reviveAllowed ? '倒下\n按 R 快速复起' : '远征结束\n按 R 返回营地');
        }
      } else if (outcome.kind === 'dodged') {
        this.recordCombatEvent('dodge', { attackId: outcome.id, enemyId: attack.enemyId });
        this.showCombatFeedback('避开攻击', '#b8dfca');
      }
      if (outcome.kind !== 'parried') this.recordCombatEvent('player_attack_resolved', { attackId: outcome.id, enemyId: attack.enemyId, outcome: outcome.kind });
    }
  }

  isAttackInParryArc(attack) {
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
    for (const projectile of this.projectiles) projectile.graphics.destroy();
    this.projectiles.length = 0;
  }

  recordCombatEvent(type, details = {}) {
    this.combatEvents.push({ type, tick: this.metrics.simulationTicks, ...details });
    if (this.combatEvents.length > 16) this.combatEvents.shift();
  }

  showCombatFeedback(text, color) {
    this.playerFeedback.setText(text).setColor(color).setPosition(WIDTH / 2, 44).setVisible(true);
    this.combatFeedbackUntil = this.metrics.simulationTicks + 48;
  }

  drawEnemy() {
    const graphics = this.enemyArt;
    const warning = this.enemyWarning;
    graphics.clear();
    warning.clear();
    const phases = { approach: '逼近', telegraph: '预警', active: '出手', recovery: '收招', staggered: '失衡', dead: '清除' };
    for (const enemy of this.enemies) {
      const { state, combat, definition } = enemy;
      const label = this.enemyLabels.get(state.enemyId);
      const x = state.x;
      const y = state.y;
      const top = y - 25;
      if (!combat.alive) {
        label.setText(definition.name + ' · 清除').setPosition(x, top - 11);
        continue;
      }
      const facing = state.direction;
      const stride = state.phase === 'approach' && this.encounterStarted && this.metrics.simulationTicks % 12 < 6 ? 2 : 0;
      const bodyColor = this.metrics.simulationTicks < enemy.hitUntil ? 0xf4d4ae
        : definition.lane === 'ranged' ? 0x46605b : 0x543d39;
      graphics.fillStyle(0x332b28, 1).fillRect(x - 8, top + 6, 16, 22);
      graphics.fillStyle(bodyColor, 1).fillRect(x - 7, top + 9, 14, 15);
      graphics.fillStyle(0x75604e, 1).fillRect(x - 9, top + 7, 18, 5);
      graphics.fillStyle(0x806b56, 1).fillRect(x - 6, top, 12, 9);
      graphics.fillStyle(0xb85e4d, 1).fillRect(x + facing * 2 - 1, top + 4, 4, 2);
      graphics.fillStyle(0x302724, 1).fillRect(x - 7, top + 25, 5, 8 + stride);
      graphics.fillRect(x + 2, top + 25, 5, 8 - stride);
      if (enemy.typeId === 'thornlancer') {
        const tipX = x + facing * definition.attackRange * UNIT;
        graphics.fillStyle(0x9eab8b, 1).fillRect(Math.min(x + facing * 5, tipX), y - 1, Math.abs(tipX - (x + facing * 5)), 2);
        graphics.fillStyle(0xd0c08d, 1).fillRect(tipX - 2, y - 3, 4, 6);
      } else {
        graphics.fillStyle(definition.lane === 'ranged' ? 0xc2aa76 : 0x9a8061, 1)
          .fillRect(x + facing * 7, top + 15, facing * (definition.lane === 'ranged' ? 18 : 15), 3);
      }
      const shieldBroken = combat.shielded && this.metrics.simulationTicks < combat.shieldBrokenUntil;
      if (combat.shielded) {
        const shieldX = x + facing * 14 - 4;
        graphics.fillStyle(shieldBroken ? 0x565f58 : 0x788a80, 1);
        if (shieldBroken) {
          graphics.fillRect(shieldX, top + 8, 8, 8).fillRect(shieldX + facing * 3, top + 20, 8, 10);
        } else {
          graphics.fillRect(shieldX, top + 6, 8, 26);
          graphics.lineStyle(2, 0xd0ba83, 1).strokeRect(shieldX, top + 6, 8, 26);
        }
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
    this.actions = new PlayerActions(this.weapon);
    this.actions.dodgeReadyAt = run.resources.cooldowns.dodge ?? 0;
    this.movement = new PlayerMovement();
    this.lastAction = this.actions.snapshot();
    this.enemies = this.createEncounterEnemies();
    this.defeatedEnemyIds.clear();
    this.flowPhase = 'combat';
    this.r3MixedPressure = this.roomNumber !== 3;
    this.attackSlots = { melee: null, ranged: null };
    this.encounterStarted = false;
    for (const projectile of this.projectiles) projectile.graphics.destroy();
    this.projectiles.length = 0;
    for (const projectile of this.enemyProjectiles) projectile.graphics.destroy();
    this.enemyProjectiles.length = 0;
    this.pendingEdges.clear();
    this.player.setPosition(84, 420);
    this.player.body.reset(84, 420);
    this.player.clearTint();
    this.playerTintUntil = 0;
    this.playerFeedback.setVisible(false);
    this.combatFeedbackUntil = 0;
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
      this.attackArc.lineStyle(action.kind === 'heavy' ? 6 : 4, action.kind === 'heavy' ? 0xf0a86c : 0xe7d294, 0.9);
      this.attackArc.beginPath();
      this.attackArc.arc(x, y, range, action.direction > 0 ? -0.95 : 2.19, action.direction > 0 ? 0.95 : 4.09, false);
      this.attackArc.strokePath();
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
      let blocked = false;
      let hitEnemy = false;
      for (let step = 1; step <= steps; step += 1) {
        const x = projectile.x + dx * distance * step / steps;
        const y = projectile.y + dy * distance * step / steps;
        const tile = this.solid.getTileAtWorldXY(x, y);
        if (tile?.collides) { blocked = true; break; }
        const target = this.enemies.find(enemy => enemy.combat.alive
          && Math.abs(x - enemy.state.x) <= 12 && Math.abs(y - enemy.state.y) <= 18);
        if (target) { hitEnemy = target; projectile.x = x; projectile.y = y; break; }
      }
      if (blocked || hitEnemy) {
        if (hitEnemy) {
          const damage = getPlayerAttackDamage(hitEnemy.typeId, this.weaponId, projectile.moveId);
          if (damage !== null) this.applyEnemyHit(hitEnemy, projectile.attackId, projectile.moveId, dx * hitEnemy.state.direction <= 0);
          if (this.storageBlocked) return;
        }
        projectile.graphics.destroy();
        this.projectiles.splice(this.projectiles.indexOf(projectile), 1);
        if (window.__nekaApp.session.snapshot()?.expedition?.phase !== 'combat') return;
        continue;
      }
      projectile.x += dx * distance;
      projectile.y += dy * distance;
      projectile.ticks -= 1;
      projectile.graphics.clear().lineStyle(4, 0xffdd8a, 1)
        .beginPath().moveTo(projectile.x - dx * 7, projectile.y - dy * 7)
        .lineTo(projectile.x + dx * 7, projectile.y + dy * 7).strokePath();
      if (projectile.ticks <= 0 || projectile.x < 0 || projectile.x > WIDTH || projectile.y < 0 || projectile.y > HEIGHT) {
        projectile.graphics.destroy();
        this.projectiles.splice(this.projectiles.indexOf(projectile), 1);
      }
    }
  }

  resetAfterPause() {
    this.clock.reset();
    this.pendingEdges.clear();
    this.actions.clearInput();
    this.pointerAim = null;
    this.input.keyboard.resetKeys();
  }

  shutdown() {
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
    for (const projectile of this.projectiles) projectile.graphics.destroy();
    this.projectiles.length = 0;
    for (const projectile of this.enemyProjectiles) projectile.graphics.destroy();
    this.enemyProjectiles.length = 0;
  }
}
