import type { ReminderType, RoutineSettings, Tone, UserSettings } from "./types";

export const settingsStorageKey = "desktop-mate-settings";
export const scheduleStorageKey = "desktop-mate-schedules";

export const defaultSettings: UserSettings = {
  characterSize: 112,
  angerSizeReactionEnabled: true,
  tone: "friendly",
  focusMode: false,
  routines: {
    waterIntervalSec: 60,
    stretchIntervalSec: 90,
    eyeRestIntervalSec: 120,
  },
};

export const routineLabels: Record<ReminderType, string> = {
  water: "물 마시기",
  stretch: "스트레칭",
  eye: "눈 휴식",
};

export const toneLabels: Record<Tone, string> = {
  friendly: "친근함",
  polite: "존댓말",
  playful: "장난스러움",
};

export const routineMessages: Record<Tone, Record<ReminderType, string>> = {
  friendly: {
    water: "물을 한 잔 마셔볼까요?",
    stretch: "오래 앉아 있었어요. 잠깐 스트레칭 어때요?",
    eye: "눈도 쉬어야 오래 같이 달릴 수 있어요.",
  },
  polite: {
    water: "물 한 잔 드시면 좋겠습니다.",
    stretch: "잠시 일어나 가볍게 스트레칭해 보실까요?",
    eye: "화면에서 눈을 잠깐 쉬게 해 주세요.",
  },
  playful: {
    water: "수분 충전 타임이에요. 컵을 들어볼까요?",
    stretch: "몸이 굳기 전에 살짝 풀어줘요!",
    eye: "눈에게 20초 휴가를 줍시다.",
  },
};

export const clickLines: Record<Tone, string[]> = {
  friendly: [
    "오늘도 같이 힘내요!",
    "물을 한 잔 마셔볼까요?",
    "오래 앉아 있었어요. 잠깐 스트레칭 어때요?",
    "집중 모드가 필요하면 제가 조용히 있을게요.",
  ],
  polite: [
    "오늘도 곁에서 조용히 도와드릴게요.",
    "물 한 잔 드시면 좋겠습니다.",
    "가볍게 몸을 풀어보시는 건 어떨까요?",
    "집중이 필요하시면 움직임을 줄이겠습니다.",
  ],
  playful: [
    "오늘의 생산성 파티, 제가 접수했어요!",
    "물 마시면 레벨 업입니다.",
    "굳은 어깨를 깨워볼까요?",
    "집중 모드면 아주 조용히 근무 들어갑니다.",
  ],
};

export function getRoutineInterval(settings: RoutineSettings, type: ReminderType) {
  if (type === "water") return settings.waterIntervalSec;
  if (type === "stretch") return settings.stretchIntervalSec;
  return settings.eyeRestIntervalSec;
}

export function secondsUntilSchedule(time: string, now = new Date()) {
  const [hours, minutes] = time.split(":").map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return Number.POSITIVE_INFINITY;

  const target = new Date(now);
  target.setHours(hours, minutes, 0, 0);
  return Math.floor((target.getTime() - now.getTime()) / 1000);
}

export function shouldNotifySchedule(time: string, reminderBeforeSec: number, now = new Date()) {
  const secondsLeft = secondsUntilSchedule(time, now);
  return secondsLeft <= reminderBeforeSec && secondsLeft >= 0;
}

export function formatSeconds(seconds: number) {
  if (!Number.isFinite(seconds)) return "--";
  if (seconds < 0) return "지남";
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return minutes > 0 ? `${minutes}분 ${rest}초` : `${rest}초`;
}
