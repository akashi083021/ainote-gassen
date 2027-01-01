// あいのて合戦 オンライン対戦サーバー
// 役割: ゲーム画面を配ることと、同じ部屋にいる人どうしの状態を中継することだけ。何も保存しない。
'use strict';
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const { WebSocketServer } = require('ws');
const PORT = Number(process.env.PORT) || 3000;
const PAGE = fs.readFileSync(path.join(__dirname, 'public', 'index.html')), GZ = zlib.gzipSync(PAGE);
const MAX_CLIENTS = 400, MAX_PEERS = 60, MAX_ROOMS = 4;

const server = http.createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  if (url === '/healthz') return res.writeHead(200).end('ok');
  if (url === '/sse' && req.method === 'GET') return sse(req, res);
  if (url === '/tx' && req.method === 'POST') return tx(req, res);
  if (url !== '/' || req.method !== 'GET') return res.writeHead(404).end('Not found');
  const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...(gz && { 'Content-Encoding': 'gzip' }), 'Vary': 'Accept-Encoding', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' });
  res.end(gz ? GZ : PAGE);
});

const rooms = new Map(); // 部屋名 -> { peers: Map(id -> {ws, p}), timer }
const NAME = /^[a-z0-9][a-z0-9_.-]{0,47}$/;
function push(name) { // 変化をまとめて、部屋の全員に最新の状態を送る
  const r = rooms.get(name);
  if (!r || r.timer) return;
  r.timer = setTimeout(() => {
    r.timer = null;
    const msg = JSON.stringify({ r: name, peers: [...r.peers].map(([id, x]) => ({ id, p: x.p })) });
    for (const x of r.peers.values()) if (x.ws.readyState === 1) x.ws.send(msg);
  }, 40);
}
function leave(c, name) {
  const r = rooms.get(name);
  c.rooms.delete(name);
  if (!r || !r.peers.delete(c.id)) return;
  if (r.peers.size) push(name); else { clearTimeout(r.timer); rooms.delete(name); }
}

const clients = new Map(); // 鍵 -> つないでいる人
function enter(how, send) {
  const c = { id: crypto.randomBytes(8).toString('hex'), key: crypto.randomBytes(16).toString('hex'), rooms: new Set(), ws: send, count: 0 };
  clients.set(c.key, c);
  console.log(`接続しました(${how}): いま${clients.size}人`);
  return c;
}
function exit(c) { if (clients.delete(c.key)) for (const n of [...c.rooms]) leave(c, n); }
setInterval(() => { for (const c of clients.values()) c.count = 0; }, 1000).unref();
function take(c, m) { // 届いた内容を処理する。多すぎるときは false
  if (++c.count > 60) return false;
  if (!m || typeof m !== 'object') return true;
  if (typeof m.j === 'string' && NAME.test(m.j) && !c.rooms.has(m.j)) {
    const r = rooms.get(m.j) || { peers: new Map(), timer: null };
    const limit = m.j.startsWith('m-') ? 2 : MAX_PEERS;
    const allowed = !m.j.startsWith('m-') || m.j.split('-').includes(c.id); // 対戦部屋に入れるのは当人だけ
    if (c.rooms.size >= MAX_ROOMS || r.peers.size >= limit || !allowed) { c.ws.send(JSON.stringify({ r: m.j, full: true })); return true; }
    r.peers.set(c.id, { ws: c.ws, p: {} });
    rooms.set(m.j, r); c.rooms.add(m.j); push(m.j);
  } else if (typeof m.l === 'string') leave(c, m.l);
  else if (typeof m.p === 'string' && c.rooms.has(m.p) && m.d && typeof m.d === 'object' && !Array.isArray(m.d)) {
    const x = rooms.get(m.p).peers.get(c.id), next = { ...x.p, ...m.d };
    if (JSON.stringify(next).length <= 4096) { x.p = next; push(m.p); }
  }
  return true;
}
const sameSite = (req) => { try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; } };

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8192 });
wss.on('connection', (ws, req) => {
  if (!sameSite(req) || clients.size >= MAX_CLIENTS) { console.log('接続を断りました'); return ws.close(); }
  const c = enter('WebSocket', ws);
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', (raw) => { let m; try { m = JSON.parse(raw); } catch { return; } if (!take(c, m)) ws.close(); });
  ws.on('close', () => exit(c));
  ws.send(JSON.stringify({ id: c.id }));
});

// WebSocketが使えないWi-Fi用。受信は流しっぱなしの応答、送信はPOSTで行う
function sse(req, res) {
  if (clients.size >= MAX_CLIENTS) return res.writeHead(503).end();
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no', 'X-Content-Type-Options': 'nosniff' });
  const out = { readyState: 1, send: (t) => res.write(`data: ${t}\n\n`) }, c = enter('Web', out);
  const beat = setInterval(() => res.write(': \n\n'), 10000);
  res.on('error', () => {});
  res.on('close', () => { clearInterval(beat); out.readyState = 3; exit(c); });
  c.end = () => res.end();
  out.send(JSON.stringify({ id: c.id, key: c.key }));
}
function tx(req, res) {
  const c = clients.get(req.headers['x-key']);
  if (!sameSite(req) || !c || !c.end) return res.writeHead(403).end();
  let b = '', big = false;
  req.setEncoding('utf8');
  req.on('data', (d) => { if (big) return; b += d; if (b.length > 32768) { big = true; res.writeHead(413).end(); req.destroy(); } });
  req.on('end', () => {
    if (big) return;
    let list; try { list = JSON.parse(b); } catch { return res.writeHead(400).end(); }
    if (!Array.isArray(list)) return res.writeHead(400).end();
    for (const m of list.slice(0, 20)) if (!take(c, m)) { c.end(); break; }
    res.writeHead(204).end();
  });
}
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 10000).unref();

server.listen(PORT, () => {
  console.log(`起動しました\n  このパソコン:        http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) {
    if (a.family === 'IPv4' && !a.internal) console.log(`  同じWi-Fiのスマホ:   http://${a.address}:${PORT}`);
  }
});
