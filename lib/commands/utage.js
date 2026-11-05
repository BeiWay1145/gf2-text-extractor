// utage 命令：提取 3D 演出剧本（bundle → DialogueTask → 说话人台词，需 Python+UnityPy）
'use strict';
const fs = require('fs');
const path = require('path');
const { decodeTable } = require('../protobuf');
const { loadTextMap, resolveTableFile } = require('../tables');
const { fail } = require('../cli');
const { resolveField, numOf, fieldOf } = require('../fields');

// ===== utage 子命令：提取 3D 演出剧本（bundle → DialogueTask Groupid → DialoguePageData）=====
const UTAGE_PY = `# -*- coding: utf-8 -*-
import sys, os, json, io
AB_DIR = sys.argv[1]
OUT_JSON = sys.argv[2]
KEY = bytes([0x55, 0x6E, 0x69, 0x74, 0x79, 0x46, 0x53, 0x00, 0x00, 0x00, 0x00, 0x07, 0x35, 0x2E, 0x78, 0x2E])
def decrypt_head(data):
    n = min(len(KEY), len(data))
    filekey = bytearray(n)
    for i in range(n):
        filekey[i] = data[i] ^ KEY[i]
    size = min(0x1000 * 8, len(data))
    out = bytearray(data)
    for i in range(size):
        out[i] ^= filekey[i % len(filekey)]
    return bytes(out)
try:
    import UnityPy
except ImportError:
    print('NEED_UNITYPY')
    sys.exit(2)
all_files = [f for f in os.listdir(AB_DIR) if f.endswith('.bundle')]
candidates = []
for f in all_files:
    bpath = os.path.join(AB_DIR, f)
    size = os.path.getsize(bpath)
    if size < 100000:
        continue
    with open(bpath, 'rb') as fh:
        head = fh.read(min(size, 8 * 1024 * 1024))
    dec = decrypt_head(head)
    if b'.xls' in dec or b'Chapter' in dec or b'NewAVG' in dec or b'MainStory' in dec or b'Scenario' in dec or b'Dialogue' in dec:
        candidates.append(f)
groupids = {}
tasks = []
for bname in candidates:
    bpath = os.path.join(AB_DIR, bname)
    with open(bpath, 'rb') as f:
        raw = f.read()
    try:
        env = UnityPy.load(io.BytesIO(decrypt_head(raw)))
    except Exception:
        continue
    for obj in env.objects:
        if obj.type.name != 'MonoBehaviour':
            continue
        try:
            tree = obj.read_typetree()
            nm = str(tree.get('m_Name', ''))
            if 'Dialogue' in nm or 'Talk' in nm:
                gid = tree.get('Groupid', 0)
                t = tree.get('m_Time', 0)
                if gid:
                    tasks.append({'name': nm, 'groupid': gid, 'time': t, 'bundle': bname})
                    groupids[str(gid)] = bname
        except Exception:
            pass
result = {'groupids': groupids, 'tasks': tasks, 'bundles': candidates}
with open(OUT_JSON, 'w', encoding='utf-8') as f:
    json.dump(result, f, ensure_ascii=False)
print('TASKS:' + str(len(tasks)))
`;

async function cmdUtage(opts) {
  console.log('==== Utage 剧本提取（3D 演出）====');
  const { findBundleDir } = require('./ab');
  const abDir = findBundleDir(opts.data);
  if (!abDir) return fail('找不到 AssetBundle 目录（AssetBundles_Windows / bundles / AssetBundles_Android）');
  // 1. 检查 Python + UnityPy
  let pythonOk = false;
  try {
    const { execFileSync } = require('child_process');
    const check = execFileSync('python', ['-c', 'import UnityPy; print("ok")'], { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'] });
    pythonOk = check.trim() === 'ok';
  } catch (e) { pythonOk = false; }
  if (!pythonOk) {
    console.log('需要 Python + UnityPy 才能提取 3D 演出剧本。');
    console.log('安装: pip install --index-url http://pypi.tuna.tsinghua.edu.cn/simple UnityPy');
    console.log('（仅 utage 命令需要；其余命令零依赖）');
    return false;
  }
  // 2. 写临时 Python 脚本并运行
  const tmpPy = path.join(opts.out, '_utage_extract.py');
  const tmpJson = path.join(opts.out, '_utage_groupids.json');
  fs.writeFileSync(tmpPy, UTAGE_PY, 'utf8');
  const { execFileSync } = require('child_process');
  try {
    const out = execFileSync('python', [tmpPy, abDir, tmpJson], { encoding: 'utf8', timeout: 900000, maxBuffer: 10 * 1024 * 1024 });
    console.log(out.trim());
  } catch (e) {
    return fail('Python 脚本执行失败: ' + (e.stderr || e.message).toString().slice(0, 500));
  }
  if (!fs.existsSync(tmpJson)) return fail('未生成 groupid 数据');
  const utage = JSON.parse(fs.readFileSync(tmpJson, 'utf8'));
  const tasks = utage.tasks || [];
  console.log('提取到 ' + tasks.length + ' 个对话任务, ' + Object.keys(utage.groupids || {}).length + ' 个 Groupid');

  // 3. 读 DialoguePageData 关联说话人 + 台词
  const map = loadTextMap(opts);
  if (!map) return fail('找不到文本表，无法解析台词');
  const dpPath = resolveTableFile(opts.data, 'DialoguePageData.bytes');
  if (!dpPath) return fail('找不到 DialoguePageData.bytes');
  const dp = decodeTable(fs.readFileSync(dpPath));
  const pagesByGroup = new Map();
  for (const item of dp['1']) {
    const gid = String(numOf(fieldOf(item, '2')));
    const spk = resolveField(fieldOf(item, '3'), map);
    const line = resolveField(fieldOf(item, '8'), map) || resolveField(fieldOf(item, '9'), map);
    if (!spk || !line) continue;
    if (!pagesByGroup.has(gid)) pagesByGroup.set(gid, []);
    pagesByGroup.get(gid).push({ id: numOf(fieldOf(item, '1')), speaker: spk, text: line });
  }

  // 4. 组装输出
  const usedGids = new Set(tasks.map(t => String(t.groupid)));
  const scenes = tasks.map(t => ({
    name: t.name,
    groupId: t.groupid,
    time: t.time,
    bundle: t.bundle,
    dialogues: pagesByGroup.get(String(t.groupid)) || [],
  }));
  // 所有被引用的对话组（含未在 task 中的，补充完整对话库）
  const allGroups = [];
  for (const [gid, lines] of pagesByGroup) {
    allGroups.push({ groupId: gid, dialogues: lines });
  }
  const outFile = path.join(opts.out, 'utage剧本_3d演出.json');
  const outFile2 = path.join(opts.out, '对话组全集.json');
  fs.writeFileSync(outFile, JSON.stringify(scenes, null, 2), 'utf8');
  fs.writeFileSync(outFile2, JSON.stringify(allGroups, null, 2), 'utf8');
  // 清理临时文件
  try { fs.unlinkSync(tmpPy); fs.unlinkSync(tmpJson); } catch (e) {}
  console.log('✔ 3D 演出剧本 → ' + outFile);
  console.log('✔ 对话组全集（' + allGroups.length + ' 组）→ ' + outFile2);
  return true;
}

module.exports = { cmdUtage };