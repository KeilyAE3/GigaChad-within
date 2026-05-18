import { useEffect, useMemo, useState, type PointerEventHandler } from "react";
import characterManifest from "../assets/character/manifest.json";
import { stateToAnimationKey } from "../engine/stateMachine";
import type { MateDirection, MateState, SurfaceType } from "../types";

type AnimationKey = keyof typeof characterManifest.animations;

type DesktopMateProps = {
  state: MateState;
  direction: MateDirection;
  surfaceType: SurfaceType;
  size: number;
  onClick: () => void;
  onOpenSettings: () => void;
  onPointerDown: PointerEventHandler<HTMLButtonElement>;
  onPointerMove: PointerEventHandler<HTMLButtonElement>;
  onPointerCancel: PointerEventHandler<HTMLButtonElement>;
  onPointerUp: PointerEventHandler<HTMLButtonElement>;
};

const pngModules = import.meta.glob("../assets/character/*.png", {
  eager: true,
  import: "default",
}) as Record<string, string>;

const frameSources = Object.fromEntries(
  Object.entries(pngModules).map(([path, source]) => [path.split("/").pop() ?? path, source]),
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

function getAnimationKey(state: MateState): AnimationKey {
  const animationKey = stateToAnimationKey(state);
  return animationKey in characterManifest.animations ? (animationKey as AnimationKey) : "idle";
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

function getFrameSource(frameName: string) {
  return frameSources[frameName] ?? frameSources["idle_1.png"] ?? fallbackFrame;
}

function getAnimationFps(animationKey: AnimationKey) {
  return characterManifest.fps[animationKey] ?? 1;
}

export function DesktopMate({
  state,
  direction,
  surfaceType,
  size,
  onClick,
  onOpenSettings,
  onPointerDown,
  onPointerMove,
  onPointerCancel,
  onPointerUp,
}: DesktopMateProps) {
  const animationKey = getAnimationKey(state);
  const frames = useMemo(() => {
    const manifestFrames = characterManifest.animations[animationKey];
    return manifestFrames.length > 0 ? manifestFrames : characterManifest.animations.idle;
  }, [animationKey]);
  const [frameIndex, setFrameIndex] = useState(0);

  useEffect(() => {
    setFrameIndex(0);
  }, [animationKey]);

  useEffect(() => {
    if (frames.length <= 1) return;

    const fps = getAnimationFps(animationKey);
    const interval = window.setInterval(() => {
      setFrameIndex((current) => (current + 1) % frames.length);
    }, 1000 / Math.max(fps, 1));

    return () => window.clearInterval(interval);
  }, [animationKey, frames.length]);

  const frameName = frames[frameIndex % frames.length] ?? "idle_1.png";
  const imageUrl = getFrameSource(frameName);

  return (
    <button
      aria-label={`${characterManifest.name} 캐릭터`}
      className={[
        "mate",
        "image-mate",
        `state-${state}`,
        shouldFlipFrame(direction, state, surfaceType) ? "flip-x" : "",
        getOrientationClass(state, surfaceType),
      ]
        .filter(Boolean)
        .join(" ")}
      data-animation={animationKey}
      data-frame={frameName}
      onClick={onClick}
      onDoubleClick={onOpenSettings}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerCancel={onPointerCancel}
      onPointerUp={onPointerUp}
      style={{
        width: size,
        height: size,
      }}
      type="button"
    >
      <img alt="" draggable={false} src={imageUrl} />
    </button>
  );
}
