#!/usr/bin/env python3
"""Tạo dữ liệu cho app Ôn Lướt (on-tap/data/*.json).
Chạy từ thư mục gốc repo: python3 on-tap/tools/build.py <đường dẫn hsk-prep-507-tu-day-du.csv>
Cần: pip install pypinyin
Nguồn: data/hsk2025.tsv (danh sách từ HSK 2025, nghĩa CVDICT), on-tap/tools/vd-hsk*.tsv và truyen-chu.tsv (Claude soạn)."""
import csv, json, re, sys, os
from pypinyin import pinyin, Style

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
T = os.path.join(ROOT, 'on-tap', 'tools'); OUT = os.path.join(ROOT, 'on-tap', 'data')
rows = [l.rstrip('\n').split('\t') for l in open(os.path.join(ROOT, 'data/hsk2025.tsv'), encoding='utf-8')]
words = {r[0] for r in rows} | {l.split('\t')[0] for l in open(os.path.join(ROOT, 'data/audio.txt'), encoding='utf-8')}
MAXW = 4
PY = {}
for r in rows:
    if len(r[0]) > 1 and '/' not in r[1]: PY.setdefault(r[0], r[1].replace(' ', ''))
PY.update({'北京': 'Běijīng', '上海': 'Shànghǎi', '河内': 'Hénèi', '越南': 'Yuènán', '中国': 'Zhōngguó', '王兰': 'Wáng Lán',
           '小明': 'Xiǎo Míng', '北京大学': 'Běijīng Dàxué', '王老师': 'Wáng lǎoshī', '李女士': 'Lǐ nǚshì', '王先生': 'Wáng xiānsheng'})
words |= set(PY)
for bad in ('个人', '的人', '一家', '大家人'):
    words.discard(bad)
ONE = {'只': 'zhī', '长': 'cháng', '得': 'de', '地': 'de', '着': 'zhe', '了': 'le', '的': 'de', '还': 'hái', '吗': 'ma', '呢': 'ne', '吧': 'ba'}
PUN = {'，': ',', '。': '.', '？': '?', '！': '!', '、': ',', '；': ';', '：': ':'}

def seg(s):  # tách từ ngược (backward maximum matching)
    out, j = [], len(s)
    while j > 0:
        for n in range(min(MAXW, j), 0, -1):
            w = s[j-n:j]
            if n == 1 or w in words:
                out.insert(0, w); j -= n; break
    return out

def py(s):
    s = s.replace('——', '—')
    parts = []
    for w in seg(s):
        if re.match(r'[\u3400-\u9fff]', w):
            t = PY.get(w) or ONE.get(w) or ''.join(x[0] for x in pinyin(w, style=Style.TONE))
            if w == '们' and parts: parts[-1] += 'men'
            elif w == '儿' and parts: parts[-1] += 'r'
            elif w == '过' and parts: parts[-1] += 'guo'
            else: parts.append(t)
        elif w in PUN and parts: parts[-1] += PUN[w]
        elif w == '—': parts.append('—')
        elif w.strip(): parts.append(w)
    t = ' '.join(parts).strip()
    t = re.sub(r'([.?!] —? ?)([a-zàáǎāèéěēìíǐīòóǒōùúǔūǜǘǚǖ])', lambda m: m.group(1) + m.group(2).upper(), t)
    t = t.replace('Nǐhǎo ma', 'Nǐ hǎo ma').replace('xìng wáng', 'xìng Wáng')
    return t[:1].upper() + t[1:]

mine = {}
for f in ('vd-hsk1.tsv', 'vd-hsk2.tsv'):
    for l in open(os.path.join(T, f), encoding='utf-8'):
        p = l.rstrip('\n').split('\t')
        if len(p) == 4: mine[p[0]] = p[1:]
prep = {}
if len(sys.argv) > 1:
    for r in csv.DictReader(open(sys.argv[1], encoding='utf-8-sig')):
        prep[r['hanzi']] = r

def short(m):
    segs = [s.strip() for s in m.split(';') if s.strip() and not s.strip().startswith('(LT')]
    segs = [re.sub(r'\s*\(LT:[^)]*\)', '', s) for s in segs]
    return '; '.join(segs[:3])

levels = {}
for r in rows:
    hz, pin, hv, nghia, tl, lv, chu, nhom, bai = (r + [''] * 9)[:9]
    if lv not in ('HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6'): continue
    w = {'h': hz, 'p': pin, 'v': hv.lower(), 'm': short(nghia)}
    if hz in mine:
        m, zh, vi = mine[hz]; w['m'] = m; w['e'] = [zh, py(zh), vi]
    elif hz in prep:
        q = prep[hz]; w['m'] = q['nghia']
        ex = (q.get('vidu') or '').split('||')[0].split('|')
        if len(ex) == 3: w['e'] = [x.strip() for x in ex]
        if q.get('meonho'): w['n'] = q['meonho']
        if q.get('hanviet'): w['v'] = q['hanviet'].lower()
    b = bai.split(' · ', 1)[1] if ' · ' in bai else bai
    levels.setdefault(lv, []).append((b, w))

for lv, items in levels.items():
    lessons, idx = [], {}
    for b, w in items:
        if b not in idx: idx[b] = len(lessons); lessons.append({'t': b, 'w': []})
        lessons[idx[b]]['w'].append(w)
    json.dump(lessons, open(os.path.join(OUT, lv.lower() + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    n = sum(len(x['w']) for x in lessons); e = sum(1 for x in lessons for w in x['w'] if 'e' in w)
    print(lv, len(lessons), 'bài', n, 'từ', e, 'ví dụ')

st = {}
for l in open(os.path.join(T, 'truyen-chu.tsv'), encoding='utf-8'):
    p = l.rstrip('\n').split('\t')
    if len(p) == 2: st[p[0]] = p[1]
json.dump(st, open(os.path.join(OUT, 'truyen.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('truyện chữ', len(st))

# ---- Giáo trình Hán ngữ: từ mới theo bài (lấy từ OCR sách, xem buildgt), câu ví dụ lấy từ bài khóa ----
RAW = '/mnt/project-files/on-luot/gt-raw.json'
if os.path.exists(RAW):
    raw = json.load(open(RAW, encoding='utf-8'))
    hskw = {w['h']: w for lv in ('hsk1', 'hsk2', 'hsk3') for l in json.load(open(os.path.join(OUT, lv + '.json'), encoding='utf-8')) for w in l['w']}
    counts, nles, khoa = [0] * 7, [0] * 7, {}
    for b, d in sorted(raw.items()):
        ls = d['lessons']
        for l in ls:
            for w in l['w']:
                ez = w.pop('ez', None)
                if ez and ez[1]: w['e'] = [ez[0], py(ez[0]), ez[1]]
                elif w['h'] in hskw and 'e' in hskw[w['h']]: w['e'] = hskw[w['h']]['e']
                if w['h'] in hskw and hskw[w['h']].get('n'): w['n'] = hskw[w['h']]['n']
        json.dump(ls, open(os.path.join(OUT, 'gt%s.json' % b), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        counts[int(b)] = sum(len(l['w']) for l in ls); nles[int(b)] = len(ls); khoa['gt' + b] = d['khoa']
        print('Quyển', b, nles[int(b)], 'bài', counts[int(b)], 'từ', sum(1 for l in ls for w in l['w'] if 'e' in w), 'ví dụ')
    a = open(os.path.join(ROOT, 'on-tap', 'app.js'), encoding='utf-8').read()
    a = re.sub(r'const GT_COUNT = \[[^\]]*\], GT_LESSONS = \[[^\]]*\];', 'const GT_COUNT = %s, GT_LESSONS = %s;' % (json.dumps(counts), json.dumps(nles)).replace(',', ', ') if False else 'const GT_COUNT = %s, GT_LESSONS = %s;' % (json.dumps(counts), json.dumps(nles)), a)
    open(os.path.join(ROOT, 'on-tap', 'app.js'), 'w', encoding='utf-8').write(a)
    # File bài khóa: KHÔNG đưa lên repo, chỉ lưu vào thư mục dự án / máy người dùng
    json.dump({'type': 'onluot-baikhoa', 'books': khoa}, open('/mnt/project-files/on-luot/bai-khoa-giao-trinh-han-ngu.json', 'w', encoding='utf-8'), ensure_ascii=False)
