// npc 命令：生成 NPC 对话档案（DialoguePage 说话人标注台词）
'use strict';
const fs = require('fs');
const path = require('path');
const { decodeTable } = require('../protobuf');
const { loadTextMap, requireTableFile, resolveTableFile } = require('../tables');
const { resolveField, numOf, fieldOf } = require('../fields');
const { fail, warn } = require('../cli');

async function cmdNpc(opts) {
  const map = loadTextMap(opts);
  if (!map) return fail('找不到 LangPackageTable 文本表');
  const dpPath = resolveTableFile(opts.data, 'DialoguePageData.bytes');
  if (!dpPath) return fail('找不到 DialoguePageData.bytes');
  // DialoguePageData: 3=speaker, 8/9=text, 2=groupId, 4=avatar
  const dp = decodeTable(fs.readFileSync(dpPath));
  const bySpeaker = new Map();
  for (const item of dp['1'] || []) {
    const spk = resolveField(fieldOf(item, '3'), map);
    const line = resolveField(fieldOf(item, '8'), map) || resolveField(fieldOf(item, '9'), map);
    if (!spk || !line) continue;
    const entry = { id: numOf(fieldOf(item, '1')), groupId: numOf(fieldOf(item, '2')), speaker: spk, avatar: resolveField(fieldOf(item, '4'), map), text: line };
    if (!bySpeaker.has(spk)) bySpeaker.set(spk, []);
    bySpeaker.get(spk).push(entry);
  }
  // 自机角色名（从 GunData 读取，不硬编码）
  const selfNames = new Set();
  const gunPath = resolveTableFile(opts.data, 'GunData.bytes');
  if (gunPath) {
    const gun = decodeTable(fs.readFileSync(gunPath));
    for (const item of gun['1'] || []) {
      const nm = resolveField(fieldOf(item, '2'), map);
      if (nm) selfNames.add(nm);
    }
  } else {
    warn('找不到 GunData.bytes，无法区分自机与 NPC（全部按 NPC 输出）');
  }
  const npcArchives = [];
  for (const [spk, lines] of bySpeaker) {
    if (selfNames.has(spk)) continue;
    npcArchives.push({ name: spk, kind: 'npc', dialogueCount: lines.length, dialogues: lines, note: '来自 DialoguePageData（对话页），含说话人标注' });
  }
  npcArchives.sort((a, b) => b.dialogueCount - a.dialogueCount);
  fs.writeFileSync(path.join(opts.out, 'NPC对话档案_DialoguePage.json'), JSON.stringify(npcArchives, null, 2), 'utf8');
  console.log('✔ NPC 对话档案: ' + npcArchives.length + ' 个 → ' + opts.out);
  return true;
}

module.exports = { cmdNpc };
