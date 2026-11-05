// 命令注册表 —— 唯一的命令清单来源。
//
// 为什么要有这个文件：
// 老的 printHelp() 是手写的一大段字符串，命令、选项、产物名散落在三处
// （帮助文本、主程序的 switch、README），改一处忘一处。
// Agent 想自己发现「这个工具有哪些命令、每个命令吃什么参数、吐什么文件」时，
// 只能去 parse 帮助文本，极易出错。
//
// 现在：命令元数据只在这里写一次。
//   - printHelp() 从它渲染人类看的帮助
//   - `describe` 命令把它整个 dump 成 JSON，供 Agent 直接读取
//   - 每个命令声明 `outputs`，Agent 跑完就知道该读哪个文件
'use strict';

/** 全局选项（所有命令通用） */
const GLOBAL_OPTIONS = [
  { flag: '--data <目录>', key: 'data', desc: '数据目录（含 Table/ 子目录，或 *.bytes 平铺的导出目录）' },
  { flag: '--out <目录>', key: 'out', desc: '输出目录（默认 <Data>/../../gf2_export）' },
  { flag: '--lang <代码>', key: 'lang', desc: '语言代码，默认 Cn（可试 Jajp/Enus 等）', default: 'Cn' },
  { flag: '--force', key: 'force', desc: '强制重新解包（忽略缓存）', type: 'boolean' },
  { flag: '--python <路径>', key: 'python', desc: '指定装了 UnityPy 的 Python（不指定则自动探测，见 lib/python.js）' },
  { flag: '-h, --help', key: 'help', desc: '显示帮助' },
];

const COMMANDS = [
  {
    name: 'auto',
    summary: '自动模式（默认，不带命令时执行）：探测游戏目录 → 有缓存用缓存，否则跑完整管线',
    options: ['--force'],
    outputs: ['（同 all）'],
    needsPython: false,
  },
  {
    name: 'story',
    summary: '解析 LangPackageTable 文本表（50 万+ 条剧情/台词/UI 文本）',
    options: ['--lang'],
    outputs: ['LangPackageTableCnData.json', 'LangPackageTableCnBuiltinData.json'],
    needsPython: false,
  },
  {
    name: 'roles',
    summary: '生成角色档案（68 个自机角色：简介 / 台词 / 好感语音 / 日志）',
    options: [],
    outputs: ['roles.json'],
    needsPython: false,
  },
  {
    name: 'npc',
    summary: '生成 NPC 对话档案（DialoguePage 说话人标注台词）',
    options: [],
    outputs: ['npc.json'],
    needsPython: false,
  },
  {
    name: 'timeline',
    summary: '生成角色剧情时间线（按角色名匹配全部剧情台词，167 名）',
    options: [],
    outputs: ['timeline.json'],
    needsPython: false,
  },
  {
    name: 'scan',
    summary: '通用角色剧情扫描：给定任意角色名，扫出她/他出现的全部剧情段并判定主演/客串',
    options: ['--name <角色名>', '--gunId <数字>', '--alias <词1,词2>', '--md'],
    outputs: ['<角色名>_plot_index.json', '<角色名>_plot_index.md（加 --md 时）'],
    needsPython: false,
    agentHint: '想了解某个角色在游戏里所有出场时优先用这个，比 timeline 精确（会做主演/客串判定并给依据）。',
  },
  {
    name: 'table',
    summary: '通用表解码：--name 指定任意 .bytes 表名，输出整表 JSON',
    options: ['--name <表名>'],
    outputs: ['<表名>.json'],
    needsPython: false,
  },
  {
    name: 'ab',
    summary: '解密 AssetBundle（前 32KB XOR，输出 ab_decrypted_output/）',
    options: [],
    outputs: ['ab_decrypted_output/'],
    needsPython: false,
  },
  {
    name: 'export',
    summary: '导出剧情为可直接读的 JSON',
    subcommands: [
      { name: 'books', summary: 'Utage 剧本书（含逐句说话人）', options: [], outputs: ['utage剧本书_说话人.json'] },
      { name: 'plots', summary: '任意剧情段全文', options: ['--segments <段号列表>', '--from-index <索引JSON>', '--readable <目录>'], outputs: ['plots.json', '<readable>/<集名>_<段号>.txt'] },
    ],
    needsPython: true,
    needsPythonNote: 'export books 需要',
  },
  {
    name: 'utage',
    summary: '提取 3D 演出剧本（bundle → DialogueTask → 说话人台词）',
    options: [],
    outputs: ['utage剧本_3d演出.json', '对话组全集.json'],
    needsPython: true,
  },
  {
    name: 'book',
    summary: '提取 Utage .book 剧本书（逐句说话人 + 立绘 ID + 台词）',
    options: [],
    outputs: ['utage剧本书_说话人.json'],
    needsPython: true,
  },
  {
    name: 'web',
    summary: '启动本地浏览与检索界面（角色 / 剧情 / 全文检索）',
    options: ['--port <端口>', '--stay'],
    outputs: ['（HTTP 服务，不产文件）'],
    needsPython: false,
    agentHint: '用户想「自己点着看」时用这个；启动后把打印出的 URL 给用户。',
  },
  {
    name: 'all',
    summary: '完整管线（story + roles + npc + timeline）',
    options: ['--lang'],
    outputs: ['roles.json', 'npc.json', 'timeline.json', 'LangPackageTableCnData.json'],
    needsPython: false,
  },
  {
    name: 'doctor',
    summary: '环境自检：数据目录 / 表是否齐 / 输出目录可写 / Python+UnityPy / 已有产物，失败项直接给修复命令',
    options: ['--json'],
    outputs: ['stdout 报告（--json 时输出结构化 JSON）'],
    needsPython: false,
    agentHint: '接手仓库或命令跑不起来时先跑这个，比逐条试错快。',
  },
  {
    name: 'describe',
    summary: '把本注册表 dump 成 JSON（Agent 自发现用，不读帮助文本）',
    options: [],
    outputs: ['stdout JSON'],
    needsPython: false,
    agentHint: '不确定有哪些命令 / 参数 / 产物时先跑这个。',
  },
];

/** Agent 友好的机器可读清单 */
function manifest() {
  return {
    name: 'gf2-text-extractor',
    version: require('../package.json').version,
    description: '《少女前线2：追放》游戏文本提取器',
    entry: 'node gf2-text-extractor.js <命令> [选项]',
    globalOptions: GLOBAL_OPTIONS,
    commands: COMMANDS,
    exitCodes: {
      0: '成功',
      1: '失败（参数错误 / 文件缺失 / 数据解析失败，stderr 有「错误: ...」）',
    },
    environment: {
      GF2_PYTHON: '指定装了 UnityPy 的 Python 解释器路径（等价于 --python）',
      NO_PAUSE: '设为任意值可跳过 Windows 下的按任意键暂停',
      CI: '设为任意值可跳过 Windows 下的按任意键暂停',
    },
    layouts: {
      standard: '<Data>/Table/*.bytes + <Data>/AssetBundles_Windows/',
      flat: '<目录>/*.bytes 直接平铺（导出/精简后的数据）',
    },
    dataDirHint: '游戏数据目录通常是 <游戏根>/GF2_Exilium_Data/LocalCache/Data；不传 --data 时会从当前目录向上 6 层自动探测',
  };
}

module.exports = { COMMANDS, GLOBAL_OPTIONS, manifest };
