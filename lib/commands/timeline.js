// timeline 命令：按角色名匹配全部剧情台词，生成角色剧情时间线
'use strict';
const fs = require('fs');
const path = require('path');
const { decodeTable } = require('../protobuf');
const { loadTextMap, resolveTableFile } = require('../tables');
const { resolveField, numOf, fieldOf } = require('../fields');
const { fail, warn } = require('../cli');

/**
 * 从 GunData 构建「角色名 -> gunId」映射。
 * 以前的版本在这里硬编码了 64 条表，与 GunData.bytes 的 68 条长期不一致，
 * 导致希丽雅 / 代理人 / 针 被误判成 NPC，纳美西丝·衍光 与 寇尔芙·镜刻 匹配不上。
 * 现在一律读表，不再内置任何角色名单。
 */
function buildGunIdMap(opts, map) {
  const p = resolveTableFile(opts.data, 'GunData.bytes');
  if (!p) { warn('找不到 GunData.bytes，无法区分自机与 NPC'); return new Map(); }
  const gun = decodeTable(fs.readFileSync(p));
  const byName = new Map();
  for (const item of gun['1'] || []) {
    const gid = String(fieldOf(item, '1')?.v ?? '');
    if (!gid) continue;
    // 名字可能出现在 2(name) 或 3(nameCn)，两个都登记
    for (const key of ['2', '3']) {
      const nm = resolveField(fieldOf(item, key), map);
      if (nm) byName.set(nm, gid);
    }
  }
  return byName;
}

async function cmdTimeline(opts) {
  const map = loadTextMap(opts);
  if (!map) return fail('找不到 LangPackageTable 文本表');
  // ===== 数据源1: DialoguePageData（真实说话人标注）=====
  const dpLines = [];
  const dpPath = resolveTableFile(opts.data, 'DialoguePageData.bytes');
  if (dpPath) {
    const dp = decodeTable(fs.readFileSync(dpPath));
    for (const item of dp['1'] || []) {
      const spk = resolveField(fieldOf(item, '3'), map);
      const line = resolveField(fieldOf(item, '8'), map) || resolveField(fieldOf(item, '9'), map);
      if (spk && line) {
        dpLines.push({ id: numOf(fieldOf(item, '1')), src: 'Dialogue', text: line, speaker: spk });
      }
    }
  } else {
    warn('找不到 DialoguePageData.bytes，仅用 3D 演出数据源');
  }
  // ===== 数据源2: Avg3dContentData（<color>说话人：</color> 标注）=====
  const avg3dLines = [];
  const a3Path = resolveTableFile(opts.data, 'Avg3dContentData.bytes');
  if (a3Path) {
    const t = decodeTable(fs.readFileSync(a3Path));
    for (const item of t['1'] || []) {
      const c = resolveField(fieldOf(item, '2'), map) || resolveField(fieldOf(item, '3'), map);
      if (c) avg3dLines.push({ id: numOf(fieldOf(item, '1')), src: 'Avg3d', text: c });
    }
  } else {
    warn('找不到 Avg3dContentData.bytes，仅用对话页数据源');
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
  for (const l of dpLines) {
    if (l.speaker) ensureChar(l.speaker).lines.push({ id: l.id, src: l.src, text: l.text, speaker: l.speaker, method: 'speaker' });
  }
  for (const l of avg3dLines) {
    const spk = extractColoredSpeaker(l.text);
    if (spk) ensureChar(spk).lines.push({ id: l.id, src: l.src, text: l.text, speaker: spk, method: 'speaker' });
  }
  // 清理文本中的 <color> 标注（显示时去掉）
  for (const [, char] of chars) {
    for (const l of char.lines) {
      l.text = l.text.replace(/<color=[^>]*>/g, '').replace(/<\/color>/g, '');
    }
    char.lines.sort((a, b) => a.id - b.id);
  }
  // ===== 输出：自机角色在前（标记 gunId），NPC 在后 =====
  const gunIdMap = buildGunIdMap(opts, map);
  const timeline = [...chars.values()].map(c => ({
    gunId: gunIdMap.get(c.name) || null,
    name: c.name,
    isSelf: gunIdMap.has(c.name),
    lineCount: c.lines.length,
    lines: c.lines,
  }));
  timeline.sort((a, b) => (a.isSelf === b.isSelf) ? (b.lineCount - a.lineCount) : (a.isSelf ? -1 : 1));
  fs.writeFileSync(path.join(opts.out, '角色剧情时间线_全.json'), JSON.stringify(timeline, null, 2), 'utf8');
  console.log('✔ 角色剧情时间线（仅本人台词）: ' + timeline.length + ' 名角色（自机 ' + timeline.filter(t => t.isSelf).length + ' + NPC ' + timeline.filter(t => !t.isSelf).length + '）→ ' + opts.out);
  return true;
}

module.exports = { cmdTimeline, buildGunIdMap };
