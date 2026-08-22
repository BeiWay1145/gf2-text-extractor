# GF2 Text Extractor

《少女前线2：追放》（Girls' Frontline 2: Exilium）游戏文本提取器 —— 零依赖、单文件、跨平台（Node.js / Windows exe）。

从游戏本地数据中直接解包 **46 万+ 条简体中文文本**，自动生成：角色档案、NPC 对话档案、角色剧情时间线，并内置**本地阅读器**（全文搜索 + 角色导航 + 范围搜索）与**剧情播放器**（还原游戏剧情播放体验）。

> ⚠️ 仅用于个人学习与研究目的。请勿将提取内容用于商业用途或公开传播。游戏版权归 [散爆网络](https://sunborngame.com/) 所有。

---

## ✨ 功能

| 命令 | 产出 |
|---|---|
| `auto` | **默认**：自动探测游戏目录 → 解包（Data 未变化时秒开缓存）→ 启动阅读器 + 播放器 |
| `story` | 全量文本表（`LangPackageTable`：剧情/台词/UI/系统文本，46 万+ 条） |
| `roles` | 64 名自机角色档案（名字/类型/简介/台词/好感语音/日志） |
| `npc` | NPC 对话档案（DialoguePage 带说话人标注，156 名说话人） |
| `timeline` | 角色剧情时间线（**158 名角色**：59 自机 + 99 NPC，仅本人台词） |
| `utage` | 提取 3D 演出剧本（bundle → DialogueTask → 说话人台词，需 Python+UnityPy） |
| `table` | 通用数据表解码（protobuf → JSON） |
| `ab` | AssetBundle 解密（XOR → 标准 UnityFS） |
| `all` | 完整管线（story + roles + npc + timeline） |

**内置阅读器**（`gf2-reader.js` / exe 内嵌，路径 `/`）：
- 全文搜索：46 万条文本即时检索（高亮）
- 侧栏导航：自机角色 / NPC / **剧情角色** 三组**分组折叠** + **角色名筛选**
- **🎭 活动剧情·说话人台词**：Utage 剧本逆向（活动 ChapterA22，29 名角色 / 1007 条带确定性说话人台词，按场景分组展示）
- **📖 主线·明文说话人**：主线场景 bundle 追加区明文说话人（59 名 / 22 章节，部分明文台词 ID 直连台词表）
- **📚 全剧本台词**：GitHub 解包仓库 1979 个 Utage 剧本 → **107,507 条台词 / 164 名说话人**（按剧本分组）
- **📖 新章剧情·2025.8后**：本地 3.0.3531（2026-08）AvgContent **新章全文 56,934 条**（主线 16-24 + 活动 24-32 + 特别章 99，仓库停更期内容）+ 说话人台词 89 条 + 新章全文搜索
- 范围搜索：**当前角色/NPC 文本内搜索**（语音/好感语音/日志/剧情出场实时过滤）
- **台词说话人标注**：🗣 本人台词 / 💬 疑似本人台词 / ↪ 提及
- 剧情浏览：章节组织 + 剧情计划

**剧情播放器**（路径 `/player`）：
- 历史记录 / UI 隐藏 / 自动播放 / 快进倍速 / 逐句跳过 / 全部跳过
- 角色立绘显示（101 张）+ 打字机效果 + BGE 音效播放

---

## 🚀 快速开始

### 方式一：Windows exe（免安装，推荐）

下载 `gf2-text-extractor-win-x64.exe`，**直接双击**：

- 自动探测游戏 Data 目录（自动向上查找 6 层）
- 首次运行：完整解包（约 1~3 分钟）→ 自动打开阅读器
- 之后运行：检测到游戏数据未变化 → **秒开缓存**，直接进入阅读器
- 游戏更新后首次运行：自动重新解包
- 想强制重解：命令行加 `--force`

```bat
:: 指定游戏目录运行
gf2-text-extractor-win-x64.exe --data "D:\Game\GF2Exilium\GF2 Game\GF2_Exilium_Data\LocalCache\Data"

:: 强制重新解包
gf2-text-extractor-win-x64.exe --force
```

启动后浏览器打开：
- **阅读器**：http://127.0.0.1:5231/
- **剧情播放器**：http://127.0.0.1:5231/player

### 方式二：Node.js（跨平台）

需要 Node.js 20+：

```bash
git clone https://github.com/BeiWay1145/gf2-text-extractor.git
cd gf2-text-extractor

# 自动模式（解包 + 阅读器 + 播放器）
node gf2-text-extractor.js

# 只提取文本表
node gf2-text-extractor.js story --data "游戏Data目录"

# 启动独立阅读器
node gf2-reader.js

# 提取 3D 演出剧本（需 Python + UnityPy）
node gf2-text-extractor.js utage --data "游戏Data目录"
```

### `--data` 是什么？

指向游戏的 **Data 目录**，即包含 `Table/` 与 `AssetBundles_Windows/` 子目录的目录：

```
<游戏根目录>/
└── GF2 Game/
    └── GF2_Exilium_Data/
        └── LocalCache/
            └── Data/          ← --data 指向这里
                ├── Table/
                ├── AssetBundles_Windows/
                └── ...
```

不传 `--data` 时自动向上探测 6 层目录。

---

## 📦 输出说明

默认输出到 `<Data>/../../gf2_export/`（可用 `--out` 覆盖）：

```
gf2_export/
├── LangPackageTableCnData.json      全量文本表（46万+条）
├── 全量文本表_46万.json             阅读器别名（同数据）
├── 角色档案_全.json                  64名角色档案
├── 角色_<id>_<名字>.json            单角色档案
├── NPC对话档案_DialoguePage.json    156名说话人对话
├── 角色剧情时间线_全.json            158名角色本人台词（确定性说话人标注）
├── 对话组全集.json                   1611 组带说话人对话（utage 产出）
├── utage剧本_3d演出.json            3D 演出剧本场景
├── 播放器_第1章数据.json            剧情播放器数据（第 1 章 PoC）
├── avatars/                         角色立绘 PNG（101 张）
├── audio_wav/chapter01/             第 1 章音效 wav（95 个）
└── .gf2_manifest.json               缓存清单（size+mtime 比对用）
```

> 💡 缓存机制：`auto` 模式会记录 Table 目录全部 `.bytes` 文件的 size/mtime 到
> `.gf2_manifest.json`。下次运行若 Data 未变化，跳过解包直接启动阅读器。

## 🔍 阅读器

```bash
node gf2-reader.js [数据目录] [端口]
# 默认 http://127.0.0.1:5231
```

功能：
- 左侧栏：自机角色 / NPC / **剧情角色** 三组，**可折叠**；顶部输入框**实时筛选角色名**
- 角色档案：简介、语音、好感语音、日志、剧情出场（每个分区独立计数）
- **范围搜索**：打开角色/NPC 后，页内搜索栏过滤该角色全部文本（实时、高亮、显示匹配数）
- **剧情出场**：台词区分 🗣 本人台词（说话人标注）/ 💬 疑似本人台词（第一人称自指）/ ↪ 提及
- 顶部搜索框：46 万条文本全文搜索（高亮）

## 🎬 剧情播放器

访问 http://127.0.0.1:5231/player：

- **控制条**：历史记录（弹层回看）/ UI 隐藏（双击舞台）/ 自动播放 / 快进倍速（x1→x2→x4）/ 下一句 / 全部跳过
- **演出层**：章节标题 + 背景 + 角色立绘（居中进出场动画）+ 底部对话框（说话人 + 打字机文本）
- **音频**：台词关联 BGE 音效播放；人声语音接口预留（懒加载）
- **数据**：`播放器_第1章数据.json`（第 1 章 PoC，77 行台词 + 立绘映射 + 音效关联）

> 💡 播放器数据生成：`tools/gen_player_data.js`（数据源：对话组全集 + AvgContent 台词 + 音效 + 立绘映射）。

---

## 🛠 技术原理

游戏数据表格式（社区逆向，参考 [GF2AssetBundleDecryption](https://github.com/nijinekoyo/GF2AssetBundleDecryption)）：

1. **文本表** `LangPackageTable*.bytes`：前 4 字节 LE uint32 = skip 长度，之后为 protobuf（`TextMapTable{ repeated TextMap Data = 1 }`，`TextMap{ int64 Id = 1; string Content = 2 }`）
2. **数据表** `Table/*.bytes`：前 4 字节 skip + protobuf（通用解码器自动识别 varint/string/message/bytes）
3. **AssetBundle**：文件头 16 字节与固定 Key XOR 得到 FileKey，再对前 32KB 循环 XOR（解密后为标准 UnityFS 头）
4. **音频（ACB）**：CriWare 格式，vgmstream 可转 wav（`tools/extract_audio.js`）
5. **立绘**：bundle 内 `Avatar_Whole/Bust/Head` Sprite + Texture2D，UnityPy 提取 PNG（`tools/extract_avatars.py`）

字段语义基于当前国服版本反推验证（如 `GunData`: 1=id, 2=name, 6=introduce, 7=dialogue 等），游戏更新后可能变动，可用 `table` 命令 + `--lang` 复核。

---

## 🧭 更新日志

见 [CHANGELOG.md](CHANGELOG.md)。

## 🗺 TODO（Roadmap）

- [ ] **Spine 动态立绘解析**：第 1 章主角（闪电/克罗丽科）差分立绘 + 进出场动画还原
- [ ] **主线人声语音**：确认游戏下载完整 VO 语音包后启用播放器人声
- [ ] **演出动画还原**：解析 ActorShowTask 进出场/位置/方向指令
- [ ] **章节扩展**：第 2-14 章 + 活动剧情接入播放器
- [ ] 多语言支持完善（Jajp/Enus 等一键切换）
- [ ] 阅读器：导出当前角色文本为 Markdown/CSV
- [ ] 阅读器：剧情时间线可视化（章节进度条）
- [ ] 增量解包：仅重新解析变化的表（当前为全量缓存比对）

---

## 📄 License

[MIT](LICENSE)

## 🙏 Thanks

- [GF2AssetBundleDecryption](https://github.com/nijinekoyo/GF2AssetBundleDecryption) — 解密思路
- [GF2Decrypter](https://github.com/66hh/GF2Decrypter) — 数据参考
- [GF2ExiliumData](https://github.com/66hh/GF2ExiliumData) — 数据参考

---

## ⚡ Powered by

本项目为 **Vibe Coding** 产物，由 AI 辅助开发：

- 推理模型：**DeepSeek V4 Flash**
- 开发框架：**DeepSeek Harness**（DSH EAC）
- 全程通过自然语言交互驱动：需求 → 调研 → 实现 → 验证 → 发布
