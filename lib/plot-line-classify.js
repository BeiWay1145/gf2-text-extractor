// 剧情行分类器：给没有说话人标注的剧情段做**可确定**的结构化处理
//
// ⚠️ 重要结论（经实测，不要重试已失败的方法）：
//
//   本项目尝试过用启发式规则推断好感/主线剧情的说话人，实测准确率仅 49.2%
//   （金标准：9 个含真实说话人标注的段落，剥离标注后让推断器猜，234 行）
//   —— 接近随机。原因：
//     1. 好感剧情是「AVG 纯文本 + 立绘」，说话人由引擎层根据立绘决定，
//        文本里**完全没有任何说话人线索**（无标注、无代词差异、f2/f3 相同）
//     2. 中文对话中「我/你」双向使用，无法靠代词判断
//     3. 「呼语」信号（如「可露凯，」）只覆盖少量行，且邻域扩散会误伤
//
//   所以本模块**不做说话人推断**，只做能 100% 确定的分类：
//     narration  整行括号包裹 = 旁白
//     system     星号包裹 = 系统提示
//     dialog     其余 = 对白（说话人未知）
//
//   要拿到逐句说话人，唯一可靠途径是 Utage .book 剧本书（见 lib/commands/book.js）。
'use strict';

/**
 * 判定一行剧情的类型。
 * @param {string} text 台词原文（可含色标）
 * @returns {'narration'|'system'|'dialog'|'empty'}
 */
function classifyLine(text) {
  const t = String(text || '').trim();
  if (!t) return 'empty';
  if (/^\*[^*]+\*$/.test(t)) return 'system';
  if (/^[（(].*[）)]$/.test(t)) return 'narration';
  return 'dialog';
}

/** 去掉内联色标（<color=...>标签） */
function stripColor(text) {
  return String(text || '').replace(/<color=[^>]*>/g, '').replace(/<\/color>/g, '');
}

/** 从带标注的文本里提取说话人（仅对含 <color>名字：</color> 的行有效） */
function extractSpeaker(text) {
  const m = /<color=[^>]*>([^<：:]{1,24})[：:]<\/color>/.exec(String(text || ''));
  return m ? m[1].trim() : null;
}

/**
 * 处理一段剧情：分类每一行，提取已有的说话人标注。
 * 不编造说话人——没有标注就输出 null。
 *
 * @param {Array<{textId:string, text:string}>} lines
 * @returns {Array<{textId, text, kind, speaker, speakerSource}>}
 *   speakerSource: 'label' 来自文本内标注 / null 无
 */
function annotateLines(lines) {
  return lines.map(l => {
    const raw = String(l.text || '');
    const speaker = extractSpeaker(raw);
    return {
      textId: l.textId,
      text: stripColor(raw),
      kind: classifyLine(stripColor(raw)),
      speaker,
      speakerSource: speaker ? 'label' : null,
    };
  });
}

module.exports = { classifyLine, stripColor, extractSpeaker, annotateLines };
