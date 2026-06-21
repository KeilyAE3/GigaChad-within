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


def _default_project_root() -> Path:
    candidate = Path(__file__).resolve().parents[2]
    if candidate.exists() and candidate.is_dir():
        return candidate
    return Path.cwd().resolve()


_project_root_env = os.environ.get("AIBRIDGE_PROJECT_ROOT")
PROJECT_ROOT = Path(_project_root_env).resolve() if _project_root_env else _default_project_root()
BRIDGE_FILE = Path(
    os.environ.get(
        "AIBRIDGE_BRIDGE_FILE",
        str(PROJECT_ROOT / "event-bridge" / "mate-events.jsonl"),
    )
)
REQUEST_FILE = Path(
    os.environ.get(
        "AIBRIDGE_REQUEST_FILE",
        str(PROJECT_ROOT / "event-bridge" / "ai-requests.jsonl"),
    )
)
CHARACTER_PROFILE_FILE = Path(
    os.environ.get(
        "AIBRIDGE_CHARACTER_PROFILE_FILE",
        str(PROJECT_ROOT / "database_by_json" / "character_profile" / "character_profile.json"),
    )
)
PROVIDER = os.environ.get("AIBRIDGE_PROVIDER", "mock").strip().lower() or "mock"
if PROVIDER not in {"mock", "gemini", "server"}:
    print(f"[AiBridge] 지원하지 않는 provider입니다: {PROVIDER}. mock으로 대체합니다.")
    PROVIDER = "mock"

INPUT_MODE = os.environ.get("AIBRIDGE_INPUT_MODE", "both").strip().lower() or "both"
if INPUT_MODE not in {"cli", "jsonl", "both"}:
    print(f"[AiBridge] Unsupported input mode: {INPUT_MODE}. Falling back to both.")
    INPUT_MODE = "both"

GEMINI_API_KEY = (
    os.environ.get("AIBRIDGE_GEMINI_API_KEY", "").strip()
    or os.environ.get("GEMINI_API_KEY", "").strip()
    or os.environ.get("GOOGLE_API_KEY", "").strip()
)
GEMINI_BASE_URL = (
    os.environ.get(
        "AIBRIDGE_GEMINI_BASE_URL",
        "https://generativelanguage.googleapis.com/v1beta/openai",
    ).strip()
    or "https://generativelanguage.googleapis.com/v1beta/openai"
)
GEMINI_MODEL = (
    os.environ.get("AIBRIDGE_GEMINI_MODEL", "gemini-2.5-flash").strip()
    or "gemini-2.5-flash"
)
AIBRIDGE_SERVER_URL = (
    os.environ.get("AIBRIDGE_SERVER_URL", "http://2243104.dauswc.org").strip()
    or "http://2243104.dauswc.org"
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

try:
    REQUEST_POLL_INTERVAL_MS = max(
        50,
        int(os.environ.get("AIBRIDGE_REQUEST_POLL_INTERVAL_MS", "300")),
    )
except ValueError:
    REQUEST_POLL_INTERVAL_MS = 300
