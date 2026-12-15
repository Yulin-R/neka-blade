export function renderSaveManagerView({
  document,
  slots,
  slotIds,
  currentScene,
  pendingSaveSlotId,
  saveManagerStatus,
  labels,
  onResumeSavedRun,
  onSelectSaveSlot,
  onRequestCreateSaveSlot,
}) {
  const {
    saveSlotStatusText,
    saveSlotMaterialNames,
    expeditionPhaseNames,
    weaponNames,
  } = labels;
  const list = document.getElementById('save-slot-list');
  list.replaceChildren();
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

      if (slot.active && summary.expedition && currentScene === 'Camp') {
        const resume = document.createElement('button');
        resume.className = 'primary-button';
        resume.type = 'button';
        resume.dataset.saveSlotAction = 'continue';
        resume.dataset.slotId = slot.id;
        resume.textContent = '继续本趟';
        resume.addEventListener('click', onResumeSavedRun);
        card.append(resume);
      } else if (!slot.active) {
        const select = document.createElement('button');
        select.className = 'secondary-button';
        select.type = 'button';
        select.dataset.saveSlotAction = 'select';
        select.dataset.slotId = slot.id;
        select.textContent = '切换到此存档';
        select.addEventListener('click', () => onSelectSaveSlot(slot.id));
        card.append(select);
      }
    } else if (slot.status === 'empty') {
      const create = document.createElement('button');
      create.className = 'secondary-button';
      create.type = 'button';
      create.dataset.saveSlotAction = 'create';
      create.dataset.slotId = slot.id;
      create.textContent = '在此新建存档';
      create.addEventListener('click', () => onRequestCreateSaveSlot(slot.id));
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

  const confirm = document.getElementById('save-create-confirmation');
  confirm.hidden = !pendingSaveSlotId;
  document.getElementById('save-create-confirm-message').textContent = pendingSaveSlotId
    ? '确认在存档槽 ' + (slotIds.indexOf(pendingSaveSlotId) + 1)
      + ' 创建新档？此操作只会写入空槽，不会覆盖其他存档。'
    : '';
  document.getElementById('save-create-confirm-button').textContent = pendingSaveSlotId
    ? '确认创建存档槽 ' + (slotIds.indexOf(pendingSaveSlotId) + 1) : '确认创建新档';
  document.getElementById('save-manager-status').textContent = saveManagerStatus ?? '';
  document.getElementById('service-window-return-hint').textContent = currentScene === 'Boot' ? '返回存档错误提示' : '返回营地';
}
