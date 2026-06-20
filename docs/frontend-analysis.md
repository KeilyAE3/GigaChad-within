# DesktopMate Frontend Analysis

## Summary

현재 DesktopMate는 Electron 데스크톱 앱 위에 Vite, React, TypeScript로 만든 프론트엔드를 올린 구조다. 일반적인 웹 대시보드라기보다, Electron이 두 개의 창을 띄우고 React가 각 창의 화면을 그리는 방식이다.

- 캐릭터 창: 투명, 프레임 없음, 항상 위에 표시되는 작은 오버레이
- 설정 창: 일반 앱 창 형태의 설정/대시보드
- 이벤트 연결: Electron main process가 JSONL 파일, 웹캠 모듈, AI 요청 파일을 다루고 React 화면에는 preload API로 전달
- 스타일: 별도 UI 프레임워크 없이 `src/styles.css`에 직접 작성
- 캐릭터 애니메이션: PNG 프레임과 `src/assets/character/manifest.json` 기반

## Current Stack

| 영역 | 사용 기술 | 확인 위치 |
| --- | --- | --- |
| 데스크톱 런타임 | Electron 30 | `DesktopMate/package.json`, `DesktopMate/electron/main.cjs` |
| 프론트엔드 | React 19 | `DesktopMate/src/main.tsx`, `DesktopMate/src/App.tsx` |
| 개발 서버/빌드 | Vite | `DesktopMate/vite.config.ts` |
| 언어 | TypeScript + 일부 CommonJS | `DesktopMate/src/**/*.ts`, `DesktopMate/electron/*.cjs` |
| 스타일 | 단일 CSS 파일 | `DesktopMate/src/styles.css` |
| 테스트 | Vitest | `DesktopMate/src/reminders.test.ts` |
| 린트 | ESLint | `DesktopMate/eslint.config.js` |

## How The UI Is Composed

`DesktopMate/src/App.tsx`가 현재 프론트엔드의 중심이다. URL query의 `window` 값을 보고 화면을 나눈다.

- `?window=mate`: 바탕화면 위에 떠 있는 캐릭터 오버레이
- `?window=settings`: 설정/대시보드 창

Electron 쪽에서는 `DesktopMate/electron/main.cjs`가 두 창을 만든다.

- `createMateWindow()`: 투명한 캐릭터 전용 창
- `createSettingsWindow()`: 설정창

React와 Electron 사이의 통신은 `DesktopMate/electron/preload.cjs`에서 `window.desktopMate` API로 노출된다. React는 이 API로 드래그, 위치 갱신, 웹캠 실행, 대화 DB 로드, AI 요청 등을 호출한다.

## Key Files To Modify

| 목적 | 수정 위치 |
| --- | --- |
| 설정창 레이아웃/섹션 변경 | `DesktopMate/src/App.tsx`의 `SettingsWindow` |
| 캐릭터 오버레이 UI 변경 | `DesktopMate/src/App.tsx`의 `MateWindow`, `DesktopMate/src/components/DesktopMate.tsx`, `DesktopMate/src/components/SpeechBubble.tsx` |
| 색상, 간격, 카드, 버튼 스타일 변경 | `DesktopMate/src/styles.css` |
| 캐릭터 이미지/애니메이션 추가 | `DesktopMate/src/assets/character/manifest.json`, `DesktopMate/src/assets/character/**` |
| 외부 이벤트 처리 규격 추가 | `DesktopMate/src/types.ts`, `DesktopMate/src/engine/mateEvents.ts`, `DesktopMate/src/engine/externalMessageAdapter.ts` |
| Electron 기능/백엔드 연결 추가 | `DesktopMate/electron/main.cjs`, `DesktopMate/electron/preload.cjs` |
| 루틴/일정 문구 및 기본값 | `DesktopMate/src/reminders.ts` |

## Design Improvement Entry Points

현재 UI는 기능 확인용 MVP에 가깝다. 디자인 개선은 아래 순서가 좋다.

1. `App.tsx`의 거대한 `SettingsWindow`를 섹션별 컴포넌트로 분리한다.
2. `styles.css` 상단에 색상, 간격, radius, shadow 같은 디자인 토큰을 만든다.
3. 공통 컴포넌트를 만든다: `Button`, `Panel`, `StatusBadge`, `SectionHeader`, `TextInput`, `Toggle`, `Slider`.
4. 설정창을 "운영 대시보드"처럼 재구성한다.
5. 캐릭터 오버레이는 지나치게 꾸미기보다 말풍선, 반응 상태, 포커스 모드 가시성만 정돈한다.

추천 폴더 구조:

```text
DesktopMate/src/
  components/
    DesktopMate.tsx
    SpeechBubble.tsx
    ui/
      Button.tsx
      Panel.tsx
      StatusBadge.tsx
  windows/
    MateWindow.tsx
    SettingsWindow.tsx
  settings/
    BasicSettingsPanel.tsx
    RoutinePanel.tsx
    SchedulePanel.tsx
    IntegrationPanel.tsx
    AiChatPanel.tsx
  styles.css
```

## Development Environment

기본 실행은 `DesktopMate` 폴더에서 진행한다.

```powershell
npm install
npm run dev
```

검증 명령:

```powershell
npm run build
npm run lint
npm run test
```

앱 배포까지 생각하면 현재는 패키징 도구가 빠져 있다. Windows 설치 파일이나 zip 배포가 필요하면 `electron-builder` 또는 `electron-forge`를 추가하는 것이 좋다.

## Current Limitations

- 설정창 UI가 `App.tsx` 한 파일에 몰려 있어 디자인 담당자가 섹션 단위로 다루기 어렵다.
- 디자인 토큰과 공통 컴포넌트가 없어 버튼, 카드, 입력창의 규칙을 재사용하기 어렵다.
- 다운로드/업데이트/모듈 실행 상태를 종합 관리하는 별도 런처 화면은 아직 없다.
- 외부 DB 경로 탐색 로직과 실제 저장 폴더 이름이 완전히 정리되어 있지 않아 배포 전에 경로 정책을 확정해야 한다.
- README와 일부 문서 출력에서 한글 인코딩이 깨져 보이는 파일이 있다. 디자인/기획 전달 문서는 UTF-8 기준으로 새로 정리하는 편이 안전하다.

## Recommended Next Frontend Tasks

1. 설정창 컴포넌트 분리
2. UI 토큰과 공통 컨트롤 추가
3. 런처 메인 화면 설계: 실행 상태, 캐릭터 선택, 모듈 연결, 로그, 다운로드/업데이트
4. 캐릭터/앱 정보 문서 페이지와 서버 다운로드 페이지 연결
5. Electron 패키징 도구 추가
