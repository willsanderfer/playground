// HOLLOWMERE — util.js
// Seeded randomness, value noise, small math helpers, shared constants.
'use strict';

const U = (() => {

  const TILE = 16;
  const VIEW_W = 480;
  const VIEW_H = 270;

  // --- string hash -> 32-bit seed (xmur3) ---
  function xmur3(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function() {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return (h ^= h >>> 16) >>> 0;
    };
  }

  // --- mulberry32 PRNG ---
  function mulberry32(a) {
    return function() {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeRng(seedInt) {
    const f = mulberry32(seedInt);
    return {
      next: f,
      range: (a, b) => a + f() * (b - a),
      int: (a, b) => a + Math.floor(f() * (b - a + 1)),
      pick: (arr) => arr[Math.floor(f() * arr.length)],
      chance: (p) => f() < p,
    };
  }

  // --- fast deterministic per-coordinate hash (no allocation) ---
  function hash2i(x, y, seed) {
    let h = seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function hash2f(x, y, seed) {
    return hash2i(x, y, seed) / 4294967296;
  }

  // --- value noise + fbm ---
  function makeNoise(seedInt) {
    const seed = seedInt >>> 0;
    function lattice(ix, iy) {
      return hash2f(ix, iy, seed);
    }
    function noise2(x, y) {
      const ix = Math.floor(x), iy = Math.floor(y);
      const fx = x - ix, fy = y - iy;
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const a = lattice(ix, iy),     b = lattice(ix + 1, iy);
      const c = lattice(ix, iy + 1), d = lattice(ix + 1, iy + 1);
      return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    }
    function fbm(x, y, oct, lac, gain) {
      lac = lac || 2.0; gain = gain || 0.5;
      let amp = 1, freq = 1, sum = 0, norm = 0;
      for (let i = 0; i < oct; i++) {
        sum += amp * noise2(x * freq, y * freq);
        norm += amp;
        amp *= gain; freq *= lac;
      }
      return sum / norm;
    }
    return { noise2, fbm };
  }

  // --- math ---
  const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  function smoothstep(a, b, t) {
    t = clamp((t - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  const dist = (x0, y0, x1, y1) => Math.hypot(x1 - x0, y1 - y0);
  const dist2 = (x0, y0, x1, y1) => (x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0);

  // canvas factory (pixel-art friendly)
  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    return c;
  }

  return { TILE, VIEW_W, VIEW_H, xmur3, mulberry32, makeRng, hash2i, hash2f,
           makeNoise, clamp, lerp, smoothstep, dist, dist2, makeCanvas };
})();
