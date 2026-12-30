import * as THREE from 'three';
import { makeStyledMaterial } from '../../engine/scene.js';
import {
  getPlushMaterial,
  createPlushNoseMesh,
  addSafetyEyes,
  addPlushNeckScarf,
} from '../axis/critters/plushUtils.js';

// SHARED SOVIET RED STAR DECAL & AUTHENTIC WWII RED ARMY CAMO SYSTEM
// ============================================================================

const SOVIET_CAMO_TEX_CACHE = new Map();

/**
 * Generates a seamlessly tileable (3x3 edge-wrapped) WWII Red Army armor paint
 * CanvasTexture — strictly grounded in primary-source RKKA paint standards:
 *   - 4BO protective green (dominant ~50%), 6K dark brown (~25%), 7K yellow-earth (~25%)
 *   - Pre-war dark 3B protective green
 *   - Chalk / slaked-lime winter whitewash distemper over 4BO/3B (CAMD RF 5-6 kg memo)
 *   - Steppe-dusty combat 4BO & factory-fresh satin 1945 4BO
 */
export function createSovietPaintMaterial(
  baseHex,
  { camo = 'none', roughness = 0.72, metalness = 0.16, seedOffset = 0 } = {}
) {
  if (camo === 'none') {
    return makeStyledMaterial(baseHex, { roughness, metalness });
  }

  const key = `${baseHex}_${camo}_${seedOffset}`;
  let tex = SOVIET_CAMO_TEX_CACHE.get(key);
  if (!tex) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const baseCol = new THREE.Color(baseHex);
    ctx.fillStyle = `#${baseCol.getHexString()}`;
    ctx.fillRect(0, 0, size, size);

    // Deterministic PRNG for consistent camo across thumbnails & gameplay
    let seed = ((baseHex ^ (camo.length * 104729) ^ (seedOffset * 7919)) >>> 0) || 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Helper: draw an organic rotated ellipse wrapped seamlessly across all 9 tile copies
    const drawWrappedEllipse = (cx, cy, rx, ry, rot, fill, alpha) => {
      ctx.fillStyle = fill;
      ctx.globalAlpha = alpha;
      for (let ox = -size; ox <= size; ox += size) {
        for (let oy = -size; oy <= size; oy += size) {
          ctx.beginPath();
          ctx.ellipse(cx + ox, cy + oy, rx, ry, rot, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    if (camo === 'winter_wash' || camo === 'winter_heavy') {
      // Authentic Red Army chalk / slaked-lime winter whitewash brushed over 4BO / 3B green,
      // worn along edges & recesses so dark Soviet olive peeks organically underneath.
      const washColors =
        camo === 'winter_heavy'
          ? ['#e4eaec', '#d4dde0', '#edf1f2']
          : ['#e1e4da', '#cfd5c8', '#eaece4'];
      const olivePeek = camo === 'winter_heavy' ? '#314228' : '#4a5a36';

      for (let i = 0; i < 24; i++) {
        drawWrappedEllipse(
          rand() * size,
          rand() * size,
          30 + rand() * 54,
          16 + rand() * 34,
          rand() * Math.PI,
          washColors[i % washColors.length],
          0.56 + rand() * 0.24
        );
      }
      for (let i = 0; i < 7; i++) {
        drawWrappedEllipse(
          rand() * size,
          rand() * size,
          16 + rand() * 30,
          10 + rand() * 20,
          rand() * Math.PI,
          olivePeek,
          0.42 + rand() * 0.2
        );
      }
      // Hand-painted field chalk/lime brush streaks
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 95; i++) {
        const sx = rand() * size;
        const sy = rand() * size;
        const len = 14 + rand() * 32;
        const ang = (rand() - 0.5) * 0.45;
        ctx.strokeStyle = rand() > 0.28 ? '#f2f4ee' : olivePeek;
        ctx.globalAlpha = rand() > 0.28 ? 0.24 : 0.16;
        for (let ox = -size; ox <= size; ox += size) {
          ctx.beginPath();
          ctx.moveTo(sx + ox, sy);
          ctx.lineTo(sx + ox + Math.cos(ang) * len, sy + Math.sin(ang) * len);
          ctx.stroke();
        }
      }
    } else if (camo === 'winter_dark') {
      // Frosted mud-dusted dark 4BO for lower hulls, fenders & recessed armor on winter vehicles
      for (let i = 0; i < 14; i++) {
        drawWrappedEllipse(
          rand() * size,
          rand() * size,
          22 + rand() * 40,
          14 + rand() * 26,
          rand() * Math.PI,
          i % 2 === 0 ? '#cdd4c9' : '#4a5838',
          0.34
        );
      }
    } else if (camo === 'summer_tri') {
      // Official Red Army 3-color deforming camouflage (CAMD RF / Tank Archives paint chips):
      // 4BO protective green dominant (~50% base), 6K dark earth-brown (~25%), 7K yellow-earth (~25%)
      const patches = ['#5f4028', '#9e8b56', '#465733'];
      for (let i = 0; i < 14; i++) {
        drawWrappedEllipse(
          rand() * size,
          rand() * size,
          26 + rand() * 48,
          16 + rand() * 30,
          rand() * Math.PI,
          patches[i % patches.length],
          i % 3 === 2 ? 0.55 : 0.64
        );
      }
    } else if (
      camo === 'field_4bo_dusty' ||
      camo === 'berlin_olive' ||
      camo === 'parade_4bo' ||
      camo === 'prewar_3b'
    ) {
      // Authentic tonal protective-green finishes (4BO dusty steppe, deep late-war 4BO,
      // factory-fresh satin 4BO, and pre-war dark 3B) with subtle panel weathering
      const tonalPalettes = {
        field_4bo_dusty: ['#6e7050', '#586442', '#7a7352'],
        berlin_olive: ['#303f26', '#4a5939', '#494e3e'],
        parade_4bo: ['#384c2b', '#4d633a', '#3d512f'],
        prewar_3b: ['#2a3920', '#415430', '#324326'],
      };
      const patches = tonalPalettes[camo];
      for (let i = 0; i < 14; i++) {
        drawWrappedEllipse(
          rand() * size,
          rand() * size,
          28 + rand() * 52,
          18 + rand() * 34,
          rand() * Math.PI,
          patches[i % patches.length],
          camo === 'field_4bo_dusty' ? 0.34 : 0.26
        );
      }
    }

    // Subtle painted steel & field-dust micro-grain
    ctx.globalAlpha = 0.075;
    for (let i = 0; i < 320; i++) {
      ctx.fillStyle = rand() > 0.5 ? '#ffffff' : '#000000';
      ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 6, 2);
    }
    ctx.globalAlpha = 1;

    tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    SOVIET_CAMO_TEX_CACHE.set(key, tex);
  }

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness,
    metalness,
  });
  mat.userData.isSovietCamo = true;
  return mat;
}

/**
 * Strictly historical WWII Red Army paint scheme presets returning unified tracked armor
 * materials (`oliveMain`, `oliveDark`, `oliveLight`) plus matching track/fender/wheel colors.
 */
const SOVIET_SCHEME_DEFS = {
  standard_4bo: {
    mainHex: 0x4d5d38,
    darkHex: 0x3a472b,
    lightHex: 0x5a6b42,
    camoMain: 'none',
    camoDark: 'none',
    fenderColor: 0x3a472b,
    wheelColor: 0x3f4c30,
  },
  winter_wash: {
    mainHex: 0x4c5c38,
    darkHex: 0x5a644e,
    lightHex: 0x586842,
    camoMain: 'winter_wash',
    camoDark: 'winter_dark',
    roughness: 0.82,
    metalness: 0.1,
    fenderColor: 0x8f9888,
    wheelColor: 0x586250,
  },
  winter_heavy: {
    mainHex: 0x344528,
    darkHex: 0x4e5b4e,
    lightHex: 0x405334,
    camoMain: 'winter_heavy',
    camoDark: 'winter_dark',
    roughness: 0.82,
    metalness: 0.11,
    fenderColor: 0x9aa6a8,
    wheelColor: 0x4c5952,
  },
  summer_tri: {
    mainHex: 0x4e5f38,
    darkHex: 0x3b4929,
    lightHex: 0x5c6f42,
    camoMain: 'summer_tri',
    camoDark: 'summer_tri',
    roughness: 0.73,
    metalness: 0.16,
    fenderColor: 0x455231,
    wheelColor: 0x4b5836,
  },
  field_4bo_dusty: {
    mainHex: 0x5c6745,
    darkHex: 0x475035,
    lightHex: 0x6b7650,
    camoMain: 'field_4bo_dusty',
    camoDark: 'field_4bo_dusty',
    roughness: 0.84,
    metalness: 0.12,
    fenderColor: 0x54593e,
    wheelColor: 0x51573c,
  },
  prewar_3b: {
    mainHex: 0x354627,
    darkHex: 0x26341c,
    lightHex: 0x415430,
    camoMain: 'prewar_3b',
    camoDark: 'prewar_3b',
    roughness: 0.66,
    metalness: 0.22,
    fenderColor: 0x2d3c22,
    wheelColor: 0x334426,
  },
  berlin_guards: {
    mainHex: 0x3d4d30,
    darkHex: 0x2d3923,
    lightHex: 0x4b5d3b,
    camoMain: 'berlin_olive',
    camoDark: 'berlin_olive',
    roughness: 0.72,
    metalness: 0.19,
    fenderColor: 0x323f28,
    wheelColor: 0x39462e,
  },
  parade_4bo: {
    mainHex: 0x405430,
    darkHex: 0x2f4023,
    lightHex: 0x4e663b,
    camoMain: 'parade_4bo',
    camoDark: 'parade_4bo',
    roughness: 0.54,
    metalness: 0.24,
    fenderColor: 0x344627,
    wheelColor: 0x3a4d2b,
  },
};

const TACTICAL_TEX_CACHE = new Map();

/**
 * Places an authentic painted white WWII Red Army tactical numeral (e.g., "24", "513")
 * or air-recognition triangle (e.g., 67th Tank Regiment T-35A #537-70) on an armor face.
 */
export function createSovietWhiteMarkingMat(kind, text = '') {
  const key = `${kind}_${text}`;
  let tex = TACTICAL_TEX_CACHE.get(key);
  if (!tex) {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#ece8dc';
    if (kind === 'triangle') {
      // Crisp 67th Tank Regiment 1941 white air-identification triangle
      ctx.beginPath();
      ctx.moveTo(80, 12);
      ctx.lineTo(138, 84);
      ctx.lineTo(22, 84);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'number') {
      // Hand-stenciled WWII Red Army bold white turret/casemate tactical digits
      ctx.font = '900 66px "Arial Black", "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 80, 52);
    }

    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    TACTICAL_TEX_CACHE.set(key, tex);
  }
  return new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    depthWrite: false,
  });
}

export function addSovietWhiteTriangle(parent, x, y, z, size = 0.34, facing = 'right') {
  const mat = createSovietWhiteMarkingMat('triangle');
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size * 1.25, size * 0.78), mat);
  mesh.position.set(x, y, z);
  if (facing === 'right') mesh.rotation.y = Math.PI / 2;
  else if (facing === 'left') mesh.rotation.y = -Math.PI / 2;
  else if (facing === 'rear') mesh.rotation.y = Math.PI;
  parent.add(mesh);
  return mesh;
}

export function addSovietWhiteNumber(parent, text, x, y, z, width = 0.56, height = 0.34, facing = 'right') {
  const mat = createSovietWhiteMarkingMat('number', text);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  mesh.position.set(x, y, z);
  if (facing === 'right') mesh.rotation.y = Math.PI / 2;
  else if (facing === 'left') mesh.rotation.y = -Math.PI / 2;
  else if (facing === 'rear') mesh.rotation.y = Math.PI;
  parent.add(mesh);
  return mesh;
}

export function createSovietArmorScheme(
  e,
  schemeName = 'standard_4bo',
  { roughness, metalness } = {}
) {
  const effectiveScheme = (e && e.camoOverride) || schemeName;
  const def = SOVIET_SCHEME_DEFS[effectiveScheme] || SOVIET_SCHEME_DEFS.standard_4bo;
  const rMain = roughness ?? def.roughness ?? 0.72;
  const mMain = metalness ?? def.metalness ?? 0.16;

  return {
    oliveMain: e._track(
      createSovietPaintMaterial(def.mainHex, {
        camo: def.camoMain,
        roughness: rMain,
        metalness: mMain,
        seedOffset: 1,
      })
    ),
    oliveDark: e._track(
      createSovietPaintMaterial(def.darkHex, {
        camo: def.camoDark,
        roughness: Math.min(0.92, rMain + 0.06),
        metalness: Math.min(0.32, mMain + 0.04),
        seedOffset: 2,
      })
    ),
    oliveLight: e._track(
      createSovietPaintMaterial(def.lightHex, {
        camo: def.camoMain,
        roughness: Math.max(0.45, rMain - 0.04),
        metalness: mMain,
        seedOffset: 3,
      })
    ),
    fenderColor: def.fenderColor,
    wheelColor: def.wheelColor,
  };
}

/**
 * Ensures every camo-textured Soviet armor mesh (including custom BufferGeometries
 * like cast turrets, lofted casemates, pike noses, BoxGeometries & ExtrudeGeometries)
 * has distortion-free world-scaled triplanar box UVs so camouflage bands wrap cleanly
 * with zero flat-pixel fallbacks or seam stretching.
 */
export function ensureSovietCamoUVs(root, texScale = 0.34) {
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const fn = new THREE.Vector3();

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const hasCamo = mats.some((m) => m && m.userData && m.userData.isSovietCamo);
    if (!hasCamo) return;

    let geo = obj.geometry;
    if (geo.userData && geo.userData._sovietBoxUv) return;

    const needsTriplanar =
      !geo.attributes.uv || geo.type === 'BoxGeometry' || geo.type === 'ExtrudeGeometry';
    if (!needsTriplanar) return;

    // Guarantee smooth/flat normals exist before any non-indexed expansion
    if (!geo.attributes.normal) {
      geo.computeVertexNormals();
    }

    // For indexed custom geometries without UVs (e.g. cast turrets), expand to non-indexed
    // so smooth vertex normals are preserved verbatim while each triangle gets crisp
    // single-plane triplanar UVs with zero diagonal seam distortion.
    if (geo.index && !geo.attributes.uv) {
      geo = geo.toNonIndexed();
      obj.geometry = geo;
    }

    const pos = geo.attributes.position;
    if (!pos) return;
    const uvs = new Float32Array(pos.count * 2);

    if (!geo.index) {
      // Per-triangle dominant-axis projection (zero seam stretching across 45° diagonals)
      for (let i = 0; i + 2 < pos.count; i += 3) {
        a.fromBufferAttribute(pos, i);
        b.fromBufferAttribute(pos, i + 1);
        c.fromBufferAttribute(pos, i + 2);
        ab.subVectors(b, a);
        ac.subVectors(c, a);
        fn.crossVectors(ab, ac);
        const ax = Math.abs(fn.x);
        const ay = Math.abs(fn.y);
        const az = Math.abs(fn.z);

        for (let k = 0; k < 3; k++) {
          const vi = i + k;
          const px = pos.getX(vi);
          const py = pos.getY(vi);
          const pz = pos.getZ(vi);
          if (ay >= ax && ay >= az) {
            uvs[vi * 2] = px * texScale;
            uvs[vi * 2 + 1] = pz * texScale;
          } else if (ax >= az) {
            uvs[vi * 2] = pz * texScale;
            uvs[vi * 2 + 1] = py * texScale;
          } else {
            uvs[vi * 2] = px * texScale;
            uvs[vi * 2 + 1] = py * texScale;
          }
        }
      }
    } else {
      // Indexed BoxGeometry: vertices are already split per face with crisp face normals
      const nrm = geo.attributes.normal;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        const ax = Math.abs(nrm.getX(i));
        const ay = Math.abs(nrm.getY(i));
        const az = Math.abs(nrm.getZ(i));
        if (ay >= ax && ay >= az) {
          uvs[i * 2] = px * texScale;
          uvs[i * 2 + 1] = pz * texScale;
        } else if (ax >= az) {
          uvs[i * 2] = pz * texScale;
          uvs[i * 2 + 1] = py * texScale;
        } else {
          uvs[i * 2] = px * texScale;
          uvs[i * 2 + 1] = py * texScale;
        }
      }
    }

    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.userData._sovietBoxUv = true;
  });
}

let _redStarTex = null;

/**
 * Crisp WWII Soviet 5-pointed Red Star with white outline (used on BT-7 turret & Il-2 wings/tail).
 */
export function getSovietRedStarTexture() {
  if (_redStarTex) return _redStarTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const drawStar = (cx, cy, outerR, innerR) => {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? outerR : innerR;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  drawStar(64, 66, 56, 22.5);
  ctx.fillStyle = '#a81c19';
  ctx.fill();

  drawStar(64, 66, 52, 20.5);
  ctx.fillStyle = '#f5f1e4';
  ctx.fill();

  drawStar(64, 66, 44, 17.5);
  ctx.fillStyle = '#d12622';
  ctx.fill();

  _redStarTex = new THREE.CanvasTexture(canvas);
  _redStarTex.colorSpace = THREE.SRGBColorSpace;
  return _redStarTex;
}

/**
 * Builds a crisp solid 3D layered Soviet Red Star (white outer star + crimson inner star)
 * lying flat in the XZ plane facing +Y â€” 100% immune to alpha-sorting or plane-culling quirks!
 */
function create3DSovietStarMesh(outerR = 0.52, depth = 0.022) {
  const g = new THREE.Group();
  const makeStarShape = (rOut, rIn) => {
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

  const whiteGeo = new THREE.ExtrudeGeometry(makeStarShape(outerR, outerR * 0.4), {
    depth,
    bevelEnabled: false,
  });
  whiteGeo.rotateX(-Math.PI / 2);
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf5f1e4 });
  const whiteStar = new THREE.Mesh(whiteGeo, whiteMat);
  g.add(whiteStar);

  const redGeo = new THREE.ExtrudeGeometry(makeStarShape(outerR * 0.84, outerR * 0.34), {
    depth: depth * 1.35,
    bevelEnabled: false,
  });
  redGeo.rotateX(-Math.PI / 2);
  const redMat = new THREE.MeshBasicMaterial({ color: 0xd42520 });
  const redStar = new THREE.Mesh(redGeo, redMat);
  redStar.position.y = 0.002;
  g.add(redStar);

  return g;
}

export function addSovietRedStar(parent, x, y, z, size = 0.34, facing = 'right') {
  const mat = new THREE.MeshBasicMaterial({
    map: getSovietRedStarTexture(),
    transparent: true,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  mesh.position.set(x, y, z);
  if (facing === 'right') mesh.rotation.y = Math.PI / 2;
  else if (facing === 'left') mesh.rotation.y = -Math.PI / 2;
  else if (facing === 'top') mesh.rotation.x = -Math.PI / 2;
  else if (facing === 'bottom') mesh.rotation.x = Math.PI / 2;
  else if (facing === 'rear') mesh.rotation.y = Math.PI;
  parent.add(mesh);
  return mesh;
}



// ============================================================================
// 1. HIGH-POLY CAVALRY RABBIT TROOPER (OPTION B: UPRIGHT EARS + TILTED PILOTKA)
// ============================================================================

function smoothstep01(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Crisp 3D Soviet enamel 5-pointed Red Star pin (gold rim + crimson enamel face) for the Pilotka.
 */
function createPilotkaRedStar(outerR = 0.044) {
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
 * Sculpted WWII Red Army Pilotka (folded garrison "boat hat") with longitudinal top valley crease,
 * upturned scalloped side-curtain flaps, crimson tank-corps piping, and 3D Red Star badge.
 */
function buildSovietPilotka({
  woolHex = 0x58613d,
  creaseHex = 0x353c23,
  ridgeHex = 0x6f794d,
  pipingHex = 0xa62a26,
  widthScale = 1.02,
  lenScale = 1.08,
  heightScale = 1.08,
} = {}) {
  const cap = new THREE.Group();

  const uSegs = 56;
  const vSegs = 26;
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

    const rxBase = 0.115 * widthScale * prowPinch;
    const rzBase = (sinT >= 0 ? 0.215 : 0.2) * lenScale;
    const yBase = -0.016 * sinT * sinT;
    const yRidge = (0.128 + 0.022 * sinT - 0.01 * (1 - sinT * sinT)) * heightScale;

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
        ridgeLift = smoothstep01((uWall - 0.72) / 0.28) * 0.55;
      } else if (s <= 0.83) {
        const uFold = (s - 0.7) / 0.13;
        xMul = 0.74 * (1 - 0.32 * uFold);
        zMul = 1.04 - 0.05 * uFold;
        y = yRidge + 0.008 * Math.sin(uFold * Math.PI) - 0.006 * uFold;
        ridgeLift = (1 - uFold) * 0.7;
        creaseShade = uFold * 0.32;
      } else {
        const uCrease = (s - 0.83) / 0.17;
        xMul = 0.5 * (1 - uCrease);
        zMul = 0.99 - 0.1 * uCrease;
        const valleyDepth = 0.042 * heightScale * Math.pow(uCrease, 1.1) * (1 - 0.65 * Math.pow(absSin, 2.0));
        y = yRidge - 0.006 - valleyDepth;
        creaseShade = 0.32 + uCrease * 0.68;
      }

      positions[p] = cosT * rxBase * xMul;
      positions[p + 1] = y;
      positions[p + 2] = sinT * rzBase * zMul;

      tmp.copy(cWool);
      if (ridgeLift > 0) tmp.lerp(cRidge, ridgeLift * 0.52);
      if (creaseShade > 0) tmp.lerp(cCrease, creaseShade * 0.85);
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
      const c = a + 1;
      const d = b + 1;
      indices.push(a, c, b, b, c, d);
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

  // Folded upturned scalloped side-curtain flaps with crimson piping along the top rim
  const bUSegs = 56;
  const bVSegs = 12;
  const bPos = new Float32Array((bUSegs + 1) * (bVSegs + 1) * 3);
  const bCol = new Float32Array((bUSegs + 1) * (bVSegs + 1) * 3);
  const bIdx = [];
  const cCurtain = new THREE.Color(woolHex).multiplyScalar(0.92);
  const cPipe = pipingHex ? new THREE.Color(pipingHex) : new THREE.Color(ridgeHex);

  let bp = 0;
  for (let i = 0; i <= bUSegs; i++) {
    const theta = (i / bUSegs) * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const absSin = Math.abs(sinT);
    const prowPinch = 1 - 0.3 * Math.pow(absSin, 1.5);
    const rx = 0.123 * widthScale * prowPinch;
    const rz = (sinT >= 0 ? 0.223 : 0.208) * lenScale;
    const yBot = -0.018 * sinT * sinT - 0.004;
    const sideLift = (0.044 + 0.046 * (1 - Math.pow(absSin, 1.35))) * heightScale;

    for (let j = 0; j <= bVSegs; j++) {
      const t = j / bVSegs;
      const outBulge = 1 + 0.05 * Math.sin(t * Math.PI) - 0.08 * t;
      bPos[bp] = cosT * rx * outBulge;
      bPos[bp + 1] = yBot + t * sideLift;
      bPos[bp + 2] = sinT * rz * outBulge;

      tmp.copy(cCurtain);
      if (t > 0.84) {
        tmp.lerp(cPipe, pipingHex ? 0.92 : 0.45);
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

  // 3D Soviet enamel Red Star badge on front peak of Pilotka
  const star = createPilotkaRedStar(0.043 * Math.min(widthScale, heightScale));
  star.position.set(0, 0.072 * heightScale, 0.212 * lenScale);
  star.rotation.x = -0.14;
  cap.add(star);

  return cap;
}

/**
 * Builds a high-poly upright plush rabbit ear with smooth rigid-frame tip bend
 * (guarantees 100% outward vertex normals & zero dark fold shading at the tip!).
 */
function createUprightRabbitEar({
  outerHex = 0xd5b892,
  innerHex = 0xf6c9c0,
  length = 0.47,
  width = 0.092,
  thickness = 0.048,
  tipBendRad = 0,
  tipRollRad = 0,
} = {}) {
  const geo = new THREE.SphereGeometry(1, 30, 24);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cOuter = new THREE.Color(outerHex);
  const cInner = new THREE.Color(innerHex);
  const tmp = new THREE.Color();

  // Pre-integrate smooth bend centerline along t in [0, 1] so cross-sections rotate rigidly with zero pinch!
  const bendStart = 0.56;
  const sampleCenter = (t) => {
    const steps = 16;
    const dt = t / steps;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    let pitch = 0;
    let roll = 0;
    for (let s = 0; s < steps; s++) {
      const tm = (s + 0.5) * dt;
      const u = tm > bendStart ? (tm - bendStart) / (1 - bendStart) : 0;
      const bendFrac = u * u;
      pitch = tipBendRad * bendFrac;
      roll = tipRollRad * bendFrac;
      const ds = dt * length;
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);
      cx += ds * sr * cp;
      cy += ds * cr * cp;
      cz += ds * sp;
    }
    const uEnd = t > bendStart ? (t - bendStart) / (1 - bendStart) : 0;
    const bendEnd = uEnd * uEnd;
    return { cx, cy, cz, pitch: tipBendRad * bendEnd, roll: tipRollRad * bendEnd };
  };

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    const t = (uy + 1) * 0.5;
    const widthProfile = width * (0.58 + 0.58 * Math.sin(Math.pow(t, 0.85) * Math.PI));
    const thickProfile = thickness * (1.0 - 0.34 * t);

    const lx = ux * widthProfile;
    let lz = uz * thickProfile;
    if (uz > 0) {
      lz -= Math.exp(-Math.pow(ux / 0.52, 2)) * Math.sin(t * Math.PI) * 0.018;
    }

    const st = sampleCenter(t);
    const cp = Math.cos(st.pitch);
    const sp = Math.sin(st.pitch);
    const cr = Math.cos(st.roll);
    const sr = Math.sin(st.roll);

    // Rigid orthonormal frame around centerline (lx along rotated right, lz along rotated forward)
    const x = st.cx + lx * cr;
    const y = st.cy - lx * sr - lz * sp;
    const z = st.cz + lz * cp - Math.sin(t * Math.PI * 0.65) * 0.02;

    pos.setXYZ(i, x, y, z);

    tmp.copy(cOuter);
    if (uz > 0.12 && t > 0.12 && t < 0.88) {
      const innerMask =
        Math.exp(-Math.pow(ux / 0.56, 2)) *
        Math.sin(((t - 0.12) / 0.76) * Math.PI) *
        Math.min(1, (uz - 0.12) * 2.4);
      tmp.lerp(cInner, innerMask * 0.78);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = getPlushMaterial(0xffffff, { vertexColors: true, roughness: 0.94, bumpScale: 0.008 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildPlushSovietRabbit() {
  const head = new THREE.Group();

  // Option B: Warm sandy-fawn Jellycat cottontail with plump cream cheeks & cute stitched "w" smile
  const geo = new THREE.SphereGeometry(0.32, 56, 42);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const cCoat = new THREE.Color(0xd9be9a);
  const cCream = new THREE.Color(0xfaf2e4);
  const cShadow = new THREE.Color(0xb99a74);
  const cSmile = new THREE.Color(0x523429);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / 0.32;
    const ny = y / 0.32;
    const nz = z / 0.32;

    const cheekSwell = Math.exp(-Math.pow((ny + 0.17) / 0.4, 2)) * 0.15;
    const crownTaper = ny > 0.15 ? 1 - (ny - 0.15) * 0.15 : 1;
    x *= (1.03 + cheekSwell) * crownTaper;
    y *= 0.96;

    if (nz > 0.22) {
      const muzzleMask =
        Math.exp(-Math.pow(nx / 0.56, 2)) *
        Math.exp(-Math.pow((ny + 0.18) / 0.42, 2)) *
        Math.pow((nz - 0.22) / 0.78, 0.8);
      z += muzzleMask * 0.11;
      const padMask =
        Math.exp(-Math.pow((Math.abs(nx) - 0.24) / 0.22, 2)) *
        Math.exp(-Math.pow((ny + 0.24) / 0.24, 2)) *
        Math.max(0, nz - 0.35);
      z += padMask * 0.036;
      const eyeSocket =
        Math.exp(-Math.pow((Math.abs(nx) - 0.44) / 0.2, 2)) *
        Math.exp(-Math.pow((ny - 0.12) / 0.2, 2)) *
        Math.max(0, nz - 0.3);
      z -= eyeSocket * 0.028;
    }

    pos.setXYZ(i, x, y, z);

    tmp.copy(cCoat);
    const creamMask =
      Math.exp(-Math.pow(nx / 0.76, 2)) *
      Math.exp(-Math.pow((ny + 0.2) / 0.48, 2)) *
      Math.max(0, Math.min(1, (nz - 0.14) * 1.65));
    tmp.lerp(cCream, Math.min(1, creamMask * 0.94));
    if (ny < -0.45) {
      tmp.lerp(cShadow, Math.min(0.42, (-ny - 0.45) * 0.65));
    }

    // Cute stitched "w" bunny smile tucked below the plush pink nose
    if (nz > 0.76 && Math.abs(nx) < 0.24 && ny < -0.22 && ny > -0.46) {
      const stem = Math.abs(nx) < 0.022 && ny > -0.35 ? 1 - Math.abs(nx) / 0.022 : 0;
      const wY = -0.37 + Math.pow((Math.abs(nx) - 0.095) * 2.4, 2) * 0.13;
      const wCurve = Math.abs(ny - wY) < 0.02 ? 1 - Math.abs(ny - wY) / 0.02 : 0;
      tmp.lerp(cSmile, Math.max(stem * 0.48, wCurve * 0.56));
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const furMat = getPlushMaterial(0xffffff, { vertexColors: true, roughness: 0.94, bumpScale: 0.0085 });
  const skull = new THREE.Mesh(geo, furMat);
  skull.castShadow = true;
  skull.receiveShadow = true;
  head.add(skull);

  const nose = createPlushNoseMesh(0.056, 0xd98480);
  nose.position.set(0, -0.048, 0.395);
  head.add(nose);

  addSafetyEyes(head, { x: 0.146, y: 0.046, z: 0.285, radius: 0.046, color: 0x0b0909 });

  // Option B Upright Plush Ears: left ear tall & perky, right ear with a smooth plush forward-outward tip bend!
  const earL = createUprightRabbitEar({
    outerHex: 0xd5b892,
    innerHex: 0xf6c9c0,
    length: 0.47,
    width: 0.092,
    thickness: 0.048,
  });
  earL.position.set(-0.145, 0.22, -0.02);
  earL.rotation.z = 0.14;
  earL.rotation.y = -0.15;
  earL.rotation.x = -0.04;
  head.add(earL);

  const earR = createUprightRabbitEar({
    outerHex: 0xd5b892,
    innerHex: 0xf6c9c0,
    length: 0.47,
    width: 0.092,
    thickness: 0.048,
    tipBendRad: 0.72, // Smooth ~41° forward-outward plush tip bend with zero inverted normals!
    tipRollRad: 0.26,
  });
  earR.position.set(0.18, 0.2, -0.01);
  earR.rotation.z = -0.26;
  earR.rotation.y = 0.22;
  head.add(earR);

  // Jauntily angled WWII Red Army Pilotka (boat hat) with crimson piping & 3D Red Star badge!
  const pilotka = buildSovietPilotka({
    woolHex: 0x58613d,
    creaseHex: 0x353c23,
    ridgeHex: 0x6f794d,
    pipingHex: 0xa62a26,
    widthScale: 1.02,
    lenScale: 1.08,
    heightScale: 1.08,
  });
  pilotka.position.set(0.03, 0.255, 0.048);
  pilotka.rotation.set(0.14, 0.22, -0.18);
  head.add(pilotka);

  addPlushNeckScarf(head, { y: -0.25, radius: 0.22, tube: 0.065, colorHex: 0x5c4734, shoulderHex: 0xd9be9a });

  return head;
}

// ============================================================================
// 4. AUTHENTIC SOVIET BM-13 M-13 132mm KATYUSHA ROCKET (SLENDER 11:1 PROFILE)
// ============================================================================

/**
 * Builds an authentic slender WWII Soviet M-13 132mm Katyusha rocket oriented along +Z:
 * - Long sleek 11:1 cylindrical rocket motor tube + slightly wider HE warhead collar
 * - Sharp ogive ballistic nose cone + brass percussion fuze tip
 * - 4 long, thin swept sheet-metal cruciform stabilizer tail fins
 * - Long roaring orange-white motor flame & smoke plume!
 */
export function createKatyushaRocketMesh() {
  const g = new THREE.Group();
  const motorMat = makeStyledMaterial(0x4a5738, { roughness: 0.56, metalness: 0.36 });
  const warheadMat = makeStyledMaterial(0x3a4332, { roughness: 0.48, metalness: 0.44 });
  const steelMat = makeStyledMaterial(0x2b3033, { roughness: 0.44, metalness: 0.62 });
  const brassMat = makeStyledMaterial(0xe3b84b, { roughness: 0.3, metalness: 0.7 });
  const redBandMat = makeStyledMaterial(0xc93028, { roughness: 0.5 });
  const plumeMat = new THREE.MeshBasicMaterial({ color: 0xff8c24, transparent: true, opacity: 0.94 });
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xfffce4 });
  const smokeMat = new THREE.MeshBasicMaterial({ color: 0xe6e4da, transparent: true, opacity: 0.48 });

  // Long slender M-13 cylindrical rocket motor tube (len = 1.55, r = 0.064)
  const motorTube = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.062, 1.55, 12), motorMat);
  motorTube.rotation.x = Math.PI / 2;
  motorTube.position.z = -0.14;
  g.add(motorTube);

  // Subtle stepped HE warhead casing near front + Soviet red HE stencil ring
  const warheadBody = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.07, 0.42, 12), warheadMat);
  warheadBody.rotation.x = Math.PI / 2;
  warheadBody.position.z = 0.72;
  g.add(warheadBody);

  const heBand = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.07, 12), redBandMat);
  heBand.rotation.x = Math.PI / 2;
  heBand.position.z = 0.82;
  g.add(heBand);

  // Sharp elongated ballistic ogive nose cone + brass percussion nose fuze
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.36, 12), warheadMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 1.11;
  g.add(nose);

  const fuze = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.11, 8), brassMat);
  fuze.rotation.x = Math.PI / 2;
  fuze.position.z = 1.34;
  g.add(fuze);

  // Rear venturi nozzle throat ring
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.052, 0.14, 12), steelMat);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.z = -0.96;
  g.add(nozzle);

  // 4 authentic long thin swept sheet-metal cruciform tail stabilizer fins!
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0.058);
  finShape.lineTo(0.42, 0.058);
  finShape.lineTo(0.14, 0.2);
  finShape.lineTo(0, 0.2);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.014, bevelEnabled: false });
  finGeo.translate(0, 0, -0.007);
  finGeo.rotateY(-Math.PI / 2); // Align along +Z (0..0.42 forward from tail!)

  for (let f = 0; f < 4; f++) {
    const fin = new THREE.Mesh(finGeo, steelMat);
    fin.position.z = -0.94;
    fin.rotation.z = (f * Math.PI) / 2;
    g.add(fin);
  }

  // Roaring M-13 exhaust flame + white-hot inner core + trailing smoke streak cone!
  const plume = new THREE.Mesh(new THREE.ConeGeometry(0.13, 1.95, 10), plumeMat);
  plume.rotation.x = -Math.PI / 2;
  plume.position.z = -1.96;
  g.add(plume);

  const core = new THREE.Mesh(new THREE.ConeGeometry(0.065, 1.05, 8), coreMat);
  core.rotation.x = -Math.PI / 2;
  core.position.z = -1.52;
  g.add(core);

  const smokeCone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 2.8, 10), smokeMat);
  smokeCone.rotation.x = -Math.PI / 2;
  smokeCone.position.z = -3.45;
  g.add(smokeCone);

  return g;
}
