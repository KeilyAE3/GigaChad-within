import { useMemo } from "react";
import { applyGravity, clampBodyToBounds, type PhysicsBody, type PhysicsBounds } from "../engine/physics";

export function usePhysics(body: PhysicsBody, bounds: PhysicsBounds) {
  return useMemo(
    () => ({
      fallingBody: applyGravity(body, bounds),
      clampedBody: clampBodyToBounds(body, bounds),
    }),
    [body, bounds],
  );
}
