# 更新日志

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 风格。

## [Unreleased]

### 计划中（TODO）

- 语音音频（ACB → wav）提取与试听
- 按章节还原完整剧情脚本
- 多语言一键切换完善
- 阅读器导出 Markdown/CSV
- 剧情时间线可视化
- 增量解包（仅重解析变化的表）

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
