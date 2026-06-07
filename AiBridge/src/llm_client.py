from __future__ import annotations

from config import MAX_REPLY_CHARS, PROVIDER
from prompt_builder import build_chat_prompt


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


def generate_reply(user_text: str) -> str:
    if PROVIDER == "mock":
        return _trim_reply(_mock_reply(user_text))

    # TODO: Ollama provider 연동 시 build_chat_prompt(user_text)를 사용한다.
    # TODO: OpenAI-compatible provider 연동 시 build_chat_prompt(user_text)를 사용한다.
    _ = build_chat_prompt(user_text)
    return _trim_reply(_mock_reply(user_text))
