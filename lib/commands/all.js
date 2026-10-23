// all 命令：完整管线（story + roles + npc + timeline）
'use strict';
const { cmdStory } = require('./story');
const { cmdRoles } = require('./roles');
const { cmdNpc } = require('./npc');
const { cmdTimeline } = require('./timeline');

async function cmdAll(opts) {
  console.log('==== GF2 文本提取器 · 完整管线 ====');
  await cmdStory(opts);
  await cmdRoles(opts);
  await cmdNpc(opts);
  await cmdTimeline(opts);
  console.log('==== 完成 ====');
  console.log('输出目录: ' + opts.out);
}

module.exports = { cmdAll };
