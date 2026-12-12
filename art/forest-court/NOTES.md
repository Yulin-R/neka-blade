Handed over at min 607 of 45 (1348 %), OVER BUDGET. Open: none.

# 森之王庭地图素材与低位林隙光照 · 交付记录

2026-12-11。48个32×32地形、24个透明物件、3张1024×576背景；另含地形/物件/角色法线图、烘焙备用图、Tiled样例房间及其场景阴影、Phaser预览。

- 用户指出先前光源位置过高后，按Pixelcore `references/light.md` §21–22复核：低仰角暖主光从左上树冠下方进入，向右下投射；Phaser加入法线自阴影、低位宽锥形光、柔光束和地面阴影。对应决策记录在`DECISIONS.md`。
- 源PNG与Phaser职责现已区分：`terrain.png` / `props.png`是实时光照颜色图并配套`*-normal.png`；`*-baked.png`仅作静态渲染备用。`sample-room-shadow.png`仅适用于`sample-room.json`布局。移动英雄接收光照，但没有动态投地影。
- `node art/forest-court/verify.mjs`通过：确定性重建、资源/遮罩边界、Phaser 4.2.1 WebGL、48块与24物件、103个非空tile、法线贴图、光照/白模切换、走跳及连续三级平台样例路线、桌面与390px布局；浏览器错误0。
- 更新后的22项交付包逐项与源码及解压件SHA256一致；大小262680字节，SHA256 `10cc80397bdca844e3b43875daeb52e1ac7436c6a4b79ff77a8eb1e86995e87c`。最终包在8860端口启动，并用`COURT_URL=http://127.0.0.1:8860/phaser/ node art/forest-court/verify.mjs`全项通过。
- `npm run verify:demo`：77个冻结文件SHA256通过；`git diff --check`通过。源码Pixelcore GPU审阅在本机NVIDIA路径曾遇着色器链接/上下文丢失，使用软件WebGL完成严格捕获；未作跨GPU性能结论。真人审美、其它GPU/Phaser版本及完整三房战斗未验。
- Pixelcore round7的play光照跨度2.23 stops、ambient share21%、51色，四个命名材质区域通过。保留约11.2%平静天空、模块轮廓重复与复制对象的建议项。计时沿用原起点，跨轮次续作期间没有重置；最终handover确实为607/45分钟，Open none。
- 只更新本素材目录、对应evidence和STATUS中的森之王庭条目；保留其他并发改动。未暂存、未提交、未推送。首版构图与亮度仍待用户审美确认。

最终 Phaser 截图与验收报告见`../../evidence/forest-court-20261210/`；使用说明见本目录`README.md`。
