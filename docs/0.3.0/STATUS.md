# 开发状态
Updated: 2026-12-06 10:44 +08:00
Current task: D4 完整网页版 Demo — 软件验证与 Playtest 文档完成
Mode: 交付收尾

## 当前交付

版本0.3.0。按用户明确确认继续当前网页版，完成六层切片软件范围：1角色、2武器、3类敌人、18普通战斗房、6整备节点、第3/6层两首领、两次复起、普通/高难、撤离/终点结算、防重复发奖、永久收藏、本地保存、导出、完整HUD。保留无限重试单房训练。

角色继续原创明亮森林像素／蓝兜帽方向；两把武器均自上而下劈砍，长刀双手蓄力与踏步；跑跳、翻滚、受击与刀光随逻辑帧，挥刀音效移到有效帧。

用户已试玩认可W0基础玩法，旧0/3真人表及正式引擎选择不阻塞完整网页版开发。本轮在软件完整流程验证后更新PLAYTEST.md；外部真人样本、实际手柄和主观体验结果仍未伪造，不宣称已通过。

## 范围与边界

- 实际根目录：E:/Project/ai-game/neka-blade，非Git仓库，未提交／推送。
- 依据：E:/Project/ai-game/首个Demo-GDD.md、灰盒原型设计规格.md；实施选择DEMO_DESIGN.md。
- 禁止访问或扫描 E:/Project/ai-game/demo，整个开发未查看该目录，不递归扫描父目录。
- 工程代码、文档、证据均在本目录；允许Node、PowerShell、浏览器测试与网络素材，运行资产均原创程序绘制与合成声音。无运行时第三方依赖。
- 单代理执行；未创建Git、提交、推送或向他人发送消息。

## 验证命令与当前结果

2026-12-06，在最后一次运行时代码修改后全量实跑：

| 命令 | 当前结果 | 证据 |
|---|---|---|
| npm test | 51/51，失败0 | evidence/unit-tests.txt |
| npm run test:browser | 15/15，控制台错误0 | evidence/browser-tests.txt、browser-report.json |
| npm run test:animation | 4/4，50固定姿态，错误0 | evidence/animation-tests.txt、animation-report.json |
| npm run test:expedition | 11/11，32战斗路线，错误0 | evidence/expedition-tests.txt、expedition-report.json |

Chrome154.0.8037.98 / Node24.18.1，1440×1000、1024×800、1280×720。远征死亡至可操作148ms；训练148.8ms，目标<500ms。时钟证据：expedition-retry-timing.json、retry-timing.json。

两把武器分别用正常输入通过全部18普通房和两首领；没有覆盖位置、生命或AI。两首领的常规循环、落雷避让、三次真实招架／反弹到核心处决均验证无伤。长刀完整六层浏览器通关登记20战斗房、6节点、胜利带出600点。普通第2层失败保留60／损失40；高难首死清空未结算且保留收藏；刷新解锁与存档均验证。脚本路线不等于真人数据。

## 条款追溯

完整逐条“条款→实现→证据”见ACCEPTANCE.md（含G01–G16各行与GDD第3–8节/B-C切片各条）；本状态不重复维护第二张完整矩阵。

- combat/weapons/hero：基础动作、两套时序、同帧结算、方向、碰撞、专注、首领机制。
- expedition/session：五类独立账目、复起、18房6节点/首领推进、普通扣率、高难逐死全损与幂等结算。
- levels：18个不同固定组合、相同普通生命、精英接近、六层色调。
- main/index/style/input：选择与锁定、收藏、节点风险、结算、HUD、训练与标准手柄菜单。

## 变更记录（最新在上）

### D4 2026-12-06 完整交付验证与文档

- 文件：README.md、ACCEPTANCE.md、PLAYTEST.md、STATUS.md、VISUAL_DESIGN.md；main.js增加HUD已结算收藏、下一节点，session.js导出过滤已归档房间；combat.js明确导出DEMO_BATTLE标签，移除本轮失效导入。
- 结果：上述四命令全部通过；共81项检查，另有50旧姿态与12新增关键帧。
- 文档：完整软件验证后才写Playtest测试路线、动作核对、风险提问、5位参与者空表和复测表。
- 证据：evidence/14–27画面、expedition-report.json、full-expedition-export.json；关键源码与产物哈希见evidence/delivery-manifest.json。
- 已实际查看：14菜单、15房间、16首节点、17/21首领、22胜利、25菜单小窗、26节点小窗、27长刀／首领预警／处决关键帧；均符合当前构图和状态。
- 提交：非Git，无commit或diff-stat可提供；完整修改范围如下。

### D2/D3 2026-12-06 双武器、首领、18房与界面整合

- 新增src/weapons.js、levels.js、session.js、tests/demo-combat.test.mjs、demo-route.mjs、expedition-browser.mjs。
- 修改combat/hero/forest/main/input/audio、index/style、package/lock、原browser测试改选训练入口。
- 长刀动作定位、首领循环与三共鸣处决、致命落雷、原创首领绘制、六层UI、复起/奖励分离、本地收藏、风险结算、导出和手柄菜单。
- 本阶段验证51/51逻辑、11/11远征、15/15原浏览器、4/4动画；远征重开149ms（该阶段值），最终值见上表。

### D1 2026-12-06 远征账本

- 新增DEMO_DESIGN.md、src/expedition.js、tests/expedition.test.mjs；状态、两复起、锁定武器、固定武器收藏进度、普通/高难、幂等发奖与存档校验。
- 独立账本8/8通过，已并入最终51项。

### 历史W0 2026-12-06 翻滚方向

- 修复攻击收招反向翻滚先沿用旧朝向的问题；起手取当前移动输入，无输入沿朝向，中途锁定。
- 当时31/31逻辑、15/15浏览器、4/4动画50姿态；evidence/13-roll-direction.png。已并入最终回归。

### 历史W0 2026-12-05 动画与反馈

- 新增hero.js分部位跑跳、翻滚、上往下刀斩、方向受击闪白与倒下淡出；补充有效命中闪亮、失衡条、死亡任务提示修复。
- 当时30/30逻辑、14/14浏览器、3/3动画45姿态；evidence/10、11、12及before-animation。

### 历史W0 2026-12-05 视觉修订与初始原型

- 独立60Hz固定六敌、基础战斗、训练、暂停、输入、日志导出；之后参考Soul’s Remnant官方截图改为森林像素、原创角色、遗迹、小地图和底栏，版本0.2.0。
- 当时27项逻辑通过，视觉阶段浏览器14项；before-redesign与reference目录保存研究证据。原有0/3真人和引擎门槛已被用户2026-12-06最新决定取代，不再作为开发阻塞。

## 修改范围与运行态

本轮新增DEMO_DESIGN.md、src/expedition.js、weapons.js、levels.js、session.js、tests/expedition.test.mjs、demo-combat.test.mjs、demo-route.mjs、expedition-browser.mjs。修改src/combat.js、hero.js、forest.js、main.js、input.js、audio.js、index.html、style.css、package.json、package-lock.json、tests/browser.mjs、README.md、ACCEPTANCE.md、PLAYTEST.md、VISUAL_DESIGN.md、STATUS.md及evidence。其他既有内容保留。

127.0.0.1:4173静态服务器保留供用户刷新试玩，沿用已运行会话62215，本轮未额外启动服务器。无新临时诊断脚本或运行数据目录需要清理；tests/demo-route.mjs是可复跑验收工具。

## 已知限制与下一步

- 完整Demo软件目标已达成，没有等待用户确认的开发阻塞；下一步按PLAYTEST.md收集真实反馈再定向调整。
- 实际手柄硬件、主观音效／手感、首次操作理解、10–40秒房间时长与多人样本尚待真实测试。
- 收藏仅当前浏览器当前地址本地保存；没有中途远征存读档，刷新中断不会带出奖励。
- 六层复用地形，通过组合、精英、配色与首领推进。正式成长60/40、幸运、词条、制作、联网、无限地图均为GDD留后续内容。
- 交付平台按用户选择为网页版，没有另行迁移原生PC引擎。
