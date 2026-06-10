from __future__ import annotations

import sys

_SCRIPT_DIR = sys.path[0]
if _SCRIPT_DIR:
    sys.path.pop(0)
import types as _stdlib_types  # noqa: F401  # Load stdlib types before local types.py can shadow it.
if _SCRIPT_DIR:
    sys.path.insert(0, _SCRIPT_DIR)

from config import BRIDGE_FILE, PROVIDER
from event_writer import send_mate_event
from llm_client import generate_reply


def build_payload(message: str) -> dict[str, str]:
    return {
        "eventType": "ai_chat_response",
        "source": "ai_bridge",
        "message": message,
    }


def main() -> None:
    print("[AiBridge] DesktopMate AI bridge started.")
    print(f"[AiBridge] provider={PROVIDER}")
    print(f"[AiBridge] bridge_file={BRIDGE_FILE}")
    print("[AiBridge] exit 또는 quit 입력 시 종료합니다.")

    while True:
        try:
            user_text = input("> ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\n[AiBridge] 종료합니다.")
            break

        if user_text.lower() in {"exit", "quit"}:
            print("[AiBridge] 종료합니다.")
            break

        reply = generate_reply(user_text)
        if not reply:
            print("[AiBridge] 빈 응답이라 전송하지 않았습니다.")
            continue

        payload = build_payload(reply)
        if send_mate_event(payload):
            print(f"[AiBridge] 전송 완료: {reply}")
        else:
            print("[AiBridge] 전송 실패")


if __name__ == "__main__":
    main()
