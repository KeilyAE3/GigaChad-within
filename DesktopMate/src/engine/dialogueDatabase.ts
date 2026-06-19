import characterProfiles from "../data/dialogues/add_character_profile.json";
import dialogues from "../data/dialogues/add_dialogue.json";
import dialogueEventConditions from "../data/dialogues/add_dialogue_event_condition.json";
import dialogueScoreConditions from "../data/dialogues/add_dialogue_score_condition.json";
import eventTriggers from "../data/dialogues/add_event_trigger.json";
import scoreTypes from "../data/dialogues/add_score_type.json";
import temporaryAiFailureDialogues from "../data/dialogues/temporary_ai_failure_dialogues.json";
import type { MateEventPayload, MateEventScores, MateState } from "../types";

type ScoreCode = keyof Required<MateEventScores>;

type CharacterProfileRecord = {
  character_code: string;
  character_name?: string;
};

type EventTriggerRecord = {
  event_code: string;
  event_name?: string;
  description?: string;
  target_state?: MateState;
  fallback_state?: MateState;
  priority?: MateEventPayload["priority"];
  cooldown_ms?: number;
};

type ScoreTypeRecord = {
  score_code: ScoreCode;
  min_value?: number;
  max_value?: number;
};

type DialogueRecord = {
  dialogue_code: string;
  character_code?: string;
  dialogue_text: string;
  tone?: string;
  emotion?: string;
  source?: string;
  is_active?: boolean;
};

type DialogueEventConditionRecord = {
  dialogue_code: string;
  event_code: string;
};

type DialogueScoreConditionRecord = {
  dialogue_code: string;
  score_code: ScoreCode;
  min_score: number;
  max_score: number;
};

type TemporaryDialogueEntry = DialogueRecord & {
  conditions?: {
    events?: Array<{
      event_code?: string;
    }>;
  };
};

export type DialogueDatabaseData = {
  characterProfiles: CharacterProfileRecord[];
  eventTriggers: EventTriggerRecord[];
  scoreTypes: ScoreTypeRecord[];
  dialogues: DialogueRecord[];
  dialogueEventConditions: DialogueEventConditionRecord[];
  dialogueScoreConditions: DialogueScoreConditionRecord[];
};

export type DialogueLookupResult = {
  message: string;
  dialogueCode: string;
  emotion?: string;
  tone?: string;
  eventCode: string;
  source: "dialogue_db";
};

export type DialogueEventDefaults = {
  targetState?: MateState;
  fallbackState?: MateState;
  priority?: MateEventPayload["priority"];
  cooldownMs?: number;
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
};

const defaultScores: Required<MateEventScores> = {
  anger: 0,
  fatigue: 0,
  focus: 50,
  affection: 50,
};

const bundledDialogueDatabaseData: DialogueDatabaseData = {
  characterProfiles: characterProfiles as CharacterProfileRecord[],
  eventTriggers: eventTriggers as EventTriggerRecord[],
  scoreTypes: scoreTypes as ScoreTypeRecord[],
  dialogues: dialogues as DialogueRecord[],
  dialogueEventConditions: dialogueEventConditions as DialogueEventConditionRecord[],
  dialogueScoreConditions: dialogueScoreConditions as DialogueScoreConditionRecord[],
};

const temporaryDialogueEntries = temporaryAiFailureDialogues as TemporaryDialogueEntry[];

let dialogueDatabaseSource = "bundled-fallback";
let activeDialogueDatabaseData = bundledDialogueDatabaseData;
let dialogueCharacterCodes = new Set<string>();
let dialogueScoreCodes = new Set<ScoreCode>();
let eventTriggersByCode = new Map<string, EventTriggerRecord>();
let dialoguesByCode = new Map<string, DialogueRecord>();
let eventConditionsByEventCode = new Map<string, string[]>();
let scoreConditionsByDialogueCode = new Map<string, DialogueScoreConditionRecord[]>();

function buildDialogueIndexes(data: DialogueDatabaseData) {
  dialogueCharacterCodes = new Set(data.characterProfiles.map((profile) => profile.character_code));
  dialogueScoreCodes = new Set(data.scoreTypes.map((scoreType) => scoreType.score_code));
  eventTriggersByCode = new Map(data.eventTriggers.map((eventTrigger) => [eventTrigger.event_code, eventTrigger]));
  dialoguesByCode = new Map(data.dialogues.map((dialogue) => [dialogue.dialogue_code, dialogue]));

  eventConditionsByEventCode = data.dialogueEventConditions.reduce((conditionsByEventCode, condition) => {
    const dialogueCodes = conditionsByEventCode.get(condition.event_code) ?? [];
    dialogueCodes.push(condition.dialogue_code);
    conditionsByEventCode.set(condition.event_code, dialogueCodes);
    return conditionsByEventCode;
  }, new Map<string, string[]>());

  scoreConditionsByDialogueCode = data.dialogueScoreConditions.reduce((conditionsByDialogueCode, condition) => {
    const conditions = conditionsByDialogueCode.get(condition.dialogue_code) ?? [];
    conditions.push(condition);
    conditionsByDialogueCode.set(condition.dialogue_code, conditions);
    return conditionsByDialogueCode;
  }, new Map<string, DialogueScoreConditionRecord[]>());
}

function withTemporaryDialogueEntries(data: DialogueDatabaseData): DialogueDatabaseData {
  const eventCodes = new Set(data.eventTriggers.map((eventTrigger) => eventTrigger.event_code));
  const dialogueCodes = new Set(data.dialogues.map((dialogue) => dialogue.dialogue_code));
  const eventConditionKeys = new Set(
    data.dialogueEventConditions.map((condition) => `${condition.dialogue_code}\u0000${condition.event_code}`),
  );

  const nextData: DialogueDatabaseData = {
    characterProfiles: [...data.characterProfiles],
    eventTriggers: [...data.eventTriggers],
    scoreTypes: [...data.scoreTypes],
    dialogues: [...data.dialogues],
    dialogueEventConditions: [...data.dialogueEventConditions],
    dialogueScoreConditions: [...data.dialogueScoreConditions],
  };

  for (const entry of temporaryDialogueEntries) {
    if (!entry.dialogue_code || !entry.dialogue_text) continue;

    if (!dialogueCodes.has(entry.dialogue_code)) {
      nextData.dialogues.push({
        dialogue_code: entry.dialogue_code,
        character_code: entry.character_code,
        dialogue_text: entry.dialogue_text,
        tone: entry.tone,
        emotion: entry.emotion,
        source: entry.source,
        is_active: entry.is_active,
      });
      dialogueCodes.add(entry.dialogue_code);
    }

    for (const eventCondition of entry.conditions?.events ?? []) {
      const eventCode = eventCondition.event_code;
      if (!eventCode) continue;

      if (!eventCodes.has(eventCode)) {
        nextData.eventTriggers.push({
          event_code: eventCode,
          event_name: eventCode,
          target_state: "talk",
          fallback_state: "talk",
          cooldown_ms: 5000,
        });
        eventCodes.add(eventCode);
      }

      const conditionKey = `${entry.dialogue_code}\u0000${eventCode}`;
      if (!eventConditionKeys.has(conditionKey)) {
        nextData.dialogueEventConditions.push({
          dialogue_code: entry.dialogue_code,
          event_code: eventCode,
        });
        eventConditionKeys.add(conditionKey);
      }
    }
  }

  return nextData;
}

activeDialogueDatabaseData = withTemporaryDialogueEntries(activeDialogueDatabaseData);
buildDialogueIndexes(activeDialogueDatabaseData);

function isDialogueDatabaseData(data: unknown): data is DialogueDatabaseData {
  if (!data || typeof data !== "object") return false;
  const candidate = data as Partial<Record<keyof DialogueDatabaseData, unknown>>;
  return (
    Array.isArray(candidate.characterProfiles) &&
    Array.isArray(candidate.eventTriggers) &&
    Array.isArray(candidate.scoreTypes) &&
    Array.isArray(candidate.dialogues) &&
    Array.isArray(candidate.dialogueEventConditions) &&
    Array.isArray(candidate.dialogueScoreConditions)
  );
}

export function setDialogueDatabaseData(data: unknown, source = "runtime") {
  if (!isDialogueDatabaseData(data)) {
    console.warn("[DialogueDatabase] Invalid runtime dialogue DB payload. Bundled fallback remains active.");
    return false;
  }

  activeDialogueDatabaseData = withTemporaryDialogueEntries(data);
  dialogueDatabaseSource = source;
  buildDialogueIndexes(activeDialogueDatabaseData);
  return true;
}

export function getDialogueDatabaseDiagnostics() {
  return {
    source: dialogueDatabaseSource,
    characterCount: dialogueCharacterCodes.size,
    eventTriggerCount: activeDialogueDatabaseData.eventTriggers.length,
    scoreTypeCount: dialogueScoreCodes.size,
    dialogueCount: activeDialogueDatabaseData.dialogues.length,
    eventConditionCount: activeDialogueDatabaseData.dialogueEventConditions.length,
    scoreConditionCount: activeDialogueDatabaseData.dialogueScoreConditions.length,
  };
}

function clampScore(value: number) {
  return Math.min(100, Math.max(0, value));
}

function intensityToScore(intensity: MateEventPayload["intensity"]) {
  if (typeof intensity !== "number" || Number.isNaN(intensity)) return 50;
  return clampScore(intensity <= 1 ? intensity * 100 : intensity);
}

export function normalizeDialogueEventCode(eventType: string) {
  if (eventTriggersByCode.has(eventType)) return eventType;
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

function matchesScores(dialogueCode: string, scores: Required<MateEventScores>) {
  return (scoreConditionsByDialogueCode.get(dialogueCode) ?? []).every((condition) => {
    const score = scores[condition.score_code] ?? defaultScores[condition.score_code];
    return score >= condition.min_score && score <= condition.max_score;
  });
}

export function getDialogueEventDefaults(eventType: string): DialogueEventDefaults | undefined {
  const eventCode = normalizeDialogueEventCode(eventType);
  if (!eventCode) return undefined;

  const eventTrigger = eventTriggersByCode.get(eventCode);
  if (!eventTrigger) return undefined;

  return {
    targetState: eventTrigger.target_state,
    fallbackState: eventTrigger.fallback_state,
    priority: eventTrigger.priority,
    cooldownMs: eventTrigger.cooldown_ms,
  };
}

export function lookupDialogue(payload: MateEventPayload): DialogueLookupResult | undefined {
  const eventCode = normalizeDialogueEventCode(payload.eventType);
  if (!eventCode || !eventTriggersByCode.has(eventCode)) return undefined;

  const scores = scoresFromPayload(payload, eventCode);
  const dialogueCodes = eventConditionsByEventCode.get(eventCode) ?? [];
  const candidates = dialogueCodes
    .map((dialogueCode) => dialoguesByCode.get(dialogueCode))
    .filter((dialogue): dialogue is DialogueRecord => {
      if (!dialogue?.dialogue_text || dialogue.is_active === false) return false;
      return matchesScores(dialogue.dialogue_code, scores);
    });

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
