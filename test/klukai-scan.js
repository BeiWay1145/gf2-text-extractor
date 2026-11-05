#!/usr/bin/env node
/**
 * 可露凯剧情扫描薄壳（历史入口）
 *
 * 自 0.7.x 起真正的实现搬到 lib/commands/scan.js，本脚本只做参数转发，
 * 保持 test/klukai-scan.js 这个老路径还能跑。
 *
 * 新代码请直接用通用扫描器：
 *   node gf2-text-extractor.js scan --name <角色名> --data <Data> --out <目录> --md
 *
 * 用法（与旧版兼容）:
 *   node test/klukai-scan.js --data "<游戏Data目录>" --out ./out [--md <文件>]
 *   node test/klukai-scan.js --out ./out          # 复用已提取的文本表
 *
 * 退出码: 0 = 正常完成；1 = 出错
 */
'use strict';
const path = require('path');
const { run } = require('../lib/commands/scan');

const argv = process.argv.slice(2);
const opts = { data: null, out: null, name: '可露凯', md: false, jsonOut: null, mdOut: null };
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--data') opts.data = argv[++i];
  else if (argv[i] === '--out') opts.out = argv[++i];
  else if (argv[i] === '--name') opts.name = argv[++i];
  else if (argv[i] === '--gunId') opts.gunId = argv[++i];
  else if (argv[i] === '--alias') opts.alias = argv[++i];
  else if (argv[i] === '--json') opts.jsonOut = argv[++i];
  else if (argv[i] === '--md') {
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) { opts.md = next; i++; } else opts.md = true;
  }
}
if (!opts.data) {
  console.error('错误: scan 需要 --data <游戏Data目录>（剧情内容表无法从输出目录还原）');
  process.exit(1);
}
if (!opts.jsonOut && opts.out) opts.jsonOut = path.join(opts.out, '可露凯_plot_index.json');
if (!opts.mdOut && typeof opts.md === 'string') opts.mdOut = opts.md;

const ok = run(opts);
if (ok === false && !process.exitCode) process.exitCode = 1;
