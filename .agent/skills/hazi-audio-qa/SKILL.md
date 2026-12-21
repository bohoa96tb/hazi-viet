---
name: hazi-audio-qa
description: Mandatory quality-control skill for Hazi-Viet 4-part "Nghe rảnh tay" summary audio transcripts, Gemini Multi-Speaker TTS generation, and direct MP3 QA before committing to main. Use before drafting, editing, generating, or auditing any HSK audio lesson in hazi-viet.
---

# Hazi-Viet Audio QA — Quy tắc cứng sản xuất & kiểm định Audio "Nghe rảnh tay"

Mọi thao tác soạn transcript, chỉnh sửa `scripts/gen_tts.py`, chạy Gemini Multi-Speaker TTS hoặc kiểm định file MP3 trong `audio/vocab/` **BẮT BUỘC** tuân thủ đầy đủ 5 cổng dưới đây. Không bỏ qua bất kỳ cổng nào để tăng tốc.

---

## 1. Quy trình 2 vai đối lập (trước khi chạm vào TTS)

### Vai 1 — Scriptwriter (Soạn kịch bản)
Đọc trực tiếp từ `data/vocab_map_hsk1.json` / `data/vocab_map_hsk2.json` để soạn transcript chuẩn 4 phần:
- Phủ **100% `new_words`** của Bài N ở Phần 1 **VÀ** ít nhất 1 lần ở Phần 2–3.
- Mọi từ tiếng Trung ở Phần 2, 3, 4 chỉ được thuộc `cumulative_vocab[1..N]` + `recurring_characters` + tối đa 3 từ nối đã khai báo ở mục `Mở rộng nhanh` cuối Phần 1.
- Chủ động lồng tự nhiên **5–8 từ `spiral_review_targets`** của các bài trước vào Phần 2–3.
- Giữ xuyên suốt 2 nhân vật cố định của cấp HSK (HSK 1: `小明` Tiểu Minh [nam, `VOICE_ZH_B`] & `小兰` Tiểu Lan [nữ, `VOICE_ZH_A`]; HSK 2: `大明` & `小美`).

### Vai 2 — Native Chinese Critic (Phản biện độc lập — chỉ bắt lỗi, không tự du di)
Trước khi chạy `scripts/check_transcript.py`, bắt buộc phản biện toàn bộ transcript theo đúng **5 mục**:
1. **(a) Lượng từ**: kiểm từng danh từ có đi đúng lượng từ tự nhiên không (tuyệt đối không nhồi `个` bừa bãi).
2. **(b) Ly hợp từ & trật tự câu**: kiểm các động từ ly hợp (`开会`, `睡觉`, `下班`, `帮忙`, `唱歌`...) và trật tự thời gian–địa điểm–hành động.
3. **(c) Bổ ngữ kết quả / trạng thái / xu hướng**: kiểm bắt buộc có `得` khi đánh giá hành động, đúng vị trí tân ngữ địa điểm với bổ ngữ xu hướng kép (`回国外去`), không thiếu `了` hoặc `有`.
4. **(d) Logic hội thoại & khớp tuyệt đối Lượt 1–Lượt 2**: hội thoại phải mạch lạc theo bối cảnh; lời thoại tiếng Trung ở Lượt 1 (chậm `0.8x`) và Lượt 2 (tự nhiên `1.0x`) phải **khớp 100% từng câu, từng chữ**.
5. **(e) Khớp nghĩa 1-1 Phần 4**: đủ tối thiểu 8 câu nghe phản xạ `Việt → [pause: 3.0s] → Trung`, không trùng câu, không lệch nghĩa, không thêm/bớt định từ.

---

## 2. Blacklist lỗi ngữ pháp tiếng Trung (CẤM TUYỆT ĐỐI)

- **Cấm dịch word-by-word từ tiếng Việt (calque)**:
  - Cấm `不用谢谢` (dùng `不用谢` / `不用帮忙，谢谢` / `不客气`).
  - Cấm `我没哥哥` / `没弟弟` thiếu `有` khi phủ định sở hữu (phải là `我没有哥哥`).
  - Cấm `家人有五口人` (phải là `我家有五口人` hoặc dùng `口` với `喝一口水`).
  - Cấm `帮...去医院看病` (không dùng `帮` thay cho `陪`/`带`).
  - Cấm `放书在电脑下` / `放包在这里` (không đặt `在 + địa điểm` sau `放 + tân ngữ` mà thiếu `把`; dùng `放好书` hoặc `书在桌子上`).
  - Cấm `路上走去` / `路上走过去` (dùng `走路去` / `走过去`).
- **Cấm sai lượng từ**:
  - Cấm `两个事` (`两件事`), `两个票` / `四个车票` (`张`), `那个歌` (`那首歌` / `中文歌`), `一个话` (`一句话`), `一间饭店` (`一家饭店`; `间` chỉ dùng cho phòng/gian như `房间`, `洗手间`, `小商店`).
- **Cấm thiếu bổ ngữ hoặc sai ly hợp từ**:
  - Cấm `我做菜很快` / `我说中文很慢` / `我出门很快` (thiếu `得`).
  - Cấm `我开会了两小时` (ly hợp từ — phải là `开了两小时会`, hoặc tách vế `上午我开会，下午看两小时书`).
  - Cấm `回去国外` (phải là `回国外去`).
  - Cấm phương vị đơn âm tiết đứng trần làm chủ ngữ/tân ngữ nơi chốn như `左和右都有商店`, `东边和西`, `左、右、前我都看过` (phải dùng phương vị ghép `左边/右边/东边/西边` hoặc từ ghép chuẩn `左手/右手/东门/西门/门前`).
- **Cấm câu cụt vị ngữ & ghép cảnh phi logic**:
  - Cấm `你回吗` / `我回` (thiếu đích đến `回中国` / `回家` / `回来`).
  - Cấm `正在睡` đứng trơ cuối câu (phải có `呢` như `正在睡呢` hoặc `正在睡觉`).
  - Cấm `我的事最` (phó từ `最` không thể đứng một mình làm vị ngữ).
  - Cấm ghép cảnh nhạy cảm/phi logic như đặt `白花` (hoa trắng) cạnh `奶奶` (bà nội), điện thoại hỏng vẫn gọi, hay nửa đêm `零点零五分` khen `今天天很好`.

---

## 3. Blacklist lỗi kỹ thuật Gemini TTS (bài học thực tế đã xác minh)

- **Cấm câu dẫn tiếng Việt quá ngắn giữa 2 đoạn tiếng Trung**:
  - Cấm viết `"Hội thoại hai."` (đã xác minh bị Gemini TTS đọc thành âm tiếng Trung `"huì tuì èr"` / `"会话二"` ở 9 bài).
  - **BẮT BUỘC** dùng câu dẫn tiếng Việt đầy đủ: `"Bây giờ là hội thoại số hai."` hoặc `"Bây giờ chúng ta chuyển sang hội thoại số hai."`.
- **Cấm nhồi chỉ thị phủ định dài trong `scripts/gen_tts.py`**:
  - Cấm lặp lại các chỉ thị phủ định dài kiểu `"SPEAK STRICTLY IN ... ONLY — NEVER speak Chinese/Vietnamese..."` trên hàng trăm block (đã xác minh gây hồi quy làm TTS bỏ sót câu Phần 2/4 và cắt cụt đuôi).
  - **CHỈ dùng `STYLE_*` khẳng định ngắn gọn (~90 ký tự)**, ghim cứng 1 giọng vùng miền: Speaker1 (`Kore`) nữ miền Bắc chuẩn Hà Nội + Speaker2 (`Charon`) nam tiếng Trung chuẩn thanh điệu.
- **Cấm lỗi sạch văn bản tiếng Việt**:
  - Cấm lẫn bất kỳ chữ Hán hoặc ký tự pinyin có dấu thanh (`ā ē ī ō ū ǎ ě ǐ ǒ ǔ ü...`) bên trong dòng `[VOICE_VI]`.
  - Cấm các cụm từ đệm thừa: `"là như sau"`, `"nghĩa là"`, `"ví dụ nhé"`, `"nhắc lại nhé"`.
  - Cấm cụm dễ đọc líu: `"mục từ mới"` (thay bằng `"từ mới"`).
- **Cấm cặp đồng âm gây nhầm khi nghe thuần âm thanh**:
  - Không đặt cặp đồng âm như `他` và `她` (hoặc `他们` và `她们`) trong cùng một câu đơn tiếng Trung.

---

## 4. Cổng chặn cứng (Canary Gate & Audio QA trước khi commit lên `main`)

1. **Pre-TTS Gate**: Chạy `python scripts/check_transcript.py <file> --lesson <lesson_id>` phải **PASS 100%** (exit code `0`) trước khi gọi TTS.
2. **Canary Gate (bắt buộc thử 1 bài trước)**:
   - Hễ có bất kỳ thay đổi nào với `scripts/gen_tts.py` hoặc khi chuyển sang cấp HSK mới (ví dụ từ HSK 1 sang HSK 2): **BẮT BUỘC chạy test ĐÚNG 1 BÀI trước** và nghe hậu kiểm trực tiếp đạt 100% cả 5 tiêu chí dưới đây rồi mới được phép chạy tiếp các bài còn lại trong lô.
3. **Staging & Audio QA trực tiếp (KHÔNG đoán mò)**:
   - File MP3 mới luôn xuất ra thư mục staging trước (không ghi đè thẳng vào `audio/vocab/`).
   - **CHỈ ĐƯỢC** ghi đè vào `audio/vocab/<lesson_id>.mp3`, đồng bộ `audio/vocab/scripts/<lesson_id>-summary.txt`, cập nhật `audio/vocab/manifest.json` và commit lên `main` sau khi nghe hậu kiểm trực tiếp đạt đủ **5 tiêu chí**:
     1. Không bỏ sót bất kỳ từ/câu nào từ Phần 1 đến Phần 4.
     2. Không bị lỗi đọc tiếng Việt thành tiếng Trung (`"huì tuì èr"`) hoặc tự dịch thoại Trung sang tiếng Việt.
     3. Giọng dẫn tiếng Việt giữ ổn định 100% nữ miền Bắc chuẩn Hà Nội (không nhảy giọng Nam/miền Nam, không tráo vai nam–nữ Phần 3).
     4. Đủ **8/8 khoảng nghỉ Phần 4** dài `2.8s–3.1s` đặt đúng giữa câu hỏi tiếng Việt và đáp án tiếng Trung (không kéo giãn nhầm lời dẫn Phần 4 hoặc Phần 3).
     5. Đuôi câu kết đầy đủ, sạch sẽ, không bị cắt cụt.
4. **Quy tắc Quota & 429**:
   - Mỗi bài đúng **1 API request duy nhất**, nghỉ 15–20 giây giữa các bài.
   - Nếu gặp **HTTP 429 / `RESOURCE_EXHAUSTED`**: **DỪNG NGAY lập tức, tuyệt đối không retry**.

---

## 5. Ngân sách chú thích liên kết (áp dụng từ HSK 2 trở đi)

> **Phạm vi áp dụng:** Áp dụng bắt buộc từ **HSK 2 trở đi**; **giữ nguyên 21 file HSK 1 đã PASS** trong `audio/vocab/scripts_staging/` (không viết lại HSK 1 chỉ để thêm chú thích liên kết).

1. **Ngân sách cứng:** Tối đa **3–4 câu chú thích phân biệt** cho cả 1 bài MP3 (mỗi câu **dưới 20 từ**, thuần tiếng Việt, tuyệt đối không lẫn chữ Hán hay pinyin trong dòng `[VOICE_VI]`), chọn lọc theo đúng **thứ tự ưu tiên**:
   - **Ưu tiên 1 — Đồng âm / gần âm dễ nhầm với bài trước** (ví dụ `做`/`坐`, `在`/`再`, `买`/`卖`; tra trực tiếp trường `homophone_links` trong `data/vocab_map_hsk2.json`): nhắc thẳng nghĩa tiếng Việt của từ cũ và **1 dấu hiệu ngữ cảnh** để phân biệt.
   - **Ưu tiên 2 — Đa âm tự / biến điệu dễ đọc sai** (ví dụ `重`, `教`, `爱好`).
   - **Ưu tiên 3 — Cặp trái nghĩa hoặc gần nghĩa dễ nhầm cách dùng với bài cũ** (ví dụ `快`/`慢`, `做`/`干`, `会`/`能`).
2. **CẤM đưa vào MP3:**
   - **Không** đọc số bài/số từ kiểu `"giống từ ở Bài 4, số 17"` trong audio.
   - **Không** mô tả chi tiết nét Hán tự gần giống trong MP3 (phần trực quan bộ thủ/nét chữ và thẻ định vị `HSK X · Bài Y · Từ số Z` dành riêng cho giao diện web `vocabulary.html`) để giữ thời lượng an toàn `~4:30–5:30` trong đúng 1 request TTS.

---

## 6. Quy tắc cứng bổ sung HSK 2 (kiểm định thực tế hanzii-l2-b01, 2026-12-21)

1. **Khóa thời lượng an toàn 5:00–6:00:** Phần 2 chỉ viết **8–10 câu mẫu ngắn gọn** (1–2 vế ngắn, phủ đủ từ mới kết hợp Phần 3). Không viết 15–17 câu dài; trên 7 phút TTS rất dễ trộn ngôn ngữ Việt–Trung.
2. **Từ đa âm ở Phần 1:** KHÔNG BAO GIỜ đọc 1 âm rồi ghép nghĩa của 2 âm khác nhau. Chỉ chọn nghĩa đúng của bài (ví dụ `长` = dài; `得` bổ ngữ mức độ `de` không dịch là "phải" `děi`; `卡` ở HSK 2 chỉ dịch "thẻ"); nếu dạy cả 2 âm thì đọc tách biệt từng âm kèm nghĩa riêng. Câu liên kết đồng âm diễn đạt tự nhiên, tránh mơ hồ (ví dụ: "nghe giống từ 'vào' đã học", không viết "nghe giống từ chỉ vào").
3. **Cổng Audio QA soi Phần 3:** Bắt buộc nghe kỹ cả Lượt 1 và Lượt 2 Phần 3, chặn tuyệt đối lỗi TTS tự nhảy tiếng Việt giữa câu tiếng Trung.
4. **Kéo giãn pause Phần 4:** Script hậu xử lý phải bắt đúng điểm chuyển giọng Nữ (câu tiếng Việt) → Nam (đầu câu đáp án tiếng Trung); tuyệt đối không chèn khoảng lặng 3.0s vào giữa hai vế của cùng một câu đáp án tiếng Trung. Ứng viên pause phải có giọng trước là nữ rõ ràng (F0 ≥ 165 Hz) và độ rơi cao độ ≥ 20 Hz sang giọng nam.
