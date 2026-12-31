import * as THREE from 'three';
import { makeStyledMaterial } from '../../engine/scene.js';
import {
  createSideExtrudeGeo,
  createLoftedArmorGeo,
  addDetailedTrackRun,
  addDoubleBaffleMuzzleBrake,
  addTowHooks,
  addEngineDeckGrilles,
  addSpareTrackRow,
  addWhipAntenna,
} from '../axis/shared.js';
import { addSovietRedStar, createSovietArmorScheme } from './shared.js';
import {
  buildPlushSovietHusky,
  buildPlushSovietBear,
  buildPlushSovietTiger,
} from './sovietCritters.js';

// ============================================================================
// SHARED SOVIET 4BO PALETTE & PROCEDURAL ARMOR HELPERS
// True 1:1 game scale anchored directly to KV-2 in src/models/kv2Fox.js
// (KV-2 real 6.79 x 3.32 x 3.25 m -> game 4.85 L x 3.55 W x 3.26 H, deck y=1.48)
// Facing +Z, watertight outward-lit geometry, zero procedural grid textures.
// ============================================================================

function makeSovietPalette(e, scheme = 'standard_4bo') {
  const armor = createSovietArmorScheme(e, scheme, { roughness: 0.72, metalness: 0.16 });
  return {
    ...armor,
    steelMat: makeStyledMaterial(0x363b39, { roughness: 0.54, metalness: 0.44 }),
    darkMat: makeStyledMaterial(0x1d211b, { roughness: 0.92, metalness: 0.14 }),
    boreMat: makeStyledMaterial(0x0d0d0d, { roughness: 0.96 }),
    rustMat: makeStyledMaterial(0x523b2c, { roughness: 0.86, metalness: 0.25 }),
    woodMat: makeStyledMaterial(0x7c5432, { roughness: 0.9 }),
  };
}

/**
 * Smoothly interpolates vertical profile stops `[v, yFrac, sideScale, frontScale, rearScale]`
 * for cast-steel turrets so lower belly swell, nearly vertical/lightly sloped walls,
 * rear bustle undercut, and thick rounded roof shoulders read authentically from every angle.
 */
function sampleCastStops(stops, v) {
  if (v <= stops[0][0]) return stops[0];
  const last = stops[stops.length - 1];
  if (v >= last[0]) return last;
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (v >= a[0] && v <= b[0]) {
      const t = (v - a[0]) / (b[0] - a[0]);
      return [
        v,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
        a[3] + (b[3] - a[3]) * t,
        a[4] + (b[4] - a[4]) * t,
      ];
    }
  }
  return last;
}

/**
 * Builds a watertight, outward-lit smooth-shaded cast-steel Soviet turret mesh
 * (used for T-34-85 bulbous flat-topped cast pear turret and IS-2 sleek boat/teardrop turret).
 * `profileFn(theta, v)` returns `{ x, y, z }` where `theta` sweeps 0..2π
 * (`0 = +Z front`, `π/2 = +X right`, `π = -Z rear`) and `v` sweeps 0..1 (base -> roof).
 */
function createCastTurretGeo(profileFn, radialSegs = 36, verticalSegs = 12) {
  const positions = [];
  const indices = [];

  const pushVert = (x, y, z) => {
    const idx = positions.length / 3;
    positions.push(x, y, z);
    return idx;
  };

  // Perimeter rings (smooth cast sidewalls + rounded shoulder bevel into flat roof)
  const rings = [];
  for (let j = 0; j <= verticalSegs; j++) {
    const v = j / verticalSegs;
    const ring = [];
    for (let i = 0; i < radialSegs; i++) {
      const theta = (i / radialSegs) * Math.PI * 2;
      const p = profileFn(theta, v);
      ring.push(pushVert(p.x, p.y, p.z));
    }
    rings.push(ring);
  }

  for (let j = 0; j < verticalSegs; j++) {
    const r0 = rings[j];
    const r1 = rings[j + 1];
    for (let i = 0; i < radialSegs; i++) {
      const next = (i + 1) % radialSegs;
      const a = r0[i];
      const b = r0[next];
      const c = r1[i];
      const d = r1[next];
      indices.push(a, b, c, b, d, c);
    }
  }

  // Broad flat cast roof cap (separate verts for crisp top roof lighting!)
  const topRingPts = [];
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  for (let i = 0; i < radialSegs; i++) {
    const theta = (i / radialSegs) * Math.PI * 2;
    const p = profileFn(theta, 1);
    topRingPts.push(p);
    sumX += p.x;
    sumY += p.y;
    sumZ += p.z;
  }
  const topCenter = pushVert(sumX / radialSegs, sumY / radialSegs + 0.008, sumZ / radialSegs);
  const topRim = topRingPts.map((p) => pushVert(p.x, p.y, p.z));
  for (let i = 0; i < radialSegs; i++) {
    const next = (i + 1) % radialSegs;
    indices.push(topCenter, topRim[i], topRim[next]);
  }

  // Watertight bottom cap
  const botRingPts = [];
  let bX = 0;
  let bY = 0;
  let bZ = 0;
  for (let i = 0; i < radialSegs; i++) {
    const theta = (i / radialSegs) * Math.PI * 2;
    const p = profileFn(theta, 0);
    botRingPts.push(p);
    bX += p.x;
    bY += p.y;
    bZ += p.z;
  }
  const botCenter = pushVert(bX / radialSegs, bY / radialSegs, bZ / radialSegs);
  const botRim = botRingPts.map((p) => pushVert(p.x, p.y, p.z));
  for (let i = 0; i < radialSegs; i++) {
    const next = (i + 1) % radialSegs;
    indices.push(botCenter, botRim[next], botRim[i]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Classic WWII Soviet round headlamp with protective top hood & warm lens (KV-2 1:1 scale).
 */
function addSovietHeadlamp(parent, x, y, z, bodyMat, steelMat) {
  const g = new THREE.Group();
  g.position.set(x, y, z);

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
 * External Soviet horizontal cylindrical MDSh / fuel drums mounted along rear hull sides
 * with stamped end rims, twin steel tie-down straps, hull brackets, and filler plugs.
 */
function addSovietFuelDrums(parent, xAbs, y, zPositions, bodyMat, trimMat, steelMat, radius = 0.16, len = 0.72) {
  for (const side of [-1, 1]) {
    for (const dz of zPositions) {
      const drum = new THREE.Group();
      drum.position.set(side * xAbs, y, dz);

      const tank = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 14), bodyMat);
      tank.rotation.x = Math.PI / 2;
      tank.castShadow = true;
      tank.receiveShadow = true;
      drum.add(tank);

      // Stamped steel end-cap rings
      for (const ez of [-len * 0.46, len * 0.46]) {
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius + 0.014, radius + 0.014, 0.042, 14), trimMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.z = ez;
        drum.add(rim);
      }

      // Twin mounting straps & hull support brackets
      for (const sz of [-len * 0.28, len * 0.28]) {
        const strap = new THREE.Mesh(new THREE.CylinderGeometry(radius + 0.018, radius + 0.018, 0.038, 14), steelMat);
        strap.rotation.x = Math.PI / 2;
        strap.position.z = sz;
        drum.add(strap);

        const mount = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.05), steelMat);
        mount.position.set(-side * (radius * 0.85), -radius * 0.45, sz);
        drum.add(mount);
      }

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.04, 8), steelMat);
      cap.position.set(0, radius + 0.014, 0);
      drum.add(cap);

      parent.add(drum);
    }
  }
}

/**
 * Adds a Soviet circular turret hatch (open with dark recessed interior + flipped lid,
 * or closed with dome & grab handle).
 */
function addSovietRoundHatch(parent, x, y, z, radius, bodyMat, rimMat, darkMat, { open = false, lidDir = 'back', cupolaH = 0.055 } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.06, cupolaH, 18), rimMat);
  collar.position.y = cupolaH * 0.5;
  collar.castShadow = true;
  g.add(collar);

  if (open) {
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.82, radius * 0.82, cupolaH + 0.018, 16), darkMat);
    hole.position.y = cupolaH * 0.5;
    g.add(hole);

    const lid = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.88, radius * 0.88, 0.048, 16), bodyMat);
    if (lidDir === 'front') {
      lid.position.set(0, cupolaH + radius * 0.78, radius * 0.96);
      lid.rotation.x = 1.18;
    } else if (lidDir === 'left') {
      lid.position.set(-radius * 0.96, cupolaH + radius * 0.78, 0);
      lid.rotation.z = 1.18;
    } else {
      lid.position.set(0, cupolaH + radius * 0.78, -radius * 0.96);
      lid.rotation.x = -1.18;
    }
    lid.castShadow = true;
    g.add(lid);
  } else {
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.86, radius * 0.94, 0.05, 16), bodyMat);
    dome.position.y = cupolaH + 0.022;
    dome.castShadow = true;
    g.add(dome);

    const handle = new THREE.Mesh(new THREE.BoxGeometry(radius * 0.55, 0.032, 0.038), rimMat);
    handle.position.set(0, cupolaH + 0.062, 0);
    g.add(handle);
  }

  parent.add(g);
  return g;
}

/**
 * Adds a Soviet armored commander's cupola with vision-slit perimeter blocks,
 * dark open interior, and flipped-back armored hatch lid.
 */
function addSovietCupola(parent, x, y, z, radius, height, bodyMat, rimMat, darkMat, slitCount = 5) {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  const drum = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.07, height, 20), rimMat);
  drum.position.y = height * 0.5;
  drum.castShadow = true;
  g.add(drum);

  const hole = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.78, radius * 0.78, height + 0.02, 18), darkMat);
  hole.position.y = height * 0.5;
  g.add(hole);

  // Armored perimeter vision slits around cupola ring
  for (let i = 0; i < slitCount; i++) {
    const a = (i / slitCount) * Math.PI * 2;
    const bx = Math.sin(a) * (radius * 0.98);
    const bz = Math.cos(a) * (radius * 0.98);
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.04, 0.05), darkMat);
    slit.position.set(bx, height * 0.62, bz);
    slit.rotation.y = a;
    g.add(slit);
  }

  // Flipped-back heavy hatch lid
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.86, radius * 0.86, 0.048, 18), bodyMat);
  lid.position.set(0, height + radius * 0.72, -radius * 0.92);
  lid.rotation.x = -1.24;
  lid.castShadow = true;
  g.add(lid);

  parent.add(g);
  return g;
}

/**
 * Adds Soviet infantry grab handrails along turret sides.
 */
function addTurretHandrails(parent, sideX, y, zFront, zRear, mat, tiltZ = 0.2) {
  const len = Math.abs(zFront - zRear);
  const zMid = (zFront + zRear) * 0.5;
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, len, 6), mat);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(side * sideX, y, zMid);
    parent.add(rail);

    for (const pz of [zFront - 0.08, zRear + 0.08]) {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 6), mat);
      stand.rotation.z = Math.PI / 2 + side * tiltZ;
      stand.position.set(side * (sideX - 0.045), y, pz);
      parent.add(stand);
    }
  }
}

/**
 * Places a crisp upright Soviet Red Star cleanly flush on a sloped/angled turret face
 * using 'YXZ' Euler ordering so `slopeRad` leans the decal backward onto the sloped
 * armor without rotating the star in its own plane.
 */
function addSlopedSovietRedStar(parent, x, y, z, size, yawRad, slopeRad) {
  const star = addSovietRedStar(parent, x, y, z, size, 'front');
  star.rotation.order = 'YXZ';
  star.rotation.set(-slopeRad, yawRad, 0);
  return star;
}

/**
 * Adds a triangular welded steel KV-style fender support gusset bracket.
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
 * Adds a rear ball-mounted DT machine gun to heavy tank turret bustles (KV-1, IS-2).
 */
function addRearBallMg(parent, x, y, z, steelMat, darkMat) {
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), steelMat);
  ball.position.set(x, y, z);
  parent.add(ball);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.17, 0.07, 12), darkMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(x, y, z + 0.04);
  parent.add(collar);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.36, 8), steelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(x, y, z - 0.2);
  parent.add(barrel);
}

/**
 * Shared T-34 Chassis Builder (used by both T-34-76 Model 1943 and T-34-85 Model 1944):
 * - True 1:1 KV-2-anchored footprint: 4.36 L (z = -2.18..+2.18) x 3.16 W, deck y = 1.36 u
 * - Iconic straight 60° continuous sloped upper glacis + short lower glacis V-nose
 * - Sloped upper hull sides (±1.46 -> ±1.06) overhanging 5 Christie road wheels (returnRollers: 0)
 * - Sloped rear transmission plate with round access hatch & twin angled exhaust cowls
 * - Flush driver's hatch (front-left glacis), armored ball bow MG (front-right glacis)
 * - Left hull headlamp, tow hooks, spare track links on nose, 2 external fuel drums per side
 * - Rectangular central radiator louver grille + rear air intake grate behind turret
 */
function buildT34HullBase(e, mats) {
  const { oliveMain, oliveDark, oliveLight, steelMat, darkMat, rustMat } = mats;

  // 5 Christie road wheels, rear drive sprocket, zero return rollers!
  // Sleek historic T-34 L:W stance: L = 4.36 u x outer fender W = 2.42 u (L:W = 1.80:1, real 2.03:1)
  addDetailedTrackRun(e, {
    trackX: 0.98,
    trackW: 0.42,
    length: 4.2,
    trackTopY: 0.86,
    wheelCount: 5,
    wheelR: 0.33,
    returnRollers: 0,
    rearDrive: true,
    fenderColor: mats.fenderColor,
    wheelColor: mats.wheelColor,
  });

  // Lower hull tub (width = 1.54 -> ±0.77 flush to inner track edge 0.77, sharp V-nose prow z = +2.18)
  const lowerProfile = [
    [-1.92, 0.32],
    [1.86, 0.32],
    [2.18, 0.82],
    [-2.1, 0.82],
  ];
  const lowerHull = new THREE.Mesh(createSideExtrudeGeo(lowerProfile, 1.54), oliveDark);
  lowerHull.castShadow = true;
  lowerHull.receiveShadow = true;
  e.root.add(lowerHull);

  // Upper sloped T-34 armored superstructure: y = 0.82 -> hull deck y = 1.28 (height = 0.46)
  // Continuous 60° front glacis (dz = 0.82, dy = 0.46 -> 60.7° from vertical!), sloped sides ±1.14 -> ±0.84!
  const upperHullGeo = createLoftedArmorGeo(
    [
      [-1.14, -2.1],
      [1.14, -2.1],
      [1.14, 2.18],
      [-1.14, 2.18],
    ],
    [
      [-0.84, -1.74],
      [0.84, -1.74],
      [0.84, 1.36],
      [-0.84, 1.36],
    ],
    0.46
  );
  const upperHull = new THREE.Mesh(upperHullGeo, oliveMain);
  upperHull.position.y = 0.82;
  upperHull.castShadow = true;
  upperHull.receiveShadow = true;
  e.root.add(upperHull);

  // Iconic T-34 interlocking front nose weld beam along prow edge
  const noseBeam = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.068, 0.08), oliveDark);
  noseBeam.position.set(0, 0.82, 2.18);
  e.root.add(noseBeam);

  // Front glacis slope angle: atan2(0.46, 0.82) = 0.511 rad (~60.7° from vertical)
  const glacisRotX = Math.atan2(0.46, 0.82);

  // Flush driver's armored hatch on front-LEFT (+X) glacis + twin periscope hood covers
  const driverHatch = new THREE.Group();
  driverHatch.position.set(0.32, 1.092, 1.71);
  driverHatch.rotation.x = glacisRotX;
  const hatchPlate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.052, 0.42), oliveDark);
  hatchPlate.castShadow = true;
  driverHatch.add(hatchPlate);
  for (const px of [-0.095, 0.095]) {
    const periscope = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.048, 0.072), oliveMain);
    periscope.position.set(px, 0.04, 0.065);
    driverHatch.add(periscope);
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.022, 0.024), darkMat);
    slit.position.set(px, 0.042, 0.102);
    driverHatch.add(slit);
  }
  e.root.add(driverHatch);

  // Armored ball bow MG on front-RIGHT (-X) glacis
  const mgMount = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.155, 0.09, 12), oliveDark);
  mgMount.rotation.x = glacisRotX;
  mgMount.position.set(-0.38, 1.072, 1.75);
  e.root.add(mgMount);

  const mgBall = new THREE.Mesh(new THREE.SphereGeometry(0.098, 12, 10), steelMat);
  mgBall.position.set(-0.38, 1.08, 1.79);
  e.root.add(mgBall);

  const bowMg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.3, 8), steelMat);
  bowMg.rotation.x = Math.PI / 2;
  bowMg.position.set(-0.38, 1.08, 1.95);
  e.root.add(bowMg);

  // Classic Soviet headlamp mounted on LEFT (+X) front hull cheek
  addSovietHeadlamp(e.root, 0.96, 1.16, 1.4, oliveDark, steelMat);

  // Heavy front & rear tow hooks + spare track links bolted across lower nose glacis
  addTowHooks(e.root, 0.68, 0.8, 2.22, steelMat);
  addTowHooks(e.root, 0.68, 0.8, -2.14, steelMat);
  addSpareTrackRow(e.root, 0, 0.945, 1.98, 4, glacisRotX, 0, 0.94);

  // 3 compact U-shaped hull side handrails along both sloped upper hull sides (Munster #0159!)
  for (const side of [-1, 1]) {
    for (const hz of [0.82, 0.3, -0.22]) {
      const hr = new THREE.Group();
      hr.position.set(side * 0.94, 1.15, hz);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.36, 8), steelMat);
      bar.rotation.x = Math.PI / 2;
      bar.position.x = side * 0.065;
      hr.add(bar);
      for (const pz of [-0.16, 0.16]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 6), steelMat);
        post.rotation.z = Math.PI / 2;
        post.position.set(side * 0.025, 0, pz);
        hr.add(post);
      }
      e.root.add(hr);
    }
  }

  // Sloped rear transmission plate: round bolted access hatch + twin angled armored exhaust cowls
  const rearSlopeRotX = -Math.atan2(0.46, 0.36);
  const rearHatch = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.065, 18), oliveDark);
  rearHatch.rotation.x = rearSlopeRotX;
  rearHatch.position.set(0, 1.05, -1.93);
  e.root.add(rearHatch);

  const rearHatchCap = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.075, 18), oliveMain);
  rearHatchCap.rotation.x = rearSlopeRotX;
  rearHatchCap.position.set(0, 1.056, -1.936);
  e.root.add(rearHatchCap);

  // Twin iconic T-34 angled rear exhaust pipe shrouds + dark exhaust nozzles
  for (const side of [-1, 1]) {
    const exGroup = new THREE.Group();
    exGroup.position.set(side * 0.5, 1.08, -1.94);

    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.17, 0.28), oliveDark);
    shroud.rotation.x = 0.35;
    shroud.castShadow = true;
    exGroup.add(shroud);

    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.07, 0.28, 10), rustMat);
    pipe.rotation.x = Math.PI / 2 - 0.3;
    pipe.position.set(0, -0.022, -0.12);
    exGroup.add(pipe);

    const tip = new THREE.Mesh(new THREE.CircleGeometry(0.048, 8), darkMat);
    tip.rotation.y = Math.PI;
    tip.rotation.x = 0.3;
    tip.position.set(0, -0.064, -0.26);
    exGroup.add(tip);

    e.root.add(exGroup);
  }

  // External horizontal cylindrical fuel drums along rear upper hull sides (2 per side!)
  addSovietFuelDrums(e.root, 1.09, 1.17, [-0.74, -1.52], oliveMain, oliveDark, steelMat, 0.145, 0.68);

  // =========================================================================
  // AUTHENTIC T-34 ENGINE DECK (verified vs Sinsheim rear 3/4 & UTZ 1943 Top.png):
  //   1) Central raised rectangular armored engine access hatch (solid 4BO olive + ribs)
  //   2) Solid flanking olive engine-bay deck panels
  //   3) Slotted side air-intake louver strips along outer left & right deck shoulders
  //   4) Wide flat 3-bay rectangular rear transmission intake mesh grille + corner grab loops
  // =========================================================================
  // 1) Central raised hinged engine access hatch directly behind turret
  const centerHatchFrame = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.055, 0.84), oliveDark);
  centerHatchFrame.position.set(0, 1.3, -0.84);
  centerHatchFrame.castShadow = true;
  e.root.add(centerHatchFrame);

  const centerHatchLid = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.05, 0.76), oliveLight);
  centerHatchLid.position.set(0, 1.32, -0.84);
  centerHatchLid.castShadow = true;
  e.root.add(centerHatchLid);

  for (const rx of [-0.14, 0.14]) {
    const bead = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.022, 0.66), oliveDark);
    bead.position.set(rx, 1.35, -0.84);
    e.root.add(bead);
  }

  // 2) Flanking solid olive deck covers + 3) Slotted outer-shoulder air-intake louvers
  for (const side of [-1, 1]) {
    const sideDeck = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.035, 0.8), oliveMain);
    sideDeck.position.set(side * 0.54, 1.292, -0.84);
    e.root.add(sideDeck);

    const louverHood = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.042, 0.62), oliveDark);
    louverHood.position.set(side * 0.79, 1.285, -0.86);
    louverHood.rotation.z = -side * 0.52;
    e.root.add(louverHood);

    for (let s = -3; s <= 3; s++) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.046), darkMat);
      slot.position.set(side * 0.81, 1.294, -0.86 + s * 0.082);
      slot.rotation.z = -side * 0.52;
      e.root.add(slot);
    }
  }

  // 4) Wide flat 3-bay rectangular rear transmission air-intake mesh grille (z = -1.48)
  const intakeFrame = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.052, 0.34), oliveDark);
  intakeFrame.position.set(0, 1.296, -1.48);
  e.root.add(intakeFrame);

  const intakeRecess = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.038, 0.24), darkMat);
  intakeRecess.position.set(0, 1.312, -1.48);
  e.root.add(intakeRecess);

  for (const rx of [-0.34, 0.34]) {
    const divBar = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.05, 0.26), oliveMain);
    divBar.position.set(rx, 1.318, -1.48);
    e.root.add(divBar);
  }
  for (const tz of [-0.06, 0.06]) {
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.036, 0.026), oliveDark);
    crossBar.position.set(0, 1.32, -1.48 + tz);
    e.root.add(crossBar);
  }

  for (const side of [-1, 1]) {
    const grab = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.055, 0.14), steelMat);
    grab.position.set(side * 0.65, 1.32, -1.48);
    e.root.add(grab);
  }

  // Fender stowage box on exposed LEFT (+X) front fender shelf
  const fenderBox = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.17, 0.68), oliveDark);
  fenderBox.position.set(1.08, 1.07, 0.64);
  fenderBox.castShadow = true;
  e.root.add(fenderBox);
}

// ============================================================================
// 1. T-34-76 MODEL 1943 — HEXAGONAL ("GAIKA") TURRET & 76.2mm F-34
//    Verified vs Munster #0158/#0159, Sinsheim rear, & UTZ 1943 Top.png:
//    - Sleek T-34 hull: 4.36 L x 2.42 W (L:W = 1.80:1, deck y = 1.28 u)
//    - Low broad hexagonal turret: L = 1.72 x W = 1.38 x H = 0.64 (H:L = 0.37:1!)
//    - Single-facet rear-side handrail (never crosses the hexagonal corner!)
//    - Right-side sloped hull whip antenna pot just behind front glacis seam!
// ============================================================================
export function buildT34_76Model(e) {
  // Winter 1943-44 Zhitomir chalk / slaked-lime winter whitewash over 4BO olive
  const mats = makeSovietPalette(e, 'winter_wash');
  const { oliveMain, oliveDark, oliveLight, steelMat, darkMat, boreMat } = mats;

  buildT34HullBase(e, mats);

  // Authentic T-34-76 Model 1943 Radio Whip Antenna Pot mounted on a welded side bracket
  // on the UPPER-RIGHT (-X) sloped hull side wall just behind the front glacis seam
  // (matches Panzermuseum_Munster_2010_0159.JPG & UTZ Top.png!)
  const antMount = new THREE.Group();
  antMount.position.set(-1.02, 1.14, 1.24);
  const antBracket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.14), oliveDark);
  antBracket.position.set(0.04, -0.02, 0);
  antMount.add(antBracket);
  const antPot = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.15, 12), oliveDark);
  antPot.position.set(-0.04, 0.04, 0);
  antPot.castShadow = true;
  antMount.add(antPot);
  const antRubber = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.046, 0.1, 10), darkMat);
  antRubber.position.set(-0.04, 0.15, 0);
  antMount.add(antRubber);
  e.root.add(antMount);
  addWhipAntenna(e.root, -1.06, 1.32, 1.24, 1.65);

  // Turret pivot seated forward-mid at z = +0.34, y = 1.28
  e.turret.position.set(0, 1.28, 0.34);
  e.root.add(e.turret);

  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.07, 20), oliveDark);
  ring.position.y = 0.025;
  e.turret.add(ring);

  // Authentic LOW, ELONGATED Hexagonal ("Gaika") Turret (L = 1.72, W = 1.38, H = 0.64 -> H:L = 0.37:1!):
  // Widest corners sit forward-of-center (z = +0.12) beside the twin round hatches,
  // tapering cleanly rearward to the narrower rear plate (z = -0.92)!
  const hexBot = [
    [-0.36, -0.92], // 0: rear-right
    [0.36, -0.92],  // 1: rear-left
    [0.69, 0.12],   // 2: mid-front-left widest corner
    [0.44, 0.8],    // 3: front-left
    [-0.44, 0.8],   // 4: front-right
    [-0.69, 0.12],  // 5: mid-front-right widest corner
  ];
  const hexTop = [
    [-0.28, -0.78],
    [0.28, -0.78],
    [0.54, 0.1],
    [0.34, 0.64],
    [-0.34, 0.64],
    [-0.54, 0.1],
  ];
  const hexH = 0.64; // Roof at y_world = 1.28 + 0.04 + 0.64 = 1.96 u!
  const hexTurretGeo = createLoftedArmorGeo(hexBot, hexTop, hexH);
  const turretBody = new THREE.Mesh(hexTurretGeo, oliveMain);
  turretBody.position.y = 0.04;
  turretBody.castShadow = true;
  turretBody.receiveShadow = true;
  e.turret.add(turretBody);

  // Subtle welded roof rim cap (top y_world = 1.99)
  const roofCap = new THREE.Mesh(
    createLoftedArmorGeo(
      hexTop.map(([x, z]) => [x * 0.96, z * 0.96]),
      hexTop.map(([x, z]) => [x * 0.91, z * 0.92]),
      0.035
    ),
    oliveLight
  );
  roofCap.position.y = 0.675;
  e.turret.add(roofCap);

  // Twin side-by-side round Model 1943 roof hatches ("Mickey Mouse" layout!)
  // Left hatch (+X) open so Guards Husky faces +Z unobstructed; right hatch (-X) closed!
  addSovietRoundHatch(e.turret, 0.24, 0.705, 0.04, 0.21, oliveMain, oliveDark, darkMat, {
    open: true,
    lidDir: 'back',
    cupolaH: 0.048,
  });
  addSovietRoundHatch(e.turret, -0.24, 0.705, 0.04, 0.205, oliveMain, oliveDark, darkMat, {
    open: false,
    cupolaH: 0.045,
  });

  // Forward-left gunner periscope & centered rear dome ventilator (matches Top.png!)
  const periscope = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.12), oliveDark);
  periscope.position.set(0.2, 0.74, 0.42);
  e.turret.add(periscope);

  const ventBase = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.145, 0.045, 14), oliveDark);
  ventBase.position.set(0, 0.72, -0.44);
  e.turret.add(ventBase);
  const ventDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.125, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    oliveMain
  );
  ventDome.scale.set(1, 0.55, 1);
  ventDome.position.set(0, 0.74, -0.44);
  e.turret.add(ventDome);

  // Exact surface point & outward normal on a hexagonal turret facet
  const facetFrame = (b0, b1, t0, t1, u, v, sideSign) => {
    const bx = b0[0] + (b1[0] - b0[0]) * u;
    const bz = b0[1] + (b1[1] - b0[1]) * u;
    const tx = t0[0] + (t1[0] - t0[0]) * u;
    const tz = t0[1] + (t1[1] - t0[1]) * u;
    const px = bx + (tx - bx) * v;
    const py = 0.04 + hexH * v;
    const pz = bz + (tz - bz) * v;
    const edgeH = new THREE.Vector3(b1[0] - b0[0], 0, b1[1] - b0[1]).normalize();
    const edgeV = new THREE.Vector3(tx - bx, hexH, tz - bz).normalize();
    const norm = new THREE.Vector3().crossVectors(edgeV, edgeH).normalize();
    if (Math.sign(norm.x) !== sideSign) norm.negate();
    return { pos: new THREE.Vector3(px, py, pz), norm, tangent: edgeH };
  };

  // Single-facet details on BOTH sides of the hexagonal turret (verified vs Munster #0159!):
  // - Front-side cheek facet (2->3 left, 4->5 right): Red Star + vision slit + pistol port plug!
  // - Rear-side facet (1->2 left, 5->0 right): SINGLE horizontal handrail strictly on ONE facet!
  for (const side of [-1, 1]) {
    const fb0 = side > 0 ? hexBot[2] : hexBot[4];
    const fb1 = side > 0 ? hexBot[3] : hexBot[5];
    const ft0 = side > 0 ? hexTop[2] : hexTop[4];
    const ft1 = side > 0 ? hexTop[3] : hexTop[5];

    const starF = facetFrame(fb0, fb1, ft0, ft1, side > 0 ? 0.48 : 0.52, 0.54, side);
    const starYaw = Math.atan2(starF.norm.x, starF.norm.z);
    const starSlope = Math.asin(Math.max(-0.9, Math.min(0.9, starF.norm.y)));
    addSlopedSovietRedStar(
      e.turret,
      starF.pos.x + starF.norm.x * 0.014,
      starF.pos.y + starF.norm.y * 0.014,
      starF.pos.z + starF.norm.z * 0.014,
      0.32,
      starYaw,
      starSlope
    );

    const slitF = facetFrame(fb0, fb1, ft0, ft1, side > 0 ? 0.24 : 0.76, 0.62, side);
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.032, 0.045), darkMat);
    slit.position.copy(slitF.pos).addScaledVector(slitF.norm, 0.012);
    slit.rotation.order = 'YXZ';
    slit.rotation.set(-starSlope, starYaw, 0);
    e.turret.add(slit);

    const portF = facetFrame(fb0, fb1, ft0, ft1, side > 0 ? 0.24 : 0.76, 0.36, side);
    const port = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.05, 8), oliveDark);
    port.position.copy(portF.pos).addScaledVector(portF.norm, 0.015);
    port.rotation.z = Math.PI / 2;
    e.turret.add(port);

    // Rear-side facet ONLY: Single horizontal tubular grab rail seated strictly on ONE facet!
    const rb0 = side > 0 ? hexBot[1] : hexBot[5];
    const rb1 = side > 0 ? hexBot[2] : hexBot[0];
    const rt0 = side > 0 ? hexTop[1] : hexTop[5];
    const rt1 = side > 0 ? hexTop[2] : hexTop[0];

    const railA = facetFrame(rb0, rb1, rt0, rt1, 0.22, 0.68, side);
    const railB = facetFrame(rb0, rb1, rt0, rt1, 0.78, 0.68, side);
    const pA = railA.pos.clone().addScaledVector(railA.norm, 0.075);
    const pB = railB.pos.clone().addScaledVector(railB.norm, 0.075);
    const railDir = new THREE.Vector3().subVectors(pB, pA);
    const railLen = railDir.length();
    const railMid = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);

    const railBar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, railLen + 0.04, 8), steelMat);
    railBar.position.copy(railMid);
    railBar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), railDir.clone().normalize());
    e.turret.add(railBar);

    for (const endF of [railA, railB]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.095, 6), steelMat);
      post.position.copy(endF.pos).addScaledVector(endF.norm, 0.038);
      post.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), endF.norm);
      e.turret.add(post);
    }
  }

  // Rear turret plate welded crew brackets (matches Sinsheim rear photo!)
  for (const bx of [-0.14, 0.14]) {
    const brk = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.032, 0.055), oliveDark);
    brk.position.set(bx, 0.34, -0.88);
    e.turret.add(brk);
  }

  // Rounded cast front mantlet shield & boxy F-34 recoil housing (matches Munster #0159!)
  const mantletDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.56, 16), oliveDark);
  mantletDrum.rotation.z = Math.PI / 2;
  mantletDrum.position.set(0, 0.36, 0.76);
  mantletDrum.castShadow = true;
  e.turret.add(mantletDrum);

  const recoilHood = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 0.38), oliveMain);
  recoilHood.position.set(0, 0.36, 0.88);
  recoilHood.castShadow = true;
  e.turret.add(recoilHood);

  // Coaxial DT machine gun port on right of mantlet
  const coax = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.2, 8), steelMat);
  coax.rotation.x = Math.PI / 2;
  coax.position.set(-0.2, 0.36, 0.94);
  e.turret.add(coax);

  // Recoiling 76.2mm F-34 Gun Barrel (overhangs +0.65 u past hull nose z = +2.18 -> world z = +2.83!)
  e.barrelGroup = new THREE.Group();
  e.barrelGroup.position.set(0, 0.36, 0.9); // World pivot z = 0.34 + 0.90 = 1.24
  e.turret.add(e.barrelGroup);

  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.104, 0.78, 14), oliveMain);
  sleeve.rotation.x = Math.PI / 2;
  sleeve.position.z = 0.14;
  sleeve.castShadow = true;
  e.barrelGroup.add(sleeve);

  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.056, 1.3, 16), steelMat);
  tube.rotation.x = Math.PI / 2;
  tube.position.z = 0.94; // Tip at z_local = 1.59 -> world z = 1.24 + 1.59 = 2.83 (+0.65 u past nose!)
  tube.castShadow = true;
  e.barrelGroup.add(tube);

  const bore = new THREE.Mesh(new THREE.CircleGeometry(0.034, 12), boreMat);
  bore.position.z = 1.594;
  e.barrelGroup.add(bore);

  e.muzzle.position.set(0, 0, 1.6);
  e.barrelGroup.add(e.muzzle);

  // Guards Husky commander (scale 0.78) peeking naturally out of the left (+X) open turret hatch!
  const husky = buildPlushSovietHusky();
  husky.scale.setScalar(0.78);
  husky.position.set(0.24, 0.94, 0.04);
  e.turret.add(husky);
  e.commanderHead = husky;
}

/**
 * Builds a closed clockwise 2D rounded-corner polygon polyline (XZ) from vertex list + fillet radii,
 * returning evenly-indexed perimeter samples starting at front-center (0, +zFront) going clockwise
 * (+X left -> -Z rear -> -X right -> +Z front) to match `createCastTurretGeo` winding.
 */
function buildRoundedHexPlanform(verts, fillets, segsPerEdge = 6, segsPerCorner = 6) {
  const n = verts.length;
  const raw = [];
  const pushUnique = (x, z) => {
    if (raw.length > 0) {
      const prev = raw[raw.length - 1];
      if (Math.hypot(x - prev[0], z - prev[1]) < 1e-4) return;
    }
    raw.push([x, z]);
  };

  for (let i = 0; i < n; i++) {
    const prev = verts[(i - 1 + n) % n];
    const curr = verts[i];
    const next = verts[(i + 1) % n];
    const r = fillets[i];

    const vInX = prev[0] - curr[0];
    const vInZ = prev[1] - curr[1];
    const lenIn = Math.hypot(vInX, vInZ);
    const vOutX = next[0] - curr[0];
    const vOutZ = next[1] - curr[1];
    const lenOut = Math.hypot(vOutX, vOutZ);

    const dIn = Math.min(r, lenIn * 0.46);
    const dOut = Math.min(r, lenOut * 0.46);

    const pIn = [curr[0] + (vInX / lenIn) * dIn, curr[1] + (vInZ / lenIn) * dIn];
    const pOut = [curr[0] + (vOutX / lenOut) * dOut, curr[1] + (vOutZ / lenOut) * dOut];

    // Quadratic Bezier rounded cast corner around `curr`
    for (let s = 0; s <= segsPerCorner; s++) {
      const t = s / segsPerCorner;
      const omt = 1 - t;
      const x = omt * omt * pIn[0] + 2 * omt * t * curr[0] + t * t * pOut[0];
      const z = omt * omt * pIn[1] + 2 * omt * t * curr[1] + t * t * pOut[1];
      pushUnique(x, z);
    }

    // Straight-ish cast wall segment to next corner's entry point
    const nextNext = verts[(i + 2) % n];
    const nInX = curr[0] - next[0];
    const nInZ = curr[1] - next[1];
    const nLenIn = Math.hypot(nInX, nInZ);
    const nDIn = Math.min(fillets[(i + 1) % n], nLenIn * 0.46);
    const nextPIn = [next[0] + (nInX / nLenIn) * nDIn, next[1] + (nInZ / nLenIn) * nDIn];

    for (let s = 1; s < segsPerEdge; s++) {
      const t = s / segsPerEdge;
      const x = pOut[0] + (nextPIn[0] - pOut[0]) * t;
      const z = pOut[1] + (nextPIn[1] - pOut[1]) * t;
      pushUnique(x, z);
    }
  }
  return raw;
}

/**
 * Resamples a closed 2D polyline to exact `count` uniform arc-length samples starting near (0, +z).
 */
function resampleClosedPlanform(pts, count = 72) {
  const n = pts.length;
  // Find point closest to front-center (x ≈ 0, z > 0) to start cleanly at front
  let startIdx = 0;
  let bestScore = -1e9;
  for (let i = 0; i < n; i++) {
    const score = pts[i][1] - Math.abs(pts[i][0]) * 4.0;
    if (score > bestScore) {
      bestScore = score;
      startIdx = i;
    }
  }

  const ordered = [];
  for (let i = 0; i < n; i++) ordered.push(pts[(startIdx + i) % n]);

  const cum = [0];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = ordered[i];
    const b = ordered[(i + 1) % n];
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    cum.push(total);
  }

  const out = [];
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const target = (k / count) * total;
    while (seg < n - 1 && cum[seg + 1] < target) seg++;
    const segLen = cum[seg + 1] - cum[seg] || 1e-6;
    const t = (target - cum[seg]) / segLen;
    const a = ordered[seg];
    const b = ordered[(seg + 1) % n];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

// ============================================================================
// 2. T-34-85 MODEL 1944 — SCULPTED ROUNDED-HEXAGONAL CAST TURRET & FLUSH ZiS-S-53
//    Verified vs 4-view blueprint (the-blueprints.com), o5m6.de top-down plans,
//    Bovington Tank Museum #2334 mantlet close-up, Kubinka #35 side profile, & net-maquettes:
//    - Sleek T-34 hull: 4.36 L x 2.42 W (deck y = 1.28)
//    - Large rounded-hexagonal cast turret: 2.18 L x 1.82 W x 0.78 H (L:W = 1.20:1, H:L = 0.36:1)
//    - Flush curved ZiS-S-53 gun mantlet seamlessly integrated into cast front cheeks
//    - Lower cast undercut + rear bustle overhang clearing engine deck cleanly at 360°
//    - Roof y = 2.10, cupola top ~2.25, muzzle world z = +3.68 (+1.50 u overhang)
// ============================================================================
export function buildT34_85Model(e) {
  // 1944 Operation Bagration NKO Summer 3-Color (4BO + 6K brown + 7K ochre)
  const mats = makeSovietPalette(e, 'summer_tri');
  const { oliveMain, oliveDark, oliveLight, steelMat, darkMat, boreMat } = mats;

  buildT34HullBase(e, mats);

  // Authentic T-34-85 Model 1944 armored radio antenna pot on UPPER-RIGHT (-X) hull side wall
  // just ahead of the turret (verified vs o5m6.de top-down plan & Kubinka #35 side profile!)
  const antMount = new THREE.Group();
  antMount.position.set(-1.02, 1.14, 1.24);
  const antBracket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.14), oliveDark);
  antBracket.position.set(0.04, -0.02, 0);
  antMount.add(antBracket);
  const antPot = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.15, 12), oliveDark);
  antPot.position.set(-0.04, 0.04, 0);
  antPot.castShadow = true;
  antMount.add(antPot);
  const antRubber = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.046, 0.1, 10), darkMat);
  antRubber.position.set(-0.04, 0.15, 0);
  antMount.add(antRubber);
  const antWhip = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.015, 1.85, 6), steelMat);
  antWhip.position.set(-0.04, 1.07, 0);
  antMount.add(antWhip);
  e.root.add(antMount);

  // Enlarged 1,600mm turret ring seated at z = +0.36, y = 1.28
  e.turret.position.set(0, 1.28, 0.36);
  e.root.add(e.turret);

  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.73, 0.77, 0.09, 28), oliveDark);
  ring.position.y = 0.04;
  e.turret.add(ring);

  // -------------------------------------------------------------------------
  // SCULPTED ROUNDED-HEXAGONAL T-34-85 CAST TURRET (72 radial x 16 vertical)
  // Refined against Kubinka #35 side profile, Bovington #2334 front mantlet,
  // 4-view blueprint (the-blueprints.com), & o5m6.de top-down plan:
  //   - Crisp straight-sloped cast walls + broad flat welded roof (NOT a dome!)
  //   - Unmistakable 6-sided rounded hexagon:
  //       Front brow W = 0.96, Max shoulder W = 1.88 (at z = -0.10), Rear bustle W = 1.12
  //       Total L = 2.24 (z = -1.18..+1.06), Total H = 0.72 (H:L = 0.321:1, roof y_world = 2.04)
  // -------------------------------------------------------------------------
  const hexVerts = [
    [0.48, 1.0], // V0: Front-Left rounded cheek corner
    [0.94, -0.1], // V1: Mid-Left widest hexagonal shoulder (flanking cupola)
    [0.56, -1.16], // V2: Rear-Left squared-off rounded bustle corner
    [-0.56, -1.16], // V3: Rear-Right squared-off rounded bustle corner
    [-0.94, -0.1], // V4: Mid-Right widest hexagonal shoulder (flanking loader hatch)
    [-0.48, 1.0], // V5: Front-Right rounded cheek corner
  ];
  const hexFillets = [0.2, 0.22, 0.18, 0.18, 0.22, 0.2];
  const planSamples = resampleClosedPlanform(buildRoundedHexPlanform(hexVerts, hexFillets, 7, 6), 72);

  // Subtle realistic cast front nose sweep (+0.06 -> z = +1.06) & subtle rear bustle bow (-0.02 -> z = -1.18)
  const sculptedPlan = planSamples.map(([px, pz]) => {
    let x = px;
    let z = pz;
    if (pz > 0.78) {
      const f = Math.max(0, 1 - (px / 0.54) * (px / 0.54));
      z += 0.06 * f * f;
    } else if (pz < -0.96) {
      const r = Math.max(0, 1 - (px / 0.58) * (px / 0.58));
      z -= 0.02 * r * r;
    }
    return [x, z];
  });

  // Vertical sculpting stops: [v, yFrac, sideScale, frontScale, rearScale, ringBlend]
  // Straight-sloped cast walls (~16-18 deg) + almost-vertical rear bustle + crisp broad flat roof!
  const t3485H = 0.72;
  const vertStops = [
    [0.0, 0.0, 0.78, 0.74, 0.64, 0.84], // Circular collar seated on 1,600mm ring (y = 0.00)
    [0.09, 0.08, 0.9, 0.88, 0.84, 0.36], // Crisp lower cast undercut throat
    [0.18, 0.17, 0.99, 0.985, 0.99, 0.0], // Lower cast overhang belt (Bovington #2334!)
    [0.3, 0.29, 1.0, 1.0, 1.0, 0.0], // Peak lower cast belt width
    [0.58, 0.58, 0.935, 0.982, 0.978, 0.0], // Straight sloped cast armor wall (~17 deg)
    [0.86, 0.87, 0.865, 0.928, 0.948, 0.0], // Upper sloped cast armor wall right below roof
    [0.94, 0.955, 0.838, 0.892, 0.93, 0.0], // Tight cast bevel into flat roof
    [1.0, 1.0, 0.818, 0.865, 0.918, 0.0], // Broad flat welded roof perimeter (y = 0.72)
  ];

  const sampleVertStops = (v) => {
    if (v <= 0) return vertStops[0];
    if (v >= 1) return vertStops[vertStops.length - 1];
    for (let i = 0; i < vertStops.length - 1; i++) {
      const a = vertStops[i];
      const b = vertStops[i + 1];
      if (v >= a[0] && v <= b[0]) {
        const t = (v - a[0]) / (b[0] - a[0]);
        return a.map((av, idx) => av + (b[idx] - av) * t);
      }
    }
    return vertStops[vertStops.length - 1];
  };

  // Evaluate exact 3D sculpted turret surface point at perimeter index `idx` (0..71) and height `v` (0..1)
  const evalT3485TurretPoint = (idx, v) => {
    const [px, pz] = sculptedPlan[((idx % 72) + 72) % 72];
    const [, yFrac, sideScale, frontScale, rearScale, ringBlend] = sampleVertStops(v);

    const zScale = pz >= 0 ? frontScale : rearScale;
    let x = px * sideScale;
    let z = pz * zScale;

    // Smoothly blend the bottom throat into the circular 1,600mm turret ring (r = 0.74)
    if (ringBlend > 0) {
      const rLen = Math.hypot(px, pz) || 1;
      const cx = (px / rLen) * 0.74;
      const cz = (pz / rLen) * 0.74;
      x = x * (1 - ringBlend) + cx * ringBlend;
      z = z * (1 - ringBlend) + cz * ringBlend;
    }

    let y = yFrac * t3485H;

    // Lift underside of overhanging rear bustle cleanly above the engine hatch (clears at 360 deg!)
    if (v < 0.16 && pz < -0.55) {
      const rearFactor = Math.min(1, (-pz - 0.55) / 0.58);
      const liftFactor = (1 - v / 0.16) * rearFactor;
      y += 0.1 * liftFactor;
    }

    // Subtle crisp front brow roll right over the top edge of the flush gun mantlet
    if (v > 0.84 && pz > 0.72) {
      const fwdFactor = Math.min(1, (pz - 0.72) / 0.34);
      const topFactor = (v - 0.84) / 0.16;
      y -= 0.032 * fwdFactor * fwdFactor * topFactor;
    }

    return { x, y, z };
  };

  // Build watertight smooth-shaded sculpted T-34-85 cast turret mesh (72 x 16)
  const radialSegs = 72;
  const vertSegs = 16;
  const turretPos = [];
  const turretIdx = [];
  const pushV = (x, y, z) => {
    const idx = turretPos.length / 3;
    turretPos.push(x, y, z);
    return idx;
  };

  const rings = [];
  for (let j = 0; j <= vertSegs; j++) {
    const v = j / vertSegs;
    const rArr = [];
    for (let i = 0; i < radialSegs; i++) {
      const pt = evalT3485TurretPoint(i, v);
      rArr.push(pushV(pt.x, pt.y, pt.z));
    }
    rings.push(rArr);
  }
  for (let j = 0; j < vertSegs; j++) {
    const r0 = rings[j];
    const r1 = rings[j + 1];
    for (let i = 0; i < radialSegs; i++) {
      const next = (i + 1) % radialSegs;
      turretIdx.push(r0[i], r0[next], r1[i], r0[next], r1[next], r1[i]);
    }
  }

  // Flat welded roof cap (separate verts for crisp flat top roof shading!)
  const topPts = [];
  let sx = 0,
    sy = 0,
    sz = 0;
  for (let i = 0; i < radialSegs; i++) {
    const pt = evalT3485TurretPoint(i, 1);
    topPts.push(pt);
    sx += pt.x;
    sy += pt.y;
    sz += pt.z;
  }
  const topCenter = pushV(sx / radialSegs, t3485H + 0.003, sz / radialSegs - 0.04);
  const topRim = topPts.map((pt) => pushV(pt.x, pt.y, pt.z));
  for (let i = 0; i < radialSegs; i++) {
    const next = (i + 1) % radialSegs;
    turretIdx.push(topCenter, topRim[i], topRim[next]);
  }

  // Watertight bottom cap
  const botPts = [];
  let bx = 0,
    by = 0,
    bz = 0;
  for (let i = 0; i < radialSegs; i++) {
    const pt = evalT3485TurretPoint(i, 0);
    botPts.push(pt);
    bx += pt.x;
    by += pt.y;
    bz += pt.z;
  }
  const botCenter = pushV(bx / radialSegs, by / radialSegs, bz / radialSegs);
  const botRim = botPts.map((pt) => pushV(pt.x, pt.y, pt.z));
  for (let i = 0; i < radialSegs; i++) {
    const next = (i + 1) % radialSegs;
    turretIdx.push(botCenter, botRim[next], botRim[i]);
  }

  const turretGeo = new THREE.BufferGeometry();
  turretGeo.setAttribute('position', new THREE.Float32BufferAttribute(turretPos, 3));
  turretGeo.setIndex(turretIdx);
  turretGeo.computeVertexNormals();

  const turretBody = new THREE.Mesh(turretGeo, oliveMain);
  turretBody.position.y = 0.04;
  turretBody.castShadow = true;
  turretBody.receiveShadow = true;
  e.turret.add(turretBody);

  // Subtle recessed welded flat-roof hexagonal perimeter seam (matches o5m6.de & #300 roof detail!)
  const roofWeldPts = [];
  for (let i = 0; i < radialSegs; i++) {
    const pt = topPts[i];
    if (pt.z < 0.72) {
      roofWeldPts.push(new THREE.Vector3(pt.x * 0.92, 0.04 + t3485H + 0.004, pt.z * 0.92));
    }
  }
  if (roofWeldPts.length > 4) {
    const weldCurve = new THREE.CatmullRomCurve3(roofWeldPts, false);
    const weldMesh = new THREE.Mesh(new THREE.TubeGeometry(weldCurve, 48, 0.011, 5, false), oliveDark);
    e.turret.add(weldMesh);
  }

  // -------------------------------------------------------------------------
  // FLUSH INTEGRATED CAST ZiS-S-53 GUN MANTLET (verified vs Bovington #2334!)
  // Same 4BO olive paint as turret cheeks, curving flush (+0.022 u) into the
  // turret nose with crisp recessed vertical cheek seam grooves, bolted top
  // rain-guard lip, & smooth compact cast trunnion boss — ZERO boxy snout!
  // -------------------------------------------------------------------------
  const mCols = 14;
  const mRows = 12;
  const mPos = [];
  const mIdx = [];
  const mHalfW = 0.295;
  const evalMantletPt = (u, vNorm, proud = 0.022) => {
    const x = (u * 2 - 1) * mHalfW;
    const vT = 0.18 + vNorm * 0.7; // spans y = 0.16..0.68 across front face
    const [, yFrac, , frontScale] = sampleVertStops(vT);
    const y = 0.04 + yFrac * t3485H;
    const xNorm = x / 0.54;
    const baseZ = (1.0 + 0.06 * Math.pow(Math.max(0, 1 - xNorm * xNorm), 2)) * frontScale;
    const cylBulge = Math.cos((vNorm - 0.45) * Math.PI * 0.92) * 0.024;
    const edgeTuck = 1 - Math.pow(Math.abs(u * 2 - 1), 6) * 0.35;
    const z = baseZ + (proud + cylBulge) * edgeTuck;
    return { x, y, z };
  };

  for (let r = 0; r <= mRows; r++) {
    const vn = r / mRows;
    for (let c = 0; c <= mCols; c++) {
      const u = c / mCols;
      const pt = evalMantletPt(u, vn, 0.022);
      mPos.push(pt.x, pt.y, pt.z);
    }
  }
  const stride = mCols + 1;
  for (let r = 0; r < mRows; r++) {
    for (let c = 0; c < mCols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = (r + 1) * stride + c;
      const f = d + 1;
      mIdx.push(a, b, f, a, f, d);
    }
  }
  const mantletGeo = new THREE.BufferGeometry();
  mantletGeo.setAttribute('position', new THREE.Float32BufferAttribute(mPos, 3));
  mantletGeo.setIndex(mIdx);
  mantletGeo.computeVertexNormals();
  const flushMantlet = new THREE.Mesh(mantletGeo, oliveMain);
  flushMantlet.castShadow = true;
  e.turret.add(flushMantlet);

  // Two crisp dark recessed vertical cheek seam grooves framing the flush mantlet (Bovington #2334!)
  for (const side of [-1, 1]) {
    const seamPts = [];
    for (let k = 0; k <= 10; k++) {
      const pt = evalMantletPt(side > 0 ? 1 : 0, k / 10, 0.015);
      seamPts.push(new THREE.Vector3(pt.x + side * 0.007, pt.y, pt.z));
    }
    const seamCurve = new THREE.CatmullRomCurve3(seamPts);
    const seamMesh = new THREE.Mesh(new THREE.TubeGeometry(seamCurve, 12, 0.017, 6, false), darkMat);
    e.turret.add(seamMesh);
  }

  // Iconic bolted armored rectangular rain-guard strip flush along top edge of mantlet on roof brow!
  const rainGuard = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.028, 0.16), oliveDark);
  rainGuard.position.set(0, 0.74, 0.85);
  rainGuard.rotation.x = 0.18;
  rainGuard.castShadow = true;
  e.turret.add(rainGuard);
  for (const bx of [-0.23, -0.075, 0.075, 0.23]) {
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.016, 6), steelMat);
    bolt.position.set(bx, 0.758, 0.85);
    bolt.rotation.x = 0.18;
    e.turret.add(bolt);
  }

  // Smoothly blended compact cast gun trunnion boss / cradle shroud (Bovington #2334 & Kubinka #35!)
  const gunAxisY = 0.395;
  const bossProfile = [
    new THREE.Vector2(0.185, 0.0), // Smooth wide cast flare seated seamlessly in flush mantlet
    new THREE.Vector2(0.165, 0.06),
    new THREE.Vector2(0.142, 0.15),
    new THREE.Vector2(0.122, 0.24),
    new THREE.Vector2(0.104, 0.3), // Compact rounded front collar hugging 85mm barrel
    new THREE.Vector2(0.078, 0.31),
  ];
  const gunBoss = new THREE.Mesh(new THREE.LatheGeometry(bossProfile, 18), oliveMain);
  gunBoss.rotation.x = Math.PI / 2;
  gunBoss.position.set(0, gunAxisY, 1.02); // Projects cleanly only +0.25 u past flush mantlet face!
  gunBoss.castShadow = true;
  e.turret.add(gunBoss);

  // Coaxial DT machine gun port (-X right) & gunner's telescopic sight port (+X left) on flush mantlet
  const coaxPort = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.06, 10), darkMat);
  coaxPort.rotation.x = Math.PI / 2;
  coaxPort.position.set(-0.19, gunAxisY + 0.02, 1.06);
  e.turret.add(coaxPort);

  const coaxTip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.11, 8), steelMat);
  coaxTip.rotation.x = Math.PI / 2;
  coaxTip.position.set(-0.19, gunAxisY + 0.02, 1.09);
  e.turret.add(coaxTip);

  const sightPort = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.05, 10), darkMat);
  sightPort.rotation.x = Math.PI / 2;
  sightPort.position.set(0.18, gunAxisY + 0.035, 1.06);
  e.turret.add(sightPort);

  // -------------------------------------------------------------------------
  // ROOF FITTINGS (verified vs o5m6.de top-down, net-maquettes, & #300 turret detail)
  // -------------------------------------------------------------------------
  // Prominent cylindrical LEFT (+X) commander's cupola (Guards Husky peeking out!)
  addSovietCupola(e.turret, 0.3, 0.755, -0.22, 0.27, 0.15, oliveMain, oliveDark, darkMat, 5);

  // RIGHT (-X) circular loader's hatch (slightly further forward than cupola!)
  addSovietRoundHatch(e.turret, -0.29, 0.755, -0.08, 0.22, oliveMain, oliveDark, darkMat, {
    open: false,
    cupolaH: 0.045,
  });

  // Signature 1944 T-34-85 twin side-by-side rear roof ventilator domes (o5m6.de & net-maquettes!)
  for (const vx of [-0.23, 0.23]) {
    const ventBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.155, 0.04, 16), oliveDark);
    ventBase.position.set(vx, 0.765, -0.78);
    e.turret.add(ventBase);

    const ventDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.142, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      oliveMain
    );
    ventDome.scale.set(1, 0.5, 1);
    ventDome.position.set(vx, 0.78, -0.78);
    ventDome.castShadow = true;
    e.turret.add(ventDome);
  }

  // Twin forward armored periscope hoods flanking roof brow (o5m6.de top-down!)
  for (const [px, pz] of [
    [0.28, 0.36],
    [-0.28, 0.28],
  ]) {
    const peri = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.075, 0.12), oliveDark);
    peri.position.set(px, 0.78, pz);
    e.turret.add(peri);
  }

  // -------------------------------------------------------------------------
  // SIDE WALL DETAILS — EXACT SURFACE SAMPLING ALONG ROUNDED-HEXAGONAL FACETS
  // - Front-side cheek: flush Soviet Red Star + vision slit + pistol port plug
  // - Rear-side bustle wall: SINGLE horizontal tubular handrail strictly on rear flank!
  // -------------------------------------------------------------------------
  const surfaceFrame = (zTarget, vTarget, sideSign) => {
    let bestI = 0;
    let bestErr = 1e9;
    for (let i = 0; i < radialSegs; i++) {
      const pt = evalT3485TurretPoint(i, vTarget);
      if (Math.sign(pt.x) !== sideSign || Math.abs(pt.x) < 0.35) continue;
      const err = Math.abs(pt.z - zTarget);
      if (err < bestErr) {
        bestErr = err;
        bestI = i;
      }
    }
    const pC = evalT3485TurretPoint(bestI, vTarget);
    const pNext = evalT3485TurretPoint((bestI + 1) % radialSegs, vTarget);
    const pPrev = evalT3485TurretPoint((bestI - 1 + radialSegs) % radialSegs, vTarget);
    const pUp = evalT3485TurretPoint(bestI, Math.min(1, vTarget + 0.06));
    const pDn = evalT3485TurretPoint(bestI, Math.max(0, vTarget - 0.06));

    const tanH = new THREE.Vector3(pNext.x - pPrev.x, 0, pNext.z - pPrev.z).normalize();
    const tanV = new THREE.Vector3(pUp.x - pDn.x, pUp.y - pDn.y, pUp.z - pDn.z).normalize();
    const norm = new THREE.Vector3().crossVectors(tanV, tanH).normalize();
    if (norm.x * sideSign < 0) norm.negate();
    return {
      pos: new THREE.Vector3(pC.x, pC.y + 0.04, pC.z),
      norm,
    };
  };

  for (const side of [-1, 1]) {
    // Crisp flush Red Star centered on the broad sloped front-mid cheek
    const starF = surfaceFrame(0.14, 0.56, side);
    const starYaw = Math.atan2(starF.norm.x, starF.norm.z);
    const starSlope = Math.asin(Math.max(-0.9, Math.min(0.9, starF.norm.y)));
    addSlopedSovietRedStar(
      e.turret,
      starF.pos.x + starF.norm.x * 0.015,
      starF.pos.y + starF.norm.y * 0.015,
      starF.pos.z + starF.norm.z * 0.015,
      0.38,
      starYaw,
      starSlope
    );

    // Armored vision slit & pistol port plug on cheek (Kubinka #35 & #300!)
    const slitF = surfaceFrame(0.46, 0.62, side);
    const slitYaw = Math.atan2(slitF.norm.x, slitF.norm.z);
    const slitSlope = Math.asin(Math.max(-0.9, Math.min(0.9, slitF.norm.y)));
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.04), darkMat);
    slit.position.copy(slitF.pos).addScaledVector(slitF.norm, 0.01);
    slit.rotation.order = 'YXZ';
    slit.rotation.set(-slitSlope, slitYaw, 0);
    e.turret.add(slit);

    const portF = surfaceFrame(0.4, 0.36, side);
    const port = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.055, 8), oliveDark);
    port.position.copy(portF.pos).addScaledVector(portF.norm, 0.014);
    port.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), portF.norm);
    e.turret.add(port);

    // SINGLE horizontal tubular handrail strictly along the angled rear-side bustle wall (net-maquettes & #300!)
    const railA = surfaceFrame(-0.38, 0.65, side);
    const railB = surfaceFrame(-0.9, 0.65, side);
    const pA = railA.pos.clone().addScaledVector(railA.norm, 0.072);
    const pB = railB.pos.clone().addScaledVector(railB.norm, 0.072);
    const railDir = new THREE.Vector3().subVectors(pB, pA);
    const railLen = railDir.length();
    const railMid = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);

    const railBar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, railLen + 0.04, 8), steelMat);
    railBar.position.copy(railMid);
    railBar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), railDir.clone().normalize());
    e.turret.add(railBar);

    for (const endF of [railA, railB]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.092, 6), steelMat);
      post.position.copy(endF.pos).addScaledVector(endF.norm, 0.036);
      post.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), endF.norm);
      e.turret.add(post);
    }
  }

  // Rear bustle handrail & lifting loops (visible in net-maquettes & 4-view blueprint!)
  const rearBar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.38, 8), steelMat);
  rearBar.rotation.z = Math.PI / 2;
  rearBar.position.set(0, 0.49, -1.17);
  e.turret.add(rearBar);
  for (const rx of [-0.17, 0.17]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.08, 6), steelMat);
    post.rotation.x = Math.PI / 2;
    post.position.set(rx, 0.49, -1.13);
    e.turret.add(post);
  }

  // -------------------------------------------------------------------------
  // LONG SLENDER 85mm ZiS-S-53 GUN BARREL (+1.50 u overhang past hull nose!)
  // Deeply seated inside flush mantlet for clean recoil without exposing gaps
  // -------------------------------------------------------------------------
  e.barrelGroup = new THREE.Group();
  e.barrelGroup.position.set(0, gunAxisY, 1.07); // World pivot z = 0.36 + 1.07 = 1.43
  e.turret.add(e.barrelGroup);

  // Rear recessed recoil shank (stays tucked inside cast gunBoss even at full recoil!)
  const recoilShank = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.088, 0.62, 16), oliveMain);
  recoilShank.rotation.x = Math.PI / 2;
  recoilShank.position.z = 0.16;
  recoilShank.castShadow = true;
  e.barrelGroup.add(recoilShank);

  // Long slender tapered 85 mm barrel tube -> tip at z_local = 2.25 -> world z = 1.43 + 2.25 = +3.68 (+1.50 u past nose!)
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.068, 1.89, 16), steelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = 1.305;
  barrel.castShadow = true;
  e.barrelGroup.add(barrel);

  const muzzleLip = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.051, 0.062, 14), steelMat);
  muzzleLip.rotation.x = Math.PI / 2;
  muzzleLip.position.z = 2.22;
  e.barrelGroup.add(muzzleLip);

  const bore = new THREE.Mesh(new THREE.CircleGeometry(0.038, 12), boreMat);
  bore.position.z = 2.254;
  e.barrelGroup.add(bore);

  e.muzzle.position.set(0, 0, 2.26);
  e.barrelGroup.add(e.muzzle);

  // Guards Husky commander (scale 0.82) peeking naturally out of the LEFT (+X) commander's cupola!
  const husky = buildPlushSovietHusky();
  husky.scale.setScalar(0.82);
  husky.position.set(0.3, 1.02, -0.22);
  e.turret.add(husky);
  e.commanderHead = husky;
}

// ============================================================================
// 3. KV-1 MODEL 1941 — WELDED SLAB-SIDED TURRET & 76.2mm ZiS-5
//    True KV-2-anchored scale (SAME CHASSIS SIZE AS KV-2!):
//    Hull 4.82 L x 3.52 W (deck 1.46), Turret 1.82 L x 1.50 W x 0.88 H -> roof 2.38, H ~2.58
// ============================================================================
export function buildKv1Model(e) {
  // 1941-42 Leningrad / Moscow Heavy Winter Whitewash over pre-war 3B green
  const mats = makeSovietPalette(e, 'winter_heavy');
  const { oliveMain, oliveDark, oliveLight, steelMat, darkMat, boreMat, rustMat, woodMat } = mats;

  // Heavy KV suspension: 6 road wheels, 3 return rollers, rear drive sprocket!
  // Outer fender width = 2 * (1.44 + 0.56 * 0.57) = 3.518 u (exact 3.52 u!)
  addDetailedTrackRun(e, {
    trackX: 1.44,
    trackW: 0.56,
    length: 4.66,
    trackTopY: 1.0,
    wheelCount: 6,
    wheelR: 0.31,
    returnRollers: 3,
    rearDrive: true,
    fenderColor: mats.fenderColor,
    wheelColor: mats.wheelColor,
  });

  // Authentic stepped KV-1 hull (L = 4.82: z = -2.41..+2.41, width = 2.32 -> ±1.16 flush to inner tracks!)
  // Lower nose -> near-horizontal step shelf -> sharp near-vertical driver breastplate ->
  // flat deck at y = 1.46 (matching KV-2's 1.48!) -> rounded KV rear upper deck transition!
  const kvHullProfile = [
    [-2.14, 0.36],
    [2.0, 0.36],
    [2.41, 0.86], // Nose prow
    [1.58, 1.04], // Gently sloped horizontal front step shelf
    [1.46, 1.46], // Sharp near-vertical driver breastplate beneath turret ring
    [-1.62, 1.46], // Flat main deck & engine deck
    [-2.04, 1.4], // Iconic rounded KV rear upper transition
    [-2.3, 1.18],
    [-2.41, 0.86],
  ];
  const mainHull = new THREE.Mesh(createSideExtrudeGeo(kvHullProfile, 2.32), oliveMain);
  mainHull.castShadow = true;
  mainHull.receiveShadow = true;
  e.root.add(mainHull);

  // Iconic KV-series triangular steel fender gusset brackets resting on top of fenders (y = 1.12)
  const gussetGeo = createTriangularGussetGeo(0.46, 0.28, 0.05);
  for (const side of [-1, 1]) {
    for (const bz of [-1.8, -0.9, 0.0, 0.9, 1.76]) {
      const gusset = new THREE.Mesh(gussetGeo, oliveDark);
      gusset.position.set(side * 1.16, 1.12, bz);
      if (side < 0) gusset.rotation.y = Math.PI;
      e.root.add(gusset);
    }
  }

  // Central armored driver visor hood on the near-vertical breastplate
  const visorHood = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 0.24), oliveDark);
  visorHood.position.set(0, 1.28, 1.56);
  visorHood.castShadow = true;
  e.root.add(visorHood);

  const visorSlit = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, 0.05), darkMat);
  visorSlit.position.set(0, 1.28, 1.685);
  e.root.add(visorSlit);

  // Authentic KV-1 front hull orientation (+X = LEFT, -X = RIGHT, verified vs o5m6.de & Moscow museum!):
  // Vehicle-RIGHT (-X) bow DT machine gun ball mount + armored shroud
  const bowMount = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.14, 14), oliveDark);
  bowMount.rotation.x = Math.PI / 2;
  bowMount.position.set(-0.62, 1.26, 1.54);
  e.root.add(bowMount);

  const bowBall = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), steelMat);
  bowBall.position.set(-0.62, 1.26, 1.59);
  e.root.add(bowBall);

  const bowMg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.36, 8), steelMat);
  bowMg.rotation.x = Math.PI / 2;
  bowMg.position.set(-0.62, 1.26, 1.77);
  e.root.add(bowMg);

  // Vehicle-LEFT (+X) Soviet headlamp on front glacis shelf + Vehicle-RIGHT (-X) hull radio antenna pot
  addSovietHeadlamp(e.root, 0.72, 1.22, 1.72, oliveDark, steelMat);

  const antPot = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.16, 12), oliveDark);
  antPot.position.set(-0.88, 1.52, 1.32);
  e.root.add(antPot);
  const antWhip = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.016, 1.9, 6), steelMat);
  antWhip.position.set(-0.88, 2.52, 1.32);
  e.root.add(antWhip);

  // Bolted spare track links across the front step shelf + heavy front & rear tow hooks
  const stepSlopeRotX = Math.atan2(0.18, 0.83);
  addSpareTrackRow(e.root, 0, 0.99, 1.98, 5, stepSlopeRotX, 0, 1.12);
  addTowHooks(e.root, 0.88, 0.84, 2.46, steelMat);
  addTowHooks(e.root, 0.88, 0.86, -2.44, steelMat);

  // =========================================================================
  // AUTHENTIC KV-1 MODEL 1941 REAR ENGINE & TRANSMISSION DECK
  // Verified vs KV-1 M1941 Welded Turret 4-View Blueprint (the-blueprints.com),
  // Taigen KV-1E & Trumpeter 1/35 overhead photos:
  //   1) Forward engine bay (z = -0.82..-1.44): central raised bolted 4BO-olive
  //      rectangular engine access hatch flanked by twin narrow rectangular
  //      radiator intake louver grilles + twin DECK-MOUNTED exhaust manifolds!
  //   2) Transverse bolted bulkhead seam + narrow slotted air-exhaust bar (z = -1.46)
  //   3) Solid 4BO-olive rear transmission deck (z = -1.50..-2.04):
  //      EXACTLY TWO LARGE ROUND BOLTED HATCHES SIDE-BY-SIDE (left & right!)
  //   4) Clean smooth curved solid 4BO-olive KV-1 rear roll-down overhang!
  // =========================================================================
  // 1) Central raised rectangular bolted 4BO-olive engine access hatch
  const engHatchFrame = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.055, 0.6), oliveDark);
  engHatchFrame.position.set(0, 1.48, -1.12);
  engHatchFrame.castShadow = true;
  e.root.add(engHatchFrame);

  const engHatchLid = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.048, 0.5), oliveLight);
  engHatchLid.position.set(0, 1.5, -1.12);
  engHatchLid.castShadow = true;
  e.root.add(engHatchLid);

  for (const bx of [-0.26, 0, 0.26]) {
    for (const bz of [-0.91, -1.33]) {
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.02, 6), oliveDark);
      bolt.position.set(bx, 1.53, bz);
      e.root.add(bolt);
    }
  }

  // Flanking left & right narrow rectangular radiator air-intake louver grilles (x = ±0.68, z = -1.12)
  for (const side of [-1, 1]) {
    const grFrame = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.052, 0.62), oliveDark);
    grFrame.position.set(side * 0.68, 1.48, -1.12);
    e.root.add(grFrame);

    const grWell = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.042, 0.54), darkMat);
    grWell.position.set(side * 0.68, 1.494, -1.12);
    e.root.add(grWell);

    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.048, 0.54), oliveMain);
    spine.position.set(side * 0.68, 1.498, -1.12);
    e.root.add(spine);
    for (let s = 0; s < 6; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.022, 0.026), oliveDark);
      slat.position.set(side * 0.68, 1.515, -0.9 - s * 0.086);
      e.root.add(slat);
    }
  }

  // Twin KV-1 deck-mounted exhaust pipes terminating cleanly ON TOP of the engine deck
  for (const side of [-1, 1]) {
    const exMount = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.2), oliveDark);
    exMount.position.set(side * 0.99, 1.51, -0.9);
    exMount.castShadow = true;
    e.root.add(exMount);

    const exPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.48, 10), rustMat);
    exPipe.rotation.x = Math.PI / 2;
    exPipe.position.set(side * 0.99, 1.525, -1.18);
    exPipe.castShadow = true;
    e.root.add(exPipe);

    const exCap = new THREE.Mesh(new THREE.CircleGeometry(0.046, 8), darkMat);
    exCap.rotation.y = Math.PI;
    exCap.position.set(side * 0.99, 1.525, -1.422);
    e.root.add(exCap);
  }

  // 2) Transverse bolted bulkhead seam strip + narrow slotted cooling air-exhaust bar (z = -1.46)
  const bulkheadStrip = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.036, 0.075), oliveDark);
  bulkheadStrip.position.set(0, 1.472, -1.46);
  e.root.add(bulkheadStrip);

  const airOutlet = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.032, 0.045), darkMat);
  airOutlet.position.set(0, 1.482, -1.46);
  e.root.add(airOutlet);

  // 3) AUTHENTIC KV-1 REAR TRANSMISSION DECK:
  //    EXACTLY TWO LARGE ROUND BOLTED HATCHES SIDE-BY-SIDE (left +0.47 & right -0.47, z = -1.78)!
  for (const side of [-1, 1]) {
    const hx = side * 0.47;
    const hz = -1.78;
    const hatchBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.35, 0.055, 22), oliveDark);
    hatchBase.position.set(hx, 1.476, hz);
    hatchBase.castShadow = true;
    e.root.add(hatchBase);

    const hatchLid = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.285, 0.04, 22), oliveLight);
    hatchLid.position.set(hx, 1.5, hz);
    hatchLid.castShadow = true;
    e.root.add(hatchLid);

    for (let b = 0; b < 8; b++) {
      const a = (b / 8) * Math.PI * 2;
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.024, 6), steelMat);
      bolt.position.set(hx + Math.cos(a) * 0.295, 1.512, hz + Math.sin(a) * 0.295);
      e.root.add(bolt);
    }

    const grab = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.026, 0.028), steelMat);
    grab.position.set(hx, 1.528, hz);
    e.root.add(grab);
  }

  // Twin compact bolted rear lifting eyes right ahead of the smooth curved KV-1 rear roll-down overhang
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.018, 6, 10), steelMat);
    eye.position.set(side * 0.92, 1.46, -2.0);
    e.root.add(eye);
  }

  // Authentic KV-scale fender stowage toolboxes & pioneer shovel (neatly sized so triangular gussets stay visible!)
  const frontBoxR = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.25, 0.94), oliveDark);
  frontBoxR.position.set(1.44, 1.245, 0.5);
  frontBoxR.castShadow = true;
  e.root.add(frontBoxR);

  const shovelHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.94, 6), woodMat);
  shovelHandle.rotation.x = Math.PI / 2;
  shovelHandle.position.set(1.44, 1.395, 0.5);
  e.root.add(shovelHandle);

  const shovelBlade = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.03, 0.22), steelMat);
  shovelBlade.position.set(1.44, 1.395, 1.0);
  e.root.add(shovelBlade);

  const rearBoxR = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.25, 0.88), oliveDark);
  rearBoxR.position.set(1.44, 1.245, -0.84);
  rearBoxR.castShadow = true;
  e.root.add(rearBoxR);

  const rearBoxL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.25, 0.98), oliveDark);
  rearBoxL.position.set(-1.44, 1.245, -0.78);
  rearBoxL.castShadow = true;
  e.root.add(rearBoxL);

  // =========================================================================
  // KV-1 MODEL 1941 SHARP-CORNERED HEXAGONAL WELDED TURRET & STEPPED REAR BUSTLE
  // Verified vs Parola Tank Museum dead-on side close-up (PanzerPlace), KV-1 M1941
  // Welded Turret 4-View Blueprint, & Finnish "Klimi" side profile:
  //   - Low subtle turret ring lip (y = 0.00 -> 0.045) — NOT a tall protruding pedestal!
  //   - Front ~55% of the welded turret goes ALL THE WAY DOWN flush on the hull deck
  //     (y_local = 0.04 -> 0.82, full 0.78 u height!).
  //   - Right behind the mid-side bend, the bottom edge steps diagonally UP (~55 deg)
  //     from y_local = 0.04 to y_local = 0.25, making the rear bustle literally SHORTER
  //     (0.57 u tall vs 0.78 u front!) with a crisp open gap underneath ONLY the rear bustle!
  //   - Pure 6-sided flat-plated welded hexagon from top view (2 sharp front + 2 sharp rear corners).
  // =========================================================================
  e.turret.position.set(0, 1.46, 0.56);
  e.root.add(e.turret);

  // Armored cylindrical turret-ring drum (r = 0.755 -> 0.795, y = 0.00 -> 0.26):
  // Sized right up to the inner wall envelope (0.761 -> 0.805) so it stays hidden
  // inside the full-height front half with zero poke-through, while transitioning
  // almost smoothly flush into the sloped turret sides behind the diagonal step
  // (matches Parola KV-1E side close-up!), leaving the rear bustle tip cleanly overhanging!
  const ringLip = new THREE.Mesh(new THREE.CylinderGeometry(0.795, 0.825, 0.05, 32), oliveDark);
  ringLip.position.y = 0.025;
  e.turret.add(ringLip);

  const ringDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.755, 0.795, 0.23, 32), oliveMain);
  ringDrum.position.y = 0.145;
  ringDrum.castShadow = true;
  ringDrum.receiveShadow = true;
  e.turret.add(ringDrum);

  // Exact coplanar 6-sided welded hexagonal turret with stepped shorter rear bustle!
  const kvYLow = 0.04; // Forward half sits flush on hull roof (y_world = 1.50)
  const kvYBustle = 0.25; // Rear bustle bottom sits stepped UP (+0.21 u shorter -> crisp gap!)
  const kvRoofY = 0.82; // Flat horizontal welded roof (y_world = 1.46 + 0.82 = 2.28)
  const kvFullH = kvRoofY - kvYLow; // 0.78 u full height at front half

  // Pure 6-vertex sharp hexagonal blueprint cross-sections at y = kvYLow (0.04) and y = kvRoofY (0.82)
  const kvHexBot = [
    [-0.64, -1.3], // 0: Rear-Right sharp corner
    [0.64, -1.3], // 1: Rear-Left sharp corner
    [0.86, -0.14], // 2: Mid-Left widest hexagonal bend (step start!)
    [0.62, 0.86], // 3: Front-Left sharp corner
    [-0.62, 0.86], // 4: Front-Right sharp corner
    [-0.86, -0.14], // 5: Mid-Right widest hexagonal bend (step start!)
  ];
  const kvHexTop = [
    [-0.49, -1.14], // 0: Rear-Right roof corner
    [0.49, -1.14], // 1: Rear-Left roof corner
    [0.69, -0.12], // 2: Mid-Left roof bend
    [0.5, 0.72], // 3: Front-Left roof corner
    [-0.5, 0.72], // 4: Front-Right roof corner
    [-0.69, -0.12], // 5: Mid-Right roof bend
  ];

  // Interpolate exact point on any sloped turret plate at height `y` so stepped edges stay 100% coplanar!
  const evalWallPt = (b0, b1, t0, t1, u, y) => {
    const v = (y - kvYLow) / kvFullH;
    const bx = b0[0] + (b1[0] - b0[0]) * u;
    const bz = b0[1] + (b1[1] - b0[1]) * u;
    const tx = t0[0] + (t1[0] - t0[0]) * u;
    const tz = t0[1] + (t1[1] - t0[1]) * u;
    return [bx + (tx - bx) * v, y, bz + (tz - bz) * v];
  };

  // Build watertight flat-shaded welded turret BufferGeometry with exact Parola stepped rear bustle!
  const kvPos = [];
  const pushTri = (a, b, c) => {
    kvPos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  const pushQuad = (a, b, c, d) => {
    pushTri(a, b, c);
    pushTri(a, c, d);
  };

  // Helper: orient quad outward relative to turret interior center (0, 0.45, -0.15)
  const addOutwardQuad = (p0, p1, p2, p3) => {
    const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    const nx = e1[1] * e2[2] - e1[2] * e2[1];
    const ny = e1[2] * e2[0] - e1[0] * e2[2];
    const nz = e1[0] * e2[1] - e1[1] * e2[0];
    const cx = (p0[0] + p1[0] + p2[0] + p3[0]) * 0.25;
    const cy = (p0[1] + p1[1] + p2[1] + p3[1]) * 0.25 - 0.45;
    const cz = (p0[2] + p1[2] + p2[2] + p3[2]) * 0.25 + 0.15;
    if (nx * cx + ny * cy + nz * cz >= 0) {
      pushQuad(p0, p1, p2, p3);
    } else {
      pushQuad(p0, p3, p2, p1);
    }
  };

  // Full-height forward & front-cheek flat welded plates (y = 0.04 -> 0.82):
  // Front-Left (2->3), Front (3->4), Front-Right (4->5)
  for (const [i0, i1] of [
    [2, 3],
    [3, 4],
    [4, 5],
  ]) {
    const p0 = evalWallPt(kvHexBot[i0], kvHexBot[i1], kvHexTop[i0], kvHexTop[i1], 0, kvYLow);
    const p1 = evalWallPt(kvHexBot[i0], kvHexBot[i1], kvHexTop[i0], kvHexTop[i1], 1, kvYLow);
    const p2 = evalWallPt(kvHexBot[i0], kvHexBot[i1], kvHexTop[i0], kvHexTop[i1], 1, kvRoofY);
    const p3 = evalWallPt(kvHexBot[i0], kvHexBot[i1], kvHexTop[i0], kvHexTop[i1], 0, kvRoofY);
    addOutwardQuad(p0, p1, p2, p3);
  }

  // Shorter lifted rear bustle flat plate (0->1, y = 0.25 -> 0.82!)
  const rB0 = evalWallPt(kvHexBot[0], kvHexBot[1], kvHexTop[0], kvHexTop[1], 0, kvYBustle);
  const rB1 = evalWallPt(kvHexBot[0], kvHexBot[1], kvHexTop[0], kvHexTop[1], 1, kvYBustle);
  const rT1 = evalWallPt(kvHexBot[0], kvHexBot[1], kvHexTop[0], kvHexTop[1], 1, kvRoofY);
  const rT0 = evalWallPt(kvHexBot[0], kvHexBot[1], kvHexTop[0], kvHexTop[1], 0, kvRoofY);
  addOutwardQuad(rB0, rB1, rT1, rT0);

  // Rear-Left (1->2) & Rear-Right (5->0) flat welded side plates with exact Parola ~55-deg upward step!
  // Step rises from Mid-bend (z = -0.14, y = 0.04) back to uStep (z ≈ -0.35, y = 0.25), then flat to rear!
  const stepFrac = 0.18; // ~0.21 u horizontal run for +0.21 u vertical rise (~45-50 deg crisp welded step!)
  // Left rear-side wall (edge 1=rear -> 2=mid): step top at u = 1 - stepFrac = 0.82
  const lRearBot = evalWallPt(kvHexBot[1], kvHexBot[2], kvHexTop[1], kvHexTop[2], 0, kvYBustle);
  const lStepTop = evalWallPt(kvHexBot[1], kvHexBot[2], kvHexTop[1], kvHexTop[2], 1 - stepFrac, kvYBustle);
  const lMidBot = evalWallPt(kvHexBot[1], kvHexBot[2], kvHexTop[1], kvHexTop[2], 1, kvYLow);
  const lMidTop = evalWallPt(kvHexBot[1], kvHexBot[2], kvHexTop[1], kvHexTop[2], 1, kvRoofY);
  const lStepRoof = evalWallPt(kvHexBot[1], kvHexBot[2], kvHexTop[1], kvHexTop[2], 1 - stepFrac, kvRoofY);
  const lRearTop = evalWallPt(kvHexBot[1], kvHexBot[2], kvHexTop[1], kvHexTop[2], 0, kvRoofY);
  addOutwardQuad(lRearBot, lStepTop, lStepRoof, lRearTop);
  addOutwardQuad(lStepTop, lMidBot, lMidTop, lStepRoof);

  // Right rear-side wall (edge 5=mid -> 0=rear): step top at u = stepFrac = 0.18
  const rMidBot = evalWallPt(kvHexBot[5], kvHexBot[0], kvHexTop[5], kvHexTop[0], 0, kvYLow);
  const rStepTop = evalWallPt(kvHexBot[5], kvHexBot[0], kvHexTop[5], kvHexTop[0], stepFrac, kvYBustle);
  const rRearBot2 = evalWallPt(kvHexBot[5], kvHexBot[0], kvHexTop[5], kvHexTop[0], 1, kvYBustle);
  const rRearTop2 = evalWallPt(kvHexBot[5], kvHexBot[0], kvHexTop[5], kvHexTop[0], 1, kvRoofY);
  const rStepRoof = evalWallPt(kvHexBot[5], kvHexBot[0], kvHexTop[5], kvHexTop[0], stepFrac, kvRoofY);
  const rMidTop = evalWallPt(kvHexBot[5], kvHexBot[0], kvHexTop[5], kvHexTop[0], 0, kvRoofY);
  addOutwardQuad(rMidBot, rStepTop, rStepRoof, rMidTop);
  addOutwardQuad(rStepTop, rRearBot2, rRearTop2, rStepRoof);

  // Crisp flat hexagonal roof plate (y = kvRoofY = 0.82, facing +Y)
  const roofCenter = [0, kvRoofY, -0.18];
  for (let i = 0; i < 6; i++) {
    const a = [kvHexTop[i][0], kvRoofY, kvHexTop[i][1]];
    const b = [kvHexTop[(i + 1) % 6][0], kvRoofY, kvHexTop[(i + 1) % 6][1]];
    pushTri(roofCenter, b, a);
  }

  // Watertight underside plates:
  // 1) Horizontal lifted rear bustle underside floor (y = kvYBustle = 0.25, facing -Y!)
  addOutwardQuad(rB0, rB1, lStepTop, rStepTop);
  // 2) Angled welded bulkhead step connecting forward turret base (y = 0.04) up to bustle floor (y = 0.25)!
  addOutwardQuad(rStepTop, lStepTop, lMidBot, rMidBot);
  // 3) Forward turret floor cap (y = 0.04, closing front half cleanly!)
  const fLBot = [kvHexBot[3][0], kvYLow, kvHexBot[3][1]];
  const fRBot = [kvHexBot[4][0], kvYLow, kvHexBot[4][1]];
  addOutwardQuad(rMidBot, lMidBot, fLBot, fRBot);

  const kv1TurretGeo = new THREE.BufferGeometry();
  kv1TurretGeo.setAttribute('position', new THREE.Float32BufferAttribute(kvPos, 3));
  kv1TurretGeo.computeVertexNormals();

  const turretBody = new THREE.Mesh(kv1TurretGeo, oliveMain);
  turretBody.castShadow = true;
  turretBody.receiveShadow = true;
  e.turret.add(turretBody);

  // Subtle welded roof perimeter plate outline matching the hexagonal welded roof!
  const kvRoofRimPts = kvHexTop.map(([x, z]) => new THREE.Vector3(x * 0.92, kvRoofY + 0.006, z * 0.92));
  for (let i = 0; i < kvRoofRimPts.length; i++) {
    const a = kvRoofRimPts[i];
    const b = kvRoofRimPts[(i + 1) % kvRoofRimPts.length];
    const dir = new THREE.Vector3().subVectors(b, a);
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, dir.length(), 5), oliveDark);
    seg.position.addVectors(a, b).multiplyScalar(0.5);
    seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    e.turret.add(seg);
  }

  // Exact facet surface point & outward normal helper for the 6 flat welded hexagonal armor plates
  const kvFacetFrame = (b0, b1, t0, t1, u, v, sideSign) => {
    const bx = b0[0] + (b1[0] - b0[0]) * u;
    const bz = b0[1] + (b1[1] - b0[1]) * u;
    const tx = t0[0] + (t1[0] - t0[0]) * u;
    const tz = t0[1] + (t1[1] - t0[1]) * u;
    const px = bx + (tx - bx) * v;
    const py = kvYLow + kvFullH * v;
    const pz = bz + (tz - bz) * v;
    const edgeH = new THREE.Vector3(b1[0] - b0[0], 0, b1[1] - b0[1]).normalize();
    const edgeV = new THREE.Vector3(tx - bx, kvFullH, tz - bz).normalize();
    const norm = new THREE.Vector3().crossVectors(edgeV, edgeH).normalize();
    if (Math.sign(norm.x) !== sideSign) norm.negate();
    return { pos: new THREE.Vector3(px, py, pz), norm };
  };

  for (const side of [-1, 1]) {
    // Front-side flat welded facet (2->3 left, 4->5 right): flush upright Red Star + front lifting hook
    const fb0 = side > 0 ? kvHexBot[2] : kvHexBot[4];
    const fb1 = side > 0 ? kvHexBot[3] : kvHexBot[5];
    const ft0 = side > 0 ? kvHexTop[2] : kvHexTop[4];
    const ft1 = side > 0 ? kvHexTop[3] : kvHexTop[5];

    const starF = kvFacetFrame(fb0, fb1, ft0, ft1, side > 0 ? 0.48 : 0.52, 0.54, side);
    const starYaw = Math.atan2(starF.norm.x, starF.norm.z);
    const starSlope = Math.asin(Math.max(-0.9, Math.min(0.9, starF.norm.y)));
    addSlopedSovietRedStar(
      e.turret,
      starF.pos.x + starF.norm.x * 0.015,
      starF.pos.y + starF.norm.y * 0.015,
      starF.pos.z + starF.norm.z * 0.015,
      0.4,
      starYaw,
      starSlope
    );

    const fHookF = kvFacetFrame(fb0, fb1, ft0, ft1, side > 0 ? 0.68 : 0.32, 0.88, side);
    const fHook = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.016, 6, 10), steelMat);
    fHook.position.copy(fHookF.pos).addScaledVector(fHookF.norm, 0.024);
    fHook.rotation.y = Math.PI / 2;
    e.turret.add(fHook);

    // Rear-side flat welded bustle facet (1->2 left, 5->0 right): armored vision slit + pistol port + rear lifting hook
    // (Positioned cleanly inside the shorter lifted bustle band v = 0.50..0.88!)
    const rb0 = side > 0 ? kvHexBot[1] : kvHexBot[5];
    const rb1 = side > 0 ? kvHexBot[2] : kvHexBot[0];
    const rt0 = side > 0 ? kvHexTop[1] : kvHexTop[5];
    const rt1 = side > 0 ? kvHexTop[2] : kvHexTop[0];

    const slitF = kvFacetFrame(rb0, rb1, rt0, rt1, side > 0 ? 0.58 : 0.42, 0.72, side);
    const slitYaw = Math.atan2(slitF.norm.x, slitF.norm.z);
    const slitSlope = Math.asin(Math.max(-0.9, Math.min(0.9, slitF.norm.y)));
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.034, 0.045), darkMat);
    slit.position.copy(slitF.pos).addScaledVector(slitF.norm, 0.012);
    slit.rotation.order = 'YXZ';
    slit.rotation.set(-slitSlope, slitYaw, 0);
    e.turret.add(slit);

    const portF = kvFacetFrame(rb0, rb1, rt0, rt1, side > 0 ? 0.48 : 0.52, 0.5, side);
    const port = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.06, 8), oliveDark);
    port.position.copy(portF.pos).addScaledVector(portF.norm, 0.015);
    port.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), portF.norm);
    e.turret.add(port);

    const rHookF = kvFacetFrame(rb0, rb1, rt0, rt1, side > 0 ? 0.22 : 0.78, 0.88, side);
    const rHook = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.016, 6, 10), steelMat);
    rHook.position.copy(rHookF.pos).addScaledVector(rHookF.norm, 0.024);
    rHook.rotation.y = Math.PI / 2;
    e.turret.add(rHook);
  }

  // Rear ball-mounted DT machine gun centered cleanly on the SHORTER LIFTED flat sloped rear bustle plate!
  const rearMgY = (kvYBustle + kvRoofY) * 0.5; // 0.535
  const rearMgV = (rearMgY - kvYLow) / kvFullH;
  const rearMgZ = -1.3 + (-1.14 - -1.3) * rearMgV; // exact sloped rear wall Z at rearMgY
  addRearBallMg(e.turret, 0, rearMgY, rearMgZ, steelMat, darkMat);

  // Roof fittings (verified vs KV-1 M1941 Welded Turret 4-view blueprint!):
  // 1) Large central-rear round commander's hatch (open for Cinnamon Bear in Ushanka!)
  addSovietRoundHatch(e.turret, 0, kvRoofY + 0.005, -0.34, 0.31, oliveMain, oliveDark, darkMat, {
    open: true,
    lidDir: 'back',
    cupolaH: 0.065,
  });

  // 2) Rear armored mushroom ventilator dome behind commander's hatch
  const ventBase = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.135, 0.04, 14), oliveDark);
  ventBase.position.set(0, kvRoofY + 0.015, -0.88);
  e.turret.add(ventBase);
  const ventCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    oliveMain
  );
  ventCap.scale.set(1, 0.52, 1);
  ventCap.position.set(0, kvRoofY + 0.03, -0.88);
  e.turret.add(ventCap);

  // 3) Armored roof periscope hoods (twin front + commander's left periscope, 4-view blueprint!)
  for (const [px, pz] of [
    [-0.32, 0.34],
    [0.32, 0.34],
    [0.42, -0.24],
  ]) {
    const peri = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.14), oliveDark);
    peri.position.set(px, kvRoofY + 0.045, pz);
    e.turret.add(peri);
  }

  // =========================================================================
  // ICONIC CURVED VERTICAL-CYLINDRICAL CAST ZiS-5 GUN MANTLET
  // Hugging the full-height flat sloped welded front turret plate (y = 0.04 -> 0.82)
  // =========================================================================
  const gunAxisY = 0.45;
  const kmCols = 16;
  const kmRows = 12;
  const kmPos = [];
  const kmIdx = [];
  const kmHalfW = 0.43;
  const evalKvMantletPt = (u, vNorm) => {
    const x = (u * 2 - 1) * kmHalfW;
    const vT = 0.14 + vNorm * 0.78;
    const y = kvYLow + kvFullH * vT;
    const baseZ = 0.86 + (0.72 - 0.86) * vT; // exact sloped front welded plate Z
    const vertArc = Math.sin(vNorm * Math.PI);
    const sideSoft = 1 - Math.pow(Math.abs(u * 2 - 1), 4) * 0.5;
    const z = baseZ - 0.025 + 0.24 * vertArc * sideSoft;
    return { x, y, z };
  };
  for (let r = 0; r <= kmRows; r++) {
    const vn = r / kmRows;
    for (let c = 0; c <= kmCols; c++) {
      const pt = evalKvMantletPt(c / kmCols, vn);
      kmPos.push(pt.x, pt.y, pt.z);
    }
  }
  const kmStride = kmCols + 1;
  for (let r = 0; r < kmRows; r++) {
    for (let c = 0; c < kmCols; c++) {
      const a = r * kmStride + c;
      const b = a + 1;
      const d = (r + 1) * kmStride + c;
      const f = d + 1;
      kmIdx.push(a, b, f, a, f, d);
    }
  }
  const kvMantletGeo = new THREE.BufferGeometry();
  kvMantletGeo.setAttribute('position', new THREE.Float32BufferAttribute(kmPos, 3));
  kvMantletGeo.setIndex(kmIdx);
  kvMantletGeo.computeVertexNormals();

  const kvMantletShield = new THREE.Mesh(kvMantletGeo, oliveMain);
  kvMantletShield.castShadow = true;
  e.turret.add(kvMantletShield);

  // Dark recessed backing tying the curved cast mantlet solidly into the welded front plate
  const mantletBack = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.8, 18), oliveDark);
  mantletBack.rotation.z = Math.PI / 2;
  mantletBack.position.set(0, gunAxisY, 0.78);
  e.turret.add(mantletBack);

  // Vertical mounting bolt columns on left & right curved mantlet flanks
  for (const side of [-1, 1]) {
    for (const vn of [0.22, 0.5, 0.78]) {
      const pt = evalKvMantletPt(side > 0 ? 0.86 : 0.14, vn);
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.04, 6), steelMat);
      bolt.rotation.x = Math.PI / 2;
      bolt.position.set(pt.x, pt.y, pt.z + 0.01);
      e.turret.add(bolt);
    }
  }

  // Bolted top armored rain-guard splash strip right above the curved mantlet brow
  const kvSplash = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.032, 0.13), oliveDark);
  kvSplash.position.set(0, kvRoofY - 0.01, 0.75);
  kvSplash.rotation.x = 0.18;
  e.turret.add(kvSplash);

  // Smoothly blended rounded cast ZiS-5 gun cradle boss + compact lower recuperator chin
  const kvBossProfile = [
    new THREE.Vector2(0.2, 0.0),
    new THREE.Vector2(0.175, 0.07),
    new THREE.Vector2(0.148, 0.16),
    new THREE.Vector2(0.125, 0.25),
    new THREE.Vector2(0.108, 0.31),
    new THREE.Vector2(0.082, 0.32),
  ];
  const kvGunBoss = new THREE.Mesh(new THREE.LatheGeometry(kvBossProfile, 18), oliveMain);
  kvGunBoss.rotation.x = Math.PI / 2;
  kvGunBoss.position.set(0, gunAxisY, 0.96);
  kvGunBoss.castShadow = true;
  e.turret.add(kvGunBoss);

  const recupHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.09, 0.32, 12), oliveDark);
  recupHousing.rotation.x = Math.PI / 2;
  recupHousing.position.set(0, gunAxisY - 0.105, 1.05);
  recupHousing.castShadow = true;
  e.turret.add(recupHousing);

  // Coaxial DT MG (-X right) & gunner's telescopic sight port (+X left) on curved mantlet
  const coax = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.22, 8), steelMat);
  coax.rotation.x = Math.PI / 2;
  coax.position.set(-0.24, gunAxisY, 1.04);
  e.turret.add(coax);

  const sight = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.027, 0.06, 10), darkMat);
  sight.rotation.x = Math.PI / 2;
  sight.position.set(0.23, gunAxisY + 0.03, 1.0);
  e.turret.add(sight);

  // Recoiling 76.2mm ZiS-5 L/41.5 Gun Barrel (+0.51 u overhang past hull prow z = +2.41 -> world z = +2.92!)
  e.barrelGroup = new THREE.Group();
  e.barrelGroup.position.set(0, gunAxisY, 1.08); // World pivot z = 0.56 + 1.08 = 1.64
  e.turret.add(e.barrelGroup);

  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.098, 0.66, 14), oliveMain);
  sleeve.rotation.x = Math.PI / 2;
  sleeve.position.z = 0.08;
  sleeve.castShadow = true;
  e.barrelGroup.add(sleeve);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.068, 1.06, 16), steelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = 0.75; // Tip at z_local = 1.28 -> world z = 1.64 + 1.28 = +2.92 (+0.51 u past prow!)
  barrel.castShadow = true;
  e.barrelGroup.add(barrel);

  // Dark recessed hollow 76.2mm ZiS-5 bore
  const bore = new THREE.Mesh(new THREE.CircleGeometry(0.04, 12), boreMat);
  bore.position.z = 1.284;
  e.barrelGroup.add(bore);

  e.muzzle.position.set(0, 0, 1.29);
  e.barrelGroup.add(e.muzzle);

  // Cinnamon Bear commander in Fur Ushanka (scale 0.88) peeking naturally out of the KV-1 hatch!
  const bear = buildPlushSovietBear();
  bear.scale.setScalar(0.88);
  bear.position.set(0, kvRoofY + 0.3, -0.34);
  e.turret.add(bear);
  e.commanderHead = bear;
}

// ============================================================================
// 4. IS-2 MODEL 1944 — FULL-WIDTH CAST STRAIGHT GLACIS, SCULPTED BOAT TURRET,
//    FLUSH WIDENED MANTLET, AUTHENTIC REAR ENGINE DECK & 122mm D-25T L/43
//    Verified vs 4-view blueprint (the-blueprints.com), color orthographic 4-view,
//    Moscow Museum 3/4 front, American Heritage Museum side, & Kubinka 3/4 rear:
//    - Hull: 4.86 L x 3.30 W (deck 1.40), ZERO side gap between front hull & tracks!
//    - Turret: 2.34 L x 1.82 W x 0.76 H (H:L = 0.325:1), flush widened 1944 mantlet
//    - Roof y = 2.20, cupola top ~2.36, muzzle world z = +4.57 (+2.15 u overhang)
// ============================================================================
export function buildIs2Model(e) {
  // April-May 1945 Battle of Berlin 7th Guards Heavy Tank Brigade (deep 4BO + white air-ID band)
  const mats = makeSovietPalette(e, 'berlin_guards');
  const { oliveMain, oliveDark, oliveLight, steelMat, darkMat, boreMat, rustMat } = mats;

  // Heavy IS suspension: 6 road wheels, 3 return rollers, rear drive sprocket!
  // Inner track wall = ±1.09, outer fender width = 2 * (1.35 + 0.52 * 0.57) = 3.293 u (~3.30 u!)
  addDetailedTrackRun(e, {
    trackX: 1.35,
    trackW: 0.52,
    length: 4.68,
    trackTopY: 0.98,
    wheelCount: 6,
    wheelR: 0.3,
    returnRollers: 3,
    rearDrive: true,
    fenderColor: mats.fenderColor,
    wheelColor: mats.wheelColor,
  });

  // 1) Watertight lower IS-2 hull tub (y = 0.36..0.88):
  //    Stays FULL WIDTH (±1.09 flush to inner tracks!) all the way forward to z = +2.06
  //    so there is ZERO side gap between the front chassis and the tracks!
  const lowerHullGeo = createLoftedArmorGeo(
    [
      [-1.06, -2.14],
      [1.06, -2.14],
      [1.09, -1.84],
      [1.09, 1.92],
      [0.88, 2.16],
      [-0.88, 2.16],
      [-1.09, 1.92],
      [-1.09, -1.84],
    ],
    [
      [-1.12, -2.44],
      [1.12, -2.44],
      [1.14, -1.96],
      [1.14, 1.98],
      [0.94, 2.42],
      [-0.94, 2.42],
      [-1.14, 1.98],
      [-1.14, -1.96],
    ],
    0.52
  );
  const lowerHull = new THREE.Mesh(lowerHullGeo, oliveDark);
  lowerHull.position.y = 0.36;
  lowerHull.castShadow = true;
  lowerHull.receiveShadow = true;
  e.root.add(lowerHull);

  // 2) Upper IS-2 Model 1944 cast hull (y = 0.88 -> flat engine deck y = 1.40):
  //    - FULL-WIDTH front sponsons (±1.14 flush over inner track apron — ZERO side gap!)
  //    - STRAIGHT unbroken 60° Model 1944 cast glacis (z = +2.42 -> +1.36)
  //    - STEEPLY SLOPED (~46°) flat IS-2 rear upper armor plate (z = -1.94 -> -2.44, Kubinka photo!)
  const upperHullGeo = createLoftedArmorGeo(
    [
      [-1.12, -2.44], // 0: Rear-Right lower crease
      [1.12, -2.44], // 1: Rear-Left lower crease
      [1.14, -1.96], // 2: Rear-Left flank corner
      [1.14, 1.98], // 3: Front-Left sponson corner (flush with front fenders!)
      [0.94, 2.42], // 4: Front-Left nose brow
      [-0.94, 2.42], // 5: Front-Right nose brow
      [-1.14, 1.98], // 6: Front-Right sponson corner (flush with front fenders!)
      [-1.14, -1.96], // 7: Rear-Right flank corner
    ],
    [
      [-1.02, -1.94], // 0: Rear-Right deck edge (steeper 46° IS-2 rear slope!)
      [1.02, -1.94], // 1: Rear-Left deck edge
      [1.08, -1.78], // 2: Rear-Left deck shoulder
      [1.08, 1.08], // 3: Front-Left deck shoulder
      [0.9, 1.36], // 4: Front-Left glacis top seam
      [-0.9, 1.36], // 5: Front-Right glacis top seam
      [-1.08, 1.08], // 6: Front-Right deck shoulder
      [-1.08, -1.78], // 7: Rear-Right deck shoulder
    ],
    0.52
  );
  const upperHull = new THREE.Mesh(upperHullGeo, oliveMain);
  upperHull.position.y = 0.88;
  upperHull.castShadow = true;
  upperHull.receiveShadow = true;
  e.root.add(upperHull);

  // Solid front-fender mudguard nose extensions & inner track aprons sealing the nose-to-fender corner
  // completely cleanly with ZERO gap (matches Moscow Museum 3/4 front & o5m6.de dead-on front!)
  for (const side of [-1, 1]) {
    const frontMudguard = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.055, 0.44), oliveDark);
    frontMudguard.position.set(side * 1.35, 1.02, 2.22);
    frontMudguard.rotation.x = 0.32;
    frontMudguard.castShadow = true;
    e.root.add(frontMudguard);

    const innerApron = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.48), oliveDark);
    innerApron.position.set(side * 1.06, 0.94, 2.1);
    innerApron.rotation.y = side * -0.4;
    e.root.add(innerApron);

    // Subtle angled rear mudguard flaps covering rear drive sprockets (Kubinka rear photo!)
    const rearFlap = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.055, 0.34), oliveDark);
    rearFlap.position.set(side * 1.35, 1.0, -2.32);
    rearFlap.rotation.x = -0.42;
    e.root.add(rearFlap);
  }

  // Centered driver's armored vision slit block flush on the straight 60° Model 1944 sloped glacis
  const is2GlacisRotX = Math.atan2(0.52, 1.06); // ~26.1° from horizontal (63.9° from vertical)
  const driverVisor = new THREE.Group();
  driverVisor.position.set(0, 1.18, 1.84);
  driverVisor.rotation.x = is2GlacisRotX;

  const visorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.24), oliveDark);
  driverVisor.add(visorFrame);
  const visorSlot = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.042, 0.06), darkMat);
  visorSlot.position.set(0, 0.022, 0.11);
  driverVisor.add(visorSlot);
  e.root.add(driverVisor);

  // AUTHENTIC IS-2 MODEL 1944 RUNNING LIGHT / HEADLAMP POSITION (+X = VEHICLE LEFT!):
  // Mounted inboard on the LEFT upper straight glacis beside the driver's visor, with small horn beside it!
  // (Verified vs Moscow Museum IS-2 1944 & o5m6.de dead-on front view!)
  addSovietHeadlamp(e.root, 0.56, 1.24, 1.66, oliveDark, steelMat);

  const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.052, 0.12, 10), oliveDark);
  horn.rotation.x = Math.PI / 2;
  horn.position.set(0.32, 1.27, 1.62);
  e.root.add(horn);

  // Spare track links bolted across lower nose plate + heavy cast front & rear tow hooks
  addSpareTrackRow(e.root, 0, 0.62, 2.28, 4, -0.82, 0, 1.04);
  addTowHooks(e.root, 0.66, 0.88, 2.45, steelMat);
  addTowHooks(e.root, 0.84, 0.88, -2.46, steelMat);

  // =========================================================================
  // AUTHENTIC IS-2 MODEL 1944 REAR ENGINE DECK & STEEPLY SLOPED REAR TRANSOM
  // Verified directly against Eduard 1/35 high-res close-ups & Tank Archives
  // real IS-2 overhead rear walkaround photo:
  //   1) Forward outer shoulder intake mesh grilles (x = ±0.88, z = -0.94)
  //      flanking a solid olive forward engine deck behind the turret
  //   2) Broad rear half of deck (z = -1.14..-1.90): ICONIC TWIN SIDE-BY-SIDE
  //      WIDE LONGITUDINAL LOUVERED EXHAUST GRILLES divided by a center spine!
  //   3) Steeply sloped (~46°) flat IS-2 rear armor plate (z = -1.94..-2.44):
  //      - ZERO T-34 boxy exhaust cowls on the sloped rear face!
  //      - Top horizontal bolted seam/hinge bar across the upper edge
  //      - ICONIC BOLTED ARCH-TOPPED / SEMICIRCULAR TRANSMISSION HATCH with
  //        arched perimeter bolts, central tow/travel-lock bracket, & side bolt rows!
  // =========================================================================
  // 1) Twin narrow rectangular outer-shoulder intake grilles (inboard of forward fuel drums, Eduard 1/35!)
  for (const side of [-1, 1]) {
    const inFrame = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.045, 0.56), oliveDark);
    inFrame.position.set(side * 0.88, 1.418, -0.96);
    e.root.add(inFrame);

    const inWell = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.036, 0.48), darkMat);
    inWell.position.set(side * 0.88, 1.43, -0.96);
    e.root.add(inWell);

    for (let s = 0; s < 5; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.018, 0.022), oliveDark);
      slat.position.set(side * 0.88, 1.446, -0.78 - s * 0.09);
      e.root.add(slat);
    }
  }

  // 2) ICONIC IS-2 TWIN SIDE-BY-SIDE WIDE LONGITUDINAL LOUVERED REAR GRILLES (z = -1.14..-1.90)
  //    Covers the broad rear half of the engine deck right up to the rear slope seam!
  const louverOuterFrame = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.05, 0.78), oliveDark);
  louverOuterFrame.position.set(0, 1.42, -1.52);
  e.root.add(louverOuterFrame);

  // Solid 4BO-olive longitudinal center spine dividing the left & right louvered bays
  const louverCenterSpine = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.8), oliveMain);
  louverCenterSpine.position.set(0, 1.428, -1.52);
  e.root.add(louverCenterSpine);

  for (const side of [-1, 1]) {
    const bayX = side * 0.46;
    const bayWell = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.04, 0.7), darkMat);
    bayWell.position.set(bayX, 1.432, -1.52);
    e.root.add(bayWell);

    // Subtle mid-bay lengthwise stiffener bar + 9 crisp parallel transverse louver slats (Eduard 1/35!)
    const midBar = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.046, 0.7), oliveDark);
    midBar.position.set(bayX, 1.436, -1.52);
    e.root.add(midBar);

    for (let s = 0; s < 9; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.022, 0.026), oliveMain);
      slat.position.set(bayX, 1.45, -1.22 - s * 0.075);
      e.root.add(slat);
    }
  }

  // Compact low-profile side-shoulder exhaust outlets tucked neatly behind rear fuel drums (NOT boxy rear cowls!)
  for (const side of [-1, 1]) {
    const exPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.28, 10), rustMat);
    exPipe.rotation.x = Math.PI / 2;
    exPipe.position.set(side * 1.04, 1.38, -1.82);
    exPipe.castShadow = true;
    e.root.add(exPipe);

    const exTip = new THREE.Mesh(new THREE.CircleGeometry(0.038, 8), darkMat);
    exTip.rotation.y = Math.PI;
    exTip.position.set(side * 1.04, 1.38, -1.962);
    e.root.add(exTip);
  }

  // 3) STEEPLY SLOPED (~46°) IS-2 REAR UPPER ARMOR PLATE (Tank Archives real tank & Eduard 1/35!):
  //    Horizontal bolted top seam bar + ICONIC BOLTED ARCH-TOPPED / SEMICIRCULAR TRANSMISSION HATCH!
  const rearSlopeAngle = -Math.atan2(0.52, 0.5); // matches upperHull rear slope (-1.94, 1.40) -> (-2.44, 0.88)
  const rearPlateGroup = new THREE.Group();
  rearPlateGroup.position.set(0, 1.14, -2.19);
  rearPlateGroup.rotation.x = rearSlopeAngle;

  // Horizontal bolted top seam/hinge bar right across the top edge of the sloped rear plate
  const topSeamBar = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.048, 0.072), oliveDark);
  topSeamBar.position.set(0, 0.026, 0.31);
  rearPlateGroup.add(topSeamBar);
  for (let i = 0; i < 8; i++) {
    const bx = -0.84 + (i / 7) * 1.68;
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.026, 6), steelMat);
    b.position.set(bx, 0.052, 0.31);
    rearPlateGroup.add(b);
  }

  // Iconic IS-2 BOLTED ARCH-TOPPED / SEMICIRCULAR ("HORSESHOE") TRANSMISSION ACCESS HATCH
  // After rotateX(-PI/2): (x, y, z) -> (x, z, -y), so flat bottom at y = +0.24 maps to z = -0.24
  // (lower rear crease) and rounded dome arch at y = -0.22 maps to z = +0.22 (upper rear plate)!
  const dArchShape = new THREE.Shape();
  dArchShape.moveTo(-0.56, 0.24);
  dArchShape.lineTo(0.56, 0.24);
  dArchShape.lineTo(0.56, 0.04);
  dArchShape.bezierCurveTo(0.56, -0.26, -0.56, -0.26, -0.56, 0.04);
  dArchShape.closePath();

  const archHatchGeo = new THREE.ExtrudeGeometry(dArchShape, {
    depth: 0.038,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 20,
  });
  archHatchGeo.rotateX(-Math.PI / 2); // XY -> XZ with extrusion along +Y outward from sloped rear plate!

  const archHatch = new THREE.Mesh(archHatchGeo, oliveMain);
  archHatch.position.y = 0.008;
  archHatch.castShadow = true;
  rearPlateGroup.add(archHatch);

  // Dark recessed seam outline + perimeter bolts ringing the arched transmission hatch (Tank Archives photo!)
  const archBoltPts = [
    [-0.5, -0.2],
    [-0.5, -0.06],
    [-0.4, 0.08],
    [-0.2, 0.16],
    [0.0, 0.18],
    [0.2, 0.16],
    [0.4, 0.08],
    [0.5, -0.06],
    [0.5, -0.2],
    [-0.24, -0.2],
    [0.24, -0.2],
  ];
  for (const [bx, bz] of archBoltPts) {
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.032, 6), oliveDark);
    bolt.position.set(bx, 0.056, bz);
    rearPlateGroup.add(bolt);
  }

  // Central heavy towing/travel-lock shackle lug & twin angled stiffening ribs (Tank Archives & Eduard 1/35!)
  const centerLug = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.14), oliveDark);
  centerLug.position.set(0, 0.065, -0.04);
  rearPlateGroup.add(centerLug);

  const towRing = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.016, 6, 12), steelMat);
  towRing.rotation.x = Math.PI / 2;
  towRing.position.set(0, 0.085, -0.08);
  rearPlateGroup.add(towRing);

  // Flanking sloped side-edge bolt rows along left & right borders of the rear armor plate (Eduard 1/35!)
  for (const side of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const bz = -0.22 + k * 0.12;
      const sideBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.028, 6), oliveDark);
      sideBolt.position.set(side * 0.88, 0.025, bz);
      rearPlateGroup.add(sideBolt);
    }
  }

  e.root.add(rearPlateGroup);

  // 2 external horizontal cylindrical fuel drums per side mounted cleanly on the rear fenders (Kubinka & AHM!)
  addSovietFuelDrums(e.root, 1.35, 1.24, [-0.8, -1.62], oliveMain, oliveDark, steelMat, 0.16, 0.7);

  // =========================================================================
  // SCULPTED IS-2 MODEL 1944 CAST BOAT/TEARDROP TURRET & FLUSH WIDENED MANTLET
  // True heavy-tank proportions (significantly larger than T-34-85's 2.24x1.88x0.72!):
  //   - 1,800mm turret ring (r = 0.90) seated at z = +0.46, y = 1.40
  //   - Turret: 2.58 L x 2.22 W x 0.88 H (53% hull L, 67% full track W / 103% upper deck W!)
  //   - Narrow rounded cast prow (W = 1.22) -> wide heavy mid cheeks (W = 2.22) -> tapered bustle (W = 1.08)
  //   - FLUSH integrated widened 1944 cast mantlet seated cleanly INSIDE turret front
  //   - Flat roof y_world = 2.32, cupola top ~2.49, muzzle world z = +4.57 (+2.15 u overhang)
  // =========================================================================
  e.turret.position.set(0, 1.4, 0.46);
  e.root.add(e.turret);

  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.96, 0.085, 32), oliveDark);
  ring.position.y = 0.038;
  e.turret.add(ring);

  // Exact IS-2 Model 1944 sleek cast boat/teardrop planform (6 rounded cast stations)
  const is2HexVerts = [
    [0.61, 1.08], // V0: Front-Left rounded cast prow cheek (front W = 1.22)
    [1.11, -0.2], // V1: Mid-Left wide cast cheek flanking cupola (max W = 2.22!)
    [0.54, -1.38], // V2: Rear-Left tapered rounded bustle corner (rear W = 1.08)
    [-0.54, -1.38], // V3: Rear-Right tapered rounded bustle corner
    [-1.11, -0.2], // V4: Mid-Right wide cast cheek flanking loader hatch
    [-0.61, 1.08], // V5: Front-Right rounded cast prow cheek
  ];
  const is2Fillets = [0.34, 0.44, 0.34, 0.34, 0.44, 0.34];
  const is2PlanRaw = resampleClosedPlanform(buildRoundedHexPlanform(is2HexVerts, is2Fillets, 7, 7), 72);

  // Smooth organic heavy cast fullness along front nose (+0.08 -> z = +1.16) & rear bustle (-0.04 -> z = -1.42)
  const is2Plan = is2PlanRaw.map(([px, pz]) => {
    let x = px;
    let z = pz;
    if (pz > 0.8) {
      const f = Math.max(0, 1 - (px / 0.68) * (px / 0.68));
      z += 0.08 * f * f;
    } else if (pz < -1.08) {
      const r = Math.max(0, 1 - (px / 0.62) * (px / 0.62));
      z -= 0.04 * r * r;
    }
    return [x, z];
  });

  // Vertical sculpting stops: [v, yFrac, sideScale, frontScale, rearScale, ringBlend]
  // Lower cast undercut cleanly fits 1,800mm ring while overhanging rear bustle clears engine deck!
  const is2H = 0.88; // Flat roof at y_world = 1.40 + 0.04 + 0.88 = 2.32 u!
  const is2VertStops = [
    [0.0, 0.0, 0.8, 0.78, 0.64, 0.84], // Circular ring throat seated on 1,800mm ring (r = 0.90)
    [0.09, 0.08, 0.9, 0.9, 0.82, 0.38], // Crisp lower cast undercut flare
    [0.18, 0.17, 0.99, 0.985, 0.985, 0.0], // Full cast lower belt
    [0.32, 0.31, 1.0, 1.0, 1.0, 0.0], // Peak lower cast width (±1.11)
    [0.58, 0.58, 0.925, 0.965, 0.965, 0.0], // Heavy sloped cast armor walls (~18°)
    [0.84, 0.85, 0.848, 0.905, 0.915, 0.0], // Upper cast armor wall approaching shoulder
    [0.93, 0.945, 0.812, 0.865, 0.885, 0.0], // Thick rounded cast roof shoulder bevel
    [1.0, 1.0, 0.785, 0.835, 0.862, 0.0], // Broad flat cast/welded roof perimeter
  ];
  const sampleIs2Stop = (v) => {
    if (v <= 0) return is2VertStops[0];
    if (v >= 1) return is2VertStops[is2VertStops.length - 1];
    for (let i = 0; i < is2VertStops.length - 1; i++) {
      const a = is2VertStops[i];
      const b = is2VertStops[i + 1];
      if (v >= a[0] && v <= b[0]) {
        const t = (v - a[0]) / (b[0] - a[0]);
        return a.map((av, idx) => av + (b[idx] - av) * t);
      }
    }
    return is2VertStops[is2VertStops.length - 1];
  };

  const evalIs2TurretPt = (idx, v) => {
    const [px, pz] = is2Plan[((idx % 72) + 72) % 72];
    const [, yFrac, sideScale, frontScale, rearScale, ringBlend] = sampleIs2Stop(v);
    const zScale = pz >= 0 ? frontScale : rearScale;
    let x = px * sideScale;
    let z = pz * zScale;

    if (ringBlend > 0) {
      const rLen = Math.hypot(px, pz) || 1;
      const cx = (px / rLen) * 0.9;
      const cz = (pz / rLen) * 0.9;
      x = x * (1 - ringBlend) + cx * ringBlend;
      z = z * (1 - ringBlend) + cz * ringBlend;
    }

    let y = yFrac * is2H;
    // Lift underside of overhanging rear bustle slightly so it clears engine deck cleanly at 360°!
    if (v < 0.16 && pz < -0.72) {
      const rearFactor = Math.min(1, (-pz - 0.72) / 0.7);
      const liftFactor = (1 - v / 0.16) * rearFactor;
      y += 0.115 * liftFactor;
    }
    // Gentle front roof brow roll blending smoothly into the top of the flush widened 1944 mantlet!
    if (v > 0.8 && pz > 0.72) {
      const fwdFactor = Math.min(1, (pz - 0.72) / 0.44);
      const topFactor = (v - 0.8) / 0.2;
      y -= 0.048 * fwdFactor * fwdFactor * topFactor;
    }
    return { x, y, z };
  };

  const isRadial = 72;
  const isVert = 16;
  const isPos = [];
  const isIdx = [];
  const pushIsV = (x, y, z) => {
    const id = isPos.length / 3;
    isPos.push(x, y, z);
    return id;
  };
  const isRings = [];
  for (let j = 0; j <= isVert; j++) {
    const v = j / isVert;
    const rArr = [];
    for (let i = 0; i < isRadial; i++) {
      const pt = evalIs2TurretPt(i, v);
      rArr.push(pushIsV(pt.x, pt.y, pt.z));
    }
    isRings.push(rArr);
  }
  for (let j = 0; j < isVert; j++) {
    const r0 = isRings[j];
    const r1 = isRings[j + 1];
    for (let i = 0; i < isRadial; i++) {
      const next = (i + 1) % isRadial;
      isIdx.push(r0[i], r0[next], r1[i], r0[next], r1[next], r1[i]);
    }
  }
  // Crisp flat cast turret roof cap
  const isTopPts = [];
  let tsx = 0,
    tsz = 0;
  for (let i = 0; i < isRadial; i++) {
    const pt = evalIs2TurretPt(i, 1);
    isTopPts.push(pt);
    tsx += pt.x;
    tsz += pt.z;
  }
  const isTopCenter = pushIsV(tsx / isRadial, is2H + 0.004, tsz / isRadial - 0.05);
  const isTopRim = isTopPts.map((pt) => pushIsV(pt.x, pt.y, pt.z));
  for (let i = 0; i < isRadial; i++) {
    const next = (i + 1) % isRadial;
    isIdx.push(isTopCenter, isTopRim[i], isTopRim[next]);
  }
  // Watertight bottom cap
  const isBotPts = [];
  let bsx = 0,
    bsz = 0;
  for (let i = 0; i < isRadial; i++) {
    const pt = evalIs2TurretPt(i, 0);
    isBotPts.push(pt);
    bsx += pt.x;
    bsz += pt.z;
  }
  const isBotCenter = pushIsV(bsx / isRadial, 0, bsz / isRadial);
  const isBotRim = isBotPts.map((pt) => pushIsV(pt.x, pt.y, pt.z));
  for (let i = 0; i < isRadial; i++) {
    const next = (i + 1) % isRadial;
    isIdx.push(isBotCenter, isBotRim[next], isBotRim[i]);
  }

  const turretGeo = new THREE.BufferGeometry();
  turretGeo.setAttribute('position', new THREE.Float32BufferAttribute(isPos, 3));
  turretGeo.setIndex(isIdx);
  turretGeo.computeVertexNormals();

  const turretBody = new THREE.Mesh(turretGeo, oliveMain);
  turretBody.position.y = 0.04;
  turretBody.castShadow = true;
  turretBody.receiveShadow = true;
  e.turret.add(turretBody);

  // Iconic Battle of Berlin (May 1945) Painted White Horizontal Air-Recognition Turret Band
  // wrapping cleanly along both cast cheeks & rear bustle (stopping clear of front mantlet)
  const berlinStripeMat = e._track(
    makeStyledMaterial(0xeae6da, { roughness: 0.86, metalness: 0.04 })
  );
  berlinStripeMat.polygonOffset = true;
  berlinStripeMat.polygonOffsetFactor = -2;
  const bandPos = [];
  const bandIdx = [];
  const pushBandV = (x, y, z) => {
    const id = bandPos.length / 3;
    bandPos.push(x, y, z);
    return id;
  };
  const vBandLo = 0.67;
  const vBandHi = 0.8;
  const bandOff = 0.015;
  for (let i = 0; i < isRadial; i++) {
    const next = (i + 1) % isRadial;
    const p0Lo = evalIs2TurretPt(i, vBandLo);
    const p1Lo = evalIs2TurretPt(next, vBandLo);
    if (p0Lo.z > 0.72 || p1Lo.z > 0.72) continue;
    const p0Hi = evalIs2TurretPt(i, vBandHi);
    const p1Hi = evalIs2TurretPt(next, vBandHi);
    const lift = (p) => {
      const r = Math.hypot(p.x, p.z) || 1;
      return [p.x + (p.x / r) * bandOff, p.y, p.z + (p.z / r) * bandOff];
    };
    const a = pushBandV(...lift(p0Lo));
    const b = pushBandV(...lift(p1Lo));
    const c = pushBandV(...lift(p0Hi));
    const d = pushBandV(...lift(p1Hi));
    bandIdx.push(a, b, c, b, d, c);
  }
  const bandGeo = new THREE.BufferGeometry();
  bandGeo.setAttribute('position', new THREE.Float32BufferAttribute(bandPos, 3));
  bandGeo.setIndex(bandIdx);
  bandGeo.computeVertexNormals();
  const berlinBandMesh = new THREE.Mesh(bandGeo, berlinStripeMat);
  berlinBandMesh.position.y = 0.04;
  e.turret.add(berlinBandMesh);

  // Subtle Berlin 1945 white tactical roof identification bar across rear turret roof
  const roofBar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.016, 0.17), berlinStripeMat);
  roofBar.position.set(0, 0.04 + is2H + 0.012, -0.78);
  e.turret.add(roofBar);

  // Subtle recessed welded roof plate perimeter seam
  const isWeldPts = [];
  for (let i = 0; i < isRadial; i++) {
    const pt = isTopPts[i];
    if (pt.z < 0.78) {
      isWeldPts.push(new THREE.Vector3(pt.x * 0.91, 0.04 + is2H + 0.005, pt.z * 0.91));
    }
  }
  if (isWeldPts.length > 4) {
    const weldCurve = new THREE.CatmullRomCurve3(isWeldPts, false);
    e.turret.add(new THREE.Mesh(new THREE.TubeGeometry(weldCurve, 48, 0.012, 5, false), oliveDark));
  }

  // -------------------------------------------------------------------------
  // FLUSH INTEGRATED WIDENED IS-2 MODEL 1944 GUN MANTLET
  // Sits FLUSH (+0.025 u) inside the curved cast front turret opening —
  // ZERO protruding boxy collar or sticking-out cylinder!
  // -------------------------------------------------------------------------
  const gunAxisY = 0.475;
  const imCols = 14;
  const imRows = 12;
  const imPos = [];
  const imIdx = [];
  const imHalfW = 0.435;
  const evalIs2MantletPt = (u, vNorm, proud = 0.026) => {
    const x = (u * 2 - 1) * imHalfW;
    const vT = 0.16 + vNorm * 0.72;
    const [, yFrac, , frontScale] = sampleIs2Stop(vT);
    const y = 0.04 + yFrac * is2H;
    const xNorm = x / 0.68;
    const baseZ = (1.08 + 0.08 * Math.pow(Math.max(0, 1 - xNorm * xNorm), 2)) * frontScale;
    const cylBulge = Math.cos((vNorm - 0.46) * Math.PI * 0.92) * 0.03;
    const edgeTuck = 1 - Math.pow(Math.abs(u * 2 - 1), 6) * 0.38;
    const z = baseZ + (proud + cylBulge) * edgeTuck;
    return { x, y, z };
  };
  for (let r = 0; r <= imRows; r++) {
    const vn = r / imRows;
    for (let c = 0; c <= imCols; c++) {
      const pt = evalIs2MantletPt(c / imCols, vn, 0.026);
      imPos.push(pt.x, pt.y, pt.z);
    }
  }
  const imStride = imCols + 1;
  for (let r = 0; r < imRows; r++) {
    for (let c = 0; c < imCols; c++) {
      const a = r * imStride + c;
      const b = a + 1;
      const d = (r + 1) * imStride + c;
      const f = d + 1;
      imIdx.push(a, b, f, a, f, d);
    }
  }
  const is2MantletGeo = new THREE.BufferGeometry();
  is2MantletGeo.setAttribute('position', new THREE.Float32BufferAttribute(imPos, 3));
  is2MantletGeo.setIndex(imIdx);
  is2MantletGeo.computeVertexNormals();
  const flushMantlet = new THREE.Mesh(is2MantletGeo, oliveMain);
  flushMantlet.castShadow = true;
  e.turret.add(flushMantlet);

  // Two crisp dark recessed vertical cheek seam grooves framing the flush widened 1944 mantlet!
  for (const side of [-1, 1]) {
    const seamPts = [];
    for (let k = 0; k <= 10; k++) {
      const pt = evalIs2MantletPt(side > 0 ? 1 : 0, k / 10, 0.018);
      seamPts.push(new THREE.Vector3(pt.x + side * 0.009, pt.y, pt.z));
    }
    const seamCurve = new THREE.CatmullRomCurve3(seamPts);
    e.turret.add(new THREE.Mesh(new THREE.TubeGeometry(seamCurve, 12, 0.02, 6, false), darkMat));
  }

  // Thin armored top brow splash strip flush along upper edge of the widened mantlet
  const is2RainGuard = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.032, 0.16), oliveDark);
  is2RainGuard.position.set(0, 0.88, 0.91);
  is2RainGuard.rotation.x = 0.22;
  e.turret.add(is2RainGuard);

  // Compact smoothly blended cast 122mm D-25T trunnion boss / dust collar (zero boxy protrusion!)
  const is2BossProfile = [
    new THREE.Vector2(0.23, 0.0),
    new THREE.Vector2(0.205, 0.06),
    new THREE.Vector2(0.175, 0.16),
    new THREE.Vector2(0.152, 0.26),
    new THREE.Vector2(0.132, 0.32),
    new THREE.Vector2(0.104, 0.33),
  ];
  const is2GunBoss = new THREE.Mesh(new THREE.LatheGeometry(is2BossProfile, 18), oliveMain);
  is2GunBoss.rotation.x = Math.PI / 2;
  is2GunBoss.position.set(0, gunAxisY, 1.12);
  is2GunBoss.castShadow = true;
  e.turret.add(is2GunBoss);

  // Recessed coaxial DT MG port (-X right) & gunner's telescopic sight port (+X left) on flush mantlet
  const coaxPort = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.06, 10), darkMat);
  coaxPort.rotation.x = Math.PI / 2;
  coaxPort.position.set(-0.28, gunAxisY + 0.01, 1.16);
  e.turret.add(coaxPort);

  const coaxTip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.024, 0.13, 8), steelMat);
  coaxTip.rotation.x = Math.PI / 2;
  coaxTip.position.set(-0.28, gunAxisY + 0.01, 1.19);
  e.turret.add(coaxTip);

  const sightPort = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.05, 10), darkMat);
  sightPort.rotation.x = Math.PI / 2;
  sightPort.position.set(0.27, gunAxisY + 0.035, 1.16);
  e.turret.add(sightPort);

  // -------------------------------------------------------------------------
  // ROOF FITTINGS (+X = VEHICLE LEFT, -X = VEHICLE RIGHT — verified vs 4-view blueprint!)
  // -------------------------------------------------------------------------
  const isRoofY = 0.04 + is2H; // 0.92
  // Prominent cylindrical VEHICLE-LEFT (+X) commander's cupola (Cinnamon Bear peeking out!)
  addSovietCupola(e.turret, 0.38, isRoofY - 0.005, -0.26, 0.31, 0.17, oliveMain, oliveDark, darkMat, 5);

  // VEHICLE-RIGHT (-X) circular loader's hatch
  addSovietRoundHatch(e.turret, -0.36, isRoofY - 0.005, -0.16, 0.24, oliveMain, oliveDark, darkMat, {
    open: false,
    cupolaH: 0.05,
  });

  // Rear roof mushroom ventilator dome behind cupola/hatch
  const isVentBase = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.155, 0.045, 14), oliveDark);
  isVentBase.position.set(0.06, isRoofY + 0.014, -0.94);
  e.turret.add(isVentBase);
  const isVentDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    oliveMain
  );
  isVentDome.scale.set(1, 0.52, 1);
  isVentDome.position.set(0.06, isRoofY + 0.03, -0.94);
  e.turret.add(isVentDome);

  // Twin forward armored periscope hoods
  for (const [px, pz] of [
    [0.34, 0.4],
    [-0.34, 0.34],
  ]) {
    const peri = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.085, 0.135), oliveDark);
    peri.position.set(px, isRoofY + 0.04, pz);
    e.turret.add(peri);
  }

  // Compact roof-mounted 12.7mm DShK Heavy AA Machine Gun on rear pintle ring (-X right-rear of cupola!)
  const dshk = new THREE.Group();
  dshk.position.set(-0.32, isRoofY, -0.58);

  const pintle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.044, 0.28, 8), steelMat);
  pintle.position.y = 0.14;
  dshk.add(pintle);

  const dshkGun = new THREE.Group();
  dshkGun.position.set(0, 0.3, 0.05);
  dshkGun.rotation.x = -0.16;
  dshkGun.rotation.y = -0.12;

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.105, 0.4), steelMat);
  dshkGun.add(receiver);

  const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.125, 0.2), oliveDark);
  ammoBox.position.set(0.105, -0.015, 0.03);
  dshkGun.add(ammoBox);

  const dshkBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.62, 8), steelMat);
  dshkBarrel.rotation.x = Math.PI / 2;
  dshkBarrel.position.z = 0.47;
  dshkGun.add(dshkBarrel);

  const dshkBrake = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.05, 0.092), steelMat);
  dshkBrake.position.z = 0.8;
  dshkGun.add(dshkBrake);

  const spadeGrip = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.058, 0.042), darkMat);
  spadeGrip.position.set(0, 0.014, -0.23);
  dshkGun.add(spadeGrip);

  dshk.add(dshkGun);
  e.turret.add(dshk);

  // Rear bustle DT ball machine gun + radio whip antenna on rear-left roof
  addRearBallMg(e.turret, 0, 0.48, -1.36, steelMat, darkMat);
  addWhipAntenna(e.turret, 0.58, isRoofY - 0.02, -0.86, 1.9);

  // Exact surface normal sampler on the sculpted IS-2 cast turret for flush Red Stars & single-facet handrails
  const is2SurfaceFrame = (zTarget, vTarget, sideSign) => {
    let bestI = 0;
    let bestErr = 1e9;
    for (let i = 0; i < isRadial; i++) {
      const pt = evalIs2TurretPt(i, vTarget);
      if (Math.sign(pt.x) !== sideSign || Math.abs(pt.x) < 0.4) continue;
      const err = Math.abs(pt.z - zTarget);
      if (err < bestErr) {
        bestErr = err;
        bestI = i;
      }
    }
    const pC = evalIs2TurretPt(bestI, vTarget);
    const pNext = evalIs2TurretPt((bestI + 1) % isRadial, vTarget);
    const pPrev = evalIs2TurretPt((bestI - 1 + isRadial) % isRadial, vTarget);
    const pUp = evalIs2TurretPt(bestI, Math.min(1, vTarget + 0.06));
    const pDn = evalIs2TurretPt(bestI, Math.max(0, vTarget - 0.06));
    const tanH = new THREE.Vector3(pNext.x - pPrev.x, 0, pNext.z - pPrev.z).normalize();
    const tanV = new THREE.Vector3(pUp.x - pDn.x, pUp.y - pDn.y, pUp.z - pDn.z).normalize();
    const norm = new THREE.Vector3().crossVectors(tanV, tanH).normalize();
    if (norm.x * sideSign < 0) norm.negate();
    return { pos: new THREE.Vector3(pC.x, pC.y + 0.04, pC.z), norm };
  };

  for (const side of [-1, 1]) {
    // Crisp flush Red Star on sloped mid-forward cast cheek
    const starF = is2SurfaceFrame(0.14, 0.56, side);
    const starYaw = Math.atan2(starF.norm.x, starF.norm.z);
    const starSlope = Math.asin(Math.max(-0.9, Math.min(0.9, starF.norm.y)));
    addSlopedSovietRedStar(
      e.turret,
      starF.pos.x + starF.norm.x * 0.016,
      starF.pos.y + starF.norm.y * 0.016,
      starF.pos.z + starF.norm.z * 0.016,
      0.46,
      starYaw,
      starSlope
    );

    // Armored pistol port & single clean tubular grab rail along rear-side bustle wall
    const portF = is2SurfaceFrame(0.48, 0.42, side);
    const port = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.06, 8), oliveDark);
    port.position.copy(portF.pos).addScaledVector(portF.norm, 0.015);
    port.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), portF.norm);
    e.turret.add(port);

    const railA = is2SurfaceFrame(-0.46, 0.66, side);
    const railB = is2SurfaceFrame(-1.06, 0.66, side);
    const pA = railA.pos.clone().addScaledVector(railA.norm, 0.075);
    const pB = railB.pos.clone().addScaledVector(railB.norm, 0.075);
    const railDir = new THREE.Vector3().subVectors(pB, pA);
    const railLen = railDir.length();
    const railMid = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);

    const railBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, railLen + 0.04, 8), steelMat);
    railBar.position.copy(railMid);
    railBar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), railDir.clone().normalize());
    e.turret.add(railBar);

    for (const endF of [railA, railB]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.095, 6), steelMat);
      post.position.copy(endF.pos).addScaledVector(endF.norm, 0.038);
      post.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), endF.norm);
      e.turret.add(post);
    }
  }

  // -------------------------------------------------------------------------
  // MASSIVE LONG 122mm D-25T L/43 GUN BARREL (+2.15 u overhang past nose!)
  // Deeply seated inside flush mantlet + cast trunnion boss for heavy recoil
  // -------------------------------------------------------------------------
  e.barrelGroup = new THREE.Group();
  e.barrelGroup.position.set(0, gunAxisY, 1.15); // World pivot z = 0.46 + 1.15 = 1.61
  e.turret.add(e.barrelGroup);

  // Rear recessed recoil shank tucked inside cast trunnion boss (clears full recoil travel!)
  const breechSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.135, 0.84, 16), oliveMain);
  breechSleeve.rotation.x = Math.PI / 2;
  breechSleeve.position.z = 0.14;
  breechSleeve.castShadow = true;
  e.barrelGroup.add(breechSleeve);

  // Long heavy tapered 122mm D-25T tube -> ends cleanly inside 4BO-olive double-baffle brake
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.098, 2.24, 16), steelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = 1.54;
  barrel.castShadow = true;
  e.barrelGroup.add(barrel);

  // Prominent slotted double-baffle ("T-shaped") 122mm muzzle brake painted 4BO olive + crisp dark side slots + deep hollow bore!
  const brake = addDoubleBaffleMuzzleBrake(e.barrelGroup, 0, 0, 2.76, 1.12, oliveMain);
  for (const side of [-1, 1]) {
    for (const sz of [-0.075, 0.075]) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.15, 0.074), boreMat);
      slot.position.set(side * 0.16, 0, sz);
      brake.add(slot);
    }
  }
  const deepBore = new THREE.Mesh(new THREE.CircleGeometry(0.092, 14), boreMat);
  deepBore.position.z = 0.21;
  brake.add(deepBore);

  // Exact muzzle tip at z_local = 2.96 -> world z = 1.61 + 2.96 = 4.57 (+2.15 u past hull nose!)
  e.muzzle.position.set(0, 0, 2.97);
  e.barrelGroup.add(e.muzzle);

  // Cinnamon Bear commander in Fur Ushanka (scale 0.88) peeking out of the IS-2 LEFT (+X) cupola!
  const bear = buildPlushSovietBear();
  bear.scale.setScalar(0.88);
  bear.position.set(0.38, isRoofY + 0.36, -0.26);
  e.turret.add(bear);
  e.commanderHead = bear;
}

// ============================================================================
// 5. IS-3 (MODEL 1945 · OBJECT 703) — SOVIET SUPER-HEAVY BREAKTHROUGH TANK
// Cohesive IS-2 / KV-2 chunky chassis + EXACT historical Okolelov turret L:W:H!
//   - Chassis: 5.04 L (z = -2.40..+2.64 proud pike prow!) x 3.28 W (trackX=±1.32, trackW=0.60)
//   - Heights: Belly 0.38, Fender 0.99, Deck 1.33, Dome Roof 2.06 (0.26 u lower than IS-2!)
//   - Turret Dome: EXACT historical Okolelov L:W:H = 1.144 : 1.000 : 0.309
//                  (2.70 L x 2.36 W x 0.73 H -> sits flush atop 2.40 W upper deck shoulders!)
//   - Pike Nose: Proud +0.42 u ahead of front tracks (z=+2.64 vs track front +2.22),
//                upward ^ front chevron, full-width sweeping upper pike cheeks capping
//                tracks cleanly & rising directly to meet the cast dome base!
//   - Mantlet: Compact curved vertical-cylinder cast shield nestled cleanly INSIDE
//              the pinched turret forehead + flanged circular gun-port ring & tapered collar
//   - Left (+X) open hatch: Amur Tiger Marshal · Right (-X) hatch: 12.7 mm DShK AA MG
// ============================================================================

/**
 * Watertight welded IS-3 hull with MATHEMATICALLY COPLANAR 2-PLATE PIKE NOSE!
 * Verified directly against File:IS-3_frontal_view.JPG & N. Okolelov 1945:
 *   - The entire frontal upper hull consists of just TWO completely flat steel
 *     armor plates (Left +X & Right -X), each lying on ONE exact plane:
 *         z(x, y) = zApex - kx * |x| + ky * (yDeck - y)
 *     extending continuously all the way from the outer chassis side edge
 *     (|x| = 1.58) to a single straight welded ridge down the center (x = 0).
 *   - From above, the two plates form a VERY OBTUSE wedge (~148° prow edge,
 *     ~127° deck/fender intersection) — zero acute beak and zero side crease!
 */
function createIs3PikeHullGeo() {
  const pos = [];
  const idx = [];

  const vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const vCross = (u, v) => [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ];
  const vDot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];

  const addOutTri = (a, b, c, outHint) => {
    const n = vCross(vSub(b, a), vSub(c, a));
    const base = pos.length / 3;
    if (vDot(n, outHint) >= 0) {
      pos.push(...a, ...b, ...c);
    } else {
      pos.push(...a, ...c, ...b);
    }
    idx.push(base, base + 1, base + 2);
  };
  const addOutQuad = (a, b, c, d, outHint) => {
    addOutTri(a, b, c, outHint);
    addOutTri(a, c, d, outHint);
  };

  // Key verified hull coordinates (facing +Z, +X = Left, -X = Right)
  const yBelly = 0.38;
  const yProwC = 0.86;   // Center pike prow peak (gentle upward ^ chevron!)
  const yProwS = 0.76;   // Inner-track prow corners
  const yFend = 0.99;    // Horizontal front mudguard & slim 1945 fender shelf
  const yApex = 1.19;    // Front pike apex — sits lower than main deck (1.33) so driver's roof plate slopes DOWN ~10.5°!
  const yDeck = 1.33;    // Flat horizontal main upper hull deck behind driver's sloped plate
  const yRearC = 0.88;   // Rear transom mid-crease

  const xIn = 1.02;      // Flush to inner track walls (trackX=1.32, trackW=0.60)
  const xSpon = 1.58;    // Outer chassis side edge over tracks!
  const xDeck = 1.20;    // Flat upper hull deck shoulder

  // EXACT COPLANAR PIKE PLANE EQUATION: z(x, y) = zApex - kx*|x| + ky*(yApex - y)
  // Guarantees 0.0000 non-planarity across the entire Left & Right pike plates!
  const zApex = 1.84;
  const kx = 0.393;      // Very obtuse 21.5° sweep-back -> 137°–158° VERY OBTUSE from above!
  const ky = 2.00;       // Sleek ~63° IS-3 glacis slope (zProwC = 1.84 + 2.00*0.33 = 2.50!)
  const pikeZ = (ax, y) => zApex - kx * Math.abs(ax) + ky * (yApex - y);

  const zProwC = pikeZ(0, yProwC);       // +2.500 (proud ahead of tracks +2.21!)
  const zProwS = pikeZ(xIn, yProwS);     // +2.299 (very obtuse 158° prow meeting front of tracks!)
  const zMudIn = pikeZ(xIn, yFend);      // +1.839 (where flat pike meets inner mudguard top!)
  const zSponF = pikeZ(xSpon, yFend);    // +1.619 (where flat pike reaches outer chassis edge!)
  const zDeckF = pikeZ(xDeck, yDeck);    // +1.088 (hinge line where downward-sloping driver plate meets main deck!)

  const zDeckR = -1.94;
  const zRearC = -2.40;
  const zBellyF = 1.94;
  const zBellyR = -2.10;

  // All 6 vertices of each pike plate lie strictly on ONE flat plane!
  const A = [0, yProwC, zProwC];         // Center prow tip
  const B = [0, yApex, zApex];           // Center pike apex (lowered to 1.19 so driver's plate slopes downward!)
  const P_L = [xIn, yProwS, zProwS];     // Left inner-track prow corner
  const P_R = [-xIn, yProwS, zProwS];    // Right inner-track prow corner
  const M_L = [xIn, yFend, zMudIn];      // Left mudguard-to-pike inner junction
  const M_R = [-xIn, yFend, zMudIn];     // Right mudguard-to-pike inner junction
  const S_L = [xSpon, yFend, zSponF];    // Left outer chassis edge corner
  const S_R = [-xSpon, yFend, zSponF];   // Right outer chassis edge corner
  const D_L = [xDeck, yDeck, zDeckF];    // Left deck shoulder corner
  const D_R = [-xDeck, yDeck, zDeckF];   // Right deck shoulder corner

  const BF_L = [xIn, yBelly, zBellyF];
  const BF_R = [-xIn, yBelly, zBellyF];
  const BR_L = [xIn, yBelly, zBellyR];
  const BR_R = [-xIn, yBelly, zBellyR];

  const DR_L = [xDeck, yDeck, zDeckR];
  const DR_R = [-xDeck, yDeck, zDeckR];
  const SR_L = [xSpon, yFend, zDeckR];
  const SR_R = [-xSpon, yFend, zDeckR];

  const RC_L = [xIn, yRearC, zRearC];
  const RC_R = [-xIn, yRearC, zRearC];

  const TI_RL = [xIn, yFend, zDeckR];
  const TI_RR = [-xIn, yFend, zDeckR];

  // Exact analytical outward normals of the Left (+X) and Right (-X) flat pike plates
  const nPikeL = [kx, ky, 1];
  const nPikeR = [-kx, ky, 1];

  // 1) LOWER GLACIS (gentle upward ^ chevron between tracks — matches File:IS-3_frontal_view.JPG!)
  addOutTri(A, P_L, BF_L, [0.1, -0.55, 0.85]);
  addOutTri(A, BF_R, P_R, [-0.1, -0.55, 0.85]);
  addOutTri(A, BF_L, BF_R, [0, -0.55, 0.85]);

  // 2) TWO SINGLE COMPLETELY FLAT COPLANAR PIKE NOSE ARMOR PLATES (LEFT & RIGHT)!
  //    Each 5-gon (A -> P -> M -> S -> D -> B) lies 100% on ONE flat plane — zero crease!
  //    Left (+X) flat pike plate:
  addOutQuad(A, P_L, M_L, B, nPikeL);
  addOutQuad(B, M_L, S_L, D_L, nPikeL);
  //    Right (-X) flat pike plate:
  addOutQuad(A, B, M_R, P_R, nPikeR);
  addOutQuad(B, D_R, S_R, M_R, nPikeR);

  // 3) ANGLED 1945 UPPER SIDE SPONSON ARMOR (from S_L -> SR_L -> DR_L -> D_L)
  addOutQuad(S_L, SR_L, DR_L, D_L, [0.75, 0.66, 0]);
  addOutQuad(S_R, D_R, DR_R, SR_R, [-0.75, 0.66, 0]);

  // 4) SPONSON UNDERSIDE DECK OVER TRACKS (M -> S -> SR -> TI_R — watertight overhang soffit!)
  addOutQuad(M_L, S_L, SR_L, TI_RL, [0, -1, 0]);
  addOutQuad(M_R, TI_RR, SR_R, S_R, [0, -1, 0]);

  // 5) LOWER HULL VERTICAL SIDE TUB WALLS (flush to inner track walls ±1.02)
  addOutTri(P_L, BF_L, M_L, [1, 0, 0]);
  addOutTri(P_R, M_R, BF_R, [-1, 0, 0]);
  addOutQuad(M_L, BF_L, BR_L, TI_RL, [1, 0, 0]);
  addOutQuad(M_R, TI_RR, BR_R, BF_R, [-1, 0, 0]);
  addOutTri(TI_RL, BR_L, RC_L, [1, 0, 0]);
  addOutTri(TI_RR, RC_R, BR_R, [-1, 0, 0]);

  // 6) DOWNWARD-SLOPING TRIANGULAR DRIVER'S ROOF PLATE (B -> D_L -> D_R, ~10.5° forward tilt!) + FLAT MAIN DECK
  addOutTri(B, D_L, D_R, [0, 0.98, 0.18]);
  addOutQuad(D_L, DR_L, DR_R, D_R, [0, 1, 0]);

  // 7) SLOPED UPPER REAR TRANSOM (~44°) & REAR SPONSON TRANSITION CORNERS
  addOutQuad(DR_L, RC_L, RC_R, DR_R, [0, 0.68, -0.73]);
  addOutTri(DR_L, SR_L, RC_L, [0.45, 0.55, -0.70]);
  addOutTri(DR_R, RC_R, SR_R, [-0.45, 0.55, -0.70]);
  addOutTri(SR_L, TI_RL, RC_L, [0.3, -0.5, -0.8]);
  addOutTri(SR_R, RC_R, TI_RR, [-0.3, -0.5, -0.8]);

  // 8) LOWER REAR TRANSOM & FLAT BELLY PLATE
  addOutQuad(RC_L, BR_L, BR_R, RC_R, [0, -0.55, -0.83]);
  addOutQuad(BF_L, BF_R, BR_R, BR_L, [0, -1, 0]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function buildIs3Model(e) {
  // Sept 7, 1945 Berlin Allied Victory Parade (IWM BU10257) factory-fresh dark satin 4BO
  const mats = makeSovietPalette(e, 'parade_4bo');
  const { oliveMain, oliveDark, oliveLight, steelMat, darkMat, boreMat, rustMat } = mats;

  // 1) EXPOSED 1945 IS-3 HEAVY RUNNING GEAR (6 closely-packed road wheels, 3 return rollers, rear sprocket)
  const trackWrapper = new THREE.Group();
  trackWrapper.position.z = -0.06; // spans z = -2.33 .. +2.21 (front track meets inner pike prow at +2.21!)
  e.root.add(trackWrapper);
  const trackTarget = { root: trackWrapper, wheels: e.wheels, _track: (m) => e._track(m) };
  addDetailedTrackRun(trackTarget, {
    trackX: 1.32,
    trackW: 0.60,
    length: 4.54,
    trackTopY: 0.96,
    wheelCount: 6,
    wheelR: 0.265,
    returnRollers: 3,
    rearDrive: true,
    fenderColor: mats.fenderColor,
    wheelColor: mats.wheelColor,
  });

  // 2) WATERTIGHT COPLANAR 2-PLATE PIKE-NOSE IS-3 HULL (y = 0.38..1.33, z = -2.40..+2.50!)
  const hullGeo = createIs3PikeHullGeo();
  const hullMesh = new THREE.Mesh(hullGeo, oliveMain);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  e.root.add(hullMesh);

  // Single crisp straight welded central pike ridge bead (A -> B)
  const pikeSpineCurve = new THREE.LineCurve3(
    new THREE.Vector3(0, 0.866, 2.506),
    new THREE.Vector3(0, 1.196, 1.84)
  );
  e.root.add(new THREE.Mesh(new THREE.TubeGeometry(pikeSpineCurve, 6, 0.018, 6, false), oliveLight));

  // Slim 1945 horizontal side fenders + authentic File:IS-3_frontal_view.JPG flat front mudguards
  // mounted right over the front tracks and tucking cleanly beneath the flat pike armor plates!
  for (const side of [-1, 1]) {
    // Full-length slim horizontal fender shelf right over upper track run (z = -1.94 .. +1.50)
    const fenderShelf = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.044, 3.44), oliveDark);
    fenderShelf.position.set(side * 1.33, 0.985, -0.22);
    fenderShelf.castShadow = true;
    e.root.add(fenderShelf);

    // Authentic flat horizontal front mudguard over front track (File:IS-3_frontal_view.JPG!):
    // Rear edge tucks cleanly under the diagonal pike-to-fender line (+1.47..+1.75), front caps track at +2.24!
    const fMudguard = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.046, 0.72), oliveMain);
    fMudguard.position.set(side * 1.33, 0.985, 1.88);
    fMudguard.castShadow = true;
    e.root.add(fMudguard);

    // Short front-angled mudguard nose lip & inner vertical splash flange (matches File:IS-3_frontal_view.JPG!)
    const fLip = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.044, 0.24), oliveMain);
    fLip.position.set(side * 1.33, 0.915, 2.28);
    fLip.rotation.x = 0.62;
    fLip.castShadow = true;
    e.root.add(fLip);

    const fInnerSide = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.22, 0.56), oliveDark);
    fInnerSide.position.set(side * 1.03, 0.88, 1.98);
    e.root.add(fInnerSide);

    // Subtle stiffener bar along upper edge of front mudguard (visible in File:IS-3_frontal_view.JPG!)
    const fTrim = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.042, 0.06), oliveDark);
    fTrim.position.set(side * 1.33, 1.022, 2.02);
    e.root.add(fTrim);

    // Curved rear mudguard flap hugging large rear drive sprocket
    const rFlap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.048, 0.44), oliveDark);
    rFlap.position.set(side * 1.33, 0.92, -2.16);
    rFlap.rotation.x = -0.44;
    rFlap.castShadow = true;
    e.root.add(rFlap);

    // 4 subtle 1945 fender clasp latches along angled upper sponson belt
    for (const lz of [0.95, 0.20, -0.55, -1.35]) {
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.068, 0.075), oliveDark);
      clasp.position.set(side * 1.54, 1.05, lz);
      e.root.add(clasp);
    }
  }

  // Authentic LOW FLUSH FORWARD-POINTING TRIANGULAR DRIVER'S HATCH mounted flush on the
  // DOWNWARD-SLOPING (~10.5°) front driver's roof plate (z=1.088 @ y=1.33 -> z=1.84 @ y=1.19)!
  // Visible directly beneath the full un-pinched cast turret forehead & mantlet (File:IS-3_frontal_view.JPG!)
  const drvSlopeAngle = Math.atan2(1.33 - 1.19, 1.84 - 1.088); // ~10.55° downward tilt toward +Z front!
  const drvGroup = new THREE.Group();
  const drvZ = 1.62;
  const drvY = 1.33 - (1.33 - 1.19) * ((drvZ - 1.088) / (1.84 - 1.088)); // exact height on sloped plate (~1.231!)
  drvGroup.position.set(0, drvY + 0.002, drvZ);
  drvGroup.rotation.x = drvSlopeAngle;

  const drvShape = new THREE.Shape();
  drvShape.moveTo(0, -0.19);
  drvShape.quadraticCurveTo(0.20, -0.13, 0.34, 0.05);
  drvShape.quadraticCurveTo(0.36, 0.09, 0.28, 0.10);
  drvShape.lineTo(-0.28, 0.10);
  drvShape.quadraticCurveTo(-0.36, 0.09, -0.34, 0.05);
  drvShape.quadraticCurveTo(-0.20, -0.13, 0, -0.19);
  drvShape.closePath();
  const drvGeo = new THREE.ExtrudeGeometry(drvShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 12,
  });
  drvGeo.rotateX(-Math.PI / 2);
  drvGroup.add(new THREE.Mesh(drvGeo, oliveDark));

  const drvRim = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.094, 0.02, 14), oliveMain);
  drvRim.position.set(0, 0.025, 0.015);
  drvGroup.add(drvRim);
  const drvPort = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.016, 12), oliveDark);
  drvPort.position.set(0, 0.033, 0.015);
  drvGroup.add(drvPort);
  e.root.add(drvGroup);

  // ICONIC STYLIZED SPARE TRACK LINK RACKS ON BOTH FLAT FRONTAL PIKE PLATES (File:IS-3_frontal_view.JPG!)
  // Mounted 100% mathematically flush on the exact Left/Right coplanar pike plane basis (kx=0.393, ky=2.00)!
  const trackPadMat = e._track(makeStyledMaterial(0x3a403a, { roughness: 0.84, metalness: 0.34 }));
  for (const side of [-1, 1]) {
    const rack = new THREE.Group();
    const rx = side * 0.36;
    const ry = 0.99;
    const rz = 1.84 - 0.393 * Math.abs(rx) + 2.00 * (1.19 - ry); // exact point on coplanar pike plane!
    rack.position.set(rx, ry, rz);

    const nOut = new THREE.Vector3(side * 0.393, 2.00, 1.0).normalize();
    const upProj = new THREE.Vector3(0, 1, 0).addScaledVector(nOut, -nOut.y).normalize();
    const xAxis = new THREE.Vector3().crossVectors(upProj, nOut).normalize();
    const zAxis = upProj.clone().negate();
    const basisMat = new THREE.Matrix4().makeBasis(xAxis, nOut, zAxis);
    rack.quaternion.setFromRotationMatrix(basisMat);

    for (const lz of [-0.125, 0.125]) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.036, 0.21), trackPadMat);
      pad.position.set(0, 0.022, lz);
      pad.castShadow = true;
      pad.receiveShadow = true;
      rack.add(pad);

      for (const gz of [-0.06, 0.06]) {
        const grouser = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.016, 0.038), darkMat);
        grouser.position.set(0, 0.044, lz + gz);
        rack.add(grouser);
      }

      const horn = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.072, 0.088), steelMat);
      horn.position.set(0, 0.062, lz);
      horn.castShadow = true;
      rack.add(horn);
    }
    const pinBar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.40, 8), steelMat);
    pinBar.rotation.z = Math.PI / 2;
    pinBar.position.set(0, 0.032, 0);
    rack.add(pinBar);

    e.root.add(rack);
  }

  // Vehicle-LEFT (+X) Headlamp mounted on the flat left pike plate right under the turret cheek (File:IS-3_frontal_view.JPG!)
  // On left pike plane: x=0.72, y=1.13 -> z = 1.84 - 0.393*0.72 + 2.00*(1.19-1.13) = 1.677
  addSovietHeadlamp(e.root, 0.72, 1.18, 1.69, oliveDark, steelMat);
  for (const hx of [1.20, 1.34]) {
    const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.04, 0.11, 8), steelMat);
    horn.rotation.x = Math.PI / 2;
    horn.position.set(hx, 1.03, 1.98);
    e.root.add(horn);
  }

  // Heavy vertical cast tow hooks proudly mounted on BOTH flat pike cheeks inboard of the fenders
  // (x = ±0.74, y = 0.92 -> pikeZ(0.74, 0.92) = +2.089!)
  for (const side of [-1, 1]) {
    const fHook = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.16, 0.15), steelMat);
    fHook.position.set(side * 0.74, 0.95, 2.11);
    fHook.rotation.x = 0.44;
    fHook.rotation.y = side * 0.36;
    fHook.castShadow = true;
    e.root.add(fHook);

    const rHook = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.16, 0.14), steelMat);
    rHook.position.set(side * 0.68, 0.72, -2.33);
    e.root.add(rHook);
  }

  // 3) AUTHENTIC 2-ZONE IS-3 REAR ENGINE DECK (Okolelov Top View!)
  //    Zone 1 (z = -0.94..-1.36): Forward 3-bay longitudinal intake louvers cleanly behind turret rear (-0.92!)
  for (const bx of [-0.66, 0, 0.66]) {
    const z1Frame = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.042, 0.42), oliveDark);
    z1Frame.position.set(bx, 1.344, -1.15);
    e.root.add(z1Frame);
    const z1Well = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.036, 0.35), darkMat);
    z1Well.position.set(bx, 1.354, -1.15);
    e.root.add(z1Well);
    for (let s = -2; s <= 2; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.022, 0.35), oliveMain);
      slat.position.set(bx + s * 0.072, 1.368, -1.15);
      e.root.add(slat);
    }
  }

  //    Zone 2 (z = -1.42..-1.92): Aft wide transverse louvered radiator bays + central solid access panel
  const z2Center = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.048, 0.50), oliveLight);
  z2Center.position.set(0, 1.348, -1.67);
  e.root.add(z2Center);
  for (const side of [-1, 1]) {
    const bayX = side * 0.60;
    const z2Frame = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.042, 0.50), oliveDark);
    z2Frame.position.set(bayX, 1.344, -1.67);
    e.root.add(z2Frame);
    const z2Well = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.036, 0.42), darkMat);
    z2Well.position.set(bayX, 1.354, -1.67);
    e.root.add(z2Well);
    for (let s = 0; s < 6; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.022, 0.026), oliveMain);
      slat.position.set(bayX, 1.368, -1.49 - s * 0.072);
      e.root.add(slat);
    }
  }

  // 4) HIGH-MOUNTED EXTERNAL CYLINDRICAL FUEL DRUMS (2/side, rising ABOVE deck — Okolelov!)
  addSovietFuelDrums(e.root, 1.44, 1.42, [-0.72, -1.48], oliveLight, oliveDark, steelMat, 0.155, 0.68);
  for (const side of [-1, 1]) {
    for (const dz of [-0.52, -0.92, -1.28, -1.68]) {
      const brk = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.05), oliveDark);
      brk.position.set(side * 1.32, 1.28, dz);
      brk.rotation.z = side * 0.35;
      e.root.add(brk);
    }
    const exPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.052, 0.24, 10), rustMat);
    exPipe.rotation.x = Math.PI / 2;
    exPipe.position.set(side * 1.22, 1.34, -1.88);
    e.root.add(exPipe);
  }

  // 5) SLOPED REAR TRANSOM: BOLTED ARCHED ("HORSESHOE") TRANSMISSION HATCH + TWIN RIBBED BDSH CANISTERS
  const is3RearSlope = -Math.atan2(0.45, 0.46); // matches deck (-1.94, 1.33) -> rear crease (-2.40, 0.88)
  const rearGroup = new THREE.Group();
  rearGroup.position.set(0, 1.105, -2.17);
  rearGroup.rotation.x = is3RearSlope;

  const archShape = new THREE.Shape();
  archShape.moveTo(-0.54, 0.20);
  archShape.lineTo(0.54, 0.20);
  archShape.lineTo(0.54, 0.02);
  archShape.bezierCurveTo(0.54, -0.24, -0.54, -0.24, -0.54, 0.02);
  archShape.closePath();
  const archGeo = new THREE.ExtrudeGeometry(archShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 18,
  });
  archGeo.rotateX(-Math.PI / 2);
  const archHatch = new THREE.Mesh(archGeo, oliveLight);
  archHatch.position.y = 0.008;
  archHatch.castShadow = true;
  rearGroup.add(archHatch);

  for (const [bx, bz] of [
    [-0.48, -0.17],
    [-0.48, -0.02],
    [-0.36, 0.11],
    [0, 0.16],
    [0.36, 0.11],
    [0.48, -0.02],
    [0.48, -0.17],
  ]) {
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.03, 6), oliveDark);
    bolt.position.set(bx, 0.052, bz);
    rearGroup.add(bolt);
  }
  const rearLug = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.12), oliveDark);
  rearLug.position.set(0, 0.055, -0.11);
  rearGroup.add(rearLug);
  for (const side of [-1, 1]) {
    const cableCurve = new THREE.LineCurve3(
      new THREE.Vector3(side * 0.36, 0.06, 0.14),
      new THREE.Vector3(side * 0.05, 0.065, -0.10)
    );
    rearGroup.add(new THREE.Mesh(new THREE.TubeGeometry(cableCurve, 6, 0.018, 6, false), steelMat));
  }
  e.root.add(rearGroup);

  for (const side of [-1, 1]) {
    const bdshGroup = new THREE.Group();
    bdshGroup.position.set(side * 0.92, 1.24, -2.18);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.44, 14), oliveLight);
    drum.rotation.z = Math.PI / 2;
    drum.castShadow = true;
    bdshGroup.add(drum);
    for (const rx of [-0.12, 0.12]) {
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.164, 0.164, 0.026, 14), oliveDark);
      rib.rotation.z = Math.PI / 2;
      rib.position.x = rx;
      bdshGroup.add(rib);
    }
    e.root.add(bdshGroup);
  }

  // =========================================================================
  // 6) SCULPTED 72x18 ASYMMETRIC "FRYING-PAN / TORTOISE-SHELL" CAST DOME TURRET
  //    EXACT HISTORICAL OKOLELOV L:W:H RATIO (1.144 : 1.000 : 0.309) — just like IS-2!
  //    - Seated at turretZ = +0.34, y = 1.33 -> Roof y_world = 2.06 u (0.26 u lower than IS-2!)
  //    - Length = 2.70 u (z_local = -1.26 .. +1.44, world -0.92 .. +1.78, hovering over driver hatch!)
  //    - Width  = 2.36 u (±1.18 u — sits flush across the ±1.20 upper hull deck shoulders!)
  //    - Height = 0.73 u (sleek low forward-bulbous asymmetric tortoise-shell dome!)
  // =========================================================================
  e.turret.position.set(0, 1.33, 0.34);
  e.root.add(e.turret);

  const turretRing = new THREE.Mesh(new THREE.CylinderGeometry(1.00, 1.04, 0.09, 36), oliveDark);
  turretRing.position.y = -0.005;
  e.turret.add(turretRing);

  const domeH = 0.73; // roof y_world = 1.33 + 0.73 = 2.06 u!

  // Exact Okolelov frying-pan / teardrop planform contour (L = 2.70 u, W = 2.36 u -> L/W = 1.144!)
  const evalIs3Plan = (theta) => {
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    // Elongated forward nose (+1.44) + broad circular rear dome (-1.26) = 2.70 u total!
    const zBase = c >= 0 ? c * 1.44 : c * 1.26;
    let halfW = 1.18;
    if (c > 0) {
      // Pinches smoothly toward the compact mantlet forehead (~0.42 halfW near nose) while staying broad mid-body!
      const fwdPinch = Math.pow(c, 1.55);
      halfW = 1.18 * (1 - 0.62 * fwdPinch);
    } else {
      // Broad circular rear frying-pan sweep (barely narrows until far rear!)
      halfW = 1.18 * (1 - 0.04 * c * c);
    }
    const xBase = s * halfW;
    return { x: xBase, z: zBase, c };
  };

  // Vertical dome profile stops: [v, yFrac, xScale, zFrontScale, zRearScale]
  // Full grounded turret dome base restored (no retracted chin!); natural clearance over
  // the downward-sloping front driver's roof plate (y=1.33 -> 1.19)!
  const is3DomeStops = [
    [0.0, 0.0, 1.0, 0.94, 1.0],
    [0.14, 0.15, 0.995, 1.01, 0.97],  // Bulging cast lower lip & rounded forehead
    [0.32, 0.34, 0.93, 1.02, 0.90],   // Iconic wide-flared tortoise lower flank
    [0.54, 0.56, 0.805, 0.92, 0.78],  // Sweeping sloped dome mid-cheek
    [0.74, 0.75, 0.64, 0.74, 0.63],   // Rounded upper dome shoulder
    [0.90, 0.91, 0.47, 0.53, 0.49],   // Compact upper roof transition bevel
    [1.0, 1.0, 0.36, 0.38, 0.41],     // Flat twin-hatch roof plateau
  ];
  const sampleIs3Stop = (v) => {
    if (v <= 0) return is3DomeStops[0];
    const last = is3DomeStops[is3DomeStops.length - 1];
    if (v >= 1) return last;
    for (let i = 0; i < is3DomeStops.length - 1; i++) {
      const a = is3DomeStops[i];
      const b = is3DomeStops[i + 1];
      if (v >= a[0] && v <= b[0]) {
        const t = (v - a[0]) / (b[0] - a[0]);
        return a.map((av, k) => av + (b[k] - av) * t);
      }
    }
    return last;
  };

  const evalIs3DomePt = (i, v, radialCount = 72) => {
    const theta = (i / radialCount) * Math.PI * 2;
    const base = evalIs3Plan(theta);
    const [, yFrac, xScale, zF, zR] = sampleIs3Stop(v);
    const zScale = base.z >= 0 ? zF : zR;
    // Shift upper roof center slightly aft (-0.28 u) to capture Okolelov's asymmetric forward-sloping roof!
    const zShift = -0.28 * Math.pow(v, 1.25);
    const x = base.x * xScale;
    const z = base.z * zScale + zShift;
    let y = yFrac * domeH;
    if (v > 0.42 && base.c > 0.15) {
      const fwd = Math.min(1, (base.c - 0.15) / 0.85);
      const top = (v - 0.42) / 0.58;
      y -= 0.082 * fwd * top * (1 - 0.35 * top);
    }
    return { x, y, z };
  };

  const radN = 72;
  const vertN = 18;
  const dPos = [];
  const dIdx = [];
  const pushDV = (x, y, z) => {
    const id = dPos.length / 3;
    dPos.push(x, y, z);
    return id;
  };
  const dRings = [];
  for (let j = 0; j <= vertN; j++) {
    const v = j / vertN;
    const ring = [];
    for (let i = 0; i < radN; i++) {
      const pt = evalIs3DomePt(i, v, radN);
      ring.push(pushDV(pt.x, pt.y, pt.z));
    }
    dRings.push(ring);
  }
  for (let j = 0; j < vertN; j++) {
    const r0 = dRings[j];
    const r1 = dRings[j + 1];
    for (let i = 0; i < radN; i++) {
      const next = (i + 1) % radN;
      dIdx.push(r0[i], r0[next], r1[i], r0[next], r1[next], r1[i]);
    }
  }
  const topPts = [];
  let txS = 0,
    tyS = 0,
    tzS = 0;
  for (let i = 0; i < radN; i++) {
    const pt = evalIs3DomePt(i, 1, radN);
    topPts.push(pt);
    txS += pt.x;
    tyS += pt.y;
    tzS += pt.z;
  }
  const topC = pushDV(txS / radN, Math.max(domeH, tyS / radN + 0.014), tzS / radN);
  const topRim = topPts.map((pt) => pushDV(pt.x, pt.y, pt.z));
  for (let i = 0; i < radN; i++) {
    const next = (i + 1) % radN;
    dIdx.push(topC, topRim[i], topRim[next]);
  }
  const botPts = [];
  let bxS = 0,
    bzS = 0;
  for (let i = 0; i < radN; i++) {
    const pt = evalIs3DomePt(i, 0, radN);
    botPts.push(pt);
    bxS += pt.x;
    bzS += pt.z;
  }
  const botC = pushDV(bxS / radN, 0, bzS / radN);
  const botRim = botPts.map((pt) => pushDV(pt.x, pt.y, pt.z));
  for (let i = 0; i < radN; i++) {
    const next = (i + 1) % radN;
    dIdx.push(botC, botRim[next], botRim[i]);
  }

  const domeGeo = new THREE.BufferGeometry();
  domeGeo.setAttribute('position', new THREE.Float32BufferAttribute(dPos, 3));
  domeGeo.setIndex(dIdx);
  domeGeo.computeVertexNormals();
  const domeMesh = new THREE.Mesh(domeGeo, oliveMain);
  domeMesh.castShadow = true;
  domeMesh.receiveShadow = true;
  e.turret.add(domeMesh);

  // -------------------------------------------------------------------------
  // 7) FLUSH INTEGRATED CAST IS-3 GUN MANTLET (SAMPLED DIRECTLY FROM DOME!)
  //    Matched directly to File:IS-3_frontal_view.JPG & RecoMonkey 3/4 Front:
  //    - Samples the exact cast turret dome contour so the mantlet fits
  //      SEAMLESSLY into the overall frying-pan shape (ZERO protruding box!)
  //    - Crisp dark recessed vertical trunnion shadow slots on left & right +
  //      subtle bottom undercut line matching real cast turret opening
  //    - Smoothly blended 4BO-olive cast gun-root fairing with 4 collar bolts,
  //      crisp dark circular gunner sight aperture (+X), & coaxial DT MG (-X)
  // -------------------------------------------------------------------------
  const gunAxisY = 0.295; // world y = 1.33 + 0.295 = 1.625 u!
  const evalIs3DomeAt = (theta, v) => {
    const base = evalIs3Plan(theta);
    const [, yFrac, xScale, zF, zR] = sampleIs3Stop(v);
    const zScale = base.z >= 0 ? zF : zR;
    const zShift = -0.28 * Math.pow(v, 1.25);
    const x = base.x * xScale;
    const z = base.z * zScale + zShift;
    let y = yFrac * domeH;
    if (v > 0.42 && base.c > 0.15) {
      const fwd = Math.min(1, (base.c - 0.15) / 0.85);
      const top = (v - 0.42) / 0.58;
      y -= 0.082 * fwd * top * (1 - 0.35 * top);
    }
    return { x, y, z };
  };

  // Find exact dome surface theta that hits target x at a given v (fast binary/linear bracket)
  const evalMantletSurface = (u, vNorm, extraProud = 0.024) => {
    const mHalfW = 0.33; // W = 0.66 u flush inside cast turret opening
    const targetX = (u * 2 - 1) * mHalfW;
    const v = 0.08 + vNorm * 0.72; // full flush mantlet height seamlessly along dome forehead!
    // Approximate theta on front of dome (x = halfW(theta)*sin(theta)*xScale)
    let lo = -0.95;
    let hi = 0.95;
    for (let it = 0; it < 10; it++) {
      const mid = 0.5 * (lo + hi);
      const p = evalIs3DomeAt(mid, v);
      if (p.x < targetX) lo = mid;
      else hi = mid;
    }
    const pt = evalIs3DomeAt(0.5 * (lo + hi), v);
    // Smooth organic cast fullness around the gun trunnion center (x=0, y=gunAxisY)
    const dx = pt.x / 0.24;
    const dy = (pt.y - gunAxisY) / 0.19;
    const r2 = dx * dx + dy * dy;
    const trunnionSwell = Math.exp(-r2 * 1.45) * 0.055;
    const edgeTuck = 1 - Math.pow(Math.abs(u * 2 - 1), 6) * 0.35;
    return {
      x: pt.x,
      y: pt.y,
      z: pt.z + (extraProud + trunnionSwell) * edgeTuck,
    };
  };

  const mCols = 16;
  const mRows = 14;
  const mPos = [];
  const mIdx = [];
  for (let r = 0; r <= mRows; r++) {
    const vn = r / mRows;
    for (let c = 0; c <= mCols; c++) {
      const pt = evalMantletSurface(c / mCols, vn, 0.024);
      mPos.push(pt.x, pt.y, pt.z);
    }
  }
  const mStride = mCols + 1;
  for (let r = 0; r < mRows; r++) {
    for (let c = 0; c < mCols; c++) {
      const a = r * mStride + c;
      const b = a + 1;
      const d = (r + 1) * mStride + c;
      const f = d + 1;
      mIdx.push(a, b, f, a, f, d);
    }
  }
  const mantletFaceGeo = new THREE.BufferGeometry();
  mantletFaceGeo.setAttribute('position', new THREE.Float32BufferAttribute(mPos, 3));
  mantletFaceGeo.setIndex(mIdx);
  mantletFaceGeo.computeVertexNormals();
  const mantletFace = new THREE.Mesh(mantletFaceGeo, oliveMain);
  mantletFace.castShadow = true;
  mantletFace.receiveShadow = true;
  e.turret.add(mantletFace);

  // Crisp dark recessed vertical trunnion shadow slots (left & right) + subtle bottom undercut seam!
  for (const side of [-1, 1]) {
    const slotPts = [];
    for (let k = 0; k <= 12; k++) {
      const pt = evalMantletSurface(side > 0 ? 1 : 0, k / 12, 0.015);
      slotPts.push(new THREE.Vector3(pt.x + side * 0.008, pt.y, pt.z));
    }
    const slotCurve = new THREE.CatmullRomCurve3(slotPts);
    e.turret.add(new THREE.Mesh(new THREE.TubeGeometry(slotCurve, 12, 0.017, 6, false), darkMat));
  }
  const botSlotPts = [];
  for (let k = 0; k <= 10; k++) {
    const pt = evalMantletSurface(k / 10, 0, 0.014);
    botSlotPts.push(new THREE.Vector3(pt.x, pt.y - 0.006, pt.z));
  }
  e.turret.add(
    new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(botSlotPts), 10, 0.015, 6, false), darkMat)
  );

  // Smoothly blended 4BO-olive cast gun-root collar fairing (matches File:IS-3_frontal_view.JPG!)
  const centerMantlet = evalMantletSurface(0.5, 0.45, 0.024);
  const collarProfile = [
    new THREE.Vector2(0.195, 0.0),
    new THREE.Vector2(0.18, 0.05),
    new THREE.Vector2(0.15, 0.14),
    new THREE.Vector2(0.128, 0.23),
    new THREE.Vector2(0.106, 0.25),
  ];
  const recoilCollar = new THREE.Mesh(new THREE.LatheGeometry(collarProfile, 20), oliveMain);
  recoilCollar.rotation.x = Math.PI / 2;
  recoilCollar.position.set(0, gunAxisY, centerMantlet.z - 0.03);
  recoilCollar.castShadow = true;
  e.turret.add(recoilCollar);

  // 4 subtle cast retaining bolts around the gun-root collar ring (File:IS-3_frontal_view.JPG!)
  for (const [bx, by] of [
    [-0.125, 0.105],
    [0.125, 0.105],
    [-0.125, -0.105],
    [0.125, -0.105],
  ]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.035, 6), oliveDark);
    b.rotation.x = Math.PI / 2;
    b.position.set(bx, gunAxisY + by, centerMantlet.z + 0.04);
    e.turret.add(b);
  }

  // Crisp dark circular gunner's telescopic sight aperture (+X left, upper-left of barrel — File:IS-3_frontal_view.JPG!)
  const sightSurf = evalMantletSurface(0.84, 0.54, 0.028);
  const sightHole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.04, 12), darkMat);
  sightHole.rotation.x = Math.PI / 2;
  sightHole.position.set(sightSurf.x, sightSurf.y, sightSurf.z - 0.006);
  e.turret.add(sightHole);

  // Compact coaxial DT MG port (-X right) tucked cleanly on flush mantlet face
  const coaxSurf = evalMantletSurface(0.18, 0.44, 0.028);
  const coaxPort = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.04, 10), darkMat);
  coaxPort.rotation.x = Math.PI / 2;
  coaxPort.position.set(coaxSurf.x, coaxSurf.y, coaxSurf.z - 0.005);
  e.turret.add(coaxPort);
  const coaxBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.09, 8), steelMat);
  coaxBarrel.rotation.x = Math.PI / 2;
  coaxBarrel.position.set(coaxSurf.x, coaxSurf.y, coaxSurf.z + 0.03);
  e.turret.add(coaxBarrel);

  // -------------------------------------------------------------------------
  // 8) SIGNATURE IS-3 ROOF PLATES, TWIN HATCHES, AMUR TIGER MARSHAL & DShK AA MG
  // -------------------------------------------------------------------------
  // Forward bolted rectangular roof armor plate (Okolelov Top View signature!)
  const fwdRoofPlate = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.042, 0.62), oliveLight);
  fwdRoofPlate.position.set(0, 0.625, 0.44);
  fwdRoofPlate.rotation.x = 0.16;
  fwdRoofPlate.castShadow = true;
  e.turret.add(fwdRoofPlate);
  for (const [bx, bz] of [
    [-0.26, -0.24],
    [0.26, -0.24],
    [-0.26, 0.24],
    [0.26, 0.24],
  ]) {
    const rb = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.055, 6), oliveDark);
    rb.position.set(bx, 0.014, bz);
    fwdRoofPlate.add(rb);
  }

  // Elongated transverse twin-hatch roof casting collar (y_local = 0.74, z_local = -0.34)
  const hatchCasting = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.055, 0.50), oliveDark);
  hatchCasting.position.set(0, domeH + 0.008, -0.34);
  e.turret.add(hatchCasting);

  // Vehicle-LEFT (+X) OPEN Commander's Hatch (Amur Tiger Marshal!)
  addSovietRoundHatch(e.turret, 0.24, domeH + 0.018, -0.34, 0.21, oliveMain, oliveDark, darkMat, {
    open: true,
    cupolaH: 0.052,
  });

  // Vehicle-RIGHT (-X) Loader's Hatch + 12.7 mm DShK Heavy AA MG on rear pintle ring!
  addSovietRoundHatch(e.turret, -0.24, domeH + 0.018, -0.34, 0.19, oliveMain, oliveDark, darkMat, {
    open: false,
    cupolaH: 0.048,
  });

  const dshkRing = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.017, 6, 18), steelMat);
  dshkRing.rotation.x = Math.PI / 2;
  dshkRing.position.set(-0.24, domeH + 0.055, -0.54);
  e.turret.add(dshkRing);

  const dshk = new THREE.Group();
  dshk.position.set(-0.24, domeH + 0.036, -0.68);
  const pintle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.042, 0.28, 8), steelMat);
  pintle.position.y = 0.14;
  dshk.add(pintle);
  const dshkGun = new THREE.Group();
  dshkGun.position.set(0, 0.30, 0.05);
  dshkGun.rotation.x = -0.08;
  dshkGun.add(new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.105, 0.42), steelMat));
  const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.125, 0.20), oliveDark);
  ammoBox.position.set(0.105, -0.015, 0.03);
  dshkGun.add(ammoBox);
  const dshkBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.66, 8), steelMat);
  dshkBarrel.rotation.x = Math.PI / 2;
  dshkBarrel.position.z = 0.49;
  dshkGun.add(dshkBarrel);
  const dshkBrake = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.05, 0.095), steelMat);
  dshkBrake.position.z = 0.84;
  dshkGun.add(dshkBrake);
  const spade = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.055, 0.04), darkMat);
  spade.position.set(0, 0.014, -0.24);
  dshkGun.add(spade);
  dshk.add(dshkGun);
  e.turret.add(dshk);

  // Whip antenna rooted cleanly on Vehicle-LEFT (+X) dome slope
  addWhipAntenna(e.turret, 0.66, 0.56, -0.04, 1.72);

  // Surface-normal sampler on the sculpted IS-3 dome for flush Red Stars & 6 radial grab handles!
  const is3SurfaceFrame = (thetaTarget, vTarget) => {
    const i = Math.round(((thetaTarget / (Math.PI * 2)) % 1 + 1) % 1 * radN) % radN;
    const pC = evalIs3DomePt(i, vTarget, radN);
    const pNext = evalIs3DomePt((i + 1) % radN, vTarget, radN);
    const pPrev = evalIs3DomePt((i - 1 + radN) % radN, vTarget, radN);
    const pUp = evalIs3DomePt(i, Math.min(1, vTarget + 0.05), radN);
    const pDn = evalIs3DomePt(i, Math.max(0, vTarget - 0.05), radN);
    const tanH = new THREE.Vector3(pNext.x - pPrev.x, pNext.y - pPrev.y, pNext.z - pPrev.z).normalize();
    const tanV = new THREE.Vector3(pUp.x - pDn.x, pUp.y - pDn.y, pUp.z - pDn.z).normalize();
    const norm = new THREE.Vector3().crossVectors(tanH, tanV).normalize();
    if (norm.x * pC.x + norm.z * pC.z + norm.y * 0.4 < 0) norm.negate();
    return { pos: new THREE.Vector3(pC.x, pC.y, pC.z), norm };
  };

  for (const side of [-1, 1]) {
    const starTheta = side > 0 ? 1.24 : Math.PI * 2 - 1.24;
    const starF = is3SurfaceFrame(starTheta, 0.48);
    const starYaw = Math.atan2(starF.norm.x, starF.norm.z);
    const starSlope = Math.asin(Math.max(-0.9, Math.min(0.9, starF.norm.y)));
    addSlopedSovietRedStar(
      e.turret,
      starF.pos.x + starF.norm.x * 0.018,
      starF.pos.y + starF.norm.y * 0.018,
      starF.pos.z + starF.norm.z * 0.018,
      0.40,
      starYaw,
      starSlope
    );

    // 3 Radial Grab Handles per side (6 total around dome perimeter — exact Okolelov signature!)
    for (const ang of [1.08, 1.66, 2.24]) {
      const th = side > 0 ? ang : Math.PI * 2 - ang;
      const gA = is3SurfaceFrame(th, 0.28);
      const gB = is3SurfaceFrame(th, 0.64);
      const pA = gA.pos.clone().addScaledVector(gA.norm, 0.062);
      const pB = gB.pos.clone().addScaledVector(gB.norm, 0.062);
      const dir = new THREE.Vector3().subVectors(pB, pA);
      const len = dir.length();
      const mid = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);

      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, len + 0.03, 7), steelMat);
      bar.position.copy(mid);
      bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      e.turret.add(bar);

      for (const endF of [gA, gB]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.08, 6), steelMat);
        post.position.copy(endF.pos).addScaledVector(endF.norm, 0.03);
        post.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), endF.norm);
        e.turret.add(post);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 9) MASSIVE LONG 122 mm D-25T L/43 MAIN GUN & DOUBLE-BAFFLE MUZZLE BRAKE
  //    World muzzle Z = +4.72 u (+2.08 u overhang past proud +2.64 pike prow!)
  // -------------------------------------------------------------------------
  e.barrelGroup = new THREE.Group();
  e.barrelGroup.position.set(0, gunAxisY, 1.50); // world z = 0.42 + 1.50 = 1.92 u
  e.turret.add(e.barrelGroup);

  const breechShank = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.128, 0.88, 16), oliveDark);
  breechShank.rotation.x = Math.PI / 2;
  breechShank.position.z = 0.04;
  breechShank.castShadow = true;
  e.barrelGroup.add(breechShank);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.096, 2.22, 16), oliveMain);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = 1.48;
  barrel.castShadow = true;
  e.barrelGroup.add(barrel);

  const brake = addDoubleBaffleMuzzleBrake(e.barrelGroup, 0, 0, 2.61, 1.12, oliveDark);
  for (const side of [-1, 1]) {
    for (const sz of [-0.075, 0.075]) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.15, 0.074), boreMat);
      slot.position.set(side * 0.16, 0, sz);
      brake.add(slot);
    }
  }
  const deepBore = new THREE.Mesh(new THREE.CircleGeometry(0.092, 14), boreMat);
  deepBore.position.z = 0.21;
  brake.add(deepBore);

  // Exact muzzle tip: world z = 1.92 + 2.80 = +4.72 u (+2.08 u overhang past +2.64 prow!)
  e.muzzle.position.set(0, 0, 2.80);
  e.barrelGroup.add(e.muzzle);

  // 10) AMUR TIGER MARSHAL (Guards Peaked Officer Cap) seated cleanly in open LEFT (+X) hatch!
  const tiger = buildPlushSovietTiger();
  tiger.scale.setScalar(0.84);
  tiger.position.set(0.24, domeH + 0.24, -0.34);
  e.turret.add(tiger);
  e.commanderHead = tiger;
}
