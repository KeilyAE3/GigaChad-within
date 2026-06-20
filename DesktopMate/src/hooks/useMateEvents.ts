import { useEffect } from "react";
import { subscribeMateEvents } from "../engine/mateEvents";
import type { MateEventResult, MateState } from "../types";

type UseMateEventsOptions = {
  say: (message: string, source: "event" | "touch") => void;
  setMateState: (state: MateState, durationMs?: number) => void;
  setVisualEvent?: (eventType: string, durationMs?: number) => void;
  handlePresenceEvent?: (eventType: string) => boolean;
};

function getVisualEventType(result: MateEventResult) {
  const { payload } = result;
  if (payload.eventType === "character_touch" && payload.zone) {
    return `character_touch_${payload.zone}`;
  }
  return payload.eventType;
}

export function useMateEvents({ say, setMateState, setVisualEvent, handlePresenceEvent }: UseMateEventsOptions) {
  useEffect(() => {
    return subscribeMateEvents((result: MateEventResult) => {
      if (!result.accepted || result.reason === "reset") return;

      setVisualEvent?.(getVisualEventType(result), result.resolvedDurationMs);

      const presenceHandled = handlePresenceEvent?.(result.payload.eventType) ?? false;
      if (result.resolvedState && !presenceHandled) {
        setMateState(result.resolvedState, result.resolvedDurationMs);
      }

      if (result.resolvedMessage) {
        say(result.resolvedMessage, result.payload.eventType === "character_touch" ? "touch" : "event");
      }
    });
  }, [handlePresenceEvent, say, setMateState, setVisualEvent]);
}
