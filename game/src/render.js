// Drawing only: given track + karts state and a screen mode, paint pixels. Implements the
// pseudo-3D segmented-road projection (classic OutRun technique): each road segment is projected
// to a screen-space trapezoid using its distance from the camera, then drawn far-to-near so
// nearer segments correctly overdraw farther ones. Everything else (sky, mountains, karts, HUD,
// panels) layers on top with plain canvas vector shapes and gradients -- no images, no libraries.
import { AI, CAMERA, FONT, PALETTE, PHYSICS, ROAD } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FINISH = 'finish';

const VIEW = { width: 1600, height: 900 };

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeInOut(t) {
  return t * t * (3 - 2 * t);
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, width: VIEW.width, height: VIEW.height };
  let frameCount = 0;

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    const width = Math.max(1, Math.round(window.innerWidth * ratio));
    const height = Math.max(1, Math.round(window.innerHeight * ratio));
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / VIEW.width, height / VIEW.height);
    view.x = (width - VIEW.width * view.scale) / 2;
    view.y = (height - VIEW.height * view.scale) / 2;
  }

  const fontCache = new Map();
  function font(size, weight) {
    const key = `${weight || ''}:${size}`;
    if (!fontCache.has(key)) fontCache.set(key, `${weight ? weight + ' ' : ''}${size}px ${FONT}`);
    return fontCache.get(key);
  }

  function text(value, x, y, size, color, align, weight) {
    context.font = font(size, weight);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.fillText(value, x, y);
  }

  function textStroke(value, x, y, size, fillColor, strokeColor, align, weight, lineWidth) {
    context.font = font(size, weight);
    context.textAlign = align || 'center';
    context.lineWidth = lineWidth || 4;
    context.strokeStyle = strokeColor;
    context.strokeText(value, x, y);
    context.fillStyle = fillColor;
    context.fillText(value, x, y);
  }

  // ---------------------------------------------------------------------------------------
  // Background: gradient sky, sun, layered mountain/city silhouette. Horizon shifts slightly
  // with the camera's current hill grade so hills feel like they pitch the world.
  // ---------------------------------------------------------------------------------------
  function drawSky(horizonY, cameraX) {
    const sky = context.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, PALETTE.skyTop);
    sky.addColorStop(0.55, PALETTE.skyMid);
    sky.addColorStop(1, PALETTE.skyBottom);
    context.fillStyle = sky;
    context.fillRect(0, 0, VIEW.width, horizonY);

    // Sun: layered glow + disc, slightly low on the horizon for that sunset look.
    const sunX = VIEW.width / 2 - cameraX * 0.05;
    const sunY = horizonY * 0.62;
    const sunR = horizonY * 0.3;
    const halo = context.createRadialGradient(sunX, sunY, sunR * 0.2, sunX, sunY, sunR * 2.2);
    halo.addColorStop(0, PALETTE.sunHalo);
    halo.addColorStop(1, 'rgba(255,122,60,0)');
    context.fillStyle = halo;
    context.beginPath();
    context.arc(sunX, sunY, sunR * 2.2, 0, Math.PI * 2);
    context.fill();

    const sunGrad = context.createLinearGradient(sunX, sunY - sunR, sunX, sunY + sunR);
    sunGrad.addColorStop(0, '#fff6c2');
    sunGrad.addColorStop(0.5, PALETTE.sun);
    sunGrad.addColorStop(1, '#ff6a5c');
    context.fillStyle = sunGrad;
    context.beginPath();
    context.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    context.fill();
    // Horizontal scanlines across the sun (retro synthwave look).
    context.fillStyle = PALETTE.skyBottom;
    for (let i = 0; i < 6; i += 1) {
      const ly = sunY - sunR + sunR * 0.34 + i * (sunR * 0.26);
      if (ly < sunY + sunR) context.fillRect(sunX - sunR, ly, sunR * 2, sunR * 0.09);
    }

    // City/mountain silhouettes, far then near, both drifting slowly with cameraX for parallax.
    drawSilhouette(horizonY, cameraX * 0.1, PALETTE.mountainFar, 0.42, 7, frameCount * 0.0003);
    drawSilhouette(horizonY, cameraX * 0.22, PALETTE.mountainNear, 0.22, 11, frameCount * 0.0003 + 31);
    drawCityGlow(horizonY, cameraX * 0.3);
  }

  function drawSilhouette(horizonY, offset, color, heightFrac, peaks, seedOffset) {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(-50, horizonY);
    const step = (VIEW.width + 100) / peaks;
    for (let i = 0; i <= peaks; i += 1) {
      const x = -50 + i * step - (offset % step);
      const n = Math.sin(i * 12.9898 + seedOffset) * 43758.5453;
      const frac = n - Math.floor(n);
      const h = horizonY * heightFrac * (0.5 + frac * 0.5);
      context.lineTo(x, horizonY - h);
    }
    context.lineTo(VIEW.width + 50, horizonY);
    context.closePath();
    context.fill();
  }

  function drawCityGlow(horizonY, offset) {
    // A thin strip of lit "windows" along the near silhouette for neon-city atmosphere.
    context.fillStyle = PALETTE.cityGlow;
    context.globalAlpha = 0.5;
    const count = 36;
    for (let i = 0; i < count; i += 1) {
      const n = Math.sin(i * 91.345) * 10000;
      const frac = n - Math.floor(n);
      if (frac > 0.6) continue;
      const x = ((i * 53 - offset) % (VIEW.width + 80)) - 40;
      const y = horizonY - horizonY * 0.08 - (frac * horizonY * 0.1);
      context.fillRect(x, y, 3, 6);
    }
    context.globalAlpha = 1;
  }

  // ---------------------------------------------------------------------------------------
  // Road projection: classic pseudo-3D segmented racer. Walk segments from the camera's
  // position forward, project each to screen space, and draw as a trapezoid strip.
  // ---------------------------------------------------------------------------------------
  // Standard pseudo-3D projection: `camera.y` is the hill height of the road under the camera,
  // and the camera's eye sits CAMERA.height above that road surface (not at road level), which
  // is what gives near segments a large downward screen offset and far segments a small one as
  // they converge toward the horizon. `dz` is kept in raw world units (no extra /100 divisor).
  function project(camera, segY, segX, segZ, width, height) {
    const dz = Math.max(segZ - camera.z, 1);
    const scale = CAMERA.depth / dz;
    const eyeY = camera.y + CAMERA.height;
    const screenX = width / 2 * (1 + scale * (segX - camera.x));
    const screenY = height / 2 * (1 - scale * (segY - eyeY));
    const screenW = scale * (ROAD.width / 2) * (width / 2);
    return { x: screenX, y: screenY, w: screenW, scale };
  }

  function drawRoad(track, camera, karts, decorSprites) {
    const width = VIEW.width;
    const height = VIEW.height;
    const baseSegment = Math.floor(camera.z / track.segmentLength);

    // Accumulate curve-driven horizontal drift as we step toward the camera (near segments
    // reflect the cumulative bend of everything between them and the camera).
    let accumX = 0;
    let accumDX = 0;

    const segments = [];
    for (let n = 0; n < CAMERA.drawDistance; n += 1) {
      const segIndex = baseSegment + n;
      const seg = track.segmentAt(segIndex * track.segmentLength);
      accumDX += seg.curve * 0.042;
      accumX += accumDX;
      segments.push({ seg, segIndex, accumX, y: seg.y });
    }

    for (let n = segments.length - 1; n >= 0; n -= 1) {
      const { seg, segIndex, accumX, y } = segments[n];
      const z1 = segIndex * track.segmentLength;
      const z2 = z1 + track.segmentLength;
      const p1 = project({ x: camera.x - accumX, y: camera.y, z: camera.z }, y, 0, z1, width, height);
      const p2 = project({ x: camera.x - accumX, y: camera.y, z: camera.z }, y, 0, z2, width, height);
      if (p2.y >= p1.y) continue; // behind camera / degenerate
      if (p1.y < 0) continue; // entirely above the top of the screen
      if (p2.y > height) continue; // entirely below the bottom of the screen (shouldn't normally happen)

      const stripIndex = segIndex;
      const isRumbleAlt = Math.floor(stripIndex / ROAD.rumbleLengthSegments) % 2 === 0;
      const grass = isRumbleAlt ? PALETTE.grassLight : PALETTE.grassDark;
      const rumble = isRumbleAlt ? PALETTE.rumbleLight : PALETTE.rumbleDark;
      const road = isRumbleAlt ? PALETTE.road : PALETTE.roadDark;

      // Grass band (full width).
      context.fillStyle = grass;
      context.fillRect(0, p2.y, width, Math.max(1, p1.y - p2.y));

      drawSegmentQuad(p1, p2, rumble, 1.18);
      drawSegmentQuad(p1, p2, road, 1.0);

      // Subtle specular sheen down the road center so the asphalt doesn't read as flat color.
      context.globalAlpha = 0.07;
      drawSegmentQuad(p1, p2, '#ffffff', 0.5);
      context.globalAlpha = 1;

      // Lane markings: two dashed lines at +-1/3 width, only on every other segment for the
      // classic dashed look, skipped on rumble-alternation boundaries for clarity.
      if (isRumbleAlt) {
        drawLaneLine(p1, p2, -0.33);
        drawLaneLine(p1, p2, 0.33);
      }

      // Boost pad glow strip across the road surface.
      if (seg.pad) {
        drawPadStripe(p1, p2);
      }

      // Roadside decoration (palm / neon pole), anchored at the road edge.
      if (seg.decoration) {
        decorSprites.push({ decoration: seg.decoration, p1, side: seg.decoration.side });
      }

    }
    return { baseSegment };
  }

  function drawSegmentQuad(p1, p2, color, widthMultiplier) {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(p1.x - p1.w * widthMultiplier, p1.y);
    context.lineTo(p1.x + p1.w * widthMultiplier, p1.y);
    context.lineTo(p2.x + p2.w * widthMultiplier, p2.y);
    context.lineTo(p2.x - p2.w * widthMultiplier, p2.y);
    context.closePath();
    context.fill();
  }

  function drawLaneLine(p1, p2, laneOffset) {
    const w1 = p1.w * 0.045;
    const w2 = p2.w * 0.045;
    const x1 = p1.x + laneOffset * p1.w * 2 * 0.5;
    const x2 = p2.x + laneOffset * p2.w * 2 * 0.5;
    context.fillStyle = PALETTE.laneMark;
    context.globalAlpha = 0.85;
    context.beginPath();
    context.moveTo(x1 - w1, p1.y);
    context.lineTo(x1 + w1, p1.y);
    context.lineTo(x2 + w2, p2.y);
    context.lineTo(x2 - w2, p2.y);
    context.closePath();
    context.fill();
    context.globalAlpha = 1;
  }

  function drawPadStripe(p1, p2) {
    context.fillStyle = PALETTE.accent2;
    context.globalAlpha = 0.5 + 0.2 * Math.sin(frameCount * 0.3);
    context.beginPath();
    context.moveTo(p1.x - p1.w * 0.7, p1.y);
    context.lineTo(p1.x + p1.w * 0.7, p1.y);
    context.lineTo(p2.x + p2.w * 0.7, p2.y);
    context.lineTo(p2.x - p2.w * 0.7, p2.y);
    context.closePath();
    context.fill();
    context.globalAlpha = 1;
  }

  function drawDecoration(sprite) {
    const { decoration, p1, side } = sprite;
    if (p1.scale < 0.02) return;
    const baseX = p1.x + side * (p1.w * 1.35 + p1.w * 0.4);
    const scale = p1.scale;
    const h = 220 * scale;
    const w = 120 * scale;
    if (decoration.kind === 'palm') {
      drawPalm(baseX, p1.y, w, h);
    } else {
      drawNeonPole(baseX, p1.y, w, h, decoration.variant);
    }
  }

  function drawPalm(x, groundY, w, h) {
    context.strokeStyle = '#2a1030';
    context.lineWidth = Math.max(1.5, w * 0.08);
    context.beginPath();
    context.moveTo(x, groundY);
    context.quadraticCurveTo(x + w * 0.12, groundY - h * 0.55, x + w * 0.05, groundY - h);
    context.stroke();
    const topX = x + w * 0.05;
    const topY = groundY - h;
    context.fillStyle = '#ff4fd8';
    context.globalAlpha = 0.9;
    for (let i = 0; i < 5; i += 1) {
      const angle = -Math.PI / 2 + (i - 2) * 0.5;
      context.beginPath();
      context.ellipse(
        topX + Math.cos(angle) * w * 0.5,
        topY + Math.sin(angle) * w * 0.3,
        w * 0.42,
        w * 0.14,
        angle,
        0,
        Math.PI * 2,
      );
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawNeonPole(x, groundY, w, h, variant) {
    const colors = ['#17e8c2', '#ff4fd8', '#ffd23b'];
    const color = colors[variant % colors.length];
    context.strokeStyle = color;
    context.lineWidth = Math.max(1.5, w * 0.1);
    context.shadowColor = color;
    context.shadowBlur = 12;
    context.beginPath();
    context.moveTo(x, groundY);
    context.lineTo(x, groundY - h);
    context.stroke();
    context.beginPath();
    context.arc(x, groundY - h, w * 0.16, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
    context.shadowBlur = 0;
  }

  // ---------------------------------------------------------------------------------------
  // Kart sprites: drawn as simple layered vector shapes (body, spoiler, wheels, helmet,
  // exhaust). Scale and screen position come from the same projection as the road so karts
  // sit correctly on it. The player's own kart is drawn separately, large, at a fixed screen
  // anchor (bottom-center) so it always reads clearly regardless of track geometry.
  // ---------------------------------------------------------------------------------------
  function drawKartSprite(cx, groundY, scale, kart, facingTilt, isPlayerAnchor) {
    const w = (isPlayerAnchor ? 340 : 170) * scale;
    const h = w * 0.62;
    const color = kart.isPlayer ? PALETTE.accent : kart.color;

    context.save();
    context.translate(cx, groundY - h * 0.42);
    context.rotate(facingTilt * 0.22);

    // Drift sparks (behind the kart, at the rear wheels).
    if (kart.driftSpark > 0.05) {
      context.globalAlpha = Math.min(1, kart.driftSpark);
      context.fillStyle = PALETTE.accent2;
      for (let i = 0; i < 4; i += 1) {
        const sx = -w * 0.46 + (i % 2) * w * 0.9;
        const sy = h * 0.28 + (i > 1 ? h * 0.08 : 0);
        context.beginPath();
        context.arc(sx + (Math.random() - 0.5) * 6, sy + (Math.random() - 0.5) * 6, 2.4 * scale + 1, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
    }

    // Exhaust flame when boosting.
    if (kart.boosting > 0 || kart.padBoost > 0) {
      const flameLen = h * (0.5 + 0.25 * Math.sin(frameCount * 0.8));
      const grad = context.createLinearGradient(0, h * 0.2, 0, h * 0.2 + flameLen);
      grad.addColorStop(0, '#fff6c2');
      grad.addColorStop(0.4, PALETTE.accent2);
      grad.addColorStop(1, 'rgba(255,59,107,0)');
      context.fillStyle = grad;
      for (const side of [-1, 1]) {
        context.beginPath();
        context.moveTo(side * w * 0.22, h * 0.18);
        context.lineTo(side * w * 0.3, h * 0.18 + flameLen);
        context.lineTo(side * w * 0.14, h * 0.18 + flameLen * 0.7);
        context.closePath();
        context.fill();
      }
    }

    // Wheels (rear pair wider/behind, drawn first so body overlaps them).
    context.fillStyle = '#17121f';
    const wheelW = w * 0.16;
    const wheelH = h * 0.34;
    context.fillRect(-w * 0.42, -h * 0.02, wheelW, wheelH);
    context.fillRect(w * 0.42 - wheelW, -h * 0.02, wheelW, wheelH);
    context.fillRect(-w * 0.34, -h * 0.28, wheelW * 0.8, wheelH * 0.8);
    context.fillRect(w * 0.34 - wheelW * 0.8, -h * 0.28, wheelW * 0.8, wheelH * 0.8);

    // Spoiler (rear wing).
    context.fillStyle = shade(color, -0.25);
    context.fillRect(-w * 0.3, -h * 0.5, w * 0.6, h * 0.08);
    context.fillRect(-w * 0.3, -h * 0.42, w * 0.06, h * 0.14);
    context.fillRect(w * 0.24, -h * 0.42, w * 0.06, h * 0.14);

    // Body: gradient-shaded rounded wedge.
    const bodyGrad = context.createLinearGradient(0, -h * 0.4, 0, h * 0.1);
    bodyGrad.addColorStop(0, shade(color, 0.25));
    bodyGrad.addColorStop(1, shade(color, -0.1));
    context.fillStyle = bodyGrad;
    roundedPolygon(context, [
      [-w * 0.46, h * 0.02],
      [-w * 0.4, -h * 0.18],
      [-w * 0.18, -h * 0.34],
      [w * 0.18, -h * 0.34],
      [w * 0.4, -h * 0.18],
      [w * 0.46, h * 0.02],
      [w * 0.3, h * 0.12],
      [-w * 0.3, h * 0.12],
    ], w * 0.05);

    // Cockpit + helmet (driver).
    context.fillStyle = '#120a1e';
    context.beginPath();
    context.ellipse(0, -h * 0.26, w * 0.14, h * 0.13, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = kart.isPlayer ? '#17e8c2' : '#f2e6ff';
    context.beginPath();
    context.arc(0, -h * 0.3, w * 0.09, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#120a1e';
    context.beginPath();
    context.ellipse(w * 0.02, -h * 0.31, w * 0.05, h * 0.045, 0, 0, Math.PI * 2);
    context.fill();

    // Front bumper highlight + headlight strip.
    context.fillStyle = shade(color, 0.4);
    context.fillRect(-w * 0.18, -h * 0.33, w * 0.36, h * 0.05);
    if (!isPlayerAnchor) {
      context.fillStyle = '#fff8d6';
      context.fillRect(-w * 0.3, -h * 0.08, w * 0.08, h * 0.05);
      context.fillRect(w * 0.22, -h * 0.08, w * 0.08, h * 0.05);
    }

    // Collision flash.
    if (kart.collideFlash > 0) {
      context.globalAlpha = kart.collideFlash;
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.ellipse(0, -h * 0.1, w * 0.5, h * 0.4, 0, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
    }

    context.restore();

    // Name tag above AI karts (small, only when reasonably large on screen).
    if (!kart.isPlayer && scale > 0.22) {
      text(kart.name, cx, groundY - h - 6, Math.max(9, 11 * Math.min(scale, 1.4)), kart.color, 'center', 'bold');
    }
  }

  function roundedPolygon(ctx, points, radius) {
    ctx.beginPath();
    const n = points.length;
    for (let i = 0; i < n; i += 1) {
      const p0 = points[i];
      const p1 = points[(i + 1) % n];
      if (i === 0) ctx.moveTo(lerp(p0[0], p1[0], 0.02), lerp(p0[1], p1[1], 0.02));
      ctx.lineTo(lerp(p0[0], p1[0], 0.98), lerp(p0[1], p1[1], 0.98));
      ctx.quadraticCurveTo(p1[0], p1[1], lerp(p1[0], points[(i + 2) % n][0], 0.02), lerp(p1[1], points[(i + 2) % n][1], 0.02));
    }
    ctx.closePath();
    ctx.fill();
  }

  function shade(hex, amount) {
    const c = hex.replace('#', '');
    const num = parseInt(c, 16);
    let r = (num >> 16) & 0xff;
    let g = (num >> 8) & 0xff;
    let b = num & 0xff;
    const adjust = (channel) => {
      const v = amount >= 0 ? channel + (255 - channel) * amount : channel + channel * amount;
      return Math.max(0, Math.min(255, Math.round(v)));
    };
    r = adjust(r);
    g = adjust(g);
    b = adjust(b);
    return `rgb(${r},${g},${b})`;
  }

  // ---------------------------------------------------------------------------------------
  // Scene: positions AI karts along the projected road (approximated by their lateral offset
  // and a simple distance->scale falloff) and always draws the player anchored at the bottom.
  // ---------------------------------------------------------------------------------------
  function drawScene(state) {
    const { track, karts, camera } = state;
    const width = VIEW.width;
    const height = VIEW.height;
    const horizonY = height * 0.42;

    drawSky(horizonY, camera.x);

    const decorSprites = [];
    drawRoad(track, camera, karts, decorSprites);
    for (const sprite of decorSprites) drawDecoration(sprite);

    // AI karts: approximate projection using their z distance from camera and lateral x.
    const player = karts.find((k) => k.isPlayer);
    const visible = karts
      .filter((k) => !k.isPlayer)
      .map((k) => {
        let dz = k.z - camera.z;
        // Wrap distance for karts that have lapped relative to camera, so they still render
        // sensibly near the camera instead of far down the track.
        const trackLen = track.trackLength;
        while (dz > trackLen / 2) dz -= trackLen;
        while (dz < -trackLen / 2) dz += trackLen;
        return { kart: k, dz };
      })
      .filter((v) => v.dz > -40 && v.dz < CAMERA.drawDistance * track.segmentLength)
      .sort((a, b) => b.dz - a.dz); // far first

    for (const { kart, dz } of visible) {
      // Inverse-distance falloff calibrated against the road's own near/far screen placement
      // (see project()): a kart ~1.5 segments ahead (dz~300) reads large and near the bottom,
      // one ~10 segments ahead (dz~2000) reads small near the horizon, and anything farther
      // fades to a distant dot rather than disappearing outright.
      const clampedDz = Math.max(dz, 40);
      const scale = 300 / clampedDz;
      if (scale < 0.01) continue;
      const screenX = width / 2 + (kart.x - camera.x) * width * 0.22 * Math.min(scale * 3, 1.6);
      const screenY = horizonY + (height - horizonY) * Math.min(scale * 0.9, 1);
      drawKartSprite(screenX, screenY, Math.min(scale, 1.3), kart, kart.tilt, false);
    }

    // Player kart: fixed large anchor near bottom-center, lateral offset nudges it slightly
    // and tilt leans it, but it never leaves the lower screen area.
    if (player) {
      const px = width / 2 + player.x * width * 0.16;
      const py = height * 0.92;
      drawKartSprite(px, py, 1, player, player.tilt, true);
    }

    frameCount += 1;
  }

  // ---------------------------------------------------------------------------------------
  // HUD: speedometer, lap/position, timer, boost meter, minimap/progress bar.
  // ---------------------------------------------------------------------------------------
  function ordinal(n) {
    const s = ['th', 'st', 'nd', 'rd'];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  function formatTime(seconds) {
    if (!isFinite(seconds) || seconds < 0) return '--:--.--';
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toFixed(2).padStart(5, '0')}`;
  }

  function drawHud(state) {
    const { player, position, lapDisplay, raceTime, bestLap, lastLap, track } = state;
    const width = VIEW.width;
    const height = VIEW.height;

    // Speedometer (bottom-left arc gauge).
    const cx = 130;
    const cy = height - 110;
    const r = 86;
    context.save();
    context.beginPath();
    context.arc(cx, cy, r, Math.PI * 0.72, Math.PI * 2.28);
    context.lineWidth = 14;
    context.strokeStyle = 'rgba(255,255,255,0.12)';
    context.stroke();
    const speedFrac = Math.min(1, player.speed / (PHYSICS.maxSpeed * PHYSICS.boostMultiplier));
    context.beginPath();
    context.arc(cx, cy, r, Math.PI * 0.72, Math.PI * 0.72 + speedFrac * Math.PI * 1.56);
    context.lineWidth = 14;
    context.strokeStyle = player.boosting > 0 ? PALETTE.accent2 : PALETTE.accent;
    context.shadowColor = context.strokeStyle;
    context.shadowBlur = 10;
    context.stroke();
    context.restore();
    const kmh = Math.round((player.speed / PHYSICS.maxSpeed) * 220);
    text(String(kmh), cx, cy + 10, 34, PALETTE.text, 'center', 'bold');
    text('km/h', cx, cy + 32, 13, PALETTE.textDim, 'center');

    // Boost meter under the speedometer.
    const bw = 170;
    const bx = cx - bw / 2;
    const by = cy + 56;
    context.fillStyle = 'rgba(255,255,255,0.12)';
    context.fillRect(bx, by, bw, 10);
    const meterFrac = player.boostMeter / PHYSICS.boostMeterMax;
    context.fillStyle = meterFrac >= 1 ? PALETTE.accent2 : PALETTE.accent;
    context.fillRect(bx, by, bw * meterFrac, 10);
    text(meterFrac >= 1 ? 'BOOST READY' : 'BOOST', cx, by + 26, 11, meterFrac >= 1 ? PALETTE.accent2 : PALETTE.textDim, 'center', 'bold');

    // Position + lap (top-right panel).
    const panelX = width - 230;
    context.fillStyle = PALETTE.panelBg;
    roundRect(panelX, 24, 206, 96, 10);
    context.fill();
    textStroke(ordinal(position), panelX + 103, 70, 40, PALETTE.accent2, '#1a0b2e', 'center', 'bold', 3);
    text(`LAP ${Math.min(lapDisplay, track.laps)} / ${track.laps}`, panelX + 103, 104, 16, PALETTE.text, 'center', 'bold');

    // Timer (top-left).
    context.fillStyle = PALETTE.panelBg;
    roundRect(24, 24, 230, 90, 10);
    context.fill();
    text('TIME', 40, 46, 12, PALETTE.textDim, 'left', 'bold');
    text(formatTime(raceTime), 40, 76, 26, PALETTE.text, 'left', 'bold');
    text(`BEST LAP ${formatTime(bestLap)}`, 40, 100, 12, PALETTE.accent, 'left');

    if (lastLap !== null) {
      context.globalAlpha = 0.9;
      text(`LAP ${formatTime(lastLap)}`, 40, 118, 12, PALETTE.accent2, 'left');
      context.globalAlpha = 1;
    }

    drawMinimap(state);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function drawMinimap(state) {
    const { track, karts, player } = state;
    const width = VIEW.width;
    const height = VIEW.height;
    const mapW = 220;
    const mapH = 14;
    const mx = width / 2 - mapW / 2;
    const my = height - 40;
    context.fillStyle = 'rgba(255,255,255,0.14)';
    roundRect(mx, my, mapW, mapH, 7);
    context.fill();

    const trackLen = track.trackLength * track.laps;
    for (const kart of karts) {
      // kart.z is already monotonic total distance (never wrapped/reset across laps), so it is
      // directly comparable and safe for karts that start behind the line with negative z.
      const progress = kart.z / trackLen;
      const px = mx + Math.max(0, Math.min(1, progress)) * mapW;
      context.fillStyle = kart.isPlayer ? PALETTE.accent : kart.color;
      context.beginPath();
      context.arc(px, my + mapH / 2, kart.isPlayer ? 6 : 4, 0, Math.PI * 2);
      context.fill();
    }
    text('PROGRESS', width / 2, my - 8, 11, PALETTE.textDim, 'center', 'bold');
  }

  // ---------------------------------------------------------------------------------------
  // Panels: title, countdown, pause, finish/standings.
  // ---------------------------------------------------------------------------------------
  function panelBackdrop() {
    context.fillStyle = 'rgba(10,4,20,0.55)';
    context.fillRect(0, 0, VIEW.width, VIEW.height);
  }

  function drawTitlePanel(state) {
    const width = VIEW.width;
    const height = VIEW.height;
    panelBackdrop();
    const titleY = height * 0.26;
    textStroke('NEON KART', width / 2, titleY, 108, PALETTE.accent2, '#2b0f54', 'center', 'bold', 8);
    textStroke('GRAND PRIX', width / 2, titleY + 92, 72, PALETTE.accent, '#2b0f54', 'center', 'bold', 7);

    text('ARROWS / WASD steer · SPACE / SHIFT boost · P pause · M mute', width / 2, titleY + 150, 18, PALETTE.textDim, 'center');

    // Kart grid preview: 8 small kart silhouettes in a staggered grid.
    const gridY = height * 0.62;
    const cols = 4;
    const spacingX = 170;
    const spacingY = 90;
    const startX = width / 2 - ((cols - 1) * spacingX) / 2;
    for (let i = 0; i < state.karts.length; i += 1) {
      const kart = state.karts[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = startX + col * spacingX;
      const y = gridY + row * spacingY;
      drawKartSprite(x, y, 0.55, kart, 0, false);
      if (kart.isPlayer) text('YOU', x, y + 42, 12, PALETTE.accent, 'center', 'bold');
    }

    const pulse = 0.6 + 0.4 * Math.sin(frameCount * 0.12);
    context.globalAlpha = pulse;
    text('PRESS ENTER OR CLICK TO START', width / 2, height - 60, 22, PALETTE.text, 'center', 'bold');
    context.globalAlpha = 1;
  }

  function drawCountdownPanel(secondsLeft) {
    const width = VIEW.width;
    const height = VIEW.height;
    const n = Math.ceil(secondsLeft);
    const label = n > 0 ? String(n) : 'GO!';
    const scale = 1 + (1 - (secondsLeft % 1)) * 0.4;
    context.save();
    context.translate(width / 2, height / 2);
    context.scale(scale, scale);
    textStroke(label, 0, 0, 140, n > 0 ? PALETTE.text : PALETTE.accent2, '#2b0f54', 'center', 'bold', 9);
    context.restore();
  }

  function drawPausePanel() {
    panelBackdrop();
    textStroke('PAUSED', VIEW.width / 2, VIEW.height / 2 - 10, 64, PALETTE.text, '#2b0f54', 'center', 'bold', 6);
    text('Press P to resume', VIEW.width / 2, VIEW.height / 2 + 40, 20, PALETTE.textDim, 'center');
  }

  function drawFinishPanel(state) {
    const width = VIEW.width;
    const height = VIEW.height;
    panelBackdrop();
    textStroke('RACE COMPLETE', width / 2, 110, 56, PALETTE.accent2, '#2b0f54', 'center', 'bold', 6);

    const standings = state.standings || [];
    const tableX = width / 2 - 360;
    const tableY = 160;
    const rowH = 48;
    text('POS', tableX, tableY, 14, PALETTE.textDim, 'left', 'bold');
    text('RACER', tableX + 90, tableY, 14, PALETTE.textDim, 'left', 'bold');
    text('TOTAL TIME', tableX + 520, tableY, 14, PALETTE.textDim, 'left', 'bold');
    text('BEST LAP', tableX + 660, tableY, 14, PALETTE.textDim, 'left', 'bold');

    standings.forEach((row, index) => {
      const y = tableY + 34 + index * rowH;
      const highlight = row.isPlayer;
      if (highlight) {
        context.fillStyle = 'rgba(23,232,194,0.14)';
        context.fillRect(tableX - 16, y - 28, 736, rowH - 6);
      }
      text(ordinal(row.position), tableX, y, 20, highlight ? PALETTE.accent : PALETTE.text, 'left', 'bold');
      context.fillStyle = highlight ? PALETTE.accent : row.color || PALETTE.text;
      context.beginPath();
      context.arc(tableX + 70, y - 6, 7, 0, Math.PI * 2);
      context.fill();
      text(row.name, tableX + 90, y, 20, highlight ? PALETTE.accent : PALETTE.text, 'left', highlight ? 'bold' : 'normal');
      text(formatTime(row.totalTime), tableX + 520, y, 18, PALETTE.text, 'left');
      text(formatTime(row.bestLap), tableX + 660, y, 18, PALETTE.textDim, 'left');
    });

    const pulse = 0.6 + 0.4 * Math.sin(frameCount * 0.12);
    context.globalAlpha = pulse;
    text('PRESS R OR ENTER TO RACE AGAIN', width / 2, height - 48, 20, PALETTE.text, 'center', 'bold');
    context.globalAlpha = 1;
  }

  /** Paint one full frame for the given world state and screen. */
  function draw(state, screen) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#0a0414';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    context.save();
    context.beginPath();
    context.rect(0, 0, VIEW.width, VIEW.height);
    context.clip();

    if (screen === SCREEN_TITLE) {
      drawScene(state);
      drawTitlePanel(state);
    } else if (screen === SCREEN_COUNTDOWN) {
      drawScene(state);
      drawHud(state);
      drawCountdownPanel(state.countdownSeconds);
    } else if (screen === SCREEN_PLAY) {
      drawScene(state);
      drawHud(state);
    } else if (screen === SCREEN_PAUSED) {
      drawScene(state);
      drawHud(state);
      drawPausePanel();
    } else if (screen === SCREEN_FINISH) {
      drawScene(state);
      drawFinishPanel(state);
    }

    context.restore();
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, VIEW };
}
