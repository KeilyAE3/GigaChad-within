import blookyManifest from "../assets/character/blooky/manifest.json";
import bocchiManifest from "../assets/character/bocchi_gotoh/manifest.json";
import { defaultCharacterCode, normalizeCharacterCode } from "../characters/characterCatalog";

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
      variants?: ManifestAnimationVariant[];
    };
type ManifestAnimationVariant =
  | LegacyAnimationDefinition
  | {
      enabled?: boolean;
      loop?: boolean;
      next?: string;
      frames?: ManifestFrame[];
    };
type CharacterManifest = {
  name: string;
  defaultScale?: number;
  anchor?: { x: number; y: number };
  frameSize?: { width: number; height: number };
  animations: Record<string, ManifestAnimationDefinition | undefined>;
  fps: Record<string, number | undefined>;
  eventAliases?: Record<string, string | undefined>;
};

const DEFAULT_FRAME_DURATION_MS = 250;
const IDLE_ANIMATION_KEY = "idle";
const FALLBACK_ANIMATION_KEYS = ["wait", IDLE_ANIMATION_KEY];

const characterManifests: Record<string, CharacterManifest> = {
  bocchi_gotoh: bocchiManifest as CharacterManifest,
  blooky: blookyManifest as CharacterManifest,
};

function getCharacterManifest(characterCode = defaultCharacterCode): CharacterManifest {
  return characterManifests[normalizeCharacterCode(characterCode)] ?? characterManifests[defaultCharacterCode];
}

function getRawAnimations(characterCode = defaultCharacterCode) {
  return getCharacterManifest(characterCode).animations as Record<string, ManifestAnimationDefinition | undefined>;
}

function getRawFps(characterCode = defaultCharacterCode) {
  return getCharacterManifest(characterCode).fps as Record<string, number | undefined>;
}

function getFrameDurationFromFps(characterCode: string, animationKey: string) {
  const fps = getRawFps(characterCode)[animationKey];
  return typeof fps === "number" && fps > 0 ? Math.round(1000 / fps) : DEFAULT_FRAME_DURATION_MS;
}

function normalizePoint(point: unknown) {
  if (!point || typeof point !== "object") return undefined;
  const maybePoint = point as { x?: unknown; y?: unknown };
  if (typeof maybePoint.x !== "number" || typeof maybePoint.y !== "number") return undefined;
  return { x: maybePoint.x, y: maybePoint.y };
}

function resolveCharacterFramePath(characterCode: string, src: string) {
  const normalizedCharacterCode = normalizeCharacterCode(characterCode);
  return src.startsWith(`${normalizedCharacterCode}/`) ? src : `${normalizedCharacterCode}/${src}`;
}

function normalizeFrame(characterCode: string, frame: ManifestFrame, fallbackDurationMs: number): MateAnimationFrame | undefined {
  if (typeof frame === "string") {
    return { src: resolveCharacterFramePath(characterCode, frame), durationMs: fallbackDurationMs };
  }

  if (!frame || typeof frame.src !== "string" || frame.src.length === 0) {
    return undefined;
  }

  return {
    src: resolveCharacterFramePath(characterCode, frame.src),
    durationMs:
      typeof frame.durationMs === "number" && frame.durationMs > 0 ? frame.durationMs : fallbackDurationMs,
    visualOffset: normalizePoint(frame.visualOffset),
    velocity: normalizePoint(frame.velocity),
    anchor: normalizePoint(frame.anchor),
  };
}

function normalizeFrames(characterCode: string, animationKey: string, frames: ManifestFrame[] | undefined) {
  const fallbackDurationMs = getFrameDurationFromFps(characterCode, animationKey);
  return (frames ?? [])
    .map((frame) => normalizeFrame(characterCode, frame, fallbackDurationMs))
    .filter((frame): frame is MateAnimationFrame => Boolean(frame));
}

function chooseAnimationVariant(rawAnimation: { variants?: ManifestAnimationVariant[] }) {
  const variants = rawAnimation.variants?.filter((variant) => {
    if (!variant) return false;
    if (Array.isArray(variant)) return variant.length > 0;
    return variant.enabled !== false && Array.isArray(variant.frames) && variant.frames.length > 0;
  });

  if (!variants || variants.length === 0) return undefined;
  return variants[Math.floor(Math.random() * variants.length)];
}

function normalizeAnimation(characterCode: string, animationKey: string): MateAnimationDefinition | undefined {
  const rawAnimations = getRawAnimations(characterCode);
  const rawAnimation = rawAnimations[animationKey];
  if (!rawAnimation) return undefined;

  if (Array.isArray(rawAnimation)) {
    return {
      key: animationKey,
      loop: true,
      frames: normalizeFrames(characterCode, animationKey, rawAnimation),
    };
  }

  const selectedVariant = chooseAnimationVariant(rawAnimation);
  if (selectedVariant) {
    if (Array.isArray(selectedVariant)) {
      return {
        key: animationKey,
        loop: true,
        frames: normalizeFrames(characterCode, animationKey, selectedVariant),
      };
    }

    return {
      key: animationKey,
      loop: selectedVariant.loop ?? rawAnimation.loop ?? true,
      next: selectedVariant.next ?? rawAnimation.next,
      frames: normalizeFrames(characterCode, animationKey, selectedVariant.frames),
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
    frames: normalizeFrames(characterCode, animationKey, rawAnimation.frames),
  };
}

export function isAnimationAvailable(characterCodeOrAnimationKey: string, animationKey?: string) {
  const characterCode = animationKey ? characterCodeOrAnimationKey : defaultCharacterCode;
  const nextAnimationKey = animationKey ?? characterCodeOrAnimationKey;
  const normalizedAnimation = normalizeAnimation(normalizeCharacterCode(characterCode), nextAnimationKey);
  return Boolean(normalizedAnimation && normalizedAnimation.frames.length > 0);
}

export function getAnimationDefinition(characterCodeOrAnimationKey: string, animationKey?: string): MateAnimationDefinition {
  const characterCode = normalizeCharacterCode(animationKey ? characterCodeOrAnimationKey : defaultCharacterCode);
  const nextAnimationKey = animationKey ?? characterCodeOrAnimationKey;
  const normalizedAnimation = normalizeAnimation(characterCode, nextAnimationKey);
  if (normalizedAnimation && normalizedAnimation.frames.length > 0) return normalizedAnimation;

  for (const fallbackKey of FALLBACK_ANIMATION_KEYS) {
    const fallbackAnimation = normalizeAnimation(characterCode, fallbackKey);
    if (fallbackAnimation && fallbackAnimation.frames.length > 0) return fallbackAnimation;
  }

  return {
    key: IDLE_ANIMATION_KEY,
    loop: true,
    frames: [{ src: resolveCharacterFramePath(characterCode, "idle/idle.png"), durationMs: DEFAULT_FRAME_DURATION_MS }],
  };
}

export function getAnimationKeys(characterCode = defaultCharacterCode) {
  return Object.keys(getRawAnimations(characterCode));
}

export function getCharacterAnimationManifest(characterCode = defaultCharacterCode) {
  return getCharacterManifest(characterCode);
}

export function resolveEventAnimationKey(characterCode: string, eventType: string) {
  const manifest = getCharacterManifest(characterCode);
  return manifest.eventAliases?.[eventType] ?? eventType;
}

export { resolveCharacterFramePath };
export { bocchiManifest as characterAnimationManifest };
