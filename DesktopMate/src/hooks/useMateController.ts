import { useCallback, useEffect, useRef, useState } from "react";
import type { MateSnapshot, MateState } from "../types";

export const defaultMateSnapshot: MateSnapshot = {
  state: "walk",
  direction: 1,
  surfaceType: "floor",
};

export function useMateController(focusMode: boolean) {
  const [snapshot, setSnapshot] = useState<MateSnapshot>(defaultMateSnapshot);
  const overrideUntilRef = useRef(0);

  useEffect(() => {
    return window.desktopMate?.onSnapshot?.((next) => {
      if (Date.now() < overrideUntilRef.current) return;
      setSnapshot(next);
    });
  }, []);

  useEffect(() => {
    window.desktopMate?.setFocusMode?.(focusMode);
    if (!window.desktopMate) {
      setSnapshot((current) => ({ ...current, state: focusMode ? "focus" : "walk" }));
    }
  }, [focusMode]);

  const talk = useCallback((durationMs = 1800) => {
    window.desktopMate?.setInteraction?.({ state: "talk", durationMs });
    if (!window.desktopMate) {
      setSnapshot((current) => ({ ...current, state: "talk" }));
      window.setTimeout(() => setSnapshot((current) => ({ ...current, state: "walk" })), durationMs);
    }
  }, []);

  const drag = useCallback((enabled: boolean) => {
    setSnapshot((current) => ({ ...current, state: enabled ? "drag" : "fall" }));
  }, []);

  const cancelDrag = useCallback(() => {
    setSnapshot((current) => ({ ...current, state: current.state === "drag" ? "walk" : current.state }));
  }, []);

  const setState = useCallback((state: MateState, durationMs = 2200) => {
    overrideUntilRef.current = Date.now() + durationMs;
    if (state === "talk") {
      window.desktopMate?.setInteraction?.({ state: "talk", durationMs });
    }

    setSnapshot((current) => ({ ...current, state }));
    if (state !== "focus" && state !== "drag") {
      window.setTimeout(() => {
        overrideUntilRef.current = 0;
        setSnapshot((current) => ({ ...current, state: "walk" }));
      }, durationMs);
    }
  }, []);

  return {
    snapshot,
    talk,
    drag,
    cancelDrag,
    setState,
  };
}
