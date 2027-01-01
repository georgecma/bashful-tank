import * as THREE from 'three';

/**
 * Swappable "serious" art-style prototypes, selected via the `?art=` URL param. A treatment
 * grades the ENTIRE world, not just the lighting: every stage palette color (ground, foliage,
 * trunks, rocks, roads, sky/fog), every model/prop material (via `makeStyledMaterial`), the
 * hemi/sun/fill lights, the fog density and tone-mapping exposure, and the most visible combat
 * FX (explosions, muzzle flash, tracers). `null`/absent = the original vibrant cartoon look.
 *
 * Grading math (see `gradeArtColor`): hue is kept; saturation is multiplied by `sat`; lightness
 * is `l*lightMul + lift` (clamped); then the result is lerped `tintAmt` toward `tint`. A low
 * `sat` + high `tintAmt` collapses the palette toward a single mood color, which is what keeps
 * the three treatments far apart even after H.264 compression. The three are pushed to opposite
 * corners of a value+hue triangle: gritty = flat mid-grey olive, weathered = bright warm tan,
 * stark = dark cold blue.
 */
export const ART_TREATMENTS = {
  // WWII documentary: heavily desaturated olive-grey, flat overcast light (weak sun, strong
  // ambient fill so shadows wash out), thick haze.
  gritty:    { sat: 0.20, tint: 0x6d7064, tintAmt: 0.54, lift: 0.00,  lightMul: 0.92, sun: 0.52, hemi: 1.18, fill: 1.10, fog: 2.4,  exposure: 0.85 },
  // North-Africa / late-summer Ostfront: strong sun-bleached sepia-tan dust. Greens collapse to
  // dry tan/brown (low sat + heavy warm tint), bright warm key, light warm haze.
  weathered: { sat: 0.28, tint: 0xcaa05c, tintAmt: 0.58, lift: 0.09,  lightMul: 1.02, sun: 1.05, hemi: 0.92, fill: 0.92, fog: 1.35, exposure: 1.04 },
  // Winter-noir: near-monochrome cold steel-blue, hard key light + crushed shadows (weak ambient
  // fill), thin cold air.
  stark:     { sat: 0.15, tint: 0x54697f, tintAmt: 0.52, lift: -0.08, lightMul: 0.82, sun: 1.22, hemi: 0.44, fill: 0.26, fog: 0.95, exposure: 0.76 },
};

// Module-level active treatment — the single source of truth shared by the scene lighting, the
// world builder (forest.js), the material factory below, and the combat FX (combat.js). Set once
// from `?art=` before any of those build their materials. `null` = stock vibrant look.
let _activeArt = null;

/** Selects the active treatment by id (gritty/weathered/stark); returns the treatment or null. */
export function setActiveArtTreatment(id) {
  _activeArt = ART_TREATMENTS[id] || null;
  return _activeArt;
}

/** The active treatment object, or null when no `?art=` look is selected. */
export function getActiveArtTreatment() {
  return _activeArt;
}

/**
 * Grades any color (hex number, '#rrggbb' string, or THREE.Color) under the active treatment and
 * returns a NEW THREE.Color. Identity (plain copy of the input) when no treatment is active, so
 * the default render is byte-identical to stock.
 */
export function gradeArtColor(input) {
  const c = new THREE.Color(input);
  const t = _activeArt;
  if (!t) return c;
  const hsl = {};
  c.getHSL(hsl);
  const l = Math.max(0, Math.min(1, hsl.l * t.lightMul + (t.lift || 0)));
  c.setHSL(hsl.h, hsl.s * t.sat, l);
  if (t.tint) c.lerp(new THREE.Color(t.tint), t.tintAmt);
  return c;
}

/** Grades a hex number and returns a hex number (for cfg fields / road colors that stay numeric). */
export function gradeArtHex(input) {
  return gradeArtColor(input).getHex();
}

/** Grades a '#rrggbb' CSS string and returns a '#rrggbb' string (for ground canvas fill colors). */
export function gradeArtCss(input) {
  return '#' + gradeArtColor(input).getHexString();
}

/**
 * Generates a 4-band toon gradient texture for stylized cartoon-realism shading.
 */
export function createToonGradient() {
  const data = new Uint8Array([
    85, 85, 85, 255,
    145, 145, 145, 255,
    210, 210, 210, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Shared painted-metal / cartoon-realism material factory — the single factory for every model
 * and prop (tanks, guns, trees, rocks, teeth, buildings, outposts, pickups, shells). The diffuse
 * `color` is graded through the active art treatment so the whole 3D world re-tints to the mood;
 * `emissive` is passed through untouched (the hit-flash system mutates emissive, and keys off it
 * being 0, so grading only the diffuse keeps flashes working).
 */
export function makeStyledMaterial(color, { roughness = 0.72, metalness = 0.14, flatShading = false, emissive = 0x000000, emissiveIntensity = 0 } = {}) {
  return new THREE.MeshStandardMaterial({
    color: gradeArtColor(color),
    roughness,
    metalness,
    flatShading,
    emissive,
    emissiveIntensity,
  });
}

/**
 * Generates a rich painted forest ground canvas texture per biome.
 */
export function createGroundTexture(biome) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Base fill
  ctx.fillStyle = biome.groundBase;
  ctx.fillRect(0, 0, size, size);

  // Soft painterly patches
  let seed = biome.seed || 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 10 + rand() * 36;
    ctx.fillStyle = biome.groundPatches[Math.floor(rand() * biome.groundPatches.length)];
    ctx.globalAlpha = 0.16 + rand() * 0.2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine blades, needles, leaves, or snow sparkles
  for (let i = 0; i < 1600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = biome.groundSpecks[Math.floor(rand() * biome.groundSpecks.length)];
    ctx.globalAlpha = 0.35 + rand() * 0.45;
    const w = 2 + rand() * 4;
    const h = 2 + rand() * 5;
    ctx.fillRect(x, y, w, h);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class GameScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x6e9c63);
    this.scene.fog = new THREE.FogExp2(0x6e9c63, 0.0085);

    // 2.5D angled top-down camera (tight FOV for crisp diorama feel)
    this.camera = new THREE.PerspectiveCamera(
      36,
      window.innerWidth / window.innerHeight,
      1,
      260
    );

    // Camera offset vector: high above and slightly south for classic 2.5D top-down
    this.camOffset = new THREE.Vector3(0, 34, 24);
    this.camLookPos = new THREE.Vector3(0, 0, 0);
    this.camZoom = 1.0;
    this.camOrbitAngle = 0;
    this.cinematic = null;
    this.shakeTime = 0;
    this.shakeIntensity = 0;

    // Lights
    this.hemiLight = new THREE.HemisphereLight(0xdff5ff, 0x3b4d2b, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff4d6, 1.85);
    this.sunLight.position.set(28, 46, 22);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    const d = 44;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 140;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Subtle cool rim/fill light from opposite side for readable silhouettes
    this.fillLight = new THREE.DirectionalLight(0x9bc4e8, 0.45);
    this.fillLight.position.set(-24, 20, -24);
    this.scene.add(this.fillLight);

    // Grounded 3D aiming reticle (visible in mouse/independent aim or forward guide)
    this.reticleGroup = this._createReticle();
    this.scene.add(this.reticleGroup);

    // Diegetic reload arc ring beneath player tank
    this.reloadRing = this._createReloadRing();
    this.scene.add(this.reloadRing.group);

    // Raycaster for mouse-to-ground aiming
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    window.addEventListener('resize', () => this.onResize());
  }

  _createReticle() {
    const group = new THREE.Group();
    const outerGeo = new THREE.RingGeometry(1.15, 1.38, 32);
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
    });
    const outer = new THREE.Mesh(outerGeo, outerMat);
    outer.rotation.x = -Math.PI / 2;
    outer.renderOrder = 40;
    group.add(outer);

    const innerGeo = new THREE.RingGeometry(0.15, 0.3, 16);
    const inner = new THREE.Mesh(innerGeo, outerMat);
    inner.rotation.x = -Math.PI / 2;
    inner.renderOrder = 40;
    group.add(inner);

    // 4 tick marks
    const tickGeo = new THREE.PlaneGeometry(0.18, 0.55);
    for (let i = 0; i < 4; i++) {
      const tick = new THREE.Mesh(tickGeo, outerMat);
      tick.rotation.x = -Math.PI / 2;
      tick.renderOrder = 40;
      const a = (i * Math.PI) / 2;
      tick.position.set(Math.sin(a) * 1.55, 0, Math.cos(a) * 1.55);
      tick.rotation.z = -a;
      group.add(tick);
    }

    group.position.y = 0.08;
    return group;
  }

  _createReloadRing() {
    const group = new THREE.Group();
    const bgGeo = new THREE.RingGeometry(2.65, 2.9, 40);
    const bgMat = new THREE.MeshBasicMaterial({
      color: 0x1a1e16,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const bg = new THREE.Mesh(bgGeo, bgMat);
    bg.rotation.x = -Math.PI / 2;
    group.add(bg);

    const fgMat = new THREE.MeshBasicMaterial({
      color: 0xf7c948,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const fg = new THREE.Mesh(new THREE.RingGeometry(2.68, 2.88, 40, 1, 0, Math.PI * 2), fgMat);
    fg.rotation.x = -Math.PI / 2;
    fg.position.y = 0.01;
    group.add(fg);

    group.position.y = 0.06;
    return { group, fg, fgMat, lastRatio: 1 };
  }

  updateReloadRing(x, z, ratio, isSuperHE, groundY = 0) {
    this.reloadRing.group.position.set(x, groundY + 0.09, z);
    const clamped = Math.max(0.01, Math.min(1, ratio));
    if (Math.abs(clamped - this.reloadRing.lastRatio) > 0.012) {
      this.reloadRing.fg.geometry.dispose();
      this.reloadRing.fg.geometry = new THREE.RingGeometry(
        2.68,
        2.9,
        36,
        1,
        Math.PI / 2,
        clamped * Math.PI * 2
      );
      this.reloadRing.lastRatio = clamped;
    }
    if (clamped >= 0.995) {
      this.reloadRing.fgMat.color.setHex(isSuperHE ? 0xff7b29 : 0xa9ec68);
      this.reloadRing.fgMat.opacity = 0.72;
    } else {
      this.reloadRing.fgMat.color.setHex(0xf5c249);
      this.reloadRing.fgMat.opacity = 0.85;
    }
  }

  // Selects a `?art=` treatment (gritty/weathered/stark) or null for the stock cartoon look.
  // Returns true if a valid treatment was applied. Delegates to the module-level active treatment
  // so the world builder and material factory grade against the same pick. Takes effect on the
  // next applyBiomeLighting.
  setArtTreatment(id) {
    this.artTreatment = setActiveArtTreatment(id);
    return !!this.artTreatment;
  }

  // Desaturates + tints a biome color under the active art treatment (identity if none).
  _gradeArtColor(hex) {
    return gradeArtColor(hex);
  }

  applyBiomeLighting(biome) {
    const t = this.artTreatment;
    const sky = this._gradeArtColor(biome.skyFog);
    this.scene.background = sky;
    this.scene.fog = new THREE.FogExp2(sky.getHex(), biome.fogDensity * (t ? t.fog : 1));
    this.hemiLight.color.copy(this._gradeArtColor(biome.hemiSky));
    this.hemiLight.groundColor.copy(this._gradeArtColor(biome.hemiGround));
    this.hemiLight.intensity = biome.hemiIntensity * (t ? t.hemi : 1);
    this.sunLight.color.copy(this._gradeArtColor(biome.sunColor));
    this.sunLight.intensity = biome.sunIntensity * (t ? t.sun : 1);
    this.fillLight.color.copy(this._gradeArtColor(biome.fillColor));
    this.fillLight.intensity = 0.45 * (t ? t.fill : 1);
    this.renderer.toneMappingExposure = t ? t.exposure : 1.08;
  }

  addShake(intensity, duration = 0.25) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  screenToGround(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const out = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, out)) {
      return out;
    }
    return null;
  }

  /**
   * Starts a smooth cinematic camera glide to (x, z), holds (optionally orbiting around
   * the target with `orbitSpeed` rad/s!), then glides seamlessly back to lock onto KV-2
   * (or fires `onEnd` directly at the end of hold when `keepOnEnd: true`, e.g. Victory Orbit!).
   */
  playCinematicShot({
    x,
    z,
    duration = 4.2,
    zoom = 1.22,
    panInSec = 0.72,
    panOutSec = 0.75,
    orbitSpeed = 0,
    keepOnEnd = false,
    onEnd = null,
  }) {
    const holdSec = Math.max(1.2, duration - panInSec - (keepOnEnd ? 0 : panOutSec));
    this.cinematic = {
      targetX: x,
      targetZ: z,
      startX: this.camLookPos.x,
      startZ: this.camLookPos.z,
      startZoom: this.camZoom || 1.0,
      startOrbit: this.camOrbitAngle || 0,
      zoom,
      panInSec,
      holdSec,
      panOutSec,
      orbitSpeed,
      keepOnEnd,
      elapsed: 0,
      phase: 'in', // 'in' | 'hold' | 'out'
      outStartX: x,
      outStartZ: z,
      outStartZoom: zoom,
      outStartOrbit: 0,
      outElapsed: 0,
      onEnd,
    };
  }

  /**
   * Smoothly cuts an active cinematic shot straight into its quick return-to-KV-2 glide
   * (or finishes immediately if `keepOnEnd` Victory Orbit).
   */
  skipCinematic() {
    if (!this.cinematic) return false;
    if (this.cinematic.keepOnEnd) {
      const cb = this.cinematic.onEnd;
      this.cinematic = null;
      this.camZoom = 1.0;
      this.camOrbitAngle = 0;
      if (cb) cb();
      return true;
    }
    if (this.cinematic.phase !== 'out') {
      this.cinematic.phase = 'out';
      this.cinematic.outStartX = this.camLookPos.x;
      this.cinematic.outStartZ = this.camLookPos.z;
      this.cinematic.outStartZoom = this.camZoom;
      this.cinematic.outStartOrbit = this.camOrbitAngle || 0;
      this.cinematic.panOutSec = 0.36;
      this.cinematic.outElapsed = 0;
      return true;
    }
    return false;
  }

  cancelCinematic() {
    this.camZoom = 1.0;
    this.camOrbitAngle = 0;
    if (this.cinematic) {
      const cb = this.cinematic.onEnd;
      this.cinematic = null;
      if (cb) cb();
    }
  }

  isCinematicActive() {
    return !!this.cinematic;
  }

  updateCamera(targetPos, aimDirX, aimDirZ, dt) {
    const desiredLookX = targetPos.x + aimDirX * 3.2;
    const desiredLookZ = targetPos.z + aimDirZ * 3.2;
    const ease = (u) => {
      const t = Math.max(0, Math.min(1, u));
      return t * t * (3 - 2 * t);
    };

    if (this.cinematic) {
      const c = this.cinematic;
      c.elapsed += dt;
      if (c.phase === 'in') {
        const k = ease(c.elapsed / Math.max(0.05, c.panInSec));
        this.camLookPos.x = c.startX + (c.targetX - c.startX) * k;
        this.camLookPos.z = c.startZ + (c.targetZ - c.startZ) * k;
        this.camZoom = c.startZoom + (c.zoom - c.startZoom) * k;
        if (c.orbitSpeed) {
          this.camOrbitAngle += c.orbitSpeed * dt * k;
        }
        if (c.elapsed >= c.panInSec) {
          c.phase = 'hold';
        }
      } else if (c.phase === 'hold') {
        this.camLookPos.x = c.targetX;
        this.camLookPos.z = c.targetZ;
        this.camZoom = c.zoom;
        if (c.orbitSpeed) {
          this.camOrbitAngle += c.orbitSpeed * dt;
        }
        if (c.elapsed >= c.panInSec + c.holdSec) {
          if (c.keepOnEnd) {
            const cb = c.onEnd;
            this.cinematic = null;
            if (cb) cb();
          } else {
            c.phase = 'out';
            c.outStartX = this.camLookPos.x;
            c.outStartZ = this.camLookPos.z;
            c.outStartZoom = this.camZoom;
            c.outStartOrbit = this.camOrbitAngle || 0;
            c.outElapsed = 0;
          }
        }
      } else {
        c.outElapsed += dt;
        const k = ease(c.outElapsed / Math.max(0.05, c.panOutSec));
        this.camLookPos.x = c.outStartX + (desiredLookX - c.outStartX) * k;
        this.camLookPos.z = c.outStartZ + (desiredLookZ - c.outStartZ) * k;
        this.camZoom = c.outStartZoom + (1.0 - c.outStartZoom) * k;
        this.camOrbitAngle = c.outStartOrbit * (1 - k);
        if (c.outElapsed >= c.panOutSec) {
          const cb = c.onEnd;
          this.cinematic = null;
          this.camZoom = 1.0;
          this.camOrbitAngle = 0;
          if (cb) cb();
        }
      }
    } else {
      const smooth = 1 - Math.exp(-5.8 * dt);
      this.camLookPos.x += (desiredLookX - this.camLookPos.x) * smooth;
      this.camLookPos.z += (desiredLookZ - this.camLookPos.z) * smooth;
      this.camZoom += (1.0 - this.camZoom) * Math.min(1, dt * 6);
      this.camOrbitAngle *= Math.max(0, 1 - dt * 6);
    }

    let sx = 0;
    let sy = 0;
    let sz = 0;
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const amp = this.shakeIntensity * (this.shakeTime / 0.28);
      sx = (Math.random() - 0.5) * 2 * amp;
      sy = (Math.random() - 0.5) * amp;
      sz = (Math.random() - 0.5) * 2 * amp;
      if (this.shakeTime <= 0) this.shakeIntensity = 0;
    }

    // Pull camera cleanly back ONLY on narrow portrait screens (aspect < 1.0) so mobile
    // players can see approaching flanks; desktop PC (aspect >= 1.0) stays 100% identical!
    const portraitZoom =
      this.camera.aspect < 1.0
        ? Math.min(1.52, 1.04 / Math.max(0.58, this.camera.aspect))
        : 1.0;
    // Suppression pulls the camera in a hair (MG fire rattling the vision ports). <1 = zoomed in.
    const finalZoom = portraitZoom * (this.camZoom || 1.0) * (this.suppressionZoom || 1.0);

    // Apply optional azimuthal camera orbit around active focus (0 rad = standard south offset)
    const cosA = Math.cos(this.camOrbitAngle || 0);
    const sinA = Math.sin(this.camOrbitAngle || 0);
    const offX = (this.camOffset.x * cosA + this.camOffset.z * sinA) * finalZoom;
    const offZ = (-this.camOffset.x * sinA + this.camOffset.z * cosA) * finalZoom;

    this.camera.position.set(
      this.camLookPos.x + offX + sx,
      this.camOffset.y * finalZoom + sy,
      this.camLookPos.z + offZ + sz
    );
    this.camera.lookAt(this.camLookPos.x, 0.8, this.camLookPos.z);

    // Keep shadow frustum centered around active camera focus (KV-2 or cinematic target)
    this.sunLight.position.set(
      this.camLookPos.x + 28,
      46,
      this.camLookPos.z + 22
    );
    this.sunLight.target.position.set(this.camLookPos.x, 0, this.camLookPos.z);
    this.sunLight.target.updateMatrixWorld();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }
}
