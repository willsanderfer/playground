// HOLLOWMERE — player.js
// 8-direction movement, walk/idle animation, wading, footsteps, lantern.
'use strict';

const Player = (() => {

  const SPEED = 74;        // px/s on land
  const WADE_MULT = 0.58;
  const HW = 4, HH = 3;    // collision half-extents around the feet

  let x = 0, y = 0;
  let facing = 'down';
  let moving = false;
  let wading = false;
  let animT = 0;           // walk cycle position (advances with distance)
  let idleT = 0;
  let stepPrev = 0;        // for footstep triggers
  let rippleT = 0;
  let lantern = null;      // Light handle

  function init(spawn) {
    x = spawn.x; y = spawn.y;
    facing = 'down'; moving = false; wading = false;
    animT = 0; idleT = 0;
    if (!lantern) lantern = Light.add(x, y - 8, { r: 102, warm: true, flicker: 0.08, player: true });
    lantern.x = x; lantern.y = y - 8;
  }

  function tryMove(dx, dy) {
    // axis-separated AABB vs solid tiles
    if (dx !== 0) {
      const nx = x + dx;
      const ex = nx + Math.sign(dx) * HW;
      if (!World.isSolidPx(ex, y - HH) && !World.isSolidPx(ex, y + HH)) x = nx;
    }
    if (dy !== 0) {
      const ny = y + dy;
      const ey = ny + Math.sign(dy) * HH;
      if (!World.isSolidPx(x - HW, ey) && !World.isSolidPx(x + HW, ey)) y = ny;
    }
  }

  function update(dt, input) {
    let mx = 0, my = 0;
    if (input.has('left')) mx -= 1;
    if (input.has('right')) mx += 1;
    if (input.has('up')) my -= 1;
    if (input.has('down')) my += 1;

    moving = mx !== 0 || my !== 0;
    wading = World.isShallowPx(x, y);

    if (moving) {
      const inv = 1 / Math.hypot(mx, my);
      const sp = SPEED * (wading ? WADE_MULT : 1);
      tryMove(mx * inv * sp * dt, 0);
      tryMove(0, my * inv * sp * dt);

      // facing: dominant axis wins; ties keep vertical
      if (Math.abs(mx) > Math.abs(my)) facing = mx > 0 ? 'right' : 'left';
      else if (my !== 0) facing = my > 0 ? 'down' : 'up';
      else facing = mx > 0 ? 'right' : 'left';

      const cycleRate = wading ? 5.4 : 7.5; // frames/s through 4-frame cycle
      animT += dt * cycleRate;
      const stepFrame = Math.floor(animT) % 4;
      // frames 0 and 2 are foot-contact frames
      if ((stepFrame === 0 || stepFrame === 2) && stepPrev !== stepFrame) {
        AudioSys.footstep(World.surfaceAtPx(x, y));
        if (wading) FX.splash(x, y, 2);
      }
      stepPrev = stepFrame;
      idleT = 0;
    } else {
      animT = 0; stepPrev = -1;
      idleT += dt;
    }

    // ripple rings while standing or moving in water
    if (wading) {
      rippleT -= dt;
      if (rippleT <= 0) {
        FX.ripple(x, y + 2);
        rippleT = moving ? 0.34 : 1.4;
      }
    }

    // lantern follows, slightly toward facing
    const lx = facing === 'left' ? -4 : facing === 'right' ? 4 : 0;
    lantern.x = x + lx; lantern.y = y - 8;
  }

  function currentSprite() {
    if (!moving) {
      return Player_idleFrame();
    }
    const frames = Sprites.player[facing];
    return frames[Math.floor(animT) % 4];
  }

  function Player_idleFrame() {
    if (facing === 'down') {
      return Sprites.player.idle[Math.floor(idleT * 1.6) % 2];
    }
    return Sprites.player[facing][1]; // standing frame
  }

  function draw(g, camX, camY) {
    const sx = Math.round(x - camX) - Sprites.player.ax;
    const sy = Math.round(y - camY) - Sprites.player.ay;
    // shadow
    g.fillStyle = 'rgba(5,6,10,0.35)';
    g.beginPath();
    g.ellipse(Math.round(x - camX), Math.round(y - camY) + 1, 5, 2, 0, 0, Math.PI * 2);
    g.fill();
    const spr = currentSprite();
    if (wading) {
      // legs sink below the waterline
      const cut = 3;
      g.drawImage(spr, 0, 0, spr.width, spr.height - cut, sx, sy + 2, spr.width, spr.height - cut);
      // waterline shimmer at the waist
      g.fillStyle = 'rgba(120,160,180,0.35)';
      g.fillRect(sx + 1, sy + spr.height - cut + 1, spr.width - 2, 1);
    } else {
      g.drawImage(spr, sx, sy);
    }
  }

  return {
    init, update, draw,
    get x() { return x; }, get y() { return y; },
    get wading() { return wading; }, get moving() { return moving; },
    get facing() { return facing; },
  };
})();
