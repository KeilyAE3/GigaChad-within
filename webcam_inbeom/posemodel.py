import cv2
import mediapipe as mp
import time
import math
import json
import os
from collections import deque
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

#나쁜 자세 리스트: 거북목(angry_turtle_neck) 목 굽히기, 허리 앞으로 빼기(가제: slouching_detected)
#캐릭터 상호작용 리스트 : 화면 다가오기, 자리비움, 인사
#벌서기ㅠㅠ:양손들기

# --- 1. 설정 및 경로 선언 ---

current_dir = os.path.dirname(os.path.abspath(__file__))
model_path = os.path.join(current_dir, 'models', 'pose_landmarker_full.task')

target_dir = os.path.abspath(os.path.join(current_dir, "..", "event-bridge"))
if not os.path.exists(target_dir):
    os.makedirs(target_dir)
json_file_path = os.path.join(target_dir, "mate-events.jsonl")

base_options = python.BaseOptions(model_asset_path=model_path)
options = vision.PoseLandmarkerOptions(
    base_options=base_options,
    running_mode=vision.RunningMode.VIDEO
)

# --- 2. 상태 관리 변수 ---
baseline_neck_dist = None
baseline_shoulder_y = None  
z_history = deque(maxlen=10)
last_sent_event = None 

l_wrist_x_history = deque(maxlen=10)
r_wrist_x_history = deque(maxlen=10)

# 모든 감지 키 (hands_up 포함)
pose_keys = ["hands_up", "turtle_neck", "head_down", "user_bathroom", "user_greeting", "face_close", "slouching"]
pose_histories = {key: deque() for key in pose_keys}

# 나쁜 자세 범주 (정상 복구 감지 대상)
BAD_POSTURE_EVENTS = ["angry_turtle_neck", "head_down_detected", "slouching_detected"]

def export_event_json(event_type, cooldownMs):
    global last_sent_event
    if last_sent_event == event_type:
        return

    data = {
        "eventType": event_type,
        "source": "webcam",
        "cooldownMs": cooldownMs
    }

    try:
        with open(json_file_path, "a", encoding="utf-8") as f:
            f.write(json.dumps(data, ensure_ascii=False) + "\n")
        last_sent_event = event_type
        print(f"[{event_type}] 이벤트 발생! JSONL 추가 완료.")
    except Exception as e:
        print(f"저장 실패: {e}")

def update_history_and_check(pose_key, is_detected, current_time, window=5.0, required=3.0):
    history = pose_histories[pose_key]
    history.append((current_time, is_detected))
    while history and history[0][0] < current_time - window:
        history.popleft()
    if len(history) < 5: 
        return False
    detected_count = sum(1 for _, state in history if state)
    return (detected_count / len(history)) >= (required / window)

def calculate_distance_2d(p1, p2):
    return math.sqrt((p1.x - p2.x)**2 + (p1.y - p2.y)**2)

def process_pose(frame, detection_result):
    global baseline_neck_dist, baseline_shoulder_y, z_history, last_sent_event, l_wrist_x_history, r_wrist_x_history
    
    h, w, _ = frame.shape
    current_time = time.time()
    avg_depth = 0
    current_sh_y = 0
    current_raw_states = {key: False for key in pose_keys}
    
    if not detection_result.pose_landmarks:
        current_raw_states["user_bathroom"] = True
        l_wrist_x_history.clear()
        r_wrist_x_history.clear()
    else:
        for pose_landmarks in detection_result.pose_landmarks:
            try:
                nose = pose_landmarks[0]
                l_eye, r_eye = pose_landmarks[2], pose_landmarks[5]
                l_sh, r_sh = pose_landmarks[11], pose_landmarks[12]
                l_wrist, r_wrist = pose_landmarks[15], pose_landmarks[16]

                L_VIS, R_VIS = l_wrist.visibility, r_wrist.visibility
                current_sh_y = (l_sh.y + r_sh.y) / 2

                # 1. 인사(손 흔들기)
                if L_VIS > 0.7: l_wrist_x_history.append(l_wrist.x)
                else: l_wrist_x_history.clear()
                if R_VIS > 0.7: r_wrist_x_history.append(r_wrist.x)
                else: r_wrist_x_history.clear()

                l_move = sum(abs(l_wrist_x_history[i] - l_wrist_x_history[i-1]) for i in range(1, len(l_wrist_x_history))) if len(l_wrist_x_history) > 5 else 0
                r_move = sum(abs(r_wrist_x_history[i] - r_wrist_x_history[i-1]) for i in range(1, len(r_wrist_x_history))) if len(r_wrist_x_history) > 5 else 0
                
                if (L_VIS > 0.8 and l_wrist.y < l_sh.y and l_move > 0.12) or \
                   (R_VIS > 0.8 and r_wrist.y < r_sh.y and r_move > 0.12):
                    current_raw_states["user_greeting"] = True

                # 2. 얼굴 근접
                if l_eye.visibility > 0.8 and r_eye.visibility > 0.8:
                    eye_dist = calculate_distance_2d(l_eye, r_eye)
                    if eye_dist > 0.22: current_raw_states["face_close"] = True

                # 3. 양손 머리 위 (Hands Up) - 기존 로직 복구
                if L_VIS > 0.7 and R_VIS > 0.7:
                    current_raw_states["hands_up"] = l_wrist.y < l_eye.y and r_wrist.y < r_eye.y

                # 4. 거북목 깊이 계산
                shoulder_width_2d = calculate_distance_2d(l_sh, r_sh)
                normalized_depth = ((l_sh.z + r_sh.z) / 2 - nose.z) / (shoulder_width_2d + 1e-6)
                z_history.append(normalized_depth)
                avg_depth = sum(z_history) / len(z_history)
                
                if baseline_neck_dist is not None:
                    if avg_depth > baseline_neck_dist + 0.18: 
                        current_raw_states["turtle_neck"] = True

                # 5. 고개 숙임
                if nose.y > current_sh_y * 0.85:
                    current_raw_states["head_down"] = True

                # 6. 늘어진 자세 (Slouching)
                if baseline_shoulder_y is not None:
                    if current_sh_y > baseline_shoulder_y + 0.12:
                        current_raw_states["slouching"] = True

            except Exception as e:
                pass

    # --- 확정 로직 및 이벤트 전송 ---
    detected_event = None

    # 나쁜 자세 체크 (복구 대상)
    if update_history_and_check("slouching", current_raw_states["slouching"], current_time, 5.0, 3.0):
        detected_event = "slouching_detected"
    elif update_history_and_check("turtle_neck", current_raw_states["turtle_neck"], current_time, 5.0, 3.0):
        detected_event = "angry_turtle_neck"
    elif update_history_and_check("head_down", current_raw_states["head_down"], current_time, 5.0, 3.0):
        detected_event = "head_down_detected"
    
    # 기타 상태 (단발성 혹은 복구 대상 아님)
    elif update_history_and_check("hands_up", current_raw_states["hands_up"], current_time, 5.0, 3.0):
        detected_event = "jump_hand_up"
    elif update_history_and_check("user_bathroom", current_raw_states["user_bathroom"], current_time, 5.0, 3.0):
        detected_event = "sleepy_no_face"
    elif update_history_and_check("face_close", current_raw_states["face_close"], current_time, 1.5, 0.8):
        detected_event = "surprised_face_close"
    elif update_history_and_check("user_greeting", current_raw_states["user_greeting"], current_time, 1.5, 0.8):
        detected_event = "greeting_wave"

    if detected_event:
        export_event_json(detected_event, 5000)
    else:
        # 나쁜 자세 복구 로직
        if last_sent_event in BAD_POSTURE_EVENTS:
            export_event_json("posture_recovered", 5000)
        
        if not any(current_raw_states.values()):
            if last_sent_event not in ["posture_recovered"] + BAD_POSTURE_EVENTS:
                last_sent_event = None

    # --- 시각화 ---
    status_text = []
    if current_raw_states["slouching"]: status_text.append("SLOUCHING!")
    if current_raw_states["turtle_neck"]: status_text.append("TURTLE NECK!")
    if current_raw_states["head_down"]: status_text.append("HEAD DOWN!")
    if current_raw_states["hands_up"]: status_text.append("HANDS UP!")
    if current_raw_states["user_greeting"]: status_text.append("GREETING!")
    if current_raw_states["face_close"]: status_text.append("TOO CLOSE!")
    cv2.putText(frame, f"Last Sent: {last_sent_event}", (30, h - 30), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 0), 2)
    for i, text in enumerate(status_text):
        cv2.putText(frame, text, (30, 60 + (i * 45)), cv2.FONT_HERSHEY_DUPLEX, 1.2, (0, 0, 255), 2)

    return frame, avg_depth, current_sh_y

# --- 3. 실행 루프 ---
cap = cv2.VideoCapture(0)
current_avg_depth = 0
current_sh_y = 0

with vision.PoseLandmarker.create_from_options(options) as landmarker:
    while cap.isOpened():
        ret, frame = cap.read()
        if not ret: break
        frame = cv2.flip(frame, 1)
        rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_frame)
        result = landmarker.detect_for_video(mp_image, int(time.time() * 1000))
        
        frame, current_avg_depth, current_sh_y = process_pose(frame, result)
        
        cv2.imshow('Posture Monitor', frame)
        key = cv2.waitKey(1) & 0xFF
        if key == ord('q'): break
        elif key == ord('c'):
            baseline_neck_dist = current_avg_depth
            baseline_shoulder_y = current_sh_y 
            print(f"기준 설정 완료 - 깊이: {baseline_neck_dist:.4f}, 어깨높이: {baseline_shoulder_y:.4f}")

cap.release()
cv2.destroyAllWindows()