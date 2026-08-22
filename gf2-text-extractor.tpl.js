#!/usr/bin/env node
/**
 * GF2 Text Extractor —— 《少女前线2：追放》游戏文本提取器
 * 零依赖 Node.js 单文件 CLI
 *
 * 用法:
 *   node gf2-text-extractor.js story    --data <Data目录> [--out <输出目录>] [--lang Cn]
 *   node gf2-text-extractor.js roles    --data <Data目录> [--out <输出目录>]
 *   node gf2-text-extractor.js npc      --data <Data目录> [--out <输出目录>]
 *   node gf2-text-extractor.js timeline --data <Data目录> [--out <输出目录>]
 *   node gf2-text-extractor.js all      --data <Data目录> [--out <输出目录>]
 *   node gf2-text-extractor.js table    --data <Data目录> --name <表名> [--out <输出目录>]
 *   node gf2-text-extractor.js ab       --data <Data目录> [--out <输出目录>]
 *
 * --data 指向游戏 Data 目录（含 Table/ 与 AssetBundles_Windows/ 子目录），
 *        即 <游戏根>/GF2_Exilium_Data/LocalCache/Data
 * 未指定 --data 时自动探测当前目录向上 6 层内的 GF2_Exilium_Data/LocalCache/Data
 */
'use strict';
const fs = require('fs');
const path = require('path');

/* ================= protobuf 解码核心 ================= */
function readVarint(buf, pos) {
  let result = 0n, shift = 0n;
  while (true) {
    if (pos >= buf.length) throw new Error('varint out of range');
    const b = buf[pos++];
    result |= BigInt(b & 0x7f) << shift;
    if ((b & 0x80) === 0) break;
    shift += 7n;
    if (shift > 70n) throw new Error('varint too long');
  }
  return { value: result, pos };
}

function isPrintableAscii(buf, start, end) {
  if (end - start < 1) return false;
  for (let i = start; i < end; i++) {
    const b = buf[i];
    if (b === 0x09 || b === 0x0a || b === 0x0d) continue;
    if (b < 0x20 || b > 0x7e) return false;
  }
  return true;
}

// 通用 protobuf 解码 → { fieldNo: [{ t, v }] }，wire 2 自动识别 str/msg/bytes
function parseMessage(buf, start, end, depth) {
  const out = {};
  let pos = start;
  while (pos < end) {
    const { value: tag, pos: p1 } = readVarint(buf, pos);
    pos = p1;
    const field = Number(tag >> 3n);
    const wire = Number(tag & 7n);
    if (wire === 0) {
      const { value, pos: p2 } = readVarint(buf, pos);
      pos = p2;
      (out[field] = out[field] || []).push({ t: 'varint', v: value.toString() });
    } else if (wire === 2) {
      const { value: len, pos: p2 } = readVarint(buf, pos);
      pos = p2;
      const slen = Number(len);
      if (pos + slen > end) throw new Error('len-delim out of range');
      const chunk = buf.subarray(pos, pos + slen);
      let isText = false;
      try {
        const s = chunk.toString('utf8');
        if (s.length > 0 && !s.includes('\uFFFD') && isPrintableAscii(buf, pos, pos + slen)) {
          if (/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(s) || isPrintableAscii(buf, pos, pos + slen)) isText = true;
        }
      } catch (e) { isText = false; }
      (out[field] = out[field] || []).push(isText
        ? { t: 'str', v: chunk.toString('utf8') }
        : (() => { try { return { t: 'msg', v: parseMessage(chunk, 0, chunk.length, depth + 1) }; } catch (e) { return { t: 'bytes', v: chunk.toString('hex').slice(0, 120) }; } })()
      );
      pos += slen;
    } else if (wire === 5) {
      if (pos + 4 > end) throw new Error('fixed32 out of range');
      (out[field] = out[field] || []).push({ t: 'f32', v: buf.readUInt32LE(pos) });
      pos += 4;
    } else if (wire === 1) {
      if (pos + 8 > end) throw new Error('fixed64 out of range');
      (out[field] = out[field] || []).push({ t: 'f64', v: buf.readBigUInt64LE(pos).toString() });
      pos += 8;
    } else {
      throw new Error('unsupported wire ' + wire);
    }
  }
  return out;
}

// 表文件 = 前 4 字节 LE uint32 skip + protobuf
function decodeTable(buf) {
  const skip = buf.readUInt32LE(0);
  const start = skip + 4;
  return parseMessage(buf, start, buf.length, 0);
}

/* ================= LangPackageTable 文本表 ================= */
// TextMapTable { repeated TextMap Data = 1 }; TextMap { int64 Id = 1; string Content = 2 }
function parseLangPackage(buf) {
  const skip = buf.readUInt32LE(0);
  const start = skip + 4;
  if (start > buf.length) throw new Error('skip too large: ' + skip);
  const data = [];
  let pos = start;
  while (pos < buf.length) {
    const { value: tag, pos: p1 } = readVarint(buf, pos);
    pos = p1;
    const field = Number(tag >> 3n);
    const wire = Number(tag & 7n);
    if (wire === 2) {
      const { value: len, pos: p2 } = readVarint(buf, pos);
      pos = p2;
      const slen = Number(len);
      const end = pos + slen;
      if (field === 1) {
        let Id = '', Content = '';
        let p = pos;
        while (p < end) {
          const { value: t2, pos: q1 } = readVarint(buf, p);
          p = q1;
          const f2 = Number(t2 >> 3n);
          const w2 = Number(t2 & 7n);
          if (w2 === 0) {
            const { value, pos: q2 } = readVarint(buf, p);
            p = q2;
            if (f2 === 1) Id = value.toString();
          } else if (w2 === 2) {
            const { value: l2, pos: q2 } = readVarint(buf, p);
            p = q2;
            if (f2 === 2) Content = buf.toString('utf8', p, p + Number(l2));
            p += Number(l2);
          } else {
            throw new Error('unsupported TextMap wire ' + w2);
          }
        }
        data.push({ Id, Content });
      } else {
        pos = end;
      }
      if (field === 1) pos = end;
    } else {
      throw new Error('unsupported table wire ' + wire);
    }
  }
  return data;
}

/* ================= AssetBundle XOR 解密 ================= */
function decryptAssetBundle(fileData) {
  const Key = Buffer.from([0x55, 0x6E, 0x69, 0x74, 0x79, 0x46, 0x53, 0x00, 0x00, 0x00, 0x00, 0x07, 0x35, 0x2E, 0x78, 0x2E]);
  const n = Math.min(Key.length, fileData.length);
  const FileKey = Buffer.alloc(n);
  for (let i = 0; i < n; i++) FileKey[i] = fileData[i] ^ Key[i];
  const Size = Math.min(0x1000 * 8, fileData.length);
  for (let i = 0; i < Size; i++) {
    fileData[i] = fileData[i] ^ FileKey[i % FileKey.length];
  }
  return fileData;
}

/* ================= 工具 ================= */
function walk(dir, out, rel) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    const r = rel ? rel + '\\' + ent.name : ent.name;
    if (ent.isDirectory()) walk(full, out, r);
    else out.push(r);
  }
}
function getTextMap(map, id) { return map.get(String(id)) || ''; }
function resolveField(v, map) {
  if (!v) return '';
  if (v.t === 'msg' && v.v && v.v['1'] && v.v['1'][0]) return getTextMap(map, v.v['1'][0].v);
  if (v.t === 'varint') return getTextMap(map, v.v);
  if (v.t === 'str') return v.v;
  if (v.t === 'bytes') { try { return Buffer.from(v.v, 'hex').toString('utf8'); } catch (e) { return ''; } }
  return '';
}
function numOf(v) {
  if (!v) return 0;
  if (v.t === 'varint') return Number(v.v);
  if (v.t === 'msg' && v.v && v.v['1'] && v.v['1'][0]) return Number(v.v['1'][0].v);
  return 0;
}
function fieldOf(item, key) { return (item.v[key] && item.v[key][0]) || null; }
function ensureDir(p) { fs.mkdirSync(p, { recursive: true }); }

/* ================= 自动探测 Data 目录 ================= */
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

/* ================= 子命令实现 ================= */
async function cmdStory(opts) {
  const tableDir = path.join(opts.data, 'Table');
  const lang = opts.lang || 'Cn';
  const files = ['LangPackageTable' + lang + 'BuiltinData.bytes', 'LangPackageTable' + lang + 'Data.bytes'];
  for (const f of files) {
    const p = path.join(tableDir, f);
    if (!fs.existsSync(p)) { console.log('跳过（不存在）: ' + f); continue; }
    const data = parseLangPackage(fs.readFileSync(p));
    const out = path.join(opts.out, f.replace(/\.bytes$/, '.json'));
    fs.writeFileSync(out, JSON.stringify(data), 'utf8');
    console.log('✔ ' + f + ' → ' + data.length + ' 条 → ' + out);
    // 阅读器别名：全量文本表_46万.json（只有 Data 主表）
    if (f.endsWith('Data.bytes')) {
      const alias = path.join(opts.out, '全量文本表_46万.json');
      fs.writeFileSync(alias, JSON.stringify(data), 'utf8');
      console.log('✔ 别名 → ' + alias);
    }
  }
}

async function cmdTable(opts) {
  if (!opts.name) { console.log('错误: table 命令需要 --name <表名>'); return; }
  const p = path.join(opts.data, 'Table', opts.name.endsWith('.bytes') ? opts.name : opts.name + '.bytes');
  if (!fs.existsSync(p)) { console.log('错误: 表不存在 ' + p); return; }
  const table = decodeTable(fs.readFileSync(p));
  const out = path.join(opts.out, opts.name.replace(/\.bytes$/, '.gen.json'));
  fs.writeFileSync(out, JSON.stringify(table, null, 1), 'utf8');
  const data = table['1'] || [];
  console.log('✔ ' + opts.name + ' → ' + data.length + ' 条 → ' + out);
}

// 加载文本表为 Map（供其他命令解析文本引用）
function loadTextMap(opts) {
  const p = path.join(opts.data, 'Table', 'LangPackageTable' + (opts.lang || 'Cn') + 'Data.bytes');
  if (!fs.existsSync(p)) return null;
  const arr = parseLangPackage(fs.readFileSync(p));
  return new Map(arr.map(x => [x.Id, x.Content]));
}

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

async function cmdNpc(opts) {
  const map = loadTextMap(opts);
  if (!map) { console.log('错误: 找不到 LangPackageTable 文本表'); return; }
  // DialoguePageData: 3=speaker, 8/9=text, 2=groupId, 4=avatar
  const dp = decodeTable(fs.readFileSync(path.join(opts.data, 'Table', 'DialoguePageData.bytes')));
  const bySpeaker = new Map();
  for (const item of dp['1']) {
    const spk = resolveField(fieldOf(item, '3'), map);
    const line = resolveField(fieldOf(item, '8'), map) || resolveField(fieldOf(item, '9'), map);
    if (!spk || !line) continue;
    const entry = { id: numOf(fieldOf(item, '1')), groupId: numOf(fieldOf(item, '2')), speaker: spk, avatar: resolveField(fieldOf(item, '4'), map), text: line };
    if (!bySpeaker.has(spk)) bySpeaker.set(spk, []);
    bySpeaker.get(spk).push(entry);
  }
  // 自机角色名（从 GunData 读取）
  let selfNames = new Set();
  try {
    const gun = decodeTable(fs.readFileSync(path.join(opts.data, 'Table', 'GunData.bytes')));
    for (const item of gun['1']) {
      selfNames.add(resolveField(fieldOf(item, '2'), map));
    }
  } catch (e) {}
  const npcArchives = [];
  for (const [spk, lines] of bySpeaker) {
    if (selfNames.has(spk)) continue;
    npcArchives.push({ name: spk, kind: 'npc', dialogueCount: lines.length, dialogues: lines, note: '来自 DialoguePageData（对话页），含说话人标注' });
  }
  npcArchives.sort((a, b) => b.dialogueCount - a.dialogueCount);
  fs.writeFileSync(path.join(opts.out, 'NPC对话档案_DialoguePage.json'), JSON.stringify(npcArchives, null, 2), 'utf8');
  console.log('✔ NPC 对话档案: ' + npcArchives.length + ' 个 → ' + opts.out);
}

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

async function cmdAb(opts) {
  const abDir = path.join(opts.data, 'AssetBundles_Windows');
  if (!fs.existsSync(abDir)) { console.log('错误: 找不到 AssetBundles_Windows 目录'); return; }
  const outDir = path.join(opts.out, 'ab_decrypted_output');
  ensureDir(outDir);
  const all = [];
  walk(abDir, all, '');
  let count = 0, total = 0;
  for (const r of all) {
    if (!r.endsWith('.bundle')) continue;
    const p = path.join(abDir, r);
    const buf = fs.readFileSync(p);
    decryptAssetBundle(buf);
    fs.writeFileSync(path.join(outDir, path.basename(r)), buf);
    count++; total += buf.length;
  }
  console.log('✔ AssetBundle 解密: ' + count + ' 个文件, ' + (total / 1024 / 1024).toFixed(1) + ' MB → ' + outDir);
}

// ===== utage 子命令：提取 3D 演出剧本（bundle → DialogueTask Groupid → DialoguePageData）=====
const UTAGE_PY = `# -*- coding: utf-8 -*-
import sys, os, json, io
AB_DIR = sys.argv[1]
OUT_JSON = sys.argv[2]
KEY = bytes([0x55, 0x6E, 0x69, 0x74, 0x79, 0x46, 0x53, 0x00, 0x00, 0x00, 0x00, 0x07, 0x35, 0x2E, 0x78, 0x2E])
def decrypt_head(data):
    n = min(len(KEY), len(data))
    filekey = bytearray(n)
    for i in range(n):
        filekey[i] = data[i] ^ KEY[i]
    size = min(0x1000 * 8, len(data))
    out = bytearray(data)
    for i in range(size):
        out[i] ^= filekey[i % len(filekey)]
    return bytes(out)
try:
    import UnityPy
except ImportError:
    print('NEED_UNITYPY')
    sys.exit(2)
all_files = [f for f in os.listdir(AB_DIR) if f.endswith('.bundle')]
candidates = []
for f in all_files:
    bpath = os.path.join(AB_DIR, f)
    size = os.path.getsize(bpath)
    if size < 100000:
        continue
    with open(bpath, 'rb') as fh:
        head = fh.read(min(size, 8 * 1024 * 1024))
    dec = decrypt_head(head)
    if b'.xls' in dec or b'Chapter' in dec or b'NewAVG' in dec or b'MainStory' in dec or b'Scenario' in dec or b'Dialogue' in dec:
        candidates.append(f)
groupids = {}
tasks = []
for bname in candidates:
    bpath = os.path.join(AB_DIR, bname)
    with open(bpath, 'rb') as f:
        raw = f.read()
    try:
        env = UnityPy.load(io.BytesIO(decrypt_head(raw)))
    except Exception:
        continue
    for obj in env.objects:
        if obj.type.name != 'MonoBehaviour':
            continue
        try:
            tree = obj.read_typetree()
            nm = str(tree.get('m_Name', ''))
            if 'Dialogue' in nm or 'Talk' in nm:
                gid = tree.get('Groupid', 0)
                t = tree.get('m_Time', 0)
                if gid:
                    tasks.append({'name': nm, 'groupid': gid, 'time': t, 'bundle': bname})
                    groupids[str(gid)] = bname
        except Exception:
            pass
result = {'groupids': groupids, 'tasks': tasks, 'bundles': candidates}
with open(OUT_JSON, 'w', encoding='utf-8') as f:
    json.dump(result, f, ensure_ascii=False)
print('TASKS:' + str(len(tasks)))
`;

async function cmdUtage(opts) {
  console.log('==== Utage 剧本提取（3D 演出）====');
  const abDir = path.join(opts.data, 'AssetBundles_Windows');
  if (!fs.existsSync(abDir)) { console.log('错误: 找不到 AssetBundles_Windows 目录'); return; }
  // 1. 检查 Python + UnityPy
  let pythonOk = false;
  try {
    const { execFileSync } = require('child_process');
    const check = execFileSync('python', ['-c', 'import UnityPy; print("ok")'], { encoding: 'utf8', timeout: 15000 });
    pythonOk = check.trim() === 'ok';
  } catch (e) { pythonOk = false; }
  if (!pythonOk) {
    console.log('需要 Python + UnityPy 才能提取 3D 演出剧本。');
    console.log('安装: pip install --index-url http://pypi.tuna.tsinghua.edu.cn/simple UnityPy');
    console.log('（仅 utage 命令需要；其余命令零依赖）');
    return;
  }
  // 2. 写临时 Python 脚本并运行
  const tmpPy = path.join(opts.out, '_utage_extract.py');
  const tmpJson = path.join(opts.out, '_utage_groupids.json');
  fs.writeFileSync(tmpPy, UTAGE_PY, 'utf8');
  const { execFileSync } = require('child_process');
  try {
    const out = execFileSync('python', [tmpPy, abDir, tmpJson], { encoding: 'utf8', timeout: 900000, maxBuffer: 10 * 1024 * 1024 });
    console.log(out.trim());
  } catch (e) {
    console.log('Python 脚本执行失败: ' + (e.stderr || e.message).toString().slice(0, 500));
    return;
  }
  if (!fs.existsSync(tmpJson)) { console.log('错误: 未生成 groupid 数据'); return; }
  const utage = JSON.parse(fs.readFileSync(tmpJson, 'utf8'));
  const tasks = utage.tasks || [];
  console.log('提取到 ' + tasks.length + ' 个对话任务, ' + Object.keys(utage.groupids || {}).length + ' 个 Groupid');

  // 3. 读 DialoguePageData 关联说话人 + 台词
  const map = loadTextMap(opts);
  if (!map) { console.log('警告: 找不到文本表，无法解析台词'); return; }
  const dp = decodeTable(fs.readFileSync(path.join(opts.data, 'Table', 'DialoguePageData.bytes')));
  const pagesByGroup = new Map();
  for (const item of dp['1']) {
    const gid = String(numOf(fieldOf(item, '2')));
    const spk = resolveField(fieldOf(item, '3'), map);
    const line = resolveField(fieldOf(item, '8'), map) || resolveField(fieldOf(item, '9'), map);
    if (!spk || !line) continue;
    if (!pagesByGroup.has(gid)) pagesByGroup.set(gid, []);
    pagesByGroup.get(gid).push({ id: numOf(fieldOf(item, '1')), speaker: spk, text: line });
  }

  // 4. 组装输出
  const usedGids = new Set(tasks.map(t => String(t.groupid)));
  const scenes = tasks.map(t => ({
    name: t.name,
    groupId: t.groupid,
    time: t.time,
    bundle: t.bundle,
    dialogues: pagesByGroup.get(String(t.groupid)) || [],
  }));
  // 所有被引用的对话组（含未在 task 中的，补充完整对话库）
  const allGroups = [];
  for (const [gid, lines] of pagesByGroup) {
    allGroups.push({ groupId: gid, dialogues: lines });
  }
  const outFile = path.join(opts.out, 'utage剧本_3d演出.json');
  const outFile2 = path.join(opts.out, '对话组全集.json');
  fs.writeFileSync(outFile, JSON.stringify(scenes, null, 2), 'utf8');
  fs.writeFileSync(outFile2, JSON.stringify(allGroups, null, 2), 'utf8');
  // 清理临时文件
  try { fs.unlinkSync(tmpPy); fs.unlinkSync(tmpJson); } catch (e) {}
  console.log('✔ 3D 演出剧本 → ' + outFile);
  console.log('✔ 对话组全集（' + allGroups.length + ' 组）→ ' + outFile2);
}

async function cmdAll(opts) {
  console.log('==== GF2 文本提取器 · 完整管线 ====');
  await cmdStory(opts);
  await cmdRoles(opts);
  await cmdNpc(opts);
  await cmdTimeline(opts);
  console.log('==== 完成 ====');
  console.log('输出目录: ' + opts.out);
}

/* ================= 内嵌阅读器 ================= */
// 内嵌 reader_index.html（SEA 打包时仅主文件会被打包，因此 HTML 以字符串形式内嵌）
const EMBEDDED_HTML = __EMBEDDED_HTML__;
const EMBEDDED_PLAYER_HTML = __EMBEDDED_PLAYER_HTML__;

// 启动内嵌 HTTP 阅读器（无依赖）
// ===== 播放器数据/语音/立绘服务 =====
function buildPlayerScript(outDir) {
  // 读取播放器数据（若存在）或组装基础剧本
  const dataFile = path.join(outDir, '播放器_第1章数据.json');
  // 多目录查找：out 目录找不到则尝试 dsh_export 等其他候选位置
  const candidates = [
    dataFile,
    path.join(outDir, '..', '..', 'LocalCache', 'dsh_export', '播放器_第1章数据.json'),
    path.join(outDir, '..', 'dsh_export', '播放器_第1章数据.json'),
    path.join(outDir, 'LocalCache', 'dsh_export', '播放器_第1章数据.json'),
  ];
  let found = null;
  for (const c of candidates) {
    if (fs.existsSync(c)) { found = c; break; }
  }
  if (found) {
    const d = JSON.parse(fs.readFileSync(found, 'utf8'));
    // 组装台词序列（对话组 + Avg 台词混合）
    const lines = [];
    for (const g of (d.groups || [])) {
      for (const dl of (g.dialogues || [])) {
        lines.push({ speaker: dl.speaker || '旁白', text: dl.text, voice: dl.voice || null, bge: dl.bge || null });
      }
    }
    // 若对话组为空则用 Avg 台词
    if (!lines.length) {
      for (const l of (d.avgLines || [])) lines.push({ speaker: '旁白', text: l.text });
    }
    return { title: d.title || '第一章·双摆推演', lines, background: null, avatars: d.avatars || {}, bgeList: d.bgeList || [], voices: (d.voices || []).slice(0, 20) };
  }
  return { title: '第一章·双摆推演', lines: [{ speaker: '旁白', text: '播放器数据未生成，请先运行数据生成步骤。' }], background: null, voices: [] };
}

function servePlayerVoice(res, outDir, voicePath) {
  // 语音懒加载：AudioData path → ACB → vgmstream 转 wav
  // PoC：若已有 wav 缓存直接返回，否则 404（提示接口预留）
  const wavDir = path.join(outDir, 'audio_wav');
  const safeName = voicePath.replace(/[^a-zA-Z0-9_\-\/]/g, '_');
  const candidates = [
    path.join(wavDir, safeName + '.wav'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      res.writeHead(200, { 'Content-Type': 'audio/wav' });
      fs.createReadStream(c).pipe(res);
      return;
    }
  }
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: '语音未提取（接口预留）: ' + voicePath }));
}

function servePlayerAvatar(res, outDir, name) {
  // 立绘：从 avatar PNG 缓存提供（UnityPy 提取结果）
  const avatarDir = path.join(outDir, 'avatars');
  const safe = name.replace(/[^a-zA-Z0-9_\u4e00-\u9fff]/g, '');
  const candidates = [
    path.join(avatarDir, safe + '.png'),
    path.join(avatarDir, safe + '_Bust.png'),
    path.join(avatarDir, safe + '_Whole.png'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      fs.createReadStream(c).pipe(res);
      return;
    }
  }
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: '立绘未提取: ' + name }));
}

function startReader(outDir, port) {
  const http = require('http');
  const cache = {};
  function loadJson(name) {
    if (cache[name]) return cache[name];
    const p = path.join(outDir, name);
    if (!fs.existsSync(p)) return null;
    try {
      cache[name] = JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch (e) { return null; }
    return cache[name];
  }
  function buildIndex() {
    const index = { roles: [], npcs: [], timelineNpcs: [], totalTexts: 0 };
    const roles = loadJson('角色档案_全.json');
    if (roles) index.roles = roles;
    const npcArchives = loadJson('NPC对话档案_DialoguePage.json');
    if (npcArchives) index.npcs = npcArchives;
    // 时间线（仅本人台词）：全部有台词的剧情角色（自机 + NPC）
    const tl = loadJson('角色剧情时间线_全.json');
    if (tl) {
      index.timelineNpcs = tl.filter(t => t.lineCount > 0).map(t => ({
        name: t.name, gunId: t.gunId, isSelf: !!t.isSelf, lineCount: t.lineCount,
      })).sort((a, b) => (a.isSelf === b.isSelf) ? (b.lineCount - a.lineCount) : (a.isSelf ? -1 : 1));
    }
    const all = loadJson('全量文本表_46万.json');
    if (all) index.totalTexts = all.length;
    // 活动角色时间线（Utage 剧本 ChapterA22 说话人台词）
    const atl = loadJson('活动角色时间线_活动A22.json');
    if (atl) {
      index.activityNpcs = atl.filter(t => t.lineCount > 0).map(t => ({
        name: t.name, gunId: t.gunId, isSelf: !!t.isSelf, lineCount: t.lineCount,
      })).sort((a, b) => (a.isSelf === b.isSelf) ? (b.lineCount - a.lineCount) : (a.isSelf ? -1 : 1));
    }
    // 主线追加区明文说话人（场景 bundle 追加区提取，台词字段加密未破译，仅明文 ID 可关联）
    const ms = loadJson('主线_追加区说话人.json');
    if (ms) {
      index.mainSpeakers = (ms.speakers || []).map(s => ({
        name: s.name, lineCount: s.lineCount, chapters: s.chapters,
      }));
      index.mainSpeakersNote = ms.note || '';
    }
    // 主线追加区台词库（台词字段 = 明文文本 ID 引用 → AvgContent 台词）
    const ml = loadJson('主线_追加区台词_明文ID.json');
    if (ml) {
      index.mainLines = { total: ml.total, speakerCount: ml.speaker_count };
    }
    // 全量提取（明文台词 + 编码命令说话人/编码段）
    const mx = loadJson('主线_台词_全量提取.json');
    if (mx) {
      index.mainExtract = {
        plainLines: mx.plain_format_lines, plainSpeakers: mx.plain_speakers,
        encCommands: mx.encoded_format_commands, encSpeakers: mx.encoded_speakers,
      };
    }
    // 全剧本台词（anime-shooting-cn 仓库解包的 1979 个 .book.json → Utage StringGrid 明文）
    const bk = loadJson('主线_全剧本_台词_最终.json');
    if (bk) {
      index.booksTotal = bk.total_lines;
      index.booksSpeakers = Object.keys(bk.speakers).map(n => ({ name: n, count: bk.speakers[n].length }));
    }
    // 新章剧情全文（2025.8 后：本地 AvgContent 新 tid，仓库未覆盖）
    const nc = loadJson('主线_新章全文_2025-08后.json');
    if (nc && nc.length) {
      index.newChapterTotal = nc.length;
      const by = {};
      for (const r of nc) {
        const k = r.type + r.chapter;
        by[k] = (by[k] || 0) + 1;
      }
      index.newChapters = Object.keys(by).sort().map(k => ({ type: k.slice(0, 2), chapter: parseInt(k.slice(2), 10), count: by[k] }));
    }
    // 新章说话人台词（追加区明文/标记 tid + 邻近角色命令，验证过 AvgContent）
    const ns = loadJson('主线_新章说话人台词.json');
    if (ns && ns.length) {
      index.newSpeakers = { total: ns.length };
      const spBy = {};
      for (const r of ns) {
        const nm = r.sp || '（未知）';
        (spBy[nm] = spBy[nm] || []).push(r.tid);
      }
      index.newSpeakerNames = Object.keys(spBy).map(n => ({ name: n, count: spBy[n].length })).sort((a, b) => b.count - a.count);
    }
    return index;
  }
  function searchTexts(query, maxResults) {
    const all = loadJson('全量文本表_46万.json');
    if (!all) return { error: '全量文本表未找到' };
    maxResults = maxResults || 200;
    const results = [];
    let re;
    try { re = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); } catch (e) { return { total: 0, results: [] }; }
    for (const x of all) {
      if (!x.Content) continue;
      if (re.test(x.Content)) {
        results.push(x);
        if (results.length >= maxResults) break;
      }
    }
    return { total: results.length, truncated: results.length >= maxResults, results };
  }
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;
    const sendJson = (data) => { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); };
    if (pathname === '/' || pathname === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(EMBEDDED_HTML);
      return;
    }
    if (pathname === '/player' || pathname === '/player.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(EMBEDDED_PLAYER_HTML);
      return;
    }
    if (pathname === '/api/player/script') {
      return sendJson(buildPlayerScript(outDir));
    }
    if (pathname === '/api/player/voice') {
      const vp = url.searchParams.get('path') || '';
      return servePlayerVoice(res, outDir, vp);
    }
    if (pathname === '/api/player/avatar') {
      const nm = url.searchParams.get('name') || '';
      return servePlayerAvatar(res, outDir, nm);
    }
    // 播放器静态资源（立绘/音效）
    if (pathname.startsWith('/avatars/') || pathname.startsWith('/audio_wav/')) {
      const rel = pathname.slice(1);
      const full = path.join(outDir, rel);
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        const ext = path.extname(full).toLowerCase();
        const mime = ext === '.png' ? 'image/png' : ext === '.wav' ? 'audio/wav' : 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': mime });
        fs.createReadStream(full).pipe(res);
        return;
      }
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: '静态资源不存在' }));
      return;
    }
    if (!pathname.startsWith('/api/')) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'not found' }));
      return;
    }
    const idx = buildIndex();
    if (pathname === '/api/index') return sendJson(idx);
    if (pathname === '/api/search') {
      const q = url.searchParams.get('q') || '';
      return sendJson(searchTexts(q, parseInt(url.searchParams.get('max') || '200', 10)));
    }
    if (pathname === '/api/role') {
      const gunId = url.searchParams.get('id');
      const role = idx.roles.find(r => r.gunId === gunId);
      if (!role) return sendJson({ error: 'role not found: ' + gunId });
      const tl = loadJson('角色剧情时间线_全.json');
      const timeline = tl ? tl.find(t => t.gunId === gunId) : null;
      return sendJson({ role, timeline });
    }
    if (pathname === '/api/npc') {
      const name = url.searchParams.get('name');
      const npc = idx.npcs.find(n => n.name === name);
      if (!npc) return sendJson({ error: 'npc not found: ' + name });
      return sendJson({ npc });
    }
    if (pathname === '/api/timeline-npc') {
      const name = url.searchParams.get('name');
      const tl = loadJson('角色剧情时间线_全.json');
      const entry = tl ? tl.find(t => t.name === name) : null;
      if (!entry) return sendJson({ error: 'timeline npc not found: ' + name });
      return sendJson({ entry });
    }
    if (pathname === '/api/activity-npc') {
      const name = url.searchParams.get('name');
      const tl = loadJson('活动角色时间线_活动A22.json');
      const entry = tl ? tl.find(t => t.name === name) : null;
      if (!entry) return sendJson({ error: 'activity npc not found: ' + name });
      return sendJson({ entry });
    }
    if (pathname === '/api/main-speaker') {
      const name = url.searchParams.get('name');
      const ms = loadJson('主线_追加区说话人.json');
      const entry = ms ? (ms.speakers || []).find(s => s.name === name) : null;
      if (!entry) return sendJson({ error: 'main speaker not found: ' + name });
      return sendJson({ entry });
    }
    if (pathname === '/api/main-lines') {
      const ml = loadJson('主线_追加区台词_明文ID.json');
      if (!ml) return sendJson({ error: 'main lines not found' });
      return sendJson({ data: ml });
    }
    if (pathname === '/api/main-extract') {
      const mx = loadJson('主线_台词_全量提取.json');
      if (!mx) return sendJson({ error: 'main extract not found' });
      return sendJson({ data: mx });
    }
    if (pathname === '/api/books-speaker') {
      const name = url.searchParams.get('name');
      const bk = loadJson('主线_全剧本_台词_最终.json');
      const lines = bk && bk.speakers ? bk.speakers[name] : null;
      if (!lines) return sendJson({ error: 'books speaker not found: ' + name });
      return sendJson({ entry: { name, lines } });
    }
    if (pathname === '/api/new-chapter') {
      const type = url.searchParams.get('type');
      const ch = parseInt(url.searchParams.get('ch') || '-1', 10);
      const book = url.searchParams.get('book');
      const nc = loadJson('主线_新章全文_2025-08后.json');
      if (!nc) return sendJson({ error: '新章全文数据未找到' });
      let rows = nc;
      if (type && type !== '全部') rows = rows.filter(r => r.type === type);
      if (ch >= 0) rows = rows.filter(r => r.chapter === ch);
      if (book) rows = rows.filter(r => String(r.book) === book);
      return sendJson({ total: rows.length, rows });
    }
    if (pathname === '/api/new-chapter-search') {
      const q = (url.searchParams.get('q') || '').trim();
      const max = parseInt(url.searchParams.get('max') || '500', 10);
      const nc = loadJson('主线_新章全文_2025-08后.json');
      if (!nc) return sendJson({ error: '新章全文数据未找到' });
      const results = [];
      for (const r of nc) {
        if (r.text.includes(q)) {
          results.push(r);
          if (results.length >= max) break;
        }
      }
      return sendJson({ total: results.length, truncated: results.length >= max, results });
    }
    if (pathname === '/api/new-speaker') {
      const name = url.searchParams.get('name');
      const ns = loadJson('主线_新章说话人台词.json');
      const lines = ns ? ns.filter(r => (r.sp || '（未知）') === name) : [];
      if (!lines.length) return sendJson({ error: 'new speaker not found: ' + name });
      return sendJson({ entry: { name, lines } });
    }
    if (pathname === '/api/dialogue') {
      const groupId = url.searchParams.get('gid');
      const npc = loadJson('NPC对话档案_DialoguePage.json');
      const lines = npc ? npc.flatMap(n => n.dialogues).filter(d => String(d.groupId) === groupId) : [];
      return sendJson({ groupId, lines });
    }
    if (pathname === '/api/story') {
      const avgData = loadJson('剧情组织_AvgData.json');
      const avgPlot = loadJson('剧情计划_AvgPlot.json');
      return sendJson({ chapters: avgData, plots: avgPlot });
    }
    sendJson({ error: 'unknown api: ' + pathname });
  });
  // 端口冲突时自动换端口（最多尝试 20 个）
  const startTry = (p) => {
    server.listen(p, () => {
      console.log('==============================================');
      console.log(' GF2 追放 文本阅读器');
      console.log('----------------------------------------------');
      console.log(' 数据目录: ' + outDir);
      console.log(' 访问地址: http://127.0.0.1:' + p);
      console.log(' 关闭本窗口即可退出');
      console.log('==============================================');
      try {
        const { execSync } = require('child_process');
        execSync('start http://127.0.0.1:' + p, { stdio: 'ignore', shell: 'cmd.exe' });
      } catch (e) { /* 忽略 */ }
    });
  };
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      const next = server.__port + 1;
      if (next <= port + 20) {
        console.log('端口 ' + server.__port + ' 被占用，尝试 ' + next + ' ...');
        server.__port = next;
        startTry(next);
      } else {
        console.log('错误: 找不到可用端口，阅读器未启动。数据已输出到 ' + outDir);
      }
    } else {
      console.log('阅读器错误: ' + err.message);
    }
  });
  server.__port = port;
  startTry(port);
  return server;
}

/* ================= auto 模式（双击 exe） ================= */
// Windows 双击时窗口在进程退出后立即关闭；输出提示后暂停等待按键
function pauseIfWindows() {
  if (process.platform === 'win32') {
    try {
      const { execSync } = require('child_process');
      execSync('pause', { stdio: 'inherit', shell: 'cmd.exe' });
    } catch (e) { /* 忽略 */ }
  }
}
/* ================= 缓存（Data 未变化时跳过解包） ================= */
const MANIFEST_NAME = '.gf2_manifest.json';
function buildManifest(dataDir) {
  // 记录 Table 目录下全部 .bytes 文件的 size + mtime
  const tableDir = path.join(dataDir, 'Table');
  const files = [];
  const all = [];
  walk(tableDir, all, '');
  for (const r of all.sort()) {
    if (!r.endsWith('.bytes')) continue;
    const p = path.join(tableDir, r);
    try {
      const st = fs.statSync(p);
      files.push({ name: r, size: st.size, mtime: Math.floor(st.mtimeMs) });
    } catch (e) { /* 文件可能被占用，跳过 */ }
  }
  return { dataDir: path.resolve(dataDir), generatedAt: new Date().toISOString(), fileCount: files.length, files };
}
function cacheIsValid(outDir, dataDir) {
  const mp = path.join(outDir, MANIFEST_NAME);
  if (!fs.existsSync(mp)) return false;
  try {
    const m = JSON.parse(fs.readFileSync(mp, 'utf8'));
    if (path.resolve(m.dataDir) !== path.resolve(dataDir)) return false;
    // 重新计算当前 manifest 并与缓存比对（文件名集合一致 + 每项 size/mtime 一致）
    const cur = buildManifest(dataDir);
    if (cur.fileCount !== m.fileCount) return false;
    const a = new Map(m.files.map(f => [f.name, f]));
    for (const f of cur.files) {
      const c = a.get(f.name);
      if (!c || c.size !== f.size || c.mtime !== f.mtime) return false;
    }
    return true;
  } catch (e) { return false; }
}
function writeManifest(outDir, dataDir) {
  const m = buildManifest(dataDir);
  fs.writeFileSync(path.join(outDir, MANIFEST_NAME), JSON.stringify(m), 'utf8');
  return m;
}

async function cmdAuto(opts) {
  console.log('==============================================');
  console.log(' GF2 追放 文本提取器 · 自动模式');
  console.log('==============================================');
  // 探测 Data 目录
  if (!opts.data) {
    opts.data = findDataDir(process.cwd());
    if (opts.data) console.log('自动探测到游戏 Data 目录: ' + opts.data);
    else {
      console.log('');
      console.log('未找到游戏 Data 目录（含 Table/ 子目录）。');
      console.log('请用命令行指定: gf2-text-extractor.exe all --data "<Data目录>"');
      console.log('Data 目录通常位于:');
      console.log('  <游戏根>/GF2_Exilium_Data/LocalCache/Data');
      console.log('');
      printHelp();
      pauseIfWindows();
      return;
    }
  }
  if (!fs.existsSync(path.join(opts.data, 'Table'))) {
    console.log('错误: --data 目录下没有 Table/ 子目录: ' + opts.data);
    pauseIfWindows();
    return;
  }
  opts.out = opts.out || path.resolve(opts.data, '..', '..', 'gf2_export');
  ensureDir(opts.out);
  // 缓存判断：Data 未变化且未强制 → 跳过解包
  if (opts.force) {
    console.log('--force 已指定，强制重新解包...');
    await cmdAll(opts);
    writeManifest(opts.out, opts.data);
  } else if (cacheIsValid(opts.out, opts.data)) {
    console.log('✔ 检测到游戏数据未变化，使用已有缓存（' + opts.out + '）');
    console.log('  如需强制重新解包，请加 --force 参数');
    const manifest = JSON.parse(fs.readFileSync(path.join(opts.out, MANIFEST_NAME), 'utf8'));
    console.log('  缓存生成时间: ' + manifest.generatedAt);
  } else {
    console.log('首次运行或游戏数据已更新，开始解包...');
    await cmdAll(opts);
    const m = writeManifest(opts.out, opts.data);
    console.log('✔ 已写入缓存清单（' + m.fileCount + ' 个数据文件）');
  }
  // 启动阅读器（默认端口，冲突则尝试下一个）
  const port = opts.port || 5231;
  try {
    startReader(opts.out, port);
  } catch (e) {
    console.log('阅读器启动失败: ' + e.message);
    pauseIfWindows();
  }
  // 保持进程（阅读器 HTTP 服务不退出）
}

/* ================= 主入口 ================= */
async function main() {
  const argv = process.argv.slice(2);
  const args = { data: null, out: null, lang: 'Cn', name: null, port: 0, force: false };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--data') args.data = argv[++i];
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--lang') args.lang = argv[++i];
    else if (a === '--name') args.name = argv[++i];
    else if (a === '--port') args.port = parseInt(argv[++i], 10) || 0;
    else if (a === '--force') args.force = true;
    else if (a === '-h' || a === '--help') { printHelp(); return; }
    else positional.push(a);
  }
  const cmd = positional[0] || 'auto';
  if (cmd === 'help') { printHelp(); return; }

  // auto 模式：无需 data 校验（内部处理），其余命令需要
  if (cmd !== 'auto') {
    if (!args.data) {
      args.data = findDataDir(process.cwd());
      if (!args.data) {
        console.log('错误: 无法自动定位游戏 Data 目录，请用 --data 指定（含 Table/ 子目录的目录）');
        process.exit(1);
      }
      console.log('自动探测 Data 目录: ' + args.data);
    }
    if (!fs.existsSync(path.join(args.data, 'Table'))) {
      console.log('错误: --data 目录下没有 Table/ 子目录: ' + args.data);
      process.exit(1);
    }
    args.out = args.out || path.resolve(args.data, '..', '..', 'gf2_export');
    ensureDir(args.out);
  }

  switch (cmd) {
    case 'story': await cmdStory(args); break;
    case 'table': await cmdTable(args); break;
    case 'roles': await cmdRoles(args); break;
    case 'npc': await cmdNpc(args); break;
    case 'timeline': await cmdTimeline(args); break;
    case 'ab': await cmdAb(args); break;
    case 'utage': await cmdUtage(args); break;
    case 'all': await cmdAll(args); break;
    case 'auto': await cmdAuto(args); break;
    default:
      console.log('未知命令: ' + cmd);
      printHelp();
      process.exit(1);
  }
}

function printHelp() {
  console.log(`
GF2 Text Extractor —— 《少女前线2：追放》游戏文本提取器（零依赖 Node CLI）

用法: node gf2-text-extractor.js <命令> [选项]

命令:
  auto     自动模式（默认）：探测游戏目录 → 解包（Data 未变化时用缓存） → 启动阅读器
  story    解析 LangPackageTable 文本表（46万+条剧情/台词/UI文本）
  roles    生成角色档案（64名自机角色：简介/台词/好感语音/日志）
  npc      生成 NPC 对话档案（DialoguePage 156 说话人）
  timeline 生成角色剧情时间线（按角色名匹配全部剧情台词）
  table    通用表解码（--name 指定 Table 下的表名）
  ab       解密 AssetBundle（XOR，输出 ab_decrypted_output）
  utage    提取 3D 演出剧本（bundle → DialogueTask → 说话人台词，需 Python+UnityPy）
  all      完整管线（story + roles + npc + timeline）

选项:
  --data <目录>  游戏 Data 目录（含 Table/ 子目录）
  --out  <目录>  输出目录（默认 <Data>/../../gf2_export）
  --lang <代码>  语言代码，默认 Cn（可试 Jajp/Enus 等）
  --name <表名>  table 命令指定表名
  --port <端口>  阅读器端口（默认 5231）
  --force        强制重新解包（忽略缓存）
  -h, --help     显示帮助

示例:
  node gf2-text-extractor.js                 # 自动模式：有缓存秒开，无缓存则解包
  node gf2-text-extractor.js --force         # 强制重新解包后启动阅读器
  node gf2-text-extractor.js all --data "D:/Game/GF2Exilium/GF2 Game/GF2_Exilium_Data/LocalCache/Data"
  node gf2-text-extractor.js story --lang Cn
  node gf2-text-extractor.js table --name AvgData
`);
}

main().catch(e => { console.error('错误: ' + e.message); process.exit(1); });
