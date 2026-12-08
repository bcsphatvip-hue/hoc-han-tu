#!/usr/bin/env python3
"""Tạo on-tap/data/np-gt.json (ngữ pháp theo bài của Giáo trình Hán ngữ 6 quyển) từ tools/ngu-phap-gt.txt.
Chạy từ thư mục gốc repo: python3 on-tap/tools/build-np.py"""
import json, os, re
HERE = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(HERE, 'build.py'), encoding='utf-8').read()
exec(src[:src.index('\nmine = {}')])          # dùng chung hàm py() (pinyin có tách từ) của build.py
OUTD = os.path.join(ROOT, 'on-tap', 'data')

# pinyin câu đã sửa tay ("@câu<TAB>pinyin" trong sua-vd-gt.tsv) được dùng thay cho py()
fixpy = {}
for l in open(os.path.join(HERE, 'sua-vd-gt.tsv'), encoding='utf-8'):
    c = l.rstrip('\n').split('\t')
    if c[0].startswith('@') and len(c) > 1 and c[1]: fixpy[c[0][1:]] = c[1]

books, cur, pt = {}, None, None
for line in open(os.path.join(HERE, 'ngu-phap-gt.txt'), encoding='utf-8'):
    line = line.rstrip('\n')
    m = re.match(r'# (\d) (\d+)$', line)
    if m: cur = books.setdefault('gt' + m[1], {}).setdefault(int(m[2]), []); continue
    if line.startswith('#') and not line.startswith('##') or not line.strip(): continue
    if line.startswith('## '):
        t, f, d = [x.strip() for x in line[3:].split('|')]
        pt = {'t': t, 'f': '' if f == '—' else f, 'd': d, 'e': []}; cur.append(pt); continue
    zh, vi = line.split(' = ', 1)
    zh = zh.strip()
    pt['e'].append([zh, fixpy.get(zh) or (py(zh) if re.search(r'[一-鿿]', zh) else ''), vi.strip()])

out = {}
for gid, les in books.items():
    data = json.load(open(os.path.join(OUTD, gid + '.json'), encoding='utf-8'))
    nums = [int(re.match(r'Bài (\d+)', l['t'])[1]) for l in data]
    out[gid] = [les.get(n, []) for n in nums]
    miss = sorted(set(les) - set(nums))
    if miss: print('Không khớp bài', gid, miss)
json.dump(out, open(os.path.join(OUTD, 'np-gt.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print({g: sum(map(len, v)) for g, v in out.items()})

# Danh sách phát âm + nét viết cần cho chế độ không mạng (nút "Tải về máy" ở trang chủ)
import glob
han = lambda t: [c for c in t if '㐀' <= c <= '鿿']
aud = {l.strip() for l in open(os.path.join(ROOT, 'data/audio.txt'), encoding='utf-8')}
ws, cs = set(), set()
for f in glob.glob(os.path.join(OUTD, '*.json')):
    b = os.path.basename(f)
    if b in ('truyen.json', 'np-gt.json', 'offline.json', 'py-chars.json'): continue
    for l in json.load(open(f, encoding='utf-8')):
        for w in l['w']:
            ws.add(w['h']); cs.update(han(w['h']))
            if w.get('e'): cs.update(han(w['e'][0]))
for g in out.values():
    for ps in g:
        for p in ps:
            for e in p['e']: cs.update(han(e[0]))
pack = {'a': sorted(w for w in ws if w in aud), 's': sorted(c for c in cs if os.path.exists(os.path.join(ROOT, 'data/strokes', c + '.json')))}
json.dump(pack, open(os.path.join(OUTD, 'offline.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('offline:', len(pack['a']), 'âm thanh,', len(pack['s']), 'nét viết')

# Thư viện phát âm cho chấm bài bằng giọng nói: chữ → các cách đọc (không dấu thanh)
from pypinyin import pinyin as _pinyin, Style as _Style
allc = set(cs)
for f in glob.glob(os.path.join(OUTD, '*.json')):
    if os.path.basename(f) in ('offline.json', 'py-chars.json'): continue
    allc.update(han(open(f, encoding='utf-8').read()))
allc.update(han(open(os.path.join(ROOT, 'content-grammar.js'), encoding='utf-8').read()))
for l in open(os.path.join(ROOT, 'data/hsk2025.tsv'), encoding='utf-8'): allc.update(han(l.split('\t')[0]))
# thêm ~9.500 chữ thông dụng (máy nhận giọng nói có thể trả về chữ ngoài giáo trình)
for l in open(os.path.join(ROOT, 'data/chars.txt'), encoding='utf-8'): allc.update(han(l.split('\t')[0]))
pyc = {c: ' '.join(sorted(set(_pinyin(c, style=_Style.NORMAL, heteronym=True)[0]))) for c in sorted(allc)}
json.dump(pyc, open(os.path.join(OUTD, 'py-chars.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('py-chars:', len(pyc), 'chữ')
