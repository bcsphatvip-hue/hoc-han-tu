# Sửa lỗi dữ liệu sau khi build (chạy lại sau mỗi lần build.py), từ thư mục bất kỳ: python3 on-tap/tools/sua-tu-gt.py
#   sua-tu-gt.tsv  : từ giáo trình bị lỗi quét (OCR), sai chữ/pinyin/Hán Việt/nghĩa (X = bỏ từ)  → data/gt1-6.json
#                    (cột đầu "3:từ" = chỉ sửa từ đó ở quyển 3, ưu tiên hơn dòng chung; sua-vd-gt.tsv cũng vậy)
#   sua-vd-gt.tsv  : câu ví dụ giáo trình: "từ  câu  pinyin  nghĩa" đổi câu cho từ (câu X = bỏ ví dụ),
#                    "@câu  pinyin  nghĩa" sửa pinyin / tiếng Việt của câu ở mọi chỗ (cả câu ví dụ HSK, ngữ pháp)
#   sua-tu-hsk.tsv : từ HSK sai pinyin/Hán Việt/nghĩa → data/hsk1-6.json
#   sua-hv.tsv     : âm Hán Việt sai theo từng chữ (lỗi chung của nguồn), có thể kèm âm pinyin → cả gt và hsk
# Ô để trống = giữ nguyên. Cuối cùng cập nhật số từ (GT_COUNT, số từ HSK) trong app.js.
import json, os, re, sys, unicodedata
from pypinyin import pinyin, Style
D = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(D, '..', 'data')
src = open(os.path.join(D, 'build.py'), encoding='utf-8').read()
g = {'__file__': os.path.join(D, 'build.py')}; exec(src[:src.index('\nmine = {}')], g); py = g['py']   # pinyin câu như build.py

def tsv(name):
    for l in open(os.path.join(D, name), encoding='utf-8'):
        if l.startswith('#') or not l.strip(): continue
        c = l.rstrip('\n').split('\t'); yield c + [''] * (5 - len(c))
def upd(w, keys, vals):      # ô trống = giữ nguyên
    for k, v in zip(keys, vals):
        if v: w[k] = v

fix = {c[0]: c[1:] for c in tsv('sua-tu-gt.tsv')}
vdw, vds = {}, {}           # vdw: từ → [câu, pinyin, nghĩa] ; vds: câu → [pinyin, nghĩa]
for c in tsv('sua-vd-gt.tsv'):
    if c[0].startswith('@'): vds[c[0][1:]] = c[1:3]
    else: vdw[c[0]] = c[1:4]
fixh = {c[0]: c[1:] for c in tsv('sua-tu-hsk.tsv')}
hv = {}                     # (chữ, âm sai) → [(âm pinyin không dấu hoặc '', âm đúng)]
for c in tsv('sua-hv.tsv'): hv.setdefault((c[0], c[1]), []).append((c[2], c[3]))

TONE = str.maketrans('āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü', 'aaaaeeeeiiiioooouuuuvvvvv')
def syl(h, p):              # tách pinyin của từ thành âm tiết theo từng chữ; None nếu không tách được
    t = unicodedata.normalize('NFC', re.sub(r"[\s'’·\-…]", '', p.lower())); hs = [c for c in h if '㐀' <= c <= '鿿']
    def go(i, j):
        if i == len(hs): return [] if j == len(t) else None
        cs = set(pinyin(hs[i], style=Style.TONE, heteronym=True)[0]); cs |= {x.translate(TONE) for x in cs} | ({'r'} if hs[i] == '儿' else set())
        for c in sorted(cs, key=len, reverse=True):
            if t.startswith(c, j):
                r = go(i + 1, j + len(c))
                if r is not None: return [c] + r
        return None
    return go(0, 0)
def fixhv(w):               # sửa âm Hán Việt từng chữ theo sua-hv.tsv
    v = w.get('v', '')
    if not v or '/' in v: return 0
    hs = [c for c in w['h'] if '㐀' <= c <= '鿿']; vs = v.split(' ')
    if len(vs) != len(hs): return 0
    ss, n = None, 0
    for i, (c, x) in enumerate(zip(hs, vs)):
        for cond, right in hv.get((c, x.rstrip('…')), []):
            if cond:
                if ss is None: ss = syl(w['h'], w['p']) or []
                if i >= len(ss) or cond not in (ss[i], ss[i].translate(TONE)): continue
            vs[i] = right + ('…' if x.endswith('…') else ''); n += 1; break
    if n: w['v'] = ' '.join(vs)
    return n

n = [0] * 6; counts, gt = [0], {}
for b in range(1, 7):
    ls = gt[b] = json.load(open(os.path.join(OUT, 'gt%d.json' % b), encoding='utf-8'))
    for l in ls:
        out, seen = [], set()
        for w in l['w']:
            k = next((k for k in ('%d:%s' % (b, w['h']), w['h']) if k in fix), None)   # "3:từ" chỉ sửa ở quyển 3
            if k:
                c = fix[k]; n[0] += 1
                if c[0] == 'X': continue
                upd(w, ('h', 'p', 'v', 'm'), c)
            if w['h'] in seen: continue
            k = next((k for k in ('%d:%s' % (b, w['h']), w['h']) if k in vdw), None)
            if k:
                z, p, v = vdw[k]; n[1] += 1
                if z == 'X': w.pop('e', None)
                else: w['e'] = [z, p, v]
            n[3] += fixhv(w)
            seen.add(w['h']); out.append(w)
        l['w'] = out
    counts.append(sum(len(l['w']) for l in ls))
# câu: sửa pinyin / tiếng Việt ở mọi chỗ; câu mới thiếu pinyin hay nghĩa thì lấy từ chỗ khác có cùng câu
allw = [w for ls in gt.values() for l in ls for w in l['w'] if 'e' in w]
for w in allw:
    for i, x in enumerate(vds.get(w['e'][0], [])):
        if x: w['e'][i + 1] = x; n[2] += 1
known = {w['e'][0]: w['e'] for w in allw if w['e'][1] and w['e'][2]}
for w in allw:
    e = w['e']
    if not e[1]: e[1] = known[e[0]][1] if e[0] in known else py(e[0])
    if not e[2]:
        if e[0] not in known: sys.exit('Thiếu nghĩa tiếng Việt cho câu: ' + e[0])
        e[2] = known[e[0]][2]
for b, ls in gt.items():
    json.dump(ls, open(os.path.join(OUT, 'gt%d.json' % b), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

hcount = [0]
for b in range(1, 7):
    f = os.path.join(OUT, 'hsk%d.json' % b); ls = json.load(open(f, encoding='utf-8'))
    for l in ls:
        for w in l['w']:
            if w['h'] in fixh: upd(w, ('p', 'v', 'm'), fixh[w['h']]); n[4] += 1
            n[5] += fixhv(w)
            if 'e' in w:                                   # "@câu" cũng sửa câu ví dụ HSK
                for i, x in enumerate(vds.get(w['e'][0], [])):
                    if x: w['e'][i + 1] = x; n[2] += 1
    hcount.append(sum(len(l['w']) for l in ls))
    json.dump(ls, open(f, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

a = os.path.join(D, '..', 'app.js'); s = open(a, encoding='utf-8').read()
s = re.sub(r'const GT_COUNT = \[[^\]]*\]', 'const GT_COUNT = ' + json.dumps(counts), s)
s = re.sub(r'count: \[[\d, ]*\]\[n\]', 'count: ' + json.dumps(hcount) + '[n]', s)
open(a, 'w', encoding='utf-8').write(s)
print('giáo trình: sửa %d từ, đổi %d câu ví dụ, sửa %d chỗ trong câu, %d âm Hán Việt · HSK: sửa %d từ, %d âm Hán Việt' % tuple(n))
print('số từ: GT', counts[1:], 'HSK', hcount[1:])
