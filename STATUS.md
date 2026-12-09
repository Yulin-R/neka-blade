# 开发状态

更新：2026-12-10 +08:00。当前阶段：远端 main 与本地 Demo／文档整理已合并，准备 Phaser 技术探针；正式实现尚未开始。

## 当前事实

- 正式产品规则以 [GDD](GDD.md) 为准，技术与复用顺序见 [Phaser 迁移说明](docs/PHASER_MIGRATION.md)，F01–F12 见 [正式版验收计划](ACCEPTANCE.md)。
- Canvas 0.5.1 冻结在仓库内 [demo/](demo/README.md)，保留本地表现改进，并合入远端 main 的刺剑、战锤、下拉选择与收藏掉落规则；61 个冻结文件以 [SNAPSHOT](demo/SNAPSHOT.json) 校验。根启动／测试命令继续转发到 Demo。
- 远端 `demo` 分支保留旧代码提交 `452fafe9cd288f2c94bc46dbdb68184cfadbc55c`；本次合并来源是 `origin/main`。本地文档结构和设计内容优先保留，原始试玩记录逐字未改。
- [原始 PLAYTEST](docs/demo/PLAYTEST.md) 已收到：3 位玩家有实质记录，P04／P05 空栏保留，B01–B05 标记复测通过。一组未署名评分中，长刀差异 2/5、撤离理解 3/5；不当作多人均分，缺项不补造。
- 本轮将体验依据与地图设计归入 `docs/design/`，Demo 专题、灰盒布局、试玩和软件验收归入 `docs/demo/`，旧日志完整归入 `docs/archive/`。根 README 已精简为入口，文档引用同步更新。
- 运行素材在 `demo/assets/`；根 `assets/` 的研究下载、两处 `evidence/` 的本地证据与 `node_modules/` 保留原位置。

## 本次合并验证（2026-12-10）

`npm test` 通过 132/132；14 组 Playwright 浏览器回归共 85 项通过，包含两把新武器、掉落概率及巡行刀／弓完整旅程。完整旅程测试仅适配六武器抽样与下拉框，仍验证首次解锁、重复收藏、失败保留60点和节奏导出。浏览器为 Chrome 154.0.8037.98，Node v24.18.1；自动输入不等于真人手感验收。

`npm run verify:demo` 校验 61/61 文件；172 个相对 Markdown 链接有效。14 份本地文档正文保持，README、Demo 说明及本状态只补充合并现状。8 个远端未改模块保留本地字节，3 个模块与远端内容一致，4 个核心模块手动组合两边功能。原始试玩 SHA256 仍与下文一致。

本地证据：`evidence/main-sync-unit-20261210.txt`、`evidence/main-sync-browser-summary-20261210.json`、`evidence/main-sync-integrity-20261210.json`；截图与录屏在 `demo/evidence/`，均由 Git 忽略。CI 已在现有流程中加入新武器和掉落专项；本地通过不表示远端 CI 已执行。

## 上轮文档整理验证（2026-12-09）

文件整理后的快照、逻辑测试、链接与历史完整性检查均通过：`npm run verify:demo` 校验 52 个冻结文件；`npm test` 通过 102/102；21 份 Markdown 共 172 个本地相对链接无断链；PLAYTEST 原文、灰盒布局和历史验收正文完整保留。审计结果见 `evidence/document-organization-audit-20261209.json`，命令输出见 `evidence/document-organization-snapshot-20261209.txt` 与 `evidence/document-organization-unit-20261209.txt`。

原始试玩 SHA256：`9159cc0b2780216b0757404fba24d5a4011acc183f6da6a054c951ea149df037`。

本轮仅整理文档，未重跑浏览器或真人手感测试。此前迁移阶段的 102 项逻辑＋69 项浏览器检查属于历史结果，详见 [Demo 验收](docs/demo/ACCEPTANCE.md) 和 [完整旧日志](docs/archive/STATUS-2026-12-09.md)。

## 下一步

1. 开始 Phaser 技术探针：复核并锁定版本，验证单一 60Hz 模拟、Arcade 权威位置、自定义战斗判定、输入、暂停和 Hit Stop。
2. 迁移纯规则、配置与存档，再完成营地→三房→节点／首领→材料结算→制作→再出征的固定闭环。
3. 按已收到的试玩反馈优先检验武器动作差异、撤离风险表达和敌人威胁引入／组合，再补齐现有内容基线与地图生成原型。

## 工作区与追溯

当前分支 `codex/demo-sync`。合并前完整本地状态已保存为提交 `4c1f7157025cc5b4533bcc88668b6eddf3b7a79d`，合并来源 `origin/main` 为 `452fafe9cd288f2c94bc46dbdb68184cfadbc55c`。此前根源码删除、`demo/` 新增和文档迁移均已纳入恢复点；`SNAPSHOT.json` 保留上一版来源与原始哈希。本次交付为本地合并提交，尚未推送。

本轮涉及的文档入口为 README、GDD、STATUS、ACCEPTANCE、Phaser 迁移说明、Demo 代码说明及 `docs/design/`、`docs/demo/`、`docs/archive/`。试玩原文保持不变；运行文件仅合入远端已有功能并重新冻结。各阶段旧计划、测试日期和历史约束见 [归档索引](docs/archive/README.md)。
