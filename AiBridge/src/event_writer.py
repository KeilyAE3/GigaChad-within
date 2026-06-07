from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from config import BRIDGE_FILE


def send_mate_event(payload: dict[str, Any], bridge_file: Path = BRIDGE_FILE) -> bool:
    try:
        bridge_file.parent.mkdir(parents=True, exist_ok=True)
        line = json.dumps(payload, ensure_ascii=False)
        with bridge_file.open("a", encoding="utf-8") as file:
            file.write(f"{line}\n")
        return True
    except (OSError, TypeError, ValueError) as error:
        print(f"[AiBridge] 이벤트 전송 실패: {error}")
        return False
