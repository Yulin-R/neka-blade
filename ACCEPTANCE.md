# GDD 实现与验收追溯

2026-12-07，0.5.0。依据 [Demo-GDD.md](Demo-GDD.md) 及 [灰盒原型设计规格.md](灰盒原型设计规格.md) 开发。用户已试玩认可 W0，并明确选择继续当前网页版完成完整 Demo、完成后再提供 Playtest 文档；因此正式引擎迁移与原先真人表不再是本次软件开发的前置阻塞。真人测试属于后续体验验收，不以脚本冒充。

## 基础动作与单房（灰盒 G01–G16）

统一执行 `npm test`；浏览器输入与 HUD 补充执行 `npm run test:browser`。

| 条款 | 实现位置 | 验证证据 |
|---|---|---|
| G01 同级普通敌人一次有效命中，攻击编号去重 | combat.hitEnemy / resolvePlayerAttack | combat.test.mjs G01 |
| G02 正面轻斩被盾阻挡不扣血 | combat.shielded / hitEnemy | G02 |
| G03 重斩先破盾，后续伤本体 | combat.hitEnemy | G03、浏览器破盾窗口 |
| G04 背面直接伤盾卫本体 | combat.hitEnemy 来源方向 | G04 |
| G05 反弹归属、回射和专注去重 | combat.resolveParry | G05 |
| G06 空防御不产生专注 | combat.defend / gain | G06 |
| G07 凝神50消耗/60持续/180冷却/敌时0.4 | combat.inputs / tick | G07 |
| G08 两护势与45帧保护，同帧不重复扣 | combat.damage | G08 |
| G09 同帧玩家击杀先于敌人命中 | combat.tick 结算顺序 | G09 |
| G10 发射者死亡不删除已发箭 | combat.moveProjectiles | G10 |
| G11 清房一次、清敌箭、开出口 | combat.tick | G11 |
| G12 目标0.5秒内重开，状态清理 | combat.reset / session.death | G12、expedition-retry-timing.json |
| G13 固定D/W的1–3命中曲线 | combat.hitsForLevels | G13 |
| G14 按住不连发，只响应边沿 | combat.capture / input | G14、浏览器鼠标按住 |
| G15 单跳可达P1→P2 | combat.movePlayer | G15 |
| G16 零专注基础路线可清六敌 | tests/route.mjs | G16、baseline-route.json |

附加：6帧缓存与离地宽容、空中重力、攻击取消、移动反向翻滚、前半圆招架、连续弹道、实体遮挡、近远程各一出手名额、暂停、窗口失焦、标准手柄均有 logic/browser 回归。训练保留原固定六敌编排；完整远征不修改巡行刀灰盒数值。

## 完整远征（GDD 第3–8节与B/C）

| 条款 | 实现位置 | 验证命令／证据 |
|---|---|---|
| 三角色，基础移动、防御与角色技能独立于武器 | combat / weapons | npm test：两武器对照与动作回归 |
| 四把武器：双近战与双远程 | weapons / hero / combat.fire | progression.test、camp-browser：弹道／瞄准／全六层 |
| 出征选武器，整趟锁定 | main.begin、Expedition.weapon | expedition-browser：解锁后出征长刀、暂停配置禁用 |
| 三类普通敌人 | ENEMY / levels | 18房合法配置与原G用例 |
| 六层，每层三个普通房 | FLOORS / Expedition.advance | 18房状态测试、完整浏览器路线 |
| 六个奖励／整备节点 | Expedition.advance / main.showNode | claimedNodes=6，expedition-report.json |
| 第3层首领 | battleOptions / combat.boss | 17-boss-room.png，完整路线 |
| 第6层终点首领 | battleOptions / combat.boss | 21-boss-room.png、22-victory.png |
| 第1–5层节点可撤离 | Expedition.choose / withdraw | 节点合法推进测试、首层实际撤离 |
| 第3层首领后可撤离或进第4层 | boss-exit → checkpoint | 状态机单测、浏览器继续路线 |
| 第6层胜利结束并结算 | Session.tick / Expedition.finish | 完整20战斗房，带出600点 |
| 模板复用仍有深度推进 | 18个固定组合、精英接近、各层配色 | 18个独立配置签名、两武器分别18房正常输入可清 |
| 普通敌人生命不随深度无限上升 | hitsForLevels，精英只变接近压力 | 18房HP固定测试 |
| 两首领常规攻击循环 | BOSS_MOVES / updateBoss | bossRoute：普通动作、符箭、落雷／突进 |
| 完整高风险机制处决路线 | resonate / resolveParry / hitEnemy | 两武器×两首领正常输入三共鸣处决；无伤 |
| 首领生命独立于普通命中公式 | reset 的18/26独立生命 | 生命与基础削血击杀测试 |
| 少数致命招式有独特预警 | doom / bossTelegraph / audio | 红柱锁定、单／双落点，27-demo-keyframes.png |
| 致命攻击可走开或闪避处理 | damage(...,lethal) | 致命招式走开/翻滚有效，招架无效测试 |
| 死亡清除首领机制进度 | Game.reset | 三共鸣处决与死亡归零测试 |
| 每趟两复起且不补充 | Expedition.revives / die | 前两死复起、第三死结束 |
| 复起重置当前房入口状态 | session.death → game.reset | 两护势/50专注/弹体清理/原敌人/机制归零 |
| 消耗复起不随快照回滚 | 账本独立于Game | session/expedition单测、实际浏览器重试 |
| 每层随机种类与品质奖励，只抽一次 | progression.rollReward / claimedNodes | progression.test抽样16组合、camp-random-loot.png |
| 奖励不替换当前武器 | weapon属性与pending分离 | 当前blade、pending为glaive、profile仍0 |
| 撤离后加入收藏，下次可选 | finish / localStorage / refreshCollection | 撤离100、刷新解锁、长刀出征 |
| 继续不自动结算 | pending持续，profile不变 | 节点风险文案、状态机测试 |
| 局内构筑与永久账本分离 | build / profile / pending | 临时强化替换与远征结束清除 |
| 普通可复起死亡不扣奖励 | Expedition.die | 连死两次pending仍100 |
| 普通仅最终失败扣一次 | finish幂等、result保护 | 重复die/finish不再结算 |
| 普通失败层不给奖励 | pending的floor筛选 | 第3层首领失败不发100，之前200扣35%保留130 |
| 普通按失败层45%→5%曲线扣此前奖励 | failureRate | 1–10层比例单测，软件关卡范围仅1–6 |
| 高难每次死亡清空当时未结算 | die 的 hard 分支 | 第一次死pending=0、后得奖励第二死再清 |
| 已结算收藏不受死亡影响 | profile独立 | 普通/高难浏览器前后profile验证 |
| 清房只登记一次 | claimedRooms / stage守卫 | 重复clearRoom与clearBoss无重复 |
| 节点奖励只登记一次 | claimedNodes | 重复advance、重开不重复发奖测试 |
| 报酬记录五类状态 | report 的 claimed/pending/settled/build/revives | full-expedition-export.json |
| HUD段数、未结算、收藏、复起、下一节点 | main.updateHud / expedition-strip | 15/17/21画面，HUD DOM检查 |
| 撤离／深入前明确风险 | riskText、node-dialog | 第2层40%保留60、第三层失败层不发、高难每次全损 |
| 最终失败显示段数、比例、损失与保留 | showResult | 23-normal-failure.png、24-hard-failure.png |
| 受击、破盾、死亡、重开等声音／动画反馈 | hero / forest / audio | 原动画50姿态、新增12关键帧、浏览器受击像素检查 |
| 键鼠与手柄基本操作和菜单 | input / main.navigateMenus | 浏览器实际键鼠、标准手柄模拟、暂停菜单恢复 |
| 可重复启动与浏览器交付 | server.mjs / 启动试玩.cmd | npm start，0.4.0版本一致 |

奖励以收藏进度计量：同一武器和品质100点为一件，普通失败残余独立跨趟累积。0.4.0按用户新增请求改为四武器／四品质随机奖励，详见CAMP_DESIGN.md。未增加材料、词条或制作经济。

| 新增用户需求 | 实现 | 验证 |
|---|---|---|
| 巡行刀实际收藏、旧长刀存档无损 | progression version2迁移 | 1150→长刀11+50，巡行刀初始1，抽取后2，回读相同 |
| 三角色被动和技能三选二 | characters / castSkill / 营地 | 九技能效果、消耗／冷却／HUD／调试覆盖 |
| 天赋树、前置、加点与重置 | TALENTS / learnTalent / resetTalents | 六天赋实战数值、免费全额返还、角色独立 |
| 营地配置存读与出征锁定 | main / profile.loadout / battleOptions | 刷新保持、切房／复起快照、1280×720可达 |
| 双远程种类和品质装备 | bow / staff / QUALITIES | 各18房+两首领普通输入；双远程完整浏览器胜利 |
| 品质伤害、不重复叠伤、不误算反弹 | hitEnemy / projectile.kind | 普通×1、史诗×1.6、主动射击无共鸣／无远距处决 |

## 软件结果与体验边界

以下为0.3.0历史调试验证；0.4.0当前结果见STATUS.md、camp-browser-report.json和camp-unit-tests.txt。2026-12-07调试接入后已跑：`npm test` 62/62；`test:browser` 15/15；`test:animation` 4/4、50姿态；`test:expedition` 11/11、32战斗路线、12新增关键帧；`node tests/boss-feedback-browser.mjs` 5/5、32组符箭弹道、9关键帧；`node tests/debug-browser.mjs` 5/5，共102项，浏览器错误0。原有浏览器回归通过debug=0关闭辅助，调试专项验证无敌、无限专注、无冷却、跨房保留及普通模式恢复。首领刀击／反弹共用本体受击框，符箭虚实线与真实弹道一致，证据见boss-feedback-after.json及after-sheet.png。最终结果与哈希以 STATUS.md 及 evidence 内报告为准。

GDD 第9节的3名W0/5名A5真人样本尚无完整正式记录；用户已给出W0玩法通过反馈，但不将其冒记成这些人数。实际手柄硬件、主观动作手感、首次理解、路线偏好及10–40秒目标仍留待 PLAYTEST.md 的真实测试。本版的软件实现可交付，不宣称这些体验结果已通过。

用户确认网页版替代本次原生PC引擎迁移；联网、制作、正式幸运/60:40成长公式、无限内容均为源GDD排除或留待成长原型的项目。

## 0.5.0 新增请求追溯

| 用户要求 | 实现 | 验证 |
|---|---|---|
| 参考视频合集与同类游戏、网络素材 | EXPLORATION_DESIGN.md；三期完整视频语音稿＋关键帧、两款游戏官方截图；Kenney CC0四张装饰素材 | evidence/research；包内License.txt；运行图片本地加载、网络错误0 |
| 优化角色与武器 | hero.js三种轮廓、四武器细节；原下劈、翻滚与受击保留 | animation.test.mjs、animation-browser.mjs、exploration-heroes.png |
| 增加怪物类型 | combat.js、levels.js、forest.js三种新怪，独立起手、锁向、有效与收招；单类训练 | exploration.test.mjs；普通规则四武器实际18房＋2首领共80路线 |
| 地图功能与玩法优化 | maps.js共享三种地形；main.js的M地图暂停与返回；高台星泉G／LT一次恢复 | exploration-browser.mjs；三条正常跑跳路线、地图恢复与1280×720画面 |
| 保留收藏、营地、技能、调试和六层风险规则 | 收藏schema及奖励账本不变，默认调试保留 | 全套原回归47项；旧1150点迁移、三武器完整六层及600点结算继续通过 |

2026-12-07初次交付运行：npm test 85/85；test:browser 15/15；test:animation 4/4；test:expedition 11/11；boss-feedback 5/5；debug 5/5；camp 7/7；exploration 5/5；总137项，错误0。自动化不替代真人体验验收。

## 0.5.0中央石柱跳跃修复（2026-12-07）

第3层第2房glade从柱顶y=3跳跃最高仅达5.9，低于目标平台y=6；canopy亦不可达。将两套柱顶提高至3.5，其余平台与全局跳跃物理不变；ruins原柱顶3.2保留。tests/pillar-jump.test.mjs与pillar-jump-browser.mjs覆盖从出生点经第一平台到柱顶，站稳松键后单跳至目标；三套无敌人地形路线均通过，真实D＋Space经输入层验证通过，重复路线与定帧截图一致。原星泉路线继续通过，画面／碰撞／小地图共用同一修复数据。

本次最后运行时代码后全量88项逻辑＋52项原浏览器检查＋2项柱顶浏览器专项，共142项通过、错误0。各命令与退出码见evidence/pillar-regression-summary.json；前后轨迹见pillar-jump-before.json、pillar-jump-after.json；截图见pillar-jump-before-apex.png、pillar-jump-after-landing.png。P01–P05用户记录保留；真实修复体验待复测。

## 0.5.0右手持握与鼠标瞄准（2026-12-07）

三角色四武器均采用右手主握，左右转身时按右臂远近改变武器遮挡；长刀左手辅助、弓左手拉弦。鼠标在场景内决定弓与法杖射击方向，支持完整方向、移动中反向射击、蓄势时调整；发射与青色虚线共用shotAim。W/S与活动手柄仍可上下瞄准，鼠标离开／失焦后清理，近战方向和翻滚锁向保留。

新增6项逻辑覆盖方向、近战隔离、锁向、边沿、散射与24种持握组合；6项浏览器专项覆盖12条方向场景、三种视窗、输入回退、暂停及两武器真实右键实时时钟。最后源码后94逻辑＋60浏览器／动画，共154项通过、错误0；原四武器80战斗、星泉与柱顶路线继续通过。证据见evidence/mouse-aim-after.json、mouse-regression-summary.json与mouse-aim-after-live.png；哈希以delivery-manifest.json为准。操作与视觉夹具不冒称实战路线，真人手感和硬件手柄复测待反馈。
