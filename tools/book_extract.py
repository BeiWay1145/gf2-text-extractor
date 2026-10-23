# GF2 Utage 剧本书提取器：从 AssetBundle 里解出 .book 剧本（含说话人）
#
# 与 utage_extract.py 的区别：
#   utage_extract.py  -> 只找 DialogueTask 的 Groupid（战斗对话）
#   book_extract.py   -> 解出完整剧本书，含逐句说话人（对话剧情）
#
# 用法:
#   python book_extract.py <AssetBundles_Windows目录> <输出json>
#
# 数据来源：AssetBundle 内的 MonoBehaviour，m_Name 以 .book 结尾
# 结构: importGridList[0].rows[] -> 每行 Command / Arg1.. / Text / Voice
#       Command=="Text" 的行格式为: ["Text", 立绘ID, 说话人名, 文本ID]
#       文本ID 可直接对应 AvgContentData / Avg3dContentData 的 id
import sys, io, json, os, time

# 默认数据目录：优先环境变量 GF2_DATA，其次仓库内 _data（若存在）
DEFAULT_DATA = os.environ.get('GF2_DATA') or os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), '_data')
AB_DIR = sys.argv[1] if len(sys.argv) > 1 else os.path.join(DEFAULT_DATA, 'AssetBundles_Windows')
OUT_JSON = sys.argv[2] if len(sys.argv) > 2 else 'utage_books.json'

# GF2 的 AssetBundle 只对**前 32KB** 做 XOR（0x1000 * 8 = 32768），其余部分是明文。
# 注意不要误以为 0x1000*8 是 8MB —— 那是十进制乘法，等于 32768 字节。
KEY = bytes([0x55, 0x6E, 0x69, 0x74, 0x79, 0x46, 0x53, 0x00, 0x00, 0x00, 0x00, 0x07, 0x35, 0x2E, 0x78, 0x2E])
ENC_SIZE = 0x1000 * 8   # 32768 字节 = 32KB


def decrypt(data):
    n = min(len(KEY), len(data))
    filekey = bytearray(n)
    for i in range(n):
        filekey[i] = data[i] ^ KEY[i]
    size = min(ENC_SIZE, len(data))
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

    paths = []
    for root, dirs, files in os.walk(AB_DIR):
        for f in files:
            if f.endswith('.bundle'):
                paths.append(os.path.join(root, f))
    print('bundle 总数:', len(paths))

    # 用全文件搜索定位含 .book 的 bundle（不要只读前多少 MB，.book 可能在任何偏移）
    print('搜索含 .book 的 bundle...')
    cand = []
    t0 = time.time()
    for p in paths:
        try:
            with open(p, 'rb') as fh:
                raw = fh.read()
            if b'.book' in decrypt(raw):
                cand.append(p)
        except Exception:
            pass
    print('候选 bundle:', len(cand), '耗时 %.1fs' % (time.time() - t0))

    books = {}
    stats = {'bundles': len(cand), 'loaded': 0, 'load_fail': 0, 'books': 0, 'textRows': 0}
    for p in cand:
        name = os.path.basename(p)
        try:
            env = UnityPy.load(io.BytesIO(decrypt(open(p, 'rb').read())))
            stats['loaded'] += 1
        except Exception:
            stats['load_fail'] += 1
            continue
        for o in env.objects:
            if o.type.name != 'MonoBehaviour':
                continue
            try:
                t = o.read_typetree()
            except Exception:
                continue
            nm = str(t.get('m_Name', ''))
            if not nm.endswith('.book'):
                continue
            grid = t.get('importGridList')
            if not grid:
                continue
            rows = grid[0]['rows']
            texts = []
            for r in rows:
                s = r['strings']
                if s and s[0] == 'Text':
                    texts.append({'row': r['rowIndex'], 'cells': list(s)})
            books[nm] = {'bundle': name, 'rows': len(rows), 'texts': texts}
            stats['books'] += 1
            stats['textRows'] += len(texts)

    out = {'generatedAt': time.strftime('%Y-%m-%dT%H:%M:%S'), 'stats': stats, 'books': books}
    with open(OUT_JSON, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print('统计:', stats)
    print('book 数:', len(books))
    print('输出:', OUT_JSON)


if __name__ == '__main__':
    main()
