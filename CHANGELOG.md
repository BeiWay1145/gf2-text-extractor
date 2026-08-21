# 更新日志

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 风格。

## [Unreleased]

### 计划中（TODO）

- 深度提取 AssetBundle 文本（Utage 剧本 → 非自机角色本人台词）
- 语音音频（ACB → wav）提取与试听
- 按章节还原完整剧情脚本
- 多语言一键切换完善
- 阅读器导出 Markdown/CSV
- 剧情时间线可视化
- 增量解包（仅重解析变化的表）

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
| 0.2.0 | ✅ 已发布（本版） |
