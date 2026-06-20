# Launcher UI Proposal

## Recommended Direction

런처 앱은 현재 DesktopMate와 같은 Electron + React + TypeScript 기반으로 개발하는 것을 추천한다. 이유는 명확하다.

- 이미 Electron 환경이 구성되어 있다.
- 투명 오버레이, always-on-top, 로컬 파일, 외부 프로세스 실행처럼 데스크톱 기능이 필요하다.
- React 기반 UI는 디자인 담당자가 화면 단위로 개선하기 쉽다.
- Windows 배포를 우선한다면 Electron 생태계가 가장 빠르다.

Tauri도 장기적으로는 가볍다는 장점이 있지만, 현재 프로젝트의 핵심인 데스크톱 오버레이, Python 모듈 실행, 파일 브리지, Windows 친화 배포를 빠르게 묶기에는 Electron을 유지하는 편이 안정적이다.

## Product Structure

앱은 두 층으로 나누는 것이 좋다.

| 층 | 역할 |
| --- | --- |
| Launcher Window | 앱 실행, 모듈 상태, 캐릭터 선택, 다운로드/업데이트, 설정, 로그 |
| Desktop Mate Overlay | 바탕화면 캐릭터 표시, 반응, 말풍선, 드래그, 간단한 상호작용 |

현재 DesktopMate는 오버레이와 설정창이 함께 들어 있다. 앞으로는 설정창을 "런처"로 확장하고, 캐릭터 창은 최대한 가볍게 유지하는 방향이 좋다.

## Suggested Main Layout

```text
┌──────────────────────────────────────────────┐
│ GigaChad-within Launcher        상태/버전     │
├──────────────┬───────────────────────────────┤
│ Home         │ 캐릭터 미리보기 + 실행 버튼    │
│ Characters   │ 모듈 상태 요약                 │
│ Integrations │ 최근 이벤트/로그               │
│ Health       │ 빠른 설정                      │
│ AI Chat      │                               │
│ Settings     │                               │
└──────────────┴───────────────────────────────┘
```

## Core Screens

### Home

- DesktopMate 실행/중지
- 현재 캐릭터 미리보기
- AiBridge, Webcam, Event Bridge 상태
- 최신 서버 데이터 동기화 상태
- 최근 이벤트 5개

### Characters

- 서버에서 제공하는 캐릭터 목록
- 캐릭터별 이름, 설명, 지원 애니메이션, 상태 DB 여부
- 다운로드/적용 버튼
- 현재 선택된 캐릭터 표시

### Integrations

- AiBridge 실행 상태
- Webcam/Posture 모듈 실행 상태
- JSONL bridge 파일 위치
- WebSocket 사용 여부
- 모듈별 오류 메시지와 재시도 버튼

### Health / Routine

- 물 마시기, 스트레칭, 눈 휴식 주기
- 일정 알림
- 집중 모드
- 말투 선택

### AI Chat

- 캐릭터에게 메시지 보내기
- 최근 대화 기록
- 응답 대기 상태
- API/provider 상태

### Settings

- 캐릭터 크기
- 자동 실행
- 파일 경로
- 로그 보존 기간
- 초기화

## UI Technology Recommendation

MVP 단계:

- React + TypeScript 유지
- CSS module 또는 현재 단일 CSS에서 시작
- `src/components/ui`에 공통 UI 컴포넌트 추가
- 아이콘이 필요하면 `lucide-react` 추가

조금 더 정돈된 단계:

- Radix UI primitives로 접근성 있는 Toggle, Dialog, Tabs, Select 구성
- 디자인 토큰을 CSS variables로 관리
- 상태 관리는 처음에는 React state로 충분하고, 화면이 늘어나면 Zustand 같은 작은 store 도입

배포 단계:

- `electron-builder`로 Windows zip/installer 생성
- 다운로드 페이지의 버튼이 최신 빌드 파일을 가리키도록 서버 경로 고정
- 앱 안에는 버전 표시와 업데이트 확인 버튼 추가

## Design Brief For Designer

디자인 담당자에게는 "귀여운 캐릭터 앱"보다 "데스크톱 companion을 관리하는 조용한 런처"라고 설명하는 것이 좋다.

디자인 목표:

- 사용자가 지금 무엇이 실행 중인지 바로 알 수 있어야 한다.
- 캐릭터는 감성 요소지만, 런처 UI는 상태 확인과 설정 변경이 쉬워야 한다.
- 기능이 많아져도 홈 화면은 복잡하지 않아야 한다.
- 오류가 났을 때 어떤 모듈이 문제인지 바로 보여야 한다.

보완하면 좋은 부분:

- 현재 설정창의 어두운 민트 계열을 유지하되 색상 수를 줄이고 대비를 정리한다.
- 모든 패널에 동일한 제목, 설명, 액션 버튼 위치 규칙을 적용한다.
- 실행 상태는 텍스트만 두지 말고 상태 배지로 표시한다.
- 캐릭터 선택 화면에는 작은 썸네일, 지원 이벤트, 다운로드 상태를 같이 보여준다.
- 버튼은 "실행", "중지", "적용", "초기화"처럼 행동 단위로 명확히 구분한다.
- 오류 메시지는 긴 로그 전체보다 요약과 상세 보기로 나눈다.

디자인 산출물 체크리스트:

- 런처 홈 화면
- 캐릭터 목록/상세 화면
- 통합 모듈 상태 화면
- 건강 루틴/일정 설정 화면
- AI Chat 화면
- 기본 설정 화면
- 로딩, 빈 상태, 오류 상태
- 캐릭터 오버레이 말풍선 스타일

## Implementation Roadmap

1. 현재 설정창을 섹션 컴포넌트로 분리한다.
2. 공통 UI 컴포넌트와 CSS tokens를 만든다.
3. Launcher Home 화면을 추가한다.
4. 캐릭터 목록을 `database_by_json`과 서버 응답 형식에 맞춰 표시한다.
5. Electron main process에서 AiBridge/Webcam/DesktopMate 프로세스 상태를 관리한다.
6. `electron-builder`로 배포물을 만든다.
7. `site/index.html`의 다운로드 버튼을 실제 최신 배포물 경로에 연결한다.
