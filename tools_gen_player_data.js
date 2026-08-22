// 生成第1章（双摆推演）剧情播放数据
// 数据源：对话组全集 + AvgContent 台词 + Chapter01 音效
'use strict';
const fs = require('fs');
const path = require('path');
const OUT = 'D:\\Game\\GF2Exilium\\GF2 Game\\GF2_Exilium_Data\\LocalCache\\dsh_export';
const TOOL = 'C:\\Users\\BeiWay1145\\AppData\\Local\\Temp\\dsh-tools';

const text = JSON.parse(fs.readFileSync(path.join(TOOL, 'LangPackageTableCnData.json'), 'utf8'));
const map = new Map(text.Data.map(x => [x.Id, x.Content]));

// 1. 对话组全集（说话人标注台词）
const dialogs = JSON.parse(fs.readFileSync(path.join(OUT, '对话组全集.json'), 'utf8'));

// 2. AvgContent 台词（主线）
const avg = JSON.parse(fs.readFileSync(path.join(OUT, '剧情台词_AvgContent_15万.json'), 'utf8'));

// 3. 第 1 章语音路径（AudioData → VO_Chapter_01）
const ad = JSON.parse(fs.readFileSync(path.join(TOOL, 'AudioData.gen.json'), 'utf8'));
const ch1Voices = [];
for (const item of ad['1']) {
  const p3 = item.v['3'] && item.v['3'][0] ? item.v['3'][0].v : '';
  const id = item.v['1'] && item.v['1'][0] ? item.v['1'][0].v : '';
  if (p3.startsWith('VO_Chapter_01') || p3.startsWith('VO_ChapterActivity_') ) {
    ch1Voices.push({ id: String(id), path: p3 });
  }
}
console.log('第1章 VO 语音:', ch1Voices.length, '条');

// 4. 组装剧本：按对话组 + 台词
// 简化 PoC：用对话组全集中的对话作为播放内容（带说话人），按组顺序
const chapterData = {
  title: '第一章·双摆推演',
  subtitle: 'PoC 演示',
  groups: dialogs.slice(0, 50).map(g => ({
    groupId: g.groupId,
    dialogues: g.dialogues.map(d => ({
      speaker: d.speaker,
      text: d.text,
      voice: null, // 语音映射预留（AudioData ID → ACB cue）
    })),
  })),
  avgLines: avg.slice(0, 30).map(l => ({ id: l.id, text: l.text })),
  voices: ch1Voices.slice(0, 50),
};

fs.writeFileSync(path.join(OUT, '播放器_第1章数据.json'), JSON.stringify(chapterData, null, 1), 'utf8');
console.log('✔ 播放器数据已生成');
console.log('  对话组:', chapterData.groups.length, '| Avg台词:', chapterData.avgLines.length, '| 语音:', chapterData.voices.length);
console.log('  大小:', fs.statSync(path.join(OUT, '播放器_第1章数据.json')).size, 'bytes');
