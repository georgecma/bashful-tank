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
import {
  buildT70mModel,
  buildBa64bModel,
} from './sovietLightArmor.js';
import {
  buildSu76mModel,
  buildZsu37Model,
} from './sovietLightSpas.js';
import {
  buildT35Model,
  buildKv5Model,
} from './sovietSuperHeavies.js';
import {
  buildMaximNest,
} from './sovietMaximNest.js';
import { ensureSovietCamoUVs } from './shared.js';
import {
  HIT_FLASH_DURATION,
  COMMANDER_DUCK_DURATION,
  tagCommanderRoot,
  setupUnifiedTiltRig,
  collectArmorFlashMaterials,
  discoverCommanders,
  updateArmorHitFlash,
  updateCommandersAnim,
} from '../hitFlinch.js';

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
  t70m: {
    name: 'T-70M (Model 1942)',
    shortLabel: 'T-70M (1942)',
    category: 'Soviet Light Infantry Tank',
    gunDesc: '45 mm 20-K L/46 · Offset Welded Turret',
    hp: 95,
    speed: 5.8,
    radius: 1.85,
    weightClass: 'light',
    massTons: 9.8,
    caliberMm: 45,
    recoilKind: 'standard',
    commander: 'Taiga Sable Scout (Tanker Beret)',
  },
  ba64b: {
    name: 'BA-64B Armored Scout Car',
    shortLabel: 'BA-64B Scout',
    category: 'Soviet Light 4×4 Recon Car',
    gunDesc: '7.62 mm DT-29 MG · Faceted Open-Top Turret',
    hp: 65,
    speed: 6.9,
    radius: 1.55,
    weightClass: 'light',
    massTons: 2.43,
    caliberMm: 7.62,
    recoilKind: 'mg_nest',
    commander: 'Taiga Sable Scout (Tanker Beret)',
  },
  su76m: {
    name: 'SU-76M (76mm ZiS-3)',
    shortLabel: 'SU-76M',
    category: 'Soviet Light Self-Propelled Gun',
    gunDesc: '76.2 mm ZiS-3Sh L/42 · Open-Top Rear Casemate',
    hp: 115,
    speed: 5.2,
    radius: 2.05,
    weightClass: 'light',
    isCasemate: true,
    massTons: 10.5,
    caliberMm: 76.2,
    recoilKind: 'standard',
    commander: 'Flak Otter Gunner (Headset & Cap)',
  },
  zsu37: {
    name: 'ZSU-37 (1945 · 37mm 61-K)',
    shortLabel: 'ZSU-37 SPAAG',
    category: 'Soviet Self-Propelled AA Gun',
    gunDesc: '37 mm 61-K L/67 · Open-Top AA Turret (WWII)',
    hp: 110,
    speed: 5.1,
    radius: 2.05,
    weightClass: 'light',
    massTons: 11.5,
    caliberMm: 37,
    recoilKind: 'auto_37mm',
    commander: 'Flak Otter Gunner (Headset & Cap)',
  },
  t35: {
    name: 'T-35 Heavy Landship (5-Turret)',
    shortLabel: 'T-35 Landship',
    category: 'Soviet Multi-Turret Super-Heavy',
    gunDesc: '76.2 mm KT-28 + 2× 45 mm + 2× DT MG Turrets',
    hp: 340,
    speed: 2.6,
    radius: 3.55,
    weightClass: 'super_heavy',
    massTons: 50.0,
    caliberMm: 76.2,
    recoilKind: 'standard',
    commander: 'Amur Tiger Marshal (Guards Cap)',
  },
  kv5: {
    name: 'KV-5 (Object 225 · 107mm ZiS-6)',
    shortLabel: 'KV-5 (107mm)',
    category: 'Soviet 100-Ton Super-Heavy Tank',
    gunDesc: '107 mm ZiS-6 L/42 + Front R2-D2 MG Mini-Turret',
    hp: 460,
    speed: 2.9,
    radius: 3.35,
    weightClass: 'super_heavy',
    massTons: 100.0,
    caliberMm: 107,
    recoilKind: 'high_vel',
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
  maxim_nest: {
    name: 'PM M1910/30 Maxim MG Nest',
    shortLabel: 'Maxim MG Nest',
    category: 'Soviet Static Heavy MG Emplacement',
    gunDesc: '7.62 mm Water-Cooled Maxim · Sokolov Shield & Pit',
    hp: 70,
    speed: 0,
    radius: 1.7,
    weightClass: 'light',
    isStatic: true,
    maxTraverse: Math.PI * 0.72,
    massTons: 0.065,
    caliberMm: 7.62,
    recoilKind: 'mg_nest',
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
  } else if (recoilKind === 'mg_nest') {
    return {
      massTons,
      caliberMm,
      barrelKick: 0.085,
      barrelReturn: 6.0,
      hullKickVel: 0.18,
      suspK: 66,
      suspDamp: 8.4,
      hitFlinch: 0.92,
    };
  } else if (recoilKind === 'auto_37mm') {
    return {
      massTons,
      caliberMm,
      barrelKick: 0.28,
      barrelReturn: 4.4,
      hullKickVel: 0.55,
      suspK: 72,
      suspDamp: 9.8,
      hitFlinch: 0.85,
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
  constructor(type, x = 0, z = 0, options = {}) {
    const spec = SOVIET_UNIT_SPECS[type];
    if (!spec) throw new Error(`Unknown Soviet unit type: ${type}`);

    this.type = type;
    this.spec = spec;
    this.name = options.nameOverride || spec.name;
    this.shortLabel = options.shortLabelOverride || spec.shortLabel;
    this.category = spec.category;
    this.camoOverride = options.camoOverride || null;
    this.hideSpecialMarkings = !!options.hideSpecialMarkings;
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
    this.commanderDuck = 0;
    this.commanderFireTimer = 0;
    this.animClock = 0;

    this._buildVisual();
    ensureSovietCamoUVs(this.root, 0.34);

    if (this.commanderHead) {
      tagCommanderRoot(this.commanderHead);
    }

    // Unified tilt rig: mobile vehicles rock their whole hull; static emplacements keep
    // their dirt/sandbag/timber pit grounded while only the gun/carriage jolts & flashes!
    const rig = setupUnifiedTiltRig(this.root, this.turret, { groundedPit: this.isStatic });
    this.hullTilt = rig.hullTilt;
    this.flashMats = collectArmorFlashMaterials(rig.flashScope);
    this.commanders = discoverCommanders(this.root);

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
      case 't70m': return buildT70mModel(this);
      case 'ba64b': return buildBa64bModel(this);
      case 'su76m': return buildSu76mModel(this);
      case 'zsu37': return buildZsu37Model(this);
      case 't35': return buildT35Model(this);
      case 'kv5': return buildKv5Model(this);
      case 'su85': return buildSu85Model(this);
      case 'su152': return buildSu152Model(this);
      case 'isu152': return buildIsu152Model(this);
      case 'zis3': return buildZis3Nest(this);
      case 'bs3': return buildBs3Nest(this);
      case 'b4_203mm': return buildB4Howitzer(this);
      case 'maxim_nest': return buildMaximNest(this);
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
    this.commanderFireTimer = 0.45;
  }

  triggerHitFlinch(intensity = 1.0, localDirX = 0, localDirZ = -1) {
    const p = this.recoilProfile;
    if (!p) return;
    const k = p.hitFlinch * intensity;
    this.pitchVel += k * localDirZ * 1.08;
    this.rollVel += k * localDirX * 1.02 + (Math.random() - 0.5) * k * 0.35;
    this.commanderDuck = COMMANDER_DUCK_DURATION;
  }

  takeDamage(amount) {
    this.hitFlash = HIT_FLASH_DURATION;
    this.commanderDuck = COMMANDER_DUCK_DURATION;
    this.triggerHitFlinch(Math.min(1.4, 0.55 + amount / 110));
    this.hp = Math.max(1, this.hp - amount);
    return false;
  }

  updateVisuals(dt) {
    this.animClock += dt;

    // Unified armor-only hit flash decay
    this.hitFlash = updateArmorHitFlash(this.flashMats, this.hitFlash, dt);

    // Damped spring suspension pitch & roll (or gun-carriage jolt on grounded emplacements)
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

    if (this.commanderDuck > 0) {
      this.commanderDuck = Math.max(0, this.commanderDuck - dt);
    }
    if (this.commanderFireTimer > 0) {
      this.commanderFireTimer = Math.max(0, this.commanderFireTimer - dt);
    }
    updateCommandersAnim(this.commanders, dt, this.animClock, this.commanderDuck, this.commanderFireTimer);
  }
}
