// Starfall Cartographer — game loop and expedition state machine.
// Screens: title -> playing -> docked (stations) -> victory / game over.
// The simulation step (stepPlaying) is exported so shots.js can play the
// real rules forward with an autopilot to stage deterministic screenshots.
import { CONFIG, ratingForScore } from "./config.js";
import {
  createWorld, bodiesInScanRange, completeSurvey, wondersSurveyed,
  nearestBody, nearestUnsurveyedWonder, insideStorm, distanceBetween,
  applyStationPurchase, expeditionScore, activeBeacons, completeRescue,
  pulsarBeamAligned,
} from "./world.js";
import { createShip, updateShip, shipSpeed, brakeVector } from "./ship.js";
import { createInput, ACTION_SCAN, ACTION_DOCK, ACTION_CHART, ACTION_CONFIRM, ACTION_RESTART, ACTION_CANCEL } from "./input.js";
import { createRenderer } from "./render.js";
import { planRoute, nextTargetAdvice, surveyPreview, nearestPortAdvice } from "./route.js";
import { dockButtons, titleButtons } from "./ui.js";
import { sfx } from "./audio.js";
import { stageShot } from "./shots.js";

const params = new URLSearchParams(window.location.search);
const shotName = params.get("shot");
const seedParam = Number.parseInt(params.get("seed") ?? "", 10);
const baseSeed = Number.isInteger(seedParam) ? seedParam : 7;

// Best expedition on record, kept between visits (guarded: storage may be
// unavailable in some embeds, and the game must never depend on it).
export function loadBestExpedition() {
  try {
    const raw = window.localStorage.getItem("starfall-cartographer-best");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.score === "number" && typeof parsed.rating === "string") return parsed;
  } catch { /* storage unavailable — play on without a record */ }
  return null;
}

function saveBestExpedition(state) {
  const score = expeditionScore(state);
  const previous = loadBestExpedition();
  state.newBest = !previous || score > previous.score;
  if (!state.newBest) return;
  try {
    window.localStorage.setItem("starfall-cartographer-best", JSON.stringify({
      score, rating: state.rating, difficulty: state.difficulty.id,
    }));
  } catch { /* storage unavailable — the medallion still shows */ }
}

export function newExpedition(seed, difficultyId = "standard") {
  const world = createWorld(seed);
  const difficulty = CONFIG.difficulties[difficultyId] || CONFIG.difficulties.standard;
  return {
    mode: "title",
    seed,
    difficulty,
    world,
    ship: createShip(),
    camera: { x: 0, y: 60, chart: false },
    ripples: [],
    particles: [],
    particleCounter: 0,
    scanCooldown: 0,
    log: [],
    sols: difficulty.sols,
    solTimer: 0,
    coins: 25,
    samples: 0,
    rescues: 0,
    newBest: false,
    best: loadBestExpedition(),
    time: 0,
    message: "",
    messageUntil: -1,
    hint: "",
    hintWarn: false,
    coach: "",
    scansFired: 0,
    surveyTargetId: null,
    surveyTickMark: 0,
    dockStation: null,
    dockMessage: "",
    routeTargetId: null,
    routePlan: null,
    discoveryCard: null,
    surveyPreview: null,
    freshLogSol: -1,
    freshLogText: "",
    freshLogAt: -99,
    strandedTimer: 0,
    alarmTimer: 0,
    overReason: "",
    rating: "",
    muted: true, // unmuted on the first real input gesture
    touchUsed: false,
    joystick: { active: false, knobX: 0, knobY: 0 },
    view: null,
  };
}

function sound(state, fn) {
  if (!state.muted) fn();
}

export function addLog(state, text, detail = "", kind = "find") {
  const entry = { sol: state.difficulty.sols - state.sols + 1, text, detail, kind };
  state.log.push(entry);
  state.freshLogSol = entry.sol;
  state.freshLogText = entry.text;
  state.freshLogAt = state.time;
  return entry;
}

function showMessage(state, text, seconds = 3.2) {
  state.message = text;
  state.messageUntil = state.time + seconds;
}

// A discovery card lands when a survey or rescue completes: what was found,
// what it paid, and the route decision it creates — push on to the next
// wonder, or swing by a port while the tank still allows it. The advice
// line tracks the ship while the card is up, so it never quotes a stale leg.
export function discoveryAdvice(state) {
  const lowFuel = state.ship.fuel < state.ship.maxFuel * 0.32;
  return lowFuel
    ? `Tank low — nearest port: ${nearestPortAdvice(state)}`
    : nextTargetAdvice(state);
}

export function showDiscoveryCard(state, body, reward, kind) {
  state.discoveryCard = {
    title: kind === "rescue" ? `Crew rescued: ${body.name}` : body.name,
    subtitle: kind === "rescue" ? "Distress beacon answered" : body.label,
    samples: reward.samples,
    coins: reward.coins,
    advice: discoveryAdvice(state),
    wonder: body.kind === "wonder",
    until: state.time + 9,
  };
}

export function launch(state) {
  state.mode = "playing";
  addLog(state, "Expedition launched from Home Port Meridian", `${state.difficulty.name} charter · ${state.difficulty.sols} sols`, "info");
  addLog(state, "Distress beacons are broadcasting", "Rescue stranded crews for starcoins", "find");
  showMessage(state, "Survey 3 wonders, rescue who you can, then return home!");
}

export function fireScan(state) {
  if (state.mode !== "playing" || state.scanCooldown > 0) return false;
  state.scansFired += 1;
  state.scanCooldown = CONFIG.scanCooldown;
  state.ripples.push({
    x: state.ship.x,
    y: state.ship.y,
    r: 8,
    maxR: state.ship.scanRange,
    queue: bodiesInScanRange(state.world, state.ship, state.ship.scanRange),
  });
  sound(state, () => sfx.scan());
  return true;
}

function updateRipples(state, dt) {
  for (const ripple of state.ripples) {
    ripple.r += CONFIG.scanSpeed * dt;
    while (ripple.queue.length > 0) {
      const body = ripple.queue[0];
      if (distanceBetween(ripple, body) > ripple.r) break;
      ripple.queue.shift();
      if (body.state === "hidden") {
        body.state = "blip";
        sound(state, () => sfx.blipFound());
      }
    }
  }
  state.ripples = state.ripples.filter((r) => r.r < r.maxR + 40);
}

function updateIdentify(state) {
  for (const body of state.world.bodies) {
    if (body.state !== "blip") continue;
    if (distanceBetween(state.ship, body) <= CONFIG.identifyRange) {
      body.state = "identified";
      const isWonder = body.kind === "wonder";
      if (body.kind === "beacon") {
        const solsLeft = Math.max(0, (CONFIG.startingSols - body.deadlineSol) - (state.difficulty.sols - state.sols));
        addLog(state, `Distress beacon located: ${body.name}`, `Crew aboard · life support ~${solsLeft} sols`, "find");
        showMessage(state, `🆘 ${body.name} is calling for rescue — hold station beside it`, 4);
      } else {
        addLog(
          state,
          isWonder ? `Wonder identified: ${body.name}` : `Identified ${body.name}`,
          body.label,
          isWonder ? "wonder" : "find"
        );
        if (isWonder) showMessage(state, `★ Wonder found: ${body.name} — hold still nearby to survey it`, 4);
      }
      sound(state, () => sfx.identified());
    }
  }
}

function updateSurvey(state, dt) {
  const near = nearestBody(state.world, state.ship, (b) => b.state === "identified" && b.kind !== "station" && b.kind !== "home" && b.kind !== "beacon");
  state.surveyTargetId = null;
  state.surveyPreview = null;
  if (!near || near.distance > CONFIG.surveyRange + near.body.radius * 0.4) {
    for (const b of state.world.bodies) {
      if (b.state === "identified") b.surveyProgress = Math.max(0, b.surveyProgress - dt * 0.15);
    }
    return;
  }
  const body = near.body;
  state.surveyTargetId = body.id;
  state.surveyPreview = surveyPreview(state, body);
  const speed = shipSpeed(state.ship);
  if (speed <= CONFIG.surveyMaxSpeed) {
    // The pulsar only yields to a survey flown in rhythm with its beam:
    // progress races inside a beam window and crawls between passes.
    let rate = 1;
    if (body.wonderKind === "pulsar") {
      rate = pulsarBeamAligned(state.time) ? CONFIG.pulsarBeamBoost : CONFIG.pulsarBeamLull;
    }
    body.surveyProgress += (dt / CONFIG.surveySeconds) * rate;
    const mark = Math.floor(body.surveyProgress * 4);
    if (mark > state.surveyTickMark) {
      state.surveyTickMark = mark;
      sound(state, () => sfx.surveyTick(body.surveyProgress));
    }
    state.hint = body.wonderKind === "pulsar"
      ? (pulsarBeamAligned(state.time)
        ? "Beam window — the survey array is locked on!"
        : "Between beam passes — hold position for the next window")
      : `Surveying ${body.name}… hold position (X to brake)`;
    state.hintWarn = false;
    if (body.surveyProgress >= 1) {
      state.surveyTickMark = 0;
      const reward = completeSurvey(body);
      state.samples += reward.samples;
      state.coins += reward.coins;
      const isWonder = body.kind === "wonder";
      addLog(
        state,
        isWonder ? `★ Wonder surveyed: ${body.name}` : `Surveyed ${body.name}`,
        `+${reward.samples} samples · +${reward.coins} starcoins`,
        isWonder ? "wonder" : "find"
      );
      updateRouteTarget(state);
      showDiscoveryCard(state, body, reward, "survey");
      if (isWonder) {
        const done = wondersSurveyed(state.world);
        showMessage(state, done >= CONFIG.wondersRequired
          ? "All wonders surveyed — return to Home Port!"
          : `Wonder ${done}/${CONFIG.wondersRequired} surveyed!`, 4);
        sound(state, () => sfx.wonderDone());
      } else {
        showMessage(state, `${body.name} surveyed: +${reward.samples} samples, +${reward.coins} starcoins`);
        sound(state, () => sfx.surveyDone());
      }
      state.surveyTargetId = null;
      state.surveyPreview = null;
    }
  } else {
    body.surveyProgress = Math.max(0, body.surveyProgress - dt * 0.1);
    state.hint = `Too fast to survey ${body.name} — brake with X and hold still`;
    state.hintWarn = true;
  }
}

// Rescue work: hold station beside an identified beacon to take its crew
// aboard. Life support is finite — a beacon whose deadline passes goes
// silent for good, and the log records the loss.
function updateBeacons(state, dt) {
  for (const body of state.world.bodies) {
    if (body.kind !== "beacon" || body.state === "rescued" || body.state === "expired") continue;
    const solsElapsed = state.difficulty.sols - state.sols;
    const lifetimeSols = CONFIG.startingSols - body.deadlineSol;
    if (solsElapsed >= lifetimeSols) {
      body.state = "expired";
      addLog(state, `${body.name} went silent`, "Life support ended before rescue arrived", "find");
      showMessage(state, `${body.name}'s beacon went silent…`, 4);
      sound(state, () => sfx.alarm());
      continue;
    }
    if (body.state !== "identified") continue;
    const dist = distanceBetween(state.ship, body);
    if (dist <= CONFIG.beaconRescueRange && shipSpeed(state.ship) <= CONFIG.beaconRescueMaxSpeed) {
      body.rescueProgress += dt / CONFIG.beaconRescueSeconds;
      state.hint = `Rescuing ${body.name}… hold station (${Math.round(body.rescueProgress * 100)}%)`;
      state.hintWarn = false;
      if (body.rescueProgress >= 1) {
        const reward = completeRescue(body);
        state.rescues += 1;
        state.samples += reward.samples;
        state.coins += reward.coins;
        addLog(state, `Crew rescued: ${body.name}`, `+${reward.samples} samples · +${reward.coins} starcoins`, "wonder");
        showDiscoveryCard(state, body, reward, "rescue");
        showMessage(state, `🆘 ${body.name} crew safe aboard! +${reward.coins} starcoins`, 4);
        sound(state, () => sfx.wonderDone());
      }
    } else if (dist <= CONFIG.beaconRescueRange) {
      state.hint = `Too fast to rescue ${body.name} — brake with X and hold station`;
      state.hintWarn = true;
    } else if (body.rescueProgress > 0) {
      // Drifting away mid-rescue: the transfer unwinds slowly, so a brief
      // pass never leaves a phantom "RESCUING" state on the chart.
      body.rescueProgress = Math.max(0, body.rescueProgress - dt * 0.2);
    }
  }
}

// Engine trail: short-lived exhaust particles shed while thrusting. The
// spread comes from a per-particle counter, not Math.random, so staged
// screenshot scenes stay deterministic.
function updateParticles(state, dt) {
  const ship = state.ship;
  if (ship.thrusting && state.mode === "playing") {
    const backX = ship.x - Math.cos(ship.angle) * 24;
    const backY = ship.y - Math.sin(ship.angle) * 24;
    for (let i = 0; i < 2; i++) {
      state.particleCounter += 1;
      const n = state.particleCounter;
      const spread = Math.sin(n * 12.9898) * 0.5 + Math.cos(n * 78.233) * 0.5;
      const speed = 60 + (Math.sin(n * 3.7) * 0.5 + 0.5) * 90;
      state.particles.push({
        x: backX, y: backY,
        vx: ship.vx - Math.cos(ship.angle + spread * 0.35) * speed,
        vy: ship.vy - Math.sin(ship.angle + spread * 0.35) * speed,
        life: 0, maxLife: 0.6 + (Math.sin(n * 5.3) * 0.5 + 0.5) * 0.55,
        size: 2.8 + (Math.cos(n * 9.1) * 0.5 + 0.5) * 3.2,
      });
    }
  }
  for (const p of state.particles) {
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.96;
    p.vy *= 0.96;
  }
  state.particles = state.particles.filter((p) => p.life < p.maxLife);
  if (state.particles.length > 220) state.particles.splice(0, state.particles.length - 220);
}

function updateRouteTarget(state) {
  const known = nearestBody(state.world, state.ship, (b) =>
    b.kind === "wonder" && b.state !== "surveyed" && (b.state === "identified" || b.state === "blip"));
  if (known) {
    state.routeTargetId = known.body.id;
    return;
  }
  const any = nearestUnsurveyedWonder(state.world, state.ship);
  state.routeTargetId = any ? any.body.id : null;
}

function endExpedition(state, reason) {
  state.mode = "gameover";
  state.overReason = reason;
  sound(state, () => sfx.lose());
}

// One simulation step while flying. thrustVec comes from the keyboard in real
// play, or from the screenshot autopilot in shots.js — same rules either way.
export function stepPlaying(state, dt, thrustVec) {
  state.time += dt;
  state.hint = "";
  state.hintWarn = false;

  const shipEvents = updateShip(state.ship, thrustVec, dt, state.time);
  if (shipEvents.outOfFuel) {
    showMessage(state, "Fuel exhausted! Drift to a station or home port.", 4);
    sound(state, () => sfx.alarm());
  }
  if (state.scanCooldown > 0) state.scanCooldown -= dt;

  updateRipples(state, dt);
  updateIdentify(state);
  updateSurvey(state, dt);
  updateBeacons(state, dt);

  // First-minute coach: one plain next step at a time until the player has
  // scanned, identified, and surveyed once. Then it gets out of the way.
  const anyIdentified = state.world.bodies.some((b) => b.state === "identified" || b.state === "surveyed");
  const anySurveyed = state.world.bodies.some((b) => b.state === "surveyed");
  state.coach = state.scansFired === 0
    ? "▶ First step: press Space (or click) to fire a scan pulse"
    : !anyIdentified
      ? "Cyan blips are hidden worlds — fly close to one to identify it (WASD thrust · X brake)"
      : !anySurveyed
        ? "Hold still beside the world (X to brake) until the survey ring fills"
        : "";
  updateParticles(state, dt);
  updateRouteTarget(state);
  state.routePlan = planRoute(state);
  if (state.discoveryCard) {
    if (state.time > state.discoveryCard.until) state.discoveryCard = null;
    else state.discoveryCard.advice = discoveryAdvice(state);
  }

  // Storm damage.
  const storm = insideStorm(state.world, state.ship);
  if (storm) {
    state.ship.hull -= CONFIG.stormHullDrainPerSecond * dt;
    state.hint = "⚠ Storm zone — hull taking damage, get clear!";
    state.hintWarn = true;
    state.alarmTimer -= dt;
    if (state.alarmTimer <= 0) {
      state.alarmTimer = 1.2;
      sound(state, () => sfx.alarm());
    }
    if (state.ship.hull <= 0) {
      state.ship.hull = 0;
      endExpedition(state, "Storm winds tore the hull apart in deep space. The chart was never finished.");
      return;
    }
  }

  // Expedition clock.
  state.solTimer += dt;
  while (state.solTimer >= CONFIG.solSeconds) {
    state.solTimer -= CONFIG.solSeconds;
    state.sols -= 1;
    if (state.sols === 12) {
      showMessage(state, "Only 12 sols left — start for home!", 4);
      sound(state, () => sfx.alarm());
    }
    if (state.sols <= 0) {
      endExpedition(state, "The expedition clock ran out far from home. The wonders keep their secrets — this time.");
      return;
    }
  }

  // Stranded check: no fuel, barely moving, nowhere to dock.
  const nearPort = nearestBody(state.world, state.ship, (b) => b.kind === "station" || b.kind === "home");
  const canDock = nearPort && nearPort.distance <= CONFIG.dockRange + 40;
  if (state.ship.fuel <= 0 && shipSpeed(state.ship) < 6 && !canDock) {
    state.strandedTimer += dt;
    if (state.strandedTimer > 1.2) {
      endExpedition(state, "Out of fuel and drifting in the dark, too far from any port. The survey ship becomes another faint signal.");
      return;
    }
  } else {
    state.strandedTimer = 0;
  }

  // Dock prompt.
  if (nearPort && nearPort.distance <= CONFIG.dockRange) {
    if (shipSpeed(state.ship) <= CONFIG.dockMaxSpeed) {
      state.hint = nearPort.body.kind === "home" && wondersSurveyed(state.world) >= CONFIG.wondersRequired
        ? "Press E to dock and complete the expedition!"
        : `Press E to dock at ${nearPort.body.name}`;
      state.hintWarn = false;
    } else {
      state.hint = `Slow down to dock at ${nearPort.body.name}`;
      state.hintWarn = true;
    }
  }

  // Camera follows the ship smoothly.
  const follow = 1 - Math.pow(0.0015, dt);
  state.camera.x += (state.ship.x - state.camera.x) * follow;
  state.camera.y += (state.ship.y - state.camera.y) * follow;
}

export function tryDock(state) {
  const near = nearestBody(state.world, state.ship, (b) => b.kind === "station" || b.kind === "home");
  if (!near || near.distance > CONFIG.dockRange || shipSpeed(state.ship) > CONFIG.dockMaxSpeed) return false;
  const port = near.body;
  state.ship.vx = 0;
  state.ship.vy = 0;
  state.ship.x = port.x;
  state.ship.y = port.y + port.radius + 26;
  state.camera.x = state.ship.x;
  state.camera.y = state.ship.y;
  if (port.kind === "home" && wondersSurveyed(state.world) >= CONFIG.wondersRequired) {
    state.mode = "victory";
    state.rating = ratingForScore(expeditionScore(state));
    saveBestExpedition(state);
    addLog(state, "Expedition complete — docked at Home Port", `Rating ${state.rating}${state.newBest ? " · new best!" : ""}`, "wonder");
    sound(state, () => sfx.win());
    return true;
  }
  state.mode = "docked";
  state.dockStation = port;
  state.dockMessage = port.kind === "home" ? "Home Port services are free." : "Docked. Services ready.";
  sound(state, () => sfx.dock());
  return true;
}

export function undock(state) {
  state.mode = "playing";
  state.dockStation = null;
  state.dockMessage = "";
}

export function purchase(state, actionId) {
  if (state.mode !== "docked") return;
  // Home Port refuels and repairs free; upgrades still cost starcoins.
  if (state.dockStation && state.dockStation.kind === "home" && (actionId === "refuel" || actionId === "repair")) {
    if (actionId === "refuel") {
      state.ship.fuel = state.ship.maxFuel;
      state.dockMessage = "Fuel tanks topped up (free at Home Port).";
    } else {
      state.ship.hull = CONFIG.startingHull;
      state.dockMessage = "Hull fully repaired (free at Home Port).";
    }
    sound(state, () => sfx.buy());
    return;
  }
  const result = applyStationPurchase(state, actionId);
  if (result) {
    state.dockMessage = result;
    const failed = result.startsWith("Need") || result.startsWith("Not enough") || result.includes("already") || result.includes("fully fitted");
    sound(state, () => (failed ? sfx.denied() : sfx.buy()));
  }
}

export const api = { newExpedition, launch, fireScan, stepPlaying, tryDock, undock, purchase, addLog };

// --- Browser loop --------------------------------------------------------------

const canvas = document.getElementById("game");
const statusEl = document.getElementById("status");
const renderer = createRenderer(canvas);
let state = newExpedition(baseSeed);
let restartCount = 0;

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

function restart() {
  restartCount += 1;
  state = newExpedition(baseSeed + restartCount * 7919, state.difficulty.id);
  state.muted = false;
  launch(state);
  announce("New expedition launched.");
}

function handleDockClicks(clicks) {
  if (!state.view) return;
  const buttons = dockButtons(state, state.view);
  for (const click of clicks) {
    for (const btn of buttons) {
      if (click.x >= btn.x && click.x <= btn.x + btn.w && click.y >= btn.y && click.y <= btn.y + btn.h) {
        purchase(state, btn.id);
        return;
      }
    }
  }
}

function frame(now, last) {
  requestAnimationFrame((t) => frame(t, now));
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  const input = frame.input;
  const actions = input.takeActions();
  const digits = input.takeDigits();
  const clicks = input.takeClicks();
  state.touchUsed = input.touchUsed();
  state.joystick = input.joystickState();
  if (actions || digits.length || clicks.length) state.muted = false;

  if (state.mode === "title") {
    state.time += dt;
    state.camera.x += (0 - state.camera.x) * 0.05;
    state.camera.y += (40 - state.camera.y) * 0.05;
    // Charter choice: 1 = Standard, 2 = Expert. Re-chart the same sector
    // under the new clock so the title readouts stay honest.
    const selectCharter = (pick) => {
      if (!pick || pick === state.difficulty.id) return false;
      const keepMuted = state.muted;
      state = newExpedition(baseSeed + restartCount * 7919, pick);
      state.muted = keepMuted;
      announce(`${state.difficulty.name} charter selected: ${state.difficulty.sols} sols.`);
      return true;
    };
    for (const d of digits) {
      selectCharter(d === 1 ? "standard" : d === 2 ? "expert" : null);
    }
    // Clicks/taps: charter buttons select, the launch button (or anywhere
    // else) launches. A charter click must not also launch via the mouse
    // scan action queued by the same press.
    let charterClicked = false;
    if (state.view) {
      for (const click of clicks) {
        for (const btn of titleButtons(state, state.view)) {
          if (click.x >= btn.x && click.x <= btn.x + btn.w && click.y >= btn.y && click.y <= btn.y + btn.h) {
            if (btn.id === "launch") {
              launch(state);
              announce("Expedition launched. Press Space to scan.");
            } else {
              selectCharter(btn.id.replace("charter-", ""));
              charterClicked = true;
            }
            break;
          }
        }
        if (state.mode !== "title" || charterClicked) break;
      }
    }
    if (state.mode === "title" && !charterClicked && (actions & (ACTION_CONFIRM | ACTION_SCAN))) {
      launch(state);
      announce("Expedition launched. Press Space to scan.");
    }
  } else if (state.mode === "playing") {
    if (actions & ACTION_CHART) state.camera.chart = !state.camera.chart;
    if (actions & ACTION_SCAN) fireScan(state);
    if (actions & ACTION_DOCK) tryDock(state);
    let thrust = input.thrustVector();
    if (input.braking()) thrust = brakeVector(state.ship);
    stepPlaying(state, dt, thrust);
    if (state.mode === "gameover") announce(state.overReason);
  } else if (state.mode === "docked") {
    state.time += dt;
    const ids = ["refuel", "repair", "tank", "scan", "engine"];
    for (const d of digits) {
      if (ids[d - 1]) purchase(state, ids[d - 1]);
    }
    handleDockClicks(clicks);
    if (actions & (ACTION_CANCEL | ACTION_DOCK)) undock(state);
  } else if (state.mode === "victory" || state.mode === "gameover") {
    state.time += dt;
    if (actions & (ACTION_RESTART | ACTION_CONFIRM)) restart();
  }

  renderer.draw(state);
}

if (shotName) {
  // Staged screenshot: play the real rules forward, then hold the frame.
  stageShot(state, api, shotName);
  let painted = 0;
  function paint() {
    renderer.draw(state);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
} else {
  frame.input = createInput(canvas);
  announce("Starfall Cartographer. Press Enter to launch.");
  requestAnimationFrame((t) => frame(t, t));
}
