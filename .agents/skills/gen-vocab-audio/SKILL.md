---
name: gen-vocab-audio
description: Tạo file MP3 Gemini TTS cho mục Nghe rảnh tay (vocabulary.html#audio) của Hazi-Viet — 1 nhóm bài = 1 file = 1 lần gọi API, kịch bản thuần văn bản, bắt buộc duyệt kịch bản trước khi gọi API.
---

# Tạo audio Nghe rảnh tay bằng Gemini TTS

Đọc và tuân thủ toàn bộ `.agents/workflows/gen-vocab-audio.md` trước khi làm.

Tóm tắt cứng:

- Nhóm = 1 bài trong `data/vocabulary/hanzii-course.json`; file ra:
  `audio/vocab/<group_id>.mp3`; đúng 1 lần gọi
  `interactions.create(api_version="v1beta")` qua `scripts/gen_tts.py`.
- Kịch bản thuần văn bản, nhịp tự nhiên ít lời thừa: từ Trung → nghỉ →
  nói thẳng nghĩa Việt (+ Hán-Việt / ví dụ Trung kèm câu dịch Việt nếu
  dữ liệu bài có) → chốt lại từ Trung. Không dùng các cụm báo hiệu lặp
  ("nghĩa là", "ví dụ nhé", "nhắc lại nhé"); câu dẫn ngắn chỉ sau mỗi
  3–4 từ; gom 2–3 từ gần nhau thành một mạch. Mỗi file 3–4,5 phút,
  tối đa 5 phút. Không Markdown, không ghi chú.
- Tông giọng nằm ở annotations `speech_metadata/style`, không nằm trong lời đọc.
- Luôn `--dry-run` trước, gửi toàn văn kịch bản cho Bui, dừng chờ "OK".
  Chưa có "OK" thì không gọi API, không tạo MP3.
- Lỗi 429: dừng ngay, không retry.
- Lần thử đầu: `--lite`, nhánh preview, gửi file nghe thử trước khi merge.
- Nhóm chưa có MP3: giao diện giữ nguyên Web Speech API làm dự phòng.
- Push tách đôi: Muse đẩy file văn bản lên nhánh preview bằng GitHub
  connector (bỏ qua MP3 nhị phân); Bui tự upload MP3 lên đúng nhánh đó
  qua GitHub Web tại audio/vocab/, xong Muse mới tạo PR và kiểm tra.
