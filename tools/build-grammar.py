#!/usr/bin/env python3
"""Ghép điểm ngữ pháp bổ sung (tools/grammar-add.txt) vào content-grammar.js.
Giữ nguyên 26 bài gốc ở đầu file (tiến độ học lưu theo id), thêm nhóm cho từng bài và sắp xếp theo cấp → nhóm."""
import json, os, re
ROOT = os.path.join(os.path.dirname(__file__), '..')
JS = os.path.join(ROOT, 'content-grammar.js')
CATS = ['Câu cơ bản', 'Câu hỏi', 'Phó từ', 'Động từ năng nguyện', 'Trợ từ – thể', 'Giới từ', 'So sánh', 'Bổ ngữ', 'Câu đặc biệt', 'Câu phức']
OLD = {'g01': 'Câu cơ bản', 'g02': 'Câu hỏi', 'g03': 'Câu hỏi', 'g04': 'Trợ từ – thể', 'g05': 'Phó từ', 'g06': 'Câu cơ bản',
       'g07': 'Trợ từ – thể', 'g08': 'Trợ từ – thể', 'g09': 'Trợ từ – thể', 'g10': 'Động từ năng nguyện', 'g11': 'So sánh',
       'g12': 'Bổ ngữ', 'g13': 'Câu phức', 'g14': 'Câu phức', 'g15': 'Câu phức', 'g16': 'Câu phức', 'g17': 'Phó từ',
       'g18': 'Câu phức', 'g19': 'Câu đặc biệt', 'g20': 'Câu đặc biệt', 'g21': 'Bổ ngữ', 'g22': 'Bổ ngữ', 'g23': 'Câu đặc biệt',
       'g24': 'Câu phức', 'g25': 'Giới từ', 'g26': 'Trợ từ – thể'}

items, cur, extra = [], None, {}
for n, line in enumerate(open(os.path.join(ROOT, 'tools', 'grammar-add.txt'), encoding='utf-8'), 1):
    line = line.rstrip('\n')
    if not line.strip() or line.startswith('#'): continue
    tag, _, body = line.partition(' ')
    if tag == '@':
        i, lv, c, t, f = [s.strip() for s in body.split(' | ', 4)]
        assert c in CATS, (n, c)
        cur = {'id': i, 'lv': int(lv), 'c': c, 't': t, 'f': f, 'x': '', 'ex': [], 'q': []}; items.append(cur)
    elif tag == '+':
        cur = {'ex': []}; extra[body.strip()] = cur
    elif tag == 'x:': cur['x'] = body.strip()
    elif tag == 'e:':
        p = [s.strip() for s in body.split(' | ')]; assert len(p) == 3, (n, p); cur['ex'].append(p)
    elif tag == 'q:':
        q, opts, a, e = [s.strip() for s in body.split(' || ')]
        o = [s.strip() for s in opts.split(' | ')]; assert len(o) >= 2 and 0 <= int(a) < len(o), n
        cur['q'].append({'q': q, 'o': o, 'a': int(a), 'e': e})
    else: raise SystemExit(f'Dòng {n} không hiểu: {line}')
ids = [x['id'] for x in items]; assert len(ids) == len(set(ids)) and not set(ids) & set(OLD)
for x in items: assert x['x'] and len(x['ex']) >= 2 and len(x['q']) >= 2, x['id']

src = open(JS, encoding='utf-8').read()
base = src[:src.index('\n];\n') + 4]          # 26 bài gốc
base = base.replace('/* Ngữ pháp HSK 1–3.', '/* Ngữ pháp HSK 1–4.')
out = base + '\n/* Bài bổ sung: sinh từ tools/grammar-add.txt bằng tools/build-grammar.py, đừng sửa tay phần dưới */\n'
out += 'window.GRAMMAR.push(\n' + ',\n'.join(json.dumps(x, ensure_ascii=False) for x in items) + '\n);\n'
out += 'window.GRAMMAR_CATS = ' + json.dumps(CATS, ensure_ascii=False) + ';\n'
out += '(() => { const old = ' + json.dumps(OLD, ensure_ascii=False) + ';\n'
out += '  const extra = ' + json.dumps({k: v['ex'] for k, v in extra.items()}, ensure_ascii=False) + ';\n'
out += '  for (const g of window.GRAMMAR) { g.c = g.c || old[g.id] || "Câu cơ bản"; if (extra[g.id]) g.ex.push(...extra[g.id]); }\n'
out += '  const ci = c => window.GRAMMAR_CATS.indexOf(c), n = g => +g.id.slice(1);\n'
out += '  window.GRAMMAR.sort((a, b) => a.lv - b.lv || ci(a.c) - ci(b.c) || n(a) - n(b)); })();\n'
open(JS, 'w', encoding='utf-8').write(out)
from collections import Counter
print('thêm', len(items), 'bài; theo cấp', sorted(Counter(x['lv'] for x in items).items()))
