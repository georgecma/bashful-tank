// Minimal zero-dependency static server for tank.yangyzs.com (bashful-tank game).
// Binds loopback only; the Cloudflare tunnel (mission-control) fronts it.
// Serves this directory's files directly — no directory listing, no traversal.
//
// Also hosts the play-session telemetry API (see src/telemetry.js):
//   POST /api/telemetry          — public (so the GitHub Pages mirror can post too),
//                                  appends each batch as JSONL to data/telemetry/<sid>.jsonl
//   GET  /api/sessions?k=<key>   — session index (gated by shared key)
//   GET  /api/sessions/<id>?k=…  — one session's raw JSONL (gated)
// The game itself stays fully public, no gate — only the read endpoints are gated.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PORT = Number(process.env.TANK_PORT) || 4133;
const TEL_DIR = path.join(ROOT, 'data', 'telemetry');
const MIRROR_ORIGIN = 'https://georgecma.github.io'; // upstream GitHub Pages copy
const MAX_BODY = 512 * 1024; // 512 KB per telemetry batch
const MAX_DIR_BYTES = 200 * 1024 * 1024; // ~200 MB total telemetry cap

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  // .js MUST be a JS type: browsers refuse ES modules served as anything else.
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mid': 'audio/midi',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// ---- shared-key gate for the read endpoints --------------------------------
// Key lives outside the repo (never committed) at ~/.yangyzs/gate/ygate_tank.key;
// self-provisioned with a random key on first run. Overridable via TANK_GATE_KEY.
function loadGateKey() {
  const fromEnv = process.env.TANK_GATE_KEY;
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();
  const dir = path.join(os.homedir(), '.yangyzs', 'gate');
  const file = path.join(dir, 'ygate_tank.key');
  try {
    const k = fs.readFileSync(file, 'utf8').trim();
    if (k) return k;
  } catch {}
  fs.mkdirSync(dir, { recursive: true });
  const k = crypto.randomBytes(9).toString('base64url'); // 12 url-safe chars
  fs.writeFileSync(file, k + '\n');
  try { fs.chmodSync(file, 0o600); } catch {}
  return k;
}
const GATE_KEY = loadGateKey();
const GATE_BUF = Buffer.from(GATE_KEY);
function keyOk(given) {
  if (typeof given !== 'string' || !given) return false;
  const g = Buffer.from(given);
  return g.length === GATE_BUF.length && crypto.timingSafeEqual(g, GATE_BUF);
}

function sanitizeSid(s) {
  return String(s || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);
}

function dirSizeBytes(dir) {
  let total = 0;
  try {
    for (const name of fs.readdirSync(dir)) {
      try { total += fs.statSync(path.join(dir, name)).size; } catch {}
    }
  } catch {}
  return total;
}

function sendJson(res, code, obj, extraHeaders = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders });
  res.end(body);
}

// ---- telemetry ingest ------------------------------------------------------
function handleTelemetryPost(req, res) {
  // CORS: allow the GitHub Pages mirror to POST here (this route only).
  const origin = req.headers['origin'];
  const corsHeaders = origin === MIRROR_ORIGIN
    ? { 'Access-Control-Allow-Origin': MIRROR_ORIGIN, 'Vary': 'Origin' }
    : {};

  let size = 0;
  const chunks = [];
  let aborted = false;
  req.on('data', (c) => {
    size += c.length;
    if (size > MAX_BODY) { aborted = true; req.destroy(); return; } // drop oversized silently
    chunks.push(c);
  });
  req.on('error', () => {});
  req.on('end', () => {
    if (aborted) { res.writeHead(204, corsHeaders); res.end(); return; }
    // Always ack 204 — telemetry is best-effort; the client never retries on our errors.
    const ack = () => { res.writeHead(204, corsHeaders); res.end(); };
    try {
      if (dirSizeBytes(TEL_DIR) > MAX_DIR_BYTES) return ack(); // over cap: drop silently
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const sid = sanitizeSid(payload && payload.sid);
      const events = payload && Array.isArray(payload.events) ? payload.events : null;
      if (!sid || !events || events.length === 0) return ack();

      // Stamp each batch with the request's Cloudflare geo/IP headers so the
      // reader can tell grandpa (CN) apart from George's own test hits.
      const meta = {
        e: '_batch',
        recv: Date.now(),
        ip: req.headers['cf-connecting-ip'] || null,
        country: req.headers['cf-ipcountry'] || null,
      };
      const lines = [meta, ...events].map((o) => JSON.stringify(o)).join('\n') + '\n';
      fs.mkdirSync(TEL_DIR, { recursive: true });
      fs.appendFile(path.join(TEL_DIR, sid + '.jsonl'), lines, () => ack());
    } catch {
      ack();
    }
  });
}

// ---- session reads (gated) -------------------------------------------------
function summarizeSession(file) {
  // Walk the JSONL once, pulling only what the index needs. Tolerant of
  // partial/truncated lines (the last batch of a live session may be mid-write).
  const out = { id: path.basename(file, '.jsonl'), start: null, lastT: 0, durationMs: 0,
    country: null, ip: null, stages: [], kills: 0, deaths: 0, fires: 0, cleared: 0, outcome: null };
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); } catch { return out; }
  for (const line of raw.split('\n')) {
    if (!line) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.e === '_batch') { if (o.country) out.country = o.country; if (o.ip) out.ip = o.ip; continue; }
    if (typeof o.t === 'number' && o.t > out.lastT) out.lastT = o.t;
    switch (o.e) {
      case 'session_start': out.start = o.recv || null; out.ua = o.ua; out.origin = o.origin; break;
      case 'boot_error': out.bootError = o.err || '(no error text captured)'; break;
      case 'stage_start': out.stages.push(o.title || o.battleId || ('#' + o.idx)); break;
      case 'kill': out.kills++; break;
      case 'player_death': out.deaths++; break;
      case 'stage_clear': out.cleared++; break;
      case 'fire': out.fires++; break;
      case 'victory': out.outcome = 'victory'; break;
      case 'gameover': out.outcome = 'gameover'; break;
    }
  }
  out.durationMs = out.lastT;
  // Prefer the first batch's recv time if session_start lacked one.
  if (!out.start) { try { out.start = fs.statSync(file).birthtimeMs || fs.statSync(file).ctimeMs; } catch {} }
  return out;
}

function handleSessionsList(res) {
  let files = [];
  try { files = fs.readdirSync(TEL_DIR).filter((f) => f.endsWith('.jsonl')); } catch {}
  const sessions = files.map((f) => {
    const s = summarizeSession(path.join(TEL_DIR, f));
    let mtime = 0; try { mtime = fs.statSync(path.join(TEL_DIR, f)).mtimeMs; } catch {}
    return { ...s, mtime };
  }).sort((a, b) => (b.start || b.mtime || 0) - (a.start || a.mtime || 0));
  sendJson(res, 200, { sessions });
}

function handleSessionRaw(res, id) {
  const sid = sanitizeSid(id);
  const file = path.join(TEL_DIR, sid + '.jsonl');
  fs.readFile(file, (err, data) => {
    if (err) { sendJson(res, 404, { error: 'not found' }); return; }
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}

http.createServer((req, res) => {
  const method = req.method || 'GET';
  let parsed;
  try { parsed = new URL(req.url || '/', 'http://x'); } catch { res.writeHead(400); res.end('Bad request'); return; }
  const urlPath = decodeURIComponent(parsed.pathname);

  // ---- API routes --------------------------------------------------------
  // /api/play-log is the canonical ingest path ("telemetry" trips ad-block filter
  // lists); /api/telemetry stays as an alias for stale cached Pages clients.
  if (urlPath === '/api/play-log' || urlPath === '/api/telemetry') {
    if (method === 'OPTIONS') {
      // CORS preflight for the GitHub Pages mirror.
      const origin = req.headers['origin'];
      const h = { 'Cache-Control': 'no-store' };
      if (origin === MIRROR_ORIGIN) {
        h['Access-Control-Allow-Origin'] = MIRROR_ORIGIN;
        h['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
        h['Access-Control-Allow-Headers'] = 'Content-Type';
        h['Access-Control-Max-Age'] = '86400';
        h['Vary'] = 'Origin';
      }
      res.writeHead(204, h); res.end(); return;
    }
    if (method === 'POST') { handleTelemetryPost(req, res); return; }
    res.writeHead(405, { 'Cache-Control': 'no-store' }); res.end('Method not allowed'); return;
  }

  if (urlPath === '/api/sessions' || urlPath.startsWith('/api/sessions/')) {
    if (method !== 'GET') { res.writeHead(405); res.end('Method not allowed'); return; }
    if (!keyOk(parsed.searchParams.get('k'))) { sendJson(res, 401, { error: 'unauthorized' }); return; }
    if (urlPath === '/api/sessions') { handleSessionsList(res); return; }
    handleSessionRaw(res, urlPath.slice('/api/sessions/'.length)); return;
  }

  // ---- static files ------------------------------------------------------
  let p = urlPath;
  if (p === '/' || p === '') p = '/index.html';
  // Resolve inside ROOT and reject anything that escapes it.
  const resolved = path.resolve(ROOT, '.' + p);
  if (resolved !== ROOT && !resolved.startsWith(ROOT + path.sep)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.readFile(resolved, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
    const ext = path.extname(resolved).toLowerCase();
    const type = TYPES[ext] || 'application/octet-stream';
    // Never cache: this game is updated frequently, so every reload must fetch the
    // latest files (no stale JS/CSS stuck in the browser or at the Cloudflare edge).
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store, must-revalidate' });
    res.end(data);
  });
}).listen(PORT, '127.0.0.1', () => {
  console.log(`[tank-site] serving ${ROOT} on http://127.0.0.1:${PORT}`);
  console.log('[tank-site] public game + telemetry API; session reads gated by ~/.yangyzs/gate/ygate_tank.key');
});
