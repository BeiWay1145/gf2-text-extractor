// 表目录解析 / 文本表加载
//
// 支持两种数据布局：
//   标准游戏目录： <data>/Table/*.bytes（另有 <data>/AssetBundles_Windows/）
//   扁平导出目录： <data>/*.bytes 直接平铺（如 _data/raw-bytes/）
//
// 所有命令都必须经过这里取表路径，不要在 commands/ 里写死 'Table'。
'use strict';
const fs = require('fs');
const path = require('path');
const { parseLangPackage } = require('./protobuf');

/** 按优先级返回候选表目录 */
function tableDirCandidates(dataDir) {
  return [path.join(dataDir, 'Table'), dataDir];
}

/**
 * 解析某个表文件的实际路径
 * @param {string} dataDir 数据根目录
 * @param {string} name    表名，带不带 .bytes 都行
 * @returns {string|null}
 */
function resolveTableFile(dataDir, name) {
  const file = name.endsWith('.bytes') ? name : name + '.bytes';
  for (const d of tableDirCandidates(dataDir)) {
    const p = path.join(d, file);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

/** 与 resolveTableFile 相同，但找不到时抛出可读错误（含已查过的路径） */
function requireTableFile(dataDir, name) {
  const p = resolveTableFile(dataDir, name);
  if (p) return p;
  const file = name.endsWith('.bytes') ? name : name + '.bytes';
  const tried = tableDirCandidates(dataDir).map(d => path.join(d, file)).join('\n  ');
  throw new Error('表不存在: ' + file + '（已查找:\n  ' + tried + '）');
}

/** 数据目录是否为扁平布局（表文件直接放在根下） */
function isFlatLayout(dataDir) {
  if (fs.existsSync(path.join(dataDir, 'Table'))) return false;
  try {
    return fs.readdirSync(dataDir).some(f => f.endsWith('.bytes'));
  } catch (e) { return false; }
}

/** 找文本表，保持旧接口（返回路径或 null） */
function findTextTableFile(dataDir, lang) {
  return resolveTableFile(dataDir, 'LangPackageTable' + (lang || 'Cn') + 'Data.bytes');
}

/** 加载文本表为 Map<文本ID, 文本> */
function loadTextMap(opts) {
  const p = findTextTableFile(opts.data, opts.lang);
  if (!p) return null;
  const arr = parseLangPackage(fs.readFileSync(p));
  return new Map(arr.map(x => [String(x.Id), x.Content]));
}

module.exports = {
  tableDirCandidates,
  resolveTableFile,
  requireTableFile,
  isFlatLayout,
  findTextTableFile,
  loadTextMap,
};
