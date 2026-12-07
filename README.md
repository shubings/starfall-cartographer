# Starfall Cartographer

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/shubings/starfall-cartographer/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/shubings/starfall-cartographer/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

An entry for the make.fun bounty
[Make the best space exploration game](https://make.fun/bounty/best-space-exploration-game-20261204-1200).
A top-down space exploration game built with Canvas 2D and zero external
libraries. You pilot the survey ship **SSV Cartographer** across a seeded,
unmapped sector: fire scan pulses to reveal hidden worlds, fly close to
identify them, hold position to survey them, and log every discovery. Deep
in the sector sit three wonders — the ringed giant **Aurelia Prime**, the
**Vigil Pulsar**, and the **Ancient Ark of Thren** — guarded by hull-chewing
storm zones. Survey all three and dock back at Home Port Meridian before
your sols run out — and answer the distress beacons broadcasting from
stranded crews while their life support lasts.

## How to play

- **1 / 2 on the title screen** — choose your charter: **Standard**
  (90 sols) or **Expert** (60 sols, expedition score ×1.25). Your best
  expedition is remembered between visits.
- **WASD / Arrow keys** — thrust. Release to drift on inertia; **X** brakes.
  Touch play gets a virtual thrust joystick plus SCAN / DOCK / CHART
  buttons after the first touch.
- **Space or mouse click** — fire a scan pulse. The expanding ripple reveals
  hidden bodies as `?` contacts, nearest first.
- **Fly within range of a contact** to identify it (name + world type).
- **Hold still near an identified body** to survey it: the green progress
  ring fills, then the discovery lands in your log with samples and
  starcoins. The **Vigil Pulsar** only yields in rhythm with its beam
  sweep — progress races inside a beam window and crawls between passes.
- **🆘 Distress beacons** — three stranded crews broadcast SOS rings.
  Hold station beside one to take its crew aboard for starcoins, samples,
  and score; dawdle too long and the beacon goes silent for good.
- **E** — dock at a station or Home Port when close and slow. Stations sell
  refuels, hull repairs, and three upgrade tracks (bigger fuel tank, wider
  scan array, stronger engine), each with four levels. Home Port refuels
  and repairs for free.
- **Tab / M** — star chart: the whole sector with storm zones shaded, a
  dashed route plotted to your target wonder with its fuel cost, a cyan
  fuel-range ring showing how far your tank reaches, and a REFUEL STOP
  marker on the best port when the leg outruns the tank. While flying, a
  route chip under the objective prices the next leg (distance, heading,
  fuel, verdict) and a guidance line points the way.
- **Discovery cards** — every completed survey or rescue lands as a card:
  what was found, what it paid, and the next move it creates (push on to
  the next wonder, or swing by a port while the tank allows). Holding
  position to survey first shows a preview of the payout and whether the
  leg home still fits the tank.
- **Enter, or click/tap the green LAUNCH button** — launch from the title
  screen (charter buttons are clickable too). **R** — start a new sector
  after victory or defeat. **Esc** — undock.
- **First-minute coach** — the objective bar walks you through your first
  scan, first identification, and first survey, then gets out of the way.

## Win / lose

- **Win:** survey all 3 wonders and dock at Home Port. The settlement
  screen rates your expedition S/A/B/C from samples, starcoins, sols to
  spare, hull remaining, wonders surveyed, and crews rescued — and flags
  a new personal best when you beat your record.
- **Lose:** hull reaches zero (storm zones drain it), the sol clock runs
  out away from home, or you strand yourself out of fuel far from any port.

## Running it

Serve the `game/` folder with any static file server, e.g. from the repo
root:

```
node serve.ts --port 8080
```

then open `http://localhost:8080`. Add `?seed=N` for a specific sector.
Screenshot scenes are staged deterministically with
`?shot=cover|title|survey|map|return&seed=7`.

## Structure

- `game/src/config.js` — tuning constants, upgrade catalogue, rating bands
- `game/src/random.js` — mulberry32 seeded RNG + procedural body names
- `game/src/world.js` — seeded sector generation, survey/upgrade rules
- `game/src/route.js` — route planning: fuel estimates, fuel-range ring, refuel stops, next-target advice
- `game/src/ship.js` — thrust + inertia drift physics
- `game/src/render.js` — star chart, procedural planets, nebula, parallax
- `game/src/ui.js` — HUD, discovery log, minimap, title/dock/settlement screens
- `game/src/input.js` — keyboard + pointer input
- `game/src/audio.js` — WebAudio synth sound effects (no audio files)
- `game/src/shots.js` — autopilot-staged screenshot scenes
- `game/src/main.js` — game loop and expedition state machine
