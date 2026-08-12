# HOLLOWMERE

A dark fantasy exploration game for the browser. Perpetual dusk over a drowned
land: blighted forest, marshland, a ruined village, a graveyard, and rocky
cliffs, all wrapped around a great central mere fed by rivers. Twelve forgotten
places wait in the dark. Find them all.

Everything — every tile, sprite, and sound — is generated in code at load time.
There are no image files, no audio files, no dependencies, no build step.

## How to run

Double-click `index.html`. That's it. No server needed; the game runs from
`file://` in any modern browser (Chrome, Firefox, Edge, Safari).

Sound starts on your first keypress (browser autoplay rules).

## Controls

| Key | Action |
| --- | --- |
| WASD / arrow keys | Walk (8 directions) |
| E (or Enter / Space) | Touch — read stones, open chests, light fires |
| M | Mute / unmute |
| Esc | Rest (pause) / close text |
| any key | Begin, from the title screen |

## The world

- The world is seeded and procedural (~220x220 tiles). The seed is shown on
  the title screen and on the pause screen.
- Choose your own world with a URL parameter: `index.html?seed=anything`.
  The same seed always builds the same world.
- Shallow water can be waded (slowly). Deep water cannot. Every place of
  interest is guaranteed reachable from where you wake — the generator
  flood-fills the map and carves fords through rivers if anything is cut off.
- A faint rune at the screen edge points toward the nearest place you haven't
  found. Lit campfires stay lit, and mark where you've been.
- Finding all twelve places brings a quiet ending. The world stays open
  afterward.

## File map

```
index.html        canvas + script tags, in load order
js/util.js        seeded RNG, value noise, math helpers, shared constants
js/audio.js       WebAudio synthesis: drone, wind, lapping, footsteps, chimes
js/sprites.js     every tile/sprite drawn to offscreen canvases at load
js/content.js     POI definitions and stamps, lore text, relics, interactions
js/world.js       seeded worldgen: lake, rivers, biomes, POIs, reachability,
                  collision, chunk-cached terrain rendering
js/player.js      movement, collision, walk/idle animation, wading, lantern
js/lighting.js    darkness overlay, flickering lights, water reflections,
                  vignette + color grade
js/particles.js   embers, fireflies, splashes, ripples, ash, fog layers, crow
js/ui.js          hand-built 5x8 bitmap font, HUD, title/pause/ending screens
js/main.js        game loop, input, camera, states, render pipeline
```

## Technical notes

- Internal resolution is 480x270, integer-scaled to your window with
  `image-rendering: pixelated` — chunky pixels stay crisp.
- Terrain is pre-rendered into chunk canvases (LRU-cached); only water tiles
  animate per frame. Particles are pooled. The game holds 60fps.
- Lighting is a multiply-composited darkness buffer with additive radial
  lights, each flickering on its own phase, plus warm reflections that
  shimmer on water near light sources.
