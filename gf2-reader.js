// GF2 追放文本阅读器（本地 Web 服务，Node 无依赖）
// 用法: node gf2-reader.js [数据目录] [端口]
// 默认数据目录: 与脚本同目录（dsh_export），端口 5231
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync } = require('child_process');

const DATA_DIR = path.resolve(process.argv[2] || __dirname);
const PORT = parseInt(process.argv[3] || '5231', 10);

// ---------- 数据加载 ----------
const cache = {};
function loadJson(name) {
  if (cache[name]) return cache[name];
  const p = path.join(DATA_DIR, name);
  if (!fs.existsSync(p)) return null;
  const raw = fs.readFileSync(p, 'utf8');
  cache[name] = JSON.parse(raw);
  return cache[name];
}

// 角色索引（自机 + NPC）
function buildIndex() {
  const index = { roles: [], npcs: [], totalTexts: 0 };
  const roles = loadJson('角色档案_全.json');
  if (roles) index.roles = roles;

  const npcArchives = loadJson('NPC对话档案_DialoguePage.json');
  if (npcArchives) index.npcs = npcArchives;

  const all = loadJson('全量文本表_46万.json');
  if (all) index.totalTexts = all.length;
  return index;
}

// 全文搜索（线性扫描，带结果上限）
function searchTexts(query, maxResults) {
  const all = loadJson('全量文本表_46万.json');
  if (!all) return { error: '全量文本表未找到' };
  maxResults = maxResults || 200;
  const q = query.toLowerCase();
  const results = [];
  const re = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  for (const x of all) {
    if (!x.Content) continue;
    if (re.test(x.Content)) {
      results.push(x);
      if (results.length >= maxResults) break;
    }
  }
  return { total: results.length, truncated: results.length >= maxResults, results };
}

// ---------- HTTP ----------
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;

  // 静态资源 + API 路由
  if (pathname === '/' || pathname === '/index.html') {
    return sendFile(res, path.join(__dirname, 'reader_index.html'));
  }
  if (pathname.startsWith('/api/')) {
    return handleApi(res, pathname, url);
  }
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'not found' }));
});

function sendFile(res, file) {
  if (!fs.existsSync(file)) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('404 - reader_index.html not found');
    return;
  }
  const html = fs.readFileSync(file, 'utf8');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}

function sendJson(res, data) {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function handleApi(res, pathname, url) {
  const idx = buildIndex();
  if (pathname === '/api/index') {
    return sendJson(res, idx);
  }
  if (pathname === '/api/search') {
    const q = url.searchParams.get('q') || '';
    return sendJson(res, searchTexts(q, parseInt(url.searchParams.get('max') || '200', 10)));
  }
  if (pathname === '/api/role') {
    const gunId = url.searchParams.get('id');
    const role = idx.roles.find(r => r.gunId === gunId);
    if (!role) return sendJson(res, { error: 'role not found: ' + gunId });
    // 附带时间线
    const tl = loadJson('角色剧情时间线_全.json');
    const timeline = tl ? tl.find(t => t.gunId === gunId) : null;
    return sendJson(res, { role, timeline });
  }
  if (pathname === '/api/npc') {
    const name = url.searchParams.get('name');
    const npc = idx.npcs.find(n => n.name === name);
    if (!npc) return sendJson(res, { error: 'npc not found: ' + name });
    return sendJson(res, { npc });
  }
  if (pathname === '/api/dialogue') {
    // 对话组浏览
    const groupId = url.searchParams.get('gid');
    const npc = loadJson('NPC对话档案_DialoguePage.json');
    const lines = npc ? npc.flatMap(n => n.dialogues).filter(d => String(d.groupId) === groupId) : [];
    return sendJson(res, { groupId, lines });
  }
  if (pathname === '/api/story') {
    // 剧情组织（AvgData + AvgPlot）
    const avgData = loadJson('剧情组织_AvgData.json');
    const avgPlot = loadJson('剧情计划_AvgPlot.json');
    return sendJson(res, { chapters: avgData, plots: avgPlot });
  }
  sendJson(res, { error: 'unknown api: ' + pathname });
}

// ---------- 启动 ----------
server.listen(PORT, () => {
  console.log('==============================================');
  console.log(' GF2 追放 文本阅读器');
  console.log('----------------------------------------------');
  console.log(' 数据目录: ' + DATA_DIR);
  console.log(' 访问地址: http://127.0.0.1:' + PORT);
  console.log(' 按 Ctrl+C 退出');
  console.log('==============================================');
  // 自动打开浏览器
  try {
    execSync('start http://127.0.0.1:' + PORT, { stdio: 'ignore', shell: 'cmd.exe' });
  } catch (e) { /* 忽略 */ }
});
