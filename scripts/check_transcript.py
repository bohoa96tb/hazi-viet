#!/usr/bin/env python3
"""Automated pre-TTS transcript validator for Hazi-Viet 4-part summary audio.

Checks:
  1. 100% new_words coverage in Part 1 AND at least once in Part 2–3.
  2. Strict cumulative vocabulary fence in Parts 2, 3, 4:
     Only cumulative_vocab[1..N] + recurring_characters + <=3 declared connectors
     from the "Mở rộng nhanh" block at the end of Part 1.
  3. Audio technical rules:
     - No Hanzi or Pinyin tone marks inside [VOICE_VI] segments.
     - Part 4 has >=8 reflex pairs (configurable), each with [pause: 3.0s].
     - No forbidden filler phrases ("là như sau", "nghĩa là", "ví dụ nhé", "nhắc lại nhé").

Usage:
  python scripts/check_transcript.py audio/vocab/scripts/hanzii-l1-b01-summary.txt --lesson hanzii-l1-b01
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parent.parent
MAP_HSK1 = REPO / "data" / "vocab_map_hsk1.json"
MAP_HSK2 = REPO / "data" / "vocab_map_hsk2.json"
COURSE_JSON = REPO / "data" / "vocabulary" / "hanzii-course.json"

CJK_RE = re.compile(r"[\u4e00-\u9fff]+")
# Pinyin-only diacritics that never appear in Vietnamese orthography
PINYIN_MARK_RE = re.compile(r"[āēīōūǖǘǚǜǎěǐǒǔüĀĒĪŌŪǕǗǙǛǍĚǏǑǓÜ]")
TAG_SPLIT_RE = re.compile(r"(\[(?:VOICE_[A-Z_]+|SPEED:\s*[0-9.]+x|pause:\s*[0-9.]+s)\])")
PAUSE_RE = re.compile(r"\[pause:\s*([0-9.]+)s\]")

FORBIDDEN_FILLERS = (
    "là như sau",
    "nghĩa là",
    "ví dụ nhé",
    "nhắc lại nhé",
)

MAX_CONNECTORS = 3


def load_lesson_from_maps(lesson_id: str) -> tuple[dict[str, Any], dict[str, Any]]:
    for map_path in (MAP_HSK1, MAP_HSK2):
        if not map_path.exists():
            continue
        data = json.loads(map_path.read_text(encoding="utf-8"))
        for lesson in data.get("lessons", []):
            if lesson["lesson_id"] == lesson_id:
                return lesson, data
    raise ValueError(f"Lesson {lesson_id!r} not found in vocab_map_hsk1.json / vocab_map_hsk2.json")


def build_course_word_index() -> dict[str, list[tuple[int, int, str]]]:
    """Map hanzi -> list of (level, lesson_number, lesson_id) for diagnostics."""
    index: dict[str, list[tuple[int, int, str]]] = {}
    if not COURSE_JSON.exists():
        return index
    course = json.loads(COURSE_JSON.read_text(encoding="utf-8"))
    words_by_id = {w["id"]: w["hanzi"].strip() for w in course.get("words", [])}
    for lesson in course.get("lessons", []):
        lv = int(lesson.get("level", 0))
        num = int(lesson.get("number", 0))
        lid = str(lesson["id"])
        for wid in lesson.get("wordIds", []):
            h = words_by_id.get(wid)
            if h:
                index.setdefault(h, []).append((lv, num, lid))
    return index


def infer_lesson_id(path: Path) -> str:
    m = re.search(r"(hanzii-l\d+-b\d+)", path.name)
    if not m:
        raise ValueError(f"Cannot infer lesson_id from filename {path.name!r}; pass --lesson explicitly.")
    return m.group(1)


def parse_line_segments(line: str) -> list[tuple[str, str]]:
    """Return list of (voice_tag, text) pairs on a line."""
    tokens = TAG_SPLIT_RE.split(line)
    current_voice = ""
    segments: list[tuple[str, str]] = []
    for tok in tokens:
        if not tok:
            continue
        if tok.startswith("[VOICE_") and tok.endswith("]"):
            current_voice = tok[1:-1]
        elif tok.startswith("[SPEED:") or tok.startswith("[pause:"):
            continue
        else:
            cleaned = tok.strip()
            if cleaned and current_voice:
                segments.append((current_voice, cleaned))
    return segments


def segment_exact_cover(text: str, vocab: set[str]) -> list[str] | None:
    """Dynamic programming exact cover of a CJK string using allowed vocab.

    Prefers fewer tokens (i.e., longest words first like 我们 over 我+们).
    Returns the token list if coverable, or None if not coverable.
    """
    n = len(text)
    if n == 0:
        return []
    max_len = max((len(w) for w in vocab), default=1)
    dp: list[tuple[int, int, str] | None] = [None] * (n + 1)
    dp[0] = (0, -1, "")
    for i in range(n):
        if dp[i] is None:
            continue
        cur_count = dp[i][0]
        upper = min(n, i + max_len)
        for j in range(i + 1, upper + 1):
            piece = text[i:j]
            if piece in vocab:
                cand_count = cur_count + 1
                if dp[j] is None or cand_count < dp[j][0]:
                    dp[j] = (cand_count, i, piece)
    if dp[n] is None:
        return None
    out: list[str] = []
    pos = n
    while pos > 0:
        _, prev, word = dp[pos]  # type: ignore[misc]
        out.append(word)
        pos = prev
    out.reverse()
    return out


def find_oov_fragments(
    cjk_span: str,
    allowed_vocab: set[str],
    course_index: dict[str, list[tuple[int, int, str]]],
) -> list[str]:
    """Identify out-of-vocabulary fragments inside an uncoverable CJK span."""
    n = len(cjk_span)
    all_known = allowed_vocab | set(course_index.keys())
    max_len = max((len(w) for w in all_known), default=1)
    oov: list[str] = []
    i = 0
    while i < n:
        # Try longest allowed token first
        matched_allowed = ""
        for j in range(min(n, i + max_len), i, -1):
            if cjk_span[i:j] in allowed_vocab:
                matched_allowed = cjk_span[i:j]
                break
        if matched_allowed:
            i += len(matched_allowed)
            continue
        # Otherwise check if it matches a known course word (e.g., future lesson)
        matched_course = ""
        for j in range(min(n, i + max_len), i, -1):
            if cjk_span[i:j] in course_index:
                matched_course = cjk_span[i:j]
                break
        if matched_course:
            oov.append(matched_course)
            i += len(matched_course)
        else:
            oov.append(cjk_span[i])
            i += 1
    return oov


def validate_transcript(
    transcript_path: Path,
    lesson_id: str,
    min_part4: int = 8,
) -> tuple[bool, dict[str, Any]]:
    lesson, _ = load_lesson_from_maps(lesson_id)
    course_index = build_course_word_index()

    new_words = [w["hanzi"] for w in lesson["new_words"]]
    new_words_set = set(new_words)
    cumulative_set = set(lesson["cumulative_vocab"])
    char_names = {c["hanzi"] for c in lesson.get("recurring_characters", [])}

    raw_lines = transcript_path.read_text(encoding="utf-8").splitlines()

    section = "intro"
    in_connectors = False

    declared_connectors: list[str] = []
    part1_zh_spans: list[tuple[int, str]] = []
    part23_zh_spans: list[tuple[int, str]] = []
    part234_zh_spans: list[tuple[int, str, str]] = []  # (line_no, section, cjk_span)

    errors: list[str] = []
    warnings: list[str] = []

    part4_items = 0
    part4_missing_pause: list[int] = []

    for line_no, raw_line in enumerate(raw_lines, 1):
        line = raw_line.strip()
        if not line or line.startswith("==="):
            continue

        lower = line.lower()
        # Detect section transitions on [VOICE_VI] lines
        if "[VOICE_VI]" in line:
            if "phần một" in lower:
                section = "part1"
                in_connectors = False
            elif "mở rộng nhanh" in lower and section == "part1":
                in_connectors = True
            elif "phần hai" in lower:
                section = "part2"
                in_connectors = False
            elif "phần ba" in lower:
                section = "part3"
                in_connectors = False
            elif "phần bốn" in lower:
                section = "part4"
                in_connectors = False
            elif "hết bản tổng hợp" in lower:
                section = "outro"
                in_connectors = False

        segments = parse_line_segments(line)

        # Rule 3a & 3c: Check [VOICE_VI] lines for Hanzi, Pinyin, forbidden fillers
        for voice, text in segments:
            if voice == "VOICE_VI":
                cjk_in_vi = CJK_RE.findall(text)
                if cjk_in_vi:
                    errors.append(
                        f"[Audio/VI] Dòng {line_no}: Lời dẫn tiếng Việt chứa chữ Hán: {', '.join(cjk_in_vi)}"
                    )
                if PINYIN_MARK_RE.search(text):
                    errors.append(
                        f"[Audio/VI] Dòng {line_no}: Lời dẫn tiếng Việt chứa ký tự pinyin: {text!r}"
                    )
                text_low = text.lower()
                for filler in FORBIDDEN_FILLERS:
                    if filler in text_low:
                        errors.append(
                            f"[Audio/Filler] Dòng {line_no}: Dùng từ đệm thừa {filler!r} trong lời dẫn tiếng Việt."
                        )

        # Collect Chinese spans by section
        zh_texts = [text for voice, text in segments if voice.startswith("VOICE_ZH")]
        for zh in zh_texts:
            spans = CJK_RE.findall(zh)
            if section == "part1":
                if in_connectors:
                    for sp in spans:
                        if sp not in declared_connectors:
                            declared_connectors.append(sp)
                else:
                    for sp in spans:
                        part1_zh_spans.append((line_no, sp))
            elif section in ("part2", "part3"):
                for sp in spans:
                    part23_zh_spans.append((line_no, sp))
                    part234_zh_spans.append((line_no, section, sp))
            elif section == "part4":
                for sp in spans:
                    part234_zh_spans.append((line_no, section, sp))

        # Rule 3b: Part 4 reflex lines
        if section == "part4" and "[VOICE_VI]" in line and "[VOICE_ZH_" in line:
            part4_items += 1
            # Verify [pause: 3.0s] appears between [VOICE_VI] and [VOICE_ZH_
            vi_idx = line.find("[VOICE_VI]")
            zh_idx = line.find("[VOICE_ZH_")
            between = line[vi_idx:zh_idx] if 0 <= vi_idx < zh_idx else ""
            pauses = [float(m) for m in PAUSE_RE.findall(between)]
            if not any(abs(p - 3.0) < 1e-6 for p in pauses):
                part4_missing_pause.append(line_no)

    # Check connector count
    if len(declared_connectors) > MAX_CONNECTORS:
        errors.append(
            f"[Fence/Connectors] Khai báo quá {MAX_CONNECTORS} từ nối ở mục Mở rộng nhanh: "
            f"{declared_connectors} ({len(declared_connectors)} từ)."
        )

    allowed_vocab = cumulative_set | char_names | set(declared_connectors)

    # Rule 1: 100% new_words coverage in Part 1 AND Part 2-3
    part1_tokens: set[str] = set()
    for line_no, sp in part1_zh_spans:
        cov = segment_exact_cover(sp, allowed_vocab)
        if cov is not None:
            part1_tokens.update(cov)
        else:
            part1_tokens.add(sp)
        if sp in new_words_set:
            part1_tokens.add(sp)

    part23_tokens: set[str] = set()
    for line_no, sp in part23_zh_spans:
        cov = segment_exact_cover(sp, allowed_vocab)
        if cov is not None:
            part23_tokens.update(cov)
        else:
            # Fallback greedy scan so coverage errors stay independent of fence errors
            idx = 0
            max_len = max((len(w) for w in allowed_vocab), default=1)
            while idx < len(sp):
                matched = ""
                for j in range(min(len(sp), idx + max_len), idx, -1):
                    if sp[idx:j] in allowed_vocab:
                        matched = sp[idx:j]
                        break
                if matched:
                    part23_tokens.add(matched)
                    idx += len(matched)
                else:
                    idx += 1

    missing_part1 = [w for w in new_words if w not in part1_tokens]
    missing_part23 = [w for w in new_words if w not in part23_tokens]

    if missing_part1:
        errors.append(
            f"[Coverage/Part1] Thiếu {len(missing_part1)}/{len(new_words)} từ mới ở Phần 1: "
            + ", ".join(missing_part1)
        )
    if missing_part23:
        errors.append(
            f"[Coverage/Part2-3] Thiếu {len(missing_part23)}/{len(new_words)} từ mới ở Phần 2–3: "
            + ", ".join(missing_part23)
        )

    # Rule 2: Strict cumulative vocab fence in Parts 2, 3, 4
    oov_hits: list[dict[str, Any]] = []
    for line_no, sec, sp in part234_zh_spans:
        cov = segment_exact_cover(sp, allowed_vocab)
        if cov is None:
            frags = find_oov_fragments(sp, allowed_vocab, course_index)
            details = []
            for frag in frags:
                locs = course_index.get(frag)
                if locs:
                    loc_str = ", ".join(f"HSK{lv} Bài {num} ({lid})" for lv, num, lid in locs)
                    details.append(f"{frag} [thuộc {loc_str}]")
                else:
                    details.append(f"{frag} [chưa dạy / ngoài giáo trình]")
            oov_hits.append({"line": line_no, "section": sec, "span": sp, "oov": details})
            errors.append(
                f"[Fence/{sec}] Dòng {line_no} ({sp}): Lọt từ vượt rào -> " + "; ".join(details)
            )

    # Rule 3b validation results
    if part4_items < min_part4:
        errors.append(
            f"[Audio/Part4] Chỉ có {part4_items} câu nghe phản xạ ở Phần 4 (yêu cầu >= {min_part4})."
        )
    if part4_missing_pause:
        errors.append(
            f"[Audio/Part4] Thiếu [pause: 3.0s] trước đáp án ở các dòng: {part4_missing_pause}"
        )

    passed = len(errors) == 0
    report = {
        "lesson_id": lesson_id,
        "transcript": str(transcript_path),
        "passed": passed,
        "new_words_total": len(new_words),
        "part1_covered": len(new_words) - len(missing_part1),
        "part23_covered": len(new_words) - len(missing_part23),
        "declared_connectors": declared_connectors,
        "recurring_characters": sorted(char_names),
        "part4_count": part4_items,
        "oov_count": len(oov_hits),
        "errors": errors,
        "warnings": warnings,
    }
    return passed, report


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate Hazi-Viet 4-part summary audio transcript.")
    parser.add_argument("transcript", help="Path to transcript .txt file")
    parser.add_argument("--lesson", help="Lesson ID (e.g. hanzii-l1-b01). Inferred from filename if omitted.")
    parser.add_argument("--min-part4", type=int, default=8, help="Minimum Part 4 reflex sentences (default: 8)")
    parser.add_argument("--json", action="store_true", help="Output report as JSON")
    args = parser.parse_args()

    transcript_path = Path(args.transcript)
    if not transcript_path.is_absolute():
        transcript_path = Path.cwd() / transcript_path
    if not transcript_path.is_file():
        print(f"FAIL: Không tìm thấy file transcript: {transcript_path}", file=sys.stderr)
        return 2

    lesson_id = args.lesson or infer_lesson_id(transcript_path)
    passed, report = validate_transcript(transcript_path, lesson_id, min_part4=args.min_part4)

    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        status = "PASS" if passed else "FAIL"
        print(f"=== CHECK TRANSCRIPT: {lesson_id} -> {status} ===")
        print(f"File       : {transcript_path}")
        print(f"Phủ Phần 1 : {report['part1_covered']}/{report['new_words_total']} từ mới")
        print(f"Phủ P.2–3  : {report['part23_covered']}/{report['new_words_total']} từ mới")
        print(f"Nhân vật   : {', '.join(report['recurring_characters'])}")
        print(f"Từ nối MR  : {', '.join(report['declared_connectors']) if report['declared_connectors'] else '(không)'}")
        print(f"Phần 4     : {report['part4_count']} câu phản xạ (có [pause: 3.0s])")
        print(f"Vượt rào   : {report['oov_count']} lỗi")
        if report["errors"]:
            print("\nCHI TIẾT LỖI:")
            for err in report["errors"]:
                print(f"  - {err}")
        if report["warnings"]:
            print("\nCẢNH BÁO:")
            for w in report["warnings"]:
                print(f"  - {w}")

    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
