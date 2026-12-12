# 林境远征

单人横版动作与刷取成长游戏。战斗强调读招、快速执行和护势容错；成长围绕角色专属构筑、武器动作差异、装备收集与定向制作。正式规则以 [GDD](GDD.md) 为准，技术目标为 Phaser 4。

当前进入正式开发阶段。Phaser 技术探针已在锁定的 4.2.1 环境完成 F01/F02 边界验收；正式入口已有R1–R3遭遇、三房奖励与撤离、断碑守卫及安全胜利结算。刀／弓完整键盘路线、保存恢复和浪客首版角色技能均通过自动浏览器验收。地图桌／档案首段已接入委托、回营回应与成功调查档案；完整营地动线、其他角色／武器技能、手柄与真人体验仍在 T03 开发中。首个切片目标仍是浪客、刀／弓、三房、首领、回营配置成长与再出征形成完整循环；T02 纯规则与版本化存档提供经验、天赋点数、起步解锁、准入、掉落与奖励账本基础。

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
├─ tests/             正式逻辑与浏览器验收
├─ art/               美术试制工作
├─ demo/              冻结的 Canvas 0.5.1
│  ├─ src/ / tests/ / assets/
│  ├─ docs/           Demo 专题、原始试玩、历史验收与灰盒
│  └─ archive/        历史 GDD、体验依据与开发日志
├─ scripts/           冻结快照校验
└─ .github/           自动测试工作流
```

旧 Demo 的运行、操作和测试统一见 [冻结目录说明](demo/README.md)，旧文档入口见 [Demo 指南](demo/docs/README.md) 与 [历史归档](demo/archive/README.md)。原始试玩与武器汇总保留原件；正式实现采用武器专题确认的最新参数。

`npm start` 启动正式入口，地址为 `http://127.0.0.1:4174`。当前可从营地地图卡选择森之王庭断碑外缘普通／高难入口；高难要求先通普通，等级推荐会单独提示且不作为硬门槛。三房战斗支持拾取材料、每房抽升、选择撤离或挑战首领，并完成胜利或失败结算；回营可询问来源线索、制作已发现的普通起步弓，再以普通 Lv.1 弓出征。修习天赋与浪客首版角色技能已接入。地图桌提供委托与再次出征嘱托；树根书屋在成功调查后免费开放档案。S01／S11点击“记下”才保存已读，跳过不影响出征。本次回营显示实际经验、带回及损失，满级会提示经验封顶，刷新不保留临时结算回应。返响扣支持配方带回后制作、强化至 +1 及一槽装卸，出征后锁定；成功招架后 2 秒内首次基础重击命中回 5／8 专注。武器真实技能、后续地区与主线门槛、实体 NPC 服务和完整营地动线仍待实现。存档失败会保留旧状态。`npm run start:demo` 保留冻结 Demo，默认4173；`npm test` 继续运行 Demo 逻辑回归，`npm run verify:demo` 校验冻结字节。旧试玩启动器及重复文档源已集中到 `待删除-2026-12-10/`，由用户整体处理；当前状态见 [STATUS](STATUS.md)。

`npm run test:formal`验证正式武器模块、主动占位及成长／远征／存档规则，CI已加入该命令。六武器定义按最新5.1稿拆分；主动注册表为空、默认未绑定，调用明确返回不可施放。该测试不代表已实现正式战斗或Phaser玩法，代码入口为[src/weapons.js](src/weapons.js)。

`npm run test:phaser-probe`验证Phaser技术探针的固定步进与浏览器物理场景；CI运行真实浏览器检查。

`npm run test:formal-app`串行运行正式入口、R1–R3、三房流程、守卫、工坊／天赋、地图准入、浪客技能、地图桌／档案和返响扣工坊／战斗浏览器验收，包含刀／弓真实键盘路线及无存档预置的发现→撤离→制作→弓再出征路线。返响扣工坊与真实输入战斗对照可单独运行 `npm run test:trinkets`；证据与边界见 [T09交付记录](evidence/t09-echo-buckle/README.md)。地图桌／档案可单独运行 `npm run test:camp-story`；该脚本明确区分合法结算存档夹具与战斗路线证据。单独运行工坊验收使用 `npm run test:camp-workshop`。使用已有 Chrome 时，PowerShell 先设置 `$env:PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe'`。固定证据目录由 `$env:NEKA_EVIDENCE_ROOT` 指定。

本地研究下载、依赖、测试证据和已有未提交工作按现状保留。
