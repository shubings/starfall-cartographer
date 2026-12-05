// The survey ship: thrust-and-inertia flight. Thrust pushes along the held
// direction and burns fuel; with no thrust the ship drifts and slowly settles.
// The nose turns toward the thrust direction (or keeps its drift heading).
import { CONFIG } from "./config.js";

export function createShip() {
  return {
    x: 0, y: 120,           // launch just south of Home Port
    vx: 0, vy: 0,
    angle: -Math.PI / 2,    // nose up
    fuel: CONFIG.startingFuel,
    maxFuel: CONFIG.startingFuel,
    hull: CONFIG.startingHull,
    scanRange: CONFIG.scanBaseRange,
    thrustPower: CONFIG.shipThrust,
    fuelEfficiency: 1,      // multiplier on fuel burn (engine upgrades lower it)
    upgrades: { tank: 0, scan: 0, engine: 0 },
    thrusting: false,
    thrustAngle: -Math.PI / 2,
    flameFlicker: 0,
  };
}

export function shipSpeed(ship) {
  return Math.hypot(ship.vx, ship.vy);
}

function turnToward(current, target, maxStep) {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  if (Math.abs(diff) <= maxStep) return target;
  return current + Math.sign(diff) * maxStep;
}

// Advance the ship one step. thrustVec is {x, y} with magnitude 0..1 (zero
// means drift). Returns events the caller may announce: { outOfFuel }.
export function updateShip(ship, thrustVec, dt, time) {
  const events = { outOfFuel: false };
  const magnitude = Math.hypot(thrustVec.x, thrustVec.y);
  ship.thrusting = false;

  if (magnitude > 0.01) {
    if (ship.fuel > 0) {
      const nx = thrustVec.x / magnitude;
      const ny = thrustVec.y / magnitude;
      const power = ship.thrustPower * Math.min(1, magnitude);
      ship.vx += nx * power * dt;
      ship.vy += ny * power * dt;
      ship.fuel = Math.max(0, ship.fuel - CONFIG.fuelBurnPerSecond * ship.fuelEfficiency * dt);
      if (ship.fuel === 0) events.outOfFuel = true;
      ship.thrusting = true;
      ship.thrustAngle = Math.atan2(ny, nx);
      ship.angle = turnToward(ship.angle, ship.thrustAngle, 6.5 * dt);
    }
  } else if (shipSpeed(ship) > 12) {
    // Coasting: keep the nose on the drift heading.
    ship.angle = turnToward(ship.angle, Math.atan2(ship.vy, ship.vx), 2.2 * dt);
  }

  // Gentle drag, then the speed cap, then integrate position.
  const dragFactor = Math.max(0, 1 - CONFIG.shipDrag * dt);
  ship.vx *= dragFactor;
  ship.vy *= dragFactor;
  const speed = shipSpeed(ship);
  if (speed > CONFIG.shipMaxSpeed) {
    const scale = CONFIG.shipMaxSpeed / speed;
    ship.vx *= scale;
    ship.vy *= scale;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;

  // Soft sector boundary: push back toward the charted area.
  const distFromCenter = Math.hypot(ship.x, ship.y);
  if (distFromCenter > CONFIG.sectorRadius) {
    const scale = CONFIG.sectorRadius / distFromCenter;
    ship.x *= scale;
    ship.y *= scale;
    const radial = (ship.vx * ship.x + ship.vy * ship.y) / (CONFIG.sectorRadius * CONFIG.sectorRadius);
    if (radial > 0) {
      ship.vx -= radial * ship.x;
      ship.vy -= radial * ship.y;
    }
  }

  ship.flameFlicker = ship.thrusting ? 0.75 + 0.25 * Math.sin(time * 31) * Math.cos(time * 17) : 0;
  return events;
}

// Brake assist used by the screenshot autopilot (and available as the X key):
// thrust against the current velocity until nearly stopped.
export function brakeVector(ship) {
  const speed = shipSpeed(ship);
  if (speed < 4) return { x: 0, y: 0 };
  return { x: -ship.vx / speed, y: -ship.vy / speed };
}
