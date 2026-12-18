import { mountNpcReviewer } from '/art/archivist-npc/showcase.js';

const ui = {
  tabs: [...document.querySelectorAll('[data-page]')],
  panels: [...document.querySelectorAll('[data-page-panel]')],
  assetCount: document.querySelector('#asset-count'),
  npcProfile: document.querySelector('#page-npc-profile'),
};

const npcs = {
  'npc-bulo': {
    id: 'smith', name: '布洛', title: '铁匠', service: '工坊与装备',
    eyebrow: 'CAMP NPC · SMITH',
    intro: '查看正式游戏中的铁匠模型与锻造动作，对照角色设定、动作稿和工坊道具。',
    silhouette: '矮身 · 低炉帽 · 厚围裙与铁锤',
    palette: '深蓝工作服 · 炉火橙与金属色',
    previewTitle: '营地工坊',
    scene: 'forge',
    stageLabel: '守望营地 · 工坊',
    stageCaption: '程序像素簇 · 工匠模型',
    serviceAction: '锻造',
    controlCopy: '切换姿态，检查布洛的铁锤、围裙和锻造火星轮廓。',
    referenceCopy: '对照布洛的造型稿、锤击动作和工坊器具。',
    modeDetails: {
      idle: '待机循环 · 整理工具与铁砧',
      greet: '迎接动作 · 停下手中锻造并回应',
      service: '锻造动作 · 抬锤、落锤与火星',
      reset: '复位动作 · 收锤并回到工坊待机',
    },
    legend: [
      { color: '#f2a454', text: '炉火暖橙与锻造火星' },
      { color: '#8798ae', text: '铁锤、钢料与工具' },
      { color: '#704630', text: '厚围裙与工匠皮具' },
    ],
    assets: '布洛 · 铁匠',
  },
  'npc-miru': {
    id: 'keeper', name: '弥露', title: '档案员', service: '档案与调查',
    eyebrow: 'ROOT ARCHIVE · CAMP KEEPER',
    intro: '用正式游戏中的像素绘制查看档案员姿态，切换动作并对照原始设定与后续资产。',
    silhouette: '短身 · 大兜帽 · 近身账本',
    palette: '靛蓝与紫色 · 青色眼点',
    previewTitle: '营地档案角',
    scene: 'archive',
    stageLabel: '守望营地 · 档案角',
    stageCaption: '程序像素簇 · 档案员模型',
    serviceAction: '查阅',
    controlCopy: '选择动作查看账本从左向右展开、合拢与卷宗摆动。',
    referenceCopy: '档案员设定、账本动作和树根书屋道具参考。',
    modeDetails: {
      idle: '待机循环 · 呼吸与眼部微光',
      greet: '迎接动作 · 举袖与轻微点头',
      service: '查阅档案 · 左页先开、右页跟进',
      reset: '复位动作 · 收手并回到站姿',
    },
    legend: [
      { color: '#6fe6f2', text: '青色眼点与档案微光' },
      { color: '#a18bf7', text: '蓝紫分层长袍' },
      { color: '#ebc98c', text: '羊皮纸与卷宗暖色' },
    ],
    assets: '弥露 · 档案员',
  },
  'npc-lanzhi': {
    id: 'trainer', name: '岚枝', title: '导师', service: '修习与天赋',
    eyebrow: 'CAMP NPC · TRAINER',
    intro: '查看正式游戏中的导师模型与教学动作，对照角色设定、练习器械和姿态参考。',
    silhouette: '短身 · 束头巾 · 绑腿与练习杆',
    palette: '蓝灰与靛蓝 · 暖赭点缀',
    previewTitle: '营地训练场',
    scene: 'training',
    stageLabel: '守望营地 · 训练场',
    stageCaption: '程序像素簇 · 导师模型',
    serviceAction: '示范',
    controlCopy: '切换姿态，检查练习杆、短练功衣和简短教学示范。',
    referenceCopy: '对照岚枝的角色设定、六姿态动作稿和训练器械。',
    modeDetails: {
      idle: '待机循环 · 检查布靶并调整握位',
      greet: '迎接动作 · 转向玩家作简短回应',
      service: '修习示范 · 放低练习杆并展示动作',
      reset: '复位动作 · 收势并回到稳站姿',
    },
    legend: [
      { color: '#6f88aa', text: '蓝灰练功衣与袖口' },
      { color: '#cc8958', text: '头巾与暖赭腰带' },
      { color: '#ae8757', text: '练习杆与木刀' },
    ],
    assets: '岚枝 · 导师',
  },
  'npc-loren': {
    id: 'warden', name: '洛恩', title: '守卫', service: '地图与出征',
    eyebrow: 'CAMP NPC · WARDEN',
    intro: '查看正式游戏中的巡守模型与查图动作，对照角色设定、地图和巡守道具。',
    silhouette: '短身 · 白发 · 巡守披肩与地图',
    palette: '海军蓝与冷灰 · 羊皮纸点亮',
    previewTitle: '营地地图桌',
    scene: 'map',
    stageLabel: '守望营地 · 地图桌',
    stageCaption: '程序像素簇 · 巡守模型',
    serviceAction: '指路',
    controlCopy: '切换姿态，检查地图展开、查线、收笔和指路动作。',
    referenceCopy: '对照洛恩的角色设定、六姿态动作稿和巡守道具。',
    modeDetails: {
      idle: '待机循环 · 低头查图并沿路线描线',
      greet: '迎接动作 · 停笔并转向玩家',
      service: '地图指引 · 收笔抬身并指出道路',
      reset: '复位动作 · 放低手势并回到查图',
    },
    legend: [
      { color: '#7184a4', text: '海军蓝披肩与巡守外套' },
      { color: '#e0cb9c', text: '展开的羊皮纸地图' },
      { color: '#b78c60', text: '图筒、旅行杖与铜件' },
    ],
    assets: '洛恩 · 守卫',
  },
};

let gallery;
let npcReviewer;
let activeNpcId;

function showPage(pageId) {
  const npc = npcs[pageId];
  const panelId = npc ? 'npc-profile' : pageId;
  for (const tab of ui.tabs) {
    const active = tab.dataset.page === pageId;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  }
  for (const panel of ui.panels) {
    const active = panel.dataset.pagePanel === panelId;
    panel.hidden = !active;
    panel.classList.toggle('is-active', active);
  }
  if (npc && gallery) {
    renderNpcPage(pageId, npc);
    history.replaceState(null, '', `${location.pathname}?npc=${pageId.slice(4)}`);
  } else if (gallery) {
    npcReviewer?.destroy();
    npcReviewer = null;
    activeNpcId = null;
    renderGalleryPage(pageId);
    history.replaceState(null, '', `${location.pathname}?page=${pageId}`);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderGalleryPage(pageId) {
  const page = gallery.pages.find(item => item.id === pageId);
  const panel = document.querySelector(`[data-page-panel="${pageId}"]`);
  if (!page || !panel || panel.dataset.rendered === 'true') return;
  panel.dataset.rendered = 'true';
  panel.append(createPageIntro(page));

  for (const group of page.groups) {
    const section = document.createElement('section');
    section.className = 'catalog-group';
    const heading = document.createElement('header');
    heading.className = 'catalog-heading';
    const titleBlock = document.createElement('div');
    const eyebrow = document.createElement('span');
    eyebrow.className = 'section-index';
    eyebrow.textContent = 'ASSET GROUP';
    const title = document.createElement('h2');
    title.textContent = group.title;
    titleBlock.append(eyebrow, title);
    const description = document.createElement('p');
    description.textContent = group.description;
    heading.append(titleBlock, description);

    const grid = document.createElement('div');
    grid.className = 'catalog-grid';
    for (const asset of group.assets) grid.append(createAssetCard(asset));
    section.append(heading, grid);
    panel.append(section);
  }
}

function createPageIntro(page) {
  const header = document.createElement('header');
  header.className = 'page-intro';
  const copy = document.createElement('div');
  const eyebrow = document.createElement('p');
  eyebrow.className = 'eyebrow';
  eyebrow.textContent = page.eyebrow;
  const title = document.createElement('h1');
  title.textContent = page.title;
  const description = document.createElement('p');
  description.className = 'intro-copy';
  description.textContent = page.intro;
  copy.append(eyebrow, title, description);

  const count = document.createElement('span');
  count.className = 'catalog-count';
  const total = page.groups.reduce((sum, group) => sum + group.assets.length, 0);
  count.textContent = `${total} 项资产`;
  header.append(copy, count);
  return header;
}

function createAssetCard(asset) {
  const card = document.createElement('figure');
  card.className = 'catalog-card';

  const frame = document.createElement('a');
  frame.className = 'catalog-image';
  frame.href = `/${asset.path}`;
  frame.target = '_blank';
  frame.rel = 'noreferrer';
  frame.setAttribute('aria-label', `打开原图：${asset.title}`);
  const image = document.createElement('img');
  image.src = `/${asset.path}`;
  image.alt = asset.alt;
  image.loading = 'lazy';
  frame.append(image);

  const caption = document.createElement('figcaption');
  const meta = document.createElement('div');
  meta.className = 'catalog-meta';
  const status = document.createElement('span');
  status.textContent = asset.status;
  meta.append(status);
  if (asset.source) meta.append(createAssetLink(asset.source, '源稿 ↗'));
  if (asset.prompt) meta.append(createAssetLink(asset.prompt, '提示词 ↗'));

  const title = document.createElement('strong');
  title.textContent = asset.title;
  const note = document.createElement('small');
  note.textContent = asset.note ?? '';
  caption.append(meta, title, note);
  card.append(frame, caption);
  return card;
}

function createAssetLink(path, label) {
  const link = document.createElement('a');
  link.href = `/${path}`;
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.textContent = label;
  return link;
}

function renderNpcPage(pageId, npc) {
  if (activeNpcId === pageId && npcReviewer) return;
  activeNpcId = pageId;
  npcReviewer?.destroy();
  ui.npcProfile.setAttribute('aria-labelledby', `tab-${pageId}`);
  const group = gallery.pages.find(page => page.id === 'npcs')?.groups
    .find(item => item.title === npc.assets);
  const assets = group?.assets ?? [];
  npcReviewer = mountNpcReviewer(ui.npcProfile, npc, assets, createAssetCard);
}

async function loadGallery() {
  const response = await fetch('/art/game-assets-showcase/gallery-assets.json');
  if (!response.ok) throw new Error(`资产清单读取失败：${response.status}`);
  gallery = await response.json();
  if (!Array.isArray(gallery.pages)) throw new Error('资产清单格式无效');

  const total = gallery.pages.reduce(
    (sum, page) => sum + page.groups.reduce((groupSum, group) => groupSum + group.assets.length, 0),
    0,
  );
  ui.assetCount.textContent = `${total + 2} 项图像资产 · 4 个 NPC 专页`;
  const params = new URLSearchParams(location.search);
  const requestedPage = params.has('npc') ? `npc-${params.get('npc')}` : params.get('page');
  showPage(npcs[requestedPage] || gallery.pages.some(page => page.id === requestedPage)
    ? requestedPage
    : 'npc-bulo');
}

for (const tab of ui.tabs) {
  tab.addEventListener('click', () => showPage(tab.dataset.page));
  tab.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const index = ui.tabs.indexOf(tab);
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? ui.tabs.length - 1
        : (index + (event.key === 'ArrowRight' ? 1 : ui.tabs.length - 1)) % ui.tabs.length;
    ui.tabs[next].focus();
    showPage(ui.tabs[next].dataset.page);
  });
}

loadGallery().catch(error => {
  ui.assetCount.textContent = '资产索引读取失败';
  console.error(error);
});

window.addEventListener('pagehide', () => npcReviewer?.destroy());
