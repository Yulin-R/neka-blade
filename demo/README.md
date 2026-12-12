# Canvas Demo 0.5.1 · 冻结参考

此目录在 2026-12-09 本地整理版本上合入远端 `main` 的 0.5.1，包括刺剑、战锤、武器下拉选择和收藏掉落概率；本地表现改进继续保留。合并前的本地状态保存在提交 `4c1f715`，远端 `demo` 分支保留原代码提交 `452fafe`。它是正式版的规则、操作、素材与回归参考；正式设计入口为 [GDD](../GDD.md)，实施顺序见 [Phaser 迁移说明](../docs/PHASER_MIGRATION.md)。

## 启动

在仓库根目录执行 `npm run start:demo`，或双击本目录的 `启动试玩.cmd`。也可在本目录独立运行：

```powershell
node server.mjs
```

浏览器访问 `http://127.0.0.1:4173/`。服务器以本目录为网站根目录，保留原 URL 和 localStorage 存档键；不会改为 `/demo/` 子路径。不要直接双击 index.html。需要其他端口时：

```powershell
$env:PORT = '4183'
node server.mjs
```

不同端口使用独立的浏览器存档。默认开发调试仍在 [src/debug.js](src/debug.js) 开启；URL 加 `?debug=0` 进入普通规则。完整操作与结算规则见 [Demo 指南](docs/README.md)。

## 测试

在仓库根目录执行一次 `npm ci` 安装原有开发依赖，然后执行：

```powershell
npm run verify:demo
npm test
npm run test:browser
npm run test:animation
npm run test:expedition
npm run test:rapier
npm run test:hammer
npm run test:drop-chances
```

浏览器脚本固定连接 4173，需保持服务器运行并准备好 Playwright 使用的 Chrome。专项脚本从本目录运行，例如 `node tests/camp-browser.mjs`；输出位于本目录的 `evidence/`，由 Git 忽略。

也可以只复制整个 `demo/` 到独立位置：游戏本身无需依赖；逻辑测试直接 `npm test`，浏览器测试先 `npm ci`。不需要仓库根目录的源码或配置。

## 参考边界

- `src/`：15 个原版模块；`tests/`：31 个回归与路线脚本。
- `assets/`：实际运行的四张 Kenney CC0 图片和原始许可；研究下载和参考游戏截图不随目录发布。
- `SNAPSHOT.json`：本地与远端合并来源、上次快照来源、原始基准哈希和当前冻结文件的 SHA256。
- `docs/` 与 `archive/`：Demo 专题、原始试玩、灰盒、历史验收及开发日志的冻结副本；2026-12-10 新增 15 项，原 62 项快照记录保持。旧源目录和根启动器已集中到仓库根 `待删除-2026-12-10/`，由用户整体处理；当前状态见 [根 STATUS](../STATUS.md)。
- [武器数据汇总（5.1版）](assets/武器介绍/武器数据汇总（5.1版）.md)：按用户要求移入的最新数值参考原件，已纳入快照校验。其来源工作副本参数与本目录运行代码存在差异，预期攻击力尚未实装；正式采用口径与用户确认规则见 [武器专题](../docs/design/WEAPON_BALANCE.md)。
- 仓库 `.gitattributes` 对 demo 保留原始字节，避免 Windows／Linux 自动换行转换使快照校验失效。
- 本次仅同步远端 `main` 的既有功能；快照已重新计算。服务脚本保留 `PORT` 环境变量和默认 4173，并接入 `--open` 与端口占用提示。

后续正式版在仓库根目录建立自己的 `src/` 与测试；移植时复制或拆出所需规则，正式代码不跨目录导入 Demo 模块。Demo 用于对照，不继续承载新功能；必要修复应注明原因并重新验证快照。历史设计保留在 [archive/](archive/README.md)，专题与验收集中在 [Demo 文档](docs/README.md)，用户已提交的 [PLAYTEST 原始记录](docs/PLAYTEST.md) 也位于该目录。
