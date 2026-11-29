#!/usr/bin/env python3
"""Tạo 1 file MP3 'Nghe rảnh tay' cho Hazi-Viet bằng Gemini TTS — đúng 1 lần gọi API / file.

Dùng:
  .venv/bin/python scripts/gen_tts.py .tmp_hanzii-l1-b01_script.txt --dry-run
  .venv/bin/python scripts/gen_tts.py .tmp_hanzii-l1-b01_script.txt --lite
  .venv/bin/python scripts/gen_tts.py kich-ban.txt -o audio/vocab/hanzii-l1-b01.mp3

Nguyên tắc cứng:
  - Kịch bản là văn bản thuần, đọc nguyên văn. Mô tả tông giọng KHÔNG nằm trong
    lời đọc: nó đi riêng ở annotation {"type": "speech_metadata", "style": ...}
    gắn trên khối text (đúng schema SDK google-genai đã kiểm chứng).
  - Gặp lỗi 429 / RESOURCE_EXHAUSTED: dừng ngay, thoát mã 3, KHÔNG retry.
    Client luôn đặt http_options retry attempts=1 để SDK không tự retry ngầm.
  - Kiểm tra ffmpeg bằng shutil.which ngay trước khi gọi API; thiếu ffmpeg
    thì dừng, không tốn quota.
  - Nguồn khóa, theo thứ tự: biến môi trường GEMINI_API_KEY / GOOGLE_API_KEY,
    file .env ở gốc repo, rồi kết nối Google Gemini trong Muse Secure Vault
    (connector custom.google-gemini, qua giá trị thay thế surrogate). Không in
    khóa hay surrogate ra màn hình/log.
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent

MODEL_DEFAULT = "gemini-3.8-flash-tts"
MODEL_LITE = "gemini-3.8-flash-lite-tts"
DEFAULT_VOICE = "Kore"
DEFAULT_BITRATE = "48k"
SAMPLE_RATE = 24000  # mono 24 kHz

STYLE = (
    "Giọng giáo viên song ngữ Trung-Việt ấm áp, thân thiện như đang kèm một "
    "người bạn học tiếng Trung. Tiếng Trung đọc rõ từng thanh điệu, tốc độ "
    "vừa chậm, nhấn đúng trọng âm. Tiếng Việt tự nhiên, mềm mại, không đọc "
    "như robot. Nghỉ ngắn tự nhiên giữa từ tiếng Trung và phần giải thích, "
    "nghỉ lâu hơn một chút khi chuyển sang từ mới. Tuyệt đối không đọc ký "
    "hiệu, không đọc ghi chú sân khấu, chỉ đọc đúng lời trong kịch bản."
)

MARKDOWN_HINTS = ("#", "*", "_", "`", ">", "|", "[", "]", "(", ")", "/", "http://", "https://")


def load_dotenv() -> None:
    env_file = REPO / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def get_api_key() -> str | None:
    load_dotenv()
    key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if key:
        return key
    # Khóa nối qua Muse Secure Vault (connector custom.google-gemini):
    # chỉ nhận giá trị thay thế (surrogate) trong tiến trình này; Muse hoán
    # đổi thành khóa thật trên request đã duyệt tới host đã đăng ký.
    try:
        sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
        from dynamic_credentials import dynamic_credential_entry

        entry = dynamic_credential_entry("custom.google-gemini")
        surrogate = str(entry.get("surrogate", "")).strip()
        return surrogate or None
    except Exception:
        return None


def check_script(text: str) -> list[str]:
    warnings = []
    for token in MARKDOWN_HINTS:
        if token in text:
            warnings.append(f"Kịch bản chứa ký hiệu có thể bị đọc thành tiếng: {token!r}")
    if not text.strip():
        warnings.append("Kịch bản rỗng.")
    return warnings


def default_output(script_path: Path) -> Path:
    name = script_path.stem
    name = re.sub(r"^\.tmp_", "", name)
    name = re.sub(r"_script$", "", name)
    return REPO / "audio" / "vocab" / f"{name}.mp3"


def build_request(model: str, voice: str, script_text: str) -> dict:
    """1 request duy nhất. Lời đọc = text thuần; tông giọng tách riêng ở
    annotation {"type": "speech_metadata", "style": ...} gắn trên chính khối
    text đó (đúng schema SDK google-genai), giọng ở generation_config."""
    return {
        "model": model,
        "input": [
            {
                "type": "text",
                "text": script_text,
                "annotations": [{"type": "speech_metadata", "style": STYLE}],
            }
        ],
        "generation_config": {"speech_config": {"speakers": [{"voice": voice}]}},
        "response_format": {"type": "audio"},
    }


def extract_audio_bytes(payload) -> bytes | None:
    """Tìm dữ liệu audio base64 trong response (dict/object) một cách phòng thủ."""
    seen = set()

    def walk(node):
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

    return walk(payload)


def ensure_wav(raw: bytes, wav_path: Path) -> None:
    if raw[:4] == b"RIFF":
        wav_path.write_bytes(raw)
        return
    # PCM s16le 24 kHz mono (định dạng TTS thô thường gặp) -> bọc WAV
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(raw)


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
    parser = argparse.ArgumentParser(description="Gemini TTS -> MP3 cho mục Nghe rảnh tay (1 call / file).")
    parser.add_argument("script", help="File kịch bản văn bản thuần (.txt)")
    parser.add_argument("-o", "--output", help="File MP3 ra (mặc định: audio/vocab/<group_id>.mp3)")
    parser.add_argument("--lite", action="store_true", help=f"Dùng model nhẹ {MODEL_LITE}")
    parser.add_argument("--model", help="Ghi đè model (mặc định theo --lite / mặc định chuẩn)")
    parser.add_argument("--voice", default=DEFAULT_VOICE, help=f"Giọng (mặc định {DEFAULT_VOICE})")
    parser.add_argument("--bitrate", default=DEFAULT_BITRATE, help=f"Bitrate MP3 (mặc định {DEFAULT_BITRATE})")
    parser.add_argument("--dry-run", action="store_true", help="Chỉ in kế hoạch + request mẫu, KHÔNG gọi API")
    args = parser.parse_args()

    script_path = Path(args.script)
    if not script_path.is_absolute():
        script_path = (Path.cwd() / script_path)
    if not script_path.exists():
        print(f"LỖI: không thấy file kịch bản: {script_path}", file=sys.stderr)
        return 2
    script_text = script_path.read_text(encoding="utf-8")
    model = args.model or (MODEL_LITE if args.lite else MODEL_DEFAULT)
    output = Path(args.output) if args.output else default_output(script_path)
    if not output.is_absolute():
        output = REPO / output

    warnings = check_script(script_text)
    request = build_request(model, args.voice, script_text)

    print(f"Kịch bản : {script_path} ({len(script_text)} ký tự, {len(script_text.split())} từ)")
    print(f"Model    : {model}")
    print(f"Giọng    : {args.voice} | Bitrate: {args.bitrate} | Ra: mono {SAMPLE_RATE} Hz")
    print(f"Đầu ra   : {output}")
    for w in warnings:
        print(f"CẢNH BÁO: {w}")

    if args.dry_run:
        import copy

        preview = copy.deepcopy(request)
        preview["input"][0]["text"] = script_text[:200] + ("…" if len(script_text) > 200 else "")
        print("\n--- DRY-RUN: không gọi API. Request sẽ gửi (rút gọn text) ---")
        print(json.dumps(preview, ensure_ascii=False, indent=2))
        print("--- DRY-RUN đạt: đúng 1 lần gọi interactions.create(api_version='v1beta') khi chạy thật. ---")
        return 0

    if not shutil.which("ffmpeg"):
        print(
            "LỖI: không tìm thấy ffmpeg trong PATH. Cài ffmpeg rồi chạy lại; "
            "chưa gọi API nên chưa tốn quota.",
            file=sys.stderr,
        )
        return 2

    api_key = get_api_key()
    if not api_key:
        print(
            "LỖI: chưa có GEMINI_API_KEY / GOOGLE_API_KEY trong môi trường hoặc .env. "
            "Hãy kết nối Google Gemini trong kho bảo mật của Muse rồi thử lại; "
            "đừng dán API key vào khung chat.",
            file=sys.stderr,
        )
        return 2

    try:
        from google import genai
    except ImportError:
        print("LỖI: chưa cài google-genai. Chạy: .venv/bin/pip install -r scripts/requirements-tts.txt", file=sys.stderr)
        return 2

    try:
        # attempts=1: tắt retry ngầm của SDK, lỗi (kể cả 429) trả về ngay.
        client = genai.Client(api_key=api_key, http_options={"retry_options": {"attempts": 1}})
    except Exception:
        client = genai.Client(api_key=api_key)
    print("Đang gọi Gemini Interactions API (1 lần duy nhất)…")
    try:
        interaction = client.interactions.create(
            model=request["model"],
            input=request["input"],
            generation_config=request["generation_config"],
            response_format=request["response_format"],
            api_version="v1beta",
        )
    except Exception as exc:  # không retry dưới mọi hình thức
        message = str(exc)
        if "429" in message or "RESOURCE_EXHAUSTED" in message or "rate" in message.lower():
            print("DỪNG: API trả 429 / hết quota. Không retry. Hãy chờ quota hồi rồi chạy lại sau.", file=sys.stderr)
            return 3
        print(f"LỖI gọi API (không retry): {message[:500]}", file=sys.stderr)
        return 1

    payload = interaction.model_dump() if hasattr(interaction, "model_dump") else interaction
    audio = extract_audio_bytes(payload)
    if not audio:
        print("LỖI: response không chứa dữ liệu audio đọc được. Không gọi lại API.", file=sys.stderr)
        return 1

    with tempfile.TemporaryDirectory(prefix=".tmp_tts_") as tmp:
        wav_path = Path(tmp) / "tts.wav"
        ensure_wav(audio, wav_path)
        wav_to_mp3(wav_path, output, args.bitrate)
    size_kb = output.stat().st_size / 1024
    print(f"Xong: {output} ({size_kb:.0f} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
