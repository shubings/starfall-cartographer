// Starfall Cartographer — central tuning constants for the whole game.
// Everything balance-related lives here so the expedition economy is easy to read.

export const CONFIG = {
  sectorRadius: 2150,
  homePortName: "Home Port Meridian",

  startingSols: 90,
  solSeconds: 2.5,

  // Expedition difficulty, chosen on the title screen (keys 1 / 2).
  // Expert trades a tighter clock for a score multiplier at settlement.
  difficulties: {
    standard: { id: "standard", name: "Standard", sols: 90, scoreMultiplier: 1 },
    expert: { id: "expert", name: "Expert", sols: 60, scoreMultiplier: 1.25 },
  },

  shipThrust: 210,
  shipMaxSpeed: 340,
  shipDrag: 0.12,
  fuelBurnPerSecond: 3.2,
  startingFuel: 100,
  startingHull: 100,

  scanBaseRange: 620,
  scanSpeed: 520,
  scanCooldown: 1.1,
  identifyRange: 300,

  surveyRange: 200,
  surveyMaxSpeed: 55,
  surveySeconds: 3.0,

  dockRange: 150,
  dockMaxSpeed: 80,
  refuelCost: 10,
  repairCost: 15,
  repairAmount: 40,

  stormHullDrainPerSecond: 5,

  // Distress beacons: stranded crews broadcasting for rescue. Reach one,
  // hold station beside it, and the rescue pays out — but each beacon's
  // life support runs out after beaconLifetimeSols, so dawdling loses it.
  beaconCount: 3,
  beaconLifetimeSols: 34,
  beaconRescueRange: 140,
  beaconRescueMaxSpeed: 65,
  beaconRescueSeconds: 2.2,
  beaconRewardCoins: [55, 85],
  beaconRewardSamples: [3, 6],
  beaconScoreEach: 60,

  // The Vigil Pulsar can only be surveyed in rhythm with its beam sweep:
  // progress races during a beam window and crawls between passes.
  pulsarBeamPeriodSeconds: 2.2,
  pulsarBeamWindowSeconds: 0.95,
  pulsarBeamBoost: 1.9,
  pulsarBeamLull: 0.3,

  wondersRequired: 3,

  rewards: {
    planet: [2, 5, 15, 40],
    ruin: [3, 6, 35, 60],
    signal: [2, 4, 20, 35],
    wonder: [8, 12, 80, 120],
  },
};

export const UPGRADES = [
  { id: "tank", name: "Bigger Fuel Tank", blurb: "+45 max fuel, topped up free", baseCost: 40, costGrowth: 30, maxLevel: 4 },
  { id: "scan", name: "Wider Scan Array", blurb: "+160 scan range", baseCost: 35, costGrowth: 25, maxLevel: 4 },
  { id: "engine", name: "Stronger Engine", blurb: "+22% thrust, 12% less fuel burn", baseCost: 45, costGrowth: 30, maxLevel: 4 },
];

export function upgradeCost(upgrade, currentLevel) {
  return upgrade.baseCost + upgrade.costGrowth * currentLevel;
}

export function ratingForScore(score) {
  if (score >= 1300) return "S";
  if (score >= 1000) return "A";
  if (score >= 700) return "B";
  return "C";
}

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
