import { FixedStepClock, SIMULATION_STEP_MS } from "./simulation.js";

const WIDTH = 960;
const HEIGHT = 540;
const START = { x: 210, y: 430 };
const TARGET = { x: 380, y: 460 };
const pauseReasons = new Set();
const clock = new FixedStepClock();
let activeScene = null;
let game;
let sceneCreates = 0;
let globalListenerCount = 0;

class ProbeScene extends Phaser.Scene {
  constructor() { super("Probe"); }

  create() {
    activeScene = this;
    sceneCreates += 1;
    this.resetState();
    this.drawBackdrop();
    this.createWorld();
    this.createActors();
    this.createInput();
    this.physics.world.fixedStep = false;
    this.physics.world.timeScale = 1;
    this.physics.world.gravity.y = 900;
    this.worldTime = 0;
    this.worldStepCount = 0;
    this.onWorldStep = () => { this.worldStepCount += 1; };
    this.arcadeWorld = this.physics.world;
    this.arcadeWorld.on(Phaser.Physics.Arcade.Events.WORLD_STEP, this.onWorldStep);
    this.onRateCheck = () => this.runRenderRateCheck();
    document.getElementById("run-rate-check").addEventListener("click", this.onRateCheck);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);
    this.updateReadout();
    document.getElementById("phaser-version").textContent = "PHASER " + Phaser.VERSION;
    window.__phaserProbe.ready = true;
  }

  resetState() {
    clock.reset();
    this.pendingEdges = new Set();
    this.attack = null;
    this.nextAttackId = 0;
    this.hitStopRemaining = 0;
    this.facing = 1;
    this.targetHealth = 1;
    this.enemyAttackActive = false;
    this.jumpCount = 0;
    this.platformLandings = 0;
    this.wasGrounded = false;
    this.showOverlays = true;
    this.metrics = { droppedMilliseconds: 0, hitStopTicks: 0, playerHits: 0, receivedHits: 0, simulationTicks: 0 };
    this.lastFrameDelta = 0;
    this.nextFrameAfterResume = false;
  }

  drawBackdrop() {
    const art = this.add.graphics();
    art.fillGradientStyle(0x17251f, 0x17251f, 0x26352a, 0x26352a, 1);
    art.fillRect(0, 0, WIDTH, HEIGHT);
    art.fillStyle(0x26362c, 1);
    for (const [x, y, w, h] of [[52, 218, 130, 210], [220, 258, 102, 168], [650, 208, 156, 220], [826, 260, 90, 166]]) art.fillRect(x, y, w, h);
    art.fillStyle(0x3d503d, 1);
    for (const [x, y, w] of [[94, 190, 126], [258, 236, 106], [694, 184, 152], [845, 238, 98]]) {
      art.fillRect(x, y, w, 25);
      art.fillRect(x + 12, y - 12, w - 24, 12);
    }
    art.fillStyle(0x78855b, 1);
    for (const [x, y] of [[78, 284], [730, 326], [865, 264], [558, 248]]) art.fillRect(x, y, 6, 6);
    this.add.text(28, 22, "WARDEN RUINS  /  ARCADE PHYSICS", { color: "#c8d8bd", fontFamily: "Consolas, monospace", fontSize: "13px" });
    this.add.text(28, 44, "训练场：移动与读招测试", { color: "#91a18d", fontFamily: "Microsoft YaHei, sans-serif", fontSize: "13px" });
    this.add.rectangle(WIDTH / 2, 510, WIDTH, 60, 0x384539).setDepth(1);
    for (let x = 0; x < WIDTH; x += 32) {
      this.add.rectangle(x + 16, 482, 30, 3, x % 64 === 0 ? 0x91a06b : 0x75885f).setDepth(2);
      this.add.rectangle(x + 16, 510, 30, 2, 0x27332b).setDepth(2);
    }
    this.add.rectangle(210, 394, 128, 16, 0x8a9a70).setDepth(3);
    this.add.rectangle(210, 401, 128, 3, 0xd0cf91).setDepth(3);
    this.add.rectangle(610, 368, 142, 16, 0x687e61).setDepth(3);
    this.add.rectangle(610, 375, 142, 3, 0xb7bb7c).setDepth(3);
  }

  createWorld() {
    this.ground = this.add.rectangle(WIDTH / 2, 510, WIDTH, 60, 0x384539, 0);
    this.physics.add.existing(this.ground, true);
    this.platforms = [this.add.rectangle(210, 394, 128, 16, 0x8a9a70, 0), this.add.rectangle(610, 368, 142, 16, 0x687e61, 0)];
    for (const platform of this.platforms) this.physics.add.existing(platform, true);
  }

  createActors() {
    this.actor = this.add.rectangle(START.x, START.y, 24, 40, 0x83ad74).setDepth(10);
    this.actorVisor = this.add.rectangle(START.x + 4, START.y - 7, 14, 3, 0xe3d99b).setDepth(11);
    this.physics.add.existing(this.actor);
    this.actor.body.setSize(24, 40).setCollideWorldBounds(true).setMaxVelocity(220, 700);
    this.physics.add.collider(this.actor, this.ground);
    for (const platform of this.platforms) this.physics.add.collider(this.actor, platform, this.onPlatformLanding, this.canLandOnPlatform, this);

    this.target = this.add.rectangle(TARGET.x, TARGET.y, 30, 40, 0xb38a60).setDepth(10);
    this.targetMark = this.add.rectangle(TARGET.x, TARGET.y - 9, 10, 4, 0xd8bd81).setDepth(11);
    this.physics.add.existing(this.target, true);
    this.target.body.setSize(30, 40);
    this.attackLabel = this.add.text(TARGET.x, TARGET.y - 54, "TRAINING TARGET", { color: "#d3c09a", fontFamily: "Consolas, monospace", fontSize: "11px" }).setOrigin(0.5).setDepth(12);
    this.debugShapes = this.add.graphics().setDepth(20);
  }

  createInput() {
    const key = Phaser.Input.Keyboard.KeyCodes;
    this.keys = this.input.keyboard.addKeys({ left: key.A, right: key.D, leftArrow: key.LEFT, rightArrow: key.RIGHT, jump: key.SPACE, attack: key.J, pause: key.P, reset: key.R });
  }

  onShutdown() {
    this.arcadeWorld.off(Phaser.Physics.Arcade.Events.WORLD_STEP, this.onWorldStep);
    document.getElementById("run-rate-check").removeEventListener("click", this.onRateCheck);
    if (activeScene === this) activeScene = null;
  }

  canLandOnPlatform(actor, platform) {
    return actor.body.velocity.y >= 0 && actor.body.prev.y + actor.body.height <= platform.body.top + 1;
  }

  onPlatformLanding(actor) {
    if (actor.body.blocked.down && !this.wasGrounded) this.platformLandings += 1;
    this.wasGrounded = actor.body.blocked.down;
  }

  readInput() {
    const justPressed = (name) => Phaser.Input.Keyboard.JustDown(this.keys[name]);
    if (justPressed("jump")) this.pendingEdges.add("jump");
    if (justPressed("attack")) this.pendingEdges.add("attack");
    if (justPressed("pause")) togglePauseReason("manual", !pauseReasons.has("manual"));
    if (justPressed("reset")) this.resetProbe();
    return this.heldInput();
  }

  heldInput() {
    return { moveX: Number(this.keys.right.isDown || this.keys.rightArrow.isDown) - Number(this.keys.left.isDown || this.keys.leftArrow.isDown) };
  }

  update(_time, delta) {
    const held = this.readInput();
    if (pauseReasons.size === 0 && !this.nextFrameAfterResume) {
      this.advanceFrame(delta, () => this.tickInput(held));
    } else if (pauseReasons.size === 0) {
      this.nextFrameAfterResume = false;
      this.pendingEdges.clear();
    }
    this.actorVisor.setPosition(this.actor.x + this.facing * 4, this.actor.y - 7);
    this.drawDebugShapes();
    this.updateReadout();
  }

  takeEdge(name) {
    const pressed = this.pendingEdges.has(name);
    this.pendingEdges.delete(name);
    return pressed;
  }

  tickInput(held) {
    const duringHitStop = this.hitStopRemaining > 0;
    return {
      ...held,
      jumpPressed: duringHitStop ? false : this.takeEdge("jump"),
      attackPressed: duringHitStop ? false : this.takeEdge("attack"),
    };
  }

  advanceFrame(delta, inputForTick) {
    this.lastFrameDelta = delta;
    if (pauseReasons.size > 0) return { steps: 0, droppedMilliseconds: 0 };
    if (this.nextFrameAfterResume) {
      this.nextFrameAfterResume = false;
      clock.reset();
      return { steps: 0, droppedMilliseconds: 0 };
    }
    const result = clock.advance(delta, () => this.simulateTick(inputForTick()));
    this.metrics.droppedMilliseconds += result.droppedMilliseconds;
    return result;
  }

  simulateTick(input, enemyAttack = false) {
    this.metrics.simulationTicks += 1;
    this.enemyAttackActive = enemyAttack;
    if (this.hitStopRemaining > 0) {
      this.hitStopRemaining -= 1;
      this.metrics.hitStopTicks += 1;
      this.enemyAttackActive = false;
      return;
    }

    const body = this.actor.body;
    if (input.moveX) this.facing = Math.sign(input.moveX);
    body.setVelocityX(input.moveX * 132);
    body.setDragX(input.moveX === 0 ? 1800 : 0);
    if (input.jumpPressed && (body.blocked.down || body.touching.down)) {
      body.setVelocityY(-430);
      this.jumpCount += 1;
    }
    if (input.attackPressed && !this.attack) {
      this.nextAttackId += 1;
      this.attack = { frame: 0, id: this.nextAttackId, hitTargets: new Set() };
    }
    if (this.attack) this.attack.frame += 1;
    this.worldTime += SIMULATION_STEP_MS;
    this.physics.world.update(this.worldTime, SIMULATION_STEP_MS);
    this.physics.world.postUpdate();
    this.wasGrounded = body.blocked.down;

    if (this.attack && this.attack.frame >= 2 && this.attack.frame <= 5 && this.targetHealth > 0) {
      if (overlaps(this.attackHitbox(), this.hurtbox(this.target)) && !this.attack.hitTargets.has(this.target)) {
        this.attack.hitTargets.add(this.target);
        this.targetHealth -= 1;
        this.metrics.playerHits += 1;
        this.attackLabel.setText("命中 · 攻击 #" + this.attack.id);
        this.hitStopRemaining = 2;
      }
    }
    // Resolve the player's hit first; a defeated target cannot finish its attack this tick.
    if (enemyAttack && this.targetHealth > 0 && overlaps(this.enemyHitbox(), this.hurtbox(this.actor))) this.metrics.receivedHits += 1;
    if (this.attack && this.attack.frame >= 8) this.attack = null;
    this.target.setVisible(this.targetHealth > 0);
    this.targetMark.setVisible(this.targetHealth > 0);
  }

  hurtbox(gameObject) {
    const body = gameObject.body;
    const insetX = gameObject === this.actor ? 3 : 2;
    const insetY = gameObject === this.actor ? 4 : 2;
    return { x: body.x + insetX, y: body.y + insetY, width: body.width - insetX * 2, height: body.height - insetY * 2 };
  }

  attackHitbox() {
    const center = this.actor.body.center;
    return { x: this.facing > 0 ? center.x + 10 : center.x - 66, y: center.y - 14, width: 56, height: 28 };
  }

  enemyHitbox() {
    const center = this.target.body.center;
    return { x: center.x - 64, y: center.y - 15, width: 56, height: 30 };
  }

  drawDebugShapes() {
    const graphics = this.debugShapes;
    graphics.clear();
    if (!this.showOverlays) return;
    const draw = (box, color, width = 1) => graphics.lineStyle(width, color, 0.96).strokeRect(box.x, box.y, box.width, box.height);
    draw(getBodyRect(this.actor.body), 0x6f96dc);
    draw(this.hurtbox(this.actor), 0x6ee0b8);
    if (this.targetHealth > 0) {
      draw(getBodyRect(this.target.body), 0x8a90df);
      draw(this.hurtbox(this.target), 0xe4a17e);
    }
    if (this.attack && this.attack.frame >= 2 && this.attack.frame <= 5 && this.targetHealth > 0) draw(this.attackHitbox(), 0xe8dd84, 2);
    if (this.enemyAttackActive) draw(this.enemyHitbox(), 0xe57667, 2);
  }

  resetProbe() {
    this.resetState();
    this.worldStepCount = 0;
    this.worldTime = 0;
    this.actor.body.reset(START.x, START.y);
    this.targetHealth = 1;
    this.target.setVisible(true);
    this.targetMark.setVisible(true);
    this.attackLabel.setText("TRAINING TARGET");
    this.physics.world.gravity.y = 900;
  }

  runTickScenario(renderHz, targetHealth, enemyAttackTick = -1) {
    this.resetProbe();
    this.targetHealth = targetHealth;
    const replayClock = new FixedStepClock();
    let tick = 0;
    for (let frame = 0; frame < renderHz * 3; frame += 1) {
      replayClock.advance(1000 / renderHz, () => {
        const current = tick++;
        this.simulateTick({ moveX: current >= 67 && current < 114 ? 1 : 0, jumpPressed: current === 20, attackPressed: current === 145 }, current === enemyAttackTick);
      });
    }
    const result = this.getMetrics();
    this.resetProbe();
    return result;
  }

  runDeterminismScenario(renderHz) {
    if (![30, 60, 120].includes(renderHz)) throw new RangeError("renderHz must be 30, 60, or 120");
    if (pauseReasons.size) throw new Error("Resume the probe before running the rate check.");
    return {
      oneHitPerSwing: this.runTickScenario(renderHz, 3),
      sameTickKill: this.runTickScenario(renderHz, 1, 146),
    };
  }

  runHitboxBoundaryChecks() {
    this.actor.body.reset(TARGET.x - 40, TARGET.y);
    const targetBody = getBodyRect(this.target.body);
    const targetHurtbox = this.hurtbox(this.target);
    const bodyOnlyEdge = { x: targetBody.x - 5, y: targetBody.y + 10, width: 6, height: 8 };
    const attack = this.attackHitbox();
    const result = {
      entityBodyEdgeOnly: overlaps(bodyOnlyEdge, targetBody) && !overlaps(bodyOnlyEdge, targetHurtbox),
      attackHitsEntityBody: overlaps(attack, targetBody),
      attackHitsHurtbox: overlaps(attack, targetHurtbox),
    };
    this.resetProbe();
    return result;
  }

  prepareHitboxScreenshot() {
    this.resetProbe();
    this.actor.body.reset(310, TARGET.y);
    this.attack = { frame: 3, id: 1, hitTargets: new Set() };
    this.drawDebugShapes();
    this.updateReadout();
  }

  setHitStopTicksForTest(ticks) {
    if (!Number.isInteger(ticks) || ticks < 0) throw new RangeError("Hit Stop ticks must be a non-negative integer");
    this.hitStopRemaining = ticks;
  }

  runRenderRateCheck() {
    const results = [30, 60, 120].map((rate) => this.runDeterminismScenario(rate));
    const baseline = results[0];
    const passed = results.every((result) => JSON.stringify(result) === JSON.stringify(baseline))
      && baseline.oneHitPerSwing.playerHits === 1
      && baseline.oneHitPerSwing.attackCount === 1
      && baseline.oneHitPerSwing.targetHealth === 2
      && baseline.sameTickKill.playerHits === 1
      && baseline.sameTickKill.targetHealth === 0
      && baseline.sameTickKill.receivedHits === 0
      && baseline.sameTickKill.physicsSteps + baseline.sameTickKill.hitStopTicks === baseline.sameTickKill.simulationTicks
      && baseline.sameTickKill.platformLandings > 0
      && baseline.sameTickKill.jumpCount === 1;
    const output = document.getElementById("test-result");
    output.dataset.state = passed ? "pass" : "fail";
    output.textContent = passed ? "通过：同 tick 输入结果一致，停顿结束且同帧击杀取消敌招。" : "失败：检查固定步进、命中优先级或平台碰撞。";
    return { passed, renderRates: [30, 60, 120], results };
  }

  getMetrics() {
    const body = this.actor.body;
    return { attackCount: this.nextAttackId, grounded: Boolean(body.blocked.down || body.touching.down), hitStopRemaining: this.hitStopRemaining, hitStopTicks: this.metrics.hitStopTicks, jumpCount: this.jumpCount, platformLandings: this.platformLandings, playerHits: this.metrics.playerHits, playerPosition: { x: round(body.center.x), y: round(body.center.y) }, physicsSteps: this.worldStepCount, receivedHits: this.metrics.receivedHits, simulationTicks: this.metrics.simulationTicks, targetHealth: this.targetHealth };
  }

  updateReadout() {
    const metrics = this.getMetrics();
    const paused = pauseReasons.size > 0;
    document.getElementById("run-state").textContent = paused ? "已暂停" : "运行中";
    document.querySelector(".live-state").classList.toggle("is-paused", paused);
    document.getElementById("simulation-ticks").textContent = String(metrics.simulationTicks);
    document.getElementById("physics-steps").textContent = String(metrics.physicsSteps);
    document.getElementById("frame-delta").textContent = this.lastFrameDelta.toFixed(1) + " ms";
    document.getElementById("dropped-time").textContent = this.metrics.droppedMilliseconds.toFixed(1) + " ms";
    document.getElementById("player-position").textContent = metrics.playerPosition.x + ", " + metrics.playerPosition.y + (metrics.grounded ? " · 落地" : "");
    document.getElementById("dummy-hits").textContent = String(metrics.playerHits);
    document.getElementById("received-hits").textContent = String(metrics.receivedHits);
  }
}

function overlaps(a, b) { return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y; }
function getBodyRect(body) { return { x: body.x, y: body.y, width: body.width, height: body.height }; }
function round(value) { return Math.round(value * 100) / 100; }

function togglePauseReason(reason, active) {
  const wasPaused = pauseReasons.size > 0;
  if (active) pauseReasons.add(reason);
  else pauseReasons.delete(reason);
  const isPaused = pauseReasons.size > 0;
  if (wasPaused === isPaused) return;
  clock.reset();
  activeScene?.input?.keyboard?.resetKeys();
  if (activeScene) {
    activeScene.pendingEdges.clear();
    activeScene.nextFrameAfterResume = !isPaused;
  }
}

function registerGlobalListener(target, event, callback) {
  target.addEventListener(event, callback);
  globalListenerCount += 1;
}

function resetKeyboardAndPause(reason) {
  activeScene?.input?.keyboard?.resetKeys();
  togglePauseReason(reason, true);
}

registerGlobalListener(window, "blur", () => resetKeyboardAndPause("blur"));
registerGlobalListener(window, "focus", () => togglePauseReason("blur", false));
registerGlobalListener(document, "visibilitychange", () => {
  if (document.visibilityState === "visible") togglePauseReason("visibility", false);
  else resetKeyboardAndPause("visibility");
});

game = new Phaser.Game({
  type: Phaser.AUTO, parent: "game", width: WIDTH, height: HEIGHT, backgroundColor: "#17251f",
  pixelArt: true, antialias: false, roundPixels: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  physics: { default: "arcade", arcade: { customUpdate: true, fixedStep: false, gravity: { x: 0, y: 900 }, debug: true, debugShowVelocity: false, debugBodyColor: 0x6992df, debugStaticBodyColor: 0x6992df } },
  scene: ProbeScene,
});

window.__phaserProbe = {
  getMetrics: () => activeScene?.getMetrics() ?? null,
  getRuntime: () => ({ globalListeners: globalListenerCount, paused: pauseReasons.size > 0, sceneCreates, worldStepListeners: activeScene?.physics?.world?.listenerCount(Phaser.Physics.Arcade.Events.WORLD_STEP) ?? 0 }),
  ready: false,
  restartScene: () => {
    const scene = game.scene.getScene("Probe");
    scene.scene.restart();
  },
  runDeterminismScenario: (renderHz) => activeScene.runDeterminismScenario(renderHz),
  runHitboxBoundaryChecks: () => activeScene.runHitboxBoundaryChecks(),
  runRenderRateScenarios: () => activeScene.runRenderRateCheck(),
  prepareHitboxScreenshot: () => activeScene.prepareHitboxScreenshot(),
  setHitStopTicksForTest: (ticks) => activeScene.setHitStopTicksForTest(ticks),
  setPause: (reason, active) => togglePauseReason(reason, active),
  simulateRenderDelta: (milliseconds) => activeScene.advanceFrame(milliseconds, () => activeScene.tickInput({ moveX: 0 })),
  version: Phaser.VERSION,
};
