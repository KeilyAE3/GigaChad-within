from __future__ import annotations

import json
from json import JSONDecodeError
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from config import (
    MAX_REPLY_CHARS,
    OPENAI_API_KEY,
    OPENAI_BASE_URL,
    OPENAI_MODEL,
    PROVIDER,
    REQUEST_TIMEOUT_SEC,
)
from prompt_builder import build_chat_prompt, build_openai_responses_input


def _trim_reply(text: str) -> str:
    return text.strip()[:MAX_REPLY_CHARS].strip()


def _mock_reply(user_text: str) -> str:
    text = user_text.strip()
    if not text:
        return "무슨 말을 해야 할지 잠깐 고민했어요. 편하게 한마디만 더 들려주세요."

    if "집중" in text:
        return "집중이 잘 안 되는 날도 있어요. 잠깐 쉬었다가 아주 작은 일부터 다시 시작해봐요."
    if "피곤" in text or "졸" in text:
        return "몸이 피곤하다고 신호를 보내는 것 같아요. 물 한 모금 마시고 잠깐 눈을 쉬게 해볼까요?"
    if "일정" in text:
        return "좋아요. 지금은 일정 확인이 필요해 보여요. 가장 가까운 일부터 하나씩 정리해봐요."

    return f"좋아요. '{text}'에 대해 너무 어렵게 생각하지 말고, 지금 할 수 있는 작은 단계부터 같이 시작해봐요."


def _fallback_to_mock(user_text: str, reason: str) -> str:
    print(f"[AiBridge] {reason} mock 응답으로 대체합니다.")
    return _mock_reply(user_text)


def _openai_responses_url() -> str:
    return f"{OPENAI_BASE_URL.rstrip('/')}/responses"


def _extract_text_from_content(content: object) -> list[str]:
    texts: list[str] = []
    if isinstance(content, str) and content.strip():
        texts.append(content.strip())
    elif isinstance(content, list):
        for part in content:
            if isinstance(part, str) and part.strip():
                texts.append(part.strip())
            elif isinstance(part, dict):
                text = part.get("text")
                if isinstance(text, str) and text.strip():
                    texts.append(text.strip())
    return texts


def _extract_openai_text(response_data: object) -> str | None:
    if not isinstance(response_data, dict):
        return None

    output_text = response_data.get("output_text")
    if isinstance(output_text, str) and output_text.strip():
        return output_text.strip()

    output = response_data.get("output")
    if not isinstance(output, list):
        return None

    texts: list[str] = []
    for item in output:
        if not isinstance(item, dict):
            continue

        item_text = item.get("text")
        if isinstance(item_text, str) and item_text.strip():
            texts.append(item_text.strip())

        texts.extend(_extract_text_from_content(item.get("content")))

    joined = "\n".join(texts).strip()
    return joined or None


def _generate_openai_reply(user_text: str) -> str:
    if not OPENAI_API_KEY:
        return _fallback_to_mock(
            user_text,
            "AIBRIDGE_OPENAI_API_KEY가 설정되지 않았습니다.",
        )

    body = {
        "model": OPENAI_MODEL,
        "input": build_openai_responses_input(user_text),
    }
    request = Request(
        _openai_responses_url(),
        data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {OPENAI_API_KEY}",
        },
        method="POST",
    )

    try:
        with urlopen(request, timeout=REQUEST_TIMEOUT_SEC) as response:
            response_body = response.read().decode("utf-8")
        response_data = json.loads(response_body)
        text = _extract_openai_text(response_data)
        if not text:
            return _fallback_to_mock(user_text, "OpenAI 응답에서 텍스트를 찾지 못했습니다.")
        return text
    except HTTPError as error:
        try:
            detail = error.read().decode("utf-8", errors="replace")[:300]
        except OSError:
            detail = str(error)
        return _fallback_to_mock(
            user_text,
            f"OpenAI HTTP 오류가 발생했습니다. status={error.code}, detail={detail}",
        )
    except URLError as error:
        return _fallback_to_mock(user_text, f"OpenAI 연결 오류가 발생했습니다. {error}")
    except TimeoutError:
        return _fallback_to_mock(user_text, "OpenAI 요청 시간이 초과되었습니다.")
    except JSONDecodeError:
        return _fallback_to_mock(user_text, "OpenAI 응답 JSON 파싱에 실패했습니다.")
    except (KeyError, TypeError, ValueError) as error:
        return _fallback_to_mock(user_text, f"OpenAI 응답 처리에 실패했습니다. {error}")


def generate_reply(user_text: str) -> str:
    if PROVIDER == "mock":
        return _trim_reply(_mock_reply(user_text))

    if PROVIDER == "openai":
        _ = build_chat_prompt(user_text)
        return _trim_reply(_generate_openai_reply(user_text))

    # TODO: Ollama provider를 추가할 경우 build_chat_prompt(user_text)를 사용한다.
    _ = build_chat_prompt(user_text)
    return _trim_reply(_mock_reply(user_text))
