# 森之王庭 · Phaser 地图素材 v0.1

原创横版森林遗迹素材。32×32原生像素网格、树冠林隙透下的暖色斜光、青绿草土、藤根木台与浅色王庭遗迹。美术由本目录的Pixelcore程序化形状、表面与材质生成，没有外部图片取样。`terrain.png`与`props.png`是未烘焙光照的颜色贴图，配套法线图供Phaser二维光照使用；同时提供静态烘焙版本，供不支持法线光照的项目使用。

本包是第一地区的素材与拼装样例，三房战斗、首领、生成器和正式地图仍需另验。森之王庭作为本次地区名使用，不改写原六层顺序。

## 可直接使用的文件

| 文件 | 规格与用途 |
|---|---|
| assets/terrain.png + terrain-normal.png | 256×192颜色贴图与对应法线贴图；8列×6行，共48个32×32地形块；margin=0、spacing=0 |
| assets/terrain-baked.png | 同一地形图集的静态光照版本；无动态光照时使用，不要再叠加同一套灯光 |
| assets/tile-names.json | 可读名称 → 从0开始的图块编号 |
| assets/forest-court.tsj | Tiled外部tileset；实体/单向标记与图块名 |
| assets/props.png + props-normal.png + props.json | 1024×768颜色图集、对应法线图集与Phaser JSON Hash，24个命名物件；不裁切、不旋转，至少2px透明边距 |
| assets/props-baked.png | 同一物件图集的静态光照版本 |
| assets/background-sky.png | 1024×576不透明天空 |
| assets/background-far.png / background-mid.png | 1024×576透明远林/中景；建议视差0.22 / 0.5；静态着色，不接收Phaser动态灯光 |
| assets/sample-room.json + sample-room-shadow.png | Tiled JSON样例（32×18格，Solid / OneWay / Props三层）及仅适用于此房间布局的柔边地面阴影遮罩 |
| assets/manifest.json | 文件、尺寸、调色板、锚点、碰撞与阴影重建提示 |
| assets/reference-hero.png + reference-hero-normal.png | 本项目既有浪客静态造型及平面法线图，用于比例和光照预览 |

颜色贴图使用0或255硬边透明；`sample-room-shadow.png`是唯一柔边例外，alpha最高77，用于轻柔地压暗地面。1美术像素=1纹理像素。图块编号从0开始，Tiled地图GID从1开始、0代表空格。Phaser动态二维数组的空格使用-1，不能把Tiled GID直接当数组索引。

## Phaser加载

已在仓库锁定的Phaser 4.2.1 / WebGL中实跑。完整灯光、法线图加载及光束遮罩代码见`phaser/preview.js`。把`assets/`放到目标项目静态资源目录即可；运行时不依赖Pixelcore。

仓库保留assets/、phaser/示例、本地预览server.mjs、本说明和preview.png；生成的forest-court-phaser.zip仅作为本地导出，不随Git分发。在已有Phaser依赖的项目中，运行`node server.mjs`，打开终端打印的`/phaser/`地址即可预览。服务器从所在目录向上查找已安装的Phaser；可用环境变量PX_PORT更换默认8858端口。直接接入游戏时只需assets/。

交付包中的`preview.png`为当前Phaser实景截图；可操作的二维光照样例位于`/phaser/`。在源目录运行`build.mjs`会生成静态拼装预览；真实运行截图由`verify.mjs`保存到evidence目录。

~~~js
preload() {
  this.load.image({ key: 'court-terrain', url: 'assets/terrain.png', normalMap: 'assets/terrain-normal.png' });
  this.load.atlas({ key: 'court-props', textureURL: 'assets/props.png', normalMap: 'assets/props-normal.png', atlasURL: 'assets/props.json' });
  this.load.image({ key: 'court-shadow', url: 'assets/sample-room-shadow.png' });
  this.load.tilemapTiledJSON('court-room', 'assets/sample-room.json');
  for (const kind of ['sky', 'far', 'mid']) {
    this.load.image('court-' + kind, 'assets/background-' + kind + '.png');
  }
}

create() {
  this.lights.enable().setAmbientColor(0xe8eedf);
  for (const [x, y] of [[82, 190], [255, 200], [452, 204]]) {
    this.lights.addConeLight(x, y, 760, 0xffe8bc, 0.15, Math.PI / 4, Math.PI / 10, Math.PI / 2.6, 28);
  }
  // 光束遮罩的创建与摆放见 phaser/preview.js。
  for (const [i, kind] of ['sky', 'far', 'mid'].entries()) {
    this.add.image(0, 0, 'court-' + kind).setOrigin(0)
      .setDepth(-30 + i * 10).setScrollFactor([0, 0.22, 0.5][i]);
  }
  const map = this.make.tilemap({ key: 'court-room' });
  const tileset = map.addTilesetImage('forest-court', 'court-terrain', 32, 32, 0, 0);
  const ground = map.createLayer('Solid', tileset, 0, 0);
  const platforms = map.createLayer('OneWay', tileset, 0, 0);
  for (const layer of [ground, platforms]) {
    layer.setDepth(10);
    layer.lighting = true;
    layer.selfShadow = { enabled: true, penumbra: 0.22, diffuseFlatThreshold: 0.32 };
  }
  this.add.image(0, 0, 'court-shadow').setOrigin(0).setDepth(11);
  ground.setCollisionByExclusion([-1]);
  platforms.forEachTile(tile => {
    if (tile.index >= 0) tile.setCollision(false, false, true, false);
  });
  for (const obj of map.getObjectLayer('Props').objects) {
    const behind = /court-arch|root-tree|column|banner/.test(obj.name);
    this.add.image(obj.x, obj.y, 'court-props', obj.name).setOrigin(0.5, 1)
      .setDepth(behind ? 5 : 15).setLighting(true).setSelfShadow(true, 0.22, 0.32);
  }
  // 为游戏的角色Body分别添加ground与platforms碰撞。
}
~~~

样例主光从画面左上方偏低的林隙进入，沿右下方向照射；Phaser中是位于`y≈190–204`的三盏宽锥形光源，光束位于地形之上、角色之后。物件和地形用实时法线光照与自阴影；`sample-room-shadow.png`只保存静态大物件投到这个样例房间地表上的柔影。换地图布局后应重建或移除该遮罩。移动角色当前接收光照并产生自身明暗，不会动态向地面投影。此布光取向与Pixelcore本机 `references/light.md` §21（低仰角主光与投影）及§22（跨平面静态投影）相符。

平滑光束遮罩由示例代码生成；把`makeSunShafts`一并接入可复用该效果。背景保持独立着色，不受局部灯光影响。项目若不启用法线光照，可将`terrain-baked.png`、`props-baked.png`作为整组静态贴图使用。不要同时把烘焙图和实时光照叠加，否则会重复变亮/变暗。

Phaser配置使用pixelArt:true、antialias:false、roundPixels:true；显示和摄像机使用整数像素。预览保持1024×576原生尺寸，小窗口允许画面区域内横向滚动，避免小数倍率压缩。图集按nearest采样制作；若改线性采样或小数缩放，需要额外挤出图集边缘并重新验收。

## 拼装约定

- 草土包含顶沿变体、外角、内角、土体、带根土体、侧边和底边。石台包含顶沿/外角/内角/填充/底边/刻印；苔边可混排。根木包含左右端、2个中段、立柱与连接。内角有8×8透明缺口；外角最多切去4px装饰轮廓，实体仍为32×32网格。
- 根木栈道使用单向层；wood-post默认无碰撞，应放装饰层。森林、拱门、藤蔓、石碑和花草默认无碰撞，不凭图片自动生成碰撞。样例的Solid与OneWay由图层职责配置碰撞，勿把装饰块放入这两层。
- 可站立面位于图块y=0。草边向下垂落，装饰和背景不得遮住落点、敌人起手或弹道。
- 物件锚点统一底部中心(0.5,1)，Props对象层记录相同坐标。样例用于换肤/碰撞检查；路线可达性和双武器战斗仍须正式白模验收。
- 地形块允许重复；植物与遗迹通过独立轮廓、方向和间距打破重复。自动镜像房间仍需另验。
- 三张背景为独立画幅，没有承诺左右无缝循环。扩成长地图时需另制背景段并检查接缝。

## 重建与检查

以下仅在完整仓库源目录运行；下载包已包含生成好的PNG，不要求安装美术工具。仓库根运行，使用已有Node24、Chrome、Playwright及本机pixelcore：

~~~powershell
node art/forest-court/build.mjs
node art/forest-court/server.mjs
# 另一个终端；http://127.0.0.1:8858/phaser/
node art/forest-court/verify.mjs
~~~

build.mjs默认从用户目录.codex/skills/pixelcore加载；可用PIXELCORE_DIR指定安装路径。美术源为art.js，示例几何为ROOM / roomTiles()。verify检查图块/图集合同、重复生成、真实Phaser加载与基本碰撞，证据在evidence/forest-court-20261210/。完整游戏回归与真人审美验收单独进行。

验收包含两次构建逐文件字节一致、48块网格与24帧边界/间距、硬边透明度和调色板、Tiled图层/GID、103个非空tile的实际渲染、落地/跳跃/单向平台，以及桌面与390px手机布局。光照检查覆盖法线贴图、低位日光入口、右下方向、光束/阴影层次与开关恢复；静态阴影只覆盖不透明地形且alpha不超过77。通过键盘实际走跳完成根木→石台→上层平台的样例路径；正式三房仍需另验。手机以画面内部滚动保留1×原生像素，本示例没有触屏操作。

Pixelcore源材质GPU审阅在本机NVIDIA路径出现着色器链接/上下文丢失；软件WebGL严格捕获通过。此限制不涉及已导出的PNG，Phaser预览的WebGL验收独立通过。该结论不代表已覆盖其它GPU、Phaser版本或完整游戏性能。

## 来源

本项目原创环境图形，使用已安装Pixelcore引擎的程序化API与MIT工具。浪客造型来自docs/design/character-references-20261210/revision3/。本包没有嵌入Phaser或Pixelcore运行时，按目标项目现有许可管理代码与依赖。
