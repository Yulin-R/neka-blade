import { FixedStepClock, SIMULATION_STEP_MS } from '../runtime/fixed-step.js';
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
    const weaponId = window.__nekaApp.session.snapshot()?.expedition?.weapon?.weaponId ?? 'blade';
    this.weapon = WEAPONS[weaponId] ?? WEAPONS.blade;
    this.actions = new PlayerActions(this.weapon);
    this.movement = new PlayerMovement();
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

    this.keys = this.input.keyboard.addKeys({
      left: 'A', leftArrow: 'LEFT', right: 'D', rightArrow: 'RIGHT',
      jump: 'SPACE', light: 'J', heavy: 'K', parry: 'Q', dodge: 'SHIFT', pause: 'P',
      aimUp: 'W', aimDown: 'S',
    });
    this.onKeydown = event => {
      if (event.repeat || !this.scene.isActive()) return;
      if (event.code === 'Space') this.pendingEdges.add('jump');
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
    const body = this.player.body;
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
    this.updateProjectiles();
    this.worldTime += SIMULATION_STEP_MS;
    this.physics.world.update(this.worldTime, SIMULATION_STEP_MS);
    this.physics.world.postUpdate();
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
    const origin = this.projectileOrigin();
    const offset = this.weapon.baseAttackRules.originOffset * UNIT;
    this.projectiles.push({
      x: origin.x + Math.cos(angle) * offset, y: origin.y + Math.sin(angle) * offset, angle,
      speed: move.speed * UNIT, ticks: move.lifetimeTicks,
      graphics: this.add.graphics().setDepth(17),
    });
  }

  updateProjectiles() {
    for (const projectile of [...this.projectiles]) {
      const dx = Math.cos(projectile.angle);
      const dy = Math.sin(projectile.angle);
      const distance = projectile.speed * SIMULATION_STEP_MS / 1000;
      let blocked = false;
      for (let travelled = 0; travelled <= distance; travelled += Math.min(4, distance - travelled) || 4) {
        const tile = this.solid.getTileAtWorldXY(projectile.x + dx * travelled, projectile.y + dy * travelled);
        if (tile?.collides) { blocked = true; break; }
      }
      if (blocked) {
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
  }
}
