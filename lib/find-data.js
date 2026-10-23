// 自动探测游戏 Data 目录
'use strict';
const fs = require('fs');
const path = require('path');

function findDataDir(cwd) {
  const candidates = [];
  let dir = path.resolve(cwd);
  for (let i = 0; i < 6; i++) {
    candidates.push(path.join(dir, 'GF2_Exilium_Data', 'LocalCache', 'Data'));
    candidates.push(path.join(dir, 'GF2 Game', 'GF2_Exilium_Data', 'LocalCache', 'Data'));
    dir = path.dirname(dir);
  }
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'Table'))) return c;
  }
  return null;
}

module.exports = { findDataDir };
