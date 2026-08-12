// HOLLOWMERE — particles.js
// Pooled particles (embers, fireflies, splashes, ash motes), ripple rings,
// drifting fog layers, and the occasional crow.
'use strict';

const FX = (() => {

  const MAXP = 200;
  const MAXR = 40;
  const W = U.VIEW_W, H = U.VIEW_H;

  // particle pool — no allocation during play
  const pool = [];
  for (let i = 0; i < MAXP; i++) {
    pool.push({ on: false, type: 0, x: 0, y: 0, vx: 0, vy: 0, t: 0, life: 1, seed: 0 });
  }
  const TYPE = { EMBER: 0, FIREFLY: 1, SPLASH: 2, MOTE: 3 };

  // ripple rings
  const rings = [];
  for (let i = 0; i < MAXR; i++) rings.push({ on: false, x: 0, y: 0, r: 0, life: 0, t: 0 });

  let fogA, fogB;
  let emitT = 0, moteT = 0, flyT = 0;

  // precomputed alpha ramps — no per-frame rgba string building
  const STEPS = 14;
  function ramp(r, g, b, maxA) {
    const out = new Array(STEPS + 1);
    for (let i = 0; i <= STEPS; i++) {
      out[i] = 'rgba(' + r + ',' + g + ',' + b + ',' + (maxA * i / STEPS).toFixed(3) + ')';
    }
    return out;
  }
  // index a ramp by fraction 0..1 of its max alpha
  function pick(rampArr, frac) {
    let i = (frac * STEPS + 0.5) | 0;
    if (i < 0) i = 0; else if (i > STEPS) i = STEPS;
    return rampArr[i];
  }
  const RAMP = {
    ring: ramp(150, 190, 205, 0.35),
    splash: ramp(160, 195, 210, 0.7),
    mote: ramp(140, 150, 170, 0.22),
    emberHot: ramp(255, 190, 110, 0.85),
    emberCool: ramp(232, 120, 50, 0.85),
    firefly: ramp(190, 230, 190, 0.55),
  };

  // crow flyover
  const crowState = { on: false, x: 0, y: 0, vx: 0, flap: 0, timer: 14 };

  function alloc() {
    for (const p of pool) if (!p.on) return p;
    return null;
  }

  function spawn(type, x, y, vx, vy, life) {
    const p = alloc();
    if (!p) return null;
    p.on = true; p.type = type; p.x = x; p.y = y; p.vx = vx; p.vy = vy;
    p.t = 0; p.life = life; p.seed = Math.random() * 100;
    return p;
  }

  function splash(x, y, n) {
    for (let i = 0; i < n; i++) {
      spawn(TYPE.SPLASH, x + (Math.random() * 6 - 3), y + (Math.random() * 3 - 1),
            Math.random() * 22 - 11, -18 - Math.random() * 16, 0.45);
    }
  }

  function ripple(x, y) {
    for (const r of rings) {
      if (!r.on) {
        r.on = true; r.x = x; r.y = y; r.r = 2; r.life = 0.9; r.t = 0;
        return;
      }
    }
  }

  function makeFog(seed, scale, thresh) {
    const s = 192;
    const c = U.makeCanvas(s, s), g = c.getContext('2d');
    const n = U.makeNoise(seed);
    const img = g.createImageData(s, s);
    const d = img.data;
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        // torus-wrapped noise so the tile seams vanish
        const a = x / s * Math.PI * 2, b = y / s * Math.PI * 2;
        const nx = Math.cos(a) * scale, ny = Math.sin(a) * scale;
        const nz = Math.cos(b) * scale, nw = Math.sin(b) * scale;
        const v = (n.fbm(nx + 7 + nz * 0.7, ny + 13 + nw * 0.7, 3) +
                   n.fbm(nz + 31, nw + 5, 2)) * 0.5;
        const al = U.smoothstep(thresh, thresh + 0.32, v);
        const o = (y * s + x) * 4;
        d[o] = 172; d[o + 1] = 186; d[o + 2] = 205;
        d[o + 3] = Math.round(al * 255);
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  function init() {
    for (const p of pool) p.on = false;
    for (const r of rings) r.on = false;
    fogA = makeFog(0xF06, 1.6, 0.52);
    fogB = makeFog(0xB0A, 2.3, 0.55);
    crowState.on = false;
    crowState.timer = 10 + Math.random() * 14;
  }

  function update(dt, camX, camY) {
    // ambient emitters
    emitT -= dt;
    if (emitT <= 0) {
      emitT = 0.10;
      // embers from lit warm sources on screen
      for (const l of Light.lights) {
        if (!l.emit || !l.on) continue;
        const sx = l.x - camX, sy = l.y - camY;
        if (sx < -20 || sy < -20 || sx > W + 20 || sy > H + 20) continue;
        if (Math.random() < 0.55) {
          spawn(TYPE.EMBER, l.x + Math.random() * 8 - 4, l.y + 4,
                Math.random() * 6 - 3, -14 - Math.random() * 10, 1.3 + Math.random());
        }
      }
    }
    // fireflies over marsh/graves near the player
    flyT -= dt;
    if (flyT <= 0) {
      flyT = 0.5;
      const px = camX + Math.random() * W, py = camY + Math.random() * H;
      const g = World.groundAtPx(px, py);
      if ((g === World.GID.marsh || g === World.GID.grave || g === World.GID.mud) && Math.random() < 0.7) {
        spawn(TYPE.FIREFLY, px, py - 4, Math.random() * 8 - 4, Math.random() * 4 - 2, 4 + Math.random() * 3);
      }
    }
    // slow ash motes everywhere
    moteT -= dt;
    if (moteT <= 0) {
      moteT = 0.7;
      spawn(TYPE.MOTE, camX + Math.random() * W, camY + Math.random() * H,
            3 + Math.random() * 4, 1.5 + Math.random() * 2, 6);
    }

    for (const p of pool) {
      if (!p.on) continue;
      p.t += dt;
      if (p.t >= p.life) { p.on = false; continue; }
      if (p.type === TYPE.EMBER) {
        p.x += (p.vx + Math.sin(p.t * 6 + p.seed) * 6) * dt;
        p.y += p.vy * dt;
        p.vy *= (1 - dt * 0.4);
      } else if (p.type === TYPE.FIREFLY) {
        p.x += (p.vx + Math.sin(p.t * 1.7 + p.seed) * 7) * dt;
        p.y += (p.vy + Math.cos(p.t * 1.3 + p.seed * 2) * 5) * dt;
      } else if (p.type === TYPE.SPLASH) {
        p.vy += 160 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
      } else { // MOTE
        p.x += (p.vx + Math.sin(p.t * 0.8 + p.seed) * 3) * dt;
        p.y += p.vy * dt;
      }
    }

    for (const r of rings) {
      if (!r.on) continue;
      r.t += dt;
      if (r.t >= r.life) { r.on = false; continue; }
      r.r = 2 + r.t * 14;
    }

    // crow
    if (crowState.on) {
      crowState.x += crowState.vx * dt;
      crowState.y += Math.sin(crowState.x * 0.02) * 12 * dt;
      crowState.flap += dt * 9;
      if ((crowState.vx > 0 && crowState.x > camX + W + 30) ||
          (crowState.vx < 0 && crowState.x < camX - 30)) {
        crowState.on = false;
        crowState.timer = 18 + Math.random() * 26;
      }
    } else {
      crowState.timer -= dt;
      if (crowState.timer <= 0) {
        crowState.on = true;
        const fromLeft = Math.random() < 0.5;
        crowState.x = fromLeft ? camX - 24 : camX + W + 24;
        crowState.y = camY + 20 + Math.random() * (H * 0.4);
        crowState.vx = (fromLeft ? 1 : -1) * (46 + Math.random() * 22);
        crowState.flap = 0;
        AudioSys.caw();
      }
    }
  }

  // world-space particles (before lighting so they sit in the scene;
  // embers/fireflies re-drawn additively so they glow through the dark)
  function draw(g, camX, camY) {
    for (const r of rings) {
      if (!r.on) continue;
      g.strokeStyle = pick(RAMP.ring, 1 - r.t / r.life);
      g.lineWidth = 1;
      g.beginPath();
      g.ellipse(Math.round(r.x - camX), Math.round(r.y - camY), r.r, r.r * 0.45, 0, 0, Math.PI * 2);
      g.stroke();
    }
    for (const p of pool) {
      if (!p.on) continue;
      const sx = Math.round(p.x - camX), sy = Math.round(p.y - camY);
      if (sx < -4 || sy < -4 || sx > W + 4 || sy > H + 4) continue;
      const k = p.t / p.life;
      if (p.type === TYPE.SPLASH) {
        g.fillStyle = pick(RAMP.splash, 1 - k);
        g.fillRect(sx, sy, 1, 1);
      } else if (p.type === TYPE.MOTE) {
        g.fillStyle = pick(RAMP.mote, Math.sin(Math.PI * Math.min(1, k * 1.2)));
        g.fillRect(sx, sy, 1, 1);
      }
    }
  }

  // glowing particles drawn after the darkness pass
  function drawGlowing(g, camX, camY) {
    g.globalCompositeOperation = 'lighter';
    for (const p of pool) {
      if (!p.on) continue;
      const sx = Math.round(p.x - camX), sy = Math.round(p.y - camY);
      if (sx < -4 || sy < -4 || sx > W + 4 || sy > H + 4) continue;
      const k = p.t / p.life;
      if (p.type === TYPE.EMBER) {
        g.fillStyle = pick(k < 0.4 ? RAMP.emberHot : RAMP.emberCool, 1 - k);
        g.fillRect(sx, sy, 1, 1);
      } else if (p.type === TYPE.FIREFLY) {
        const blink = 0.5 + 0.5 * Math.sin(p.t * 5 + p.seed * 3);
        const frac = blink * Math.sin(Math.PI * Math.min(1, k * 1.1));
        if (frac > 0.08) {
          g.fillStyle = pick(RAMP.firefly, frac);
          g.fillRect(sx, sy, 1, 1);
        }
      }
    }
    g.globalCompositeOperation = 'source-over';
  }

  // crow drawn over everything but fog (it flies high)
  function drawCrow(g, camX, camY) {
    if (!crowState.on) return;
    const f = Sprites.crow[Math.floor(crowState.flap) % 2];
    const sx = Math.round(crowState.x - camX), sy = Math.round(crowState.y - camY);
    if (crowState.vx < 0) {
      g.save(); g.translate(sx, sy); g.scale(-1, 1);
      g.drawImage(f, -f.width, 0); g.restore();
    } else {
      g.drawImage(f, sx, sy);
    }
    // small shadow hint
    g.fillStyle = 'rgba(5,6,10,0.12)';
    g.fillRect(sx + 2, sy + 26, 6, 1);
  }

  // two parallax fog layers, screen-space, wrapping
  function drawFog(g, camX, camY, t) {
    const layers = [
      { c: fogA, sp: 6.0, py: 0.20, alpha: 0.065, drift: 4.0, sc: 2 },
      { c: fogB, sp: 10.5, py: 0.32, alpha: 0.045, drift: 7.5, sc: 3 },
    ];
    for (const L of layers) {
      const s = L.c.width * L.sc;
      let ox = ((camX * L.py + t * L.sp) % s + s) % s;
      let oy = ((camY * L.py + Math.sin(t * 0.05) * L.drift * 6) % s + s) % s;
      g.globalAlpha = L.alpha;
      for (let y = -oy; y < H; y += s) {
        for (let x = -ox; x < W; x += s) {
          g.drawImage(L.c, Math.round(x), Math.round(y), s, s);
        }
      }
    }
    g.globalAlpha = 1;
  }

  return { init, update, draw, drawGlowing, drawCrow, drawFog, splash, ripple };
})();
