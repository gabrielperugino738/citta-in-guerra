// Trasporto di rete. Di default NESSUN server: chi crea la stanza fa da host nel proprio browser
// (il motore di gioco gira lì) e gli altri si collegano direttamente via WebRTC (PeerJS).
// Con "?ws" nell'indirizzo usa invece il server Node (server.js) tramite WebSocket.
const Net = (() => {
  // Server di appoggio (STUN/TURN) per far passare il collegamento anche attraverso reti restrittive
  const ICE = { iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:global.stun.twilio.com:3478'] },
    { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
    { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turns:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' },
  ] };
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const genCode = () => { let c = ''; for (let i = 0; i < 4; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return c; };

  function open(first) {
    if (window.CIG_WS || /[?&]ws(=|&|$)/.test(location.search)) {
      return new WebSocket((location.protocol === 'https:' ? 'wss' : 'ws') + '://' + location.host);
    }
    const t = { readyState: 0, onopen: null, onmessage: null, onclose: null, send() {}, close() { cleanup(); closeT(); } };
    let cleanup = () => {};
    const emit = (o) => t.onmessage && t.onmessage({ data: JSON.stringify(o) });
    const closeT = () => { if (t.readyState !== 3) { t.readyState = 3; t.onclose && t.onclose(); } };
    const fail = (msg) => { emit({ t: 'err', m: msg }); cleanup(); closeT(); };
    const opened = () => { t.readyState = 1; t.onopen && t.onopen(); };

    if (typeof Peer === 'undefined') { setTimeout(() => fail('Libreria di rete non caricata: serve una connessione internet.'), 0); return t; }

    if (first.t === 'create') {
      let tries = 0, peer = null, timer = 0, hub = null;
      const conns = [];
      const attempt = () => {
        const code = genCode();
        peer = new Peer('cig-' + code, { debug: 0, config: ICE });
        peer.on('open', () => {
          hub = Engine.createHub({ fixedCode: code });
          const local = { readyState: 1, send: (s) => setTimeout(() => t.onmessage && t.onmessage({ data: s }), 0) };
          t.send = (s) => hub.onMessage(local, s);
          cleanup = () => { clearInterval(timer); conns.forEach((c) => { try { c.close(); } catch (e) {} }); try { peer.destroy(); } catch (e) {} };
          timer = setInterval(() => hub.tick(Date.now()), 1000 / 30);
          peer.on('connection', (conn) => {
            conns.push(conn);
            const ws = { readyState: 1, send: (s) => { if (conn.open) conn.send(s); } };
            conn.on('data', (d) => hub.onMessage(ws, d));
            conn.on('close', () => { ws.readyState = 3; hub.onClose(ws); });
            conn.on('error', () => {});
          });
          opened();
        });
        peer.on('error', (e) => {
          if (e.type === 'unavailable-id' && tries++ < 6) { try { peer.destroy(); } catch (x) {} attempt(); return; }
          fail('Impossibile creare la stanza (' + e.type + '). Controlla la connessione.');
        });
        peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) {} });
      };
      attempt();
    } else {
      const code = String(first.code || '').toUpperCase();
      const peer = new Peer({ debug: 0, config: ICE });
      let to = 0;
      cleanup = () => { clearTimeout(to); try { peer.destroy(); } catch (e) {} };
      peer.on('open', () => {
        const conn = peer.connect('cig-' + code, { reliable: true });
        to = setTimeout(() => fail('Stanza non raggiungibile. Controlla il codice e che il creatore abbia l\'app aperta.'), 15000);
        conn.on('open', () => {
          clearTimeout(to);
          t.send = (s) => { if (conn.open) conn.send(s); };
          opened();
        });
        conn.on('data', (d) => t.onmessage && t.onmessage({ data: d }));
        conn.on('close', () => { cleanup(); closeT(); });
        conn.on('error', () => {});
      });
      peer.on('error', (e) => {
        if (e.type === 'peer-unavailable') fail('Nessuna stanza con il codice "' + code + '".');
        else fail('Errore di rete (' + e.type + ').');
      });
    }
    return t;
  }
  return { open };
})();
