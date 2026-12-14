import { GameSession } from './application/game-session.js';
import { SaveSlotManager, SAVE_SLOT_IDS } from './application/save-slot-manager.js';
import {
  startExpedition, recoverExpedition, abandonExpedition, advanceRoom, chooseCheckpoint,
  DROP_SLOTS, defeatBoss, finishVictory, prepareRewardOffers, recordDropPickup, recordDropSpawn, recordRoomClear,
  resolveRoomReward as resolveRoomRewardChoice,
} from './domain/expedition.js';
import { checkDungeonAccess, craftStartingBow, getLevelProgress, learnTalent as learnTalentChoice, recordSourceClue, resetTalents as resetTalentsChoice } from './domain/progression.js';
import { DEFAULT_WANDERER_SKILL_LOADOUT, WANDERER_ACTIVES, WANDERER_PASSIVES, resolveWandererSkillLoadout } from './domain/character-skills.js';
import { acknowledgeCampStory, getCampStoryState } from './domain/camp-story.js';
import { craftEchoBuckle, upgradeEchoBuckle, equipTrinket as equipTrinketChoice, getEquippedTrinket, ECHO_BUCKLE_COST, ECHO_BUCKLE_UPGRADE_COST } from './domain/trinkets.js';
import { BootScene } from './scenes/boot-scene.js';
import { CampScene } from './scenes/camp-scene.js';
import { ExpeditionScene } from './scenes/expedition-scene.js';
import { PauseScene } from './scenes/pause-scene.js';

const byId = id => document.getElementById(id);
const campDialogues = {
  S01: '鹿径的哨线断了，旧巡卫却还守在那里。沿路查到断碑，看看它们究竟在守什么。',
  S09: '探到这里也有收获。先把物资整理好，下次再查那座断碑。',
  S10: '先整备，再出发。记住这次失手的地方。',
  S11: '原来外缘一直被旧令封锁。把这条线索记下——命令的源头，还在王庭深处。',
  S12: '旧路还需要巡查。带上合手的武器，再走一趟。',
};
const storyMaterialNames = { ironScrap: '铁屑', forestCrystal: '林晶', brokenTabletCore: '断碑核心' };
const weaponNames = { blade: '巡行刀', bow: '林弦弓' };
const describeStoryMaterials = materials => Object.entries(storyMaterialNames)
  .filter(([id]) => materials[id] > 0).map(([id, name]) => name + ' ' + materials[id]).join('、') || '无';
const errorText = {
  corrupt_save: '存档内容无法识别，原始数据已保留。',
  unsupported_save_version: '存档版本暂不支持，原始数据已保留。',
  read_failed: '浏览器未能读取本机存档。',
  write_failed: '本机存储写入失败，本次状态没有采用。',
  asset_load_failed: '场景素材加载失败。存档未变更，请重试。',
};
const saveSlotStatusText = {
  valid: '可用存档',
  empty: '空槽',
  corrupt: '内容损坏',
  unsupported: '版本不支持',
  unavailable: '无法读取',
};
const saveSlotErrorText = {
  invalid_slot: '没有找到这个存档槽。',
  slot_empty: '空槽尚未创建存档。',
  slot_not_empty: '此槽已有内容，创建已取消，原档未变。',
  corrupt_save: '该槽内容无法识别，原始数据已保留。',
  unsupported_save_version: '该槽的存档版本暂不支持，原始数据已保留。',
  read_failed: '浏览器未能读取该槽。',
  write_failed: '本机存储写入失败，当前活动槽未切换。',
};
const saveSlotMaterialNames = { ironScrap: '铁屑', forestCrystal: '林晶', brokenTabletCore: '断碑核心' };
const expeditionPhaseNames = {
  combat: '战斗中',
  reward: '待选择奖励',
  exit: '出口已开',
  checkpoint: '整备节点',
  boss: '首领战',
  'boss-loot': '首领掉落待带回',
};
const sourceClues = {
  bow: '布洛：断碑外缘每房清理后选“抽取武器”，实际选中远程候选即可发现；预览不算取得。',
  ironScrap: '布洛：断碑外缘的追击者、弩手、盾卫与棘枪卫都会留下这种素材；靠近死亡掉落才算拿到。',
  forestCrystal: '布洛：去拾取第 1、2 房弩手与第 3 房盾卫的掉落。',
  brokenTabletCore: '布洛：整备节点选择继续，击败断碑守卫后拾取其掉落，再从安全出口带回。',
};
const craftText = {
  crafted: '已解锁林弦弓 · 每趟从普通 Lv.1 开始。',
  configuration_locked: '远征结束后可在营地制作。',
  already_unlocked: '已永久解锁，无需再次制作。',
  weapon_not_discovered: '尚未实际取得这件武器，请在清房武器抽取中选择它。',
  recipe_unknown: '尚未掌握这份起步配方。',
  insufficient_materials: '营地材料不足；先拾取并安全带回所需物资。',
  write_failed: '存档写入失败，材料与解锁未改变；重新读取后可重试。',
};
const talentNames = {
  'keen-edge': '锋隙', 'heavy-commitment': '重势', 'parry-opening': '破势乘隙',
  'swift-step': '轻身行', 'evasive-focus': '退闪蓄势', 'guarded-start': '备战护势',
};
const trinketText = {
  crafted: '返响扣已制作并保存；在下方选择装备后出征。',
  upgraded: '返响扣已强化至 +1，专注回报提高到 8。',
  equipped: '返响扣已装备，下次出征锁定。',
  unequipped: '已卸下饰物，下次出征不带返响扣。',
  configuration_locked: '本趟饰物已锁定；回营后可制作、强化或换装。',
  already_crafted: '已持有返响扣，无需重复制作。',
  recipe_unknown: '击败断碑守卫并成功带回返响扣配方后可制作。',
  trinket_not_owned: '尚未制作返响扣。',
  upgrade_at_cap: '已达切片强化上限 +1。',
  insufficient_materials: '营地材料不足；请先拾取并安全带回所需物资。',
  write_failed: '存档写入失败，材料、饰物与装备均未改变；重新读取后可重试。',
};
const talentResultText = {
  configuration_locked: '远征中不能更改天赋，请回营后配置。',
  no_talent_points: '没有可用天赋点；升级后可继续修习。',
  talent_already_learned: '这项天赋已学会。',
  unknown_talent: '未找到这项天赋。',
  unknown_character: '未找到当前角色的修习记录。',
  write_failed: '存档写入失败；天赋配置与点数未改变，请重新读取后重试。',
  read_failed: '存档不可用；天赋配置与点数未改变。',
};
let session;
let saveSlots;
try {
  saveSlots = new SaveSlotManager(window.localStorage);
  session = new GameSession(saveSlots.sessionStorage);
} catch {
  saveSlots = null;
  session = null;
}

const app = {
  session: session ?? { snapshot: () => null, error: 'read_failed', reload: () => ({ ok: false, reason: 'read_failed' }), commit: () => ({ ok: false, reason: 'read_failed' }) },
  saveSlots,
  game: null,
  currentScene: 'Boot',
  activeCampService: null,
  pendingSaveSlotId: null,
  saveManagerStatus: null,
  ready: false,
  resourceError: false,
  pauseReason: null,
  craftResult: null,
  trinketResult: null,
  activeSourceClue: null,
  talentResult: null,
  skillLoadoutResult: null,
  campReturn: null,
  setReady(value) { this.ready = value; this.render(); },
  showStorageError() { this.currentScene = 'Boot'; this.render(); },
  showResourceError() { this.resourceError = true; this.currentScene = 'Boot'; this.render(); },
  setCampInteractionHint(npc) {
    const hint = byId('camp-interaction-hint');
    hint.hidden = !npc || Boolean(this.activeCampService);
    hint.textContent = npc ? `${npc.name} · ${npc.service}　按 E 交谈` : '';
  },
  openCampService(id) {
    const scene = this.game?.scene.getScene('Camp');
    const npc = scene?.getNpc(id);
    if (this.currentScene !== 'Camp' || this.session.error || !npc || scene.nearbyNpc?.id !== id) return false;
    this.activeCampService = id;
    scene.clearInput();
    this.setCampInteractionHint(null);
    const headings = {
      loren: ['巡守长', '洛恩'],
      lanzhi: ['教官', '岚枝'],
      bulo: ['工匠', '布洛'],
      miru: ['守灯人', '弥露'],
    };
    const [role, name] = headings[id];
    byId('service-window-role').textContent = role;
    byId('service-window-title').textContent = name;
    const dialog = byId('service-window');
    if (!dialog.open) dialog.showModal();
    this.render();
    byId('service-window-close').focus();
    return true;
  },
  openSaveManager() {
    const campOpen = this.currentScene === 'Camp' && !this.session.error;
    const errorRecoveryOpen = this.currentScene === 'Boot' && Boolean(this.session.error) && !this.resourceError;
    if (!this.saveSlots || (!campOpen && !errorRecoveryOpen)) return false;
    this.activeCampService = 'save-manager';
    this.pendingSaveSlotId = null;
    this.saveManagerStatus = null;
    const campScene = this.game?.scene.getScene('Camp');
    if (campScene?.sys.isActive()) campScene.clearInput();
    this.setCampInteractionHint(null);
    byId('service-window-role').textContent = '本机存档';
    byId('service-window-title').textContent = '存档中心';
    const errorDialog = byId('error-window');
    if (errorDialog.open) errorDialog.close();
    const dialog = byId('service-window');
    if (!dialog.open) dialog.showModal();
    this.render();
    byId('service-window-close').focus();
    return true;
  },
  selectSaveSlot(slotId) {
    if (this.activeCampService !== 'save-manager' || !this.saveSlots) return { ok: false, reason: 'invalid_slot' };
    const previousSlotId = this.saveSlots.activeSlotId;
    const selected = this.saveSlots.select(slotId);
    if (!selected.ok) {
      this.saveManagerStatus = saveSlotErrorText[selected.reason] ?? '存档槽未切换，当前状态保持不变。';
      this.render();
      return selected;
    }
    const loaded = this.session.reload();
    if (!loaded.ok) {
      this.saveSlots.select(previousSlotId);
      this.session.reload();
      this.saveManagerStatus = saveSlotErrorText[loaded.reason] ?? '存档读取失败，当前状态保持不变。';
      this.render();
      return loaded;
    }
    this.pendingSaveSlotId = null;
    this.campReturn = null;
    if (this.currentScene === 'Boot') this.navigate('Camp');
    else this.render();
    if (this.session.snapshot()?.expedition) this.openSavedRunPrompt();
    else this.saveManagerStatus = '已切换到存档槽 ' + (SAVE_SLOT_IDS.indexOf(slotId) + 1) + '。';
    this.render();
    return selected;
  },
  requestCreateSaveSlot(slotId) {
    if (this.activeCampService !== 'save-manager' || !this.saveSlots) return false;
    this.pendingSaveSlotId = slotId;
    this.saveManagerStatus = null;
    this.render();
    byId('save-create-confirm-button').focus();
    return true;
  },
  cancelCreateSaveSlot() {
    this.pendingSaveSlotId = null;
    this.render();
  },
  confirmCreateSaveSlot() {
    if (this.activeCampService !== 'save-manager' || !this.saveSlots || !this.pendingSaveSlotId) return { ok: false, reason: 'invalid_slot' };
    const slotId = this.pendingSaveSlotId;
    const previousSlotId = this.saveSlots.activeSlotId;
    const previousSlot = this.saveSlots.listSlots().find(slot => slot.id === previousSlotId);
    const created = this.saveSlots.create(slotId);
    if (!created.ok) {
      this.pendingSaveSlotId = null;
      this.saveManagerStatus = created.slotCreated
        ? '新档数据已写入，但当前槽切换失败；原活动槽未改变，请检查存储后再选择。'
        : saveSlotErrorText[created.reason] ?? '新档创建失败，原有存档保持不变。';
      this.render();
      return created;
    }
    let loaded = this.session.reload();
    if (!loaded.ok) {
      if (previousSlot?.status === 'valid') {
        const restoredSlot = this.saveSlots.select(previousSlotId);
        const restoredSession = restoredSlot.ok ? this.session.reload() : restoredSlot;
        this.pendingSaveSlotId = null;
        this.saveManagerStatus = restoredSession.ok
          ? '新档已创建但读取未确认；已恢复到原存档槽，新档保留，可重新选择。'
          : '新档已创建但读取失败；原活动槽恢复未确认，请重新读取。';
        this.render();
        return loaded;
      }
      loaded = this.session.reload();
      if (!loaded.ok) {
        this.pendingSaveSlotId = null;
        this.saveManagerStatus = saveSlotErrorText[loaded.reason] ?? '新档已创建，但读取失败；新档仍保留，请重新读取。';
        this.render();
        return loaded;
      }
    }
    this.pendingSaveSlotId = null;
    this.campReturn = null;
    this.saveManagerStatus = '存档槽 ' + (SAVE_SLOT_IDS.indexOf(slotId) + 1) + ' 已创建并设为当前存档。';
    if (this.currentScene === 'Boot') this.navigate('Camp');
    else this.render();
    return created;
  },
  closeCampService() {
    if (!this.activeCampService) return;
    this.activeCampService = null;
    this.pendingSaveSlotId = null;
    const dialog = byId('service-window');
    if (dialog.open) dialog.close();
    const scene = this.game?.scene.getScene('Camp');
    if (this.currentScene === 'Camp') {
      scene?.clearInput();
      if (scene) scene.nearbyNpc = null;
    }
    this.render();
    byId(this.currentScene === 'Boot' ? 'retry-button' : 'game').focus({ preventScroll: true });
  },
  navigate(scene) {
    if (scene !== 'Camp' && this.activeCampService) this.closeCampService();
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
  openSavedRunPrompt() {
    const run = this.session.snapshot()?.expedition;
    if (this.currentScene !== 'Camp' || !run) return false;
    this.activeCampService = 'saved-run';
    const campScene = this.game?.scene.getScene('Camp');
    if (campScene?.sys.isActive()) campScene.clearInput();
    this.setCampInteractionHint(null);
    byId('service-window-role').textContent = '本机存档';
    byId('service-window-title').textContent = '发现未结束的远征';
    const dungeonName = run.dungeonId === 'forest-court-outer-edge' ? '断碑外缘' : '未知副本';
    const difficulty = run.difficulty === 'hard' ? '高难' : '普通';
    byId('saved-run-summary').textContent = dungeonName + ' · ' + difficulty + ' · 第 ' + run.roomNumber
      + ' 房 · ' + (expeditionPhaseNames[run.phase] ?? '阶段未知') + ' · '
      + (weaponNames[run.weapon.weaponId] ?? '武器未知');
    const dialog = byId('service-window');
    if (!dialog.open) dialog.showModal();
    this.render();
    byId('continue-button').focus();
    return true;
  },
  launch() {
    const selected = document.querySelector('input[name="weapon"]:checked')?.value ?? 'blade';
    const difficulty = document.querySelector('input[name="difficulty"]:checked')?.value ?? 'normal';
    const result = this.session.commit(save => startExpedition(save, { runId: 'run-' + crypto.randomUUID(), difficulty, weaponId: selected }));
    if (result.ok) { this.campReturn = null; this.navigate('Expedition'); }
    this.render();
    return result;
  },
  acknowledgeStory() {
    const save = this.session.snapshot();
    const id = save && getCampStoryState(save).dialogueId;
    if (!id) return { ok: false, reason: 'dialogue_unavailable' };
    const result = this.session.commit(save => acknowledgeCampStory(save, id));
    this.render();
    return result;
  },
  commitCampSettlement(transition) {
    const before = this.session.snapshot();
    const result = this.session.commit(transition);
    if (result.ok && result.settlement) {
      const settlement = result.settlement;
      const lost = Object.fromEntries(Object.keys(storyMaterialNames).map(id =>
        [id, Math.max(0, (before.expedition.pendingMaterials[id] ?? 0) - settlement.materials[id])]));
      const dialogueId = settlement.outcome === 'failure' ? 'S10'
        : settlement.outcome === 'withdraw' && !getCampStoryState(result.save).completed ? 'S09' : null;
      const characterId = before.expedition.characterId;
      const creditedExperience = result.save.profile.characters[characterId].experience - before.profile.characters[characterId].experience;
      this.campReturn = { ...settlement, creditedExperience, lost, dialogueId };
    }
    return result;
  },
  saveCharacterSkill(slot, skillId) {
    const result = this.session.commit(save => {
      if (save.expedition) return { ok: false, reason: 'configuration_locked' };
      const character = save.profile.characters.wanderer;
      const current = resolveWandererSkillLoadout(character);
      if (!current.ok) return current;
      const skillLoadout = { ...current.loadout, [slot]: skillId };
      const checked = resolveWandererSkillLoadout({ skillLoadout });
      if (!checked.ok) return checked;
      const next = structuredClone(save);
      next.profile.characters.wanderer.skillLoadout = checked.loadout;
      return { ok: true, save: next };
    });
    this.skillLoadoutResult = result.ok ? 'saved' : result.reason;
    this.render();
    return result;
  },
  commitCharacterSkillCast(resources) {
    const result = this.session.commit(save => {
      if (!['combat', 'boss'].includes(save.expedition?.phase)) return { ok: false, reason: 'not_in_combat' };
      const next = structuredClone(save);
      next.expedition.resources = structuredClone(resources);
      return { ok: true, save: next };
    });
    if (!result.ok && ['write_failed', 'invalid_save'].includes(result.reason)) this.setStorageBlocked();
    else this.render();
    return result;
  },
  askSourceClue(clueId) {
    const result = this.session.commit(save => recordSourceClue(save, clueId));
    if (result.ok) this.activeSourceClue = clueId;
    this.render();
    return result;
  },
  craftBow() {
    const save = this.session.snapshot();
    const checked = save ? craftStartingBow(save) : { ok: false, reason: this.session.error ?? 'read_failed' };
    const result = checked.ok ? this.session.commit(craftStartingBow) : checked;
    this.craftResult = result.ok ? 'crafted' : result.reason;
    this.render();
    return result;
  },
  changeTrinket(transition, success) {
    const save = this.session.snapshot();
    const checked = save ? transition(save) : { ok: false, reason: this.session.error ?? 'read_failed' };
    const result = checked.ok && !checked.duplicate ? this.session.commit(transition) : checked;
    this.trinketResult = result.ok ? success : result.reason;
    this.render();
    return result;
  },
  craftTrinket() { return this.changeTrinket(craftEchoBuckle, 'crafted'); },
  upgradeTrinket() { return this.changeTrinket(upgradeEchoBuckle, 'upgraded'); },
  equipTrinket(id) {
    return this.changeTrinket(save => equipTrinketChoice(save, 'wanderer', id), id === null ? 'unequipped' : 'equipped');
  },
  learnTalent(talentId) {
    const result = this.session.commit(save => learnTalentChoice(save, 'wanderer', talentId));
    this.talentResult = result.ok ? { type: 'learned', talentId } : { type: 'rejected', reason: result.reason };
    this.render();
    return result;
  },
  resetTalents() {
    const result = this.session.commit(save => resetTalentsChoice(save, 'wanderer'));
    this.talentResult = result.ok ? { type: 'reset' } : { type: 'rejected', reason: result.reason };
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
    const result = this.commitCampSettlement(save => abandonExpedition(save, runId));
    if (result.ok) this.navigate('Camp');
    else this.setStorageBlocked();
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
    const result = this.commitCampSettlement(save => chooseCheckpoint(save, 'withdraw'));
    if (!result.ok) this.setStorageBlocked();
    else this.navigate('Camp');
    return result;
  },
  challengeBoss() {
    const scene = this.game?.scene.getScene('Expedition');
    const resources = this.currentScene === 'Expedition' ? scene?.resourceSnapshot?.() : undefined;
    const result = this.session.commit(save => chooseCheckpoint(save, 'continue', resources));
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
    const result = this.commitCampSettlement(finishVictory);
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
      this.campReturn = null;
      this.navigate('Camp');
      if (this.session.snapshot()?.expedition) this.openSavedRunPrompt();
    }
    this.render();
  },
  renderSaveManager() {
    const list = byId('save-slot-list');
    list.replaceChildren();
    const slots = this.saveSlots?.listSlots() ?? [];
    slots.forEach((slot, index) => {
      const card = document.createElement('article');
      card.className = 'save-slot-card';
      card.dataset.slotId = slot.id;
      card.dataset.slotState = slot.status;
      card.setAttribute('role', 'listitem');

      const heading = document.createElement('div');
      heading.className = 'save-slot-heading';
      const title = document.createElement('h3');
      title.textContent = '存档槽 ' + (index + 1);
      heading.append(title);
      if (slot.active) {
        const active = document.createElement('span');
        active.className = 'save-slot-active';
        active.textContent = '当前使用';
        heading.append(active);
      }
      card.append(heading);

      const status = document.createElement('p');
      status.className = 'save-slot-state';
      status.textContent = saveSlotStatusText[slot.status] ?? '状态未知';
      card.append(status);

      if (slot.status === 'valid') {
        const summary = slot.summary;
        const details = document.createElement('div');
        details.className = 'save-slot-details';
        const progress = document.createElement('p');
        progress.textContent = '浪客 Lv.' + summary.level + ' · 经验 ' + summary.experience
          + ' · 天赋点 ' + summary.availableTalentPoints;
        details.append(progress);
        const weapons = document.createElement('p');
        weapons.textContent = '已发现武器：' + (summary.discoveredWeapons.map(id => weaponNames[id]).join('、') || '暂无');
        details.append(weapons);
        const startingWeapons = document.createElement('p');
        startingWeapons.textContent = '已解锁起步武器：'
          + (summary.unlockedStartingWeapons.map(id => weaponNames[id]).join('、') || '暂无');
        details.append(startingWeapons);
        const materials = document.createElement('p');
        const materialText = Object.entries(summary.materials)
          .map(([id, amount]) => saveSlotMaterialNames[id] + ' ' + amount).join('、');
        materials.textContent = '营地材料：' + (materialText || '暂无已发现材料');
        details.append(materials);
        const permanent = document.createElement('p');
        permanent.textContent = '永久记录：已发现地区 ' + summary.discoveredRegions.length
          + ' · 普通通关 ' + summary.completedNormalDungeons.length
          + ' · 主线结算 ' + summary.completedMainQuestCount;
        details.append(permanent);
        if (summary.expedition) {
          const run = summary.expedition;
          const expedition = document.createElement('p');
          const dungeonName = run.dungeonId === 'forest-court-outer-edge' ? '断碑外缘' : '未知副本';
          const difficulty = run.difficulty === 'hard' ? '高难' : '普通';
          expedition.textContent = '未结束远征：' + dungeonName + ' · ' + difficulty + ' · 第 ' + run.roomNumber
            + ' 房 · ' + (expeditionPhaseNames[run.phase] ?? '阶段未知') + ' · '
            + (weaponNames[run.weaponId] ?? '武器未知');
          details.append(expedition);
          const pending = document.createElement('p');
          const pendingText = Object.entries(run.pendingMaterials)
            .map(([id, amount]) => saveSlotMaterialNames[id] + ' ' + amount).join('、');
          pending.textContent = '已发现待带回材料：' + (pendingText || '无');
          details.append(pending);
        } else {
          const expedition = document.createElement('p');
          expedition.textContent = '无未结束远征';
          details.append(expedition);
        }
        card.append(details);

        if (slot.active && summary.expedition && this.currentScene === 'Camp') {
          const resume = document.createElement('button');
          resume.className = 'primary-button';
          resume.type = 'button';
          resume.dataset.saveSlotAction = 'continue';
          resume.dataset.slotId = slot.id;
          resume.textContent = '继续本趟';
          resume.addEventListener('click', () => this.resumeSavedRun());
          card.append(resume);
        } else if (!slot.active) {
          const select = document.createElement('button');
          select.className = 'secondary-button';
          select.type = 'button';
          select.dataset.saveSlotAction = 'select';
          select.dataset.slotId = slot.id;
          select.textContent = '切换到此存档';
          select.addEventListener('click', () => this.selectSaveSlot(slot.id));
          card.append(select);
        }
      } else if (slot.status === 'empty') {
        const create = document.createElement('button');
        create.className = 'secondary-button';
        create.type = 'button';
        create.dataset.saveSlotAction = 'create';
        create.dataset.slotId = slot.id;
        create.textContent = '在此新建存档';
        create.addEventListener('click', () => this.requestCreateSaveSlot(slot.id));
        card.append(create);
      } else {
        const explanation = document.createElement('p');
        explanation.className = 'save-slot-warning';
        explanation.textContent = slot.status === 'corrupt' ? '原始数据已保留；此槽不能新建或切换。'
          : slot.status === 'unsupported' ? '此版本暂不支持；原始数据已保留。'
            : '请检查浏览器本机存储后重试。';
        card.append(explanation);
      }
      list.append(card);
    });

    const confirm = byId('save-create-confirmation');
    confirm.hidden = !this.pendingSaveSlotId;
    byId('save-create-confirm-message').textContent = this.pendingSaveSlotId
      ? '确认在存档槽 ' + (SAVE_SLOT_IDS.indexOf(this.pendingSaveSlotId) + 1)
        + ' 创建新档？此操作只会写入空槽，不会覆盖其他存档。'
      : '';
    byId('save-create-confirm-button').textContent = this.pendingSaveSlotId
      ? '确认创建存档槽 ' + (SAVE_SLOT_IDS.indexOf(this.pendingSaveSlotId) + 1) : '确认创建新档';
    byId('save-manager-status').textContent = this.saveManagerStatus ?? '';
    byId('service-window-return-hint').textContent = this.currentScene === 'Boot' ? '返回存档错误提示' : '返回营地';
  },
  updateCharacterSkillHud() {
    const save = this.session.snapshot();
    const run = save?.expedition;
    const scene = this.game?.scene.getScene('Expedition');
    const characterConfig = run?.characterConfig ?? save?.profile.characters.wanderer;
    const resolved = characterConfig ? resolveWandererSkillLoadout(characterConfig) : null;
    const loadout = resolved?.ok ? resolved.loadout : DEFAULT_WANDERER_SKILL_LOADOUT;
    const passive = WANDERER_PASSIVES[loadout.passiveId];
    const active = WANDERER_ACTIVES[loadout.activeId];
    const skillState = this.currentScene === 'Expedition' ? scene?.characterSkillSnapshot?.() : null;
    const storedCooldown = run?.resources?.cooldowns?.characterSkill ?? 0;
    const cooldown = skillState?.cooldownTicks ?? storedCooldown;
    byId('character-passive-name').textContent = passive?.name ?? '—';
    byId('character-skill-name').textContent = active?.name ?? '—';
    const trinket = save && getEquippedTrinket(save.profile, characterConfig);
    byId('trinket-hud-name').textContent = trinket ? '返响扣' + (trinket.level === 1 ? ' +1' : '') : '未装备';
    byId('character-skill-state').textContent = scene?.characterSkillFeedback?.message
      ?? (cooldown > 0 ? 'F 施放 · 冷却 ' + Math.ceil(cooldown / 60) + ' 秒'
        : 'F 施放 · ' + (active?.focusCost ?? 0) + ' 专注 · 就绪');
  },
  render() {
    if (!document.body) return;
    const save = this.session.snapshot();
    const error = this.resourceError ? 'asset_load_failed' : this.session.error;
    const run = save?.expedition;
    const paused = Boolean(this.game?.scene.isActive('Pause'));
    if (error && this.activeCampService && this.activeCampService !== 'save-manager') {
      this.activeCampService = null;
      const serviceDialog = byId('service-window');
      if (serviceDialog.open) serviceDialog.close();
      this.game?.scene.getScene('Camp')?.clearInput();
    }
    const campActive = this.currentScene === 'Camp' && !error;
    const activeService = this.activeCampService;
    const saveManagerActive = activeService === 'save-manager'
      && (campActive || (this.currentScene === 'Boot' && Boolean(error) && !this.resourceError));
    const character = save?.profile.characters.wanderer;
    const storedLoadout = character ? resolveWandererSkillLoadout(character) : null;
    const campLoadout = storedLoadout?.ok ? storedLoadout.loadout : DEFAULT_WANDERER_SKILL_LOADOUT;
    const progress = character && getLevelProgress(character);
    byId('save-label').textContent = this.resourceError ? '资源加载受阻' : error ? '存档读取受阻' : (save ? '本机存档已就绪' : '正在读取存档');
    byId('save-state').classList.toggle('is-error', Boolean(error));
    byId('save-error').hidden = !error;
    const errorDialog = byId('error-window');
    const showErrorDialog = Boolean(error) && !saveManagerActive;
    if (showErrorDialog && !errorDialog.open) errorDialog.showModal();
    else if (!showErrorDialog && errorDialog.open) errorDialog.close();
    byId('save-error').querySelector('h2').textContent = this.resourceError ? '场景素材暂不可用' : '存档暂不可用';
    byId('error-message').textContent = errorText[error] ?? '本机存档不可用，请检查浏览器存储后重试。';
    byId('retry-button').textContent = this.resourceError ? '重新加载素材' : '重新读取';
    byId('save-manager-recovery').hidden = !(error && !this.resourceError && this.currentScene === 'Boot' && this.saveSlots);
    byId('save-manager-open').hidden = !campActive;
    byId('save-manager-panel').hidden = !saveManagerActive;
    byId('saved-run-panel').hidden = !campActive || activeService !== 'saved-run' || !run;
    byId('camp-panel').hidden = !campActive || activeService !== 'loren';
    byId('character-skill-loadout').hidden = !campActive || activeService !== 'lanzhi';
    byId('workshop-panel').hidden = !campActive || activeService !== 'bulo';
    byId('trinket-panel').hidden = !campActive || activeService !== 'bulo';
    byId('talent-panel').hidden = !campActive || activeService !== 'lanzhi';
    byId('account-section').hidden = !campActive || activeService !== 'bulo';
    byId('camp-story-panel').hidden = !campActive || activeService !== 'loren';
    byId('camp-archive-panel').hidden = !campActive || activeService !== 'miru';
    byId('service-window').dataset.service = activeService ?? '';
    if (saveManagerActive) this.renderSaveManager();
    const story = save && getCampStoryState(save);
    const campObjective = story?.completed
      ? '调查已完成。巡查旧路、补充物资，磨练打法。'
      : '巡查断碑外缘。抵达整备点后，可撤离或继续挑战守卫。';
    byId('camp-story-objective').textContent = campObjective;
    byId('camp-story-prompt').hidden = !story?.dialogueId;
    byId('camp-story-prompt').dataset.dialogueId = story?.dialogueId ?? '';
    byId('camp-story-text').textContent = campDialogues[story?.dialogueId] ?? '';
    byId('camp-story-ack').disabled = Boolean(error || run);
    byId('camp-briefing-text').textContent = campDialogues[story?.briefingId] ?? '';
    byId('camp-archive').dataset.unlocked = String(Boolean(story?.archiveUnlocked));
    byId('camp-archive-text').textContent = story?.archiveUnlocked ? campDialogues.S11
      : '调查尚未完成。击败断碑守卫并安全带回后，可在这里查阅线索。';
    byId('camp-return-panel').hidden = !campActive || activeService !== 'loren' || !this.campReturn;
    const returned = this.campReturn;
    byId('camp-return-text').dataset.dialogueId = returned?.dialogueId ?? '';
    byId('camp-return-text').textContent = campDialogues[returned?.dialogueId] ?? '本次远征已安全结算。';
    byId('camp-return-summary').textContent = returned ? '本次结算 · 经验 +' + returned.creditedExperience
      + (returned.creditedExperience < returned.experience ? '（本趟获得 ' + returned.experience + '，已达经验上限）' : '')
      + '；带回：' + describeStoryMaterials(returned.materials) + '；损失：' + describeStoryMaterials(returned.lost) : '';
    byId('field-panel').hidden = Boolean(error) || this.currentScene !== 'Expedition' || paused;
    byId('expedition-overlay').hidden = Boolean(error) || this.currentScene !== 'Expedition';
    for (const input of document.querySelectorAll('[data-skill-passive]')) {
      input.checked = input.value === campLoadout.passiveId;
      input.disabled = Boolean(error || run);
    }
    for (const input of document.querySelectorAll('[data-skill-active]')) {
      input.checked = input.value === campLoadout.activeId;
      input.disabled = Boolean(error || run);
    }
    byId('character-skill-legacy-hint').hidden = Boolean(error || run || !storedLoadout?.ok || !storedLoadout.isLegacyDefault);
    byId('character-skill-loadout-status').textContent = !storedLoadout?.ok ? '存档中的角色技能配置无效。'
      : this.skillLoadoutResult === 'saved' ? '角色技能配置已保存。'
        : this.skillLoadoutResult ? '配置未保存，当前选择保持不变。'
          : storedLoadout.isLegacyDefault ? '当前使用兼容默认，选择技能后才会保存。' : '选择会立即保存，并在下次出征时锁定。';
    byId('pause-panel').hidden = Boolean(error) || !paused;
    const difficulty = document.querySelector('input[name="difficulty"]:checked')?.value ?? 'normal';
    const dungeonAccess = save ? checkDungeonAccess(save, difficulty, 'wanderer') : null;
    byId('dungeon-minimum-level').textContent = 'Lv.' + (dungeonAccess?.minimumLevel ?? 1);
    byId('dungeon-recommended-level').textContent = 'Lv.' + (dungeonAccess?.recommendedLevel ?? (difficulty === 'hard' ? 2 : 1));
    byId('dungeon-current-level').textContent = 'Lv.' + (dungeonAccess?.level ?? progress?.level ?? 1);
    byId('dungeon-quest-state').textContent = save?.profile.completedMainQuests.includes('outer-edge-survey') ? '已完成' : '尚未完成';
    const accessStatus = byId('dungeon-access-status');
    if (dungeonAccess?.reason === 'normal_clear_required') accessStatus.textContent = '需先通关断碑外缘普通难度';
    else if (!dungeonAccess?.ok) accessStatus.textContent = '当前无法核对副本准入。';
    else if (!dungeonAccess.recommended) accessStatus.textContent = `当前 Lv.${dungeonAccess.level}，推荐 Lv.${dungeonAccess.recommendedLevel}；仍可出征。`;
    else accessStatus.textContent = '准入满足，可以出征。';
    accessStatus.classList.toggle('is-locked', !dungeonAccess?.ok);
    byId('launch-button').disabled = Boolean(error || run || !dungeonAccess?.ok);
    byId('continue-button').hidden = !run || this.currentScene !== 'Camp' || activeService !== 'saved-run';
    byId('stay-in-camp-button').hidden = !run || this.currentScene !== 'Camp' || activeService !== 'saved-run';
    byId('scene-kicker').textContent = this.currentScene === 'Expedition' ? '远征进行中' : '安全区域';
    byId('scene-title').textContent = this.currentScene !== 'Expedition' ? '守望营地'
      : run?.phase === 'checkpoint' ? '整备节点' : run?.roomNumber === 4 ? '断碑守卫' : '断碑外缘';
    byId('hud-weapon-label').textContent = run
      ? weaponNames[run.weapon.weaponId] + ' · ' + ['I', 'II', 'III', 'IV'][run.weapon.stage - 1]
      : '巡行刀 · 普通 I';
    byId('run-phase').textContent = paused ? '已暂停' : run ? '第 ' + run.roomNumber + ' 房 · ' + run.phase : '待出征';
    const drops = this.dropStatus();
    byId('run-message').textContent = error ? '存档状态未改变。' : run?.phase === 'reward' ? '清房完成 · 选择一次成长。'
      : run?.phase === 'exit' ? (drops.remaining ? '拾取本房剩余材料后即可过门。' : '出口已开启。')
        : run?.phase === 'checkpoint' ? '本趟经验与风险材料等待结算。'
          : run?.phase === 'boss-loot' ? (drops.remaining ? '守卫已倒下 · 拾取核心后从出口带回。' : '核心已拾取 · 从出口安全带回。')
            : run?.phase === 'boss' ? '劈击可招架，符箭可反射；落雷锁定后离开光柱，命中扣1护势。'
              : run ? '本趟进度已写入本机。' : campObjective;
    byId('room-label').textContent = run ? '第 ' + run.roomNumber + ' 房' : '未出征';
    byId('weapon-label').textContent = run ? weaponNames[run.weapon.weaponId] + ' · ' + ['I', 'II', 'III', 'IV'][run.weapon.stage - 1] : '—';
    byId('level-label').textContent = 'Lv.' + (progress?.level ?? 1);
    byId('experience-label').textContent = progress ? progress.currentLevelExperience + ' / ' + progress.nextLevelExperience : '0 / 100';
    byId('experience-bar').style.width = progress ? (progress.nextLevelExperience ? progress.currentLevelExperience / progress.nextLevelExperience * 100 : 100) + '%' : '0%';
    const resources = run?.resources ?? { guard: 2, focus: 0 };
    const expeditionScene = this.game?.scene.getScene('Expedition');
    const liveResources = this.currentScene === 'Expedition' ? expeditionScene?.resourceSnapshot?.() : null;
    const liveGuard = expeditionScene?.playerCombat && this.currentScene === 'Expedition'
      ? expeditionScene.playerCombat.guard : resources.guard;
    const liveFocus = Number.isFinite(liveResources?.focus) ? liveResources.focus : resources.focus;
    byId('guard-value').textContent = liveGuard + ' / 3';
    byId('guard-pips').replaceChildren(...[0, 1, 2].map(index => {
      const pip = document.createElement('i'); pip.className = index < liveGuard ? 'active' : ''; return pip;
    }));
    byId('revives-value').textContent = run ? String(run.revivesRemaining) : '—';
    byId('focus-value').textContent = Math.round(liveFocus) + ' / 100';
    byId('focus-bar').style.width = liveFocus + '%';
    this.updateCharacterSkillHud();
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
    const discoveredMaterials = save?.profile.discoveredMaterials ?? [];
    for (const [prefix, id, name] of [['iron', 'ironScrap', '铁屑'], ['crystal', 'forestCrystal', '林晶'], ['core', 'brokenTabletCore', '断碑核心']]) {
      const discovered = discoveredMaterials.includes(id);
      const row = byId(prefix + '-discovery-state');
      row.dataset.discovered = String(discovered);
      row.querySelector('.item-name').textContent = discovered ? name : '？？';
      row.querySelector('.material').classList.toggle('is-undiscovered', !discovered);
      byId(prefix + '-value').textContent = discovered ? String(materials[id] ?? 0) : '？？';
      byId('ask-' + prefix + '-clue').textContent = discovered ? '问' + name + '来源' : '问素材' + { iron: '一', crystal: '二', core: '三' }[prefix] + '来源';
    }
    byId('quest-state').textContent = save?.profile.completedMainQuests.includes('outer-edge-survey') ? '调查已完成' : '未结束的巡守令';
    const bowUnlocked = save?.profile.unlockedStartingWeapons.includes('bow') ?? false;
    const bowDiscovered = save?.profile.discoveredWeapons.includes('bow') ?? false;
    byId('bow-discovery-state').textContent = bowDiscovered ? '林弦弓' : '？？';
    byId('bow-discovery-state').dataset.discovered = String(bowDiscovered);
    byId('bow-option').querySelector('.weapon-silhouette').classList.toggle('is-undiscovered', !bowDiscovered);
    byId('bow-start-state').textContent = bowUnlocked ? '普通 Lv.1' : bowDiscovered ? '制作解锁' : '待发现';
    const bowChoice = document.querySelector('input[name="weapon"][value="bow"]');
    const bladeChoice = document.querySelector('input[name="weapon"][value="blade"]');
    bowChoice.disabled = !bowUnlocked || Boolean(error || run);
    bladeChoice.disabled = Boolean(error || run);
    if (!bowUnlocked && bowChoice.checked) bladeChoice.checked = true;
    const craftCheck = save ? craftStartingBow(save) : { ok: false, reason: 'read_failed' };
    byId('bow-recipe-state').textContent = (save?.profile.knownRecipes.includes('bow') ? '起步配方已知' : '起步配方未知')
      + ' · ' + (bowUnlocked ? '已永久解锁' : bowDiscovered ? '已发现林弦弓' : '尚未实际取得');
    byId('bow-recipe-cost').textContent = '所需：' + (discoveredMaterials.includes('ironScrap') ? '铁屑' : '？？')
      + ' × 8 · ' + (discoveredMaterials.includes('forestCrystal') ? '林晶' : '？？') + ' × 2';
    byId('craft-bow-button').disabled = Boolean(error) || !craftCheck.ok;
    byId('craft-bow-button').textContent = bowUnlocked ? '已永久解锁' : bowDiscovered ? '制作普通起步弓' : '制作起步武器';
    byId('craft-status').textContent = craftText[this.craftResult ?? craftCheck.reason]
      ?? '一次制作永久解锁；每趟出征仍从普通 Lv.1 开始。';
    const ownsTrinket = Object.hasOwn(save?.profile.trinkets ?? {}, 'echo-buckle');
    const trinketLevel = save?.profile.trinkets?.['echo-buckle'] ?? 0;
    const equippedTrinket = save && getEquippedTrinket(save.profile, character);
    const trinketCraft = save ? craftEchoBuckle(save) : { ok: false, reason: 'read_failed' };
    const trinketUpgrade = save ? upgradeEchoBuckle(save) : { ok: false, reason: 'read_failed' };
    const cost = Object.entries(ownsTrinket ? ECHO_BUCKLE_UPGRADE_COST : ECHO_BUCKLE_COST)
      .map(([id, amount]) => (discoveredMaterials.includes(id) ? storyMaterialNames[id] : '？？') + ' ' + amount
        + '（持有 ' + (discoveredMaterials.includes(id) ? materials[id] : '？？') + '）').join(' · ');
    byId('trinket-panel').dataset.owned = String(ownsTrinket);
    byId('trinket-panel').dataset.equipped = String(Boolean(equippedTrinket));
    byId('trinket-name').textContent = '返响扣' + (ownsTrinket && trinketLevel === 1 ? ' +1' : '');
    byId('trinket-recipe-state').textContent = (save?.profile.knownRecipes.includes('echo-buckle') ? '配方已带回' : '配方未带回')
      + ' · ' + (ownsTrinket ? '已持有' : '尚未制作') + ' · ' + (equippedTrinket ? '已装备' : '未装备');
    byId('trinket-cost').textContent = ownsTrinket && trinketLevel === 1 ? '已达强化上限 +1；无需继续投入材料。'
      : (ownsTrinket ? '强化至 +1（回报 8 专注）：' : '制作：') + cost;
    byId('trinket-effect').textContent = '成功招架后 2 秒内，首次基础重击本体命中回 ' + (trinketLevel === 1 ? 8 : 5)
      + ' 专注；每次招架最多一次，专注上限 100。';
    byId('craft-trinket-button').hidden = ownsTrinket;
    byId('craft-trinket-button').disabled = Boolean(error) || !trinketCraft.ok;
    byId('upgrade-trinket-button').hidden = !ownsTrinket;
    byId('upgrade-trinket-button').disabled = Boolean(error) || !trinketUpgrade.ok;
    byId('upgrade-trinket-button').textContent = trinketLevel === 1 ? '已达上限 +1' : '强化至 +1';
    byId('equip-trinket-button').disabled = Boolean(error || run || !ownsTrinket || equippedTrinket);
    byId('unequip-trinket-button').disabled = Boolean(error || run || !equippedTrinket);
    byId('trinket-status').textContent = trinketText[this.trinketResult ?? (ownsTrinket ? trinketUpgrade.reason : trinketCraft.reason)]
      ?? '一槽饰物，制作不会自动装备；出征后锁定配置。';
    const knownClues = save?.profile.knownClues ?? [];
    const clueId = knownClues.includes(this.activeSourceClue) ? this.activeSourceClue : knownClues.at(-1);
    byId('source-clue-status').textContent = sourceClues[clueId] ?? '向布洛询问来源，实际拿取后才会揭示。';
    for (const prefix of ['bow', 'iron', 'crystal', 'core']) {
      byId('ask-' + prefix + '-clue').disabled = Boolean(error || run);
    }
    const learnedTalents = character?.talents ?? [];
    const availableTalentPoints = progress?.availableTalentPoints ?? 0;
    byId('talent-level').textContent = 'Lv.' + (progress?.level ?? 1);
    byId('talent-points').textContent = String(availableTalentPoints);
    for (const button of byId('talent-list').querySelectorAll('[data-talent]')) {
      const talentId = button.dataset.talent;
      const learned = learnedTalents.includes(talentId);
      const card = button.closest('.talent-option');
      card.dataset.learned = String(learned);
      card.querySelector('.talent-state').textContent = learned ? '已学会 · 效果生效' : '1 点';
      button.disabled = Boolean(error || run || learned || availableTalentPoints < 1);
      button.textContent = learned ? '已学习' : '学习 · 1 点';
    }
    byId('reset-talents-button').disabled = Boolean(error || run || learnedTalents.length === 0);
    if (!this.talentResult) byId('talent-status').textContent = '升级获得天赋点；每项 1 点，最多配置四项，营地可免费洗点。';
    else if (this.talentResult.type === 'learned') byId('talent-status').textContent = talentNames[this.talentResult.talentId] + '已学习并保存。';
    else if (this.talentResult.type === 'reset') byId('talent-status').textContent = '已免费洗点，返还 ' + availableTalentPoints + ' 点。';
    else byId('talent-status').textContent = talentResultText[this.talentResult.reason] ?? '修习未完成，当前配置保持不变。';
    if (window.__nekaFormal) window.__nekaFormal.ready = this.ready;
  },
};

const movePanel = (id, target) => {
  const panel = byId(id);
  const container = byId(target);
  if (!panel || !container) throw new Error('Missing game UI node: ' + (!panel ? id : target));
  container.append(panel);
};
movePanel('status-section', 'hud-status');
movePanel('save-state', 'hud-save-indicator');
movePanel('save-label', 'hud-save');
movePanel('character-skill-hud', 'hud-skill-slot');
for (const id of ['camp-story-panel', 'camp-return-panel', 'camp-panel', 'character-skill-loadout',
  'workshop-panel', 'trinket-panel', 'talent-panel', 'camp-archive-panel', 'account-section',
  'save-manager-panel', 'saved-run-panel']) {
  movePanel(id, 'service-content');
}
movePanel('field-panel', 'expedition-overlay');
movePanel('pause-panel', 'expedition-overlay');
movePanel('save-error', 'error-content');

window.__nekaApp = app;
window.__nekaFormal = {
  ready: false,
  phaserVersion: Phaser.VERSION,
  snapshot() {
    const save = app.session.snapshot();
    const expeditionScene = app.game?.scene.getScene('Expedition');
    const campScene = app.game?.scene.getScene('Camp');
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
      activeCampService: app.activeCampService,
      nearbyCampNpc: campScene?.nearbyNpc?.id ?? null,
      campNpcPositions: campScene?.npcs ? Object.fromEntries(campScene.npcs.map(npc => [npc.id, npc.x])) : {},
      paused: Boolean(app.game?.scene.isActive('Pause')),
      phase: save?.expedition?.phase ?? 'camp',
      roomNumber: save?.expedition?.roomNumber ?? 0,
      spawnedDropSlots: save?.expedition?.spawnedDropSlots ?? [],
      claimedDropSlots: save?.expedition?.claimedDropSlots ?? [],
      pendingMaterials: save?.expedition?.pendingMaterials ?? null,
      reward: save?.expedition?.reward ?? null,
      resources: save?.expedition?.resources ?? null,
      liveResources: app.currentScene === 'Expedition' ? expeditionScene?.resourceSnapshot?.() ?? null : null,
      experienceEvents: save?.expedition?.experienceEvents ?? [],
      profileMaterials: save?.profile?.materials ?? null,
      weaponId: save?.expedition?.weapon?.weaponId ?? null,
      simulationTicks: expeditionScene?.metrics?.simulationTicks ?? 0,
      player: app.currentScene === 'Camp' && campScene?.player ? {
        x: campScene.player.x, y: campScene.player.y, facing: campScene.facing, grounded: true,
      } : expeditionScene?.player ? {
        x: expeditionScene.player.x,
        y: expeditionScene.player.y,
        facing: expeditionScene.actions.facing,
        velocityX: expeditionScene.player.body?.velocity.x ?? 0,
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
      characterSkill: expeditionScene?.characterSkillSnapshot?.() ?? null,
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
byId('save-manager-open').addEventListener('click', () => app.openSaveManager());
byId('save-manager-recovery').addEventListener('click', () => app.openSaveManager());
byId('save-create-confirm-button').addEventListener('click', () => app.confirmCreateSaveSlot());
byId('save-create-cancel-button').addEventListener('click', () => app.cancelCreateSaveSlot());
byId('service-window-close').addEventListener('click', () => app.closeCampService());
byId('service-window').addEventListener('cancel', event => {
  event.preventDefault();
  app.closeCampService();
});
byId('camp-story-ack').addEventListener('click', () => app.acknowledgeStory());
for (const input of document.querySelectorAll('input[name="difficulty"]')) input.addEventListener('change', () => app.render());
for (const input of document.querySelectorAll('[data-skill-passive]')) input.addEventListener('change', () => app.saveCharacterSkill('passiveId', input.value));
for (const input of document.querySelectorAll('[data-skill-active]')) input.addEventListener('change', () => app.saveCharacterSkill('activeId', input.value));
byId('craft-bow-button').addEventListener('click', () => app.craftBow());
byId('craft-trinket-button').addEventListener('click', () => app.craftTrinket());
byId('upgrade-trinket-button').addEventListener('click', () => app.upgradeTrinket());
byId('equip-trinket-button').addEventListener('click', () => app.equipTrinket('echo-buckle'));
byId('unequip-trinket-button').addEventListener('click', () => app.equipTrinket(null));
byId('ask-bow-clue').addEventListener('click', () => app.askSourceClue('bow'));
byId('ask-iron-clue').addEventListener('click', () => app.askSourceClue('ironScrap'));
byId('ask-crystal-clue').addEventListener('click', () => app.askSourceClue('forestCrystal'));
byId('ask-core-clue').addEventListener('click', () => app.askSourceClue('brokenTabletCore'));
for (const button of byId('talent-list').querySelectorAll('[data-talent]')) {
  button.addEventListener('click', () => app.learnTalent(button.dataset.talent));
}
byId('reset-talents-button').addEventListener('click', () => app.resetTalents());
byId('continue-button').addEventListener('click', () => app.resumeSavedRun());
byId('stay-in-camp-button').addEventListener('click', () => app.closeCampService());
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

app.render();
app.game = new Phaser.Game({
  type: Phaser.AUTO, parent: 'game', width: 1024, height: 576,
  backgroundColor: '#111116', pixelArt: true, antialias: false, roundPixels: true, banner: false,
  scale: { mode: Phaser.Scale.RESIZE },
  physics: { default: 'arcade', arcade: { customUpdate: true, fixedStep: false, gravity: { x: 0, y: 768 }, debug: false } },
  scene: [BootScene, CampScene, ExpeditionScene, PauseScene],
});
byId('phaser-version').textContent = 'Phaser ' + Phaser.VERSION;
