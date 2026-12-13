# ⚑ Bannerfall — Ember Isles Tactics

[![make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/shim76688/best-turn-based-tactics-game-20261213-1600/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/shim76688/best-turn-based-tactics-game-20261213-1600/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

A complete turn-based tactics game in the browser: six heroes, six missions,
one stolen banner. Raiders burned the ferry village; Warlord Vex holds the
ember throne. Take it back one grid at a time.

## Play

Serve the `game/` folder with any static server and open `index.html`
(desktop Chrome, keyboard + mouse, no network needed):

```
npx serve game        # or: python3 -m http.server -d game
```

## What's inside

- **6 hero classes**, each with its own silhouette, range band and ability:
  ⚔ Blade (Whirlwind), ♞ Lancer (Piercing Charge), ➶ Archer (Arrow Rain,
  range 2–3), ✦ Mage (Ember Nova through cover), ✚ Cleric (Radiant Mend),
  ☾ Rogue (Venom Strike). Abilities run on cooldowns; heroes gain XP and
  level up across the campaign.
- **Terrain that changes the plan**: forest (+2 DEF, +20 avoid), hills
  (+1 range for ranged units), forts (heal 6/round), water and walls that
  channel the fight, a shrine to seize.
- **Forecast before you commit**: every attack and ability shows damage,
  hit %, crit %, counterattack and *why* — and a miss explains itself
  ("she slips behind the forest — cover saved them!").
- **An enemy that thinks**: it pathfinds over terrain costs, secures kills,
  focuses your wounded and your cleric, keeps archers at range, holds cover
  and forts, heals its own, and drops area blasts on clumped heroes.
- **Campaign of 6 missions** — rout, ford ambush, seize the shrine, survive
  the night, the sunken court, and Warlord Vex — plus endless waves.
  Undo a move before acting, check enemy threat range, read the combat log.
- **Feel**: path-slide movement, lunges, projectiles, particles, damage
  numbers, death falls, phase banners, synthesized WebAudio SFX (M to mute),
  full keyboard play (arrows/WASD, Enter, Tab, E, Esc).

## Source layout

| File | Job |
| --- | --- |
| `game/index.html` | Page shell, panels, styles |
| `game/src/main.js` | Game state, input, phases, campaign flow |
| `game/src/maps.js` | Terrain table and the six missions |
| `game/src/units.js` | Classes, stats, abilities, XP/levels |
| `game/src/pathfinding.js` | Dijkstra movement, paths, range rings, threat |
| `game/src/combat.js` | Forecasts, hit/crit rolls, miss reasons |
| `game/src/enemy-ai.js` | Enemy planning: kills, cover, focus fire |
| `game/src/render-board.js` | Canvas terrain, overlays, unit tokens, effects |
| `game/src/audio.js` | Synthesized sound effects |
| `main.ts` | Copies `game/` + `screenshots/` out and writes the dossier |

No libraries, no build step, no network requests — plain canvas + DOM.

## License

MIT — see `LICENSE`.
