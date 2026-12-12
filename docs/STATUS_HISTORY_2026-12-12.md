# STATUS history snapshot - 2026-12-12

Archived before the context-recovery workflow update. For current state read [STATUS.md](../STATUS.md).
This is historical evidence, not a task queue. Plain code paths below are relative to the repository root; Markdown links were rebased from the original STATUS.md.

# 开发状态
Updated: 2026-12-12 11:48 (+08:00)
Current task: T03 固定可玩切片（C08 t08凝神／风浪真实三房路线进行中；t07已提交f9d70b8）
Mode: spec / subagent on

## 本次开发循环：20261211-playable-slice

- 原始目标：按 GDD 与目录文档开发；高速读招执行、护势容错、武器动作差异、单人成长与撤离风险；问题由开发方决策并记录解决方案。
- 任务来源：GDD 第7/8节、docs/PHASER_MIGRATION.md 的开发顺序、ACCEPTANCE.md 的 F01–F19；先探针，再纯规则与存档，再固定三房闭环，最后扩展与生成。
- 工程门禁：pragmatic-software-engineering；根 test:formal、Demo test、verify:demo、git diff --check；Phaser 新行为另跑真实浏览器验收。现有项目无单独 lint/typecheck 命令。
- 提交习惯：沿现有 feat/fix/chore/docs 前缀；用户明确允许本地提交代码后继续开发，不推送。
- 交付状态唯一入口：本 STATUS.md；问题与方案汇总将写 docs/DEVELOPMENT_DECISIONS.md，验收按 F 编号追溯。
- 约束：允许改仓库正式源码、测试、脚本、文档和固定证据；只读冻结 demo、现有美术来源；不回退既有改动，不删除用户暂存材料，不安装依赖，不访问其他仓库，不推送。使用已有 Node/Phaser/Playwright 与本机浏览器；测试服务器仅绑定本机，按自己启动的 PID 清理。若需要外部技术资料，只查官方主源。

## 协作模式

- 循环编号与原始目标：20261211-playable-slice，见上。
- 模式：on；当前循环跨目标有效；F18首段与F04 t06／t07已交付，当前C08 t08由主线程实现与验证，无活动写入代理；next_scope_audit已中断。
- 并发容量：当前工具16个总槽位，最多15名子代理；仅按本目标互不重叠的写集使用，端口／浏览器／证据由主线程统一管理。
- 用户开启依据：用户明确“启用子代理模式开发”并调用`$subagent-dev`。本次循环及上下文续接有效。
- 分派记录：T01 / probe_audit / 写集为空 / 已完成缺口审查 / 续接0次。发现 main.js 缺失及真实物理、暂停恢复覆盖不足。
- 分派记录：T01 / probe_implementation / phaser-probe/** / 中断后由主线程接管并完成实现与浏览器验证 / 续接0次；已确认无残留写入。
- 分派记录：T02 / t02_rules_audit / 写集为空 / 规则覆盖审查已完成并回传 / 续接0次。
- 分派记录：T02 / t02_final_audit / 写集为空、报告写 evidence/dev-loop-20261211/t02-final-review.md / 完成46项独立测试与两项缺陷复现；修复后续接请求未能送达，主线程自行整合并复验 / 续接1次。
- 分派记录：T02 / t02_release_review / 写集为空 / 独立检查修复、存档状态机及成长账本；未发现新增问题，48/48 / 续接0次。
- 分派记录：T03 / t03_architecture_inventory、t03_spec_mapping / 写集为空 / 正式入口、场景职责和F条款缺口盘点已完成 / 续接0次。
- 分派记录：T03 / t03_session_service / 仅src/application/game-session.js及tests/game-session.test.mjs / 已完成，主线程验收7项 / 续接0次。
- 分派记录：T03 / t03_shell_audit / 写集为空 / 接管与提交范围只读核对已完成 / 续接0次。
- 分派记录：T03 / t03_lifecycle_review / 写集为空 / 已完成只读审查；主线程补充生命周期断言后修复Boot退出与素材错误事件 / 续接0次。
- 分派记录：T03 / t03_action_audit / 写集为空 / 已完成；弓招架锁向、动作中跳跃、弓刀弧三个问题均在当前实现修正并补测试 / 续接0次。
- 分派记录：T03 / t03_combat_scope / 写集为空 / 已独立确认动作15/15，续接审查敌人／命中最小闭环，主线程等待只读结论 / 续接1次。
- 分派记录：T03 / t03_combat_review / 写集为空 / 只读指出受击闪色未恢复及缺少复起耗尽验证；未修改文件、未运行测试，主线程修复并复验 / 续接1次。
- 分派记录：T03 R2 / r2_rules_audit / 写集为空 / 复核盾牌格挡、破盾窗口与F03原型边界，结论已整合 / 续接0次。
- 分派记录：T03 R2 / r2_browser / 仅tests/shield-encounter.browser.mjs与package.json / 首次及唯一一次续接均因上游stream断开失败、无写入；确认代理停止后主线程接管并完成浏览器验收 / 续接1次。
- 分派记录：T03 R3 / r3_rules_audit / 写集为空 / 已完成规则与最终契约审查；提出格挡唤醒、浏览器入口接入、首帧及首刺前击杀断言，主线程已修复和复验；未自行运行测试 / 续接1次。
- 分派记录：T03 R3 / r3_domain / `tests/spear-encounter.browser.mjs`浏览器验收初稿 / 已完成；主线程扩展场景覆盖并完成实机浏览器验收 / 续接1次。
- 分派记录：T03三房流程 / room_flow_audit / `src/domain/expedition.js`与`tests/room-flow.test.mjs` / 审查后唯一续接完成资源保存与未领门禁，5项新增规则测试由主线程复验；主线程补第6项falsey资源校验 / 续接1次。
- 分派记录：T03三房路线 / room_route_review / 写集为空 / 首次与唯一续接均因上游stream解密错误中断，无产物；确认已停止后由主线程完成地图检查与实际键盘路线验收 / 续接1次。
- 分派记录：T03首领规格 / t03_boss_spec_audit / 写集为空 / 已完成GDD与成长条款只读审查，建议整备继续至首领胜利结算独立闭环；主线程核实并整合 / 续接0次。
- 分派记录：T03三房代码复核 / room_flow_code_review / 写集为空 / 定向规则6/6，无阻断问题；浏览器由主线程运行 / 续接0次。
- 分派记录：T03首领运行态 / boss_runtime_audit / 写集为空 / 已完成运行态与事务缺口审查；主线程接入 / 续接0次。
- 分派记录：T03首领规则 / guardian_rules / `src/domain/guardian-encounter.js`、`tests/guardian-encounter.test.mjs` / 规则已完成场景集成，主线程最终验证正式规则117/117及刀／弓浏览器路线 / 续接0次。
- 分派记录：T03护势容错 / guard_tolerance_audit / 写集为空 / 独立指出落雷应扣1点护势而非直接击倒，已落入规则及测试 / 续接0次。
- 分派记录：T03守卫复核 / guardian_guard_review / 写集为空 / 复核保护穿透、护势1／2／3、翻滚与招架边界，无阻断项 / 续接0次。
- 分派记录：T03守卫重试验收审查 / guardian_retry_review / 写集为空 / 复核存档失败后重建场景的等待条件与诊断数据，无阻断项 / 续接0次。
- 分派记录：F18/F19工坊缺口审查 / camp_gap_audit / 写集为空 / 两次只读审查；确认成长规则已存在，缺营地发现／制作展示与真实带回后再出征路线 / 续接1次。
- 分派记录：T03工坊线索规则 / clue_rules / `src/domain/progression.js`、`src/domain/save-store.js`、`tests/progression.test.mjs`、`tests/save-store.test.mjs` / 已完成；定向46/46，主线程正式规则123/123及完整浏览器通过 / 模型与思考档位继承原分派，恢复时无法核实更细配置 / 续接0次。
- 分派记录：T03工坊界面 / camp_ui / `src/main.js`、`index.html`、`styles.css` / 已完成；主线程整合验证遮挡、线索、制作和存储失败反馈 / 模型与思考档位继承原分派，恢复时无法核实更细配置 / 续接0次。
- 分派记录：T03工坊浏览器 / camp_browser / `tests/camp-workshop.browser.mjs` / 已完成；主线程全新存档真实输入闭环通过，errors=[] / 模型与思考档位继承原分派，恢复时无法核实更细配置 / 续接0次。
- 分派记录：T03工坊审查 / camp_review / 写集为空 / 已完成；无阻断项，保留1280×720侧栏滚动可达性待整营地验证 / 模型与思考档位继承原分派，恢复时无法核实更细配置 / 续接0次。
- 分派记录：T03修习界面 / talent_ui / index.html、styles.css、src/main.js / 已完成营地学习、免费洗点、状态反馈和出征锁定接线；主线程完成正式浏览器验收 / 续接0次。
- 分派记录：T03天赋规则 / talent_rules / src/domain/talent-effects.js、tests/talent-effects.test.mjs / 已完成六项首版效果与动作边界；锋隙包含空中基础轻击 / 续接0次。
- 分派记录：T03天赋接线审查 / talent_wiring_audit、talent_review、talent_runtime_review / 写集为空 / 已完成只读审查；主线程按招架、闪避去重、资源快照和复起边界整合 / 续接0次。
- 分派记录：T03天赋浏览器验收 / talent_browser_acceptance / tests/camp-workshop.browser.mjs及固定证据 / 已完成新鲜存档学习、锁定、洗点、弓命中与截图报告 / 续接0次。
- 分派记录：T03/F17地图UI / f17_map_ui / index.html、styles.css、src/main.js、server.mjs / 已完成；营地卡与出征共用准入状态 / 模型与思考等级继承主代理配置，当前工具未回报可核实信息 / 续接0次。
- 分派记录：T03/F17浏览器验收 / f17_browser_acceptance / tests/map-access.browser.mjs及专属证据 / 脚本与主线程正式浏览器复验均通过 / 模型与思考等级继承主代理配置，当前工具未回报可核实信息 / 续接0次。
- 分派记录：T03/F17只读复核 / f17_review / 写集为空 / 未发现阻断问题，注明夹具只验证保存状态读取、未来地区仍未覆盖 / 模型与思考等级继承主代理配置，当前工具未回报可核实信息 / 续接0次。
- 分派记录：T03/F04范围审查 / f04_scope_audit / 写集为空 / 确认固定切片先实现浪客2被动＋3主动并指出首版参数缺口 / 已完成 / 续接0次。
- 分派记录：T03/F04领域技能规则 / f04_domain / src/domain/character-skills.js、tests/character-skills.test.mjs / 已完成，定向测试9/9 / 模型与思考等级继承主代理配置、当前工具未回报可核实信息 / 续接0次。
- 分派记录：T03/F04营地与HUD标记 / f04_ui_markup / index.html、styles.css / 已完成标记；主线程负责行为接线及视觉验收 / 模型与思考等级继承主代理配置、当前工具未回报可核实信息 / 续接0次。
- 分派记录：T03/F04默认与旧档校验 / f04_save / src/domain/progression.js、src/domain/save-store.js、tests/progression.test.mjs、tests/save-store.test.mjs / 已完成，定向测试51/51 / 模型与思考等级继承主代理配置、当前工具未回报可核实信息 / 续接0次。
- 分派记录：T03/F04战斗场景技能 / f04_scene / 仅src/scenes/expedition-scene.js / 已完成并由主线程整合验收 / 模型与思考等级继承主代理配置、当前工具未回报可核实信息 / 续接0次。
- 分派记录：T03/F04真实输入验收 / f04_browser / 仅tests/character-skills.browser.mjs及其专属固定证据 / 已完成；主线程完成Chrome专项与完整正式回归 / 模型与思考等级继承主代理配置、当前工具未回报可核实信息 / 续接0次。
- 分派记录：T03/F04最终审查 / f04_final_audit / 写集为空 / 未收到可用文字回报，主线程已中断并自行核实边界；不计为完成审查 / 续接0次。
- 分派记录：T03/F18范围审查 / f18_map_archive_audit / 写集为空 / 已完成；建议复用outer-edge-survey成功结算事实接入地图桌／档案，主线程已核实 / 续接0次。
- F18最终只读复核：f18_map_archive_audit已唯一续接完成，无阻断问题；实际30/30与死亡结算4/4。初始空消息不作为完成依据，后续有效报告已归档。主线程单写本包源码／测试，统一运行浏览器、视觉检查和集成门禁。

### F04 C08 三房连续技能路线 · t08（2026-12-12，进行中）

- 目标：从新档营地真实选择凝神／风浪，逐房招架赚取费用并施放，验证费用持久化、冷却跨房、R1奖励刷新、R3真实倒下与R复起回滚、拾取和撤离；默认疾风步路线一起回归。
- 步骤与验证：核对现有diff及接管门禁→完善路线并运行`node tests/room-flow.browser.mjs --route-only`→完整项目门禁、截图复核、条款追溯和选择性本地提交。
- 约束：仅本仓库正式测试、相关设计／验收／STATUS与`t08-skill-route/`证据；仅复现产品缺陷时最小修正源码。使用已有Node／Chrome，本机串行浏览器／服务器；不安装、不推送、不改冻结demo、不整体暂存／清理，不处理既存用户材料。
- 本轮接管：正式规则169/169、Demo132/132、冻结77项；证据`evidence/dev-loop-20261212/t08-skill-route/takeover/`。三路线复跑疾风步／凝神通过，风浪失败为脚本把不可反射弩箭当近战招架且推开后攻击迟于真实箭击；改为对中央近战施放再追击，尚待验证。运行态注入保持0。

### F04 C08 三房连续技能路线 · t07（2026-12-12，已本地提交f9d70b8）

- 目标：扩展`tests/room-flow.browser.mjs::verifyPlayableRoute`；从新档营地以真实键鼠完成R1–R3，每房以招架赚取的专注施放默认疾风步，验证专注／非零剩余冷却跨房、奖励阶段刷新和R3真实倒下后按R复起的入口资源回滚。
- 依赖与步骤：核实当前全套基线→扩展真实输入路线及SAVE_KEY持久化断言→专属`--route-only`与完整正式浏览器验收→更新条款追溯及本地提交。角色与敌人运行态修改为0；不调用领域函数合成房间进度。
- 写集与约束：主线程只写该浏览器脚本、技能设计／ACCEPTANCE／STATUS与`evidence/dev-loop-20261212/t07-skill-route/`；仅当复现真实产品缺陷时最小修正相关源码。已有Node／Chrome／Phaser，本机服务器；不安装依赖、不推送、不动冻结Demo或用户材料、不整体暂存或清理。
- 只读审查：next_scope_audit已完成路线与可用接口审查，当前无待执行写集。C08默认技能自动化子集不等于其他角色、留怪治疗、所有主动路线、手柄或真人平衡完成。
- 复现与修复：原路线连续两次在疾风步贴身后重击漏判；玩家距敌21px却被前置22px的判定起点排除。先补场景回归得到1 pass／2 fail，再从Body中心判断前后／角度，保持原刀尖距离上限；场景3/3与真实路线通过。源码只改普通敌人近战判断，Boss查询不变；问题与取舍见DEVELOPMENT_DECISIONS对应章节。
- 验证（10:51–10:59 +08:00）：正式规则169/169、Demo132/132、77项SHA256、探针模拟2/2与Chrome、完整formal-app串行浏览器通过，含F04技能16组、F18故事8组；文档4份50个本地链接有效。最终五张三房／刷新／复起截图已查看；Chrome154／Phaser4.2.1／1280×720，路线errors=[]。
- 证据：`evidence/dev-loop-20261212/t07-skill-route/release-check/`为完整浏览器及探针，`release-rules/`为规则／Demo／冻结哈希与链接检查；`targeted/`和`reproduce/`保留修复前两次失败，`resume/melee-red.txt`与`resume/melee-green.txt`保留回归红绿结果。

| 条款 | 实现位置 | 通过条件／证据 |
|---|---|---|
| C08 实战施放 | `verifyPlayableRoute`真实招架／F键 | 每房两次招架共40后施放扣25，清房专注15／30／45，护势2；实际拾取并撤离9铁屑3林晶；`release-check/t03-room-flow/playable-route.json` |
| P03／C08 跨房资源 | 同一路线实时snapshot与SAVE_KEY | 两次过门保持专注；R2→R3携带非零技能冷却且按新房模拟tick递减；报告rooms／nonZeroCooldownTransitions |
| P03／C08 刷新恢复 | 实际奖励阶段重载 | 阶段、已领材料、资源与存档字节保持，不复活敌人；报告refresh及route-r1-skill-refresh.png |
| P03／C08 复起回滚 | R3真实受击倒下／R键 | 消耗后专注25回滚入口30，护势恢复2、冷却匹配入口，lastCast／临时效果清空，复起剩余1；报告revive及route-r3-skill-revive.png |
| F03／C05 贴身重击 | `resolveMeleeHit`／`melee-hit-scene.test.mjs` | 两次原路线复现；新增3项回归覆盖双向四基础刀招、背后／死亡／非有效帧、角度及原射程边界；修复后原路线通过 |

### F04 浪客补充行为验证 · t06（2026-12-12，已验证并提交）

- 目标：补验证C02真实Shift闪避公共15／游心不加成／退闪蓄势+5；C03三技能在受控30/60/120Hz渲染delta下按相同模拟tick计时及暂停／失焦恢复；C05漂泊与轻身行加算；C06风浪4U欧氏边界。
- 工作包：主线程单写tests/character-skills.browser.mjs及设计／验收／状态文档；独立测试包只写tests/character-skills-scene.test.mjs，测试既有参数边界。源码仅在复现真实缺陷后最小修正；不新增技能参数。
- 分派记录：F04 C05/C06 场景回归 / f04_boundary_rules / 仅tests/character-skills-scene.test.mjs / 写集与本机Chrome、端口和证据隔离 / 完成，场景15/15及关联定向34/34 / 模型与思考等级继承主代理配置、工具回报未含可核实值 / 续接0次。
- 约束沿用本循环：允许正式源码、专属测试／文档／evidence/dev-loop-20261212/t06-skill-behavior；已有Node／Phaser／Playwright与Chrome，本机测试服务器；不安装依赖、不推送、不访问其它仓库、不动冻结Demo及用户材料、不整体暂存或清理。
- 验证：接管复跑npm run test:formal 166/166、npm test 132/132、npm run verify:demo 77项SHA256、npm run test:phaser-probe模拟2/2及Chrome浏览器通过、npm run test:formal-app全套串行浏览器通过（含F04技能16组、F18故事8组）。日志见evidence/dev-loop-20261212/t06-skill-behavior/resume-check/。
- 证据：evidence/dev-loop-20261212/t06-skill-behavior/release-check/t04-character-skills/browser/acceptance.json及目录内28张截图（t06新增10张）；Chrome154／Phaser4.2.1／1280×720，控制台／页面／非图标请求错误0。截图已查看。
- 证据边界：30/60/120Hz为控制渲染delta且另重复60Hz的真实Phaser Game.step实验，并非物理显示器刷新测量；失焦用合成window blur/focus覆盖事件集成，并非操作系统切换或隐藏标签页测试。C05/C06为真实场景初始化／tick适配器规则测试，不替代连续三房真人平衡。
- 本地提交：eee88bd（`test: verify rogue skill behavior boundaries`，未推送）。

### F04 浪客真实技能 · 设计与接管基线（2026-12-12）

- 依据：`ACCEPTANCE.md` F04、`docs/design/CHARACTER_SKILLS.md` P03–P05／C01–C03／C05–C06／C08；本轮已先在技能专题与`docs/DEVELOPMENT_DECISIONS.md`确定首版参数，再实现。
- 首版决定：新档默认游心＋疾风步；v1旧档缺配置时兼容默认、不自动写回；专注基础为有效招架／闪避各15，游心仅让招架+5；漂泊与轻身行按基础移速加算；凝神0.4倍敌方时间60tick；疾风步常规移速5倍至多5U；风浪4U内推2U／12tick、Boss移速70%／180tick；F键且角色动作空闲时施放；费用和冷却原子保存，冷却跨房／首领，复起回滚入口资源并清除临时效果。真人平衡仍待试玩。
- 接管基线（06:39–06:42 +08:00）：`npm run test:formal` 131/131；`npm test` 132/132；`npm run verify:demo` 77 SHA256；`npm run test:phaser-probe` 模拟2/2与Chrome真实浏览器通过；`npm run test:formal-app` 全套正式入口、R1–R3、三房、首领、工坊／修习及F17地图通过；`npm run test:map-access` 通过；`git diff --check`与cached检查通过。Chrome路径用`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=C:/Program Files/Google/Chrome/Application/chrome.exe`。正式浏览器记录在`evidence/dev-loop-20261212/t04-character-skills/baseline/formal-app.txt`，专项记录在`baseline/map-access.txt`；初始未指定Chrome的Playwright Chromium尝试因本机未安装其默认headless shell而失败，改用已安装Chrome后所有浏览器验证通过。
- 既有工作区截图、日志、`.t0`和美术解包材料未整理／暂存；F04证据固定目录为`evidence/dev-loop-20261212/t04-character-skills/`。
- 已完成：纯领域规则与旧档兼容、营地选择与出征锁定、三项主动／专注收益、复起／跨房／首领转场、专项浏览器和完整回归；18张专项截图已查看。
- 本地提交：d332db2（未推送）；t06已补齐C02真实闪避、C03受控刷新delta／暂停恢复、C05叠加移速和C06精确范围的自动化子集并提交eee88bd。当前目标C08三房真实技能连续路线；真人平衡、物理屏幕刷新与系统焦点、其他角色／武器技能仍待验。

### F17 当前开放路线准入追溯（当前路线子项已验收；F17整体未完成）

| 条款 | 实现位置 | 验证证据与边界 |
|---|---|---|
| P07：普通／高难最低与推荐等级分别显示 | `src/main.js`、`index.html`、`styles.css` | `checkDungeonAccess`结果驱动等级与提醒；普通Lv.1／推荐Lv.1，高难Lv.1／推荐Lv.2；`npm run test:formal`与`test:map-access` |
| P07：高难普通通关前置、推荐等级不作硬门槛 | `src/domain/progression.js`、`src/domain/expedition.js` | 规则与浏览器覆盖未通普通时锁定、保存普通通关后Lv.1仍可出征；夹具只用于隔离准入UI，不伪装成战斗结算 |
| P07：保存的主线结算状态独立显示，不冒充副本前置 | `src/main.js`、`src/domain/progression.js` | 浏览器报告验证已保存`outer-edge-survey`只改显示；主线标记单独存在时仍未解锁高难；失败不写胜利事实由结算规则覆盖 |
| P07：地图卡和实际出征共用准入判定 | `src/main.js`、`startExpedition` | `npm run test:map-access`与`npm run test:formal-app`通过普通／高难实启及存档难度核对 |
| P07：未来地区门槛和扩区后的等级可达性 | 后续地图配置 | 尚无第二个开放地区；保持待办，F17整体未完成 |

### 当前工坊与修习条款追溯（本包已验证，完整F18/F19未完成）

| 条款 | 实现位置／写集 | 验证与当前边界 |
|---|---|---|
| F05：回营制作后再次出征 | `main.js`、工坊HTML；既有`craftStartingBow`／`startExpedition` | 新档真实三房带回9／3、制作后1／1，再选普通Lv.1弓通过；工坊acceptance.json |
| F08：制作事务及重复确认 | `GameSession.commit`、`craftStartingBow`、`camp-workshop.browser.mjs` | 写入失败不采用、恢复后制作仅扣8／2、重复点击与刷新保持解锁通过 |
| F18：工坊服务子集 | `index.html`、`styles.css`、`main.js` | 布洛工坊UI与动作通过；四类服务、实体NPC与连续动线仍未完成 |
| F19／P10：未知遮挡与线索独立 | 工坊UI、`recordSourceClue`、可选`profile.knownClues` | 线索规则与旧v1缺字段原字节兼容；UI询问与刷新后仍遮挡通过 |
| F19／P11：可选线索、发现／配方／材料门槛 | `progression.js`及工坊动作 | 默认已知普通起步弓配方；实际发现仍必要，其它远征配方须成功带出 |
| F19／P12：线索对应真实来源与预算 | `DROP_SLOTS`、工坊来源展示、既有房间阵容 | 来源逐项匹配掉落槽，三房实际拾取并带回9／3，清房不双发通过 |
| F16/P06：修习配置与首轮天赋效果 | index.html、src/main.js、src/domain/talent-effects.js、src/domain/expedition.js、src/scenes/expedition-scene.js | 新鲜存档真实路线：结算获330 XP、达到Lv.2并获得1点；备战护势学习后远征配置锁定且护势3/3；免费洗点后锋隙弓基础命中1.05；截图与 acceptance.json 在 evidence/dev-loop-20261212/t03-talents/ |
| F18：修习服务子集 | index.html、styles.css、src/main.js、server.mjs | 营地学习／洗点、刷新持久化、出征锁定和回营再出征通过；地图桌、档案、实体NPC和完整四服务仍未完成 |

本轮最终验证（04:40–04:56 +08:00）：正式规则131/131、冻结Demo132/132、77项冻结SHA256、Phaser探针模拟2/2与真实浏览器、正式入口到工坊／修习串行浏览器全套通过；Chrome154／Phaser4.2.1／1280×720，新鲜存档真实输入、零角色／敌人运行态修改且errors=[]。日志为 evidence/dev-loop-20261212/t03-talents/ 下的 formal-tests.txt、demo-tests.txt、phaser-probe.txt 与 formal-app-final4.txt，最终报告及截图在 final-formal-app/。

### F04 浪客首版条款追溯（完整F04仍未完成）

| 条款 | 实现位置 | 验证证据与剩余边界 |
|---|---|---|
| C01 配置与旧档 | src/domain/character-skills.js、src/domain/save-store.js、src/main.js | 默认／旧档互斥选择、刷新及出征锁定通过；技能专项报告 |
| C02 专注事件 | src/scenes/expedition-scene.js | 规则覆盖招架／闪避15、游心招架20、去重、叠加与封顶；真实A/D/Shift闪避命中攻击得15，漂泊不加成、退闪蓄势得20、95封顶100；空闪与重复奖励均为0。浏览器报告t06 realDodgeFocus |
| C03 费用与时间 | src/domain/character-skills.js、src/main.js、src/scenes/expedition-scene.js | 费用／冷却、资源不足、存档失败、暂停冻结、凝神敌方与友方时间通过；凝神／疾风步／风浪在30/60/120/重复60Hz受控delta下14个tick采样完全一致、掉tick为0；手动暂停与合成失焦冻结并恢复。物理屏幕刷新、系统切换和隐藏标签页未测；报告t06 renderRateTiming／skillPauseAndFocus |
| C04 其他角色护势与房间次数 | 本包无新增实现 | 林卫／荒猎者尚未接入，保持待验；不以浪客测试替代 |
| C05 疾风步 | src/scenes/expedition-scene.js、tests/character-skills-scene.test.mjs | 规则覆盖5U截断、碰撞及受击中止，浏览器世界边界与存活敌人挡停通过；真实场景初始化接线及双向tick测试确认漂泊×轻身行=1.15，疾风步速度为该移速×5并将末tick截至5U，普通闪避速度不变。证据：t06定向34/34；更多实战路线仍待补 |
| C06 控制 | src/scenes/expedition-scene.js、tests/character-skills-scene.test.mjs | 风浪无伤推开、Boss减速不位移，凝神AI／物理及反射通过；场景规则对普通敌人与Boss按玩家Body中心验证4U欧氏边界含边界、轴向／对角线内外及方角外侧；无伤害、普通敌人受推、Boss不位移。证据：t06定向34/34；其他角色技能仍待补 |
| C07 星芒与候选风刃 | 本包无新增实现 | 星术师／候选尚未接入，保持待验 |
| C08 生命周期 | src/domain/expedition.js、src/main.js、src/scenes/expedition-scene.js、tests/room-flow.browser.mjs | 首领继承及复起／刷新回滚通过；t07默认游心＋疾风步真实三房路线、奖励刷新、非零冷却跨房、真实倒下复起及撤离通过。凝神／风浪完整路线、其他角色及真人平衡仍待补 |

证据根目录：evidence/dev-loop-20261212/t06-skill-behavior/release-check/（本轮补充）与evidence/dev-loop-20261212/t04-character-skills/continuation/（首版及既有验证）。t06浏览器报告为t04-character-skills/browser/acceptance.json；新增10张截图，报告目录共28张且已查看。C04／C07为其他角色／候选范围，本包未验收。

### F18 地图桌／档案首段（已验证并本地提交c05a6af）

- 需求：F18、CAMP_DESIGN地图桌／书屋、WORLD_AND_STORY_V1 S01／S09–S12；以outer-edge-survey成功结算为唯一主线事实。
- 工作包与依赖：先补只读状态／明确已读确认的规则和旧档兼容测试→接地图桌／档案及临时结算回应→定向与完整浏览器／回归→文档与本地提交。当前共享入口、场景与浏览器由主线程单写；范围审查代理已完成。
- 允许写集：src/domain/camp-story.js、存档校验、src/main.js、远征回营接线、HTML／CSS、server／package脚本、专属测试、现行设计／验收／状态和evidence/dev-loop-20261212/t05-camp-story/。沿用原约束，不安装依赖、不推送、不动冻结Demo与用户材料。
- 新字段仅用于S01／S11明确确认后不再自动提示；v1缺字段原字节兼容读取；查阅档案本身不写存档，不收费或发奖。

### F18 地图桌／档案首段条款追溯

| 条款 | 实现位置 | 当前证据 |
|---|---|---|
| S01首次委托／跳过不阻断 | camp-story.js、main.js、地图桌 | 七项规则测试；八组浏览器场景中的旧档／明确确认／跳过出征 |
| S09未完成调查撤离 | commitCampSettlement、chooseCheckpoint | 合法整备夹具UI撤离，9铁屑3林晶，损失无；不是三房输入证据 |
| S10最终失败且保留实际经验 | commitCampSettlement、expedition-scene.js | 专项失败损失；正式入口真实战斗复起耗尽→S10，formal-app.txt |
| S11成功结算事实与免费档案 | getCampStoryState、树根书屋 | 合法boss-loot夹具从真实出口胜利结算，重复查看／刷新不改资源 |
| S12完成后再次出征 | 地图桌重看嘱托 | 专项完成→记下→刷新→重看→再次失败，完成事实保留 |
| 可选v1回执／原子失败 | save-store.js、GameSession | 缺字段不写、畸形拒绝、提前拒绝、写入失败旧字节不变、重新读取恢复 |
| 1280×720键鼠可达 | 原生details／summary、SUMMARY快捷键保护 | 九张截图已查看，鼠标与Enter查阅不误出征；侧栏需滚动 |
| 结算真实数量与上限 | creditedExperience、lost | 满级撤离经验+0并显示获得量／上限；结算失败不生成回应，刷新清除临时结果 |

永久档案仅读取outer-edge-survey；本包不新增经验、材料、收费或准入。实体NPC、连续主路、训练／饰物、其余叙事和真人体验仍未完成，F18整体未完成。

## 最近验证命令（2026-12-12）

- t07最终门禁（10:51–10:59 +08:00）：`npm run test:formal` 169/169；`npm test` 132/132；`npm run verify:demo` 77项；`npm run test:phaser-probe` 模拟2/2及Chrome；`npm run test:formal-app`全套串行通过。浏览器前设置`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=C:/Program Files/Google/Chrome/Application/chrome.exe`、`NEKA_EVIDENCE_ROOT=evidence/dev-loop-20261212/t07-skill-route/release-check`；规则／Demo／哈希日志在同包`release-rules/`，完整浏览器和探针日志在`release-check/`。
- t07定向：`node --test tests/melee-hit-scene.test.mjs`修复前1/3、修复后3/3；`node tests/room-flow.browser.mjs --route-only`修复前连续两次失败、修复后通过。语法与diff检查通过；四份文档50个本地链接有效。最终五张路线截图已查看。

- F18交付门禁（08:58–09:04 +08:00）：定向30/30、正式规则161/161、Demo132/132、77份冻结SHA256、探针模拟2/2与真实浏览器、完整正式浏览器套件通过（含真实最终死亡→S10和F18八组场景）。Chrome154／Phaser4.2.1／1280×720，F18错误0；九张专项截图及联系表已查看。命令：node --test tests/camp-story.test.mjs tests/save-store.test.mjs tests/game-session.test.mjs；npm run test:formal；npm test；npm run verify:demo；npm run test:phaser-probe；npm run test:formal-app。日志与报告：evidence/dev-loop-20261212/t05-camp-story/release-check/。单独运行：npm run test:camp-story。
- 文档5份58个本地链接有效；git diff --check通过。F18独立只读复核无阻断问题，另跑定向30/30和死亡结算4/4；报告在同目录independent-review.md。

- F04最终源码验证（08:09–08:17 +08:00）：正式规则154/154、Demo132/132、77项冻结SHA256、探针模拟2/2与真实浏览器、完整正式浏览器全套通过；日志为上述continuation目录的release-check/下formal.txt、demo.txt、freeze.txt、probe.txt和formal-app.txt；最终续接复验为08:35–08:40，定向70/70、正式154/154、Demo132/132、77哈希、探针与完整浏览器均通过。
- `npm run test:character-skills` — 专项Chrome154／Phaser4.2.1／1280×720通过，18张截图已查看；报告与截图位于continuation/release-check/t04-character-skills/browser/。隔离技能费用的路线使用合法focus=100存档夹具，另有零专注真实招架→施放→复起／刷新路线；未修改战斗演员运行态。

- `npm run test:formal` — 06:10 (+08:00)：pass，131/131；`evidence/dev-loop-20261212/t04-map-access/formal-tests-current.txt`。
- `npm run test:map-access` — 06:10 (+08:00)：pass；Chrome154／Phaser4.2.1／1280×720，console/page/non-favicon request errors 0；`evidence/dev-loop-20261212/t04-map-access/acceptance.json`及已查看7张截图。
- `npm run test:formal-app` — 06:10–06:11 (+08:00)：pass，正式入口、R1–R3、三房、守卫、工坊／天赋及F17地图套件；`evidence/dev-loop-20261212/t04-map-access/formal-app-final.txt`。
- `npm test` — 06:10 (+08:00)：pass，132/132；`evidence/dev-loop-20261212/t04-map-access/demo-tests-current.txt`。
- `npm run verify:demo` — 06:10 (+08:00)：pass，77个冻结SHA256；`evidence/dev-loop-20261212/t04-map-access/demo-freeze-current.txt`。
- `npm run test:phaser-probe` — 06:10 (+08:00)：pass，模拟2/2及真实浏览器；`evidence/dev-loop-20261212/t04-map-access/phaser-probe-final.txt`。
- `git diff --check`与`git diff --cached --check` — F17提交前通过；仅有既有LF/CRLF检出转换提示。
- `npm run test:formal` — 2026-12-12 04:40 (+08:00)：pass，131/131；evidence/dev-loop-20261212/t03-talents/formal-tests.txt。
- `npm test` — 2026-12-12 04:40 (+08:00)：pass，132/132；evidence/dev-loop-20261212/t03-talents/demo-tests.txt；冻结 Demo 仅作回归。
- `npm run verify:demo` — 2026-12-12 04:40 (+08:00)：pass，77个冻结文件SHA256一致；evidence/dev-loop-20261212/t03-talents/demo-freeze.txt。
- `npm run test:phaser-probe` — 2026-12-12 04:41 (+08:00)：pass，模拟2/2及真实Phaser4.2.1浏览器通过；evidence/dev-loop-20261212/t03-talents/phaser-probe.txt。
- `npm run test:formal-app` — 2026-12-12 04:41–04:49 (+08:00)：pass，正式入口、R1–R3、三房、守卫与工坊／修习串行浏览器路线；Chrome154／Phaser4.2.1／1280×720。工坊9铁屑／3林晶带回、制作后1／1、写入失败恢复、刷新、备战护势3/3锁定、免费洗点与锋隙弓命中1.05通过；evidence/dev-loop-20261212/t03-talents/formal-app-final*.txt及final-formal-app/。
- `node --check src/main.js`、`node --check src/domain/talent-effects.js`、`node --check src/scenes/expedition-scene.js`、`node --check tests/camp-workshop.browser.mjs`与`git diff --check` — 2026-12-12 04:56 (+08:00)：全部通过（仅 Git 换行提示，无 diff 错误）。
- 浏览器命令前设 `$env:PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe'`、`$env:NEKA_EVIDENCE_ROOT = 'evidence/dev-loop-20261212/t03-camp-workshop/final-formal-app'`。

## 本轮进度与证据

- T00 基线保存：本地提交 `bfc6ab2264567aced6f002b906e8c2661b209287`，未推送；包含已有设计、美术交付、Demo 文档归档、正式武器定义与未验收探针；不宣称已有完整 Phaser 游戏。临时 `.t0`、根 shots、地图冗余解压副本保留在磁盘且不提交。
- T01 已完成：Phaser 4.2.1 技术探针对应 F01/F02 边界验收通过；本地提交 `d778246f06029f5a2325febdc6cef397c14187b5`；报告 evidence/dev-loop-20261211/t01-phaser-probe.json，截图 evidence/dev-loop-20261211/t01-phaser-probe-hitboxes.png。
- T02 已完成：成长／准入、远征奖励与风险账本、独立版本存档；本地提交 `dd6a680f3fc63cc382995d0fdcf9795db7545cbe`。独立审查的两个P2已修复，48项正式、132项冻结Demo、77项快照和Phaser探针回归通过。纯规则覆盖不代表正式玩法验收。
- T03 正式入口／场景生命周期子项已本地提交 2d432c1，未推送；正式Phaser应用、4场景、素材重试、GameSession与刷新恢复已验证。
- T03 刀／弓动作与横版移动基础子项已由 `af8c98b` 本地提交。
- T03 R1多敌协同已通过规则和正式浏览器验收并本地提交 `852e899`；在追击者×2＋弩手×1中验证近战／远程各一个并行名额、实际弹体命中、同tick最多扣一点护势、第二追击者按enemyId招架，以及刀／弓分别击中弩手。
- T03 R2盾卫反制：已本地提交 `c611f23`，刀／弓正面格挡与重击破盾、反击窗口和到期恢复、背击、招架盾卫、破盾释放melee名额及箭矢飞行来向均通过规则与正式浏览器验收。F03仍为部分覆盖。
- T03 R3棘枪前庭：本地提交 `cb25647`，实现与正式浏览器验收已通过，F03保持部分覆盖；详细变更记录和追溯矩阵见下方。
- T03三房流程已完成并本地提交 `c27a3c4518606b22f993cb2425fbe8e4ab32cb72`：实际击杀／唯一掉落／拾取、每房一次抽升、reward／exit／checkpoint刷新、右侧距离门禁、护势继承与第三房撤离；组件存储失败验收及无运行态修改的纯键盘刀路线均通过，证据见下方记录。
- T03断碑守卫与安全胜利结算已完成并本地提交 `57a4be5`：刀／弓全输入路线、落雷护势容错、核心实际拾取及原子胜利结算通过；守卫实施决定与问题方案记录见下方变更记录及 `docs/DEVELOPMENT_DECISIONS.md`。
- F18工坊子集与F19/P10–P12发现—制作—再出征闭环：已完成本轮全套验收并已提交 64aa0bb；完整四类营地、NPC档案和视觉动线仍按条款分步验收。
- F18修习服务与F16/P06天赋配置／效果：已完成本轮实现、真实浏览器验收并提交 574c351；角色／武器真实技能、史诗技能、完整天赋组合和真人平衡仍未完成。
- F17当前开放路线准入子项：已提交`8a38a88`；地图卡与实际出征共用准入判定。F17未来地区主线门槛、角色选择UI及扩区可达性仍未完成。
- T04 待办：固定切片通过后扩展最低内容与地图生成，按原迁移顺序执行。
- F04浪客技能首版子集：已实现并通过专项与完整回归，本地提交d332db2；完整F04边界见本轮变更记录与技能专题。
- F04 t06补充行为已本地提交eee88bd；t07默认疾风步三房真实输入路线与贴身近战修复已全门禁通过并本地提交f9d70b8，状态记录e8d4758，未推送。
- 当前 blocker：无。当前目标为C08 t08凝神／风浪完整三房路线；其他角色、留怪治疗和真人平衡未完成。
- 当前风险／边界：1280×720营地侧栏需要滚动；F17未来地区门槛、F18实体NPC与完整动线、F04其他角色／武器技能、真人手感和手柄仍未完成；天赋与技能数值均需真人平衡验证。旧归集文件夹仍由用户自行处理。

## 本轮变更记录

### 2026-12-12 T03 F04 C08 默认疾风步三房实战路线 · t07

- Commit：`f9d70b8`（本地，未推送）；主线程单写。
- Files：`tests/room-flow.browser.mjs`、`tests/melee-hit-scene.test.mjs`、`src/scenes/expedition-scene.js`、`docs/DEVELOPMENT_DECISIONS.md`、`docs/design/CHARACTER_SKILLS.md`、`ACCEPTANCE.md`、本状态与t07固定证据。源码仅普通敌人近战前后／角度三行逻辑，不动武器参数或Boss规则。
- 行为：实际招架赚取专注、每房F施放、重击清敌、材料拾取、升级与E过门；R1实际刷新、R3真实倒下按R复起后再通关撤离。角色／敌人运行态和出征后资源／进度注入均为0。
- 缺陷与验证：贴身后重击漏判先连续两次复现，再以场景测试红绿验证；最终规则169/169、Demo132/132、77哈希、探针2/2及Chrome、完整正式浏览器通过，技能16组／故事8组，四份文档50链接有效。
- Evidence：`evidence/dev-loop-20261212/t07-skill-route/release-check/t03-room-flow/playable-route.json`、同目录五张已查看路线截图；完整门禁日志位于该包`release-check/`与`release-rules/`；修复前失败与场景红绿日志保留。
- 范围：只完成默认疾风步的C08自动化子集，凝神／风浪完整路线、其他角色、留怪治疗、真人平衡与手柄仍未完成，不标记F04整体完成。旧工作区材料与历史证据脏改动均保留、排除提交。
- 下一步：选择性提交本包后，按STATUS恢复C08其他主动技能三房路线。

### 2026-12-12 T03 F18 地图桌／档案首段

- Commit：c05a6af1d4a8a652450bd8cabf3459f4b4178819（本地，未推送）；150 files changed, 2926 insertions(+), 20 deletions(-)。
- Files：camp-story规则与七项测试、可选v1回执校验、地图桌／书屋／本次回营UI、main与最终死亡接线、服务路由、专属浏览器脚本及正式入口S10断言、package、设计／验收／迁移／README／状态与固定release-check证据。
- 决定：S01／S11明确记下才保存；S09／S10绑定已成功保存的真实终局结算，复起不产生回应；S12与档案可免费复看。临时回应刷新清空，经验显示实际入账及封顶说明，材料独立列出带回与损失。
- 验证：定向30/30、正式161/161、Demo132/132、77哈希、探针2/2与浏览器、全套formal-app和F18八组浏览器通过；F18九图已查看，错误0；文档58链接有效。独立只读复核无阻断，额外死亡结算4/4。
- Evidence：evidence/dev-loop-20261212/t05-camp-story/release-check/；主报告为t05-camp-story/browser/acceptance.json，联系表contact-sheet.jpg。
- 边界：夹具隔离结算UI，不冒充完整战斗输入；正式入口路线另验实际最终死亡。完整F18、真人叙事、手柄及完整动线未完成。
- 下一步：补F04剩余真实闪避、不同渲染频率／失焦、范围与三房技能路径；不在参数缺失时臆造新技能。


### 2026-12-12 T03 F04 浪客角色技能首版子集

- Commit：d332db2fb35f0cc492547eac4df5cbbee02cde09（本地，未推送）。Diff stat：142 files changed, 4171 insertions(+), 55 deletions(-)。
- Files：角色技能领域模块与场景／入口、存档／成长／远征规则、HTML／CSS、服务器白名单、package脚本、3个技能测试、成长与存档回归、验收／技能设计／开发决策／README及本状态；固定证据仅纳入continuation目录。
- 决定：新档游心＋疾风步、旧档缺字段时兼容默认；1被动＋1主动出征锁定；三主动费用／冷却原子保存，复起回滚入口资源并清空本尝试专注去重；整备实时冷却保存进首领入口。详细参数见技能专题和开发决策。
- 验证：领域／场景技能19/19；含成长／存档定向70/70；正式规则154/154、Demo132/132、77项冻结SHA256、探针模拟2/2与Chrome真实浏览器、完整正式浏览器通过；18张专项截图已查看，错误列表为空。
- Evidence：evidence/dev-loop-20261212/t04-character-skills/continuation/；主报告为t04-character-skills/browser/acceptance.json，完整套件证据在release-check/。
- 边界：完整F04仍未完成；真实闪避、多频率／失焦、精确范围、完整三房技能路线、其他角色／武器技能、手柄和真人平衡独立待验。
- 下一步：提交首版子集，转入F18地图桌／档案主线首段，复用outer-edge-survey成功结算事实。

### 2026-12-12 T03 F17 当前开放路线地图准入子项

- Commit：`8a38a88`（本地，未推送）；28 files changed, 1316 insertions(+), 17 deletions(-)。
- Files：`.gitignore`、`ACCEPTANCE.md`、`README.md`、`docs/DEVELOPMENT_DECISIONS.md`、`docs/PHASER_MIGRATION.md`、成长／世界设计、`index.html`、`styles.css`、`src/main.js`、`server.mjs`、`package.json`、成长规则测试、地图浏览器验收脚本及`evidence/dev-loop-20261212/t04-map-access/`。
- 决定：普通最低／推荐Lv.1；高难最低Lv.1／推荐Lv.2，只有保存的普通通关为硬门槛；当前主线事实只展示、不阻挡该副本。地区门槛不在未开放地图上臆造。
- 验证：formal 131/131、Demo 132/132、77项冻结SHA256、地图浏览器验收、正式浏览器总套件、Phaser探针模拟2/2与真实浏览器、diff检查均通过。
- Evidence：`evidence/dev-loop-20261212/t04-map-access/acceptance.json`和7张已查看截图；Chrome154／Phaser4.2.1／1280×720，应用错误0。
- 追溯：F17/P07当前开放路线 → `checkDungeonAccess`＋地图卡＋`startExpedition` → 规则、地图验收及正式浏览器报告。未来地区准入与扩区可达性仍待配置，F17整体未完成。
- 下一步：F04浪客技能：先将参数缺口和生命周期决定写入设计，再分写集实现、集成与真实输入验收。工作区其它历史截图、日志、`.t0`与美术解包材料保留，未纳入提交。

### 2026-12-12 T03 F18修习服务与F16/P06天赋配置／效果

- Commit：574c351（本地，未推送）。
- Files：src/domain/talent-effects.js、src/domain/expedition.js、src/domain/player-movement.js、src/scenes/expedition-scene.js、src/main.js、server.mjs、index.html、styles.css、tests/talent-effects.test.mjs、tests/player-movement.test.mjs、tests/progression.test.mjs、tests/camp-workshop.browser.mjs、docs/DEVELOPMENT_DECISIONS.md、ACCEPTANCE.md、docs/PHASER_MIGRATION.md、本状态文件；固定证据位于 evidence/dev-loop-20261212/t03-talents/。
- Diff stat：27 files changed, 811 insertions(+), 44 deletions(-)。
- 决定：修习仅在营地可用，出征保存角色配置快照；备战护势只在新远征入口增加一次并同步房间入口；锋隙覆盖基础轻击（含空中轻击），重势覆盖基础重击；招架成功开启90 tick破势窗口，下一次基础攻击起手即消费；退闪蓄势按房间号＋敌方攻击ID去重并封顶100；复起回滚入口资源、清除临时招架窗口但保留闪避去重记录。
- 验证：正式规则、冻结Demo、冻结哈希、Phaser探针和正式浏览器全套在本轮最终编辑后重跑；关键浏览器路线为新鲜存档结算330 XP到Lv.2、学习备战护势后3/3锁定、洗点学习锋隙后普通弓基础命中1.05，错误列表为空。
- Evidence：evidence/dev-loop-20261212/t03-talents/acceptance.json、camp-guarded-start.png、expedition-guarded-start.png、camp-talent-reset.png、camp-keen-edge.png、expedition-keen-edge-bow-hit.png，以及正式套件日志目录。
- 追溯：F04天赋子集、F16/P06、F18修习子集 → 营地UI、存档快照、战斗效果与正式资源白名单 → 规则测试和真实浏览器证据；F04真实技能、F17地图、完整F18、真人手感和手柄仍待后续。
- 下一步：提交本包后进入F04真实技能与F17／F18剩余服务的依赖盘点；保持天赋配置与技能槽边界独立追溯。

### 2026-12-12 T03 F18工坊子集与F19/P10–P12发现—制作—再出征闭环

- Commit：`64aa0bb`（本地，未推送）；31 files changed, 1349 insertions(+), 34 deletions(-)。
- Files：`index.html`、`styles.css`、`src/main.js`、`src/domain/progression.js`、`src/domain/save-store.js`、`tests/progression.test.mjs`、`tests/save-store.test.mjs`、`tests/camp-workshop.browser.mjs`、`package.json`、`README.md`、`ACCEPTANCE.md`、`docs/DEVELOPMENT_DECISIONS.md`、`docs/design/CAMP_DESIGN.md`、`docs/design/PROGRESSION_DESIGN.md`、`.gitignore`及本状态；本包固定证据目录。未纳入旧截图变动、历史调试日志、`.t0`、`shots/`或地图解包材料。
- 决定：线索只保存知识，不揭示未知条目或触发发现；旧v1无`knownClues`字段按原字节兼容读取且不自动迁移；工坊制作复用既有领域门槛与原子提交。普通起步弓须实际发现、已知配方、8铁屑／2林晶，制作后永久解锁并以普通Lv.1出征。
- 验证：`npm run test:formal` 123/123；`npm test` 132/132；`npm run verify:demo` 77 SHA256；`npm run test:phaser-probe` 模拟2/2与真实浏览器；`npm run test:formal-app` 正式入口、R1–R3、三房、守卫、工坊全套通过；语法与diff检查通过。
- Evidence：`evidence/dev-loop-20261212/t03-camp-workshop/final-formal-app/t03-workshop/acceptance.json`及对应截图；最终浏览器Chrome154／Phaser4.2.1／1280×720，错误0。
- 追溯：F05/F08/F18工坊子集/F19与P10–P12 → 工坊UI、线索存档兼容、真实新档输入路线 → 正式规则、冻结、探针及浏览器报告。完整F18、F04真实技能、F16天赋实效、F17地图、NPC档案、手柄与真人手感仍待后续工作包。
- 下一步：提交本包后进入F18修习服务与F16/P06天赋配置的依赖盘点和最小实现；F04技能构筑与跨房效果保持独立追溯。

### 2026-12-12 T03 断碑守卫与护势容错

- Commit：`57a4be5`（本地，未推送）；59 files changed, 2266 insertions(+), 76 deletions(-)。
- Files：守卫规则 `src/domain/guardian-encounter.js`；场景与安全结算 `src/scenes/expedition-scene.js`、`src/domain/combat-resolution.js`、`src/domain/expedition.js`、`src/main.js`；规则／浏览器验收及成长账本测试；ACCEPTANCE、GDD、战斗与成长专题、开发决策；新证据目录。未纳入旧截图、临时日志、`.t0`、`shots/`和地图解包材料。
- 决定：落雷不可招架且穿透45tick普通受击保护，但正常扣1点护势；护势2／3时单次命中存活，护势1时归零倒下。翻滚仍可躲避，同一模拟tick的多来源命中仍最多扣一点。守卫死亡先进入可拾取阶段；核心实际领取且接近出口后才进行胜利结算。
- 验证：formal 117/117、Demo 132/132、77项冻结SHA256、Phaser探针模拟2/2与真实浏览器、正式入口＋R1–R3＋三房＋守卫全套浏览器均通过；刀／弓成功路线各结算595经验、12铁屑、3林晶、1核心。
- Evidence：`evidence/dev-loop-20261212/t03-guardian-guard-tolerance/`；护势1倒下、护势3命中后存活、落雷预警／走避、刀／弓守卫路线及胜利截图已查看。
- 追溯：F03 → 守卫规则与正式场景 → `t03-guardian/acceptance.json`及规则117/117；F05 → 首领胜利和结算 → `t03-guardian/playable-routes.json`；F08 → 核心必须实际拾取与事务失败恢复 → `t03-guardian/acceptance.json`；F09 → 刀／弓由菜单开始的真实键盘路线、零运行态修改 → `t03-guardian/playable-routes.json`。F03整体、真人手感及手柄仍未完成。
- 下一步：继续F18/F19的最小工坊闭环，保持起步弓发现、配方、材料、制作和起步选择为独立门槛；实现前核对现有配方语义并记录决策。

### 2026-12-11 T03 三房奖励、拾取与撤离

- Commit：`c27a3c4518606b22f993cb2425fbe8e4ab32cb72`（本地，未推送）；79 files changed, 2501 insertions(+), 60 deletions(-)。旧截图、调试日志、`.t0`、`shots/`及地图解包材料保留未提交。
- Files：`src/domain/expedition.js`、`src/main.js`、`src/scenes/expedition-scene.js`、`index.html`、`styles.css`、`package.json`、`tests/room-flow.test.mjs`、`tests/room-flow.browser.mjs`、三个既有浏览器脚本的证据目录接线、`phaser-probe/tests/browser.mjs`、`ACCEPTANCE.md`、成长与战斗专题、开发决策和本状态文件。
- 范围：真实击杀登记固定槽，靠近拾取，每房唯一抽取／升级；reward／exit／checkpoint刷新保持，未领门禁与2U出口距离，跨房护势／冷却资源，第三房撤离结算与存储失败冻结。
- 验证：formal 105/105、Demo 132/132、77项冻结SHA256、探针模拟2/2及真实浏览器、完整正式浏览器串行套件通过；末敌／拾取／抽取／撤离写入失败均保留旧存档字节。
- Evidence：`evidence/dev-loop-20261211/t03-room-flow-final/`；`t03-room-flow/acceptance.json`记录组件事务，`playable-route.json`记录纯键盘刀路线（零运行态注入、每房护势2／复起2、9铁屑／3林晶全拾取并带回）；奖励、整备、两种写入失败截图已查看。
- 边界：首领入口仍明确禁用；弓全路线、史诗技能／阶段伤害、制作修习、NPC、真人手感与手柄仍待完成，T03及F05保持进行中。复起残留护势提示已清理。
- 下一步：落盘并提交后，按GDD独立实现断碑守卫、整备继续与胜利掉落结算。

| 条款 | 实现位置 | 验证证据与边界 |
|---|---|---|
| F05：三房奖励、过门与第三房撤离 | `expedition.js`、`main.js`、`expedition-scene.js` | `room-flow.browser.mjs`与两个JSON报告；未涵盖首领、回营配置／制作后再出征 |
| F06：唯一掉落、领取与未领门禁 | 固定阵容dropSlotId、拾取与advanceRoom规则 | 六项新增规则测试；组件验证复起不重领、未领不可过门及材料总账 |
| F07：局内阶段结束重置 | `resolveRoomReward`及结算调用 | 三次升级后撤离不新增永久品质／起步解锁；旧收藏原档保留 |
| F08：失败保存原子与恢复 | `GameSession.commit`调用、storageBlocked冻结 | 末敌／拾取／抽取／撤离失败旧字节不变；reward／exit／checkpoint刷新报告；制作面板仍待做 |
| F09：键盘三房可达 | 出口锚点x992/y422、E交互与菜单按钮 | 无运行态改写的`playable-route.json`及三房路线截图；真实手柄／缩放未验 |
| F15：每房唯一抽升及候选锁定 | `prepareRoomReward`／`resolveRoomReward`与奖励面板 | 双候选先存、刷新不重掷、抽取后不可升级，三升到史诗；真技能／阶段伤害仍缺 |
| F16：经验唯一与结算 | 末敌存档事务与撤离结算 | 清房一次、复起不重发、撤离后刷新不再发；正式修习与天赋效果仍缺 |
| F19：拾取才发现且占原预算 | `recordDropSpawn`／`recordDropPickup`、来源平台锚点 | 实际击杀与靠近领取、清房不双发、9铁屑／3林晶带回；图鉴／NPC提示仍缺 |

### 2026-12-11 T03 R3 棘枪前庭

- Commit：`cb25647f4e54c23b0849159c438782b02d23736b`（本地，未推送）；27 files changed, 1200 insertions(+), 37 deletions(-)，完整清单见 `git show --stat cb25647`。
- 范围：R3固定棘枪卫／盾卫／弩手；棘枪卫36/4/42tick锁向刺击、0.35–3.4U枪线与0.45U半高、预警中实际命中打断、招架失衡、教学阶段隔离与扰动唤醒、复起重置；混合遭遇维持melee/ranged各一名上限。
- Files：`src/domain/enemy-encounter.js`、`src/scenes/expedition-scene.js`、`src/main.js`、`tests/enemy-encounter.test.mjs`、`tests/spear-encounter.browser.mjs`、`package.json`、`README.md`、`ACCEPTANCE.md`、`docs/design/SLICE_COMBAT.md`、`docs/DEVELOPMENT_DECISIONS.md`、`STATUS.md`及R3最终证据。
- 验证：formal 99/99、Demo 132/132、冻结文件77项SHA256、Phaser探针模拟2/2及真实浏览器、串行正式浏览器入口＋R1/R2/R3、Node语法和diff检查通过。
- Evidence：`evidence/dev-loop-20261211/t03-spear-encounter/acceptance.json`、`formal-app-final.txt`、`formal-tests-final.txt`、`demo-tests-final.txt`、`demo-freeze-final.txt`、`phaser-probe-final.txt`及10张逐张检查的场景截图。
- 条款追溯矩阵：

| 条款 | 实现位置 | 验证证据与边界 |
|---|---|---|
| F03：棘枪卫锁向、枪线距离与高度边界 | `src/domain/enemy-encounter.js`、`tests/enemy-encounter.test.mjs` | formal99规则断言覆盖朝向、最小／最大距离与高度边界；R3浏览器验收侧移避枪和实际反制，不推断通用高低平台寻路 |
| F03：招架与预警命中打断 | `src/scenes/expedition-scene.js`、`tests/spear-encounter.browser.mjs` | R3报告覆盖Q招架、刀击预警打断、收招命中不额外中断及飞行中的真实弓箭命中；截图见R3证据目录 |
| F03：教学隔离、扰动唤醒与复起 | `src/scenes/expedition-scene.js`、`tests/spear-encounter.browser.mjs` | 报告覆盖首次有效帧、预警中断、招架／击杀开放队友；待命盾卫格挡／破盾唤醒；倒下后教学、敌人、名额及弹体重置 |
| F03：混合队形的出手名额上限 | `src/scenes/expedition-scene.js`、`tests/spear-encounter.browser.mjs` | R3报告观测melee与ranged同时各一个名额、多个敌人轮换占位；同层组件夹具只验证名额协同 |

- 风险／备注：参数与枪线清晰度、敌人协同趣味尚未真人试玩；首领致命招、四敌完整反制、通用垂直寻路和完整三房闭环待后续。复起截图短暂残留倒下前的护势提示，实际护势／敌阵状态正确，列为后续表现清理。
- 下一步：固定三房真实清房／掉落拾取／唯一抽升／过门及第三房撤离。

### 2026-12-11 T03 R2 盾卫反制遭遇

- Commit：`c611f23`（本地，未推送）。
- 范围：第二房使用盾卫×1、追击者×1、弩手×1固定阵容；盾卫按独立定义占用melee名额，30/3/42tick读招／有效／收招，生命2、移动2.8U/s。刀／弓既有轻击和空击正面格挡、重击破盾90tick但不伤本体；中断攻击释放名额，窗口内后续命中正常，过期恢复；近战按身体与盾面方向、弓箭按飞行来向判定正背。
- Files：`src/domain/enemy-encounter.js`、`src/scenes/expedition-scene.js`、`src/main.js`、`tests/enemy-encounter.test.mjs`、`tests/shield-encounter.browser.mjs`、`package.json`、`ACCEPTANCE.md`、`docs/design/SLICE_COMBAT.md`、`docs/DEVELOPMENT_DECISIONS.md`、R2证据目录及R1正式入口重跑产生的对应证据；完整清单见 `git show --stat c611f23`。
- Diff stat：31 files changed, 684 insertions(+), 16 deletions(-)。
- 验证：正式96/96、Demo132/132、冻结清单77项SHA256、Phaser探针模拟2/2与真实浏览器、正式入口串联浏览器（R1＋R2）、`node --check`与`git diff --check`均通过。
- Evidence：`evidence/dev-loop-20261211/t03-shield-encounter/acceptance.json`、`formal-tests.txt`、`formal-app.txt`、`demo-freeze.txt`及刀／弓格挡、破盾、暴露、恢复、背击、招架和飞行来向截图；截图已目视检查。
- 条款追溯：F03 → `enemy-encounter.js`／`expedition-scene.js` → formal 96/96及正式浏览器报告；只覆盖R1/R2局部，R3、四敌完整反制、致命招、首领、通用高低平台寻路与真人体验仍未通过。
- 风险／备注：无通用垂直寻路；盾卫参数属于首轮可调基线。代理浏览器任务两次stream断开无写入，主线程接管完成验收；`.t0`、根目录旧截图、调试日志、`shots/`及地图解压材料保留在工作区且未提交。
- 下一步：进入GDD R3棘枪卫，设计锁向长枪攻击与可复现反制，再验混合编队。

#### 条款追溯矩阵：R2

| 条款 | 实现位置 | 验证证据与边界 |
|---|---|---|
| F03：盾卫读招、正面防御与反制 | `src/domain/enemy-encounter.js`、`src/scenes/expedition-scene.js` | formal盾牌规则与R2正式浏览器报告；刀／弓正面挡、重击破盾不伤本体、窗口内命中、到期恢复和背击；R3／首领等仍缺 |
| F03：名额约束与可招架攻击 | `src/domain/combat-resolution.js`、`src/scenes/expedition-scene.js` | 盾卫真实招架打断；破盾立即释放melee槽位；R1正式入口同命令回归 |
| F02/F03：真实弹道方向与命中 | `src/scenes/expedition-scene.js` | 正式浏览器真实弓箭飞行，射手在箭命中前移到盾后仍按箭矢来向判作盾牌正面；截图与报告在R2证据目录 |

### 2026-12-11 T03 R1 多敌名额协同

- 状态：规则与正式浏览器验收通过，已本地提交 `852e899`；不推送。
- 范围：固定追击者×2＋弩手×1；各敌人独立阶段、生命与身份；按等待时间及稳定ID分配近战／远程各一个出手名额；同tick近战和弹体命中批量结算，普通攻击最多扣一点护势；招架按实际攻击者ID打断。刀／弓伤害对追击者与弩手显式定义。
- 平台边界：追击者出生于x=230/450、y=454并限制在各自平台；弩手出生于x=820、y=422，留在高台。此为固定R1锚点，不实现通用垂直寻路。
- 文件：`src/domain/enemy-encounter.js`、`src/scenes/expedition-scene.js`、`src/main.js`、`tests/enemy-encounter.test.mjs`、`tests/formal-game.browser.mjs`、`ACCEPTANCE.md`、`docs/design/SLICE_COMBAT.md`、`docs/DEVELOPMENT_DECISIONS.md`及R1证据目录。
- 验证：正式94/94、冻结Demo132/132、冻结清单77项SHA256、Phaser探针模拟2/2与真实浏览器、正式应用Chrome 154浏览器通过，`git diff --check`通过。
- 证据：`evidence/dev-loop-20261211/t03-multi-enemy/t03-actions-formal-app.json`及截图；关键阵容、名额协同、弩箭命中、刀／弓击中弩手、第二追击者招架和同tick保护截图已目视检查。
- 边界：F03仍仅部分覆盖；盾卫、棘枪卫、首领、四敌两种反制、致命攻击、通用高低平台寻路、完整三房结算与真人手感待后续完成。

#### 条款追溯矩阵：R1

| 条款 | 实现位置 | 验证证据与边界 |
|---|---|---|
| F02：真实位置与攻击命中 | `src/scenes/expedition-scene.js`、`src/domain/enemy-encounter.js` | 浏览器验证R1出生平台tile、弩箭扣护势、刀／弓命中弩手；未覆盖通用跨高度路线 |
| F03：读招与攻击协同 | `src/domain/enemy-encounter.js`、`src/scenes/expedition-scene.js` | 正式浏览器验证近战／远程名额并行、按身份招架、同tick多来源只扣一点护势；四敌反制和首领仍缺 |
| F09：正式战斗HUD子集 | `src/main.js`、`tests/formal-game.browser.mjs` | 三敌快照、攻击槽和事件账本用于可复核验收；手柄和真人操作未验 |

### 2026-12-11 T03 追击者单敌战斗闭环

- Commit：`4f74761`（本地，未推送）。
- Files：`index.html`、`server.mjs`、`src/main.js`、`src/scenes/expedition-scene.js`、`src/domain/combat-resolution.js`、`src/domain/enemy-encounter.js`、`tests/formal-game.browser.mjs`、`tests/combat-resolution.test.mjs`、`tests/enemy-encounter.test.mjs`、`ACCEPTANCE.md`、`docs/design/SLICE_COMBAT.md`、`docs/DEVELOPMENT_DECISIONS.md`及 `evidence/dev-loop-20261211/t03-combat-*`。保留提交外 `.t0`、`shots/`、地图解包材料及无关的 `t01-phaser-probe-hitboxes.png`。
- Diff stat：34 files changed, 1581 insertions(+), 52 deletions(-)；详见 `git show --stat 4f74761`。
- 验证：正式94/94，冻结Demo132/132，77项Demo SHA256，Phaser探针模拟2/2与真实浏览器，正式浏览器全场景通过，`git diff --check`通过；运行时间见上方命令。
- Artifacts：`t03-combat-formal-tests.txt`、`t03-combat-demo-tests.txt`、`t03-combat-demo-freeze.txt`、`t03-combat-probe-log.txt`、`t03-combat-browser-log.txt`、`t03-actions-formal-app.json`、`t03-combat-*.png`。刀／弓命中、招架、受击、倒下与复起截图已目视检查。
- 风险／备注：只生成追击者单敌同层遭遇；弩手正式场景命中、盾卫、棘枪卫、敌群协同、首领、三房奖励和成长UI未完成。未做真人手感／趣味验证。

#### 条款追溯矩阵：T03战斗子项

| 条款 | 实现位置 | 验证证据与边界 |
|---|---|---|
| F01：固定60Hz行为与暂停清理 | `src/runtime/fixed-step.js`、`src/scenes/expedition-scene.js` | Phaser探针与 `t03-actions-formal-app.json`；当前战斗自动化没有跨渲染率的角色对战复播 |
| F02：Arcade位置与真实命中 | `src/scenes/expedition-scene.js`、`src/domain/combat-resolution.js` | 刀弧／玩家箭矢实际命中追击者，敌方近战实际扣护势；hurtbox调试可视化、跨高度命中和首领分区仍缺 |
| F03：读招与执行 | `src/domain/enemy-encounter.js`、`src/scenes/expedition-scene.js` | 追击者预警、单名额、招架打断、受击保护和失败复起浏览器证据；仅单敌，不满足四类敌人、致命技、首领与协同条件 |
| F09：键鼠与HUD子集 | `index.html`、`src/main.js`、`tests/formal-game.browser.mjs` | 1280×720刀／弓、复起和护势浏览器证据；手柄、缩放验收及真人操作仍待做 |


### 2026-12-11 T03 正式入口与场景生命周期（子项完成）

- Commit：`2d432c1cb8772aedcb28d63bc6a530c8250d2800`（本地，未推送）。
- Files：`index.html`、`styles.css`、`server.mjs`、`src/application/game-session.js`、`src/runtime/fixed-step.js`、`src/scenes/`、`src/main.js`、对应浏览器／状态服务测试、共享时钟探针接线、CI、README／迁移／验收／场景／开发决策文档及 `evidence/dev-loop-20261211/t03-*`。`.t0`、`shots/`、地图解压材料保留且不提交。
- Diff stat：32 files changed, 1426 insertions(+), 95 deletions(-)；详情见 `git show --stat 2d432c1`。
- 验证：正式55/55、Demo132/132、冻结77项SHA256、探针模拟2/2与真实浏览器、正式入口浏览器、diff检查通过。
- Artifacts：`t03-formal-app.json`、`t03-formal-camp.png`、`t03-formal-expedition.png`、`t03-formal-resource-retry.png`与`t03-*-log.txt`等门禁日志；三张正式截图均已查看。
- 风险／缺口：没有敌人、攻击伤害、技能、奖励或撤离；本子项不等于固定三房切片，没有真人手感证据。依赖锁4.2.1，远端CI未运行。
- 下一步：本地提交后实现刀／弓战斗执行层与可读敌人预警。

#### 条款追溯矩阵：T03入口子集

| 条款／边界 | 实现位置 | 验证证据与限制 |
|---|---|---|
| F01：固定步进共用及暂停清积压 | `src/runtime/fixed-step.js`、`src/scenes/expedition-scene.js` | `t03-probe-log.txt`与正式浏览器暂停；尚无正式伤害结算 |
| F02：Arcade走跳权威位置、平台阻挡 | `src/scenes/expedition-scene.js` | `t03-formal-app.json`、Expedition截图；攻击判定与敌人碰撞待做 |
| F05/F07/F08/F19：存档启动／恢复和失败保护子集 | `src/application/game-session.js`、`src/main.js` | 7项GameSession和浏览器刷新恢复；结算、制作面板和实际拾取待做 |
| F09：1280×720键鼠入口子集 | `index.html`、`styles.css`、场景 | 正式浏览器报告与截图；手柄、鼠标世界坐标、整数缩放仍待验 |
| 生命周期：营地只运行Camp、远征只运行Expedition、暂停只运行Pause | `src/main.js`、`src/scenes/` | 浏览器活动／暂停场景断言与素材重试路径 |
| 静态文件仅公开清单中的运行文件 | `server.mjs` | 浏览器对文档、测试、证据和Demo请求404；游戏素材实际加载 |
| 素材失败可见并可重试 | `src/scenes/boot-scene.js`、`src/main.js` | 路由持续阻断地形图后点击重试，恢复Camp；浏览器错误0 |

### 2026-12-11 T03 刀／弓动作与横版移动基础（子项完成）

- Commit：`af8c98b`（本地，未推送）。
- Files：src/domain/player-actions.js、player-movement.js、src/scenes/expedition-scene.js、src/main.js、server.mjs、index.html、tests/player-actions.test.mjs、player-movement.test.mjs、formal-game.browser.mjs、docs/design/SLICE_COMBAT.md、docs/DEVELOPMENT_DECISIONS.md、STATUS.md、evidence/dev-loop-20261211/t03-actions-*。提交外保留.t0、shots/、地图解包材料和已有t03-formal-*变更。
- Diff stat：暂存审计23文件，1095行新增／39行删除；含日志、浏览器证据与动作规则测试，不含提交外既有文件。最终统计以本地提交git show --stat为准。
- 验证：npm run test:formal → 73/73；npm test → 132/132；npm run verify:demo → 77 SHA256；npm run test:phaser-probe → 模拟2/2及真实浏览器通过；npm run test:formal-app → Chrome 154、1280×720真实浏览器通过；git diff --check → 通过。命令在2026-12-11 07:28–07:31 (+08:00)本轮实跑。
- Artifacts：t03-actions-formal-tests.txt、t03-actions-demo-tests.txt、t03-actions-demo-freeze.txt、t03-actions-probe-log.txt、t03-actions-browser-log.txt、t03-actions-formal-app.json；动作、弹道和场景截图共5张，均已目视检查，重点为t03-actions-combat.png与t03-actions-bow-shot.png。
- 风险／备注：动作窗口沿用已记录基线；移动的7U/s、60/80U加速度、跳跃和宽容参数仍待真人试玩调校。当前无敌人伤害，弓箭只做发射和墙体阻挡。没有手柄、三房闭环或真人手感证据。
- 下一步：实现单敌可读预警、受控出手、命中护势结算和招架反制。

#### 条款追溯矩阵：T03动作与移动子集

| 条款／边界 | 实现位置 | 验证证据与限制 |
|---|---|---|
| F01：动作按唯一60Hz推进、暂停清理陈旧输入 | player-actions.js、ExpeditionScene、固定时钟 | 动作规则测试、正式浏览器暂停与Phaser探针；真实命中待接入 |
| F02：Arcade权威位置、加减速和跳跃容错 | player-movement.js、ExpeditionScene | 规则测试、正式浏览器走跳；尚无敌方碰撞或hurtbox |
| F03：刀弓起手／有效／收招、取消与防御方向子集 | player-actions.js、武器定义 | 15项动作测试；四敌、真实招架与护势伤害仍待实现，整项未通过 |
| F09：键鼠输入与弓瞄准子集 | ExpeditionScene、formal-game.browser.mjs | t03-actions-formal-app.json；左右和双轴瞄准、攻击表现截图；真实手柄及整数缩放待验 |

### 2026-12-11 T02 成长规则与版本化存档（已完成）

- Commit：`dd6a680f3fc63cc382995d0fdcf9795db7545cbe`（本地，未推送）。
- Files：`src/domain/progression.js`、`src/domain/expedition.js`、`src/domain/save-store.js`、`tests/progression.test.mjs`、`tests/save-store.test.mjs`、`package.json`、成长／营地／技能设计文档、GDD、ACCEPTANCE、README、迁移说明、开发决策、CI、`evidence/dev-loop-20261211/t02-*`。`.t0`、`shots/`、`art/world-map/evidence/unpacked-phaser/`及无关已存在改动不属于本任务。
- 验证：`npm run test:formal` → 48/48；`npm test` → 132/132；`npm run verify:demo` → 77 SHA256；`npm run test:phaser-probe` → 模拟2/2与浏览器通过；`git diff --check` → 通过。
- Artifacts：`evidence/dev-loop-20261211/t02-formal-tests.txt`、`t02-demo-tests.txt`、`t02-demo-freeze.txt`、`t02-final-review.md`。
- 风险：T02只实现纯规则和保存契约；游戏内真实战斗事件、拾取、史诗主动、营地与UI、真人效率仍未验收。

#### 条款追溯矩阵：T02（纯规则子集）

| 条款 | 实现位置 | 验证证据 |
|---|---|---|
| F05：终局经验、失败经验保留、去重结算 | `src/domain/expedition.js` | `npm run test:formal` 中经验、失败、胜利与 settlementId 用例；F05完整循环待T03 |
| F06：普通／高难材料风险、失败段和唯一领取 | `src/domain/expedition.js` | `tests/progression.test.mjs` 风险结算、复起／高难领取用例；T02 48项正式测试 |
| F07：正式存档与旧收藏隔离、局内武器结算重置 | `src/domain/save-store.js`、`src/domain/expedition.js` | 旧 Demo 键隔离及胜利／撤离局内状态测试；48/48 |
| F08：弓发现／配方／材料门槛、单次扣料、存档失败保护 | `src/domain/progression.js`、`src/domain/save-store.js` | 制作门槛、原子写入、损坏与失败写入用例；48/48 |
| F15：唯一抽升、两候选、三升史诗、替代铁屑计入风险 | `src/domain/expedition.js` | 固定随机、候选锁定、提前史诗及失败损失／发现用例；48/48；真实主动与阶段伤害待T03 |
| F16：经验阈值、四点预算、六节点、洗点和配置锁定 | `src/domain/progression.js` | 阈值／封顶／角色隔离／洗点用例；48/48；战斗触发和训练隔离待T03 |
| F17：共用最低／推荐等级与普通通关前置 | `src/domain/progression.js` | 准入函数普通／高难及共享通关用例；48/48；地图入口接入待T03 |
| F19：首次武器／素材发现、怪物掉落槽、制作门槛 | `src/domain/expedition.js`、`src/domain/progression.js` | 预览不发现、实际拾取、史诗铁屑发现与失败保留；48/48；图鉴／NPC／游戏内拾取待T03 |

独立复核：`evidence/dev-loop-20261211/t02-final-review.md`；修复后另一只读复核 `t02_release_review` 未发现新增缺陷，48/48。

### 2026-12-11 T01 Phaser 技术探针（已完成）

- Commit：`d778246f06029f5a2325febdc6cef397c14187b5`（本地，未推送）；基线为 `bfc6ab2264567aced6f002b906e8c2661b209287`。
- Files：phaser-probe/**、.gitignore、package.json、.github/workflows/tests.yml、README.md、ACCEPTANCE.md、docs/PHASER_MIGRATION.md、STATUS.md、docs/DEVELOPMENT_DECISIONS.md。另有 .t0、shots/、地图解压副本为本任务外保留项。
- 验证：真实 Phaser 4.2.1 探针通过 30/60/120Hz 状态一致、平台跳跃、独立实体／hurtbox／hitbox、每挥一次命中、Hit Stop 自解、同帧击杀优先级、暂停／失焦恢复、过载限步、Scene 重启监听器；最终文档编辑后重跑全量门禁。
- Artifacts：evidence/dev-loop-20261211/t01-phaser-probe.json、evidence/dev-loop-20261211/t01-phaser-probe-hitboxes.png；截图已目视检查。
- 风险：远端 CI 尚未执行；Phaser 4.3.0 已发布但本轮依约不安装依赖，三房玩法前单独评估升级与 Arcade 物理回归。

## 条款追溯矩阵：T01（F01/F02 已验收）

| 条款 | 实现位置 | 验证证据 |
|---|---|---|
| F01：相同 tick 输入在 30Hz 渲染下状态一致 | phaser-probe/main.js、phaser-probe/tests/browser.mjs | npm run test:phaser-probe；报告 renderRateScenarios 的 30Hz 结果与基准一致 |
| F01：相同 tick 输入在 60Hz 渲染下状态一致 | phaser-probe/main.js、phaser-probe/tests/browser.mjs | 同上；60Hz 结果一致 |
| F01：相同 tick 输入在 120Hz 渲染下状态一致 | phaser-probe/main.js、phaser-probe/tests/browser.mjs | 同上；120Hz 结果一致 |
| F01：手动暂停和恢复不重放积压 | phaser-probe/main.js | 报告 hitStopPause：暂停 0 步、恢复屏障 0 步，下一帧仅 1 tick |
| F01：失焦恢复清除陈旧输入／积压 | phaser-probe/main.js | 报告 focusRecovery：blur 期间不前进，恢复屏障后下一帧仅 1 tick |
| F01：过载限步、记录丢弃时间且不补发命中 | phaser-probe/fixed-step.mjs、浏览器探针 | 报告 overload：5 步上限、丢弃 116.67ms、物理步数 5 |
| F01：Hit Stop 可自行解除且命中不重复 | phaser-probe/main.js | renderRateScenarios 与 heldAttack：停顿归零，每挥一次仅1 hit |
| F02：Arcade Body 是权威位置 | phaser-probe/main.js | 真实 Phaser 4.2.1/Arcade 浏览器回放，位置跨 30/60/120Hz 一致 |
| F02：每个模拟 tick 只积分一次 | phaser-probe/main.js | physicsSteps 与 Hit Stop tick 关系稳定；过载场景 5 tick=5 physics steps |
| F02：平台阻挡与落地有效 | phaser-probe/main.js | grounded=true、platformLandings=1；截图 evidence/dev-loop-20261211/t01-phaser-probe-hitboxes.png |
| F02：实体碰撞、hurtbox 与 hitbox 独立 | phaser-probe/main.js | hitboxBoundaries三项通过；截图已目视确认三类框分离 |
| F02：同帧攻击／受击优先级显式并可重放 | phaser-probe/main.js | sameTickKill：目标0 HP时玩家receivedHits=0，三渲染率结果一致 |

### 2026-12-11 T00 当前成果基线

- Commit：`bfc6ab2264567aced6f002b906e8c2661b209287`；父提交 c98d4e4，未推送。
- Files：现有工作区设计文档、正式武器源码与测试、Phaser 探针、美术交付、冻结文档迁移、依赖与 CI；完整清单可用该基线提交的 git show --stat 复查。
- 验证：verify:demo 77/77、test:formal 10/10、Demo test 132/132、diff --check 全通过。
- 风险（已修复）：基线时 phaser-probe/main.js 缺失；T01 已补齐并通过真实浏览器验收。本基线提交本身只代表当时保存点。

---

更新：2026-12-10（+08:00）。分支 `codex/demo-sync`，HEAD `c98d4e4`。工作区有既存及本轮改动，未暂存、未提交、未推送。

## 当前阶段

正式开发文档入口与冻结副本已整理。按用户最新要求，16 个可清理源文件已集中到根目录 `待删除-2026-12-10/`，由用户整体处理；本轮仅移动归集，没有执行删除。

- 产品规则以 [GDD](../GDD.md) 为准，首个切片为浪客、刀／弓起步、三房各一次抽／升、段末撤离／首领、经验与风险材料结算、天赋与制作后再出征。
- [成长与准入](design/PROGRESSION_DESIGN.md)及[正式营地](design/CAMP_DESIGN.md)已按用户确认整理；武器／经验／天赋／入口规则与四NPC方案仍待玩法和白模实现。
- 迁移依 [Phaser 说明](PHASER_MIGRATION.md) 推进，按 [ACCEPTANCE](../ACCEPTANCE.md) 记录正式版验收。
- `phaser-probe/` 及根 package 的 Phaser 依赖改动保留，探针尚未验收；正式玩法入口尚未建立。
- [武器专题](design/WEAPON_BALANCE.md) 已采用用户提供的最新 5.1 参数。保留分对象伤害；细剑显著占优时可归二星；法杖实测过强；敌人血量随地牢等级成长；重锤先按现设计实现再调整。缺少的成长系数和配置值不自行补造。
- [角色技能专题](design/CHARACTER_SKILLS.md) 已整理最新人物技能稿。用户确认1被动＋1主动、星芒76帧、坚韧仅初始护势+1且上限另定；尚未改动玩法实现。
- [战斗架构与武器主动占位](design/COMBAT_ARCHITECTURE.md)已建立六武器独立定义、空技能注册表与实例绑定；实际战斗执行和Phaser玩法尚未接入。
- [武器词条专题](design/WEAPON_AFFIXES.md)已按本次讨论纳入5项首轮测试词条，减重暂列候选；只有设计文档，尚无词条运行实现。
- [角色参考第三版](design/character-references-20261210/README.md) 是静态造型提案，动画、游戏内可读性及 Phaser 接入尚未验收。
- 原始试玩为两位玩家三次记录，P03 是 P02 的重复测试；原文保持不变。历史文档中的“三位玩家”按此更正理解。

## 两层大地图素材与 Phaser 预览 · 2026-12-10

- 用户确认用 pixelcore 制作适配 Phaser 的大地图后，新增 [巡守旧图](../art/world-map/README.md)：世界图只含守望营地与森之王庭，地区图只有断碑外缘普通路线可选；王庭深处尚未开放，其他地区连续留白，不预设地区数量、地貌、边界、名字或等级。
- 交付两张 640×360 底图、两张透明路线、四张 64×64 地标、节点／清单 JSON、Scene 工厂和可重建源文件。中文由 Phaser 显示，预览可切白模／点击范围及 1×／2×／3×，提供地图选择事件；尚未连接正式营地、远征、存档或结算。生产等级门槛仍待配置。
- 最终资源检查 17 项、真实 Phaser 4.2.1 浏览器检查 16 项通过，含快速按键只发一次副本选择、未开放拦截、地区＋副本门槛、白模坐标、窄屏与静止帧。0 页面错误、0 失败请求；报告与最终截图在 `art/world-map/evidence/`。测试门槛仅在内存，没有写进生产 JSON。
- [资源 ZIP](../art/world-map/world-map-phaser.zip)与[交付记录](../art/world-map/NOTES.md)配套；31 个包内文件逐一核对，解压后另在 8581 端口通过同一 16 项浏览器检查。像素审阅第 3 轮由技能脚本交接，52/45 分钟，Open none。软件 WebGL2 严格捕获通过；硬件 composite shader 路径失败，平光／投影／树群重复仍有美术 advice，首版待用户审美评审。
- 已同步世界专题与 README；77 份冻结 Demo SHA256 及 `git diff --check` 通过。保持既存改动；未暂存、提交或推送。本次交付不代表正式营地、剧情或玩法验收。

## 首次发现、来源线索与制作门槛同步 · 2026-12-10

- 用户回复“按照你的建议来”，确认未知武器／素材在营地制作／图鉴用黑色剪影与“？？”；NPC 提供副本／怪物或武器奖励来源线索，交谈不是硬前置，偶然取得同样有效。
- 武器实际选择拿取、素材实际拾取才记永久发现，预览不算；跨角色共享，复起、最终失败、高难材料清空或材料用完都不抹去发现。素材数量仍走风险账本，副本新配方仍须成功带出。
- 默认刀已发现且免费；其他起步须武器种类已发现＋配方已知＋营地材料足够，制作一次永久解锁普通 Lv.1 起步版本。弓初始配方不能绕过发现；未发现／未制作武器仍可在副本抽到，避免循环锁。
- 指定怪物死亡掉落占用原基础材料预算，拾取入账，清房不双发；三房加首领全拾取成功带出仍为12铁屑／3林晶／1核心，史诗替代材料另配。具体来源映射、槽位分配、概率、线索文本和发现存档／旧档映射待配置。
- 同步成长、营地、GDD、地图、验收和README；新增P10–P12／F19均待实现与验收。本轮仅设计文档，没有实现图鉴、掉落或NPC服务。
- 本轮修改7份文档，核对8份文档的113个本地链接；正文与预定修改逐项一致，原换行／无BOM保持。23个保护文件（含运行代码、测试、依赖、探针及Git index）哈希不变；`npm run verify:demo`通过77项冻结SHA256，`git diff --check`通过。未运行玩法或平衡验收，未暂存／提交／推送。

## 营地、角色成长与地区准入同步 · 2026-12-10

- 用户已接受Q1–Q20方向，本轮完成两份专题并同步GDD、验收、迁移、README、技能／武器／架构／词条／地图与体验依据。旧按层发点、节点发现留到下趟、永久品质收藏和另叠专精不再作为正式规则。
- 普通刀永久免费；其他起步一次制作永久解锁，每趟免费选普通版本。三房各一次免费抽／升，四阶段至史诗，三升保证史诗；抽取最多两候选、可保留但不能回退升级，旧投入不返还。史诗立即附适配主动，封顶升级改领风险材料，终局重置局内武器。真实技能与阶段／抽取配置待补。
- 经验仅终局结算，最终失败保留已挣经验，复起／同房／重复确认不多发；材料沿原风险独立结算。角色升级每级一点，浪客原型Lv.1–5、六单点节点四点、免费洗点，无自动攻血；少受击经验加成原型最多10%。具体经验表、六节点、满级／中断和旧档映射待设计。
- 地区／副本按当前角色等级与前置主线，高难另需同副本普通通关；地区发现／主线共享，角色经验／等级／天赋独立。最低与推荐等级分别显示，门槛需可从开放内容达到，随扩区同步扩上限与树；数值及通关记录共享粒度待配。
- 营地四类NPC服务为地图主线、角色修习、起步／饰物工坊、背景档案；连续主路与森之王庭模块协同。旧庭驿站、NPC姓名、布局及剧情仍为制作草案，接入并行新增的世界／故事文本；本轮未绘制白模或制作NPC资源。
- 新增F15–F18待验条款，现有F13的10项占位检查不能证明史诗赋技或清房换装。没有修改运行代码、测试、依赖、冻结Demo、素材或Phaser探针，未暂存／提交／推送。验证命令与本轮结果记录在`evidence/camp-progression-audit-20261210.json`；不将文档检查当作玩法／平衡通过。
- 本轮执行`node evidence/verify-camp-progression-20261210.mjs`：34项检查通过，13份文档176个本地链接有效，310个保护文件及Git index与起点一致；内含`npm run verify:demo`的77项冻结SHA256和`git diff --check`，均退出0。保留并行新增的世界／故事及其入口，不改其文本；未运行玩法、浏览器或真人平衡测试。

## V1 世界与叙事草案 · 2026-12-10

- 用户授权先做简单设计、后续可修改。新增[世界与故事专题](design/WORLD_AND_STORY_V1.md)，沿用守望营地、森之王庭及营地专题的暂名；三房位于断碑外缘，以“未结束的巡守令”串联调查、撤离／首领和回营。
- 提供地区关系 Mermaid 草图与 S01–S12 短文本，明确首次调查、提前撤离、最终失败和完成后再出征的不同回应。主线完成随成功结算保存，台词不另发奖励；复起、成长、材料风险和地区准入沿既有专题，不补造数值。
- 完整世界地图、更多地区和长篇剧情后置；新增背景、任务细节和文本为可修改草案。同步 GDD 与 README 入口；本轮仅文档，尚未实现剧情或执行玩法体验验证。

## 武器词条设计同步 · 2026-12-10

- 用户要求按本次对话同步设计文档。新增武器词条专题：迅捷、延展、轻巧、高速弹体、延长射程；减重等负重规则明确后再决定投放，未补造重量值。
- 第一版每把最多2条，迅捷与轻巧互斥；词条仅作用武器基础攻击，不自动影响角色／武器主动或防御。各百分比为首轮测试档位，未定品质映射、掉率、成本、叠加上限或生命周期。
- 高速弹体提高弹速并缩短寿命，保持原最大射程；延长射程保留弹速并延长寿命。专题写明组合关系、小数帧边界与A01–A07后续验收，保留弓贯穿和法杖三弹去重。
- 同步GDD、README、武器平衡、架构、迁移和F14，修正旧GDD对攻击时序／范围的笼统限制；后续从不可变基础定义与实例词条派生参数，动画／判定／辅助线同步。未修改游戏代码、测试、技能占位、依赖、冻结Demo或Phaser探针，未暂存／提交／推送。
- 文档审计通过，证据为`evidence/weapon-affixes-audit-20261210.json`：8份文档115个本地链接有效，5项数值词条／减重候选／互斥／技能作用域与待验状态一致，远程示例及128组连续时间组合换算通过；225个保护文件及Git index不变。`npm run verify:demo`通过77项冻结SHA256，`git diff --check`通过。未实现词条或运行其玩法测试，未重跑未改动的游戏测试套件。

## 战斗模块与武器主动占位 · 2026-12-10

- 用户确认替换的是武器额外携带的主动技能；技能尚未设计，只在代码预留。与角色1被动＋1主动分开，基础轻／重／空中招式不随附带技能更换。
- 新增根src/content/weapons六个独立武器模块、空weapon-skills注册表、domain/weapon-loadout纯装配及src/weapons.js组合入口。定义递归冻结，实例保存独立weaponSkillId，默认null；仅营地允许替换，空槽／未知ID／不兼容绑定明确拒绝，未产生技能效果、费用或冷却。
- 24动作、16组纵向范围、长刀踏步和弓／法杖弹道采用最新5.1原件；分对象伤害damageByTarget为null，缺项不擅定。冻结Demo与Phaser探针保留，未迁入旧ID特例。
- `npm run test:formal`通过10项检查；测试样本只验证装配隔离，不进入生产注册表。package只新增该命令，CI加入正式模块检查。源码不导入Demo、Phaser或DOM；没有完整战斗执行器、角色技能实现或正式玩法入口。
- 同步GDD、角色／武器专题、迁移、README及F13。F13仅配置与占位检查通过，真实技能、伤害结算、生命周期和Phaser接入仍待设计／验证。
- 最终验证：`npm run test:formal`为10/10，`npm test`的冻结Demo逻辑回归为132/132，`npm run verify:demo`为77项哈希通过，`git diff --check`通过；8份开发文档111个本地链接有效。证据：`evidence/combat-architecture-audit-20261210.json`。90个保护文件与起点一致；package按追加授权仅增加测试命令，CI仅增加对应步骤。项目外人物原稿出现BOM／换行变化，去除这些差异后正文与库内快照一致；本轮未写原稿，保留现状并单列，不回退外部修改。未运行浏览器或真人玩法验收，未暂存／提交／推送。

## 人物技能设计整理 · 2026-12-10

- 原稿 `E:/Project/ai-game/人物技能.md` 保持原位，仓库保存[原样来源快照](design/sources/人物技能-2026-12-10.md)，2,408字节，SHA256 `0e1ad046a9eb44a2f91286cac83bfb5400fdf96a7bc25aed7d0e6d8fe3b104e9`。整理稿不覆盖原文。
- 新增角色技能专题，录入4角色的8项被动、9项当前主动与2项浪客候选；荒猎者主动尚缺，不扩充首切片。同步GDD、正式验收F04、README与迁移入口。
- 修正GDD仍写每房全恢复、与此前已确认的跨房资源累积方向冲突之处；具体继承／冷却／复起规则仍为待补项。古木之心计数、坚韧上限、风浪控制、弹道命中和旧成长叠加等见P01–P08，不自行补数。
- C01–C08为后续验收场景，当前均未执行；本轮只验证来源字节、参数换算、链接、冻结文件与修改范围，不记作技能平衡或Phaser玩法验收。
- 文档审计通过，报告为 `evidence/character-skills-audit-20261210.json`：11条主动参数记录与帧换算、8份文档94个本地链接通过；原稿／来源快照一致，84个保护文件和Git index未变。`npm run verify:demo`通过77项冻结哈希；`git diff --check`通过。

## 森之王庭地图素材与光照修正 · 2026-12-11

- 用户确认白模→模块化贴图→Phaser拼装方向后，首版素材位于 [art/forest-court/](../art/forest-court/README.md)：48个32×32地形块、24个透明物件、3张独立背景，附Phaser JSON Hash、Tiled tileset/样例地图、命名索引与可重建源文件。
- 素材为草土／根木／苔石王庭遗迹；地区名沿用用户指定的“森之王庭”，不重排现有六层。此交付是素材包与碰撞样例，正式三房、战斗、首领及地图生成没有在本轮实现。
- 按用户对光源过高的反馈，参考Pixelcore `references/light.md` §21–22将光线调整为树冠下方左上林隙的低位暖光，斜向右下照射；加入Phaser法线自阴影、柔光束和样例房间静态地面阴影。
- `terrain.png` / `props.png`与法线图供Phaser实时二维光照；`*-baked.png`为静态替代。`sample-room-shadow.png`绑定样例布局，布局变化后重建/移除；角色有实时受光但无动态投地影。详情见[接入说明](../art/forest-court/README.md)。
- `node art/forest-court/verify.mjs`及新解压包8860端口复验均通过：Phaser 4.2.1 WebGL，48个地形块、24个物件、103个非空tile、法线图、光照/白模切换、走跳、平台路线、桌面与390px布局；浏览器错误0。证据：[验收报告](../evidence/forest-court-20261210/acceptance.json)。
- [新版素材ZIP](../art/forest-court/forest-court-phaser.zip)22个文件、262680字节；SHA256 `10cc80397bdca844e3b43875daeb52e1ac7436c6a4b79ff77a8eb1e86995e87c`。包成员与源码逐项哈希一致，解压包在8860端口完整复验通过。
- `npm run verify:demo`的77项冻结SHA256和`git diff --check`通过。Pixelcore NVIDIA源审阅路径曾遇着色器链接/上下文丢失；软件WebGL捕获通过，未声称跨GPU性能已验。正式三房与真人美术验收仍未进行。
- 仅改本素材目录、对应evidence与本状态条目；保留其它并发工作。未暂存、未提交、未推送。

## 本轮文档整理

- `demo/docs/` 保存 Demo 专题、灰盒规格／布局、软件验收与原始试玩的冻结副本。
- `demo/archive/` 保存历史 GDD、早期体验依据及开发日志。完整旧根状态页见 [清理前状态](../demo/archive/STATUS-2026-12-10-before-cleanup.md)，旧任务与测试数字均按当时语境解读。
- 最新 [武器汇总原件](../demo/assets/武器介绍/武器数据汇总（5.1版）.md) 统一作为引用来源，没有在冻结目录另造重复数值副本。
- 根 README、GDD、ACCEPTANCE、迁移说明和设计专题的引用已指向冻结位置。正式设计、角色素材、美术试制、探针、运行代码、依赖与既存改动保留。

## 待用户处理的文件夹

此前删除命令受到工具策略拦截。用户现明确改为集中到单个文件夹后自行处理；本轮移动归集已执行，源路径已消失，目标文件逐个哈希核对一致。待处理包为 `待删除-2026-12-10/`，内附 `清理清单.txt`：

- `启动试玩.cmd`：1 个旧入口文件；冻结 Demo 自带的 `demo/启动试玩.cmd` 保留。
- `docs/demo/`：9 个旧文档／布局文件，保留副本在 `demo/docs/`。
- `docs/archive/`：6 个旧归档文件，历史冻结副本在 `demo/archive/`；其中重复武器汇总的保留原件在 `demo/assets/武器介绍/武器数据汇总（5.1版）.md`。

冻结目录中的历史文档只用于追溯；后续开发按根 GDD 及 `docs/design/` 执行。

## 本轮归集验证

归集计划与移动前哈希：`evidence/delete-collection-plan-20261210.json`。归集后审计：`node evidence/verify-delete-collection-20261210.mjs`，结果保存至 `evidence/delete-collection-audit-20261210.json`。逐个核对 16 个移动文件、旧路径消失、Git index、冻结清单及开发文档链接；并运行 `npm run verify:demo` 与 `git diff --check`。

## 前轮文档冻结验证（历史）

前轮验收命令为 `node evidence/formal-doc-cleanup-20261210.mjs verify`、`npm run verify:demo`、`git diff --check`；历史结果见 `evidence/formal-doc-cleanup-audit-20261210.json`。旧审计按当时源路径仍存在编写，本轮归集后改用上面的新审计。

冻结清单追加 15 份文档／布局与状态记录，共 77 项；原 62 项及来源元数据保持。审计核对原始试玩和武器原件哈希、旧源未变、Git index、受保护文件及 Markdown 本地链接。仅文档整理，未重跑浏览器或真人试玩，未将历史软件结果记为本轮新验收。

首次完整性审计因 `art/forest-court/` 的并发修改而停止。本轮没有写入该美术工作区；最终报告保留原始基线并单列观察到的外部变化，不将这些文件冒记为与清理前一致，也不回退它们。

## 六武器静态外形（2026-12-10）

[外形方案与预览](design/weapon-references-20261210/README.md)已完成六种独立武器、三角色十八种等比例正面配装、透明素材及1×／3×／6×和剪影切换。用户追加参考《Soul’s Remnant》弱化手部，已去掉新增大掌块、伸长袖筒与跨胸辅助手臂，武器主握位贴近身体侧边，保留原人物站姿；待用户审美评审。静态检查不代表攻击、转向或场景适配完成。

按用户进一步反馈，长刀已改为低持刃端接地的拖曳姿态；移动动画应让刀身留在实际移动方向后方，当前仅为静态参考。弓的反向观感源于弓臂轮廓，现重画为弓身朝外、叶梢内收，弦在角色侧，弦端接梢且箭尾搭弦。

最终运行 `node docs/design/weapon-references-20261210/verify.mjs` 退出0：九SVG重复生成与九PNG重复截图一致，十八组合握位贴身／无新增手掌手臂／原站姿／亮眼／脚底线、长刀接地、弓臂朝向／弦端接梢／箭尾搭弦、透明输出、桌面／手机页面通过，页面错误0。详见 [验收记录](design/weapon-references-20261210/NOTES.md) 与本地 `evidence/weapon-references-20261210/acceptance.json`。未改数值、游戏逻辑、冻结Demo或Phaser，未重跑游戏全套。

本次 subagent-dev 范围为武器外形与静态适配；依据用户本会话显式调用开启，weapon_direction_review、weapon_final_review 及本轮 drag_bow_review 均已完成只读审查，写集为空；drag_bow_review续接一次完成最终复核。主线程验收完成后关闭（off）。已有其他改动保留，未暂存、未提交、未推送。

## 下一步

1. F17当前路线准入子项已完成并提交`8a38a88`；未来地区主线／等级门槛、角色选择和扩区可达性仍保留为F17缺口。
2. F04浪客2选1被动、3选1主动首版子集已验证，本地提交d332db2（未推送）；剩余验收边界见上方条款追溯。
3. F18地图桌／档案首段已验证并本地提交c05a6af；实体NPC、连续主路、训练／饰物及完整S02–S08仍待推进。F04 t06已提交eee88bd；t07已提交f9d70b8，当前继续t08凝神／风浪完整路线。其他角色、留怪治疗、真人平衡和手柄仍待完成。Phaser维持4.2.1，不安装或升级依赖。
