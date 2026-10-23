// CLI 通用：Windows 暂停 / 帮助文本
'use strict';

function pauseIfWindows() {
  if (process.platform === 'win32') {
    try {
      const { execSync } = require('child_process');
      execSync('pause', { stdio: 'inherit', shell: 'cmd.exe' });
    } catch (e) { /* 忽略 */ }
  }
}

function printHelp() {
  console.log(`
GF2 Text Extractor —— 《少女前线2：追放》游戏文本提取器（零依赖 Node CLI）

用法: node gf2-text-extractor.js <命令> [选项]

命令:
  auto     自动模式（默认）：探测游戏目录 → 解包（Data 未变化时用缓存）
  story    解析 LangPackageTable 文本表（50万+条剧情/台词/UI文本）
  roles    生成角色档案（自机角色：简介/台词/好感语音/日志）
  npc      生成 NPC 对话档案（DialoguePage 说话人标注台词）
  timeline 生成角色剧情时间线（按角色名匹配全部剧情台词）
  table    通用表解码（--name 指定 Table 下的表名）
  ab       解密 AssetBundle（XOR，输出 ab_decrypted_output）
  utage    提取 3D 演出剧本（bundle → DialogueTask → 说话人台词，需 Python+UnityPy）
  book     提取 Utage 剧本书（逐句说话人 + 立绘 ID + 台词，需 Python+UnityPy）
  export   导出剧情为可直接读的 JSON（books = 剧本书 / plots = 剧情段全文）
  all      完整管线（story + roles + npc + timeline）

选项:
  --data <目录>  游戏 Data 目录（含 Table/ 子目录）
  --out  <目录>  输出目录（默认 <Data>/../../gf2_export）
  --lang <代码>  语言代码，默认 Cn（可试 Jajp/Enus 等）
  --name <表名>  table 命令指定表名
  --force        强制重新解包（忽略缓存）
  -h, --help     显示帮助

示例:
  node gf2-text-extractor.js                 # 自动模式：有缓存跳过，无缓存则解包
  node gf2-text-extractor.js --force         # 强制重新解包
  node gf2-text-extractor.js all --data "<游戏Data目录>"   # 例: <游戏根>/GF2_Exilium_Data/LocalCache/Data
  node gf2-text-extractor.js story --lang Cn
  node gf2-text-extractor.js table --name AvgData
`);
}

module.exports = { pauseIfWindows, printHelp };
