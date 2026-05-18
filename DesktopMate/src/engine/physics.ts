export type PhysicsBody = {
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
};

export type PhysicsBounds = {
  minX: number;
  maxX: number;
  floorY: number;
  minY: number;
};

export type GravityOptions = {
  gravity?: number;
  maxVelocityY?: number;
};

export function applyGravity(body: PhysicsBody, bounds: PhysicsBounds, options: GravityOptions = {}) {
  const velocityY = Math.min(body.velocityY + (options.gravity ?? 2.4), options.maxVelocityY ?? 30);
  const y = Math.min(body.y + velocityY, bounds.floorY);

  return {
    ...body,
    y,
    velocityY: y >= bounds.floorY ? 0 : velocityY,
  };
}

export function isOnFloor(body: PhysicsBody, bounds: PhysicsBounds) {
  return body.y >= bounds.floorY;
}

export function clampBodyToBounds(body: PhysicsBody, bounds: PhysicsBounds) {
  return {
    ...body,
    x: Math.min(Math.max(body.x, bounds.minX), bounds.maxX),
    y: Math.min(Math.max(body.y, bounds.minY), bounds.floorY),
  };
}
