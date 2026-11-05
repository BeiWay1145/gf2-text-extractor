# 给 AI Agent 的使用说明

你在一个《少女前线2：追放》游戏文本提取器的仓库里。**先读这一页，再动手。**
这一页不是给人看的介绍（那在 README.md），是给你省掉试错成本的操作须知。

## 一、三十秒上手

```bash
# 1. 环境有没有问题（缺什么、怎么修，它会直接说）
node gf2-text-extractor.js doctor

# 2. 有哪些命令、吃什么参数、吐哪些文件（机器可读，别去 parse 帮助文本）
node gf2-text-extractor.js describe
```

这两条是只读的，随时可跑，不会写文件。

## 二、磁盘上有什么

| 位置 | 是什么 |
|---|---|
| `D:/Code/Reasonix_Projects/gf2-text-extractor/` | 本仓库（Node，零运行时依赖，`node` 直接跑） |
| `/e/GF2Exilium/GF2 Game/GF2_Exilium_Data/LocalCache/Data/` | 游戏原始数据（`Table/` 2288 项 + `AssetBundles_Windows/` 9613 项，共约 90 GB） |
| `<Data>/../../gf2_export/` | 默认输出目录。**注意它不在仓库里**，在游戏目录旁边 |
| `reports/` | 历史扫描产物（`klukai_plot_index.json` 等），已无代码引用，可当基线数据看 |

游戏数据目录**不在仓库内**，也不该被复制进仓库。要用 `--data` 指过去。

## 三、硬约束（踩过坑的）

1. **不要 `npm install`**。这个项目零运行时依赖，加依赖会被 PR 打回。
2. **不要改 `package.json` 的 `files` 字段**。它决定了 npm 包里有什么；漏了 `lib/` 会导致装了但跑不了（0.7.0 修过一次）。
3. **路径拼接一律走 `lib/tables.js`**（`resolveTableFile` / `requireTableFile` / `tableDirCandidates` / `loadTextMap`）。别写 `path.join(data, 'Table', ...)`——扁平布局下会失败。
4. **命令清单一处维护**：加命令改 `lib/commands-map.js`，帮助文本和 `describe` 会自动跟上。别在 `lib/cli.js` 里手写命令清单。
5. **失败要非零退出码 + `错误: ` 前缀**（用 `require('./lib/cli').fail(msg)`）。静默成功是 bug。
6. **不要写死角色名**。任何「可露凯」字样出现在通用代码里都是缺陷，用 `scan --name` 的参数化版本。

## 四、数据表的结构（别去猜字段，这里写清了）

`decodeTable(buf)` 返回 `{'1': [...]}` 的**包装对象，不是数组**。
每行是 `{t:'msg', v:{'1':[...], '2':[...]}}` 这种 protobuf 节点，取值：

```js
const m = item.v || item;
const a = m[key];
if (!a || !a[0]) return null;
const v = a[0];
if (v.t === 'varint' || v.t === 'str') return String(v.v);
if (v.t === 'msg') return v.v && v.v['1'] ? String(v.v['1'][0].v) : null;
```

关键表：

| 表 | 行数 | 字段 |
|---|---|---|
| `LangPackageTableCnData` | 518,230 | `{Id, Content}`。**是纯数组，不是包装对象**（唯一例外） |
| `AvgContentData` | 174,916 | f1=行id（9位=6位段号+3位序号）、f2=男指文本id、f3=女指文本id。**无 speaker** |
| `Avg3dContentData` | 23,114 | 同上。**和 2D 表同段号内容完全不同，文本 id 交集为 0** |
| `AvgPlotData` | 1,973 | f1=剧情id、f2=代号（如 T01001）、f5=类别、f6=stageId |
| `LoveAvgData` | 408 | f1=剧情id、f3=gunId、f4=集数、f5=标题文本id |
| `GunData` | 68 | f1=gunId、f2=name、f3=nameCn、f5=code、f11=characterId |
| `DialoguePageData` | 2,366 | f2=组id、f3=说话人、f8/f9=台词。**这个才有 speaker** |
| `VoiceLoveData` | 2,641 | f1=id、f2=gunId、f5=标题、f6=内容 |

段号换算在 `lib/plot-segment-map.js`，**严格映射无兜底**：M/MA/D/SA/AA→1、A→2、P/F→3（撞号）、T→5、E/EA→6。
不要做 1–9 全前缀兜底，会静默串到别的剧情。

## 五、几个会让你误判的陷阱

- **段号猜错时「0 命中」不是否定证据**。要先用 `AvgPlotData` 反查代号、再换段号。
- **同名剧情标题不能用来反查角色**。「铭契」（文本 id 23413）68 个角色共用。
- **2D/3D 两张表要都查**。只查一张会漏一半（501005、501006、誓约、皮肤段只在 3D 表里）。
- **判定一段剧情讲什么之前，读完整个段**。有的段前 7 行是日常，第 8 行才进正题。
- **`export plots` 的 `speaker` 基本是 null**，因为内容表没有说话人字段。要逐句说话人只能走 `book`。
- **bash 里的 `/tmp` 在 Windows 上会被解析成 Temp 目录**，读产物要先 `cd` 进去再用相对路径。

## 六、改了东西怎么验

```bash
node --check <你改的文件>                                  # 语法
node test/character-scan.js                                # 扫描器纯函数单测（13 项，不需要游戏数据）
node test/character-scan.js --data "<Data>"                # 加 5 组端到端（需要游戏数据）
node test/acceptance.js                                    # 整体验收
node gf2-text-extractor.js doctor                          # 环境没坏
```

**提交前必须自己跑过并贴出实际输出。** 说「应该没问题」不算。

## 七、代码风格

- 注释说**为什么**，不说**做什么**。一行注释解释「这里为什么这么写」比解释「这行在干嘛」有用得多。
- 面向用户的输出全中文，标识符全英文。
- 不引入构建步骤，不用 TypeScript，不用框架。`node` 能跑就行。

## 八、当前版本

`0.8.0`。命令清单见 `node gf2-text-extractor.js describe`。
历史改动见 `CHANGELOG.md`，架构与模块清单见 `HANDOFF.md`，验收口径见 `ACCEPTANCE.md`。
