# AiBridge

AiBridge는 DesktopMate 외부 AI 응답 생성 모듈이다.

DesktopMate 내부 코드를 수정하지 않고, `event-bridge/mate-events.jsonl`에 `ai_chat_response` 이벤트를 append해서 DesktopMate 말풍선으로 응답을 전달한다.

## 1차 범위

- CLI 입력
- mock AI 응답 생성
- JSONL append
- DesktopMate 말풍선 출력 확인

이번 1차 구현은 실제 LLM API를 호출하지 않는다. Ollama, OpenAI-compatible API, WebSocket, ASR, TTS 연동은 후속 작업으로 남긴다.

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

## payload 예시

```json
{
  "eventType": "ai_chat_response",
  "source": "ai_bridge",
  "message": "AI 응답 문장"
}
```

## message 정책

- AiBridge는 AI 응답 자체가 출력 대상이므로 `message`를 포함한다.
- 웹캠/화면인식 모듈은 DesktopMate DB/fallback 대사를 쓰기 위해 `message`를 생략할 수 있다.
- AiBridge는 기본적으로 확정된 응답 문장을 `message`로 보낸다.
- 기본 payload에는 `targetState`를 넣지 않는다. DesktopMate의 `ai_chat_response` fallback이 `talk` 상태를 결정하게 둔다.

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
