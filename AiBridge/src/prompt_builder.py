from __future__ import annotations


DESKTOPMATE_DEVELOPER_PROMPT = (
    "당신은 DesktopMate의 짧고 다정한 응답 생성기입니다. "
    "사용자의 말에 한국어로 1~2문장만 답하세요. "
    "말풍선에 바로 표시될 문장만 작성하세요."
)


def build_chat_prompt(user_text: str) -> str:
    clean_text = user_text.strip()
    return (
        "당신은 DesktopMate의 짧고 다정한 응답 생성기입니다.\n"
        "사용자에게 바로 말풍선으로 보여줄 수 있게 1~2문장으로 답하세요.\n"
        "너무 길게 설명하지 말고, 구체적인 다음 행동을 부드럽게 제안하세요.\n\n"
        f"사용자 입력: {clean_text or '(빈 입력)'}"
    )


def build_openai_responses_input(user_text: str) -> list[dict[str, str]]:
    return [
        {
            "role": "developer",
            "content": DESKTOPMATE_DEVELOPER_PROMPT,
        },
        {
            "role": "user",
            "content": user_text.strip(),
        },
    ]
