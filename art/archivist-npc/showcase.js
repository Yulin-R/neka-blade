import { drawNpcAnimation, getNpcAnimationPose } from '/src/presentation/character-animation.js';

const modeOrder = ['idle', 'greet', 'service', 'reset'];
const modeSymbols = { idle: '◌', greet: '↗', service: '▤', reset: '↶' };
const modeNames = { idle: '待机', greet: '迎接', service: '职业动作', reset: '复位' };

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

export function mountNpcReviewer(panel, npc, assets, renderAssetCard) {
  const state = {
    mode: 'idle',
    tick: 0,
    speed: 1,
    playing: true,
    automatic: false,
    cycleElapsed: 0,
  };

  panel.replaceChildren();
  const intro = document.createElement('section');
  intro.className = 'intro npc-intro';
  intro.innerHTML = `<div>
    <p class="eyebrow">${escapeHtml(npc.eyebrow)}</p>
    <h1>${escapeHtml(npc.name)} <span>/</span> ${escapeHtml(npc.title)}</h1>
    <p class="intro-copy">${escapeHtml(npc.service)} · ${escapeHtml(npc.intro)}</p>
  </div>
  <div class="silhouette-note">
    <span class="note-icon">✦</span>
    <span><strong>${escapeHtml(npc.silhouette)}</strong><small>${escapeHtml(npc.palette)}</small></span>
  </div>`;

  const layout = document.createElement('section');
  layout.className = 'showcase-layout';
  layout.setAttribute('aria-label', `${npc.name}动画预览和控制`);
  layout.innerHTML = `<article class="preview-card">
    <header class="card-heading">
      <div><span class="section-index">01 / LIVE PREVIEW</span><h2>${escapeHtml(npc.previewTitle)}</h2></div>
      <span id="render-status" class="render-status"><i></i>正在启动</span>
    </header>
    <div class="stage" data-scene="${escapeHtml(npc.scene)}" aria-label="${escapeHtml(npc.stageLabel)}">
      <div class="stage-glow"></div>
      <div class="scene-dressing" aria-hidden="true"><i></i><b></b></div>
      <div class="stage-label"><span class="status-led"></span>${escapeHtml(npc.stageLabel)}</div>
      <div class="canvas-caption">${escapeHtml(npc.stageCaption)}</div>
      <div id="npc-canvas" role="img" aria-label="${escapeHtml(npc.name)}${escapeHtml(npc.title)}的运行时像素动画"></div>
      <div class="floor" aria-hidden="true"></div>
      <div class="platform" aria-hidden="true"></div>
    </div>
    <footer class="preview-footer">${npc.legend.map(item =>
      `<span><b class="legend-dot" style="--legend:${escapeHtml(item.color)}"></b>${escapeHtml(item.text)}</span>`,
    ).join('')}</footer>
  </article>
  <aside class="control-card" aria-label="${escapeHtml(npc.name)}动画控制">
    <header class="card-heading">
      <div><span class="section-index">02 / ANIMATION</span><h2>姿态控制</h2></div>
      <span id="pose-name" class="pose-tag">待机</span>
    </header>
    <p class="control-copy">${escapeHtml(npc.controlCopy)}</p>
    <div class="pose-grid" role="group" aria-label="选择动画姿态">
      ${modeOrder.map(mode => `<button class="pose-button${mode === 'idle' ? ' is-active' : ''}" type="button" data-mode="${mode}" aria-pressed="${mode === 'idle'}">
        <span class="pose-glyph">${modeSymbols[mode]}</span>
        <span><strong>${escapeHtml(mode === 'service' ? npc.serviceAction : modeNames[mode])}</strong><small>${escapeHtml(npc.modeDetails[mode])}</small></span>
        <kbd>${String(modeOrder.indexOf(mode) + 1).padStart(2, '0')}</kbd>
      </button>`).join('')}
    </div>
    <div class="playback-row">
      <button id="play-toggle" class="play-button" type="button" aria-pressed="true"><span id="play-icon">Ⅱ</span><span id="play-label">暂停</span></button>
      <label class="speed-control" for="speed-select"><span>动作速度</span><select id="speed-select">
        <option value="0.65">慢速</option><option value="1" selected>标准</option><option value="1.4">快速</option>
      </select></label>
    </div>
    <button id="auto-demo" class="auto-button" type="button" aria-pressed="false"><span>⟳</span> 自动轮播四种姿态</button>
    <div class="motion-readout"><span>当前动作</span><strong id="motion-readout">${escapeHtml(npc.modeDetails.idle)}</strong><span class="readout-live"><i></i>实时预览</span></div>
    <div class="note-box"><span>i</span><p>预览调用正式 Camp 使用的 Phaser 绘制函数；概念图和动作稿用于对照，不是播放中的精灵帧。</p></div>
  </aside>`;

  const references = document.createElement('section');
  references.className = 'assets-section npc-assets-section';
  references.setAttribute('aria-labelledby', 'npc-assets-title');
  references.innerHTML = `<header class="assets-heading">
    <div><span class="section-index">03 / ART REFERENCES</span><h2 id="npc-assets-title">设定与动作参考</h2></div>
    <p>${escapeHtml(npc.referenceCopy)}</p>
  </header>`;
  const assetGrid = document.createElement('div');
  assetGrid.className = 'asset-grid npc-reference-grid';
  for (const asset of assets) assetGrid.append(renderAssetCard(asset));
  references.append(assetGrid);
  panel.append(intro, layout, references);

  const canvasParent = panel.querySelector('#npc-canvas');
  const status = panel.querySelector('#render-status');
  const modeTag = panel.querySelector('#pose-name');
  const motionReadout = panel.querySelector('#motion-readout');
  const playButton = panel.querySelector('#play-toggle');
  const playIcon = panel.querySelector('#play-icon');
  const playLabel = panel.querySelector('#play-label');
  const speedSelect = panel.querySelector('#speed-select');
  const autoButton = panel.querySelector('#auto-demo');
  const modeButtons = [...panel.querySelectorAll('[data-mode]')];

  function setMode(mode, resetClock = true, stopAutomatic = true) {
    state.mode = mode;
    if (resetClock) state.tick = 0;
    if (stopAutomatic) {
      state.automatic = false;
      autoButton.classList.remove('is-active');
      autoButton.setAttribute('aria-pressed', 'false');
    }
    modeTag.textContent = mode === 'service' ? npc.serviceAction : modeNames[mode];
    motionReadout.textContent = npc.modeDetails[mode];
    state.cycleElapsed = 0;
    for (const button of modeButtons) {
      const active = button.dataset.mode === mode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }

  function setPlaying(playing) {
    state.playing = playing;
    playButton.setAttribute('aria-pressed', String(playing));
    playIcon.textContent = playing ? 'Ⅱ' : '▶';
    playLabel.textContent = playing ? '暂停' : '播放';
  }

  function onModeClick(event) {
    const button = event.target.closest('[data-mode]');
    if (button && panel.contains(button)) setMode(button.dataset.mode);
  }

  function onPlayClick() { setPlaying(!state.playing); }
  function onSpeedChange() { state.speed = Number(speedSelect.value); }
  function onAutoClick() {
    state.automatic = !state.automatic;
    autoButton.classList.toggle('is-active', state.automatic);
    autoButton.setAttribute('aria-pressed', String(state.automatic));
    if (state.automatic) setMode('idle', true, false);
  }

  panel.addEventListener('click', onModeClick);
  playButton.addEventListener('click', onPlayClick);
  speedSelect.addEventListener('change', onSpeedChange);
  autoButton.addEventListener('click', onAutoClick);

  class NpcReviewScene extends window.Phaser.Scene {
    constructor() { super({ key: `NpcReview-${npc.id}` }); }

    create() {
      this.cameras.main.setBackgroundColor('rgba(0,0,0,0)');
      this.cameras.main.setZoom(1.55);
      this.characterGraphics = this.add.graphics().setDepth(2);
      status.innerHTML = '<i></i> Phaser 正在渲染';
      status.classList.add('is-ready');
      window.__npcShowcase = { game: this.game, npc: npc.id, state };
    }

    update(_time, delta) {
      const elapsed = Math.min(delta, 50);
      if (state.playing) {
        state.tick += elapsed * state.speed * 0.06;
        if (state.automatic) {
          state.cycleElapsed += elapsed;
          if (state.cycleElapsed >= 3000) {
            const index = modeOrder.indexOf(state.mode);
            setMode(modeOrder[(index + 1) % modeOrder.length], true, false);
          }
        } else if (state.mode === 'reset' && state.tick >= 18) {
          setMode('idle', true, false);
        }
      }
      drawNpcAnimation(this.characterGraphics, 90, 124, npc.id, getNpcAnimationPose(
        npc.id, Math.floor(state.tick), state.mode,
      ));
    }
  }

  const game = new window.Phaser.Game({
    type: window.Phaser.WEBGL,
    parent: canvasParent,
    width: 180,
    height: 150,
    transparent: true,
    antialias: false,
    pixelArt: true,
    roundPixels: true,
    render: { pixelArt: true, antialias: false, roundPixels: true, transparent: true },
    scale: { mode: window.Phaser.Scale.FIT, autoCenter: window.Phaser.Scale.CENTER_BOTH },
    scene: [NpcReviewScene],
    banner: false,
  });

  return {
    destroy() {
      panel.removeEventListener('click', onModeClick);
      playButton.removeEventListener('click', onPlayClick);
      speedSelect.removeEventListener('change', onSpeedChange);
      autoButton.removeEventListener('click', onAutoClick);
      game.destroy(true);
      if (window.__npcShowcase?.state === state) delete window.__npcShowcase;
    },
  };
}
