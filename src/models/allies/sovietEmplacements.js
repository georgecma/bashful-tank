import * as THREE from 'three';
import { makeStyledMaterial } from '../../engine/scene.js';
import { createSideExtrudeGeo } from '../axis/shared.js';
import { buildPlushSovietHedgehog } from './sovietCritters.js';

// ============================================================================
// SHARED SOVIET ARTILLERY / AT EMPLACEMENT PALETTE & GEOMETRY HELPERS
// True 1:1 KV-2 Game Scale (~1.40 m/u length, ~1.05 m/u height/width)
// Forward = +Z | Left (Gunner's Station) = +X
// ============================================================================

function createSovietEmplacementMaterials(e) {
  return {
    olive: e._track(makeStyledMaterial(0x4d5d38, { roughness: 0.68, metalness: 0.24 })),
    oliveDark: e._track(makeStyledMaterial(0x3a472b, { roughness: 0.74, metalness: 0.26 })),
    oliveLight: e._track(makeStyledMaterial(0x5b6c42, { roughness: 0.64, metalness: 0.22 })),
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
// True 1:1 KV-2 Scale | Pit R=1.98 | Shield W=1.44, H=1.20 | 1 wheel/side x=±0.76, R=0.41
// Barrel tip z=3.55 u | Hedgehog gunner scale=0.86
// Signature: Prominent single cylindrical recuperator ABOVE barrel, round
// tubular split trail legs, flat tilted shield + twin rear boxes, compact brake
// ============================================================================
export function buildZis3Nest(e) {
  const mats = createSovietEmplacementMaterials(e);

  // --- STATIONARY HORSESHOE SANDBAG PARAPET ON e.root (front arc only, open rear!) ---
  addHorseshoeSandbagPit(e.root, 1.98, mats, {
    arcHalfDeg: 108,
    lowerCount: 9,
    upperCount: 8,
    bagLen: 0.57,
    bagR: 0.27,
    plankSpan: 1.98,
    plankCount: 5,
    plankStep: 0.35,
    plankDepth: 0.28,
    padH: 0.1,
  });

  // Wooden 76mm Soviet ammo crate at open rear-left (+X, -Z) + spare canisters on rear-right
  addSovietAmmoCrate(e.root, 1.36, 0.1, -1.5, -0.34, mats, {
    width: 0.96,
    height: 0.38,
    depth: 0.56,
    shellCount: 3,
    shellR: 0.051,
    shellLen: 0.51,
    open: true,
  });

  for (let c = 0; c < 2; c++) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.084, 0.86, 10), mats.oliveDark);
    tube.rotation.z = Math.PI / 2;
    tube.rotation.y = -0.22 + c * 0.28;
    tube.position.set(-1.28, 0.18 + c * 0.16, -1.48 + c * 0.15);
    tube.castShadow = true;
    e.root.add(tube);
  }

  // --- ROTATING ZiS-3 GUN CARRIAGE ON e.turret ---
  e.turret.position.set(0, 0.1, 0);
  e.root.add(e.turret);

  const axleY = 0.41;
  const axleZ = 0.38;

  // Transverse axle tube + central leaf-spring bolster & pintle saddle
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 1.56, 12), mats.oliveDark);
  axle.rotation.z = Math.PI / 2;
  axle.position.set(0, axleY, axleZ);
  axle.castShadow = true;
  e.turret.add(axle);

  const axleHousing = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.19, 0.3), mats.oliveDark);
  axleHousing.position.set(0, axleY + 0.027, axleZ);
  e.turret.add(axleHousing);

  const carriageSaddle = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.41, 0.57), mats.olive);
  carriageSaddle.position.set(0, 0.61, 0.27);
  carriageSaddle.castShadow = true;
  e.turret.add(carriageSaddle);

  // 1 GAZ-AA rubber-tired truck wheel per side (x = ±0.76 u, R = 0.41 u)
  for (const side of [-1, 1]) {
    const wheel = buildSovietArtilleryWheel(0.41, 0.18, mats);
    wheel.position.set(side * 0.76, axleY, axleZ);
    e.turret.add(wheel);
    e.wheels.push(wheel);
  }

  // --- ICONIC ZiS-3 TALL FLAT OLIVE SHIELD (W=1.44, H=1.20, tilted rearward ~18°) ---
  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(0, 0.94, 0.54);
  shieldGroup.rotation.x = -0.314; // ~18° rearward tilt
  e.turret.add(shieldGroup);

  // Custom flat plate silhouette with rounded outer upper corners & central barrel cutout
  const shW = 1.44;
  const shH = 1.2;
  const hw = shW * 0.5; // 0.72
  const hh = shH * 0.5; // 0.60
  const slotHalfW = 0.155;
  const slotBottomY = -0.23;
  const slotTopY = 0.3;

  const shieldShape = new THREE.Shape();
  shieldShape.moveTo(-hw, -hh);
  shieldShape.lineTo(-hw, hh - 0.19);
  shieldShape.quadraticCurveTo(-hw, hh, -hw + 0.19, hh);
  shieldShape.lineTo(hw - 0.19, hh);
  shieldShape.quadraticCurveTo(hw, hh, hw, hh - 0.19);
  shieldShape.lineTo(hw, -hh);
  shieldShape.closePath();

  // Central barrel & recuperator cutout
  const barrelCutout = new THREE.Path();
  barrelCutout.moveTo(-slotHalfW, slotBottomY);
  barrelCutout.lineTo(slotHalfW, slotBottomY);
  barrelCutout.lineTo(slotHalfW, slotTopY);
  barrelCutout.lineTo(-slotHalfW, slotTopY);
  barrelCutout.closePath();
  shieldShape.holes.push(barrelCutout);

  // Gunner's left-side (+X) optical sight cutout
  const sightCutout = new THREE.Path();
  sightCutout.moveTo(0.28, 0.055);
  sightCutout.lineTo(0.45, 0.055);
  sightCutout.lineTo(0.45, 0.26);
  sightCutout.lineTo(0.28, 0.26);
  sightCutout.closePath();
  shieldShape.holes.push(sightCutout);

  const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, { depth: 0.048, bevelEnabled: false });
  shieldGeo.translate(0, 0, -0.024);
  const shieldPlate = new THREE.Mesh(shieldGeo, mats.olive);
  shieldPlate.castShadow = true;
  shieldPlate.receiveShadow = true;
  shieldGroup.add(shieldPlate);

  // Sight port hinged shutter frame on gunner's left (+X)
  const shutterFrame = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 0.065), mats.oliveDark);
  shutterFrame.position.set(0.365, 0.155, 0.011);
  shieldGroup.add(shutterFrame);

  const shutterHole = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.16, 0.076), mats.bore);
  shutterHole.position.set(0.365, 0.155, 0.011);
  shieldGroup.add(shutterHole);

  const sightHood = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.12), mats.oliveLight);
  sightHood.position.set(0.365, 0.28, 0.048);
  shieldGroup.add(sightHood);

  // Rearward-folded top visor flange along the top crest of the ZiS-3 shield
  const topVisor = new THREE.Mesh(new THREE.BoxGeometry(shW - 0.32, 0.043, 0.175), mats.oliveLight);
  topVisor.position.set(0, hh - 0.02, -0.088);
  topVisor.rotation.x = 0.28;
  topVisor.castShadow = true;
  shieldGroup.add(topVisor);

  // Twin rectangular olive tool / ammo boxes bolted on the REAR face of the shield wings!
  for (const side of [-1, 1]) {
    const rearBox = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.27, 0.15), mats.oliveDark);
    rearBox.position.set(side * 0.46, -0.19, -0.1);
    rearBox.castShadow = true;
    shieldGroup.add(rearBox);

    const boxLid = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.043, 0.162), mats.oliveLight);
    boxLid.position.set(side * 0.46, -0.048, -0.1);
    shieldGroup.add(boxLid);

    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.074, 0.027), mats.steel);
    clasp.position.set(side * 0.46, -0.095, -0.178);
    shieldGroup.add(clasp);
  }

  // Sliding center armored mantlet flap bridging the barrel slot
  const centerBridge = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.16, 0.062), mats.oliveDark);
  centerBridge.position.set(0, 0.325, 0.019);
  shieldGroup.add(centerBridge);

  // Hinged lower armored apron hanging beneath the axle
  const lowerApron = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.26, 0.04), mats.oliveDark);
  lowerApron.position.set(0, 0.22, 0.66);
  lowerApron.rotation.x = -0.12;
  lowerApron.castShadow = true;
  e.turret.add(lowerApron);

  // Rear diagonal shield brace struts connecting shield to carriage
  for (const side of [-1, 1]) {
    addStrutBetween(
      e.turret,
      new THREE.Vector3(side * 0.43, 0.46, 0.27),
      new THREE.Vector3(side * 0.51, 0.97, 0.47),
      0.024,
      0.027,
      mats.steel,
      8
    );
  }

  // --- SLENDER ROUND TUBULAR STEEL SPLIT TRAIL LEGS + TRIANGULAR GROUND SPADES ---
  for (const side of [-1, 1]) {
    const hip = new THREE.Vector3(side * 0.22, 0.42, 0.16);
    const toe = new THREE.Vector3(side * 0.89, 0.1, -1.84);

    // Hinge bracket on carriage rear
    const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.19, 0.24), mats.oliveDark);
    hinge.position.copy(hip);
    e.turret.add(hinge);

    // Iconic ZiS-3 slender ROUND TUBULAR trail leg!
    addStrutBetween(e.turret, hip, toe, 0.057, 0.062, mats.olive, 12);

    // Mid-trail reinforcing collar band
    const midPt = new THREE.Vector3().addVectors(hip, toe).multiplyScalar(0.52);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.076, 0.11, 10), mats.oliveDark);
    collar.position.copy(midPt);
    const legDir = new THREE.Vector3().subVectors(toe, hip).normalize();
    collar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), legDir);
    e.turret.add(collar);

    // Triangular ground digging spade anchored into the dirt
    const spadeGroup = new THREE.Group();
    spadeGroup.position.set(side * 0.92, 0.08, -1.88);
    spadeGroup.rotation.y = -side * 0.34;
    e.turret.add(spadeGroup);

    const spadePlate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.074), mats.steel);
    spadePlate.position.set(0, 0.027, -0.027);
    spadePlate.rotation.x = 0.25;
    spadePlate.castShadow = true;
    spadeGroup.add(spadePlate);

    // Triangular flange cheeks bracing the spade blade
    const spadeCheekGeo = createSideExtrudeGeo(
      [
        [0.027, -0.08],
        [0.216, 0.027],
        [0.027, 0.175],
      ],
      0.043
    );
    for (const cx of [-0.108, 0.108]) {
      const cheek = new THREE.Mesh(spadeCheekGeo, mats.oliveDark);
      cheek.position.set(cx, 0, -0.027);
      spadeGroup.add(cheek);
    }

    // Tow lunette ring behind spade
    const towRing = new THREE.Mesh(new THREE.TorusGeometry(0.084, 0.024, 6, 12), mats.steel);
    towRing.rotation.x = Math.PI / 2;
    towRing.position.set(0, 0.068, -0.19);
    spadeGroup.add(towRing);
  }

  // Cleaning rod strapped neatly along the right (-X) tubular trail leg
  addStrutBetween(
    e.turret,
    new THREE.Vector3(-0.46, 0.39, -0.46),
    new THREE.Vector3(-0.84, 0.22, -1.56),
    0.019,
    0.019,
    mats.wood,
    8
  );

  // --- STATIONARY ANGLED U-TROUGH CRADLE, UPPER RECUPERATOR CYLINDER & CONTROLS ---
  const barrelY = 0.91;

  // Angled U-trough recoil cradle underneath the barrel
  const cradleBottom = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.095, 1.43), mats.olive);
  cradleBottom.position.set(0, barrelY - 0.175, 0.97);
  cradleBottom.castShadow = true;
  e.turret.add(cradleBottom);

  for (const side of [-1, 1]) {
    const troughWall = new THREE.Mesh(new THREE.BoxGeometry(0.049, 0.175, 1.4), mats.oliveDark);
    troughWall.position.set(side * 0.11, barrelY - 0.108, 0.97);
    troughWall.rotation.z = side * 0.14;
    e.turret.add(troughWall);
  }

  // Under-cradle hydraulic buffer tube peeking inside trough
  const lowerBuffer = new THREE.Mesh(new THREE.CylinderGeometry(0.049, 0.049, 1.3, 10), mats.gunMetal);
  lowerBuffer.rotation.x = Math.PI / 2;
  lowerBuffer.position.set(0, barrelY - 0.115, 1.03);
  e.turret.add(lowerBuffer);

  // PROMINENT SINGLE CYLINDRICAL RECUPERATOR CYLINDER ABOVE THE BARREL (Key ZiS-3 signature!)
  const upperRecup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.07, 1.51, 14),
    mats.olive
  );
  upperRecup.rotation.x = Math.PI / 2;
  upperRecup.position.set(0, barrelY + 0.17, 1.16);
  upperRecup.castShadow = true;
  e.turret.add(upperRecup);

  // Stepped front cap & brass valve plug on the upper recuperator cylinder
  const recupCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.076, 0.08, 14), mats.steel);
  recupCollar.rotation.x = Math.PI / 2;
  recupCollar.position.set(0, barrelY + 0.17, 1.93);
  e.turret.add(recupCollar);

  const recupCap = new THREE.Mesh(new THREE.CylinderGeometry(0.051, 0.065, 0.095, 12), mats.gunMetal);
  recupCap.rotation.x = Math.PI / 2;
  recupCap.position.set(0, barrelY + 0.17, 2.01);
  e.turret.add(recupCap);

  const recupPlug = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.04, 8), mats.brass);
  recupPlug.rotation.x = Math.PI / 2;
  recupPlug.position.set(0, barrelY + 0.17, 2.07);
  e.turret.add(recupPlug);

  // Twin steel yoke clamps binding the over-barrel recuperator cleanly to the cradle
  for (const cz of [0.78, 1.59]) {
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.34, 0.074), mats.steel);
    yoke.position.set(0, barrelY + 0.04, cz);
    e.turret.add(yoke);
  }

  // Twin rear slide rails flanking the sliding-wedge breech block
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.057, 0.86), mats.steel);
    rail.position.set(side * 0.155, barrelY - 0.054, -0.08);
    e.turret.add(rail);
  }

  // Gunner's spoked elevating & traversing handwheels + panoramic sight on gunner's left (+X)!
  addSpokedHandwheel(e.turret, 0.34, 0.76, 0.054, 0.142, mats.steel, mats.brass, 'x', 1);
  addSpokedHandwheel(e.turret, 0.28, 0.59, -0.12, 0.122, mats.steel, mats.brass, 'z', -1);

  const sightMount = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.22, 0.068), mats.steel);
  sightMount.position.set(0.32, 0.97, 0.22);
  e.turret.add(sightMount);

  const sightScope = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.32, 10), mats.gunMetal);
  sightScope.rotation.x = Math.PI / 2;
  sightScope.position.set(0.32, 1.07, 0.27);
  e.turret.add(sightScope);

  const sightDial = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.068, 10), mats.brass);
  sightDial.position.set(0.32, 1.12, 0.19);
  e.turret.add(sightDial);

  // --- RECOILING 76 mm BARREL, VERTICAL SLIDING-WEDGE BREECH & COMPACT DOUBLE-BAFFLE MUZZLE BRAKE ---
  const barrelGroup = new THREE.Group();
  e.turret.add(barrelGroup);
  e.barrelGroup = barrelGroup;

  // Compact vertical sliding-wedge breech block & operating lever
  const breechBlock = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 0.4), mats.steel);
  breechBlock.position.set(0, barrelY, -0.19);
  breechBlock.castShadow = true;
  barrelGroup.add(breechBlock);

  const breechWedge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.19, 0.08), mats.gunMetal);
  breechWedge.position.set(0, barrelY - 0.027, -0.4);
  barrelGroup.add(breechWedge);

  const breechLever = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.27, 8), mats.brass);
  breechLever.rotation.z = Math.PI / 2;
  breechLever.position.set(-0.2, barrelY + 0.08, -0.27);
  barrelGroup.add(breechLever);

  // Rear recoil lug coupling barrel to over-barrel recuperator rod
  const recoilLug = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.2, 0.12), mats.steel);
  recoilLug.position.set(0, barrelY + 0.11, 0.22);
  barrelGroup.add(recoilLug);

  const recupRod = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.46, 8), mats.chrome);
  recupRod.rotation.x = Math.PI / 2;
  recupRod.position.set(0, barrelY + 0.17, 0.35);
  barrelGroup.add(recupRod);

  // Slender 76 mm L/42 barrel (exposed forward reach past shield z=0.54 -> tip z=3.55 u!)
  const barrelRear = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.1, 0.92, 14), mats.olive);
  barrelRear.rotation.x = Math.PI / 2;
  barrelRear.position.set(0, barrelY, 0.46);
  barrelRear.castShadow = true;
  barrelGroup.add(barrelRear);

  const barrelMid = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.086, 1.13, 14), mats.olive);
  barrelMid.rotation.x = Math.PI / 2;
  barrelMid.position.set(0, barrelY, 1.48);
  barrelMid.castShadow = true;
  barrelGroup.add(barrelMid);

  const barrelFront = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.07, 1.21, 14), mats.olive);
  barrelFront.rotation.x = Math.PI / 2;
  barrelFront.position.set(0, barrelY, 2.65);
  barrelFront.castShadow = true;
  barrelGroup.add(barrelFront);

  // Compact cylindrical double-baffle ZiS-3 muzzle brake (z = 3.24..3.54)
  const brakeGroup = new THREE.Group();
  brakeGroup.position.set(0, barrelY, 3.4);
  barrelGroup.add(brakeGroup);

  const brakeCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.065, 0.08, 14), mats.gunMetal);
  brakeCollar.rotation.x = Math.PI / 2;
  brakeCollar.position.z = -0.135;
  brakeGroup.add(brakeCollar);

  const brakeCore = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.28, 14), mats.gunMetal);
  brakeCore.rotation.x = Math.PI / 2;
  brakeCore.castShadow = true;
  brakeGroup.add(brakeCore);

  // Twin recessed dark side gas-vent slots + thin vertical steel baffle dividers
  for (const bz of [-0.056, 0.056]) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.194, 0.092, 0.065), mats.bore);
    vent.position.z = bz;
    brakeGroup.add(vent);
  }
  for (const rz of [-0.11, 0, 0.118]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.097, 0.097, 0.03, 14), mats.steel);
    ring.rotation.x = Math.PI / 2;
    ring.position.z = rz;
    brakeGroup.add(ring);
  }

  // Dark recessed hollow bore at exact muzzle tip
  addHollowBore(barrelGroup, 0, barrelY, 3.542, 0.048, mats.bore);

  // Exact muzzle anchor inside barrelGroup
  e.muzzle.position.set(0, barrelY, 3.55);
  barrelGroup.add(e.muzzle);

  // --- ARTILLERY HEDGEHOG GUNNER AT GUNNER'S LEFT STATION (+X) ---
  addGunnerTorso(e.turret, 0.46, 0.54, -0.46, mats, 1.32);
  e.commanderHead = buildPlushSovietHedgehog();
  e.commanderHead.scale.setScalar(0.86);
  e.commanderHead.position.set(0.46, 0.9, -0.46);
  e.commanderHead.rotation.y = 0;
  e.turret.add(e.commanderHead);
}

// ============================================================================
// 2. 100 mm FIELD / AT GUN M1944 (BS-3)
// True 1:1 KV-2 Scale | Pit R=2.42 | Shield W=1.78, H=1.32 (~36° slope)
// Signature: ICONIC DUAL TIRES PER SIDE (4 WHEELS TOTAL! x=±0.72 & ±0.96, R=0.42),
// very long sleek 100mm L/53.5 barrel reaching z=4.95 u with CLEAN TOP PROFILE
// (NO top recuperator!), under-barrel perforated cradle shroud, welded box trails
// ============================================================================
export function buildBs3Nest(e) {
  const mats = createSovietEmplacementMaterials(e);

  // --- STATIONARY HORSESHOE SANDBAG PARAPET ON e.root (wider pit R=2.42, open rear!) ---
  addHorseshoeSandbagPit(e.root, 2.42, mats, {
    arcHalfDeg: 108,
    lowerCount: 11,
    upperCount: 10,
    bagLen: 0.6,
    bagR: 0.28,
    plankSpan: 2.46,
    plankCount: 6,
    plankStep: 0.35,
    plankDepth: 0.28,
    padH: 0.1,
  });

  // Stacked 100mm wooden shell crates at open rear-left (+X, -Z)
  addSovietAmmoCrate(e.root, 1.66, 0.1, -1.9, -0.32, mats, {
    width: 1.18,
    height: 0.4,
    depth: 0.62,
    shellCount: 3,
    shellR: 0.064,
    shellLen: 0.72,
    open: true,
  });
  addSovietAmmoCrate(e.root, 1.92, 0.1, -1.12, -0.78, mats, {
    width: 0.96,
    height: 0.35,
    depth: 0.56,
    open: false,
  });

  // Spare 100mm steel transport canisters on rear-right duckboard
  for (let c = 0; c < 2; c++) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.096, 0.096, 1.13, 10), mats.oliveDark);
    tube.rotation.z = Math.PI / 2;
    tube.rotation.y = -0.18 + c * 0.24;
    tube.position.set(-1.58, 0.2 + c * 0.19, -1.85 + c * 0.16);
    tube.castShadow = true;
    e.root.add(tube);
  }

  // --- ROTATING BS-3 CARRIAGE ON e.turret ---
  e.turret.position.set(0, 0.1, 0);
  e.root.add(e.turret);

  const axleY = 0.42;
  const axleZ = 0.46;

  // Wide reinforced transverse axle beam & torsion-bar bolster
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.08, 12), mats.oliveDark);
  axle.rotation.z = Math.PI / 2;
  axle.position.set(0, axleY, axleZ);
  axle.castShadow = true;
  e.turret.add(axle);

  const bolster = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.24, 0.4), mats.oliveDark);
  bolster.position.set(0, axleY + 0.054, axleZ);
  bolster.castShadow = true;
  e.turret.add(bolster);

  // Heavy top carriage saddle & welded trunnion cheeks
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.51, 0.73), mats.olive);
  saddle.position.set(0, 0.69, 0.32);
  saddle.castShadow = true;
  e.turret.add(saddle);

  // ICONIC BS-3 DUAL TIRES PER SIDE (2 tires side-by-side per hub = 4 WHEELS TOTAL!)
  for (const side of [-1, 1]) {
    // Heavy steel brake drum & hub spacer uniting the twin tires
    const hubSpacer = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.38, 12), mats.steel);
    hubSpacer.rotation.z = Math.PI / 2;
    hubSpacer.position.set(side * 0.84, axleY, axleZ);
    e.turret.add(hubSpacer);

    for (const xOffset of [0.72, 0.96]) {
      const wheel = buildSovietArtilleryWheel(0.42, 0.175, mats);
      wheel.position.set(side * xOffset, axleY, axleZ);
      e.turret.add(wheel);
      e.wheels.push(wheel);
    }
  }

  // --- WIDE, HEAVILY SLOPED (~36° REARWARD) STEPPED/CONTOURED BS-3 GUN SHIELD ---
  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(0, 0.98, 0.65);
  shieldGroup.rotation.x = -0.628; // ~36° rearward slope!
  e.turret.add(shieldGroup);

  const shW = 1.78;
  const shH = 1.32;
  const hw = shW * 0.5; // 0.89
  const hh = shH * 0.5; // 0.66

  // Contoured BS-3 silhouette: angled upper outer corners, raised central bridge, stepped left sight cutout!
  const bsShieldShape = new THREE.Shape();
  bsShieldShape.moveTo(-hw, -hh);
  bsShieldShape.lineTo(-hw, hh - 0.3);
  bsShieldShape.lineTo(-hw + 0.24, hh - 0.08); // angled upper-right corner
  bsShieldShape.lineTo(-0.3, hh - 0.08);
  bsShieldShape.lineTo(-0.22, hh + 0.068); // raised central bridge over barrel slot
  bsShieldShape.lineTo(0.22, hh + 0.068);
  bsShieldShape.lineTo(0.3, hh - 0.08);
  bsShieldShape.lineTo(0.4, hh - 0.08);
  bsShieldShape.lineTo(0.4, hh - 0.24); // stepped left sight cutout notch (+X)
  bsShieldShape.lineTo(0.61, hh - 0.24);
  bsShieldShape.lineTo(0.63, hh - 0.08);
  bsShieldShape.lineTo(hw - 0.22, hh - 0.08);
  bsShieldShape.lineTo(hw, hh - 0.3); // angled upper-left corner
  bsShieldShape.lineTo(hw, -hh);
  bsShieldShape.closePath();

  // Central barrel & under-cradle slot
  const bsBarrelSlot = new THREE.Path();
  bsBarrelSlot.moveTo(-0.196, -0.35);
  bsBarrelSlot.lineTo(0.196, -0.35);
  bsBarrelSlot.lineTo(0.196, 0.34);
  bsBarrelSlot.lineTo(-0.196, 0.34);
  bsBarrelSlot.closePath();
  bsShieldShape.holes.push(bsBarrelSlot);

  const bsShieldGeo = new THREE.ExtrudeGeometry(bsShieldShape, { depth: 0.056, bevelEnabled: false });
  bsShieldGeo.translate(0, 0, -0.028);
  const bsShieldMesh = new THREE.Mesh(bsShieldGeo, mats.olive);
  bsShieldMesh.castShadow = true;
  bsShieldMesh.receiveShadow = true;
  shieldGroup.add(bsShieldMesh);

  // Subtle top lip reinforcement along raised central bridge
  const bridgeCap = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.054, 0.12), mats.oliveLight);
  bridgeCap.position.set(0, hh + 0.054, -0.04);
  shieldGroup.add(bridgeCap);

  // Twin outward-angled front armored housings flanking the cradle slot (iconic BS-3!)
  for (const side of [-1, 1]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.59, 0.24), mats.oliveDark);
    housing.position.set(side * 0.3, -0.054, 0.115);
    housing.rotation.y = side * 0.24;
    housing.castShadow = true;
    shieldGroup.add(housing);

    const housingTop = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.255), mats.oliveLight);
    housingTop.position.set(side * 0.3, 0.245, 0.115);
    housingTop.rotation.y = side * 0.24;
    shieldGroup.add(housingTop);
  }

  // Hinged lower armored apron hanging beneath wide axle
  const lowerApron = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.32, 0.048), mats.oliveDark);
  lowerApron.position.set(0, 0.28, 0.97);
  lowerApron.rotation.x = -0.24;
  lowerApron.castShadow = true;
  e.turret.add(lowerApron);

  // Diagonal rear shield support braces
  for (const side of [-1, 1]) {
    addStrutBetween(
      e.turret,
      new THREE.Vector3(side * 0.49, 0.49, 0.32),
      new THREE.Vector3(side * 0.65, 1.03, 0.57),
      0.03,
      0.032,
      mats.steel,
      8
    );
  }

  // --- HEAVY WELDED RECTANGULAR BOX-SECTION SPLIT TRAIL BEAMS + MASSIVE FLANGED SPADES ---
  for (const side of [-1, 1]) {
    const hip = new THREE.Vector3(side * 0.3, 0.46, 0.19);
    const mid = new THREE.Vector3(side * 0.78, 0.28, -1.13);
    const toe = new THREE.Vector3(side * 1.24, 0.12, -2.4);

    // Heavy carriage trail hinge gusset
    const gusset = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.27, 0.35), mats.oliveDark);
    gusset.position.copy(hip);
    e.turret.add(gusset);

    // Tapered heavy welded RECTANGULAR BOX-SECTION beam (front thick half -> rear tapered half!)
    addBoxBeamBetween(e.turret, hip, mid, 0.19, 0.22, mats.olive);
    addBoxBeamBetween(e.turret, mid, toe, 0.155, 0.18, mats.olive);

    // Welded top/bottom flange strips & stiffening ribs on box-section trail
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.25, 0.11), mats.oliveDark);
    rib.position.copy(mid);
    rib.rotation.y = -side * 0.36;
    e.turret.add(rib);

    // Massive flanged rear digging spade anchored firmly in the ground
    const spadeGroup = new THREE.Group();
    spadeGroup.position.set(side * 1.28, 0.11, -2.45);
    spadeGroup.rotation.y = -side * 0.36;
    e.turret.add(spadeGroup);

    const spadeMain = new THREE.Mesh(new THREE.BoxGeometry(0.51, 0.38, 0.1), mats.steel);
    spadeMain.position.set(0, 0.054, -0.027);
    spadeMain.rotation.x = 0.22;
    spadeMain.castShadow = true;
    spadeGroup.add(spadeMain);

    const spadeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.22, 0.06), mats.gunMetal);
    spadeBlade.position.set(0, -0.054, -0.08);
    spadeGroup.add(spadeBlade);

    // Flanged triangular reinforcing webs on both sides of spade
    const webGeo = createSideExtrudeGeo(
      [
        [0.027, -0.08],
        [0.324, 0.04],
        [0.027, 0.243],
      ],
      0.054
    );
    for (const wx of [-0.19, 0.19]) {
      const web = new THREE.Mesh(webGeo, mats.oliveDark);
      web.position.set(wx, 0, -0.027);
      spadeGroup.add(web);
    }

    // Heavy rear tow lunette eye
    const lunette = new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.03, 6, 12), mats.steel);
    lunette.rotation.x = Math.PI / 2;
    lunette.position.set(0, 0.08, -0.24);
    spadeGroup.add(lunette);
  }

  // Curved steel 100mm shell loading tray slung cleanly between the split trails!
  const trayGroup = new THREE.Group();
  trayGroup.position.set(0, 0.57, -1.03);
  e.turret.add(trayGroup);

  const trayFloor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.97), mats.steel);
  trayFloor.castShadow = true;
  trayGroup.add(trayFloor);

  for (const side of [-1, 1]) {
    const trayLip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.108, 0.97), mats.oliveDark);
    trayLip.position.set(side * 0.15, 0.047, 0);
    trayLip.rotation.z = -side * 0.25;
    trayGroup.add(trayLip);

    // Cross-brace straps suspending tray from the two box-section trails
    addStrutBetween(
      e.turret,
      new THREE.Vector3(side * 0.15, 0.57, -1.03),
      new THREE.Vector3(side * 0.7, 0.34, -1.03),
      0.022,
      0.022,
      mats.steel,
      6
    );
  }

  // Ready 100mm shell resting on the loading tray
  const readyCasing = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.62, 10), mats.brass);
  readyCasing.rotation.x = Math.PI / 2;
  readyCasing.position.set(0, 0.08, -0.11);
  trayGroup.add(readyCasing);

  const readyWarhead = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.27, 10), mats.warhead);
  readyWarhead.rotation.x = Math.PI / 2;
  readyWarhead.position.set(0, 0.08, 0.34);
  trayGroup.add(readyWarhead);

  // --- UNDER-BARREL TAPERED CRADLE SHROUD (CLEAN UPPER PROFILE, NO TOP RECUPERATOR!) ---
  const barrelY = 1.02;

  // Long tapered armored under-barrel shroud housing recoil & recuperator cylinders underneath
  const shroudProfile = [
    [0.32, barrelY - 0.32],
    [2.27, barrelY - 0.23],
    [2.38, barrelY - 0.055],
    [0.32, barrelY - 0.027],
  ];
  const cradleShroud = new THREE.Mesh(createSideExtrudeGeo(shroudProfile, 0.32), mats.olive);
  cradleShroud.castShadow = true;
  cradleShroud.receiveShadow = true;
  e.turret.add(cradleShroud);

  // Under-cradle recoil & recuperator cylinder front caps protruding cleanly at front of shroud
  for (const sx of [-0.074, 0.074]) {
    const underCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.065, 2.1, 12), mats.gunMetal);
    underCyl.rotation.x = Math.PI / 2;
    underCyl.position.set(sx, barrelY - 0.18, 1.38);
    e.turret.add(underCyl);

    const endCap = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.068, 10), mats.steel);
    endCap.rotation.x = Math.PI / 2;
    endCap.position.set(sx, barrelY - 0.18, 2.44);
    e.turret.add(endCap);
  }

  // Dark recessed oval cooling ports along both sides of the tapered BS-3 cradle shroud!
  for (const side of [-1, 1]) {
    for (let p = 0; p < 5; p++) {
      const pz = 0.86 + p * 0.3;
      const py = barrelY - 0.17 + p * 0.011;
      const port = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.074, 4, 8), mats.bore);
      port.rotation.x = Math.PI / 2;
      port.scale.set(0.35, 1, 1);
      port.position.set(side * 0.162, py, pz);
      e.turret.add(port);
    }
  }

  // Twin diagonal recoil / equilibrator struts bracing carriage saddle to gun cradle
  for (const side of [-1, 1]) {
    addStrutBetween(
      e.turret,
      new THREE.Vector3(side * 0.3, 0.49, 0.65),
      new THREE.Vector3(side * 0.22, 0.97, 0.22),
      0.049,
      0.057,
      mats.gunMetal,
      10
    );
  }

  // Gunner's spoked elevating & traversing handwheels + sight on gunner's left (+X)
  addSpokedHandwheel(e.turret, 0.42, 0.84, 0.08, 0.162, mats.steel, mats.brass, 'x', 1);
  addSpokedHandwheel(e.turret, 0.36, 0.65, -0.135, 0.142, mats.steel, mats.brass, 'z', -1);

  const bsSightPost = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.068), mats.steel);
  bsSightPost.position.set(0.43, 1.08, 0.19);
  e.turret.add(bsSightPost);

  const bsSightTube = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.043, 0.38, 10), mats.gunMetal);
  bsSightTube.rotation.x = Math.PI / 2;
  bsSightTube.position.set(0.43, 1.2, 0.27);
  e.turret.add(bsSightTube);

  // --- RECOILING VERY LONG 100 mm L/53.5 BARREL (tip z=4.95 u) + ELONGATED DOUBLE-BAFFLE MUZZLE BRAKE ---
  const barrelGroup = new THREE.Group();
  e.turret.add(barrelGroup);
  e.barrelGroup = barrelGroup;

  // Blocky vertical sliding-wedge breech ring & operating lever
  const breechRing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.51), mats.steel);
  breechRing.position.set(0, barrelY, -0.24);
  breechRing.castShadow = true;
  barrelGroup.add(breechRing);

  const breechBlock = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.26, 0.11), mats.gunMetal);
  breechBlock.position.set(0, barrelY - 0.027, -0.51);
  barrelGroup.add(breechBlock);

  const breechLever = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.32, 8), mats.brass);
  breechLever.rotation.z = Math.PI / 2;
  breechLever.position.set(-0.27, barrelY + 0.12, -0.32);
  barrelGroup.add(breechLever);

  // Twin rear recoil guard rails extending aft of the breech
  for (const side of [-1, 1]) {
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.06, 0.57), mats.oliveDark);
    guard.position.set(side * 0.2, barrelY - 0.054, -0.59);
    barrelGroup.add(guard);
  }

  // Very long, sleek tapering 100 mm L/53.5 barrel reaching z=4.95 u!
  // STRICTLY CLEAN UNOBSTRUCTED UPPER PROFILE!
  const barrelJacket = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.124, 1.19, 16), mats.olive);
  barrelJacket.rotation.x = Math.PI / 2;
  barrelJacket.position.set(0, barrelY, 0.57);
  barrelJacket.castShadow = true;
  barrelGroup.add(barrelJacket);

  const barrelMid = new THREE.Mesh(new THREE.CylinderGeometry(0.089, 0.108, 1.67, 16), mats.olive);
  barrelMid.rotation.x = Math.PI / 2;
  barrelMid.position.set(0, barrelY, 1.99);
  barrelMid.castShadow = true;
  barrelGroup.add(barrelMid);

  const barrelFront = new THREE.Mesh(new THREE.CylinderGeometry(0.073, 0.089, 1.59, 16), mats.olive);
  barrelFront.rotation.x = Math.PI / 2;
  barrelFront.position.set(0, barrelY, 3.62);
  barrelFront.castShadow = true;
  barrelGroup.add(barrelFront);

  // Elongated, slightly bulbous BS-3 double-baffle muzzle brake (z = 4.41..4.94)
  const brakeGroup = new THREE.Group();
  brakeGroup.position.set(0, barrelY, 4.68);
  barrelGroup.add(brakeGroup);

  const rearTaper = new THREE.Mesh(new THREE.CylinderGeometry(0.124, 0.078, 0.12, 16), mats.gunMetal);
  rearTaper.rotation.x = Math.PI / 2;
  rearTaper.position.z = -0.21;
  brakeGroup.add(rearTaper);

  // Slightly bulbous central double-chamber baffle body
  const bulbBody = new THREE.Mesh(new THREE.CylinderGeometry(0.116, 0.127, 0.34, 16), mats.gunMetal);
  bulbBody.rotation.x = Math.PI / 2;
  bulbBody.position.z = 0.015;
  bulbBody.castShadow = true;
  brakeGroup.add(bulbBody);

  // Twin wide dark lateral gas-deflector vents & crisp steel baffle rings
  for (const bz of [-0.065, 0.092]) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.127, 0.097), mats.bore);
    vent.position.z = bz;
    brakeGroup.add(vent);
  }
  for (const rz of [-0.142, 0.014, 0.172]) {
    const baffle = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.038, 16), mats.steel);
    baffle.rotation.x = Math.PI / 2;
    baffle.position.z = rz;
    brakeGroup.add(baffle);
  }

  // Stepped front muzzle lip
  const frontLip = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.116, 0.068, 16), mats.steel);
  frontLip.rotation.x = Math.PI / 2;
  frontLip.position.z = 0.222;
  brakeGroup.add(frontLip);

  // Dark recessed hollow bore at exact muzzle tip
  addHollowBore(barrelGroup, 0, barrelY, 4.94, 0.062, mats.bore);

  // Exact muzzle anchor inside barrelGroup
  e.muzzle.position.set(0, barrelY, 4.95);
  barrelGroup.add(e.muzzle);

  // --- ARTILLERY HEDGEHOG GUNNER AT GUNNER'S LEFT STATION (+X) ---
  addGunnerTorso(e.turret, 0.56, 0.58, -0.58, mats, 1.32);
  e.commanderHead = buildPlushSovietHedgehog();
  e.commanderHead.scale.setScalar(0.86);
  e.commanderHead.position.set(0.56, 0.94, -0.58);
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
  const mats = createSovietEmplacementMaterials(e);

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
  e.turret.position.set(0, 0.06, 0);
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
  const gunPivot = new THREE.Group();
  gunPivot.position.set(0, pivotY, pivotZ);
  gunPivot.rotation.x = -0.236; // ~13.5-14° combat / direct-siege elevation!
  e.turret.add(gunPivot);

  // Heavy sliding recoil cradle & slideway trough UNDERNEATH barrel (stationary on gunPivot)
  const cradleTrough = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.28, 2.38), mats.oliveDark);
  cradleTrough.position.set(0, -0.25, 0.5);
  cradleTrough.castShadow = true;
  gunPivot.add(cradleTrough);

  for (const rz of [-0.5, 0.25, 1.0, 1.6]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.34, 0.105), mats.steel);
    rib.position.set(0, -0.24, rz);
    gunPivot.add(rib);
  }

  // Twin heavy hydraulic recoil buffer cylinders UNDERNEATH the cradle
  for (const side of [-1, 1]) {
    const bufCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.114, 2.16, 14), mats.gunMetal);
    bufCyl.rotation.x = Math.PI / 2;
    bufCyl.position.set(side * 0.2, -0.32, 0.58);
    bufCyl.castShadow = true;
    gunPivot.add(bufCyl);

    for (const cz of [-0.52, 1.68]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.126, 0.126, 0.084, 12), mats.steel);
      cap.rotation.x = Math.PI / 2;
      cap.position.set(side * 0.2, -0.32, cz);
      gunPivot.add(cap);
    }

    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 10), mats.chrome);
    rod.rotation.x = Math.PI / 2;
    rod.position.set(side * 0.2, -0.32, 1.98);
    gunPivot.add(rod);
  }

  // HUGE BULBOUS CYLINDRICAL RECUPERATOR TUBE ABOVE THE 203 mm BARREL!
  const upperRecup = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.175, 2.28, 18), mats.olive);
  upperRecup.rotation.x = Math.PI / 2;
  upperRecup.position.set(0, 0.39, 0.46);
  upperRecup.castShadow = true;
  gunPivot.add(upperRecup);

  // Bulbous stepped bolted front cap & rear dome on the huge overhead recuperator
  const frontFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.11, 16), mats.steel);
  frontFlange.rotation.x = Math.PI / 2;
  frontFlange.position.set(0, 0.39, 1.62);
  gunPivot.add(frontFlange);

  const frontDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.168, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
    mats.gunMetal
  );
  frontDome.rotation.x = Math.PI / 2;
  frontDome.position.set(0, 0.39, 1.66);
  gunPivot.add(frontDome);

  const rearCap = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.12, 16), mats.steel);
  rearCap.rotation.x = Math.PI / 2;
  rearCap.position.set(0, 0.39, -0.71);
  gunPivot.add(rearCap);

  // Heavy twin forged cradle yokes clamping the overhead recuperator down to the cradle
  for (const yz of [-0.2, 1.14]) {
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.72, 0.15), mats.steel);
    yoke.position.set(0, 0.09, yz);
    gunPivot.add(yoke);
  }

  // Brass hydraulic pressure pipe & gauge along flank of recuperator
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.9, 8), mats.brass);
  pipe.rotation.x = Math.PI / 2;
  pipe.position.set(0.205, 0.31, 0.44);
  gunPivot.add(pipe);

  // --- RECOILING COLOSSAL 203 mm L/25 BARREL (~4.25 u) & INTERRUPTED-SCREW BREECH ---
  const barrelGroup = new THREE.Group();
  gunPivot.add(barrelGroup);
  e.barrelGroup = barrelGroup;

  // Massive cylindrical interrupted-screw breech block (z = -1.27..-0.75)
  const breechDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.28, 0.52, 18), mats.steel);
  breechDrum.rotation.x = Math.PI / 2;
  breechDrum.position.set(0, 0, -1.01);
  breechDrum.castShadow = true;
  barrelGroup.add(breechDrum);

  const breechDoor = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.21, 0.12, 16), mats.gunMetal);
  breechDoor.rotation.x = Math.PI / 2;
  breechDoor.position.set(0, 0, -1.3);
  barrelGroup.add(breechDoor);

  // Carrier hinge ring & heavy counterweight crank lever on breech rear
  const hingeLug = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.38, 0.19), mats.steel);
  hingeLug.position.set(-0.285, 0, -1.21);
  barrelGroup.add(hingeLug);

  const crankArm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.46, 8), mats.brass);
  crankArm.rotation.z = Math.PI / 3;
  crankArm.position.set(0.22, 0.19, -1.34);
  barrelGroup.add(crankArm);

  // Heavy forged rear barrel jacket + recoil lug collar
  const barrelJacket = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.26, 1.48, 20), mats.olive);
  barrelJacket.rotation.x = Math.PI / 2;
  barrelJacket.position.set(0, 0, -0.02);
  barrelJacket.castShadow = true;
  barrelGroup.add(barrelJacket);

  const stepRing = new THREE.Mesh(new THREE.CylinderGeometry(0.248, 0.248, 0.14, 20), mats.steel);
  stepRing.rotation.x = Math.PI / 2;
  stepRing.position.set(0, 0, 0.72);
  barrelGroup.add(stepRing);

  // Thick heavy tapering 203 mm L/25 siege barrel (z = 0.72..2.94 -> total ~4.25 u!)
  const barrelTube = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.228, 2.22, 20), mats.olive);
  barrelTube.rotation.x = Math.PI / 2;
  barrelTube.position.set(0, 0, 1.83);
  barrelTube.castShadow = true;
  barrelGroup.add(barrelTube);

  // PLAIN THICK-RIMMED OPEN CIRCULAR HOLLOW BORE — STRICTLY NO MUZZLE BRAKE!
  const muzzleRim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 10, 22), mats.steel);
  muzzleRim.position.set(0, 0, 2.94);
  muzzleRim.castShadow = true;
  barrelGroup.add(muzzleRim);

  const muzzleBand = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.192, 0.12, 20), mats.oliveDark);
  muzzleBand.rotation.x = Math.PI / 2;
  muzzleBand.position.set(0, 0, 2.88);
  barrelGroup.add(muzzleBand);

  // Deep recessed dark 203 mm open circular hollow bore
  addHollowBore(barrelGroup, 0, 0, 2.955, 0.132, mats.bore);

  // Exact muzzle anchor inside barrelGroup
  e.muzzle.position.set(0, 0, 2.98);
  barrelGroup.add(e.muzzle);

  // --- ARTILLERY HEDGEHOG GUNNER SEATED IN THE LEFT REAR BUCKET SEAT (+X) ---
  addGunnerTorso(e.turret, 0.86, 1.16, -0.91, mats, 1.35);
  e.commanderHead = buildPlushSovietHedgehog();
  e.commanderHead.scale.setScalar(0.88);
  e.commanderHead.position.set(0.86, 1.52, -0.9);
  e.commanderHead.rotation.y = 0;
  e.turret.add(e.commanderHead);
}
