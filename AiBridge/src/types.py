from __future__ import annotations

from typing import Any, NotRequired, TypedDict


class MateEventPayload(TypedDict):
    eventType: str
    source: NotRequired[str]
    message: NotRequired[str]
    context: NotRequired[dict[str, Any]]


class AiChatRequestPayload(TypedDict):
    requestType: str
    requestId: str
    source: NotRequired[str]
    characterCode: NotRequired[str]
    message: str
    createdAt: NotRequired[str]
