'use strict';

/**
 * 数据层：把「提取产物 JSON + 游戏表」装成一份可查询的内存模型。
 *
 * 三条实测结论决定了这里的设计（改之前先看 scripts 下的探针）：
 *   1. 行 id 有两种长度：9 位 = 6 位文档号 + 3 位序号；10 位 = 6 位文档号 + 7 位子段 + 3 位序号。
 *      界面上的「一段剧情」按前 6 位聚合（3311 段），子段只作为段内小节分页。
 *      lib/commands/export.js 用的是 slice(0,-3)，会拆出 3558 个碎片，所以这里不复用它。
 *   2. 全量文本表 51.8 万条只留在服务端；前端只拿当页结果。
 *      全表线性扫描一次约 50–220ms，够用，不需要倒排索引。
 *   3. 不做 textId -> 行 的全局反查索引（实测要 500MB），搜索时直接遍历 19.3 万行。
 */

const fs = require('fs');
const path = require('path');

const { resolveTableFile } = require('../tables');
const { decodeTable } = require('../protobuf');
const { loadTextMapDirect, buildCatalog } = require('../commands/export.js');
const { classifyLine, splitSpeakerPrefix, stripColor } = require('../plot-line-classify');

// 内容行表：两表字段一致（1=行 id，2=男指文本 id，3=女指文本 id）
const CONTENT_TABLES = [
  { file: 'AvgContentData.bytes', tag: 'Avg' },
  { file: 'Avg3dContentData.bytes', tag: 'Avg3d' },
];

// 产物文件多候选名：历史版本改过几轮命名，按顺序探测
const OUT_CANDIDATES = {
  roles: ['角色档案_全.json', 'roles.json'],
  npcs: ['NPC对话档案_DialoguePage.json', 'npc.json'],
  timeline: ['角色剧情时间线_全.json', 'timeline.json'],
  texts: ['全量文本表_46万.json', 'LangPackageTableCnData.json'],
};

// 没有走 AvgPlotData 的段（誓约、皮肤）靠这张表兜底；键是 6 位文档号
const TITLE_FALLBACK = {
  '140010': '誓约（婚纱）',
  '800101': '皮肤·澧心憩影',
};

const UNCLASSIFIED = '未分类';

const CATEGORY_NAMES = {
  1: '主线', 10: '活动', 11: '活动', 21: '支线', 95: '其他', 96: '其他',
  97: '好感剧情', 98: '番外', 99: '通讯',
};

const SERIES_NAMES = {
  M: '主线', MA: '主线', A: '支线', AA: '支线', SA: '支线', D: '日常',
  P: '通讯', F: '番外', T: '好感剧情', E: '活动', EA: '活动',
};

/** protobuf 节点取标量：varint / str 直接给字符串，单层 message 往里取 1 号字段 */
function scalar(node) {
  if (!node) return null;
  const v = node.v;
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (v && typeof v === 'object' && Array.isArray(v['1']) && v['1'].length) {
    return scalar(v['1'][0]);
  }
  return null;
}

/** 取一行的某个字段 */
function rowField(item, no) {
  const arr = item && item.v && item.v[no];
  if (!Array.isArray(arr) || !arr.length) return null;
  return scalar(arr[0]);
}

/** 在目录里按候选名找产物；文件坏了会继续试下一个名字 */
function loadList(outDir, candidates) {
  for (const name of candidates) {
    const file = path.join(outDir, name);
    if (!fs.existsSync(file)) continue;
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(data)) return { file, data };
    } catch (err) {
      // 这个候选文件坏了，换下一个
    }
  }
  return null;
}

/** 产物目录探测：目录存在才算数 */
function resolveOutDir(outDir) {
  if (outDir && fs.existsSync(outDir)) return path.resolve(outDir);
  return null;
}

function normType(value) {
  const raw = value == null ? '' : String(value).trim();
  if (!raw || raw === '-' || raw === '—') return UNCLASSIFIED;
  return raw;
}

function normRole(item) {
  const voices = Array.isArray(item.voices)
    ? item.voices.filter((v) => typeof v === 'string' && v.trim())
    : [];
  const tuple = (v) => ({
    id: v && v.id != null ? String(v.id) : '',
    title: (v && v.title) || '',
    content: (v && v.content) || '',
  });
  return {
    gunId: item.gunId == null ? '' : String(item.gunId),
    characterId: item.characterId == null ? null : item.characterId,
    name: item.name || item.nameCn || '',
    nameCn: item.nameCn || item.name || '',
    type: normType(item.type),
    code: item.code || '',
    introduce: item.introduce || '',
    dialogue: item.dialogue || '',
    voices,
    loveVoices: Array.isArray(item.loveVoices) ? item.loveVoices.map(tuple) : [],
    dailies: Array.isArray(item.dailies) ? item.dailies.map(tuple) : [],
  };
}

function normNpc(item) {
  const dialogues = Array.isArray(item.dialogues)
    ? item.dialogues.map((d) => ({
        id: d && d.id != null ? String(d.id) : '',
        groupId: d && d.groupId != null ? String(d.groupId) : '',
        speaker: (d && d.speaker) || '',
        avatar: (d && d.avatar) || '',
        text: (d && d.text) || '',
      }))
    : [];
  return {
    name: item.name || '',
    kind: item.kind || 'npc',
    dialogueCount: item.dialogueCount != null ? item.dialogueCount : dialogues.length,
    dialogues,
  };
}

/**
 * 装配整份模型。同步执行，本机实测约 2.2 秒（行表 1.2s + 文本表 0.9s + 其余 0.1s）。
 */
function buildModel(opts) {
  // dataDir 允许为 null：产物 JSON 单独也能撑起角色页 / NPC 页，只是没有剧情正文
  const dataDir = opts.dataDir && fs.existsSync(opts.dataDir) ? opts.dataDir : null;
  const outDir = opts.outDir;
  const lang = opts.lang || 'Cn';
  const timings = {};

  /** 表文件查找：没有数据目录时直接放弃，避免 path.join(null) 抛错 */
  const findTable = (name) => {
    if (!dataDir) return null;
    try {
      return resolveTableFile(dataDir, name);
    } catch (err) {
      return null;
    }
  };

  // ---- 1. 行表：id -> { f2, f3 } ----
  let mark = Date.now();
  const rows = [];
  const seen = new Set();
  for (const spec of CONTENT_TABLES) {
    const file = findTable(spec.file);
    if (!file) continue;
    const table = decodeTable(fs.readFileSync(file))['1'] || [];
    for (const item of table) {
      const id = rowField(item, '1');
      // 7 位以下的 id 是「米蒂尔」「居民A」这类纯名字行，不属于任何剧情段
      if (!id || id.length < 7) continue;
      if (seen.has(id)) continue;
      seen.add(id);
      rows.push({ id, f2: rowField(item, '2'), f3: rowField(item, '3'), src: spec.tag });
    }
  }
  // 按 id 升序：搜索分页与段内顺序都依赖这个稳定顺序
  rows.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  timings.rows = Date.now() - mark;

  // ---- 2. 按 6 位文档号聚合成「段」 ----
  mark = Date.now();
  const docs = new Map();
  for (const row of rows) {
    const seg = row.id.slice(0, 6);
    let doc = docs.get(seg);
    if (!doc) {
      doc = { seg, rows: [], children: new Map() };
      docs.set(seg, doc);
    }
    doc.rows.push(row);
    const childKey = row.id.slice(0, row.id.length - 3);
    let bucket = doc.children.get(childKey);
    if (!bucket) {
      bucket = [];
      doc.children.set(childKey, bucket);
    }
    bucket.push(row);
  }
  const segs = Array.from(docs.keys()).sort();
  const segOrder = new Map();
  segs.forEach((seg, i) => segOrder.set(seg, i));
  timings.docs = Date.now() - mark;

  // ---- 3. 全量文本表（只在服务端） ----
  mark = Date.now();
  let textMap = null;
  try {
    textMap = loadTextMapDirect(dataDir, lang) || new Map();
  } catch (err) {
    textMap = new Map();
  }
  if (!textMap.size) {
    const fallback = loadList(outDir, OUT_CANDIDATES.texts);
    if (fallback) {
      for (const item of fallback.data) {
        if (item && item.Id != null) textMap.set(String(item.Id), item.Content || '');
      }
    }
  }
  timings.texts = Date.now() - mark;

  // ---- 4. 段目录（标题、系列、分类） ----
  mark = Date.now();
  let catalog = new Map();
  try {
    catalog = buildCatalog(dataDir, textMap) || new Map();
  } catch (err) {
    catalog = new Map();
  }
  for (const [seg, info] of catalog) {
    const doc = docs.get(seg);
    if (doc) doc.catalog = info;
  }
  timings.catalog = Date.now() - mark;

  // ---- 5. 产物 JSON ----
  mark = Date.now();
  const rolesFile = loadList(outDir, OUT_CANDIDATES.roles);
  const npcFile = loadList(outDir, OUT_CANDIDATES.npcs);
  const tlFile = loadList(outDir, OUT_CANDIDATES.timeline);

  const roles = rolesFile ? rolesFile.data.map(normRole) : [];
  const npcs = npcFile ? npcFile.data.map(normNpc) : [];
  const timeline = tlFile
    ? tlFile.data.map((t) => ({
        name: t.name || '',
        gunId: t.gunId == null ? null : String(t.gunId),
        isSelf: !!t.isSelf,
        lineCount: t.lineCount != null ? t.lineCount : (t.lines || []).length,
        lines: Array.isArray(t.lines)
          ? t.lines.map((l) => ({
              id: l && l.id != null ? String(l.id) : '',
              src: (l && l.src) || '',
              text: (l && l.text) || '',
              speaker: (l && l.speaker) || '',
            }))
          : [],
      }))
    : [];

  const rolesByGun = new Map();
  for (const r of roles) if (r.gunId) rolesByGun.set(r.gunId, r);
  const npcsByName = new Map();
  for (const n of npcs) npcsByName.set(n.name, n);

  const timelineByGun = new Map();
  const timelineByName = new Map();
  for (const t of timeline) {
    if (t.gunId) timelineByGun.set(t.gunId, t);
    if (t.name) timelineByName.set(t.name, t);
  }

  // 行 id -> 确定性说话人（时间线里带标注的行，约 3400 条）
  const speakerByRow = new Map();
  for (const t of timeline) {
    for (const line of t.lines) {
      if (line.id && line.speaker) speakerByRow.set(line.id, line.speaker);
    }
  }
  timings.outputs = Date.now() - mark;

  return {
    dataDir,
    outDir,
    lang,
    rows,
    docs,
    segs,
    segOrder,
    textMap,
    catalog,
    roles,
    npcs,
    timeline,
    rolesByGun,
    npcsByName,
    timelineByName,
    timelineByGun,
    speakerByRow,
    timings,
    builtAt: new Date().toISOString(),
    files: {
      roles: rolesFile ? path.basename(rolesFile.file) : null,
      npcs: npcFile ? path.basename(npcFile.file) : null,
      timeline: tlFile ? path.basename(tlFile.file) : null,
    },
  };
}

// ---------------------------------------------------------------------------
// 行与段的渲染
// ---------------------------------------------------------------------------

/** 取一行实际展示的文本：男指优先，缺失回落女指 */
function rowText(model, row, female) {
  if (!row) return '';
  if (female && row.f3) {
    const alt = model.textMap.get(row.f3);
    if (alt) return alt;
  }
  if (row.f2) {
    const t = model.textMap.get(row.f2);
    if (t) return t;
  }
  if (row.f3) {
    const t = model.textMap.get(row.f3);
    if (t) return t;
  }
  return '';
}

/**
 * 把一行原料转成界面要的 { kind, speaker, text }。
 * 说话人来源：文本自带的 <color=名字：> 前缀 > 时间线里的确定性标注。
 * 不做启发式推断——项目实测推断准确率只有 49.2%，宁可留空。
 */
function decorateLine(model, row, knownSpeaker, female) {
  const raw = rowText(model, row, !!female);
  const known = knownSpeaker || model.speakerByRow.get(row.id) || '';
  const split = splitSpeakerPrefix(raw, known || null);
  const body = stripColor(split.text != null ? split.text : raw);
  return {
    id: row.id,
    kind: classifyLine(body),
    speaker: split.speaker || known || '',
    text: body,
  };
}

/** 段标题：官方标题 > 兜底表 > 类别 + 剧情代号 */
function docTitle(info, seg) {
  if (info && info.title) return info.title;
  if (TITLE_FALLBACK[seg]) return TITLE_FALLBACK[seg];
  const parts = [];
  if (info && info.series && SERIES_NAMES[info.series]) parts.push(SERIES_NAMES[info.series]);
  else if (info && info.category != null && CATEGORY_NAMES[info.category]) {
    parts.push(CATEGORY_NAMES[info.category]);
  }
  if (info && info.code) parts.push(String(info.code).split(',')[0]);
  if (!parts.length) return '剧情 ' + seg;
  return parts.join(' · ');
}

function docLabel(model, seg) {
  const doc = model.docs.get(seg);
  return doc && doc.catalog ? doc.catalog : null;
}

/**
 * 一段剧情的完整渲染数据；子段（10 位 id 的前 7 位）作为小节分页。
 * opts.female 为真时展示「她」那一版文本（游戏里同一句有男指/女指两套）。
 */
function getDoc(model, seg, opts) {
  const female = !!(opts && opts.female);
  const doc = model.docs.get(seg);
  if (!doc) return null;
  const info = doc.catalog || null;
  const children = [];
  for (const [key, bucket] of doc.children) {
    children.push({
      key,
      sub: key !== seg,
      lines: bucket.map((row) => decorateLine(model, row, null, female)),
    });
  }
  children.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  const idx = model.segOrder.has(seg) ? model.segOrder.get(seg) : -1;
  return {
    seg,
    title: docTitle(info, seg),
    code: info ? info.code || '' : '',
    series: info ? info.series || '' : '',
    category: info && info.category != null ? info.category : null,
    locKey: info ? info.locKey || '' : '',
    lineCount: doc.rows.length,
    children,
    prev: idx > 0 ? model.segs[idx - 1] : null,
    next: idx >= 0 && idx < model.segs.length - 1 ? model.segs[idx + 1] : null,
    prevTitle: idx > 0 ? docTitle(docLabel(model, model.segs[idx - 1]), model.segs[idx - 1]) : '',
    nextTitle: idx >= 0 && idx < model.segs.length - 1
      ? docTitle(docLabel(model, model.segs[idx + 1]), model.segs[idx + 1]) : '',
  };
}

/** 对话页：DialoguePageData 里同一 groupId 的若干句，独立于剧情段（有 9 个 groupId 与段号撞车） */
function getDialog(model, groupId) {
  const hits = [];
  for (const npc of model.npcs) {
    for (const d of npc.dialogues) {
      if (d.groupId === groupId) hits.push({ npc: npc.name, d });
    }
  }
  if (!hits.length) return null;
  hits.sort((a, b) => a.d.id.localeCompare(b.d.id));
  return {
    groupId,
    speaker: hits[0].d.speaker || '',
    avatar: hits[0].d.avatar || '',
    npc: hits[0].npc,
    lineCount: hits.length,
    lines: hits.map(({ d }) => {
      const body = stripColor(d.text);
      return { id: d.id, kind: classifyLine(body), speaker: d.speaker || '', text: body };
    }),
  };
}

// ---------------------------------------------------------------------------
// 列表
// ---------------------------------------------------------------------------

/** 首页卡片用的精简角色信息（68 条，一次发完不到 20KB） */
function listRoles(model) {
  return model.roles.map((r) => {
    const tl = model.timelineByGun.get(r.gunId);
    return {
      gunId: r.gunId,
      name: r.name,
      type: r.type,
      code: r.code,
      introduce: r.introduce,
      voiceCount: r.voices.length + r.loveVoices.length + r.dailies.length,
      lineCount: tl ? tl.lineCount : 0,
      segments: tl ? new Set(tl.lines.map((l) => l.id.slice(0, 6))).size : 0,
    };
  });
}

function listNpcs(model) {
  return model.npcs.map((n) => {
    const tl = model.timelineByName.get(n.name);
    return {
      name: n.name,
      dialogueCount: n.dialogueCount,
      sample: n.dialogues.length ? stripColor(n.dialogues[0].text).slice(0, 40) : '',
      lineCount: tl ? tl.lineCount : 0,
    };
  });
}

function typeHistogram(model) {
  const map = new Map();
  for (const r of model.roles) map.set(r.type, (map.get(r.type) || 0) + 1);
  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([name, count]) => ({ name, count }));
}

/**
 * 段目录分页：阅读器要一个能浏览 3311 段的入口。
 * 支持按标题/段号/代号搜，按系列筛。
 */
function listSegments(model, opts) {
  const options = opts || {};
  const q = String(options.q || '').trim();
  const series = String(options.series || '').trim();
  const size = Math.max(1, Math.min(200, options.size | 0 || 60));
  const page = Math.max(1, options.page | 0 || 1);

  const all = [];
  for (const seg of model.segs) {
    const doc = model.docs.get(seg);
    const info = doc && doc.catalog ? doc.catalog : null;
    const title = docTitle(info, seg);
    if (series && (!info || info.series !== series)) continue;
    if (q) {
      const hay = seg + ' ' + title + ' ' + (info ? info.code || '' : '');
      if (hay.indexOf(q) < 0) continue;
    }
    all.push({
      seg,
      title,
      series: info ? info.series || '' : '',
      category: info && info.category != null ? info.category : null,
      lines: doc ? doc.rows.length : 0,
    });
  }
  const total = all.length;
  const from = (page - 1) * size;
  return {
    q,
    series,
    total,
    page,
    size,
    pages: Math.ceil(total / size) || 0,
    items: all.slice(from, from + size),
  };
}

// ---------------------------------------------------------------------------
// 角色 / NPC 详情：把「关于这个人的所有官方语料」一次装好
// ---------------------------------------------------------------------------

/** 时间线行按段聚合；对话页的组号与剧情段号分开标 */
function groupTimelineBySeg(model, lines) {
  const map = new Map();
  for (const line of lines) {
    if (!line.id) continue;
    const kind = line.src === 'Dialogue' ? 'dialog' : 'doc';
    const seg = kind === 'dialog' ? line.id.slice(0, line.id.length - 3) : line.id.slice(0, 6);
    let entry = map.get(kind + ':' + seg);
    if (!entry) {
      entry = { seg, kind, lines: 0, firstId: line.id };
      map.set(kind + ':' + seg, entry);
    }
    entry.lines += 1;
    if (line.id < entry.firstId) entry.firstId = line.id;
  }
  const out = [];
  for (const entry of map.values()) {
    if (entry.kind === 'doc') {
      const doc = model.docs.get(entry.seg);
      out.push(Object.assign(entry, {
        title: docTitle(doc && doc.catalog ? doc.catalog : null, entry.seg),
        totalLines: doc ? doc.rows.length : 0,
        exists: !!doc,
      }));
    } else {
      out.push(Object.assign(entry, {
        title: '对话页 ' + entry.seg,
        totalLines: entry.lines,
        exists: true,
      }));
    }
  }
  out.sort((a, b) => (a.seg < b.seg ? -1 : a.seg > b.seg ? 1 : 0));
  return out;
}

function getRole(model, gunId) {
  const role = model.rolesByGun.get(String(gunId));
  if (!role) return null;
  const tl = model.timelineByGun.get(role.gunId) || null;
  const groups = tl ? groupTimelineBySeg(model, tl.lines) : [];
  const docGroups = groups.filter((g) => g.kind === 'doc' && g.exists);
  const dialogGroups = groups.filter((g) => g.kind === 'dialog');
  // 角色自己的好感剧情（LoveAvgData 里 ownGunId 指向她）
  const owned = [];
  for (const seg of model.segs) {
    const doc = model.docs.get(seg);
    const info = doc && doc.catalog;
    if (info && info.ownGunId && String(info.ownGunId) === role.gunId) {
      owned.push({
        seg,
        title: docTitle(info, seg),
        episode: info.ownEpisode == null ? null : info.ownEpisode,
        lines: doc.rows.length,
      });
    }
  }
  owned.sort((a, b) => (a.episode || 0) - (b.episode || 0));
  return {
    role,
    timeline: tl ? { name: tl.name, lineCount: tl.lineCount, segments: groups.length } : null,
    docGroups,
    dialogGroups,
    owned,
  };
}

function getNpc(model, name) {
  const npc = model.npcsByName.get(name);
  if (!npc) return null;
  const tl = model.timelineByName.get(name) || null;
  const groups = tl ? groupTimelineBySeg(model, tl.lines) : [];
  // 对话页按 groupId 归组，方便一句一句翻
  const map = new Map();
  for (const d of npc.dialogues) {
    let g = map.get(d.groupId);
    if (!g) {
      g = { groupId: d.groupId, speaker: d.speaker || '', avatar: d.avatar || '', count: 0, preview: '' };
      map.set(d.groupId, g);
    }
    g.count += 1;
    if (!g.preview) g.preview = stripColor(d.text).slice(0, 48);
  }
  return {
    npc,
    timeline: tl ? { lineCount: tl.lineCount, segments: groups.length } : null,
    docGroups: groups.filter((g) => g.kind === 'doc' && g.exists),
    dialogGroups: Array.from(map.values()),
  };
}

// ---------------------------------------------------------------------------
// 全文检索
// ---------------------------------------------------------------------------

/** 截一段带上下文的片段，标出命中的词，避免把整行（最长上万字）发给前端 */
function makeSnippet(text, terms, width) {
  const w = width || 44;
  let at = -1;
  let hitTerm = '';
  const lower = text.toLowerCase();
  for (const term of terms) {
    const i = lower.indexOf(term);
    if (i >= 0 && (at < 0 || i < at)) {
      at = i;
      hitTerm = term;
    }
  }
  if (at < 0) return { pre: '', match: '', post: text.slice(0, w * 2) };
  const start = Math.max(0, at - w);
  const end = Math.min(text.length, at + hitTerm.length + w);
  return {
    pre: (start > 0 ? '…' : '') + text.slice(start, at),
    match: text.slice(at, at + hitTerm.length),
    post: text.slice(at + hitTerm.length, end) + (end < text.length ? '…' : ''),
  };
}

/**
 * 全文检索：遍历 19.3 万行做子串匹配（多关键词为 AND），命中后按行 id 顺序分页。
 * 只返回当页片段，绝不把结果集整体发给前端。
 */
function search(model, query, page, size) {
  const q = String(query == null ? '' : query).trim();
  const limit = Math.max(1, Math.min(100, size | 0 || 20));
  const current = Math.max(1, page | 0 || 1);
  const from = (current - 1) * limit;
  const to = from + limit;

  const terms = q.split(/\s+/).filter(Boolean).slice(0, 6);
  if (!q || !terms.length) {
    return { q, total: 0, page: 1, size: limit, pages: 0, scanned: 0, ms: 0, hits: [] };
  }
  const needLower = /[A-Za-z]/.test(q);
  const lowered = terms.map((t) => (needLower ? t.toLowerCase() : t));

  const hits = [];
  let total = 0;
  const started = Date.now();

  for (const row of model.rows) {
    const text = rowText(model, row, false);
    if (!text) continue;
    const hay = needLower ? text.toLowerCase() : text;
    let ok = true;
    for (const term of lowered) {
      if (hay.indexOf(term) < 0) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    total += 1;
    if (total > from && total <= to) {
      const seg = row.id.slice(0, 6);
      const doc = model.docs.get(seg);
      const decor = decorateLine(model, row, null);
      hits.push({
        id: row.id,
        seg,
        src: row.src,
        title: docTitle(doc && doc.catalog ? doc.catalog : null, seg),
        kind: decor.kind,
        speaker: decor.speaker,
        snippet: makeSnippet(decor.text, lowered, 44),
      });
    }
  }

  return {
    q,
    total,
    page: current,
    size: limit,
    pages: Math.ceil(total / limit),
    scanned: model.rows.length,
    ms: Date.now() - started,
    hits,
  };
}

// ---------------------------------------------------------------------------
// 统计
// ---------------------------------------------------------------------------

function stats(model) {
  let withTitle = 0;
  let inCatalog = 0;
  for (const seg of model.segs) {
    const doc = model.docs.get(seg);
    if (doc && doc.catalog) {
      inCatalog += 1;
      if (doc.catalog.title || TITLE_FALLBACK[seg]) withTitle += 1;
    }
  }
  let titleFallback = 0;
  for (const seg of Object.keys(TITLE_FALLBACK)) {
    const doc = model.docs.get(seg);
    if (doc && !(doc.catalog && doc.catalog.title)) titleFallback += 1;
  }
  const seenGroup = new Set();
  for (const npc of model.npcs) for (const d of npc.dialogues) seenGroup.add(d.groupId);

  const seriesHist = new Map();
  for (const seg of model.segs) {
    const doc = model.docs.get(seg);
    const s = doc && doc.catalog && doc.catalog.series ? doc.catalog.series : '未归类';
    seriesHist.set(s, (seriesHist.get(s) || 0) + 1);
  }

  return {
    dataDir: model.dataDir,
    outDir: model.outDir,
    builtAt: model.builtAt,
    timings: model.timings,
    files: model.files,
    counts: {
      rows: model.rows.length,
      texts: model.textMap.size,
      segments: model.segs.length,
      catalog: model.catalog.size,
      segmentsInCatalog: inCatalog,
      segmentsWithTitle: withTitle + titleFallback,
      segmentsTitleFromFallback: titleFallback,
      roles: model.roles.length,
      npcs: model.npcs.length,
      npcDialogues: model.npcs.reduce((sum, n) => sum + n.dialogues.length, 0),
      dialogGroups: seenGroup.size,
      timelineProfiles: model.timeline.length,
      timelineLines: model.timeline.reduce((sum, t) => sum + t.lines.length, 0),
      loveVoices: model.roles.reduce((sum, r) => sum + r.loveVoices.length, 0),
      voiceLines: model.roles.reduce((sum, r) => sum + r.voices.length, 0),
      dailies: model.roles.reduce((sum, r) => sum + r.dailies.length, 0),
    },
    types: typeHistogram(model),
    series: Array.from(seriesHist.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count })),
  };
}

module.exports = {
  buildModel,
  resolveOutDir,
  loadList,
  rowText,
  decorateLine,
  docTitle,
  getDoc,
  getDialog,
  listRoles,
  listNpcs,
  listSegments,
  getRole,
  getNpc,
  search,
  stats,
  typeHistogram,
  OUT_CANDIDATES,
  CONTENT_TABLES,
  TITLE_FALLBACK,
  CATEGORY_NAMES,
  SERIES_NAMES,
  UNCLASSIFIED,
};
