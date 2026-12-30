# 第三版：从官方实机画面重新校准

- **Deliverable:** character — 原创角色方向总览和星术师三个独立绘制视角，交付 SVG、PNG 与可切换整数倍率的 HTML。
- **Budget:** 沿用本任务，不重开计时、不因计时等待。
- **Anchor:** none — 官方截图仅用于识别风格特征，不取样、描摹或复用角色图像。
- **Input:** 用户明确否决前两版，要求自行网上查阅 Soul’s Remnant；本轮不使用用户附件。依据为 Steam 商店的 Plains 1、Forest 1 实机截图；角色身份与色族来自本项目 GDD。
- **Frame:** 每名角色用 72×72 原生像素空间构造；轮廓高 47–54px。主图以整数 6×展示，HTML 对三人正面与星术师三视角分别提供 1×、3×、6×入口。小尺寸来自本次参考方向，取代先前大尺寸人偶规格。
- **Views:** 总览三名角色；星术师分别绘制正面、侧面、背面，不对通用人偶作机械旋转。
- **Cells:** 每个视角为独立原创几何组合；上级目录旧稿不覆盖。新 SVG 保留全部整数矩形，不含嵌入位图；四张 PNG 从当前 SVG 直接导出。
- **Parts:** 用 Pixelcore createFigure 的 poly/capsule/ellipse 与统一轮廓构造。黑色面部开口、两点亮眼、少量脚和手、紧凑衣摆。浪客采用蓝色机能兜帽、淡金飘带、斜挎包；林卫采用苔绿户外廓形、枝杈饰件、模块腰挂；星术师采用兽耳、短羽织和服、非对称腰封、星符。服装是视觉提案，兽耳不等于已确认种族。
- **Headgear adjustment (2026-12-10):** 用户要求浪客增加轻甲头盔、林卫头环覆盖范围加大。浪客在蓝色兜帽外增加开放式钢蓝轻盔，以 3 个金属色构成拱顶、额沿与短护颊；保留双眼开口。林卫把额带扩到约 22px 宽、5px 高并包到两侧，保留右侧枝杈。身体、配件与星术师不调整；沿用 72×72 单元和整数倍率，记录修改前图作精准范围比较。
- **Armor adjustment (2026-12-10):** 用户要求浪客增加覆盖较少的轻甲；林卫增加布甲，并已确认材料为树枝／藤纤维编织。浪客只加单侧约 9×6px 肩甲与约 7×6px 局部胸片，沿用头盔的钢蓝三色；躯干大部分保留蓝布、原背带和腰包。林卫加约 16×10px 的藤纤维编织胸衬，3 色藤褐织带交错，腰带压住下缘，保持柔软布甲轮廓。只改肩胸区域，头盔、头环、四肢和星术师保持；本地 evidence/character-armor-20261210/before 保存修改前图。允许写集为本目录、上级 README、本地 STATUS 快照（完成后归档至被忽略的 evidence/）和本地 evidence；仅使用已有 Node／Playwright／Pixelcore，不安装依赖，不下载，不提交或推送。
- **Palette:** 每名角色 10–16 个实际颜色；每块布料以 2–3 个相邻色形成连贯像素簇，脸部比衣服明显更暗，眼睛单独的高对比亮色；没有写实皮肤、鼻梁、金属反射带。
- **Light:** figure kit 的形体层次仅用于像素簇；本次按明确选定的有限色块作静态审美核对。
- **Loops:** none: still。未交付或声称验证动画。
- **QA:** 独立检查每个视角；本机浏览器中看 1×、3×、6×；坐标与放大倍率均为整数；生成结果无丢失矩形、无位图、重复生成字节一致。工具校验不代表用户审美验收。
- **Verification:** 仓库根运行 node docs/design/character-references-20261210/revision3/verify.mjs。Chrome 154.0.8037.98、Node v24.18.1、DPR 1；1360×1000 与 390×844 视口。重复生成 SVG 一致，重复导出 PNG 一致，页面错误 0。图板文字有字体抗锯齿，因此整张 PNG 的色数高于角色自身的 11–15 色；角色色数以整数矩形源统计为准。
- **Sources:** https://store.steampowered.com/app/3451980/Souls_Remnant/ ; https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/3451980/f1c48df20e123411db6b100eae97d45981c13fbd/ss_f1c48df20e123411db6b100eae97d45981c13fbd.1920x1080.jpg?t=1759592025 ; https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/3451980/55be768020cf627881ef09063d60dccba4e73e67/ss_55be768020cf627881ef09063d60dccba4e73e67.1920x1080.jpg?t=1759592025
