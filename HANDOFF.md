# 项目交接文档

> 上一版是 2026-10-23 写的，里面列的阅读器、播放器、`gf2-reader.js`、`reader_index.html`、`player.html`、`gf2-text-extractor.tpl.js`、`tools/gen_player_data.js` 全部已在重构提交 `6afafbf` 中删除，那份文件清单已经失效。
>
> **本版按 0.8.0 的实际代码重写。** 全部条目都在本机游戏数据上跑过，不是照抄旧文档。

---

## 一、项目是什么

**gf2-text-extractor** —— 《少女前线2：追放》游戏文本提取器。

- 仓库：https://github.com/BeiWay1145/gf2-text-extractor
- 本地路径：`D:/Code/Reasonix_Projects/gf2-text-extractor`
- 当前版本：**0.8.0**（未发布）
- 技术栈：纯 Node.js ≥ 20，零运行时依赖；可选 Python + UnityPy（仅 `book` / `utage` 两个命令需要）

**核心价值：从游戏本地数据里抠出 wiki 上没有的文本。**

---

## 二、用户的原始需求（为什么有这个东西）

用户在做《少女前线2：追放》的 SillyTavern 角色卡（可露凯 / HK416），需要：

- 主线剧情全文
- **整备式剧情**（wiki 拿不到）
- **誓约剧情（婚纱）**（wiki 拿不到）

所以这个工具不做「给人看的 UI」，做的是「给 Agent 读的数据」。

用户原话：「剧情播放器什么的让人看的前端等功能去掉，让 agent 能读取就好」

---

## 三、当前文件清单（0.7.0 实测）

### 根目录

| 文件 | 行数 | 作用 |
|---|---|---|
| `gf2-text-extractor.js` | 160 | **CLI 主程序**：手写 argv 解析 + 命令分发（14 个命令） |
| `package.json` | — | 0.8.0，`files` 已补 `lib/` `tools/` `scripts/` `AGENTS.md` `ACCEPTANCE.md` |
| `README.md` | — | 用法与命令表 |
| `AGENTS.md` | — | **写给 AI Agent 的操作须知**（硬约束 / 表结构 / 陷阱 / 怎么验） |
| `CHANGELOG.md` | — | 版本历史，0.7.0 条目已补 |
| `ACCEPTANCE.md` | — | 十条验收清单（按实测重写，见该文件） |
| `HANDOFF.md` | — | 本文 |

### `lib/`（公共模块，13 个）

| 文件 | 行数 | 作用 |
|---|---|---|
| `protobuf.js` | 131 | `readVarint` / `parseMessage` / `decodeTable` / `parseLangPackage` |
| `fields.js` | 21 | `getTextMap` / `resolveField` / `numOf` / `fieldOf` |
| `tables.js` | 70 | **统一表目录解析层**。`tableDirCandidates` / `resolveTableFile` / `requireTableFile` / `isFlatLayout` / `loadTextMap` |
| `cli.js` | 76 | `printHelp`（从 commands-map 渲染） / `fail`（含 exitCode=1） / `warn` / `pauseIfWindows` |
| `commands-map.js` | 220 | **命令注册表，唯一来源**。`COMMANDS` / `GLOBAL_OPTIONS` / `manifest()` |
| `python.js` | 180 | Python 解释器探测：`findUnityPyPython` / `unityPyHelpMessage` |
| `find-data.js` | 20 | 向上 6 层找 `GF2_Exilium_Data/LocalCache/Data` |
| `manifest.js` | 47 | 解包缓存 `.gf2_manifest.json` |
| `assetbundle.js` | 16 | AssetBundle 解密，只 XOR 前 `0x1000*8 = 32768` 字节 |
| `plot-segment-map.js` | 81 | 剧情代号 → 段号换算（详见第五节） |
| `plot-line-classify.js` | 131 | 行分类：旁白 / 系统 / 对话；说话人启发式**已停用**（准确率 49.2%） |
| `util.js` | 19 | `ensureDir` 等小工具 |

### `lib/commands/`（12 个命令模块，14 个命令）

| 文件 | 行数 | 命令 |
|---|---|---|
| `auto.js` | 59 | `auto`（默认） |
| `story.js` | 32 | `story` |
| `roles.js` | 85 | `roles` |
| `npc.js` | 49 | `npc` |
| `timeline.js` | 103 | `timeline` |
| `scan.js` | 633 | `scan`（通用角色剧情扫描） |
| `table.js` | 24 | `table` |
| `ab.js` | 38 | `ab` |
| `utage.js` | 147 | `utage`（需 UnityPy） |
| `book.js` | 246 | `book`（需 UnityPy） |
| `export.js` | 321 | `export books \| plots` |
| `doctor.js` | 210 | `doctor`（环境自检） |
| `all.js` | 21 | `all`（串联 story + roles + npc + timeline） |

`describe` 不是独立模块，由 `lib/commands-map.js` 直接渲染。

### `lib/web/`（浏览界面，4 个文件，2,277 行）

| 文件 | 行数 | 作用 |
|---|---|---|
| `app.html` | 975 | 单文件前端：内联 CSS + 内联 script，hash 路由五页 |
| `data.js` | 784 | 数据层：产物目录 + 游戏 Table 聚合（19.3 万行剧情 / 3,311 段 / 51.8 万条文本） |
| `server.js` | 464 | 零依赖 http 服务，九个 API + `/api/file` 白名单读 |
| `daemon.js` | 54 | 后台守护：父进程 spawn 后立刻返回，它打 `GF2_WEB_READY <json>` 回执 |

### 其他

| 文件 | 行数 | 作用 |
|---|---|---|
| `test/acceptance.js` | 131 | 验收脚本，`npm test` 即跑它 |
| `test/character-scan.js` | 247 | 通用角色扫描器验收：13 项单测 + 5 组端到端（需 `--data`） |
| `test/klukai-scan.js` | 43 | 旧入口薄壳，转发给 `scan.run`，默认角色名「可露凯」 |
| `scripts/build-sea.js` | 41 | SEA 打包（`npm run build:sea`） |
| `tools/book_extract.py` | 110 | .book 提取参考实现 |
| `tools/utage_extract.py` | 88 | Utage 提取参考实现 |
| `tools/extract_audio.js` | 73 | 音频提取 |
| `tools/extract_avatars.py` | 77 | 立绘提取 |
| `reports/` | — | 扫描历史产物，无代码引用（272 KB），可当基线数据看 |

> `tools/*` 目前**没有任何 JS 代码 require 它们**。`book` 与 `utage` 用的是各自文件里内嵌的 Python 字符串。`tools/` 保留是给手工调用与参考用。

---

## 四、0.7.0 修了什么

### 已解决（旧版「已知问题」五条）

| # | 旧问题 | 现状 |
|---|---|---|
| 1 | 根目录 4 个 `tools_*` 与 `tools/` 重复 | ✅ 已删（提交 `c95eb8e`） |
| 2 | 主程序 93.7 KB 单文件 | ✅ 已拆成 `lib/`，主程序只剩 111 行 |
| 3 | 播放器与阅读器耦合 | ✅ 前端整体删除（提交 `6afafbf`） |
| 4 | Python 工具无依赖检查 | ✅ 已加：缺 UnityPy 时给中文提示并 exit 1，不再喷 traceback |
| 5 | 无测试 | ✅ `test/acceptance.js`，`npm test` |

### 0.8.0 新增（为 Agent 与通用化）

1. **`scan` 通用角色扫描器**：不再写死「可露凯」。任意角色名或 gunId 都能扫，判定主演 / 客串 / 待复核并给依据。实测可露凯 341 命中，全量扫描 2.8 秒。
2. **`web` 本地浏览界面**：九个 API + 单页前端，角色卡 / 剧情阅读 / 51.8 万条全文检索 / 统计。
3. **`doctor` 环境自检** `doctor` + **`describe` 命令清单 JSON**：Agent 不用 parse 帮助文本。
4. **`lib/python.js`**：修掉「装了 UnityPy 却报没装」（PATH 上的 python 未必是装了 UnityPy 的那个）。`book` / `utage` 因此首次在本机实测通过（21 本 1,527 行）。
5. **`lib/commands-map.js`**：命令清单成为唯一来源，帮助文本与 `describe` 都从它渲染。
6. **`AGENTS.md`**：给 Agent 的操作须知。

### 0.7.0 新修的七条

1. **npm 包缺 `lib/` `tools/`**：`files` 字段原来只列 5 个文件，装完包任何命令都会因 `require('./lib/...')` 崩。现在 `npm pack` 出 31 个文件。
2. **「扁平布局」是假的**：13 处写死 `path.join(data,'Table')`。现在全部走 `lib/tables.js` 的 `resolveTableFile`。
3. **错误路径退出码全是 0**：现在 `fail()` 统一置 `process.exitCode = 1`。
4. **`timeline` 硬编码 64 条 gunId 表**：改为读 `GunData.bytes`（68 条）。自机判定从 59 修正为 62。
5. **`export --readable` 目录不存在直接 ENOENT**：现在自动 `mkdirSync({recursive:true})`。
6. **`pauseIfWindows` 在非 TTY 环境挂住**：现在判断 `process.stdin.isTTY` 与 `CI` / `NO_PAUSE`。
7. **`book` / `utage` 喷 Python traceback**：子进程加了 `stdio:['ignore','pipe','ignore']`。

### 已知仍未解决

- **逐句说话人拿不到**（`AvgContentData` 没有 speaker 字段）。见第六节。
- **活动 / 好感 / 皮肤 / 演练剧情拿不到章节名**（`AvgPlotData.f6` 在这些系列里全空）。见 `ACCEPTANCE.md` 第三节。
- `lib/commands/export.js` 的 `KNOWN_TITLES` 仍是硬编码两项（`1400101`、`800101`），因为这两段不在 `AvgPlotData` 里，没有别的地方能拿到标题。

---

## 五、剧情段号换算（最容易踩的一处）

在 `lib/plot-segment-map.js`：

| 代号前缀 | 系列 | 段号首位 |
|---|---|---|
| M / MA / D / SA / AA | 主线 | 1 |
| A | 活动 | 2 |
| P / F | 皮肤 | 3（撞号，返回 ambiguous） |
| T | 好感 | 5 |
| E / EA | 演练 | 6 |

换算方式：代号去掉首字母 → 补齐 6 位 → 前缀系列数字。例：`T01001` → `501001`、`M23018` → `123018`、`E17002` → `617002`。

**绝对不能做「1–9 全前缀兜底」。** `T01001` 的数字部分 `01001`，在 101001 / 501001 / 601001 / 701001 / 801001 里对应五段完全不同的剧情。猜前缀会静默取到错的东西。

---

## 六、说话人标注的边界（重要）

`AvgContentData` 与 `Avg3dContentData` 每行**只有三个字段**：

- `f1` = 行 ID（9 位 = 6 位段号 + 3 位序号）
- `f2` = 男指挥官版文本 ID
- `f3` = 女指挥官版文本 ID

**没有 speaker 字段。** 逐句说话人只能靠 `AssetBundles_Windows` 里的 Utage `.book` 剧本书，需要 UnityPy。

`lib/plot-line-classify.js` 保留的启发式推断，在 234 行金标准上实测准确率 **49.2%**，接近随机，所以**不做推断**。只做三类 100% 确定的判断：

- 整行在括号里 → 旁白
- 行首是星号 → 系统提示
- 其余 → 对话

要真正的逐句说话人，只能走 `book` 命令。

---

## 七、如何验证

### 环境

- 游戏本体：`E:/GF2Exilium`
- Data 目录：`E:/GF2Exilium/GF2 Game/GF2_Exilium_Data/LocalCache/Data`
  - `Table/` 2,288 项
  - `AssetBundles_Windows/` 9,633 项
- 输出默认到 `<Data>/../../gf2_export/`

### 最小验证

```bash
node gf2-text-extractor.js story --data "<Data>"     # 期望 71 + 518,230 条
node gf2-text-extractor.js roles --data "<Data>"     # 期望 68 名
node gf2-text-extractor.js npc --data "<Data>"       # 期望 102 个
node gf2-text-extractor.js timeline --data "<Data>"  # 期望 167 名（自机 62 + NPC 105）
npm test -- --data "<Data>"                          # 期望验收 A 9/9、B 4/4，exit 0
node test/character-scan.js                          # 扫描器纯函数单测 13 项（无需游戏数据）
node test/character-scan.js --data "<Data>"          # 加 5 组端到端，共 30 项
node gf2-text-extractor.js doctor --data "<Data>"    # 8 项环境自检，exit 0
```

### 0.7.0 实测回归口径

| 命令 | 实测值 |
|---|---|
| `story` | Builtin 71 + 全量 518,230 |
| `roles` | 68 名 |
| `npc` | 102 个 |
| `timeline` | 167 名 = 自机 62 + NPC 105 |
| `export plots`（12 段验收集） | 12/12、784 行、18,351 字 |
| `test/acceptance.js` | 验收 A 9/9、B 4/4 |

---

## 八、Git 状态

- 分支：`master`
- `origin/master`：`d2f43fa`（v0.6.5）
- **本地领先上游 14 个提交**（13 个历史提交 + 0.7.0 维护提交）
- 维护前回退点：tag `before-maintenance-20261105`、分支 `backup/20261105-before-maintenance`

未推送提交覆盖：模块拆分、删前端、解包表 schema、段号映射、可露凯扫描器、剧本书、剧情行分类器、export 命令、去 E 盘硬依赖、0.7.0 五处缺陷修复、0.8.0 通用扫描器与浏览界面。

> 0.8.0 的推送、tag、npm publish 由仓库所有者授权后执行（见 CHANGELOG 版本对照表）。
