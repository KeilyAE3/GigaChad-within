import dialogues from "../data/all_dialogues.json";
import type { MateEventPayload, MateEventScores } from "../types";

type ScoreCode = keyof Required<MateEventScores>;

type DialogueEventCondition = {
  event_code: string;
};

type DialogueScoreCondition = {
  score_code: ScoreCode;
  min_score: number;
  max_score: number;
};

type DialogueEntry = {
  dialogue_code: string;
  dialogue_text: string;
  tone?: string;
  emotion?: string;
  source?: string;
  is_active?: boolean;
  conditions?: {
    events?: DialogueEventCondition[];
    scores?: DialogueScoreCondition[];
  };
};

export type DialogueLookupResult = {
  message: string;
  dialogueCode: string;
  emotion?: string;
  tone?: string;
  eventCode: string;
  source: "dialogue_db";
};

export const dialogueEventCodeAliases: Record<string, string> = {
  user_idle: "idle_default",

  user_sleepy: "sleepy_no_face",
  user_absent: "sleepy_no_face",
  user_gone_detected: "sleepy_no_face",
  user_bathroom: "sleepy_no_face",
  no_face: "sleepy_no_face",
  face_missing: "sleepy_no_face",

  focus_start: "focus_low_motion",
  user_focused: "focus_low_motion",

  bad_posture: "angry_turtle_neck",
  turtle_neck_detected: "angry_turtle_neck",
  turtle_neck: "angry_turtle_neck",
  posture_bad: "angry_turtle_neck",
  neck_forward: "angry_turtle_neck",

  user_wave: "greeting_wave",
  wave: "greeting_wave",

  hands_up_detected: "jump_hand_up",
  hands_up: "jump_hand_up",
  hand_up: "jump_hand_up",
  user_hand_up: "jump_hand_up",

  face_close: "surprised_face_close",
  face_too_close: "surprised_face_close",

  head_down_detected: "head_down",
  head_down: "head_down",
};

const defaultScores: Required<MateEventScores> = {
  anger: 0,
  fatigue: 0,
  focus: 50,
  affection: 50,
};

const dialogueEntries = dialogues as DialogueEntry[];
const dialogueEventCodes = new Set(
  dialogueEntries.flatMap((dialogue) => dialogue.conditions?.events?.map((event) => event.event_code) ?? []),
);

function clampScore(value: number) {
  return Math.min(100, Math.max(0, value));
}

function intensityToScore(intensity: MateEventPayload["intensity"]) {
  if (typeof intensity !== "number" || Number.isNaN(intensity)) return 50;
  return clampScore(intensity <= 1 ? intensity * 100 : intensity);
}

function normalizeEventCode(eventType: string) {
  if (dialogueEventCodes.has(eventType)) return eventType;
  return dialogueEventCodeAliases[eventType];
}

function scoresFromPayload(payload: MateEventPayload, eventCode: string): Required<MateEventScores> {
  const scores = { ...defaultScores };

  if (payload.scores) {
    for (const scoreCode of Object.keys(defaultScores) as ScoreCode[]) {
      const score = payload.scores[scoreCode];
      if (typeof score === "number" && !Number.isNaN(score)) {
        scores[scoreCode] = clampScore(score);
      }
    }
    return scores;
  }

  const intensityScore = intensityToScore(payload.intensity);

  if (eventCode === "angry_turtle_neck") scores.anger = intensityScore;
  if (eventCode === "sleepy_no_face") scores.fatigue = intensityScore;
  if (eventCode === "focus_low_motion") scores.focus = intensityScore;
  if (eventCode === "jump_hand_up") scores.focus = typeof payload.intensity === "number" ? intensityScore : 50;
  if (eventCode === "idle_default" || eventCode === "greeting_wave" || eventCode === "surprised_face_close") {
    scores.anger = 0;
  }

  return scores;
}

function matchesEvent(dialogue: DialogueEntry, eventCode: string) {
  return Boolean(dialogue.conditions?.events?.some((event) => event.event_code === eventCode));
}

function matchesScores(dialogue: DialogueEntry, scores: Required<MateEventScores>) {
  return (dialogue.conditions?.scores ?? []).every((condition) => {
    const score = scores[condition.score_code] ?? defaultScores[condition.score_code];
    return score >= condition.min_score && score <= condition.max_score;
  });
}

export function lookupDialogue(payload: MateEventPayload): DialogueLookupResult | undefined {
  const eventCode = normalizeEventCode(payload.eventType);
  if (!eventCode) return undefined;

  const scores = scoresFromPayload(payload, eventCode);
  const candidates = dialogueEntries.filter(
    (dialogue) =>
      dialogue.is_active !== false &&
      matchesEvent(dialogue, eventCode) &&
      matchesScores(dialogue, scores) &&
      dialogue.dialogue_text,
  );

  if (candidates.length === 0) return undefined;

  const selected = candidates[Math.floor(Math.random() * candidates.length)];
  return {
    message: selected.dialogue_text,
    dialogueCode: selected.dialogue_code,
    emotion: selected.emotion,
    tone: selected.tone,
    eventCode,
    source: "dialogue_db",
  };
}
