# Nguồn dữ liệu và giấy phép

Mã nguồn app Học Hán Tự do Claude viết cho người dùng. Dữ liệu đi kèm lấy từ các dự án mở sau:

| Dữ liệu | Thư mục | Nguồn | Giấy phép |
|---|---|---|---|
| Từ điển Trung – Việt (122.596 mục) | `data/dict.txt` | [CVDICT](https://github.com/ph0ngp/CVDICT) của Phong Phan, dịch từ [CC-CEDICT](https://cc-cedict.org/) (MDBG) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Âm Hán Việt (9.884 chữ) | `data/hanviet.txt` | Hán Việt tự điển của Thiều Chửu, bản số hóa trong [catusf/tudien](https://github.com/catusf/tudien) | CC0 |
| Cấu tạo chữ, bộ thủ (9.574 chữ) | `data/chars.txt` | [Make Me a Hanzi](https://github.com/skishore/makemeahanzi) `dictionary.txt` (Shaunak Kishore, từ Unihan và CJKlib) | LGPL v3 trở lên, xem `data/LICENSE-makemeahanzi.txt` |
| Tên 214 bộ thủ | `data/bothu.txt` | Soạn theo cách gọi Hán Việt thông dụng (`tools/build-chars.py`) | Thuộc mã nguồn app |
| Lộ trình HSK 2025 (10.896 từ, 631 bài) | `data/hsk2025.tsv` | Danh sách từ đề cương HSK 3.0, chia chủ đề theo 同义词词林扩展版 | Dùng để học tập |
| Font chữ Hán viết tay | `fonts/kai/` | [LXGW WenKai GB Screen](https://github.com/lxgw/LxgwWenKai-Screen) (bản web tách nhỏ từ npm `lxgw-wenkai-screen-webfont`) | SIL OFL 1.1, xem `fonts/kai/OFL.txt` |
| Font chữ Hán hiện đại | `fonts/noto-sans-sc.woff2` | [Noto Sans SC](https://github.com/notofonts/noto-cjk), cắt còn 4.067 chữ (HSK + GB2312 cấp 1) | SIL OFL 1.1, xem `fonts/OFL-NotoSansSC.txt` |
| Thứ tự nét viết (4.188 chữ) | `lib/hanzi-writer.min.js`, `data/strokes/` | [Hanzi Writer](https://github.com/chanind/hanzi-writer) (David Chanin, MIT) và dữ liệu nét `hanzi-writer-data` từ Make Me a Hanzi | Thư viện: MIT. Dữ liệu nét: Arphic Public License, xem `data/strokes/ARPHICPL.TXT` |
| Giọng đọc người thật (8.569 từ HSK) | `audio/`, `data/audio.txt` | [audio-cmn](https://github.com/hugolpz/audio-cmn) của Hugo Lopez, giọng Yue Tan | [CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/) |
| Hình minh họa tự gợi ý (emoji) | `data/emoji.txt` | Chú thích emoji tiếng Trung, tiếng Việt của [Unicode CLDR](https://cldr.unicode.org/) (`cldr-annotations-full`), lọc bằng `tools/build-emoji.py` | [Unicode License v3](https://www.unicode.org/license.txt), xem `data/LICENSE-unicode-cldr.txt` |

Ghi chú:
- Nghĩa trong CVDICT được dịch có hỗ trợ của máy nên có thể còn chỗ chưa chính xác.
- `data/dict.txt` đã được chuyển định dạng (pinyin số → pinyin có dấu, tham chiếu `个[ge4]` → `个 (gè)`), vẫn theo giấy phép CC BY-SA 4.0.
- File âm thanh được đổi tên theo chữ Hán (`audio/学习.mp3`), nội dung giữ nguyên.
- Script chuyển đổi: `tools/build-data.py`, `tools/build-chars.py`, `tools/build-hsk.py`, `tools/build-emoji.py`.
