// World generation and expedition rules: the seeded sector chart, the bodies
// in it (planets, ruins, signals, stations, wonders), storm zones, survey
// rewards, and station upgrade effects. No drawing and no browser code here.
import { CONFIG, UPGRADES, upgradeCost } from "./config.js";
import { makeRng, generateBodyName } from "./random.js";

// Planet visual families. render.js turns these palettes into spheres.
export const PLANET_KINDS = [
  { kind: "ocean", label: "Ocean world", base: "#2b6cb0", light: "#7dd3fc", dark: "#123a63", band: "#bfdbfe", cap: "#f8fafc" },
  { kind: "desert", label: "Desert world", base: "#c2782e", light: "#f6c177", dark: "#6b3a12", band: "#e8a04c", cap: "#fde68a" },
  { kind: "ice", label: "Ice world", base: "#9fd8e8", light: "#e0f7ff", dark: "#3d7ea6", band: "#ffffff", cap: "#ffffff" },
  { kind: "verdant", label: "Verdant world", base: "#3f9e4d", light: "#a7e08b", dark: "#1d5527", band: "#d9f99d", cap: "#f8fafc" },
  { kind: "ember", label: "Ember world", base: "#b33a2b", light: "#ff9a62", dark: "#571d16", band: "#ffd166", cap: "#3f3f46" },
  { kind: "violet", label: "Violet world", base: "#7c4dbd", light: "#c4b5fd", dark: "#3b2166", band: "#e9d5ff", cap: "#f5f3ff" },
];

export const WONDER_DEFS = [
  { wonderKind: "ringed", name: "Aurelia Prime", label: "Ringed Giant — Wonder", angle: -0.9, distance: 1650 },
  { wonderKind: "pulsar", name: "Vigil Pulsar", label: "Pulsar — Wonder", angle: 2.2, distance: 1750 },
  { wonderKind: "ark", name: "Ancient Ark of Thren", label: "Ancient Ark — Wonder", angle: 4.1, distance: 1580 },
];

let nextBodyId = 1;

function makeBody(fields) {
  return {
    id: nextBodyId++,
    kind: "planet",          // planet | ruin | signal | station | home | wonder
    wonderKind: null,
    name: "",
    label: "",
    x: 0, y: 0,
    radius: 40,
    planet: null,            // palette entry for planets
    ringed: false,
    seed: 0,                 // per-body visual seed (bands, clouds)
    state: "hidden",         // hidden | blip | identified | surveyed | rescued | expired
    surveyProgress: 0,
    rescueProgress: 0,
    deadlineSol: -1,         // beacons only: sols-left value at which life support ends
    samples: 0,
    coins: 0,
    ...fields,
  };
}

function placeAt(rng, angle, distance, jitter) {
  const a = angle + rng.range(-jitter, jitter);
  const d = distance + rng.range(-jitter * 220, jitter * 220);
  return { x: Math.cos(a) * d, y: Math.sin(a) * d };
}

function farEnough(candidate, bodies, minGap) {
  for (const b of bodies) {
    const dx = candidate.x - b.x;
    const dy = candidate.y - b.y;
    if (dx * dx + dy * dy < minGap * minGap) return false;
  }
  return true;
}

// Build the whole sector chart from a seed. The layout is hand-shaped (a safe
// home cluster, mid-ring stations, far wonders behind storms) but every exact
// position, name, palette, and reward comes from the seeded stream.
export function createWorld(seed) {
  nextBodyId = 1;
  const rng = makeRng(seed);
  const usedNames = new Set();
  const bodies = [];

  const home = makeBody({
    kind: "home", name: CONFIG.homePortName, label: "Home Port",
    x: 0, y: 0, radius: 46, state: "identified", seed: rng.int(1, 1e9),
  });
  bodies.push(home);
  usedNames.add(home.name);

  // Wonders first, far out, so later placement can keep clear of them.
  for (const def of WONDER_DEFS) {
    const pos = placeAt(rng, def.angle, def.distance, 0.12);
    const reward = CONFIG.rewards.wonder;
    bodies.push(makeBody({
      kind: "wonder", wonderKind: def.wonderKind, name: def.name, label: def.label,
      x: pos.x, y: pos.y,
      radius: def.wonderKind === "ringed" ? 78 : def.wonderKind === "pulsar" ? 34 : 52,
      planet: PLANET_KINDS[3], ringed: def.wonderKind === "ringed",
      seed: rng.int(1, 1e9),
      samples: rng.int(reward[0], reward[1]), coins: rng.int(reward[2], reward[3]),
    }));
    usedNames.add(def.name);
  }

  // Escort planets: two worlds in orbit near each wonder, so the deep sector
  // rewards the trip out and every wonder approach has charted company.
  // Escorts wear deliberately distinct palettes (ocean, ember, ice...) so a
  // wonder approach reads as three different places in one frame. The rng
  // pick still runs to keep the seeded stream identical; the rotation below
  // only overrides which palette the escort wears.
  const escortPalettes = [PLANET_KINDS[0], PLANET_KINDS[4], PLANET_KINDS[2], PLANET_KINDS[5], PLANET_KINDS[1], PLANET_KINDS[3]];
  let escortIndex = 0;
  for (const wonder of bodies.filter((b) => b.kind === "wonder")) {
    // Escorts sit on the home-facing approach side, fanned ±30 degrees, so a
    // pilot arriving from Home Port meets charted company before the wonder.
    const approachAngle = Math.atan2(-wonder.y, -wonder.x);
    for (let i = 0; i < 2; i++) {
      let pos = null;
      for (let attempt = 0; attempt < 60 && !pos; attempt++) {
        const a = approachAngle + (i === 0 ? -0.52 : 0.48) + rng.range(-0.12, 0.12);
        const d = rng.range(390, 540);
        const candidate = { x: wonder.x + Math.cos(a) * d, y: wonder.y + Math.sin(a) * d };
        if (Math.hypot(candidate.x, candidate.y) < CONFIG.sectorRadius - 120 && farEnough(candidate, bodies, 240)) pos = candidate;
      }
      if (!pos) continue;
      rng.pick(PLANET_KINDS); // keep the seeded stream; palette comes from the rotation
      const palette = escortPalettes[escortIndex % escortPalettes.length];
      escortIndex += 1;
      const reward = CONFIG.rewards.planet;
      bodies.push(makeBody({
        kind: "planet", name: generateBodyName(rng, usedNames), label: palette.label,
        x: pos.x, y: pos.y, radius: rng.range(30, 52),
        planet: palette, ringed: rng.chance(0.2), seed: rng.int(1, 1e9),
        samples: rng.int(reward[0], reward[1]), coins: rng.int(reward[2], reward[3]),
      }));
    }
  }

  // Stations: refuel / repair / upgrade stops on the mid ring.
  const stationNames = ["Waystation Kestrel", "Depot Lumen", "Port Sable", "Relay Thistledown"];
  for (let i = 0; i < stationNames.length; i++) {
    let pos = null;
    for (let attempt = 0; attempt < 60 && !pos; attempt++) {
      const candidate = placeAt(rng, (i / stationNames.length) * Math.PI * 2 + 0.5, rng.range(620, 1150), 0.3);
      if (farEnough(candidate, bodies, 340)) pos = candidate;
    }
    if (!pos) pos = placeAt(rng, i * 1.7, 850, 0.1);
    bodies.push(makeBody({
      kind: "station", name: stationNames[i], label: "Station — dock to refuel & upgrade",
      x: pos.x, y: pos.y, radius: 34, state: "identified", seed: rng.int(1, 1e9),
    }));
    usedNames.add(stationNames[i]);
  }

  // Planets: a welcoming cluster near home, then a spread across the sector.
  const planetSpots = [];
  for (let i = 0; i < 5; i++) planetSpots.push(rng.range(430, 780));
  for (let i = 0; i < 13; i++) planetSpots.push(rng.range(700, 1900));
  for (const distance of planetSpots) {
    let pos = null;
    for (let attempt = 0; attempt < 80 && !pos; attempt++) {
      const candidate = placeAt(rng, rng.angle(), distance, 0.05);
      if (farEnough(candidate, bodies, 300)) pos = candidate;
    }
    if (!pos) continue;
    const palette = rng.pick(PLANET_KINDS);
    const reward = CONFIG.rewards.planet;
    bodies.push(makeBody({
      kind: "planet", name: generateBodyName(rng, usedNames), label: palette.label,
      x: pos.x, y: pos.y, radius: rng.range(30, 58),
      planet: palette, ringed: rng.chance(0.18), seed: rng.int(1, 1e9),
      samples: rng.int(reward[0], reward[1]), coins: rng.int(reward[2], reward[3]),
    }));
  }

  // Ruins and signals: smaller finds between the planets.
  const smallFinds = [
    ...Array.from({ length: 4 }, () => ({ kind: "ruin", label: "Ancient Ruin" })),
    ...Array.from({ length: 4 }, () => ({ kind: "signal", label: "Faint Signal" })),
  ];
  for (const find of smallFinds) {
    let pos = null;
    for (let attempt = 0; attempt < 80 && !pos; attempt++) {
      const candidate = placeAt(rng, rng.angle(), rng.range(480, 1650), 0.05);
      if (farEnough(candidate, bodies, 260)) pos = candidate;
    }
    if (!pos) continue;
    const reward = CONFIG.rewards[find.kind];
    bodies.push(makeBody({
      kind: find.kind, name: generateBodyName(rng, usedNames), label: find.label,
      x: pos.x, y: pos.y, radius: find.kind === "ruin" ? 30 : 22,
      seed: rng.int(1, 1e9),
      samples: rng.int(reward[0], reward[1]), coins: rng.int(reward[2], reward[3]),
    }));
  }

  // Distress beacons: stranded crews in the mid-to-deep sector. Each one
  // broadcasts until its life support gives out (deadlineSol counts the
  // expedition clock down), so a rescue is a race against the sols.
  const beaconCrews = ["SSV Larkspur", "Ore Hauler Brine", "Survey Pod Kite", "Tender Mothwing"];
  for (let i = 0; i < CONFIG.beaconCount; i++) {
    let pos = null;
    for (let attempt = 0; attempt < 80 && !pos; attempt++) {
      const candidate = placeAt(rng, rng.angle(), rng.range(700, 1750), 0.05);
      if (farEnough(candidate, bodies, 300)) pos = candidate;
    }
    if (!pos) continue;
    bodies.push(makeBody({
      kind: "beacon", name: beaconCrews[i % beaconCrews.length], label: "Distress Beacon — rescue the crew",
      x: pos.x, y: pos.y, radius: 20,
      seed: rng.int(1, 1e9),
      samples: rng.int(CONFIG.beaconRewardSamples[0], CONFIG.beaconRewardSamples[1]),
      coins: rng.int(CONFIG.beaconRewardCoins[0], CONFIG.beaconRewardCoins[1]),
      deadlineSol: CONFIG.startingSols - CONFIG.beaconLifetimeSols - i * 6,
    }));
  }

  // Storm zones guard the deep sector: shaded regions that drain hull.
  const storms = [];
  for (let i = 0; i < 3; i++) {
    const pos = placeAt(rng, WONDER_DEFS[i].angle + 0.55, rng.range(950, 1350), 0.15);
    storms.push({ x: pos.x, y: pos.y, radius: rng.range(240, 360), seed: rng.int(1, 1e9) });
  }

  // Nebula backdrop blobs and the parallax starfield (visual only, seeded).
  const nebulae = [];
  const nebulaColors = ["#312e81", "#134e4a", "#581c87", "#7c2d12", "#1e3a5f"];
  for (let i = 0; i < 9; i++) {
    nebulae.push({
      x: rng.range(-CONFIG.sectorRadius, CONFIG.sectorRadius),
      y: rng.range(-CONFIG.sectorRadius, CONFIG.sectorRadius),
      radius: rng.range(320, 760),
      color: rng.pick(nebulaColors),
      alpha: rng.range(0.13, 0.26),
    });
  }
  const stars = [];
  for (let layer = 0; layer < 3; layer++) {
    for (let i = 0; i < 260; i++) {
      stars.push({
        x: rng.range(-CONFIG.sectorRadius * 1.3, CONFIG.sectorRadius * 1.3),
        y: rng.range(-CONFIG.sectorRadius * 1.3, CONFIG.sectorRadius * 1.3),
        layer,
        size: rng.range(0.7, layer === 2 ? 2.6 : 1.7),
        twinkle: rng.range(0, Math.PI * 2),
      });
    }
  }

  return { seed, bodies, storms, nebulae, stars, home };
}

// --- Expedition rules -------------------------------------------------------

export function distanceBetween(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

export function nearestBody(world, point, predicate) {
  let best = null;
  let bestDist = Infinity;
  for (const body of world.bodies) {
    if (predicate && !predicate(body)) continue;
    const d = distanceBetween(point, body);
    if (d < bestDist) { bestDist = d; best = body; }
  }
  return best ? { body: best, distance: bestDist } : null;
}

export function bodiesInScanRange(world, origin, range) {
  return world.bodies
    .filter((b) => b.state === "hidden" && distanceBetween(origin, b) <= range)
    .sort((a, b) => distanceBetween(origin, a) - distanceBetween(origin, b));
}

export function wondersSurveyed(world) {
  return world.bodies.filter((b) => b.kind === "wonder" && b.state === "surveyed").length;
}

export function surveyedBodies(world) {
  return world.bodies.filter((b) => b.state === "surveyed");
}

export function nearestUnsurveyedWonder(world, point) {
  return nearestBody(world, point, (b) => b.kind === "wonder" && b.state !== "surveyed");
}

export function insideStorm(world, point) {
  for (const storm of world.storms) {
    if (distanceBetween(point, storm) < storm.radius) return storm;
  }
  return null;
}

// Complete a survey: mark the body, return its rewards for the caller to bank.
export function completeSurvey(body) {
  body.state = "surveyed";
  body.surveyProgress = 1;
  return { samples: body.samples, coins: body.coins };
}

// Apply one station purchase to the ship/expedition. Returns a result string
// for the UI, or null when the purchase cannot happen.
export function applyStationPurchase(state, actionId) {
  const ship = state.ship;
  if (actionId === "refuel") {
    if (ship.fuel >= ship.maxFuel - 0.5) return "Tank already full.";
    if (state.coins < CONFIG.refuelCost) return "Not enough starcoins to refuel.";
    state.coins -= CONFIG.refuelCost;
    ship.fuel = ship.maxFuel;
    return "Fuel tanks topped up.";
  }
  if (actionId === "repair") {
    if (ship.hull >= CONFIG.startingHull - 0.5) return "Hull already sound.";
    if (state.coins < CONFIG.repairCost) return "Not enough starcoins for repairs.";
    state.coins -= CONFIG.repairCost;
    ship.hull = Math.min(CONFIG.startingHull, ship.hull + CONFIG.repairAmount);
    return `Hull patched (+${CONFIG.repairAmount}).`;
  }
  const upgrade = UPGRADES.find((u) => u.id === actionId);
  if (!upgrade) return null;
  const level = ship.upgrades[upgrade.id] || 0;
  if (level >= upgrade.maxLevel) return `${upgrade.name} is fully fitted.`;
  const cost = upgradeCost(upgrade, level);
  if (state.coins < cost) return `Need ${cost} starcoins for ${upgrade.name}.`;
  state.coins -= cost;
  ship.upgrades[upgrade.id] = level + 1;
  if (upgrade.id === "tank") {
    ship.maxFuel += 45;
    ship.fuel = ship.maxFuel;
  } else if (upgrade.id === "scan") {
    ship.scanRange += 160;
  } else if (upgrade.id === "engine") {
    ship.thrustPower *= 1.22;
    ship.fuelEfficiency *= 0.88;
  }
  return `${upgrade.name} fitted (level ${level + 1}).`;
}

// True while the Vigil Pulsar's beam sweep is in its survey window: the
// survey array can only lock on in rhythm with the pulses.
export function pulsarBeamAligned(time) {
  return (time % CONFIG.pulsarBeamPeriodSeconds) < CONFIG.pulsarBeamWindowSeconds;
}

// Beacons still broadcasting and not yet rescued.
export function activeBeacons(world) {
  return world.bodies.filter((b) => b.kind === "beacon" && b.state !== "rescued" && b.state !== "expired");
}

// Complete a rescue: mark the beacon, return its rewards for the caller.
export function completeRescue(body) {
  body.state = "rescued";
  body.rescueProgress = 1;
  return { samples: body.samples, coins: body.coins };
}

// Final expedition score for the settlement rating. Expert expeditions
// bank a multiplier for beating the tighter clock.
export function expeditionScore(state) {
  const base =
    state.samples * 10 +
    state.coins +
    Math.max(0, state.sols) * 15 +
    Math.max(0, state.ship.hull) * 2 +
    wondersSurveyed(state.world) * 100 +
    (state.rescues || 0) * CONFIG.beaconScoreEach;
  const multiplier = state.difficulty ? state.difficulty.scoreMultiplier : 1;
  return Math.round(base * multiplier);
}
