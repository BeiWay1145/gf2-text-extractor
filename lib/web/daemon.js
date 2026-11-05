'use strict';

/**
 * 后台守护进程：由 web 命令在不带 --stay 时拉起来。
 *
 * 为什么需要它：CLI 约定是「打印 URL 就返回」，进程不能一直挂着；
 * 但服务又必须继续响应浏览器。所以父进程 fork 出这个文件（detached），
 * 由它常驻持有一个 ref 着的 server，父进程拿完握手信息就退出。
 *
 * 配置通过 GF2_WEB_CFG 环境变量传 JSON（避免命令行转义中文路径的坑）。
 * 握手协议：往 stdout 写一行 GF2_WEB_READY <json> / GF2_WEB_FAIL <json>。
 */

const path = require('path');
const { start } = require(path.join(__dirname, 'server.js'));

let cfg = {};
try {
  cfg = JSON.parse(process.env.GF2_WEB_CFG || '{}');
} catch (err) {
  process.stdout.write('GF2_WEB_FAIL ' + JSON.stringify({ message: '配置解析失败：' + err.message }) + '\n');
  process.exit(1);
}

start({
  out: cfg.out,
  data: cfg.data,
  lang: cfg.lang,
  port: cfg.port,
  stay: true, // 守护进程里必须 ref 住，否则自己就退出了
})
  .then((handle) => {
    const m = handle.model;
    process.stdout.write('GF2_WEB_READY ' + JSON.stringify({
      url: handle.url,
      port: handle.port,
      pid: process.pid,
      outDir: m.outDir,
      dataDir: m.dataDir,
      counts: {
        rows: m.rows.length,
        segments: m.segs.length,
        texts: m.textMap.size,
        roles: m.roles.length,
        npcs: m.npcs.length,
      },
    }) + '\n');
  })
  .catch((err) => {
    process.stdout.write('GF2_WEB_FAIL ' + JSON.stringify({
      message: err && err.message ? err.message : String(err),
    }) + '\n');
    process.exit(1);
  });
