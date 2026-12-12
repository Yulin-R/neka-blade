# PR #6 棘枪卫浏览器时序修复

基础版本：d59bf393fd2ed1858ac629c77c9a9fe6d3cd4562。仅修改 tests/spear-encounter.browser.mjs；本目录存放诊断与验证产物。未提交、未推送，未修改 runtime、Demo、存档资源或组件夹具内容。

## 时间链与复现

原脚本先观察预警，再等待截图完成，最后发送真实左移键。截图期间模拟继续运行，动作可能已没有足够时间越过枪尖。

- 原脚本本机正常截图通过：截图前 tick42 / telegraph11，截图后 tick45 / telegraph14，输入在 tick46，刺击在 tick67，guard 保持2。参见 original/t03-spear-encounter/timeline.json。
- 受控慢截图复现同一失败：10次真实截图往返，不添加 sleep；捕获耗时370ms，tick42 / telegraph11 → tick64 / telegraph33，ArrowLeft 送达后为 tick65 / telegraph34，tick67 出现 enemy_attack 与 player_hit，guard2→1。原断言 true !== false。参见 original-capture-10.log 与 original-capture-10/t03-spear-encounter/timeline.json。
- 单纯 CPU 20倍降速未复现：截图约766ms，但模拟同时变慢，只推进7tick，说明不能只看墙钟耗时判断失败。
- Ubuntu 两条 CI 日志确认原断言失败，但原工件没有逐tick跟踪；不能据此断言其具体截图耗时。原预警截图仍显示预警和guard2。

## 修复

在测试内逐真实模拟tick观察边界，匹配后持有该tick，截图和真实键盘输入完成后恢复原tick方法。没有注入伤害、资源、敌人状态或虚拟键盘事件。

侧移预警、30–34 tick 弹反窗口、箭在飞行中移动均保留原断言，并补充观察tick与输入tick相同的断言。弹反明确断言30≤phaseTick≤34。

每render推进5tick的定向验证还复现了同脚本两处观察竞态：首刺击在tick66而原快照取到tick72，弩手已于tick67预警；混合压迫截图又可消耗后续盾卫预警窗口。上述首刺击、并行压迫和盾卫接棒也用同一观察机制固定真实快照，保留原契约。失败时额外保存 failure.json。

## 最终验证

执行：node evidence/pr6-fix-20261212/ci-portability/resume1/verify.mjs。

时间：2026-12-12 06:30:27–06:30:50 UTC（北京时间14:30:27–14:30:50）。

环境：Windows x64、Node v24.18.1、Playwright1.65.2、Chrome154.0.8037.98，1280×720。

- node --check tests/spear-encounter.browser.mjs：exit0。
- 原交付脚本 node tests/spear-encounter.browser.mjs：完整10组通过，exit0，15.35秒。
- 从同一最终脚本生成诊断副本；每render推进5个真实模拟tick，预警截图做10次真实截图往返：完整10组通过，exit0，7.77秒。
- git diff --check -- tests/spear-encounter.browser.mjs：exit0。

正常运行：warningTick=inputTick=43，刺击tick67，guard2；弹反warningTick=inputTick=56，真实parry事件tick62；箭飞行tick=移动输入tick=51，玩家124→118.67。

受控运行：warningTick=inputTick=113，刺击tick136，guard2；弹反warningTick=inputTick=60，真实parry事件tick66；箭飞行tick=移动输入tick=56，玩家124→116.43。

最终源码SHA256：d34665626a14f9c10438bfa30a0e2912ee31d6ffe08913aea6657aa93b9ce4db。

verification.json 记录命令、开始结束时间、Node进程ID、环境、锁文件哈希、最终源码哈希和场景结果。delivered-normal/ 与 delivered-controlled/ 各含 acceptance.json、截图；受控目录另含 timeline.json。verify.mjs 运行完成后仅整理本目录证据，没有再次编辑源码。

## 资源与限制

全部自启测试和服务器已退出，浏览器经原finally关闭。processes-after.json 确认只保留原先5个Node服务，包含既存PID23184的 ./server.mjs；未结束其他进程。

没有执行Ubuntu回放或仓库整套门禁；由主线程整合后运行远端CI。10次截图是慢捕获模型，不是声称Ubuntu原截图执行了10次。没有安装或升级依赖。
