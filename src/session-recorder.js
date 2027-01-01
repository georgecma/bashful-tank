// Play-session recorder: stats + a compact 2D replay stream for the tank game.
// Plain ES module, zero deps (the game has no build step). Everything here is
// best-effort and MUST NEVER throw into the game loop or slow it down — every
// public method is wrapped so a telemetry failure is silently swallowed.
//
// Two kinds of records share one JSONL stream (one JSON object per line):
//   stats   — session_start, stage_start, kill, player_death, stage_clear,
//             gameover/victory, pickup
//   replay  — 5 Hz player samples s:[x,z,yaw,turretYaw,hp] + discrete fire /
//             enemy-spawn / enemy-death events, enough for a top-down redraw.
// Records are buffered and POSTed every ~10 s; the final flush on pagehide /
// tab-hidden uses navigator.sendBeacon so it survives the page going away.

const FLUSH_MS = 10_000;
const SAMPLE_HEARTBEAT_MS = 2_000; // emit an unchanged sample at least this often

// Where to POST. Same-origin when served from the real site or loopback dev;
// otherwise (e.g. the georgecma.github.io mirror) hit the real site absolutely.
function resolveEndpoint() {
  try {
    const h = location.hostname;
    const local = h === '127.0.0.1' || h === 'localhost';
    const prod = location.host === 'tank.yangyzs.com';
    return local || prod ? '/api/play-log' : 'https://tank.yangyzs.com/api/play-log';
  } catch {
    return 'https://tank.yangyzs.com/api/play-log';
  }
}

const r1 = (n) => Math.round(n * 10) / 10; // 1 decimal (positions)
const r2 = (n) => Math.round(n * 100) / 100; // 2 decimals (angles)

export class SessionRecorder {
  constructor() {
    this.ok = true;
    try {
      this.endpoint = resolveEndpoint();
      this.t0 = Date.now();
      this.sessionId =
        this.t0.toString(36) + '-' + Math.random().toString(36).slice(2, 8);
      this.buf = [];
      this._enemySeq = 0;
      this._lastSample = null; // [x,z,yaw,tyaw,hp] for dedupe
      this._lastSampleT = -1e9;
      this._flushing = false;

      this._push({
        e: 'session_start',
        sid: this.sessionId,
        ua: (navigator.userAgent || '').slice(0, 300),
        sw: screen.width,
        sh: screen.height,
        vw: window.innerWidth,
        vh: window.innerHeight,
        url: location.href.slice(0, 400),
        origin: location.origin,
      });

      this._timer = setInterval(() => this._flush(false), FLUSH_MS);
      // Final flush when the tab is being hidden/closed (mobile-safe).
      const finalize = () => {
        if (document.visibilityState === 'hidden') this._flush(true);
      };
      document.addEventListener('visibilitychange', finalize);
      window.addEventListener('pagehide', () => this._flush(true));
    } catch {
      this.ok = false; // disable silently; all methods below guard on this.ok
    }
  }

  _now() {
    return Date.now() - this.t0;
  }

  _push(rec) {
    if (!this.ok) return;
    rec.t = this._now();
    this.buf.push(rec);
    // Safety valve: a stuck/offline flush must not let the buffer grow forever.
    if (this.buf.length > 4000) this.buf.splice(0, this.buf.length - 4000);
  }

  // ---- stats ----------------------------------------------------------------
  stageStart(info) {
    if (!this.ok) return;
    try {
      this._push({ e: 'stage_start', ...info });
    } catch {}
  }

  enemySpawned(enemy) {
    if (!this.ok) return;
    try {
      enemy.telId = ++this._enemySeq;
      this._push({ e: 'espawn', id: enemy.telId, et: enemy.type, x: r1(enemy.pos.x), z: r1(enemy.pos.z) });
    } catch {}
  }

  // One kill produces both a stats record (enemy type) and a replay record (xz).
  // `deathType` (cookoff/burning/bail/breakup/instant) is cosmetic metadata so replays could
  // later show how the tank died.
  enemyKilled(enemy, deathType) {
    if (!this.ok) return;
    try {
      this._push({ e: 'kill', et: enemy.type, boss: !!enemy.isBoss, dt: deathType || 'instant' });
      this._push({ e: 'edeath', id: enemy.telId || 0, x: r1(enemy.pos.x), z: r1(enemy.pos.z) });
    } catch {}
  }

  playerDeath() {
    if (!this.ok) return;
    try {
      this._push({ e: 'player_death' });
    } catch {}
  }

  stageClear(idx) {
    if (!this.ok) return;
    try {
      this._push({ e: 'stage_clear', idx });
    } catch {}
  }

  gameEnd(won) {
    if (!this.ok) return;
    try {
      this._push({ e: won ? 'victory' : 'gameover' });
      this._flush(false); // get the outcome up promptly
    } catch {}
  }

  pickup(type) {
    if (!this.ok) return;
    try {
      this._push({ e: 'pickup', pt: type });
    } catch {}
  }

  fire() {
    if (!this.ok) return;
    try {
      this._push({ e: 'fire' });
    } catch {}
  }

  // ---- render frame-time percentiles ----------------------------------------
  // Called every rendered gameplay frame with the real inter-frame time (ms). Every ~5 s it
  // summarizes the window as avg + p95 fps, so a real play session reports the fps the player
  // actually saw — the headless lab never matches George's GPU + desktop resolution, and a good
  // average can still hide GC/render hitches that feel like lag, which the p95 exposes.
  frame(ms) {
    if (!this.ok) return;
    try {
      if (!(ms > 0) || ms > 1000) return; // ignore tab-hidden gaps / garbage deltas
      (this._ft || (this._ft = [])).push(ms);
      this._ftAcc = (this._ftAcc || 0) + ms;
      if (this._ftAcc < 5000 || this._ft.length < 10) return;
      const a = this._ft.slice().sort((x, y) => x - y);
      const mean = a.reduce((s, x) => s + x, 0) / a.length;
      const p95ms = a[Math.min(a.length - 1, Math.floor(a.length * 0.95))]; // 95th-pct (slowest) frame
      this._push({ e: 'fps', avg: Math.round(1000 / mean), p95: Math.round(1000 / p95ms), ms: Math.round(mean * 10) / 10, n: a.length });
      this._ft.length = 0;
      this._ftAcc = 0;
    } catch {}
  }

  // ---- replay sampling ------------------------------------------------------
  // Called every frame with dt; emits at 5 Hz, and skips frames where nothing
  // meaningful changed (idle player) except for a ~2 s heartbeat, so a long
  // session where grandpa pauses to think stays small.
  sample(dt, x, z, yaw, turretYaw, hp) {
    if (!this.ok) return;
    try {
      this._sampleAcc = (this._sampleAcc || 0) + dt;
      if (this._sampleAcc < 0.2) return;
      this._sampleAcc = 0;
      const s = [r1(x), r1(z), r2(yaw), r2(turretYaw), Math.round(hp)];
      const now = this._now();
      const last = this._lastSample;
      const changed =
        !last ||
        Math.abs(s[0] - last[0]) > 0.15 ||
        Math.abs(s[1] - last[1]) > 0.15 ||
        Math.abs(s[2] - last[2]) > 0.02 ||
        Math.abs(s[3] - last[3]) > 0.02 ||
        s[4] !== last[4];
      if (!changed && now - this._lastSampleT < SAMPLE_HEARTBEAT_MS) return;
      this._lastSample = s;
      this._lastSampleT = now;
      this._push({ e: 's', s });
    } catch {}
  }

  // ---- transport ------------------------------------------------------------
  _flush(useBeacon) {
    if (!this.ok || this._flushing || this.buf.length === 0) return;
    const batch = this.buf;
    this.buf = [];
    const body = JSON.stringify({ sid: this.sessionId, events: batch });
    try {
      if (useBeacon && navigator.sendBeacon) {
        // text/plain avoids a CORS preflight for the cross-origin mirror case.
        const sent = navigator.sendBeacon(this.endpoint, new Blob([body], { type: 'text/plain' }));
        if (!sent) this.buf = batch.concat(this.buf); // requeue if the beacon was refused
        return;
      }
      this._flushing = true;
      fetch(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
        mode: 'cors',
      })
        .catch(() => {
          this.buf = batch.concat(this.buf); // network hiccup: keep the data for next tick
        })
        .finally(() => {
          this._flushing = false;
        });
    } catch {
      this._flushing = false;
    }
  }
}
