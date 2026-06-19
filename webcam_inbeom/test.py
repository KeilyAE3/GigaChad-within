import speech_recognition as sr
import keyboard
import json
import os
import time
#pip install -r requirements.txt
#voice_config json 파일에 키매핑이 저장됨. 설정창에서 버튼바꾸고싶으면 json을 고치는방식으로 만들기
# --- 1. 설정 관리 (키매핑 포함) ---
current_dir = os.path.dirname(os.path.abspath(__file__))
config_path = os.path.join(current_dir, "voice_config.json")
target_dir = os.path.abspath(os.path.join(current_dir, "..", "event-bridge"))
json_file_path = os.path.join(target_dir, "mate-events.jsonl")

# 기본 설정값
default_config = {
    "hotkey": "t",
    "language": "ko-KR",
    "energy_threshold": 300
}

def load_config():
    """설정 파일 로드 (없으면 생성)"""
    if not os.path.exists(config_path):
        with open(config_path, "w", encoding="utf-8") as f:
            json.dump(default_config, f, indent=4)
        return default_config
    with open(config_path, "r", encoding="utf-8") as f:
        return json.load(f)

config = load_config()
PUSH_KEY = config["hotkey"]

def export_voice_event(text):
    """결과를 JSONL에 기록"""
    data = {
        "eventType": "voice_command",
        "source": "microphone",
        "message": text,
        "cooldownMs": 0
    }
    try:
        with open(json_file_path, "a", encoding="utf-8") as f:
            f.write(json.dumps(data, ensure_ascii=False) + "\n")
        print(f" [Voice Event] 기록됨: {text}")
    except Exception as e:
        print(f"저장 실패: {e}")

def push_to_talk():
    r = sr.Recognizer()
    r.dynamic_energy_threshold = True
    
    print(f"\n--- 눌러서 말하기 모드 시작 ---")
    print(f"키 [{PUSH_KEY.upper()}]를 누른 채로 말씀하세요.")
    print(f"설정 변경이 필요하면 {config_path} 파일을 수정하세요.\n")

    while True:
        try:
            # 1. 키가 눌릴 때까지 대기
            if keyboard.is_pressed(PUSH_KEY):
                with sr.Microphone() as source:
                    print(" (녹음 중...) ", end="\r")
                    
                    # 주변 소음 적응
                    r.adjust_for_ambient_noise(source, duration=0.2)
                    
                    # 키를 떼기 전까지 오디오를 캡처
                    # r.listen은 침묵 감지 기준이므로, 직접 audio 데이터를 받아오는 방식 사용
                    audio_data = []
                    
                    # 실제 녹음 수행
                    # keyboard.is_pressed를 체크하며 수동으로 오디오 데이터 캡처
                    # (간단한 구현을 위해 sr의 listen 기능 중 phrase_time_limit 활용)
                    audio = r.listen(source, phrase_time_limit=10) # 최대 10초
                    
                    print(" (인식 중...) ", end="\r")
                    
                    try:
                        text = r.recognize_google(audio, language=config["language"])
                        if text.strip():
                            print(f" 인식 결과: {text}           ")
                            export_voice_event(text)
                    except sr.UnknownValueError:
                        print(" 소리가 명확하지 않습니다.     ")
                    except sr.RequestError:
                        print(" 구글 API 서버 연결 실패.      ")
                
                # 키를 떼기 전까지 다시 시작하지 않도록 대기
                while keyboard.is_pressed(PUSH_KEY):
                    time.sleep(0.1)
                print(f" 다시 시작하려면 [{PUSH_KEY.upper()}]를 누르세요.")

            time.sleep(0.01) # CPU 점유율 방지

        except Exception as e:
            print(f"오류 발생: {e}")
            time.sleep(1)

if __name__ == "__main__":
    push_to_talk()