from __future__ import annotations

import os
from pathlib import Path


PROJECT_ROOT = Path(os.environ.get("AIBRIDGE_PROJECT_ROOT", r"C:\study\jabis"))
BRIDGE_FILE = Path(
    os.environ.get(
        "AIBRIDGE_BRIDGE_FILE",
        str(PROJECT_ROOT / "event-bridge" / "mate-events.jsonl"),
    )
)
PROVIDER = os.environ.get("AIBRIDGE_PROVIDER", "mock").strip().lower() or "mock"
if PROVIDER not in {"mock", "openai"}:
    print(f"[AiBridge] 지원하지 않는 provider입니다: {PROVIDER}. mock으로 대체합니다.")
    PROVIDER = "mock"

OPENAI_API_KEY = os.environ.get("AIBRIDGE_OPENAI_API_KEY", "").strip()
OPENAI_BASE_URL = (
    os.environ.get("AIBRIDGE_OPENAI_BASE_URL", "https://api.openai.com/v1").strip()
    or "https://api.openai.com/v1"
)
OPENAI_MODEL = (
    os.environ.get("AIBRIDGE_OPENAI_MODEL", "gpt-4.1-mini").strip()
    or "gpt-4.1-mini"
)

try:
    REQUEST_TIMEOUT_SEC = max(
        1,
        int(os.environ.get("AIBRIDGE_REQUEST_TIMEOUT_SEC", "20")),
    )
except ValueError:
    REQUEST_TIMEOUT_SEC = 20

try:
    MAX_REPLY_CHARS = max(1, int(os.environ.get("AIBRIDGE_MAX_REPLY_CHARS", "300")))
except ValueError:
    MAX_REPLY_CHARS = 300
