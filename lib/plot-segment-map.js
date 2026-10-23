// 剧情段号映射：把 AvgPlotData 的剧情代号（M23018 / T01001 / A02011 …）
// 映射到内容表（AvgContentData / Avg3dContentData）的 6 位段号前缀。
//
// 规则（社区逆向 + 实测验证）：
//   段号 = <系列首数字> + <代号数字部分>，数字部分保持原样（含前导零）。
//
//   系列首数字（严格映射，无兜底）：
//     M / MA / D / SA / AA  → 1   （主线及附加：M23018 → 123018）
//     A                     → 2   （活动：A02011 → 202011）
//     P / F                 → 3   （两类共用首数字 3，存在歧义）
//     T                     → 5   （好感：T01001 → 501001）
//     E / EA                → 6   （E12001 → 612001）
//
// ⚠️ 绝对不能做「1-9 全前缀兜底」。
//   各系列独立编号，数字部分会撞号，但对应的是完全不同的剧情。
//   实测 T01001 的数字部分 01001，在不同首数字下分别是：
//     101001「（黑暗。一片黑暗。）」          ← M 系列主线
//     501001「（上午，黄区，艾莫号指挥室）」   ← T 系列好感（唯一正确）
//     601001「指挥官，根据之前的行动报告…」   ← E 系列
//     701001「（一个小时前……）」             ← 其他系列
//     801001「春田：指挥官，您醒了」          ← 皮肤剧情
//   兜底会把别的系列剧情误当成可露凯好感剧情，属于严重数据污染。
//
// ⚠️ P 与 F 都映射到首数字 3，确实会撞号。segmentInfo() 返回 ambiguous 标记，
//   由调用方决定如何处理（本项目在报告中标出来源系列，不混算）。
'use strict';

// 严格系列 → 段号首数字（无兜底）
const SERIES_DIGIT = {
  M: '1', MA: '1', D: '1', SA: '1', AA: '1',
  A: '2',
  P: '3', F: '3',
  T: '5',
  E: '6', EA: '6',
};

// 会撞号的系列组（同一首数字下多于一个系列）
const AMBIGUOUS_GROUPS = { 3: ['P', 'F'] };

const CODE_RE = /^([A-Z]+)([0-9]+)$/;

/**
 * 单个剧情代号 → 段号与来源系列。
 * @param {string} code 剧情代号，如 'M23018'
 * @returns {{segment: string|null, series: string|null, ambiguous: boolean}}
 */
function segmentInfo(code) {
  const m = CODE_RE.exec(String(code || ''));
  if (!m) return { segment: null, series: null, ambiguous: false };
  const series = m[1];
  const num = m[2];
  const digit = SERIES_DIGIT[series];
  if (!digit) return { segment: null, series, ambiguous: false };
  return { segment: digit + num, series, ambiguous: !!AMBIGUOUS_GROUPS[digit] };
}

/** 单个剧情代号 → 段号字符串（推不出返回 null）。 */
function segmentOf(code) {
  return segmentInfo(code).segment;
}

/**
 * 代号串（可逗号分隔）→ 段号列表。
 * @param {string} codeField 如 'M09001,MA09001'
 * @returns {{segments: string[], ambiguous: boolean, unresolved: string[]}}
 */
function segmentsOfCodes(codeField) {
  const codes = String(codeField || '').split(',').map(s => s.trim()).filter(Boolean);
  const segments = [];
  const unresolved = [];
  let ambiguous = false;
  for (const c of codes) {
    const info = segmentInfo(c);
    if (!info.segment) { unresolved.push(c); continue; }
    if (info.ambiguous) ambiguous = true;
    if (!segments.includes(info.segment)) segments.push(info.segment);
  }
  return { segments, ambiguous, unresolved };
}

module.exports = { SERIES_DIGIT, AMBIGUOUS_GROUPS, segmentInfo, segmentOf, segmentsOfCodes };
