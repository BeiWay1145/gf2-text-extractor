// table 命令：通用数据表解码（protobuf → JSON）
'use strict';
const fs = require('fs');
const path = require('path');
const { decodeTable } = require('../protobuf');
const { resolveTableFile, tableDirCandidates } = require('../tables');
const { fail } = require('../cli');

async function cmdTable(opts) {
  if (!opts.name) return fail('table 命令需要 --name <表名>');
  const p = resolveTableFile(opts.data, opts.name);
  if (!p) {
    const file = opts.name.endsWith('.bytes') ? opts.name : opts.name + '.bytes';
    return fail('表不存在: ' + file + '\n  已查找: ' + tableDirCandidates(opts.data).join(' , '));
  }
  const table = decodeTable(fs.readFileSync(p));
  const out = path.join(opts.out, opts.name.replace(/\.bytes$/, '') + '.gen.json');
  fs.writeFileSync(out, JSON.stringify(table, null, 1), 'utf8');
  const data = table['1'] || [];
  console.log('✔ ' + opts.name + ' → ' + data.length + ' 条 → ' + out);
  return true;
}

module.exports = { cmdTable };
