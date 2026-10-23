// protobuf 解码核心：varint / 通用消息 / 数据表 / LangPackageTable 文本表
'use strict';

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

module.exports = { readVarint, isPrintableAscii, parseMessage, decodeTable, parseLangPackage };
