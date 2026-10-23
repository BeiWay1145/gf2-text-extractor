// timeline 命令：按角色名匹配全部剧情台词，生成角色剧情时间线
'use strict';
const fs = require('fs');
const path = require('path');
const { decodeTable } = require('../protobuf');
const { loadTextMap } = require('../tables');
const { resolveField, numOf, fieldOf } = require('../fields');

async function cmdTimeline(opts) {
  const map = loadTextMap(opts);
  if (!map) { console.log('错误: 找不到 LangPackageTable 文本表'); return; }
  // ===== 数据源1: DialoguePageData（真实说话人标注）=====
  const dpLines = [];
  const dpPath = path.join(opts.data, 'Table', 'DialoguePageData.bytes');
  if (fs.existsSync(dpPath)) {
    const dp = decodeTable(fs.readFileSync(dpPath));
    for (const item of dp['1']) {
      const spk = resolveField(fieldOf(item, '3'), map);
      const line = resolveField(fieldOf(item, '8'), map) || resolveField(fieldOf(item, '9'), map);
      if (spk && line) {
        dpLines.push({ id: numOf(fieldOf(item, '1')), src: 'Dialogue', text: line, speaker: spk });
      }
    }
  }
  // ===== 数据源2: Avg3dContentData（<color>说话人：</color> 标注）=====
  const avg3dLines = [];
  const a3Path = path.join(opts.data, 'Table', 'Avg3dContentData.bytes');
  if (fs.existsSync(a3Path)) {
    const t = decodeTable(fs.readFileSync(a3Path));
    for (const item of t['1']) {
      const c = resolveField(fieldOf(item, '2'), map) || resolveField(fieldOf(item, '3'), map);
      if (c) avg3dLines.push({ id: numOf(fieldOf(item, '1')), src: 'Avg3d', text: c });
    }
  }
  // 提取 <color>说话人：</color> 标注（仅这种确定性格式）
  function extractColoredSpeaker(text) {
    const m = text.match(/<color=[^>]*>([^<：:]{1,20})[：:]<\/color>/);
    return m ? m[1] : null;
  }
  // ===== 说话人集合（仅确定性数据源）=====
  const chars = new Map(); // name -> { lines: [] }
  function ensureChar(name) {
    if (!chars.has(name)) chars.set(name, { name, lines: [] });
    return chars.get(name);
  }
  // DialoguePage 说话人
  for (const l of dpLines) {
    if (l.speaker) ensureChar(l.speaker).lines.push({ id: l.id, src: l.src, text: l.text, speaker: l.speaker, method: 'speaker' });
  }
  // Avg3d 标注说话人
  for (const l of avg3dLines) {
    const spk = extractColoredSpeaker(l.text);
    if (spk) {
      ensureChar(spk).lines.push({ id: l.id, src: l.src, text: l.text, speaker: spk, method: 'speaker' });
    }
  }
  // 清理文本中的 <color> 标注（显示时去掉）
  for (const [name, char] of chars) {
    for (const l of char.lines) {
      l.text = l.text.replace(/<color=[^>]*>/g, '').replace(/<\/color>/g, '');
    }
    char.lines.sort((a, b) => a.id - b.id);
  }
  // ===== 输出：自机角色在前（标记 gunId），NPC 在后 =====
  const gunIdMap = {
    '克罗丽科':'1001','纳美西丝':'1008','寇尔芙':'1009','莱娜':'1013','维普蕾':'1015',
    '闪电':'1017','佩里缇亚':'1021','夏克里':'1022','杜莎妮':'1023','奇塔':'1024',
    '托洛洛':'1025','纳甘':'1026','琼玖':'1027','桑朵莱希':'1028','塞布丽娜':'1029',
    '黛烟':'1032','莫辛纳甘':'1033','玛绮朵':'1034','绛雨':'1035','科谢尼娅':'1036',
    '乌尔丽德':'1037','莉塔拉':'1038','索米':'1039','波波沙':'1040','洛塔':'1041',
    '安朵丝':'1042','绯':'1043','维克托':'1044','比悠卡':'1045','春田':'1047',
    '秋桦':'1048','哈卜茜':'1049','朝晖':'1050','米什缇':'1051','可露凯':'1052',
    '佩莉':'1053','幼熙':'1054','妮基塔':'1055','莱娅':'1056','洛贝拉':'1057',
    '莱妮':'1058','琳德':'1059','翡图萨':'1060','巴希达':'1061','刘易斯':'1062',
    '维尔德':'1063','芙洛伦':'1064','埃芙':'1065','威玛西娜':'1066','海伦':'1067',
    '樱花':'1068','罗蕾莱':'1069','夏安':'1070','贝丝蒂':'1071','刘莳':'1072',
    '六分仪':'1073','OTs-14':'1074','衍光':'1075','索普':'1076','米蒂尔':'1077',
    '芙铃':'1078','克莱妲':'1079','阿斯缇亚':'1080','伊格蕾塔':'1081',
  };
  const timeline = [...chars.values()].map(c => ({
    gunId: gunIdMap[c.name] || null,
    name: c.name,
    isSelf: !!gunIdMap[c.name],
    lineCount: c.lines.length,
    lines: c.lines,
  }));
  timeline.sort((a, b) => (a.isSelf === b.isSelf) ? (b.lineCount - a.lineCount) : (a.isSelf ? -1 : 1));
  fs.writeFileSync(path.join(opts.out, '角色剧情时间线_全.json'), JSON.stringify(timeline, null, 2), 'utf8');
  console.log('✔ 角色剧情时间线（仅本人台词）: ' + timeline.length + ' 名角色（自机 ' + timeline.filter(t => t.isSelf).length + ' + NPC ' + timeline.filter(t => !t.isSelf).length + '）→ ' + opts.out);
}

module.exports = { cmdTimeline };
