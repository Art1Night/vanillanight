/*
 * VanillaNight: До рассвета — отрисовка поля на Canvas.
 * Никаких внешних картинок: лес, звери и огонь рисуются кодом.
 */
(function (root) {
  'use strict';

  const E = root.DawnEngine;
  if (!E) throw new Error('DawnEngine не загружен');

  const W = E.COLS * E.TILE;
  const H = E.ROWS * E.TILE;
  const T = E.TILE;
  const TAU = Math.PI * 2;

  const TOOL_RGB = {
    torch: '251,191,36',
    wolf: '196,214,245',
    beacon: '103,232,249',
    wall: '214,165,107',
    spikes: '196,181,253',
    demolish: '251,113,133',
  };

  /* ------------------------------------------------------------------ */
  /*  Мелкие помощники                                                   */
  /* ------------------------------------------------------------------ */

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

  function rand(x, y, salt) {
    let h = Math.imul((x + 374761393) | 0, 668265263) ^ Math.imul((y + 1274126177) | 0, 2246822519) ^ Math.imul((salt + 7) | 0, 3266489917);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function keyOf(x, y) { return x + ',' + y; }
  function mapKind(map, x, y) {
    if (x === map.heart.x && y === map.heart.y) return 'heart';
    const k = keyOf(x, y);
    if (map.pathKeys.has(k)) return 'path';
    if (map.blockedKeys.has(k)) return 'blocked';
    return 'grass';
  }

  function rrPath(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y);
    g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r);
    g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r);
    g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  }
  function addRrPath(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y);
    g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r);
    g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r);
    g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  }
  function fillRR(g, x, y, w, h, r, fill) {
    rrPath(g, x, y, w, h, r);
    g.fillStyle = fill;
    g.fill();
  }
  function ellipse(g, x, y, rx, ry, fill, stroke, lw) {
    g.beginPath();
    g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, TAU);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 1.5; g.stroke(); }
  }
  function poly(g, pts, fill, stroke, lw) {
    g.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) g.moveTo(pts[i][0], pts[i][1]);
      else g.lineTo(pts[i][0], pts[i][1]);
    }
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 1.5; g.lineJoin = 'round'; g.stroke(); }
  }
  function line(g, x1, y1, x2, y2, stroke, lw) {
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.strokeStyle = stroke;
    g.lineWidth = lw || 2;
    g.lineCap = 'round';
    g.stroke();
  }

  /* ------------------------------------------------------------------ */
  /*  Террейн (кэшируется на карту)                                      */
  /* ------------------------------------------------------------------ */

  function drawPathStroke(g, lanes, color, width) {
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.strokeStyle = color;
    g.lineWidth = width;
    lanes.forEach(function (lane) {
      g.beginPath();
      lane.forEach(function (cell, i) {
        const cx = (cell.x + 0.5) * T;
        const cy = (cell.y + 0.5) * T;
        if (i === 0) g.moveTo(cx, cy);
        else g.lineTo(cx, cy);
      });
      g.stroke();
    });
  }

  function drawPine(g, cx, cy, seed) {
    const s = 0.9 + rand(seed, 3, 5) * 0.16;
    g.save();
    g.translate(cx, cy + 8);
    g.scale(s, s);
    ellipse(g, 3, 22, 26, 9, 'rgba(0,0,0,.38)');
    fillRR(g, -5, 6, 10, 22, 3, '#493224');
    fillRR(g, -5, 6, 4, 20, 2, 'rgba(255,214,160,.10)');
    const layers = [
      [14, -8, 30, '#11302b'],
      [-2, -24, 24, '#173d35'],
      [-16, -41, 18, '#1f4b40'],
    ];
    layers.forEach(function (L) {
      g.fillStyle = L[3];
      g.strokeStyle = L[3];
      g.lineWidth = 7;
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(-L[2], L[0]);
      g.lineTo(0, L[1]);
      g.lineTo(L[2], L[0]);
      g.closePath();
      g.fill();
      g.stroke();
      g.strokeStyle = 'rgba(173,227,198,.10)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, L[1] + 4);
      g.lineTo(-L[2] + 8, L[0] - 5);
      g.stroke();
    });
    g.restore();
  }

  function drawBoulder(g, cx, cy, seed) {
    const rot = (rand(seed, 5, 8) - 0.5) * 0.35;
    g.save();
    g.translate(cx, cy + 6);
    g.rotate(rot);
    ellipse(g, 4, 20, 28, 9, 'rgba(0,0,0,.36)');
    const pts = [[-25, 14], [-21, -4], [-7, -19], [13, -16], [26, 0], [21, 16], [-4, 22]];
    poly(g, pts, '#39455f', '#39455f', 6);
    poly(g, [[-17, -2], [-7, -14], [10, -12], [17, -1], [5, 6], [-10, 5]], '#4b5a78');
    g.strokeStyle = 'rgba(200,220,255,.16)';
    g.lineWidth = 2;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(-12, -6);
    g.lineTo(-4, -12);
    g.lineTo(7, -10);
    g.stroke();
    g.fillStyle = 'rgba(68,132,106,.32)';
    ellipse(g, -12, 10, 7, 3.4, g.fillStyle);
    ellipse(g, 12, 8, 5, 2.6, g.fillStyle);
    ellipse(g, 16, -6, 3, 2, 'rgba(160,180,215,.25)');
    g.restore();
  }

  function drawWater(g, map) {
    if (!map.waterKeys.size) return;
    const cells = [];
    let minX = W, minY = H, maxX = 0, maxY = 0;
    map.waterKeys.forEach(function (k) {
      const p = k.split(',');
      const x = Number(p[0]), y = Number(p[1]);
      cells.push({ x: x, y: y });
      minX = Math.min(minX, x * T);
      minY = Math.min(minY, y * T);
      maxX = Math.max(maxX, (x + 1) * T);
      maxY = Math.max(maxY, (y + 1) * T);
    });
    g.save();
    g.beginPath();
    cells.forEach(function (c) { addRrPath(g, c.x * T - 3, c.y * T - 3, T + 6, T + 6, 19); });
    const grad = g.createLinearGradient(0, minY, 0, maxY);
    grad.addColorStop(0, '#081a2d');
    grad.addColorStop(0.55, '#0c2b43');
    grad.addColorStop(1, '#123a56');
    g.fillStyle = grad;
    g.fill();
    g.clip();

    cells.forEach(function (c) {
      for (let i = 0; i < 2; i++) {
        if (rand(c.x, c.y, 90 + i) < 0.28) continue;
        const px = c.x * T + 16 + rand(c.x, c.y, 100 + i) * (T - 32);
        const py = c.y * T + 18 + rand(c.x, c.y, 110 + i) * (T - 36);
        g.strokeStyle = 'rgba(125,190,245,' + (0.10 + rand(c.x, c.y, 120 + i) * 0.12).toFixed(3) + ')';
        g.lineWidth = 1.8;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(px - 10, py);
        g.quadraticCurveTo(px - 3, py - 4, px + 4, py);
        g.quadraticCurveTo(px + 8, py + 2, px + 11, py);
        g.stroke();
      }
    });

    // Лунная дорожка
    const mx = (minX + maxX) / 2 + 8;
    const my = (minY + maxY) / 2;
    for (let i = 0; i < 3; i++) {
      g.strokeStyle = 'rgba(190,230,255,' + (0.25 - i * 0.07) + ')';
      g.lineWidth = 2;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(mx - 12 + i * 3, my - 10 + i * 8);
      g.quadraticCurveTo(mx, my - 13 + i * 8, mx + 12 - i * 2, my - 10 + i * 8);
      g.stroke();
    }

    if (cells.length >= 3) {
      const c = cells[cells.length - 1];
      const px = c.x * T + 27;
      const py = c.y * T + 34;
      ellipse(g, px, py, 11, 6.5, '#1c5046');
      ellipse(g, px - 2, py - 1.5, 6, 3, 'rgba(120,200,160,.22)');
      line(g, px + 8, py, px + 12, py + 3, '#1c5046', 3.5);
      ellipse(g, px + 2, py - 2, 2.4, 2.4, 'rgba(255,240,210,.75)');
    }
    g.restore();
  }

  function makeTerrain(map) {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#0c1a1c';
    g.fillRect(0, 0, W, H);

    const grassCols = ['#10231e', '#12271f', '#10241f', '#142a21'];
    for (let y = 0; y < E.ROWS; y++) {
      for (let x = 0; x < E.COLS; x++) {
        const kind = mapKind(map, x, y);
        if (kind === 'grass' || kind === 'blocked') {
          const h = rand(x, y, 1);
          g.fillStyle = grassCols[Math.floor(h * grassCols.length)];
          g.fillRect(x * T, y * T, T + 0.6, T + 0.6);
          if ((x * 7 + y * 11) % 3 === 0) {
            g.fillStyle = 'rgba(255,255,255,.013)';
            g.beginPath();
            g.arc(x * T + T / 2 + (rand(x, y, 4) - 0.5) * 20, y * T + T / 2 + (rand(x, y, 5) - 0.5) * 20, 32, 0, TAU);
            g.fill();
          }
          // Травинки
          for (let k = 0; k < 3; k++) {
            if (rand(x, y, 20 + k) < 0.62) {
              const px = x * T + 9 + rand(x, y, 30 + k) * (T - 20);
              const py = y * T + 12 + rand(x, y, 40 + k) * (T - 20);
              g.strokeStyle = rand(x, y, 50 + k) < 0.5 ? 'rgba(134,196,150,.20)' : 'rgba(103,165,135,.17)';
              g.lineWidth = 1.4;
              g.lineCap = 'round';
              g.beginPath();
              g.moveTo(px, py);
              g.lineTo(px - 2.4, py - 5);
              g.moveTo(px, py);
              g.lineTo(px + 2, py - 6.5);
              g.stroke();
            }
          }
          // Редкие цветы
          if (rand(x, y, 61) < 0.07) {
            const px = x * T + 16 + rand(x, y, 62) * (T - 32);
            const py = y * T + 16 + rand(x, y, 63) * (T - 32);
            const col = rand(x, y, 64) < 0.5 ? 'rgba(196,181,253,.55)' : 'rgba(253,230,138,.5)';
            g.fillStyle = col;
            for (let k = 0; k < 4; k++) {
              g.beginPath();
              g.arc(px + Math.cos(k * Math.PI / 2) * 2.2, py + Math.sin(k * Math.PI / 2) * 2.2, 1.5, 0, TAU);
              g.fill();
            }
            ellipse(g, px, py, 1.1, 1.1, 'rgba(255,255,255,.6)');
          }
          // Грибы
          if (rand(x, y, 70) < 0.045) {
            const px = x * T + 14 + rand(x, y, 71) * (T - 28);
            const py = y * T + 24 + rand(x, y, 72) * (T - 36);
            g.fillStyle = 'rgba(238,231,216,.38)';
            g.fillRect(px - 1, py, 2, 4);
            g.fillStyle = 'rgba(224,122,122,.55)';
            g.beginPath();
            g.arc(px, py, 3.4, Math.PI, 0);
            g.closePath();
            g.fill();
          }
        }
      }
    }

    // Тропа
    drawPathStroke(g, map.lanes, 'rgba(2,6,12,.5)', 67);
    drawPathStroke(g, map.lanes, '#2a2726', 60);
    drawPathStroke(g, map.lanes, '#40382f', 51);
    drawPathStroke(g, map.lanes, 'rgba(255,214,166,.045)', 31);

    // Камешки на тропе
    map.pathKeys.forEach(function (k) {
      const p = k.split(',');
      const x = Number(p[0]), y = Number(p[1]);
      if (x === map.heart.x && y === map.heart.y) return;
      const n = rand(x, y, 81) < 0.44 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        if (rand(x, y, 82 + i) < 0.2) continue;
        const px = (x + 0.5) * T + (rand(x, y, 83 + i) - 0.5) * 38;
        const py = (y + 0.5) * T + (rand(x, y, 84 + i) - 0.5) * 34;
        const rx = 2.2 + rand(x, y, 85 + i) * 3.8;
        const ry = rx * (0.55 + rand(x, y, 86 + i) * 0.25);
        ellipse(g, px + 1, py + 1.5, rx, ry, 'rgba(12,10,9,.35)');
        ellipse(g, px, py, rx, ry, rand(x, y, 87 + i) < 0.72 ? 'rgba(92,82,70,.7)' : 'rgba(123,111,93,.55)');
        g.strokeStyle = 'rgba(255,230,195,.16)';
        g.lineWidth = 1;
        g.beginPath();
        g.ellipse(px, py, rx, ry, 0, Math.PI * 1.05, Math.PI * 1.75);
        g.stroke();
      }
    });

    // Входы на тропу — стрелки
    map.lanes.forEach(function (lane) {
      const a = lane[0], b = lane[1];
      const cx = (a.x + 0.5) * T, cy = (a.y + 0.5) * T;
      const dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
      const px = -dy, py = dx;
      g.strokeStyle = 'rgba(238,241,255,.40)';
      g.lineWidth = 3.2;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      for (let k = 0; k < 2; k++) {
        const tipX = cx + dx * (4 - k * 12), tipY = cy + dy * (4 - k * 12);
        const backX = tipX - dx * 12, backY = tipY - dy * 12;
        g.beginPath();
        g.moveTo(backX + px * 8, backY + py * 8);
        g.lineTo(tipX, tipY);
        g.lineTo(backX - px * 8, backY - py * 8);
        g.stroke();
      }
    });

    drawWater(g, map);

    // Камни и деревья на закрытых клетках
    map.rockKeys.forEach(function (k) {
      const p = k.split(',');
      const x = Number(p[0]), y = Number(p[1]);
      const cx = (x + 0.5) * T, cy = (y + 0.5) * T;
      if (rand(x, y, 73) < 0.6) drawPine(g, cx, cy, x * 13 + y * 7);
      else drawBoulder(g, cx, cy, x * 5 + y * 11);
    });

    // Площадка костра
    const hx = (map.heart.x + 0.5) * T;
    const hy = (map.heart.y + 0.5) * T;
    ellipse(g, hx, hy + 10, 43, 30, 'rgba(4,8,14,.48)');
    g.save();
    g.setLineDash([6, 8]);
    g.strokeStyle = 'rgba(251,191,36,.20)';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(hx, hy + 8, 41, 31, 0, 0, TAU);
    g.stroke();
    g.restore();

    // Виньетка
    const vg = g.createRadialGradient(W / 2, H / 2, H * 0.34, W / 2, H / 2, W * 0.64);
    vg.addColorStop(0, 'rgba(2,5,12,0)');
    vg.addColorStop(1, 'rgba(2,5,12,.56)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);

    return c;
  }

  /* ------------------------------------------------------------------ */
  /*  Огонь, постройки, костёр                                           */
  /* ------------------------------------------------------------------ */

  function drawFlame(g, x, y, s, t, seed) {
    const sway = Math.sin(t * 7.1 + (seed || 0) * 1.3) * 2.6 * s;
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(x + 12 * s, y - 3 * s, x + 15 * s + sway, y - 19 * s, x + sway, y - 36 * s);
    g.bezierCurveTo(x - 8 * s + sway * 0.7, y - 25 * s, x - 17 * s, y - 11 * s, x, y);
    g.closePath();
    g.fillStyle = '#f97316';
    g.fill();
    g.beginPath();
    g.moveTo(x, y - 1 * s);
    g.bezierCurveTo(x + 7 * s, y - 5 * s, x + 9 * s + sway * 0.5, y - 17 * s, x + sway * 0.7, y - 27 * s);
    g.bezierCurveTo(x - 5 * s + sway * 0.5, y - 19 * s, x - 9 * s, y - 9 * s, x, y - 1 * s);
    g.closePath();
    g.fillStyle = '#fbbf24';
    g.fill();
    ellipse(g, x + sway * 0.2, y - 8 * s, 3.6 * s, 9 * s, '#fff3c4');
  }

  function drawCampfire(g, cx, cy, t) {
    ellipse(g, cx, cy + 20, 45, 19, 'rgba(0,0,0,.4)');
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + 0.2;
      const sx = cx + Math.cos(a) * 33;
      const sy = cy + 10 + Math.sin(a) * 18;
      ellipse(g, sx, sy, 8.5, 5.8, i % 2 ? '#4a5069' : '#3c425b');
      ellipse(g, sx - 2, sy - 2, 4, 2.2, 'rgba(180,195,230,.18)');
    }
    g.save();
    g.translate(cx, cy + 9);
    [-0.55, 0.55].forEach(function (a) {
      g.save();
      g.rotate(a);
      fillRR(g, -29, -4, 58, 8, 4, '#5b3c24');
      fillRR(g, -26, -3.5, 46, 3, 1.5, 'rgba(214,160,105,.35)');
      g.restore();
    });
    g.restore();
    drawFlame(g, cx - 15, cy + 8, 0.56, t * 1.15 + 1.4, 3);
    drawFlame(g, cx + 15, cy + 7, 0.62, t * 1.22 + 0.2, 7);
    drawFlame(g, cx, cy + 4, 1.16, t, 1);
    for (let i = 0; i < 5; i++) {
      const ph = ((t * 0.33 + i * 0.21) % 1 + 1) % 1;
      const sx = cx + Math.sin(t * 1.5 + i * 2.4) * 14 * (0.35 + ph);
      const sy = cy - 12 - ph * 50;
      ellipse(g, sx, sy, 1.8 * (1 - ph * 0.5), 1.8 * (1 - ph * 0.5), 'rgba(255,200,110,' + ((1 - ph) * 0.7).toFixed(3) + ')');
    }
  }

  function drawTorch(g, px, py, t, seed) {
    ellipse(g, px, py + 22, 16, 6, 'rgba(0,0,0,.38)');
    ellipse(g, px, py + 20, 13, 6, '#3b4058');
    ellipse(g, px, py + 18.5, 12, 5, '#4b5370');
    fillRR(g, px - 2.5, py - 4, 5, 25, 2, '#80603d');
    fillRR(g, px - 2.5, py - 4, 2, 23, 1, 'rgba(255,224,170,.22)');
    fillRR(g, px - 4, py + 6, 8, 3, 1.5, '#2f354b');
    const sway = Math.sin(t * 6.4 + seed * 1.7) * 1.5;
    drawFlame(g, px + sway * 0.5, py - 3, 0.56, t, seed);
    for (let i = 0; i < 2; i++) {
      const ph = ((t * 0.6 + i * 0.43 + seed * 0.17) % 1 + 1) % 1;
      ellipse(g, px + Math.sin(t * 2.3 + i * 2 + seed) * 7, py - 10 - ph * 22, 1.5 * (1 - ph * 0.6), 1.5 * (1 - ph * 0.6), 'rgba(255,198,100,' + ((1 - ph) * 0.6).toFixed(3) + ')');
    }
  }

  function drawWolf(g, px, py, t, seed) {
    const bob = Math.sin(t * 2.2 + seed * 1.3) * 1.1;
    g.save();
    g.translate(px, py + bob + 3);
    ellipse(g, 2, 20, 22, 7, 'rgba(0,0,0,.38)');
    // хвост
    g.strokeStyle = '#91a4c2';
    g.lineWidth = 8;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(15, 4);
    g.quadraticCurveTo(26, 1, 27, 12);
    g.quadraticCurveTo(25, 18, 18, 14);
    g.stroke();
    // туловище и грудь
    ellipse(g, 6, 4, 18, 14, '#a6b6d0');
    ellipse(g, 12, 7, 10, 10, '#93a5c2');
    ellipse(g, 0, 7, 13, 10, '#c3d0e4');
    // лапы
    fillRR(g, -6, 9, 7, 16, 3, '#b7c6dd');
    fillRR(g, 6, 9, 7, 16, 3, '#a5b5cf');
    ellipse(g, -2.5, 24, 5, 2.2, '#dbe5f3');
    ellipse(g, 9.5, 24, 5, 2.2, '#cfdbed');
    // уши
    poly(g, [[-22, -15], [-19, -30], [-10, -19]], '#b7c6dd');
    poly(g, [[-7, -19], [0, -31], [4, -15]], '#cbd8ea');
    poly(g, [[-19.3, -18], [-18.4, -25], [-14, -20]], 'rgba(251,191,36,.45)');
    poly(g, [[-3.5, -19], [-0.3, -26], [1, -17.5]], 'rgba(251,191,36,.4)');
    // голова
    ellipse(g, -11, -9, 13, 12, '#c4d1e5');
    ellipse(g, -22, -3, 9, 7, '#dbe4f0');
    ellipse(g, -29, -5, 3.2, 2.6, '#1a2238');
    ellipse(g, -15, -10, 2.5, 2.2, '#67e8f9');
    ellipse(g, -15.6, -10.5, 0.9, 0.9, '#f0feff');
    // ошейник
    g.strokeStyle = '#f59e0b';
    g.lineWidth = 3.2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-4, -1);
    g.quadraticCurveTo(0, 4, 5, 1);
    g.stroke();
    ellipse(g, 1, 4, 2.6, 2.6, '#fde68a');
    g.restore();
  }

  function drawBeacon(g, px, py, t, seed) {
    ellipse(g, px, py + 23, 22, 7, 'rgba(0,0,0,.38)');
    ellipse(g, px, py + 21, 19, 7, 'rgba(103,232,249,.10)');
    ellipse(g, px, py + 19, 18, 6, '#2e3a57');
    poly(g, [[px - 13, py + 19], [px - 8, py + 4], [px + 8, py + 4], [px + 13, py + 19]], '#394767');
    fillRR(g, px - 6, py - 9, 12, 18, 3, '#445577');
    fillRR(g, px - 6, py - 9, 4, 16, 2, 'rgba(190,230,255,.15)');
    const by = Math.sin(t * 2.2 + seed * 1.1) * 2.2 - 16;
    const glow = g.createRadialGradient(px, py + by, 0, px, py + by, 30);
    glow.addColorStop(0, 'rgba(103,232,249,.34)');
    glow.addColorStop(1, 'rgba(103,232,249,0)');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(px, py + by, 30, 0, TAU);
    g.fill();
    const top = py + by - 15;
    poly(g, [[px, top], [px + 11, py + by - 5], [px, py + by + 4], [px - 11, py + by - 5]], '#67e8f9');
    poly(g, [[px, top], [px + 4, py + by - 5], [px, py + by + 1], [px - 4, py + by - 5]], '#d5fbff');
    poly(g, [[px, py + by + 4], [px + 11, py + by - 5], [px + 4, py + by + 1]], 'rgba(37,99,235,.32)');
    g.strokeStyle = 'rgba(165,243,252,.55)';
    g.lineWidth = 1.6;
    g.lineCap = 'round';
    [[1, -1], [-1, -1]].forEach(function (d) {
      g.beginPath();
      g.moveTo(px + d[0] * 13, py + by + d[1] * 13);
      g.lineTo(px + d[0] * 19, py + by + d[1] * 19);
      g.stroke();
    });
  }

  function drawBar(g, cx, top, w, ratio) {
    const h = 4.5;
    fillRR(g, cx - w / 2, top, w, h, 2.2, 'rgba(4,8,18,.85)');
    const c = ratio > 0.55 ? '#7de08b' : ratio > 0.28 ? '#fbbf24' : '#fb7185';
    fillRR(g, cx - w / 2, top, Math.max(2.5, w * clamp(ratio, 0, 1)), h, 2.2, c);
  }

  function drawWall(g, px, py, hp, maxHp, t) {
    const ratio = maxHp > 0 ? clamp(hp / maxHp, 0, 1) : 1;
    ellipse(g, px, py + 24, 31, 8, 'rgba(0,0,0,.38)');
    const logs = [
      { x: -27, w: 13, top: -22, c: '#755637' },
      { x: -12, w: 14, top: -27, c: '#83613f' },
      { x: 4, w: 13, top: -24, c: '#705235' },
      { x: 18, w: 11, top: -20, c: '#7d5c3c' },
    ];
    logs.forEach(function (L) {
      const x = px + L.x;
      g.fillStyle = L.c;
      g.beginPath();
      g.moveTo(x, py + L.top - 8);
      g.lineTo(x + L.w, py + L.top + 2);
      g.lineTo(x + L.w, py + 24);
      g.lineTo(x, py + 24);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(255,214,160,.16)';
      g.fillRect(x + 1.5, py + L.top + 4, 2.2, 24 - L.top - 6);
      g.fillStyle = 'rgba(0,0,0,.22)';
      g.fillRect(x + L.w - 2.5, py + L.top + 5, 2.5, 24 - L.top - 7);
    });
    fillRR(g, px - 30, py + 4, 60, 6, 2, '#4f3b26');
    fillRR(g, px - 30, py + 4, 60, 2, 1, 'rgba(255,214,160,.14)');
    fillRR(g, px - 28, py - 13, 56, 5, 2, '#523d27');
    [-24, -9, 8, 22].forEach(function (nx) {
      ellipse(g, px + nx, py + 7, 1.6, 1.6, 'rgba(200,205,220,.4)');
    });
    if (ratio < 0.999) drawBar(g, px, py - 46, 54, ratio);
  }

  function drawSpikes(g, px, py, cd, total, ready, t) {
    ellipse(g, px, py + 4, 27, 20, 'rgba(6,10,20,.55)');
    g.save();
    g.translate(px, py + 2);
    g.rotate(Math.PI / 4);
    fillRR(g, -15.5, -15.5, 31, 31, 6, '#252d46');
    g.strokeStyle = 'rgba(167,139,250,.28)';
    g.lineWidth = 1.5;
    rrPath(g, -15.5, -15.5, 31, 31, 6);
    g.stroke();
    g.restore();
    ellipse(g, px, py + 2, 16, 12, 'rgba(167,139,250,.09)');
    for (let i = 0; i < 5; i++) {
      const ox = (i - 2) * 9.2;
      const h = ready ? 16 : 10;
      const baseY = py + 14;
      poly(g, [[px + ox - 4.3, baseY], [px + ox, baseY - h], [px + ox + 4.3, baseY]], ready ? (i % 2 ? '#fde68a' : '#fbbf24') : '#727a9c');
      if (ready) {
        g.strokeStyle = 'rgba(255,255,255,.35)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(px + ox - 1, baseY - 3);
        g.lineTo(px + ox, baseY - h + 3);
        g.stroke();
      }
    }
    if (!ready && total > 0) {
      g.fillStyle = 'rgba(4,8,16,.38)';
      g.beginPath();
      g.ellipse(px, py + 3, 26, 20, 0, 0, TAU);
      g.fill();
      const frac = clamp(cd / total, 0, 1);
      g.strokeStyle = 'rgba(251,191,36,.75)';
      g.lineWidth = 3;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(px, py + 2, 26, -Math.PI / 2, -Math.PI / 2 + (1 - frac) * TAU);
      g.stroke();
    } else if (ready && Math.sin(t * 3 + px * 0.07) > 0.94) {
      ellipse(g, px + 17, py - 10, 2.2, 2.2, 'rgba(255,245,200,.85)');
    }
  }

  function drawBuilding(g, b, run, t) {
    const px = (b.x + 0.5) * T;
    const py = (b.y + 0.5) * T;
    const seed = (b.id || 1) * 3.17;
    if (b.type === 'torch') drawTorch(g, px, py, t, seed);
    else if (b.type === 'wolf') drawWolf(g, px, py, t, seed);
    else if (b.type === 'beacon') drawBeacon(g, px, py, t, seed);
    else if (b.type === 'wall') {
      const st = E.statsFor(run, 'wall');
      drawWall(g, px, py, b.hp === undefined || b.hp === null ? st.hp : b.hp, st.hp, t);
    }
    if (b.stun > 0) {
      g.save();
      ellipse(g, px, py - 6, 25, 29, 'rgba(192,132,252,.16)');
      g.strokeStyle = 'rgba(232,121,249,.85)';
      g.lineWidth = 2;
      g.setLineDash([5, 5]);
      g.beginPath();
      g.arc(px, py, 29, 0, TAU);
      g.stroke();
      g.setLineDash([]);
      for (let k = 0; k < 3; k++) {
        const a = t * 3 + k * TAU / 3;
        ellipse(g, px + Math.cos(a) * 18, py - 4 + Math.sin(a) * 14, 2.2, 2.2, '#f0abfc');
      }
      g.restore();
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Враги                                                              */
  /* ------------------------------------------------------------------ */

  function drawZombie(g, px, py, t, e) {
    const bob = Math.sin(t * 7 + e.id * 1.3) * 1.6;
    g.save();
    g.translate(px, py + bob);
    ellipse(g, 0, 19, 16, 6, 'rgba(0,0,0,.4)');
    fillRR(g, -10, 8, 8, 14, 2, '#34456e');
    fillRR(g, 2, 8, 8, 14, 2, '#2d3c62');
    fillRR(g, -20, 0, 7, 15, 3, '#6fae63');
    fillRR(g, 13, 0, 7, 15, 3, '#6fae63');
    fillRR(g, -12, -4, 24, 19, 5, '#2d7d83');
    fillRR(g, -10, -3, 6, 12, 2, 'rgba(255,255,255,.08)');
    fillRR(g, -13, -27, 26, 24, 5, '#7cc66c');
    fillRR(g, -13, -27, 26, 7, 4, '#3c6643');
    g.fillStyle = '#0d1b12';
    g.fillRect(-8, -16, 5, 4);
    g.fillRect(3, -16, 5, 4);
    g.fillStyle = '#fcf3a8';
    g.fillRect(-7, -15, 2, 2);
    g.fillRect(4, -15, 2, 2);
    g.fillStyle = 'rgba(12,26,18,.65)';
    g.fillRect(-4, -7, 8, 2);
    g.restore();
  }

  function drawSkeleton(g, px, py, t, e) {
    const bob = Math.sin(t * 8 + e.id * 1.4) * 2.0;
    g.save();
    g.translate(px, py + bob);
    ellipse(g, 0, 18, 13, 5, 'rgba(0,0,0,.36)');
    fillRR(g, -7, 7, 4, 15, 2, '#bcc8da');
    fillRR(g, 3, 7, 4, 15, 2, '#bcc8da');
    fillRR(g, -7, 3, 14, 6, 2, '#cfd8e7');
    fillRR(g, -2, -5, 4, 10, 1.5, '#c6d0e2');
    for (let j = 0; j < 3; j++) fillRR(g, -9, -5 + j * 4, 18, 2.4, 1.2, '#dfe6f2');
    fillRR(g, -15, -1, 3, 14, 1.5, '#cdd6e6');
    fillRR(g, 12, -1, 3, 14, 1.5, '#cdd6e6');
    // лук
    g.strokeStyle = '#c69a5f';
    g.lineWidth = 2.2;
    g.beginPath();
    g.arc(18, 2, 10, -Math.PI * 0.45, Math.PI * 0.45);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.35)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(18 + Math.cos(-0.45 * Math.PI) * 10, 2 + Math.sin(-0.45 * Math.PI) * 10);
    g.lineTo(18 + Math.cos(0.45 * Math.PI) * 10, 2 + Math.sin(0.45 * Math.PI) * 10);
    g.stroke();
    // череп
    fillRR(g, -11, -26, 22, 20, 6, '#eef2fa');
    fillRR(g, -7, -8, 14, 4, 2, '#d5ddea');
    g.fillStyle = '#0d1424';
    g.fillRect(-7, -19, 4, 5);
    g.fillRect(3, -19, 4, 5);
    g.fillRect(-1, -13, 2, 3);
    g.fillStyle = '#9da9c2';
    for (let j = 0; j < 3; j++) g.fillRect(-4 + j * 3, -7, 1.3, 3);
    g.restore();
  }

  function drawCreeper(g, px, py, t, e) {
    const bob = Math.sin(t * 7 + e.id * 1.1) * 1.4;
    g.save();
    g.translate(px, py + bob);
    ellipse(g, 0, 19, 17, 6, 'rgba(0,0,0,.4)');
    fillRR(g, -12, 8, 9, 12, 2, '#3f9a4d');
    fillRR(g, 3, 8, 9, 12, 2, '#3f9a4d');
    fillRR(g, -12, -4, 24, 19, 4, '#54bd63');
    g.fillStyle = 'rgba(20,72,40,.25)';
    g.fillRect(-9, 0, 5, 5);
    g.fillRect(3, 6, 6, 4);
    g.fillRect(-2, 10, 4, 4);
    fillRR(g, -13, -29, 26, 25, 4, '#62cf70');
    g.fillStyle = 'rgba(22,80,44,.18)';
    g.fillRect(-12, -26, 7, 6);
    g.fillRect(5, -23, 6, 5);
    g.fillRect(-5, -10, 5, 5);
    g.fillStyle = '#07130c';
    g.fillRect(-9, -22, 6, 6);
    g.fillRect(3, -22, 6, 6);
    g.fillRect(-4, -16, 8, 8);
    g.fillRect(-8, -11, 4, 4);
    g.fillRect(4, -11, 4, 4);
    g.restore();
  }

  function drawWitch(g, px, py, t, e) {
    const bob = Math.sin(t * 4.6 + e.id) * 1.4;
    g.save();
    g.translate(px, py + bob);
    ellipse(g, 0, 20, 16, 5.5, 'rgba(0,0,0,.38)');
    poly(g, [[-15, 18], [-7, -5], [7, -5], [15, 18]], '#5b21b6');
    poly(g, [[-8, -5], [8, -5], [5, 11], [-5, 11]], '#7c3aed');
    fillRR(g, -17, 15, 34, 5, 2, 'rgba(14,8,30,.55)');
    g.strokeStyle = '#a3c76c';
    g.lineWidth = 3;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(8, 0);
    g.lineTo(16, 4);
    g.stroke();
    fillRR(g, 14, 4, 6, 8, 2, '#e879f9');
    fillRR(g, 15, -1, 4, 5, 1, 'rgba(240,171,252,.7)');
    ellipse(g, 0, -12, 9, 8, '#a3c76c');
    ellipse(g, -3.6, -13, 1.5, 2.1, '#14210c');
    ellipse(g, 3.6, -13, 1.5, 2.1, '#14210c');
    ellipse(g, 0, -9, 2.2, 2.8, '#7da84f');
    g.strokeStyle = 'rgba(20,33,12,.7)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(-3, -6.5);
    g.lineTo(3, -6.5);
    g.stroke();
    ellipse(g, 0, -21, 18, 4.5, '#2e1065');
    poly(g, [[-11, -22], [10, -22], [4, -45], [15, -40]], '#3b0764');
    fillRR(g, -11, -26, 21, 3.2, 1.5, '#fbbf24');
    ellipse(g, 9, -34, 1.6, 1.6, 'rgba(240,171,252,.8)');
    ellipse(g, -10, -30, 1.2, 1.2, 'rgba(240,171,252,.5)');
    g.restore();
  }

  function drawGhost(g, px, py, t, e) {
    const bob = Math.sin(t * 3.2 + e.id * 1.8) * 2.6;
    g.save();
    g.translate(px, py + bob);
    ellipse(g, 0, 27, 14, 4.5, 'rgba(0,0,0,.26)');
    const glow = g.createRadialGradient(0, -5, 2, 0, -5, 32);
    glow.addColorStop(0, 'rgba(196,181,253,.22)');
    glow.addColorStop(1, 'rgba(196,181,253,0)');
    g.fillStyle = glow;
    g.beginPath();
    g.arc(0, -5, 32, 0, TAU);
    g.fill();
    // ручки
    ellipse(g, -16, -2, 4.6, 3.4, 'rgba(196,181,253,.7)');
    ellipse(g, 16, -2, 4.6, 3.4, 'rgba(196,181,253,.7)');
    // тело с волнистым «хвостом»
    g.beginPath();
    g.moveTo(-14, -2);
    g.bezierCurveTo(-15, -17, -8, -27, 0, -27);
    g.bezierCurveTo(8, -27, 15, -17, 14, -2);
    g.bezierCurveTo(13, 7, 10, 9, 10, 18);
    g.bezierCurveTo(5, 15, 2, 12, -2, 19);
    g.bezierCurveTo(-5, 14, -9, 11, -12, 18);
    g.bezierCurveTo(-12, 10, -14, 6, -14, -2);
    g.closePath();
    g.fillStyle = 'rgba(196,181,253,.86)';
    g.fill();
    ellipse(g, -5, -15, 4.5, 7, 'rgba(240,238,255,.3)');
    ellipse(g, -5, -9, 3.3, 4.3, '#1b1d3a');
    ellipse(g, 5, -9, 3.3, 4.3, '#1b1d3a');
    ellipse(g, -5.6, -10.2, 1.2, 1.6, '#67e8f9');
    ellipse(g, 4.4, -10.2, 1.2, 1.6, '#67e8f9');
    ellipse(g, 0, -1, 2.2, 2.8, 'rgba(27,29,58,.55)');
    g.strokeStyle = 'rgba(196,181,253,.3)';
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-9, 20);
    g.quadraticCurveTo(-10, 26, -14, 25);
    g.stroke();
    g.restore();
  }

  function drawLanzri(g, px, py, t, e) {
    const bob = Math.sin(t * 2.8 + e.id) * 2;
    g.save();
    g.translate(px, py + 8 + bob);
    ellipse(g, 0, 22, 30, 11, 'rgba(0,0,0,.5)');
    const aura = g.createRadialGradient(0, -8, 4, 0, -8, 62);
    aura.addColorStop(0, 'rgba(96,165,250,.24)');
    aura.addColorStop(1, 'rgba(96,165,250,0)');
    g.fillStyle = aura;
    g.beginPath();
    g.arc(0, -8, 62, 0, TAU);
    g.fill();
    fillRR(g, -20, 12, 15, 20, 4, '#122f3a');
    fillRR(g, 5, 12, 15, 20, 4, '#102a34');
    poly(g, [[-26, 10], [-19, -18], [19, -18], [26, 10], [30, 28], [-30, 28]], '#1d4e5f');
    poly(g, [[-11, -18], [11, -18], [17, 27], [-17, 27]], '#2a6c7d');
    for (let i = 0; i < 3; i++) ellipse(g, 0, -8 + i * 10, 2, 2, '#fbbf24');
    fillRR(g, -35, -12, 15, 34, 6, '#1d4e5f');
    fillRR(g, 20, -12, 15, 34, 6, '#1d4e5f');
    ellipse(g, -28, 20, 5, 4, '#d9b99a');
    ellipse(g, 28, 20, 5, 4, '#d9b99a');
    // раскрытая книга
    g.save();
    g.translate(0, 3);
    poly(g, [[-17, 2], [0, -3], [0, 14], [-15, 17]], '#f4ecd0');
    poly(g, [[17, 2], [0, -3], [0, 14], [15, 17]], '#e7ddbd');
    line(g, 0, -3, 0, 14, 'rgba(70,55,34,.6)', 2);
    g.strokeStyle = 'rgba(90,70,40,.5)';
    g.lineWidth = 1.2;
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      g.moveTo(-13, 4 + k * 4);
      g.lineTo(-3, 2 + k * 4);
      g.moveTo(13, 4 + k * 4);
      g.lineTo(3, 2 + k * 4);
      g.stroke();
    }
    ellipse(g, 0, 6, 2.2, 2.2, 'rgba(96,165,250,.8)');
    g.restore();
    // голова и очки
    ellipse(g, 0, -35, 14, 14, '#d9b99a');
    g.strokeStyle = '#93c5fd';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(-5.5, -36, 4.5, 0, TAU);
    g.stroke();
    g.beginPath();
    g.arc(5.5, -36, 4.5, 0, TAU);
    g.stroke();
    line(g, -1, -36, 1, -36, '#93c5fd', 1.6);
    ellipse(g, -5.5, -36, 1.4, 2, '#0f172a');
    ellipse(g, 5.5, -36, 1.4, 2, '#0f172a');
    line(g, -4, -28, 4, -28, 'rgba(60,35,20,.6)', 1.5);
    // фуражка
    fillRR(g, -15, -55, 30, 11, 4, '#123846');
    ellipse(g, 0, -55, 19, 5, '#0d2b36');
    fillRR(g, -13, -46, 26, 4, 2, '#0a2029');
    fillRR(g, -5, -53, 10, 4, 1.2, '#fbbf24');
    for (let i = 0; i < 3; i++) {
      const a = t * 1.4 + i * 2.1;
      ellipse(g, Math.cos(a) * 26, -13 + Math.sin(a * 1.3) * 10, 3.4, 2.4, 'rgba(244,236,208,.55)');
    }
    if (e.enraged) ellipse(g, 0, -20, 36, 42, 'rgba(96,165,250,.10)');
    g.restore();
  }

  function drawBoss(g, px, py, t, e) {
    const bob = Math.sin(t * 3.2 + e.id) * 2.2;
    g.save();
    g.translate(px, py + 6 + bob);
    ellipse(g, 0, 22, 30, 11, 'rgba(0,0,0,.5)');
    const aura = g.createRadialGradient(0, -8, 4, 0, -8, 60);
    aura.addColorStop(0, 'rgba(251,113,133,.24)');
    aura.addColorStop(1, 'rgba(251,113,133,0)');
    g.fillStyle = aura;
    g.beginPath();
    g.arc(0, -8, 60, 0, TAU);
    g.fill();
    // рога
    poly(g, [[-17, -42], [-35, -56], [-21, -30]], '#26132d');
    poly(g, [[17, -42], [35, -56], [21, -30]], '#26132d');
    // ноги
    fillRR(g, -20, 10, 16, 22, 4, '#2b1530');
    fillRR(g, 4, 10, 16, 22, 4, '#241128');
    // руки
    fillRR(g, -36, -12, 16, 32, 6, '#4a1d42');
    fillRR(g, 20, -12, 16, 32, 6, '#4a1d42');
    // торс
    fillRR(g, -24, -18, 48, 36, 10, '#4d1e45');
    fillRR(g, -19, -14, 38, 12, 5, 'rgba(255,255,255,.06)');
    ellipse(g, -24, -15, 14, 10, '#6e2a55');
    ellipse(g, 24, -15, 14, 10, '#6e2a55');
    // сердце-самоцвет
    g.save();
    g.translate(0, -1);
    g.rotate(Math.PI / 4);
    fillRR(g, -6, -6, 12, 12, 2, '#fb7185');
    g.restore();
    ellipse(g, 0, -1, 3, 3, '#ffe4e6');
    // голова
    fillRR(g, -17, -50, 34, 30, 7, '#5a2952');
    fillRR(g, -17, -50, 34, 9, 5, '#32172f');
    g.fillStyle = '#ff4d6d';
    g.fillRect(-10, -38, 7, 5);
    g.fillRect(3, -38, 7, 5);
    g.fillStyle = '#fff0f3';
    g.fillRect(-9, -37, 2, 2);
    g.fillRect(4, -37, 2, 2);
    g.strokeStyle = 'rgba(10,4,14,.7)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-12, -40);
    g.lineTo(-3, -37);
    g.moveTo(12, -40);
    g.lineTo(3, -37);
    g.stroke();
    g.fillStyle = '#160818';
    g.fillRect(-7, -26, 14, 3);
    g.restore();
  }

  function drawEnemy(g, e, run, t) {
    const px = e.x * T;
    const py = e.y * T;
    if (e.type === 'boss' || e.type === 'lanzri') {
      if (e.type === 'boss') drawBoss(g, px, py, t, e);
      else drawLanzri(g, px, py, t, e);
      if (e.hitT > 0) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        ellipse(g, px, py - 22, 34, 48, 'rgba(255,255,255,' + Math.min(0.45, e.hitT * 3).toFixed(3) + ')');
        g.restore();
      }
      return;
    }
    if (e.type === 'zombie') drawZombie(g, px, py, t, e);
    else if (e.type === 'skeleton') drawSkeleton(g, px, py, t, e);
    else if (e.type === 'creeper') drawCreeper(g, px, py, t, e);
    else if (e.type === 'ghost') drawGhost(g, px, py, t, e);
    else if (e.type === 'witch') drawWitch(g, px, py, t, e);
    if (e.hitT > 0) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      ellipse(g, px, py - 8, 16, 20, 'rgba(255,255,255,' + Math.min(0.6, e.hitT * 5).toFixed(3) + ')');
      g.restore();
    }
    if (e.hp < e.maxHp) drawBar(g, px, py - (e.type === 'ghost' ? 48 : e.type === 'witch' ? 54 : e.type === 'creeper' ? 44 : 42), 30, e.hp / e.maxHp);
    if (e.slowT > 0) {
      ellipse(g, px + 16, py - 20, 2.4, 2.4, 'rgba(165,243,252,.8)');
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Свет и атмосфера                                                   */
  /* ------------------------------------------------------------------ */

  function radialGlow(g, x, y, r, rgb, alpha) {
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(' + rgb + ',' + alpha.toFixed(3) + ')');
    grd.addColorStop(0.5, 'rgba(' + rgb + ',' + (alpha * 0.43).toFixed(3) + ')');
    grd.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }

  function drawLighting(g, lctx, run, map, t, lightMix) {
    const phase = run.phase;
    let darkTarget = 0.10;
    if (phase === 'night' || phase === 'defeat') darkTarget = phase === 'defeat' ? 0.5 : 0.4;
    else if (phase === 'reward') darkTarget = 0.26;
    else if (phase === 'victory') darkTarget = 0.06;
    const dark = lerp(0.10, darkTarget, clamp(lightMix + (phase === 'day' || phase === 'victory' ? 0.3 : 0), 0, 1)) * (phase === 'defeat' ? 1.15 : 1);

    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, W, H);
    lctx.fillStyle = 'rgba(2,5,16,' + Math.min(0.62, dark).toFixed(3) + ')';
    lctx.fillRect(0, 0, W, H);
    lctx.globalCompositeOperation = 'destination-out';

    function cut(x, y, r, strength) {
      if (r <= 0) return;
      const grd = lctx.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(0,0,0,' + strength + ')');
      grd.addColorStop(0.55, 'rgba(0,0,0,' + (strength * 0.68).toFixed(3) + ')');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = grd;
      lctx.beginPath();
      lctx.arc(x, y, r, 0, TAU);
      lctx.fill();
    }

    const hx = (map.heart.x + 0.5) * T;
    const hy = (map.heart.y + 0.5) * T;
    cut(hx, hy, T * 3.4 * (0.76 + 0.24 * lightMix), 0.95);

    run.buildings.forEach(function (b) {
      const x = (b.x + 0.5) * T;
      const y = (b.y + 0.5) * T;
      if (b.type === 'torch') cut(x, y, E.statsFor(run, 'torch').range * T * 1.04, 0.9);
      else if (b.type === 'beacon') cut(x, y, T * 1.55, 0.56);
      else if (b.type === 'wolf') cut(x, y, T * 1.0, 0.34);
    });

    g.drawImage(lightCanvasRef, 0, 0);

    g.save();
    g.globalCompositeOperation = 'lighter';
    const glowA = 0.35 + 0.65 * lightMix;
    radialGlow(g, hx, hy, T * 3.0, '255,148,62', 0.26 * glowA);
    run.buildings.forEach(function (b) {
      if (b.type === 'torch') {
        radialGlow(g, (b.x + 0.5) * T, (b.y + 0.5) * T, T * 1.45, '255,163,76', 0.24 * glowA);
      } else if (b.type === 'beacon') {
        radialGlow(g, (b.x + 0.5) * T, (b.y + 0.5) * T, T * 0.95, '103,232,249', 0.16 * glowA);
      }
    });

    // Светлячки
    if (lightMix > 0.35) {
      for (let i = 0; i < 8; i++) {
        const bx = rand(i, 3, 201) * W;
        const by = rand(i, 7, 202) * H;
        const fx = bx + Math.sin(t * 0.33 + i * 1.7) * 55;
        const fy = by + Math.cos(t * 0.27 + i * 2.1) * 36;
        const a = (0.25 + 0.3 * (0.5 + 0.5 * Math.sin(t * 1.9 + i))) * lightMix;
        radialGlow(g, fx, fy, 13, '214,245,140', a * 0.4);
        ellipse(g, fx, fy, 1.8, 1.8, 'rgba(235,255,175,' + (a + 0.15).toFixed(3) + ')');
      }
    }
    g.restore();
  }

  // Ссылка на canvas света задаётся в create(); объявлена здесь для drawLighting.
  let lightCanvasRef = null;

  /* ------------------------------------------------------------------ */
  /*  Эффекты                                                            */
  /* ------------------------------------------------------------------ */

  function drawFx(g, run, t) {
    const fx = run.fx;
    if (!fx || !fx.length) return;

    g.save();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < fx.length; i++) {
      const f = fx[i];
      if (f.kind === 'text') continue;
      const k = clamp(f.ttl / f.life, 0, 1);
      const progress = 1 - k;
      if (f.kind === 'spark') {
        g.fillStyle = 'rgba(' + f.color + ',' + clamp(k * 1.35, 0, 1).toFixed(3) + ')';
        g.beginPath();
        g.arc(f.x * T, f.y * T, Math.max(0.4, f.size * (0.55 + 0.45 * k)), 0, TAU);
        g.fill();
      } else if (f.kind === 'pulse') {
        const radius = (f.r0 + (f.r1 - f.r0) * easeOutCubic(progress)) * T;
        g.strokeStyle = 'rgba(' + f.color + ',' + (0.9 * k).toFixed(3) + ')';
        g.lineWidth = Math.max(0.8, (f.width || 2.2) * (0.45 + 0.55 * k));
        g.beginPath();
        g.arc(f.x * T, f.y * T, radius, 0, TAU);
        g.stroke();
      } else if (f.kind === 'hit') {
        const radius = f.r * T * (1 - 0.3 * progress);
        g.strokeStyle = 'rgba(' + f.color + ',' + k.toFixed(3) + ')';
        g.lineWidth = 2.8;
        g.beginPath();
        g.arc(f.x * T, f.y * T, radius, 0, TAU);
        g.stroke();
      } else if (f.kind === 'beam') {
        const x1 = f.x1 * T, y1 = f.y1 * T, x2 = f.x2 * T, y2 = f.y2 * T;
        g.lineCap = 'round';
        g.strokeStyle = 'rgba(' + f.color + ',' + (0.26 * k).toFixed(3) + ')';
        g.lineWidth = (f.width || 5) * 2.8;
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
        g.stroke();
        g.strokeStyle = 'rgba(' + f.color + ',' + (0.95 * k).toFixed(3) + ')';
        g.lineWidth = Math.max(1.2, (f.width || 5) * (0.35 + 0.65 * k));
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
        g.stroke();
        g.strokeStyle = 'rgba(255,255,255,' + (0.9 * k).toFixed(3) + ')';
        g.lineWidth = Math.max(1, (f.width || 5) * 0.42 * k);
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
        g.stroke();
        ellipse(g, x2, y2, 9 * k + 2, 9 * k + 2, 'rgba(' + f.color + ',' + (0.6 * k).toFixed(3) + ')');
      }
    }
    g.restore();

    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i < fx.length; i++) {
      const f = fx[i];
      if (f.kind !== 'text') continue;
      const k = clamp(f.ttl / f.life, 0, 1);
      g.globalAlpha = k < 0.35 ? k / 0.35 : 1;
      g.font = '700 ' + f.size + 'px Inter, "Segoe UI", sans-serif';
      g.lineJoin = 'round';
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(4,7,15,.8)';
      g.strokeText(f.text, f.x * T, f.y * T);
      g.fillStyle = f.color;
      g.fillText(f.text, f.x * T, f.y * T);
    }
    g.restore();
  }

  /* ------------------------------------------------------------------ */
  /*  Подсказки над полем                                                */
  /* ------------------------------------------------------------------ */

  function cellCorners(g, x, y, rgb, alpha) {
    const pad = 8, len = 9;
    const x0 = x * T + pad, y0 = y * T + pad, x1 = (x + 1) * T - pad, y1 = (y + 1) * T - pad;
    g.strokeStyle = 'rgba(' + rgb + ',' + alpha.toFixed(3) + ')';
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(x0, y0 + len);
    g.lineTo(x0, y0);
    g.lineTo(x0 + len, y0);
    g.moveTo(x1, y1 - len);
    g.lineTo(x1, y1);
    g.lineTo(x1 - len, y1);
    g.stroke();
  }

  function drawGhostBuilding(g, tool, cx, cy, run, t) {
    if (tool === 'spikes') {
      drawSpikes(g, cx, cy, 0, E.statsFor(run, 'spikes').cooldown, true, t);
    } else if (tool === 'wall') {
      drawWall(g, cx, cy, E.statsFor(run, 'wall').hp, E.statsFor(run, 'wall').hp, t);
    } else if (tool === 'torch') drawTorch(g, cx, cy, t, 6);
    else if (tool === 'wolf') drawWolf(g, cx, cy, t, 6);
    else if (tool === 'beacon') drawBeacon(g, cx, cy, t, 6);
  }

  function drawPlacementOverlay(g, run, view, map, t) {
    if (!view.interactive || !view.tool) return;
    const tool = view.tool;
    const hover = view.hover;
    const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);

    if (tool === 'demolish') {
      const rgb = TOOL_RGB.demolish;
      run.buildings.forEach(function (b) {
        cellCorners(g, b.x, b.y, rgb, 0.55 + 0.2 * pulse);
      });
      if (hover) {
        const b = run.buildings.find(function (q) { return q.x === hover.x && q.y === hover.y; });
        if (b) {
          const cx = (b.x + 0.5) * T, cy = (b.y + 0.5) * T;
          fillRR(g, b.x * T + 4, b.y * T + 4, T - 8, T - 8, 10, 'rgba(251,113,133,.13)');
          rrPath(g, b.x * T + 4, b.y * T + 4, T - 8, T - 8, 10);
          g.strokeStyle = 'rgba(251,113,133,.7)';
          g.lineWidth = 2;
          g.stroke();
          const refund = Math.max(1, Math.floor(E.costOf(run, b.type) / 2));
          const text = '+' + refund + ' ✦';
          g.font = '700 14px Inter, "Segoe UI", sans-serif';
          const w = g.measureText(text).width + 22;
          const lx = clamp(cx - w / 2, 4, W - w - 4);
          const ly = Math.max(6, cy - 58);
          fillRR(g, lx, ly, w, 28, 9, 'rgba(8,12,26,.92)');
          rrPath(g, lx, ly, w, 28, 9);
          g.strokeStyle = 'rgba(251,191,36,.45)';
          g.lineWidth = 1.5;
          g.stroke();
          g.fillStyle = '#fde68a';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(text, lx + w / 2, ly + 14.5);
        }
      }
      return;
    }

    const rgb = TOOL_RGB[tool];
    const def = E.BUILDINGS[tool];
    if (!def) return;

    // Подсветка всех подходящих клеток
    const a = 0.24 + 0.16 * pulse;
    for (let y = 0; y < E.ROWS; y++) {
      for (let x = 0; x < E.COLS; x++) {
        if (E.canPlace(run, tool, x, y).ok) cellCorners(g, x, y, rgb, a);
      }
    }

    if (!hover) return;
    const hx = hover.x, hy = hover.y;
    const cx = (hx + 0.5) * T, cy = (hy + 0.5) * T;
    const res = E.canPlace(run, tool, hx, hy);
    if (res.ok) {
      fillRR(g, hx * T + 4, hy * T + 4, T - 8, T - 8, 10, 'rgba(143,240,176,.10)');
      rrPath(g, hx * T + 4, hy * T + 4, T - 8, T - 8, 10);
      g.strokeStyle = 'rgba(143,240,176,.85)';
      g.lineWidth = 2;
      g.stroke();

      let rangePx = 0;
      if (tool === 'torch' || tool === 'wolf' || tool === 'beacon') rangePx = E.statsFor(run, tool).range * T;
      else if (tool === 'spikes') rangePx = 0.62 * T;
      if (rangePx > 0) {
        g.save();
        g.beginPath();
        g.arc(cx, cy, rangePx, 0, TAU);
        g.fillStyle = 'rgba(' + rgb + ',.055)';
        g.fill();
        g.setLineDash([7, 7]);
        g.strokeStyle = 'rgba(' + rgb + ',.62)';
        g.lineWidth = 1.7;
        g.stroke();
        g.restore();
      }
      g.save();
      g.globalAlpha = 0.74;
      drawGhostBuilding(g, tool, cx, cy, run, t);
      g.restore();
    } else {
      fillRR(g, hx * T + 4, hy * T + 4, T - 8, T - 8, 10, 'rgba(251,113,133,.13)');
      rrPath(g, hx * T + 4, hy * T + 4, T - 8, T - 8, 10);
      g.strokeStyle = 'rgba(251,113,133,.7)';
      g.lineWidth = 2;
      g.stroke();
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Сборка кадра                                                       */
  /* ------------------------------------------------------------------ */

  function createRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    const terrainCache = new Map();
    const lightCanvas = document.createElement('canvas');
    lightCanvas.width = W;
    lightCanvas.height = H;
    const lctx = lightCanvas.getContext('2d');
    lightCanvasRef = lightCanvas;

    function terrainFor(map) {
      let c = terrainCache.get(map.id);
      if (!c) {
        c = makeTerrain(map);
        terrainCache.set(map.id, c);
      }
      return c;
    }

    function draw(run, view) {
      const t = view.time;
      const map = E.getMap(run);
      const shake = view.shake || 0;
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      if (shake > 0.12) {
        ctx.translate(Math.sin(t * 74) * shake, Math.cos(t * 61) * shake * 0.72);
      }

      ctx.drawImage(terrainFor(map), 0, 0);
      drawLighting(ctx, lctx, run, map, t, view.lightMix);

      // Ловушки лежат на земле под всеми
      run.buildings.forEach(function (b) {
        if (b.type !== 'spikes') return;
        const px = (b.x + 0.5) * T, py = (b.y + 0.5) * T;
        const total = E.statsFor(run, 'spikes').cooldown;
        drawSpikes(ctx, px, py, b.cd || 0, total, (b.cd || 0) <= 0, t);
      });

      // Сортируем по «глубине», чтобы фигурки перекрывались естественно
      const items = [];
      run.buildings.forEach(function (b) {
        if (b.type === 'spikes') return;
        items.push({
          sort: b.y + 0.58 - (b.type === 'wall' ? 0.16 : 0),
          draw: function () { drawBuilding(ctx, b, run, t); },
        });
      });
      const hx = (map.heart.x + 0.5) * T;
      const hy = (map.heart.y + 0.5) * T;
      items.push({ sort: map.heart.y + 0.78, draw: function () { drawCampfire(ctx, hx, hy, t); } });
      run.enemies.forEach(function (e) {
        items.push({
          sort: e.y + (e.type === 'boss' ? 0.24 : 0.12),
          draw: function () { drawEnemy(ctx, e, run, t); },
        });
      });
      items.sort(function (a, b) { return a.sort - b.sort; });
      for (let i = 0; i < items.length; i++) items[i].draw();

      drawFx(ctx, run, t);
      drawPlacementOverlay(ctx, run, view, map, t);

      ctx.restore();
    }

    return { draw: draw, terrainFor: terrainFor, width: W, height: H };
  }

  root.DawnRender = {
    create: createRenderer,
    WIDTH: W,
    HEIGHT: H,
    TILE: T,
  };
})(window);
