// CLI 通用：Windows 暂停 / 帮助文本 / 错误退出
'use strict';

/**
 * 打印错误并把退出码置为 1（不立即退出，让调用方走完 finally）
 * 自动化脚本 / CI 依赖这个退出码判断成败。
 */
function fail(msg) {
  console.error('错误: ' + msg);
  process.exitCode = 1;
  return false;
}

/** 打印警告（不影响退出码） */
function warn(msg) {
  console.warn('警告: ' + msg);
}

/**
 * Windows 下等用户按键再关窗。
 * 只在「交互式双击运行」时有意义：管道 / CI / 重定向时 stdin 不是 TTY，
 * 执行 pause 会永久挂住，所以必须先判 isTTY。
 */
function pauseIfWindows() {
  if (process.platform !== 'win32') return;
  if (!process.stdin.isTTY) return;         // 非交互环境直接返回
  if (process.env.CI || process.env.NO_PAUSE) return;
  try {
    const { execSync } = require('child_process');
    execSync('pause', { stdio: 'inherit', shell: 'cmd.exe' });
  } catch (e) { /* 忽略 */ }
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
  table    通用表解码（--name 指定表名）
  ab       解密 AssetBundle（XOR，输出 ab_decrypted_output）
  utage    提取 3D 演出剧本（bundle → DialogueTask → 说话人台词，需 Python+UnityPy）
  book     提取 Utage 剧本书（逐句说话人 + 立绘 ID + 台词，需 Python+UnityPy）
  export   导出剧情为可直接读的 JSON
             export books —— Utage 剧本书（含逐句说话人）
             export plots —— 任意剧情段全文（--segments 段号列表）
  all      完整管线（story + roles + npc + timeline）

选项:
  --data <目录>      数据目录（含 Table/ 子目录，或 *.bytes 平铺的导出目录）
  --out  <目录>      输出目录（默认 <Data>/../../gf2_export）
  --lang <代码>      语言代码，默认 Cn（可试 Jajp/Enus 等）
  --name <表名>      table 命令指定表名
  --segments <列表>  export plots 指定段号，逗号分隔，如 501001,1400101
  --from-index <j>   export plots 从索引 JSON 里取 protagonist 段
  --readable <目录>  export plots 同时输出人类可读 txt
  --force            强制重新解包（忽略缓存）
  -h, --help         显示帮助

示例:
  node gf2-text-extractor.js                 # 自动模式：有缓存跳过，无缓存则解包
  node gf2-text-extractor.js --force         # 强制重新解包
  node gf2-text-extractor.js all --data "<游戏Data目录>"
  node gf2-text-extractor.js story --lang Cn
  node gf2-text-extractor.js table --name AvgData
  node gf2-text-extractor.js export plots --data "<Data>" --out ./out --segments 501001 --readable ./out/readable
`);
}

module.exports = { fail, warn, pauseIfWindows, printHelp };
