// story 命令：解析 LangPackageTable 文本表（全量剧情/台词/UI 文本）
'use strict';
const fs = require('fs');
const path = require('path');
const { parseLangPackage } = require('../protobuf');

async function cmdStory(opts) {
  const tableDir = path.join(opts.data, 'Table');
  const lang = opts.lang || 'Cn';
  const files = ['LangPackageTable' + lang + 'BuiltinData.bytes', 'LangPackageTable' + lang + 'Data.bytes'];
  for (const f of files) {
    const p = path.join(tableDir, f);
    if (!fs.existsSync(p)) { console.log('跳过（不存在）: ' + f); continue; }
    const data = parseLangPackage(fs.readFileSync(p));
    const out = path.join(opts.out, f.replace(/\.bytes$/, '.json'));
    fs.writeFileSync(out, JSON.stringify(data), 'utf8');
    console.log('✔ ' + f + ' → ' + data.length + ' 条 → ' + out);
    // 阅读器别名：全量文本表_46万.json（只有 Data 主表）
    if (f.endsWith('Data.bytes')) {
      const alias = path.join(opts.out, '全量文本表_46万.json');
      fs.writeFileSync(alias, JSON.stringify(data), 'utf8');
      console.log('✔ 别名 → ' + alias);
    }
  }
}

module.exports = { cmdStory };
