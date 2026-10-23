#!/usr/bin/env node
/**
 * 可露凯剧情扫描器：穷举全部剧情段，找出所有含可露凯的内容。
 *
 * 判据（三重，命中类型分开记）：
 *   speaker  —— 说话人标注 = 可露凯（最强，唯一能确认「谁在说话」的证据）
 *   mention  —— 文本正文含「可露凯」
 *   code_owner —— 好感剧情专属归属（LoveAvgData.gunId=1052）
 *   suspicious_416 —— 文本含 416/HK416（单独标出，不参与判定）
 *
 * role 判定（任一成立即 protagonist）：
 *   专属归属 / 说话人≥20行 / 说话比例≥30% / 提及密度≥15%
 *   / 提及≥20且段≤200 / 旁白主语≥8
 *
 * 用法:
 *   node test/klukai-scan.js --data "E:/GF2Exilium/.../Data" --out ./out
 *   node test/klukai-scan.js --out ./out          # 复用已提取的文本表
 *
 * 退出码: 0 = 正常完成
 */
'use strict';
const fs = require('fs');
const path = require('path');

// ---------- 参数 ----------
const argv = process.argv.slice(2);
const opts = { data: null, out: null, name: '可露凯', jsonOut: null, mdOut: null };
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--data') opts.data = argv[++i];
  else if (argv[i] === '--out') opts.out = argv[++i];
  else if (argv[i] === '--name') opts.name = argv[++i];
  else if (argv[i] === '--json') opts.jsonOut = argv[++i];
  else if (argv[i] === '--md') opts.mdOut = argv[++i];
}
if (!opts.data && !opts.out) {
  console.error('错误: 需要 --data <游戏Data目录> 或 --out <已提取目录>');
  process.exit(1);
}

const NAME = opts.name;

// ---------- 读文本表 ----------
function loadTextTable() {
  if (opts.out) {
    const p = path.join(opts.out, 'LangPackageTableCnData.json');
    if (!fs.existsSync(p)) {
      console.error('错误: 找不到 ' + p + '（先跑 node gf2-text-extractor.js story）');
      process.exit(1);
    }
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  }
  const { parseLangPackage } = require('../lib/protobuf');
  const p = path.join(opts.data, 'Table', 'LangPackageTableCnData.bytes');
  if (!fs.existsSync(p)) {
    console.error('错误: 找不到文本表 ' + p);
    process.exit(1);
  }
  return parseLangPackage(fs.readFileSync(p));
}

// ---------- 读剧情表 ----------
function loadTableBytes(file) {
  const { decodeTable } = require('../lib/protobuf');
  const p = path.join(opts.data, 'Table', file);
  if (!fs.existsSync(p)) return [];
  const t = decodeTable(fs.readFileSync(p));
  return t['1'] || [];
}

function gv(node, k) {
  const m = node && node.v ? node.v : node;
  const a = m && m[k];
  if (!a || !a.length) return null;
  const v = a[0];
  if (v.t === 'varint' || v.t === 'str') return String(v.v);
  if (v.t === 'msg' && v.v && v.v['1'] && v.v['1'][0]) return String(v.v['1'][0].v);
  return null;
}

function flatRows(rows) {
  return rows.map(r => {
    const g = k => {
      const m = r.v;
      const a = m[k];
      if (!a || !a[0]) return null;
      const v = a[0];
      if (v.t === 'varint' || v.t === 'str') return String(v.v);
      if (v.t === 'msg') return v.v && v.v['1'] ? String(v.v['1'][0].v) : null;
      return null;
    };
    return { id: g('1'), f2: g('2'), f3: g('3') };
  });
}

// 段号 = id 去掉末尾 3 位序号（9 位 id → 6 位段，10 位 id → 7 位段）
function segOfId(id) {
  return (id && id.length >= 4) ? id.slice(0, -3) : null;
}

function main() {
  const textTable = loadTextTable();
  const byId = new Map(textTable.map(x => [String(x.Id), x.Content]));
  console.log('文本表条数: ' + textTable.length);

  let AC = [], A3 = [];
  if (opts.data) {
    AC = flatRows(loadTableBytes('AvgContentData.bytes'));
    A3 = flatRows(loadTableBytes('Avg3dContentData.bytes'));
  } else {
    console.error('错误: 扫描剧情段需要 --data（剧情内容表无法从输出目录还原）');
    process.exit(1);
  }
  console.log('AvgContentData: ' + AC.length + ' 条');
  console.log('Avg3dContentData: ' + A3.length + ' 条');

  // 剧情目录映射
  const map = require('../lib/plot-segment-map');
  const pl = loadTableBytes('AvgPlotData.bytes').map(r => ({
    f1: gv(r, '1'), f2: gv(r, '2'), f5: gv(r, '5'),
  }));
  const segInfo = new Map();
  for (const p of pl) {
    const r = map.segmentsOfCodes(p.f2);
    for (const s of r.segments) {
      if (!segInfo.has(s)) {
        segInfo.set(s, {
          code: p.f2,
          series: (String(p.f2).match(/^[A-Z]+/) || ['?'])[0],
          category: p.f5 ? Number(p.f5) : null,
          ambiguous: r.ambiguous,
        });
      }
    }
  }

  // 好感专属归属
  const love = loadTableBytes('LoveAvgData.bytes').map(r => ({
    f1: gv(r, '1'), f3: gv(r, '3'), f4: gv(r, '4'), f5: gv(r, '5'),
  }));
  const plByF1 = new Map(pl.map(p => [String(p.f1), p]));
  const ownSeg = new Map();
  for (const x of love.filter(l => l.f3 === '1052')) {
    const p = plByF1.get(String(x.f1));
    if (!p) continue;
    const r = map.segmentsOfCodes(p.f2);
    for (const s of r.segments) {
      ownSeg.set(s, { episode: Number(x.f4), code: p.f2, title: byId.get(String(x.f5)) || null });
    }
  }

  // 段 -> 行
  const segRows = new Map();
  const addRows = (arr, table) => {
    for (const x of arr) {
      const s = segOfId(x.id);
      if (!s || !/^[0-9]+$/.test(s)) continue;
      if (!segRows.has(s)) segRows.set(s, []);
      segRows.get(s).push({ id: x.id, f2: Number(x.f2), f3: Number(x.f3), table });
    }
  };
  addRows(AC, 'AvgContentData');
  addRows(A3, 'Avg3dContentData');

  const allSegs = [...segRows.keys()].sort();
  console.log('段总数: ' + allSegs.length);

  const SPK_RE = /<color=[^>]*>([^<：:]{1,24})[：:]<\/color>/;
  const R416 = /HK416|(^|[^0-9])416([^0-9]|$)/;
  const results = [];
  let scanned = 0;

  for (const seg of allSegs) {
    const rows = segRows.get(seg);
    const byRow = new Map();
    for (const r of rows) {
      const k = String(r.f2);
      if (!byRow.has(k)) byRow.set(k, { id: r.id, f2: r.f2, f3: r.f3 });
    }
    const uniq = [...byRow.values()].sort((a, b) => a.id.localeCompare(b.id));

    let speakerLineCount = 0, mentionCount = 0, suspicious = 0, narrationSubject = 0;
    const evidence = [];
    const textIds = [];

    for (const r of uniq) {
      const t2 = byId.get(String(r.f2)) || '';
      const t3 = byId.get(String(r.f3)) || '';
      scanned++;

      const m2 = SPK_RE.exec(t2), m3 = SPK_RE.exec(t3);
      const isSpk = (m2 && m2[1].trim() === NAME) || (m3 && m3[1].trim() === NAME);
      const isMention = t2.indexOf(NAME) >= 0 || t3.indexOf(NAME) >= 0;

      if (isSpk) speakerLineCount++;
      if (isMention) mentionCount++;
      if (!isSpk && !isMention && (R416.test(t2) || R416.test(t3))) suspicious++;
      // 旁白行中作为主语出现
      if (/^[（(]/.test(t2) && t2.indexOf(NAME) >= 0) narrationSubject++;

      if (isSpk || isMention) {
        if (evidence.length < 3) {
          let pick;
          if (isSpk) pick = (m2 && m2[1].trim() === NAME) ? t2 : t3;
          else pick = t2.indexOf(NAME) >= 0 ? t2 : t3;
          evidence.push(String(pick).replace(/<color=[^>]*>/g, '').replace(/<\/color>/g, '').slice(0, 140));
        }
        if (textIds.length < 8) {
          textIds.push(String(r.f2));
          if (r.f3 !== r.f2) textIds.push(String(r.f3));
        }
      }
    }

    const ownInfo = ownSeg.get(seg);
    if (!speakerLineCount && !mentionCount && !suspicious && !ownInfo) continue;

    const lineCount = uniq.length;
    let hitType;
    if (speakerLineCount > 0) hitType = 'speaker';
    else if (mentionCount > 0) hitType = 'mention';
    else if (ownInfo) hitType = 'code_owner';
    else hitType = 'suspicious_416';

    const ratio = lineCount > 0 ? speakerLineCount / lineCount : 0;
    const den = lineCount > 0 ? mentionCount / lineCount : 0;

    const reasons = [];
    let conf = 'low';
    if (ownInfo) { reasons.push('专属归属'); conf = 'high'; }
    if (speakerLineCount >= 20) { reasons.push('说话人≥20行'); conf = 'high'; }
    else if (speakerLineCount >= 5) { reasons.push('说话人≥5行'); if (conf !== 'high') conf = 'medium'; }
    if (ratio >= 0.30) { reasons.push('说话比例≥30%'); conf = 'high'; }
    if (den >= 0.15) { reasons.push('提及密度≥15%'); if (conf === 'low') conf = 'medium'; }
    if (mentionCount >= 20 && lineCount <= 200) { reasons.push('提及≥20且段≤200'); if (conf === 'low') conf = 'medium'; }
    if (narrationSubject >= 8) { reasons.push('旁白主语≥8'); if (conf === 'low') conf = 'medium'; }

    const info = segInfo.get(seg) || {};
    const tables = [...new Set(rows.map(r => r.table))].sort().join('+');

    results.push({
      segment: seg,
      code: info.code || (ownInfo ? ownInfo.code : null),
      series: info.series || null,
      category: info.category === undefined ? null : info.category,
      table: tables,
      lineCount,
      speakerLineCount,
      mentionCount,
      suspicious416: suspicious,
      narrationSubjectCount: narrationSubject,
      hitType,
      role: reasons.length ? 'protagonist' : 'guest',
      roleConfidence: reasons.length ? conf : 'low',
      roleEvidence: reasons,
      ownEpisode: ownInfo ? ownInfo.episode : null,
      ownTitle: ownInfo ? ownInfo.title : null,
      speakerRatio: Number(ratio.toFixed(3)),
      mentionDensity: Number(den.toFixed(3)),
      borderCase: (reasons.length === 0 && (mentionCount >= 8 || speakerLineCount > 0))
        || (reasons.length > 0 && conf === 'medium'),
      evidence,
      textIds,
    });
  }

  results.sort((a, b) => (b.speakerLineCount * 10 + b.mentionCount) - (a.speakerLineCount * 10 + a.mentionCount));

  const stats = {
    generatedAt: new Date().toISOString(),
    scanned: { segments: allSegs.length, lines: scanned },
    hits: { total: results.length },
    byHitType: {}, byRole: {}, byConfidence: {},
  };
  for (const r of results) {
    stats.byHitType[r.hitType] = (stats.byHitType[r.hitType] || 0) + 1;
    stats.byRole[r.role] = (stats.byRole[r.role] || 0) + 1;
    stats.byConfidence[r.roleConfidence] = (stats.byConfidence[r.roleConfidence] || 0) + 1;
  }
  stats.borderCases = results.filter(r => r.borderCase).length;

  const jsonOut = opts.jsonOut || path.join(opts.out || '.', 'klukai_plot_index.json');
  fs.writeFileSync(jsonOut, JSON.stringify({ generatedAt: stats.generatedAt, stats, results }, null, 1), 'utf8');
  console.log('');
  console.log('统计: ' + JSON.stringify(stats, null, 1));
  console.log('');
  console.log('JSON 输出: ' + jsonOut);

  if (opts.mdOut) {
    const L = [];
    L.push('# 可露凯剧情索引（自动扫描结果）');
    L.push('');
    L.push('> 生成时间: ' + stats.generatedAt);
    L.push('> 扫描范围: 两张剧情内容表并集，' + allSegs.length + ' 段 / ' + scanned + ' 行');
    L.push('');
    L.push('## 一、扫描统计');
    L.push('');
    L.push('| 项目 | 数量 |');
    L.push('|---|---|');
    L.push('| 扫描段数 | ' + allSegs.length + ' |');
    L.push('| 扫描行数 | ' + scanned + ' |');
    L.push('| 命中段数 | ' + results.length + ' |');
    L.push('| 主演 | ' + (stats.byRole.protagonist || 0) + ' |');
    L.push('| 客串 | ' + (stats.byRole.guest || 0) + ' |');
    L.push('| 待人工复核 | ' + stats.borderCases + ' |');
    L.push('');
    L.push('### 命中方式分布');
    L.push('');
    L.push('| hitType | 含义 | 数量 |');
    L.push('|---|---|---|');
    L.push('| speaker | 说话人标注=可露凯（确定） | ' + (stats.byHitType.speaker || 0) + ' |');
    L.push('| mention | 文本含「可露凯」（确定） | ' + (stats.byHitType.mention || 0) + ' |');
    L.push('| code_owner | 专属剧情归属（确定） | ' + (stats.byHitType.code_owner || 0) + ' |');
    L.push('| suspicious_416 | 文本含 416（疑似，未证实） | ' + (stats.byHitType.suspicious_416 || 0) + ' |');
    L.push('');
    L.push('## 二、主演剧情（按提及数排序）');
    L.push('');
    L.push('| 段号 | 剧情代号 | 类别 | 行数 | 提及 | 说话 | 主语 | 置信 | 依据 |');
    L.push('|---|---|---|---|---|---|---|---|---|');
    const pros = results.filter(r => r.role === 'protagonist').sort((a, b) => b.mentionCount - a.mentionCount);
    for (const r of pros) {
      L.push('| ' + r.segment + ' | ' + String(r.code || '-').slice(0, 26) + ' | '
        + (r.category === null ? '-' : r.category) + ' | ' + r.lineCount + ' | ' + r.mentionCount
        + ' | ' + r.speakerLineCount + ' | ' + r.narrationSubjectCount + ' | ' + r.roleConfidence
        + ' | ' + r.roleEvidence.join('; ') + ' |');
    }
    L.push('');
    L.push('## 三、待人工复核（有参与但证据不足，或置信度中等）');
    L.push('');
    L.push('| 段号 | 代号 | 行数 | 提及 | 置信 |');
    L.push('|---|---|---|---|---|');
    for (const r of results.filter(x => x.borderCase).sort((a, b) => b.mentionCount - a.mentionCount)) {
      L.push('| ' + r.segment + ' | ' + String(r.code || '-').slice(0, 24) + ' | ' + r.lineCount + ' | ' + r.mentionCount + ' | ' + r.roleConfidence + ' |');
    }
    L.push('');
    L.push('## 四、疑似命中（416，未证实）');
    L.push('');
    L.push('| 段号 | 416 出现行数 |');
    L.push('|---|---|');
    for (const r of results.filter(x => x.hitType === 'suspicious_416')) {
      L.push('| ' + r.segment + ' | ' + r.suspicious416 + ' |');
    }
    L.push('');
    L.push('## 五、覆盖范围与局限');
    L.push('');
    L.push('扫描：AvgContentData + Avg3dContentData 全部剧情段，共 ' + allSegs.length + ' 段 / ' + scanned + ' 行。');
    L.push('');
    L.push('**未覆盖**：纯语音无文本剧情、图片内文字（未做 OCR）、3D 动作表现、未来更新内容。');
    L.push('');
    L.push('**数据限制**：好感剧情正文不含说话人标注（游戏把角色归属放在引擎层），');
    L.push('因此好感剧情只能靠「提及」和「专属归属」识别，无法逐行归属说话人。');
    fs.writeFileSync(opts.mdOut, L.join('\n'), 'utf8');
    console.log('Markdown 输出: ' + opts.mdOut);
  }
}

main();
