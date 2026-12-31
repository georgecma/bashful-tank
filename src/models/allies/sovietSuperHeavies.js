import * as THREE from 'three';
import { makeStyledMaterial } from '../../engine/scene.js';
import {
  createSideExtrudeGeo,
  createLoftedArmorGeo,
  addDetailedTrackRun,
  addTowHooks,
  addEngineDeckGrilles,
  addWhipAntenna,
} from '../axis/shared.js';
import { addSovietRedStar, createSovietArmorScheme, getSovietRedStarTexture, createSovietWhiteMarkingMat } from './shared.js';
import { buildPlushSovietTiger } from './sovietCritters.js';

// ============================================================================
// SHARED SOVIET 4BO PALETTE & HELPERS FOR SUPER-HEAVY TANKS
// Anchored 1:1 to KV-2 in src/models/kv2Fox.js (4.85 L x 3.55 W x 3.26 H, 1.40 m/u)
// Coordinate convention: +Z forward, +Y up, +X Vehicle LEFT, -X Vehicle RIGHT.
// ============================================================================

function makeSuperHeavyPalette(e, scheme = 'standard_4bo') {
  const armor = createSovietArmorScheme(e, scheme, { roughness: 0.72, metalness: 0.16 });
  return {
    ...armor,
    steelMat: makeStyledMaterial(0x363b39, { roughness: 0.54, metalness: 0.44 }),
    trackMat: makeStyledMaterial(0x212224, { roughness: 0.92, metalness: 0.28 }),
    cleatMat: makeStyledMaterial(0x343536, { roughness: 0.88, metalness: 0.36 }),
    darkMat: makeStyledMaterial(0x1d211b, { roughness: 0.92, metalness: 0.14 }),
    boreMat: makeStyledMaterial(0x0d0d0d, { roughness: 0.96 }),
    rustMat: makeStyledMaterial(0x523b2c, { roughness: 0.86, metalness: 0.25 }),
  };
}

/**
 * Watertight extruded 2D XZ polygon lifted vertically along +Y (0..height),
 * guaranteed outward-pointing flat-shaded normals for welded cylindrical/ovoid turrets.
 */
function createVerticalPrismGeo(polyXZ, height) {
  const n = polyXZ.length;
  // Ensure counter-clockwise winding in XZ when viewed from +Y (signed area > 0 for x_i*z_{i+1} - x_{i+1}*z_i < 0)
  // Compute signed area in (x, z)
  let area2 = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area2 += polyXZ[i][0] * polyXZ[j][1] - polyXZ[j][0] * polyXZ[i][1];
  }
  // For outward normals in right-handed (X, Y, Z), walking i->i+1 with edge d=(dx,0,dz)
  // and up=(0,1,0): d x up = (-dz, 0, dx) points outward when area2 > 0 (CW in +X,+Z = CCW from +Y!).
  const pts = area2 > 0 ? polyXZ : [...polyXZ].reverse();

  const positions = [];
  const pushTri = (a, b, c) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };

  let cx = 0;
  let cz = 0;
  for (let i = 0; i < n; i++) {
    cx += pts[i][0];
    cz += pts[i][1];
  }
  cx /= n;
  cz /= n;

  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    const b0 = [pts[i][0], 0, pts[i][1]];
    const b1 = [pts[next][0], 0, pts[next][1]];
    const t0 = [pts[i][0], height, pts[i][1]];
    const t1 = [pts[next][0], height, pts[next][1]];

    // Side quad: verify outward normal using centroid
    const midX = (b0[0] + b1[0]) * 0.5 - cx;
    const midZ = (b0[2] + b1[2]) * 0.5 - cz;
    const e1x = b1[0] - b0[0];
    const e1z = b1[2] - b0[2];
    // (b1 - b0) x (t0 - b0) = (e1x, 0, e1z) x (0, h, 0) = (-e1z*h, 0, e1x*h)
    const dotOut = -e1z * midX + e1x * midZ;
    if (dotOut >= 0) {
      pushTri(b0, b1, t1);
      pushTri(b0, t1, t0);
    } else {
      pushTri(b0, t1, b1);
      pushTri(b0, t0, t1);
    }

    // Top cap (+Y outward)
    const tc = [cx, height, cz];
    const topCrossY = (t0[2] - tc[2]) * (t1[0] - tc[0]) - (t0[0] - tc[0]) * (t1[2] - tc[2]);
    if (topCrossY >= 0) {
      pushTri(tc, t0, t1);
    } else {
      pushTri(tc, t1, t0);
    }

    // Bottom cap (-Y outward)
    const bc = [cx, 0, cz];
    const botCrossY = (b0[2] - bc[2]) * (b1[0] - bc[0]) - (b0[0] - bc[0]) * (b1[2] - bc[2]);
    if (botCrossY <= 0) {
      pushTri(bc, b0, b1);
    } else {
      pushTri(bc, b1, b0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Triangular welded steel KV-style fender gusset bracket.
 */
function createTriangularGussetGeo(width, height, thickness = 0.05) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(width, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Classic WWII Soviet round headlamp with top armored hood & warm glowing lens.
 */
function addSovietHeadlamp(parent, x, y, z, bodyMat, steelMat, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);

  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.11), steelMat);
  bracket.position.set(0, -0.08, -0.025);
  g.add(bracket);

  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.13, 0.2, 12), bodyMat);
  housing.rotation.x = Math.PI / 2;
  housing.castShadow = true;
  g.add(housing);

  const hood = new THREE.Mesh(
    new THREE.CylinderGeometry(0.132, 0.132, 0.12, 12, 1, true, -Math.PI * 0.5, Math.PI),
    bodyMat
  );
  hood.rotation.x = Math.PI / 2;
  hood.position.z = 0.095;
  g.add(hood);

  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.098, 12),
    new THREE.MeshBasicMaterial({ color: 0xfff4c2 })
  );
  lens.position.z = 0.104;
  g.add(lens);

  parent.add(g);
  return g;
}

/**
 * Compact Soviet armored ball-mounted 7.62 mm DT machine gun (front or rear facing).
 */
function addBallDtMg(parent, x, y, z, yawRad, bodyMat, steelMat, darkMat, barrelLen = 0.34) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = yawRad;

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.07, 12), bodyMat);
  collar.rotation.x = Math.PI / 2;
  g.add(collar);

  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), steelMat);
  ball.position.z = 0.03;
  g.add(ball);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, barrelLen, 8), steelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = 0.04 + barrelLen * 0.5;
  barrel.castShadow = true;
  g.add(barrel);

  const tip = new THREE.Mesh(new THREE.CircleGeometry(0.016, 8), darkMat);
  tip.position.z = 0.042 + barrelLen;
  g.add(tip);

  parent.add(g);
  return g;
}

/**
 * Circular Soviet turret hatch (open with dark well & flipped lid, or closed with handle).
 */
function addRoundHatch(parent, x, y, z, radius, bodyMat, rimMat, darkMat, { open = false, lidDir = 'back', h = 0.055 } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.06, h, 18), rimMat);
  collar.position.y = h * 0.5;
  collar.castShadow = true;
  g.add(collar);

  if (open) {
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.82, radius * 0.82, h + 0.018, 16), darkMat);
    hole.position.y = h * 0.5;
    g.add(hole);

    const lid = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.88, radius * 0.88, 0.046, 16), bodyMat);
    if (lidDir === 'front') {
      lid.position.set(0, h + radius * 0.78, radius * 0.94);
      lid.rotation.x = 1.2;
    } else {
      lid.position.set(0, h + radius * 0.78, -radius * 0.94);
      lid.rotation.x = -1.2;
    }
    lid.castShadow = true;
    g.add(lid);
  } else {
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.86, radius * 0.94, 0.046, 16), bodyMat);
    dome.position.y = h + 0.02;
    dome.castShadow = true;
    g.add(dome);

    const handle = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.52, 0.028, 0.032), rimMat);
    handle.position.set(0, h + 0.055, 0);
    g.add(handle);
  }

  parent.add(g);
  return g;
}

/**
 * Helper: Builds a T-35 45 mm 20-K secondary cylindrical turret (BT-5/T-26 style).
 * Facing local +Z (rotated Math.PI for the rear-left turret!).
 */
function buildT35Secondary45mmTurret(mats) {
  const { oliveMain, oliveDark, oliveLight, steelMat, darkMat, boreMat } = mats;
  const g = new THREE.Group();

  // Turret ring collar
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.53, 0.06, 20), oliveDark);
  ring.position.y = 0.03;
  g.add(ring);

  // Cylindrical drum + subtle oval rear overhang (matching Kubinka T-35 & 4-view blueprint)
  const pts = [];
  const segs = 28;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    const rx = 0.49;
    const rz = cosA >= 0 ? 0.5 : 0.62; // slight rear bustle
    pts.push([sinA * rx, cosA * rz]);
  }
  const bodyH = 0.62;
  const body = new THREE.Mesh(createVerticalPrismGeo(pts, bodyH), oliveMain);
  body.position.y = 0.05;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Riveted roof rim cap + top hatch + periscope dome
  const roof = new THREE.Mesh(createVerticalPrismGeo(pts.map(([x, z]) => [x * 0.94, z * 0.94]), 0.04), oliveLight);
  roof.position.y = 0.05 + bodyH;
  g.add(roof);

  addRoundHatch(g, 0, 0.71, -0.08, 0.22, oliveMain, oliveDark, darkMat, { open: false, h: 0.04 });

  const periscope = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.11, 10), oliveDark);
  periscope.position.set(0.16, 0.76, 0.24);
  g.add(periscope);

  // Vision slits on turret flanks
  for (const side of [-1, 1]) {
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.14), darkMat);
    slit.position.set(side * 0.495, 0.42, 0.08);
    g.add(slit);
  }

  // Flat-faced bolted front 45 mm mantlet housing (matches Kubinka photo step_20_shot_1!)
  const mantletHousing = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.26), oliveLight);
  mantletHousing.position.set(0, 0.37, 0.48);
  mantletHousing.castShadow = true;
  g.add(mantletHousing);

  const mantletShield = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.32, 14), oliveDark);
  mantletShield.rotation.z = Math.PI / 2;
  mantletShield.position.set(0, 0.37, 0.6);
  mantletShield.castShadow = true;
  g.add(mantletShield);

  // Coaxial DT MG mounted to gun's right (-X) inside the bolted mantlet plate
  const coax = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.22, 8), steelMat);
  coax.rotation.x = Math.PI / 2;
  coax.position.set(-0.18, 0.37, 0.66);
  g.add(coax);

  // Stepped 45 mm 20-K L/46 gun barrel (exposed ~1.12 u ahead of mantlet, hollow dark bore!)
  const recoilJacket = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.074, 0.3, 12), oliveMain);
  recoilJacket.rotation.x = Math.PI / 2;
  recoilJacket.position.set(0, 0.37, 0.72);
  recoilJacket.castShadow = true;
  g.add(recoilJacket);

  const barrelRear = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.052, 0.48, 12), oliveMain);
  barrelRear.rotation.x = Math.PI / 2;
  barrelRear.position.set(0, 0.37, 1.06);
  barrelRear.castShadow = true;
  g.add(barrelRear);

  const barrelFront = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.56, 12), oliveMain);
  barrelFront.rotation.x = Math.PI / 2;
  barrelFront.position.set(0, 0.37, 1.54);
  barrelFront.castShadow = true;
  g.add(barrelFront);

  const muzzleCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.036, 0.055, 12), steelMat);
  muzzleCrown.rotation.x = Math.PI / 2;
  muzzleCrown.position.set(0, 0.37, 1.81);
  g.add(muzzleCrown);

  const bore = new THREE.Mesh(new THREE.CircleGeometry(0.025, 10), boreMat);
  bore.position.set(0, 0.37, 1.84);
  g.add(bore);

  return g;
}

/**
 * Helper: Builds a T-35 single-seat DT machine-gun mini-turret.
 * Facing local +Z (rotated Math.PI for the rear-right MG turret!).
 */
function buildT35MgMiniTurret(mats) {
  const { oliveMain, oliveDark, oliveLight, steelMat, darkMat } = mats;
  const g = new THREE.Group();

  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.42, 0.05, 18), oliveDark);
  ring.position.y = 0.025;
  g.add(ring);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.58, 20), oliveMain);
  body.position.y = 0.34;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.04, 20), oliveLight);
  roof.position.y = 0.65;
  g.add(roof);

  // Small rectangular/round roof hatch
  addRoundHatch(g, 0, 0.67, -0.04, 0.18, oliveMain, oliveDark, darkMat, { open: false, h: 0.035 });

  // Signature protruding square bolted front MG plate (verified in Kubinka dead-on front photo!)
  const frontBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.24), oliveMain);
  frontBox.position.set(0, 0.34, 0.32);
  frontBox.castShadow = true;
  g.add(frontBox);

  const frontFrame = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.04), oliveDark);
  frontFrame.position.set(0, 0.34, 0.435);
  g.add(frontFrame);

  // Ball-mounted 7.62 mm DT machine gun
  addBallDtMg(g, 0, 0.34, 0.45, 0, oliveDark, steelMat, darkMat, 0.36);

  return g;
}

// ============================================================================
// 1. T-35 HEAVY LANDSHIP (5-TURRET, MODEL 1935–38 · KUBINKA SPECIMEN)
//    Real: 9.72 m L x 3.20 m W x 3.43 m H (1.40 m/u KV-2 anchor!)
//    Game: 6.90 u L x 3.28 u W x 3.16 u antenna / 2.98 u turret roof (+ Tiger!)
//    5-Turret Diagonal Layout (verified vs 4-view blueprint & Kubinka photos):
//      - Center (raised): 76.2 mm KT-28 main turret + clothesline radio antenna
//      - Front-RIGHT (-X): 45 mm 20-K turret  | Front-LEFT (+X): DT MG turret
//      - Rear-LEFT (+X):   45 mm 20-K turret  | Rear-RIGHT (-X): DT MG turret
// ============================================================================
export function buildT35Model(e) {
  // 1941 67th Tank Regiment solid dark pre-war 3B protective green + white turret air-ID triangles
  const mats = makeSuperHeavyPalette(e, 'prewar_3b');
  const { oliveMain, oliveDark, oliveLight, steelMat, trackMat, cleatMat, darkMat, boreMat, rustMat } = mats;

  // -------------------------------------------------------------------------
  // 1) MASSIVE LANDSHIP TRACK RUN (L = 6.90 u: z = -3.45 .. +3.45, W = 3.28 u)
  //    8 paired road wheels (4 paired bogie trucks) peeking under bolted side skirts!
  // -------------------------------------------------------------------------
  const halfL = 3.42;
  const trackX = 1.32;
  const trackW = 0.46;
  const trackTopY = 1.06;

  const trackProfile = [
    [-2.58, 0.04],
    [2.58, 0.04],
    [halfL, 0.66],
    [3.24, trackTopY],
    [-3.24, trackTopY],
    [-halfL, 0.66],
  ];
  const trackGeo = createSideExtrudeGeo(trackProfile, trackW);

  // Full-length Kubinka bolted armored side skirt profile (straight bottom exposing 8 road wheels,
  // clean angled front & rear tapers matching 4-view blueprint & Verkhnyaya Pyshma photo!)
  const skirtProfile = [
    [-2.54, 0.41],
    [2.54, 0.41],
    [3.18, 0.65],
    [3.18, 0.9],
    [-3.18, 0.9],
    [-3.18, 0.65],
  ];
  const skirtGeo = createSideExtrudeGeo(skirtProfile, 0.065);
  const wheelRimMat = makeStyledMaterial(0x56663f, { roughness: 0.62, metalness: 0.28 });

  for (const side of [-1, 1]) {
    const sx = side * trackX;

    // Main track belt
    const belt = new THREE.Mesh(trackGeo, trackMat);
    belt.position.x = sx;
    belt.castShadow = true;
    belt.receiveShadow = true;
    e.root.add(belt);

    // Ribbed top track cleats (clearly visible in the open slot above the side skirt!)
    for (let cz = -3.05; cz <= 3.05; cz += 0.32) {
      const cleat = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.03, 0.045, 0.11), cleatMat);
      cleat.position.set(sx, trackTopY + 0.02, cz);
      e.root.add(cleat);
    }

    // 8 paired road wheels (4 leaf-sprung two-wheel bogies, bottom halves visible below skirt!)
    const wheelZPositions = [-2.36, -1.72, -1.04, -0.4, 0.4, 1.04, 1.72, 2.36];
    const wheelR = 0.245;
    for (let w = 0; w < wheelZPositions.length; w++) {
      const wz = wheelZPositions[w];
      const wGroup = new THREE.Group();
      wGroup.position.set(sx + side * 0.02, wheelR + 0.05, wz);

      const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, trackW + 0.02, 14), trackMat);
      tire.rotation.z = Math.PI / 2;
      wGroup.add(tire);

      const rim = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.74, wheelR * 0.74, trackW + 0.06, 12), wheelRimMat);
      rim.rotation.z = Math.PI / 2;
      wGroup.add(rim);

      const hub = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.09, 0.08, 0.22), steelMat);
      wGroup.add(hub);

      e.root.add(wGroup);
      e.wheels.push(wGroup);
    }

    // 4 paired bogie suspension beams peeking between wheel pairs under the skirt edge
    for (const bz of [-2.04, -0.72, 0.72, 2.04]) {
      const bogieArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.64), wheelRimMat);
      bogieArm.position.set(sx + side * 0.21, 0.35, bz);
      e.root.add(bogieArm);
    }

    // Front idler & rear drive sprocket
    for (const [ez, r] of [[3.04, 0.32], [-3.04, 0.34]]) {
      const spGroup = new THREE.Group();
      spGroup.position.set(sx, 0.68, ez);
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(r, r, trackW + 0.05, 14), steelMat);
      sp.rotation.z = Math.PI / 2;
      spGroup.add(sp);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.52, r * 0.52, trackW + 0.09, 10), oliveDark);
      hub.rotation.z = Math.PI / 2;
      spGroup.add(hub);
      e.root.add(spGroup);
      e.wheels.push(spGroup);
    }

    // 6 small upper return rollers visible through the gap between skirt and catwalk fender
    for (let r = 0; r < 6; r++) {
      const rz = -2.25 + r * 0.9;
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, trackW + 0.04, 10), oliveDark);
      roller.rotation.z = Math.PI / 2;
      roller.position.set(sx, 0.95, rz);
      e.root.add(roller);
    }

    // Iconic full-length bolted 10 mm armored side skirt (x = ±1.59)
    const skirtX = side * 1.59;
    const skirt = new THREE.Mesh(skirtGeo, oliveMain);
    skirt.position.x = skirtX;
    skirt.castShadow = true;
    skirt.receiveShadow = true;
    e.root.add(skirt);

    // Top horizontal bolted flange strip + 5 vertical panel-seam batten strips along the skirt!
    const topFlange = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.042, 6.32), oliveDark);
    topFlange.position.set(skirtX, 0.89, 0);
    e.root.add(topFlange);

    for (const sz of [-2.38, -1.2, 0, 1.2, 2.38]) {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.47, 0.055), oliveDark);
      seam.position.set(skirtX, 0.655, sz);
      e.root.add(seam);
      for (const ry of [0.49, 0.65, 0.81]) {
        const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 5), oliveLight);
        rivet.position.set(skirtX + side * 0.042, ry, sz);
        e.root.add(rivet);
      }
    }

    // Painted Soviet Red Star centered on the armored side skirt (Kubinka / UMMC!)
    addSovietRedStar(e.root, skirtX + side * 0.04, 0.64, 0.0, 0.36, side > 0 ? 'right' : 'left');

    // Long slim top mudguard / catwalk fender spanning above the open track slot
    const fender = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.065, 6.66), oliveLight);
    fender.position.set(sx + side * 0.02, 1.15, 0);
    fender.castShadow = true;
    fender.receiveShadow = true;
    e.root.add(fender);

    // Curved/angled front & rear mudguard tips
    const frontMud = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.06, 0.44), oliveDark);
    frontMud.position.set(sx + side * 0.02, 1.05, 3.44);
    frontMud.rotation.x = 0.5;
    e.root.add(frontMud);

    const rearMud = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.06, 0.46), oliveDark);
    rearMud.position.set(sx + side * 0.02, 1.05, -3.44);
    rearMud.rotation.x = -0.48;
    e.root.add(rearMud);

    // Signature Kubinka T-35 vertical fender stanchion posts along the outer skirt rim!
    for (const pz of [-2.8, -1.9, -0.95, 0.0, 0.95, 1.9, 2.8]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.28, 0.04), oliveDark);
      post.position.set(skirtX + side * 0.015, 1.02, pz);
      e.root.add(post);
    }

    // Inner track wall fender apron rising along the open nose trough (visible in Kubinka dead-on front!)
    const noseApron = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 1.18), oliveMain);
    noseApron.position.set(side * 1.05, 0.98, 2.74);
    e.root.add(noseApron);
  }

  // -------------------------------------------------------------------------
  // 2) LONG ARMORED LANDSHIP HULL (width = 2.16 -> ±1.08 flush to inner tracks!)
  //    Sloped open front glacis deck + flat main turret deck + rear engine deck
  // -------------------------------------------------------------------------
  const hullProfile = [
    [-2.78, 0.36],
    [2.76, 0.36],
    [3.24, 0.66], // Lower nose prow
    [3.16, 0.86], // Front glacis lip
    [2.26, 1.18], // Sloped front glacis rising cleanly to main deck
    [-2.24, 1.18], // Long flat main deck supporting the 4 sub-turrets + central pedestal
    [-3.14, 1.08], // Gently sloping rear engine deck
    [-3.36, 0.82],
    [-3.22, 0.56],
  ];
  const hullMesh = new THREE.Mesh(createSideExtrudeGeo(hullProfile, 2.16), oliveMain);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  e.root.add(hullMesh);

  // Heavy front glacis crossbar beam + twin front & rear tow hooks (exact Kubinka dead-on front!)
  const prowBeam = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.14, 0.16), oliveLight);
  prowBeam.position.set(0, 0.78, 3.16);
  e.root.add(prowBeam);
  addTowHooks(e.root, 0.76, 0.64, 3.24, steelMat);
  addTowHooks(e.root, 0.76, 0.66, -3.32, steelMat);

  // Signature Kubinka T-35 TWIN ROUND DOMED FRONT HEADLAMP HOUSINGS side-by-side on center glacis!
  for (const hx of [-0.24, 0.24]) {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.145, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      oliveLight
    );
    dome.scale.set(0.96, 1.08, 1.18);
    dome.position.set(hx, 0.94, 2.74);
    dome.castShadow = true;
    e.root.add(dome);

    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.088, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff4c2 })
    );
    lens.position.set(hx, 1.0, 2.91);
    e.root.add(lens);
  }

  // Driver's rectangular hinged armored visor hatch on front-LEFT (+X) glacis slope!
  const glacisRotX = Math.atan2(0.32, 0.9);
  const driverPlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.44), oliveDark);
  driverPlate.position.set(0.62, 1.08, 2.48);
  driverPlate.rotation.x = glacisRotX;
  e.root.add(driverPlate);

  const driverSlit = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.05), darkMat);
  driverSlit.position.set(0.62, 1.12, 2.62);
  e.root.add(driverSlit);

  // -------------------------------------------------------------------------
  // 3) CENTRAL RAISED ARMORED PEDESTAL SUPERSTRUCTURE (elevating Main Turret!)
  //    Spanning z = -0.86 .. +0.98, y = 1.18 .. 1.84 (exact Kubinka low-step ratio!)
  // -------------------------------------------------------------------------
  const pedBot = [
    [-0.9, -0.86],
    [0.9, -0.86],
    [1.02, -0.44],
    [1.02, 0.56],
    [0.9, 0.98],
    [-0.9, 0.98],
    [-1.02, 0.56],
    [-1.02, -0.44],
  ];
  const pedTop = pedBot.map(([x, z]) => [x * 0.96, z * 0.96]);
  const pedestal = new THREE.Mesh(createLoftedArmorGeo(pedBot, pedTop, 0.66), oliveDark);
  pedestal.position.y = 1.18;
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  e.root.add(pedestal);

  // Side armored crew access doors & vision ports on central superstructure flanks
  for (const side of [-1, 1]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.42), oliveMain);
    door.position.set(side * 1.01, 1.49, 0.14);
    e.root.add(door);

    const port = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.055, 0.18), darkMat);
    port.position.set(side * 1.03, 1.6, 0.14);
    e.root.add(port);
  }

  // -------------------------------------------------------------------------
  // 4) REAR ENGINE DECK (z = -2.05 .. -3.22): Hatch, Louvered Radiator Grate,
  //    Tubular Fender Guard Rails, & Transverse Cylindrical Exhaust Muffler!
  // -------------------------------------------------------------------------
  // Central square raised engine service hatch behind rear turrets
  const engHatch = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.075, 0.62), oliveDark);
  engHatch.position.set(0, 1.2, -2.26);
  engHatch.castShadow = true;
  e.root.add(engHatch);

  const engHatchInner = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.04, 0.46), oliveLight);
  engHatchInner.position.set(0, 1.24, -2.26);
  e.root.add(engHatchInner);

  // Broad slatted/louvered rear radiator grille across the rear deck (step_161_shot_1 top view!)
  addEngineDeckGrilles(e.root, 1.14, -2.84, 0.44, 0.78, 0.54, oliveDark);

  // Tubular protective guard rails along both rear fenders (visible in Kubinka rear photo step_57_shot_6!)
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.05, 8), oliveLight);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(side * 1.28, 1.29, -2.62);
    e.root.add(rail);
    for (const rz of [-2.18, -2.62, -3.06]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 6), oliveDark);
      leg.position.set(side * 1.28, 1.22, rz);
      e.root.add(leg);
    }
  }

  // Twin horizontal cylindrical exhaust mufflers mounted side-by-side across lower rear transom!
  for (const ex of [-0.46, 0.46]) {
    const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.72, 12), rustMat);
    muffler.rotation.z = Math.PI / 2;
    muffler.position.set(ex, 0.94, -3.28);
    muffler.castShadow = true;
    e.root.add(muffler);

    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.07, 10), steelMat);
    strap.rotation.z = Math.PI / 2;
    strap.position.set(ex, 0.94, -3.28);
    e.root.add(strap);
  }

  // -------------------------------------------------------------------------
  // 5) FOUR ICONIC SECONDARY & MG SUB-TURRETS (EXACT DIAGONAL CHIRALITY!)
  //    Verified vs 4-view blueprint & Kubinka Dead-On Front photo:
  //      - Front-RIGHT (-X): 45 mm 20-K Gun Turret (facing +Z)
  //      - Front-LEFT  (+X): DT Machine-Gun Mini-Turret (facing +Z)
  //      - Rear-LEFT   (+X): 45 mm 20-K Gun Turret (facing -Z)
  //      - Rear-RIGHT  (-X): DT Machine-Gun Mini-Turret (facing -Z)
  // -------------------------------------------------------------------------
  const frontRight45 = buildT35Secondary45mmTurret(mats);
  frontRight45.position.set(-0.46, 1.18, 1.72);
  e.root.add(frontRight45);

  const frontLeftMg = buildT35MgMiniTurret(mats);
  frontLeftMg.position.set(0.56, 1.18, 1.32);
  e.root.add(frontLeftMg);

  const rearLeft45 = buildT35Secondary45mmTurret(mats);
  rearLeft45.position.set(0.46, 1.18, -1.52);
  rearLeft45.rotation.y = Math.PI;
  e.root.add(rearLeft45);

  const rearRightMg = buildT35MgMiniTurret(mats);
  rearRightMg.position.set(-0.56, 1.18, -1.14);
  rearRightMg.rotation.y = Math.PI;
  e.root.add(rearRightMg);

  // -------------------------------------------------------------------------
  // 6) ELEVATED CENTRAL MAIN TURRET (e.turret) — 76.2 mm KT-28 + HANDRAIL ANTENNA
  //    Seated atop raised central pedestal at (0, 1.84, +0.06) -> Broad Kubinka drum!
  // -------------------------------------------------------------------------
  e.turret.position.set(0, 1.84, 0.06);
  e.root.add(e.turret);

  const mainRing = new THREE.Mesh(new THREE.CylinderGeometry(0.91, 0.96, 0.075, 28), oliveDark);
  mainRing.position.y = 0.038;
  e.turret.add(mainRing);

  // Broad cylindrical-ovoid main turret planform (exact Kubinka horseshoe/ovoid silhouette!)
  const evalMainWall = (a) => {
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    const rearTaper = cosA < 0 ? 1.0 - 0.13 * (-cosA) : 1.0;
    const rx = 0.94 * rearTaper;
    const rz = cosA >= 0 ? 0.9 : 1.18; // Broad front drum + extended rounded rear bustle
    return [sinA * rx, cosA * rz];
  };
  const mainPoly = [];
  const mainSegs = 36;
  for (let i = 0; i < mainSegs; i++) {
    mainPoly.push(evalMainWall((i / mainSegs) * Math.PI * 2));
  }
  const mainH = 0.8;
  const mainTurretBody = new THREE.Mesh(createVerticalPrismGeo(mainPoly, mainH), oliveMain);
  mainTurretBody.position.y = 0.065;
  mainTurretBody.castShadow = true;
  mainTurretBody.receiveShadow = true;
  e.turret.add(mainTurretBody);

  // Beveled welded roof plate (top at y_local = 0.91 -> y_world = 2.75 u, antenna 2.86 u)
  const mainRoof = new THREE.Mesh(
    createVerticalPrismGeo(mainPoly.map(([x, z]) => [x * 0.94, z * 0.94]), 0.045),
    oliveLight
  );
  mainRoof.position.y = 0.065 + mainH;
  e.turret.add(mainRoof);

  // Helper: curved decal ribbon hugging the exact ovoid main turret wall (zero floating edges!)
  const addCurvedTurretDecal = (aCenter, dA, yCenter, h, mat, segs = 8) => {
    const pos = [];
    const uvs = [];
    const idx = [];
    const off = 0.014;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const a = aCenter - dA + u * (dA * 2);
      const [px, pz] = evalMainWall(a);
      const [p0x, p0z] = evalMainWall(a - 0.02);
      const [p1x, p1z] = evalMainWall(a + 0.02);
      let nx = p1z - p0z;
      let nz = -(p1x - p0x);
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl;
      nz /= nl;
      if (nx * px + nz * pz < 0) {
        nx = -nx;
        nz = -nz;
      }
      const ox = px + nx * off;
      const oz = pz + nz * off;
      pos.push(ox, yCenter - h * 0.5, oz);
      uvs.push(u, 0);
      pos.push(ox, yCenter + h * 0.5, oz);
      uvs.push(u, 1);
    }
    for (let i = 0; i < segs; i++) {
      const b0 = i * 2;
      const t0 = b0 + 1;
      const b1 = b0 + 2;
      const t1 = b0 + 3;
      idx.push(b0, b1, t1, b0, t1, t0);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    e.turret.add(mesh);
    return mesh;
  };

  const starDecalMat = new THREE.MeshBasicMaterial({
    map: getSovietRedStarTexture(),
    transparent: true,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    depthWrite: false,
  });
  const triDecalMat = createSovietWhiteMarkingMat('triangle');

  // Flush curved Red Stars + authentic 1941 67th Tank Regiment white air-recognition triangles
  for (const side of [-1, 1]) {
    addCurvedTurretDecal(side * 1.32, 0.19, 0.47, 0.34, starDecalMat, 8);
    addCurvedTurretDecal(side * 1.92, 0.21, 0.52, 0.27, triDecalMat, 8);
    // Side vision ports seated flush on the curved forward wall
    const slitA = side * 0.96;
    const [sx, sz] = evalMainWall(slitA);
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.055, 0.2), darkMat);
    slit.position.set(sx, 0.6, sz);
    slit.rotation.y = side * (Math.PI / 2 - 0.96);
    e.turret.add(slit);
  }

  // Front-RIGHT (-X) ball-mounted DT MG on main turret front cheek (exact Kubinka photo!)
  addBallDtMg(e.turret, -0.5, 0.48, 0.78, -0.34, oliveDark, steelMat, darkMat, 0.32);

  // Rear ball-mounted DT MG in the rear bustle
  addBallDtMg(e.turret, 0.0, 0.48, -1.18, Math.PI, oliveDark, steelMat, darkMat, 0.32);

  // ICONIC T-35 "CLOTHESLINE" HANDRAIL RADIO ANTENNA RINGING THE UPPER MAIN TURRET!
  // Open gap over the front 76.2 mm mantlet, held on 6 authentic splayed V-strut brackets!
  const antPts = [];
  const antSteps = 28;
  const startAngle = 0.42;
  const endAngle = Math.PI * 2 - 0.42;
  for (let i = 0; i <= antSteps; i++) {
    const a = startAngle + (i / antSteps) * (endAngle - startAngle);
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    const rearTaper = cosA < 0 ? 1.0 - 0.12 * (-cosA) : 1.0;
    const rx = 1.22 * rearTaper;
    const rz = cosA >= 0 ? 1.14 : 1.44;
    antPts.push(new THREE.Vector3(sinA * rx, 0.98, cosA * rz));
  }
  const antCurve = new THREE.CatmullRomCurve3(antPts, false);
  const antLoop = new THREE.Mesh(new THREE.TubeGeometry(antCurve, 44, 0.024, 8, false), steelMat);
  antLoop.castShadow = true;
  e.turret.add(antLoop);

  // 6 Authentic splayed V-strut tubular brackets connecting turret wall to the handrail antenna loop
  const strutAngles = [0.56, 1.48, 2.46, Math.PI * 2 - 2.46, Math.PI * 2 - 1.48, Math.PI * 2 - 0.56];
  for (const a of strutAngles) {
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);
    const rearTaperW = cosA < 0 ? 1.0 - 0.13 * (-cosA) : 1.0;
    const pBase = new THREE.Vector3(
      sinA * (0.93 * rearTaperW),
      0.44,
      cosA * (cosA >= 0 ? 0.89 : 1.16)
    );
    const pTopMid = new THREE.Vector3(
      sinA * (1.22 * (cosA < 0 ? 1.0 - 0.12 * (-cosA) : 1.0)),
      0.98,
      cosA * (cosA >= 0 ? 1.14 : 1.44)
    );
    for (const dAng of [-0.08, 0.08]) {
      const aa = a + dAng;
      const sA = Math.sin(aa);
      const cA = Math.cos(aa);
      const rTA = cA < 0 ? 1.0 - 0.12 * (-cA) : 1.0;
      const pTop = new THREE.Vector3(sA * (1.22 * rTA), 0.98, cA * (cA >= 0 ? 1.14 : 1.44));
      const dir = new THREE.Vector3().subVectors(pTop, pBase);
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.017, dir.length(), 6), steelMat);
      strut.position.copy(pBase).addScaledVector(dir, 0.5);
      strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      e.turret.add(strut);
    }
    // Short upper horizontal standoff tie to turret rim
    const pWallTop = new THREE.Vector3(
      sinA * (0.92 * rearTaperW),
      0.86,
      cosA * (cosA >= 0 ? 0.88 : 1.15)
    );
    const tieDir = new THREE.Vector3().subVectors(pTopMid, pWallTop);
    const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, tieDir.length(), 6), steelMat);
    tie.position.copy(pWallTop).addScaledVector(tieDir, 0.5);
    tie.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tieDir.clone().normalize());
    e.turret.add(tie);
  }

  // Open commander's circular hatch (rear-center) + forward periscope
  addRoundHatch(e.turret, 0.0, 0.91, -0.22, 0.34, oliveMain, oliveDark, darkMat, {
    open: true,
    lidDir: 'back',
    h: 0.06,
  });

  const mainPeri = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.072, 0.14, 10), oliveDark);
  mainPeri.position.set(0.34, 0.98, 0.46);
  e.turret.add(mainPeri);

  // -------------------------------------------------------------------------
  // 7) 76.2 mm KT-28 L/16.5 SHORT MAIN GUN (e.barrelGroup + e.muzzle)
  //    Blocky armored mantlet cradle + lower cylindrical recuperator + stout short barrel!
  // -------------------------------------------------------------------------
  const gunY = 0.5;
  const mantletHousing = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.42), oliveDark);
  mantletHousing.position.set(0, gunY, 0.94);
  mantletHousing.castShadow = true;
  e.turret.add(mantletHousing);

  const mantletFace = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.4, 0.3), oliveLight);
  mantletFace.position.set(0, gunY, 1.12);
  mantletFace.castShadow = true;
  e.turret.add(mantletFace);

  // Recoiling 76.2 mm KT-28 barrel group (deeply seated breech so barrelKick never shows gap!)
  e.barrelGroup = new THREE.Group();
  e.barrelGroup.position.set(0, gunY, 1.1);
  e.turret.add(e.barrelGroup);

  // Recessed recoil shank + armored underside recuperator cylinder (signature KT-28 profile!)
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.098, 0.62, 14), oliveDark);
  shank.rotation.x = Math.PI / 2;
  shank.position.z = 0.06;
  e.barrelGroup.add(shank);

  const recuperator = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.066, 0.58, 12), oliveMain);
  recuperator.rotation.x = Math.PI / 2;
  recuperator.position.set(0, -0.095, 0.24);
  recuperator.castShadow = true;
  e.barrelGroup.add(recuperator);

  // Short stout 76.2 mm L/16.5 monoblock barrel (tip at z_local = +0.86 -> world z = +2.02!)
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.72, 16), steelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.025, 0.48);
  barrel.castShadow = true;
  e.barrelGroup.add(barrel);

  const muzzleRing = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.072, 0.055, 14), steelMat);
  muzzleRing.rotation.x = Math.PI / 2;
  muzzleRing.position.set(0, 0.025, 0.83);
  e.barrelGroup.add(muzzleRing);

  const bore = new THREE.Mesh(new THREE.CircleGeometry(0.052, 12), boreMat);
  bore.position.set(0, 0.025, 0.86);
  e.barrelGroup.add(bore);

  e.muzzle.position.set(0, 0.025, 0.88);
  e.barrelGroup.add(e.muzzle);

  // -------------------------------------------------------------------------
  // 8) AMUR TIGER MARSHAL (Guards Peaked Officer Cap) seated proudly in main hatch!
  // -------------------------------------------------------------------------
  const tiger = buildPlushSovietTiger();
  tiger.scale.setScalar(0.88);
  tiger.position.set(0.0, 1.16, -0.22);
  e.turret.add(tiger);
  e.commanderHead = tiger;
}

// ============================================================================
// 2. KV-5 (OBJECT 225 · 100-TON SUPER-HEAVY w/ 107 mm ZiS-6)
//    Real: 8.38 m Hull L (11.10 m w/ gun) x 4.20 m W x ~3.85 m H (1.40 m/u anchor!)
//    Game: 6.00 u Hull L (7.92 u w/ gun) x 3.92 u W x 3.62 u cupola roof (+ Tiger!)
//    Verified vs 4-view SKB-2 blueprint & 1/35 Takom KV-5 walkaround:
//      - 8 road wheels + 4 return rollers + rear drive sprocket + wide fenders
//      - Low-profile stepped hull + raised rear engine deck (3 intakes + 2 round hatches + rear grille)
//      - Front-RIGHT (-X) tall cylindrical "R2-D2" DT MG mini-turret + headlamp
//      - Front-LEFT  (+X) lower conical driver's armored observation cupola w/ vision slits
//      - Tall hexagonal/diamond-cheeked slab turret w/ rear bustle undercut & 4 side ladder rungs
//      - Bulbous rounded cast "pig-snout" mantlet + long plain-muzzle 107 mm ZiS-6 L/42 gun
//      - Rear-LEFT (+X) tall commander's MG mini-cupola + Amur Tiger Marshal!
// ============================================================================
export function buildKv5Model(e) {
  // 1941 Leningrad Kirov Works dark pre-war 3B protective green (consistent with 1941 KV heavies)
  const mats = makeSuperHeavyPalette(e, 'prewar_3b');
  const { oliveMain, oliveDark, oliveLight, steelMat, darkMat, boreMat, rustMat } = mats;

  // -------------------------------------------------------------------------
  // 1) MASSIVE 100-TON RUNNING GEAR: 8 ROAD WHEELS + 4 RETURN ROLLERS + WIDE TRACKS
  //    Outer fender width = 2 * (1.62 + 0.64 * 0.57) = 3.97 u (massive beside KV-2's 3.55 u!)
  // -------------------------------------------------------------------------
  addDetailedTrackRun(e, {
    trackX: 1.6,
    trackW: 0.62,
    length: 5.84,
    trackTopY: 1.04,
    wheelCount: 8,
    wheelR: 0.295,
    returnRollers: 4,
    rearDrive: true,
    fenderColor: mats.fenderColor,
    wheelColor: mats.wheelColor,
  });

  // -------------------------------------------------------------------------
  // 2) LOW-PROFILE STEPPED KV-5 HULL (L = 6.00 u: z = -3.00 .. +3.00, W = 2.58 -> ±1.29)
  //    Front hull roof sits low (y = 1.24) while rear engine bay steps UP (y = 1.48)!
  // -------------------------------------------------------------------------
  const kv5HullProfile = [
    [-2.74, 0.36],
    [2.64, 0.36],
    [3.0, 0.88],  // Heavy lower nose prow
    [2.28, 1.18], // Sloped upper glacis step
    [2.16, 1.24], // Low-profile front & mid hull fighting-compartment roof
    [-1.12, 1.24],
    [-1.18, 1.48], // Authentic stepped-up rear engine bay deck (behind overhanging turret bustle!)
    [-2.86, 1.48],
    [-3.0, 1.02], // Sloped rear transom
  ];
  const hullMesh = new THREE.Mesh(createSideExtrudeGeo(kv5HullProfile, 2.58), oliveMain);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  e.root.add(hullMesh);

  // Heavy front glacis bolt bar + front & rear cast tow shackles
  const noseBar = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.085, 0.12), oliveDark);
  noseBar.position.set(0, 0.88, 2.98);
  e.root.add(noseBar);
  addTowHooks(e.root, 0.84, 0.68, 3.02, steelMat);
  addTowHooks(e.root, 0.84, 0.72, -3.02, steelMat);

  // Iconic KV triangular steel fender support gussets along both sides
  const gussetGeo = createTriangularGussetGeo(0.48, 0.24, 0.055);
  for (const side of [-1, 1]) {
    for (const bz of [-2.4, -1.5, -0.5, 0.6, 1.6, 2.42]) {
      const gusset = new THREE.Mesh(gussetGeo, oliveDark);
      gusset.position.set(side * 1.29, 1.15, bz);
      if (side < 0) gusset.rotation.y = Math.PI;
      e.root.add(gusset);
    }
  }

  // Twin long armored stowage toolboxes along BOTH rear fenders (4 boxes total, matching 4-view blueprint!)
  for (const side of [-1, 1]) {
    for (const bz of [-1.42, -2.38]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.24, 0.84), oliveDark);
      box.position.set(side * 1.56, 1.28, bz);
      box.castShadow = true;
      box.receiveShadow = true;
      e.root.add(box);

      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.86), oliveLight);
      lid.position.set(side * 1.56, 1.41, bz);
      e.root.add(lid);
    }
  }

  // -------------------------------------------------------------------------
  // 3) AUTHENTIC KV-5 RAISED REAR ENGINE DECK (verified vs 4-view & Takom top-rear!)
  //    - 3 raised rectangular armored air-intake boxes (left, center, right)
  //    - Twin angled exhaust pipes behind center box
  //    - 2 round bolted transmission hatches side-by-side
  //    - Full-width transverse louvered rear cooling grille
  // -------------------------------------------------------------------------
  for (const ix of [-0.74, 0.0, 0.74]) {
    const intakeW = ix === 0 ? 0.56 : 0.44;
    const intakeBox = new THREE.Mesh(new THREE.BoxGeometry(intakeW, 0.16, 0.64), oliveLight);
    intakeBox.position.set(ix, 1.56, -1.54);
    intakeBox.castShadow = true;
    e.root.add(intakeBox);

    const louverWell = new THREE.Mesh(new THREE.BoxGeometry(intakeW * 0.76, 0.04, 0.52), darkMat);
    louverWell.position.set(ix, 1.635, -1.54);
    e.root.add(louverWell);

    for (let s = -2; s <= 2; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(intakeW * 0.78, 0.025, 0.04), oliveDark);
      slat.position.set(ix, 1.652, -1.54 + s * 0.1);
      e.root.add(slat);
    }
  }

  // Twin angled exhaust pipes emerging behind the center air-intake box
  for (const ex of [-0.14, 0.14]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.34, 10), rustMat);
    pipe.rotation.x = Math.PI / 2 - 0.18;
    pipe.position.set(ex, 1.54, -1.98);
    e.root.add(pipe);
  }

  // Two large round bolted access hatches side-by-side on the mid-rear engine deck
  for (const side of [-1, 1]) {
    const hx = side * 0.54;
    const hz = -2.26;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.33, 0.055, 20), oliveDark);
    base.position.set(hx, 1.5, hz);
    base.castShadow = true;
    e.root.add(base);

    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.27, 0.04, 20), oliveLight);
    lid.position.set(hx, 1.525, hz);
    e.root.add(lid);

    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.025, 0.03), steelMat);
    handle.position.set(hx, 1.555, hz);
    e.root.add(handle);
  }

  // Full-width transverse louvered rear cooling grille across back edge of engine deck
  const rearGrilleFrame = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.055, 0.3), oliveDark);
  rearGrilleFrame.position.set(0, 1.5, -2.72);
  e.root.add(rearGrilleFrame);

  const rearGrilleRecess = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.04, 0.2), darkMat);
  rearGrilleRecess.position.set(0, 1.515, -2.72);
  e.root.add(rearGrilleRecess);

  for (let gx = -0.95; gx <= 0.96; gx += 0.24) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.046, 0.22), oliveMain);
    rib.position.set(gx, 1.52, -2.72);
    e.root.add(rib);
  }

  // -------------------------------------------------------------------------
  // 4) ICONIC TWIN FRONT HULL MINI-TURRETS (THE SIGNATURE KV-5 VISUAL TELL!)
  //    Verified vs 4-view blueprint & both 3/4 front references:
  //      - Front-RIGHT (-X): TALL CYLINDRICAL "R2-D2" DT MG Mini-Turret + headlamp
  //      - Front-LEFT  (+X): LOWER CONICAL Driver's Armored Observation Cupola
  // -------------------------------------------------------------------------
  // 4A) Front-RIGHT (-X) Tall Cylindrical "R2-D2" Radio-Operator MG Mini-Turret
  const r2d2 = new THREE.Group();
  r2d2.position.set(-0.58, 1.24, 1.88);
  e.root.add(r2d2);

  const r2BaseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.48, 0.07, 22), oliveDark);
  r2BaseRing.position.y = 0.035;
  r2d2.add(r2BaseRing);

  const r2Drum = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.56, 24), oliveMain);
  r2Drum.position.y = 0.34;
  r2Drum.castShadow = true;
  r2Drum.receiveShadow = true;
  r2d2.add(r2Drum);

  const r2CollarBand = new THREE.Mesh(new THREE.CylinderGeometry(0.435, 0.435, 0.045, 24), oliveDark);
  r2CollarBand.position.y = 0.61;
  r2d2.add(r2CollarBand);

  const r2Dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
    oliveLight
  );
  r2Dome.scale.set(1, 0.28, 1);
  r2Dome.position.y = 0.62;
  r2Dome.castShadow = true;
  r2d2.add(r2Dome);

  addRoundHatch(r2d2, 0.0, 0.72, -0.04, 0.21, oliveMain, oliveDark, darkMat, { open: false, h: 0.04 });

  // Armored forward DT MG ball mount + observation slit on R2-D2 drum
  const r2PortBox = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.14), oliveDark);
  r2PortBox.position.set(0, 0.42, 0.39);
  r2d2.add(r2PortBox);
  addBallDtMg(r2d2, 0, 0.42, 0.45, 0, oliveDark, steelMat, darkMat, 0.34);

  // Small Soviet headlamp tucked directly in front-right of R2-D2 + right hull whip antenna!
  addSovietHeadlamp(e.root, -0.94, 1.32, 2.34, oliveDark, steelMat, 0.92);
  addWhipAntenna(e.root, -1.16, 1.24, 2.02, 1.65);

  // 4B) Front-LEFT (+X) Lower Conical Driver's Armored Observation Cupola (NO gun!)
  const driverCupola = new THREE.Group();
  driverCupola.position.set(0.58, 1.24, 1.84);
  e.root.add(driverCupola);

  const dcRing = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.06, 20), oliveDark);
  dcRing.position.y = 0.03;
  driverCupola.add(dcRing);

  const dcCone = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.41, 0.36, 22), oliveMain);
  dcCone.position.y = 0.24;
  dcCone.castShadow = true;
  dcCone.receiveShadow = true;
  driverCupola.add(dcCone);

  const dcCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.3, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
    oliveLight
  );
  dcCap.scale.set(1, 0.26, 1);
  dcCap.position.y = 0.41;
  driverCupola.add(dcCap);

  // 3 dark horizontal armored driver vision slits around the forward arc of the conical cupola
  for (const ang of [-0.55, 0.0, 0.55]) {
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.045, 0.06), darkMat);
    slit.position.set(Math.sin(ang) * 0.35, 0.28, Math.cos(ang) * 0.35);
    slit.rotation.y = ang;
    driverCupola.add(slit);
  }

  // -------------------------------------------------------------------------
  // 5) MASSIVE TALL HEXAGONAL / DIAMOND-CHEEKED KV-5 MAIN TURRET (e.turret)
  //    Seated at (0, 1.24, +0.08) -> Exact historical L:W:H ratio (2.62 x 2.28 x 1.82 -> L:H = 1.44:1)!
  //    Roof at y_world = 3.10 u, Commander MG Cupola top y_world = 3.44 u!
  //    Undercut rear bustle clears the raised y=1.48 rear engine deck across 360°!
  // -------------------------------------------------------------------------
  e.turret.position.set(0, 1.24, 0.08);
  e.root.add(e.turret);

  // Lower armored circular turret ring collar & forward-mid base skirt (clears rear engine step!)
  const turretCollar = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.06, 0.4, 28), oliveDark);
  turretCollar.position.set(0, 0.2, -0.02);
  turretCollar.castShadow = true;
  e.turret.add(turretCollar);

  // Lower forward turret cheek base reaching smoothly down onto the low front deck (y = 0.0 .. 0.40)
  const lowerFrontBot = [
    [-0.95, -0.78],
    [0.95, -0.78],
    [1.13, 0.16],
    [0.69, 1.0],
    [-0.69, 1.0],
    [-1.13, 0.16],
  ];
  const lowerFrontTop = [
    [-0.95, -0.78],
    [0.95, -0.78],
    [1.12, 0.15],
    [0.68, 0.92],
    [-0.68, 0.92],
    [-1.12, 0.15],
  ];
  const lowerFrontBase = new THREE.Mesh(createLoftedArmorGeo(lowerFrontBot, lowerFrontTop, 0.4), oliveMain);
  lowerFrontBase.position.y = 0.0;
  lowerFrontBase.castShadow = true;
  lowerFrontBase.receiveShadow = true;
  e.turret.add(lowerFrontBase);

  // Full-length Hexagonal / Diamond-Cheeked Tall Slab Main Turret Body (y_local = 0.36 .. 1.82)
  // Front face & angled 45° cheeks lean slightly backward (~10°); rear bustle overhangs cleanly above engine deck!
  const upperBot = [
    [-0.82, -1.66], // 0: rear-right bustle
    [0.82, -1.66],  // 1: rear-left bustle
    [1.13, 0.16],   // 2: widest diamond shoulder left (+X)
    [0.69, 0.96],   // 3: front-left cheek corner
    [-0.69, 0.96],  // 4: front-right cheek corner
    [-1.13, 0.16],  // 5: widest diamond shoulder right (-X)
  ];
  const upperTop = [
    [-0.8, -1.64],
    [0.8, -1.64],
    [1.07, 0.12],
    [0.65, 0.72], // Authentic ~10° backward slope on front turret face & cheeks!
    [-0.65, 0.72],
    [-1.07, 0.12],
  ];
  const upperH = 1.46; // Top at y_local = 0.36 + 1.46 = 1.82 -> y_world = 3.06 u!
  const turretBody = new THREE.Mesh(createLoftedArmorGeo(upperBot, upperTop, upperH), oliveMain);
  turretBody.position.y = 0.36;
  turretBody.castShadow = true;
  turretBody.receiveShadow = true;
  e.turret.add(turretBody);

  // Welded beveled roof plate (top y_local = 1.86 -> y_world = 3.10 u)
  const roofPlate = new THREE.Mesh(
    createLoftedArmorGeo(
      upperTop.map(([x, z]) => [x * 0.96, z * 0.96]),
      upperTop.map(([x, z]) => [x * 0.92, z * 0.92]),
      0.045
    ),
    oliveLight
  );
  roofPlate.position.y = 1.815;
  roofPlate.castShadow = true;
  e.turret.add(roofPlate);

  // Side flank details: 4 proud horizontal climbing ladder rungs + vision ports + crisp Red Stars!
  // Compute exact flank slope angle between rear (-1.66, ±0.82) and mid-shoulder (+0.16, ±1.13)
  const sideYaw = Math.atan2(1.13 - 0.82, 0.16 - -1.66);
  for (const side of [-1, 1]) {
    // 4 climbing rungs welded proud on the turret flank right behind the shoulder crease (exact blueprint tell!)
    const rungZ = -0.3;
    const rungT = (rungZ - -1.66) / (0.16 - -1.66);
    for (let r = 0; r < 4; r++) {
      const ry = 0.56 + r * 0.32;
      const vFrac = (ry - 0.36) / upperH;
      const xBot = 0.82 + (1.13 - 0.82) * rungT;
      const xTop = 0.8 + (1.07 - 0.8) * rungT;
      const wallX = xBot + (xTop - xBot) * vFrac;
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.032, 0.28), steelMat);
      rung.position.set(side * (wallX + 0.025), ry, rungZ);
      rung.rotation.y = side * sideYaw;
      e.turret.add(rung);
    }

    // Armored pistol/vision port boss on forward angled cheek
    const cheekPort = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.15, 0.08), oliveDark);
    cheekPort.position.set(side * 0.9, 1.38, 0.46);
    cheekPort.rotation.y = side * 0.56;
    e.turret.add(cheekPort);

    // Crisp Soviet Red Star mounted flush on the broad rear-mid slab flank!
    const starZ = -0.88;
    const tFrac = (starZ - -1.66) / (0.16 - -1.66);
    const starX = (0.81 + (1.1 - 0.81) * tFrac) * side;
    const star = addSovietRedStar(e.turret, starX + side * 0.022, 1.32, starZ, 0.48, side > 0 ? 'right' : 'left');
    star.rotation.y = (side > 0 ? Math.PI / 2 : -Math.PI / 2) + side * sideYaw;
  }

  // Rear turret access hatch & rear ball-mounted DT machine gun on flat vertical rear plate
  const rearDoor = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.66, 0.06), oliveDark);
  rearDoor.position.set(0.32, 1.08, -1.66);
  e.turret.add(rearDoor);
  addBallDtMg(e.turret, -0.36, 1.2, -1.66, Math.PI, oliveDark, steelMat, darkMat, 0.34);

  // -------------------------------------------------------------------------
  // 6) TURRET ROOF CUPOLA, HATCHES & PANORAMIC PERISCOPE MAST (step_24_shot_3!)
  //    - Rear-LEFT (+X): Tall cylindrical Commander's MG Mini-Cupola + Amur Tiger!
  //    - Front-RIGHT (-X) & Rear-RIGHT (-X): Circular loader hatches
  //    - Center-front: Tall vertical armored panoramic periscope spire
  // -------------------------------------------------------------------------
  const cmdCupola = new THREE.Group();
  cmdCupola.position.set(0.42, 1.86, -0.52);
  e.turret.add(cmdCupola);

  const cupDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.39, 0.34, 22), oliveDark);
  cupDrum.position.y = 0.17;
  cupDrum.castShadow = true;
  cmdCupola.add(cupDrum);

  const cupHole = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.36, 18), darkMat);
  cupHole.position.y = 0.17;
  cmdCupola.add(cupHole);

  // Perimeter vision slits + small forward-pointing roof DT MG on commander cupola
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.04, 0.045), darkMat);
    slit.position.set(Math.sin(a) * 0.365, 0.21, Math.cos(a) * 0.365);
    slit.rotation.y = a;
    cmdCupola.add(slit);
  }
  addBallDtMg(cmdCupola, -0.14, 0.19, 0.35, 0, oliveDark, steelMat, darkMat, 0.26);

  // Flipped-back heavy cupola hatch lid
  const cupLid = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.05, 18), oliveLight);
  cupLid.position.set(0, 0.58, -0.34);
  cupLid.rotation.x = -1.24;
  cupLid.castShadow = true;
  cmdCupola.add(cupLid);

  // Front-right & rear-right circular roof hatches
  addRoundHatch(e.turret, -0.44, 1.86, 0.1, 0.24, oliveMain, oliveDark, darkMat, { open: false, h: 0.06 });
  addRoundHatch(e.turret, -0.44, 1.86, -0.88, 0.22, oliveMain, oliveDark, darkMat, { open: false, h: 0.045 });

  // Signature tall vertical panoramic periscope mast near center-front of KV-5 turret roof!
  const mastBase = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.09, 12), oliveDark);
  mastBase.position.set(0.08, 1.9, 0.32);
  e.turret.add(mastBase);
  const mastSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.36, 12), oliveLight);
  mastSpire.position.set(0.08, 2.08, 0.32);
  mastSpire.castShadow = true;
  e.turret.add(mastSpire);

  // -------------------------------------------------------------------------
  // 7) BULBOUS ROUNDED CAST KV-5 MANTLET ("PIG-SNOUT") & LONG 107 mm ZiS-6 GUN
  //    Seated high near turret roof brow (exact step_24_shot_2 & 4-view blueprint!)
  //    Total tank+gun length 7.92 u -> Muzzle tip z_world = +4.92 u (+1.92 u overhang!)
  //    Plain cylindrical stepped muzzle with hollow dark bore (NO muzzle brake!)
  // -------------------------------------------------------------------------
  const gunAxisY = 1.3;

  // Massive tall horizontally-rounded cast KV-5 mantlet ("pig-snout" half-drum!)
  const mantletGroup = new THREE.Group();
  mantletGroup.position.set(0, gunAxisY, 0.82);
  e.turret.add(mantletGroup);

  const mantletCore = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.0, 0.42), oliveDark);
  mantletCore.position.z = 0.08;
  mantletCore.castShadow = true;
  mantletGroup.add(mantletCore);

  // Smooth rounded horizontal cylinder drum forming the signature bulbous KV-5 mantlet nose!
  const mantletDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.88, 24), oliveMain);
  mantletDrum.rotation.z = Math.PI / 2;
  mantletDrum.scale.set(1.0, 1.0, 1.06);
  mantletDrum.position.z = 0.22;
  mantletDrum.castShadow = true;
  mantletDrum.receiveShadow = true;
  mantletGroup.add(mantletDrum);

  // Molded rounded cheek caps & bolted external trunnion lugs on both sides of the cast mantlet
  for (const side of [-1, 1]) {
    const cheekCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
      oliveMain
    );
    cheekCap.rotation.z = -side * (Math.PI / 2);
    cheekCap.scale.set(1.0, 0.22, 1.06);
    cheekCap.position.set(side * 0.44, 0, 0.22);
    mantletGroup.add(cheekCap);

    const lug = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.14), oliveDark);
    lug.position.set(side * 0.54, 0.14, 0.24);
    mantletGroup.add(lug);
  }

  // Central cast armored gun collar housing + gunner's sight port
  const cradleBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.34, 16), oliveDark);
  cradleBoss.rotation.x = Math.PI / 2;
  cradleBoss.position.set(0, 0.02, 0.72);
  cradleBoss.castShadow = true;
  mantletGroup.add(cradleBoss);

  const sightPort = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.08, 10), darkMat);
  sightPort.rotation.x = Math.PI / 2;
  sightPort.position.set(0.24, 0.14, 0.72);
  mantletGroup.add(sightPort);

  // Recoiling 107 mm ZiS-6 L/42 High-Velocity Gun Barrel (NO muzzle brake!)
  // Turret pivot z = +0.08, barrelGroup z = +1.48 -> world pivot z = +1.56
  // Tip at z_local = +3.36 -> world z = +4.92 u (+1.92 u overhang past +3.00 hull nose!)
  e.barrelGroup = new THREE.Group();
  e.barrelGroup.position.set(0, gunAxisY + 0.02, 1.48);
  e.turret.add(e.barrelGroup);

  // Deeply seated recoil sleeve shank (stays well inside cast cradleBoss even at full recoil!)
  const recoilShank = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.138, 0.96, 16), oliveDark);
  recoilShank.rotation.x = Math.PI / 2;
  recoilShank.position.z = 0.02;
  recoilShank.castShadow = true;
  e.barrelGroup.add(recoilShank);

  // Long menacing tapered 107 mm ZiS-6 steel barrel tube
  const mainBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.104, 2.92, 18), oliveMain);
  mainBarrel.rotation.x = Math.PI / 2;
  mainBarrel.position.z = 1.86;
  mainBarrel.castShadow = true;
  e.barrelGroup.add(mainBarrel);

  // Crisp plain cylindrical stepped ZiS-6 muzzle collar (NO muzzle brake!) + deep dark hollow bore
  const muzzleStep = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.078, 0.08, 16), steelMat);
  muzzleStep.rotation.x = Math.PI / 2;
  muzzleStep.position.z = 3.32;
  e.barrelGroup.add(muzzleStep);

  const bore = new THREE.Mesh(new THREE.CircleGeometry(0.056, 14), boreMat);
  bore.position.z = 3.362;
  e.barrelGroup.add(bore);

  e.muzzle.position.set(0, 0, 3.38);
  e.barrelGroup.add(e.muzzle);

  // -------------------------------------------------------------------------
  // 8) AMUR TIGER MARSHAL (Guards Peaked Officer Cap) peeking out of Commander Cupola!
  // -------------------------------------------------------------------------
  const tiger = buildPlushSovietTiger();
  tiger.scale.setScalar(0.88);
  tiger.position.set(0.42, 2.36, -0.52);
  e.turret.add(tiger);
  e.commanderHead = tiger;
}
