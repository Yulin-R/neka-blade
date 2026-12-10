import { FixedStepClock, SIMULATION_STEP_MS } from '../runtime/fixed-step.js';

const WIDTH = 1024;
const HEIGHT = 576;

export class ExpeditionScene extends Phaser.Scene {
  constructor() { super('Expedition'); }

  create() {
    this.clock = new FixedStepClock();
    this.worldTime = 0;
    this.metrics = { droppedMilliseconds: 0, simulationTicks: 0, jumps: 0 };
    this.pendingEdges = new Set();
    this.facing = 1;
    this.attackTicks = 0;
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
    this.player.body.setSize(22, 50).setOffset(25, 12).setMaxVelocity(250, 700);
    this.physics.add.collider(this.player, this.solid);
    this.physics.add.collider(this.player, this.oneWay);
    this.physics.world.fixedStep = false;
    this.physics.world.timeScale = 1;
    this.physics.world.gravity.y = 900;
    this.physics.world.update(0, 0);
    this.physics.world.postUpdate();

    this.keys = this.input.keyboard.addKeys({
      left: 'A', leftArrow: 'LEFT', right: 'D', rightArrow: 'RIGHT',
      jump: 'SPACE', attack: 'J', pause: 'P',
    });
    this.onKeydown = event => {
      if (event.repeat || !this.scene.isActive()) return;
      if (event.code === 'Space') this.pendingEdges.add('jump');
      else if (event.key?.toLowerCase() === 'j') this.pendingEdges.add('attack');
      else if (event.key?.toLowerCase() === 'p') window.__nekaApp.pause();
    };
    window.addEventListener('keydown', this.onKeydown);
    this.drawHud();
    this.attackArc = this.add.graphics().setDepth(18).setVisible(false);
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
    window.__nekaApp.render();
  }

  tick(moveX) {
    this.metrics.simulationTicks += 1;
    const jump = this.pendingEdges.delete('jump');
    const attack = this.pendingEdges.delete('attack');
    const body = this.player.body;
    if (moveX) this.facing = Math.sign(moveX);
    body.setVelocityX(moveX * 220);
    body.setDragX(moveX === 0 ? 1800 : 0);
    if (jump && (body.blocked.down || body.touching.down)) {
      body.setVelocityY(-390);
      this.metrics.jumps += 1;
    }
    if (attack) this.attackTicks = 9;
    else if (this.attackTicks > 0) this.attackTicks -= 1;
    this.worldTime += SIMULATION_STEP_MS;
    this.physics.world.update(this.worldTime, SIMULATION_STEP_MS);
    this.physics.world.postUpdate();
  }

  syncAttackArc() {
    this.attackArc.clear();
    this.attackArc.setVisible(this.attackTicks > 0);
    if (this.attackTicks <= 0) return;
    const x = this.player.x + this.facing * 22;
    const y = this.player.y - 2;
    this.attackArc.lineStyle(4, 0xe7d294, Math.min(1, this.attackTicks / 5));
    this.attackArc.beginPath();
    this.attackArc.arc(x, y, 26, this.facing > 0 ? -1.05 : 2.1, this.facing > 0 ? 1.05 : 4.2, false);
    this.attackArc.strokePath();
  }

  resetAfterPause() {
    this.clock.reset();
    this.pendingEdges.clear();
    this.input.keyboard.resetKeys();
  }

  shutdown() {
    window.removeEventListener('keydown', this.onKeydown);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('focus', this.onFocus);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.events.off(Phaser.Scenes.Events.PAUSE, this.resetAfterPause, this);
    this.events.off(Phaser.Scenes.Events.RESUME, this.resetAfterPause, this);
    this.pendingEdges.clear();
  }
}
