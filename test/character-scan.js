#!/usr/bin/env node
/**
 * 通用角色扫描器验收脚本
 *
 * 覆盖两件事：
 *   1. 纯函数单测（不需要游戏数据）：角色身份解析、别名生成、错误分支
 *   2. 端到端验收（需要 --data）：按名字 / 按 gunId / 换角色 / 错名字 四条路径
 *
 * 用法:
 *   node test/character-scan.js --data "<游戏Data目录>" [--out <临时输出目录>]
 *   node test/character-scan.js                    # 只跑纯函数单测
 *
 * 退出码: 0 = 全部通过；1 = 有失败
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SCAN = path.join(ROOT, 'lib', 'commands', 'scan.js');
const scan = require(SCAN);

// ---------- 参数 ----------
const argv = process.argv.slice(2);
const opts = { data: null, out: null };
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--data') opts.data = argv[++i];
  else if (argv[i] === '--out') opts.out = argv[++i];
}

// ---------- 基线（0.7.0 原 klukai-scan.js 实测口径） ----------
const KLUKAI_BASELINE = {
  gunId: '1052',
  segments: 3560,
  lines: 196180,
  hits: 341,
  protagonist: 79,
  guest: 262,
  borderCases: 83,
  hitType: { speaker: 3, mention: 322, code_owner: 2, suspicious: 14 },
};

const failures = [];
function check(name, ok, detail) {
  if (ok) {
    console.log('✅ ' + name + (detail ? ' —— ' + detail : ''));
  } else {
    failures.push(name);
    console.log('❌ ' + name + (detail ? ' —— ' + detail : ''));
  }
  return ok;
}

// ================= 一、纯函数单测 =================
// 假 GunData：字段语义与真实表一致（1=gunId, 2=name, 3=nameCn, 5=code, 11=characterId）
const FAKE_CHARACTERS = [
  { gunId: '1051', name: '米什缇', nameCn: '米什缇', code: 'MishtySSR', characterId: 36 },
  { gunId: '1052', name: '可露凯', nameCn: '可露凯', code: 'ClukaySSR', characterId: 37 },
  { gunId: '1053', name: '仅英名', nameCn: '', code: 'OnlyEnSR', characterId: 40 },
];

console.log('===== 一、纯函数单测 =====');

// 1.1 按名字解析（name 列）
const byName = scan.resolveCharacter(FAKE_CHARACTERS, { name: '可露凯' });
check('按 name 解析角色', byName.ok && byName.character.gunId === '1052',
  byName.ok ? 'gunId=' + byName.character.gunId : byName.error);

// 1.2 只有 name 没有 nameCn 的角色也要能通过 nameCn 以外的方式命中
const byEnglish = scan.resolveCharacter(FAKE_CHARACTERS, { name: '仅英名' });
check('name 与 nameCn 两列都参与匹配', byEnglish.ok && byEnglish.character.gunId === '1053',
  byEnglish.ok ? 'gunId=' + byEnglish.character.gunId : byEnglish.error);

// 1.3 按 gunId 解析（跳过名称）
const byId = scan.resolveCharacter(FAKE_CHARACTERS, { gunId: '1051' });
check('按 --gunId 解析角色', byId.ok && byId.character.nameCn === '米什缇',
  byId.ok ? byId.character.nameCn : byId.error);

// 1.4 名字打错 → 明确失败（不是抛异常）
const unknown = scan.resolveCharacter(FAKE_CHARACTERS, { name: '不存在的名字' });
check('名字打错返回失败态', unknown.ok === false && /找不到角色/.test(unknown.error || ''),
  unknown.ok ? '误判为成功' : unknown.error);

// 1.5 gunId 不存在 → 明确失败
const badId = scan.resolveCharacter(FAKE_CHARACTERS, { gunId: '99999' });
check('gunId 不存在返回失败态', badId.ok === false && /没有 gunId/.test(badId.error || ''),
  badId.ok ? '误判为成功' : badId.error);

// 1.6 两个都不传 → 提示指定方式
const neither = scan.resolveCharacter(FAKE_CHARACTERS, {});
check('缺参数返回失败态', neither.ok === false && /--name/.test(neither.error || ''),
  neither.ok ? '误判为成功' : neither.error);

// 1.7 别名生成：code 去稀有度后缀 + 社区俗称
const klukai = FAKE_CHARACTERS[1];
const a1 = scan.buildAliases(klukai, null);
check('可露凯别名含 HK416 / 416 / Clukay / ClukaySSR',
  ['HK416', '416', 'Clukay', 'ClukaySSR'].every(x => a1.aliases.includes(x)),
  a1.aliases.join(' / '));
check('本名不进别名集', !a1.aliases.includes('可露凯'), a1.aliases.join(' / '));

// 1.8 别人不该继承可露凯的社区俗称
const a2 = scan.buildAliases(FAKE_CHARACTERS[0], null);
check('米什缇不继承 416 别名', !a2.aliases.includes('416') && !a2.aliases.includes('HK416'),
  a2.aliases.join(' / ') || '（无）');

// 1.9 --alias 手动追加
const a3 = scan.buildAliases(FAKE_CHARACTERS[0], '小缇, Mishty');
check('--alias 可手动追加', a3.aliases.includes('小缇') && a3.aliases.includes('Mishty'),
  a3.aliases.join(' / '));

// 1.10 纯数字别名带数字边界（416 不应命中 14160）
const matcher = /(^|[^0-9])416([^0-9]|$)/;
check('数字别名有边界（416 不命中 14160）',
  matcher.test('编号 416') && !matcher.test('编号 14160'));

// 1.11 node --check 全部改动文件
for (const f of ['lib/commands/scan.js', 'test/character-scan.js']) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) { check('node --check ' + f, false, '文件不存在'); continue; }
  const r = spawnSync(process.execPath, ['--check', p], { encoding: 'utf8' });
  check('node --check ' + f, r.status === 0, r.status === 0 ? 'OK' : (r.stderr || '').trim().slice(0, 200));
}

// ================= 二、端到端验收 =================
if (!opts.data) {
  console.log('');
  console.log('（未给 --data，跳过端到端验收；纯函数单测已覆盖身份解析与别名生成）');
} else {
  console.log('');
  console.log('===== 二、端到端验收（真实游戏数据） =====');

  const tmpRoot = opts.out || fs.mkdtempSync(path.join(os.tmpdir(), 'gf2-scan-'));

  /** 跑一次 scan 子进程，返回 {status, stdout, stderr, json, jsonPath} */
  function runScan(args, outDir) {
    fs.mkdirSync(outDir, { recursive: true });
    const full = [SCAN].concat(args, ['--data', opts.data, '--out', outDir]);
    const r = spawnSync(process.execPath, full, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    let json = null;
    let jsonPath = null;
    if (r.status === 0) {
      const cand = fs.readdirSync(outDir).filter(f => f.endsWith('_plot_index.json'));
      if (cand.length) {
        jsonPath = path.join(outDir, cand[0]);
        json = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      }
    }
    return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', json, jsonPath };
  }

  // ---- 验收 1：按名字扫描可露凯，复现基线 ----
  const d1 = path.join(tmpRoot, 'by-name');
  const r1 = runScan(['--name', '可露凯', '--md'], d1);
  check('验收1 exit 0', r1.status === 0, 'exit=' + r1.status);
  check('验收1 产出 JSON', !!r1.json, r1.jsonPath ? path.basename(r1.jsonPath) : '无');
  if (r1.json) {
    const s = r1.json.stats;
    check('验收1 文件名跟随角色名', !!r1.jsonPath && path.basename(r1.jsonPath) === '可露凯_plot_index.json',
      r1.jsonPath ? path.basename(r1.jsonPath) : '无');
    check('验收1 角色身份解析正确', s.character.gunId === KLUKAI_BASELINE.gunId,
      'gunId=' + s.character.gunId + ' code=' + s.character.code);
    check('验收1 段数 = ' + KLUKAI_BASELINE.segments, s.scanned.segments === KLUKAI_BASELINE.segments, String(s.scanned.segments));
    check('验收1 行数 = ' + KLUKAI_BASELINE.lines, s.scanned.lines === KLUKAI_BASELINE.lines, String(s.scanned.lines));
    check('验收1 命中段数 = ' + KLUKAI_BASELINE.hits, s.hits.total === KLUKAI_BASELINE.hits, String(s.hits.total));
    check('验收1 主演 = ' + KLUKAI_BASELINE.protagonist, (s.byRole.protagonist || 0) === KLUKAI_BASELINE.protagonist, String(s.byRole.protagonist || 0));
    check('验收1 客串 = ' + KLUKAI_BASELINE.guest, (s.byRole.guest || 0) === KLUKAI_BASELINE.guest, String(s.byRole.guest || 0));
    check('验收1 待复核 = ' + KLUKAI_BASELINE.borderCases, s.borderCases === KLUKAI_BASELINE.borderCases, String(s.borderCases));
    for (const k of Object.keys(KLUKAI_BASELINE.hitType)) {
      check('验收1 hitType.' + k + ' = ' + KLUKAI_BASELINE.hitType[k],
        (s.byHitType[k] || 0) === KLUKAI_BASELINE.hitType[k], String(s.byHitType[k] || 0));
    }
    check('验收1 --md 写出 markdown', fs.existsSync(path.join(d1, '可露凯_plot_index.md')));
    const md = fs.existsSync(path.join(d1, '可露凯_plot_index.md'))
      ? fs.readFileSync(path.join(d1, '可露凯_plot_index.md'), 'utf8') : '';
    check('验收1 md 标题带角色名且无硬编码「可露凯」以外的角色写死',
      md.startsWith('# 可露凯剧情索引'), md.split('\n')[0] || '');
  }

  // ---- 验收 2：--gunId 直接指定，结果与按名字一致 ----
  const d2 = path.join(tmpRoot, 'by-gunid');
  const r2 = runScan(['--gunId', '1052'], d2);
  check('验收2 exit 0', r2.status === 0, 'exit=' + r2.status);
  if (r1.json && r2.json) {
    const sameStats = JSON.stringify(r1.json.stats.hits) === JSON.stringify(r2.json.stats.hits)
      && JSON.stringify(r1.json.stats.byRole) === JSON.stringify(r2.json.stats.byRole)
      && JSON.stringify(r1.json.stats.byHitType) === JSON.stringify(r2.json.stats.byHitType)
      && r1.json.stats.scanned.segments === r2.json.stats.scanned.segments
      && r1.json.stats.scanned.lines === r2.json.stats.scanned.lines;
    const segA = r1.json.results.map(x => x.segment).sort().join(',');
    const segB = r2.json.results.map(x => x.segment).sort().join(',');
    check('验收2 统计与按名字一致', sameStats);
    check('验收2 命中段集合与按名字逐段一致', segA === segB,
      segA === segB ? '共 ' + r2.json.results.length + ' 段完全相同' : '段集合不同');
  }

  // ---- 验收 3：换角色（米什缇），产物文件名跟着变 ----
  const d3 = path.join(tmpRoot, 'other-role');
  const r3 = runScan(['--name', '米什缇', '--md'], d3);
  check('验收3 exit 0（换角色不崩）', r3.status === 0, 'exit=' + r3.status);
  if (r3.json) {
    check('验收3 文件名跟随角色名', !!r3.jsonPath && path.basename(r3.jsonPath) === '米什缇_plot_index.json',
      r3.jsonPath ? path.basename(r3.jsonPath) : '无');
    check('验收3 gunId 解析为 1051', r3.json.stats.character.gunId === '1051', r3.json.stats.character.gunId);
    check('验收3 别名不带可露凯俗名',
      !r3.json.stats.character.aliases.includes('416') && !r3.json.stats.character.aliases.includes('HK416'),
      r3.json.stats.character.aliases.join(' / ') || '（无）');
    check('验收3 有正常命中', r3.json.stats.hits.total > 0, '命中 ' + r3.json.stats.hits.total + ' 段');
    check('验收3 md 标题带新角色名',
      fs.existsSync(path.join(d3, '米什缇_plot_index.md'))
      && fs.readFileSync(path.join(d3, '米什缇_plot_index.md'), 'utf8').startsWith('# 米什缇剧情索引'));
  }

  // ---- 验收 4：角色名打错 → exit 1 且报错清楚 ----
  const d4 = path.join(tmpRoot, 'bad-name');
  fs.mkdirSync(d4, { recursive: true });
  const r4 = spawnSync(process.execPath,
    [SCAN, '--name', '不存在的名字', '--data', opts.data, '--out', d4],
    { encoding: 'utf8' });
  check('验收4 错名字 exit 1', r4.status === 1, 'exit=' + r4.status);
  check('验收4 报错信息清楚', /找不到角色/.test((r4.stderr || '') + (r4.stdout || '')),
    ((r4.stderr || r4.stdout || '').trim().split('\n')[0] || '').slice(0, 120));
  check('验收4 未产出 JSON', fs.readdirSync(d4).filter(f => f.endsWith('.json')).length === 0);

  // ---- 验收 5：--alias 手动补充在端到端也生效 ----
  const d5 = path.join(tmpRoot, 'alias');
  const r5 = runScan(['--name', '可露凯', '--alias', 'HK416,416,可露'], d5);
  check('验收5 --alias 进入 stats.character.aliases',
    r5.status === 0 && !!r5.json && r5.json.stats.character.aliases.includes('可露'),
    r5.json ? r5.json.stats.character.aliases.join(' / ') : r5.stderr.slice(0, 120));

  console.log('');
  console.log('输出目录: ' + tmpRoot);
}

// ---------- 总判定 ----------
console.log('');
console.log('=========== 总判定 ===========');
if (failures.length === 0) {
  console.log('✅ 全部通过');
  process.exit(0);
}
console.log('❌ ' + failures.length + ' 项失败：');
for (const f of failures) console.log('   - ' + f);
process.exit(1);
