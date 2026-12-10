Handed over at min 52 of 45 (116 %), OVER BUDGET. Open: none.

# 巡守旧图交付记录

2026-12-10（+08:00）。使用 pixelcore 从程序化形状、材质和法线制作两层地图，导出供 Phaser 使用的静态资源。美术交接为第 3 轮；之后只修复并验证 Phaser 快速按键事件重复处理、打包和同步文档，没有继续修改美术。

## 交付

- 世界旧图：守望营地与森之王庭；其他地区为连续未绘纸面，没有预设地区数量、名称、边界或门槛。
- 森之王庭内图：断碑外缘普通路线、营地和未开放的王庭深处方向。既定三房、整备及撤离／首领关系保持。
- 8 张 PNG：两张 640×360 底图、两张同尺寸透明路线、四张 64×64 地标；67 色预算，固定种子 20261210，硬透明。另附节点 JSON、素材清单、Phaser Scene、可重建源文件与 ZIP。
- Phaser 4.2.1 中文预览提供鼠标／键盘选择、两层切换、白模、点击范围及 1×／2×／3×整数显示；对外发出选择事件。没有实现正式营地、战斗、存档或结算。

## 验证

- `node art/world-map/verify.mjs`：17 项通过；同种子重建十份资源逐字节一致，检查 PNG 尺寸／透明／色数、地图节点边界和准入条件。报告：[assets-check.json](evidence/assets-check.json)。
- `node art/world-map/browser-check.mjs`：最终版 16 项通过；真实 Phaser 加载、鼠标／快速键盘、禁用入口、地区与副本条件、白模／整数缩放、窄屏与静止帧检查通过；0 页面错误、0 失败请求。Chrome 154.0.8037.98、SwiftShader。报告：[browser-check.json](evidence/browser-check.json)。
- 快速 ArrowLeft→Enter 曾重放同一原生按键事件，导致选择跳过副本。Scene 现按 DOM 事件身份去重，测试保留无延迟按键并要求仅发一次副本选择。
- pixelcore 最终四态捕获 `shots/ui-final-states.png` 的 strict 检查通过：0 console errors、0 exceptions、0 failed requests、0 GL errors。第 3 轮图在 `shots/rounds/r03/`；交接由技能脚本实际输出。
- `node scripts/verify-demo.mjs`：77 份冻结文件 SHA256 通过；`git diff --check` 通过。未暂存、提交或推送。

## 仍有的限制

第 3 轮对平光、少量投影和重复树群给出 advice：光照范围约 0.27 stops、重复轮廓约 20%。这版以纸上地图的平静留白为方向，尚未由用户验收美术效果；不宣称这些美术提示全部消除。未开放按钮的图形分割提示也未通过，严格运行检查与实际禁用行为通过。

pixelcore 在本机 NVIDIA 硬件 GPU 的 composite shader 链接失败，源审阅与浏览器证据使用软件 WebGL2；没有验证其他设备或硬件 GPU 性能。正式 Phaser 只读 PNG／JSON，不依赖 pixelcore 着色器。

等级／推荐等级仍为 `null`，生产准入数值与前置主线 ID 待设计和配置；测试用门槛只在浏览器内存。中文采用系统字体，正式中文像素字体待选。地图事件还需由正式游戏连接营地和远征，并在开局处再次校验准入。本轮未进行真人导航、战斗手感、经济平衡或跨设备验收。
