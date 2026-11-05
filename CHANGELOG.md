# 更新日志

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 风格。

## [0.8.0] - 2026-11-05

### Added
- **`scan` 命令** —— 通用角色剧情扫描器（替代只认可露凯的 `test/klukai-scan.js`）。
  给定任意角色名或 gunId，扫出该角色在全部剧情段中的出场，判定主演 / 客串 / 待复核，
  并给出判定依据与证据行。实测可露凯 3,560 段 / 196,180 行 / 341 命中（79 主演 / 262 客串 / 83 待复核），全量扫描约 2.8 秒。
- **`web` 命令** —— 本地浏览与检索界面（角色卡片 / 剧情阅读 / 全文检索）。
- **`doctor` 命令** —— 环境自检：数据目录、核心表是否齐全、输出目录可写、Python+UnityPy、
  已有产物。失败项直接打印可复制的修复命令。`--json` 输出结构化结果。
- **`describe` 命令** —— 把命令注册表 dump 成 JSON，供 Agent / 脚本自发现命令、参数与产物文件名。
- **`lib/commands-map.js`** —— 命令注册表成为唯一来源，帮助文本与 `describe` 都由它渲染。
  之前命令清单在帮助文本和 `switch` 里各写一遍，改一处忘一处。
- **`lib/python.js`** —— Python 解释器探测。按 `--python` → `$GF2_PYTHON` → `py -3` → `python3` → `python`
  → 常见安装位置 的顺序找**真正装了 UnityPy** 的那个。

### Fixed
- **`book` / `utage` 在本机永远报「需要 Python + UnityPy」** —— 根因是 `execFileSync('python', ...)`
  走 PATH，命中的是没装 UnityPy 的 MSYS2 Python 3.12，而 UnityPy 装在 Python 3.10 里。
  现在自动探测，并给三种修复方式。
- **`doctor` 之外的多处路径不再散落** —— 统一走 `lib/tables.js`。

### Changed
- `printHelp()` 改为从注册表渲染，命令按功能分组，CJK 宽度对齐。
- 新增 `--python` / `--alias` / `--gunId` / `--md` / `--stay` / `--json` 参数解析。

---

## [0.7.0] - 2026-11-05

维护版：修掉一批「文档说支持、实际不工作」的缺陷，让 CLI 能被脚本可靠调用。
**前端阅读器与剧情播放器已在 0.6 之前的重构中移除**，本次一并把文档里残留的描述清掉。

### Fixed

- **npm 包完全跑不起来**（P0）：`package.json` 的 `files` 只列了 4 个根文件，
  `lib/` 与 `tools/` 全被漏掉，装完包后任何命令都会因 `require('./lib/...')` 失败。
  现在打包 31 个文件 / 40.7 kB（解包 113.8 kB）。同时补 `scripts.test`。
- **「扁平布局」是假的**：CLI 与 `lib/tables.js` 都宣称支持 `*.bytes` 直接平铺的目录，
  但 `story` / `table` / `roles` / `npc` / `timeline` / `utage` 内部写死 `path.join(data,'Table')`，
  扁平目录下会报「跳过（不存在）」或「表不存在」。
  新增统一表目录解析层 `lib/tables.js`（`resolveTableFile` / `requireTableFile` / `isFlatLayout`），
  所有命令改走它；`lib/manifest.js` 的缓存清单同样兼容两种布局。
- **错误路径退出码全是 0**：`table --name 不存在的表`、`export plots` 不给 `--segments`、
  `export foo`（未知类型）以前都只打印错误、退出码仍是 0，自动化调用会被骗。
  新增 `lib/cli.js` 的 `fail()`（置 `process.exitCode=1`），各命令返回 `true/false`，
  主程序据此决定退出码。段号全都没命中时也算失败。
- **`timeline` 硬编码角色表与游戏数据不一致**：`lib/commands/timeline.js` 内置 64 条
  `gunIdMap`，而 `GunData.bytes` 是 68 条。后果是希丽雅 / 代理人 / 针 被误判成 NPC，
  纳美西丝·衍光 与 寇尔芙·镜刻 匹配不上（旧表里只有旧名「衍光」）。
  改为直接读 `GunData`（字段 2 与 3 都登记），不再内置任何角色名单。
  实测时间线 167 名 = 自机 62 + NPC 105。GunData 的 68 名里有 6 名从未在
  `DialoguePageData` 说过话，所以自机只统计到 62。
- **`export --readable` 目录不存在直接 ENOENT 崩**：`501001.json` 写了但可读版丢失，
  且退出码为 0。现在会自动创建目录。
- **`pauseIfWindows` 在非交互环境挂住**：Windows 下无条件执行 `pause`，
  管道 / CI / 重定向运行时 stdin 不是 TTY，会永久等按键。现在先判 `process.stdin.isTTY`
  并尊重 `CI` / `NO_PAUSE` 环境变量。
- **`book` / `utage` 依赖检查往 stderr 喷 Python traceback**：`execFileSync` 没接管 stderr。
  现在只取 stdout，装不上 UnityPy 时给出干净的中文提示。

### Changed

- `ab` / `book` / `utage` 的 bundle 目录统一由 `findBundleDir()` 解析，
  支持 `AssetBundles_Windows` / `bundles` / `AssetBundles_Android` 三种命名。
- CLI 帮助重写：补上 `export books|plots`、`--segments`、`--from-index`、`--readable`，
  移除已经不存在的 `--port`。扁平布局写进 `--data` 说明。
- README 重写：删掉已不存在的阅读器 / 播放器 / `gf2-reader.js` / exe 下载章节，
  条数更新为实测值（68 角色 / 102 NPC / 167 时间线 / 51.8 万文本），
  补上剧情段号规则与「说话人标注边界」两节。
- `ACCEPTANCE.md` 按实测重写：原版十条里有 5 处段号或引文错误（同调演练实为 617002、
  远日点为 109001–109029 与 110001–110046、伊利昂之围为 123018、皮肤剧情在
  Avg3dContentData、附录两句台词全表 0 命中），已逐条改正并标明改了什么。
  另修正两处引文错字：「从不顾**忌**」→「从不顾**惜**」、「还不**赖**」→「还**不错**」。
- `HANDOFF.md` 按 0.7.0 重写：删掉全部已删除文件（`gf2-reader.js` / `reader_index.html` /
  `player.html` / `gf2-text-extractor.tpl.js` / `tools/gen_player_data.js`），
  补上 0.7.0 的修复清单、段号换算规则、说话人边界与回归口径。

### 计划中（TODO）

- 增量解包（仅重解析变化的表）
- 多语言一键切换完善
- 角色名 → gunId 的独立查找命令（目前散落在各命令的读表逻辑里）

> ⚠️ **0.6.x 及更早记录里的「阅读器」「剧情播放器」「exe 内嵌页面」等能力，
> 已在 0.6 系列的内部重构（提交 6afafbf refactor(step3)：移除阅读器与播放器等前端代码）中删除，
> 现在仓库只提供零依赖 Node CLI。以下历史记录保留原貌，不再逐条改写。**

## [0.6.5] - 2026-XX-XX

### Added（🎯 新章剧情 2025.8 后——仓库停更期内容补全）

- **新章全文 56,934 条**（`主线_新章全文_2025-08后.json`）
  - 本地版本 3.0.3531（2026-08）AvgContent 台词表，过滤仓库（2025-08 停更）已覆盖 tid
  - 主线第 16-24 章（主线 ch16 3075 / ch17 1737 / ch18 2461 / ch19 2626 / ch20 5220 / ch21 4617 / ch22 5631 / ch23 3371 / ch24 3117）+ 特别章 99（533）+ 活动 24-32（24,546）
  - **tid 方案破解**：9 位 = 类型(1主线/2活动)|章(2位)|书(3位)|行(3位)，据此按章/书/行排序
- **新章说话人台词 89 条**（`主线_新章说话人台词.json`）
  - 追加区明文/标记行提取：tid 首字符被高位标记替换（0x87/0x88…），补 '1'/'2'/'12' 前缀验证 AvgContent 100% 命中
  - 说话人 = 邻近角色命令显示名（确定性，无猜测）
- **阅读器新增"📖 新章剧情·2025.8后"分组**（19 章节全文浏览 + 说话人列表 + 新章全文搜索）
- **奇洛薇格新章增量 116 条**（主线 16-24 中提及/登场）

### Changed

- 逆向确认：追加区场景块 = 单本书片段（`.../NewAVG_MainStory/CN_ChapterXX/M<书>.xls` + `.book` 引用），书号尾数字可读
- 追加区文本行 = 列名头行（Command/Arg1…Voice1_EN）+ 行单元格流；部分行 Text 单元格为 GF2 私有编码（GameAOTMain AOTFramework.Utility.Encryption，原生混淆，待破译）

## [0.6.4] - 2025-XX-XX

### Added（🎯 全剧本台词完整提取——编码段问题彻底解决）

- **107,507 条全剧本台词 / 164 个说话人**（全部活动 + 主线章节）
  - 数据源：GitHub `jarari/anime-shooting-cn` 仓库（少前2 解包，1979 个 Utage StringGrid 明文剧本 .book.json）
  - **奇洛薇格 1206 条** · 安朵丝 1122 条 · 帕斯卡莉亚 185 条 · 巴维尔 391 条 · 可露凯 2141 条 等
  - 台词 = 文本 ID → AvgContent 台词表（本地已验证 100% 命中）
- **阅读器新增"📚 全剧本台词"分组**（说话人列表 → 按剧本展示台词）
- 本地追加区"编码段"问题**不再需要解码**（剧本已在明文 JSON 中）

### Changed

- 说话人归一化（立绘变体 → 基础角色：奇洛薇格白大褂→奇洛薇格 等）

## [0.6.3] - 2025-XX-XX

### Added（全量提取 + 指导书）

- **主线全量提取**（`主线_台词_全量提取.json`）：
  - 明文格式台词 106 条（39 说话人，ID→AvgContent 已解码）
  - 编码格式命令 **10039 个**（64 说话人：帕斯卡莉亚/奇洛薇格/可露凯/闪电等——说话人显示名已提取，台词为 GF2 私有编码未解码）
  - 编码段 hex/长度/短 ID 引用已保存（供未来解码）
- **阅读器新增"📊 主线全量提取"入口**（明文台词 + 编码说话人统计展示）
- **《主线剧本逆向指导书 v1.0》**（`research/`）：完整逆向链、格式分析、工具、阻塞点、下一步路径

### Changed

- 运行时抓包（HTTPS 代理）验证：游戏核心流量不走系统代理（自定义网络栈），剧本为本地数据——代理已回退

## [0.6.2] - 2025-XX-XX

### Added（台词字段格式破译 🎯）

- **破译主线追加区"台词字段"格式**：台词 = **明文文本 ID 引用**（→ AvgContent 台词表），非加密文本
  - 从场景 bundle 追加区的 Text 命令字段流提取**明文 9 位文本 ID**（如 223014068 = "那并非合作，只是将更多人拖入深渊罢了。"）
  - **68 条主线台词**（17 个说话人分组：奥尔菲娅/莱娅/指挥官/埃芙/安朵丝/琼玖/帕斯卡莉亚等 + 旁白）
  - 阅读器新增"💬 主线台词库（明文ID）"入口（分组展示全部台词）
- **内部**：追加区格式确认 = GF2 自定义标记流（命令名/说话人/表情明文 + 文本 ID 引用）

### Changed

- 追加区台词字段非"加密"（明文 ID 引用），其余行（无明文 ID）的台词编码形式逆向中

## [0.6.1] - 2025-XX-XX

### Added（主线追加区逆向进展）

- **📖 主线·明文说话人**：从主线场景 bundle 追加区（明文命令流）提取全部确定性说话人
  - **59 名说话人 / 22 个章节 bundle**（巴维尔、可露凯、洛贝拉、绿区女孩、索普、茧、针、闪电、罗蕾莱、美玲、埃芙、莱娅、星渊、刘易斯、莫科什誓卫军等）
  - 21 条明文文本 ID 台词直连台词表（如 112007084 = "（爸爸、我、他……）"）
  - 阅读器新增"📖 主线·明文说话人"分组（默认折叠），显示出场章节 + 已关联台词
- **内部**：HybridCLR IL 解密修复 fat 头 codeSize 偏移（+4），真实方法 100% 解密（146048 个）
  - 台词解析链路确认：AdvParser → StringGridRow 单元格（解密在追加区容器反序列化层）

### Changed

- 追加区确认为 GF2 纯自定义加密容器（非 Unity 序列化 / gzip / LZ4 / LZMA / zlib）

## [0.6.0] - 2025-XX-XX

### Added（活动剧本逆向突破）

- **🎭 活动剧情·说话人台词**：逆向 Utage "NewAVG" 剧本格式，完整提取活动 ChapterA22 全部剧本
  - 21 场景 / 1440 条台词 / **1007 条带确定性说话人**（29 名角色：琳德 244、琼玖 234、奇塔 184、卡尔 109、托洛洛 85、雅科夫 36 等）
  - 数据源：剧本 Text 命令（说话人ID + 立绘 + 台词ID → AvgContent 表解析）
  - 阅读器新增"🎭 活动剧情·说话人台词"分组（默认折叠），按场景展示
- **内部工具链升级**：HybridCLR IL 解密（linux.do 逆向文章算法落地，Assembly-CSharp.dll 可完整反编译）
  - 剧本解析器 `extract_scenario.py` + 说话人合并器

### Changed

- 活动数据产出 `活动角色时间线_活动A22.json`（格式与主线时间线一致，可并入角色视图）

## [0.5.0] - 2025-XX-XX

### Changed（推倒重来）

- **时间线重构为"仅本人台词"**：放弃名字匹配/提及/自指猜测，只保留确定性说话人标注数据
  - 数据源：DialoguePageData（真实说话人）+ Avg3dContentData（<color>标注）
  - 角色从 331 名（含提及）收敛为 **158 名**（59 自机 + 99 NPC，全部有真实本人台词）
  - 帕斯卡莉亚/奇洛薇格等本地数据无说话人映射的主线 NPC 不再猜测显示（后续迭代探索）
- **阅读器 UI 重构**：侧栏改为单一"📜 剧情角色"分组（默认折叠），只显示本人台词
  - 自机角色点击显示档案 + 本人台词；NPC 点击显示本人台词

### Fixed

- 移除"提及"台词污染：时间线中不再混入他人提到该角色的文本

## [0.4.1] - 2025-XX-XX

### Fixed

- **角色剧情出场显示说话人**（Issue 1）：
  - 时间线并入 `DialoguePageData` 真实说话人数据，角色从 64 扩展到 **331 名（64 自机 + 267 NPC）**
  - 台词分三类标注：🗣 本人台词（说话人标注）/ 💬 疑似本人台词（第一人称自指）/ ↪ 提及
  - 阅读器新增"📜 剧情角色"导航组，可查看奇洛薇格等被提及 NPC 的完整剧情
  - 示例：奇洛薇格 409 条台词（64 条疑似本人台词）；闪电 2823 条（452 条真实说话人标注）
- **播放器数据路径**（Issue 2）：播放器数据多目录查找（gf2_export / dsh_export），双击 exe 即可用 `/player`

## [0.4.0] - 2025-XX-XX

### Added

- **剧情播放器**（`/player`，还原游戏剧情播放体验）：
  - 历史记录（可回看全部台词）/ UI 隐藏（双击舞台）/ 自动播放 / 快进倍速（x1→x2→x4）/ 逐句跳过 / 全部跳过
  - 角色立绘显示（101 张静态立绘提取，居中进出场动画）+ 打字机效果
  - 台词逐句播放 + BGE 音效关联（Chapter01 95 个音效已提取）
  - 进度条 + 章节标题
- **音频提取管线**：vgmstream 集成（ACB → wav 按需提取），人声语音接口预留
- **立绘提取工具**：UnityPy 提取 `Avatar_Whole/Bust/Head` 立绘 PNG（`tools/extract_avatars.py`）
- **章节剧本数据生成器**（`tools/gen_player_data.js`）

### Changed

- exe 内嵌播放器页面（SEA 打包，`/player` 路由）
- 阅读器 / 播放器服务新增播放器 API（`/api/player/script`、`/api/player/voice`、`/api/player/avatar`）

### Notes

- 主线人声语音（`VO_Chapter_*`）语音包未下载到本地缓存，播放器语音接口已预留（懒加载）
- 第 1 章主角（闪电/克罗丽科）为 Spine 动态立绘（非静态 PNG），待后续解析

## [0.3.0] - 2025-XX-XX

### Fixed

- **修复角色文本渲染 bug**：打开角色/NPC 后分区（场景语音/好感语音/日志/剧情出场）不再为空——`makeSection` 初始即渲染全部内容，搜索时再过滤；折叠展开恢复正常

### Added

- **`utage` 子命令**：深度提取 AssetBundle 剧本（TODO 第一项）
  - 扫描 AssetBundle（XOR 解密 + UnityPy 解析）→ 定位 3D 演出 `DialogueTask`
  - 提取 `Groupid` → 关联 `DialoguePageData` → 输出**说话人标注**的完整台词
  - 产出：`utage剧本_3d演出.json`（40 个场景）+ `对话组全集.json`（1611 组 / 2269 行 / 156 说话人）
  - 需 Python + UnityPy（安装：`pip install --index-url http://pypi.tuna.tsinghua.edu.cn/simple UnityPy`）
- **蓝雪球深度剧情档案**：旁白 194 条 / 提及 249 条 / 剧情上下文 206 条 / 关联角色（茧等）台词
  - 调研结论：蓝雪球本人台词不在本地缓存数据中（其剧情资源未下载/未更新）

### Changed

- `utage_extract.py` 独立脚本加入仓库（`tools/`）

## [0.2.0] - 2025-XX-XX

### Added

- **阅读器 UI 改进**：
  - 侧栏自机角色 / NPC 分组折叠 + 角色名实时筛选
  - 当前角色/NPC 文本内范围搜索（实时过滤 + 高亮 + 匹配计数）
- **缓存机制**：`auto` 模式记录 Data 目录文件清单（size+mtime），游戏数据未变化时秒开缓存，跳过重复解包
- `--force` 参数：强制重新解包
- README 修正：散爆网络官网地址更正为 `https://sunborngame.com/`
- README 新增：更新日志（本文件）、Roadmap（TODO 列表）、Powered by 标识

### Changed

- exe 内嵌阅读器页面（SEA 打包单文件自包含）
- 默认 `auto` 模式（无参数双击 exe 即用）

### Fixed

- 双击 exe 黑窗闪退问题：无参数时进入 auto 模式而非打印帮助后退出
- 阅读器页面未随 exe 打包问题：HTML 内嵌进单文件

## [0.1.0] - 2025-XX-XX

### Added

- 初始版本：零依赖 Node CLI（story/roles/npc/timeline/table/ab/all）
- 全量文本表解析（46 万+ 条）
- 角色档案 / NPC 对话档案 / 角色剧情时间线生成
- 独立阅读器 `gf2-reader.js`（全文搜索 + 角色导航）
- Windows x64 单文件 exe（SEA 打包）
- MIT License

---

## 版本对照

| 版本 | 状态 |
|---|---|
| 0.1.0 | ✅ 已发布（GitHub Release v0.1.0） |
| 0.2.0 | ✅ 已发布（GitHub Release v0.2.0） |
| 0.3.0 | ✅ 已发布（GitHub Release v0.3.0） |
| 0.4.0 | ✅ 已发布（GitHub Release v0.4.0） |
| 0.4.1 | ✅ 已发布（GitHub Release v0.4.1） |
| 0.5.0 | ✅ 已发布（GitHub Release v0.5.0） |
| 0.6.0 | ✅ 已发布（GitHub Release v0.6.0） |
| 0.6.1 | ✅ 已发布（GitHub Release v0.6.1） |
| 0.6.2 | ✅ 已发布（GitHub Release v0.6.2） |
| 0.6.3 | ✅ 已发布（GitHub Release v0.6.3） |
| 0.6.4 | ✅ 已发布（GitHub Release v0.6.4） |
| 0.6.5 | ✅ 已发布（GitHub Release v0.6.5） |
| 0.7.0 | 🟡 未发布（维护版：CLI 缺陷修复 + 文档对齐） |