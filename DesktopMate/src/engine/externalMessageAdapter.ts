import type { MateEventPayload } from "../types";

type ExternalRecord = Record<string, unknown>;

function isRecord(value: unknown): value is ExternalRecord {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isMateEventPayload(value: unknown): value is MateEventPayload {
  return isRecord(value) && isNonEmptyString(value.eventType);
}

function optionalString(value: unknown) {
  return isNonEmptyString(value) ? value : undefined;
}

function optionalNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function externalMessageToMateEvent(message: unknown): MateEventPayload | null {
  if (!isRecord(message) || !isNonEmptyString(message.type)) return null;

  if (message.type === "mate_event") {
    return isMateEventPayload(message.payload) ? message.payload : null;
  }

  if (message.type === "ai_text") {
    if (!isNonEmptyString(message.text)) return null;
    return {
      eventType: "ai_chat_response",
      source: optionalString(message.source) ?? "ai",
      message: message.text,
      targetState: "talk",
    };
  }

  if (message.type === "voice_text") {
    if (!isNonEmptyString(message.text)) return null;
    return {
      eventType: "voice_input",
      source: optionalString(message.source) ?? "asr",
      message: message.text,
      targetState: "talk",
    };
  }

  if (message.type === "screen_context") {
    const appName = optionalString(message.appName);
    const gameName = optionalString(message.gameName);
    const confidence = optionalNumber(message.confidence);

    return {
      eventType: gameName ? "game_detected" : appName ? "app_detected" : "screen_context_detected",
      source: "screen_vision",
      message: optionalString(message.message),
      targetState: "talk",
      context: {
        ...(appName ? { appName } : {}),
        ...(gameName ? { gameName } : {}),
        ...(typeof confidence === "number" ? { confidence } : {}),
      },
    };
  }

  if (message.type === "connection_status") {
    return null;
  }

  return null;
}
