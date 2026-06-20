# GigaChad Within Launcher Draft

## 목적

이 패키지는 GigaChad-within 런처의 첫 실행 가능한 초안입니다. 서버 연동, 앱 다운로드, 실제 프로그램 실행 같은 기능은 아직 넣지 않고, Electron 창과 React 기반 UI 구조가 정상적으로 뜨는지만 확인할 수 있게 만들었습니다.

## 포함된 기능

- Electron 데스크톱 창 실행
- React + Vite 기반 렌더러 화면
- 앱 실행 버튼
- Home, Apps, Settings 탭 전환
- 종료 버튼
- Windows 패키징용 electron-builder 설정

## 제외된 기능

- 서버 API 요청
- 실제 앱 실행
- 앱 다운로드/업데이트
- 로그인 또는 계정 기능
- 별도 아이콘 제작

## 폴더 구조

```text
Launcher/
  electron/
    main.cjs        Electron 메인 프로세스
    preload.cjs     렌더러와 Electron 사이의 안전한 연결
  src/
    App.tsx         런처 UI
    main.tsx        React 진입점
    styles.css      최소 레이아웃 스타일
    vite-env.d.ts   Vite 및 window 타입 선언
  index.html        Vite HTML 진입점
  package.json      실행, 빌드, 패키징 스크립트
  README.md         구조 설명 보고서
```

## 실행 방법

```bash
npm install
npm run dev
```

개발 서버 없이 빌드된 화면을 Electron으로 확인하려면 다음 순서로 실행합니다.

```bash
npm run build
npm start
```

## 패키징 방법

폴더 형태의 Windows 실행 앱을 만들려면 다음 명령을 사용합니다.

```bash
npm run package
```

결과물은 `release/win-unpacked/` 폴더에 생성됩니다. 이 폴더 안의 `.exe`가 실행 파일입니다.

설치형 Windows 배포 파일을 만들려면 다음 명령을 사용합니다.

```bash
npm run dist:win
```

이 경우 `release/` 아래에 설치용 `.exe`가 생성됩니다.

## 아이콘 정책

현재 초안은 Electron 기본 아이콘을 사용합니다. 별도 아이콘이 필요해지는 단계에서 제공된 동아대학교 로고 이미지를 앱 아이콘용 `.ico` 파일로 변환해 적용할 수 있습니다.
