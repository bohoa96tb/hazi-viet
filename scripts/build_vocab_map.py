#!/usr/bin/env python3
"""Step 0: Parse data/vocabulary/hanzii-course.json to generate cumulative vocab maps.

Outputs:
  - data/vocab_map_hsk1.json (HSK 1: 21 lessons / 504 words)
  - data/vocab_map_hsk2.json (HSK 2: 32 lessons / 764 words, cumulative includes HSK 1 base)
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parent.parent
COURSE_JSON = REPO / "data" / "vocabulary" / "hanzii-course.json"
OUT_HSK1 = REPO / "data" / "vocab_map_hsk1.json"
OUT_HSK2 = REPO / "data" / "vocab_map_hsk2.json"

RECURRING_CHARACTERS: dict[int, list[dict[str, str]]] = {
    1: [
        {"hanzi": "小明", "pinyin": "Xiǎomíng", "vi": "Tiểu Minh", "gender": "male"},
        {"hanzi": "小兰", "pinyin": "Xiǎolán", "vi": "Tiểu Lan", "gender": "female"},
    ],
    2: [
        {"hanzi": "大明", "pinyin": "Dàmíng", "vi": "Đại Minh", "gender": "male"},
        {"hanzi": "小美", "pinyin": "Xiǎoměi", "vi": "Tiểu Mỹ", "gender": "female"},
    ],
}


def normalize_pinyin(pinyin: str) -> str:
    return re.sub(r"\s+", "", pinyin.strip().lower())


def extract_all_pinyins(word: dict[str, Any]) -> list[str]:
    readings: list[str] = []
    seen: set[str] = set()
    for item in word.get("intro") or []:
        if not isinstance(item, dict):
            continue
        raw = str(item.get("pinyin") or "").strip()
        # Split composite slash readings if any, e.g. "zhòng / chóng"
        for part in re.split(r"[/、,]+", raw):
            p = part.strip()
            norm = normalize_pinyin(p)
            if norm and norm not in seen:
                seen.add(norm)
                readings.append(p)
    return readings


def extract_word_entry(word: dict[str, Any]) -> dict[str, str]:
    intro = word.get("intro") or []
    pinyin = ""
    if intro and isinstance(intro[0], dict):
        pinyin = str(intro[0].get("pinyin") or "").strip()
    return {
        "id": str(word["id"]),
        "hanzi": str(word["hanzi"]).strip(),
        "pinyin": pinyin,
        "meaning": str(word.get("meaning") or "").strip(),
    }


def pick_spiral_targets(
    lesson_number: int,
    lessons_by_num: dict[int, dict[str, Any]],
) -> list[dict[str, Any]]:
    """Select 6 core words from prior lessons (N-1, N-2, N-4; fallback N-3 for N=4).

    Lesson 1 returns an empty list.
    """
    if lesson_number <= 1:
        return []

    if lesson_number == 2:
        plan = [(1, 6)]
    elif lesson_number == 3:
        plan = [(2, 3), (1, 3)]
    elif lesson_number == 4:
        plan = [(3, 3), (2, 2), (1, 1)]
    else:
        plan = [(lesson_number - 1, 2), (lesson_number - 2, 2), (lesson_number - 4, 2)]

    targets: list[dict[str, Any]] = []
    seen: set[str] = set()
    for src_num, count in plan:
        src_lesson = lessons_by_num.get(src_num)
        if not src_lesson:
            continue
        words = src_lesson["new_words"]
        if not words:
            continue
        # Pick evenly spaced words across the lesson so different semantic clusters are covered
        step = max(1, len(words) // max(count, 1))
        picked = 0
        idx = 0
        while picked < count and idx < len(words):
            w = words[idx]
            if w["hanzi"] not in seen:
                seen.add(w["hanzi"])
                targets.append(
                    {
                        "hanzi": w["hanzi"],
                        "pinyin": w["pinyin"],
                        "meaning": w["meaning"],
                        "from_lesson": src_lesson["lesson_id"],
                        "from_lesson_number": src_num,
                    }
                )
                picked += 1
            idx += step
        # Fallback scan if spacing skipped duplicates
        if picked < count:
            for w in words:
                if picked >= count:
                    break
                if w["hanzi"] not in seen:
                    seen.add(w["hanzi"])
                    targets.append(
                        {
                            "hanzi": w["hanzi"],
                            "pinyin": w["pinyin"],
                            "meaning": w["meaning"],
                            "from_lesson": src_lesson["lesson_id"],
                            "from_lesson_number": src_num,
                        }
                    )
                    picked += 1
    return targets


def build_level_map(
    level: int,
    course: dict[str, Any],
    words_by_id: dict[str, dict[str, Any]],
    base_cumulative: list[str] | None = None,
    base_prior_by_pinyin: dict[str, list[dict[str, Any]]] | None = None,
) -> tuple[dict[str, Any], list[str], dict[str, list[dict[str, Any]]]]:
    raw_lessons = sorted(
        [l for l in course["lessons"] if int(l.get("level", 0)) == level],
        key=lambda l: int(l["number"]),
    )

    cumulative: list[str] = list(base_cumulative or [])
    cumulative_set: set[str] = set(cumulative)
    prior_by_pinyin: dict[str, list[dict[str, Any]]] = {
        k: list(v) for k, v in (base_prior_by_pinyin or {}).items()
    }
    lessons_out: list[dict[str, Any]] = []
    lessons_by_num: dict[int, dict[str, Any]] = {}
    total_new_words = 0

    for raw in raw_lessons:
        lesson_id = str(raw["id"])
        lesson_num = int(raw["number"])
        title = str(raw.get("title") or "").strip()
        word_ids = list(raw.get("wordIds") or [])

        new_words: list[dict[str, str]] = []
        homophone_links: list[dict[str, Any]] = []
        pending_pinyin_records: list[tuple[str, dict[str, Any]]] = []

        for wid in word_ids:
            if wid not in words_by_id:
                raise KeyError(f"Missing wordId {wid!r} in lesson {lesson_id}")
            raw_word = words_by_id[wid]
            entry = extract_word_entry(raw_word)
            if not entry["hanzi"]:
                raise ValueError(f"Empty hanzi for wordId {wid!r} in lesson {lesson_id}")
            new_words.append(entry)
            if entry["hanzi"] not in cumulative_set:
                cumulative_set.add(entry["hanzi"])
                cumulative.append(entry["hanzi"])

            readings = extract_all_pinyins(raw_word)
            matched_prior: list[dict[str, Any]] = []
            seen_match_keys: set[tuple[str, str]] = set()
            for reading in readings:
                norm_py = normalize_pinyin(reading)
                for cand in prior_by_pinyin.get(norm_py, []):
                    if cand["hanzi"] == entry["hanzi"]:
                        continue
                    mkey = (cand["hanzi"], cand["pinyin"])
                    if mkey not in seen_match_keys:
                        seen_match_keys.add(mkey)
                        matched_prior.append(cand)
                pending_pinyin_records.append(
                    (
                        norm_py,
                        {
                            "hanzi": entry["hanzi"],
                            "pinyin": reading,
                            "meaning": entry["meaning"],
                            "from_lesson": lesson_id,
                            "hsk_level": level,
                            "lesson_number": lesson_num,
                        },
                    )
                )
            if matched_prior:
                homophone_links.append(
                    {
                        "hanzi": entry["hanzi"],
                        "pinyin": entry["pinyin"],
                        "meaning": entry["meaning"],
                        "matches": matched_prior,
                    }
                )

        # Register current lesson's words into prior_by_pinyin for subsequent lessons
        for norm_py, rec in pending_pinyin_records:
            bucket = prior_by_pinyin.setdefault(norm_py, [])
            if not any(x["hanzi"] == rec["hanzi"] and x["pinyin"] == rec["pinyin"] for x in bucket):
                bucket.append(rec)

        total_new_words += len(new_words)
        lesson_obj: dict[str, Any] = {
            "lesson_id": lesson_id,
            "lesson_number": lesson_num,
            "title": title,
            "new_words_count": len(new_words),
            "new_words": new_words,
            "cumulative_vocab_count": len(cumulative),
            "cumulative_vocab": list(cumulative),
            "spiral_review_targets": [],
            "homophone_links": homophone_links,
            "recurring_characters": RECURRING_CHARACTERS[level],
        }
        lessons_by_num[lesson_num] = lesson_obj
        lesson_obj["spiral_review_targets"] = pick_spiral_targets(lesson_num, lessons_by_num)
        lessons_out.append(lesson_obj)

    payload = {
        "schemaVersion": 1,
        "source": "data/vocabulary/hanzii-course.json",
        "hsk_level": level,
        "total_lessons": len(lessons_out),
        "total_level_words": total_new_words,
        "base_vocab_count": len(base_cumulative or []),
        "recurring_characters": RECURRING_CHARACTERS[level],
        "lessons": lessons_out,
    }
    return payload, cumulative, prior_by_pinyin


def main() -> int:
    course = json.loads(COURSE_JSON.read_text(encoding="utf-8"))
    words_by_id = {w["id"]: w for w in course["words"]}

    hsk1_map, hsk1_cum, hsk1_py = build_level_map(1, course, words_by_id, base_cumulative=[])
    OUT_HSK1.write_text(json.dumps(hsk1_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    hsk2_map, _, _ = build_level_map(
        2,
        course,
        words_by_id,
        base_cumulative=hsk1_cum,
        base_prior_by_pinyin=hsk1_py,
    )
    OUT_HSK2.write_text(json.dumps(hsk2_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    hsk1_links = sum(len(l["homophone_links"]) for l in hsk1_map["lessons"])
    hsk2_links = sum(len(l["homophone_links"]) for l in hsk2_map["lessons"])
    print(
        f"Generated {OUT_HSK1.relative_to(REPO)}: "
        f"{hsk1_map['total_lessons']} lessons, {hsk1_map['total_level_words']} words, "
        f"{hsk1_links} homophone_links"
    )
    print(
        f"Generated {OUT_HSK2.relative_to(REPO)}: "
        f"{hsk2_map['total_lessons']} lessons, {hsk2_map['total_level_words']} words "
        f"(cumulative includes {hsk2_map['base_vocab_count']} HSK 1 base words), "
        f"{hsk2_links} homophone_links"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
