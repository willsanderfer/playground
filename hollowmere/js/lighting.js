// HOLLOWMERE — lighting.js
// Full-screen darkness with radial light cutouts (multiply compositing),
// independent flicker, additive glow, water reflections, vignette + grade.
'use strict';

const Light = (() => {

  const W = U.VIEW_W, H = U.VIEW_H;
  let lightCanvas, lg;          // ambient*lights buffer (multiplied over scene)
  let glowWarm, glowCold;       // pre-rendered radial falloff sprites
  let vignette;                 // pre-rendered vignette + grade overlay
  let lights = [];

  const AMBIENT = '#5a628c';    // dusk floor: how dark unlit areas get

  function makeGlow(inner, mid) {
    const s = 128;
    const c = U.makeCanvas(s, s), g = c.getContext('2d');
    const grad = g.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.35, mid);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
    return c;
  }

  function makeVignette() {
    const c = U.makeCanvas(W, H), g = c.getContext('2d');
    const grad = g.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.82);
    grad.addColorStop(0, 'rgba(4,6,14,0)');
    grad.addColorStop(1, 'rgba(4,6,14,0.44)');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    // cool grade: faint blue wash
    g.fillStyle = 'rgba(46,62,110,0.05)';
    g.fillRect(0, 0, W, H);
    return c;
  }

  function init() {
    lightCanvas = U.makeCanvas(W, H);
    lg = lightCanvas.getContext('2d');
    glowWarm = makeGlow('rgba(255,216,160,1)', 'rgba(255,160,80,0.55)');
    glowCold = makeGlow('rgba(200,240,230,0.9)', 'rgba(110,180,170,0.45)');
    vignette = makeVignette();
    lights = [];
    // world-registered lights (torches, shrines…)
    for (const pl of World.pendingLights) {
      add(pl.x, pl.y, { r: pl.r, warm: pl.warm, emit: pl.emit });
    }
  }

  function add(x, y, opts) {
    opts = opts || {};
    const l = {
      x, y,
      r: opts.r || 50,
      warm: opts.warm !== false,
      flicker: opts.flicker !== undefined ? opts.flicker : 0.16,
      phase: Math.random() * 37,
      speed: 7 + Math.random() * 5,
      emit: !!opts.emit,       // FX spawns embers from these
      player: !!opts.player,
      on: true,
      _i: 1,                   // current flicker intensity (updated per frame)
    };
    lights.push(l);
    return l;
  }

  function flickerOf(l, t) {
    if (l.flicker <= 0) return 1;
    const s = Math.sin(t * l.speed + l.phase) * 0.6
            + Math.sin(t * l.speed * 2.7 + l.phase * 1.7) * 0.4;
    return 1 - l.flicker * (0.5 + 0.5 * s);
  }

  // multiply darkness + additive light pools, then glow pass
  function render(g, camX, camY, t) {
    lg.globalCompositeOperation = 'source-over';
    lg.fillStyle = AMBIENT;
    lg.fillRect(0, 0, W, H);
    lg.globalCompositeOperation = 'lighter';
    for (const l of lights) {
      if (!l.on) continue;
      const sx = l.x - camX, sy = l.y - camY;
      const fi = flickerOf(l, t);
      l._i = fi;
      const r = l.r * (0.94 + 0.06 * fi);
      if (sx < -r || sy < -r || sx > W + r || sy > H + r) continue;
      lg.globalAlpha = fi;
      lg.drawImage(l.warm ? glowWarm : glowCold, sx - r, sy - r, r * 2, r * 2);
    }
    lg.globalAlpha = 1;

    g.globalCompositeOperation = 'multiply';
    g.drawImage(lightCanvas, 0, 0);

    // soft additive bloom at each source
    g.globalCompositeOperation = 'lighter';
    for (const l of lights) {
      if (!l.on) continue;
      const sx = l.x - camX, sy = l.y - camY;
      const r = l.r * 0.5;
      if (sx < -r || sy < -r || sx > W + r || sy > H + r) continue;
      g.globalAlpha = 0.14 * l._i;
      g.drawImage(l.warm ? glowWarm : glowCold, sx - r, sy - r, r * 2, r * 2);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  // shimmering streaks of light on nearby water tiles
  function drawReflections(g, camX, camY, t) {
    const T = U.TILE;
    g.globalCompositeOperation = 'lighter';
    for (const l of lights) {
      if (!l.on) continue;
      const sx = l.x - camX, sy = l.y - camY;
      const r = l.r;
      if (sx < -r || sy < -r || sx > W + r || sy > H + r) continue;
      const tx0 = Math.floor((l.x - r) / T), tx1 = Math.floor((l.x + r) / T);
      const ty0 = Math.floor((l.y - r * 0.4) / T), ty1 = Math.floor((l.y + r) / T);
      for (let ty = ty0; ty <= ty1; ty++) {
        for (let tx = tx0; tx <= tx1; tx++) {
          if (!World.isWaterPx(tx * T + 8, ty * T + 8)) continue;
          const d = U.dist(tx * T + 8, ty * T + 8, l.x, l.y);
          if (d > r) continue;
          const fall = (1 - d / r);
          const h = U.hash2i(tx, ty, 1213);
          // two drifting dashes per tile
          for (let k = 0; k < 2; k++) {
            const hh = U.hash2i(tx * 7 + k, ty * 3, 977);
            const ph = (hh & 255) / 40;
            const wob = Math.sin(t * (1.1 + (h & 3) * 0.35) + ph);
            const dx = ((hh >> 3) % 10) + wob * 2.2;
            const dy = ((hh >> 7) % 12) + k * 5;
            const a = fall * 0.20 * (0.55 + 0.45 * Math.sin(t * 1.7 + ph * 2)) * l._i;
            if (a <= 0.02) continue;
            g.globalAlpha = a;
            g.fillStyle = l.warm ? '#ffb066' : '#9fd8cf';
            g.fillRect(Math.round(tx * T + dx - camX), Math.round(ty * T + dy - camY), 3 + (hh & 3), 1);
          }
        }
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  function drawVignette(g) {
    g.drawImage(vignette, 0, 0);
  }

  return { init, add, render, drawReflections, drawVignette, get lights() { return lights; } };
})();
