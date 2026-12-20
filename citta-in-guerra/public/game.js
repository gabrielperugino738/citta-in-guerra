(() => {
'use strict';
const { TILE, WEAPONS, ORDER, DT, movePlayer } = Shared;
const $ = (id) => document.getElementById(id);
const cv = $('game'), ctx = cv.getContext('2d');
const COLORS = ['#e24b4b', '#4b82e2', '#46c26e', '#e2c14b', '#a64be2', '#e2872b', '#3fd0d0', '#e24ba9'];

// ------------------------------------------------------------------ stato
let ws = null, state = 'menu';
let myId = 0, roomCode = '', map = null, mapCv = null, miniCv = null, fires = [];
const players = new Map();
let bullets = [], bulletsT = 0, pickups = [], parts = [], feed = [];
let me = { q: 0, g: { pistol: -1 }, c: 'pistol', rs: 0 };
let pending = [], seq = 0; const local = { x: 0, y: 0 };
let aim = 0, scale = 3, dpr = 1, camX = 0, camY = 0, shake = 0;
let limit = 15, roundState = 'play', endInfo = null, respawnAt = 0;
let muted = false;

// ------------------------------------------------------------------ menu
try { if (matchMedia('(pointer: coarse)').matches || innerWidth < 700) document.body.classList.add('touch'); } catch (e) {}
try { $('name').value = localStorage.getItem('cig_name') || ''; } catch (e) {}
const pre = new URLSearchParams(location.search).get('c');
if (pre) $('code').value = pre.toUpperCase().slice(0, 4);

const pcv = $('parade'), pg = pcv.getContext('2d');
let pf = 0;
function drawParade() {
  pg.clearRect(0, 0, 128, 24); pg.imageSmoothingEnabled = false;
  for (let i = 0; i < 8; i++) pg.drawImage(Art.player(COLORS[i], 'd', pf === 0 ? 0 : 1 + ((pf + i) & 1)), i * 16, 4);
}
drawParade();
setInterval(() => { if (state === 'menu') { pf = (pf + 1) % 3; drawParade(); } }, 260);

function setBusy(b) { $('btnCreate').disabled = b; $('btnJoin').disabled = b; }
function playerName() { const n = $('name').value.trim(); try { localStorage.setItem('cig_name', n); } catch (e) {} return n; }

function connect(first) {
  $('err').textContent = ''; setBusy(true); ac();
  let sock;
  try { sock = Net.open(first); }
  catch (e) { $('err').textContent = 'Impossibile connettersi.'; setBusy(false); return; }
  ws = sock;
  sock.onopen = () => sock.send(JSON.stringify(first));
  sock.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } onMsg(m); };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null;
    if (state === 'game') toMenu('Connessione persa.');
    else { setBusy(false); if (!$('err').textContent) $('err').textContent = 'Impossibile connettersi al server.'; }
  };
}
$('btnCreate').onclick = () => connect({ t: 'create', name: playerName() });
$('btnJoin').onclick = () => {
  const c = $('code').value.trim().toUpperCase();
  if (c.length !== 4) { $('err').textContent = 'Il codice stanza ha 4 caratteri.'; return; }
  connect({ t: 'join', code: c, name: playerName() });
};
$('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnJoin').click(); });
$('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnCreate').click(); });
$('btnLeave').onclick = () => toMenu('');
$('codebox').onclick = () => {
  try { navigator.clipboard.writeText(roomCode); toast('Codice ' + roomCode + ' copiato'); } catch (e) { toast('Codice: ' + roomCode); }
};

function toMenu(msg) {
  state = 'menu'; document.body.classList.remove('ingame');
  if (ws) { const s = ws; ws = null; s.close(); }
  players.clear(); parts = []; bullets = []; pickups = []; feed = [];
  $('hud').classList.add('hidden'); $('menu').classList.remove('hidden');
  $('err').textContent = msg || ''; setBusy(false);
}

// ------------------------------------------------------------------ messaggi di rete
function addPlayer(m) {
  players.set(m.id, { id: m.id, name: m.name, ci: m.ci, color: COLORS[m.ci % 8], x: 0, y: 0, tx: 0, ty: 0, dx: undefined, dy: undefined,
    ang: 0, hp: 100, cur: 'pistol', mv: 0, alive: false, prot: false, kills: 0, deaths: 0, kick: 0, walkT: 0 });
}
function setMap(mm) {
  const t = new Uint8Array(mm.w * mm.h);
  for (let i = 0; i < t.length; i++) t[i] = mm.s.charCodeAt(i) - 48;
  map = { w: mm.w, h: mm.h, t, seed: mm.seed };
  const r = Art.renderMap(map);
  mapCv = r.canvas; miniCv = r.mini; fires = r.fires;
}

function onMsg(m) {
  switch (m.t) {
    case 'err': { $('err').textContent = m.m; const s = ws; ws = null; if (s) s.close(); setBusy(false); break; }
    case 'joined':
      myId = m.id; roomCode = m.code; limit = m.limit; roundState = 'play'; endInfo = null;
      players.clear(); m.players.forEach(addPlayer);
      setMap(m.map); pending = []; seq = 0; parts = []; bullets = []; pickups = []; feed = [];
      me = { q: 0, g: { pistol: -1 }, c: 'pistol', rs: 0 };
      $('codeText').textContent = roomCode; $('limit').textContent = 'Primo a ' + limit;
      $('menu').classList.add('hidden'); $('hud').classList.remove('hidden');
      state = 'game'; document.body.classList.add('ingame'); setBusy(false); resize();
      try { if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {}); } catch (e) {}
      toast('Stanza ' + roomCode + ' — condividi il codice!');
      break;
    case 'pl': addPlayer(m); pushFeed(null, m.name + ' è entrato in partita', '#9a98a6'); break;
    case 'left': { const p = players.get(m.id); if (p) pushFeed(null, p.name + ' ha lasciato la partita', '#9a98a6'); players.delete(m.id); break; }
    case 's': onSnap(m); break;
    case 'end': {
      const w = players.get(m.w);
      roundState = 'ended'; endInfo = { winner: w ? w.name : '???', mine: m.w === myId, until: performance.now() + m.ms };
      break;
    }
    case 'map':
      setMap(m.map); pending = []; parts = []; bullets = []; roundState = 'play'; endInfo = null;
      toast('Nuova città, nuova battaglia!');
      break;
  }
}

function onSnap(m) {
  for (const a of m.p) {
    const p = players.get(a[0]); if (!p) continue;
    p.tx = a[1]; p.ty = a[2]; p.ang = a[3]; p.hp = a[4]; p.cur = ORDER[a[5]]; p.mv = a[6]; p.alive = !!a[7]; p.prot = !!a[8]; p.kills = a[9]; p.deaths = a[10];
    if (p.dx === undefined) { p.dx = p.tx; p.dy = p.ty; }
  }
  me = m.me;
  const mp = players.get(myId);
  if (mp) {
    local.x = mp.tx; local.y = mp.ty;
    pending = pending.filter((i) => i.seq > me.q);
    if (mp.alive) for (const i of pending) movePlayer(map, local, i.mx, i.my, DT);
    if (!mp.alive && !respawnAt) respawnAt = performance.now() + me.rs;
    if (mp.alive) respawnAt = 0;
  }
  bullets = m.b; bulletsT = performance.now(); pickups = m.k;
  handleEvents(m.e);
}

// ------------------------------------------------------------------ eventi / effetti
function pushFeed(killer, text, color) { feed.push({ text, color, t: performance.now() }); if (feed.length > 5) feed.shift(); }

function handleEvents(list) {
  for (const e of list) {
    switch (e[0]) {
      case 'sh': {
        const [, id, x, y, a, wi] = e;
        const w = WEAPONS[ORDER[wi]], p = players.get(id);
        if (p) p.kick = 1;
        spawnFx('flash', x + Math.cos(a) * (w.len + 1), y - 2 + Math.sin(a) * (w.len + 1), a);
        if (ORDER[wi] !== 'shotgun' || true) spawnFx('casing', x, y - 2, a);
        sfxShot(wi, x, y);
        if (id === myId) shake = Math.max(shake, ORDER[wi] === 'shotgun' || ORDER[wi] === 'sniper' ? 3 : 1);
        break;
      }
      case 'im': spawnFx('spark', e[1], e[2]); spawnFx('dust', e[1], e[2]); break;
      case 'ht': {
        spawnFx('blood', e[1], e[2]);
        beep(220, 0.07, 'square', 0.12 * vol(e[1], e[2]));
        if (e[3] === myId) { const h = $('hurt'); h.style.opacity = 1; setTimeout(() => { h.style.opacity = 0; }, 120); shake = Math.max(shake, 2); }
        break;
      }
      case 'kl': {
        const k = players.get(e[1]), v = players.get(e[2]);
        if (v) {
          spawnFx('blood', v.dx || v.tx, v.dy || v.ty, 0, 22);
          beep(120, 0.35, 'sawtooth', 0.14 * vol(v.tx, v.ty), 40);
          if (e[2] === myId) { shake = 6; respawnAt = performance.now() + 3000; }
        }
        const wn = WEAPONS[ORDER[e[3]]] ? WEAPONS[ORDER[e[3]]].name : '';
        if (v) pushFeed(k, (k ? k.name : '?') + '  ▸ ' + v.name + '  (' + wn + ')', k ? k.color : '#fff');
        break;
      }
      case 'pk': {
        const [, id, type, x, y] = e;
        spawnFx('ring', x, y);
        if (id === myId) {
          beep(660, 0.08, 'square', 0.1); setTimeout(() => beep(990, 0.1, 'square', 0.1), 70);
          toast(type === 'med' ? '+ Kit medico' : '+ ' + WEAPONS[type].name);
        }
        break;
      }
      case 'sp': {
        const p = players.get(e[1]);
        if (p) { p.dx = e[2]; p.dy = e[3]; }
        if (e[1] === myId) { local.x = e[2]; local.y = e[3]; pending = []; }
        spawnFx('ring', e[2], e[3]);
        break;
      }
    }
  }
}

function spawnFx(kind, x, y, a, n) {
  const R = Math.random;
  const push = (o) => parts.push(Object.assign({ x, y, vx: 0, vy: 0, life: .3, max: .3, col: '#fff', size: 1, type: kind, z: 0, vz: 0 }, o));
  if (kind === 'flash') push({ life: .06, max: .06, ang: a, type: 'flash' });
  else if (kind === 'spark') for (let i = 0; i < 5; i++) { const an = R() * 6.283, s = 40 + R() * 70; push({ vx: Math.cos(an) * s, vy: Math.sin(an) * s, life: .15 + R() * .15, max: .3, col: ['#ffd45a', '#ff9d2b', '#fff3b0'][i % 3] }); }
  else if (kind === 'dust') for (let i = 0; i < 4; i++) { const an = R() * 6.283, s = 8 + R() * 20; push({ vx: Math.cos(an) * s, vy: Math.sin(an) * s, life: .3 + R() * .2, max: .5, col: '#8a857a', size: 2 }); }
  else if (kind === 'blood') for (let i = 0; i < (n || 8); i++) { const an = R() * 6.283, s = 25 + R() * 70; push({ vx: Math.cos(an) * s, vy: Math.sin(an) * s, life: .3 + R() * .4, max: .7, col: ['#a11d1d', '#d63a3a', '#7a1010'][i % 3], size: R() < .3 ? 2 : 1 }); }
  else if (kind === 'casing') { const pa = a + 1.57 + (R() - .5); push({ x: x + Math.cos(a) * 4, y: y + Math.sin(a) * 4, vx: Math.cos(pa) * (25 + R() * 20), vy: Math.sin(pa) * (25 + R() * 20) - 5, vz: 30 + R() * 20, life: .5, max: .5, col: '#e2b84b', size: 1 }); }
  else if (kind === 'ring') push({ life: .5, max: .5, col: '#ffe28a', type: 'ring' });
  else if (kind === 'smoke') push({ vx: (R() - .5) * 6, vy: -(10 + R() * 8), life: 1.4, max: 1.4, size: 2, type: 'smoke' });
  if (parts.length > 500) parts.splice(0, parts.length - 500);
}

// ------------------------------------------------------------------ audio
let AC = null, noiseBuf = null;
function ac() {
  if (AC === null) {
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { AC = false; }
  }
  if (AC && AC.state === 'suspended') AC.resume();
  return AC;
}
function vol(x, y) { const mp = players.get(myId); if (!mp || mp.dx === undefined) return 1; return Math.max(0, 1 - Math.hypot(x - mp.dx, y - mp.dy) / 380); }
function sfxShot(wi, x, y) {
  if (muted || !AC) return;
  const v = vol(x, y) * 0.45; if (v < 0.02) return;
  const [dur, freq, g] = { pistol: [.09, 1800, .6], smg: [.07, 2400, .5], rifle: [.12, 1400, .8], shotgun: [.25, 900, 1], sniper: [.4, 700, 1] }[ORDER[wi]];
  const t = AC.currentTime, src = AC.createBufferSource(); src.buffer = noiseBuf;
  const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(200, t + dur);
  const gn = AC.createGain(); gn.gain.setValueAtTime(v * g, t); gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f); f.connect(gn); gn.connect(AC.destination); src.start(t, Math.random() * 0.5, dur + 0.05);
}
function beep(freq, dur, type, v, slideTo) {
  if (muted || !AC || v < 0.01) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur + 0.02);
}

// ------------------------------------------------------------------ input
const keys = {}, mouse = { x: 0, y: 0, down: false };
const touch = { mx: 0, my: 0, ax: 0, ay: 0, aiming: false, fire: false };
const tmap = new Map();

addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  keys[e.code] = true;
  if (state !== 'game') return;
  if (/^Digit[1-5]$/.test(e.code)) selectWeapon(ORDER[+e.code[5] - 1]);
  else if (e.code === 'KeyQ') cycleWeapon(1);
  else if (e.code === 'KeyM') { muted = !muted; toast(muted ? 'Audio disattivato' : 'Audio attivo'); }
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; });
cv.addEventListener('mousedown', (e) => { if (e.button === 0) { mouse.down = true; ac(); } });
addEventListener('mouseup', (e) => { if (e.button === 0) mouse.down = false; });
addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
cv.addEventListener('wheel', (e) => { e.preventDefault(); if (state === 'game') cycleWeapon(e.deltaY > 0 ? 1 : -1); }, { passive: false });
cv.addEventListener('contextmenu', (e) => e.preventDefault());

function selectWeapon(w) {
  if (!w || state !== 'game' || me.g[w] === undefined || !ws) return;
  me.c = w; ws.send(JSON.stringify({ t: 'sel', w }));
}
function cycleWeapon(d) {
  const own = ORDER.filter((w) => me.g[w] !== undefined);
  if (own.length < 2) return;
  selectWeapon(own[(own.indexOf(me.c) + d + own.length) % own.length]);
}

// touch
const stickEl = { L: $('stickL'), R: $('stickR') };
function touchReset(side) { const s = stickEl[side]; s.style.left = s.style.top = s.style.bottom = s.style.right = ''; s.firstElementChild.style.transform = ''; }
addEventListener('touchstart', (e) => {
  document.body.classList.add('touch');
  if (state !== 'game') return;
  for (const t of e.changedTouches) {
    if (t.target.closest && t.target.closest('.slot,button,#codebox')) continue;
    const side = t.clientX < innerWidth / 2 ? 'L' : 'R';
    if ([...tmap.values()].some((v) => v.side === side)) continue;
    tmap.set(t.identifier, { side, sx: t.clientX, sy: t.clientY });
    const s = stickEl[side]; s.style.left = (t.clientX - 60) + 'px'; s.style.top = (t.clientY - 60) + 'px'; s.style.bottom = 'auto'; s.style.right = 'auto';
    ac();
  }
  e.preventDefault();
}, { passive: false });
addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) {
    const v = tmap.get(t.identifier); if (!v) continue;
    const dx = t.clientX - v.sx, dy = t.clientY - v.sy, d = Math.hypot(dx, dy) || 1, mag = Math.min(1, d / 50);
    stickEl[v.side].firstElementChild.style.transform = `translate(${dx / d * Math.min(d, 40)}px,${dy / d * Math.min(d, 40)}px)`;
    if (v.side === 'L') { touch.mx = dx / d * mag; touch.my = dy / d * mag; }
    else { if (d > 8) { touch.ax = dx / d; touch.ay = dy / d; touch.aiming = true; } touch.fire = d > 22; }
  }
  e.preventDefault();
}, { passive: false });
function touchEnd(e) {
  for (const t of e.changedTouches) {
    const v = tmap.get(t.identifier); if (!v) continue;
    tmap.delete(t.identifier); touchReset(v.side);
    if (v.side === 'L') { touch.mx = touch.my = 0; } else { touch.fire = false; }
  }
}
addEventListener('touchend', touchEnd); addEventListener('touchcancel', touchEnd);

// ------------------------------------------------------------------ simulazione a passo fisso (30 Hz)
function step() {
  const mp = players.get(myId);
  if (!mp || !map || !ws || ws.readyState !== 1) return;
  let mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + touch.mx;
  let my = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0) + touch.my;
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  const live = mp.alive && roundState === 'play';
  if (live) movePlayer(map, local, mx, my, DT);
  mp.mv = live && len > 0.05 ? 1 : 0;
  seq++;
  pending.push({ seq, mx, my });
  if (pending.length > 90) pending.shift();
  const fire = live && (mouse.down || touch.fire);
  ws.send(JSON.stringify({ t: 'in', q: seq, mx: +mx.toFixed(3), my: +my.toFixed(3), a: +aim.toFixed(3), f: fire ? 1 : 0 }));
}

function update(dt, now) {
  for (const p of players.values()) {
    if (p.dx === undefined) continue;
    const isMe = p.id === myId;
    const tx = isMe ? local.x : p.tx, ty = isMe ? local.y : p.ty;
    if (Math.abs(tx - p.dx) > 40 || Math.abs(ty - p.dy) > 40) { p.dx = tx; p.dy = ty; }
    else { const k = 1 - Math.exp(-dt * (isMe ? 28 : 14)); p.dx += (tx - p.dx) * k; p.dy += (ty - p.dy) * k; }
    if (p.mv) p.walkT += dt;
    p.kick = Math.max(0, p.kick - dt * 12);
    if (isMe) p.ang = aim;
  }
  // fuochi e fumo
  for (const f of fires) {
    if (Math.abs(f.x - camX - innerWidth / scale * dpr / 2) > 400) continue;
    if (Math.random() < dt * (f.big ? 1.6 : 0.8)) spawnFx('smoke', f.x + (Math.random() - .5) * 4, f.y - 2);
  }
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    if (p.life <= 0) { parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.type === 'casing') { p.vz -= 140 * dt; p.z += p.vz * dt; if (p.z < 0) { p.z = 0; p.vz = 0; p.vx *= .3; p.vy *= .3; } }
  }
  while (feed.length && now - feed[0].t > 6000) feed.shift();
}

// ------------------------------------------------------------------ disegno
function resize() {
  dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr);
  scale = Math.max(2, Math.floor(innerHeight / 220)) * dpr;
}
addEventListener('resize', resize); resize();

const dirOf = (a) => { const c = Math.cos(a), s = Math.sin(a); return Math.abs(s) > Math.abs(c) ? (s > 0 ? 'd' : 'u') : (c > 0 ? 'r' : 'l'); };

function drawGun(p, x, y) {
  ctx.save();
  ctx.translate(x, y - 2); ctx.rotate(p.ang);
  if (Math.cos(p.ang) < 0) ctx.scale(1, -1);
  ctx.drawImage(Art.weapon(p.cur), -3, -4);
  ctx.restore();
}

function drawPlayer(p, now) {
  const x = Math.round(p.dx), y = Math.round(p.dy);
  if (!p.alive) {
    ctx.fillStyle = 'rgba(90,18,18,.85)'; ctx.beginPath(); ctx.ellipse(x, y + 3, 9, 5, 0, 0, 6.283); ctx.fill();
    ctx.save(); ctx.translate(x, y + 1); ctx.rotate(p.id % 2 ? 1.5708 : -1.5708); ctx.globalAlpha = .85;
    ctx.drawImage(Art.player(p.color, 'd', 0), -8, -8); ctx.restore(); ctx.globalAlpha = 1;
    return;
  }
  const dir = dirOf(p.ang), frame = p.mv ? 1 + (Math.floor(p.walkT * 8) & 1) : 0;
  ctx.fillStyle = 'rgba(0,0,0,.32)'; ctx.beginPath(); ctx.ellipse(x, y + 5, 5.5, 2.2, 0, 0, 6.283); ctx.fill();
  const kx = Math.round(-Math.cos(p.ang) * p.kick * 1.5), ky = Math.round(-Math.sin(p.ang) * p.kick * 1.5);
  if (p.prot && (Math.floor(now / 90) & 1)) ctx.globalAlpha = .45;
  if (dir === 'u') drawGun(p, x + kx, y + ky);
  ctx.drawImage(Art.player(p.color, dir, frame), x - 8, y - 11);
  if (dir !== 'u') drawGun(p, x + kx, y + ky);
  ctx.globalAlpha = 1;
}

function render(now, dt) {
  const W = cv.width, H = cv.height, S = scale;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#0d0d14'; ctx.fillRect(0, 0, W, H);
  if (!map || !mapCv) return;
  ctx.imageSmoothingEnabled = false;
  const mw = map.w * TILE, mh = map.h * TILE, vw = W / S, vh = H / S;
  const mp = players.get(myId);
  const cx = mp && mp.dx !== undefined ? mp.dx : mw / 2, cy = mp && mp.dy !== undefined ? mp.dy : mh / 2;
  let ox = cx - vw / 2, oy = cy - vh / 2;
  ox = mw <= vw ? (mw - vw) / 2 : Math.max(0, Math.min(mw - vw, ox));
  oy = mh <= vh ? (mh - vh) / 2 : Math.max(0, Math.min(mh - vh, oy));
  if (shake > 0) { ox += (Math.random() - .5) * shake; oy += (Math.random() - .5) * shake; shake = Math.max(0, shake - dt * 22); }
  camX = Math.round(ox * S) / S; camY = Math.round(oy * S) / S;
  ctx.setTransform(S, 0, 0, S, -camX * S, -camY * S);
  ctx.drawImage(mapCv, 0, 0);

  const inView = (x, y, m) => x > camX - m && x < camX + vw + m && y > camY - m && y < camY + vh + m;

  // fuochi
  for (const f of fires) {
    if (!inView(f.x, f.y, 12)) continue;
    const ph = now / 90 + f.x * 3.1 + f.y;
    const n = f.big ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const h = (f.big ? 5 : 3) + Math.sin(ph + i * 2.1) * 2 + (i === 1 ? 2 : 0);
      const fx = Math.round(f.x - n + i * 3 - 1);
      ctx.fillStyle = '#e8481a'; ctx.fillRect(fx, Math.round(f.y - h), 3, Math.round(h));
      ctx.fillStyle = '#ffb52e'; ctx.fillRect(fx, Math.round(f.y - h * .65), 2, Math.round(h * .65));
      ctx.fillStyle = '#fff1a0'; ctx.fillRect(fx, Math.round(f.y - h * .3), 1, Math.round(h * .3));
    }
  }

  // oggetti a terra
  for (const k of pickups) {
    const [id, x, y, type] = k;
    if (!inView(x, y, 16)) continue;
    const bob = Math.round(Math.sin(now / 300 + id) * 1);
    ctx.globalAlpha = .22 + .14 * Math.sin(now / 250 + id);
    ctx.fillStyle = type === 'med' ? '#ff6b6b' : '#ffe28a'; ctx.beginPath(); ctx.arc(x, y + 1, 9, 0, 6.283); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x - 7, y + 5, 14, 1);
    if (type === 'med') ctx.drawImage(Art.medkit(), x - 5, y - 5 + bob);
    else ctx.drawImage(Art.weapon(type), x - 12, y - 6 + bob);
  }

  // giocatori (ordinati per y)
  const list = [...players.values()].filter((p) => p.dx !== undefined);
  list.sort((a, b) => (a.alive - b.alive) || (a.dy - b.dy));
  for (const p of list) if (inView(p.dx, p.dy, 20)) drawPlayer(p, now);

  // proiettili
  const bt = Math.min(0.045, (now - bulletsT) / 1000);
  ctx.lineWidth = 1;
  for (const b of bullets) {
    const x = b[0] + b[2] * bt, y = b[1] + b[3] * bt, sp = Math.hypot(b[2], b[3]) || 1;
    ctx.strokeStyle = 'rgba(255,226,138,.85)'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - b[2] / sp * 6, y - b[3] / sp * 6); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
  }

  // particelle
  for (const p of parts) {
    const a = Math.max(0, p.life / p.max), px = Math.round(p.x), py = Math.round(p.y - p.z);
    if (p.type === 'flash') {
      ctx.fillStyle = '#fff6c0'; ctx.fillRect(px - 2, py - 2, 4, 4);
      ctx.fillStyle = '#ffb52e'; ctx.fillRect(px - 3, py - 1, 6, 2); ctx.fillRect(px - 1, py - 3, 2, 6);
    } else if (p.type === 'ring') {
      ctx.globalAlpha = a; ctx.strokeStyle = p.col; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(px, py, 3 + (1 - a) * 12, 0, 6.283); ctx.stroke(); ctx.globalAlpha = 1;
    } else if (p.type === 'smoke') {
      ctx.globalAlpha = a * .35; ctx.fillStyle = '#2a2a30'; const r = 2 + (1 - a) * 4; ctx.fillRect(px - r, py - r, r * 2, r * 2); ctx.globalAlpha = 1;
    } else {
      ctx.globalAlpha = Math.min(1, a * 1.6); ctx.fillStyle = p.col; ctx.fillRect(px, py, p.size, p.size); ctx.globalAlpha = 1;
    }
  }

  // sovrapposizioni in pixel schermo: nomi e barre vita
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.font = `bold ${Math.round(11 * dpr)}px "Courier New",monospace`; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
  for (const p of list) {
    if (!p.alive || p.id === myId || !inView(p.dx, p.dy, 20)) continue;
    const sx = (p.dx - camX) * S, sy = (p.dy - camY - 17) * S;
    ctx.lineWidth = 3 * dpr; ctx.strokeStyle = '#000'; ctx.strokeText(p.name, sx, sy - 4 * dpr);
    ctx.fillStyle = p.color; ctx.fillText(p.name, sx, sy - 4 * dpr);
    const bw = 14 * S, bx = sx - bw / 2;
    ctx.fillStyle = '#000'; ctx.fillRect(bx - 1, sy, bw + 2, 2 * S + 2);
    ctx.fillStyle = p.hp > 50 ? '#46c26e' : p.hp > 25 ? '#e2c14b' : '#d6453d'; ctx.fillRect(bx, sy + 1, bw * Math.max(0, p.hp) / 100, 2 * S);
  }
  // mirino
  if (!document.body.classList.contains('touch') && mp && mp.alive) {
    const mx = mouse.x * dpr, my = mouse.y * dpr, g = 5 * dpr, l = 5 * dpr;
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = Math.max(1, dpr);
    ctx.beginPath(); ctx.moveTo(mx - g - l, my); ctx.lineTo(mx - g, my); ctx.moveTo(mx + g, my); ctx.lineTo(mx + g + l, my);
    ctx.moveTo(mx, my - g - l); ctx.lineTo(mx, my - g); ctx.moveTo(mx, my + g); ctx.lineTo(mx, my + g + l); ctx.stroke();
  }
}

function computeAim() {
  const mp = players.get(myId);
  if (!mp || mp.dx === undefined) return;
  if (touch.aiming && tmap.size && [...tmap.values()].some((v) => v.side === 'R')) { aim = Math.atan2(touch.ay, touch.ax); return; }
  const sx = (mp.dx - camX) * scale, sy = (mp.dy - camY - 2) * scale;
  aim = Math.atan2(mouse.y * dpr - sy, mouse.x * dpr - sx);
}

// ------------------------------------------------------------------ HUD
const slotsEl = $('br'), slotNodes = {};
ORDER.forEach((w, i) => {
  const d = document.createElement('div'); d.className = 'slot off';
  d.innerHTML = '<span class="kb">' + (i + 1) + '</span><img alt=""><div class="am"></div>';
  d.querySelector('img').src = Art.weapon(w).toDataURL();
  d.addEventListener('click', () => selectWeapon(w));
  d.addEventListener('touchstart', (e) => { selectWeapon(w); e.stopPropagation(); }, { passive: true });
  slotsEl.appendChild(d); slotNodes[w] = d;
});
let toastT = 0;
function toast(t) { const el = $('toast'); el.textContent = t; clearTimeout(toastT); toastT = setTimeout(() => { el.textContent = ''; }, 2000); }

let lastHud = '', lastSb = 0, lastFeed = '';
function updateHud(now) {
  const mp = players.get(myId); if (!mp) return;
  const key = [mp.hp, me.c, JSON.stringify(me.g)].join('|');
  if (key !== lastHud) {
    lastHud = key;
    const hp = Math.max(0, mp.hp);
    $('hpfill').style.width = hp + '%'; $('hpfill').style.background = hp > 50 ? '#46c26e' : hp > 25 ? '#e2c14b' : '#d6453d';
    $('hptxt').textContent = hp;
    for (const w of ORDER) {
      const n = slotNodes[w], g = me.g[w];
      n.className = 'slot' + (g === undefined ? ' off' : '') + (me.c === w && g !== undefined ? ' on' : '');
      n.querySelector('.am').textContent = g === undefined ? '—' : g < 0 ? '∞' : g;
    }
  }
  if (now - lastSb > 250) {
    lastSb = now;
    const sorted = [...players.values()].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    const sb = $('sb'); sb.textContent = '';
    for (const p of sorted) {
      const r = document.createElement('div'); r.className = 'sbrow' + (p.id === myId ? ' me' : '');
      const i = document.createElement('i'); i.style.background = p.color;
      const n = document.createElement('span'); n.className = 'n'; n.textContent = p.name;
      const k = document.createElement('span'); k.className = 'k'; k.textContent = p.kills;
      const d = document.createElement('span'); d.className = 'd'; d.textContent = p.deaths;
      r.append(i, n, k, d); sb.appendChild(r);
    }
  }
  const fk = feed.map((f) => f.text).join('\n');
  if (fk !== lastFeed) {
    lastFeed = fk; const fe = $('feed'); fe.textContent = '';
    for (const f of feed) { const d = document.createElement('div'); d.textContent = f.text; d.style.borderLeftColor = f.color; fe.appendChild(d); }
  }
  // messaggi centrali
  let html = '';
  if (roundState === 'ended' && endInfo) {
    const s = Math.max(0, Math.ceil((endInfo.until - now) / 1000));
    html = `<div class="big">${endInfo.mine ? 'HAI VINTO!' : ''}${endInfo.mine ? '' : escapeHtml(endInfo.winner) + ' ha vinto!'}<small>Nuova città tra ${s}s</small></div>`;
  } else if (!mp.alive) {
    const s = Math.max(0, Math.ceil((respawnAt - now) / 1000));
    html = `<div class="big">Sei stato eliminato<small>Rinasci tra ${s}s</small></div>`;
  }
  if ($('msg').dataset.h !== html) { $('msg').dataset.h = html; $('msg').innerHTML = html; }
  // minimappa
  if (miniCv) {
    const mg = $('mini').getContext('2d'); mg.imageSmoothingEnabled = false;
    mg.drawImage(miniCv, 0, 0);
    for (const k of pickups) { mg.fillStyle = k[3] === 'med' ? '#ff6b6b' : '#ffe28a'; mg.fillRect(Math.floor(k[1] / TILE), Math.floor(k[2] / TILE), 1, 1); }
    if (mp.dx !== undefined && (Math.floor(now / 300) & 1)) { mg.fillStyle = '#fff'; mg.fillRect(Math.floor(mp.dx / TILE) - 1, Math.floor(mp.dy / TILE) - 1, 3, 3); }
  }
}
const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ------------------------------------------------------------------ ciclo principale
let acc = 0, lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
  if (state !== 'game') return;
  acc += dt;
  computeAim();
  while (acc >= DT) { acc -= DT; step(); }
  update(dt, now);
  render(now, dt);
  updateHud(now);
}
requestAnimationFrame(frame);

// per i test automatici
window.__game = { players, get me() { return me; }, get map() { return map; }, local, get state() { return state; } };
})();
