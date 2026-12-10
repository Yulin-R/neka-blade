# 角色参考图 · 第三版视觉提案

当前版本在 [revision3/](revision3/index.html)。用户否决前两版后，本版重新查阅《Soul’s Remnant》官方实机，采用小尺寸轮廓、暗面部、少量亮眼与有限色块；穿搭保留本项目的原创设计。

- [打开预览：三人总览、星术师三视图、1×／3×／6×切换](revision3/index.html)
- [三人总览 PNG](revision3/lineup.png) · [可编辑 SVG](revision3/lineup.svg)
- [星术师三视图 PNG](revision3/mystic-views.png) · [可编辑 SVG](revision3/mystic-views.svg)
- [三人原生尺寸](revision3/native-scale.png) · [星术师三视角原生尺寸](revision3/mystic-native.png)

| 角色 | 当前穿搭方向 | 实际轮廓 | 实际色数 |
|---|---|---|---|
| 浪客 | 开放式钢蓝轻盔、局部肩胸甲、蓝调机能兜帽、双飘带、斜挎小包 | 41×47px | 15 |
| 林卫 | 藤纤维编织布甲、加宽头环、苔绿户外外套、枝杈饰件、模块腰挂 | 33×51px | 16 |
| 星术师 | 兽耳短羽织、宽袖、非对称腰封、短尾与星符 | 正面 50×53px；侧面 29×54px；背面 38×53px | 15／12／11 |

每个视角独立绘制在 72×72px 单元内。图板里的主角色为 6× 整数放大，底部保留 1×；HTML 预览不随窄屏压缩图板，改用横向滚动。PNG 由当前 SVG 导出，不依赖网络或引擎即可查看。

三人的性别、年龄、种族和最终服装尚未定稿；兽耳是造型提案。武器仍来自共享池，本轮没有修改角色规则、游戏代码或 Phaser 探针。当前只有静态参考，没有动画、战斗可读性或成品资源验收。

## 制作与验证

Pixelcore 的 createFigure 将原创多边形栅格化为整数矩形像素簇，再输出 SVG；未嵌入原游戏截图。完整数字规格与来源见 [DECISIONS.md](revision3/DECISIONS.md)。生成器读取本机全局 Pixelcore 技能；查看成图与预览不需要该技能。

仓库根运行：

~~~powershell
node docs/design/character-references-20261210/revision3/verify.mjs
~~~

验证需要现有 Playwright 和本机 Chrome：重复生成检查字节一致；核对视角差异、背面无眼、整数边界与色数；检查两组原生图在 1×／3×／6×下的显示尺寸；导出四张 PNG 并复核重复截图哈希；检查桌面与窄屏加载。机器证据在本地 evidence/character-reference-revision3-20261210/acceptance.json，图形统计见 [verification.json](revision3/verification.json)。软件检查不代表用户已经接受画风。

## 旧版保留

上级目录中的 [lineup.png](lineup.png)、[wanderer.png](wanderer.png)、[warden.png](warden.png)、[mystic.png](mystic.png) 属于被替代的旧稿，保留用于对照，不再作为当前入口。研究截图和早期过程留在本地 evidence/pixelcore-characters-20261210/。
