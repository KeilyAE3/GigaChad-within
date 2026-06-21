# GigaChad Within File Service

런처 테스트와 패키지 다운로드를 위한 최소 Node.js 파일 서버입니다.

## 기본 다운로드

서버는 `my-service/package/` 아래의 파일을 다운로드로 제공합니다.

```text
my-service/package/GigaChad-within.zip
my-service/package/GigaChad_Launcher.zip
```

요청 예시는 다음과 같습니다.

```text
http://2243104.dauswc.org/tester/download?filename=GigaChad-within.zip
http://2243104.dauswc.org/tester/download?filename=GigaChad_Launcher.zip
```

파일이 없으면 `/download-error.html`로 리다이렉트합니다.

## 캐릭터 확장 리소스

Extension 탭은 다음 정적 파일을 요청합니다.

```text
http://2243104.dauswc.org/package/characters/character_profile.json
http://2243104.dauswc.org/package/characters/{character_code}/thumbnail.png
http://2243104.dauswc.org/package/characters/{character_code}/thumbnail.jpg
```

캐릭터 ZIP 다운로드 API는 다음과 같습니다.

```text
http://2243104.dauswc.org/tester/download-character?character_code={character_code}
```

서버에는 다음 중 하나의 ZIP 파일을 올려두면 됩니다.

```text
my-service/package/characters/{character_code}.zip
my-service/package/character/{character_code}.zip
```

## 사이트 파일

웹 루트는 `site/index.html`을 사용합니다. 서버에 직접 올릴 때는 다음처럼 구성합니다.

```text
my-service/
  package/
  site/
    index.html
    download-error.html
  server.js
  package.json
```

다른 위치의 site 폴더를 쓰려면 `SITE_DIR`을 지정합니다.

```bash
SITE_DIR=/path/to/site node server.js
```

## 실행

```bash
node server.js
```

기본 바인딩은 다음과 같습니다.

```text
0.0.0.0:8080
```

포트를 바꾸려면 다음처럼 실행합니다.

```bash
PORT=3000 node server.js
```
