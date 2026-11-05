// 缓存清单：Data 目录 size+mtime 比对，未变化时跳过解包
'use strict';
const fs = require('fs');
const path = require('path');
const { walk } = require('./util');

const MANIFEST_NAME = '.gf2_manifest.json';
function buildManifest(dataDir) {
  // 记录表目录下全部 .bytes 文件的 size + mtime
  // 标准布局取 <data>/Table，扁平布局取 <data> 本身
  const tableDir = fs.existsSync(path.join(dataDir, 'Table')) ? path.join(dataDir, 'Table') : dataDir;
  const files = [];
  const all = [];
  walk(tableDir, all, '');
  for (const r of all.sort()) {
    if (!r.endsWith('.bytes')) continue;
    const p = path.join(tableDir, r);
    try {
      const st = fs.statSync(p);
      files.push({ name: r, size: st.size, mtime: Math.floor(st.mtimeMs) });
    } catch (e) { /* 文件可能被占用，跳过 */ }
  }
  return { dataDir: path.resolve(dataDir), generatedAt: new Date().toISOString(), fileCount: files.length, files };
}
function cacheIsValid(outDir, dataDir) {
  const mp = path.join(outDir, MANIFEST_NAME);
  if (!fs.existsSync(mp)) return false;
  try {
    const m = JSON.parse(fs.readFileSync(mp, 'utf8'));
    if (path.resolve(m.dataDir) !== path.resolve(dataDir)) return false;
    // 重新计算当前 manifest 并与缓存比对（文件名集合一致 + 每项 size/mtime 一致）
    const cur = buildManifest(dataDir);
    if (cur.fileCount !== m.fileCount) return false;
    const a = new Map(m.files.map(f => [f.name, f]));
    for (const f of cur.files) {
      const c = a.get(f.name);
      if (!c || c.size !== f.size || c.mtime !== f.mtime) return false;
    }
    return true;
  } catch (e) { return false; }
}
function writeManifest(outDir, dataDir) {
  const m = buildManifest(dataDir);
  fs.writeFileSync(path.join(outDir, MANIFEST_NAME), JSON.stringify(m), 'utf8');
  return m;
}

module.exports = { MANIFEST_NAME, buildManifest, cacheIsValid, writeManifest };