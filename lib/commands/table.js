// table 命令：通用数据表解码（protobuf → JSON）
'use strict';
const fs = require('fs');
const path = require('path');
const { decodeTable } = require('../protobuf');

async function cmdTable(opts) {
  if (!opts.name) { console.log('错误: table 命令需要 --name <表名>'); return; }
  const p = path.join(opts.data, 'Table', opts.name.endsWith('.bytes') ? opts.name : opts.name + '.bytes');
  if (!fs.existsSync(p)) { console.log('错误: 表不存在 ' + p); return; }
  const table = decodeTable(fs.readFileSync(p));
  const out = path.join(opts.out, opts.name.replace(/\.bytes$/, '.gen.json'));
  fs.writeFileSync(out, JSON.stringify(table, null, 1), 'utf8');
  const data = table['1'] || [];
  console.log('✔ ' + opts.name + ' → ' + data.length + ' 条 → ' + out);
}

module.exports = { cmdTable };
