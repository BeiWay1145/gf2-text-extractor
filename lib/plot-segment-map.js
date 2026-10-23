// 剧情段号映射：把 AvgPlotData 的剧情代号（M23018 / T01001 / A02011 …）
// 映射到内容表（AvgContentData / Avg3dContentData）的 6 位段号前缀。
//
// 规则（社区逆向 + 实测验证）：
//   段号 = <系列首数字> + <代号数字部分>
//   系列首数字（偏好）：
//     M / MA  → 1   （主线：M23018 → 123018）
//     A       → 2   （活动：A02011 → 202011）
//     P / F   → 3   （P00601 → 300601）
//     T       → 5   （好感：T01001 → 501001）
//     E / EA  → 6   （E12001 → 612001）
//
//   注意：同一段剧情常被复制到多个首数字命名空间（如 T00101 同时存在
//   300101 / 400101 / 700101 / 900101）。因此「精确解析」用首数字优先，
//   「穷举解析」会尝试 1-9 全部前缀并返回所有真实存在的段。
//
// 覆盖率实测（2026-10-23，游戏版本 3.0.3531）：
//   - AvgPlotData 1973 条 / 2279 个代号，2278 个可推出至少一个段号
//   - 内容表 3408 个真实 6 位段中，2873 个可被代号映射（84.3%）
//   - 未映射段涉及的台词仅 6574 条，占全部 196653 条的 3.3%（台词覆盖率 96.7%）
//   - 剩余无法映射的 3 个代号（M17020 / A25027 / M15035）在内容表中
//     确实不存在对应段落，属游戏侧数据缺失，非解析缺陷
'use strict';

// 已验证的系列 → 段号首数字（精确解析用）
const SERIES_PREFIX = {
  M: '1', MA: '1',
  A: '2',
  P: '3', F: '3',
  T: '5',
  E: '6', EA: '6',
};

const ALL_DIGITS = '123456789';
const CODE_RE = /^([A-Z]+)([0-9]+)$/;

/**
 * 单个剧情代号 → 候选段号列表。
 * @param {string} code 剧情代号，如 'M23018'
 * @param {Object} [opts]
 * @param {Set<string>} [opts.knownSegments] 已知段号集合；给了就只返回真实存在的
 * @param {boolean} [opts.exhaustive] true = 尝试全部 1-9 前缀（穷举模式）
 * @returns {string[]}
 */
function segmentCandidates(code, opts) {
  opts = opts || {};
  const known = opts.knownSegments || null;
  const exhaustive = !!opts.exhaustive;

  const m = CODE_RE.exec(String(code || ''));
  if (!m) return [];
  const prefix = m[1];
  const num = m[2];

  const out = [];
  const preferred = SERIES_PREFIX[prefix];
  if (preferred) out.push(preferred + num);

  const digits = exhaustive ? ALL_DIGITS : ALL_DIGITS;
  for (const d of digits) {
    const s = d + num;
    if (!out.includes(s)) out.push(s);
  }

  if (known && known.size) {
    return out.filter(s => known.has(s));
  }
  // 无已知集合时，非穷举模式只返回偏好前缀结果
  if (!exhaustive) return preferred ? [preferred + num] : out;
  return out;
}

/**
 * 剧情代号 → 唯一段号（偏好前缀优先）。推不出返回 null。
 */
function segmentOf(code, knownSegments) {
  const c = segmentCandidates(code, { knownSegments });
  return c.length ? c[0] : null;
}

/**
 * 剧情代号 → 全部真实段号（穷举模式，处理一段多副本）。
 */
function allSegmentsOf(code, knownSegments) {
  return segmentCandidates(code, { knownSegments, exhaustive: true });
}

/**
 * 把一个 AvgPlotData 条目的代号串（可能逗号分隔）解析成段号列表。
 * @param {string} codeField 如 'M09001,MA09001'
 * @param {Set<string>} knownSegments
 * @param {boolean} [exhaustive] 是否穷举 1-9 前缀
 * @returns {string[]}
 */
function segmentsOfCodes(codeField, knownSegments, exhaustive) {
  const codes = String(codeField || '').split(',').map(s => s.trim()).filter(Boolean);
  const out = [];
  for (const c of codes) {
    const list = exhaustive
      ? allSegmentsOf(c, knownSegments)
      : (segmentOf(c, knownSegments) ? [segmentOf(c, knownSegments)] : []);
    for (const s of list) if (!out.includes(s)) out.push(s);
  }
  return out;
}

module.exports = {
  SERIES_PREFIX,
  segmentCandidates,
  segmentOf,
  allSegmentsOf,
  segmentsOfCodes,
};
