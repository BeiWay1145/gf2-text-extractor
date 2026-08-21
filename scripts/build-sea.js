// Node SEA 打包脚本：node scripts/build-sea.js
// 生成 gf2-text-extractor-win-x64.exe（需要 Node 20.12+）
'use strict';
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const ENTRY = path.join(ROOT, 'gf2-text-extractor.js');
const CONFIG = path.join(ROOT, 'sea-config.json');
const BLOB = path.join(ROOT, 'sea-prep.blob');
const OUT = path.join(ROOT, 'gf2-text-extractor-win-x64.exe');

function run(cmd, env) {
  console.log('> ' + cmd);
  execSync(cmd, { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' ? 'cmd.exe' : '/bin/bash', env: env ? { ...process.env, ...env } : undefined });
}

// 1. 生成 sea-config.json
fs.writeFileSync(CONFIG, JSON.stringify({
  main: 'gf2-text-extractor.js',
  output: 'sea-prep.blob',
  disableExperimentalSEAWarning: true,
}, null, 2));

// 2. 生成 blob
run('node --experimental-sea-config sea-config.json');

// 3. 复制 node.exe 并注入 blob（postject 缺失时用自定义 npm cache 安装）
const nodeExe = process.execPath;
fs.copyFileSync(nodeExe, OUT);
const postject = path.join(ROOT, 'node_modules', 'postject', 'dist', 'cli.js');
if (!fs.existsSync(postject)) {
  console.log('安装 postject（自定义 npm cache 到 ' + path.join(ROOT, '.npm-cache') + '）...');
  run('npm install --no-save postject --cache ' + path.join(ROOT, '.npm-cache'));
}
run(`node "${postject}" "${OUT}" NODE_SEA_BLOB sea-prep.blob --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2`);
console.log('✔ SEA 打包完成: ' + OUT);

// 清理中间文件
try { fs.unlinkSync(BLOB); fs.unlinkSync(CONFIG); } catch (e) {}
