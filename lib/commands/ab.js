// ab 命令：批量解密 AssetBundle
'use strict';
const fs = require('fs');
const path = require('path');
const { walk, ensureDir } = require('../util');
const { decryptAssetBundle } = require('../assetbundle');
const { fail } = require('../cli');

/** 找 AssetBundle 目录，兼容 AssetBundles_Windows / bundles / AssetBundles_Android */
function findBundleDir(dataDir) {
  for (const name of ['AssetBundles_Windows', 'bundles', 'AssetBundles_Android']) {
    const p = path.join(dataDir, name);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

async function cmdAb(opts) {
  const abDir = findBundleDir(opts.data);
  if (!abDir) return fail('找不到 AssetBundle 目录（AssetBundles_Windows / bundles / AssetBundles_Android）');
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
  return true;
}

module.exports = { cmdAb, findBundleDir };
