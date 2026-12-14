# 林境远征

单人横版动作与刷取成长游戏。战斗强调读招、快速执行和护势容错；成长围绕角色专属构筑、武器动作差异、装备收集与定向制作。正式规则以 [GDD](GDD.md) 为准，当前正式入口使用 **Phaser 4.2.1**。

项目处于固定三房切片开发阶段，当前可体验“营地整备 → 三房战斗 → 撤离或挑战首领 → 回营成长 → 再出征”。冻结的 Canvas Demo 保留在 `demo/`，与正式入口分开运行。

## 当前可玩内容

| 系统 | 已接入正式入口的内容 |
|---|---|
| 角色与技能 | 浪客；游心／漂泊被动二选一，凝神／疾风步／风浪主动三选一，出征后锁定配置 |
| 武器与战斗 | 巡行刀、弓；移动、跳跃、轻重攻击、招架、翻滚与专注消耗 |
| 远征流程 | R1–R3 遭遇、材料拾取、清房武器抽取与升阶、撤离、断碑守卫及胜败结算 |
| 成长与制作 | 经验与升级、天赋学习及营地免费洗点、首次发现、来源线索、制作并永久解锁普通 Lv.1 起步弓 |
| 饰物 | 返响扣；成功带回配方后制作、强化至 +1，一槽手动装卸，出征后锁定 |
| 地图与剧情 | 森之王庭“断碑外缘”普通／高难准入、地图桌委托、回营回应、成功调查后开放档案 |
| 存档 | 浏览器本地存档、继续未结束远征、刷新恢复及保存失败时的事务回滚 |

高难入口要求先通普通；推荐等级只作提示。地图桌的 S01／S11 提示点击“记下”才保存已读，跳过不影响出征。

返响扣在成功招架后 2 秒内，首次基础重击本体命中回 5／8 专注（基础／+1）。规则与验证边界见[开发决策记录](docs/DEVELOPMENT_DECISIONS.md)。

当前仍待完成其他角色、其他武器的正式场景接入、武器主动技能、其他饰物、后续地区与主线门槛、实体 NPC 服务、完整营地动线及手柄支持。六种武器的领域定义已存在，不代表六种武器均已可玩；完整切片与真人手感验收也尚未完成。

## 快速开始

使用 Node.js 24（与 CI 一致）和支持 WebGL 的桌面浏览器，在仓库根目录执行：

```powershell
npm ci
npm start
```

浏览器打开 `http://127.0.0.1:4174`。正式入口通过本地服务加载 Phaser 和游戏模块，请使用该地址进入。

首次进入营地可直接使用巡行刀出征。弓需要在远征中实际取得并发现，回营集齐材料制作后，才会永久解锁普通 Lv.1 起步版本。存档保存在当前浏览器中；切换浏览器、主机名或端口会使用不同的存档空间。

运行冻结 Demo：

```powershell
npm run start:demo
```

默认地址为 `http://127.0.0.1:4173`，操作和历史验收见 [Demo 说明](demo/README.md)。

## 正式入口操作

| 按键／输入 | 操作 |
|---|---|
| `A` / `D` 或 `←` / `→` | 左右移动 |
| `Space` | 跳跃 |
| `J` / 鼠标左键 | 轻攻击 |
| `K` / 鼠标右键 | 重攻击 |
| 鼠标移动 | 弓的瞄准方向；鼠标移出画布后可用 `W` / `S` 调整 |
| `Q` | 招架；可反射守卫符箭 |
| `Shift` | 翻滚 |
| `F` | 施放已配置的角色主动技能，需要足够专注且冷却结束 |
| `E` | 靠近出口时前进、撤离或完成胜利结算 |
| `P` | 暂停／继续；`Esc` 也可暂停 |
| 倒地时 `R` 或 `Space` | 有剩余次数时复起 |

营地配装、制作、修习、清房奖励和撤离等操作通过侧栏按钮完成。

## 测试与验证

在仓库根目录执行下列命令。**`npm test` 运行冻结 Demo 的逻辑测试**；正式版对应 `test:formal` 与 `test:formal-app`。

| 命令 | 验证范围 |
|---|---|
| `npm run test:formal` | 正式武器定义、成长、远征、战斗规则、角色技能与存档等纯逻辑 |
| `npm run test:phaser-probe` | 固定步进规则与真实 Phaser 浏览器物理场景 |
| `npm run test:formal-app` | 串行运行 11 个正式浏览器脚本，覆盖入口、遭遇、三房流程、守卫、工坊、地图准入、角色技能、地图桌／档案及返响扣工坊／战斗 |
| `npm run test:trinkets` | 返响扣工坊、保存事务与真实输入战斗对照 |
| `npm run test:camp-workshop` | 工坊、首次发现、制作与天赋流程 |
| `npm run test:map-access` | 普通／高难地图准入 |
| `npm run test:character-skills` | 浪客技能、资源、冷却与相关生命周期 |
| `npm run test:camp-story` | 地图桌、回营回应、调查档案与存档事务 |
| `npm test` | 冻结 Demo 逻辑回归 |
| `npm run verify:demo` | 冻结 Demo 的文件清单与 SHA256 字节校验 |

首次运行浏览器测试前安装浏览器（Linux 可加 `--with-deps` 安装系统依赖）：

```powershell
npx playwright install chrome chromium
```

正式浏览器脚本会自行启动、关闭测试服务。Windows 也可指定已有 Chrome，并将测试证据写到独立目录：

```powershell
$env:PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
$env:NEKA_EVIDENCE_ROOT = Join-Path $env:TEMP 'neka-blade-evidence'
npm run test:formal-app
```

正式入口已覆盖刀／弓键盘胜利路线、发现 → 撤离 → 制作 → 弓再出征，以及三种角色主动技能的三房路线。部分反应时序测试使用受控模拟时钟，组件测试与完整输入路线也有不同的夹具边界；这些自动化结果不代表自然墙钟下的操作手感或真人体验已验收。具体边界见 [当前验证记录](STATUS.md)。

[GitHub Actions 工作流](.github/workflows/tests.yml) 在 push、pull request 和手动触发时执行正式规则、技术探针、正式浏览器与冻结 Demo 回归。失败时上传测试证据和服务日志，保留 7 天。

## 正式开发文档

| 用途 | 入口 |
|---|---|
| 产品规则与切片范围 | [GDD](GDD.md) |
| 当前事实、验证与下一步 | [STATUS](STATUS.md) |
| 开发取舍、问题与解决方案 | [开发决策记录](docs/DEVELOPMENT_DECISIONS.md) |
| 正式版验收条款 | [ACCEPTANCE](ACCEPTANCE.md) |
| 技术探针、迁移顺序与复用边界 | [Phaser 迁移说明](docs/PHASER_MIGRATION.md) |
| 正式入口、场景生命周期与存档服务 | [Phaser 场景接入](docs/design/PHASER_SCENES.md) |
| 首次发现与制作门槛、永久起步、局内武器及成长准入 | [角色成长与地区准入](docs/design/PROGRESSION_DESIGN.md) |
| 森之王庭营地、功能NPC与成长／剧情动线 | [营地设计](docs/design/CAMP_DESIGN.md) |
| 最新武器参数及用户确认规则 | [武器数值与平衡验证](docs/design/WEAPON_BALANCE.md) |
| 人物技能、配装与待补规则 | [角色技能设计与验证](docs/design/CHARACTER_SKILLS.md) |
| 武器模块、附带主动空槽与替换边界 | [战斗架构](docs/design/COMBAT_ARCHITECTURE.md) |
| 武器数值词条、远程词条与首轮测试档位 | [武器词条设计](docs/design/WEAPON_AFFIXES.md) |
| 体验支柱与设计依据 | [体验方向](docs/design/游戏体验分析与需求依据.md) |
| 房间与地图生成方案 | [地图设计](docs/design/MAP_GENERATION_DESIGN.md) |
| 两层出征地图、留白白模与 Phaser 素材预览 | [巡守旧图](art/world-map/README.md) |
| V1 地区关系、首段任务与关键短文本草案 | [世界与故事](docs/design/WORLD_AND_STORY_V1.md) |
| 当前静态角色提案 | [角色参考第三版](docs/design/character-references-20261210/README.md) |

开发顺序：技术探针 → 纯规则与存档迁移 → 固定三房闭环 → 内容基线 → 地图生成。各阶段按迁移说明的退出条件和 ACCEPTANCE 验收。

## 目录分工

```text
neka-blade/
├─ README.md / GDD.md / STATUS.md / ACCEPTANCE.md
├─ docs/
│  ├─ PHASER_MIGRATION.md
│  └─ design/         正式设计、武器数值、地图与角色参考
├─ phaser-probe/      已通过 F01/F02 边界验收的技术探针
├─ src/               正式场景、存档服务、固定时钟与领域／武器模块
├─ tests/             正式逻辑与浏览器验收；脚本由 CI 执行
├─ art/               美术试制工作
├─ demo/              冻结的 Canvas 0.5.1
│  ├─ src/ / tests/ / assets/
│  ├─ docs/           Demo 专题、原始试玩、历史验收与灰盒
│  └─ archive/        历史 GDD、体验依据与开发日志
├─ scripts/           冻结快照校验
└─ .github/           自动测试工作流
```

测试截图、报告、日志与其他运行产物保留在本机或 CI 工件中，不提交到仓库。

2026-12-14 已清理 `main` 与 `demo` 的 Git 历史，包括测试证据、美术截图轮次、诊断图和生成的素材 ZIP；保留源码、测试脚本、必要素材、许可证与设计参考。完整克隆（含 `.git`、未安装依赖）的体积目标为不超过 24.6 MiB；安装依赖及运行测试后的本机目录另计。可用 `NEKA_EVIDENCE_ROOT` 将支持该变量的测试证据写到仓库外，CI 失败证据使用有保留期限的 Actions 工件。

旧克隆含清理前历史。继续开发时建议另行完整克隆，将尚未提交的源码改动逐项迁入新克隆；旧目录保留作本机备份，避免合并或推送旧分支把证据历史重新引入。

旧 Demo 的运行、操作和测试统一见 [冻结目录说明](demo/README.md)，旧文档入口见 [Demo 指南](demo/docs/README.md) 与 [历史归档](demo/archive/README.md)。原始试玩与武器汇总保留原件；正式实现采用武器专题确认的最新参数。
