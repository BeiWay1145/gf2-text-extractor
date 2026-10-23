// [已废弃] 内嵌阅读器与剧情播放器 HTTP 服务（第3步删除）
'use strict';
const fs = require('fs');
const path = require('path');

/* ================= 内嵌阅读器 ================= */
// 内嵌 reader_index.html（SEA 打包时仅主文件会被打包，因此 HTML 以字符串形式内嵌）
const EMBEDDED_HTML = "<!DOCTYPE html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"UTF-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n<title>GF2 追放 · 文本阅读器</title>\n<style>\n  :root {\n    --bg: #0f1220; --panel: #1a1e33; --panel2: #232946;\n    --text: #e8eaf6; --dim: #9aa3c7; --accent: #f0af14;\n    --line: #2c3352; --hover: #2b3154;\n  }\n  * { margin: 0; padding: 0; box-sizing: border-box; }\n  body { font-family: \"Microsoft YaHei\", \"PingFang SC\", sans-serif; background: var(--bg); color: var(--text); height: 100vh; display: flex; flex-direction: column; }\n  header { background: var(--panel); padding: 12px 20px; border-bottom: 1px solid var(--line); display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }\n  header h1 { font-size: 18px; color: var(--accent); }\n  header .sub { color: var(--dim); font-size: 12px; }\n  #searchBox { flex: 1; min-width: 240px; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--line); background: var(--panel2); color: var(--text); font-size: 14px; }\n  #searchBox:focus { outline: none; border-color: var(--accent); }\n  main { flex: 1; display: flex; overflow: hidden; }\n  #sidebar { width: 300px; background: var(--panel); border-right: 1px solid var(--line); overflow-y: auto; padding: 8px; display: flex; flex-direction: column; }\n  #sidebar .group { margin: 4px 0; }\n  #sidebar .group-head { padding: 8px 10px; border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: bold; color: var(--accent); display: flex; justify-content: space-between; align-items: center; user-select: none; }\n  #sidebar .group-head:hover { background: var(--hover); }\n  #sidebar .group-head .caret { transition: transform .15s; font-size: 10px; }\n  #sidebar .group.collapsed .caret { transform: rotate(-90deg); }\n  #sidebar .group.collapsed .group-body { display: none; }\n  #sidebar .item { padding: 7px 10px 7px 16px; border-radius: 6px; cursor: pointer; font-size: 13px; display: flex; justify-content: space-between; align-items: center; }\n  #sidebar .item:hover { background: var(--hover); }\n  #sidebar .item.active { background: var(--accent); color: #1a1e33; font-weight: bold; }\n  #sidebar .item .cnt { font-size: 11px; color: var(--dim); }\n  #sidebar .item.active .cnt { color: #1a1e33; }\n  #roleFilter { width: 100%; margin-bottom: 8px; padding: 7px 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--panel2); color: var(--text); font-size: 13px; }\n  #roleFilter:focus { outline: none; border-color: var(--accent); }\n  #content { flex: 1; overflow-y: auto; padding: 20px 24px; }\n  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 16px 20px; margin-bottom: 14px; }\n  .card h2 { font-size: 16px; color: var(--accent); margin-bottom: 8px; }\n  .card .meta { color: var(--dim); font-size: 12px; margin-bottom: 10px; }\n  .card p { line-height: 1.7; font-size: 14px; margin-bottom: 6px; }\n  .line { padding: 8px 12px; border-radius: 6px; margin: 4px 0; border-left: 3px solid var(--line); background: var(--panel2); line-height: 1.6; font-size: 14px; }\n  .line .speaker { color: var(--accent); font-weight: bold; margin-right: 8px; }\n  .line .src { color: var(--dim); font-size: 11px; margin-left: 8px; }\n  .search-hit { padding: 10px 12px; border-bottom: 1px solid var(--line); line-height: 1.6; font-size: 13px; cursor: pointer; }\n  .search-hit:hover { background: var(--hover); }\n  .search-hit .id { color: var(--dim); font-size: 11px; margin-right: 8px; }\n  .empty { color: var(--dim); text-align: center; padding: 40px; }\n  .badge { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 11px; background: var(--panel2); color: var(--dim); margin-left: 6px; }\n  mark { background: var(--accent); color: #1a1e33; padding: 0 2px; border-radius: 2px; }\n  .scope-search { margin-bottom: 12px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }\n  .scope-search input { flex: 1; min-width: 200px; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--line); background: var(--panel2); color: var(--text); font-size: 14px; }\n  .scope-search input:focus { outline: none; border-color: var(--accent); }\n  .scope-search .hint { color: var(--dim); font-size: 12px; }\n  ::-webkit-scrollbar { width: 8px; }\n  ::-webkit-scrollbar-thumb { background: var(--line); border-radius: 4px; }\n</style>\n</head>\n<body>\n<header>\n  <h1>🔫 GF2 追放 · 文本阅读器</h1>\n  <span class=\"sub\" id=\"statLine\">加载中…</span>\n  <input id=\"searchBox\" type=\"text\" placeholder=\"🔍 全文搜索（46 万条文本）…\" />\n</header>\n<main>\n  <div id=\"sidebar\">\n    <input id=\"roleFilter\" type=\"text\" placeholder=\"🔍 筛选角色名…\" />\n    <div id=\"sideGroups\"></div>\n  </div>\n  <div id=\"content\"><div class=\"empty\">选择左侧角色，或使用顶部搜索框进行全文搜索</div></div>\n</main>\n\n<script>\nconst $ = sel => document.querySelector(sel);\nconst sidebar = $('#sidebar'), content = $('#content'), searchBox = $('#searchBox'), roleFilter = $('#roleFilter'), sideGroups = $('#sideGroups');\nlet index = null;\n// 当前打开的\"详情数据\"（用于范围搜索）\nlet currentView = null; // { kind: 'role'|'npc', title, sections: [{title, count, htmls: [{html, raw}]}] }\n\n// ---- 加载索引 ----\nasync function loadIndex() {\n  const r = await fetch('/api/index');\n  index = await r.json();\n  const tlN = (index.timelineNpcs || []).length;\n  $('#statLine').textContent = `${index.roles.length} 名自机角色 · ${tlN} 名剧情角色 · ${index.totalTexts.toLocaleString()} 条文本`;\n  renderSidebar();\n}\n// ---- 侧栏（剧情角色 + 活动剧情 分组，默认折叠） ----\nfunction renderSidebar() {\n  const q = roleFilter.value.trim().toLowerCase();\n  // 剧情角色 = 时间线中有本人台词的（自机 + NPC）\n  const allChars = (index.timelineNpcs || []);\n  const charHtml = allChars\n    .filter(c => !q || c.name.toLowerCase().includes(q))\n    .map(c => `<div class=\"item\" data-kind=\"tlnpc\" data-name=\"${esc(c.name)}\" onclick=\"openTimelineNpc('${esc(c.name)}')\">${esc(c.name)} <span class=\"cnt\">${c.lineCount}</span></div>`)\n    .join('');\n  // 活动剧情角色（Utage 剧本 ChapterA22 说话人台词）\n  const actChars = (index.activityNpcs || []);\n  const actHtml = actChars\n    .filter(c => !q || c.name.toLowerCase().includes(q))\n    .map(c => `<div class=\"item\" data-kind=\"actnpc\" data-name=\"${esc(c.name)}\" onclick=\"openActivityNpc('${esc(c.name)}')\">🎭 ${esc(c.name)} <span class=\"cnt\">${c.lineCount}</span></div>`)\n    .join('');\n  // 主线追加区明文说话人（场景 bundle 追加区提取）\n  const mainSpeakers = (index.mainSpeakers || []);\n  const msHtml = mainSpeakers\n    .filter(c => !q || c.name.toLowerCase().includes(q))\n    .map(c => `<div class=\"item\" data-kind=\"mspk\" data-name=\"${esc(c.name)}\" onclick=\"openMainSpeaker('${esc(c.name)}')\">📖 ${esc(c.name)} <span class=\"cnt\">${c.lineCount}</span></div>`)\n    .join('');\n  const mainLines = index.mainLines || {};\n  const mlHtml = `<div class=\"item\" data-kind=\"mainlines\" onclick=\"openMainLines()\">💬 主线台词库（明文ID）<span class=\"cnt\">${mainLines.total || 0}</span></div>`;\n  const mx = index.mainExtract || {};\n  const mxHtml = `<div class=\"item\" data-kind=\"mainextract\" onclick=\"openMainExtract()\">📊 主线全量提取（明文+编码）<span class=\"cnt\">${mx.encCommands || 0}</span></div>`;\n  // 默认折叠（collapsed class）\n  sideGroups.innerHTML = `\n    <div class=\"group collapsed\" id=\"group-chars\">\n      <div class=\"group-head\" onclick=\"toggleGroup('group-chars')\">\n        <span>📜 剧情角色 (${allChars.length})</span><span class=\"caret\">▼</span>\n      </div>\n      <div class=\"group-body\">${charHtml || '<div class=\"empty\" style=\"padding:10px\">无匹配</div>'}</div>\n    </div>\n    <div class=\"group collapsed\" id=\"group-activity\">\n      <div class=\"group-head\" onclick=\"toggleGroup('group-activity')\">\n        <span>🎭 活动剧情·说话人台词 (${actChars.length})</span><span class=\"caret\">▼</span>\n      </div>\n      <div class=\"group-body\">${actHtml || '<div class=\"empty\" style=\"padding:10px\">无匹配</div>'}</div>\n    </div>\n    <div class=\"group collapsed\" id=\"group-mainspeakers\">\n      <div class=\"group-head\" onclick=\"toggleGroup('group-mainspeakers')\">\n        <span>📖 主线·明文说话人 (${mainSpeakers.length})</span><span class=\"caret\">▼</span>\n      </div>\n      <div class=\"group-body\">${mlHtml}${mxHtml}${msHtml || '<div class=\"empty\" style=\"padding:10px\">无匹配</div>'}</div>\n    </div>\n    <div class=\"group collapsed\" id=\"group-books\">\n      <div class=\"group-head\" onclick=\"toggleGroup('group-books')\">\n        <span>📚 全剧本台词 (${index.booksTotal || 0})</span><span class=\"caret\">▼</span>\n      </div>\n      <div class=\"group-body\">${(index.booksSpeakers || []).filter(s => !q || s.name.toLowerCase().includes(q)).slice(0, 300).map(s => `<div class=\"item\" data-kind=\"bookspk\" data-name=\"${esc(s.name)}\" onclick=\"openBooksSpeaker('${esc(s.name)}')\">${esc(s.name)} <span class=\"cnt\">${s.count}</span></div>`).join('') || '<div class=\"empty\" style=\"padding:10px\">无匹配</div>'}</div>\n    </div>\n    <div class=\"group collapsed\" id=\"group-new\">\n      <div class=\"group-head\" onclick=\"toggleGroup('group-new')\">\n        <span>📖 新章剧情·2025.8后 (${(index.newChapterTotal || 0).toLocaleString()})</span><span class=\"caret\">▼</span>\n      </div>\n      <div class=\"group-body\">\n        <div class=\"item\" data-kind=\"newchapters\" onclick=\"openNewChapters()\">📚 新章全文（主线16-24+活动24-32）<span class=\"cnt\">${index.newChapterTotal || 0}</span></div>\n        ${(index.newSpeakerNames || []).filter(s => s.name !== '（旁白）' && s.name !== '（未知）' && (!q || s.name.toLowerCase().includes(q))).slice(0, 200).map(s => `<div class=\"item\" data-kind=\"newspk\" data-name=\"${esc(s.name)}\" onclick=\"openNewSpeaker('${esc(s.name)}')\">🎙 ${esc(s.name)} <span class=\"cnt\">${s.count}</span></div>`).join('') || '<div class=\"empty\" style=\"padding:10px\">暂无说话人</div>'}\n      </div>\n    </div>`;\n  // 保持选中态\n  if (currentView && currentView.kind === 'tlnpc') setActive('tlnpc', currentView.npcName);\n  if (currentView && currentView.kind === 'actnpc') setActive('actnpc', currentView.npcName);\n  if (currentView && currentView.kind === 'mspk') setActive('mspk', currentView.npcName);\n  if (currentView && currentView.kind === 'bookspk') setActive('bookspk', currentView.npcName);\n  if (currentView && currentView.kind === 'newspk') setActive('newspk', currentView.npcName);\n}\nfunction toggleGroup(id) {\n  const g = document.getElementById(id);\n  g.classList.toggle('collapsed');\n}\n// ---- 范围搜索（当前角色/NPC 文本内过滤） ----\nlet scopeTimer = null;\nfunction addScopeSearch(placeholder) {\n  const div = document.createElement('div');\n  div.className = 'scope-search';\n  div.innerHTML = `<input type=\"text\" placeholder=\"${placeholder}\" /><span class=\"hint\"></span>`;\n  const input = div.querySelector('input');\n  const hint = div.querySelector('.hint');\n  input.addEventListener('input', () => {\n    clearTimeout(scopeTimer);\n    scopeTimer = setTimeout(() => applyScopeFilter(input.value.trim(), hint), 200);\n  });\n  return div;\n}\nfunction applyScopeFilter(q, hint) {\n  if (!currentView) return;\n  const v = currentView;\n  let total = 0, matched = 0;\n  v.sections.forEach(sec => {\n    sec.bodyEl.innerHTML = '';\n    sec.htmls.forEach(({ html, raw }) => {\n      total++;\n      if (!q || raw.includes(q)) {\n        matched++;\n        sec.bodyEl.insertAdjacentHTML('beforeend', q ? highlight(html, q) : html);\n      }\n    });\n    sec.el.style.display = sec.bodyEl.children.length > 0 ? '' : 'none';\n  });\n  if (hint) hint.textContent = q ? `匹配 ${matched} / ${total} 条` : '';\n}\n// ---- 角色详情 ----\nasync function openRole(gunId) {\n  setActive('role', gunId);\n  const r = await fetch(`/api/role?id=${gunId}`);\n  const { role, timeline } = await r.json();\n  if (!role) { content.innerHTML = '<div class=\"empty\">角色不存在</div>'; return; }\n  const scope = addScopeSearch('🔍 在当前角色文本中搜索…');\n  content.innerHTML = '';\n  content.appendChild(scope);\n  const sections = [];\n\n  const headCard = document.createElement('div');\n  headCard.className = 'card';\n  headCard.innerHTML = `<h2>${esc(role.name)} <span class=\"badge\">${esc(role.type || '')}</span> <span class=\"badge\">${esc(role.code)}</span></h2>\n    <div class=\"meta\">gunId: ${role.gunId} · characterId: ${role.characterId}</div>\n    <p><b>简介：</b>${esc(role.introduce || '无')}</p>\n    <p><b>开场台词：</b>${esc(role.dialogue || '无')}</p>`;\n  content.appendChild(headCard);\n\n  if (role.voices && role.voices.length) {\n    const sec = makeSection('🎙 场景语音', role.voices.map(t => ({ raw: t, html: `<div class=\"line\">${esc(t)}</div>` })));\n    content.appendChild(sec.el); sections.push(sec);\n  }\n  if (role.loveVoices && role.loveVoices.length) {\n    const sec = makeSection('💕 好感语音', role.loveVoices.map(v => ({ raw: v.content, html: `<div class=\"line\"><span class=\"speaker\">${esc(v.title)}</span>${esc(v.content)}</div>` })));\n    content.appendChild(sec.el); sections.push(sec);\n  }\n  if (role.dailies && role.dailies.length) {\n    const sec = makeSection('📔 日志', role.dailies.map(v => ({ raw: v.content, html: `<div class=\"line\"><span class=\"speaker\">${esc(v.title)}</span>${esc(v.content)}</div>` })));\n    content.appendChild(sec.el); sections.push(sec);\n  }\n  if (timeline && timeline.lines) {\n    const sec = makeSection('📜 剧情出场', timeline.lines.map(l => {\n      const tag = l.method === 'speaker' ? '🗣' : l.method === 'speaker-self' ? '💬' : '↪';\n      const title = l.method === 'speaker' ? '本人台词' : l.method === 'speaker-self' ? '疑似本人台词' : '提及';\n      return {\n        raw: l.text,\n        html: `<div class=\"line\"><span class=\"speaker\">${tag}</span>${esc(l.text)}<span class=\"src\">${title} · ${l.src} · id:${l.id}</span></div>`,\n      };\n    }));\n    content.appendChild(sec.el); sections.push(sec);\n  }\n  currentView = { kind: 'role', roleId: gunId, sections };\n}\nfunction makeSection(title, htmls) {\n  const el = document.createElement('div');\n  el.className = 'card';\n  const head = document.createElement('h2');\n  const countEl = document.createElement('span');\n  countEl.className = 'badge';\n  countEl.textContent = htmls.length;\n  head.innerHTML = title + ' ';\n  head.appendChild(countEl);\n  const bodyEl = document.createElement('div');\n  // 初始渲染全部内容（否则打开角色后看不到任何文本）\n  htmls.forEach(({ html }) => bodyEl.insertAdjacentHTML('beforeend', html));\n  el.appendChild(head);\n  el.appendChild(bodyEl);\n  return { el, bodyEl, countEl, htmls };\n}\n// ---- NPC 详情 ----\nasync function openNpc(name) {\n  setActive('npc', name);\n  const r = await fetch(`/api/npc?name=${encodeURIComponent(name)}`);\n  const { npc } = await r.json();\n  if (!npc) { content.innerHTML = '<div class=\"empty\">NPC 不存在</div>'; return; }\n  const scope = addScopeSearch('🔍 在当前 NPC 对话中搜索…');\n  content.innerHTML = '';\n  content.appendChild(scope);\n  const sections = [];\n  const headCard = document.createElement('div');\n  headCard.className = 'card';\n  headCard.innerHTML = `<h2>👥 ${esc(npc.name)} <span class=\"badge\">NPC</span></h2>\n    <div class=\"meta\">对话数: ${npc.dialogueCount}</div>\n    <p>${esc(npc.note || '')}</p>`;\n  content.appendChild(headCard);\n  const sec = makeSection('💬 对话', npc.dialogues.map(d => ({\n    raw: d.text,\n    html: `<div class=\"line\"><span class=\"speaker\">${esc(d.speaker)}</span>${esc(d.text)}<span class=\"src\">组:${d.groupId} · id:${d.id}</span></div>`,\n  })));\n  content.appendChild(sec.el); sections.push(sec);\n  currentView = { kind: 'npc', npcName: name, sections };\n}\n// ---- 剧情角色（本人台词）----\nasync function openTimelineNpc(name) {\n  setActive('tlnpc', name);\n  const r = await fetch(`/api/timeline-npc?name=${encodeURIComponent(name)}`);\n  const { entry } = await r.json();\n  if (!entry) { content.innerHTML = '<div class=\"empty\">角色不存在</div>'; return; }\n  const scope = addScopeSearch('🔍 在当前角色文本中搜索…');\n  content.innerHTML = '';\n  content.appendChild(scope);\n  const sections = [];\n  // 自机角色附加档案\n  if (entry.isSelf) {\n    const role = (index.roles || []).find(x => x.name === name);\n    if (role) {\n      const headCard = document.createElement('div');\n      headCard.className = 'card';\n      headCard.innerHTML = `<h2>${esc(role.name)} <span class=\"badge\">${esc(role.type || '')}</span> <span class=\"badge\">${esc(role.code)}</span></h2>\n        <div class=\"meta\">gunId: ${role.gunId} · 本人台词 ${entry.lineCount} 条</div>\n        <p><b>简介：</b>${esc(role.introduce || '无')}</p>\n        <p><b>开场台词：</b>${esc(role.dialogue || '无')}</p>`;\n      content.appendChild(headCard);\n    }\n  } else {\n    const headCard = document.createElement('div');\n    headCard.className = 'card';\n    headCard.innerHTML = `<h2>📜 ${esc(entry.name)} <span class=\"badge\">剧情角色</span></h2>\n      <div class=\"meta\">本人台词 ${entry.lineCount} 条</div>\n      <p>来自确定性说话人标注（DialoguePage 对话组 / 3D 演出）</p>`;\n    content.appendChild(headCard);\n  }\n  const sec = makeSection('💬 本人台词', entry.lines.map(l => ({\n    raw: l.text,\n    html: `<div class=\"line\"><span class=\"speaker\">🗣</span>${esc(l.text)}<span class=\"src\">${l.src} · id:${l.id}</span></div>`,\n  })));\n  content.appendChild(sec.el); sections.push(sec);\n  currentView = { kind: 'tlnpc', npcName: name, sections };\n}\n// ---- 活动剧情角色（Utage 剧本说话人台词） ----\nasync function openActivityNpc(name) {\n  setActive('actnpc', name);\n  const r = await fetch(`/api/activity-npc?name=${encodeURIComponent(name)}`);\n  const { entry } = await r.json();\n  if (!entry) { content.innerHTML = '<div class=\"empty\">角色不存在</div>'; return; }\n  const scope = addScopeSearch('🔍 在当前角色文本中搜索…');\n  content.innerHTML = '';\n  content.appendChild(scope);\n  const sections = [];\n  const headCard = document.createElement('div');\n  headCard.className = 'card';\n  headCard.innerHTML = `<h2>🎭 ${esc(entry.name)} <span class=\"badge\">${entry.isSelf ? '自机' : '剧情角色'}</span></h2>\n    <div class=\"meta\">活动剧情（ChapterA22）本人台词 ${entry.lineCount} 条</div>\n    <p>来源：Utage 剧本说话人标注（活动\"双摆推演\"周边剧情）</p>`;\n  content.appendChild(headCard);\n  // 按场景分组展示\n  const byScene = {};\n  for (const l of entry.lines) { (byScene[l.scene] = byScene[l.scene] || []).push(l); }\n  for (const [scene, lines] of Object.entries(byScene)) {\n    const sec = makeSection(`📽 ${scene}（${lines.length} 条）`, lines.map(l => ({\n      raw: l.text,\n      html: `<div class=\"line\"><span class=\"speaker\">${esc(l.speaker)}</span>${esc(l.text)}<span class=\"src\">活动剧本 · id:${l.id}</span></div>`,\n    })));\n    content.appendChild(sec.el); sections.push(sec);\n  }\n  currentView = { kind: 'actnpc', npcName: name, sections };\n}\n// ---- 主线追加区明文说话人 ----\nasync function openMainSpeaker(name) {\n  setActive('mspk', name);\n  const r = await fetch(`/api/main-speaker?name=${encodeURIComponent(name)}`);\n  const { entry } = await r.json();\n  if (!entry) { content.innerHTML = '<div class=\"empty\">说话人不存在</div>'; return; }\n  const scope = addScopeSearch('🔍 在当前说话人文本中搜索…');\n  content.innerHTML = '';\n  content.appendChild(scope);\n  const sections = [];\n  const headCard = document.createElement('div');\n  headCard.className = 'card';\n  headCard.innerHTML = `<h2>📖 ${esc(entry.name)} <span class=\"badge\">主线·明文说话人</span></h2>\n    <div class=\"meta\">出现章节：${entry.chapters.map(c => esc(c)).join(', ')}</div>\n    <p>来源：主线场景 bundle 追加区（明文说话人标注）· 台词字段加密中，当前仅明文文本 ID 可关联（${entry.lines.length} 条）</p>`;\n  content.appendChild(headCard);\n  if (entry.lines.length) {\n    const sec = makeSection('💬 已关联台词', entry.lines.map(l => ({\n      raw: l.text,\n      html: `<div class=\"line\"><span class=\"speaker\">${esc(l.speaker)}</span>${esc(l.text)}<span class=\"src\">章:${l.chapter} 场景${l.scene} · id:${l.text_id}</span></div>`,\n    })));\n    content.appendChild(sec.el); sections.push(sec);\n  } else {\n    content.appendChild(makeSection('💬 台词', [{ raw: '', html: '<div class=\"empty\">该说话人的台词文本仍加密（仅确认其在该章节出场）</div>' }]).el);\n  }\n  currentView = { kind: 'mspk', npcName: name, sections };\n}\n// ---- 主线台词库（明文文本 ID → AvgContent 台词） ----\nasync function openMainLines() {\n  setActive('mainlines', '');\n  const r = await fetch('/api/main-lines');\n  const { data } = await r.json();\n  if (!data) { content.innerHTML = '<div class=\"empty\">台词库不存在</div>'; return; }\n  const scope = addScopeSearch('🔍 在主线台词库中搜索…');\n  content.innerHTML = '';\n  content.appendChild(scope);\n  const sections = [];\n  const headCard = document.createElement('div');\n  headCard.className = 'card';\n  headCard.innerHTML = `<h2>💬 主线台词库（明文 ID）<span class=\"badge\">追加区逆向</span></h2>\n    <div class=\"meta\">共 ${data.total} 条（${data.speaker_count} 个说话人分组）</div>\n    <p>来源：主线场景 bundle 追加区 · 台词字段 = 明文文本 ID 引用 → AvgContent 台词表（已破译台词字段格式）· 说话人为静态关联，部分待确认</p>`;\n  content.appendChild(headCard);\n  const speakers = Object.entries(data.speakers).sort((a, b) => b[1].length - a[1].length);\n  for (const [sp, lines] of speakers) {\n    const sec = makeSection(`${sp}（${lines.length}）`, lines.map(l => ({\n      raw: l.text,\n      html: `<div class=\"line\"><span class=\"speaker\">${esc(l.speaker)}</span>${esc(l.text)}<span class=\"src\">${l.bundle} @${l.offset}</span></div>`,\n    })));\n    content.appendChild(sec.el); sections.push(sec);\n  }\n  currentView = { kind: 'mainlines', sections };\n}\n// ---- 主线全量提取（明文台词 + 编码命令统计） ----\nasync function openMainExtract() {\n  setActive('mainextract', '');\n  const r = await fetch('/api/main-extract');\n  const { data } = await r.json();\n  if (!data) { content.innerHTML = '<div class=\"empty\">数据不存在</div>'; return; }\n  const scope = addScopeSearch('🔍 在提取结果中搜索…');\n  content.innerHTML = '';\n  content.appendChild(scope);\n  const sections = [];\n  const headCard = document.createElement('div');\n  headCard.className = 'card';\n  headCard.innerHTML = `<h2>📊 主线全量提取 <span class=\"badge\">追加区逆向</span></h2>\n    <div class=\"meta\">明文台词 ${data.plain_format_lines} 条（${data.plain_speakers} 说话人）· 编码命令 ${data.encoded_format_commands} 个（${data.encoded_speakers} 说话人）</div>\n    <p>明文格式：台词 = 文本 ID → AvgContent 台词表（已解码）<br>编码格式：说话人显示名已提取，台词文本为 GF2 私有编码（未解码）</p>`;\n  content.appendChild(headCard);\n  // 明文说话人台词\n  const plainSec = makeSection('💬 明文台词（已解码）', Object.entries(data.plain_lines_by_speaker || {}).map(([sp, lines]) => ({\n    raw: sp,\n    html: `<div class=\"sub-sec\">${esc(sp)}（${lines.length}）</div>` + lines.slice(0, 20).map(l => `<div class=\"line\"><span class=\"speaker\">${esc(sp)}</span>${esc(l.text)}<span class=\"src\">id:${l.text_id}</span></div>`).join(''),\n  })));\n  content.appendChild(plainSec.el); sections.push(plainSec);\n  // 编码说话人\n  const encSec = makeSection('🔒 编码命令说话人（台词未解码）', Object.entries(data.encoded_commands_by_speaker || {}).map(([sp, cmds]) => ({\n    raw: sp,\n    html: `<div class=\"line\"><span class=\"speaker\">${esc(sp)}</span>${cmds.length} 个命令 · 首命令编码段 ${cmds[0].enc_len}B<span class=\"src\">${cmds.map(c => c.bundle).slice(0, 3).join(', ')}…</span></div>`,\n  })));\n  content.appendChild(encSec.el); sections.push(encSec);\n  currentView = { kind: 'mainextract', sections };\n}\n// ---- 全剧本台词（anime-shooting-cn 解包的 1979 个 Utage 剧本） ----\nasync function openBooksSpeaker(name) {\n  setActive('bookspk', name);\n  const r = await fetch(`/api/books-speaker?name=${encodeURIComponent(name)}`);\n  const { entry } = await r.json();\n  if (!entry) { content.innerHTML = '<div class=\"empty\">说话人不存在</div>'; return; }\n  const scope = addScopeSearch('🔍 在当前说话人剧本台词中搜索…');\n  content.innerHTML = '';\n  content.appendChild(scope);\n  const sections = [];\n  const headCard = document.createElement('div');\n  headCard.className = 'card';\n  headCard.innerHTML = `<h2>📚 ${esc(entry.name)} <span class=\"badge\">全剧本台词</span></h2>\n    <div class=\"meta\">${entry.lines.length} 条 · 来源：anime-shooting-cn 仓库解包的 Utage 剧本（1979 个 .book.json）</div>\n    <p>说话人来自剧本 Text 命令（Arg2 显示名）· 台词 = 文本 ID → AvgContent 台词表</p>`;\n  content.appendChild(headCard);\n  // 按剧本分组\n  const byBook = {};\n  for (const l of entry.lines) (byBook[l.book] = byBook[l.book] || []).push(l);\n  for (const [book, lines] of Object.entries(byBook)) {\n    const sec = makeSection(`📽 ${book}（${lines.length}）`, lines.slice(0, 100).map(l => ({\n      raw: l.text,\n      html: `<div class=\"line\"><span class=\"speaker\">${esc(l.speaker)}</span>${esc(l.text)}<span class=\"src\">${l.book} · id:${l.text_id}</span></div>`,\n    })));\n    content.appendChild(sec.el); sections.push(sec);\n  }\n  currentView = { kind: 'bookspk', npcName: name, sections };\n}\n// ---- 新章剧情全文（2025.8 后，本地 AvgContent 新 tid） ----\nasync function openNewChapters() {\n  setActive('newchapters', '');\n  const scope = addScopeSearch('🔍 在新章全文搜索（如：奇洛薇格）…');\n  content.innerHTML = '';\n  content.appendChild(scope);\n  const sections = [];\n  const headCard = document.createElement('div');\n  headCard.className = 'card';\n  headCard.innerHTML = `<h2>📖 新章剧情全文 <span class=\"badge\">2025.8 后</span></h2>\n    <div class=\"meta\">${(index.newChapterTotal || 0).toLocaleString()} 条 · 来源：本地 AvgContent 台词表（版本 3.0.3531）</div>\n    <p>仓库（2025-08 停更）未覆盖的内容：主线第 16-24 章、活动 24-32、特别章 99。tid 方案 = 类型|章(2位)|书(3位)|行(3位)，点击章节加载台词。<br>⚠️ 本视图按 tid 全量收录台词文本；说话人归属仅当追加区明文行可验证时给出（见 🎙 分组）。</p>`;\n  content.appendChild(headCard);\n  // 范围搜索框联动：输入时调新章搜索 API\n  scope.querySelector('input').addEventListener('input', () => {\n    clearTimeout(scopeTimer);\n    const q = scope.querySelector('input').value.trim();\n    if (!q) return;\n    scopeTimer = setTimeout(async () => {\n      const rr = await fetch(`/api/new-chapter-search?q=${encodeURIComponent(q)}&max=300`);\n      const d = await rr.json();\n      const box = document.createElement('div');\n      box.innerHTML = `<div class=\"card\"><h2>🔍 新章搜索: ${d.total.toLocaleString()} 条${d.truncated ? '（截断300）' : ''}</h2></div>` +\n        d.results.map(x => `<div class=\"search-hit\"><span class=\"id\">#${x.tid}</span>${esc(x.text)}</div>`).join('');\n      sections.forEach(s => s.el.style.display = 'none');\n      const old = content.querySelector('.search-result-box');\n      if (old) old.remove();\n      box.className = 'search-result-box';\n      content.appendChild(box);\n    }, 300);\n  });\n  const chs = index.newChapters || [];\n  for (const c of chs) {\n    const sec = makeSection(`📽 ${c.type} 第${c.chapter}章（${c.count}）`, []);\n    const head = sec.el.querySelector('h2');\n    head.style.cursor = 'pointer';\n    head.title = '点击加载该章台词';\n    let loaded = false;\n    head.addEventListener('click', async () => {\n      if (loaded) return;\n      loaded = true;\n      const rr = await fetch(`/api/new-chapter?type=${encodeURIComponent(c.type)}&ch=${c.chapter}`);\n      const d = await rr.json();\n      const books = {};\n      for (const x of d.rows) (books[x.book] = books[x.book] || []).push(x);\n      sec.bodyEl.innerHTML = Object.entries(books).map(([bk, rows]) =>\n        `<div class=\"sub-sec\">📖 ${c.type}第${c.chapter}章·第${bk}书（${rows.length}）</div>` +\n        rows.map(x => `<div class=\"line\"><span class=\"speaker\">${esc(c.type)}${c.chapter}-${bk}-${x.line}</span>${esc(x.text)}<span class=\"src\">${x.tid}</span></div>`).join('')).join('');\n      sec.countEl.textContent = d.total;\n    });\n    content.appendChild(sec.el); sections.push(sec);\n  }\n  currentView = { kind: 'newchapters', sections };\n}\n// ---- 新章说话人台词（追加区明文/标记行 + 邻近角色命令） ----\nasync function openNewSpeaker(name) {\n  setActive('newspk', name);\n  const r = await fetch(`/api/new-speaker?name=${encodeURIComponent(name)}`);\n  const { entry } = await r.json();\n  if (!entry) { content.innerHTML = '<div class=\"empty\">说话人不存在</div>'; return; }\n  const scope = addScopeSearch('🔍 在当前说话人新章台词中搜索…');\n  content.innerHTML = '';\n  content.appendChild(scope);\n  const sections = [];\n  const headCard = document.createElement('div');\n  headCard.className = 'card';\n  headCard.innerHTML = `<h2>🎙 ${esc(entry.name)} <span class=\"badge\">新章说话人</span></h2>\n    <div class=\"meta\">${entry.lines.length} 条 · 来源：本地场景 bundle 追加区（明文/标记 tid，验证 AvgContent）</div>\n    <p>2025.8 后新内容中已确定说话人的台词；行号=书内行，tid 可直接验证。</p>`;\n  content.appendChild(headCard);\n  const byCh = {};\n  for (const l of entry.lines) (byCh[l.chapter] = byCh[l.chapter] || []).push(l);\n  for (const [ch, lines] of Object.entries(byCh).sort((a, b) => a[0] - b[0])) {\n    const sec = makeSection(`📽 ${entry.name} · 第${ch}章（${lines.length}）`, lines.map(l => ({\n      raw: l.text,\n      html: `<div class=\"line\"><span class=\"speaker\">${esc(l.sp)}</span>${esc(l.text)}<span class=\"src\">${l.type}${ch}-${l.book}-${l.line} · ${l.tid}</span></div>`,\n    })));\n    content.appendChild(sec.el); sections.push(sec);\n  }\n  currentView = { kind: 'newspk', npcName: name, sections };\n}\n// ---- 全文搜索 ----\nlet searchTimer = null;\nsearchBox.addEventListener('input', () => {\n  clearTimeout(searchTimer);\n  const q = searchBox.value.trim();\n  if (q.length < 2) { renderSidebar(); return; }\n  searchTimer = setTimeout(() => doSearch(q), 300);\n});\nasync function doSearch(q) {\n  const r = await fetch(`/api/search?q=${encodeURIComponent(q)}&max=500`);\n  const data = await r.json();\n  if (!data.results) { content.innerHTML = '<div class=\"empty\">搜索失败</div>'; return; }\n  const re = new RegExp(q.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&'), 'g');\n  const hi = s => esc(s).replace(re, m => `<mark>${m}</mark>`);\n  currentView = null;\n  content.innerHTML = `<div class=\"card\"><h2>🔍 搜索结果: ${data.total.toLocaleString()} 条${data.truncated ? '（已截断，仅显示前 500）' : ''}</h2></div>` +\n    data.results.map(x => `<div class=\"search-hit\"><span class=\"id\">#${x.Id}</span>${hi(x.Content)}</div>`).join('');\n}\n// ---- 工具 ----\nfunction highlight(html, q) {\n  const re = new RegExp(q.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&'), 'g');\n  // 只对文本部分高亮（简单起见直接处理，会略伤 HTML 属性但可接受）\n  return html.replace(/>([^<]*)</g, (m, txt) => '>' + txt.replace(re, mm => `<mark>${mm}</mark>`) + '<');\n}\nfunction esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\"/g, '&quot;'); }\nfunction setActive(kind, id) {\n  document.querySelectorAll('#sideGroups .item').forEach(el => el.classList.remove('active'));\n  const sel = kind === 'role' ? `[data-kind=\"role\"][data-id=\"${id}\"]`\n    : kind === 'tlnpc' ? `[data-kind=\"tlnpc\"][data-name=\"${esc(id)}\"]`\n    : kind === 'actnpc' ? `[data-kind=\"actnpc\"][data-name=\"${esc(id)}\"]`\n    : kind === 'mspk' ? `[data-kind=\"mspk\"][data-name=\"${esc(id)}\"]`\n    : kind === 'bookspk' ? `[data-kind=\"bookspk\"][data-name=\"${esc(id)}\"]`\n    : kind === 'newspk' ? `[data-kind=\"newspk\"][data-name=\"${esc(id)}\"]`\n    : `[data-kind=\"npc\"][data-name=\"${esc(id)}\"]`;\n  const el = document.querySelector(sel);\n  if (el) el.classList.add('active');\n}\nroleFilter.addEventListener('input', renderSidebar);\nloadIndex();\n</script>\n</body>\n</html>\n";
const EMBEDDED_PLAYER_HTML = "<!DOCTYPE html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"UTF-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n<title>GF2 追放 · 剧情播放器</title>\n<style>\n  :root {\n    --bg: #0f1220; --panel: #1a1e33; --panel2: #232946;\n    --text: #e8eaf6; --dim: #9aa3c7; --accent: #f0af14;\n    --line: #2c3352; --hover: #2b3154;\n  }\n  * { margin: 0; padding: 0; box-sizing: border-box; }\n  body { font-family: \"Microsoft YaHei\", \"PingFang SC\", sans-serif; background: var(--bg); color: var(--text); overflow: hidden; height: 100vh; }\n  #stage {\n    position: relative; width: 100%; height: 100%;\n    background: linear-gradient(180deg, #1a1e33 0%, #0f1220 100%);\n    overflow: hidden;\n  }\n  #bgLayer {\n    position: absolute; inset: 0;\n    background-size: cover; background-position: center;\n    transition: background-image .8s ease;\n  }\n  #bgLayer::after {\n    content: ''; position: absolute; inset: 0;\n    background: linear-gradient(180deg, rgba(15,18,32,0) 55%, rgba(15,18,32,.85) 100%);\n  }\n  .charLayer {\n    position: absolute; bottom: 22%;\n    height: 72%;\n    transition: left .6s ease, opacity .5s ease, transform .5s ease;\n    filter: drop-shadow(0 8px 24px rgba(0,0,0,.5));\n  }\n  .charLayer.left { left: 12%; }\n  .charLayer.right { left: 52%; }\n  .charLayer.center { left: 32%; }\n  .charLayer img { height: 100%; object-fit: contain; }\n  .charLayer.enter { animation: slideIn .6s ease; }\n  .charLayer.exit { opacity: 0; transform: translateX(60px); }\n  @keyframes slideIn { from { opacity: 0; transform: translateX(-60px); } to { opacity: 1; transform: none; } }\n  #dialogBox {\n    position: absolute; left: 4%; right: 4%; bottom: 12%;\n    background: rgba(15,18,32,.92); border: 1px solid var(--line);\n    border-radius: 12px; padding: 18px 24px; min-height: 150px;\n    box-shadow: 0 4px 24px rgba(0,0,0,.5);\n  }\n  #speakerName {\n    color: var(--accent); font-size: 17px; font-weight: bold; margin-bottom: 8px;\n  }\n  #dialogText {\n    font-size: 16px; line-height: 1.8; min-height: 60px;\n  }\n  #dialogText .typing { border-right: 2px solid var(--accent); animation: blink .8s step-end infinite; }\n  @keyframes blink { 50% { border-color: transparent; } }\n  #controls {\n    position: absolute; left: 4%; right: 4%; bottom: 3%;\n    display: flex; align-items: center; gap: 10px;\n    background: rgba(15,18,32,.9); border: 1px solid var(--line);\n    border-radius: 10px; padding: 8px 14px; flex-wrap: wrap;\n  }\n  .cbtn {\n    background: var(--panel2); border: 1px solid var(--line); color: var(--text);\n    border-radius: 8px; padding: 6px 12px; cursor: pointer; font-size: 13px;\n    display: flex; align-items: center; gap: 6px; transition: all .15s;\n  }\n  .cbtn:hover { background: var(--hover); border-color: var(--accent); }\n  .cbtn.active { background: var(--accent); color: #1a1e33; border-color: var(--accent); font-weight: bold; }\n  .cbtn svg { width: 15px; height: 15px; }\n  #progress { flex: 1; height: 4px; background: var(--panel2); border-radius: 2px; position: relative; }\n  #progressFill { height: 100%; width: 0%; background: var(--accent); border-radius: 2px; transition: width .3s; }\n  #progressLabel { font-size: 12px; color: var(--dim); min-width: 70px; text-align: right; }\n  #historyPanel {\n    position: absolute; inset: 0; background: rgba(15,18,32,.97);\n    overflow-y: auto; padding: 30px; display: none; z-index: 10;\n  }\n  #historyPanel.open { display: block; }\n  #historyPanel h2 { color: var(--accent); margin-bottom: 20px; }\n  .hitem { padding: 8px 0; border-bottom: 1px solid var(--line); font-size: 14px; line-height: 1.7; }\n  .hitem .hs { color: var(--accent); font-weight: bold; margin-right: 10px; }\n  .hitem .ht { color: var(--dim); }\n  #sceneTitle {\n    position: absolute; top: 4%; left: 50%; transform: translateX(-50%);\n    background: rgba(15,18,32,.7); border: 1px solid var(--line); border-radius: 20px;\n    padding: 6px 20px; font-size: 13px; color: var(--dim); z-index: 5;\n  }\n  body.ui-hidden #controls { display: none; }\n  body.ui-hidden #dialogBox { display: none; }\n  body.ui-hidden #sceneTitle { display: none; }\n  body.ui-hidden #historyPanel { display: none !important; }\n  ::-webkit-scrollbar { width: 8px; }\n  ::-webkit-scrollbar-thumb { background: var(--line); border-radius: 4px; }\n</style>\n</head>\n<body>\n<div id=\"stage\">\n  <div id=\"sceneTitle\">第一章·双摆推演</div>\n  <div id=\"bgLayer\"></div>\n  <div id=\"chars\"></div>\n  <div id=\"dialogBox\">\n    <div id=\"speakerName\"></div>\n    <div id=\"dialogText\"></div>\n  </div>\n  <div id=\"controls\">\n    <button class=\"cbtn\" id=\"btnHistory\" title=\"历史记录\">\n      <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><polyline points=\"12 7 12 12 15 14\"/></svg>历史\n    </button>\n    <button class=\"cbtn\" id=\"btnHide\" title=\"隐藏UI\">\n      <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><path d=\"M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/></svg>隐藏\n    </button>\n    <button class=\"cbtn\" id=\"btnAuto\" title=\"自动播放\">\n      <svg viewBox=\"0 0 24 24\" fill=\"currentColor\"><path d=\"M8 5v14l11-7z\"/></svg>自动\n    </button>\n    <button class=\"cbtn\" id=\"btnSpeed\" title=\"快进倍速\">快进 x1</button>\n    <button class=\"cbtn\" id=\"btnSkipLine\" title=\"跳至下一句\">\n      <svg viewBox=\"0 0 24 24\" fill=\"currentColor\"><path d=\"M4 18l8.5-6L4 6v12z\"/><path d=\"M13 6v12l8.5-6L13 6z\"/></svg>下一句\n    </button>\n    <button class=\"cbtn\" id=\"btnSkipAll\" title=\"全部跳过\">\n      <svg viewBox=\"0 0 24 24\" fill=\"currentColor\"><path d=\"M6 18l8.5-6L6 6v12z\"/><path d=\"M14 6v12l8.5-6L14 6z\"/></svg>跳过\n    </button>\n    <div id=\"progress\"><div id=\"progressFill\"></div></div>\n    <span id=\"progressLabel\">0 / 0</span>\n  </div>\n</div>\n<div id=\"historyPanel\">\n  <h2>📜 历史记录</h2>\n  <div id=\"historyList\"></div>\n</div>\n\n<script>\n// ===== 播放器核心 =====\nconst $ = s => document.querySelector(s);\nconst stage = $('#stage'), bgLayer = $('#bgLayer'), charsEl = $('#chars');\nconst speakerEl = $('#speakerName'), textEl = $('#dialogText');\nconst progressFill = $('#progressFill'), progressLabel = $('#progressLabel');\nconst historyPanel = $('#historyPanel'), historyList = $('#historyList');\n\nlet script = [];       // 台词数组\nlet idx = 0;           // 当前句\nlet autoMode = false;\nlet speed = 1;\nlet typingTimer = null;\nlet history = [];\n\n// ===== 数据加载 =====\nasync function loadScript() {\n  try {\n    const r = await fetch('/api/player/script');\n    const data = await r.json();\n    script = data.lines || [];\n    scriptAvatars = data.avatars || {};\n    if (!script.length) throw new Error('剧本为空');\n    // 初始化场景\n    if (data.background) bgLayer.style.backgroundImage = `url(${data.background})`;\n    $('#sceneTitle').textContent = data.title || '第一章·双摆推演';\n    playLine(0);\n  } catch (e) {\n    textEl.textContent = '加载失败: ' + e.message;\n  }\n}\n\n// ===== 台词播放 =====\nfunction playLine(i) {\n  if (i < 0 || i >= script.length) return;\n  idx = i;\n  const line = script[i];\n  // 说话人\n  speakerEl.textContent = line.speaker || '';\n  // 打字机效果\n  typeText(line.text || '');\n  // 立绘更新（按台词指定）\n  updateChars(line);\n  // 进度\n  progressFill.style.width = ((i + 1) / script.length * 100) + '%';\n  progressLabel.textContent = (i + 1) + ' / ' + script.length;\n  // 记录历史\n  history.push({ speaker: line.speaker || '旁白', text: line.text || '' });\n  // 语音（懒加载）\n  playVoice(line);\n  // 自动模式定时\n  if (autoMode) scheduleAuto();\n}\n\nfunction typeText(full) {\n  clearInterval(typingTimer);\n  textEl.textContent = '';\n  let pos = 0;\n  const step = Math.max(1, Math.floor(speed));\n  typingTimer = setInterval(() => {\n    pos += step;\n    textEl.textContent = full.slice(0, pos) + '▍';\n    if (pos >= full.length) {\n      clearInterval(typingTimer);\n      textEl.textContent = full;\n    }\n  }, 30 / speed);\n}\n\nfunction scheduleAuto() {\n  clearTimeout(window.__autoTimer);\n  window.__autoTimer = setTimeout(() => {\n    if (idx < script.length - 1) playLine(idx + 1);\n    else stopAuto();\n  }, 2500 / speed);\n}\n\n// ===== 立绘 =====\nlet scriptAvatars = {}; // 从剧本数据加载的立绘映射\nfunction updateChars(line) {\n  const name = line.speaker || '';\n  const prevName = window.__lastSpeaker;\n  if (name && name !== prevName) {\n    charsEl.innerHTML = '';\n    if (name !== '指挥官' && name !== '旁白') {\n      // 尝试匹配立绘：Avatar_Whole_<角色>\n      const keys = Object.keys(scriptAvatars || {});\n      const matched = keys.find(k => k.includes(name) && k.includes('Whole'));\n      if (matched) {\n        const img = document.createElement('div');\n        img.className = 'charLayer center enter';\n        img.innerHTML = `<img src=\"${scriptAvatars[matched]}\" onerror=\"this.parentElement.style.display='none'\">`;\n        charsEl.appendChild(img);\n      }\n    }\n  }\n  window.__lastSpeaker = name;\n}\n\n// ===== 语音（懒加载：优先 BGE 音效，人声接口预留）=====\nlet currentAudio = null;\nfunction playVoice(line) {\n  if (currentAudio) { currentAudio.pause(); currentAudio = null; }\n  // 优先 BGE 音效（已提取），人声 voice 接口预留\n  const src = line.bge || line.voice;\n  if (src) {\n    const a = new Audio(src);\n    a.playbackRate = speed;\n    a.play().catch(() => {});\n    currentAudio = a;\n  }\n}\n\n// ===== 控制 =====\n$('#btnHistory').addEventListener('click', () => {\n  historyPanel.classList.toggle('open');\n  if (historyPanel.classList.contains('open')) {\n    historyList.innerHTML = history.map(h =>\n      `<div class=\"hitem\"><span class=\"hs\">${esc(h.speaker)}</span><span class=\"ht\">${esc(h.text)}</span></div>`\n    ).join('');\n    historyPanel.scrollTop = historyPanel.scrollHeight;\n  }\n});\n$('#btnHide').addEventListener('click', () => document.body.classList.toggle('ui-hidden'));\n$('#btnAuto').addEventListener('click', () => {\n  autoMode = !autoMode;\n  $('#btnAuto').classList.toggle('active', autoMode);\n  if (autoMode) scheduleAuto(); else clearTimeout(window.__autoTimer);\n});\n$('#btnSpeed').addEventListener('click', () => {\n  speed = speed >= 4 ? 1 : speed * 2;\n  $('#btnSpeed').textContent = '快进 x' + speed;\n});\n$('#btnSkipLine').addEventListener('click', () => {\n  if (idx < script.length - 1) playLine(idx + 1);\n});\n$('#btnSkipAll').addEventListener('click', () => {\n  playLine(script.length - 1);\n  stopAuto();\n});\nfunction stopAuto() { autoMode = false; $('#btnAuto').classList.remove('active'); }\n// 点击对话框 = 下一句\n$('#dialogBox').addEventListener('click', () => {\n  if (idx < script.length - 1) playLine(idx + 1);\n});\n// 点击舞台空白 = 切换 UI 隐藏（长按不方便，用双击）\nstage.addEventListener('dblclick', () => document.body.classList.toggle('ui-hidden'));\n\nfunction esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }\n\nloadScript();\n</script>\n</body>\n</html>\n";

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

module.exports = { startReader, buildPlayerScript, servePlayerVoice, servePlayerAvatar };
