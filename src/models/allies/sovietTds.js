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
import { addSovietRedStar, createSovietArmorScheme } from './shared.js';
import { buildPlushSovietLynx } from './sovietCritters.js';

// ============================================================================
// SHARED SOVIET 4BO OLIVE PALETTE & CASEMATE DETAIL HELPERS
// TRUE 1:1 KV-2 SCALE (KV-2 benchmark: L = 4.85 u, W = 3.55 u, trackTopY = 1.01 u,
//                      hull deck = 1.48 u, total H = 3.26 u)
// ============================================================================

function makeSovietPalette(e, scheme = 'standard_4bo') {
  const armor = createSovietArmorScheme(e, scheme, { roughness: 0.72, metalness: 0.18 });
  return {
    olive: armor.oliveMain,
    darkOlive: armor.oliveDark,
    castOlive: armor.oliveLight,
    fenderColor: armor.fenderColor,
    wheelColor: armor.wheelColor,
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
 * Builds a rounded-rectangle (stadium/pill-corner) 2D THREE.Shape centered at (0, 0)
 * with total width `w`, total height `h`, and corner radius `r`.
 */
function createRoundedRectShape(w, h, r) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cr = Math.min(r, hw * 0.95, hh * 0.95);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
}

/**
 * Authentic sculpted cast-armor ML-20S gun mantlet for SU-152 (verified vs Kubinka Tank Museum
 * & Parola Tank Museum side/3/4 close-ups — NOT a circular dome/telescope!):
 *   1) Heavy bolted outer fixed cast trunnion collar seated deep into sloped front plate
 *   2) Dark recessed pivot seam groove separating outer collar from movable mantlet shield
 *   3) Tall vertical rounded-rectangular cast "pig's snout" shield (deeper below barrel!)
 *   4) Protruding rounded-corner armored lower recuperator chin block with bolted front cover
 *   5) Compact cast barrel-root boss cleanly hugging the 152.4 mm barrel exit above the chin
 */
function addML20SCastMantlet(parent, x, y, zBase, p, scale = 1.0) {
  const g = new THREE.Group();
  g.position.set(x, y, zBase);
  if (scale !== 1.0) g.scale.setScalar(scale);

  // 1) MASSIVE fixed outer bolted cast trunnion collar spanning ~92% of SU-152 front plate height!
  //    (0.80 + 2*0.055 = 0.91 u wide; 0.74 + 2*0.055 = 0.85 u tall -> sits cleanly inside 0.93 u casemate!)
  const outerCollarGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(0.8, 0.74, 0.26), {
    depth: 0.56,
    bevelEnabled: true,
    bevelThickness: 0.065,
    bevelSize: 0.055,
    bevelSegments: 4,
    curveSegments: 14,
  });
  outerCollarGeo.translate(0, -0.025, -0.34); // Deep rear anchor -> zero top/bottom gap on 29° slope!
  const outerCollar = new THREE.Mesh(outerCollarGeo, p.darkOlive);
  outerCollar.castShadow = true;
  outerCollar.receiveShadow = true;
  g.add(outerCollar);

  // Heavy perimeter mounting bolts along both vertical flanks of the fixed cast collar (Kubinka!)
  for (const sx of [-1, 1]) {
    for (const by of [-0.28, -0.1, 0.08, 0.24]) {
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.058, 6), p.steel);
      bolt.rotation.x = Math.PI / 2;
      bolt.position.set(sx * 0.375, by, 0.245);
      g.add(bolt);
    }
  }

  // 2) Crisp recessed pivot-seam shadow collar separating fixed outer collar & movable cast shield (Parola side!)
  const seamGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(0.68, 0.66, 0.22), {
    depth: 0.11,
    bevelEnabled: false,
    curveSegments: 14,
  });
  seamGeo.translate(0, -0.035, 0.2);
  const seamCollar = new THREE.Mesh(seamGeo, p.darkRecess);
  g.add(seamCollar);

  // 3) Massive tall vertical rounded-rectangular movable cast "pig's snout" shield (bulkier below barrel!)
  const shieldGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(0.58, 0.62, 0.19), {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.075,
    bevelSize: 0.052,
    bevelSegments: 4,
    curveSegments: 14,
  });
  shieldGeo.translate(0, -0.045, 0.24);
  const mainShield = new THREE.Mesh(shieldGeo, p.castOlive);
  mainShield.castShadow = true;
  mainShield.receiveShadow = true;
  g.add(mainShield);

  // Broad sloped cast upper brow rolling smoothly over the 152.4 mm barrel root (Parola side close-up!)
  const upperBrow = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.28, 0.34, 16), p.castOlive);
  upperBrow.rotation.x = Math.PI / 2;
  upperBrow.scale.set(1.12, 0.9, 1.0);
  upperBrow.position.set(0, 0.05, 0.44);
  upperBrow.castShadow = true;
  g.add(upperBrow);

  // 4) Iconic massive protruding lower armored recuperator "chin" block extending boldly forward!
  const chinGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(0.48, 0.28, 0.095), {
    depth: 0.32,
    bevelEnabled: true,
    bevelThickness: 0.058,
    bevelSize: 0.044,
    bevelSegments: 4,
    curveSegments: 12,
  });
  chinGeo.translate(0, -0.2, 0.43);
  const chinBlock = new THREE.Mesh(chinGeo, p.castOlive);
  chinBlock.castShadow = true;
  chinBlock.receiveShadow = true;
  g.add(chinBlock);

  // Iconic bolted rectangular front inspection cover plate on the recuperator chin face (Kubinka & Net-Maquettes!)
  const chinCover = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.155, 0.04), p.darkOlive);
  chinCover.position.set(0, -0.2, 0.805);
  g.add(chinCover);

  for (const bx of [-0.13, 0, 0.13]) {
    for (const by of [-0.25, -0.15]) {
      const cb = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.036, 6), p.steel);
      cb.rotation.x = Math.PI / 2;
      cb.position.set(bx, by, 0.826);
      g.add(cb);
    }
  }

  // 5) Compact cast barrel-exit lip boss hugging the 152.4 mm barrel directly above the recuperator chin
  const exitBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.22, 0.18, 16), p.darkOlive);
  exitBoss.rotation.x = Math.PI / 2;
  exitBoss.position.set(0, 0, 0.64);
  exitBoss.castShadow = true;
  g.add(exitBoss);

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
 * Authentic sculpted cast-armor Object 247 / ISU-152-2 BL-10 gun mantlet
 * (verified vs Dragon 1/35 ISU-152-2 BL-10, Net-Maquettes ISU-152 front walkaround,
 * & Parola Tank Museum side mantlet close-up):
 *   1) Heavy bolted fixed outer cast trunnion collar seated deeply into 30°-sloped front plate
 *   2) Recessed pivot-seam shadow groove separating fixed collar from movable shield
 *   3) Tall chunky vertical rounded-rectangular cast movable armor shield
 *   4) Heavy lower armored recuperator chin block with 6-bolt front inspection cover
 *   5) Compact heavy cast armored BL-10 barrel-root cradle sleeve above the chin
 */
function addBL10CastMantlet(parent, x, y, zBase, p) {
  const g = new THREE.Group();
  g.position.set(x, y, zBase);

  // 1) MASSIVE fixed outer bolted cast trunnion collar spanning ~93% of ISU-152 front plate height!
  //    Measured directly from 1350x1020 ISU-152 Blueprint & Tamiya 1/35 overhead:
  //    0.85 + 2*0.055 = 0.96 u wide (~56% of front roof width!), 0.82 + 2*0.055 = 0.93 u tall!
  const outerCollarGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(0.85, 0.82, 0.24), {
    depth: 0.62,
    bevelEnabled: true,
    bevelThickness: 0.065,
    bevelSize: 0.055,
    bevelSegments: 4,
    curveSegments: 14,
  });
  outerCollarGeo.translate(0, -0.025, -0.4); // Deep rear anchor -> zero top/bottom gap on 30° slope!
  const outerCollar = new THREE.Mesh(outerCollarGeo, p.darkOlive);
  outerCollar.castShadow = true;
  outerCollar.receiveShadow = true;
  g.add(outerCollar);

  // Heavy perimeter mounting bolts along both vertical flanks of the fixed cast collar
  for (const sx of [-1, 1]) {
    for (const by of [-0.31, -0.11, 0.09, 0.27]) {
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.058, 6), p.steel);
      bolt.rotation.x = Math.PI / 2;
      bolt.position.set(sx * 0.4, by, 0.245);
      g.add(bolt);
    }
  }

  // 2) Crisp recessed pivot-seam shadow collar separating fixed housing & movable cast shield
  const seamGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(0.72, 0.72, 0.2), {
    depth: 0.11,
    bevelEnabled: false,
    curveSegments: 14,
  });
  seamGeo.translate(0, -0.035, 0.2);
  const seamCollar = new THREE.Mesh(seamGeo, p.darkRecess);
  g.add(seamCollar);

  // 3) Massive tall chunky vertical rounded-rectangular Object 247 movable cast armor shield!
  const shieldGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(0.62, 0.68, 0.17), {
    depth: 0.36,
    bevelEnabled: true,
    bevelThickness: 0.075,
    bevelSize: 0.052,
    bevelSegments: 4,
    curveSegments: 14,
  });
  shieldGeo.translate(0, -0.04, 0.24);
  const mainShield = new THREE.Mesh(shieldGeo, p.castOlive);
  mainShield.castShadow = true;
  mainShield.receiveShadow = true;
  g.add(mainShield);

  // Broad rolled cast upper brow fairing smoothly into the BL-10 barrel cradle
  const upperBrow = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.28, 0.36, 16), p.castOlive);
  upperBrow.rotation.x = Math.PI / 2;
  upperBrow.scale.set(1.12, 0.88, 1.0);
  upperBrow.position.set(0, 0.055, 0.46);
  upperBrow.castShadow = true;
  g.add(upperBrow);

  // 4) Iconic massive protruding lower armored recuperator chin block reaching past the front nose tip!
  const chinGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(0.5, 0.3, 0.09), {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.058,
    bevelSize: 0.044,
    bevelSegments: 4,
    curveSegments: 12,
  });
  chinGeo.translate(0, -0.21, 0.45);
  const chinBlock = new THREE.Mesh(chinGeo, p.castOlive);
  chinBlock.castShadow = true;
  chinBlock.receiveShadow = true;
  g.add(chinBlock);

  // Iconic bolted rectangular front inspection cover plate on the recuperator chin face (Net-Maquettes!)
  const chinCover = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.16, 0.04), p.darkOlive);
  chinCover.position.set(0, -0.21, 0.845);
  g.add(chinCover);

  for (const bx of [-0.135, 0, 0.135]) {
    for (const by of [-0.26, -0.16]) {
      const cb = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.036, 6), p.steel);
      cb.rotation.x = Math.PI / 2;
      cb.position.set(bx, by, 0.866);
      g.add(cb);
    }
  }

  // 5) Compact heavy cast armored BL-10 barrel-root boss (smooth monoblock barrel exits directly — no stepped collar!)
  const rootBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.21, 0.2, 16), p.darkOlive);
  rootBoss.rotation.x = Math.PI / 2;
  rootBoss.position.set(0, 0, 0.65);
  rootBoss.castShadow = true;
  g.add(rootBoss);

  parent.add(g);
  return g;
}

/**
 * Authentic experimental 152.4 mm BL-10 cylindrical "canister" muzzle brake (Object 247 / ISU-152-2)
 * Verified directly vs wartime proving-ground photos of ISU-152-2 & Dragon 6796 CAD breakdown:
 *   - Distinct cylindrical rear mounting collar stepping up from the smooth monoblock barrel tip
 *   - Flared rear shoulder leading into a thick cylindrical body (`r = 0.168`)
 *   - ONE large single-chamber dark recessed side blast cutout per side in the rear-middle section
 *   - Massive unbroken smooth solid cylindrical front canister drum (~40% of brake length!)
 *   - Crisp raised circumferential front muzzle rim band + deep dark 152.4 mm hollow bore at `zTip`
 */
function addBL10MuzzleBrake(parent, x, y, zTip, p) {
  const brakeLen = 0.68;
  const g = new THREE.Group();
  g.position.set(x, y, zTip - brakeLen * 0.5);

  // 1) Rear cylindrical mounting sleeve/neck stepping up from the smooth 152.4 mm BL-10 barrel (r = 0.098)
  const rearNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.118, 0.15, 18), p.darkOlive);
  rearNeck.rotation.x = Math.PI / 2;
  rearNeck.position.z = -brakeLen * 0.5 + 0.075; // -0.34..-0.19
  rearNeck.castShadow = true;
  g.add(rearNeck);

  // 2) Flared rear shoulder transition up to full cylindrical brake canister diameter (r = 0.168)
  const rearShoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.128, 0.06, 20), p.darkOlive);
  rearShoulder.rotation.x = Math.PI / 2;
  rearShoulder.position.z = -0.16; // -0.19..-0.13
  rearShoulder.castShadow = true;
  g.add(rearShoulder);

  // 3) Rear-middle SINGLE-CHAMBER open-sided blast cutout section (z = -0.13..+0.06)
  //    Inner recessed dark core + thick top & bottom curved cylindrical roof/floor walls framing
  //    ONE large elongated arched side blast window per side (matches wartime photos & Dragon 6796 CAD!)
  const portCore = new THREE.Mesh(new THREE.CylinderGeometry(0.124, 0.124, 0.2, 16), p.darkRecess);
  portCore.rotation.x = Math.PI / 2;
  portCore.position.z = -0.035;
  g.add(portCore);

  // Crisp dark recessed single-chamber side blast window spanning left & right flanks
  const sidePort = new THREE.Mesh(new THREE.BoxGeometry(0.326, 0.168, 0.176), p.darkRecess);
  sidePort.position.z = -0.035;
  g.add(sidePort);

  // Top & bottom curved cylindrical sleeve arches spanning cleanly across the single blast cutout
  for (const sy of [-1, 1]) {
    const arch = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.092, 0.2), p.olive);
    arch.position.set(0, sy * 0.122, -0.035);
    arch.castShadow = true;
    g.add(arch);
  }

  // 4) Iconic massive UNBROKEN SMOOTH SOLID CYLINDRICAL FRONT CANISTER DRUM (z = +0.06..+0.295!)
  const frontDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.168, 0.24, 22), p.olive);
  frontDrum.rotation.x = Math.PI / 2;
  frontDrum.position.z = 0.175;
  frontDrum.castShadow = true;
  g.add(frontDrum);

  // 5) Crisp raised circumferential muzzle rim band + chamfered muzzle crown & deep hollow 152.4 mm bore at zTip!
  const frontBand = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.038, 22), p.darkOlive);
  frontBand.rotation.x = Math.PI / 2;
  frontBand.position.z = 0.298;
  frontBand.castShadow = true;
  g.add(frontBand);

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.174, 0.026, 22), p.darkOlive);
  crown.rotation.x = Math.PI / 2;
  crown.position.z = brakeLen * 0.5 - 0.013;
  crown.castShadow = true;
  g.add(crown);

  addHollowMuzzleBore(g, 0, 0, brakeLen * 0.5, 0.106, p.boreMat);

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
  // Winter 1943-44 Ukraine/Dnieper chalk & slaked-lime winter whitewash over 4BO
  const p = makeSovietPalette(e, 'winter_wash');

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
    fenderColor: p.fenderColor,
    wheelColor: p.wheelColor,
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
// 2. SU-152 "ZVEROBOY" (ChKZ 1943) — KV-1S CHASSIS, STEPPED FRONT HULL SHELF,
//    6-SIDED TAPERED-FRONT OVERHANGING CASEMATE, AUTHENTIC KV-1S TWIN-HATCH
//    REAR ENGINE DECK & CURVED OVERHANG, 152.4 mm ML-20S L/29
//    Verified vs 4-view blueprints (the-blueprints.com, drawingdatabase.com),
//    Kubinka Museum dead-on front, IL-2 Sturmovik ChKZ 1943 side & top plans,
//    MakerWorld & Hauler 1/35 high 3/4 rear close-ups:
//    TRUE 1:1 KV-2 SCALE: L = 4.82 u (z = -2.41..+2.41), W = 3.42 u,
//    Squat Casemate Roof H = 2.08 u (< KV-1 2.28 u & IS-2 2.34 u, real 2.45 m!),
//    Casemate base length = 2.36 u (49% of hull!), Muzzle world z = +4.12 (+1.71 u overhang)
// ============================================================================
export function buildSu152Model(e) {
  e.isCasemate = true;
  // Aug 1943 Kursk sector dusty combat 4BO olive green (Bundesarchiv archival photo verified)
  const p = makeSovietPalette(e, 'field_4bo_dusty');

  e.turret.position.set(0, 0, 0);
  e.root.add(e.turret);

  // 1) KV-1S suspension: 6 road wheels + 3 return rollers, rear drive sprocket
  //    Outer fender width = 2 * (1.40 + 0.54 * 0.57) = 3.416 u (real 3.25 m vs KV-1 3.32 m!)
  addDetailedTrackRun(e, {
    trackX: 1.4,
    trackW: 0.54,
    length: 4.66,
    trackTopY: 0.98,
    wheelCount: 6,
    wheelR: 0.3,
    returnRollers: 3,
    rearDrive: true,
    fenderColor: p.fenderColor,
    wheelColor: p.wheelColor,
  });

  // 2) KV-1S Hull with UNMISTAKABLE STEPPED FRONT SHELF (z = +1.68..+2.32) &
  //    SMOOTH CURVED KV-1S REAR ROLL-DOWN OVERHANG (z = -1.68..-2.40)
  //    Inner tub width = 2.28 u (±1.14 u flush against inner tracks at ±1.13 u -> zero gap!)
  const hullProfile = [
    [-2.14, 0.38],
    [2.02, 0.38],
    [2.41, 0.84], // Short crisp lower KV-1S nose prow
    [2.32, 1.06], // Front brow ridge
    [1.64, 1.2], // Exposed gently-sloped stepped KV-1S front hull shelf ahead of casemate!
    [1.56, 1.28],
    [-1.68, 1.28], // Flat KV-1S engine & transmission deck
    [-2.04, 1.23], // Smooth rounded KV-1S rear upper overhang transition
    [-2.28, 1.04],
    [-2.4, 0.8],
  ];
  const hull = new THREE.Mesh(createSideExtrudeGeo(hullProfile, 2.28), p.olive);
  hull.castShadow = true;
  hull.receiveShadow = true;
  e.root.add(hull);

  // Flush bolted transmission inspection panel on the exposed stepped KV-1S front shelf
  const shelfSlopeRotX = Math.atan2(1.2 - 1.06, 2.32 - 1.64); // ~0.203 rad (~11.6 deg)
  const shelfHatch = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.042, 0.44), p.darkOlive);
  shelfHatch.position.set(0, 1.13, 1.98);
  shelfHatch.rotation.x = shelfSlopeRotX;
  e.root.add(shelfHatch);

  // Wide flat KV-1S side fenders (±1.14 .. ±1.68) with triangular under-fender gusset brackets
  // supporting the overhanging SU-152 casemate sponsons & rear fuel drums!
  const gussetShape = new THREE.Shape();
  gussetShape.moveTo(0, 0);
  gussetShape.lineTo(0.42, 0);
  gussetShape.lineTo(0, -0.26);
  gussetShape.closePath();
  const gussetGeo = new THREE.ExtrudeGeometry(gussetShape, { depth: 0.044, bevelEnabled: false });
  gussetGeo.translate(0, 0, -0.022);

  for (const side of [-1, 1]) {
    const wideShelf = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.065, 4.56), p.darkOlive);
    wideShelf.position.set(side * 1.41, 1.12, 0);
    wideShelf.castShadow = true;
    wideShelf.receiveShadow = true;
    e.root.add(wideShelf);

    // 6 triangular KV-1S sheet-steel gusset brackets underneath each wide fender
    for (let k = 0; k < 6; k++) {
      const gz = -1.86 + k * 0.74;
      const gMesh = new THREE.Mesh(gussetGeo, p.darkOlive);
      gMesh.position.set(side * 1.14, 1.09, gz);
      if (side < 0) gMesh.scale.x = -1;
      e.root.add(gMesh);
    }
  }

  // 3) ICONIC 6-SIDED HEXAGONAL DOUBLE-TRAPEZOID OVERHANGING SU-152 CASEMATE
  //    (y = 1.15 -> 2.08 u, rise = 0.93 u; base length = 2.36 u = 49% of hull!)
  //    Verified vs Bronco 1/35 overhead top-down photo & IL-2 Sturmovik Top Plan:
  //    - Narrow sloped front face (±0.94 -> ±0.75, ~29 deg slope) holding sculpted ML-20S mantlet & driver visor
  //    - Twin dramatic angled front-side cheek plates flaring sharply outward to widest mid-shoulder (±1.56 / ±1.18)
  //    - TRAPEZOIDAL REAR HALF: both rear-side walls & roof taper cleanly INWARD from widest mid-shoulder
  //      (±1.56 base / ±1.18 roof at z = +0.70/+0.48) back to narrower rear bulkhead (±1.22 base / ±0.92 roof, ~78% width!)
  //    - 100% coplanar flat armor walls:
  //        Front cheeks: base dx/dz = -0.62/0.98 = -0.633, roof dx/dz = -0.43/0.68 = -0.632
  //        Rear sides:   base dx/dz = +0.34/1.38 = +0.246, roof dx/dz = +0.26/1.06 = +0.245
  const casBot = [
    [-1.22, -0.68], // 0: rear-right (narrower tapered trapezoidal rear!)
    [1.22, -0.68], // 1: rear-left (narrower tapered trapezoidal rear!)
    [1.56, 0.7], // 2: mid-left WIDEST shoulder bend over outer fender!
    [0.94, 1.68], // 3: front-left narrow prow corner
    [-0.94, 1.68], // 4: front-right narrow prow corner
    [-1.56, 0.7], // 5: mid-right WIDEST shoulder bend over outer fender!
  ];
  const casTop = [
    [-0.92, -0.58], // 0: rear-right roof corner (78% of widest mid-shoulder!)
    [0.92, -0.58], // 1: rear-left roof corner
    [1.18, 0.48], // 2: mid-left WIDEST roof shoulder
    [0.75, 1.16], // 3: front-left roof corner
    [-0.75, 1.16], // 4: front-right roof corner
    [-1.18, 0.48], // 5: mid-right WIDEST roof shoulder
  ];
  const casBaseY = 1.15;
  const casH = 0.93; // Roof at y = 2.08 u (authentic low squat 2.45 m SU-152 silhouette!)
  const casemate = new THREE.Mesh(createLoftedArmorGeo(casBot, casTop, casH), p.olive);
  casemate.position.y = casBaseY;
  casemate.castShadow = true;
  casemate.receiveShadow = true;
  e.root.add(casemate);

  // Subtle welded casemate roof border seam following the exact 6-sided hexagonal roof planform
  for (let i = 0; i < casTop.length; i++) {
    const a = casTop[i];
    const b = casTop[(i + 1) % casTop.length];
    const pA = new THREE.Vector3(a[0] * 0.94, casBaseY + casH + 0.005, a[1] * 0.94);
    const pB = new THREE.Vector3(b[0] * 0.94, casBaseY + casH + 0.005, b[1] * 0.94);
    const dir = new THREE.Vector3().subVectors(pB, pA);
    const seam = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, dir.length(), 5), p.darkOlive);
    seam.position.addVectors(pA, pB).multiplyScalar(0.5);
    seam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    e.root.add(seam);
  }

  // Crisp Soviet Red Stars flush on BOTH tapered sloped rear-side casemate walls (strictly 1 facet!)
  addSlopedSovietStar(e.root, casBot[1], casBot[2], casTop[1], casTop[2], casBaseY, casH, 1, 0.46, 0.0, 0.02);
  addSlopedSovietStar(e.root, casBot[5], casBot[0], casTop[5], casTop[0], casBaseY, casH, -1, 0.46, 0.0, 0.02);

  // 4) Front & rear tow hooks, Vehicle-LEFT (+X) headlamp & horn, flush front driver vision port
  addTowHooks(e.root, 0.86, 0.84, 2.45, p.steel);
  addTowHooks(e.root, 0.86, 0.84, -2.44, p.steel);

  // Single Soviet armored headlamp + compact horn on Vehicle-LEFT (+X) front hull shelf (matches Kubinka!)
  addSovietHeadlamp(e.root, 0.88, 1.31, 1.92, p.darkOlive, p.steel);
  const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.026, 0.09, 8), p.steel);
  horn.rotation.x = Math.PI / 2;
  horn.position.set(0.68, 1.24, 1.96);
  e.root.add(horn);

  // Compact bolted armored driver's vision block flush on Vehicle-LEFT (+X) front casemate plate
  // (Positioned cleanly at x = +0.58 right beside the full-scale cast ML-20S mantlet collar!)
  const frontSlopeRad = Math.atan2(1.68 - 1.16, casH);
  const visorZ = 1.68 - (1.68 - 1.16) * ((1.64 - casBaseY) / casH);
  addSovietDriverVisor(e.root, 0.58, 1.64, visorZ + 0.02, -frontSlopeRad, p.olive, p.darkOlive, p.darkRecess, 0.32, false);

  // Side wall tank-rider grab rails & pistol/vision port plugs computed strictly in each tapered wall's local frame!
  for (const side of [-1, 1]) {
    const rbA = side > 0 ? casBot[1] : casBot[5];
    const rbB = side > 0 ? casBot[2] : casBot[0];
    const rtA = side > 0 ? casTop[1] : casTop[5];
    const rtB = side > 0 ? casTop[2] : casTop[0];
    const rearSideFrame = computeSlopedFaceFrame(rbA, rbB, rtA, rtB, casBaseY, casH, side);

    // Grab rail seated strictly parallel to the tapered rear-side armor wall above the Red Star
    const railMid = rearSideFrame.center
      .clone()
      .addScaledVector(rearSideFrame.vVec, 0.24)
      .addScaledVector(rearSideFrame.normal, 0.068);
    const railLen = 0.86;
    const railBar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, railLen, 8), p.steel);
    railBar.position.copy(railMid);
    railBar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), rearSideFrame.uVec);
    e.root.add(railBar);
    for (const uOff of [-railLen * 0.44, 0, railLen * 0.44]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.088, 0.03), p.steel);
      post.position
        .copy(railMid)
        .addScaledVector(rearSideFrame.uVec, uOff)
        .addScaledVector(rearSideFrame.normal, -0.038);
      post.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), rearSideFrame.normal);
      e.root.add(post);
    }

    // Circular armored pistol/vision port plug flush on tapered rear-side wall forward of the star
    const sidePort = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.048, 10), p.darkOlive);
    sidePort.position
      .copy(rearSideFrame.center)
      .addScaledVector(rearSideFrame.uVec, side * 0.42)
      .addScaledVector(rearSideFrame.normal, 0.012);
    sidePort.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), rearSideFrame.normal);
    e.root.add(sidePort);

    // Pistol/vision port plug flush on angled front-cheek facet
    const cheekFrame = computeSlopedFaceFrame(
      side > 0 ? casBot[2] : casBot[4],
      side > 0 ? casBot[3] : casBot[5],
      side > 0 ? casTop[2] : casTop[4],
      side > 0 ? casTop[3] : casTop[5],
      casBaseY,
      casH,
      side
    );
    const cheekPort = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.048, 10), p.darkOlive);
    cheekPort.position.copy(cheekFrame.center).addScaledVector(cheekFrame.normal, 0.014);
    cheekPort.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), cheekFrame.normal);
    e.root.add(cheekPort);
  }

  // Rear casemate wall horizontal grab rail & twin vision/pistol port plugs (sized for narrower ±0.92 rear wall!)
  const rearSlopeRad = Math.atan2(0.1, casH);
  const rearRailBar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.76, 8), p.steel);
  rearRailBar.rotation.z = Math.PI / 2;
  rearRailBar.position.set(0, 1.86, -0.68);
  e.root.add(rearRailBar);
  for (const rx of [-0.34, 0, 0.34]) {
    const rPost = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.09), p.steel);
    rPost.position.set(rx, 1.86, -0.64);
    e.root.add(rPost);
  }
  for (const px of [-0.5, 0.5]) {
    const rPort = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.06, 0.048, 10), p.darkOlive);
    rPort.rotation.x = Math.PI / 2 + rearSlopeRad;
    rPort.position.set(px, 1.66, -0.645);
    e.root.add(rPort);
  }

  // 5) Authentic 6-sided SU-152 Casemate Roof (y = 2.08 u, verified vs Bronco Top & IL-2 Top Plan):
  //    - Vehicle-RIGHT (-X) rear-mid: OPEN ROUND commander's hatch + Steppe Lynx (scale 0.86)
  //    - Vehicle-LEFT (+X) front-mid: CLOSED ROUND driver/gunner hatch
  //    - Vehicle-LEFT (+X) rear: CLOSED RECTANGULAR loader/ammo hatch
  //    - 3 mushroom roof periscope/ventilator domes + front-left roof whip antenna
  const roofY = casBaseY + casH; // 2.08 u
  addSteppeLynxHatchCommander(e, -0.5, roofY, -0.06, 0.27, p, 0.08, -1);

  // Vehicle-LEFT (+X) closed round driver/gunner hatch with bolt ring & handle
  const frontRoundBase = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.295, 0.055, 18), p.darkOlive);
  frontRoundBase.position.set(0.5, roofY + 0.026, 0.24);
  frontRoundBase.castShadow = true;
  e.root.add(frontRoundBase);
  const frontRoundLid = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.245, 0.036, 18), p.castOlive);
  frontRoundLid.position.set(0.5, roofY + 0.05, 0.24);
  e.root.add(frontRoundLid);
  const frontRoundGrab = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.024, 0.024), p.steel);
  frontRoundGrab.position.set(0.5, roofY + 0.075, 0.24);
  e.root.add(frontRoundGrab);

  // Vehicle-LEFT (+X) rear closed rectangular loader/ammo hatch neatly inside tapered rear roof!
  const rearRectHatch = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.055, 0.34), p.darkOlive);
  rearRectHatch.position.set(0.46, roofY + 0.026, -0.3);
  rearRectHatch.castShadow = true;
  e.root.add(rearRectHatch);
  const rearRectInner = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.032, 0.26), p.castOlive);
  rearRectInner.position.set(0.46, roofY + 0.048, -0.3);
  e.root.add(rearRectInner);

  // 3 roof periscope/ventilator domes (rear-center, front-right commander sight, front-left panoramic sight)
  addRoofPeriscopeDome(e.root, -0.5, roofY, 0.54, p.darkOlive, p.darkRecess, 0.12);
  addRoofPeriscopeDome(e.root, 0.4, roofY, 0.78, p.darkOlive, p.darkRecess, 0.115);
  const rearVent = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.075, 14), p.darkOlive);
  rearVent.position.set(0.0, roofY + 0.038, -0.36);
  rearVent.castShadow = true;
  e.root.add(rearVent);

  // Radio whip antenna on front-left roof shoulder (matches IL-2 side & top views!)
  addWhipAntenna(e.root, 0.9, roofY, 0.42, 1.9);

  // 6) AUTHENTIC KV-1S REAR ENGINE & TRANSMISSION DECK (z = -0.68..-2.40)
  //    Verified vs MakerWorld 1/35 rear, Hauler 1/35 rear, IL-2 Top Plan & 4-View Blueprint:
  //    - Forward bay (z = -1.04): central bolted rectangular engine hatch + flanking narrow
  //      longitudinal louvered radiator intake grilles + twin DECK-MOUNTED armored exhausts!
  //    - Transverse bolted bulkhead strip + narrow air-exhaust slot (z = -1.38)
  //    - Rear transmission deck (z = -1.72): EXACTLY TWO LARGE ROUND BOLTED HATCHES SIDE-BY-SIDE!
  //    - Twin tandem external cylindrical fuel drums per side on the exposed wide rear fenders!
  const deckY = 1.28;

  // Forward engine bay: central raised bolted rectangular engine access hatch
  const engHatchFrame = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.54), p.darkOlive);
  engHatchFrame.position.set(0, deckY + 0.02, -1.04);
  engHatchFrame.castShadow = true;
  e.root.add(engHatchFrame);

  const engHatchLid = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.044, 0.44), p.olive);
  engHatchLid.position.set(0, deckY + 0.038, -1.04);
  engHatchLid.castShadow = true;
  e.root.add(engHatchLid);

  for (const bx of [-0.24, 0, 0.24]) {
    for (const bz of [-0.85, -1.23]) {
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.02, 6), p.darkOlive);
      bolt.position.set(bx, deckY + 0.066, bz);
      e.root.add(bolt);
    }
  }

  // Flanking left & right narrow rectangular radiator air-intake louver grilles (x = ±0.66, z = -1.04)
  for (const side of [-1, 1]) {
    const grFrame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.048, 0.56), p.darkOlive);
    grFrame.position.set(side * 0.66, deckY + 0.02, -1.04);
    e.root.add(grFrame);

    const grWell = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.48), p.darkRecess);
    grWell.position.set(side * 0.66, deckY + 0.032, -1.04);
    e.root.add(grWell);

    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.044, 0.48), p.olive);
    spine.position.set(side * 0.66, deckY + 0.036, -1.04);
    e.root.add(spine);

    for (let s = 0; s < 6; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.024), p.darkOlive);
      slat.position.set(side * 0.66, deckY + 0.052, -0.84 - s * 0.08);
      e.root.add(slat);
    }
  }

  // Twin KV-1S deck-mounted exhaust manifolds & pipes terminating cleanly ON TOP of the engine deck!
  for (const side of [-1, 1]) {
    const exMount = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.1, 0.18), p.darkOlive);
    exMount.position.set(side * 0.96, deckY + 0.048, -0.84);
    exMount.castShadow = true;
    e.root.add(exMount);

    const exPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.064, 0.44, 10), p.exhaust);
    exPipe.rotation.x = Math.PI / 2;
    exPipe.position.set(side * 0.96, deckY + 0.062, -1.1);
    exPipe.castShadow = true;
    e.root.add(exPipe);

    const exCap = new THREE.Mesh(new THREE.CircleGeometry(0.042, 8), p.darkRecess);
    exCap.rotation.y = Math.PI;
    exCap.position.set(side * 0.96, deckY + 0.062, -1.322);
    e.root.add(exCap);
  }

  // Transverse bolted bulkhead seam strip + narrow slotted cooling air-exhaust bar (z = -1.38)
  const bulkheadStrip = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.034, 0.07), p.darkOlive);
  bulkheadStrip.position.set(0, deckY + 0.014, -1.38);
  e.root.add(bulkheadStrip);

  const airOutlet = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.03, 0.042), p.darkRecess);
  airOutlet.position.set(0, deckY + 0.024, -1.38);
  e.root.add(airOutlet);

  // Rear transmission deck: EXACTLY TWO LARGE ROUND BOLTED HATCHES SIDE-BY-SIDE (x = ±0.46, z = -1.72)!
  for (const side of [-1, 1]) {
    const hx = side * 0.46;
    const hz = -1.72;
    const hatchBase = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.33, 0.05, 22), p.darkOlive);
    hatchBase.position.set(hx, deckY + 0.018, hz);
    hatchBase.castShadow = true;
    e.root.add(hatchBase);

    const hatchLid = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.27, 0.036, 22), p.olive);
    hatchLid.position.set(hx, deckY + 0.04, hz);
    hatchLid.castShadow = true;
    e.root.add(hatchLid);

    for (let b = 0; b < 8; b++) {
      const a = (b / 8) * Math.PI * 2;
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.022, 6), p.steel);
      bolt.position.set(hx + Math.cos(a) * 0.28, deckY + 0.05, hz + Math.sin(a) * 0.28);
      e.root.add(bolt);
    }

    const grab = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.024, 0.026), p.steel);
    grab.position.set(hx, deckY + 0.066, hz);
    e.root.add(grab);
  }

  // Twin bolted rear lifting eyes ahead of the smooth curved KV-1S rear roll-down overhang
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.016, 6, 10), p.steel);
    eye.position.set(side * 0.9, deckY - 0.01, -1.96);
    e.root.add(eye);
  }

  // 2 external cylindrical fuel drums in tandem per side on the wide rear KV-1S fenders behind casemate!
  for (const side of [-1, 1]) {
    addSovietExternalFuelDrum(e.root, side * 1.42, 1.34, -1.08, 0.18, 0.64, p.castOlive, p.steel, side);
    addSovietExternalFuelDrum(e.root, side * 1.42, 1.34, -1.8, 0.18, 0.64, p.castOlive, p.steel, side);
  }

  // 7) Gun: Stout heavy 152.4 mm ML-20S L/29 offset slightly Vehicle-RIGHT (x = -0.18, y = 1.65)
  const gunX = -0.18;
  const gunY = 1.65;

  // Massive full-blueprint-scale sculpted cast ML-20S "pig's snout" mantlet + protruding lower chin!
  addML20SCastMantlet(e.root, gunX, gunY, 1.42, p, 1.0);

  // Recoiling 152.4 mm ML-20S barrel & 4BO-olive multi-slotted muzzle brake inside e.barrelGroup along +Z
  const barrelGroup = new THREE.Group();
  barrelGroup.position.set(gunX, gunY, 0);
  e.root.add(barrelGroup);
  e.barrelGroup = barrelGroup;

  // Deeply embedded rear barrel shank (stays seated in mantlet even at max -0.85 u howitzer recoil!)
  const barrelShank = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.156, 1.64, 16), p.steel);
  barrelShank.rotation.x = Math.PI / 2;
  barrelShank.position.z = 1.82;
  barrelShank.castShadow = true;
  barrelGroup.add(barrelShank);

  // Thick heavy 152.4 mm ML-20S barrel tube emerging from the cast collar
  const barrelMain = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.138, 1.18, 16), p.steel);
  barrelMain.rotation.x = Math.PI / 2;
  barrelMain.position.z = 3.12;
  barrelMain.castShadow = true;
  barrelGroup.add(barrelMain);

  // Massive 4BO-olive multi-slotted ML-20S muzzle brake terminating at world z = +4.12 (+1.71 u past nose +2.41!)
  addML20SMuzzleBrake(barrelGroup, 0, 0, 4.12, p);

  e.muzzle.position.set(0, 0, 4.12);
  barrelGroup.add(e.muzzle);
}

// ============================================================================
// 3. ISU-152 (152mm BL-10 · Object 247, 1944) — IS-2 CHASSIS,
//    AUTHENTIC LOW-SLUNG BROAD STEEP-SIDED CASEMATE (NO FRONT STEP!),
//    VERIFIED IS-2 REAR ENGINE DECK & 46° HORSESHOE REAR TRANSOM,
//    ROOF 12.7 mm DShK AA MG & 152.4 mm BL-10 L/48.5 LONG ANTI-TANK CANNON
//    Verified vs 4-view blueprint (the-blueprints.com), Net-Maquettes museum
//    walkaround, Object 247 side profile, Dragon 1/35 BL-10, Zvezda 1/35 top,
//    MinionVault 1/35 3/4 rear, & Parola mantlet side close-up:
//    TRUE 1:1 KV-2/IS-2 SCALE: L = 4.84 u (z = -2.42..+2.42), W = 3.29 u,
//    Roof H = 2.15 u (real 2.48 m: > SU-152 2.08 u, < IS-2 2.32 u!),
//    Casemate base = 2.80 u (57.9% of hull!), Muzzle world z = +5.60 (+3.18 u overhang!)
// ============================================================================
export function buildIsu152Model(e) {
  e.isCasemate = true;
  // April 1945 Battle of Berlin deep 4BO green + white air-recognition roof bar
  const p = makeSovietPalette(e, 'berlin_guards');

  e.turret.position.set(0, 0, 0);
  e.root.add(e.turret);

  // 1) IS-2 suspension synced 1:1 with buildIs2Model: 6 road wheels + 3 return rollers, rear drive sprocket
  //    Inner track wall = ±1.09, outer fender width = 2 * (1.35 + 0.52 * 0.57) = 3.293 u (~3.30 u!)
  addDetailedTrackRun(e, {
    trackX: 1.35,
    trackW: 0.52,
    length: 4.68,
    trackTopY: 0.98,
    wheelCount: 6,
    wheelR: 0.3,
    returnRollers: 3,
    rearDrive: true,
    fenderColor: p.fenderColor,
    wheelColor: p.wheelColor,
  });

  // 2) Watertight lower IS-2 hull tub (y = 0.36..0.88, synced 1:1 with buildIs2Model — ZERO side gap!)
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
  const lowerHull = new THREE.Mesh(lowerHullGeo, p.darkOlive);
  lowerHull.position.y = 0.36;
  lowerHull.castShadow = true;
  lowerHull.receiveShadow = true;
  e.root.add(lowerHull);

  // 3) IS-2 Upper Rear Engine Deck & ~46° Sloped Rear Armor Plate (y = 0.88 -> 1.40, synced 1:1 with IS-2!)
  const rearUpperGeo = createLoftedArmorGeo(
    [
      [-1.12, -2.44], // 0: Rear-Right lower crease
      [1.12, -2.44], // 1: Rear-Left lower crease
      [1.14, -1.96], // 2: Rear-Left flank corner
      [1.14, 0.2], // 3: Deep inside casemate
      [-1.14, 0.2], // 4: Deep inside casemate
      [-1.14, -1.96], // 5: Rear-Right flank corner
    ],
    [
      [-1.02, -1.94], // 0: Rear-Right deck edge (exact 46° IS-2 rear slope!)
      [1.02, -1.94], // 1: Rear-Left deck edge
      [1.08, -1.78], // 2: Rear-Left deck shoulder
      [1.08, 0.2], // 3: Deep inside casemate
      [-1.08, 0.2], // 4: Deep inside casemate
      [-1.08, -1.78], // 5: Rear-Right deck shoulder
    ],
    0.52
  );
  const rearUpper = new THREE.Mesh(rearUpperGeo, p.olive);
  rearUpper.position.y = 0.88;
  rearUpper.castShadow = true;
  rearUpper.receiveShadow = true;
  e.root.add(rearUpper);

  // Forward IS-2 nose brow bridging lower nose (y = 0.88, z = +2.42) seamlessly into casemate front crease (y = 1.14, z = +2.20)
  const frontNoseGeo = createLoftedArmorGeo(
    [
      [-1.14, 0.1],
      [1.14, 0.1],
      [1.14, 1.98],
      [0.94, 2.42],
      [-0.94, 2.42],
      [-1.14, 1.98],
    ],
    [
      [-1.14, 0.1],
      [1.14, 0.1],
      [1.14, 2.18],
      [1.04, 2.22],
      [-1.04, 2.22],
      [-1.14, 2.18],
    ],
    0.26
  );
  const frontNose = new THREE.Mesh(frontNoseGeo, p.olive);
  frontNose.position.y = 0.88;
  frontNose.castShadow = true;
  frontNose.receiveShadow = true;
  e.root.add(frontNose);

  // Full-width IS-2 side fenders, curved front mudguards & rear flaps sealing tracks seamlessly (ZERO side gap!)
  const gussetShape = new THREE.Shape();
  gussetShape.moveTo(0, 0);
  gussetShape.lineTo(0.38, 0);
  gussetShape.lineTo(0, -0.22);
  gussetShape.closePath();
  const gussetGeo = new THREE.ExtrudeGeometry(gussetShape, { depth: 0.04, bevelEnabled: false });
  gussetGeo.translate(0, 0, -0.02);

  for (const side of [-1, 1]) {
    const fenderShelf = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.068, 4.34), p.darkOlive);
    fenderShelf.position.set(side * 1.36, 1.106, -0.02);
    fenderShelf.castShadow = true;
    fenderShelf.receiveShadow = true;
    e.root.add(fenderShelf);

    const frontMudguard = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.055, 0.44), p.darkOlive);
    frontMudguard.position.set(side * 1.35, 1.02, 2.22);
    frontMudguard.rotation.x = 0.32;
    frontMudguard.castShadow = true;
    e.root.add(frontMudguard);

    const innerApron = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.46), p.darkOlive);
    innerApron.position.set(side * 1.06, 0.96, 2.1);
    innerApron.rotation.y = side * -0.38;
    e.root.add(innerApron);

    const rearFlap = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.055, 0.34), p.darkOlive);
    rearFlap.position.set(side * 1.35, 1.0, -2.32);
    rearFlap.rotation.x = -0.42;
    e.root.add(rearFlap);

    for (let k = 0; k < 5; k++) {
      const gz = -1.78 + k * 0.88;
      const gMesh = new THREE.Mesh(gussetGeo, p.darkOlive);
      gMesh.position.set(side * 1.12, 1.075, gz);
      if (side < 0) gMesh.scale.x = -1;
      e.root.add(gMesh);
    }
  }

  // 4) AUTHENTIC 6-SIDED HEXAGONAL ISU-152 CASEMATE (y = 1.14 -> 2.15 u, casH = 1.01 u!)
  //    Verified directly against 1350x1020 DrawingDatabase ISU-152 Blueprint, The-Blueprints 25674,
  //    & Tamiya 1/35 straight-down overhead photo:
  //    - Narrow sloped 30° front face (±1.00 base / ±0.86 roof) rising directly from IS-2 nose crease (NO step!)
  //    - Twin distinct angled front-side cheek plates flaring outward to widest shoulders over outer fenders (±1.50 / ±1.24)
  //    - Broad, subtly tapered aft half (±1.50 -> ±1.34 base, ±1.24 -> ±1.12 roof, ~4.8° gentle taper —
  //      clearly hexagonal from top while noticeably fuller/more rectangular-ish in the aft half than SU-152!)
  //    - 100% mathematically coplanar flat armor faces:
  //        Front cheeks: base dx/dz = -0.50/0.86 = -0.581, roof dx/dz = -0.38/0.65 = -0.585
  //        Aft sides:    base dx/dz = +0.16/1.90 = +0.0842, roof dx/dz = +0.12/1.42 = +0.0845
  const casBot = [
    [-1.34, -0.6], // 0: rear-right (subtly narrower aft rear wall)
    [1.34, -0.6], // 1: rear-left
    [1.5, 1.3], // 2: mid-front-left WIDEST shoulder over outer fender!
    [1.0, 2.16], // 3: front-left prow corner at IS-2 nose crease!
    [-1.0, 2.16], // 4: front-right prow corner at IS-2 nose crease!
    [-1.5, 1.3], // 5: mid-front-right WIDEST shoulder over outer fender!
  ];
  const casTop = [
    [-1.12, -0.5], // 0: rear-right roof corner
    [1.12, -0.5], // 1: rear-left roof corner
    [1.24, 0.92], // 2: mid-front-left WIDEST roof shoulder
    [0.86, 1.57], // 3: front-left roof corner (dz = 0.59, dy = 1.01 -> exact 30.3° front slope!)
    [-0.86, 1.57], // 4: front-right roof corner
    [-1.24, 0.92], // 5: mid-front-right WIDEST roof shoulder
  ];
  const casBaseY = 1.14;
  const casH = 1.01; // Roof y = 2.15 u (real 2.48 m: slightly taller than SU-152 2.08 u, lower than IS-2 2.32 u!)
  const roofY = casBaseY + casH;
  const casemate = new THREE.Mesh(createLoftedArmorGeo(casBot, casTop, casH), p.olive);
  casemate.position.y = casBaseY;
  casemate.castShadow = true;
  casemate.receiveShadow = true;
  e.root.add(casemate);

  // Subtle welded casemate roof border seam framing the exact 6-sided hexagonal ISU-152 roof plate
  for (let i = 0; i < casTop.length; i++) {
    const a = casTop[i];
    const b = casTop[(i + 1) % casTop.length];
    const pA = new THREE.Vector3(a[0] * 0.95, roofY + 0.005, a[1] * 0.95);
    const pB = new THREE.Vector3(b[0] * 0.95, roofY + 0.005, b[1] * 0.95);
    const dir = new THREE.Vector3().subVectors(pB, pA);
    const seam = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, dir.length(), 5), p.darkOlive);
    seam.position.addVectors(pA, pB).multiplyScalar(0.5);
    seam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    e.root.add(seam);
  }

  // Single-facet flush Soviet Red Stars on BOTH aft casemate side walls (1->2 left, 5->0 right — NEVER crossing cheek bend!)
  addSlopedSovietStar(e.root, casBot[1], casBot[2], casTop[1], casTop[2], casBaseY, casH, 1, 0.5, 0.08, 0.02);
  addSlopedSovietStar(e.root, casBot[5], casBot[0], casTop[5], casTop[0], casBaseY, casH, -1, 0.5, 0.08, 0.02);
  // Berlin April 1945 white aerial-recognition bar across rear casemate roof
  const berlinRoofMat = e._track(makeStyledMaterial(0xeae6da, { roughness: 0.86, metalness: 0.04 }));
  const isuRoofBar = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.018, 0.19), berlinRoofMat);
  isuRoofBar.position.set(0, roofY + 0.012, -0.42);
  e.root.add(isuRoofBar);

  // 5) Front glacis crease beam, heavy IS-2 tow hooks, spare track links on lower nose glacis,
  //    compact coplanar driver's vision block, Vehicle-LEFT (+X) headlamp & horn (Net-Maquettes & Blueprint!)
  const noseSeam = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.068, 0.082), p.darkOlive);
  noseSeam.position.set(0, 1.14, 2.155);
  e.root.add(noseSeam);

  addTowHooks(e.root, 0.72, 0.88, 2.45, p.steel);
  addTowHooks(e.root, 0.84, 0.88, -2.46, p.steel);
  // Spare track links bolted across the lower IS-2 nose glacis right between front tracks (Net-Maquettes!)
  addSpareTrackRow(e.root, 0, 0.62, 2.28, 4, -0.82, 0, 1.04);

  // Compact bolted armored driver's vision block flush on Vehicle-LEFT (+X) sloped front casemate plate
  // Positioned cleanly at x = +0.64 right beside the full-blueprint-scale BL-10 cast mantlet collar!
  const frontSlopeRad = Math.atan2(2.16 - 1.57, casH); // 0.529 rad (~30.3° from vertical)
  const visorY = 1.68;
  const visorZ = 2.16 - (2.16 - 1.57) * ((visorY - casBaseY) / casH); // exact surface z = 1.844
  addSovietDriverVisor(e.root, 0.64, visorY, visorZ + 0.018, -frontSlopeRad, p.olive, p.darkOlive, p.darkRecess, 0.32, false);

  // Vehicle-LEFT (+X) armored headlamp + compact horn mounted cleanly on the front-left cheek ledge (Tamiya & Blueprint!)
  addSovietHeadlamp(e.root, 1.06, 1.38, 1.98, p.darkOlive, p.steel);
  const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.022, 0.09, 8), p.steel);
  horn.rotation.x = Math.PI / 2;
  horn.position.set(0.92, 1.34, 2.02);
  e.root.add(horn);

  // Side wall tank-rider grab rails & pistol/vision port plugs computed strictly in each hexagonal wall's local frame!
  for (const side of [-1, 1]) {
    const sbA = side > 0 ? casBot[1] : casBot[5];
    const sbB = side > 0 ? casBot[2] : casBot[0];
    const stA = side > 0 ? casTop[1] : casTop[5];
    const stB = side > 0 ? casTop[2] : casTop[0];
    const sideFrame = computeSlopedFaceFrame(sbA, sbB, stA, stB, casBaseY, casH, side);

    const railMid = sideFrame.center
      .clone()
      .addScaledVector(sideFrame.vVec, 0.27)
      .addScaledVector(sideFrame.normal, 0.068);
    const railLen = 1.24;
    const railBar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, railLen, 8), p.steel);
    railBar.position.copy(railMid);
    railBar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sideFrame.uVec);
    e.root.add(railBar);

    for (const uOff of [-railLen * 0.44, 0, railLen * 0.44]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.088, 0.03), p.steel);
      post.position
        .copy(railMid)
        .addScaledVector(sideFrame.uVec, uOff)
        .addScaledVector(sideFrame.normal, -0.038);
      post.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sideFrame.normal);
      e.root.add(post);
    }

    // Circular armored pistol/vision port plug flush on aft casemate side wall
    const sidePort = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.048, 10), p.darkOlive);
    sidePort.position
      .copy(sideFrame.center)
      .addScaledVector(sideFrame.uVec, side * 0.56)
      .addScaledVector(sideFrame.normal, 0.012);
    sidePort.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sideFrame.normal);
    e.root.add(sidePort);

    // Pistol/vision port plug flush on angled front cheek facet (matches DrawingDatabase blueprint!)
    const cheekFrame = computeSlopedFaceFrame(
      side > 0 ? casBot[2] : casBot[4],
      side > 0 ? casBot[3] : casBot[5],
      side > 0 ? casTop[2] : casTop[4],
      side > 0 ? casTop[3] : casTop[5],
      casBaseY,
      casH,
      side
    );
    const cheekPort = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.062, 0.048, 10), p.darkOlive);
    cheekPort.position.copy(cheekFrame.center).addScaledVector(cheekFrame.normal, 0.014);
    cheekPort.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), cheekFrame.normal);
    e.root.add(cheekPort);
  }

  // Rear casemate wall horizontal grab rail & twin vision/pistol port plugs (sized for ±1.12 rear roof!)
  const rearCasSlopeRad = Math.atan2(0.1, casH);
  const rearRailBar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.06, 8), p.steel);
  rearRailBar.rotation.z = Math.PI / 2;
  rearRailBar.position.set(0, 1.94, -0.61);
  e.root.add(rearRailBar);
  for (const rx of [-0.46, 0, 0.46]) {
    const rPost = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.09), p.steel);
    rPost.position.set(rx, 1.94, -0.57);
    e.root.add(rPost);
  }
  for (const px of [-0.62, 0.62]) {
    const rPort = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.06, 0.048, 10), p.darkOlive);
    rPort.rotation.x = Math.PI / 2 + rearCasSlopeRad;
    rPort.position.set(px, 1.74, -0.58);
    e.root.add(rPort);
  }

  // 6) AUTHENTIC 3-HATCH ISU-152 ROOF LAYOUT (y = 2.15 u, verified 1:1 vs 1350x1020 DrawingDatabase
  //    Blueprint & Tamiya 1/35 straight-down overhead photo!):
  //    - Front-RIGHT (-X, #5): ROUND commander/AA hatch + pintle ring + 12.7 mm DShK AA MG!
  //    - Front-LEFT (+X, #8): OPEN ROUND gunner/driver hatch + Steppe Lynx commander (scale 0.86)!
  //    - Center-Front (#7): Armored roof dome/ventilator right between the two front round hatches!
  //    - Mid-Roof: Iconic transverse gun-cleaning rods strapped across the roof + bolted plate seam!
  //    - Rear-LEFT (+X, #9): CLOSED RECTANGULAR loader/ammo hatch flush near rear roof edge!
  //    - Rear-RIGHT (-X): CLEAN SMOOTH BOLTED ROOF PLATE (NO 4th hatch!)
  const dshkHatch = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.32, 0.065, 18), p.darkOlive);
  dshkHatch.position.set(-0.52, roofY + 0.032, 0.6);
  dshkHatch.castShadow = true;
  e.root.add(dshkHatch);
  const dshkHatchLid = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.26, 0.034, 18), p.castOlive);
  dshkHatchLid.position.set(-0.52, roofY + 0.062, 0.6);
  e.root.add(dshkHatchLid);
  addDShKHeavyMG(e.root, -0.52, roofY + 0.055, 0.6, p);

  // Front-LEFT (+X, #8): OPEN ROUND hatch + Steppe Lynx (scale 0.86) peeking out facing +Z!
  addSteppeLynxHatchCommander(e, 0.52, roofY, 0.62, 0.28, p, 0.08, -1);

  // Center-Front armored dome/ventilator cover (#7) right between the two front round hatches!
  const centerVent = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.175, 0.078, 14), p.darkOlive);
  centerVent.position.set(0.0, roofY + 0.038, 0.44);
  centerVent.castShadow = true;
  e.root.add(centerVent);

  // Forward-right sight dome (#6) ahead of DShK hatch + forward-left MK-4 periscope dome
  addRoofPeriscopeDome(e.root, -0.56, roofY, 1.06, p.darkOlive, p.darkRecess, 0.11);
  addRoofPeriscopeDome(e.root, 0.52, roofY, 1.1, p.darkOlive, p.darkRecess, 0.11);

  // Iconic transverse gun-cleaning rods strapped across the mid-roof + bolted rear roof seam (Blueprint & Tamiya!)
  const roofSeamBar = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.022, 0.052), p.darkOlive);
  roofSeamBar.position.set(0, roofY + 0.011, 0.12);
  e.root.add(roofSeamBar);
  for (const rz of [0.16, 0.21]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.88, 8), p.steel);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0, roofY + 0.028, rz);
    e.root.add(rod);
  }

  // Rear-LEFT (+X, #9): CLOSED RECTANGULAR loader/ammo hatch right near rear edge (Rear-RIGHT stays clean!)
  const rearLeftHatch = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.056, 0.38), p.darkOlive);
  rearLeftHatch.position.set(0.46, roofY + 0.028, -0.22);
  rearLeftHatch.castShadow = true;
  e.root.add(rearLeftHatch);
  const rearLeftInner = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.032, 0.3), p.castOlive);
  rearLeftInner.position.set(0.46, roofY + 0.05, -0.22);
  e.root.add(rearLeftInner);

  // Radio whip antenna mounted on Vehicle-RIGHT (-X) forward roof shoulder
  addWhipAntenna(e.root, -0.98, roofY, 0.88, 1.95);

  // 7) AUTHENTIC VERIFIED IS-2 REAR ENGINE DECK & ~46° SLOPED REAR ARMOR PLATE
  //    (Matched 1:1 to buildIs2Model + verified vs Zvezda 1/35 top & MinionVault 1/35 3/4 rear!)
  //    - Forward bay behind casemate (z = -0.64..-1.10): central bolted engine cover plate
  //      flanked by twin narrow outer-shoulder air-intake grilles
  //    - Rear bay (z = -1.14..-1.90): ICONIC broad twin side-by-side longitudinal louvered radiator grilles!
  //    - ~46° sloped rear plate (z = -1.94..-2.44): horizontal bolted top seam bar +
  //      ICONIC bolted arch-topped ("horseshoe") transmission inspection hatch + central tow lug!
  const deckY = 1.4;

  // Forward bay central bolted engine access cover plate
  const engCoverFrame = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.044, 0.44), p.darkOlive);
  engCoverFrame.position.set(0, deckY + 0.018, -0.87);
  engCoverFrame.castShadow = true;
  e.root.add(engCoverFrame);

  const engCoverPlate = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.038, 0.36), p.olive);
  engCoverPlate.position.set(0, deckY + 0.034, -0.87);
  e.root.add(engCoverPlate);

  for (const bx of [-0.44, 0, 0.44]) {
    for (const bz of [-0.72, -1.02]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.022, 6), p.darkOlive);
      b.position.set(bx, deckY + 0.056, bz);
      e.root.add(b);
    }
  }

  // Twin narrow outer-shoulder air-intake grilles flanking the forward engine cover
  for (const side of [-1, 1]) {
    const inFrame = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.045, 0.46), p.darkOlive);
    inFrame.position.set(side * 0.86, deckY + 0.018, -0.87);
    e.root.add(inFrame);

    const inWell = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.036, 0.38), p.darkRecess);
    inWell.position.set(side * 0.86, deckY + 0.03, -0.87);
    e.root.add(inWell);

    for (let s = 0; s < 5; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.018, 0.022), p.darkOlive);
      slat.position.set(side * 0.86, deckY + 0.046, -0.71 - s * 0.08);
      e.root.add(slat);
    }
  }

  // ICONIC IS-2 TWIN SIDE-BY-SIDE WIDE LONGITUDINAL LOUVERED RADIATOR GRILLES (z = -1.14..-1.90)
  const louverOuterFrame = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.05, 0.78), p.darkOlive);
  louverOuterFrame.position.set(0, deckY + 0.02, -1.52);
  e.root.add(louverOuterFrame);

  const louverCenterSpine = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.8), p.olive);
  louverCenterSpine.position.set(0, deckY + 0.028, -1.52);
  e.root.add(louverCenterSpine);

  for (const side of [-1, 1]) {
    const bayX = side * 0.46;
    const bayWell = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.04, 0.7), p.darkRecess);
    bayWell.position.set(bayX, deckY + 0.032, -1.52);
    e.root.add(bayWell);

    const midBar = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.046, 0.7), p.darkOlive);
    midBar.position.set(bayX, deckY + 0.036, -1.52);
    e.root.add(midBar);

    for (let s = 0; s < 9; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.022, 0.026), p.olive);
      slat.position.set(bayX, deckY + 0.05, -1.22 - s * 0.075);
      e.root.add(slat);
    }
  }

  // Compact low-profile side-shoulder exhaust outlets tucked neatly behind rear fuel drums (NO boxy rear cowls!)
  for (const side of [-1, 1]) {
    const exPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.28, 10), p.exhaust);
    exPipe.rotation.x = Math.PI / 2;
    exPipe.position.set(side * 1.04, 1.38, -1.82);
    exPipe.castShadow = true;
    e.root.add(exPipe);

    const exTip = new THREE.Mesh(new THREE.CircleGeometry(0.038, 8), p.darkRecess);
    exTip.rotation.y = Math.PI;
    exTip.position.set(side * 1.04, 1.38, -1.962);
    e.root.add(exTip);
  }

  // STEEPLY SLOPED (~46°) IS-2 REAR UPPER ARMOR PLATE + BOLTED ARCH ("HORSESHOE") TRANSMISSION HATCH
  const rearSlopeAngle = -Math.atan2(0.52, 0.5); // matches rearUpper slope (-1.94, 1.40) -> (-2.44, 0.88)
  const rearPlateGroup = new THREE.Group();
  rearPlateGroup.position.set(0, 1.14, -2.19);
  rearPlateGroup.rotation.x = rearSlopeAngle;

  // Horizontal bolted top seam/hinge bar across upper edge of the sloped rear plate
  const topSeamBar = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.048, 0.072), p.darkOlive);
  topSeamBar.position.set(0, 0.026, 0.31);
  rearPlateGroup.add(topSeamBar);
  for (let i = 0; i < 8; i++) {
    const bx = -0.84 + (i / 7) * 1.68;
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.026, 6), p.steel);
    b.position.set(bx, 0.052, 0.31);
    rearPlateGroup.add(b);
  }

  // Iconic IS-2/ISU-152 bolted arch-topped ("horseshoe") transmission inspection hatch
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
  archHatchGeo.rotateX(-Math.PI / 2);

  const archHatch = new THREE.Mesh(archHatchGeo, p.olive);
  archHatch.position.y = 0.008;
  archHatch.castShadow = true;
  rearPlateGroup.add(archHatch);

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
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.032, 6), p.darkOlive);
    bolt.position.set(bx, 0.056, bz);
    rearPlateGroup.add(bolt);
  }

  // Central heavy towing/travel-lock shackle lug & ring
  const centerLug = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.14), p.darkOlive);
  centerLug.position.set(0, 0.065, -0.04);
  rearPlateGroup.add(centerLug);

  const towRing = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.016, 6, 12), p.steel);
  towRing.rotation.x = Math.PI / 2;
  towRing.position.set(0, 0.085, -0.08);
  rearPlateGroup.add(towRing);

  // Flanking side-edge bolt rows along left & right borders of the rear armor plate
  for (const side of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const bz = -0.22 + k * 0.12;
      const sideBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.028, 6), p.darkOlive);
      sideBolt.position.set(side * 0.88, 0.025, bz);
      rearPlateGroup.add(sideBolt);
    }
  }
  e.root.add(rearPlateGroup);

  // Twin tandem external cylindrical fuel drums per side mounted cleanly on the rear fenders (Zvezda & MinionVault!)
  for (const side of [-1, 1]) {
    addSovietExternalFuelDrum(e.root, side * 1.36, 1.3, -0.98, 0.165, 0.64, p.castOlive, p.steel, side);
    addSovietExternalFuelDrum(e.root, side * 1.36, 1.3, -1.72, 0.165, 0.64, p.castOlive, p.steel, side);
  }

  // 8) ICONIC 152.4 mm BL-10 L/48.5 LONG ANTI-TANK CANNON (Object 247)
  //    Offset slightly Vehicle-RIGHT (x = -0.16, y = 1.67) centered cleanly inside sloped front plate,
  //    overhanging +3.18 u past hull nose (+2.42 -> world z = +5.60, exact 65.7% proportion vs Object 247 profile!)
  const gunX = -0.16;
  const gunY = 1.67;

  // Massive full-blueprint-scale Object 247 cast mantlet + protruding lower chin reaching past front nose!
  addBL10CastMantlet(e.root, gunX, gunY, 1.86, p);

  // Recoiling 152.4 mm BL-10 single-piece smooth-tapered monoblock barrel & cylindrical canister brake along +Z
  const barrelGroup = new THREE.Group();
  barrelGroup.position.set(gunX, gunY, 0);
  e.root.add(barrelGroup);
  e.barrelGroup = barrelGroup;

  // Single unbroken continuously-tapered 152.4 mm BL-10 monoblock gun tube (ZERO two-section step/collar!)
  // Extends deep inside mantlet/casemate (z = 1.26 -> 4.98, length = 3.72 u) so it stays 100% seated at max recoil!
  const barrelTube = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.146, 3.72, 18), p.olive);
  barrelTube.rotation.x = Math.PI / 2;
  barrelTube.position.z = 3.12; // spans z = 1.26 .. 4.98 cleanly into muzzle brake rear collar!
  barrelTube.castShadow = true;
  barrelGroup.add(barrelTube);

  // Authentic BL-10 cylindrical rear-ported canister muzzle brake terminating at exact world z = +5.62!
  addBL10MuzzleBrake(barrelGroup, 0, 0, 5.62, p);

  e.muzzle.position.set(0, 0, 5.62);
  barrelGroup.add(e.muzzle);
}
