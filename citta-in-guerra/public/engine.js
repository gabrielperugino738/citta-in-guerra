// Motore di gioco (stanze, combattimento, pickup). Gira sia in Node (server.js)
// sia nel browser dell'host (modalità senza server, via WebRTC).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./shared.js'), require('./mapgen.js'));
  else root.Engine = factory(root.Shared, root.MapGen);
})(this, function (Shared, MapGen) {
'use strict';
const { generate, encode } = MapGen;
const { TILE, WEAPONS, ORDER, DT, isSolid, movePlayer } = Shared;
const MAX_PLAYERS = 8;
const MAX_ROOMS = 60;
const KILL_LIMIT = 15;
const RESPAWN_MS = 3000;
const PROTECT_MS = 2000;
const END_MS = 9000;
const PICKUP_TARGET = 18;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function createHub(opts) {
opts = opts || {};
// ---------------------------------------------------------------- stanze
const rooms = new Map();
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const r1 = (v) => Math.round(v * 10) / 10;

function newCode() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += CODE_CHARS[rnd(0, CODE_CHARS.length - 1)];
    if (!rooms.has(c)) return c;
  }
}

function makeRoom() {
  const room = {
    code: (opts.fixedCode && !rooms.has(opts.fixedCode)) ? opts.fixedCode : newCode(), players: new Map(), bullets: [], pickups: [], events: [],
    nextId: 1, pid: 1, state: 'play', endAt: 0, last: Date.now(), nextPickup: 0,
    map: null,
  };
  startRound(room, Date.now());
  rooms.set(room.code, room);
  return room;
}

function mapMsg(room) { return { w: room.map.w, h: room.map.h, s: encode(room.map), seed: room.map.seed }; }

function startRound(room, now) {
  room.map = generate((Math.random() * 4e9) >>> 0);
  room.bullets = []; room.pickups = []; room.events = [];
  room.state = 'play';
  for (let i = 0; i < PICKUP_TARGET; i++) spawnPickup(room, now);
  for (const p of room.players.values()) { p.kills = 0; p.deaths = 0; p.q = 0; respawn(room, p, now); }
}

function randTile(room, preferFloor) {
  const m = room.map;
  const list = (preferFloor && m.floors.length && Math.random() < 0.6) ? m.floors : m.reach;
  const i = list[rnd(0, list.length - 1)];
  return [((i % m.w) + 0.5) * TILE, (((i / m.w) | 0) + 0.5) * TILE];
}

function spawnPickup(room, now) {
  const bag = [['smg', 3], ['rifle', 3], ['shotgun', 3], ['sniper', 1.5], ['med', 3]];
  let tot = 0; bag.forEach(b => tot += b[1]);
  let r = Math.random() * tot, type = 'smg';
  for (const [k, w] of bag) { if ((r -= w) <= 0) { type = k; break; } }
  const [x, y] = randTile(room, true);
  room.pickups.push({ id: room.pid++, x, y, type, drop: false });
}

function spawnPos(room) {
  let best = null, bd = -1;
  for (let k = 0; k < 14; k++) {
    const [x, y] = randTile(room, false);
    let d = 9999;
    for (const p of room.players.values()) if (p.alive) d = Math.min(d, Math.hypot(p.x - x, p.y - y));
    if (d > bd) { bd = d; best = [x, y]; }
  }
  return best;
}

function respawn(room, p, now) {
  const [x, y] = spawnPos(room);
  p.x = x; p.y = y; p.hp = 100; p.alive = true; p.fire = false; p.mv = false;
  p.guns = { pistol: -1 }; p.cur = 'pistol'; p.protect = now + PROTECT_MS; p.lastShot = 0;
  room.events.push(['sp', p.id, Math.round(x), Math.round(y)]);
}

// ---------------------------------------------------------------- gioco
function tryShoot(room, p, now) {
  const w = WEAPONS[p.cur];
  if (now - p.lastShot < w.rate) return;
  const have = p.guns[p.cur];
  if (have === 0 || have === undefined) { p.cur = 'pistol'; return; }
  p.lastShot = now; p.protect = 0;
  if (have > 0) p.guns[p.cur] = have - 1;
  for (let n = 0; n < w.pellets; n++) {
    const a = p.ang + (Math.random() - 0.5) * 2 * w.spread;
    const c = Math.cos(a), s = Math.sin(a);
    room.bullets.push({ x: p.x + c * 6, y: p.y + s * 6, vx: c * w.spd, vy: s * w.spd, life: w.range / w.spd, dmg: w.dmg, o: p.id, w: p.cur });
  }
  room.events.push(['sh', p.id, Math.round(p.x), Math.round(p.y), +p.ang.toFixed(2), ORDER.indexOf(p.cur)]);
  if (p.guns[p.cur] === 0 && p.cur !== 'pistol') { delete p.guns[p.cur]; p.cur = 'pistol'; }
}

function takePickup(room, p, k) {
  if (k.type === 'med') {
    if (p.hp >= 100) return false;
    p.hp = Math.min(100, p.hp + 40);
  } else {
    const ammo = WEAPONS[k.type].ammo;
    p.guns[k.type] = (p.guns[k.type] !== undefined ? p.guns[k.type] : 0) + ammo;
    p.cur = k.type;
  }
  room.events.push(['pk', p.id, k.type, Math.round(k.x), Math.round(k.y)]);
  return true;
}

function killPlayer(room, victim, killer, wkey, now) {
  victim.alive = false; victim.hp = 0; victim.deaths++; victim.respawnAt = now + RESPAWN_MS; victim.fire = false;
  if (killer && killer.id !== victim.id) killer.kills++;
  if (victim.cur !== 'pistol' && victim.guns[victim.cur] > 0) {
    room.pickups.push({ id: room.pid++, x: victim.x, y: victim.y, type: victim.cur, drop: true, exp: now + 25000 });
  }
  room.events.push(['kl', killer ? killer.id : 0, victim.id, ORDER.indexOf(wkey)]);
  if (killer && killer.kills >= KILL_LIMIT && room.state === 'play') endRound(room, killer, now);
}

function scores(room) {
  return [...room.players.values()].map(p => [p.id, p.kills, p.deaths]).sort((a, b) => b[1] - a[1]);
}

function endRound(room, winner, now) {
  room.state = 'ended'; room.endAt = now + END_MS; room.bullets = [];
  for (const p of room.players.values()) p.fire = false;
  broadcast(room, { t: 'end', w: winner.id, sc: scores(room), ms: END_MS });
}

function stepBullets(room, dt, now) {
  const map = room.map;
  for (let i = room.bullets.length - 1; i >= 0; i--) {
    const b = room.bullets[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b.vx, b.vy) * dt / 4));
    const sx = b.vx * dt / n, sy = b.vy * dt / n;
    let dead = false;
    for (let s = 0; s < n && !dead; s++) {
      b.x += sx; b.y += sy;
      if (isSolid(map, Math.floor(b.x / TILE), Math.floor(b.y / TILE))) {
        room.events.push(['im', Math.round(b.x), Math.round(b.y)]); dead = true; break;
      }
      for (const p of room.players.values()) {
        if (!p.alive || p.id === b.o || now < p.protect) continue;
        if (Math.abs(p.x - b.x) < 6 && Math.abs(p.y - b.y) < 7) {
          p.hp -= b.dmg;
          room.events.push(['ht', Math.round(b.x), Math.round(b.y), p.id]);
          if (p.hp <= 0) killPlayer(room, p, room.players.get(b.o), b.w, now);
          dead = true; break;
        }
      }
    }
    b.life -= dt;
    if (dead || b.life <= 0) room.bullets.splice(i, 1);
  }
}

function tickRoom(room, now) {
  const dt = Math.min(0.1, (now - room.last) / 1000);
  room.last = now;
  if (room.state === 'play') {
    for (const p of room.players.values()) {
      if (!p.alive) { if (now >= p.respawnAt) respawn(room, p, now); continue; }
      if (p.fire) tryShoot(room, p, now);
      for (let i = room.pickups.length - 1; i >= 0; i--) {
        const k = room.pickups[i];
        if (Math.abs(k.x - p.x) < 11 && Math.abs(k.y - p.y) < 11 && takePickup(room, p, k)) room.pickups.splice(i, 1);
      }
    }
    stepBullets(room, dt, now);
    for (let i = room.pickups.length - 1; i >= 0; i--) if (room.pickups[i].drop && now > room.pickups[i].exp) room.pickups.splice(i, 1);
    const regular = room.pickups.filter(k => !k.drop).length;
    if (regular < PICKUP_TARGET && now >= room.nextPickup) { spawnPickup(room, now); room.nextPickup = now + 5000; }
  } else if (room.state === 'ended' && now >= room.endAt) {
    startRound(room, now);
    broadcast(room, { t: 'map', map: mapMsg(room) });
  }
  snapshot(room, now);
}

function snapshot(room, now) {
  const P = [];
  for (const p of room.players.values()) {
    P.push([p.id, r1(p.x), r1(p.y), +p.ang.toFixed(2), p.hp, ORDER.indexOf(p.cur), p.mv ? 1 : 0, p.alive ? 1 : 0, now < p.protect ? 1 : 0, p.kills, p.deaths]);
  }
  const B = room.bullets.map(b => [r1(b.x), r1(b.y), Math.round(b.vx), Math.round(b.vy)]);
  const K = room.pickups.map(k => [k.id, Math.round(k.x), Math.round(k.y), k.type]);
  const base = JSON.stringify({ t: 's', p: P, b: B, k: K, e: room.events });
  room.events = [];
  for (const p of room.players.values()) {
    const me = { q: p.q, g: p.guns, c: p.cur, rs: p.alive ? 0 : Math.max(0, p.respawnAt - now) };
    if (p.ws.readyState === 1) p.ws.send(base.slice(0, -1) + ',"me":' + JSON.stringify(me) + '}');
  }
}

// ---------------------------------------------------------------- rete
function send(ws, obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }
function broadcast(room, obj, except) {
  const s = JSON.stringify(obj);
  for (const p of room.players.values()) if (p.ws !== except && p.ws.readyState === 1) p.ws.send(s);
}
const meta = (p) => ({ id: p.id, name: p.name, ci: p.ci });

function cleanName(n, id) {
  n = String(n || '').replace(/[\u0000-\u001f<>&"']/g, '').trim().slice(0, 12);
  return n || 'Soldato' + id;
}

function joinRoom(room, ws, name) {
  if (room.players.size >= MAX_PLAYERS) return send(ws, { t: 'err', m: 'La stanza è piena (max ' + MAX_PLAYERS + ' giocatori).' });
  const id = room.nextId++;
  const used = new Set([...room.players.values()].map(p => p.ci));
  let ci = 0; while (used.has(ci)) ci++;
  const now = Date.now();
  const p = { id, ws, name: cleanName(name, id), ci, x: 0, y: 0, ang: 0, fire: false, hp: 100, alive: false, respawnAt: 0, protect: 0, guns: { pistol: -1 }, cur: 'pistol', lastShot: 0, kills: 0, deaths: 0, q: 0, mv: false };
  room.players.set(id, p);
  ws.room = room; ws.player = p;
  respawn(room, p, now);
  send(ws, { t: 'joined', code: room.code, id, map: mapMsg(room), players: [...room.players.values()].map(meta), limit: KILL_LIMIT, state: room.state });
  broadcast(room, { t: 'pl', ...meta(p) }, ws);
}

function leaveRoom(ws) {
  const room = ws.room, p = ws.player;
  if (!room || !p) return;
  room.players.delete(p.id);
  ws.room = null; ws.player = null;
  if (room.players.size === 0) rooms.delete(room.code);
  else broadcast(room, { t: 'left', id: p.id });
}


function onMessage(ws, raw) {
  let m; try { m = JSON.parse(raw); } catch (e) { return; }
  if (!m || typeof m.t !== 'string') return;
  if (m.t === 'create') {
    if (ws.room) return;
    if (rooms.size >= MAX_ROOMS) return send(ws, { t: 'err', m: 'Server pieno, riprova più tardi.' });
    joinRoom(makeRoom(), ws, m.name);
  } else if (m.t === 'join') {
    if (ws.room) return;
    const code = String(m.code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) return send(ws, { t: 'err', m: 'Nessuna stanza con il codice "' + code.slice(0, 6) + '".' });
    joinRoom(room, ws, m.name);
  } else if (m.t === 'in') {
    const p = ws.player, room = ws.room;
    if (!p || !room) return;
    const q = m.q | 0;
    if (q > p.q) p.q = q;
    if (!p.alive || room.state !== 'play') { p.fire = false; return; }
    let mx = +m.mx || 0, my = +m.my || 0;
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    movePlayer(room.map, p, mx, my, DT);
    p.mv = len > 0.05;
    if (Number.isFinite(+m.a)) p.ang = +m.a;
    p.fire = !!m.f;
  } else if (m.t === 'sel') {
    const p = ws.player;
    if (p && p.alive && typeof m.w === 'string' && p.guns[m.w] !== undefined) p.cur = m.w;
  }
}
function onClose(ws) { leaveRoom(ws); }
function tick(now) { for (const room of rooms.values()) tickRoom(room, now); }
return { onMessage, onClose, tick, rooms };
}

return { createHub };
});
