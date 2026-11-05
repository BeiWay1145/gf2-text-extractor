// all 命令：完整管线（story + roles + npc + timeline）
'use strict';
const { cmdStory } = require('./story');
const { cmdRoles } = require('./roles');
const { cmdNpc } = require('./npc');
const { cmdTimeline } = require('./timeline');

async function cmdAll(opts) {
  console.log('==== GF2 文本提取器 · 完整管线 ====');
  const results = [];
  results.push(await cmdStory(opts));
  results.push(await cmdRoles(opts));
  results.push(await cmdNpc(opts));
  results.push(await cmdTimeline(opts));
  console.log('==== 完成 ====');
  console.log('输出目录: ' + opts.out);
  // 任一子命令失败 → 整条管线算失败
  return results.every(r => r !== false);
}

module.exports = { cmdAll };
