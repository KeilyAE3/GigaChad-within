import { useMemo } from "react";
import { createSurfaceMap } from "../engine/surfaces";

export function useSurfaceMap(width: number, height: number) {
  return useMemo(() => createSurfaceMap({ width, height }), [height, width]);
}
