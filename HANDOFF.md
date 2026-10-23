# 项目交接文档（2026-10-23）

> 本文档由上一轮对话整理，供接手者快速了解项目历史与当前状态。

---

## 一、项目是什么

**gf2-text-extractor** —— 《少女前线2：追放》游戏文本提取器。

- 仓库：https://github.com/BeiWay1145/gf2-text-extractor
- 本地路径：`D:/Code/Reasonix_Projects/gf2-text-extractor`
- 当前版本：**0.6.5**
- 最后推送：2026-08-22
- 技术栈：纯 Node.js（零依赖），可选 Python（UnityPy，用于进阶提取）

---

## 二、上一轮做了什么（按时间顺序）

### 阶段 1：起步（一次性）
- 从游戏 Data 目录解包 `LangPackageTable`，得到 46 万+ 条文本
- 生成角色档案（64 名自机）、NPC 档案（156 说话人）、剧情时间线（158 角色）
- 做了本地阅读器（Node 无依赖 web server）
- 打包 exe（node SEA）
- 建 GitHub 仓库并发布

### 阶段 2：阅读器改进
- 侧栏按【自机/NPC】分组折叠 + 角色名搜索过滤
- 角色详情页内增加「在当前角色文本中搜索」
- README 修正散爆网址、加 powered-by 标识、新增 CHANGELOG
- exe 缓存：Data 未变化时跳过解包直接启动

### 阶段 3：Utage 剧本提取（3D 演出）
- 定位到 Utage 剧本存储在 AssetBundle 的 `DialogueTask` 里
- 通过 `Groupid` 链路关联到 `DialoguePageData`
- 产出：活动 ChapterA22，29 名角色 / 1007 条带说话人台词

### 阶段 4：剧情播放器（最大的一次）
- 语音音频提取（ACB → wav）
- 按章节还原完整剧情脚本 + 索引
- 构建播放器：历史 log、UI 隐藏、自动播放、快进倍速、逐句/全部跳过、立绘差分、打字机效果、BGE 音效
- 产出：`player.html`（11 KB）+ `reader_index.html`（32.6 KB）+ `tools/gen_player_data.js`

### 阶段 5：数据补全
- 追加「全剧本台词」：GitHub 解包仓库 1979 个 Utage 剧本 → 107,507 条台词 / 164 说话人
- 追加「新章剧情 2025.8 后」：本地 3.0.3531（2026-08）AvgContent 新章全文 56,934 条（主线 16-24 + 活动 24-32 + 特别章 99）

---

## 三、当前文件清单

| 文件 | 大小 | 作用 |
|---|---|---|
| `gf2-text-extractor.js` | 93.7 KB | **主程序**（CLI + 服务端） |
| `gf2-reader.js` | 5.1 KB | 阅读器启动器 |
| `reader_index.html` | 32.6 KB | **阅读器前端** |
| `player.html` | 11.0 KB | **剧情播放器前端** |
| `gf2-text-extractor.tpl.js` | 49.6 KB | 模板（SEA 打包用） |
| `scripts/build-sea.js` | 1.7 KB | SEA 打包脚本 |
| `tools/utage_extract.py` | 3.1 KB | Utage 剧本提取（Python+UnityPy） |
| `tools/extract_audio.js` | 2.5 KB | 音频提取 |
| `tools/extract_avatars.py` | 2.3 KB | 立绘提取 |
| `tools/gen_player_data.js` | 2.3 KB | 播放器数据生成 |

**注意：根目录有 4 个 `tools_*.js/py` 与 `tools/` 下同名文件重复**（历史遗留），这是重构应清理的对象。

---

## 四、已知问题

| # | 问题 | 状态 |
|---|---|---|
| 1 | 根目录 4 个 `tools_*` 与 `tools/` 下文件重复 | 待清理 |
| 2 | 主程序 `gf2-text-extractor.js` 93.7 KB 单文件，职责过多 | 待重构 |
| 3 | 播放器前端与阅读器前端耦合在同一服务 | 待拆分 |
| 4 | Python 工具需要 UnityPy，未做依赖检查 | 待改进 |
| 5 | 无测试 | 待补 |

---

## 五、本次任务要求（用户明确）

1. **先重构**
2. **写 todo list**
3. **去掉剧情播放器等「给人看的前端」功能**
4. **目标是让 Agent 能直接读取数据**（机器可读优先）

### 关键理解

用户的原话：「剧情播放器什么的让人看的前端等功能去掉，让 agent 能读取就好」

**这意味着：**
- `player.html`、`reader_index.html` 这类给人看的 UI 可以移除或降级
- 数据输出格式要**对 Agent 友好**（JSON / JSONL / 结构化纯文本）
- CLI 参数要清晰，能让脚本化调用
- 不需要 web server（除非为了兼容）

**但要保留：**
- 所有提取能力（story / roles / npc / timeline / utage / table / ab）
- 数据完整性

---

## 六、用户的原始需求（解释为什么做这个）

用户在做《少女前线2：追放》的 SillyTavern 角色卡（可露凯 / HK416），需要：
- 主线剧情全文
- **整备式剧情**（当前 wiki 拿不到）
- **誓约剧情（婚纱）**（当前 wiki 拿不到）

所以这个工具的核心价值是：**从游戏本地数据里抠出 wiki 上没有的文本**。

---

## 七、如何验证

1. 游戏本体：`E:/GF2Exilium`
2. Data 目录：`E:/GF2Exilium/GF2 Game/GF2_Exilium_Data/LocalCache/Data`
   - `Table/` —— 2288 项（LangPackageTable 来源）
   - `AssetBundles_Windows/` —— 9633 项（Utage 剧本 bundle 来源）
3. 跑 `node gf2-text-extractor.js story --data <Data目录>` 看输出
4. 输出默认到 `<Data>/../../gf2_export/`

---

## 八、Git 状态

- 当前分支：`master`
- 最新 commit：`b51c394` 之前的版本（2026-08-22）
- 仓库无未提交改动（刚克隆）
