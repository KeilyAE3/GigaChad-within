import cv2
import mediapipe as mp
import time
import math
import json
import os
from collections import deque
from mediapipe.tasks import python
from mediapipe.tasks.python import vision
from pathlib import Path
#pip install -r requirements.txt
#대기상태 지속 감지, 실행시 기존 json 기록 날리기?, 이벤트 전송하고 맞는 반응을 db에서 보내는거라면 전송에서 message를 바꿔야하나?

#현 로직: 5초간 확인 후 전송(중복방지 on) > 아무 자세도 없으면 중복방지 off > 
#인사,놀람

# --- 1. 설정 및 경로 선언 ---
current_dir = os.path.dirname(os.path.abspath(__file__))
model_path = os.path.join(current_dir, 'models', 'pose_landmarker_full.task')

# 상위 폴더의 event-bridge/mate-events.jsonl 경로 설정
target_dir = os.path.abspath(os.path.join(current_dir, "..", "event-bridge"))
if not os.path.exists(target_dir):
    os.makedirs(target_dir)
json_file_path = os.path.join(target_dir, "mate-events.jsonl")

# 프로그램 실행 시 기존 파일 내용 초기화
try:
    with open(json_file_path, "w", encoding="utf-8") as f:
        pass  # 쓰기 모드("w")로 열어 파일 내용을 즉시 비움
    print(f"기존 기록 초기화 완료: {json_file_path}")
except Exception as e:
    print(f"초기화 실패: {e}")

# MediaPipe 설정
base_options = python.BaseOptions(model_asset_path=model_path)
options = vision.PoseLandmarkerOptions(
    base_options=base_options,
    running_mode=vision.RunningMode.VIDEO
)

# --- 2. 상태 관리 변수 ---
baseline_neck_dist = None
z_history = deque(maxlen=10)
last_sent_event = None # 중복 전송 방지용

# 자세 확정 로직 (5초 버퍼, 3초 이상 지속 시)
history_window = 5.0
required_duration = 3.0

# 감지 대상 리스트 (추가 자세 필요 시 여기에 키값 추가)
pose_keys = ["hands_up", "turtle_neck", "head_down", "user_bathroom"]
pose_histories = {key: deque() for key in pose_keys}

def export_event_json(event_type, message, target_state, durationMs, cooldownMs):
    """기존 형식을 유지하여 JSONL 방식으로 한 줄씩 추가 저장"""
    global last_sent_event
    
    if last_sent_event == event_type:
        return


    data = {
        "eventType": event_type,
        "source": "webcam",
        "message": message,
        "targetState": target_state,
        "durationMs": durationMs,
        "cooldownMs": cooldownMs
    }

    try:
        with open(json_file_path, "a", encoding="utf-8") as f:
            f.write(json.dumps(data, ensure_ascii=False) + "\n")
        last_sent_event = event_type
        print(f"[{event_type}] 이벤트 발생! JSONL 추가 완료.")
    except Exception as e:
        print(f"저장 실패: {e}")

def update_history_and_check(pose_key, is_detected, current_time):
    """최근 5초 중 3초 이상 감지되었는지 확인, 가장먼저 idle 판정 5,10,30초 3가지 전송"""
    
    history = pose_histories[pose_key]
    history.append((current_time, is_detected))
    
    while history and history[0][0] < current_time - history_window:
        history.popleft()
    
    if len(history) < 10: 
        return False
        
    detected_count = sum(1 for _, state in history if state)
    return (detected_count / len(history)) >= (required_duration / history_window)

def calculate_distance_2d(p1, p2):
    return math.sqrt((p1.x - p2.x)**2 + (p1.y - p2.y)**2)

def process_pose(frame, detection_result):
    global baseline_neck_dist, z_history, last_sent_event
    
    h, w, _ = frame.shape
    current_time = time.time()
    avg_depth = 0
    
    # 현재 프레임의 각 자세 감지 여부 임시 저장
    current_raw_states = {key: False for key in pose_keys}
    
    if not detection_result.pose_landmarks:
        # 사람이 없는 경우
        current_raw_states["user_bathroom"] = True
    else:
        # 사람이 있는 경우 각 자세 계산
        for pose_landmarks in detection_result.pose_landmarks:
            try:
                nose = pose_landmarks[0]
                l_eye, r_eye = pose_landmarks[2], pose_landmarks[5]
                l_sh, r_sh = pose_landmarks[11], pose_landmarks[12]
                l_wrist, r_wrist = pose_landmarks[15], pose_landmarks[16]

                # 1. 양손 머리 위
                current_raw_states["hands_up"] = l_wrist.y < l_eye.y and r_wrist.y < r_eye.y
                
                # 2. 거북목 깊이 계산
                shoulder_z_avg = (l_sh.z + r_sh.z) / 2
                current_z_depth = shoulder_z_avg - nose.z
                shoulder_width_2d = calculate_distance_2d(l_sh, r_sh)
                normalized_depth = current_z_depth / (shoulder_width_2d + 1e-6)
                z_history.append(normalized_depth)
                avg_depth = sum(z_history) / len(z_history)
                
                if baseline_neck_dist is not None:
                    if avg_depth > baseline_neck_dist + 0.18: 
                        current_raw_states["turtle_neck"] = True

                # 3. 고개 숙임
                current_raw_states["head_down"] = nose.y > (l_sh.y + r_sh.y) / 2 * 0.75

            except Exception as e:
                print(f"Error: {e}")

    # --- 확정 로직 및 이벤트 전송 ---
    # 우선순위에 따라 체크 (자리비움 > 양손 > 거북목 > 고개숙임)
    if update_history_and_check("user_bathroom", current_raw_states["user_bathroom"], current_time):
        export_event_json("user_gone_detected", "야 어디갔냐?", "idle", "3000", "0")
    elif update_history_and_check("hands_up", current_raw_states["hands_up"], current_time):
        export_event_json("hands_up_detected", "양손을 머리 위로 올림", "idle", "3000", "0")
    elif update_history_and_check("turtle_neck", current_raw_states["turtle_neck"], current_time):
        export_event_json("turtle_neck_detected", "거북목 자세 감지", "idle", "3000", "0")
    elif update_history_and_check("head_down", current_raw_states["head_down"], current_time):
        export_event_json("head_down_detected", "고개를 숙이고 있음", "idle", "3000", "0")
    else:
        # 모든 자세가 감지되지 않는 상태면 중복 방지 초기화
        if not any(current_raw_states.values()):
            last_sent_event = None

    # 시각화 알림
    status_text = []
    if current_raw_states["hands_up"]: status_text.append("HANDS UP!")
    if current_raw_states["turtle_neck"]: status_text.append("TURTLE NECK!")
    if current_raw_states["head_down"]: status_text.append("HEAD DOWN!")
    if current_raw_states["user_bathroom"]: status_text.append("WHERE ARE YOU?")

    for i, text in enumerate(status_text):
        cv2.putText(frame, text, (30, 60 + (i * 45)), cv2.FONT_HERSHEY_DUPLEX, 1.2, (0, 0, 255), 3)

    return frame, avg_depth

# --- 3. 실행 루프 ---
cap = cv2.VideoCapture(0)
current_avg_depth = 0

with vision.PoseLandmarker.create_from_options(options) as landmarker:
    while cap.isOpened():
        ret, frame = cap.read()
        if not ret: break

        frame = cv2.flip(frame, 1)
        rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_frame)
        timestamp_ms = int(time.time() * 1000)

        result = landmarker.detect_for_video(mp_image, timestamp_ms)
        frame, current_avg_depth = process_pose(frame, result)

        cv2.imshow('Smart Posture Monitor', frame)

        key = cv2.waitKey(1) & 0xFF
        if key == ord('q'): break
        elif key == ord('c'):
            baseline_neck_dist = current_avg_depth
            print(f"기준값 설정 완료: {baseline_neck_dist:.4f}")

    if not cap.isOpened():
        print("오류: 웹캠을 찾을 수 없습니다. 장치 연결 상태를 확인하세요.")
        exit() # 프로그램 종료
cap.release()
cv2.destroyAllWindows()