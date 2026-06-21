import type { MateEventPayload, MateEventRecord, MateEventResult, MateState } from "../types";

import { getDialogueEventDefaults, lookupDialogue, type DialogueLookupResult } from "./dialogueDatabase";

type MateEventDefaults = {
  targetState?: MateState;
  message?: string;
  durationMs?: number;
  cooldownMs?: number;
};

const defaultCooldownMs = 1200;

const EVENT_FALLBACKS: Record<string, MateEventDefaults> = {
  idle_default: {
    targetState: "idle",
  },
  sleepy_no_face: {
    targetState: "sit",
  },
  focus_low_motion: {
    targetState: "idle",
  },
  angry_turtle_neck: {
    targetState: "talk",
  },
  greeting_wave: {
    targetState: "talk",
  },
  jump_hand_up: {
    targetState: "talk",
  },
  surprised_face_close: {
    targetState: "talk",
  },
  head_down: {
    targetState: "sit",
    message: "고개가 많이 내려간 것 같아요. 잠깐 목을 펴 볼까요?",
  },
  posture_recovered: {
    targetState: "talk",
    message: "좋아요. 자세가 다시 안정됐어요.",
  },
  drink_completed: {
    targetState: "talk",
    message: "물 마시기 완료! 잘했어요.",
  },
  water_drink: {
    targetState: "talk",
    message: "물 마시기 완료! 잘했어요.",
  },
  character_touch_head: {
    targetState: "talk",
  },
  character_touch_body: {
    targetState: "talk",
  },
  character_touch_legs: {
    targetState: "talk",
  },
  user_returned: {
    targetState: "walk",
    message: "다시 오셨네요. 같이 이어가요.",
    cooldownMs: 2500,
  },
  proactive_speak: {
    targetState: "talk",
    message: "잠깐 조용해졌네요. 괜찮으세요?",
    cooldownMs: 30000,
  },
  voice_input: {
    targetState: "talk",
    cooldownMs: 1000,
  },
  ai_chat_response: {
    targetState: "talk",
    cooldownMs: 1000,
  },
  ai_connection_failed: {
    targetState: "talk",
    message: "AI 연결이 잠깐 불안정해요. 잠시 후 다시 시도해 주세요.",
    cooldownMs: 5000,
  },
  screen_context_detected: {
    targetState: "talk",
    message: "화면에 뭔가 바뀐 것 같아요.",
    cooldownMs: 30000,
  },
  game_detected: {
    targetState: "talk",
    message: "게임 중이신가 봐요. 집중해서 해봐요!",
    cooldownMs: 30000,
  },
  app_detected: {
    targetState: "talk",
    message: "지금 사용하는 앱을 확인했어요.",
    cooldownMs: 30000,
  },
};

const eventDefaults: Record<string, MateEventDefaults> = {
  user_idle: {
    targetState: "sit",
    message: "잠깐 쉬는 시간이 필요해 보여요.",
    cooldownMs: 5000,
  },
  user_returned: {
    targetState: "walk",
    message: "다시 오셨네요. 같이 이어가요.",
    cooldownMs: 2500,
  },
  focus_start: {
    targetState: "focus",
    message: "집중 모드로 조용히 있을게요.",
    cooldownMs: 2000,
  },
  focus_end: {
    targetState: "idle",
    message: "수고했어요!",
    cooldownMs: 2000,
  },
  custom_event: {
    cooldownMs: 1000,
  },
};

const touchZoneMessages: Record<NonNullable<MateEventPayload["zone"]>, string> = {
  head: "헤헤...",
  body: "불렀어?",
  legs: "앗, 간지러워!",
};

const records = new Map<string, MateEventRecord>();
const eventTarget = new EventTarget();

function getEventKey(payload: MateEventPayload) {
  return payload.tag ?? `${payload.source ?? "unknown"}:${payload.eventType}`;
}

function getDefaults(payload: MateEventPayload) {
  if (payload.eventType === "character_touch") {
    return {
      targetState: "talk" as const,
      message: payload.zone ? touchZoneMessages[payload.zone] : touchZoneMessages.body,
      durationMs: 2000,
      cooldownMs: 800,
    };
  }

  const fallbackDefaults = EVENT_FALLBACKS[payload.eventType] ?? eventDefaults[payload.eventType] ?? {};
  const dialogueDefaults = getDialogueEventDefaults(payload.eventType);

  if (!dialogueDefaults) return fallbackDefaults;

  return {
    ...fallbackDefaults,
    targetState: dialogueDefaults.targetState ?? fallbackDefaults.targetState,
    cooldownMs: dialogueDefaults.cooldownMs ?? fallbackDefaults.cooldownMs,
  };
}

function getOrCreateRecord(key: string): MateEventRecord {
  const existing = records.get(key);
  if (existing) return existing;

  const record: MateEventRecord = {
    key,
    count: 0,
    lastAcceptedAt: 0,
    lastEmittedAt: 0,
  };
  records.set(key, record);
  return record;
}

function resolveMessage(
  payload: MateEventPayload,
  defaults: MateEventDefaults,
): { message?: string; dialogue?: DialogueLookupResult } {
  if (payload.message) return { message: payload.message };

  const dialogue = lookupDialogue(payload);
  if (dialogue) {
    return {
      message: dialogue.message,
      dialogue,
    };
  }

  return { message: defaults.message };
}

function createResult(payload: MateEventPayload): MateEventResult {
  const now = Date.now();
  const key = getEventKey(payload);
  const record = getOrCreateRecord(key);

  if (payload.action === "reset") {
    const resetRecord: MateEventRecord = {
      key,
      count: 0,
      lastAcceptedAt: 0,
      lastEmittedAt: now,
    };
    records.set(key, resetRecord);
    return {
      accepted: true,
      reason: "reset",
      payload,
      record: resetRecord,
    };
  }

  const defaults = getDefaults(payload);
  const resolvedMessage = resolveMessage(payload, defaults);
  const cooldownMs = payload.cooldownMs ?? defaults.cooldownMs ?? defaultCooldownMs;

  if (record.lastAcceptedAt > 0 && now - record.lastAcceptedAt < cooldownMs) {
    record.lastEmittedAt = now;
    record.lastPayload = payload;
    return {
      accepted: false,
      reason: "cooldown",
      payload,
      record: { ...record },
      resolvedState: payload.targetState ?? defaults.targetState,
      resolvedMessage: resolvedMessage.message,
      resolvedDurationMs: payload.durationMs ?? defaults.durationMs,
      resolvedDialogue: resolvedMessage.dialogue,
    };
  }

  record.count += 1;
  record.lastAcceptedAt = now;
  record.lastEmittedAt = now;
  record.lastPayload = payload;

  return {
    accepted: true,
    payload,
    record: { ...record },
    resolvedState: payload.targetState ?? defaults.targetState,
    resolvedMessage: resolvedMessage.message,
    resolvedDurationMs: payload.durationMs ?? defaults.durationMs,
    resolvedDialogue: resolvedMessage.dialogue,
  };
}

export function emitMateEvent(payload: MateEventPayload): MateEventResult {
  const result = createResult(payload);
  eventTarget.dispatchEvent(new CustomEvent<MateEventResult>("mate-event", { detail: result }));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<MateEventResult>("desktop-mate-event", { detail: result }));
  }
  return result;
}

export function subscribeMateEvents(listener: (result: MateEventResult) => void) {
  const wrapped = (event: Event) => {
    listener((event as CustomEvent<MateEventResult>).detail);
  };
  eventTarget.addEventListener("mate-event", wrapped);
  return () => eventTarget.removeEventListener("mate-event", wrapped);
}

export function getMateEventRecord(payload: Pick<MateEventPayload, "eventType" | "source" | "tag">) {
  return records.get(getEventKey(payload as MateEventPayload));
}

export function resetMateEvent(payload: Pick<MateEventPayload, "eventType" | "source" | "tag">) {
  return emitMateEvent({ ...payload, action: "reset" });
}

