import { useCallback, useEffect, useRef, useState } from "react";
import { isAnimationAvailable } from "../engine/mateAnimationRegistry";
import { stateToAnimationKey } from "../engine/stateMachine";
import type { MateSnapshot, MateState } from "../types";

const REACTION_IDLE_SETTLE_MS = 900;

function keepDragOrFall(current: MateSnapshot) {
  if (current.state !== "drag" && current.state !== "fall") return false;
  return true;
}

export const defaultMateSnapshot: MateSnapshot = {
  state: "walk",
  direction: 1,
  surfaceType: "floor",
};

export function useMateController(focusMode: boolean) {
  const [snapshot, setSnapshot] = useState<MateSnapshot>(defaultMateSnapshot);
  const overrideUntilRef = useRef(0);
  const reactionTimerRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);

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
        setSnapshot((current) => (keepDragOrFall(current) ? current : { ...current, state: "walk", surfaceType: "floor" }));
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
    return () => clearReactionTimers();
  }, [clearReactionTimers]);

  useEffect(() => {
    window.desktopMate?.setFocusMode?.(focusMode);
    if (!window.desktopMate) {
      setSnapshot((current) => ({ ...current, state: focusMode ? "focus" : "walk" }));
    }
  }, [focusMode]);

  const talk = useCallback((durationMs = 1800) => {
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
      setSnapshot((current) => (keepDragOrFall(current) ? current : { ...current, state: "walk", surfaceType: "floor" }));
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
    setSnapshot((current) => ({ ...current, state: current.state === "drag" ? "walk" : current.state }));
  }, [clearReactionTimers]);

  const setState = useCallback((state: MateState, durationMs = 2200) => {
    clearReactionTimers();
    overrideUntilRef.current = Date.now() + durationMs + REACTION_IDLE_SETTLE_MS;
    if (state === "talk") {
      window.desktopMate?.setInteraction?.({ state: "talk", durationMs });
    }

    setSnapshot((current) => (keepDragOrFall(current) ? current : normalizeSnapshot({ ...current, state })));
    if (state !== "focus" && state !== "drag") {
      reactionTimerRef.current = window.setTimeout(() => {
        setSnapshot((current) => (keepDragOrFall(current) ? current : { ...current, state: "idle", surfaceType: "floor" }));
        reactionTimerRef.current = null;
      }, durationMs);
      settleTimerRef.current = window.setTimeout(() => {
        overrideUntilRef.current = 0;
        setSnapshot((current) => (keepDragOrFall(current) ? current : { ...current, state: "walk" }));
        settleTimerRef.current = null;
      }, durationMs + REACTION_IDLE_SETTLE_MS);
    }
  }, [clearReactionTimers, normalizeSnapshot]);

  return {
    snapshot,
    talk,
    drag,
    cancelDrag,
    holdReaction,
    setState,
  };
}
