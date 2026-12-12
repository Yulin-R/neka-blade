# 开发状态
Updated: 2026-12-12 12:58 (+08:00)
Current task: 保存并推送当前开发进度快照；T03 / C08 t08风浪路线仍未完成
Mode: workflow-maintenance / 主线程执行

## 恢复入口

先读本页、相关diff与验证表，再从下一步继续。压缩、换模型或新会话本身不触发测试。命令、相关源码／测试／锁文件、必要环境一致且证据存在时复用原结果；相关变更、证据缺失或未解决失败触发对应验证。最后一次相关修改后，交付所需门禁集中执行一次。普通文档、截图和日志变化不使运行测试失效。

- 根目录：`E:/Project/ai-game/neka-blade`；分支：`codex/demo-sync`；HEAD：`e8d4758`。工作区有既存未提交改动，不能整体覆盖、回退、暂存或清理。
- 本页为当前状态唯一入口。[历史档案](docs/STATUS_HISTORY_2026-12-12.md)完整保留原620行状态、协作记录、条款矩阵、验证和交付记录；定位具体历史问题时按需读取。
- 原开发聊天：`01a26792-bf49-78b0-8d78-0d36046f4a7d`，本轮核对为idle。本次维护无新子代理分派；原循环协作依据与分派见档案，恢复时核对资源归属。

## 当前开发目标与失败点

- 原循环：`20261211-playable-slice`。来源：[GDD](GDD.md)、[迁移顺序](docs/PHASER_MIGRATION.md)、[F01–F19验收](ACCEPTANCE.md)。T00–T02已完成；T03固定切片仍在推进，完成后进入T04扩展／生成。
- t07默认疾风步真实三房路线及贴身刀招修复已提交`f9d70b8`；状态提交`e8d4758`，未推送。
- t08目标：真实选择凝神／风浪，逐房招架赚取费用，验证施放、跨房资源／冷却、R1奖励刷新、R3倒下／复起回滚、拾取与撤离。现有t08脚本改动未提交。
- 最新失败：本轮只跑风浪，在`R1: central melee`等待超时（12000ms），最终护势0、专注10。t08保持未完成；尚无证据证明产品运行时代码存在缺陷。
- 凝神本轮三房路线通过，errors为空。默认疾风步保留t07历史通过记录，本轮未复跑该路线。

## 验证表

文件SHA256、环境、命令及证据见[本轮验证记录](evidence/dev-loop-20261212/context-recovery/validation.json)。当前环境：Node24.18.1／Chrome154.0.8037.98／Phaser4.2.1／1280×720。

| 命令／范围 | 最近结果与所测版本 | 证据／重跑条件 |
|---|---|---|
| `node --check tests/room-flow.browser.mjs`；筛选检查 | 本轮语法通过；默认选择3条、3种单技能、4类非法参数，共8项筛选检查通过；真实非法CLI提前失败 | validation.json／selection-smoke.txt／invalid-skill.txt；脚本变化后验证对应行为 |
| `node tests/room-flow.browser.mjs --route-only --skill=concentration` | 本轮三房施放、资源／冷却、刷新、复起与撤离通过，运行态修改0 | [日志](evidence/dev-loop-20261212/context-recovery/concentration.txt)／[报告](evidence/dev-loop-20261212/context-recovery/t03-room-flow/concentration/playable-route.json)；相关脚本／源码／环境变化后重跑 |
| `node tests/room-flow.browser.mjs --route-only --skill=wind-wave` | 本轮失败，R1中央近战超时；只有风浪被执行 | [失败日志](evidence/dev-loop-20261212/context-recovery/wind-wave.txt)；先定位具体等待断言，修正后只跑风浪 |
| 技能格式、恢复规则、文档链接与diff | 两份技能格式通过；恢复规则审查通过；37个本地链接有效；历史与t08既有逻辑保留；diff检查通过 | validation.json／skill-validation.txt／final-checks.json；只验证变化的对象 |
| `npm run test:formal`／`npm test`／`npm run verify:demo` | 历史169/169、132/132、77项SHA256；t07提交`f9d70b8`，10:51–10:59 +08:00；本轮未重跑 | [t07规则证据](evidence/dev-loop-20261212/t07-skill-route/release-rules/)；已核对运行源码／配置／锁文件与冻结Demo无相关diff，测试入口筛选不影响这些命令 |
| `npm run test:phaser-probe`／`npm run test:formal-app` | t07历史探针2/2＋浏览器、完整正式浏览器通过；不代表当前t08完成 | [t07浏览器证据](evidence/dev-loop-20261212/t07-skill-route/release-check/)；room-flow已改变，t08修好后集中补交付所需集成门禁 |

浏览器定向命令（`--route-only`跳过组件用例，`--skill`筛选真实技能路线；不传技能参数仍选择三条路线）：

```powershell
$env:PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
$env:NEKA_EVIDENCE_ROOT = 'evidence/dev-loop-20261212/context-recovery'
node tests/room-flow.browser.mjs --route-only --skill=wind-wave
```

## 本轮维护记录（2026-12-12，未提交）

- 全局`standard-dev-loop/SKILL.md`：恢复核对证据，明确验证复用与定向重测，交付门禁去重，历史按链接读取，最终证据与调试产物按项目规则保留。
- 全局`pragmatic-software-engineering/SKILL.md`及`references/engineering-playbook.md`：同步恢复与证据规则，保留最后一次相关修改后的实跑要求，消除参考文档的重复触发。
- `tests/room-flow.browser.mjs`：保留既有t08改动，增加`--skill=<id>`；非法、空、缺失与重复参数在启动服务器／浏览器及生成证据前报错。
- 原STATUS为97053字节，全部迁入`docs/STATUS_HISTORY_2026-12-12.md`；23个Markdown链接重新定位，反向还原后与原文逐字节一致。原文SHA256：`3442c775519e0e17fdb49ba1b5cfdc72506883c6aeff9dedec996182d1b2e1d5`。
- 文件与diff摘要见validation.json；既存`docs/DEVELOPMENT_DECISIONS.md`及其他未提交内容保留。

## 本次代码快照（2026-12-12）

- 用户本次明确授权提交并远程push，目标为`origin/codex/demo-sync`；该授权覆盖此前尚未推送的本地提交。
- 本次选择性提交路线测试、开发决策、精简状态与完整历史、context-recovery验证及成败证据；既存重跑截图、美术材料与临时文件不纳入本次提交。全局技能文件不属于本仓库。
- 提交前复核：脚本语法、8项筛选检查、50个运行源码／测试指纹一致；已有凝神通过与风浪失败记录仍对应当前脚本。没有修改游戏运行源码，不将t08或完整浏览器验收标为完成。
- 当前进度快照包含风浪已知失败；`npm run test:formal-app`会执行该路线，远程CI可能因此失败，后续从上方失败点继续。

## 约束与下一步

1. t08从风浪`R1: central melee`失败日志继续，确定超时断言与真实输入顺序；只在复现产品缺陷时最小修改源码，不注入敌我资源／进度使路线通过。
2. 修正后先只跑风浪，共享脚本改变时回归受影响路线。t08最后修改后补交付所需集成门禁，更新[技能设计](docs/design/CHARACTER_SKILLS.md)、[验收](ACCEPTANCE.md)、[决策](docs/DEVELOPMENT_DECISIONS.md)，再选择性本地提交。
3. F04其他角色／留怪治疗、F17未来地区门槛、F18实体NPC／完整动线、真人手感和手柄仍未完成；本轮维护不扩展这些功能。
4. 使用已有Node／Chrome／Phaser4.2.1，不安装或升级依赖、不改冻结`demo/`；本次仅按用户授权推送`origin/codex/demo-sync`。浏览器／服务器串行，仅结束自己启动的PID，既有用户材料不清理。
