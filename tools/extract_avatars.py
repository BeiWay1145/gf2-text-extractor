# 立绘提取脚本：从 Avatar bundle 提取角色立绘 PNG（含差分）
# 依赖: python + UnityPy (pip install --index-url http://pypi.tuna.tsinghua.edu.cn/simple UnityPy)
# 用法: python extract_avatars.py [AssetBundles_Windows目录] [输出目录]
#       或设置环境变量 GF2_DATA / GF2_OUT
import sys
import os

try:
    import UnityPy
except ImportError:
    print('需要 UnityPy 才能提取立绘。安装:')
    print('  pip install --index-url http://pypi.tuna.tsinghua.edu.cn/simple UnityPy')
    sys.exit(2)

import io

# 默认数据目录：优先环境变量 GF2_DATA，其次仓库内 _data（若存在）
DEFAULT_DATA = os.environ.get('GF2_DATA') or os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), '_data')
DEFAULT_OUT = os.environ.get('GF2_OUT', os.path.join(DEFAULT_DATA, '..', '..', 'gf2_export'))

AB_DIR = sys.argv[1] if len(sys.argv) > 1 else os.path.join(DEFAULT_DATA, 'AssetBundles_Windows')
OUT_DIR = sys.argv[2] if len(sys.argv) > 2 else os.path.join(DEFAULT_OUT, 'avatars')
os.makedirs(OUT_DIR, exist_ok=True)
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

# Avatar bundle 列表（含 Avatar_Head 的 19 个）
avatar_bundles = [
    '062574e09d8ac7664bb03b78a4d658d9.bundle','0de6ebde5ae42c67dbfa6ec86938bfd4.bundle',
    '29d330abdfb7d9bf01738032a46545d1.bundle','4166d5110fcc7df088ec4fe4836f742c.bundle',
    '44a5a27412bb0c35c135917080bfd5c3.bundle','52a50f9406d079412c31e5a737753064.bundle',
    '595d03624cd0d70fbb971d0b0e4f5dba.bundle','6991487f3b03e4e5930472937acb2b10.bundle',
]

total = 0
for bname in avatar_bundles:
    bpath = os.path.join(AB_DIR, bname)
    if not os.path.exists(bpath):
        continue
    with open(bpath, 'rb') as f:
        raw = f.read()
    try:
        env = UnityPy.load(io.BytesIO(decrypt_head(raw)))
    except Exception as e:
        print('SKIP', bname, str(e)[:60])
        continue
    for obj in env.objects:
        if obj.type.name not in ('Sprite', 'Texture2D'):
            continue
        try:
            data = obj.read()
            nm = getattr(data, 'm_Name', '')
            if not nm:
                continue
            # 只保存有用的：Head/Bust/Whole（全身立绘）
            if any(k in nm for k in ['Bust', 'Whole']):
                img = data.image
                if img:
                    outpath = os.path.join(OUT_DIR, nm + '.png')
                    img.save(outpath)
                    total += 1
                    print('✔', nm, '->', outpath)
        except Exception as e:
            pass
print('总导出:', total)
