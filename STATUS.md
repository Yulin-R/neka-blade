# 开发状态
Updated: 2026-12-12 15:49 (+08:00)
Current task: PR #6工坊与技能修复已推送d0ef40b；额外修复随机IV阶奖励选择器，双分支验证通过
Mode: pr-fix / subagent off（全部工作包已收拢）

## 恢复入口

先读本页、相关diff与验证表。恢复或压缩本身不触发测试；相关源码、测试、锁文件和必要环境一致且证据存在时复用结果，相关修改或未解决失败只触发受影响验证。普通文档、截图和日志变化不使运行测试失效。

- 根目录：`E:/Project/ai-game/neka-blade`；分支：`codex/demo-sync`；PR #6，base `main`，不合并。
- 最新远端／本地HEAD `0d6ec5850d74670f29b86d7917ae3cf863a77aed`；PR run `48944099823`与push run `48944094968`均已通过三技能路线，失败于`guardian-encounter.browser.mjs:123`等待指定攻击ID的反制事件。`gh run view --log-failed`、注解及失败工件已读取；没有守卫失败状态工件，不能声称CI中的精确时序。主线程本地5tick/render＋3次键前截图复现同类超时：第29tick劈击输入前模拟60→150，玩家受伤，Q反射下一发符箭而测试等待旧ID。证据见`evidence/pr6-fix-20261212/guardian/baseline/transport-1.json`。
- 本次写集限守卫浏览器测试、必要说明／STATUS及`evidence/pr6-fix-20261212/guardian/`证据；命令限现有Git／gh／Node／浏览器工具，网络限目标仓库CI，不安装依赖、不改产品／Demo规则、不削弱断言、不清理用户材料。
- 后续写集依据`e1f1a4c`真实CI失败扩至`tests/camp-workshop.browser.mjs`与本地同类压力失败的`tests/character-skills.browser.mjs`两项反应场景，证据位于`evidence/pr6-fix-20261212/workshop/`；其余权限与限制不变。
- 实现提交：`4cc525426ca5001f9d7049e875bd5d5e1355cdb9`；CI环境设置修正：`f25d5cd6a1c387aa60394c89d16039e9f972e107`，均已推送并由`git ls-remote`核对。
- 既存GDD与18份证据的SHA256均与接管基线一致，未暂存。既存用户服务保留，只结束本任务自启进程。
- 当前状态唯一入口为本页；[完整历史](docs/STATUS_HISTORY_2026-12-12.md)保留原开发记录。此前维护、筛选入口和首次提交快照见`4a78f5a`版本的STATUS。

## 本次修复与需求映射

| 问题／契约 | 实现 | 验证／证据 |
|---|---|---|
| PR #6普通攻击有效窗口被渲染轮询漏过 | `tests/formal-game.browser.mjs`逐模拟tick观察、匹配窗口暂停测试时钟，保留真实输入并恢复原方法 | 最大5tick渲染批次下捕获有效帧，轻击第12帧下一tick取消为闪避；完整入口通过 |
| Ubuntu动作测试意外引敌，受伤中断轻击而永远等不到取消窗 | 初段真实向左移动并保留超过24px位移要求；动作前后核对遭遇未激活、护势不变与零伤害 | Ubuntu失败工件明确受伤链；最终完整入口及移动／跳跃／动作5tick/render受控验证通过 |
| 棘枪预警截图消耗输入窗口，混合压迫状态读取晚于待测tick | `tests/spear-encounter.browser.mjs`逐真实tick观察并持有目标状态，送达键盘输入后恢复；招架保留30–34tick要求，首刺击／双名额快照固定在实际事件tick | 原脚本慢截图复现受伤；最终正常及5tick/render＋慢截图完整脚本均10/10，原无伤／招架／箭矢／混合名额／复起断言全部保留 |
| 真实路线自动化延迟漏过招架，施放后重击过晚，死亡回滚又被误判为保存费用错误 | `tests/room-flow.browser.mjs`真实tick检查点持有并验证真实键盘事件进入输入队列；保留原17／23／29tick招架和全部路线断言，最后恢复原tick | 原版慢传输复现；正常3/3＋5tick/render及键前截图压力3/3，73次截图传输tick漂移0，三房护势2、资源／冷却／刷新／真实复起／撤离均通过 |
| 守卫Q键迟到后反制下一招，测试仍等待旧攻击ID而超时 | 仅`tests/guardian-encounter.browser.mjs`逐真实tick匹配与持有，真实键盘入队核验；额外绑定原攻击ID及精确29／42tick，关闭context前恢复tick | 正常与5tick/render＋键前3次截图配置各组件6/6、完整刀／弓2/2，315次截图期间模拟漂移0；全部原伤害／无伤／复起／结算断言保留 |
| 工坊中央追击者首招命中后才招架，奖励处护势1而原断言要求2 | 仅工坊测试持有观察tick并核验真实输入；招架精确17／23／29tick且立即断言护势无损；原三房／制作／发现／事务／天赋断言保留 | 正常及5tick/render＋3截图压力完整流程通过，三房护势2、复起2，各36次输入无漂移；压力99次截图漂移0 |
| 后续技能反射及赚费场景也在本地同类压力下漏过Boss劈击 | 仅反射与赚费／复起两个场景启用tick持有及真实输入送达检查，关闭context前恢复；渲染帧率／暂停／失焦场景的原时钟控制不变 | 两场景压力通过；完整技能16组、地图6组、营地剧情8组本地集成通过 |
| R1有2%概率抽到IV阶，R2升级按钮依法改为领取铁屑，旧文字选择器超时 | `room-flow.browser.mjs`改用既有`#reward-upgrade`，按操作前阶级精确断言升阶或材料奖励，结算严格匹配9／10铁屑 | 原版固定0.99随机输入重现超时；修复固定0与0.99两分支组件／事务全程通过，I→II结算9、IV→IV结算10铁屑 |
| C08风浪击退后中央近战超时、冷却跨房与R3死亡复起 | `tests/room-flow.browser.mjs`复用中央招架反击，末尾弩手处施放并拾取；R3出生点等待冷却自然归零 | 三房专注10／20／30，无伤推开、非零冷却跨房、刷新、复起回滚、撤离9铁屑3林晶 |
| Linux失败缺少现场工件 | `.github/workflows/tests.yml`步骤内设置专用证据目录，失败上传正式／Demo证据和服务日志，保留7天 | `f25d5cd`失败工件已上传并用于确定受伤中断原因 |

游戏运行源码、技能数值、冻结Demo、依赖与锁文件未改。未加固定sleep、跳过路线或放宽原断言；三条技能路线均保持角色／敌人运行态修改0、出征后资源／进度夹具0。

计时边界：动作、棘枪、三技能及守卫路线使用测试tick持有，把截图／协议往返移到模拟时间之外，再以真实键盘事件继续运行；它们是受控时钟验收，`inputOnly`只表示键盘输入真实，不代表自然墙钟或真人手感。完整输入路线的角色／敌人状态、资源、进度和产品运行逻辑不设夹具；既有组件定位夹具仍按原说明披露。

## 验证表

环境：Node24.18.1／Chrome154.0.8037.98／Phaser4.2.1／1280×720。完整门禁于2026-12-12 13:46–13:54执行；规则于13:37执行，相关62份文件指纹、命令与准确时间见[集成验证记录](evidence/pr6-fix-20261212/release/verification.json)，随后提交为`4cc5254`。后续formal-game完整单脚本及受控初段于14:03通过，SHA256为`369ac58cb1c213739adecbf23d55616392c9635fb0620bda27ca80974ec5ff33`，提交为`d59bf39`并已通过Ubuntu。棘枪最终测试SHA256为`d34665626a14f9c10438bfa30a0e2912ee31d6ffe08913aea6657aa93b9ce4db`，14:30正常与受控完整脚本均通过。未受影响门禁复用原证据，Ubuntu整套CI待推送后验证。

| 命令 | 结果 | 证据 |
|---|---|---|
| `npm run test:formal` | 169/169，0失败 | [正式规则日志](evidence/pr6-fix-20261212/release/formal.txt) |
| `npm test` | 132/132，0失败 | [Demo规则日志](evidence/pr6-fix-20261212/release/demo.txt) |
| `npm run verify:demo` | 77项冻结SHA256通过 | [冻结校验](evidence/pr6-fix-20261212/release/freeze.txt) |
| `npm run test:phaser-probe` | 规则2/2＋真实Phaser浏览器通过 | [探针日志](evidence/pr6-fix-20261212/release/probe.txt) |
| `npm run test:formal-app` | 全部9个正式浏览器脚本通过，含疾风步／凝神／风浪三房及刀／弓胜利路线；角色技能16组、营地档案8组通过 | [完整日志](evidence/pr6-fix-20261212/release/formal-app.txt) |
| 定向动作／风浪、语法与diff | 全部通过 | [动作记录](evidence/pr6-fix-20261212/action-sampling/verification.json)、[风浪记录](evidence/pr6-fix-20261212/wind-wave/verification.json) |
| `node tests/formal-game.browser.mjs`及移动／跳跃也强制5tick/render的受控入口 | 最终测试版本均通过，含后续真实战斗；遭遇false、护势2→2、伤害0、页面错误0；light1第12帧tick104→dodge tick105 | [续接验证](evidence/pr6-fix-20261212/action-sampling/resume1/verification.json) |
| `node tests/spear-encounter.browser.mjs`及每render5tick＋10次真实截图往返的受控完整入口 | 14:30:27–14:30:50，两个入口各10/10；语法与diff检查通过；自启浏览器／服务器已释放 | [棘枪验证](evidence/pr6-fix-20261212/ci-portability/resume1/verification.json)、[诊断](evidence/pr6-fix-20261212/ci-portability/resume1/report.md) |
| `node tests/room-flow.browser.mjs --route-only`及5tick/render＋键前截图压力入口 | 14:45:41–14:48:39，三技能各配置3/3，73次截图tick漂移0；最终仅成功提示文字变化，逆向替换与实跑哈希相同，语法与diff通过 | [路线续接验证](evidence/pr6-fix-20261212/wind-wave/resume1/verification.json)；交付SHA256 `7515aa608de9a32523f2a82695c3dde36f0bf2253f7f950d72ed2ccd926d3a05` |
| `node tests/guardian-encounter.browser.mjs`及`GUARDIAN_STRESS_MODE=stress node evidence/pr6-fix-20261212/guardian/stress-runner.mjs` | 15:11:49–15:13:57正常、15:14:07–15:14:41压力，各组件6/6与刀／弓完整路线2/2，记录真实输入各102次无漂移；压力105次按键前315张截图漂移0 | [守卫验证](evidence/pr6-fix-20261212/guardian/verification.json)；交付SHA256 `b6429e141c26d65b0bd0e720b7ab108ac0ccae67e017d0d043dffd71b9aa103c` |
| `node tests/camp-workshop.browser.mjs`及其压力入口；`node tests/map-access.browser.mjs`、`node tests/character-skills.browser.mjs`、`node tests/camp-story.browser.mjs` | 15:33–15:37，工坊正常与压力完整流程通过、技能两项反应场景压力通过、完整技能16组、地图6组、剧情8组通过；19份既存文件哈希不变 | [后续验证](evidence/pr6-fix-20261212/workshop/verification.json)，相关测试／产品／锁文件指纹与准确命令见报告 |
| `REWARD_TEST_MODE=fixed REWARD_TEST_ROLL=0/0.99 node evidence/pr6-fix-20261212/reward/verify-branches.mjs` | 15:47–15:48，两种合法奖励分支组件／事务流程通过；仅控制服务模块的奖励RNG输入，不注入角色／资源／进度；未变三技能路线复用原证据 | [奖励验证](evidence/pr6-fix-20261212/reward/verification.json)，交付SHA256 `ee031b8509991e37b20b8d2712d4bb68794a296c0d5509db983d027de5ad47da` |

本次只提交必要日志、JSON报告和文件指纹；原始诊断、截图和失败尝试留在本地`evidence/pr6-fix-20261212/`。已通过的受影响脚本和未变门禁可复用；最终Ubuntu完整套件尚未通过。

## 远端交付

- `4cc5254`的push run `48938869991`在启动job前被工作流校验拒绝；job级env误用了runner上下文。已改为步骤内使用RUNNER_TEMP写GITHUB_ENV，记录见[工作流修正](evidence/pr6-fix-20261212/workflow-correction.json)。
- `f25d5cd`：push run `48939006217`、pull_request run `48939010513`均在formal-game的轻击取消窗等待失败（line150）；Ubuntu Chromium159工件证实初段引敌、受伤中断的完整链，见[失败摘要](evidence/pr6-fix-20261212/ci-f25d5cd-observation.json)。
- 动作隔离修复已提交并推送`d59bf393fd2ed1858ac629c77c9a9fe6d3cd4562`，远端HEAD一致。push run `48940791926`／PR run `48940796530`均已通过formal-game及shield，随后在`spear-encounter.browser.mjs:175`越过枪尖躲避断言失败。失败日志与工件保留于`evidence/pr6-fix-20261212/ci-d59bf39-failure.txt`及`ci-d59bf39-pr/`。
- 棘枪修复已提交并推送`9d3a1284baf88516608aa0b91893b9bc3a8d649f`，远端HEAD一致。PR run `48942326172`已通过formal-game／shield／spear及三房事务检查，随后疾风步真实路线在R1施放后重击等待失败；玩家此前漏过一次招架损失护势，tick636被弩箭击倒。日志及工件见`evidence/pr6-fix-20261212/ci-9d3a128-failure.txt`、`ci-9d3a128-pr/`。
- 路线修复已提交推送`0d6ec5850d74670f29b86d7917ae3cf863a77aed`，PR run `48944099823`及push run `48944094968`均通过三技能路线，随后在守卫指定攻击ID反制等待失败。日志与工件见`ci-0d6ec58-failure.txt`、`ci-0d6ec58-pr/`。
- `e1f1a4c9aee211d0e32516c347715b9001bec093`远端HEAD已核对；PR run `48946196823`、push run `48946191853`均通过守卫组件与完整刀／弓胜利路线，随后工坊R1护势断言1≠2失败。工件明确中央追击者tick256先命中、tick313才招架。日志与工件见`guardian/ci-e1f1a4c-failure.log`、`ci-e1f1a4c-pr/`。
- 工坊与技能反应场景修复已推送`d0ef40b52142c050cc3ad6b450f5a54052820fc5`，远端HEAD匹配；push run `48948093855`在room-flow:641文字选择器超时，工件r2-reward.png显示巡行刀IV和合法“领取1铁屑”；PR run `48948098629`仍在运行。奖励分支修复本地双分支已通过，下一步选择性提交推送并核验完整Ubuntu CI。19份接管文件SHA256原样保留且未暂存，当前尚未全绿。

## 子代理协作（已收拢）

开启依据：用户本次明确调用`subagent-dev`。容量4，模型／档位继承（主配置未知）。动作、CI可移植性与路线包各续接1/1完成，全部停止写入并释放自启进程。既存`./server.mjs` PID23184保留，主线程负责最终交付，模式off。

- `pr6_action_sampling`：续接1/1完成；向左移动隔离动作检查并加强断言，最终完整入口及受控初段通过，证据见上述续接验证。
- `pr6_wind_wave`：续接1/1完成；共享三技能路线输入／观察同步，正常与压力各3/3，证据见路线续接验证。
- `pr6_ci_portability`：续接1/1完成；棘枪时序修复正常与受控10/10，保留产品语义和全部验收断言，证据见上述棘枪验证。

## 项目范围与后续缺口

原循环`20261211-playable-slice`：T00–T02完成，T03固定切片仍在推进。t07／t08三技能真实三房子项已通过，不代表完整F04或切片完成。F04其他角色／留怪治疗／古木之心、F17未来地区门槛、F18实体NPC／完整动线、真人手感和手柄仍待后续授权目标。本次只修PR #6，不自动进入这些工作。

约束：使用已有Node／Chrome／Phaser，不安装或升级依赖、不改冻结`demo/`、不清理用户材料、不force push、不修改main；仅向`origin/codex/demo-sync`推送本任务文件。
