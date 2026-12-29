import * as THREE from 'three';
import { makeStyledMaterial } from '../../engine/scene.js';
import {
  createSideExtrudeGeo,
  createLoftedArmorGeo,
  addTowHooks,
  addWhipAntenna,
} from '../axis/shared.js';
import { addSovietRedStar, createSovietArmorScheme } from './shared.js';
import { buildPlushSovietSable } from './sovietCritters.js';

// ============================================================================
// SHARED SOVIET 4BO PALETTE & WATERTIGHT OUTWARD-NORMAL GEOMETRY HELPERS
// Anchored 1:1 to KV-2 in src/models/kv2Fox.js (~1.40 m/u length scale).
// Facing +Z, Vehicle-LEFT = +X, Vehicle-RIGHT = -X.
// ============================================================================

function makeSovietLightPalette(e, scheme = 'standard_4bo') {
  const armor = createSovietArmorScheme(e, scheme, { roughness: 0.72, metalness: 0.16 });
  return {
    ...armor,
    steelMat: makeStyledMaterial(0x363b39, { roughness: 0.54, metalness: 0.46 }),
    gunMetal: makeStyledMaterial(0x282c2e, { roughness: 0.46, metalness: 0.58 }),
    rubberMat: makeStyledMaterial(0x1f2122, { roughness: 0.9, metalness: 0.08 }),
    rimBlackMat: makeStyledMaterial(0x242726, { roughness: 0.64, metalness: 0.34 }),
    darkMat: makeStyledMaterial(0x1d211b, { roughness: 0.92, metalness: 0.14 }),
    slitMat: makeStyledMaterial(0x101213, { roughness: 0.95 }),
    boreMat: makeStyledMaterial(0x09090a, { roughness: 0.98 }),
    rustMat: makeStyledMaterial(0x4d3a2c, { roughness: 0.86, metalness: 0.26 }),
    woodMat: makeStyledMaterial(0x7c5432, { roughness: 0.9 }),
    lensMat: new THREE.MeshBasicMaterial({ color: 0xfff4c2 }),
    tailLightMat: makeStyledMaterial(0x8e1f1c, { roughness: 0.32, metalness: 0.24, emissive: 0x220605 }),
  };
}

/**
 * Watertight non-indexed faceted BufferGeometry builder with automatic outward-normal
 * winding verification (`dot((b-a)x(c-a), outHint) >= 0`). Mathematically prevents
 * inverted/see-through armor plates on any custom faceted hull.
 */
function createOutwardFacetBuilder() {
  const pos = [];
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const hint = new THREE.Vector3();

  const pushTri = (a, b, c, outHint) => {
    ab.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    ac.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    nrm.crossVectors(ab, ac);
    hint.set(outHint[0], outHint[1], outHint[2]);
    if (nrm.dot(hint) >= 0) {
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    } else {
      pos.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
    }
  };

  const pushQuad = (a, b, c, d, outHint) => {
    pushTri(a, b, c, outHint);
    pushTri(a, c, d, outHint);
  };

  const build = () => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    return geo;
  };

  return { addOutTri: pushTri, addOutQuad: pushQuad, build };
}

/**
 * Places a crisp upright Soviet Red Star cleanly flush on a sloped/angled armor face
 * using 'YXZ' Euler order so `slopeRad` tilts the decal back onto the plate without
 * rotating the star in its own plane.
 */
function addSlopedSovietRedStar(parent, x, y, z, size, yawRad, slopeRad) {
  const star = addSovietRedStar(parent, x, y, z, size, 'front');
  star.rotation.order = 'YXZ';
  star.rotation.set(-slopeRad, yawRad, 0);
  return star;
}

/**
 * Classic WWII Soviet round headlamp with protective top hood & bright warm lens.
 */
function addSovietLightHeadlamp(parent, x, y, z, bodyMat, steelMat, lensMat, scale = 1.0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);

  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.095, 0.065), steelMat);
  bracket.position.set(0, -0.055, -0.015);
  g.add(bracket);

  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.084, 0.13, 14), bodyMat);
  housing.rotation.x = Math.PI / 2;
  housing.castShadow = true;
  g.add(housing);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.074, 0.01, 8, 16), steelMat);
  rim.position.z = 0.065;
  g.add(rim);

  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.066, 14), lensMat);
  lens.position.z = 0.068;
  g.add(lens);

  parent.add(g);
  return g;
}

// ============================================================================
// 1. SOVIET T-70M (MODEL 1942) LIGHT INFANTRY TANK
//    Real: 4.29 m L x 2.42 m W x 2.04 m H | 45 mm 20-K L/46
//    Game: 3.12 u L x 2.16 u W x 1.82 u H (Turret Roof) — compact nimble light tank
//    Signature Asymmetric Layout:
//    - Welded hexagonal turret offset to Vehicle-LEFT (+X = +0.24)
//    - Right-side (-X) raised twin-engine deck cowling & longitudinal intake louvers
//    - Sloped rear deck with large slatted right radiator grille & left spare road wheel
//    - Twin stacked cylindrical exhaust mufflers on right-rear flank (-X)
//    - 5 solid stamped steel road wheels + 3 return rollers + FRONT toothed drive sprocket
//    - Taiga Sable Scout (Tanker Beret) peeking from open roof hatch!
// ============================================================================

function createT70mHullGeo() {
  const b = createOutwardFacetBuilder();

  // Exact verified T-70M hull key coordinates:
  // Lower hull tub between tracks: x = ±0.71 (flush with inner track face ±0.70!), belly y = 0.24
  // Upper hull sponson widens gently over inner fender to x = ±0.86 at y = 0.83, then
  // slopes inward up to horizontal roof deck (x = ±0.66 at y = 1.16)!
  const xTub = 0.71;
  const xSponson = 0.85;
  const xRoof = 0.66;

  const yBelly = 0.24;
  const yProw = 0.56;
  const yFender = 0.83;
  const yRearLip = 0.82;
  const yDeck = 1.16;

  const zBellyF = 1.18;
  const zProw = 1.48;
  const zGlacisMid = 1.11; // Glacis passes through fender height y = 0.83 here
  const zDeckF = 0.66;
  const zDeckR = -0.78;
  const zRearLip = -1.42;
  const zBellyR = -1.24;

  // Center/Tub vertices (Left = +X, Right = -X)
  const BF_L = [xTub, yBelly, zBellyF];
  const BF_R = [-xTub, yBelly, zBellyF];
  const BR_L = [xTub, yBelly, zBellyR];
  const BR_R = [-xTub, yBelly, zBellyR];

  const PR_L = [xTub, yProw, zProw];
  const PR_R = [-xTub, yProw, zProw];

  const GM_L = [xTub, yFender, zGlacisMid];
  const GM_R = [-xTub, yFender, zGlacisMid];

  // Outer sponson cheek corners at fender deck height (y = 0.83)
  const SF_L = [xSponson, yFender, zDeckF + 0.34]; // Forward sloped cheek corner (z = +1.00)
  const SF_R = [-xSponson, yFender, zDeckF + 0.34];
  const SM_L = [xSponson, yFender, zDeckF];
  const SM_R = [-xSponson, yFender, zDeckF];
  const SR_L = [xSponson, yRearLip, zRearLip];
  const SR_R = [-xSponson, yRearLip, zRearLip];

  // Inner tub rear-lip corners (y = 0.82, x = ±0.71)
  const TR_L = [xTub, yRearLip, zRearLip];
  const TR_R = [-xTub, yRearLip, zRearLip];

  // Roof deck corners (y = 1.16, x = ±0.66)
  const DF_L = [xRoof, yDeck, zDeckF];
  const DF_R = [-xRoof, yDeck, zDeckF];
  const DR_L = [xRoof, yDeck, zDeckR];
  const DR_R = [-xRoof, yDeck, zDeckR];

  // 1) Lower Front Glacis (belly -> prow)
  b.addOutQuad(BF_L, PR_L, PR_R, BF_R, [0, -0.68, 0.73]);

  // 2) Upper Front Glacis (ONE continuous flat wedge slope from prow -> roof front)
  //    Lower half up to fender line (width ±0.71) + upper half tapering slightly to ±0.66
  b.addOutQuad(PR_L, GM_L, GM_R, PR_R, [0, 0.81, 0.59]);
  b.addOutQuad(GM_L, DF_L, DF_R, GM_R, [0, 0.81, 0.59]);

  // 3) Horizontal Main Hull Deck (z = -0.78 .. +0.66)
  b.addOutQuad(DF_L, DR_L, DR_R, DF_R, [0, 1, 0]);

  // 4) Sloped Rear Engine/Radiator Deck (z = -0.78 .. -1.42, widens cleanly to ±0.85 at rear!)
  b.addOutQuad(DR_L, SR_L, SR_R, DR_R, [0, 0.88, -0.47]);

  // 5) Lower Rear Transom (inward slope from rear lip -> rear belly)
  b.addOutQuad(TR_L, BR_L, BR_R, TR_R, [0, -0.30, -0.95]);
  // Rear overhang outer sponson triangles closing SR -> TR -> BR
  b.addOutTri(SR_L, TR_L, BR_L, [0.4, -0.5, -0.75]);
  b.addOutTri(SR_R, BR_R, TR_R, [-0.4, -0.5, -0.75]);

  // 6) Sloped Upper Hull Side Armor (inward ~30° slope above fenders!) + Forward Sponson Cheeks
  // Left (+X)
  b.addOutTri(GM_L, SF_L, DF_L, [0.55, 0.55, 0.62]);
  b.addOutTri(SF_L, SM_L, DF_L, [0.85, 0.52, 0.05]);
  b.addOutQuad(SM_L, SR_L, DR_L, DF_L, [0.86, 0.51, 0]);
  // Right (-X)
  b.addOutTri(GM_R, DF_R, SF_R, [-0.55, 0.55, 0.62]);
  b.addOutTri(SF_R, DF_R, SM_R, [-0.85, 0.52, 0.05]);
  b.addOutQuad(SM_R, DF_R, DR_R, SR_R, [-0.86, 0.51, 0]);

  // 7) Sponson Underside Soffits (closing overhang above tracks cleanly!)
  b.addOutTri(GM_L, SF_L, [xTub, yFender, zDeckF], [0, -1, 0]);
  b.addOutQuad([xTub, yFender, zDeckF], SF_L, SM_L, [xTub, yFender, zDeckF], [0, -1, 0]);
  b.addOutQuad([xTub, yFender, zDeckF], SM_L, SR_L, TR_L, [0, -1, 0]);

  b.addOutTri(GM_R, [-xTub, yFender, zDeckF], SF_R, [0, -1, 0]);
  b.addOutQuad([-xTub, yFender, zDeckF], TR_R, SR_R, SM_R, [0, -1, 0]);

  // 8) Vertical Lower Hull Tub Sides (flush against inner track walls x = ±0.71)
  b.addOutQuad(BF_L, PR_L, GM_L, [xTub, yBelly, zGlacisMid], [1, 0, 0]);
  b.addOutTri(BF_L, [xTub, yBelly, zGlacisMid], PR_L, [1, 0, 0]);
  b.addOutQuad([xTub, yBelly, zGlacisMid], GM_L, TR_L, BR_L, [1, 0, 0]);

  b.addOutQuad(BF_R, [-xTub, yBelly, zGlacisMid], GM_R, PR_R, [-1, 0, 0]);
  b.addOutQuad([-xTub, yBelly, zGlacisMid], BR_R, TR_R, GM_R, [-1, 0, 0]);

  // 9) Flat Watertight Belly Plate
  b.addOutQuad(BF_L, BF_R, BR_R, BR_L, [0, -1, 0]);

  return b.build();
}

/**
 * Builds one T-70M stamped steel road wheel with rubber tire rim, recessed olive dish,
 * central grease cap, and 6 lug-bolt studs.
 */
function buildT70mRoadWheel(wheelR, trackW, { rubberMat, oliveMain, oliveDark, steelMat }, side = 1) {
  const wGroup = new THREE.Group();

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, trackW * 0.78, 20), rubberMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  wGroup.add(tire);

  const outerRim = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.8, wheelR * 0.8, trackW * 0.84, 18), oliveMain);
  outerRim.rotation.z = Math.PI / 2;
  wGroup.add(outerRim);

  const dish = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.64, wheelR * 0.7, trackW * 0.88, 16), oliveDark);
  dish.rotation.z = Math.PI / 2;
  wGroup.add(dish);

  const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.24, wheelR * 0.28, trackW * 0.96, 12), oliveMain);
  hubCap.rotation.z = Math.PI / 2;
  wGroup.add(hubCap);

  // Subtle spinning lug-bolt ring on outer wheel face (shows spin clearly in motion!)
  const boltBar = new THREE.Mesh(new THREE.BoxGeometry(trackW * 0.92, wheelR * 0.14, wheelR * 0.95), steelMat);
  wGroup.add(boltBar);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.025, 6), steelMat);
    lug.rotation.z = Math.PI / 2;
    lug.position.set(side * (trackW * 0.44), Math.sin(a) * wheelR * 0.44, Math.cos(a) * wheelR * 0.44);
    wGroup.add(lug);
  }

  return wGroup;
}

/**
 * Builds the T-70M running gear: 5 solid stamped steel road wheels, 3 return rollers,
 * FRONT toothed drive sprocket, REAR spoked/dished idler wheel, ribbed 300mm tracks,
 * and slim fenders with angled front & rear mudguards.
 */
function addT70mRunningGear(e, mats) {
  const { oliveMain, oliveDark, steelMat, rubberMat } = mats;
  const trackMat = makeStyledMaterial(0x212324, { roughness: 0.92, metalness: 0.28 });
  const cleatMat = makeStyledMaterial(0x323536, { roughness: 0.88, metalness: 0.36 });

  const trackX = 0.87;
  const trackW = 0.34;
  const wheelR = 0.215;

  // Compact trapezoidal track belt silhouette hugging front drive sprocket (+1.34) & rear idler (-1.29)
  const beltProfile = [
    [-0.96, 0.03],
    [0.98, 0.03],
    [1.54, 0.48],
    [1.42, 0.75],
    [-1.38, 0.74],
    [-1.49, 0.46],
  ];
  const beltGeo = createSideExtrudeGeo(beltProfile, trackW);

  // Inner track wall recess backing (so tracks look solid without gaps between road wheels)
  const innerBeltProfile = [
    [-0.92, 0.07],
    [0.94, 0.07],
    [1.46, 0.48],
    [1.36, 0.70],
    [-1.33, 0.69],
    [-1.42, 0.46],
  ];
  const innerGeo = createSideExtrudeGeo(innerBeltProfile, trackW * 0.36);

  for (const side of [-1, 1]) {
    const sx = side * trackX;

    // Outer open-frame track loop (top, bottom, front & rear runs + grouser cleats)
    const trackTop = new THREE.Mesh(new THREE.BoxGeometry(trackW, 0.052, 2.78), trackMat);
    trackTop.position.set(sx, 0.75, 0.02);
    trackTop.castShadow = true;
    e.root.add(trackTop);

    const trackBot = new THREE.Mesh(new THREE.BoxGeometry(trackW, 0.052, 1.98), trackMat);
    trackBot.position.set(sx, 0.026, 0.01);
    e.root.add(trackBot);

    const trackFrontSlope = new THREE.Mesh(new THREE.BoxGeometry(trackW, 0.052, 0.62), trackMat);
    trackFrontSlope.position.set(sx, 0.23, 1.24);
    trackFrontSlope.rotation.x = -0.74;
    e.root.add(trackFrontSlope);

    const trackRearSlope = new THREE.Mesh(new THREE.BoxGeometry(trackW, 0.052, 0.56), trackMat);
    trackRearSlope.position.set(sx, 0.22, -1.19);
    trackRearSlope.rotation.x = 0.72;
    e.root.add(trackRearSlope);

    // Curved track wraps around front drive sprocket (+1.34) & rear idler (-1.29)
    const frontWrap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, trackW, 14, 1, false, -Math.PI * 0.42, Math.PI * 0.96),
      trackMat
    );
    frontWrap.rotation.z = Math.PI / 2;
    frontWrap.position.set(sx, 0.50, 1.34);
    e.root.add(frontWrap);

    const rearWrap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.225, 0.225, trackW, 14, 1, false, Math.PI * 0.55, Math.PI * 0.96),
      trackMat
    );
    rearWrap.rotation.z = Math.PI / 2;
    rearWrap.position.set(sx, 0.48, -1.29);
    e.root.add(rearWrap);

    // Subtle dark backing web behind road wheels (depth & solidity)
    const innerWeb = new THREE.Mesh(innerGeo, trackMat);
    innerWeb.position.set(sx - side * 0.09, 0, 0);
    e.root.add(innerWeb);

    // Ribbed top & front-arc track grouser cleats (wide 300 mm T-70M tracks!)
    for (let cz = -1.26; cz <= 1.30; cz += 0.21) {
      const cleat = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.02, 0.026, 0.068), cleatMat);
      cleat.position.set(sx, 0.778, cz);
      e.root.add(cleat);
    }
    for (let g = 0; g < 6; g++) {
      const a = -0.78 + g * 0.34;
      const cleat = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.02, 0.024, 0.056), cleatMat);
      cleat.position.set(sx, 0.50 + Math.sin(a) * 0.245, 1.34 + Math.cos(a) * 0.245);
      cleat.rotation.x = -a;
      e.root.add(cleat);
    }
    for (let g = 0; g < 5; g++) {
      const a = Math.PI - 0.65 + g * 0.34;
      const cleat = new THREE.Mesh(new THREE.BoxGeometry(trackW + 0.02, 0.024, 0.056), cleatMat);
      cleat.position.set(sx, 0.48 + Math.sin(a) * 0.23, -1.29 + Math.cos(a) * 0.23);
      cleat.rotation.x = -a;
      e.root.add(cleat);
    }

    // 5 Solid Stamped Steel Road Wheels (tightly spaced rim-to-rim like Zadorozhny #71!)
    const roadWheelZ = [-0.88, -0.44, 0.0, 0.44, 0.88];
    for (const wz of roadWheelZ) {
      const wGroup = buildT70mRoadWheel(wheelR, trackW, mats, side);
      wGroup.position.set(sx, wheelR + 0.052, wz);
      e.root.add(wGroup);
      e.wheels.push(wGroup);
    }

    // 3 Small Upper Return Rollers
    for (const rz of [-0.66, 0.0, 0.66]) {
      const rGroup = new THREE.Group();
      rGroup.position.set(sx, 0.675, rz);
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, trackW * 0.82, 12), rubberMat);
      roller.rotation.z = Math.PI / 2;
      rGroup.add(roller);
      const rRim = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, trackW * 0.88, 10), oliveDark);
      rRim.rotation.z = Math.PI / 2;
      rGroup.add(rRim);
      e.root.add(rGroup);
      e.wheels.push(rGroup);
    }

    // FRONT Toothed Drive Sprocket (rearDrive: false — signature T-70/T-70M front transmission drive!)
    const sprGroup = new THREE.Group();
    sprGroup.position.set(sx, 0.50, 1.34);
    const sprCore = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.195, trackW * 0.84, 16), oliveMain);
    sprCore.rotation.z = Math.PI / 2;
    sprGroup.add(sprCore);
    const sprHub = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, trackW * 0.98, 12), oliveDark);
    sprHub.rotation.z = Math.PI / 2;
    sprGroup.add(sprHub);
    for (let t = 0; t < 12; t++) {
      const a = (t / 12) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(trackW * 0.92, 0.044, 0.046), steelMat);
      tooth.position.set(0, Math.sin(a) * 0.21, Math.cos(a) * 0.21);
      tooth.rotation.x = -a;
      sprGroup.add(tooth);
    }
    e.root.add(sprGroup);
    e.wheels.push(sprGroup);

    // REAR Dished Idler Wheel
    const idlGroup = new THREE.Group();
    idlGroup.position.set(sx, 0.48, -1.29);
    const idlTire = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, trackW * 0.78, 16), rubberMat);
    idlTire.rotation.z = Math.PI / 2;
    idlGroup.add(idlTire);
    const idlDish = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.165, trackW * 0.86, 14), oliveMain);
    idlDish.rotation.z = Math.PI / 2;
    idlGroup.add(idlDish);
    const idlHub = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, trackW * 0.94, 10), oliveDark);
    idlHub.rotation.z = Math.PI / 2;
    idlGroup.add(idlHub);
    e.root.add(idlGroup);
    e.wheels.push(idlGroup);

    // Slim horizontal side fender spanning outer track (x = ±0.71 .. ±1.08 -> total width 2.16 u!)
    const fender = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.046, 2.86), oliveMain);
    fender.position.set(side * 0.895, 0.825, 0.03);
    fender.castShadow = true;
    fender.receiveShadow = true;
    e.root.add(fender);

    // Sloped front mudguard flap over front drive sprocket (z = +1.46 .. +1.64)
    const mudF = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.044, 0.28), oliveMain);
    mudF.position.set(side * 0.895, 0.745, 1.56);
    mudF.rotation.x = 0.64;
    mudF.castShadow = true;
    e.root.add(mudF);

    // Curved/angled rear mudguard flap over rear idler (z = -1.40 .. -1.56)
    const mudR = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.044, 0.26), oliveDark);
    mudR.position.set(side * 0.895, 0.75, -1.49);
    mudR.rotation.x = -0.58;
    mudR.castShadow = true;
    e.root.add(mudR);

    // Fender outer stiffener trim bar + 3 support brackets underneath
    for (const bz of [-0.95, 0.02, 0.98]) {
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.045, 0.045), oliveDark);
      br.position.set(side * 0.84, 0.79, bz);
      e.root.add(br);
    }
  }
}

export function buildT70mModel(e) {
  // Aug-Sept 1943 Kharkov dusty field 4BO green
  const mats = makeSovietLightPalette(e, 'field_4bo_dusty');
  const { oliveMain, oliveDark, oliveLight, steelMat, gunMetal, darkMat, slitMat, boreMat, rustMat, woodMat, lensMat, tailLightMat } = mats;

  // 1) T-70M RUNNING GEAR (5 road wheels, 3 return rollers, front toothed drive sprocket, wide 300mm tracks)
  addT70mRunningGear(e, mats);

  // 2) WATERTIGHT FACETED T-70M HULL (L = 2.90 tub / 3.12 fenders, W = 2.16, deck y = 1.16)
  const hullMesh = new THREE.Mesh(createT70mHullGeo(), oliveMain);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  e.root.add(hullMesh);

  // 3) FRONT GLACIS DETAILS: DRIVER VISOR COWL, TRANSMISSION HATCH, HEADLAMP & TOW HOOKS
  //    Upper glacis slope angle: from (z=1.48, y=0.56) to (z=0.66, y=1.16) -> atan2(0.60, 0.82) = 0.6317 rad (~36.2°)
  const glacisAngle = Math.atan2(1.16 - 0.56, 1.48 - 0.66); // 0.6317 rad

  // Driver's raised armored visor cowl + horizontal viewing slit (centered at x = +0.10, ahead of offset turret!)
  const driverGroup = new THREE.Group();
  driverGroup.position.set(0.10, 0.945, 0.96);
  driverGroup.rotation.x = glacisAngle;
  e.root.add(driverGroup);

  const driverPlate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.055, 0.34), oliveLight);
  driverPlate.castShadow = true;
  driverGroup.add(driverPlate);

  const visorHood = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.065, 0.14), oliveMain);
  visorHood.position.set(0, 0.032, 0.03);
  visorHood.castShadow = true;
  driverGroup.add(visorHood);

  const visorSlit = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.028, 0.06), slitMat);
  visorSlit.position.set(0, 0.032, 0.088);
  driverGroup.add(visorSlit);

  // Twin driver hatch hinges at top edge
  for (const hx of [-0.11, 0.11]) {
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.055, 8), oliveDark);
    hinge.rotation.z = Math.PI / 2;
    hinge.position.set(hx, 0.03, -0.175);
    driverGroup.add(hinge);
  }

  // Bolted rectangular transmission access plate on front-right glacis (-X = -0.34, Pyshma & blueprint verified!)
  const transGroup = new THREE.Group();
  transGroup.position.set(-0.34, 0.74, 1.24);
  transGroup.rotation.x = glacisAngle;
  e.root.add(transGroup);

  const transPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.036, 0.28), oliveDark);
  transGroup.add(transPlate);

  for (const tx of [-0.15, 0.15]) {
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.008, 6, 10, Math.PI), steelMat);
    handle.position.set(tx, 0.022, 0);
    handle.rotation.y = Math.PI / 2;
    transGroup.add(handle);
  }

  // Single Soviet round headlamp on FRONT-LEFT (+X) glacis cheek beside driver (Pyshma & Zadorozhny verified!)
  addSovietLightHeadlamp(e.root, 0.75, 0.96, 1.04, oliveDark, steelMat, lensMat, 1.0);

  // Twin heavy bow tow hooks + central towing boss on lower front glacis + twin upper lifting lugs
  addTowHooks(e.root, 0.50, 0.44, 1.38, steelMat);
  const centerTowBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.06, 10), oliveDark);
  centerTowBoss.rotation.x = Math.PI / 2 + 0.55;
  centerTowBoss.position.set(0, 0.43, 1.36);
  e.root.add(centerTowBoss);

  for (const lx of [-0.54, 0.54]) {
    const lug = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.011, 6, 10, Math.PI), oliveDark);
    lug.position.set(lx, 0.96, 0.94);
    lug.rotation.x = glacisAngle;
    e.root.add(lug);
  }

  // 4) SIGNATURE ASYMMETRIC RIGHT-SIDE (-X) TWIN-ENGINE DECK COWLING & LOUVERS
  //    Occupies the entire right half (-X) alongside the left-offset turret!
  const engCowlingBot = [
    [-0.81, -0.74], [-0.30, -0.74], [-0.30, 0.56], [-0.81, 0.56],
  ];
  const engCowlingTop = [
    [-0.67, -0.70], [-0.33, -0.70], [-0.33, 0.50], [-0.67, 0.50],
  ];
  const engCowling = new THREE.Mesh(createLoftedArmorGeo(engCowlingBot, engCowlingTop, 0.18), oliveMain);
  engCowling.position.y = 1.11;
  engCowling.castShadow = true;
  engCowling.receiveShadow = true;
  e.root.add(engCowling);

  // Longitudinal dark recessed air-intake louver bay along top of right engine cowling
  const engGrilleRecess = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.028, 1.08), darkMat);
  engGrilleRecess.position.set(-0.50, 1.292, -0.10);
  e.root.add(engGrilleRecess);

  for (let lz = -0.58; lz <= 0.38; lz += 0.14) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.022, 0.036), oliveLight);
    slat.position.set(-0.50, 1.304, lz);
    e.root.add(slat);
  }

  // 5) SLOPED REAR DECK: RIGHT-HALF SLATTED RADIATOR GRILLE + LEFT-HALF SPARE ROAD WHEEL + DUAL MUFFLERS
  //    Rear deck slopes from (z=-0.78, y=1.16) to (z=-1.42, y=0.82) -> slope = atan2(0.34, 0.64) = 0.4883 rad (~28°)
  const rearSlopeAngle = Math.atan2(1.16 - 0.82, 1.42 - 0.78);

  // Right-half (-X) large rectangular slatted radiator cooling grille (Parola `step_102_shot_2` verified!)
  const radGroup = new THREE.Group();
  radGroup.position.set(-0.34, 0.995, -1.10);
  radGroup.rotation.x = -rearSlopeAngle;
  e.root.add(radGroup);

  const radFrame = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.06, 0.56), oliveDark);
  radFrame.castShadow = true;
  radGroup.add(radFrame);

  const radRecess = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.045, 0.48), darkMat);
  radRecess.position.y = 0.015;
  radGroup.add(radRecess);

  for (let s = -2.5; s <= 2.5; s += 1.0) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.032, 0.042), oliveLight);
    slat.position.set(0, 0.036, s * 0.078);
    slat.rotation.x = 0.34;
    radGroup.add(slat);
  }

  // Left-half (+X) spare stamped steel road wheel bolted flat onto the sloped rear deck!
  const spareWheel = buildT70mRoadWheel(0.20, 0.16, mats, 1);
  spareWheel.rotation.z = Math.PI / 2;
  spareWheel.rotation.x = -rearSlopeAngle;
  spareWheel.position.set(0.36, 1.05, -1.12);
  e.root.add(spareWheel);

  // Three small circular deck access/filler caps between turret rear & sloped rear deck (blueprint verified!)
  for (const cx of [-0.14, 0.14, 0.42]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.022, 12), oliveDark);
    cap.position.set(cx, 1.17, -0.66);
    e.root.add(cap);
  }

  // Iconic T-70M Exhaust Routing: Curved pipe from right engine cowling -> TWO stacked cylindrical mufflers on right-rear flank (-X)!
  const pipeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.56, 1.20, -0.68),
    new THREE.Vector3(-0.62, 1.17, -0.79),
    new THREE.Vector3(-0.82, 1.12, -0.84),
    new THREE.Vector3(-0.88, 1.075, -0.90),
  ]);
  const exFeedPipe = new THREE.Mesh(new THREE.TubeGeometry(pipeCurve, 14, 0.036, 8, false), rustMat);
  exFeedPipe.castShadow = true;
  e.root.add(exFeedPipe);

  for (const my of [0.955, 1.075]) {
    const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.38, 12), rustMat);
    muffler.rotation.x = Math.PI / 2;
    muffler.position.set(-0.88, my, -1.07);
    muffler.castShadow = true;
    e.root.add(muffler);

    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.027, 0.11, 8), rustMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(-0.88, my, -1.30);
    e.root.add(tip);

    const tipBore = new THREE.Mesh(new THREE.CircleGeometry(0.019, 8), boreMat);
    tipBore.rotation.y = Math.PI;
    tipBore.position.set(-0.88, my, -1.356);
    e.root.add(tipBore);
  }

  // Rear transom hardware: central towing pintle, circular starter crank boss & rear convoy taillight
  const rearPintle = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.018, 6, 12), steelMat);
  rearPintle.position.set(0, 0.44, -1.33);
  e.root.add(rearPintle);

  const rearBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.05, 0.045, 10), oliveDark);
  rearBoss.rotation.x = Math.PI / 2;
  rearBoss.position.set(-0.16, 0.72, -1.41);
  e.root.add(rearBoss);

  const rearLight = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.035, 10), tailLightMat);
  rearLight.rotation.x = Math.PI / 2;
  rearLight.position.set(0.56, 0.76, -1.42);
  e.root.add(rearLight);

  // 6) FENDER STOWAGE: TWO TOOLBOXES + PIONEER AXE + SPARE TRACKS ON LEFT (+X); CROWBAR ON RIGHT (-X)
  for (const tz of [-0.36, -0.96]) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.17, 0.50), oliveDark);
    box.position.set(0.91, 0.93, tz);
    box.castShadow = true;
    box.receiveShadow = true;
    e.root.add(box);

    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.255, 0.026, 0.52), oliveMain);
    lid.position.set(0.91, 1.022, tz);
    e.root.add(lid);
  }

  // Spare track links stowed flat on front-left fender (blueprint verified!)
  for (let k = 0; k < 3; k++) {
    const link = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.045, 0.11), steelMat);
    link.position.set(0.91, 0.87, 0.22 + k * 0.14);
    e.root.add(link);
  }

  // Pioneer axe clipped to left sloped upper hull side (Zadorozhny #71 verified!)
  const axeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.44, 6), woodMat);
  axeHandle.rotation.x = Math.PI / 2 + 0.14;
  axeHandle.position.set(0.79, 0.99, 0.36);
  e.root.add(axeHandle);
  const axeHead = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.085, 0.095), steelMat);
  axeHead.position.set(0.80, 0.955, 0.16);
  e.root.add(axeHead);

  // Steel crowbar stowed along right fender (-X)
  const crowbar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.96, 6), steelMat);
  crowbar.rotation.x = Math.PI / 2;
  crowbar.position.set(-0.92, 0.865, -0.10);
  e.root.add(crowbar);

  // 7) SIGNATURE OFFSET WELDED HEXAGONAL T-70M TURRET (OFFSET TO VEHICLE-LEFT +X = +0.24!)
  //    Exact historical L:W:H ratio (1.12 : 0.98 : 0.62 -> 1.81 : 1.58 : 1.00)
  e.turret.position.set(0.24, 1.16, -0.06);
  e.root.add(e.turret);

  // Low circular turret-ring splash guard collar so offset turret seats cleanly on deck
  const turretRing = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.47, 0.04, 24), oliveDark);
  turretRing.position.y = 0.02;
  e.turret.add(turretRing);

  // 6-sided welded hexagonal truncated-pyramid turret (ordered counter-clockwise in XZ for createLoftedArmorGeo)
  // Sleek low-profile proportions matching Zadorozhny #71 & 4-view blueprint (H = 0.54, L = 1.14, W = 1.00)
  const turretBot = [
    [-0.29, -0.55], // Rear-right
    [0.29, -0.55],  // Rear-left
    [0.50, 0.02],   // Mid-left widest corner
    [0.28, 0.57],   // Front-left
    [-0.28, 0.57],  // Front-right
    [-0.50, 0.02],  // Mid-right widest corner
  ];
  const turretTop = [
    [-0.22, -0.40],
    [0.22, -0.40],
    [0.35, 0.02],
    [0.22, 0.39],
    [-0.22, 0.39],
    [-0.35, 0.02],
  ];
  const turretH = 0.54;
  const turretBody = new THREE.Mesh(createLoftedArmorGeo(turretBot, turretTop, turretH), oliveMain);
  turretBody.position.y = 0.015;
  turretBody.castShadow = true;
  turretBody.receiveShadow = true;
  e.turret.add(turretBody);

  // Subtle welded lifting hooks & side pistol/vision ports on both turret cheeks
  for (const side of [-1, 1]) {
    const sideSlope = 0.27;
    const star = addSlopedSovietRedStar(
      e.turret,
      side * 0.382,
      0.28,
      -0.16,
      0.26,
      side > 0 ? Math.PI / 2 - 0.34 : -Math.PI / 2 + 0.34,
      sideSlope
    );
    star.renderOrder = 2;

    const pistolPort = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.036, 10), oliveDark);
    pistolPort.rotation.z = Math.PI / 2;
    pistolPort.position.set(side * 0.42, 0.27, 0.02);
    e.turret.add(pistolPort);

    const cheekHook = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.009, 6, 10, Math.PI), oliveDark);
    cheekHook.position.set(side * 0.34, 0.31, 0.28);
    cheekHook.rotation.y = side * 0.92;
    e.turret.add(cheekHook);
  }

  // Rear turret face details (Parola `step_102_shot_2` verified!): exhaust ventilator cylinder + center U-hook
  const rearVent = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.13, 12), oliveDark);
  rearVent.position.set(0.14, 0.38, -0.45);
  rearVent.rotation.x = -0.25;
  e.turret.add(rearVent);

  const rearHook = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.01, 6, 10, Math.PI), oliveDark);
  rearHook.position.set(0, 0.33, -0.475);
  e.turret.add(rearHook);

  // Whip radio antenna mounted neatly on rear-right corner of turret roof
  addWhipAntenna(e.turret, -0.18, turretH + 0.02, -0.30, 0.90);

  // Open circular commander's hatch + flipped-back lid with MK-4 periscope hood
  const hatchGroup = new THREE.Group();
  hatchGroup.position.set(0.0, turretH + 0.015, -0.02);
  e.turret.add(hatchGroup);

  const hatchCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.052, 20), oliveDark);
  hatchCollar.position.y = 0.026;
  hatchCollar.castShadow = true;
  hatchGroup.add(hatchCollar);

  const hatchHole = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.064, 18), darkMat);
  hatchHole.position.y = 0.028;
  hatchGroup.add(hatchHole);

  const hatchLid = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.036, 18), oliveMain);
  hatchLid.position.set(0, 0.205, -0.23);
  hatchLid.rotation.x = -1.24;
  hatchLid.castShadow = true;
  hatchGroup.add(hatchLid);

  const periHood = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.062, 0.082), oliveDark);
  periHood.position.set(0.0, 0.255, -0.28);
  periHood.rotation.x = -1.24;
  hatchGroup.add(periHood);

  // 8) ROUNDED CAST-STEEL GUN MANTLET + 45 mm 20-K L/46 MAIN GUN + COAX DT-29 MG
  //    Mantlet is centered on front turret face (z = +0.50); 45mm gun offset slightly turret-right (-X = -0.055),
  //    coax DT-29 MG & telescopic sight on turret-left (+X = +0.068 & +0.132) — verified on Pyshma Dead-On Front!
  const mantletGroup = new THREE.Group();
  mantletGroup.position.set(0, 0.28, 0.49);
  e.turret.add(mantletGroup);

  const mantletCore = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.23), oliveLight);
  mantletCore.castShadow = true;
  mantletGroup.add(mantletCore);

  // Rounded cast top & bottom cylindrical shoulders of the T-70M cast gun mantlet!
  for (const sy of [-0.11, 0.11]) {
    const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.45, 16), oliveLight);
    shoulder.rotation.z = Math.PI / 2;
    shoulder.position.set(0, sy, 0);
    shoulder.castShadow = true;
    mantletGroup.add(shoulder);
  }
  const mantletFront = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.43, 18), oliveLight);
  mantletFront.rotation.z = Math.PI / 2;
  mantletFront.scale.set(1.0, 1.0, 0.62);
  mantletFront.position.set(0, 0, 0.095);
  mantletFront.castShadow = true;
  mantletGroup.add(mantletFront);

  // Cast side cheek trunnion collars
  for (const side of [-1, 1]) {
    const trun = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.086, 0.055, 12), oliveDark);
    trun.rotation.z = Math.PI / 2;
    trun.position.set(side * 0.23, 0, 0.01);
    mantletGroup.add(trun);
  }

  // Coaxial 7.62 mm DT-29 barrel nub + telescopic sight hole on turret-left (+X) of main gun!
  const coaxPort = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.025, 0.12, 8), gunMetal);
  coaxPort.rotation.x = Math.PI / 2;
  coaxPort.position.set(0.068, 0.015, 0.185);
  mantletGroup.add(coaxPort);

  const sightHole = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.04, 8), slitMat);
  sightHole.rotation.x = Math.PI / 2;
  sightHole.position.set(0.132, 0.015, 0.175);
  mantletGroup.add(sightHole);

  // Recoiling 45 mm 20-K L/46 Barrel Group (slides along -Z on fire; extended deep into mantlet!)
  e.barrelGroup = new THREE.Group();
  e.turret.add(e.barrelGroup);

  const gunX = -0.055;
  const gunY = 0.28;

  // Armored conical recuperator / recoil sleeve right ahead of mantlet
  const recoilSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.074, 0.34, 14), oliveDark);
  recoilSleeve.rotation.x = Math.PI / 2;
  recoilSleeve.position.set(gunX, gunY, 0.65);
  recoilSleeve.castShadow = true;
  e.barrelGroup.add(recoilSleeve);

  // Two-step tapered 45 mm 20-K L/46 barrel (deep inner extension -> z = +1.58; muzzle right above front sprocket!)
  const breechTube = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.054, 0.68, 12), oliveMain);
  breechTube.rotation.x = Math.PI / 2;
  breechTube.position.set(gunX, gunY, 0.63);
  breechTube.castShadow = true;
  e.barrelGroup.add(breechTube);

  const outerTube = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.044, 0.64, 12), oliveMain);
  outerTube.rotation.x = Math.PI / 2;
  outerTube.position.set(gunX, gunY, 1.25);
  outerTube.castShadow = true;
  e.barrelGroup.add(outerTube);

  const muzzleCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.037, 0.042, 12), steelMat);
  muzzleCollar.rotation.x = Math.PI / 2;
  muzzleCollar.position.set(gunX, gunY, 1.575);
  e.barrelGroup.add(muzzleCollar);

  // Deep dark recessed hollow gun bore!
  const muzzleBore = new THREE.Mesh(new THREE.CircleGeometry(0.028, 12), boreMat);
  muzzleBore.position.set(gunX, gunY, 1.598);
  e.barrelGroup.add(muzzleBore);

  e.muzzle.position.set(gunX, gunY, 1.61);
  e.barrelGroup.add(e.muzzle);

  // 9) TAIGA SABLE SCOUT COMMANDER (Tanker Beret & Goggles) nestled cozily in open T-70M roof hatch!
  const sable = buildPlushSovietSable();
  sable.position.set(0.0, turretH + 0.215, 0.0);
  sable.scale.setScalar(0.70);
  e.turret.add(sable);
  e.commanderHead = sable;
}

// ============================================================================
// 2. SOVIET BA-64B ARMORED SCOUT CAR (4x4 GAZ-67B CHASSIS)
//    Real: 3.66 m L x 1.72 m W x 1.90 m H | 7.62 mm DT-29 MG
//    Game: 2.66 u L x 1.66 u W x 1.84 u H (Tall narrow H:W = 1.11:1 diamond scout!)
//    Signature Features (Blueprint & 4-Museum Walkaround Verified):
//    - Diamond-cross-section faceted boat-shaped welded hull (zero inverted normals!)
//    - Pointed nose prow with 4 horizontal lower-chin armored radiator louver slats
//    - Sharp angular flat-topped sheet-metal fenders over 4 chunky knobby off-road tires
//    - Single front-left (+X) headlamp + horn; angled black exhaust muffler on lower-right (-X)
//    - Full-size spare off-road wheel bolted flush to steeply sloped upper rear hull plate
//    - Hollow open-top octagonal truncated-pyramid turret with 7.62 mm DT-29 MG (pan drum!)
//    - Taiga Sable Scout (Tanker Beret) peeking cleanly out of the open octagonal turret!
// ============================================================================

function createBa64bFacetedHullGeo() {
  const b = createOutwardFacetBuilder();

  // Exact 7-station diamond boat-shaped welded hull vertices (symmetric across X = 0):
  // Station 0: Lower front chin base (z = +1.08, y = 0.38, x = ±0.25)
  // Station 1: Crisp front chin prow (z = +1.36, y = 0.58, x = ±0.33)
  // Station 2: Upper hood nose front (z = +1.08)
  // Station 3: Rear of hood / base of driver windshield (z = +0.42)
  // Station 4: Top of windshield / front of cabin roof (z = +0.06)
  // Station 5: Rear of cabin roof (z = -0.68)
  // Station 6: Pointed boat-tail rear transom ridge (z = -1.30)

  const S0_L = [0.25, 0.38, 1.08];
  const S0_R = [-0.25, 0.38, 1.08];

  const S1_L = [0.33, 0.58, 1.36];
  const S1_R = [-0.33, 0.58, 1.36];

  const S2T_L = [0.26, 0.96, 1.08];
  const S2T_R = [-0.26, 0.96, 1.08];
  const S2M_L = [0.46, 0.72, 1.08];
  const S2M_R = [-0.46, 0.72, 1.08];

  const S3T_L = [0.36, 1.07, 0.42];
  const S3T_R = [-0.36, 1.07, 0.42];
  const S3M_L = [0.58, 0.84, 0.42];
  const S3M_R = [-0.58, 0.84, 0.42];
  const S3B_L = [0.30, 0.38, 0.42];
  const S3B_R = [-0.30, 0.38, 0.42];

  const S4T_L = [0.38, 1.46, 0.06];
  const S4T_R = [-0.38, 1.46, 0.06];
  const S4M_L = [0.65, 0.90, 0.06];
  const S4M_R = [-0.65, 0.90, 0.06];
  const S4B_L = [0.32, 0.38, 0.06];
  const S4B_R = [-0.32, 0.38, 0.06];

  const S5T_L = [0.38, 1.46, -0.68];
  const S5T_R = [-0.38, 1.46, -0.68];
  const S5M_L = [0.65, 0.90, -0.68];
  const S5M_R = [-0.65, 0.90, -0.68];
  const S5B_L = [0.30, 0.38, -0.68];
  const S5B_R = [-0.30, 0.38, -0.68];

  const S6M_L = [0.32, 0.72, -1.30];
  const S6M_R = [-0.32, 0.72, -1.30];
  const S6B_L = [0.26, 0.44, -1.16];
  const S6B_R = [-0.26, 0.44, -1.16];

  // 1) Lower Front Chin Radiator Slope (inward down from prow -> front belly)
  b.addOutQuad(S0_L, S1_L, S1_R, S0_R, [0, -0.62, 0.78]);

  // 2) Steep Upper Nose Glacis (prow -> top front of hood)
  b.addOutQuad(S1_L, S2T_L, S2T_R, S1_R, [0, 0.62, 0.78]);

  // 3) Prow Side Diamond Facets (Left +X & Right -X)
  b.addOutTri(S1_L, S2M_L, S2T_L, [0.70, 0.45, 0.55]);
  b.addOutTri(S1_L, S0_L, S2M_L, [0.72, -0.45, 0.52]);
  b.addOutTri(S1_R, S2T_R, S2M_R, [-0.70, 0.45, 0.55]);
  b.addOutTri(S1_R, S2M_R, S0_R, [-0.72, -0.45, 0.52]);

  // 4) Engine Hood Top Deck (gently sloping forward)
  b.addOutQuad(S2T_L, S3T_L, S3T_R, S2T_R, [0, 0.98, 0.16]);

  // 5) Engine Hood Sloped Upper Sides & Inward Lower Boat-Sides
  b.addOutQuad(S2M_L, S3M_L, S3T_L, S2T_L, [0.74, 0.65, 0.14]);
  b.addOutQuad(S0_L, S3B_L, S3M_L, S2M_L, [0.80, -0.58, 0.10]);
  b.addOutQuad(S2M_R, S2T_R, S3T_R, S3M_R, [-0.74, 0.65, 0.14]);
  b.addOutQuad(S0_R, S2M_R, S3M_R, S3B_R, [-0.80, -0.58, 0.10]);

  // 6) Steep Driver's Windshield Front Plate + Flanking Cabin-Transition Cheeks
  b.addOutQuad(S3T_L, S4T_L, S4T_R, S3T_R, [0, 0.68, 0.73]);
  b.addOutQuad(S3M_L, S4M_L, S4T_L, S3T_L, [0.78, 0.56, 0.28]);
  b.addOutQuad(S3B_L, S4B_L, S4M_L, S3M_L, [0.82, -0.56, 0.08]);
  b.addOutQuad(S3M_R, S3T_R, S4T_R, S4M_R, [-0.78, 0.56, 0.28]);
  b.addOutQuad(S3B_R, S3M_R, S4M_R, S4B_R, [-0.82, -0.56, 0.08]);

  // 7) Flat Cabin Roof Deck (supports open-top octagonal turret!)
  b.addOutQuad(S4T_L, S5T_L, S5T_R, S4T_R, [0, 1, 0]);

  // 8) Main Fighting Cabin Upper & Lower Diamond Sides
  b.addOutQuad(S4M_L, S5M_L, S5T_L, S4T_L, [0.90, 0.44, 0]);
  b.addOutQuad(S4B_L, S5B_L, S5M_L, S4M_L, [0.84, -0.54, 0]);
  b.addOutQuad(S4M_R, S4T_R, S5T_R, S5M_R, [-0.90, 0.44, 0]);
  b.addOutQuad(S4B_R, S4M_R, S5M_R, S5B_R, [-0.84, -0.54, 0]);

  // 9) Steeply Sloped Rear Upper Facet (mounts spare wheel!) & Flanking Rear Cheeks
  b.addOutQuad(S5T_L, S6M_L, S6M_R, S5T_R, [0, 0.64, -0.77]);
  b.addOutTri(S5T_L, S5M_L, S6M_L, [0.76, 0.36, -0.54]);
  b.addOutTri(S5T_R, S6M_R, S5M_R, [-0.76, 0.36, -0.54]);

  // 10) Lower Rear Boat-Tail Facet & Flanking Lower Rear Cheeks
  b.addOutQuad(S6M_L, S6B_L, S6B_R, S6M_R, [0, -0.45, -0.89]);
  b.addOutQuad(S5M_L, S5B_L, S6B_L, S6M_L, [0.72, -0.44, -0.54]);
  b.addOutQuad(S5M_R, S6M_R, S6B_R, S5B_R, [-0.72, -0.44, -0.54]);

  // 11) Flat Watertight Belly Plate
  b.addOutQuad(S0_L, S0_R, S3B_R, S3B_L, [0, -1, 0]);
  b.addOutQuad(S3B_L, S3B_R, S4B_R, S4B_L, [0, -1, 0]);
  b.addOutQuad(S4B_L, S4B_R, S5B_R, S5B_L, [0, -1, 0]);
  b.addOutQuad(S5B_L, S5B_R, S6B_R, S6B_L, [0, -1, 0]);

  return b.build();
}

/**
 * Builds a TRUE hollow open-top octagonal truncated-pyramid BA-64B turret mesh
 * with thick armored sidewalls (outer facets, inner walls, top rim lip, zero plugged roof!).
 * Oriented so flat facet #0 faces directly +Z forward!
 */
function createOpenOctagonalTurretGeo(rBot = 0.42, rTop = 0.285, height = 0.38, wallThick = 0.042) {
  const b = createOutwardFacetBuilder();
  const N = 8;
  const rBotIn = rBot - wallThick;
  const rTopIn = rTop - wallThick;

  const botOut = [];
  const topOut = [];
  const botIn = [];
  const topIn = [];

  // Offset by PI/8 so facet 0 sits dead-flat perpendicular to +Z forward!
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + Math.PI / N;
    const sx = Math.sin(a);
    const cz = Math.cos(a);
    botOut.push([sx * rBot, 0, cz * rBot]);
    topOut.push([sx * rTop, height, cz * rTop]);
    botIn.push([sx * rBotIn, 0.02, cz * rBotIn]);
    topIn.push([sx * rTopIn, height, cz * rTopIn]);
  }

  for (let i = 0; i < N; i++) {
    const next = (i + 1) % N;
    const midA = ((i + 0.5) / N) * Math.PI * 2 + Math.PI / N;
    const ox = Math.sin(midA);
    const oz = Math.cos(midA);

    // Outer sloped armor wall (normal points outward & slightly up)
    b.addOutQuad(botOut[i], botOut[next], topOut[next], topOut[i], [ox, 0.34, oz]);
    // Inner sloped armor wall (normal points inward toward turret center)
    b.addOutQuad(botIn[i], topIn[i], topIn[next], botIn[next], [-ox, -0.34, -oz]);
    // Top flat armored rim lip (+Y)
    b.addOutQuad(topOut[i], topOut[next], topIn[next], topIn[i], [0, 1, 0]);
    // Bottom ring seal (-Y)
    b.addOutQuad(botOut[i], botIn[i], botIn[next], botOut[next], [0, -1, 0]);
  }

  return b.build();
}

/**
 * Builds one chunky knobby GAZ-67B / BA-64B off-road wheel with 16 tread lugs,
 * deep-dish black steel rim, central hub drum & 5 lug bolts.
 */
function buildBa64bOffroadWheel(wheelR, tireW, { rubberMat, rimBlackMat, steelMat }, side = 1) {
  const wGroup = new THREE.Group();

  // Main dark rubber off-road tire carcass
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, tireW, 20), rubberMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  tire.receiveShadow = true;
  wGroup.add(tire);

  // Subtle rounded tire shoulder bevel rings
  for (const sx of [-1, 1]) {
    const shoulder = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelR * 0.93, wheelR * 0.98, 0.026, 20),
      rubberMat
    );
    shoulder.rotation.z = Math.PI / 2;
    shoulder.position.x = sx * (tireW * 0.48);
    wGroup.add(shoulder);
  }

  // 16 chunky alternating off-road mud-tread lugs around tire circumference
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const lug = new THREE.Mesh(new THREE.BoxGeometry(tireW * 0.92, 0.024, 0.046), rubberMat);
    lug.position.set(0, Math.sin(a) * wheelR, Math.cos(a) * wheelR);
    lug.rotation.x = -a;
    wGroup.add(lug);
  }

  // Deep-dish stamped GAZ-67B wheel rim with crisp dark-olive/gunmetal contrast + raised hub & 5 bright lug nuts!
  const rimRingMat = makeStyledMaterial(0x3f4739, { roughness: 0.62, metalness: 0.34 });
  const hubMat = makeStyledMaterial(0x4f5848, { roughness: 0.56, metalness: 0.42 });
  const lugMat = makeStyledMaterial(0x6c726e, { roughness: 0.45, metalness: 0.56 });

  const outerRim = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.60, wheelR * 0.60, tireW * 0.90, 16), rimRingMat);
  outerRim.rotation.z = Math.PI / 2;
  wGroup.add(outerRim);

  const innerRecess = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.46, wheelR * 0.50, tireW * 0.94, 14), rimBlackMat);
  innerRecess.rotation.z = Math.PI / 2;
  wGroup.add(innerRecess);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.22, wheelR * 0.25, tireW * 1.12, 12), hubMat);
  hub.rotation.z = Math.PI / 2;
  wGroup.add(hub);

  const spokeBar = new THREE.Mesh(new THREE.BoxGeometry(tireW * 0.98, wheelR * 0.14, wheelR * 0.78), hubMat);
  wGroup.add(spokeBar);

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.032, 6), lugMat);
    nut.rotation.z = Math.PI / 2;
    nut.position.set(side * (tireW * 0.49), Math.sin(a) * wheelR * 0.33, Math.cos(a) * wheelR * 0.33);
    wGroup.add(nut);
  }

  return wGroup;
}

export function buildBa64bModel(e) {
  // Feb 1943 Stalingrad factory chalk/lime winter whitewash over 4BO (archival photo verified)
  const mats = makeSovietLightPalette(e, 'winter_wash');
  const { oliveMain, oliveDark, oliveLight, steelMat, gunMetal, rubberMat, rimBlackMat, darkMat, slitMat, boreMat, woodMat, lensMat, tailLightMat } = mats;

  // 1) GAZ-67B 4x4 UNDER-HULL CHASSIS, LIVE AXLES, DIFFERENTIALS, LEAF SPRINGS & 4 KNOBBY WHEELS
  const wheelR = 0.34;
  const tireW = 0.21;
  const trackX = 0.69;
  const axleFrontZ = 0.84;
  const axleRearZ = -0.66;

  // Twin longitudinal steel chassis rails + central driveshaft + transfer case
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.085, 2.22), rimBlackMat);
    rail.position.set(side * 0.27, 0.36, 0.06);
    e.root.add(rail);

    // Leaf-spring suspension packs over front & rear axles
    for (const az of [axleFrontZ, axleRearZ]) {
      const spring = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.048, 0.56), steelMat);
      spring.position.set(side * 0.34, 0.37, az);
      e.root.add(spring);
    }
  }

  const driveShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.54, 8), steelMat);
  driveShaft.rotation.x = Math.PI / 2;
  driveShaft.position.set(0, 0.34, 0.09);
  e.root.add(driveShaft);

  const transferBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.28), rimBlackMat);
  transferBox.position.set(0, 0.35, 0.08);
  e.root.add(transferBox);

  // Front & rear GAZ-67B live axles + differential pumpkins
  for (const az of [axleFrontZ, axleRearZ]) {
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 1.36, 10), rimBlackMat);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, wheelR, az);
    e.root.add(axle);

    const diff = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 10), rimBlackMat);
    diff.position.set(0.04, wheelR, az);
    e.root.add(diff);
  }

  // Front & rear chassis crossmembers + rear towing pintle hook (Pyshma & Moscow verified!)
  const frontCrossBar = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.065, 0.065), rimBlackMat);
  frontCrossBar.position.set(0, 0.37, 1.07);
  e.root.add(frontCrossBar);

  const rearCrossBar = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.075, 0.075), rimBlackMat);
  rearCrossBar.position.set(0, 0.40, -1.16);
  e.root.add(rearCrossBar);

  const rearPintle = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.016, 6, 10), steelMat);
  rearPintle.position.set(0, 0.39, -1.23);
  e.root.add(rearPintle);

  // 4 Large Chunky Off-Road Tires (all 4 pushed to e.wheels so they spin!)
  for (const side of [-1, 1]) {
    for (const wz of [axleFrontZ, axleRearZ]) {
      const wGroup = buildBa64bOffroadWheel(wheelR, tireW, mats, side);
      wGroup.position.set(side * trackX, wheelR, wz);
      e.root.add(wGroup);
      e.wheels.push(wGroup);
    }
  }

  // 2) WATERTIGHT DIAMOND-FACETED BOAT-SHAPED WELDED HULL
  const hullMesh = new THREE.Mesh(createBa64bFacetedHullGeo(), oliveMain);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  e.root.add(hullMesh);

  // 3) ANGULAR FLAT-TOPPED FOLDED SHEET-METAL FENDERS (Vladivostok & Pyshma walkarounds verified!)
  for (const side of [-1, 1]) {
    const fx = side * 0.70;

    // Front fender: flat horizontal top shelf over front wheel + sharp downward-sloped rear mudflap apron
    const fTop = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.036, 0.64), oliveMain);
    fTop.position.set(fx, 0.76, 0.85);
    fTop.castShadow = true;
    fTop.receiveShadow = true;
    e.root.add(fTop);

    const fRearApron = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.036, 0.38), oliveDark);
    fRearApron.position.set(fx, 0.61, 0.43);
    fRearApron.rotation.x = -1.04;
    fRearApron.castShadow = true;
    e.root.add(fRearApron);

    // Inner front fender bridge plate tying cleanly to hull cheek
    const fBridge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.034, 0.56), oliveDark);
    fBridge.position.set(side * 0.53, 0.755, 0.84);
    e.root.add(fBridge);

    // Rear fender: angled front splash apron + flat horizontal top shelf + angled rear mudflap!
    const rFrontApron = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.036, 0.40), oliveDark);
    rFrontApron.position.set(fx, 0.60, -0.24);
    rFrontApron.rotation.x = 1.02;
    rFrontApron.castShadow = true;
    e.root.add(rFrontApron);

    const rTop = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.036, 0.64), oliveMain);
    rTop.position.set(fx, 0.76, -0.66);
    rTop.castShadow = true;
    rTop.receiveShadow = true;
    e.root.add(rTop);

    const rRearApron = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.036, 0.36), oliveDark);
    rRearApron.position.set(fx, 0.62, -1.07);
    rRearApron.rotation.x = -1.02;
    rRearApron.castShadow = true;
    e.root.add(rRearApron);

    const rBridge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.034, 0.56), oliveDark);
    rBridge.position.set(side * 0.53, 0.755, -0.66);
    e.root.add(rBridge);
  }

  // 4) FRONT CHIN RADIATOR LOUVERS, TOW HOOKS, COILED TOW CABLE, HEADLAMP & HORN
  //    4 horizontal armored radiator louver slats across the recessed lower chin nose!
  const chinAngle = Math.atan2(0.58 - 0.38, 1.36 - 1.08);
  const louverRecess = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.24, 0.04), darkMat);
  louverRecess.position.set(0, 0.48, 1.22);
  louverRecess.rotation.x = -Math.PI / 2 + chinAngle;
  e.root.add(louverRecess);

  for (let i = 0; i < 4; i++) {
    const t = (i + 0.5) / 4;
    const ly = 0.40 + t * 0.175;
    const lz = 1.115 + t * 0.245;
    const lw = 0.48 + t * 0.14;
    const slat = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.024, 0.052), oliveLight);
    slat.position.set(0, ly, lz);
    slat.rotation.x = 0.24;
    e.root.add(slat);
  }

  // Twin bow tow hooks at prow corners + draped coiled steel tow cable across front prow
  addTowHooks(e.root, 0.31, 0.58, 1.38, steelMat);
  const cableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.31, 0.59, 1.39),
    new THREE.Vector3(-0.16, 0.60, 1.41),
    new THREE.Vector3(0.0, 0.585, 1.405),
    new THREE.Vector3(0.16, 0.60, 1.41),
    new THREE.Vector3(0.31, 0.59, 1.39),
  ]);
  const towCable1 = new THREE.Mesh(new THREE.TubeGeometry(cableCurve, 16, 0.017, 6, false), steelMat);
  e.root.add(towCable1);
  const towCable2 = towCable1.clone();
  towCable2.position.y = 0.026;
  towCable2.position.z = -0.012;
  e.root.add(towCable2);

  // Single round headlamp on LEFT front fender (+X) + small black horn right inboard (Pyshma & Patriotic Hist verified!)
  addSovietLightHeadlamp(e.root, 0.72, 0.865, 1.02, rimBlackMat, steelMat, lensMat, 1.02);
  const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.045, 12), rimBlackMat);
  horn.rotation.x = Math.PI / 2;
  horn.position.set(0.56, 0.815, 1.05);
  e.root.add(horn);

  // 5) HOOD RADIATOR FLAP, DRIVER VISOR HATCH, SIDE ACCESS DOORS, VISION PORTS & PIONEER TOOLS
  //    Upper armored hood radiator air-intake flap right ahead of driver's windshield
  const hoodIntake = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.055, 0.14), oliveDark);
  hoodIntake.position.set(0, 1.06, 0.62);
  hoodIntake.rotation.x = 0.16;
  hoodIntake.castShadow = true;
  e.root.add(hoodIntake);

  const hoodIntakeSlit = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.032, 0.04), slitMat);
  hoodIntakeSlit.position.set(0, 1.065, 0.68);
  e.root.add(hoodIntakeSlit);

  // Hood front grab handle
  const hoodHandle = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.009, 6, 10, Math.PI), oliveDark);
  hoodHandle.position.set(0, 0.99, 0.98);
  e.root.add(hoodHandle);

  // Hinged rectangular driver's front visor hatch on steep windshield plate (z=0.42..0.06, y=1.07..1.46)
  const windAngle = Math.atan2(1.46 - 1.07, 0.42 - 0.06); // ~0.825 rad (~47.3°)
  const drvVisor = new THREE.Group();
  drvVisor.position.set(0, 1.28, 0.245);
  drvVisor.rotation.x = windAngle;
  e.root.add(drvVisor);

  const drvPlate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.045, 0.24), oliveLight);
  drvPlate.castShadow = true;
  drvVisor.add(drvPlate);

  const drvSlit = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.05), slitMat);
  drvSlit.position.set(0, 0.022, 0.015);
  drvVisor.add(drvSlit);

  const drvBrow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.036, 0.065), oliveDark);
  drvBrow.position.set(0, 0.032, -0.02);
  drvVisor.add(drvBrow);

  // Side cabin vision ports, lower trapezoidal access doors & crisp Soviet Red Stars on both sides
  for (const side of [-1, 1]) {
    // Oval armored side vision port cover on angled front cabin cheek
    const port = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.078, 0.038, 12), oliveDark);
    port.rotation.z = Math.PI / 2 - side * 0.56;
    port.rotation.y = side * 0.34;
    port.position.set(side * 0.505, 1.15, 0.19);
    e.root.add(port);

    // Lower-hull angled access door outline + twin hinges + handle
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.34, 0.44), oliveDark);
    door.position.set(side * 0.495, 0.65, -0.04);
    door.rotation.z = side * 0.56;
    e.root.add(door);

    const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.022, 0.065), steelMat);
    doorHandle.position.set(side * 0.54, 0.72, 0.09);
    e.root.add(doorHandle);

    // Crisp upright Soviet Red Star on both sloped upper cabin sides!
    addSlopedSovietRedStar(
      e.root,
      side * 0.525,
      1.18,
      -0.32,
      0.24,
      side > 0 ? Math.PI / 2 : -Math.PI / 2,
      0.45
    );
  }

  // Pioneer tools: Shovel strapped on RIGHT (-X) upper hood flank; Crowbar on LEFT (+X) upper hood flank!
  const shovelShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.64, 6), woodMat);
  shovelShaft.rotation.x = Math.PI / 2 + 0.15;
  shovelShaft.rotation.z = -0.18;
  shovelShaft.position.set(-0.46, 0.96, 0.56);
  e.root.add(shovelShaft);

  const shovelBlade = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.12, 0.15), steelMat);
  shovelBlade.position.set(-0.40, 0.89, 0.90);
  shovelBlade.rotation.z = -0.72;
  e.root.add(shovelBlade);

  const crowbar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.82, 6), steelMat);
  crowbar.rotation.x = Math.PI / 2 + 0.16;
  crowbar.rotation.z = 0.18;
  crowbar.position.set(0.47, 0.95, 0.58);
  e.root.add(crowbar);

  // Iconic BA-64B External Angled Black Cylindrical Exhaust Muffler on lower-RIGHT (-X) hull flank!
  // (Verified on Moscow `step_132_shot_2` and 4-view blueprint `step_301_shot_1`!)
  const mufGroup = new THREE.Group();
  mufGroup.position.set(-0.52, 0.58, 0.24);
  mufGroup.rotation.x = 0.82;
  mufGroup.rotation.z = -0.18;
  e.root.add(mufGroup);

  const muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.36, 12), rimBlackMat);
  muffler.castShadow = true;
  mufGroup.add(muffler);

  const mufInlet = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.14, 8), rimBlackMat);
  mufInlet.position.y = 0.22;
  mufGroup.add(mufInlet);

  // Exhaust tailpipe continuing aft under frame and exiting at rear-left (+X)
  const exPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.36, 8), rimBlackMat);
  exPipe.rotation.x = Math.PI / 2;
  exPipe.position.set(0.46, 0.46, -1.16);
  e.root.add(exPipe);

  const exBore = new THREE.Mesh(new THREE.CircleGeometry(0.019, 8), boreMat);
  exBore.rotation.y = Math.PI;
  exBore.position.set(0.46, 0.46, -1.342);
  e.root.add(exBore);

  // Small rear-left convoy taillight
  const tailLight = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.032, 10), tailLightMat);
  tailLight.rotation.x = Math.PI / 2;
  tailLight.position.set(0.32, 0.64, -1.27);
  e.root.add(tailLight);

  // 6) FULL-SIZE SPARE OFF-ROAD WHEEL BOLTED FLUSH TO STEEPLY SLOPED UPPER REAR HULL PLATE!
  //    Upper rear plate slopes from (z=-0.68, y=1.46) to (z=-1.30, y=0.72) -> normal points (+Y, -Z) at +0.697 rad!
  const rearPlateAngle = Math.atan2(1.30 - 0.68, 1.46 - 0.72);
  const spareGroup = new THREE.Group();
  spareGroup.position.set(0, 1.15, -1.06);
  spareGroup.rotation.x = rearPlateAngle; // Aligns wheel rim axis directly along outward rear plate normal!
  e.root.add(spareGroup);

  const spareWheel = buildBa64bOffroadWheel(0.31, 0.18, mats, 1);
  spareWheel.rotation.y = Math.PI / 2; // Orient wheel face flat against rear sloped plate!
  spareGroup.add(spareWheel);

  // 7) HOLLOW OPEN-TOP OCTAGONAL TRUNCATED-PYRAMID TURRET (`e.turret`)
  e.turret.position.set(0, 1.46, -0.32);
  e.root.add(e.turret);

  const turretRing = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.44, 0.032, 16), oliveDark);
  turretRing.position.y = 0.016;
  e.turret.add(turretRing);

  const turretMesh = new THREE.Mesh(createOpenOctagonalTurretGeo(0.42, 0.285, 0.38, 0.044), oliveMain);
  turretMesh.position.y = 0.018;
  turretMesh.castShadow = true;
  turretMesh.receiveShadow = true;
  e.turret.add(turretMesh);

  // Dark interior floor inside open-top octagonal turret (zero gaps looking straight down!)
  const turretFloor = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.024, 16), darkMat);
  turretFloor.position.y = 0.04;
  e.turret.add(turretFloor);

  // Vertical front MG embrasure slot bezel on +Z front octagonal face
  const slotBezel = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 0.04), oliveDark);
  slotBezel.position.set(0, 0.25, 0.315);
  slotBezel.rotation.x = -0.34;
  e.turret.add(slotBezel);

  const slotCut = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.22, 0.052), slitMat);
  slotCut.position.set(0, 0.255, 0.322);
  slotCut.rotation.x = -0.34;
  e.turret.add(slotCut);

  // Small recessed observation slits on side & rear octagonal turret faces
  for (const ang of [Math.PI / 2, -Math.PI / 2, Math.PI]) {
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.032, 0.035), slitMat);
    slit.position.set(Math.sin(ang) * 0.325, 0.24, Math.cos(ang) * 0.325);
    slit.rotation.y = ang;
    e.turret.add(slit);
  }

  // Slender whip radio antenna mounted neatly on rear-left rim of turret
  addWhipAntenna(e.turret, 0.20, 0.38, -0.20, 0.86);

  // 8) 7.62 mm DT-29 TANK MACHINE GUN WITH ICONIC PAN DRUM MAGAZINE (`e.barrelGroup` + `e.muzzle`)
  e.barrelGroup = new THREE.Group();
  e.turret.add(e.barrelGroup);

  const mgY = 0.34;

  // Pivot cradle & receiver housing
  const mgPivot = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.065), steelMat);
  mgPivot.position.set(0, mgY - 0.035, 0.27);
  e.barrelGroup.add(mgPivot);

  const mgReceiver = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.072, 0.30), gunMetal);
  mgReceiver.position.set(0, mgY, 0.23);
  mgReceiver.castShadow = true;
  e.barrelGroup.add(mgReceiver);

  // Distinctive horizontal flat circular DT-29 pan drum magazine atop the receiver!
  const panDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.038, 18), gunMetal);
  panDrum.position.set(0, mgY + 0.056, 0.23);
  panDrum.castShadow = true;
  e.barrelGroup.add(panDrum);

  const panCap = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.048, 10), steelMat);
  panCap.position.set(0, mgY + 0.058, 0.23);
  e.barrelGroup.add(panCap);

  // Slender DT-29 barrel + under-barrel gas tube + conical flash hider + hollow dark bore!
  const mgBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.022, 0.54, 10), gunMetal);
  mgBarrel.rotation.x = Math.PI / 2;
  mgBarrel.position.set(0, mgY + 0.008, 0.62);
  mgBarrel.castShadow = true;
  e.barrelGroup.add(mgBarrel);

  const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 8), steelMat);
  gasTube.rotation.x = Math.PI / 2;
  gasTube.position.set(0, mgY - 0.016, 0.50);
  e.barrelGroup.add(gasTube);

  const flashHider = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.017, 0.055, 10), steelMat);
  flashHider.rotation.x = Math.PI / 2;
  flashHider.position.set(0, mgY + 0.008, 0.90);
  e.barrelGroup.add(flashHider);

  const mgBore = new THREE.Mesh(new THREE.CircleGeometry(0.016, 10), boreMat);
  mgBore.position.set(0, mgY + 0.008, 0.93);
  e.barrelGroup.add(mgBore);

  // Iconic BA-64B circular AA spider-ring iron sight perched atop barrel ahead of pan drum!
  const aaRing = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.005, 6, 14), steelMat);
  aaRing.position.set(0, mgY + 0.062, 0.44);
  e.barrelGroup.add(aaRing);

  e.muzzle.position.set(0, mgY + 0.008, 0.94);
  e.barrelGroup.add(e.muzzle);

  // 9) TAIGA SABLE SCOUT COMMANDER (Tanker Beret & Goggles) peeking proudly out of open octagonal turret!
  const sable = buildPlushSovietSable();
  sable.position.set(0, 0.48, -0.04);
  sable.scale.setScalar(0.66);
  e.turret.add(sable);
  e.commanderHead = sable;
}
