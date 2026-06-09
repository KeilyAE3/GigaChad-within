from __future__ import annotations

import os
from pathlib import Path


def _strip_env_quotes(value: str) -> str:
    if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
        return value[1:-1]
    return value


def _load_env_file(env_path: Path) -> None:
    if not env_path.exists():
        return

    try:
        lines = env_path.read_text(encoding="utf-8").splitlines()
    except OSError as error:
        print(f"[AiBridge] .env 파일을 읽지 못했습니다: {error}")
        return

    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue

        key, value = stripped.split("=", 1)
        key = key.strip()
        if not key:
            continue

        os.environ.setdefault(key, _strip_env_quotes(value.strip()))


_load_env_file(Path(__file__).resolve().parents[1] / ".env")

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
