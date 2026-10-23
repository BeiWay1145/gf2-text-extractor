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
const { printHelp } = require('./lib/cli');
const { cmdStory } = require('./lib/commands/story');
const { cmdTable } = require('./lib/commands/table');
const { cmdRoles } = require('./lib/commands/roles');
const { cmdNpc } = require('./lib/commands/npc');
const { cmdTimeline } = require('./lib/commands/timeline');
const { cmdAb } = require('./lib/commands/ab');
const { cmdUtage } = require('./lib/commands/utage');
const { cmdBook } = require('./lib/commands/book');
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
    else if (a === '-h' || a === '--help') { printHelp(); return; }
    else positional.push(a);
  }
  const cmd = positional[0] || 'auto';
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
    if (!fs.existsSync(path.join(args.data, 'Table'))) {
      console.log('错误: --data 目录下没有 Table/ 子目录: ' + args.data);
      process.exit(1);
    }
    args.out = args.out || path.resolve(args.data, '..', '..', 'gf2_export');
    ensureDir(args.out);
  }

  switch (cmd) {
    case 'story': await cmdStory(args); break;
    case 'table': await cmdTable(args); break;
    case 'roles': await cmdRoles(args); break;
    case 'npc': await cmdNpc(args); break;
    case 'timeline': await cmdTimeline(args); break;
    case 'ab': await cmdAb(args); break;
    case 'utage': await cmdUtage(args); break;
    case 'book': await cmdBook(args); break;
    case 'all': await cmdAll(args); break;
    case 'auto': await cmdAuto(args); break;
    default:
      console.log('未知命令: ' + cmd);
      printHelp();
      process.exit(1);
  }
}

main().catch(e => { console.error('错误: ' + e.message); process.exit(1); });
