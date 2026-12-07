// HUD and screens: the always-visible expedition readouts (fuel, hull, sols,
// starcoins, samples, wonders), the discovery log panel, the minimap, and
// the title / dock / victory / game-over panels. Text is sized to stay
// legible when a 1280x800 frame is shrunk to 768x480.
import { CONFIG, FONT, UPGRADES, upgradeCost } from "./config.js";
import { wondersSurveyed, surveyedBodies, expeditionScore, activeBeacons } from "./world.js";
import { touchButtons, joystickBase } from "./input.js";

const PANEL_BG = "rgba(5,10,24,0.86)";
const PANEL_EDGE = "rgba(125,211,252,0.35)";

function panel(ctx, x, y, w, h, radius = 12) {
  ctx.fillStyle = PANEL_BG;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function bar(ctx, x, y, w, h, fraction, color) {
  ctx.fillStyle = "rgba(148,163,184,0.25)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  const filled = Math.max(0, Math.min(1, fraction)) * w;
  if (filled > 1) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, filled, h, 4);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(226,232,240,0.5)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

function wrapLines(ctx, text, maxWidth) {
  const words = text.split(" ");
  const lines = [];
  let line = "";
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// --- HUD ---------------------------------------------------------------------

export function drawHud(ctx, state, view) {
  const ship = state.ship;
  const wonders = wondersSurveyed(state.world);

  // Top status bar.
  ctx.fillStyle = "rgba(3,7,18,0.9)";
  ctx.fillRect(0, 0, view.w, 62);
  ctx.strokeStyle = PANEL_EDGE;
  ctx.beginPath();
  ctx.moveTo(0, 62);
  ctx.lineTo(view.w, 62);
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  // Fuel.
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillStyle = "#fda4af";
  ctx.fillText("FUEL", 16, 24);
  bar(ctx, 16, 30, 170, 16, ship.fuel / ship.maxFuel, ship.fuel < 25 ? "#ef4444" : "#fb7185");
  ctx.font = `bold 20px ${FONT}`;
  ctx.fillStyle = "#fff1f2";
  ctx.fillText(`${Math.ceil(ship.fuel)} / ${ship.maxFuel}`, 196, 47);

  // Hull.
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillStyle = "#93c5fd";
  ctx.fillText("HULL", 330, 24);
  bar(ctx, 330, 30, 170, 16, ship.hull / CONFIG.startingHull, ship.hull < 30 ? "#ef4444" : "#60a5fa");
  ctx.font = `bold 20px ${FONT}`;
  ctx.fillStyle = "#eff6ff";
  ctx.fillText(`${Math.ceil(ship.hull)}`, 510, 47);

  // Sols.
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillStyle = "#fde68a";
  ctx.fillText("SOLS LEFT", 566, 24);
  ctx.font = `bold 26px ${FONT}`;
  ctx.fillStyle = state.sols <= 12 ? "#fca5a5" : "#fef9c3";
  ctx.fillText(`${Math.max(0, state.sols)}`, 566, 52);

  // Starcoins + samples.
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillStyle = "#fcd34d";
  ctx.fillText("STARCOINS", 672, 24);
  ctx.font = `bold 24px ${FONT}`;
  ctx.fillStyle = "#fef3c7";
  ctx.fillText(`◉ ${state.coins}`, 672, 52);

  ctx.font = `bold 15px ${FONT}`;
  ctx.fillStyle = "#6ee7b7";
  ctx.fillText("SAMPLES", 806, 24);
  ctx.font = `bold 24px ${FONT}`;
  ctx.fillStyle = "#d1fae5";
  ctx.fillText(`⬢ ${state.samples}`, 806, 52);

  // Wonders.
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillStyle = "#f0abfc";
  ctx.fillText("WONDERS", 934, 24);
  ctx.font = `bold 24px ${FONT}`;
  ctx.fillStyle = "#fae8ff";
  const stars = "★".repeat(wonders) + "☆".repeat(Math.max(0, CONFIG.wondersRequired - wonders));
  ctx.fillText(`${stars} ${wonders}/${CONFIG.wondersRequired}`, 934, 52);

  drawLogPanel(ctx, state, view);
  drawMinimap(ctx, state, view);
  drawObjective(ctx, state, view);
  drawNextTargetChip(ctx, state, view);
  drawSurveyPreviewChip(ctx, state, view);
  drawDiscoveryCard(ctx, state, view);
  drawMessage(ctx, state, view);
  if (state.touchUsed && state.mode === "playing") drawTouchControls(ctx, state, view);
}

// On-screen controls for touch play: a thrust joystick bottom-left and
// SCAN / DOCK / CHART buttons. Only drawn after the first touch.
function drawTouchControls(ctx, state, view) {
  const base = joystickBase(view.w, view.h);
  ctx.fillStyle = "rgba(5,10,24,0.55)";
  ctx.beginPath();
  ctx.arc(base.x, base.y, base.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(125,211,252,0.6)";
  ctx.lineWidth = 2;
  ctx.stroke();
  const joy = state.joystick || { knobX: 0, knobY: 0 };
  ctx.fillStyle = "rgba(125,211,252,0.85)";
  ctx.beginPath();
  ctx.arc(base.x + joy.knobX, base.y + joy.knobY, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#082f49";
  ctx.font = `bold 11px ${FONT}`;
  ctx.textAlign = "center";
  ctx.fillText("THRUST", base.x + joy.knobX, base.y + joy.knobY + 4);

  for (const btn of touchButtons(view.w, view.h)) {
    ctx.fillStyle = "rgba(5,10,24,0.6)";
    ctx.beginPath();
    ctx.arc(btn.x, btn.y, btn.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = btn.id === "scan" ? "rgba(103,232,249,0.85)" : "rgba(125,211,252,0.6)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#e0f2fe";
    ctx.font = `bold ${btn.id === "scan" ? 16 : 13}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText(btn.label, btn.x, btn.y + 5);
  }
}

function drawLogPanel(ctx, state, view) {
  const w = 316;
  const x = view.w - w - 16;
  const y = 74;
  const h = view.h - y - 16;
  panel(ctx, x, y, w, h);

  ctx.textAlign = "left";
  ctx.font = `bold 19px ${FONT}`;
  ctx.fillStyle = "#7dd3fc";
  ctx.fillText("DISCOVERY LOG", x + 16, y + 30);
  ctx.font = `13px ${FONT}`;
  ctx.fillStyle = "#94a3b8";
  ctx.fillText(`${state.log.length} entries · newest first`, x + 16, y + 50);
  ctx.strokeStyle = "rgba(125,211,252,0.25)";
  ctx.beginPath();
  ctx.moveTo(x + 14, y + 60);
  ctx.lineTo(x + w - 14, y + 60);
  ctx.stroke();

  let cursorY = y + 84;
  const entries = [...state.log].reverse();
  for (let i = 0; i < entries.length && i < 9; i++) {
    const entry = entries[i];
    const isFresh = state.freshLogSol === entry.sol && state.freshLogText === entry.text && state.time - state.freshLogAt < 4;
    ctx.font = `bold 16.5px ${FONT}`;
    const titleLines = wrapLines(ctx, entry.text, w - 100);
    ctx.font = `14.5px ${FONT}`;
    const detailLines = entry.detail ? wrapLines(ctx, entry.detail, w - 100) : [];
    const entryH = titleLines.length * 20 + detailLines.length * 19 + 16;
    if (cursorY + entryH > y + h - 8) break;
    if (isFresh) {
      ctx.fillStyle = "rgba(74,222,128,0.16)";
      ctx.beginPath();
      ctx.roundRect(x + 8, cursorY - 17, w - 16, entryH, 7);
      ctx.fill();
      ctx.strokeStyle = "rgba(74,222,128,0.6)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillStyle = entry.kind === "wonder" ? "#fde68a" : "#7dd3fc";
    ctx.fillText(`SOL ${entry.sol}`, x + 16, cursorY);
    ctx.font = `bold 16.5px ${FONT}`;
    ctx.fillStyle = entry.kind === "wonder" ? "#fef3c7" : "#f1f5f9";
    titleLines.forEach((line, li) => {
      ctx.fillText(line, x + 84, cursorY + li * 20);
    });
    cursorY += titleLines.length * 20;
    if (detailLines.length > 0) {
      ctx.font = `14.5px ${FONT}`;
      ctx.fillStyle = "#86efac";
      detailLines.forEach((line, li) => ctx.fillText(line, x + 84, cursorY + 2 + li * 19));
      cursorY += detailLines.length * 19;
    }
    cursorY += 16;
    ctx.strokeStyle = "rgba(148,163,184,0.14)";
    ctx.beginPath();
    ctx.moveTo(x + 14, cursorY - 6);
    ctx.lineTo(x + w - 14, cursorY - 6);
    ctx.stroke();
  }
  if (entries.length === 0) {
    ctx.font = `15px ${FONT}`;
    ctx.fillStyle = "#94a3b8";
    ctx.fillText("No discoveries yet.", x + 16, cursorY);
    ctx.fillText("Fire a scan pulse (Space).", x + 16, cursorY + 22);
  }
}

function drawMinimap(ctx, state, view) {
  if (view.chart) return;
  const size = 168;
  const x = 16;
  const y = view.h - size - 16;
  panel(ctx, x, y, size, size + 24, 10);
  ctx.font = `bold 12.5px ${FONT}`;
  ctx.fillStyle = "#7dd3fc";
  ctx.textAlign = "left";
  ctx.fillText("SECTOR CHART", x + 10, y + 17);
  const cx = x + size / 2;
  const cy = y + 24 + size / 2;
  const scale = (size / 2 - 8) / CONFIG.sectorRadius;
  ctx.strokeStyle = "rgba(125,211,252,0.3)";
  ctx.beginPath();
  ctx.arc(cx, cy, CONFIG.sectorRadius * scale, 0, Math.PI * 2);
  ctx.stroke();
  for (const storm of state.world.storms) {
    ctx.fillStyle = "rgba(168,85,247,0.35)";
    ctx.beginPath();
    ctx.arc(cx + storm.x * scale, cy + storm.y * scale, storm.radius * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const body of state.world.bodies) {
    if (body.state === "hidden") continue;
    const bx = cx + body.x * scale;
    const by = cy + body.y * scale;
    if (body.kind === "home") ctx.fillStyle = "#fbbf24";
    else if (body.kind === "station") ctx.fillStyle = "#38bdf8";
    else if (body.kind === "beacon") ctx.fillStyle = body.state === "rescued" ? "#4ade80" : body.state === "expired" ? "#64748b" : "#fb923c";
    else if (body.kind === "wonder") ctx.fillStyle = body.state === "surveyed" ? "#4ade80" : "#f0abfc";
    else if (body.state === "surveyed") ctx.fillStyle = "#4ade80";
    else if (body.state === "blip") ctx.fillStyle = "#67e8f9";
    else ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.arc(bx, by, body.kind === "wonder" ? 3.6 : 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // Ship marker.
  const sx = cx + state.ship.x * scale;
  const sy = cy + state.ship.y * scale;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(sx, sy, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#22d3ee";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(sx, sy, 6, 0, Math.PI * 2);
  ctx.stroke();
}

function drawObjective(ctx, state, view) {
  if (state.mode !== "playing" && state.mode !== "docked") return;
  const wonders = wondersSurveyed(state.world);
  let text;
  if (state.hint) text = state.hint;
  else if (state.coach) text = state.coach;
  else if (wonders >= CONFIG.wondersRequired) text = "All wonders surveyed — return to Home Port Meridian and dock (E).";
  else {
    const beacons = activeBeacons(state.world).length;
    text = `Objective: survey ${CONFIG.wondersRequired} wonders (${wonders} done)${beacons ? ` · 🆘 ${beacons} beacon${beacons === 1 ? "" : "s"} calling` : ""}, then return home. Space = scan · Tab = chart`;
  }
  ctx.font = `bold 16px ${FONT}`;
  const w = Math.min(ctx.measureText(text).width + 28, view.w - 360);
  panel(ctx, 16, 74, w, 34, 8);
  ctx.fillStyle = state.hintWarn ? "#fca5a5" : "#e0f2fe";
  ctx.textAlign = "left";
  ctx.fillText(text, 30, 97, w - 24);
}

// The route decision, always on screen while flying: the next wonder, how
// far it is, what the leg costs in fuel, and whether the tank covers it.
function drawNextTargetChip(ctx, state, view) {
  if (state.mode !== "playing" || view.chart) return;
  const plan = state.routePlan;
  if (!plan) return;
  const verdict = plan.reachable
    ? { text: "tank covers it", color: "#86efac" }
    : plan.stop && plan.stopReachable
      ? { text: `refuel at ${plan.stop.name}`, color: "#fcd34d" }
      : { text: "tank short — find a port", color: "#fca5a5" };
  const main = `→ ★ ${plan.target.name} · ${plan.distance}u ${plan.heading} · ~${plan.fuelCost} fuel`;
  ctx.font = `bold 16px ${FONT}`;
  const w = ctx.measureText(`${main} · ${verdict.text}`).width + 30;
  panel(ctx, 16, 114, Math.min(w, view.w - 360), 32, 8);
  ctx.textAlign = "left";
  ctx.fillStyle = "#fef9c3";
  ctx.fillText(main, 30, 136);
  const mainW = ctx.measureText(main).width;
  ctx.fillStyle = verdict.color;
  ctx.fillText(` · ${verdict.text}`, 30 + mainW, 136);
}

// What holding still here pays, and whether home is still reachable after
// it — surveying now vs pushing on, priced before the ring fills.
function drawSurveyPreviewChip(ctx, state, view) {
  if (state.mode !== "playing" || view.chart || !state.surveyPreview || state.discoveryCard) return;
  const p = state.surveyPreview;
  const text = `Survey pays +${p.samples} samples · +${p.coins} starcoins · home leg ~${p.homeFuel} fuel ${p.homeReachable ? "✓" : "✗ refuel first"}`;
  ctx.font = `bold 15.5px ${FONT}`;
  const w = ctx.measureText(text).width + 30;
  const x = (view.w - 332 - w) / 2;
  const y = view.h - 58;
  panel(ctx, x, y, w, 34, 8);
  ctx.fillStyle = p.homeReachable ? "#bbf7d0" : "#fcd34d";
  ctx.textAlign = "center";
  ctx.fillText(text, x + w / 2, y + 22);
}

// The discovery card: a find lands with its reward and the next-move advice
// it creates, big enough to read at a glance.
function drawDiscoveryCard(ctx, state, view) {
  const card = state.discoveryCard;
  if (!card || state.mode !== "playing" || view.chart) return;
  const w = 500;
  const h = 118;
  const x = (view.w - 332 - w) / 2;
  const y = view.h - h - 24;
  ctx.fillStyle = "rgba(5,10,24,0.92)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = card.wonder ? "#fbbf24" : "#4ade80";
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.font = `bold 13px ${FONT}`;
  ctx.fillStyle = card.wonder ? "#fde68a" : "#86efac";
  ctx.fillText(card.wonder ? "★ WONDER SURVEYED" : "DISCOVERY LOGGED", x + w / 2, y + 24);
  ctx.font = `bold 24px ${FONT}`;
  ctx.fillStyle = "#f8fafc";
  ctx.fillText(card.title, x + w / 2, y + 54);
  ctx.font = `16px ${FONT}`;
  ctx.fillStyle = "#a5b4fc";
  ctx.fillText(`${card.subtitle} · +${card.samples} samples · +${card.coins} starcoins`, x + w / 2, y + 78);
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillStyle = "#fef9c3";
  ctx.fillText(card.advice, x + w / 2, y + 102, w - 28);
}

function drawMessage(ctx, state, view) {
  if (!state.message || state.time > state.messageUntil || view.chart) return;
  ctx.font = `bold 22px ${FONT}`;
  const w = ctx.measureText(state.message).width + 44;
  const x = (view.w - 332 - w) / 2;
  // Below the objective + route-chip stack so the banner never covers them.
  const y = 158;
  panel(ctx, x, y, w, 42, 9);
  ctx.fillStyle = "#fef9c3";
  ctx.textAlign = "center";
  ctx.fillText(state.message, x + w / 2, y + 29);
}

// --- Screens -----------------------------------------------------------------

export function dockButtons(state, view) {
  const w = 560;
  const x = (view.w - 332 - w) / 2;
  const y = 150;
  const rows = [];
  const ship = state.ship;
  const atHome = state.dockStation && state.dockStation.kind === "home";
  rows.push({ id: "refuel", label: atHome ? "Refuel to full — FREE at Home Port" : `Refuel to full — ${CONFIG.refuelCost} starcoins`, sub: `Fuel now ${Math.ceil(ship.fuel)} / ${ship.maxFuel}`, key: "1" });
  rows.push({ id: "repair", label: atHome ? "Repair hull to full — FREE at Home Port" : `Repair hull +${CONFIG.repairAmount} — ${CONFIG.repairCost} starcoins`, sub: `Hull now ${Math.ceil(ship.hull)} / ${CONFIG.startingHull}`, key: "2" });
  UPGRADES.forEach((upgrade, i) => {
    const level = ship.upgrades[upgrade.id] || 0;
    const maxed = level >= upgrade.maxLevel;
    rows.push({
      id: upgrade.id,
      label: maxed ? `${upgrade.name} — MAX` : `${upgrade.name} Lv${level + 1} — ${upgradeCost(upgrade, level)} starcoins`,
      sub: upgrade.blurb,
      key: String(3 + i),
    });
  });
  return rows.map((row, i) => ({ ...row, x: x + 24, y: y + 118 + i * 66, w: w - 48, h: 56 }));
}

export function drawScreens(ctx, state, view) {
  if (state.mode === "title") drawTitle(ctx, state, view);
  else if (state.mode === "docked") drawDock(ctx, state, view);
  else if (state.mode === "victory") drawVictory(ctx, state, view);
  else if (state.mode === "gameover") drawGameOver(ctx, state, view);
  if (view.chart && state.mode === "playing") {
    ctx.font = `bold 17px ${FONT}`;
    ctx.fillStyle = "#fde68a";
    ctx.textAlign = "center";
    ctx.fillText("STAR CHART — dashed line plots your route · cyan ring is your fuel range · Tab / M to return", (view.w - 332) / 2, view.h - 14);
  }
}

// Title-screen hit areas, shared with main.js so the drawn buttons are the
// clickable ones (mouse and touch launch without hunting for Enter).
export function titleButtons(state, view) {
  const w = 660;
  const x = (view.w - 332 - w) / 2;
  const y = 84;
  const diffs = [CONFIG.difficulties.standard, CONFIG.difficulties.expert];
  const buttons = diffs.map((diff, i) => ({
    id: `charter-${diff.id}`,
    x: x + w / 2 + (i === 0 ? -262 : 12),
    y: y + 428,
    w: 250,
    h: 46,
  }));
  buttons.push({ id: "launch", x: x + w / 2 - 150, y: y + 490, w: 300, h: 54 });
  return buttons;
}

function drawTitle(ctx, state, view) {
  ctx.fillStyle = "rgba(2,4,12,0.55)";
  ctx.fillRect(0, 0, view.w - 332, view.h);
  const w = 660;
  const x = (view.w - 332 - w) / 2;
  const y = 84;
  panel(ctx, x, y, w, 572, 16);
  ctx.textAlign = "center";
  ctx.font = `bold 44px ${FONT}`;
  ctx.fillStyle = "#f8fafc";
  ctx.fillText("STARFALL CARTOGRAPHER", x + w / 2, y + 62);
  ctx.font = `17px ${FONT}`;
  ctx.fillStyle = "#a5b4fc";
  ctx.fillText("Chart an unmapped sector. Survey its three wonders. Come home.", x + w / 2, y + 92);

  // The whole game in three steps, readable at a glance.
  const steps = [
    { n: "1", head: "SCAN", body: "Space / click fires a pulse that reveals hidden worlds" },
    { n: "2", head: "SURVEY", body: "Fly close to identify, then hold still (X = brake) to survey" },
    { n: "3", head: "RETURN", body: "Survey 3 wonders, then dock home before your sols run out" },
  ];
  steps.forEach((step, i) => {
    const sy = y + 118 + i * 62;
    ctx.fillStyle = "rgba(56,189,248,0.10)";
    ctx.beginPath();
    ctx.roundRect(x + 36, sy, w - 72, 52, 10);
    ctx.fill();
    ctx.strokeStyle = "rgba(125,211,252,0.35)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = "#22d3ee";
    ctx.beginPath();
    ctx.arc(x + 66, sy + 26, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#082f49";
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillText(step.n, x + 66, sy + 33);
    ctx.textAlign = "left";
    ctx.font = `bold 19px ${FONT}`;
    ctx.fillStyle = "#e0f2fe";
    ctx.fillText(step.head, x + 96, sy + 24);
    ctx.font = `16px ${FONT}`;
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText(step.body, x + 96, sy + 44);
    ctx.textAlign = "center";
  });

  const extras = [
    "🆘 Hold station beside distress beacons to rescue crews for starcoins",
    "Dock at stations (E) to refuel, repair, and buy upgrades · Tab = star chart",
    "WASD / Arrows thrust (release to drift) · avoid purple storm zones",
  ];
  ctx.font = `16px ${FONT}`;
  ctx.fillStyle = "#e2e8f0";
  extras.forEach((line, i) => ctx.fillText(line, x + w / 2, y + 336 + i * 27));

  // Charter choice: Standard's roomy clock, or Expert's tight one with a
  // score multiplier for beating it. Clickable, or keys 1 / 2.
  const diffs = [CONFIG.difficulties.standard, CONFIG.difficulties.expert];
  const buttons = titleButtons(state, view);
  diffs.forEach((diff, i) => {
    const btn = buttons[i];
    const selected = state.difficulty.id === diff.id;
    ctx.fillStyle = selected ? "rgba(74,222,128,0.18)" : "rgba(56,189,248,0.08)";
    ctx.beginPath();
    ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 9);
    ctx.fill();
    ctx.strokeStyle = selected ? "#4ade80" : "rgba(125,211,252,0.45)";
    ctx.lineWidth = selected ? 2.2 : 1.2;
    ctx.stroke();
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillStyle = selected ? "#bbf7d0" : "#e0f2fe";
    const bonus = diff.scoreMultiplier > 1 ? ` · ×${diff.scoreMultiplier} score` : "";
    ctx.fillText(`${i + 1} · ${diff.name} — ${diff.sols} sols${bonus}`, btn.x + btn.w / 2, btn.y + 29);
  });

  if (state.best) {
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillStyle = "#fcd34d";
    ctx.fillText(`Best expedition: ${state.best.score} pts · Rating ${state.best.rating} (${state.best.difficulty})`, x + w / 2, y + 414);
  }

  // Big launch button: click, tap, or press Enter.
  const launchBtn = buttons[2];
  const pulse = 0.82 + 0.18 * Math.sin(state.time * 3.2);
  ctx.fillStyle = `rgba(34,197,94,${pulse.toFixed(3)})`;
  ctx.beginPath();
  ctx.roundRect(launchBtn.x, launchBtn.y, launchBtn.w, launchBtn.h, 12);
  ctx.fill();
  ctx.strokeStyle = "#bbf7d0";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = `bold 24px ${FONT}`;
  ctx.fillStyle = "#052e16";
  ctx.fillText("▶ LAUNCH EXPEDITION", launchBtn.x + launchBtn.w / 2, launchBtn.y + 36);
  ctx.font = `14px ${FONT}`;
  ctx.fillStyle = "#94a3b8";
  ctx.fillText("Click / tap the button, or press Enter", x + w / 2, launchBtn.y + launchBtn.h + 24);
}

function drawDock(ctx, state, view) {
  ctx.fillStyle = "rgba(2,4,12,0.45)";
  ctx.fillRect(0, 0, view.w - 332, view.h);
  const w = 560;
  const x = (view.w - 332 - w) / 2;
  const y = 150;
  const buttons = dockButtons(state, view);
  panel(ctx, x, y, w, 118 + buttons.length * 66 + 64, 14);
  ctx.textAlign = "center";
  ctx.font = `bold 28px ${FONT}`;
  ctx.fillStyle = "#f8fafc";
  ctx.fillText(state.dockStation ? state.dockStation.name : "Station", x + w / 2, y + 44);
  ctx.font = `18px ${FONT}`;
  ctx.fillStyle = "#fcd34d";
  ctx.fillText(`Starcoins: ◉ ${state.coins}   ·   Samples: ⬢ ${state.samples}   ·   Sols left: ${state.sols}`, x + w / 2, y + 74);
  ctx.font = `15px ${FONT}`;
  ctx.fillStyle = "#94a3b8";
  ctx.fillText("Click a service or press its number key. Esc undocks.", x + w / 2, y + 98);

  ctx.textAlign = "left";
  for (const btn of buttons) {
    ctx.fillStyle = "rgba(56,189,248,0.12)";
    ctx.beginPath();
    ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 9);
    ctx.fill();
    ctx.strokeStyle = "rgba(125,211,252,0.5)";
    ctx.stroke();
    ctx.fillStyle = "#fbbf24";
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillText(btn.key, btn.x + 14, btn.y + 35);
    ctx.fillStyle = "#f1f5f9";
    ctx.font = `bold 18px ${FONT}`;
    ctx.fillText(btn.label, btn.x + 44, btn.y + 26);
    ctx.font = `14.5px ${FONT}`;
    ctx.fillStyle = "#a5b4fc";
    ctx.fillText(btn.sub, btn.x + 44, btn.y + 47);
  }
  if (state.dockMessage) {
    ctx.font = `bold 17px ${FONT}`;
    ctx.fillStyle = "#86efac";
    ctx.textAlign = "center";
    ctx.fillText(state.dockMessage, x + w / 2, y + 118 + buttons.length * 66 + 34);
  }
}

function statRow(ctx, x, y, label, value, color = "#f1f5f9") {
  ctx.textAlign = "left";
  ctx.font = `19px ${FONT}`;
  ctx.fillStyle = "#94a3b8";
  ctx.fillText(label, x, y);
  ctx.textAlign = "right";
  ctx.font = `bold 21px ${FONT}`;
  ctx.fillStyle = color;
  ctx.fillText(value, x + 460, y);
}

function drawVictory(ctx, state, view) {
  ctx.fillStyle = "rgba(2,4,12,0.5)";
  ctx.fillRect(0, 0, view.w - 332, view.h);
  const w = 620;
  const x = (view.w - 332 - w) / 2;
  const y = 104;
  panel(ctx, x, y, w, 560, 16);
  ctx.textAlign = "center";
  ctx.font = `bold 34px ${FONT}`;
  ctx.fillStyle = "#4ade80";
  ctx.fillText("EXPEDITION COMPLETE", x + w / 2, y + 56);
  ctx.font = `17px ${FONT}`;
  ctx.fillStyle = "#a5b4fc";
  ctx.fillText("The sector is charted. The wonders are yours.", x + w / 2, y + 84);

  // Rating medallion.
  const mx = x + w - 110;
  const my = y + 150;
  ctx.fillStyle = "#f59e0b";
  ctx.beginPath();
  ctx.arc(mx, my, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#fde68a";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.font = `bold 56px ${FONT}`;
  ctx.fillStyle = "#451a03";
  ctx.fillText(state.rating || "C", mx, my + 20);
  ctx.font = `bold 13px ${FONT}`;
  ctx.fillStyle = "#fde68a";
  ctx.fillText("RATING", mx, my + 74);

  const wonders = surveyedBodies(state.world).filter((b) => b.kind === "wonder");
  ctx.textAlign = "left";
  ctx.font = `bold 19px ${FONT}`;
  ctx.fillStyle = "#fde68a";
  ctx.fillText("Wonders surveyed:", x + 40, y + 128);
  ctx.font = `18px ${FONT}`;
  ctx.fillStyle = "#fef3c7";
  wonders.forEach((wonder, i) => {
    ctx.fillText(`★ ${wonder.name}`, x + 56, y + 158 + i * 27);
  });

  const rowsY = y + 256;
  statRow(ctx, x + 40, rowsY, "Bodies surveyed", `${surveyedBodies(state.world).length}`, "#e0f2fe");
  statRow(ctx, x + 40, rowsY + 34, "Crews rescued", `🆘 ${state.rescues} of ${CONFIG.beaconCount}`, "#fdba74");
  statRow(ctx, x + 40, rowsY + 68, "Samples collected", `⬢ ${state.samples}`, "#6ee7b7");
  statRow(ctx, x + 40, rowsY + 102, "Starcoins banked", `◉ ${state.coins}`, "#fcd34d");
  statRow(ctx, x + 40, rowsY + 136, "Sols used", `${state.difficulty.sols - Math.max(0, state.sols)} of ${state.difficulty.sols} (${state.difficulty.name})`, "#fde68a");
  statRow(ctx, x + 40, rowsY + 170, "Hull remaining", `${Math.ceil(state.ship.hull)}`, "#93c5fd");
  statRow(ctx, x + 40, rowsY + 204, "Expedition score", `${expeditionScore(state)}${state.newBest ? " · NEW BEST!" : ""}`, "#f0abfc");

  ctx.textAlign = "center";
  ctx.font = `bold 23px ${FONT}`;
  ctx.fillStyle = "#4ade80";
  ctx.fillText("Press R to chart a new sector", x + w / 2, y + 522);
}

function drawGameOver(ctx, state, view) {
  ctx.fillStyle = "rgba(10,2,4,0.55)";
  ctx.fillRect(0, 0, view.w - 332, view.h);
  const w = 620;
  const x = (view.w - 332 - w) / 2;
  const y = 150;
  panel(ctx, x, y, w, 420, 16);
  ctx.textAlign = "center";
  ctx.font = `bold 38px ${FONT}`;
  ctx.fillStyle = "#f87171";
  ctx.fillText("EXPEDITION LOST", x + w / 2, y + 64);
  ctx.font = `19px ${FONT}`;
  ctx.fillStyle = "#fecaca";
  wrapLines(ctx, state.overReason || "The expedition did not return.", w - 90).forEach((line, i) => {
    ctx.fillText(line, x + w / 2, y + 104 + i * 27);
  });
  const rowsY = y + 200;
  statRow(ctx, x + 40, rowsY, "Wonders surveyed", `${wondersSurveyed(state.world)} / ${CONFIG.wondersRequired}`, "#f0abfc");
  statRow(ctx, x + 40, rowsY + 38, "Crews rescued", `🆘 ${state.rescues} of ${CONFIG.beaconCount}`, "#fdba74");
  statRow(ctx, x + 40, rowsY + 76, "Bodies surveyed", `${surveyedBodies(state.world).length}`, "#e0f2fe");
  statRow(ctx, x + 40, rowsY + 114, "Samples collected", `⬢ ${state.samples}`, "#6ee7b7");
  statRow(ctx, x + 40, rowsY + 152, "Starcoins held", `◉ ${state.coins}`, "#fcd34d");
  ctx.font = `bold 23px ${FONT}`;
  ctx.fillStyle = "#4ade80";
  ctx.textAlign = "center";
  ctx.fillText("Press R to try a new sector", x + w / 2, y + 384);
}
