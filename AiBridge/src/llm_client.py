from __future__ import annotations

import json
import socket
from dataclasses import dataclass
from json import JSONDecodeError
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from config import (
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


def _mock_reply(user_text: str) -> str:
    text = user_text.strip()
    if not text:
        return "무슨 말을 해야 할지 잠깐 고민했어요. 편하게 한마디만 더 들려주세요."

    if "집중" in text:
        return "집중이 잘 안 되는 날도 있어요. 잠깐 쉬었다가 작은 일부터 다시 시작해봐요."
    if "피곤" in text or "졸" in text:
        return "몸이 피곤하다고 신호를 보내는 것 같아요. 물 한 모금 마시고 잠깐 눈을 쉬게 해볼까요?"
    if "일정" in text:
        return "좋아요. 지금은 일정 확인이 필요해 보여요. 가장 가까운 일부터 하나씩 정리해봐요."

    return f"좋아요. '{text}'에 대해 너무 어렵게 생각하지 말고, 지금 할 수 있는 작은 단계부터 같이 시작해봐요."


def _gemini_chat_completions_url() -> str:
    return f"{GEMINI_BASE_URL.rstrip('/')}/chat/completions"


def _failure_result(reason: str, status: int | None = None, code: str | None = None) -> GenerateResult:
    context: dict[str, Any] = {
        "provider": "gemini",
        "reason": reason,
    }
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


def _http_failure_result(status: int, detail: str) -> GenerateResult:
    code, message = _gemini_error_detail(detail)
    normalized = f"{code or ''} {message}".lower()

    if status in {400, 401, 403} and ("key" in normalized or "auth" in normalized or "permission" in normalized):
        return _failure_result("invalid_api_key", status=status, code=code or "invalid_api_key")

    if status == 429 and "quota" in normalized:
        return _failure_result("quota_exceeded", status=status, code=code or "quota_exceeded")

    if status == 429:
        return _failure_result("rate_limited", status=status, code=code or "rate_limited")

    return _failure_result("http_error", status=status, code=code)


def _generate_gemini_reply(user_text: str) -> GenerateResult:
    if not GEMINI_API_KEY:
        print("[AiBridge] AIBRIDGE_GEMINI_API_KEY is not set. Sending ai_connection_failed.")
        return _failure_result("missing_api_key", code="missing_api_key")

    body = {
        "model": GEMINI_MODEL,
        "messages": build_gemini_chat_messages(user_text),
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
            return _failure_result("empty_response")
        return GenerateResult(
            ok=True,
            event_type="ai_chat_response",
            message=_trim_reply(text),
            context={"provider": "gemini"},
        )
    except HTTPError as error:
        try:
            detail = error.read().decode("utf-8", errors="replace")
        except OSError:
            detail = str(error)
        print(f"[AiBridge] Gemini HTTP error. status={error.code}")
        return _http_failure_result(error.code, detail[:300])
    except (TimeoutError, socket.timeout):
        print("[AiBridge] Gemini request timed out.")
        return _failure_result("timeout")
    except URLError as error:
        print(f"[AiBridge] Gemini network error. {error}")
        return _failure_result("network_error")
    except JSONDecodeError:
        print("[AiBridge] Gemini response JSON parsing failed.")
        return _failure_result("parse_error")
    except (KeyError, TypeError, ValueError) as error:
        print(f"[AiBridge] Gemini response handling failed. {error}")
        return _failure_result("unknown_error")


def generate_reply(user_text: str) -> GenerateResult:
    if PROVIDER == "mock":
        return GenerateResult(
            ok=True,
            event_type="ai_chat_response",
            message=_trim_reply(_mock_reply(user_text)),
        )

    if PROVIDER == "gemini":
        _ = build_chat_prompt(user_text)
        return _generate_gemini_reply(user_text)

    _ = build_chat_prompt(user_text)
    return GenerateResult(
        ok=True,
        event_type="ai_chat_response",
        message=_trim_reply(_mock_reply(user_text)),
    )
