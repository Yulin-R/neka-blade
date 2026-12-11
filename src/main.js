import { GameSession } from './application/game-session.js';
import {
  startExpedition, recoverExpedition, abandonExpedition, advanceRoom, chooseCheckpoint,
  DROP_SLOTS, defeatBoss, finishVictory, prepareRewardOffers, recordDropPickup, recordDropSpawn, recordRoomClear,
  resolveRoomReward as resolveRoomRewardChoice,
} from './domain/expedition.js';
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
  dropStatus() {
    const run = this.session.snapshot()?.expedition;
    if (!run) return { spawned: [], claimed: [], remaining: 0 };
    const spawned = run.spawnedDropSlots.filter(id => DROP_SLOTS[id]?.roomNumber === run.roomNumber);
    const claimed = spawned.filter(id => run.claimedDropSlots.includes(id));
    return { spawned, claimed, remaining: spawned.length - claimed.length };
  },
  setStorageBlocked() {
    const scene = this.game?.scene.getScene('Expedition');
    if (scene) scene.storageBlocked = true;
    this.render();
  },
  recordEnemyDefeat(slotId, clearsRoom, resources) {
    const result = this.session.commit(save => {
      let next = save;
      if (!save.expedition?.spawnedDropSlots.includes(slotId)) {
        const spawned = recordDropSpawn(next, slotId);
        if (!spawned.ok) return spawned;
        next = spawned.save;
      }
      return clearsRoom ? recordRoomClear(next, resources) : { ok: true, save: next };
    });
    if (!result.ok) this.setStorageBlocked();
    else this.render();
    return result;
  },
  pickupDrop(slotId) {
    const result = this.session.commit(save => recordDropPickup(save, slotId));
    if (!result.ok) this.setStorageBlocked();
    else this.render();
    return result;
  },
  prepareRoomReward() {
    const run = this.session.snapshot()?.expedition;
    if (run?.phase !== 'reward' || !run.reward) return { ok: false, reason: 'reward_unavailable' };
    if (run.reward.kind === 'draw') return { ok: true, offers: run.reward.offers };
    const result = this.session.commit(save => prepareRewardOffers(save));
    if (!result.ok) this.setStorageBlocked();
    else this.render();
    return result;
  },
  resolveRoomReward(kind, candidateIndex) {
    const result = this.session.commit(save => resolveRoomRewardChoice(save, { kind, candidateIndex }));
    if (!result.ok) this.setStorageBlocked();
    else this.render();
    return result;
  },
  advanceRoom() {
    const run = this.session.snapshot()?.expedition;
    if (run?.phase !== 'exit') return { ok: false, reason: 'exit_locked' };
    if (this.dropStatus().remaining > 0) return { ok: false, reason: 'unclaimed_room_drops' };
    const scene = this.game?.scene.getScene('Expedition');
    if (!scene?.isNearExit()) return { ok: false, reason: 'exit_out_of_reach' };
    const result = this.session.commit(save => advanceRoom(save, scene?.resourceSnapshot()));
    if (!result.ok) this.setStorageBlocked();
    else this.navigate('Expedition');
    return result;
  },
  withdraw() {
    if (this.session.snapshot()?.expedition?.phase !== 'checkpoint') return { ok: false, reason: 'not_at_checkpoint' };
    const result = this.session.commit(save => chooseCheckpoint(save, 'withdraw'));
    if (!result.ok) this.setStorageBlocked();
    else this.navigate('Camp');
    return result;
  },
  challengeBoss() {
    const result = this.session.commit(save => chooseCheckpoint(save, 'continue'));
    if (!result.ok) this.setStorageBlocked();
    else this.navigate('Expedition');
    return result;
  },
  recordBossDefeat(resources) {
    const result = this.session.commit(save => defeatBoss(save, resources));
    if (!result.ok) this.setStorageBlocked();
    else this.render();
    return result;
  },
  finishVictory() {
    if (this.session.snapshot()?.expedition?.phase !== 'boss-loot') return { ok: false, reason: 'boss_not_defeated' };
    if (!this.game?.scene.getScene('Expedition')?.isNearExit()) return { ok: false, reason: 'exit_out_of_reach' };
    const result = this.session.commit(finishVictory);
    if (!result.ok) { if (result.reason !== 'boss_core_unclaimed') this.setStorageBlocked(); }
    else this.navigate('Camp');
    return result;
  },
  interact() {
    const phase = this.session.snapshot()?.expedition?.phase;
    if (phase === 'exit') return this.advanceRoom();
    if (phase === 'checkpoint') return this.withdraw();
    if (phase === 'boss-loot') return this.finishVictory();
    return { ok: false, reason: 'no_interaction' };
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
    byId('scene-title').textContent = this.currentScene !== 'Expedition' ? '守望营地'
      : run?.phase === 'checkpoint' ? '整备节点' : run?.roomNumber === 4 ? '断碑守卫' : '断碑外缘';
    byId('run-phase').textContent = paused ? '已暂停' : run ? '第 ' + run.roomNumber + ' 房 · ' + run.phase : '待出征';
    const drops = this.dropStatus();
    byId('run-message').textContent = error ? '存档状态未改变。' : run?.phase === 'reward' ? '清房完成 · 选择一次成长。'
      : run?.phase === 'exit' ? (drops.remaining ? '拾取本房剩余材料后即可过门。' : '出口已开启。')
        : run?.phase === 'checkpoint' ? '本趟经验与风险材料等待结算。'
          : run?.phase === 'boss-loot' ? (drops.remaining ? '守卫已倒下 · 拾取核心后从出口带回。' : '核心已拾取 · 从出口安全带回。')
            : run?.phase === 'boss' ? '劈击可招架，符箭可反射；落雷锁定后离开光柱，命中扣1护势。'
              : run ? '本趟进度已写入本机。' : '营火尚未熄灭。';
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
    byId('reward-panel').hidden = !run || run.phase !== 'reward';
    const drawing = run?.reward?.kind === 'draw';
    byId('reward-start-draw').hidden = drawing;
    byId('reward-upgrade').hidden = drawing;
    byId('reward-draw-blade').hidden = !drawing;
    byId('reward-draw-bow').hidden = !drawing;
    byId('reward-keep').hidden = !drawing;
    byId('reward-draw-blade').textContent = run?.reward?.offers?.[0]
      ? '巡行刀 · ' + ['I', 'II', 'III', 'IV'][run.reward.offers[0].stage - 1] : '抽取候选一';
    byId('reward-draw-bow').textContent = run?.reward?.offers?.[1]
      ? '林弦弓 · ' + ['I', 'II', 'III', 'IV'][run.reward.offers[1].stage - 1] : '抽取候选二';
    byId('reward-upgrade').textContent = run?.weapon?.stage >= 4 ? '领取 1 铁屑'
      : '升级当前武器 · ' + ['I', 'II', 'III', 'IV'][Math.min(3, run?.weapon?.stage ?? 1)];
    byId('reward-drop-status').textContent = drops.remaining ? '本房还需拾取 ' + drops.remaining + ' 个掉落' : '本房掉落已全部领取';
    byId('exit-panel').hidden = !run || run.phase !== 'exit';
    const nearExit = expeditionScene?.isNearExit() ?? false;
    byId('exit-drop-status').textContent = drops.remaining ? '还需拾取 ' + drops.remaining + ' 个掉落'
      : nearExit ? '按 E 通过出口' : '沿平台走到右侧发光出口';
    byId('exit-button').disabled = drops.remaining > 0 || !nearExit;
    byId('exit-button').firstElementChild.textContent = run?.roomNumber === 3 ? '前往整备节点' : '进入第 ' + ((run?.roomNumber ?? 0) + 1) + ' 房';
    byId('checkpoint-panel').hidden = !run || run.phase !== 'checkpoint';
    const expeditionXp = run?.experienceEvents?.reduce((total, event) => total + event.amount, 0) ?? 0;
    const pending = run?.pendingMaterials ?? { ironScrap: 0, forestCrystal: 0, brokenTabletCore: 0 };
    byId('checkpoint-summary').textContent = '经验 ' + expeditionXp + ' · 铁屑 ' + pending.ironScrap
      + ' · 林晶 ' + pending.forestCrystal + ' · 复起 ' + (run?.revivesRemaining ?? 0);
    byId('boss-loot-panel').hidden = run?.phase !== 'boss-loot';
    byId('boss-loot-status').textContent = drops.remaining ? '靠近守卫遗留的核心，拾取 3 铁屑与 1 断碑核心。'
      : nearExit ? '按 E 带回材料、经验与返响扣配方。' : '核心已拾取，沿高台走向右侧出口。';
    byId('victory-button').disabled = drops.remaining > 0 || !nearExit;
    byId('abandon-button').hidden = run?.phase === 'boss-loot';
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
      dropSlotId: enemy.dropSlotId, alive: enemy.combat.alive,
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
      spawnedDropSlots: save?.expedition?.spawnedDropSlots ?? [],
      claimedDropSlots: save?.expedition?.claimedDropSlots ?? [],
      pendingMaterials: save?.expedition?.pendingMaterials ?? null,
      reward: save?.expedition?.reward ?? null,
      resources: save?.expedition?.resources ?? null,
      experienceEvents: save?.expedition?.experienceEvents ?? [],
      profileMaterials: save?.profile?.materials ?? null,
      weaponId: save?.expedition?.weapon?.weaponId ?? null,
      simulationTicks: expeditionScene?.metrics?.simulationTicks ?? 0,
      player: expeditionScene?.player ? {
        x: expeditionScene.player.x,
        y: expeditionScene.player.y,
        facing: expeditionScene.actions.facing,
        grounded: Boolean(expeditionScene.player.body?.blocked?.down || expeditionScene.player.body?.touching?.down),
      } : { x: 0, y: 0, grounded: false },
      combat: expeditionScene?.lastAction ?? { kind: 'idle', frame: 0, active: false },
      playerCombat: expeditionScene?.playerCombat ?? null,
      enemy: primaryEnemy ? { ...primaryEnemy, encounterStarted: expeditionScene.encounterStarted } : null,
      enemies,
      guardian: expeditionScene?.guardian ?? null,
      guardianProjectiles: expeditionScene?.guardianProjectiles?.map(({ id, x, y, reflected }) => ({ id, x, y, reflected })) ?? [],
      attackSlots: expeditionScene?.attackSlots ?? { melee: null, ranged: null },
      mixedPressureActive: expeditionScene?.r3MixedPressure ?? true,
      defeatedEnemyIds: [...(expeditionScene?.defeatedEnemyIds ?? [])],
      activeDropSlots: [...(expeditionScene?.dropSprites?.keys() ?? [])],
      nearExit: expeditionScene?.isNearExit() ?? false,
      storageBlocked: Boolean(expeditionScene?.storageBlocked),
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
byId('reward-start-draw').addEventListener('click', () => app.prepareRoomReward());
byId('reward-draw-blade').addEventListener('click', () => app.resolveRoomReward('draw', 0));
byId('reward-draw-bow').addEventListener('click', () => app.resolveRoomReward('draw', 1));
byId('reward-upgrade').addEventListener('click', () => app.resolveRoomReward('upgrade'));
byId('reward-keep').addEventListener('click', () => app.resolveRoomReward('keep'));
byId('exit-button').addEventListener('click', () => app.advanceRoom());
byId('withdraw-button').addEventListener('click', () => app.withdraw());
byId('challenge-boss-button').addEventListener('click', () => app.challengeBoss());
byId('victory-button').addEventListener('click', () => app.finishVictory());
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
