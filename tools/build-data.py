#!/usr/bin/env python3
"""Tạo dữ liệu tra từ và phát âm cho app Học Hán Tự.

Nguồn (đều có giấy phép mở, ghi công trong CREDITS.md):
  - CVDICT (Phong Phan, CC BY-SA 4.0): nghĩa tiếng Việt   -> data/dict.txt
  - Thiều Chửu, Hán Việt tự điển (catusf/tudien, CC0): âm Hán Việt -> data/hanviet.txt
  - audio-cmn (giọng Yue Tan, CC BY-SA): phát âm người thật -> audio/*.mp3, data/audio.txt

Cách chạy: python3 tools/build-data.py CVDICT.u8 TudienThienChuu.tab <thư mục audio-cmn/24k-abr/hsk>
"""
import os, re, shutil, sys, unicodedata

TONES = {'a': 'āáǎà', 'e': 'ēéěè', 'i': 'īíǐì', 'o': 'ōóǒò', 'u': 'ūúǔù', 'ü': 'ǖǘǚǜ'}

def syl_to_mark(s):
    """'zhong1' -> 'zhōng', 'lu:4' -> 'lǜ', 'r5' -> 'r'."""
    m = re.fullmatch(r"([A-Za-zü:]+)([1-5])", s)
    if not m:
        return s.replace('u:', 'ü').replace('U:', 'Ü')
    body, tone = m.group(1).replace('u:', 'ü').replace('U:', 'Ü'), int(m.group(2))
    if tone == 5:
        return body
    low = body.lower()
    # quy tắc đặt dấu: a/e trước, rồi 'ou', còn lại nguyên âm cuối
    if 'a' in low: i = low.index('a')
    elif 'e' in low: i = low.index('e')
    elif 'ou' in low: i = low.index('o')
    else:
        idx = [k for k, ch in enumerate(low) if ch in 'aeiouü']
        if not idx: return body
        i = idx[-1]
    ch = low[i]
    mark = TONES[ch][tone - 1]
    if body[i].isupper(): mark = mark.upper()
    return body[:i] + mark + body[i + 1:]

def pinyin_marks(p):
    return ' '.join(syl_to_mark(s) for s in p.split())

REF = re.compile(r"([^\s|/\[\]]+)\|([^\s|/\[\]]+)\[([^\]]+)\]")   # 個|个[ge4]
REF1 = re.compile(r"([㐀-鿿]+)\[([a-zA-Z0-9: ]+)\]")       # 个[ge4]

def clean_sense(s):
    s = REF.sub(lambda m: f"{m.group(2)} ({pinyin_marks(m.group(3))})", s)
    s = REF1.sub(lambda m: f"{m.group(1)} ({pinyin_marks(m.group(2))})", s)
    s = s.replace('LT:', 'Lượng từ: ')
    return s.strip()

def build_dict(src, out):
    n = 0
    with open(src, encoding='utf-8') as f, open(out, 'w', encoding='utf-8') as o:
        for line in f:
            if line.startswith('#') or not line.strip():
                continue
            m = re.match(r"(\S+) (\S+) \[([^\]]*)\] /(.*)/\s*$", line)
            if not m:
                continue
            trad, simp, py, defs = m.groups()
            senses = [clean_sense(d) for d in defs.split('/') if d.strip()]
            o.write('\t'.join([simp, '' if trad == simp else trad, pinyin_marks(py), '/'.join(senses)]) + '\n')
            n += 1
    return n

def build_hanviet(src, out):
    n = 0
    with open(src, encoding='utf-8') as f, open(out, 'w', encoding='utf-8') as o:
        for line in f:
            if '\t' not in line:
                continue
            ch, body = line.rstrip('\n').split('\t', 1)
            if len(ch) != 1:
                continue
            readings = body.split('<br>', 1)[0]
            readings = [r.strip().lower() for r in readings.split('|') if r.strip()]
            readings = [unicodedata.normalize('NFC', r) for r in readings if re.fullmatch(r"[^\W\d_]+", r)]
            if readings:
                o.write(f"{ch}\t{','.join(dict.fromkeys(readings))}\n")
                n += 1
    return n

def copy_audio(src_dir, out_dir, index_out):
    os.makedirs(out_dir, exist_ok=True)
    words = []
    for name in sorted(os.listdir(src_dir)):
        m = re.fullmatch(r"cmn-([㐀-鿿]+)\.mp3", name)
        if not m:
            continue
        shutil.copyfile(os.path.join(src_dir, name), os.path.join(out_dir, m.group(1) + '.mp3'))
        words.append(m.group(1))
    with open(index_out, 'w', encoding='utf-8') as o:
        o.write('\n'.join(words) + '\n')
    return len(words)

if __name__ == '__main__':
    cvdict, tc, audio = sys.argv[1:4]
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    os.makedirs(os.path.join(root, 'data'), exist_ok=True)
    print('dict', build_dict(cvdict, os.path.join(root, 'data', 'dict.txt')))
    print('hanviet', build_hanviet(tc, os.path.join(root, 'data', 'hanviet.txt')))
    print('audio', copy_audio(audio, os.path.join(root, 'audio'), os.path.join(root, 'data', 'audio.txt')))
