#!/usr/bin/env python3
"""Tạo bảng gợi ý emoji minh họa theo từ (data/emoji.txt) từ chú thích emoji CLDR (Unicode License v3).
Mỗi dòng: z<TAB>từ tiếng Trung<TAB>emoji  hoặc  v<TAB>từ tiếng Việt<TAB>emoji.
Chỉ giữ từ khóa chỉ về đúng một emoji (hoặc là tên chính của emoji) để tránh minh họa sai.
Bảng chọn tay tools/emoji-manual.txt được ưu tiên.
Cách chạy: python3 tools/build-emoji.py <cldr zh annotations.json> <cldr vi annotations.json>"""
import json, sys, os, re
from collections import defaultdict

# Từ bị máy ghép sai nghĩa (đã rà tay), không gợi ý hình
STOP = set('中国 周末 阳光 收到 错误 打扰 背包 变化 请客 锻炼 景色 声音 图片 保护 地点 森林 冬天 秋天 原来 基本 漂亮 美丽 得分 这里 中间 部分 费用 收费 服务 通过 申请 证明 好笑 随便 幸福 感动'.split())

def pictographic(e):
    c = ord(e[0])
    if 0x1F200 <= c <= 0x1F2FF or 0x1F7E0 <= c <= 0x1F7FF: return False     # chữ Hán đóng khung, hình màu
    if c >= 0x1F300: return True
    if c in (0x2714, 0x2716, 0x2795, 0x2796, 0x2797, 0x27B0, 0x27BF): return False
    return 0x2600 <= c <= 0x27BF or c in (0x231A, 0x231B, 0x23F0, 0x23F3, 0x2B50, 0x2B55)

MANUAL = {}
for l in open(os.path.join(os.path.dirname(__file__), 'emoji-manual.txt'), encoding='utf-8'):
    if l.strip() and not l.startswith('#'):
        k, e = l.rstrip('\n').split('\t'); MANUAL[k] = e

def build(path, prefix, out):
    ann = json.load(open(path, encoding='utf-8'))['annotations']['annotations']
    cand = defaultdict(list)
    for e, a in ann.items():
        if re.search('[\U0001F3FB-\U0001F3FF]', e): continue      # bỏ màu da
        if not pictographic(e): continue                             # bỏ ký hiệu toán, chữ
        kws = set(k.strip().lower() for k in a.get('default', []) + a.get('tts', []))
        tts = set(k.strip().lower() for k in a.get('tts', []))
        for k in kws:
            cand[k].append((3 if k in tts else 1, len(kws), e))
    n = 0
    for k, lst in cand.items():
        lst.sort(key=lambda x: (-x[0], x[1]))
        best = lst[0]
        # Tiếng Trung: tên chính của emoji, hoặc từ khóa ≥ 2 chữ chỉ thuộc một emoji.
        # Tiếng Việt (dễ đồng âm): chỉ nhận khi đúng tên chính của emoji.
        if k in STOP or (prefix == 'z' and k in MANUAL): continue
        if best[0] == 3 or (prefix == 'z' and len(lst) <= 2 and len(k) >= 2):
            e = best[2] + ('\ufe0f' if len(best[2]) == 1 else '')     # buộc hiện dạng emoji màu
            out.write(f"{prefix}\t{k}\t{e}\n"); n += 1
    return n

zh, vi = sys.argv[1], sys.argv[2]
with open(os.path.join(os.path.dirname(__file__), '..', 'data', 'emoji.txt'), 'w', encoding='utf-8') as o:
    for k, e in MANUAL.items(): o.write(f"z\t{k}\t{e}\n")
    print('tay', len(MANUAL), 'zh', build(zh, 'z', o), 'vi', build(vi, 'v', o))
