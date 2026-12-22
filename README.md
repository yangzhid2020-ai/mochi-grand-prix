# MOCHI GRAND PRIX — Turbo Kart Racing

![bounty](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)
![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/yangzhid2020-ai/mochi-grand-prix/rank.svg)
![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/yangzhid2020-ai/mochi-grand-prix/reward.svg)

A fully offline desktop-browser kart racer: eight anime racers, three
circuits, item boxes, drift-boosts and a confetti podium. Every pixel is
drawn with canvas paths and every sound is synthesized with WebAudio —
no assets, no network, no build step.

## Circuits

1. **Sakura Coast GP** — petal-bay sweepers past the sea, balloons and
   grandstands.
2. **Neon Downtown** — Mochitown at night: lit towers, neon signs and
   tight 90-degree corners.
3. **Aurora Peak Cup** — snowline ridge under aurora ribbons, crystals
   and big-air crests.

## Racing

- 8 racers on a standing grid, 3 laps, live position tower, lap counter,
  race clock, speedometer and a circuit minimap with every kart plotted.
- Item boxes hand out four original items, weighted by race position:
  **Turbo Soda** (boost), **Bubble Shield** (blocks one hit),
  **Star Peel** (spin trap) and **Star Bomb** (blasts the kart ahead).
- Hold `SHIFT` through a corner to charge a drift, release for a
  mini-turbo. Off-road grass and snow drag you down; rivals bump,
  rubber-band gently and use their own items.
- Finish to a podium ceremony with the full classification, your race
  time and best lap.

## Controls

- `←`/`→` pick a circuit on the title screen, `↑`/`↓` pick your racer,
  `ENTER` to race
- In race: `↑` gas · `↓` brake · `←`/`→` steer · `SHIFT` drift ·
  `SPACE` use item · `P` pause · `M` mute · `R` restart · `ESC` garage
- Mouse click also starts the race and fires your item.

Deterministic stills for judging: `game/index.html?shot=1..4&seed=7`
(title garage / Sakura Coast battle / Neon Downtown drift / podium).

## Layout

- `main.ts` — entry packager (copies `game/` + `screenshots/`, writes
  `dossier.json` via the vendored make.fun library)
- `game/` — the static game (ES modules, zero dependencies)
- `screenshots/` — 1280×720 captures from the shot presets

MIT © 2026 yangzhid2020-ai

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/yangzhid2020-ai/mochi-grand-prix/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/yangzhid2020-ai/mochi-grand-prix/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
