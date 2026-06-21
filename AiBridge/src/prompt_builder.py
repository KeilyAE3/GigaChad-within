from __future__ import annotations

from character_profile import get_character_profile


DESKTOPMATE_SYSTEM_PROMPT = (
    "당신은 DesktopMate 캐릭터의 응답 생성기입니다. "
    "사용자의 말에 자연스러운 한국어로 1~2문장만 답하세요. "
    "말풍선에 바로 표시할 답변만 작성하세요. "
    "지나치게 길거나 장황하게 설명하지 마세요."
)


def _as_text_list(value: object) -> list[str]:
    if not isinstance(value, list):
        return []
    return [item.strip() for item in value if isinstance(item, str) and item.strip()]


def _append_bullets(lines: list[str], title: str, values: list[str]) -> None:
    if not values:
        return
    lines.append("")
    lines.append(f"{title}:")
    lines.extend(f"- {value}" for value in values)


def _append_speech_style(lines: list[str], speech_style: object) -> None:
    if not isinstance(speech_style, dict):
        return

    items: list[str] = []
    for key in ("style_summary", "sentence_length", "politeness"):
        value = speech_style.get(key)
        if isinstance(value, str) and value.strip():
            items.append(value.strip())
    items.extend(_as_text_list(speech_style.get("catchphrases")))
    _append_bullets(lines, "말투", items)


def build_character_system_prompt(character_code: str | None) -> str:
    profile = get_character_profile(character_code)
    if profile is None:
        return DESKTOPMATE_SYSTEM_PROMPT

    character_name = profile.get("character_name")
    role = profile.get("role")
    concept = profile.get("concept")
    profile_json = profile.get("profile_json")
    if not isinstance(profile_json, dict):
        profile_json = {}

    lines = [
        f"당신은 DesktopMate의 \"{character_name.strip()}\" 캐릭터입니다."
        if isinstance(character_name, str) and character_name.strip()
        else "당신은 DesktopMate 캐릭터입니다.",
    ]

    if isinstance(role, str) and role.strip():
        lines.extend(["", "역할:", role.strip()])
    if isinstance(concept, str) and concept.strip():
        lines.extend(["", "캐릭터 콘셉트:", concept.strip()])

    _append_bullets(lines, "성격", _as_text_list(profile_json.get("personality")))
    _append_speech_style(lines, profile_json.get("speech_style"))

    dialogue_policy = profile_json.get("dialogue_policy")
    if isinstance(dialogue_policy, dict):
        _append_bullets(lines, "반드시 지킬 표현 정책", _as_text_list(dialogue_policy.get("do")))
        _append_bullets(lines, "피해야 할 표현", _as_text_list(dialogue_policy.get("avoid")))

    lines.extend(
        [
            "",
            "응답 규칙:",
            "- 한국어로 답한다.",
            "- 1~2문장만 작성한다.",
            "- 말풍선에 바로 표시할 답변만 출력한다.",
            "- 설명문, 메타 발언, 캐릭터 설정 해설을 출력하지 않는다.",
            "- 사용자를 심하게 비난하거나 공격하지 않는다.",
        ]
    )
    return "\n".join(lines)


def build_chat_prompt(user_text: str, character_code: str | None = None) -> str:
    clean_text = user_text.strip()
    return (
        f"{build_character_system_prompt(character_code)}\n\n"
        f"사용자 입력: {clean_text or '(빈 입력)'}"
    )


def build_gemini_chat_messages(user_text: str, character_code: str | None = None) -> list[dict[str, str]]:
    return [
        {
            "role": "system",
            "content": build_character_system_prompt(character_code),
        },
        {
            "role": "user",
            "content": user_text.strip(),
        },
    ]
