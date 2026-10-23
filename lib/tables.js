// 文本表加载（供其他命令解析文本 ID 引用）
'use strict';
const fs = require('fs');
const path = require('path');
const { parseLangPackage } = require('./protobuf');

/**
 * 在给定目录里找文本表，支持两种布局：
 *   标准游戏目录： <data>/Table/LangPackageTableCnData.bytes
 *   扁平导出目录： <data>/LangPackageTableCnData.bytes
 * @returns {string|null} 实际文件路径
 */
function findTextTableFile(dataDir, lang) {
  const file = 'LangPackageTable' + (lang || 'Cn') + 'Data.bytes';
  const cands = [
    path.join(dataDir, 'Table', file),
    path.join(dataDir, file),
  ];
  for (const c of cands) if (fs.existsSync(c)) return c;
  return null;
}

// 加载文本表为 Map（供其他命令解析文本引用）
function loadTextMap(opts) {
  const p = findTextTableFile(opts.data, opts.lang);
  if (!p) return null;
  const arr = parseLangPackage(fs.readFileSync(p));
  return new Map(arr.map(x => [String(x.Id), x.Content]));
}

module.exports = { loadTextMap, findTextTableFile };
