// ab 命令：批量解密 AssetBundle
'use strict';
const fs = require('fs');
const path = require('path');
const { walk, ensureDir } = require('../util');
const { decryptAssetBundle } = require('../assetbundle');

async function cmdAb(opts) {
  const abDir = path.join(opts.data, 'AssetBundles_Windows');
  if (!fs.existsSync(abDir)) { console.log('错误: 找不到 AssetBundles_Windows 目录'); return; }
  const outDir = path.join(opts.out, 'ab_decrypted_output');
  ensureDir(outDir);
  const all = [];
  walk(abDir, all, '');
  let count = 0, total = 0;
  for (const r of all) {
    if (!r.endsWith('.bundle')) continue;
    const p = path.join(abDir, r);
    const buf = fs.readFileSync(p);
    decryptAssetBundle(buf);
    fs.writeFileSync(path.join(outDir, path.basename(r)), buf);
    count++; total += buf.length;
  }
  console.log('✔ AssetBundle 解密: ' + count + ' 个文件, ' + (total / 1024 / 1024).toFixed(1) + ' MB → ' + outDir);
}

module.exports = { cmdAb };
