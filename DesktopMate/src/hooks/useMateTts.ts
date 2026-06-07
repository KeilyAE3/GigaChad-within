import { useEffect } from "react";

type UseMateTtsOptions = {
  enabled: boolean;
  text?: string | null;
  lang?: string;
  rate?: number;
  pitch?: number;
  volume?: number;
  cancelOnNewSpeech?: boolean;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function useMateTts({
  cancelOnNewSpeech = true,
  enabled,
  lang = "ko-KR",
  pitch = 1,
  rate = 1,
  text,
  volume = 1,
}: UseMateTtsOptions) {
  useEffect(() => {
    if (!enabled) return;

    const speechText = text?.trim();
    if (!speechText) return;

    const speechSynthesis = window.speechSynthesis;
    if (!speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") return;

    try {
      if (cancelOnNewSpeech) speechSynthesis.cancel();

      // Keep renderer-side browser TTS lightweight. Longer text can be chunked later if needed.
      const utterance = new SpeechSynthesisUtterance(speechText.slice(0, 300));
      utterance.lang = lang;
      utterance.rate = clamp(rate, 0.5, 2);
      utterance.pitch = clamp(pitch, 0, 2);
      utterance.volume = clamp(volume, 0, 1);
      speechSynthesis.speak(utterance);
    } catch {
      // TTS is optional; speech bubble rendering and event handling must keep working.
    }

    return () => {
      if (!cancelOnNewSpeech) return;
      try {
        speechSynthesis.cancel();
      } catch {
        // Ignore browser TTS cleanup failures.
      }
    };
  }, [cancelOnNewSpeech, enabled, lang, pitch, rate, text, volume]);
}
