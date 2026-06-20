import type { MateDirection, MateSnapshot, MateState, SurfaceType } from "../types";
import { isAnimationAvailable } from "./mateAnimationRegistry";

export type MateEvent =
  | { type: "idle" }
  | { type: "walk" }
  | { type: "sit" }
  | { type: "kira" }
  | { type: "sleepy_no_face" }
  | { type: "wake_up" }
  | { type: "reach-wall"; wall: Extract<SurfaceType, "wall-left" | "wall-right"> }
  | { type: "crawl-wall"; wall: Extract<SurfaceType, "wall-left" | "wall-right"> }
  | { type: "cling-wall" }
  | { type: "fall" }
  | { type: "landing" }
  | { type: "drag" }
  | { type: "talk" }
  | { type: "focus"; enabled: boolean };

export const mateAnimationStates: MateState[] = [
  "idle",
  "walk",
  "sit",
  "kira",
  "sleepy_no_face",
  "wake_up",
  "crawl-wall-left",
  "crawl-wall-right",
  "cling-wall",
  "fall",
  "landing",
  "drag",
  "talk",
  "focus",
];

export function transitionMateState(snapshot: MateSnapshot, event: MateEvent): MateSnapshot {
  if (event.type === "focus") {
    return {
      ...snapshot,
      state: event.enabled ? "focus" : "walk",
      surfaceType: event.enabled ? snapshot.surfaceType : "floor",
    };
  }

  if (snapshot.state === "focus" && event.type !== "drag") return snapshot;

  if (event.type === "reach-wall" || event.type === "crawl-wall") {
    const state = event.wall === "wall-left" ? "crawl-wall-left" : "crawl-wall-right";
    if (!isAnimationAvailable(state)) return { ...snapshot, state: "idle", surfaceType: "floor" };
    const direction: MateDirection = event.wall === "wall-left" ? 1 : -1;
    return { state, direction, surfaceType: event.wall };
  }

  if (event.type === "cling-wall") {
    if (!isAnimationAvailable("cling-wall")) return { ...snapshot, state: "idle", surfaceType: "floor" };
    return { ...snapshot, state: "cling-wall" };
  }

  if (event.type === "fall") {
    return { ...snapshot, state: "fall", surfaceType: "floor" };
  }

  if (event.type === "landing") {
    return { ...snapshot, state: "landing", surfaceType: "floor" };
  }

  if (event.type === "drag") {
    return { ...snapshot, state: "drag" };
  }

  if (event.type === "talk") {
    return { ...snapshot, state: "talk" };
  }

  return {
    ...snapshot,
    state: event.type,
    surfaceType: "floor",
  };
}

export function stateToAnimationKey(state: MateState) {
  return state;
}

export function isWallState(state: MateState) {
  return state === "crawl-wall-left" || state === "crawl-wall-right" || state === "cling-wall";
}
