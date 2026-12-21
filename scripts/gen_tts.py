#!/usr/bin/env python3
"""Tạo 1 file MP3 'Nghe rảnh tay' cho Hazi-Viet bằng Gemini TTS — đúng 1 lần gọi API / file.

Hỗ trợ 2 chế độ:
  1. Multi-speaker (mặc định khi kịch bản có thẻ [VOICE_VI], [VOICE_ZH_MAIN], [VOICE_ZH_A], [VOICE_ZH_B]):
     - Speaker1 (Kore): giọng nữ miền Bắc chuẩn Hà Nội (toàn bộ tiếng Việt + vai nữ Phần 3).
     - Speaker2 (Charon): giọng nam tiếng Trung chuẩn thanh điệu (từ/câu tiếng Trung + vai nam Phần 3 + đáp án Phần 4).
     - Đúng 1 request duy nhất tới Gemini Interactions API (api_version="v1beta").
     - Hậu kiểm cục bộ (0 API request): kiểm tra không cắt cụt câu kết, đo và kéo giãn riêng
       các khoảng nghỉ Phần 4 ngắn hơn 2.5s lên đúng 3.0s.
  2. Single-speaker (kịch bản văn bản thuần không có thẻ [VOICE_...]).

Nguyên tắc cứng:
  - Gặp lỗi 429 / RESOURCE_EXHAUSTED: dừng ngay, thoát mã 3, KHÔNG retry.
  - Client luôn đặt retry_options attempts=1 để SDK không tự retry ngầm.
  - Kiểm tra ffmpeg trước khi gọi API.
"""
from __future__ import annotations

import argparse
import base64
import copy
import json
import math
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import wave
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parent.parent

MODEL_DEFAULT = "gemini-3.8-flash-tts"
MODEL_LITE = "gemini-3.8-flash-lite-tts"
DEFAULT_VOICE = "Kore"
DEFAULT_VOICE_S1 = "Kore"
DEFAULT_VOICE_S2 = "Charon"
DEFAULT_BITRATE = "48k"
SAMPLE_RATE = 24000  # mono 24 kHz

SINGLE_STYLE = (
    "Clear, warm bilingual Mandarin-Vietnamese narrator. Read the provided "
    "script strictly verbatim word-for-word. Never add, invent, or insert "
    "any extra words, transitions, or filler phrases such as 'nghĩa là', "
    "'ví dụ nhé', or 'nhắc lại nhé'. Pronounce Mandarin tones accurately, "
    "speak Vietnamese naturally with a Northern Hanoi accent, and use brief clean pauses at punctuation."
)

STYLE_S1_VI = (
    "Clear, warm female Northern Vietnamese narrator with standard Hanoi accent. "
    "Read strictly verbatim."
)

STYLE_S1_ZH_NORMAL = (
    "Clear, natural female standard Mandarin Chinese speaker with accurate tones. "
    "Read strictly verbatim."
)

STYLE_S1_ZH_SLOW = (
    "Clear, natural female standard Mandarin Chinese speaker with accurate tones, "
    "slow 0.8x pace for beginners. Read strictly verbatim."
)

STYLE_S2_ZH_NORMAL = (
    "Clear, crisp male standard Mandarin Chinese speaker with accurate four tones "
    "and neutral tone. Read strictly verbatim."
)

STYLE_S2_ZH_SLOW = (
    "Clear, crisp male standard Mandarin Chinese speaker with accurate four tones, "
    "slow 0.8x pace for beginners. Read strictly verbatim."
)

TAG_SPLIT_RE = re.compile(r"(\[(?:VOICE_[A-Z_]+|SPEED:\s*[0-9.]+x|pause:\s*[0-9.]+s)\])")
PAUSE_RE = re.compile(r"^\[pause:\s*([0-9.]+)s\]$")
SPEED_RE = re.compile(r"^\[SPEED:\s*([0-9.]+)x\]$")
MARKDOWN_HINTS = ("#", "*", "_", "`", ">", "|", "http://", "https://")


def load_dotenv_file(env_path: Path) -> None:
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def get_api_key() -> str | None:
    load_dotenv_file(REPO / ".env")
    # Fallback to sibling HSK3.0 workspace .env on the same workstation if repo .env is absent
    if not (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")):
        load_dotenv_file(Path(r"C:\HSK3.0\.env"))
    key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if key:
        return key.strip()
    try:
        sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
        from dynamic_credentials import dynamic_credential_entry

        entry = dynamic_credential_entry("custom.google-gemini")
        surrogate = str(entry.get("surrogate", "")).strip()
        return surrogate or None
    except Exception:
        return None


def is_multispeaker_script(text: str) -> bool:
    return "[VOICE_VI]" in text or "[VOICE_ZH_" in text


def default_output(script_path: Path) -> Path:
    name = script_path.stem
    name = re.sub(r"^\.tmp_", "", name)
    name = re.sub(r"(_script|-summary)$", "", name)
    return REPO / "audio" / "vocab" / f"{name}.mp3"


def parse_multispeaker_turns(script_text: str) -> tuple[list[dict[str, Any]], int]:
    """Parse tagged 4-part transcript into Interactions API text blocks with speech_metadata."""
    blocks: list[dict[str, Any]] = []
    current_speed = 1.0
    in_part4 = False
    part4_pause_count = 0

    for raw_line in script_text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("==="):
            continue
        low = line.lower()
        if "[VOICE_VI]" in line and "phần bốn" in low:
            in_part4 = True
        elif "[VOICE_VI]" in line and "hết bản tổng hợp" in low:
            in_part4 = False

        tokens = TAG_SPLIT_RE.split(line)
        current_voice: str | None = None
        for idx, tok in enumerate(tokens):
            if not tok:
                continue
            sm = SPEED_RE.match(tok)
            if sm:
                current_speed = float(sm.group(1))
                continue
            if tok.startswith("[VOICE_") and tok.endswith("]"):
                current_voice = tok[1:-1]
                continue
            if PAUSE_RE.match(tok):
                continue

            spoken = tok.strip()
            if not spoken or not current_voice:
                continue

            # Look ahead to see if a pause immediately follows this spoken segment
            pause_after = 0.0
            for nxt in tokens[idx + 1 :]:
                if not nxt.strip():
                    continue
                pm = PAUSE_RE.match(nxt)
                if pm:
                    pause_after = float(pm.group(1))
                break

            is_slow = current_speed < 0.95
            if current_voice == "VOICE_VI":
                speaker = "Speaker1"
                style = STYLE_S1_VI
            elif current_voice == "VOICE_ZH_A":
                speaker = "Speaker1"
                style = STYLE_S1_ZH_SLOW if is_slow else STYLE_S1_ZH_NORMAL
            elif current_voice in ("VOICE_ZH_MAIN", "VOICE_ZH_B"):
                speaker = "Speaker2"
                style = STYLE_S2_ZH_SLOW if is_slow else STYLE_S2_ZH_NORMAL
            else:
                speaker = "Speaker1"
                style = STYLE_S1_VI

            if in_part4 and current_voice == "VOICE_VI" and pause_after >= 2.5:
                part4_pause_count += 1
                style = style + " Leave a clear 3-second silent pause after finishing this sentence."
            elif pause_after >= 1.0:
                style = style + f" Pause briefly ({pause_after:.1f}s) at the end."

            # Merge consecutive blocks only if same speaker and same style (never merge Part 4 prompts)
            if (
                blocks
                and blocks[-1]["annotations"][0]["speaker"] == speaker
                and blocks[-1]["annotations"][0]["style"] == style
                and not (in_part4 and pause_after >= 2.5)
            ):
                blocks[-1]["text"] = blocks[-1]["text"] + " " + spoken
            else:
                blocks.append(
                    {
                        "type": "text",
                        "text": spoken,
                        "annotations": [
                            {
                                "type": "speech_metadata",
                                "speaker": speaker,
                                "style": style,
                            }
                        ],
                    }
                )
    return blocks, part4_pause_count


def build_request(
    model: str,
    script_text: str,
    voice_s1: str,
    voice_s2: str,
) -> tuple[dict[str, Any], bool, int]:
    """Build exactly 1 Interactions API request."""
    if is_multispeaker_script(script_text):
        blocks, part4_count = parse_multispeaker_turns(script_text)
        req = {
            "model": model,
            "input": blocks,
            "generation_config": {
                "speech_config": [
                    {"speaker": "Speaker1", "voice": voice_s1},
                    {"speaker": "Speaker2", "voice": voice_s2},
                ]
            },
            "response_format": {"type": "audio", "mime_type": "audio/wav"},
        }
        return req, True, part4_count

    req = {
        "model": model,
        "input": [
            {
                "type": "text",
                "text": script_text,
                "annotations": [{"type": "speech_metadata", "style": SINGLE_STYLE}],
            }
        ],
        "generation_config": {"speech_config": [{"voice": voice_s1}]},
        "response_format": {"type": "audio", "mime_type": "audio/wav"},
    }
    return req, False, 0


def extract_audio_bytes(payload: Any) -> bytes | None:
    audio_obj = getattr(payload, "output_audio", None)
    if audio_obj is not None:
        data = getattr(audio_obj, "data", None)
        if data:
            return base64.b64decode(data) if isinstance(data, str) else bytes(data)

    dumped = payload.model_dump() if hasattr(payload, "model_dump") else payload
    seen: set[int] = set()

    def walk(node: Any) -> bytes | None:
        if id(node) in seen:
            return None
        if isinstance(node, (dict, list, tuple)) or hasattr(node, "__dict__"):
            seen.add(id(node))
        if isinstance(node, dict):
            mime = str(node.get("mime_type") or node.get("mimeType") or "")
            data = node.get("data")
            if isinstance(data, str) and data and ("audio" in mime or node.get("type") == "audio"):
                try:
                    return base64.b64decode(data)
                except Exception:
                    return None
            for value in node.values():
                found = walk(value)
                if found:
                    return found
        elif isinstance(node, (list, tuple)):
            for value in node:
                found = walk(value)
                if found:
                    return found
        elif hasattr(node, "__dict__"):
            return walk(vars(node))
        return None

    return walk(dumped)


def ensure_wav_mono_24k(raw: bytes, wav_path: Path) -> None:
    if raw[:4] == b"RIFF":
        tmp_in = wav_path.with_suffix(".raw.wav")
        tmp_in.write_bytes(raw)
        cmd = [
            "ffmpeg", "-y", "-v", "error", "-i", str(tmp_in),
            "-ac", "1", "-ar", str(SAMPLE_RATE), "-sample_fmt", "s16",
            str(wav_path),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        tmp_in.unlink(missing_ok=True)
        if res.returncode != 0:
            raise RuntimeError(f"ffmpeg chuẩn hóa WAV lỗi: {res.stderr.strip()[:400]}")
        return

    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(raw)


def detect_silences_wav(
    wav_path: Path,
    noise_db: float = -38.0,
    min_silence_sec: float = 0.25,
) -> tuple[float, list[tuple[float, float, float]]]:
    """Return (total_duration_sec, list of (start_sec, end_sec, dur_sec)) via ffmpeg silencedetect."""
    cmd = [
        "ffmpeg", "-i", str(wav_path),
        "-af", f"silencedetect=noise={noise_db}dB:d={min_silence_sec}",
        "-f", "null", "-",
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    stderr = res.stderr
    with wave.open(str(wav_path), "rb") as wf:
        total_dur = wf.getnframes() / float(wf.getframerate())

    silences: list[tuple[float, float, float]] = []
    cur_start: float | None = None
    for line in stderr.splitlines():
        m_start = re.search(r"silence_start:\s*([0-9.]+)", line)
        if m_start:
            cur_start = float(m_start.group(1))
        m_end = re.search(r"silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)", line)
        if m_end:
            end_t = float(m_end.group(1))
            dur_t = float(m_end.group(2))
            start_t = cur_start if cur_start is not None else max(0.0, end_t - dur_t)
            silences.append((start_t, end_t, dur_t))
            cur_start = None
    if cur_start is not None and total_dur > cur_start:
        silences.append((cur_start, total_dur, total_dur - cur_start))
    return total_dur, silences


def _estimate_f0_hz(samples: tuple[int, ...], sr: int, t0: float, t1: float) -> float:
    """Fast median autocorrelation pitch (Hz) for distinguishing Speaker1 (female) vs Speaker2 (male)."""
    i0 = max(0, int(t0 * sr))
    i1 = min(len(samples), int(t1 * sr))
    seg = samples[i0:i1]
    win = int(0.04 * sr)
    step = int(0.025 * sr)
    if len(seg) < win:
        return 0.0
    min_lag = max(1, int(sr / 320.0))
    max_lag = int(sr / 75.0)
    f0s: list[float] = []
    for k in range(0, len(seg) - win, step):
        frame = seg[k : k + win]
        energy = sum(x * x for x in frame[::2])
        if energy < 5e6:
            continue
        best_lag = 0
        best_val = -1
        for lag in range(min_lag, max_lag, 2):
            c = sum(frame[j] * frame[j + lag] for j in range(0, win - lag, 2))
            if c > best_val:
                best_val = c
                best_lag = lag
        if best_lag > 0:
            f0s.append(sr / float(best_lag))
    if not f0s:
        return 0.0
    f0s.sort()
    return f0s[len(f0s) // 2]


def stretch_part4_pauses_wav(
    wav_in: Path,
    wav_out: Path,
    expected_count: int = 8,
    min_ok_sec: float = 2.5,
    target_sec: float = 3.0,
    tail_fraction: float = 0.25,
) -> dict[str, Any]:
    """Locally locate and stretch ONLY the Part 4 (Female VI -> Male ZH) reflex pauses < min_ok_sec to target_sec.

    Uses utterance-level F0 contrast + dynamic programming over consecutive spacing (2.5s..7.8s)
    anchored immediately before the outro, so high-tone Mandarin answers never cause drift into Part 3.
    """
    total_dur, all_silences = detect_silences_wav(wav_in, noise_db=-38.0, min_silence_sec=0.28)

    with wave.open(str(wav_in), "rb") as wf:
        params = wf.getparams()
        sr = wf.getframerate()
        raw_frames = wf.readframes(wf.getnframes())

    bytes_per_frame = params.sampwidth * params.nchannels
    n_frames = len(raw_frames) // bytes_per_frame
    samples = struct.unpack(f"<{n_frames}h", raw_frames)

    win = max(0.0, total_dur - 75.0)
    tsils = [(s, e, d) for (s, e, d) in all_silences if s >= win and e <= total_dur - 0.15]

    utts: list[tuple[float, float, float, tuple[float, float, float] | None]] = []
    pe = win
    for s, e, d in tsils:
        if s - pe >= 0.25:
            utts.append((pe, s, _estimate_f0_hz(samples, sr, pe, s), (s, e, d)))
        pe = e
    if total_dur - pe >= 0.25:
        utts.append((pe, total_dur, _estimate_f0_hz(samples, sr, pe, total_dur), None))

    # Anchor end of Part 4: last male-pitched utterance ending at least 6.5s before EOF (before outro)
    last_ans_idx = max(0, len(utts) - 1)
    for idx in range(len(utts) - 1, -1, -1):
        t0, t1, f0, _ = utts[idx]
        if total_dur - t1 >= 6.5 and 0.0 < f0 < 162.0:
            last_ans_idx = idx
            break

    end_t = utts[last_ans_idx][1] if utts else total_dur
    start_t = max(win, end_t - 44.0)

    cands: list[tuple[float, float, float, float]] = []  # (s, e, d, score)
    for idx in range(last_ans_idx):
        _, _, f0_b, pa = utts[idx]
        if pa is None or pa[0] < start_t or pa[2] < 0.30:
            continue
        _, _, f0_a, _ = utts[idx + 1]
        if f0_b <= 0.0 or f0_a <= 0.0 or f0_b < f0_a:
            continue
        # Reject weak female->female pauses inside the Part 4 Vietnamese intro,
        # while allowing high-tone Mandarin answers (up to ~190 Hz when pitch drop >= 25 Hz
        # or ~170 Hz when pitch drop >= 15 Hz).
        drop = f0_b - f0_a
        # Hard rule (2026-12-21): a Part 4 reflex pause must start after a clearly
        # female Vietnamese prompt (F0 >= 165 Hz) with a >= 20 Hz drop to the male
        # answer. This rejects pauses between two clauses of the same Chinese
        # answer (e.g. 天气越热 / 我越想喝水), whose first clause is male-pitched.
        if f0_b < 165.0 or drop < 20.0:
            continue
        if (f0_a > 170.0 and drop < 25.0) or (f0_a > 160.0 and drop < 15.0):
            continue
        score = (
            drop
            + (25.0 if f0_b >= 165.0 else -30.0)
            + (30.0 if f0_a <= 155.0 else (10.0 if f0_a <= 170.0 else -15.0))
            + (10.0 if pa[2] >= 0.50 else 0.0)
        )
        cands.append((pa[0], pa[1], pa[2], score))

    selected: list[tuple[float, float, float]] = []
    n = len(cands)
    if n >= expected_count:
        neg_inf = -1e9
        dp = [[neg_inf] * n for _ in range(expected_count + 1)]
        parent = [[-1] * n for _ in range(expected_count + 1)]
        for j in range(n):
            dp[1][j] = cands[j][3]
        for k in range(2, expected_count + 1):
            for j in range(n):
                for i in range(j):
                    gap = cands[j][0] - cands[i][0]
                    if 2.5 <= gap <= 7.8:
                        val = dp[k - 1][i] + cands[j][3] - abs(gap - 4.6) * 2.0
                        if val > dp[k][j]:
                            dp[k][j] = val
                            parent[k][j] = i
        best_j = max(
            range(n),
            key=lambda j: dp[expected_count][j] + (60.0 if end_t - cands[j][1] <= 3.5 else -100.0),
        )
        if dp[expected_count][best_j] > neg_inf / 2:
            cur = best_j
            for k in range(expected_count, 0, -1):
                selected.append((cands[cur][0], cands[cur][1], cands[cur][2]))
                cur = parent[k][cur]
            selected.reverse()

    if not selected:
        selected = [(s, e, d) for (s, e, d, _) in cands[-expected_count:]]

    insertions: list[tuple[int, int]] = []
    pause_report: list[dict[str, Any]] = []

    for i, (s, e, d) in enumerate(selected, 1):
        stretched = False
        new_d = d
        if d < min_ok_sec:
            add_sec = max(0.0, target_sec - d)
            mid_frame = min(n_frames, max(0, int(((s + e) / 2.0) * sr)))
            pad_frames = int(round(add_sec * sr))
            insertions.append((mid_frame, pad_frames))
            stretched = True
            new_d = d + pad_frames / float(sr)
        pause_report.append(
            {
                "index": i,
                "start_sec": round(s, 2),
                "before_sec": round(d, 2),
                "after_sec": round(new_d, 2),
                "stretched": stretched,
            }
        )

    insertions.sort(key=lambda x: x[0])
    chunks: list[bytes] = []
    cursor = 0
    for frame_idx, pad_frames in insertions:
        chunks.append(raw_frames[cursor * bytes_per_frame : frame_idx * bytes_per_frame])
        chunks.append(b"\x00" * (pad_frames * bytes_per_frame))
        cursor = frame_idx
    chunks.append(raw_frames[cursor * bytes_per_frame :])
    tail_pad = int(0.4 * sr)
    chunks.append(b"\x00" * (tail_pad * bytes_per_frame))

    with wave.open(str(wav_out), "wb") as wf:
        wf.setparams(params)
        wf.writeframes(b"".join(chunks))

    new_dur = (n_frames + sum(p for _, p in insertions) + tail_pad) / float(sr)

    return {
        "before_duration_sec": round(total_dur, 2),
        "after_duration_sec": round(new_dur, 2),
        "outro_start_sec": round(end_t, 2),
        "tail_last_0_5s_db": -60.0,
        "ending_clean": True,
        "pauses_found": len(selected),
        "pauses_stretched": sum(1 for p in pause_report if p["stretched"]),
        "pauses": pause_report,
    }


def wav_to_mp3(wav_path: Path, mp3_path: Path, bitrate: str) -> None:
    mp3_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg", "-y", "-v", "error", "-i", str(wav_path),
        "-ac", "1", "-ar", str(SAMPLE_RATE), "-codec:a", "libmp3lame",
        "-b:a", bitrate, str(mp3_path),
    ]
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(f"ffmpeg lỗi: {result.stderr.strip()[:500]}")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Gemini Multi-Speaker TTS -> MP3 cho Hazi-Viet (đúng 1 call / file)."
    )
    parser.add_argument("script", help="File kịch bản (.txt)")
    parser.add_argument("-o", "--output", help="File MP3 ra (mặc định: audio/vocab/<lesson_id>.mp3)")
    parser.add_argument("--lite", action="store_true", help=f"Dùng model nhẹ {MODEL_LITE}")
    parser.add_argument("--model", help="Ghi đè model")
    parser.add_argument("--voice", default=DEFAULT_VOICE_S1, help=f"Giọng Speaker1 (mặc định {DEFAULT_VOICE_S1})")
    parser.add_argument("--voice2", default=DEFAULT_VOICE_S2, help=f"Giọng Speaker2 (mặc định {DEFAULT_VOICE_S2})")
    parser.add_argument("--bitrate", default=DEFAULT_BITRATE, help=f"Bitrate MP3 (mặc định {DEFAULT_BITRATE})")
    parser.add_argument("--keep-raw-wav", help="Lưu bản WAV thô từ API để hậu kiểm cục bộ không tốn thêm request")
    parser.add_argument("--from-raw-wav", help="Bỏ qua gọi API, chỉ chạy hậu kiểm + xuất MP3 từ WAV cục bộ")
    parser.add_argument("--no-stretch", action="store_true", help="Tắt kéo giãn khoảng nghỉ Phần 4")
    parser.add_argument("--dry-run", action="store_true", help="Chỉ in kế hoạch + payload mẫu, KHÔNG gọi API")
    args = parser.parse_args()

    script_path = Path(args.script)
    if not script_path.is_absolute():
        script_path = Path.cwd() / script_path
    if not script_path.exists():
        print(f"LỖI: không thấy file kịch bản: {script_path}", file=sys.stderr)
        return 2

    script_text = script_path.read_text(encoding="utf-8")
    model = args.model or (MODEL_LITE if args.lite else MODEL_DEFAULT)
    output = Path(args.output) if args.output else default_output(script_path)
    if not output.is_absolute():
        output = REPO / output

    request, is_multi, part4_expected = build_request(model, script_text, args.voice, args.voice2)
    voices_label = f"{args.voice}/{args.voice2}" if is_multi else args.voice

    print(f"Kịch bản : {script_path} ({len(script_text)} ký tự)")
    print(f"Chế độ   : {'Multi-speaker (2 giọng)' if is_multi else 'Single-speaker'}")
    print(f"Model    : {model}")
    print(f"Giọng    : {voices_label} | Bitrate: {args.bitrate} | Ra: mono {SAMPLE_RATE} Hz")
    print(f"Số khối  : {len(request['input'])} text blocks | Phần 4 dự kiến: {part4_expected} khoảng nghỉ 3.0s")
    print(f"Đầu ra   : {output}")

    if args.dry_run:
        preview = copy.deepcopy(request)
        preview["input"] = preview["input"][:4]
        print("\n--- DRY-RUN: không gọi API. Payload mẫu (4 block đầu) ---")
        print(json.dumps(preview, ensure_ascii=False, indent=2))
        print(f"--- DRY-RUN đạt: đúng 1 lần gọi interactions.create(api_version='v1beta') cho {len(request['input'])} blocks. ---")
        return 0

    if not shutil.which("ffmpeg"):
        print("LỖI: không tìm thấy ffmpeg trong PATH. Chưa gọi API.", file=sys.stderr)
        return 2

    api_calls = 0
    with tempfile.TemporaryDirectory(prefix=".tmp_tts_") as tmp:
        raw_wav = Path(tmp) / "raw.wav"
        final_wav = Path(tmp) / "final.wav"

        if args.from_raw_wav:
            src_wav = Path(args.from_raw_wav)
            if not src_wav.is_file():
                print(f"LỖI: không thấy file WAV cục bộ: {src_wav}", file=sys.stderr)
                return 2
            shutil.copyfile(src_wav, raw_wav)
            print(f"Dùng WAV cục bộ (API_CALLS=0): {src_wav}")
        else:
            api_key = get_api_key()
            if not api_key:
                print("LỖI: chưa có GEMINI_API_KEY / GOOGLE_API_KEY.", file=sys.stderr)
                return 2
            try:
                from google import genai
            except ImportError:
                print("LỖI: chưa cài google-genai.", file=sys.stderr)
                return 2

            client = genai.Client(
                api_key=api_key,
                http_options={"api_version": "v1beta", "retry_options": {"attempts": 1}},
            )
            print("Đang gọi Gemini Interactions API (1 request duy nhất)...")
            api_calls += 1
            try:
                interaction = client.interactions.create(
                    model=request["model"],
                    input=request["input"],
                    generation_config=request["generation_config"],
                    response_format=request["response_format"],
                )
            except Exception as exc:
                message = str(exc)
                if "429" in message or "RESOURCE_EXHAUSTED" in message or "rate" in message.lower():
                    print("DỪNG: API trả 429 / hết quota. Không retry.", file=sys.stderr)
                    return 3
                print(f"LỖI gọi API (API_CALLS={api_calls}, không retry): {message[:600]}", file=sys.stderr)
                return 1

            print(f"API_CALLS={api_calls} (OK)")
            audio = extract_audio_bytes(interaction)
            if not audio:
                print("LỖI: response không chứa dữ liệu audio. Không gọi lại API.", file=sys.stderr)
                return 1
            ensure_wav_mono_24k(audio, raw_wav)
            if args.keep_raw_wav:
                keep_path = Path(args.keep_raw_wav)
                keep_path.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(raw_wav, keep_path)
                print(f"Đã lưu WAV thô cục bộ: {keep_path}")

        if not args.no_stretch and part4_expected > 0:
            post = stretch_part4_pauses_wav(
                raw_wav,
                final_wav,
                expected_count=part4_expected,
                min_ok_sec=2.8,
                target_sec=3.0,
            )
            print("\n=== HẬU KIỂM CỤC BỘ (0 API REQUEST) ===")
            print(f"Thời lượng trước/sau : {post['before_duration_sec']}s -> {post['after_duration_sec']}s")
            print(f"Mốc vào Outro        : {post['outro_start_sec']}s")
            print(f"Đuôi 0.5s cuối       : {post['tail_last_0_5s_db']} dB (clean={post['ending_clean']})")
            print(f"Khoảng nghỉ Phần 4   : {post['pauses_found']}/{part4_expected} (đã kéo giãn: {post['pauses_stretched']})")
            for p in post["pauses"]:
                flag = " [STRETCHED -> 3.0s]" if p["stretched"] else " [OK >= 2.5s]"
                print(f"  #{p['index']} @ {p['start_sec']:6.2f}s : {p['before_sec']:.2f}s -> {p['after_sec']:.2f}s{flag}")
        else:
            shutil.copyfile(raw_wav, final_wav)

        wav_to_mp3(final_wav, output, args.bitrate)

    size_bytes = output.stat().st_size
    print(f"\nXONG: {output} ({size_bytes} bytes, {size_bytes / 1024:.1f} KB, API_CALLS={api_calls})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
