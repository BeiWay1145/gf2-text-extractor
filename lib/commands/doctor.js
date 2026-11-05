// doctor 命令：环境自检。
//
// 为什么值得单独做一个命令：
// Agent 接手这个仓库时，最先卡住的从来不是「怎么用」，而是「为什么跑不起来」——
// python 没装 UnityPy、数据目录找错、缓存目录权限不对、表缺了几个文件。
// 这些都能一次性查出来，就不该让 Agent 靠反复试错去猜。
//
// 输出设计：每条检查给 ✅/❌ + 一句话结论 + 失败时的**可直接执行的修复命令**。
// --json 时输出结构化结果，便于 Agent 解析。
'use strict';
const fs = require('fs');
const path = require('path');
const { findDataDir } = require('../find-data');
const { tableDirCandidates, isFlatLayout } = require('../tables');
const { findBundleDir } = require('./ab');
const { findUnityPyPython } = require('../python');
const { fail } = require('../cli');

// 核心表：缺了它们大部分命令都跑不了
const CORE_TABLES = [
  ['LangPackageTableCnData.bytes', '全量文本表（51.8 万条台词/UI 文本），story / scan / timeline / export 都要'],
  ['LangPackageTableCnBuiltinData.bytes', '内置文本表（71 条）'],
  ['GunData.bytes', '角色表（68 个自机），roles / scan / timeline 要靠它认人'],
  ['AvgContentData.bytes', '2D 剧情内容表（17.5 万行），scan / export plots 要'],
  ['Avg3dContentData.bytes', '3D 剧情内容表（2.3 万行），scan / export plots 要'],
  ['AvgPlotData.bytes', '剧情目录表（1,973 条），段号换算要'],
  ['LoveAvgData.bytes', '好感剧情表（408 条），scan 的专属归属判定要'],
  ['DialoguePageData.bytes', '对话组表（2,366 条），utage / npc 要'],
];

const OPTIONAL_TABLES = [
  ['StoryData.bytes', '剧情节点表'],
  ['VoiceLoveData.bytes', '好感语音表（2,641 条）'],
  ['CharacterDailyData.bytes', '日常看板表（277 条）'],
  ['CharacterVoiceData.bytes', '角色语音表（49 条）'],
];

function check(name, ok, detail, fix) {
  return { name, ok: !!ok, detail: detail || '', fix: ok ? null : (fix || null) };
}

async function cmdDoctor(opts) {
  const asJson = !!opts.json;
  const results = [];
  const notes = [];

  // 1. Node 版本
  const major = parseInt(process.versions.node.split('.')[0], 10);
  results.push(check('Node.js 版本 ≥ 20', major >= 20,
    '当前 v' + process.versions.node,
    '升级 Node.js：https://nodejs.org/ （engines 要求 >=20）'));

  // 2. 数据目录
  let dataDir = opts.data || findDataDir(process.cwd());
  const dataOk = dataDir && fs.existsSync(dataDir);
  results.push(check('游戏数据目录', dataOk,
    dataDir || '（未找到）',
    '显式指定：--data "<游戏根>/GF2_Exilium_Data/LocalCache/Data"'));

  // 3. 布局
  let layout = null;
  if (dataOk) {
    const flat = isFlatLayout(dataDir);
    const hasBundles = !!findBundleDir(dataDir);
    layout = flat ? 'flat' : (hasBundles ? 'standard' : 'unknown');
    results.push(check('数据布局', layout !== 'unknown',
      flat ? '扁平布局（*.bytes 直接平铺）' : (hasBundles ? '标准布局（Table/ + AssetBundles_*/）' : '无法识别'),
      '目录里应有 Table/*.bytes 或直接平铺的 *.bytes'));
  }

  // 4. 表目录与核心表
  let tableDir = null;
  if (dataOk) {
    for (const c of tableDirCandidates(dataDir)) {
      if (fs.existsSync(path.join(c, 'LangPackageTableCnData.bytes'))) { tableDir = c; break; }
    }
    if (!tableDir) {
      for (const c of tableDirCandidates(dataDir)) {
        let n = 0;
        try { n = fs.readdirSync(c).filter(f => f.endsWith('.bytes')).length; } catch (e) {}
        if (n > 0) { tableDir = c; break; }
      }
    }
    results.push(check('表目录', !!tableDir, tableDir || '（未找到任何 .bytes）',
      '确认 --data 指向的是 LocalCache/Data（里面有 Table/ 子目录）'));
  }

  if (tableDir) {
    const missing = [];
    for (const [f, why] of CORE_TABLES) {
      if (!fs.existsSync(path.join(tableDir, f))) missing.push(f + '（' + why + '）');
    }
    results.push(check('核心表齐全（' + CORE_TABLES.length + ' 张）', missing.length === 0,
      missing.length ? '缺 ' + missing.length + ' 张：' + missing.map(m => m.split('（')[0]).join(', ') : '全部就位',
      '确认游戏已更新到当前版本，或换一个完整的 Data 目录'));
    if (missing.length) notes.push('缺失的核心表详情：\n  - ' + missing.join('\n  - '));

    const present = OPTIONAL_TABLES.filter(([f]) => fs.existsSync(path.join(tableDir, f)));
    notes.push('可选表就位 ' + present.length + '/' + OPTIONAL_TABLES.length + '：' + present.map(p => p[0]).join(', '));
  }

  // 5. AssetBundle 目录（book / utage / ab / export books 要）
  if (dataOk) {
    const bd = findBundleDir(dataDir);
    let bundleCount = 0;
    if (bd) { try { bundleCount = fs.readdirSync(bd).filter(f => f.endsWith('.bundle')).length; } catch (e) {} }
    results.push(check('AssetBundle 目录', !!bd,
      bd ? bd + '（' + bundleCount + ' 个 .bundle）' : '（未找到）',
      '只影响 book / utage / ab / export books；其余命令不需要'));

    // 6. 输出目录
    const outDir = opts.out || path.resolve(dataDir, '..', '..', 'gf2_export');
    let outOk = false, writable = false;
    try {
      fs.mkdirSync(outDir, { recursive: true });
      outOk = fs.existsSync(outDir);
      const probe = path.join(outDir, '.write_probe');
      fs.writeFileSync(probe, 'x'); fs.unlinkSync(probe);
      writable = true;
    } catch (e) { writable = false; }
    results.push(check('输出目录可写', outOk && writable, outDir,
      '换一个可写目录：--out <其他路径>'));

    // 7. 已有的提取产物
    const artifacts = [
      ['LangPackageTableCnData.json', 'story'],
      ['roles.json', 'roles'],
      ['npc.json', 'npc'],
      ['timeline.json', 'timeline'],
    ];
    const have = artifacts.filter(([f]) => outOk && fs.existsSync(path.join(outDir, f)));
    const lack = artifacts.filter(([f]) => !(outOk && fs.existsSync(path.join(outDir, f))));
    results.push(check('提取产物', lack.length === 0,
      have.length + '/' + artifacts.length + ' 就位' + (lack.length ? '，缺：' + lack.map(l => l[0]).join(', ') : ''),
      lack.length ? '跑一遍完整管线：node gf2-text-extractor.js all --data "<Data>" --out "<该目录>"' : null));
    results.push(check('  └ Web 界面可用', have.length > 0,
      have.length > 0 ? '有产物就能起 web' : '需要先有产物',
      'node gf2-text-extractor.js web --out "' + outDir + '" --port 5231 --stay'));
  }

  // 8. Python + UnityPy
  const py = findUnityPyPython(opts);
  const pyOk = !!(py && py.cmd);
  results.push(check('Python + UnityPy（book / utage 需要）', pyOk,
    pyOk ? py.cmd + ' ' + py.prefixArgs.join(' ') + '（UnityPy ' + py.version + '）'
         : '未找到（试过：' + ((py && py.checked) || []).join(', ') + '）',
    '指定已装好的：--python "C:\\...\\python.exe"，或 pip install UnityPy，或设 GF2_PYTHON'));
  if (!pyOk) notes.push('Python 只影响 book / utage / export books；其余命令零依赖，可以不用管。');

  // 汇总
  const failed = results.filter(r => !r.ok);

  if (asJson) {
    const payload = {
      ok: failed.length === 0 || failed.every(f => /Python|AssetBundle/.test(f.name)),
      blockerCount: failed.length,
      results,
      notes,
      resolved: { dataDir, tableDir, layout, outDir: opts.out || (dataDir ? path.resolve(dataDir, '..', '..', 'gf2_export') : null) },
    };
    process.stdout.write(JSON.stringify(payload, null, 2) + '\n');
  } else {
    console.log('==== 环境自检 ====');
    console.log('');
    for (const r of results) {
      console.log((r.ok ? '✅ ' : '❌ ') + r.name);
      if (r.detail) console.log('     ' + r.detail);
      if (r.fix) console.log('     → ' + r.fix);
    }
    console.log('');
    if (notes.length) {
      for (const n of notes) { console.log('· ' + n); }
      console.log('');
    }
    if (failed.length === 0) {
      console.log('全部通过。可以跑: node gf2-text-extractor.js all');
    } else {
      console.log('有 ' + failed.length + ' 项需要处理（带 → 的是修复命令）。');
    }
  }

  // 只有「环境本身有问题」才算错误退出。
  // 不算阻塞的：Python/AssetBundle（只影响部分命令）、提取产物（只是还没跑过，不是坏了）。
  const NOT_BLOCKING = /Python|AssetBundle|提取产物/;
  const blockers = failed.filter(r => !NOT_BLOCKING.test(r.name));
  if (blockers.length) return fail(blockers.length + ' 项阻塞级检查未通过');
  return true;
}

module.exports = { cmdDoctor };
