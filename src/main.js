import { GameSession } from './application/game-session.js';
import { startExpedition, recoverExpedition, abandonExpedition } from './domain/expedition.js';
import { getLevelProgress } from './domain/progression.js';
import { BootScene } from './scenes/boot-scene.js';
import { CampScene } from './scenes/camp-scene.js';
import { ExpeditionScene } from './scenes/expedition-scene.js';
import { PauseScene } from './scenes/pause-scene.js';

const byId = id => document.getElementById(id);
const errorText = {
  corrupt_save: '存档内容无法识别，原始数据已保留。',
  unsupported_save_version: '存档版本暂不支持，原始数据已保留。',
  read_failed: '浏览器未能读取本机存档。',
  write_failed: '本机存储写入失败，本次状态没有采用。',
  asset_load_failed: '场景素材加载失败。存档未变更，请重试。',
};
let session;
try { session = new GameSession(window.localStorage); } catch { session = null; }

const app = {
  session: session ?? { snapshot: () => null, error: 'read_failed', reload: () => ({ ok: false, reason: 'read_failed' }), commit: () => ({ ok: false, reason: 'read_failed' }) },
  game: null,
  currentScene: 'Boot',
  ready: false,
  resourceError: false,
  pauseReason: null,
  setReady(value) { this.ready = value; this.render(); },
  showStorageError() { this.currentScene = 'Boot'; this.render(); },
  showResourceError() { this.resourceError = true; this.currentScene = 'Boot'; this.render(); },
  navigate(scene) {
    const current = this.game.scene.getScene(this.currentScene);
    this.currentScene = scene;
    if (current) current.scene.start(scene);
    else this.game.scene.start(scene);
    this.render();
  },
  resumeSavedRun() {
    const recovered = this.session.commit(recoverExpedition);
    if (!recovered.ok) { this.showStorageError(); return recovered; }
    this.navigate('Expedition');
    return recovered;
  },
  launch() {
    const selected = document.querySelector('input[name="weapon"]:checked')?.value ?? 'blade';
    const result = this.session.commit(save => startExpedition(save, { runId: 'run-' + crypto.randomUUID(), weaponId: selected }));
    if (result.ok) this.navigate('Expedition');
    this.render();
    return result;
  },
  isPaused() { return Boolean(this.game?.scene.isActive('Pause')); },
  pause(reason = 'manual') {
    if (this.currentScene !== 'Expedition' || this.isPaused()) return;
    this.pauseReason = reason;
    this.game.scene.getScene('Expedition')?.resetAfterPause();
    this.game.scene.pause('Expedition');
    this.game.scene.run('Pause');
    this.render();
  },
  resume(reason = 'manual') {
    if (!this.isPaused() || (reason === 'focus' && this.pauseReason !== 'focus')) return;
    this.pauseReason = null;
    this.game.scene.stop('Pause');
    this.game.scene.resume('Expedition');
    this.render();
  },
  abandon() {
    const runId = this.session.snapshot()?.expedition?.runId;
    if (!runId || !window.confirm('放弃本次远征？尚未带出的材料会按失败规则结算。')) return;
    const result = this.session.commit(save => abandonExpedition(save, runId));
    if (result.ok) this.navigate('Camp');
    this.render();
    return result;
  },
  retryRead() {
    if (this.resourceError) {
      this.resourceError = false;
      this.game.scene.getScene('Boot').scene.restart();
      return;
    }
    const result = this.session.reload();
    if (result.ok) {
      if (this.session.snapshot().expedition) this.resumeSavedRun();
      else this.navigate('Camp');
    }
    this.render();
  },
  render() {
    if (!document.body) return;
    const save = this.session.snapshot();
    const error = this.resourceError ? 'asset_load_failed' : this.session.error;
    const run = save?.expedition;
    const paused = Boolean(this.game?.scene.isActive('Pause'));
    const character = save?.profile.characters.wanderer;
    const progress = character && getLevelProgress(character);
    byId('save-label').textContent = this.resourceError ? '资源加载受阻' : error ? '存档读取受阻' : (save ? '本机存档已就绪' : '正在读取存档');
    byId('save-state').classList.toggle('is-error', Boolean(error));
    byId('save-error').hidden = !error;
    byId('save-error').querySelector('h2').textContent = this.resourceError ? '场景素材暂不可用' : '存档暂不可用';
    byId('error-message').textContent = errorText[error] ?? '本机存档不可用，请检查浏览器存储后重试。';
    byId('retry-button').textContent = this.resourceError ? '重新加载素材' : '重新读取';
    byId('camp-panel').hidden = Boolean(error) || this.currentScene !== 'Camp';
    byId('field-panel').hidden = Boolean(error) || this.currentScene !== 'Expedition' || paused;
    byId('pause-panel').hidden = Boolean(error) || !paused;
    byId('launch-button').disabled = Boolean(error || run);
    byId('continue-button').hidden = !run || this.currentScene !== 'Camp';
    byId('scene-kicker').textContent = this.currentScene === 'Expedition' ? '远征进行中' : '安全区域';
    byId('scene-title').textContent = this.currentScene === 'Expedition' ? '断碑外缘' : '守望营地';
    byId('run-phase').textContent = paused ? '已暂停' : run ? '第 ' + run.roomNumber + ' 房 · ' + run.phase : '待出征';
    byId('run-message').textContent = error ? '存档状态未改变。' : run ? '本趟进度已写入本机。' : '营火尚未熄灭。';
    byId('room-label').textContent = run ? '第 ' + run.roomNumber + ' 房' : '未出征';
    const weaponNames = { blade: '巡行刀', bow: '林弦弓' };
    byId('weapon-label').textContent = run ? weaponNames[run.weapon.weaponId] + ' · ' + ['I', 'II', 'III', 'IV'][run.weapon.stage - 1] : '—';
    byId('level-label').textContent = 'Lv.' + (progress?.level ?? 1);
    byId('experience-label').textContent = progress ? progress.currentLevelExperience + ' / ' + progress.nextLevelExperience : '0 / 100';
    byId('experience-bar').style.width = progress ? (progress.nextLevelExperience ? progress.currentLevelExperience / progress.nextLevelExperience * 100 : 100) + '%' : '0%';
    const resources = run?.resources ?? { guard: 2, focus: 0 };
    const expeditionScene = this.game?.scene.getScene('Expedition');
    const liveGuard = expeditionScene?.playerCombat && this.currentScene === 'Expedition'
      ? expeditionScene.playerCombat.guard : resources.guard;
    byId('guard-value').textContent = liveGuard + ' / 3';
    byId('guard-pips').replaceChildren(...[0, 1, 2].map(index => {
      const pip = document.createElement('i'); pip.className = index < liveGuard ? 'active' : ''; return pip;
    }));
    byId('revives-value').textContent = run ? String(run.revivesRemaining) : '—';
    byId('focus-value').textContent = Math.round(resources.focus) + ' / 100';
    byId('focus-bar').style.width = resources.focus + '%';
    const materials = save?.profile.materials ?? {};
    byId('iron-value').textContent = String(materials.ironScrap ?? 0);
    byId('crystal-value').textContent = String(materials.forestCrystal ?? 0);
    byId('core-value').textContent = String(materials.brokenTabletCore ?? 0);
    byId('quest-state').textContent = save?.profile.completedMainQuests.includes('outer-edge-survey') ? '调查已完成' : '未结束的巡守令';
    const bowUnlocked = save?.profile.unlockedStartingWeapons.includes('bow') ?? false;
    document.querySelector('input[name="weapon"][value="bow"]').disabled = !bowUnlocked || Boolean(run);
    document.querySelector('input[name="weapon"][value="blade"]').disabled = Boolean(run);
    if (window.__nekaFormal) window.__nekaFormal.ready = this.ready;
  },
};

window.__nekaApp = app;
window.__nekaFormal = {
  ready: false,
  phaserVersion: Phaser.VERSION,
  snapshot() {
    const save = app.session.snapshot();
    const expeditionScene = app.game?.scene.getScene('Expedition');
    const enemies = expeditionScene?.enemies?.map(enemy => ({
      id: enemy.state.enemyId, type: enemy.typeId, lane: enemy.definition.lane,
      x: enemy.state.x, y: enemy.state.y, phase: enemy.state.phase, phaseTick: enemy.state.phaseTick,
      direction: enemy.state.direction, attackId: enemy.state.attackId,
      health: enemy.combat.health, maxHealth: enemy.definition.health,
      shielded: enemy.combat.shielded, shieldBrokenUntil: enemy.combat.shieldBrokenUntil,
    })) ?? [];
    const primaryEnemy = enemies.find(enemy => enemy.id === 'pursuer-a');
    return {
      scene: app.currentScene,
      paused: Boolean(app.game?.scene.isActive('Pause')),
      phase: save?.expedition?.phase ?? 'camp',
      roomNumber: save?.expedition?.roomNumber ?? 0,
      weaponId: save?.expedition?.weapon?.weaponId ?? null,
      simulationTicks: expeditionScene?.metrics?.simulationTicks ?? 0,
      player: expeditionScene?.player ? {
        x: expeditionScene.player.x,
        y: expeditionScene.player.y,
        grounded: Boolean(expeditionScene.player.body.blocked.down || expeditionScene.player.body.touching.down),
      } : { x: 0, y: 0, grounded: false },
      combat: expeditionScene?.lastAction ?? { kind: 'idle', frame: 0, active: false },
      playerCombat: expeditionScene?.playerCombat ?? null,
      enemy: primaryEnemy ? { ...primaryEnemy, encounterStarted: expeditionScene.encounterStarted } : null,
      enemies,
      attackSlots: expeditionScene?.attackSlots ?? { melee: null, ranged: null },
      mixedPressureActive: expeditionScene?.r3MixedPressure ?? true,
      enemyProjectiles: expeditionScene?.enemyProjectiles?.map(({ enemyId, x, y, ticks }) => ({ enemyId, x, y, ticks })) ?? [],
      combatEvents: expeditionScene?.combatEvents ?? [],
      reviveCount: expeditionScene?.reviveCount ?? 0,
      revivesRemaining: save?.expedition?.revivesRemaining ?? null,
      playerTinted: Boolean(expeditionScene?.player?.isTinted),
      projectiles: expeditionScene?.projectiles?.map(({ x, y, angle, ticks }) => ({ x, y, angle, ticks })) ?? [],
      attackArcVisible: Boolean(expeditionScene?.attackArc?.visible),
      error: app.session.error,
    };
  },
};

byId('launch-button').addEventListener('click', () => app.launch());
byId('continue-button').addEventListener('click', () => app.resumeSavedRun());
byId('pause-button').addEventListener('click', () => app.pause());
byId('resume-button').addEventListener('click', () => app.resume());
byId('abandon-button').addEventListener('click', () => app.abandon());
byId('retry-button').addEventListener('click', () => app.retryRead());
document.addEventListener('keydown', event => {
  if (event.key === 'Enter' && event.target?.tagName !== 'BUTTON' && app.currentScene === 'Camp' && !app.session.error) app.launch();
});

app.render();
app.game = new Phaser.Game({
  type: Phaser.AUTO, parent: 'game', width: 1024, height: 576,
  backgroundColor: '#18322c', pixelArt: true, antialias: false, roundPixels: true, banner: false,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  physics: { default: 'arcade', arcade: { customUpdate: true, fixedStep: false, gravity: { x: 0, y: 768 }, debug: false } },
  scene: [BootScene, CampScene, ExpeditionScene, PauseScene],
});
byId('phaser-version').textContent = 'Phaser ' + Phaser.VERSION;
