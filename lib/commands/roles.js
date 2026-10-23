// roles 命令：生成自机角色档案（简介/台词/好感语音/日志）
'use strict';
const fs = require('fs');
const path = require('path');
const { decodeTable } = require('../protobuf');
const { loadTextMap } = require('../tables');
const { resolveField, numOf, fieldOf } = require('../fields');

async function cmdRoles(opts) {
  const map = loadTextMap(opts);
  if (!map) { console.log('错误: 找不到 LangPackageTable 文本表'); return; }
  const gun = decodeTable(fs.readFileSync(path.join(opts.data, 'Table', 'GunData.bytes')));
  const roles = new Map();
  for (const item of gun['1']) {
    const id = String(fieldOf(item, '1').v);
    roles.set(id, {
      gunId: id,
      characterId: numOf(fieldOf(item, '11')),
      name: resolveField(fieldOf(item, '2'), map),
      nameCn: resolveField(fieldOf(item, '3'), map),
      type: resolveField(fieldOf(item, '4'), map),
      code: resolveField(fieldOf(item, '5'), map),
      introduce: resolveField(fieldOf(item, '6'), map),
      dialogue: resolveField(fieldOf(item, '7'), map),
    });
  }
  // CharacterVoiceData: 1=id, 2=type, 3..9=台词
  try {
    const cv = decodeTable(fs.readFileSync(path.join(opts.data, 'Table', 'CharacterVoiceData.bytes')));
    for (const item of cv['1']) {
      const id = String(fieldOf(item, '1')?.v ?? '');
      const r = roles.get(id);
      if (!r) continue;
      const lines = [];
      for (let k = 3; k <= 9; k++) {
        const t = resolveField(fieldOf(item, String(k)), map);
        if (t) lines.push(t);
      }
      r.voices = lines;
    }
  } catch (e) { console.log('CharacterVoiceData 跳过: ' + e.message); }
  // VoiceLoveData: 2=gunId, 5=title, 6=content
  try {
    const vl = decodeTable(fs.readFileSync(path.join(opts.data, 'Table', 'VoiceLoveData.bytes')));
    for (const item of vl['1']) {
      const gid = String(fieldOf(item, '2')?.v ?? '');
      const r = roles.get(gid);
      if (!r) continue;
      (r.loveVoices = r.loveVoices || []).push({
        id: numOf(fieldOf(item, '1')),
        title: resolveField(fieldOf(item, '5'), map),
        content: resolveField(fieldOf(item, '6'), map),
      });
    }
  } catch (e) { console.log('VoiceLoveData 跳过: ' + e.message); }
  // CharacterDailyData: 1=gunId*10+n, 5=title, 6/7=content
  try {
    const cd = decodeTable(fs.readFileSync(path.join(opts.data, 'Table', 'CharacterDailyData.bytes')));
    for (const item of cd['1']) {
      const f1 = String(fieldOf(item, '1')?.v ?? '');
      const gid = f1.length >= 5 ? f1.slice(0, 4) : f1;
      const r = roles.get(gid);
      if (!r) continue;
      (r.dailies = r.dailies || []).push({
        id: f1,
        title: resolveField(fieldOf(item, '5'), map),
        content: resolveField(fieldOf(item, '6'), map) || resolveField(fieldOf(item, '7'), map),
      });
    }
  } catch (e) { console.log('CharacterDailyData 跳过: ' + e.message); }
  const roleList = [...roles.values()].sort((a, b) => a.gunId - b.gunId);
  fs.writeFileSync(path.join(opts.out, '角色档案_全.json'), JSON.stringify(roleList, null, 2), 'utf8');
  for (const r of roleList) {
    fs.writeFileSync(path.join(opts.out, '角色_' + r.gunId + '_' + r.name + '.json'), JSON.stringify(r, null, 2), 'utf8');
  }
  console.log('✔ 角色档案: ' + roleList.length + ' 名角色 → ' + opts.out);
}

module.exports = { cmdRoles };
