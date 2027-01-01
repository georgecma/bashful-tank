import * as THREE from 'three';

/**
 * Cologne-combat ambient war THEATER (round 4, item 3). Active only during the Cologne fight (from
 * the first alert until the stage clears). Purely atmospheric — it NEVER damages anyone, NEVER shakes
 * the camera, and reuses the existing explosion/particle FX + crater system so it respects the wreck
 * & particle pools. Torn down with the stage (the owner disposes it on stage load / clear).
 *
 *  (a) Sporadic OFF-PATH mortar strikes: every ~6–12 s a shell whistles in and detonates at a random
 *      point kept ≥12 u from the player and ≥8 u from friendlies (theater, not threat). Warning ring +
 *      falling shell + explosion + brief smoke + a persistent crater.
 *  (b) Occasional distant BARRAGE: 2–3 simultaneous far impacts near the map edges with tall smoke
 *      columns.
 *  (c) Drifting battle HAZE/dust wisps over the streets (cheap flat sprite planes).
 *  (d) Sporadic ambient war AUDIO (distant artillery thumps, faint far MG chatter, shell whistles)
 *      synthesized in sfx.js — all low in the mix.
 */
export class AmbientBattle {
  constructor(game) {
    this.game = game;
    this.scene = game.gameScene.scene;
    this.combat = game.combat;
    this.world = game.world;
    this.sfx = game.sfx;

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.time = 0;
    this.emitting = true; // owner flips false once the boss is down (stage clearing)
    this.mortarTimer = 3.5 + Math.random() * 4;
    this.barrageTimer = 16 + Math.random() * 10;
    this.artyTimer = 2.5 + Math.random() * 4;
    this.mgTimer = 7 + Math.random() * 6;

    this._pending = []; // { at, x, z, scale, barrage, shell, ring }
    this._haze = [];
    this._disposed = false;

    this._ringGeo = new THREE.RingGeometry(0.7, 1.0, 28);
    this._shellGeo = new THREE.SphereGeometry(0.28, 8, 6);
    this._shellMat = new THREE.MeshBasicMaterial({ color: 0x20201c });

    this._buildHaze();
  }

  // ---- Haze / dust wisps drifting over the streets --------------------------------------------
  _buildHaze() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    const gr = x.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(180,172,158,0.5)');
    gr.addColorStop(0.5, 'rgba(160,150,136,0.22)');
    gr.addColorStop(1, 'rgba(150,140,126,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this._hazeTex = tex;
    const half = (this.world.stage && this.world.stage.mapHalfSize) || 60;
    const geo = new THREE.PlaneGeometry(24, 24);
    for (let i = 0; i < 7; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: tex, transparent: true, opacity: 0.08 + Math.random() * 0.06,
        depthWrite: false, fog: true, color: 0xb8b0a2,
      });
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = Math.random() * Math.PI;
      const x0 = (Math.random() * 2 - 1) * (half - 12);
      const z0 = (Math.random() * 2 - 1) * (half - 12);
      m.position.set(x0, 1.4 + Math.random() * 1.2, z0);
      m.renderOrder = 4;
      this.group.add(m);
      this._haze.push({ mesh: m, mat, driftX: (Math.random() - 0.5) * 0.6, driftZ: (Math.random() - 0.5) * 0.4, half });
    }
  }

  _updateHaze(dt) {
    for (const h of this._haze) {
      const p = h.mesh.position;
      p.x += h.driftX * dt;
      p.z += h.driftZ * dt;
      const lim = h.half - 4;
      if (p.x > lim) p.x = -lim; else if (p.x < -lim) p.x = lim;
      if (p.z > lim) p.z = -lim; else if (p.z < -lim) p.z = lim;
      h.mesh.rotation.z += dt * 0.04;
    }
  }

  // ---- Target selection: off-path, clear of the player & friendlies ---------------------------
  _pickTarget({ edge = false } = {}) {
    const half = ((this.world.stage && this.world.stage.mapHalfSize) || 60) - 8;
    const px = this.game.playerPos.x, pz = this.game.playerPos.z;
    const friendlies = this.game.friendlyInfantry || [];
    for (let tries = 0; tries < 12; tries++) {
      let x, z;
      if (edge) {
        // near a random map edge
        if (Math.random() < 0.5) { x = (Math.random() < 0.5 ? -1 : 1) * (half - Math.random() * 6); z = (Math.random() * 2 - 1) * half; }
        else { z = (Math.random() < 0.5 ? -1 : 1) * (half - Math.random() * 6); x = (Math.random() * 2 - 1) * half; }
      } else {
        x = (Math.random() * 2 - 1) * half;
        z = (Math.random() * 2 - 1) * half;
      }
      if (Math.hypot(x - px, z - pz) < 12) continue; // ALWAYS ≥12 from the player
      let nearFriendly = false;
      for (const f of friendlies) {
        if (f.alive && Math.hypot(x - f.pos.x, z - f.pos.z) < 8) { nearFriendly = true; break; }
      }
      if (nearFriendly) continue;
      return { x, z };
    }
    return null;
  }

  _scheduleStrike(x, z, { barrage = false } = {}) {
    const warn = 0.95 + Math.random() * 0.35;
    // Warning ring on the ground.
    const ringMat = new THREE.MeshBasicMaterial({
      color: barrage ? 0xffb030 : 0xff5030, transparent: true, opacity: 0.7,
      side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
    });
    const ring = new THREE.Mesh(this._ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, this.world.getGroundHeight ? this.world.getGroundHeight(x, z) + 0.06 : 0.06, z);
    ring.scale.setScalar(barrage ? 4.5 : 3.2);
    this.group.add(ring);
    // Falling shell streak (whistles in from high up).
    const shell = new THREE.Mesh(this._shellGeo, this._shellMat);
    shell.position.set(x + (Math.random() - 0.5) * 2, 42, z + 6);
    this.group.add(shell);
    // Whistle now.
    this.sfx.playShellWhistle();
    this._pending.push({
      at: this.time + warn, born: this.time, warn, x, z, barrage,
      ring, ringMat, shell,
      sx: shell.position.x, sy: shell.position.y, sz: shell.position.z,
    });
  }

  _detonate(p) {
    const gy = this.world.getGroundHeight ? this.world.getGroundHeight(p.x, p.z) : 0;
    const pos = new THREE.Vector3(p.x, gy + 0.3, p.z);
    // Reuse the standard explosion FX (NO shake — we never call addShake).
    this.combat.spawnExplosion(pos, p.barrage ? 1.3 : 0.9, false);
    if (this.world.addCrater) this.world.addCrater(p.x, p.z, p.barrage ? 2.6 : 1.8);
    // Smoke: a brief column (taller for barrage impacts).
    const puffs = p.barrage ? 16 : 7;
    for (let i = 0; i < puffs; i++) {
      this.combat._spawnParticle({
        pos: new THREE.Vector3(p.x + (Math.random() - 0.5) * 1.6, gy + 0.5, p.z + (Math.random() - 0.5) * 1.6),
        vel: new THREE.Vector3((Math.random() - 0.5) * 1.2, (p.barrage ? 3.2 : 2.0) + Math.random() * 2.4, (Math.random() - 0.5) * 1.2),
        color: Math.random() > 0.5 ? 0x2c2824 : 0x3a342d,
        scale: (p.barrage ? 1.6 : 1.1) + Math.random() * 1.2,
        life: (p.barrage ? 1.6 : 1.0) + Math.random() * 0.8,
        grow: 2.6, gravity: -0.6,
      });
    }
    // Distant impact thump (quiet; barrage a touch louder).
    this.sfx.playAmbientArtillery(p.barrage ? 1.1 : 0.7);
  }

  _disposePending(p) {
    this.group.remove(p.ring); p.ringMat.dispose();
    this.group.remove(p.shell);
  }

  setEmitting(on) { this.emitting = on; }

  update(dt) {
    if (this._disposed) return;
    this.time += dt;
    this._updateHaze(dt);

    // Resolve pending strikes: animate falling shell + shrinking ring, detonate on schedule.
    for (let i = this._pending.length - 1; i >= 0; i--) {
      const p = this._pending[i];
      const frac = Math.min(1, (this.time - p.born) / p.warn);
      if (p.shell) {
        const gy = (this.world.getGroundHeight ? this.world.getGroundHeight(p.x, p.z) : 0) + 0.3;
        p.shell.position.set(
          p.sx + (p.x - p.sx) * frac,
          p.sy + (gy - p.sy) * frac * frac,
          p.sz + (p.z - p.sz) * frac
        );
      }
      p.ringMat.opacity = 0.7 * (1 - frac * 0.5);
      p.ring.scale.setScalar((p.barrage ? 4.5 : 3.2) * (1 - 0.55 * frac));
      if (this.time >= p.at) {
        this._detonate(p);
        this._disposePending(p);
        this._pending.splice(i, 1);
      }
    }

    if (!this.emitting) return; // boss down → stop scheduling new strikes; existing FX finish/fade

    this.mortarTimer -= dt;
    if (this.mortarTimer <= 0) {
      this.mortarTimer = 6 + Math.random() * 6;
      const t = this._pickTarget();
      if (t) this._scheduleStrike(t.x, t.z);
    }

    this.barrageTimer -= dt;
    if (this.barrageTimer <= 0) {
      this.barrageTimer = 18 + Math.random() * 14;
      const n = 2 + Math.floor(Math.random() * 2); // 2–3
      for (let k = 0; k < n; k++) {
        const t = this._pickTarget({ edge: true });
        if (t) this._scheduleStrike(t.x, t.z, { barrage: true });
      }
    }

    this.artyTimer -= dt;
    if (this.artyTimer <= 0) {
      this.artyTimer = 5 + Math.random() * 10;
      this.sfx.playAmbientArtillery(0.7);
    }

    this.mgTimer -= dt;
    if (this.mgTimer <= 0) {
      this.mgTimer = 8 + Math.random() * 9;
      this.sfx.playAmbientMG();
    }
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    for (const p of this._pending) this._disposePending(p);
    this._pending = [];
    for (const h of this._haze) { h.mat.dispose(); }
    this._haze = [];
    if (this._hazeTex) this._hazeTex.dispose();
    this._ringGeo.dispose();
    this._shellGeo.dispose();
    this._shellMat.dispose();
    this.scene.remove(this.group);
  }
}
