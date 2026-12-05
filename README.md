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
your 90 sols run out.

## How to play

- **WASD / Arrow keys** — thrust. Release to drift on inertia; **X** brakes.
- **Space or mouse click** — fire a scan pulse. The expanding ripple reveals
  hidden bodies as `?` contacts, nearest first.
- **Fly within range of a contact** to identify it (name + world type).
- **Hold still near an identified body** to survey it: the green progress
  ring fills, then the discovery lands in your log with samples and
  starcoins.
- **E** — dock at a station or Home Port when close and slow. Stations sell
  refuels, hull repairs, and three upgrade tracks (bigger fuel tank, wider
  scan array, stronger engine), each with four levels. Home Port refuels
  and repairs for free.
- **Tab / M** — star chart: the whole sector with storm zones shaded and a
  dashed route plotted to your target wonder.
- **Enter** — launch from the title screen. **R** — start a new sector
  after victory or defeat. **Esc** — undock.

## Win / lose

- **Win:** survey all 3 wonders and dock at Home Port. The settlement
  screen rates your expedition S/A/B/C from samples, starcoins, sols to
  spare, hull remaining, and wonders surveyed.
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
`?shot=cover|survey|map|return&seed=7`.

## Structure

- `game/src/config.js` — tuning constants, upgrade catalogue, rating bands
- `game/src/random.js` — mulberry32 seeded RNG + procedural body names
- `game/src/world.js` — seeded sector generation, survey/upgrade rules
- `game/src/ship.js` — thrust + inertia drift physics
- `game/src/render.js` — star chart, procedural planets, nebula, parallax
- `game/src/ui.js` — HUD, discovery log, minimap, title/dock/settlement screens
- `game/src/input.js` — keyboard + pointer input
- `game/src/audio.js` — WebAudio synth sound effects (no audio files)
- `game/src/shots.js` — autopilot-staged screenshot scenes
- `game/src/main.js` — game loop and expedition state machine
