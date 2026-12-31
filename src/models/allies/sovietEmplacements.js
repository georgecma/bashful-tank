import * as THREE from 'three';
import { makeStyledMaterial } from '../../engine/scene.js';
import { createSideExtrudeGeo } from '../axis/shared.js';
import { createSovietArmorScheme } from './shared.js';
import { buildPlushSovietHedgehog } from './sovietCritters.js';

// ============================================================================
// SHARED SOVIET ARTILLERY / AT EMPLACEMENT PALETTE & GEOMETRY HELPERS
// True 1:1 KV-2 Game Scale (~1.40 m/u length, ~1.05 m/u height/width)
// Forward = +Z | Left (Gunner's Station) = +X
// ============================================================================

function createSovietEmplacementMaterials(e, scheme = 'standard_4bo') {
  const armor = createSovietArmorScheme(e, scheme, { roughness: 0.68, metalness: 0.24 });
  return {
    olive: armor.oliveMain,
    oliveDark: armor.oliveDark,
    oliveLight: armor.oliveLight,
    steel: makeStyledMaterial(0x4a5054, { roughness: 0.44, metalness: 0.66 }),
    gunMetal: makeStyledMaterial(0x343a3e, { roughness: 0.4, metalness: 0.72 }),
    chrome: makeStyledMaterial(0x9ca4aa, { roughness: 0.24, metalness: 0.84 }),
    brass: makeStyledMaterial(0xdcb148, { roughness: 0.34, metalness: 0.66 }),
    warhead: makeStyledMaterial(0x3d4436, { roughness: 0.48, metalness: 0.52 }),
    tire: makeStyledMaterial(0x1f2123, { roughness: 0.92, metalness: 0.05 }),
    track: makeStyledMaterial(0x28292b, { roughness: 0.82, metalness: 0.38 }),
    bore: makeStyledMaterial(0x0d0d0d, { roughness: 0.95, metalness: 0.05 }),
    bag: makeStyledMaterial(0xa7956f, { roughness: 0.95 }),
    bagAlt: makeStyledMaterial(0x91805d, { roughness: 0.96 }),
    earth: makeStyledMaterial(0x564632, { roughness: 0.96 }),
    wood: makeStyledMaterial(0x825a34, { roughness: 0.9 }),
    woodDark: makeStyledMaterial(0x5c3c22, { roughness: 0.93 }),
    logBark: makeStyledMaterial(0x4f3926, { roughness: 0.95 }),
    logEnd: makeStyledMaterial(0x9a774f, { roughness: 0.9 }),
    bush: makeStyledMaterial(0x475e33, { roughness: 0.94, flatShading: true }),
    leather: makeStyledMaterial(0x4a3121, { roughness: 0.82 }),
    tunic: makeStyledMaterial(0x5a633e, { roughness: 0.88 }),
    belt: makeStyledMaterial(0x3d281a, { roughness: 0.78 }),
  };
}

/**
 * Connects two 3D points cleanly with a cylinder strut (zero floating joints).
 */
function addStrutBetween(parent, p1, p2, rTop, rBot, mat, segs = 10) {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = dir.length();
  if (len < 1e-4) return null;
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, segs), mat);
  mesh.position.addVectors(p1, p2).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Connects two 3D points cleanly with a rectangular box-section girder beam.
 */
function addBoxBeamBetween(parent, p1, p2, width, height, mat) {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = dir.length();
  if (len < 1e-4) return null;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, len), mat);
  mesh.position.addVectors(p1, p2).multiplyScalar(0.5);
  mesh.lookAt(p2);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Recessed dark circular hollow bore facing +Z.
 */
function addHollowBore(parent, x, y, z, radius, boreMat) {
  const bore = new THREE.Mesh(new THREE.CircleGeometry(radius, 18), boreMat);
  bore.position.set(x, y, z);
  parent.add(bore);
  return bore;
}

/**
 * Crisp spoked WWII artillery elevation/traverse handwheel with crank knob.
 */
function addSpokedHandwheel(parent, x, y, z, radius, steelMat, brassMat, facing = 'x', sideSign = 1) {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, radius * 0.11, 8, 18), steelMat);
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.22, radius * 0.24, radius * 0.24, 10),
    brassMat
  );
  if (facing === 'x') {
    rim.rotation.y = Math.PI / 2;
    hub.rotation.z = Math.PI / 2;
  } else {
    hub.rotation.x = Math.PI / 2;
  }
  rim.castShadow = true;
  g.add(rim);
  g.add(hub);

  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.065, radius * 0.065, radius * 1.9, 6),
      steelMat
    );
    if (facing === 'x') {
      spoke.rotation.x = (i * Math.PI) / 4;
    } else {
      spoke.rotation.z = (i * Math.PI) / 4;
    }
    g.add(spoke);
  }

  const knob = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.09, radius * 0.1, radius * 0.44, 8),
    brassMat
  );
  if (facing === 'x') {
    knob.rotation.z = Math.PI / 2;
    knob.position.set(sideSign * radius * 0.28, radius * 0.72, radius * 0.45);
  } else {
    knob.rotation.x = Math.PI / 2;
    knob.position.set(radius * 0.45, radius * 0.72, sideSign * radius * 0.28);
  }
  g.add(knob);

  parent.add(g);
  return g;
}

/**
 * Authentic Soviet wooden field-artillery ammo crate with iron bands, hinged open lid
 * and standing brass cartridges.
 */
function addSovietAmmoCrate(parent, x, y, z, rotY, mats, {
  width = 1.04,
  height = 0.4,
  depth = 0.58,
  shellCount = 3,
  shellR = 0.056,
  shellLen = 0.56,
  open = true,
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;

  const base = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), mats.wood);
  base.position.y = height * 0.5;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  // Horizontal plank grooves
  for (const sz of [-depth * 0.503, depth * 0.503]) {
    const seam = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.96, height * 0.05, 0.01),
      mats.woodDark
    );
    seam.position.set(0, height * 0.52, sz);
    g.add(seam);
  }

  // Iron reinforcement bands & end carrying cleats
  const bandW = Math.max(0.05, width * 0.058);
  for (const cx of [-width * 0.45, width * 0.45]) {
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(bandW, height + 0.024, depth + 0.026),
      mats.steel
    );
    band.position.set(cx, height * 0.5, 0);
    g.add(band);
  }

  const lidThick = Math.max(0.05, height * 0.145);
  if (open) {
    const inside = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.86, height * 0.13, depth * 0.8),
      mats.woodDark
    );
    inside.position.y = height - 0.014;
    g.add(inside);

    // Hinged open lid leaning back
    const lid = new THREE.Mesh(new THREE.BoxGeometry(width, lidThick, depth * 0.96), mats.wood);
    lid.position.set(0, height + depth * 0.36, -depth * 0.68);
    lid.rotation.x = -1.12;
    lid.castShadow = true;
    g.add(lid);

    // Standing brass cartridges + steel projectile tips
    for (let i = 0; i < shellCount; i++) {
      const frac = shellCount === 1 ? 0 : i / (shellCount - 1) - 0.5;
      const sx = frac * (width * 0.54);

      const casing = new THREE.Mesh(
        new THREE.CylinderGeometry(shellR * 0.92, shellR, shellLen * 0.72, 10),
        mats.brass
      );
      casing.position.set(sx, height + shellLen * 0.24, 0.026);
      casing.castShadow = true;
      g.add(casing);

      const proj = new THREE.Mesh(
        new THREE.ConeGeometry(shellR * 0.88, shellLen * 0.36, 10),
        mats.warhead
      );
      proj.position.set(sx, height + shellLen * 0.76, 0.026);
      g.add(proj);
    }
  } else {
    const closedLid = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.04, lidThick, depth + 0.04),
      mats.woodDark
    );
    closedLid.position.y = height + lidThick * 0.45;
    closedLid.castShadow = true;
    g.add(closedLid);

    for (const cx of [-width * 0.28, width * 0.28]) {
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.12, 0.04), mats.steel);
      clasp.position.set(cx, height - 0.026, depth * 0.51);
      g.add(clasp);
    }
  }

  parent.add(g);
  return g;
}

/**
 * Builds a stationary front-arc horseshoe sandbag parapet on `e.root` with an
 * unmistakable OPEN REAR (-Z) duckboard loading apron — matching PaK 40 visual grammar!
 */
function addHorseshoeSandbagPit(root, radius, mats, {
  arcHalfDeg = 108,
  lowerCount = 9,
  upperCount = 8,
  bagLen = 0.57,
  bagR = 0.27,
  plankSpan = 2.0,
  plankCount = 5,
  plankStep = 0.35,
  plankDepth = 0.28,
  padH = 0.1,
} = {}) {
  const arcHalf = (arcHalfDeg * Math.PI) / 180;

  // Packed-earth emplacement base pad
  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(radius + 0.19, radius + 0.4, padH, 28),
    mats.earth
  );
  pad.position.y = padH * 0.5;
  pad.receiveShadow = true;
  root.add(pad);

  // Open-rear (-Z) wooden duckboard entry planks & sleepers
  const plankStartZ = -radius * 0.44;
  for (let p = 0; p < plankCount; p++) {
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(plankSpan, 0.055, plankDepth),
      p % 2 === 0 ? mats.wood : mats.woodDark
    );
    plank.position.set(0, padH + 0.01, plankStartZ - p * plankStep);
    plank.receiveShadow = true;
    root.add(plank);
  }
  const sleeperLen = plankCount * plankStep + 0.18;
  const sleeperZ = plankStartZ - ((plankCount - 1) * plankStep) * 0.5;
  for (const sx of [-plankSpan * 0.38, plankSpan * 0.38]) {
    const sleeper = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.052, sleeperLen), mats.woodDark);
    sleeper.position.set(sx, padH - 0.008, sleeperZ);
    root.add(sleeper);
  }

  // Lower sandbag course wrapping front arc (-arcHalf..+arcHalf)
  const lowerY = padH + bagR * 0.65;
  for (let i = 0; i < lowerCount; i++) {
    const t = i / (lowerCount - 1);
    const theta = -arcHalf + t * (arcHalf * 2);
    const bx = Math.sin(theta) * radius;
    const bz = Math.cos(theta) * radius;

    const bag = new THREE.Mesh(
      new THREE.CapsuleGeometry(bagR, bagLen, 5, 8),
      i % 2 === 0 ? mats.bag : mats.bagAlt
    );
    bag.rotation.z = Math.PI / 2;
    bag.rotation.y = theta;
    bag.position.set(bx, lowerY, bz);
    bag.scale.set(1, 0.82, 1.06);
    bag.castShadow = true;
    bag.receiveShadow = true;
    root.add(bag);
  }

  // Second staggered sandbag course along front arc (leaves clean barrel clearance!)
  const upperY = padH + bagR * 1.92;
  for (let i = 0; i < upperCount; i++) {
    const t = (i + 0.5) / upperCount;
    const theta = -arcHalf + t * (arcHalf * 2);
    const bx = Math.sin(theta) * (radius + 0.025);
    const bz = Math.cos(theta) * (radius + 0.025);

    const topBag = new THREE.Mesh(
      new THREE.CapsuleGeometry(bagR * 0.88, bagLen * 0.88, 5, 8),
      i % 2 === 0 ? mats.bagAlt : mats.bag
    );
    topBag.rotation.z = Math.PI / 2;
    topBag.rotation.y = theta;
    topBag.position.set(bx, upperY, bz);
    topBag.scale.set(1, 0.82, 1.04);
    topBag.castShadow = true;
    topBag.receiveShadow = true;
    root.add(topBag);
  }

  // Sturdy vertical timber revetment end-posts framing the open rear edges
  for (const side of [-1, 1]) {
    const postTheta = side * (arcHalf + 0.06);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.115, 0.98, 8), mats.woodDark);
    post.position.set(Math.sin(postTheta) * radius, 0.5, Math.cos(postTheta) * radius);
    post.castShadow = true;
    root.add(post);
  }

  // Front-arc camouflage foliage tufts (strictly outside front sandbag rim)
  for (const theta of [-1.22, -0.48, 0.48, 1.22]) {
    const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), mats.bush);
    tuft.position.set(Math.sin(theta) * (radius + 0.19), 0.56, Math.cos(theta) * (radius + 0.19));
    tuft.scale.set(1.1, 0.78, 1.0);
    tuft.castShadow = true;
    root.add(tuft);
  }
}

/**
 * Builds a WWII Soviet GAZ-AA / ZiS-5 rubber-tired artillery wheel with dished olive rim,
 * 6 lug bolts, and steel axle hub cap.
 */
function buildSovietArtilleryWheel(radius, tireWidth, mats) {
  const w = new THREE.Group();

  // Chunky rubber tire
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, tireWidth, 20),
    mats.tire
  );
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  tire.receiveShadow = true;
  w.add(tire);

  // Outer tire shoulder chamfers for authentic pneumatic profile
  for (const sx of [-tireWidth * 0.46, tireWidth * 0.46]) {
    const sidewall = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.82, radius * 0.14, 6, 18),
      mats.tire
    );
    sidewall.rotation.y = Math.PI / 2;
    sidewall.position.x = sx;
    w.add(sidewall);
  }

  // Dished stamped-steel olive rim
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, tireWidth * 1.06, 16),
    mats.olive
  );
  rim.rotation.z = Math.PI / 2;
  w.add(rim);

  const innerDish = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, tireWidth * 1.12, 16),
    mats.oliveDark
  );
  innerDish.rotation.z = Math.PI / 2;
  w.add(innerDish);

  // Stamped radial cooling vents / rim bosses
  for (let b = 0; b < 6; b++) {
    const a = (b / 6) * Math.PI * 2;
    const lug = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.06, radius * 0.06, tireWidth * 1.2, 6),
      mats.steel
    );
    lug.rotation.z = Math.PI / 2;
    lug.position.set(0, Math.cos(a) * radius * 0.34, Math.sin(a) * radius * 0.34);
    w.add(lug);
  }

  // Projecting forged steel hub cap
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.22, radius * 0.25, tireWidth * 1.38, 12),
    mats.steel
  );
  hub.rotation.z = Math.PI / 2;
  w.add(hub);

  return w;
}

/**
 * Adds a compact olive field-tunic shoulder/torso support beneath the Artillery Hedgehog Gunner
 * so the plush head sits naturally at the gunner's station without floating.
 */
function addGunnerTorso(parent, x, y, z, mats, scale = 1.32) {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.135 * scale, 0.165 * scale, 0.26 * scale, 12),
    mats.tunic
  );
  torso.castShadow = true;
  g.add(torso);

  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.162 * scale, 0.166 * scale, 0.045 * scale, 12),
    mats.belt
  );
  belt.position.y = -0.08 * scale;
  g.add(belt);

  const buckle = new THREE.Mesh(
    new THREE.BoxGeometry(0.055 * scale, 0.042 * scale, 0.025 * scale),
    mats.brass
  );
  buckle.position.set(0, -0.08 * scale, 0.16 * scale);
  g.add(buckle);

  parent.add(g);
  return g;
}

// ============================================================================
// 1. 76 mm DIVISIONAL / AT GUN M1942 (ZiS-3)
// True 1:1 KV-2 Scale (KV-2 6.79 m = 4.85 u -> 1.40 m/u):
//   Real L = 6.10 m -> 4.36 u (z = -1.66..+2.70) — compact & shorter than KV-2!
//   Real Barrel w/ brake = 4.115 m -> 2.94 u (z = -0.24..+2.70)
//   Real W = 1.65 m -> 1.48 u (single GAZ-AA wheel/side x = ±0.66, R = 0.36)
//   Real H = 1.37 m -> 1.30 u shield top | Pit R = 1.72 u
// Verified vs All-Pyrenees & Wikipedia ZiS-3 museum walkarounds + Relic brake close-ups:
//   - ICONIC TRIPLE-TUBE STACK: prominent olive cylindrical recoil buffer ABOVE barrel
//     AND prominent olive cylindrical recuperator BELOW barrel!
//   - Authentic 4BO-olive cast tapered double-baffle ZiS-3 muzzle brake
//   - Flat rearward-tilted shield + twin rear boxes + slender round tubular split trails
// ============================================================================
export function buildZis3Nest(e) {
  // Jan 1944 Kazatin-Zhmerynka chalk/lime winter whitewash (32nd Guards Art. Regt. photo)
  const mats = createSovietEmplacementMaterials(e, 'winter_wash');

  // --- STATIONARY COMPACT HORSESHOE SANDBAG PARAPET ON e.root (R = 1.72, open rear!) ---
  addHorseshoeSandbagPit(e.root, 1.72, mats, {
    arcHalfDeg: 108,
    lowerCount: 9,
    upperCount: 8,
    bagLen: 0.48,
    bagR: 0.23,
    plankSpan: 1.7,
    plankCount: 5,
    plankStep: 0.3,
    plankDepth: 0.24,
    padH: 0.09,
  });

  // Wooden 76mm Soviet ammo crate at open rear-left (+X, -Z) + spare canisters on rear-right
  addSovietAmmoCrate(e.root, 1.16, 0.09, -1.28, -0.34, mats, {
    width: 0.82,
    height: 0.34,
    depth: 0.48,
    shellCount: 3,
    shellR: 0.044,
    shellLen: 0.44,
    open: true,
  });

  for (let c = 0; c < 2; c++) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.74, 10), mats.oliveDark);
    tube.rotation.z = Math.PI / 2;
    tube.rotation.y = -0.22 + c * 0.28;
    tube.position.set(-1.1, 0.16 + c * 0.135, -1.26 + c * 0.13);
    tube.castShadow = true;
    e.root.add(tube);
  }

  // --- ROTATING ZiS-3 GUN CARRIAGE ON e.turret ---
  e.turret.position.set(0, 0.09, 0);
  e.root.add(e.turret);

  const axleY = 0.36;
  const axleZ = 0.3;

  // Transverse axle tube + central bolster & pintle saddle
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 1.36, 12), mats.oliveDark);
  axle.rotation.z = Math.PI / 2;
  axle.position.set(0, axleY, axleZ);
  axle.castShadow = true;
  e.turret.add(axle);

  const axleHousing = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 0.25), mats.oliveDark);
  axleHousing.position.set(0, axleY + 0.022, axleZ);
  e.turret.add(axleHousing);

  const carriageSaddle = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.35, 0.46), mats.olive);
  carriageSaddle.position.set(0, 0.53, 0.2);
  carriageSaddle.castShadow = true;
  e.turret.add(carriageSaddle);

  // 1 GAZ-AA rubber-tired truck wheel per side (x = ±0.66 u, R = 0.36 u -> outer W = 1.48 u!)
  for (const side of [-1, 1]) {
    const wheel = buildSovietArtilleryWheel(0.36, 0.16, mats);
    wheel.position.set(side * 0.66, axleY, axleZ);
    e.turret.add(wheel);
    e.wheels.push(wheel);
  }

  // --- ICONIC ZiS-3 FLAT OLIVE SHIELD (W = 1.24, H = 1.04, tilted rearward ~18°, top y ≈ 1.30 u) ---
  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(0, 0.81, 0.42);
  shieldGroup.rotation.x = -0.314; // ~18° rearward tilt
  e.turret.add(shieldGroup);

  const shW = 1.24;
  const shH = 1.04;
  const hw = shW * 0.5; // 0.62
  const hh = shH * 0.5; // 0.52
  const slotHalfW = 0.135;
  const slotBottomY = -0.22;
  const slotTopY = 0.26;

  const shieldShape = new THREE.Shape();
  shieldShape.moveTo(-hw, -hh);
  shieldShape.lineTo(-hw, hh - 0.16);
  shieldShape.quadraticCurveTo(-hw, hh, -hw + 0.16, hh);
  shieldShape.lineTo(hw - 0.16, hh);
  shieldShape.quadraticCurveTo(hw, hh, hw, hh - 0.16);
  shieldShape.lineTo(hw, -hh);
  shieldShape.closePath();

  // Central barrel + top/bottom recoil cylinders cutout
  const barrelCutout = new THREE.Path();
  barrelCutout.moveTo(-slotHalfW, slotBottomY);
  barrelCutout.lineTo(slotHalfW, slotBottomY);
  barrelCutout.lineTo(slotHalfW, slotTopY);
  barrelCutout.lineTo(-slotHalfW, slotTopY);
  barrelCutout.closePath();
  shieldShape.holes.push(barrelCutout);

  // Gunner's left-side (+X) optical sight cutout
  const sightCutout = new THREE.Path();
  sightCutout.moveTo(0.24, 0.045);
  sightCutout.lineTo(0.39, 0.045);
  sightCutout.lineTo(0.39, 0.22);
  sightCutout.lineTo(0.24, 0.22);
  sightCutout.closePath();
  shieldShape.holes.push(sightCutout);

  const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, { depth: 0.042, bevelEnabled: false });
  shieldGeo.translate(0, 0, -0.021);
  const shieldPlate = new THREE.Mesh(shieldGeo, mats.olive);
  shieldPlate.castShadow = true;
  shieldPlate.receiveShadow = true;
  shieldGroup.add(shieldPlate);

  // Sight port hinged shutter frame on gunner's left (+X)
  const shutterFrame = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.2, 0.056), mats.oliveDark);
  shutterFrame.position.set(0.315, 0.135, 0.01);
  shieldGroup.add(shutterFrame);

  const shutterHole = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.14, 0.066), mats.bore);
  shutterHole.position.set(0.315, 0.135, 0.01);
  shieldGroup.add(shutterHole);

  const sightHood = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.036, 0.1), mats.oliveLight);
  sightHood.position.set(0.315, 0.24, 0.042);
  shieldGroup.add(sightHood);

  // Rearward-folded top visor flange along the top crest of the ZiS-3 shield
  const topVisor = new THREE.Mesh(new THREE.BoxGeometry(shW - 0.28, 0.038, 0.15), mats.oliveLight);
  topVisor.position.set(0, hh - 0.018, -0.075);
  topVisor.rotation.x = 0.28;
  topVisor.castShadow = true;
  shieldGroup.add(topVisor);

  // Twin rectangular olive tool / ammo boxes bolted on the REAR face of the shield wings!
  for (const side of [-1, 1]) {
    const rearBox = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.23, 0.13), mats.oliveDark);
    rearBox.position.set(side * 0.4, -0.16, -0.088);
    rearBox.castShadow = true;
    shieldGroup.add(rearBox);

    const boxLid = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.038, 0.14), mats.oliveLight);
    boxLid.position.set(side * 0.4, -0.038, -0.088);
    shieldGroup.add(boxLid);
  }

  // Sliding center armored mantlet flap bridging the barrel slot
  const centerBridge = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.14, 0.054), mats.oliveDark);
  centerBridge.position.set(0, 0.28, 0.016);
  shieldGroup.add(centerBridge);

  // Hinged lower armored apron hanging beneath the axle
  const lowerApron = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.22, 0.036), mats.oliveDark);
  lowerApron.position.set(0, 0.19, 0.54);
  lowerApron.rotation.x = -0.12;
  lowerApron.castShadow = true;
  e.turret.add(lowerApron);

  // Rear diagonal shield brace struts
  for (const side of [-1, 1]) {
    addStrutBetween(
      e.turret,
      new THREE.Vector3(side * 0.37, 0.4, 0.21),
      new THREE.Vector3(side * 0.44, 0.84, 0.36),
      0.02,
      0.024,
      mats.steel,
      8
    );
  }

  // --- SLENDER ROUND TUBULAR STEEL SPLIT TRAIL LEGS + TRIANGULAR GROUND SPADES (to z = -1.66 u!) ---
  for (const side of [-1, 1]) {
    const hip = new THREE.Vector3(side * 0.19, 0.37, 0.12);
    const toe = new THREE.Vector3(side * 0.78, 0.09, -1.6);

    const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.21), mats.oliveDark);
    hinge.position.copy(hip);
    e.turret.add(hinge);

    // Iconic ZiS-3 slender ROUND TUBULAR trail leg!
    addStrutBetween(e.turret, hip, toe, 0.048, 0.054, mats.olive, 12);

    const midPt = new THREE.Vector3().addVectors(hip, toe).multiplyScalar(0.52);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.095, 10), mats.oliveDark);
    collar.position.copy(midPt);
    const legDir = new THREE.Vector3().subVectors(toe, hip).normalize();
    collar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), legDir);
    e.turret.add(collar);

    const spadeGroup = new THREE.Group();
    spadeGroup.position.set(side * 0.81, 0.075, -1.64);
    spadeGroup.rotation.y = -side * 0.34;
    e.turret.add(spadeGroup);

    const spadePlate = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 0.065), mats.steel);
    spadePlate.position.set(0, 0.024, -0.024);
    spadePlate.rotation.x = 0.25;
    spadePlate.castShadow = true;
    spadeGroup.add(spadePlate);

    const spadeCheekGeo = createSideExtrudeGeo(
      [
        [0.024, -0.07],
        [0.185, 0.024],
        [0.024, 0.15],
      ],
      0.038
    );
    for (const cx of [-0.092, 0.092]) {
      const cheek = new THREE.Mesh(spadeCheekGeo, mats.oliveDark);
      cheek.position.set(cx, 0, -0.024);
      spadeGroup.add(cheek);
    }

    const towRing = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.02, 6, 12), mats.steel);
    towRing.rotation.x = Math.PI / 2;
    towRing.position.set(0, 0.058, -0.16);
    spadeGroup.add(towRing);
  }

  // Cleaning rod strapped neatly along the right (-X) tubular trail leg
  addStrutBetween(
    e.turret,
    new THREE.Vector3(-0.4, 0.34, -0.4),
    new THREE.Vector3(-0.73, 0.19, -1.36),
    0.016,
    0.016,
    mats.wood,
    8
  );

  // --- ICONIC ZiS-3 TRIPLE-TUBE STACK: PROMINENT CYLINDERS BOTH ABOVE AND BELOW BARREL! ---
  // Verified directly on All-Pyrenees & Wikipedia ZiS-3 museum photos:
  //   - Upper olive cylindrical recoil buffer tube ABOVE barrel (r = 0.058, z = 0.26..1.38)
  //   - Slender 76 mm barrel in the middle (y = barrelY = 0.78)
  //   - Lower olive cylindrical recuperator tube BELOW barrel (r = 0.062, z = 0.22..1.44)
  //   - Held cleanly by slim cradle trough rails + twin circular steel yoke bands so BOTH
  //     top AND bottom olive cylinders read clearly as twin parallel cylinders sandwiching the gun!
  const barrelY = 0.78;

  // Slim center guide rails directly under barrel bridging carriage to lower cylinder
  const cradleSpine = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 1.02), mats.oliveDark);
  cradleSpine.position.set(0, barrelY - 0.078, 0.74);
  e.turret.add(cradleSpine);

  // 1) PROMINENT EXPOSED LOWER OLIVE CYLINDRICAL RECUPERATOR TUBE BELOW THE BARREL!
  const lowerRecup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.062, 0.064, 1.24, 14),
    mats.olive
  );
  lowerRecup.rotation.x = Math.PI / 2;
  lowerRecup.position.set(0, barrelY - 0.132, 0.84); // z = 0.22..1.46
  lowerRecup.castShadow = true;
  e.turret.add(lowerRecup);

  const lowCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.07, 0.072, 14), mats.oliveDark);
  lowCollar.rotation.x = Math.PI / 2;
  lowCollar.position.set(0, barrelY - 0.132, 1.46);
  e.turret.add(lowCollar);

  const lowCap = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.062, 0.085, 12), mats.steel);
  lowCap.rotation.x = Math.PI / 2;
  lowCap.position.set(0, barrelY - 0.132, 1.53);
  e.turret.add(lowCap);

  const lowPlug = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.036, 8), mats.brass);
  lowPlug.rotation.x = Math.PI / 2;
  lowPlug.position.set(0, barrelY - 0.132, 1.585);
  e.turret.add(lowPlug);

  // 2) PROMINENT EXPOSED UPPER OLIVE CYLINDRICAL RECOIL BUFFER TUBE ABOVE THE BARREL!
  const upperRecup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.058, 1.16, 14),
    mats.olive
  );
  upperRecup.rotation.x = Math.PI / 2;
  upperRecup.position.set(0, barrelY + 0.132, 0.84); // z = 0.26..1.42
  upperRecup.castShadow = true;
  e.turret.add(upperRecup);

  const upCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.064, 0.068, 14), mats.oliveDark);
  upCollar.rotation.x = Math.PI / 2;
  upCollar.position.set(0, barrelY + 0.132, 1.42);
  e.turret.add(upCollar);

  const upCap = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.056, 0.08, 12), mats.steel);
  upCap.rotation.x = Math.PI / 2;
  upCap.position.set(0, barrelY + 0.132, 1.49);
  e.turret.add(upCap);

  const upPlug = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.034, 8), mats.brass);
  upPlug.rotation.x = Math.PI / 2;
  upPlug.position.set(0, barrelY + 0.132, 1.54);
  e.turret.add(upPlug);

  // Twin slim steel vertical yoke clamps uniting upper cylinder, barrel slide & lower cylinder!
  for (const cz of [0.64, 1.24]) {
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.34, 0.058), mats.oliveDark);
    yoke.position.set(0, barrelY, cz);
    e.turret.add(yoke);
  }

  // Twin rear slide rails flanking the sliding-wedge breech block
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.048, 0.72), mats.steel);
    rail.position.set(side * 0.135, barrelY - 0.045, -0.08);
    e.turret.add(rail);
  }

  // Gunner's spoked elevating & traversing handwheels + panoramic sight on gunner's left (+X)
  addSpokedHandwheel(e.turret, 0.29, 0.66, 0.04, 0.122, mats.steel, mats.brass, 'x', 1);
  addSpokedHandwheel(e.turret, 0.24, 0.51, -0.1, 0.105, mats.steel, mats.brass, 'z', -1);

  const sightMount = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.18, 0.058), mats.steel);
  sightMount.position.set(0.28, 0.84, 0.18);
  e.turret.add(sightMount);

  const sightScope = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.28, 10), mats.gunMetal);
  sightScope.rotation.x = Math.PI / 2;
  sightScope.position.set(0.28, 0.92, 0.22);
  e.turret.add(sightScope);

  const sightDial = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.058, 10), mats.brass);
  sightDial.position.set(0.28, 0.96, 0.15);
  e.turret.add(sightDial);

  // --- RECOILING 76 mm L/42 BARREL (true 1:1 KV-2 length 2.94 u -> tip z = +2.70 u!) ---
  const barrelGroup = new THREE.Group();
  e.turret.add(barrelGroup);
  e.barrelGroup = barrelGroup;

  // Compact vertical sliding-wedge breech block & operating lever
  const breechBlock = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.34), mats.steel);
  breechBlock.position.set(0, barrelY, -0.18);
  breechBlock.castShadow = true;
  barrelGroup.add(breechBlock);

  const breechWedge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.068), mats.gunMetal);
  breechWedge.position.set(0, barrelY - 0.022, -0.35);
  barrelGroup.add(breechWedge);

  const breechLever = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.23, 8), mats.brass);
  breechLever.rotation.z = Math.PI / 2;
  breechLever.position.set(-0.17, barrelY + 0.068, -0.24);
  barrelGroup.add(breechLever);

  // Recoil lugs coupling breech to BOTH upper & lower cylinders!
  const recoilLug = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.31, 0.1), mats.steel);
  recoilLug.position.set(0, barrelY, 0.16);
  barrelGroup.add(recoilLug);

  for (const sy of [-1, 1]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 8), mats.chrome);
    rod.rotation.x = Math.PI / 2;
    rod.position.set(0, barrelY + sy * 0.132, 0.24);
    barrelGroup.add(rod);
  }

  // Slender smoothly tapering 76.2 mm L/42 barrel (z = -0.02..+2.42 -> muzzle brake to +2.70 u!)
  const barrelRear = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.078, 0.86, 14), mats.olive);
  barrelRear.rotation.x = Math.PI / 2;
  barrelRear.position.set(0, barrelY, 0.4);
  barrelRear.castShadow = true;
  barrelGroup.add(barrelRear);

  const barrelFront = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.066, 1.62, 14), mats.olive);
  barrelFront.rotation.x = Math.PI / 2;
  barrelFront.position.set(0, barrelY, 1.62);
  barrelFront.castShadow = true;
  barrelGroup.add(barrelFront);

  // AUTHENTIC 4BO-OLIVE CAST ROUNDED-TAPERED DOUBLE-BAFFLE ZiS-3 MUZZLE BRAKE (z = 2.40..2.70)
  // Verified directly vs Relic ZiS-3 close-ups & All-Pyrenees museum photo:
  //   - Smooth conical 4BO-olive rear taper flaring up from barrel tip
  //   - Cast 4BO-olive rounded-oval body with 2 angled/trapezoidal side blast windows per side
  //   - Thick curved 4BO-olive center baffle wall + rounded bullnose front crown + deep 76mm bore!
  const brakeGroup = new THREE.Group();
  brakeGroup.position.set(0, barrelY, 2.55);
  barrelGroup.add(brakeGroup);

  const rearCone = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.052, 0.075, 16), mats.olive);
  rearCone.rotation.x = Math.PI / 2;
  rearCone.position.z = -0.115;
  rearCone.castShadow = true;
  brakeGroup.add(rearCone);

  const brakeBody = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.084, 0.2, 16), mats.olive);
  brakeBody.rotation.x = Math.PI / 2;
  brakeBody.scale.set(1.06, 0.94, 1.0);
  brakeBody.position.z = 0.015;
  brakeBody.castShadow = true;
  brakeGroup.add(brakeBody);

  // Rear larger & front slightly smaller dark recessed side blast windows (matching Relic photo!)
  const rearVent = new THREE.Mesh(new THREE.BoxGeometry(0.176, 0.084, 0.062), mats.bore);
  rearVent.position.z = -0.026;
  brakeGroup.add(rearVent);

  const frontVent = new THREE.Mesh(new THREE.BoxGeometry(0.172, 0.074, 0.052), mats.bore);
  frontVent.position.z = 0.062;
  brakeGroup.add(frontVent);

  // Smooth bullnose rounded 4BO-olive front crown (NO jagged silver rings!)
  const frontNose = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.08, 0.036, 16), mats.oliveDark);
  frontNose.rotation.x = Math.PI / 2;
  frontNose.position.z = 0.132;
  brakeGroup.add(frontNose);

  // Dark recessed hollow 76.2 mm bore at exact muzzle tip (z = 2.70)
  addHollowBore(barrelGroup, 0, barrelY, 2.702, 0.04, mats.bore);

  e.muzzle.position.set(0, barrelY, 2.7);
  barrelGroup.add(e.muzzle);

  // --- ARTILLERY HEDGEHOG GUNNER AT GUNNER'S LEFT STATION (+X) ---
  addGunnerTorso(e.turret, 0.4, 0.46, -0.4, mats, 1.2);
  e.commanderHead = buildPlushSovietHedgehog();
  e.commanderHead.scale.setScalar(0.8);
  e.commanderHead.position.set(0.4, 0.79, -0.4);
  e.commanderHead.rotation.y = 0;
  e.turret.add(e.commanderHead);
}

// ============================================================================
// BS-3 EMPLACEMENT PIT VARIANTS (3 distinct alternatives to contrast with ZiS-3!)
//   'log'      (Option A): Hexagonal Stacked-Log Timber Dugout + Brass Shell Racks + Scissor Periscope
//   'camo'     (Option B): 4-Pole Camo-Netted AT Ambush Frame + Earthen Berm + Spent Brass Casings
//   'concrete' (Option C): Precast Concrete & Earth Heavy AT Breastwork + Ammo Pallets + Shell Bench
// ============================================================================
function addBs3LogDugoutPit(root, mats) {
  const R = 2.28;
  const padH = 0.1;

  // Angular octagonal dark packed-earth pit foundation
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.34, R + 0.56, padH, 8), mats.earth);
  pad.position.y = padH * 0.5;
  pad.rotation.y = Math.PI / 8;
  pad.receiveShadow = true;
  root.add(pad);

  // Heavy timber rear loading ramp & sleepers across open rear (-Z)
  for (let p = 0; p < 5; p++) {
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(2.34, 0.06, 0.32),
      p % 2 === 0 ? mats.wood : mats.woodDark
    );
    plank.position.set(0, padH + 0.012, -0.82 - p * 0.36);
    plank.receiveShadow = true;
    root.add(plank);
  }
  // Heavy triangular wheel chock beams anchored on the pit floor
  for (const side of [-1, 1]) {
    const chock = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.16), mats.woodDark);
    chock.position.set(side * 0.78, padH + 0.05, 0.05);
    root.add(chock);
  }

  // Sharp 5-segment angular stacked pine-log revetment wrapping front & sides!
  // Vertices forming an unmistakable hexagonal open-rear timber bunker silhouette:
  const wallPts = [
    new THREE.Vector3(-2.12, 0, -1.08), // 0: Rear-right corner post
    new THREE.Vector3(-2.22, 0, 0.72), // 1: Mid-right corner post
    new THREE.Vector3(-1.12, 0, 2.08), // 2: Front-right corner post
    new THREE.Vector3(1.12, 0, 2.08), // 3: Front-left corner post
    new THREE.Vector3(2.22, 0, 0.72), // 4: Mid-left corner post
    new THREE.Vector3(2.12, 0, -1.08), // 5: Rear-left corner post
  ];

  // 3 stacked horizontal notched pine logs along each wall segment (front center 2-row for barrel clearance!)
  for (let s = 0; s < wallPts.length - 1; s++) {
    const a = wallPts[s];
    const b = wallPts[s + 1];
    const isFront = s === 2;
    const courses = isFront ? 2 : 3;
    const dir = new THREE.Vector3().subVectors(b, a);
    const segLen = dir.length() + 0.24; // interlocking notched log overhang at corners!
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const yaw = Math.atan2(dir.x, dir.z);

    for (let c = 0; c < courses; c++) {
      const ly = padH + 0.13 + c * 0.245;
      const log = new THREE.Mesh(
        new THREE.CylinderGeometry(0.128, 0.134, segLen, 10),
        c % 2 === 0 ? mats.logBark : mats.woodDark
      );
      log.position.set(mid.x, ly, mid.z);
      log.rotation.order = 'YXZ';
      log.rotation.y = yaw;
      log.rotation.x = Math.PI / 2;
      log.castShadow = true;
      log.receiveShadow = true;
      root.add(log);

      // Pale sawn log end-caps for crisp cartoon-realism readability!
      for (const endSign of [-1, 1]) {
        const cap = new THREE.Mesh(new THREE.CircleGeometry(0.112, 10), mats.logEnd);
        cap.position
          .set(mid.x, ly, mid.z)
          .addScaledVector(dir.clone().normalize(), endSign * (segLen * 0.5 + 0.004));
        cap.lookAt(cap.position.clone().addScaledVector(dir, endSign));
        root.add(cap);
      }
    }

    // Low sloped dark earth berm mounded cleanly outside each timber wall
    const outNorm = new THREE.Vector3(dir.z, 0, -dir.x).normalize();
    if (outNorm.dot(mid) < 0) outNorm.negate();
    const berm = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.34, segLen * 0.92), mats.earth);
    berm.position.set(mid.x + outNorm.x * 0.3, padH + 0.14, mid.z + outNorm.z * 0.3);
    berm.rotation.y = yaw;
    berm.receiveShadow = true;
    root.add(berm);
  }

  // Sturdy vertical timber revetment stakes bracing every corner
  for (const pt of wallPts) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.105, 1.02, 8), mats.woodDark);
    post.position.set(pt.x, padH + 0.48, pt.z);
    post.castShadow = true;
    root.add(post);
  }

  // Left side timber ammo bay: stacked long 100mm crates + upright timber rack of gleaming brass 100mm rounds!
  addSovietAmmoCrate(root, 1.62, padH, -1.62, -0.24, mats, {
    width: 1.24,
    height: 0.38,
    depth: 0.56,
    shellCount: 3,
    shellR: 0.06,
    shellLen: 0.72,
    open: true,
  });
  addSovietAmmoCrate(root, 1.68, padH, -0.78, -1.52, mats, {
    width: 1.06,
    height: 0.34,
    depth: 0.52,
    open: false,
  });

  // Upright brass 100mm AP shell rack standing neatly inside right timber corner (-X)
  const rackBase = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.78), mats.wood);
  rackBase.position.set(-1.62, padH + 0.04, -1.36);
  root.add(rackBase);
  const rackRail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.78), mats.woodDark);
  rackRail.position.set(-1.62, padH + 0.44, -1.36);
  root.add(rackRail);
  for (let i = 0; i < 4; i++) {
    const sz = -1.64 + i * 0.185;
    const brass = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.06, 0.62, 10), mats.brass);
    brass.position.set(-1.62, padH + 0.39, sz);
    brass.castShadow = true;
    root.add(brass);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.054, 0.24, 10), mats.warhead);
    tip.position.set(-1.62, padH + 0.82, sz);
    root.add(tip);
  }

  // Iconic Soviet artillery commander's scissor-periscope ("rabbit ears") on tripod on front-right parapet!
  const periX = -1.78;
  const periZ = 1.02;
  const periTop = new THREE.Vector3(periX, padH + 1.18, periZ);
  for (let l = 0; l < 3; l++) {
    const a = (l / 3) * Math.PI * 2 + 0.4;
    addStrutBetween(
      root,
      new THREE.Vector3(periX + Math.cos(a) * 0.28, padH + 0.76, periZ + Math.sin(a) * 0.28),
      periTop,
      0.018,
      0.022,
      mats.steel,
      6
    );
  }
  const periHead = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.056, 0.14, 10), mats.oliveDark);
  periHead.position.copy(periTop).add(new THREE.Vector3(0, 0.07, 0));
  root.add(periHead);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.3, 8), mats.olive);
    arm.position.set(periX + s * 0.09, padH + 1.38, periZ);
    arm.rotation.z = -s * 0.34;
    root.add(arm);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.07), mats.gunMetal);
    lens.position.set(periX + s * 0.15, padH + 1.52, periZ + 0.02);
    root.add(lens);
  }
}

// ============================================================================
// 2. 100 mm FIELD / AT GUN M1944 (BS-3)
// True 1:1 KV-2 Scale (KV-2 6.79 m = 4.85 u -> 1.40 m/u):
//   Real L = ~8.95 m firing (9.37 m travel) -> 6.38 u (z = -2.14..+4.24; +46% longer than ZiS-3!)
//   Real Barrel w/ brake = 5.96 m -> 4.26 u (z = -0.02..+4.24; +45% longer than ZiS-3!)
//   Real W = 2.15 m -> 1.96 u across ICONIC 4 DUAL TIRES (x = ±0.66 & ±0.88, R = 0.39)
//   Real H = 1.50 m -> 1.46 u shield top
// Verified vs TVD.IM close-up & toysforboys4.eu museum walkarounds:
//   - Log-revetted hexagonal timber dugout (Option A) with notched dark pine logs,
//     vertical corner stakes, upright 100 mm brass shell rack & scissor-periscope tripod
//   - 4BO-olive heavy smooth cylindrical bullnose double-baffle BS-3 muzzle brake
//   - Clean rounded semi-cylindrical olive under-barrel recoil cradle (NO top recuperator!)
//   - 4 dual truck tires, heavy contoured sloped shield, heavy welded rectangular box-section trails
// ============================================================================
export function buildBs3Nest(e) {
  // Official Red Army artillery 3-color 4BO/6K/7K camouflage (per 1941 UZTM 85mm gun photo)
  const mats = createSovietEmplacementMaterials(e, 'summer_tri');

  // --- STATIONARY LOG-REVETTED HEXAGONAL TIMBER DUGOUT ON e.root (Option A) ---
  addBs3LogDugoutPit(e.root, mats);

  // --- ROTATING BS-3 CARRIAGE ON e.turret ---
  e.turret.position.set(0, 0.1, 0);
  e.root.add(e.turret);

  const axleY = 0.39;
  const axleZ = 0.42;

  // Wide reinforced transverse axle beam & torsion-bar bolster
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 1.92, 12), mats.oliveDark);
  axle.rotation.z = Math.PI / 2;
  axle.position.set(0, axleY, axleZ);
  axle.castShadow = true;
  e.turret.add(axle);

  const bolster = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.22, 0.36), mats.oliveDark);
  bolster.position.set(0, axleY + 0.048, axleZ);
  bolster.castShadow = true;
  e.turret.add(bolster);

  // Heavy top carriage saddle & welded trunnion cheeks
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.46, 0.66), mats.olive);
  saddle.position.set(0, 0.64, 0.28);
  saddle.castShadow = true;
  e.turret.add(saddle);

  // ICONIC BS-3 DUAL TIRES PER SIDE (2 chunky tires side-by-side per hub = 4 WHEELS TOTAL!)
  for (const side of [-1, 1]) {
    const hubSpacer = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.34, 12), mats.steel);
    hubSpacer.rotation.z = Math.PI / 2;
    hubSpacer.position.set(side * 0.77, axleY, axleZ);
    e.turret.add(hubSpacer);

    for (const xOffset of [0.66, 0.88]) {
      const wheel = buildSovietArtilleryWheel(0.39, 0.165, mats);
      wheel.position.set(side * xOffset, axleY, axleZ);
      e.turret.add(wheel);
      e.wheels.push(wheel);
    }
  }

  // --- WIDE, HEAVILY SLOPED (~36° REARWARD) STEPPED/CONTOURED BS-3 GUN SHIELD (top y ≈ 1.46 u) ---
  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(0, 0.91, 0.6);
  shieldGroup.rotation.x = -0.628; // ~36° rearward slope!
  e.turret.add(shieldGroup);

  const shW = 1.64;
  const shH = 1.22;
  const hw = shW * 0.5; // 0.82
  const hh = shH * 0.5; // 0.61

  const bsShieldShape = new THREE.Shape();
  bsShieldShape.moveTo(-hw, -hh);
  bsShieldShape.lineTo(-hw, hh - 0.27);
  bsShieldShape.lineTo(-hw + 0.22, hh - 0.07);
  bsShieldShape.lineTo(-0.27, hh - 0.07);
  bsShieldShape.lineTo(-0.2, hh + 0.062);
  bsShieldShape.lineTo(0.2, hh + 0.062);
  bsShieldShape.lineTo(0.27, hh - 0.07);
  bsShieldShape.lineTo(0.37, hh - 0.07);
  bsShieldShape.lineTo(0.37, hh - 0.22);
  bsShieldShape.lineTo(0.56, hh - 0.22);
  bsShieldShape.lineTo(0.58, hh - 0.07);
  bsShieldShape.lineTo(hw - 0.2, hh - 0.07);
  bsShieldShape.lineTo(hw, hh - 0.27);
  bsShieldShape.lineTo(hw, -hh);
  bsShieldShape.closePath();

  const bsBarrelSlot = new THREE.Path();
  bsBarrelSlot.moveTo(-0.18, -0.32);
  bsBarrelSlot.lineTo(0.18, -0.32);
  bsBarrelSlot.lineTo(0.18, 0.31);
  bsBarrelSlot.lineTo(-0.18, 0.31);
  bsBarrelSlot.closePath();
  bsShieldShape.holes.push(bsBarrelSlot);

  const bsShieldGeo = new THREE.ExtrudeGeometry(bsShieldShape, { depth: 0.052, bevelEnabled: false });
  bsShieldGeo.translate(0, 0, -0.026);
  const bsShieldMesh = new THREE.Mesh(bsShieldGeo, mats.olive);
  bsShieldMesh.castShadow = true;
  bsShieldMesh.receiveShadow = true;
  shieldGroup.add(bsShieldMesh);

  const bridgeCap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.048, 0.11), mats.oliveLight);
  bridgeCap.position.set(0, hh + 0.048, -0.036);
  shieldGroup.add(bridgeCap);

  // Twin outward-angled front armored wing housings flanking the cradle slot (iconic BS-3!)
  for (const side of [-1, 1]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.54, 0.22), mats.oliveDark);
    housing.position.set(side * 0.275, -0.048, 0.105);
    housing.rotation.y = side * 0.24;
    housing.castShadow = true;
    shieldGroup.add(housing);

    const housingTop = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.055, 0.235), mats.oliveLight);
    housingTop.position.set(side * 0.275, 0.225, 0.105);
    housingTop.rotation.y = side * 0.24;
    shieldGroup.add(housingTop);
  }

  const lowerApron = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.28, 0.044), mats.oliveDark);
  lowerApron.position.set(0, 0.26, 0.88);
  lowerApron.rotation.x = -0.24;
  lowerApron.castShadow = true;
  e.turret.add(lowerApron);

  for (const side of [-1, 1]) {
    addStrutBetween(
      e.turret,
      new THREE.Vector3(side * 0.45, 0.45, 0.29),
      new THREE.Vector3(side * 0.6, 0.95, 0.52),
      0.028,
      0.03,
      mats.steel,
      8
    );
  }

  // --- HEAVY WELDED RECTANGULAR BOX-SECTION SPLIT TRAIL BEAMS + MASSIVE SPADES (to z = -2.14 u!) ---
  for (const side of [-1, 1]) {
    const hip = new THREE.Vector3(side * 0.27, 0.42, 0.16);
    const mid = new THREE.Vector3(side * 0.72, 0.25, -0.98);
    const toe = new THREE.Vector3(side * 1.14, 0.11, -2.1);

    const gusset = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.32), mats.oliveDark);
    gusset.position.copy(hip);
    e.turret.add(gusset);

    addBoxBeamBetween(e.turret, hip, mid, 0.175, 0.2, mats.olive);
    addBoxBeamBetween(e.turret, mid, toe, 0.142, 0.165, mats.olive);

    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.1), mats.oliveDark);
    rib.position.copy(mid);
    rib.rotation.y = -side * 0.36;
    e.turret.add(rib);

    const spadeGroup = new THREE.Group();
    spadeGroup.position.set(side * 1.18, 0.1, -2.14);
    spadeGroup.rotation.y = -side * 0.36;
    e.turret.add(spadeGroup);

    const spadeMain = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.09), mats.steel);
    spadeMain.position.set(0, 0.048, -0.024);
    spadeMain.rotation.x = 0.22;
    spadeMain.castShadow = true;
    spadeGroup.add(spadeMain);

    const spadeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.2, 0.054), mats.gunMetal);
    spadeBlade.position.set(0, -0.048, -0.072);
    spadeGroup.add(spadeBlade);

    const webGeo = createSideExtrudeGeo(
      [
        [0.024, -0.072],
        [0.29, 0.036],
        [0.024, 0.22],
      ],
      0.048
    );
    for (const wx of [-0.17, 0.17]) {
      const web = new THREE.Mesh(webGeo, mats.oliveDark);
      web.position.set(wx, 0, -0.024);
      spadeGroup.add(web);
    }

    const lunette = new THREE.Mesh(new THREE.TorusGeometry(0.096, 0.026, 6, 12), mats.steel);
    lunette.rotation.x = Math.PI / 2;
    lunette.position.set(0, 0.072, -0.21);
    spadeGroup.add(lunette);
  }

  // Curved steel 100mm shell loading tray slung cleanly between the split trails
  const trayGroup = new THREE.Group();
  trayGroup.position.set(0, 0.52, -0.9);
  e.turret.add(trayGroup);

  const trayFloor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.036, 0.88), mats.steel);
  trayFloor.castShadow = true;
  trayGroup.add(trayFloor);

  for (const side of [-1, 1]) {
    const trayLip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.098, 0.88), mats.oliveDark);
    trayLip.position.set(side * 0.14, 0.042, 0);
    trayLip.rotation.z = -side * 0.25;
    trayGroup.add(trayLip);

    addStrutBetween(
      e.turret,
      new THREE.Vector3(side * 0.14, 0.52, -0.9),
      new THREE.Vector3(side * 0.64, 0.31, -0.9),
      0.02,
      0.02,
      mats.steel,
      6
    );
  }

  // Ready 100mm shell resting on the loading tray
  const readyCasing = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.058, 0.56, 10), mats.brass);
  readyCasing.rotation.x = Math.PI / 2;
  readyCasing.position.set(0, 0.072, -0.1);
  trayGroup.add(readyCasing);

  const readyWarhead = new THREE.Mesh(new THREE.ConeGeometry(0.054, 0.24, 10), mats.warhead);
  readyWarhead.rotation.x = Math.PI / 2;
  readyWarhead.position.set(0, 0.072, 0.3);
  trayGroup.add(readyWarhead);

  // --- CLEAN SEMI-CYLINDRICAL UNDER-BARREL OLIVE RECOIL CRADLE (NO TOP RECUPERATOR!) ---
  // Verified on toysforboys4.eu BS-3 museum photos: clean smooth rounded olive under-cradle!
  const barrelY = 0.94;

  const underCradle = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.126, 1.88, 16), mats.olive);
  underCradle.rotation.x = Math.PI / 2;
  underCradle.scale.set(1.18, 0.95, 1.0);
  underCradle.position.set(0, barrelY - 0.145, 1.2); // z = 0.26..2.14
  underCradle.castShadow = true;
  underCradle.receiveShadow = true;
  e.turret.add(underCradle);

  // Stepped armored front cradle cap & twin subtle flush cooling vents
  const cradleFrontCap = new THREE.Mesh(new THREE.CylinderGeometry(0.106, 0.118, 0.11, 16), mats.oliveDark);
  cradleFrontCap.rotation.x = Math.PI / 2;
  cradleFrontCap.scale.set(1.14, 0.92, 1.0);
  cradleFrontCap.position.set(0, barrelY - 0.145, 2.18);
  e.turret.add(cradleFrontCap);

  for (const sx of [-0.06, 0.06]) {
    const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.05, 10), mats.steel);
    plug.rotation.x = Math.PI / 2;
    plug.position.set(sx, barrelY - 0.145, 2.25);
    e.turret.add(plug);
  }

  // Twin diagonal equilibrator struts bracing carriage saddle to gun cradle
  for (const side of [-1, 1]) {
    addStrutBetween(
      e.turret,
      new THREE.Vector3(side * 0.27, 0.45, 0.58),
      new THREE.Vector3(side * 0.2, 0.89, 0.2),
      0.044,
      0.052,
      mats.gunMetal,
      10
    );
  }

  // Gunner's spoked elevating & traversing handwheels + sight on gunner's left (+X)
  addSpokedHandwheel(e.turret, 0.38, 0.77, 0.07, 0.148, mats.steel, mats.brass, 'x', 1);
  addSpokedHandwheel(e.turret, 0.32, 0.6, -0.12, 0.128, mats.steel, mats.brass, 'z', -1);

  const bsSightPost = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.24, 0.062), mats.steel);
  bsSightPost.position.set(0.39, 1.0, 0.17);
  e.turret.add(bsSightPost);

  const bsSightTube = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.34, 10), mats.gunMetal);
  bsSightTube.rotation.x = Math.PI / 2;
  bsSightTube.position.set(0.39, 1.11, 0.24);
  e.turret.add(bsSightTube);

  // --- RECOILING 100 mm L/53.5 BARREL (true 1:1 KV-2 length 4.26 u -> tip z = +4.24 u!) ---
  const barrelGroup = new THREE.Group();
  e.turret.add(barrelGroup);
  e.barrelGroup = barrelGroup;

  // Blocky vertical sliding-wedge breech ring & operating lever
  const breechRing = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.46), mats.steel);
  breechRing.position.set(0, barrelY, -0.22);
  breechRing.castShadow = true;
  barrelGroup.add(breechRing);

  const breechBlock = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.23, 0.1), mats.gunMetal);
  breechBlock.position.set(0, barrelY - 0.024, -0.46);
  barrelGroup.add(breechBlock);

  const breechLever = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.29, 8), mats.brass);
  breechLever.rotation.z = Math.PI / 2;
  breechLever.position.set(-0.24, barrelY + 0.11, -0.28);
  barrelGroup.add(breechLever);

  for (const side of [-1, 1]) {
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.054, 0.5), mats.oliveDark);
    guard.position.set(side * 0.18, barrelY - 0.048, -0.52);
    barrelGroup.add(guard);
  }

  // Long sleek continuously tapering 100 mm L/53.5 barrel (z = -0.02..+3.82 -> brake to +4.24 u!)
  const barrelTube = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.11, 3.86, 18), mats.olive);
  barrelTube.rotation.x = Math.PI / 2;
  barrelTube.position.set(0, barrelY, 1.9);
  barrelTube.castShadow = true;
  barrelGroup.add(barrelTube);

  // AUTHENTIC 4BO-OLIVE HEAVY SMOOTH CYLINDRICAL DOUBLE-BAFFLE BS-3 MUZZLE BRAKE (z = 3.80..4.24)
  // Verified directly on TVD.IM close-up museum photo:
  //   - Compact stepped conical 4BO-olive rear collar flaring up to thick ~2x diameter drum
  //   - Heavy smooth bullnose-rounded 4BO-olive cylindrical double-chamber drum (NO thin silver rings!)
  //   - TWO large crisp rounded-rectangular dark side blast ports separated by thick olive center rib
  //   - Rounded thick olive muzzle crown + massive deep hollow 100 mm bore at z = 4.24!
  const brakeGroup = new THREE.Group();
  brakeGroup.position.set(0, barrelY, 4.02);
  barrelGroup.add(brakeGroup);

  const rearNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.068, 0.075, 18), mats.oliveDark);
  rearNeck.rotation.x = Math.PI / 2;
  rearNeck.position.z = -0.182;
  rearNeck.castShadow = true;
  brakeGroup.add(rearNeck);

  const rearFlare = new THREE.Mesh(new THREE.CylinderGeometry(0.122, 0.098, 0.048, 20), mats.olive);
  rearFlare.rotation.x = Math.PI / 2;
  rearFlare.position.z = -0.122;
  brakeGroup.add(rearFlare);

  // Thick smooth cylindrical 4BO-olive double-baffle drum body (matches TVD.IM close-up!)
  const drumBody = new THREE.Mesh(new THREE.CylinderGeometry(0.124, 0.124, 0.28, 20), mats.olive);
  drumBody.rotation.x = Math.PI / 2;
  drumBody.position.z = 0.036;
  drumBody.castShadow = true;
  brakeGroup.add(drumBody);

  // Twin large crisp rounded dark lateral blast ports cut clean through the olive drum
  for (const bz of [-0.032, 0.098]) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.254, 0.128, 0.088), mats.bore);
    vent.position.z = bz;
    brakeGroup.add(vent);
  }

  // Smooth bullnose rounded 4BO-olive front crown + deep recessed hollow 100 mm bore!
  const frontBullnose = new THREE.Mesh(new THREE.CylinderGeometry(0.094, 0.124, 0.046, 20), mats.oliveDark);
  frontBullnose.rotation.x = Math.PI / 2;
  frontBullnose.position.z = 0.198;
  frontBullnose.castShadow = true;
  brakeGroup.add(frontBullnose);

  addHollowBore(barrelGroup, 0, barrelY, 4.242, 0.056, mats.bore);

  e.muzzle.position.set(0, barrelY, 4.24);
  barrelGroup.add(e.muzzle);

  // --- ARTILLERY HEDGEHOG GUNNER AT GUNNER'S LEFT STATION (+X) ---
  addGunnerTorso(e.turret, 0.5, 0.53, -0.52, mats, 1.24);
  e.commanderHead = buildPlushSovietHedgehog();
  e.commanderHead.scale.setScalar(0.82);
  e.commanderHead.position.set(0.5, 0.87, -0.52);
  e.commanderHead.rotation.y = 0;
  e.turret.add(e.commanderHead);
}

// ============================================================================
// 3. 203 mm HOWITZER M1931 (B-4 "STALIN'S SLEDGEHAMMER")
// True 1:1 KV-2 Scale | Twin crawler track pods (x=±0.96, L=3.42, W=0.45, H=0.92;
// outer track width ~2.38 u) | Overall height ~2.24-2.29 u | Trail to z=-3.95 u,
// broad spade W=1.62 u | Colossal 203 mm L/25 barrel ~4.25 u long, pitched ~14°
// Signature: UNSHIELDED tracked crawler carriage (NO sandbag wall!), front
// horizontal cable winch, single massive riveted box-beam trail, rear-left
// shell crane, PLAIN OPEN HOLLOW BORE (NO MUZZLE BRAKE!), huge bulbous upper
// recuperator, exposed toothed elevation sector gear arc, Hedgehog scale=0.88!
// ============================================================================
export function buildB4Howitzer(e) {
  // Solid dark pre-war 3B / 4BO protective green (1941 Khaldei & April 1945 Berlin photos)
  const mats = createSovietEmplacementMaterials(e, 'prewar_3b');

  // --- LOW UNOBSTRUCTED DARK-EARTH & TIMBER FIRING PAD ON e.root (NO SANDBAG PARAPET!) ---
  const groundPad = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.55, 0.06, 32), mats.earth);
  groundPad.position.y = 0.03;
  groundPad.receiveShadow = true;
  e.root.add(groundPad);

  // Flush timber recoil sleepers embedded in the earth pad under the crawler & spade zone
  for (let s = -4; s <= 4; s++) {
    const sleeper = new THREE.Mesh(
      new THREE.BoxGeometry(2.94, 0.03, 0.22),
      s % 2 === 0 ? mats.woodDark : mats.wood
    );
    sleeper.position.set(0, 0.065, -0.63 + s * 0.5);
    sleeper.receiveShadow = true;
    e.root.add(sleeper);
  }

  // --- COMPLETE TRACKED CRAWLER CARRIAGE, BOX-BEAM TRAIL & 203 mm MOUNT ON e.turret ---
  // Calibrated to exact 1:1 KV-2 scale (KV-2 6.79 m = 4.85 u -> 1.40 m/u):
  //   Real B-4 firing L = 9.36 m -> 6.68 u (scale 0.92 * 7.26 = 6.68 u!)
  //   Real barrel = 5.09 m -> 3.64 u (scale 0.92 * 3.96 = 3.64 u!)
  //   Real track W = 2.49 m -> 2.19 u (scale 0.92 * 2.38 = 2.19 u -> cleanly wider than BS-3 1.96 u!)
  e.turret.position.set(0, 0.06, 0);
  e.turret.scale.setScalar(0.92);
  e.root.add(e.turret);

  // --------------------------------------------------------------------------
  // TWIN MASSIVE STEEL CATERPILLAR CRAWLER TRACK PODS
  // x = ±0.96 u | length = 3.42 u (z = -1.36..+2.06) | W = 0.45 | H = 0.92
  // --------------------------------------------------------------------------
  const trackCenterZ = 0.35;
  const trackW = 0.45;
  const trackH = 0.92;
  const frontWheelZ = trackCenterZ + 1.25; // +1.60
  const rearWheelZ = trackCenterZ - 1.25;  // -0.90
  const endWheelR = 0.38;

  for (const side of [-1, 1]) {
    const pod = new THREE.Group();
    pod.position.set(side * 0.96, 0, 0);
    e.turret.add(pod);

    // Chunky flat-cleated steel caterpillar track belt (top run, bottom run, front & rear arcs)
    const topRun = new THREE.Mesh(new THREE.BoxGeometry(trackW, 0.075, 2.54), mats.track);
    topRun.position.set(0, trackH - 0.038, trackCenterZ);
    topRun.castShadow = true;
    topRun.receiveShadow = true;
    pod.add(topRun);

    const botRun = new THREE.Mesh(new THREE.BoxGeometry(trackW, 0.075, 2.54), mats.track);
    botRun.position.set(0, 0.038, trackCenterZ);
    botRun.receiveShadow = true;
    pod.add(botRun);

    // Front & rear rounded caterpillar wrap ends
    for (const wz of [frontWheelZ, rearWheelZ]) {
      const wrapArc = new THREE.Mesh(
        new THREE.CylinderGeometry(trackH * 0.5, trackH * 0.5, trackW, 20, 1, false),
        mats.track
      );
      wrapArc.rotation.z = Math.PI / 2;
      wrapArc.position.set(0, trackH * 0.5, wz);
      wrapArc.castShadow = true;
      pod.add(wrapArc);

      // Inner dark wheel well framing the proud spoked idler & rear sprocket
      const recess = new THREE.Mesh(
        new THREE.CylinderGeometry(endWheelR + 0.02, endWheelR + 0.02, trackW + 0.008, 18),
        mats.bore
      );
      recess.rotation.z = Math.PI / 2;
      recess.position.set(0, trackH * 0.5, wz);
      pod.add(recess);
    }

    // Raised chunky steel grouser cleats along top & bottom runs + curved ends
    for (let c = 0; c < 13; c++) {
      const cz = rearWheelZ + (c / 12) * (frontWheelZ - rearWheelZ);
      const topCleat = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.028, 0.035, 0.062), mats.steel);
      topCleat.position.set(0, trackH + 0.011, cz);
      pod.add(topCleat);

      const botCleat = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.028, 0.03, 0.062), mats.steel);
      botCleat.position.set(0, 0.016, cz);
      pod.add(botCleat);
    }
    for (const [wz, dirSign] of [[frontWheelZ, 1], [rearWheelZ, -1]]) {
      for (let k = -2; k <= 2; k++) {
        const ang = (k / 2.5) * (Math.PI * 0.44);
        const cleat = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.028, 0.035, 0.062), mats.steel);
        cleat.position.set(
          0,
          trackH * 0.5 + Math.sin(ang) * (trackH * 0.505),
          wz + dirSign * Math.cos(ang) * (trackH * 0.505)
        );
        cleat.rotation.x = dirSign > 0 ? Math.PI / 2 - ang : -Math.PI / 2 + ang;
        pod.add(cleat);
      }
    }

    // Large spoked front idler & large rear wheel/sprocket
    for (const [wz, isRear] of [[frontWheelZ, false], [rearWheelZ, true]]) {
      const wGrp = new THREE.Group();
      wGrp.position.set(0, trackH * 0.5, wz);

      const rim = new THREE.Mesh(
        new THREE.CylinderGeometry(endWheelR, endWheelR, trackW + 0.016, 18),
        mats.oliveDark
      );
      rim.rotation.z = Math.PI / 2;
      wGrp.add(rim);

      const innerCut = new THREE.Mesh(
        new THREE.CylinderGeometry(endWheelR * 0.74, endWheelR * 0.74, trackW + 0.024, 16),
        mats.gunMetal
      );
      innerCut.rotation.z = Math.PI / 2;
      wGrp.add(innerCut);

      // 6 heavy radial spokes
      for (let s = 0; s < 3; s++) {
        const spoke = new THREE.Mesh(
          new THREE.BoxGeometry(trackW + 0.036, 0.058, endWheelR * 1.84),
          mats.olive
        );
        spoke.rotation.x = (s * Math.PI) / 3;
        wGrp.add(spoke);
      }

      // Sprocket bolt ring on rear wheel
      if (isRear) {
        for (let t = 0; t < 10; t++) {
          const ta = (t / 10) * Math.PI * 2;
          const tooth = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.042, 0.056, 0.056), mats.steel);
          tooth.position.set(0, Math.sin(ta) * (endWheelR * 0.94), Math.cos(ta) * (endWheelR * 0.94));
          tooth.rotation.x = -ta;
          wGrp.add(tooth);
        }
      }

      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.122, 0.132, trackW + 0.088, 12),
        mats.steel
      );
      hub.rotation.z = Math.PI / 2;
      wGrp.add(hub);

      pod.add(wGrp);
      e.wheels.push(wGrp);
    }

    // Riveted olive steel side girder frame spanning between the end wheels
    const girder = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.068, 0.33, 2.6), mats.olive);
    girder.position.set(0, 0.47, trackCenterZ);
    girder.castShadow = true;
    pod.add(girder);

    // Recessed dark structural girder channel + protruding top/bottom riveted flanges
    const channel = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.086, 0.18, 2.34), mats.oliveDark);
    channel.position.set(0, 0.47, trackCenterZ);
    pod.add(channel);

    for (let r = 0; r < 9; r++) {
      const rz = trackCenterZ - 1.08 + r * 0.27;
      for (const ry of [0.34, 0.6]) {
        const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), mats.steel);
        rivet.position.set(side * (trackW * 0.5 + 0.042), ry, rz);
        pod.add(rivet);
      }
    }

    // 6 small steel lower road wheels (paired bogies!) along bottom run
    for (let rw = 0; rw < 6; rw++) {
      const rwz = trackCenterZ - 0.825 + rw * 0.33;
      const roadWheel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.145, 0.145, trackW * 0.94, 12),
        mats.steel
      );
      roadWheel.rotation.z = Math.PI / 2;
      roadWheel.position.set(0, 0.215, rwz);
      pod.add(roadWheel);

      const rwHub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.058, 0.058, trackW * 1.12, 8),
        mats.gunMetal
      );
      rwHub.rotation.z = Math.PI / 2;
      rwHub.position.set(0, 0.215, rwz);
      pod.add(rwHub);
      e.wheels.push(roadWheel);
    }

    // 2 upper return rollers supporting the top caterpillar run
    for (const rrz of [trackCenterZ - 0.5, trackCenterZ + 0.5]) {
      const roller = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.1, trackW * 0.9, 10),
        mats.steel
      );
      roller.rotation.z = Math.PI / 2;
      roller.position.set(0, 0.745, rrz);
      pod.add(roller);
    }
  }

  // --- HORIZONTAL CABLE WINCH DRUM CENTERED LOW AT FRONT BETWEEN TRACK PODS ---
  const winchGroup = new THREE.Group();
  winchGroup.position.set(0, 0.39, 1.72);
  e.turret.add(winchGroup);

  const winchShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.48, 12), mats.steel);
  winchShaft.rotation.z = Math.PI / 2;
  winchGroup.add(winchShaft);

  const winchCore = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.8, 16), mats.gunMetal);
  winchCore.rotation.z = Math.PI / 2;
  winchCore.castShadow = true;
  winchGroup.add(winchCore);

  // Wound steel cable coils wrapped around the horizontal winch drum
  for (let w = -5; w <= 5; w++) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.208, 0.025, 6, 16), mats.steel);
    coil.rotation.y = Math.PI / 2;
    coil.position.x = w * 0.064;
    winchGroup.add(coil);
  }

  // Heavy side winch cheek flanges & ratchet gear
  for (const sx of [-0.43, 0.43]) {
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.05, 16), mats.oliveDark);
    flange.rotation.z = Math.PI / 2;
    flange.position.x = sx;
    winchGroup.add(flange);
  }
  const ratchet = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.068, 12), mats.brass);
  ratchet.rotation.z = Math.PI / 2;
  ratchet.position.x = 0.5;
  winchGroup.add(ratchet);

  // --- UNSHIELDED DEEP RIVETED BOX-GIRDER UPPER CARRIAGE + CURVED FLARED SIDE FENDERS ---
  // Heavy transverse crawler bridge axle uniting the two track pods
  const bridgeAxle = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.32, 1.28), mats.oliveDark);
  bridgeAxle.position.set(0, 0.5, 0.3);
  bridgeAxle.castShadow = true;
  e.turret.add(bridgeAxle);

  // Deep open-center riveted box-girder top carriage chassis (keeps recoil well clear!)
  const carriageFloor = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.24, 2.38), mats.olive);
  carriageFloor.position.set(0, 0.56, 0.14);
  carriageFloor.castShadow = true;
  carriageFloor.receiveShadow = true;
  e.turret.add(carriageFloor);

  for (const side of [-1, 1]) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.42, 2.36), mats.olive);
    sideWall.position.set(side * 0.51, 0.84, 0.14);
    sideWall.castShadow = true;
    sideWall.receiveShadow = true;
    e.turret.add(sideWall);
  }

  const pivotY = 1.3;
  const pivotZ = 0.2;

  // Heavy riveted A-frame trunnion pedestals & TWO CURVED OUTWARD-FLARED SIDE CHEEK / FENDER PLATES
  const trunnionProfile = [
    [-0.95, 0.74],
    [1.28, 0.74],
    [1.08, 1.1],
    [0.48, 1.46],
    [-0.08, 1.46],
    [-0.64, 1.08],
  ];
  const cheekFenderProfile = [
    [-0.92, 0.82],
    [1.22, 0.82],
    [1.3, 1.0],
    [0.88, 1.16],
    [-0.5, 1.16],
    [-1.0, 0.98],
  ];

  for (const side of [-1, 1]) {
    const pedestal = new THREE.Mesh(createSideExtrudeGeo(trunnionProfile, 0.19), mats.olive);
    pedestal.position.set(side * 0.56, 0, 0);
    pedestal.castShadow = true;
    e.turret.add(pedestal);

    // Curved outward-flared side cheek / fender plate overhanging crawler track inner edge
    const fender = new THREE.Mesh(createSideExtrudeGeo(cheekFenderProfile, 0.075), mats.oliveDark);
    fender.position.set(side * 0.78, 0.02, 0.02);
    fender.rotation.z = -side * 0.24;
    fender.castShadow = true;
    e.turret.add(fender);

    // Flared top splash lip over the crawler track
    const flareLip = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.05, 2.18), mats.oliveLight);
    flareLip.position.set(side * 0.89, 1.06, 0.16);
    flareLip.rotation.z = -side * 0.18;
    e.turret.add(flareLip);

    // Bolted circular trunnion bearing cap & brass pin
    const trunCap = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.21, 0.22, 16), mats.steel);
    trunCap.rotation.z = Math.PI / 2;
    trunCap.position.set(side * 0.61, pivotY, pivotZ);
    e.turret.add(trunCap);

    const trunPin = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.27, 12), mats.brass);
    trunPin.rotation.z = Math.PI / 2;
    trunPin.position.set(side * 0.61, pivotY, pivotZ);
    e.turret.add(trunPin);
  }

  // --- SINGLE MASSIVE RIVETED BOX-BEAM TRAIL (z = -1.04..-3.95 u) + BROAD SPADE (W = 1.62 u) ---
  const trailStart = new THREE.Vector3(0, 0.46, -1.04);
  const trailMid = new THREE.Vector3(0, 0.32, -2.48);
  const trailEnd = new THREE.Vector3(0, 0.19, -3.92);

  // Heavy riveted rectangular box-girder beam (single massive central trail, NOT split legs!)
  addBoxBeamBetween(e.turret, trailStart, trailMid, 0.64, 0.34, mats.olive);
  addBoxBeamBetween(e.turret, trailMid, trailEnd, 0.54, 0.28, mats.olive);

  // Top & bottom projecting angle-iron flange strips + side ribs along the box-beam trail
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const pt = new THREE.Vector3().lerpVectors(trailStart, trailEnd, t);
    const ribW = 0.66 - t * 0.11;
    const ribH = 0.36 - t * 0.07;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(ribW + 0.04, ribH + 0.04, 0.09), mats.oliveDark);
    rib.position.copy(pt);
    rib.rotation.x = 0.095;
    e.turret.add(rib);
  }

  // Broad anchored rear ground spade (W = 1.62 u)
  const spadeGroup = new THREE.Group();
  spadeGroup.position.set(0, 0.2, -3.95);
  e.turret.add(spadeGroup);

  const spadePlate = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.56, 0.12), mats.steel);
  spadePlate.position.set(0, 0.07, 0);
  spadePlate.rotation.x = 0.22;
  spadePlate.castShadow = true;
  spadePlate.receiveShadow = true;
  spadeGroup.add(spadePlate);

  const spadeBlade = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.22, 0.08), mats.gunMetal);
  spadeBlade.position.set(0, -0.13, -0.07);
  spadeGroup.add(spadeBlade);

  // 4 triangular structural gusset webs bracing the broad spade to the box-beam tail
  const b4SpadeWeb = createSideExtrudeGeo(
    [
      [0.03, -0.11],
      [0.47, 0.08],
      [0.03, 0.36],
    ],
    0.075
  );
  for (const wx of [-0.64, -0.22, 0.22, 0.64]) {
    const web = new THREE.Mesh(b4SpadeWeb, mats.oliveDark);
    web.position.set(wx, 0, 0.03);
    spadeGroup.add(web);
  }

  // Rear heavy lifting rings on top edge of spade
  for (const rx of [-0.5, 0.5]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.025, 6, 12), mats.steel);
    ring.position.set(rx, 0.38, 0.04);
    spadeGroup.add(ring);
  }

  // --- REAR-LEFT SWINGING 203 mm SHELL-LOADING CRANE ARM & TRAY (+X) ---
  const cranePost = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.066, 1.18, 10), mats.steel);
  cranePost.position.set(0.38, 0.96, -2.02);
  cranePost.castShadow = true;
  e.turret.add(cranePost);

  const craneCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.16, 10), mats.oliveDark);
  craneCollar.position.set(0.38, 0.62, -2.02);
  e.turret.add(craneCollar);

  // Swinging curved jib arm + diagonal brace + pulley wheel
  const jibBase = new THREE.Vector3(0.38, 1.52, -2.02);
  const jibTip = new THREE.Vector3(0.86, 1.74, -1.62);
  addStrutBetween(e.turret, jibBase, jibTip, 0.044, 0.05, mats.steel, 8);
  addStrutBetween(e.turret, new THREE.Vector3(0.38, 1.1, -2.02), jibTip, 0.034, 0.036, mats.oliveDark, 8);

  const pulley = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.086, 0.05, 12), mats.brass);
  pulley.rotation.z = Math.PI / 2;
  pulley.position.copy(jibTip);
  e.turret.add(pulley);

  // Hoist cable & swinging 203 mm shell-loading tray holding a colossal 203mm siege projectile!
  addStrutBetween(
    e.turret,
    jibTip,
    new THREE.Vector3(0.86, 1.06, -1.62),
    0.014,
    0.014,
    mats.gunMetal,
    6
  );

  const b4Tray = new THREE.Group();
  b4Tray.position.set(0.86, 0.96, -1.62);
  b4Tray.rotation.y = -0.32;
  e.turret.add(b4Tray);

  const trayCradle = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.055, 0.86), mats.steel);
  trayCradle.castShadow = true;
  b4Tray.add(trayCradle);

  for (const side of [-1, 1]) {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.125, 0.86), mats.oliveDark);
    lip.position.set(side * 0.18, 0.055, 0);
    b4Tray.add(lip);
  }

  // Huge 203 mm HE projectile resting on the crane tray
  const shellBody = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.104, 0.59, 14), mats.warhead);
  shellBody.rotation.x = Math.PI / 2;
  shellBody.position.set(0, 0.125, -0.07);
  shellBody.castShadow = true;
  b4Tray.add(shellBody);

  const shellBand = new THREE.Mesh(new THREE.CylinderGeometry(0.106, 0.106, 0.076, 14), mats.brass);
  shellBand.rotation.x = Math.PI / 2;
  shellBand.position.set(0, 0.125, -0.25);
  b4Tray.add(shellBand);

  const shellNose = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 14), mats.warhead);
  shellNose.rotation.x = Math.PI / 2;
  shellNose.position.set(0, 0.125, 0.375);
  b4Tray.add(shellNose);

  const shellFuze = new THREE.Mesh(new THREE.ConeGeometry(0.039, 0.084, 10), mats.brass);
  shellFuze.rotation.x = Math.PI / 2;
  shellFuze.position.set(0, 0.125, 0.555);
  b4Tray.add(shellFuze);

  // --- PROMINENT EXPOSED CURVED TOOTHED ELEVATION SECTOR GEAR ARC + TWIN LEFT HANDWHEELS ---
  for (const side of [-1, 1]) {
    const sectorGroup = new THREE.Group();
    sectorGroup.position.set(side * 0.5, pivotY, pivotZ);
    sectorGroup.rotation.y = -Math.PI / 2; // local +X = +Z, local +Y = +Y
    e.turret.add(sectorGroup);

    const gearR = 0.74;
    const arcStart = -Math.PI * 0.86;
    const arcSpan = Math.PI * 0.68;

    const steelArc = new THREE.Mesh(
      new THREE.TorusGeometry(gearR - 0.058, 0.044, 8, 22, arcSpan),
      mats.steel
    );
    steelArc.rotation.z = arcStart;
    sectorGroup.add(steelArc);

    const brassArc = new THREE.Mesh(
      new THREE.TorusGeometry(gearR, 0.036, 8, 24, arcSpan),
      mats.brass
    );
    brassArc.rotation.z = arcStart;
    brassArc.castShadow = true;
    sectorGroup.add(brassArc);

    // 16 crisp radial gear teeth along outer edge of elevation sector arc
    const teeth = 16;
    for (let t = 0; t < teeth; t++) {
      const a = arcStart + ((t + 0.5) / teeth) * arcSpan;
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.044, 0.078), mats.brass);
      tooth.position.set(Math.cos(a) * (gearR + 0.038), Math.sin(a) * (gearR + 0.038), 0);
      tooth.rotation.z = a;
      sectorGroup.add(tooth);
    }

    // 3 radial spoke arms bracing the elevation arc to the cradle trunnion
    for (const frac of [0.08, 0.5, 0.92]) {
      const a = arcStart + frac * arcSpan;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(gearR - 0.11, 0.07, 0.055), mats.gunMetal);
      spoke.position.set(Math.cos(a) * (gearR * 0.48), Math.sin(a) * (gearR * 0.48), 0);
      spoke.rotation.z = a;
      sectorGroup.add(spoke);
    }
  }

  // Twin large spoked elevation & traverse handwheels on gunner's left (+X)!
  const wormHousing = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.3, 0.39), mats.gunMetal);
  wormHousing.position.set(0.64, 1.04, -0.28);
  e.turret.add(wormHousing);

  addSpokedHandwheel(e.turret, 0.84, 1.14, -0.25, 0.255, mats.steel, mats.brass, 'x', 1);
  addSpokedHandwheel(e.turret, 0.81, 0.9, -0.62, 0.22, mats.steel, mats.brass, 'x', 1);

  // --- STAMPED STEEL GUNNER'S BUCKET SEAT ON LEFT REAR SIDE (+X) ---
  const seatGroup = new THREE.Group();
  seatGroup.position.set(0.86, 0.94, -0.92);
  e.turret.add(seatGroup);

  // Curved steel support arm bolting seat to carriage flank
  addStrutBetween(
    e.turret,
    new THREE.Vector3(0.58, 0.86, -0.8),
    new THREE.Vector3(0.86, 0.91, -0.92),
    0.044,
    0.05,
    mats.steel,
    8
  );

  // Stamped steel seat pan + leather pad + curved backrest bucket rim
  const seatPan = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.22, 0.06, 16), mats.oliveDark);
  seatPan.castShadow = true;
  seatGroup.add(seatPan);

  const seatCushion = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.048, 14), mats.leather);
  seatCushion.position.y = 0.048;
  seatGroup.add(seatCushion);

  const seatBack = new THREE.Mesh(
    new THREE.CylinderGeometry(0.255, 0.24, 0.26, 16, 1, true, Math.PI * 0.62, Math.PI * 0.76),
    mats.olive
  );
  seatBack.material.side = THREE.DoubleSide;
  seatBack.position.y = 0.15;
  seatGroup.add(seatBack);

  // --- ELEVATED COLOSSAL 203 mm L/25 BARREL & CRADLE (PITCHED UPWARD ~14°!) ---
  // Verified directly vs DrawingDatabase 2849x1877 B-4 Blueprint, Engines of the Red Army side close-up,
  // & Net-Maquettes 3/4 front walkaround:
  //   - Total local barrel length = 3.96 u (-1.10..+2.86 -> scaled 0.92 * 3.96 = 3.64 u = exact 5.09 m!)
  //   - Upper olive recuperator cylinder spans rear breech (-1.04) to front cradle plane (+0.74) = ~45% of barrel
  //   - Lower compact olive cradle & enclosed buffer cylinder terminate cleanly at +0.76 (ZERO protruding chrome rods!)
  //   - Exposed tapering 203 mm barrel protrudes cleanly 2.12 u (+0.74..+2.86 = ~54% of entire barrel length!)
  const gunPivot = new THREE.Group();
  gunPivot.position.set(0, pivotY, pivotZ);
  gunPivot.rotation.x = -0.236; // ~13.5-14° combat / direct-siege elevation!
  e.turret.add(gunPivot);

  // Compact olive lower recoil cradle trough UNDERNEATH barrel terminating cleanly at z = +0.76
  const cradleTrough = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.24, 1.54), mats.oliveDark);
  cradleTrough.position.set(0, -0.24, -0.01); // spans z = -0.78..+0.76
  cradleTrough.castShadow = true;
  gunPivot.add(cradleTrough);

  for (const rz of [-0.62, 0.0, 0.64]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.28, 0.095), mats.olive);
    rib.position.set(0, -0.24, rz);
    gunPivot.add(rib);
  }

  // Compact enclosed olive lower hydraulic recoil buffer cylinder tucked neatly beneath cradle
  // (Terminates flush at z = +0.78 with bolted olive front end-cap — ZERO ahistorical protruding chrome rods!)
  const lowerBufCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.132, 1.48, 16), mats.olive);
  lowerBufCyl.rotation.x = Math.PI / 2;
  lowerBufCyl.position.set(0, -0.33, 0.02); // z = -0.72..+0.76
  lowerBufCyl.castShadow = true;
  gunPivot.add(lowerBufCyl);

  for (const cz of [-0.73, 0.77]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.075, 14), mats.oliveDark);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(0, -0.33, cz);
    gunPivot.add(cap);
  }

  // AUTHENTIC PROPORTIONED UPPER RECUPERATOR CYLINDER ABOVE THE 203 mm BARREL!
  // Spans z = -1.04..+0.72 (length = 1.76 u -> leaves ~54% of the 203 mm barrel cleanly exposed ahead of it!)
  const upperRecup = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 1.74, 18), mats.olive);
  upperRecup.rotation.x = Math.PI / 2;
  upperRecup.position.set(0, 0.37, -0.17); // z = -1.04..+0.70
  upperRecup.castShadow = true;
  gunPivot.add(upperRecup);

  // Compact bolted olive front cap & rear cap on the upper recuperator (terminating at z = +0.74!)
  const frontFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.184, 0.184, 0.085, 16), mats.oliveDark);
  frontFlange.rotation.x = Math.PI / 2;
  frontFlange.position.set(0, 0.37, 0.71);
  gunPivot.add(frontFlange);

  const frontDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.155, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
    mats.oliveDark
  );
  frontDome.rotation.x = Math.PI / 2;
  frontDome.position.set(0, 0.37, 0.73);
  gunPivot.add(frontDome);

  const rearCap = new THREE.Mesh(new THREE.CylinderGeometry(0.178, 0.178, 0.1, 16), mats.oliveDark);
  rearCap.rotation.x = Math.PI / 2;
  rearCap.position.set(0, 0.37, -1.05);
  gunPivot.add(rearCap);

  // Heavy twin forged cradle yokes clamping the overhead recuperator cleanly down to the cradle
  for (const yz of [-0.56, 0.48]) {
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.68, 0.13), mats.oliveDark);
    yoke.position.set(0, 0.08, yz);
    gunPivot.add(yoke);
  }

  // Subtle brass hydraulic pressure pipe along flank of recuperator
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.48, 8), mats.brass);
  pipe.rotation.x = Math.PI / 2;
  pipe.position.set(0.195, 0.3, -0.17);
  gunPivot.add(pipe);

  // --- RECOILING COLOSSAL 203 mm L/25 BARREL (local 3.96 u -> scaled 3.64 u = exact 5.09 m!) ---
  const barrelGroup = new THREE.Group();
  gunPivot.add(barrelGroup);
  e.barrelGroup = barrelGroup;

  // Massive cylindrical interrupted-screw breech block (z = -1.10..-0.64)
  const breechDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.268, 0.46, 18), mats.steel);
  breechDrum.rotation.x = Math.PI / 2;
  breechDrum.position.set(0, 0, -0.87);
  breechDrum.castShadow = true;
  barrelGroup.add(breechDrum);

  const breechDoor = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.2, 0.1, 16), mats.gunMetal);
  breechDoor.rotation.x = Math.PI / 2;
  breechDoor.position.set(0, 0, -1.12);
  barrelGroup.add(breechDoor);

  // Carrier hinge ring & heavy counterweight crank lever on breech rear
  const hingeLug = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.35, 0.18), mats.steel);
  hingeLug.position.set(-0.27, 0, -1.04);
  barrelGroup.add(hingeLug);

  const crankArm = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.42, 8), mats.brass);
  crankArm.rotation.z = Math.PI / 3;
  crankArm.position.set(0.21, 0.18, -1.16);
  barrelGroup.add(crankArm);

  // Heavy forged rear barrel jacket seated inside cradle (z = -0.68..+0.74)
  const barrelJacket = new THREE.Mesh(new THREE.CylinderGeometry(0.228, 0.252, 1.42, 20), mats.olive);
  barrelJacket.rotation.x = Math.PI / 2;
  barrelJacket.position.set(0, 0, 0.03);
  barrelJacket.castShadow = true;
  barrelGroup.add(barrelJacket);

  const stepRing = new THREE.Mesh(new THREE.CylinderGeometry(0.238, 0.238, 0.11, 20), mats.oliveDark);
  stepRing.rotation.x = Math.PI / 2;
  stepRing.position.set(0, 0, 0.74);
  barrelGroup.add(stepRing);

  // Long commanding smoothly-tapering exposed 203 mm L/25 siege barrel (z = +0.74..+2.86 -> 2.12 u exposed!)
  const barrelTube = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.222, 2.12, 20), mats.olive);
  barrelTube.rotation.x = Math.PI / 2;
  barrelTube.position.set(0, 0, 1.8);
  barrelTube.castShadow = true;
  barrelGroup.add(barrelTube);

  // PLAIN THICK-RIMMED OPEN CIRCULAR HOLLOW BORE — STRICTLY NO MUZZLE BRAKE!
  const muzzleRim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.033, 10, 22), mats.steel);
  muzzleRim.position.set(0, 0, 2.86);
  muzzleRim.castShadow = true;
  barrelGroup.add(muzzleRim);

  const muzzleBand = new THREE.Mesh(new THREE.CylinderGeometry(0.186, 0.182, 0.11, 20), mats.oliveDark);
  muzzleBand.rotation.x = Math.PI / 2;
  muzzleBand.position.set(0, 0, 2.8);
  barrelGroup.add(muzzleBand);

  // Deep recessed dark 203 mm open circular hollow bore
  addHollowBore(barrelGroup, 0, 0, 2.875, 0.125, mats.bore);

  // Exact muzzle anchor inside barrelGroup
  e.muzzle.position.set(0, 0, 2.9);
  barrelGroup.add(e.muzzle);

  // --- ARTILLERY HEDGEHOG GUNNER SEATED IN THE LEFT REAR BUCKET SEAT (+X) ---
  addGunnerTorso(e.turret, 0.86, 1.16, -0.91, mats, 1.35);
  e.commanderHead = buildPlushSovietHedgehog();
  e.commanderHead.scale.setScalar(0.88);
  e.commanderHead.position.set(0.86, 1.52, -0.9);
  e.commanderHead.rotation.y = 0;
  e.turret.add(e.commanderHead);
}
