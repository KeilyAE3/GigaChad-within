# GigaChad Within Launcher

Electron + React + Vite 기반 Windows 런처입니다.

## 포함된 기능

- Program Files 런처 최초 설정
- 서버의 `GigaChad_Launcher.zip` 다운로드 후 `C:\Program Files\GigaChadWithin\Launcher`에 설치
- 시작 메뉴 바로가기 생성, 선택적 바탕 화면 바로가기 생성
- Roaming AppData의 본 앱 설치 상태 확인
- 본 앱 실행 및 개발용 테스트 실행
- 서버의 `GigaChad-within.zip` 다운로드 후 `%APPDATA%\GigaChadWithin`에 설치
- `install.ps1` 실행을 통한 Python 의존성 구성
- Python 3.11 확인 및 winget 설치 명령 실행
- 서버 연결 테스트, 단순 파일 다운로드 테스트, API 다운로드 테스트
- Extension 탭에서 서버 캐릭터 목록 조회 및 캐릭터 ZIP 설치

## 런처 최초 설정

런처는 다음 주소에서 런처 패키지를 내려받습니다.

```text
http://2243104.dauswc.org/tester/download?filename=GigaChad_Launcher.zip
```

설치 대상은 다음 위치입니다.

```text
C:\Program Files\GigaChadWithin\Launcher
```

Program Files 쓰기와 공용 시작 메뉴 바로가기 생성은 관리자 권한이 필요하므로 Windows UAC 승인이 뜹니다.

## 본 앱 설치

Apps 탭은 다음 주소에서 본 앱 패키지를 내려받습니다.

```text
http://2243104.dauswc.org/tester/download?filename=GigaChad-within.zip
```

설치 대상은 현재 Windows 계정의 Roaming AppData입니다.

```text
%APPDATA%\GigaChadWithin
```

다운로드한 임시 ZIP과 압축 해제 임시 폴더는 설치 흐름이 끝나면 제거됩니다.

## Extension 탭

캐릭터 목록은 서버의 다음 파일을 기준으로 표시합니다.

```text
http://2243104.dauswc.org/package/characters/character_profile.json
```

썸네일은 다음 경로를 기준으로 요청합니다.

```text
http://2243104.dauswc.org/package/characters/{character_code}/thumbnail.png
http://2243104.dauswc.org/package/characters/{character_code}/thumbnail.jpg
```

캐릭터 다운로드는 다음 API를 호출합니다.

```text
http://2243104.dauswc.org/tester/download-character?character_code={character_code}
```

서버에는 다음 중 하나의 ZIP 파일이 있어야 합니다.

```text
package/characters/{character_code}.zip
package/character/{character_code}.zip
```

캐릭터 ZIP을 설치하면 다음 위치에 파일을 배치합니다.

```text
%APPDATA%\GigaChadWithin\database_by_json\{character_code}
%APPDATA%\GigaChadWithin\DesktopMate\src\assets\character\{character_code}
%APPDATA%\GigaChadWithin\database_by_json\character_profile\character_profile.json
```

개발 환경에서 AppData 패키지가 없고 리포지토리 루트가 감지되면 리포지토리 루트에 설치합니다.

## 개발 실행

```bash
npm install
npm run dev
```

## 빌드

```bash
npm run build
npm run package
```

`npm run package`는 `release/win-unpacked/` 폴더에 실행 가능한 런처를 만듭니다.
