# 开发状态
Updated: 2026-12-08 +08:00
Current task: 0.5.1 武器扩展与数值调整（2026-12-08）
Mode: 本地调整完成；116项逻辑、73项浏览器检查通过，浏览器错误0

## 本轮验证（2026-12-08）

116项逻辑与73项浏览器检查通过，六武器实际布局120条战斗路线可完成；两份集中武器文档已同步更新。具体武器设计、数值和验证证据仅维护在[版本武器介绍](assets/武器介绍/5.1版新增武器.md)。

## 武器下拉选择与文档整理（2026-12-08）

主菜单武器改为下拉框，下面随选择显示轻击、重击、首领伤害和收藏状态；可预览未解锁选项，出征和训练仍受收藏解锁限制。已解锁选择保存到本机，营地品质同步。106项逻辑及39项浏览器检查通过，三种窗口均无溢出。介绍文档统一放在assets/武器介绍/，根目录只保留导航，详细内容不再重复维护。

## GitHub公开发布（2026-12-07）

用户授权新建公开仓库并提交当前工程。仓库为 https://github.com/kingpluginser/neka-blade，分支main；提交身份采用实际GitHub账号及其noreply邮箱，未修改全局Git身份。游戏运行时代码未作修改。

公开范围为58个文件：源码、自动化测试、设计与Playtest文档、启动脚本，以及实际加载的四张Kenney CC0环境图和原许可。`.gitignore`排除node_modules、本地配置与密钥文件、研究视频与参考截图、下载原包及生成的测试证据；本机文件均保留，PLAYTEST的P01–P05五行未修改。仓库保留evidence/.gitkeep，保证单独运行浏览器专项时输出目录存在。

发布验证：npm test 94/94；仅由Git暂存文件导出的干净副本再次npm test 94/94。该副本独立端口浏览器启动成功，四张运行素材全部加载、训练角色可移动，页面及HTTP错误0。提交内容总计约0.4MB，常见凭据格式扫描无命中。未重新运行全部历史浏览器路线，前轮154项记录见下；本轮未刷新用户当前游戏页、未停止4173服务、未访问E:/Project/ai-game/demo。

本地发布证据：evidence/github-publication-audit.json（文件清单及SHA256）、github-unit-tests.txt、github-clean-unit-tests.txt、github-clean-browser-smoke.json。上述输出与历史evidence均不上传；实际提交号及远端同步状态以Git记录为准。

## 本轮：右手持握与鼠标瞄准（2026-12-07）

用户要求三角色改为右手持武器，并让远程攻击方向由鼠标位置决定。继续仅修改本工程内源码、测试、说明和证据，使用既有Node／Playwright；不新增依赖，不访问或扫描E:/Project/ai-game/demo、不递归扫描父目录、不刷新用户当前远征。单代理；非Git，无提交／推送。修改前基线npm test 88/88。

1. 持握 → heroPose保留朝向，drawHero按右臂远近切换武器与身体的遮挡；右手主握、左手辅助或拉弦，空闲左臂自然下垂。覆盖三角色四武器左右两向24个组合；原下劈、翻滚、受击反馈与判定不变。
2. 输入与发射 → Input记录画布内鼠标并按实际CSS尺寸换算世界坐标；弓／法杖支持完整方向瞄准、移动中反向射击及蓄势期间调整。shotAim统一发射与青色虚线，法杖散射以鼠标方向为中轴，持握姿势随方向转动。W/S与活动手柄覆盖鼠标；离开画布、失焦、重新聚焦时清理目标。近战不被鼠标改向；翻滚与招架仍锁向。
3. 验证 → 鼠标四象限与正上／正下共12条双武器方向场景、三种视窗坐标、正常实时时钟下两武器真实右键蓄力、按住不连发、暂停与旧操作均通过；独立浏览器使用明确初始位置的夹具，与普通战斗路线分别记录。

运行时代码：src/input.js、weapons.js、combat.js、hero.js、forest.js、main.js及index.html操作说明。新增tests/mouse-aim.test.mjs与mouse-aim-browser.mjs；更新README、CAMP_DESIGN、VISUAL_DESIGN、ACCEPTANCE、PLAYTEST。P01–P05五行用户记录和既有B03复测项保留，地图柱顶修复未修改。

最后运行时代码后顺序实跑：npm test 94/94；npm run test:browser 15/15；npm run test:animation 4/4；npm run test:expedition 11/11；node tests/boss-feedback-browser.mjs 5/5；node tests/debug-browser.mjs 5/5；node tests/camp-browser.mjs 7/7；node tests/exploration-browser.mjs 5/5；node tests/pillar-jump-browser.mjs 2/2；node tests/mouse-aim-browser.mjs 6/6，共154项、浏览器错误0。原四武器80战斗路线、3星泉路线与3柱顶路线通过。

证据：evidence/mouse-aim-red.txt、mouse-aim-red-browser.txt为修改前失败复现；mouse-aim-after.json为最终鼠标与键盘／模拟手柄验证；mouse-regression-summary.json列出10命令退出码，mouse-regression-*.txt为本轮日志。已实际查看before／after-grips、after-attacks、after-hud、after-live画面。实时专项最初因测试夹具在同一Game重置后未采样右键释放而超时，补正常空输入帧后通过，未改生产reset保留按键边沿的规则；独立启动实测诊断见mouse-aim-live-diagnostic.json。

静态服务127.0.0.1:4173会话95484继续运行，未刷新用户页面。用户应在本趟结算后刷新载入；存档与默认调试配置不变。真实手柄硬件、用户主观右手姿态与鼠标手感仍待复测。

## 已完成修复：柱顶重新起跳（2026-12-07）

用户反馈第3层第2房中央柱顶无法跳到右上平台。先补正常输入复现：glade柱顶y=3，单跳最高y=5.9，目标y=6；canopy柱顶y=2.5，最高y=5.4，同样失败；ruins原路线可达。旧星泉路线直接从第一平台起跳，漏测了在中央柱顶站稳再跳的路线。

运行时代码仅修改src/maps.js两处：glade柱顶3→3.5、canopy柱顶2.5→3.5，目标高度差降为2.5，最高y=6.4；ruins保持3.2。共享地形同步碰撞、画面和小地图，全局起跳速度、重力、输入、角色动作及战斗代码均未修改。

成功标准与验证：

1. 从出生点用普通跑跳抵达柱顶，站稳松键后重新起跳 → 三套地图均落在y=6目标平台，含重复路线一致性。
2. 真实D＋Space进入输入层 → 成功起跳并落上目标平台，未用调试辅助。
3. 原星泉／战斗／收藏／营地回归 → 全部通过；P01–P05原五行用户记录逐字保留。

最后运行时代码修改后顺序实跑：npm test 88/88；npm run test:browser 15/15；npm run test:animation 4/4；npm run test:expedition 11/11；node tests/boss-feedback-browser.mjs 5/5；node tests/debug-browser.mjs 5/5；node tests/camp-browser.mjs 7/7；node tests/exploration-browser.mjs 5/5；node tests/pillar-jump-browser.mjs 2/2，总142项，浏览器错误0。原四武器80条战斗、3条星泉路线保持；新柱顶路线是无敌人地形夹具，不冒称实战无伤。

复现日志evidence/pillar-jump-red.txt、pillar-jump-before.json；回归命令与退出码pillar-regression-summary.json；修复后轨迹与键盘结果pillar-jump-after.json；全套日志pillar-regression-*.txt。已实际查看修复前最高点和修复后落地截图pillar-jump-before-apex.png、pillar-jump-after-landing.png。新增tests/pillar-jump.test.mjs、pillar-jump-browser.mjs，并扩展exploration-route.mjs；交付哈希见delivery-manifest.json。

执行范围仅本工程；未访问或扫描E:/Project/ai-game/demo，未刷新用户当前游戏。静态服务仍为127.0.0.1:4173，会话95484。非Git，无提交／推送。用户应在本趟远征结算后刷新载入修复；收藏存档不变，无中途远征存读档。真人修复复测待反馈。

## 0.5.0初次交付范围与成功标准（历史记录）

1. 读取用户B站合集与同类游戏参考 → 保存三期视频关键帧、时间点及素材许可，区分研究图与运行素材。
2. 精准接入美术、新敌人与地图玩法 → 三角色四武器外观、三种新敌人、三套地形、星泉、M地图；不改收藏ID、原风险结算及默认调试。
3. 验证并交付 → 普通规则四武器80条战斗路线、三条星泉跑跳路线、原有全套回归、定帧画面和小窗检查，保留真人表。

允许路径仅E:/Project/ai-game/neka-blade内源码、测试、文档、证据与素材；允许公开网络研究与合法素材下载、Node/PowerShell与独立headless浏览器验证。禁止访问或扫描E:/Project/ai-game/demo，不递归扫描父目录，不刷新用户当前浏览器游戏，不新建Git或提交推送。已重跑0.4.0基线76逻辑和47浏览器检查全部通过。

实施与来源见EXPLORATION_DESIGN.md；本轮交付记录与证据如下。

## 0.5.0本轮交付

已实现：三角色／四武器外观细化，棘枪卫／苔甲兽／孢灯术士三种新怪，18房内三套地形轮换、三种新怪训练、M／View远征地图、G／LT高台星泉。星泉每房一次恢复1护势／40专注，不发收藏。地图暂停且按原状态返回，地形数据与模拟／渲染／小地图共用。同轮散射防御只计一次，成功防御后清除同轮后续敌弹，新攻击仍有效。近战视线受墙遮挡，原动作方向、首领和远程提示保留。

研究合集17期中选看关卡设计、敌人AI、地牢探索三期，语音识别及联系表已实际检查；另看Soul’s Remnant与Dead Cells官方截图。下载Kenney Pixel Platformer 1.2原包与CC0许可；运行仅加载四张路牌／植物图，主体绘制原创。未提取原游戏素材。

最终源码后顺序执行全部命令（2026-12-07）：

| 命令 | 结果 |
|---|---|
| npm test | 85/85 |
| npm run test:browser | 15/15 |
| npm run test:animation | 4/4，50姿态 |
| npm run test:expedition | 11/11，32路线 |
| node tests/boss-feedback-browser.mjs | 5/5，32弹道9关键帧 |
| node tests/debug-browser.mjs | 5/5 |
| node tests/camp-browser.mjs | 7/7，43路线 |
| node tests/exploration-browser.mjs | 5/5，80战斗路线＋3星泉跑跳路线 |

合计137项通过，浏览器错误0。80路线使用实际三种地图、四武器各18普通房＋2首领，不改位置／血量／AI，显式普通规则；星泉跑跳为无敌人地形可达性场景，不能冒称实战无伤。旧营地测试继续覆盖长刀／弓／法杖完整六层600点。原报告脚本部分保留历史固定date元数据，实际本轮运行日期以此记录和delivery-manifest.json为准。

证据：evidence/exploration-unit-tests.txt、exploration-regression.txt、exploration-browser-report.json、exploration-routes.json、exploration-shrine-routes.json；已实际查看exploration-heroes、glade、canopy、ruins、atlas、small-map、shrine和camp-characters-skills。小窗地图已压缩至标题和返回同时可见。

更新README、VISUAL_DESIGN、ACCEPTANCE、PLAYTEST，新增EXPLORATION_DESIGN；P01–P05原五行数据逐字保持。保留默认调试，普通体验需debug=0。当前服务127.0.0.1:4173会话95484；为本地PNG类型支持重启了静态服务，未刷新用户页面。无Git、无提交推送，未访问禁止目录。

后续：用户结束当前远征后刷新确认0.5.0，按PLAYTEST新增路线反馈画面、读招与支路收益；真实手柄、主观难度和首次操作理解尚待真人测试。

以下均为0.4.0及更早的历史记录，不代表本轮待办或新结果。

## 当前扩展与成功标准（2026-12-07，已完成）

用户确认：巡行刀参与收藏；增加两把远程武器；守望营地配置角色技能和天赋；每层通关随机武器种类与品质，其他设计可自行发挥。此前提议的固定轮换奖励被本次随机奖励要求取代。实现总计浪客／林卫／星术师三角色、巡行刀／坠星长刀／林弦弓／星枝法杖四武器；每角色一个被动、三个主动选两个，E/F与RB/RT；六节点各抽一次100点，普通／高难原风险结算继续生效。品质分普通60%／精良25%／稀有12%／史诗3%，只使用已装备品质加成，重复收藏不无限叠伤。每角色初始3天赋点，安全带出每层再获1点，可在营地重置。

1. 收藏迁移与随机账本 → 验证旧长刀1150点完整保留、巡行刀初始100点、四种武器／四品质、领取和结算幂等、风险扣除。
2. 双远程与三角色技能／天赋 → 验证真实弹道、实体阻挡、盾／首领归属、技能消耗和冷却、出征配置锁定、调试辅助。
3. 营地配置与实战HUD → 验证保存／刷新、选择与加点、完整远征、普通输入路线与小窗画面；更新文档与证据。

允许范围仍仅本工程代码／测试／文档／证据，Node／PowerShell／浏览器本地验证；禁止访问或扫描E:/Project/ai-game/demo，不递归扫描父目录，不刷新用户当前游戏。非Git，无提交／推送。修改前实跑npm test62/62、test:expedition11/11（32路线），evidence/collection-baseline-expedition.txt。

## 当前交付

版本0.4.0。按用户明确确认继续当前网页版，并按最新请求扩展守望营地、3角色、4武器、技能三选二、天赋树和随机品质收藏；保留3类敌人、18普通战斗房、6整备节点、第3/6层两首领、两次复起、普通/高难、撤离/终点结算、防重复发奖、永久收藏、本地保存、导出、完整HUD。保留无限重试单房训练。

角色继续原创明亮森林像素方向：蓝兜帽浪客、绿甲林卫、紫帽星术师。两近战武器仍自上而下劈砍，长刀双手踏步；新增弓／法杖真实弹道、瞄准线、技能施放姿势和特效。动作仍跟随逻辑帧。

按用户最新要求，应用默认读取src/debug.js的DEBUG_CONFIG开启调试：无敌（含落雷）、无限专注、闪避和两个角色技能无冷却、判定显示。Esc菜单可即时分别开关；enabled:false或URL的debug=0进入普通模式。所有正常战斗回归显式debug=0，调试专项另行覆盖。

用户已试玩认可W0基础玩法，旧0/3真人表及正式引擎选择不阻塞完整网页版开发。本轮在软件完整流程验证后更新PLAYTEST.md；外部真人样本、实际手柄和主观体验结果仍未伪造，不宣称已通过。

## 范围与边界

- 实际根目录：E:/Project/ai-game/neka-blade，非Git仓库，未提交／推送。
- 依据：E:/Project/ai-game/首个Demo-GDD.md、灰盒原型设计规格.md；实施选择DEMO_DESIGN.md、CAMP_DESIGN.md。
- 禁止访问或扫描 E:/Project/ai-game/demo，整个开发未查看该目录，不递归扫描父目录。
- 工程代码、文档、证据均在本目录；允许Node、PowerShell、浏览器测试与网络素材，运行资产均原创程序绘制与合成声音。无运行时第三方依赖。
- 单代理执行；未创建Git、提交、推送或向他人发送消息。

## 验证命令与当前结果

2026-12-07，在最后一次运行时代码修改后全量实跑：

| 命令 | 当前结果 | 证据 |
|---|---|---|
| npm test | 76/76，失败0 | evidence/camp-unit-tests.txt |
| npm run test:browser | 15/15，控制台错误0 | evidence/camp-regression-browser.txt、browser-report.json |
| npm run test:animation | 4/4，50固定姿态，错误0 | evidence/camp-regression-animation.txt、animation-report.json |
| npm run test:expedition | 11/11，32战斗路线，错误0 | evidence/camp-regression-expedition.txt、expedition-report.json |
| node tests/boss-feedback-browser.mjs | 5/5，32组弹道、9关键帧，错误0 | evidence/camp-regression-boss.txt、boss-feedback-after.json |
| node tests/debug-browser.mjs | 5/5，默认开启、即时切换、跨房／重试、普通模式恢复、导出、720p | evidence/camp-regression-debug.txt、debug-report.json |
| node tests/camp-browser.mjs | 7/7，43战斗路线、29新增固定姿态，错误0 | evidence/camp-browser-tests.txt、camp-browser-report.json |

Chrome154.0.8037.98 / Node24.18.1，1440×1000、1024×800、1280×720。普通模式远征死亡至可操作147.7ms；训练148.7ms，目标<500ms。时钟证据：expedition-retry-timing.json、retry-timing.json。原浏览器报告内固定日期仍是旧交付日期；本轮执行日志与本节记录为实际复跑依据。

四把武器分别用正常输入通过全部18普通房和两首领；没有覆盖位置、生命或AI。近战三共鸣处决和远程核心期削血路线均可行。长刀、弓、法杖各自完整六层浏览器胜利，登记20战斗房、6节点、带出600点；营地专项两把远程各给当前角色6天赋点。普通第2层失败保留60／损失40；高难首死清空未结算且保留收藏；刷新解锁与存档均验证。脚本路线不等于真人数据。

## 条款追溯

完整逐条“条款→实现→证据”见ACCEPTANCE.md（含G01–G16各行与GDD第3–8节/B-C切片各条）；本状态不重复维护第二张完整矩阵。

- combat/weapons/hero：基础动作、四套时序、同帧结算、方向、碰撞、专注、首领机制。
- expedition/session：五类独立账目、复起、18房6节点/首领推进、普通扣率、高难逐死全损与幂等结算。
- characters/progression：三角色九主动、天赋前置与返还、按品质独立收藏、v1→v2迁移、随机抽取。
- levels：18个不同固定组合、相同普通生命、精英接近、六层色调。
- main/index/style/input：选择与锁定、收藏、节点风险、结算、HUD、训练与标准手柄菜单。

## 变更记录（最新在上）

### 2026-12-07 守望营地与随机收藏0.4.0

- 根据用户确认增加两远程与守望营地，其余授权补充；三角色各一被动、三主动选二，E/F与RB/RT；六天赋节点有点数／前置约束，免费返还。配置在营地保存，出征深复制，跨房／复起锁定。训练也使用所选配置。
- 四武器×四品质收藏，巡行刀初始100点并可抽中增长。旧1150长刀进度迁移成普通长刀11件+50点，不清空、不重复补发。每层节点随机一次，种类等概率，品质60/25/12/3%，各100点，六层600；失败按每物品扣除，首领失败层不发，高难逐死清空仍有效。
- 林弦弓快箭／蓄力贯穿与星枝法杖星弹／散射，扫掠碰撞、实体墙、破盾与首领受击共用入口；法杖同轮同目标去重。品质只按装备倍率，收藏份数不叠伤；主动射击不计反弹共鸣、不远距处决。
- 三角色原创头饰／配色、营地帐篷营火预览、技能姿态／特效／声音、角色护势与技能HUD、青色瞄准线和随机品质揭示卡。1280×720滚动访问所有配置。
- 新增14项逻辑测试先保留失败复现camp-red-tests.txt；最后运行时代码后共123项通过：76逻辑、15单房、4动画、11远征、5首领、5调试、7营地。营地43条路线含双远程完整六层；普通模式关闭调试，真实输入路线未改位置／生命／AI。单测另覆盖四武器各18房及两首领。
- 实际查看camp-migration、camp-warden、camp-random-loot、camp-ranged-hud、camp-small-top/armory、camp-characters-skills及camp-ranged-keyframes；29新增固定画面可重复且不改变模拟。
- 更新README、CAMP_DESIGN、DEMO_DESIGN、ACCEPTANCE、PLAYTEST，保留5位用户已填真人表。未刷新用户当前远征；未访问禁止目录；非Git，未提交／推送。

### 2026-12-07 默认开启开发调试

- 新增src/debug.js作为单一代码默认配置；应用将共享配置传给训练和Session，再传入每一战斗房与首领。Game单独构造仍默认普通规则。
- 无敌覆盖近战、弹体和致命落雷，不扣护势／硬直／死亡；真实招架和翻滚的成功反馈仍按原窗口结算。无限专注固定100且不消费；无冷却只解除闪避与凝神冷却，动作窗口保留。
- Esc内新增总开关、无敌、无限专注、无冷却，既有判定显示与总开关联动；即时切换不重开。设置跨房、复起、回营保持，刷新重读代码；画面显示DEBUG状态。
- 导出包含当前debug配置、每次入场配置快照与debugUsed，途中关闭不会抹去已使用调试的标记。R主动重试依旧按账目消耗复起。
- 新增tests/debug.test.mjs（6项）和debug-browser.mjs（5项），先复现5项失败再实现；原4套浏览器脚本仅将入口改为?test=1&debug=0，验证普通模式未被辅助掩盖。
- 最终代码后102项检查通过：62逻辑、15单房、4动画、11完整远征、5首领、5调试，错误0。先前六层和两武器普通模式路线继续通过。
- 已逐图查看debug-before-pause.png、debug-after-pause.png、debug-after-room.png、debug-small-pause.png；720p面板可滚动，调试控件与继续可达。证据另含debug-export.json。
- 修改src/combat.js、session.js、main.js、index.html、style.css及上述测试、README／PLAYTEST／ACCEPTANCE／STATUS。保留用户填写的参与者表，未刷新当前游戏，未访问禁止目录，非Git未提交／推送。

### 2026-12-07 首领判定与远程预警

- 根因：首领虽然以3倍像素比例绘制大体型，刀击、反弹与调试显示仍复用了小怪0.8×1.8受击框；bossTelegraph显式跳过符箭分支。
- combat.js新增共享hurtbox，首领本体宽2.2、高3.85，覆盖躯干和头部；刀击、反弹扫掠和调试框统一使用，身体分离距离同步到1.45。小怪宽0.8、高1.8保持；翻滚仍可穿过首领。
- forest.js复用aimLine，符箭起点为(x,y+1.3)，前36敌帧虚线追踪，36–53帧实线锁定，第54帧发射后撤除；采用发射时相同的aim与方向。凝神和暂停沿用模拟时钟。
- 新增tests/boss-feedback.test.mjs与boss-feedback-browser.mjs。修复前5项逻辑中4项失败、32组符箭均缺线；修复后56项逻辑及35项浏览器／动画／远征／专项检查全部通过。普通怪、两武器、两首领机制和完整六层正常输入通关保持通过。
- 前后证据：evidence/boss-feedback-before/after-sheet.png及before/after-frame.png，已实际查看判定覆盖、头部受击、虚实线与高低角度；evidence/boss-fix-red.txt与boss-fix-red-browser.txt保留失败复现。
- 全量浏览器并发时远征测试首个300ms移动断言曾失败；单独复跑完整远征11/11通过，未改玩法或测试阈值掩盖此时钟敏感检查。
- 更新README／ACCEPTANCE／PLAYTEST的当前自动验证记录与反馈条目，保留用户填写的真人表；真人修复复测待反馈。非Git仓库，未提交／推送；未刷新用户当前远征。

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

0.4.0新增CAMP_DESIGN.md、src/characters.js、src/progression.js、tests/progression.test.mjs、tests/camp-browser.mjs。修改src/expedition.js、weapons.js、levels.js、session.js、combat.js、hero.js、forest.js、main.js、input.js、audio.js、index.html、style.css、package.json／lock、tests/expedition.test.mjs、combat.test.mjs、debug.test.mjs、demo-route.mjs、expedition-browser.mjs、README、DEMO_DESIGN、ACCEPTANCE、PLAYTEST、STATUS及evidence。其他既有内容保留。

127.0.0.1:4173静态服务器保留供用户刷新试玩，沿用已运行会话62215，本轮未额外启动服务器。无新临时诊断脚本或运行数据目录需要清理；tests/demo-route.mjs是可复跑验收工具。

## 已知限制与下一步

- 本次0.4.0扩展已实现并验证，无待补设定；用户结束当前远征后刷新，主菜单进入守望营地试玩。按PLAYTEST.md新增路线收集真实反馈。
- 实际手柄硬件、主观音效／手感、首次操作理解、10–40秒房间时长与多人样本尚待真实测试。
- 收藏仅当前浏览器当前地址本地保存；没有中途远征存读档，刷新中断不会带出奖励。
- 六层复用地形，通过组合、精英、配色与首领推进。正式成长60/40、幸运、词条、制作、联网、无限地图均为GDD留后续内容。
- 交付平台按用户选择为网页版，没有另行迁移原生PC引擎。
