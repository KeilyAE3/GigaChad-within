import { useEffect, useMemo, useState, type CSSProperties, type PointerEventHandler } from "react";
import {
  getCharacterAnimationManifest,
  getAnimationDefinition,
  getAnimationKeys,
  isAnimationAvailable,
  resolveEventAnimationKey,
  resolveCharacterFramePath,
} from "../engine/mateAnimationRegistry";
import { stateToAnimationKey } from "../engine/stateMachine";
import type { MateDirection, MateState, SurfaceType } from "../types";

type AnimationKey = string;

type DesktopMateProps = {
  characterCode: string;
  state: MateState;
  direction: MateDirection;
  surfaceType: SurfaceType;
  size: number;
  visualEvent?: string | null;
  onClick: () => void;
  onPointerDown: PointerEventHandler<HTMLButtonElement>;
  onPointerMove: PointerEventHandler<HTMLButtonElement>;
  onPointerCancel: PointerEventHandler<HTMLButtonElement>;
  onPointerUp: PointerEventHandler<HTMLButtonElement>;
};

const pngModules = import.meta.glob(
  [
    "../assets/character/bocchi_gotoh/**/*.png",
    "../assets/character/blooky/**/*.png",
  ],
  {
    eager: true,
    import: "default",
  },
) as Record<string, string>;

const frameSources = Object.fromEntries(
  Object.entries(pngModules).map(([path, source]) => [path.replace("../assets/character/", ""), source]),
) as Record<string, string>;

const fallbackFrame = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="128" height="128" fill="none"/>
  <circle cx="64" cy="52" r="31" fill="#f7ffff" stroke="#102027" stroke-width="4"/>
  <circle cx="51" cy="50" r="6" fill="#3c8ee8"/>
  <circle cx="77" cy="50" r="6" fill="#3c8ee8"/>
  <path d="M54 68 Q64 76 74 68" fill="none" stroke="#d26b7a" stroke-width="4" stroke-linecap="round"/>
  <path d="M39 76 h50 l12 38 H27z" fill="#ffffff" stroke="#102027" stroke-width="4" stroke-linejoin="round"/>
  <path d="M55 78 h18 v30 H55z" fill="#20242a"/>
  <text x="64" y="123" text-anchor="middle" font-size="10" fill="#4fffe0">missing frame</text>
</svg>
`)}`;

const eventAnimationAliases: Record<string, AnimationKey> = {
  greeting_wave: "greeting_wave",
  user_wave: "greeting_wave",
  wave: "greeting_wave",
  jump_hand_up: "jump_hand_up",
  hands_up_detected: "jump_hand_up",
  hands_up: "jump_hand_up",
  hand_up: "jump_hand_up",
  user_hand_up: "jump_hand_up",
  sleepy_no_face: "sleepy_no_face",
  user_sleepy: "sleepy_no_face",
  user_absent: "sleepy_no_face",
  user_gone_detected: "sleepy_no_face",
  user_bathroom: "sleepy_no_face",
  no_face: "sleepy_no_face",
  face_missing: "sleepy_no_face",
  angry_turtle_neck: "angry_turtle_neck",
  bad_posture: "angry_turtle_neck",
  turtle_neck_detected: "angry_turtle_neck",
  turtle_neck: "angry_turtle_neck",
  posture_bad: "angry_turtle_neck",
  neck_forward: "angry_turtle_neck",
  head_down: "head_down",
  head_down_detected: "head_down",
  focus_low_motion: "focus",
  water_drink: "happy",
  drink_completed: "happy",
  water_drinking: "happy",
  drink_water: "happy",
  happy: "happy",
  game_detected: "dance",
  dancegame_detected: "dance",
  screen_context_detected: "look_around",
  app_detected: "look_around",
  character_touch_head: "shy",
  head_touch: "shy",
  character_touch_body: "surprised",
  body_touch: "surprised",
  character_touch_legs: "pout",
  leg_touch: "pout",
  character_touch: "kira",
};

type MateStyleProperties = CSSProperties & {
  translate?: string;
};

function getAnimationKey(characterCode: string, state: MateState, visualEvent?: string | null): AnimationKey {
  const animationKeys = new Set(getAnimationKeys(characterCode));
  if (state === "drag" || state === "fall" || state === "focus") {
    const animationKey = stateToAnimationKey(state);
    return animationKeys.has(animationKey) && isAnimationAvailable(characterCode, animationKey) ? animationKey : "idle";
  }

  if (visualEvent) {
    const eventAnimationKey = resolveEventAnimationKey(characterCode, eventAnimationAliases[visualEvent] ?? visualEvent);
    if (eventAnimationKey && animationKeys.has(eventAnimationKey) && isAnimationAvailable(characterCode, eventAnimationKey)) {
      return eventAnimationKey;
    }
  }

  const animationKey = stateToAnimationKey(state);
  if (animationKeys.has(animationKey) && isAnimationAvailable(characterCode, animationKey)) return animationKey;
  if (animationKeys.has("wait") && isAnimationAvailable(characterCode, "wait")) return "wait";
  return "idle";
}

function getPresentationState(characterCode: string, state: MateState, animationKey: AnimationKey): MateState {
  if (!isAnimationAvailable(characterCode, stateToAnimationKey(state)) && animationKey === "idle") return "idle";
  return state;
}

function getOrientationClass(state: MateState, surfaceType: SurfaceType) {
  if (state === "crawl-wall-left" || surfaceType === "wall-left") return "on-wall-left";
  if (state === "crawl-wall-right" || surfaceType === "wall-right") return "on-wall-right";
  if (state === "cling-wall") return "is-clinging";
  return "";
}

function shouldFlipFrame(direction: MateDirection, state: MateState, surfaceType: SurfaceType) {
  if (state === "crawl-wall-right" || surfaceType === "wall-right") return false;
  if (state === "crawl-wall-left" || surfaceType === "wall-left") return true;
  return direction === -1;
}

function getFrameSource(characterCode: string, frameName: string) {
  const manifest = getCharacterAnimationManifest(characterCode);
  const idleAnimation = manifest.animations.idle;
  const idleFrame =
    Array.isArray(idleAnimation) ? idleAnimation[0] : idleAnimation && "frames" in idleAnimation ? idleAnimation.frames?.[0] : undefined;
  const idleFrameName = typeof idleFrame === "string" ? idleFrame : typeof idleFrame?.src === "string" ? idleFrame.src : undefined;
  const resolvedIdleFrameName = idleFrameName ? resolveCharacterFramePath(characterCode, idleFrameName) : undefined;
  return frameSources[frameName] ?? (resolvedIdleFrameName ? frameSources[resolvedIdleFrameName] : undefined) ?? fallbackFrame;
}

export function DesktopMate({
  characterCode,
  state,
  direction,
  surfaceType,
  size,
  visualEvent,
  onClick,
  onPointerDown,
  onPointerMove,
  onPointerCancel,
  onPointerUp,
}: DesktopMateProps) {
  const animationKey = getAnimationKey(characterCode, state, visualEvent);
  const animationDefinition = useMemo(() => getAnimationDefinition(characterCode, animationKey), [animationKey, characterCode]);
  const frames = animationDefinition.frames;
  const [frameIndex, setFrameIndex] = useState(0);

  useEffect(() => {
    setFrameIndex(0);
  }, [animationKey]);

  useEffect(() => {
    if (frames.length <= 1) return;

    const currentFrame = frames[Math.min(frameIndex, frames.length - 1)];
    const timer = window.setTimeout(() => {
      setFrameIndex((current) => {
        const nextFrameIndex = current + 1;
        if (nextFrameIndex < frames.length) return nextFrameIndex;
        return animationDefinition.loop ? 0 : current;
      });
    }, Math.max(currentFrame?.durationMs ?? 250, 16));

    return () => window.clearTimeout(timer);
  }, [animationDefinition.loop, frameIndex, frames]);

  const currentFrame = frames[Math.min(frameIndex, frames.length - 1)] ?? frames[0];
  const frameName = currentFrame?.src ?? resolveCharacterFramePath(characterCode, "idle/idle.png");
  const imageUrl = getFrameSource(characterCode, frameName);
  const visualOffset = currentFrame?.visualOffset;
  const presentationState = getPresentationState(characterCode, state, animationKey);
  const presentationSurfaceType = presentationState === state ? surfaceType : "floor";

  return (
    <button
      aria-label={`${getCharacterAnimationManifest(characterCode).name} mascot`}
      className={[
        "mate",
        "image-mate",
        `state-${presentationState}`,
        visualOffset ? "has-visual-offset" : "",
        shouldFlipFrame(direction, presentationState, presentationSurfaceType) ? "flip-x" : "",
        getOrientationClass(presentationState, presentationSurfaceType),
      ]
        .filter(Boolean)
        .join(" ")}
      data-animation={animationKey}
      data-visual-event={visualEvent ?? ""}
      data-frame={frameName}
      data-frame-duration={currentFrame?.durationMs ?? ""}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerCancel={onPointerCancel}
      onPointerUp={onPointerUp}
      style={
        {
          width: size,
          height: size,
          translate: visualOffset ? `${visualOffset.x}px ${visualOffset.y}px` : undefined,
        } as MateStyleProperties
      }
      type="button"
    >
      <img alt="" draggable={false} src={imageUrl} />
    </button>
  );
}
