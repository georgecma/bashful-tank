import * as THREE from 'three';
import { makeStyledMaterial } from '../../engine/scene.js';
import { addBalkenkreuz, createSideExtrudeGeo } from './shared.js';
import { buildOwlHead } from './critters/squirrelAndOwl.js';

// ============================================================================
// WWII GERMAN JUNKERS Ju 87 G-2 "KANONENVOGEL" STUKA (KURSK, JULY 1943)
// Scale: 1.65 m/unit (1:1 parity with Il-2M3 Shturmovik & KV-2 battlefield scale)
//   Real specs:  15.00 m extended wingspan × 11.50 m length × 3.95 m height
//   Game units:   9.08 u wingspan         ×  6.98 u length (+Z forward, +Y up)
// ============================================================================

let _stukaUpperWingTex = null;
let _stukaLowerWingTex = null;
let _stukaSplinterTex = null;

/**
 * Draws a crisp Luftwaffe Balkenkreuz (white outer L-brackets framing a bold black cross)
 * directly onto a 2D canvas so wing markings sit flush across dihedral angles with zero z-fighting.
 */
function drawCanvasBalkenkreuz(ctx, cx, cy, sizeW, sizeH = sizeW) {
  const halfW = sizeW * 0.5;
  const halfH = sizeH * 0.5;
  const armOuterW = sizeW * 0.44;
  const armOuterH = sizeH * 0.44;
  const armInnerW = sizeW * 0.28;
  const armInnerH = sizeH * 0.28;
  const bracketW = sizeW * 0.08;
  const bracketH = sizeH * 0.08;

  ctx.save();
  ctx.translate(cx, cy);

  // Subtle dark outer hairline border
  ctx.fillStyle = '#181a18';
  ctx.fillRect(-armOuterW * 0.5 - 1.5, -halfH - 1.5, armOuterW + 3, sizeH + 3);
  ctx.fillRect(-halfW - 1.5, -armOuterH * 0.5 - 1.5, sizeW + 3, armOuterH + 3);

  // Crisp off-white outer Balkenkreuz brackets
  ctx.fillStyle = '#f2eee2';
  ctx.fillRect(-armOuterW * 0.5, -halfH, armOuterW, sizeH);
  ctx.fillRect(-halfW, -armOuterH * 0.5, sizeW, armOuterH);

  // Bold black Luftwaffe inner cross
  ctx.fillStyle = '#171918';
  ctx.fillRect(-armInnerW * 0.5, -halfH + bracketH * 0.35, armInnerW, sizeH - bracketH * 0.7);
  ctx.fillRect(-halfW + bracketW * 0.35, -armInnerH * 0.5, sizeW - bracketW * 0.7, armInnerH);

  ctx.restore();
}

/**
 * Dedicated 1024×256 Luftwaffe RLM 70/71 upper-wing splinter camo texture:
 * Hard-edged geometric RLM 70 Schwarzgrün (#2b3428) + RLM 71 Dunkelgrün (#425236)
 * splinter bands, riveted panel & flap seams, plus crisp Balkenkreuz on BOTH outer wings.
 */
function getStukaUpperWingTexture() {
  if (_stukaUpperWingTex) return _stukaUpperWingTex;
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Base coat: RLM 71 Dunkelgrün (Dark Olive Green — crisp contrast vs RLM 70 in 2.5D view)
  ctx.fillStyle = '#4e633d';
  ctx.fillRect(0, 0, w, h);

  // Hard-edged geometric RLM 70 Schwarzgrün (Black-Green) Luftwaffe splinter polygons
  ctx.fillStyle = '#232e21';
  const drawPoly = (pts) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fill();
  };

  // Authentic asymmetric straight-edged Luftwaffe splinter pattern across left & right wings
  drawPoly([[0, 0], [118, 0], [72, h], [0, h]]);
  drawPoly([[195, 0], [340, 0], [392, 138], [285, h], [156, h]]);
  drawPoly([[430, 0], [548, 0], [592, 118], [496, h], [408, 162]]);
  drawPoly([[636, 0], [774, 0], [830, h], [684, h], [608, 128]]);
  drawPoly([[895, 0], [w, 0], [w, h], [940, h]]);

  // Subtle sun-faded panel center highlight along leading-edge metal skin
  ctx.fillStyle = 'rgba(112, 132, 92, 0.12)';
  ctx.fillRect(0, 12, w, 46);

  // Crisp riveted aluminum wing rib & inspection hatch seams
  ctx.strokeStyle = 'rgba(14, 18, 13, 0.34)';
  ctx.lineWidth = 2;
  for (let x = 64; x < w; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  // Main spar & trailing-edge flap/aileron line
  ctx.beginPath();
  ctx.moveTo(0, h * 0.32);
  ctx.lineTo(w, h * 0.32);
  ctx.moveTo(0, h * 0.76);
  ctx.lineTo(w, h * 0.76);
  ctx.stroke();

  // Crisp white-and-black Luftwaffe Balkenkreuz on BOTH upper outer wings
  // Aspect-corrected (112.8 px/u in X vs 133.3 px/u in Z -> 88×104 px = exact 0.78×0.78 u square!)
  drawCanvasBalkenkreuz(ctx, w * 0.21, h * 0.54, 88, 104);
  drawCanvasBalkenkreuz(ctx, w * 0.79, h * 0.54, 88, 104);

  _stukaUpperWingTex = new THREE.CanvasTexture(canvas);
  _stukaUpperWingTex.colorSpace = THREE.SRGBColorSpace;
  return _stukaUpperWingTex;
}

/**
 * Dedicated 1024×256 Luftwaffe lower-wing texture:
 * RLM 65 Hellblau sky-blue base + crisp Kursk 1943 RLM 04 Yellow wingtip undersides
 * + underwing Balkenkreuz markings inboard of the yellow wingtips.
 */
function getStukaLowerWingTexture() {
  if (_stukaLowerWingTex) return _stukaLowerWingTex;
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Base coat: RLM 65 Hellblau (Sky Blue)
  ctx.fillStyle = '#7eb1cc';
  ctx.fillRect(0, 0, w, h);

  // Eastern Front (Kursk, July 1943) RLM 04 Yellow quick-ID wingtip undersides
  ctx.fillStyle = '#e8be32';
  ctx.fillRect(0, 0, w * 0.145, h);
  ctx.fillRect(w * 0.855, 0, w * 0.145, h);

  // Subtle dark border seam where yellow wingtip meets RLM 65
  ctx.strokeStyle = 'rgba(28, 42, 54, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.145, 0);
  ctx.lineTo(w * 0.145, h);
  ctx.moveTo(w * 0.855, 0);
  ctx.lineTo(w * 0.855, h);
  ctx.stroke();

  // Riveted lower wing panel seams
  ctx.strokeStyle = 'rgba(28, 48, 64, 0.20)';
  ctx.lineWidth = 1.6;
  for (let x = 64; x < w; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, h * 0.34);
  ctx.lineTo(w, h * 0.34);
  ctx.moveTo(0, h * 0.74);
  ctx.lineTo(w, h * 0.74);
  ctx.stroke();

  // Underwing Balkenkreuz inboard of the yellow tips (exact 1:1 world square)
  drawCanvasBalkenkreuz(ctx, w * 0.245, h * 0.53, 82, 96);
  drawCanvasBalkenkreuz(ctx, w * 0.755, h * 0.53, 82, 96);

  _stukaLowerWingTex = new THREE.CanvasTexture(canvas);
  _stukaLowerWingTex.colorSpace = THREE.SRGBColorSpace;
  return _stukaLowerWingTex;
}

/**
 * Repeatable 512×512 hard-edged Luftwaffe RLM 70/71 splinter camo texture
 * for upper fuselage, tailplane, and vertical fin.
 */
function getStukaSplinterTexture() {
  if (_stukaSplinterTex) return _stukaSplinterTex;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // RLM 71 Dunkelgrün base
  ctx.fillStyle = '#4e633d';
  ctx.fillRect(0, 0, size, size);

  // Hard-edged RLM 70 Schwarzgrün geometric splinter bands
  ctx.fillStyle = '#232e21';
  const drawPoly = (pts) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fill();
  };
  drawPoly([[0, 0], [190, 0], [120, 215], [0, 165]]);
  drawPoly([[275, 0], [450, 0], [512, 145], [355, 255], [220, 130]]);
  drawPoly([[40, 265], [235, 215], [295, 420], [115, 512], [0, 440]]);
  drawPoly([[340, 310], [512, 240], [512, 512], [380, 512]]);

  // Riveted aluminum skin panel seams
  ctx.strokeStyle = 'rgba(14, 18, 13, 0.28)';
  ctx.lineWidth = 1.6;
  for (let p = 64; p < size; p += 64) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  _stukaSplinterTex = new THREE.CanvasTexture(canvas);
  _stukaSplinterTex.colorSpace = THREE.SRGBColorSpace;
  _stukaSplinterTex.wrapS = THREE.RepeatWrapping;
  _stukaSplinterTex.wrapT = THREE.RepeatWrapping;
  return _stukaSplinterTex;
}

/**
 * Helper: pushes a triangle into `out` verifying outward-facing winding against `outHint`.
 */
function pushOutwardTri(out, a, b, c, outHint) {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const acx = c[0] - a[0];
  const acy = c[1] - a[1];
  const acz = c[2] - a[2];
  const nx = aby * acz - abz * acy;
  const ny = abz * acx - abx * acz;
  const nz = abx * acy - aby * acx;
  const dot = nx * outHint[0] + ny * outHint[1] + nz * outHint[2];
  if (dot >= 0) {
    out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  } else {
    out.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
  }
}

/**
 * Splits any BufferGeometry cleanly by world-space Y into Group 0 (upper splinter camo, y >= splitY)
 * and Group 1 (lower RLM 65 sky blue, y < splitY), with clean planar XZ UVs.
 */
function buildTopBottomSplitMesh(geo, upperMat, lowerMat, splitY = 0.0, uvScale = 0.25) {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
  const pos = nonIdx.attributes.position;
  const triCount = pos.count / 3;

  const upperVerts = [];
  const lowerVerts = [];
  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    const cy = (pos.getY(i0) + pos.getY(i0 + 1) + pos.getY(i0 + 2)) / 3;
    const target = cy >= splitY ? upperVerts : lowerVerts;
    for (let k = 0; k < 3; k++) {
      target.push(pos.getX(i0 + k), pos.getY(i0 + k), pos.getZ(i0 + k));
    }
  }

  const combined = new Float32Array(upperVerts.length + lowerVerts.length);
  combined.set(upperVerts, 0);
  combined.set(lowerVerts, upperVerts.length);

  const outGeo = new THREE.BufferGeometry();
  outGeo.setAttribute('position', new THREE.BufferAttribute(combined, 3));
  outGeo.computeVertexNormals();

  const outPos = outGeo.attributes.position;
  const uvs = new Float32Array(outPos.count * 2);
  for (let i = 0; i < outPos.count; i++) {
    uvs[i * 2] = outPos.getX(i) * uvScale + 0.5;
    uvs[i * 2 + 1] = outPos.getZ(i) * uvScale + 0.5;
  }
  outGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

  const upperCount = upperVerts.length / 3;
  const lowerCount = lowerVerts.length / 3;
  outGeo.clearGroups();
  outGeo.addGroup(0, upperCount, 0);
  outGeo.addGroup(upperCount, lowerCount, 1);

  const mesh = new THREE.Mesh(outGeo, [upperMat, lowerMat]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds the characteristic Ju 87 D/G lofted fuselage:
 * - Slightly slab-sided oval cross-section with rounded spine & flat-ish flanks
 * - Exact top/bottom split (RLM 70/71 splinter above, RLM 65 sky-blue belly below)
 * - Crisp flush 360° Eastern Front RLM 04 Yellow theater fuselage band ahead of the tail!
 */
function buildStukaFuselageMesh(splinterMat, skyBlueMat, yellowMat) {
  // Stations from tailpost (-3.64) to spinner backplate (+2.82)
  // [z, halfW, yTop, yBot, boxyFactor (0=ellipse, 1=slab-sided)]
  const stations = [
    [-3.64, 0.045, 0.22, -0.09, 0.2],
    [-3.12, 0.145, 0.29, -0.15, 0.35],
    [-2.28, 0.205, 0.35, -0.22, 0.42], // Aft edge of yellow Eastern Front band
    [-1.74, 0.245, 0.39, -0.26, 0.44], // Fore edge of yellow Eastern Front band
    [-0.92, 0.305, 0.44, -0.32, 0.48], // Aft cockpit / Balkenkreuz flank
    [0.05, 0.345, 0.46, -0.35, 0.50],  // Mid-cockpit over wing root
    [1.06, 0.350, 0.46, -0.36, 0.48],  // Engine firewall / front windscreen
    [1.82, 0.320, 0.40, -0.33, 0.42],  // Mid Jumo 211 engine cowling
    [2.44, 0.245, 0.29, -0.25, 0.25],  // Tapered forward nose
    [2.82, 0.195, 0.195, -0.195, 0.0], // Circular spinner backplate
  ];

  const radialSegs = 24;
  const rings = stations.map(([z, hw, yTop, yBot, boxy]) => {
    const yc = (yTop + yBot) * 0.5;
    const hr = (yTop - yBot) * 0.5;
    const pts = [];
    for (let j = 0; j < radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      // Superellipse shaping gives authentic Ju 87 slab flanks + rounded spine/belly
      const exp = 1 - boxy * 0.36;
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), exp);
      const sy = Math.sign(sa) * Math.pow(Math.abs(sa), exp);
      pts.push([sx * hw, yc + sy * hr, z]);
    }
    return { z, yc, pts };
  });

  const upperVerts = [];
  const lowerVerts = [];
  const yellowVerts = [];

  for (let s = 0; s < rings.length - 1; s++) {
    const r0 = rings[s];
    const r1 = rings[s + 1];
    const isYellowBand = s === 2; // Strictly between z = -2.28 and z = -1.74!
    const zMid = 0.5 * (r0.z + r1.z);
    const ycMid = 0.5 * (r0.yc + r1.yc);

    for (let j = 0; j < radialSegs; j++) {
      const jNext = (j + 1) % radialSegs;
      const p00 = r0.pts[j];
      const p01 = r0.pts[jNext];
      const p10 = r1.pts[j];
      const p11 = r1.pts[jNext];

      const cx = (p00[0] + p01[0] + p10[0] + p11[0]) * 0.25;
      const cy = (p00[1] + p01[1] + p10[1] + p11[1]) * 0.25;
      const outHint = [cx, cy - ycMid, 0];

      // RLM 65 sky-blue climbs slightly higher near the nose and stays along lower flank/belly
      const splitY = zMid > 1.4 ? -0.08 : -0.13;
      const target = isYellowBand ? yellowVerts : cy >= splitY ? upperVerts : lowerVerts;

      pushOutwardTri(target, p00, p10, p11, outHint);
      pushOutwardTri(target, p00, p11, p01, outHint);
    }
  }

  // Close tailpost cap (-Z) and nose backplate cap (+Z)
  const tailRing = rings[0];
  const tailCenter = [0, tailRing.yc, tailRing.z];
  for (let j = 0; j < radialSegs; j++) {
    const jNext = (j + 1) % radialSegs;
    pushOutwardTri(upperVerts, tailCenter, tailRing.pts[jNext], tailRing.pts[j], [0, 0, -1]);
  }
  const noseRing = rings[rings.length - 1];
  const noseCenter = [0, noseRing.yc, noseRing.z];
  for (let j = 0; j < radialSegs; j++) {
    const jNext = (j + 1) % radialSegs;
    pushOutwardTri(upperVerts, noseCenter, noseRing.pts[j], noseRing.pts[jNext], [0, 0, 1]);
  }

  const totalFloats = upperVerts.length + lowerVerts.length + yellowVerts.length;
  const combined = new Float32Array(totalFloats);
  combined.set(upperVerts, 0);
  combined.set(lowerVerts, upperVerts.length);
  combined.set(yellowVerts, upperVerts.length + lowerVerts.length);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(combined, 3));
  geo.computeVertexNormals();

  // Clean side/top UVs for splinter camo continuity
  const outPos = geo.attributes.position;
  const uvs = new Float32Array(outPos.count * 2);
  for (let i = 0; i < outPos.count; i++) {
    const x = outPos.getX(i);
    const y = outPos.getY(i);
    const z = outPos.getZ(i);
    uvs[i * 2] = z * 0.24 + 0.5;
    uvs[i * 2 + 1] = (x + y * 0.65) * 0.32 + 0.5;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

  const c0 = upperVerts.length / 3;
  const c1 = lowerVerts.length / 3;
  const c2 = yellowVerts.length / 3;
  geo.clearGroups();
  geo.addGroup(0, c0, 0);
  geo.addGroup(c0, c1, 1);
  geo.addGroup(c0 + c1, c2, 2);

  const mesh = new THREE.Mesh(geo, [splinterMat, skyBlueMat, yellowMat]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Evaluates the exact inverted-gull W-wing Y-height & chord parameters at any `absX`.
 * Shared between the structured wing airfoil mesh and underwing attachments (gear, BK 3,7 pods, flaps)
 * so every strut meets the wing underside with zero gaps or clipping!
 */
function evalStukaWingParams(absX) {
  const halfSpan = 4.54; // 15.00 m extended Ju 87 G-2 wingspan at 1.65 m/u -> 9.08 u!
  const rootHalf = 0.26;
  const knuckleX = 1.22; // Inverted gull-wing elbow (exact landing-gear attachment line!)
  const tipStart = 4.38; // Squared-off Ju 87 G-2 wingtip bevel starts here
  const tipLen = halfSpan - tipStart;

  // Classic Ju 87 Inverted Gull-Wing W-profile:
  //   Inner panel slopes unmistakably DOWNWARD (~18° anhedral) from fuselage root (-0.04) to gear elbow (-0.37)
  //   Outer panel angles cleanly UPWARD (~9.2° dihedral) from gear elbow (-0.37) to squared wingtip (+0.17)
  let gullY = -0.04;
  if (absX <= rootHalf) {
    gullY = -0.04;
  } else if (absX <= knuckleX) {
    const t = (absX - rootHalf) / (knuckleX - rootHalf);
    const s = t < 0.10 ? (t * t) / 0.10 * 0.5 + t * 0.5 : t > 0.90 ? 1 - ((1 - t) * (1 - t)) / 0.10 * 0.5 - (1 - t) * 0.5 : t;
    gullY = -0.04 - 0.33 * s;
  } else {
    gullY = -0.37 + (absX - knuckleX) * 0.162;
  }

  // Authentic Ju 87 G-2 planform:
  //   Straight rectangular inner section out to knuckle (LE +1.36, TE -0.56 -> chord 1.92 u)
  //   Strongly tapered outer panel: LE sweeps back (+1.36 -> +0.62), TE sweeps slightly forward (-0.56 -> -0.14)
  //   Squared-off Ju 87 G-2 tips with clean rounded corner cap (4.38 -> 4.54)
  const rootThickness = 0.21;
  if (absX <= knuckleX) {
    return {
      zLe: 1.36,
      zTe: -0.56,
      thickness: rootThickness * (1 - 0.10 * (absX / knuckleX)),
      gullY,
    };
  }
  if (absX <= tipStart) {
    const t = (absX - knuckleX) / (tipStart - knuckleX);
    return {
      zLe: 1.36 + (0.62 - 1.36) * t,
      zTe: -0.56 + (-0.14 - -0.56) * t,
      thickness: rootThickness * (0.90 - 0.52 * t),
      gullY,
    };
  }
  // Squared-off tip bevel (superellipse closure keeps crisp flat squared tip with rounded airfoil end!)
  const u = Math.min(1, (absX - tipStart) / tipLen);
  const c = Math.sqrt(Math.max(0, 1 - u * u));
  const zMid = 0.5 * (0.62 + -0.14);
  const halfChord = 0.5 * (0.62 - -0.14) * Math.pow(c, 0.45);
  return {
    zLe: zMid + halfChord,
    zTe: zMid - halfChord,
    thickness: rootThickness * 0.38 * c,
    gullY,
  };
}

/**
 * Builds the iconic Ju 87 G-2 Inverted Gull Wing (W-wing) as a strictly mirror-symmetric
 * structured 3D Göttingen-256 airfoil mesh with upper RLM 70/71 splinter camo + Balkenkreuz
 * and lower RLM 65 sky blue + yellow wingtip undersides + underwing Balkenkreuz.
 */
function buildStukaInvertedGullWingMesh(wingUpperMat, wingLowerMat) {
  const halfSpan = 4.54;
  const chordSteps = 12;

  // Strictly symmetric spanwise stations clustered cleanly around the W-knuckle & squared tips
  const posStations = [
    0, 0.26, 0.56, 0.88, 1.12, 1.22, 1.32, 1.72, 2.24, 2.82, 3.42, 3.96, 4.38, 4.46, 4.515, halfSpan,
  ];
  const stations = [];
  for (let i = posStations.length - 1; i >= 1; i--) stations.push(-posStations[i]);
  for (let i = 0; i < posStations.length; i++) stations.push(posStations[i]);

  // Cosine-clustered airfoil profile (thick Göttingen-256 inspired camber + crisp TE)
  const chordFracs = [];
  const airfoilYt = [];
  const airfoilYc = [];
  for (let k = 0; k <= chordSteps; k++) {
    const s = 0.5 * (1 - Math.cos((Math.PI * k) / chordSteps));
    chordFracs.push(s);
    const yt =
      5 *
      (0.2969 * Math.sqrt(s) -
        0.126 * s -
        0.3516 * s * s +
        0.2843 * s * s * s -
        0.1036 * s * s * s * s);
    airfoilYt.push(k === 0 || k === chordSteps ? 0 : yt);
    airfoilYc.push(0.18 * 4 * s * (1 - s));
  }

  const positions = [];
  const uvs = [];
  const pushVertex = (x, y, z) => {
    positions.push(x, y, z);
    // Exact 0..1 wing UVs matching getStukaUpperWingTexture & getStukaLowerWingTexture
    uvs.push((x + halfSpan) / (halfSpan * 2), (z + 0.56) / 1.92);
  };

  // Vertex 0: Left wingtip apex (-halfSpan)
  const tipApex = evalStukaWingParams(halfSpan);
  const leftTipIdx = 0;
  pushVertex(-halfSpan, tipApex.gullY, tipApex.zLe);

  const interiorCount = stations.length - 2;
  const stride = 1 + 2 * chordSteps;
  const upperVert = (sIdx, k) => 1 + sIdx * stride + (k === 0 ? 0 : k);
  const lowerVert = (sIdx, k) => 1 + sIdx * stride + (k === 0 ? 0 : chordSteps + k);

  for (let sIdx = 0; sIdx < interiorCount; sIdx++) {
    const x = stations[sIdx + 1];
    const { zLe, zTe, thickness, gullY } = evalStukaWingParams(Math.abs(x));
    const chord = zLe - zTe;

    // Shared Leading Edge vertex (k = 0)
    pushVertex(x, gullY, zLe);

    // Upper surface (k = 1..chordSteps)
    for (let k = 1; k <= chordSteps; k++) {
      const z = zLe - chord * chordFracs[k];
      const y = gullY + thickness * (airfoilYc[k] + airfoilYt[k]);
      pushVertex(x, y, z);
    }

    // Lower surface (k = 1..chordSteps)
    for (let k = 1; k <= chordSteps; k++) {
      const z = zLe - chord * chordFracs[k];
      const y = gullY + thickness * (airfoilYc[k] - airfoilYt[k]);
      pushVertex(x, y, z);
    }
  }

  // Last vertex: Right wingtip apex (+halfSpan)
  const rightTipIdx = 1 + interiorCount * stride;
  pushVertex(halfSpan, tipApex.gullY, tipApex.zLe);

  const upperIndices = [];
  const lowerIndices = [];

  // Left tip fan
  for (let k = 0; k < chordSteps; k++) {
    upperIndices.push(leftTipIdx, upperVert(0, k), upperVert(0, k + 1));
    lowerIndices.push(leftTipIdx, lowerVert(0, k + 1), lowerVert(0, k));
  }

  // Mirror-symmetric wing surface quads
  for (let sIdx = 0; sIdx < interiorCount - 1; sIdx++) {
    const xMid = 0.5 * (stations[sIdx + 1] + stations[sIdx + 2]);
    const isLeft = xMid < 0;
    for (let k = 0; k < chordSteps; k++) {
      const u00 = upperVert(sIdx, k);
      const u10 = upperVert(sIdx + 1, k);
      const u11 = upperVert(sIdx + 1, k + 1);
      const u01 = upperVert(sIdx, k + 1);
      if (isLeft) {
        upperIndices.push(u00, u10, u01, u10, u11, u01);
      } else {
        upperIndices.push(u00, u10, u11, u00, u11, u01);
      }

      const l00 = lowerVert(sIdx, k);
      const l10 = lowerVert(sIdx + 1, k);
      const l11 = lowerVert(sIdx + 1, k + 1);
      const l01 = lowerVert(sIdx, k + 1);
      if (isLeft) {
        lowerIndices.push(l00, l01, l10, l10, l01, l11);
      } else {
        lowerIndices.push(l00, l11, l10, l00, l01, l11);
      }
    }
  }

  // Right tip fan
  const lastInterior = interiorCount - 1;
  for (let k = 0; k < chordSteps; k++) {
    upperIndices.push(upperVert(lastInterior, k), rightTipIdx, upperVert(lastInterior, k + 1));
    lowerIndices.push(lowerVert(lastInterior, k), lowerVert(lastInterior, k + 1), rightTipIdx);
  }

  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  wingGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  wingGeo.setIndex(upperIndices.concat(lowerIndices));
  wingGeo.clearGroups();
  wingGeo.addGroup(0, upperIndices.length, 0);
  wingGeo.addGroup(upperIndices.length, lowerIndices.length, 1);
  wingGeo.computeVertexNormals();

  const mesh = new THREE.Mesh(wingGeo, [wingUpperMat, wingLowerMat]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds one iconic streamlined Ju 87 fixed spatted landing-gear leg + teardrop wheel spat
 * hanging directly beneath the inverted gull-wing elbow.
 */
function buildSpattedGearAssembly(side, darkGreenMat, skyBlueMat, darkMetalMat, rubberMat) {
  const g = new THREE.Group();
  const knuckle = evalStukaWingParams(1.22);
  g.position.set(side * 1.22, knuckle.gullY - 0.03, 0.72);

  // Upper wing-root fairing cuff hugging the gull-wing elbow
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, 0.16, 12), darkGreenMat);
  cuff.scale.set(0.85, 1.0, 1.85);
  cuff.position.set(0, -0.06, 0.0);
  cuff.castShadow = true;
  g.add(cuff);

  // Streamlined teardrop-section vertical oleo strut fairing
  const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.62, 12), skyBlueMat);
  strut.scale.set(0.82, 1.0, 1.95);
  strut.position.set(0, -0.34, 0.03);
  strut.rotation.x = 0.08;
  strut.castShadow = true;
  g.add(strut);

  // Iconic bulky aerodynamic Ju 87 teardrop wheel spat ("trouser")
  const spatPts = [
    new THREE.Vector2(0.005, -0.56), // Crisp pointed rear tail fairing
    new THREE.Vector2(0.065, -0.44),
    new THREE.Vector2(0.135, -0.22),
    new THREE.Vector2(0.175, 0.04),
    new THREE.Vector2(0.180, 0.24),
    new THREE.Vector2(0.145, 0.40),
    new THREE.Vector2(0.085, 0.49),
    new THREE.Vector2(0.005, 0.52), // Blunt rounded aerodynamic nose
  ];
  const rawSpatGeo = new THREE.LatheGeometry(spatPts, 18);
  rawSpatGeo.rotateX(Math.PI / 2); // Align along +Z
  rawSpatGeo.scale(0.68, 1.18, 1.0);
  const spatMesh = buildTopBottomSplitMesh(rawSpatGeo, darkGreenMat, skyBlueMat, 0.03, 0.5);
  spatMesh.position.set(0, -0.62, 0.06);
  g.add(spatMesh);

  // Recessed dark wheel-well opening under spat + chunky rubber main tire peeking cleanly out!
  const wheelWell = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.08, 0.44), darkMetalMat);
  wheelWell.position.set(0, -0.78, 0.08);
  g.add(wheelWell);

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.115, 16), rubberMat);
  tire.rotation.z = Math.PI / 2;
  tire.position.set(0, -0.72, 0.08);
  tire.castShadow = true;
  g.add(tire);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.125, 12), darkMetalMat);
  hub.rotation.z = Math.PI / 2;
  hub.position.set(0, -0.72, 0.08);
  g.add(hub);

  return g;
}

/**
 * Builds one signature under-wing 37 mm BK 3,7 "Kanonenvogel" anti-tank gun pod:
 * - Streamlined fairing pod mounted cleanly outboard of the spatted landing gear
 * - Iconic outboard horizontal curved 12-round ammunition magazine box
 * - Long slender 37 mm FlaK 18 / BK 3,7 barrel + perforated flash suppressor & hollow bore
 * - Exact muzzle anchor Object3D + glowing muzzle-flash cone
 */
function buildBk37CannonPod(side, darkGreenMat, skyBlueMat, darkMetalMat, gunSteelMat, flashMat) {
  const podGroup = new THREE.Group();
  const gunX = 1.72;
  const wingAtGun = evalStukaWingParams(gunX);
  // Wing lower surface at gunX sits near gullY - 0.07; mount pod cleanly beneath via pylon
  const wingUnderY = wingAtGun.gullY - 0.06;
  const podCenterY = wingUnderY - 0.27;
  podGroup.position.set(side * gunX, podCenterY, 0.36);

  // Twin vertical steel/painted mounting pylons anchoring pod to outer wing spar
  for (const pz of [-0.28, 0.34]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.22), darkGreenMat);
    pylon.position.set(0, 0.19, pz);
    pylon.castShadow = true;
    podGroup.add(pylon);
  }

  // Main streamlined angular BK 3,7 breech housing pod (RLM 70 upper, RLM 65 underside)
  const podBodyGeo = new THREE.BoxGeometry(0.21, 0.23, 1.38);
  const podBody = buildTopBottomSplitMesh(podBodyGeo, darkGreenMat, skyBlueMat, -0.02, 0.4);
  podBody.castShadow = true;
  podGroup.add(podBody);

  // Tapered aerodynamic rear tailcone fairing
  const rearCone = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.38, 8), darkGreenMat);
  rearCone.rotation.x = -Math.PI / 2;
  rearCone.scale.set(0.92, 1.0, 1.0);
  rearCone.position.set(0, 0.0, -0.88);
  rearCone.castShadow = true;
  podGroup.add(rearCone);

  // Tapered forward breech nose collar fairing
  const frontCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.11, 0.22, 10), darkGreenMat);
  frontCollar.rotation.x = Math.PI / 2;
  frontCollar.position.set(0, 0.0, 0.80);
  podGroup.add(frontCollar);

  // Iconic horizontal BK 3,7 ammunition clip magazine box projecting OUTBOARD from the breech!
  const magBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.34), darkMetalMat);
  magBox.position.set(side * 0.22, 0.02, 0.14);
  magBox.rotation.z = side * -0.10;
  magBox.castShadow = true;
  podGroup.add(magBox);

  // Magazine clip ribs + inboard spent-shell chute deflector
  const magRib = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.028, 0.06), gunSteelMat);
  magRib.position.set(side * 0.22, 0.065, 0.14);
  magRib.rotation.z = side * -0.10;
  podGroup.add(magRib);

  const chute = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.22), darkMetalMat);
  chute.position.set(-side * 0.13, -0.04, 0.12);
  podGroup.add(chute);

  // Heavy recoil recuperator jacket sleeve at barrel root
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.38, 12), gunSteelMat);
  sleeve.rotation.x = Math.PI / 2;
  sleeve.position.set(0, 0.0, 1.06);
  sleeve.castShadow = true;
  podGroup.add(sleeve);

  // Long slender tapered 37 mm BK 3,7 anti-tank barrel (2.11 m = 1.28 u exposed!)
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.036, 1.12, 12), gunSteelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.0, 1.66);
  barrel.castShadow = true;
  podGroup.add(barrel);

  // Perforated tubular flash suppressor / conical BK 3,7 muzzle brake
  const brakeRear = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.07, 12), darkMetalMat);
  brakeRear.rotation.x = Math.PI / 2;
  brakeRear.position.set(0, 0.0, 2.20);
  podGroup.add(brakeRear);

  const brakeCore = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.14, 12), darkMetalMat);
  brakeCore.rotation.x = Math.PI / 2;
  brakeCore.position.set(0, 0.0, 2.29);
  podGroup.add(brakeCore);

  // 4 dark flash-suppressor perforation bars around the muzzle cage
  for (let b = 0; b < 4; b++) {
    const ang = (b * Math.PI) / 2 + Math.PI / 4;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.14), gunSteelMat);
    rib.position.set(Math.cos(ang) * 0.038, Math.sin(ang) * 0.038, 2.29);
    podGroup.add(rib);
  }

  const brakeTip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.040, 0.045, 12), darkMetalMat);
  brakeTip.rotation.x = Math.PI / 2;
  brakeTip.position.set(0, 0.0, 2.37);
  podGroup.add(brakeTip);

  // Dark recessed hollow 37 mm gun bore at exact tip
  const bore = new THREE.Mesh(
    new THREE.CircleGeometry(0.028, 10),
    makeStyledMaterial(0x0b0c0d, { roughness: 0.96 })
  );
  bore.position.set(0, 0.0, 2.394);
  podGroup.add(bore);

  // Exact muzzle world anchor for gameplay strafing tracers & preview flashes
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.0, 2.41);
  podGroup.add(muzzle);

  // Twin glowing muzzle flash cone (toggled on fire bursts!)
  const flash = new THREE.Mesh(new THREE.ConeGeometry(0.20, 1.05, 8), flashMat);
  flash.rotation.x = Math.PI / 2;
  flash.position.set(0, 0.0, 2.94);
  flash.visible = false;
  podGroup.add(flash);

  return { podGroup, muzzle, flash };
}

/**
 * Builds the historically accurate WWII German Junkers Ju 87 G-2 "Kanonenvogel" Stuka.
 * Returns `{ root, airframe, propGroup, muzzles, muzzleFlashes }` with `root.userData.gunMuzzles = muzzles`.
 */
export function buildJu87StukaModel() {
  const root = new THREE.Group();
  const airframe = new THREE.Group();
  root.add(airframe);

  // Authentic Luftwaffe RLM 70/71/65/04 materials
  const splinterMat = new THREE.MeshStandardMaterial({
    map: getStukaSplinterTexture(),
    roughness: 0.68,
    metalness: 0.16,
  });
  const wingUpperMat = new THREE.MeshStandardMaterial({
    map: getStukaUpperWingTexture(),
    roughness: 0.68,
    metalness: 0.16,
  });
  const wingLowerMat = new THREE.MeshStandardMaterial({
    map: getStukaLowerWingTexture(),
    roughness: 0.64,
    metalness: 0.12,
  });
  const darkGreenMat = makeStyledMaterial(0x2d382a, { roughness: 0.70, metalness: 0.16 });
  const rlm71Mat = makeStyledMaterial(0x425236, { roughness: 0.70, metalness: 0.15 });
  const skyBlueMat = makeStyledMaterial(0x7eb1cc, { roughness: 0.62, metalness: 0.12 });
  const yellowIdMat = makeStyledMaterial(0xe8be32, { roughness: 0.56, metalness: 0.12 });
  const darkMetalMat = makeStyledMaterial(0x23272a, { roughness: 0.48, metalness: 0.58 });
  const gunSteelMat = makeStyledMaterial(0x32373b, { roughness: 0.42, metalness: 0.66 });
  const exhaustMat = makeStyledMaterial(0x3c2c24, { roughness: 0.72, metalness: 0.42 });
  const rubberMat = makeStyledMaterial(0x1b1d1e, { roughness: 0.92, metalness: 0.06 });
  const whiteTrimMat = makeStyledMaterial(0xf0ece0, { roughness: 0.52, metalness: 0.10 });
  const canopyGlassMat = makeStyledMaterial(0x88bfd6, {
    roughness: 0.14,
    metalness: 0.42,
    transparent: true,
    opacity: 0.48,
  });

  // 1. LOFTED JU 87 G-2 FUSELAGE (RLM 70/71 top, RLM 65 underside, crisp RLM 04 Yellow rear band)
  const fuselage = buildStukaFuselageMesh(splinterMat, skyBlueMat, yellowIdMat);
  airframe.add(fuselage);

  // Crisp Balkenkreuz on BOTH fuselage flanks ahead of the yellow Eastern Front band
  for (const side of [-1, 1]) {
    addBalkenkreuz(airframe, side * 0.282, 0.08, -1.24, 0.46, side > 0 ? 'right' : 'left');
  }

  // 2. ANGULAR JUMO 211 NOSE COWLING, DEEP UNDER-CHIN RADIATOR SCOOP & EXHAUST STUB ROWS
  // Sleek streamlined Ju 87 D/G under-chin radiator housing (smoothly faired into lower nose!)
  const radProfile = [
    [1.04, -0.32], // Smooth aft fairing into belly under firewall
    [1.56, -0.54], // Tapered radiator exhaust ramp
    [2.32, -0.60], // Deep chin radiator belly floor
    [2.56, -0.48], // Angled lower front scoop lip
    [2.68, -0.22], // Forward-raked chin radiator upper lip under spinner
    [1.12, -0.22], // Top tuck into nose belly
  ];
  const radBody = new THREE.Mesh(createSideExtrudeGeo(radProfile, 0.42), skyBlueMat);
  radBody.castShadow = true;
  radBody.receiveShadow = true;
  airframe.add(radBody);

  // Eastern Front RLM 04 Yellow lower chin nose tip (flush contoured extrusion, zero boxy step!)
  const chinYellowProfile = [
    [1.92, -0.578],
    [2.33, -0.608],
    [2.58, -0.482],
    [2.64, -0.34],
    [1.96, -0.38],
  ];
  const chinYellow = new THREE.Mesh(createSideExtrudeGeo(chinYellowProfile, 0.432), yellowIdMat);
  airframe.add(chinYellow);

  // Dark recessed chin radiator honeycomb intake mouth + horizontal louver bars
  const radMouth = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.25, 0.065), darkMetalMat);
  radMouth.position.set(0, -0.39, 2.57);
  radMouth.rotation.x = -0.44;
  airframe.add(radMouth);

  for (const ly of [-0.32, -0.39, -0.46]) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.020, 0.075), gunSteelMat);
    slat.position.set(0, ly, 2.58 + (ly + 0.39) * 0.42);
    airframe.add(slat);
  }

  // Subtle dorsal oil-cooler bump & starboard (-X) supercharger intake scoop on Jumo 211 nose
  const dorsalCowling = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.075, 1.05), darkGreenMat);
  dorsalCowling.position.set(0, 0.425, 1.62);
  dorsalCowling.rotation.x = 0.12;
  airframe.add(dorsalCowling);

  const superIntake = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.064, 0.44, 10), darkGreenMat);
  superIntake.rotation.x = Math.PI / 2;
  superIntake.position.set(-0.33, 0.02, 2.02);
  airframe.add(superIntake);
  const intakeMouth = new THREE.Mesh(new THREE.CircleGeometry(0.044, 10), darkMetalMat);
  intakeMouth.position.set(-0.33, 0.02, 2.242);
  airframe.add(intakeMouth);

  // 6 Jumo 211 curved exhaust stubs along BOTH nose cowling flanks
  for (const side of [-1, 1]) {
    // Slim exhaust manifold backing plate
    const manifold = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.075, 1.06), darkMetalMat);
    manifold.position.set(side * 0.315, 0.14, 1.82);
    manifold.rotation.y = side * -0.10;
    airframe.add(manifold);

    for (let i = 0; i < 6; i++) {
      const zStub = 1.38 + i * 0.175;
      const xStub = side * (0.345 - i * 0.015);
      const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.15, 8), exhaustMat);
      stub.rotation.z = side * 1.24;
      stub.rotation.x = -0.36;
      stub.position.set(xStub, 0.14, zStub);
      airframe.add(stub);
    }
  }

  // 3. LARGE JU 87 D/G SPINNER CONE + SPINNING 3-BLADE JUNKERS VS 11 PROPELLER (`propGroup`)
  const spinnerPts = [
    new THREE.Vector2(0.20, 0.0),
    new THREE.Vector2(0.195, 0.09),
    new THREE.Vector2(0.175, 0.20),
    new THREE.Vector2(0.135, 0.31),
    new THREE.Vector2(0.08, 0.40),
    new THREE.Vector2(0.005, 0.46),
  ];
  const spinnerGeo = new THREE.LatheGeometry(spinnerPts, 20);
  spinnerGeo.rotateX(Math.PI / 2);
  const spinner = new THREE.Mesh(spinnerGeo, darkGreenMat);
  spinner.position.set(0, 0.0, 2.80);
  spinner.castShadow = true;
  airframe.add(spinner);

  // Crisp white Luftwaffe spinner tip cap (classic Eastern Front Stuka detail!)
  const spinnerTip = new THREE.Mesh(new THREE.ConeGeometry(0.10, 0.14, 18), whiteTrimMat);
  spinnerTip.rotation.x = Math.PI / 2;
  spinnerTip.position.set(0, 0.0, 3.19);
  airframe.add(spinnerTip);

  const propGroup = new THREE.Group();
  propGroup.position.set(0, 0.0, 2.94);
  airframe.add(propGroup);

  // 3 broad wooden Junkers VS 11 paddle blades (diameter 3.40 m -> 2.06 u!)
  for (let b = 0; b < 3; b++) {
    const bladeWrap = new THREE.Group();
    bladeWrap.rotation.z = (b * Math.PI * 2) / 3;

    const rootShank = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.22, 8), darkMetalMat);
    rootShank.position.y = 0.22;
    bladeWrap.add(rootShank);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.78, 0.028), darkGreenMat);
    blade.position.y = 0.62;
    blade.rotation.y = 0.24;
    blade.castShadow = true;
    bladeWrap.add(blade);

    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.10, 0.03), yellowIdMat);
    tip.position.y = 0.98;
    tip.rotation.y = 0.24;
    bladeWrap.add(tip);

    propGroup.add(bladeWrap);
  }

  // Translucent motion-blur propeller disc + subtle yellow tip ring
  const propDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1.03, 28),
    new THREE.MeshBasicMaterial({
      color: 0x1e2420,
      transparent: true,
      opacity: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  propDisc.position.z = 0.02;
  propGroup.add(propDisc);

  const propTipRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.03, 28),
    new THREE.MeshBasicMaterial({
      color: 0xe8be32,
      transparent: true,
      opacity: 0.30,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  propTipRing.position.z = 0.025;
  propGroup.add(propTipRing);

  // 4. ICONIC INVERTED GULL WING (W-WING, 9.08 u SPAN) + JUNKERS DOUBLE-WING SLOTTED FLAPS
  const wingMesh = buildStukaInvertedGullWingMesh(wingUpperMat, wingLowerMat);
  airframe.add(wingMesh);

  // Classic Junkers "Double-Wing" separate slotted flaps & ailerons slung cleanly behind/below TE!
  for (const side of [-1, 1]) {
    // Inner flap segment (x = 0.34..1.18, following anhedral)
    const in0 = evalStukaWingParams(0.34);
    const in1 = evalStukaWingParams(1.18);
    const inLen = Math.hypot(1.18 - 0.34, in1.gullY - in0.gullY);
    const inAngle = Math.atan2(in1.gullY - in0.gullY, 1.18 - 0.34);
    const innerFlap = new THREE.Mesh(new THREE.BoxGeometry(inLen, 0.036, 0.16), rlm71Mat);
    innerFlap.position.set(side * 0.76, (in0.gullY + in1.gullY) * 0.5 - 0.06, -0.68);
    innerFlap.rotation.z = side * inAngle;
    innerFlap.rotation.x = 0.12;
    airframe.add(innerFlap);

    // Outer aileron/flap segment (x = 1.28..4.28, following upward outer dihedral & TE sweep)
    const out0 = evalStukaWingParams(1.28);
    const out1 = evalStukaWingParams(4.28);
    const dx = 4.28 - 1.28;
    const dy = out1.gullY - out0.gullY;
    const dz = out1.zTe - out0.zTe;
    const outLen = Math.hypot(dx, dy, dz);
    const outerFlap = new THREE.Mesh(new THREE.BoxGeometry(outLen, 0.034, 0.145), rlm71Mat);
    outerFlap.position.set(
      side * (1.28 + 4.28) * 0.5,
      (out0.gullY + out1.gullY) * 0.5 - 0.055,
      (out0.zTe + out1.zTe) * 0.5 - 0.115
    );
    outerFlap.rotation.order = 'YXZ';
    outerFlap.rotation.y = side * -Math.atan2(dz, dx);
    outerFlap.rotation.z = side * Math.atan2(dy, dx);
    outerFlap.rotation.x = 0.08;
    airframe.add(outerFlap);

    // Small under-wing flap hinge brackets (3 per wing)
    for (const bx of [0.76, 2.08, 3.35]) {
      const wp = evalStukaWingParams(bx);
      const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.07, 0.18), darkMetalMat);
      hinge.position.set(side * bx, wp.gullY - 0.04, wp.zTe - 0.04);
      airframe.add(hinge);
    }

    // Small wingtip pitot tube on port (+X) outer leading edge
    if (side === 1) {
      const pitotW = evalStukaWingParams(3.45);
      const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.34, 6), darkMetalMat);
      pitot.rotation.x = Math.PI / 2;
      pitot.position.set(3.45, pitotW.gullY, pitotW.zLe + 0.16);
      airframe.add(pitot);
    }
  }

  // 5. FIXED STREAMLINED SPATTED LANDING GEAR + TWIN 37 mm BK 3,7 ANTI-TANK GUN PODS
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffdf70,
    transparent: true,
    opacity: 0.94,
  });
  const muzzles = [];
  const muzzleFlashes = [];

  for (const side of [-1, 1]) {
    // Iconic spatted landing gear hanging directly from inverted-gull wing elbows
    airframe.add(buildSpattedGearAssembly(side, darkGreenMat, skyBlueMat, darkMetalMat, rubberMat));

    // Twin 37 mm BK 3,7 anti-tank cannon pods mounted cleanly outboard of landing gear
    const { podGroup, muzzle, flash } = buildBk37CannonPod(
      side,
      darkGreenMat,
      skyBlueMat,
      darkMetalMat,
      gunSteelMat,
      flashMat
    );
    airframe.add(podGroup);
    muzzles.push(muzzle);
    muzzleFlashes.push(flash);
  }

  // 6. LONG MULTI-FRAME ANGULAR GREENHOUSE CANOPY + AXIS OWL PILOT + TWIN REAR MG 81Z
  // Dark interior cockpit floor & armored pilot/gunner seat headrests
  const cockpitTub = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 1.56), darkMetalMat);
  cockpitTub.position.set(0, 0.42, 0.08);
  airframe.add(cockpitTub);

  const rolloverArch = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 0.065), darkMetalMat);
  rolloverArch.position.set(0, 0.62, 0.02);
  airframe.add(rolloverArch);

  // Cute stylized Axis Owl Pilot peeking cleanly inside the front cockpit!
  const pilotOwl = buildOwlHead();
  pilotOwl.scale.setScalar(0.45);
  pilotOwl.position.set(0, 0.62, 0.32);
  airframe.add(pilotOwl);

  // Rear radio-operator/gunner silhouette helmet facing aft (-Z) behind rollover frame
  const gunnerHelmet = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), darkGreenMat);
  gunnerHelmet.scale.set(0.95, 1.0, 1.05);
  gunnerHelmet.position.set(0, 0.60, -0.26);
  airframe.add(gunnerHelmet);

  // Faceted angular Stuka D/G greenhouse canopy glass
  const canopyProfile = [
    [-0.86, 0.39], // Aft gunner fairing tuck
    [1.04, 0.41],  // Base of forward sloped armored windscreen
    [0.64, 0.85],  // Top of windscreen
    [-0.30, 0.84], // Flat-topped greenhouse roof over pilot & gunner
    [-0.64, 0.72], // Sloped rear gunner gun-mount blister
    [-0.92, 0.42], // Fairing into rear dorsal spine
  ];
  const canopyGlass = new THREE.Mesh(createSideExtrudeGeo(canopyProfile, 0.44), canopyGlassMat);
  airframe.add(canopyGlass);

  // Crisp multi-frame Ju 87 greenhouse metal framing (hoops + longitudinal top rails + sill bars)
  const frameBows = [
    [0.63, 0.44, 0.45], // Main windscreen top bow
    [0.32, 0.45, 0.45], // Pilot sliding-hood front frame
    [0.02, 0.45, 0.45], // Center rollover mast frame
    [-0.28, 0.44, 0.44], // Rear gunner canopy frame
    [-0.60, 0.33, 0.42], // Aft gunner window frame
  ];
  for (const [fz, fh, fw] of frameBows) {
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(fw + 0.025, 0.036, 0.044), darkGreenMat);
    topBar.position.set(0, 0.40 + fh, fz);
    airframe.add(topBar);
    for (const s of [-1, 1]) {
      const sidePost = new THREE.Mesh(new THREE.BoxGeometry(0.032, fh, 0.042), darkGreenMat);
      sidePost.position.set(s * (fw * 0.5), 0.40 + fh * 0.5, fz);
      airframe.add(sidePost);
    }
  }
  // Sloped front windscreen framing struts
  for (const s of [-1, 1]) {
    const wsStrut = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.59, 0.038), darkGreenMat);
    wsStrut.position.set(s * 0.225, 0.63, 0.84);
    wsStrut.rotation.x = -0.74;
    airframe.add(wsStrut);

    // Longitudinal upper roof rails & lower cockpit sills
    const upperRail = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.034, 0.96), darkGreenMat);
    upperRail.position.set(s * 0.222, 0.845, 0.16);
    airframe.add(upperRail);

    const lowerSill = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.045, 1.88), darkGreenMat);
    lowerSill.position.set(s * 0.23, 0.42, 0.08);
    airframe.add(lowerSill);
  }
  // Center windshield & roof spine bar
  const roofSpine = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.036, 0.96), darkGreenMat);
  roofSpine.position.set(0, 0.855, 0.16);
  airframe.add(roofSpine);

  // Twin rear defensive 7.92 mm MG 81Z barrels poking aft out of the rear canopy mount
  for (const s of [-1, 1]) {
    const mg = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.52, 8), gunSteelMat);
    mg.rotation.x = Math.PI / 2 + 0.14;
    mg.position.set(s * 0.045, 0.63, -0.96);
    airframe.add(mg);
  }

  // Forward-mounted radio antenna mast + wire running cleanly to the tail fin top
  const radioMast = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.40, 0.068), darkGreenMat);
  radioMast.position.set(0, 1.04, 0.58);
  radioMast.rotation.x = 0.06;
  airframe.add(radioMast);

  const wireStart = new THREE.Vector3(0, 1.22, 0.58);
  const wireEnd = new THREE.Vector3(0, 1.35, -3.14);
  const wireLen = wireStart.distanceTo(wireEnd);
  const wire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.006, 0.006, wireLen, 5),
    darkMetalMat
  );
  wire.position.copy(wireStart).add(wireEnd).multiplyScalar(0.5);
  wire.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    wireEnd.clone().sub(wireStart).normalize()
  );
  airframe.add(wire);

  // 7. STRUT-BRACED RECTANGULAR TAILPLANE + ANGULAR FLAT-TOPPED VERTICAL FIN + FIXED TAILWHEEL
  // Classic Ju 87 straight rectangular horizontal stabilizer (span 2.74 u = 4.52 m!)
  const tailShape = new THREE.Shape();
  tailShape.moveTo(-1.32, 0.30);
  tailShape.lineTo(1.32, 0.30);
  tailShape.quadraticCurveTo(1.38, 0.30, 1.38, 0.22);
  tailShape.lineTo(1.38, -0.24);
  tailShape.quadraticCurveTo(1.38, -0.32, 1.30, -0.32);
  tailShape.lineTo(-1.30, -0.32);
  tailShape.quadraticCurveTo(-1.38, -0.32, -1.38, -0.24);
  tailShape.lineTo(-1.38, 0.22);
  tailShape.quadraticCurveTo(-1.38, 0.30, -1.32, 0.30);
  tailShape.closePath();

  const rawHStabGeo = new THREE.ExtrudeGeometry(tailShape, { depth: 0.075, bevelEnabled: false });
  rawHStabGeo.rotateX(Math.PI / 2);
  rawHStabGeo.translate(0, 0.0375, 0);
  const hStab = buildTopBottomSplitMesh(rawHStabGeo, splinterMat, skyBlueMat, 0.0, 0.28);
  hStab.position.set(0, 0.20, -3.20);
  airframe.add(hStab);

  // Elevator hinge trim line on top of horizontal tailplane
  const elevSeam = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.012, 0.022), darkMetalMat);
  elevSeam.position.set(0, 0.24, -3.32);
  airframe.add(elevSeam);

  // Iconic under-tailplane diagonal V-bracing struts (unmistakable Stuka tail silhouette!)
  for (const side of [-1, 1]) {
    const pFus = new THREE.Vector3(side * 0.13, -0.10, -3.14);
    const pStabFront = new THREE.Vector3(side * 0.88, 0.17, -3.06);
    const pStabRear = new THREE.Vector3(side * 0.88, 0.17, -3.30);

    for (const pTop of [pStabFront, pStabRear]) {
      const sLen = pFus.distanceTo(pTop);
      const strutMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.018, sLen, 6),
        skyBlueMat
      );
      strutMesh.position.copy(pFus).add(pTop).multiplyScalar(0.5);
      strutMesh.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        pTop.clone().sub(pFus).normalize()
      );
      strutMesh.castShadow = true;
      airframe.add(strutMesh);
    }
  }

  // Iconic flat-topped angular Ju 87 vertical fin & squared rudder (RLM 70/71 splinter camo)
  const vFinProfile = [
    [-3.68, -0.06], // Lower rudder tail corner
    [-2.46, 0.22],  // Forward fin root fillet
    [-3.12, 1.36],  // Straight sloped fin leading edge to flat top corner
    [-3.62, 1.36],  // Signature FLAT horizontal Ju 87 fin/rudder top!
    [-3.73, 1.24],  // Squared rudder upper trailing corner
    [-3.73, 0.02],  // Vertical squared rudder trailing edge
  ];
  const vFinGeo = createSideExtrudeGeo(vFinProfile, 0.088);
  // Assign clean planar YZ UVs so splinter camo reads crisp across the vertical fin
  const vfPos = vFinGeo.attributes.position;
  const vfUvs = new Float32Array(vfPos.count * 2);
  for (let i = 0; i < vfPos.count; i++) {
    vfUvs[i * 2] = vfPos.getZ(i) * 0.35 + 0.5;
    vfUvs[i * 2 + 1] = vfPos.getY(i) * 0.35 + 0.5;
  }
  vFinGeo.setAttribute('uv', new THREE.BufferAttribute(vfUvs, 2));
  const vFin = new THREE.Mesh(vFinGeo, splinterMat);
  vFin.castShadow = true;
  vFin.receiveShadow = true;
  airframe.add(vFin);

  // Subtle vertical rudder hinge line & horn balance crease
  const rudderLine = new THREE.Mesh(new THREE.BoxGeometry(0.094, 1.28, 0.02), darkMetalMat);
  rudderLine.position.set(0, 0.68, -3.38);
  airframe.add(rudderLine);

  // Fixed rear tailwheel under tailpost
  const tailFork = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.28, 8), darkMetalMat);
  tailFork.position.set(0, -0.22, -3.34);
  tailFork.rotation.x = -0.22;
  airframe.add(tailFork);

  const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.068, 12), rubberMat);
  tailWheel.rotation.z = Math.PI / 2;
  tailWheel.position.set(0, -0.35, -3.38);
  tailWheel.castShadow = true;
  airframe.add(tailWheel);

  // Expose twin 37 mm gun muzzle anchors on userData as well as returned object
  root.userData.gunMuzzles = muzzles;

  return {
    root,
    airframe,
    propGroup,
    muzzles,
    muzzleFlashes,
  };
}
