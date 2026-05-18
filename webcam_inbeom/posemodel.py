#pip install mediapipe 필요합니다 설정1의 모델 경로는 pose_landmarker_full.task의 경로를 지정해줘야하는데, 만약 경로를 못찾는다면
#16번줄의 model_path 변수를 절대경로로 직접 지정해주세요. 사용법: 5월18일기준 c로 기준설정 q로창닫기및종료

#현 이벤트 감지 로직은 전부 '5초 중 3초만큼 자세 유지시' '해당 상태를 58줄의 data에 담아서' 'WindowPet의 event.json으로 보낸다'
#event.json은 제가 임의로 추가한건데(어디다보내야할지 모르겠음), 일케둬도됨? 

import cv2
import mediapipe as mp
import time
import math
import json
import os
from collections import deque
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

# --- 1. 설정 및 경로 선언 ---
current_dir = os.path.dirname(os.path.abspath(__file__))
model_path = os.path.join(current_dir, 'models', 'pose_landmarker_full.task')

# B 폴더 경로 설정 (상위 폴더의 B 폴더)
target_dir = os.path.abspath(os.path.join(current_dir, "..", "WindowPet"))
if not os.path.exists(target_dir):
    os.makedirs(target_dir)
json_file_path = os.path.join(target_dir, "event.json")

# MediaPipe 설정
base_options = python.BaseOptions(model_asset_path=model_path)
options = vision.PoseLandmarkerOptions(
    base_options=base_options,
    running_mode=vision.RunningMode.VIDEO
)

# --- 2. 상태 관리 변수 ---
baseline_neck_dist = None
z_history = deque(maxlen=10)

# 자세 확정 로직을 위한 5초 버퍼 (FPS 30 가정 시 약 150프레임)
# 시간 기반으로 계산하기 위해 (timestamp, state_bool) 형태로 저장
history_window = 5.0  # 조사 범위 (초)
required_duration = 3.0  # 확정 기준 (초)

pose_histories = {
    "hands_up": deque(),
    "turtle_neck": deque(),
    "head_down": deque()
}

last_sent_event = None # 중복 전송 방지

def export_event_json(event_type, intensity, message, target_state):
    """JSON 형태로 상태를 파일로 저장"""
    global last_sent_event
    
    # 동일한 이벤트가 이미 전송되었다면 스킵
    if last_sent_event == event_type:
        return

    data = {
        "eventType": event_type,
        "intensity": intensity,
        "message": message,
        "source": "webcam",
        "targetState": target_state
    }
    
    try:
        with open(json_file_path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=4)
        last_sent_event = event_type
        print(f"[{event_type}] 이벤트 발생! JSON 저장 완료.")
    except Exception as e:
        print(f"JSON 저장 실패: {e}")

def update_history_and_check(pose_key, is_detected, current_time):
    """최근 5초 중 3초 이상 감지되었는지 확인"""
    history = pose_histories[pose_key]
    history.append((current_time, is_detected))
    
    # 5초 이전 데이터 삭제
    while history and history[0][0] < current_time - history_window:
        history.popleft()
    
    # 3초 이상 감지되었는지 계산
    if len(history) < 10: # 데이터가 너무 적으면 판단 보류
        return False
        
    detected_count = sum(1 for _, state in history if state)
    detection_ratio = detected_count / len(history)
    
    # 비중이 60%(5초 중 3초) 이상이면 True
    return detection_ratio >= (required_duration / history_window)

def calculate_distance_2d(p1, p2):
    return math.sqrt((p1.x - p2.x)**2 + (p1.y - p2.y)**2)

def process_pose(frame, detection_result):
    global baseline_neck_dist, z_history, last_sent_event
    
    if not detection_result.pose_landmarks:
        # 아무것도 감지 안될 때 처리 (선택 사항)
        return frame, 0
    
    h, w, _ = frame.shape
    current_time = time.time()
    avg_depth = 0
    
    for pose_landmarks in detection_result.pose_landmarks:
        try:
            # 주요 랜드마크 추출
            nose = pose_landmarks[0]
            l_eye, r_eye = pose_landmarks[2], pose_landmarks[5]
            l_sh, r_sh = pose_landmarks[11], pose_landmarks[12]
            l_wrist, r_wrist = pose_landmarks[15], pose_landmarks[16]

            # 1. 즉시 감지 로직
            curr_hands_up = l_wrist.y < l_eye.y and r_wrist.y < r_eye.y
            
            shoulder_z_avg = (l_sh.z + r_sh.z) / 2
            current_z_depth = shoulder_z_avg - nose.z
            shoulder_width_2d = calculate_distance_2d(l_sh, r_sh)
            normalized_depth = current_z_depth / shoulder_width_2d
            z_history.append(normalized_depth)
            avg_depth = sum(z_history) / len(z_history)
            
            curr_turtle_neck = False
            if baseline_neck_dist is not None:
                if avg_depth > baseline_neck_dist + 0.18: 
                    curr_turtle_neck = True

            curr_head_down = nose.y > (l_sh.y + r_sh.y) / 2 * 0.95

            # 2. 5초 중 3초 이상 지속 여부 판단
            is_hands_up_confirmed = update_history_and_check("hands_up", curr_hands_up, current_time)
            is_turtle_confirmed = update_history_and_check("turtle_neck", curr_turtle_neck, current_time)
            is_head_confirmed = update_history_and_check("head_down", curr_head_down, current_time)

            # 3. 확정된 상태에 따라 JSON 내보내기
            if is_hands_up_confirmed:
                export_event_json("hands_up_detected", 0.9, "양손을 머리 위로 올림", "")
            elif is_turtle_confirmed:
                export_event_json("turtle_neck_detected", 0.7, "거북목 자세 감지", "")
            elif is_head_confirmed:
                export_event_json("head_down_detected", 0.5, "고개를 숙이고 있음", "")
            else:
                # 아무 상태도 확정되지 않았을 때 (필요 시 idle 전송)
                if last_sent_event is not None and not (curr_hands_up or curr_turtle_neck or curr_head_down):
                    last_sent_event = None # 상태 초기화

            # 시각화 알림 (기존 유지)
            status_text = []
            if curr_hands_up: status_text.append("HANDS UP!")
            if curr_turtle_neck: status_text.append("TURTLE NECK!")
            if curr_head_down: status_text.append("HEAD DOWN!")

            for i, text in enumerate(status_text):
                cv2.putText(frame, text, (30, 60 + (i * 45)), cv2.FONT_HERSHEY_DUPLEX, 1.2, (0, 0, 255), 3)

            if baseline_neck_dist is None:
                cv2.putText(frame, "Press 'C' to Calibrate", (w//2-130, h//2+10), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 255, 255), 2)

        except Exception as e:
            print(f"Error: {e}")
            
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
        if key == ord('q'):
            break
        elif key == ord('c'):
            baseline_neck_dist = current_avg_depth
            print(f"기준값 설정 완료: {baseline_neck_dist:.4f}")

cap.release()
cv2.destroyAllWindows()