from __future__ import annotations


DESKTOPMATE_SYSTEM_PROMPT = (
    "당신은 DesktopMate 캐릭터의 응답 생성기입니다. "
    "사용자의 말에 자연스러운 한국어로 1~2문장만 답하세요. "
    "말풍선에 바로 표시할 답변만 작성하세요. "
    "지나치게 길거나 장황하게 설명하지 마세요."
)


def build_chat_prompt(user_text: str) -> str:
    clean_text = user_text.strip()
    return (
        f"{DESKTOPMATE_SYSTEM_PROMPT}\n\n"
        f"사용자 입력: {clean_text or '(빈 입력)'}"
    )


def build_gemini_chat_messages(user_text: str) -> list[dict[str, str]]:
    return [
        {
            "role": "system",
            "content": DESKTOPMATE_SYSTEM_PROMPT,
        },
        {
            "role": "user",
            "content": user_text.strip(),
        },
    ]
