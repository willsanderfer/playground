// HOLLOWMERE — world.js
// Seeded procedural world: a great central mere fed by rivers, wrapped in
// blighted forest, marsh, ruins, graves and cliffs. Chunk-cached rendering.
'use strict';

const World = (() => {

  const MW = 220, MH = 220;      // map size in tiles
  const T = U.TILE;
  const CH = 20;                 // chunk size in tiles
  const CW = Math.ceil(MW / CH); // chunks across
  const LAKE_R = 34;             // nominal lake radius (tiles)

  // ground ids
  const GID = {
    grass: 0, forest: 1, marsh: 2, mud: 3, sand: 4, rock: 5, gravel: 6, path: 7,
    cobble: 8, cobbleGood: 9, plank: 10, grave: 11, cliffTop: 12, cliffFace: 13,
    waterS: 14, waterD: 15,
  };
  const GNAME = Object.keys(GID); // id -> tile-atlas name (indices align)

  // biome codes (for placement queries)
  const B = { forest: 0, marsh: 1, village: 2, graveyard: 3, cliff: 4, open: 5 };

  let seedStr = '';
  let ground, solid, foamMask, biome;
  let objects = [];         // {name,x,y,sy,dy,animOff,dead,ft:[tileIdx]}
  let chunkObjs = [];       // chunk index -> [object refs]
  let inters = [];          // interactables
  let pois = [];            // {key,name,x,y,tx,ty,discovered}
  let pendingLights = [];   // consumed by Light.init
  let spawn = { x: 0, y: 0 };
  let cx = 110, cy = 110;   // lake center (tiles)

  // noise fields
  let nLake, nMoist, nElev, nTree, nDetail;
  let rng;                  // placement rng
  let decoSeed = 0;

  const idx = (x, y) => y * MW + x;
  const inMap = (x, y) => x >= 0 && y >= 0 && x < MW && y < MH;

  function gid(x, y) { return inMap(x, y) ? ground[idx(x, y)] : GID.cliffTop; }
  function isWaterG(g) { return g === GID.waterS || g === GID.waterD; }
  const terrainSolid = (g) => g === GID.waterD || g === GID.cliffTop || g === GID.cliffFace;

  function setG(x, y, name) {
    if (!inMap(x, y)) return;
    const i = idx(x, y);
    ground[i] = GID[name];
    solid[i] = terrainSolid(ground[i]) ? 1 : 0;
    // objects may still hold the tile solid
    // (rebuilt in rebuildSolid at the end of gen)
  }

  // ---------- generation ----------
  function init(seed) {
    seedStr = String(seed);
    const sfn = U.xmur3(seedStr);
    rng = U.makeRng(sfn());
    nLake = U.makeNoise(sfn());
    nMoist = U.makeNoise(sfn());
    nElev = U.makeNoise(sfn());
    nTree = U.makeNoise(sfn());
    nDetail = U.makeNoise(sfn());
    decoSeed = sfn();

    ground = new Uint8Array(MW * MH);
    solid = new Uint8Array(MW * MH);
    foamMask = new Uint8Array(MW * MH);
    biome = new Uint8Array(MW * MH);
    objects = []; inters = []; pois = []; pendingLights = []; claims.length = 0;
    chunkCache.clear(); chunkOrder.length = 0;

    genTerrain();
    genRivers();
    genRegions();
    genGround();
    genDeco();
    genPOIs();
    genExtras();
    rebuildSolid();
    pickSpawn();
    ensureReachability();
    computeFoam();
    buildChunkIndex();
  }

  // lake field: <1 water. Stored transiently in a float array during gen.
  let lakeField = null;
  function lakeVal(x, y) {
    const d = Math.hypot(x - cx, y - cy) / LAKE_R;
    return d + (nLake.fbm(x * 0.045, y * 0.045, 3) - 0.5) * 0.9;
  }

  function genTerrain() {
    lakeField = new Float32Array(MW * MH);
    for (let y = 0; y < MH; y++) {
      for (let x = 0; x < MW; x++) {
        const lv = lakeVal(x, y);
        lakeField[idx(x, y)] = lv;
        if (lv < 0.86) ground[idx(x, y)] = GID.waterD;
        else if (lv < 1.0) ground[idx(x, y)] = GID.waterS;
        else ground[idx(x, y)] = GID.grass;
      }
    }
  }

  function carveWaterDisc(fx, fy, r, deepR) {
    const x0 = Math.max(0, Math.floor(fx - r)), x1 = Math.min(MW - 1, Math.ceil(fx + r));
    const y0 = Math.max(0, Math.floor(fy - r)), y1 = Math.min(MH - 1, Math.ceil(fy + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x - fx, y - fy);
        if (d > r) continue;
        const i = idx(x, y);
        if (d <= deepR) ground[i] = GID.waterD;
        else if (ground[i] !== GID.waterD) ground[i] = GID.waterS;
      }
    }
  }

  function genRivers() {
    const n = 3;
    const a0 = rng.range(0, Math.PI * 2);
    for (let r = 0; r < n; r++) {
      const th = a0 + r * (Math.PI * 2 / n) + rng.range(-0.35, 0.35);
      let px = cx + Math.cos(th) * 104;
      let py = cy + Math.sin(th) * 104;
      let dir = Math.atan2(cy - py, cx - px);
      let wob = rng.range(0, Math.PI * 2);
      const wide = rng.chance(0.6);
      let guard = 0;
      while (guard++ < 600) {
        const lv = lakeVal(px, py);
        if (lv < 0.92) break; // reached the mere
        const w = wide ? 2.3 : 1.6;
        carveWaterDisc(px, py, w, wide ? 0.9 : 0);
        wob += rng.range(0.12, 0.3);
        const steer = Math.atan2(cy - py, cx - px);
        // ease toward the lake with a meander
        let dd = steer - dir;
        while (dd > Math.PI) dd -= Math.PI * 2;
        while (dd < -Math.PI) dd += Math.PI * 2;
        dir += dd * 0.08 + Math.sin(wob) * 0.14;
        px += Math.cos(dir) * 1.2;
        py += Math.sin(dir) * 1.2;
        if (!inMap(px | 0, py | 0)) break;
      }
    }
  }

  // region centers for village / graveyard / cliffs / marsh
  let vX, vY, vR, gX, gY, gR, cliffAng, marshAng;
  function genRegions() {
    const baseAng = rng.range(0, Math.PI * 2);
    marshAng = baseAng;
    cliffAng = baseAng + Math.PI + rng.range(-0.6, 0.6);
    const vAng = baseAng + Math.PI * 0.55 + rng.range(-0.3, 0.3);
    const gAng = vAng + rng.range(0.55, 0.9);
    vX = Math.round(cx + Math.cos(vAng) * 62); vY = Math.round(cy + Math.sin(vAng) * 62); vR = 13;
    gX = Math.round(gx0(gAng)); gY = Math.round(gy0(gAng)); gR = 10;
    function gx0(a) { return cx + Math.cos(a) * 74; }
    function gy0(a) { return cy + Math.sin(a) * 74; }
    vX = U.clamp(vX, 20, MW - 20); vY = U.clamp(vY, 20, MH - 20);
    gX = U.clamp(gX, 18, MW - 18); gY = U.clamp(gY, 18, MH - 18);
  }

  function angDiff(a, b) {
    let d = a - b;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return Math.abs(d);
  }

  function genGround() {
    for (let y = 0; y < MH; y++) {
      for (let x = 0; x < MW; x++) {
        const i = idx(x, y);
        const g0 = ground[i];
        const distC = Math.hypot(x - cx, y - cy);
        const ang = Math.atan2(y - cy, x - cx);

        // world border: high stone fence
        if (x < 3 || y < 3 || x >= MW - 3 || y >= MH - 3 || distC > 106) {
          if (!isWaterG(g0) || distC > 106) { ground[i] = GID.cliffTop; biome[i] = B.cliff; continue; }
        }

        if (isWaterG(g0)) { biome[i] = B.open; continue; }

        // elevation with a cliff-heavy sector
        const cliffBias = U.smoothstep(1.4, 0.35, angDiff(ang, cliffAng));
        const elev = nElev.fbm(x * 0.03, y * 0.03, 4) + 0.34 * U.smoothstep(48, 100, distC) * (0.35 + 0.65 * cliffBias);
        // moisture with a marsh-heavy sector near the mere
        const marshBias = U.smoothstep(1.5, 0.4, angDiff(ang, marshAng));
        const moist = nMoist.fbm(x * 0.05, y * 0.05, 3) + 0.3 * marshBias - 0.1 - U.smoothstep(58, 90, distC) * 0.18;

        if (elev > 0.74) { ground[i] = GID.cliffTop; biome[i] = B.cliff; continue; }
        if (elev > 0.62) { ground[i] = GID.rock; biome[i] = B.cliff; continue; }

        // village / graveyard patches
        const dv = Math.hypot(x - vX, y - vY) + (nDetail.noise2(x * 0.2, y * 0.2) - 0.5) * 5;
        const dg = Math.hypot(x - gX, y - gY) + (nDetail.noise2(x * 0.17 + 40, y * 0.17) - 0.5) * 5;
        if (dv < vR) {
          biome[i] = B.village;
          const h = U.hash2f(x, y, decoSeed);
          ground[i] = h < 0.3 ? GID.cobble : (h < 0.42 ? GID.path : (h < 0.55 ? GID.gravel : GID.grass));
          continue;
        }
        if (dg < gR) {
          biome[i] = B.graveyard;
          const h = U.hash2f(x, y, decoSeed ^ 7);
          ground[i] = h < 0.6 ? GID.grave : (h < 0.72 ? GID.path : GID.grass);
          continue;
        }

        if (moist > 0.62) {
          biome[i] = B.marsh;
          ground[i] = GID.marsh;
          // boggy pools
          const pool = nMoist.fbm(x * 0.14 + 90, y * 0.14, 2);
          if (pool > 0.66 && moist > 0.68) ground[i] = GID.waterS;
          continue;
        }

        // default: blighted forest / open ground
        const tn = nTree.fbm(x * 0.055, y * 0.055, 3);
        biome[i] = tn > 0.55 ? B.forest : B.open;
        ground[i] = tn > 0.55 ? GID.forest : GID.grass;
      }
    }

    // shorelines: land next to water becomes sand/mud
    for (let y = 1; y < MH - 1; y++) {
      for (let x = 1; x < MW - 1; x++) {
        const i = idx(x, y);
        const g0 = ground[i];
        if (isWaterG(g0) || g0 === GID.cliffTop || g0 === GID.cobble || g0 === GID.plank) continue;
        let nearWater = false;
        for (let dy = -1; dy <= 1 && !nearWater; dy++)
          for (let dx = -1; dx <= 1; dx++)
            if (isWaterG(gid(x + dx, y + dy))) { nearWater = true; break; }
        if (nearWater) ground[i] = (biome[i] === B.marsh) ? GID.mud : GID.sand;
      }
    }

    // deep water must not touch land directly: soften to shallow
    for (let y = 1; y < MH - 1; y++) {
      for (let x = 1; x < MW - 1; x++) {
        const i = idx(x, y);
        if (ground[i] !== GID.waterD) continue;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const g2 = gid(x + dx, y + dy);
            if (!isWaterG(g2)) { ground[i] = GID.waterS; dy = 2; break; }
          }
      }
    }

    // cliff faces: south edges of cliff masses
    for (let y = 0; y < MH - 1; y++) {
      for (let x = 0; x < MW; x++) {
        const i = idx(x, y);
        if (ground[i] === GID.cliffTop) {
          const below = gid(x, y + 1);
          if (below !== GID.cliffTop && below !== GID.cliffFace) ground[i] = GID.cliffFace;
        }
      }
    }
    lakeField = null; // free
  }

  // ---------- objects ----------
  function addObject(name, px, py, opts) {
    opts = opts || {};
    const o = {
      name, x: px, y: py,
      sy: py + (opts.sortBias || 0),
      dy: opts.dy || 0,
      animOff: (U.hash2i(px | 0, py | 0, 17) & 3),
      dead: false, ft: null,
      keep: !!opts.keep,   // protected from reachability carving
    };
    if (opts.solid) {
      const tx = Math.floor(px / T), ty = Math.floor(py / T);
      const fw = opts.footW || 0, fh = opts.footH || 0;
      o.ft = [];
      for (let yy = ty - fh; yy <= ty; yy++)
        for (let xx = tx - fw; xx <= tx + fw; xx++)
          if (inMap(xx, yy)) o.ft.push(idx(xx, yy));
    }
    objects.push(o);
    return o;
  }

  function objAtTile(name, tx, ty, opts) {
    return addObject(name, tx * T + T / 2, ty * T + T - 2, opts);
  }

  function genDeco() {
    for (let y = 3; y < MH - 3; y++) {
      for (let x = 3; x < MW - 3; x++) {
        const i = idx(x, y);
        const g0 = ground[i];
        if (isWaterG(g0) || g0 === GID.cliffTop || g0 === GID.cliffFace) continue;
        const h = U.hash2f(x, y, decoSeed ^ 0x5b);
        const h2 = U.hash2f(x, y, decoSeed ^ 0xa7);
        const bio = biome[i];

        if (bio === B.forest) {
          const tn = nTree.fbm(x * 0.055, y * 0.055, 3);
          if (h < U.lerp(0.06, 0.26, U.smoothstep(0.55, 0.75, tn))) {
            objAtTile('tree' + ((U.hash2i(x, y, 3) & 3)), x, y, { solid: true });
          } else if (h2 < 0.012) objAtTile('stump', x, y, {});
          else if (h2 > 0.995) objAtTile('mushroom', x, y, {});
          else if (h2 > 0.990 && h2 <= 0.993) objAtTile('bones', x, y, {});
        } else if (bio === B.open) {
          if (h < 0.022) objAtTile('tree' + ((U.hash2i(x, y, 3) & 3)), x, y, { solid: true });
          else if (h2 < 0.008) objAtTile('rockSmall', x, y, {});
          else if (h2 > 0.997) objAtTile('bones', x, y, {});
        } else if (bio === B.marsh) {
          if (g0 === GID.mud && h < 0.16) objAtTile(h2 < 0.4 ? 'reeds' : (h2 < 0.7 ? 'cattail' : 'reeds2'), x, y, {});
          else if (h < 0.035) objAtTile('tree' + ((U.hash2i(x, y, 3) & 3)), x, y, { solid: true });
          else if (h2 < 0.010) objAtTile('reeds2', x, y, {});
          else if (h2 > 0.996) objAtTile('skull', x, y, {});
        } else if (bio === B.cliff) {
          if (h < 0.05) objAtTile(h2 < 0.5 ? 'rockBig' : 'rockBig2', x, y, { solid: true });
          else if (h < 0.10) objAtTile('rockSmall', x, y, {});
          else if (h2 > 0.995) objAtTile('bones', x, y, {});
        } else if (bio === B.graveyard) {
          if (((x * 2 + y * 3) % 5 === 0) && h < 0.5) {
            objAtTile('grave' + (U.hash2i(x, y, 9) & 3), x, y, { solid: true });
          } else if (h2 < 0.02) objAtTile('tree' + ((U.hash2i(x, y, 3) & 3)), x, y, { solid: true });
          else if (h2 > 0.99) objAtTile(h2 > 0.995 ? 'skull' : 'bones', x, y, {});
        } else if (bio === B.village) {
          if (h2 < 0.015) objAtTile('rubble', x, y, {});
          else if (h2 > 0.993) objAtTile('fence', x, y, {});
        }
        // sparse reeds on any shore
        if (g0 === GID.sand && h > 0.86 && h < 0.92) objAtTile('reeds', x, y, {});
      }
    }
    genRuinedBuildings();
  }

  function genRuinedBuildings() {
    const n = rng.int(3, 5);
    for (let b = 0; b < n; b++) {
      const bw = rng.int(4, 7), bh = rng.int(3, 5);
      const bx = vX + rng.int(-vR + 3, vR - 3 - bw);
      const by = vY + rng.int(-vR + 3, vR - 3 - bh);
      let ok = true;
      for (let y = by - 1; y <= by + bh + 1 && ok; y++)
        for (let x = bx - 1; x <= bx + bw + 1; x++)
          if (!inMap(x, y) || isWaterG(gid(x, y))) { ok = false; break; }
      if (!ok) continue;
      for (let y = by; y <= by + bh; y++)
        for (let x = bx; x <= bx + bw; x++)
          setG(x, y, 'cobbleGood');
      const doorX = bx + 1 + rng.int(0, bw - 2);
      for (let x = bx; x <= bx + bw; x++) {
        wallPiece(x, by);
        if (x !== doorX) wallPiece(x, by + bh);
      }
      for (let y = by + 1; y < by + bh; y++) { wallPiece(bx, y); wallPiece(bx + bw, y); }
      if (rng.chance(0.5)) {
        const t = objAtTile('torch', doorX + 1, by + bh, {});
        pendingLights.push({ x: t.x, y: t.y - 12, r: 52, warm: true, emit: true });
      }
      if (rng.chance(0.4)) objAtTile('rubble2', bx + 1 + rng.int(0, bw - 2), by + 1 + rng.int(0, bh - 2), {});
    }
    function wallPiece(x, y) {
      const h = U.hash2f(x, y, decoSeed ^ 0x33);
      if (h < 0.22) { if (h < 0.12) objAtTile('rubble', x, y, {}); return; } // collapsed gap
      objAtTile(h < 0.55 ? 'wall' : (h < 0.8 ? 'wallBroken' : 'wallBroken2'), x, y, { solid: true });
    }
  }

  // ---------- POI placement ----------
  function clearRadius(tx, ty, r) {
    const r2 = r * r * T * T;
    const cxp = tx * T + 8, cyp = ty * T + 8;
    for (const o of objects) {
      if (!o.dead && U.dist2(o.x, o.y, cxp, cyp) < r2) o.dead = true;
    }
  }

  function waterDirOf(tx, ty) {
    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    let best = -1, bestScore = 0;
    for (let d = 0; d < 4; d++) {
      let score = 0;
      for (let s = 1; s <= 7; s++) {
        const g2 = gid(tx + dirs[d][0] * s, ty + dirs[d][1] * s);
        if (isWaterG(g2)) score++;
        else if (s <= 2) { score = 0; break; }
        else break;
      }
      if (score > bestScore) { bestScore = score; best = d; }
    }
    return bestScore >= 4 ? best : -1;
  }

  function nearestLandTile(tx, ty, r) {
    for (let rad = 1; rad <= r; rad++) {
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
          const g2 = gid(tx + dx, ty + dy);
          if (!isWaterG(g2) && !terrainSolid(g2)) return { x: tx + dx, y: ty + dy };
        }
      }
    }
    return null;
  }

  function makeStampApi() {
    return {
      rng,
      setG,
      clearRadius,
      waterDir: waterDirOf,
      nearestLand: nearestLandTile,
      obj: (name, tx, ty, opts) => objAtTile(name, tx, ty, opts),
      // snap a tile to the nearest dry land (for satellites of shore/marsh stamps)
      landSnap: (tx, ty) => {
        const g0 = gid(tx, ty);
        if (!isWaterG(g0) && !terrainSolid(g0)) return { x: tx, y: ty };
        return nearestLandTile(tx, ty, 6) || { x: tx, y: ty };
      },
      inter: (kind, tx, ty, data, objRef) => {
        const it = { kind, x: tx * T + 8, y: ty * T + 8, data: data || {}, used: false, obj: objRef || null };
        if (objRef) objRef.keep = true; // never carve away an interactable's object
        inters.push(it);
        return it;
      },
      light: (tx, ty, o) => {
        pendingLights.push({ x: tx * T + 8, y: ty * T + 2, r: o.r || 50, warm: o.warm !== false, emit: !!o.emit });
      },
    };
  }

  const claims = []; // extra (non-POI) placements that must not overlap
  function placeOk(tx, ty, minDist) {
    if (!inMap(tx, ty) || tx < 12 || ty < 12 || tx > MW - 12 || ty > MH - 12) return false;
    for (const p of pois) {
      if (U.dist2(p.tx, p.ty, tx, ty) < minDist * minDist) return false;
    }
    for (const c of claims) {
      if (U.dist2(c.tx, c.ty, tx, ty) < 64) return false; // 8 tiles apart
    }
    return true;
  }

  function findSpot(place) {
    for (let t = 0; t < 900; t++) {
      const tx = rng.int(10, MW - 10), ty = rng.int(10, MH - 10);
      const i = idx(tx, ty);
      const g0 = ground[i];
      const bio = biome[i];
      const minDist = 26;
      if (!placeOk(tx, ty, minDist)) continue;
      switch (place) {
        case 'village':
          if (bio === B.village && !isWaterG(g0) && !terrainSolid(g0)) return { tx, ty };
          break;
        case 'graveyard':
          if (bio === B.graveyard && !isWaterG(g0) && !terrainSolid(g0)) return { tx, ty };
          break;
        case 'marsh': case 'marshEdge':
          if (bio === B.marsh && !isWaterG(g0) && !terrainSolid(g0)) return { tx, ty };
          break;
        case 'forest':
          if (bio === B.forest && !isWaterG(g0) && !terrainSolid(g0)) return { tx, ty };
          break;
        case 'cliff':
          if (bio === B.cliff && g0 === GID.rock) return { tx, ty };
          break;
        case 'open':
          if ((bio === B.open || bio === B.forest) && !isWaterG(g0) && !terrainSolid(g0)) return { tx, ty };
          break;
        case 'shore': {
          if (isWaterG(g0) || terrainSolid(g0)) break;
          const distC = Math.hypot(tx - cx, ty - cy);
          if (distC > LAKE_R * 1.75) break;             // must be lakeshore, not river bank
          if (waterDirOf(tx, ty) >= 0) return { tx, ty };
          break;
        }
        case 'shallows': {
          if (g0 !== GID.waterS) break;
          const distC = Math.hypot(tx - cx, ty - cy);
          if (distC > LAKE_R * 1.6) break;
          if (nearestLandTile(tx, ty, 4)) return { tx, ty };
          break;
        }
      }
    }
    // fallback: any decent land tile
    for (let t = 0; t < 500; t++) {
      const tx = rng.int(14, MW - 14), ty = rng.int(14, MH - 14);
      const g0 = gid(tx, ty);
      if (!isWaterG(g0) && !terrainSolid(g0) && placeOk(tx, ty, 22)) return { tx, ty };
    }
    return null;
  }

  function genPOIs() {
    const api = makeStampApi();
    for (const def of Content.POI_DEFS) {
      const spot = findSpot(def.place);
      if (!spot) continue; // exceedingly unlikely; world still playable
      clearRadius(spot.tx, spot.ty, def.clear);
      def.stamp(api, spot.tx, spot.ty);
      pois.push({
        key: def.key, name: def.name,
        tx: spot.tx, ty: spot.ty,
        x: spot.tx * T + 8, y: spot.ty * T + 8,
        discovered: false,
      });
    }
  }

  function genExtras() {
    const api = makeStampApi();
    // two wanderer's lore stones
    for (const key of ['wild1', 'wild2']) {
      const s = findSpot('open');
      if (!s) continue;
      claims.push(s);
      clearRadius(s.tx, s.ty, 2);
      api.inter('lore', s.tx, s.ty, { lore: key }, api.obj('loreStone', s.tx, s.ty, { solid: true }));
      if (key === 'wild1') api.obj('rockSmall', s.tx + 1, s.ty, {});
    }
    // two wilderness campfires
    for (let i = 0; i < 2; i++) {
      const s = findSpot('open');
      if (!s) continue;
      claims.push(s);
      clearRadius(s.tx, s.ty, 2);
      const cf = api.obj('campfireUnlit', s.tx, s.ty, {});
      api.inter('campfire', s.tx, s.ty, {}, cf);
    }
  }

  function rebuildSolid() {
    for (let i = 0; i < solid.length; i++) solid[i] = terrainSolid(ground[i]) ? 1 : 0;
    objects = objects.filter(o => !o.dead);
    for (const o of objects) {
      if (o.ft) for (const t of o.ft) solid[t] = 1;
    }
  }

  function pickSpawn() {
    for (let t = 0; t < 4000; t++) {
      const th = rng.range(0, Math.PI * 2);
      const d = rng.range(58, 84);
      const tx = Math.round(cx + Math.cos(th) * d);
      const ty = Math.round(cy + Math.sin(th) * d);
      if (!inMap(tx, ty)) continue;
      const i = idx(tx, ty);
      if (biome[i] !== B.open && biome[i] !== B.forest) continue;
      // need clear 3x3
      let ok = true;
      for (let dy = -1; dy <= 1 && ok; dy++)
        for (let dx = -1; dx <= 1; dx++)
          if (solid[idx(tx + dx, ty + dy)] || isWaterG(gid(tx + dx, ty + dy))) { ok = false; break; }
      if (!ok) continue;
      spawn = { x: tx * T + 8, y: ty * T + 8 };
      return;
    }
    // desperate fallback: first open land tile
    for (let i = 0; i < ground.length; i++) {
      if (!solid[i] && !isWaterG(ground[i])) {
        spawn = { x: (i % MW) * T + 8, y: Math.floor(i / MW) * T + 8 };
        return;
      }
    }
  }

  // ---------- reachability ----------
  let reach = null;
  function floodFrom(tx, ty) {
    reach = new Uint8Array(MW * MH);
    const q = new Int32Array(MW * MH);
    let qh = 0, qt = 0;
    const start = idx(tx, ty);
    if (solid[start]) return;
    reach[start] = 1; q[qt++] = start;
    while (qh < qt) {
      const i = q[qh++];
      const x = i % MW, y = (i / MW) | 0;
      if (x > 0 && !reach[i - 1] && !solid[i - 1]) { reach[i - 1] = 1; q[qt++] = i - 1; }
      if (x < MW - 1 && !reach[i + 1] && !solid[i + 1]) { reach[i + 1] = 1; q[qt++] = i + 1; }
      if (y > 0 && !reach[i - MW] && !solid[i - MW]) { reach[i - MW] = 1; q[qt++] = i - MW; }
      if (y < MH - 1 && !reach[i + MW] && !solid[i + MW]) { reach[i + MW] = 1; q[qt++] = i + MW; }
    }
  }

  function nearestWalkable(tx, ty, r) {
    if (inMap(tx, ty) && !solid[idx(tx, ty)]) return { x: tx, y: ty };
    for (let rad = 1; rad <= r; rad++) {
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
          const x = tx + dx, y = ty + dy;
          if (inMap(x, y) && !solid[idx(x, y)]) return { x, y };
        }
      }
    }
    return null;
  }

  function carveTile(x, y) {
    if (!inMap(x, y)) return;
    const i = idx(x, y);
    const g0 = ground[i];
    if (g0 === GID.waterD) ground[i] = GID.waterS;      // ford: deep -> shallow
    else if (g0 === GID.cliffTop || g0 === GID.cliffFace) ground[i] = GID.rock;
    // kill solid obstacles on this tile — but never a POI centerpiece
    // or an interactable's own stone/chest (keep-flagged)
    let keptSolid = false;
    for (const o of objects) {
      if (!o.ft || o.dead) continue;
      if (!o.ft.includes(i)) continue;
      if (o.keep) { keptSolid = true; continue; }
      o.dead = true;
      for (const t of o.ft) {
        // only clear; terrain solidity restored below
        solid[t] = 0;
      }
    }
    solid[i] = (keptSolid || terrainSolid(ground[i])) ? 1 : 0;
  }

  function carvePathTo(tx, ty, dstX, dstY) {
    let x = tx, y = ty, guard = 0;
    while (guard++ < 500 && (x !== dstX || y !== dstY)) {
      carveTile(x, y); carveTile(x + 1, y); carveTile(x, y + 1);
      if (reach && reach[idx(x, y)]) break; // reconnected
      const dx = dstX - x, dy = dstY - y;
      if (Math.abs(dx) > Math.abs(dy)) x += Math.sign(dx);
      else if (dy !== 0) y += Math.sign(dy);
      else x += Math.sign(dx);
    }
    carveTile(x, y);
  }

  function ensureReachability() {
    const stx = Math.floor(spawn.x / T), sty = Math.floor(spawn.y / T);
    const targets = [];
    for (const p of pois) targets.push({ tx: p.tx, ty: p.ty });
    for (const it of inters) targets.push({ tx: Math.floor(it.x / T), ty: Math.floor(it.y / T) });

    for (let round = 0; round < 6; round++) {
      floodFrom(stx, sty);
      let allOk = true;
      for (const tgt of targets) {
        const w = nearestWalkable(tgt.tx, tgt.ty, 4);
        if (!w || !reach[idx(w.x, w.y)]) {
          allOk = false;
          // carve from the walkable pocket beside the target, not through
          // the target itself (its own object must survive)
          carvePathTo(w ? w.x : tgt.tx, w ? w.y : tgt.ty, stx, sty);
        }
      }
      if (allOk) break;
      // solids may have changed; refresh object filtering
      rebuildSolid();
    }
    // final flood for good measure (also reused nowhere at runtime)
    floodFrom(stx, sty);
    reach = null;
  }

  // ---------- foam ----------
  function computeFoam() {
    for (let y = 0; y < MH; y++) {
      for (let x = 0; x < MW; x++) {
        const i = idx(x, y);
        if (!isWaterG(ground[i])) { foamMask[i] = 0; continue; }
        let m = 0;
        const landish = (g) => !isWaterG(g) && g !== GID.plank;
        if (landish(gid(x, y - 1))) m |= 1;
        if (landish(gid(x + 1, y))) m |= 2;
        if (landish(gid(x, y + 1))) m |= 4;
        if (landish(gid(x - 1, y))) m |= 8;
        foamMask[i] = m;
      }
    }
  }

  // ---------- chunk canvases (lazy LRU) ----------
  const chunkCache = new Map();  // key -> canvas
  const chunkOrder = [];
  const CHUNK_MAX = 36;

  function renderChunk(ccx, ccy) {
    const c = U.makeCanvas(CH * T, CH * T);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    const x0 = ccx * CH, y0 = ccy * CH;
    for (let y = 0; y < CH; y++) {
      const my = y0 + y;
      if (my >= MH) break;
      for (let x = 0; x < CH; x++) {
        const mx = x0 + x;
        if (mx >= MW) break;
        const gd = ground[idx(mx, my)];
        let name = GNAME[gd];
        if (gd === GID.waterS || gd === GID.waterD) {
          // static base; animated frames drawn over it each frame
          g.drawImage(Sprites.water[gd === GID.waterD ? 'deep' : 'shallow'][0], x * T, y * T);
          continue;
        }
        const variants = Sprites.tiles[name];
        const v = U.hash2i(mx, my, 5) % variants.length;
        g.drawImage(variants[v], x * T, y * T);
      }
    }
    return c;
  }

  function getChunk(ccx, ccy) {
    const key = ccy * CW + ccx;
    let c = chunkCache.get(key);
    if (c) {
      // touch-on-access so visible chunks are never the eviction victim
      const at = chunkOrder.indexOf(key);
      if (at !== chunkOrder.length - 1) {
        chunkOrder.splice(at, 1);
        chunkOrder.push(key);
      }
    } else {
      c = renderChunk(ccx, ccy);
      chunkCache.set(key, c);
      chunkOrder.push(key);
      if (chunkOrder.length > CHUNK_MAX) {
        chunkCache.delete(chunkOrder.shift());
      }
    }
    return c;
  }

  function buildChunkIndex() {
    chunkObjs = new Array(CW * CW);
    for (let i = 0; i < chunkObjs.length; i++) chunkObjs[i] = [];
    for (const o of objects) {
      const ccx = U.clamp(Math.floor(o.x / (CH * T)), 0, CW - 1);
      const ccy = U.clamp(Math.floor(o.y / (CH * T)), 0, CW - 1);
      chunkObjs[ccy * CW + ccx].push(o);
    }
  }

  // ---------- runtime queries ----------
  function isSolidPx(px, py) {
    const tx = Math.floor(px / T), ty = Math.floor(py / T);
    if (!inMap(tx, ty)) return true;
    return solid[idx(tx, ty)] === 1;
  }

  function groundAtPx(px, py) {
    return gid(Math.floor(px / T), Math.floor(py / T));
  }

  function surfaceAtPx(px, py) {
    const g0 = groundAtPx(px, py);
    if (g0 === GID.waterS || g0 === GID.waterD) return 'water';
    if (g0 === GID.plank) return 'wood';
    if (g0 === GID.rock || g0 === GID.gravel || g0 === GID.cobble || g0 === GID.cobbleGood ||
        g0 === GID.cliffTop || g0 === GID.cliffFace) return 'stone';
    return 'grass';
  }

  function isShallowPx(px, py) { return groundAtPx(px, py) === GID.waterS; }
  function isWaterPx(px, py) { const g0 = groundAtPx(px, py); return isWaterG(g0); }

  // fraction of nearby tiles that are water (for lapping loudness)
  function waterProximity(px, py) {
    const tx = Math.floor(px / T), ty = Math.floor(py / T);
    let n = 0;
    for (let dy = -6; dy <= 6; dy++)
      for (let dx = -6; dx <= 6; dx++)
        if (isWaterG(gid(tx + dx, ty + dy))) n++;
    return U.clamp(n / 60, 0, 1);
  }

  return {
    get MW() { return MW; }, get MH() { return MH; },
    get seedStr() { return seedStr; },
    GID, T, CH, CW,
    get ground() { return ground; }, get solid() { return solid; },
    get foamMask() { return foamMask; },
    get objects() { return objects; },
    get chunkObjs() { return chunkObjs; },
    get inters() { return inters; },
    get pois() { return pois; },
    get pendingLights() { return pendingLights; },
    get spawn() { return spawn; },
    get lakeCX() { return cx; }, get lakeCY() { return cy; },
    init, getChunk, gid, idx,
    isSolidPx, groundAtPx, surfaceAtPx, isShallowPx, isWaterPx, waterProximity,
  };
})();
