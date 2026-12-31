import * as THREE from 'three';
import { SovietUnitEntity, SOVIET_UNIT_SPECS } from '../models/allies/sovietSpecs.js';
import { routeAroundBattleObstacles } from './battleNav.js';

/**
 * Combat & Heroic-Tipping-Point balance profiles for live Historic Battle Soviet allies.
 * Tuned so Soviet waves duel German panzers realistically and hold/contest sectors,
 * while the player's KV-2 remains the decisive hammer to break strongpoints & Tigers!
 */
export const ALLIED_COMBAT_PROFILES = {
  t70m: {
    armorClass: 'light',
    damage: 17,
    fireRate: 2.2,
    range: 30,
    shotSpeed: 32,
    sourceKind: 'ally45',
    tag: '★ T-70M',
    hpBarY: 2.6,
  },
  ba64b: {
    armorClass: 'light',
    damage: 8,
    fireRate: 1.35,
    range: 25,
    shotSpeed: 32,
    sourceKind: 'ally45',
    tag: '★ BA-64B',
    hpBarY: 2.4,
  },
  t34_76: {
    armorClass: 'medium',
    damage: 30,
    fireRate: 2.55,
    range: 35,
    shotSpeed: 33,
    sourceKind: 'ally76',
    tag: '★ T-34-76',
    hpBarY: 2.95,
  },
  t34_85: {
    armorClass: 'medium',
    damage: 36,
    fireRate: 2.65,
    range: 38,
    shotSpeed: 34,
    sourceKind: 'ally76',
    tag: '★ T-34-85',
    hpBarY: 3.1,
  },
  kv1: {
    armorClass: 'heavy',
    damage: 32,
    fireRate: 2.75,
    range: 34,
    shotSpeed: 32,
    sourceKind: 'ally76',
    tag: '★ KV-1',
    hpBarY: 3.3,
  },
  su76m: {
    armorClass: 'light',
    damage: 28,
    fireRate: 2.5,
    range: 36,
    shotSpeed: 34,
    sourceKind: 'ally76',
    tag: '★ SU-76M',
    hpBarY: 2.7,
  },
  su152: {
    armorClass: 'heavy',
    damage: 66,
    fireRate: 4.3,
    range: 40,
    shotSpeed: 29,
    splash: 2.6,
    sourceKind: 'ally152',
    tag: '★ SU-152',
    hpBarY: 3.15,
  },
  isu152: {
    armorClass: 'heavy',
    damage: 74,
    fireRate: 4.1,
    range: 42,
    shotSpeed: 31,
    splash: 2.8,
    sourceKind: 'ally152',
    tag: '★ ISU-152',
    hpBarY: 3.2,
  },
  zis3: {
    armorClass: 'light',
    damage: 30,
    fireRate: 2.6,
    range: 40,
    shotSpeed: 35,
    sourceKind: 'ally76',
    tag: '★ ZiS-3',
    hpBarY: 2.35,
  },
  maxim_nest: {
    armorClass: 'light',
    damage: 6,
    fireRate: 0.68,
    range: 28,
    shotSpeed: 36,
    sourceKind: 'ally45',
    tag: '★ Maxim',
    hpBarY: 2.15,
  },
};

function createCompactAllyBadge(text, isPlayerEscort = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = isPlayerEscort ? 'rgba(22, 52, 24, 0.88)' : 'rgba(24, 38, 22, 0.82)';
  ctx.strokeStyle = isPlayerEscort ? '#ffd97d' : 'rgba(130, 238, 154, 0.9)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(10, 10, 236, 44, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isPlayerEscort ? '#fff2b2' : '#c8ffcf';
  ctx.font = '900 24px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.8, 0.7, 1);
  sprite.renderOrder = 10;
  return sprite;
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Smart, reactive Soviet allied combat unit for Historic Battles:
 *   1. Actively evades incoming German 15cm artillery circles & Ju-87G Stuka corridors
 *   2. Obeys player [F] tactical stance (PUSH FRONT / RALLY TO KV-2 / DEFEND HQ)
 *      plus automatic HQ-defense intercept peels when Prokhorovka HQ is threatened
 *   3. Spreads out onto unique enemy-facing perimeter arc slots with smooth steering
 *      avoidance (no bumper-car piling onto sector center!)
 *   4. Pursues threats, flanks heavy armor, and funnels cleanly through AT breaches/crossings
 */
export class HistoricAlliedUnit {
  constructor(type, x, z, options = {}) {
    const spec = SOVIET_UNIT_SPECS[type];
    const prof = ALLIED_COMBAT_PROFILES[type] || ALLIED_COMBAT_PROFILES.t34_76;

    this.type = type;
    this.isHistoricAlly = true;
    this.isPlayerEscort = !!options.isPlayerEscort;
    this.squad = options.squad || '5th Guards Tank Army';
    this.order = options.order || 'advance_sector'; // 'advance_sector' | 'hold_sector' | 'escort_player' | 'static_defense'
    this.stance = options.stance || (this.isPlayerEscort ? 'rally' : 'push'); // Per-unit Mount & Blade order: 'push' | 'rally' | 'defend_hq'
    this.targetSector = options.targetSector || 'farm';
    this.hqIntercept = false;
    this.homePos = new THREE.Vector3(x, 0, z);

    // Deterministic unique formation slot around sector perimeters & player rally wedge!
    const slot = options.slotIndex || 0;
    this.slotIndex = slot;
    // Fan angles around the west-facing combat arc (centered at -X = PI, spanning ±1.25 rad)
    const arcStep = ((slot % 7) - 3) * 0.38;
    this.sectorSlotAngle = Math.PI + arcStep;
    this.sectorSlotRing = 0.72 + (slot % 3) * 0.14; // Staggered firing depth!
    this.orbitAngle = slot * 1.45 + (Math.random() - 0.5) * 0.35;
    this.orbitRadius = 13.5 + (slot % 3) * 4.5;
    this.flankDir = slot % 2 === 0 ? 1 : -1;
    this.flankTimer = 2.5 + Math.random() * 2.5;

    this.entity = new SovietUnitEntity(type, x, z, {
      camoOverride: options.camoOverride || null,
      hideSpecialMarkings: options.hideSpecialMarkings !== false,
    });
    this.root = this.entity.root;
    this.root.rotation.order = 'YXZ';
    this.terrainPitch = 0;
    this.pos = this.entity.pos;
    this.yaw = options.yaw !== undefined ? options.yaw : -Math.PI / 2;
    this.baseYaw = this.yaw;
    this.turretYaw = 0;
    this.entity.yaw = this.yaw;
    this.root.rotation.y = this.yaw;

    this.alive = true;
    this.isStatic = !!spec.isStatic;
    this.isCasemate = !!spec.isCasemate;
    this.maxTraverse = spec.maxTraverse || null;
    this.armorClass = prof.armorClass;
    const hpMult = this.isPlayerEscort ? 1.15 : 0.95;
    this.maxHp = Math.round((options.hpOverride || spec.hp) * hpMult);
    this.hp = this.maxHp;
    this.speed = this.isStatic ? 0 : Math.max(3.2, spec.speed * 0.98);
    this.radius = spec.radius * 0.86;

    this.damage = prof.damage;
    this.fireRate = prof.fireRate;
    this.range = prof.range;
    this.shotSpeed = prof.shotSpeed;
    this.splash = prof.splash || 0.85;
    this.sourceKind = prof.sourceKind;
    this.isHeavyBreacher = !this.isStatic && this.sourceKind === 'ally152';
    this.ditchBreachCell = null;
    this._ditchStuckTimer = 0;
    this._ditchLastPos = this.pos.clone();
    this.fireCooldown = 0.6 + Math.random() * 1.0;
    this.lockedEnemy = null;
    this.retargetTimer = 0;

    // Friendly green floating HP bar + unit badge
    this.hpBarGroup = new THREE.Group();
    this.hpBarGroup.position.set(0, prof.hpBarY, 0);
    this.root.add(this.hpBarGroup);

    const hpBg = new THREE.Mesh(
      new THREE.PlaneGeometry(2.05, 0.24),
      new THREE.MeshBasicMaterial({ color: 0x102014, side: THREE.DoubleSide })
    );
    hpBg.rotation.x = -0.58;
    this.hpBarGroup.add(hpBg);

    this.hpFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.96, 0.16),
      new THREE.MeshBasicMaterial({ color: this.isPlayerEscort ? 0xffe066 : 0x5be37d, side: THREE.DoubleSide })
    );
    this.hpFill.rotation.x = -0.58;
    this.hpFill.position.z = 0.015;
    this.hpBarGroup.add(this.hpFill);

    this.nameTag = createCompactAllyBadge(options.badgeText || prof.tag, this.isPlayerEscort);
    this.nameTag.position.set(0, prof.hpBarY + 0.52, 0);
    this.root.add(this.nameTag);
  }

  getMuzzleWorldPos() {
    const out = new THREE.Vector3();
    this.entity.muzzle.getWorldPosition(out);
    return out;
  }

  takeDamage(amount, hitInfo = null) {
    if (!this.alive) return false;
    let mult = 1.0;
    const cal = hitInfo?.caliber || 'medium';
    if (this.armorClass === 'heavy') {
      mult = cal === 'small' ? 0.28 : cal === 'medium' ? 0.62 : 1.0;
    } else if (this.armorClass === 'medium') {
      mult = cal === 'small' ? 0.45 : cal === 'medium' ? 0.85 : 1.15;
    } else {
      mult = cal === 'small' ? 0.9 : cal === 'medium' ? 1.25 : 1.65;
    }
    const dealt = Math.max(2, Math.round(amount * mult));
    this.hp = Math.max(0, this.hp - dealt);
    this.entity.takeDamage(dealt);
    this.entity.hp = this.hp;

    if (this.hpFill) {
      const ratio = Math.max(0, this.hp / this.maxHp);
      this.hpFill.scale.x = Math.max(0.001, ratio);
      this.hpFill.position.x = -(1 - ratio) * 0.98;
      this.hpFill.material.color.setHex(
        ratio > 0.5 ? (this.isPlayerEscort ? 0xffe066 : 0x5be37d) : ratio > 0.25 ? 0xf5b942 : 0xff5a45
      );
    }

    if (this.hp <= 0) {
      this.alive = false;
      return true;
    }
    return false;
  }

  /**
   * Computes an urgent escape point if this tank is sitting inside an incoming
   * German 15cm artillery circle or Ju-87G Stuka strafing corridor!
   */
  _getStrikeEvadeTarget(enemyStrikes) {
    if (!enemyStrikes || !enemyStrikes.length) return null;
    for (const st of enemyStrikes) {
      if (st.kind === 'german_artillery') {
        const dx = this.pos.x - st.center.x;
        const dz = this.pos.z - st.center.z;
        const d = Math.hypot(dx, dz);
        const dangerR = (st.radius || 12) + 3.5;
        if (d < dangerR) {
          const ux = d > 0.1 ? dx / d : Math.cos(this.slotIndex);
          const uz = d > 0.1 ? dz / d : Math.sin(this.slotIndex);
          return new THREE.Vector3(
            st.center.x + ux * (dangerR + 8),
            0,
            st.center.z + uz * (dangerR + 8)
          );
        }
      } else if (st.kind === 'german_stuka') {
        const rx = this.pos.x - st.center.x;
        const rz = this.pos.z - st.center.z;
        const along = rx * st.dir.x + rz * st.dir.z;
        const perpX = -st.dir.z;
        const perpZ = st.dir.x;
        const lateral = rx * perpX + rz * perpZ;
        if (Math.abs(along) < st.length * 0.56 && Math.abs(lateral) < st.width * 0.5 + 4.2) {
          const sideSign = lateral >= 0 ? 1 : -1;
          return new THREE.Vector3(
            this.pos.x + perpX * sideSign * 14,
            0,
            this.pos.z + perpZ * sideSign * 14
          );
        }
      }
    }
    return null;
  }

  /**
   * Smooth steering avoidance vector against nearby allied tanks, player KV-2,
   * and farm buildings so armored columns flow around obstacles without bumping!
   */
  _computeAvoidanceVector(allies, playerPos, world) {
    const avoid = new THREE.Vector3();
    for (const other of allies) {
      if (other === this || !other.alive) continue;
      const dx = this.pos.x - other.pos.x;
      const dz = this.pos.z - other.pos.z;
      const d = Math.hypot(dx, dz);
      const comfort = this.radius + other.radius + 5.8;
      if (d < comfort && d > 0.05) {
        const strength = Math.pow((comfort - d) / comfort, 1.4) * 2.2;
        avoid.x += (dx / d) * strength;
        avoid.z += (dz / d) * strength;
      }
    }
    const pdx = this.pos.x - playerPos.x;
    const pdz = this.pos.z - playerPos.z;
    const pd = Math.hypot(pdx, pdz);
    const pComfort = this.radius + 6.4;
    if (pd < pComfort && pd > 0.05) {
      const strength = ((pComfort - pd) / pComfort) * 2.4;
      avoid.x += (pdx / pd) * strength;
      avoid.z += (pdz / pd) * strength;
    }
    for (const rock of world.rocks) {
      if (!rock.alive) continue;
      const dx = this.pos.x - rock.x;
      const dz = this.pos.z - rock.z;
      const d = Math.hypot(dx, dz);
      const rComfort = this.radius + rock.radius + 3.6;
      if (d < rComfort && d > 0.05) {
        const strength = ((rComfort - d) / rComfort) * 2.6;
        avoid.x += (dx / d) * strength;
        avoid.z += (dz / d) * strength;
      }
    }
    return avoid;
  }

  update(dt, { world, playerPos, enemies, allies, sectors, combat, sfx, enemyStrikes = [], allyStance = 'push', hqThreat = null, phaseIndex = 0 }) {
    if (!this.alive) return;

    this.entity.updateVisuals(dt);
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.retargetTimer = Math.max(0, this.retargetTimer - dt);
    this.flankTimer -= dt;
    if (this.flankTimer <= 0) {
      this.flankTimer = 2.6 + Math.random() * 2.4;
      this.flankDir *= -1;
    }

    const activeStance = this.stance || allyStance || 'push';
    const ditchX = world.stage?.atDitchNav?.x;
    const holdVillageLeash =
      phaseIndex < 2 &&
      !this.isStatic &&
      !this.isPlayerEscort &&
      activeStance === 'push' &&
      ditchX !== undefined;
    const leashWestX = holdVillageLeash ? ditchX + 26 : -Infinity;

    // 1. Target Acquisition (prioritize HQ threats if intercepting; during Phases 1-2 do NOT get lured west past the village toward the AT Ditch!)
    if (!this.lockedEnemy || !this.lockedEnemy.alive || this.retargetTimer <= 0) {
      this.retargetTimer = 0.7;
      let best = null;
      let bestScore = Infinity;
      const scanRange = this.isStatic ? this.range + 4 : this.range + 34;
      for (const e of enemies) {
        if (!e.alive) continue;
        if (holdVillageLeash && e.pos.x < ditchX + 14) continue;
        const d = this.pos.distanceTo(e.pos);
        if (d > scanRange) continue;
        let score = d - (e.isCommandUnit ? 9 : 0) - (e.type === 'pak40' || e.type === 'flak88' ? 5 : 0);
        if ((this.hqIntercept || activeStance === 'defend_hq') && hqThreat && e === hqThreat) {
          score -= 22;
        }
        if (score < bestScore) {
          bestScore = score;
          best = e;
        }
      }
      this.lockedEnemy = best;
    }

    // 2. Reactive Tactical Movement AI (skip for static ZiS-3 / Maxim emplacements)
    let moveSpeed = 0;
    if (!this.isStatic) {
      const evadePt = this._getStrikeEvadeTarget(enemyStrikes);
      let desiredPos = null;
      let standOff = 4.2;
      let urgencyMult = 1.0;

      if (evadePt) {
        // PRIORITY 1: Scramble out of incoming German artillery / Stuka danger zone!
        desiredPos = evadePt;
        standOff = 2.0;
        urgencyMult = 1.18;
      } else if (activeStance === 'rally') {
        // PRIORITY 2a: [F6] RALLY TO KV-2 (or default Foxhole HQ escort) — fan out in an armored wedge around KV-2!
        this.orbitAngle += dt * 0.28;
        desiredPos = new THREE.Vector3(
          playerPos.x + Math.cos(this.orbitAngle) * this.orbitRadius,
          0,
          playerPos.z + Math.sin(this.orbitAngle) * this.orbitRadius
        );
        standOff = 4.0;
      } else if (activeStance === 'defend_hq' || (this.hqIntercept && hqThreat && hqThreat.alive)) {
        // PRIORITY 2b: [F7] DEFEND HQ (or light-assist auto-peel on PUSH FRONT divisions)!
        if (hqThreat && hqThreat.alive) {
          desiredPos = hqThreat.pos.clone();
          standOff = 17;
          urgencyMult = 1.08;
        } else {
          const hqSec = sectors.find((s) => s.id === 'hq');
          const hx = hqSec ? hqSec.x : 88;
          const hz = hqSec ? hqSec.z : -18;
          desiredPos = new THREE.Vector3(
            hx - 14 + Math.cos(this.sectorSlotAngle) * 10,
            0,
            hz + Math.sin(this.sectorSlotAngle) * 16
          );
          standOff = 4.5;
        }
      } else {
        // PRIORITY 3: Autonomous PUSH FRONT — during Phases 1-2 actively patrol around Oktyabrskiy Village
        // waiting for German counter-attacks; once Phase 3 starts, storm across the steppe & AT Ditch!
        const sec = sectors.find((s) => s.id === this.targetSector);
        const mustCrossDitchWest =
          phaseIndex >= 2 &&
          sec &&
          this.targetSector === 'hill' &&
          ditchX !== undefined &&
          this.pos.x > ditchX - 6.5;

        if (mustCrossDitchWest) {
          // Don't stall east of the AT Ditch sniping at Hill 252.2 — push straight through the breach!
          desiredPos = new THREE.Vector3(
            sec.x + Math.cos(this.sectorSlotAngle) * sec.radius * 0.68,
            0,
            sec.z + Math.sin(this.sectorSlotAngle) * sec.radius * 0.68
          );
          standOff = 4.0;
          urgencyMult = 1.05;
        } else if (this.lockedEnemy && this.lockedEnemy.alive) {
          const dEnemy = this.pos.distanceTo(this.lockedEnemy.pos);
          if (dEnemy > this.range * 0.72) {
            // Actively pursue threats rather than sitting still!
            desiredPos = this.lockedEnemy.pos.clone();
            standOff = this.range * 0.56;
          } else if (dEnemy < 14) {
            // Strafe/flank laterally around heavy panzers to seek side shots!
            const toE = new THREE.Vector3().subVectors(this.lockedEnemy.pos, this.pos).normalize();
            const lat = new THREE.Vector3(-toE.z * this.flankDir, 0, toE.x * this.flankDir);
            desiredPos = this.pos.clone().addScaledVector(lat, 12);
            standOff = 2.0;
            urgencyMult = 0.72;
          } else if (sec) {
            // Creep onto unique enemy-facing firing position on sector rim
            desiredPos = new THREE.Vector3(
              sec.x + Math.cos(this.sectorSlotAngle) * sec.radius * this.sectorSlotRing,
              0,
              sec.z + Math.sin(this.sectorSlotAngle) * sec.radius * this.sectorSlotRing
            );
            standOff = 5.5;
            urgencyMult = 0.78;
          }
        } else if (sec) {
          // Sector quiet -> during Phases 1-2 actively patrol around Oktyabrskiy Village watching for counter-attacks!
          if (holdVillageLeash) {
            this.sectorSlotAngle += dt * 0.16 * (this.slotIndex % 2 === 0 ? 1 : -1);
          }
          desiredPos = new THREE.Vector3(
            sec.x + Math.cos(this.sectorSlotAngle) * sec.radius * this.sectorSlotRing,
            0,
            sec.z + Math.sin(this.sectorSlotAngle) * sec.radius * this.sectorSlotRing
          );
          standOff = 4.5;
          urgencyMult = holdVillageLeash ? 0.68 : 0.92;
        } else {
          desiredPos = this.homePos.clone();
        }

        // Enforce Phase 1-2 western village patrol leash so allies NEVER charge the AT Ditch before Phase 3!
        if (holdVillageLeash && desiredPos && desiredPos.x < leashWestX) {
          desiredPos.x = leashWestX;
        }
      }

      // Heavy-caliber assault pioneers (SU-152 / ISU-152): if blocked or stuck by an AT ditch while trying
      // to advance across it, halt and blast a breach straight through the ditch wall!
      let blastingDitch = false;
      if (this.isHeavyBreacher && !evadePt && desiredPos && world.findBlockingAtDitchCell) {
        if (this.ditchBreachCell) {
          if (this.ditchBreachCell.collapsed || !world.doesPathCrossAtDitch(this.pos, desiredPos)) {
            this.ditchBreachCell = null;
            this._ditchStuckTimer = 0;
          }
        }
        if (!this.ditchBreachCell) {
          const movedDist = Math.hypot(this.pos.x - this._ditchLastPos.x, this.pos.z - this._ditchLastPos.z);
          this._ditchLastPos.copy(this.pos);
          const nearDitch =
            world.stage?.atDitchNav && Math.abs(this.pos.x - world.stage.atDitchNav.x) < 15.5;
          if (nearDitch && movedDist < this.speed * dt * 0.35 && world.doesPathCrossAtDitch(this.pos, desiredPos)) {
            this._ditchStuckTimer += dt;
          } else {
            this._ditchStuckTimer = Math.max(0, this._ditchStuckTimer - dt * 1.5);
          }

          const stuckBlocked = this._ditchStuckTimer > 0.9;
          const cell = world.findBlockingAtDitchCell(this.pos, desiredPos, {
            maxDist: stuckBlocked ? 15 : 18,
            minDetourZ: 18,
            forceIfNear: stuckBlocked,
          });
          if (cell) {
            this.ditchBreachCell = cell;
            this._ditchStuckTimer = 0;
          }
        }

        if (this.ditchBreachCell) {
          const cell = this.ditchBreachCell;
          const distCell = Math.hypot(cell.cx - this.pos.x, cell.cz - this.pos.z);
          if (distCell > 12.5) {
            // Pull up into clean firing range right in front of the ditch wall
            const approachSide = this.pos.x >= cell.cx ? 1 : -1;
            desiredPos = new THREE.Vector3(cell.cx + approachSide * 9.5, 0, cell.cz);
          } else {
            // Halt and square our 152mm howitzer onto the ditch wall!
            blastingDitch = true;
            desiredPos = null;
          }
        }
      }

      if (desiredPos) {
        const nav =
          evadePt || this.ditchBreachCell
            ? { point: desiredPos, isRouting: false }
            : routeAroundBattleObstacles(this.pos, desiredPos, world.stage, world.ditchBreachesZ);
        const routed = nav.point;
        // CRITICAL: Never let combat standoff stall a tank short of an AT-ditch breach waypoint!
        const effectiveStandOff = nav.isRouting || this.ditchBreachCell ? 1.5 : standOff;
        const toGoal = new THREE.Vector3().subVectors(routed, this.pos);
        toGoal.y = 0;
        const dist = toGoal.length();

        if (dist > effectiveStandOff) {
          toGoal.normalize();
          // Blend smooth collision avoidance vector (dampened slightly inside narrow breach throats)
          const avoid = this._computeAvoidanceVector(allies, playerPos, world);
          if (nav.isRouting || this.ditchBreachCell) avoid.multiplyScalar(0.45);
          const steerDir = toGoal.add(avoid);
          if (steerDir.lengthSq() > 0.001) {
            const desiredYaw = Math.atan2(steerDir.x, steerDir.z);
            const diff = normalizeAngle(desiredYaw - this.yaw);
            const maxTurn = dt * (this.isCasemate ? 2.0 : 2.5);
            this.yaw += Math.max(-maxTurn, Math.min(maxTurn, diff));
            moveSpeed = this.speed * (nav.isRouting ? Math.max(1.0, urgencyMult) : urgencyMult) * (Math.abs(diff) < 0.85 ? 1.0 : 0.42);
          }
        }
      }

      // Casemates (SU-76M, SU-152, ISU-152) square hull toward ditch breach target or locked enemy when stationary
      const urgentCloseEnemy =
        this.lockedEnemy && this.lockedEnemy.alive && this.pos.distanceTo(this.lockedEnemy.pos) < 16;
      const activeDitchTarget = blastingDitch && !urgentCloseEnemy ? this.ditchBreachCell : null;
      if (this.isCasemate && !evadePt && moveSpeed < 0.6) {
        if (activeDitchTarget) {
          const aimYaw = Math.atan2(activeDitchTarget.cx - this.pos.x, activeDitchTarget.cz - this.pos.z);
          const diff = normalizeAngle(aimYaw - this.yaw);
          const maxTurn = dt * 2.4;
          this.yaw += Math.max(-maxTurn, Math.min(maxTurn, diff));
        } else if (this.lockedEnemy) {
          const aimYaw = Math.atan2(
            this.lockedEnemy.pos.x - this.pos.x,
            this.lockedEnemy.pos.z - this.pos.z
          );
          const diff = normalizeAngle(aimYaw - this.yaw);
          const maxTurn = dt * 2.2;
          this.yaw += Math.max(-maxTurn, Math.min(maxTurn, diff));
        }
      }

      const fwdX = Math.sin(this.yaw);
      const fwdZ = Math.cos(this.yaw);
      const terrain = world.getTerrainSample
        ? world.getTerrainSample(this.pos.x, this.pos.z, moveSpeed > 0.05 ? fwdX : 0, moveSpeed > 0.05 ? fwdZ : 0, fwdX, fwdZ)
        : { speedMult: 1.0, groundY: 0, pitchX: 0 };

      if (moveSpeed > 0.05) {
        const finalSpd = moveSpeed * terrain.speedMult;
        this.pos.x += fwdX * finalSpd * dt;
        this.pos.z += fwdZ * finalSpd * dt;

        world.resolveTankCollisions(this.pos, this.radius);
        world.crushEnvironmentAt(this.pos.x, this.pos.z, this.radius * 0.85);

        for (const w of this.entity.wheels) {
          w.rotation.x += finalSpd * dt * 2.1;
        }
      }

      this.terrainPitch += (terrain.pitchX - this.terrainPitch) * Math.min(1, dt * 8.5);
      this.pos.y = terrain.groundY;
      this.root.position.copy(this.pos);
      this.root.rotation.y = this.yaw;
      this.root.rotation.x = this.terrainPitch;
    } else {
      // Keep static emplacements grounded cleanly on Hill / terrain height
      const gY = world.getGroundHeight ? world.getGroundHeight(this.pos.x, this.pos.z) : 0;
      this.pos.y = gY;
      this.root.position.copy(this.pos);
    }

    // 3. Turret / Gun Aiming & Firing! (Priority: point-blank enemy < 16u > ditch breaching > regular enemy)
    const urgentEnemyForFire =
      this.lockedEnemy && this.lockedEnemy.alive && this.pos.distanceTo(this.lockedEnemy.pos) < 16;
    const ditchTarget =
      this.isHeavyBreacher && this.ditchBreachCell && !this.ditchBreachCell.collapsed && !urgentEnemyForFire
        ? this.ditchBreachCell
        : null;
    const ditchDist = ditchTarget ? Math.hypot(ditchTarget.cx - this.pos.x, ditchTarget.cz - this.pos.z) : Infinity;

    if (ditchTarget && ditchDist <= 14.5) {
      const desiredWorldYaw = Math.atan2(ditchTarget.cx - this.pos.x, ditchTarget.cz - this.pos.z);
      if (!this.isCasemate) {
        let relDesired = normalizeAngle(desiredWorldYaw - this.yaw);
        if (this.maxTraverse) {
          relDesired = Math.max(-this.maxTraverse, Math.min(this.maxTraverse, relDesired));
        }
        const aimDiff = normalizeAngle(relDesired - this.turretYaw);
        const turnRate = dt * 3.0;
        this.turretYaw += Math.max(-turnRate, Math.min(turnRate, aimDiff));
        this.entity.turretYaw = this.turretYaw;
        this.entity.turret.rotation.y = this.turretYaw;
      }

      const firingWorldYaw = this.yaw + (this.isCasemate ? 0 : this.turretYaw);
      const finalErr = Math.abs(normalizeAngle(desiredWorldYaw - firingWorldYaw));
      if (finalErr < 0.24 && this.fireCooldown <= 0) {
        this.fireCooldown = this.fireRate * 0.78; // Purposeful demolition cadence!
        this.entity.triggerFireRecoil();
        const muzzlePos = this.getMuzzleWorldPos();
        const dir = new THREE.Vector3(Math.sin(firingWorldYaw), 0, Math.cos(firingWorldYaw));
        const shotDist = Math.hypot(ditchTarget.cx - muzzlePos.x, ditchTarget.cz - muzzlePos.z);

        combat.fireAllyShell(muzzlePos, dir, {
          damage: this.damage,
          speed: this.shotSpeed,
          splashRadius: Math.max(3.6, this.splash),
          sourceKind: this.sourceKind,
          originPos: this.pos.clone(),
          isDir: true,
          isScriptedAlly: !this.isPlayerEscort,
          targetDist: shotDist,
        });
        combat.spawnMuzzleFlash(muzzlePos, dir, 1.0);
        if (sfx && this.pos.distanceTo(playerPos) < 75) {
          sfx.playEnemyShot('heavy');
        }
      }
    } else if (this.lockedEnemy && this.lockedEnemy.alive) {
      const distToEnemy = this.pos.distanceTo(this.lockedEnemy.pos);
      const desiredWorldYaw = Math.atan2(
        this.lockedEnemy.pos.x - this.pos.x,
        this.lockedEnemy.pos.z - this.pos.z
      );

      if (!this.isCasemate) {
        let relDesired = normalizeAngle(desiredWorldYaw - this.yaw);
        if (this.maxTraverse) {
          relDesired = Math.max(-this.maxTraverse, Math.min(this.maxTraverse, relDesired));
        }
        const aimDiff = normalizeAngle(relDesired - this.turretYaw);
        const turnRate = dt * (this.isStatic ? 2.5 : 3.0);
        this.turretYaw += Math.max(-turnRate, Math.min(turnRate, aimDiff));
        this.entity.turretYaw = this.turretYaw;
        this.entity.turret.rotation.y = this.turretYaw;
      }

      const firingWorldYaw = this.yaw + (this.isCasemate ? 0 : this.turretYaw);
      const finalErr = Math.abs(normalizeAngle(desiredWorldYaw - firingWorldYaw));

      if (distToEnemy <= this.range && finalErr < 0.22 && this.fireCooldown <= 0) {
        this.fireCooldown = this.fireRate * (0.9 + Math.random() * 0.2);
        this.entity.triggerFireRecoil();

        const muzzlePos = this.getMuzzleWorldPos();
        const spread = (Math.random() - 0.5) * 0.05;
        const shotYaw = firingWorldYaw + spread;
        const dir = new THREE.Vector3(Math.sin(shotYaw), 0, Math.cos(shotYaw));

        combat.fireAllyShell(muzzlePos, dir, {
          damage: this.damage,
          speed: this.shotSpeed,
          splashRadius: this.splash,
          sourceKind: this.sourceKind,
          originPos: this.pos.clone(),
          isDir: true,
          isScriptedAlly: !this.isPlayerEscort,
        });
        combat.spawnMuzzleFlash(muzzlePos, dir, this.sourceKind === 'ally152' ? 0.95 : 0.45);
        if (sfx && this.pos.distanceTo(playerPos) < 62) {
          sfx.playEnemyShot(this.sourceKind === 'ally152' ? 'heavy' : 'light');
        }
      }
    }

    if (this.hpBarGroup) {
      this.hpBarGroup.rotation.y = -this.yaw;
    }
  }
}
