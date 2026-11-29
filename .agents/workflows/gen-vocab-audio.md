# Quy trình tạo audio "Nghe rảnh tay" bằng Gemini TTS — Hazi-Viet

Áp dụng riêng cho mục Nghe rảnh tay tại `vocabulary.html#audio`. Độc lập với
Listening Pilot và mọi dự án khác.

## Nguyên tắc bất biến

1. Một nhóm = một bài trong `data/vocabulary/hanzii-course.json`
   (`lessons[].id`, ví dụ `hanzii-l1-b01`), 6–24 từ. Một file duy nhất:
   `audio/vocab/<group_id>.mp3`. Đúng 1 lần gọi API cho mỗi file.
2. Kịch bản là VĂN BẢN THUẦN: không ký hiệu Markdown, không dấu sao, không
   ngoặc chú thích, không ghi chú sân khấu. Mọi thứ trong file kịch bản đều
   bị đọc thành tiếng.
3. Mô tả tông giọng giáo viên Trung-Việt KHÔNG nằm trong lời đọc. Nó đi
   riêng ở annotation gắn trên khối text trong `scripts/gen_tts.py`:
   `{"type": "speech_metadata", "style": ...}` (đúng schema SDK đã kiểm
   chứng 2026-11-29; giọng nằm ở
   `generation_config.speech_config.speakers[].voice`).
4. BẮT BUỘC dừng gửi toàn văn kịch bản cho Bui duyệt. Chỉ khi Bui nhắn "OK"
   mới được gọi API. Bản nháp làm việc: `.tmp_<group_id>_script.txt` ở gốc
   repo (đã chặn trong .gitignore). Bản đã duyệt lưu tại
   `audio/vocab/scripts/<group_id>.txt`.
5. Gặp lỗi 429: dừng ngay, không retry, báo lại và chờ.
6. Tạo thử lần đầu bằng `--lite` trên nhánh preview, gửi file nghe thử,
   **STYLE khóa verbatim (chốt 2026-11-29):** biến `STYLE` trong
   `scripts/gen_tts.py` là chỉ dẫn tiếng Anh ngắn yêu cầu đọc nguyên văn
   tuyệt đối, cấm tự thêm từ đệm/chuyển ý; không dùng mô tả nhập vai tự
   do kiểu "như đang kèm một người bạn học..." vì model dễ tự chêm lời.
   **Bản chốt phát hành dùng model chính thức `gemini-3.8-flash-tts`**
   (không `--lite`) vì bản Flash bám văn bản nguyên văn chặt hơn; bản
   Lite chỉ để nghe thử nhanh trong quá trình duyệt kịch bản. **Sau khi
   tạo MP3, bắt buộc chép kiểm tra toàn bộ file** (đầu, giữa, cuối —
   không chỉ một đoạn) và xác nhận 0 lần các cụm cấm ("nghĩa là",
   "ví dụ nhé", "nhắc lại nhé"...) rồi mới gửi cho Bui; khi gửi phải
   ghi rõ dung lượng byte và thời lượng chính xác để tránh nhầm file cũ
   cùng tên còn nằm trong cuộc trò chuyện.
   chỉ merge sau khi Bui nghe và duyệt.

## Nhịp đọc chuẩn (nghe rảnh tay tự nhiên, ít lời thừa)

Nguyên tắc lớn: kịch bản nghe như một người đang nói chuyện, không như
máy đọc biểu mẫu. Khoảng nghỉ tạo bằng dấu chấm và xuống dòng, KHÔNG tạo
bằng cụm báo hiệu.

- Các cụm báo hiệu máy móc — "từ tiếp theo là", "nghĩa là", "ví dụ nhé",
  "nhắc lại nhé" — mỗi cụm chỉ xuất hiện tối đa 1–2 lần trong cả bài và
  tuyệt đối không lặp ở 2 từ liền nhau. Mặc định là không dùng.
- Nhịp mặc định gọn cho mỗi từ, nói thẳng không dẫn:
  đọc từ tiếng Trung → nghỉ → nói thẳng nghĩa tiếng Việt (kèm âm
  Hán-Việt nếu có nguồn) → đọc thẳng câu ví dụ tiếng Trung rồi câu dịch
  tiếng Việt → nghỉ → đọc chốt lại từ tiếng Trung một lần, không nói
  "nhắc lại nhé".
- Âm Hán-Việt chỉ lấy từ dữ liệu có sẵn (`learningVi.sinoViet` theo từng
  chữ trong `data/hsk*-core.json`, ghép theo từ), không tự bịa. Mọi câu
  ví dụ tiếng Trung đều phải có câu dịch tiếng Việt đi kèm ngay sau.
- Nếu câu ví dụ trùng y hệt từ gốc thì bỏ qua ví dụ, chỉ đọc từ → nghĩa
  → chốt từ, để tránh nghe lặp ba lần cùng một âm (tiền lệ: 不客气,
  对不起, 没关系 ở Bài 1).
- Số trong phần tiếng Việt (câu dịch, câu dẫn) luôn viết bằng chữ —
  "hai mươi hai", không viết "22" — để TTS đọc đúng và tự nhiên (quy
  tắc chốt 2026-11-29 từ Bài 2, từ 号).
- Nếu nghĩa tiếng Việt đã trùng đúng âm Hán-Việt của từ thì không đọc
  cụm "âm Hán Việt là..." nữa, tránh thừa lời (tiền lệ: 学生 nghĩa là
  Học sinh ở Bài 1).
- Gom nối tự nhiên 2–3 từ có liên hệ gần nhau thành một mạch dẫn ngắn
  thay vì tách rời từng mục: cặp gần nghĩa hoặc đối lập (như 他/她),
  từ cùng chủ đề, cùng họ từ. Trong mạch gom vẫn giữ đủ nhịp từng từ:
  từ → nghĩa → ví dụ → chốt từ.
- Chỉ chèn một câu dẫn chuyển nhịp ngắn sau mỗi 3–4 từ để giữ sinh động,
  câu dẫn phải đa dạng và không chứa các cụm báo hiệu bị hạn chế ở trên.
- Ngân sách độ dài: tổng thời lượng mỗi file, kể cả bài 20–24 từ, gọn
  trong 3 đến 4,5 phút, tối đa không quá 5 phút. Muốn gọn thì rút ngắn
  câu dẫn và chọn ví dụ ngắn nhất trong dữ liệu, không cắt nghĩa hay
  bỏ ví dụ của từ.
- Mở đầu mỗi file: chào ngắn + nói rõ chủ đề nhóm + nhắc người nghe
  không cần nhìn màn hình, tối đa 2–3 câu. Kết thúc: 1–2 câu ngắn.

Nếu nhắc tên bộ thủ: dùng đúng âm Hán-Việt chuẩn theo `data/radicals-vi.json`
(ví dụ 亻 đọc là Nhân, không đọc theo hình dạng).

## Các bước thực hiện

1. Chọn nhóm theo thứ tự bài trong khóa học (HSK1 bài 1 trở đi), trừ khi
   Bui chỉ định nhóm khác.
2. Soạn kịch bản từ dữ liệu bài: `hanzi`, `meaning`, `examples[0]` ngắn,
   âm Hán-Việt nếu có nguồn. Lưu `.tmp_<group_id>_script.txt`.
3. Tự kiểm: không ký hiệu Markdown, không dấu gạch chéo trong nghĩa
   (đổi thành "hoặc"), ví dụ Trung luôn có nghĩa Việt, số từ khớp bài.
4. Chạy kiểm tra khô:
   `.venv/bin/python scripts/gen_tts.py .tmp_<group_id>_script.txt --dry-run`
5. Gửi toàn văn kịch bản cho Bui, DỪNG LẠI chờ duyệt.
6. Sau khi có "OK": lưu bản duyệt vào `audio/vocab/scripts/<group_id>.txt`,
   tạo MP3 trên nhánh preview:
   `.venv/bin/python scripts/gen_tts.py audio/vocab/scripts/<group_id>.txt --lite -o audio/vocab/<group_id>.mp3`
   (bản chính thức sau này bỏ `--lite`).
7. Cập nhật `audio/vocab/manifest.json`: thêm nhóm với `status: "ready"`,
   model, voice, ngày tạo. Gửi file MP3 cho Bui nghe thử trước khi merge.
8. Giao diện: nhóm có trong manifest và file tồn tại thì phát MP3 bằng
   thẻ audio (phát liên tục, tốc độ 0.75x / 1x / 1.25x qua playbackRate);
   nhóm chưa có MP3 tự động dùng nguyên cơ chế Web Speech API cũ
   (`js/vocabulary-audio.js`), không thay đổi hành vi, không lỗi.

## Quy trình push tách đôi (bắt buộc vì giới hạn công cụ)

Bối cảnh: Bui dùng Muse trên web Android, không chạy `git push` trong
sandbox được. GitHub connector của Muse chỉ đẩy được file văn bản
(Contents API, trần 1 MB; `push_files` cấm nội dung nhị phân), còn
`git push` từ shell của Muse không có credential. Vì vậy luôn push
tách đôi, không tìm đường vòng:

1. Muse dùng GitHub connector đẩy toàn bộ file văn bản lên đúng nhánh
   preview: code, kịch bản đã duyệt, manifest, tài liệu. Bỏ qua hoàn
   toàn file MP3 nhị phân trong bước này.
2. Muse gửi file MP3 vào chat kèm đúng tên và đường dẫn đích
   `audio/vocab/<group_id>.mp3`.
3. Bui tải file MP3 từ chat rồi tự upload lên đúng nhánh preview đó
   qua GitHub Web (Add file → Upload files), đúng thư mục `audio/vocab/`.
4. Bui nhắn lại khi đã upload xong. Muse kiểm tra trên GitHub (file có
   mặt trên nhánh, đúng kích thước), rồi mới tạo PR và kiểm chứng như
   quy trình phát hành thường lệ. Merge vẫn cần Bui duyệt riêng.

## Môi trường

- `ffmpeg` bắt buộc (nén WAV sang MP3 mono 24 kHz, bitrate mặc định 48k).
  Script tự kiểm tra `shutil.which("ffmpeg")` trước khi gọi API.
- Môi trường ảo: `.venv` với `google-genai>=2.25.0`
  (cài lại: `.venv/bin/pip install -r scripts/requirements-tts.txt`).
- Nguồn khóa, theo thứ tự: biến môi trường `GEMINI_API_KEY` hoặc
  `GOOGLE_API_KEY`, file `.env` ở gốc repo, rồi kết nối Google Gemini
  trong Muse Secure Vault (connector `custom.google-gemini`). Không
  dán key vào chat, không commit `.env`.
