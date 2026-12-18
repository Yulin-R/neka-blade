# 洛恩·守卫参考资产

本目录保存洛恩（`warden`）的角色、动作和职业道具参考，作为正式 Phaser 模型与动画的美术依据，并供资产展示和后续美术审阅使用。

## 资产清单

| 文件 | 用途 | 状态 |
| --- | --- | --- |
| `warden-npc-front-v2.png` | 正面全身角色设定，展示紧凑比例、巡守披肩、分片外套、卷图、图筒和旅行杖 | 采用的角色设计参考 |
| `warden-npc-animation-sheet-v1.png` | 六个动作关键姿态：查图、停笔、转头、收图抬身、指路、回到查图 | 动作参考 |
| `warden-props-sheet-v1.png` | 折叠地图、桌面路线图、地图筒、旅行杖和书写笔 | 道具参考 |
| `warden-npc-front-v2.prompt.txt`、`warden-npc-animation-sheet-v1.prompt.txt`、`warden-props-sheet-v1.prompt.txt` | 采用资产对应的逐图提示词 | 生成记录 |
| `gallery-assets.json` | 独立资产索引 | 资产元数据 |

`warden-npc-front-v1.png` 是比例迭代草稿：首次生成的腿部偏长，因此未选入资产索引；后续模型与动画按 v2 设定制作。

## 角色与动作约束

- 依据 `docs/design/CAMP_DESIGN.md` 和 `docs/design/CHARACTER_ANIMATION_DESIGN.md`：洛恩偏高瘦但保持紧凑比例，短硬肩、非对称巡守披肩、分片外套；地图、腰侧图筒与旅行杖共同说明职业。
- Phaser 原生角色按正式 Camp 的代码绘制路径制作；本目录生成图仅作美术参考，不直接作为游戏贴图或图集。
- 动作保持非战斗性质：低头查线与暂停、面向回应、收图抬身、指路、复位；E 开窗、服务、出征及路线解锁仍只由既有交互逻辑决定。
- 小手贴近地图／笔／手杖；短腿、厚实鞋靴和清楚衣摆块面与项目 NPC 紧凑比例一致。
- 使用高对比海军蓝、炭黑、冷灰和羊皮纸色，少量铜金／青色点缀；避免墨绿色主调。

正式营地已通过 `src/presentation/camp-npc-art.js` 的 Phaser 4.2.1 WebGL Graphics 绘制洛恩，并用 `getNpcAnimationPose()` 驱动待机查图、迎接转向、服务指路与复位。动画测试和正式营地画布状态检查通过；逐帧精灵与真人观感评审仍待完成。
