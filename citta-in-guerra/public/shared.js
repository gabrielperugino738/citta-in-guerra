// Logica condivisa tra server e client (armi, collisioni, movimento).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Shared = factory();
})(this, function () {
  const TILE = 16;      // dimensione tile in pixel
  const HALF = 5;       // mezza larghezza della hitbox del giocatore
  const SPEED = 88;     // pixel al secondo
  const DT = 1 / 30;    // passo fisso di simulazione

  // len = distanza della canna dal centro del giocatore (per il lampo dello sparo)
  const WEAPONS = {
    pistol:  { name: 'Pistola',               dmg: 14, rate: 300,  spd: 440, range: 260, spread: 0.03,  pellets: 1, ammo: -1, len: 8  },
    smg:     { name: 'Mitraglietta',          dmg: 8,  rate: 80,   spd: 420, range: 230, spread: 0.11,  pellets: 1, ammo: 45, len: 11 },
    rifle:   { name: "Fucile d'assalto",      dmg: 14, rate: 125,  spd: 540, range: 380, spread: 0.05,  pellets: 1, ammo: 36, len: 17 },
    shotgun: { name: 'Fucile a pompa',        dmg: 10, rate: 780,  spd: 400, range: 150, spread: 0.26,  pellets: 7, ammo: 10, len: 17 },
    sniper:  { name: 'Fucile di precisione',  dmg: 72, rate: 1100, spd: 900, range: 560, spread: 0.004, pellets: 1, ammo: 7,  len: 20 },
  };
  const ORDER = ['pistol', 'smg', 'rifle', 'shotgun', 'sniper'];

  // 0 strada, 1 marciapiede/terra, 2 pavimento, 3 muro, 4 macerie, 5 sacchi di sabbia,
  // 6 auto distrutta, 7 cratere, 8 cassa, 9/10 strada con linea tratteggiata (orizz./vert.)
  const SOLID = new Set([3, 4, 5, 6, 8]);

  function isSolid(map, tx, ty) {
    if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return true;
    return SOLID.has(map.t[ty * map.w + tx]);
  }

  function boxBlocked(map, x, y) {
    const x0 = Math.floor((x - HALF) / TILE), x1 = Math.floor((x + HALF - 0.001) / TILE);
    const y0 = Math.floor((y - HALF) / TILE), y1 = Math.floor((y + HALF - 0.001) / TILE);
    return isSolid(map, x0, y0) || isSolid(map, x1, y0) || isSolid(map, x0, y1) || isSolid(map, x1, y1);
  }

  // Muove l'oggetto {x,y}; (mx,my) con modulo <= 1
  function movePlayer(map, o, mx, my, dt) {
    const nx = o.x + mx * SPEED * dt;
    if (!boxBlocked(map, nx, o.y)) o.x = nx;
    const ny = o.y + my * SPEED * dt;
    if (!boxBlocked(map, o.x, ny)) o.y = ny;
  }

  return { TILE, HALF, SPEED, DT, WEAPONS, ORDER, SOLID, isSolid, boxBlocked, movePlayer };
});
