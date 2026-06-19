# JSON 리소스 재구성 보고서

## 적용 요약

- `bocchi_the_rock` character_code를 `bocchi_gotoh`로 통일했습니다.
- 기존 `event_content` 필드를 기존 표준 필드인 `dialogue_text`로 통일했습니다.
- `zunda_legacy` 폴더를 제거하고, 기존 legacy 대사를 `zundamon` 캐릭터 패키지의 dialogue 파일로 이관했습니다.
- 기존 `zundamon_demo` character_code는 새 폴더/파일명 정책과 맞추기 위해 `zundamon`으로 정규화했습니다.
- `add_*` 파일명은 제거하고, 캐릭터별 폴더 안에서 `캐릭터코드_*` 형식으로 변경했습니다.
- 전역 범용 리소스인 캐릭터 프로필은 `character_profile/character_profile.json`에 배치했습니다.
- 각 캐릭터 폴더에 `state_type.json`과 `캐릭터코드_score_update_condition.json`을 추가했습니다.

## 구조

```text
dialouges_byJSON/
├─ character_profile/
│  └─ character_profile.json
├─ zundamon/
│  ├─ zundamon_dialogue.json
│  ├─ zundamon_dialogue_event_condition.json
│  ├─ zundamon_dialogue_score_condition.json
│  ├─ zundamon_event_trigger.json
│  ├─ zundamon_score_type.json
│  ├─ state_type.json
│  └─ zundamon_score_update_condition.json
└─ bocchi_gotoh/
   ├─ bocchi_gotoh_dialogue.json
   ├─ bocchi_gotoh_dialogue_event_condition.json
   ├─ bocchi_gotoh_dialogue_score_condition.json
   ├─ bocchi_gotoh_event_trigger.json
   ├─ bocchi_gotoh_score_type.json
   ├─ state_type.json
   └─ bocchi_gotoh_score_update_condition.json
```

## 원본 카운트

```json
{
  "profiles": 2,
  "dialogues_add": 64,
  "dialogues_legacy": 39,
  "dialogue_event_conditions": 103,
  "dialogue_score_conditions": 64,
  "event_triggers": 16,
  "score_types": 4
}
```

## 변경 후 카운트

```json
{
  "profiles": 2,
  "zundamon_dialogues": 39,
  "bocchi_dialogues": 64,
  "zundamon_event_conditions": 39,
  "bocchi_event_conditions": 64,
  "zundamon_score_conditions": 0,
  "bocchi_score_conditions": 64,
  "state_types_per_character": 3,
  "score_update_conditions_per_character": 17
}
```

## 검증 결과

- dangling dialogue/event/score/state reference: 없음
- event_content 잔존: 없음
- dialogue_text 누락: 없음
- legacy 폴더 잔존: 없음


검증 스크립트 기준으로 참조 무결성 문제가 발견되지 않았습니다.
