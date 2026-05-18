#pip install mediapipe 필요합니다 설정1의 모델 경로는 pose_landmarker_full.task의 경로를 지정해줘야하는데, 만약 경로를 못찾는다면
#22번줄의 model_path 변수를 절대경로로 직접 지정해주세요. 사용법: 5월13일기준 c로 기준설정 q로창닫기및종료
import cv2
import mediapipe as mp
import time
import math
from collections import deque
from mediapipe.tasks import python
from mediapipe.tasks.python import vision
import os
# 1. 설정: 모델 경로 (사용자 환경에 맞게 수정됨)
# 현재 실행 중인 .py 파일의 절대 경로를 가져옵니다.
current_dir = os.path.dirname(os.path.abspath(__file__))
# 모델 파일의 상대적인 위치를 결합합니다.
# 이렇게 하면 공유받은 사람이 어느 폴더에 프로젝트를 두든 상관없이 작동합니다.
model_path = os.path.join(current_dir, 'models', 'pose_landmarker_full.task')
# MediaPipe 설정에 적용
# base_options = python.BaseOptions(model_asset_path=model_path)


# 2. 포즈 랜드마커 옵션 설정
base_options = python.BaseOptions(model_asset_path=model_path)
options = vision.PoseLandmarkerOptions(
    base_options=base_options,
    running_mode=vision.RunningMode.VIDEO
)

# --- 전역 변수 및 필터 설정 ---
baseline_neck_dist = None  # 정자세 기준값 (Calibration)
z_history = deque(maxlen=10) # 미세한 떨림 방지를 위한 이동 평균 필터 (10프레임)

def calculate_distance_2d(p1, p2):
    """2D 평면상의 유클리드 거리 계산"""
    return math.sqrt((p1.x - p2.x)**2 + (p1.y - p2.y)**2)

def draw_landmarks(frame, detection_result):
    global baseline_neck_dist, z_history
    
    # 랜드마크가 없을 경우 원본 프레임과 결과 반환
    if not detection_result.pose_landmarks:
        return frame, detection_result
    
    h, w, _ = frame.shape
    
    for pose_landmarks in detection_result.pose_landmarks:
        try:
            # 주요 랜드마크 인덱스 정의
            nose = pose_landmarks[0]
            l_eye, r_eye = pose_landmarks[2], pose_landmarks[5]
            l_sh, r_sh = pose_landmarks[11], pose_landmarks[12]
            l_wrist, r_wrist = pose_landmarks[15], pose_landmarks[16]

            # --- [1. 양손 머리 위 감지] ---
            # 손목 y좌표가 눈 y좌표보다 작으면(화면상 위쪽) 손을 든 것으로 간주
            hands_up = l_wrist.y < l_eye.y and r_wrist.y < r_eye.y

            # --- [2. Z축 기반 거북목 감지 로직] ---
            # 어깨 중앙의 Z값 계산
            shoulder_z_avg = (l_sh.z + r_sh.z) / 2
            # 어깨 중앙과 코 사이의 Z축 깊이 차이 (머리가 앞으로 나올수록 값이 커짐)
            current_z_depth = shoulder_z_avg - nose.z
            
            # 정규화: 카메라와의 거리에 따른 오차를 줄이기 위해 어깨 너비(2D)로 나눔
            shoulder_width_2d = calculate_distance_2d(l_sh, r_sh)
            normalized_depth = current_z_depth / shoulder_width_2d

            # 필터링: 최근 10프레임의 평균값을 사용하여 떨림 방지
            z_history.append(normalized_depth)
            avg_depth = sum(z_history) / len(z_history)

            turtle_neck = False
            if baseline_neck_dist is not None:
                # 정자세 기준값보다 0.15~0.2 이상 깊어지면 거북목으로 판정
                if avg_depth > baseline_neck_dist + 0.18: 
                    turtle_neck = True

            # --- [3. 고개 숙임 감지 (눈 감음 대체)] ---
            # 코가 어깨선 높이 근처로 내려가면 고개를 과도하게 숙인 것으로 판단
            head_down = nose.y > (l_sh.y + r_sh.y) / 2 * 0.95

            # --- 시각화 알림 ---
            status_text = []
            if hands_up:
                status_text.append("HANDS UP!")
                print(f"아아머리올려")
            if turtle_neck: status_text.append("TURTLE NECK!")
            if head_down: status_text.append("HEAD DOWN / LOOKING DOWN!")

            # 화면 좌측 상단에 경고 표시
            for i, text in enumerate(status_text):
                cv2.putText(frame, text, (30, 60 + (i * 45)), cv2.FONT_HERSHEY_DUPLEX, 1.2, (0, 0, 255), 3)

            # 화면 하단에 현재 수치 및 안내 표시
            cv2.putText(frame, f"Depth: {avg_depth:.2f} (Base: {str(round(baseline_neck_dist,2)) if baseline_neck_dist else 'None'})", 
                        (10, h - 20), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1)
            
            if baseline_neck_dist is None:
                cv2.rectangle(frame, (w//2-150, h//2-30), (w//2+150, h//2+30), (0,0,0), -1)
                cv2.putText(frame, "Press 'C' to Calibrate", (w//2-130, h//2+10), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 255, 255), 2)

            # 랜드마크 시각화
            for landmark in pose_landmarks:
                if landmark.presence > 0.5:
                    px, py = int(landmark.x * w), int(landmark.y * h)
                    cv2.circle(frame, (px, py), 2, (0, 255, 0), -1)

        except Exception as e:
            print(f"Error: {e}")
            
    return frame, avg_depth # 마지막 계산된 depth 값을 반환하여 calibration에 사용

# 웹캠 실행
cap = cv2.VideoCapture(0)
current_avg_depth = 0

with vision.PoseLandmarker.create_from_options(options) as landmarker:
    while cap.isOpened():
        ret, frame = cap.read()
        if not ret: break

        frame = cv2.flip(frame, 1) # 거울 모드
        rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_frame)
        timestamp = int(time.time() * 1000)

        # 검출
        result = landmarker.detect_for_video(mp_image, timestamp)

        # 시각화 및 로직 처리
        frame, current_avg_depth = draw_landmarks(frame, result)

        cv2.imshow('Smart Posture Monitor', frame)

        key = cv2.waitKey(1) & 0xFF
        if key == ord('q'):
            break
        elif key == ord('c'):
            # 현재 계산된 필터링된 depth 값을 기준점으로 저장
            baseline_neck_dist = current_avg_depth
            print(f"기준값 설정 완료: {baseline_neck_dist:.4f}")

cap.release()
cv2.destroyAllWindows()