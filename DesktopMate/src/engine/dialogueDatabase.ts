import temporaryAiFailureDialogues from "../data/dialogues/temporary_ai_failure_dialogues.json";
import type { MateEventPayload, MateEventScores, MateState } from "../types";

type ScoreCode = string;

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
  event_code?: string;
  dialogue_code: string;
  condition_type?: string;
  score_code: ScoreCode;
  min_score: number;
  max_score: number;
  priority?: number;
  condition_description?: string;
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

export type DialogueDatabaseSetOptions = {
  characterCode?: string;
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

  drink_completed: "water_drink",
  water_drinking: "water_drink",
  drink_water: "water_drink",
  happy: "water_drink",
};

const defaultScores: Required<MateEventScores> = {
  anger: 0,
  fatigue: 0,
  focus: 50,
  affection: 50,
};
const defaultDialoguePriority = 99;

const defaultDialogueCharacterCode = "bocchi_gotoh";
const dialogueCharacterAliases: Record<string, string> = {
  bocchi_the_rock: "bocchi_gotoh",
  zundamon_demo: "zundamon",
};

const emptyDialogueDatabaseData: DialogueDatabaseData = {
  characterProfiles: [],
  eventTriggers: [],
  scoreTypes: [],
  dialogues: [],
  dialogueEventConditions: [],
  dialogueScoreConditions: [],
};

const temporaryDialogueEntries = temporaryAiFailureDialogues as TemporaryDialogueEntry[];

let dialogueDatabaseSource = "code-fallback";
let activeDialogueDatabaseData = emptyDialogueDatabaseData;
let activeCharacterCode = defaultDialogueCharacterCode;
let dialogueCharacterCodes = new Set<string>();
let dialogueScoreCodes = new Set<ScoreCode>();
let eventTriggersByCode = new Map<string, EventTriggerRecord>();
let dialoguesByCode = new Map<string, DialogueRecord>();
let eventConditionsByEventCode = new Map<string, string[]>();
let scoreConditionsByDialogueCode = new Map<string, DialogueScoreConditionRecord[]>();

function normalizeDialogueCharacterCode(characterCode?: string) {
  const normalized = characterCode?.trim();
  if (!normalized) return defaultDialogueCharacterCode;
  return dialogueCharacterAliases[normalized] ?? normalized;
}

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

function filterDialogueDataByCharacter(data: DialogueDatabaseData, characterCode: string): DialogueDatabaseData {
  const normalizedCharacterCode = normalizeDialogueCharacterCode(characterCode);
  const dialoguesForCharacter = data.dialogues.filter((dialogue) => {
    if (!dialogue.character_code) return true;
    return normalizeDialogueCharacterCode(dialogue.character_code) === normalizedCharacterCode;
  });
  const dialogueCodes = new Set(dialoguesForCharacter.map((dialogue) => dialogue.dialogue_code));

  return {
    characterProfiles: data.characterProfiles.filter(
      (profile) => normalizeDialogueCharacterCode(profile.character_code) === normalizedCharacterCode,
    ),
    eventTriggers: [...data.eventTriggers],
    scoreTypes: [...data.scoreTypes],
    dialogues: dialoguesForCharacter,
    dialogueEventConditions: data.dialogueEventConditions.filter((condition) => dialogueCodes.has(condition.dialogue_code)),
    dialogueScoreConditions: data.dialogueScoreConditions.filter((condition) => dialogueCodes.has(condition.dialogue_code)),
  };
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

export function setDialogueDatabaseData(data: unknown, source = "runtime", options: DialogueDatabaseSetOptions = {}) {
  if (!isDialogueDatabaseData(data)) {
    console.warn("[DialogueDatabase] Invalid runtime dialogue DB payload. Code fallback remains active.");
    return false;
  }

  activeCharacterCode = normalizeDialogueCharacterCode(options.characterCode);
  activeDialogueDatabaseData = withTemporaryDialogueEntries(filterDialogueDataByCharacter(data, activeCharacterCode));
  dialogueDatabaseSource = source;
  buildDialogueIndexes(activeDialogueDatabaseData);
  return true;
}

export function getDialogueDatabaseDiagnostics() {
  return {
    source: dialogueDatabaseSource,
    characterCode: activeCharacterCode,
    characterCount: dialogueCharacterCodes.size,
    eventTriggerCount: activeDialogueDatabaseData.eventTriggers.length,
    scoreTypeCount: dialogueScoreCodes.size,
    dialogueCount: activeDialogueDatabaseData.dialogues.length,
    eventConditionCount: activeDialogueDatabaseData.dialogueEventConditions.length,
    scoreConditionCount: activeDialogueDatabaseData.dialogueScoreConditions.length,
    eventCandidateCounts: Object.fromEntries(
      [...eventConditionsByEventCode.entries()].map(([eventCode, dialogueCodes]) => [eventCode, dialogueCodes.length]),
    ),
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

function scoresFromPayload(payload: MateEventPayload, eventCode: string): Record<string, number> {
  const scores: Record<string, number> = { ...defaultScores };

  if (payload.scores) {
    for (const [scoreCode, score] of Object.entries(payload.scores)) {
      if (typeof score === "number" && !Number.isNaN(score)) {
        scores[scoreCode] = score;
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

function getScoreConditionsForDialogue(dialogueCode: string, eventCode: string) {
  return (scoreConditionsByDialogueCode.get(dialogueCode) ?? []).filter(
    (condition) => !condition.event_code || condition.event_code === eventCode,
  );
}

function getSatisfiedDialoguePriority(dialogueCode: string, eventCode: string, scores: Record<string, number>) {
  const conditions = getScoreConditionsForDialogue(dialogueCode, eventCode);
  if (conditions.length === 0) return defaultDialoguePriority;

  let priority = Number.POSITIVE_INFINITY;

  for (const condition of conditions) {
    if (
      typeof condition.min_score !== "number" ||
      typeof condition.max_score !== "number" ||
      typeof condition.priority !== "number" ||
      Number.isNaN(condition.min_score) ||
      Number.isNaN(condition.max_score) ||
      Number.isNaN(condition.priority)
    ) {
      continue;
    }

    if (!dialogueScoreCodes.has(condition.score_code)) return undefined;

    const score = scores[condition.score_code];
    if (typeof score !== "number" || Number.isNaN(score)) return undefined;
    if (score < condition.min_score || score > condition.max_score) return undefined;

    priority = Math.min(priority, condition.priority);
  }

  return Number.isFinite(priority) ? priority : defaultDialoguePriority;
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
  const matchedCandidates = dialogueCodes.flatMap((dialogueCode) => {
    const dialogue = dialoguesByCode.get(dialogueCode);
    if (!dialogue?.dialogue_text || dialogue.is_active === false) return [];

    const priority = getSatisfiedDialoguePriority(dialogue.dialogue_code, eventCode, scores);
    return typeof priority === "number" ? [{ dialogue, priority }] : [];
  });

  if (matchedCandidates.length === 0) return undefined;

  const selectedPriority = Math.min(...matchedCandidates.map((candidate) => candidate.priority));
  const candidates = matchedCandidates.filter((candidate) => candidate.priority === selectedPriority);
  const selected = candidates[Math.floor(Math.random() * candidates.length)].dialogue;

  if (import.meta.env.DEV) {
    console.info("[DialogueDB] dialogue selected", {
      event: eventCode,
      character: activeCharacterCode,
      eventCandidates: dialogueCodes.length,
      matchedCandidates: matchedCandidates.length,
      selectedPriority,
      selected: selected.dialogue_code,
    });
  }

  return {
    message: selected.dialogue_text,
    dialogueCode: selected.dialogue_code,
    emotion: selected.emotion,
    tone: selected.tone,
    eventCode,
    source: "dialogue_db",
  };
}
