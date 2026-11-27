# Nguồn dữ liệu và giấy phép

Mã nguồn app Học Hán Tự do Claude viết cho người dùng. Dữ liệu đi kèm lấy từ các dự án mở sau:

| Dữ liệu | Thư mục | Nguồn | Giấy phép |
|---|---|---|---|
| Từ điển Trung – Việt (122.596 mục) | `data/dict.txt` | [CVDICT](https://github.com/ph0ngp/CVDICT) của Phong Phan, dịch từ [CC-CEDICT](https://cc-cedict.org/) (MDBG) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Âm Hán Việt (9.884 chữ) | `data/hanviet.txt` | Hán Việt tự điển của Thiều Chửu, bản số hóa trong [catusf/tudien](https://github.com/catusf/tudien) | CC0 |
| Giọng đọc người thật (8.569 từ HSK) | `audio/`, `data/audio.txt` | [audio-cmn](https://github.com/hugolpz/audio-cmn) của Hugo Lopez, giọng Yue Tan | [CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/) |

Ghi chú:
- Nghĩa trong CVDICT được dịch có hỗ trợ của máy nên có thể còn chỗ chưa chính xác.
- `data/dict.txt` đã được chuyển định dạng (pinyin số → pinyin có dấu, tham chiếu `个[ge4]` → `个 (gè)`), vẫn theo giấy phép CC BY-SA 4.0.
- File âm thanh được đổi tên theo chữ Hán (`audio/学习.mp3`), nội dung giữ nguyên.
- Script chuyển đổi: `tools/build-data.py`.
