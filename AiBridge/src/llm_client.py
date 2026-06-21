from __future__ import annotations

import sys

_SCRIPT_DIR = sys.path[0]
if _SCRIPT_DIR:
    sys.path.pop(0)
import types as _stdlib_types  # noqa: F401  # Load stdlib types before local types.py can shadow it.
if _SCRIPT_DIR:
    sys.path.insert(0, _SCRIPT_DIR)

import json
import socket
from dataclasses import dataclass
from json import JSONDecodeError
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from character_profile import get_character_profile
from config import (
    AIBRIDGE_SERVER_URL,
    GEMINI_API_KEY,
    GEMINI_BASE_URL,
    GEMINI_MODEL,
    MAX_REPLY_CHARS,
    PROVIDER,
    REQUEST_TIMEOUT_SEC,
)
from prompt_builder import build_chat_prompt, build_gemini_chat_messages


@dataclass
class GenerateResult:
    ok: bool
    event_type: str
    message: str | None = None
    context: dict[str, Any] | None = None


def _trim_reply(text: str) -> str:
    return text.strip()[:MAX_REPLY_CHARS].strip()


def _valid_character_code(character_code: str | None) -> str | None:
    profile = get_character_profile(character_code)
    if profile is None:
        return None
    code = profile.get("character_code")
    return code.strip() if isinstance(code, str) and code.strip() else None


def _persona_context(provider: str, character_code: str | None) -> dict[str, Any]:
    context: dict[str, Any] = {"provider": provider}
    valid_code = _valid_character_code(character_code)
    if valid_code:
        context["characterCode"] = valid_code
    else:
        context["personaFallback"] = True
    return context


def _mock_reply(user_text: str, character_code: str | None = None) -> str:
    text = user_text.strip()
    valid_code = _valid_character_code(character_code)

    if valid_code == "bocchi_gotoh":
        return f"아, 그... '{text or '음'}' 말이죠. 저라도 괜찮다면 같이 조금씩 해볼게요..."
    if valid_code == "blooky":
        return f"{text or '음'}... 괜찮아요... 제가 조용히 곁에 있을게요..."
    if valid_code == "zundamon":
        return f"{text or '좋은 생각'}인 것이다! 너무 어렵게 생각하지 말고 같이 해보는 것이다!"

    if not text:
        return "무슨 말을 해야 할지 잠깐 고민했어요. 짧게 한마디만 더 들려주세요."

    if "집중" in text:
        return "집중하려는 시도만으로도 이미 좋아요. 작은 일부터 다시 시작해볼까요?"
    if "피곤" in text or "졸" in text:
        return "몸이 피곤하다는 신호를 보내는 것 같아요. 물 한 모금 마시고 잠깐 쉬어도 괜찮아요."
    if "일정" in text:
        return "좋아요. 지금은 일정 확인이 필요해 보여요. 가장 가까운 일부터 하나씩 정리해볼게요."

    return f"좋아요. '{text}'에 대해 너무 어렵게 생각하지 말고, 지금 할 수 있는 작은 한 걸음부터 같이 시작해봐요."

def _gemini_chat_completions_url() -> str:
    return f"{GEMINI_BASE_URL.rstrip('/')}/chat/completions"


def _server_ai_chat_url() -> str:
    return f"{AIBRIDGE_SERVER_URL.rstrip('/')}/api/ai-chat"


def _failure_result(
    reason: str,
    status: int | None = None,
    code: str | None = None,
    character_code: str | None = None,
) -> GenerateResult:
    context: dict[str, Any] = {
        "provider": "gemini",
        "reason": reason,
    }
    valid_code = _valid_character_code(character_code)
    if valid_code:
        context["characterCode"] = valid_code
    elif isinstance(character_code, str) and character_code.strip():
        context["characterCode"] = character_code.strip()
        context["personaFallback"] = True
    if status is not None:
        context["status"] = status
    if code:
        context["code"] = code

    return GenerateResult(
        ok=False,
        event_type="ai_connection_failed",
        context=context,
    )


def _extract_gemini_text(response_data: object) -> str | None:
    if not isinstance(response_data, dict):
        return None

    choices = response_data.get("choices")
    if not isinstance(choices, list) or not choices:
        return None

    first_choice = choices[0]
    if not isinstance(first_choice, dict):
        return None

    message = first_choice.get("message")
    if not isinstance(message, dict):
        return None

    content = message.get("content")
    if not isinstance(content, str) or not content.strip():
        return None

    return content.strip()


def _gemini_error_detail(detail: str) -> tuple[str | None, str]:
    try:
        parsed = json.loads(detail)
    except JSONDecodeError:
        return None, detail

    if not isinstance(parsed, dict):
        return None, detail

    error = parsed.get("error")
    if not isinstance(error, dict):
        error = parsed

    code = error.get("code") or error.get("status") or error.get("type")
    message = error.get("message") or detail
    normalized_code = code if isinstance(code, str) and code.strip() else None
    normalized_message = message if isinstance(message, str) else detail
    return normalized_code, normalized_message


def _http_failure_result(status: int, detail: str, character_code: str | None = None) -> GenerateResult:
    code, message = _gemini_error_detail(detail)
    normalized = f"{code or ''} {message}".lower()

    if status in {400, 401, 403} and ("key" in normalized or "auth" in normalized or "permission" in normalized):
        return _failure_result("invalid_api_key", status=status, code=code or "invalid_api_key", character_code=character_code)

    if status == 429 and "quota" in normalized:
        return _failure_result("quota_exceeded", status=status, code=code or "quota_exceeded", character_code=character_code)

    if status == 429:
        return _failure_result("rate_limited", status=status, code=code or "rate_limited", character_code=character_code)

    return _failure_result("http_error", status=status, code=code, character_code=character_code)


def _generate_gemini_reply(user_text: str, character_code: str | None = None) -> GenerateResult:
    if not GEMINI_API_KEY:
        print("[AiBridge] AIBRIDGE_GEMINI_API_KEY is not set. Sending ai_connection_failed.")
        return _failure_result("missing_api_key", code="missing_api_key", character_code=character_code)

    body = {
        "model": GEMINI_MODEL,
        "messages": build_gemini_chat_messages(user_text, character_code=character_code),
    }
    request = Request(
        _gemini_chat_completions_url(),
        data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {GEMINI_API_KEY}",
        },
        method="POST",
    )

    try:
        with urlopen(request, timeout=REQUEST_TIMEOUT_SEC) as response:
            response_body = response.read().decode("utf-8")
        response_data = json.loads(response_body)
        text = _extract_gemini_text(response_data)
        if not text:
            print("[AiBridge] Gemini response did not include usable text.")
            return _failure_result("empty_response", character_code=character_code)
        return GenerateResult(
            ok=True,
            event_type="ai_chat_response",
            message=_trim_reply(text),
            context=_persona_context("gemini", character_code),
        )
    except HTTPError as error:
        try:
            detail = error.read().decode("utf-8", errors="replace")
        except OSError:
            detail = str(error)
        print(f"[AiBridge] Gemini HTTP error. status={error.code}")
        return _http_failure_result(error.code, detail[:300], character_code=character_code)
    except (TimeoutError, socket.timeout):
        print("[AiBridge] Gemini request timed out.")
        return _failure_result("timeout", character_code=character_code)
    except URLError as error:
        print(f"[AiBridge] Gemini network error. {error}")
        return _failure_result("network_error", character_code=character_code)
    except JSONDecodeError:
        print("[AiBridge] Gemini response JSON parsing failed.")
        return _failure_result("parse_error", character_code=character_code)
    except (KeyError, TypeError, ValueError) as error:
        print(f"[AiBridge] Gemini response handling failed. {error}")
        return _failure_result("unknown_error", character_code=character_code)


def _server_failure_result(reason: str, character_code: str | None = None, status: int | None = None) -> GenerateResult:
    context: dict[str, Any] = {"provider": "server", "reason": reason}
    valid_code = _valid_character_code(character_code)
    if valid_code:
        context["characterCode"] = valid_code
    elif isinstance(character_code, str) and character_code.strip():
        context["characterCode"] = character_code.strip()
        context["personaFallback"] = True
    if status is not None:
        context["status"] = status
    return GenerateResult(ok=False, event_type="ai_connection_failed", context=context)


def _generate_server_reply(
    user_text: str,
    character_code: str | None = None,
    request_id: str | None = None,
) -> GenerateResult:
    body = {
        "requestId": request_id or "",
        "characterCode": character_code or "",
        "message": user_text.strip(),
    }
    request = Request(
        _server_ai_chat_url(),
        data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )

    try:
        with urlopen(request, timeout=REQUEST_TIMEOUT_SEC) as response:
            response_body = response.read().decode("utf-8")
        response_data = json.loads(response_body)
        if not isinstance(response_data, dict) or response_data.get("ok") is not True:
            print("[AiBridge] Server AI response reported failure.")
            return _server_failure_result("server_error", character_code=character_code)
        message = response_data.get("message")
        response_character_code = response_data.get("characterCode")
        if not isinstance(message, str) or not message.strip():
            print("[AiBridge] Server AI response did not include usable text.")
            return _server_failure_result("empty_response", character_code=character_code)
        context = {
            "provider": "server",
            "characterCode": response_character_code if isinstance(response_character_code, str) else character_code,
        }
        return GenerateResult(
            ok=True,
            event_type="ai_chat_response",
            message=_trim_reply(message),
            context=context,
        )
    except HTTPError as error:
        try:
            detail = error.read().decode("utf-8", errors="replace")
            parsed = json.loads(detail)
            reason = parsed.get("error") if isinstance(parsed, dict) else None
        except (OSError, JSONDecodeError):
            reason = None
        print(f"[AiBridge] Server AI HTTP error. status={error.code}")
        return _server_failure_result(reason or "server_http_error", character_code=character_code, status=error.code)
    except (TimeoutError, socket.timeout):
        print("[AiBridge] Server AI request timed out.")
        return _server_failure_result("timeout", character_code=character_code)
    except URLError as error:
        print(f"[AiBridge] Server AI network error. {error}")
        return _server_failure_result("network_error", character_code=character_code)
    except JSONDecodeError:
        print("[AiBridge] Server AI response JSON parsing failed.")
        return _server_failure_result("parse_error", character_code=character_code)
    except (KeyError, TypeError, ValueError) as error:
        print(f"[AiBridge] Server AI response handling failed. {error}")
        return _server_failure_result("unknown_error", character_code=character_code)


def generate_reply(
    user_text: str,
    character_code: str | None = None,
    request_id: str | None = None,
) -> GenerateResult:
    if PROVIDER == "mock":
        return GenerateResult(
            ok=True,
            event_type="ai_chat_response",
            message=_trim_reply(_mock_reply(user_text, character_code=character_code)),
            context=_persona_context("mock", character_code),
        )

    if PROVIDER == "gemini":
        _ = build_chat_prompt(user_text, character_code=character_code)
        return _generate_gemini_reply(user_text, character_code=character_code)

    if PROVIDER == "server":
        return _generate_server_reply(user_text, character_code=character_code, request_id=request_id)

    _ = build_chat_prompt(user_text, character_code=character_code)
    return GenerateResult(
        ok=True,
        event_type="ai_chat_response",
        message=_trim_reply(_mock_reply(user_text, character_code=character_code)),
        context=_persona_context("mock", character_code),
    )

