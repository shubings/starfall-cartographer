// Deterministic seeded randomness. Every sector, planet name, and starfield
// comes from a mulberry32 stream so a given seed always builds the same chart.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRng(seed) {
  const next = mulberry32(seed);
  return {
    next,
    range(min, max) { return min + next() * (max - min); },
    int(min, max) { return Math.floor(min + next() * (max - min + 1)); },
    pick(list) { return list[Math.floor(next() * list.length)]; },
    chance(p) { return next() < p; },
    angle() { return next() * Math.PI * 2; },
  };
}

const NAME_HEADS = ["Vel", "Thren", "Aure", "Kor", "Mir", "Sol", "Nyx", "Cal", "Ost", "Rhea", "Tal", "Ivo", "Zef", "Uma", "Orin", "Lys"];
const NAME_MIDS = ["a", "ia", "on", "ar", "is", "ea", "or", "an", "il", "ur"];
const NAME_TAILS = ["Prime", "Minor", "Reach", "Verge", "Hollow", "Crown", "Drift", "Gate", "Shoal", "Spire", "Vale", "Rest"];
const GREEK = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Zeta", "Theta", "Kappa", "Sigma", "Omega"];

export function generateBodyName(rng, usedNames) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const core = rng.pick(NAME_HEADS) + rng.pick(NAME_MIDS);
    const style = rng.next();
    let name;
    if (style < 0.45) name = `${core} ${rng.pick(NAME_TAILS)}`;
    else if (style < 0.75) name = `${core}-${rng.int(2, 9)}`;
    else name = `${rng.pick(GREEK)} ${core}`;
    if (!usedNames.has(name)) {
      usedNames.add(name);
      return name;
    }
  }
  const fallback = `Uncharted ${usedNames.size + 1}`;
  usedNames.add(fallback);
  return fallback;
}
