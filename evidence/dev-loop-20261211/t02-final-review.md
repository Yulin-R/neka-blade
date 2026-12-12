# T02 独立最终规则审查（2026-12-11）

审查范围：`src/domain/progression.js`、`src/domain/expedition.js`、`src/domain/save-store.js` 及根目录对应测试，对照 `GDD.md` 与 `docs/design/PROGRESSION_DESIGN.md` 第 9 节及 P01–P12。只修改本报告，未修改实现或测试；主代理正在并发集成，以下为本次读取与复现时的状态。

## 验证

- 独立运行 `npm run test:formal`：46 项通过，0 失败。
- 核对经验只在终局结算、四点天赋预算、抽取锁定、唯一材料槽、复起与中断恢复、旧 Demo 键隔离、失败写入保护和合法转移存读测试。
- 另用 Node 模块脚本执行下列两条完整合法状态链，均可复现。

## 发现

### P2：首领仍存活时领域 API 接受核心生成与拾取

位置：`src/domain/expedition.js:49` 的 `dropIsInRoom`，以及 `recordDropSpawn` / `recordDropPickup`（55、68 行）。

复现：普通新档出征 → 三次 `recordRoomClear` / `resolveRoomReward({kind:'upgrade'})` / `advanceRoom` → `chooseCheckpoint('continue')`，此时 phase 为 `boss`，未执行 `defeatBoss`。随后 `recordDropSpawn(save, 'boss/guardian/core')` 与 `recordDropPickup` 均返回 `ok: true`，本趟核心数量变为 1。

预期：成长专题 2.2 和 9.3 要求死亡掉落、首领击败后的安全拾取阶段；`defeatBoss` 已有 `boss-loot` 阶段，但共享槽判定同时接受 `boss`。正式场景若误提前发事件，领域与存档校验均不会阻止永久发现／账本提早取得。

建议：首领槽仅在 `boss-loot` 可领取；生成统一由 `defeatBoss` 完成或仅允许该阶段；存档校验拒绝 `boss` 阶段已生成／领取的首领槽。增加首领存活时调用和伪造快照的回归测试。

### P2：史诗替代铁屑进入账本但未记录素材发现

位置：`src/domain/expedition.js:152`，`resolveRoomReward` 的史诗升级替代分支。

复现：全新档不拾取任何怪物材料；R1 清房后以固定随机 `()=>0.999` 准备候选并选择史诗刀；进入 R2 清房后选择 `upgrade`，得到 `pendingMaterials.ironScrap === 1`，但 `profile.discoveredMaterials` 仍为 `[]`。

预期：专题 2.1 要求“实际取得时保存永久发现记录”，且材料归零或失败后仍保持发现。该替代分支已是明确领取了铁屑，而非候选预览。若刻意只把怪物拾取作为发现来源，应先在设计中明确定义该例外；更一致的行为是在领取替代铁屑时记录首次发现。

建议：补上替代铁屑的发现记录，并验证普通／高难失败后数量风险不受影响，发现仍保留。

## 后续边界

目前未发现经验、点数、制作扣料、唯一领取和已覆盖存档失败路径的新增确定性错误。先前关于独立 `recordWeaponPickup` 可提前发现武器的疑虑已因该导出移除而失效，不列为未解决问题。

此审查不代表 F15–F19 完整验收：史诗真实主动、四阶段分对象伤害、天赋战斗触发、营地／NPC／图鉴／准入 UI、实际掉落拾取、Phaser 三房与首领接入、效率与真人乐趣均属于 T03 后续验证。

## 主线程修复复核（2026-12-11）

- 首领掉落判定已收紧为仅 `boss-loot` 阶段；`boss` 阶段的生成与拾取均被拒绝，存档校验也拒绝首领存活但核心槽已生成的快照。
- 史诗升阶替代铁屑现在在领取时登记 `ironScrap` 首次发现；普通失败仍损失数量但永久发现保留。
- 回归：`npm run test:formal` 48/48 通过；新增用例覆盖活首领提前掉落、伪造存档拒绝及替代铁屑发现／失败保留。
