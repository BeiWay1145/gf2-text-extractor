'use strict';

/**
 * Web 前端：只读的本地语料浏览器。
 *
 * 设计约束（改之前先读）：
 *   1. 零依赖，只用 node 内置 http / fs / path / url。
 *   2. 51.8 万条文本表只留在服务端；前端永远只拿到当页结果。
 *   3. 只读：没有任何写接口。唯一读文件的接口 /api/file 走产物目录白名单，
 *      路径参数一律先 resolve 再比对前缀，目录穿越直接 403。
 *   4. 默认端口 5231；不传 --stay 时 server.unref()，打印 URL 后进程正常退出。
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const data = require('./data');

const DEFAULT_PORT = 5231;
const PORT_TRIES = 12;
const APP_HTML = path.join(__dirname, 'app.html');

/** 目录里有 Table/ 才算游戏数据目录 */
function hasTables(dir) {
  try {
    return fs.existsSync(path.join(dir, 'Table'));
  } catch (err) {
    return false;
  }
}

/**
 * 没给 --data 时，从产物目录反推游戏数据目录。
 * 产物通常落在 <GF2_Exilium_Data>/gf2_export，真正有 Table 的是
 * <GF2_Exilium_Data>/LocalCache/Data，所以从产物目录往上逐层找这几种形状。
 */
function guessDataDir(outDir) {
  if (!outDir) return null;
  let dir = path.resolve(outDir);
  for (let i = 0; i < 5; i += 1) {
    const shapes = [
      dir,
      path.join(dir, 'LocalCache', 'Data'),
      path.join(dir, 'GF2_Exilium_Data', 'LocalCache', 'Data'),
      path.join(dir, 'GF2 Game', 'GF2_Exilium_Data', 'LocalCache', 'Data'),
    ];
    for (const s of shapes) {
      if (hasTables(s)) return s;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/** 解析 --out / --port / --stay 等参数后组装出的运行配置 */
function normalizeOptions(opts) {
  const o = opts || {};
  const outDir = o.out ? data.resolveOutDir(o.out) : null;
  let dataDir = o.data ? path.resolve(o.data) : null;

  // 没给 --data 时，尝试从产物目录反推游戏数据目录
  if (!dataDir || !hasTables(dataDir)) {
    const guess = guessDataDir(outDir);
    if (guess) dataDir = guess;
  }
  if (!dataDir || !hasTables(dataDir)) {
    try {
      const { findDataDir } = require('../find-data');
      const found = findDataDir(process.cwd());
      if (found) dataDir = found;
    } catch (e) { /* 找不到就只浏览产物 */ }
  }
  if (dataDir && !hasTables(dataDir)) dataDir = null;

  const port = Number.isInteger(o.port) && o.port > 0 ? o.port : DEFAULT_PORT;
  // out 保留用户原始入参，outDir 是解析后的绝对路径；守护进程走 out 这一份
  return { out: o.out || null, outDir, dataDir, lang: o.lang || 'Cn', port, stay: !!o.stay };
}

/** 读一次 HTML 常驻内存（46KB，改动后重启即生效） */
let htmlCache = null;
function readHtml() {
  if (htmlCache == null) htmlCache = fs.readFileSync(APP_HTML, 'utf8');
  return htmlCache;
}

function sendJson(res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function sendHtml(res, html) {
  const body = Buffer.from(html, 'utf8');
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function sendText(res, status, text) {
  const body = Buffer.from(text, 'utf8');
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length,
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

/**
 * /api/file 的唯一入口：只允许产物目录里的已知 JSON。
 * 任何绝对路径、含 .. 的路径、或目录外的解析结果都按 403 拒绝（不回显具体路径细节）。
 */
function resolveArtifact(outDir, raw) {
  if (!raw) return { ok: false, status: 400, error: '缺少 path 参数' };
  if (typeof raw !== 'string') return { ok: false, status: 400, error: 'path 参数不合法' };

  const wanted = raw.trim();
  if (!wanted) return { ok: false, status: 400, error: '缺少 path 参数' };
  if (wanted.includes('\0')) return { ok: false, status: 403, error: '非法路径' };
  if (path.isAbsolute(wanted) || /^[a-zA-Z]:[\\/]/.test(wanted)) {
    return { ok: false, status: 403, error: '不允许绝对路径' };
  }

  // 只接受「文件名」这一级，且必须在产物白名单里
  const base = path.basename(wanted);
  const allow = new Set();
  for (const list of Object.values(data.OUT_CANDIDATES)) for (const n of list) allow.add(n);
  if (base !== wanted || !allow.has(base)) {
    return { ok: false, status: 403, error: '只能读取产物目录内的已知文件' };
  }

  const root = path.resolve(outDir);
  const full = path.resolve(root, base);
  if (full !== path.join(root, base)) return { ok: false, status: 403, error: '非法路径' };
  if (full.slice(0, root.length + 1) !== root + path.sep) {
    return { ok: false, status: 403, error: '越界路径' };
  }
  if (!fs.existsSync(full)) return { ok: false, status: 404, error: '文件不存在' };
  return { ok: true, file: full };
}

function buildHandler(state) {
  const { model, outDir } = state;

  return function handler(req, res) {
    const url = new URL(req.url, 'http://127.0.0.1');
    const pathname = url.pathname || '/';
    const method = req.method || 'GET';

    if (method !== 'GET' && method !== 'HEAD') {
      sendJson(res, 405, { error: '只读服务，仅支持 GET' });
      return;
    }

    try {
      if (!pathname.startsWith('/api/')) {
        // 前端是 hash 路由：所有非 API 路径都回同一份 HTML
        sendHtml(res, readHtml());
        return;
      }

      const seg = pathname.slice('/api/'.length);
      const parts = seg.split('/').filter(Boolean);
      const name = parts[0] || '';
      // 畸形百分号编码（如 %ZZ）会让 decodeURIComponent 抛错；那是客户端输入问题，回 400 而不是 500
      let arg = '';
      if (parts.length > 1) {
        try {
          arg = decodeURIComponent(parts.slice(1).join('/'));
        } catch (err) {
          sendJson(res, 400, { error: '路径参数编码不合法' });
          return;
        }
      }

      switch (name) {
        case 'roles': {
          const items = data.listRoles(model);
          sendJson(res, 200, { total: items.length, items });
          return;
        }
        case 'npcs': {
          const items = data.listNpcs(model);
          sendJson(res, 200, { total: items.length, items });
          return;
        }
        case 'role': {
          if (!arg) { sendJson(res, 400, { error: '缺少 gunId' }); return; }
          const one = data.getRole(model, arg);
          if (!one) { sendJson(res, 404, { error: '没有这个 gunId：' + arg }); return; }
          sendJson(res, 200, one);
          return;
        }
        case 'npc': {
          if (!arg) { sendJson(res, 400, { error: '缺少 NPC 名字' }); return; }
          const one = data.getNpc(model, arg);
          if (!one) { sendJson(res, 404, { error: '没有这个 NPC：' + arg }); return; }
          sendJson(res, 200, one);
          return;
        }
        case 'dialog': {
          if (!arg) { sendJson(res, 400, { error: '缺少对话页组号' }); return; }
          const one = data.getDialog(model, arg);
          if (!one) { sendJson(res, 404, { error: '没有这个对话页组：' + arg }); return; }
          sendJson(res, 200, one);
          return;
        }
        case 'doc': {
          if (!arg) { sendJson(res, 400, { error: '缺少段号' }); return; }
          const female = url.searchParams.get('female') === '1';
          const one = data.getDoc(model, arg, { female });
          if (!one) { sendJson(res, 404, { error: '没有这一段：' + arg }); return; }
          sendJson(res, 200, one);
          return;
        }
        case 'segments': {
          const page = toInt(url.searchParams.get('page'), 1);
          const size = toInt(url.searchParams.get('size'), 60);
          const out = data.listSegments(model, {
            q: url.searchParams.get('q') || '',
            series: url.searchParams.get('series') || '',
            page,
            size,
          });
          sendJson(res, 200, out);
          return;
        }
        case 'search': {
          const q = url.searchParams.get('q') || '';
          const page = toInt(url.searchParams.get('page'), 1);
          const size = toInt(url.searchParams.get('size'), 20);
          sendJson(res, 200, data.search(model, q, page, size));
          return;
        }
        case 'timeline': {
          const who = url.searchParams.get('name') || url.searchParams.get('gunId') || '';
          const t = who ? (model.timelineByGun.get(who) || model.timelineByName.get(who)) : null;
          if (!t) { sendJson(res, 404, { error: '没有这条时间线：' + who }); return; }
          sendJson(res, 200, t);
          return;
        }
        case 'stats': {
          sendJson(res, 200, data.stats(model));
          return;
        }
        case 'file': {
          const one = resolveArtifact(outDir, url.searchParams.get('path'));
          if (!one.ok) { sendJson(res, one.status, { error: one.error }); return; }
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          });
          fs.createReadStream(one.file).on('error', () => res.end()).pipe(res);
          return;
        }
        default:
          sendJson(res, 404, { error: '未知接口：' + pathname });
          return;
      }
    } catch (err) {
      sendJson(res, 500, { error: '服务端错误：' + (err && err.message ? err.message : String(err)) });
    }
  };
}

function toInt(v, dft) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : dft;
}

/**
 * 启动服务。返回 Promise<{url, port, server, model}>；
 * 不传 stay 时对 server 调 unref()，进程可以自然退出（URL 已经打印出去了）。
 */
function start(opts) {
  const cfg = normalizeOptions(opts);
  if (!cfg.outDir) {
    return Promise.reject(new Error('产物目录不存在：' + (opts && opts.out)));
  }

  const model = data.buildModel({ dataDir: cfg.dataDir, outDir: cfg.outDir, lang: cfg.lang });
  const handler = buildHandler({ model, outDir: cfg.outDir });

  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    let tries = 0;

    const listen = () => {
      server.once('error', (err) => {
        if (err && err.code === 'EADDRINUSE' && tries < PORT_TRIES) {
          tries += 1;
          server.listen(cfg.port + tries, '127.0.0.1');
          return;
        }
        reject(err);
      });
      server.listen(cfg.port + tries, '127.0.0.1');
    };

    server.once('listening', () => {
      const addr = server.address();
      const url = 'http://127.0.0.1:' + addr.port + '/';
      if (!cfg.stay) {
        if (typeof server.unref === 'function') server.unref();
      }
      resolve({ url, port: addr.port, server, model, config: cfg });
    });

    listen();
  });
}

/**
 * 不带 --stay 时，fork 一个 detached 守护进程来常驻提供服务。
 * 父进程读它 stdout 上的握手行（GF2_WEB_READY / GF2_WEB_FAIL）后就返回，
 * 这样「打印 URL 就退出」和「URL 之后还能用」两件事都不冲突。
 */
function spawnDaemon(cfg) {
  const { spawn } = require('child_process');
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, 'daemon.js')], {
      cwd: process.cwd(),
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: Object.assign({}, process.env, {
        GF2_WEB_CFG: JSON.stringify({
          out: cfg.out || cfg.outDir,
          data: cfg.data,
          lang: cfg.lang,
          port: cfg.port,
        }),
      }),
      windowsHide: true,
    });

    let out = '';
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // 拿到回执后必须主动断掉管道 + unref，否则父进程会被子进程拖住不退出
      try { child.stdout.destroy(); } catch (err) { /* 已关闭 */ }
      try { child.stderr.destroy(); } catch (err) { /* 已关闭 */ }
      child.unref();
      fn(value);
    };

    // 装配模型约 2–3 秒；这个定时器不 unref，它负责在等待期间撑住事件循环
    const timer = setTimeout(() => {
      finish(reject, new Error('后台服务启动超时（30 秒内没有就绪信号）'));
    }, 30000);

    child.stdout.on('data', (chunk) => {
      out += chunk.toString('utf8');
      const okAt = out.indexOf('GF2_WEB_READY ');
      if (okAt >= 0) {
        const line = out.slice(okAt + 'GF2_WEB_READY '.length).split('\n')[0];
        try {
          finish(resolve, JSON.parse(line));
        } catch (err) {
          finish(reject, new Error('后台服务回执解析失败：' + err.message));
        }
        return;
      }
      const failAt = out.indexOf('GF2_WEB_FAIL ');
      if (failAt >= 0) {
        const line = out.slice(failAt + 'GF2_WEB_FAIL '.length).split('\n')[0];
        let msg = line;
        try { msg = JSON.parse(line).message; } catch (err) { /* 原样使用 */ }
        finish(reject, new Error(msg));
      }
    });
    child.stderr.on('data', (chunk) => {
      out += chunk.toString('utf8');
    });
    child.on('error', (err) => finish(reject, err));
    child.on('exit', (code) => {
      finish(reject, new Error('后台服务提前退出（code ' + code + '）：' + out.slice(-300)));
    });
  });
}

/**
 * CLI 入口（gf2-text-extractor.js 里 case 'web' 调的就是它）。
 * 签名与 lib/commands 下其它命令一致：出错走 cli.fail 并 return false。
 */
async function runWeb(args) {
  const o = args || {};
  if (!o.out) {
    const { fail } = require('../cli');
    return fail('web 需要 --out <产物目录>（先跑 export / all 生成）');
  }
  if (!data.resolveOutDir(o.out)) {
    const { fail } = require('../cli');
    return fail('产物目录不存在或不是目录：' + o.out);
  }

  const cfg = normalizeOptions(o);
  let handle;
  try {
    if (o.stay) {
      handle = await start({ out: o.out, data: o.data, lang: o.lang, port: o.port, stay: true });
    } else {
      // 非前台：交给 detached 守护进程，父进程拿完回执就退出
      handle = await spawnDaemon(cfg);
    }
  } catch (err) {
    const { fail } = require('../cli');
    return fail('Web 服务启动失败：' + (err && err.message ? err.message : String(err)));
  }

  const m = o.stay
    ? handle.model
    : { outDir: handle.outDir, dataDir: handle.dataDir };
  const counts = o.stay
    ? {
        rows: m.rows.length, segments: m.segs.length, texts: m.textMap.size,
        roles: m.roles.length, npcs: m.npcs.length,
      }
    : handle.counts;
  const n = (x) => String(x);
  console.log('');
  console.log('  GF2 语料浏览器已就绪');
  console.log('  URL        ' + handle.url);
  if (handle.port !== DEFAULT_PORT) {
    console.log('  端口       ' + n(handle.port) + '（' + DEFAULT_PORT + ' 被占用，自动顺延）');
  }
  console.log('  产物目录   ' + (m.outDir || o.out));
  console.log('  数据目录   ' + (m.dataDir || '（未找到游戏目录，仅能浏览提取产物）'));
  console.log('  语料规模   ' + n(counts.rows) + ' 行 / ' +
    n(counts.segments) + ' 段 / ' + n(counts.texts) + ' 条文本 / ' +
    n(counts.roles) + ' 角色 + ' + n(counts.npcs) + ' NPC');
  console.log('  API        /api/roles /api/npcs /api/role/:gunId /api/npc/:name');
  console.log('             /api/doc/:seg /api/dialog/:groupId /api/segments');
  console.log('             /api/search?q= /api/stats');
  console.log('');
  console.log(o.stay
    ? '  按 Ctrl+C 停止服务。'
    : '  服务在后台运行；本次进程会立刻返回（加 --stay 保持前台）。');
  console.log('');

  return true;
}

/** 与 runWeb 同义，给"库用法"留一个不带 CLI 语义的名字 */
function run(opts) {
  return runWeb(opts);
}

module.exports = {
  start,
  run,
  runWeb,
  normalizeOptions,
  resolveArtifact,
  guessDataDir,
  DEFAULT_PORT,
};
