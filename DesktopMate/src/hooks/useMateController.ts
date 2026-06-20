import { useCallback, useEffect, useRef, useState } from "react";
import { isAnimationAvailable } from "../engine/mateAnimationRegistry";
import { stateToAnimationKey } from "../engine/stateMachine";
import type { MateSnapshot, MateState } from "../types";

const REACTION_IDLE_SETTLE_MS = 900;
const RETURN_WAIT_MS = 2000;
const WAKE_UP_MS = 1200;

function keepDragOrFall(current: MateSnapshot) {
  if (current.state !== "drag" && current.state !== "fall") return false;
  return true;
}

type PresenceMode = "normal" | "user_absent" | "return_wait" | "waking_up";

export const defaultMateSnapshot: MateSnapshot = {
  state: "idle",
  direction: 1,
  surfaceType: "floor",
};

export function useMateController(focusMode: boolean) {
  const [snapshot, setSnapshot] = useState<MateSnapshot>(defaultMateSnapshot);
  const overrideUntilRef = useRef(0);
  const reactionTimerRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const presenceModeRef = useRef<PresenceMode>("normal");
  const returnWaitTimerRef = useRef<number | null>(null);
  const wakeUpTimerRef = useRef<number | null>(null);

  const clearReactionTimers = useCallback(() => {
    if (reactionTimerRef.current !== null) {
      window.clearTimeout(reactionTimerRef.current);
      reactionTimerRef.current = null;
    }
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  }, []);

  const clearPresenceTimers = useCallback(() => {
    if (returnWaitTimerRef.current !== null) {
      window.clearTimeout(returnWaitTimerRef.current);
      returnWaitTimerRef.current = null;
    }
    if (wakeUpTimerRef.current !== null) {
      window.clearTimeout(wakeUpTimerRef.current);
      wakeUpTimerRef.current = null;
    }
  }, []);

  const normalizeSnapshot = useCallback((next: MateSnapshot): MateSnapshot => {
    if (isAnimationAvailable(stateToAnimationKey(next.state))) return next;
    return { ...next, state: "idle", surfaceType: "floor" };
  }, []);

  const holdReaction = useCallback(
    (durationMs = 2200) => {
      clearReactionTimers();
      overrideUntilRef.current = Date.now() + durationMs + REACTION_IDLE_SETTLE_MS;
      window.desktopMate?.holdReaction?.({ durationMs });
      setSnapshot((current) => (keepDragOrFall(current) ? current : { ...current, state: "idle", surfaceType: "floor" }));
      settleTimerRef.current = window.setTimeout(() => {
        overrideUntilRef.current = 0;
        setSnapshot((current) => (keepDragOrFall(current) ? current : { ...current, state: "idle", surfaceType: "floor" }));
        settleTimerRef.current = null;
      }, durationMs + REACTION_IDLE_SETTLE_MS);
    },
    [clearReactionTimers],
  );

  useEffect(() => {
    return window.desktopMate?.onSnapshot?.((next) => {
      if (Date.now() < overrideUntilRef.current) return;
      setSnapshot(normalizeSnapshot(next));
    });
  }, [normalizeSnapshot]);

  useEffect(() => {
    return () => {
      clearReactionTimers();
      clearPresenceTimers();
    };
  }, [clearPresenceTimers, clearReactionTimers]);

  useEffect(() => {
    window.desktopMate?.setFocusMode?.(focusMode);
    if (focusMode) {
      clearReactionTimers();
      clearPresenceTimers();
      presenceModeRef.current = "normal";
      overrideUntilRef.current = 0;
      setSnapshot((current) => (keepDragOrFall(current) ? current : { ...current, state: "focus", surfaceType: "floor" }));
      return;
    }

    if (!window.desktopMate) {
      setSnapshot((current) => ({ ...current, state: "idle" }));
    }
  }, [clearPresenceTimers, clearReactionTimers, focusMode]);

  const talk = useCallback((durationMs = 1800) => {
    if (presenceModeRef.current !== "normal") return;
    clearReactionTimers();
    overrideUntilRef.current = Date.now() + durationMs + REACTION_IDLE_SETTLE_MS;
    window.desktopMate?.setInteraction?.({ state: "talk", durationMs });
    setSnapshot((current) => (keepDragOrFall(current) ? current : { ...current, state: "talk", surfaceType: "floor" }));
    reactionTimerRef.current = window.setTimeout(() => {
      setSnapshot((current) => (keepDragOrFall(current) ? current : { ...current, state: "idle", surfaceType: "floor" }));
      reactionTimerRef.current = null;
    }, durationMs);
    settleTimerRef.current = window.setTimeout(() => {
      overrideUntilRef.current = 0;
      setSnapshot((current) => (keepDragOrFall(current) ? current : { ...current, state: "idle", surfaceType: "floor" }));
      settleTimerRef.current = null;
    }, durationMs + REACTION_IDLE_SETTLE_MS);

    if (!window.desktopMate) {
      return;
    }
  }, [clearReactionTimers]);

  const drag = useCallback((enabled: boolean) => {
    clearReactionTimers();
    overrideUntilRef.current = 0;
    setSnapshot((current) => ({ ...current, state: enabled ? "drag" : "fall" }));
  }, [clearReactionTimers]);

  const cancelDrag = useCallback(() => {
    clearReactionTimers();
    overrideUntilRef.current = 0;
    setSnapshot((current) => ({
      ...current,
      state: current.state === "drag" ? (presenceModeRef.current === "user_absent" ? "sleepy_no_face" : "idle") : current.state,
    }));
  }, [clearReactionTimers]);

  const setState = useCallback((state: MateState, durationMs = 2200) => {
    if (presenceModeRef.current !== "normal" && state !== "sleepy_no_face" && state !== "wake_up") return;
    clearReactionTimers();
    overrideUntilRef.current = Date.now() + durationMs + REACTION_IDLE_SETTLE_MS;
    if (state === "talk") {
      window.desktopMate?.setInteraction?.({ state: "talk", durationMs });
    }

    setSnapshot((current) => (keepDragOrFall(current) ? current : normalizeSnapshot({ ...current, state })));
    if (state === "sleepy_no_face") {
      presenceModeRef.current = "user_absent";
      overrideUntilRef.current = Number.MAX_SAFE_INTEGER;
      setSnapshot((current) => (keepDragOrFall(current) ? current : normalizeSnapshot({ ...current, state })));
      return;
    }

    if (state !== "focus" && state !== "drag") {
      reactionTimerRef.current = window.setTimeout(() => {
        setSnapshot((current) => (keepDragOrFall(current) ? current : { ...current, state: "idle", surfaceType: "floor" }));
        reactionTimerRef.current = null;
      }, durationMs);
      settleTimerRef.current = window.setTimeout(() => {
        overrideUntilRef.current = 0;
        setSnapshot((current) => (keepDragOrFall(current) ? current : { ...current, state: "idle", surfaceType: "floor" }));
        settleTimerRef.current = null;
      }, durationMs + REACTION_IDLE_SETTLE_MS);
    }
  }, [clearReactionTimers, normalizeSnapshot]);

  const handlePresenceEvent = useCallback(
    (eventType: string) => {
      if (eventType === "sleepy_no_face") {
        clearReactionTimers();
        clearPresenceTimers();
        presenceModeRef.current = "user_absent";
        overrideUntilRef.current = Number.MAX_SAFE_INTEGER;
        window.desktopMate?.setPresenceMode?.({ mode: "user_absent" });
        setSnapshot((current) =>
          keepDragOrFall(current) ? current : normalizeSnapshot({ ...current, state: "sleepy_no_face", surfaceType: "floor" }),
        );
        return true;
      }

      if (eventType !== "user_returned" || presenceModeRef.current === "normal") return false;

      clearReactionTimers();
      clearPresenceTimers();
      presenceModeRef.current = "return_wait";
      overrideUntilRef.current = Date.now() + RETURN_WAIT_MS + WAKE_UP_MS + REACTION_IDLE_SETTLE_MS;
      window.desktopMate?.setPresenceMode?.({ mode: "return_wait" });

      returnWaitTimerRef.current = window.setTimeout(() => {
        presenceModeRef.current = "waking_up";
        window.desktopMate?.setPresenceMode?.({ mode: "waking_up" });
        setSnapshot((current) =>
          keepDragOrFall(current) ? current : normalizeSnapshot({ ...current, state: "wake_up", surfaceType: "floor" }),
        );

        wakeUpTimerRef.current = window.setTimeout(() => {
          presenceModeRef.current = "normal";
          overrideUntilRef.current = 0;
          window.desktopMate?.setPresenceMode?.({ mode: "normal" });
          setSnapshot((current) =>
            keepDragOrFall(current) ? current : normalizeSnapshot({ ...current, state: "idle", surfaceType: "floor" }),
          );
          wakeUpTimerRef.current = null;
        }, WAKE_UP_MS);
        returnWaitTimerRef.current = null;
      }, RETURN_WAIT_MS);

      return true;
    },
    [clearPresenceTimers, clearReactionTimers, normalizeSnapshot],
  );

  return {
    snapshot,
    talk,
    drag,
    cancelDrag,
    holdReaction,
    handlePresenceEvent,
    setState,
  };
}
