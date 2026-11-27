# Kestrel Run

![Competition badge](https://make.fun/badge/best-flight-game-20261126-0057.svg)
![Rank badge](https://make.fun/badge/best-flight-game-20261126-0057/KuntoSadewo/best-flight-game-20261126-0057/rank.svg)
![Reward badge](https://make.fun/badge/best-flight-game-20261126-0057/KuntoSadewo/best-flight-game-20261126-0057/reward.svg)

An original flight game for the make.fun bounty
[best-flight-game-20261126-0057](https://make.fun/bounty/best-flight-game-20261126-0057).

Fly the Kestrel K-4 out of Kestrel Bay strip on one full sortie: take off,
thread six rings over the valley fields and coast, drop down to run four
more rings low along the river, then come home and land on the strip.
Fuel burns the whole way and the hull remembers hard arrivals, so the
sortie is a set of decisions, not a parade.

## How to play

Serve the game folder with any static server — or use the bundled one:

```
node serve.ts          # then open http://localhost:8080
```

Controls (keyboard and mouse):

- **W / S** — throttle up / down (Shift / Ctrl work too)
- **↑ / ↓** — pitch · **← / →** or **A / D** — bank and turn
- **Mouse** — moving the pointer away from centre steers, stick-style
- **G** — landing gear · **B** — brake · **P** — pause · **M** — mute
- **Enter / click** — start, and fly again after the sortie ends

Watch the stall: below 50 kt the wing gives up and the nose drops.
Landings are graded on sink rate, alignment, speed and whether the gear
was down. An empty tank makes a glider of her — she still lands, if the
pilot plans it.

Extras: `?demo=1` hands the stick to the autopilot and flies the whole
sortie hands-off. `?shot=1` … `?shot=4` pose the staged frames the
screenshots in `screenshots/` were taken from (see `shots.json`).

## Layout

- `main.ts` — the hand-in program (Node 22, standard library only): copies
  `game/` and `screenshots/` to the output directory and writes
  `dossier.json` with `vendor/makefun-game.ts`.
- `game/index.html` — the page; everything else is under `game/src/`:
  - `config.js` — the shared numbers and palette
  - `util.js` — maths helpers and the seeded random generator
  - `terrain.js` — the coastal valley: heightfield, river, town, strip
  - `flight.js` — the aeroplane: flight model, stall, fuel, touchdown
  - `missions.js` — the sortie: acts, rings, scoring, landing grades
  - `input.js` — keyboard and mouse controls
  - `render.js` — the chase camera and the 3D projection renderer
  - `cockpit.js` — the HUD and the instrument panel
  - `audio.js` — engine, wind and warning sounds, made from oscillators
  - `demo.js` — the autopilot and the staged screenshot frames
  - `main.js` — boot, the game loop and the screens

## License

MIT — see `LICENSE`.
