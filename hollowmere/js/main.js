// HOLLOWMERE — main.js
// Canvas scaling, game loop, input, camera, states, render pipeline.
'use strict';

const Game = (() => {

  const W = U.VIEW_W, H = U.VIEW_H, T = U.TILE;

  let canvas, ctx;
  let state = 'title';           // title | play | pause | ending
  let t = 0;                     // global clock (seconds)
  let last = 0;
  let camX = 0, camY = 0;        // smoothed camera (top-left)
  let fade = 1, fadeTarget = 0, fadeSpeed = 0.8; // black overlay alpha
  let endT = 0;
  let seedStr = '';
  let waterProxT = 0;
  let muteToastShown = false;

  // input
  const input = new Set();       // 'up' 'down' 'left' 'right'
  let interactEdge = false;

  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
  };

  // reusable draw list (no per-frame allocation)
  const visList = [];
  const playerEntry = { player: true, sy: 0 };
  const bySy = (a, b) => a.sy - b.sy;

  function parseSeed() {
    try {
      const p = new URLSearchParams(location.search);
      const s = p.get('seed');
      if (s) return s.slice(0, 24);
    } catch (e) { /* file:// quirks */ }
    return String(10000 + Math.floor(Math.random() * 90000));
  }

  // ---------- boot ----------
  function boot() {
    canvas = document.getElementById('game');
    ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    seedStr = parseSeed();
    Sprites.init();
    World.init(seedStr);
    Light.init();
    FX.init();
    UI.init();
    Player.init(World.spawn);

    camX = U.clamp(Player.x - W / 2, 0, World.MW * T - W);
    camY = U.clamp(Player.y - H / 2, 0, World.MH * T - H);

    window.addEventListener('resize', fit);
    fit();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('blur', () => input.clear());

    fade = 1; fadeTarget = 0; fadeSpeed = 0.55; // slow reveal into the title
    requestAnimationFrame(loop);
  }

  function fit() {
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    // prefer integer scaling when close, for perfectly crisp pixels
    const s = scale >= 1 ? (scale - Math.floor(scale) < 0.22 ? Math.floor(scale) : scale) : scale;
    canvas.style.width = Math.round(W * s) + 'px';
    canvas.style.height = Math.round(H * s) + 'px';
  }

  // ---------- input ----------
  function onKeyDown(e) {
    if (e.repeat) { if (KEYMAP[e.code]) e.preventDefault(); return; }
    AudioSys.ensure();

    if (e.code === 'KeyM') {
      const m = AudioSys.toggleMute();
      Content.state.toast = { text: m ? 'muted' : 'sound returns', t: 1.6 };
      e.preventDefault();
      return;
    }

    if (state === 'title') {
      state = 'play';
      fade = 0.6; fadeTarget = 0; fadeSpeed = 0.7;
      e.preventDefault();
      return;
    }

    if (state === 'ending') {
      if (endT > 2.0) {
        state = 'play';
        fade = 0.4; fadeTarget = 0; fadeSpeed = 0.8;
      }
      e.preventDefault();
      return;
    }

    if (e.code === 'Escape') {
      if (Content.state.overlay) { Content.state.overlay = null; }
      else if (state === 'play') state = 'pause';
      else if (state === 'pause') state = 'play';
      e.preventDefault();
      return;
    }

    if (state === 'pause') return;

    if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space') {
      interactEdge = true;
      e.preventDefault();
      return;
    }
    if (KEYMAP[e.code]) {
      input.add(KEYMAP[e.code]);
      e.preventDefault();
    }
  }

  function onKeyUp(e) {
    if (KEYMAP[e.code]) input.delete(KEYMAP[e.code]);
  }

  // click / tap begins from the title (and doubles as the audio-unlock gesture)
  function onPointerDown() {
    AudioSys.ensure();
    if (state === 'title') {
      state = 'play';
      fade = 0.6; fadeTarget = 0; fadeSpeed = 0.7;
    } else if (state === 'ending' && endT > 2.0) {
      state = 'play';
      fade = 0.4; fadeTarget = 0; fadeSpeed = 0.8;
    }
    window.focus();
  }

  // ---------- ending hook (called by Content) ----------
  function triggerEnding() {
    state = 'ending';
    endT = 0;
    AudioSys.endingTone();
  }

  // ---------- update ----------
  function update(dt) {
    if (state === 'play') {
      if (Content.state.overlay) {
        if (interactEdge) { Content.interact(); }
      } else {
        Player.update(dt, input);
        Content.update(dt, Player.x, Player.y);
        if (interactEdge) Content.interact();
      }
      interactEdge = false;

      // camera follows with soft lag
      const tx = U.clamp(Player.x - W / 2, 0, World.MW * T - W);
      const ty = U.clamp(Player.y - H / 2, 0, World.MH * T - H);
      const k = Math.min(1, dt * 6.5);
      camX += (tx - camX) * k;
      camY += (ty - camY) * k;

      FX.update(dt, camX, camY);
      AudioSys.update(dt);

      waterProxT -= dt;
      if (waterProxT <= 0) {
        waterProxT = 0.3;
        AudioSys.setWaterProximity(World.waterProximity(Player.x, Player.y));
      }
    } else if (state === 'title') {
      FX.update(dt, camX, camY);
      AudioSys.update(dt);
      interactEdge = false;
    } else if (state === 'ending') {
      endT += dt;
      FX.update(dt, camX, camY);
      AudioSys.update(dt);
      interactEdge = false;
    } else {
      interactEdge = false;
    }

    fade += (fadeTarget - fade) * Math.min(1, fadeSpeed * dt * 4);
    if (Math.abs(fade - fadeTarget) < 0.005) fade = fadeTarget;
  }

  // ---------- render ----------
  function drawWorld(cx, cy) {
    // 1. ground chunks
    const CH = World.CH;
    const c0x = Math.floor(cx / (CH * T)), c0y = Math.floor(cy / (CH * T));
    const c1x = Math.floor((cx + W) / (CH * T)), c1y = Math.floor((cy + H) / (CH * T));
    for (let cyi = c0y; cyi <= c1y; cyi++) {
      for (let cxi = c0x; cxi <= c1x; cxi++) {
        if (cxi < 0 || cyi < 0 || cxi >= World.CW || cyi >= World.CW) continue;
        ctx.drawImage(World.getChunk(cxi, cyi), cxi * CH * T - cx, cyi * CH * T - cy);
      }
    }

    // 2. animated water + foam over the static chunk base
    const tx0 = Math.floor(cx / T), ty0 = Math.floor(cy / T);
    const tx1 = Math.floor((cx + W) / T), ty1 = Math.floor((cy + H) / T);
    const GID = World.GID;
    const ground = World.ground;
    const foamMask = World.foamMask;
    const deepF = Sprites.water.deep, shalF = Sprites.water.shallow, foamF = Sprites.water.foam;
    const wStep = Math.floor(t * 4.2);
    for (let ty = ty0; ty <= ty1; ty++) {
      if (ty < 0 || ty >= World.MH) continue;
      const rowI = ty * World.MW;
      for (let tx = tx0; tx <= tx1; tx++) {
        if (tx < 0 || tx >= World.MW) continue;
        const g0 = ground[rowI + tx];
        if (g0 !== GID.waterS && g0 !== GID.waterD) continue;
        const h = U.hash2i(tx, ty, 31);
        const f = (wStep + (h & 3)) & 3;
        const sx = tx * T - cx, sy = ty * T - cy;
        ctx.drawImage(g0 === GID.waterD ? deepF[f] : shalF[f], sx, sy);
        const m = foamMask[rowI + tx];
        if (m) {
          const ff = (Math.floor(t * 5.5) + (h >> 2 & 3)) & 3;
          if (m & 1) ctx.drawImage(foamF[0][ff], sx, sy);
          if (m & 2) ctx.drawImage(foamF[1][ff], sx, sy);
          if (m & 4) ctx.drawImage(foamF[2][ff], sx, sy);
          if (m & 8) ctx.drawImage(foamF[3][ff], sx, sy);
        }
      }
    }

    // 3. y-sorted objects + player
    visList.length = 0;
    const CHP = CH * T;
    const cc0x = Math.max(0, Math.floor((cx - 48) / CHP)), cc0y = Math.max(0, Math.floor((cy - 64) / CHP));
    const cc1x = Math.min(World.CW - 1, Math.floor((cx + W + 48) / CHP));
    const cc1y = Math.min(World.CW - 1, Math.floor((cy + H + 64) / CHP));
    for (let cyi = cc0y; cyi <= cc1y; cyi++) {
      for (let cxi = cc0x; cxi <= cc1x; cxi++) {
        const list = World.chunkObjs[cyi * World.CW + cxi];
        for (let i = 0; i < list.length; i++) {
          const o = list[i];
          if (o.dead) continue;
          if (o.x < cx - 48 || o.x > cx + W + 48) continue;
          if (o.y < cy - 24 || o.y > cy + H + 64) continue;
          visList.push(o);
        }
      }
    }
    playerEntry.sy = Player.y;
    visList.push(playerEntry);
    visList.sort(bySy);

    for (let i = 0; i < visList.length; i++) {
      const o = visList[i];
      if (o.player) { Player.draw(ctx, cx, cy); continue; }
      const spr = Sprites.obj[o.name];
      if (!spr) continue;
      const frames = spr.frames;
      const img = frames.length > 1
        ? frames[(Math.floor(t * 7) + o.animOff) % frames.length]
        : frames[0];
      ctx.drawImage(img, Math.round(o.x - cx) - spr.ax, Math.round(o.y + (o.dy || 0) - cy) - spr.ay);
    }

    // 4. scene particles (ripples, splashes, motes)
    FX.draw(ctx, cx, cy);

    // 5. darkness + light pools
    Light.render(ctx, cx, cy, t);

    // 6. light reflections on water, glowing particles, crow
    Light.drawReflections(ctx, cx, cy, t);
    FX.drawGlowing(ctx, cx, cy);
    FX.drawCrow(ctx, cx, cy);

    // 7. fog + vignette
    FX.drawFog(ctx, cx, cy, t);
    Light.drawVignette(ctx);
  }

  function render() {
    const cx = Math.round(camX), cy = Math.round(camY);
    ctx.fillStyle = '#07080c';
    ctx.fillRect(0, 0, W, H);

    drawWorld(cx, cy);

    if (state === 'title') {
      UI.drawTitle(ctx, t, seedStr);
    } else if (state === 'play') {
      UI.drawHUD(ctx, t, cx, cy);
    } else if (state === 'pause') {
      UI.drawPause(ctx, seedStr);
    } else if (state === 'ending') {
      UI.drawEnding(ctx, endT);
    }

    if (fade > 0.004) {
      ctx.fillStyle = 'rgba(4,5,10,' + Math.min(1, fade).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  function loop(ts) {
    const dt = Math.min(0.05, (ts - last) / 1000 || 0.016);
    last = ts;
    if (state !== 'pause') t += dt;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  window.addEventListener('load', boot);

  return {
    triggerEnding,
    get state() { return state; },
    get t() { return t; },
    get seedStr() { return seedStr; },
  };
})();
