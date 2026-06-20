# GigaChad Within Launcher Draft

## 목적

이 패키지는 GigaChad-within 런처의 첫 실행 가능한 초안입니다. 서버 연동, 앱 다운로드, 실제 프로그램 실행 같은 기능은 아직 넣지 않고, Electron 창과 React 기반 UI 구조가 정상적으로 뜨는지만 확인할 수 있게 만들었습니다.

## 포함된 기능

- Electron 데스크톱 창 실행
- React + Vite 기반 렌더러 화면
- 런처 최초 설정 탭
- Program Files 런처 복사 및 시작 메뉴 바로가기 생성
- 선택적 바탕 화면 바로가기 생성
- Roaming AppData의 본 앱 설치 상태 확인
- 본 앱 실행 또는 개발용 테스트 실행
- 서버 패키지 다운로드 및 AppData 설치
- Python 3.11 상태 확인 및 winget 설치 명령 실행
- 앱 실행 버튼
- Home, Apps, 서버 연결 테스트, Settings 탭 전환
- `http://2243104.dauswc.org/` GET 요청 테스트
- index.html 응답 본문 표시
- `http://100.109.235.82:8080/sample.png` 이미지 다운로드 및 미리보기
- `http://100.109.235.82:8080/GigaChad-within.zip` 단순 ZIP 다운로드
- `http://2243104.dauswc.org/tester/download?filename=GigaChad-within.zip` API ZIP 다운로드
- 네트워크 실패 또는 HTML이 아닌 응답에 대한 붉은색 경고 표시
- 종료 버튼
- Windows 패키징용 electron-builder 설정

## 제외된 기능

- 서버 API 요청
- 실제 앱 실행
- 앱 다운로드/업데이트
- 로그인 또는 계정 기능
- 별도 아이콘 제작

## 서버 연결 테스트

`서버 연결 테스트` 탭은 세 개의 카드로 구성되어 있습니다.

### HTML 응답 테스트

버튼을 누르면 Electron 메인 프로세스가 다음 주소로 GET 요청을 보냅니다.

```text
http://2243104.dauswc.org/
```

응답 상태가 성공이고 본문이 HTML로 판단되면 응답 내용을 텍스트 창에 표시합니다. 응답이 없거나 네트워크 연결에 실패하거나 index.html로 판단되지 않으면 붉은색 경고창을 표시합니다.

### 파일 단순 요청 테스트

파이썬 기본 웹서버가 실행되어 있다는 가정으로 다음 파일을 직접 요청합니다.

```text
http://100.109.235.82:8080/sample.png
http://100.109.235.82:8080/GigaChad-within.zip
```

받은 파일은 사용자 다운로드 폴더에 저장합니다. `sample.png`는 저장 후 앱 화면에 미리보기도 표시합니다.

### 실행된 서버에 직접 API 요청 테스트

도메인에 매핑된 다운로드 API가 준비되어 있다는 가정으로 다음 주소에 요청합니다.

```text
http://2243104.dauswc.org/tester/download?filename=GigaChad-within.zip
```

응답 파일은 사용자 다운로드 폴더에 `GigaChad-within-api.zip` 이름으로 저장합니다.

## 런처 최초 설정

`런처 최초 설정` 탭은 런처 패키지가 다음 위치에 있는지 확인합니다.

```text
C:\Program Files\GigaChadWithin\Launcher
```

설치되어 있지 않으면 현재 런처 패키지를 해당 위치로 복사하고 시작 메뉴 바로가기를 만듭니다. 바탕 화면 바로가기는 체크박스로 선택할 수 있습니다. Program Files 쓰기와 공용 시작 메뉴 바로가기 생성은 관리자 권한이 필요할 수 있으므로 Windows UAC 승인이 뜰 수 있습니다.

## 본 앱 설치 및 실행

Home 탭은 다음 위치에 본 앱 패키지가 있는지 확인합니다.

```text
C:\Users\사용자\AppData\Roaming\GigaChadWithin
```

본 앱 실행 파일이 확인되면 `앱 실행` 버튼이 활성화됩니다. 아직 본 앱이 없으면 Apps 탭에서 서버 패키지를 설치해야 합니다.

개발 중에는 `테스트용 실행` 버튼으로 다음 명령 묶음을 새 PowerShell 창에서 실행합니다.

```powershell
.\.venv\Scripts\python.exe .\AiBridge\src\main.py
.\.venv\Scripts\python.exe .\webcam_inbeom\posemodel.py
.\.venv\Scripts\python.exe .\webcam_inbeom\test.py
cd .\DesktopMate
npm run dev
```

## 앱 패키지 설치

Apps 탭의 설치 버튼은 다음 서버 요청으로 패키지를 내려받습니다.

```text
http://2243104.dauswc.org/tester/download?filename=GigaChad-within-package.zip
```

다운로드한 ZIP은 압축 해제 후 Roaming AppData의 `GigaChadWithin` 폴더로 복사됩니다. 패키지 내부에 `install.ps1`이 있으면 해당 스크립트를 실행하여 추가 의존성 설치를 수행합니다.

## Python 안내

Python은 3.11 버전을 권장합니다. 런처는 `py -3.11 --version`과 `python --version`으로 상태를 확인하고, 설치 버튼을 누르면 다음 명령을 새 PowerShell 창에서 실행합니다.

```powershell
winget install -e --id Python.Python.3.11
```

## 폴더 구조

```text
Launcher/
  electron/
    main.cjs        Electron 메인 프로세스
    preload.cjs     렌더러와 Electron 사이의 안전한 연결
  src/
    App.tsx         런처 UI 및 서버 연결 테스트 화면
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
