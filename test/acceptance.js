#!/usr/bin/env node
/**
 * 验收脚本：验证关键剧情能否从游戏数据中提取出来
 *
 * 这些台词来自用户的人工转录（游戏内看到的原文），用于确认提取管线
 * 没有遗漏 wiki 上拿不到的稀有剧情（誓约 / 同调演练）。
 *
 * 用法:
 *   node test/acceptance.js --data "E:/GF2Exilium/GF2 Game/GF2_Exilium_Data/LocalCache/Data"
 *   node test/acceptance.js --out <已提取的输出目录>
 *
 * 退出码: 0 = 全部通过；1 = 有缺失
 */
'use strict';
const fs = require('fs');
const path = require('path');

// ---- 参数 ----
const argv = process.argv.slice(2);
const opts = { data: null, out: null, lang: 'Cn' };
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--data') opts.data = argv[++i];
  else if (argv[i] === '--out') opts.out = argv[++i];
  else if (argv[i] === '--lang') opts.lang = argv[++i];
}

// ---- 验收台词（人工转录，逐字）----
const CASES = [
  {
    id: 'A',
    title: '验收 A · 可露凯 誓约剧情',
    expect: [
      '常理而言，接下来会是宣誓的环节。',
      '只是我找遍了各种语言的誓词，却没有找到任何一篇……适用于你和我的关系。',
      '哼，我们的关系，又岂是那些肤浅的言辞能够形容的。',
      '我本来就要爱护你，保护你，对你不离不弃，永远忠诚于你。',
      '我还要做你的先锋与后盾，追随你的理想，贯彻你的意志。',
      '我一直就是这样做的。',
      '以后，当然也会这样继续下去，直到我们全都化为灰烬为止。',
      '这场一生一次的胜利是仅属于我的，我会永远在你身边，永远握住你的手。',
      '现在退缩已经来不及了，从今往后，你只需要看向我。',
    ],
  },
  {
    id: 'B',
    title: '验收 B · 同调演练「因地制胜」',
    expect: [
      '致艾莫号最勤勉、最可靠的战士。',
      '谢谢你一直以来为大家付出了这么多，你的功绩有目共睹。',
      '“你的功绩有目共睹”，这种话还用得着他说。',
      '这样夸我，算不算是明目张胆地偏爱呢？',
    ],
  },
];

/**
 * 归一化：去掉游戏内文本的呈现装饰，只留台词本体。
 * 游戏原文形如：「<color=#f6de73>可露凯：</color>常理而言…」或「（“致艾莫号…”）」。
 */
function normalize(s) {
  let t = String(s)
    .replace(/<color=[^>]*>/g, '')
    .replace(/<\/color>/g, '');
  t = t.replace(/^\s*[^：:]{1,20}[：:]\s*/, '');              // 说话人前缀
  t = t.replace(/^[（(\[【]+/, '').replace(/[）)\]】]+$/, '');  // 外层括号
  t = t.replace(/^[「『“"']/, '').replace(/[」』”"']$/, '');    // 外层引号
  return t.trim().replace(/[。，、！？…；：,.!?;:]/g, '');
}

// ---- 取文本表 ----
function loadTable() {
  if (opts.out) {
    const p = path.join(opts.out, 'LangPackageTable' + opts.lang + 'Data.json');
    if (!fs.existsSync(p)) {
      console.error('错误: 找不到 ' + p + '（先跑 node gf2-text-extractor.js story）');
      process.exit(1);
    }
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  }
  if (opts.data) {
    const { parseLangPackage } = require('../lib/protobuf');
    const p = path.join(opts.data, 'Table', 'LangPackageTable' + opts.lang + 'Data.bytes');
    if (!fs.existsSync(p)) {
      console.error('错误: 找不到文本表 ' + p);
      process.exit(1);
    }
    return parseLangPackage(fs.readFileSync(p));
  }
  console.error('错误: 需要 --data <游戏Data目录> 或 --out <已提取目录>');
  process.exit(1);
}

const table = loadTable();
console.log('文本表条数: ' + table.length);

let allPass = true;
const summary = [];

for (const c of CASES) {
  console.log('');
  console.log('===== ' + c.title + ' =====');
  const index = new Map();
  for (const row of table) {
    if (!row.Content) continue;
    const k = normalize(row.Content);
    if (!index.has(k)) index.set(k, []);
    index.get(k).push(row);
  }
  let pass = 0;
  for (const want of c.expect) {
    const hits = index.get(normalize(want)) || [];
    const ok = hits.length > 0;
    if (ok) pass++;
    console.log((ok ? '✅' : '❌') + ' [' + hits.length + ' 处] ' + want);
    if (ok) console.log('        ID: ' + hits.slice(0, 3).map(h => h.Id).join(', '));
  }
  const ok = pass === c.expect.length;
  if (!ok) allPass = false;
  console.log('=> ' + pass + '/' + c.expect.length + (ok ? ' 通过' : ' 未通过'));
  summary.push({ id: c.id, pass, total: c.expect.length, ok });
}

console.log('');
console.log('=========== 总判定 ===========');
for (const s of summary) {
  console.log('验收 ' + s.id + ': ' + (s.ok ? '✅ 通过' : '❌ 未通过') + '（' + s.pass + '/' + s.total + '）');
}
console.log('');
console.log('说明：以上台词来自人工转录，只是验收下限。');
console.log('      实际提取到的上下文通常更完整（允许「更多」，不允许「缺」）。');
process.exit(allPass ? 0 : 1);
