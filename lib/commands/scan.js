// scan 命令：通用角色剧情扫描器
//
// 把原 test/klukai-scan.js（单角色硬编码）改造成按角色名 / gunId 驱动的通用扫描：
//   1. 角色身份 —— --name 从 GunData 解析 gunId；--gunId 直接指定跳过解析
//   2. 别名     —— GunData 的 name / nameCn / code 自动生成，--alias 手动追加
//   3. 判据     —— speaker / mention / code_owner / suspicious 四类，阈值可配置
//   4. 输出     —— <角色名>_plot_index.json，可选同名 .md
//
// 判据与阈值保持 0.7.0 已验证过的口径，只做参数化，不改语义。
'use strict';
const fs = require('fs');
const path = require('path');

const { decodeTable } = require('../protobuf');
const { loadTextMap, resolveTableFile } = require('../tables');
const { resolveField, numOf, fieldOf } = require('../fields');
const { fail, warn } = require('../cli');
const { ensureDir } = require('../util');
const segMap = require('../plot-segment-map');

// ---------- 判定阈值（原脚本常量，全部可被 opts.thresholds 覆盖） ----------
const DEFAULT_THRESHOLDS = {
  speakerStrong: 20,      // 说话人 ≥20 行 → high
  speakerWeak: 5,         // 说话人 ≥5 行  → medium
  speakerRatio: 0.30,     // 说话比例 ≥30%   → high
  mentionDensity: 0.15,   // 提及密度 ≥15%
  mentionStrong: 20,      // 提及 ≥20 且 段 ≤200
  shortSegment: 200,
  narrationSubject: 8,    // 旁白主语 ≥8
  borderMention: 8,       // 待复核阈值
  evidenceLimit: 3,       // 每段保留的证据句数
  textIdLimit: 8,         // 每段保留的文本 id 数
};

// ---------- 社区俗称补充表（数据，不是逻辑） ----------
// GunData 的 name / nameCn / code 三列里没有这类写法（例如可露凯的 code 是
// ClukaySSR，表里根本不出现 HK416 / 416），只能人工登记。
// 键 = gunId。新增角色时往这里补，或用 --alias 临时追加。
const CUSTOMARY_ALIASES = {
  '1052': ['HK416', '416'],
};

// 说话人标注：<color=...>名字：</color>
const SPEAKER_RE = /<color=[^>]*>([^<：:]{1,24})[：:]<\/color>/;

/** 段号 = 行 id 去掉末尾 3 位序号（9 位 id → 6 位段） */
function segmentOfId(id) {
  return (id && id.length >= 4) ? id.slice(0, -3) : null;
}

/** 数值 / 字符串字段取值：兼容 {t,v} 结点与 {v:{...}} 行包装 */
function fieldValue(node, key) {
  const m = node && node.v ? node.v : node;
  const a = m && m[key];
  if (!a || !a[0]) return null;
  const v = a[0];
  if (v.t === 'varint' || v.t === 'str') return String(v.v);
  if (v.t === 'msg') return (v.v && v.v['1'] && v.v['1'][0]) ? String(v.v['1'][0].v) : null;
  return null;
}

/** 读表并取顶层重复项数组；表不存在返回 [] */
function tableRows(dataDir, file) {
  const p = resolveTableFile(dataDir, file);
  if (!p) return [];
  const t = decodeTable(fs.readFileSync(p));
  return t['1'] || [];
}

/** 文件名安全化（Windows 非法字符 → 下划线） */
function safeFileName(s) {
  const out = String(s == null ? '' : s)
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 80);
  return out || 'character';
}

/** --alias 既接受逗号分隔字符串，也接受数组 */
function parseAliasInput(v) {
  if (!v) return [];
  const arr = Array.isArray(v) ? v : String(v).split(',');
  return arr.map(s => String(s).trim()).filter(Boolean);
}

// ---------- 角色身份解析 ----------

/** 读 GunData → [{gunId, name, nameCn, code, characterId}] */
function loadCharacters(dataDir, textMap) {
  const rows = tableRows(dataDir, 'GunData.bytes');
  if (!rows.length) return [];
  const list = [];
  for (const item of rows) {
    const gunId = fieldValue(item, '1');
    if (!gunId) continue;
    list.push({
      gunId: String(gunId),
      name: resolveField(fieldOf(item, '2'), textMap),
      nameCn: resolveField(fieldOf(item, '3'), textMap),
      code: resolveField(fieldOf(item, '5'), textMap),
      characterId: numOf(fieldOf(item, '11')),
    });
  }
  return list;
}

/**
 * 解析扫描目标角色。
 * --gunId 优先（直接命中，跳过名称解析）；否则按 --name 匹配 name / nameCn 两列。
 * @returns {{ok: true, character: object} | {ok: false, error: string}}
 */
function resolveCharacter(characters, opts) {
  if (opts.gunId != null && String(opts.gunId).trim() !== '') {
    const want = String(opts.gunId).trim();
    const hit = characters.find(c => c.gunId === want);
    if (!hit) {
      const sample = characters.slice(0, 8).map(c => c.gunId + '=' + (c.nameCn || c.name || '?')).join('、');
      return { ok: false, error: 'GunData 里没有 gunId=' + want + ' 的角色（表内共 ' + characters.length + ' 名，例如：' + sample + '）' };
    }
    return { ok: true, character: hit };
  }

  const name = opts.name == null ? '' : String(opts.name).trim();
  if (!name) {
    return { ok: false, error: '缺少角色名：请用 --name <角色名> 或 --gunId <编号> 指定扫描目标' };
  }

  // 字段 2(name) 与 3(nameCn) 都要参与匹配：有的角色中文名只在其中一个
  const hits = characters.filter(c => c.name === name || c.nameCn === name);
  if (hits.length === 1) return { ok: true, character: hits[0] };
  if (hits.length > 1) {
    return {
      ok: false,
      error: '角色名「' + name + '」匹配到多名角色：'
        + hits.map(c => c.gunId + '=' + (c.nameCn || c.name)).join('、')
        + '。请改用 --gunId 指定',
    };
  }

  // 第三档：别名 / 代号兜底（可露凯 → HK416 这种表里没有的写法）
  // 只在唯一命中时接受，命中多个仍然报错让调用方改用 --gunId。
  const lower = name.toLowerCase();
  const aliasHits = characters.filter(c => {
    if (c.code && c.code.toLowerCase() === lower) return true;
    return (CUSTOMARY_ALIASES[c.gunId] || []).some(a => a.toLowerCase() === lower);
  });
  if (aliasHits.length === 1) {
    const c = aliasHits[0];
    console.log('提示: 「' + name + '」不在 GunData 的 name/nameCn 里，按代号/别名解析为 '
      + (c.nameCn || c.name) + '（gunId=' + c.gunId + '）');
    return { ok: true, character: c };
  }
  if (aliasHits.length > 1) {
    return {
      ok: false,
      error: '「' + name + '」匹配到多个角色的别名/代号：'
        + aliasHits.map(c => c.gunId + '=' + (c.nameCn || c.name)).join('、')
        + '。请改用 --gunId 指定',
    };
  }

  // 没找到：给近似候选，方便排查
  const near = characters
    .filter(c => (c.name && c.name.includes(name)) || (c.nameCn && c.nameCn.includes(name))
      || (c.code && c.code.toLowerCase().includes(lower))
      || (CUSTOMARY_ALIASES[c.gunId] || []).some(a => a.toLowerCase().includes(lower)))
    .slice(0, 8);
  const hint = near.length
    ? '；你是不是要找：' + near.map(c => c.nameCn || c.name).join('、')
    : '';
  return {
    ok: false,
    error: 'GunData 里找不到角色「' + name + '」（表内共 ' + characters.length + ' 名自机角色）' + hint,
  };
}

/**
 * 生成别名集。
 * 自动来源：name / nameCn / code，以及 code 去掉稀有度后缀的基名（ClukaySSR → Clukay）。
 * 追加来源：社区俗称表 + --alias。
 * 本名（name / nameCn）从别名集中剔除 —— 本名走 mention 判据，别名只用于 suspicious。
 */
function buildAliases(character, extraAliases) {
  const primary = [];
  for (const v of [character.name, character.nameCn]) {
    const s = String(v || '').trim();
    if (s && !primary.includes(s)) primary.push(s);
  }
  const set = new Set();
  for (const v of [character.name, character.nameCn, character.code]) {
    const s = String(v || '').trim();
    if (s) set.add(s);
  }
  // code 去稀有度后缀：ClukaySSR → Clukay
  const code = String(character.code || '').trim();
  const base = code.replace(/(SSR|SR|R)$/i, '');
  if (base && base !== code && base.length >= 3) set.add(base);
  // 社区俗称（数据表）
  for (const a of CUSTOMARY_ALIASES[character.gunId] || []) set.add(a);
  // 手动追加
  for (const a of parseAliasInput(extraAliases)) set.add(a);
  // 本名不算别名
  for (const p of primary) set.delete(p);
  return { primary, aliases: [...set] };
}

/**
 * 别名匹配器。
 * 纯数字别名加数字边界（避免 416 命中 14160），其余按原样子串匹配（大小写敏感，
 * 与旧脚本的 /HK416/ 保持一致）。
 */
function makeAliasMatcher(aliases) {
  const parts = [];
  for (const a of aliases) {
    if (/^[0-9]+$/.test(a)) {
      parts.push('(^|[^0-9])' + a + '([^0-9]|$)');
    } else {
      parts.push(a.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&'));
    }
  }
  if (!parts.length) return null;
  return new RegExp(parts.join('|'));
}

/** 别名逐个检查，返回命中的别名列表（用于复核） */
function hitAliases(text, aliases) {
  if (!text || !aliases.length) return [];
  const hit = [];
  for (const a of aliases) {
    if (/^[0-9]+$/.test(a)) {
      if (new RegExp('(^|[^0-9])' + a + '([^0-9]|$)').test(text)) hit.push(a);
    } else if (text.indexOf(a) >= 0) {
      hit.push(a);
    }
  }
  return hit;
}

// ---------- 主流程 ----------

function normalizeOpts(opts) {
  const o = Object.assign({ lang: 'Cn', md: false }, opts || {});
  o.thresholds = Object.assign({}, DEFAULT_THRESHOLDS, o.thresholds || {});
  return o;
}

/**
 * 扫描一个角色的全部剧情段。
 * @param {object} opts {data, out, name, gunId, alias, md, jsonOut, mdOut, lang, thresholds}
 * @returns {boolean} 成功 true；错误时调 fail() 并返回 false
 */
function run(rawOpts) {
  const opts = normalizeOpts(rawOpts);
  if (!opts.data) return fail('scan 需要 --data <游戏Data目录>（剧情内容表无法从输出目录还原）');

  // 1. 文本表（只加载一次，后面全用这个 Map）
  const textMap = loadTextMap(opts);
  if (!textMap) return fail('找不到 LangPackageTable 文本表（--lang ' + opts.lang + '）');

  // 2. 角色身份
  const characters = loadCharacters(opts.data, textMap);
  if (!characters.length) return fail('找不到 GunData.bytes，无法解析角色身份');
  const resolved = resolveCharacter(characters, opts);
  if (!resolved.ok) return fail(resolved.error);
  const character = resolved.character;
  const displayName = character.nameCn || character.name || ('gunId ' + character.gunId);
  const { primary, aliases } = buildAliases(character, opts.alias);
  if (!primary.length) return fail('角色「gunId ' + character.gunId + '」在 GunData 里没有名字，无法匹配正文');

  console.log('角色: ' + displayName + '（gunId=' + character.gunId
    + (character.code ? '，code=' + character.code : '')
    + (character.characterId ? '，characterId=' + character.characterId : '') + '）');
  console.log('本名判定: ' + primary.join(' / '));
  console.log('别名（仅用于疑似命中）: ' + (aliases.length ? aliases.join(' / ') : '（无）'));
  console.log('文本表条数: ' + textMap.size);

  // 3. 剧情内容表
  const acRows = tableRows(opts.data, 'AvgContentData.bytes');
  const a3Rows = tableRows(opts.data, 'Avg3dContentData.bytes');
  if (!acRows.length && !a3Rows.length) {
    return fail('找不到 AvgContentData.bytes / Avg3dContentData.bytes（剧情内容表）');
  }
  console.log('AvgContentData: ' + acRows.length + ' 条');
  console.log('Avg3dContentData: ' + a3Rows.length + ' 条');

  // 4. 段 -> 行（一次建好，不在循环里重建）
  const segRows = new Map();
  const addRows = (rows, tableName) => {
    for (const x of rows) {
      const id = fieldValue(x, '1');
      const seg = segmentOfId(id);
      if (!seg || !/^[0-9]+$/.test(seg)) continue;
      let bucket = segRows.get(seg);
      if (!bucket) { bucket = []; segRows.set(seg, bucket); }
      bucket.push({ id: id, f2: fieldValue(x, '2'), f3: fieldValue(x, '3'), table: tableName });
    }
  };
  addRows(acRows, 'AvgContentData');
  addRows(a3Rows, 'Avg3dContentData');
  const allSegments = [...segRows.keys()].sort();
  console.log('段总数: ' + allSegments.length);

  // 5. 剧情目录（段号 → 代号 / 系列 / 类别）
  const plotRows = tableRows(opts.data, 'AvgPlotData.bytes').map(r => ({
    f1: fieldValue(r, '1'),
    f2: fieldValue(r, '2'),
    f5: fieldValue(r, '5'),
  }));
  const segInfo = new Map();
  for (const p of plotRows) {
    const r = segMap.segmentsOfCodes(p.f2);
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

  // 6. 好感剧情专属归属（LoveAvgData.f3 = gunId）
  const loveRows = tableRows(opts.data, 'LoveAvgData.bytes').map(r => ({
    f1: fieldValue(r, '1'),
    f3: fieldValue(r, '3'),
    f4: fieldValue(r, '4'),
    f5: fieldValue(r, '5'),
  }));
  const plotByF1 = new Map(plotRows.map(p => [String(p.f1), p]));
  const ownSegments = new Map();
  for (const x of loveRows) {
    if (String(x.f3) !== character.gunId) continue;
    const p = plotByF1.get(String(x.f1));
    if (!p) continue;
    const r = segMap.segmentsOfCodes(p.f2);
    for (const s of r.segments) {
      ownSegments.set(s, {
        episode: Number(x.f4),
        code: p.f2,
        title: textMap.get(String(x.f5)) || null,
      });
    }
  }

  // 7. 逐段扫描
  const T = opts.thresholds;
  const results = [];
  let scannedLines = 0;

  for (const seg of allSegments) {
    const rows = segRows.get(seg);
    // 同段内按男指文本 id 去重（女指版与男指版共用一行 id）
    const byF2 = new Map();
    for (const r of rows) {
      const k = String(r.f2);
      if (!byF2.has(k)) byF2.set(k, { id: r.id, f2: r.f2, f3: r.f3 });
    }
    const uniq = [...byF2.values()].sort((a, b) => String(a.id).localeCompare(String(b.id)));

    let speakerLineCount = 0;
    let mentionCount = 0;
    let suspiciousCount = 0;
    let narrationSubject = 0;
    const suspiciousAliasSet = new Set();
    const evidence = [];
    const textIds = [];

    for (const r of uniq) {
      const t2 = textMap.get(String(r.f2)) || '';
      const t3 = textMap.get(String(r.f3)) || '';
      scannedLines++;

      const m2 = SPEAKER_RE.exec(t2);
      const m3 = SPEAKER_RE.exec(t3);
      const spk2 = m2 ? m2[1].trim() : null;
      const spk3 = m3 ? m3[1].trim() : null;
      const isSpeaker = (spk2 && primary.includes(spk2)) || (spk3 && primary.includes(spk3));
      const isMention = primary.some(n => t2.indexOf(n) >= 0 || t3.indexOf(n) >= 0);

      if (isSpeaker) speakerLineCount++;
      if (isMention) mentionCount++;

      let aliasHits = [];
      if (!isSpeaker && !isMention && aliases.length) {
        aliasHits = hitAliases(t2, aliases);
        if (!aliasHits.length) aliasHits = hitAliases(t3, aliases);
        if (aliasHits.length) {
          suspiciousCount++;
          for (const a of aliasHits) suspiciousAliasSet.add(a);
        }
      }

      // 旁白行中作为主语出现（沿用旧口径：只看男指版，行首为括号）
      if (/^[（(]/.test(t2) && primary.some(n => t2.indexOf(n) >= 0)) narrationSubject++;

      if (isSpeaker || isMention) {
        if (evidence.length < T.evidenceLimit) {
          let pick;
          if (isSpeaker) pick = (spk2 && primary.includes(spk2)) ? t2 : t3;
          else pick = primary.some(n => t2.indexOf(n) >= 0) ? t2 : t3;
          evidence.push(String(pick).replace(/<color=[^>]*>/g, '').replace(/<\/color>/g, '').slice(0, 140));
        }
        if (textIds.length < T.textIdLimit) {
          textIds.push(String(r.f2));
          if (r.f3 !== r.f2) textIds.push(String(r.f3));
        }
      }
    }

    const ownInfo = ownSegments.get(seg);
    if (!speakerLineCount && !mentionCount && !suspiciousCount && !ownInfo) continue;

    const lineCount = uniq.length;
    let hitType;
    if (speakerLineCount > 0) hitType = 'speaker';
    else if (mentionCount > 0) hitType = 'mention';
    else if (ownInfo) hitType = 'code_owner';
    else hitType = 'suspicious';

    const ratio = lineCount > 0 ? speakerLineCount / lineCount : 0;
    const density = lineCount > 0 ? mentionCount / lineCount : 0;

    const reasons = [];
    let confidence = 'low';
    if (ownInfo) { reasons.push('专属归属'); confidence = 'high'; }
    if (speakerLineCount >= T.speakerStrong) {
      reasons.push('说话人≥' + T.speakerStrong + '行');
      confidence = 'high';
    } else if (speakerLineCount >= T.speakerWeak) {
      reasons.push('说话人≥' + T.speakerWeak + '行');
      if (confidence !== 'high') confidence = 'medium';
    }
    if (ratio >= T.speakerRatio) {
      reasons.push('说话比例≥' + Math.round(T.speakerRatio * 100) + '%');
      confidence = 'high';
    }
    if (density >= T.mentionDensity) {
      reasons.push('提及密度≥' + Math.round(T.mentionDensity * 100) + '%');
      if (confidence === 'low') confidence = 'medium';
    }
    if (mentionCount >= T.mentionStrong && lineCount <= T.shortSegment) {
      reasons.push('提及≥' + T.mentionStrong + '且段≤' + T.shortSegment);
      if (confidence === 'low') confidence = 'medium';
    }
    if (narrationSubject >= T.narrationSubject) {
      reasons.push('旁白主语≥' + T.narrationSubject);
      if (confidence === 'low') confidence = 'medium';
    }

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
      suspiciousCount,
      suspiciousAliases: [...suspiciousAliasSet],
      narrationSubjectCount: narrationSubject,
      hitType,
      role: reasons.length ? 'protagonist' : 'guest',
      roleConfidence: reasons.length ? confidence : 'low',
      roleEvidence: reasons,
      ownEpisode: ownInfo ? ownInfo.episode : null,
      ownTitle: ownInfo ? ownInfo.title : null,
      speakerRatio: Number(ratio.toFixed(3)),
      mentionDensity: Number(density.toFixed(3)),
      borderCase: (reasons.length === 0 && (mentionCount >= T.borderMention || speakerLineCount > 0))
        || (reasons.length > 0 && confidence === 'medium'),
      evidence,
      textIds,
    });
  }

  results.sort((a, b) => (b.speakerLineCount * 10 + b.mentionCount) - (a.speakerLineCount * 10 + a.mentionCount));

  // 8. 统计
  const stats = {
    generatedAt: new Date().toISOString(),
    character: {
      gunId: character.gunId,
      name: character.name,
      nameCn: character.nameCn,
      code: character.code,
      characterId: character.characterId,
      primaryNames: primary,
      aliases,
    },
    thresholds: T,
    scanned: { segments: allSegments.length, lines: scannedLines },
    hits: { total: results.length },
    byHitType: {}, byRole: {}, byConfidence: {},
  };
  for (const r of results) {
    stats.byHitType[r.hitType] = (stats.byHitType[r.hitType] || 0) + 1;
    stats.byRole[r.role] = (stats.byRole[r.role] || 0) + 1;
    stats.byConfidence[r.roleConfidence] = (stats.byConfidence[r.roleConfidence] || 0) + 1;
  }
  stats.borderCases = results.filter(r => r.borderCase).length;

  // 9. 输出
  const outDir = opts.out || '.';
  ensureDir(outDir);
  const baseName = safeFileName(displayName);
  const jsonPath = opts.jsonOut || path.join(outDir, baseName + '_plot_index.json');
  ensureDir(path.dirname(jsonPath));
  fs.writeFileSync(jsonPath,
    JSON.stringify({ generatedAt: stats.generatedAt, stats, results }, null, 1), 'utf8');

  console.log('');
  console.log('统计: ' + JSON.stringify(stats, null, 1));
  console.log('');
  console.log('JSON 输出: ' + jsonPath);

  // 10. Markdown（角色名全部参数化）
  if (opts.md || opts.mdOut) {
    const mdPath = opts.mdOut || (typeof opts.md === 'string'
      ? opts.md
      : path.join(outDir, baseName + '_plot_index.md'));
    ensureDir(path.dirname(mdPath));
    const L = buildMarkdown({
      displayName, primary, aliases, character, stats, results,
      segmentCount: allSegments.length, scannedLines, thresholds: T,
    });
    fs.writeFileSync(mdPath, L.join('\n'), 'utf8');
    console.log('Markdown 输出: ' + mdPath);
  }

  return true;
}

function buildMarkdown(ctx) {
  const { displayName, primary, aliases, character, stats, results, segmentCount, scannedLines } = ctx;
  const aliasText = aliases.length ? aliases.join(' / ') : '（无）';
  const L = [];
  L.push('# ' + displayName + '剧情索引（自动扫描结果）');
  L.push('');
  L.push('> 生成时间: ' + stats.generatedAt);
  L.push('> 角色: ' + displayName + '（gunId=' + character.gunId
    + (character.code ? '，code=' + character.code : '') + '）');
  L.push('> 扫描范围: 两张剧情内容表并集，' + segmentCount + ' 段 / ' + scannedLines + ' 行');
  L.push('');
  L.push('## 一、扫描统计');
  L.push('');
  L.push('| 项目 | 数量 |');
  L.push('|---|---|');
  L.push('| 扫描段数 | ' + segmentCount + ' |');
  L.push('| 扫描行数 | ' + scannedLines + ' |');
  L.push('| 命中段数 | ' + results.length + ' |');
  L.push('| 主演 | ' + (stats.byRole.protagonist || 0) + ' |');
  L.push('| 客串 | ' + (stats.byRole.guest || 0) + ' |');
  L.push('| 待人工复核 | ' + stats.borderCases + ' |');
  L.push('');
  L.push('### 命中方式分布');
  L.push('');
  L.push('| hitType | 含义 | 数量 |');
  L.push('|---|---|---|');
  L.push('| speaker | 说话人标注=' + displayName + '（确定） | ' + (stats.byHitType.speaker || 0) + ' |');
  L.push('| mention | 文本含「' + primary.join('」/「') + '」（确定） | ' + (stats.byHitType.mention || 0) + ' |');
  L.push('| code_owner | 专属剧情归属（确定） | ' + (stats.byHitType.code_owner || 0) + ' |');
  L.push('| suspicious | 文本含别名 ' + aliasText + ' 而不含本名（疑似，未证实） | ' + (stats.byHitType.suspicious || 0) + ' |');
  L.push('');
  L.push('## 二、主演剧情（按提及数排序）');
  L.push('');
  L.push('| 段号 | 剧情代号 | 类别 | 行数 | 提及 | 说话 | 主语 | 置信 | 依据 |');
  L.push('|---|---|---|---|---|---|---|---|---|');
  const protagonists = results.filter(r => r.role === 'protagonist').sort((a, b) => b.mentionCount - a.mentionCount);
  for (const r of protagonists) {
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
  L.push('## 四、疑似命中（仅别名，未证实）');
  L.push('');
  L.push('| 段号 | 别名出现行数 | 命中别名 |');
  L.push('|---|---|---|');
  for (const r of results.filter(x => x.hitType === 'suspicious')) {
    L.push('| ' + r.segment + ' | ' + r.suspiciousCount + ' | ' + (r.suspiciousAliases.join(' / ') || '-') + ' |');
  }
  L.push('');
  L.push('## 五、覆盖范围与局限');
  L.push('');
  L.push('扫描：AvgContentData + Avg3dContentData 全部剧情段，共 ' + segmentCount + ' 段 / ' + scannedLines + ' 行。');
  L.push('');
  L.push('**未覆盖**：纯语音无文本剧情、图片内文字（未做 OCR）、3D 动作表现、未来更新内容。');
  L.push('');
  L.push('**数据限制**：好感剧情正文不含说话人标注（游戏把角色归属放在引擎层），');
  L.push('因此好感剧情只能靠「提及」和「专属归属」识别，无法逐行归属说话人。');
  L.push('');
  L.push('**别名边界**：别名只用于「疑似命中」一档，不参与主演判定；');
  L.push('自动别名来自 GunData 的 name / nameCn / code 三列，社区俗称与 --alias 属于人工补充。');
  return L;
}

module.exports = { run, cmdScan: run, DEFAULT_THRESHOLDS, CUSTOMARY_ALIASES, resolveCharacter, buildAliases };

// ---------- 独立运行入口（便于验收；正式入口由 CLI 注册 scan 命令） ----------
if (require.main === module) {
  const argv = process.argv.slice(2);
  const opts = { data: null, out: null, name: null, gunId: null, alias: null, md: false, lang: 'Cn' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--data') opts.data = argv[++i];
    else if (a === '--out') opts.out = argv[++i];
    else if (a === '--name') opts.name = argv[++i];
    else if (a === '--gunId' || a === '--gunid') opts.gunId = argv[++i];
    else if (a === '--alias') opts.alias = argv[++i];
    else if (a === '--lang') opts.lang = argv[++i];
    else if (a === '--md') {
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) { opts.md = next; i++; } else opts.md = true;
    } else if (a === '--json') opts.jsonOut = argv[++i];
  }
  const ok = run(opts);
  if (ok === false && !process.exitCode) process.exitCode = 1;
}
