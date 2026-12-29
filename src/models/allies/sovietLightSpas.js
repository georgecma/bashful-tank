import * as THREE from 'three';
import { makeStyledMaterial } from '../../engine/scene.js';
import {
  createSideExtrudeGeo,
  addTowHooks,
  addWhipAntenna,
} from '../axis/shared.js';
import { addSovietRedStar, createSovietArmorScheme } from './shared.js';
import { buildPlushSovietOtter } from './sovietCritters.js';

// ============================================================================
// SOVIET OPEN-TOP LIGHT SPG & SPAAG (LENGTHENED T-70 / SU-76M CHASSIS)
//   1. SU-76M (76mm ZiS-3Sh L/42 · Open-Top Rear Casemate)
//   2. ZSU-37 (WWII 1945 · Single 37mm 61-K L/67 Open-Top AA Turret)
//
// SCALE ANCHOR: KV-2 benchmark (6.79 m = 4.85 u -> 1.40 m/u length)
//   Shared Chassis: Real 5.00 m L x 2.73 m W -> 3.57 u L x 2.36 u W
//   Forward = +Z | Up = +Y | Vehicle Left = +X | Vehicle Right = -X
// ============================================================================

function makePalette(e, scheme = 'standard_4bo') {
  const armor = createSovietArmorScheme(e, scheme, { roughness: 0.72, metalness: 0.18 });
  return {
    olive: armor.oliveMain,
    darkOlive: armor.oliveDark,
    lightOlive: armor.oliveLight,
    interior: e._track(makeStyledMaterial(0x525a4c, { roughness: 0.84, metalness: 0.14 })),
    interiorLight: e._track(makeStyledMaterial(0x888f80, { roughness: 0.82, metalness: 0.1 })),
    steel: makeStyledMaterial(0x363b39, { roughness: 0.5, metalness: 0.54 }),
    gunMetal: makeStyledMaterial(0x2e3438, { roughness: 0.42, metalness: 0.68 }),
    trackMat: makeStyledMaterial(0x212224, { roughness: 0.92, metalness: 0.28 }),
    cleatMat: makeStyledMaterial(0x343536, { roughness: 0.88, metalness: 0.36 }),
    darkRecess: makeStyledMaterial(0x1b1e19, { roughness: 0.94, metalness: 0.06 }),
    boreMat: makeStyledMaterial(0x0d0d0d, { roughness: 0.96, metalness: 0.04 }),
    exhaust: makeStyledMaterial(0x543c2c, { roughness: 0.86, metalness: 0.3 }),
    asbestos: makeStyledMaterial(0x8a7d65, { roughness: 0.92, metalness: 0.06 }),
    canvas: makeStyledMaterial(0x6d684f, { roughness: 0.94, metalness: 0.04 }),
    brass: makeStyledMaterial(0xdcb148, { roughness: 0.32, metalness: 0.68 }),
    warhead: makeStyledMaterial(0x394035, { roughness: 0.48, metalness: 0.5 }),
    wood: makeStyledMaterial(0x704d2f, { roughness: 0.9, metalness: 0.05 }),
    tunic: makeStyledMaterial(0x5a633e, { roughness: 0.88, metalness: 0.04 }),
    belt: makeStyledMaterial(0x3d281a, { roughness: 0.78, metalness: 0.08 }),
  };
}

// ----------------------------------------------------------------------------
// OUTWARD-NORMAL SAFE THICK ARMOR PLATE BUILDER (ZERO SEE-THROUGH FACES!)
// ----------------------------------------------------------------------------
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vN = new THREE.Vector3();

function pushOutTri(positions, a, b, c, outHint) {
  _vA.subVectors(b, a);
  _vB.subVectors(c, a);
  _vN.crossVectors(_vA, _vB);
  if (_vN.dot(outHint) >= 0) {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  } else {
    positions.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
  }
}

function pushOutQuad(positions, p0, p1, p2, p3, outHint) {
  pushOutTri(positions, p0, p1, p2, outHint);
  pushOutTri(positions, p0, p2, p3, outHint);
}

/**
 * Builds a solid closed 3D armor plate with real thickness from a 4-point outer quad
 * (ordered clockwise/CCW around the face) and an outward normal hint.
 * Every triangle is verified outward-wound so back-face culling defects are impossible.
 */
function createThickQuadPlateGeo(outerPts, thickness, outHint) {
  const [o0, o1, o2, o3] = outerPts.map((p) =>
    p instanceof THREE.Vector3 ? p.clone() : new THREE.Vector3(p[0], p[1], p[2])
  );
  const hint = outHint instanceof THREE.Vector3 ? outHint.clone() : new THREE.Vector3(outHint[0], outHint[1], outHint[2]);

  const e1 = new THREE.Vector3().subVectors(o1, o0);
  const e2 = new THREE.Vector3().subVectors(o2, o0);
  const nOut = new THREE.Vector3().crossVectors(e1, e2).normalize();
  if (nOut.dot(hint) < 0) nOut.negate();
  const nIn = nOut.clone().negate();

  const offset = nIn.clone().multiplyScalar(thickness);
  const i0 = o0.clone().add(offset);
  const i1 = o1.clone().add(offset);
  const i2 = o2.clone().add(offset);
  const i3 = o3.clone().add(offset);

  const center = new THREE.Vector3()
    .add(o0).add(o1).add(o2).add(o3)
    .add(i0).add(i1).add(i2).add(i3)
    .multiplyScalar(0.125);

  const pos = [];
  // Outer and inner faces
  pushOutQuad(pos, o0, o1, o2, o3, nOut);
  pushOutQuad(pos, i0, i1, i2, i3, nIn);

  // 4 perimeter thickness edges
  const edges = [
    [o0, o1, i1, i0],
    [o1, o2, i2, i1],
    [o2, o3, i3, i2],
    [o3, o0, i0, i3],
  ];
  for (const [a, b, c, d] of edges) {
    const edgeMid = new THREE.Vector3().add(a).add(b).add(c).add(d).multiplyScalar(0.25);
    const edgeOut = edgeMid.sub(center);
    pushOutQuad(pos, a, b, c, d, edgeOut);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a solid closed 3D armor plate from an arbitrary convex 5+ point polygon (e.g. chamfered
 * SU-76M casemate side wall) extruded inward along -outNormal by `thickness`.
 */
function createThickPolyPlateGeo(outerPts, thickness, outHint) {
  const outer = outerPts.map((p) =>
    p instanceof THREE.Vector3 ? p.clone() : new THREE.Vector3(p[0], p[1], p[2])
  );
  const hint = outHint instanceof THREE.Vector3 ? outHint.clone() : new THREE.Vector3(outHint[0], outHint[1], outHint[2]);

  const e1 = new THREE.Vector3().subVectors(outer[1], outer[0]);
  const e2 = new THREE.Vector3().subVectors(outer[2], outer[0]);
  const nOut = new THREE.Vector3().crossVectors(e1, e2).normalize();
  if (nOut.dot(hint) < 0) nOut.negate();
  const nIn = nOut.clone().negate();

  const offset = nIn.clone().multiplyScalar(thickness);
  const inner = outer.map((p) => p.clone().add(offset));

  const center = new THREE.Vector3();
  for (const p of outer) center.add(p);
  for (const p of inner) center.add(p);
  center.multiplyScalar(1 / (outer.length * 2));

  const pos = [];
  for (let i = 1; i < outer.length - 1; i++) {
    pushOutTri(pos, outer[0], outer[i], outer[i + 1], nOut);
    pushOutTri(pos, inner[0], inner[i], inner[i + 1], nIn);
  }
  for (let i = 0; i < outer.length; i++) {
    const next = (i + 1) % outer.length;
    const a = outer[i];
    const b = outer[next];
    const c = inner[next];
    const d = inner[i];
    const edgeMid = new THREE.Vector3().add(a).add(b).add(c).add(d).multiplyScalar(0.25);
    pushOutQuad(pos, a, b, c, d, edgeMid.sub(center));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Places a crisp Soviet Red Star flush onto an arbitrary sloped armor quad defined by
 * [botA, botB, topB, topA] with outward normal hint.
 */
function addRedStarOnSlopedQuad(parent, botA, botB, topB, topA, outHint, size = 0.34, uBias = 0, vBias = 0) {
  const pBA = new THREE.Vector3(...botA);
  const pBB = new THREE.Vector3(...botB);
  const pTB = new THREE.Vector3(...topB);
  const pTA = new THREE.Vector3(...topA);
  const hint = new THREE.Vector3(...outHint);

  const center = new THREE.Vector3().add(pBA).add(pBB).add(pTB).add(pTA).multiplyScalar(0.25);
  const uRaw = new THREE.Vector3().subVectors(pBB, pBA).normalize();
  const vRaw = new THREE.Vector3()
    .addVectors(pTA, pTB)
    .sub(pBA)
    .sub(pBB)
    .multiplyScalar(0.5)
    .normalize();
  const n = new THREE.Vector3().crossVectors(uRaw, vRaw).normalize();
  if (n.dot(hint) < 0) n.negate();

  // Ensure vVec points upward (+Y) and uVec = vVec x n
  const vVec = vRaw.clone().sub(n.clone().multiplyScalar(vRaw.dot(n))).normalize();
  if (vVec.y < 0) vVec.negate();
  const uVec = new THREE.Vector3().crossVectors(vVec, n).normalize();

  const quat = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(uVec, vVec, n)
  );
  const star = addSovietRedStar(parent, 0, 0, 0, size, 'front');
  star.position
    .copy(center)
    .addScaledVector(n, 0.016)
    .addScaledVector(uVec, uBias)
    .addScaledVector(vVec, vBias);
  star.quaternion.copy(quat);
  return star;
}

function addHollowBore(parent, x, y, z, radius, boreMat) {
  const bore = new THREE.Mesh(new THREE.CircleGeometry(radius, 18), boreMat);
  bore.position.set(x, y, z);
  parent.add(bore);
  return bore;
}

function addSovietHeadlamp(parent, x, y, z, bodyMat, steelMat) {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.1, 0.052), steelMat);
  stalk.position.set(0, -0.058, -0.02);
  g.add(stalk);

  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.064, 0.145, 14), bodyMat);
  housing.rotation.x = Math.PI / 2;
  housing.castShadow = true;
  g.add(housing);

  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.015, 6, 14), steelMat);
  bezel.position.z = 0.072;
  g.add(bezel);

  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.07, 14),
    new THREE.MeshBasicMaterial({ color: 0xfef1c4 })
  );
  lens.position.z = 0.075;
  g.add(lens);

  parent.add(g);
  return g;
}

function addSpokedHandwheel(parent, x, y, z, radius, steelMat, brassMat, axis = 'x', sideSign = 1) {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, radius * 0.12, 8, 16), steelMat);
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.24, radius * 0.26, radius * 0.24, 10),
    brassMat
  );
  if (axis === 'x') {
    rim.rotation.y = Math.PI / 2;
    hub.rotation.z = Math.PI / 2;
  } else {
    hub.rotation.x = Math.PI / 2;
  }
  g.add(rim, hub);

  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.065, radius * 0.065, radius * 1.88, 6),
      steelMat
    );
    if (axis === 'x') spoke.rotation.x = (i * Math.PI) / 4;
    else spoke.rotation.z = (i * Math.PI) / 4;
    g.add(spoke);
  }

  const knob = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.09, radius * 0.1, radius * 0.42, 8),
    brassMat
  );
  if (axis === 'x') {
    knob.rotation.z = Math.PI / 2;
    knob.position.set(sideSign * radius * 0.26, radius * 0.68, radius * 0.42);
  } else {
    knob.rotation.x = Math.PI / 2;
    knob.position.set(radius * 0.42, radius * 0.68, sideSign * radius * 0.26);
  }
  g.add(knob);

  parent.add(g);
  return g;
}

function addGunnerTorso(parent, x, y, z, mats, scale = 0.92) {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14 * scale, 0.175 * scale, 0.34 * scale, 12),
    mats.tunic
  );
  torso.castShadow = true;
  g.add(torso);

  const shoulders = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.085 * scale, 0.2 * scale, 5, 10),
    mats.tunic
  );
  shoulders.rotation.z = Math.PI / 2;
  shoulders.position.y = 0.12 * scale;
  shoulders.castShadow = true;
  g.add(shoulders);

  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.172 * scale, 0.176 * scale, 0.05 * scale, 12),
    mats.belt
  );
  belt.position.y = -0.08 * scale;
  g.add(belt);

  const buckle = new THREE.Mesh(
    new THREE.BoxGeometry(0.055 * scale, 0.044 * scale, 0.025 * scale),
    mats.brass
  );
  buckle.position.set(0, -0.08 * scale, 0.17 * scale);
  g.add(buckle);

  parent.add(g);
  return g;
}

// ============================================================================
// SHARED LENGTHENED T-70 / SU-76M TRACKED CHASSIS (6 ROAD WHEELS + 3 ROLLERS)
// Real: 5.00 m L x 2.73 m W -> Game: 3.57 u L x 2.36 u W (flush inner tracks!)
// ============================================================================
function buildSharedSu76Chassis(e, mats, variant = 'su76m') {
  const trackX = 0.96;
  const trackW = 0.36; // Inner face = 0.78 (flush to hull tub ±0.78!), Outer = 1.14
  const trackTopY = 0.76;
  const wheelR = 0.205;
  const halfTrackL = 1.72; // Track run z = -1.72..+1.72

  // --- 1. CENTRAL LOWER & UPPER SLOPED HULL TUB (W = 1.56 u -> ±0.78 u) ---
  // Matches Hubert Cance side blueprint: high 60° upper glacis (+1.72 -> +0.58),
  // flat mid/rear hull deck y = 1.18 u, crisp belly clearance yBot = 0.24 u.
  const hullSideZY = [
    [-1.62, 0.24],
    [1.36, 0.24],
    [1.74, 0.62],
    [0.58, 1.18],
    [-1.74, 1.18],
    [-1.74, 0.58],
  ];
  const hullTub = new THREE.Mesh(createSideExtrudeGeo(hullSideZY, 1.56), mats.olive);
  hullTub.castShadow = true;
  hullTub.receiveShadow = true;
  e.root.add(hullTub);

  // Subtle dark lower nose splash plate & central oval crank-starter cover + twin front tow hooks
  const crankCover = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.036, 12), mats.darkOlive);
  crankCover.rotation.x = Math.PI / 2 - 0.78;
  crankCover.position.set(0, 0.44, 1.57);
  e.root.add(crankCover);

  addTowHooks(e.root, 0.5, 0.56, 1.72, mats.steel);
  addTowHooks(e.root, 0.46, 0.56, -1.76, mats.steel);

  // Rear towing pintle hook on lower rear transom
  const pintle = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.022, 6, 12), mats.steel);
  pintle.position.set(0, 0.56, -1.79);
  e.root.add(pintle);

  // --- 2. ICONIC 6-WHEEL RUNNING GEAR + 3 RETURN ROLLERS + FRONT DRIVE SPROCKET ---
  const trackProfile = [
    [-1.36, 0.03],
    [1.36, 0.03],
    [halfTrackL, 0.49],
    [1.56, trackTopY],
    [-1.56, trackTopY],
    [-halfTrackL, 0.49],
  ];
  const trackGeo = createSideExtrudeGeo(trackProfile, trackW);

  for (const side of [-1, 1]) {
    const sx = side * trackX;

    // Continuous rubber-steel track belt
    const belt = new THREE.Mesh(trackGeo, mats.trackMat);
    belt.position.x = sx;
    belt.castShadow = true;
    belt.receiveShadow = true;
    e.root.add(belt);

    // Segmented top track cleats for crisp 2.5D readability
    for (let cz = -1.44; cz <= 1.44; cz += 0.28) {
      const cleat = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.025, 0.036, 0.095), mats.cleatMat);
      cleat.position.set(sx, trackTopY + 0.016, cz);
      e.root.add(cleat);
    }

    // Seamless continuous full-length fender + sloped front mudguard + angled rear mudflap!
    const fenderZY = [
      [-1.82, trackTopY - 0.14],
      [-1.58, trackTopY + 0.03],
      [1.56, trackTopY + 0.03],
      [1.84, trackTopY - 0.2],
      [1.8, trackTopY - 0.24],
      [1.54, trackTopY - 0.02],
      [-1.56, trackTopY - 0.02],
      [-1.78, trackTopY - 0.18],
    ];
    const fender = new THREE.Mesh(createSideExtrudeGeo(fenderZY, 0.42), mats.olive);
    fender.position.x = sx + side * 0.01;
    fender.castShadow = true;
    fender.receiveShadow = true;
    e.root.add(fender);

    // Triangular fender support gussets along the upper hull side (clearly visible on Warsaw side profile!)
    for (const gz of [-0.9, -0.25, 0.35, 0.92]) {
      const gusset = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.045), mats.darkOlive);
      gusset.position.set(side * 0.83, trackTopY + 0.12, gz);
      e.root.add(gusset);
    }

    // FRONT TOOTHED DRIVE SPROCKET (z = +1.50, rearDrive: false!)
    const sprocketG = new THREE.Group();
    sprocketG.position.set(sx, 0.49, 1.5);
    const spDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, trackW + 0.045, 14), mats.steel);
    spDrum.rotation.z = Math.PI / 2;
    sprocketG.add(spDrum);
    const spDish = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.185, trackW + 0.08, 12), mats.olive);
    spDish.rotation.z = Math.PI / 2;
    sprocketG.add(spDish);
    const spHub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, trackW + 0.12, 10), mats.darkOlive);
    spHub.rotation.z = Math.PI / 2;
    sprocketG.add(spHub);
    for (let t = 0; t < 8; t++) {
      const ang = (t / 8) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.07, 0.045, 0.042), mats.cleatMat);
      tooth.position.set(0, Math.cos(ang) * 0.23, Math.sin(ang) * 0.23);
      tooth.rotation.x = -ang;
      sprocketG.add(tooth);
    }
    e.root.add(sprocketG);
    e.wheels.push(sprocketG);

    // REAR IDLER WHEEL (z = -1.50)
    const idlerG = new THREE.Group();
    idlerG.position.set(sx, 0.49, -1.5);
    const idTire = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, trackW + 0.03, 14), mats.trackMat);
    idTire.rotation.z = Math.PI / 2;
    idlerG.add(idTire);
    const idRim = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, trackW + 0.07, 14), mats.olive);
    idRim.rotation.z = Math.PI / 2;
    idlerG.add(idRim);
    const idHub = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.078, trackW + 0.11, 10), mats.steel);
    idHub.rotation.z = Math.PI / 2;
    idlerG.add(idHub);
    e.root.add(idlerG);
    e.wheels.push(idlerG);

    // 6 CLOSELY-SPACED SOLID DISHED SOVIET ROAD WHEELS (z = -1.10..+1.10, pitch 0.44 u!)
    for (let w = 0; w < 6; w++) {
      const wz = -1.1 + w * 0.44;
      const wG = new THREE.Group();
      wG.position.set(sx + side * 0.015, wheelR + 0.04, wz);

      const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, trackW + 0.02, 16), mats.trackMat);
      tire.rotation.z = Math.PI / 2;
      wG.add(tire);

      const outerRim = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.78, wheelR * 0.78, trackW + 0.058, 16), mats.olive);
      outerRim.rotation.z = Math.PI / 2;
      wG.add(outerRim);

      const innerDish = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.62, wheelR * 0.62, trackW + 0.072, 14), mats.darkOlive);
      innerDish.rotation.z = Math.PI / 2;
      wG.add(innerDish);

      const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.28, wheelR * 0.32, trackW + 0.108, 10), mats.steel);
      hubCap.rotation.z = Math.PI / 2;
      wG.add(hubCap);

      // Subtle spinning lug bar across hub so wheel rotation reads cleanly in motion
      const lugBar = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.088, 0.034, wheelR * 1.15), mats.steel);
      wG.add(lugBar);

      e.root.add(wG);
      e.wheels.push(wG);
    }

    // 3 UPPER RETURN ROLLERS (authentic lengthened T-70 / SU-76M suspension!)
    for (const rz of [-0.84, 0.0, 0.84]) {
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.084, trackW + 0.035, 12), mats.darkOlive);
      roller.rotation.z = Math.PI / 2;
      roller.position.set(sx, trackTopY - 0.115, rz);
      e.root.add(roller);
      const rHub = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, trackW + 0.075, 8), mats.steel);
      rHub.rotation.z = Math.PI / 2;
      rHub.position.set(sx, trackTopY - 0.115, rz);
      e.root.add(rHub);
    }
  }

  // --- 3. FRONT GLACIS DETAILS: DRIVER'S VISOR HATCH, LEFT HEADLAMP, TOW CABLE, RIGHT ENGINE DECK ---
  // Glacis slope: from (z=1.74, y=0.62) to (z=0.58, y=1.18) -> dy/dz = -0.56/1.16 = -0.4828, angle = 0.45 rad (25.8°)
  const glacisAngle = Math.atan2(0.56, 1.16);
  const glacisYAt = (z) => 0.62 + ((1.74 - z) / 1.16) * 0.56;

  // Iconic raised faceted Driver's Armored Hatch & Visor sitting center-left (+X) on the sloped glacis!
  const driverGroup = new THREE.Group();
  driverGroup.position.set(0.04, glacisYAt(1.16) + 0.015, 1.16);
  driverGroup.rotation.x = glacisAngle;
  e.root.add(driverGroup);

  const hatchFrame = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.5), mats.darkOlive);
  hatchFrame.castShadow = true;
  driverGroup.add(hatchFrame);

  const hatchLid = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.44), mats.olive);
  hatchLid.position.y = 0.055;
  hatchLid.castShadow = true;
  driverGroup.add(hatchLid);

  // Raised armored driver's visor hood & dark vision slit facing forward (+Z)
  const visorHood = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.095, 0.22), mats.lightOlive);
  visorHood.position.set(0, 0.095, -0.04);
  visorHood.rotation.x = -0.22;
  visorHood.castShadow = true;
  driverGroup.add(visorHood);

  const visorSlit = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.036, 0.04), mats.boreMat);
  visorSlit.position.set(0, 0.095, 0.072);
  driverGroup.add(visorSlit);

  // Twin rear hatch hinge straps
  for (const hx of [-0.14, 0.14]) {
    const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.04, 0.09), mats.steel);
    hinge.position.set(hx, 0.075, -0.24);
    driverGroup.add(hinge);
  }

  // Left-front (+X) Soviet armored headlamp cleanly outboard on glacis shoulder (clear of tow cable!)
  addSovietHeadlamp(e.root, 0.79, 0.96, 1.15, mats.olive, mats.steel);

  // Subtle looped steel tow cable hugging the front upper glacis cleanly inside the headlamp!
  const cablePts = [
    new THREE.Vector3(0.48, 0.64, 1.66),
    new THREE.Vector3(0.6, 0.86, 1.28),
    new THREE.Vector3(0.46, 1.07, 0.84),
    new THREE.Vector3(0.04, 1.17, 0.68),
    new THREE.Vector3(-0.46, 1.07, 0.84),
    new THREE.Vector3(-0.6, 0.86, 1.28),
    new THREE.Vector3(-0.48, 0.64, 1.66),
  ];
  const cableGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cablePts), 28, 0.022, 7, false);
  const towCable = new THREE.Mesh(cableGeo, mats.steel);
  towCable.castShadow = true;
  e.root.add(towCable);

  // Right-side (-X) GAZ-203 Engine Compartment Hood & Forward Sponson Box!
  // On BOTH SU-76M and ZSU-37, the twin inline GAZ engines sit along the right side (-X).
  const rightHoodBox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.94), mats.olive);
  rightHoodBox.position.set(-0.94, 0.99, 0.44);
  rightHoodBox.castShadow = true;
  rightHoodBox.receiveShadow = true;
  e.root.add(rightHoodBox);

  // Sloped front transition fairing blending the right engine box into the sloped glacis
  const rightHoodFront = new THREE.Mesh(
    createSideExtrudeGeo(
      [
        [0.91, 0.82],
        [1.24, 0.82],
        [0.91, 1.16],
      ],
      0.36
    ),
    mats.olive
  );
  rightHoodFront.position.x = -0.94;
  rightHoodFront.castShadow = true;
  e.root.add(rightHoodFront);

  // Engine bay cooling access louver panel on the right-side upper hull deck (-X)
  const engDeckFrame = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.042, 0.86), mats.darkOlive);
  engDeckFrame.position.set(-0.52, 1.195, 0.18);
  e.root.add(engDeckFrame);
  for (let s = -3; s <= 3; s++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.032, 0.055), mats.darkRecess);
    slat.position.set(-0.52, 1.21, 0.18 + s * 0.105);
    e.root.add(slat);
  }

  // Forward deck inspection hatches & oil filler caps (left-center & right-center)
  const deckHatch = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.036, 0.34), mats.darkOlive);
  deckHatch.position.set(0.36, 1.195, 0.34);
  e.root.add(deckHatch);

  // --- 4. VARIANT-SPECIFIC REAR SPONSONS, RADIATOR LOUVERS & EXHAUST ROUTING ---
  if (variant === 'su76m') {
    // SU-76M RIGHT SIDE (-X): Iconic large vertical-slatted radiator grille box + twin horizontal mufflers!
    const radBox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.46, 0.96), mats.darkOlive);
    radBox.position.set(-0.95, 1.05, -0.78);
    radBox.castShadow = true;
    radBox.receiveShadow = true;
    e.root.add(radBox);

    const radRecess = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.38, 0.88), mats.darkRecess);
    radRecess.position.set(-1.12, 1.05, -0.78);
    e.root.add(radRecess);

    // 10 crisp chunky vertical armored radiator louver fins (matching Patriot Park rear-right photo!)
    for (let k = 0; k < 10; k++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.4, 0.028), mats.olive);
      fin.position.set(-1.132, 1.05, -1.18 + k * 0.088);
      e.root.add(fin);
    }

    // Twin horizontal cylindrical exhaust mufflers mounted right atop the radiator box!
    for (const [my, mx] of [[1.35, -0.94], [1.35, -1.07]]) {
      const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.68, 12), mats.exhaust);
      muffler.rotation.x = Math.PI / 2;
      muffler.position.set(mx, my, -0.78);
      muffler.castShadow = true;
      e.root.add(muffler);

      // Curved aft-pointing exhaust tailpipe tip
      const tailpipe = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.22, 8), mats.exhaust);
      tailpipe.rotation.x = Math.PI / 2 - 0.22;
      tailpipe.rotation.z = 0.24;
      tailpipe.position.set(mx - 0.04, my - 0.02, -1.2);
      e.root.add(tailpipe);
    }

    // Asbestos-wrapped curved exhaust header pipe connecting right engine bay to twin mufflers!
    const headerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.74, 1.24, 0.02),
      new THREE.Vector3(-0.96, 1.34, -0.14),
      new THREE.Vector3(-1.0, 1.36, -0.44),
    ]);
    const headerPipe = new THREE.Mesh(new THREE.TubeGeometry(headerCurve, 14, 0.042, 8, false), mats.asbestos);
    headerPipe.castShadow = true;
    e.root.add(headerPipe);

    // SU-76M LEFT SIDE (+X): Twin sloped-lid armored fender stowage boxes (matching Poznań rear-left photo!)
    for (const bz of [-0.95, -0.26]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.62), mats.darkOlive);
      box.position.set(0.96, 0.97, bz);
      box.castShadow = true;
      box.receiveShadow = true;
      e.root.add(box);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.64), mats.olive);
      lid.position.set(0.96, 1.13, bz);
      lid.rotation.z = -0.26;
      e.root.add(lid);
    }
  } else {
    // ZSU-37: Boxy full-width rear hull sponson deck housing the circular turret ring!
    // Matches Kubinka 3/4 front-left & front-right photos: cylindrical intake drums + vertical radiator grilles!
    for (const side of [-1, 1]) {
      // Rear boxy sponson flanking the turret deck
      const rearSponson = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 1.84), mats.olive);
      rearSponson.position.set(side * 0.95, 1.0, -0.82);
      rearSponson.castShadow = true;
      rearSponson.receiveShadow = true;
      e.root.add(rearSponson);

      // Distinctive cylindrical vertical air-cleaner / armored drum fairing forward of the grille (Kubinka photo!)
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.35, 14), mats.darkOlive);
      drum.position.set(side * 0.96, 1.0, -0.12);
      drum.castShadow = true;
      e.root.add(drum);

      // Vertical-slatted side radiator louver grille inset into rear sponson flank!
      const gRecess = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.32, 0.56), mats.darkRecess);
      gRecess.position.set(side * 1.12, 1.0, -0.62);
      e.root.add(gRecess);
      for (let k = 0; k < 7; k++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.33, 0.025), mats.olive);
        fin.position.set(side * 1.132, 1.0, -0.86 + k * 0.08);
        e.root.add(fin);
      }
    }

    // Left-front (+X) compact fender stowage box ahead of the cylindrical drum (Kubinka left-front photo!)
    const leftFrontBox = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.68), mats.darkOlive);
    leftFrontBox.position.set(0.95, 0.96, 0.44);
    leftFrontBox.castShadow = true;
    e.root.add(leftFrontBox);

    // Right-side (-X) horizontal exhaust muffler tucked cleanly beside right hull flank
    const zsuMuffler = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.54, 12), mats.exhaust);
    zsuMuffler.rotation.x = Math.PI / 2;
    zsuMuffler.position.set(-1.14, 1.06, -0.12);
    zsuMuffler.castShadow = true;
    e.root.add(zsuMuffler);

    // Rear transom external stowage rack boxes (matching studio rear view)
    for (const rx of [-0.62, 0.62]) {
      const rBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.18), mats.darkOlive);
      rBox.position.set(rx, 0.96, -1.82);
      rBox.castShadow = true;
      e.root.add(rBox);
    }

    // Pioneer crowbar & shovel neatly strapped on the forward-left deck
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.72, 6), mats.wood);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0.38, 1.23, 0.44);
    e.root.add(handle);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.025, 0.16), mats.steel);
    blade.position.set(0.38, 1.23, 0.84);
    e.root.add(blade);
  }
}

// ============================================================================
// 1. SU-76M (76mm ZiS-3Sh L/42 · OPEN-TOP REAR CASEMATE)
// Real: 5.00 m L x 2.73 m W x 2.17 m H -> Game: 3.57 u L x 2.36 u W x 1.94 u H
// ============================================================================
export function buildSu76mModel(e) {
  // Official GAZ Gorky Factory 3-color 4BO (50%) + 6K brown (25%) + 7K yellow-earth (25%)
  const mats = makePalette(e, 'summer_tri');

  // Shared 6-wheel SU-76M chassis
  buildSharedSu76Chassis(e, mats, 'su76m');

  // --- OPEN-TOP REAR FIGHTING COMPARTMENT (SLOPED THICK-PLATE CASEMATE) ---
  // Verified directly vs Hubert Cance 4-view + Poznań / Warsaw / Patriot Park photos:
  //   - Bottom sits cleanly inside fenders at x = ±0.88 u, z = -1.72..+0.18 u, y = 1.18 u
  //   - Top tapers inward to x = ±0.64 u, y = 1.92 u
  //   - SIGNATURE SIDE SILHOUETTE: horizontal top crest from z = -0.10 back to z = -1.16,
  //     then CHAMFERS DOWNWARD at rear to (z = -1.68, y = 1.56) with tubular canvas rail!
  //   - SIGNATURE REAR WALL: taller left wall (+X) with spare road wheel bolted below,
  //     and STEPPED / LOWERED right-center entry door cutout!
  const yBase = 1.18;
  const yTop = 1.92;
  const yRearCorner = 1.56;
  const plateT = 0.055;

  // Interior fighting compartment floor recessed cleanly inside the open casemate
  const fightFloor = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.06, 1.78), mats.interior);
  fightFloor.position.set(0, yBase + 0.03, -0.78);
  fightFloor.receiveShadow = true;
  e.root.add(fightFloor);

  // Dark steel tread-plate center floor mat
  const floorMat = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.02, 1.38), mats.darkRecess);
  floorMat.position.set(0, yBase + 0.065, -0.82);
  e.root.add(floorMat);

  // LEFT (+X) AND RIGHT (-X) CHAMFERED SLOPED CASEMATE SIDE WALLS (5-corner thick polygons!)
  for (const side of [-1, 1]) {
    const sidePts = [
      [side * 0.88, yBase, 0.18],        // 0: Front-bottom
      [side * 0.88, yBase, -1.72],       // 1: Rear-bottom
      [side * 0.76, yRearCorner, -1.68], // 2: Rear vertical-chamfer corner
      [side * 0.64, yTop, -1.16],        // 3: Upper-rear chamfer start
      [side * 0.64, yTop, -0.1],         // 4: Front-top
    ];
    const sideWall = new THREE.Mesh(
      createThickPolyPlateGeo(sidePts, plateT, [side, 0.32, 0]),
      mats.olive
    );
    sideWall.castShadow = true;
    sideWall.receiveShadow = true;
    e.root.add(sideWall);

    // Exterior pistol port cap tucked cleanly near the rear chamfer corner
    const pistolPort = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.034, 10), mats.darkOlive);
    pistolPort.rotation.z = Math.PI / 2;
    pistolPort.position.set(side * 0.73, 1.66, -1.24);
    e.root.add(pistolPort);

    // Crisp Soviet Red Star placed cleanly forward on the sloped casemate wall (zero overlap with tarp!)
    addRedStarOnSlopedQuad(
      e.root,
      [side * 0.88, yBase, 0.18],
      [side * 0.88, yBase, -1.72],
      [side * 0.64, yTop, -1.16],
      [side * 0.64, yTop, -0.1],
      [side, 0.32, 0],
      0.32,
      side > 0 ? -0.3 : 0.3,
      0.08
    );
  }

  // Iconic tubular steel canvas-tarpaulin roof bow rail continuing horizontally over the chamfered rear!
  for (const side of [-1, 1]) {
    const railTop = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8), mats.steel);
    railTop.rotation.x = Math.PI / 2;
    railTop.position.set(side * 0.66, yTop - 0.01, -1.42);
    e.root.add(railTop);

    const railPost = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.36, 8), mats.steel);
    railPost.position.set(side * 0.71, 1.74, -1.68);
    railPost.rotation.z = side * 0.25;
    e.root.add(railPost);
  }

  // FRONT SLOPED CASEMATE WALLS (split left & right around the central ZiS-3Sh gun embrasure!)
  // Left front cheek (+X: x = +0.24..+0.88) & Right front cheek (-X: x = -0.24..-0.88)
  for (const side of [-1, 1]) {
    const innerBotX = side * 0.24;
    const innerTopX = side * 0.24;
    const frontPts = [
      [innerBotX, yBase, 0.18],
      [side * 0.88, yBase, 0.18],
      [side * 0.64, yTop, -0.1],
      [innerTopX, yTop, -0.1],
    ];
    const frontCheek = new THREE.Mesh(
      createThickQuadPlateGeo(frontPts, plateT, [0, 0.36, 1]),
      mats.olive
    );
    frontCheek.castShadow = true;
    frontCheek.receiveShadow = true;
    e.root.add(frontCheek);
  }

  // Lower sill beneath gun embrasure
  const frontSill = new THREE.Mesh(
    createThickQuadPlateGeo(
      [
        [-0.26, yBase, 0.18],
        [0.26, yBase, 0.18],
        [0.26, yBase + 0.18, 0.11],
        [-0.26, yBase + 0.18, 0.11],
      ],
      plateT,
      [0, 0.36, 1]
    ),
    mats.darkOlive
  );
  e.root.add(frontSill);

  // Small gunner's direct-sight armored blister port on left front casemate cheek (+X)
  const frontSightHood = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.1), mats.darkOlive);
  frontSightHood.position.set(0.45, 1.62, 0.04);
  frontSightHood.rotation.x = -0.36;
  e.root.add(frontSightHood);

  // REAR STEPPED / LOWERED CASEMATE WALL (exact Hubert Cance rear view & Poznań photo!)
  // Full lower rear transom strip across entire width (y = 1.18..1.38)
  const rearLower = new THREE.Mesh(
    createThickQuadPlateGeo(
      [
        [0.88, yBase, -1.72],
        [-0.88, yBase, -1.72],
        [-0.82, yBase + 0.22, -1.7],
        [0.82, yBase + 0.22, -1.7],
      ],
      plateT,
      [0, 0.1, -1]
    ),
    mats.olive
  );
  rearLower.castShadow = true;
  e.root.add(rearLower);

  // Taller solid rear-left plate (+X: x = +0.26..+0.82, up to yRearCorner = 1.56)
  const rearLeftWall = new THREE.Mesh(
    createThickQuadPlateGeo(
      [
        [0.82, yBase + 0.2, -1.7],
        [0.26, yBase + 0.2, -1.7],
        [0.26, yRearCorner, -1.68],
        [0.76, yRearCorner, -1.68],
      ],
      plateT,
      [0, 0.08, -1]
    ),
    mats.olive
  );
  rearLeftWall.castShadow = true;
  e.root.add(rearLeftWall);

  // Taller solid rear-right corner pillar (-X: x = -0.82..-0.42)
  const rearRightWall = new THREE.Mesh(
    createThickQuadPlateGeo(
      [
        [-0.42, yBase + 0.2, -1.7],
        [-0.82, yBase + 0.2, -1.7],
        [-0.76, yRearCorner, -1.68],
        [-0.42, yRearCorner, -1.68],
      ],
      plateT,
      [0, 0.08, -1]
    ),
    mats.olive
  );
  rearRightWall.castShadow = true;
  e.root.add(rearRightWall);

  // Iconic lowered half-height hinged crew entry door in the center-right cutout (x = -0.42..+0.26)
  const rearDoor = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.28, 0.055), mats.darkOlive);
  rearDoor.position.set(-0.08, yBase + 0.34, -1.69);
  rearDoor.castShadow = true;
  e.root.add(rearDoor);

  // Door hinges & latch handle
  for (const dy of [1.44, 1.58]) {
    const dHinge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.036, 0.075), mats.steel);
    dHinge.position.set(-0.4, dy, -1.7);
    e.root.add(dHinge);
  }
  const dLatch = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.04), mats.steel);
  dLatch.position.set(0.18, 1.54, -1.73);
  e.root.add(dLatch);

  // SPARE ROAD WHEEL BOLTED TO REAR-LEFT CASEMATE WALL (+X) — unmistakable SU-76M rear detail!
  const spareWheel = new THREE.Group();
  spareWheel.position.set(0.56, 1.24, -1.79);
  const swTire = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.14, 16), mats.trackMat);
  swTire.rotation.x = Math.PI / 2;
  swTire.castShadow = true;
  spareWheel.add(swTire);
  const swRim = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.16, 14), mats.olive);
  swRim.rotation.x = Math.PI / 2;
  spareWheel.add(swRim);
  const swHub = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.068, 0.19, 10), mats.steel);
  swHub.rotation.x = Math.PI / 2;
  spareWheel.add(swHub);
  e.root.add(spareWheel);

  // Rolled olive-canvas weather tarpaulin strapped cleanly lower-aft on the left (+X) casemate wall (clear of Red Star!)
  const tarpRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.6, 12), mats.canvas);
  tarpRoll.rotation.x = Math.PI / 2;
  tarpRoll.position.set(0.84, 1.4, -1.04);
  tarpRoll.castShadow = true;
  e.root.add(tarpRoll);
  for (const sz of [-1.22, -0.86]) {
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.094, 0.094, 0.03, 12), mats.belt);
    strap.rotation.x = Math.PI / 2;
    strap.position.set(0.84, 1.4, sz);
    e.root.add(strap);
  }

  // Interior ammo ready-racks with standing 76mm brass cartridges along right (-X) inner casemate wall!
  const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.86), mats.interiorLight);
  ammoBox.position.set(-0.62, yBase + 0.23, -0.84);
  e.root.add(ammoBox);
  for (let a = 0; a < 5; a++) {
    const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.24, 8), mats.brass);
    casing.position.set(-0.62, yBase + 0.44, -1.16 + a * 0.16);
    e.root.add(casing);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.11, 8), mats.warhead);
    tip.position.set(-0.62, yBase + 0.61, -1.16 + a * 0.16);
    e.root.add(tip);
  }

  // Whip radio antenna mounted on rear-right casemate rim (-X)
  addWhipAntenna(e.root, -0.68, yTop - 0.04, -1.14, 1.38);

  // --- ICONIC SU-76M GUN SHIELD, ARMORED RECOIL SHROUD & 76.2 mm ZiS-3Sh L/42 GUN ---
  // Fixed casemate: e.turret sits at center of gun mount (does not rotate horizontally).
  e.turret.position.set(0, 0, 0);
  e.root.add(e.turret);

  const gunY = 1.62;

  // Raised rectangular slightly-sloped armored mantlet shield filling the front casemate slot!
  // Slightly proud of the casemate roofline (top y ≈ 1.94 u) — matches Poznań & Warsaw photos!
  const gunShield = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.095), mats.lightOlive);
  gunShield.position.set(0, 1.62, 0.12);
  gunShield.rotation.x = -0.22;
  gunShield.castShadow = true;
  gunShield.receiveShadow = true;
  e.turret.add(gunShield);

  // Iconic rounded-boxy SU-76M armored recoil cradle shroud projecting forward (z = +0.12..+0.82)!
  // Houses the ZiS-3Sh upper & lower recoil cylinders cleanly inside an armored casing (Poznań & Warsaw!)
  const shroudCore = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.28, 0.68), mats.olive);
  shroudCore.position.set(0, gunY, 0.48);
  shroudCore.castShadow = true;
  shroudCore.receiveShadow = true;
  e.turret.add(shroudCore);

  // Rounded top & bottom cylindrical lobes molding the iconic ZiS-3Sh armored recoil housing!
  for (const sy of [-1, 1]) {
    const lobe = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.126, 0.68, 14), mats.olive);
    lobe.rotation.x = Math.PI / 2;
    lobe.position.set(0, gunY + sy * 0.102, 0.48);
    lobe.castShadow = true;
    e.turret.add(lobe);

    // Subtle steel recoil cylinder end-plug peeking cleanly at the front face of the armored shroud!
    const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.062, 0.05, 12), mats.steel);
    plug.rotation.x = Math.PI / 2;
    plug.position.set(0, gunY + sy * 0.112, 0.835);
    e.turret.add(plug);
  }

  // Forward glacis travel-lock A-frame folded down ahead of the shroud
  const lockBase = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.1), mats.steel);
  lockBase.position.set(0, 1.2, 0.62);
  e.root.add(lockBase);
  for (const sx of [-0.07, 0.07]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.32, 6), mats.steel);
    leg.position.set(sx, 1.33, 0.68);
    leg.rotation.x = 0.24;
    e.root.add(leg);
  }

  // Internal gun pedestal & twin recoil guard rails inside fighting compartment
  const gunPedestal = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.44), mats.darkOlive);
  gunPedestal.position.set(0, 1.38, -0.06);
  e.turret.add(gunPedestal);

  for (const sx of [-0.15, 0.15]) {
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.18, 0.66), mats.steel);
    guard.position.set(sx, gunY - 0.02, -0.34);
    e.turret.add(guard);
  }

  // Gunner's spoked handwheels & panoramic optical sight on gunner's left (+X)
  addSpokedHandwheel(e.turret, 0.24, 1.48, -0.22, 0.095, mats.steel, mats.brass, 'x', 1);
  addSpokedHandwheel(e.turret, 0.2, 1.36, -0.38, 0.085, mats.steel, mats.brass, 'z', -1);

  const sightScope = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.24, 10), mats.gunMetal);
  sightScope.rotation.x = Math.PI / 2;
  sightScope.position.set(0.24, 1.72, -0.14);
  e.turret.add(sightScope);

  // --- RECOILING 76.2 mm ZiS-3Sh L/42 BARREL + DOUBLE-BAFFLE MUZZLE BRAKE ---
  // Exact side-profile overhang verified vs Hubert Cance 4-view:
  //   Shroud ends at z = +0.82 -> tapered barrel z = +0.10..+1.74 -> muzzle brake z = +1.72..+1.96 u
  //   (ends +0.14 u past front mudguard tip z = +1.82 u — exact historical SU-76M silhouette!)
  const barrelGroup = new THREE.Group();
  e.turret.add(barrelGroup);
  e.barrelGroup = barrelGroup;

  // Exposed sliding-wedge 76mm breech block inside the open fighting compartment!
  const breech = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.34), mats.steel);
  breech.position.set(0, gunY, -0.28);
  breech.castShadow = true;
  barrelGroup.add(breech);

  const breechWedge = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.14, 0.06), mats.gunMetal);
  breechWedge.position.set(0, gunY - 0.02, -0.45);
  barrelGroup.add(breechWedge);

  const breechLever = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.2, 8), mats.brass);
  breechLever.rotation.z = Math.PI / 2;
  breechLever.position.set(-0.15, gunY + 0.05, -0.34);
  barrelGroup.add(breechLever);

  // Extended inner barrel shank deep inside shroud so full recoil (-0.42 u) NEVER exposes a gap!
  const barrelShank = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.07, 0.88, 14), mats.olive);
  barrelShank.rotation.x = Math.PI / 2;
  barrelShank.position.set(0, gunY, 0.42);
  barrelGroup.add(barrelShank);

  // Slender smoothly tapering exposed 76.2 mm L/42 barrel tube (z = 0.80..1.74)
  const barrelTube = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.06, 0.96, 16), mats.olive);
  barrelTube.rotation.x = Math.PI / 2;
  barrelTube.position.set(0, gunY, 1.27);
  barrelTube.castShadow = true;
  barrelGroup.add(barrelTube);

  // AUTHENTIC 4BO-OLIVE CAST ROUNDED-TAPERED DOUBLE-BAFFLE ZiS-3 MUZZLE BRAKE (z = 1.72..1.96)
  const brakeG = new THREE.Group();
  brakeG.position.set(0, gunY, 1.84);
  barrelGroup.add(brakeG);

  const brakeCone = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.046, 0.065, 16), mats.olive);
  brakeCone.rotation.x = Math.PI / 2;
  brakeCone.position.z = -0.095;
  brakeCone.castShadow = true;
  brakeG.add(brakeCone);

  const brakeBody = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.076, 0.175, 16), mats.olive);
  brakeBody.rotation.x = Math.PI / 2;
  brakeBody.scale.set(1.06, 0.94, 1.0);
  brakeBody.position.z = 0.012;
  brakeBody.castShadow = true;
  brakeG.add(brakeBody);

  const rearVent = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.076, 0.052), mats.boreMat);
  rearVent.position.z = -0.022;
  brakeG.add(rearVent);

  const frontVent = new THREE.Mesh(new THREE.BoxGeometry(0.156, 0.068, 0.046), mats.boreMat);
  frontVent.position.z = 0.054;
  brakeG.add(frontVent);

  const brakeNose = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.072, 0.032, 16), mats.darkOlive);
  brakeNose.rotation.x = Math.PI / 2;
  brakeNose.position.z = 0.114;
  brakeG.add(brakeNose);

  // Dark recessed hollow 76.2 mm bore at exact barrel tip (z = +1.962)
  addHollowBore(barrelGroup, 0, gunY, 1.972, 0.036, mats.boreMat);

  e.muzzle.position.set(0, gunY, 1.97);
  barrelGroup.add(e.muzzle);

  // --- FLAK OTTER GUNNER (PILOTKA & BAKELITE HEADSET) IN OPEN-TOP FIGHTING COMPARTMENT ---
  // Positioned cleanly on gunner's left (+X), clear of recoiling breech & peeking proudly above rim!
  addGunnerTorso(e.turret, 0.3, 1.56, -0.92, mats, 0.94);
  e.commanderHead = buildPlushSovietOtter();
  e.commanderHead.scale.setScalar(0.76);
  e.commanderHead.position.set(0.3, 1.91, -0.92);
  e.commanderHead.rotation.y = 0;
  e.turret.add(e.commanderHead);
}

// ============================================================================
// 2. ZSU-37 (WWII 1945 · SINGLE 37mm 61-K L/67 SPAAG ON SU-76M CHASSIS)
// Real: 5.25 m L x 2.73 m W x 2.11–2.18 m H -> Game: 3.57 u L x 2.36 u W x 1.96 u H
// STRICTLY WWII SINGLE-BARREL 37mm 61-K (NOT Cold War twin ZSU-37-2!)
// ============================================================================
export function buildZsu37Model(e) {
  // Spring 1945 factory-fresh 4BO protective green (matching surviving Kubinka/factory photos)
  const mats = makePalette(e, 'parade_4bo');

  // Shared 6-wheel SU-76M chassis with ZSU-37 flat rear turret deck & side radiator drums
  buildSharedSu76Chassis(e, mats, 'zsu37');

  // --- CIRCULAR TURRET RING BASE MOUNTED ON REAR HULL DECK (z = -0.56 u, y = 1.18 u) ---
  const turretCenterZ = -0.56;
  const deckY = 1.18;

  const ringCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.72, 0.06, 24), mats.darkOlive);
  ringCollar.position.set(0, deckY + 0.03, turretCenterZ);
  e.root.add(ringCollar);

  // --- 360° ROTATING TALL SLOPED OPEN-TOP WELDED AA TURRET (e.turret) ---
  e.turret.position.set(0, deckY + 0.04, turretCenterZ);
  e.root.add(e.turret);

  const turH = 0.78; // Turret top rim reaches world y = 1.22 + 0.78 = 2.00 u!
  const wallT = 0.052;

  // Interior dark steel turret floor & inner circular raceway
  const turFloor = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.05, 22), mats.interior);
  turFloor.position.y = 0.025;
  turFloor.receiveShadow = true;
  e.turret.add(turFloor);

  const floorCenter = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.02, 20), mats.darkRecess);
  floorCenter.position.y = 0.055;
  e.turret.add(floorCenter);

  // Exact 7-wall faceted open-top turret verified directly vs Hubert Cance 5-view & Kubinka photos:
  //   - Narrow sloped front face SPLIT by a deep vertical gun elevation slot (x = -0.17..+0.17)
  //   - Angled front-left & front-right cheek plates with external lower stowage boxes
  //   - Long inward-sloped mid-side walls transitioning into a nearly vertical wide rear box!
  //   - Wide flat rear wall overhanging behind the circular turret ring!
  // Bottom vertices at y = 0, top vertices at y = turH:
  const B = {
    flSlot:  [ 0.17, 0.0,  0.62],
    flCheek: [ 0.50, 0.0,  0.56],
    lMid:    [ 0.76, 0.0,  0.14],
    lRear:   [ 0.74, 0.0, -0.92],
    rRear:   [-0.74, 0.0, -0.92],
    rMid:    [-0.76, 0.0,  0.14],
    frCheek: [-0.50, 0.0,  0.56],
    frSlot:  [-0.17, 0.0,  0.62],
  };
  const T = {
    flSlot:  [ 0.16, turH,  0.34],
    flCheek: [ 0.44, turH,  0.30],
    lMid:    [ 0.66, turH,  0.00],
    lRear:   [ 0.70, turH, -0.90],
    rRear:   [-0.70, turH, -0.90],
    rMid:    [-0.66, turH,  0.00],
    frCheek: [-0.44, turH,  0.30],
    frSlot:  [-0.16, turH,  0.34],
  };

  const walls = [
    // Front-left wing flanking gun slot
    { pts: [B.flSlot, B.flCheek, T.flCheek, T.flSlot], hint: [0.15, 0.35, 1.0] },
    // Angled front-left cheek
    { pts: [B.flCheek, B.lMid, T.lMid, T.flCheek], hint: [0.8, 0.3, 0.6] },
    // Long left side wall (front-mid to rear)
    { pts: [B.lMid, B.lRear, T.lRear, T.lMid], hint: [1.0, 0.18, 0.0] },
    // Wide flat rear wall overhanging rear deck
    { pts: [B.lRear, B.rRear, T.rRear, T.lRear], hint: [0.0, 0.08, -1.0] },
    // Long right side wall (rear to front-mid)
    { pts: [B.rRear, B.rMid, T.rMid, T.rRear], hint: [-1.0, 0.18, 0.0] },
    // Angled front-right cheek
    { pts: [B.rMid, B.frCheek, T.frCheek, T.rMid], hint: [-0.8, 0.3, 0.6] },
    // Front-right wing flanking gun slot
    { pts: [B.frCheek, B.frSlot, T.frSlot, T.frCheek], hint: [-0.15, 0.35, 1.0] },
  ];

  for (const w of walls) {
    const plate = new THREE.Mesh(createThickQuadPlateGeo(w.pts, wallT, w.hint), mats.olive);
    plate.castShadow = true;
    plate.receiveShadow = true;
    e.turret.add(plate);
  }

  // Low front gun-slot threshold sill plate (y = 0..0.16 u) bridging bottom of front embrasure
  const slotSill = new THREE.Mesh(
    createThickQuadPlateGeo(
      [
        [-0.18, 0.0, 0.62],
        [0.18, 0.0, 0.62],
        [0.18, 0.16, 0.56],
        [-0.18, 0.16, 0.56],
      ],
      wallT,
      [0, 0.3, 1]
    ),
    mats.darkOlive
  );
  e.turret.add(slotSill);

  // Subtle vertical weld-seam rib & hinged maintenance hatch on BOTH turret side walls (Kubinka photo!)
  for (const side of [-1, 1]) {
    const seamRib = new THREE.Mesh(new THREE.BoxGeometry(0.025, turH * 0.96, 0.032), mats.darkOlive);
    seamRib.position.set(side * 0.725, turH * 0.5, -0.34);
    seamRib.rotation.z = side * 0.1;
    e.turret.add(seamRib);

    const sideHatch = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.2, 0.22), mats.darkOlive);
    sideHatch.position.set(side * 0.73, 0.44, -0.14);
    sideHatch.rotation.z = side * 0.11;
    e.turret.add(sideHatch);

    // Long external rectangular olive stowage/tool box mounted FLUSH along each angled cheek base!
    // Cheek wall runs from (side*0.50, 0.56) -> (side*0.76, 0.14): angle = -side * 0.55 rad!
    const cheekBox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.46), mats.darkOlive);
    cheekBox.position.set(side * 0.68, 0.1, 0.37);
    cheekBox.rotation.y = -side * 0.55;
    cheekBox.castShadow = true;
    e.turret.add(cheekBox);

    const cheekLid = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.028, 0.48), mats.lightOlive);
    cheekLid.position.set(side * 0.68, 0.19, 0.37);
    cheekLid.rotation.y = -side * 0.55;
    e.turret.add(cheekLid);

    // Crisp Soviet Red Star centered cleanly on the wide rear turret panel (z ≈ -0.63, 100% clear of seamRib & hatch!)
    addRedStarOnSlopedQuad(
      e.turret,
      side > 0 ? B.lMid : B.rRear,
      side > 0 ? B.lRear : B.rMid,
      side > 0 ? T.lRear : T.rMid,
      side > 0 ? T.lMid : T.rRear,
      [side, 0.18, 0],
      0.32,
      side > 0 ? 0.24 : -0.24,
      0.04
    );
  }

  // Iconic folding triangular AA gun-slot sight/weather-frame arch atop the front embrasure!
  for (const side of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.3, 8), mats.steel);
    bar.position.set(side * 0.085, turH + 0.11, 0.33);
    bar.rotation.z = side * 0.52;
    e.turret.add(bar);
  }

  // Rolled canvas weather tarpaulin strapped across the exterior rear turret wall (matches studio view!)
  const rearTarp = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.088, 0.92, 12), mats.canvas);
  rearTarp.rotation.z = Math.PI / 2;
  rearTarp.position.set(0, 0.52, -0.99);
  rearTarp.castShadow = true;
  e.turret.add(rearTarp);
  for (const rx of [-0.32, 0.32]) {
    const rStrap = new THREE.Mesh(new THREE.CylinderGeometry(0.094, 0.094, 0.032, 10), mats.belt);
    rStrap.rotation.z = Math.PI / 2;
    rStrap.position.set(rx, 0.52, -0.99);
    e.turret.add(rStrap);
  }

  // Interior 37mm 5-round ready-ammo clip boxes lining the inner rear turret wall!
  // (Distinctive pale-olive boxes peeking slightly above the rear rim — matches high-angle views!)
  for (const ax of [-0.42, 0.0, 0.42]) {
    const clipBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.18), mats.interiorLight);
    clipBox.position.set(ax, turH - 0.11, -0.76);
    clipBox.castShadow = true;
    e.turret.add(clipBox);
    const clipTop = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.036, 0.19), mats.olive);
    clipTop.position.set(ax, turH + 0.065, -0.76);
    e.turret.add(clipTop);
  }

  // Side spare 37mm brass ammo clip rack tucked neatly against right (-X) inner wall
  for (let c = 0; c < 4; c++) {
    const rd = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.22, 8), mats.brass);
    rd.position.set(-0.56, 0.48, -0.45 + c * 0.075);
    e.turret.add(rd);
  }

  // Whip radio antenna mounted on rear-left turret corner
  addWhipAntenna(e.turret, 0.66, turH - 0.02, -0.84, 1.38);

  // --- CENTRAL 37 mm 61-K PEDESTAL CARRIAGE + ELEVATED AA BARREL MOUNT ---
  const trunnionY = 0.48;
  const trunnionZ = 0.2;

  // Heavy cast steel central AA pedestal & twin trunnion cheek forks
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.38, 14), mats.darkOlive);
  pedestal.position.set(0, 0.22, trunnionZ - 0.04);
  e.turret.add(pedestal);

  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.32, 0.24), mats.steel);
    cheek.position.set(side * 0.135, trunnionY - 0.08, trunnionZ);
    e.turret.add(cheek);
  }

  // Twin spoked elevation/traverse AA handwheels & optical collimator AA sight on left (+X)
  addSpokedHandwheel(e.turret, 0.26, 0.42, 0.04, 0.095, mats.steel, mats.brass, 'x', 1);
  addSpokedHandwheel(e.turret, -0.26, 0.42, 0.04, 0.095, mats.steel, mats.brass, 'x', -1);

  const aaSightPost = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.26, 8), mats.steel);
  aaSightPost.position.set(0.24, 0.64, 0.08);
  e.turret.add(aaSightPost);

  const aaSightScope = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.22, 12), mats.gunMetal);
  aaSightScope.rotation.x = Math.PI / 2 - 0.18;
  aaSightScope.position.set(0.24, 0.77, 0.1);
  e.turret.add(aaSightScope);

  // Gunner's compact steel AA seat on left-rear of pedestal (+X)
  const seatPost = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.28, 8), mats.steel);
  seatPost.position.set(0.28, 0.16, -0.34);
  e.turret.add(seatPost);
  const seatPan = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.04, 12), mats.darkOlive);
  seatPan.position.set(0.28, 0.31, -0.34);
  e.turret.add(seatPan);

  // --- ELEVATED AA GUN PIVOT (~10.5° AA STANCE; RECOIL SLIDES 100% COAXIALLY!) ---
  const gunPivot = new THREE.Group();
  gunPivot.position.set(0, trunnionY, trunnionZ);
  gunPivot.rotation.x = -0.183; // ~10.5° upward AA stance (matches Kubinka silhouette!)
  e.turret.add(gunPivot);

  // Stationary gun cradle trough + lower hydraulic recoil buffer cylinder
  const cradleBox = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.14, 0.56), mats.darkOlive);
  cradleBox.position.set(0, -0.04, 0.04);
  cradleBox.castShadow = true;
  gunPivot.add(cradleBox);

  const recoilCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.046, 0.52, 12), mats.olive);
  recoilCyl.rotation.x = Math.PI / 2;
  recoilCyl.position.set(0, -0.1, 0.14);
  gunPivot.add(recoilCyl);

  // Iconic top 5-round clip feed hopper tray with loaded brass 37mm shells!
  const feedChute = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.2), mats.steel);
  feedChute.position.set(0, 0.14, -0.06);
  gunPivot.add(feedChute);
  for (let i = 0; i < 4; i++) {
    const clipRd = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.19, 8), mats.brass);
    clipRd.rotation.x = Math.PI / 2;
    clipRd.position.set(-0.042 + i * 0.028, 0.24, -0.04);
    gunPivot.add(clipRd);
  }

  // --- RECOILING SINGLE 37 mm 61-K L/67 AUTOCANNON + CONICAL FUNNEL FLASH HIDER ---
  // Child of `gunPivot`, so `e.barrelGroup.position.z = barrelBaseZ - barrelRecoil` slides
  // strictly COAXIALLY along the 10.5° elevated barrel axis!
  // Total barrel+funnel length ahead of trunnion = 1.68 u -> tip aligns right above driver's hatch!
  const barrelGroup = new THREE.Group();
  gunPivot.add(barrelGroup);
  e.barrelGroup = barrelGroup;

  // Automatic 61-K breech housing & rear buffer cap
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.17, 0.44), mats.gunMetal);
  receiver.position.set(0, 0.02, -0.12);
  receiver.castShadow = true;
  barrelGroup.add(receiver);

  // Stepped rear barrel recuperator spring jacket (z = 0.08..0.52)
  const rearJacket = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.056, 0.46, 14), mats.olive);
  rearJacket.rotation.x = Math.PI / 2;
  rearJacket.position.set(0, 0.02, 0.3);
  rearJacket.castShadow = true;
  barrelGroup.add(rearJacket);

  // Cooling collar ring at barrel jacket step
  const stepRing = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.045, 14), mats.darkOlive);
  stepRing.rotation.x = Math.PI / 2;
  stepRing.position.set(0, 0.02, 0.53);
  barrelGroup.add(stepRing);

  // Long, ultra-slender tapered 37 mm 61-K L/67 barrel tube (z = 0.53..1.66)
  const slimBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.042, 1.15, 14), mats.olive);
  slimBarrel.rotation.x = Math.PI / 2;
  slimBarrel.position.set(0, 0.02, 1.1);
  slimBarrel.castShadow = true;
  barrelGroup.add(slimBarrel);

  // ICONIC 61-K CONICAL FUNNEL FLASH HIDER (flares cleanly outward z = 1.66..1.82 u!)
  const funnelOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.03, 0.16, 16), mats.gunMetal);
  funnelOuter.rotation.x = Math.PI / 2;
  funnelOuter.position.set(0, 0.02, 1.74);
  funnelOuter.castShadow = true;
  barrelGroup.add(funnelOuter);

  const funnelLip = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.008, 8, 16), mats.steel);
  funnelLip.position.set(0, 0.02, 1.82);
  barrelGroup.add(funnelLip);

  // Dark recessed hollow 37 mm bore inside the conical funnel flash hider!
  addHollowBore(barrelGroup, 0, 0.02, 1.818, 0.052, mats.boreMat);

  e.muzzle.position.set(0, 0.02, 1.82);
  barrelGroup.add(e.muzzle);

  // --- FLAK OTTER GUNNER (PILOTKA & BAKELITE RADIO HEADSET) SEATED INSIDE AA TURRET ---
  // Child of e.turret so our otter rotates 360° with the open-top AA turret!
  addGunnerTorso(e.turret, 0.28, 0.45, -0.34, mats, 0.9);
  e.commanderHead = buildPlushSovietOtter();
  e.commanderHead.scale.setScalar(0.75);
  e.commanderHead.position.set(0.28, 0.78, -0.34);
  e.commanderHead.rotation.y = 0;
  e.turret.add(e.commanderHead);
}
