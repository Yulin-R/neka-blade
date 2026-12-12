# T09 返响扣交付证据

目标：F08／F18首件饰物的制作、强化、装备与战斗回报。基线为 `7b5bf436e10b1bff03429ce9c677af963bc9fbab`，实现位于 `feat/echo-buckle`；提交与远程PR以根[STATUS](../../STATUS.md)为准。

## 行为与追溯

- 配方必须成功带回；制作10铁屑＋3林晶＋1断碑核心，强化8铁屑＋3林晶至+1。制作／强化不自动装备，一槽手动装卸，出征锁定。
- 成功招架／反射后120模拟tick内，首次基础重击本体命中回5／8专注；攻击ID去重、满100也消费。空挥、盾挡／仅破盾、技能及反弹不触发；弓按实际命中时刻判断。
- 旧v1缺字段读取不写回；非法库存与装备拒绝。制作、强化、装卸及致命重击的存储失败保留旧状态。临时窗口不跨复起、房间或场景恢复。
- 逐条实现／验证映射见[STATUS追溯矩阵](../../STATUS.md)；规则口径见[成长设计T09](../../docs/design/PROGRESSION_DESIGN.md)。

## 验证账本

固定证据目录为本目录。Windows、Node24.18.1、Chrome154、Phaser4.2.1；浏览器1280×720。使用已安装Chrome：

```powershell
$env:PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH='C:/Program Files/Google/Chrome/Application/chrome.exe'
$env:NEKA_EVIDENCE_ROOT='evidence/t09-echo-buckle/release'
```

| 命令 | 结果 | 原运行时间（2026-12-12，+08:00） | 证据 |
|---|---|---|---|
| `node --test tests/trinkets.test.mjs tests/save-store.test.mjs tests/game-session.test.mjs tests/progression.test.mjs` | 69通过／0失败 | 17:09:46 | [规则账本](rules/verification.json)、[日志](rules/targeted.txt) |
| `node --test tests/trinkets-scene.test.mjs tests/character-skills-scene.test.mjs tests/melee-hit-scene.test.mjs` | 30通过／0失败 | 17:11:10 | [场景账本](combat/verification.json)、[日志](combat/targeted.txt) |
| `node tests/trinkets.browser.mjs` | 7组通过、浏览器错误0 | 17:10:55–17:11:00 | [工坊账本](workshop/acceptance.json)、[视觉记录](workshop/review.md) |
| `node tests/trinket-combat.browser.mjs` | 4条真实输入对照通过 | 最终串行集成17:16:43–17:24:18再次覆盖 | [最终战斗结果](release/combat-browser/acceptance.json) |
| `npm run test:formal` | 192通过／0失败 | 17:13:32–17:13:33 | [日志](formal.txt)、[运行记录](formal-run.json) |
| `npm test` | Demo132通过／0失败 | 17:13:32–17:13:34 | [日志](demo.txt)、[运行记录](demo-run.json) |
| `npm run verify:demo` | 77冻结文件SHA256通过 | 17:13:32 | [日志](freeze.txt)、[运行记录](freeze-run.json) |
| `npm run test:phaser-probe` | 2条逻辑与真实Arcade浏览器通过 | 17:16:39–17:16:43 | [日志](release/test-phaser-probe.txt)、[运行记录](release/test-phaser-probe-run.json) |
| `npm run test:formal-app` | 11脚本串行全部通过；工坊7组与战斗4条对照再次通过 | 17:16:43–17:24:18 | [集成日志](release/test-formal-app.txt)、[运行记录](release/test-formal-app-run.json)、[最终工坊账本](release/workshop/acceptance.json) |

规则早期账本中的package.json指纹早于追加两份饰物浏览器入口；其直接Node命令、规则源码、测试和锁文件未变。场景15／15、工坊8／8指纹一致；[最终只读审查](final-review.md)未发现有代码证据的阻断。[最终验证账本](release/verification.json)统一记录72个源码／测试／配置文件的SHA256、运行环境和五条完整门禁；文档更新不改变所测运行版本。全部命令已退出，最终工坊报告确认服务停止，未结束其他会话进程。

## 已查看画面与边界

工坊代理逐张查看12张截图，主线程独立复核以下三张；1280×720的材料／费用、等级、效果、按钮与出征HUD可读可达。完整画布在工坊滚动时位于视口上方，沿用现有长侧栏。

- [制作前费用与持有](workshop/03-ready-to-craft.png)
- [+1封顶与装备状态](workshop/09-upgraded-equipped-cap.png)
- [出征饰物HUD](workshop/12-locked-expedition-hud.png)

主线程已逐张查看最终集成的4张战斗对照截图：[无饰物刀20](release/combat-browser/none-blade-counter.png)、[0级刀25](release/combat-browser/level-0-blade-counter.png)、[+1刀28](release/combat-browser/level-1-blade-counter.png)、[+1弓28](release/combat-browser/level-1-bow-counter.png)。工坊使用合法领域事务构造胜利后的营地档；战斗只预置合法拥有／装备档，从营地真实出征，按键完成招架和重击，演员／伤害／专注写入为0。输入回执核对送达tick，模拟tick持有只排除浏览器传输漂移，不证明墙钟输入时机或真人手感。

F08／F18整体、从新档通关到制作／强化的连续路线、实体NPC、训练、真人／手柄和平衡仍未验收。本包不改变冻结Demo，不新增饰物随机池／词条；原工作区外部提交a1b4502不包含在交付中。

下一目标已完成[只读评估](next-scope.md)：T10 F06固定三房材料风险预览与分账。复用既有结算、无需新增数值／存档字段；尚未开始实现。“领取墓碑”指已领槽持久化去重，不新增实体跑尸回收玩法。
