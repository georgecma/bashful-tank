import * as THREE from 'three';
import {
  buildT34_76Model,
  buildT34_85Model,
  buildKv1Model,
  buildIs2Model,
  buildIs3Model,
} from './sovietTanks.js';
import {
  buildSu85Model,
  buildSu152Model,
  buildIsu152Model,
} from './sovietTds.js';
import {
  buildZis3Nest,
  buildBs3Nest,
  buildB4Howitzer,
} from './sovietEmplacements.js';

/**
 * Historical specs, caliber-vs-weight recoil profiles, and gallery metadata for
 * all 10 new Soviet armored vehicles & artillery/AT emplacements.
 */
export const SOVIET_UNIT_SPECS = {
  t34_76: {
    name: 'T-34-76 (Model 1943)',
    shortLabel: 'T-34-76 (1943)',
    category: 'Soviet Medium Tank',
    gunDesc: '76.2 mm F-34 L/42 · Hexagonal Turret',
    hp: 155,
    speed: 5.4,
    radius: 2.35,
    weightClass: 'medium',
    massTons: 30.9,
    caliberMm: 76.2,
    recoilKind: 'standard',
    commander: 'Guards Husky (TSh-4)',
  },
  t34_85: {
    name: 'T-34-85 (Model 1944)',
    shortLabel: 'T-34-85 (1944)',
    category: 'Soviet Medium Tank',
    gunDesc: '85 mm ZiS-S-53 L/54.6 · 3-Man Cast Turret',
    hp: 185,
    speed: 5.2,
    radius: 2.4,
    weightClass: 'medium',
    massTons: 32.0,
    caliberMm: 85,
    recoilKind: 'high_vel',
    commander: 'Guards Husky (TSh-4)',
  },
  kv1: {
    name: 'KV-1 (Model 1941)',
    shortLabel: 'KV-1 (1941)',
    category: 'Soviet Heavy Tank',
    gunDesc: '76.2 mm ZiS-5 L/41.5 · Welded Turret',
    hp: 255,
    speed: 3.4,
    radius: 2.6,
    weightClass: 'heavy',
    massTons: 45.0,
    caliberMm: 76.2,
    recoilKind: 'standard',
    commander: 'Cinnamon Bear (Ushanka)',
  },
  is2: {
    name: 'IS-2 (Model 1944)',
    shortLabel: 'IS-2 (1944)',
    category: 'Soviet Breakthrough Heavy',
    gunDesc: '122 mm D-25T L/43 · Sloped Glacis',
    hp: 310,
    speed: 3.7,
    radius: 2.65,
    weightClass: 'heavy',
    massTons: 46.0,
    caliberMm: 122,
    recoilKind: 'heavy_brake',
    commander: 'Cinnamon Bear (Ushanka)',
  },
  is3: {
    name: 'IS-3 (Model 1945 · Object 703)',
    shortLabel: 'IS-3 (1945)',
    category: 'Soviet Super-Heavy Breakthrough Tank',
    gunDesc: '122 mm D-25T L/43 · Pike Nose & Frying-Pan Dome',
    hp: 375,
    speed: 3.6,
    radius: 2.7,
    weightClass: 'super_heavy',
    massTons: 46.5,
    caliberMm: 122,
    recoilKind: 'heavy_brake',
    commander: 'Amur Tiger Marshal (Guards Cap)',
  },
  su85: {
    name: 'SU-85 Tank Destroyer',
    shortLabel: 'SU-85',
    category: 'Soviet Tank Destroyer (Casemate)',
    gunDesc: '85 mm D-5S L/51.6 · T-34 Chassis',
    hp: 160,
    speed: 5.0,
    radius: 2.35,
    weightClass: 'medium',
    isCasemate: true,
    massTons: 29.6,
    caliberMm: 85,
    recoilKind: 'high_vel',
    commander: 'Steppe Lynx (Goggles)',
  },
  su152: {
    name: 'SU-152 "Zveroboy"',
    shortLabel: 'SU-152',
    category: 'Soviet Heavy Assault Gun (Casemate)',
    gunDesc: '152.4 mm ML-20S L/29 · KV-1S Chassis',
    hp: 265,
    speed: 3.6,
    radius: 2.6,
    weightClass: 'heavy',
    isCasemate: true,
    massTons: 45.5,
    caliberMm: 152.4,
    recoilKind: 'howitzer',
    commander: 'Steppe Lynx (Goggles)',
  },
  isu152: {
    name: 'ISU-152 (152mm BL-10)',
    shortLabel: 'ISU-152 BL-10',
    category: 'Soviet Heavy Tank Destroyer (Casemate)',
    gunDesc: '152.4 mm BL-10 L/48.5 · IS-2 Chassis',
    hp: 295,
    speed: 3.7,
    radius: 2.85,
    weightClass: 'heavy',
    isCasemate: true,
    massTons: 47.0,
    caliberMm: 152.4,
    recoilKind: 'bl10',
    commander: 'Steppe Lynx (Goggles)',
  },
  zis3: {
    name: '76 mm ZiS-3 (M1942)',
    shortLabel: '76mm ZiS-3',
    category: 'Soviet Static Divisional / AT Gun',
    gunDesc: '76.2 mm ZiS-3 L/42 · Split-Trail Field Gun',
    hp: 85,
    speed: 0,
    radius: 2.05,
    weightClass: 'light',
    isStatic: true,
    maxTraverse: Math.PI / 2,
    massTons: 1.12,
    caliberMm: 76.2,
    recoilKind: 'static_at',
    commander: 'Artillery Hedgehog (SSh-40)',
  },
  bs3: {
    name: '100 mm BS-3 (M1944)',
    shortLabel: '100mm BS-3',
    category: 'Soviet Heavy Field / AT Gun',
    gunDesc: '100 mm BS-3 L/53.5 · Dual-Wheel Carriage',
    hp: 110,
    speed: 0,
    radius: 2.45,
    weightClass: 'light',
    isStatic: true,
    maxTraverse: Math.PI / 2,
    massTons: 3.65,
    caliberMm: 100,
    recoilKind: 'static_heavy_at',
    commander: 'Artillery Hedgehog (SSh-40)',
  },
  b4_203mm: {
    name: '203 mm Howitzer M1931 (B-4)',
    shortLabel: '203mm B-4',
    category: 'Soviet Siege Howitzer ("Sledgehammer")',
    gunDesc: '203 mm B-4 L/25 · Tracked Crawler Carriage',
    hp: 195,
    speed: 0,
    radius: 3.3,
    weightClass: 'heavy',
    isStatic: true,
    maxTraverse: Math.PI / 4,
    massTons: 17.7,
    caliberMm: 203,
    recoilKind: 'siege_b4',
    commander: 'Artillery Hedgehog (SSh-40)',
  },
};

function computeSovietRecoilProfile(spec) {
  const { massTons, caliberMm, recoilKind } = spec;
  const suspK = Math.max(40, Math.min(92, 54 + (52 / Math.max(8, massTons)) * 10));
  const suspDamp = Math.sqrt(suspK) * 1.16;
  const hitFlinch = Math.min(1.5, Math.max(0.28, 0.82 * Math.pow(52 / Math.max(10, massTons), 0.42)));

  let barrelKick = Math.min(0.95, Math.max(0.24, 0.14 + (caliberMm / 152) * 0.54));
  let barrelReturn = Math.max(0.9, 2.75 - (caliberMm / 152) * 1.05);
  let calForce = Math.pow(caliberMm / 152, 1.48);

  if (recoilKind === 'high_vel') {
    calForce *= 1.18;
    barrelKick *= 1.06;
  } else if (recoilKind === 'heavy_brake') {
    calForce *= 1.12;
    barrelKick = 0.62;
    barrelReturn = 1.55;
  } else if (recoilKind === 'howitzer') {
    calForce *= 1.15;
    barrelKick = 0.85;
    barrelReturn = 1.4;
  } else if (recoilKind === 'bl10') {
    calForce *= 1.38;
    barrelKick = 0.96;
    barrelReturn = 1.25;
  } else if (recoilKind === 'static_at') {
    return {
      massTons,
      caliberMm,
      barrelKick: 0.46,
      barrelReturn: 2.2,
      hullKickVel: 1.05,
      suspK: 76,
      suspDamp: 10.2,
      hitFlinch: 0.72,
    };
  } else if (recoilKind === 'static_heavy_at') {
    return {
      massTons,
      caliberMm,
      barrelKick: 0.62,
      barrelReturn: 1.75,
      hullKickVel: 1.15,
      suspK: 70,
      suspDamp: 9.8,
      hitFlinch: 0.65,
    };
  } else if (recoilKind === 'siege_b4') {
    return {
      massTons,
      caliberMm,
      barrelKick: 0.86,
      barrelReturn: 0.82,
      hullKickVel: 0.96,
      suspK: 48,
      suspDamp: 8.2,
      hitFlinch: 0.46,
    };
  }

  const massResist = Math.pow(52 / Math.max(4.5, massTons), 0.56);
  const hullKickVel = Math.min(2.2, Math.max(0.35, calForce * massResist * 1.65));

  return {
    massTons,
    caliberMm,
    barrelKick,
    barrelReturn,
    hullKickVel,
    suspK,
    suspDamp,
    hitFlinch,
  };
}

/**
 * Live interactive 3D Soviet vehicle/emplacement entity with full caliber-vs-weight
 * Fire Recoil, Hit Flinch, turret rotation, spinning road wheels, and KV-2-style
 * commander head sway — used directly in `tank-preview.html` and ready for gameplay!
 */
export class SovietUnitEntity {
  constructor(type, x = 0, z = 0) {
    const spec = SOVIET_UNIT_SPECS[type];
    if (!spec) throw new Error(`Unknown Soviet unit type: ${type}`);

    this.type = type;
    this.spec = spec;
    this.name = spec.name;
    this.shortLabel = spec.shortLabel;
    this.category = spec.category;
    this.isCasemate = !!spec.isCasemate;
    this.isStatic = !!spec.isStatic;
    this.maxHp = spec.hp;
    this.hp = spec.hp;
    this.speed = spec.speed;
    this.radius = spec.radius;
    this.pos = new THREE.Vector3(x, 0, z);
    this.yaw = 0;
    this.turretYaw = 0;
    this.alive = true;

    this.root = new THREE.Group();
    this.root.position.copy(this.pos);
    this.turret = new THREE.Group();
    this.muzzle = new THREE.Object3D();
    this.flashMats = [];
    this.wheels = [];
    this.barrelGroup = null;
    this.barrelBaseZ = 0;
    this.commanderHead = null;
    this.commanderBaseY = 0;
    this.commanderBaseRotY = 0;

    this.recoilProfile = computeSovietRecoilProfile(spec);
    this.pitchAngle = 0;
    this.pitchVel = 0;
    this.rollAngle = 0;
    this.rollVel = 0;
    this.barrelRecoil = 0;
    this.hitFlash = 0;
    this.animClock = 0;

    this._buildVisual();

    // Wrap vehicle visual geometry inside `hullTilt` for 2-axis pitch/roll recoil rocking
    this.hullTilt = new THREE.Group();
    while (this.root.children.length > 0) {
      this.hullTilt.add(this.root.children[0]);
    }
    this.root.add(this.hullTilt);

    if (this.barrelGroup) {
      this.barrelBaseZ = this.barrelGroup.position.z;
    }
    if (this.commanderHead) {
      this.commanderBaseY = this.commanderHead.position.y;
      this.commanderBaseRotY = this.commanderHead.rotation.y;
    }
  }

  _track(mat) {
    if (mat && mat.emissive && mat.emissive.getHex() === 0) {
      this.flashMats.push(mat);
    }
    return mat;
  }

  _buildVisual() {
    switch (this.type) {
      case 't34_76': return buildT34_76Model(this);
      case 't34_85': return buildT34_85Model(this);
      case 'kv1': return buildKv1Model(this);
      case 'is2': return buildIs2Model(this);
      case 'is3': return buildIs3Model(this);
      case 'su85': return buildSu85Model(this);
      case 'su152': return buildSu152Model(this);
      case 'isu152': return buildIsu152Model(this);
      case 'zis3': return buildZis3Nest(this);
      case 'bs3': return buildBs3Nest(this);
      case 'b4_203mm': return buildB4Howitzer(this);
      default: return buildT34_76Model(this);
    }
  }

  triggerFireRecoil() {
    const p = this.recoilProfile;
    if (!p) return;
    this.barrelRecoil = p.barrelKick;
    const fireYaw = this.isCasemate ? 0 : this.turretYaw;
    this.pitchVel += -p.hullKickVel * Math.cos(fireYaw);
    this.rollVel += p.hullKickVel * 0.88 * Math.sin(fireYaw);
  }

  triggerHitFlinch(intensity = 1.0, localDirX = 0, localDirZ = -1) {
    const p = this.recoilProfile;
    if (!p) return;
    const k = p.hitFlinch * intensity;
    this.pitchVel += k * localDirZ * 1.08;
    this.rollVel += k * localDirX * 1.02 + (Math.random() - 0.5) * k * 0.35;
  }

  takeDamage(amount) {
    this.hitFlash = 0.24;
    this.triggerHitFlinch(Math.min(1.4, 0.55 + amount / 110));
    this.hp = Math.max(1, this.hp - amount);
    return false;
  }

  updateVisuals(dt) {
    this.animClock += dt;

    // Hit flash decay
    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      const glow = (this.hitFlash / 0.24) * 0.65;
      for (const m of this.flashMats) {
        m.emissive.setRGB(glow, glow * 0.35, glow * 0.14);
      }
    } else if (this.flashMats.length > 0 && this.flashMats[0].emissive.r > 0) {
      for (const m of this.flashMats) m.emissive.setRGB(0, 0, 0);
    }

    // Damped spring suspension pitch & roll
    const p = this.recoilProfile;
    if (p) {
      const pitchAcc = -p.suspK * this.pitchAngle - p.suspDamp * this.pitchVel;
      const rollAcc = -p.suspK * 1.12 * this.rollAngle - p.suspDamp * 1.06 * this.rollVel;
      this.pitchVel += pitchAcc * dt;
      this.pitchAngle += this.pitchVel * dt;
      this.rollVel += rollAcc * dt;
      this.rollAngle += this.rollVel * dt;

      this.pitchAngle = Math.max(-0.22, Math.min(0.22, this.pitchAngle));
      this.rollAngle = Math.max(-0.22, Math.min(0.22, this.rollAngle));

      if (this.hullTilt) {
        this.hullTilt.rotation.x = this.pitchAngle;
        this.hullTilt.rotation.z = this.rollAngle;
      }

      // Hydraulic barrel return
      if (this.barrelRecoil > 0) {
        this.barrelRecoil = Math.max(0, this.barrelRecoil - p.barrelReturn * dt);
      }
      if (this.barrelGroup) {
        this.barrelGroup.position.z = this.barrelBaseZ - this.barrelRecoil;
      }
    }

    // Natural KV-2-style plush commander head sway & subtle breath bob!
    if (this.commanderHead) {
      this.commanderHead.rotation.y = this.commanderBaseRotY + Math.sin(this.animClock * 1.35) * 0.11;
      this.commanderHead.position.y = this.commanderBaseY + Math.sin(this.animClock * 2.4) * 0.014;
    }
  }
}
