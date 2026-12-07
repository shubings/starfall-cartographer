// Staged screenshot scenes (?shot=cover|survey|map|return&seed=7).
// Each scene plays the REAL rules forward with a simple autopilot — thrust,
// scan, identify, survey, dock, buy — then holds the resulting frame still
// for the camera. Same seed, same frame, every run.
import { CONFIG } from "./config.js";
import { distanceBetween, nearestBody, wondersSurveyed } from "./world.js";
import { shipSpeed, brakeVector } from "./ship.js";
import { planRoute } from "./route.js";

const DT = 1 / 60;

function step(state, api, thrustVec) {
  api.stepPlaying(state, DT, thrustVec);
}

// Steer toward a point: desired velocity scales down on approach so the
// ship arrives slowly enough to survey or dock.
function steerTo(state, tx, ty, cruiseSpeed = 300) {
  const ship = state.ship;
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return brakeVector(ship);
  const desiredSpeed = Math.min(cruiseSpeed, Math.max(24, dist * 0.9));
  const dvx = (dx / dist) * desiredSpeed - ship.vx;
  const dvy = (dy / dist) * desiredSpeed - ship.vy;
  const m = Math.hypot(dvx, dvy);
  if (m < 4) return { x: 0, y: 0 };
  const scale = Math.min(1, m / 90);
  return { x: (dvx / m) * scale, y: (dvy / m) * scale };
}

function flyTo(state, api, tx, ty, { arriveDist = 40, maxSeconds = 70, cruiseSpeed = 300, scanEvery = 0 } = {}) {
  let elapsed = 0;
  let sinceScan = 99;
  while (elapsed < maxSeconds && state.mode === "playing") {
    const dist = Math.hypot(tx - state.ship.x, ty - state.ship.y);
    if (dist <= arriveDist && shipSpeed(state.ship) < 70) break;
    if (scanEvery > 0 && sinceScan >= scanEvery) {
      api.fireScan(state);
      sinceScan = 0;
    }
    step(state, api, steerTo(state, tx, ty, cruiseSpeed));
    elapsed += DT;
    sinceScan += DT;
  }
  // Settle to a stop.
  for (let i = 0; i < 240 && shipSpeed(state.ship) > 8 && state.mode === "playing"; i++) {
    step(state, api, brakeVector(state.ship));
  }
}

function scanAndSettle(state, api, seconds = 1.6) {
  api.fireScan(state);
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) step(state, api, brakeVector(state.ship));
}

// Fly to a body, identify it, and hold position until its survey completes.
function surveyBody(state, api, body) {
  const approach = { x: body.x - (body.radius + 95), y: body.y };
  flyTo(state, api, approach.x, approach.y, { arriveDist: 26, scanEvery: 2.2 });
  scanAndSettle(state, api, 1.4);
  let guard = 0;
  while (body.state !== "surveyed" && guard < 60 * 14 && state.mode === "playing") {
    // Nudge back into survey range if drift carried us out.
    const dist = distanceBetween(state.ship, body);
    const vec = dist > CONFIG.surveyRange - 20
      ? steerTo(state, approach.x, approach.y, 60)
      : brakeVector(state.ship);
    step(state, api, vec);
    guard += 1;
  }
}

function refuelIfNeeded(state, api, threshold = 42) {
  if (state.ship.fuel > threshold && state.ship.hull > 45) return;
  const near = nearestBody(state.world, state.ship, (b) => b.kind === "station" || b.kind === "home");
  if (!near) return;
  flyTo(state, api, near.body.x, near.body.y + near.body.radius + 26, { arriveDist: 30, scanEvery: 2.5 });
  if (api.tryDock(state)) {
    api.purchase(state, "refuel");
    if (state.ship.hull < 60) api.purchase(state, "repair");
    if (state.mode === "docked") api.undock(state);
  }
}

function wonderByKind(state, kind) {
  return state.world.bodies.find((b) => b.kind === "wonder" && b.wonderKind === kind);
}

// Fly close enough to identify a distress beacon (scan first so it blips).
function identifyBeacon(state, api, beacon) {
  flyTo(state, api, beacon.x - 150, beacon.y, { arriveDist: 30, scanEvery: 2 });
  scanAndSettle(state, api, 1.3);
}

// Hold station beside an identified beacon until its crew is aboard.
function rescueBeacon(state, api, beacon) {
  identifyBeacon(state, api, beacon);
  let guard = 0;
  while (beacon.state !== "rescued" && beacon.state !== "expired" && guard < 60 * 12 && state.mode === "playing") {
    const dist = distanceBetween(state.ship, beacon);
    const vec = dist > CONFIG.beaconRescueRange - 25
      ? steerTo(state, beacon.x - 60, beacon.y, 60)
      : brakeVector(state.ship);
    step(state, api, vec);
    guard += 1;
  }
}

function nearestBeacon(state, point) {
  return nearestBody(state.world, point, (b) => b.kind === "beacon" && b.state !== "rescued" && b.state !== "expired");
}

function planetsNear(state, point, radius) {
  return state.world.bodies
    .filter((b) => b.kind === "planet" && distanceBetween(b, point) <= radius)
    .sort((a, b) => distanceBetween(a, point) - distanceBetween(b, point));
}

function snapCamera(state) {
  state.camera.x = state.ship.x;
  state.camera.y = state.ship.y;
}

// --- Scenes --------------------------------------------------------------------

// 1-cover: the expedition at the ringed giant in the moment its survey
// lands — WONDERS 1/3, the discovery card still up with its reward and
// next-move advice, the route chip pricing the leg to the next wonder, a
// guidance line pointing onward, escorts surveyed either side, and a scan
// pulse still expanding. The giant is surveyed LAST so the card and the
// fresh log entry are the frame's headline.
function stageCover(state, api) {
  api.launch(state);
  const giant = wonderByKind(state, "ringed");
  // Answer the nearest distress call on the way out: the rescue lands in
  // the log and the starcoins fund the deep-sector run.
  const firstBeacon = nearestBeacon(state, state.ship);
  if (firstBeacon) rescueBeacon(state, api, firstBeacon.body);
  refuelIfNeeded(state, api, 50);
  // Survey two escort planets on the way in for a lived-in log, then top
  // the tank up so the HUD reads healthy for the deep run.
  const escorts = planetsNear(state, giant, 900);
  if (escorts[0]) surveyBody(state, api, escorts[0]);
  refuelIfNeeded(state, api, 45);
  if (escorts[1]) surveyBody(state, api, escorts[1]);
  refuelIfNeeded(state, api, 80);
  // Identify another beacon near the giant so its SOS edge marker shows.
  const nearBeacon = nearestBeacon(state, giant);
  if (nearBeacon && nearBeacon.distance < 1400) identifyBeacon(state, api, nearBeacon.body);
  // Survey the giant itself last: the discovery card it raises is the
  // cover's centrepiece, so the pose that follows stays short.
  surveyBody(state, api, giant);

  // Final pose: ship below-left of the giant, thrusting up toward it with
  // the exhaust trail lit; a fresh scan pulse mid-expansion sells the
  // "scan to reveal" verb in a still frame.
  flyTo(state, api, giant.x - 340, giant.y + 215, { arriveDist: 24, cruiseSpeed: 190, scanEvery: 2.4 });
  api.fireScan(state);
  const toward = steerTo(state, giant.x, giant.y, 130);
  for (let i = 0; i < 18; i++) step(state, api, toward);
  // Highlight the wonder-surveyed entry: it is the cover's headline.
  const wonderEntry = [...state.log].reverse().find((e) => e.kind === "wonder" && e.text.includes("surveyed"));
  if (wonderEntry) {
    state.freshLogSol = wonderEntry.sol;
    state.freshLogText = wonderEntry.text;
  }
  state.freshLogAt = state.time;
  state.routePlan = planRoute(state);
  snapCamera(state);
  // Frame the giant clear of the objective bar, lift the escort labels
  // above the bottom-centre discovery-card zone, and slide the southern
  // escort clear of the card's right edge.
  state.camera.x += 5;
  state.camera.y -= 15;
}

// 2-survey: mid-survey of the Vigil Pulsar inside a beam window — twin
// beams sweeping, progress ring part-filled, "BEAM WINDOW" locked on, a
// scan ripple still expanding, fresh log entry highlighted.
function stageSurvey(state, api) {
  api.launch(state);
  const pulsar = wonderByKind(state, "pulsar");
  const escorts = planetsNear(state, pulsar, 900);
  if (escorts[0]) surveyBody(state, api, escorts[0]);
  refuelIfNeeded(state, api, 40);

  flyTo(state, api, pulsar.x - (pulsar.radius + 110), pulsar.y, { arriveDist: 24, scanEvery: 2 });
  scanAndSettle(state, api, 1.4);
  // Survey in rhythm with the beam until the ring is past half, then hold
  // for the next beam window so the frame catches the lock-on indicator,
  // and fire a scan so its ripple is mid-expansion in the same frame.
  let guard = 0;
  while (pulsar.surveyProgress < 0.38 && guard < 60 * 16 && state.mode === "playing") {
    step(state, api, brakeVector(state.ship));
    guard += 1;
  }
  guard = 0;
  while ((state.time % CONFIG.pulsarBeamPeriodSeconds) > 0.2 && guard < 60 * 4 && state.mode === "playing") {
    step(state, api, brakeVector(state.ship));
    guard += 1;
  }
  api.fireScan(state);
  for (let i = 0; i < 14; i++) step(state, api, brakeVector(state.ship));
  state.freshLogAt = state.time;
  state.routePlan = planRoute(state);
  // Frame the pulsar large near centre with the ship beside it and the
  // surveyed escort in shot: camera on the ship–pulsar midpoint, dropped
  // enough that the northern escort clears the HUD band.
  state.camera.x = (state.ship.x + pulsar.x) / 2 - 30;
  state.camera.y = (state.ship.y + pulsar.y) / 2 + 160;
}

// 3-map: chart view — full sector, plotted route to the target wonder with
// its fuel cost, the cyan fuel-range ring around the ship, station markers,
// storm zones shaded. No refuel on the way back: the partial tank is what
// makes the ring and the route verdict mean something.
function stageMap(state, api) {
  api.launch(state);
  const giant = wonderByKind(state, "ringed");
  const nearHome = nearestBody(state.world, state.ship, (b) => b.kind === "planet");
  if (nearHome) surveyBody(state, api, nearHome.body);
  // Fly out and identify the giant properly, so the chart can plot a route
  // to a named target wonder...
  flyTo(state, api, giant.x - 230, giant.y - 40, { arriveDist: 28, scanEvery: 2.2 });
  scanAndSettle(state, api, 1.5);
  // Survey both escorts beside the giant too, so the chart shows
  // deep-sector progress and the tank has genuinely been spent getting
  // there — a partial tank is what makes the fuel ring readable.
  const escorts = planetsNear(state, giant, 900).filter((p) => p.state !== "surveyed");
  if (escorts[0]) surveyBody(state, api, escorts[0]);
  refuelIfNeeded(state, api, 30); // safety only: never strand the staging
  if (escorts[1]) surveyBody(state, api, escorts[1]);
  // Chart a distress beacon too, so the star chart carries its SOS label.
  const beacon = nearestBeacon(state, state.ship);
  if (beacon) identifyBeacon(state, api, beacon.body);
  refuelIfNeeded(state, api, 28);
  // ...then fall back to a point midway home, offset sideways, so the
  // plotted route crosses the chart diagonally. Nudge the pose until it is
  // clear of every charted body (no accidental survey or dock prompt).
  const len = Math.hypot(giant.x, giant.y) || 1;
  let backX = giant.x * 0.46 + (-giant.y / len) * 330;
  let backY = giant.y * 0.46 + (giant.x / len) * 330;
  for (let i = 0; i < 8; i++) {
    const near = nearestBody(state.world, { x: backX, y: backY }, (b) => b.state !== "hidden");
    if (!near || near.distance > 340) break;
    const d = Math.max(1, near.distance);
    backX += ((backX - near.body.x) / d) * 180;
    backY += ((backY - near.body.y) / d) * 180;
  }
  flyTo(state, api, backX, backY, { arriveDist: 26, scanEvery: 2.6 });
  for (const b of state.world.bodies) b.surveyProgress = 0;
  state.surveyTargetId = null;
  state.surveyPreview = null;
  state.discoveryCard = null;
  state.hint = "";
  state.hintWarn = false;
  state.routeTargetId = giant.id;
  state.routePlan = planRoute(state);
  state.camera.chart = true;
  state.freshLogAt = state.time;
}

// 4-return: the victory settlement after a full expedition — all three
// wonders surveyed, docked back at Home Port.
function stageReturn(state, api) {
  api.launch(state);
  const order = ["ringed", "ark", "pulsar"];
  for (const kind of order) {
    const wonder = wonderByKind(state, kind);
    refuelIfNeeded(state, api, 50);
    surveyBody(state, api, wonder);
    // Bank a couple of planet surveys for samples on the way out.
    const escort = planetsNear(state, wonder, 800).find((p) => p.state !== "surveyed");
    if (escort && state.sols > 40) surveyBody(state, api, escort);
    refuelIfNeeded(state, api, 45);
  }
  // Answer one distress call on the way home so the settlement can show
  // a rescue beside the wonders.
  const beacon = nearestBeacon(state, state.ship);
  if (beacon && state.sols > 18) rescueBeacon(state, api, beacon.body);
  // Home again.
  refuelIfNeeded(state, api, 30);
  const home = state.world.home;
  flyTo(state, api, home.x, home.y + home.radius + 26, { arriveDist: 26, scanEvery: 3 });
  api.tryDock(state);
  if (state.mode !== "victory") {
    // Fallback pose: nudge into dock range and try once more.
    state.ship.x = home.x;
    state.ship.y = home.y + home.radius + 26;
    state.ship.vx = 0;
    state.ship.vy = 0;
    if (wondersSurveyed(state.world) >= CONFIG.wondersRequired) api.tryDock(state);
  }
  state.freshLogAt = state.time;
  snapCamera(state);
}

// 2-howto: the title screen itself — the three-step how-to-play, charter
// choice, and launch button, held at a moment the button pulse is bright.
function stageTitle(state, api) {
  state.time = 0.9;
  state.camera.x = 0;
  state.camera.y = 40;
}

export function stageShot(state, api, name) {
  state.muted = true;
  if (name === "title") stageTitle(state, api);
  else if (name === "survey") stageSurvey(state, api);
  else if (name === "map") stageMap(state, api);
  else if (name === "return") stageReturn(state, api);
  else stageCover(state, api);
}
