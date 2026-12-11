import { FixedStepClock, SIMULATION_STEP_MS } from '../runtime/fixed-step.js';
import {
  allocateAttackSlots, createEnemyCombatState, createPlayerCombatState,
  resolveEnemyHit, resolvePlayerAttacks,
} from '../domain/combat-resolution.js';
import {
  createEnemyEncounter, defeatEnemyEncounter, getEnemyAttackRequest,
  getEnemyDefinition, getPlayerAttackDamage, interruptEnemyEncounter, stepEnemyEncounter,
} from '../domain/enemy-encounter.js';
import { die, recordEncounterHit } from '../domain/expedition.js';
import { PlayerActions } from '../domain/player-actions.js';
import { PlayerMovement } from '../domain/player-movement.js';
import { WEAPONS } from '../content/weapons/index.js';

const WIDTH = 1024;
const HEIGHT = 576;
const UNIT = 32;
const JUMP_SPEED = 12 * UNIT;
const GRAVITY = 24 * UNIT;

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
    const weaponId = run?.weapon?.weaponId ?? 'blade';
    this.weaponId = weaponId;
    this.weapon = WEAPONS[weaponId] ?? WEAPONS.blade;
    this.actions = new PlayerActions(this.weapon);
    this.movement = new PlayerMovement();
    this.playerCombat = createPlayerCombatState({ guard: run?.resources?.guard ?? 2, maxGuard: 3 });
    this.sessionHitRecorded = Boolean(run?.encounterWasHit);
    this.combatEvents = [];
    this.reviveCount = 0;
    this.attackSlots = { melee: null, ranged: null };
    this.enemyType = 'pursuer';
    this.enemyDefinition = getEnemyDefinition(this.enemyType);
    this.enemyStartX = 250;
    this.encounterStarted = false;
    this.enemyState = createEnemyEncounter('pursuer-a', this.enemyType, { x: this.enemyStartX, y: 454 });
    this.enemyCombat = createEnemyCombatState({ health: this.enemyDefinition.health });
    this.enemyProjectiles = [];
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

    this.player = this.physics.add.image(84, 420, 'hero').setDepth(12).setCollideWorldBounds(true);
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
    this.enemyLabel = this.add.text(0, 0, '', {
      color: '#f0d7bb', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '11px',
      backgroundColor: '#17201c', padding: { x: 5, y: 3 },
    }).setOrigin(0.5, 1).setDepth(15);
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
      if (event.code === 'Space') this.pendingEdges.add(this.playerCombat.dead ? 'retry' : 'jump');
      else if (event.code === 'KeyR' && this.playerCombat.dead) this.pendingEdges.add('retry');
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
    this.drawEnemy();
    window.__nekaApp.render();
  }

  drawHud() {
    const run = window.__nekaApp.session.snapshot()?.expedition;
    this.add.rectangle(WIDTH / 2, 18, WIDTH, 36, 0x0d1b17, 0.72).setDepth(15);
    this.add.text(24, 10, '读招 · 换位 · 出手', { color: '#e5e8d8', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '12px' }).setDepth(16);
    this.add.text(WIDTH - 28, 10, '断碑外缘 · 第 ' + (run?.roomNumber ?? 1) + ' 房', { color: '#e2d0a4', fontFamily: 'Microsoft YaHei, sans-serif', fontSize: '12px' }).setOrigin(1, 0).setDepth(16);
  }

  update(_time, delta) {
    const moveX = Number(this.keys.right.isDown || this.keys.rightArrow.isDown)
      - Number(this.keys.left.isDown || this.keys.leftArrow.isDown);
    const result = this.clock.advance(delta, () => this.tick(moveX));
    this.metrics.droppedMilliseconds += result.droppedMilliseconds;
    this.syncAttackArc();
    this.syncAimLine();
    window.__nekaApp.render();
  }

  tick(moveX) {
    this.metrics.simulationTicks += 1;
    if (this.playerTintUntil && this.metrics.simulationTicks >= this.playerTintUntil) {
      this.player.clearTint();
      this.playerTintUntil = 0;
    }
    const body = this.player.body;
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
    const actionInput = {
      moveX, grounded, jumpAvailable: this.movement.observeGround(grounded),
      aimAngle: this.weapon.kind === 'ranged' ? this.currentAimAngle(moveX) : undefined,
      light: this.pendingEdges.delete('light'),
      heavy: this.pendingEdges.delete('heavy'),
      parry: this.pendingEdges.delete('parry'),
      dodge: this.pendingEdges.delete('dodge'),
      jump: this.pendingEdges.delete('jump'),
    };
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
    this.updateEnemyApproach();
    this.resolveMeleeHit();
    this.updateProjectiles();
    this.stepEnemy();
    this.updateEnemyProjectiles();
    this.drawEnemy();
    if (this.combatFeedbackUntil <= this.metrics.simulationTicks) this.playerFeedback.setVisible(false);
  }

  stepPhysics() {
    this.worldTime += SIMULATION_STEP_MS;
    this.physics.world.update(this.worldTime, SIMULATION_STEP_MS);
    this.physics.world.postUpdate();
  }

  updateEnemyApproach() {
    if (!this.enemyCombat.alive || this.enemyState.phase !== 'approach') return;
    const targetX = this.player.body.center.x;
    let distance = targetX - this.enemyState.x;
    if (!this.encounterStarted && Math.abs(distance) > 3.5 * UNIT) return;
    this.encounterStarted = true;
    const direction = Math.sign(distance) || this.enemyState.direction;
    const stopDistance = this.enemyDefinition.attackRange * UNIT * 0.7;
    if (Math.abs(distance) > stopDistance) {
      const step = Math.min(4.2 * UNIT / 60, Math.abs(distance) - stopDistance);
      this.enemyState = { ...this.enemyState, x: this.enemyState.x + direction * step, direction };
    } else if (direction !== this.enemyState.direction) {
      this.enemyState = { ...this.enemyState, direction };
    }
  }

  resolveMeleeHit() {
    const action = this.lastAction;
    if (this.weapon.kind !== 'melee' || !action?.active || !this.enemyCombat.alive
      || !['light1', 'light2', 'heavy', 'air'].includes(action.kind)) return;
    const damage = getPlayerAttackDamage(this.enemyType, this.weaponId, action.kind);
    if (damage === null) return;
    const originX = this.player.body.center.x + action.direction * 22;
    const originY = this.player.y - 2;
    const dx = this.enemyState.x - originX;
    const dy = this.enemyState.y - originY;
    const distance = Math.hypot(dx, dy);
    const angle = Math.atan2(Math.abs(dy), Math.max(0.001, dx * action.direction));
    const range = (this.weapon.moves[action.kind]?.range ?? 1.8) * UNIT;
    if (dx * action.direction < 0 || distance > range || angle > 0.95) return;
    this.applyEnemyHit('player-action:' + action.id, damage);
  }

  applyEnemyHit(id, damage) {
    const result = resolveEnemyHit(this.enemyCombat, { id, damage }, { tick: this.metrics.simulationTicks });
    this.enemyCombat = result.state;
    if (result.outcome === 'hit' || result.outcome === 'killed') {
      this.enemyHitUntil = this.metrics.simulationTicks + 7;
      this.recordCombatEvent('enemy_hit', { attackId: id, damage, health: this.enemyCombat.health });
      this.showCombatFeedback(result.outcome === 'killed' ? '威胁清除' : '命中', '#f3d18d');
      if (result.outcome === 'killed') {
        const defeated = defeatEnemyEncounter(this.enemyState);
        this.enemyState = defeated.state;
        if (defeated.releasedSlot) this.releaseEnemySlot();
      }
    }
    return result.outcome;
  }

  stepEnemy() {
    if (!this.enemyCombat.alive) return;
    const dx = this.player.body.center.x - this.enemyState.x;
    const dy = this.player.body.center.y - this.enemyState.y;
    const inRange = this.encounterStarted && Math.abs(dx) <= this.enemyDefinition.attackRange * UNIT
      && Math.abs(dy) <= UNIT;
    const request = getEnemyAttackRequest(this.enemyState, { inRange });
    const allocation = allocateAttackSlots(this.attackSlots, request ? [request] : []);
    this.attackSlots = allocation.slots;
    const result = stepEnemyEncounter(this.enemyState, {
      inRange, slotGranted: allocation.granted.includes(this.enemyState.enemyId), targetX: this.player.body.center.x,
    });
    this.enemyState = result.state;
    if (result.events.attackEnded) this.recordCombatEvent('enemy_swing', { attackId: this.enemyState.attackId });
    if (result.events.releaseSlot) this.releaseEnemySlot();
    const attack = result.events.attack;
    if (!attack) return;
    if (attack.kind === 'projectile') {
      this.enemyProjectiles.push({
        ...attack, x: this.enemyState.x + attack.direction * 12, y: this.enemyState.y - 4,
        ticks: attack.lifetimeTicks, speed: attack.speed * UNIT,
        graphics: this.add.graphics().setDepth(17),
      });
      return;
    }
    const towardPlayer = Math.sign(this.player.body.center.x - this.enemyState.x) === attack.direction;
    const reachesPlayer = Math.abs(this.player.body.center.x - this.enemyState.x) <= this.enemyDefinition.attackRange * UNIT
      && Math.abs(this.player.body.center.y - this.enemyState.y) <= UNIT && towardPlayer;
    if (!reachesPlayer) return;
    this.resolveIncomingAttacks([attack]);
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
        const interrupted = interruptEnemyEncounter(this.enemyState);
        this.enemyState = interrupted.state;
        if (interrupted.releasedSlot) this.releaseEnemySlot();
        this.recordCombatEvent('parry', { attackId: outcome.id });
        this.showCombatFeedback('招架成功 · 敌人失衡', '#a8ead7');
      } else if (outcome.kind === 'hit' || outcome.kind === 'killed' || outcome.kind === 'fatal') {
        this.actions.hurt();
        this.lastAction = this.actions.snapshot();
        this.player.setTint(0xff7b68).setTintMode(Phaser.TintModes.FILL);
        this.playerTintUntil = this.metrics.simulationTicks + 8;
        this.recordCombatEvent('player_hit', { attackId: outcome.id, damage: attack?.damage ?? 1, guard: this.playerCombat.guard });
        this.showCombatFeedback('护势 -' + (attack?.damage ?? 1), '#ffb19e');
        if (!this.sessionHitRecorded) {
          const saved = window.__nekaApp.session.commit(recordEncounterHit);
          this.sessionHitRecorded = saved.ok;
        }
        if (this.playerCombat.dead) {
          this.retryReadyTick = this.metrics.simulationTicks + 9;
          this.player.body.setVelocity(0, 0);
          this.downedOverlay.setVisible(true);
          this.downedText.setVisible(true);
          this.recordCombatEvent('player_downed', { attackId: outcome.id });
          const death = window.__nekaApp.session.commit(die);
          this.deathCommitted = death.ok;
          this.reviveAllowed = death.ok && death.retry === true;
          this.downedText.setText(this.reviveAllowed ? '倒下\n按 R 快速复起' : '远征结束\n按 R 返回营地');
        }
      } else if (outcome.kind === 'dodged') {
        this.recordCombatEvent('dodge', { attackId: outcome.id });
        this.showCombatFeedback('避开攻击', '#b8dfca');
      }
    }
  }

  isAttackInParryArc(attack) {
    const directionToEnemy = Math.sign(this.enemyState.x - this.player.body.center.x);
    if (directionToEnemy !== this.lastAction?.direction) return false;
    const dx = this.enemyState.x - this.player.body.center.x;
    const dy = this.enemyState.y - this.player.body.center.y;
    return Math.hypot(dx, dy) <= 1.5 * UNIT + 6 && Math.sign(-dx) === attack.direction;
  }

  releaseEnemySlot() {
    this.attackSlots = allocateAttackSlots(this.attackSlots, [], [this.enemyState.enemyId]).slots;
  }

  updateEnemyProjectiles() {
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
        this.resolveIncomingAttacks([projectile]);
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
    const state = this.enemyState;
    const x = state.x;
    const y = state.y;
    graphics.clear();
    warning.clear();
    if (!this.enemyCombat.alive) {
      this.enemyLabel.setText('威胁已清除').setPosition(x, y - 40);
      return;
    }
    const facing = state.direction;
    const stride = state.phase === 'approach' && this.encounterStarted && this.metrics.simulationTicks % 12 < 6 ? 2 : 0;
    const top = y - 25;
    const bodyColor = this.metrics.simulationTicks < (this.enemyHitUntil ?? 0) ? 0xf4d4ae : 0x543d39;
    graphics.fillStyle(0x332b28, 1).fillRect(x - 8, top + 6, 16, 22);
    graphics.fillStyle(bodyColor, 1).fillRect(x - 7, top + 9, 14, 15);
    graphics.fillStyle(0x75604e, 1).fillRect(x - 9, top + 7, 18, 5);
    graphics.fillStyle(0x806b56, 1).fillRect(x - 6, top, 12, 9);
    graphics.fillStyle(0xb85e4d, 1).fillRect(x + facing * 2 - 1, top + 4, 4, 2);
    graphics.fillStyle(0x302724, 1).fillRect(x - 7, top + 25, 5, 8 + stride);
    graphics.fillRect(x + 2, top + 25, 5, 8 - stride);
    graphics.fillStyle(0x9a8061, 1).fillRect(x + facing * 7, top + 15, facing * 15, 3);
    for (let i = 0; i < this.enemyDefinition.health; i += 1) {
      graphics.fillStyle(i < this.enemyCombat.health ? 0xe7c184 : 0x4a4941, 1)
        .fillRect(x - 10 + i * 12, top - 8, 8, 3);
    }
    if (state.phase === 'telegraph') {
      const reach = this.enemyDefinition.attackRange * UNIT;
      warning.lineStyle(3, 0xe8785f, 0.9).beginPath().moveTo(x + facing * 8, y + 3)
        .lineTo(x + facing * reach, y + 3).strokePath();
      warning.lineStyle(2, 0xf5c18a, 0.9).strokeCircle(x + facing * reach, y + 3, 6);
    } else if (state.phase === 'active') {
      warning.lineStyle(4, 0xf3a276, 0.95).beginPath().moveTo(x, y + 4)
        .lineTo(x + facing * this.enemyDefinition.attackRange * UNIT, y + 4).strokePath();
    }
    const phases = { approach: '逼近', telegraph: '预警', active: '出手', recovery: '收招', staggered: '失衡' };
    this.enemyLabel.setText('追击者 ' + this.enemyCombat.health + ' · ' + phases[state.phase])
      .setPosition(x, top - 11);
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
    this.movement = new PlayerMovement();
    this.lastAction = this.actions.snapshot();
    this.enemyState = createEnemyEncounter('pursuer-a', this.enemyType, { x: this.enemyStartX, y: 454 });
    this.enemyCombat = createEnemyCombatState({ health: this.enemyDefinition.health });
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
    const damage = getPlayerAttackDamage(this.enemyType, this.weaponId, moveId);
    const origin = this.projectileOrigin();
    const offset = this.weapon.baseAttackRules.originOffset * UNIT;
    this.projectiles.push({
      x: origin.x + Math.cos(angle) * offset, y: origin.y + Math.sin(angle) * offset, angle,
      speed: move.speed * UNIT, ticks: move.lifetimeTicks, attackId: 'player-action:' + this.lastAction.id, damage,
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
        if (this.enemyCombat.alive && Math.abs(x - this.enemyState.x) <= 12 && Math.abs(y - this.enemyState.y) <= 18) {
          hitEnemy = true;
          projectile.x = x;
          projectile.y = y;
          break;
        }
      }
      if (blocked || hitEnemy) {
        if (hitEnemy && projectile.damage !== null) this.applyEnemyHit(projectile.attackId, projectile.damage);
        projectile.graphics.destroy();
        this.projectiles.splice(this.projectiles.indexOf(projectile), 1);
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
