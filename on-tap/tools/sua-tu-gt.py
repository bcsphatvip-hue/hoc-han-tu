# Áp dụng tools/sua-tu-gt.tsv vào data/gt1-6.json (chạy lại sau mỗi lần build.py).
import json, os
D = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(D, '..', 'data')
fix = {}
for l in open(os.path.join(D, 'sua-tu-gt.tsv'), encoding='utf-8'):
    if l.startswith('#') or not l.strip(): continue
    c = l.rstrip('\n').split('\t'); fix[c[0]] = c[1:]
n = 0
for b in range(1, 7):
    f = os.path.join(OUT, 'gt%d.json' % b); ls = json.load(open(f, encoding='utf-8'))
    for l in ls:
        out, seen = [], set()
        for w in l['w']:
            if w['h'] in fix:
                c = fix[w['h']]; n += 1
                if c[0] == 'X': continue
                w.update(h=c[0], p=c[1], v=c[2], m=c[3])
            if w['h'] in seen: continue
            seen.add(w['h']); out.append(w)
        l['w'] = out
    json.dump(ls, open(f, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('sửa', n, 'mục')
