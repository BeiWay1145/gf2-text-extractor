// auto 命令：探测 Data → 解包（带缓存）→ 启动阅读器
'use strict';
const fs = require('fs');
const path = require('path');
const { findDataDir } = require('../find-data');
const { ensureDir } = require('../util');
const { cmdAll } = require('./all');
const { MANIFEST_NAME, cacheIsValid, writeManifest } = require('../manifest');
const { startReader } = require('../reader');
const { printHelp, pauseIfWindows } = require('../cli');

async function cmdAuto(opts) {
  console.log('==============================================');
  console.log(' GF2 追放 文本提取器 · 自动模式');
  console.log('==============================================');
  // 探测 Data 目录
  if (!opts.data) {
    opts.data = findDataDir(process.cwd());
    if (opts.data) console.log('自动探测到游戏 Data 目录: ' + opts.data);
    else {
      console.log('');
      console.log('未找到游戏 Data 目录（含 Table/ 子目录）。');
      console.log('请用命令行指定: gf2-text-extractor.exe all --data "<Data目录>"');
      console.log('Data 目录通常位于:');
      console.log('  <游戏根>/GF2_Exilium_Data/LocalCache/Data');
      console.log('');
      printHelp();
      pauseIfWindows();
      return;
    }
  }
  if (!fs.existsSync(path.join(opts.data, 'Table'))) {
    console.log('错误: --data 目录下没有 Table/ 子目录: ' + opts.data);
    pauseIfWindows();
    return;
  }
  opts.out = opts.out || path.resolve(opts.data, '..', '..', 'gf2_export');
  ensureDir(opts.out);
  // 缓存判断：Data 未变化且未强制 → 跳过解包
  if (opts.force) {
    console.log('--force 已指定，强制重新解包...');
    await cmdAll(opts);
    writeManifest(opts.out, opts.data);
  } else if (cacheIsValid(opts.out, opts.data)) {
    console.log('✔ 检测到游戏数据未变化，使用已有缓存（' + opts.out + '）');
    console.log('  如需强制重新解包，请加 --force 参数');
    const manifest = JSON.parse(fs.readFileSync(path.join(opts.out, MANIFEST_NAME), 'utf8'));
    console.log('  缓存生成时间: ' + manifest.generatedAt);
  } else {
    console.log('首次运行或游戏数据已更新，开始解包...');
    await cmdAll(opts);
    const m = writeManifest(opts.out, opts.data);
    console.log('✔ 已写入缓存清单（' + m.fileCount + ' 个数据文件）');
  }
  // 启动阅读器（默认端口，冲突则尝试下一个）
  const port = opts.port || 5231;
  try {
    startReader(opts.out, port);
  } catch (e) {
    console.log('阅读器启动失败: ' + e.message);
    pauseIfWindows();
  }
  // 保持进程（阅读器 HTTP 服务不退出）
}

module.exports = { cmdAuto };
