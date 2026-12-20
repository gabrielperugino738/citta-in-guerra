(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./shared.js'));
  else root.MapGen = factory(root.Shared);
})(this, function (Shared) {
'use strict';
const { SOLID } = Shared;
// Generatore di città in guerra: strade, isolati con edifici (intatti o in rovina),
// piazze, terreni vaghi, barricate, auto bruciate, crateri e macerie.

const W = 64, H = 48;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function build(seed, force) {
  const rng = mulberry32(seed);
  const R = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const P = (p) => rng() < p;
  const t = new Uint8Array(W * H).fill(1);
  const get = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 3 : t[y * W + x];
  const set = (x, y, v) => { if (x > 0 && y > 0 && x < W - 1 && y < H - 1) t[y * W + x] = v; };

  // ---- strade ----
  const vxs = [], hys = [];
  for (let x = R(8, 12); x + 3 < W - 6; x += 3 + R(10, 15)) vxs.push(x);
  for (let y = R(7, 10); y + 3 < H - 6; y += 3 + R(9, 12)) hys.push(y);
  const isV = new Uint8Array(W), isH = new Uint8Array(H);
  vxs.forEach(x => { for (let i = 0; i < 3; i++) isV[x + i] = 1; });
  hys.forEach(y => { for (let i = 0; i < 3; i++) isH[y + i] = 1; });
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (isV[x] || isH[y]) t[y * W + x] = 0;
  vxs.forEach(x => { for (let y = 1; y < H - 1; y++) if (!isH[y] && y % 4 < 2) set(x + 1, y, 10); });
  hys.forEach(y => { for (let x = 1; x < W - 1; x++) if (!isV[x] && x % 4 < 2) set(x, y + 1, 9); });

  // ---- helper ----
  const crater = (cx, cy) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (Math.abs(dx) + Math.abs(dy) <= 1 || P(0.5)) {
        const v = get(cx + dx, cy + dy);
        if (v === 0 || v === 1 || v === 9 || v === 10) set(cx + dx, cy + dy, 7);
      }
    }
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function building(x, y, w, h, ruin) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, 2);
    const per = [];
    for (let i = 0; i < w; i++) per.push([x + i, y], [x + i, y + h - 1]);
    for (let j = 1; j < h - 1; j++) per.push([x, y + j], [x + w - 1, y + j]);
    per.forEach(([a, b]) => set(a, b, 3));
    // porte
    const nd = R(2, 4);
    for (let k = 0; k < nd; k++) {
      const side = R(0, 3);
      let dx, dy, ex = 0, ey = 0;
      if (side === 0) { dx = x + R(1, w - 2); dy = y; ex = 1; }
      else if (side === 1) { dx = x + R(1, w - 2); dy = y + h - 1; ex = 1; }
      else if (side === 2) { dx = x; dy = y + R(1, h - 2); ey = 1; }
      else { dx = x + w - 1; dy = y + R(1, h - 2); ey = 1; }
      set(dx, dy, 2);
      if (P(0.55)) {
        const nx = clamp(dx + ex, x + 1, x + w - 2) * (ex ? 1 : 0) + dx * (ex ? 0 : 1);
        const ny = clamp(dy + ey, y + 1, y + h - 2) * (ey ? 1 : 0) + dy * (ey ? 0 : 1);
        set(nx, ny, 2);
      }
    }
    // pareti interne
    if (w >= 9 && P(0.7)) {
      const px = x + R(3, w - 4);
      for (let j = 1; j < h - 1; j++) set(px, y + j, 3);
      const g = y + R(1, h - 3); set(px, g, 2); set(px, g + 1, 2);
    }
    if (h >= 8 && P(0.5)) {
      const py = y + R(3, h - 4);
      for (let i = 1; i < w - 1; i++) set(x + i, py, 3);
      const g = x + R(1, w - 3); set(g, py, 2); set(g + 1, py, 2);
    }
    // danni al perimetro
    per.forEach(([a, b]) => {
      if (get(a, b) !== 3) return;
      const r = rng();
      if (ruin) { if (r < 0.28) set(a, b, 4); else if (r < 0.55) set(a, b, 2); }
      else { if (r < 0.05) set(a, b, 4); else if (r < 0.11) set(a, b, 2); }
    });
    // angolo crollato
    if (P(ruin ? 0.8 : 0.3)) {
      const s = R(2, 3), cx = P(0.5) ? x : x + w - s, cy = P(0.5) ? y : y + h - s;
      for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) set(cx + i, cy + j, P(0.55) ? 4 : 2);
    }
    // disordine
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      if (get(x + i, y + j) === 2 && P(ruin ? 0.12 : 0.04)) set(x + i, y + j, P(0.5) ? 8 : 4);
    }
  }

  function plaza(ix, iy, iw, ih) {
    const n = R(3, 6);
    for (let k = 0; k < n; k++) {
      const horiz = P(0.5), len = R(2, 4);
      const sx = ix + R(0, iw - 1 - (horiz ? len : 0)), sy = iy + R(0, ih - 1 - (horiz ? 0 : len));
      for (let i = 0; i < len; i++) set(sx + (horiz ? i : 0), sy + (horiz ? 0 : i), 5);
    }
    for (let k = R(3, 7); k > 0; k--) set(ix + R(0, iw - 1), iy + R(0, ih - 1), P(0.7) ? 8 : 4);
    for (let k = R(1, 2); k > 0; k--) crater(ix + R(1, iw - 2), iy + R(1, ih - 2));
  }

  function lot(bx, by, bw, bh) {
    for (let k = R(1, 3); k > 0; k--) crater(bx + R(1, bw - 2), by + R(1, bh - 2));
    for (let k = R(0, 2); k > 0; k--) set(bx + R(1, bw - 2), by + R(1, bh - 2), 6);
    for (let k = R(1, 4); k > 0; k--) set(bx + R(1, bw - 2), by + R(1, bh - 2), 8);
    for (let k = R(2, 6); k > 0; k--) set(bx + R(1, bw - 2), by + R(1, bh - 2), 4);
  }

  function block(bx, by, bw, bh) {
    const ix = bx + 1, iy = by + 1, iw = bw - 2, ih = bh - 2;
    if (iw < 5 || ih < 5) return lot(bx, by, bw, bh);
    const r = rng();
    if (r < 0.68) {
      let rects = [[ix, iy, iw, ih]];
      const ax = iw >= ih ? 0 : 1, len = ax === 0 ? iw : ih;
      if (len >= 12 && P(0.8)) {
        const a = R(5, len - 6);
        rects = ax === 0 ? [[ix, iy, a, ih], [ix + a + 1, iy, iw - a - 1, ih]]
                         : [[ix, iy, iw, a], [ix, iy + a + 1, iw, ih - a - 1]];
      }
      for (const [x, y, w, h] of rects) if (w >= 5 && h >= 5) building(x, y, w, h, P(0.3));
      // qualche detrito sul marciapiede
      for (let k = R(0, 3); k > 0; k--) {
        const x = bx + R(0, bw - 1), y = by + R(0, bh - 1);
        if (get(x, y) === 1) set(x, y, 4);
      }
    } else if (r < 0.82) plaza(ix, iy, iw, ih);
    else lot(bx, by, bw, bh);
  }

  function spans(roads, len) {
    const out = []; let s = 1;
    for (const r of roads) { out.push([s, r - 1]); s = r + 3; }
    out.push([s, len - 2]);
    return out;
  }
  for (const [ya, yb] of spans(hys, H)) for (const [xa, xb] of spans(vxs, W)) {
    const bw = xb - xa + 1, bh = yb - ya + 1;
    if (bw >= 3 && bh >= 3) block(xa, ya, bw, bh);
  }

  // ---- props di guerra sulle strade ----
  for (const vx of vxs) for (const hy of hys) {
    if (!P(0.5)) continue;
    const arm = R(0, 3), gap = R(0, 2);
    for (let i = 0; i < 3; i++) {
      if (i === gap) continue;
      let x, y;
      if (arm === 0) { x = vx + i; y = hy - 2; }
      else if (arm === 1) { x = vx + i; y = hy + 4; }
      else if (arm === 2) { x = vx - 2; y = hy + i; }
      else { x = vx + 4; y = hy + i; }
      if (get(x, y) === 0 || get(x, y) === 9 || get(x, y) === 10) set(x, y, 5);
    }
  }
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const v = t[y * W + x];
    if (v === 0) { const r = rng(); if (r < 0.011) set(x, y, 6); else if (r < 0.02) set(x, y, 4); }
  }
  for (let k = R(6, 10); k > 0; k--) {
    const x = R(2, W - 3), y = R(2, H - 3), v = get(x, y);
    if (v === 0 || v === 9 || v === 10) crater(x, y);
  }

  // ---- bordo della mappa ----
  for (let x = 0; x < W; x++) { t[x] = x % 5 === 2 ? 4 : 3; t[(H - 1) * W + x] = x % 5 === 0 ? 4 : 3; }
  for (let y = 0; y < H; y++) { t[y * W] = y % 5 === 1 ? 4 : 3; t[y * W + W - 1] = y % 5 === 3 ? 4 : 3; }

  // ---- connettività (flood fill dalla strada) ----
  let start = -1, walkable = 0;
  for (let i = 0; i < W * H; i++) { if (!SOLID.has(t[i])) { walkable++; if (start < 0 && t[i] === 0) start = i; } }
  if (start < 0) return null;
  const seen = new Uint8Array(W * H), q = [start]; seen[start] = 1;
  const reach = [];
  while (q.length) {
    const i = q.pop(); reach.push(i);
    const x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (!seen[j] && !SOLID.has(t[j])) { seen[j] = 1; q.push(j); }
    }
  }
  if (!force && (reach.length < walkable * 0.62 || reach.length < 1100)) return null;
  const floors = reach.filter(i => t[i] === 2);
  return { w: W, h: H, t, seed, reach, floors };
}

function generate(seed0) {
  for (let a = 0; a < 40; a++) {
    const m = build((seed0 + a * 7919) >>> 0, false);
    if (m) return m;
  }
  return build(seed0 >>> 0, true);
}

function encode(map) {
  let s = '';
  for (let i = 0; i < map.t.length; i++) s += String.fromCharCode(48 + map.t[i]);
  return s;
}

return { generate, encode, W, H };

});
