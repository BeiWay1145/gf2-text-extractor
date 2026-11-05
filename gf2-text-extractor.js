#!/usr/bin/env node
/**
 * GF2 Text Extractor —— 《少女前线2：追放》游戏文本提取器
 * 零依赖 Node.js 单文件 CLI
 *
 * 用法:
 *   node gf2-text-extractor.js story    --data <Data目录> [--out <输出目录>] [--lang Cn]
 *   node gf2-text-extractor.js roles    --data <Data目录> [--out <输出目录>]
 *   node gf2-text-extractor.js npc      --data <Data目录> [--out <输出目录>]
 *   node gf2-text-extractor.js timeline --data <Data目录> [--out <输出目录>]
 *   node gf2-text-extractor.js all      --data <Data目录> [--out <输出目录>]
 *   node gf2-text-extractor.js table    --data <Data目录> --name <表名> [--out <输出目录>]
 *   node gf2-text-extractor.js ab       --data <Data目录> [--out <输出目录>]
 *
 * --data 指向游戏 Data 目录（含 Table/ 与 AssetBundles_Windows/ 子目录），
 *        即 <游戏根>/GF2_Exilium_Data/LocalCache/Data
 * 未指定 --data 时自动探测当前目录向上 6 层内的 GF2_Exilium_Data/LocalCache/Data
 */
'use strict';
const fs = require('fs');
const path = require('path');

const { findDataDir } = require('./lib/find-data');
const { ensureDir } = require('./lib/util');
const { printHelp, fail } = require('./lib/cli');
const { isFlatLayout } = require('./lib/tables');
const { cmdStory } = require('./lib/commands/story');
const { cmdTable } = require('./lib/commands/table');
const { cmdRoles } = require('./lib/commands/roles');
const { cmdNpc } = require('./lib/commands/npc');
const { cmdTimeline } = require('./lib/commands/timeline');
const { cmdAb } = require('./lib/commands/ab');
const { cmdUtage } = require('./lib/commands/utage');
const { cmdBook } = require('./lib/commands/book');
const { cmdExport } = require('./lib/commands/export');
const { cmdAll } = require('./lib/commands/all');
const { cmdAuto } = require('./lib/commands/auto');

async function main() {
  const argv = process.argv.slice(2);
  const args = { data: null, out: null, lang: 'Cn', name: null, port: 0, force: false };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--data') args.data = argv[++i];
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--lang') args.lang = argv[++i];
    else if (a === '--name') args.name = argv[++i];
    else if (a === '--port') args.port = parseInt(argv[++i], 10) || 0;
    else if (a === '--force') args.force = true;
    else if (a === '--segments') args.segments = argv[++i];
    else if (a === '--from-index') args.fromIndex = argv[++i];
    else if (a === '--tables') args.tables = argv[++i];
    else if (a === '--readable') args.readable = argv[++i];
    else if (a === '-h' || a === '--help') { printHelp(); return; }
    else positional.push(a);
  }
  const cmd = positional[0] || 'auto';
  // export 的第一个位置参数是子类型（books / plots）
  if (cmd === 'export' && positional[1]) args.name = positional[1];
  if (cmd === 'help') { printHelp(); return; }

  // auto 模式：无需 data 校验（内部处理），其余命令需要
  if (cmd !== 'auto') {
    if (!args.data) {
      args.data = findDataDir(process.cwd());
      if (!args.data) {
        console.log('错误: 无法自动定位游戏 Data 目录，请用 --data 指定（含 Table/ 子目录的目录）');
        process.exit(1);
      }
      console.log('自动探测 Data 目录: ' + args.data);
    }
    // 支持两种布局：标准游戏目录（有 Table/ 子目录）与扁平导出目录
    // （如 _data/raw-bytes/ 直接放着 *.bytes 文件）
    if (!fs.existsSync(args.data)) {
      console.log('错误: --data 目录不存在: ' + args.data);
      process.exit(1);
    }
    const hasFlat = isFlatLayout(args.data);
    const hasBundles = ['bundles', 'AssetBundles_Windows', 'AssetBundles_Android']
      .some(d => fs.existsSync(path.join(args.data, d)));
    if (!hasFlat && !hasBundles) {
      console.log('错误: --data 目录下没有可识别的数据（Table/ 或 *.bytes 或 AssetBundles_Windows/）: ' + args.data);
      process.exit(1);
    }
    args.out = args.out || path.resolve(args.data, '..', '..', 'gf2_export');
    ensureDir(args.out);
  }

  // 各命令失败时返回 false 或调用 fail()（会置 exitCode=1）
  let ok = true;
  switch (cmd) {
    case 'story': ok = await cmdStory(args); break;
    case 'table': ok = await cmdTable(args); break;
    case 'roles': ok = await cmdRoles(args); break;
    case 'npc': ok = await cmdNpc(args); break;
    case 'timeline': ok = await cmdTimeline(args); break;
    case 'ab': ok = await cmdAb(args); break;
    case 'utage': ok = await cmdUtage(args); break;
    case 'book': ok = await cmdBook(args); break;
    case 'export': ok = await cmdExport(args); break;
    case 'all': ok = await cmdAll(args); break;
    case 'auto': ok = await cmdAuto(args); break;
    default:
      console.log('未知命令: ' + cmd);
      printHelp();
      process.exit(1);
  }
  if (ok === false && !process.exitCode) process.exitCode = 1;
}

main().catch(e => { console.error('错误: ' + e.message); process.exit(1); });