import characterManifest from "../assets/character/manifest.json";

export type MateAnimationFrame = {
  src: string;
  durationMs: number;
  visualOffset?: { x: number; y: number };
  velocity?: { x: number; y: number };
  anchor?: { x: number; y: number };
};

export type MateAnimationDefinition = {
  key: string;
  loop: boolean;
  next?: string;
  frames: MateAnimationFrame[];
};

type LegacyAnimationDefinition = string[];
type ManifestFrame =
  | string
  | {
      src?: string;
      durationMs?: number;
      visualOffset?: { x?: number; y?: number };
      velocity?: { x?: number; y?: number };
      anchor?: { x?: number; y?: number };
    };
type ManifestAnimationDefinition =
  | LegacyAnimationDefinition
  | {
      enabled?: boolean;
      loop?: boolean;
      next?: string;
      frames?: ManifestFrame[];
    };

const DEFAULT_FRAME_DURATION_MS = 250;
const IDLE_ANIMATION_KEY = "idle";

const rawAnimations = characterManifest.animations as Record<string, ManifestAnimationDefinition | undefined>;
const rawFps = characterManifest.fps as Record<string, number | undefined>;

function getFrameDurationFromFps(animationKey: string) {
  const fps = rawFps[animationKey];
  return typeof fps === "number" && fps > 0 ? Math.round(1000 / fps) : DEFAULT_FRAME_DURATION_MS;
}

function normalizePoint(point: unknown) {
  if (!point || typeof point !== "object") return undefined;
  const maybePoint = point as { x?: unknown; y?: unknown };
  if (typeof maybePoint.x !== "number" || typeof maybePoint.y !== "number") return undefined;
  return { x: maybePoint.x, y: maybePoint.y };
}

function normalizeFrame(frame: ManifestFrame, fallbackDurationMs: number): MateAnimationFrame | undefined {
  if (typeof frame === "string") {
    return { src: frame, durationMs: fallbackDurationMs };
  }

  if (!frame || typeof frame.src !== "string" || frame.src.length === 0) {
    return undefined;
  }

  return {
    src: frame.src,
    durationMs:
      typeof frame.durationMs === "number" && frame.durationMs > 0 ? frame.durationMs : fallbackDurationMs,
    visualOffset: normalizePoint(frame.visualOffset),
    velocity: normalizePoint(frame.velocity),
    anchor: normalizePoint(frame.anchor),
  };
}

function normalizeFrames(animationKey: string, frames: ManifestFrame[] | undefined) {
  const fallbackDurationMs = getFrameDurationFromFps(animationKey);
  return (frames ?? [])
    .map((frame) => normalizeFrame(frame, fallbackDurationMs))
    .filter((frame): frame is MateAnimationFrame => Boolean(frame));
}

function normalizeAnimation(animationKey: string): MateAnimationDefinition | undefined {
  const rawAnimation = rawAnimations[animationKey];
  if (!rawAnimation) return undefined;

  if (Array.isArray(rawAnimation)) {
    return {
      key: animationKey,
      loop: true,
      frames: normalizeFrames(animationKey, rawAnimation),
    };
  }

  if (rawAnimation.enabled === false) {
    return {
      key: animationKey,
      loop: false,
      next: IDLE_ANIMATION_KEY,
      frames: [],
    };
  }

  return {
    key: animationKey,
    loop: rawAnimation.loop ?? true,
    next: rawAnimation.next,
    frames: normalizeFrames(animationKey, rawAnimation.frames),
  };
}

export function isAnimationAvailable(animationKey: string) {
  const normalizedAnimation = normalizeAnimation(animationKey);
  return Boolean(normalizedAnimation && normalizedAnimation.frames.length > 0);
}

export function getAnimationDefinition(animationKey: string): MateAnimationDefinition {
  const normalizedAnimation = normalizeAnimation(animationKey);
  if (normalizedAnimation && normalizedAnimation.frames.length > 0) return normalizedAnimation;

  const idleAnimation = normalizeAnimation(IDLE_ANIMATION_KEY);
  if (idleAnimation && idleAnimation.frames.length > 0) return idleAnimation;

  return {
    key: IDLE_ANIMATION_KEY,
    loop: true,
    frames: [{ src: "idle/idle.png", durationMs: DEFAULT_FRAME_DURATION_MS }],
  };
}

export function getAnimationKeys() {
  return Object.keys(rawAnimations);
}

export { characterManifest as characterAnimationManifest };
