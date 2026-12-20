// Tutta la grafica è disegnata a codice: personaggi 16x16, armi, tile della città in guerra.
const Art = (() => {
  const T = 16;
  const cvs = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const c = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
    return '#' + [c(n >> 16), c((n >> 8) & 255), c(n & 255)].map(v => v.toString(16).padStart(2, '0')).join('');
  }

  // hash deterministico 0..1
  function H(x, y, k) {
    let h = (Math.imul(x + 1, 374761393) + Math.imul(y + 1, 668265263) + Math.imul(k + 7, 2147483647)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  // ------------------------------------------------------------ SOLDATI 16x16
  // h = colore giocatore, H = ombra, s/S = pelle, k = contorno, n = cintura/zaino, p = pantaloni, f = stivali, e = occhi
  const BODY = {
    f: [
      '................',
      '.....kkkkkk.....',
      '....khhhhhhk....',
      '...khhhhhhhhk...',
      '...khHHHHHHhk...',
      '...kssssssssk...',
      '...kssessessk...',
      '....kSSSSSSk....',
      '...khhhhhhhhk...',
      '..khhhhhhhhhhk..',
      '..kshhhHHhhhsk..',
      '...knnnnnnnnk...'],
    b: [
      '................',
      '.....kkkkkk.....',
      '....khhhhhhk....',
      '...khhhhhhhhk...',
      '...khhhhhhhhk...',
      '...khhHHHHhhk...',
      '...kHHHHHHHHk...',
      '....kHHHHHHk....',
      '...khhhhhhhhk...',
      '..khhhnnnnhhhk..',
      '..kshhnnnnhhsk..',
      '...knnnnnnnnk...'],
    s: [
      '................',
      '......kkkkk.....',
      '.....khhhhhk....',
      '....khhhhhhhk...',
      '....khhhhhhhhk..',
      '....khhhsssssk..',
      '....khhhssessk..',
      '.....kkSSSSk....',
      '.....khhhhhk....',
      '....khhhhhhhsk..',
      '....khhhhhHHsk..',
      '....knnnnnnnk...'],
  };
  const LEGS = {
    f: [
      ['...kpppkkpppk...', '...kpppkkpppk...', '...kfffkkfffk...', '...kkkk..kkkk...'],
      ['...kpppkkpppk...', '...kpppk.kppk...', '...kfffk..kfk...', '...kkkk...kk....'],
      ['...kpppkkpppk...', '...kppk.kpppk...', '...kfk..kfffk...', '....kk...kkkk...'],
    ],
    s: [
      ['.....kppppk.....', '.....kppppk.....', '.....kffffk.....', '.....kkkkkk.....'],
      ['.....kppppk.....', '....kppkkppk....', '....kffk.kffk...', '....kkkk.kkkk...'],
      ['.....kppppk.....', '.....kppkpppk...', '.....kffk.kfk...', '.....kkkk.kkk...'],
    ],
  };
  const SKIN = { k: '#1b1b26', s: '#efbf9a', S: '#c99370', e: '#1b1b26', n: '#2b2b38', p: '#3e4560', f: '#2a2622' };
  const sprCache = new Map();

  // dir: 'd','u','l','r'  frame: 0 fermo, 1/2 camminata
  function player(color, dir, frame) {
    const key = color + dir + frame;
    let c = sprCache.get(key);
    if (c) return c;
    c = cvs(16, 16);
    const g = c.getContext('2d');
    const kind = dir === 'd' ? 'f' : dir === 'u' ? 'b' : 's';
    const rows = BODY[kind].concat(LEGS[kind === 'b' ? 'f' : kind][frame]);
    const pal = Object.assign({ h: color, H: shade(color, 0.68) }, SKIN);
    g.save();
    if (dir === 'l') { g.translate(16, 0); g.scale(-1, 1); }
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const ch = rows[y][x];
      if (ch === '.') continue;
      g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1);
    }
    g.restore();
    sprCache.set(key, c);
    return c;
  }

  // ------------------------------------------------------------ ARMI (24x10, perno di rotazione a (3,4))
  const WEAPON_DRAW = {
    pistol: [[3, 3, 7, 2, '#8a8f98'], [3, 3, 7, 1, '#b8bdc6'], [3, 5, 2, 3, '#5a3d28'], [10, 3, 1, 2, '#2d3036']],
    smg: [[0, 3, 3, 2, '#2d3036'], [3, 3, 8, 3, '#4b5058'], [3, 3, 8, 1, '#6b717a'], [11, 3, 3, 1, '#2d3036'], [5, 6, 2, 4, '#2d3036'], [3, 6, 2, 2, '#3a2a1e']],
    rifle: [[0, 3, 5, 3, '#6b4a2e'], [5, 3, 6, 2, '#3f444c'], [11, 3, 8, 1, '#2d3036'], [11, 4, 5, 2, '#6b4a2e'], [7, 5, 2, 3, '#2d3036'], [8, 2, 2, 1, '#2d3036'], [5, 3, 6, 1, '#5b616b']],
    shotgun: [[0, 3, 5, 3, '#7a5230'], [5, 3, 5, 2, '#5a5f68'], [10, 2, 9, 1, '#3a3f47'], [10, 3, 9, 1, '#2d3036'], [10, 4, 5, 2, '#7a5230']],
    sniper: [[0, 3, 6, 3, '#4a4f3a'], [6, 3, 6, 2, '#3f444c'], [12, 3, 11, 1, '#2d3036'], [7, 1, 6, 2, '#1c1c22'], [13, 1, 1, 2, '#6cf0ff'], [8, 5, 2, 2, '#2d3036']],
  };
  const wCache = {};
  function weapon(key) {
    if (wCache[key]) return wCache[key];
    const c = cvs(24, 10), g = c.getContext('2d');
    for (const [x, y, w, h, col] of WEAPON_DRAW[key]) { g.fillStyle = col; g.fillRect(x, y, w, h); }
    return (wCache[key] = c);
  }
  let medC = null;
  function medkit() {
    if (medC) return medC;
    medC = cvs(11, 10); const g = medC.getContext('2d');
    g.fillStyle = '#1b1b26'; g.fillRect(0, 1, 11, 9);
    g.fillStyle = '#ecece8'; g.fillRect(1, 2, 9, 7);
    g.fillStyle = '#c9c9c4'; g.fillRect(1, 8, 9, 1);
    g.fillStyle = '#d6322e'; g.fillRect(4, 3, 3, 5); g.fillRect(3, 4, 5, 3);
    g.fillStyle = '#1b1b26'; g.fillRect(3, 0, 5, 1); g.fillRect(3, 1, 1, 1); g.fillRect(7, 1, 1, 1);
    return medC;
  }

  // ------------------------------------------------------------ TILE
  function renderMap(map) {
    const c = cvs(map.w * T, map.h * T), g = c.getContext('2d');
    const mini = cvs(map.w, map.h), mg = mini.getContext('2d');
    g.imageSmoothingEnabled = false;
    const tt = (x, y) => (x < 0 || y < 0 || x >= map.w || y >= map.h) ? 3 : map.t[y * map.w + x];
    const rn = (x, y, k) => H(x, y, k + map.seed);
    const rect = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    const isRoad = (v) => v === 0 || v === 9 || v === 10;
    const fires = [];

    function baseKind(x, y) {
      let r = 0, f = 0, gr = 0;
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const v = tt(x + dx, y + dy);
        if (isRoad(v)) r++; else if (v === 2) f++; else if (v === 1 || v === 7) gr++;
      }
      if (f > 0 && f >= r && f >= gr) return 'f';
      if (r > 0 && r >= gr) return 'r';
      return 'g';
    }

    function ground(x, y, px, py) {
      const r = rn(x, y, 1);
      rect(['#7b756c', '#757066', '#807a71'][Math.floor(r * 3)], px, py, T, T);
      rect('#88827a', px, py, T, 1); rect('#88827a', px, py, 1, T);
      for (let i = 0; i < 4; i++) rect('#6a655d', px + Math.floor(rn(x, y, 10 + i) * 15), py + Math.floor(rn(x, y, 20 + i) * 15), 1, 1);
      if (rn(x, y, 2) < 0.2) rect('#5f5646', px + 2 + Math.floor(rn(x, y, 3) * 8), py + 2 + Math.floor(rn(x, y, 4) * 8), 5, 3);
      if (rn(x, y, 5) < 0.1) { const gx = px + 3 + Math.floor(rn(x, y, 6) * 9), gy = py + 3 + Math.floor(rn(x, y, 7) * 9); rect('#566b3a', gx, gy, 2, 2); rect('#6d8548', gx + 1, gy - 1, 1, 1); }
      if (rn(x, y, 8) < 0.1) { const lx = px + Math.floor(rn(x, y, 9) * 8), ly = py + 3 + Math.floor(rn(x, y, 11) * 9); rect('#5a564e', lx, ly, 5, 1); rect('#5a564e', lx + 4, ly + 1, 3, 1); }
      if (rn(x, y, 12) < 0.12) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(px + 3, py + 4, 9, 7); g.fillRect(px + 5, py + 2, 5, 11); }
    }
    function road(x, y, px, py) {
      rect('#3c3e46', px, py, T, T);
      for (let i = 0; i < 9; i++) rect(i % 2 ? '#34363d' : '#464952', px + Math.floor(rn(x, y, 30 + i) * 16), py + Math.floor(rn(x, y, 40 + i) * 16), 1, 1);
      if (rn(x, y, 50) < 0.08) { const sx = px + Math.floor(rn(x, y, 51) * 8), sy = py + 2 + Math.floor(rn(x, y, 52) * 12); rect('#2a2c32', sx, sy, 4, 1); rect('#2a2c32', sx + 3, sy + 1, 4, 1); rect('#2a2c32', sx + 6, sy + 2, 3, 1); }
      if (!isRoad(tt(x, y - 1)) && y > 0) rect('#8d8a82', px, py, T, 2);
      if (!isRoad(tt(x, y + 1))) rect('#55575f', px, py + 15, T, 1);
      if (!isRoad(tt(x - 1, y))) rect('#8d8a82', px, py, 2, T);
      if (!isRoad(tt(x + 1, y))) rect('#8d8a82', px + 14, py, 2, T);
    }
    function floor(x, y, px, py) {
      const style = ((x >> 3) + (y >> 3)) & 1;
      if (style === 0) {
        rect('#7d6246', px, py, T, T);
        for (let j = 0; j < 4; j++) {
          const sh = rn(x, y + j * 3, 60);
          if (sh < 0.3) rect('#876a4c', px, py + j * 4, T, 3);
          else if (sh > 0.75) rect('#735a40', px, py + j * 4, T, 3);
          rect('#5f4830', px, py + j * 4 + 3, T, 1);
          const cut = 3 + Math.floor(rn(x, y + j, 61) * 10);
          rect('#5f4830', px + cut, py + j * 4, 1, 3);
        }
        if (rn(x, y, 62) < 0.1) rect('#523d27', px + 5, py + 5, 2, 2);
      } else {
        const a = (x + y) & 1;
        rect(a ? '#8b8e94' : '#7f8288', px, py, T, T);
        rect(a ? '#7f8288' : '#8b8e94', px + 8, py, 8, 8); rect(a ? '#7f8288' : '#8b8e94', px, py + 8, 8, 8);
        rect('#6d7077', px, py + 15, T, 1); rect('#6d7077', px + 15, py, 1, T);
        if (rn(x, y, 63) < 0.15) { rect('#5e6168', px + 2, py + 3, 6, 1); rect('#5e6168', px + 7, py + 4, 4, 1); }
      }
      if (rn(x, y, 64) < 0.06) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(px + 2, py + 3, 10, 8); }
    }
    function wall(x, y, px, py) {
      const above = tt(x, y - 1) === 3, below = tt(x, y + 1) === 3;
      rect('#6d453b', px, py, T, T);
      for (let r = 0; r < 4; r++) {
        const off = (r & 1) * 4;
        for (let b = -1; b < 2; b++) {
          const bx = px + b * 8 + off;
          const cx = Math.max(px, bx), cw = Math.min(px + 16, bx + 7) - cx;
          if (cw <= 0) continue;
          const sh = rn(x * 4 + r, y * 2 + b, 70);
          rect(sh < 0.3 ? '#955040' : sh > 0.7 ? '#ad6450' : '#a05a48', cx, py + r * 4, cw, 3);
        }
      }
      if (rn(x, y, 71) < 0.3) { rect('#5b3a31', px + 2 + Math.floor(rn(x, y, 72) * 10), py + 2 + Math.floor(rn(x, y, 73) * 10), 3, 2); }
      if (rn(x, y, 74) < 0.22) { const hx = px + 2 + Math.floor(rn(x, y, 75) * 11), hy = py + 2 + Math.floor(rn(x, y, 76) * 11); rect('#1a1214', hx, hy, 1, 1); rect('#4a3a38', hx - 1, hy, 1, 1); rect('#4a3a38', hx + 1, hy + 1, 1, 1); }
      if (rn(x, y, 77) < 0.18) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(px + Math.floor(rn(x, y, 78) * 8), py, 7, 6); }
      if (!above) rect('#c8826c', px, py, T, 1);
      if (!below) { rect('rgba(0,0,0,.32)', px, py + 12, T, 4); rect('#2a1a16', px, py + 15, T, 1); }
    }
    function propBase(x, y, px, py) {
      const k = baseKind(x, y);
      if (k === 'r') road(x, y, px, py); else if (k === 'f') floor(x, y, px, py); else ground(x, y, px, py);
    }
    function rubble(x, y, px, py) {
      propBase(x, y, px, py);
      rect('rgba(0,0,0,.25)', px + 1, py + 2, 14, 13);
      const cols = ['#7d7d80', '#68686c', '#8f8f92', '#58585c', '#9a8f84'];
      for (let i = 0; i < 7; i++) {
        const sx = px + 1 + Math.floor(rn(x, y, 80 + i) * 11), sy = py + 2 + Math.floor(rn(x, y, 90 + i) * 10);
        const sw = 3 + Math.floor(rn(x, y, 100 + i) * 3), sh = 2 + Math.floor(rn(x, y, 110 + i) * 3);
        const col = cols[Math.floor(rn(x, y, 120 + i) * cols.length)];
        rect('#2c2c30', sx - 1, sy + sh, sw + 1, 1);
        rect(col, sx, sy, sw, sh); rect('rgba(255,255,255,.22)', sx, sy, sw, 1);
      }
      if (rn(x, y, 130) < 0.5) { rect('#8a4f2a', px + 3, py + 4, 1, 7); rect('#8a4f2a', px + 4, py + 4, 5, 1); }
      if (rn(x, y, 131) < 0.4) rect('#a05a48', px + 9, py + 9, 3, 2);
    }
    function sandbag(x, y, px, py) {
      propBase(x, y, px, py);
      const bag = (bx, by) => {
        rect('#4a3d28', bx, by + 4, 6, 1); rect('#4a3d28', bx + 1, by + 5, 4, 0);
        rect('#b49b68', bx, by + 1, 6, 3); rect('#c9b27c', bx + 1, by, 4, 1); rect('#c9b27c', bx + 1, by + 1, 2, 1);
        rect('#8e7a4e', bx + 1, by + 3, 5, 1);
      };
      bag(px + 1, py + 2); bag(px + 8, py + 2); bag(px + 4, py + 7); bag(px, py + 10); bag(px + 9, py + 10);
      rect('rgba(0,0,0,.25)', px, py + 15, T, 1);
    }
    function car(x, y, px, py) {
      propBase(x, y, px, py);
      const burnt = rn(x, y, 140) < 0.5;
      const body = burnt ? '#2b2b2e' : ['#7a2d2d', '#2d4a7a', '#5b5b5b', '#8a7a2d', '#2d6a4a'][Math.floor(rn(x, y, 141) * 5)];
      g.save();
      g.translate(px + 8, py + 8);
      if (rn(x, y, 142) < 0.5) g.rotate(Math.PI / 2);
      g.translate(-8, -8);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(1, 4, 15, 11);
      g.fillStyle = '#111'; g.fillRect(2, 2, 3, 2); g.fillRect(10, 2, 3, 2); g.fillRect(2, 12, 3, 2); g.fillRect(10, 12, 3, 2);
      g.fillStyle = '#141418'; g.fillRect(0, 3, 15, 10);
      g.fillStyle = body; g.fillRect(1, 3, 13, 9);
      g.fillStyle = burnt ? '#3a3a40' : 'rgba(255,255,255,.25)'; g.fillRect(1, 3, 13, 1);
      g.fillStyle = '#15171c'; g.fillRect(8, 4, 4, 7); g.fillRect(3, 4, 2, 7);
      g.fillStyle = '#6c8ea0'; g.fillRect(9, 5, 1, 2);
      g.fillStyle = '#8a4a22'; if (burnt || rn(x, y, 143) < 0.5) { g.fillRect(5, 5, 2, 1); g.fillRect(6, 9, 3, 1); g.fillRect(12, 8, 1, 2); }
      g.fillStyle = '#d0d4d8'; g.fillRect(13, 5, 1, 1); g.fillRect(13, 10, 1, 1);
      g.restore();
      if (burnt && rn(x, y, 144) < 0.7) fires.push({ x: px + 8, y: py + 6, big: true });
    }
    function crater(x, y, px, py) {
      const k = baseKind(x, y);
      if (k === 'r') road(x, y, px, py); else ground(x, y, px, py);
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && tt(x + dx, y + dy) === 7) n++;
      g.fillStyle = `rgba(20,16,12,${0.28 + n * 0.07})`; g.fillRect(px, py, T, T);
      if (n < 8) {
        if (tt(x, y - 1) !== 7) rect('rgba(110,100,86,.8)', px + 1, py, 14, 2);
        if (tt(x - 1, y) !== 7) rect('rgba(110,100,86,.8)', px, py + 1, 2, 14);
        if (tt(x, y + 1) !== 7) rect('rgba(15,12,10,.5)', px + 1, py + 13, 14, 3);
        if (tt(x + 1, y) !== 7) rect('rgba(15,12,10,.5)', px + 13, py + 1, 3, 14);
      }
      for (let i = 0; i < 4; i++) rect('#2b2620', px + Math.floor(rn(x, y, 150 + i) * 14), py + Math.floor(rn(x, y, 160 + i) * 14), 2, 1);
    }
    function crate(x, y, px, py) {
      propBase(x, y, px, py);
      const mil = rn(x, y, 170) < 0.4;
      const main = mil ? '#5d6b45' : '#a97b45', dark = mil ? '#3b4529' : '#5c3d1f', light = mil ? '#74845a' : '#c4975c';
      rect('rgba(0,0,0,.3)', px + 2, py + 3, 14, 13);
      rect(dark, px + 1, py + 1, 14, 14);
      rect(main, px + 2, py + 2, 12, 12);
      rect(light, px + 2, py + 2, 12, 1);
      rect(dark, px + 2, py + 7, 12, 1); rect(dark, px + 7, py + 2, 1, 12);
      for (let i = 0; i < 10; i++) { const d = 2 + i; if (d < 14) { rect(dark, px + d, py + d, 1, 1); } }
      if (mil) { rect('#c9cdb5', px + 4, py + 4, 2, 1); rect('#c9cdb5', px + 9, py + 10, 3, 1); }
    }

    for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
      const v = tt(x, y), px = x * T, py = y * T;
      switch (v) {
        case 0: case 9: case 10: road(x, y, px, py);
          if (v === 9) { rect('#d6c35e', px + 2, py + 7, 6, 2); rect('rgba(0,0,0,.2)', px + 2, py + 9, 6, 1); }
          if (v === 10) { rect('#d6c35e', px + 7, py + 2, 2, 6); rect('rgba(0,0,0,.2)', px + 9, py + 2, 1, 6); }
          break;
        case 1: ground(x, y, px, py); break;
        case 2: floor(x, y, px, py); break;
        case 3: wall(x, y, px, py); break;
        case 4: rubble(x, y, px, py); if (rn(x, y, 180) < 0.1) fires.push({ x: px + 8, y: py + 8, big: false }); break;
        case 5: sandbag(x, y, px, py); break;
        case 6: car(x, y, px, py); break;
        case 7: crater(x, y, px, py); break;
        case 8: crate(x, y, px, py); break;
      }
      const mc = { 0: '#3c3e46', 9: '#3c3e46', 10: '#3c3e46', 1: '#7b756c', 2: '#7d6246', 3: '#a05a48', 4: '#7d7d80', 5: '#b49b68', 6: '#7a2d2d', 7: '#2b2620', 8: '#a97b45' }[v];
      mg.fillStyle = mc; mg.fillRect(x, y, 1, 1);
    }
    // ombre sotto i muri
    for (let y = 1; y < map.h; y++) for (let x = 0; x < map.w; x++) {
      if (tt(x, y - 1) === 3 && tt(x, y) !== 3) {
        g.fillStyle = 'rgba(0,0,0,.30)'; g.fillRect(x * T, y * T, T, 3);
        g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(x * T, y * T + 3, T, 2);
      }
    }
    return { canvas: c, mini, fires };
  }

  return { shade, player, weapon, medkit, renderMap, H, T };
})();
