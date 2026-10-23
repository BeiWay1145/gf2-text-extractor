// 通用文件工具：递归遍历 / 建目录
'use strict';
const fs = require('fs');
const path = require('path');

function walk(dir, out, rel) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    const r = rel ? rel + '\\' + ent.name : ent.name;
    if (ent.isDirectory()) walk(full, out, r);
    else out.push(r);
  }
}

function ensureDir(p) { fs.mkdirSync(p, { recursive: true }); }

module.exports = { walk, ensureDir };
