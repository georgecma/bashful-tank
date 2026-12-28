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
