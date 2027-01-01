import * as THREE from 'three';

/**
 * CINEMATIC RENDERING UPGRADES — a demo-only "low-poly → cinematic" transformation applied to the
 * Cologne stage (科隆废墟). Twelve named rendering techniques layer on cumulatively; each produces a
 * VISIBLE on-screen change so a narrated video can name a term and show the scene snap up a level.
 *
 * This module is ONLY constructed when the `?cine` URL param is present (see main.js). With no param
 * the game is byte-identical stock: nothing here runs, no method on the renderer/scene/combat is
 * touched. Steps apply/revert incrementally so `setCineLevel(n)` snaps a single step in or out at
 * runtime without a reload (that is how the recording shows each upgrade land).
 *
 * Hand-rolled only — no examples/jsm (no EffectComposer, no Reflector). The planar reflection is a
 * compact classic mirror (render-to-texture + reflected camera + projective UVs + oblique clip).
 */

export const CINE_STEPS = [
  { term: 'Procedural noise', effect: '平坦地面 → 泥泞与瓦砾 · Flat ground becomes mud and rubble' },
  { term: 'Normal maps', effect: '履带压进泥地 · Tank tracks press into the earth' },
  { term: 'Roughness map', effect: '水洼反光，泥土无光 · Puddles shine, mud stays dull' },
  { term: 'Ambient occlusion', effect: '废墟下聚起阴影 · Shade gathers under the ruins' },
  { term: 'HDR sky', effect: '燃烧的夕阳 · A burning sunset rolls in' },
  { term: 'Soft shadows', effect: '长影横过街道 · Long soft shadows fall across the street' },
  { term: 'Planar reflections', effect: '水浸广场成镜面 · The flooded square turns to a mirror' },
  { term: 'Dynamic lights', effect: '每发炮火照亮街道 · Every shot lights up the street' },
  { term: 'Particles', effect: '火光与硝烟绽放 · Fire and smoke bloom from each shell' },
  { term: 'Volumetric light', effect: '阳光穿透尘埃 · Sun rays cut through the dust' },
  { term: 'Camera shake', effect: '冲击更有力 · Impacts hit harder' },
  { term: 'Color grade', effect: '电影级调色 · A film-like finish' },
];

// Readability tuning presets. `cinematic` is the original full-dark demo look (the ?cine=N values
// baked into steps 5/9/12). `play` keeps all 12 upgrades on but lifts exposure/fill + grade
// brightness, thins & shortens combat smoke, and eases the vignette so the tank and enemies stay
// clearly legible mid-fight. Everything else — reflections, god-rays, dynamic lights, shake — is
// identical between the two. The apply methods read `this.tuning` at apply time, so a preset must be
// selected BEFORE stepping up (see applyPreset / main.js ?cine=play branch).
// `emberCount` / `muzzleCount` scale the step-8/9 combat FX (the main combat-frame cost; `play`
// halves them so fights hold frame-rate at a desktop resolution). Grade filters keep only mild
// contrast/saturate/brightness — the old sepia + hue-rotate crushed the whole scene into one
// red-orange channel (the "monochrome" complaint), so they are gone; warmth now comes from the
// sunset lighting, which preserves hue separation.
const TUNING_PRESETS = {
  cinematic: {
    exposure: 1.26, sunIntensity: 2.3, hemiIntensity: 0.7, fogDensity: 0.0052,
    smokeCount: 8, smokeScaleBase: 1.1, smokeScaleRand: 0.9, smokeLifeBase: 1.6, smokeLifeRand: 1.2,
    emberCount: 10, muzzleCount: 6,
    gradeFilter: 'contrast(1.12) saturate(1.05) brightness(1.02)',
    vignetteAlpha: 0.4,
  },
  play: {
    exposure: 1.66, sunIntensity: 2.6, hemiIntensity: 1.32, fogDensity: 0.0022,
    smokeCount: 3, smokeScaleBase: 0.6, smokeScaleRand: 0.5, smokeLifeBase: 0.7, smokeLifeRand: 0.5,
    emberCount: 5, muzzleCount: 3,
    // Lift brightness/saturation so the new whitewashed masonry reads white-ish at dusk (item 5),
    // not mud-brown — the sunset warmth stays in the lighting, not crushed into the grade.
    gradeFilter: 'contrast(1.05) saturate(1.09) brightness(1.18)',
    vignetteAlpha: 0.18,
  },
};

// Fixed low-sun azimuth for the sunset (points from the south-west). Shafts/skydome/shadows align.
const SUN_DIR = new THREE.Vector3(-0.72, 0, 0.69).normalize();
// Rain PUDDLES scattered along the plaza & side streets — NOT one giant flooded square (that read
// as a single dark mirror slab). A handful of small irregular pools, each reflective (they all
// share ONE reflection RT + one water material) with soft darkened edges so they read as rain
// puddles, not a lake. Tucked beside the z=10 ruin pair and down the side streets so their sunlit
// walls still mirror. y just above ground; rx/rz give each an irregular oval footprint (2–5u).
const PUDDLES = [
  { x: -14, z: 12, rx: 3.2, rz: 2.3 },
  { x: 15, z: 8, rx: 2.6, rz: 3.4 },
  { x: -3, z: -6, rx: 2.2, rz: 1.7 },
  { x: 6, z: 20, rx: 1.9, rz: 2.6 },
  { x: -22, z: -18, rx: 2.8, rz: 2.0 },
];
const PUDDLE_Y = 0.075;

export class CinematicUpgrades {
  constructor(game) {
    this.game = game;
    this.gs = game.gameScene;
    this.scene = this.gs.scene;
    this.renderer = this.gs.renderer;
    this.camera = this.gs.camera;
    this.world = game.world;
    this.combat = game.combat;
    this.canvas = this.renderer.domElement;

    this.level = 0;
    this.preset = 'cinematic';
    this.tuning = { ...TUNING_PRESETS.cinematic };
    this.group = new THREE.Group();
    this.group.name = 'cineGroup';
    this.scene.add(this.group);

    // Saved stock state, restored exactly on revert (so stepping down is clean).
    this.saved = {};

    // Per-step scene handles (null until the step is applied).
    this.mud = null;          // detailed ground overlay (noise/normal/roughness layer)
    this.trackGroup = null;
    this.puddleGroup = null;
    this.aoGroup = null;
    this.aoBlobs = [];        // dynamic contact shade under player + enemies
    this.skydome = null;
    this.reflector = null;    // { water, rt, cam, textureMatrix, ... }
    this.shaftGroup = null;
    this.lightPool = [];      // pooled dynamic PointLights
    this.vignette = null;

    this._shaderErrored = false;

    // Shared procedural textures (built lazily, disposed in dispose()).
    this._tex = {};

    // Wrap combat + scene hooks ONCE. They self-gate on this.level, so below their step they are
    // inert — and this module never exists in the stock game, so stock combat/shake are untouched.
    this._wrapHooks();

    this._buildStepCardDom();
  }

  // ---- public API --------------------------------------------------------

  // Select a readability preset ('cinematic' | 'play'). Must be called BEFORE stepping up, since the
  // apply methods snapshot this.tuning when their step lands; calling it after only affects steps
  // re-applied later. Returns the active preset name.
  applyPreset(name) {
    const p = TUNING_PRESETS[name];
    if (!p) return this.preset;
    this.preset = name;
    this.tuning = { ...TUNING_PRESETS.cinematic, ...p };
    return name;
  }

  setCineLevel(n) {
    n = Math.max(0, Math.min(12, Math.floor(Number(n) || 0)));
    if (n === this.level) return this.level;
    while (this.level < n) {
      this.level++;
      try { this['_apply' + this.level](); } catch (e) { console.warn('[cine] apply', this.level, e); }
    }
    while (this.level > n) {
      try { this['_revert' + this.level](); } catch (e) { console.warn('[cine] revert', this.level, e); }
      this.level--;
    }
    return this.level;
  }

  // Called once per frame from main._updatePlaying (after updateCamera, before render).
  update(dt) {
    this.clock = (this.clock || 0) + dt;
    if (this.level >= 5) this._driveSun();
    if (this.level >= 4) this._updateAoBlobs();
    if (this.lightPool.length) this._updateLights(dt);
    if (this.level >= 10 && this.shaftGroup) this._animateShafts();
    // Planar reflection renders the whole scene a second time (the single biggest frame cost, ~6ms
    // at desktop resolution). Water tolerates a 30 Hz mirror, so refresh it every other frame — the
    // projected texture from the previous frame stays on the plane between updates.
    if (this.level >= 7 && this.reflector) {
      this._reflFrame = !this._reflFrame;
      if (this._reflFrame) this._renderReflection();
    }
  }

  dispose() {
    this.setCineLevel(0);
    this._unwrapHooks();
    if (this.group.parent) this.group.parent.remove(this.group);
    for (const k in this._tex) { const t = this._tex[k]; if (t && t.dispose) t.dispose(); }
    if (this.stepCard && this.stepCard.parentNode) this.stepCard.parentNode.removeChild(this.stepCard);
  }

  // ========================================================================
  // STEP 1 — Procedural noise: flat ground → mud & rubble
  // ========================================================================
  _apply1() {
    const span = this.world.stage.mapHalfSize * 2 + 8;
    const albedo = this._mudAlbedo();
    const mat = new THREE.MeshStandardMaterial({
      // Eased opacity (was 0.82): a damp weathering layer, NOT an opaque mud blanket — the stock grey
      // cobble/pavement reads through on the avenue (item 5: "mud confined to craters/edges").
      map: albedo, transparent: true, opacity: 0.5, roughness: 0.96, metalness: 0.0,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(span, span), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.05;
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    this.group.add(mesh);
    this.mud = mesh;

    // Scattered 3D rubble chunks read as debris even where the overlay is subtle.
    const rub = new THREE.Group();
    const rand = this._seeded(909);
    const geo = new THREE.DodecahedronGeometry(0.5, 0);
    // Lighter warm-grey stone so chunks catch the sunset instead of going near-black (black
    // chunks read as holes punched in the ground at desktop resolution).
    const mats = [0x837a6c, 0x938a7b, 0x6f675a, 0x9c9283].map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1.0, flatShading: true })
    );
    this._rubbleMats = mats;
    const half = this.world.stage.mapHalfSize;
    for (let i = 0; i < 55; i++) {
      const x = (rand() * 2 - 1) * (half - 6);
      const z = (rand() * 2 - 1) * (half - 6);
      if (this._inBuilding(x, z, 1.5)) continue;
      const m = new THREE.Mesh(geo, mats[Math.floor(rand() * mats.length)]);
      const s = 0.18 + rand() * 0.5;
      m.scale.set(s * (1 + rand()), s * (0.4 + rand() * 0.4), s * (1 + rand()));
      m.position.set(x, s * 0.3, z);
      m.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      // Rubble/debris does NOT cast shadows — only buildings & tanks do (keeps the step-6 shadow pass
      // cheap at hi-dpr). It still receives shadow so it sits in the scene's contact shade.
      m.castShadow = false;
      m.receiveShadow = true;
      rub.add(m);
    }
    this._rubbleGeo = geo;
    this.group.add(rub);
    this.rubble = rub;
  }
  _revert1() {
    this._disposeObj(this.mud); this.group.remove(this.mud); this.mud = null;
    this._disposeObj(this.rubble); this.group.remove(this.rubble); this.rubble = null;
    for (const m of this._rubbleMats || []) m.dispose();
    if (this._rubbleGeo) this._rubbleGeo.dispose();
  }

  // ========================================================================
  // STEP 2 — Normal maps: surface relief + pressed tank-track impressions on the roads
  // ========================================================================
  _apply2() {
    if (this.mud) {
      this.mud.material.normalMap = this._normalTex();
      this.mud.material.normalScale.set(0.8, 0.8); // gentle relief — high values shimmer at scale
      this.mud.material.needsUpdate = true;
    }
    this._buildFacades(); // give the flat building slabs ruined-facade surface detail
    // Twin dark grooves pressed along every road = tank tracks stamped into the mud.
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: 0x3a332a, roughness: 1.0, transparent: true, opacity: 0.42,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    this._trackMat = mat;
    for (const poly of this.world.stage.roads || []) {
      for (let i = 0; i < poly.length - 1; i++) {
        const [x1, z1] = poly[i];
        const [x2, z2] = poly[i + 1];
        const dx = x2 - x1, dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.5) continue;
        const ang = Math.atan2(dx, dz);
        const nx = -dz / len, nz = dx / len; // across-road normal
        for (const off of [-1.05, 1.05]) {
          const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.7, len), mat);
          strip.rotation.x = -Math.PI / 2;
          strip.rotation.z = ang;
          strip.position.set((x1 + x2) / 2 + nx * off, 0.056, (z1 + z2) / 2 + nz * off);
          strip.renderOrder = 2;
          g.add(strip);
        }
      }
    }
    this.group.add(g);
    this.trackGroup = g;
  }
  _revert2() {
    if (this.mud) { this.mud.material.normalMap = null; this.mud.material.needsUpdate = true; }
    this._disposeObj(this.trackGroup); this.group.remove(this.trackGroup); this.trackGroup = null;
    if (this._trackMat) this._trackMat.dispose();
    this._disposeObj(this.facadeGroup); this.group.remove(this.facadeGroup); this.facadeGroup = null;
    for (const m of this._facadeMats || []) { if (m.map) m.map.dispose(); m.dispose(); }
    this._facadeMats = null;
  }

  // Overlay a ruined-facade texture (window rows, grime streaks, vertical shading gradient) on the
  // avenue-facing wall of each building so they read as structures, not flat glowing slabs. The map
  // is unlit (MeshBasic), so it injects neutral window/grime tones that break the uniform orange.
  _buildFacades() {
    const tex = this._facadeTex();
    const g = new THREE.Group();
    this._facadeMats = [];
    for (const b of this.world.stage.buildings || []) {
      const h = b.h || 9;
      const faceW = b.d;                         // avenue-facing wall spans the building depth
      const sign = Math.sign(b.x || 1);          // which way the wall faces the central avenue
      const mat = new THREE.MeshBasicMaterial({
        // Eased from 0.72: the stock walls now carry a baked masonry+window facade, so this cine
        // overlay only lightly adds grime/shading detail — keep the whitewash reading through.
        map: tex.clone(), transparent: true, opacity: 0.4, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      });
      mat.map.wrapS = mat.map.wrapT = THREE.RepeatWrapping;
      mat.map.repeat.set(Math.max(2, Math.round(faceW / 6)), Math.max(2, Math.round(h / 4)));
      mat.map.needsUpdate = true;
      this._facadeMats.push(mat);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(faceW, h), mat);
      plane.position.set(b.x - sign * (b.w / 2 + 0.08), h / 2, b.z);
      plane.rotation.y = sign > 0 ? -Math.PI / 2 : Math.PI / 2;
      plane.renderOrder = 2;
      g.add(plane);
    }
    this.group.add(g);
    this.facadeGroup = g;
  }

  // ========================================================================
  // STEP 3 — Roughness map: glossy puddle patches vs dull mud (reads as wet shine)
  // ========================================================================
  _apply3() {
    this._envTex(); // ensure a sky equirect exists for reflections to sample
    if (this.mud) {
      this.mud.material.roughnessMap = this._roughTex();
      this.mud.material.roughness = 1.0;
      this.mud.material.envMap = this._tex.env;
      this.mud.material.envMapIntensity = 0.3; // matte mud; the puddle decals carry the wet shine
      this.mud.material.needsUpdate = true;
    }
    // Explicit shiny puddle decals guarantee the wet-shine reads even at gameplay zoom.
    const g = new THREE.Group();
    const rand = this._seeded(313);
    const half = this.world.stage.mapHalfSize;
    const mats = [];
    for (let i = 0; i < 26; i++) {
      const x = (rand() * 2 - 1) * (half - 10);
      const z = (rand() * 2 - 1) * (half - 10);
      if (this._inBuilding(x, z, 2)) continue;
      const mat = new THREE.MeshStandardMaterial({
        color: 0x12161a, roughness: 0.06, metalness: 0.15,
        envMap: this._tex.env, envMapIntensity: 1.5,
        transparent: true, opacity: 0.88, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      });
      mats.push(mat);
      const r = 1.2 + rand() * 2.6;
      const p = new THREE.Mesh(new THREE.CircleGeometry(r, 18), mat);
      p.rotation.x = -Math.PI / 2;
      p.scale.set(1, 0.7 + rand() * 0.6, 1);
      p.position.set(x, 0.058, z);
      p.renderOrder = 3;
      g.add(p);
    }
    this._puddleMats = mats;
    this.group.add(g);
    this.puddleGroup = g;
  }
  _revert3() {
    if (this.mud) {
      this.mud.material.roughnessMap = null;
      this.mud.material.envMap = null;
      this.mud.material.roughness = 0.96;
      this.mud.material.needsUpdate = true;
    }
    this._disposeObj(this.puddleGroup); this.group.remove(this.puddleGroup); this.puddleGroup = null;
    for (const m of this._puddleMats || []) m.dispose();
  }

  // ========================================================================
  // STEP 4 — Ambient occlusion: contact shade under ruins/rubble/tanks
  // ========================================================================
  _apply4() {
    const tex = this._radialTex();
    const g = new THREE.Group();
    const decal = (x, z, r, op) => {
      const mat = new THREE.MeshBasicMaterial({
        map: tex, transparent: true, opacity: op, depthWrite: false, color: 0x000000,
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.07, z);
      m.renderOrder = 4;
      g.add(m);
      return mat;
    };
    this._aoMats = [];
    for (const b of this.world.stage.buildings || []) {
      const hw = b.w / 2, hd = b.d / 2;
      // Pool of contact shade at the building's STREET-FACING base (offset toward the avenue and
      // toward camera), where it bleeds onto the road and actually reads — a decal centered on the
      // footprint sits mostly hidden under the building.
      const ix = b.x - Math.sign(b.x || 1) * hw * 0.7; // inner edge toward the avenue
      this._aoMats.push(decal(ix, b.z + hd * 0.5, Math.max(hw, hd) * 0.85, 0.45));
      this._aoMats.push(decal(b.x, b.z, Math.max(hw, hd) * 0.7, 0.3)); // softer footprint fill
    }
    const rand = this._seeded(77);
    for (let i = 0; i < 20; i++) {
      const half = this.world.stage.mapHalfSize;
      const x = (rand() * 2 - 1) * (half - 8);
      const z = (rand() * 2 - 1) * (half - 8);
      if (this._inBuilding(x, z, 1)) continue;
      this._aoMats.push(decal(x, z, 1.4 + rand() * 1.6, 0.26));
    }
    this.group.add(g);
    this.aoGroup = g;

    // Dynamic contact blobs that track the player + each enemy.
    this._aoBlobTex = tex;
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.4, depthWrite: false, color: 0x000000 });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.075;
      m.visible = false;
      m.renderOrder = 4;
      this.group.add(m);
      this.aoBlobs.push({ mesh: m, mat });
    }
  }
  _revert4() {
    this._disposeObj(this.aoGroup); this.group.remove(this.aoGroup); this.aoGroup = null;
    for (const m of this._aoMats || []) m.dispose();
    for (const b of this.aoBlobs) { this.group.remove(b.mesh); b.mesh.geometry.dispose(); b.mat.dispose(); }
    this.aoBlobs = [];
  }
  _updateAoBlobs() {
    if (!this.aoBlobs.length) return;
    const targets = [{ x: this.game.playerPos.x, z: this.game.playerPos.z, r: 5 }];
    for (const e of this.game.enemies) {
      if (e.alive) targets.push({ x: e.pos.x, z: e.pos.z, r: Math.max(3.4, (e.radius || 2) * 2.1) });
      if (targets.length >= this.aoBlobs.length) break;
    }
    for (let i = 0; i < this.aoBlobs.length; i++) {
      const b = this.aoBlobs[i];
      if (i < targets.length) {
        const t = targets[i];
        b.mesh.visible = true;
        b.mesh.position.set(t.x, 0.075, t.z);
        b.mesh.scale.set(t.r / 3, t.r / 3, 1);
      } else b.mesh.visible = false;
    }
  }

  // ========================================================================
  // STEP 5 — HDR sky: burning-sunset skydome + warm low sun + lifted exposure
  // ========================================================================
  _apply5() {
    this.saved.background = this.scene.background;
    this.saved.fog = this.scene.fog;
    this.saved.exposure = this.renderer.toneMappingExposure;
    this.saved.sunColor = this.gs.sunLight.color.getHex();
    this.saved.sunIntensity = this.gs.sunLight.intensity;
    this.saved.hemiColor = this.gs.hemiLight.color.getHex();
    this.saved.hemiIntensity = this.gs.hemiLight.intensity;
    this.saved.hemiGround = this.gs.hemiLight.groundColor.getHex();

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(420, 32, 20),
      new THREE.MeshBasicMaterial({ map: this._skyTex(), side: THREE.BackSide, depthWrite: false, fog: false })
    );
    dome.renderOrder = -1;
    this.scene.add(dome);
    this.skydome = dome;

    // Warm dark dusk, NOT the old purple 0x4a3a4a: the reflector RT clears to the scene background
    // anywhere the reflected view has no geometry/sky, so a purple bg bled straight into the flooded
    // square. The skydome covers the real view, so this only governs that reflection fallback.
    this.scene.background = new THREE.Color(0x3c352c);
    // Golden-hour balance so the whitewashed masonry reads WHITE-ish, not mud-brown (item 5): a
    // warm-WHITE sun (not amber) lit against a gently COOL dusk-sky hemi fill neutralises the tint —
    // sunlit walls read warm-white, shadows cool. Desaturated grey fog instead of the old brown wash.
    this.scene.fog = new THREE.FogExp2(0x9a9488, this.tuning.fogDensity);
    this.renderer.toneMappingExposure = this.tuning.exposure;
    this.gs.sunLight.color.setHex(0xffd9b0);   // warm-white low sun (keeps the dusk mood)
    this.gs.sunLight.intensity = this.tuning.sunIntensity;
    this.gs.hemiLight.color.setHex(0xc6cfe0);  // cool dusk-sky fill — balances the warm sun to neutral
    this.gs.hemiLight.groundColor.setHex(0x59554d); // neutral stone bounce
    this.gs.hemiLight.intensity = this.tuning.hemiIntensity;

    // Regenerate the reflection sky (sunset) so puddles/flood mirror the new sky.
    this._envTex(true);
    if (this.mud && this.mud.material.envMap) this.mud.material.envMap = this._tex.env;
    for (const m of this._puddleMats || []) m.envMap = this._tex.env;
  }
  _revert5() {
    this.scene.background = this.saved.background;
    this.scene.fog = this.saved.fog;
    this.renderer.toneMappingExposure = this.saved.exposure;
    this.gs.sunLight.color.setHex(this.saved.sunColor);
    this.gs.sunLight.intensity = this.saved.sunIntensity;
    this.gs.hemiLight.color.setHex(this.saved.hemiColor);
    this.gs.hemiLight.intensity = this.saved.hemiIntensity;
    this.gs.hemiLight.groundColor.setHex(this.saved.hemiGround);
    this._disposeObj(this.skydome); this.scene.remove(this.skydome); this.skydome = null;
    this._envTex(false);
    if (this.mud && this.mud.material.envMap) this.mud.material.envMap = this._tex.env;
    for (const m of this._puddleMats || []) m.envMap = this._tex.env;
  }

  // ========================================================================
  // STEP 6 — Soft shadows: bigger, softer shadow map + longer building shadows
  // ========================================================================
  _apply6() {
    const sh = this.gs.sunLight.shadow;
    this.saved.shadowMap = sh.mapSize.clone();
    this.saved.shadowRadius = sh.radius;
    this.saved.shadowCam = { l: sh.camera.left, r: sh.camera.right, t: sh.camera.top, b: sh.camera.bottom, f: sh.camera.far };
    this.saved.shadowType = this.renderer.shadowMap.type;
    // 4096 soft shadows are gorgeous but fill-heavy at a >1x desktop pixel ratio (George runs dpr1.5);
    // 2048 at hi-dpr keeps long soft shadows without the shadow-pass cost doubling. Only buildings &
    // tanks cast (cine rubble/debris castShadow is off), so 2048 still reads crisp.
    const hiDpr = (window.devicePixelRatio || 1) > 1.25;
    const res = hiDpr ? 2048 : 4096;
    sh.mapSize.set(res, res);
    sh.radius = 7;
    sh.camera.left = -80; sh.camera.right = 80; sh.camera.top = 80; sh.camera.bottom = -80; sh.camera.far = 220;
    sh.camera.updateProjectionMatrix();
    if (sh.map) { sh.map.dispose(); sh.map = null; } // force re-alloc at the new size
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.needsUpdate = true;
    this._longShadows = true; // _driveSun pushes the sun lower for long shadows
  }
  _revert6() {
    const sh = this.gs.sunLight.shadow;
    sh.mapSize.copy(this.saved.shadowMap);
    sh.radius = this.saved.shadowRadius;
    sh.camera.left = this.saved.shadowCam.l; sh.camera.right = this.saved.shadowCam.r;
    sh.camera.top = this.saved.shadowCam.t; sh.camera.bottom = this.saved.shadowCam.b; sh.camera.far = this.saved.shadowCam.f;
    sh.camera.updateProjectionMatrix();
    if (sh.map) { sh.map.dispose(); sh.map = null; }
    this.renderer.shadowMap.type = this.saved.shadowType;
    this.renderer.shadowMap.needsUpdate = true;
    this._longShadows = false;
  }

  // Override the per-frame sun so the sunset key comes in low from a fixed azimuth (long shadows).
  _driveSun() {
    const look = this.gs.camLookPos;
    const dist = 60;
    const h = this._longShadows ? 20 : 34; // step 6 drops the sun for longer shadows
    this.gs.sunLight.position.set(look.x - SUN_DIR.x * dist, h, look.z - SUN_DIR.z * dist);
    this.gs.sunLight.target.position.set(look.x, 0, look.z);
    this.gs.sunLight.target.updateMatrixWorld();
  }

  // ========================================================================
  // STEP 7 — Planar reflections: hand-rolled mirror for the flooded square
  // ========================================================================
  _apply7() {
    const rt = new THREE.WebGLRenderTarget(640, 360, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.UnsignedByteType,
    });
    // ONE shared water material for all puddles. The vertex shader computes each fragment's WORLD
    // position from its own modelMatrix, so a single world→reflection-UV `textureMatrix` (with NO
    // trailing per-mesh matrix) projects the one RT correctly onto every puddle regardless of where
    // it sits. `vLocal` (unit-circle local coords) drives a soft radial edge fade → rain puddles,
    // not a hard mirror slab.
    const textureMatrix = new THREE.Matrix4();
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: rt.texture },
        textureMatrix: { value: textureMatrix },
        uTint: { value: new THREE.Color(0x2f3b44) },
        uMix: { value: 0.82 },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 vUv;
        varying vec2 vLocal;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vUv = textureMatrix * worldPos;
          vLocal = position.xy; // unit-circle local coords (geometry radius 1, mesh is scaled)
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform vec3 uTint;
        uniform float uMix;
        varying vec4 vUv;
        varying vec2 vLocal;
        void main() {
          vec3 refl = texture2DProj(tDiffuse, vUv).rgb * 1.4;
          // Soft darkened edge: fully shiny at centre, fading to the dark wet rim by the rim edge.
          float r = length(vLocal);
          float edge = smoothstep(1.0, 0.55, r);
          vec3 col = mix(uTint * 0.6, mix(uTint, refl, uMix), edge);
          gl_FragColor = vec4(col, 0.92 * edge);
        }`,
    });
    mat.onError = () => { this._shaderErrored = true; };

    // Build the puddle meshes (unit-circle geo, scaled to each oval footprint) + a soft dark
    // underlay so each reads as a wet basin rather than a floating mirror.
    const meshes = [];
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x14181b, roughness: 0.6, transparent: true, opacity: 0.5, depthWrite: false });
    const g = new THREE.Group();
    for (const p of PUDDLES) {
      const water = new THREE.Mesh(new THREE.CircleGeometry(1, 22), mat);
      water.rotation.x = -Math.PI / 2;
      water.scale.set(p.rx, p.rz, 1);
      water.position.set(p.x, PUDDLE_Y, p.z);
      water.renderOrder = 5;
      g.add(water);
      meshes.push(water);
      const rim = new THREE.Mesh(new THREE.CircleGeometry(1, 20), rimMat);
      rim.rotation.x = -Math.PI / 2;
      rim.scale.set(p.rx + 0.7, p.rz + 0.7, 1);
      rim.position.set(p.x, PUDDLE_Y - 0.01, p.z);
      rim.renderOrder = 4;
      g.add(rim);
    }
    this.group.add(g);

    // Reflection plane anchor (all puddles are coplanar horizontal at PUDDLE_Y), used only for the
    // reflected-camera math — never rendered.
    const planeObj = new THREE.Object3D();
    planeObj.rotation.x = -Math.PI / 2;
    planeObj.position.set(0, PUDDLE_Y, 0);
    planeObj.updateMatrixWorld(true);

    // Clear the fresh RT once so a frame sampled before the first reflection render shows a defined
    // dark surface, never uninitialized GPU garbage. Save/restore the global clear color.
    const prevRT = this.renderer.getRenderTarget();
    const prevClear = this.renderer.getClearColor(new THREE.Color());
    const prevAlpha = this.renderer.getClearAlpha();
    this.renderer.setRenderTarget(rt);
    this.renderer.setClearColor(0x10161c, 1);
    this.renderer.clear();
    this.renderer.setRenderTarget(prevRT);
    this.renderer.setClearColor(prevClear, prevAlpha);
    this._reflFrame = false;

    const cam = new THREE.PerspectiveCamera();
    this.reflector = {
      group: g, meshes, rimMat, rt, cam, textureMatrix, planeObj,
      reflectorWorldPosition: new THREE.Vector3(),
      cameraWorldPosition: new THREE.Vector3(),
      rotationMatrix: new THREE.Matrix4(),
      normal: new THREE.Vector3(),
      view: new THREE.Vector3(),
      target: new THREE.Vector3(),
      lookAtPosition: new THREE.Vector3(),
      clipPlane: new THREE.Vector4(),
      clipBias: 0.003,
      q: new THREE.Vector4(),
      reflectorPlane: new THREE.Plane(),
    };
  }
  _revert7() {
    if (this.reflector) {
      this._disposeObj(this.reflector.group); this.group.remove(this.reflector.group);
      this.reflector.rimMat.dispose();
      if (this.reflector.meshes[0]) this.reflector.meshes[0].material.dispose();
      this.reflector.rt.dispose();
      this.reflector = null;
    }
  }

  // Classic planar mirror: reflect the main camera across the water plane, render the scene to an
  // RT, then project that RT back onto the plane. Oblique near-plane clip keeps sub-surface geometry
  // out of the reflection. Adapted (compactly, by hand) from the standard three.js Reflector math.
  _renderReflection() {
    const r = this.reflector;
    const mirror = r.planeObj; // coplanar anchor for all puddles (horizontal plane at PUDDLE_Y)
    mirror.updateMatrixWorld();
    this.camera.updateMatrixWorld();

    r.reflectorWorldPosition.setFromMatrixPosition(mirror.matrixWorld);
    r.cameraWorldPosition.setFromMatrixPosition(this.camera.matrixWorld);
    r.rotationMatrix.extractRotation(mirror.matrixWorld);
    r.normal.set(0, 0, 1).applyMatrix4(r.rotationMatrix); // plane local +Z → world up

    r.view.subVectors(r.reflectorWorldPosition, r.cameraWorldPosition);
    if (r.view.dot(r.normal) > 0) return; // camera behind the mirror — skip
    r.view.reflect(r.normal).negate().add(r.reflectorWorldPosition);

    r.rotationMatrix.extractRotation(this.camera.matrixWorld);
    r.lookAtPosition.set(0, 0, -1).applyMatrix4(r.rotationMatrix).add(r.cameraWorldPosition);
    r.target.subVectors(r.reflectorWorldPosition, r.lookAtPosition);
    r.target.reflect(r.normal).negate().add(r.reflectorWorldPosition);

    r.cam.position.copy(r.view);
    r.cam.up.set(0, 1, 0).applyMatrix4(r.rotationMatrix).reflect(r.normal);
    r.cam.lookAt(r.target);
    r.cam.far = this.camera.far;
    r.cam.updateMatrixWorld();
    r.cam.projectionMatrix.copy(this.camera.projectionMatrix);

    // World → reflection-UV texture matrix. No trailing mirror.matrixWorld: the vertex shader
    // supplies each puddle's own WORLD position (modelMatrix * position), so one matrix serves all.
    r.textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    r.textureMatrix.multiply(r.cam.projectionMatrix);
    r.textureMatrix.multiply(r.cam.matrixWorldInverse);

    // Oblique near-plane clip so nothing below the water leaks into the reflection.
    r.reflectorPlane.setFromNormalAndCoplanarPoint(r.normal, r.reflectorWorldPosition);
    r.reflectorPlane.applyMatrix4(r.cam.matrixWorldInverse);
    r.clipPlane.set(r.reflectorPlane.normal.x, r.reflectorPlane.normal.y, r.reflectorPlane.normal.z, r.reflectorPlane.constant);
    const p = r.cam.projectionMatrix;
    const q = r.q;
    q.x = (Math.sign(r.clipPlane.x) + p.elements[8]) / p.elements[0];
    q.y = (Math.sign(r.clipPlane.y) + p.elements[9]) / p.elements[5];
    q.z = -1.0;
    q.w = (1.0 + p.elements[10]) / p.elements[14];
    r.clipPlane.multiplyScalar(2.0 / r.clipPlane.dot(q));
    p.elements[2] = r.clipPlane.x;
    p.elements[6] = r.clipPlane.y;
    p.elements[10] = r.clipPlane.z + 1.0 - r.clipBias;
    p.elements[14] = r.clipPlane.w;

    // Render the scene from the virtual camera, with the puddles + HUD decals hidden (a puddle must
    // not appear in its own reflection).
    const retVis = this.gs.reticleGroup.visible;
    const ringVis = this.gs.reloadRing.group.visible;
    for (const m of r.meshes) m.visible = false;
    this.gs.reticleGroup.visible = false;
    this.gs.reloadRing.group.visible = false;
    const prevTarget = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(r.rt);
    this.renderer.clear();
    this.renderer.render(this.scene, r.cam);
    this.renderer.setRenderTarget(prevTarget);
    for (const m of r.meshes) m.visible = true;
    this.gs.reticleGroup.visible = retVis;
    this.gs.reloadRing.group.visible = ringVis;
  }

  // ========================================================================
  // STEP 8 — Dynamic lights: pooled PointLights flashing on muzzle/explosion/tracer
  // ========================================================================
  _apply8() {
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffb060, 0, 26, 2);
      l.position.set(0, 3, 0);
      this.group.add(l);
      this.lightPool.push({ light: l, ttl: 0, max: 0.001, base: 0 });
    }
  }
  _revert8() {
    for (const e of this.lightPool) { this.group.remove(e.light); }
    this.lightPool = [];
  }
  _flashLight(x, y, z, color, intensity, ttl) {
    if (this.level < 8 || !this.lightPool.length) return;
    // Reuse the pool slot with the least remaining life.
    let slot = this.lightPool[0];
    for (const e of this.lightPool) if (e.ttl < slot.ttl) slot = e;
    slot.light.position.set(x, Math.max(1.5, y), z);
    slot.light.color.setHex(color);
    slot.base = intensity;
    slot.max = ttl;
    slot.ttl = ttl;
  }
  _updateLights(dt) {
    for (const e of this.lightPool) {
      if (e.ttl > 0) {
        e.ttl -= dt;
        e.light.intensity = e.ttl > 0 ? e.base * (e.ttl / e.max) : 0;
      } else e.light.intensity = 0;
    }
  }

  // ========================================================================
  // STEP 9 — Particles: amplified fire + smoke for shells/impacts (hooked in _wrapHooks)
  // STEP 11 — Camera shake amplification (hooked in _wrapHooks)
  // Both are pure runtime hooks; they only need apply/revert no-ops to advance the level counter.
  // ========================================================================
  _apply9() { /* gated inside wrapped combat hooks */ }
  _revert9() { }
  _apply11() { /* gated inside wrapped addShake */ }
  _revert11() { }

  // ========================================================================
  // STEP 10 — Volumetric light: additive god-ray slabs from the sun through dust
  // ========================================================================
  _apply10() {
    const g = new THREE.Group();
    const tex = this._shaftTex();
    const mats = [];
    // Tall, near-upright shafts slanting along the sun azimuth, spread across the avenue in front of
    // the player start so the rays clearly rake down through the street between the ruins.
    const azimuth = Math.atan2(SUN_DIR.x, SUN_DIR.z);
    for (let i = 0; i < 7; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: tex, transparent: true, opacity: 0.4 + (i % 2) * 0.07,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
        side: THREE.DoubleSide, color: 0xfff0d6, fog: false,
      });
      mats.push(mat);
      const w = 7 + (i % 3) * 4;
      const slab = new THREE.Mesh(new THREE.PlaneGeometry(w, 52), mat);
      // Mostly upright (tall Y) with a lean toward the low sun → reads as a slanting god-ray.
      slab.rotation.order = 'YXZ';
      slab.rotation.y = azimuth + (i % 2 ? 0.12 : -0.12);
      slab.rotation.x = -0.62;
      slab.position.set(-26 + i * 8.5, 16, 2 + ((i * 9) % 42));
      slab.renderOrder = 6;
      slab.userData.baseOp = mat.opacity;
      slab.userData.phase = i * 1.3;
      g.add(slab);
    }
    this._shaftMats = mats;
    this.scene.add(g); // in scene (not cineGroup) so it is not re-reflected oddly
    this.shaftGroup = g;
  }
  _revert10() {
    this._disposeObj(this.shaftGroup); this.scene.remove(this.shaftGroup); this.shaftGroup = null;
    for (const m of this._shaftMats || []) m.dispose();
  }
  _animateShafts() {
    for (const s of this.shaftGroup.children) {
      s.material.opacity = s.userData.baseOp * (0.72 + 0.28 * Math.sin(this.clock * 0.9 + s.userData.phase));
    }
  }

  // ========================================================================
  // STEP 12 — Color grade: filmic teal-orange finish via CSS canvas filter + vignette
  // ========================================================================
  _apply12() {
    this.saved.canvasFilter = this.canvas.style.filter;
    this.canvas.style.filter = this.tuning.gradeFilter;
    const v = document.createElement('div');
    v.id = 'cine-vignette';
    v.style.cssText =
      'position:fixed;inset:0;pointer-events:none;z-index:48;' +
      'background:radial-gradient(ellipse at center, rgba(0,0,0,0) 52%, rgba(0,0,0,' + this.tuning.vignetteAlpha + ') 100%);';
    document.body.appendChild(v);
    this.vignette = v;
  }
  _revert12() {
    this.canvas.style.filter = this.saved.canvasFilter || '';
    if (this.vignette && this.vignette.parentNode) this.vignette.parentNode.removeChild(this.vignette);
    this.vignette = null;
  }

  // ========================================================================
  // Combat / shake hooks (wrapped once; self-gate on this.level)
  // ========================================================================
  _wrapHooks() {
    const combat = this.combat;
    this._orig = {
      muzzle: combat.spawnMuzzleFlash.bind(combat),
      explosion: combat.spawnExplosion.bind(combat),
      shake: this.gs.addShake.bind(this.gs),
    };
    const self = this;

    combat.spawnMuzzleFlash = function (pos, dir, scale = 1) {
      self._orig.muzzle(pos, dir, scale);
      if (self.level >= 8) self._flashLight(pos.x, pos.y, pos.z, 0xffd27a, 9 * scale, 0.12);
      if (self.level >= 9) {
        for (let i = 0; i < (self.tuning.muzzleCount || 6); i++) {
          combat._spawnParticle({
            pos: pos.clone().addScaledVector(dir, 0.3),
            vel: new THREE.Vector3(dir.x * (6 + Math.random() * 8) + (Math.random() - 0.5) * 5, 1.5 + Math.random() * 3, dir.z * (6 + Math.random() * 8) + (Math.random() - 0.5) * 5),
            color: Math.random() > 0.5 ? 0xffd27a : 0xff7a2a,
            scale: 0.4 * scale, life: 0.28, grow: 1.6, gravity: 1.0,
          });
        }
      }
    };

    combat.spawnExplosion = function (pos, scale = 1.0, isSuper = false) {
      self._orig.explosion(pos, scale, isSuper);
      if (self.level >= 8) self._flashLight(pos.x, pos.y + 0.4, pos.z, isSuper ? 0xffd24a : 0xff7a2a, 16 * scale, 0.26);
      if (self.level >= 9) {
        // Ember sparks + lingering smoke column layered on the stock burst.
        for (let i = 0; i < Math.round((self.tuning.emberCount || 10) * scale); i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 3 + Math.random() * 8 * scale;
          combat._spawnParticle({
            pos: new THREE.Vector3(pos.x, pos.y + 0.4, pos.z),
            vel: new THREE.Vector3(Math.cos(a) * sp, 4 + Math.random() * 7, Math.sin(a) * sp),
            color: Math.random() > 0.5 ? 0xffc24a : 0xff5a1a,
            scale: 0.3 + Math.random() * 0.3, life: 0.5 + Math.random() * 0.4, grow: -0.2, gravity: 9,
          });
        }
        const tn = self.tuning;
        for (let i = 0; i < Math.round(tn.smokeCount * scale); i++) {
          combat._spawnParticle({
            pos: new THREE.Vector3(pos.x + (Math.random() - 0.5) * 2, pos.y + 0.6, pos.z + (Math.random() - 0.5) * 2),
            vel: new THREE.Vector3((Math.random() - 0.5) * 1.5, 1.6 + Math.random() * 1.6, (Math.random() - 0.5) * 1.5),
            color: Math.random() > 0.5 ? 0x2b2622 : 0x3c352e,
            scale: tn.smokeScaleBase + Math.random() * tn.smokeScaleRand * scale,
            life: tn.smokeLifeBase + Math.random() * tn.smokeLifeRand, grow: 2.6, gravity: -0.8,
          });
        }
      }
    };

    this.gs.addShake = function (intensity, duration = 0.25) {
      // Shakes are now RARE (critical moments only), so the cine amplifier is toned from 2.6 → 1.4:
      // when one does fire it should feel punchy, not nauseating, at George's resolution.
      self._orig.shake(self.level >= 11 ? intensity * 1.4 : intensity, self.level >= 11 ? duration * 1.15 : duration);
    };
  }
  _unwrapHooks() {
    if (!this._orig) return;
    this.combat.spawnMuzzleFlash = this._orig.muzzle;
    this.combat.spawnExplosion = this._orig.explosion;
    this.gs.addShake = this._orig.shake;
    this._orig = null;
  }

  // ========================================================================
  // Step-card overlay DOM (English term + bilingual effect line)
  // ========================================================================
  _buildStepCardDom() {
    const card = document.createElement('div');
    card.id = 'cine-step-card';
    // Top-center (clear of the top-left objective box and the bottom gauges) so it never covers the
    // ground/reflection effects, which live in the lower-center of the frame.
    card.style.cssText =
      'position:fixed;left:50%;top:13.5%;transform:translateX(-50%) translateY(-14px);' +
      'z-index:60;pointer-events:none;opacity:0;transition:opacity .35s ease, transform .35s ease;' +
      "font-family:'Segoe UI',system-ui,sans-serif;text-align:center;" +
      'padding:14px 30px;border-radius:14px;background:rgba(10,12,16,0.72);' +
      'border:1px solid rgba(255,210,140,0.35);box-shadow:0 8px 34px rgba(0,0,0,0.5);backdrop-filter:blur(4px);';
    card.innerHTML =
      '<div style="font-size:13px;letter-spacing:3px;color:#ffd27a;font-weight:700">RENDERING UPGRADE <span id="cine-n"></span></div>' +
      '<div id="cine-term" style="font-size:30px;font-weight:800;color:#fff;margin:2px 0 4px;text-shadow:0 2px 12px rgba(0,0,0,0.7)"></div>' +
      '<div id="cine-effect" style="font-size:15px;color:#cfe0ee"></div>';
    document.body.appendChild(card);
    this.stepCard = card;
  }
  showStepCard(n) {
    const s = CINE_STEPS[n - 1];
    if (!s || !this.stepCard) return;
    this.stepCard.querySelector('#cine-n').textContent = `${n} / 12`;
    this.stepCard.querySelector('#cine-term').textContent = s.term;
    this.stepCard.querySelector('#cine-effect').textContent = s.effect;
    this.stepCard.style.opacity = '1';
    this.stepCard.style.transform = 'translateX(-50%) translateY(0)';
  }
  hideStepCard() {
    if (!this.stepCard) return;
    this.stepCard.style.opacity = '0';
    this.stepCard.style.transform = 'translateX(-50%) translateY(-14px)';
  }

  // ========================================================================
  // Procedural texture + util helpers
  // ========================================================================
  _seeded(seed) {
    let s = seed || 1;
    return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  }

  _maxAniso() {
    try { return this.renderer.capabilities.getMaxAnisotropy(); } catch (e) { return 1; }
  }

  _inBuilding(x, z, pad = 0) {
    for (const b of this.world.stage.buildings || []) {
      if (Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad) return true;
    }
    // Keep debris/puddles off the flooded square too.
    if (Math.abs(x - FLOOD.cx) < FLOOD.half + pad && Math.abs(z - FLOOD.cz) < FLOOD.half + pad) return true;
    return false;
  }

  _mudAlbedo() {
    if (this._tex.mud) return this._tex.mud;
    const size = 1024;
    const c = document.createElement('canvas'); c.width = c.height = size;
    const ctx = c.getContext('2d');
    const rand = this._seeded(4242);
    // Desaturated grey-stone base (was brown #4b453c) so the cine ground reads as damp European
    // pavement/rubble, not mud. A couple of warm-damp patches keep some "mud at the edges" read.
    ctx.fillStyle = '#625f59'; ctx.fillRect(0, 0, size, size);
    const patches = ['#565450', '#706d66', '#4c4a45', '#6a6054', '#514f4a'];
    for (let i = 0; i < 1100; i++) {
      ctx.globalAlpha = 0.1 + rand() * 0.22;
      ctx.fillStyle = patches[Math.floor(rand() * patches.length)];
      const r = 18 + rand() * 90;
      ctx.beginPath(); ctx.arc(rand() * size, rand() * size, r, 0, Math.PI * 2); ctx.fill();
    }
    // Rubble speckle: far fewer, lower contrast + lower alpha so it reads as grit, not glitter.
    for (let i = 0; i < 1300; i++) {
      ctx.globalAlpha = 0.12 + rand() * 0.22;
      ctx.fillStyle = rand() > 0.5 ? '#6a6356' : '#34302a';
      const w = 2 + rand() * 5, h = 2 + rand() * 5;
      ctx.fillRect(rand() * size, rand() * size, w, h);
    }
    ctx.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4); t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this._maxAniso(); // grazing top-down angle — anisotropy kills the shimmer/glitter
    this._tex.mud = t; return t;
  }

  _normalTex() {
    if (this._tex.normal) return this._tex.normal;
    const size = 512;
    const c = document.createElement('canvas'); c.width = c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    const rand = this._seeded(8181);
    // Value-noise height field → finite-difference normals. Gives bumpy mud/rubble relief.
    const gn = 64;
    const grid = new Float32Array(gn * gn);
    for (let i = 0; i < grid.length; i++) grid[i] = rand();
    const sample = (x, y) => {
      const gx = (x / size) * gn, gy = (y / size) * gn;
      const x0 = Math.floor(gx) % gn, y0 = Math.floor(gy) % gn;
      const x1 = (x0 + 1) % gn, y1 = (y0 + 1) % gn;
      const fx = gx - Math.floor(gx), fy = gy - Math.floor(gy);
      const a = grid[y0 * gn + x0], b = grid[y0 * gn + x1], cc = grid[y1 * gn + x0], d = grid[y1 * gn + x1];
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      return a * (1 - sx) * (1 - sy) + b * sx * (1 - sy) + cc * (1 - sx) * sy + d * sx * sy;
    };
    const str = 3.0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const hL = sample((x - 1 + size) % size, y), hR = sample((x + 1) % size, y);
        const hD = sample(x, (y - 1 + size) % size), hU = sample(x, (y + 1) % size);
        const nx = (hL - hR) * str, ny = (hD - hU) * str, nz = 1.0;
        const len = Math.hypot(nx, ny, nz);
        const idx = (y * size + x) * 4;
        img.data[idx] = (nx / len * 0.5 + 0.5) * 255;
        img.data[idx + 1] = (ny / len * 0.5 + 0.5) * 255;
        img.data[idx + 2] = (nz / len * 0.5 + 0.5) * 255;
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 5);
    t.anisotropy = this._maxAniso();
    this._tex.normal = t; return t;
  }

  _roughTex() {
    if (this._tex.rough) return this._tex.rough;
    const size = 512;
    const c = document.createElement('canvas'); c.width = c.height = size;
    const ctx = c.getContext('2d');
    const rand = this._seeded(5151);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, size, size); // dull mud everywhere (rough=1)
    // Dark blobs = low roughness = glossy wet puddles.
    for (let i = 0; i < 80; i++) {
      const x = rand() * size, y = rand() * size, r = 12 + rand() * 48;
      const grd = ctx.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(20,20,20,0.95)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4);
    t.anisotropy = this._maxAniso();
    this._tex.rough = t; return t;
  }

  _radialTex() {
    if (this._tex.radial) return this._tex.radial;
    const size = 256;
    const c = document.createElement('canvas'); c.width = c.height = size;
    const ctx = c.getContext('2d');
    const grd = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grd.addColorStop(0, 'rgba(0,0,0,1)');
    grd.addColorStop(0.55, 'rgba(0,0,0,0.75)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c);
    this._tex.radial = t; return t;
  }

  // One wall-panel cell: a dark window with an occasional warm-lit one, framed by masonry, plus a
  // vertical grime streak and a top-light → bottom-dark gradient. Tiled across each facade.
  _facadeTex() {
    if (this._tex.facade) return this._tex.facade;
    const size = 128;
    const c = document.createElement('canvas'); c.width = c.height = size;
    const ctx = c.getContext('2d');
    const rand = this._seeded(2024);
    ctx.clearRect(0, 0, size, size);
    // Masonry recess around a central window opening.
    ctx.fillStyle = 'rgba(30,27,24,0.55)'; ctx.fillRect(0, 0, size, size);
    const m = 26;
    const lit = rand() > 0.72;
    ctx.fillStyle = lit ? 'rgba(255,196,120,0.85)' : 'rgba(14,15,18,0.92)';
    ctx.fillRect(m, m, size - 2 * m, size - 2 * m);
    // Window mullions.
    ctx.strokeStyle = 'rgba(20,18,16,0.9)'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(size / 2, m); ctx.lineTo(size / 2, size - m);
    ctx.moveTo(m, size / 2); ctx.lineTo(size - m, size / 2);
    ctx.stroke();
    // Grime streaks dribbling down from the sill.
    for (let i = 0; i < 4; i++) {
      const x = m + rand() * (size - 2 * m);
      ctx.fillStyle = 'rgba(10,9,8,' + (0.1 + rand() * 0.18).toFixed(2) + ')';
      ctx.fillRect(x, size / 2, 2 + rand() * 4, size / 2 - 2);
    }
    // Vertical shading: brighter near the top, darker (rubble-stained) at the base.
    const grd = ctx.createLinearGradient(0, 0, 0, size);
    grd.addColorStop(0, 'rgba(255,230,200,0.10)');
    grd.addColorStop(0.5, 'rgba(0,0,0,0)');
    grd.addColorStop(1, 'rgba(0,0,0,0.32)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = this._maxAniso();
    t.colorSpace = THREE.SRGBColorSpace;
    this._tex.facade = t; return t;
  }

  _skyTex() {
    if (this._tex.sky) return this._tex.sky;
    const w = 256, h = 512;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    // Vertical dusk gradient (zenith → horizon). Sphere is BackSide so top = up.
    // The flooded-square planar reflector mirrors the ZENITH at a top-down camera, so the zenith is
    // a deep dusk BLUE (not purple/magenta) — a saturated purple zenith was the "purple patch" that
    // the mirror reflected + brightened ×1.85 into a vivid blotch mid-avenue. Warm sunset band kept.
    const grd = ctx.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0.0, '#2f3a48');
    grd.addColorStop(0.35, '#6e534a');
    grd.addColorStop(0.6, '#cc5a48');
    grd.addColorStop(0.78, '#f4893f');
    grd.addColorStop(0.9, '#ffc06a');
    grd.addColorStop(1.0, '#ffe29a');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, w, h);
    // Soft sun glow near the horizon band.
    const sg = ctx.createRadialGradient(w / 2, h * 0.84, 0, w / 2, h * 0.84, w * 0.6);
    sg.addColorStop(0, 'rgba(255,240,200,0.9)');
    sg.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = sg; ctx.fillRect(0, 0, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this._tex.sky = t; return t;
  }

  // Equirect sky for reflections (puddles / flood). `sunset` swaps the daytime sky for the sunset.
  _envTex(sunset = false) {
    if (this._tex.env) { this._tex.env.dispose(); this._tex.env = null; }
    const w = 512, h = 256;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const grd = ctx.createLinearGradient(0, 0, 0, h);
    if (sunset) {
      // Zenith deep dusk blue, not purple (puddles/flood reflect it — see _skyTex note).
      grd.addColorStop(0, '#2a3340'); grd.addColorStop(0.45, '#8e4a42');
      grd.addColorStop(0.7, '#ef7a3a'); grd.addColorStop(1, '#ffcf86');
    } else {
      grd.addColorStop(0, '#9fb9d6'); grd.addColorStop(0.6, '#c9d6e2'); grd.addColorStop(1, '#8a8176');
    }
    ctx.fillStyle = grd; ctx.fillRect(0, 0, w, h);
    const t = new THREE.CanvasTexture(c);
    t.mapping = THREE.EquirectangularReflectionMapping;
    t.colorSpace = THREE.SRGBColorSpace;
    this._tex.env = t; return t;
  }

  _shaftTex() {
    if (this._tex.shaft) return this._tex.shaft;
    const w = 128, h = 256;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    // Bright at the top (near sun), fading down; soft horizontal falloff for a beam core.
    const lg = ctx.createLinearGradient(0, 0, 0, h);
    lg.addColorStop(0, 'rgba(255,230,180,0.9)');
    lg.addColorStop(1, 'rgba(255,230,180,0)');
    ctx.fillStyle = lg; ctx.fillRect(0, 0, w, h);
    const cg = ctx.createLinearGradient(0, 0, w, 0);
    cg.addColorStop(0, 'rgba(0,0,0,1)'); cg.addColorStop(0.5, 'rgba(0,0,0,0)'); cg.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = cg; ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
    const t = new THREE.CanvasTexture(c);
    this._tex.shaft = t; return t;
  }

  _disposeObj(obj) {
    if (!obj) return;
    obj.traverse((o) => {
      if (o.isMesh) {
        if (o.geometry) o.geometry.dispose();
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) if (m && m.dispose) m.dispose();
      }
    });
  }
}
