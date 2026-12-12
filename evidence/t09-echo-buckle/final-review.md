# T09 返响扣最终只读审查

审查时间：2026-12-12 17:19（UTC+08:00）。分支 `feat/echo-buckle`，基线 `7b5bf436e10b1bff03429ce9c677af963bc9fbab`；所审版本为当前未提交改动。模型与思考档位继承主线程，实际配置未知。

结论：本次范围内未发现有代码证据的实质阻断项。没有修改源码、测试、STATUS 或其他工作包文件；没有提交、推送、网络请求、依赖安装、删除或再派生。写集仅本报告。

## 核对范围与依据

- `src/domain/trinkets.js`、`src/domain/save-store.js`：旧 v1 缺字段按未拥有处理，读取不写回；可选库存／槽位严格校验。制作、强化及装备返回副本，由现有 `GameSession.commit` 经单键保存成功后采用，正常拒绝和重复装备在 UI 预检查处处理。成本、+1 上限和材料不足边界符合 T09。
- `src/domain/expedition.js` 既有接口：出征复制角色配置，存档校验要求本趟与角色配置一致；所有饰物配置事务只接受无远征的营地档。新接口与此约束一致。
- `src/main.js`、`index.html`、`styles.css`：制作／强化不自动装备，一槽可卸下；成本与持有量遵守素材发现遮挡；出征 HUD 使用本趟角色配置；按钮与领域锁定一致。
- `src/scenes/expedition-scene.js`：仅刀／弓基础动作显式标记基础来源；反射伤害不带该标记。招架 ID 去重，120 tick 到期不包含，按命中时刻判断，满专注也消费窗口，攻击 ID 防止后续新招架重复领同次攻击。重建场景／复起清除临时状态。
- 击杀事务：普通敌人和首领均先将候选返还写入同次资源快照，持久化成功后才采用敌人、本地专注和窗口状态；失败不消费窗口或采用死亡。非击杀命中遵循既有入口恢复规则。
- 对照 `docs/design/PROGRESSION_DESIGN.md` 的 T09 和两份新规则／场景测试，核对了反弹、仅破盾、满值消费、多目标去重、成功带出配方及失败写入边界。

## 实际验证与版本

未重跑已通过的规则、场景或浏览器套件；主线程负责最终整合门禁。本次执行只读 Git diff／相关行读取、`git diff --check -- src/domain/save-store.js src/main.js src/scenes/expedition-scene.js index.html styles.css`（退出 0），以及通过 `node --input-type=module` 比较 SHA256 账本。

| 既有账本 | 当前相关文件核对 | 既有结果（非本审查重跑） |
|---|---|---|
| `rules/verification.json` | 13/14 一致；仅 package.json 后续增加浏览器脚本入口 | 69 通过、0 失败；直接 node 测试命令未变 |
| `combat/verification.json` | 15/15 一致 | 30 通过、0 失败 |
| `workshop/acceptance.json` | 8/8 一致 | 7 组通过、浏览器错误 0 |

`package.json` 的差异仅为将两份新饰物浏览器脚本加入 `test:formal-app` 及新增 `test:trinkets`；锁文件、规则源码及测试一致。旧规则账本不能被描述成全文件完全一致，应由主线程最终集成记录当前 package 指纹。另已核对 `formal-run.json` 与 `formal.txt`：2026-12-12 17:13:32–17:13:33 +08:00，`npm run test:formal` 退出 0，192 通过、0 失败。

关键所审 SHA256：

```text
src/domain/trinkets.js         31f6f750007b29ca5c22c537a4ad1decfa7ed79171216c3a24c3a8258231970f
src/domain/save-store.js       fd2707384618c5b204c13722d8ef5554d8daf9447f147f62b574d723bf4ce465
src/scenes/expedition-scene.js e78ec4cacf80d97b2854ef9165c712b7b9165cb893730dc4c7db431f4ef63e25
src/main.js                    2989503b1c090580267ec77bce790b8dc0bb9e997f72dccecdc02b31e7cb7972
```

## 未解范围

无代码阻断项。最终整套浏览器／Phaser 集成以主线程本轮实际输出为准。本报告未独立操作画面、重跑战斗路线或证明真人／手柄体验；F08／F18 整体与其他角色／饰物内容不在此审查完成声明内。
