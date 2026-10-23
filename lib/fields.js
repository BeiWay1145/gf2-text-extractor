// protobuf 字段取值辅助：文本解析 / 数值转换 / 字段提取
'use strict';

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

module.exports = { getTextMap, resolveField, numOf, fieldOf };
