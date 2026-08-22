# 更新日志

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 风格。

## [Unreleased]

### 计划中（TODO）

- 主线章节剧本解密（Utage 追加区 GF2 自定义加密，逆向中）
- Spine 动态立绘解析（主角差分立绘 + 进出场动画还原）
- 主线人声语音（确认游戏下载完整 VO 语音包后启用）
- 演出动画还原（ActorShowTask 进出场/位置/方向指令）
- 章节扩展（第 2-14 章 + 更多活动）
- 多语言一键切换完善
- 阅读器导出 Markdown/CSV
- 剧情时间线可视化
- 增量解包（仅重解析变化的表）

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
