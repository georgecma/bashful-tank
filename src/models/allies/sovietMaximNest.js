import * as THREE from 'three';
import { makeStyledMaterial } from '../../engine/scene.js';
import { createSovietArmorScheme } from './shared.js';
import { buildPlushSovietHedgehog } from './sovietCritters.js';

// ============================================================================
// PM M1910/30 MAXIM HEAVY MACHINE GUN NEST (`maxim_nest`)
// Locked Variant: Soviet PM M1910/30 (1941 Modernization w/ Wide-Mouth Snow Cap)
//                 on Sokolov Wheeled Mount in Fortified Red Army Log & Sandbag Pit
// Forward = +Z | Gunner's Left = +X | Gunner's Right (Ammo Feed Side) = -X
// Tactical Readability: ~228° horseshoe log-and-sandbag parapet with wide OPEN REAR (-Z)
//                       matching maxTraverse (±130°) blind-spot silhouette!
// ============================================================================

function createMaximMaterials(e, scheme = 'prewar_3b') {
  const armor = createSovietArmorScheme(e, scheme, { roughness: 0.64, metalness: 0.24 });
  return {
    olive: armor.oliveMain,
    oliveLight: armor.oliveLight,
    oliveDark: armor.oliveDark,
    gunMetal: e._track(makeStyledMaterial(0x25292d, { roughness: 0.42, metalness: 0.68 })),
    steel: makeStyledMaterial(0x4c5358, { roughness: 0.44, metalness: 0.64 }),
    steelBright: makeStyledMaterial(0x6c7378, { roughness: 0.36, metalness: 0.74 }),
    brass: makeStyledMaterial(0xebc450, { roughness: 0.28, metalness: 0.74 }),
    copper: makeStyledMaterial(0xb46a3c, { roughness: 0.38, metalness: 0.64 }),
    bore: makeStyledMaterial(0x0c0d0e, { roughness: 0.96, metalness: 0.04 }),
    rubber: makeStyledMaterial(0x1e2022, { roughness: 0.88, metalness: 0.06 }),
    gripWood: makeStyledMaterial(0x8e5d32, { roughness: 0.72, metalness: 0.06 }),
    canvasBelt: makeStyledMaterial(0x8f825c, { roughness: 0.92 }),
    bagWarm: e._track(makeStyledMaterial(0xa8956e, { roughness: 0.94 })),
    bagDark: e._track(makeStyledMaterial(0x8f7d58, { roughness: 0.95 })),
    bagLight: e._track(makeStyledMaterial(0xb8a680, { roughness: 0.92 })),
    earth: makeStyledMaterial(0x544430, { roughness: 0.96 }),
    gravel: makeStyledMaterial(0x665640, { roughness: 0.95 }),
    wood: makeStyledMaterial(0x825b36, { roughness: 0.89 }),
    woodDark: makeStyledMaterial(0x5a3c22, { roughness: 0.93 }),
    logBark: makeStyledMaterial(0x4e3824, { roughness: 0.95 }),
    logEnd: makeStyledMaterial(0x9b7a52, { roughness: 0.90 }),
    bush: makeStyledMaterial(0x475e33, { roughness: 0.94, flatShading: true }),
    tunic: makeStyledMaterial(0x5a633e, { roughness: 0.88 }),
    trouser: makeStyledMaterial(0x495134, { roughness: 0.90 }),
    leather: makeStyledMaterial(0x422a18, { roughness: 0.82 }),
    pawFur: makeStyledMaterial(0xe7cfb0, { roughness: 0.92 }),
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
 * Sculpted plump pillow-shaped burlap sandbag with flattened belly & pinched tied end-ears.
 */
function addSculptedSandbag(parent, x, y, z, rotY, len, radius, mat, tiltX = 0, tiltZ = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.set(tiltX, rotY, tiltZ);

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(radius, len, 6, 10), mat);
  body.rotation.z = Math.PI / 2;
  body.scale.set(0.72, 1.0, 1.12);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const endOff = len * 0.5 + radius * 0.7;
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.5, 7, 6), mat);
    ear.scale.set(0.55, 0.42, 1.06);
    ear.position.set(s * endOff, -radius * 0.06, 0);
    g.add(ear);
  }

  parent.add(g);
  return g;
}

/**
 * Weathered Red Army timber revetment log with bark sides and warm cut-grain end caps.
 */
function addTimberLog(parent, p1, p2, radius, barkMat, endMat) {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = dir.length();
  if (len < 1e-4) return null;

  const g = new THREE.Group();
  g.position.addVectors(p1, p2).multiplyScalar(0.5);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.94, radius, len, 9), barkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  for (const sy of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.CircleGeometry(radius * (sy > 0 ? 0.91 : 0.97), 9), endMat);
    cap.rotation.x = sy > 0 ? -Math.PI / 2 : Math.PI / 2;
    cap.position.y = sy * (len * 0.5 + 0.002);
    g.add(cap);
  }

  parent.add(g);
  return g;
}

/**
 * Authentic Soviet olive stamped-steel 250-round Maxim ammunition box
 * with horizontal stiffening ribs, hinged top lid, latches & top carry strap.
 */
function addMaximAmmoBox(parent, x, y, z, rotY, mats, { scale = 1.0, lidOpen = false } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  g.scale.setScalar(scale);

  const bw = 0.145;
  const bh = 0.28;
  const bd = 0.34;

  const body = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mats.olive);
  body.position.y = bh * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Stamped horizontal stiffening ribs on both broad faces (seen on Warsaw & Maxim_3494 boxes)
  for (const side of [-1, 1]) {
    for (const ry of [0.08, 0.19]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.016, bd * 0.86), mats.oliveLight);
      rib.position.set(side * (bw * 0.5 + 0.003), ry, 0);
      g.add(rib);
    }
    // Central embossed Soviet star boss
    const starBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.01, 5), mats.oliveLight);
    starBoss.rotation.z = Math.PI / 2;
    starBoss.position.set(side * (bw * 0.5 + 0.003), 0.135, 0);
    g.add(starBoss);
  }

  // Front/rear end clasps
  for (const sz of [-bd * 0.5 - 0.004, bd * 0.5 + 0.004]) {
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.068, 0.014), mats.steel);
    clasp.position.set(0, bh - 0.045, sz);
    g.add(clasp);
  }

  if (lidOpen) {
    // Dark recessed interior + hinged lid swung slightly aside
    const cavity = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.82, 0.02, bd * 0.86), mats.bore);
    cavity.position.set(0, bh - 0.004, 0);
    g.add(cavity);

    const openLid = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.012, 0.024, bd + 0.012), mats.oliveDark);
    openLid.position.set(-bw * 0.65, bh + 0.04, 0);
    openLid.rotation.z = 1.18;
    g.add(openLid);
  } else {
    const lid = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.014, 0.028, bd + 0.014), mats.oliveDark);
    lid.position.y = bh + 0.012;
    lid.castShadow = true;
    g.add(lid);

    // Arched canvas/steel carry handle on top lid
    const handle = new THREE.Mesh(
      new THREE.TorusGeometry(0.062, 0.011, 6, 12, Math.PI),
      mats.canvasBelt
    );
    handle.rotation.y = Math.PI / 2;
    handle.position.set(0, bh + 0.024, 0);
    g.add(handle);

    for (const lz of [-0.062, 0.062]) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.018, 0.022), mats.steel);
      bracket.position.set(0, bh + 0.026, lz);
      g.add(bracket);
    }
  }

  parent.add(g);
  return g;
}

/**
 * Small Soviet olive steel water-condenser tin with brass filler cap, spout & carry handle.
 */
function addWaterCondenserCan(parent, x, y, z, rotY, mats, scale = 1.0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  g.scale.setScalar(scale);

  // Stamped rounded-rectangular olive steel coolant tin
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.098, 0.24, 14), mats.olive);
  body.scale.set(1.12, 1.0, 0.78);
  body.position.y = 0.12;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Upper & lower rolled tin bead rims
  for (const ry of [0.02, 0.23]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.096, 0.01, 6, 14), mats.oliveDark);
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(1.12, 0.78, 1.0);
    rim.position.y = ry;
    g.add(rim);
  }

  // Brass threaded hose-inlet cap on top
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.042, 10), mats.brass);
  neck.position.set(0, 0.258, 0);
  g.add(neck);

  // Small vent cap & folded wire carry bail
  const ventCap = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.024, 8), mats.steel);
  ventCap.position.set(0.055, 0.248, 0);
  g.add(ventCap);

  const bail = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.008, 5, 10, Math.PI), mats.steel);
  bail.position.set(0, 0.242, 0);
  g.add(bail);

  parent.add(g);
  return g;
}

/**
 * Iconic 8-spoke cast/stamped Sokolov carriage wheel with flat steel tire band,
 * olive inner felloe, 8 tapered radial spokes & protruding steel axle hub cap.
 */
function buildSokolovWheel(radius, width, mats) {
  const w = new THREE.Group();

  // Outer worn steel tire band (open-ended cylinder + inner felloe thickness via extruded ring)
  const tireShape = new THREE.Shape();
  tireShape.absarc(0, 0, radius, 0, Math.PI * 2, false);
  const tireHole = new THREE.Path();
  tireHole.absarc(0, 0, radius * 0.875, 0, Math.PI * 2, true);
  tireShape.holes.push(tireHole);

  const tireGeo = new THREE.ExtrudeGeometry(tireShape, {
    depth: width,
    bevelEnabled: false,
    curveSegments: 22,
  });
  tireGeo.translate(0, 0, -width * 0.5);
  tireGeo.rotateY(Math.PI / 2);

  const outerTire = new THREE.Mesh(tireGeo, mats.steel);
  outerTire.castShadow = true;
  outerTire.receiveShadow = true;
  w.add(outerTire);

  // Inner 4BO-olive rim flange band inside steel tire
  const rimShape = new THREE.Shape();
  rimShape.absarc(0, 0, radius * 0.885, 0, Math.PI * 2, false);
  const rimHole = new THREE.Path();
  rimHole.absarc(0, 0, radius * 0.79, 0, Math.PI * 2, true);
  rimShape.holes.push(rimHole);

  const rimGeo = new THREE.ExtrudeGeometry(rimShape, {
    depth: width * 0.86,
    bevelEnabled: false,
    curveSegments: 22,
  });
  rimGeo.translate(0, 0, -width * 0.43);
  rimGeo.rotateY(Math.PI / 2);

  const oliveRim = new THREE.Mesh(rimGeo, mats.olive);
  oliveRim.castShadow = true;
  w.add(oliveRim);

  // 8 iconic tapered Sokolov radial spokes (verified on Maxim_1910.JPG & Donetsk museum photos!)
  const spokeLen = radius * 0.68;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const spoke = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.018, spokeLen, 7),
      mats.olive
    );
    const midR = radius * 0.47;
    spoke.position.set(0, Math.cos(a) * midR, Math.sin(a) * midR);
    spoke.rotation.x = a;
    spoke.castShadow = true;
    w.add(spoke);
  }

  // Central cast olive wheel hub + protruding steel axle nut & lynchpin
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.24, radius * 0.24, width * 1.38, 14),
    mats.oliveDark
  );
  hub.rotation.z = Math.PI / 2;
  hub.castShadow = true;
  w.add(hub);

  const axleCap = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.125, radius * 0.14, width * 1.85, 10),
    mats.steel
  );
  axleCap.rotation.z = Math.PI / 2;
  w.add(axleCap);

  return w;
}

/**
 * Builds the iconic symmetrical arched PM M1910/30 steel gun shield
 * with central keyhole gun-jacket + upper vertical sight-slot cutout.
 */
function buildMaximShieldMesh(mats) {
  const s = new THREE.Shape();
  // Symmetrical rounded-arch tombstone silhouette verified vs Maxim_1910.JPG & Donetsk photo
  s.moveTo(-0.26, -0.25);
  s.lineTo(-0.295, -0.08);
  s.quadraticCurveTo(-0.325, 0.08, -0.305, 0.20);
  s.bezierCurveTo(-0.275, 0.34, -0.15, 0.40, 0, 0.40);
  s.bezierCurveTo(0.15, 0.40, 0.275, 0.34, 0.305, 0.20);
  s.quadraticCurveTo(0.325, 0.08, 0.295, -0.08);
  s.lineTo(0.26, -0.25);
  s.closePath();

  // Central T-shaped / keyhole cutout: lower gun-jacket arch + upper rectangular sight slot
  const hole = new THREE.Path();
  hole.moveTo(-0.098, -0.075);
  hole.lineTo(0.098, -0.075);
  hole.lineTo(0.098, 0.095);
  hole.lineTo(0.044, 0.095);
  hole.lineTo(0.044, 0.245);
  hole.lineTo(-0.044, 0.245);
  hole.lineTo(-0.044, 0.095);
  hole.lineTo(-0.098, 0.095);
  hole.closePath();
  s.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.026,
    bevelEnabled: false,
    curveSegments: 18,
  });
  geo.translate(0, 0, -0.013);

  const mesh = new THREE.Mesh(geo, mats.olive);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Adds a curved canvas-and-brass 7.62x54mmR Maxim ammunition belt along a CatmullRomCurve3.
 */
function addMaximAmmoBelt(parent, points, roundCount, mats, { loaded = true } = {}) {
  const curve = new THREE.CatmullRomCurve3(points);

  // Continuous woven canvas belt ribbon underneath the cartridge pockets
  const ribbonPts = curve.getPoints(Math.max(12, roundCount));
  for (let i = 0; i < ribbonPts.length - 1; i++) {
    const a = ribbonPts[i];
    const b = ribbonPts[i + 1];
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const segLen = a.distanceTo(b);
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.018, segLen * 1.08, 0.064), mats.canvasBelt);
    seg.position.copy(mid);
    const tangent = new THREE.Vector3().subVectors(b, a).normalize();
    seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    parent.add(seg);
  }

  for (let i = 0; i < roundCount; i++) {
    const t = (i + 0.5) / roundCount;
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t);

    const linkGroup = new THREE.Group();
    linkGroup.position.copy(p);
    // Align local Y along belt path, keeping cartridges pointing cleanly forward (+Z)
    const up = tan.clone().normalize();
    const fwd = new THREE.Vector3(0, 0, 1);
    const right = new THREE.Vector3().crossVectors(up, fwd).normalize();
    const orthoFwd = new THREE.Vector3().crossVectors(right, up).normalize();
    const m = new THREE.Matrix4().makeBasis(right, up, orthoFwd);
    linkGroup.quaternion.setFromRotationMatrix(m);

    // Canvas pocket / brass stiffening tab
    const tab = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.017, 0.066), mats.canvasBelt);
    linkGroup.add(tab);

    if (loaded) {
      // Gleaming brass 7.62x54mmR cartridge case + copper-jacketed spitzer bullet tip pointing +Z
      const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.0102, 0.0118, 0.072, 6), mats.brass);
      casing.rotation.x = Math.PI / 2;
      casing.position.z = -0.004;
      linkGroup.add(casing);

      const bullet = new THREE.Mesh(new THREE.ConeGeometry(0.0095, 0.032, 6), mats.copper);
      bullet.rotation.x = Math.PI / 2;
      bullet.position.z = 0.045;
      linkGroup.add(bullet);
    } else {
      // Subtle brass eyelet divider on spent canvas belt tail
      const eyelet = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.006, 0.068), mats.oliveDark);
      eyelet.position.y = 0.006;
      linkGroup.add(eyelet);
    }

    parent.add(linkGroup);
  }
}

// ============================================================================
// MAIN BUILDER: PM M1910/30 MAXIM MG NEST
// ============================================================================
export function buildMaximNest(e) {
  // 1941 Pre-War Deep 3B Forest Green Maxim shield & water jacket
  const mats = createMaximMaterials(e, 'prewar_3b');
  const bagPalette = [mats.bagWarm, mats.bagDark, mats.bagLight];

  // ==========================================================================
  // 1. STATIC FORTIFIED RED ARMY LOG-AND-SANDBAG MG PIT (e.root)
  //    Horseshoe breastwork (~228° front & flanks) + wide OPEN REAR (-Z)
  // ==========================================================================
  const pitPad = new THREE.Mesh(new THREE.CylinderGeometry(1.56, 1.76, 0.11, 28), mats.earth);
  pitPad.position.y = 0.055;
  pitPad.receiveShadow = true;
  e.root.add(pitPad);

  const innerFloor = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.26, 0.05, 24), mats.gravel);
  innerFloor.position.y = 0.09;
  innerFloor.receiveShadow = true;
  e.root.add(innerFloor);

  // Scattered earth clods & pebbles around the outer front berm rim
  for (let p = 0; p < 12; p++) {
    const a = -2.2 + (p / 11) * 4.4;
    const pr = 1.56 + (p % 3) * 0.06;
    const clod = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.058 + (p % 2) * 0.022, 0),
      p % 2 === 0 ? mats.earth : mats.gravel
    );
    clod.scale.set(1.25, 0.52, 1.0);
    clod.position.set(Math.sin(a) * pr, 0.105, Math.cos(a) * pr);
    e.root.add(clod);
  }

  // Weathered timber duckboard flooring extending straight back through the OPEN REAR (-Z)!
  for (const jx of [-0.48, 0.48]) {
    const joist = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.042, 2.26), mats.woodDark);
    joist.position.set(jx, 0.115, -0.36);
    e.root.add(joist);
  }
  for (let d = 0; d < 10; d++) {
    const pz = -1.42 + d * 0.235;
    const isRearWalkway = pz < -0.82;
    const plankW = isRearWalkway ? 1.18 : (pz > 0.55 ? 1.26 : 1.52);
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(plankW, 0.034, 0.18),
      d % 2 === 0 ? mats.wood : mats.woodDark
    );
    plank.position.set(0, 0.142, pz);
    plank.receiveShadow = true;
    e.root.add(plank);
  }

  // --- INNER WEATHERED TIMBER REVETMENT LOG WALL (-112°..+112° centered on +Z) ---
  // Horizontal stacked revetment breastwork logs (2 courses) lining inner pit rim
  const logArcMax = (112 * Math.PI) / 180;
  const logSegs = 8;
  const innerLogR = 1.21;
  for (let course = 0; course < 2; course++) {
    const ly = course === 0 ? 0.215 : 0.365;
    for (let i = 0; i < logSegs; i++) {
      const a0 = -logArcMax + (i / logSegs) * (logArcMax * 2);
      const a1 = -logArcMax + ((i + 1) / logSegs) * (logArcMax * 2);
      const midA = (a0 + a1) * 0.5;
      // Dip slightly on upper course right at dead-center firing embrasure!
      const notchDrop = course === 1 && Math.abs(midA) < 0.36 ? 0.055 : 0;
      const p1 = new THREE.Vector3(Math.sin(a0) * innerLogR, ly - notchDrop, Math.cos(a0) * innerLogR);
      const p2 = new THREE.Vector3(Math.sin(a1) * innerLogR, ly - notchDrop, Math.cos(a1) * innerLogR);
      addTimberLog(e.root, p1, p2, 0.068, mats.logBark, mats.logEnd);
    }
  }

  // Vertical bracing timber revetment stakes along the inner face of the horseshoe wall
  const stakeCount = 9;
  for (let i = 0; i < stakeCount; i++) {
    const t = i / (stakeCount - 1) - 0.5;
    const sa = t * (logArcMax * 2);
    const isCenter = Math.abs(sa) < 0.25;
    const h = isCenter ? 0.44 : 0.56 + (i % 2) * 0.05;
    const sr = 1.15;
    addTimberLog(
      e.root,
      new THREE.Vector3(Math.sin(sa) * sr, 0.08, Math.cos(sa) * sr),
      new THREE.Vector3(Math.sin(sa) * (sr + 0.02), 0.08 + h, Math.cos(sa) * (sr + 0.02)),
      0.044,
      mats.logBark,
      mats.logEnd
    );
  }

  // Twin thick corner timber gateposts cleanly framing the OPEN REAR (-Z) blind-spot entrance!
  for (const side of [-1, 1]) {
    const ga = side * ((117 * Math.PI) / 180);
    const gr = 1.29;
    addTimberLog(
      e.root,
      new THREE.Vector3(Math.sin(ga) * gr, 0.08, Math.cos(ga) * gr),
      new THREE.Vector3(Math.sin(ga) * gr, 0.80, Math.cos(ga) * gr),
      0.082,
      mats.logBark,
      mats.logEnd
    );
  }

  // --- DOUBLE-STACKED SCULPTED BURLAP SANDBAG PARAPET (~228° HORSESHOE) ---
  const lowerBags = 11;
  for (let i = 0; i < lowerBags; i++) {
    const t = i / (lowerBags - 1) - 0.5;
    const theta = t * ((228 * Math.PI) / 180);
    const r = 1.40 + (i % 2 === 0 ? 0.018 : -0.014);
    const jitterY = ((i * 5) % 3 - 1) * 0.012;
    addSculptedSandbag(
      e.root,
      Math.sin(theta) * r,
      0.22 + jitterY,
      Math.cos(theta) * r,
      theta,
      0.34,
      0.165,
      bagPalette[i % bagPalette.length],
      0.04,
      ((i % 3) - 1) * 0.04
    );
  }

  const upperBags = 10;
  for (let i = 0; i < upperBags; i++) {
    const t = (i + 0.5) / upperBags - 0.5;
    const theta = t * ((214 * Math.PI) / 180);
    const isFiringNotch = Math.abs(theta) < 0.28;
    const r = 1.37 + (i % 2 === 0 ? -0.018 : 0.016);
    const bagY = isFiringNotch ? 0.405 : 0.475 + (i % 2) * 0.018;
    const bagR = isFiringNotch ? 0.132 : 0.156;
    addSculptedSandbag(
      e.root,
      Math.sin(theta) * r,
      bagY,
      Math.cos(theta) * r,
      theta + ((i % 2) - 0.5) * 0.05,
      0.32,
      bagR,
      bagPalette[(i + 1) % bagPalette.length],
      -0.05,
      ((i % 3) - 1) * 0.05
    );
  }

  // Layered organic camouflage foliage clusters tucked cleanly against outer front sandbag berm
  const bushAltMat = makeStyledMaterial(0x3a5029, { roughness: 0.95, flatShading: true });
  for (const theta of [-1.42, -0.58, 0.58, 1.42]) {
    const cluster = new THREE.Group();
    cluster.position.set(Math.sin(theta) * 1.56, 0.22, Math.cos(theta) * 1.56);
    cluster.rotation.y = theta;
    const lobes = [
      { x: 0, y: 0.06, z: 0.02, r: 0.19, sx: 1.2, sy: 0.78, sz: 1.0, mat: mats.bush },
      { x: -0.14, y: 0.02, z: -0.04, r: 0.14, sx: 1.1, sy: 0.72, sz: 0.95, mat: bushAltMat },
      { x: 0.14, y: 0.03, z: -0.02, r: 0.15, sx: 1.05, sy: 0.75, sz: 1.0, mat: mats.bush },
    ];
    for (const lb of lobes) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(lb.r, 1), lb.mat);
      puff.position.set(lb.x, lb.y, lb.z);
      puff.scale.set(lb.sx, lb.sy, lb.sz);
      puff.castShadow = true;
      cluster.add(puff);
    }
    e.root.add(cluster);
  }

  // --- NEATLY STAGED RED ARMY PIT PROPS (OUTSIDE FULL ±130° TURRET SWEEP ZONE!) ---
  // Rear-Right (-X, -Z): Stacked spare olive 250-round Maxim ammo boxes
  addMaximAmmoBox(e.root, -1.02, 0.145, -0.96, 0.38, mats, { scale: 0.96 });
  addMaximAmmoBox(e.root, -0.84, 0.145, -1.14, -0.22, mats, { scale: 0.96 });
  addMaximAmmoBox(e.root, -0.94, 0.425, -1.04, 0.12, mats, { scale: 0.94 });

  // Rear-Left (+X, -Z): Red Army wooden 7.62mm crate + coiled spare brass belt + spare water tin
  const crateGroup = new THREE.Group();
  crateGroup.position.set(1.02, 0.145, -0.96);
  crateGroup.rotation.y = -0.44;
  e.root.add(crateGroup);

  const crateBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.32), mats.wood);
  crateBox.position.y = 0.12;
  crateBox.castShadow = true;
  crateBox.receiveShadow = true;
  crateGroup.add(crateBox);

  const crateLid = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.032, 0.34), mats.woodDark);
  crateLid.position.y = 0.245;
  crateLid.castShadow = true;
  crateGroup.add(crateLid);

  for (const sx of [-0.19, 0.19]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.27, 0.35), mats.steel);
    strap.position.set(sx, 0.132, 0);
    crateGroup.add(strap);
  }
  const crateClasp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.055, 0.025), mats.steel);
  crateClasp.position.set(0, 0.21, 0.168);
  crateGroup.add(crateClasp);

  // Coiled spare 7.62mm cloth-and-brass ammo belt resting atop the wooden crate
  for (let b = 0; b < 13; b++) {
    const a = (b / 12) * Math.PI * 1.45 - 0.55;
    const bx = Math.cos(a) * 0.11;
    const bz = Math.sin(a) * 0.08;
    const round = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.0095, 0.072, 6), mats.brass);
    round.rotation.z = Math.PI / 2;
    round.rotation.y = -a;
    round.position.set(bx, 0.27, bz);
    crateGroup.add(round);

    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.014, 0.022), mats.canvasBelt);
    pocket.rotation.y = -a;
    pocket.position.set(bx, 0.27, bz);
    crateGroup.add(pocket);
  }

  // Spare olive water condenser tin nestled behind the wooden crate
  addWaterCondenserCan(e.root, 0.76, 0.145, -1.24, 0.5, mats, 0.96);

  // ==========================================================================
  // 2. ROTATING PM M1910/30 MAXIM ON SOKOLOV WHEELED CARRIAGE (e.turret)
  //    Local y = 0 sits cleanly atop timber duckboards (world y = 0.158)
  // ==========================================================================
  e.turret.position.set(0, 0.158, 0);
  e.root.add(e.turret);

  const wheelR = 0.28;
  const axleY = wheelR; // 0.28 -> tires rest dead-flush on duckboards!
  const axleZ = 0.34;
  const barrelY = 0.76; // World y = 0.918 (matches MG 42 Nest 0.90 & clears parapet cleanly!)

  // --- TWIN 8-SPOKE SOKOLOV WHEELS & STRAIGHT TRANSVERSE AXLE ---
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.84, 10), mats.oliveDark);
  axle.rotation.z = Math.PI / 2;
  axle.position.set(0, axleY, axleZ);
  axle.castShadow = true;
  e.turret.add(axle);

  for (const side of [-1, 1]) {
    const wheel = buildSokolovWheel(wheelR, 0.072, mats);
    wheel.position.set(side * 0.37, axleY, axleZ);
    e.turret.add(wheel);
    e.wheels.push(wheel);
  }

  // --- ICONIC ARCHED SOKOLOV CARRIAGE SIDE-PLATES & CIRCULAR SWIVEL TURNTABLE ---
  // Arched side cheek profiles (seen clearly in Road of Life & Warsaw museum side profiles!)
  const archShape = new THREE.Shape();
  archShape.moveTo(-0.04, 0.20);
  archShape.quadraticCurveTo(0.18, 0.42, 0.46, 0.30);
  archShape.lineTo(0.46, 0.38);
  archShape.quadraticCurveTo(0.18, 0.50, -0.04, 0.28);
  archShape.closePath();

  const archGeo = new THREE.ExtrudeGeometry(archShape, { depth: 0.036, bevelEnabled: false });
  archGeo.translate(0, 0, -0.018);
  archGeo.rotateY(-Math.PI / 2); // Maps shape +X -> +Z forward!

  for (const side of [-1, 1]) {
    const archPlate = new THREE.Mesh(archGeo, mats.olive);
    archPlate.position.set(side * 0.215, 0, 0);
    archPlate.castShadow = true;
    archPlate.receiveShadow = true;
    e.turret.add(archPlate);

    // Punched dark circular lightening holes along each arched carriage rail!
    for (let h = 0; h < 4; h++) {
      const hz = 0.05 + h * 0.095;
      const hy = 0.28 + Math.sin(((h + 0.6) / 4.2) * Math.PI) * 0.11;
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.042, 8), mats.bore);
      hole.rotation.z = Math.PI / 2;
      hole.position.set(side * 0.215, hy, hz);
      e.turret.add(hole);
    }

    // Axle mounting clamp boss tying arched rail down to transverse axle
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, 0.08), mats.oliveDark);
    clamp.position.set(side * 0.215, 0.31, axleZ);
    e.turret.add(clamp);
  }

  // Carriage base deck plate spanning between arched side rails
  const carriageDeck = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.042, 0.44), mats.oliveDark);
  carriageDeck.position.set(0, 0.415, 0.22);
  carriageDeck.castShadow = true;
  e.turret.add(carriageDeck);

  // Iconic circular cast Sokolov swivel turntable disc + raised locking rim
  const turntable = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.245, 0.062, 22), mats.olive);
  turntable.position.set(0, 0.46, 0.22);
  turntable.castShadow = true;
  e.turret.add(turntable);

  const turntableRim = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.015, 6, 22), mats.oliveLight);
  turntableRim.rotation.x = Math.PI / 2;
  turntableRim.position.set(0, 0.492, 0.22);
  e.turret.add(turntableRim);

  // Twin angled trunnion fork cheeks rising from turntable to gun pivot & rear elevation yoke
  for (const side of [-1, 1]) {
    addStrutBetween(
      e.turret,
      new THREE.Vector3(side * 0.125, 0.49, 0.31),
      new THREE.Vector3(side * 0.088, 0.67, 0.38),
      0.024,
      0.028,
      mats.olive,
      8
    );
    addStrutBetween(
      e.turret,
      new THREE.Vector3(side * 0.125, 0.49, 0.18),
      new THREE.Vector3(side * 0.082, 0.56, -0.07),
      0.022,
      0.026,
      mats.olive,
      8
    );
  }

  // Front trunnion cross-pin + under-receiver threaded steel elevation screw & handwheel
  const trunnionPin = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.24, 10), mats.steel);
  trunnionPin.rotation.z = Math.PI / 2;
  trunnionPin.position.set(0, 0.67, 0.38);
  e.turret.add(trunnionPin);

  const elevHousing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.075, 0.11), mats.oliveDark);
  elevHousing.position.set(0, 0.555, -0.07);
  e.turret.add(elevHousing);

  const elevScrew = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.26, 10), mats.steelBright);
  elevScrew.position.set(0, 0.56, -0.07);
  e.turret.add(elevScrew);

  const elevWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.032, 14), mats.gunMetal);
  elevWheel.position.set(0, 0.435, -0.07);
  e.turret.add(elevWheel);

  const elevCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.024, 12), mats.brass);
  elevCollar.position.set(0, 0.61, -0.07);
  e.turret.add(elevCollar);

  // Rear traverse clamp lever projecting to the side of the turntable
  addStrutBetween(
    e.turret,
    new THREE.Vector3(-0.18, 0.47, 0.12),
    new THREE.Vector3(-0.27, 0.53, 0.02),
    0.012,
    0.014,
    mats.steel,
    8
  );

  // --- CONTINUOUS U-SHAPED TUBULAR SOKOLOV REAR TRAIL & GROUND SPADE ---
  const trailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.215, 0.22, -0.02),
    new THREE.Vector3(0.215, 0.11, -0.23),
    new THREE.Vector3(0.215, 0.055, -0.52),
    new THREE.Vector3(0.21, 0.055, -0.75),
    new THREE.Vector3(0.13, 0.055, -0.86),
    new THREE.Vector3(0.0, 0.055, -0.89),
    new THREE.Vector3(-0.13, 0.055, -0.86),
    new THREE.Vector3(-0.21, 0.055, -0.75),
    new THREE.Vector3(-0.215, 0.055, -0.52),
    new THREE.Vector3(-0.215, 0.11, -0.23),
    new THREE.Vector3(-0.215, 0.22, -0.02),
  ]);
  const trailTube = new THREE.Mesh(new THREE.TubeGeometry(trailCurve, 44, 0.027, 10, false), mats.olive);
  trailTube.castShadow = true;
  trailTube.receiveShadow = true;
  e.turret.add(trailTube);

  // Trail hinge socket collars & rear folded ground spade / towing lug
  for (const side of [-1, 1]) {
    const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.09, 10), mats.oliveDark);
    socket.rotation.x = Math.PI / 2 + 0.42;
    socket.position.set(side * 0.215, 0.20, -0.06);
    e.turret.add(socket);

    const hingeBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.085, 8), mats.steel);
    hingeBolt.rotation.z = Math.PI / 2;
    hingeBolt.position.set(side * 0.215, 0.22, -0.02);
    e.turret.add(hingeBolt);
  }

  const spadeBracket = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.065), mats.oliveDark);
  spadeBracket.position.set(0, 0.06, -0.89);
  e.turret.add(spadeBracket);

  const spadeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.095, 0.024), mats.steel);
  spadeBlade.position.set(0, 0.055, -0.925);
  spadeBlade.rotation.x = 0.28;
  spadeBlade.castShadow = true;
  e.turret.add(spadeBlade);

  // --- ICONIC SYMMETRICAL ARCHED M1910/30 STEEL GUN SHIELD + FOLDING LOWER APRON ---
  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(0, barrelY - 0.01, 0.45);
  shieldGroup.rotation.x = -0.125; // Authentic subtle ~7° rearward slope!
  e.turret.add(shieldGroup);

  const shieldPlate = buildMaximShieldMesh(mats);
  shieldGroup.add(shieldPlate);

  // Front bolt bosses & lower hinge cleats flanking gun-jacket opening
  for (const side of [-1, 1]) {
    const boltPlate = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.065, 0.038), mats.oliveDark);
    boltPlate.position.set(side * 0.14, -0.14, 0.008);
    shieldGroup.add(boltPlate);

    const boltNut = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.048, 6), mats.steel);
    boltNut.rotation.x = Math.PI / 2;
    boltNut.position.set(side * 0.14, -0.14, 0.012);
    shieldGroup.add(boltNut);
  }

  // Sight-port sliding shutter guide rails flanking the upper vertical vision slit
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.165, 0.034), mats.oliveDark);
    rail.position.set(side * 0.052, 0.17, 0.004);
    shieldGroup.add(rail);
  }

  // Hinged angled lower armored apron protecting beneath the turntable between the twin wheels!
  const lowerApron = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.024), mats.olive);
  lowerApron.position.set(0, 0.415, 0.515);
  lowerApron.rotation.x = -0.36;
  lowerApron.castShadow = true;
  e.turret.add(lowerApron);

  const apronHinge = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.43, 8), mats.oliveDark);
  apronHinge.rotation.z = Math.PI / 2;
  apronHinge.position.set(0, 0.515, 0.478);
  e.turret.add(apronHinge);

  // Twin rear diagonal shield brace rods connecting shield back to trunnion carriage
  for (const side of [-1, 1]) {
    addStrutBetween(
      e.turret,
      new THREE.Vector3(side * 0.18, 0.48, 0.30),
      new THREE.Vector3(side * 0.19, 0.62, 0.44),
      0.014,
      0.014,
      mats.steel,
      8
    );
  }

  // --- ICONIC FLUTED 4BO-OLIVE WATER-COOLING JACKET + 1941 WIDE-MOUTH SNOW CAP ---
  const jacketCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.087, 0.84, 22),
    mats.olive
  );
  jacketCore.rotation.x = Math.PI / 2;
  jacketCore.position.set(0, barrelY, 0.86); // z = +0.44..+1.28
  jacketCore.castShadow = true;
  jacketCore.receiveShadow = true;
  e.turret.add(jacketCore);

  // 12 crisp longitudinal stiffening flutes/ribs running along the olive water jacket!
  const fluteCount = 12;
  for (let f = 0; f < fluteCount; f++) {
    const a = (f / fluteCount) * Math.PI * 2 + Math.PI / fluteCount;
    const flute = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0115, 0.0115, 0.69, 6),
      f % 2 === 0 ? mats.oliveLight : mats.olive
    );
    flute.rotation.x = Math.PI / 2;
    flute.position.set(
      Math.cos(a) * 0.085,
      barrelY + Math.sin(a) * 0.085,
      0.86
    );
    e.turret.add(flute);
  }

  // Smooth machined front end-cap & rear receiver collar rings on water jacket
  const frontEndCap = new THREE.Mesh(new THREE.CylinderGeometry(0.091, 0.091, 0.075, 22), mats.olive);
  frontEndCap.rotation.x = Math.PI / 2;
  frontEndCap.position.set(0, barrelY, 1.245);
  frontEndCap.castShadow = true;
  e.turret.add(frontEndCap);

  const rearCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.093, 0.095, 0.08, 22), mats.oliveDark);
  rearCollar.rotation.x = Math.PI / 2;
  rearCollar.position.set(0, barrelY, 0.48);
  e.turret.add(rearCollar);

  // ICONIC 1941 WIDE-MOUTH SNOW-FILLING CAP ("TRACTOR CAP") ON TOP OF WATER JACKET!
  const snowCapZ = 0.99;
  const clampBand = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.011, 8, 22), mats.oliveDark);
  clampBand.position.set(0, barrelY, snowCapZ);
  e.turret.add(clampBand);

  const capNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.075, 0.042, 18), mats.olive);
  capNeck.position.set(0, barrelY + 0.096, snowCapZ);
  capNeck.castShadow = true;
  e.turret.add(capNeck);

  const capLid = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.084, 0.018, 18), mats.oliveLight);
  capLid.position.set(0, barrelY + 0.122, snowCapZ);
  capLid.castShadow = true;
  e.turret.add(capLid);

  // Hinge knuckle & locking latch tab on the wide-mouth snow cap
  const capHinge = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.042, 0.032), mats.steel);
  capHinge.position.set(-0.084, barrelY + 0.105, snowCapZ);
  e.turret.add(capHinge);

  const capLatch = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.046, 0.026), mats.steel);
  capLatch.position.set(0.084, barrelY + 0.10, snowCapZ);
  e.turret.add(capLatch);

  // Hooded front blade sight post at top-front crown of water jacket
  const frontSightBase = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.048, 0.032), mats.oliveDark);
  frontSightBase.position.set(0, barrelY + 0.108, 1.245);
  e.turret.add(frontSightBase);

  const frontSightBlade = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.034, 0.018), mats.gunMetal);
  frontSightBlade.position.set(0, barrelY + 0.142, 1.245);
  e.turret.add(frontSightBlade);

  // --- STEAM-CONDENSER NOZZLE, CURVED RUBBER HOSE & OLIVE WATER CAN ---
  // Brass steam-escape port at bottom-front underside of water jacket
  const steamPort = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.021, 0.052, 10), mats.brass);
  steamPort.position.set(0, barrelY - 0.102, 1.215);
  e.turret.add(steamPort);

  // Small olive steel water condenser can sitting cleanly beside front-left of Sokolov carriage (clear of wheel & pit wall!)
  addWaterCondenserCan(e.turret, 0.36, 0.0, 0.70, -0.35, mats, 1.0);

  // Smooth curved dark-rubber steam-condenser hose from steam port directly into water can brass cap!
  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, barrelY - 0.125, 1.215),
    new THREE.Vector3(0.08, barrelY - 0.26, 1.13),
    new THREE.Vector3(0.23, 0.44, 0.96),
    new THREE.Vector3(0.34, 0.35, 0.81),
    new THREE.Vector3(0.36, 0.275, 0.70),
  ]);
  const condenserHose = new THREE.Mesh(
    new THREE.TubeGeometry(hoseCurve, 26, 0.016, 8, false),
    mats.rubber
  );
  condenserHose.castShadow = true;
  e.turret.add(condenserHose);

  // --- RECOILING INNER BARREL & CONICAL MUZZLE BOOSTER (e.barrelGroup) ---
  // On a real Maxim, the inner barrel + muzzle booster reciprocate cleanly inside the water jacket!
  const barrelGroup = new THREE.Group();
  e.turret.add(barrelGroup);
  e.barrelGroup = barrelGroup;

  // Inner barrel shaft extending inside jacket so -0.075 recoil NEVER exposes a gap
  const innerShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.034, 0.28, 12), mats.gunMetal);
  innerShaft.rotation.x = Math.PI / 2;
  innerShaft.position.set(0, barrelY, 1.22);
  barrelGroup.add(innerShaft);

  // Stepped dark-steel recoil booster collar with vent ring
  const boosterRear = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.046, 0.085, 14), mats.steel);
  boosterRear.rotation.x = Math.PI / 2;
  boosterRear.position.set(0, barrelY, 1.34);
  boosterRear.castShadow = true;
  barrelGroup.add(boosterRear);

  const boosterCup = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.044, 0.095, 14), mats.gunMetal);
  boosterCup.rotation.x = Math.PI / 2;
  boosterCup.position.set(0, barrelY, 1.425);
  boosterCup.castShadow = true;
  barrelGroup.add(boosterCup);

  // Crisp dark recessed hollow muzzle bore at exact tip (z = 1.474)
  const hollowBore = new THREE.Mesh(new THREE.CircleGeometry(0.024, 12), mats.bore);
  hollowBore.position.set(0, barrelY, 1.474);
  barrelGroup.add(hollowBore);

  // Muzzle flash anchor on e.turret at exact tip of muzzle booster!
  e.muzzle.position.set(0, barrelY, 1.48);
  e.turret.add(e.muzzle);

  // --- BOXY DARK-GUNMETAL RECEIVER, LEFT OLIVE FUSEE BOX, TANGENT SIGHT & SPADE GRIPS ---
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.185, 0.66), mats.gunMetal);
  receiver.position.set(0, 0.748, 0.11); // z = -0.22..+0.44
  receiver.castShadow = true;
  receiver.receiveShadow = true;
  e.turret.add(receiver);

  // Hinged top feed-box & receiver cover plate with stamped rear latch
  const topCover = new THREE.Mesh(new THREE.BoxGeometry(0.156, 0.022, 0.64), mats.steel);
  topCover.position.set(0, 0.848, 0.11);
  e.turret.add(topCover);

  // Iconic elongated teardrop 4BO-olive fusee spring box on gunner's LEFT side (+X)!
  const fuseeBar = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.068, 0.44), mats.olive);
  fuseeBar.position.set(0.092, 0.735, 0.14);
  fuseeBar.castShadow = true;
  e.turret.add(fuseeBar);

  const fuseeLobe = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.042, 14), mats.olive);
  fuseeLobe.rotation.z = Math.PI / 2;
  fuseeLobe.position.set(0.092, 0.735, -0.075);
  fuseeLobe.castShadow = true;
  e.turret.add(fuseeLobe);

  // Tall hinged tangent rear sight ladder on top-rear of receiver
  const sightBase = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.032, 0.07), mats.gunMetal);
  sightBase.position.set(0, 0.872, -0.06);
  e.turret.add(sightBase);

  const sightLadder = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.165, 0.016), mats.gunMetal);
  sightLadder.position.set(0, 0.955, -0.06);
  e.turret.add(sightLadder);

  const sightSlider = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.028, 0.028), mats.steelBright);
  sightSlider.position.set(0, 0.985, -0.06);
  e.turret.add(sightSlider);

  // Gunner's RIGHT (-X) feed block housing & rotary cocking crank handle
  const feedBlock = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.088, 0.115), mats.steel);
  feedBlock.position.set(-0.088, 0.775, 0.255);
  e.turret.add(feedBlock);

  const feedSlot = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.048, 0.085), mats.bore);
  feedSlot.position.set(-0.11, 0.775, 0.255);
  e.turret.add(feedSlot);

  const crankArm = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.036, 0.14), mats.steel);
  crankArm.position.set(-0.088, 0.745, -0.06);
  e.turret.add(crankArm);

  const crankKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.052, 8), mats.steelBright);
  crankKnob.rotation.z = Math.PI / 2;
  crankKnob.position.set(-0.112, 0.745, -0.12);
  e.turret.add(crankKnob);

  // Twin vertical varnished wooden spade grips + steel brackets + central thumb trigger!
  for (const gy of [0.808, 0.632]) {
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.205, 0.022, 0.095), mats.gunMetal);
    yoke.position.set(0, gy, -0.265);
    e.turret.add(yoke);
  }
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.16, 10), mats.gripWood);
    grip.position.set(side * 0.084, 0.72, -0.305);
    grip.castShadow = true;
    e.turret.add(grip);

    for (const cy of [0.802, 0.638]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.018, 10), mats.steel);
      cap.position.set(side * 0.084, cy, -0.305);
      e.turret.add(cap);
    }
  }

  // Central double-button thumb trigger & flip-up safety catch between spade grips
  const triggerBar = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.072, 0.032), mats.steelBright);
  triggerBar.position.set(0, 0.742, -0.24);
  e.turret.add(triggerBar);

  const thumbButton = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.028, 0.038), mats.brass);
  thumbButton.position.set(0, 0.758, -0.262);
  e.turret.add(thumbButton);

  // --- ACTIVE 250-ROUND MAXIM AMMO BOX (GUNNER'S RIGHT -X) & FEEDING BRASS BELT ---
  // Sits cleanly behind right Sokolov wheel (zero overlap!) and feeds RIGHT-TO-LEFT!
  addMaximAmmoBox(e.turret, -0.36, 0.0, -0.16, 0.14, mats, { scale: 1.0, lidOpen: true });

  // Live 7.62x54mmR cloth-and-brass belt arching smoothly from right ammo box into right feed block
  addMaximAmmoBelt(
    e.turret,
    [
      new THREE.Vector3(-0.36, 0.28, -0.05),
      new THREE.Vector3(-0.34, 0.46, 0.06),
      new THREE.Vector3(-0.27, 0.64, 0.17),
      new THREE.Vector3(-0.17, 0.75, 0.235),
      new THREE.Vector3(-0.095, 0.775, 0.255),
    ],
    15,
    mats,
    { loaded: true }
  );

  // Short spent empty cloth belt tail exiting left (+X) feed slot & draping over olive fusee box!
  addMaximAmmoBelt(
    e.turret,
    [
      new THREE.Vector3(0.088, 0.775, 0.255),
      new THREE.Vector3(0.145, 0.715, 0.24),
      new THREE.Vector3(0.168, 0.57, 0.21),
      new THREE.Vector3(0.18, 0.43, 0.17),
    ],
    8,
    mats,
    { loaded: false }
  );

  // ==========================================================================
  // 3. ARTILLERY HEDGEHOG GUNNER (SSh-40 STEEL HELMET) BEHIND SPADE GRIPS
  //    Attached directly to e.turret so gunner traverses seamlessly with Maxim!
  // ==========================================================================
  const gunnerGroup = new THREE.Group();
  gunnerGroup.position.set(0, 0, -0.63);
  e.turret.add(gunnerGroup);

  // Grounded crouching boots & olive trousers tucked neatly between the U-trail tubes
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.14, 5, 8), mats.trouser);
    leg.position.set(side * 0.095, 0.16, -0.02);
    leg.rotation.x = 0.28;
    leg.castShadow = true;
    gunnerGroup.add(leg);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.075, 0.15), mats.leather);
    boot.position.set(side * 0.095, 0.04, -0.06);
    boot.castShadow = true;
    gunnerGroup.add(boot);
  }

  // Red Army olive gymnastorka tunic torso + leather belt & brass buckle
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.185, 0.34, 12), mats.tunic);
  torso.position.set(0, 0.44, 0.0);
  torso.rotation.x = 0.16;
  torso.castShadow = true;
  gunnerGroup.add(torso);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.182, 0.186, 0.048, 12), mats.leather);
  belt.position.set(0, 0.34, -0.015);
  belt.rotation.x = 0.16;
  gunnerGroup.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.046, 0.026), mats.brass);
  buckle.position.set(0, 0.34, 0.172);
  gunnerGroup.add(buckle);

  // Twin arms reaching cleanly forward from shoulders to grip the twin wooden spade handles!
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Vector3(side * 0.155, 0.54, -0.58);
    const gripHand = new THREE.Vector3(side * 0.088, 0.71, -0.325);
    addStrutBetween(e.turret, shoulder, gripHand, 0.048, 0.056, mats.tunic, 9);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.051, 0.053, 0.042, 9), mats.oliveDark);
    cuff.position.lerpVectors(shoulder, gripHand, 0.86);
    cuff.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3().subVectors(gripHand, shoulder).normalize()
    );
    e.turret.add(cuff);

    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 8), mats.pawFur);
    paw.position.copy(gripHand);
    paw.castShadow = true;
    e.turret.add(paw);
  }

  // Plush Artillery Hedgehog Head with SSh-40 Steel Helmet & Red Star!
  e.commanderHead = buildPlushSovietHedgehog();
  e.commanderHead.scale.setScalar(0.76);
  e.commanderHead.position.set(0, 0.875, -0.625);
  e.commanderHead.rotation.y = 0;
  e.turret.add(e.commanderHead);
}
