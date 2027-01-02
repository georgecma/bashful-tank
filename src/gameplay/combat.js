import * as THREE from 'three';
import { makeStyledMaterial, gradeArtColor } from '../engine/scene.js';

/**
 * Disposes every geometry in an Object3D subtree, used by the stage-teardown paths (enemy clear,
 * wreck disposal, friendly removal). Materials are intentionally LEFT ALONE: model materials are
 * overwhelmingly shared/cached module-level (plushUtils `_matCache` / `getPlushMaterial`, the axis
 * camo + Balkenkreuz texture caches), so disposing them would churn the shader/texture cache every
 * teardown. Geometry is the leak that matters (per-instance vehicle bodies, ~118 geos/enemy, never
 * freed). Disposing a geometry that a module cache still references is safe: three.js re-uploads it
 * synchronously the next time it is rendered (dispose frees only the GPU buffer; the CPU attribute
 * data is retained), so shared critter head/ear geometries survive and rebuild cleanly.
 */
export function disposeSubtreeGeometry(root) {
  if (!root) return;
  root.traverse((o) => {
    if (o.geometry && o.geometry.dispose) o.geometry.dispose();
  });
}

/**
 * Handles ballistic shells (152mm player HE + enemy rounds + arcing Owl mortars),
 * explosive splash damage, vibrant cartoon-realism particles, and glowing field pickups!
 */
export class CombatSystem {
  constructor(scene, sfx) {
    this.scene = scene;
    this.sfx = sfx;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.projectiles = [];
    this.particles = [];
    this._particlePool = []; // retired {mesh, mat} reused by _spawnParticle (kills per-particle GC churn)
    this.pickups = [];
    this.dangerRings = [];
    this._deflections = []; // short-lived deflected-shell tracers (CoH-style ricochet read)

    // Hit-location-dependent tank wrecks (cook-off hulks, burning wrecks, bailed crews, breakup
    // debris). Purely cosmetic & NON-COLLIDING — they live outside `this.enemies`, so shells and
    // ramming pass straight through. Hard-capped for 60 FPS; oldest death retired first.
    this.wreckGroup = new THREE.Group();
    this.scene.add(this.wreckGroup);
    this.wrecks = [];
    this.MAX_WRECKS = 8;
    // Simple plush infantry deaths (fall over + fade). Own lightweight list so they animate after
    // the soldier has left this.enemies. No gore, no wreck collider — it's a family game.
    this._infantryDeaths = [];
    // Solid wreck collision circles, rebuilt in place each frame (ForestWorld.wreckColliders shares
    // this reference, so the array must only ever be mutated, never reassigned).
    this.solidWreckColliders = [];

    // Shared geometries & materials for crisp 60 FPS WWII tank shells & particles
    this.particleGeo = new THREE.DodecahedronGeometry(0.32, 0);
    this.ringGeo = new THREE.RingGeometry(0.75, 1.0, 24);
    this.debrisGeo = new THREE.DodecahedronGeometry(0.5, 0);
    this._initShellAssets();
  }

  _initShellAssets() {
    this.shellAssets = {
      steelDark: makeStyledMaterial(0x2d3236, { roughness: 0.42, metalness: 0.65 }),
      heOlive: makeStyledMaterial(0x4a5738, { roughness: 0.48, metalness: 0.48 }),
      brass: makeStyledMaterial(0xe3b84b, { roughness: 0.3, metalness: 0.72 }),
      copper: makeStyledMaterial(0xc86d3b, { roughness: 0.38, metalness: 0.65 }),
      mortarBody: makeStyledMaterial(0x52574c, { roughness: 0.52, metalness: 0.45 }),
      // Tracers are self-lit MeshBasicMaterials (not via makeStyledMaterial); grade their color
      // so tracer streaks carry the mood too (identity when no treatment is active).
      tracerGold: new THREE.MeshBasicMaterial({ color: gradeArtColor(0xffe478), transparent: true, opacity: 0.92 }),
      tracerSuper: new THREE.MeshBasicMaterial({ color: gradeArtColor(0xff8c24), transparent: true, opacity: 0.95 }),
      tracerRed: new THREE.MeshBasicMaterial({ color: gradeArtColor(0xff453a), transparent: true, opacity: 0.92 }),
      tracerAmber: new THREE.MeshBasicMaterial({ color: gradeArtColor(0xffcc55), transparent: true, opacity: 0.9 }),
      tracerAlly: new THREE.MeshBasicMaterial({ color: gradeArtColor(0x7ef79c), transparent: true, opacity: 0.94 }),
      tracerCore: new THREE.MeshBasicMaterial({ color: gradeArtColor(0xfffce0) }),
    };
  }

  /**
   * Builds a recognizable 3D WWII projectile oriented along local +Z
   * (so lookAt(pos + vel) naturally pitches it along its ballistic arc!).
   */
  _createShellMesh(kind) {
    const a = this.shellAssets;
    const g = new THREE.Group();

    if (kind === 'he152' || kind === 'super_he') {
      const s = kind === 'super_he' ? 1.32 : 1.08;
      // Chunky Soviet 152mm OF-530 HE shell body
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16 * s, 0.17 * s, 0.68 * s, 12),
        kind === 'super_he' ? a.brass : a.heOlive
      );
      body.rotation.x = Math.PI / 2;
      g.add(body);

      // Tapered ogive nose cone
      const nose = new THREE.Mesh(
        new THREE.ConeGeometry(0.16 * s, 0.38 * s, 12),
        kind === 'super_he' ? a.copper : a.steelDark
      );
      nose.rotation.x = Math.PI / 2;
      nose.position.z = 0.53 * s;
      g.add(nose);

      // Shiny brass nose fuze tip
      const fuze = new THREE.Mesh(new THREE.ConeGeometry(0.055 * s, 0.14 * s, 8), a.brass);
      fuze.rotation.x = Math.PI / 2;
      fuze.position.z = 0.74 * s;
      g.add(fuze);

      // Twin copper driving bands around the shell waist
      for (const bz of [-0.14, 0.06]) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.178 * s, 0.178 * s, 0.07 * s, 12), a.copper);
        band.rotation.x = Math.PI / 2;
        band.position.z = bz * s;
        g.add(band);
      }

      // Glowing hot tracer flame tail!
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.16 * s, 1.05 * s, 10),
        kind === 'super_he' ? a.tracerSuper : a.tracerGold
      );
      flame.rotation.x = -Math.PI / 2;
      flame.position.z = -0.84 * s;
      g.add(flame);

      const core = new THREE.Mesh(new THREE.ConeGeometry(0.08 * s, 0.58 * s, 8), a.tracerCore);
      core.rotation.x = -Math.PI / 2;
      core.position.z = -0.6 * s;
      g.add(core);
      return g;
    }

    if (kind === 'rocket380') {
      // Colossal Sturmtiger 380mm RW 61 rocket projectile!
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 1.12, 14), a.steelDark);
      body.rotation.x = Math.PI / 2;
      g.add(body);

      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10), a.copper);
      nose.scale.set(1, 1, 1.25);
      nose.position.z = 0.56;
      g.add(nose);

      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.22, 14), a.brass);
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.z = -0.62;
      g.add(nozzle);

      // Roaring rocket motor exhaust cone
      const plume = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.85, 12), a.tracerSuper);
      plume.rotation.x = -Math.PI / 2;
      plume.position.z = -1.62;
      g.add(plume);

      const core = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.0, 10), a.tracerCore);
      core.rotation.x = -Math.PI / 2;
      core.position.z = -1.2;
      g.add(core);
      return g;
    }

    if (kind === 'nebel_rocket') {
      // Iconic WWII 15 cm Wurfgranate 41 Nebelwerfer rocket with roaring flame plume & venturi nozzle!
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.145, 1.08, 12), a.heOlive);
      body.rotation.x = Math.PI / 2;
      g.add(body);

      // Yellow-ochre HE warhead identification band near forward motor collar
      const heBand = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.152, 0.14, 12), a.brass);
      heBand.rotation.x = Math.PI / 2;
      heBand.position.z = 0.24;
      g.add(heBand);

      // Pointed ballistic warhead nose cone + brass percussion fuze tip
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 12), a.steelDark);
      nose.rotation.x = Math.PI / 2;
      nose.position.z = 0.74;
      g.add(nose);

      const fuze = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.13, 8), a.brass);
      fuze.rotation.x = Math.PI / 2;
      fuze.position.z = 0.99;
      g.add(fuze);

      // Rear flared steel spin-stabilized venturi rocket nozzle collar
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.125, 0.18, 12), a.steelDark);
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.z = -0.61;
      g.add(nozzle);

      // Long roaring bright orange-gold rocket motor exhaust plume + white-hot core!
      const plume = new THREE.Mesh(new THREE.ConeGeometry(0.19, 1.75, 10), a.tracerSuper);
      plume.rotation.x = -Math.PI / 2;
      plume.position.z = -1.55;
      g.add(plume);

      const core = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.95, 8), a.tracerCore);
      core.rotation.x = -Math.PI / 2;
      core.position.z = -1.16;
      g.add(core);
      return g;
    }

    if (kind === 'mortar') {
      // Authentic WWII finned 105mm mortar bomb!
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), a.mortarBody);
      body.scale.set(1, 1, 1.85);
      g.add(body);

      const fuze = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 8), a.brass);
      fuze.rotation.x = Math.PI / 2;
      fuze.position.z = 0.38;
      g.add(fuze);

      const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.42, 8), a.steelDark);
      boom.rotation.x = Math.PI / 2;
      boom.position.z = -0.44;
      g.add(boom);

      // 4 tail stabilizer fins
      for (let f = 0; f < 4; f++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.26, 0.22), a.steelDark);
        fin.position.z = -0.58;
        fin.rotation.z = (f * Math.PI) / 2;
        g.add(fin);
      }

      const glow = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.55, 8), a.tracerRed);
      glow.rotation.x = -Math.PI / 2;
      glow.position.z = -0.88;
      g.add(glow);
      return g;
    }

    if (kind === 'heavy' || kind === 'at') {
      // Sleek elongated WWII German AP / HVAP shell with bright crimson-orange tracer tail!
      const s = kind === 'heavy' ? 1.05 : 0.92;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * s, 0.12 * s, 0.62 * s, 10), a.steelDark);
      body.rotation.x = Math.PI / 2;
      g.add(body);

      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11 * s, 0.36 * s, 10), a.copper);
      tip.rotation.x = Math.PI / 2;
      tip.position.z = 0.48 * s;
      g.add(tip);

      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.126 * s, 0.126 * s, 0.06 * s, 10), a.brass);
      band.rotation.x = Math.PI / 2;
      band.position.z = -0.14 * s;
      g.add(band);

      const tail = new THREE.Mesh(
        new THREE.ConeGeometry(0.11 * s, 1.15 * s, 8),
        kind === 'at' ? a.tracerRed : a.tracerSuper
      );
      tail.rotation.x = -Math.PI / 2;
      tail.position.z = -0.85 * s;
      g.add(tail);

      const core = new THREE.Mesh(new THREE.ConeGeometry(0.055 * s, 0.6 * s, 8), a.tracerCore);
      core.rotation.x = -Math.PI / 2;
      core.position.z = -0.58 * s;
      g.add(core);
      return g;
    }

    if (kind === 'ally45') {
      // Soviet 45mm 20-K AP tracer round (crisp emerald-gold Soviet wingman tracer!)
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.44, 10), a.steelDark);
      body.rotation.x = Math.PI / 2;
      g.add(body);

      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.26, 10), a.brass);
      tip.rotation.x = Math.PI / 2;
      tip.position.z = 0.34;
      g.add(tip);

      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.95, 8), a.tracerAlly);
      tail.rotation.x = -Math.PI / 2;
      tail.position.z = -0.68;
      g.add(tail);

      const core = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.48, 8), a.tracerCore);
      core.rotation.x = -Math.PI / 2;
      core.position.z = -0.44;
      g.add(core);
      return g;
    }

    // Small-caliber 20mm autocannon tracer dart
    const dart = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.34, 8), a.brass);
    dart.rotation.x = Math.PI / 2;
    dart.position.z = 0.12;
    g.add(dart);

    const streak = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.85, 8), a.tracerAmber);
    streak.rotation.x = -Math.PI / 2;
    streak.position.z = -0.45;
    g.add(streak);
    return g;
  }

  clear() {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    for (const wreck of this.wrecks) this._disposeWreck(wreck);
    this.wrecks = [];
    for (const d of this._infantryDeaths) this._disposeInfantryDeath(d);
    this._infantryDeaths = [];
    this.solidWreckColliders.length = 0; // in place — ForestWorld shares this reference
    this.projectiles = [];
    this.particles = [];
    this._deflections = [];
    this.pickups = [];
    this.dangerRings = [];
  }

  /**
   * Fires the KV-2's iconic 152mm High-Explosive howitzer shell!
   * When targetDist is provided (e.g. mouse aim reticle), computes a crisp
   * ballistic arc that lands right on target while still detonating on direct hits.
   */
  firePlayerShell(origin, dir, { damage, splashRadius, isSuperHE, targetDist = null }) {
    const kind = isSuperHE ? 'super_he' : 'he152';
    const mesh = this._createShellMesh(kind);
    mesh.position.copy(origin);
    this.group.add(mesh);

    const speed = isSuperHE ? 42 : 38;
    const gravity = 14.5;
    let vy = 2.6;
    let maxLife = 1.65;

    if (targetDist !== null) {
      const clampedDist = Math.max(5, Math.min(46, targetDist));
      const flightTime = clampedDist / speed;
      // Solve y(t) = origin.y + vy*t - 0.5*g*t^2 = 0.2
      vy = (0.2 - origin.y + 0.5 * gravity * flightTime * flightTime) / flightTime;
      maxLife = flightTime + 0.12;
    }

    const vel = new THREE.Vector3(dir.x * speed, vy, dir.z * speed);
    mesh.lookAt(origin.x + vel.x, origin.y + vel.y, origin.z + vel.z);

    this.projectiles.push({
      owner: 'player',
      kind,
      originPos: origin.clone(),
      mesh,
      pos: origin.clone(),
      vel,
      gravity,
      damage,
      splashRadius,
      life: maxLife,
      smokeTimer: 0,
    });

    // Big muzzle flash + smoke ring burst!
    this.spawnMuzzleFlash(origin, dir, isSuperHE ? 1.5 : 1.15);
    this.sfx.playCannonBoom(isSuperHE);
  }

  /**
   * Fires an allied Soviet BT-7 45mm 20-K AP round at an Axis enemy!
   */
  fireAllyShell(
    origin,
    targetOrDir,
    {
      damage = 28,
      speed = 31,
      splashRadius = 1.4,
      sourceKind = 'ally45',
      originPos = null,
      isDir = false,
      isScriptedAlly = false,
      targetDist = null,
    } = {}
  ) {
    const dir = isDir
      ? targetOrDir.clone().setY(0)
      : new THREE.Vector3(targetOrDir.x - origin.x, 0, targetOrDir.z - origin.z);
    if (dir.lengthSq() < 0.001) return;
    dir.normalize();

    const meshKind = sourceKind === 'ally152' ? 'he152' : 'ally45';
    const mesh = this._createShellMesh(meshKind);
    let gravity = 0;
    let vy = 0;
    let life = 1.55;
    if (targetDist !== null) {
      gravity = 14.5;
      const clampedDist = Math.max(4.5, Math.min(44, targetDist));
      const flightTime = clampedDist / speed;
      vy = (0.2 - origin.y + 0.5 * gravity * flightTime * flightTime) / flightTime;
      life = flightTime + 0.14;
    }
    const vel = new THREE.Vector3(dir.x * speed, vy, dir.z * speed);
    mesh.position.copy(origin);
    mesh.lookAt(origin.x + vel.x, origin.y + vel.y, origin.z + vel.z);
    this.group.add(mesh);

    this.projectiles.push({
      owner: 'ally',
      kind: meshKind,
      sourceKind,
      isScriptedAlly: !!isScriptedAlly,
      originPos: originPos ? originPos.clone() : origin.clone(),
      mesh,
      pos: origin.clone(),
      vel,
      gravity,
      damage,
      splashRadius,
      life,
      smokeTimer: 0,
    });
    this.spawnMuzzleFlash(origin, dir, sourceKind === 'ally152' ? 0.88 : 0.56);
    this.sfx.playAllyShot?.();
  }

  /**
   * Fires enemy projectile (direct AP/autocannon shell, finned mortar bomb, or Sturmtiger 380mm rocket).
   */
  fireEnemyShot(
    origin,
    targetPos,
    { kind = 'light', caliber = 'small', caliberLabel = '20mm', damage = 12, speed = 24, splash = 0, arcToGround = false, suppress = false }
  ) {
    const dir = new THREE.Vector3(targetPos.x - origin.x, 0, targetPos.z - origin.z);
    const dist = Math.max(0.1, dir.length());
    dir.normalize();

    if (kind === 'mortar' || kind === 'rocket380' || kind === 'nebel_rocket') {
      const isRocket = kind === 'rocket380';
      const isNebel = kind === 'nebel_rocket';
      const grav = isRocket ? 16 : isNebel ? 18 : 22;
      const flightTime = Math.max(
        isRocket ? 1.45 : isNebel ? 1.15 : 1.05,
        Math.min(isRocket ? 2.25 : 1.9, dist / (isRocket ? 17 : isNebel ? 19 : 20))
      );
      // Solve y(t) = origin.y + vy*t - 0.5*g*t^2 = 0.2 so high muzzles still land dead-center on the warning ring
      const vy = (0.2 - origin.y + 0.5 * grav * flightTime * flightTime) / flightTime;
      const vx = (targetPos.x - origin.x) / flightTime;
      const vz = (targetPos.z - origin.z) / flightTime;

      const mesh = this._createShellMesh(kind);
      mesh.position.copy(origin);
      mesh.lookAt(origin.x + vx, origin.y + vy, origin.z + vz);
      this.group.add(mesh);

      // Telegraph landing spot with pulsing red warning ring!
      const ringMat = new THREE.MeshBasicMaterial({
        color: isRocket ? 0xff2a1a : isNebel ? 0xff5a24 : 0xff3b30,
        transparent: true,
        opacity: isRocket ? 0.72 : 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(this.ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(targetPos.x, 0.08, targetPos.z);
      ring.scale.set(splash, splash, 1);
      this.group.add(ring);

      this.projectiles.push({
        owner: 'enemy',
        kind,
        caliber: 'top',
        caliberLabel,
        originPos: origin.clone(),
        mesh,
        ring,
        pos: origin.clone(),
        vel: new THREE.Vector3(vx, vy, vz),
        gravity: grav,
        damage,
        splashRadius: splash,
        life: flightTime + 0.3,
        smokeTimer: 0,
        suppress,
      });
      this.spawnMuzzleFlash(origin, dir, isRocket ? 1.45 : isNebel ? 1.1 : 0.85);
      this.sfx.playEnemyShot(isRocket ? 'heavy' : 'mortar');
      return;
    }

    const mesh = this._createShellMesh(kind);
    const flightT = Math.max(0.35, dist / speed);
    let gravity = 0;
    let directVy = origin.y > 1.8 ? Math.max(-1.6, (1.5 - origin.y) / flightT) : 0;
    let life = 2.4;
    if (arcToGround) {
      gravity = 14.5;
      const clampedT = Math.max(0.25, Math.min(1.6, dist / speed));
      directVy = (0.2 - origin.y + 0.5 * gravity * clampedT * clampedT) / clampedT;
      life = clampedT + 0.14;
    }
    const vel = new THREE.Vector3(dir.x * speed, directVy, dir.z * speed);
    mesh.position.copy(origin);
    mesh.lookAt(origin.x + vel.x, origin.y + vel.y, origin.z + vel.z);
    this.group.add(mesh);

    this.projectiles.push({
      owner: 'enemy',
      kind,
      caliber,
      caliberLabel,
      originPos: origin.clone(),
      mesh,
      pos: origin.clone(),
      vel,
      gravity,
      damage,
      splashRadius: splash,
      life,
      smokeTimer: 0,
      suppress,
    });
    this.spawnMuzzleFlash(origin, dir, kind === 'heavy' ? 1.05 : kind === 'at' ? 0.72 : 0.42);
    this.sfx.playEnemyShot(kind === 'heavy' ? 'heavy' : 'light');
  }

  spawnMuzzleFlash(pos, dir, scale = 1) {
    for (let i = 0; i < 12; i++) {
      const isFire = i < 6;
      this._spawnParticle({
        pos: pos.clone().addScaledVector(dir, 0.25),
        vel: new THREE.Vector3(
          dir.x * (5 + Math.random() * 7) + (Math.random() - 0.5) * 4,
          1.2 + Math.random() * 2.5,
          dir.z * (5 + Math.random() * 7) + (Math.random() - 0.5) * 4
        ),
        color: isFire ? (Math.random() > 0.4 ? 0xffb838 : 0xfff3a8) : 0x9aa092,
        scale: (isFire ? 0.85 : 0.75) * scale,
        life: isFire ? 0.22 : 0.52,
        grow: isFire ? 1.8 : 2.2,
        gravity: isFire ? 0 : -1.5,
      });
    }
  }

  spawnExplosion(pos, scale = 1.0, isSuper = false) {
    const count = Math.round(18 * scale);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = (2.5 + Math.random() * 8.5) * scale;
      const isCore = i < count * 0.48;
      this._spawnParticle({
        pos: new THREE.Vector3(pos.x, pos.y + 0.35, pos.z),
        vel: new THREE.Vector3(
          Math.cos(angle) * spd,
          2.5 + Math.random() * 6.5 * scale,
          Math.sin(angle) * spd
        ),
        color: isCore
          ? isSuper
            ? 0xffcf40
            : Math.random() > 0.4
              ? 0xff7722
              : 0xffe066
          : Math.random() > 0.35
            ? 0x45423d
            : 0x7c766e,
        scale: (isCore ? 1.1 : 1.25) * scale,
        life: (isCore ? 0.34 : 0.78) + Math.random() * 0.25,
        grow: isCore ? 1.5 : 2.1,
        gravity: isCore ? 2 : -1.8,
      });
    }
    this.sfx.playExplosion(scale);
  }

  // ---- Hit-location tank deaths & wreck lifecycle ---------------------------
  // `deathType` is picked in main.js via chooseTankDeath (models/tankDeath.js). This method
  // owns the matching vibrant-cartoon FX + the persistent wreck. Returns a camera-shake amount.
  spawnTankDeath(enemy, deathType, { world = null, playerPos = null, isSuper = false } = {}) {
    const root = enemy.root;
    const pos = enemy.pos;
    const groundY = world && world.getGroundHeight ? world.getGroundHeight(pos.x, pos.z) : 0;

    // Live HUD bits no longer animate on a dead hull.
    for (const k of ['hpBarGroup', 'labelSprite', 'bossRingGroup']) {
      if (enemy[k]) enemy[k].visible = false;
    }

    // Re-home the whole destroyed model into the non-colliding wreck layer (keeps world transform).
    root.updateWorldMatrix(true, true);
    this.wreckGroup.attach(root);

    // Decouple the wreck's materials from live enemies: critter builders CACHE shared
    // geometries/materials module-level (ears, eye rims, helmets...), so charring/fading the
    // originals would corrupt living units of the same type. Clones are wreck-owned and safe
    // to mutate + dispose. (Shared cached GEOMETRIES are never disposed — see _disposeWreck.)
    this._cloneWreckMaterials(root);

    const wreck = {
      deathType,
      age: 0,
      life: 22 + Math.random() * 5, // 22–27s: solid obstacle, then fades (AI can never be wedged)
      fadeTime: 4.0,
      // Solid-obstacle circle (blocks player + enemies until shot away / faded). hp = HE hits to clear.
      x: pos.x,
      z: pos.z,
      radius: Math.max(1.7, (enemy.radius || 2) * 1.05),
      hp: 2,
      solid: true,
      groundY,
      hullBaseY: root.position.y, // rest height for the fade-out sink (breakup lowers it)
      parts: [{ obj: root, mode: 'hull' }],
      charMats: this._collectCharMats(root),
      charTarget: new THREE.Color(0x141009),
      charRate: 0,
      smoke: null,
      fire: null,
      secondBlast: null,
      hullLurch: null,
    };

    const shakeByType = { bail: 0.5, burning: 0.6, cookoff: 1.0, breakup: 1.25 };

    if (deathType === 'cookoff') {
      this.spawnExplosion(pos, isSuper ? 1.7 : 1.4, true);
      this._spawnFireJet(pos, groundY, 1.3);
      this._flingTurret(enemy, wreck, groundY);
      wreck.charRate = 0.95;
      wreck.smoke = { kind: 'dark', timer: 0, interval: 0.05, duration: 7.5 };
      wreck.fire = { timer: 0, interval: 0.07, duration: 6.0 };
      wreck.secondBlast = { at: 0.16, done: false }; // ammo rack cooks off a beat later
      this.sfx.playMetalCrunch?.();
    } else if (deathType === 'burning') {
      this.spawnExplosion(pos, 1.1, false);
      wreck.charRate = 0.8;
      wreck.smoke = { kind: 'dark', timer: 0, interval: 0.055, duration: 9.0 };
      wreck.fire = { timer: 0, interval: 0.08, duration: 7.0 };
    } else if (deathType === 'bail') {
      this.spawnExplosion(pos, 0.72, false);
      wreck.charRate = 0.22; // only lightly scorched — a survivable knock-out
      wreck.smoke = { kind: 'grey', timer: 0, interval: 0.12, duration: 5.0 };
      this._bailCrew(enemy, wreck, groundY, playerPos);
      wreck.hullLurch = {
        t: 0,
        baseX: root.rotation.x,
        baseZ: root.rotation.z,
        roll: (Math.random() - 0.5) * 0.3,
        pitch: -0.14,
      };
    } else if (deathType === 'breakup') {
      const bigScale = enemy.isBoss || enemy.isStarFortCore ? 2.4 : 1.8;
      this.spawnExplosion(pos, bigScale, true);
      // Rupture the hull visibly: pancake it, tilt it, sink it into its own crater —
      // an intact silhouette with debris around it doesn't read as "broken up".
      root.scale.y *= 0.5;
      root.rotation.x += (Math.random() - 0.5) * 0.3;
      root.rotation.z += (Math.random() - 0.5) * 0.4;
      root.position.y = groundY - 0.35;
      wreck.hullBaseY = root.position.y;
      this._spawnBreakup(enemy, wreck, groundY);
      if (world && world.addCrater) world.addCrater(pos.x, pos.z, enemy.isBoss ? 4.2 : 2.9);
      wreck.charRate = 1.1;
      wreck.smoke = { kind: 'dark', timer: 0, interval: 0.06, duration: 7.0 };
      wreck.fire = { timer: 0, interval: 0.09, duration: 5.0 };
      this.sfx.playMetalCrunch?.();
    }

    this._addWreck(wreck);
    return shakeByType[deathType] ?? 0.5;
  }

  // Catastrophic ammo cook-off: detach the real turret and fling it on a spinning ballistic arc.
  _flingTurret(enemy, wreck, groundY) {
    const turret = enemy.turret;
    if (!turret) return;
    let hasMesh = false;
    turret.traverse((o) => {
      if (o.isMesh) hasMesh = true;
    });
    turret.updateWorldMatrix(true, true);
    this.wreckGroup.attach(turret);
    if (!hasMesh) {
      // Casemate vehicles have a near-empty turret group — give the blast something to throw.
      const chunkMat = makeStyledMaterial(0x2d2a26, { roughness: 0.7, metalness: 0.42 });
      chunkMat.userData.wreckClone = true; // wreck-owned, disposed with the wreck
      const chunk = new THREE.Mesh(this.debrisGeo, chunkMat);
      chunk.scale.setScalar(Math.max(0.6, enemy.radius * 0.7));
      turret.add(chunk);
    }
    const dir = Math.random() * Math.PI * 2;
    const horiz = 2.5 + Math.random() * 2.5;
    wreck.parts.push({
      obj: turret,
      mode: 'turret',
      vel: new THREE.Vector3(Math.cos(dir) * horiz, 8.5 + Math.random() * 2.5, Math.sin(dir) * horiz),
      angVel: new THREE.Vector3((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 10),
      grounded: false,
      restY: groundY + 0.5,
    });
    for (const cm of this._collectCharMats(turret)) wreck.charMats.push(cm);
  }

  // Knocked out, crew survives: the plush commander(s) bail and scamper off-screen.
  _bailCrew(enemy, wreck, groundY, playerPos) {
    let crew = (enemy.commanders || []).map((c) => c.obj).filter(Boolean).slice(0, 2);
    if (crew.length === 0) {
      // No tagged commander (rare) — synthesize a tiny plush blob so the charm moment still lands.
      const blob = new THREE.Group();
      const blobMat = makeStyledMaterial(0xcf9a5a, { roughness: 0.85 });
      blobMat.userData.wreckClone = true;
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), blobMat);
      body.userData.wreckOwnedGeo = true;
      blob.add(body);
      blob.position.set(enemy.pos.x, groundY + 0.4, enemy.pos.z);
      this.wreckGroup.add(blob);
      crew = [blob];
    }
    for (const obj of crew) {
      obj.updateWorldMatrix(true, true);
      this.wreckGroup.attach(obj);
      let dx;
      let dz;
      if (playerPos) {
        dx = obj.position.x - playerPos.x;
        dz = obj.position.z - playerPos.z;
      } else {
        const a = Math.random() * Math.PI * 2;
        dx = Math.cos(a);
        dz = Math.sin(a);
      }
      const len = Math.hypot(dx, dz) || 1;
      dx /= len;
      dz /= len;
      const splay = (Math.random() - 0.5) * 0.9;
      const ca = Math.cos(splay);
      const sa = Math.sin(splay);
      // Scale the plush crewman UP for the scamper — at gameplay zoom a hatch-sized commander
      // reads as a speck, and the bail is the charm moment; it must read clearly.
      const READ_SCALE = 1.65;
      wreck.parts.push({
        obj,
        mode: 'critter',
        dir: new THREE.Vector3(dx * ca - dz * sa, 0, dx * sa + dz * ca),
        speed: 4.2 + Math.random() * 1.5,
        baseY: groundY,
        hopFreq: 9 + Math.random() * 2,
        hopH: 0.5,
        runLife: 3.2 + Math.random() * 0.8,
        t: 0,
        dustTimer: 0,
        baseScaleY: (obj.scale.y || 1) * READ_SCALE,
        baseScaleXZ: (obj.scale.x || 1) * READ_SCALE,
      });
    }
  }

  // Overwhelming hit: a few persistent chunky hull fragments + a chunky debris burst.
  _spawnBreakup(enemy, wreck, groundY) {
    const pos = enemy.pos;
    const baseColor = this._wreckBaseColor(enemy.root);
    const n = 2 + Math.floor(Math.random() * 3); // 2–4 larger persistent fragments
    for (let i = 0; i < n; i++) {
      const mat = makeStyledMaterial(baseColor, { roughness: 0.74, metalness: 0.45 });
      mat.userData.wreckClone = true; // wreck-owned, disposed with the wreck
      const frag = new THREE.Mesh(this.debrisGeo, mat);
      const s = Math.max(0.5, enemy.radius * (0.4 + Math.random() * 0.45));
      frag.scale.setScalar(s);
      frag.position.set(pos.x + (Math.random() - 0.5) * 0.6, groundY + 0.9 + Math.random() * 0.6, pos.z + (Math.random() - 0.5) * 0.6);
      frag.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      this.wreckGroup.add(frag);
      const a = Math.random() * Math.PI * 2;
      const sp = 3 + Math.random() * 4;
      wreck.parts.push({
        obj: frag,
        mode: 'fragment',
        vel: new THREE.Vector3(Math.cos(a) * sp, 5 + Math.random() * 4, Math.sin(a) * sp),
        angVel: new THREE.Vector3((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8),
        grounded: false,
        restY: groundY + s * 0.5,
      });
      wreck.charMats.push({ mat, r0: mat.color.r, g0: mat.color.g, b0: mat.color.b });
    }
    // Chunky cartoon debris spray (warm core + dark shards), matching spawnExplosion's palette.
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 3.5 + Math.random() * 7;
      const warm = i < 7;
      this._spawnParticle({
        pos: new THREE.Vector3(pos.x, groundY + 0.6, pos.z),
        vel: new THREE.Vector3(Math.cos(a) * spd, 3.5 + Math.random() * 6, Math.sin(a) * spd),
        color: warm ? (Math.random() > 0.4 ? 0xff7722 : 0xffe066) : Math.random() > 0.4 ? 0x45423d : 0x7c766e,
        scale: 0.8 + Math.random() * 0.7,
        life: 0.6 + Math.random() * 0.5,
        grow: warm ? 1.4 : 0.4,
        gravity: warm ? 1.5 : 11,
      });
    }
  }

  // Tall vertical fireball jet (ammo cook-off).
  _spawnFireJet(pos, groundY, scale = 1) {
    for (let i = 0; i < 18; i++) {
      const warm = i < 12;
      this._spawnParticle({
        pos: new THREE.Vector3(pos.x + (Math.random() - 0.5) * 0.6, groundY + 0.6, pos.z + (Math.random() - 0.5) * 0.6),
        vel: new THREE.Vector3((Math.random() - 0.5) * 2.2, (7 + Math.random() * 7) * scale, (Math.random() - 0.5) * 2.2),
        color: warm ? (Math.random() > 0.4 ? 0xff7722 : 0xffe066) : 0x3a332c,
        scale: (1.0 + Math.random() * 0.6) * scale,
        life: 0.5 + Math.random() * 0.5,
        grow: 1.8,
        gravity: warm ? 1.5 : -1.0,
      });
    }
  }

  _emitWreckSmoke(w) {
    const hull = w.parts[0].obj;
    const dark = w.smoke.kind === 'dark';
    this._spawnParticle({
      pos: new THREE.Vector3(hull.position.x + (Math.random() - 0.5) * 0.8, w.groundY + 1.1 + Math.random() * 0.5, hull.position.z + (Math.random() - 0.5) * 0.8),
      vel: new THREE.Vector3((Math.random() - 0.5) * 0.5, 2.0 + Math.random() * 1.2, (Math.random() - 0.5) * 0.5),
      color: dark ? (Math.random() > 0.5 ? 0x2a2420 : 0x3a332c) : Math.random() > 0.5 ? 0x8d8a82 : 0xa7a49c,
      scale: dark ? 1.0 + Math.random() * 0.5 : 0.7 + Math.random() * 0.3,
      life: dark ? 1.6 + Math.random() * 0.8 : 1.0 + Math.random() * 0.5,
      grow: 2.4,
      gravity: -0.8, // negative → the smoke column rises
    });
  }

  _emitWreckFire(w) {
    const hull = w.parts[0].obj;
    this._spawnParticle({
      pos: new THREE.Vector3(hull.position.x + (Math.random() - 0.5) * 0.9, w.groundY + 0.5 + Math.random() * 0.5, hull.position.z + (Math.random() - 0.5) * 0.9),
      vel: new THREE.Vector3((Math.random() - 0.5) * 1.2, 2.2 + Math.random() * 2.0, (Math.random() - 0.5) * 1.2),
      color: Math.random() > 0.5 ? 0xff7722 : Math.random() > 0.5 ? 0xffb838 : 0xffe066,
      scale: 0.55 + Math.random() * 0.4,
      life: 0.4 + Math.random() * 0.3,
      grow: 1.2,
      gravity: -1.5,
    });
  }

  _spawnLandingDust(posVec) {
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 1.5 + Math.random() * 2.5;
      this._spawnParticle({
        pos: new THREE.Vector3(posVec.x, posVec.y + 0.1, posVec.z),
        vel: new THREE.Vector3(Math.cos(a) * spd, 0.8 + Math.random() * 1.2, Math.sin(a) * spd),
        color: Math.random() > 0.5 ? 0x8e7c5a : 0x6b5638,
        scale: 0.5 + Math.random() * 0.3,
        life: 0.45 + Math.random() * 0.3,
        grow: 1.8,
        gravity: 2.0,
      });
    }
  }

  // Replaces every mesh material under `root` with a wreck-owned clone (consistent mapping so
  // meshes sharing a material keep sharing its clone). Also clears any mid-hit-flash emissive —
  // the flash updater stops running for dead enemies and would leave a stuck orange glow.
  _cloneWreckMaterials(root) {
    const map = new Map();
    const cloneOf = (m) => {
      if (!m) return m;
      let c = map.get(m);
      if (!c) {
        c = m.clone();
        c.userData.wreckClone = true;
        if (c.emissive) c.emissive.setRGB(0, 0, 0);
        map.set(m, c);
      }
      return c;
    };
    root.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      o.material = Array.isArray(o.material) ? o.material.map(cloneOf) : cloneOf(o.material);
    });
    return [...map.values()];
  }

  _collectCharMats(root) {
    const out = [];
    const seen = new Set();
    // Skip tagged plush-commander subtrees: plush fur never chars (same rule as the
    // hit-flash system) — and a bailing critter must stay bright while it scampers.
    const visit = (node, insideCommander) => {
      const isCmd = insideCommander || !!(node.userData && node.userData.isCommanderHead);
      if (!isCmd && node.isMesh && node.material) {
        const ms = Array.isArray(node.material) ? node.material : [node.material];
        for (const m of ms) {
          if (!m || seen.has(m) || !m.color) continue;
          if (m.emissive && m.emissive.getHex() !== 0) continue; // keep headlamps / lit beacons
          seen.add(m);
          out.push({ mat: m, r0: m.color.r, g0: m.color.g, b0: m.color.b });
          if (out.length >= 80) return;
        }
      }
      for (const child of node.children || []) visit(child, isCmd);
    };
    visit(root, false);
    return out;
  }

  _wreckBaseColor(root) {
    let hex = null;
    root.traverse((o) => {
      if (hex !== null) return;
      if (o.isMesh && o.material && o.material.color && (!o.material.emissive || o.material.emissive.getHex() === 0)) {
        hex = o.material.color.getHex();
      }
    });
    return hex ?? 0x3a3832;
  }

  _addWreck(wreck) {
    this.wrecks.push(wreck);
    while (this.wrecks.length > this.MAX_WRECKS) {
      this._disposeWreck(this.wrecks.shift());
    }
  }

  _disposeWreck(w) {
    // Dispose ALL geometry in the wreck subtree — the dead enemy's per-instance vehicle body
    // (which the wreck took ownership of) plus any wreck-owned debris. Shared critter head/ear
    // geometries that happen to live in the subtree re-upload cleanly for any still-live enemy
    // (see disposeSubtreeGeometry). Materials: only the darkened per-wreck CLONE materials
    // (userData.wreckClone) are owned and disposed; shared model materials are left alone.
    for (const part of w.parts) {
      const obj = part.obj;
      if (obj.parent) obj.parent.remove(obj);
      obj.traverse((o) => {
        if (o.geometry && o.geometry.dispose) o.geometry.dispose();
        if (o.isMesh && o.material) {
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of ms) {
            if (m && m.userData && m.userData.wreckClone) m.dispose();
          }
        }
      });
    }
    w.parts = [];
  }

  _updateWrecks(dt) {
    for (let i = this.wrecks.length - 1; i >= 0; i--) {
      const w = this.wrecks[i];
      w.age += dt;
      const dying = w.age > w.life - w.fadeTime;
      const fadeK = dying ? Math.max(0, 1 - (w.age - (w.life - w.fadeTime)) / w.fadeTime) : 1;

      if (w.secondBlast && !w.secondBlast.done && w.age >= w.secondBlast.at) {
        w.secondBlast.done = true;
        const hp = w.parts[0].obj.position;
        this.spawnExplosion(new THREE.Vector3(hp.x, 0.25, hp.z), 1.25, true);
        this._spawnFireJet(new THREE.Vector3(hp.x, 0, hp.z), w.groundY, 1.1);
      }

      for (const part of w.parts) {
        if (part.mode === 'turret' || part.mode === 'fragment') {
          if (!part.grounded) {
            part.vel.y -= 16 * dt;
            part.obj.position.addScaledVector(part.vel, dt);
            part.obj.rotation.x += part.angVel.x * dt;
            part.obj.rotation.y += part.angVel.y * dt;
            part.obj.rotation.z += part.angVel.z * dt;
            if (part.obj.position.y <= part.restY) {
              part.obj.position.y = part.restY;
              part.grounded = true;
              part.angVel.set(0, 0, 0);
              this._spawnLandingDust(part.obj.position);
              if (part.mode === 'turret') this.sfx.playMetalCrunch?.();
            }
          }
        } else if (part.mode === 'critter') {
          part.t += dt;
          part.obj.position.addScaledVector(part.dir, part.speed * dt);
          const hop = Math.abs(Math.sin(part.t * part.hopFreq));
          part.obj.position.y = part.baseY + 0.25 + hop * part.hopH;
          part.obj.rotation.y = Math.atan2(part.dir.x, part.dir.z);
          const sy = part.baseScaleY * (0.82 + hop * 0.4);
          const sxz = part.baseScaleXZ * (1.12 - hop * 0.22);
          part.obj.scale.set(sxz, sy, sxz);
          // Little dust kicks under the scampering paws — sells the run at gameplay zoom.
          part.dustTimer = (part.dustTimer || 0) - dt;
          if (part.dustTimer <= 0 && part.t <= part.runLife) {
            part.dustTimer = 0.14;
            this._spawnParticle({
              pos: new THREE.Vector3(part.obj.position.x, part.baseY + 0.12, part.obj.position.z),
              vel: new THREE.Vector3(-part.dir.x * 1.2 + (Math.random() - 0.5), 0.9 + Math.random() * 0.7, -part.dir.z * 1.2 + (Math.random() - 0.5)),
              color: Math.random() > 0.5 ? 0x8e7c5a : 0xa89a78,
              scale: 0.34 + Math.random() * 0.2,
              life: 0.4 + Math.random() * 0.2,
              grow: 1.9,
              gravity: 1.2,
            });
          }
          if (part.t > part.runLife) {
            const k = Math.max(0, 1 - (part.t - part.runLife) / 0.5);
            part.obj.scale.multiplyScalar(k);
            if (k <= 0.02) part.obj.visible = false;
          }
        } else if (part.mode === 'hull' && w.hullLurch) {
          const L = w.hullLurch;
          L.t += dt;
          const e = Math.exp(-L.t * 3.2);
          part.obj.rotation.z = L.baseZ + (Math.sin(L.t * 10) * 0.08 + L.roll * 0.4) * e;
          part.obj.rotation.x = L.baseX + L.pitch * e;
        }
      }

      if (w.charRate > 0 && w.charMats.length) {
        const k = Math.min(1, w.charRate * dt);
        const t = w.charTarget;
        for (const cm of w.charMats) {
          cm.mat.color.r += (t.r - cm.mat.color.r) * k;
          cm.mat.color.g += (t.g - cm.mat.color.g) * k;
          cm.mat.color.b += (t.b - cm.mat.color.b) * k;
        }
      }

      if (w.smoke && w.age < w.smoke.duration) {
        w.smoke.timer -= dt;
        if (w.smoke.timer <= 0) {
          w.smoke.timer = w.smoke.interval;
          this._emitWreckSmoke(w);
        }
      }
      if (w.fire && w.age < w.fire.duration) {
        w.fire.timer -= dt;
        if (w.fire.timer <= 0) {
          w.fire.timer = w.fire.interval;
          this._emitWreckFire(w);
        }
      }

      if (dying) {
        w.solid = false; // stop colliding once it starts to fade — AI can't wedge against a ghost
        w.parts[0].obj.position.y = (w.hullBaseY ?? w.groundY) - (1 - fadeK) * 1.6; // hull sinks away
        for (const part of w.parts) {
          part.obj.traverse((o) => {
            if (!o.isMesh || !o.material) return;
            const ms = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of ms) {
              if (!m) continue;
              m.transparent = true;
              m.opacity = fadeK;
            }
          });
        }
      }

      if (w.age >= w.life) {
        this._disposeWreck(w);
        this.wrecks.splice(i, 1);
      }
    }

    // Rebuild the solid-wreck collider list IN PLACE (shared with ForestWorld.wreckColliders).
    const sc = this.solidWreckColliders;
    sc.length = 0;
    for (const w of this.wrecks) if (w.solid) sc.push(w); // wreck carries x/z/radius
  }

  // A wreck took its 2nd 152mm HE hit: collapse it into a small blast + metal/stone debris. The
  // scorch/crater already under it (from the original death) remains.
  _collapseWreck(i) {
    const w = this.wrecks[i];
    const x = w.x, z = w.z;
    this.spawnExplosion(new THREE.Vector3(x, 0.4, z), 1.05, false);
    this.spawnStoneDebris(x, z, 0x3a3832, true);
    this._disposeWreck(w);
    this.wrecks.splice(i, 1);
  }

  spawnWoodDebris(x, z, colorHex) {
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2 + Math.random() * 5;
      this._spawnParticle({
        pos: new THREE.Vector3(x, 0.9 + Math.random() * 1.4, z),
        vel: new THREE.Vector3(Math.cos(a) * spd, 3.2 + Math.random() * 4.5, Math.sin(a) * spd),
        color: i % 3 === 0 ? 0x7c5432 : colorHex,
        scale: 0.55 + Math.random() * 0.4,
        life: 0.6 + Math.random() * 0.35,
        grow: 0.2,
        gravity: 12,
      });
    }
  }

  spawnDirtDebris(x, z, collapsed = false) {
    const count = collapsed ? 28 : 14;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (collapsed ? 3.5 : 2.2) + Math.random() * (collapsed ? 7.5 : 4.5);
      const isDust = i >= count * 0.6;
      this._spawnParticle({
        pos: new THREE.Vector3(
          x + (Math.random() - 0.5) * 3.2,
          0.35 + Math.random() * 0.8,
          z + (Math.random() - 0.5) * 3.6
        ),
        vel: new THREE.Vector3(
          Math.cos(a) * spd,
          (isDust ? 1.8 : 3.2) + Math.random() * (collapsed ? 6.2 : 3.8),
          Math.sin(a) * spd
        ),
        color: isDust ? 0x8e7c5a : i % 4 === 0 ? 0x5a432b : i % 2 === 0 ? 0x4b3823 : 0x6b5638,
        scale: isDust ? (collapsed ? 1.35 : 0.95) : 0.38 + Math.random() * 0.32,
        life: isDust ? 0.95 + Math.random() * 0.45 : 0.65 + Math.random() * 0.35,
        grow: isDust ? 2.2 : 0.15,
        gravity: isDust ? -0.9 : 11.5,
      });
    }
  }

  spawnStoneDebris(x, z, colorHex, shattered = false) {
    const count = shattered ? 18 : 8;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (shattered ? 3.5 : 2.0) + Math.random() * (shattered ? 6.5 : 3.5);
      this._spawnParticle({
        pos: new THREE.Vector3(x, 0.7 + Math.random() * 1.1, z),
        vel: new THREE.Vector3(Math.cos(a) * spd, 3.2 + Math.random() * 5.2, Math.sin(a) * spd),
        color: i % 3 === 0 ? 0x9aa09a : colorHex,
        scale: (shattered ? 0.65 : 0.42) + Math.random() * 0.38,
        life: 0.55 + Math.random() * 0.35,
        grow: 0.1,
        gravity: 15,
      });
    }
  }

  spawnExhaustPuff(pos) {
    this._spawnParticle({
      pos,
      vel: new THREE.Vector3((Math.random() - 0.5) * 0.8, 1.4 + Math.random() * 0.8, (Math.random() - 0.5) * 0.8),
      color: 0x5c6057,
      scale: 0.42,
      life: 0.55,
      grow: 2.1,
      gravity: -0.6,
    });
  }

  /**
   * Bright silver-gold sparks spraying off thick KV-2 armor on ricochet!
   */
  spawnRicochetSparks(pos, awayDir) {
    for (let i = 0; i < 12; i++) {
      const spread = 5.5;
      this._spawnParticle({
        pos: new THREE.Vector3(pos.x, Math.max(1.1, pos.y), pos.z),
        vel: new THREE.Vector3(
          awayDir.x * (6 + Math.random() * 8) + (Math.random() - 0.5) * spread,
          3.2 + Math.random() * 5.2,
          awayDir.z * (6 + Math.random() * 8) + (Math.random() - 0.5) * spread
        ),
        color: i % 2 === 0 ? 0xffffff : 0xffe478,
        scale: 0.3 + Math.random() * 0.22,
        life: 0.26 + Math.random() * 0.16,
        grow: -0.5,
        gravity: 14,
      });
    }
  }

  /**
   * Metallic crunch sparks when the 52-ton KV-2 rams a critter vehicle!
   */
  /**
   * Company-of-Heroes-style shell DEFLECTION: when a round glances off armor, the eye should track
   * it pinging away. Spawns a short-lived bright "deflected shell" tracer flying along the reflection
   * vector (incoming mirrored across the armor normal ≈ impact→center, with an upward bias +
   * randomness), plus a bright elongated spark streak and a brief white impact flash. Cheap & pooled;
   * works in stock AND cine. Caller keeps the metallic ping + 跳弹 callout.
   */
  spawnDeflection(pos, inDir, center) {
    const nrm = new THREE.Vector3(pos.x - center.x, 0, pos.z - center.z);
    if (nrm.lengthSq() < 1e-4) nrm.set(-inDir.x, 0, -inDir.z);
    nrm.y = 0; nrm.normalize();
    const d = new THREE.Vector3(inDir.x, 0, inDir.z);
    if (d.lengthSq() < 1e-4) d.copy(nrm).negate();
    d.normalize();
    const dn = d.dot(nrm);
    const refl = new THREE.Vector3(d.x - 2 * dn * nrm.x, 0, d.z - 2 * dn * nrm.z);
    if (refl.lengthSq() < 1e-4) refl.copy(nrm);
    refl.normalize();
    refl.x += (Math.random() - 0.5) * 0.4;
    refl.z += (Math.random() - 0.5) * 0.4;
    refl.normalize();
    const y = Math.max(1.0, pos.y);
    const speed = 26 + Math.random() * 12;
    const vel = new THREE.Vector3(refl.x * speed, 7 + Math.random() * 5, refl.z * speed); // upward bias
    // Deflected-shell tracer (bright elongated cone, oriented along its flight, fades ~0.55s).
    if (!this._deflectGeo) this._deflectGeo = new THREE.ConeGeometry(0.13, 1.6, 6);
    const mat = new THREE.MeshBasicMaterial({ color: gradeArtColor(0xfff2b0), transparent: true, opacity: 1 });
    const mesh = new THREE.Mesh(this._deflectGeo, mat);
    mesh.position.set(pos.x, y, pos.z);
    this.group.add(mesh);
    this._deflections.push({ mesh, mat, vel, life: 0.55, maxLife: 0.55 });
    // Bright elongated spark streak along the deflection.
    for (let i = 0; i < 7; i++) {
      this._spawnParticle({
        pos: new THREE.Vector3(pos.x, y, pos.z),
        vel: new THREE.Vector3(
          refl.x * (10 + Math.random() * 12) + (Math.random() - 0.5) * 3,
          4 + Math.random() * 6,
          refl.z * (10 + Math.random() * 12) + (Math.random() - 0.5) * 3
        ),
        color: i % 2 ? 0xffffff : 0xffe27a,
        scale: 0.22 + Math.random() * 0.16, life: 0.22 + Math.random() * 0.14, grow: -0.4, gravity: 16,
      });
    }
    // Brief white impact flash.
    this._spawnParticle({
      pos: new THREE.Vector3(pos.x, y, pos.z), vel: new THREE.Vector3(0, 0.5, 0),
      color: 0xffffff, scale: 0.9, life: 0.12, grow: 2.2, gravity: 0,
    });
  }

  // Friendly (Soviet infantry) flavour tracer — a short green streak flying toward an enemy. Pooled
  // with the deflection streaks (same fade/motion update); flat (noGrav) so it reads as a bullet.
  spawnAllyTracer(origin, target) {
    const dir = new THREE.Vector3(target.x - origin.x, (target.y || 0.8) - origin.y, target.z - origin.z);
    const dist = dir.length() || 1;
    dir.normalize();
    const speed = 64;
    if (!this._deflectGeo) this._deflectGeo = new THREE.ConeGeometry(0.13, 1.6, 6);
    const mat = new THREE.MeshBasicMaterial({ color: gradeArtColor(0x8bff9e), transparent: true, opacity: 0.95, toneMapped: false });
    const mesh = new THREE.Mesh(this._deflectGeo, mat);
    mesh.position.copy(origin);
    this.group.add(mesh);
    const life = Math.min(0.45, dist / speed + 0.05);
    this._deflections.push({ mesh, mat, vel: new THREE.Vector3(dir.x * speed, dir.y * speed, dir.z * speed), life, maxLife: life, noGrav: true });
    this._spawnParticle({
      pos: origin.clone(), vel: new THREE.Vector3(dir.x * 5, 2, dir.z * 5),
      color: 0xc6ffd0, scale: 0.16, life: 0.1, grow: -0.3, gravity: 4,
    });
  }

  _updateDeflections(dt) {
    for (let i = this._deflections.length - 1; i >= 0; i--) {
      const df = this._deflections[i];
      df.life -= dt;
      if (df.life <= 0) {
        this.group.remove(df.mesh);
        df.mat.dispose();
        this._deflections.splice(i, 1);
        continue;
      }
      if (!df.noGrav) df.vel.y -= 22 * dt;
      df.mesh.position.addScaledVector(df.vel, dt);
      df.mesh.lookAt(df.mesh.position.x + df.vel.x, df.mesh.position.y + df.vel.y, df.mesh.position.z + df.vel.z);
      df.mat.opacity = Math.max(0, df.life / df.maxLife);
    }
  }

  spawnRamSparks(pos) {
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 3 + Math.random() * 7;
      this._spawnParticle({
        pos: new THREE.Vector3(pos.x, 0.9, pos.z),
        vel: new THREE.Vector3(Math.cos(a) * spd, 3 + Math.random() * 4.5, Math.sin(a) * spd),
        color: i < 8 ? 0xffcf56 : 0x8b8e85,
        scale: 0.4 + Math.random() * 0.25,
        life: 0.34 + Math.random() * 0.18,
        grow: 0.2,
        gravity: 13,
      });
    }
  }

  _spawnParticle({ pos, vel, color, scale, life, grow, gravity }) {
    // Single chokepoint for every FX particle (explosion fire/smoke, muzzle flash, smoke trails,
    // debris, sparks): grade the color through the active art treatment so FX match the mood —
    // stark blasts read whiter/colder, gritty smokier/greyer. Identity when no treatment.
    //
    // POOLED: reuse a retired {mesh, material} instead of allocating a fresh Mesh + MeshBasicMaterial
    // per particle. At combat density (explosions spawn ~18–40 each) the per-particle material alloc
    // + dispose was a steady GC churn that stutters the frame even at a good average fps. The pooled
    // material keeps per-particle opacity (each entry owns its own material), so fades stay individual.
    let entry = this._particlePool.pop();
    if (!entry) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.92 });
      entry = { mesh: new THREE.Mesh(this.particleGeo, mat), mat };
      entry.mesh.userData.poolEntry = entry;
    }
    const mat = entry.mat;
    mat.color.setHex(gradeArtColor(color));
    mat.opacity = 0.92;
    const mesh = entry.mesh;
    mesh.visible = true;
    mesh.position.copy(pos);
    mesh.scale.setScalar(scale);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    this.group.add(mesh);

    this.particles.push({
      mesh,
      mat,
      entry,
      vel,
      life,
      maxLife: life,
      startScale: scale,
      grow,
      gravity,
    });
  }

  // Return a dead particle's mesh+material to the pool (no dispose → no GC churn). Capped so a very
  // long session can't grow the pool without bound.
  _retireParticle(pt) {
    this.group.remove(pt.mesh);
    if (this._particlePool.length < 512) this._particlePool.push(pt.entry);
    else { pt.mesh.material.dispose(); }
  }

  /**
   * Drops a glowing bobbing field pickup crate!
   * Set `persistent = true` for pre-placed tactical supply caches (e.g. Stage 4 Central Crossroads).
   */
  spawnPickup(x, z, type = null, persistent = false) {
    // Weighted random: 33% Honey-Berry Health Box, balanced with Super-HE, Acorn Shield & Espresso
    let chosen = type;
    if (!chosen) {
      const r = Math.random();
      if (r < 0.33) chosen = 'repair';
      else if (r < 0.58) chosen = 'super_he';
      else if (r < 0.81) chosen = 'shield';
      else chosen = 'espresso';
    }
    const palette = {
      repair: { box: 0x5ec962, glow: 0xa9f5a9, label: '+35 血量 蜂莓补血箱！' },
      super_he: { box: 0xf5842c, glow: 0xffd166, label: '超级高爆弹 152mm ×3！' },
      espresso: { box: 0x62b6cb, glow: 0xbef2ff, label: '浓缩咖啡装填手（10 秒）！' },
      shield: { box: 0xd4a24c, glow: 0xffe89e, label: '橡果装甲护盾！' },
    }[chosen];

    const g = new THREE.Group();
    g.position.set(x, 0.85, z);

    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 1.15, 1.15),
      makeStyledMaterial(palette.box, { roughness: 0.5, emissive: palette.box, emissiveIntensity: 0.25 })
    );
    crate.castShadow = true;
    g.add(crate);

    const band = new THREE.Mesh(
      new THREE.BoxGeometry(1.24, 0.26, 1.24),
      makeStyledMaterial(0xfbf5e6, { roughness: 0.4 })
    );
    g.add(band);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.05, 1.32, 20),
      new THREE.MeshBasicMaterial({
        color: palette.glow,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.78;
    g.add(ring);

    this.group.add(g);
    this.pickups.push({
      mesh: g,
      crate,
      type: chosen,
      label: palette.label,
      x,
      z,
      age: 0,
      life: 60,
      persistent,
    });
  }

  update(dt, world, playerPos, playerRadius, enemies, callbacks, allies = []) {
    // 1. Update Projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      // Dynamically orient every shell nose along its live ballistic velocity vector!
      if (p.vel.lengthSq() > 0.01) {
        p.mesh.lookAt(p.pos.x + p.vel.x, p.pos.y + p.vel.y, p.pos.z + p.vel.z);
      }

      // Smoke trail for 152mm, mortar, Nebelwerfer 15cm rockets & Sturmtiger 380mm rockets
      if (p.owner === 'player' || p.kind === 'mortar' || p.kind === 'rocket380' || p.kind === 'nebel_rocket') {
        p.smokeTimer -= dt;
        if (p.smokeTimer <= 0) {
          p.smokeTimer = p.kind === 'nebel_rocket' ? 0.018 : p.kind === 'rocket380' ? 0.022 : 0.032;
          this._spawnParticle({
            pos: p.pos.clone(),
            vel: new THREE.Vector3((Math.random() - 0.5) * 0.7, 0.55, (Math.random() - 0.5) * 0.7),
            color:
              p.kind === 'nebel_rocket'
                ? 0xe8ece8
                : p.kind === 'super_he' || p.kind === 'rocket380'
                  ? 0xffcb66
                  : 0xcfcfc4,
            scale: p.kind === 'rocket380' ? 0.72 : p.kind === 'nebel_rocket' ? 0.48 : p.kind === 'super_he' ? 0.52 : 0.36,
            life: p.kind === 'nebel_rocket' ? 0.62 : p.kind === 'rocket380' ? 0.48 : 0.32,
            grow: p.kind === 'nebel_rocket' ? 2.1 : 1.7,
            gravity: -0.5,
          });
        }
      }

      if (p.ring) {
        const pulse = 0.85 + Math.sin(p.life * 22) * 0.15;
        p.ring.material.opacity = 0.45 + pulse * 0.3;
      }

      let detonated = false;

      // Ground impact
      if (p.pos.y <= 0.2 || p.life <= 0) {
        detonated = true;
      }

      // Intact boulder hit (non-arcing shells)
      if (!detonated && p.kind !== 'mortar' && p.kind !== 'rocket380' && p.kind !== 'nebel_rocket') {
        for (const rock of world.rocks) {
          if (!rock.alive) continue;
          const dx = p.pos.x - rock.x;
          const dz = p.pos.z - rock.z;
          if (dx * dx + dz * dz < (rock.radius + 0.3) * (rock.radius + 0.3)) {
            detonated = true;
            break;
          }
        }
        // Building walls block direct-fire shells too (arcing mortars/rockets fly over).
        if (!detonated && world.buildings) {
          for (const b of world.buildings) {
            if (Math.abs(p.pos.x - b.x) < b.hw + 0.2 && Math.abs(p.pos.z - b.z) < b.hd + 0.2) {
              detonated = true;
              break;
            }
          }
        }
      }

      // Player or Allied BT-7 shell hitting enemies or outposts directly
      if (!detonated && (p.owner === 'player' || p.owner === 'ally')) {
        for (const e of enemies) {
          if (!e.alive) continue;
          const dx = p.pos.x - e.pos.x;
          const dz = p.pos.z - e.pos.z;
          const hitPad = p.owner === 'ally' ? 0.35 : 0.55;
          if (dx * dx + dz * dz < (e.radius + hitPad) * (e.radius + hitPad)) {
            detonated = true;
            break;
          }
        }
        if (!detonated) {
          for (const op of world.outposts) {
            if (!op.alive) continue;
            const dx = p.pos.x - op.x;
            const dz = p.pos.z - op.z;
            if (dx * dx + dz * dz < (op.radius + 0.45) * (op.radius + 0.45)) {
              detonated = true;
              break;
            }
          }
        }
      }

      // Enemy shell hitting player, allied units, or friendly Historic Battle HQ bunker
      if (!detonated && p.owner === 'enemy' && p.kind !== 'mortar' && p.kind !== 'rocket380' && p.kind !== 'nebel_rocket') {
        const dx = p.pos.x - playerPos.x;
        const dz = p.pos.z - playerPos.z;
        if (dx * dx + dz * dz < (playerRadius + 0.35) * (playerRadius + 0.35)) {
          detonated = true;
        } else if (world.hqPost && world.hqPost.alive) {
          const hdx = p.pos.x - world.hqPost.x;
          const hdz = p.pos.z - world.hqPost.z;
          if (hdx * hdx + hdz * hdz < (world.hqPost.radius + 0.45) * (world.hqPost.radius + 0.45)) {
            detonated = true;
          }
        }
        if (!detonated && allies && allies.length > 0) {
          for (const ally of allies) {
            if (!ally.alive) continue;
            const adx = p.pos.x - ally.pos.x;
            const adz = p.pos.z - ally.pos.z;
            if (adx * adx + adz * adz < (ally.radius + 0.35) * (ally.radius + 0.35)) {
              detonated = true;
              break;
            }
          }
        }
      }

      if (detonated) {
        this._detonateProjectile(p, world, playerPos, playerRadius, enemies, callbacks, allies);
        this.group.remove(p.mesh);
        p.mesh.traverse((child) => {
          if (child.isMesh && child.geometry) child.geometry.dispose();
        });
        if (p.ring) {
          this.group.remove(p.ring);
          p.ring.material.dispose();
        }
        this.projectiles.splice(i, 1);
      }
    }

    // 2. Update Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this._retireParticle(pt);
        this.particles.splice(i, 1);
        continue;
      }
      pt.vel.y -= pt.gravity * dt;
      pt.mesh.position.addScaledVector(pt.vel, dt);
      if (pt.mesh.position.y < 0.08) {
        pt.mesh.position.y = 0.08;
        pt.vel.multiplyScalar(0.55);
      }
      const prog = 1 - pt.life / pt.maxLife;
      const sc = pt.startScale * (1 + prog * pt.grow);
      pt.mesh.scale.setScalar(sc);
      pt.mesh.rotation.x += dt * 3;
      pt.mesh.rotation.y += dt * 2;
      pt.mat.opacity = Math.max(0, 1 - prog);
    }

    // 3. Update Pickups (elevated cleanly over Hill 252.2 & Railway Berm; 60s lifetime!)
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.age += dt;
      if (!pk.persistent) pk.life -= dt;
      pk.crate.rotation.y += dt * 2.2;
      pk.crate.position.y = Math.sin(pk.age * 4) * 0.22;

      const dx = playerPos.x - pk.x;
      const dz = playerPos.z - pk.z;
      const dist = Math.hypot(dx, dz);

      // Gentle magnet pull when close
      if (dist < 5.5 && dist > 0.1) {
        const pull = dt * 7.5;
        pk.x += (dx / dist) * pull;
        pk.z += (dz / dist) * pull;
      }
      const gY = world && world.getGroundHeight ? world.getGroundHeight(pk.x, pk.z) : 0;
      pk.mesh.position.set(pk.x, gY + 0.85, pk.z);

      if (dist < playerRadius + 1.35) {
        callbacks.onPickup(pk);
        this.sfx.playPickup();
        this.group.remove(pk.mesh);
        this.pickups.splice(i, 1);
        continue;
      }

      if (pk.life <= 0) {
        this.group.remove(pk.mesh);
        this.pickups.splice(i, 1);
      }
    }

    // 4. Update hit-location tank wrecks (fire/smoke/char, flung turret & debris arcs, bailed crews)
    this._updateWrecks(dt);
    this._updateInfantryDeaths(dt);
    this._updateDeflections(dt);
  }

  // Plush infantry death: take ownership of the soldier's root (it has left this.enemies), tip it
  // over along a ground axis and fade it out, then dispose. Cloned materials so fading never touches
  // the squad's shared (cached) plush materials. No gore — a soft dust puff + a topple.
  spawnInfantryDeath(soldier) {
    const root = soldier.root;
    if (!root) return;
    if (soldier.aimBeam) soldier.aimBeam.visible = false;
    if (root.parent) root.parent.remove(root);
    this.wreckGroup.add(root);
    const mats = this._cloneWreckMaterials(root); // per-mesh clones; safe to fade
    for (const m of mats) { m.transparent = true; m.depthWrite = false; }
    // Tip away from the player if we know where they are, else a random direction.
    const tip = (Math.random() - 0.5);
    const puffPos = new THREE.Vector3(soldier.pos.x, 0.4, soldier.pos.z);
    this._spawnLandingDust(puffPos);
    this._infantryDeaths.push({ root, mats, age: 0, fallDur: 0.34, life: 1.5, tipX: 1.4, tipZ: tip * 0.5 });
  }

  _updateInfantryDeaths(dt) {
    for (let i = this._infantryDeaths.length - 1; i >= 0; i--) {
      const d = this._infantryDeaths[i];
      d.age += dt;
      const fall = Math.min(1, d.age / d.fallDur);
      // ease-out topple forward + slight roll
      const k = 1 - (1 - fall) * (1 - fall);
      d.root.rotation.x = k * d.tipX;
      d.root.rotation.z = k * d.tipZ;
      d.root.position.y = -k * 0.18; // sink a touch as it lands
      if (d.age > d.life - 0.9) {
        const fade = Math.max(0, 1 - (d.age - (d.life - 0.9)) / 0.9);
        for (const m of d.mats) m.opacity = fade;
      }
      if (d.age >= d.life) {
        this._disposeInfantryDeath(d);
        this._infantryDeaths.splice(i, 1);
      }
    }
  }

  _disposeInfantryDeath(d) {
    this.wreckGroup.remove(d.root);
    d.root.traverse((o) => {
      if (o.isMesh && o.geometry) o.geometry.dispose();
    });
    for (const m of d.mats) m.dispose();
  }

  _detonateProjectile(p, world, playerPos, playerRadius, enemies, callbacks, allies = []) {
    const impact = new THREE.Vector3(p.pos.x, 0.25, p.pos.z);

    if (p.owner === 'ally') {
      let bounced = false;
      for (const e of enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(e.pos.x - impact.x, e.pos.z - impact.z);
        if (d <= e.radius + p.splashRadius) {
          const res = callbacks.onDamageEnemy(e, p.damage, {
            sourceKind: p.sourceKind || 'ally45',
            isScriptedAlly: !!p.isScriptedAlly,
            impactPos: impact,
            originPos: p.originPos || impact,
          });
          if (res && res.bounced) {
            bounced = true;
            const away = new THREE.Vector3(
              (p.originPos ? p.originPos.x : impact.x) - e.pos.x,
              0,
              (p.originPos ? p.originPos.z : impact.z) - e.pos.z
            ).normalize();
            this.spawnRicochetSparks(impact, away);
            const incoming = new THREE.Vector3(e.pos.x - (p.originPos || impact).x, 0, e.pos.z - (p.originPos || impact).z);
            this.spawnDeflection(impact, incoming, e.pos);
          }
          break;
        }
      }
      if (!bounced) {
        this.spawnExplosion(impact, 0.52, false);
        // Large-caliber allied 152mm SPGs (SU-152 / ISU-152) can also collapse AT ditch sections!
        if (p.sourceKind === 'ally152' && world.damageAtDitchesAt) {
          world.damageAtDitchesAt(impact.x, impact.z, Math.max(3.6, p.splashRadius), 105, (dx, dz, stage) => {
            this.spawnDirtDebris(dx, dz, stage === 'collapsed');
            if (stage === 'collapsed') callbacks.onAtDitchCollapsed?.(dx, dz);
          });
        }
        for (const op of world.outposts) {
          if (!op.alive) continue;
          const d = Math.hypot(op.x - impact.x, op.z - impact.z);
          if (d <= op.radius + p.splashRadius) {
            callbacks.onDamageOutpost(op, p.damage);
            break;
          }
        }
      }
      return;
    }

    if (p.owner === 'player') {
      const isSuper = p.kind === 'super_he';
      this.spawnExplosion(impact, isSuper ? 1.55 : 1.18, isSuper);
      world.addCrater(impact.x, impact.z, p.splashRadius * 0.56);
      world.crushEnvironmentAt(impact.x, impact.z, p.splashRadius * 0.82, (tx, tz, c, isMetal) => {
        if (isMetal) this.spawnRamSparks(new THREE.Vector3(tx, 0.7, tz));
        this.spawnWoodDebris(tx, tz, c);
      });
      callbacks.onPlayerExplosion(impact, isSuper ? 0.95 : 0.62);

      let killsThisBlast = 0;
      let hitAnything = false;

      // Splash damage to enemies: preserves exact KV-2 HE distance falloff + directional armor on armored vehicles!
      for (const e of enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(e.pos.x - impact.x, e.pos.z - impact.z);
        const effDist = Math.max(0, d - e.radius);
        if (effDist <= p.splashRadius) {
          const falloff = effDist < 1.2 ? 1.0 : Math.max(0.45, 1 - (effDist / p.splashRadius) * 0.55);
          const splashMult = e.fragileToSplash ? 1.35 : 1.0;
          const baseDealt = p.damage * falloff * splashMult;
          hitAnything = true;
          const res = callbacks.onDamageEnemy(e, baseDealt, {
            sourceKind: 'he152',
            impactPos: impact,
            originPos: p.originPos || playerPos,
            isSuperHE: isSuper,
          });
          if (res && (res.bounced || (res.zone === 'front' && (res.tier === 'heavy' || res.tier === 'super')))) {
            const away = new THREE.Vector3(impact.x - e.pos.x, 0, impact.z - e.pos.z);
            if (away.lengthSq() > 0.001) away.normalize();
            else away.set(0, 0, 1);
            this.spawnRicochetSparks(impact, away);
            // Visible shell deflection off the enemy's frontal plate (CoH-style ping-off).
            if (res.bounced) {
              const incoming = new THREE.Vector3(e.pos.x - (p.originPos || playerPos).x, 0, e.pos.z - (p.originPos || playerPos).z);
              this.spawnDeflection(impact, incoming, e.pos);
            }
          } else if (res && res.zone === 'rear' && res.tier !== 'none') {
            this.spawnRamSparks(e.pos);
          }
          if (res === true || (res && res.killed)) killsThisBlast++;
        }
      }

      // Splash damage to destructible boulders (2 standard 152mm hits or 1 Super-HE shatters!)
      for (const rock of world.rocks) {
        if (!rock.alive) continue;
        const d = Math.hypot(rock.x - impact.x, rock.z - impact.z);
        if (d <= p.splashRadius * 0.85 + rock.radius) {
          const rockDmg = isSuper ? Math.round(p.damage * 1.35) : p.damage;
          world.damageRock(rock, rockDmg, (rx, rz, col, shattered) => {
            this.spawnStoneDebris(rx, rz, col, shattered);
          });
        }
      }

      // Solid tank wrecks take HE: 2 standard hits (1 Super-HE) collapse a hulk into debris.
      for (let wi = this.wrecks.length - 1; wi >= 0; wi--) {
        const w = this.wrecks[wi];
        if (!w.solid) continue;
        if (Math.hypot(w.x - impact.x, w.z - impact.z) <= p.splashRadius + w.radius) {
          w.hp -= isSuper ? 2 : 1;
          if (w.hp <= 0) this._collapseWreck(wi);
        }
      }

      // Large-caliber 152mm HE blasts cave in Anti-Tank Ditch walls (3 standard hits or 2 Super-HE -> crossable!)
      if (world.damageAtDitchesAt) {
        const ditchDmg = isSuper ? 165 : 105;
        world.damageAtDitchesAt(impact.x, impact.z, p.splashRadius, ditchDmg, (dx, dz, stage) => {
          this.spawnDirtDebris(dx, dz, stage === 'collapsed');
          if (stage === 'collapsed') {
            callbacks.onAtDitchCollapsed?.(dx, dz);
          }
        });
      }

      // Splash damage to outposts
      for (const op of world.outposts) {
        if (!op.alive) continue;
        const d = Math.hypot(op.x - impact.x, op.z - impact.z);
        if (d <= p.splashRadius + op.radius) {
          hitAnything = true;
          callbacks.onDamageOutpost(op, p.damage);
        }
      }

      if (killsThisBlast >= 2) {
        callbacks.onMultiKill(killsThisBlast);
      } else if (hitAnything) {
        callbacks.onPlayerHit();
      }
    } else {
      // Enemy shot detonation -> check directional KV-2 armor & rock cover damage!
      const isRocket = p.kind === 'rocket380';
      const isArcing = p.kind === 'mortar' || isRocket || p.kind === 'nebel_rocket';

      // Enemy heavy shells & Sturmtiger 380mm rockets also chip/shatter boulders!
      if (p.kind === 'heavy' || isArcing) {
        const rockHitR = isRocket ? p.splashRadius * 0.85 : isArcing ? 2.4 : 1.1;
        const rockDmg = isRocket ? 140 : p.kind === 'mortar' ? 65 : 42;
        for (const rock of world.rocks) {
          if (!rock.alive) continue;
          const rd = Math.hypot(rock.x - impact.x, rock.z - impact.z);
          if (rd <= rockHitR + rock.radius) {
            world.damageRock(rock, rockDmg, (rx, rz, col, shattered) => {
              this.spawnStoneDebris(rx, rz, col, shattered);
            });
          }
        }
      }

      if (isRocket) {
        world.crushEnvironmentAt(impact.x, impact.z, p.splashRadius * 0.85, (tx, tz, c) =>
          this.spawnWoodDebris(tx, tz, c)
        );
      }

      // Heavy 150mm+ enemy shells (Sturmtiger 380mm, Hummel/StuH 42 15cm, Nebelwerfer 15cm) can collapse AT ditches!
      const isHeavyDitchOrdnance =
        isRocket ||
        p.kind === 'nebel_rocket' ||
        p.kind === 'mortar' ||
        /(150|152|15cm|203|380)/i.test(p.caliberLabel || '');
      if (isHeavyDitchOrdnance && world.damageAtDitchesAt) {
        const eDitchDmg = isRocket ? 300 : 105;
        const eReach = Math.max(3.4, p.splashRadius || 3.4);
        world.damageAtDitchesAt(impact.x, impact.z, eReach, eDitchDmg, (dx, dz, stage) => {
          this.spawnDirtDebris(dx, dz, stage === 'collapsed');
          if (stage === 'collapsed') callbacks.onAtDitchCollapsed?.(dx, dz);
        });
      }

      const d = Math.hypot(playerPos.x - impact.x, playerPos.z - impact.z);
      const hitRad = p.splashRadius > 0 ? p.splashRadius + playerRadius * 0.55 : playerRadius + 0.55;
      let bounced = false;

      if (d <= hitRad) {
        const res = callbacks.onDamagePlayer({
          damage: p.damage,
          caliber: p.caliber || 'small',
          caliberLabel: p.caliberLabel || '20mm',
          originPos: p.originPos || impact,
          impactPos: impact,
          isMortar: isArcing,
          suppress: !!p.suppress,
        });
        bounced = !!(res && res.bounced);
      }

      // Also check Historic Battle friendly HQ Bunker damage!
      if (world.hqPost && world.hqPost.alive && callbacks.onDamageHq) {
        const hd = Math.hypot(world.hqPost.x - impact.x, world.hqPost.z - impact.z);
        const hqHitRad = p.splashRadius > 0 ? p.splashRadius + world.hqPost.radius * 0.65 : world.hqPost.radius + 0.65;
        if (hd <= hqHitRad) {
          callbacks.onDamageHq(p.damage);
        }
      }

      // Also apply enemy damage to allied wingmen (routed by armorClass for future medium/heavy allies!)
      if (allies && allies.length > 0) {
        for (const ally of allies) {
          if (!ally.alive) continue;
          const ad = Math.hypot(ally.pos.x - impact.x, ally.pos.z - impact.z);
          const allyHitRad = p.splashRadius > 0 ? p.splashRadius + ally.radius * 0.55 : ally.radius + 0.5;
          if (ad <= allyHitRad) {
            const allyHitInfo = {
              damage: p.damage,
              caliber: p.caliber || 'small',
              caliberLabel: p.caliberLabel || '20mm',
              originPos: p.originPos || impact,
              impactPos: impact,
              isMortar: isArcing,
            };
            if ((!ally.armorClass || ally.armorClass === 'light') && callbacks.onLightArmorAlly) {
              callbacks.onLightArmorAlly(ally, allyHitInfo);
            } else if (callbacks.onDamageAlly) {
              callbacks.onDamageAlly(ally, allyHitInfo);
            }
          }
        }
      }

      if (bounced) {
        const away = new THREE.Vector3(
          (p.originPos ? p.originPos.x : impact.x) - playerPos.x,
          0,
          (p.originPos ? p.originPos.z : impact.z) - playerPos.z
        ).normalize();
        this.spawnRicochetSparks(impact, away);
      } else {
        const scale = isRocket ? 1.85 : p.kind === 'mortar' ? 0.95 : p.kind === 'heavy' ? 0.72 : 0.42;
        this.spawnExplosion(impact, scale, isRocket);
        if (isArcing) {
          world.addCrater(impact.x, impact.z, isRocket ? 3.5 : 1.9);
        }
      }
    }
  }
}
