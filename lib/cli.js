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

function pad(s, n) {
  // 按显示宽度补空格（CJK 算 2 宽），让帮助文本对齐
  let w = 0;
  for (const ch of s) w += /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 2 : 1;
  return s + ' '.repeat(Math.max(1, n - w));
}

/**
 * 打印帮助。
 * 内容全部来自 lib/commands-map.js 的注册表，不在这里手写命令清单——
 * 加命令只改注册表一处，帮助、`describe` 输出、README 才对得上。
 */
function printHelp() {
  const { COMMANDS, GLOBAL_OPTIONS } = require('./commands-map');
  const L = [];
  L.push('GF2 Text Extractor —— 《少女前线2：追放》游戏文本提取器（零依赖 Node CLI）');
  L.push('');
  L.push('用法: node gf2-text-extractor.js <命令> [选项]');
  L.push('');
  L.push('命令:');
  for (const c of COMMANDS) {
    const tag = c.needsPython ? '  [需 UnityPy]' : '';
    L.push('  ' + pad(c.name, 12) + c.summary + tag);
    if (c.subcommands) {
      for (const s of c.subcommands) L.push('  ' + pad('  ' + c.name + ' ' + s.name, 12) + s.summary);
    }
  }
  L.push('');
  L.push('选项:');
  for (const o of GLOBAL_OPTIONS) L.push('  ' + pad(o.flag, 20) + o.desc);
  L.push('  ' + pad('--name <值>', 20) + 'table 指定表名；scan 指定角色名');
  L.push('  ' + pad('--gunId <数字>', 20) + 'scan 直接指定 gunId，跳过名字解析');
  L.push('  ' + pad('--alias <词,词>', 20) + 'scan 追加别名（自动从 GunData 生成之外再补）');
  L.push('  ' + pad('--md', 20) + 'scan 同时输出 Markdown 报告');
  L.push('  ' + pad('--segments <列表>', 20) + 'export plots 指定段号，逗号分隔，如 501001,1400101');
  L.push('  ' + pad('--from-index <j>', 20) + 'export plots 从索引 JSON 里取 protagonist 段');
  L.push('  ' + pad('--readable <目录>', 20) + 'export plots 同时输出人类可读 txt');
  L.push('  ' + pad('--port <端口>', 20) + 'web 指定端口，默认 5231');
  L.push('  ' + pad('--stay', 20) + 'web 启动后阻塞进程（默认不阻塞，打印 URL 后返回）');
  L.push('');
  L.push('示例:');
  L.push('  node gf2-text-extractor.js                        # 自动模式：有缓存跳过，无缓存则解包');
  L.push('  node gf2-text-extractor.js all --data "<游戏Data目录>"');
  L.push('  node gf2-text-extractor.js scan --name 可露凯 --data "<Data>" --out ./out --md');
  L.push('  node gf2-text-extractor.js table --name AvgData');
  L.push('  node gf2-text-extractor.js export plots --data "<Data>" --out ./out --segments 501001 --readable ./out/readable');
  L.push('  node gf2-text-extractor.js web --out ./gf2_export --port 5231 --stay');
  L.push('');
  L.push('给 Agent 用: node gf2-text-extractor.js describe   # 输出机器可读的命令清单 JSON');
  console.log(L.join('\n'));
}

module.exports = { fail, warn, pauseIfWindows, printHelp };
