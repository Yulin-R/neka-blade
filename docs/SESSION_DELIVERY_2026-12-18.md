# 角色重构会话交付汇总

- 来源会话：`01a284f2-1889-73b0-8e59-be66aff242c0`。
- 来源工作区：`E:/Project/ai-game/neka-blade`，`codex/neka-blade-role-refactor`，HEAD `eaaa2ca`。
- 整合基线：`origin/main` 的 `32a33ff`；交付分支：`codex/neka-blade-role-refactor-pr`。
- 来源分支与当前 main 没有共同祖先，因此从 main 建立独立 worktree，按文件整合当前成果；未改写历史，原工作区保留。

## 本次内容

1. 浪客 V18 贴身短披地图肩披、侧身像素姿态、刀弓动作和武器表现，保留脚底锚点。
2. 营地四名 NPC 的职业造型、招呼、服务与收势表现，以及展示页和制作参考。
3. 近战刀刃接触几何、接触火花、敌人受击回震、倒地与淡出；对应领域、场景和浏览器回归。
4. 手柄意图采样、触控控件、暂停与菜单输入，以及小屏布局。
5. 设计、验收、真人审评记录及项目协作约定。任务进行中的 TODO/STATUS 仅为本地工作状态快照，完成后归档至被忽略的 `evidence/<task-id>/`；版本化任务范围、验收和结果写入 PR 描述。

## 整合边界

- 保留 main 已有的 nearExit 语义断言、simulation tick 同步、营地服务辅助和饰物测试修复，并保留 HUD 高度边框补偿。
- 不带入来源分支的大量旧提交、历史 evidence、旧预览引擎、shots、过期图集与历史删除。
- 美术参考图用于说明设计，不等同于已接入的透明逐帧资产。历史记录中提及的图集和本机 evidence 不保证随此分支发布。
- demo/、冻结快照、锁文件和现有 CI 工作流未修改。

## 本次验证

- `npm run test:formal`：294/294 通过。
- `npm run verify:demo`：77 个冻结文件 SHA256 校验通过。
- 浏览器验证使用上传 worktree 的 Playwright Chromium 159.0.8154.6，不复用来源会话的历史通过数。
- `npm run test:phaser-probe`：2 条逻辑测试与真实 Arcade 浏览器探针通过。35 个变更 JS/MJS 文件通过语法检查；152 条服务器映射的目标均存在。
- 9 个浏览器脚本正常退出并通过：formal-game、spear-encounter、room-flow（含 wind-step/concentration 真实输入路线）、save-management、camp-workshop、map-access、character-skills、combat-contact、camp-ui（调整为服务距离语义后重跑）。
- 未通过：shield-encounter（初次接触年龄采样失败，放宽采样后弓的破盾窗口路线仍超时）、character-animation（miru 招呼像素差异）、camp-story（接近 NPC 超时）、gamepad-input（页面加载超时）、touch-controls（接近 NPC 超时）、npc-showcase（页面加载超时）。这些失败未归因为纯环境问题。
- guardian-encounter 已输出刀／弓实际路线通过行，但进程清理阶段长时间未退出；核实父进程属于本次任务后终止其进程树，不列为完整脚本通过。trinkets、trinket-combat 因前序失败未执行。
- 完整 `npm run test:formal-app` 未通过；当前提交用于归档和远端评审，不能视为完整浏览器验收或可合并声明。
- 现有 CI 使用工作流中的显式浏览器矩阵；新增 package 脚本不代表新脚本自动进入 CI。远端 CI 结果须以新提交实际状态为准。

## 保留的验收边界

虚拟手柄和模拟触控测试不代表实体设备验收；接触表现中的 resolver fixture 不代表完整真人路线。真人视觉与操作签收、完整透明逐帧资产包和 NPC 场景行走仍需后续验收，GDD-16/17 不因本次归档和上传关闭。

后续先处理上述浏览器失败，优先稳定 NPC 接近、破盾窗口与像素采样；再运行未执行的两项饰物脚本和完整集成命令。
