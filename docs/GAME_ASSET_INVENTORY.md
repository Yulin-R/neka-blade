# 游戏资产与目录清单

盘点日期：2026-12-15。范围是当前工作区磁盘上的文件，不是 Git 提交中的完整历史版本。当前分支为 `codex/neka-blade-role-refactor`；此工作区有大量未提交改动和删除，因此文件数可能与提交记录、其他 worktree 或过去的截图不一致。

这里区分四类内容：

- **正式运行时**：正式入口会加载或执行的文件。
- **设计源稿**：供美术、策划或开发参考，不会因为放在仓库里就自动进入游戏。
- **预览与制作过程**：独立预览器、导出包、诊断图和制作轮次。
- **验收证据**：带日期的截图、录像、JSON 与日志，说明某次检查发生过，不是游戏资产。

## 目录总览

| 目录 | 当前文件数 | 用途 |
|---|---:|---|
| `src/` | 38 | 正式 Phaser 游戏源码 |
| `art/` | 203 | 正式森之王庭素材、世界地图草案和美术制作资料 |
| `assets/vendor/` | 248 | Kenney 第三方 Pixel Platformer 原包与单图，正式版目前未引用 |
| `demo/` | 134 | 独立、冻结的旧版 Canvas Demo |
| `docs/` | 70 | 设计规范、原稿和项目决策 |
| `tests/` | 40 | 正式版自动化测试与测试辅助文件 |
| `evidence/` | 5,102 | 日期化截图、浏览器报告、日志及历史快照 |
| `phaser-probe/` | 7 | 独立 Phaser 技术探针，不属于正式游戏 |
| `scripts/` | 2 | Demo 完整性检查及正式浏览器套件辅助入口 |
| `node_modules/` | 本机依赖 | npm 安装产物，不是游戏资产，不应手动编辑 |
| `.git/` | Git 内部数据 | 版本历史和索引，不是游戏资产 |

正式版入口链为 `index.html` → `src/main.js` → Phaser 的 Boot、Camp、Expedition、Pause 场景。`server.mjs` 使用显式白名单提供网页、模块和正式资源；只把文件放进目录，不代表运行时会加载。

## 正式版运行时及其所用资产

### `src/`

| 子目录／文件 | 作用 |
|---|---|
| `main.js` | 正式应用入口：创建 Phaser、接入存档与会话、页面 UI、场景切换及浏览器接口。 |
| `application/game-session.js` | 应用会话、流程协调和持久化事务边界。 |
| `application/save-slot-manager.js` | 三槽本地存档管理及槽位摘要。 |
| `content/definition.js` | 深度冻结共享定义的小工具。 |
| `content/first-slice-room-layouts.js` | 正式首切 R1、R2、R3 与首领房布局数据。 |
| `content/weapons/index.js` | 六武器定义的统一索引。 |
| `content/weapons/blade.js`、`bow.js`、`glaive.js`、`hammer.js`、`rapier.js`、`staff.js` | 巡行刀、弓、长柄、锤、细剑和法杖的动作、时序及数值定义。角色或场景是否已开放使用，由正式流程决定；存在定义不等于玩法已接入。 |
| `content/weapon-skills/index.js` | 武器技能注册入口。 |
| `domain/camp-story.js` | 营地剧情与阅读确认规则。 |
| `domain/character-skills.js` | 浪客职业技能规则。 |
| `domain/combat-resolution.js` | 玩家、敌人攻击命中与护势结算。 |
| `domain/enemy-encounter.js` | 普通敌人遭遇、状态和行为规则。 |
| `domain/expedition.js` | 房间推进、战利品、撤离、失败和首领结算流程。 |
| `domain/guardian-encounter.js` | 断碑守卫首领招式与遭遇状态。 |
| `domain/melee-targeting.js` | 普通近战目标的范围／扇区判定。 |
| `domain/player-actions.js` | 固定模拟帧中的玩家动作优先级、阶段与时序。 |
| `domain/player-movement.js` | 玩家移动规则。 |
| `domain/progression.js` | 经验、升级、解锁及远征成长规则。 |
| `domain/save-store.js` | 存档读写、校验、兼容与失败处理。 |
| `domain/talent-effects.js` | 天赋效果的纯规则计算。 |
| `domain/trinkets.js` | 返响扣等饰物规则。 |
| `domain/weapon-loadout.js` | 武器主动技能绑定与装备槽规则。 |
| `presentation/character-animation.js` | 正式浪客和 NPC 的 Phaser 绘制与姿态映射。 |
| `presentation/wanderer-pixels.js` | 浪客前／侧／背视的像素行与步态数据。 |
| `presentation/weapon-animation.js` | 弓及近战武器的绘制几何，与角色姿态绘制分开。 |
| `runtime/cover-zoom.js` | 浏览器视口按 cover 原则放大游戏画面。 |
| `runtime/fixed-step.js` | 固定模拟步长更新。 |
| `scenes/boot-scene.js` | 预加载正式资源并进入营地。 |
| `scenes/camp-scene.js` | 营地场景、移动、NPC、服务与环境摆放。 |
| `scenes/expedition-scene.js` | 远征地图、玩家和敌人战斗、物品及流程接线。 |
| `scenes/pause-scene.js` | 暂停状态与恢复流程。 |
| `ui/save-manager-view.js` | 存档中心的 DOM 视图与交互。 |
| `weapons.js` | 旧调用路径的兼容聚合导出，不是第二套武器数据。 |

### `art/forest-court/`

这里是当前正式版主要场景美术源资产，同时包含美术预览和交付过程。

`art/forest-court/assets/` 下文件逐项如下：

| 文件 | 作用 | 正式版是否加载 |
|---|---|---|
| `background-sky.png`、`background-far.png`、`background-mid.png` | 天空、远景、中景三层背景；远征和营地使用。 | 是 |
| `terrain-baked.png` | 32×32 地形图块集，已烘焙基础光照，正式游戏实际地图贴图。 | 是 |
| `terrain.png` | 地形未烘焙底色版本，供材质／光照预览制作。 | 否 |
| `terrain-normal.png` | 地形法线图，给独立 Phaser 预览的 2D 光照使用。 | 否 |
| `props-baked.png` | 道具图集，已烘焙光照，正式场景用它绘制树、石头等环境物件。 | 是 |
| `props.png` | 道具未烘焙底色图集。 | 否 |
| `props-normal.png` | 道具法线图，给独立预览器使用。 | 否 |
| `props.json` | Phaser atlas 切片名称与矩形元数据。 | 是 |
| `forest-court.tsj` | Tiled tileset 元数据。 | Boot 不直接加载；供 Tiled/制作工具参考 |
| `sample-room.json` | Tiled 房间地图，含 tile 层和环境对象。 | 是 |
| `sample-room-shadow.png` | 房间预计算阴影图。 | 正式 Boot 当前未加载；独立预览可使用 |
| `reference-hero.png` | 旧角色参考图，仍由 Boot 加载作为 `hero` 纹理；正式可见浪客由 Graphics 绘制。 | 是，作为纹理资源加载 |
| `reference-hero-normal.png` | 参考角色法线图。 | 否 |
| `manifest.json` | 地区、seed、调色板、图块和文件清单，解释资产关系。 | 供制作／检查，不由 Boot 读取 |
| `tile-names.json` | 图块语义名称到 tile 编号的映射。 | 供生成／检查，不由 Boot 读取 |

其他 `art/forest-court/` 项：

- `brief.json`、`plan.json`、`DECISIONS.md`、`NOTES.md`、`README.md`：美术目标、布局计划、决策和交接说明。
- `phaser/index.html`、`phaser/preview.js`：独立材质／灯光预览页面。
- `server.mjs`：该独立预览的本地静态服务，不是正式 `server.mjs`。
- `preview.png`：场景预览成图。
- `daylight-review/scene-light-off.png`、`scene-light-on.png`：光照开关对照。
- `diagnostics/plan.png`、`terrain-albedo.png`、`terrain-normal.png`：布局、底色和法线诊断图。
- `shots/rounds/r01` 至 `r07`：各轮渲染稿。`final.png` 是该轮合成结果，`sheet.png` 是分区／检查表，`regions.png` 是区域遮罩，`albedo/normal/depth/material/light/shadow/sun/prelut` 是不同渲染通道，`round.json` 是该轮参数，`vs-prev.png` 是前后对照。根部 `HANDOVER.txt`、`LOG.md`、`moment.json`、`page.txt`、`plan.txt` 记录任务过程。
- `forest-court-phaser.zip`：打包的预览交付物，不是正式运行时依赖。

### `art/world-map/`

世界地图概念稿及交互白模。正式 `index.html` 的地图面板使用其中的 `forest-preview.png` 作为展示图；它不是远征战斗地图，也不驱动正式路线逻辑。`server.mjs`、`phaser/` 和 `world-map-phaser.zip` 供独立预览使用。

- `art/world-map/assets/forest-base.png`、`world-base.png`：森林区域／较大世界底图。
- `art/world-map/assets/forest-routes.png`、`world-routes.png`：对应地图的路线图层。
- `art/world-map/assets/landmark-camp.png`、`landmark-court.png`、`landmark-stele.png`、`landmark-unknown.png`：营地、王庭、断碑和未知地区标记。
- `art/world-map/assets/map-data.json`：地图画布、视图标题、图层和标记布局数据；`art/world-map/assets/manifest.json` 是资源说明。
- `forest-preview.png`、`world-preview.png`：导出的地图预览；正式页面只直接加载 `forest-preview.png`。
- `phaser/index.html`、`preview.js`、`WorldMapScene.js`：独立 Phaser 地图交互预览。
- `access.mjs`、`browser-check.mjs`、`server.mjs`：地图白模访问／检查及独立服务脚本。
- `plan.json`、`brief.json`、`DECISIONS.md`、`NOTES.md`、`README.md`：地图计划、约束、选择与交接说明。
- `ui/states.json`：地图交互组件状态元数据。
- `diagnostics/forest-normal.png`、`world-normal.png`：法线／光照诊断图。
- `evidence/`：资源校验、浏览器校验和预览截图。
- `shots/`：首轮合成与后续 r01–r03 材质通道图、UI 状态图、前后对照及过程记录。

### `art/wanderer-character/`

当前目录只剩 `main.js`、`verify.mjs` 两个旧独立角色评审草稿；正式入口不引用此目录。它缺少原预览页面／配套文件，不应被视作完整可运行的角色制作工具。正式角色源稿见 `docs/design/character-references-20261210/revision3/`，运行时像素与绘制实现见 `src/presentation/`。

### `assets/vendor/kenney-pixel-platformer/`

包含 248 个第三方示例资产／文件：`Tiles/` 下按编号命名的 180 张单图（背景、角色、平台及其他 tile），`Tilemap/` 下图集和打包图集，`Tiled/` 下 TMX/TSX 示例，另有 Construct 3 示例工程、样例 PNG、预览图、说明和原包 ZIP。该素材供参考或备用；正式版 `BootScene` 与 `server.mjs` 没有引用它。授权文件在同目录许可入口内，复用前应核对许可。

## 设计稿、参考与文档

### `docs/`

根目录文件：

- `DEVELOPMENT_DECISIONS.md`：工程和实现取舍记录。
- `PHASER_MIGRATION.md`：旧 Demo 到正式 Phaser 版的迁移边界。
- `STATUS_HISTORY_2026-12-12.md`、`STATUS_PR6_2026-12-12.md`：历史状态快照，不能当当前任务列表。

`docs/design/` 专题文档：`游戏体验分析与需求依据.md`（研究与需求来源）、`CAMP_DESIGN.md`（营地）、`CHARACTER_ANIMATION_DESIGN.md`（角色动作）、`CHARACTER_SKILLS.md`（技能）、`COMBAT_ARCHITECTURE.md`（战斗模块）、`FIRST_SLICE_MAPS.svg`（地图白模）、`MAP_GENERATION_DESIGN.md`（地图约束）、`PHASER_SCENES.md`（场景边界）、`PROGRESSION_DESIGN.md`（成长）、`SAVE_MANAGEMENT_DESIGN.md`（存档）、`SLICE_COMBAT.md`（切片战斗流程）、`UI_DESIGN.md`（界面系统）、`WEAPON_AFFIXES.md`（词缀）、`WEAPON_BALANCE.md`（武器数值）、`WORLD_AND_STORY_V1.md`（世界与叙事）。`sources/` 保存技能来源资料。

参考稿子目录：

- `docs/design/character-references-20261210/`：README、说明和决策；`revision3/lineup.svg/png` 是第三版角色阵列及浪客正面稿，`mystic-views.svg/png` 是星术师三视图，`native-scale.svg/png` 用于原生像素比例检查；`index.html` 是预览页，`verification.json` 是机器校验结果。它们是设计源稿，不直接被正式游戏加载。
- `docs/design/weapon-references-20261210/`：blade、bow、hammer、longblade、rapier、staff 各自的 SVG/PNG 外形稿；`weapons.svg/png` 是总览，`fits.svg/png` 是人物握持适配图，`assets.json`、`data.js` 保存几何与资产数据，`native-scale.svg/png` 检查像素比例；其余 README、DECISIONS、NOTES、index.html 说明决策与预览。
- `docs/design/ui-visual-system/`：README 和两张 Soul’s Remnant 参考界面图；`screens/01`–`05` 的 SVG/PNG 分别是营地、服务窗、战斗、结算和组件状态示意。属于 UI 参考，不由正式游戏运行时加载。

### 根目录产品与工程文件

| 文件 | 作用 |
|---|---|
| `GDD.md` | 游戏规则与产品设计主文档。 |
| `README.md` | 项目概述、运行方法、正式版与冻结 Demo 区别。 |
| `STATUS.md`（本地工作状态快照） | 本机当前任务进度和验收记录；完成后归档至被忽略的 `evidence/<task-id>/`，不作为版本化产品文档。 |
| `ACCEPTANCE.md` | 功能验收边界与条目。 |
| `index.html` | 正式页面结构、HUD 和浏览器控件；包含地图预览图入口。 |
| `styles.css` | 正式页面、HUD、弹窗和响应式样式。 |
| `server.mjs` | 正式本地静态服务及 URL 白名单。 |
| `package.json`、`package-lock.json` | npm 命令、Phaser 版本和 Playwright 依赖锁定。 |
| `.gitignore`、`.gitattributes` | Git 忽略与换行／文本属性设置。 |
| `.t0` | 临时标记文件，不是游戏内容。 |
| `运行可视化测试.cmd` | Windows 下调用可视化测试的辅助脚本。 |
| `.github/workflows/tests.yml` | CI 自动化工作流。 |

## 旧 Demo、探针与工具

- `demo/` 是独立冻结的 Canvas Demo。`demo/src/` 是旧实现逻辑，`demo/assets/` 是其武器说明和少量 Kenney 资源，`demo/tests/` 是旧 Demo 的浏览器／规则测试，`demo/docs/`、`demo/archive/` 是 Demo 设计和历史说明；`demo/index.html`、`style.css`、`server.mjs`、`package.json` 是独立入口。它不是正式 Phaser 游戏，Demo 测试不能代替正式版验收。
- `phaser-probe/` 的 `index.html`、`main.js`、`styles.css`、`server.mjs`、`simulation.js` 与 `tests/` 是独立技术探针，供隔离验证 Phaser 物理／时序，不是正式运行时。
- `scripts/verify-demo.mjs` 校验冻结 Demo 文件完整性；`scripts/run-visible-formal-app.mjs` 辅助启动可视正式版浏览器套件。

## 测试与验收证据

### `tests/`

- `*.test.mjs`：Node 单元／模块集成测试，覆盖存档、会话、剧情、战斗、敌人、守卫、近战几何、移动、动作、成长、房间、饰物和武器配置。
- `*.browser.mjs`：Playwright 正式游戏浏览器流程，例如正式入口、角色动画、营地 UI／剧情／工坊、地图准入、房间路线、首领和武器战斗、存档中心。
- `helpers/`：`browser-coordinates.mjs` 处理画布坐标转换，`camp-service.mjs` 复用营地服务流程，`resume-saved-run.mjs` 处理显式续玩步骤。
- 运行入口由根 `package.json` 决定：`test:formal` 是 Node 测试；`test:formal-app` 串行运行正式浏览器套件；`npm test`、`test:browser`、`test:animation` 等默认委派给 `demo/`，不要混淆。

### `evidence/`

当前共有 4,652 个文件，约 3,402 张 PNG；绝大多数是历史截图和 JSON 验收报告，不参与游戏加载。顶层批次按主题分类如下：

| 子目录 | 文件数 | 内容 |
|---|---:|---|
| `evidence/` 根目录 | 231 | 旧的独立测试日志、验收摘要和审计脚本；按需关联历史记录，不由游戏加载。 |
| `before-redesign/` | 3 | 视觉重构前截图。 |
| `character-armor-20261210/`、`character-headgear-20261210/` | 各 10 | 护甲／头饰参考生成过程和校验。 |
| `character-reference-revision3-20261210/` | 27 | 第三版角色参考验证证据。 |
| `weapon-references-20261210/` | 42 | 武器参考生成与检查证据。 |
| `forest-court-20261210/` | 100 | 森之王庭资产导出、预览与检查证据。 |
| `dev-loop-20261211/`、`dev-loop-20261212/` | 222、838 | 开发循环中记录的流程截图、报告和日志。 |
| `first-slice-maps-actions/` | 1,118 | 首切地图和角色动作开发／验收证据。 |
| `role-refactor-2026-12-14/`、`role-refactor-2026-12-15/` | 80、233 | 角色／代码职责拆分轮次的浏览器截图与报告。 |
| `ui-responsive-20261213/`、`ui-visual-refactor/` | 490、152 | UI 响应式和视觉系统验收。 |
| `t09-echo-buckle/` | 33 | T09 饰物功能验证。 |
| `pr6-fix-20261212/`、`push-20261212/` | 926、1 | PR 修复和推送历史记录。 |
| `research/` | 41 | 研究来源的图像、文本、字幕与 JSON。 |
| `demo-standalone/` | 55 | 独立 Demo 测试与截图。 |
| `design-before/`、`design-after/` | 9、31 | 设计更改前后对照。 |

已清理 450 个未被源码或文档引用的旧文件（约 30.7 MiB）：重构前单张截图、2026-12-13 旧角色浏览器批次，以及两个旧 GitHub／PR 全仓快照。仍被正式流程、设计决策或验收记录引用的历史证据予以保留。

阅读证据时先看同目录 `acceptance.json` 或报告，再看对应截图；确认日期、浏览器和被测版本。旧证据只能证明当时的代码，不自动证明当前工作区。

## 维护时的判断顺序

1. 要改正式游戏画面：先确认 `src/scenes/boot-scene.js` 的预加载清单和 `server.mjs` 白名单，再改正式 `src/` 或 `art/forest-court/assets/`。
2. `docs/design/` 是规范与原稿；`art/forest-court/shots/`、`art/world-map/shots/`、各自的 diagnostics 和 preview 是美术制作／审阅资料；不要误把预览导出当正式资产。
3. `art/world-map/` 是地图概念预览，正式地图规则在 `src/content/first-slice-room-layouts.js` 等运行时配置。
4. `evidence/` 是验收记录；不要从历史截图反推当前运行状态。
5. `demo/` 和根目录 `assets/vendor/` 是隔离的旧版／第三方材料；除非明确接入并验收，否则不要假定正式游戏依赖它们。
