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

try:
    MAX_REPLY_CHARS = max(1, int(os.environ.get("AIBRIDGE_MAX_REPLY_CHARS", "300")))
except ValueError:
    MAX_REPLY_CHARS = 300
