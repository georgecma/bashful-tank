import * as THREE from 'three';
import { makeStyledMaterial } from '../../engine/scene.js';
import {
  getPlushMaterial,
  createPlushNoseMesh,
  addSafetyEyes,
  createSculptedPlushEarMesh,
  addPlushNeckScarf,
} from '../axis/critters/plushUtils.js';

/**
 * Crisp 3D Soviet enamel 5-pointed Red Star pin (gold rim + crimson enamel face)
 * for TSh-4 tanker helmets, Ushanka fur hats, pilotkas, and SSh-40 steel helmets.
 */
function createSovietStarBadge(outerR = 0.048) {
  const g = new THREE.Group();
  const makeStar = (rOut, rIn) => {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? rOut : rIn;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    }
    s.closePath();
    return s;
  };
  const goldMat = makeStyledMaterial(0xe3bd52, { roughness: 0.28, metalness: 0.72 });
  const redMat = makeStyledMaterial(0xd4221d, { roughness: 0.34, metalness: 0.22 });

  const goldMesh = new THREE.Mesh(
    new THREE.ExtrudeGeometry(makeStar(outerR, outerR * 0.42), { depth: 0.008, bevelEnabled: false }),
    goldMat
  );
  g.add(goldMesh);

  const redMesh = new THREE.Mesh(
    new THREE.ExtrudeGeometry(makeStar(outerR * 0.82, outerR * 0.35), { depth: 0.011, bevelEnabled: false }),
    redMat
  );
  redMesh.position.z = 0.002;
  g.add(redMesh);
  return g;
}

/**
 * Reusable WWII tanker goggles resting on the commander's brow / helmet.
 */
function buildTankerGoggles({ strapHex = 0x262422, rimHex = 0x6b604e, lensHex = 0x5c89a6 } = {}) {
  const g = new THREE.Group();
  const rimMat = makeStyledMaterial(rimHex, { roughness: 0.42, metalness: 0.56 });
  const lensMat = makeStyledMaterial(lensHex, { roughness: 0.14, metalness: 0.45 });
  const strapMat = makeStyledMaterial(strapHex, { roughness: 0.88, metalness: 0.06 });

  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.022, 8, 28), strapMat);
  strap.rotation.x = Math.PI / 2;
  strap.scale.set(1.06, 1.0, 1.04);
  g.add(strap);

  for (const side of [-1, 1]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.068, 0.036, 16), rimMat);
    cup.rotation.x = Math.PI / 2;
    cup.position.set(side * 0.095, 0, 0.295);
    cup.rotation.y = side * 0.18;
    g.add(cup);

    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.052, 14), lensMat);
    lens.position.set(side * 0.098, 0, 0.315);
    lens.rotation.y = side * 0.18;
    g.add(lens);
  }

  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.022, 0.026), rimMat);
  bridge.position.set(0, 0.004, 0.305);
  g.add(bridge);
  return g;
}

// ============================================================================
// 1. GUARDS HUSKY / WOLF CUB — SOVIET TSh-4 RIBBED TANKER HELMET (T-34-76, T-34-85)
// ============================================================================
export function buildPlushSovietHusky() {
  const head = new THREE.Group();

  const geo = new THREE.SphereGeometry(0.32, 56, 42);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const cCoat = new THREE.Color(0x6d7782); // Cool Siberian wolf-grey coat
  const cDark = new THREE.Color(0x404750); // Dark forehead cap & crown mask
  const cCream = new THREE.Color(0xf6f3ec); // Crisp snow-white Husky muzzle & cheeks
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const nx = x / 0.32;
    const ny = y / 0.32;
    const nz = z / 0.32;

    // Husky cheek fluff + tapered canine muzzle
    const cheekFluff = Math.exp(-Math.pow((ny + 0.16) / 0.36, 2)) * 0.17;
    x *= 1.02 + cheekFluff;
    y *= 0.96;

    if (nz > 0.18) {
      const snout =
        Math.exp(-Math.pow(nx / 0.48, 2)) *
        Math.exp(-Math.pow((ny + 0.18) / 0.38, 2)) *
        Math.pow((nz - 0.18) / 0.82, 0.78);
      z += snout * 0.17;

      const eyeSocket =
        Math.exp(-Math.pow((Math.abs(nx) - 0.42) / 0.2, 2)) *
        Math.exp(-Math.pow((ny - 0.12) / 0.2, 2)) *
        Math.max(0, nz - 0.3);
      z -= eyeSocket * 0.025;
    }

    pos.setXYZ(i, x, y, z);

    tmp.copy(cCoat);
    // Classic Husky face mask: snow-white lower face, snout, cheeks & eyebrow spots
    const whiteMask =
      Math.exp(-Math.pow(nx / 0.82, 2)) *
      Math.exp(-Math.pow((ny + 0.26) / 0.48, 2)) *
      Math.max(0, Math.min(1, (nz - 0.06) * 1.7));
    const eyePatch =
      Math.exp(-Math.pow((Math.abs(nx) - 0.36) / 0.22, 2)) *
      Math.exp(-Math.pow((ny - 0.12) / 0.24, 2)) *
      Math.max(0, Math.min(1, (nz - 0.25) * 2.2));
    const maskAmt = Math.min(1, Math.max(whiteMask, eyePatch * 0.88));
    tmp.lerp(cCream, maskAmt);

    // Classic Husky dark forehead "widow's peak" stripe between eyes
    if (nz > 0.35 && ny > 0.08 && Math.abs(nx) < 0.22) {
      const peak = (1 - Math.abs(nx) / 0.22) * Math.min(1, (ny - 0.08) * 3.0);
      tmp.lerp(cDark, peak * 0.65);
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const skull = new THREE.Mesh(
    geo,
    getPlushMaterial(0xffffff, { vertexColors: true, roughness: 0.94, bumpScale: 0.0085 })
  );
  skull.castShadow = true;
  skull.receiveShadow = true;
  head.add(skull);

  const nose = createPlushNoseMesh(0.062, 0x161618);
  nose.position.set(0, -0.042, 0.465);
  head.add(nose);

  addSafetyEyes(head, { x: 0.145, y: 0.05, z: 0.285, radius: 0.046, color: 0x183854 });

  // Pointed plush Husky ears poking proudly out above the TSh-4 helmet!
  for (const side of [-1, 1]) {
    const ear = createSculptedPlushEarMesh({
      height: 0.29,
      width: 0.135,
      thickness: 0.062,
      outerHex: 0x525a64,
      innerHex: 0xf4ece2,
      taperPow: 0.82,
      tipTaper: 0.84,
      backCurve: 0.015,
    });
    ear.position.set(side * 0.19, 0.23, -0.01);
    ear.rotation.z = -side * 0.24;
    ear.rotation.y = side * 0.18;
    head.add(ear);
  }

  // Authentic Soviet TSh-4 Ribbed Tanker Helmet (charcoal canvas-leather shell + 4 padded shock ribs + brow bumper + Red Star!)
  const helmetMat = makeStyledMaterial(0x282b2e, { roughness: 0.84, metalness: 0.08 });
  const padMat = makeStyledMaterial(0x363a3e, { roughness: 0.78, metalness: 0.1 });

  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(0.328, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.56),
    helmetMat
  );
  shell.scale.set(1.03, 0.96, 1.04);
  shell.position.set(0, 0.045, -0.01);
  shell.rotation.x = -0.14;
  shell.castShadow = true;
  head.add(shell);

  // Iconic Soviet TSh-4 front forehead shock pad + 3 longitudinal top ribs
  const browPad = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.036, 10, 24, Math.PI * 0.72), padMat);
  browPad.position.set(0, 0.165, 0.06);
  browPad.rotation.set(Math.PI / 2 - 0.16, 0, -Math.PI * 0.86);
  head.add(browPad);

  for (const rx of [-0.115, 0, 0.115]) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.312 - Math.abs(rx) * 0.25, 0.028, 8, 22, Math.PI * 0.82), padMat);
    rib.position.set(rx, 0.055, -0.01);
    rib.rotation.set(0, Math.PI / 2, 0.1);
    head.add(rib);
  }

  // Side headphone earcups integrated into the TSh-4 earflaps
  for (const side of [-1, 1]) {
    const flap = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.082, 0.055, 14), padMat);
    flap.rotation.z = Math.PI / 2;
    flap.position.set(side * 0.315, -0.01, -0.02);
    head.add(flap);
  }

  const star = createSovietStarBadge(0.046);
  star.position.set(0, 0.205, 0.315);
  star.rotation.x = -0.22;
  head.add(star);

  addPlushNeckScarf(head, { y: -0.255, radius: 0.225, tube: 0.066, colorHex: 0x3b4d30, shoulderHex: 0x6d7782 });
  return head;
}

// ============================================================================
// 2. CINNAMON BROWN BEAR — SOVIET FUR USHANKA (KV-1, IS-2 HEAVY COMMANDERS)
// ============================================================================
export function buildPlushSovietBear() {
  const head = new THREE.Group();

  const geo = new THREE.SphereGeometry(0.335, 56, 42);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const cFur = new THREE.Color(0x8c5633); // Warm Russian forest cinnamon-brown bear
  const cDark = new THREE.Color(0x63391f);
  const cSnout = new THREE.Color(0xe6c79c); // Soft honey-cream teddy muzzle
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const nx = x / 0.335;
    const ny = y / 0.335;
    const nz = z / 0.335;

    const jowl = Math.exp(-Math.pow((ny + 0.18) / 0.42, 2)) * 0.14;
    x *= 1.06 + jowl;
    y *= 0.96;

    if (nz > 0.2) {
      const muzzle =
        Math.exp(-Math.pow(nx / 0.54, 2)) *
        Math.exp(-Math.pow((ny + 0.18) / 0.42, 2)) *
        Math.pow((nz - 0.2) / 0.8, 0.82);
      z += muzzle * 0.145;
    }

    pos.setXYZ(i, x, y, z);

    tmp.copy(cFur);
    const snoutMask =
      Math.exp(-Math.pow(nx / 0.56, 2)) *
      Math.exp(-Math.pow((ny + 0.22) / 0.4, 2)) *
      Math.max(0, Math.min(1, (nz - 0.32) * 2.2));
    tmp.lerp(cSnout, Math.min(1, snoutMask * 0.95));
    if (ny < -0.45) tmp.lerp(cDark, Math.min(0.45, (-ny - 0.45) * 0.7));

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const skull = new THREE.Mesh(
    geo,
    getPlushMaterial(0xffffff, { vertexColors: true, roughness: 0.95, bumpScale: 0.0095 })
  );
  skull.castShadow = true;
  skull.receiveShadow = true;
  head.add(skull);

  const nose = createPlushNoseMesh(0.072, 0x1c120d);
  nose.position.set(0, -0.045, 0.455);
  head.add(nose);

  addSafetyEyes(head, { x: 0.15, y: 0.055, z: 0.305, radius: 0.046, color: 0x0b0908 });

  // Rounded plush bear ears peeking neatly beside the Ushanka
  for (const side of [-1, 1]) {
    const ear = createSculptedPlushEarMesh({
      height: 0.19,
      width: 0.145,
      thickness: 0.072,
      outerHex: 0x7a4828,
      innerHex: 0xe6c79c,
      taperPow: 0.38,
      tipTaper: 0.35,
      backCurve: 0.01,
    });
    ear.position.set(side * 0.255, 0.21, -0.02);
    ear.rotation.z = -side * 0.48;
    head.add(ear);
  }

  // Iconic Soviet Red Army Fur Ushanka (grey-olive wool crown + thick fluffy fur visor & tied side earflaps + Red Star!)
  const ushankaCrownMat = makeStyledMaterial(0x525a41, { roughness: 0.92 });
  const ushankaFurMat = getPlushMaterial(0x6d6a62, { roughness: 0.98, bumpScale: 0.014 });

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.275, 0.18, 22), ushankaCrownMat);
  crown.position.set(0, 0.33, -0.01);
  crown.castShadow = true;
  head.add(crown);

  // Thick fluffy front fur visor panel
  const frontFur = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.19, 0.115), ushankaFurMat);
  frontFur.position.set(0, 0.315, 0.215);
  frontFur.rotation.x = -0.14;
  frontFur.castShadow = true;
  head.add(frontFur);

  // Rear fur neck guard & iconic tied-up fluffy side earflaps
  const backFur = new THREE.Mesh(new THREE.CylinderGeometry(0.295, 0.305, 0.17, 22, 1, false, Math.PI * 0.62, Math.PI * 0.76), ushankaFurMat);
  backFur.position.set(0, 0.31, -0.02);
  head.add(backFur);

  for (const side of [-1, 1]) {
    const earFlap = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.22, 0.26), ushankaFurMat);
    earFlap.position.set(side * 0.265, 0.32, 0.0);
    earFlap.rotation.z = side * 0.14;
    earFlap.castShadow = true;
    head.add(earFlap);
  }

  const star = createSovietStarBadge(0.056);
  star.position.set(0, 0.325, 0.28);
  star.rotation.x = -0.14;
  head.add(star);

  addPlushNeckScarf(head, { y: -0.265, radius: 0.24, tube: 0.072, colorHex: 0x8f2822, shoulderHex: 0x8c5633 });
  return head;
}

// ============================================================================
// 3. STEPPE LYNX HUNTER — GOGGLES & TANKER CAP (SU-85, SU-152, ISU-152 "ZVEROBOY")
// ============================================================================
export function buildPlushSovietLynx() {
  const head = new THREE.Group();

  const geo = new THREE.SphereGeometry(0.315, 56, 42);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const cCoat = new THREE.Color(0xd2a46f); // Warm sandy-caramel Eurasian Lynx coat
  const cSpot = new THREE.Color(0x7c5432); // Subtle darker forehead/cheek lynx markings
  const cCream = new THREE.Color(0xf8eee0); // Fluffy cream lynx cheek ruffs & muzzle
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const nx = x / 0.315;
    const ny = y / 0.315;
    const nz = z / 0.315;

    // Signature wide tufted feline cheek ruffs!
    const ruff = Math.exp(-Math.pow((ny + 0.22) / 0.3, 2)) * 0.24;
    x *= 1.04 + ruff;
    y *= 0.94;

    if (nz > 0.22) {
      const muzzle =
        Math.exp(-Math.pow(nx / 0.46, 2)) *
        Math.exp(-Math.pow((ny + 0.18) / 0.36, 2)) *
        Math.pow((nz - 0.22) / 0.78, 0.8);
      z += muzzle * 0.115;
    }

    pos.setXYZ(i, x, y, z);

    tmp.copy(cCoat);
    const cheekMask =
      Math.exp(-Math.pow((ny + 0.24) / 0.4, 2)) *
      Math.max(0, Math.min(1, (nz - 0.04) * 1.6));
    tmp.lerp(cCream, Math.min(1, cheekMask * 0.88));

    // Characteristic subtle lynx cheek bars & forehead tabby streaks
    if (nz > 0.28 && Math.abs(nx) > 0.48 && ny < -0.05 && ny > -0.35) {
      const bar = Math.sin(ny * 26) * 0.5 + 0.5;
      tmp.lerp(cSpot, bar * 0.42);
    }
    if (nz > 0.35 && ny > 0.18 && Math.abs(nx) < 0.32) {
      const stripe = Math.pow(Math.cos(nx * 18), 2);
      tmp.lerp(cSpot, stripe * 0.34);
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const skull = new THREE.Mesh(
    geo,
    getPlushMaterial(0xffffff, { vertexColors: true, roughness: 0.93, bumpScale: 0.008 })
  );
  skull.castShadow = true;
  skull.receiveShadow = true;
  head.add(skull);

  const nose = createPlushNoseMesh(0.052, 0xc9706b);
  nose.position.set(0, -0.046, 0.405);
  head.add(nose);

  addSafetyEyes(head, { x: 0.14, y: 0.048, z: 0.285, radius: 0.047, color: 0x162614 });

  // Signature pointed Lynx ears topped with dark-charcoal plush ear-tufts!
  const tuftMat = getPlushMaterial(0x28211c, { roughness: 0.94 });
  for (const side of [-1, 1]) {
    const earGroup = new THREE.Group();
    earGroup.position.set(side * 0.195, 0.22, -0.01);
    earGroup.rotation.z = -side * 0.24;
    earGroup.rotation.y = side * 0.16;

    const ear = createSculptedPlushEarMesh({
      height: 0.28,
      width: 0.13,
      thickness: 0.056,
      outerHex: 0xc2935e,
      innerHex: 0xf7e4d4,
      taperPow: 0.9,
      tipTaper: 0.88,
      backCurve: 0.01,
    });
    earGroup.add(ear);

    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.11, 8), tuftMat);
    tuft.position.set(0, 0.31, -0.005);
    earGroup.add(tuft);

    head.add(earGroup);
  }

  // Sleek dark-olive Soviet tanker visor cap + brass-rimmed tanker goggles!
  const capMat = makeStyledMaterial(0x3f4b32, { roughness: 0.86 });
  const visorMat = makeStyledMaterial(0x1f2220, { roughness: 0.45, metalness: 0.22 });

  const capCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.255, 0.11, 22), capMat);
  capCrown.position.set(0, 0.305, 0.0);
  capCrown.rotation.x = -0.08;
  capCrown.castShadow = true;
  head.add(capCrown);

  const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.022, 18, 1, false, -Math.PI * 0.36, Math.PI * 0.72), visorMat);
  visor.position.set(0, 0.255, 0.1);
  visor.rotation.x = 0.26;
  head.add(visor);

  const goggles = buildTankerGoggles({ rimHex: 0x7a6946, lensHex: 0x73b0c4 });
  goggles.position.set(0, 0.285, 0.02);
  goggles.rotation.x = -0.14;
  goggles.scale.setScalar(0.88);
  head.add(goggles);

  const star = createSovietStarBadge(0.042);
  star.position.set(0, 0.362, 0.215);
  star.rotation.x = -0.25;
  head.add(star);

  addPlushNeckScarf(head, { y: -0.248, radius: 0.22, tube: 0.065, colorHex: 0x3b482e, shoulderHex: 0xd2a46f });
  return head;
}

// ============================================================================
// 4. ARTILLERY HEDGEHOG GUNNER — SOVIET SSh-40 STEEL HELMET (ZiS-3, BS-3, B-4)
// ============================================================================
export function buildPlushSovietHedgehog() {
  const head = new THREE.Group();

  const geo = new THREE.SphereGeometry(0.305, 56, 42);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const cFace = new THREE.Color(0xf1dec2); // Soft warm cream-beige hedgehog face
  const cQuill = new THREE.Color(0x5c4330); // Warm chocolate-brown quill hood at sides/back
  const cBlush = new THREE.Color(0xe6a59a); // Cute rosy plush cheeks
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const nx = x / 0.305;
    const ny = y / 0.305;
    const nz = z / 0.305;

    // Adorable plump round hedgehog cheeks + dainty pointed nose cone!
    x *= 1.04 + Math.exp(-Math.pow((ny + 0.16) / 0.4, 2)) * 0.1;
    y *= 0.96;

    if (nz > 0.25) {
      const pointySnout =
        Math.exp(-Math.pow(nx / 0.44, 2)) *
        Math.exp(-Math.pow((ny + 0.14) / 0.36, 2)) *
        Math.pow((nz - 0.25) / 0.75, 0.75);
      z += pointySnout * 0.165;
    }

    pos.setXYZ(i, x, y, z);

    // Warm cream face forward, soft brown fuzzy quills around rear & sides
    const quillMask = Math.max(0, Math.min(1, (-nz + 0.18) * 1.9));
    tmp.copy(cFace).lerp(cQuill, quillMask);

    const blush =
      Math.exp(-Math.pow((Math.abs(nx) - 0.56) / 0.22, 2)) *
      Math.exp(-Math.pow((ny + 0.16) / 0.2, 2)) *
      Math.max(0, nz - 0.2);
    tmp.lerp(cBlush, Math.min(0.45, blush * 0.55));

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const skull = new THREE.Mesh(
    geo,
    getPlushMaterial(0xffffff, { vertexColors: true, roughness: 0.94, bumpScale: 0.0085 })
  );
  skull.castShadow = true;
  skull.receiveShadow = true;
  head.add(skull);

  // Cute round button nose at the very tip of the hedgehog snout!
  const nose = createPlushNoseMesh(0.054, 0x1b1412);
  nose.position.set(0, -0.038, 0.46);
  head.add(nose);

  addSafetyEyes(head, { x: 0.142, y: 0.045, z: 0.27, radius: 0.045, color: 0x0a0909 });

  // Tiny round velvety hedgehog ears tucked beneath the helmet rim
  for (const side of [-1, 1]) {
    const ear = createSculptedPlushEarMesh({
      height: 0.125,
      width: 0.105,
      thickness: 0.05,
      outerHex: 0xd9b896,
      innerHex: 0xf4cfc6,
      taperPow: 0.32,
      tipTaper: 0.28,
    });
    ear.position.set(side * 0.255, 0.08, 0.02);
    ear.rotation.z = -side * 0.72;
    head.add(ear);
  }

  // Cozy tuft of soft stylized plush quills peeking out below the back of the helmet
  const quillMat = getPlushMaterial(0x563d2b, { roughness: 0.96, bumpScale: 0.012 });
  for (let q = -2; q <= 2; q++) {
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.14, 7), quillMat);
    const ang = q * 0.42;
    tuft.position.set(Math.sin(ang) * 0.26, -0.02, -Math.cos(ang) * 0.27);
    tuft.rotation.set(-Math.PI * 0.52, -ang, 0);
    head.add(tuft);
  }

  // Authentic WWII Soviet SSh-40 Steel Helmet (rounded olive dome + iconic flared rear/side skirt + Red Star!)
  const helmetMat = makeStyledMaterial(0x465433, { roughness: 0.48, metalness: 0.36 });
  const rimMat = makeStyledMaterial(0x364226, { roughness: 0.52, metalness: 0.4 });

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.325, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.58),
    helmetMat
  );
  dome.scale.set(1.04, 0.98, 1.08);
  dome.position.set(0, 0.075, -0.015);
  dome.rotation.x = -0.1;
  dome.castShadow = true;
  head.add(dome);

  // Flared SSh-40 lower rim skirt (wider at sides & back than front brow!)
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.328, 0.368, 0.11, 28, 1, true), rimMat);
  skirt.material.side = THREE.DoubleSide;
  skirt.scale.set(1.03, 1.0, 1.07);
  skirt.position.set(0, 0.09, -0.025);
  skirt.rotation.x = -0.1;
  head.add(skirt);

  // Crisp 3D Soviet Red Star emblem on front of SSh-40 helmet
  const star = createSovietStarBadge(0.052);
  star.position.set(0, 0.235, 0.325);
  star.rotation.x = -0.32;
  head.add(star);

  addPlushNeckScarf(head, { y: -0.245, radius: 0.215, tube: 0.064, colorHex: 0x4b5837, shoulderHex: 0x5c4330 });
  return head;
}

// ============================================================================
// SHARED SCULPTING HELPERS FOR NEW SOVIET PLUSH COMMANDERS
// ============================================================================

function smoothstep01(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Closed curved visor peak built from an analytic evaluator `evalPoint(theta, u, out)`.
 */
function createCurvedVisorGeo(evalPoint, { maxTheta = Math.PI * 0.44, thickness = 0.015, segU = 30, segV = 8 } = {}) {
  const positions = [];
  const indices = [];
  const stride = segU + 1;
  const pt = new THREE.Vector3();

  for (let j = 0; j <= segV; j++) {
    const u = j / segV;
    for (let i = 0; i <= segU; i++) {
      const theta = -maxTheta + (i / segU) * (maxTheta * 2);
      evalPoint(theta, u, pt);
      positions.push(pt.x, pt.y, pt.z);
    }
  }

  const botOffset = positions.length / 3;
  for (let j = 0; j <= segV; j++) {
    const u = j / segV;
    const thick = thickness * (1 - u * 0.28);
    for (let i = 0; i <= segU; i++) {
      const theta = -maxTheta + (i / segU) * (maxTheta * 2);
      evalPoint(theta, u, pt);
      positions.push(pt.x, pt.y - thick, pt.z);
    }
  }

  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, c, d, b);

      const ba = botOffset + a;
      const bb = botOffset + b;
      const bc = botOffset + c;
      const bd = botOffset + d;
      indices.push(ba, bb, bc, bc, bb, bd);
    }
  }

  const topRim = segV * stride;
  const botRim = botOffset + segV * stride;
  for (let i = 0; i < segU; i++) {
    indices.push(topRim + i, botRim + i, topRim + i + 1, botRim + i, botRim + i + 1, topRim + i + 1);
  }

  for (let j = 0; j < segV; j++) {
    const tl0 = j * stride;
    const tl1 = (j + 1) * stride;
    const bl0 = botOffset + tl0;
    const bl1 = botOffset + tl1;
    indices.push(tl0, bl0, tl1, bl0, bl1, tl1);

    const tr0 = j * stride + segU;
    const tr1 = (j + 1) * stride + segU;
    const br0 = botOffset + tr0;
    const br1 = botOffset + tr1;
    indices.push(tr0, tr1, br0, br0, tr1, br1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Iconic WWII Soviet Guards Peaked Officer Cap (`furazhka`):
 * Wide flat-topped flared olive-green crown, crimson cap band & crown piping,
 * glossy black lacquered visor peak, golden brass chinstrap cord + twin side buttons,
 * and crisp 3D Soviet Red Star front emblem.
 */
function buildGuardsPeakedCap() {
  const cap = new THREE.Group();
  const zOval = 1.05;

  const crownMat = makeStyledMaterial(0x4b5c38, { roughness: 0.84, metalness: 0.04 });
  const crimsonMat = makeStyledMaterial(0xb22222, { roughness: 0.82, metalness: 0.04 });
  const visorMat = makeStyledMaterial(0x111214, { roughness: 0.14, metalness: 0.28 });
  const brassMat = makeStyledMaterial(0xe8be46, { roughness: 0.26, metalness: 0.74 });

  // 1. Wide flat-topped Soviet officer furazhka crown with gentle forward lift
  const crownProfile = [
    new THREE.Vector2(0.222, 0.0),
    new THREE.Vector2(0.236, 0.025),
    new THREE.Vector2(0.292, 0.072),
    new THREE.Vector2(0.342, 0.122),
    new THREE.Vector2(0.345, 0.144),
    new THREE.Vector2(0.295, 0.158),
    new THREE.Vector2(0.17, 0.165),
    new THREE.Vector2(0.0, 0.168),
  ];
  const crownGeo = new THREE.LatheGeometry(crownProfile, 40);
  const cPos = crownGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    const x = cPos.getX(i);
    let y = cPos.getY(i);
    const z = cPos.getZ(i);
    const hW = smoothstep01((y - 0.03) / 0.11);
    const frontLift = Math.max(0, z / 0.34) * 0.042;
    const rearDrop = -Math.max(0, -z / 0.34) * 0.012;
    y += hW * (frontLift + rearDrop);
    cPos.setXYZ(i, x, y, z * zOval);
  }
  crownGeo.computeVertexNormals();
  const crown = new THREE.Mesh(crownGeo, crownMat);
  crown.position.y = 0.042;
  crown.castShadow = true;
  crown.receiveShadow = true;
  cap.add(crown);

  // Crimson piping circling the upper saucer edge of the crown
  const crownPipeGeo = new THREE.TorusGeometry(0.344, 0.0085, 10, 42);
  crownPipeGeo.rotateX(Math.PI / 2);
  const pPos = crownPipeGeo.attributes.position;
  for (let i = 0; i < pPos.count; i++) {
    const x = pPos.getX(i);
    let y = pPos.getY(i) + 0.136;
    const z = pPos.getZ(i);
    const frontLift = Math.max(0, z / 0.34) * 0.042;
    const rearDrop = -Math.max(0, -z / 0.34) * 0.012;
    y += frontLift + rearDrop;
    pPos.setXYZ(i, x, y, z * zOval);
  }
  crownPipeGeo.computeVertexNormals();
  const crownPipe = new THREE.Mesh(crownPipeGeo, crimsonMat);
  crownPipe.position.y = 0.042;
  cap.add(crownPipe);

  // 2. Crimson cap band (okolish) + crisp upper crimson-gold welt
  const bandGeo = new THREE.CylinderGeometry(0.224, 0.23, 0.088, 36);
  bandGeo.scale(1, 1, zOval);
  const band = new THREE.Mesh(bandGeo, crimsonMat);
  band.castShadow = true;
  band.receiveShadow = true;
  cap.add(band);

  // 3. Curved glossy black lacquered visor peak
  const evalVisor = (theta, u, out) => {
    const proj = 0.165 * Math.pow(Math.max(0, Math.cos(theta * 1.08)), 0.78);
    const x = Math.sin(theta) * (0.224 + proj * u * 0.68);
    const z = Math.cos(theta) * (0.236 + proj * u * 1.12);
    const y = -0.036 - Math.pow(u, 1.42) * (0.034 + 0.042 * Math.max(0, Math.cos(theta)));
    out.set(x, y, z);
    return out;
  };
  const visorGeo = createCurvedVisorGeo(evalVisor, {
    maxTheta: Math.PI * 0.43,
    thickness: 0.016,
    segU: 32,
    segV: 8,
  });
  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.castShadow = true;
  visor.receiveShadow = true;
  cap.add(visor);

  // 4. Golden brass chinstrap cord + twin side buttons
  const makeCordStrand = (phase) => {
    const pts = [];
    const steps = 36;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ang = -Math.PI * 0.48 + t * Math.PI * 0.96;
      const twist = t * Math.PI * 14 + phase;
      const rBase = 0.238 + Math.cos(ang) * 0.01;
      const rOut = rBase + Math.cos(twist) * 0.0036;
      pts.push(
        new THREE.Vector3(
          Math.sin(ang) * rOut,
          -0.032 + Math.sin(twist) * 0.0036,
          Math.cos(ang) * rOut * zOval
        )
      );
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 44, 0.0068, 7, false);
  };
  cap.add(new THREE.Mesh(makeCordStrand(0), brassMat));
  cap.add(new THREE.Mesh(makeCordStrand(Math.PI), brassMat));

  const btnGeo = new THREE.SphereGeometry(0.0165, 12, 10);
  for (const side of [-1, 1]) {
    const btn = new THREE.Mesh(btnGeo, brassMat);
    btn.position.set(side * 0.234, -0.028, 0.02);
    cap.add(btn);
  }

  // 5. Crisp 3D Soviet Red Star front emblem centered on the crimson cap band
  const star = createSovietStarBadge(0.052);
  star.position.set(0, 0.008, 0.244);
  star.rotation.x = -0.05;
  cap.add(star);

  return cap;
}

/**
 * Sculpted WWII Olive Field Cap (`pilotka`) with longitudinal top valley crease,
 * upturned scalloped side-curtain flaps, dark trim piping, and crisp 3D Red Star badge.
 */
function buildFieldPilotka({
  woolHex = 0x54603a,
  creaseHex = 0x323a21,
  ridgeHex = 0x6a784a,
  trimHex = 0x262c1c,
  starRadius = 0.042,
} = {}) {
  const cap = new THREE.Group();
  const uSegs = 48;
  const vSegs = 22;
  const positions = new Float32Array((uSegs + 1) * (vSegs + 1) * 3);
  const colors = new Float32Array((uSegs + 1) * (vSegs + 1) * 3);
  const indices = [];

  const cWool = new THREE.Color(woolHex);
  const cCrease = new THREE.Color(creaseHex);
  const cRidge = new THREE.Color(ridgeHex);
  const tmp = new THREE.Color();

  let p = 0;
  for (let i = 0; i <= uSegs; i++) {
    const theta = (i / uSegs) * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const absSin = Math.abs(sinT);
    const prowPinch = 1 - 0.3 * Math.pow(absSin, 1.5);

    const rxBase = 0.125 * prowPinch;
    const rzBase = sinT >= 0 ? 0.225 : 0.205;
    const yBase = -0.016 * sinT * sinT;
    const yRidge = 0.126 + 0.02 * sinT - 0.01 * (1 - sinT * sinT);

    for (let j = 0; j <= vSegs; j++) {
      const s = j / vSegs;
      let xMul;
      let zMul;
      let y;
      let creaseShade = 0;
      let ridgeLift = 0;

      if (s <= 0.7) {
        const uWall = s / 0.7;
        xMul = 1.0 - 0.26 * Math.pow(uWall, 1.1) + 0.04 * Math.sin(uWall * Math.PI);
        zMul = 0.95 + 0.09 * Math.pow(uWall, 0.9);
        y = yBase + uWall * (yRidge - yBase);
        ridgeLift = smoothstep01((uWall - 0.72) / 0.28) * 0.52;
      } else if (s <= 0.83) {
        const uFold = (s - 0.7) / 0.13;
        xMul = 0.74 * (1 - 0.32 * uFold);
        zMul = 1.04 - 0.05 * uFold;
        y = yRidge + 0.007 * Math.sin(uFold * Math.PI) - 0.005 * uFold;
        ridgeLift = (1 - uFold) * 0.68;
        creaseShade = uFold * 0.32;
      } else {
        const uCrease = (s - 0.83) / 0.17;
        xMul = 0.5 * (1 - uCrease);
        zMul = 0.99 - 0.1 * uCrease;
        const valleyDepth = 0.038 * Math.pow(uCrease, 1.1) * (1 - 0.65 * Math.pow(absSin, 2.0));
        y = yRidge - 0.005 - valleyDepth;
        creaseShade = 0.32 + uCrease * 0.68;
      }

      positions[p] = cosT * rxBase * xMul;
      positions[p + 1] = y;
      positions[p + 2] = sinT * rzBase * zMul;

      tmp.copy(cWool);
      if (ridgeLift > 0) tmp.lerp(cRidge, ridgeLift * 0.5);
      if (creaseShade > 0) tmp.lerp(cCrease, creaseShade * 0.84);
      colors[p] = tmp.r;
      colors[p + 1] = tmp.g;
      colors[p + 2] = tmp.b;
      p += 3;
    }
  }

  for (let i = 0; i < uSegs; i++) {
    for (let j = 0; j < vSegs; j++) {
      const a = i * (vSegs + 1) + j;
      const b = (i + 1) * (vSegs + 1) + j;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }

  const crownGeo = new THREE.BufferGeometry();
  crownGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  crownGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  crownGeo.setIndex(indices);
  crownGeo.computeVertexNormals();

  const woolMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const crown = new THREE.Mesh(crownGeo, woolMat);
  crown.castShadow = true;
  crown.receiveShadow = true;
  cap.add(crown);

  // Folded upturned scalloped side-curtain flaps with crisp dark trim edge
  const bUSegs = 48;
  const bVSegs = 10;
  const bPos = new Float32Array((bUSegs + 1) * (bVSegs + 1) * 3);
  const bCol = new Float32Array((bUSegs + 1) * (bVSegs + 1) * 3);
  const bIdx = [];
  const cCurtain = new THREE.Color(woolHex).multiplyScalar(0.92);
  const cTrim = new THREE.Color(trimHex);

  let bp = 0;
  for (let i = 0; i <= bUSegs; i++) {
    const theta = (i / bUSegs) * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const absSin = Math.abs(sinT);
    const prowPinch = 1 - 0.3 * Math.pow(absSin, 1.5);
    const rx = 0.134 * prowPinch;
    const rz = sinT >= 0 ? 0.233 : 0.213;
    const yBot = -0.018 * sinT * sinT - 0.004;
    const sideLift = 0.046 + 0.044 * (1 - Math.pow(absSin, 1.35));

    for (let j = 0; j <= bVSegs; j++) {
      const t = j / bVSegs;
      const outBulge = 1 + 0.05 * Math.sin(t * Math.PI) - 0.08 * t;
      bPos[bp] = cosT * rx * outBulge;
      bPos[bp + 1] = yBot + t * sideLift;
      bPos[bp + 2] = sinT * rz * outBulge;

      tmp.copy(cCurtain);
      if (t > 0.82) {
        tmp.lerp(cTrim, 0.94);
      } else if (t < 0.2) {
        tmp.lerp(cCrease, 0.35);
      }
      bCol[bp] = tmp.r;
      bCol[bp + 1] = tmp.g;
      bCol[bp + 2] = tmp.b;
      bp += 3;
    }
  }
  for (let i = 0; i < bUSegs; i++) {
    for (let j = 0; j < bVSegs; j++) {
      const a = i * (bVSegs + 1) + j;
      const b = (i + 1) * (bVSegs + 1) + j;
      bIdx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const curtainGeo = new THREE.BufferGeometry();
  curtainGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
  curtainGeo.setAttribute('color', new THREE.BufferAttribute(bCol, 3));
  curtainGeo.setIndex(bIdx);
  curtainGeo.computeVertexNormals();
  const curtain = new THREE.Mesh(curtainGeo, woolMat);
  curtain.castShadow = true;
  cap.add(curtain);

  const star = createSovietStarBadge(starRadius);
  star.position.set(0, 0.072, 0.222);
  star.rotation.x = -0.14;
  cap.add(star);

  return cap;
}

// ============================================================================
// 5. AMUR TIGER MARSHAL — GUARDS PEAKED OFFICER CAP (IS-3, KV-5, T-35 LANDSHIP)
// ============================================================================
export function buildPlushSovietTiger() {
  const head = new THREE.Group();

  const r0 = 0.345;
  const geo = new THREE.SphereGeometry(r0, 64, 48);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const cCoat = new THREE.Color(0xe07a2f); // Warm burnt-orange Amur tiger coat
  const cDeep = new THREE.Color(0xb8581a); // Deeper sienna shading along nape & lower jaw
  const cCream = new THREE.Color(0xfbf4e4); // Crisp snow-cream muzzle, cheeks & eyebrow spots
  const cStripe = new THREE.Color(0x261d17); // Bold dark-charcoal Siberian tiger stripes
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const nx = x / r0;
    const ny = y / r0;
    const nz = z / r0;

    // Chubby Amur tiger cheek fluff & broad noble big-cat skull
    const cheekFluff = Math.exp(-Math.pow((ny + 0.2) / 0.34, 2)) * 0.22;
    const ruffPuff =
      Math.exp(-Math.pow((Math.abs(nx) - 0.88) / 0.24, 2)) *
      Math.exp(-Math.pow((ny + 0.22) / 0.28, 2)) *
      0.026;
    x *= 1.04 + cheekFluff;
    x += Math.sign(nx) * ruffPuff;
    y *= 0.94;

    if (nz > 0.18) {
      // Broad plush feline muzzle + twin whisker pads
      const muzzle =
        Math.exp(-Math.pow(nx / 0.52, 2)) *
        Math.exp(-Math.pow((ny + 0.18) / 0.38, 2)) *
        Math.pow((nz - 0.18) / 0.82, 0.82);
      z += muzzle * 0.125;

      const whiskerPad =
        Math.exp(-Math.pow((Math.abs(nx) - 0.24) / 0.22, 2)) *
        Math.exp(-Math.pow((ny + 0.24) / 0.22, 2)) *
        Math.max(0, nz - 0.36);
      z += whiskerPad * 0.036;

      // Soft recessed eye dimples
      const eyeSocket =
        Math.exp(-Math.pow((Math.abs(nx) - 0.43) / 0.19, 2)) *
        Math.exp(-Math.pow((ny - 0.14) / 0.19, 2)) *
        Math.max(0, nz - 0.32);
      z -= eyeSocket * 0.024;
    }

    pos.setXYZ(i, x, y, z);

    // Base burnt-orange tiger coat with subtle nape warmth
    tmp.copy(cCoat);
    if (nz < -0.15) {
      tmp.lerp(cDeep, Math.min(0.42, (-nz - 0.15) * 0.48));
    }

    // Crisp snow-cream muzzle, chin, lower cheek ruffs & iconic tiger eyebrow spots
    const muzzleCream =
      Math.exp(-Math.pow(nx / 0.64, 2)) *
      Math.exp(-Math.pow((ny + 0.28) / 0.42, 2)) *
      smoothstep01((nz - 0.18) / 0.46);
    const cheekRuffCream =
      smoothstep01((Math.abs(nx) - 0.56) / 0.24) *
      Math.exp(-Math.pow((ny + 0.24) / 0.3, 2)) *
      smoothstep01((nz + 0.18) / 0.45);
    const browSpot =
      Math.exp(-Math.pow((Math.abs(nx) - 0.33) / 0.16, 2)) *
      Math.exp(-Math.pow((ny - 0.36) / 0.12, 2)) *
      smoothstep01((nz - 0.45) / 0.35);
    const underEyeCream =
      Math.exp(-Math.pow((Math.abs(nx) - 0.44) / 0.2, 2)) *
      Math.exp(-Math.pow((ny - 0.04) / 0.13, 2)) *
      smoothstep01((nz - 0.4) / 0.35);
    const creamAmt = Math.min(
      1,
      Math.max(muzzleCream * 0.96, cheekRuffCream * 0.92, browSpot * 0.94, underEyeCream * 0.72)
    );
    tmp.lerp(cCream, creamAmt);

    // Bold dark-charcoal tiger stripes across forehead, cheeks, temples & side ruffs
    let stripeAmt = 0;

    // 1. Forehead horizontal tiger bars + central vertical "King / 王" bridge bar
    if (nz > 0.22 && ny > 0.18 && ny < 0.86 && Math.abs(nx) < 0.46) {
      const fFade =
        (1 - smoothstep01((Math.abs(nx) - 0.18) / 0.28)) *
        smoothstep01((ny - 0.18) / 0.1) *
        (1 - smoothstep01((ny - 0.74) / 0.12));
      const hBars = Math.pow(Math.max(0, Math.cos((ny - 0.34) * 24.0)), 4.2);
      const centerBar = Math.exp(-Math.pow(nx / 0.062, 2)) * smoothstep01((ny - 0.2) / 0.14);
      stripeAmt = Math.max(stripeAmt, Math.max(hBars * 0.96, centerBar * 0.9) * fFade);
    }

    // 2. Bold sweeping cheek & side-ruff tiger stripes on both sides
    if (Math.abs(nx) > 0.34 && nz > -0.45 && ny > -0.52 && ny < 0.45) {
      const sideMask =
        smoothstep01((Math.abs(nx) - 0.34) / 0.18) *
        smoothstep01((nz + 0.45) / 0.35) *
        (1 - smoothstep01((nz - 0.68) / 0.22));
      const waveY = ny + 0.14 * Math.abs(nx) - 0.1 * nz;
      const cheekBands = Math.pow(Math.max(0, Math.sin(waveY * 19.5)), 4.8);
      stripeAmt = Math.max(stripeAmt, cheekBands * sideMask * 0.96);
    }

    // 3. Temple & crown stripes arching back toward the ears
    if (ny > 0.12 && Math.abs(nx) > 0.26 && nz > -0.65 && nz < 0.58) {
      const templeMask =
        smoothstep01((ny - 0.12) / 0.16) *
        smoothstep01((Math.abs(nx) - 0.26) / 0.18) *
        (1 - smoothstep01((ny - 0.72) / 0.16));
      const templeBars = Math.pow(Math.max(0, Math.cos((nz * 1.15 - ny * 0.45) * 16.0)), 5.0);
      stripeAmt = Math.max(stripeAmt, templeBars * templeMask * 0.9);
    }

    // Keep nose bridge and inner cream whisker pads cleanly clear of stripes
    const muzzleClear =
      Math.exp(-Math.pow(nx / 0.34, 2)) *
      Math.exp(-Math.pow((ny + 0.2) / 0.32, 2)) *
      smoothstep01((nz - 0.52) / 0.25);
    stripeAmt *= 1 - muzzleClear;
    tmp.lerp(cStripe, Math.min(0.95, stripeAmt));

    // Cute stitched plush smile + vertical philtrum under the nose
    if (nz > 0.76 && Math.abs(nx) < 0.24 && ny < -0.22 && ny > -0.46) {
      const stem = Math.abs(nx) < 0.022 && ny > -0.35 ? 1 - Math.abs(nx) / 0.022 : 0;
      const smileY = -0.37 + Math.pow((Math.abs(nx) - 0.1) * 2.2, 2) * 0.12;
      const smileCurve = Math.abs(ny - smileY) < 0.022 ? 1 - Math.abs(ny - smileY) / 0.022 : 0;
      tmp.lerp(cStripe, Math.max(stem * 0.52, smileCurve * 0.62));
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const skull = new THREE.Mesh(
    geo,
    getPlushMaterial(0xffffff, { vertexColors: true, roughness: 0.94, bumpScale: 0.0085 })
  );
  skull.castShadow = true;
  skull.receiveShadow = true;
  head.add(skull);

  // Warm pink-brown plush tiger nose
  const nose = createPlushNoseMesh(0.064, 0x9e524b);
  nose.position.set(0, -0.044, 0.452);
  head.add(nose);

  // Glossy dark-amber safety eyes with crisp catchlights
  addSafetyEyes(head, { x: 0.148, y: 0.052, z: 0.296, radius: 0.048, color: 0x1a120a });

  // Sculpted rounded tiger ears with dark-charcoal backs, cream inner fuzz & iconic white ear-back spots!
  const spotMat = getPlushMaterial(0xfbf4e4, { roughness: 0.94, bumpScale: 0.005 });
  const spotGeo = new THREE.SphereGeometry(0.036, 12, 10);
  spotGeo.scale(1.12, 0.85, 0.35);

  for (const side of [-1, 1]) {
    const earGroup = new THREE.Group();
    // Seated cleanly below & outside the Guards cap band so ears never clip the red band or side buttons
    earGroup.position.set(side * 0.282, 0.162, -0.062);
    earGroup.rotation.set(0.06, side * 0.16, -side * 0.66);

    const ear = createSculptedPlushEarMesh({
      height: 0.168,
      width: 0.128,
      thickness: 0.062,
      outerHex: 0x221a15,
      innerHex: 0xf7e6cf,
      taperPow: 0.36,
      tipTaper: 0.32,
      backCurve: 0.012,
      rimHighlightHex: 0xe07a2f,
    });
    earGroup.add(ear);

    // Signature white tiger "ocelli" spot on the dark back of each ear
    const spot = new THREE.Mesh(spotGeo, spotMat);
    spot.position.set(0, 0.098, -0.044);
    earGroup.add(spot);

    head.add(earGroup);
  }

  // Iconic Soviet Guards Peaked Officer Cap (`furazhka`) tilted jauntily on the tiger's crown
  const guardsCap = buildGuardsPeakedCap();
  guardsCap.position.set(0.01, 0.33, 0.018);
  guardsCap.rotation.set(-0.07, 0.04, -0.075);
  head.add(guardsCap);

  // Crimson-trimmed Guards officer collar scarf & olive uniform shoulders
  addPlushNeckScarf(head, { y: -0.27, radius: 0.245, tube: 0.07, colorHex: 0x425032, shoulderHex: 0xe07a2f });
  const trimMat = makeStyledMaterial(0xb22222, { roughness: 0.68, metalness: 0.06 });
  const collarTrim = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.019, 10, 36), trimMat);
  collarTrim.rotation.x = Math.PI / 2;
  collarTrim.position.set(0, -0.236, 0.012);
  head.add(collarTrim);

  return head;
}

// ============================================================================
// 6. TAIGA SABLE SCOUT — TANKER BERET & GOGGLES (BA-64B SCOUT CAR, T-70M)
// ============================================================================
export function buildPlushSovietSable() {
  const head = new THREE.Group();

  const r0 = 0.315;
  const geo = new THREE.SphereGeometry(r0, 56, 42);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const cCoat = new THREE.Color(0x5d3b26); // Rich chestnut-chocolate Siberian sable coat
  const cWarm = new THREE.Color(0x764c31); // Subtle bronze-sable temple sheen
  const cMask = new THREE.Color(0x331f14); // Dark espresso mask & nose-bridge shadow
  const cBib = new THREE.Color(0xf2d7a7); // Luminous golden-cream sable throat/muzzle bib
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const nx = x / r0;
    const ny = y / r0;
    const nz = z / r0;

    // Alert, slightly sleeker mustelid crown with cute rounded scout cheeks
    const crownTaper = ny > 0.15 ? 1 - (ny - 0.15) * 0.1 : 1;
    const cheekSwell = Math.exp(-Math.pow((ny + 0.16) / 0.38, 2)) * 0.13;
    x *= (0.99 + cheekSwell) * crownTaper;
    y *= 0.94;

    if (nz > 0.16) {
      // Slightly pointed curious pine-marten / sable snout!
      const snout =
        Math.exp(-Math.pow(nx / 0.44, 2)) *
        Math.exp(-Math.pow((ny + 0.16) / 0.35, 2)) *
        Math.pow((nz - 0.16) / 0.84, 0.78);
      z += snout * 0.155;
      y += snout * 0.008;

      const eyeSocket =
        Math.exp(-Math.pow((Math.abs(nx) - 0.42) / 0.19, 2)) *
        Math.exp(-Math.pow((ny - 0.14) / 0.19, 2)) *
        Math.max(0, nz - 0.3);
      z -= eyeSocket * 0.023;
    }

    pos.setXYZ(i, x, y, z);

    tmp.copy(cCoat);
    // Warm sable sheen across temples and cheeks
    const warmCheek = Math.exp(-Math.pow((Math.abs(nx) - 0.58) / 0.32, 2)) * smoothstep01((nz + 0.1) / 0.6);
    tmp.lerp(cWarm, warmCheek * 0.35);

    // Dark espresso mustelid mask across eyes, upper nose bridge & forehead crown
    const eyeMask =
      Math.exp(-Math.pow((Math.abs(nx) - 0.36) / 0.24, 2)) *
      Math.exp(-Math.pow((ny - 0.12) / 0.22, 2)) *
      smoothstep01((nz - 0.25) / 0.35);
    const bridgeMask =
      Math.exp(-Math.pow(nx / 0.22, 2)) *
      smoothstep01((ny + 0.12) / 0.25) *
      (1 - smoothstep01((ny - 0.45) / 0.25)) *
      smoothstep01((nz - 0.4) / 0.3);
    tmp.lerp(cMask, Math.min(0.88, Math.max(eyeMask * 0.82, bridgeMask * 0.72)));

    // Signature luminous warm golden-cream sable throat & lower muzzle bib
    const throatBib =
      Math.exp(-Math.pow(nx / 0.74, 2)) *
      smoothstep01((-ny - 0.06) / 0.24) *
      smoothstep01((nz - 0.02) / 0.4);
    const lowerCheekCream =
      Math.exp(-Math.pow((Math.abs(nx) - 0.38) / 0.26, 2)) *
      Math.exp(-Math.pow((ny + 0.2) / 0.26, 2)) *
      smoothstep01((nz - 0.2) / 0.38);
    tmp.lerp(cBib, Math.min(0.98, Math.max(throatBib * 0.98, lowerCheekCream * 0.88)));

    // Cute subtle dark smile under the button nose
    if (nz > 0.78 && Math.abs(nx) < 0.2 && ny < -0.22 && ny > -0.42) {
      const smileY = -0.34 + Math.pow((Math.abs(nx) - 0.085) * 2.4, 2) * 0.1;
      const dist = Math.abs(ny - smileY);
      if (dist < 0.02) tmp.lerp(cMask, (1 - dist / 0.02) * 0.58);
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const skull = new THREE.Mesh(
    geo,
    getPlushMaterial(0xffffff, { vertexColors: true, roughness: 0.93, bumpScale: 0.0085 })
  );
  skull.castShadow = true;
  skull.receiveShadow = true;
  head.add(skull);

  // Dark espresso button nose at the tip of the curious scout snout
  const nose = createPlushNoseMesh(0.048, 0x18110d);
  nose.position.set(0, -0.04, 0.455);
  head.add(nose);

  // Bright glossy dark safety eyes
  addSafetyEyes(head, { x: 0.132, y: 0.048, z: 0.272, radius: 0.045, color: 0x0e0907 });

  // Alert rounded sable ears set cleanly below the beret rim with dark espresso backs & warm cream inner fuzz
  for (const side of [-1, 1]) {
    const ear = createSculptedPlushEarMesh({
      height: 0.175,
      width: 0.122,
      thickness: 0.054,
      outerHex: 0x331f14,
      innerHex: 0xf4deb6,
      taperPow: 0.48,
      tipTaper: 0.52,
      backCurve: 0.015,
      rimHighlightHex: 0x8f6642,
    });
    ear.position.set(side * 0.252, 0.128, -0.045);
    ear.rotation.set(-0.02, side * 0.18, -side * 0.68);
    head.add(ear);
  }

  // Jaunty tilted dark-charcoal Armored Recon Beret / Soft Tanker Cap + crimson piping + goggles + Red Star!
  const beretGroup = new THREE.Group();
  beretGroup.position.set(0.014, 0.268, 0.012);
  beretGroup.rotation.set(-0.08, 0.04, -0.14);

  const beretMat = makeStyledMaterial(0x2b3033, { roughness: 0.88, metalness: 0.04 });
  const cuffMat = makeStyledMaterial(0x1b1e20, { roughness: 0.72, metalness: 0.1 });
  const pipeMat = makeStyledMaterial(0xb82924, { roughness: 0.62, metalness: 0.05 });

  // Sculpted draped soft wool beret crown slouching jauntily toward the right side (+X)
  const beretGeo = new THREE.SphereGeometry(0.258, 36, 22);
  const bPos = beretGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    let bx = bPos.getX(i);
    let by = bPos.getY(i);
    let bz = bPos.getZ(i);
    const ux = bx / 0.258;
    const uy = by / 0.258;
    const uz = bz / 0.258;

    // Soft flat mushroom beret drape: tuck lower rim cleanly into headband, flare mid-crown, slouch toward +X
    by *= uy >= 0 ? 0.46 : 0.22;
    const midFlare = 1.0 + 0.15 * Math.exp(-Math.pow((uy - 0.14) / 0.44, 2));
    bx *= midFlare * 1.05;
    bz *= midFlare * 1.02;

    // Jaunty asymmetric drape slouching gently to the right (+X)
    const slouch = smoothstep01((ux + 0.25) / 1.25);
    by -= slouch * 0.026;
    bx += slouch * 0.032;
    if (uy > 0.2 && uz > 0.1) {
      by += smoothstep01((uz - 0.1) / 0.8) * 0.022;
    }

    bPos.setXYZ(i, bx, by + 0.072, bz);
  }
  beretGeo.computeVertexNormals();
  const beretCrown = new THREE.Mesh(beretGeo, beretMat);
  beretCrown.castShadow = true;
  beretCrown.receiveShadow = true;
  beretGroup.add(beretCrown);

  // Classic tiny wool beret stem nub at top center
  const beretNub = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.015, 0.024, 10), beretMat);
  beretNub.position.set(0.015, 0.194, -0.005);
  beretNub.rotation.z = -0.18;
  beretGroup.add(beretNub);

  // Fitted dark headband cuff + crisp crimson piping edge
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.214, 0.222, 0.058, 32), cuffMat);
  cuff.position.y = 0.012;
  cuff.castShadow = true;
  beretGroup.add(cuff);

  const piping = new THREE.Mesh(new THREE.TorusGeometry(0.224, 0.0115, 10, 36), pipeMat);
  piping.rotation.x = Math.PI / 2;
  piping.position.y = -0.014;
  beretGroup.add(piping);

  // Tanker goggles perched proudly on the front brow/cuff with full lenses visible from front & side
  const goggles = buildTankerGoggles({ strapHex: 0x1e2022, rimHex: 0x8a795d, lensHex: 0x74b4cc });
  goggles.position.set(0, -0.004, 0.028);
  goggles.rotation.x = -0.04;
  goggles.scale.setScalar(0.84);
  beretGroup.add(goggles);

  // Crisp 3D Soviet Red Star pinned cleanly on the outer front face of the beret crown above the goggles
  const star = createSovietStarBadge(0.044);
  star.position.set(-0.045, 0.098, 0.282);
  star.rotation.set(-0.34, -0.16, 0.08);
  beretGroup.add(star);

  head.add(beretGroup);

  // Olive scout neck scarf + luminous golden-cream throat bib peeking warmly above & below the scarf!
  addPlushNeckScarf(head, { y: -0.258, radius: 0.218, tube: 0.06, colorHex: 0x4b5734, shoulderHex: 0x5d3b26 });
  const bibPatch = new THREE.Mesh(
    new THREE.SphereGeometry(0.155, 18, 14),
    getPlushMaterial(0xf4dca8, { roughness: 0.94, bumpScale: 0.006 })
  );
  bibPatch.scale.set(0.92, 0.78, 0.62);
  bibPatch.position.set(0, -0.225, 0.195);
  head.add(bibPatch);

  return head;
}

// ============================================================================
// 7. FLAK OTTER GUNNER — PILOTKA & BAKELITE RADIO HEADSET (SU-76M, ZSU-37)
// ============================================================================
export function buildPlushSovietOtter() {
  const head = new THREE.Group();

  const r0 = 0.32;
  const geo = new THREE.SphereGeometry(r0, 56, 42);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const cCoat = new THREE.Color(0x7c583c); // Warm caramel-brown river otter coat
  const cDeep = new THREE.Color(0x5d4029); // Deeper chestnut crown & nape shading
  const cCream = new THREE.Color(0xf0e1c6); // Plump pale-cream whisker-pad cheeks & chin
  const cMouth = new THREE.Color(0x3a2419); // Stitched otter smile & subtle whisker dots
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const nx = x / r0;
    const ny = y / r0;
    const nz = z / r0;

    // Adorable chubby wide river-otter head silhouette
    const jowlFull = Math.exp(-Math.pow((ny + 0.18) / 0.4, 2)) * 0.14;
    x *= 1.06 + jowlFull;
    y *= 0.91;

    if (nz > 0.18) {
      // Short broad rounded otter muzzle
      const snout =
        Math.exp(-Math.pow(nx / 0.58, 2)) *
        Math.exp(-Math.pow((ny + 0.18) / 0.4, 2)) *
        Math.pow((nz - 0.18) / 0.82, 0.85);
      z += snout * 0.105;

      // Signature plump wide otter whisker-pad cheeks bulging on both sides of the muzzle!
      for (const side of [-1, 1]) {
        const dx = (nx - side * 0.34) / 0.28;
        const dy = (ny + 0.24) / 0.24;
        const pad = Math.exp(-(dx * dx + dy * dy) * 1.45) * Math.max(0, nz - 0.3);
        z += pad * 0.052;
        x += side * pad * 0.032;
      }

      // Soft recessed eye dimples
      const eyeSocket =
        Math.exp(-Math.pow((Math.abs(nx) - 0.42) / 0.18, 2)) *
        Math.exp(-Math.pow((ny - 0.16) / 0.18, 2)) *
        Math.max(0, nz - 0.32);
      z -= eyeSocket * 0.022;
    }

    pos.setXYZ(i, x, y, z);

    tmp.copy(cCoat);
    if (ny > 0.25 || nz < -0.1) {
      const crownDark = Math.max(0, (ny - 0.25) * 0.45) + Math.max(0, (-nz - 0.1) * 0.35);
      tmp.lerp(cDeep, Math.min(0.45, crownDark));
    }

    // Wide pale-cream whisker-pad cheeks, muzzle underside & lower face mask
    const cheekMask =
      Math.exp(-Math.pow(nx / 0.82, 2)) *
      Math.exp(-Math.pow((ny + 0.28) / 0.42, 2)) *
      smoothstep01((nz - 0.08) / 0.46);
    const padGlow =
      Math.exp(-Math.pow((Math.abs(nx) - 0.34) / 0.3, 2)) *
      Math.exp(-Math.pow((ny + 0.22) / 0.28, 2)) *
      smoothstep01((nz - 0.25) / 0.38);
    tmp.lerp(cCream, Math.min(0.96, Math.max(cheekMask * 0.94, padGlow * 0.92)));

    // Cute stitched "w" otter smile & tiny whisker dots on the cream pads
    if (nz > 0.72 && Math.abs(nx) < 0.26 && ny < -0.2 && ny > -0.48) {
      const stem = Math.abs(nx) < 0.022 && ny > -0.35 ? 1 - Math.abs(nx) / 0.022 : 0;
      const smileY = -0.37 + Math.pow((Math.abs(nx) - 0.105) * 2.1, 2) * 0.11;
      const smileCurve = Math.abs(ny - smileY) < 0.022 ? 1 - Math.abs(ny - smileY) / 0.022 : 0;
      tmp.lerp(cMouth, Math.max(stem * 0.5, smileCurve * 0.6));
    }
    if (nz > 0.62 && Math.abs(nx) > 0.24 && Math.abs(nx) < 0.52 && ny < -0.14 && ny > -0.32) {
      const dotWave =
        Math.pow(Math.max(0, Math.cos((Math.abs(nx) - 0.32) * 32)), 14) *
        Math.pow(Math.max(0, Math.cos((ny + 0.23) * 34)), 14);
      tmp.lerp(cMouth, dotWave * 0.42);
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const skull = new THREE.Mesh(
    geo,
    getPlushMaterial(0xffffff, { vertexColors: true, roughness: 0.94, bumpScale: 0.0085 })
  );
  skull.castShadow = true;
  skull.receiveShadow = true;
  head.add(skull);

  // Wide dark-espresso diamond plush otter nose
  const nose = createPlushNoseMesh(0.062, 0x1c1410);
  nose.scale.set(1.22, 0.86, 0.82);
  nose.position.set(0, -0.032, 0.415);
  head.add(nose);

  // Bright glossy dark safety eyes
  addSafetyEyes(head, { x: 0.144, y: 0.052, z: 0.276, radius: 0.044, color: 0x0b0807 });

  // Tiny cute rounded otter ears set slightly lower on the head sides (tucked cleanly behind the earcup yoke!)
  for (const side of [-1, 1]) {
    const ear = createSculptedPlushEarMesh({
      height: 0.098,
      width: 0.084,
      thickness: 0.044,
      outerHex: 0x6a4931,
      innerHex: 0xe6cfaf,
      taperPow: 0.28,
      tipTaper: 0.25,
      backCurve: 0.008,
    });
    ear.position.set(side * 0.292, 0.105, -0.078);
    ear.rotation.set(0.04, side * 0.14, -side * 0.76);
    head.add(ear);
  }

  // 1. Crisp olive Field Cap (`pilotka`) with dark trim & 3D Red Star badge perched forward on the crown
  const pilotka = buildFieldPilotka({
    woolHex: 0x54603a,
    creaseHex: 0x323a21,
    ridgeHex: 0x6a784a,
    trimHex: 0x262c1c,
    starRadius: 0.042,
  });
  pilotka.scale.setScalar(0.92);
  pilotka.position.set(0.012, 0.244, 0.068);
  pilotka.rotation.set(0.09, 0.1, -0.07);
  head.add(pilotka);

  // 2. Chunky WWII Bakelite AA-Gunner Radio Headset (twin-rail spring-steel headband + bakelite earcups + brass boom mic!)
  const headset = new THREE.Group();
  const steelMat = makeStyledMaterial(0x31363c, { roughness: 0.34, metalness: 0.72 });
  const bakeliteMat = makeStyledMaterial(0x1f2125, { roughness: 0.3, metalness: 0.18 });
  const rubberMat = makeStyledMaterial(0x141518, { roughness: 0.88, metalness: 0.04 });
  const brassMat = makeStyledMaterial(0xd8ae44, { roughness: 0.28, metalness: 0.74 });
  const grilleMat = makeStyledMaterial(0x28241e, { roughness: 0.65, metalness: 0.35 });

  // Curved twin-rail spring-steel headband arching cleanly around the otter ears & behind the pilotka crest!
  const makeHeadbandCurve = (zOff) =>
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.362, 0.095, -0.025 + zOff * 0.35),
      new THREE.Vector3(-0.372, 0.188, -0.068 + zOff * 0.65),
      new THREE.Vector3(-0.285, 0.312, -0.118 + zOff * 0.9),
      new THREE.Vector3(-0.145, 0.382, -0.142 + zOff),
      new THREE.Vector3(0.0, 0.402, -0.148 + zOff),
      new THREE.Vector3(0.145, 0.382, -0.142 + zOff),
      new THREE.Vector3(0.285, 0.312, -0.118 + zOff * 0.9),
      new THREE.Vector3(0.372, 0.188, -0.068 + zOff * 0.65),
      new THREE.Vector3(0.362, 0.095, -0.025 + zOff * 0.35),
    ]);

  const railFront = new THREE.Mesh(new THREE.TubeGeometry(makeHeadbandCurve(0.012), 36, 0.0056, 8, false), steelMat);
  railFront.castShadow = true;
  const railRear = new THREE.Mesh(new THREE.TubeGeometry(makeHeadbandCurve(-0.012), 36, 0.0056, 8, false), steelMat);
  railRear.castShadow = true;
  const crownBridge = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.014, 0.036), bakeliteMat);
  crownBridge.position.set(0, 0.402, -0.148);
  headset.add(railFront, railRear, crownBridge);

  // Twin chunky dark rounded bakelite earcups resting snugly over the lower ears
  const cushionGeo = new THREE.TorusGeometry(0.058, 0.016, 12, 24);
  cushionGeo.rotateY(Math.PI / 2);
  const cupBodyGeo = new THREE.CylinderGeometry(0.064, 0.068, 0.028, 22);
  cupBodyGeo.rotateZ(Math.PI / 2);
  const cupDomeGeo = new THREE.SphereGeometry(0.064, 20, 14);
  cupDomeGeo.scale(0.42, 1.0, 1.0);
  const studGeo = new THREE.CylinderGeometry(0.014, 0.016, 0.012, 12);
  studGeo.rotateZ(Math.PI / 2);
  const yokeGeo = new THREE.CylinderGeometry(0.009, 0.011, 0.044, 10);

  for (const side of [-1, 1]) {
    const cup = new THREE.Group();
    cup.position.set(side * 0.354, 0.034, -0.025);
    cup.rotation.set(0, side * 0.14, side * 0.1);

    const cushion = new THREE.Mesh(cushionGeo, rubberMat);
    cushion.position.x = -side * 0.009;
    cup.add(cushion);

    const body = new THREE.Mesh(cupBodyGeo, bakeliteMat);
    body.position.x = side * 0.008;
    body.castShadow = true;
    cup.add(body);

    const dome = new THREE.Mesh(cupDomeGeo, bakeliteMat);
    dome.position.x = side * 0.02;
    dome.castShadow = true;
    cup.add(dome);

    const stud = new THREE.Mesh(studGeo, brassMat);
    stud.position.x = side * 0.045;
    cup.add(stud);

    const yoke = new THREE.Mesh(yokeGeo, steelMat);
    yoke.position.set(side * 0.008, 0.064, 0);
    cup.add(yoke);

    headset.add(cup);
  }

  // Tiny brass AA-gunner boom mic curving cleanly from left (+X) earcup toward the otter's cheek/mouth
  const boomCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.365, 0.012, -0.012),
    new THREE.Vector3(0.355, -0.055, 0.115),
    new THREE.Vector3(0.285, -0.095, 0.275),
    new THREE.Vector3(0.155, -0.105, 0.378),
  ]);
  const boomArm = new THREE.Mesh(new THREE.TubeGeometry(boomCurve, 22, 0.0062, 8, false), steelMat);
  boomArm.castShadow = true;
  headset.add(boomArm);

  const micGroup = new THREE.Group();
  micGroup.position.set(0.142, -0.106, 0.386);
  micGroup.rotation.set(0.15, -0.52, 0.22);
  const micBody = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.019, 0.04, 14), brassMat);
  micBody.rotation.z = Math.PI / 2;
  micBody.castShadow = true;
  const micFace = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.008, 12), grilleMat);
  micFace.rotation.z = Math.PI / 2;
  micFace.position.x = -0.019;
  micGroup.add(micBody, micFace);
  headset.add(micGroup);

  // Coiled radio cord stub trailing neatly from left (+X) earcup into the collar scarf
  const cordPts = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const bx = 0.356 + (0.24 - 0.356) * Math.pow(t, 1.15);
    const by = -0.032 + (-0.23 - -0.032) * t;
    const bz = -0.035 + Math.sin(t * Math.PI) * 0.018;
    const r = 0.0095 * Math.pow(Math.sin(t * Math.PI), 0.45);
    const ang = t * Math.PI * 2 * 4.5;
    cordPts.push(new THREE.Vector3(bx + Math.cos(ang) * r, by, bz + Math.sin(ang) * r));
  }
  const radioCord = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cordPts), 48, 0.0038, 7, false),
    rubberMat
  );
  headset.add(radioCord);

  head.add(headset);

  // Warm knitted olive-brown neck scarf
  addPlushNeckScarf(head, { y: -0.252, radius: 0.225, tube: 0.068, colorHex: 0x575238, shoulderHex: 0x7c583c });
  return head;
}
