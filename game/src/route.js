// Route planning: turning distance into a fuel decision. The chart and the
// HUD both read from here — how far the current tank reaches, what a leg to
// the target wonder costs, whether a refuel stop belongs on the way, and
// what the sensible next move is after a discovery lands.
import { distanceBetween, nearestBody } from "./world.js";

// Cruising burn, calibrated from real flights with course corrections:
// thrust to speed, coast on drift, brake at the far end, and the small
// burns a pilot spends holding position and dodging storms along the way.
// Engine upgrades lower the burn through ship.fuelEfficiency, so estimates
// follow the fitted ship. A full tank reaches ~5,000 units — one deep leg,
// not the whole sector twice — which is what makes ports worth planning.
const FUEL_PER_UNIT = 0.02;

export function estimateRouteFuel(ship, distance) {
  return Math.max(1, Math.ceil(distance * FUEL_PER_UNIT * ship.fuelEfficiency));
}

export function fuelRangeUnits(ship) {
  return ship.fuel / (FUEL_PER_UNIT * ship.fuelEfficiency);
}

export function compassPoint(dx, dy) {
  const points = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"];
  const index = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  return points[((index % 8) + 8) % 8];
}

// The port worth stopping at on the way to a far target: the station or
// home port that minimises the detour (ship -> port -> target).
export function nearestRefuelStop(world, from, target) {
  let best = null;
  let bestDetour = Infinity;
  for (const body of world.bodies) {
    if (body.kind !== "station" && body.kind !== "home") continue;
    const detour = distanceBetween(from, body) + distanceBetween(body, target);
    if (detour < bestDetour) {
      bestDetour = detour;
      best = body;
    }
  }
  return best;
}

// One route plan to the current target: distance, fuel cost, whether the
// tank covers it, and the refuel stop to use when it does not.
export function planRoute(state) {
  const target = state.world.bodies.find((b) => b.id === state.routeTargetId);
  if (!target) return null;
  const ship = state.ship;
  const distance = Math.round(distanceBetween(ship, target));
  const fuelCost = estimateRouteFuel(ship, distance);
  const reachable = fuelCost <= ship.fuel;
  const stop = reachable ? null : nearestRefuelStop(state.world, ship, target);
  const stopLegFuel = stop ? estimateRouteFuel(ship, Math.round(distanceBetween(ship, stop))) : 0;
  return {
    target,
    distance,
    fuelCost,
    reachable,
    stop,
    stopReachable: stop ? stopLegFuel <= ship.fuel : false,
    heading: compassPoint(target.x - ship.x, target.y - ship.y),
    rangeUnits: Math.round(fuelRangeUnits(ship)),
  };
}

// The line the HUD chip and the discovery card share: where to go next and
// what it costs, in one glance.
export function nextTargetAdvice(state) {
  const plan = planRoute(state);
  if (!plan) return "All wonders charted — head for Home Port Meridian.";
  const name = plan.target.name;
  if (plan.reachable) {
    return `Next: ★ ${name} · ${plan.distance}u ${plan.heading} · ~${plan.fuelCost} fuel — tank covers it`;
  }
  if (plan.stop && plan.stopReachable) {
    return `Next: ★ ${name} · ${plan.distance}u ${plan.heading} · ~${plan.fuelCost} fuel — refuel at ${plan.stop.name} first`;
  }
  return `Next: ★ ${name} · ${plan.distance}u ${plan.heading} · ~${plan.fuelCost} fuel — tank short, find a port`;
}

// Reward preview for the body in survey range, so surveying now vs pushing
// on is a real choice: what this world pays, and what the tank looks like
// after the leg home from it.
export function surveyPreview(state, body) {
  if (!body) return null;
  const homeLeg = Math.round(distanceBetween(body, state.world.home));
  const homeFuel = estimateRouteFuel(state.ship, homeLeg);
  return {
    samples: body.samples,
    coins: body.coins,
    homeFuel,
    homeReachable: homeFuel <= state.ship.fuel,
  };
}

// Nearest port from a point, for low-fuel advice after a discovery.
export function nearestPortAdvice(state) {
  const near = nearestBody(state.world, state.ship, (b) => b.kind === "station" || b.kind === "home");
  if (!near) return "";
  const fuel = estimateRouteFuel(state.ship, Math.round(near.distance));
  return `${near.body.name} ${Math.round(near.distance)}u · ~${fuel} fuel`;
}
