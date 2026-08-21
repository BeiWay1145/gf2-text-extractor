# GF2 Text Extractor

《少女前线2：追放》（Girls' Frontline 2: Exilium）游戏文本提取器 —— 零依赖、单文件、跨平台（Node.js / Windows exe）。

从游戏本地数据中直接解包 **46 万+ 条简体中文文本**，自动生成：角色档案、NPC 对话档案、角色剧情时间线，并内置本地阅读器（全文搜索 + 角色导航）。

> ⚠️ 仅用于个人学习与研究目的。请勿将提取内容用于商业用途或公开传播。游戏版权归 [散爆网络](https://sunborngroup.com/) 所有。

---

## ✨ 功能

| 命令 | 产出 |
|---|---|
| `story` | 全量文本表（`LangPackageTable`：剧情/台词/UI/系统文本，46 万+ 条） |
| `roles` | 64 名自机角色档案（名字/类型/简介/台词/好感语音/日志） |
| `npc` | NPC 对话档案（DialoguePage 带说话人标注，156 名说话人） |
| `timeline` | 角色剧情时间线（按角色名匹配全部剧情台词） |
| `table` | 通用数据表解码（protobuf → JSON） |
| `ab` | AssetBundle 解密（XOR → 标准 UnityFS） |
| `all` | 完整管线（story + roles + npc + timeline） |

**内置阅读器** `gf2-reader.js`：启动本地 Web 服务，46 万条全文搜索 + 角色/NPC 导航 + 剧情浏览。

---

## 🚀 快速开始

### 方式一：Windows exe（免安装）

下载 `gf2-text-extractor-win-x64.exe`，在命令行运行：

```bat
gf2-text-extractor-win-x64.exe all --data "D:\Game\GF2Exilium\GF2 Game\GF2_Exilium_Data\LocalCache\Data"
```

### 方式二：Node.js（跨平台）

需要 Node.js 20+：

```bash
git clone https://github.com/BeiWay1145/gf2-text-extractor.git
cd gf2-text-extractor

# 完整解包
node gf2-text-extractor.js all --data "D:\Game\GF2Exilium\GF2 Game\GF2_Exilium_Data\LocalCache\Data"

# 只提取文本表
node gf2-text-extractor.js story --data "游戏Data目录"

# 启动阅读器
node gf2-reader.js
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
├── 角色档案_全.json                  64名角色档案
├── 角色_<id>_<名字>.json            单角色档案
├── NPC对话档案_DialoguePage.json    156名说话人对话
├── 角色剧情时间线_全.json            64名角色出场台词
└── ...（--lang Jajp/Enus 可提取其他语言）
```

## 🔍 阅读器

```bash
node gf2-reader.js [数据目录] [端口]
# 默认 http://127.0.0.1:5231
```

功能：
- 左侧角色/NPC 导航
- 角色档案：简介、语音、好感语音、日志、剧情出场
- 顶部搜索框：46 万条文本全文搜索（高亮）

---

## 🛠 技术原理

游戏数据表格式（社区逆向，参考 [GF2AssetBundleDecryption](https://github.com/nijinekoyo/GF2AssetBundleDecryption)）：

1. **文本表** `LangPackageTable*.bytes`：前 4 字节 LE uint32 = skip 长度，之后为 protobuf（`TextMapTable{ repeated TextMap Data = 1 }`，`TextMap{ int64 Id = 1; string Content = 2 }`）
2. **数据表** `Table/*.bytes`：前 4 字节 skip + protobuf（通用解码器自动识别 varint/string/message/bytes）
3. **AssetBundle**：文件头 16 字节与固定 Key XOR 得到 FileKey，再对前 32KB 循环 XOR（解密后为标准 UnityFS 头）

字段语义基于当前国服版本反推验证（如 `GunData`: 1=id, 2=name, 6=introduce, 7=dialogue 等），游戏更新后可能变动，可用 `table` 命令 + `--lang` 复核。

---

## 📄 License

[MIT](LICENSE)

## 🙏 Thanks

- [GF2AssetBundleDecryption](https://github.com/nijinekoyo/GF2AssetBundleDecryption) — 解密思路
- [GF2Decrypter](https://github.com/66hh/GF2Decrypter) — 数据参考
- [GF2ExiliumData](https://github.com/66hh/GF2ExiliumData) — 数据参考
