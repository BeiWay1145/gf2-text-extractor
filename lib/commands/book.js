// book 命令：提取 Utage .book 剧本书，输出「说话人 + 立绘 + 台词」结构化数据
//
// 数据来源：AssetBundle 内的 MonoBehaviour（m_Name 以 .book 结尾）
// 结构：importGridList[0].rows[]，每行 Command / Arg1.. / Text / Voice
//   Command=="Text" 的行格式为 ["Text", 立绘ID, 说话人名, 文本ID]
//   文本ID 可直接对应 AvgContentData / Avg3dContentData 的 id，
//   再经 LangPackageTable 解出台词原文。
//
// 需要 Python + UnityPy（与 utage 命令相同依赖）。
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { loadTextMap } = require('../tables');
const { decodeTable } = require('../protobuf');
const { classifyLine } = require('../plot-line-classify');

// 取 protobuf 字段值（varint/str 直取，msg 取内层 1 号字段）
function fieldValue(item, key) {
  const m = item && item.v ? item.v : item;
  const a = m && m[key];
  if (!a || !a.length) return null;
  const v = a[0];
  if (v.t === 'varint' || v.t === 'str') return String(v.v);
  if (v.t === 'msg' && v.v && v.v['1'] && v.v['1'][0]) return String(v.v['1'][0].v);
  return null;
}

// Python 端的提取器：解出 .book 的原始 rows，JSON 输出
const BOOK_PY = `# -*- coding: utf-8 -*-
import sys, os, io, json
AB_DIR = sys.argv[1]
OUT_JSON = sys.argv[2]
KEY = bytes([0x55, 0x6E, 0x69, 0x74, 0x79, 0x46, 0x53, 0x00, 0x00, 0x00, 0x00, 0x07, 0x35, 0x2E, 0x78, 0x2E])
# GF2 的 AssetBundle 只对前 32KB 做 XOR（0x1000 * 8 == 32768 字节），其余是明文
ENC_SIZE = 0x1000 * 8

def decrypt(data):
    n = min(len(KEY), len(data))
    filekey = bytearray(n)
    for i in range(n):
        filekey[i] = data[i] ^ KEY[i]
    size = min(ENC_SIZE, len(data))
    out = bytearray(data)
    for i in range(size):
        out[i] ^= filekey[i % len(filekey)]
    return bytes(out)

try:
    import UnityPy
except ImportError:
    print('NEED_UNITYPY')
    sys.exit(2)

# 搜索含 .book 的 bundle。
# .book 可能在文件任意偏移，因此必须读全文（不能只读头部，实测有在 2.3MB 处的）。
# 为控制耗时：只读前 16MB（本地最大 bundle 约 15.8MB），超过的跳过并计数。
MAX_SCAN = 16 * 1024 * 1024
paths = []
for root_dir, dirs, files in os.walk(AB_DIR):
    for f in files:
        if f.endswith('.bundle'):
            paths.append(os.path.join(root_dir, f))
paths.sort()

cand = []
skipped = 0
for p in paths:
    try:
        size = os.path.getsize(p)
        if size > MAX_SCAN:
            skipped += 1
            continue
        with open(p, 'rb') as fh:
            if b'.book' in decrypt(fh.read()):
                cand.append(p)
    except Exception:
        pass
print('跳过超大文件:', skipped)

books = {}
for p in cand:
    name = os.path.basename(p)
    try:
        env = UnityPy.load(io.BytesIO(decrypt(open(p, 'rb').read())))
    except Exception:
        continue
    for o in env.objects:
        if o.type.name != 'MonoBehaviour':
            continue
        try:
            t = o.read_typetree()
        except Exception:
            continue
        nm = str(t.get('m_Name', ''))
        if not nm.endswith('.book'):
            continue
        grid = t.get('importGridList')
        if not grid:
            continue
        rows = grid[0]['rows']
        texts = []
        for r in rows:
            s = r['strings']
            if s and s[0] == 'Text':
                texts.append({'row': r['rowIndex'], 'cells': list(s)})
        books[nm] = {'bundle': name, 'rows': len(rows), 'texts': texts}

json.dump({'bundleTotal': len(paths), 'candidate': len(cand), 'books': books},
          open(OUT_JSON, 'w', encoding='utf-8'), ensure_ascii=False)
print('BUNDLES:%d CAND:%d BOOKS:%d' % (len(paths), len(cand), len(books)))
`;

async function cmdBook(opts) {
  console.log('==== Utage 剧本书提取 ====');
  // 支持两种布局：标准游戏目录的 AssetBundles_Windows/，
  // 以及迁移/精简后的扁平 bundles/ 目录
  let abDir = path.join(opts.data, 'AssetBundles_Windows');
  if (!fs.existsSync(abDir)) {
    const alt = path.join(opts.data, 'bundles');
    if (fs.existsSync(alt)) abDir = alt;
  }
  if (!fs.existsSync(abDir)) {
    console.log('错误: 找不到 AssetBundles_Windows/ 或 bundles/ 目录: ' + opts.data);
    return;
  }
  console.log('bundle 目录: ' + abDir);

  // 1. 检查 Python + UnityPy
  let pythonOk = false;
  try {
    const check = execFileSync('python', ['-c', 'import UnityPy; print("ok")'], { encoding: 'utf8', timeout: 15000 });
    pythonOk = check.trim() === 'ok';
  } catch (e) { pythonOk = false; }
  if (!pythonOk) {
    console.log('需要 Python + UnityPy 才能提取剧本书。');
    console.log('安装: pip install --index-url http://pypi.tuna.tsinghua.edu.cn/simple UnityPy');
    console.log('（仅 book / utage 命令需要；其余命令零依赖）');
    return;
  }

  // 2. 写临时脚本并执行
  const tmpPy = path.join(opts.out, '_book_extract.py');
  const tmpJson = path.join(opts.out, '_book_raw.json');
  fs.writeFileSync(tmpPy, BOOK_PY, 'utf8');
  try {
    const out = execFileSync('python', [tmpPy, abDir, tmpJson], { encoding: 'utf8', timeout: 1800000, maxBuffer: 16 * 1024 * 1024 });
    console.log(out.trim());
  } catch (e) {
    console.log('Python 脚本执行失败: ' + String(e.stderr || e.message).slice(0, 500));
    return;
  }
  if (!fs.existsSync(tmpJson)) { console.log('错误: 未生成剧本书数据'); return; }

  const raw = JSON.parse(fs.readFileSync(tmpJson, 'utf8'));
  const books = raw.books || {};

  // 3. 建立文本 ID -> 台词原文 的解析链
  //
  // 关键：book 里的「文本ID」（如 222001001）**不是** LangPackageTable 的 Id，
  // 而是 AvgContentData / Avg3dContentData 的行 id。
  // 真实链路是：book 文本ID -> 内容表行 -> f2(男版)/f3(女版) -> LangPackageTable -> 台词
  // 表目录：优先 --tables，其次 <data>/Table，再次 <data>/raw-bytes，最后 <data>
  const tableDir = (() => {
    const cands = [
      opts.tables,
      path.join(opts.data, 'Table'),
      path.join(opts.data, 'raw-bytes'),
      opts.data,
    ].filter(Boolean);
    for (const c of cands) {
      if (fs.existsSync(path.join(c, 'LangPackageTable' + (opts.lang || 'Cn') + 'Data.bytes'))) return c;
    }
    return cands[0];
  })();
  console.log('表目录: ' + tableDir);

  const map = loadTextMap({ data: tableDir, lang: opts.lang });
  if (!map) {
    console.log('警告: 找不到文本表，只能输出文本 ID，无法解出台词原文');
  }
  const contentById = new Map();
  for (const file of ['AvgContentData.bytes', 'Avg3dContentData.bytes']) {
    const p = path.join(tableDir, file);
    if (!fs.existsSync(p)) continue;
    const t = decodeTable(fs.readFileSync(p));
    for (const item of (t['1'] || [])) {
      const id = fieldValue(item, '1');
      if (id && !contentById.has(id)) {
        contentById.set(id, { f2: fieldValue(item, '2'), f3: fieldValue(item, '3') });
      }
    }
  }
  console.log('内容表行数: ' + contentById.size);

  // 把 book 文本 ID 解析成台词原文（优先男版 f2，回退女版 f3）
  function resolveText(textId) {
    if (!textId) return '';
    const row = contentById.get(String(textId));
    if (!row) return '';
    return (map && map.get(String(row.f2))) || (map && map.get(String(row.f3))) || '';
  }

  // 4. 组装输出
  const result = [];
  for (const name of Object.keys(books).sort()) {
    const b = books[name];
    const chapter = name.replace(/\.book$/, '');
    const lines = [];
    for (const t of b.texts) {
      const cells = t.cells.filter(Boolean);
      const ids = cells.filter(x => /^[0-9]{9,10}$/.test(x));
      const textId = ids.length ? ids[ids.length - 1] : null;
      const speaker = cells.length >= 3 ? cells[2] : null;
      const avatar = cells.length >= 3 ? cells[1] : null;
      const bodyText = resolveText(textId);
      lines.push({
        row: t.row,
        speaker: speaker || null,
        speakerSource: speaker ? 'book' : null,
        avatarId: avatar || null,
        textId: textId,
        text: bodyText,
        kind: classifyLine(bodyText),
      });
    }
    result.push({
      book: name,
      chapter: chapter,
      bundle: b.bundle,
      lineCount: lines.length,
      speakers: [...new Set(lines.map(l => l.speaker).filter(Boolean))],
      lines,
    });
  }

  const outFile = path.join(opts.out, 'utage剧本书_说话人.json');
  fs.writeFileSync(outFile, JSON.stringify(result, null, 1), 'utf8');

  const totalLines = result.reduce((a, b) => a + b.lineCount, 0);
  const allSpeakers = new Set();
  for (const b of result) for (const s of b.speakers) allSpeakers.add(s);

  console.log('✔ 剧本书: ' + result.length + ' 本, ' + totalLines + ' 行');
  console.log('✔ 说话人: ' + allSpeakers.size + ' 个');
  console.log('✔ 输出: ' + outFile);

  // 清理临时文件
  try { fs.unlinkSync(tmpPy); fs.unlinkSync(tmpJson); } catch (e) {}
}

module.exports = { cmdBook };
