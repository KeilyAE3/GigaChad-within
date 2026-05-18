import { emit } from "@tauri-apps/api/event";
import { warn } from "tauri-plugin-log-api";
import {
    DispatchType,
    EventType,
    ExternalPetEventPayload,
} from "../types/IEvents";

export const normalizePetEventPayload = (
    payload: ExternalPetEventPayload
): ExternalPetEventPayload | null => {
    const eventType = payload.eventType.trim();

    if (!eventType) return null;

    return {
        ...payload,
        dispatchType: payload.dispatchType ?? DispatchType.TriggerPetBehavior,
        eventType,
        intensity:
            payload.intensity === undefined
                ? undefined
                : clampIntensity(payload.intensity),
        source: payload.source?.trim() || "unknown",
        timestamp: payload.timestamp ?? Date.now(),
    };
};

export const emitPetEvent = async (
    payload: ExternalPetEventPayload
): Promise<void> => {
    const normalizedPayload = normalizePetEventPayload(payload);

    if (!normalizedPayload) {
        await warn("Skipped pet event emit: eventType is required.");
        return;
    }

    await emit(EventType.ExternalEventToPetOverlay, normalizedPayload);
};

const clampIntensity = (intensity: number): number => {
    if (!Number.isFinite(intensity)) return 0;

    return Math.min(Math.max(intensity, 0), 1);
};
