# Desktop Mate MVP

Electron 기반 투명 데스크탑 마스코트 MVP입니다. React 앱은 일반 브라우저 페이지가 아니라 Electron `BrowserWindow` 안에서 실행됩니다.

## 실행

```bash
npm install
npm run dev
```

개발 서버 없이 빌드 결과로 실행하려면:

```bash
npm run build
npm start
```

## 주요 기능

- 투명, 프레임리스, always-on-top 캐릭터 창
- `src/assets/character/manifest.json` 기반 캐릭터 애니메이션 매핑
- 화면 하단 좌우 걷기
- 바닥, 좌측 벽, 우측 벽 surface 기반 행동
- 앉기, 벽 기어다니기, 벽에 붙기, 낙하, 드래그 상태
- 캐릭터 클릭 대사와 말풍선
- 드래그 후 놓으면 바닥으로 떨어지는 중력 효과
- 별도 Settings Window
- 물 마시기, 스트레칭, 눈 휴식 알림
- 수동 일정 등록과 일정 전 알림
- 집중 모드, 캐릭터 크기, 알림 주기, 말투 localStorage 저장

## 검증 명령

```bash
npm run build
npm run lint
npm run test
```

## 수동 검증 체크리스트

- 앱 실행 시 캐릭터 창의 배경이 완전히 투명한지 확인합니다.
- 다른 앱 위에 캐릭터가 always-on-top으로 유지되는지 확인합니다.
- 캐릭터가 화면 하단을 좌우로 걷고 화면 끝에서 방향을 바꾸는지 확인합니다.
- 캐릭터를 클릭하면 말풍선이 나오고, 더블클릭하면 Settings Window가 열리는지 확인합니다.
- 캐릭터를 드래그한 뒤 놓으면 화면 바닥으로 떨어지는지 확인합니다.
- Settings Window에서 알림 주기, 캐릭터 크기, 말투, 집중 모드가 저장되는지 확인합니다.
- 일정 추가 후 알림 전 시간에 캐릭터 말풍선이나 조용한 토스트가 표시되는지 확인합니다.
