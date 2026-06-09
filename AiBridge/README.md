# AiBridge

AiBridge는 DesktopMate 외부에서 AI 응답을 생성하고, 결과를 `event-bridge/mate-events.jsonl`에 JSONL로 append하는 독립 모듈이다.

DesktopMate 내부 코드를 직접 수정하지 않고 `ai_chat_response` 이벤트를 보내 말풍선 출력까지 연결한다.

## 현재 범위

- CLI 입력
- mock 응답 생성
- OpenAI Responses API provider
- JSONL append
- DesktopMate 말풍선 출력 확인

이번 구현은 ASR, TTS, 화면 인식, WebSocket 서버, 메모리 DB를 포함하지 않는다.

## 실행 순서

DesktopMate 실행:

```powershell
cd C:\study\jabis\DesktopMate
npm run dev
```

AiBridge 실행:

```powershell
cd C:\study\jabis\AiBridge
python src\main.py
```

CLI에서 문장을 입력한다.

```text
오늘 집중이 안 돼
```

종료하려면 `exit` 또는 `quit`을 입력한다.

## 기본 event-bridge 경로

```text
C:\study\jabis\event-bridge\mate-events.jsonl
```

AiBridge는 이 파일을 append 모드로만 열고, 기존 내용을 overwrite하지 않는다.

## 전송 payload 예시

```json
{
  "eventType": "ai_chat_response",
  "source": "ai_bridge",
  "message": "AI 응답 문장"
}
```

AiBridge는 AI 응답 자체가 출력 대상이므로 `message`를 포함한다. 기본 payload에는 `targetState`를 넣지 않고, DesktopMate의 `ai_chat_response` fallback이 `talk` 상태를 결정하게 둔다.

## Provider 설정

기본 provider는 `mock`이다.

```powershell
$env:AIBRIDGE_PROVIDER="mock"
python src\main.py
```

## 발표/시연용 .env 설정

AiBridge는 시작 시 `C:\study\jabis\AiBridge\.env` 파일을 자동으로 읽는다. PowerShell 환경변수가 이미 설정되어 있으면 그 값이 `.env`보다 우선한다.

`.env` 파일은 git에 커밋하면 안 된다. `.env.example`을 복사해서 `.env`를 만들고, 발표 전에 API key를 넣어두면 실행할 때마다 터미널에 key를 입력하지 않아도 된다.

실행 명령은 단순하게 유지된다.

```powershell
cd C:\study\jabis\AiBridge
python src\main.py
```

OpenAI provider용 `.env` 예시:

```text
AIBRIDGE_PROVIDER=openai
AIBRIDGE_OPENAI_API_KEY=your_api_key_here
AIBRIDGE_OPENAI_BASE_URL=https://api.openai.com/v1
AIBRIDGE_OPENAI_MODEL=gpt-4.1-mini
AIBRIDGE_REQUEST_TIMEOUT_SEC=20
```

실제 API key는 README, 코드, `.env.example`에 적지 말고 로컬 `.env`에만 둔다.

OpenAI provider를 쓰려면 사용자가 직접 API key를 준비해야 한다. 보통 설정해야 하는 값은 다음 세 가지다.

- `AIBRIDGE_PROVIDER=openai`
- `AIBRIDGE_OPENAI_API_KEY`
- `AIBRIDGE_OPENAI_MODEL`

`AIBRIDGE_OPENAI_BASE_URL=https://api.openai.com/v1`은 브라우저로 접속하는 웹페이지 주소가 아니라 API 요청의 기준 주소다. 실제 호출 URL은 다음과 같다.

```text
https://api.openai.com/v1/responses
```

보통은 base URL을 바꾸지 않아도 된다. 바꿔야 하는 값은 API key와 model이다.

PowerShell 실행 예시:

```powershell
cd C:\study\jabis\AiBridge
$env:AIBRIDGE_PROVIDER="openai"
$env:AIBRIDGE_OPENAI_API_KEY="여기에_실제_API_KEY"
$env:AIBRIDGE_OPENAI_MODEL="gpt-4.1-mini"
$env:AIBRIDGE_OPENAI_BASE_URL="https://api.openai.com/v1"
python src\main.py
```

API key는 코드에 직접 쓰지 말고 PowerShell 환경변수나 로컬 `.env` 파일로 관리한다.

API key가 없거나 OpenAI 호출이 실패하면 AiBridge 프로세스는 종료되지 않고 mock 응답으로 fallback한다.

## 환경변수

| 이름 | 기본값 | 설명 |
| --- | --- | --- |
| `AIBRIDGE_PROVIDER` | `mock` | `mock` 또는 `openai` |
| `AIBRIDGE_BRIDGE_FILE` | `C:\study\jabis\event-bridge\mate-events.jsonl` | DesktopMate JSONL bridge 파일 |
| `AIBRIDGE_MAX_REPLY_CHARS` | `300` | 말풍선에 보낼 응답 최대 길이 |
| `AIBRIDGE_OPENAI_API_KEY` | 없음 | OpenAI provider 사용 시 필요 |
| `AIBRIDGE_OPENAI_BASE_URL` | `https://api.openai.com/v1` | API 요청 기준 주소 |
| `AIBRIDGE_OPENAI_MODEL` | `gpt-4.1-mini` | OpenAI Responses API model |
| `AIBRIDGE_REQUEST_TIMEOUT_SEC` | `20` | API 요청 timeout |

## message 정책

- AiBridge는 AI 응답 자체가 출력 대상이므로 `message`를 포함한다.
- 웹캠/화면인식 모듈은 DesktopMate DB/fallback에 맡기기 위해 `message`를 생략할 수 있다.
- AiBridge는 기본적으로 확정된 응답 문장을 `message`로 보낸다.

## 금지사항

- DesktopMate 내부 파일 직접 수정 금지
- `DesktopMate/src/App.tsx` 직접 수정 금지
- 외부 프로세스에서 `emitMateEvent` 직접 import 금지
- `event-bridge` overwrite 금지
- API key 커밋 금지
- 모델 파일을 DesktopMate 앱 내부에 섞지 말 것

## 후속 TODO

- Ollama provider
- OpenAI-compatible provider
- WebSocket mode
- DesktopMate 입력창 또는 별도 채팅 UI
- ASR 연동
- 고급 TTS 연동
