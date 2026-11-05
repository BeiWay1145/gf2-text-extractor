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
const { resolveTableFile } = require('../tables');
const { fail, warn } = require('../cli');
const { classifyLine, stripColor, splitSpeakerPrefix } = require('../plot-line-classify');

// ---- 通用读取：表路径统一委托 lib/tables.js（Table/ 与扁平布局都支持）----
function tablePath(dataDir, file) {
  return resolveTableFile(dataDir, file);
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

// 已知剧情的标题（来自用户人工确认的游戏内显示名，不是机器推测）
const KNOWN_TITLES = {
  '1400101': '誓约（婚纱）',
  '800101': '皮肤·澧心憩影',
};

// 剧情目录：段号 -> {code, series, category, title, titleSource}
function buildCatalog(dataDir, textMap) {
  const map = require('../plot-segment-map');
  const catalog = new Map();
  const plRows = loadTableRows(dataDir, 'AvgPlotData.bytes');

  // 第一轮：代号 / 类别 / 本地化 key
  for (const item of plRows) {
    const codes = String(fieldVal(item, '2') || '');
    const locKey = fieldVal(item, '3');
    const f5 = fieldVal(item, '5');
    for (const s of map.segmentsOfCodes(codes).segments) {
      if (catalog.has(s)) continue;
      catalog.set(s, {
        code: codes,
        series: (codes.match(/^[A-Z]+/) || [null])[0],
        category: f5 ? Number(f5) : null,
        locKey: locKey || null,
        title: null,
        titleSource: null,
      });
    }
  }

  // 第二轮：好感剧情标题（LoveAvgData.f5 = 标题文本 ID）
  // 不限定 gunId：任何角色的好感剧情标题都能拿到，可露凯的会额外带 ownEpisode
  const plByF1 = new Map();
  for (const item of plRows) plByF1.set(String(fieldVal(item, '1')), fieldVal(item, '2'));

  for (const item of loadTableRows(dataDir, 'LoveAvgData.bytes')) {
    const code = plByF1.get(String(fieldVal(item, '1')));
    if (!code) continue;
    const titleId = fieldVal(item, '5');
    const titleText = titleId ? textMap.get(String(titleId)) : null;
    const gid = fieldVal(item, '3');
    for (const s of map.segmentsOfCodes(code).segments) {
      const c = catalog.get(s) || { code, series: 'T', category: null };
      if (gid === '1052') {
        c.ownEpisode = Number(fieldVal(item, '4'));
        c.ownGunId = gid;
      }
      if (titleText && !c.title) {
        c.title = titleText;
        c.titleSource = 'LoveAvgData';
      }
      catalog.set(s, c);
    }
  }

  // 第三轮：已知的特殊剧情补标题（来自用户人工确认）
  for (const [seg, c] of catalog) {
    if (!c.title && KNOWN_TITLES[seg]) {
      c.title = KNOWN_TITLES[seg];
      c.titleSource = 'manual';
    }
  }

  // 第四轮：其余剧情保留本地化 key 供人查；真中文标题游戏里不单独给，不硬造
  for (const [, c] of catalog) {
    if (!c.title && c.locKey) {
      c.titleSource = 'locKey';
    }
  }

  return catalog;
}


// 把一段剧情渲染成人类可读的纯文本
//
// 规则：
//   narration  直接输出（保留括号）
//   system     保留星号
//   dialog     有说话人 → 「说话人：台词」；无说话人 → 「台词」加引号
//   段落标题 + 分隔线 + 空行
function renderReadable(seg) {
  const title = seg.title || seg.code || seg.segment;
  const L = [];
  L.push(title);
  L.push('═'.repeat(Math.max(12, Math.min(40, title.length * 2))));
  L.push('');
  for (const l of seg.lines) {
    if (l.kind === 'narration') {
      L.push(l.text);
      L.push('');
    } else if (l.kind === 'system') {
      L.push(l.text);
      L.push('');
    } else {
      if (l.speaker) {
        L.push(l.speaker + '：' + l.text);
      } else {
        L.push('「' + l.text + '」');
      }
      L.push('');
    }
  }
  return L.join('\n');
}

// ---- 导出 plots ----
function exportPlots(opts) {
  const dataDir = opts.data;
  const outDir = opts.out;
  const textMap = loadTextMapDirect(dataDir, opts.lang);
  if (!textMap) return fail('找不到文本表 LangPackageTable' + (opts.lang || 'Cn') + 'Data.bytes');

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
    return fail('需要 --segments <段号列表> 或 --from-index <索引.json>');
  }

  fs.mkdirSync(outDir, { recursive: true });
  // --readable 指定的目录可能还不存在，先建掉（以前会 ENOENT）
  if (opts.readable) fs.mkdirSync(opts.readable, { recursive: true });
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
      // 剥离行首说话人前缀（「可露凯：」「{}：」），避免与 speaker 字段重复
      const spk = splitSpeakerPrefix(raw, null);
      const body = stripColor(spk.text);
      const kind = classifyLine(body);
      lines.push({
        seq: Number(r.id.slice(-3)),
        textId: String(r.f2),
        text: body,
        kind,
        speaker: spk.speaker,
        speakerSource: spk.speakerSource,
      });
      chars += body.length;
      totalLines++;
    }
    const info = catalog.get(seg) || {};
    // catalog 里没有该段时（如誓约、皮肤），用已知标题兜底
    const title = info.title || KNOWN_TITLES[seg] || null;
    const out = {
      segment: seg,
      code: info.code || null,
      series: info.series || null,
      category: info.category || null,
      title,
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

    // 人类可读版（小说式排版），便于直接阅读与复制到角色卡
    if (opts.readable) {
      const md = renderReadable(out);
      const base = (out.title || out.code || seg).replace(/[\\/:*?"<>|]/g, '_');
      fs.writeFileSync(path.join(opts.readable, base + '_' + seg + '.txt'), md, 'utf8');
    }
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
  const exported = summary.filter(s => s.file).length;
  if (missing.length) {
    console.log('⚠ 未找到的段: ' + missing.map(s => s.segment).join(','));
    process.exitCode = 1;
  }
  // 一个段都没导出来，视作失败
  if (exported === 0) return fail('没有任何剧情段被导出（段号是否正确？）');
  return true;
}

async function cmdExport(opts) {
  const what = opts.name;   // books 或 plots
  if (!what) {
    return fail('用法: export <books|plots> --data <目录> --out <目录> [--segments ...] [--from-index ...]');
  }
  if (what === 'plots') return exportPlots(opts);
  if (what === 'books') {
    // 复用 book 命令逻辑：直接调用 cmdBook 再把结果拆成单文件
    const { cmdBook } = require('./book');
    const tmpOut = opts.out;
    fs.mkdirSync(tmpOut, { recursive: true });
    await cmdBook(opts);
    const combined = path.join(tmpOut, 'utage剧本书_说话人.json');
    if (!fs.existsSync(combined)) return fail('book 产物未生成（需要 Python+UnityPy）');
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
    return true;
  }
  return fail('未知导出类型: ' + what + '（可选 books / plots）');
}

module.exports = { cmdExport, collectSegments, buildCatalog, loadTextMapDirect };