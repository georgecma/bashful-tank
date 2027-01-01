import * as THREE from 'three';
import {
  getPlushMaterial,
  addSafetyEyes,
  createSculptedPlushEarMesh,
  createPlushNoseMesh,
} from './axis/critters/plushUtils.js';

/**
 * Enemy INFANTRY — plush-critter foot soldiers that fight alongside the Axis armor in the
 * Cologne ruins. They are lightweight `EnemyEntity`-compatible entities (same duck-typed surface
 * the game loop + combat splash + silhouettes + telemetry read), so they slot straight into
 * `this.enemies` with no special pipeline. But their behaviour is squad-coordinated and entirely
 * their own (no turret/hull tank AI), so they live in this module rather than `EnemyEntity`.
 *
 * Two squad types (stats stay declarative in `INFANTRY_SPECS`):
 *   - MG42 team (3): a gunner laying down suppressing tracer bursts at range + 2 crew.
 *   - Panzerfaust team (2): a gunner creeping into short range, telegraphing, firing a slow rocket
 *     that does real (front-armour-reducible) damage, then a long reload; + 1 assistant.
 *
 * Fragile by design: no directional armour (unknown `type` → `resolveEnemyDirectionalHit` gives a
 * tier-less 1.0× full-damage hit), `fragileToSplash` so one HE splash wipes a soldier, MG-nest-tier
 * HP. Death is a simple plush fall-over + fade (combat.spawnInfantryDeath) — no gore, no wreck.
 */
export const INFANTRY_SPECS = {
  mg_infantry: {
    name: 'MG 42 机枪组步兵',
    shortLabel: 'MG 42 机枪组',
    hp: 30,
    radius: 0.62,
    speed: 1.7,
    score: 90,
    weightClass: 'light',
    squadSize: 3,
    setupRange: 20, // opens fire inside this range
    fireRate: 2.6, // seconds between bursts
    burst: 8,
    burstCadence: 0.09,
    shotDamage: 2, // 1–2 per hit; mostly suppression pressure
    shotSpeed: 30,
    cloth: 0x5a5f4a, // feldgrau
  },
  panzerfaust_infantry: {
    name: '铁拳反坦克步兵',
    shortLabel: '铁拳反坦克组',
    hp: 30,
    radius: 0.62,
    speed: 2.1,
    score: 125,
    weightClass: 'light',
    squadSize: 2,
    fireRange: 12, // slow rocket, short reach
    telegraph: 1.2, // visible aim warning before firing
    reload: 6.5, // long reload
    rocketDamage: 24, // real damage, front-armour-reducible (caliber 'heavy')
    rocketSpeed: 16,
    cloth: 0x55513f, // dusty field-grey
  },
};

const HELMET = 0x4b5145;
const SKIN_BY_SQUAD = [0xb98a5a, 0x9c9388, 0xa8805a, 0xc7b79a]; // critter fur tones

let _soldierId = 0;

export class InfantrySoldier {
  constructor(type, x, z, { stageScale = 1, role = 'crew', yaw = 0, groupId = null, squad = null, furHex = null, faction = 'axis' } = {}) {
    const spec = INFANTRY_SPECS[type];
    this.type = type;
    this.isInfantry = true;
    this.faction = faction;
    this.friendly = faction === 'soviet'; // Soviet foot-soldiers fight alongside the KV-2 (defend phase)
    this.digIn = false;
    this.role = role; // 'gunner' | 'crew' | 'asst'
    this.squad = squad;
    this.name = spec.name;
    this.shortLabel = spec.shortLabel;
    this.groupId = groupId;
    this.score = spec.score;
    this.weightClass = spec.weightClass;
    this.radius = spec.radius;
    this.speed = role === 'gunner' && type === 'mg_infantry' ? 0 : spec.speed; // MG gunner digs in
    this.fragileToSplash = true; // any HE splash kills a soldier
    this.isBoss = false;
    this.isStarFortCore = false;
    this.isCommandUnit = false;

    this.maxHp = Math.max(18, Math.round(spec.hp * stageScale));
    this.hp = this.maxHp;
    this.alive = true;
    this.alerted = false;
    this.ramCooldown = 0;

    this.pos = new THREE.Vector3(x, 0, z);
    this.yaw = yaw;
    this.spawnX = x;
    this.spawnZ = z;

    // Firing / behaviour timers
    this.fireCooldown = 0.8 + Math.random() * 1.4;
    this.burstRemaining = 0;
    this.burstTimer = 0;
    this.faustState = 'advance'; // 'advance' | 'aim' | 'reload'
    this.faustTimer = 0;
    this.creepTimer = Math.random() * 1.2;
    this.creepMoving = true;
    this.strafe = Math.random() > 0.5 ? 1 : -1;

    // Animation
    this.runPhase = Math.random() * Math.PI * 2;
    this.fireFlash = 0;
    this.deadTag = false;

    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';
    this.root.position.copy(this.pos);
    this.root.rotation.y = yaw;
    this.telId = ++_soldierId;
    this.furHex = furHex ?? SKIN_BY_SQUAD[0];
    this._build(spec);
  }

  _build(spec) {
    // Soviet defenders wear olive/brown uniforms + a rounded green helmet to read clearly against the
    // German field-grey (item 6). Same plush-critter body/weapon props — a mirrored skin.
    const clothHex = this.friendly ? 0x55612f : spec.cloth;
    const helmetHex = this.friendly ? 0x57632f : HELMET;
    const cloth = getPlushMaterial(clothHex, { roughness: 0.95 });
    const helmet = getPlushMaterial(helmetHex, { roughness: 0.7, metalness: 0.2, bumpScale: 0.003 });
    const skin = getPlushMaterial(this.furHex, { roughness: 0.92 });
    const steel = getPlushMaterial(0x30353a, { roughness: 0.5, metalness: 0.55, bumpScale: 0.002 });
    const wood = getPlushMaterial(0x5a3f26, { roughness: 0.9 });

    // --- Body (squash-and-stretch group) ---
    const body = new THREE.Group();
    this.bodyGroup = body;
    this.root.add(body);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.42, 5, 10), cloth);
    torso.position.y = 0.6;
    torso.castShadow = true;
    body.add(torso);

    // Little legs (animated)
    this.legs = [];
    for (const lx of [-0.16, 0.16]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.22, 4, 8), cloth);
      leg.position.set(lx, 0.2, 0);
      leg.castShadow = true;
      body.add(leg);
      this.legs.push(leg);
    }
    // Boots
    for (const lx of [-0.16, 0.16]) {
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.26), steel);
      boot.position.set(lx, 0.05, 0.04);
      body.add(boot);
    }

    // Arms — hold weapon forward
    this.arms = [];
    for (const ax of [-0.34, 0.34]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.3, 4, 8), cloth);
      arm.position.set(ax, 0.62, 0.12);
      arm.rotation.x = -0.9;
      arm.castShadow = true;
      body.add(arm);
      this.arms.push(arm);
    }

    // --- Head (critter face) ---
    const head = new THREE.Group();
    head.position.set(0, 1.02, 0);
    head.scale.setScalar(0.62);
    body.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 16), skin);
    skull.scale.set(1, 0.96, 1.02);
    skull.castShadow = true;
    head.add(skull);
    // Ears
    for (const side of [-1, 1]) {
      const ear = createSculptedPlushEarMesh({ height: 0.3, width: 0.17, outerHex: this.furHex, innerHex: 0xe9d8be });
      ear.position.set(side * 0.26, 0.28, -0.02);
      ear.rotation.z = side * 0.3;
      head.add(ear);
    }
    addSafetyEyes(head, { x: 0.15, y: 0.02, z: 0.37, radius: 0.05 });
    const nose = createPlushNoseMesh(0.06, 0x17120e);
    nose.position.set(0, -0.06, 0.44);
    head.add(nose);
    // Stahlhelm
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), helmet);
    dome.position.set(0, 0.12, 0);
    dome.castShadow = true;
    head.add(dome);
    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.06, 8, 22), helmet);
    brim.rotation.x = Math.PI / 2;
    brim.position.set(0, 0.06, 0);
    head.add(brim);

    // --- Weapon prop ---
    const wpn = new THREE.Group();
    wpn.position.set(0.1, 0.6, 0.28);
    body.add(wpn);
    this.weapon = wpn;
    if (this.type === 'mg_infantry' && this.role === 'gunner') {
      // MG 42 on a bipod
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.95, 8), steel);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.z = 0.4;
      wpn.add(barrel);
      const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.3), steel);
      receiver.position.z = 0.02;
      wpn.add(receiver);
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.26), wood);
      stock.position.z = -0.22;
      wpn.add(stock);
      for (const bx of [-0.12, 0.12]) {
        const legB = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.5, 5), steel);
        legB.position.set(bx, -0.26, 0.55);
        legB.rotation.x = 0.5;
        wpn.add(legB);
      }
      this.muzzleLocal = new THREE.Vector3(0.1, 0.6, 0.92);
    } else if (this.type === 'panzerfaust_infantry' && this.role === 'gunner') {
      // Panzerfaust: warhead bulb + launch tube
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.9, 8), steel);
      tube.rotation.x = Math.PI / 2;
      tube.position.z = 0.2;
      wpn.add(tube);
      const warhead = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), getPlushMaterial(0x6a5330, { roughness: 0.8 }));
      warhead.scale.set(1, 1, 1.4);
      warhead.position.z = 0.7;
      wpn.add(warhead);
      this.muzzleLocal = new THREE.Vector3(0.1, 0.6, 1.15);
      // Telegraph aim beam (hidden until aiming) — a thin red line from the warhead toward the target.
      const beamMat = new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.85, depthWrite: false, fog: false, toneMapped: false });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 6), beamMat);
      beam.rotation.x = Math.PI / 2;
      beam.visible = false;
      beam.renderOrder = 30;
      this.aimBeam = beam;
      this.aimBeamMat = beamMat;
      this.root.add(beam);
    } else {
      // Rifleman crew/assistant: a Kar98k
      const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.8), wood);
      rifle.position.z = 0.32;
      wpn.add(rifle);
      const rbar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6), steel);
      rbar.rotation.x = Math.PI / 2;
      rbar.position.z = 0.55;
      wpn.add(rbar);
      this.muzzleLocal = null;
    }

    // slight random facing jitter so a squad doesn't look like clones
    body.rotation.y = (Math.random() - 0.5) * 0.12;
  }

  _muzzleWorld() {
    if (!this.muzzleLocal) return this.pos.clone().setY(0.7);
    this.root.updateMatrixWorld(true);
    return this.muzzleLocal.clone().applyMatrix4(this.root.matrixWorld);
  }

  takeDamage(amount) {
    if (!this.alive) return false;
    this.alerted = true;
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp <= 0) {
      this.alive = false;
      return true;
    }
    return false;
  }

  _face(dx, dz, dt, rate = 4.0) {
    const want = Math.atan2(dx, dz);
    let diff = want - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += Math.max(-rate * dt, Math.min(rate * dt, diff));
  }

  _move(dx, dz, speed, dt, world) {
    const len = Math.hypot(dx, dz) || 1;
    this.pos.x += (dx / len) * speed * dt;
    this.pos.z += (dz / len) * speed * dt;
    if (world.resolveTankCollisions) world.resolveTankCollisions(this.pos, this.radius);
  }

  update(dt, playerPos, world, combat) {
    if (!this.alive) return;
    const dx = playerPos.x - this.pos.x;
    const dz = playerPos.z - this.pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;

    if (!this.alerted && dist < 26) this.alerted = true;
    if (this.fireFlash > 0) this.fireFlash = Math.max(0, this.fireFlash - dt);

    let moving = false;
    if (this.alerted) {
      if (this.type === 'mg_infantry') {
        moving = this._updateMg(dt, playerPos, dx, dz, dist, world, combat);
      } else {
        moving = this._updateFaust(dt, playerPos, dx, dz, dist, world, combat);
      }
    } else {
      this._face(dx, dz, dt, 1.4);
    }

    // Terrain clamp + transform
    const gY = world.getGroundHeight ? world.getGroundHeight(this.pos.x, this.pos.z) : 0;
    this.pos.y = gY;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    this._animate(dt, moving);
  }

  _updateMg(dt, playerPos, dx, dz, dist, world, combat) {
    this._face(dx, dz, dt, 3.2);
    // Crew just hold the line (and a bit of nervous shuffle); only the gunner fires.
    if (this.role !== 'gunner') {
      return false;
    }
    if (this.burstRemaining > 0) {
      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        const spec = INFANTRY_SPECS.mg_infantry;
        if (dist > spec.setupRange + 5) {
          this.burstRemaining = 0;
        } else {
          const origin = this._muzzleWorld();
          const jitter = (Math.random() - 0.5) * 0.1;
          const aim = Math.atan2(dx, dz) + jitter;
          const target = new THREE.Vector3(this.pos.x + Math.sin(aim) * dist, 0, this.pos.z + Math.cos(aim) * dist);
          combat.fireEnemyShot(origin, target, {
            kind: 'light', caliber: 'small', caliberLabel: '7.92mm MG 42',
            damage: spec.shotDamage, speed: spec.shotSpeed, suppress: true,
          });
          this.fireFlash = 0.06;
          this.burstRemaining--;
          this.burstTimer = spec.burstCadence;
          if (this.burstRemaining === 0) this.fireCooldown = spec.fireRate * (0.85 + Math.random() * 0.4);
        }
      }
      return false;
    }
    const spec = INFANTRY_SPECS.mg_infantry;
    if (dist <= spec.setupRange) {
      this.fireCooldown -= dt;
      if (this.fireCooldown <= 0) {
        this.burstRemaining = spec.burst;
        this.burstTimer = 0;
      }
    }
    return false;
  }

  _updateFaust(dt, playerPos, dx, dz, dist, world, combat) {
    const spec = INFANTRY_SPECS.panzerfaust_infantry;
    // Assistant tags along a few steps behind the gunner.
    if (this.role !== 'gunner') {
      const g = this.squad && this.squad.gunner;
      if (g && g.alive) {
        const gx = g.pos.x - Math.sin(g.yaw) * 2.2 - this.pos.x;
        const gz = g.pos.z - Math.cos(g.yaw) * 2.2 - this.pos.z;
        if (Math.hypot(gx, gz) > 1.3) { this._face(gx, gz, dt); this._move(gx, gz, this.speed, dt, world); this._faceAfter(dx, dz); return true; }
      }
      this._face(dx, dz, dt, 2.0);
      return false;
    }

    if (this.aimBeam) this.aimBeam.visible = false;

    if (this.faustState === 'reload') {
      this.faustTimer -= dt;
      // Back off a little while reloading.
      this._face(dx, dz, dt, 2.4);
      if (dist < spec.fireRange * 0.75) { this._move(-dx, -dz, this.speed * 0.6, dt, world); this.faustTimer -= 0; return true; }
      if (this.faustTimer <= 0) this.faustState = 'advance';
      return false;
    }

    if (this.faustState === 'aim') {
      this._face(dx, dz, dt, 5.0);
      this.faustTimer -= dt;
      // Visible telegraph: red beam from the warhead toward the player.
      if (this.aimBeam) {
        this.aimBeam.visible = true;
        const pulse = 0.5 + 0.5 * Math.abs(Math.sin(this.faustTimer * 9));
        this.aimBeamMat.opacity = 0.5 + pulse * 0.4;
        const m = this._muzzleWorld();
        const len = Math.min(dist, spec.fireRange + 3);
        this.aimBeam.position.set(
          (this.muzzleLocal.x), this.muzzleLocal.y, this.muzzleLocal.z + len / 2
        );
        this.aimBeam.scale.set(1, len, 1);
      }
      if (this.faustTimer <= 0) {
        // FIRE the slow rocket — real, front-armour-reducible damage (caliber 'heavy').
        const origin = this._muzzleWorld();
        combat.fireEnemyShot(origin, playerPos, {
          kind: 'at', caliber: 'heavy', caliberLabel: '铁拳 Panzerfaust',
          damage: spec.rocketDamage, speed: spec.rocketSpeed,
        });
        this.fireFlash = 0.14;
        if (this.aimBeam) this.aimBeam.visible = false;
        this.faustState = 'reload';
        this.faustTimer = spec.reload;
      }
      return false;
    }

    // advance / creep toward firing range using short rushes
    if (dist <= spec.fireRange) {
      this.faustState = 'aim';
      this.faustTimer = spec.telegraph;
      return false;
    }
    this._face(dx, dz, dt, 2.6);
    // Creep: alternate short rushes and pauses so it reads as cautious cover movement.
    this.creepTimer -= dt;
    if (this.creepTimer <= 0) { this.creepMoving = !this.creepMoving; this.creepTimer = this.creepMoving ? 0.8 : 0.5; this.strafe *= Math.random() > 0.6 ? -1 : 1; }
    if (this.creepMoving) {
      // bias slightly laterally toward cover so the rush isn't a straight line
      const right = this.strafe * 0.35;
      const mx = dx + Math.cos(Math.atan2(dx, dz)) * right * dist * 0.02;
      const mz = dz - Math.sin(Math.atan2(dx, dz)) * right * dist * 0.02;
      this._move(mx, mz, this.speed, dt, world);
      return true;
    }
    return false;
  }

  _faceAfter(dx, dz) { /* keep facing the player's general direction when settled */ this.yaw = this.yaw; }

  // Friendly (Soviet) behaviour (item 6): advance from the player's side to the defend ring, dig in,
  // and fire green flavour tracers at the nearest approaching enemy (low, never-lethal damage — the
  // point is a clear "defend HERE" signal). Overrun by an enemy hull = a plush death. Driven from
  // main's loop so it has the live enemy list + combat FX. `rally` is the dig-in point.
  updateFriendly(dt, rally, enemies, world, combat) {
    if (!this.alive) return;
    if (this.fireFlash > 0) this.fireFlash = Math.max(0, this.fireFlash - dt);

    // Nearest alive non-boss enemy (targets the escorts/tanks; the KV-2 handles the boss).
    let tgt = null, tdist = 1e9;
    for (const e of enemies) {
      if (!e.alive || e.isBoss) continue;
      const d = Math.hypot(e.pos.x - this.pos.x, e.pos.z - this.pos.z);
      if (d < tdist) { tdist = d; tgt = e; }
    }
    // Overrun: an enemy TANK/vehicle driving right over us = plush death (enemy foot-soldiers don't
    // instakill by proximity, so friendly and enemy infantry can hold adjacent ground).
    for (const e of enemies) {
      if (!e.alive || e.isInfantry) continue;
      if (Math.hypot(e.pos.x - this.pos.x, e.pos.z - this.pos.z) < 1.8) { this.alive = false; return; }
    }

    const rx = rally.x - this.pos.x, rz = rally.z - this.pos.z;
    const rdist = Math.hypot(rx, rz);
    let moving = false;
    if (!this.digIn && rdist > 1.6) {
      this._face(rx, rz, dt, 3.0);
      this._move(rx, rz, this.speed * 1.25, dt, world);
      moving = true;
    } else {
      this.digIn = true;
      if (tgt) this._face(tgt.pos.x - this.pos.x, tgt.pos.z - this.pos.z, dt, 3.5);
      else this._face(0, 1, dt, 2.0); // face south (+z) toward the incoming column
      if (tgt && tdist <= 30) {
        this.fireCooldown -= dt;
        if (this.fireCooldown <= 0) {
          this.fireCooldown = 0.45 + Math.random() * 0.6;
          const origin = this._muzzleWorld();
          combat.spawnAllyTracer(origin, new THREE.Vector3(tgt.pos.x, 0.8, tgt.pos.z));
          this.fireFlash = 0.08;
          tgt.hp = Math.max(2, tgt.hp - 1); // flavour chip, never the killing blow
        }
      }
    }

    const gY = world.getGroundHeight ? world.getGroundHeight(this.pos.x, this.pos.z) : 0;
    this.pos.y = gY;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    this._animate(dt, moving);
  }

  _animate(dt, moving) {
    const b = this.bodyGroup;
    if (moving) {
      this.runPhase += dt * 11;
      const s = Math.sin(this.runPhase);
      b.position.y = Math.abs(s) * 0.07;
      b.scale.set(1 - s * 0.05, 1 + Math.abs(s) * 0.09, 1 - s * 0.05);
      if (this.legs.length === 2) { this.legs[0].rotation.x = s * 0.7; this.legs[1].rotation.x = -s * 0.7; }
    } else {
      this.runPhase += dt * 2.2;
      const idle = Math.sin(this.runPhase) * 0.02;
      b.position.y = 0;
      b.scale.set(1, 1 + idle, 1);
      if (this.legs.length === 2) { this.legs[0].rotation.x *= 0.8; this.legs[1].rotation.x *= 0.8; }
    }
    if (this.fireFlash > 0 && this.weapon) {
      this.weapon.position.z = 0.28 - this.fireFlash * 0.6; // recoil jerk
    } else if (this.weapon) {
      this.weapon.position.z += (0.28 - this.weapon.position.z) * Math.min(1, dt * 12);
    }
  }
}

/**
 * A squad = a shared coordinator + its soldiers. `buildInfantrySquad` returns { squad, soldiers }
 * laid out in a small formation around (x, z). The caller registers each soldier into the normal
 * enemy pipeline.
 */
export function buildInfantrySquad(type, x, z, { stageScale = 1, yaw = 0, groupId = null, squadIndex = 0, faction = 'axis' } = {}) {
  const spec = INFANTRY_SPECS[type];
  const squad = { type, gunner: null, soldiers: [], faction };
  const furHex = SKIN_BY_SQUAD[squadIndex % SKIN_BY_SQUAD.length];
  const soldiers = [];
  const n = spec.squadSize;
  const fwdX = Math.sin(yaw), fwdZ = Math.cos(yaw);
  const rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);
  for (let i = 0; i < n; i++) {
    const role = i === 0 ? 'gunner' : type === 'panzerfaust_infantry' ? 'asst' : 'crew';
    // fan out: gunner centre-front, others a step back and to the sides
    const lat = i === 0 ? 0 : (i % 2 === 1 ? -1 : 1) * (1.1 + Math.floor((i - 1) / 2) * 0.9);
    const back = i === 0 ? 0 : 1.0 + Math.floor((i - 1) / 2) * 0.8;
    const sx = x + rightX * lat - fwdX * back + (Math.random() - 0.5) * 0.3;
    const sz = z + rightZ * lat - fwdZ * back + (Math.random() - 0.5) * 0.3;
    const soldier = new InfantrySoldier(type, sx, sz, { stageScale, role, yaw, groupId, squad, furHex, faction });
    if (role === 'gunner') squad.gunner = soldier;
    squad.soldiers.push(soldier);
    soldiers.push(soldier);
  }
  return { squad, soldiers };
}
