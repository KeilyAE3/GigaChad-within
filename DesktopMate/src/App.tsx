import { FormEvent, KeyboardEvent, PointerEvent, useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { defaultCharacterCode } from "./characters/characterCatalog";
import { DesktopMate } from "./components/DesktopMate";
import { SpeechBubble } from "./components/SpeechBubble";
import {
  applyEventScoreUpdates,
  applyStateScoreUpdates,
  loadCharacterScores,
  saveCharacterScores,
  type CharacterScores,
  type ScoreType,
  type ScoreUpdateCondition,
} from "./engine/characterScoreEngine";
import {
  startOrRefreshState,
  stopState,
  markStateApplied,
  type CharacterTrackedStates,
  type TrackedCharacterState,
  type StateType,
} from "./engine/characterStateTracker";
import { getDialogueDatabaseDiagnostics, normalizeDialogueEventCode, setDialogueDatabaseData } from "./engine/dialogueDatabase";
import { externalMessageToMateEvent } from "./engine/externalMessageAdapter";
import { emitMateEvent } from "./engine/mateEvents";
import { mateWebSocketClient } from "./engine/mateWebSocketClient";
import { useMateEvents } from "./hooks/useMateEvents";
import { useMateController } from "./hooks/useMateController";
import { useMateTts } from "./hooks/useMateTts";
import { PROACTIVE_SPEAK_COOLDOWN_MS, useProactiveSpeak } from "./hooks/useProactiveSpeak";
import {
  clickLines,
  defaultSettings,
  formatSeconds,
  scheduleStorageKey,
  settingsStorageKey,
  shouldNotifySchedule,
  secondsUntilSchedule,
} from "./reminders";
import type {
  MateEventPayload,
  MateSnapshot,
  MateState,
  MateTouchZone,
  RoutineItem,
  RoutineReminder,
  ScheduleItem,
  UserSettings,
} from "./types";

const TOUCH_MOVE_THRESHOLD_PX = 6;
const CHARACTER_SIZE_MIN = 72;
const CHARACTER_SIZE_MAX = 360;
const CHARACTER_SIZE_STEP = 4;
const ANGER_SCALE_START = 60;
const ANGER_SCALE_MAX_SCORE = 100;
const ANGER_SCALE_MAX_MULTIPLIER = 1.5;
const ANGER_SCALE_EMA_ALPHA = 0.2;
const ANGER_SCALE_DEAD_ZONE = 0.01;
const ANGER_SCALE_MIN_HOLD_MS = 2000;
const ANGER_SCALE_UPDATE_INTERVAL_MS = 250;
const MATE_WINDOW_MIN_SIZE = { width: 260, height: 240 };
const MATE_WINDOW_PADDING = { x: 48, y: 190 };
const MATE_WINDOW_EDGE = { right: 24, bottom: 14 };
const JUMP_VISUAL_EVENT_TYPES = new Set(["jump_hand_up", "hands_up_detected", "hands_up", "hand_up", "user_hand_up"]);
const JUMP_VISUAL_DURATION_MS = 1260;
const SCORE_UPDATE_COOLDOWN_MS = 5000;
const STATE_SCORE_UPDATE_CHECK_INTERVAL_MS = 5000;
const ENABLE_EXTERNAL_WS = false;
const EXTERNAL_WS_URL = "ws://127.0.0.1:12393/client-ws";
const ENABLE_BROWSER_TTS = false;
const aiChatDraftStorageKey = "desktopmate:ai-chat:draft";
const aiChatPendingRequestStorageKey = "desktopmate:ai-chat:pending-request-id";
const aiChatPendingRequestCreatedAtStorageKey = "desktopmate:ai-chat:pending-request-created-at";
const AI_CHAT_RESPONSE_TIMEOUT_MS = 15_000;
const aiChatTimeoutMessage = "AI 응답 시간이 초과되었습니다. AiBridge 실행 상태를 확인해 주세요.";
const activeCharacterCodeStorageKey = "desktopmate:active-character-code";
const defaultAiCharacterCode = "bocchi_gotoh";
const routineStorageKey = "desktopmate:routines";
const routineSchedulerIntervalMs = 30_000;
const routineTitleMaxLength = 40;
const routineIntervalMinMinutes = 1;
const routineIntervalMaxMinutes = 10_080;

type SpeechSource = "event" | "routine" | "schedule" | "touch" | "click" | "idle";

type ActiveSpeech = {
  message: string;
  source: SpeechSource;
  priority: number;
};

type DragStart = {
  screenX: number;
  screenY: number;
  startedInFall: boolean;
};

type WebcamLaunchResult = {
  ok: boolean;
  status:
    | "launching"
    | "running"
    | "stopping"
    | "exited"
    | "failed"
    | "already_running"
    | "not_configured"
    | "missing_cwd"
    | "error";
  message: string;
  cwd?: string;
  detectedPath?: string;
  searchedPaths?: string[];
};

type WebcamPreviewCommandResult =
  | {
      ok: true;
      command: "SHOW" | "HIDE";
      message?: string;
    }
  | {
      ok: false;
      error: string;
    };

type DialogueDatabaseLoadResult =
  | {
      ok: true;
      source: "external";
      characterCode: string;
      databaseRoot: string;
      characterDirectory: string;
      searchedPaths: string[];
      rowCounts: Record<string, number>;
      data: unknown;
    }
  | {
      ok: false;
      source?: "fallback";
      characterCode?: string;
      databaseRoot?: string;
      characterDirectory?: string;
      error?: string;
      searchedPaths: string[];
    };

type AiChatRequestInput = {
  requestId: string;
  characterCode: string;
  message: string;
  createdAt: string;
};

type AiChatRequestResult =
  | {
      ok: true;
      requestId: string;
    }
  | {
      ok: false;
      error: string;
    };

type AiChatPanelStatus = "idle" | "sending" | "waiting" | "error";
type SettingsPage = "character" | "routines" | "input" | "ai" | "app";
type RoutineScheduleTab = "routines" | "schedules";

type AvailableCharacter = {
  characterCode: string;
  displayName: string;
  enabled: boolean;
  previewFrame?: string;
  unavailableReason?: string;
};

type DesktopMateConfig = {
  configVersion: number;
  configPath: string;
  selectedCharacterCode: string;
  savedSelectedCharacterCode: string;
  envOverrideActive: boolean;
  availableCharacters: AvailableCharacter[];
};

type SelectCharacterResult =
  | { ok: true; selectedCharacterCode: string; restartMode: "automatic" | "manual"; config: DesktopMateConfig }
  | { ok: false; error: string; characterCode?: string; config?: DesktopMateConfig };

type DialogueDatabasePayload = {
  scoreTypes?: unknown;
  scoreUpdateConditions?: unknown;
  stateTypes?: unknown;
};

type MateWindowCssProperties = CSSProperties & {
  "--mate-size": string;
};

const speechPriorities: Record<SpeechSource, number> = {
  event: 100,
  schedule: 80,
  routine: 70,
  touch: 40,
  click: 30,
  idle: 10,
};

declare global {
  interface Window {
    desktopMate?: {
      startDrag: (point: {
        screenX: number;
        screenY: number;
        mateRect?: { left: number; top: number; width: number; height: number };
      }) => void;
      dragTo: (point: { screenX: number; screenY: number }) => void;
      endDrag: () => void;
      cancelDrag?: () => void;
      openSettings: () => void;
      updateLayout?: (rect: {
        left: number;
        top: number;
        width: number;
        height: number;
        windowSize?: { width: number; height: number };
      }) => void;
      setFocusMode?: (enabled: boolean) => void;
      setInteraction?: (payload: { state: Extract<MateState, "talk">; durationMs: number }) => void;
      holdReaction?: (payload: { durationMs: number }) => void;
      setPresenceMode?: (payload: { mode: "normal" | "user_absent" | "return_wait" | "waking_up" }) => void;
      launchWebcamModule?: () => Promise<WebcamLaunchResult>;
      stopWebcamModule?: () => Promise<WebcamLaunchResult>;
      showWebcamPreview?: () => Promise<WebcamPreviewCommandResult>;
      hideWebcamPreview?: () => Promise<WebcamPreviewCommandResult>;
      loadDialogueDatabase?: (options?: { characterCode?: string }) => Promise<DialogueDatabaseLoadResult>;
      sendAiChatRequest?: (payload: AiChatRequestInput) => Promise<AiChatRequestResult>;
      onWebcamStatus?: (callback: (payload: WebcamLaunchResult) => void) => () => void;
      onSnapshot?: (callback: (snapshot: MateSnapshot) => void) => () => void;
      onMateEvent?: (callback: (payload: MateEventPayload) => void) => () => void;
    };
    desktopMateConfig?: {
      getConfig: () => Promise<DesktopMateConfig>;
      listCharacters: () => Promise<AvailableCharacter[]>;
      selectCharacter: (characterCode: string) => Promise<SelectCharacterResult>;
      restartApp: () => Promise<{ ok: boolean; restartMode?: "automatic" | "manual"; reason?: string }>;
    };
  }
}

const characterPreviewModules = import.meta.glob(
  [
    "./assets/character/bocchi_gotoh/**/*.png",
    "./assets/character/blooky/**/*.png",
  ],
  {
    eager: true,
    import: "default",
  },
) as Record<string, string>;

const characterPreviewSources = Object.fromEntries(
  Object.entries(characterPreviewModules).map(([path, source]) => [path.replace("./assets/character/", ""), source]),
) as Record<string, string>;

function getCharacterPreviewSource(frameName: string | undefined) {
  return (frameName ? characterPreviewSources[frameName] : undefined) ?? characterPreviewSources["bocchi_gotoh/idle/idle.png"] ?? "";
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(key);
    if (!saved) return fallback;
    return JSON.parse(saved) as T;
  } catch {
    return fallback;
  }
}

function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60_000);
}

function clampRoutineIntervalMinutes(value: number) {
  if (!Number.isFinite(value)) return routineIntervalMinMinutes;
  return Math.min(routineIntervalMaxMinutes, Math.max(routineIntervalMinMinutes, Math.round(value)));
}

function createRoutineItem(title: string, intervalMinutes: number, now = new Date()): RoutineItem {
  const createdAt = now.toISOString();
  const normalizedInterval = clampRoutineIntervalMinutes(intervalMinutes);
  return {
    id: crypto.randomUUID(),
    title: title.trim().slice(0, routineTitleMaxLength),
    intervalMinutes: normalizedInterval,
    enabled: true,
    nextTriggerAt: addMinutes(now, normalizedInterval).toISOString(),
    createdAt,
    updatedAt: createdAt,
  };
}

function createDefaultRoutineItems(now = new Date()): RoutineItem[] {
  return [
    createRoutineItem("물 마시기", 50, now),
    createRoutineItem("스트레칭", 120, now),
    createRoutineItem("눈 휴식", 20, now),
  ];
}

function isValidIsoDate(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && Number.isFinite(Date.parse(value));
}

function sanitizeRoutineItem(value: unknown, now = new Date()): RoutineItem | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<RoutineItem>;
  const title = typeof candidate.title === "string" ? candidate.title.trim().slice(0, routineTitleMaxLength) : "";
  if (!title) return null;

  const intervalMinutes = clampRoutineIntervalMinutes(Number(candidate.intervalMinutes));
  const enabled = Boolean(candidate.enabled);
  const createdAt = isValidIsoDate(candidate.createdAt) ? candidate.createdAt : now.toISOString();
  const updatedAt = isValidIsoDate(candidate.updatedAt) ? candidate.updatedAt : createdAt;
  const savedNextTriggerAt = isValidIsoDate(candidate.nextTriggerAt) ? candidate.nextTriggerAt : "";
  const nextTriggerAt = enabled
    ? savedNextTriggerAt || addMinutes(now, intervalMinutes).toISOString()
    : "";

  return {
    id: typeof candidate.id === "string" && candidate.id.trim() ? candidate.id : crypto.randomUUID(),
    title,
    intervalMinutes,
    enabled,
    nextTriggerAt,
    createdAt,
    updatedAt,
  };
}

function loadRoutineItems() {
  try {
    const saved = localStorage.getItem(routineStorageKey);
    if (saved === null) {
      return createDefaultRoutineItems();
    }

    const parsed = JSON.parse(saved) as unknown;
    if (!Array.isArray(parsed)) return createDefaultRoutineItems();

    return parsed
      .map((item) => sanitizeRoutineItem(item))
      .filter((item): item is RoutineItem => item !== null);
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn("[Routine] Failed to load stored routines; using defaults.", error);
    }
    return createDefaultRoutineItems();
  }
}

function formatRoutineInterval(minutes: number) {
  if (minutes < 60) return `${minutes}분마다`;
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  if (restMinutes === 0) return `${hours}시간마다`;
  return `${hours}시간 ${restMinutes}분마다`;
}

function formatRoutineNextTrigger(item: RoutineItem, now: Date) {
  if (!item.enabled) return "비활성화됨";
  const nextDate = new Date(item.nextTriggerAt);
  if (!Number.isFinite(nextDate.getTime())) return "다음 알림 재계산 필요";
  const sameDate =
    nextDate.getFullYear() === now.getFullYear() &&
    nextDate.getMonth() === now.getMonth() &&
    nextDate.getDate() === now.getDate();

  const time = nextDate.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
  if (sameDate) return `다음 알림: ${time}`;
  const date = nextDate.toLocaleDateString("ko-KR", { month: "long", day: "numeric" });
  return `다음 알림: ${date} ${time}`;
}

function buildRoutineReminder(item: RoutineItem): RoutineReminder {
  return {
    id: `${item.id}-${Date.now()}`,
    title: item.title,
    message: `${item.title} 시간이 되었어요.`,
    createdAt: Date.now(),
  };
}

function isScoreType(value: unknown): value is ScoreType {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<ScoreType>;
  return (
    typeof candidate.score_code === "string" &&
    typeof candidate.min_value === "number" &&
    typeof candidate.max_value === "number"
  );
}

function getScoreTypesFromDialogueData(data: unknown): ScoreType[] {
  if (!data || typeof data !== "object") return [];
  const scoreTypes = (data as DialogueDatabasePayload).scoreTypes;
  return Array.isArray(scoreTypes) ? scoreTypes.filter(isScoreType) : [];
}

function isScoreUpdateCondition(value: unknown): value is ScoreUpdateCondition {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<ScoreUpdateCondition>;
  return (
    typeof candidate.update_code === "string" &&
    (typeof candidate.event_code === "string" || candidate.event_code === null) &&
    (typeof candidate.state_code === "string" || candidate.state_code === null) &&
    (typeof candidate.state_time === "number" || candidate.state_time === null) &&
    Array.isArray(candidate.score_updates)
  );
}

function getScoreUpdateConditionsFromDialogueData(data: unknown): ScoreUpdateCondition[] {
  if (!data || typeof data !== "object") return [];
  const scoreUpdateConditions = (data as DialogueDatabasePayload).scoreUpdateConditions;
  return Array.isArray(scoreUpdateConditions) ? scoreUpdateConditions.filter(isScoreUpdateCondition) : [];
}

function isStateType(value: unknown): value is StateType {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<StateType>;
  return typeof candidate.state_code === "string" && typeof candidate.update_time === "number";
}

function getStateTypesFromDialogueData(data: unknown): StateType[] {
  if (!data || typeof data !== "object") return [];
  const stateTypes = (data as DialogueDatabasePayload).stateTypes;
  return Array.isArray(stateTypes) ? stateTypes.filter(isStateType) : [];
}

function getScoreUpdateEventCode(payload: MateEventPayload) {
  if (payload.eventType === "character_touch" && payload.zone) {
    return `character_touch_${payload.zone}`;
  }

  return normalizeDialogueEventCode(payload.eventType) ?? payload.eventType;
}

function getTrackedStateChange(eventCode: string) {
  if (eventCode === "sleepy_no_face") return { action: "start" as const, stateCode: "long_user_absence" };
  if (eventCode === "user_returned") return { action: "stop" as const, stateCode: "long_user_absence" };
  if (eventCode === "angry_turtle_neck" || eventCode === "head_down") {
    return { action: "start" as const, stateCode: "long_bad_posture" };
  }
  if (eventCode === "posture_recovered") return { action: "stop" as const, stateCode: "long_bad_posture" };
  if (eventCode === "focus_low_motion") return { action: "start" as const, stateCode: "long_focus" };
  return undefined;
}

function isValidStateIntervalSeconds(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function getStateTypeByCode(stateTypes: StateType[], stateCode: string) {
  return stateTypes.find((stateType) => stateType.state_code === stateCode);
}

function getStateUpdateIntervalMs(condition: ScoreUpdateCondition, stateType: StateType | undefined) {
  if (isValidStateIntervalSeconds(condition.state_time)) return condition.state_time * 1000;
  if (isValidStateIntervalSeconds(stateType?.update_time)) return stateType.update_time * 1000;
  return null;
}

function isStateUpdateConditionForState(condition: ScoreUpdateCondition, stateCode: string) {
  return condition.event_code === null && condition.state_code === stateCode;
}

function isStateUpdateDue(state: TrackedCharacterState, intervalMs: number, now: number) {
  const baseTime = state.lastAppliedAt ?? state.startedAt;
  return typeof baseTime === "number" && Number.isFinite(baseTime) && baseTime + intervalMs <= now;
}

function loadSettings(): UserSettings {
  const saved = readJson<Partial<UserSettings>>(settingsStorageKey, defaultSettings);
  const nextSettings = {
    ...defaultSettings,
    ...saved,
    routines: {
      ...defaultSettings.routines,
      ...saved.routines,
    },
  };
  return {
    ...nextSettings,
    characterSize: clampCharacterSize(nextSettings.characterSize),
    angerSizeReactionEnabled:
      typeof nextSettings.angerSizeReactionEnabled === "boolean"
        ? nextSettings.angerSizeReactionEnabled
        : defaultSettings.angerSizeReactionEnabled,
  };
}

function getMateLayoutRect(element: HTMLButtonElement) {
  return {
    left: element.offsetLeft,
    top: element.offsetTop,
    width: element.offsetWidth,
    height: element.offsetHeight,
  };
}

function getMateWindowSize(characterSize: number) {
  return {
    width: Math.max(MATE_WINDOW_MIN_SIZE.width, Math.ceil(characterSize + MATE_WINDOW_PADDING.x)),
    height: Math.max(MATE_WINDOW_MIN_SIZE.height, Math.ceil(characterSize + MATE_WINDOW_PADDING.y)),
  };
}

function getStableMateLayout(characterSize: number) {
  const windowSize = getMateWindowSize(characterSize);
  return {
    left: Math.max(0, windowSize.width - MATE_WINDOW_EDGE.right - characterSize),
    top: Math.max(0, windowSize.height - MATE_WINDOW_EDGE.bottom - characterSize),
    width: characterSize,
    height: characterSize,
    windowSize,
  };
}

function clampRatio(value: number) {
  return Math.min(1, Math.max(0, value));
}

function clampCharacterSize(value: number) {
  if (!Number.isFinite(value)) return defaultSettings.characterSize;
  return Math.min(CHARACTER_SIZE_MAX, Math.max(CHARACTER_SIZE_MIN, Math.round(value)));
}

function clampAngerScore(value: number) {
  if (!Number.isFinite(value)) return ANGER_SCALE_START;
  return Math.min(ANGER_SCALE_MAX_SCORE, Math.max(0, value));
}

function getScoreValue(scores: CharacterScores, scoreCode: string, fallback: number) {
  const value = scores[scoreCode];
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function calculateAngerScale(smoothedAnger: number): number {
  const normalized = Math.max(
    0,
    Math.min(1, (smoothedAnger - ANGER_SCALE_START) / (ANGER_SCALE_MAX_SCORE - ANGER_SCALE_START)),
  );

  return 1 + normalized * (ANGER_SCALE_MAX_MULTIPLIER - 1);
}

function useAngerSizeScale(angerScore: number, enabled: boolean) {
  const normalizedAnger = clampAngerScore(angerScore);
  const initialScale = enabled ? calculateAngerScale(normalizedAnger) : 1;
  const [appliedScale, setAppliedScale] = useState(initialScale);
  const angerRef = useRef(normalizedAnger);
  const smoothedAngerRef = useRef(normalizedAnger);
  const appliedScaleRef = useRef(initialScale);
  const lastScaleChangedAtRef = useRef(0);

  useEffect(() => {
    angerRef.current = normalizedAnger;
  }, [normalizedAnger]);

  useEffect(() => {
    if (!enabled) {
      smoothedAngerRef.current = angerRef.current;
      appliedScaleRef.current = 1;
      lastScaleChangedAtRef.current = 0;
      setAppliedScale(1);
      return undefined;
    }

    const timer = window.setInterval(() => {
      const nextSmoothedAnger =
        smoothedAngerRef.current * (1 - ANGER_SCALE_EMA_ALPHA) + angerRef.current * ANGER_SCALE_EMA_ALPHA;
      smoothedAngerRef.current = nextSmoothedAnger;

      const nextScale = calculateAngerScale(nextSmoothedAnger);
      const currentScale = appliedScaleRef.current;
      if (Math.abs(nextScale - currentScale) < ANGER_SCALE_DEAD_ZONE) return;

      const now = Date.now();
      if (lastScaleChangedAtRef.current > 0 && now - lastScaleChangedAtRef.current < ANGER_SCALE_MIN_HOLD_MS) return;

      appliedScaleRef.current = nextScale;
      lastScaleChangedAtRef.current = now;
      setAppliedScale(nextScale);
    }, ANGER_SCALE_UPDATE_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [enabled]);

  return appliedScale;
}

function getTouchZone(clickRatioY: number): MateTouchZone {
  if (clickRatioY < 0.35) return "head";
  if (clickRatioY < 0.75) return "body";
  return "legs";
}

function getTouchMessage(zone: MateTouchZone) {
  if (zone === "head") return "으헤...";
  if (zone === "body") return "깜짝이야!";
  return "앗, 간지러워!";
}

function createRequestId() {
  return crypto.randomUUID?.() ?? `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readStorageString(key: string) {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function writeStorageString(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Keep the chat UI usable even if storage is unavailable.
  }
}

function readStorageNumber(key: string) {
  const value = readStorageString(key);
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function clearStoredAiPendingRequest() {
  writeStorageString(aiChatPendingRequestStorageKey, "");
  writeStorageString(aiChatPendingRequestCreatedAtStorageKey, "");
}

function readStoredAiPendingRequest() {
  const requestId = readStorageString(aiChatPendingRequestStorageKey);
  if (!requestId) return null;

  const createdAtMs = readStorageNumber(aiChatPendingRequestCreatedAtStorageKey);
  if (!createdAtMs) {
    clearStoredAiPendingRequest();
    return null;
  }

  const elapsedMs = Date.now() - createdAtMs;
  if (elapsedMs >= AI_CHAT_RESPONSE_TIMEOUT_MS) {
    clearStoredAiPendingRequest();
    return null;
  }

  return {
    requestId,
    createdAtMs,
    remainingMs: Math.max(0, AI_CHAT_RESPONSE_TIMEOUT_MS - elapsedMs),
  };
}

function getRequestIdFromPayload(payload: MateEventPayload) {
  return typeof payload.context?.requestId === "string" ? payload.context.requestId : null;
}

function getAiConnectionFailureMessage(payload: MateEventPayload) {
  const reason = typeof payload.context?.reason === "string" ? payload.context.reason : "";
  return reason ? `AI 응답 생성에 실패했습니다. (${reason})` : "AI 응답 생성에 실패했습니다.";
}

function readActiveCharacterCode() {
  return readStorageString(activeCharacterCodeStorageKey) || defaultAiCharacterCode;
}

function writeActiveCharacterCode(characterCode: string) {
  writeStorageString(activeCharacterCodeStorageKey, characterCode || defaultAiCharacterCode);
}

function useActiveCharacterCode() {
  const [activeCharacterCode, setActiveCharacterCode] = useState(readActiveCharacterCode);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === activeCharacterCodeStorageKey) {
        setActiveCharacterCode(event.newValue || defaultAiCharacterCode);
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  return activeCharacterCode;
}

function useAiChatController(characterCode: string) {
  const characterCodeRef = useRef(characterCode || defaultAiCharacterCode);
  const [initialPending] = useState(() => readStoredAiPendingRequest());
  const [aiInput, setAiInputState] = useState(() => readStorageString(aiChatDraftStorageKey));
  const [pendingRequestId, setPendingRequestIdState] = useState<string | null>(initialPending?.requestId ?? null);
  const [aiStatus, setAiStatus] = useState<AiChatPanelStatus>(() =>
    initialPending ? "waiting" : "idle",
  );
  const [aiStatusText, setAiStatusText] = useState(() =>
    initialPending ? "응답을 기다리는 중..." : "",
  );
  const pendingRequestIdRef = useRef<string | null>(pendingRequestId);
  const pendingRequestCreatedAtRef = useRef<number | null>(initialPending?.createdAtMs ?? null);
  const responseTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    characterCodeRef.current = characterCode || defaultAiCharacterCode;
  }, [characterCode]);

  const setAiInput = useCallback((value: string) => {
    setAiInputState(value);
    writeStorageString(aiChatDraftStorageKey, value);
  }, []);

  const clearResponseTimeout = useCallback(() => {
    if (responseTimeoutRef.current !== null) {
      window.clearTimeout(responseTimeoutRef.current);
      responseTimeoutRef.current = null;
    }
  }, []);

  const setPendingRequest = useCallback((requestId: string | null, createdAtMs?: number) => {
    pendingRequestIdRef.current = requestId;
    setPendingRequestIdState(requestId);
    if (requestId) {
      const nextCreatedAtMs = createdAtMs ?? Date.now();
      pendingRequestCreatedAtRef.current = nextCreatedAtMs;
      writeStorageString(aiChatPendingRequestCreatedAtStorageKey, String(nextCreatedAtMs));
      writeStorageString(aiChatPendingRequestStorageKey, requestId);
    } else {
      pendingRequestCreatedAtRef.current = null;
      clearStoredAiPendingRequest();
    }
  }, []);

  const scheduleResponseTimeout = useCallback(
    (requestId: string, delayMs = AI_CHAT_RESPONSE_TIMEOUT_MS) => {
      clearResponseTimeout();
      responseTimeoutRef.current = window.setTimeout(() => {
        if (pendingRequestIdRef.current !== requestId) return;
        console.warn("[AI Chat] response timeout", { requestId });
        setPendingRequest(null);
        setAiStatus("error");
        setAiStatusText(aiChatTimeoutMessage);
      }, Math.max(0, delayMs));
    },
    [clearResponseTimeout, setPendingRequest],
  );

  useEffect(() => {
    pendingRequestIdRef.current = pendingRequestId;
  }, [pendingRequestId]);

  useEffect(() => {
    if (initialPending?.requestId) {
      scheduleResponseTimeout(initialPending.requestId, initialPending.remainingMs);
    }
    return clearResponseTimeout;
  }, [clearResponseTimeout, initialPending, scheduleResponseTimeout]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === aiChatDraftStorageKey) {
        setAiInputState(event.newValue ?? "");
      }
      if (event.key === aiChatPendingRequestStorageKey) {
        const nextPending = event.newValue || null;
        pendingRequestIdRef.current = nextPending;
        setPendingRequestIdState(nextPending);
        if (nextPending) {
          const createdAtMs = readStorageNumber(aiChatPendingRequestCreatedAtStorageKey);
          if (!createdAtMs) {
            clearStoredAiPendingRequest();
            clearResponseTimeout();
            return;
          }
          const elapsedMs = Date.now() - createdAtMs;
          if (elapsedMs >= AI_CHAT_RESPONSE_TIMEOUT_MS) {
            clearStoredAiPendingRequest();
            clearResponseTimeout();
            return;
          }
          pendingRequestCreatedAtRef.current = createdAtMs;
          scheduleResponseTimeout(nextPending, AI_CHAT_RESPONSE_TIMEOUT_MS - elapsedMs);
          setAiStatus("waiting");
          setAiStatusText("응답을 기다리는 중...");
        } else if (aiStatus !== "error") {
          clearResponseTimeout();
          pendingRequestCreatedAtRef.current = null;
          setAiStatus("idle");
          setAiStatusText("");
        }
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [aiStatus, clearResponseTimeout, scheduleResponseTimeout]);

  const handleMateEvent = useCallback(
    (payload: MateEventPayload) => {
      const isAiResponseEvent = payload.eventType === "ai_chat_response" || payload.eventType === "ai_connection_failed";
      const requestId = getRequestIdFromPayload(payload);
      if (isAiResponseEvent && !requestId) {
        console.warn("[AI Chat] response event ignored because requestId is missing.", {
          eventType: payload.eventType,
          source: payload.source,
        });
        return;
      }
      if (!requestId || requestId !== pendingRequestIdRef.current) return;
      clearResponseTimeout();
      setPendingRequest(null);
      if (payload.eventType === "ai_connection_failed") {
        setAiStatus("error");
        setAiStatusText(getAiConnectionFailureMessage(payload));
      } else {
        setAiStatus("idle");
        setAiStatusText("응답을 받았어요.");
      }
    },
    [clearResponseTimeout, setPendingRequest],
  );

  useEffect(() => {
    return window.desktopMate?.onMateEvent?.(handleMateEvent);
  }, [handleMateEvent]);

  const submit = useCallback(async () => {
    const message = aiInput.trim();
    if (!message) {
      setAiStatus("error");
      setAiStatusText("메시지를 입력해 주세요.");
      return;
    }
    if (message.length > 1000) {
      setAiStatus("error");
      setAiStatusText("메시지는 1000자 이하로 입력해 주세요.");
      return;
    }
    if (pendingRequestIdRef.current || aiStatus === "sending" || aiStatus === "waiting") return;

    const requestId = createRequestId();
    setAiStatus("sending");
    setAiStatusText("요청을 보내는 중...");

    try {
      const result = await window.desktopMate?.sendAiChatRequest?.({
        requestId,
        characterCode: characterCodeRef.current,
        message,
        createdAt: new Date().toISOString(),
      });

      if (!result?.ok) {
        setAiStatus("error");
        setAiStatusText("AI 요청을 저장하지 못했습니다.");
        return;
      }

      const createdAtMs = Date.now();
      setPendingRequest(requestId, createdAtMs);
      scheduleResponseTimeout(requestId);
      setAiInput("");
      setAiStatus("waiting");
      setAiStatusText("응답을 기다리는 중...");
    } catch (error) {
      setAiStatus("error");
      setAiStatusText(error instanceof Error ? error.message : "요청 전송에 실패했어요.");
    }
  }, [aiInput, aiStatus, scheduleResponseTimeout, setAiInput, setPendingRequest]);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.nativeEvent.isComposing) return;
      if (event.key !== "Enter" || event.shiftKey) return;
      event.preventDefault();
      void submit();
    },
    [submit],
  );

  return {
    aiInput,
    aiStatus,
    aiStatusText,
    handleKeyDown,
    isPending: Boolean(pendingRequestId),
    pendingRequestId,
    setAiInput,
    submit,
  };
}

function showRoutineNotification(reminder: RoutineReminder) {
  if (!("Notification" in window)) return;

  const show = () => {
    new Notification(reminder.title, {
      body: reminder.message,
      silent: false,
    });
  };

  if (Notification.permission === "granted") {
    show();
    return;
  }

  if (Notification.permission === "default") {
    Notification.requestPermission().then((permission) => {
      if (permission === "granted") show();
    });
  }
}

function useStoredSettings() {
  const [settings, setSettings] = useState<UserSettings>(loadSettings);

  useEffect(() => {
    localStorage.setItem(settingsStorageKey, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === settingsStorageKey) setSettings(loadSettings());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  return [settings, setSettings] as const;
}

function useStoredSchedules() {
  const [scheduleItems, setScheduleItems] = useState<ScheduleItem[]>(() =>
    readJson<ScheduleItem[]>(scheduleStorageKey, []),
  );

  useEffect(() => {
    localStorage.setItem(scheduleStorageKey, JSON.stringify(scheduleItems));
  }, [scheduleItems]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === scheduleStorageKey) {
        setScheduleItems(readJson<ScheduleItem[]>(scheduleStorageKey, []));
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  return [scheduleItems, setScheduleItems] as const;
}

function useStoredRoutines() {
  const [routineItems, setRoutineItems] = useState<RoutineItem[]>(loadRoutineItems);

  useEffect(() => {
    localStorage.setItem(routineStorageKey, JSON.stringify(routineItems));
  }, [routineItems]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === routineStorageKey) {
        setRoutineItems(loadRoutineItems());
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  return [routineItems, setRoutineItems] as const;
}

export function App() {
  const params = new URLSearchParams(window.location.search);
  return params.get("window") === "settings" ? <SettingsWindow /> : <MateWindow />;
}

function MateWindow() {
  const [settings] = useStoredSettings();
  const [, setScheduleItems] = useStoredSchedules();
  const [routineItems, setRoutineItems] = useStoredRoutines();
  const activeCharacterCode = useActiveCharacterCode();
  const mateController = useMateController(settings.focusMode);
  const { cancelDrag, drag, handlePresenceEvent, holdReaction, setState, snapshot, talk } = mateController;
  const [visualEvent, setVisualEvent] = useState<string | null>(null);
  const [selectedCharacterCode, setSelectedCharacterCode] = useState(defaultCharacterCode);
  const [characterScores, setCharacterScores] = useState<CharacterScores>({});
  const [trackedStates, setTrackedStates] = useState<CharacterTrackedStates>({});
  const angerScore = getScoreValue(characterScores, "anger", 50);
  const angerSizeScale = useAngerSizeScale(angerScore, settings.angerSizeReactionEnabled);
  const renderedMateSize = settings.characterSize * angerSizeScale;
  useAiChatController(activeCharacterCode);
  const [activeSpeech, setActiveSpeech] = useState<ActiveSpeech | null>({
    message: "오늘도 같이 있어요.",
    source: "idle",
    priority: speechPriorities.idle,
  });
  const [toast, setToast] = useState("");
  const dragStartRef = useRef<DragStart | null>(null);
  const didDragRef = useRef(false);
  const suppressClickRef = useRef(false);
  const activeSpeechRef = useRef<ActiveSpeech | null>(activeSpeech);
  const speechTimerRef = useRef<number | null>(null);
  const visualEventTimerRef = useRef<number | null>(null);
  const routineItemsRef = useRef<RoutineItem[]>(routineItems);
  const characterScoresRef = useRef<CharacterScores>(characterScores);
  const scoreRuntimeRef = useRef<{
    characterCode: string;
    scoreTypes: ScoreType[];
    scoreUpdateConditions: ScoreUpdateCondition[];
    stateTypes: StateType[];
  } | null>(null);
  const scoreUpdateAppliedAtRef = useRef(new Map<string, number>());
  const trackedStatesRef = useRef<CharacterTrackedStates>(trackedStates);
  const [lastActivityAt, setLastActivityAt] = useState(() => Date.now());

  const markActivity = useCallback(() => {
    setLastActivityAt(Date.now());
  }, []);

  useEffect(() => {
    routineItemsRef.current = routineItems;
  }, [routineItems]);

  useEffect(() => {
    characterScoresRef.current = characterScores;
  }, [characterScores]);

  useEffect(() => {
    trackedStatesRef.current = trackedStates;
  }, [trackedStates]);

  const updateTrackedStatesForPayload = useCallback((payload: MateEventPayload) => {
    const scoreRuntime = scoreRuntimeRef.current;
    if (!scoreRuntime) return;

    const eventCode = getScoreUpdateEventCode(payload);
    const stateChange = getTrackedStateChange(eventCode);
    if (!stateChange) return;
    if (!getStateTypeByCode(scoreRuntime.stateTypes, stateChange.stateCode)) {
      if (import.meta.env.DEV) {
        console.info("[CharacterStates] Missing state type; ignoring tracked state update.", {
          characterCode: scoreRuntime.characterCode,
          stateCode: stateChange.stateCode,
          eventCode,
        });
      }
      return;
    }

    const nextStates =
      stateChange.action === "start"
        ? startOrRefreshState(trackedStatesRef.current, scoreRuntime.characterCode, stateChange.stateCode)
        : stopState(trackedStatesRef.current, scoreRuntime.characterCode, stateChange.stateCode);

    if (nextStates === trackedStatesRef.current) return;
    trackedStatesRef.current = nextStates;
    setTrackedStates(nextStates);
  }, []);

  const applyScoreUpdatesForPayload = useCallback((payload: MateEventPayload) => {
    const scoreRuntime = scoreRuntimeRef.current;
    if (!scoreRuntime) return;

    const eventCode = getScoreUpdateEventCode(payload);
    const cooldownKey = `${scoreRuntime.characterCode}:${eventCode}`;
    const now = Date.now();
    const lastAppliedAt = scoreUpdateAppliedAtRef.current.get(cooldownKey) ?? 0;
    if (now - lastAppliedAt < SCORE_UPDATE_COOLDOWN_MS) return;

    const nextScores = applyEventScoreUpdates({
      eventCode,
      currentScores: characterScoresRef.current,
      scoreTypes: scoreRuntime.scoreTypes,
      scoreUpdateConditions: scoreRuntime.scoreUpdateConditions,
    });

    if (nextScores === characterScoresRef.current) return;

    scoreUpdateAppliedAtRef.current.set(cooldownKey, now);
    characterScoresRef.current = nextScores;
    setCharacterScores(nextScores);
    saveCharacterScores(scoreRuntime.characterCode, nextScores);
  }, []);

  const emitAndApplyScoreUpdates = useCallback(
    (payload: MateEventPayload) => {
      if (settings.focusMode) return undefined;

      const payloadWithCurrentScores = {
        ...payload,
        scores: characterScoresRef.current,
      };
      const result = emitMateEvent(payloadWithCurrentScores);
      if (result.accepted) {
        updateTrackedStatesForPayload(payload);
        applyScoreUpdatesForPayload(payload);
      }
      return result;
    },
    [applyScoreUpdatesForPayload, settings.focusMode, updateTrackedStatesForPayload],
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      const scoreRuntime = scoreRuntimeRef.current;
      if (!scoreRuntime) return;

      const now = Date.now();
      const { characterCode, scoreTypes, scoreUpdateConditions, stateTypes } = scoreRuntime;
      const characterStates = trackedStatesRef.current[characterCode];
      if (!characterStates) return;

      let nextScores = characterScoresRef.current;
      let nextTrackedStates = trackedStatesRef.current;
      let didApplyScoreUpdate = false;
      let didUpdateTrackedStates = false;

      for (const [stateCode, state] of Object.entries(characterStates)) {
        const stateType = getStateTypeByCode(stateTypes, stateCode);
        if (!stateType) {
          if (import.meta.env.DEV) {
            console.info("[CharacterStates] Missing state type; skipping state score update.", { characterCode, stateCode });
          }
          continue;
        }

        const dueConditions = scoreUpdateConditions.filter((condition) => {
          if (!isStateUpdateConditionForState(condition, stateCode)) return false;

          const intervalMs = getStateUpdateIntervalMs(condition, stateType);
          if (intervalMs === null) return false;
          return isStateUpdateDue(state, intervalMs, now);
        });

        if (dueConditions.length === 0) continue;

        const updatedScores = applyStateScoreUpdates({
          stateCode,
          currentScores: nextScores,
          scoreTypes,
          scoreUpdateConditions: dueConditions,
        });

        if (updatedScores === nextScores) continue;

        nextScores = updatedScores;
        didApplyScoreUpdate = true;
        const markedStates = markStateApplied(nextTrackedStates, characterCode, stateCode, now);
        if (markedStates !== nextTrackedStates) {
          nextTrackedStates = markedStates;
          didUpdateTrackedStates = true;
        }
      }

      if (didApplyScoreUpdate) {
        characterScoresRef.current = nextScores;
        setCharacterScores(nextScores);
        saveCharacterScores(characterCode, nextScores);
      }

      if (didUpdateTrackedStates) {
        trackedStatesRef.current = nextTrackedStates;
        setTrackedStates(nextTrackedStates);
      }
    }, STATE_SCORE_UPDATE_CHECK_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, []);

  const say = useCallback(
    (message: string, source: SpeechSource = "click") => {
      if (source !== "idle") markActivity();
      if (settings.focusMode) {
        setToast(message);
        return;
      }
      const nextPriority = speechPriorities[source];
      if (activeSpeechRef.current && activeSpeechRef.current.priority > nextPriority) return;

      if (speechTimerRef.current !== null) {
        window.clearTimeout(speechTimerRef.current);
      }

      const nextSpeech = {
        message,
        source,
        priority: nextPriority,
      };
      activeSpeechRef.current = nextSpeech;
      setActiveSpeech(nextSpeech);
      talk(1600);
      speechTimerRef.current = window.setTimeout(() => {
        activeSpeechRef.current = null;
        setActiveSpeech(null);
        speechTimerRef.current = null;
      }, 5200);
    },
    [markActivity, settings.focusMode, talk],
  );

  const showVisualEvent = useCallback((eventType: string, durationMs = 2200) => {
    if (settings.focusMode) return;

    if (visualEventTimerRef.current !== null) {
      window.clearTimeout(visualEventTimerRef.current);
    }
    const visualDurationMs = JUMP_VISUAL_EVENT_TYPES.has(eventType) ? JUMP_VISUAL_DURATION_MS : durationMs;
    holdReaction(visualDurationMs);
    setVisualEvent(eventType);
    visualEventTimerRef.current = window.setTimeout(() => {
      setVisualEvent(null);
      visualEventTimerRef.current = null;
    }, visualDurationMs);
  }, [holdReaction, settings.focusMode]);

  const clearEventPresentation = useCallback(() => {
    if (speechTimerRef.current !== null) {
      window.clearTimeout(speechTimerRef.current);
      speechTimerRef.current = null;
    }
    if (visualEventTimerRef.current !== null) {
      window.clearTimeout(visualEventTimerRef.current);
      visualEventTimerRef.current = null;
    }
    activeSpeechRef.current = null;
    setActiveSpeech(null);
    setVisualEvent(null);
    setToast("");
  }, []);

  useEffect(() => {
    return () => {
      if (speechTimerRef.current !== null) {
        window.clearTimeout(speechTimerRef.current);
      }
      if (visualEventTimerRef.current !== null) {
        window.clearTimeout(visualEventTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!settings.focusMode) return;
    clearEventPresentation();
  }, [clearEventPresentation, settings.focusMode]);

  useEffect(() => {
    if (!activeSpeech || activeSpeech.source !== "idle" || speechTimerRef.current !== null) return;
    const timer = window.setTimeout(() => {
      if (activeSpeechRef.current?.source === "idle") {
        activeSpeechRef.current = null;
        setActiveSpeech(null);
      }
    }, 5200);
    return () => window.clearTimeout(timer);
  }, [activeSpeech]);

  useMateEvents({
    handlePresenceEvent,
    say,
    setMateState: setState,
    setVisualEvent: showVisualEvent,
  });

  useEffect(() => {
    let disposed = false;
    window.desktopMateConfig?.getConfig?.()
      .then((config) => {
        if (!disposed) setSelectedCharacterCode(config.selectedCharacterCode);
      })
      .catch((error) => {
        console.warn("[DesktopMateConfig] Failed to load renderer config.", error);
      });

    window.desktopMate?.loadDialogueDatabase?.()
      .then((result) => {
        if (disposed) return;
        if (result.ok && setDialogueDatabaseData(result.data, result.source, { characterCode: result.characterCode })) {
          setSelectedCharacterCode(result.characterCode);
          const scoreTypes = getScoreTypesFromDialogueData(result.data);
          const scoreUpdateConditions = getScoreUpdateConditionsFromDialogueData(result.data);
          const stateTypes = getStateTypesFromDialogueData(result.data);
          const scores = loadCharacterScores(result.characterCode, scoreTypes);
          writeActiveCharacterCode(result.characterCode);
          scoreRuntimeRef.current = {
            characterCode: result.characterCode,
            scoreTypes,
            scoreUpdateConditions,
            stateTypes,
          };
          characterScoresRef.current = scores;
          setCharacterScores(scores);
          console.info("[DialogueDatabase] Loaded external dialogue DB.", {
            characterCode: result.characterCode,
            databaseRoot: result.databaseRoot,
            characterDirectory: result.characterDirectory,
            rowCounts: result.rowCounts,
            diagnostics: getDialogueDatabaseDiagnostics(),
          });
          console.info("[CharacterScores] Loaded character scores.", {
            characterCode: result.characterCode,
            scoreCount: Object.keys(scores).length,
            scoreUpdateConditionCount: scoreUpdateConditions.length,
            stateTypeCount: stateTypes.length,
          });
          return;
        }
        scoreRuntimeRef.current = null;
        writeActiveCharacterCode(defaultAiCharacterCode);
        characterScoresRef.current = {};
        trackedStatesRef.current = {};
        setCharacterScores({});
        setTrackedStates({});
        console.warn("[DialogueDatabase] Using code fallback dialogue DB.", result);
      })
      .catch((error) => {
        if (!disposed) {
          scoreRuntimeRef.current = null;
          writeActiveCharacterCode(defaultAiCharacterCode);
          characterScoresRef.current = {};
          trackedStatesRef.current = {};
          setCharacterScores({});
          setTrackedStates({});
          console.warn("[DialogueDatabase] Failed to load runtime dialogue DB. Using code fallback.", error);
        }
      });

    return () => {
      disposed = true;
    };
  }, []);

  useEffect(() => {
    return window.desktopMate?.onMateEvent?.((payload) => {
      markActivity();
      emitAndApplyScoreUpdates(payload);
    });
  }, [emitAndApplyScoreUpdates, markActivity]);

  useEffect(() => {
    if (!ENABLE_EXTERNAL_WS) return;

    const unsubscribe = mateWebSocketClient.subscribe((message) => {
      const payload = externalMessageToMateEvent(message);
      if (!payload) return;

      markActivity();
      emitAndApplyScoreUpdates(payload);
    });

    mateWebSocketClient.connect(EXTERNAL_WS_URL);

    return () => {
      unsubscribe();
      mateWebSocketClient.disconnect();
    };
  }, [emitAndApplyScoreUpdates, markActivity]);

  useProactiveSpeak({
    enabled: !settings.focusMode,
    hasActiveSpeech: Boolean(activeSpeech),
    lastActivityAt,
    mateState: snapshot.state,
    onProactiveSpeak: () => {
      markActivity();
      emitAndApplyScoreUpdates({
        eventType: "proactive_speak",
        source: "desktopmate",
        targetState: "talk",
        cooldownMs: PROACTIVE_SPEAK_COOLDOWN_MS,
      });
    },
  });

  useMateTts({
    enabled: ENABLE_BROWSER_TTS,
    text: activeSpeech?.message,
    lang: "ko-KR",
    rate: 1,
    pitch: 1,
    volume: 1,
  });

  useEffect(() => {
    const checkRoutines = () => {
      const currentItems = routineItemsRef.current;
      if (currentItems.length === 0) return;

      const nowMs = Date.now();
      const now = new Date(nowMs);
      const updatedAt = now.toISOString();
      const dueReminders: RoutineReminder[] = [];
      let didUpdate = false;
      const nextItems = currentItems.map((item) => {
        if (!item.enabled) return item;

        const nextTriggerTime = Date.parse(item.nextTriggerAt);
        const repairedNextTriggerAt = addMinutes(now, item.intervalMinutes).toISOString();
        if (!Number.isFinite(nextTriggerTime)) {
          didUpdate = true;
          return {
            ...item,
            nextTriggerAt: repairedNextTriggerAt,
            updatedAt,
          };
        }

        if (nextTriggerTime > nowMs) return item;

        didUpdate = true;
        dueReminders.push(buildRoutineReminder(item));
        return {
          ...item,
          nextTriggerAt: repairedNextTriggerAt,
          updatedAt,
        };
      });

      if (didUpdate) {
        routineItemsRef.current = nextItems;
        setRoutineItems(nextItems);
      }

      if (dueReminders.length > 0) {
        markActivity();
        if (!settings.focusMode) {
          dueReminders.forEach((reminder) => showRoutineNotification(reminder));
        }
      }
    };

    checkRoutines();
    const timer = window.setInterval(checkRoutines, routineSchedulerIntervalMs);

    return () => window.clearInterval(timer);
  }, [markActivity, setRoutineItems, settings.focusMode]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date();
      setScheduleItems((items) =>
        items.map((item) => {
          if (item.completed || item.reminded || !shouldNotifySchedule(item.time, item.reminderBeforeSec, now)) {
            return item;
          }
          const secondsLeft = secondsUntilSchedule(item.time, now);
          markActivity();
          say(`${item.title} 일정이 ${formatSeconds(secondsLeft)} 후 시작해요.`, "schedule");
          return { ...item, reminded: true };
        }),
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [markActivity, say, setScheduleItems]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    window.desktopMate?.updateLayout?.(getStableMateLayout(renderedMateSize));
  }, [renderedMateSize]);

  function handleMateClick() {
    if (suppressClickRef.current || snapshot.state === "drag") {
      suppressClickRef.current = false;
      return;
    }
    const lines = clickLines[settings.tone];
    markActivity();
    say(lines[Math.floor(Math.random() * lines.length)], "click");
  }

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    markActivity();
    setVisualEvent(null);
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStartRef.current = {
      screenX: event.screenX,
      screenY: event.screenY,
      startedInFall: snapshot.state === "fall",
    };
    didDragRef.current = false;
    suppressClickRef.current = false;
    const rect = getMateLayoutRect(event.currentTarget);
    drag(true);
    window.desktopMate?.startDrag({
      screenX: event.screenX,
      screenY: event.screenY,
      mateRect: {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      },
    });
  }

  function handlePointerMove(event: PointerEvent<HTMLButtonElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const start = dragStartRef.current;
    if (start) {
      const distance = Math.hypot(event.screenX - start.screenX, event.screenY - start.screenY);
      if (distance > TOUCH_MOVE_THRESHOLD_PX) didDragRef.current = true;
    }
    window.desktopMate?.dragTo({ screenX: event.screenX, screenY: event.screenY });
  }

  function handlePointerUp(event: PointerEvent<HTMLButtonElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const start = dragStartRef.current;
    const distance = start ? Math.hypot(event.screenX - start.screenX, event.screenY - start.screenY) : Infinity;
    const wasDragged = didDragRef.current || distance > TOUCH_MOVE_THRESHOLD_PX;
    const isShortClick = start && !wasDragged;
    let touchPayload: MateEventPayload | null = null;

    if (isShortClick && !start.startedInFall) {
      const mateRect = event.currentTarget.getBoundingClientRect();
      if (mateRect.width > 0 && mateRect.height > 0) {
        const clickRatioX = clampRatio((event.clientX - mateRect.left) / mateRect.width);
        const clickRatioY = clampRatio((event.clientY - mateRect.top) / mateRect.height);
        const zone = getTouchZone(clickRatioY);

        touchPayload = {
          eventType: "character_touch",
          source: "ui",
          zone,
          message: getTouchMessage(zone),
          targetState: "talk",
          durationMs: 2000,
          cooldownMs: 800,
          priority: "low",
          data: {
            clickRatioX,
            clickRatioY,
          },
        };
      }
    }

    suppressClickRef.current = wasDragged || Boolean(touchPayload);
    dragStartRef.current = null;
    if (isShortClick) {
      cancelDrag();
      window.desktopMate?.cancelDrag?.();
    } else {
      drag(false);
      window.desktopMate?.endDrag();
    }
    if (touchPayload) {
      markActivity();
      emitAndApplyScoreUpdates(touchPayload);
    }
  }

  function handlePointerCancel(event: PointerEvent<HTMLButtonElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    suppressClickRef.current = true;
    dragStartRef.current = null;
    cancelDrag();
    window.desktopMate?.cancelDrag?.();
  }

  return (
    <main
      className="mate-overlay"
      style={{ "--mate-size": `${renderedMateSize}px` } as MateWindowCssProperties}
    >
      {activeSpeech && !settings.focusMode && <SpeechBubble message={activeSpeech.message} />}
      {toast && <div className="quiet-toast overlay-toast">{toast}</div>}
      <DesktopMate
        characterCode={selectedCharacterCode}
        direction={snapshot.direction}
        onClick={handleMateClick}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerCancel={handlePointerCancel}
        onPointerUp={handlePointerUp}
        size={renderedMateSize}
        state={snapshot.state}
        surfaceType={snapshot.surfaceType}
        visualEvent={visualEvent}
      />
    </main>
  );
}

function SettingsWindow() {
  const activeCharacterCode = useActiveCharacterCode();
  const [settings, setSettings] = useStoredSettings();
  const [scheduleItems, setScheduleItems] = useStoredSchedules();
  const [routineItems, setRoutineItems] = useStoredRoutines();
  const [now, setNow] = useState(new Date());
  const [formTitle, setFormTitle] = useState("");
  const [formTime, setFormTime] = useState("10:30");
  const [formLead, setFormLead] = useState(60);
  const [isScheduleFormOpen, setIsScheduleFormOpen] = useState(false);
  const [routineEditingId, setRoutineEditingId] = useState<string | null>(null);
  const [routineTitle, setRoutineTitle] = useState("");
  const [routineInterval, setRoutineInterval] = useState(50);
  const [routineError, setRoutineError] = useState("");
  const [routineDeleteConfirmId, setRoutineDeleteConfirmId] = useState<string | null>(null);
  const [isLaunchingWebcam, setIsLaunchingWebcam] = useState(false);
  const [isStoppingWebcam, setIsStoppingWebcam] = useState(false);
  const [webcamLaunchStatus, setWebcamLaunchStatus] = useState<WebcamLaunchResult | null>(null);
  const aiChat = useAiChatController(activeCharacterCode);
  const [webcamPreviewVisible, setWebcamPreviewVisible] = useState(false);
  const [isSendingWebcamPreviewCommand, setIsSendingWebcamPreviewCommand] = useState(false);
  const [webcamPreviewStatusMessage, setWebcamPreviewStatusMessage] = useState("");
  const [webcamPreviewStatusOk, setWebcamPreviewStatusOk] = useState<boolean | null>(null);
  const [desktopMateConfig, setDesktopMateConfig] = useState<DesktopMateConfig | null>(null);
  const [characterDraftCode, setCharacterDraftCode] = useState(defaultCharacterCode);
  const [characterStatusMessage, setCharacterStatusMessage] = useState("");
  const [isApplyingCharacter, setIsApplyingCharacter] = useState(false);
  const [settingsPage, setSettingsPage] = useState<SettingsPage>("character");
  const [routineScheduleTab, setRoutineScheduleTab] = useState<RoutineScheduleTab>("routines");

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    return window.desktopMate?.onWebcamStatus?.((status) => {
      setWebcamLaunchStatus(status);
      setIsLaunchingWebcam(status.status === "launching");
      setIsStoppingWebcam(status.status === "stopping");
      if (status.status !== "running" && status.status !== "launching") {
        setWebcamPreviewVisible(false);
        setWebcamPreviewStatusOk(null);
      }
    });
  }, []);

  useEffect(() => {
    let disposed = false;
    window.desktopMateConfig?.getConfig?.()
      .then((config) => {
        if (disposed) return;
        setDesktopMateConfig(config);
        setCharacterDraftCode(config.selectedCharacterCode);
      })
      .catch(() => {
        if (!disposed) setCharacterStatusMessage("캐릭터 설정을 불러오지 못했습니다.");
      });

    return () => {
      disposed = true;
    };
  }, []);

  const selectedCharacterDisplayName =
    desktopMateConfig?.availableCharacters.find((character) => character.characterCode === desktopMateConfig.selectedCharacterCode)?.displayName ??
    desktopMateConfig?.selectedCharacterCode ??
    defaultCharacterCode;
  const isWebcamRunning = webcamLaunchStatus?.status === "running";

  function updateSettings(next: Partial<UserSettings>) {
    setSettings((current) => ({ ...current, ...next }));
  }

  function toggleFocusMode() {
    setSettings((current) => ({ ...current, focusMode: !current.focusMode }));
  }

  function resetRoutineForm() {
    setRoutineEditingId(null);
    setRoutineTitle("");
    setRoutineInterval(50);
    setRoutineError("");
  }

  function startNewRoutine() {
    setRoutineEditingId("new");
    setRoutineTitle("");
    setRoutineInterval(50);
    setRoutineError("");
    setRoutineDeleteConfirmId(null);
  }

  function startEditRoutine(item: RoutineItem) {
    setRoutineEditingId(item.id);
    setRoutineTitle(item.title);
    setRoutineInterval(item.intervalMinutes);
    setRoutineError("");
    setRoutineDeleteConfirmId(null);
  }

  function validateRoutineForm() {
    const title = routineTitle.trim();
    if (!title) return "루틴 이름을 입력해 주세요.";
    if (title.length > routineTitleMaxLength) return `루틴 이름은 ${routineTitleMaxLength}자 이하로 입력해 주세요.`;
    if (!Number.isInteger(routineInterval)) return "반복 간격은 정수 분 단위로 입력해 주세요.";
    if (routineInterval < routineIntervalMinMinutes || routineInterval > routineIntervalMaxMinutes) {
      return "반복 간격은 1분 이상 7일 이하로 입력해 주세요.";
    }
    return "";
  }

  function handleRoutineSubmit(event: FormEvent) {
    event.preventDefault();
    const error = validateRoutineForm();
    if (error) {
      setRoutineError(error);
      return;
    }

    const current = new Date();
    const title = routineTitle.trim();
    const intervalMinutes = clampRoutineIntervalMinutes(routineInterval);
    if (routineEditingId && routineEditingId !== "new") {
      setRoutineItems((items) =>
        items.map((item) =>
          item.id === routineEditingId
            ? {
                ...item,
                title,
                intervalMinutes,
                nextTriggerAt: item.enabled ? addMinutes(current, intervalMinutes).toISOString() : "",
                updatedAt: current.toISOString(),
              }
            : item,
        ),
      );
    } else {
      setRoutineItems((items) => [...items, createRoutineItem(title, intervalMinutes, current)]);
    }

    resetRoutineForm();
  }

  function toggleRoutineEnabled(item: RoutineItem) {
    const current = new Date();
    setRoutineItems((items) =>
      items.map((next) =>
        next.id === item.id
          ? {
              ...next,
              enabled: !next.enabled,
              nextTriggerAt: !next.enabled ? addMinutes(current, next.intervalMinutes).toISOString() : "",
              updatedAt: current.toISOString(),
            }
          : next,
      ),
    );
  }

  function deleteRoutineItem(id: string) {
    setRoutineItems((items) => items.filter((item) => item.id !== id));
    if (routineEditingId === id) resetRoutineForm();
    setRoutineDeleteConfirmId(null);
  }

  async function applySelectedCharacter() {
    if (!desktopMateConfig || characterDraftCode === desktopMateConfig.selectedCharacterCode) {
      setCharacterStatusMessage("이미 선택한 캐릭터입니다.");
      return;
    }

    const selectedCharacter = desktopMateConfig.availableCharacters.find((character) => character.characterCode === characterDraftCode);
    if (!selectedCharacter || !selectedCharacter.enabled) {
      setCharacterStatusMessage("선택할 수 없는 캐릭터입니다.");
      return;
    }

    const restartNotice = desktopMateConfig.envOverrideActive
      ? "환경변수가 설정되어 있으면 저장값보다 환경변수 캐릭터가 우선 적용됩니다."
      : "변경 사항은 DesktopMate를 다시 시작한 뒤 적용됩니다.";
    const confirmed = window.confirm(`캐릭터를 ${selectedCharacter.displayName}로 변경합니다.\n${restartNotice}`);
    if (!confirmed) return;

    setIsApplyingCharacter(true);
    setCharacterStatusMessage("캐릭터 설정을 저장하는 중입니다...");

    try {
      const result = await window.desktopMateConfig?.selectCharacter?.(characterDraftCode);
      if (!result?.ok) {
        setCharacterStatusMessage("캐릭터 설정을 저장하지 못했습니다.");
        return;
      }

      setDesktopMateConfig(result.config);
      if (result.restartMode === "manual") {
        setCharacterStatusMessage(
          `캐릭터 설정이 저장되었습니다. 개발 모드에서는 DesktopMate를 종료하고 npm run dev를 다시 실행해야 적용됩니다. 다음 실행 시 적용: ${selectedCharacter.displayName}`,
        );
        return;
      }

      setCharacterStatusMessage("캐릭터 설정을 저장했습니다. DesktopMate를 다시 시작합니다...");
      const restartResult = await window.desktopMateConfig?.restartApp?.();
      if (!restartResult?.ok) {
        setCharacterStatusMessage("캐릭터 설정은 저장되었지만 자동 다시 시작을 실행하지 못했습니다.");
      }
    } catch (error) {
      setCharacterStatusMessage(error instanceof Error ? `캐릭터 변경 실패: ${error.message}` : "캐릭터 변경 실패");
    } finally {
      setIsApplyingCharacter(false);
    }
  }

  function handleScheduleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!formTitle.trim() || !formTime) return;
    setScheduleItems((items) => [
      ...items,
      {
        id: crypto.randomUUID(),
        title: formTitle.trim(),
        time: formTime,
        reminderBeforeSec: formLead,
        completed: false,
        reminded: false,
      },
    ]);
    setFormTitle("");
    setIsScheduleFormOpen(false);
  }

  function deleteScheduleItem(id: string) {
    setScheduleItems((items) => items.filter((item) => item.id !== id));
  }

  async function handleLaunchWebcamModule() {
    setIsLaunchingWebcam(true);
    setWebcamPreviewVisible(false);
    setWebcamPreviewStatusMessage("");
    setWebcamPreviewStatusOk(null);
    setWebcamLaunchStatus({
      ok: true,
      status: "launching",
      message: "웹캠 모듈 실행 중...",
    });

    try {
      const result = await window.desktopMate?.launchWebcamModule?.();
      setWebcamLaunchStatus(
        result ?? {
          ok: false,
          status: "error",
          message: "웹캠 실행 브리지를 사용할 수 없습니다.",
        },
      );
    } catch (error) {
      setWebcamLaunchStatus({
        ok: false,
        status: "error",
        message: error instanceof Error ? `웹캠 모듈 실행 실패: ${error.message}` : "웹캠 모듈 실행 실패",
      });
    } finally {
      setIsLaunchingWebcam(false);
    }
  }

  async function handleStopWebcamModule() {
    setIsStoppingWebcam(true);
    setWebcamPreviewVisible(false);
    setWebcamPreviewStatusMessage("");
    setWebcamPreviewStatusOk(null);
    setWebcamLaunchStatus({
      ok: true,
      status: "stopping",
      message: "웹캠 모듈 종료 중...",
    });

    try {
      const result = await window.desktopMate?.stopWebcamModule?.();
      setWebcamLaunchStatus(
        result ?? {
          ok: false,
          status: "error",
          message: "웹캠 종료 브리지를 사용할 수 없습니다.",
        },
      );
    } catch (error) {
      setWebcamLaunchStatus({
        ok: false,
        status: "error",
        message: error instanceof Error ? `웹캠 모듈 종료 실패: ${error.message}` : "웹캠 모듈 종료 실패",
      });
    } finally {
      setIsStoppingWebcam(false);
    }
  }

  async function sendWebcamPreviewCommand(visible: boolean) {
    if (!isWebcamRunning) {
      setWebcamPreviewStatusMessage("웹캠 모듈이 실행 중이 아닙니다.");
      setWebcamPreviewStatusOk(false);
      return;
    }

    setIsSendingWebcamPreviewCommand(true);
    try {
      const result = visible
        ? await window.desktopMate?.showWebcamPreview?.()
        : await window.desktopMate?.hideWebcamPreview?.();

      if (!result?.ok) {
        setWebcamPreviewStatusMessage(result?.error ?? "카메라 화면 명령을 전송하지 못했습니다.");
        setWebcamPreviewStatusOk(false);
        return;
      }

      setWebcamPreviewVisible(visible);
      setWebcamPreviewStatusMessage(result.message ?? (visible ? "카메라 화면을 표시했습니다." : "카메라 화면을 숨겼습니다."));
      setWebcamPreviewStatusOk(true);
    } catch (error) {
      setWebcamPreviewStatusMessage(error instanceof Error ? error.message : "카메라 화면 명령을 전송하지 못했습니다.");
      setWebcamPreviewStatusOk(false);
    } finally {
      setIsSendingWebcamPreviewCommand(false);
    }
  }

  return (
    <main className="settings-shell">
      <header className="topbar settings-drag-region">
        <div>
          <h1>Desktop Mate</h1>
          <p>현재 캐릭터와 루틴, 입력 장치, AI 대화를 목적별로 관리합니다.</p>
        </div>
        <div className="settings-status-row">
          <button className="status-badge" onClick={() => setSettingsPage("character")} type="button">
            캐릭터: {selectedCharacterDisplayName}
          </button>
          <button className={`status-badge ${settings.focusMode ? "is-on" : ""}`} onClick={() => setSettingsPage("routines")} type="button">
            집중: {settings.focusMode ? "ON" : "OFF"}
          </button>
          <button className={`status-badge ${isWebcamRunning ? "is-on" : ""}`} onClick={() => setSettingsPage("input")} type="button">
            웹캠: {isWebcamRunning ? "실행 중" : "중지됨"}
          </button>
          <button className={`status-badge is-${aiChat.aiStatus}`} onClick={() => setSettingsPage("ai")} type="button">
            AI: {aiChat.aiStatus === "idle" ? "대기" : aiChat.aiStatusText || aiChat.aiStatus}
          </button>
        </div>
      </header>

      <section className="settings-layout">
        <nav className="settings-sidebar" aria-label="설정 메뉴">
          {[
            ["character", "캐릭터"],
            ["routines", "루틴·일정"],
            ["input", "입력·감지"],
            ["ai", "AI 대화"],
            ["app", "앱 설정"],
          ].map(([page, label]) => (
            <button
              className={settingsPage === page ? "is-active" : ""}
              key={page}
              onClick={() => setSettingsPage(page as SettingsPage)}
              type="button"
            >
              {label}
            </button>
          ))}
        </nav>

        <section className="settings-content">
          {settingsPage === "character" && (
            <>
              <section className="panel-section character-overview">
                <div className="section-heading">
                  <h2>현재 캐릭터</h2>
                  <span>{desktopMateConfig?.selectedCharacterCode ?? activeCharacterCode}</span>
                </div>
                <div className="current-character-card">
                  <img
                    alt=""
                    src={getCharacterPreviewSource(
                      desktopMateConfig?.availableCharacters.find(
                        (character) => character.characterCode === desktopMateConfig.selectedCharacterCode,
                      )?.previewFrame,
                    )}
                  />
                  <span>
                    <strong>{selectedCharacterDisplayName}</strong>
                    <small>현재 활성화된 데스크탑 마스코트</small>
                    <small>말투: {settings.tone} · 크기: {settings.characterSize}px</small>
                  </span>
                </div>
              </section>

              <section className="panel-section character-panel">
                <div className="section-heading">
                  <h2>캐릭터 선택</h2>
                  <span>{characterDraftCode}</span>
                </div>
                {desktopMateConfig?.envOverrideActive && (
                  <p className="character-status is-warning">
                    DESKTOPMATE_CHARACTER_CODE 환경변수가 설정되어 저장값보다 우선 적용됩니다.
                  </p>
                )}
                <div className="character-list">
                  {(desktopMateConfig?.availableCharacters ?? []).map((character) => {
                    const isSelected = character.characterCode === characterDraftCode;
                    return (
                      <button
                        className={`character-option ${isSelected ? "is-selected" : ""}`}
                        disabled={!character.enabled || isApplyingCharacter}
                        key={character.characterCode}
                        onClick={() => setCharacterDraftCode(character.characterCode)}
                        type="button"
                      >
                        <img alt="" src={getCharacterPreviewSource(character.previewFrame)} />
                        <span>
                          <strong>{character.displayName}</strong>
                          <small>{character.enabled ? character.characterCode : `사용 불가: ${character.unavailableReason ?? "disabled"}`}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="character-actions">
                  <span className="character-status">{characterStatusMessage || "캐릭터 변경은 재시작 후 적용됩니다."}</span>
                  <button
                    disabled={
                      isApplyingCharacter ||
                      !desktopMateConfig ||
                      characterDraftCode === desktopMateConfig.selectedCharacterCode ||
                      !desktopMateConfig.availableCharacters.some((character) => character.characterCode === characterDraftCode && character.enabled)
                    }
                    onClick={() => void applySelectedCharacter()}
                    type="button"
                  >
                    캐릭터 적용하기
                  </button>
                </div>
              </section>

	              <section className="panel-section settings-panel">
	                <div className="section-heading">
	                  <h2>표시 설정</h2>
	                  <span>{settings.characterSize}px</span>
	                </div>
	                <div className="basic-controls">
	                  <label>
	                    캐릭터 크기
                    <input
                      max={CHARACTER_SIZE_MAX}
                      min={CHARACTER_SIZE_MIN}
                      onChange={(event) => updateSettings({ characterSize: clampCharacterSize(Number(event.target.value)) })}
                      step={CHARACTER_SIZE_STEP}
                      type="range"
	                      value={settings.characterSize}
	                    />
	                  </label>
	                  <div className="setting-toggle-row">
	                    <span>
	                      <strong>화남에 따른 크기 반응</strong>
	                      <small>화남 수치가 높아지면 현재 설정한 크기를 기준으로 캐릭터가 조금 커집니다.</small>
                    </span>
                    <button
                      aria-pressed={settings.angerSizeReactionEnabled}
                      className={`switch-button ${settings.angerSizeReactionEnabled ? "is-on" : ""}`}
                      onClick={() =>
                        updateSettings({
                          angerSizeReactionEnabled: !settings.angerSizeReactionEnabled,
                        })
                      }
                      type="button"
                    >
                      {settings.angerSizeReactionEnabled ? "ON" : "OFF"}
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}

          {settingsPage === "routines" && (
            <>
              <section className="panel-section focus-panel">
                <div className="section-heading">
                  <h2>집중 모드</h2>
                  <span>{settings.focusMode ? "ON" : "OFF"}</span>
                </div>
                <p className="settings-description">외부 이벤트 반응과 대사를 줄여 작업 흐름을 방해하지 않게 합니다.</p>
                <button className={`focus-toggle ${settings.focusMode ? "is-on" : ""}`} onClick={toggleFocusMode} type="button">
                  {settings.focusMode ? "집중 모드 끄기" : "집중 모드 켜기"}
                </button>
              </section>

              <section className="panel-section routine-schedule-panel">
                <div className="segmented-control" role="tablist" aria-label="루틴과 일정">
                  <button
                    aria-selected={routineScheduleTab === "routines"}
                    className={routineScheduleTab === "routines" ? "is-active" : ""}
                    onClick={() => setRoutineScheduleTab("routines")}
                    role="tab"
                    type="button"
                  >
                    루틴
                  </button>
                  <button
                    aria-selected={routineScheduleTab === "schedules"}
                    className={routineScheduleTab === "schedules" ? "is-active" : ""}
                    onClick={() => setRoutineScheduleTab("schedules")}
                    role="tab"
                    type="button"
                  >
                    일정
                  </button>
                </div>

                {routineScheduleTab === "routines" && (
                  <div className="tab-panel">
                    <div className="section-heading">
                      <h2>루틴</h2>
                      <button className="routine-add-button" onClick={startNewRoutine} type="button">
                        + 루틴 추가
                      </button>
                    </div>
                    <div className="routine-list">
                      {routineItems.length === 0 && (
                        <div className="routine-empty">
                          <strong>등록된 루틴이 없습니다.</strong>
                          <span>반복해서 알림받을 활동을 추가해 보세요.</span>
                        </div>
                      )}
                      {routineItems.map((item) => (
                        <div className={`routine-card ${item.enabled ? "" : "is-disabled"}`} key={item.id}>
                          <span className="routine-card-main">
                            <strong>{item.title}</strong>
                            <small>
                              {formatRoutineInterval(item.intervalMinutes)} · {formatRoutineNextTrigger(item, now)}
                            </small>
                          </span>
                          <div className="routine-card-actions">
                            <button
                              aria-pressed={item.enabled}
                              className={`switch-button ${item.enabled ? "is-on" : ""}`}
                              onClick={() => toggleRoutineEnabled(item)}
                              type="button"
                            >
                              {item.enabled ? "ON" : "OFF"}
                            </button>
                            <button className="secondary-button" onClick={() => startEditRoutine(item)} type="button">
                              수정
                            </button>
                            <button
                              className="danger-button"
                              onClick={() =>
                                routineDeleteConfirmId === item.id
                                  ? deleteRoutineItem(item.id)
                                  : setRoutineDeleteConfirmId(item.id)
                              }
                              type="button"
                            >
                              {routineDeleteConfirmId === item.id ? "정말 삭제" : "삭제"}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {routineEditingId && (
                      <form
                        className="routine-form"
                        onKeyDown={(event) => {
                          if (event.key === "Escape") resetRoutineForm();
                        }}
                        onSubmit={handleRoutineSubmit}
                      >
                        <label>
                          루틴 이름
                          <input
                            maxLength={routineTitleMaxLength}
                            onChange={(event) => setRoutineTitle(event.target.value)}
                            placeholder="예: 물 마시기"
                            value={routineTitle}
                          />
                        </label>
                        <label>
                          반복 간격
                          <span className="routine-interval-input">
                            <input
                              max={routineIntervalMaxMinutes}
                              min={routineIntervalMinMinutes}
                              onChange={(event) => setRoutineInterval(Number(event.target.value))}
                              type="number"
                              value={routineInterval}
                            />
                            <span>분마다</span>
                          </span>
                          <small>1분에서 7일까지 설정할 수 있습니다.</small>
                        </label>
                        {routineError && <p className="routine-error">{routineError}</p>}
                        <div className="routine-form-actions">
                          <button type="submit">{routineEditingId === "new" ? "루틴 추가" : "수정 저장"}</button>
                          <button className="secondary-button" onClick={resetRoutineForm} type="button">
                            취소
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {routineScheduleTab === "schedules" && (
                  <div className="tab-panel">
                    <div className="section-heading">
                      <h2>일정</h2>
                      <button className="routine-add-button" onClick={() => setIsScheduleFormOpen((value) => !value)} type="button">
                        {isScheduleFormOpen ? "추가 닫기" : "+ 일정 추가"}
                      </button>
                    </div>
                    <div className="schedule-list">
                      {scheduleItems.length === 0 && <p className="empty-text">등록된 일정이 없습니다.</p>}
                      {scheduleItems.map((item) => (
                        <div className="schedule-item" key={item.id}>
                          <input
                            checked={item.completed}
                            onChange={() =>
                              setScheduleItems((items) =>
                                items.map((next) =>
                                  next.id === item.id ? { ...next, completed: !next.completed } : next,
                                ),
                              )
                            }
                            type="checkbox"
                          />
                          <span>
                            <strong>{item.title}</strong>
                            <small>{item.time} · {item.reminderBeforeSec}초 전 알림</small>
                          </span>
                          <button
                            aria-label={`${item.title} 삭제`}
                            className="schedule-delete-button danger-button"
                            onClick={() => deleteScheduleItem(item.id)}
                            type="button"
                          >
                            삭제
                          </button>
                        </div>
                      ))}
                    </div>

                    {isScheduleFormOpen && (
                      <form className="schedule-form" onSubmit={handleScheduleSubmit}>
                        <input
                          aria-label="일정 제목"
                          onChange={(event) => setFormTitle(event.target.value)}
                          placeholder="일정 제목"
                          value={formTitle}
                        />
                        <div className="form-grid">
                          <input
                            aria-label="일정 시간"
                            onChange={(event) => setFormTime(event.target.value)}
                            type="time"
                            value={formTime}
                          />
                          <input
                            aria-label="알림 전 초"
                            min={5}
                            onChange={(event) => setFormLead(Number(event.target.value))}
                            type="number"
                            value={formLead}
                          />
                        </div>
                        <button type="submit">일정 추가</button>
                      </form>
                    )}
                  </div>
                )}
              </section>
            </>
          )}

          {settingsPage === "input" && (
            <section className="panel-section integration-panel">
              <div className="section-heading">
                <h2>자세 감지</h2>
                <span>{isWebcamRunning ? "실행 중" : "중지됨"}</span>
              </div>
              <p className="settings-description">웹캠 모듈은 자세 이벤트를 감지해 Desktop Mate에 전달합니다.</p>
              <button
                className={`webcam-launch-button ${webcamLaunchStatus?.status === "running" ? "is-danger" : ""}`}
                disabled={isLaunchingWebcam || isStoppingWebcam}
                onClick={webcamLaunchStatus?.status === "running" ? handleStopWebcamModule : handleLaunchWebcamModule}
                type="button"
              >
                {isStoppingWebcam
                  ? "웹캠 모듈 중지 중..."
                  : webcamLaunchStatus?.status === "running"
                    ? "웹캠 모듈 중지"
                    : isLaunchingWebcam
                      ? "웹캠 모듈 실행 중..."
                      : "웹캠 모듈 실행"}
              </button>
              {webcamLaunchStatus && (
                <p className={`integration-status ${webcamLaunchStatus.ok ? "is-ok" : "is-error"}`}>
                  {webcamLaunchStatus.message}
                </p>
              )}

              {isWebcamRunning && (
                <div className="preview-control">
                  <div>
                    <strong>카메라 미리보기</strong>
                    <small>화면을 숨겨도 자세 인식은 계속됩니다.</small>
                  </div>
                  <button
                    className={`switch-button ${webcamPreviewVisible ? "is-on" : ""}`}
                    disabled={isSendingWebcamPreviewCommand}
                    onClick={() => void sendWebcamPreviewCommand(!webcamPreviewVisible)}
                    type="button"
                  >
                    {webcamPreviewVisible ? "ON" : "OFF"}
                  </button>
                </div>
              )}
              {webcamPreviewStatusMessage && (
                <p className={`integration-status ${webcamPreviewStatusOk ? "is-ok" : "is-error"}`}>{webcamPreviewStatusMessage}</p>
              )}
            </section>
          )}

          {settingsPage === "ai" && (
            <section className="panel-section settings-ai-chat-section">
              <div className="section-heading">
                <h2>AI 대화</h2>
                <span>{selectedCharacterDisplayName}</span>
              </div>
              <p className="settings-ai-chat-description">현재 실행 중인 캐릭터에게 메시지를 보냅니다.</p>
              <textarea
                className="settings-ai-chat-textarea"
                disabled={aiChat.aiStatus === "sending" || aiChat.aiStatus === "waiting"}
                maxLength={1000}
                onChange={(event) => aiChat.setAiInput(event.target.value)}
                onKeyDown={aiChat.handleKeyDown}
                placeholder="메시지를 입력하세요..."
                value={aiChat.aiInput}
              />
              <div className="settings-ai-chat-actions">
                <span className={`settings-ai-chat-status is-${aiChat.aiStatus}`}>
                  {aiChat.aiStatusText || `Enter로 전송 · Shift+Enter로 줄바꿈 · ${aiChat.aiInput.trim().length}/1000`}
                </span>
                <button
                  disabled={!aiChat.aiInput.trim() || aiChat.aiStatus === "sending" || aiChat.aiStatus === "waiting"}
                  onClick={() => void aiChat.submit()}
                  type="button"
                >
                  {aiChat.aiStatus === "sending" ? "전송 중..." : aiChat.aiStatus === "waiting" ? "대기 중..." : "전송"}
                </button>
              </div>
            </section>
          )}

          {settingsPage === "app" && (
            <>
              <section className="panel-section management-panel">
                <div className="section-heading">
                  <h2>설정 정보</h2>
                  <span>localStorage</span>
                </div>
                <p className="settings-description">
                  루틴과 일정은 Desktop Mate 내부 저장소에 유지됩니다. 캐릭터 선택은 Electron 사용자 설정 파일에 저장됩니다.
                </p>
              </section>
              <section className="panel-section danger-zone">
                <div className="section-heading">
                  <h2>위험 영역</h2>
                  <span>주의</span>
                </div>
                <p className="settings-description">
                  설정 초기화는 캐릭터 크기, 집중 모드 값을 기본값으로 되돌립니다. 루틴, 일정, 선택 캐릭터는 유지됩니다.
                </p>
                <button className="reset-button danger-button" onClick={() => setSettings(defaultSettings)} type="button">
                  설정 초기화
                </button>
              </section>
            </>
          )}
        </section>
      </section>
    </main>
  );
}
