# 林境远征

单人横版动作与刷取成长游戏。战斗强调读招、快速执行和护势容错；成长围绕角色专属构筑、武器动作差异、装备收集与定向制作。正式设计以 [GDD](GDD.md) 为准，技术目标为 Phaser 4。

当前 0.5.1 Canvas Demo 已完成并冻结在 [demo/](demo/README.md)：3 名角色、6 把武器、6 层、18 个普通战斗房、6 个节点和 2 场首领。Phaser 正式实现尚未开始；现有 Demo 是规则与体验对照基线。

## 文档入口

| 用途 | 入口 |
|---|---|
| 正式规则与切片范围 | [GDD](GDD.md) |
| 当前进度与下一步 | [STATUS](STATUS.md) |
| Phaser 待验条款 | [ACCEPTANCE](ACCEPTANCE.md) |
| 技术迁移顺序与复用边界 | [Phaser 迁移说明](docs/PHASER_MIGRATION.md) |
| 体验设计依据与地图生成 | [体验方向](docs/design/游戏体验分析与需求依据.md) · [地图设计](docs/design/MAP_GENERATION_DESIGN.md) |
| Demo 操作、专题、试玩和历史验收 | [Demo 指南](docs/demo/README.md) · [原始 PLAYTEST](docs/demo/PLAYTEST.md) · [Demo 验收](docs/demo/ACCEPTANCE.md) |
| 历史基线与开发日志 | [归档目录](docs/archive/README.md) |

用户已提交 Demo 试玩记录；正式切片优先验证长刀差异、撤离风险理解与敌人组合学习。原始记录按填写保留。《设计参考与提示词.md》按用户要求继续留在仓库外。

## 启动 Demo

需要 Node.js。游戏运行无需安装依赖或联网；从仓库根目录执行：

```powershell
npm start
```

浏览器访问 `http://127.0.0.1:4173/`，也可双击 `启动试玩.cmd`。`npm run start:demo` 或在 `demo/` 内执行 `node server.mjs` 可启动同一版本。默认开发调试开启；正常试玩使用 `http://127.0.0.1:4173/?debug=0`。

清房后走入最右侧传送门推进；整备点选择继续或撤离。收藏保存在同一浏览器与地址，刷新会放弃当前远征。完整键鼠／手柄操作、武器、营地、奖励与结算规则见 [Demo 指南](docs/demo/README.md)。

## 目录分工

```text
neka-blade/
├─ README.md / GDD.md / STATUS.md / ACCEPTANCE.md
├─ docs/
│  ├─ PHASER_MIGRATION.md
│  ├─ design/       体验依据、地图设计与生成方案
│  ├─ demo/         Demo 专题、原始试玩、历史验收与灰盒布局
│  └─ archive/      历史 GDD、体验依据与旧开发日志
├─ demo/            冻结的 Canvas 源码、运行素材、测试与启动器
├─ scripts/         快照校验
├─ .github/         自动测试工作流
└─ package.json / package-lock.json / server.mjs / 启动试玩.cmd
```

正式源码在启动 Phaser 开发时再建立根 `src/`、`tests/` 和正式入口。运行素材与原许可在 `demo/assets/`；本地根 `assets/` 为研究下载，`evidence/` 与 `demo/evidence/` 为测试证据，`node_modules/` 为开发依赖，均按原位置保留。生成证据与研究下载不随源码发布。

## 自动测试与正式开发

```powershell
npm run verify:demo
npm test
# 浏览器测试需安装开发依赖、准备 Chrome，并保持 npm start 运行
npm ci
npm run test:browser
npm run test:animation
npm run test:expedition
```

专项脚本和证据说明见 [Demo 指南](docs/demo/README.md)。CI 校验冻结快照并运行自动测试，只执行检查。验证结果按轮次记录在 [STATUS](STATUS.md)，历史结果见 Demo 验收与归档。

正式开发按技术探针 → 纯规则与存档迁移 → 固定三房首领／材料制作闭环 → 现有内容最低基线 → 地图生成推进。先按 [迁移说明](docs/PHASER_MIGRATION.md) 验证每阶段退出条件，再扩充内容。
