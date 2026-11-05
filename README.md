# GF2 Text Extractor

《少女前线2：追放》（Girls' Frontline 2: Exilium）游戏文本提取器 —— 零依赖、跨平台 Node.js CLI。

从游戏本地数据中直接解包 **51.8 万条简体中文文本**，生成角色档案、NPC 对话档案、角色剧情时间线，并能按段号还原任意剧情的完整对话。

> ⚠️ 仅用于个人学习与研究目的。请勿将提取内容用于商业用途或公开传播。游戏版权归 [散爆网络](https://sunborngame.com/) 所有。

---

## ✨ 命令

| 命令 | 产出 |
|---|---|
| `auto` | **默认**：探测游戏目录 → 解包（Data 未变化时用缓存） |
| `story` | 全量文本表（`LangPackageTable`：剧情/台词/UI/系统文本，51.8 万条） |
| `roles` | 68 名自机角色档案（名字/类型/简介/台词/好感语音/日志） |
| `npc` | 102 个 NPC 对话档案（DialoguePage 带说话人标注） |
| `timeline` | 角色剧情时间线（167 名角色：62 自机 + 105 NPC，仅本人台词） |
| `export books` | Utage 剧本书（逐句说话人 + 立绘 ID + 台词，需 Python+UnityPy） |
| `export plots` | 任意剧情段全文（`--segments` 指定段号，可同时出人类可读 txt） |
| `utage` | 提取 3D 演出剧本（需 Python+UnityPy） |
| `table` | 通用数据表解码（protobuf → JSON） |
| `ab` | AssetBundle 解密（XOR → 标准 UnityFS） |
| `all` | 完整管线（story + roles + npc + timeline） |

> 各命令的**实测条数**来自国服数据（2026-11）。游戏更新后数字会变，「能跑通」比数字更重要。

---

## 🚀 快速开始

需要 Node.js 20+（本项目零运行时依赖）。

```bash
git clone https://github.com/BeiWay1145/gf2-text-extractor.git
cd gf2-text-extractor

# 自动模式：探测游戏目录 → 解包
node gf2-text-extractor.js

# 只提取文本表
node gf2-text-extractor.js story --data "游戏Data目录"

# 导出某段剧情（501001 = 可露凯好感剧情「穿越风暴1」）
node gf2-text-extractor.js export plots --data "游戏Data目录" --out ./out \
  --segments 501001 --readable ./out/readable

# 提取 3D 演出剧本 / 剧本书（需 Python + UnityPy）
pip install --index-url http://pypi.tuna.tsinghua.edu.cn/simple UnityPy
node gf2-text-extractor.js utage --data "游戏Data目录"
node gf2-text-extractor.js export books --data "游戏Data目录" --out ./out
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

### 也支持扁平布局

把 `Table/` 里的 `*.bytes` 直接平铺到一个目录下，同样能用（方便只留需要的表、或从别处拷贝一份精简数据）：

```
my-data/
├── GunData.bytes
├── LoveAvgData.bytes
├── LangPackageTableCnData.bytes
└── ...
```

`--data my-data` 即可。所有命令都同时支持这两种布局。

---

## 📦 输出说明

默认输出到 `<Data>/../../gf2_export/`（可用 `--out` 覆盖）：

```
gf2_export/
├── LangPackageTableCnData.json       全量文本表（51.8 万条）
├── LangPackageTableCnBuiltinData.json 内置文本表（71 条）
├── 全量文本表_46万.json               历史别名（同 LangPackageTableCnData）
├── 角色档案_全.json                   68 名角色档案
├── 角色_<gunId>_<名字>.json           单角色档案
├── NPC对话档案_DialoguePage.json      102 个 NPC 对话
├── 角色剧情时间线_全.json             167 名角色本人台词
├── utage剧本_3d演出.json             3D 演出剧本场景（utage 产出）
├── utage剧本书_说话人.json            剧本书逐句台词（book / export books 产出）
└── .gf2_manifest.json                缓存清单（size+mtime 比对用）
```

**`export plots` 的产物**（`--out` 目录下）：

```
501001.json         单段剧情（结构化：每行的 kind / speaker / textId / text）
_summary.json       本次导出的汇总
readable/501001...  人类可读 txt（仅 --readable 时）
```

> 💡 缓存机制：`auto` 模式会记录表目录全部 `.bytes` 文件的 size/mtime 到
> `.gf2_manifest.json`。下次运行若 Data 未变化，跳过解包。

---

## 🛠 技术原理

游戏数据表格式（社区逆向，参考 [GF2AssetBundleDecryption](https://github.com/nijinekoyo/GF2AssetBundleDecryption)）：

1. **文本表** `LangPackageTable*.bytes`：前 4 字节 LE uint32 = skip 长度，之后为 protobuf（`TextMapTable{ repeated TextMap Data = 1 }`，`TextMap{ int64 Id = 1; string Content = 2 }`）
2. **数据表** `Table/*.bytes`：前 4 字节 skip + protobuf（通用解码器自动识别 varint/string/message/bytes）
3. **AssetBundle**：文件头 16 字节与固定 Key XOR 得到 FileKey，再对前 32KB 循环 XOR（解密后为标准 UnityFS 头）
4. **音频（ACB）**：CriWare 格式，vgmstream 可转 wav（`tools/extract_audio.js`）
5. **立绘**：bundle 内 `Avatar_Whole/Bust/Head` Sprite + Texture2D，UnityPy 提取 PNG（`tools/extract_avatars.py`）

字段语义基于当前国服版本反推验证（如 `GunData`: 1=id, 2=name, 6=introduce, 7=dialogue 等），游戏更新后可能变动，可用 `table` 命令复核。

### 剧情段号规则

`export plots` 的 `--segments` 用的是**段号**（6 位），来自内容表行 id 去掉末尾 3 位序号。
不同系列的段号前缀不同，映射规则在 `lib/plot-segment-map.js`，**是严格映射、没有兜底**：

| 代号前缀 | 段号首位 |
|---|---|
| M / MA / D / SA / AA | 1 |
| A | 2 |
| P / F | 3（两者撞号，会返回 ambiguous） |
| T（好感剧情） | 5 |
| E / EA | 6 |

例如好感剧情代号 `T01001` → 段号 `501001`。

> ⚠️ 这里**不能**做 1–9 全前缀兜底：`T01001` 的数字部分 `01001` 在 `101001 / 501001 / 601001 / 701001 / 801001` 分别对应完全不同的剧情。

### 说话人标注的边界

- `npc` / `timeline` 用的 `DialoguePageData` **有**说话人字段（字段 3），是确定性数据。
- `export plots` 用的 `AvgContentData` / `Avg3dContentData` **没有**说话人字段，每行只有「男指挥官版文本 / 女指挥官版文本」两列。所以导出的 `speaker` 基本是 `null`，只保留行内可能的说话人前缀。
- 曾尝试用启发式从上下文推断说话人，实测准确率 49.2%（金标准 234 行），接近随机，**因此项目不做推断**。要逐句说话人只能用 `book` / `export books` 解 Utage 剧本书。

---

## 🧭 更新日志

见 [CHANGELOG.md](CHANGELOG.md)。

## 🗺 TODO（Roadmap）

- [ ] 增量解包：仅重新解析变化的表（当前为全量缓存比对）
- [ ] 多语言支持完善（Jajp/Enus 等一键切换）
- [ ] 建立角色名 → gunId 的独立查找命令（目前散落在 roles/npc/timeline 各自的读表逻辑里）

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
- 开发框架：**DeepSeek Harness**（DSH）
- 全程通过自然语言交互驱动：需求 → 调研 → 实现 → 验证 → 发布
