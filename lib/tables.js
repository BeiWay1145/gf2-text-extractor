// 文本表加载（供其他命令解析文本 ID 引用）
'use strict';
const fs = require('fs');
const path = require('path');
const { parseLangPackage } = require('./protobuf');

// 加载文本表为 Map（供其他命令解析文本引用）
function loadTextMap(opts) {
  const p = path.join(opts.data, 'Table', 'LangPackageTable' + (opts.lang || 'Cn') + 'Data.bytes');
  if (!fs.existsSync(p)) return null;
  const arr = parseLangPackage(fs.readFileSync(p));
  return new Map(arr.map(x => [x.Id, x.Content]));
}

module.exports = { loadTextMap };
