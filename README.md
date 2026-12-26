# Last Mile: Lantern Row

[![make.fun bounty](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/E29A/open-world-v1/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/E29A/open-world-v1/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)

An original open world game for the make.fun bounty
[Make the best open world game](https://make.fun/bounty/best-open-world-game-20261224-0000).

You are an independent courier in Lantern Row, a rain-soaked night-market
district: 1 district, 6 blocks, 3 landmarks, 3 missions. Cross it on foot
through alleys, market stalls and the Neon Arcade, or take a vehicle down
the avenues through live traffic. Reckless driving and crashes draw wanted
stars, and police cruisers chase until you break line of sight.

- **Map, character, route, landmarks, task** — a minimap and a full district
  map (M) show the courier, the dashed route to the current task, and the
  Clocktower Market, Canal Gate and Neon Arcade landmarks.
- **Mission 1 · The Last Parcel** — pick up a parcel at Courier Depot, drive
  it to Clocktower Market, then carry it through the stalls on foot.
- **Mission 2 · Six Lanterns** — hit 6 checkpoints by car before the market
  bell, through traffic that bumps back.
- **Mission 3 · Lose the Lights** — wanted heat is on; ditch the car, cut
  through an alley, and reach the Canal Gate with no police watching.
- Enter and exit two vehicle classes (courier van, city coupe) anywhere,
  pedestrians scatter from fast cars, synthesized engine, chimes and sirens,
  title and shift-complete screens, free roam after the missions.

## Play

Static files, no build step, no network. Serve `game/` with any static
server, or open `game/index.html` in desktop Chrome.

- `WASD` / arrows: walk or drive · `Shift`: run
- `E`: enter / exit a car · `M`: full map · `R`: restart
- Mouse: click to walk there; click Start on the title screen

## Structure

- `game/src/world.js` — Lantern Row district: roads, blocks, landmarks,
  market stalls, parked vehicles, missions, checkpoints
- `game/src/main.js` — courier on foot and driving, traffic, pedestrians,
  police chase and wanted heat, mission loop, rendering, HUD, minimap,
  full map, synthesized audio
- `main.ts` — hand-in program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` via `vendor/makefun-game.ts`

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed. All art is drawn in code; all sound is synthesized.
