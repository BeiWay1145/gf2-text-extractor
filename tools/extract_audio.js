// 按需提取脚本：ACB → wav（Node 封装 vgmstream，供播放器懒加载）
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const VGMSTREAM = 'C:\\Users\\BeiWay1145\\AppData\\Local\\Temp\\dsh-tools\\vgmstream\\vgmstream-cli.exe';
const ACB_DIR = 'D:\\Game\\GF2Exilium\\GF2 Game\\GF2_Exilium_Data\\LocalCache\\Data\\AssetBundles_Windows\\Assets\\ArtsResource\\Audio\\CriWare';
const WAV_DIR = 'D:\\Game\\GF2Exilium\\GF2 Game\\GF2_Exilium_Data\\LocalCache\\dsh_export\\audio_wav';

// 提取单个 ACB 的全部 subsong（按 stream name 命名）
function extractAcb(acbName, outSubdir) {
  const acbPath = path.join(ACB_DIR, acbName);
  if (!fs.existsSync(acbPath)) return { ok: false, error: 'ACB 不存在: ' + acbName };
  const outDir = path.join(WAV_DIR, outSubdir || acbName.replace(/\.acb$/, ''));
  fs.mkdirSync(outDir, { recursive: true });
  // 先拿 stream count
  const meta = execFileSync(VGMSTREAM, ['-m', acbPath], { encoding: 'utf8', timeout: 30000, maxBuffer: 2 * 1024 * 1024 });
  const countLine = meta.split('\n').find(l => l.includes('stream count:'));
  const count = countLine ? parseInt(countLine.split(':')[1].trim(), 10) : 0;
  console.log(acbName + ': ' + count + ' 个流');
  let done = 0;
  for (let i = 1; i <= count; i++) {
    try {
      // 获取流名
      const m2 = execFileSync(VGMSTREAM, ['-m', '-s', String(i), acbPath], { encoding: 'utf8', timeout: 20000, maxBuffer: 2 * 1024 * 1024 });
      const nmLine = m2.split('\n').find(l => l.includes('stream name:'));
      const nm = nmLine ? nmLine.split(':')[1].trim() : ('stream_' + i);
      // 转 wav（?n=stream name 通配）
      const outWav = path.join(outDir, nm + '.wav');
      if (fs.existsSync(outWav) && fs.statSync(outWav).size > 1000) { done++; continue; } // 已存在跳过
      execFileSync(VGMSTREAM, ['-i', '-s', String(i), '-o', outWav, acbPath], { encoding: 'utf8', timeout: 60000, maxBuffer: 2 * 1024 * 1024 });
      done++;
    } catch (e) {
      // 单流失败不致命
    }
  }
  return { ok: true, count, done, outDir };
}

// 测试：提取 BGE_AVG_Chapter01（113 个流）
const acbName = process.argv[2] || 'BGE_AVG_Chapter01.acb';
console.log('开始提取', acbName, '...');
const t0 = Date.now();
const r = extractAcb(acbName, 'chapter01');
console.log('结果:', JSON.stringify(r), '| 耗时:', ((Date.now() - t0) / 1000).toFixed(1) + 's');
