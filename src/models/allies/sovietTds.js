import * as THREE from 'three';
import { makeStyledMaterial } from '../../engine/scene.js';
import {
  createSideExtrudeGeo,
  createLoftedArmorGeo,
  addDetailedTrackRun,
  addTowHooks,
  addEngineDeckGrilles,
  addFenderTools,
  addSpareTrackRow,
  addWhipAntenna,
} from '../axis/shared.js';
import { addSovietRedStar } from './shared.js';
import { buildPlushSovietLynx } from './sovietCritters.js';

// ============================================================================
// SHARED SOVIET 4BO OLIVE PALETTE & CASEMATE DETAIL HELPERS
// TRUE 1:1 KV-2 SCALE (KV-2 benchmark: L = 4.85 u, W = 3.55 u, trackTopY = 1.01 u,
//                      hull deck = 1.48 u, total H = 3.26 u)
// ============================================================================

function makeSovietPalette(e) {
  return {
    olive: e._track(makeStyledMaterial(0x4d5d38, { roughness: 0.72, metalness: 0.18 })),
    darkOlive: e._track(makeStyledMaterial(0x3a472b, { roughness: 0.78, metalness: 0.22 })),
    castOlive: e._track(makeStyledMaterial(0x445331, { roughness: 0.74, metalness: 0.2 })),
    steel: makeStyledMaterial(0x363b39, { roughness: 0.52, metalness: 0.48 }),
    darkRecess: makeStyledMaterial(0x1d211b, { roughness: 0.94, metalness: 0.05 }),
    boreMat: makeStyledMaterial(0x0d0d0d, { roughness: 0.96, metalness: 0.04 }),
    exhaust: makeStyledMaterial(0x4d3a2c, { roughness: 0.86, metalness: 0.28 }),
    wood: makeStyledMaterial(0x704d2f, { roughness: 0.9, metalness: 0.05 }),
  };
}

/**
 * Computes local-space center and orthonormal frame (uVec, vVec, normal) for a sloped
 * casemate side quad defined by bottom vertices [botA, botB] at y = yBase and top
 * vertices [topA, topB] at y = yBase + height, keeping vVec pointing UP (+Y).
 */
function computeSlopedFaceFrame(botA, botB, topA, topB, yBase, height, outwardSignX) {
  const cx = (botA[0] + botB[0] + topA[0] + topB[0]) * 0.25;
  const cy = yBase + height * 0.5;
  const cz = (botA[1] + botB[1] + topA[1] + topB[1]) * 0.25;
  const center = new THREE.Vector3(cx, cy, cz);

  const uRaw = new THREE.Vector3(botB[0] - botA[0], 0, botB[1] - botA[1]).normalize();
  const vRaw = new THREE.Vector3(
    (topA[0] + topB[0] - botA[0] - botB[0]) * 0.5,
    height,
    (topA[1] + topB[1] - botA[1] - botB[1]) * 0.5
  ).normalize();

  const normal = new THREE.Vector3().crossVectors(vRaw, uRaw).normalize();
  if (outwardSignX !== 0 && Math.sign(normal.x) !== Math.sign(outwardSignX)) {
    normal.negate();
  }
  const uVec = new THREE.Vector3().crossVectors(vRaw, normal).normalize();
  const vVec = new THREE.Vector3().crossVectors(normal, uVec).normalize();

  const quat = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(uVec, vVec, normal)
  );
  return { center, uVec, vVec, normal, quat };
}

/**
 * Places a crisp Soviet Red Star flush on a sloped casemate side wall.
 */
function addSlopedSovietStar(
  parent,
  botA,
  botB,
  topA,
  topB,
  yBase,
  height,
  sideSign,
  size = 0.52,
  forwardBias = 0,
  verticalBias = 0
) {
  const { center, uVec, vVec, normal, quat } = computeSlopedFaceFrame(
    botA,
    botB,
    topA,
    topB,
    yBase,
    height,
    sideSign
  );
  const mesh = addSovietRedStar(parent, 0, 0, 0, size, 'front');
  mesh.position
    .copy(center)
    .addScaledVector(normal, 0.022)
    .addScaledVector(uVec, -sideSign * forwardBias)
    .addScaledVector(vVec, verticalBias);
  mesh.quaternion.copy(quat);
  return mesh;
}

/**
 * Adds a dark recessed hollow gun bore circle at the exact barrel tip.
 */
function addHollowMuzzleBore(parent, x, y, z, radius, boreMat) {
  const bore = new THREE.Mesh(new THREE.CircleGeometry(radius, 16), boreMat);
  bore.position.set(x, y, z + 0.005);
  parent.add(bore);
  return bore;
}

/**
 * Iconic WWII Soviet horizontal cylindrical external fuel drum with end ribs, filler cap,
 * and twin steel retaining straps + fender/hull mounting cradles.
 */
function addSovietExternalFuelDrum(parent, x, y, z, radius, length, drumMat, strapMat, sideSign) {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  const drum = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 16), drumMat);
  drum.rotation.x = Math.PI / 2;
  drum.castShadow = true;
  drum.receiveShadow = true;
  g.add(drum);

  // Stamped end-cap rim rings & twin retaining bands
  for (const bz of [-length * 0.44, -length * 0.22, length * 0.22, length * 0.44]) {
    const isStrap = Math.abs(bz) < length * 0.3;
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(
        radius * (isStrap ? 1.07 : 1.04),
        radius * (isStrap ? 1.07 : 1.04),
        isStrap ? 0.048 : 0.034,
        16
      ),
      isStrap ? strapMat : drumMat
    );
    band.rotation.x = Math.PI / 2;
    band.position.z = bz;
    g.add(band);

    if (isStrap) {
      const bracket = new THREE.Mesh(
        new THREE.BoxGeometry(radius * 1.12, radius * 0.86, 0.052),
        strapMat
      );
      bracket.position.set(-sideSign * radius * 0.56, -radius * 0.46, bz);
      g.add(bracket);
    }
  }

  // Top filler cap
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.22, radius * 0.24, radius * 0.24, 8),
    strapMat
  );
  cap.position.set(0, radius + radius * 0.09, length * 0.16);
  g.add(cap);

  parent.add(g);
  return g;
}

/**
 * Authentic round WWII Soviet armored headlamp with warm glass lens on a curved bracket.
 */
function addSovietHeadlamp(parent, x, y, z, bodyMat, steelMat) {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.13, 0.064), steelMat);
  stalk.position.set(0, -0.075, -0.028);
  g.add(stalk);

  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.082, 0.19, 14), bodyMat);
  housing.rotation.x = Math.PI / 2;
  housing.castShadow = true;
  g.add(housing);

  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.02, 6, 14), steelMat);
  bezel.position.z = 0.094;
  g.add(bezel);

  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.088, 14),
    new THREE.MeshBasicMaterial({ color: 0xfef1c4 })
  );
  lens.position.z = 0.098;
  g.add(lens);

  parent.add(g);
  return g;
}

/**
 * Armored Soviet driver's vision hatch/visor with overhanging rain brow & recessed vision slit.
 */
function addSovietDriverVisor(
  parent,
  x,
  y,
  z,
  tiltX,
  armorMat,
  accentMat,
  slitMat,
  width = 0.48,
  hasBrowHood = true
) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.x = tiltX;

  const h = width * 0.52;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(width, h, 0.095), accentMat);
  frame.castShadow = true;
  g.add(frame);

  const plate = new THREE.Mesh(new THREE.BoxGeometry(width * 0.84, h * 0.7, 0.115), armorMat);
  plate.position.z = 0.016;
  g.add(plate);

  const slit = new THREE.Mesh(new THREE.BoxGeometry(width * 0.62, h * 0.18, 0.06), slitMat);
  slit.position.set(0, h * 0.06, 0.068);
  g.add(slit);

  if (hasBrowHood) {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(width * 1.08, h * 0.24, 0.18), accentMat);
    brow.position.set(0, h * 0.46, 0.06);
    brow.rotation.x = 0.18;
    brow.castShadow = true;
    g.add(brow);
  }

  // Twin side hinge lugs
  for (const s of [-1, 1]) {
    const lug = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.075, 0.075), accentMat);
    lug.position.set(s * (width * 0.44), -h * 0.3, 0.048);
    g.add(lug);
  }

  parent.add(g);
  return g;
}

/**
 * Soviet MK-4 armored roof periscope dome / ventilator mushroom cover.
 */
function addRoofPeriscopeDome(parent, x, y, z, accentMat, slitMat, radius = 0.13) {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius * 1.12, radius * 0.58, 12),
    accentMat
  );
  base.position.y = radius * 0.29;
  base.castShadow = true;
  g.add(base);

  const hood = new THREE.Mesh(
    new THREE.BoxGeometry(radius * 1.35, radius * 0.58, radius * 1.25),
    accentMat
  );
  hood.position.set(0, radius * 0.72, radius * 0.1);
  g.add(hood);

  const lens = new THREE.Mesh(
    new THREE.BoxGeometry(radius * 0.9, radius * 0.26, radius * 0.32),
    slitMat
  );
  lens.position.set(0, radius * 0.72, radius * 0.62);
  g.add(lens);

  parent.add(g);
  return g;
}

/**
 * Tank-rider grab rail (authentic Soviet bent-bar handrail along casemate sides).
 */
function addGrabRail(parent, x, y, z, length, rotY, rotZ, steelMat) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.set(0, rotY, rotZ);

  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, length, 8), steelMat);
  bar.rotation.x = Math.PI / 2;
  g.add(bar);

  for (const sz of [-length * 0.44, 0, length * 0.44]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.032, 0.032), steelMat);
    post.position.set(-0.05, 0, sz);
    g.add(post);
  }

  parent.add(g);
  return g;
}

/**
 * Massive stepped cast-armor ML-20S gun mantlet collar for SU-152 (1:1 KV-2 scale).
 */
function addML20SCastMantlet(parent, x, y, zBase, p) {
  const g = new THREE.Group();
  g.position.set(x, y, zBase);

  // Heavy bolted cast trunnion sleeve extending deep into sloped casemate front (zero gap at top!)
  const backPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.56, 0.66, 16), p.darkOlive);
  backPlate.rotation.x = Math.PI / 2;
  backPlate.position.z = -0.08;
  backPlate.castShadow = true;
  g.add(backPlate);

  // Ring of 8 heavy mounting bolts around the cast trunnion collar
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 6), p.steel);
    bolt.rotation.x = Math.PI / 2;
    bolt.position.set(Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0.25);
    g.add(bolt);
  }

  // Iconic bulbous rounded cast trunnion dome
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.46, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
    p.castOlive
  );
  dome.rotation.x = Math.PI / 2;
  dome.scale.set(1.04, 1.0, 0.94);
  dome.position.z = 0.14;
  dome.castShadow = true;
  g.add(dome);

  // Stepped forward armored recuperator collar (signature chunky ML-20S profile!)
  const step1 = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.35, 0.34, 16), p.castOlive);
  step1.rotation.x = Math.PI / 2;
  step1.position.z = 0.46;
  step1.castShadow = true;
  g.add(step1);

  const step2 = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.26, 0.3, 16), p.darkOlive);
  step2.rotation.x = Math.PI / 2;
  step2.position.z = 0.7;
  step2.castShadow = true;
  g.add(step2);

  // Bottom recoil-cradle chin fairing under the mantlet collar
  const cradleChin = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.19, 0.64), p.darkOlive);
  cradleChin.position.set(0, -0.22, 0.42);
  cradleChin.castShadow = true;
  g.add(cradleChin);

  parent.add(g);
  return g;
}

/**
 * Iconic massive 4BO-olive multi-slotted 152.4 mm ML-20S muzzle brake
 * with dark recessed vertical gas-vent slots and deep hollow bore at exact `zTip`.
 */
function addML20SMuzzleBrake(parent, x, y, zTip, p) {
  const brakeLen = 0.5;
  const g = new THREE.Group();
  g.position.set(x, y, zTip - brakeLen * 0.5);

  // Rear threaded locking collar
  const rearCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.158, 0.146, 0.105, 16), p.darkOlive);
  rearCollar.rotation.x = Math.PI / 2;
  rearCollar.position.z = -brakeLen * 0.5 + 0.03;
  rearCollar.castShadow = true;
  g.add(rearCollar);

  // Main painted 4BO olive cylindrical-rectangular ML-20S muzzle brake body
  const coreCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.166, 0.166, brakeLen - 0.07, 16), p.olive);
  coreCyl.rotation.x = Math.PI / 2;
  coreCyl.castShadow = true;
  g.add(coreCyl);

  // Top & bottom reinforced 4BO olive longitudinal ribs spanning the slotted brake body
  for (const sy of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.326, 0.062, brakeLen - 0.055), p.olive);
    bar.position.y = sy * 0.13;
    bar.castShadow = true;
    g.add(bar);
  }

  // Front & rear flange plates + 3 internal baffle separator ribs forming 4 crisp gas slots per side!
  for (const rz of [-0.194, -0.096, 0.0, 0.096, 0.198]) {
    const isEnd = Math.abs(rz) > 0.15;
    const rib = new THREE.Mesh(
      new THREE.BoxGeometry(0.342, 0.3, isEnd ? 0.07 : 0.034),
      p.darkOlive
    );
    rib.position.z = rz;
    rib.castShadow = true;
    g.add(rib);
  }

  // Crisp dark recessed multi-slot gas vents along both left & right sides
  for (const sz of [-0.144, -0.048, 0.048, 0.144]) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.354, 0.196, 0.054), p.darkRecess);
    slot.position.z = sz;
    g.add(slot);
  }

  // Chamfered muzzle crown & deep dark recessed 152mm hollow bore right at zTip!
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.172, 0.046, 16), p.darkOlive);
  crown.rotation.x = Math.PI / 2;
  crown.position.z = brakeLen * 0.5 - 0.02;
  g.add(crown);

  addHollowMuzzleBore(g, 0, 0, brakeLen * 0.5, 0.12, p.boreMat);

  parent.add(g);
  return g;
}

/**
 * Heavy Object 247 / ISU-152-2 cast mantlet + elongated armored front recuperator/cradle sleeve
 * for the massive 152.4 mm BL-10 L/48.5 long anti-tank cannon.
 */
function addBL10CastMantlet(parent, x, y, zBase, p) {
  const g = new THREE.Group();
  g.position.set(x, y, zBase);

  // Heavy bolted cast trunnion sleeve anchored deep inside the sloped ISU-152 front plate
  const backPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.51, 0.58, 0.78, 16), p.darkOlive);
  backPlate.rotation.x = Math.PI / 2;
  backPlate.position.z = -0.14;
  backPlate.castShadow = true;
  g.add(backPlate);

  // Heavy perimeter mounting bolts around the cast trunnion collar
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.065, 6), p.steel);
    bolt.rotation.x = Math.PI / 2;
    bolt.position.set(Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0.25);
    g.add(bolt);
  }

  // Heavy cast trunnion dome
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.47, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
    p.castOlive
  );
  dome.rotation.x = Math.PI / 2;
  dome.scale.set(1.05, 1.0, 0.96);
  dome.position.z = 0.14;
  dome.castShadow = true;
  g.add(dome);

  // ELONGATED armored BL-10 front recuperator & cradle jacket protruding far forward!
  const cradleRear = new THREE.Mesh(new THREE.CylinderGeometry(0.295, 0.345, 0.44, 16), p.castOlive);
  cradleRear.rotation.x = Math.PI / 2;
  cradleRear.position.z = 0.54;
  cradleRear.castShadow = true;
  g.add(cradleRear);

  const cradleFwd = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.285, 0.42, 16), p.olive);
  cradleFwd.rotation.x = Math.PI / 2;
  cradleFwd.position.z = 0.92;
  cradleFwd.castShadow = true;
  g.add(cradleFwd);

  // Forward tapered armored dust collar & reinforcing flange ring
  const dustCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.235, 0.22, 16), p.darkOlive);
  dustCollar.rotation.x = Math.PI / 2;
  dustCollar.position.z = 1.21;
  dustCollar.castShadow = true;
  g.add(dustCollar);

  const flangeRing = new THREE.Mesh(new THREE.CylinderGeometry(0.315, 0.315, 0.065, 16), p.darkOlive);
  flangeRing.rotation.x = Math.PI / 2;
  flangeRing.position.z = 0.74;
  g.add(flangeRing);

  // Heavy elongated under-barrel armored recoil-recuperator trough (iconic BL-10 silhouette!)
  const recupTrough = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 1.06), p.darkOlive);
  recupTrough.position.set(0, -0.23, 0.62);
  recupTrough.castShadow = true;
  g.add(recupTrough);

  // Side armored trunnion stiffener ribs flanking the cradle sleeve
  for (const s of [-1, 1]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.72), p.darkOlive);
    rib.position.set(s * 0.27, -0.05, 0.66);
    g.add(rib);
  }

  parent.add(g);
  return g;
}

/**
 * Massive 4BO-olive heavy triple-baffle 152.4 mm BL-10 muzzle brake
 * with large crisp dark recessed gas ports & deep 152 mm hollow bore at exact `zTip`.
 */
function addBL10MuzzleBrake(parent, x, y, zTip, p) {
  const brakeLen = 0.64;
  const g = new THREE.Group();
  g.position.set(x, y, zTip - brakeLen * 0.5);

  // Heavy rear threaded locking collar & reinforcing shoulder
  const rearCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.156, 0.138, 0.11, 16), p.darkOlive);
  rearCollar.rotation.x = Math.PI / 2;
  rearCollar.position.z = -brakeLen * 0.5 + 0.04;
  rearCollar.castShadow = true;
  g.add(rearCollar);

  // Core 4BO-olive cylindrical bore spine inside the heavy muzzle brake
  const coreCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.154, 0.154, brakeLen - 0.08, 16), p.olive);
  coreCyl.rotation.x = Math.PI / 2;
  coreCyl.castShadow = true;
  g.add(coreCyl);

  // Heavy 4BO-olive top & bottom longitudinal armor plates framing the triple blast ports
  for (const sy of [-1, 1]) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.068, brakeLen - 0.08), p.olive);
    plate.position.set(0, sy * 0.132, 0.015);
    plate.castShadow = true;
    g.add(plate);
  }

  // 4 thick dark-olive baffle walls creating 3 massive crisp side blast chambers!
  const bafflePositions = [
    [-0.228, 0.064],
    [-0.072, 0.044],
    [0.084, 0.044],
    [0.244, 0.068],
  ];
  for (const [bz, thick] of bafflePositions) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.312, thick), p.darkOlive);
    wall.position.z = bz;
    wall.castShadow = true;
    g.add(wall);
  }

  // 3 huge crisp dark recessed blast ports per side (unmistakable in 2.5D & 3/4 views!)
  for (const pz of [-0.15, 0.006, 0.162]) {
    const port = new THREE.Mesh(new THREE.BoxGeometry(0.416, 0.196, 0.102), p.darkRecess);
    port.position.z = pz;
    g.add(port);
  }

  // Chamfered front muzzle crown & deep dark recessed 152.4 mm hollow bore right at zTip!
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.168, 0.055, 16), p.darkOlive);
  crown.rotation.x = Math.PI / 2;
  crown.position.z = brakeLen * 0.5 - 0.025;
  g.add(crown);

  addHollowMuzzleBore(g, 0, 0, brakeLen * 0.5, 0.114, p.boreMat);

  parent.add(g);
  return g;
}

/**
 * Authentic Soviet 12.7 mm DShK heavy AA machine gun mounted on a circular roof hatch pintle ring (ISU-152).
 */
function addDShKHeavyMG(parent, x, y, z, p) {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  // Circular AA ring mount atop the right-front commander/loader hatch
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.03, 6, 16), p.steel);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.04;
  g.add(ring);

  // Vertical pintle post on front edge of the ring
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 0.32, 8), p.steel);
  post.position.set(0, 0.19, 0.27);
  g.add(post);

  // Gun assembly pitched slightly upward at an alert AA angle
  const gun = new THREE.Group();
  gun.position.set(0, 0.36, 0.27);
  gun.rotation.x = -0.14;

  // Heavy boxy DShK receiver
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.13, 0.56), p.steel);
  receiver.castShadow = true;
  gun.add(receiver);

  // Side 50-round 12.7mm ammunition box (4BO olive)
  const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.175, 0.26), p.darkOlive);
  ammoBox.position.set(0.13, -0.025, 0.04);
  ammoBox.castShadow = true;
  gun.add(ammoBox);

  // Long heavy DShK barrel with radial cooling fins + iconic rectangular muzzle brake
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.035, 0.92, 8), p.steel);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.02, 0.7);
  barrel.castShadow = true;
  gun.add(barrel);

  // Gas cylinder tube underneath barrel
  const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 6), p.steel);
  gasTube.rotation.x = Math.PI / 2;
  gasTube.position.set(0, -0.034, 0.51);
  gun.add(gasTube);

  // Cooling fin rings near barrel root
  for (let f = 0; f < 4; f++) {
    const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.02, 8), p.steel);
    fin.rotation.x = Math.PI / 2;
    fin.position.set(0, 0.02, 0.34 + f * 0.056);
    gun.add(fin);
  }

  // Signature boxy DShK muzzle brake
  const dshkBrake = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.06, 0.15), p.steel);
  dshkBrake.position.set(0, 0.02, 1.19);
  gun.add(dshkBrake);

  // Twin rear spade grip handles
  for (const s of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.15, 6), p.steel);
    grip.position.set(s * 0.074, -0.014, -0.34);
    gun.add(grip);
  }

  g.add(gun);
  parent.add(g);
  return g;
}

/**
 * Places an open circular commander's hatch + folded lid + Steppe Lynx commander (scale 0.86)
 * peeking out facing +Z.
 */
function addSteppeLynxHatchCommander(
  e,
  x,
  yRoof,
  z,
  hatchR,
  p,
  cupolaHeight = 0.09,
  lidDirZ = -1
) {
  // Hatch collar ring
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(hatchR, hatchR * 1.08, cupolaHeight, 16),
    p.darkOlive
  );
  collar.position.set(x, yRoof + cupolaHeight * 0.5, z);
  collar.castShadow = true;
  e.root.add(collar);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(hatchR * 0.94, 0.032, 6, 16), p.olive);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(x, yRoof + cupolaHeight, z);
  e.root.add(rim);

  // Dark interior hatch well
  const well = new THREE.Mesh(
    new THREE.CylinderGeometry(hatchR * 0.84, hatchR * 0.84, 0.028, 14),
    p.darkRecess
  );
  well.position.set(x, yRoof + cupolaHeight - 0.008, z);
  e.root.add(well);

  // Hinged circular hatch lid swung open behind the commander
  const lid = new THREE.Mesh(
    new THREE.CylinderGeometry(hatchR * 0.9, hatchR * 0.9, 0.05, 14),
    p.darkOlive
  );
  lid.position.set(x, yRoof + cupolaHeight + hatchR * 0.72, z + lidDirZ * (hatchR * 1.04));
  lid.rotation.x = lidDirZ * 1.28;
  lid.castShadow = true;
  e.root.add(lid);

  // High-poly plush Steppe Lynx commander (scale 0.86) peeking out facing +Z!
  const lynx = buildPlushSovietLynx();
  lynx.scale.setScalar(0.86);
  lynx.position.set(x, yRoof + cupolaHeight + 0.215, z + 0.015);
  e.root.add(lynx);
  e.commanderHead = lynx;
  return lynx;
}

// ============================================================================
// 1. SU-85 (1943–44) — SLEEK LOW-SLUNG T-34 CHASSIS (4.36 × 2.42 u, L:W = 1.80:1),
//    54%-LENGTH CASEMATE, EXACT 85 mm D-5S CALIBER (MATCHES T-34-85!),
//    VEHICLE-RIGHT (-X) COMMANDER CUPOLA, FLUSH T-34 DRIVER HATCH & FULL ENGINE DECK
//    Verified vs 4-view blueprints (the-blueprints.com), Moscow Museum 3/4 front,
//    MiniArt side profile, Tamiya 1/35 top-down & Zvezda 1/35 rear deck close-up:
//    - Hull deck y = 1.28 u, low sleek casemate roof y = 1.78 u (cupola top = 1.90 u)
//    - Casemate covers forward ~54% of hull (z = -0.18..+2.18), leaving FULL T-34 engine deck!
//    - Slender 85 mm barrel radius 0.048 -> 0.068 (exact T-34-85 caliber!), muzzle z = +3.82 (+1.64 u)
// ============================================================================
export function buildSu85Model(e) {
  e.isCasemate = true;
  const p = makeSovietPalette(e);

  // Keep e.turret fixed & empty at origin for casemate rigging
  e.turret.position.set(0, 0, 0);
  e.root.add(e.turret);

  // 1) T-34 Christie suspension synced 1:1 with T-34-76 / T-34-85 (W = 2.42 u, L:W = 1.80:1)
  addDetailedTrackRun(e, {
    trackX: 0.98,
    trackW: 0.42,
    length: 4.18,
    trackTopY: 0.86,
    wheelCount: 5,
    wheelR: 0.33,
    returnRollers: 0,
    rearDrive: true,
    fenderColor: 0x3a472b,
    wheelColor: 0x3a472b,
  });

  // 2) Lower T-34 hull tub cleanly bridging between inner track walls (x = ±0.78, z = -2.18..+2.18)
  const tubProfile = [
    [-1.92, 0.34],
    [1.8, 0.34],
    [2.18, 0.88], // Sharp T-34 nose crease
    [1.88, 1.04],
    [-1.98, 1.04],
    [-2.14, 0.72], // Sloped lower T-34 rear transmission plate
  ];
  const tub = new THREE.Mesh(createSideExtrudeGeo(tubProfile, 1.56), p.darkOlive);
  tub.castShadow = true;
  tub.receiveShadow = true;
  e.root.add(tub);

  // 3) FULL-LENGTH sloped T-34 rear hull & engine deck behind casemate (z = -2.12..-0.14, y = 0.88 -> 1.28!)
  const rearBot = [
    [-1.14, -2.12],
    [1.14, -2.12],
    [1.16, -0.12],
    [-1.16, -0.12],
  ];
  const rearTop = [
    [-0.86, -1.78],
    [0.86, -1.78],
    [0.88, -0.14],
    [-0.88, -0.14],
  ];
  const rearHull = new THREE.Mesh(createLoftedArmorGeo(rearBot, rearTop, 0.4), p.olive);
  rearHull.position.y = 0.88;
  rearHull.castShadow = true;
  rearHull.receiveShadow = true;
  e.root.add(rearHull);

  // 4) SLEEK LOW-SLUNG SU-85 CASEMATE (~54% OF HULL LENGTH: z = -0.18..+2.18, roof y = 1.78 u!)
  //    Continuous 50°-from-vertical (~40° horizontal) front glacis: dz = 1.08, dy = 0.90 -> 39.8°!
  const casBot = [
    [-1.16, -0.18], // 0: rear-right (ends right at mid-hull over road wheel #3!)
    [1.16, -0.18], // 1: rear-left
    [1.14, 2.18], // 2: front-left nose crease
    [-1.14, 2.18], // 3: front-right nose crease
  ];
  const casTop = [
    [-0.82, -0.14], // 0: rear-right roof edge (near-vertical rear casemate bulkhead!)
    [0.82, -0.14], // 1: rear-left roof edge
    [0.8, 1.1], // 2: front-left roof brow (dz = 1.08, dy = 0.90 -> exact 50° from vertical!)
    [-0.8, 1.1], // 3: front-right roof brow
  ];
  const casH = 0.9; // Roof y = 0.88 + 0.90 = 1.78 u (low sleek assault-gun silhouette!)
  const casemate = new THREE.Mesh(createLoftedArmorGeo(casBot, casTop, casH), p.olive);
  casemate.position.y = 0.88;
  casemate.castShadow = true;
  casemate.receiveShadow = true;
  e.root.add(casemate);

  // 5) Crisp Soviet Red Stars flush on both sloped casemate sides
  addSlopedSovietStar(e.root, casBot[1], casBot[2], casTop[1], casTop[2], 0.88, casH, 1, 0.4, 0.36, 0.04);
  addSlopedSovietStar(e.root, casBot[3], casBot[0], casTop[3], casTop[0], 0.88, casH, -1, 0.4, 0.36, 0.04);

  // 6) Nose beam strip, front & rear tow hooks, spare track links on front-right lower glacis
  const noseBeam = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.072, 0.082), p.darkOlive);
  noseBeam.position.set(0, 0.88, 2.17);
  e.root.add(noseBeam);
  addTowHooks(e.root, 0.64, 0.84, 2.22, p.steel);
  addTowHooks(e.root, 0.64, 0.82, -2.16, p.steel);

  const glacisNormTilt = -Math.atan2(1.08, 0.9); // exact outward normal tilt of 50°-from-vertical front glacis!
  addSpareTrackRow(e.root, -0.5, 1.06, 1.98, 3, Math.atan2(0.9, 1.08), 0, 0.86);

  // AUTHENTIC FLUSH T-34-STYLE DRIVER'S HATCH ON FRONT-LEFT (+X) SLOPED GLACIS
  // Verified vs Moscow Museum SU-85 & Tamiya 1/35 top-down (flat rectangular flush plate,
  // twin compact periscope vision-port covers, lower hinge barrels — NO goofy sticking-out brow box!)
  const driverHatch = new THREE.Group();
  driverHatch.position.set(0.45, 1.37, 1.59);
  driverHatch.rotation.x = glacisNormTilt;

  const dhFrame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.032), p.darkOlive);
  dhFrame.castShadow = true;
  driverHatch.add(dhFrame);

  const dhPlate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 0.038), p.olive);
  dhPlate.position.z = 0.008;
  driverHatch.add(dhPlate);

  // Twin compact armored periscope/vision slit ports flush in upper half of driver's hatch
  for (const sx of [-0.085, 0.085]) {
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.055, 0.045), p.darkOlive);
    hood.position.set(sx, 0.055, 0.024);
    driverHatch.add(hood);
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.022, 0.02), p.darkRecess);
    slit.position.set(sx, 0.045, 0.046);
    driverHatch.add(slit);
  }

  // Twin lower hinge barrels along bottom edge of driver's hatch
  for (const hx of [-0.12, 0.12]) {
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.075, 8), p.darkOlive);
    hinge.rotation.z = Math.PI / 2;
    hinge.position.set(hx, -0.165, 0.02);
    driverHatch.add(hinge);
  }
  e.root.add(driverHatch);

  // Classic Soviet headlamp mounted on front-LEFT (+X) glacis cheek (Moscow Museum photo!)
  addSovietHeadlamp(e.root, 0.86, 1.32, 1.72, p.darkOlive, p.steel);

  // Armored pistol port plugs + compact tank-rider grab rails on sloped casemate sides
  for (const side of [-1, 1]) {
    const port = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.068, 0.048, 10), p.darkOlive);
    port.rotation.z = Math.PI / 2 - side * 0.36;
    port.position.set(side * 0.99, 1.38, 0.82);
    e.root.add(port);

    addGrabRail(e.root, side * 0.93, 1.54, 0.34, 0.76, side > 0 ? 0 : Math.PI, side * 0.36, p.steel);
  }

  // 7) AUTHENTIC SU-85 COMMANDER'S CUPOLA BULGE ON VEHICLE-RIGHT (-X) SIDE ROOF EDGE!
  //    Verified vs 4-view blueprint, Moscow Museum photo, & Tamiya 1/35 top-down!
  const bulgeX = -0.58; // VEHICLE RIGHT (-X) right behind the 85mm gun!
  const bulgeZ = 0.52;
  const bulgeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.33, 0.42, 16), p.castOlive);
  bulgeBase.position.set(bulgeX, 1.6, bulgeZ);
  bulgeBase.castShadow = true;
  e.root.add(bulgeBase);

  // Steppe Lynx commander (scale 0.78) peeking out of the VEHICLE-RIGHT (-X) commander's cupola!
  const lynx = addSteppeLynxHatchCommander(e, bulgeX, 1.78, bulgeZ, 0.24, p, 0.1, -1);
  lynx.scale.setScalar(0.78);
  lynx.position.y = 1.78 + 0.1 + 0.19;

  // Roof crew access hatch (center-left +X), panoramic gunner sight hood, periscope & right-side whip antenna
  const rearRoofHatch = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.048, 0.58), p.darkOlive);
  rearRoofHatch.position.set(0.16, 1.8, 0.22);
  e.root.add(rearRoofHatch);

  // Gunner's panoramic sight dome ahead of left-center roof & ventilation cap
  addRoofPeriscopeDome(e.root, 0.34, 1.78, 0.78, p.darkOlive, p.darkRecess, 0.095);
  addRoofPeriscopeDome(e.root, -0.14, 1.78, 0.82, p.darkOlive, p.darkRecess, 0.09);

  const ventCap = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.138, 0.06, 12), p.darkOlive);
  ventCap.position.set(0.46, 1.81, 0.22);
  e.root.add(ventCap);

  // Radio whip antenna mounted on VEHICLE-RIGHT (-X) rear roof corner (matches 4-view blueprint!)
  addWhipAntenna(e.root, -0.68, 1.78, 0.02, 1.65);

  // 8) AUTHENTIC FULL-LENGTH T-34 REAR ENGINE DECK (z = -0.18..-1.78, synced 1:1 with T-34-76/85 & Zvezda 1/35!):
  //    1) Solid raised 4BO-olive central hinged rectangular engine access hatch (z = -0.76)
  //    2) Flanking outer shoulder slotted air-intake louver strips (x = ±0.58, z = -0.76)
  //    3) Wide flat 3-bay rectangular rear transmission air-intake mesh grille (z = -1.46)
  const centerHatchFrame = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.052, 0.82), p.darkOlive);
  centerHatchFrame.position.set(0, 1.3, -0.76);
  centerHatchFrame.castShadow = true;
  e.root.add(centerHatchFrame);

  const centerHatchLid = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.046, 0.74), p.olive);
  centerHatchLid.position.set(0, 1.318, -0.76);
  e.root.add(centerHatchLid);

  for (const rx of [-0.14, 0.14]) {
    const bead = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.64), p.darkOlive);
    bead.position.set(rx, 1.346, -0.76);
    e.root.add(bead);
  }

  for (const side of [-1, 1]) {
    const louverFrame = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.8), p.darkOlive);
    louverFrame.position.set(side * 0.58, 1.298, -0.76);
    e.root.add(louverFrame);
    const louverSlot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.044, 0.72), p.darkRecess);
    louverSlot.position.set(side * 0.58, 1.304, -0.76);
    e.root.add(louverSlot);
    for (let s = 0; s < 6; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.018, 0.022), p.olive);
      slat.position.set(side * 0.58, 1.326, -0.46 - s * 0.12);
      e.root.add(slat);
    }
  }

  // Wide flat 3-bay rectangular rear transmission air-intake mesh grille (z = -1.46, Zvezda close-up!)
  const rearGrilleFrame = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.05, 0.36), p.darkOlive);
  rearGrilleFrame.position.set(0, 1.298, -1.46);
  rearGrilleFrame.castShadow = true;
  e.root.add(rearGrilleFrame);
  const rearGrilleWell = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.044, 0.27), p.darkRecess);
  rearGrilleWell.position.set(0, 1.312, -1.46);
  e.root.add(rearGrilleWell);
  for (const dx of [-0.36, 0.36]) {
    const div = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.052, 0.29), p.olive);
    div.position.set(dx, 1.318, -1.46);
    e.root.add(div);
  }
  for (const tz of [-0.06, 0.06]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.022, 0.022), p.darkOlive);
    bar.position.set(0, 1.328, -1.46 + tz);
    e.root.add(bar);
  }

  // Sloped rear T-34 transmission plate details: circular bolted hatch + twin angled armored exhaust cowls
  const rearHatch = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 0.065, 16), p.darkOlive);
  rearHatch.rotation.x = -0.92;
  rearHatch.position.set(0, 1.07, -1.94);
  rearHatch.castShadow = true;
  e.root.add(rearHatch);

  for (const sx of [-0.48, 0.48]) {
    const exhCover = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.1, 0.26, 10), p.darkOlive);
    exhCover.rotation.x = Math.PI / 2 + 0.45;
    exhCover.position.set(sx, 1.1, -1.95);
    exhCover.castShadow = true;
    e.root.add(exhCover);

    const exhPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.06, 0.18, 8), p.exhaust);
    exhPipe.rotation.x = Math.PI / 2 + 0.45;
    exhPipe.position.set(sx, 1.04, -2.05);
    e.root.add(exhPipe);
  }

  // 2 external horizontal cylindrical fuel drums per side along rear T-34 hull sides (Tamiya & Zvezda 1/35!)
  for (const side of [-1, 1]) {
    addSovietExternalFuelDrum(e.root, side * 1.08, 1.17, -0.74, 0.145, 0.64, p.castOlive, p.steel, side);
    addSovietExternalFuelDrum(e.root, side * 1.08, 1.17, -1.52, 0.145, 0.64, p.castOlive, p.steel, side);
  }

  // 9) Gun: 85 mm D-5S L/51.6 offset vehicle-right (x = -0.14, y = 1.38) in compact cast ball mantlet
  //    EXACT SAME 85 mm BARREL CALIBER AS T-34-85 (tip r = 0.048, base r = 0.068, bore r = 0.038)!
  const gunX = -0.14;
  const gunY = 1.38;

  // Compact rounded cast ball mantlet embedded deeply into the ~50° sloped front glacis (Moscow Museum!)
  const mantletBack = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.72, 16), p.darkOlive);
  mantletBack.rotation.x = Math.PI / 2;
  mantletBack.position.set(gunX, gunY, 1.36);
  mantletBack.castShadow = true;
  e.root.add(mantletBack);

  const ballShield = new THREE.Mesh(
    new THREE.SphereGeometry(0.29, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
    p.castOlive
  );
  ballShield.rotation.x = Math.PI / 2;
  ballShield.scale.set(1.06, 1.0, 0.96);
  ballShield.position.set(gunX, gunY, 1.6);
  ballShield.castShadow = true;
  e.root.add(ballShield);

  const mantletSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.165, 0.34, 14), p.darkOlive);
  mantletSleeve.rotation.x = Math.PI / 2;
  mantletSleeve.position.set(gunX, gunY, 1.9);
  mantletSleeve.castShadow = true;
  e.root.add(mantletSleeve);

  // Recoiling 85 mm D-5S barrel group attached to e.root along +Z
  const barrelGroup = new THREE.Group();
  barrelGroup.position.set(gunX, gunY, 0);
  e.root.add(barrelGroup);
  e.barrelGroup = barrelGroup;

  // Recessed rear barrel shank (stays tucked inside ball mantlet at full recoil!)
  const barrelRear = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.96, 14), p.olive);
  barrelRear.rotation.x = Math.PI / 2;
  barrelRear.position.z = 1.72;
  barrelRear.castShadow = true;
  barrelGroup.add(barrelRear);

  // Slender tapered 85 mm D-5S barrel matching T-34-85's EXACT 85 mm caliber (r = 0.048 -> 0.068)
  // Overhangs +1.64 u past hull nose (+2.18 -> +3.82, exact 37.7% overhang from 4-view blueprint!)
  const barrelMain = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.068, 1.74, 16), p.steel);
  barrelMain.rotation.x = Math.PI / 2;
  barrelMain.position.z = 2.95;
  barrelMain.castShadow = true;
  barrelGroup.add(barrelMain);

  // Plain muzzle (clean beveled lip + dark hollow 85 mm bore matching T-34-85 at exact tip world z = +3.82)
  const muzzleLip = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.051, 0.058, 14), p.steel);
  muzzleLip.rotation.x = Math.PI / 2;
  muzzleLip.position.z = 3.79;
  barrelGroup.add(muzzleLip);

  addHollowMuzzleBore(barrelGroup, 0, 0, 3.82, 0.038, p.boreMat);

  e.muzzle.position.set(0, 0, 3.82);
  barrelGroup.add(e.muzzle);
}

// ============================================================================
// 2. SU-152 "ZVEROBOY" (1943) — KV-1S CHASSIS, STEPPED FRONT HULL SHELF,
//    WIDE GUSSETED FENDERS, 152.4 mm ML-20S L/29
//    TRUE 1:1 KV-2 SCALE: L = 4.82 u (z = -2.41..+2.41), W = 3.46 u,
//    Roof H = 2.34 u, Muzzle world z = +4.09 (+1.68 u overhang)
// ============================================================================
export function buildSu152Model(e) {
  e.isCasemate = true;
  const p = makeSovietPalette(e);

  e.turret.position.set(0, 0, 0);
  e.root.add(e.turret);

  // 1) KV-1S suspension: 6 road wheels + 3 return rollers, rear drive sprocket
  addDetailedTrackRun(e, {
    trackX: 1.42,
    trackW: 0.54,
    length: 4.66,
    trackTopY: 1.0,
    wheelCount: 6,
    wheelR: 0.3,
    returnRollers: 3,
    rearDrive: true,
    fenderColor: 0x3a472b,
    wheelColor: 0x3a472b,
  });

  // 2) KV-1S Hull with UNMISTAKABLE STEPPED FRONT ROOF SHELF (z = +1.58..+2.30)
  const hullProfile = [
    [-2.14, 0.38],
    [2.04, 0.38],
    [2.41, 0.86], // Short angled lower KV-1S nose
    [2.3, 1.24], // Steep upper nose brow
    [1.52, 1.3], // Wide flat/near-horizontal front hull roof shelf ahead of casemate!
    [-2.08, 1.3], // Flat KV-1S engine deck
    [-2.4, 1.04], // KV-1S rear upper transom bevel
    [-2.35, 0.64],
  ];
  const hull = new THREE.Mesh(createSideExtrudeGeo(hullProfile, 2.32), p.olive);
  hull.castShadow = true;
  hull.receiveShadow = true;
  e.root.add(hull);

  // Armored transmission inspection hatch on the exposed flat KV-1S front shelf
  const shelfHatch = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.055, 0.46), p.darkOlive);
  shelfHatch.position.set(0, 1.28, 1.96);
  shelfHatch.rotation.x = 0.075;
  e.root.add(shelfHatch);

  // Wide exposed flat KV-1S side fenders with triangular sheet-steel gusset support brackets!
  const gussetShape = new THREE.Shape();
  gussetShape.moveTo(0, 0);
  gussetShape.lineTo(0.44, 0);
  gussetShape.lineTo(0, -0.28);
  gussetShape.closePath();
  const gussetGeo = new THREE.ExtrudeGeometry(gussetShape, { depth: 0.045, bevelEnabled: false });
  gussetGeo.translate(0, 0, -0.0225);

  for (const side of [-1, 1]) {
    // Wider upper fender deck plate bridging hull wall (±1.16) out to track/fender outer edge (±1.73)
    const wideShelf = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.075, 4.6), p.darkOlive);
    wideShelf.position.set(side * 1.445, 1.16, 0);
    wideShelf.castShadow = true;
    wideShelf.receiveShadow = true;
    e.root.add(wideShelf);

    // 6 triangular KV-1S gusset brackets under each wide fender
    for (let k = 0; k < 6; k++) {
      const gz = -1.85 + k * 0.74;
      const gMesh = new THREE.Mesh(gussetGeo, p.darkOlive);
      gMesh.position.set(side * 1.16, 1.13, gz);
      if (side < 0) gMesh.scale.x = -1;
      e.root.add(gMesh);
    }
  }

  // 3) Boxy inward-sloped SU-152 casemate set BACK behind the KV-1S front shelf (y = 1.24 -> 2.34)
  const casBot = [
    [-1.28, -0.88], // 0: rear-right (leaving wide exposed side fenders!)
    [1.28, -0.88], // 1: rear-left
    [1.28, 1.58], // 2: front-left (behind z = +1.58..+2.30 shelf!)
    [-1.28, 1.58], // 3: front-right
  ];
  const casTop = [
    [-0.96, -0.8], // 0: rear-right roof
    [0.96, -0.8], // 1: rear-left roof
    [0.96, 0.98], // 2: front-left roof
    [-0.96, 0.98], // 3: front-right roof
  ];
  const casH = 1.1;
  const casemate = new THREE.Mesh(createLoftedArmorGeo(casBot, casTop, casH), p.olive);
  casemate.position.y = 1.24;
  casemate.castShadow = true;
  casemate.receiveShadow = true;
  e.root.add(casemate);

  // Crisp Soviet Red Stars flush on both steeply sloped SU-152 casemate sides
  addSlopedSovietStar(e.root, casBot[1], casBot[2], casTop[1], casTop[2], 1.24, casH, 1, 0.54, 0.02, 0.02);
  addSlopedSovietStar(e.root, casBot[3], casBot[0], casTop[3], casTop[0], 1.24, casH, -1, 0.54, 0.02, 0.02);

  // 4) Front hull shelf stowage, tow hooks, driver's armored visor with overhanging brow, headlamp
  addTowHooks(e.root, 0.86, 0.88, 2.45, p.steel);
  addTowHooks(e.root, 0.86, 0.9, -2.42, p.steel);
  addSpareTrackRow(e.root, 0, 1.31, 2.02, 4, 0.075, 0, 1.08);

  // Driver's armored visor with prominent overhanging brow hood on front-left (+X) casemate cheek
  addSovietDriverVisor(e.root, 0.58, 1.78, 1.3, -0.5, p.olive, p.darkOlive, p.darkRecess, 0.48, true);
  addSovietHeadlamp(e.root, 0.94, 1.44, 1.96, p.darkOlive, p.steel);

  // Side fender stowage toolboxes + grab rails + side vision ports
  addFenderTools(e.root, -1.45, 1.31, 0.38, p.darkOlive);
  const leftBox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.25, 0.96), p.darkOlive);
  leftBox.position.set(1.45, 1.32, 0.34);
  leftBox.castShadow = true;
  e.root.add(leftBox);

  for (const side of [-1, 1]) {
    const port = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.13, 0.2), p.darkOlive);
    port.position.set(side * 1.13, 1.8, 0.82);
    port.rotation.z = side * 0.28;
    e.root.add(port);

    addGrabRail(e.root, side * 1.07, 2.02, -0.06, 1.16, side > 0 ? 0 : Math.PI, side * 0.28, p.steel);
  }

  // 5) Flat casemate roof (y = 2.34): open left commander hatch with Steppe Lynx (scale 0.86), hatches, domes
  addSteppeLynxHatchCommander(e, 0.46, 2.34, -0.14, 0.3, p, 0.09, -1);

  const loaderHatch = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 0.54), p.darkOlive);
  loaderHatch.position.set(-0.42, 2.365, -0.14);
  e.root.add(loaderHatch);

  const frontHatch = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 0.42), p.darkOlive);
  frontHatch.position.set(0.38, 2.365, 0.58);
  e.root.add(frontHatch);

  addRoofPeriscopeDome(e.root, -0.38, 2.34, 0.64, p.darkOlive, p.darkRecess, 0.13);
  addRoofPeriscopeDome(e.root, 0.52, 2.34, 0.32, p.darkOlive, p.darkRecess, 0.12);

  for (const vx of [-0.42, 0.0]) {
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.075, 12), p.darkOlive);
    vent.position.set(vx, 2.375, -0.58);
    e.root.add(vent);
  }

  addWhipAntenna(e.root, -0.82, 2.34, -0.68, 1.95);

  // 6) KV-1S Rear engine deck: twin side-by-side grilles, central access hatch, twin exhausts, rear fender fuel drums
  addEngineDeckGrilles(e.root, 1.31, -1.48, 0.56, 0.72, 0.92, p.darkOlive);

  const engineCover = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.075, 0.98), p.olive);
  engineCover.position.set(0, 1.335, -1.48);
  e.root.add(engineCover);

  const rearInspect = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.35, 0.07, 14), p.darkOlive);
  rearInspect.position.set(0, 1.33, -2.06);
  e.root.add(rearInspect);

  // Twin KV-1S armored rear exhaust pipes exiting the engine deck
  for (const sx of [-0.64, 0.64]) {
    const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 0.5, 10), p.exhaust);
    exh.rotation.x = Math.PI / 2 - 0.18;
    exh.position.set(sx, 1.36, -2.04);
    exh.castShadow = true;
    e.root.add(exh);
  }

  // 2 external cylindrical fuel drums per side mounted on the wide rear KV-1S fenders!
  for (const side of [-1, 1]) {
    addSovietExternalFuelDrum(e.root, side * 1.44, 1.39, -1.14, 0.19, 0.66, p.castOlive, p.steel, side);
    addSovietExternalFuelDrum(e.root, side * 1.44, 1.39, -1.86, 0.19, 0.66, p.castOlive, p.steel, side);
  }

  // 7) Gun: Stout heavy 152.4 mm ML-20S L/29 offset vehicle-right (x = -0.22, y = 1.78)
  const gunX = -0.22;
  const gunY = 1.78;

  // Massive stepped rounded cast mantlet collar (static on e.root)
  addML20SCastMantlet(e.root, gunX, gunY, 1.36, p);

  // Recoiling 152.4 mm ML-20S barrel & 4BO-olive muzzle brake inside e.barrelGroup along +Z
  const barrelGroup = new THREE.Group();
  barrelGroup.position.set(gunX, gunY, 0);
  e.root.add(barrelGroup);
  e.barrelGroup = barrelGroup;

  // Deeply embedded rear barrel shank (stays seated in mantlet even at max -0.85u howitzer recoil!)
  const barrelShank = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.166, 1.56, 16), p.steel);
  barrelShank.rotation.x = Math.PI / 2;
  barrelShank.position.z = 1.78;
  barrelShank.castShadow = true;
  barrelGroup.add(barrelShank);

  // Thick heavy 152.4 mm ML-20S barrel tube emerging from the cast collar
  const barrelMain = new THREE.Mesh(new THREE.CylinderGeometry(0.126, 0.148, 1.12, 16), p.steel);
  barrelMain.rotation.x = Math.PI / 2;
  barrelMain.position.z = 3.08;
  barrelMain.castShadow = true;
  barrelGroup.add(barrelMain);

  // Massive 4BO-olive multi-slotted ML-20S muzzle brake terminating at world z = +4.09 (+1.68 u past nose +2.41!)
  addML20SMuzzleBrake(barrelGroup, 0, 0, 4.09, p);

  e.muzzle.position.set(0, 0, 4.09);
  barrelGroup.add(e.muzzle);
}

// ============================================================================
// 3. ISU-152 (152mm BL-10 · Object 247, 1944) — IS-2 CHASSIS,
//    BROADER TALLER BOXY CASEMATE (NO FRONT STEP!), ROOF 12.7 mm DShK AA MG,
//    ICONIC 152.4 mm BL-10 L/48.5 LONG ANTI-TANK CANNON
//    TRUE 1:1 KV-2 SCALE: L = 4.84 u (z = -2.42..+2.42), W = 3.28 u,
//    Roof H = 2.40 u, Muzzle world z = +5.77 (+3.35 u overhang!)
// ============================================================================
export function buildIsu152Model(e) {
  e.isCasemate = true;
  const p = makeSovietPalette(e);

  e.turret.position.set(0, 0, 0);
  e.root.add(e.turret);

  // 1) IS-2 suspension: 6 cast dished road wheels + 3 return rollers, rear drive sprocket
  addDetailedTrackRun(e, {
    trackX: 1.34,
    trackW: 0.52,
    length: 4.68,
    trackTopY: 0.98,
    wheelCount: 6,
    wheelR: 0.3,
    returnRollers: 3,
    rearDrive: true,
    fenderColor: 0x3a472b,
    wheelColor: 0x3a472b,
  });

  // 2) IS-2 Lower Hull Tub + Steep Lower Nose Glacis + Sloped Rear Bulkhead (x = ±1.09, z = -2.42..+2.42)
  const hullProfile = [
    [-2.12, 0.38],
    [2.02, 0.38],
    [2.42, 0.92], // Steep IS-2 lower front nose glacis
    [2.28, 1.16], // Crisp nose crease where ISU-152 casemate front rises directly!
    [-2.0, 1.24], // IS-2 flat engine deck base
    [-2.42, 0.9], // Sloped IS-2 upper rear bulkhead
    [-2.32, 0.58],
  ];
  const hull = new THREE.Mesh(createSideExtrudeGeo(hullProfile, 2.18), p.olive);
  hull.castShadow = true;
  hull.receiveShadow = true;
  e.root.add(hull);

  // 3) IS-2 Upper Rear Hull Engine Deck with Sloped Rear Bulkhead (y = 1.12 -> 1.36)
  const rearDeckBot = [
    [-1.3, -2.34],
    [1.3, -2.34],
    [1.34, -0.74],
    [-1.34, -0.74],
  ];
  const rearDeckTop = [
    [-1.14, -2.02],
    [1.14, -2.02],
    [1.18, -0.74],
    [-1.18, -0.74],
  ];
  const rearDeck = new THREE.Mesh(createLoftedArmorGeo(rearDeckBot, rearDeckTop, 0.24), p.olive);
  rearDeck.position.y = 1.12;
  rearDeck.castShadow = true;
  rearDeck.receiveShadow = true;
  e.root.add(rearDeck);

  // 4) BROADER, TALLER BOXY ISU-152 CASEMATE WITH NO HORIZONTAL FRONT STEP! (y = 1.14 -> 2.40)
  //    Rises directly from nose crease (z = +2.28) and overhangs wide over narrow fenders (±1.50)!
  const casBot = [
    [-1.5, -0.82], // 0: rear-right (broad overhanging sponson, narrow fender lip!)
    [1.5, -0.82], // 1: rear-left
    [1.46, 2.28], // 2: front-left (directly from nose crease — NO flat step!)
    [-1.46, 2.28], // 3: front-right
  ];
  const casTop = [
    [-1.18, -0.74], // 0: broad boxy roof rear-right
    [1.18, -0.74], // 1: broad boxy roof rear-left
    [1.14, 1.56], // 2: forward roof edge
    [-1.14, 1.56], // 3: forward roof edge
  ];
  const casH = 1.26;
  const casemate = new THREE.Mesh(createLoftedArmorGeo(casBot, casTop, casH), p.olive);
  casemate.position.y = 1.14;
  casemate.castShadow = true;
  casemate.receiveShadow = true;
  e.root.add(casemate);

  // Crisp Soviet Red Stars flush on both steeper, bulkier ISU-152 casemate sides
  addSlopedSovietStar(e.root, casBot[1], casBot[2], casTop[1], casTop[2], 1.14, casH, 1, 0.56, 0.12, 0.03);
  addSlopedSovietStar(e.root, casBot[3], casBot[0], casTop[3], casTop[0], 1.14, casH, -1, 0.56, 0.12, 0.03);

  // 5) Front glacis crease beam, heavy IS-2 tow hooks, spare track links, driver's visor & headlamp
  const noseSeam = new THREE.Mesh(new THREE.BoxGeometry(2.92, 0.08, 0.095), p.darkOlive);
  noseSeam.position.set(0, 1.14, 2.27);
  e.root.add(noseSeam);

  addTowHooks(e.root, 0.82, 0.92, 2.45, p.steel);
  addTowHooks(e.root, 0.82, 0.92, -2.44, p.steel);
  addSpareTrackRow(e.root, 0.34, 1.36, 2.2, 4, 1.052, 0, 1.06);

  // Driver's armored visor on front-left (+X) sloped casemate front plate
  addSovietDriverVisor(e.root, 0.66, 1.78, 1.93, -0.519, p.olive, p.darkOlive, p.darkRecess, 0.5, true);
  addSovietHeadlamp(e.root, 1.16, 1.56, 2.12, p.darkOlive, p.steel);

  // Side armored vision ports, stowage brackets & iconic ISU-152 tank-rider grab rails
  for (const side of [-1, 1]) {
    const port = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.135, 0.22), p.darkOlive);
    port.position.set(side * 1.34, 1.78, 1.18);
    port.rotation.z = side * 0.25;
    e.root.add(port);

    addGrabRail(e.root, side * 1.28, 2.08, 0.22, 1.48, side > 0 ? 0 : Math.PI, side * 0.25, p.steel);
  }

  // Compact narrow fender stowage box tucked neatly along right fender lip
  const toolBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.74), p.darkOlive);
  toolBox.position.set(-1.53, 1.24, 0.96);
  toolBox.castShadow = true;
  e.root.add(toolBox);

  // 6) Broad ISU-152 roof (y = 2.40): Steppe Lynx (scale 0.86) in left hatch + 12.7 mm DShK AA MG on right-front hatch!
  addSteppeLynxHatchCommander(e, 0.56, 2.4, 0.06, 0.3, p, 0.09, -1);

  // Right-front circular AA hatch + pintle ring + 12.7 mm DShK AA heavy machine gun!
  const dshkHatch = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.35, 0.075, 16), p.darkOlive);
  dshkHatch.position.set(-0.56, 2.435, 0.64);
  dshkHatch.castShadow = true;
  e.root.add(dshkHatch);
  addDShKHeavyMG(e.root, -0.56, 2.455, 0.64, p);

  // Forward-left rectangular roof hatch & rear-right rectangular ammunition hatch
  const fwdLeftHatch = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.46), p.darkOlive);
  fwdLeftHatch.position.set(0.52, 2.425, 1.06);
  e.root.add(fwdLeftHatch);

  const rearRightHatch = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.06, 0.48), p.darkOlive);
  rearRightHatch.position.set(-0.46, 2.425, -0.28);
  e.root.add(rearRightHatch);

  // MK-4 periscope domes & twin roof ventilator mushroom caps
  addRoofPeriscopeDome(e.root, 0.06, 2.4, 1.22, p.darkOlive, p.darkRecess, 0.13);
  addRoofPeriscopeDome(e.root, 0.68, 2.4, 0.58, p.darkOlive, p.darkRecess, 0.12);

  for (const [vx, vz] of [[-0.68, 0.08], [0.34, -0.46]]) {
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.075, 12), p.darkOlive);
    vent.position.set(vx, 2.435, vz);
    e.root.add(vent);
  }

  addWhipAntenna(e.root, 1.02, 2.4, -0.62, 2.05);

  // 7) IS-2 Flat Rear Engine Deck: raised central spine flanked by twin side-by-side louvered grilles
  const centralSpine = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.11, 1.22), p.olive);
  centralSpine.position.set(0, 1.39, -1.38);
  centralSpine.castShadow = true;
  e.root.add(centralSpine);

  addEngineDeckGrilles(e.root, 1.36, -1.38, 0.62, 0.7, 0.98, p.darkOlive);

  // Twin rear IS-2 exhaust pipes + armored guards + spare track links on sloped rear bulkhead
  for (const sx of [-0.72, 0.72]) {
    const exhPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.09, 0.48, 10), p.exhaust);
    exhPipe.rotation.x = Math.PI / 2 - 0.34;
    exhPipe.position.set(sx, 1.24, -2.18);
    exhPipe.castShadow = true;
    e.root.add(exhPipe);

    const exhGuard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.085, 0.34), p.darkOlive);
    exhGuard.position.set(sx, 1.31, -2.12);
    exhGuard.rotation.x = -0.34;
    e.root.add(exhGuard);
  }
  addSpareTrackRow(e.root, 0, 1.14, -2.23, 3, -0.58, 0, 1.04);

  // 2 external horizontal cylindrical fuel drums per side along rear IS-2 hull sides!
  for (const side of [-1, 1]) {
    addSovietExternalFuelDrum(e.root, side * 1.38, 1.36, -1.16, 0.185, 0.64, p.castOlive, p.steel, side);
    addSovietExternalFuelDrum(e.root, side * 1.38, 1.36, -1.84, 0.185, 0.64, p.castOlive, p.steel, side);
  }

  // 8) ICONIC 152.4 mm BL-10 L/48.5 LONG ANTI-TANK CANNON (Object 247)
  //    Mounted at (x = -0.22, y = 1.78), overhanging +3.35 u past hull nose (+2.42 -> world z = +5.77!)
  const gunX = -0.22;
  const gunY = 1.78;

  // Heavy cast mantlet + elongated armored front recuperator/cradle sleeve (static on e.root)
  addBL10CastMantlet(e.root, gunX, gunY, 1.98, p);

  // Recoiling 152.4 mm BL-10 barrel & massive 4BO-olive triple-baffle muzzle brake along +Z
  const barrelGroup = new THREE.Group();
  barrelGroup.position.set(gunX, gunY, 0);
  e.root.add(barrelGroup);
  e.barrelGroup = barrelGroup;

  // Deeply embedded rear barrel shank (stays anchored inside casemate & cradle even at -0.96u BL-10 recoil!)
  const barrelShank = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.168, 2.2, 16), p.steel);
  barrelShank.rotation.x = Math.PI / 2;
  barrelShank.position.z = 2.36;
  barrelShank.castShadow = true;
  barrelGroup.add(barrelShank);

  // Heavy stepped mid-barrel section + reinforced barrel collar band
  const barrelMid = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.148, 1.18, 16), p.steel);
  barrelMid.rotation.x = Math.PI / 2;
  barrelMid.position.z = 3.88;
  barrelMid.castShadow = true;
  barrelGroup.add(barrelMid);

  const barrelClamp = new THREE.Mesh(new THREE.CylinderGeometry(0.144, 0.144, 0.11, 16), p.darkOlive);
  barrelClamp.rotation.x = Math.PI / 2;
  barrelClamp.position.z = 4.38;
  barrelClamp.castShadow = true;
  barrelGroup.add(barrelClamp);

  // Long commanding tapered forward 152.4 mm BL-10 barrel tube
  const barrelFwd = new THREE.Mesh(new THREE.CylinderGeometry(0.114, 0.128, 0.86, 16), p.steel);
  barrelFwd.rotation.x = Math.PI / 2;
  barrelFwd.position.z = 4.82;
  barrelFwd.castShadow = true;
  barrelGroup.add(barrelFwd);

  // Massive 4BO-olive heavy triple-baffle BL-10 muzzle brake terminating at exact world z = +5.77!
  addBL10MuzzleBrake(barrelGroup, 0, 0, 5.77, p);

  e.muzzle.position.set(0, 0, 5.77);
  barrelGroup.add(e.muzzle);
}
