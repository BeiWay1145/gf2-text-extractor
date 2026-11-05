// Python 解释器解析 —— book / utage 需要 UnityPy，但 PATH 上的 python 未必装了。
//
// 实测问题（2026-11-05）：本机 PATH 里第一个 python 是 MSYS2 的 3.12（没装 UnityPy），
// 真正装了 UnityPy 1.25.3 的是 C:/Users/.../Python310/python.exe。
// 老版本直接 execFileSync('python', ...) 走 PATH，于是永远报「需要 Python + UnityPy」，
// 用户明明装了也用不了。
//
// 解决：按优先级逐个候选探测，谁 import UnityPy 成功就用谁。
//   1. --python <路径>        显式指定，最高优先级，且若失败直接报错不回落
//   2. $GF2_PYTHON            环境变量
//   3. py -3 / py              Windows 的 Python Launcher（能选中非 PATH 的安装）
//   4. python3 / python        PATH
//   5. 常见安装位置（Windows 用户级安装、conda、Homebrew、/usr/bin）
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const PROBE_CODE = 'import UnityPy, sys; sys.stdout.write("UNITYPY:" + str(UnityPy.__version__))';

// 常见安装位置：只在 PATH 探测全部失败后才用
function commonCandidates() {
  const out = [];
  const home = process.env.USERPROFILE || process.env.HOME || '';
  if (process.platform === 'win32') {
    const bases = [
      path.join(home, 'AppData', 'Local', 'Programs', 'Python'),
      'C:\\Python311', 'C:\\Python310', 'C:\\Python39',
      path.join(home, 'anaconda3'), path.join(home, 'miniconda3'),
      'C:\\ProgramData\\anaconda3', 'C:\\ProgramData\\miniconda3',
    ];
    for (const b of bases) {
      for (const v of ['Python313', 'Python312', 'Python311', 'Python310', 'Python39', '']) {
        out.push(path.join(b, v, 'python.exe'));
      }
    }
  } else {
    out.push('/usr/bin/python3', '/usr/local/bin/python3', '/opt/homebrew/bin/python3');
  }
  return out.filter(p => p && p.length > 3 && fs.existsSync(p));
}

// 探测一次：exec <cmd> [args...] -c "<probe>"，成功返回版本号字符串，否则 null
function probe(cmd, prefixArgs) {
  try {
    const out = execFileSync(cmd, [...(prefixArgs || []), '-c', PROBE_CODE], {
      encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'ignore'],
    });
    const m = /UNITYPY:([^\s]+)/.exec(String(out));
    return m ? { cmd, prefixArgs: prefixArgs || [], version: m[1] } : null;
  } catch (e) {
    return null;
  }
}

let cached = null;

/**
 * 找到第一个「能 import UnityPy」的 Python。
 * @param {object} opts  CLI opts（读 opts.python）
 * @returns {{cmd:string, prefixArgs:string[], version:string, checked:string[]}|null}
 *   返回 null 表示没找到；返回对象里的 checked 是尝试过的候选，便于报错时展示。
 */
function findUnityPyPython(opts) {
  opts = opts || {};
  if (cached && !opts.python) return cached;

  const checked = [];

  // 1. 显式指定
  if (opts.python) {
    const r = probe(opts.python, []);
    if (r) { cached = { ...r, checked: [opts.python] }; return cached; }
    checked.push(opts.python);
    // 显式指定的失败不静默回落，直接返回 null 由调用方报错
    return { cmd: null, prefixArgs: [], version: null, checked };
  }

  // 2. 环境变量
  const envPy = process.env.GF2_PYTHON;
  if (envPy) {
    const r = probe(envPy, []);
    if (r) { cached = { ...r, checked: [envPy] }; return cached; }
    checked.push(envPy);
  }

  // 3. Windows Python Launcher：能选中没进 PATH 的安装
  if (process.platform === 'win32') {
    for (const args of [['-3'], ['-3.12'], ['-3.11'], ['-3.10'], ['-3.9'], []]) {
      const label = 'py ' + args.join(' ');
      const r = probe('py', args);
      if (r) { cached = { ...r, checked: [...checked, label] }; return cached; }
      checked.push(label);
    }
  }

  // 4. PATH
  for (const name of ['python3', 'python']) {
    const r = probe(name, []);
    if (r) { cached = { ...r, checked: [...checked, name] }; return cached; }
    checked.push(name);
  }

  // 5. 常见安装位置
  for (const p of commonCandidates()) {
    const r = probe(p, []);
    if (r) { cached = { ...r, checked: [...checked, p] }; return cached; }
    checked.push(p);
  }

  return { cmd: null, prefixArgs: [], version: null, checked };
}

/** 清掉探测缓存（测试用） */
function resetPythonCache() { cached = null; }

/**
 * 没找到 UnityPy 时的统一报错文案。
 * 关键是给出**可复制的下一步**，而不是只说「需要 Python + UnityPy」。
 */
function unityPyHelpMessage(result) {
  const lines = [];
  lines.push('找不到装有 UnityPy 的 Python 解释器。');
  lines.push('');
  lines.push('已尝试的候选：' + (result && result.checked && result.checked.length
    ? result.checked.join(' / ')
    : '（无）'));
  lines.push('');
  lines.push('三种解决方式，任选其一：');
  lines.push('  1) 如果本机已有装好 UnityPy 的 Python，直接指定：');
  lines.push('     node gf2-text-extractor.js <命令> --python "C:\\Users\\<你>\\AppData\\Local\\Programs\\Python\\Python310\\python.exe"');
  lines.push('  2) 或者设环境变量（一次设好，以后不用带参数）：');
  lines.push('     PowerShell:  $env:GF2_PYTHON = "C:\\...\\python.exe"');
  lines.push('     cmd:         set GF2_PYTHON=C:\\...\\python.exe');
  lines.push('  3) 或者给当前 python 装上 UnityPy：');
  lines.push('     pip install --index-url https://pypi.tuna.tsinghua.edu.cn/simple UnityPy');
  lines.push('');
  lines.push('（只有 book / utage 命令需要 Python + UnityPy，其余命令零依赖。）');
  return lines.join('\n');
}

module.exports = { findUnityPyPython, resetPythonCache, unityPyHelpMessage };
