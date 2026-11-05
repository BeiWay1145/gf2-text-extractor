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
| `scan` | **任意角色的剧情扫描**：给定名字，扫出全部出场段并判定主演/客串 |
| `web` | **本地浏览与检索界面**：角色卡片 / 剧情阅读 / 51.8 万条全文检索 |
| `doctor` | **环境自检**：数据目录、表是否齐、输出可写、Python 环境，失败项给修复命令 |
| `describe` | 把命令清单 dump 成 JSON（给 Agent / 脚本自发现用） |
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

# 扫某个角色的全部出场（任意角色，不是只有可露凯）
node gf2-text-extractor.js scan --name 可露凯 --data "游戏Data目录" --out ./out --md

# 起本地浏览界面，浏览器打开 http://127.0.0.1:5231
node gf2-text-extractor.js web --out ./out --stay

# 环境有问题？先跑自检，它会直接告诉你缺什么、怎么修
node gf2-text-extractor.js doctor

# 提取 3D 演出剧本 / 剧本书（需 Python + UnityPy）
pip install --index-url https://pypi.tuna.tsinghua.edu.cn/simple UnityPy
node gf2-text-extractor.js utage --data "游戏Data目录"
node gf2-text-extractor.js export books --data "游戏Data目录" --out ./out
```

### 没有 Python，或 Python 里没装 UnityPy？

`book` / `utage` / `export books` 这三个命令需要 Python + UnityPy，其余命令零依赖。
旧版本直接调 PATH 上的 `python`，本机经常出现「明明装了却报没装」——
因为 PATH 里排第一的 Python 未必是装了 UnityPy 的那个。

现在会按顺序自动探测：`--python <路径>` → `$GF2_PYTHON` → `py -3` → `python3` → `python` → 常见安装位置。
找不到时会打印**试过哪些候选**和三种修复方式。也可以直接指定：

```bash
node gf2-text-extractor.js book --python "C:\Users\你\AppData\Local\Programs\Python\Python310\python.exe"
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

## 🖥 本地浏览界面

`web` 命令起一个只用 Node 标准库的本地服务（零依赖），浏览器里看提取出来的全部语料。

```bash
node gf2-text-extractor.js web --out "<产物目录>"        # 打一行 URL 就退出，服务留在后台
node gf2-text-extractor.js web --out "<产物目录>" --stay  # 前台运行，Ctrl+C 停
node gf2-text-extractor.js web --out "<产物目录>" --port 5232
```

打开 `http://127.0.0.1:5231/` 之后有五个页面：

| 页面 | 内容 |
|---|---|
| **角色** | 68 名自机 + 102 个 NPC 的卡片墙，按职业类型分栏，可按名字/代号过滤。点进去是角色页：台词行数、剧情段、对话页、语音日志四项指标，好感剧情逐段列出，另有全部出场段。 |
| **剧情** | 3,311 段剧情按系列（主线 M / 活动 A / 好感 T / 演练 E / 皮肤 P·F）分页浏览，可按关键词过滤。 |
| **阅读器** | 单段全文，台词与旁白分开样式，男/女指挥官版一键切换，上一段/下一段直接翻。带 `?at=<行id>` 定位并高亮某一句。 |
| **检索** | 51.8 万条文本全文检索，多关键词 AND，服务端分页（浏览器只拿当页片段）。命中处高亮，点进去直接跳到阅读器的对应行。 |
| **统计** | 语料规模、系列分布、职业类型分布。 |

键盘：`/` 聚焦搜索 · `Esc` 清空或取消 · `j` / `k` 上下选择 · `Enter` 打开 · `g` 剧情目录 · `s` 检索。

> 💡 前端是单文件 `lib/web/app.html`（内联 CSS + 一个 script）。服务启动时读进内存缓存，**改完 HTML 要重启 node 进程才生效**。所有接口只读，`POST`/`PUT`/`DELETE` 一律 405；`/api/file` 只放行产物目录里的已知文件，目录穿越返回 403。

---

## 🤖 给 Agent 用（自发现，不读帮助文本）

这个项目会被 AI Agent 直接驱动。为了让 Agent 不用去 parse 帮助文本、不用猜产物路径，
提供了两个入口：

```bash
# 1) 机器可读的命令清单：每个命令的参数、产物文件名、是否需要 Python、退出码含义
node gf2-text-extractor.js describe

# 2) 环境自检：一条命令查完「为什么跑不起来」，失败项直接给可复制的修复命令
node gf2-text-extractor.js doctor          # 人类可读
node gf2-text-extractor.js doctor --json   # 结构化，便于程序解析
```

`describe` 的输出结构：

```jsonc
{
  "name": "gf2-text-extractor",
  "version": "0.8.0",
  "entry": "node gf2-text-extractor.js <命令> [选项]",
  "globalOptions": [{ "flag": "--data <目录>", "key": "data", "desc": "..." }],
  "commands": [
    {
      "name": "scan",
      "summary": "通用角色剧情扫描…",
      "options": ["--name <角色名>", "--gunId <数字>", "--alias <词1,词2>", "--md"],
      "outputs": ["<角色名>_plot_index.json", "<角色名>_plot_index.md（加 --md 时）"],
      "needsPython": false,
      "agentHint": "想了解某个角色在游戏里所有出场时优先用这个…"
    }
  ],
  "exitCodes": { "0": "成功", "1": "失败（stderr 有「错误: ...」）" },
  "environment": { "GF2_PYTHON": "指定装了 UnityPy 的 Python 路径" }
}
```

> 📘 仓库里还有一份 [AGENTS.md](AGENTS.md)，是专门写给 AI Agent 的操作须知（硬约束、表结构、
> 会让你误判的陷阱、改完怎么验）。用 Agent 驱动这个项目时先让它读那一页，比读 README 省事。

设计约定（改了命令要一并守住的）：

- **命令清单一处维护**：`lib/commands-map.js` 是唯一来源，帮助文本和 `describe` 都从它渲染。加命令只改这一个文件，不会出现「文档里有、代码里没有」。
- **每个命令都要声明 `outputs`**：Agent 跑完知道该读哪个文件，不用 `ls` 猜。
- **失败必须有非零退出码 + `错误: ` 前缀**：Agent 靠这两点判断成败，不许静默成功。
- **报错要给下一步**：缺表、缺 Python、目录不可写，都直接打印可复制的修复命令。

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
- [ ] 逐句说话人：接上 `book` 产物，让阅读器直接显示每句是谁说的
- [x] ~~建立角色名 → gunId 的独立查找命令~~（已由 `scan` 命令内置，见 `lib/commands/scan.js` 的 `resolveCharacter`）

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
