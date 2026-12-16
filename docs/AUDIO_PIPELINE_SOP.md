# SOP Sản xuất Audio "Nghe rảnh tay" (4 phần, 1-Request Multi-Speaker TTS)

> **BẮT BUỘC:** Trước khi soạn transcript, sửa `scripts/gen_tts.py`, chạy TTS hoặc kiểm định audio, phải đọc và tuân thủ toàn bộ quy tắc cứng (quy trình 2 vai đối lập, blacklist ngữ pháp & TTS, Canary Gate 1 bài và 5 tiêu chí Audio QA) tại [`.agent/skills/hazi-audio-qa/SKILL.md`](../.agent/skills/hazi-audio-qa/SKILL.md).

## Step 0: Bản đồ từ vựng tích lũy (`vocab_map`)
Sinh trực tiếp từ `data/vocabulary/hanzii-course.json` (không chép tay):
```bash
python scripts/build_vocab_map.py
```
Xuất ra:
- `data/vocab_map_hsk1.json` (HSK 1: 21 bài / 504 từ, nhân vật cố định: `小明` Tiểu Minh & `小兰` Tiểu Lan)
- `data/vocab_map_hsk2.json` (HSK 2: 32 bài / 764 từ, kế thừa nền 504 từ HSK 1, nhân vật cố định: `大明` Đại Minh & `小美` Tiểu Mỹ)

Mỗi bài `N` gồm: `lesson_id`, `lesson_number`, `title`, `new_words`, `cumulative_vocab`, `spiral_review_targets` (5–8 từ cốt lõi từ `N-1`, `N-2`, `N-4`; Bài 1 để rỗng), và `recurring_characters`.

## Bước 1: Soạn Transcript chuẩn 4 phần
Lưu tại `audio/vocab/scripts/<lesson_id>-summary.txt`:
- **Phần 1**: Ôn đủ 100% `new_words` theo cụm ngữ nghĩa, có chú thích ngắn thuần tiếng Việt cho cặp đồng âm/gần nghĩa. Cuối Phần 1 có thể có mục `Mở rộng nhanh` với tối đa 2–3 từ nối nếu thật sự cần.
- **Phần 2**: Mẫu câu ngắn & cặp đối đáp thực tế, đúng ngữ pháp HSK.
- **Phần 3**: 1–2 tiểu hội thoại ngắn tự nhiên giữa 2 nhân vật cố định, đọc 2 lượt (Lượt 1 chậm `0.8x`, Lượt 2 tốc độ tự nhiên `1.0x`).
- **Phần 4**: Tối thiểu 8 câu nghe phản xạ `Việt → [pause: 3.0s] → Trung`, khớp nghĩa 1-1.

## Bước 2: Kiểm tra tự động trước khi gọi TTS (BẮT BUỘC PASS 100%)
```bash
python scripts/check_transcript.py audio/vocab/scripts/<lesson_id>-summary.txt --lesson <lesson_id>
```
Bộ kiểm tra tự động chặn 3 nhóm lỗi:
1. **Phủ 100% `new_words`**: mọi từ mới phải có ở Phần 1 VÀ ít nhất 1 lần ở Phần 2–3.
2. **Chống vượt rào từ vựng**: mọi từ tiếng Trung trong Phần 2, 3, 4 chỉ được thuộc `cumulative_vocab[1..N]` + `recurring_characters` + tối đa 3 từ nối đã khai báo ở mục `Mở rộng nhanh`.
3. **Kỹ thuật audio**: không lẫn chữ Hán hoặc ký tự pinyin trong dòng `[VOICE_VI]`; đủ câu Phần 4 kèm `[pause: 3.0s]`; không dùng từ đệm thừa (`"là như sau"`, `"nghĩa là"`, `"ví dụ nhé"`, `"nhắc lại nhé"`).

## Bước 3: Tạo MP3 bằng đúng 1 request Gemini Multi-Speaker TTS + Hậu kiểm cục bộ
```bash
python scripts/gen_tts.py audio/vocab/scripts/<lesson_id>-summary.txt -o audio/vocab/<lesson_id>.mp3
```
- **Đúng 1 API request duy nhất** (`gemini-3.8-flash-tts`, mono 24 kHz, bitrate `48k`), không retry khi gặp 429.
- **Speaker1 (`Kore`)**: ghim cứng giọng nữ miền Bắc chuẩn Hà Nội xuyên suốt 100% bài (đọc toàn bộ tiếng Việt + vai nữ Phần 3).
- **Speaker2 (`Charon`)**: giọng nam tiếng Trung rõ thanh điệu (đọc từ/câu tiếng Trung chính + vai nam Phần 3 + đáp án Phần 4).
- **Hậu kiểm cục bộ (0 API request)**: xác nhận đúng 1 request, kiểm tra không cắt cụt câu kết, đo 8 khoảng lặng Phần 4 bằng `ffmpeg silencedetect` và tự động kéo giãn riêng các khoảng ngắn hơn `2.5s` lên đúng `3.0s` trước khi xuất MP3 cuối cùng.

## Bước 4: Cập nhật `audio/vocab/manifest.json`
Cập nhật thông số thực tế (`duration_sec`, `size_bytes`, `bitrate`, `created`, `model`, `voice`) của bài vừa tạo.
