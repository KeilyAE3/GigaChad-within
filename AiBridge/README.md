# AiBridge

AiBridge는 DesktopMate 외부에서 AI 응답을 생성하고, 결과를 `event-bridge/mate-events.jsonl`에 JSONL로 append하는 독립 모듈이다.

DesktopMate 내부 React state나 `emitMateEvent`를 직접 import하지 않는다. DesktopMate와 AiBridge의 연결은 JSONL 파일로만 이뤄진다.

## 현재 범위

- DesktopMate AI 입력 패널 요청 처리
- CLI 입력 테스트
- mock provider
- Gemini provider
- JSONL watcher
- JSONL append
- `requestId` 왕복

ASR, TTS, 화면 인식, WebSocket 서버, 메모리 DB, 대화 기록 UI는 포함하지 않는다.

## 실행 순서

발표/시연에서는 AiBridge를 먼저 실행한 뒤 DesktopMate를 실행한다.

AiBridge 실행:

```powershell
cd C:\study\jabis\AiBridge
python src\main.py
```

DesktopMate 실행:

```powershell
cd C:\study\jabis\DesktopMate
npm run dev
```

AiBridge를 실행해야 `ai-requests.jsonl` watcher가 동작한다.

## JSONL 방향

| 방향 | 파일 | 역할 |
| --- | --- | --- |
| DesktopMate -> AiBridge | `C:\study\jabis\event-bridge\ai-requests.jsonl` | 사용자 AI 요청 |
| AiBridge -> DesktopMate | `C:\study\jabis\event-bridge\mate-events.jsonl` | AI 응답 또는 실패 이벤트 |

두 파일은 append only로 사용한다. 기존 내용을 overwrite하지 않는다.

## 요청 JSON 예시

DesktopMate 입력 패널은 다음 형식으로 `ai-requests.jsonl`에 요청을 append한다.

```json
{
  "requestType": "ai_chat_request",
  "requestId": "req-example",
  "source": "desktopmate_chat",
  "message": "안녕",
  "createdAt": "2026-06-19T12:00:00.000Z"
}
```

AiBridge는 시작 시점의 파일 끝 offset부터 읽는다. 따라서 AiBridge 시작 전에 이미 있던 과거 요청은 다시 처리하지 않는다.

## 성공 응답 예시

mock 또는 Gemini 성공 응답은 `ai_chat_response`로 전송된다.

```json
{
  "eventType": "ai_chat_response",
  "source": "ai_bridge",
  "message": "안녕하세요. 오늘도 천천히 같이 해봐요.",
  "context": {
    "requestId": "req-example",
    "provider": "gemini"
  }
}
```

`message`는 DesktopMate 말풍선에 그대로 표시된다.

## 실패 응답 예시

Gemini 호출 실패 시 mock 문장으로 위장하지 않는다. `message` 없는 `ai_connection_failed` 이벤트를 보낸다.

```json
{
  "eventType": "ai_connection_failed",
  "source": "ai_bridge",
  "context": {
    "requestId": "req-example",
    "provider": "gemini",
    "reason": "rate_limited"
  }
}
```

실패 대사는 DesktopMate dialogue DB에서 `ai_connection_failed` event_code로 조회된다. 정식 DB 업데이트 전까지 DesktopMate의 `src/data/dialogues/temporary_ai_failure_dialogues.json`을 임시로 사용하며, DB 대사가 없을 때는 `mateEvents.ts` fallback 문구가 사용된다.

## Provider 설정

기본 provider는 `mock`이다.

```text
AIBRIDGE_PROVIDER=mock
```

실제 발표용 provider는 `gemini`다. Gemini API key는 Google AI Studio에서 발급하고, 실제 key는 로컬 `.env`에만 저장한다.

```text
AIBRIDGE_PROVIDER=gemini
AIBRIDGE_INPUT_MODE=jsonl
AIBRIDGE_GEMINI_API_KEY=실제_Gemini_API_KEY
AIBRIDGE_GEMINI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
AIBRIDGE_GEMINI_MODEL=gemini-2.5-flash
AIBRIDGE_REQUEST_TIMEOUT_SEC=20
```

`AIBRIDGE_GEMINI_BASE_URL`은 브라우저로 접속하는 웹페이지 주소가 아니라 API 요청 기준 주소다. 실제 호출 URL은 다음과 같다.

```text
https://generativelanguage.googleapis.com/v1beta/openai/chat/completions
```

Gemini API key는 다음 우선순위로 읽는다.

```text
AIBRIDGE_GEMINI_API_KEY
-> GEMINI_API_KEY
-> GOOGLE_API_KEY
-> 빈 값
```

API key 전체를 콘솔에 출력하지 않는다.

## .env 사용

AiBridge는 시작 시 `C:\study\jabis\AiBridge\.env` 파일을 자동으로 읽는다. PowerShell 환경변수가 이미 설정되어 있으면 그 값이 `.env`보다 우선한다.

`.env` 파일은 git에 커밋하면 안 된다. `.env.example`을 복사해서 `.env`를 만들고, 발표 전에 Gemini API key를 넣어두면 실행 시 터미널에 key를 입력하지 않아도 된다.

## 환경변수

| 이름 | 기본값 | 설명 |
| --- | --- | --- |
| `AIBRIDGE_PROVIDER` | `mock` | `mock` 또는 `gemini` |
| `AIBRIDGE_INPUT_MODE` | `both` | `cli`, `jsonl`, `both` 중 하나 |
| `AIBRIDGE_BRIDGE_FILE` | `C:\study\jabis\event-bridge\mate-events.jsonl` | DesktopMate 응답 이벤트 JSONL |
| `AIBRIDGE_REQUEST_FILE` | `C:\study\jabis\event-bridge\ai-requests.jsonl` | DesktopMate AI 요청 JSONL |
| `AIBRIDGE_REQUEST_POLL_INTERVAL_MS` | `300` | 요청 파일 polling 간격 |
| `AIBRIDGE_MAX_REPLY_CHARS` | `300` | 말풍선에 보낼 응답 최대 길이 |
| `AIBRIDGE_REQUEST_TIMEOUT_SEC` | `20` | Gemini API 요청 timeout |
| `AIBRIDGE_GEMINI_API_KEY` | 없음 | Gemini provider 사용 시 필요 |
| `AIBRIDGE_GEMINI_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta/openai` | Gemini OpenAI-compatible API 기준 주소 |
| `AIBRIDGE_GEMINI_MODEL` | `gemini-2.5-flash` | Gemini 모델명 |

## 입력 모드

- `cli`: 터미널 입력만 사용
- `jsonl`: `ai-requests.jsonl` watcher만 사용
- `both`: CLI와 JSONL watcher를 함께 사용

DesktopMate 입력 UI 연동만 확인할 때는 `AIBRIDGE_INPUT_MODE=jsonl`을 권장한다.

## 현재 제한

- 이전 대화 기록 없음
- 대화 문맥 저장 없음
- 한 번에 하나의 DesktopMate 요청만 보내는 UI 구조
- streaming 응답 없음
- WebSocket 요청 경로 없음
- DesktopMate와 AiBridge를 함께 실행하는 런처 없음

## 금지사항

- DesktopMate 내부 파일 직접 수정 금지
- 외부 프로세스에서 `emitMateEvent` 직접 import 금지
- `event-bridge` overwrite 금지
- API key 커밋 금지
- 실제 API key를 README, 코드, `.env.example`에 작성 금지
- 모델 파일을 DesktopMate 앱 내부에 섞지 말 것
## 캐릭터별 Persona Prompt

DesktopMate가 `ai-requests.jsonl`에 `characterCode`를 함께 보내면
AiBridge는 `database_by_json/character_profile/character_profile.json`에서
같은 `character_code`를 찾아 캐릭터별 system prompt를 생성한다.

요청 예시:

```json
{
  "requestType": "ai_chat_request",
  "requestId": "req-example",
  "source": "desktopmate_chat",
  "characterCode": "bocchi_gotoh",
  "message": "안녕",
  "createdAt": "2026-06-19T12:00:00.000Z"
}
```

지원 캐릭터:

```text
zundamon
bocchi_gotoh
blooky
```

프로필 파일:

```text
database_by_json/character_profile/character_profile.json
```

프로필 파일 경로는 환경 변수로 바꿀 수 있다.

```text
AIBRIDGE_CHARACTER_PROFILE_FILE=C:\study\jabis\database_by_json\character_profile\character_profile.json
```

`characterCode`가 없거나 유효하지 않으면 기존 공통 DesktopMate prompt를
사용한다. 이 경우 AiBridge는 중단되지 않고 응답 context에
`personaFallback: true`를 포함할 수 있다.
