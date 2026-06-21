from __future__ import annotations

import sys

_SCRIPT_DIR = sys.path[0]
if _SCRIPT_DIR:
    sys.path.pop(0)
import types as _stdlib_types  # noqa: F401  # Load stdlib types before local types.py can shadow it.
if _SCRIPT_DIR:
    sys.path.insert(0, _SCRIPT_DIR)

import json
import threading
import time
from json import JSONDecodeError
from typing import Any

from config import BRIDGE_FILE, INPUT_MODE, PROVIDER, REQUEST_FILE, REQUEST_POLL_INTERVAL_MS
from event_writer import send_mate_event
from llm_client import GenerateResult, generate_reply


def build_payload(result: GenerateResult, request_id: str | None = None) -> dict[str, object]:
    payload: dict[str, object] = {
        "eventType": result.event_type,
        "source": "ai_bridge",
    }
    if result.message:
        payload["message"] = result.message

    context = dict(result.context or {})
    if request_id:
        context["requestId"] = request_id
    if context:
        payload["context"] = context

    return payload


def send_reply_for_text(user_text: str, request_id: str | None = None, character_code: str | None = None) -> bool:
    result = generate_reply(user_text, character_code=character_code, request_id=request_id)
    if result.ok and not result.message:
        print("[AiBridge] Empty response skipped.")
        return False

    payload = build_payload(result, request_id=request_id)
    if send_mate_event(payload):
        if result.message:
            print(f"[AiBridge] Sent: {result.message}")
        else:
            print(f"[AiBridge] Sent: {result.event_type} {payload.get('context') or {}}")
        return True

    print("[AiBridge] Failed to append mate event.")
    return False


def _ensure_request_file() -> None:
    REQUEST_FILE.parent.mkdir(parents=True, exist_ok=True)
    REQUEST_FILE.touch(exist_ok=True)


def _ensure_bridge_file() -> None:
    BRIDGE_FILE.parent.mkdir(parents=True, exist_ok=True)
    BRIDGE_FILE.touch(exist_ok=True)


def _is_ai_chat_request(payload: object) -> tuple[str, str, str | None] | None:
    if not isinstance(payload, dict):
        return None
    if payload.get("requestType") != "ai_chat_request":
        return None

    request_id = payload.get("requestId")
    message = payload.get("message")
    if not isinstance(request_id, str) or not request_id.strip():
        print("[AiBridge] Ignored ai request without requestId.")
        return None
    if not isinstance(message, str) or not message.strip():
        print("[AiBridge] Ignored ai request without message.")
        return None

    character_code = payload.get("characterCode")
    normalized_character_code = character_code.strip() if isinstance(character_code, str) and character_code.strip() else None

    return request_id.strip(), message.strip(), normalized_character_code


def _handle_request_line(line: str) -> None:
    stripped = line.strip()
    if not stripped:
        return

    try:
        payload: Any = json.loads(stripped)
    except JSONDecodeError as error:
        print(f"[AiBridge] Ignored invalid request JSONL line: {error}")
        return

    request = _is_ai_chat_request(payload)
    if request is None:
        return

    request_id, message, character_code = request
    print(f"[AiBridge] Request received requestId={request_id} request_file={REQUEST_FILE} bridge_file={BRIDGE_FILE}")
    send_reply_for_text(message, request_id=request_id, character_code=character_code)


def watch_request_file(stop_event: threading.Event, ready_event: threading.Event | None = None) -> None:
    try:
        _ensure_request_file()
        _ensure_bridge_file()
        offset = REQUEST_FILE.stat().st_size
        pending = ""
        interval_sec = REQUEST_POLL_INTERVAL_MS / 1000
        print(f"[AiBridge] request_file={REQUEST_FILE}", flush=True)
        print(f"[AiBridge] request_poll_interval_ms={REQUEST_POLL_INTERVAL_MS}", flush=True)
        if ready_event:
            ready_event.set()
    except OSError as error:
        print(f"[AiBridge] Failed to initialize request watcher: {error}", flush=True)
        return

    while not stop_event.is_set():
        try:
            current_size = REQUEST_FILE.stat().st_size
            if current_size < offset:
                offset = 0
                pending = ""

            if current_size > offset:
                with REQUEST_FILE.open("r", encoding="utf-8") as request_file:
                    request_file.seek(offset)
                    chunk = request_file.read()
                    offset = request_file.tell()

                pending += chunk
                lines = pending.splitlines(keepends=True)
                pending = ""
                for line in lines:
                    if line.endswith(("\n", "\r")):
                        _handle_request_line(line)
                    else:
                        pending = line
        except OSError as error:
            print(f"[AiBridge] Request watcher error: {error}", flush=True)

        stop_event.wait(interval_sec)


def run_cli_loop() -> None:
    print("[AiBridge] Type exit or quit to stop CLI input.")

    while True:
        try:
            user_text = input("> ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\n[AiBridge] CLI input stopped.")
            break

        if user_text.lower() in {"exit", "quit"}:
            print("[AiBridge] CLI input stopped.")
            break

        send_reply_for_text(user_text)


def main() -> None:
    print("[AiBridge] DesktopMate AI bridge started.", flush=True)
    print(f"[AiBridge] provider={PROVIDER}", flush=True)
    print(f"[AiBridge] bridge_file={BRIDGE_FILE}", flush=True)
    print(f"[AiBridge] input_mode={INPUT_MODE}", flush=True)

    stop_event = threading.Event()
    ready_event = threading.Event()
    watcher_thread: threading.Thread | None = None
    if INPUT_MODE in {"jsonl", "both"}:
        watcher_thread = threading.Thread(target=watch_request_file, args=(stop_event, ready_event), daemon=True)
        watcher_thread.start()
        if not ready_event.wait(timeout=5):
            print("[AiBridge] Failed to initialize request watcher.", flush=True)
            stop_event.set()
            watcher_thread.join(timeout=1.0)
            return
        print("[AiBridge] READY", flush=True)
    else:
        _ensure_bridge_file()
        print("[AiBridge] READY", flush=True)

    try:
        if INPUT_MODE in {"cli", "both"}:
            run_cli_loop()
        else:
            print("[AiBridge] JSONL watcher is running. Press Ctrl+C to stop.")
            while not stop_event.is_set():
                time.sleep(0.5)
    except KeyboardInterrupt:
        print("\n[AiBridge] Stopping.")
    finally:
        stop_event.set()
        if watcher_thread:
            watcher_thread.join(timeout=1.0)


if __name__ == "__main__":
    main()
