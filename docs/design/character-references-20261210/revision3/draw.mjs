import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const { createFigure } = await import(pathToFileURL(join(homedir(), '.codex/skills/pixelcore/assets/engine/anim/figure.js')).href);
const OUT = fileURLToPath(new URL('.', import.meta.url));
const C = {
  ink: 0x161c29, face: 0x101722, faceEdge: 0x222738,
  blueDark: 0x314a6a, blue: 0x547a9e, blueLight: 0x81afc5,
  greenDark: 0x334f49, green: 0x648570, greenLight: 0x9fb390,
  violetDark: 0x4b435d, violet: 0x82718e, violetLight: 0xb6a6be,
  ivory: 0xe2d9c9, ivoryShade: 0xaaadb0, gold: 0xd6b279,
  coral: 0xcf827b, coralShade: 0x925b68, eye: 0x82ced7, eyeLight: 0xc4e8e0,
  belt: 0x343846, boot: 0x414b58,
  steelDark: 0x536578, steel: 0x94a8b6, steelLight: 0xd2dce0,
  fiberDark: 0x626247, fiber: 0x9b9564, fiberLight: 0xc7bb85,
};
const css = n => '#' + n.toString(16).padStart(6, '0');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Each view is an independent composition of geometric masses. No image textures.
function drawCharacter(kind, view = 'front') {
  const palette = kind === 'wanderer' ? [C.blueDark, C.blue, C.blueLight] : kind === 'warden' ? [C.greenDark, C.green, C.greenLight] : [C.violetDark, C.violet, C.violetLight];
  const colors = { dark: palette[0], cloth: palette[1], light: palette[2], face: C.face, faceEdge: C.faceEdge, ivory: C.ivory, ivoryShade: C.ivoryShade, gold: C.gold, coral: C.coral, coralShade: C.coralShade, eye: C.eye, eyeLight: C.eyeLight, belt: C.belt, boot: C.boot, steelDark: C.steelDark, steel: C.steel, steelLight: C.steelLight, fiberDark: C.fiberDark, fiber: C.fiber, fiberLight: C.fiberLight };
  const parts = Object.fromEntries(Object.entries(colors).map(([key, color]) => [key, { ramp: [color, color], flat: true, seam: false }]));
  const f = createFigure({ size: [80, 80], root: [40, 70], parts, outline: C.ink, selout: false, light: [-.6, -.8], maxRects: 2048 });
  f.begin({ turn: 1 });
  const P = f.part;
  const poly = (name, points) => f.poly(points.map(p => p[0]), points.map(p => p[1]), points.length, P[name]);
  const rect = (name, x, v, w, h) => poly(name, [[x, v], [x + w, v], [x + w, v + h], [x, v + h]]);
  const eye = (x, v) => { rect('eye', x, v, 1, 3); rect('eyeLight', x, v + 1, 1, 1); };

  if (kind === 'mystic' && view === 'side') {
    // Tail, boots, far sleeve, short wrap, head, near sleeve: rear-to-front.
    poly('dark', [[-5, 8], [-13, 9], [-18, 14], [-17, 20], [-14, 23], [-14, 17], [-9, 15], [-3, 16]]);
    poly('light', [[-15, 15], [-17, 20], [-14, 23], [-14, 18], [-11, 17]]);
    rect('boot', -5, 0, 4, 6); rect('ivoryShade', -5, 0, 6, 2);
    rect('boot', 3, 0, 4, 5); rect('ivory', 3, 0, 7, 2);
    poly('dark', [[-5, 24], [-11, 20], [-12, 12], [-8, 9], [-3, 13], [5, 15], [6, 23]]);
    poly('cloth', [[-5, 26], [4, 25], [8, 9], [3, 6], [-5, 8], [-8, 19]]);
    poly('light', [[-5, 23], [-2, 24], [0, 9], [-4, 10]]);
    rect('belt', -5, 15, 11, 4); rect('coral', 4, 16, 3, 2);
    poly('dark', [[-8, 41], [-11, 48], [-10, 54], [-4, 49], [1, 42]]);
    poly('ivory', [[-9, 47], [-9, 51], [-5, 48], [-4, 45]]);
    poly('cloth', [[-10, 41], [-7, 46], [0, 47], [8, 42], [10, 35], [9, 27], [4, 24], [-6, 25], [-11, 33]]);
    poly('light', [[-8, 41], [-5, 44], [1, 44], [5, 41], [1, 40], [-4, 41]]);
    poly('face', [[3, 39], [8, 38], [10, 34], [9, 29], [4, 27], [2, 31]]);
    eye(6, 31);
    poly('ivoryShade', [[-5, 25], [0, 23], [5, 26], [5, 24], [0, 21], [-6, 23]]);
    poly('cloth', [[1, 23], [8, 23], [12, 18], [11, 11], [6, 9], [3, 13]]);
    poly('light', [[5, 22], [8, 21], [10, 17], [9, 13], [8, 17]]);
    rect('ivory', 7, 10, 4, 2);
    rect('gold', -1, 36, 3, 2);
  } else if (kind === 'mystic' && view === 'back') {
    rect('boot', -7, 0, 4, 6); rect('boot', 3, 0, 4, 6);
    rect('ivoryShade', -8, 0, 6, 2); rect('ivoryShade', 3, 0, 6, 2);
    poly('dark', [[-8, 11], [-17, 11], [-21, 16], [-20, 22], [-16, 25], [-17, 19], [-13, 17], [-6, 17]]);
    poly('light', [[-18, 15], [-20, 22], [-16, 25], [-17, 19], [-15, 17]]);
    poly('dark', [[-9, 25], [-16, 22], [-18, 13], [-11, 10], [-5, 14], [5, 14], [11, 10], [18, 13], [16, 22], [9, 25]]);
    poly('cloth', [[-7, 27], [7, 27], [11, 10], [6, 7], [-8, 8], [-11, 12]]);
    poly('light', [[-6, 26], [-2, 27], [-3, 12], [-8, 11]]);
    rect('belt', -10, 15, 20, 4);
    poly('coralShade', [[0, 17], [-7, 20], [-8, 15], [-1, 14], [6, 20], [8, 15], [1, 14]]);
    rect('coral', -2, 15, 4, 4);
    poly('gold', [[-1, 15], [-3, 6], [-1, 7], [1, 15]]);
    poly('ivoryShade', [[-10, 40], [-13, 53], [-7, 50], [-3, 44], [3, 44], [7, 50], [13, 53], [10, 39]]);
    poly('cloth', [[-13, 38], [-10, 44], [-4, 46], [4, 46], [10, 44], [13, 38], [12, 28], [7, 24], [-7, 24], [-12, 28]]);
    poly('light', [[-10, 39], [-7, 43], [-2, 44], [-3, 39], [-7, 36], [-8, 28], [-11, 30]]);
    poly('dark', [[5, 41], [9, 39], [10, 29], [5, 26], [3, 29]]);
    rect('gold', -1, 29, 2, 3); rect('gold', -2, 30, 4, 1);
    rect('ivory', -17, 11, 5, 2); rect('ivory', 12, 11, 5, 2);
  } else {
    // The three front designs share only their dark face and simple eye language.
    if (kind === 'mystic') {
      poly('dark', [[-7, 10], [-17, 10], [-22, 16], [-22, 22], [-18, 26], [-19, 20], [-15, 17], [-7, 17]]);
      poly('light', [[-20, 16], [-22, 22], [-18, 26], [-19, 20], [-16, 18]]);
    } else if (kind === 'wanderer') {
      poly('gold', [[-5, 25], [-13, 24], [-26, 28], [-23, 23], [-16, 20], [-6, 22]]);
      poly('ivoryShade', [[-6, 23], [-15, 18], [-23, 18], [-20, 15], [-13, 16], [-5, 21]]);
    } else {
      poly('dark', [[-8, 25], [-15, 23], [-16, 11], [-9, 10]]);
    }
    rect('boot', -7, 0, 4, 6); rect('boot', 3, 0, 4, 6);
    rect('ivoryShade', -8, 0, 6, 2); rect('ivory', 3, 0, 7, 2);
    if (kind === 'mystic') {
      poly('dark', [[-9, 25], [-15, 23], [-18, 13], [-12, 10], [-8, 15], [8, 15], [12, 10], [18, 13], [15, 23], [9, 25]]);
      poly('cloth', [[-6, 26], [6, 26], [10, 11], [5, 7], [0, 9], [-6, 7], [-10, 11]]);
      poly('light', [[-6, 25], [1, 20], [-2, 11], [-7, 10]]);
      poly('ivoryShade', [[-6, 26], [1, 21], [6, 26], [7, 24], [1, 18], [-7, 24]]);
      rect('belt', -9, 15, 18, 4); rect('coral', 4, 16, 4, 2);
      poly('gold', [[6, 15], [8, 7], [10, 6], [8, 15]]);
      rect('ivory', -16, 11, 5, 2); rect('ivory', 11, 11, 5, 2);
      poly('ivoryShade', [[-11, 40], [-14, 54], [-7, 50], [-2, 43], [3, 43], [8, 50], [14, 54], [11, 39]]);
      poly('coralShade', [[-11, 45], [-12, 51], [-7, 47], [-6, 43]]);
      poly('coral', [[9, 47], [12, 51], [11, 45], [7, 42]]);
      poly('cloth', [[-13, 38], [-10, 44], [-4, 46], [4, 46], [10, 44], [13, 38], [12, 28], [7, 24], [-7, 24], [-12, 28]]);
      poly('light', [[-10, 39], [-7, 43], [-2, 44], [-3, 39], [-7, 36], [-9, 29], [-11, 31]]);
      poly('faceEdge', [[-7, 37], [-4, 40], [4, 40], [8, 37], [8, 29], [4, 26], [-5, 26], [-8, 30]]);
      poly('face', [[-5, 36], [-2, 38], [4, 38], [6, 35], [6, 29], [3, 27], [-4, 27], [-6, 30]]);
      poly('light', [[-5, 41], [0, 44], [7, 42], [5, 38], [1, 39], [-1, 36]]);
      rect('gold', 8, 34, 3, 2); rect('coral', 9, 29, 1, 4);
      eye(-3, 30); eye(3, 30);
      // A small physical charm, rather than a large staff that defines a class.
      poly('gold', [[22, 23], [25, 26], [28, 23], [25, 20]]);
      rect('eyeLight', 24, 22, 2, 2); rect('coralShade', 24, 16, 2, 3);
    } else if (kind === 'wanderer') {
      poly('dark', [[-9, 26], [-15, 22], [-16, 15], [-12, 12], [-8, 15], [8, 15], [13, 13], [16, 16], [13, 24], [7, 26]]);
      poly('cloth', [[-7, 26], [8, 26], [11, 11], [5, 8], [1, 10], [-7, 8], [-11, 11]]);
      poly('light', [[-7, 24], [-2, 25], [-1, 12], [-6, 10]]);
      poly('belt', [[-7, 25], [-5, 26], [7, 15], [6, 12]]);
      // Small fitted plates sit over the strap and leave most of the jacket free to move.
      poly('steelDark', [[-13, 25], [-8, 25], [-6, 22], [-8, 20], [-15, 21], [-15, 23]]);
      poly('steel', [[-12, 24], [-8, 24], [-7, 22], [-9, 21], [-14, 22]]);
      rect('steelLight', -12, 23, 4, 1);
      poly('steelDark', [[1, 23], [7, 23], [9, 20], [8, 16], [3, 17], [0, 20]]);
      poly('steel', [[2, 22], [6, 22], [7, 20], [6, 18], [3, 19]]);
      rect('steelLight', 2, 21, 4, 1);
      rect('gold', -2, 22, 2, 3);
      poly('dark', [[-11, 38], [-7, 44], [1, 45], [9, 42], [13, 35], [11, 27], [6, 24], [-7, 25], [-12, 30]]);
      poly('cloth', [[-10, 37], [-6, 42], [1, 43], [8, 40], [10, 35], [8, 28], [5, 26], [-5, 26], [-9, 30]]);
      poly('light', [[-8, 37], [-5, 41], [0, 42], [-1, 39], [-6, 36], [-7, 30]]);
      poly('face', [[-5, 36], [-2, 39], [5, 38], [8, 34], [6, 28], [-4, 28], [-6, 31]]);
      // Open brow and short cheek plates keep the small face readable.
      poly('steelDark', [[-11, 36], [-10, 42], [-6, 46], [2, 47], [9, 43], [12, 37], [9, 35], [5, 39], [-4, 39], [-8, 35]]);
      poly('steel', [[-9, 38], [-8, 42], [-5, 45], [2, 45], [8, 42], [10, 38], [5, 40], [-4, 40]]);
      poly('steelLight', [[-7, 42], [-4, 45], [1, 45], [0, 43], [-4, 42], [-6, 39], [-8, 39]]);
      poly('steelLight', [[1, 45], [3, 45], [4, 40], [2, 40]]);
      poly('steelDark', [[-10, 37], [-7, 37], [-6, 31], [-8, 27], [-10, 29]]);
      poly('steel', [[-10, 36], [-8, 36], [-8, 30], [-9, 29]]);
      poly('steelDark', [[8, 37], [11, 36], [11, 30], [8, 27], [7, 31]]);
      poly('steel', [[9, 35], [10, 34], [10, 30], [8, 29]]);
      eye(-2, 31); eye(4, 31);
      poly('gold', [[-9, 25], [-5, 27], [5, 26], [9, 23], [4, 22], [-5, 23]]);
      rect('belt', 8, 10, 6, 7); rect('ivoryShade', 9, 14, 3, 1);
      rect('ivory', -15, 13, 4, 2);
    } else {
      poly('dark', [[-9, 27], [-15, 24], [-17, 15], [-13, 12], [-8, 15], [8, 15], [13, 12], [17, 15], [15, 24], [9, 27]]);
      poly('cloth', [[-7, 27], [7, 27], [11, 12], [8, 8], [2, 10], [-4, 8], [-11, 11]]);
      poly('light', [[-7, 25], [-3, 26], [-3, 14], [-8, 12]]);
      // Irregular vine backing with diagonal strips crossing like woven bark fiber.
      poly('fiberDark', [[-7, 25], [-9, 21], [-8, 18], [-5, 16], [4, 16], [8, 19], [7, 23], [4, 25]]);
      poly('fiber', [[-6, 23], [-7, 20], [-5, 18], [3, 17], [6, 19], [5, 22], [3, 24]]);
      poly('fiberLight', [[-6, 23], [-5, 24], [1, 18], [0, 17]]);
      poly('fiberLight', [[-3, 24], [-2, 25], [5, 19], [4, 18]]);
      poly('fiber', [[-7, 18], [-6, 17], [1, 24], [0, 25]]);
      poly('fiberLight', [[-3, 17], [-2, 16], [6, 22], [5, 23]]);
      poly('fiberDark', [[-5, 21], [-4, 20], [-2, 22], [-3, 23]]);
      poly('fiberDark', [[1, 19], [2, 18], [4, 20], [3, 21]]);
      rect('belt', -10, 13, 20, 4);
      rect('ivoryShade', -11, 8, 6, 7); rect('dark', -10, 9, 4, 4);
      rect('dark', 5, 8, 7, 7); rect('coral', 6, 13, 4, 2);
      poly('dark', [[-13, 35], [-11, 41], [-5, 45], [4, 45], [11, 41], [13, 35], [10, 27], [5, 25], [-7, 25], [-12, 29]]);
      poly('cloth', [[-11, 35], [-8, 41], [-3, 43], [3, 43], [9, 40], [11, 35], [8, 29], [4, 27], [-5, 27], [-9, 30]]);
      poly('light', [[-9, 36], [-6, 41], [-1, 42], [-3, 38], [-7, 35]]);
      poly('face', [[-6, 36], [-2, 39], [5, 38], [8, 34], [6, 29], [-4, 29], [-7, 32]]);
      // A broad forehead band wraps down both temples, below the branch ornament.
      poly('ivoryShade', [[-11, 40], [-8, 43], [7, 43], [11, 40], [10, 37], [5, 39], [-6, 39], [-10, 37]]);
      poly('gold', [[-10, 40], [-7, 42], [6, 42], [10, 40], [8, 38], [4, 39], [-5, 39], [-9, 38]]);
      rect('ivory', -6, 41, 11, 1);
      poly('gold', [[-11, 40], [-9, 39], [-8, 34], [-10, 33], [-12, 36]]);
      poly('gold', [[9, 40], [12, 39], [12, 35], [10, 33], [9, 35]]);
      poly('ivory', [[-1, 42], [2, 42], [4, 40], [1, 38], [-2, 40]]);
      eye(-2, 32); eye(4, 32);
      poly('gold', [[8, 39], [11, 43], [10, 49], [12, 51], [13, 47], [16, 48], [17, 46], [13, 44], [12, 40]]);
      rect('coral', 9, 36, 4, 2);
      rect('ivory', -16, 13, 4, 2); rect('ivory', 12, 13, 4, 2);
    }
  }
  f.finish();
  const boxes = [];
  f.draw({ rect(x, y, w, h, color) {
    assert([x, y, w, h].every(Number.isInteger));
    assert(w > 0 && h > 0);
    boxes.push({ x, y, w, h, color });
  } }, 36, 64);
  const stats = f.stats();
  assert.equal(stats.dropped, 0);
  assert(boxes.length > 50);
  const actual = new Set(boxes.map(r => r.color));
  const bounds = [...f.bounds(36, 64, new Float64Array(4))];
  return { boxes, colors: actual.size, bounds, label: `${kind}:${view}` };
}

function rectMarkup(art) { return art.boxes.map(r => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${css(r.color)}"/>`).join(''); }
function symbol(id, art) { return `<symbol id="${id}" viewBox="0 0 72 72">${rectMarkup(art)}</symbol>`; }
function use(id, x, y, scale) { return `<use href="#${id}" x="${x}" y="${y}" width="${72 * scale}" height="${72 * scale}"/>`; }
function text(value, x, y, size = 16, color = '#dddacf', extra = '') { return `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" ${extra}>${esc(value)}</text>`; }
function svgOpen(title, defs) { return `<svg xmlns="http://www.w3.org/2000/svg" width="1152" height="720" viewBox="0 0 1152 720" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title><defs>${defs}</defs><rect width="1152" height="720" fill="#222c35"/><g font-family="'Microsoft YaHei',system-ui,sans-serif">`; }
const heroes = ['wanderer', 'warden', 'mystic'].map(k => drawCharacter(k));
const turns = ['front', 'side', 'back'].map(v => drawCharacter('mystic', v));
const defs = heroes.map((a, i) => symbol('hero' + i, a)).join('');
let board = svgOpen('Neka Blade 第三版 · 原创精灵角色方向', defs);
board += text('NEKA BLADE', 48, 49, 15, '#9baeb6', 'letter-spacing="3"');
board += text('小尺寸精灵 · 角色方向样稿', 48, 91, 30);
board += text('03 / 根据网上官方实机画面重新校准', 1104, 55, 14, '#9baeb6', 'text-anchor="end"');
board += text('尚未定稿', 1104, 88, 15, '#cfb99a', 'text-anchor="end"');
const names = ['浪客', '林卫', '星术师'];
const sub = ['局部轻甲 / 双飘带 / 斜挎小包', '藤纤维布甲 / 加宽头环 / 模块腰挂', '兽耳短羽织 / 非对称腰封 / 星符'];
for (let i = 0; i < 3; i++) {
  const x = 28 + i * 376;
  board += `<rect x="${x}" y="127" width="344" height="449" rx="5" fill="#293741"/>`;
  board += `<rect x="${x + 24}" y="478" width="296" height="2" fill="#4b6068"/>`;
  board += `<g shape-rendering="crispEdges">${use('hero' + i, x - 44, 94, 6)}</g>`;
  board += text(names[i], x + 172, 523, 23, '#eee8d9', 'text-anchor="middle"');
  board += text(sub[i], x + 172, 554, 13, '#adbbc0', 'text-anchor="middle"');
  board += `<g shape-rendering="crispEdges">${use('hero' + i, x + 20, 597, 1)}</g>`;
  board += text(`1× / ${heroes[i].bounds[2]}×${heroes[i].bounds[3]} 像素轮廓`, x + 104, 630, 13, '#adbbc0');
}
board += text('原创造型提案 · 共用武器池 · 未修改游戏角色或玩法', 48, 692, 13, '#9baeb6');
board += '</g></svg>';

let model = svgOpen('星术师 · 夜游星狐 · 三视角方向样稿', turns.map((a, i) => symbol('turn' + i, a)).join(''));
model += text('星术师 / 夜游星狐', 48, 62, 28);
model += text('短羽织、宽袖、腰封和兽耳构成轮廓；黑色面部与亮眼维持小尺寸辨识度', 48, 101, 16, '#adbbc0');
for (let i = 0; i < 3; i++) {
  const x = 28 + i * 376;
  model += `<rect x="${x}" y="135" width="344" height="466" rx="5" fill="#293741"/>`;
  model += `<g shape-rendering="crispEdges">${use('turn' + i, x - 44, 115, 6)}</g>`;
  model += `<rect x="${x + 24}" y="499" width="296" height="2" fill="#4b6068"/>`;
  model += text(['正面', '侧面', '背面'][i], x + 172, 545, 23, '#eee8d9', 'text-anchor="middle"');
  model += text(['两点亮眼 / 交叠领口 / 星形挂符', '收窄脸部开口 / 宽袖 / 短尾', '完整后脑 / 腰封结 / 无五官'][i], x + 172, 576, 13, '#adbbc0', 'text-anchor="middle"');
}
model += text('这是一种服装与风格方向，不决定角色性别、年龄或种族；三个视角分别绘制。', 48, 655, 15, '#adbbc0');
model += text('6× 整数放大 / Pixelcore 几何构造 / SVG 矩形像素簇', 48, 693, 13, '#9baeb6');
model += '</g></svg>';

const native = `<svg xmlns="http://www.w3.org/2000/svg" width="216" height="72" viewBox="0 0 216 72" shape-rendering="crispEdges">${heroes.map((a, i) => `<g transform="translate(${72 * i} 0)">${rectMarkup(a)}</g>`).join('')}</svg>`;
const mysticNative = `<svg xmlns="http://www.w3.org/2000/svg" width="216" height="72" viewBox="0 0 216 72" shape-rendering="crispEdges">${turns.map((a, i) => `<g transform="translate(${72 * i} 0)">${rectMarkup(a)}</g>`).join('')}</svg>`;
for (const [name, data] of [['lineup.svg', board], ['mystic-views.svg', model], ['native-scale.svg', native], ['mystic-native.svg', mysticNative]]) {
  assert(!/<image\b|data:image/.test(data));
  writeFileSync(join(OUT, name), data + '\n');
}
const verification = { generated: ['lineup.svg', 'mystic-views.svg', 'native-scale.svg', 'mystic-native.svg'], shapes: [...heroes, ...turns].map(a => ({ id: a.label, colors: a.colors, bounds: a.bounds, rects: a.boxes.length })), vectorOnly: true, integerCoordinates: true, digest: createHash('sha256').update(board + model + native + mysticNative).digest('hex') };
writeFileSync(join(OUT, 'verification.json'), JSON.stringify(verification, null, 2) + '\n');
console.log(JSON.stringify(verification, null, 2));
