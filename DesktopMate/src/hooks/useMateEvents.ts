import { useEffect } from "react";
import { subscribeMateEvents } from "../engine/mateEvents";
import type { MateEventResult, MateState } from "../types";

type UseMateEventsOptions = {
  say: (message: string) => void;
  setMateState: (state: MateState, durationMs?: number) => void;
};

export function useMateEvents({ say, setMateState }: UseMateEventsOptions) {
  useEffect(() => {
    return subscribeMateEvents((result: MateEventResult) => {
      if (!result.accepted || result.reason === "reset") return;

      if (result.resolvedState) {
        setMateState(result.resolvedState, result.payload.durationMs);
      }

      if (result.resolvedMessage) {
        say(result.resolvedMessage);
      }
    });
  }, [say, setMateState]);
}
