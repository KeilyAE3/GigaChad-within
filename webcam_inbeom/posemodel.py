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
target_dir = os.path.abspath(os.path.join(current_dir, "..", "event-bridge"))
if not os.path.exists(target_dir): os.makedirs(target_dir)
json_file_path = os.path.join(target_dir, "mate-events.jsonl")

base_options = python.BaseOptions(model_asset_path=model_path)
options = vision.PoseLandmarkerOptions(base_options=base_options, running_mode=vision.RunningMode.VIDEO)

# --- 2. 상태 관리 변수 ---
program_start_time = time.time()
last_global_event_time = 0
GLOBAL_EVENT_COOLDOWN = 3.0 

baseline_neck_dist = None
baseline_shoulder_y = None  
z_history = deque(maxlen=10)
last_sent_event = None 

l_wrist_x_history = deque(maxlen=10)
r_wrist_x_history = deque(maxlen=10)
nose_history = deque(maxlen=20)

pose_keys = ["hands_up", "turtle_neck", "head_down", "user_bathroom", "user_greeting", "face_close", "slouching", "focus_low_motion"]
pose_histories = {key: deque() for key in pose_keys}

BAD_POSTURE_EVENTS = ["angry_turtle_neck", "head_down_detected", "slouching_detected"]

def export_event_json(event_type, cooldownMs):
    global last_sent_event, last_global_event_time
    current_time = time.time()

    if current_time - program_start_time < 5.0: return
    if last_sent_event == event_type: return
    if current_time - last_global_event_time < GLOBAL_EVENT_COOLDOWN:
        if event_type != "posture_recovered": return

    data = {"eventType": event_type, "source": "webcam", "cooldownMs": cooldownMs}
    try:
        with open(json_file_path, "a", encoding="utf-8") as f:
            f.write(json.dumps(data, ensure_ascii=False) + "\n")
        last_sent_event = event_type
        last_global_event_time = current_time
        print(f"[{event_type}] 전송 성공")
        if event_type != "focus_low_motion":
            pose_histories["focus_low_motion"].clear()
            nose_history.clear()
    except Exception as e: print(f"저장 오류: {e}")

def update_history_and_check(pose_key, is_detected, current_time, window=5.0, required=3.0):
    history = pose_histories[pose_key]
    history.append((current_time, is_detected))
    while history and history[0][0] < current_time - window:
        history.popleft()
    # 개수가 아니라 '실제 시간 간격' 확인
    if len(history) < 2 or (history[-1][0] - history[0][0] < required):
        return False
    detected_count = sum(1 for _, state in history if state)
    return (detected_count / len(history)) >= (required / window)

def calculate_distance_2d(p1, p2):
    if hasattr(p1, 'x'): x1, y1 = p1.x, p1.y
    else: x1, y1 = p1[0], p1[1]
    if hasattr(p2, 'x'): x2, y2 = p2.x, p2.y
    else: x2, y2 = p2[0], p2[1]
    return math.sqrt((x1 - x2)**2 + (y1 - y2)**2)

def clear_all_histories():
    for key in pose_histories: pose_histories[key].clear()
    l_wrist_x_history.clear(); r_wrist_x_history.clear(); nose_history.clear(); z_history.clear()

def process_pose(frame, detection_result):
    global baseline_neck_dist, baseline_shoulder_y, last_sent_event
    h, w, _ = frame.shape
    current_time = time.time()
    current_sh_y, avg_depth = 0, 0
    current_raw_states = {key: False for key in pose_keys}
    is_person_present = True if detection_result.pose_landmarks else False

    if not is_person_present: current_raw_states["user_bathroom"] = True
    else:
        for pose_landmarks in detection_result.pose_landmarks:
            nose = pose_landmarks[0]
            l_eye, r_eye = pose_landmarks[2], pose_landmarks[5]
            l_sh, r_sh = pose_landmarks[11], pose_landmarks[12]
            l_wrist, r_wrist = pose_landmarks[15], pose_landmarks[16]
            L_VIS, R_VIS = l_wrist.visibility, r_wrist.visibility
            current_sh_y = (l_sh.y + r_sh.y) / 2
            if nose_history:
                if calculate_distance_2d(nose, nose_history[-1]) < 0.005: 
                    current_raw_states["focus_low_motion"] = True
            nose_history.append((nose.x, nose.y))
            if L_VIS > 0.7: l_wrist_x_history.append(l_wrist.x)
            if R_VIS > 0.7: r_wrist_x_history.append(r_wrist.x)
            l_move = sum(abs(l_wrist_x_history[i] - l_wrist_x_history[i-1]) for i in range(1, len(l_wrist_x_history))) if len(l_wrist_x_history) > 5 else 0
            r_move = sum(abs(r_wrist_x_history[i] - r_wrist_x_history[i-1]) for i in range(1, len(r_wrist_x_history))) if len(r_wrist_x_history) > 5 else 0
            if (L_VIS > 0.8 and l_wrist.y < l_sh.y and l_move > 0.1) or (R_VIS > 0.8 and r_wrist.y < r_sh.y and r_move > 0.1):
                current_raw_states["user_greeting"] = True
            if l_eye.visibility > 0.8 and r_eye.visibility > 0.8:
                if calculate_distance_2d(l_eye, r_eye) > 0.22: current_raw_states["face_close"] = True
            if L_VIS > 0.7 and R_VIS > 0.7:
                current_raw_states["hands_up"] = l_wrist.y < l_eye.y and r_wrist.y < r_eye.y
            sh_w = calculate_distance_2d(l_sh, r_sh)
            norm_z = ((l_sh.z+r_sh.z)/2 - nose.z) / (sh_w + 1e-6)
            z_history.append(norm_z); avg_depth = sum(z_history)/len(z_history)
            if baseline_neck_dist is not None and avg_depth > baseline_neck_dist + 0.15: current_raw_states["turtle_neck"] = True
            if nose.y > current_sh_y * 0.82: current_raw_states["head_down"] = True
            if baseline_shoulder_y is not None and current_sh_y > baseline_shoulder_y + 0.1: current_raw_states["slouching"] = True

    detected_event = None
    if current_raw_states["user_bathroom"]:
        if update_history_and_check("user_bathroom", True, current_time, 5.0, 3.0): detected_event = "sleepy_no_face"
    elif last_sent_event == "sleepy_no_face" and is_person_present:
        detected_event = "user_returned"; clear_all_histories()

    if not detected_event and is_person_present:
        if update_history_and_check("slouching", current_raw_states["slouching"], current_time, 5.0, 3.0): detected_event = "slouching_detected"
        elif update_history_and_check("turtle_neck", current_raw_states["turtle_neck"], current_time, 5.0, 3.0): detected_event = "angry_turtle_neck"
        elif update_history_and_check("head_down", current_raw_states["head_down"], current_time, 5.0, 3.0): detected_event = "head_down_detected"
        elif update_history_and_check("hands_up", current_raw_states["hands_up"], current_time, 1.2, 0.6): detected_event = "jump_hand_up"
        elif update_history_and_check("face_close", current_raw_states["face_close"], current_time, 1.2, 0.6): detected_event = "surprised_face_close"
        elif update_history_and_check("user_greeting", current_raw_states["user_greeting"], current_time, 1.2, 0.6): detected_event = "greeting_wave"
        elif update_history_and_check("focus_low_motion", current_raw_states["focus_low_motion"], current_time, 10.0, 9.0): detected_event = "focus_low_motion"

    if detected_event: export_event_json(detected_event, 5000)
    else:
        if is_person_present:
            if last_sent_event in BAD_POSTURE_EVENTS: export_event_json("posture_recovered", 5000)
            ess_active = any(current_raw_states[k] for k in ["hands_up", "turtle_neck", "head_down", "user_greeting", "face_close", "slouching"])
            if not ess_active and last_sent_event != "sleepy_no_face": last_sent_event = None

    for i, (k, v) in enumerate(current_raw_states.items()):
        if v: cv2.putText(frame, k.upper(), (30, 60 + (i*40)), 1, 2, (0,0,255), 2)
    cv2.putText(frame, f"Last: {last_sent_event}", (30, h-30), 1, 1.5, (0,255,0), 2)
    return frame, (avg_depth if is_person_present else 0), current_sh_y

# --- 실행부 ---
cap = cv2.VideoCapture(0)
with vision.PoseLandmarker.create_from_options(options) as landmarker:
    while cap.isOpened():
        ret, frame = cap.read()
        if not ret: break
        frame = cv2.flip(frame, 1)
        mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
        res = landmarker.detect_for_video(mp_img, int(time.time() * 1000))
        frame, cur_z, cur_y = process_pose(frame, res)
        cv2.imshow('Monitor', frame); key = cv2.waitKey(1)
        if key == ord('q'): break
        elif key == ord('c'): baseline_neck_dist, baseline_shoulder_y = cur_z, cur_y
cap.release(); cv2.destroyAllWindows()