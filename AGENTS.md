# HAZI-VIET — chế độ tiếp tục nhanh

## Nguồn và quyền
GitHub `bohoa96tb/hazi-viet` là nguồn chính. Biên soạn trên `content/vocabulary-2224`, phát hành từ `main`.
Người dùng đã cho phép biên soạn, sửa dữ liệu/code cần thiết, commit, cập nhật main và triển khai GitHub Pages sau kiểm tra. Không hỏi lại quyền này. Không force-push, xóa lịch sử/dữ liệu hoặc đổi quyền/hosting.

## Mỗi khi người dùng nhắn “Tiếp tục”
1. Đọc HEAD mới nhất của hai nhánh, file này và `checkpoint.json`. Ghim mọi lần đọc của đợt vào SHA đã quan sát. Không đọc lịch sử commit, toàn bộ mã nguồn, toàn bộ từ vựng hoặc phân tích lại kiến trúc thường lệ.
2. Checkpoint gọn chỉ là chỉ mục dẫn đường; `progress.json` và baseline cố định `tools/vocabulary/baseline.json` vẫn là nguồn tiến độ. Đối chiếu sourceBlobs với blob SHA tại HEAD. Nếu khớp, dùng nextIds/nextOrdinal để đọc đúng dữ liệu cần làm. Nếu lệch, đọc lại các nguồn tiến độ và tái tạo checkpoint; không tin số cũ. Không dùng sourceSnapshotCommit làm HEAD hiện tại.
3. Đọc chuẩn `docs/CONTENT_STANDARD.md`, schema `docs/CONTENT_SCHEMA_V2.md` và chỉ các file liên quan đến đợt. Trong cùng phiên chỉ đọc lại file nếu SHA đổi. Prompt đầy đủ `docs/PROMPT_TIEP_QUAN_DU_AN_2224.md` dùng khi thiếu yêu cầu; handoff và release là tài liệu lịch sử, không thay tiến độ hiện hành.
4. Chọn các ID chưa hoàn thành liên tiếp theo baseline 2.224 mục. 10 mục có sẵn ngoài baseline không tính vào 2.224; toàn khóa 2.234 mục. Không nhầm ordinal với sourceIndex. Tự đánh giá độ khó từng từ trước khi viết và lưu đánh giá ở tệp batch (metadata biên tập, không thêm trường bắt buộc vào lesson). Nhóm chủ yếu đơn giản thử 40–50 mục; trung bình thử 25–35; phức tạp thử 15–25. Đây là mục tiêu linh hoạt; chọn ít hơn nếu cần để bảo đảm chất lượng. Đợt hỗn hợp xét cả những từ khó, không bỏ qua ID để gom từ dễ. Áp dụng độ dài linh hoạt theo docs/CONTENT_STANDARD.md; không bỏ trường hoặc giảm số thành phần bắt buộc để tăng số lượng.
5. Giữ chuẩn V2: nghĩa/cách dùng/bẫy đầy đủ, đúng hai câu chính theo chuẩn, bài luyện và đáp án tách riêng, gợi ý tự dùng và audio. Đọc chuẩn để biết toàn bộ yêu cầu; không xem danh sách tóm tắt này là thay thế. Giữ ID, thứ tự, tính năng và tiến độ học. Sửa bài cũ không tính là mục mới.
6. Chạy kiểm thử cần thiết cho thay đổi và phần phụ thuộc. Dùng `node tools/vocabulary/process-batch.mjs apply <batch-path>` theo cú pháp công cụ hiện hành và `node tools/vocabulary/process-batch.mjs verify` khi thay nội dung/tiến độ: kiểm tra máy trên dữ liệu toàn khóa để bảo vệ hash/ID không phải yêu cầu đọc lại toàn bộ nội dung bằng mô hình. Kiểm schema/ngôn ngữ từng bài mới; kiểm renderer/audio/đáp án liên quan bằng công cụ hiện có. Chỉ kiểm cú pháp JS khi JS thay đổi; `git diff --check` cho diff. Thay tài liệu đơn thuần chỉ cần kiểm tài liệu/đường dẫn/checkpoint liên quan. Không chạy lại cùng kiểm thử đã đạt nếu không có thay đổi hoặc nghi vấn mới. Không gọi schema validation là phản biện giáo viên.
7. Lưu nội dung, tiến độ và checkpoint trong cùng commit khi khả thi. Tái tạo checkpoint từ progress/baseline đã cập nhật; sourceBlobs phải là blob SHA đúng của các nguồn trong tree mới. Không ghi SHA tự tham chiếu. Commit phải có parent là HEAD đã kiểm; cập nhật ref fast-forward với expected SHA. Nếu HEAD đổi, đọc thay đổi liên quan và tích hợp an toàn; không ghi đè.
8. Cập nhật main đã được cho phép. Xác minh file/tree liên quan sau ghi. Kiểm GitHub Pages bằng workflow run có head_sha đúng commit phát hành (không chỉ run mới nhất, không chỉ workflow PR). Phân biệt đã lưu GitHub, đang triển khai, triển khai thành công, và dữ liệu live đã xác minh. Với thay đổi học liệu, kiểm các bài mới/dữ liệu liên quan trên website thật. Ghi bằng chứng đã quan sát; không báo thành công khi pending hoặc chưa kiểm.
9. Cuối lượt chỉ báo: số mục mới hoàn thành, tổng tiến độ, commit, trạng thái phát hành và lỗi nếu có.

## Ưu tiên hiện hành

Khi `review-checkpoint.json.workMode` là `review-existing-first`, quy tắc rà soát ở trên được ưu tiên hơn quy trình chọn ID baseline trong mục 4. Không tự bổ sung từ mới khi còn bài đủ cấu trúc chưa được rà.

## Khi nào rà soát sâu
Chỉ mở rộng phạm vi khi xung đột commit, checkpoint sai, baseline/hash/ID lệch, cấu trúc thay đổi hoặc kiểm thử lỗi. Điều tra đúng phần gây lỗi trước. Không init lại baseline hay sửa hash để che lỗi. Không hạ chuẩn hoặc bỏ kiểm tính toàn vẹn để tăng tốc.

## Checkpoint
`checkpoint.json` là cache gọn có dấu vân tay nguồn, đợt cuối và nhóm tiếp theo; phải cập nhật mỗi đợt. Nếu thiếu hoặc cũ, tái tạo từ progress/baseline hiện hành. Không cần append dài vào handoff hay tạo commit chỉ để ghi SHA của chính nó.
Yêu cầu chỉ sửa/lưu quy trình hoặc bản thử thì hoàn thành đúng phạm vi; không tự tạo thêm đợt từ vựng.

## Cổng rà soát bài đã có

- `tools/vocabulary/review-checkpoint.json` là nguồn tiến độ riêng cho rà soát chất lượng; không dùng `progress.json.completedCount` để đại diện cho tiến độ này.
- Phạm vi rà soát là mọi bài đang đủ cấu trúc trong thứ tự `data/vocabulary/hanzii-course.json`, gồm cả V1, V2 và 10 mục ngoài baseline. Chỉ đánh dấu một ID là `reviewed` sau khi đã đọc nội dung, phân loại độ khó, kiểm tra nghĩa/cách dùng/bẫy/ví dụ/bài tập/đáp án và chạy kiểm tra liên quan.
- Metadata mỗi đợt phải lưu ID ổn định, ordinal rà soát, mức `dễ`/`trung bình`/`khó`, lý do, thay đổi hoặc kết luận giữ nguyên, nguồn và giới hạn kiểm chứng. Sửa bài cũ không tăng `completedCount`.
- `docs/PROJECT_STATUS.md` phải tách rõ tiến độ rà soát, tiến độ bổ sung còn thiếu và backlog giao diện.
- Khi cổng rà soát mở, mọi batch bổ sung từ ordinal 368 trở đi bị tạm dừng; chỉ chuyển lại sau khi rà soát xong hoặc người dùng đổi ưu tiên.

## Cổng an toàn trước cập nhật main

- Nếu có xung đột commit/merge, checkpoint bất thường hoặc kiểm thử lỗi: dừng cập nhật `main`, báo bằng chứng, bước đã xong và bước bị chặn. Không tự coi việc tái tạo checkpoint là đã giải quyết bất thường; phải xác minh nguyên nhân và tính toàn vẹn trước khi tiếp tục phát hành.
- HEAD đổi nhưng chưa có xung đột: fetch lại, đối chiếu thay đổi liên quan và kiểm tra lại phần bị ảnh hưởng trước khi fast-forward; không dùng bản kiểm thử của tree cũ để phát hành tree mới.
- Trước commit nội dung, đối chiếu checkpoint với nguồn: `completedIds` phải là tiền tố liên tục, không trùng của `baseline.orderedIds`; số hoàn thành bằng độ dài tiền tố; còn lại bằng 2.224 trừ số hoàn thành. `lastCompletedId`, `lastBatch`, `nextOrdinal` và `nextIds` phải khớp progress/baseline; kiểm hash bài hoàn thành và 10 bài ngoài baseline bằng công cụ verify. Không sửa số đếm thủ công để che thiếu bài.
- Tạo checkpoint từ các nguồn đã kiểm, ghi tạm rồi thay file một lần; sourceBlobs lấy bằng `git hash-object <path>` trên chính file sắp commit, không lấy nhầm blob HEAD cũ. Kiểm lại các blob trong tree commit trước khi push. Với đợt chỉ sửa tài liệu và nguồn tiến độ không đổi, giữ checkpoint nguyên trạng sau khi đối chiếu thành công.
- Kiểm thử chỉ đọc không được âm thầm thay dữ liệu. Trước push, kiểm diff chỉ gồm file đúng phạm vi, rồi dùng push fast-forward thông thường; đồng bộ nhánh biên soạn và main với cùng commit đã kiểm. Khi hai nhánh cùng điểm xuất phát, có thể push `--atomic` cả hai ref để tránh cập nhật một nửa; không force-push.
- Khi xác minh tiến độ, “hoàn thành” là nội dung đủ cấu trúc và hash hợp lệ theo kiểm thử hiện hành; không suy diễn thành đã phản biện ngôn ngữ hay đã thử âm thanh trên thiết bị thật.

## Giải thích linh hoạt theo độ khó

Từ đơn giản đi thẳng vào nghĩa/cách dùng, ví dụ tự nhiên phù hợp trình độ HSK; không kéo dài để đủ chữ. Từ trung bình làm rõ vị trí, kết hợp phổ biến và nhầm lẫn thực tế của người Việt. Từ phức tạp giải thích sâu bằng lời dễ hiểu, có so sánh gần nghĩa/cách dùng, tình huống thực tế và cách tránh lỗi. Không bịa bẫy hay quy tắc ngữ pháp. Ưu tiên chính xác, tự nhiên, dễ hiểu và dễ nhớ hơn số chữ. Giữ đủ schema V2, hai câu chính, 2–4 bài luyện/đáp án riêng, hai tình huống tự dùng/gợi ý riêng và kế hoạch audio. Chỉ cập nhật checkpoint sau khi bài hoàn chỉnh và kiểm thử đạt.

## Thực hành sau bài (hội thoại/video) — hiệu lực từ 2026-10-29

- Chuẩn đầy đủ: `docs/PRACTICE_STANDARD.md` (mẫu là bộ video pilot v6, `docs/LISTENING_PILOT.md`). Tiến độ riêng của công việc này: `docs/PRACTICE_CHECKPOINT.md`. Ba tiến độ tách bạch: biên soạn từ vựng (`progress.json`/`completedCount`) — tuyển chọn/hoàn thiện Thực hành (checkpoint Thực hành) — tiến độ học của người dùng (localStorage). Bổ sung video/bài tập nghe KHÔNG tăng `completedCount`.
- **Đợt bổ sung Thực hành đang hiệu lực**: tạm dừng biên soạn từ mới. Đi theo thứ tự HSK1 bài 1 → hết HSK1 → cấp tiếp theo; chỉ làm bài đã xong từ vựng (mọi từ có bài V2 hoàn chỉnh — đủ 24 mục từ không mặc nhiên là xong) mà chưa có Thực hành đạt chuẩn. Bài chưa xong từ vựng: ghi trạng thái + phần thiếu vào checkpoint, không tự làm từ vựng, chuyển bài kế tiếp. Bài đã có Thực hành đạt chuẩn: ghi nhận, bỏ qua.
- Điểm dừng khi biên soạn từ vựng (ngoài đợt bổ sung): một bài xong từ vựng thì dừng trước từ đầu tiên của bài kế, hỏi người dùng có làm Thực hành cuối bài đó không; chỉ làm khi được xác nhận; batch không vượt ranh giới bài.
- “Tiếp tục” hiểu theo trạng thái ở checkpoint Thực hành (đang dở việc gì thì làm tiếp việc đó; đang chờ xác nhận Thực hành thì là xác nhận; trong đợt bổ sung thì không chuyển sang từ mới). Một lượt “Tiếp tục” không vượt nhiều điểm dừng. Hành động đang chờ phải ghi ở checkpoint.

## Chuẩn hóa Hán tự (module học chữ) — hiệu lực từ 2026-11-05

- Quy chuẩn chính thức: `docs/HANZI_ANALYSIS_STANDARD.md`. Tiến độ:
  `docs/HANZI_ANALYSIS_CHECKPOINT.md` và `docs/hanzi-analysis-progress.json`
  (trục tiến độ riêng, không gộp với `progress.json` của từ vựng).
- Mẫu chữ 想 đã được chủ dự án duyệt (PR #61, merge `c9894ee`); các phiên sau
  không cần xin duyệt lại mẫu và không dùng commit mẫu làm mốc khôi phục.
- Màn hình học chữ chính thức có 4 bước: Hiểu chữ → Luyện viết → Từ & câu →
  Cách dùng. **Không khôi phục tab "Gốc chữ"** (đã xoá vì lặp lại Hiểu chữ);
  kiến thức từ nguyên/mẹo nhớ nằm trong bước Hiểu chữ.
- Khi người dùng nhắn "Tiếp tục" trong ngữ cảnh chuẩn hóa Hán tự: đọc quy
  chuẩn + checkpoint, kiểm HEAD, làm tiếp từ vị trí `next` trong file tiến
  độ (cấp thấp → cao, giữ thứ tự trong file dữ liệu), làm trọn một lô chất
  lượng trong phiên (kiểm thử → PR → merge → xác minh Pages + live), lưu
  checkpoint rồi dừng. Chủ dự án đã cho phép merge/phát hành các lô đạt
  kiểm tra trong phạm vi này.

## Audio "Nghe rảnh tay" — cổng QA bắt buộc

- Trước khi soạn transcript, sửa `scripts/gen_tts.py`, chạy Gemini TTS hoặc kiểm định/commit bất kỳ bài audio nào trong `audio/vocab/`, **BẮT BUỘC đọc và tuân thủ** `.agent/skills/hazi-audio-qa/SKILL.md` cùng `docs/AUDIO_PIPELINE_SOP.md`.
- Không ghi đè MP3 vào `audio/vocab/` hay commit lên `main` nếu chưa PASS 100% `scripts/check_transcript.py` và chưa qua nghe hậu kiểm trực tiếp đủ 5 tiêu chí trong skill `hazi-audio-qa`.
