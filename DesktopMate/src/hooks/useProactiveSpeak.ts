import { useEffect, useRef } from "react";
import type { MateState } from "../types";

export const PROACTIVE_SPEAK_IDLE_MS = 90_000;
export const PROACTIVE_SPEAK_COOLDOWN_MS = 120_000;

type UseProactiveSpeakOptions = {
  enabled: boolean;
  hasActiveSpeech: boolean;
  mateState: MateState;
  lastActivityAt: number;
  onProactiveSpeak: () => void;
};

export function useProactiveSpeak({
  enabled,
  hasActiveSpeech,
  lastActivityAt,
  mateState,
  onProactiveSpeak,
}: UseProactiveSpeakOptions) {
  const lastProactiveSpeakAtRef = useRef(0);
  const onProactiveSpeakRef = useRef(onProactiveSpeak);

  useEffect(() => {
    onProactiveSpeakRef.current = onProactiveSpeak;
  }, [onProactiveSpeak]);

  useEffect(() => {
    if (!enabled) return;

    const timer = window.setInterval(() => {
      const now = Date.now();
      const isBlockedState = mateState === "drag" || mateState === "fall" || mateState === "focus";
      if (hasActiveSpeech || isBlockedState) return;
      if (now - lastActivityAt < PROACTIVE_SPEAK_IDLE_MS) return;
      if (now - lastProactiveSpeakAtRef.current < PROACTIVE_SPEAK_COOLDOWN_MS) return;

      lastProactiveSpeakAtRef.current = now;
      onProactiveSpeakRef.current();
    }, 5_000);

    return () => window.clearInterval(timer);
  }, [enabled, hasActiveSpeech, lastActivityAt, mateState]);
}
