// export 命令：把剧情段导成可直接读的 JSON（Agent / 角色卡制作用）
//
// 两类产物：
//   books/     Utage .book 剧本书（含逐句说话人，来自 tools/book_extract.py）
//   plots/     任意剧情段（按段号从内容表还原完整对话，说话人留 null）
//
// 用法:
//   node gf2-text-extractor.js export books --data <Data目录> --out <输出目录>
//   node gf2-text-extractor.js export plots --data <Data目录> --out <输出目录> --segments 501003,1400101
//   node gf2-text-extractor.js export plots --data <Data目录> --out <输出目录> --from-index <索引.json>
'use strict';
const fs = require('fs');
const path = require('path');
const { decodeTable, parseLangPackage } = require('../protobuf');
const { classifyLine, extractSpeaker, stripColor } = require('../plot-line-classify');

// ---- 通用读取：同时支持 <root>/Table/*.bytes 与扁平的 <root>/*.bytes ----
function tablePath(dataDir, file) {
  const a = path.join(dataDir, 'Table', file);
  if (fs.existsSync(a)) return a;
  const b = path.join(dataDir, file);
  if (fs.existsSync(b)) return b;
  return null;
}

function loadTableRows(dataDir, file) {
  const p = tablePath(dataDir, file);
  if (!p) return [];
  const t = decodeTable(fs.readFileSync(p));
  return t['1'] || [];
}

function fieldVal(item, key) {
  const m = item && item.v ? item.v : item;
  const a = m && m[key];
  if (!a || !a.length) return null;
  const v = a[0];
  if (v.t === 'varint' || v.t === 'str') return String(v.v);
  if (v.t === 'msg' && v.v && v.v['1'] && v.v['1'][0]) return String(v.v['1'][0].v);
  return null;
}

// 加载文本表：Id -> Content
function loadTextMapDirect(dataDir, lang) {
  const f = 'LangPackageTable' + (lang || 'Cn') + 'Data.bytes';
  const p = tablePath(dataDir, f);
  if (!p) return null;
  const arr = parseLangPackage(fs.readFileSync(p));
  return new Map(arr.map(x => [String(x.Id), x.Content]));
}

// 段号 = id 去掉末尾 3 位序号
function segOfId(id) {
  return (id && id.length >= 4) ? id.slice(0, -3) : null;
}

// 收集所有剧情的段 -> 行
function collectSegments(dataDir) {
  const segs = new Map();
  for (const file of ['AvgContentData.bytes', 'Avg3dContentData.bytes']) {
    for (const item of loadTableRows(dataDir, file)) {
      const id = fieldVal(item, '1');
      const s = segOfId(id);
      if (!s) continue;
      if (!segs.has(s)) segs.set(s, []);
      segs.get(s).push({ id, f2: fieldVal(item, '2'), f3: fieldVal(item, '3'), table: file });
    }
  }
  // 按 id 去重（同一 id 可能在两张表都出现）
  for (const [s, rows] of segs) {
    const seen = new Map();
    for (const r of rows) if (!seen.has(r.id)) seen.set(r.id, r);
    segs.set(s, [...seen.values()].sort((a, b) => a.id.localeCompare(b.id)));
  }
  return segs;
}

// 剧情目录：段号 -> {code, series, category, title}
function buildCatalog(dataDir, textMap) {
  const catalog = new Map();
  for (const item of loadTableRows(dataDir, 'AvgPlotData.bytes')) {
    const codes = String(fieldVal(item, '2') || '');
    const f5 = fieldVal(item, '5');
    const map = require('../plot-segment-map');
    const r = map.segmentsOfCodes(codes);
    for (const s of r.segments) {
      if (!catalog.has(s)) {
        catalog.set(s, {
          code: codes,
          series: (codes.match(/^[A-Z]+/) || [null])[0],
          category: f5 ? Number(f5) : null,
        });
      }
    }
  }
  // 好感归属：给出中文标题
  const love = loadTableRows(dataDir, 'LoveAvgData.bytes');
  const plByF1 = new Map();
  for (const item of loadTableRows(dataDir, 'AvgPlotData.bytes')) {
    plByF1.set(String(fieldVal(item, '1')), fieldVal(item, '2'));
  }
  for (const item of love) {
    const gid = fieldVal(item, '3');
    if (gid !== '1052') continue;   // 只标可露凯的
    const code = plByF1.get(String(fieldVal(item, '1')));
    if (!code) continue;
    const map = require('../plot-segment-map');
    for (const s of map.segmentsOfCodes(code).segments) {
      const c = catalog.get(s) || {};
      c.ownEpisode = Number(fieldVal(item, '4'));
      c.title = textMap.get(String(fieldVal(item, '5'))) || null;
      catalog.set(s, c);
    }
  }
  return catalog;
}

// ---- 导出 plots ----
function exportPlots(opts) {
  const dataDir = opts.data;
  const outDir = opts.out;
  const textMap = loadTextMapDirect(dataDir, opts.lang);
  if (!textMap) { console.log('错误: 找不到文本表'); return; }

  const segs = collectSegments(dataDir);
  const catalog = buildCatalog(dataDir, textMap);

  // 要导出的段
  let wanted;
  if (opts.segments) {
    wanted = opts.segments.split(',').map(s => s.trim()).filter(Boolean);
  } else if (opts.fromIndex) {
    const idx = JSON.parse(fs.readFileSync(opts.fromIndex, 'utf8'));
    const list = idx.results || idx;
    wanted = list.filter(x => x.role === 'protagonist').map(x => x.segment);
  } else {
    console.log('错误: 需要 --segments <段号列表> 或 --from-index <索引.json>');
    return;
  }

  fs.mkdirSync(outDir, { recursive: true });
  const summary = [];
  let totalChars = 0, totalLines = 0;

  for (const seg of wanted) {
    const rows = segs.get(seg);
    if (!rows) {
      summary.push({ segment: seg, status: 'not_found' });
      continue;
    }
    const lines = [];
    let chars = 0;
    for (const r of rows) {
      const raw2 = textMap.get(String(r.f2)) || '';
      const raw3 = textMap.get(String(r.f3)) || '';
      const raw = raw2 || raw3;
      if (!raw) continue;
      const body = stripColor(raw);
      const speaker = extractSpeaker(raw);
      const kind = classifyLine(body);
      lines.push({
        seq: Number(r.id.slice(-3)),
        textId: String(r.f2),
        text: body,
        kind,
        speaker: speaker || null,
        speakerSource: speaker ? 'label' : null,
      });
      chars += body.length;
      totalLines++;
    }
    const info = catalog.get(seg) || {};
    const out = {
      segment: seg,
      code: info.code || null,
      series: info.series || null,
      category: info.category || null,
      title: info.title || null,
      ownEpisode: info.ownEpisode || null,
      lineCount: lines.length,
      charCount: chars,
      speakerNote: lines.some(l => l.speaker)
        ? '部分行含说话人标注（source=label）'
        : '无说话人标注：游戏未把说话人写入文本表，此项为 null',
      lines,
    };
    const fn = seg + '.json';
    fs.writeFileSync(path.join(outDir, fn), JSON.stringify(out, null, 1), 'utf8');
    totalChars += chars;
    summary.push({ segment: seg, file: fn, lineCount: lines.length, charCount: chars, title: out.title });
  }

  fs.writeFileSync(path.join(outDir, '_summary.json'), JSON.stringify({
    generatedAt: new Date().toISOString(),
    dataDir,
    totalSegments: summary.filter(s => s.file).length,
    totalLines,
    totalChars,
    segments: summary,
  }, null, 1), 'utf8');

  console.log('✔ 导出剧情段: ' + summary.filter(s => s.file).length + ' / ' + wanted.length);
  console.log('✔ 总行数: ' + totalLines + '，总字数: ' + totalChars);
  console.log('✔ 输出目录: ' + outDir);
  const missing = summary.filter(s => s.status === 'not_found');
  if (missing.length) console.log('⚠ 未找到的段: ' + missing.map(s => s.segment).join(','));
}

async function cmdExport(opts) {
  const what = opts.name;   // books 或 plots
  if (!what) {
    console.log('用法: export <books|plots> --data <目录> --out <目录> [--segments ...] [--from-index ...]');
    return;
  }
  if (what === 'plots') return exportPlots(opts);
  if (what === 'books') {
    // 复用 book 命令逻辑：直接调用 cmdBook 再把结果拆成单文件
    const { cmdBook } = require('./book');
    const tmpOut = opts.out;
    fs.mkdirSync(tmpOut, { recursive: true });
    await cmdBook(opts);
    const combined = path.join(tmpOut, 'utage剧本书_说话人.json');
    if (!fs.existsSync(combined)) { console.log('错误: book 产物未生成'); return; }
    const books = JSON.parse(fs.readFileSync(combined, 'utf8'));
    const dir = path.join(tmpOut, 'books');
    fs.mkdirSync(dir, { recursive: true });
    let totalLines = 0, totalChars = 0;
    for (const b of books) {
      const fn = b.chapter + '.json';
      fs.writeFileSync(path.join(dir, fn), JSON.stringify(b, null, 1), 'utf8');
      totalLines += b.lineCount;
      for (const l of b.lines) totalChars += (l.text || '').length;
    }
    console.log('✔ 拆分为单文件: ' + books.length + ' 本 → ' + dir);
    console.log('✔ 总行数: ' + totalLines + '，总字数: ' + totalChars);
    return;
  }
  console.log('未知导出类型: ' + what);
}

module.exports = { cmdExport, collectSegments, buildCatalog, loadTextMapDirect };
