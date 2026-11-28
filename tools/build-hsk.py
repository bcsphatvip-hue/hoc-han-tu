#!/usr/bin/env python3
"""Chuyển file từ vựng HSK 2025 chia chủ đề (CSV) thành data/hsk2025.tsv cho phần Lộ trình.
Cách chạy: python3 tools/build-hsk.py <hsk2025-tat-ca-theo-chu-de.csv>"""
import csv, sys, os
src = sys.argv[1]
out = os.path.join(os.path.dirname(__file__), '..', 'data', 'hsk2025.tsv')
clean = lambda s: (s or '').replace('\t', ' ').replace('\n', ' ').strip()
with open(src, encoding='utf-8-sig') as f, open(out, 'w', encoding='utf-8') as o:
    n = 0
    for r in csv.DictReader(f):
        o.write('\t'.join(clean(r[k]) for k in ['hanzi', 'pinyin', 'hanviet', 'nghia', 'tuloai', 'hsk_cap', 'chu_de_lon', 'nhom_nho', 'bai_hoc']) + '\n')
        n += 1
print(n, 'từ')
