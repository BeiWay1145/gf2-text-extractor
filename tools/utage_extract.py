# GF2 Utage 剧本提取器：扫描 AssetBundle，提取 3D 演出中的 DialogueTask Groupid
# 依赖: python + UnityPy (pip install --index-url http://pypi.tuna.tsinghua.edu.cn/simple UnityPy)
# 用法: python utage_extract.py <AssetBundles_Windows目录> <输出groupid.json>
import sys
import os
import json

# 默认路径可用环境变量 GF2_DATA 覆盖；建议始终用命令行参数显式传入
# 默认数据目录：优先环境变量 GF2_DATA，其次仓库内 _data（若存在）
DEFAULT_DATA = os.environ.get('GF2_DATA') or os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), '_data')
AB_DIR = sys.argv[1] if len(sys.argv) > 1 else os.path.join(DEFAULT_DATA, 'AssetBundles_Windows')
OUT_JSON = sys.argv[2] if len(sys.argv) > 2 else 'utage_groupids.json'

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

def main():
    try:
        import UnityPy
    except ImportError:
        print('ERROR: 需要 UnityPy。安装: pip install --index-url http://pypi.tuna.tsinghua.edu.cn/simple UnityPy')
        sys.exit(1)

    all_files = [f for f in os.listdir(AB_DIR) if f.endswith('.bundle')]
    print('扫描', len(all_files), '个 bundle...')

    # 阶段1: 快速筛选含 .xls/Chapter/NewAVG 的 bundle（读前 8MB）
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
    print('候选 bundle:', len(candidates))

    # 阶段2: 用 UnityPy 解析候选 bundle，提取 DialogueTask Groupid
    groupids = {}
    total_tasks = 0
    for bname in candidates:
        bpath = os.path.join(AB_DIR, bname)
        with open(bpath, 'rb') as f:
            raw = f.read()
        try:
            env = UnityPy.load(__import__('io').BytesIO(decrypt_head(raw)))
        except Exception as e:
            continue
        for obj in env.objects:
            if obj.type.name != 'MonoBehaviour':
                continue
            try:
                tree = obj.read_typetree()
                nm = tree.get('m_Name', '')
                if 'Dialogue' in str(nm) or 'DialogueTask' in str(nm):
                    gid = tree.get('Groupid', 0)
                    if gid:
                        groupids[str(gid)] = bname
                        total_tasks += 1
            except Exception:
                pass

    result = {
        'groupids': groupids,
        'total_tasks': total_tasks,
        'bundles': candidates,
    }
    with open(OUT_JSON, 'w', encoding='utf-8') as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
    print('DialogueTask 总数:', total_tasks, '| 唯一 Groupid:', len(groupids))
    print('输出:', OUT_JSON)

if __name__ == '__main__':
    main()
