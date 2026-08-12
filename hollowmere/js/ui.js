// HOLLOWMERE — ui.js
// Hand-built 5x8 bitmap font (crisp at any integer scale), HUD, title,
// pause, lore overlay, discovery banners, compass rune, ending screen.
'use strict';

const UI = (() => {

  const W = U.VIEW_W, H = U.VIEW_H;

  // ---------- font: 5 wide x 8 tall, bit 16 = leftmost column ----------
  const FONT = {
    'A':[14,17,17,31,17,17,17,0],'B':[30,17,30,17,17,17,30,0],'C':[14,17,16,16,16,17,14,0],
    'D':[30,17,17,17,17,17,30,0],'E':[31,16,30,16,16,16,31,0],'F':[31,16,30,16,16,16,16,0],
    'G':[14,17,16,23,17,17,15,0],'H':[17,17,31,17,17,17,17,0],'I':[14,4,4,4,4,4,14,0],
    'J':[7,2,2,2,18,18,12,0],'K':[17,18,20,24,20,18,17,0],'L':[16,16,16,16,16,16,31,0],
    'M':[17,27,21,21,17,17,17,0],'N':[17,25,21,19,17,17,17,0],'O':[14,17,17,17,17,17,14,0],
    'P':[30,17,17,30,16,16,16,0],'Q':[14,17,17,17,21,18,13,0],'R':[30,17,17,30,20,18,17,0],
    'S':[15,16,16,14,1,1,30,0],'T':[31,4,4,4,4,4,4,0],'U':[17,17,17,17,17,17,14,0],
    'V':[17,17,17,17,17,10,4,0],'W':[17,17,17,21,21,21,10,0],'X':[17,17,10,4,10,17,17,0],
    'Y':[17,17,10,4,4,4,4,0],'Z':[31,1,2,4,8,16,31,0],
    'a':[0,0,14,1,15,17,15,0],'b':[16,16,30,17,17,17,30,0],'c':[0,0,14,16,16,17,14,0],
    'd':[1,1,15,17,17,17,15,0],'e':[0,0,14,17,31,16,14,0],'f':[6,8,28,8,8,8,8,0],
    'g':[0,0,15,17,17,15,1,14],'h':[16,16,30,17,17,17,17,0],'i':[4,0,12,4,4,4,14,0],
    'j':[2,0,6,2,2,2,18,12],'k':[16,16,18,20,24,20,18,0],'l':[12,4,4,4,4,4,14,0],
    'm':[0,0,26,21,21,21,21,0],'n':[0,0,30,17,17,17,17,0],'o':[0,0,14,17,17,17,14,0],
    'p':[0,0,30,17,17,30,16,16],'q':[0,0,15,17,17,15,1,1],'r':[0,0,22,25,16,16,16,0],
    's':[0,0,15,16,14,1,30,0],'t':[8,8,30,8,8,9,6,0],'u':[0,0,17,17,17,19,13,0],
    'v':[0,0,17,17,17,10,4,0],'w':[0,0,17,21,21,21,10,0],'x':[0,0,17,10,4,10,17,0],
    'y':[0,0,17,17,17,15,1,14],'z':[0,0,31,2,4,8,31,0],
    '0':[14,17,19,21,25,17,14,0],'1':[4,12,4,4,4,4,14,0],'2':[14,17,1,6,8,16,31,0],
    '3':[30,1,1,14,1,1,30,0],'4':[2,6,10,18,31,2,2,0],'5':[31,16,30,1,1,17,14,0],
    '6':[6,8,16,30,17,17,14,0],'7':[31,1,2,4,8,8,8,0],'8':[14,17,17,14,17,17,14,0],
    '9':[14,17,17,15,1,2,12,0],
    ' ':[0,0,0,0,0,0,0,0],'.':[0,0,0,0,0,0,4,0],',':[0,0,0,0,0,0,4,8],
    "'":[4,4,0,0,0,0,0,0],'-':[0,0,0,14,0,0,0,0],':':[0,0,4,0,0,4,0,0],
    ';':[0,0,4,0,0,4,8,0],'!':[4,4,4,4,4,0,4,0],'?':[14,17,1,6,4,0,4,0],
    '(':[2,4,8,8,8,4,2,0],')':[8,4,2,2,2,4,8,0],'"':[10,10,0,0,0,0,0,0],
    '/':[1,1,2,4,8,16,16,0],'+':[0,4,4,31,4,4,0,0],'=':[0,0,31,0,31,0,0,0],
  };

  const glyphW = {};   // char -> pixel width
  const atlas = new Map(); // color -> {char -> canvas}

  function computeWidths() {
    for (const ch in FONT) {
      if (ch === ' ') { glyphW[ch] = 3; continue; }
      let mask = 0;
      for (const row of FONT[ch]) mask |= row;
      let wpx = 0;
      for (let b = 0; b < 5; b++) if (mask & (16 >> b)) wpx = b + 1;
      glyphW[ch] = Math.max(1, wpx);
    }
  }

  function glyphCanvas(ch, color) {
    let m = atlas.get(color);
    if (!m) { m = {}; atlas.set(color, m); }
    let c = m[ch];
    if (!c) {
      c = U.makeCanvas(5, 8);
      const g = c.getContext('2d');
      g.fillStyle = color;
      const rows = FONT[ch];
      for (let y = 0; y < 8; y++) {
        const r = rows[y];
        for (let b = 0; b < 5; b++) {
          if (r & (16 >> b)) g.fillRect(b, y, 1, 1);
        }
      }
      m[ch] = c;
    }
    return c;
  }

  function textWidth(str, scale, spacing) {
    scale = scale || 1; spacing = (spacing === undefined ? 1 : spacing);
    let w = 0;
    for (const ch of str) w += ((glyphW[ch] !== undefined ? glyphW[ch] : 3) + spacing) * scale;
    return w > 0 ? w - spacing * scale : 0;
  }

  // draws a single line; align: 'left'|'center'|'right'
  function text(g, str, x, y, color, scale, align, spacing) {
    scale = scale || 1; spacing = (spacing === undefined ? 1 : spacing);
    if (align === 'center') x -= Math.round(textWidth(str, scale, spacing) / 2);
    else if (align === 'right') x -= textWidth(str, scale, spacing);
    let cx = Math.round(x);
    const cy = Math.round(y);
    for (const ch of str) {
      const gw = glyphW[ch] !== undefined ? glyphW[ch] : 3;
      if (FONT[ch] && ch !== ' ') {
        g.drawImage(glyphCanvas(ch, color), 0, 0, 5, 8, cx, cy, 5 * scale, 8 * scale);
      }
      cx += (gw + spacing) * scale;
    }
  }

  function textBlock(g, str, x, y, color, scale, align, lineH) {
    const lines = str.split('\n');
    lineH = lineH || 10;
    for (let i = 0; i < lines.length; i++) {
      text(g, lines[i], x, y + i * lineH * (scale || 1), color, scale, align);
    }
    return lines.length;
  }

  const C = {
    bone: '#d8cfb4', boneDim: '#b3ab93', boneDark: '#8f8874',
    cold: '#7fb5ae', warm: '#ffb347', shadow: '#0d0f16',
    panel: 'rgba(10,12,20,0.88)', panelEdge: '#3d4559',
  };

  function init() { computeWidths(); atlas.clear(); }

  // ---------- widgets ----------
  function panel(g, x, y, w, h) {
    g.fillStyle = C.panel;
    g.fillRect(x, y, w, h);
    g.strokeStyle = C.panelEdge;
    g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    // corner notches
    g.fillStyle = C.panelEdge;
    g.fillRect(x - 1, y - 1, 2, 2); g.fillRect(x + w - 1, y - 1, 2, 2);
    g.fillRect(x - 1, y + h - 1, 2, 2); g.fillRect(x + w - 1, y + h - 1, 2, 2);
  }

  function drawPrompt(g, it, camX, camY) {
    const sx = Math.round(it.x - camX), sy = Math.round(it.y - camY) - 26;
    g.fillStyle = 'rgba(10,12,20,0.8)';
    g.fillRect(sx - 4, sy - 2, 9, 11);
    g.strokeStyle = C.boneDark; g.lineWidth = 1;
    g.strokeRect(sx - 3.5, sy - 1.5, 8, 10);
    text(g, 'E', sx - 1, sy, C.bone, 1);
    const label = it.kind === 'lore' ? 'read' : it.kind === 'chest' ? 'open' : 'light';
    text(g, label, sx + 1, sy + 13, C.boneDim, 1, 'center');
  }

  function drawHUD(g, t, camX, camY) {
    const st = Content.state;
    // relic + place counters (bottom-left, faint)
    const rl = st.relics + '/' + Content.RELIC_COUNT;
    const pl = st.found + '/' + st.total;
    // relic icon: tiny chest
    g.globalAlpha = 0.75;
    g.fillStyle = C.boneDark; g.fillRect(8, H - 22, 7, 5);
    g.fillStyle = C.boneDim; g.fillRect(8, H - 22, 7, 2);
    text(g, rl, 19, H - 24, C.boneDim, 1);
    // place icon: rune diamond
    g.fillStyle = C.boneDark;
    g.fillRect(10, H - 11, 1, 1); g.fillRect(9, H - 10, 3, 1); g.fillRect(10, H - 9, 1, 1);
    text(g, pl, 19, H - 13, C.boneDim, 1);
    g.globalAlpha = 1;

    // interaction prompt
    if (st.prompt && !st.overlay) drawPrompt(g, st.prompt, camX, camY);

    // compass rune toward nearest undiscovered POI
    const tgt = Content.compassTarget();
    if (tgt && !st.overlay) {
      const dx = tgt.x - Player.x, dy = tgt.y - Player.y;
      const d = Math.hypot(dx, dy);
      if (d > 90) {
        const ang = Math.atan2(dy, dx);
        const ex = W / 2 + Math.cos(ang) * (W / 2 - 14);
        const ey = H / 2 + Math.sin(ang) * (H / 2 - 14);
        const pulse = 0.22 + 0.13 * Math.sin(t * 2.2);
        g.globalAlpha = pulse;
        g.fillStyle = C.cold;
        const rx = Math.round(ex), ry = Math.round(ey);
        g.fillRect(rx, ry - 3, 1, 2); g.fillRect(rx, ry + 2, 1, 2);
        g.fillRect(rx - 3, ry, 2, 1); g.fillRect(rx + 2, ry, 2, 1);
        g.fillRect(rx, ry, 1, 1);
        g.globalAlpha = 1;
      }
    }

    // discovery banner
    if (st.banner) {
      const bt = st.banner.t;
      const a = Math.min(1, (3.4 - bt) * 2.5, bt * 1.2);
      g.globalAlpha = Math.max(0, a);
      const y = 38;
      text(g, st.banner.text, W / 2, y, C.bone, 1, 'center', 2);
      const tw = textWidth(st.banner.text, 1, 2);
      g.fillStyle = C.boneDark;
      g.fillRect(Math.round(W / 2 - tw / 2 - 14), y + 4, 8, 1);
      g.fillRect(Math.round(W / 2 + tw / 2 + 6), y + 4, 8, 1);
      g.globalAlpha = 1;
    }

    // toast (short messages)
    if (st.toast) {
      const a = Math.min(1, st.toast.t * 2, (2.5 - st.toast.t) * 3);
      g.globalAlpha = U.clamp(a, 0, 0.9);
      text(g, st.toast.text, W / 2, H - 34, C.boneDim, 1, 'center');
      g.globalAlpha = 1;
    }

    // reading overlay
    if (st.overlay) drawOverlay(g, st.overlay);
  }

  function drawOverlay(g, ov) {
    const lines = ov.text.split('\n');
    const lh = 10;
    const bw = 300;
    const bh = 26 + (ov.title ? 14 : 0) + lines.length * lh;
    const bx = Math.round((W - bw) / 2), by = Math.round(H - bh - 22);
    panel(g, bx, by, bw, bh);
    let ty = by + 10;
    if (ov.title) {
      text(g, ov.title, W / 2, ty, C.warm, 1, 'center', 2);
      ty += 14;
    }
    for (const ln of lines) {
      text(g, ln, W / 2, ty, C.bone, 1, 'center');
      ty += lh;
    }
    text(g, 'E', W / 2, by + bh - 10, C.boneDark, 1, 'center');
  }

  // ---------- title ----------
  function drawTitle(g, t, seedStr) {
    // dark veil over the scene
    g.fillStyle = 'rgba(5,6,12,0.62)';
    g.fillRect(0, 0, W, H);

    const cx2 = W / 2;
    // title with per-letter vertical drift
    const title = 'HOLLOWMERE';
    const scale = 3, sp = 3;
    let tw = 0;
    for (const ch of title) tw += (5 + sp) * scale;
    tw -= sp * scale;
    let x = cx2 - tw / 2;
    for (let i = 0; i < title.length; i++) {
      const ch = title[i];
      const dy = Math.round(Math.sin(t * 0.7 + i * 0.9) * 1.5);
      // drop shadow
      text(g, ch, x + scale, 62 + dy + scale, 'rgba(0,0,0,0.55)', scale);
      text(g, ch, x, 62 + dy, C.bone, scale);
      x += (5 + sp) * scale;
    }
    // rule + subtitle
    g.fillStyle = C.boneDark;
    g.fillRect(Math.round(cx2 - 70), 96, 140, 1);
    text(g, 'the mere keeps its dead', cx2, 104, C.boneDim, 1, 'center', 2);

    const blink = 0.45 + 0.3 * Math.sin(t * 2.4);
    g.globalAlpha = blink;
    text(g, 'press any key', cx2, 150, C.bone, 1, 'center', 2);
    g.globalAlpha = 1;

    text(g, 'WASD or arrows to walk    E to touch    M to mute    Esc to rest', cx2, 200, C.boneDark, 1, 'center');
    text(g, 'seed ' + seedStr + '  (choose with ?seed=...)', cx2, 226, C.boneDark, 1, 'center');
  }

  // ---------- pause ----------
  function drawPause(g, seedStr) {
    g.fillStyle = 'rgba(5,6,12,0.66)';
    g.fillRect(0, 0, W, H);
    text(g, 'A MOMENT OF REST', W / 2, 74, C.bone, 1, 'center', 3);
    g.fillStyle = C.boneDark;
    g.fillRect(Math.round(W / 2 - 54), 88, 108, 1);
    const st = Content.state;
    const lines = [
      'places found   ' + st.found + ' of ' + st.total,
      'relics carried  ' + st.relics + ' of ' + Content.RELIC_COUNT,
      'fires lit      ' + st.fires,
      '',
      'WASD / arrows  walk',
      'E              touch',
      'M              mute',
      'Esc            return',
    ];
    let y = 104;
    for (const ln of lines) { text(g, ln, W / 2 - 66, y, C.boneDim, 1); y += 12; }
    text(g, 'seed ' + seedStr, W / 2, H - 26, C.boneDark, 1, 'center');
  }

  // ---------- ending ----------
  function drawEnding(g, t) {
    const a = U.clamp(t / 2.2, 0, 0.86);
    g.fillStyle = 'rgba(4,5,10,' + a.toFixed(3) + ')';
    g.fillRect(0, 0, W, H);
    if (t < 1.2) return;
    const fade = U.clamp((t - 1.2) / 1.6, 0, 1);
    g.globalAlpha = fade;
    const st = Content.state;
    text(g, 'THE MERE IS QUIET NOW', W / 2, 78, C.bone, 1, 'center', 3);
    g.fillStyle = C.boneDark;
    g.fillRect(Math.round(W / 2 - 62), 92, 124, 1);
    const msg = 'Twelve places, all found.\n' +
      st.relics + ' of ' + Content.RELIC_COUNT + ' relics carried out of the dark.\n' +
      (st.fires > 0 ? 'Every fire you lit still burns.' : 'You lit no fires. The dark did not mind.');
    textBlock(g, msg, W / 2, 112, C.boneDim, 1, 'center', 12);
    text(g, 'No bells. No angels. Just the water,', W / 2, 164, C.boneDark, 1, 'center');
    text(g, 'and the small lights that outlast us.', W / 2, 176, C.boneDark, 1, 'center');
    if (t > 3.4) {
      g.globalAlpha = fade * (0.45 + 0.3 * Math.sin(t * 2.2));
      text(g, 'press any key to keep walking', W / 2, 216, C.bone, 1, 'center');
    }
    g.globalAlpha = 1;
  }

  return { init, text, textBlock, textWidth, panel, drawHUD, drawTitle, drawPause, drawEnding, C };
})();
