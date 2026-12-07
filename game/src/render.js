// Rendering the star chart itself: nebula, parallax starfield, storm zones,
// procedural planets and wonders, stations, scan ripples, the survey ship,
// and edge markers. HUD and screens live in ui.js; this file only paints
// the world. All drawing is Canvas 2D with gradients — no image assets.
import { CONFIG, FONT } from "./config.js";
import { makeRng } from "./random.js";
import { pulsarBeamAligned } from "./world.js";
import { drawHud, drawScreens } from "./ui.js";

export const LOG_PANEL_WIDTH = 332;

export function createRenderer(canvas) {
  const ctx = canvas.getContext("2d");
  let viewW = 1280;
  let viewH = 800;

  function resize() {
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    canvas.width = viewW;
    canvas.height = viewH;
  }
  resize();
  window.addEventListener("resize", resize);

  // Camera transform. Normal view: the ship sits left of centre so the
  // discovery-log panel never covers it. Chart view: the whole sector is
  // fitted into the area left of the log panel.
  function computeView(state) {
    const chart = state.camera.chart;
    let scale;
    let cx;
    let cy;
    if (chart) {
      const playW = viewW - LOG_PANEL_WIDTH;
      scale = Math.min(playW, viewH - 70) / (CONFIG.sectorRadius * 2.25);
      cx = playW / 2;
      cy = (viewH + 62) / 2;
      return { w: viewW, h: viewH, chart, scale, cx, cy, camX: 0, camY: 0 };
    }
    scale = 1;
    cx = (viewW - LOG_PANEL_WIDTH) * 0.5;
    cy = viewH * 0.54;
    return { w: viewW, h: viewH, chart, scale, cx, cy, camX: state.camera.x, camY: state.camera.y };
  }

  function toScreen(view, wx, wy) {
    return {
      x: view.cx + (wx - view.camX) * view.scale,
      y: view.cy + (wy - view.camY) * view.scale,
    };
  }

  function drawBackground(state, view) {
    const grad = ctx.createRadialGradient(view.cx, view.cy, 60, view.cx, view.cy, Math.max(viewW, viewH) * 0.75);
    grad.addColorStop(0, "#0b1026");
    grad.addColorStop(0.55, "#070b1a");
    grad.addColorStop(1, "#03040a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, viewW, viewH);

    // Nebula washes drift slower than the world (parallax 0.35).
    for (const neb of state.world.nebulae) {
      const p = view.chart
        ? toScreen(view, neb.x, neb.y)
        : { x: view.cx + (neb.x - view.camX * 0.35) * view.scale, y: view.cy + (neb.y - view.camY * 0.35) * view.scale };
      const r = neb.radius * (view.chart ? view.scale : 1);
      if (p.x < -r || p.y < -r || p.x > viewW + r || p.y > viewH + r) continue;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      g.addColorStop(0, neb.color);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = neb.alpha;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      // A brighter core inside the wash, so the nebula reads as a place
      // with depth rather than a flat tint.
      const core = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 0.42);
      core.addColorStop(0, neb.color);
      core.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = Math.min(0.5, neb.alpha * 1.9);
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Three star layers, each with its own parallax factor.
    const factors = [0.18, 0.42, 0.68];
    for (const star of state.world.stars) {
      const p = view.chart
        ? toScreen(view, star.x, star.y)
        : { x: view.cx + (star.x - view.camX * factors[star.layer]) * view.scale, y: view.cy + (star.y - view.camY * factors[star.layer]) * view.scale };
      if (p.x < -4 || p.y < -4 || p.x > viewW + 4 || p.y > viewH + 4) continue;
      const tw = 0.65 + 0.35 * Math.sin(state.time * 1.7 + star.twinkle);
      // The brightest near stars carry a soft glow halo.
      if (star.layer === 2 && star.size > 1.9 && !view.chart) {
        const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, star.size * 5);
        halo.addColorStop(0, "rgba(191,219,254,0.35)");
        halo.addColorStop(1, "rgba(191,219,254,0)");
        ctx.globalAlpha = tw;
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(p.x, p.y, star.size * 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = (0.35 + star.layer * 0.25) * tw;
      ctx.fillStyle = star.layer === 2 ? "#ffffff" : "#c7d2fe";
      ctx.beginPath();
      ctx.arc(p.x, p.y, star.size * (view.chart ? 0.7 : 1), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Sector boundary ring.
    const c = toScreen(view, 0, 0);
    ctx.strokeStyle = "rgba(125,211,252,0.20)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([8, 10]);
    ctx.beginPath();
    ctx.arc(c.x, c.y, CONFIG.sectorRadius * view.scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawStorms(state, view) {
    for (const storm of state.world.storms) {
      const p = toScreen(view, storm.x, storm.y);
      const r = storm.radius * view.scale;
      if (p.x < -r || p.y < -r || p.x > viewW + r || p.y > viewH + r) continue;
      const g = ctx.createRadialGradient(p.x, p.y, r * 0.1, p.x, p.y, r);
      g.addColorStop(0, "rgba(168,85,247,0.30)");
      g.addColorStop(0.7, "rgba(124,58,237,0.16)");
      g.addColorStop(1, "rgba(124,58,237,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(192,132,252,0.55)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 7]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.97, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      // Slow swirl arcs so the zone reads as weather, not decoration.
      ctx.strokeStyle = "rgba(216,180,254,0.5)";
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const a0 = state.time * 0.25 + i * 2.1 + storm.seed % 7;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * (0.35 + i * 0.2), a0, a0 + 1.5);
        ctx.stroke();
      }
      if (view.chart) {
        ctx.fillStyle = "#d8b4fe";
        ctx.font = `bold 15px ${FONT}`;
        ctx.textAlign = "center";
        ctx.fillText("STORM", p.x, p.y + 5);
      }
    }
  }

  function drawRipples(state, view) {
    for (const ripple of state.ripples) {
      const p = toScreen(view, ripple.x, ripple.y);
      const r = ripple.r * view.scale;
      const fade = Math.max(0, 1 - ripple.r / ripple.maxR);
      ctx.strokeStyle = `rgba(103,232,249,${0.15 + fade * 0.75})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(103,232,249,${fade * 0.4})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.82, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(103,232,249,${fade * 0.05})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- Procedural planet painting -------------------------------------------
  function drawPlanetSphere(body, x, y, r, time) {
    const pal = body.planet;
    const rng = makeRng(body.seed);
    const bands = [];
    const bandCount = 4 + Math.floor(rng.next() * 3);
    for (let i = 0; i < bandCount; i++) {
      bands.push({ offset: rng.range(-0.75, 0.75), height: rng.range(0.08, 0.2), alpha: rng.range(0.25, 0.55) });
    }
    const clouds = [];
    for (let i = 0; i < 7; i++) {
      clouds.push({ ox: rng.range(-0.7, 0.7), oy: rng.range(-0.7, 0.7), rx: rng.range(0.18, 0.4), ry: rng.range(0.06, 0.13) });
    }
    // Surface flavour by family: crater fields on rocky worlds, aurora
    // curtains on icy and verdant ones. All seeded, so a world always
    // wears the same face.
    const craters = [];
    if (pal.kind === "desert" || pal.kind === "ember" || pal.kind === "ice") {
      for (let i = 0; i < 9; i++) {
        craters.push({ ox: rng.range(-0.72, 0.72), oy: rng.range(-0.72, 0.72), r: rng.range(0.05, 0.13) });
      }
    }
    const aurora = pal.kind === "ice" || pal.kind === "verdant";
    // Night-side city lights on inhabited-feeling worlds: warm pinpoints
    // clustered on the dark limb, seeded like everything else here.
    const cityLights = [];
    if (pal.kind === "ocean" || pal.kind === "verdant") {
      for (let i = 0; i < 14; i++) {
        cityLights.push({ ox: rng.range(0.15, 0.8), oy: rng.range(-0.65, 0.65), r: rng.range(0.012, 0.03) });
      }
    }

    if (body.ringed) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.32);
      ctx.strokeStyle = "rgba(253,230,138,0.75)";
      ctx.lineWidth = Math.max(2, r * 0.1);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.85, r * 0.5, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "rgba(253,230,138,0.35)";
      ctx.lineWidth = Math.max(1.5, r * 0.06);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 2.15, r * 0.58, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Atmosphere halo: the planet's own light spilling past its limb.
    const halo = ctx.createRadialGradient(x, y, r * 0.9, x, y, r * 1.45);
    halo.addColorStop(0, pal.light);
    halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    const sphere = ctx.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.1, x, y, r * 1.05);
    sphere.addColorStop(0, pal.light);
    sphere.addColorStop(0.45, pal.base);
    sphere.addColorStop(1, pal.dark);
    ctx.fillStyle = sphere;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = pal.band;
    for (const band of bands) {
      ctx.globalAlpha = band.alpha;
      ctx.beginPath();
      ctx.ellipse(x, y + band.offset * r, r * 1.05, band.height * r, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = "#ffffff";
    for (const cloud of clouds) {
      ctx.beginPath();
      ctx.ellipse(x + cloud.ox * r, y + cloud.oy * r, cloud.rx * r, cloud.ry * r, 0.15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Craters: dark bowls with a lit lower rim.
    for (const crater of craters) {
      const cxp = x + crater.ox * r;
      const cyp = y + crater.oy * r;
      const cr = crater.r * r;
      ctx.fillStyle = "rgba(15,23,42,0.35)";
      ctx.beginPath();
      ctx.arc(cxp, cyp, cr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cxp, cyp, cr, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
    // Polar caps.
    ctx.fillStyle = pal.cap;
    ctx.beginPath();
    ctx.ellipse(x, y - r * 0.92, r * 0.45, r * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.94, r * 0.38, r * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
    // Terminator shadow on the night side.
    const shade = ctx.createLinearGradient(x - r * 0.2, y, x + r, y);
    shade.addColorStop(0, "rgba(0,0,0,0)");
    shade.addColorStop(1, "rgba(2,6,23,0.55)");
    ctx.fillStyle = shade;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    // City lights wake up inside the shadow.
    for (const light of cityLights) {
      const lx = x + light.ox * r;
      const ly = y + light.oy * r;
      if (Math.hypot(light.ox, light.oy) > 0.92) continue;
      ctx.fillStyle = "rgba(253,224,71,0.85)";
      ctx.beginPath();
      ctx.arc(lx, ly, Math.max(1, light.r * r), 0, Math.PI * 2);
      ctx.fill();
    }
    // Rim light on the sunward limb.
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = Math.max(1.2, r * 0.035);
    ctx.beginPath();
    ctx.arc(x, y, r * 0.99, Math.PI * 1.02, Math.PI * 1.52);
    ctx.stroke();
    // Ring shadow: the front ring throws a soft band across the equator.
    if (body.ringed) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.32);
      ctx.fillStyle = "rgba(2,6,23,0.28)";
      ctx.beginPath();
      ctx.ellipse(0, r * 0.16, r * 1.02, r * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Aurora curtains shimmer over the poles of icy and verdant worlds.
    if (aurora) {
      ctx.save();
      ctx.translate(x, y);
      for (const pole of [-1, 1]) {
        const shimmer = 0.5 + 0.5 * Math.sin(time * 1.8 + pole * 2 + (body.seed % 5));
        ctx.strokeStyle = `rgba(110,231,183,${0.25 + shimmer * 0.4})`;
        ctx.lineWidth = Math.max(1.5, r * 0.05);
        ctx.beginPath();
        ctx.ellipse(0, pole * r * 0.78, r * 0.52, r * 0.2, 0, Math.PI * 0.1, Math.PI * 0.9);
        ctx.stroke();
        ctx.strokeStyle = `rgba(167,139,250,${0.15 + shimmer * 0.3})`;
        ctx.beginPath();
        ctx.ellipse(0, pole * r * 0.88, r * 0.62, r * 0.24, 0, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();

    if (body.ringed) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.32);
      ctx.strokeStyle = "rgba(253,230,138,0.9)";
      ctx.lineWidth = Math.max(2, r * 0.1);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.85, r * 0.5, 0, 0, Math.PI);
      ctx.stroke();
      ctx.strokeStyle = "rgba(253,230,138,0.45)";
      ctx.lineWidth = Math.max(1.5, r * 0.06);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 2.15, r * 0.58, 0, 0, Math.PI);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawStation(x, y, r, time, isHome) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(time * 0.12);
    ctx.strokeStyle = isHome ? "#fbbf24" : "#7dd3fc";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = isHome ? "rgba(251,191,36,0.4)" : "rgba(125,211,252,0.4)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = isHome ? "#f59e0b" : "#38bdf8";
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const px = Math.cos(a) * r * 0.55;
      const py = Math.sin(a) * r * 0.55;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#e0f2fe";
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
    // Docking arms with blinking lights.
    ctx.strokeStyle = isHome ? "#fbbf24" : "#7dd3fc";
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5);
      ctx.lineTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95);
      ctx.stroke();
      if (Math.sin(time * 3 + i * 1.7) > 0) {
        ctx.fillStyle = "#fde68a";
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawPulsar(x, y, r, time) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 5.6);
    glow.addColorStop(0, "rgba(191,219,254,0.9)");
    glow.addColorStop(0.22, "rgba(96,165,250,0.42)");
    glow.addColorStop(1, "rgba(96,165,250,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * 5.6, 0, Math.PI * 2);
    ctx.fill();
    // Accretion ring feeding the star.
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.4);
    ctx.strokeStyle = "rgba(147,197,253,0.55)";
    ctx.lineWidth = Math.max(2, r * 0.09);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.7, r * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(219,234,254,0.3)";
    ctx.lineWidth = Math.max(1.2, r * 0.05);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 2.15, r * 0.62, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    // Twin rotating beams.
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(time * 0.9);
    for (const dir of [0, Math.PI]) {
      const beam = ctx.createLinearGradient(0, 0, Math.cos(dir) * r * 6.5, Math.sin(dir) * r * 6.5);
      beam.addColorStop(0, "rgba(219,234,254,0.9)");
      beam.addColorStop(1, "rgba(219,234,254,0)");
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(dir - 0.13) * r * 6.5, Math.sin(dir - 0.13) * r * 6.5);
      ctx.lineTo(Math.cos(dir + 0.13) * r * 6.5, Math.sin(dir + 0.13) * r * 6.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = "#eff6ff";
    ctx.beginPath();
    ctx.arc(x, y, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#93c5fd";
    ctx.beginPath();
    ctx.arc(x, y, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawArk(x, y, r, time) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.5);
    // Long bronze hull with a broken prow.
    const hull = ctx.createLinearGradient(-r * 1.6, 0, r * 1.6, 0);
    hull.addColorStop(0, "#92400e");
    hull.addColorStop(0.5, "#d97706");
    hull.addColorStop(1, "#78350f");
    ctx.fillStyle = hull;
    ctx.beginPath();
    ctx.moveTo(-r * 1.7, 0);
    ctx.lineTo(-r * 0.9, -r * 0.42);
    ctx.lineTo(r * 1.1, -r * 0.3);
    ctx.lineTo(r * 1.7, r * 0.08);
    ctx.lineTo(r * 0.9, r * 0.38);
    ctx.lineTo(-r * 0.8, r * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(253,230,138,0.6)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Ribs and lit portholes.
    ctx.strokeStyle = "rgba(69,26,3,0.7)";
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * r * 0.45, -r * 0.36);
      ctx.lineTo(i * r * 0.45, r * 0.36);
      ctx.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const blink = Math.sin(time * 2 + i * 1.3) > -0.2;
      ctx.fillStyle = blink ? "#fde68a" : "#b45309";
      ctx.beginPath();
      ctx.arc(-r * 1.2 + i * r * 0.42, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Broken mast.
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-r * 0.2, -r * 0.3);
    ctx.lineTo(-r * 0.55, -r * 1.05);
    ctx.stroke();
    ctx.restore();
  }

  function drawRuin(x, y, r, time) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(time * 0.05);
    ctx.strokeStyle = "#c4b5fd";
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const a0 = i * 2.1;
      ctx.beginPath();
      ctx.arc(0, 0, r, a0, a0 + 1.3);
      ctx.stroke();
    }
    ctx.fillStyle = "#8b5cf6";
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26 + 0.5;
      const px = Math.cos(a) * r * 0.55;
      const py = Math.sin(a) * r * 0.55;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(a);
      ctx.fillRect(-4, -2.5, 8, 5);
      ctx.restore();
    }
    ctx.fillStyle = "#ede9fe";
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawSignal(x, y, r, time) {
    const pulse = (time * 0.8) % 1;
    ctx.strokeStyle = `rgba(110,231,183,${(1 - pulse) * 0.7})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r * (0.6 + pulse * 1.6), 0, Math.PI * 2);
    ctx.stroke();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = "#34d399";
    ctx.fillRect(-r * 0.4, -r * 0.4, r * 0.8, r * 0.8);
    ctx.restore();
    ctx.fillStyle = "#ecfdf5";
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // A distress beacon: a stranded pod broadcasting SOS rings. Rescued
  // pods fly a green steady light; expired ones drift dark.
  function drawBeacon(state, body, x, y, r, time) {
    const rescued = body.state === "rescued";
    const expired = body.state === "expired";
    if (!expired) {
      for (let i = 0; i < 2; i++) {
        const pulse = ((time * 0.55 + i * 0.5) % 1);
        ctx.strokeStyle = rescued
          ? `rgba(74,222,128,${(1 - pulse) * 0.55})`
          : `rgba(251,146,60,${(1 - pulse) * 0.75})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(x, y, r * (0.7 + pulse * 2.1), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(0.4);
    ctx.fillStyle = expired ? "#475569" : "#f97316";
    ctx.beginPath();
    ctx.moveTo(-r * 0.8, -r * 0.35);
    ctx.lineTo(r * 0.55, -r * 0.5);
    ctx.lineTo(r * 0.95, 0);
    ctx.lineTo(r * 0.55, r * 0.5);
    ctx.lineTo(-r * 0.8, r * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = expired ? "#64748b" : "#fdba74";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = expired ? "#334155" : "#ffedd5";
    ctx.beginPath();
    ctx.arc(r * 0.25, 0, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (!expired && !rescued) {
      ctx.fillStyle = "#fed7aa";
      ctx.font = `bold ${Math.max(11, r * 0.62)}px ${FONT}`;
      ctx.textAlign = "center";
      ctx.fillText("SOS", x, y - r * 1.15);
    }
    const shipNear = Math.hypot(state.ship.x - body.x, state.ship.y - body.y) <= CONFIG.beaconRescueRange + 40;
    if (body.rescueProgress > 0 && body.state === "identified" && shipNear) {
      ctx.strokeStyle = "rgba(251,146,60,0.3)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(x, y, r + 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#fb923c";
      ctx.beginPath();
      ctx.arc(x, y, r + 12, -Math.PI / 2, -Math.PI / 2 + body.rescueProgress * Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#ffedd5";
      ctx.font = `bold 15px ${FONT}`;
      ctx.textAlign = "center";
      ctx.fillText(`RESCUING ${Math.round(body.rescueProgress * 100)}%`, x, y - r - 22);
    }
  }

  // Engine exhaust particles shed by the ship while thrusting.
  function drawParticles(state, view) {
    if (view.chart) return;
    for (const p of state.particles) {
      const s = toScreen(view, p.x, p.y);
      if (s.x < -20 || s.y < -20 || s.x > viewW + 20 || s.y > viewH + 20) continue;
      const fade = 1 - p.life / p.maxLife;
      ctx.fillStyle = fade > 0.55
        ? `rgba(254,240,138,${fade * 0.85})`
        : `rgba(251,146,60,${fade * 0.7})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, p.size * (0.6 + fade * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Chart labels get nudged apart: each frame keeps a registry of placed
  // label boxes, and a label that would overlap an earlier one slides
  // down (with a leader tick) until it clears.
  let placedLabels = [];

  function drawBodyLabel(body, x, y, r, view) {
    const isWonder = body.kind === "wonder";
    const isBeacon = body.kind === "beacon";
    const nameSize = view.chart ? 14.5 : 20.5;
    const subSize = view.chart ? 11 : 14;
    ctx.textAlign = "center";
    ctx.font = `bold ${nameSize}px ${FONT}`;
    const name = isWonder ? `★ ${body.name}` : isBeacon && body.state !== "rescued" && body.state !== "expired" ? `🆘 ${body.name}` : body.name;
    const w = Math.max(ctx.measureText(name).width, 60) + 16;
    const labelH = view.chart ? nameSize + 10 : nameSize + subSize + 12;
    let ly = y + r + (view.chart ? 16 : 24);
    if (ly - nameSize - 4 < 116) return; // keep labels clear of the HUD + objective bars
    // Keep labels inside the play area: one centred on a body near the
    // right edge would slide under the discovery-log panel, so clamp its
    // centre (the body itself stays put) or skip it when fully covered.
    if (!view.chart) {
      const playRight = viewW - LOG_PANEL_WIDTH - 8;
      if (x - w / 2 > playRight) return;
      x = Math.min(Math.max(x, w / 2 + 6), playRight - w / 2 - 6);
    }
    // Bottom-left is minimap territory: a label that would slide under it
    // goes above its body instead.
    if (!view.chart && x < 240 && ly + labelH > view.h - 232) ly = y - r - 12;
    if (view.chart) {
      // Slide down until clear of labels already placed this frame.
      let guard = 0;
      let moved = false;
      while (guard < 6) {
        const clash = placedLabels.some((box) =>
          Math.abs(box.x - x) < (box.w + w) / 2 && Math.abs(box.y - (ly - nameSize - 4)) < labelH + 2);
        if (!clash) break;
        ly += labelH + 4;
        moved = true;
        guard += 1;
      }
      if (moved) {
        ctx.strokeStyle = "rgba(165,243,252,0.5)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y + r + 2);
        ctx.lineTo(x, ly - nameSize - 4);
        ctx.stroke();
      }
      placedLabels.push({ x, y: ly - nameSize - 4, w });
    }
    ctx.fillStyle = "rgba(2,6,23,0.72)";
    ctx.beginPath();
    ctx.roundRect(x - w / 2, ly - nameSize - 4, w, labelH, 6);
    ctx.fill();
    ctx.fillStyle = isWonder ? "#fde68a" : isBeacon ? "#fed7aa" : "#f1f5f9";
    ctx.fillText(name, x, ly);
    if (!view.chart) {
      // (chart view keeps labels to a single line to avoid overlap)
      ctx.font = `${subSize}px ${FONT}`;
      ctx.fillStyle = body.state === "surveyed" || body.state === "rescued" ? "#86efac" : body.state === "expired" ? "#94a3b8" : "#a5b4fc";
      const sub = body.state === "surveyed" ? `${body.label} · Surveyed ✓`
        : body.state === "rescued" ? "Crew rescued ✓"
        : body.state === "expired" ? "Beacon silent — too late"
        : body.label;
      ctx.fillText(sub, x, ly + subSize + 3);
    }
  }

  function drawBody(state, view, body) {
    if (body.state === "hidden") return;
    const p = toScreen(view, body.x, body.y);
    const r = Math.max(7, body.radius * view.scale);
    const margin = r * 3 + 90;
    if (p.x < -margin || p.y < -margin || p.x > viewW + margin || p.y > viewH + margin) return;

    if (body.state === "blip") {
      const pulse = 0.6 + 0.4 * Math.sin(state.time * 3 + body.id);
      ctx.strokeStyle = `rgba(103,232,249,${pulse})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(14, r * 0.7), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#a5f3fc";
      ctx.font = `bold ${view.chart ? 15 : 22}px ${FONT}`;
      ctx.textAlign = "center";
      ctx.fillText("?", p.x, p.y + 7);
      if (!view.chart && p.x > 60 && p.x < viewW - LOG_PANEL_WIDTH - 70 && p.y > 130) {
        ctx.font = `12px ${FONT}`;
        ctx.fillStyle = "rgba(165,243,252,0.8)";
        ctx.fillText("unknown contact", p.x, p.y + Math.max(14, r * 0.7) + 15);
      }
      return;
    }

    // Survey progress ring + link beam while this body is being surveyed.
    if (state.surveyTargetId === body.id && body.state === "identified") {
      const shipP = toScreen(view, state.ship.x, state.ship.y);
      ctx.strokeStyle = "rgba(134,239,172,0.55)";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(shipP.x, shipP.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(134,239,172,0.25)";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#4ade80";
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 14, -Math.PI / 2, -Math.PI / 2 + body.surveyProgress * Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#bbf7d0";
      ctx.font = `bold 17px ${FONT}`;
      ctx.textAlign = "center";
      ctx.fillText(`SURVEYING ${Math.round(body.surveyProgress * 100)}%`, p.x, p.y - r - 24);
      if (body.wonderKind === "pulsar") {
        const aligned = pulsarBeamAligned(state.time);
        ctx.fillStyle = aligned ? "#4ade80" : "#94a3b8";
        ctx.font = `bold 13px ${FONT}`;
        ctx.fillText(aligned ? "● BEAM WINDOW — LOCKED ON" : "○ waiting for beam window", p.x, p.y - r - 44);
      }
    }

    if (body.kind === "home") drawStation(p.x, p.y, r, state.time, true);
    else if (body.kind === "station") drawStation(p.x, p.y, r, state.time, false);
    else if (body.kind === "wonder" && body.wonderKind === "pulsar") drawPulsar(p.x, p.y, r, state.time);
    else if (body.kind === "wonder" && body.wonderKind === "ark") drawArk(p.x, p.y, r, state.time);
    else if (body.kind === "ruin") drawRuin(p.x, p.y, r, state.time);
    else if (body.kind === "signal") drawSignal(p.x, p.y, r, state.time);
    else if (body.kind === "beacon") drawBeacon(state, body, p.x, p.y, Math.max(16, r), state.time);
    else drawPlanetSphere(body, p.x, p.y, r, state.time);

    if (body.state === "surveyed" || body.state === "rescued") {
      ctx.strokeStyle = "rgba(74,222,128,0.65)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 7, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawBodyLabel(body, p.x, p.y, r, view);
  }

  function drawRoute(state, view) {
    const plan = state.routePlan;
    if (!plan) return;
    const target = plan.target;
    const a = toScreen(view, state.ship.x, state.ship.y);
    const b = toScreen(view, target.x, target.y);

    if (!view.chart) {
      // Flying view: a guidance line toward the target wonder, ending in
      // an arrowhead at the play-area edge when the target is off-screen.
      if (state.mode !== "playing") return;
      const playRight = viewW - LOG_PANEL_WIDTH - 14;
      const ex = Math.min(Math.max(b.x, 16), playRight);
      const ey = Math.min(Math.max(b.y, 126), viewH - 16);
      ctx.strokeStyle = plan.reachable ? "rgba(253,224,71,0.55)" : "rgba(251,146,60,0.6)";
      ctx.lineWidth = 2.2;
      ctx.setLineDash([9, 8]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);
      const angle = Math.atan2(ey - a.y, ex - a.x);
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(angle);
      ctx.fillStyle = plan.reachable ? "rgba(253,224,71,0.9)" : "rgba(251,146,60,0.95)";
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-6, -6.5);
      ctx.lineTo(-6, 6.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    // Chart view: the fuel-range ring around the ship, the plotted route
    // with its fuel cost, and the refuel stop when the tank falls short.
    const ringR = plan.rangeUnits * view.scale;
    ctx.strokeStyle = "rgba(103,232,249,0.6)";
    ctx.lineWidth = 1.8;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.arc(a.x, a.y, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(103,232,249,0.10)";
    ctx.beginPath();
    ctx.arc(a.x, a.y, ringR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#a5f3fc";
    ctx.font = `bold 13px ${FONT}`;
    ctx.textAlign = "center";
    // Keep the ring's label on the chart even when the ring itself
    // extends past the sector edge.
    ctx.fillText(`FUEL RANGE ~${plan.rangeUnits}u`, a.x, Math.max(132, a.y - ringR - 8));

    ctx.strokeStyle = plan.reachable ? "rgba(253,224,71,0.9)" : "rgba(251,146,60,0.9)";
    ctx.lineWidth = 2.6;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);

    if (plan.stop) {
      const s = toScreen(view, plan.stop.x, plan.stop.y);
      ctx.strokeStyle = "#fb923c";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, Math.max(16, plan.stop.radius * view.scale + 9), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#fed7aa";
      ctx.font = `bold 13px ${FONT}`;
      ctx.textAlign = "center";
      ctx.fillText("REFUEL STOP", s.x, s.y - Math.max(16, plan.stop.radius * view.scale + 9) - 7);
    }

    // Route tag near the ship end of the line: distance, fuel cost, and
    // the verdict in one line, clear of the target's own label cluster.
    const verdict = plan.reachable ? "tank OK" : plan.stop ? `via ${plan.stop.name}` : "tank short";
    const tag = `Route: ${plan.distance}u · ~${plan.fuelCost} fuel · ${verdict}`;
    const mx = a.x + (b.x - a.x) * 0.36 - 98;
    const my = a.y + (b.y - a.y) * 0.36;
    ctx.font = `bold 14.5px ${FONT}`;
    const tagW = ctx.measureText(tag).width + 22;
    ctx.fillStyle = "rgba(2,6,23,0.85)";
    ctx.beginPath();
    ctx.roundRect(mx - tagW / 2, my - 32, tagW, 25, 6);
    ctx.fill();
    ctx.strokeStyle = plan.reachable ? "rgba(253,224,71,0.6)" : "rgba(251,146,60,0.7)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = plan.reachable ? "#fde68a" : "#fed7aa";
    ctx.textAlign = "center";
    ctx.fillText(tag, mx, my - 15);
    ctx.fillStyle = "#fde68a";
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillText("TARGET WONDER", b.x, b.y - Math.max(10, target.radius * view.scale) - 14);
  }

  function drawShip(state, view) {
    const ship = state.ship;
    const p = toScreen(view, ship.x, ship.y);
    const s = view.chart ? 1.15 : 1.5;
    // A soft engine glow under the hull so the ship reads at a glance.
    if (!view.chart) {
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 46);
      glow.addColorStop(0, "rgba(125,211,252,0.22)");
      glow.addColorStop(1, "rgba(125,211,252,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 46, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(s, s);
    ctx.rotate(ship.angle);

    if (ship.thrusting) {
      const flameLen = 30 * ship.flameFlicker + 12;
      const flame = ctx.createLinearGradient(-16, 0, -16 - flameLen, 0);
      flame.addColorStop(0, "rgba(254,240,138,0.95)");
      flame.addColorStop(0.4, "rgba(251,146,60,0.85)");
      flame.addColorStop(1, "rgba(239,68,68,0)");
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-15, -6);
      ctx.lineTo(-16 - flameLen, 0);
      ctx.lineTo(-15, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.moveTo(-15, -2.5);
      ctx.lineTo(-16 - flameLen * 0.5, 0);
      ctx.lineTo(-15, 2.5);
      ctx.closePath();
      ctx.fill();
    }

    // Wings.
    ctx.fillStyle = "#64748b";
    ctx.beginPath();
    ctx.moveTo(-4, -6);
    ctx.lineTo(-16, -20);
    ctx.lineTo(-19, -9);
    ctx.lineTo(-10, -3);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-4, 6);
    ctx.lineTo(-16, 20);
    ctx.lineTo(-19, 9);
    ctx.lineTo(-10, 3);
    ctx.closePath();
    ctx.fill();

    // Hull.
    const hull = ctx.createLinearGradient(-18, 0, 26, 0);
    hull.addColorStop(0, "#94a3b8");
    hull.addColorStop(0.5, "#e2e8f0");
    hull.addColorStop(1, "#f8fafc");
    ctx.fillStyle = hull;
    ctx.beginPath();
    ctx.moveTo(27, 0);
    ctx.lineTo(8, -8);
    ctx.lineTo(-16, -6);
    ctx.lineTo(-19, 0);
    ctx.lineTo(-16, 6);
    ctx.lineTo(8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(15,23,42,0.6)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Survey dish + cockpit + stripe.
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(-14, -2, 22, 4);
    ctx.fillStyle = "#22d3ee";
    ctx.beginPath();
    ctx.ellipse(11, 0, 7, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-8, 0, 6, -0.9, 0.9);
    ctx.stroke();
    ctx.restore();

    // Name tag under the ship (chart view keeps the centre uncluttered:
    // the route line already says which marker is the ship).
    if (view.chart) return;
    ctx.fillStyle = "rgba(2,6,23,0.7)";
    ctx.beginPath();
    ctx.roundRect(p.x - 60, p.y + 24 * s, 120, 22, 5);
    ctx.fill();
    ctx.fillStyle = "#e0f2fe";
    ctx.font = `bold 13.5px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText("SSV CARTOGRAPHER", p.x, p.y + 24 * s + 15.5);

    // Scan-range hint ring (very faint) in normal view.
    if (!view.chart && state.scanCooldown <= 0 && state.mode === "playing") {
      ctx.strokeStyle = "rgba(103,232,249,0.07)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, ship.scanRange, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawEdgeMarkers(state, view) {
    if (view.chart || state.mode !== "playing") return;
    const playRight = viewW - LOG_PANEL_WIDTH - 8;
    const top = 122;
    const bottom = viewH - 12;
    const placedMarkers = [];
    // Priority order: wonders and beacons keep their labels; plain blips
    // yield first when an edge gets crowded.
    const priority = (b) => (b.kind === "wonder" && b.state === "identified" ? 0
      : b.kind === "beacon" ? 1
        : b.kind === "station" || b.kind === "home" ? 2
          : b.state === "identified" ? 3 : 4);
    const candidates = state.world.bodies
      .filter((b) => b.state !== "hidden" && b.state !== "surveyed" && b.state !== "rescued" && b.state !== "expired")
      .sort((a, b) => priority(a) - priority(b));
    let blipMarkers = 0;
    for (const body of candidates) {
      const p = toScreen(view, body.x, body.y);
      const onScreen = p.x > 30 && p.x < playRight && p.y > top && p.y < bottom;
      if (onScreen) continue;
      if (placedMarkers.length >= 7) continue; // priority order already applied
      if (body.state === "blip" && blipMarkers >= 5) continue;
      if (body.state === "blip") blipMarkers += 1;
      let mx = Math.min(Math.max(p.x, 34), playRight - 6);
      let my = Math.min(Math.max(p.y, top + 16), bottom - 6);
      // Keep markers clear of the minimap panel in the bottom-left corner:
      // slide them right along the bottom edge instead of up into the scene.
      if (mx < 222 && my > viewH - 222) mx = 224;
      // Declutter: nudge a marker along its edge when another sits on top;
      // at the bottom clamp, slide sideways instead of stacking labels.
      // A marker nudged twice keeps its arrow but drops its label text.
      let guard = 0;
      while (guard < 8 && placedMarkers.some((m) => Math.abs(m.x - mx) < 58 && Math.abs(m.y - my) < 44)) {
        if (my < bottom - 52) my += 46;
        else mx = Math.min(playRight - 6, mx + 60);
        guard += 1;
      }
      placedMarkers.push({ x: mx, y: my });
      const angle = Math.atan2(p.y - my, p.x - mx);
      const isWonder = body.kind === "wonder" && body.state === "identified";
      const isBeacon = body.kind === "beacon";
      const isStation = body.kind === "station" || body.kind === "home";
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(angle);
      ctx.fillStyle = isWonder ? "#fbbf24" : isBeacon ? "#fb923c" : isStation ? "#38bdf8" : "#67e8f9";
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-7, -7);
      ctx.lineTo(-7, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // A bottom-edge marker whose label would land on an on-screen body's
      // label keeps its arrow but drops the text.
      const labelBlocked = my > viewH - 70 && state.world.bodies.some((b) => {
        if (b.state === "hidden" || b.state === "blip") return false;
        const bp = toScreen(view, b.x, b.y);
        return bp.y > viewH - 190 && bp.y < viewH && Math.abs(bp.x - mx) < 95;
      });
      if (labelBlocked || guard >= 2) continue;
      ctx.fillStyle = isWonder ? "#fde68a" : isBeacon ? "#fed7aa" : "#cffafe";
      ctx.font = `bold 12px ${FONT}`;
      ctx.textAlign = "center";
      const label = body.state === "blip" ? "?" : body.name.split(" ")[0];
      const labelHalf = ctx.measureText(label).width / 2 + 4;
      const labelX = Math.min(Math.max(mx, labelHalf), playRight - labelHalf);
      ctx.fillText(label, labelX, my - 13);
    }
  }

  function draw(state) {
    const view = computeView(state);
    state.view = view;
    placedLabels = [];
    drawBackground(state, view);
    drawStorms(state, view);
    drawRipples(state, view);
    for (const body of state.world.bodies) drawBody(state, view, body);
    drawRoute(state, view);
    drawParticles(state, view);
    drawShip(state, view);
    drawEdgeMarkers(state, view);
    drawHud(ctx, state, view);
    drawScreens(ctx, state, view);
  }

  return { draw, resize };
}
