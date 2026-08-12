// HOLLOWMERE — sprites.js
// Every tile and sprite in the game is generated here at load time,
// drawn pixel-by-pixel onto offscreen canvases. No image files exist.
'use strict';

const Sprites = (() => {

  // ---------- palette (desaturated dusk; warm orange is the only saturated hue) ----------
  const P = {
    black: '#07080c',
    d1: '#0d0f16', d2: '#12141e', d3: '#1a1d2a',
    bg1: '#232838', bg2: '#2e3547', bg3: '#3d4559', bg4: '#4e586e', bg5: '#657085',
    g0: '#1d241a', g1: '#252e20', g2: '#2f3b28', g3: '#3d4c32', g4: '#4f613f', g5: '#66794f',
    bone0: '#6e6a5c', bone1: '#8f8874', bone2: '#b3ab93', bone3: '#d8cfb4',
    s0: '#22222a', s1: '#2c2c34', s2: '#3d3d46', s3: '#50505a', s4: '#666672', s5: '#7e7e8a',
    wood0: '#231d17', wood1: '#33291f', wood2: '#443728', wood3: '#554634',
    mud0: '#241f19', mud1: '#2e2822', mud2: '#3a332a',
    wDeep0: '#0e1320', wDeep1: '#131a2b', wDeep2: '#1b2536',
    wShal0: '#233448', wShal1: '#2c405a', wShal2: '#3a516b', wGlint: '#5b7f96', wGlint2: '#84a9bc',
    foam0: '#7d929a', foam1: '#b0c2c7',
    ember: '#e8823a', flame: '#ffb347', flameHi: '#ffe6a3', fireDeep: '#a3441e',
    cold0: '#4e7a78', cold1: '#7fb5ae', cold2: '#c2e8df',
  };

  const T = U.TILE;
  const tiles = {};   // name -> [variant canvases]
  const water = {};   // deep:[4], shallow:[4], foam: [dir][4]
  const obj = {};     // name -> {frames:[canvas], ax, ay}
  const player = {};  // dir -> [4 canvases], idle -> [2]
  let crow = [];      // flying frames
  let rngG = null;    // art rng (fixed seed so art is stable across worlds)

  function cnv(w, h) { return U.makeCanvas(w, h); }
  function g2d(c) { const g = c.getContext('2d'); g.imageSmoothingEnabled = false; return g; }
  function px(g, x, y, col) { g.fillStyle = col; g.fillRect(x | 0, y | 0, 1, 1); }
  function rect(g, x, y, w, h, col) { g.fillStyle = col; g.fillRect(x | 0, y | 0, w, h); }

  // draw string pixel-map. rows: array of strings; pal: char -> color
  function pmap(rows, pal) {
    const h = rows.length, w = rows[0].length;
    const c = cnv(w, h), g = g2d(c);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const ch = rows[y][x];
        if (ch !== '.' && pal[ch]) px(g, x, y, pal[ch]);
      }
    }
    return c;
  }

  function mirror(c) {
    const m = cnv(c.width, c.height), g = g2d(m);
    g.translate(c.width, 0); g.scale(-1, 1);
    g.drawImage(c, 0, 0);
    return m;
  }

  function rotate(c, quarterTurns) {
    const m = cnv(c.width, c.height), g = g2d(m);
    g.translate(c.width / 2, c.height / 2);
    g.rotate(quarterTurns * Math.PI / 2);
    g.drawImage(c, -c.width / 2, -c.height / 2);
    return m;
  }

  // ---------- ground tiles ----------
  // Generic speckled ground: fill base, scatter specks deterministically.
  function texTile(base, specks, extra) {
    const c = cnv(T, T), g = g2d(c);
    rect(g, 0, 0, T, T, base);
    for (const [col, count] of specks) {
      for (let i = 0; i < count; i++) {
        px(g, rngG.int(0, T - 1), rngG.int(0, T - 1), col);
      }
    }
    if (extra) extra(g);
    return c;
  }

  function bladeExtra(colA, colB) {
    return (g) => {
      const n = rngG.int(2, 4);
      for (let i = 0; i < n; i++) {
        const x = rngG.int(1, T - 2), y = rngG.int(2, T - 2);
        px(g, x, y, colA); px(g, x, y - 1, colB);
      }
    };
  }

  function cobbleTile(missing) {
    const c = cnv(T, T), g = g2d(c);
    rect(g, 0, 0, T, T, P.d2);
    const cols = [P.s2, P.s3, P.s2, P.s3];
    for (let ry = 0; ry < 4; ry++) {
      const off = (ry % 2) * 2;
      for (let rx = -1; rx < 5; rx++) {
        const sx = rx * 4 + off, sy = ry * 4;
        if (missing && rngG.chance(0.18)) {
          rect(g, sx + 1, sy + 1, 3, 3, rngG.chance(0.5) ? P.g1 : P.d3);
          continue;
        }
        rect(g, sx + 1, sy + 1, 3, 3, rngG.pick(cols));
        px(g, sx + 1, sy + 1, P.s4); // top-left catchlight
      }
    }
    // moss creep
    for (let i = 0; i < rngG.int(2, 6); i++) px(g, rngG.int(0, 15), rngG.int(0, 15), P.g2);
    return c;
  }

  function plankTile(vertical) {
    const c = cnv(T, T), g = g2d(c);
    rect(g, 0, 0, T, T, P.wood1);
    for (let i = 0; i < 4; i++) {
      const p = i * 4;
      if (vertical) {
        rect(g, p, 0, 3, T, rngG.chance(0.5) ? P.wood2 : P.wood1);
        rect(g, p + 3, 0, 1, T, P.wood0);
      } else {
        rect(g, 0, p, T, 3, rngG.chance(0.5) ? P.wood2 : P.wood1);
        rect(g, 0, p + 3, T, 1, P.wood0);
      }
    }
    for (let i = 0; i < 3; i++) px(g, rngG.int(0, 15), rngG.int(0, 15), P.wood3);
    px(g, rngG.int(1, 14), rngG.int(1, 14), P.s4); // nail
    return c;
  }

  function buildTiles() {
    const V = 3; // variants per ground type
    const mk = (name, fn) => { tiles[name] = []; for (let i = 0; i < V; i++) tiles[name].push(fn()); };

    mk('grass',  () => texTile(P.g2, [[P.g1, 26], [P.g3, 18], [P.g0, 8], [P.bone1, 2]], bladeExtra(P.g3, P.g4)));
    mk('forest', () => texTile(P.g1, [[P.g0, 30], [P.g2, 14], [P.d3, 10], [P.wood1, 3]], bladeExtra(P.g2, P.g3)));
    mk('marsh',  () => texTile('#28301f', [[P.g0, 20], ['#333f26', 16], ['#22303a', 8], [P.mud1, 6]], bladeExtra('#3d4c2b', '#4c5c35')));
    mk('mud',    () => texTile(P.mud1, [[P.mud0, 24], [P.mud2, 16], [P.d2, 6]]));
    mk('sand',   () => texTile('#4c483c', [['#403c31', 22], ['#5a5546', 14], [P.bone1, 4]]));
    mk('rock',   () => texTile(P.s2, [[P.s1, 24], [P.s3, 16], [P.s0, 8], [P.g2, 3]]));
    mk('gravel', () => texTile(P.s1, [[P.s0, 20], [P.s2, 18], [P.s3, 8], [P.bone0, 3]]));
    mk('path',   () => texTile('#37322a', [['#2c2820', 20], ['#443e33', 14], [P.s2, 5]]));
    mk('cobble', () => cobbleTile(true));
    mk('cobbleGood', () => cobbleTile(false));
    mk('plank',  () => plankTile(false));
    mk('grave',  () => texTile('#2b3226', [[P.g0, 24], ['#363f2c', 14], [P.mud1, 8], [P.bone1, 3]]));
    mk('cliffTop', () => texTile(P.s3, [[P.s2, 22], [P.s4, 14], [P.s1, 6]]));
  }

  // cliff face tile: drawn where rock meets lower ground (south edge)
  function buildCliffFace() {
    tiles.cliffFace = [];
    for (let v = 0; v < 3; v++) {
      const c = cnv(T, T), g = g2d(c);
      rect(g, 0, 0, T, T, P.s1);
      for (let y = 0; y < T; y += 4) {
        for (let x = 0; x < T; x += rngG.int(3, 5)) {
          rect(g, x, y, rngG.int(2, 4), 3, rngG.chance(0.5) ? P.s2 : P.s1);
        }
        rect(g, 0, y + 3, T, 1, P.s0);
      }
      rect(g, 0, 0, T, 1, P.s4); // lit top lip
      for (let i = 0; i < 4; i++) px(g, rngG.int(0, 15), rngG.int(0, 15), P.s0);
      tiles.cliffFace.push(c);
    }
  }

  // ---------- water ----------
  function waterFrame(kind, f) {
    const c = cnv(T, T), g = g2d(c);
    const deep = kind === 'deep';
    rect(g, 0, 0, T, T, deep ? P.wDeep0 : P.wShal0);
    // broad soft blotches
    for (let i = 0; i < 5; i++) {
      const h = U.hash2i(i, kind === 'deep' ? 7 : 13, 999);
      const x = h % T, y = (h >> 4) % T, w = 2 + (h >> 8) % 4;
      rect(g, x, y, w, 2, deep ? P.wDeep1 : P.wShal1);
    }
    // drifting ripple dashes — positions derived from hash, x scrolls with frame
    const n = deep ? 6 : 9;
    for (let i = 0; i < n; i++) {
      const h = U.hash2i(i * 31, deep ? 3 : 5, 4242);
      const y = h % T;
      const x = (h % 23 + f * 2) % (T + 6) - 3;
      const len = 2 + (h >> 6) % 3;
      g.fillStyle = deep ? P.wDeep2 : P.wShal2;
      g.fillRect(x, y, len, 1);
    }
    // twinkling glints (shallow only, brighter)
    if (!deep) {
      for (let i = 0; i < 4; i++) {
        const h = U.hash2i(i * 17, f, 771);
        if ((h & 3) === 0) continue; // some frames missing = twinkle
        px(g, h % T, (h >> 5) % T, (h & 8) ? P.wGlint : P.wGlint2);
      }
    } else {
      const h = U.hash2i(f, 9, 771);
      if ((h & 3) === 0) px(g, h % T, (h >> 5) % T, P.wShal2);
    }
    return c;
  }

  // foam strip along the TOP edge (rotated for other edges at build time)
  function foamFrame(f) {
    const c = cnv(T, T), g = g2d(c);
    for (let x = 0; x < T; x++) {
      const h = U.hash2i(x, f, 313);
      const depth = 1 + (h % 3);                 // wavy line 1..3 px tall
      const shift = ((h >> 4) & 1);
      for (let y = 0; y < depth; y++) {
        px(g, x, y + shift, y === 0 ? P.foam1 : P.foam0);
      }
      if ((h & 12) === 0) px(g, x, depth + shift + 1, P.foam0); // stray fleck
    }
    return c;
  }

  function buildWater() {
    water.deep = []; water.shallow = [];
    for (let f = 0; f < 4; f++) {
      water.deep.push(waterFrame('deep', f));
      water.shallow.push(waterFrame('shallow', f));
    }
    // foam[dir][frame]; dir 0=N 1=E 2=S 3=W
    water.foam = [[], [], [], []];
    for (let f = 0; f < 4; f++) {
      const base = foamFrame(f);
      water.foam[0].push(base);
      water.foam[1].push(rotate(base, 1));
      water.foam[2].push(rotate(base, 2));
      water.foam[3].push(rotate(base, 3));
    }
  }

  // ---------- objects ----------
  function addObj(name, frames, ax, ay, extra) {
    obj[name] = Object.assign({ frames: Array.isArray(frames) ? frames : [frames], ax, ay }, extra || {});
  }

  function deadTree() {
    const w = 30, h = 38;
    const c = cnv(w, h), g = g2d(c);
    const baseX = w >> 1;
    // dead wood at dusk: desaturated gray-browns, not warm timber
    const bark0 = '#17171d', bark1 = '#2b2a31', bark2 = '#413e46';

    function branch(x0, y0, dirX, len, thick) {
      let bx = x0, by = y0, dx = dirX;
      for (let i = 0; i < len; i++) {
        rect(g, bx, by, thick, 1, bark1);
        if (thick > 1 || rngG.chance(0.4)) px(g, bx, by, bark2);
        bx += dx;
        by -= rngG.chance(0.7) ? 1 : 0;
        if (rngG.chance(0.15)) dx = -dx;
        if (rngG.chance(0.25) && thick > 1) thick--;
        if (bx < 1 || bx > w - 2 || by < 1) return;
        // sub-twig
        if (i > 1 && rngG.chance(0.3)) {
          const tl = rngG.int(2, 4);
          let tx2 = bx, ty2 = by;
          const tdx = rngG.chance(0.5) ? 1 : -1;
          for (let j = 0; j < tl; j++) {
            tx2 += tdx; ty2 -= 1;
            if (tx2 < 1 || tx2 > w - 2 || ty2 < 1) break;
            px(g, tx2, ty2, bark1);
          }
        }
      }
    }

    // trunk: wide, crooked, tapering
    let tx = baseX + rngG.int(-1, 1);
    const crownY = rngG.int(7, 11);
    for (let y = h - 1; y >= crownY; y--) {
      const t = (y - crownY) / (h - 1 - crownY); // 1 at base
      const tw = t > 0.8 ? 5 : t > 0.45 ? 4 : t > 0.18 ? 3 : 2;
      rect(g, tx - (tw >> 1), y, tw, 1, bark1);
      px(g, tx - (tw >> 1), y, bark2);            // moonlit left edge
      px(g, tx - (tw >> 1) + tw - 1, y, bark0);   // shadowed right
      if (rngG.chance(0.22)) tx += rngG.int(-1, 1);
      tx = U.clamp(tx, 7, w - 7);
      // branches sprout from the upper trunk
      if (y < h * 0.6 && rngG.chance(0.42)) {
        const dirX = rngG.chance(0.5) ? 1 : -1;
        branch(tx + dirX * 2, y, dirX, rngG.int(5, 11), rngG.chance(0.6) ? 2 : 1);
      }
    }
    // splintered crown fork
    branch(tx, crownY, 1, rngG.int(4, 7), 2);
    branch(tx, crownY + 2, -1, rngG.int(4, 7), 2);
    // hollow knot
    if (rngG.chance(0.5)) { const ky = h - rngG.int(8, 14); px(g, tx, ky, bark0); px(g, tx, ky + 1, bark0); }
    // root flare
    rect(g, baseX - 4, h - 1, 3, 1, bark0);
    rect(g, baseX + 2, h - 1, 3, 1, bark0);
    px(g, baseX - 3, h - 2, bark1); px(g, baseX + 2, h - 2, bark1);
    // moss at the foot
    if (rngG.chance(0.6)) { px(g, baseX - 2, h - 2, P.g3); px(g, baseX + 1, h - 3, P.g3); }
    return { c, ax: baseX, ay: h - 1 };
  }

  function rockSprite(big) {
    const w = big ? 16 : 9, h = big ? 12 : 7;
    const c = cnv(w, h), g = g2d(c);
    // lumpy blob rows
    for (let y = 2; y < h; y++) {
      const t = (y - 2) / (h - 2);
      const half = Math.floor((w / 2 - 1) * Math.sqrt(1 - (1 - t) * (1 - t) * 0.55) + 1);
      rect(g, (w >> 1) - half, y, half * 2, 1, P.s2);
    }
    rect(g, 2, 1, w - 5, 2, P.s3);
    rect(g, 2, 1, 3, 1, P.s4);
    for (let i = 0; i < (big ? 6 : 3); i++) px(g, rngG.int(1, w - 2), rngG.int(2, h - 2), rngG.pick([P.s1, P.g2, P.s3]));
    rect(g, 1, h - 1, w - 2, 1, P.s0);
    return { c, ax: w >> 1, ay: h - 1 };
  }

  function gravestone(kind) {
    const c = cnv(14, 16), g = g2d(c);
    const mossy = (x, y) => { if (rngG.chance(0.35)) px(g, x, y, P.g3); };
    if (kind === 0) { // rounded slab
      rect(g, 3, 4, 8, 11, P.s3); rect(g, 4, 2, 6, 2, P.s3);
      rect(g, 3, 4, 1, 10, P.s4); rect(g, 4, 2, 1, 2, P.s4);
      rect(g, 10, 4, 1, 11, P.s1);
      px(g, 6, 6, P.s1); px(g, 8, 6, P.s1); rect(g, 6, 8, 3, 1, P.s1); // worn epitaph
      mossy(5, 12); mossy(9, 10); mossy(4, 7);
    } else if (kind === 1) { // cross
      rect(g, 6, 2, 2, 13, P.s3); rect(g, 3, 5, 8, 2, P.s3);
      px(g, 6, 2, P.s4); px(g, 3, 5, P.s4);
      rect(g, 7, 6, 1, 8, P.s1);
      mossy(6, 12); mossy(7, 4);
    } else if (kind === 2) { // broken, leaning
      rect(g, 3, 8, 8, 7, P.s3);
      rect(g, 3, 8, 1, 7, P.s4);
      px(g, 4, 7, P.s3); px(g, 6, 6, P.s3); px(g, 9, 7, P.s3); // jagged break
      rect(g, 10, 9, 1, 6, P.s1);
      mossy(5, 11); mossy(8, 13);
    } else { // small obelisk marker
      rect(g, 5, 3, 4, 12, P.s3); rect(g, 6, 1, 2, 2, P.s3);
      rect(g, 5, 3, 1, 12, P.s4); rect(g, 8, 3, 1, 12, P.s1);
      mossy(6, 10); mossy(7, 5);
    }
    rect(g, 3, 15, 8, 1, P.s0);
    return { c, ax: 7, ay: 15 };
  }

  function wallSprite(broken) {
    const w = 16, h = broken ? 14 : 24;
    const c = cnv(w, h), g = g2d(c);
    // top face
    rect(g, 0, 0, w, 3, P.s4);
    rect(g, 0, 0, w, 1, P.s5);
    // front face: coursed stone
    for (let y = 3; y < h; y += 4) {
      const off = ((y / 4) % 2) * 3;
      for (let x = -2; x < w + 2; x += 6) {
        rect(g, x + off, y, 5, 3, rngG.chance(0.5) ? P.s2 : P.s3);
        rect(g, x + off, y + 3, 6, 1, P.s0);
        px(g, x + off, y, P.s4);
      }
    }
    if (broken) {
      // ragged top
      for (let x = 0; x < w; x++) {
        const d = rngG.int(0, 4);
        g.clearRect(x, 0, 1, d);
        if (d > 0 && d < 14) px(g, x, d, P.s4);
      }
    }
    for (let i = 0; i < 4; i++) px(g, rngG.int(0, w - 1), rngG.int(3, h - 2), P.g2); // moss
    return { c, ax: 8, ay: h - 1 };
  }

  function rubble() {
    const c = cnv(16, 9), g = g2d(c);
    for (let i = 0; i < 9; i++) {
      const x = rngG.int(0, 12), y = rngG.int(2, 6), s = rngG.int(1, 3);
      rect(g, x, y, s, s, rngG.pick([P.s2, P.s3, P.s1]));
      px(g, x, y, P.s4);
    }
    return { c, ax: 8, ay: 8 };
  }

  function standingStone() {
    const w = 12, h = 26;
    const c = cnv(w, h), g = g2d(c);
    let half = 2;
    for (let y = 1; y < h; y++) {
      const t = y / h;
      half = 2 + Math.floor(t * 2.5) + (rngG.chance(0.15) ? 1 : 0);
      half = Math.min(half, 5);
      rect(g, 6 - half, y, half * 2, 1, P.s3);
      px(g, 6 - half, y, P.s4);
      px(g, 5 + half, y, P.s1);
    }
    for (let i = 0; i < 6; i++) px(g, rngG.int(3, 8), rngG.int(4, h - 2), rngG.pick([P.s2, P.g3, P.s1]));
    // faint carved rune
    const ry = rngG.int(6, 14);
    px(g, 6, ry, P.bg5); px(g, 6, ry + 1, P.bg5); px(g, 5, ry + 2, P.bg5); px(g, 7, ry + 2, P.bg5);
    rect(g, 2, h - 1, 8, 1, P.s0);
    return { c, ax: 6, ay: h - 1 };
  }

  function obeliskSprite() {
    const w = 14, h = 38;
    const c = cnv(w, h), g = g2d(c);
    for (let y = 2; y < h; y++) {
      const t = y / h;
      const half = 2 + Math.floor(t * 3);
      rect(g, 7 - half, y, half * 2, 1, P.s3);
      px(g, 7 - half, y, P.s4);
      px(g, 6 + half, y, P.s1);
    }
    rect(g, 6, 0, 2, 3, P.s4); // tip
    // rune column (cold glow — Light adds the halo)
    for (let y = 8; y < 30; y += 4) {
      px(g, 7, y, P.cold1); px(g, 6, y + 1, P.cold0); px(g, 8, y + 1, P.cold0);
    }
    rect(g, 3, h - 1, 8, 1, P.s0);
    return { c, ax: 7, ay: h - 1 };
  }

  function statueSprite(sunken) {
    const w = 16, h = sunken ? 18 : 28;
    const c = cnv(w, h), g = g2d(c);
    // plinth (only when standing on land)
    if (!sunken) { rect(g, 3, h - 4, 10, 4, P.s2); rect(g, 3, h - 4, 10, 1, P.s4); }
    const baseY = sunken ? h - 1 : h - 4;
    // robed figure: tall tapered body
    for (let y = 8; y < baseY; y++) {
      const t = (y - 8) / (baseY - 8);
      const half = 2 + Math.floor(t * 2);
      rect(g, 8 - half, y, half * 2, 1, P.bone1);
      px(g, 8 - half, y, P.bone2);
      px(g, 7 + half, y, P.bone0);
    }
    // head bowed
    rect(g, 6, 3, 4, 5, P.bone1); px(g, 6, 3, P.bone2);
    rect(g, 6, 7, 4, 1, P.bone0);
    // broken arm stumps
    rect(g, 4, 10, 2, 2, P.bone0); rect(g, 10, 10, 2, 3, P.bone1);
    // weathering
    for (let i = 0; i < 7; i++) px(g, rngG.int(5, 11), rngG.int(4, baseY - 1), rngG.pick([P.bone0, P.g3, P.s3]));
    if (sunken) {
      // waterline lap
      rect(g, 2, h - 2, 12, 1, P.wShal2);
      rect(g, 3, h - 1, 10, 1, P.foam0);
    }
    return { c, ax: 8, ay: h - 1 };
  }

  function wellSprite() {
    const c = cnv(20, 22), g = g2d(c);
    // roof beam
    rect(g, 3, 0, 14, 2, P.wood2); rect(g, 3, 0, 14, 1, P.wood3);
    rect(g, 4, 2, 2, 12, P.wood1); rect(g, 14, 2, 2, 12, P.wood1);
    // rope + bucket
    rect(g, 10, 2, 1, 6, P.bone0);
    rect(g, 9, 8, 3, 3, P.wood2); rect(g, 9, 8, 3, 1, P.wood3);
    // stone ring
    rect(g, 2, 13, 16, 8, P.s3);
    rect(g, 2, 13, 16, 1, P.s4);
    rect(g, 5, 15, 10, 4, P.d1); // dark mouth
    for (let i = 0; i < 6; i++) px(g, rngG.int(2, 17), rngG.int(13, 20), rngG.pick([P.s2, P.g3]));
    rect(g, 2, 21, 16, 1, P.s0);
    return { c, ax: 10, ay: 21 };
  }

  function gallowsSprite() {
    const c = cnv(36, 40), g = g2d(c);
    // weathered gray timber — warm browns go muddy under the dusk multiply
    const t0 = '#1b1a20', t1 = '#33313a', t2 = '#4a4750';
    // platform
    rect(g, 2, 30, 32, 8, t1);
    for (let x = 2; x < 34; x += 4) rect(g, x, 30, 1, 8, t0);
    rect(g, 2, 30, 32, 1, t2);
    // platform legs
    rect(g, 4, 38, 2, 2, t0); rect(g, 30, 38, 2, 2, t0);
    // steps
    rect(g, 31, 34, 5, 2, t1); rect(g, 33, 36, 4, 2, t1); rect(g, 31, 34, 5, 1, t2);
    // upright post rising from the platform
    rect(g, 7, 3, 4, 28, t1);
    rect(g, 7, 3, 1, 28, t2); rect(g, 10, 3, 1, 28, t0);
    // crossbeam
    rect(g, 7, 2, 22, 3, t1); rect(g, 7, 2, 22, 1, t2); rect(g, 7, 4, 22, 1, t0);
    // angled brace
    px(g, 12, 6, t1); px(g, 13, 5, t1); px(g, 14, 5, t1); px(g, 11, 7, t1); px(g, 11, 8, t1);
    // rope + empty noose swaying slightly off plumb
    rect(g, 25, 5, 1, 8, P.bone0);
    px(g, 24, 13, P.bone0); px(g, 26, 13, P.bone0);
    px(g, 24, 14, P.bone0); px(g, 26, 14, P.bone0);
    px(g, 25, 15, P.bone0);
    // wear
    for (let i = 0; i < 6; i++) px(g, rngG.int(3, 32), rngG.int(30, 36), t0);
    return { c, ax: 18, ay: 39 };
  }

  function chestSprite(open) {
    const c = cnv(14, 12), g = g2d(c);
    rect(g, 1, 4, 12, 7, P.wood2);
    rect(g, 1, 4, 12, 1, P.wood3);
    rect(g, 1, 10, 12, 1, P.wood0);
    rect(g, 6, 4, 2, 7, P.s3); // iron band
    if (open) {
      rect(g, 1, 1, 12, 3, P.wood1);
      rect(g, 1, 1, 12, 1, P.wood2);
      rect(g, 2, 4, 10, 2, P.d1);          // open mouth
      px(g, 6, 5, P.flame); px(g, 7, 5, P.flameHi); // faint glint inside
    } else {
      rect(g, 1, 2, 12, 3, P.wood2);
      rect(g, 1, 2, 12, 1, P.wood3);
      rect(g, 6, 2, 2, 3, P.s3);
      px(g, 6, 6, P.s4); px(g, 7, 6, P.s4); // lock
    }
    rect(g, 2, 11, 10, 1, P.s0);
    return { c, ax: 7, ay: 11 };
  }

  function loreStoneSprite(f) {
    const c = cnv(14, 18), g = g2d(c);
    // dark slab
    for (let y = 2; y < 17; y++) {
      const half = y < 5 ? 4 : 5;
      rect(g, 7 - half, y, half * 2, 1, P.s1);
      px(g, 7 - half, y, P.s2);
      px(g, 6 + half, y, P.s0);
    }
    rect(g, 4, 1, 6, 1, P.s2);
    // glowing script rows (pulse via frame)
    const glow = f === 0 ? P.cold1 : P.cold2;
    const dim = f === 0 ? P.cold0 : P.cold1;
    for (let y = 4; y < 15; y += 3) {
      const h = U.hash2i(y, 1, 88);
      for (let x = 4; x < 10; x++) {
        if ((U.hash2i(x, y, 55) & 3) < 2) px(g, x, y + (h & 1), (x + y) % 3 ? dim : glow);
      }
    }
    rect(g, 3, 17, 8, 1, P.s0);
    return { c, ax: 7, ay: 17 };
  }

  function flameFrames(w, h, cold) {
    const frames = [];
    const cA = cold ? P.cold0 : P.fireDeep;
    const cB = cold ? P.cold1 : P.ember;
    const cC = cold ? P.cold1 : P.flame;
    const cD = cold ? P.cold2 : P.flameHi;
    for (let f = 0; f < 4; f++) {
      const c = cnv(w, h), g = g2d(c);
      const cx = w / 2;
      const sway = [(0), (1), (0), (-1)][f];
      for (let y = h - 1; y >= 0; y--) {
        const t = y / h; // 1 at base
        const half = Math.max(0, Math.round((w / 2 - 0.6) * Math.pow(t, 0.8)) - ((f + y) % 2 === 0 ? 1 : 0));
        if (half <= 0 && y > 2) continue;
        const ox = Math.round(sway * (1 - t) * 1.5);
        const col = t > 0.72 ? cB : (t > 0.4 ? cC : cD);
        rect(g, cx - half + ox, y, Math.max(1, half * 2), 1, col);
      }
      // inner core
      rect(g, cx - 1 + Math.round(sway * 0.5), Math.floor(h * 0.45), 2, Math.floor(h * 0.4), cD);
      px(g, cx + sway, 1 + (f % 2), cA); // spark tip flicker
      frames.push(c);
    }
    return frames;
  }

  function torchFrames() {
    const flames = flameFrames(6, 9, false);
    return flames.map(fl => {
      const c = cnv(10, 22), g = g2d(c);
      rect(g, 4, 8, 2, 13, P.wood1); px(g, 4, 8, P.wood2);
      rect(g, 3, 7, 4, 2, P.s3); // iron cup
      g.drawImage(fl, 2, 0);
      rect(g, 3, 21, 4, 1, P.s0);
      return c;
    });
  }

  function campfireFrames() {
    const flames = flameFrames(10, 11, false);
    const out = [];
    for (let f = 0; f < 4; f++) {
      const c = cnv(18, 16), g = g2d(c);
      // stone ring
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2;
        px(g, 9 + Math.round(Math.cos(a) * 7), 12 + Math.round(Math.sin(a) * 2.6), P.s3);
        px(g, 9 + Math.round(Math.cos(a) * 7), 13 + Math.round(Math.sin(a) * 2.6), P.s1);
      }
      // logs
      rect(g, 5, 11, 8, 2, P.wood1); rect(g, 7, 12, 2, 2, P.wood2);
      g.drawImage(flames[f], 4, 1);
      // glowing coals
      px(g, 7, 12, P.ember); px(g, 10, 12, f % 2 ? P.ember : P.fireDeep);
      out.push(c);
    }
    return out;
  }

  function campfireUnlit() {
    const c = cnv(18, 16), g = g2d(c);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      px(g, 9 + Math.round(Math.cos(a) * 7), 12 + Math.round(Math.sin(a) * 2.6), P.s3);
      px(g, 9 + Math.round(Math.cos(a) * 7), 13 + Math.round(Math.sin(a) * 2.6), P.s1);
    }
    rect(g, 5, 11, 8, 2, P.wood1); rect(g, 7, 12, 2, 2, P.wood2);
    rect(g, 6, 9, 5, 2, P.wood0); // cold charred sticks
    px(g, 8, 8, P.s2);
    return { c, ax: 9, ay: 14 };
  }

  function shrineFrames() {
    const flames = flameFrames(4, 6, true);
    return flames.map(fl => {
      const c = cnv(16, 20), g = g2d(c);
      // altar stone
      rect(g, 3, 12, 10, 7, P.s2);
      rect(g, 2, 11, 12, 2, P.s3); rect(g, 2, 11, 12, 1, P.s4);
      // candle stubs
      rect(g, 5, 8, 2, 3, P.bone2); rect(g, 10, 9, 2, 2, P.bone2);
      g.drawImage(fl, 4, 2);
      g.drawImage(fl, 9, 4);
      for (let i = 0; i < 4; i++) px(g, rngG.int(3, 12), rngG.int(13, 18), rngG.pick([P.s1, P.g3]));
      rect(g, 3, 19, 10, 1, P.s0);
      return c;
    });
  }

  function hutSprite(ruined) {
    const w = 46, h = 42;
    const c = cnv(w, h), g = g2d(c);
    // walls (bottom 16 rows): stacked logs
    for (let y = h - 16; y < h - 1; y += 3) {
      rect(g, 4, y, w - 8, 3, P.wood1);
      rect(g, 4, y, w - 8, 1, P.wood2);
    }
    // door
    rect(g, w / 2 - 4, h - 13, 8, 12, P.d1);
    rect(g, w / 2 - 4, h - 13, 1, 12, P.wood0);
    rect(g, w / 2 + 3, h - 13, 1, 12, P.wood0);
    // window
    rect(g, 10, h - 12, 5, 4, P.d2);
    px(g, 12, h - 11, P.flame); // faint interior candle
    // thatch roof
    for (let y = 0; y < h - 16; y++) {
      const t = y / (h - 16);
      const inset = Math.round((1 - t) * (w / 2 - 4));
      rect(g, inset, y + 2, w - inset * 2, 1, (y % 3 === 0) ? '#4c4536' : '#403a2d');
      px(g, inset, y + 2, '#575040');
    }
    rect(g, w / 2 - 1, 0, 2, 3, P.wood0); // ridge stub
    if (ruined) {
      // collapse: tear holes in roof, break wall corner
      for (let i = 0; i < 6; i++) {
        const hx = rngG.int(8, w - 12), hy = rngG.int(4, h - 20);
        g.clearRect(hx, hy, rngG.int(3, 7), rngG.int(2, 4));
      }
      g.clearRect(w - 12, 2, 12, 14);
      rect(g, w - 14, h - 16, 2, 4, P.wood0); // snapped beam
      rect(g, w - 10, h - 6, 6, 2, P.wood0);
    }
    for (let i = 0; i < 8; i++) px(g, rngG.int(4, w - 5), rngG.int(h - 15, h - 2), rngG.pick([P.wood0, P.g2]));
    rect(g, 4, h - 1, w - 8, 1, P.s0);
    return { c, ax: w >> 1, ay: h - 1 };
  }

  function boatSprite() {
    const c = cnv(28, 13), g = g2d(c);
    // broken hull, beached
    for (let y = 4; y < 11; y++) {
      const t = (y - 4) / 7;
      const inset = Math.round((1 - t) * 3);
      rect(g, 2 + inset, y, 24 - inset * 2, 1, y % 2 ? P.wood1 : P.wood2);
    }
    rect(g, 2, 4, 24, 1, P.wood3);
    g.clearRect(16, 4, 5, 4); // stove-in hole
    rect(g, 16, 8, 5, 1, P.wood0);
    rect(g, 5, 1, 1, 4, P.wood1); // snapped mast stump
    rect(g, 3, 11, 22, 1, P.s0);
    return { c, ax: 14, ay: 12 };
  }

  function altarSprite() {
    const c = cnv(20, 16), g = g2d(c);
    rect(g, 3, 6, 14, 9, P.s3);
    rect(g, 2, 5, 16, 2, P.s4); rect(g, 2, 5, 16, 1, P.s5);
    // cloth remnant
    rect(g, 7, 7, 6, 5, P.bg2); rect(g, 7, 7, 6, 1, P.bg3);
    // candles
    rect(g, 4, 2, 2, 3, P.bone2); rect(g, 14, 3, 2, 2, P.bone2);
    px(g, 4, 1, P.flame); px(g, 14, 2, P.flame);
    for (let i = 0; i < 4; i++) px(g, rngG.int(3, 16), rngG.int(7, 13), rngG.pick([P.s1, P.g3]));
    rect(g, 3, 15, 14, 1, P.s0);
    return { c, ax: 10, ay: 15 };
  }

  function reedsSprite(cat) {
    const c = cnv(10, 15), g = g2d(c);
    const n = rngG.int(3, 4);
    for (let i = 0; i < n; i++) {
      const x = 1 + i * 3 + rngG.int(0, 1);
      const hgt = rngG.int(8, 13);
      for (let y = 0; y < hgt; y++) {
        px(g, x + (y > hgt - 4 ? rngG.int(0, 0) : 0), 14 - y, y % 2 ? '#3d4c2b' : '#31402a');
      }
      if (cat && rngG.chance(0.7)) { rect(g, x, 14 - hgt, 1, 3, P.wood2); px(g, x, 13 - hgt, P.wood3); }
      else px(g, x, 14 - hgt, '#4c5c35');
    }
    return { c, ax: 5, ay: 14 };
  }

  function bonesSprite() {
    const c = cnv(12, 8), g = g2d(c);
    rect(g, 2, 4, 5, 1, P.bone1); px(g, 1, 3, P.bone2); px(g, 7, 5, P.bone1);
    rect(g, 8, 2, 1, 4, P.bone1); px(g, 8, 1, P.bone2); px(g, 8, 6, P.bone0);
    px(g, 4, 6, P.bone0); px(g, 10, 4, P.bone1);
    return { c, ax: 6, ay: 7 };
  }

  function skullSprite() {
    const c = cnv(8, 8), g = g2d(c);
    rect(g, 1, 1, 6, 5, P.bone2);
    rect(g, 1, 1, 6, 1, P.bone3);
    px(g, 2, 3, P.d1); px(g, 5, 3, P.d1); // sockets
    rect(g, 2, 6, 4, 1, P.bone1);
    px(g, 3, 6, P.bone0); px(g, 5, 6, P.bone0);
    return { c, ax: 4, ay: 7 };
  }

  function mushroomSprite() {
    const c = cnv(8, 7), g = g2d(c);
    const n = rngG.int(2, 3);
    for (let i = 0; i < n; i++) {
      const x = 1 + i * 3, h = rngG.int(2, 4);
      rect(g, x + 1, 6 - h, 1, h, P.bone1);
      rect(g, x, 6 - h - 1, 3, 1, '#7a8a86');
      px(g, x + 1, 6 - h - 1, '#9db3ad');
    }
    return { c, ax: 4, ay: 6 };
  }

  function stumpSprite() {
    const c = cnv(12, 9), g = g2d(c);
    rect(g, 2, 3, 8, 5, P.wood1);
    rect(g, 2, 2, 8, 2, P.wood2);
    rect(g, 4, 3, 3, 1, P.wood3); // rings
    px(g, 5, 3, P.wood1);
    rect(g, 2, 8, 8, 1, P.s0);
    for (let i = 0; i < 2; i++) px(g, rngG.int(2, 9), rngG.int(4, 7), P.g3);
    return { c, ax: 6, ay: 8 };
  }

  function fenceSprite() {
    const c = cnv(16, 12), g = g2d(c);
    rect(g, 1, 2, 2, 9, P.wood1); px(g, 1, 2, P.wood2);
    rect(g, 12, 3, 2, 8, P.wood1); px(g, 12, 3, P.wood2);
    rect(g, 0, 4, 16, 1, P.wood2);
    rect(g, 0, 8, 14, 1, P.wood1); // sagging rail
    px(g, 14, 9, P.wood1);
    return { c, ax: 8, ay: 11 };
  }

  function cryptSprite() {
    const w = 40, h = 34;
    const c = cnv(w, h), g = g2d(c);
    // earthen mound behind
    for (let y = 0; y < 12; y++) {
      const inset = Math.round((1 - y / 12) * 10);
      rect(g, inset, y + 2, w - inset * 2, 1, y % 3 ? P.g1 : P.g2);
    }
    // stone facade
    rect(g, 4, 12, w - 8, h - 13, P.s2);
    for (let y = 12; y < h - 1; y += 4) {
      for (let x = 4; x < w - 4; x += 6) {
        rect(g, x, y, 5, 3, rngG.chance(0.5) ? P.s2 : P.s3);
        rect(g, x, y + 3, 6, 1, P.s0);
      }
    }
    rect(g, 4, 12, w - 8, 1, P.s4);
    // lintel + dark doorway
    rect(g, 13, 14, 14, 3, P.s4); rect(g, 13, 14, 14, 1, P.s5);
    rect(g, 15, 17, 10, 16, P.d1);
    rect(g, 15, 17, 1, 16, P.s1); rect(g, 24, 17, 1, 16, P.s1);
    // carved skull over the door
    px(g, 19, 15, P.bone1); px(g, 21, 15, P.bone1); rect(g, 19, 14, 3, 1, P.bone2);
    for (let i = 0; i < 8; i++) px(g, rngG.int(5, w - 6), rngG.int(13, h - 2), rngG.pick([P.g2, P.s1]));
    rect(g, 4, h - 1, w - 8, 1, P.s0);
    return { c, ax: w >> 1, ay: h - 1 };
  }

  function buildObjects() {
    // trees: 4 variants
    for (let i = 0; i < 4; i++) {
      const t = deadTree();
      addObj('tree' + i, t.c, t.ax, t.ay);
    }
    let s;
    s = rockSprite(true);  addObj('rockBig', s.c, s.ax, s.ay);
    s = rockSprite(true);  addObj('rockBig2', s.c, s.ax, s.ay);
    s = rockSprite(false); addObj('rockSmall', s.c, s.ax, s.ay);
    for (let i = 0; i < 4; i++) { s = gravestone(i); addObj('grave' + i, s.c, s.ax, s.ay); }
    s = wallSprite(false); addObj('wall', s.c, s.ax, s.ay);
    s = wallSprite(true);  addObj('wallBroken', s.c, s.ax, s.ay);
    s = wallSprite(true);  addObj('wallBroken2', s.c, s.ax, s.ay);
    s = rubble();          addObj('rubble', s.c, s.ax, s.ay);
    s = rubble();          addObj('rubble2', s.c, s.ax, s.ay);
    s = standingStone();   addObj('menhir', s.c, s.ax, s.ay);
    s = standingStone();   addObj('menhir2', s.c, s.ax, s.ay);
    s = obeliskSprite();   addObj('obelisk', s.c, s.ax, s.ay);
    s = statueSprite(false); addObj('statue', s.c, s.ax, s.ay);
    s = statueSprite(true);  addObj('statueSunken', s.c, s.ax, s.ay);
    s = wellSprite();      addObj('well', s.c, s.ax, s.ay);
    s = gallowsSprite();   addObj('gallows', s.c, s.ax, s.ay);
    s = chestSprite(false); addObj('chest', s.c, s.ax, s.ay);
    s = chestSprite(true);  addObj('chestOpen', s.c, s.ax, s.ay);
    addObj('loreStone', [loreStoneSprite(0).c, loreStoneSprite(1).c], 7, 17);
    addObj('torch', torchFrames(), 5, 21);
    addObj('campfire', campfireFrames(), 9, 14);
    s = campfireUnlit();   addObj('campfireUnlit', s.c, s.ax, s.ay);
    addObj('shrine', shrineFrames(), 8, 19);
    s = hutSprite(false);  addObj('hut', s.c, s.ax, s.ay);
    s = hutSprite(true);   addObj('shack', s.c, s.ax, s.ay);
    s = boatSprite();      addObj('boat', s.c, s.ax, s.ay);
    s = altarSprite();     addObj('altar', s.c, s.ax, s.ay);
    s = cryptSprite();     addObj('crypt', s.c, s.ax, s.ay);
    s = reedsSprite(false); addObj('reeds', s.c, s.ax, s.ay);
    s = reedsSprite(true);  addObj('cattail', s.c, s.ax, s.ay);
    s = reedsSprite(false); addObj('reeds2', s.c, s.ax, s.ay);
    s = bonesSprite();     addObj('bones', s.c, s.ax, s.ay);
    s = skullSprite();     addObj('skull', s.c, s.ax, s.ay);
    s = mushroomSprite();  addObj('mushroom', s.c, s.ax, s.ay);
    s = stumpSprite();     addObj('stump', s.c, s.ax, s.ay);
    s = fenceSprite();     addObj('fence', s.c, s.ax, s.ay);
  }

  // ---------- player ----------
  // 12x15 pixel maps: 12-row body + 3-row legs. Body bobs 1px on pass frames.
  const PAL_PLAYER = () => ({
    K: P.d1,      // outline
    H: '#262b3a', // hood interior
    h: '#3b4257', // hood cloth
    F: '#b39c7e', // face, lantern-lit
    f: '#8a7663', // face shadow
    C: '#3a4152', // cloak
    c: '#4a5468', // cloak lit edge
    S: '#2c3242', // cloak shade
    B: '#1f1c1a', // boots
    L: '#55555f', // lantern frame
    O: P.flameHi, // lantern glow
  });

  function buildPlayer() {
    const pal = PAL_PLAYER();

    // silhouette tapers: narrow hood -> mantle -> flared cloak
    const bodyDown = [
      '....KKKK....',
      '...KchhhK...',
      '..KhHHHHhK..',
      '..KHFFFFHK..',
      '..KHFfFfHK..',
      '..KhHHHHhK..',
      '..KcCCCCcK..',
      '.KcCCCCCCcKL',
      '.KCCCCCCCCKO',
      '.KSCCCCCCSKL',
      '.KSCCCCCCSK.',
      '.KCCCCCCCCK.',
    ];
    const bodyUp = [
      '....KKKK....',
      '...KchhhK...',
      '..KhhhhhhK..',
      '..KhhHHhhK..',
      '..KhhHHhhK..',
      '..KhhhhhhK..',
      '..KcCCCCcK..',
      '.KcCCCCCCcK.',
      '.KCCCCCCCCK.',
      '.KSCCCCCCSK.',
      '.KSCCCCCCSK.',
      '.KCCCCCCCCK.',
    ];
    const bodyRight = [
      '....KKKK....',
      '...KchhhK...',
      '..KhhhhhhK..',
      '..KhhHFFfK..',
      '..KhhHFFfK..',
      '..KhhhhhhK..',
      '..KcCCCCcK..',
      '..KCCCCCCK.L',
      '..KCCCCCCKLO',
      '..KSCCCCSK.L',
      '..KSCCCCSK..',
      '..KCCCCCCK..',
    ];
    // legs: [contact-left, pass, contact-right, pass]
    const legsDown = [
      ['...BB..BB...', '...BB.......', '............'],
      ['...BB..BB...', '............', '............'],
      ['...BB..BB...', '.......BB...', '............'],
      ['...BB..BB...', '............', '............'],
    ];
    const legsRight = [
      ['...BB.BB....', '..BB...BB...', '............'],
      ['....BBB.....', '....BBB.....', '............'],
      ['...BB.BB....', '....BB..BB..', '............'],
      ['....BBB.....', '....BBB.....', '............'],
    ];

    function compose(body, legs, bob) {
      const blank = '............';
      const full = (bob ? [blank].concat(body) : body.concat([blank])).slice(0, 12);
      return pmap(full.concat(legs), pal);
    }

    function frames(body, legset) {
      const out = [];
      for (let f = 0; f < 4; f++) {
        out.push(compose(body, legset[f], f === 1 || f === 3));
      }
      return out;
    }

    player.down = frames(bodyDown, legsDown);
    player.up = frames(bodyUp, legsDown);
    player.right = frames(bodyRight, legsRight);
    player.left = player.right.map(mirror);
    // idle: stand + subtle lantern sway (glow slides down one link)
    const idleA = compose(bodyDown, legsDown[1], false);
    const swayed = bodyDown.map(r => r.replace('cKL', 'cK.').replace('CKO', 'CKL').replace('SKL', 'SKO'));
    const idleB = compose(swayed, legsDown[1], false);
    player.idle = [idleA, idleB];
    player.ax = 6; player.ay = 14; // anchor: feet center
  }

  function buildCrow() {
    const pal = { K: '#101018', k: '#1c1c28', e: P.bg5 };
    crow = [
      pmap([
        '..K.........',
        '.KKK....K...',
        '..KKKK.KK...',
        '...KKKKKe...',
        '....KKKK....',
        '............',
      ], pal),
      pmap([
        '............',
        '........K...',
        '...KKKKKKe..',
        '..KKKKKK....',
        '.KK..KKK....',
        'K.......K...',
      ], pal),
    ];
    const sit = pmap([
      '....KK..',
      '...KKKe.',
      '..KKKK..',
      '.KKKKK..',
      '..KKK...',
      '...K.K..',
    ], pal);
    addObj('crowSit', sit, 4, 5);
  }

  // ---------- init ----------
  function init() {
    rngG = U.makeRng(0xC0FFEE); // art is seed-independent; worlds reuse one atlas
    buildTiles();
    buildCliffFace();
    buildWater();
    buildObjects();
    buildPlayer();
    buildCrow();
  }

  return { P, tiles, water, obj, player, get crow() { return crow; }, init };
})();
