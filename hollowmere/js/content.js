// HOLLOWMERE — content.js
// Places of interest, lore, relics, and the interaction system.
// Stamp functions are called by world generation with a small carving API.
'use strict';

const Content = (() => {

  // ---------- lore (read at standing stones and markers) ----------
  const LORE = {
    chapel:     "The last sermon here was on patience.\nThe lake was patient too.",
    circle:     "These stones are older than the village,\nolder than the mere.\n\nWhatever they were raised to watch\nhas not looked away.",
    crypt:      "The door is sealed from the inside.\n\nThe masons were paid double,\nand asked nothing.",
    hermit:     "A note, nailed to the doorframe:\n\nSALT ON THE SILL. ASH ON THE STEP.\nIF IT KNOCKS A THIRD TIME,\nIT IS NOT ME.",
    gallows:    "Seven ropes were bought.\nSix were used.\n\nThe seventh waits, and the town\nthat tied it is gone.",
    statue:     "She faced the village once.\n\nNo one living remembers\nturning her toward the water.",
    well:       "A coin in the well buys a wish.\n\nThe well is full of coins.\nThe village is empty.",
    boneTree:   "The crows bring what they find\nto this tree.\n\nThey have found a great deal.",
    obelisk:    "The letters are not worn away.\nThey were chiseled out, one by one,\n\nby someone who could read them.",
    marshShrine:"The marsh keeps what drowns.\n\nOn still nights the candles\nlight themselves, and the water\nremembers names.",
    wild1:      "A cairn, far from any road.\n\nWhoever set this stone\nmeant to come back for it.",
    wild2:      "The mist does not rise\noff the water.\n\nIt comes down\nfrom somewhere else.",
  };

  // ---------- relics (found in chests) ----------
  const RELICS = {
    chapel:   { name: "Tarnished Reliquary", flavor: "Empty. It was always empty." },
    dock:     { name: "Fisher's Hollow Charm", flavor: "It still smells of the lake." },
    hut:      { name: "Wax-Sealed Letter", flavor: "The seal is unbroken. Best keep it that way." },
    well:     { name: "Iron Key, Bent", flavor: "Bent outward, as if something pulled the door shut." },
    boneTree: { name: "Crow-Feather Fetish", flavor: "Light as breath." },
    shack:    { name: "Defaced Silver Coin", flavor: "A face, scratched out with great care." },
  };
  const RELIC_COUNT = Object.keys(RELICS).length;

  // ---------- POI stamps ----------
  // api: { rng, setG, gIs, isWater, waterDir, clearRadius, obj, inter, light, solidTile }

  function stampChapel(a, tx, ty) {
    for (let y = -3; y <= 3; y++)
      for (let x = -4; x <= 4; x++)
        a.setG(tx + x, ty + y, a.rng.chance(0.75) ? 'cobble' : 'cobbleGood');
    const wall = (x, y) => {
      if (a.rng.chance(0.18)) { a.obj('rubble', x, y, {}); return; }
      a.obj(a.rng.chance(0.45) ? (a.rng.chance(0.5) ? 'wallBroken' : 'wallBroken2') : 'wall', x, y, { solid: true });
    };
    for (let x = -4; x <= 4; x++) { if (x !== 0) wall(tx + x, ty - 3); }        // apse wall
    for (let y = -2; y <= 2; y++) { wall(tx - 4, ty + y); wall(tx + 4, ty + y); }
    for (let x = -4; x <= 4; x++) { if (x < -1 || x > 1) wall(tx + x, ty + 3); } // door gap south
    a.obj('altar', tx, ty - 2, { solid: true, keep: true });
    a.obj('torch', tx - 2, ty - 2, {}); a.light(tx - 2, ty - 2, { r: 58, warm: true, emit: true });
    a.obj('torch', tx + 2, ty - 2, {}); a.light(tx + 2, ty - 2, { r: 58, warm: true, emit: true });
    a.inter('lore', tx - 2, ty + 1, { lore: 'chapel' }, a.obj('loreStone', tx - 2, ty + 1, { solid: true }));
    a.inter('chest', tx + 2, ty + 1, { relic: 'chapel' }, a.obj('chest', tx + 2, ty + 1, {}));
  }

  function stampCircle(a, tx, ty) {
    const n = 7, r = 3.4;
    for (let i = 0; i < n; i++) {
      const th = i / n * Math.PI * 2 - Math.PI / 2;
      const sx = tx + Math.round(Math.cos(th) * r);
      const sy = ty + Math.round(Math.sin(th) * r);
      a.obj(a.rng.chance(0.5) ? 'menhir' : 'menhir2', sx, sy, { solid: true });
    }
    a.obj('shrine', tx, ty, { solid: true, keep: true });
    a.light(tx, ty, { r: 44, warm: false });
    const ls = a.landSnap(tx, ty + 5);
    a.inter('lore', ls.x, ls.y, { lore: 'circle' }, a.obj('loreStone', ls.x, ls.y, { solid: true }));
  }

  function stampDock(a, tx, ty) {
    const d = a.waterDir(tx, ty);
    const dx = d === 1 ? 1 : d === 3 ? -1 : 0;
    const dy = d === 2 ? 1 : d === 0 ? -1 : 0;
    // walkway out over the water
    for (let i = 1; i <= 6; i++) a.setG(tx + dx * i, ty + dy * i, 'plank');
    // end platform 2x2
    const ex = tx + dx * 6, ey = ty + dy * 6;
    const px2 = dx === 0 ? 1 : 0, py2 = dy === 0 ? 1 : 0;
    a.setG(ex + px2, ey + py2, 'plank');
    a.setG(ex - px2, ey - py2, 'plank');
    a.setG(tx + dx * 5 + px2, ty + dy * 5 + py2, 'plank');
    a.obj('torch', tx + dx * 5 - px2, ty + dy * 5 - py2, {});
    a.setG(tx + dx * 5 - px2, ty + dy * 5 - py2, 'plank');
    a.light(tx + dx * 5 - px2, ty + dy * 5 - py2, { r: 62, warm: true, emit: true });
    a.inter('chest', ex, ey, { relic: 'dock' }, a.obj('chest', ex, ey, {}));
    // shore dressing (snapped to dry ground)
    const bs = a.landSnap(tx - dy * 2 - dx, ty + dx * 2 - dy);
    a.obj('boat', bs.x, bs.y, {});
    const cs = a.landSnap(tx + dy * 2 - dx, ty - dx * 2 - dy);
    const cf = a.obj('campfireUnlit', cs.x, cs.y, {});
    a.inter('campfire', cs.x, cs.y, {}, cf);
  }

  function stampCrypt(a, tx, ty) {
    for (let y = -2; y <= 2; y++)
      for (let x = -3; x <= 3; x++)
        if (a.rng.chance(0.7)) a.setG(tx + x, ty + y, 'grave');
    a.obj('crypt', tx, ty - 1, { solid: true, keep: true, footW: 1, footH: 1 });
    a.obj('torch', tx - 2, ty, {}); a.light(tx - 2, ty, { r: 56, warm: true, emit: true });
    a.obj('torch', tx + 2, ty, {}); a.light(tx + 2, ty, { r: 56, warm: true, emit: true });
    const ls = a.landSnap(tx - 2, ty + 2);
    a.inter('lore', ls.x, ls.y, { lore: 'crypt' }, a.obj('loreStone', ls.x, ls.y, { solid: true }));
    a.obj('grave' + a.rng.int(0, 3), tx + 3, ty + 2, { solid: true });
  }

  function stampHut(a, tx, ty) {
    a.obj('hut', tx, ty - 1, { solid: true, keep: true, footW: 1, footH: 1 });
    const cs = a.landSnap(tx - 1, ty + 2);
    const cf = a.obj('campfireUnlit', cs.x, cs.y, {});
    a.inter('campfire', cs.x, cs.y, {}, cf);
    const ls = a.landSnap(tx + 2, ty + 1);
    a.inter('lore', ls.x, ls.y, { lore: 'hermit' }, a.obj('loreStone', ls.x, ls.y, { solid: true }));
    const hs = a.landSnap(tx - 3, ty);
    a.inter('chest', hs.x, hs.y, { relic: 'hut' }, a.obj('chest', hs.x, hs.y, {}));
    a.obj('fence', tx + 3, ty + 2, {});
    a.obj('mushroom', tx - 2, ty - 2, {});
  }

  function stampGallows(a, tx, ty) {
    for (let y = -2; y <= 2; y++)
      for (let x = -2; x <= 2; x++) {
        const d = Math.hypot(x, y);
        if (a.rng.chance(0.9 - d * 0.3)) a.setG(tx + x, ty + y, 'path');
      }
    a.obj('gallows', tx, ty, { solid: true, keep: true, footW: 1, footH: 0 });
    a.obj('crowSit', tx + 1, ty - 2, { dy: -34 });
    a.obj('bones', tx - 2, ty + 1, {});
    a.obj('skull', tx + 2, ty + 2, {});
    const ls = a.landSnap(tx - 2, ty + 2);
    a.inter('lore', ls.x, ls.y, { lore: 'gallows' }, a.obj('loreStone', ls.x, ls.y, { solid: true }));
  }

  function stampStatue(a, tx, ty) {
    // (tx,ty) is a shallow-water tile near shore; statue stands in the water
    a.obj('statueSunken', tx, ty, { solid: true, keep: true });
    a.obj('rockSmall', tx + 1, ty + 1, {});
    // lore stone on the nearest land tile
    const lt = a.nearestLand(tx, ty, 5);
    if (lt) a.inter('lore', lt.x, lt.y, { lore: 'statue' }, a.obj('loreStone', lt.x, lt.y, { solid: true }));
  }

  function stampWell(a, tx, ty) {
    for (let y = -2; y <= 2; y++)
      for (let x = -2; x <= 2; x++)
        a.setG(tx + x, ty + y, a.rng.chance(0.8) ? 'cobble' : 'path');
    a.obj('well', tx, ty, { solid: true, keep: true });
    a.inter('lore', tx - 2, ty + 1, { lore: 'well' }, a.obj('loreStone', tx - 2, ty + 1, { solid: true }));
    a.inter('chest', tx + 2, ty + 1, { relic: 'well' }, a.obj('chest', tx + 2, ty + 1, {}));
    a.obj('rubble', tx + 2, ty - 2, {});
  }

  function stampBoneTree(a, tx, ty) {
    a.obj('tree0', tx, ty, { solid: true, keep: true });
    const spots = [[-2, 0], [2, 1], [0, 2], [-1, -2], [2, -1], [-2, 2]];
    for (let i = 0; i < spots.length; i++) {
      a.obj(a.rng.chance(0.5) ? 'bones' : 'skull', tx + spots[i][0], ty + spots[i][1], {});
    }
    const ls = a.landSnap(tx - 2, ty + 2);
    a.inter('lore', ls.x, ls.y, { lore: 'boneTree' }, a.obj('loreStone', ls.x, ls.y, { solid: true }));
    const hs = a.landSnap(tx + 2, ty + 2);
    a.inter('chest', hs.x, hs.y, { relic: 'boneTree' }, a.obj('chest', hs.x, hs.y, {}));
  }

  function stampShack(a, tx, ty) {
    a.obj('shack', tx, ty - 1, { solid: true, keep: true, footW: 1, footH: 1 });
    const cs = a.landSnap(tx + 2, ty + 1);
    const cf = a.obj('campfireUnlit', cs.x, cs.y, {});
    a.inter('campfire', cs.x, cs.y, {}, cf);
    const hs = a.landSnap(tx - 2, ty + 1);
    a.inter('chest', hs.x, hs.y, { relic: 'shack' }, a.obj('chest', hs.x, hs.y, {}));
    const bs = a.landSnap(tx - 3, ty - 2);
    a.obj('boat', bs.x, bs.y, {});
  }

  function stampObelisk(a, tx, ty) {
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++)
        a.setG(tx + x, ty + y, 'gravel');
    a.obj('obelisk', tx, ty, { solid: true, keep: true });
    a.light(tx, ty, { r: 48, warm: false });
    a.inter('lore', tx, ty + 2, { lore: 'obelisk' }, a.obj('loreStone', tx, ty + 2, { solid: true }));
    a.obj('rockBig', tx - 2, ty + 1, { solid: true });
  }

  function stampMarshShrine(a, tx, ty) {
    a.obj('shrine', tx, ty, { solid: true, keep: true });
    a.light(tx, ty, { r: 46, warm: false });
    a.obj('grave2', tx - 2, ty + 1, { solid: true });
    a.obj('grave0', tx + 2, ty, { solid: true });
    a.obj('grave2', tx + 1, ty + 2, { solid: true });
    a.obj('cattail', tx - 2, ty - 1, {});
    const ls = a.landSnap(tx, ty + 3);
    a.inter('lore', ls.x, ls.y, { lore: 'marshShrine' }, a.obj('loreStone', ls.x, ls.y, { solid: true }));
  }

  const POI_DEFS = [
    { key: 'chapel',      name: 'The Drowned Chapel', place: 'village', clear: 7, stamp: stampChapel },
    { key: 'circle',      name: 'The Watching Stones', place: 'open',   clear: 7, stamp: stampCircle },
    { key: 'dock',        name: 'The Old Dock',        place: 'shore',  clear: 5, stamp: stampDock },
    { key: 'crypt',       name: 'The Sealed Crypt',    place: 'graveyard', clear: 6, stamp: stampCrypt },
    { key: 'hut',         name: "The Hermit's Hut",    place: 'marshEdge', clear: 6, stamp: stampHut },
    { key: 'gallows',     name: 'Gallows Hill',        place: 'open',   clear: 5, stamp: stampGallows },
    { key: 'statue',      name: 'The Sunken Saint',    place: 'shallows', clear: 4, stamp: stampStatue },
    { key: 'well',        name: 'The Coin Well',       place: 'village', clear: 5, stamp: stampWell },
    { key: 'boneTree',    name: 'The Bone Tree',       place: 'forest', clear: 5, stamp: stampBoneTree },
    { key: 'shack',       name: "The Fisher's Shack",  place: 'shore',  clear: 5, stamp: stampShack },
    { key: 'obelisk',     name: 'The Blind Obelisk',   place: 'cliff',  clear: 5, stamp: stampObelisk },
    { key: 'marshShrine', name: 'The Marsh Shrine',    place: 'marsh',  clear: 5, stamp: stampMarshShrine },
  ];

  // ---------- runtime interaction state ----------
  const INTERACT_R = 20;       // px
  const DISCOVER_R = 4.6 * 16; // px

  const state = {
    prompt: null,       // interactable in range
    overlay: null,      // {title, text} being read
    banner: null,       // {text, t} POI discovered banner
    toast: null,        // {text, t}
    relics: 0,
    fires: 0,
    found: 0,
    total: POI_DEFS.length,
    endingFired: false,
  };

  function update(dt, px, py) {
    // banner / toast timers
    if (state.banner && (state.banner.t -= dt) <= 0) state.banner = null;
    if (state.toast && (state.toast.t -= dt) <= 0) state.toast = null;

    // POI discovery
    for (const poi of World.pois) {
      if (!poi.discovered && U.dist2(px, py, poi.x, poi.y) < DISCOVER_R * DISCOVER_R) {
        poi.discovered = true;
        state.found++;
        state.banner = { text: poi.name, t: 3.4 };
        AudioSys.discovery();
        if (state.found >= state.total && !state.endingFired) {
          state.endingFired = true;
          Game.triggerEnding();
        }
      }
    }

    // nearest usable interactable
    let best = null, bestD = INTERACT_R * INTERACT_R;
    for (const it of World.inters) {
      if (it.used) continue;
      const d = U.dist2(px, py, it.x, it.y);
      if (d < bestD) { bestD = d; best = it; }
    }
    state.prompt = best;
  }

  function interact() {
    if (state.overlay) { state.overlay = null; return true; } // close open text
    const it = state.prompt;
    if (!it) return false;
    if (it.kind === 'lore') {
      state.overlay = { title: null, text: LORE[it.data.lore] || '...' };
      AudioSys.chime();
    } else if (it.kind === 'chest') {
      it.used = true;
      if (it.obj) it.obj.name = 'chestOpen';
      const r = RELICS[it.data.relic];
      state.relics++;
      state.overlay = { title: r.name, text: r.flavor };
      AudioSys.chestOpen();
    } else if (it.kind === 'campfire') {
      it.used = true;
      if (it.obj) { it.obj.name = 'campfire'; it.obj.animOff = (Math.random() * 4) | 0; }
      Light.add(it.x, it.y - 4, { r: 66, warm: true, emit: true });
      state.fires++;
      state.toast = { text: 'The fire takes.', t: 2.5 };
      AudioSys.fireLight();
    }
    return true;
  }

  // nearest undiscovered POI (for the compass rune)
  function compassTarget() {
    let best = null, bd = Infinity;
    for (const poi of World.pois) {
      if (poi.discovered) continue;
      const d = U.dist2(Player.x, Player.y, poi.x, poi.y);
      if (d < bd) { bd = d; best = poi; }
    }
    return best;
  }

  return { LORE, RELICS, RELIC_COUNT, POI_DEFS, state, update, interact, compassTarget };
})();
