import type { Surface, SurfaceType } from "../types";
import type { PhysicsBody, PhysicsBounds } from "./physics";

export type SurfaceMapBounds = {
  width: number;
  height: number;
};

export function createSurfaceMap(bounds: SurfaceMapBounds): Surface[] {
  return [
    {
      id: "floor",
      type: "floor",
      x: 0,
      y: bounds.height,
      width: bounds.width,
      height: 1,
    },
    {
      id: "wall-left",
      type: "wall-left",
      x: 0,
      y: 0,
      width: 1,
      height: bounds.height,
    },
    {
      id: "wall-right",
      type: "wall-right",
      x: bounds.width,
      y: 0,
      width: 1,
      height: bounds.height,
    },
  ];
}

export function getSurfaceByType(surfaces: Surface[], type: SurfaceType) {
  return surfaces.find((surface) => surface.type === type) ?? surfaces[0];
}

export function getCurrentSurfaceType(body: PhysicsBody, bounds: PhysicsBounds): SurfaceType {
  if (body.x <= bounds.minX) return "wall-left";
  if (body.x >= bounds.maxX) return "wall-right";
  return "floor";
}
