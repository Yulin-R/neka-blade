# 浪客 V11 小尺寸视线研究

V11 是按横版实机玩家视角生成的四视图造型研究。它沿用 V10 的后掠靛蓝兜帽、象牙半面罩、铜橘双尾披肩与青绿色罗盘扣，并分别展示持刀、拉弓和背面视图。

在约 40×53px 的实际游戏尺度下，V10 的兜帽和双尾披肩已能清楚区分浪客与森林背景。V11 最有用的部分是眼缝朝前的横向形状：原来的 3×2px 亮点略像一颗方形指示灯，因此运行时只将它向前延伸 1 个原生像素，形成 4×2px 短眼缝。面罩、头部轮廓、角色锚点与动作姿态保持不变。

V11 的更宽披风和大肩甲会挤压腿部与动作剪影，跨胸带和大腰包也会给小尺寸躯干增加杂线，因此没有移植。生成图里的软阴影、渐变与纹理同样不进入 13 色硬边像素绘制；正式角色仍由 `src/presentation/wanderer-pixels.js` 与 Phaser Graphics 逐帧绘制，V11 仅作为方向参考。

![V11 浪客四视图造型研究](wanderer-v11-silhouette-study.png)

生成提示词：[wanderer-v11-silhouette-study.prompt.txt](wanderer-v11-silhouette-study.prompt.txt)。

当前验证覆盖 4×2px 眼缝像素、V10 轮廓范围和颜色数；正式 Chrome 验收通过 17 个场景、浏览器错误为 0，并目视检查了[1280×720 远征原图](../../evidence/expedition-layout-20261218/expedition-enemies.png)与[眼部近景](../../evidence/expedition-layout-20261218/wanderer-idle-4x.png)。此图不作为透明逐帧图集，也不证明完整美术签收。
