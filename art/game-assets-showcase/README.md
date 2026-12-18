# 游戏资产总览

独立的 NEKA-BLADE 资产浏览页，入口为 `/asset-showcase/`。布洛、弥露、岚枝、洛恩四个 NPC 专页共用档案员动作页的预览、四态控制、播放速度、自动轮播和参考图布局，并直接调用正式 Phaser 角色动画代码。旧入口 `/archivist-showcase/` 会打开弥露专页。其余栏目展示角色与武器、森之王庭、世界地图和 UI 规格。

登记新资产时，在对应分组的 `assets` 数组中添加：

- `title`、`path`、`alt`、`status`
- 可选的 `note`、`source`（SVG 等源稿）、`prompt`（生成提示词）

新增文件须同时加入根目录 `server.mjs` 的静态资源白名单，否则浏览器无法读取。参考插画作为审阅资产展示，不会因此自动接入正式运行时。带 `npc` 查询参数可直接打开对应角色页，例如 `?npc=bulo`、`?npc=miru`、`?npc=lanzhi` 或 `?npc=loren`。
