from __future__ import annotations

import sys

_SCRIPT_DIR = sys.path[0]
if _SCRIPT_DIR:
    sys.path.pop(0)
import types as _stdlib_types  # noqa: F401  # Load stdlib types before local types.py can shadow it.
if _SCRIPT_DIR:
    sys.path.insert(0, _SCRIPT_DIR)

import json
from json import JSONDecodeError
from typing import Any

from config import CHARACTER_PROFILE_FILE


_profile_cache: dict[str, dict[str, Any]] | None = None


def load_character_profiles() -> dict[str, dict[str, Any]]:
    global _profile_cache
    if _profile_cache is not None:
        return _profile_cache

    _profile_cache = {}
    if not CHARACTER_PROFILE_FILE.exists():
        print(f"[AiBridge] Character profile file not found: {CHARACTER_PROFILE_FILE}")
        return _profile_cache

    try:
        parsed = json.loads(CHARACTER_PROFILE_FILE.read_text(encoding="utf-8"))
    except OSError as error:
        print(f"[AiBridge] Failed to read character profile JSON: {error}")
        return _profile_cache
    except JSONDecodeError as error:
        print(f"[AiBridge] Failed to parse character profile JSON: {error}")
        return _profile_cache

    if not isinstance(parsed, list):
        print("[AiBridge] Character profile JSON must be an array.")
        return _profile_cache

    for entry in parsed:
        if not isinstance(entry, dict):
            continue
        character_code = entry.get("character_code")
        if isinstance(character_code, str) and character_code.strip():
            _profile_cache[character_code.strip()] = entry

    return _profile_cache


def get_character_profile(character_code: str | None) -> dict[str, Any] | None:
    if not isinstance(character_code, str) or not character_code.strip():
        return None

    normalized_code = character_code.strip()
    profile = load_character_profiles().get(normalized_code)
    if profile is None:
        print(f"[AiBridge] Unknown characterCode: {normalized_code}. Using generic prompt.")
    return profile
