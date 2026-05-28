# DesktopMate 이벤트 JSON 예시 모음

이 문서는 팀원 모듈에서 `event-bridge/mate-events.jsonl`에 보낼 JSON 예시를 정리한 문서입니다.  
각 예시는 **상황 → JSON** 형식으로 되어 있으며, 필요한 부분만 바꿔서 사용할 수 있습니다.

## 기본 사용 규칙

`mate-events.jsonl`은 JSONL 파일입니다.

```text
한 줄 = 이벤트 JSON 1개
append 방식 사용
UTF-8 사용
pretty JSON 여러 줄 입력 금지
```

Python 코드에서는 payload를 여러 줄 dict로 작성해도 되지만, 파일에 쓸 때는 `json.dumps(..., ensure_ascii=False)`로 한 줄 JSON 문자열로 변환해야 합니다.

```python
import json
from pathlib import Path

PROJECT_ROOT = Path(r"C:\study\jabis")  # 팀원 PC의 팀플 폴더 경로로 변경
BRIDGE_FILE = PROJECT_ROOT / "event-bridge" / "mate-events.jsonl"

def send_mate_event(payload):
    BRIDGE_FILE.parent.mkdir(parents=True, exist_ok=True)
    with BRIDGE_FILE.open("a", encoding="utf-8") as f:
        f.write(json.dumps(payload, ensure_ascii=False) + "\n")
```

## 메시지 선택 규칙

```text
1. JSON에 message가 있으면 그 문구를 우선 출력
2. message가 없으면 Dialogue DB에서 eventType에 맞는 대사 선택
3. DB 후보가 없으면 DesktopMate 기본 fallback 대사 사용
4. 아무것도 없으면 말풍선 없음
```

DB 대사를 사용하려면 보통 `message`를 넣지 않습니다.

---

# 1. DB 대사 사용 대표 예시

## 상황: 기본 대기 상태

DB event_code: `idle_default`

```json
{"eventType":"user_idle","source":"webcam","intensity":0.3,"targetState":"idle","cooldownMs":10000,"tag":"state:idle"}
```

## 상황: 사용자가 자리를 비움 / 얼굴 미검출

DB event_code: `sleepy_no_face`

```json
{"eventType":"user_absent","source":"webcam","intensity":0.7,"targetState":"sit","cooldownMs":10000,"tag":"webcam:no_face"}
```

## 상황: 사용자가 졸리거나 반응이 없음

DB event_code: `sleepy_no_face`

```json
{"eventType":"user_sleepy","source":"webcam","intensity":0.8,"targetState":"sit","cooldownMs":10000,"tag":"webcam:sleepy"}
```

## 상황: 사용자가 집중 중임

DB event_code: `focus_low_motion`

```json
{"eventType":"focus_start","source":"webcam","intensity":0.8,"targetState":"focus","cooldownMs":10000,"tag":"focus:low_motion"}
```

## 상황: 움직임이 적고 집중 상태로 보임

DB event_code: `focus_low_motion`

```json
{"eventType":"focus_low_motion","source":"webcam","scores":{"focus":85},"targetState":"focus","cooldownMs":10000,"tag":"focus:low_motion"}
```

## 상황: 거북목 / 자세 불량 감지

DB event_code: `angry_turtle_neck`

```json
{"eventType":"bad_posture","source":"webcam","intensity":0.8,"targetState":"talk","cooldownMs":5000,"tag":"posture:turtle_neck"}
```

## 상황: 목이 앞으로 나온 상태 감지

DB event_code: `angry_turtle_neck`

```json
{"eventType":"neck_forward","source":"webcam","scores":{"anger":75},"targetState":"talk","cooldownMs":5000,"tag":"posture:neck_forward"}
```

## 상황: 사용자가 손을 흔듦

DB event_code: `greeting_wave`

```json
{"eventType":"user_wave","source":"webcam","intensity":1.0,"targetState":"talk","cooldownMs":3000,"tag":"gesture:wave"}
```

## 상황: 사용자가 손을 머리 위로 듦

DB event_code: `jump_hand_up`

```json
{"eventType":"hand_up","source":"webcam","intensity":1.0,"targetState":"talk","cooldownMs":3000,"tag":"gesture:hand_up"}
```

## 상황: 사용자의 얼굴이 화면에 가까워짐

DB event_code: `surprised_face_close`

```json
{"eventType":"face_close","source":"webcam","intensity":0.9,"targetState":"talk","cooldownMs":3000,"tag":"webcam:face_close"}
```

---

# 2. 같은 DB 이벤트로 연결되는 eventType 목록

아래 eventType들은 DesktopMate 내부에서 같은 DB event_code로 정규화됩니다.

## idle_default 계열

```json
{"eventType":"idle_default","source":"test","intensity":0.3,"targetState":"idle","cooldownMs":10000}
```

```json
{"eventType":"user_idle","source":"test","intensity":0.3,"targetState":"idle","cooldownMs":10000}
```

## sleepy_no_face 계열

```json
{"eventType":"user_sleepy","source":"test","intensity":0.7,"targetState":"sit","cooldownMs":10000}
```

```json
{"eventType":"user_absent","source":"test","intensity":0.7,"targetState":"sit","cooldownMs":10000}
```

```json
{"eventType":"no_face","source":"test","intensity":0.7,"targetState":"sit","cooldownMs":10000}
```

```json
{"eventType":"face_missing","source":"test","intensity":0.7,"targetState":"sit","cooldownMs":10000}
```

## focus_low_motion 계열

```json
{"eventType":"focus_start","source":"test","intensity":0.8,"targetState":"focus","cooldownMs":10000}
```

```json
{"eventType":"focus_low_motion","source":"test","intensity":0.8,"targetState":"focus","cooldownMs":10000}
```

```json
{"eventType":"user_focused","source":"test","intensity":0.8,"targetState":"focus","cooldownMs":10000}
```

## angry_turtle_neck 계열

```json
{"eventType":"bad_posture","source":"test","intensity":0.8,"targetState":"talk","cooldownMs":5000}
```

```json
{"eventType":"turtle_neck","source":"test","intensity":0.8,"targetState":"talk","cooldownMs":5000}
```

```json
{"eventType":"posture_bad","source":"test","intensity":0.8,"targetState":"talk","cooldownMs":5000}
```

```json
{"eventType":"neck_forward","source":"test","intensity":0.8,"targetState":"talk","cooldownMs":5000}
```

## greeting_wave 계열

```json
{"eventType":"greeting_wave","source":"test","intensity":1.0,"targetState":"talk","cooldownMs":3000}
```

```json
{"eventType":"user_wave","source":"test","intensity":1.0,"targetState":"talk","cooldownMs":3000}
```

```json
{"eventType":"wave","source":"test","intensity":1.0,"targetState":"talk","cooldownMs":3000}
```

## jump_hand_up 계열

```json
{"eventType":"jump_hand_up","source":"test","intensity":1.0,"targetState":"talk","cooldownMs":3000}
```

```json
{"eventType":"hand_up","source":"test","intensity":1.0,"targetState":"talk","cooldownMs":3000}
```

```json
{"eventType":"user_hand_up","source":"test","intensity":1.0,"targetState":"talk","cooldownMs":3000}
```

## surprised_face_close 계열

```json
{"eventType":"surprised_face_close","source":"test","intensity":0.9,"targetState":"talk","cooldownMs":3000}
```

```json
{"eventType":"face_close","source":"test","intensity":0.9,"targetState":"talk","cooldownMs":3000}
```

```json
{"eventType":"face_too_close","source":"test","intensity":0.9,"targetState":"talk","cooldownMs":3000}
```

---

# 3. DB에 아직 없는 이벤트 / fallback 예시

아래 이벤트들은 현재 DB에 직접 대응되는 event_code가 없거나, 상황별 대사가 아직 추가되지 않았습니다.  
이 경우 `message`를 직접 넣어 보내거나, DesktopMate 기본 fallback을 사용합니다.

## 상황: 직접 메시지 보내기

```json
{"eventType":"custom_event","source":"test","message":"수고했어요!","targetState":"talk","durationMs":3000,"cooldownMs":0}
```

## 상황: 자세를 고친 경우

현재 DB event_code 추가 후보: `posture_recovered`

```json
{"eventType":"posture_recovered","source":"webcam","message":"좋아요! 자세가 훨씬 좋아졌어요.","targetState":"talk","durationMs":3000,"cooldownMs":3000,"tag":"posture:recovered"}
```

## 상황: 물 마시기 완료

현재 DB event_code 추가 후보: `drink_completed`

```json
{"eventType":"drink_completed","source":"routine","message":"좋아요! 물 마시기 완료!","targetState":"talk","durationMs":3000,"cooldownMs":3000,"tag":"routine:drink"}
```

## 상황: 집중 모드 종료

현재 DB event_code 추가 후보: `focus_end`

```json
{"eventType":"focus_end","source":"routine","message":"수고했어요. 이제 잠깐 쉬어도 좋아요.","targetState":"idle","durationMs":3000,"cooldownMs":3000,"tag":"focus:end"}
```

## 상황: 캐릭터 머리 클릭 / 쓰다듬기

현재는 DesktopMate 내부 character_touch fallback 사용.  
DB event_code 추가 후보: `character_touch_head`

```json
{"eventType":"character_touch","source":"ui","zone":"head","targetState":"talk","durationMs":2000,"cooldownMs":800,"priority":"low","data":{"clickRatioX":0.5,"clickRatioY":0.2}}
```

## 상황: 캐릭터 몸 클릭

DB event_code 추가 후보: `character_touch_body`

```json
{"eventType":"character_touch","source":"ui","zone":"body","targetState":"talk","durationMs":2000,"cooldownMs":800,"priority":"low","data":{"clickRatioX":0.5,"clickRatioY":0.5}}
```

## 상황: 캐릭터 다리 클릭

DB event_code 추가 후보: `character_touch_legs`

```json
{"eventType":"character_touch","source":"ui","zone":"legs","targetState":"talk","durationMs":2000,"cooldownMs":800,"priority":"low","data":{"clickRatioX":0.5,"clickRatioY":0.85}}
```

---

# 4. scores를 직접 보내는 예시

팀원 모듈에서 이미 점수를 계산했다면 `intensity` 대신 `scores`를 직접 보낼 수 있습니다.

## 상황: anger 점수를 직접 보내는 자세 불량 이벤트

```json
{"eventType":"bad_posture","source":"webcam","scores":{"anger":85},"targetState":"talk","cooldownMs":5000,"tag":"posture:turtle_neck"}
```

## 상황: fatigue 점수를 직접 보내는 사용자 부재 이벤트

```json
{"eventType":"user_absent","source":"webcam","scores":{"fatigue":75},"targetState":"sit","cooldownMs":10000,"tag":"webcam:no_face"}
```

## 상황: focus 점수를 직접 보내는 집중 이벤트

```json
{"eventType":"focus_low_motion","source":"webcam","scores":{"focus":90},"targetState":"focus","cooldownMs":10000,"tag":"focus:low_motion"}
```

---

# 5. Python에서 바로 보내는 예시

아래 예시는 `bad_posture` 이벤트를 실제로 `mate-events.jsonl`에 추가합니다.

```python
send_mate_event({
    "eventType": "bad_posture",
    "source": "webcam",
    "intensity": 0.8,
    "targetState": "talk",
    "cooldownMs": 5000,
    "tag": "posture:turtle_neck"
})
```

DB 대사 대신 직접 문구를 출력하고 싶으면 `message`를 넣습니다.

```python
send_mate_event({
    "eventType": "bad_posture",
    "source": "webcam",
    "message": "목이 너무 앞으로 나왔어요. 살짝 뒤로 당겨볼까요?",
    "intensity": 0.8,
    "targetState": "talk",
    "cooldownMs": 5000,
    "tag": "posture:turtle_neck"
})
```
