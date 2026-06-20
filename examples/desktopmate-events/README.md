# DesktopMate 외부 이벤트 연동 예시

## 1. 목적

이 폴더는 DesktopMate 외부 모듈 연동 예시를 정리한다.

DesktopMate는 AI/ASR/TTS/화면인식 엔진이 아니라 이벤트 중심 캐릭터 반응 프론트다. 외부 모듈은 DesktopMate 내부 React state나 `App.tsx`를 직접 수정하지 않고, JSONL 또는 WebSocket으로 이벤트를 보낸다.

## 2. 전체 연결 구조

JSONL 경로:

```text
event-bridge/mate-events.jsonl
-> electron main/preload
-> App.tsx
-> emitMateEvent(payload)
-> mateEvents.ts / dialogueDatabase
-> 말풍선 / 캐릭터 상태 반응
```

WebSocket 경로:

```text
외부 backend WebSocket message
-> mateWebSocketClient
-> externalMessageAdapter
-> MateEventPayload
-> emitMateEvent(payload)
-> 말풍선 / 캐릭터 상태 반응
```

## 3. 역할 구분

DesktopMate 내부 역할:

- 이벤트 수신
- `MateEventPayload` 처리
- `dialogueDatabase` / fallback 대사 선택
- 말풍선 표시
- 캐릭터 상태 반응
- 선택적 browser TTS 출력

외부 모듈 역할:

- AI 응답 생성
- ASR 음성 인식
- 화면/게임/앱 인식
- 고급 TTS 처리
- 결과를 JSONL 또는 WebSocket으로 전송

## 4. 주요 eventType

현재 외부 AI/ASR/TTS/화면인식 확장용으로 주로 사용할 이벤트는 다음과 같다.

| eventType | 용도 |
| --- | --- |
| `proactive_speak` | DesktopMate가 먼저 말을 거는 이벤트 |
| `voice_input` | ASR이 인식한 사용자 발화 |
| `ai_chat_response` | AI 응답 문장 |
| `screen_context_detected` | 일반 화면 맥락 감지 |
| `game_detected` | 게임 화면 또는 게임 앱 감지 |
| `app_detected` | 사용 중인 앱 감지 |

기존 `mateEvents.ts`에 있는 이벤트도 계속 사용할 수 있다. 예를 들면 `sleepy_no_face`, `angry_turtle_neck`, `jump_hand_up`, `character_touch`, `drink_completed`, `custom_event` 등이 있다.

## 5. MateEventPayload 주요 필드

현재 `DesktopMate/src/types.ts` 기준 주요 필드는 다음과 같다.

| 필드 | 필수 여부 | 설명 |
| --- | --- | --- |
| `eventType` | 필수 | 이벤트 이름. 예: `ai_chat_response`, `game_detected` |
| `source` | 선택 | 이벤트 출처. 예: `ai`, `asr`, `screen_vision`, `webcam` |
| `message` | 선택 | 말풍선에 우선 표시할 문장 |
| `targetState` | 선택 | 캐릭터 상태. 현재 주요 값: `idle`, `walk`, `sit`, `fall`, `drag`, `talk`, `focus` |
| `intensity` | 선택 | 이벤트 강도. DB score 계산 등에 사용할 수 있는 숫자 |
| `cooldownMs` | 선택 | 같은 이벤트가 너무 자주 반복되지 않게 하는 cooldown |
| `context` | 선택 | 화면/앱/게임 인식 결과 등 외부 맥락. `Record<string, unknown>` |
| `data` | 선택 | 클릭 좌표 등 이벤트별 부가 데이터 |
| `dialogueCode` | 선택 | DB 대사 코드 메타데이터 |

그 외에도 `durationMs`, `priority`, `scores`, `emotion`, `tone`, `metadata` 같은 선택 필드가 있다. 외부 모듈은 필요한 필드만 보내면 된다.

## 6. JSONL 사용법

외부 모듈은 `event-bridge/mate-events.jsonl`에 JSON 한 줄을 append한다.

규칙:

- 한 줄에 하나의 JSON 객체만 작성한다.
- UTF-8로 작성한다.
- 잘못된 JSON은 무시되거나 경고 처리될 수 있다.
- JSONL은 WebSocket을 대체하지 않고, 현재 안정적인 파일 기반 입력 경로로 유지된다.

간단한 예시:

```json
{"eventType":"voice_input","source":"asr","message":"오늘 일정 알려줘","targetState":"talk"}
```

자세한 예시는 [sample-events.jsonl](./sample-events.jsonl)을 참고한다.

## 7. AI 요청 JSONL

DesktopMate의 AI 메시지 입력 패널은 응답 이벤트 파일이 아니라 요청 전용 파일에 사용자 입력을 append한다.

| 방향 | 파일 | 역할 |
| --- | --- | --- |
| DesktopMate -> AiBridge | `event-bridge/ai-requests.jsonl` | 사용자 AI 요청 |
| AiBridge -> DesktopMate | `event-bridge/mate-events.jsonl` | AI 응답 또는 실패 이벤트 |

요청 예시:

```json
{"requestType":"ai_chat_request","requestId":"req-example","source":"desktopmate_chat","message":"안녕","createdAt":"2026-06-19T12:00:00.000Z"}
```

성공 응답 예시:

```json
{"eventType":"ai_chat_response","source":"ai_bridge","message":"안녕하세요. 오늘도 천천히 같이 해봐요.","context":{"requestId":"req-example"}}
```

Gemini 실패 응답 예시:

```json
{"eventType":"ai_connection_failed","source":"ai_bridge","context":{"requestId":"req-example","provider":"gemini","reason":"rate_limited"}}
```

현재 MVP는 이전 대화 기록과 대화 문맥 저장을 하지 않는다. 한 번에 하나의 요청만 보내고, 응답은 DesktopMate 캐릭터 말풍선에 표시한다.

## 8. WebSocket 사용법

WebSocket은 현재 추가 입력 경로다. 기본값은 비활성화되어 있다.

DesktopMate 내부에서는 native WebSocket client를 사용한다. 외부 backend는 [websocket-message-examples.json](./websocket-message-examples.json)의 형식으로 메시지를 보낼 수 있다.

지원 type:

- `mate_event`
- `ai_text`
- `voice_text`
- `screen_context`
- `connection_status`

`connection_status`는 현재 말풍선 이벤트로 만들지 않고 무시한다. 나중에 설정 UI나 연결 상태 표시 기능과 연결할 수 있다.

## 9. message와 fallback 규칙

- `payload.message`가 있으면 그 문구를 우선 사용한다.
- `message`가 없으면 `dialogueDatabase` 조회 또는 `mateEvents.ts` fallback을 사용한다.
- 외부 모듈이 확정된 문장을 보여주고 싶으면 `message`를 넣는다.
- DesktopMate DB/fallback에 맡기고 싶으면 `message` 없이 `eventType`만 보낼 수 있다.

예:

```json
{"eventType":"game_detected","source":"screen_vision","targetState":"talk"}
```

이 경우 DesktopMate는 DB 또는 fallback 규칙으로 말풍선 문장을 선택한다.

## 10. 외부 모듈이 하면 안 되는 일

- `DesktopMate/src/App.tsx` 직접 수정 금지
- React state 직접 조작 금지
- 외부 프로세스에서 `emitMateEvent` 직접 import 금지
- DesktopMate 내부 physics/window/drag/fall 로직 수정 금지
- AI/ASR/TTS/화면인식 엔진을 DesktopMate 내부에 직접 넣지 말 것
- API key를 DesktopMate 코드에 직접 넣지 말 것
- 모델 파일을 DesktopMate 앱 내부에 섞지 말 것

외부 기능은 별도 모듈에서 처리하고, 결과만 JSONL 또는 WebSocket으로 보낸다.

## 11. 권장 외부 모듈 구조

`AiBridge`:

- LLM/Gemini API 처리
- 결과를 `ai_chat_response` 또는 `ai_text`로 전송

`AsrModule`:

- 음성 인식 처리
- 결과를 `voice_input` 또는 `voice_text`로 전송

`ScreenVisionModule`:

- 화면/게임/앱 인식
- 결과를 `screen_context_detected`, `game_detected`, `app_detected` 또는 `screen_context`로 전송

`TtsModule`:

- 고급 TTS 처리
- DesktopMate 내부 browser TTS와 구분
- 추후 audio URL/base64 연동이 필요하면 별도 규격 추가

## 12. 현재 한계 / TODO

- WebSocket 기본값은 OFF
- 자동 reconnect 없음
- `connection_status` UI 없음
- browser TTS는 기본 OFF
- 고급 TTS backend 연동 없음
- 실제 외부 AI/ASR/화면인식 backend는 아직 별도 구현 필요
