export type MateState =
  | "idle"
  | "walk"
  | "sit"
  | "kira"
  | "sleepy_no_face"
  | "wake_up"
  | "crawl-wall-left"
  | "crawl-wall-right"
  | "cling-wall"
  | "fall"
  | "landing"
  | "drag"
  | "talk"
  | "focus";

export type MateEventAction = "emit" | "reset";
export type MateEventPriority = "low" | "normal" | "high";
export type MateTouchZone = "head" | "body" | "legs";
export type MateEventScores = {
  anger?: number;
  fatigue?: number;
  focus?: number;
  affection?: number;
};

export type MateEventPayload = {
  eventType: string;
  source?: string;
  tag?: string;
  intensity?: number;
  message?: string;
  targetState?: MateState;
  durationMs?: number;
  cooldownMs?: number;
  action?: MateEventAction;
  zone?: MateTouchZone;
  priority?: MateEventPriority;
  context?: Record<string, unknown>;
  data?: Record<string, unknown>;
  scores?: MateEventScores;
  dialogueCode?: string;
  emotion?: string;
  tone?: string;
  metadata?: Record<string, unknown>;
};

export type MateEventRecord = {
  key: string;
  count: number;
  lastEmittedAt: number;
  lastAcceptedAt: number;
  lastPayload?: MateEventPayload;
};

export type MateEventResult = {
  accepted: boolean;
  reason?: "cooldown" | "reset";
  payload: MateEventPayload;
  record: MateEventRecord;
  resolvedState?: MateState;
  resolvedMessage?: string;
  resolvedDurationMs?: number;
  resolvedDialogue?: {
    dialogueCode: string;
    emotion?: string;
    tone?: string;
    eventCode: string;
    source: "dialogue_db";
  };
};

export type MateMood = MateState;

export type SurfaceType = "floor" | "wall-left" | "wall-right";

export type Surface = {
  id: string;
  type: SurfaceType;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type MateDirection = 1 | -1;

export type MateSnapshot = {
  state: MateState;
  direction: MateDirection;
  surfaceType: SurfaceType;
};

export type ReminderType = "water" | "stretch" | "eye";

export type Tone = "friendly" | "polite" | "playful";

export type RoutineSettings = {
  waterIntervalSec: number;
  stretchIntervalSec: number;
  eyeRestIntervalSec: number;
};

export type UserSettings = {
  characterSize: number;
  angerSizeReactionEnabled: boolean;
  tone: Tone;
  focusMode: boolean;
  routines: RoutineSettings;
};

export type ScheduleItem = {
  id: string;
  title: string;
  time: string;
  reminderBeforeSec: number;
  completed: boolean;
  reminded: boolean;
};

export type RoutineReminder = {
  id: string;
  type?: ReminderType;
  title: string;
  message: string;
  createdAt: number;
};

export type RoutineItem = {
  id: string;
  title: string;
  intervalMinutes: number;
  enabled: boolean;
  nextTriggerAt: string;
  createdAt: string;
  updatedAt: string;
};
