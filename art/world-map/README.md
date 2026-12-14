# 巡守旧图 · Phaser 大地图素材

2026-12-10。两层地图、像素素材与独立 Phaser 4.2.1 交互预览。世界图只有营地和森之王庭，地区图只有断碑外缘可选择；王庭深处是未开放方向，其他地区留白。此包不含横版战斗房、实际营地或远征结算。

## 查看

在项目根运行：

```powershell
node art/world-map/server.mjs
```

打开本机 8580 端口的 /phaser/。默认 2×；可选 1×／3×、白模和点击范围。点击世界图的森之王庭进入内图；方向键选节点、Enter 确认、Esc 回世界。底部“路线预览”只输出既定三房路线，不会启动冻结 Demo。

根路径是 pixelcore 光照审阅页；该引擎在本机硬件 GPU 的 composite 着色器链接失败，审阅截图使用 SwiftShader 软件 WebGL2。最终 Phaser 只加载 PNG／JSON，不依赖 pixelcore 着色器。

## 文件与坐标

| 文件 | 用途 |
|---|---|
| assets/world-base.png / forest-base.png | 640×360 地图桌与未绘纸面，左上原点 |
| assets/world-routes.png / forest-routes.png | 同尺寸透明路线层 |
| assets/landmark-*.png | 营地、王庭拱门、断碑、未开放方向，独立 64×64 透明图，中心原点 |
| assets/map-data.json | 地区、节点、坐标、路线、准入占位和选择行为 |
| assets/manifest.json | 色板、光照、尺寸和文件清单 |
| phaser/WorldMapScene.js | 可接入的 Scene 工厂 |
| access.mjs | 预览准入校验；正式规则与存档仍由游戏提供 |
| art.js / build.mjs | 固定种子 pixelcore 几何、材质、法线与 PNG 重建 |
| world-preview.png / forest-preview.png | 无文字的素材组合示意 |
| 本地导出（不入 Git） | world-map-phaser.zip；素材、Scene、接入说明与入口校验均保留在本目录 |

原生 640×360；贴图只做整数倍 nearest 显示，避免非整数缩放。中文文字由 Phaser 实时渲染，未烘焙到地图。贴图已计算左上光照，不再叠第二遍场景光照；固定种子 20261210。地图尺寸独立于战斗关卡的 32px 网格。

## 接入已有 Phaser 工程

将 assets/、phaser/WorldMapScene.js 和 access.mjs 保持相对位置复制到工程；或传入自己的素材 URL。Scene 会预加载八张 PNG 与一份 JSON。

```js
import Phaser from 'phaser';
import { createWorldMapScene } from './world-map/phaser/WorldMapScene.js';

const MapScene = createWorldMapScene(Phaser, {
  key: 'ExpeditionMap',
  assetBase: '/assets/world-map/',
  progress: { level: currentCharacter.level, story: completedStoryIds, normalClears: normalClearIds },
  onCamp() { /* 由正式游戏切换营地 */ },
  onExpedition({ regionId, dungeonId, difficulty }) {
    // 正式入口应再次调用统一准入规则，再开始远征。
  }
});
game.scene.add('ExpeditionMap', MapScene, true);
```

onExpedition 也会发出 Scene 的 expedition-selected 事件；二者选一种接管，避免重复开局。Scene 公开 setView('world'|'forest')、setProgress()、setWhitebox()、setHitboxes()。

地区和副本准入都生效。未开放优先于等级条件；已制作但条件不足返回所有未满足原因。minLevel/recommendedLevel 当前为 null，表示尚未配置，不能把 null 当正式无限制规则；生产接入时先依据成长专题填写具体门槛。高难需普通通关的条件字段已经可读，但此包仅提供普通路线预览，没有高难选择按钮。

“地区发现／主线共享、角色等级独立”由调用方提供的进度数据负责；地图不读写 localStorage，不发经验、材料或解锁，不伪造主线完成。新地区作为新内容逐步补绘，不按留白面积预先承诺数量。

## 验证与重建

```powershell
node art/world-map/build.mjs
node art/world-map/verify.mjs
node art/world-map/browser-check.mjs
```

前两条需要本机 pixelcore（默认用户目录 .codex/skills/pixelcore，可通过 PIXELCORE_DIR 指定）；浏览器检查需要已启动的8580服务器、已安装 Chrome 和项目 Playwright。交付使用安装在项目内的 Phaser 4.2.1，没有新增依赖。

报告在 evidence/assets-check.json 与 evidence/browser-check.json。包括重复重建字节相同、硬透明、尺寸、色数、节点边界、两层切换、鼠标／键盘、未开放拦截、地区＋副本条件、白模、整数显示、窄屏与静止帧。软件检查不代表地图审美、真人导航或正式玩法已经验收。

## 后续

正式入口前还需：接营地地图桌与主线状态、填等级／推荐等级和剧情文案、连接真实远征、选择正式中文像素字体。此版是可修改的视觉与交互草案，保留可重建源文件。
