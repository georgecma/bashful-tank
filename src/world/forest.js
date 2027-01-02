import * as THREE from 'three';
import { createGroundTexture, makeStyledMaterial, gradeArtCss, gradeArtHex, gradeArtColor, getActiveArtTreatment } from '../engine/scene.js';
import { STAGE_CONFIGS } from './stageData.js';

export { STAGE_CONFIGS };

// Texture slots a MeshStandardMaterial can own; disposed alongside the material unless shared.
const _TEX_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'envMap', 'bumpMap', 'displacementMap', 'lightMap'];

/** Disposes a material + the textures it owns, skipping anything in the `protect` set (shared). */
function disposeMaterial(mat, protect) {
  if (!mat || protect.has(mat)) return;
  for (const slot of _TEX_SLOTS) {
    const tex = mat[slot];
    if (tex && tex.isTexture && !protect.has(tex)) tex.dispose();
  }
  mat.dispose();
}

/**
 * Deep-disposes an Object3D subtree's GPU resources (geometry + materials + their textures),
 * skipping any resource in `protect` (module/instance-level shared caches that must survive
 * across stage loads). Double-dispose of a non-protected resource is harmless in three.js.
 */
function disposeObject3D(root, protect) {
  root.traverse((obj) => {
    const geo = obj.geometry;
    if (geo && geo.dispose && !protect.has(geo)) geo.dispose();
    const mat = obj.material;
    if (Array.isArray(mat)) {
      for (const m of mat) disposeMaterial(m, protect);
    } else if (mat) {
      disposeMaterial(mat, protect);
    }
  });
}

/** Distance from point (px, pz) to line segment (x1, z1)-(x2, z2) */
function distToSegment(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len2 = dx * dx + dz * dz;
  if (len2 < 0.0001) return Math.hypot(px - x1, pz - z1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / len2));
  return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
}

export class ForestWorld {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.stage = null;
    this.trees = [];
    this.fences = [];
    this.barriers = []; // SOLID anti-tank traps (hedgehogs/timber/sandbags) — cleared only by shellfire
    this.wreckColliders = []; // solid tank-wreck circles, kept in sync by CombatSystem each frame
    this.rocks = [];    // Solid boulders & concrete Dragon's Teeth (require 152mm HE to shatter!)
    this.buildings = []; // Solid rectangular urban blocks (block tanks AND direct-fire shells)
    this.outposts = [];
    this.hqPost = null;
    this.sectors = [];
    this.segmentObstacles = [];
    this.atDitchCells = [];
    this.ditchBreachesZ = [];
    this.railwayZone = null;
    this.hillDomes = [];
    this.craters = [];
    this.tracks = [];
    this.snowSystem = null;
    this.treesToppledCount = 0;

    // Shared reusable geometries for decals
    this.craterGeo = new THREE.CircleGeometry(1, 14);
    this.trackGeo = new THREE.PlaneGeometry(0.55, 0.85);
    this.lastTrackPos = new THREE.Vector3(9999, 0, 9999);
  }

  clear() {
    // Dispose every GPU resource owned by the previous world build BEFORE detaching, so stage
    // loads don't leak geometries/textures on the GPU (three.js frees them only on explicit
    // dispose). Protect the cross-build SHARED resources: the two reusable decal geometries
    // created once in the constructor, and the cached Cologne canvas textures (only *clones* of
    // these ever enter the group, but guard the cached bases by identity in case that changes).
    const protect = new Set([this.craterGeo, this.trackGeo]);
    const ct = this._cologneTex;
    if (ct) {
      if (ct.cobble) protect.add(ct.cobble);
      if (ct.wall) protect.add(ct.wall);
      if (ct.roofVariants) ct.roofVariants.forEach((t) => protect.add(t));
    }
    for (const child of this.group.children) disposeObject3D(child, protect);

    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.trees = [];
    this.fences = [];
    this.barriers = [];
    this.rocks = [];
    this.buildings = [];
    this.outposts = [];
    this.hqPost = null;
    this.sectors = [];
    this.segmentObstacles = [];
    this.atDitchCells = [];
    this.ditchBreachesZ = [];
    this.railwayZone = null;
    this.hillDomes = [];
    this.craters = [];
    this.tracks = [];
    this.snowSystem = null;
    this.lastTrackPos.set(9999, 0, 9999);
  }

  buildStage(stageIndex) {
    return this.buildCustomStage(STAGE_CONFIGS[stageIndex]);
  }

  buildCustomStage(cfg) {
    this.clear();
    this.stage = cfg;

    let seed = cfg.seed * 997;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const half = cfg.mapHalfSize;
    const full = half * 2;

    // Ground mesh (carved with true openings along Anti-Tank Ditches so trenches drop physically below y = 0!)
    // The ground canvas is painted from raw '#rrggbb' strings (not via makeStyledMaterial), so grade
    // those fields here when an art treatment is active — the ground is the dominant surface in a
    // top-down view and must carry the mood. Other palette fields (foliage/trunk/rock hex numbers)
    // flow through makeStyledMaterial and are graded there, so they are left untouched here.
    const groundTex = createGroundTexture(this._gradeGroundColors(cfg));
    const groundMat = new THREE.MeshStandardMaterial({
      map: groundTex,
      roughness: 0.94,
      metalness: 0.02,
    });
    this._buildGroundMesh(cfg, full + 64, groundMat);

    // Optional Kummersdorf Star Fort concrete courtyard apron (Stage 5)
    if (cfg.hasProvingApron) {
      this._buildProvingGroundApron(cfg);
    }

    // Optional Stage 4 Central Supply Cache concrete crossroads pad
    if (cfg.hasCentralSupplyPad) {
      this._buildCentralSupplyPad();
    }

    // Multi-branch WWII tactical road network linking approach, checkpoints, bridges & outposts
    this._buildRoadNetwork(cfg);

    // Optional creek & wooden bridges (Stage 2)
    if (cfg.hasCreek) {
      this._buildCreekAndBridges(cfg);
    }

    // Historic Battle terrain features (Psel River, Railway Embankment, AT Ditches, Hill 252.2, Farm, HQ, Sectors)
    if (cfg.riverBarrier) {
      this._buildRiverBarrier(cfg);
    }
    if (cfg.hillContours) {
      this._buildHillContours(cfg);
    }
    if (cfg.railwayEmbankment) {
      this._buildRailwayEmbankment(cfg);
    }
    if (cfg.atDitches) {
      this._buildAtDitches(cfg);
    }
    if (cfg.farmBuildings) {
      this._buildFarmBuildings(cfg);
    }
    if (cfg.hqPost) {
      this._buildHqPost(cfg);
    }
    if (cfg.sectors) {
      this._buildSectorRings(cfg);
    }

    // Map border dense wall of impassable timber/boulders
    this._buildPerimeter(cfg, rand);

    // Optional destructible concrete Dragon's Teeth anti-tank lines (Stages 4 & 5)
    if (cfg.hasDragonsTeeth) {
      this._buildDragonsTeethLines(cfg);
    }

    // Hand-placed tactical cover boulders (e.g. Stage 4 central median cover & outer ridges)
    if (cfg.tacticalRocks) {
      for (const tr of cfg.tacticalRocks) {
        this._spawnRock(tr.x, tr.z, tr.r || 2.1, cfg, rand);
      }
    }

    // Hand-placed ram-smashable fortifications: sandbag arcs, timber barricades & Czech hedgehogs!
    if (cfg.barriers) {
      for (const b of cfg.barriers) {
        if (b.kind === 'sandbag') this._spawnSandbagWall(b.x, b.z, b.rotY || 0);
        else if (b.kind === 'timber') this._spawnTimberBarricade(b.x, b.z, b.rotY || 0);
        else if (b.kind === 'hedgehog') this._spawnCzechHedgehog(b.x, b.z, b.rotY || 0);
      }
    }

    // Solid urban building blocks (block tanks AND direct-fire shells)
    if (cfg.buildings) {
      for (const b of cfg.buildings) this._buildBuilding(b);
      this._scatterUrbanRubble(cfg, rand); // ruined-city debris around the blocks (cheap, non-colliding)
      this._scatterUrbanDetail(cfg, rand); // crates/barrels/burn-marks/papers/broken lamps (instanced)
      this._buildCologneLandmarks(cfg, rand); // cathedral skyline + facade shells + husks + spilled rubble
    }
    // Mild ground rings telegraphing static-gun threat ranges
    for (const e of cfg.prepositionedEnemies) {
      if (e.rangeRing) this._buildRangeRing(e.x, e.z, e.rangeRing);
    }

    // Build Outposts first so random trees/rocks never spawn inside them
    for (let i = 0; i < cfg.outposts.length; i++) {
      const op = cfg.outposts[i];
      this.outposts.push(this._createOutpost(op, i, cfg));
    }

    // Reserve clearings: start, outposts, boss clearing, prepositioned enemies, patrol routes, barriers, pickups & bridges
    const clearings = [
      { x: cfg.playerStart.x, z: cfg.playerStart.z, r: 11.5 },
      { x: cfg.boss.targetX, z: cfg.boss.targetZ, r: 14.5 },
      ...cfg.outposts.map((o) => ({ x: o.x, z: o.z, r: 11.2 })),
      ...cfg.prepositionedEnemies.map((e) => ({
        x: e.x,
        z: e.z,
        r: e.type === 'karl_gerat' ? 12.5 : e.type === 'flak88' ? 6.8 : 5.8,
      })),
      ...cfg.entryPoints.map((ep) => ({ x: ep.x, z: ep.z, r: 10.5 })),
    ];
    if (cfg.staticPickups) {
      for (const sp of cfg.staticPickups) {
        clearings.push({ x: sp.x, z: sp.z, r: 5.5 });
      }
    }
    if (cfg.hasCentralSupplyPad) {
      clearings.push({ x: 0, z: 0, r: 11 });
    }
    if (cfg.buildings) {
      for (const b of cfg.buildings) {
        clearings.push({ x: b.x, z: b.z, r: Math.max(b.w, b.d) * 0.5 + 2.5 });
      }
    }
    if (cfg.barriers) {
      for (const b of cfg.barriers) {
        clearings.push({ x: b.x, z: b.z, r: 3.4 });
      }
    }
    if (cfg.hasCreek) {
      for (const bx of cfg.bridgesX) {
        clearings.push({ x: bx, z: cfg.creekZ, r: 10.5 });
      }
    }
    if (cfg.farmBuildings) {
      for (const fb of cfg.farmBuildings) {
        clearings.push({ x: fb.x, z: fb.z, r: 8.5 });
      }
    }
    if (cfg.hqPost) {
      clearings.push({ x: cfg.hqPost.x, z: cfg.hqPost.z, r: 13.5 });
    }
    if (cfg.sectors) {
      for (const s of cfg.sectors) {
        clearings.push({ x: s.x, z: s.z, r: s.radius * 0.72 });
      }
    }

    // Collect patrol route segments so trees/rocks never jam patrolling tanks!
    const patrolSegments = [];
    for (const def of cfg.prepositionedEnemies) {
      if (def.patrolRoute && def.patrolRoute.length >= 2) {
        for (let i = 0; i < def.patrolRoute.length; i++) {
          const a = def.patrolRoute[i];
          const b = def.patrolRoute[(i + 1) % def.patrolRoute.length];
          patrolSegments.push([a[0], a[1], b[0], b[1]]);
        }
      }
    }

    const isNearClearing = (x, z, extra = 0) => {
      if (cfg.hasCreek && Math.abs(z - cfg.creekZ) < 6.4 + extra) return true;
      if (cfg.riverBarrier) {
        const rz = cfg.riverBarrier.baseZ + Math.sin(x * cfg.riverBarrier.freq) * cfg.riverBarrier.amp;
        if (z < rz + cfg.riverBarrier.width * 0.5 + 4.5 + extra) return true;
      }
      if (cfg.railwayEmbankment) {
        const [x1, z1] = cfg.railwayEmbankment.start;
        const [x2, z2] = cfg.railwayEmbankment.end;
        if (distToSegment(x, z, x1, z1, x2, z2) < cfg.railwayEmbankment.width + 3.5 + extra) return true;
      }
      if (cfg.atDitches) {
        for (const d of cfg.atDitches) {
          if (distToSegment(x, z, d.start[0], d.start[1], d.end[0], d.end[1]) < 5.5 + extra) return true;
        }
      }
      if (cfg.isStarFort && Math.hypot(x, z) < 52 + extra) return true;
      for (const c of clearings) {
        const dx = x - c.x;
        const dz = z - c.z;
        if (dx * dx + dz * dz < (c.r + extra) * (c.r + extra)) return true;
      }
      if (this._distToRoads(x, z, cfg) < (cfg.roadWidth || 3.8) + 2.4 + extra) return true;
      for (const [x1, z1, x2, z2] of patrolSegments) {
        if (distToSegment(x, z, x1, z1, x2, z2) < 4.2 + extra) return true;
      }
      return false;
    };

    // Place ambient mossy boulders (outside roads, clearings & patrol routes)
    const rockCount = cfg.rockCount !== undefined ? cfg.rockCount : cfg.isStarFort ? 18 : 22;
    for (let i = 0; i < rockCount; i++) {
      const x = (rand() * 2 - 1) * (half - 7);
      const z = (rand() * 2 - 1) * (half - 7);
      if (isNearClearing(x, z, 2.2)) continue;
      if (this._collidesRock(x, z, 3.2)) continue;
      this._spawnRock(x, z, 1.3 + rand() * 1.3, cfg, rand);
    }

    // Place destructible trees across the surrounding woodland
    const treeCount = cfg.treeCount !== undefined ? cfg.treeCount : cfg.isStarFort ? 145 : 185;
    for (let i = 0; i < treeCount; i++) {
      const x = (rand() * 2 - 1) * (half - 4);
      const z = (rand() * 2 - 1) * (half - 4);
      if (isNearClearing(x, z, 0.7)) continue;
      if (this._collidesRock(x, z, 2.3)) continue;
      this._spawnTree(x, z, cfg, rand);
    }

    // Place ambient wooden field fences along forest edges
    const fenceCount = cfg.fenceCount !== undefined ? cfg.fenceCount : 12;
    for (let i = 0; i < fenceCount; i++) {
      const fx = (rand() * 2 - 1) * (half - 12);
      const fz = (rand() * 2 - 1) * (half - 12);
      if (isNearClearing(fx, fz, 2.0)) continue;
      if (this._collidesRock(fx, fz, 2.5)) continue;
      this._spawnFence(fx, fz, rand() * Math.PI, cfg);
    }

    // Stage 3 drifting snow particles
    if (cfg.hasSnow) {
      this._buildSnowParticles(half);
    }

    return cfg;
  }

  // Returns cfg unchanged when no art treatment is active (so the stock ground is byte-identical),
  // otherwise a shallow clone with the ground canvas color strings graded. Never mutates the
  // original STAGE_CONFIGS object.
  _gradeGroundColors(cfg) {
    if (!getActiveArtTreatment()) return cfg;
    return {
      ...cfg,
      groundBase: gradeArtCss(cfg.groundBase),
      groundPatches: cfg.groundPatches.map(gradeArtCss),
      groundSpecks: cfg.groundSpecks.map(gradeArtCss),
    };
  }

  _distToRoads(x, z, cfg) {
    if (!cfg.roads || !cfg.roads.length) return 999;
    let best = 999;
    for (const poly of cfg.roads) {
      for (let i = 0; i < poly.length - 1; i++) {
        const d = distToSegment(x, z, poly[i][0], poly[i][1], poly[i + 1][0], poly[i + 1][1]);
        if (d < best) best = d;
      }
    }
    return best;
  }

  _buildRoadNetwork(cfg) {
    // Cologne (the only stage with buildings) paves its avenue/streets in grey cobble/pavement,
    // not the mud-brown dirt track (item 5 — "mud confined to craters/edges").
    const isUrban = !!(cfg.buildings && cfg.buildings.length);
    const roadColor = cfg.hasSnow
      ? 0xaabccc
      : cfg.isStarFort
        ? 0x676b6e
        : isUrban
          ? 0x9a9b9d
          : cfg.id === 3
            ? 0x7a684e
            : cfg.id === 1
              ? 0x8f7147
              : 0x8a704c;
    const roadMat = new THREE.MeshStandardMaterial({
      // Roads are a plain material built from a fixed hex (not via makeStyledMaterial), so grade
      // the chosen color directly under the active treatment (identity when none).
      color: gradeArtHex(roadColor),
      roughness: isUrban ? 0.88 : 0.96,
    });
    if (isUrban) {
      const tex = this._cologneTex || (this._cologneTex = {});
      const cob = (tex.cobble || (tex.cobble = this._cobbleTex())).clone();
      cob.wrapS = cob.wrapT = THREE.RepeatWrapping;
      cob.repeat.set(3, 3);
      cob.needsUpdate = true;
      roadMat.map = cob;
      roadMat.needsUpdate = true;
    }
    const halfW = cfg.roadWidth || 3.8;
    const paths = cfg.roads || [[[0, cfg.playerStart.z + 4], [0, -cfg.mapHalfSize - 10]]];

    for (const poly of paths) {
      for (let i = 0; i < poly.length - 1; i++) {
        const [x1, z1] = poly[i];
        const [x2, z2] = poly[i + 1];
        const dx = x2 - x1;
        const dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.2) continue;

        const seg = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2, len), roadMat);
        seg.rotation.x = -Math.PI / 2;
        seg.rotation.z = Math.atan2(dx, dz);
        seg.position.set((x1 + x2) * 0.5, 0.022, (z1 + z2) * 0.5);
        seg.receiveShadow = true;
        this.group.add(seg);
      }
      // Smooth rounded junction caps at every waypoint so road bends never show sharp gaps
      for (let i = 0; i < poly.length; i++) {
        const [vx, vz] = poly[i];
        const cap = new THREE.Mesh(new THREE.CircleGeometry(halfW, 14), roadMat);
        cap.rotation.x = -Math.PI / 2;
        cap.position.set(vx, 0.021, vz);
        cap.receiveShadow = true;
        this.group.add(cap);
      }
    }
  }

  _buildCentralSupplyPad() {
    // Stage 4 Central Kill-Zone Convoy Supply Depot marker pad at (0, 0)
    const padMat = new THREE.MeshStandardMaterial({ color: 0x6e6a5c, roughness: 0.92 });
    const pad = new THREE.Mesh(new THREE.CircleGeometry(8.5, 24), padMat);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(0, 0.026, 0);
    pad.receiveShadow = true;
    this.group.add(pad);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(7.6, 8.2, 32), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.032, 0);
    this.group.add(ring);
  }

  _buildProvingGroundApron(cfg) {
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x73787a, roughness: 0.9 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xc2a24a, roughness: 0.85 });

    if (cfg.isStarFort) {
      // Iconic Pentagonal Kummersdorf Star Fort concrete courtyard centered on the 600mm Karl-Gerät!
      const shape = new THREE.Shape();
      const R = 50;
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        const px = Math.cos(a) * R;
        const py = -Math.sin(a) * R; // Three.js Shape Y maps to -Z when rotated -PI/2 around X
        if (i === 0) shape.moveTo(px, py);
        else shape.lineTo(px, py);
      }
      shape.closePath();

      const pentaGeo = new THREE.ShapeGeometry(shape);
      const apron = new THREE.Mesh(pentaGeo, concreteMat);
      apron.rotation.x = -Math.PI / 2;
      apron.position.set(0, 0.016, 0);
      apron.receiveShadow = true;
      this.group.add(apron);

      // Painted golden artillery azimuth ring around the central Karl-Gerät courtyard!
      const azRing = new THREE.Mesh(new THREE.RingGeometry(11.4, 12.1, 40), stripeMat);
      azRing.rotation.x = -Math.PI / 2;
      azRing.position.set(0, 0.025, 0);
      this.group.add(azRing);

      // Subtle painted radial firing-sector guide stripes pointing toward all 5 bastions
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5;
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 32), stripeMat);
        stripe.rotation.x = -Math.PI / 2;
        stripe.rotation.z = -a;
        stripe.position.set(Math.sin(a) * 26, 0.024, -Math.cos(a) * 26);
        this.group.add(stripe);
      }
      return;
    }

    const apron = new THREE.Mesh(new THREE.PlaneGeometry(54, 92), concreteMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(0, 0.015, -2);
    apron.receiveShadow = true;
    this.group.add(apron);
  }

  _buildDragonsTeethLines(cfg) {
    // Concrete anti-tank pyramid barriers ("Höckerlinie") — require 152mm HE to crack & shatter!
    if (cfg.dragonsTeethPoints && cfg.dragonsTeethPoints.length) {
      for (const pt of cfg.dragonsTeethPoints) {
        this._spawnDragonsTooth(pt.x, pt.z);
      }
      return;
    }

    const lines = [
      { startX: -24, endX: -10, z: 6 },
      { startX: 10, endX: 24, z: 2 },
      { startX: -22, endX: -10, z: -30 },
      { startX: 10, endX: 22, z: -30 },
    ];
    for (const line of lines) {
      const count = 4;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const x = line.startX + (line.endX - line.startX) * t;
        const z = line.z + (i % 2 === 0 ? 0 : 1.4);
        this._spawnDragonsTooth(x, z);
      }
    }
  }

  _spawnDragonsTooth(x, z) {
    const gY = this.getGroundHeight(x, z);
    const mat = makeStyledMaterial(0x969994, { roughness: 0.9, flatShading: true });
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(1.18, 1.85, 4), mat);
    mesh.position.set(x, gY + 0.88, z);
    mesh.rotation.y = Math.PI / 4;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);

    const crackMat = makeStyledMaterial(0x232524, { roughness: 0.95 });
    const crack = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 0.22), crackMat);
    crack.position.set(0, 0.15, 0);
    crack.visible = false;
    mesh.add(crack);

    this.rocks.push({
      mesh,
      mat,
      crack,
      x,
      z,
      radius: 1.05,
      origRadius: 1.15,
      hp: 150,
      maxHp: 150,
      alive: true,
      hitFlash: 0,
      isDragonsTooth: true,
    });
  }

  // Scatter ruined-city rubble (concrete chunks + broken beams) around building bases so the streets
  // read as a bombed-out city, not clean blocks. Two InstancedMeshes = TWO draw calls total, no
  // per-piece shadows, NON-colliding decoration (never an obstacle). Placed only near buildings (off
  // the driving lanes). Deterministic via the stage `rand`.
  _scatterUrbanRubble(cfg, rand) {
    const chunkGeo = new THREE.DodecahedronGeometry(0.5, 0);
    const beamGeo = new THREE.BoxGeometry(0.28, 0.28, 2.6);
    const chunkMat = makeStyledMaterial(0x7c766b, { roughness: 1.0, flatShading: true });
    const beamMat = makeStyledMaterial(0x5b4636, { roughness: 0.96, flatShading: true });
    const chunks = [];
    const beams = [];
    const dummy = new THREE.Object3D();
    for (const b of cfg.buildings) {
      const hw = b.w / 2, hd = b.d / 2;
      // A band of rubble hugging the footprint perimeter (just outside the walls), plus a little on
      // the collapsed roof slab.
      const n = 12 + Math.floor(rand() * 6);
      for (let i = 0; i < n; i++) {
        const edge = Math.floor(rand() * 4);
        const m = 0.5 + rand() * 3.0; // distance outside the wall
        let x, z;
        if (edge === 0) { x = b.x - hw - m; z = b.z + (rand() * 2 - 1) * hd; }
        else if (edge === 1) { x = b.x + hw + m; z = b.z + (rand() * 2 - 1) * hd; }
        else if (edge === 2) { x = b.x + (rand() * 2 - 1) * hw; z = b.z - hd - m; }
        else { x = b.x + (rand() * 2 - 1) * hw; z = b.z + hd + m; }
        const s = 0.35 + rand() * 0.95;
        dummy.position.set(x, this.getGroundHeight(x, z) + s * 0.28, z);
        dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
        dummy.scale.set(s * (0.8 + rand()), s * (0.5 + rand() * 0.5), s * (0.8 + rand()));
        dummy.updateMatrix();
        chunks.push(dummy.matrix.clone());
        if (rand() < 0.4) { // a broken beam now and then
          dummy.position.y = this.getGroundHeight(x, z) + 0.14;
          dummy.rotation.set((rand() - 0.5) * 0.5, rand() * Math.PI, (rand() - 0.5) * 0.5);
          dummy.scale.set(1, 1, 0.7 + rand() * 0.8);
          dummy.updateMatrix();
          beams.push(dummy.matrix.clone());
        }
      }
      // a couple of chunks up on the collapsed roof
      const roofY = (b.h || 9) + 0.6;
      for (let i = 0; i < 3; i++) {
        const x = b.x + (rand() * 2 - 1) * hw * 0.8;
        const z = b.z + (rand() * 2 - 1) * hd * 0.8;
        const s = 0.4 + rand() * 0.8;
        dummy.position.set(x, roofY + s * 0.2, z);
        dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
        dummy.scale.set(s, s * 0.6, s);
        dummy.updateMatrix();
        chunks.push(dummy.matrix.clone());
      }
    }
    const addInstanced = (geo, mat, mats) => {
      if (!mats.length) return;
      const im = new THREE.InstancedMesh(geo, mat, mats.length);
      for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = false;
      im.receiveShadow = true;
      im.frustumCulled = false;
      this.group.add(im);
    };
    addInstanced(chunkGeo, chunkMat, chunks);
    addInstanced(beamGeo, beamMat, beams);
  }

  // Extra tasteful bombed-city dressing for the Cologne ruins: scattered crates & barrels, burn
  // scorch-mark decals, blown papers, and broken lamp posts. Everything is instanced (one draw call
  // per family, shared material) and NON-COLLIDING decoration, kept clear of the central avenue
  // (|x| < 7) and the driving lanes so it never fouls gameplay. Deterministic via the stage `rand`.
  _scatterUrbanDetail(cfg, rand) {
    const dummy = new THREE.Object3D();
    const half = cfg.mapHalfSize;
    const onAvenue = (x) => Math.abs(x) < 7; // keep the main N–S avenue clear
    // Build a handful of candidate spots ringing the building footprints (just outside the walls).
    const spots = [];
    for (const b of cfg.buildings) {
      const hw = b.w / 2, hd = b.d / 2;
      for (let i = 0; i < 6; i++) {
        const edge = Math.floor(rand() * 4);
        const m = 1.2 + rand() * 3.2;
        let x, z;
        if (edge === 0) { x = b.x - hw - m; z = b.z + (rand() * 2 - 1) * hd; }
        else if (edge === 1) { x = b.x + hw + m; z = b.z + (rand() * 2 - 1) * hd; }
        else if (edge === 2) { x = b.x + (rand() * 2 - 1) * hw; z = b.z - hd - m; }
        else { x = b.x + (rand() * 2 - 1) * hw; z = b.z + hd + m; }
        if (onAvenue(x) || Math.abs(x) > half - 2 || Math.abs(z) > half - 2) continue;
        spots.push([x, z]);
      }
    }
    const take = (n) => { const out = []; for (let i = 0; i < n && spots.length; i++) out.push(spots.splice(Math.floor(rand() * spots.length), 1)[0]); return out; };

    // Crates (wooden supply boxes)
    const crateGeo = new THREE.BoxGeometry(0.9, 0.85, 0.9);
    const crateMat = makeStyledMaterial(0x6e4f2e, { roughness: 0.92, flatShading: true });
    const crates = [];
    for (const [x, z] of take(10)) {
      const s = 0.7 + rand() * 0.7;
      dummy.position.set(x, this.getGroundHeight(x, z) + s * 0.42, z);
      dummy.rotation.set(0, rand() * Math.PI, (rand() - 0.5) * 0.25);
      dummy.scale.set(s, s * (0.8 + rand() * 0.4), s);
      dummy.updateMatrix(); crates.push(dummy.matrix.clone());
    }
    // Barrels (rusty fuel drums), some toppled
    const barrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.0, 12);
    const barrelMat = makeStyledMaterial(0x6a5236, { roughness: 0.8, metalness: 0.3, flatShading: true });
    const barrels = [];
    for (const [x, z] of take(7)) {
      const toppled = rand() < 0.4;
      dummy.position.set(x, this.getGroundHeight(x, z) + (toppled ? 0.42 : 0.5), z);
      dummy.rotation.set(toppled ? Math.PI / 2 : 0, rand() * Math.PI, toppled ? rand() * Math.PI : 0);
      dummy.scale.setScalar(0.85 + rand() * 0.4);
      dummy.updateMatrix(); barrels.push(dummy.matrix.clone());
    }
    // Burn scorch marks (flat dark decals)
    const burnGeo = new THREE.CircleGeometry(1, 16);
    const burnMat = new THREE.MeshStandardMaterial({ color: 0x14110e, roughness: 1.0, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const burns = [];
    for (let i = 0; i < 12; i++) {
      const x = (rand() * 2 - 1) * (half - 6);
      const z = (rand() * 2 - 1) * (half - 6);
      if (onAvenue(x) && rand() < 0.6) continue; // a few battle-scars on the avenue are fine
      const s = 1.2 + rand() * 2.4;
      dummy.position.set(x, this.getGroundHeight(x, z) + 0.03, z);
      dummy.rotation.set(-Math.PI / 2, 0, rand() * Math.PI);
      dummy.scale.set(s, s * (0.7 + rand() * 0.5), 1);
      dummy.updateMatrix(); burns.push(dummy.matrix.clone());
    }
    // Scattered papers/leaflets (tiny pale quads)
    const paperGeo = new THREE.PlaneGeometry(0.34, 0.26);
    const paperMat = new THREE.MeshStandardMaterial({ color: 0xcfc6ad, roughness: 0.95, side: THREE.DoubleSide });
    const papers = [];
    for (let i = 0; i < 26; i++) {
      const x = (rand() * 2 - 1) * (half - 4);
      const z = (rand() * 2 - 1) * (half - 4);
      dummy.position.set(x, this.getGroundHeight(x, z) + 0.04 + rand() * 0.03, z);
      dummy.rotation.set(-Math.PI / 2 + (rand() - 0.5) * 0.4, rand() * Math.PI, 0);
      dummy.scale.setScalar(0.7 + rand() * 0.8);
      dummy.updateMatrix(); papers.push(dummy.matrix.clone());
    }
    // Broken lamp posts (instanced pole + arm), tilted at a few corners
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.12, 4.2, 7);
    const lampMat = makeStyledMaterial(0x26292b, { roughness: 0.6, metalness: 0.55, flatShading: true });
    const armGeo = new THREE.BoxGeometry(0.12, 0.12, 1.1);
    const poles = []; const arms = [];
    const lampSpots = take(4);
    for (const [x, z] of lampSpots) {
      const tilt = (rand() - 0.5) * 0.7; // toppled/leaning
      const rotY = rand() * Math.PI;
      const gy = this.getGroundHeight(x, z);
      dummy.position.set(x, gy + 2.0, z);
      dummy.rotation.set(tilt, rotY, tilt * 0.5);
      dummy.scale.set(1, 1, 1); dummy.updateMatrix(); poles.push(dummy.matrix.clone());
      dummy.position.set(x + Math.sin(rotY) * 0.5, gy + 3.9, z + Math.cos(rotY) * 0.5);
      dummy.rotation.set(tilt, rotY, tilt * 0.5); dummy.updateMatrix(); arms.push(dummy.matrix.clone());
    }
    const add = (geo, mat, mats, { shadow = false, receive = true } = {}) => {
      if (!mats.length) return;
      const im = new THREE.InstancedMesh(geo, mat, mats.length);
      for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = shadow; im.receiveShadow = receive; im.frustumCulled = false;
      this.group.add(im);
    };
    add(crateGeo, crateMat, crates, { shadow: true });
    add(barrelGeo, barrelMat, barrels, { shadow: true });
    add(burnGeo, burnMat, burns, { receive: false });
    add(paperGeo, paperMat, papers, { receive: false });
    add(poleGeo, lampMat, poles, { shadow: true });
    add(armGeo, lampMat, arms, { shadow: true });
  }

  // Iconic Cologne-1945 set dressing, drawn from WWII urban-combat photography (the cathedral-square
  // fighting, the knocked-out Panther, rubble-choked Komödienstrasse): a looming twin-spire CATHEDRAL
  // ruin on the north skyline behind the plaza, free-standing FACADE SHELLS (ruined walls with empty
  // window holes), a collapsed-corner RUBBLE MOUND spilling into the avenue, BURNED-OUT vehicle
  // husks, and a fallen tram/telegraph pole with a sagging wire. All cheap shared-geometry,
  // NON-COLLIDING decoration placed compositionally like the photos. Cologne-only.
  _buildCologneLandmarks(cfg, rand) {
    const g = this.group;
    const stone = makeStyledMaterial(0x6f6b62, { roughness: 1.0, flatShading: true });
    const stoneDark = makeStyledMaterial(0x54514a, { roughness: 1.0, flatShading: true });

    // --- CATHEDRAL (Kölner Dom) ruin looming directly behind the plaza stronghold ---------------
    // Placed close north of the plaza (not a far skyline object — the fixed top-down camera would
    // clip that) so its twin spires rise over the objective like the real Cologne cathedral over
    // the square. Non-colliding; sits at the north map edge where the player rarely drives.
    const cath = new THREE.Group();
    cath.position.set(-9, 0, -62);
    cath.rotation.y = 0.14;
    const nave = new THREE.Mesh(new THREE.BoxGeometry(16, 22, 12), stone);
    nave.position.y = 11; nave.castShadow = true; cath.add(nave);
    const choir = new THREE.Mesh(new THREE.BoxGeometry(10, 15, 9), stone);
    choir.position.set(0, 7.5, 8); choir.castShadow = true; cath.add(choir);
    // Twin west spires — the unmistakable Dom silhouette (tall tapered pyramids on square towers).
    for (const sx of [-6.4, 6.4]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(5.4, 32, 5.4), stone);
      tower.position.set(sx, 16, -5); tower.castShadow = true; cath.add(tower);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(3.8, 11, 4), stoneDark);
      spire.position.set(sx, 37.5, -5); spire.rotation.y = Math.PI / 4; spire.castShadow = true; cath.add(spire);
    }
    // Rose window hint + a damage bite out of the nave roofline.
    const rose = new THREE.Mesh(new THREE.CircleGeometry(2.4, 18),
      new THREE.MeshStandardMaterial({ color: 0x1e2028, roughness: 1 }));
    rose.position.set(0, 14, -6.05); cath.add(rose);
    g.add(cath);

    // --- FACADE SHELLS: free-standing ruined walls with empty window holes + a jagged broken top ---
    const facadeMat = makeStyledMaterial(0xbcb7aa, { roughness: 1.0, flatShading: true });
    facadeMat.side = THREE.DoubleSide;
    const mkFacade = (x, z, rotY, w, h) => {
      const shp = new THREE.Shape();
      shp.moveTo(-w / 2, 0); shp.lineTo(w / 2, 0); shp.lineTo(w / 2, h * 0.68);
      shp.lineTo(w * 0.16, h); shp.lineTo(-w * 0.12, h * 0.78); shp.lineTo(-w / 2, h * 0.9);
      shp.closePath();
      for (let ci = 0; ci < 2; ci++) for (let ri = 0; ri < 2; ri++) {
        const wx = -w * 0.24 + ci * w * 0.48, wy = h * 0.16 + ri * h * 0.3;
        const hw2 = w * 0.12, hh2 = h * 0.11;
        const hole = new THREE.Path();
        hole.moveTo(wx - hw2, wy - hh2); hole.lineTo(wx + hw2, wy - hh2);
        hole.lineTo(wx + hw2, wy + hh2); hole.lineTo(wx - hw2, wy + hh2); hole.closePath();
        shp.holes.push(hole);
      }
      const geo = new THREE.ExtrudeGeometry(shp, { depth: 0.5, bevelEnabled: false });
      geo.translate(0, 0, -0.25);
      const m = new THREE.Mesh(geo, facadeMat);
      m.position.set(x, this.getGroundHeight(x, z), z);
      m.rotation.y = rotY; m.castShadow = true; m.receiveShadow = true;
      g.add(m);
    };
    mkFacade(-11, -44, 0.1, 12, 11);
    mkFacade(9, 25, Math.PI / 2, 11, 9.5);
    mkFacade(-13, -8, Math.PI / 2, 10, 9);

    // --- RUBBLE MOUND spilling from a collapsed corner out into the street ----------------------
    const chunkGeo = new THREE.DodecahedronGeometry(0.5, 0);
    const chunkMat = makeStyledMaterial(0x837d72, { roughness: 1.0, flatShading: true });
    const dummy = new THREE.Object3D();
    const mounds = [];
    const spillFrom = { x: -9, z: -26 };        // SE corner of the -20,-30 block
    const spillTo = { x: -2.5, z: -22 };        // out toward the avenue
    for (let i = 0; i < 26; i++) {
      const t = rand();
      const x = spillFrom.x + (spillTo.x - spillFrom.x) * t + (rand() - 0.5) * 3.2;
      const z = spillFrom.z + (spillTo.z - spillFrom.z) * t + (rand() - 0.5) * 3.2;
      const pileH = (1 - t) * 1.8; // tall at the wall, thinning into the street
      const s = 0.4 + rand() * 1.0;
      dummy.position.set(x, this.getGroundHeight(x, z) + s * 0.25 + pileH * 0.3, z);
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      dummy.scale.set(s * (0.9 + rand()), s * (0.6 + rand() * 0.5), s * (0.9 + rand()));
      dummy.updateMatrix(); mounds.push(dummy.matrix.clone());
    }
    const mim = new THREE.InstancedMesh(chunkGeo, chunkMat, mounds.length);
    for (let i = 0; i < mounds.length; i++) mim.setMatrixAt(i, mounds[i]);
    mim.instanceMatrix.needsUpdate = true;
    mim.castShadow = true; mim.receiveShadow = true; mim.frustumCulled = false;
    g.add(mim);

    // --- BURNED-OUT vehicle husks (charred hull + cab + wheels), framing the street edges --------
    const charMat = makeStyledMaterial(0x26221e, { roughness: 1.0, flatShading: true });
    const rustMat = makeStyledMaterial(0x4a3a2a, { roughness: 0.95, metalness: 0.2, flatShading: true });
    const mkHusk = (x, z, rotY) => {
      const h = new THREE.Group();
      h.position.set(x, this.getGroundHeight(x, z), z);
      h.rotation.y = rotY;
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.0, 4.4), charMat);
      hull.position.y = 0.75; hull.rotation.z = (rand() - 0.5) * 0.12; hull.castShadow = true; h.add(hull);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.9, 1.8), charMat);
      cab.position.set(0, 1.5, -0.6); cab.castShadow = true; h.add(cab);
      for (const wx of [-1.1, 1.1]) for (const wz of [-1.5, 1.5]) {
        const burnt = rand() < 0.35;
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.35, 10), burnt ? rustMat : charMat);
        wheel.rotation.z = Math.PI / 2; wheel.position.set(wx, 0.42, wz); h.add(wheel);
      }
      // scorch ring under it
      const scorch = new THREE.Mesh(new THREE.CircleGeometry(3, 18),
        new THREE.MeshStandardMaterial({ color: 0x14110e, roughness: 1, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      scorch.rotation.x = -Math.PI / 2; scorch.position.y = 0.03; h.add(scorch);
      g.add(h);
    };
    mkHusk(-10, 20, 0.7);
    mkHusk(30, -14, -1.1);

    // --- FALLEN tram/telegraph pole + sagging wire to an upright stub ----------------------------
    const poleMat = makeStyledMaterial(0x30261c, { roughness: 0.9, flatShading: true });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 6.5, 8), poleMat);
    const px = 12, pz = -4;
    pole.position.set(px, this.getGroundHeight(px, pz) + 1.4, pz);
    pole.rotation.z = 1.05; pole.rotation.y = 0.4; pole.castShadow = true; g.add(pole);
    const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 5.2, 8), poleMat);
    const sx = 12.5, sz = -13;
    stub.position.set(sx, this.getGroundHeight(sx, sz) + 2.6, sz);
    stub.rotation.z = -0.12; stub.castShadow = true; g.add(stub);
    // Sagging catenary wire (cheap line, a few sampled points) between the fallen pole tip and stub.
    const a = new THREE.Vector3(px + Math.sin(0.4) * 3, 3.6, pz - 1);
    const b = new THREE.Vector3(sx, 5.0, sz);
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const p = a.clone().lerp(b, t);
      p.y -= Math.sin(t * Math.PI) * 1.2; // droop
      pts.push(p);
    }
    const wire = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0x17130e })
    );
    g.add(wire);
  }

  // Solid rectangular urban building: a concrete block that blocks tanks and
  // direct-fire shells (AABB collision registered in this.buildings).
  _buildBuilding(b) {
    const w = b.w;
    const d = b.d;
    const h = b.h || 9;
    const tex = this._cologneTex || (this._cologneTex = {});

    // Whitewashed / grey-wash MASONRY walls with a ruined window facade baked into the wall map
    // (stock AND cine — George's "traditional European housing" pass, item 5). The map carries the
    // masonry courses + window rows; a near-white base colour lets the light grey-wash read true.
    const wallTex = tex.wall || (tex.wall = this._masonryWallTex());
    // Slight per-building wall tint (warm plaster / cool stone / pale whitewash) so the row doesn't
    // read as identical boxes. Deterministic from position so retries look the same.
    const hash = Math.abs(Math.round(b.x * 7 + b.z * 13));
    const wallTints = [0xe7e3d8, 0xdcd3c2, 0xcfcabd, 0xe0d8c8, 0xc9c5ba];
    const mat = makeStyledMaterial(b.color || wallTints[hash % wallTints.length], { roughness: 0.95, flatShading: true });
    const wallMap = wallTex.clone();
    wallMap.wrapS = wallMap.wrapT = THREE.RepeatWrapping;
    wallMap.repeat.set(Math.max(1, Math.round(w / 12)), Math.max(1, Math.round(h / 6)));
    wallMap.needsUpdate = true;
    mat.map = wallMap;
    mat.needsUpdate = true;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(b.x, h / 2, b.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);

    // Thin pale stone base plinth (keeps the ruined-masonry read at the base; rubble piles from
    // _scatterUrbanRubble still ring it for the "ruin damage").
    const plinthMat = makeStyledMaterial(0xb8b2a4, { roughness: 1.0 });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w * 1.05, 0.7, d * 1.05), plinthMat);
    plinth.position.set(b.x, 0.35, b.z);
    plinth.receiveShadow = true;
    this.group.add(plinth);

    // Pitched TERRACOTTA TILED roof (visible tile rows + a ridge line) — the single biggest
    // "European town" cue. Built in the building's local frame on top of the walls.
    // Pick one of three roof colourways (terracotta / brown / slate) per building so the skyline
    // mixes, terracotta-weighted. Textures are cached once (3 canvases) and cloned per slope.
    if (!tex.roofVariants) tex.roofVariants = this._roofPalettes().map((p) => this._roofTileTex(p));
    const roofIdx = [0, 0, 1, 2][hash % 4]; // 50% terracotta, 25% brown, 25% slate
    const roofTex = tex.roofVariants[roofIdx];
    const ridgeHex = [0x8e3f25, 0x6a4428, 0x3c424a][roofIdx];
    const { group: roof, mats: roofMats } = this._buildGableRoof(b, h, roofTex, ridgeHex);
    this.group.add(roof);

    // Record mesh + per-building materials so the game can fade a building that occludes the
    // street view between the angled camera and the player (overhang transparency, items 1-amend & 7).
    // Each building owns unique material instances, so fading one never touches another.
    this.buildings.push({
      x: b.x, z: b.z, hw: w / 2, hd: d / 2, h,
      fadeParts: [mesh, plinth, roof],
      fadeMats: [mat, plinthMat, ...roofMats],
      fade: 1, // current opacity (1 = fully solid)
    });
  }

  // Pitched (gable) tiled roof for a Cologne building: two sloped tile planes meeting at a ridge
  // along the building's LONGER horizontal axis, a raised ridge cap, and two gable end triangles.
  // Returns { group (positioned at world b.x,h,b.z), mats } so the caller can fade it with the walls.
  _buildGableRoof(b, h, roofTex, ridgeHex = 0x8e3f25) {
    const w = b.w, d = b.d;
    const longX = w >= d;
    const ridgeLen = (longX ? w : d) + 1.0;     // slight eave overhang along the ridge
    const span = longX ? d : w;                  // across-slope footprint
    const overhang = 0.7;
    const half = span / 2 + overhang;
    const rise = Math.min(2.8, span * 0.3);
    const slope = Math.hypot(half, rise);
    const mats = [];
    const g = new THREE.Group();
    g.position.set(b.x, h, b.z);
    if (!longX) g.rotation.y = Math.PI / 2;      // rotate whole roof so ridge runs along local X

    const mkTileMat = () => {
      const m = makeStyledMaterial(0xffffff, { roughness: 0.92, flatShading: false });
      const t = roofTex.clone();
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(Math.max(2, Math.round(ridgeLen / 4)), Math.max(1, Math.round(slope / 3)));
      t.needsUpdate = true;
      m.map = t; m.side = THREE.DoubleSide; m.needsUpdate = true;
      mats.push(m);
      return m;
    };

    // Two slope planes. A PlaneGeometry spans local X (ridgeLen) × local Y (slope); rotate about X
    // so its "height" axis runs from the ridge (y=rise,z=0) down to the eave (y=0,z=±half).
    for (const side of [1, -1]) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(ridgeLen, slope), mkTileMat());
      const a = Math.atan2(half, rise); // maps +Y → slope direction on the +z side
      plane.rotation.x = side > 0 ? a : -a;
      plane.position.set(0, rise / 2, side * half / 2);
      plane.castShadow = true;
      plane.receiveShadow = true;
      g.add(plane);
    }

    // Gable end triangles (fill the ridge-height gap at each end of the building).
    const endMat = makeStyledMaterial(0xcfcabd, { roughness: 0.98, flatShading: true });
    endMat.side = THREE.DoubleSide;
    mats.push(endMat);
    for (const ex of [1, -1]) {
      const tri = new THREE.BufferGeometry();
      const x = ex * (ridgeLen / 2 - 0.5);
      tri.setAttribute('position', new THREE.Float32BufferAttribute([
        0, rise, 0, 0, 0, -half + 0.6, 0, 0, half - 0.6,
      ], 3));
      tri.computeVertexNormals();
      const mesh = new THREE.Mesh(tri, endMat);
      mesh.position.x = x;
      g.add(mesh);
    }

    // Raised ridge cap along the apex, with half-round ridge tiles stepped along it.
    const ridgeMat = makeStyledMaterial(ridgeHex, { roughness: 0.9 });
    mats.push(ridgeMat);
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(ridgeLen, 0.42, 0.55), ridgeMat);
    ridge.position.set(0, rise + 0.13, 0);
    ridge.castShadow = true;
    g.add(ridge);
    // Individual half-round ridge caps stepped along the apex, as ONE InstancedMesh (1 draw call)
    // so a crafted ridgeline costs no per-cap draw overhead.
    const nCaps = Math.max(3, Math.round(ridgeLen / 1.4));
    const capGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.62, 8, 1, false, 0, Math.PI);
    const caps = new THREE.InstancedMesh(capGeo, ridgeMat, nCaps);
    caps.castShadow = true;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
    const v = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < nCaps; i++) {
      m.compose(new THREE.Vector3(-ridgeLen / 2 + (i + 0.5) * (ridgeLen / nCaps), rise + 0.3, 0), q, v);
      caps.setMatrixAt(i, m);
    }
    caps.instanceMatrix.needsUpdate = true;
    g.add(caps);

    return { group: g, mats };
  }

  // --- Cologne procedural textures (cached on this._cologneTex) ---

  // High-res whitewashed masonry wall: fine mortar courses + individual bricks, grime streaks under
  // windows, damage/spall patches near the base, and a ruined window grid with lintel/sill depth
  // shading. 512px so it stays crisp at George's ~3771px backing res (anisotropy 16).
  _masonryWallTex() {
    const S = 512;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const x = c.getContext('2d');
    // Grey-wash base with a vertical light→shade so walls aren't dead-flat.
    const grad = x.createLinearGradient(0, 0, 0, S);
    grad.addColorStop(0, '#e4e0d6');
    grad.addColorStop(1, '#bdb8ab');
    x.fillStyle = grad; x.fillRect(0, 0, S, S);
    // Individual masonry blocks (running bond) under the whitewash — subtle value variation per block.
    const bh = 15, bw = 34;
    for (let by = 0, r = 0; by < S; by += bh, r++) {
      const off = (r % 2) * (bw / 2);
      for (let bx = -bw; bx < S; bx += bw) {
        const v = (Math.random() - 0.5) * 16;
        x.fillStyle = `rgba(${Math.round(128 + v)},${Math.round(122 + v)},${Math.round(110 + v)},0.18)`;
        x.fillRect(bx + off + 1, by + 1, bw - 2, bh - 2);
      }
    }
    // Mortar courses (thin light-grey lines) + a few vertical joints.
    x.strokeStyle = 'rgba(108,100,86,0.32)'; x.lineWidth = 1;
    for (let y = bh; y < S; y += bh) { x.beginPath(); x.moveTo(0, y + 0.5); x.lineTo(S, y + 0.5); x.stroke(); }
    // Grime streaks (weathered dirt running down).
    for (let i = 0; i < 48; i++) {
      const sx = Math.random() * S;
      const h = S * (0.4 + Math.random() * 0.6);
      x.fillStyle = `rgba(66,60,50,${0.03 + Math.random() * 0.06})`;
      x.fillRect(sx, S - h, 2 + Math.random() * 6, h);
    }
    // Window grid (2 columns × 3 rows) with lintel (top, shadowed) + sill (bottom, lit) for depth.
    const cols = 2, rows = 3;
    const cw = S / cols, ch = S / rows;
    for (let cx = 0; cx < cols; cx++) {
      for (let cy = 0; cy < rows; cy++) {
        const wx = cx * cw + cw * 0.26, wy = cy * ch + ch * 0.2;
        const ww = cw * 0.48, wh = ch * 0.56;
        // Outer stone frame + recess shadow for depth.
        x.fillStyle = '#9a9283'; x.fillRect(wx - 7, wy - 7, ww + 14, wh + 14);
        x.fillStyle = '#c0b9a8'; x.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
        x.fillStyle = 'rgba(30,26,20,0.5)'; x.fillRect(wx - 2, wy - 2, ww + 4, 4); // top inner shadow (lintel reveal)
        const broken = Math.random() < 0.45;
        // Recessed glass: dark gradient so it reads as a deep opening.
        const gg = x.createLinearGradient(wx, wy, wx, wy + wh);
        gg.addColorStop(0, broken ? '#14161c' : '#2b2f39');
        gg.addColorStop(1, broken ? '#22252d' : '#454b58');
        x.fillStyle = gg; x.fillRect(wx, wy, ww, wh);
        if (broken) { // jagged blown/boarded pane
          x.fillStyle = '#4a3d2c';
          x.beginPath(); x.moveTo(wx, wy); x.lineTo(wx + ww, wy + wh * 0.38);
          x.lineTo(wx + ww * 0.5, wy + wh); x.lineTo(wx, wy + wh * 0.62); x.closePath(); x.fill();
          // a couple of broken glass glints
          x.strokeStyle = 'rgba(150,160,175,0.5)'; x.lineWidth = 1;
          x.beginPath(); x.moveTo(wx + ww * 0.2, wy + wh * 0.15); x.lineTo(wx + ww * 0.7, wy + wh * 0.5); x.stroke();
        } else { // muntin cross
          x.strokeStyle = 'rgba(186,179,163,0.85)'; x.lineWidth = 2;
          x.beginPath(); x.moveTo(wx + ww / 2, wy); x.lineTo(wx + ww / 2, wy + wh);
          x.moveTo(wx, wy + wh / 2); x.lineTo(wx + ww, wy + wh / 2); x.stroke();
        }
        // Lit stone sill (catches light) below the opening.
        x.fillStyle = '#d8d1c0'; x.fillRect(wx - 6, wy + wh + 3, ww + 12, 4);
        x.fillStyle = 'rgba(40,34,26,0.35)'; x.fillRect(wx - 6, wy + wh + 7, ww + 12, 2); // sill drop-shadow
      }
    }
    // Shell-damage spall patches (exposed darker brick) near the base + a couple mid-wall.
    for (let i = 0; i < 7; i++) {
      const dx = Math.random() * S, dy = S * (0.55 + Math.random() * 0.4), dr = 10 + Math.random() * 26;
      x.fillStyle = `rgba(92,74,54,${0.3 + Math.random() * 0.25})`;
      x.beginPath(); x.ellipse(dx, dy, dr, dr * 0.72, Math.random(), 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgba(40,30,20,0.35)';
      x.beginPath(); x.ellipse(dx, dy, dr * 0.55, dr * 0.4, Math.random(), 0, Math.PI * 2); x.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 16;
    return t;
  }

  // Roof-tile palettes so Cologne's roofs vary (terracotta / weathered brown / slate grey).
  _roofPalettes() {
    return [
      { grout: '#5a2610', body: '#bd5e32', crown: '#db8452', shade: '#873a1d', name: 'terracotta' },
      { grout: '#3c2817', body: '#8a5a38', crown: '#aa784e', shade: '#5a3820', name: 'brown' },
      { grout: '#262a30', body: '#586068', crown: '#7e8893', shade: '#3a4048', name: 'slate' },
    ];
  }

  // 1024px roof tiles: many staggered rounded pantiles with a left→right crown gradient, per-tile
  // value jitter, overlap drop-shadow between courses, occasional missing/cracked tiles (ruin), and
  // faint moss streaks. `pal` picks the colourway. Fine enough to read as a tiled roof, not bricks.
  _roofTileTex(pal) {
    const S = 1024;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const x = c.getContext('2d');
    x.fillStyle = pal.grout; x.fillRect(0, 0, S, S);
    const rowH = 40, tileW = 32;
    for (let ry = 0, r = 0; ry < S; ry += rowH, r++) {
      const off = (r % 2) * (tileW / 2);
      for (let tx = -tileW; tx < S; tx += tileW) {
        const tileX = tx + off;
        if (Math.random() < 0.045) continue; // missing tile → dark grout shows (ruined roof)
        const g = x.createLinearGradient(tileX, 0, tileX + tileW, 0);
        g.addColorStop(0, pal.shade);
        g.addColorStop(0.2, pal.body);
        g.addColorStop(0.5, pal.crown);
        g.addColorStop(0.8, pal.body);
        g.addColorStop(1, pal.shade);
        x.fillStyle = g;
        x.fillRect(tileX, ry, tileW - 2, rowH - 2);
        // per-tile value jitter (sun-faded variation)
        const j = (Math.random() - 0.5) * 0.14;
        x.fillStyle = j > 0 ? `rgba(255,240,220,${j})` : `rgba(20,10,0,${-j})`;
        x.fillRect(tileX, ry, tileW - 2, rowH - 2);
        // rounded top highlight + overlap drop-shadow at the bottom lip
        x.fillStyle = 'rgba(255,245,230,0.18)'; x.fillRect(tileX + 2, ry + 2, tileW - 6, 3);
        x.fillStyle = 'rgba(0,0,0,0.28)'; x.fillRect(tileX, ry + rowH - 5, tileW - 2, 4);
      }
      x.fillStyle = pal.grout; x.fillRect(0, ry + rowH - 2, S, 2); // course groove
    }
    // moss / weathering streaks down the slope
    for (let i = 0; i < 70; i++) {
      const sx = Math.random() * S, h = S * (0.15 + Math.random() * 0.5);
      x.fillStyle = `rgba(58,70,40,${0.03 + Math.random() * 0.05})`;
      x.fillRect(sx, Math.random() * S * 0.4, 2 + Math.random() * 5, h);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 16;
    return t;
  }

  // 256px grey cobblestone/pavement: irregular rounded setts with dark joints, per-sett highlight +
  // shade for roundness, worn wheel-rut lines, and a drain/manhole detail — so the avenue reads as a
  // real paved European street, sharp at high res (anisotropy 16).
  _cobbleTex() {
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const x = c.getContext('2d');
    x.fillStyle = '#64656a'; x.fillRect(0, 0, S, S); // dark joint base
    const s = 15;
    for (let gy = 0, r = 0; gy < S; gy += s, r++) {
      const off = (r % 2) * (s / 2);
      for (let gx = -s; gx < S; gx += s) {
        const cx = gx + off + s / 2 + (Math.random() - 0.5) * 2.5;
        const cy = gy + s / 2 + (Math.random() - 0.5) * 2.5;
        const rad = s * 0.44 + Math.random() * 1.6;
        const g = 0.6 + Math.random() * 0.3; // per-sett grey value
        const col = Math.round(150 * g);
        const rg = x.createRadialGradient(cx - rad * 0.3, cy - rad * 0.3, 1, cx, cy, rad);
        rg.addColorStop(0, `rgb(${col + 18},${col + 20},${col + 24})`); // lit crown
        rg.addColorStop(1, `rgb(${col - 14},${col - 12},${col - 8})`);  // shaded edge
        x.fillStyle = rg;
        x.beginPath(); x.ellipse(cx, cy, rad, rad * 0.88, Math.random() * 0.5, 0, Math.PI * 2); x.fill();
      }
    }
    // Worn wheel-rut wear lines (two faint darker bands).
    x.fillStyle = 'rgba(30,30,34,0.16)';
    x.fillRect(S * 0.3, 0, 10, S); x.fillRect(S * 0.62, 0, 10, S);
    // Drain / manhole detail.
    x.fillStyle = '#3c3e42'; x.beginPath(); x.arc(S * 0.5, S * 0.42, 11, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(20,20,24,0.8)'; x.lineWidth = 1.5;
    for (let i = -8; i <= 8; i += 4) { x.beginPath(); x.moveTo(S * 0.5 + i, S * 0.42 - 9); x.lineTo(S * 0.5 + i, S * 0.42 + 9); x.stroke(); }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 16;
    return t;
  }

  // Mild ground ring telegraphing a static gun's threat range.
  _buildRangeRing(x, z, radius) {
    const geo = new THREE.RingGeometry(Math.max(0.5, radius - 0.7), radius, 56);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xd8472f,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(geo, mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.06, z);
    this.group.add(ring);
  }

  // =========================================================================
  // RAM-SMASHABLE WWII FORTIFICATION PROPS (crushed by KV-2 hull OR 152mm HE!)
  // =========================================================================

  // Flat dark contact-shadow decal under a tank trap so its silhouette reads against the ground
  // (item 4). Child of the trap group (already at ground height); depthWrite off + polygonOffset so
  // it never z-fights the ground or the road/pavement textures. Purely cosmetic.
  _addTrapBaseDecal(group, r) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x0a0806, transparent: true, opacity: 0.4, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const decal = new THREE.Mesh(new THREE.CircleGeometry(r, 20), mat);
    decal.rotation.x = -Math.PI / 2;
    decal.position.y = 0.025;
    decal.renderOrder = 1;
    group.add(decal);
  }

  // `cosmetic` sandbags (used by the friendly defend-phase props) are drawn but NOT registered as a
  // solid/destructible barrier, so they can't trap the player or the AI mid-fight.
  _spawnSandbagWall(x, z, rotY, cosmetic = false) {
    const g = new THREE.Group();
    g.position.set(x, this.getGroundHeight(x, z), z);
    g.rotation.y = rotY;

    const bagMat = makeStyledMaterial(0xa89268, { roughness: 0.94 });
    const bagAlt = makeStyledMaterial(0x917c56, { roughness: 0.95 });
    const woodMat = makeStyledMaterial(0x5c3e23, { roughness: 0.92 });

    // Bottom course of 3 plump burlap sandbags
    for (let i = -1; i <= 1; i++) {
      const bag = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.32, 0.72, 5, 8),
        i === 0 ? bagAlt : bagMat
      );
      bag.rotation.z = Math.PI / 2;
      bag.position.set(i * 1.05, 0.28, 0);
      bag.scale.set(1, 0.82, 1.08);
      bag.castShadow = true;
      bag.receiveShadow = true;
      g.add(bag);
    }
    // Staggered top course of 2 sandbags
    for (const bx of [-0.52, 0.52]) {
      const topBag = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.68, 5, 8), bagAlt);
      topBag.rotation.z = Math.PI / 2;
      topBag.position.set(bx, 0.72, 0.02);
      topBag.scale.set(1, 0.82, 1.05);
      topBag.castShadow = true;
      topBag.receiveShadow = true;
      g.add(topBag);
    }
    // Flanking timber revetment pickets
    for (const px of [-1.55, 1.55]) {
      const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 1.05, 6), woodMat);
      stake.position.set(px, 0.52, 0);
      stake.castShadow = true;
      g.add(stake);
    }

    this.group.add(g);
    if (cosmetic) return;
    this.barriers.push({
      kind: 'sandbag',
      mesh: g,
      x,
      z,
      radius: 1.55,
      debrisColor: 0xa89268,
      isMetal: false,
      alive: true,
    });
  }

  _spawnTimberBarricade(x, z, rotY) {
    const g = new THREE.Group();
    g.position.set(x, this.getGroundHeight(x, z), z);
    g.rotation.y = rotY;

    const logMat = makeStyledMaterial(0x8a5f34, { roughness: 0.9 }); // lifted a touch for contrast
    const darkWood = makeStyledMaterial(0x4d331c, { roughness: 0.94 });
    const stripeMat = makeStyledMaterial(0xe24a3a, { roughness: 0.72 });

    // Dark ground-shadow decal so the barricade reads against the ground (item 4).
    this._addTrapBaseDecal(g, 1.7);

    // Heavy crossed timber A-frames
    for (const sx of [-1.1, 1.1]) {
      for (const tilt of [-0.42, 0.42]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.45, 0.22), darkWood);
        leg.position.set(sx, 0.62, tilt * 0.48);
        leg.rotation.x = tilt;
        leg.castShadow = true;
        g.add(leg);
      }
    }
    // Twin thick horizontal timber barrier logs + red-painted warning stripe
    for (const ly of [0.46, 0.98]) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 3.1, 8), logMat);
      log.rotation.z = Math.PI / 2;
      log.position.set(0, ly, 0);
      log.castShadow = true;
      log.receiveShadow = true;
      g.add(log);
    }
    const warn = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.24, 0.39), stripeMat);
    warn.position.set(0, 0.98, 0);
    g.add(warn);

    this.group.add(g);
    this.barriers.push({
      kind: 'timber',
      mesh: g,
      x,
      z,
      radius: 1.5,
      debrisColor: 0x7c532e,
      isMetal: false,
      alive: true,
    });
  }

  _spawnCzechHedgehog(x, z, rotY) {
    const g = new THREE.Group();
    g.position.set(x, this.getGroundHeight(x, z), z);
    g.rotation.y = rotY;

    // Brighter blued steel (was a near-ground-dark 0x3a3f44) + warmer rust so the hedgehog reads at
    // a glance against both the stock grey and the cine mud ground (item 4).
    const steelMat = makeStyledMaterial(0x949ea6, { roughness: 0.4, metalness: 0.74 });
    const rustMat = makeStyledMaterial(0xa06c42, { roughness: 0.76, metalness: 0.38 });

    // Dark ground-shadow decal anchors the silhouette (stops it blending into the ground).
    this._addTrapBaseDecal(g, 1.3);

    // Iconic 3 orthogonal riveted steel I-beam girders meeting at center (y = 0.72)
    const dirs = [
      [Math.PI / 4, 0, Math.PI / 4],
      [-Math.PI / 4, 0, Math.PI / 4],
      [0, Math.PI / 4, -Math.PI / 4],
    ];
    for (let i = 0; i < 3; i++) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.19, 2.05, 0.19), i === 0 ? rustMat : steelMat);
      beam.position.y = 0.74;
      beam.rotation.set(dirs[i][0], dirs[i][1], dirs[i][2]);
      beam.castShadow = true;
      beam.receiveShadow = true;
      g.add(beam);
    }
    const gusset = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), steelMat);
    gusset.position.y = 0.74;
    g.add(gusset);

    this.group.add(g);
    this.barriers.push({
      kind: 'hedgehog',
      mesh: g,
      x,
      z,
      radius: 1.25,
      debrisColor: 0x4b5258,
      isMetal: true,
      alive: true,
    });
  }

  _buildCreekAndBridges(cfg) {
    const full = cfg.mapHalfSize * 2 + 40;
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x3b86a8,
      roughness: 0.25,
      metalness: 0.15,
    });
    const bankMat = new THREE.MeshStandardMaterial({
      color: 0x6f5838,
      roughness: 0.95,
    });

    const bank = new THREE.Mesh(new THREE.PlaneGeometry(full, 10.6), bankMat);
    bank.rotation.x = -Math.PI / 2;
    bank.position.set(0, 0.015, cfg.creekZ);
    bank.receiveShadow = true;
    this.group.add(bank);

    const water = new THREE.Mesh(new THREE.PlaneGeometry(full, 7.6), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, 0.035, cfg.creekZ);
    water.receiveShadow = true;
    this.group.add(water);

    // Sturdy wooden plank bridges wide enough for a KV-2!
    const plankMat = makeStyledMaterial(0x7c532e, { roughness: 0.88 });
    const railMat = makeStyledMaterial(0x5b3c1f, { roughness: 0.9 });
    for (const bx of cfg.bridgesX) {
      const bridge = new THREE.Group();
      bridge.position.set(bx, 0, cfg.creekZ);

      for (let p = -5; p <= 5; p++) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.22, 0.85), plankMat);
        plank.position.set(0, 0.14, p * 0.92);
        plank.receiveShadow = true;
        plank.castShadow = true;
        bridge.add(plank);
      }

      for (const side of [-4.1, 4.1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.75, 10.4), railMat);
        rail.position.set(side, 0.55, 0);
        rail.castShadow = true;
        bridge.add(rail);
      }
      this.group.add(bridge);
    }
  }

  _buildPerimeter(cfg, rand) {
    const half = cfg.mapHalfSize + 2.5;
    const step = 4.6;
    const isEntryGap = (x, z) => {
      for (const ep of cfg.entryPoints) {
        if (Math.hypot(x - ep.x, z - ep.z) < 7.8) return true;
      }
      return false;
    };
    for (let x = -half; x <= half; x += step) {
      if (!isEntryGap(x, -half)) this._spawnBorderTree(x + (rand() - 0.5) * 1.4, -half, cfg, rand);
      if (!isEntryGap(x, half)) this._spawnBorderTree(x + (rand() - 0.5) * 1.4, half, cfg, rand);
    }
    for (let z = -half + step; z < half; z += step) {
      if (!isEntryGap(-half, z)) this._spawnBorderTree(-half, z + (rand() - 0.5) * 1.4, cfg, rand);
      if (!isEntryGap(half, z)) this._spawnBorderTree(half, z + (rand() - 0.5) * 1.4, cfg, rand);
    }
  }

  _spawnBorderTree(x, z, cfg, rand) {
    const tree = this._buildTreeMesh(cfg, 1.15 + rand() * 0.5, rand);
    tree.position.set(x, 0, z);
    tree.rotation.y = rand() * Math.PI * 2;
    this.group.add(tree);
  }

  _buildTreeMesh(cfg, scale, rand) {
    const g = new THREE.Group();
    const trunkMat = makeStyledMaterial(cfg.trunkColor, { roughness: 0.92 });
    const leafHex = cfg.foliageColors[Math.floor(rand() * cfg.foliageColors.length)];
    const leafMat = makeStyledMaterial(leafHex, { roughness: 0.85, flatShading: true });

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * scale, 0.34 * scale, 1.8 * scale, 7), trunkMat);
    trunk.position.y = 0.9 * scale;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    g.add(trunk);

    if (cfg.treeType === 'birch') {
      const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.55 * scale, 0), leafMat);
      c1.position.set(0, 2.7 * scale, 0);
      c1.castShadow = true;
      g.add(c1);

      const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1 * scale, 0), leafMat);
      c2.position.set(0.65 * scale, 3.35 * scale, 0.35 * scale);
      c2.castShadow = true;
      g.add(c2);
    } else {
      for (let tier = 0; tier < 3; tier++) {
        const r = (1.65 - tier * 0.38) * scale;
        const h = (1.85 - tier * 0.18) * scale;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), leafMat);
        cone.position.y = (1.9 + tier * 1.1) * scale;
        cone.rotation.y = tier * 0.5;
        cone.castShadow = true;
        cone.receiveShadow = true;
        g.add(cone);

        if (cfg.treeType === 'snow_pine') {
          const snowMat = makeStyledMaterial(0xf0f7fc, { roughness: 0.88, flatShading: true });
          const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.72, h * 0.45, 7), snowMat);
          cap.position.y = (1.9 + tier * 1.1 + h * 0.28) * scale;
          cap.rotation.y = tier * 0.5;
          g.add(cap);
        }
      }
    }
    return g;
  }

  _spawnTree(x, z, cfg, rand) {
    const scale = 0.82 + rand() * 0.55;
    const pivot = new THREE.Group();
    pivot.position.set(x, 0, z);
    pivot.rotation.y = rand() * Math.PI * 2;

    const mesh = this._buildTreeMesh(cfg, scale, rand);
    pivot.add(mesh);
    this.group.add(pivot);

    this.trees.push({
      pivot,
      mesh,
      x,
      z,
      radius: 0.95 * scale,
      scale,
      alive: true,
      falling: false,
      fallAxis: new THREE.Vector3(1, 0, 0),
      fallAngle: 0,
      sinkTimer: 0,
      leafColor: cfg.foliageColors[Math.floor(rand() * cfg.foliageColors.length)],
    });
  }

  _spawnRock(x, z, radius, cfg, rand) {
    const mat = makeStyledMaterial(cfg.rockColor, { roughness: 0.88, flatShading: true });
    const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(radius, 0), mat);
    mesh.scale.set(1.15, 0.72, 1.0);
    mesh.position.set(x, radius * 0.45, z);
    mesh.rotation.set(rand() * 0.4, rand() * Math.PI, rand() * 0.4);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);

    const crackMat = makeStyledMaterial(0x232524, { roughness: 0.95 });
    const crack = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.55, 0.14, 0.22), crackMat);
    crack.position.set(0, radius * 0.55, 0);
    crack.rotation.y = rand() * Math.PI;
    crack.visible = false;
    mesh.add(crack);

    this.rocks.push({
      mesh,
      mat,
      crack,
      x,
      z,
      radius: radius * 0.95,
      origRadius: radius,
      hp: 165,
      maxHp: 165,
      alive: true,
      hitFlash: 0,
    });
  }

  damageRock(rock, amount, onStoneDebris) {
    if (!rock.alive) return false;
    rock.hp -= amount;
    rock.hitFlash = 0.22;

    if (rock.hp <= 0) {
      rock.alive = false;
      this.group.remove(rock.mesh);
      const rubbleMat = makeStyledMaterial(this.stage.rockColor, { roughness: 0.94, flatShading: true });
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + Math.random() * 0.6;
        const dist = 0.35 + Math.random() * rock.origRadius * 0.7;
        const chip = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 + Math.random() * 0.24, 0), rubbleMat);
        chip.scale.set(1.2, 0.38, 1.0);
        chip.position.set(rock.x + Math.cos(a) * dist, 0.12, rock.z + Math.sin(a) * dist);
        chip.rotation.y = Math.random() * Math.PI;
        this.group.add(chip);
      }
      if (onStoneDebris) onStoneDebris(rock.x, rock.z, this.stage.rockColor, true);
      return true;
    }

    if (rock.hp < rock.maxHp * 0.72) {
      rock.crack.visible = true;
      rock.mesh.scale.set(1.02, 0.6, 0.9);
      rock.mesh.position.y = rock.origRadius * 0.38;
      // Keep the darkened crack tint consistent with the (possibly graded) rock material.
      rock.mat.color.copy(gradeArtColor(this.stage.rockColor)).multiplyScalar(0.82);
    }
    if (onStoneDebris) onStoneDebris(rock.x, rock.z, this.stage.rockColor, false);
    return false;
  }

  _spawnFence(x, z, rotY, cfg) {
    const wood = makeStyledMaterial(0x8a613a, { roughness: 0.9 });
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;

    for (const px of [-1.2, 0, 1.2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.05, 0.22), wood);
      post.position.set(px, 0.52, 0);
      post.castShadow = true;
      g.add(post);
    }
    for (const py of [0.36, 0.76]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.16, 0.14), wood);
      rail.position.set(0, py, 0);
      rail.castShadow = true;
      g.add(rail);
    }
    this.group.add(g);

    this.fences.push({ mesh: g, x, z, radius: 1.35, alive: true });
  }

  _createOutpost(opCfg, index, stageCfg) {
    const g = new THREE.Group();
    g.position.set(opCfg.x, 0, opCfg.z);
    // A fortified "big" objective outpost (e.g. Cologne's single plaza stronghold) scales the whole
    // garrison visual up, widens its footprint radius, and multiplies its HP.
    const scale = opCfg.scale || 1;
    const hpMul = opCfg.hpMul || 1;
    if (scale !== 1) g.scale.setScalar(scale);

    const wood = makeStyledMaterial(stageCfg.isStarFort ? 0x626668 : 0x7c5733, { roughness: 0.88 });
    const tentMat = makeStyledMaterial(
      stageCfg.isStarFort ? 0x454a4d : stageCfg.hasSnow ? 0x627a8a : 0x6f5a38,
      { roughness: 0.85 }
    );
    const flagMat = makeStyledMaterial(0xd94336, { roughness: 0.65 });
    const bagMat = makeStyledMaterial(0xa89268, { roughness: 0.94 });

    const base = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, 3.4), wood);
    base.position.y = 1.1;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.9, 1.5, 4), tentMat);
    roof.position.y = 2.95;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    g.add(roof);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.3, 6), wood);
    pole.position.set(0, 4.4, 0);
    g.add(pole);

    const flag = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.72, 0.08), flagMat);
    flag.position.set(0.7, 5.1, 0);
    g.add(flag);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const bag = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 0.9, 5, 8), bagMat);
      bag.rotation.z = Math.PI / 2;
      bag.rotation.y = -a;
      bag.position.set(Math.cos(a) * 2.8, 0.35, Math.sin(a) * 2.8);
      bag.castShadow = true;
      g.add(bag);
    }

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffc857,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.6, 4.05, 28), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    g.add(ring);

    this.group.add(g);

    return {
      id: index,
      groupId: opCfg.groupId || `op_${index}`,
      groupLabel: opCfg.groupLabel || 'OUTPOST GARRISON',
      alertRadius: opCfg.alertRadius || 28,
      mesh: g,
      flag,
      ring,
      x: opCfg.x,
      z: opCfg.z,
      radius: opCfg.radius || 2.7 * scale,
      hp: Math.round((150 + stageCfg.id * 45) * hpMul),
      maxHp: Math.round((150 + stageCfg.id * 45) * hpMul),
      alive: true,
      triggered: false,
      hitFlash: 0,
      baseMesh: base,
    };
  }

  _buildSnowParticles(half) {
    const count = 420;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() * 2 - 1) * half;
      positions[i * 3 + 1] = Math.random() * 28;
      positions[i * 3 + 2] = (Math.random() * 2 - 1) * half;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.34,
      transparent: true,
      opacity: 0.8,
    });
    this.snowSystem = new THREE.Points(geo, mat);
    this.group.add(this.snowSystem);
  }

  // =========================================================================
  // HISTORIC BATTLE TERRAIN LANDMARKS (PROKHOROVKA & FUTURE BATTLES)
  // =========================================================================

  _buildRiverBarrier(cfg) {
    const rb = cfg.riverBarrier;
    const half = cfg.mapHalfSize + 18;
    const segs = 44;
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x3f7b92,
      roughness: 0.24,
      metalness: 0.32,
    });
    const bankMat = makeStyledMaterial(0x6b5c3c, { roughness: 0.96 });
    const reedMat = makeStyledMaterial(0x526b32, { roughness: 0.9, flatShading: true });

    for (let i = 0; i < segs; i++) {
      const x0 = -half + (i / segs) * (half * 2);
      const x1 = -half + ((i + 1) / segs) * (half * 2);
      const z0 = rb.baseZ + Math.sin(x0 * rb.freq) * rb.amp;
      const z1 = rb.baseZ + Math.sin(x1 * rb.freq) * rb.amp;
      const mx = (x0 + x1) * 0.5;
      const mz = (z0 + z1) * 0.5;
      const len = Math.hypot(x1 - x0, z1 - z0) + 0.6;
      const ang = Math.atan2(z1 - z0, x1 - x0);

      const bank = new THREE.Mesh(new THREE.PlaneGeometry(len, rb.width + 5.2), bankMat);
      bank.rotation.x = -Math.PI / 2;
      bank.rotation.z = -ang;
      bank.position.set(mx, 0.025, mz);
      bank.receiveShadow = true;
      this.group.add(bank);

      const water = new THREE.Mesh(new THREE.PlaneGeometry(len, rb.width), waterMat);
      water.rotation.x = -Math.PI / 2;
      water.rotation.z = -ang;
      water.position.set(mx, 0.045, mz);
      this.group.add(water);

      if (i % 2 === 0) {
        const reed = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.35, 5), reedMat);
        reed.position.set(mx, 0.62, mz + rb.width * 0.5 + 1.3);
        this.group.add(reed);
      }
    }
  }

  _buildHillContours(cfg) {
    const postMat = makeStyledMaterial(0x6e5034, { roughness: 0.9 });
    const flagMat = makeStyledMaterial(0xd99b38, { roughness: 0.65 });
    let outerContour = null;
    let maxHeight = 0;
    for (const h of cfg.hillContours) {
      const mat = makeStyledMaterial(h.color, { roughness: 0.95 });
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.08, h.height, 28), mat);
      disc.scale.set(h.rx, 1, h.rz);
      disc.position.set(h.x, h.height * 0.5 - 0.14, h.z);
      disc.receiveShadow = true;
      this.group.add(disc);

      if (!outerContour || h.rx * h.rz > outerContour.rx * outerContour.rz) {
        outerContour = h;
      }
      if (h.height > maxHeight) maxHeight = h.height;

      if (h.hasMarker) {
        for (let k = 0; k < 3; k++) {
          const a = (k * Math.PI * 2) / 3;
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.2, 6), postMat);
          leg.position.set(h.x + Math.cos(a) * 0.55, 1.45, h.z + Math.sin(a) * 0.55);
          leg.rotation.z = Math.cos(a) * 0.24;
          leg.rotation.x = -Math.sin(a) * 0.24;
          leg.castShadow = true;
          this.group.add(leg);
        }
        const topSign = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.55, 0.14), flagMat);
        topSign.position.set(h.x, 2.95, h.z);
        this.group.add(topSign);
      }
    }

    if (outerContour && maxHeight > 0) {
      this.hillDomes.push({
        x: outerContour.x,
        z: outerContour.z,
        rx: outerContour.rx + 2.5,
        rz: outerContour.rz + 2.0,
        peakH: maxHeight,
      });
    }
  }

  _buildRailwayEmbankment(cfg) {
    const rail = cfg.railwayEmbankment;
    const [x1, z1] = rail.start;
    const [x2, z2] = rail.end;
    const dx = x2 - x1;
    const dz = z2 - z1;
    const totalLen = Math.hypot(dx, dz);
    const ux = dx / totalLen;
    const uz = dz / totalLen;
    const yaw = Math.atan2(dx, dz);

    const bermMat = makeStyledMaterial(0x6b5c43, { roughness: 0.96 });
    const ballastMat = makeStyledMaterial(0x7c766b, { roughness: 0.94 });
    const tieMat = makeStyledMaterial(0x473321, { roughness: 0.92 });
    const steelMat = makeStyledMaterial(0x565c62, { roughness: 0.42, metalness: 0.65 });
    const postMat = makeStyledMaterial(0xdcd6c4, { roughness: 0.7 });

    const crossings = [...(rail.crossings || [])].sort((a, b) => a.t - b.t);
    this.railwayZone = {
      x1,
      z1,
      ux,
      uz,
      nx: -uz,
      nz: ux,
      totalLen,
      halfWidth: rail.width * 0.5 + 2.3,
      crossings: crossings.map((c) => ({
        centerD: c.t * totalLen,
        halfGap: c.halfGap,
      })),
    };

    const intervals = [];
    let curD = 0;
    for (const c of crossings) {
      const cCenter = c.t * totalLen;
      const gStart = Math.max(0, cCenter - c.halfGap);
      const gEnd = Math.min(totalLen, cCenter + c.halfGap);
      if (gStart > curD + 1.5) intervals.push([curD, gStart, true]);
      intervals.push([gStart, gEnd, false]);
      curD = gEnd;
    }
    if (curD < totalLen - 1.5) intervals.push([curD, totalLen, true]);

    for (const [d0, d1, isBerm] of intervals) {
      const segLen = d1 - d0;
      const midD = (d0 + d1) * 0.5;
      const mx = x1 + ux * midD;
      const mz = z1 + uz * midD;

      if (isBerm) {
        // Traversable sloped gravel railway embankment (speed bump, NOT a solid wall!)
        const shoulder = new THREE.Mesh(
          new THREE.BoxGeometry(rail.width + 3.4, 0.28, segLen),
          bermMat
        );
        shoulder.position.set(mx, 0.12, mz);
        shoulder.rotation.y = yaw;
        shoulder.receiveShadow = true;
        this.group.add(shoulder);

        const berm = new THREE.Mesh(
          new THREE.BoxGeometry(rail.width + 1.2, 0.54, segLen),
          bermMat
        );
        berm.position.set(mx, 0.27, mz);
        berm.rotation.y = yaw;
        berm.castShadow = true;
        berm.receiveShadow = true;
        this.group.add(berm);

        const ballast = new THREE.Mesh(
          new THREE.BoxGeometry(rail.width - 0.5, 0.12, segLen),
          ballastMat
        );
        ballast.position.set(mx, 0.56, mz);
        ballast.rotation.y = yaw;
        ballast.receiveShadow = true;
        this.group.add(ballast);
      } else {
        const planks = new THREE.Mesh(new THREE.BoxGeometry(rail.width + 0.6, 0.06, segLen), tieMat);
        planks.position.set(mx, 0.04, mz);
        planks.rotation.y = yaw;
        planks.receiveShadow = true;
        this.group.add(planks);

        const nx = -uz;
        const nz = ux;
        for (const side of [-1, 1]) {
          for (const endD of [d0 + 0.5, d1 - 0.5]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 1.5, 6), postMat);
            post.position.set(x1 + ux * endD + nx * side * (rail.width * 0.7), 0.75, z1 + uz * endD + nz * side * (rail.width * 0.7));
            post.castShadow = true;
            this.group.add(post);
          }
        }
      }

      const railY = isBerm ? 0.64 : 0.09;
      const tieStep = 1.65;
      const tieCount = Math.max(1, Math.floor(segLen / tieStep));
      for (let t = 0; t < tieCount; t++) {
        const td = d0 + (t + 0.5) * (segLen / tieCount);
        const tie = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.06, 0.24), tieMat);
        tie.position.set(x1 + ux * td, railY - 0.02, z1 + uz * td);
        tie.rotation.y = yaw;
        this.group.add(tie);
      }
      const nx = -uz;
      const nz = ux;
      for (const rSide of [-0.68, 0.68]) {
        const steelRail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, segLen), steelMat);
        steelRail.position.set(mx + nx * rSide, railY + 0.03, mz + nz * rSide);
        steelRail.rotation.y = yaw;
        this.group.add(steelRail);
      }
    }
  }

  /**
   * Builds the terrain ground mesh. When the stage includes axis-aligned Anti-Tank Ditches,
   * splits the ground plane cleanly around each ditch slot with seamless world-space UVs so
   * the 3D trapezoidal trench physically drops below y = 0 with zero Z-fighting!
   */
  _buildGroundMesh(cfg, groundSpan, groundMat) {
    const ext = groundSpan * 0.5;
    const makePanel = (xMin, xMax, zMin, zMax) => {
      const w = xMax - xMin;
      const h = zMax - zMin;
      if (w <= 0.01 || h <= 0.01) return;
      const geo = new THREE.PlaneGeometry(w, h);
      const pos = geo.attributes.position;
      const uv = geo.attributes.uv;
      const cx = (xMin + xMax) * 0.5;
      const cz = (zMin + zMax) * 0.5;
      for (let i = 0; i < pos.count; i++) {
        // After rotation.x = -PI/2: local +X -> world +X, local +Y -> world -Z
        const wx = cx + pos.getX(i);
        const wz = cz - pos.getY(i);
        uv.setXY(i, (wx + ext) / groundSpan, 1 - (wz + ext) / groundSpan);
      }
      uv.needsUpdate = true;
      const mesh = new THREE.Mesh(geo, groundMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(cx, 0, cz);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    };

    const ditches = cfg.atDitches;
    const allVerticalSameX =
      ditches &&
      ditches.length > 0 &&
      ditches.every((d) => Math.abs(d.start[0] - d.end[0]) < 0.05 && Math.abs(d.start[0] - ditches[0].start[0]) < 0.05);

    if (!allVerticalSameX) {
      makePanel(-ext, ext, -ext, ext);
      return;
    }

    const ditchX = ditches[0].start[0];
    const halfSlot = 2.55;
    const slotMinX = ditchX - halfSlot;
    const slotMaxX = ditchX + halfSlot;

    // West and East full-height ground slabs flanking the ditch line
    makePanel(-ext, slotMinX, -ext, ext);
    makePanel(slotMaxX, ext, -ext, ext);

    // Fill the solid ground bridges between / outside the ditch segments along [slotMinX, slotMaxX]
    const intervals = ditches
      .map((d) => [Math.min(d.start[1], d.end[1]), Math.max(d.start[1], d.end[1])])
      .sort((a, b) => a[0] - b[0]);

    let cursorZ = -ext;
    for (const [z0, z1] of intervals) {
      if (z0 > cursorZ + 0.05) {
        makePanel(slotMinX, slotMaxX, cursorZ, z0);
      }
      cursorZ = Math.max(cursorZ, z1);
    }
    if (ext > cursorZ + 0.05) {
      makePanel(slotMinX, slotMaxX, cursorZ, ext);
    }
  }

  _buildAtDitches(cfg) {
    this.atDitchCells = [];
    this.ditchBreachesZ = cfg.atDitchNav ? [...cfg.atDitchNav.breachesZ] : [];

    // Shared WWII Kursk earth & field-engineering materials
    const turfCutMat = makeStyledMaterial(0x635235, { roughness: 0.96 });
    const clayWallMat = makeStyledMaterial(0x3f2e1d, { roughness: 0.97 });
    const pitFloorMat = makeStyledMaterial(0x1f1710, { roughness: 0.98 });
    const mudPuddleMat = makeStyledMaterial(0x282b22, { roughness: 0.44, metalness: 0.08 });
    const bermMat = makeStyledMaterial(0x75613e, { roughness: 0.95 });
    const bermDarkMat = makeStyledMaterial(0x5b4a2f, { roughness: 0.96 });
    const cheekMat = makeStyledMaterial(0x463422, { roughness: 0.97 });
    cheekMat.side = THREE.DoubleSide;
    const timberMat = makeStyledMaterial(0x5a432b, { roughness: 0.92 });
    const rubbleMat = makeStyledMaterial(0x5e4a30, { roughness: 0.96 });
    const scorchMat = makeStyledMaterial(0x2d241b, { roughness: 0.98 });
    const mudTrackMat = makeStyledMaterial(0x3a2c1c, { roughness: 0.88 });

    // Helper: create a sloped quad face from 4 local-space points [a, b, c, d] (CCW outward)
    const makeQuad = (a, b, c, d, mat, castShadow = false) => {
      const geo = new THREE.BufferGeometry();
      const verts = new Float32Array([
        ...a, ...b, ...c,
        ...a, ...c, ...d,
      ]);
      geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat);
      m.receiveShadow = true;
      m.castShadow = castShadow;
      return m;
    };

    // Helper: build a trapezoidal prism (e.g., excavated spoil berm or sloped rubble causeway)
    const makePrism = (botW, topW, h, len, mat, castShadow = true) => {
      const shape = new THREE.Shape();
      shape.moveTo(-botW * 0.5, 0);
      shape.lineTo(botW * 0.5, 0);
      shape.lineTo(topW * 0.5, h);
      shape.lineTo(-topW * 0.5, h);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false });
      geo.translate(0, 0, -len * 0.5);
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = castShadow;
      m.receiveShadow = true;
      return m;
    };

    const outerHalf = 2.58; // Matches ground slot half-width (2.55) with 0.03 overlap
    const midHalf = 2.02;
    const floorHalf = 0.85;
    const midY = -0.48;
    const pitY = -1.75;

    let cellIdCounter = 0;

    for (const d of cfg.atDitches) {
      const [x1, z1] = d.start;
      const [x2, z2] = d.end;
      const dx = x2 - x1;
      const dz = z2 - z1;
      const totalLen = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);
      const ux = dx / (totalLen || 1);
      const uz = dz / (totalLen || 1);

      // Subdivide into ~9.8-10.5u modular collapsible cells (wide enough for KV-2 to cross cleanly!)
      const cellCount = Math.max(1, Math.round(totalLen / 10.0));
      const cellLen = totalLen / cellCount;
      const halfL = cellLen * 0.5;

      for (let i = 0; i < cellCount; i++) {
        const t0 = i / cellCount;
        const t1 = (i + 1) / cellCount;
        const tc = (t0 + t1) * 0.5;
        const cx = x1 + dx * tc;
        const cz = z1 + dz * tc;

        const root = new THREE.Group();
        root.position.set(cx, 0, cz);
        root.rotation.y = yaw;

        // Deterministic per-cell pseudo-random variation
        const seedBase = (cellIdCounter + 1) * 17.31;
        const sRand = (k) => {
          const s = Math.sin(seedBase + k * 43.17) * 43758.5453;
          return s - Math.floor(s);
        };

        // ============================================================
        // 1. INTACT DUG-IN TRAPEZOIDAL TRENCH LAYER
        // ============================================================
        const intactGroup = new THREE.Group();
        const padL = halfL + 0.04; // Tiny overlap eliminates hairline cracks between cells

        // Deep shadowed pit floor
        const floorMesh = makeQuad(
          [-floorHalf, pitY, -padL],
          [-floorHalf, pitY, padL],
          [floorHalf, pitY, padL],
          [floorHalf, pitY, -padL],
          pitFloorMat
        );
        intactGroup.add(floorMesh);

        // Occasional wet mud puddle on the trench floor
        if (sRand(1) > 0.35) {
          const puddle = new THREE.Mesh(
            new THREE.PlaneGeometry(1.1 + sRand(2) * 0.4, cellLen * (0.38 + sRand(3) * 0.25)),
            mudPuddleMat
          );
          puddle.rotation.x = -Math.PI / 2;
          puddle.position.set((sRand(4) - 0.5) * 0.25, pitY + 0.025, (sRand(5) - 0.5) * cellLen * 0.2);
          intactGroup.add(puddle);
        }

        // West (-X) sloped escarpment: upper turf cut + deep chernozem clay wall (normals face +X/+Y)
        intactGroup.add(
          makeQuad(
            [-outerHalf, 0.02, -padL],
            [-outerHalf, 0.02, padL],
            [-midHalf, midY, padL],
            [-midHalf, midY, -padL],
            turfCutMat
          )
        );
        intactGroup.add(
          makeQuad(
            [-midHalf, midY, -padL],
            [-midHalf, midY, padL],
            [-floorHalf, pitY, padL],
            [-floorHalf, pitY, -padL],
            clayWallMat
          )
        );

        // East (+X) sloped escarpment: upper turf cut + deep chernozem clay wall (normals face -X/+Y)
        intactGroup.add(
          makeQuad(
            [outerHalf, 0.02, padL],
            [outerHalf, 0.02, -padL],
            [midHalf, midY, -padL],
            [midHalf, midY, padL],
            turfCutMat
          )
        );
        intactGroup.add(
          makeQuad(
            [midHalf, midY, padL],
            [midHalf, midY, -padL],
            [floorHalf, pitY, -padL],
            [floorHalf, pitY, padL],
            clayWallMat
          )
        );

        // Sloped dirt end-caps on segment boundary cells (where trench meets road breach / map end)
        if (i === 0) {
          intactGroup.add(
            makeQuad(
              [outerHalf, 0.02, -halfL],
              [-outerHalf, 0.02, -halfL],
              [-floorHalf, pitY, -halfL + 0.9],
              [floorHalf, pitY, -halfL + 0.9],
              clayWallMat
            )
          );
        }
        if (i === cellCount - 1) {
          intactGroup.add(
            makeQuad(
              [-outerHalf, 0.02, halfL],
              [outerHalf, 0.02, halfL],
              [floorHalf, pitY, halfL - 0.9],
              [-floorHalf, pitY, halfL - 0.9],
              clayWallMat
            )
          );
        }

        // Excavated Earthen Spoil Berms flanking both rims (continuous organic piled-earth mounds!)
        const bermGroup = new THREE.Group();
        for (const side of [-1, 1]) {
          // Continuous low earthen base skirt running seamlessly along the full cell length
          const baseBerm = makePrism(2.15, 0.95, 0.34, cellLen + 0.12, bermMat, true);
          baseBerm.position.set(side * (outerHalf + 0.62), -0.02, 0);
          bermGroup.add(baseBerm);

          // Softly rounded overlapping dirt mounds & earth clods on top for natural excavated texture
          const moundGeo = new THREE.DodecahedronGeometry(0.68, 1);
          for (let m = 0; m < 4; m++) {
            const mz = -halfL + ((m + 0.5) / 4) * cellLen + (sRand(12 + m + side) - 0.5) * 0.65;
            const mound = new THREE.Mesh(moundGeo, m % 2 === 0 ? bermDarkMat : bermMat);
            mound.position.set(
              side * (outerHalf + 0.58 + (sRand(18 + m) - 0.5) * 0.28),
              0.14 + sRand(22 + m + (side > 0 ? 4 : 0)) * 0.14,
              mz
            );
            mound.scale.set(1.15 + sRand(25 + m) * 0.4, 0.36 + sRand(28 + m) * 0.24, 1.55 + sRand(30 + m) * 0.65);
            mound.rotation.y = (sRand(33 + m) - 0.5) * 0.4;
            mound.castShadow = true;
            mound.receiveShadow = true;
            bermGroup.add(mound);
          }
        }
        intactGroup.add(bermGroup);

        // Kursk Field-Engineering Timber Log Revetments bracing the steep inner walls!
        const revetGroup = new THREE.Group();
        const stakeCount = Math.max(3, Math.floor(cellLen / 2.4));
        const stakeGeo = new THREE.CylinderGeometry(0.085, 0.105, 1.75, 6);
        const railGeo = new THREE.CylinderGeometry(0.075, 0.085, cellLen * 0.92, 6);
        for (const side of [-1, 1]) {
          // Horizontal retaining log along mid-escarpment
          const rail = new THREE.Mesh(railGeo, timberMat);
          rail.rotation.x = Math.PI / 2;
          rail.position.set(side * 1.62, -0.78, 0);
          revetGroup.add(rail);

          for (let s = 0; s < stakeCount; s++) {
            const sz = -halfL + ((s + 0.5) / stakeCount) * cellLen;
            const stake = new THREE.Mesh(stakeGeo, timberMat);
            stake.position.set(side * 1.56, -0.82, sz);
            stake.rotation.z = side * -0.58; // Matches steep escarpment angle
            revetGroup.add(stake);
          }
        }
        intactGroup.add(revetGroup);

        // ============================================================
        // 2. CRATERED / HALF-COLLAPSED OVERLAY LAYER (50% HP TELEGRAPH)
        // ============================================================
        const crateredGroup = new THREE.Group();
        crateredGroup.visible = false;

        // Slumped dirt scree wedges cascading halfway down both slopes
        for (const side of [-1, 1]) {
          const scree = makePrism(2.1, 0.9, 1.05, cellLen * 0.72, rubbleMat, true);
          scree.position.set(side * 1.15, pitY + 0.05, (sRand(31 + side) - 0.5) * 1.2);
          scree.rotation.z = side * 0.22;
          crateredGroup.add(scree);
        }
        // Scorch blast patch & snapped splintered timbers jutting across the pit
        const scorchMid = new THREE.Mesh(new THREE.CircleGeometry(2.4, 12), scorchMat);
        scorchMid.rotation.x = -Math.PI / 2;
        scorchMid.position.set(0, pitY + 0.96, 0);
        crateredGroup.add(scorchMid);

        for (let l = 0; l < 5; l++) {
          const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.8 + sRand(40 + l) * 0.9, 6), timberMat);
          log.position.set((sRand(45 + l) - 0.5) * 2.6, -0.65 + sRand(50 + l) * 0.5, (sRand(55 + l) - 0.5) * cellLen * 0.55);
          log.rotation.set(0.4 + sRand(60 + l) * 1.4, sRand(65 + l) * Math.PI, 0.6 + sRand(70 + l) * 1.2);
          crateredGroup.add(log);
        }

        // ============================================================
        // 3. COLLAPSED / BREACHED MUDDY RUBBLE CAUSEWAY LAYER (CROSSABLE!)
        // ============================================================
        const collapsedGroup = new THREE.Group();
        collapsedGroup.visible = false;

        // Depressed earthen rubble ramp bridging [-2.75 .. +2.75] with smooth -0.34u central dip!
        const rampPts = [
          [-2.85, 0.03],
          [-1.65, -0.14],
          [-0.55, -0.32],
          [0.55, -0.32],
          [1.65, -0.14],
          [2.85, 0.03],
        ];
        for (let r = 0; r < rampPts.length - 1; r++) {
          const [rx0, ry0] = rampPts[r];
          const [rx1, ry1] = rampPts[r + 1];
          const isCenter = r === 2;
          collapsedGroup.add(
            makeQuad(
              [rx0, ry0, -padL],
              [rx0, ry0, padL],
              [rx1, ry1, padL],
              [rx1, ry1, -padL],
              isCenter ? mudTrackMat : rubbleMat
            )
          );
        }

        // Sloped dirt side-cheeks sealing the north/south faces down to pitY (proper outward +Y/+Z normal + DoubleSide!)
        for (const zSign of [-1, 1]) {
          const zTop = zSign * (halfL - 0.04);
          const zBot = zSign * (halfL + 0.78);
          for (let r = 0; r < rampPts.length - 1; r++) {
            const [rx0, ry0] = rampPts[r];
            const [rx1, ry1] = rampPts[r + 1];
            const bx0 = (rx0 / 2.85) * (floorHalf + 0.12);
            const bx1 = (rx1 / 2.85) * (floorHalf + 0.12);
            if (zSign > 0) {
              // South face: normal points +Z, +Y (toward camera!)
              collapsedGroup.add(
                makeQuad(
                  [rx0, ry0, zTop],
                  [bx0, pitY - 0.05, zBot],
                  [bx1, pitY - 0.05, zBot],
                  [rx1, ry1, zTop],
                  cheekMat
                )
              );
            } else {
              // North face: normal points -Z, +Y
              collapsedGroup.add(
                makeQuad(
                  [rx1, ry1, zTop],
                  [bx1, pitY - 0.05, zBot],
                  [bx0, pitY - 0.05, zBot],
                  [rx0, ry0, zTop],
                  cheekMat
                )
              );
            }
          }
        }

        // Blasted dirt mounds, broken timber logs & muddy tank ruts across the collapsed breach
        const breachScorch = new THREE.Mesh(new THREE.PlaneGeometry(4.6, cellLen * 0.72), scorchMat);
        breachScorch.rotation.x = -Math.PI / 2;
        breachScorch.position.set(0, -0.25, 0);
        collapsedGroup.add(breachScorch);

        // Two muddy crossing ruts showing the tank-passable breach lane clearly!
        for (const zRut of [-1.45, 1.45]) {
          const rut = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 0.72), mudTrackMat);
          rut.rotation.x = -Math.PI / 2;
          rut.position.set(0, -0.12, zRut);
          collapsedGroup.add(rut);
        }

        // Scattered broken earth clods & smashed revetment logs along the edges of the collapsed ramp
        const clodGeo = new THREE.DodecahedronGeometry(0.42, 0);
        for (let k = 0; k < 8; k++) {
          const side = k % 2 === 0 ? -1 : 1;
          const clod = new THREE.Mesh(clodGeo, k % 3 === 0 ? bermDarkMat : rubbleMat);
          clod.position.set(
            side * (1.8 + sRand(80 + k) * 1.4),
            0.08 + sRand(85 + k) * 0.14,
            (sRand(90 + k) - 0.5) * cellLen * 0.85
          );
          clod.scale.set(1.1 + sRand(95 + k) * 0.7, 0.45 + sRand(99 + k) * 0.3, 1.0 + sRand(103 + k) * 0.6);
          clod.castShadow = true;
          collapsedGroup.add(clod);
        }
        for (let l = 0; l < 4; l++) {
          const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 1.9, 6), timberMat);
          log.position.set((sRand(110 + l) - 0.5) * 3.4, -0.14, (l < 2 ? -1 : 1) * (halfL * 0.62));
          log.rotation.set(Math.PI * 0.5 + (sRand(115 + l) - 0.5) * 0.25, (sRand(120 + l) - 0.5) * 1.6, 0);
          collapsedGroup.add(log);
        }

        root.add(intactGroup);
        root.add(crateredGroup);
        root.add(collapsedGroup);
        this.group.add(root);

        const cell = {
          id: cellIdCounter++,
          cx,
          cz,
          x1: x1 + dx * t0,
          z1: z1 + dz * t0,
          x2: x1 + dx * t1,
          z2: z1 + dz * t1,
          ux,
          uz,
          nx: -uz,
          nz: ux,
          halfLen: halfL,
          halfWidth: 2.35, // Exact OBB half-width (no capsule overhang into adjacent collapsed cell!)
          hp: 300,         // 3x standard 152mm HE (105 dmg) or 2x Super-HE (165 dmg)
          maxHp: 300,
          state: 'intact', // 'intact' | 'cratered' | 'collapsed'
          collapsed: false,
          hitFlash: 0,
          root,
          intactGroup,
          bermGroup,
          revetGroup,
          crateredGroup,
          collapsedGroup,
        };
        this.atDitchCells.push(cell);
      }
    }
  }

  /**
   * Applies large-caliber HE / heavy ordnance blast damage to nearby Anti-Tank Ditch cells.
   * Returns `{ hitCount, collapsedCount, crateredCount, collapsedCells }`.
   */
  damageAtDitchesAt(x, z, splashRadius, damage, onEvent = null) {
    const result = { hitCount: 0, collapsedCount: 0, crateredCount: 0, collapsedCells: [] };
    if (!this.atDitchCells || this.atDitchCells.length === 0 || damage <= 0) return result;

    for (const cell of this.atDitchCells) {
      if (cell.collapsed) continue;
      // Distance from blast point to cell OBB
      const relX = x - cell.cx;
      const relZ = z - cell.cz;
      const along = relX * cell.ux + relZ * cell.uz;
      const perp = relX * cell.nx + relZ * cell.nz;
      const clampedAlong = Math.max(-cell.halfLen, Math.min(cell.halfLen, along));
      const clampedPerp = Math.max(-cell.halfWidth, Math.min(cell.halfWidth, perp));
      const dist = Math.hypot(along - clampedAlong, perp - clampedPerp);

      const reach = Math.max(2.0, splashRadius * 0.85);
      if (dist > reach) continue;

      const falloff = dist < 1.35 ? 1.0 : Math.max(0.55, 1 - (dist / reach) * 0.45);
      const dealt = Math.round(damage * falloff);
      cell.hp = Math.max(0, cell.hp - dealt);
      cell.hitFlash = 0.25;
      result.hitCount++;

      let stageChanged = null;
      if (cell.hp <= 0 && !cell.collapsed) {
        cell.collapsed = true;
        cell.state = 'collapsed';
        cell.intactGroup.visible = false;
        cell.crateredGroup.visible = false;
        cell.collapsedGroup.visible = true;
        result.collapsedCount++;
        result.collapsedCells.push(cell);
        stageChanged = 'collapsed';

        // Register dynamic breach Z so allied & enemy AI tanks immediately route across it!
        if (!this.ditchBreachesZ.some((bz) => Math.abs(bz - cell.cz) < 3.5)) {
          this.ditchBreachesZ.push(cell.cz);
        }
      } else if (cell.hp <= cell.maxHp * 0.55 && cell.state === 'intact') {
        cell.state = 'cratered';
        cell.crateredGroup.visible = true;
        cell.bermGroup.scale.y = 0.58;
        cell.revetGroup.visible = false;
        result.crateredCount++;
        stageChanged = 'cratered';
      }

      if (onEvent) {
        onEvent(cell.cx, cell.cz, stageChanged, cell);
      }
    }

    return result;
  }

  /**
   * Returns true if moving directly from `pos` to `destPos` crosses the Anti-Tank Ditch line.
   */
  doesPathCrossAtDitch(pos, destPos) {
    const nav = this.stage?.atDitchNav;
    if (!nav || !pos || !destPos || !this.atDitchCells?.length) return false;
    const ditchX = nav.x;
    const crossingEtoW = pos.x > ditchX - 3.5 && destPos.x < ditchX - 4.5;
    const crossingWtoE = pos.x < ditchX + 3.5 && destPos.x > ditchX + 4.5;
    if (!crossingEtoW && !crossingWtoE) return false;
    return (
      (pos.z >= nav.zMin - 8 && pos.z <= nav.zMax + 8) ||
      (destPos.z >= nav.zMin - 8 && destPos.z <= nav.zMax + 8)
    );
  }

  /**
   * For large-caliber (150mm+) AI units trying to cross or stuck against an intact AT ditch:
   * finds the best intact ditch cell to blast open if either:
   *  - `forceIfNear` is true (tank has been stuck/pinned against the ditch), OR
   *  - the nearest existing breach requires a significant detour (`>= minDetourZ` in Z)
   *    and an intact cell lies directly ahead within `maxDist`.
   */
  findBlockingAtDitchCell(pos, destPos, { maxDist = 16, minDetourZ = 18, forceIfNear = false } = {}) {
    if (!this.atDitchCells || this.atDitchCells.length === 0 || !pos) return null;
    const nav = this.stage?.atDitchNav;
    if (!nav) return null;

    const wantsCross = destPos ? this.doesPathCrossAtDitch(pos, destPos) : false;
    if (!wantsCross && !forceIfNear) return null;

    // Check distance to nearest open/collapsed breach along Z
    const breaches = this.ditchBreachesZ && this.ditchBreachesZ.length > 0 ? this.ditchBreachesZ : nav.breachesZ || [];
    let nearestBreachZDist = Infinity;
    for (const bz of breaches) {
      const dz = Math.abs(pos.z - bz);
      if (dz < nearestBreachZDist) nearestBreachZDist = dz;
    }

    // If an open breach is already right beside us, just drive through it instead of wasting shells!
    if (!forceIfNear && nearestBreachZDist < minDetourZ) return null;
    if (forceIfNear && nearestBreachZDist < 7.0) return null;

    let bestCell = null;
    let bestDist = Infinity;
    for (const cell of this.atDitchCells) {
      if (cell.collapsed) continue;
      const d = Math.hypot(cell.cx - pos.x, cell.cz - pos.z);
      if (d <= maxDist && d < bestDist) {
        bestDist = d;
        bestCell = cell;
      }
    }
    return bestCell;
  }

  _buildFarmBuildings(cfg) {
    const plasterMat = makeStyledMaterial(0xd8cfb8, { roughness: 0.9 });
    const brickMat = makeStyledMaterial(0x8c4e38, { roughness: 0.92 });
    const roofDarkMat = makeStyledMaterial(0x4e3c2c, { roughness: 0.92 });
    const thatchMat = makeStyledMaterial(0x9a8450, { roughness: 0.94 });
    const windowMat = makeStyledMaterial(0x283238, { roughness: 0.6 });

    for (const fb of cfg.farmBuildings) {
      const g = new THREE.Group();
      g.position.set(fb.x, 0, fb.z);
      g.rotation.y = fb.rotY || 0;

      const isBarn = fb.kind === 'barn';
      const isShed = fb.kind === 'shed';
      const bw = isBarn ? 6.8 : isShed ? 4.2 : 5.2;
      const bd = isBarn ? 4.2 : isShed ? 2.8 : 3.6;
      const bh = isBarn ? 2.9 : isShed ? 2.0 : 2.3;

      const wallMat = isBarn ? brickMat.clone() : plasterMat.clone();
      const body = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), wallMat);
      body.position.y = bh * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(bw, bd) * 0.74, isBarn ? 1.9 : 1.45, 4),
        isBarn ? roofDarkMat : thatchMat
      );
      roof.position.y = bh + (isBarn ? 0.9 : 0.68);
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(bw / Math.max(bw, bd), 1, bd / Math.max(bw, bd));
      roof.castShadow = true;
      g.add(roof);

      for (const side of [-1, 1]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.75, bd + 0.08), windowMat);
        win.position.set(side * bw * 0.25, bh * 0.56, 0);
        g.add(win);
      }

      const crack = new THREE.Mesh(
        new THREE.BoxGeometry(bw * 0.85, 0.22, bd + 0.14),
        makeStyledMaterial(0x221d18, { roughness: 0.96 })
      );
      crack.position.set(0, bh * 0.45, 0);
      crack.visible = false;
      g.add(crack);

      this.group.add(g);

      const rad = Math.max(bw, bd) * 0.48;
      this.rocks.push({
        mesh: g,
        mat: wallMat,
        crack,
        x: fb.x,
        z: fb.z,
        radius: rad,
        origRadius: rad,
        hp: isBarn ? 240 : 170,
        maxHp: isBarn ? 240 : 170,
        alive: true,
        hitFlash: 0,
        isFarmBuilding: true,
      });
    }
  }

  _buildHqPost(cfg) {
    const hq = cfg.hqPost;
    const g = new THREE.Group();
    g.position.set(hq.x, 0, hq.z);

    const logMat = makeStyledMaterial(0x6c4c2e, { roughness: 0.9 });
    const roofMat = makeStyledMaterial(0x435432, { roughness: 0.88 });
    const bagMat = makeStyledMaterial(0xa89268, { roughness: 0.94 });
    const redFlagMat = makeStyledMaterial(0xd42620, { roughness: 0.62 });
    const steelMat = makeStyledMaterial(0x40464a, { roughness: 0.5, metalness: 0.55 });

    const bunker = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.3, 4.4), logMat);
    bunker.position.y = 1.15;
    bunker.castShadow = true;
    bunker.receiveShadow = true;
    g.add(bunker);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.55, 4.9), roofMat);
    roof.position.y = 2.52;
    roof.castShadow = true;
    g.add(roof);

    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const bag = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 1.0, 5, 8), bagMat);
      bag.rotation.z = Math.PI / 2;
      bag.rotation.y = -a;
      bag.position.set(Math.cos(a) * 3.85, 0.34, Math.sin(a) * 3.3);
      bag.castShadow = true;
      g.add(bag);
    }

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 5.2, 8), steelMat);
    mast.position.set(1.8, 5.1, -1.2);
    g.add(mast);

    const flag = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.0, 0.08), redFlagMat);
    flag.position.set(2.75, 7.1, -1.2);
    g.add(flag);

    this.group.add(g);

    this.hqPost = {
      mesh: g,
      bunkerMesh: bunker,
      flag,
      x: hq.x,
      z: hq.z,
      radius: hq.radius || 4.2,
      hp: hq.hp || 650,
      maxHp: hq.hp || 650,
      alive: true,
      hitFlash: 0,
      label: hq.label || 'PROKHOROVKA HQ',
    };
  }

  _buildSectorRings(cfg) {
    this.sectors = [];
    for (const s of cfg.sectors) {
      const ownerColor = s.initialOwner === 'soviet' ? 0xe04838 : 0x7e94ab;
      const ringMat = new THREE.MeshBasicMaterial({
        color: ownerColor,
        transparent: true,
        opacity: 0.44,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(s.radius - 0.55, s.radius, 48),
        ringMat
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(s.x, this.getGroundHeight(s.x, s.z) + 0.14, s.z);
      ring.renderOrder = 15;
      ringMat.depthTest = false;
      this.group.add(ring);

      this.sectors.push({
        id: s.id,
        name: s.name,
        x: s.x,
        z: s.z,
        radius: s.radius,
        owner: s.initialOwner || 'axis',
        progress: s.initialOwner === 'soviet' ? 1 : 0,
        ring,
        ringMat,
      });
    }
  }

  setSectorVisual(id, owner, progress = 0) {
    const sec = this.sectors.find((s) => s.id === id);
    if (!sec) return;
    sec.owner = owner;
    sec.progress = progress;
    if (owner === 'soviet') sec.ringMat.color.setHex(0xe84838);
    else if (owner === 'contested') sec.ringMat.color.setHex(0xffc145);
    else sec.ringMat.color.setHex(0x7c92a8);
  }

  damageHqPost(amount) {
    if (!this.hqPost || !this.hqPost.alive) return false;
    this.hqPost.hp = Math.max(0, this.hqPost.hp - amount);
    this.hqPost.hitFlash = 0.28;
    if (this.hqPost.hp <= 0) {
      this.hqPost.alive = false;
      this.group.remove(this.hqPost.mesh);
      this.addCrater(this.hqPost.x, this.hqPost.z, 5.2);
      return true;
    }
    return false;
  }

  /**
   * Returns smooth terrain height at (x, z) for Hill 252.2 elevation & Railway Embankment berm.
   */
  getGroundHeight(x, z) {
    return this.getTerrainSample(x, z, 0, 0, 0, 1).groundY;
  }

  /**
   * Evaluates WWII terrain movement physics at (x, z):
   *  - Dirt roads: +12% speed bonus (1.12x)
   *  - Hill 252.2 slopes: directional speed (~0.62x uphill, ~1.10x downhill) + subtle hull pitch tilt
   *  - Raised Railway Embankment (outside level crossings): climbable ~0.45x gravel speed bump + crest pitch!
   */
  getTerrainSample(x, z, moveDirX = 0, moveDirZ = 0, fwdX = 0, fwdZ = 1) {
    let groundY = 0;
    let gradX = 0;
    let gradZ = 0;
    let speedMult = 1.0;
    let surface = 'steppe';

    // 1. Dirt highway speed bonus (+12%)
    const roadHalfW = (this.stage?.roadWidth || 3.8) * 0.72;
    const onRoad = this.stage && this._distToRoads(x, z, this.stage) <= roadHalfW;
    if (onRoad) {
      speedMult = 1.12;
      surface = 'road';
    }

    // 2. Hill 252.2 smooth cosine dome elevation & directional slope
    for (const dome of this.hillDomes) {
      const u = (x - dome.x) / dome.rx;
      const v = (z - dome.z) / dome.rz;
      const r2 = u * u + v * v;
      if (r2 < 1.0) {
        const r = Math.sqrt(r2);
        const h = dome.peakH * 0.5 * (1 + Math.cos(Math.PI * r));
        groundY += h;
        if (r > 0.001) {
          const dhdr = -0.5 * dome.peakH * Math.PI * Math.sin(Math.PI * r);
          const dHx = dhdr * (u / (r * dome.rx));
          const dHz = dhdr * (v / (r * dome.rz));
          gradX += dHx;
          gradZ += dHz;
          const moveSlope = dHx * moveDirX + dHz * moveDirZ;
          const normSlope = Math.max(-1, Math.min(1, moveSlope / 0.042));
          if (normSlope > 0.04) {
            speedMult *= 1 - normSlope * 0.38; // Down to ~0.62x climbing steep uphill!
            surface = 'uphill';
          } else if (normSlope < -0.04) {
            speedMult *= 1 - normSlope * 0.1;  // Up to ~1.10x descending downhill!
            surface = 'downhill';
          }
        }
      }
    }

    // 3. Traversable Railway Embankment gravel speed bump (smooth at the 3 level crossings!)
    if (this.railwayZone) {
      const rz = this.railwayZone;
      const along = (x - rz.x1) * rz.ux + (z - rz.z1) * rz.uz;
      if (along >= 0 && along <= rz.totalLen) {
        let inCrossing = false;
        for (const c of rz.crossings) {
          if (Math.abs(along - c.centerD) <= c.halfGap) {
            inCrossing = true;
            break;
          }
        }
        if (!inCrossing) {
          const perp = (x - rz.x1) * rz.nx + (z - rz.z1) * rz.nz;
          const absPerp = Math.abs(perp);
          if (absPerp < rz.halfWidth) {
            const t = 1 - absPerp / rz.halfWidth; // 0 at edge -> 1 at track center
            const bermH = 0.56 * 0.5 * (1 - Math.cos(Math.PI * t));
            groundY += bermH;
            const signPerp = perp >= 0 ? 1 : -1;
            // Derivative of bermH wrt perp points toward centerline (opposite signPerp)
            const dHdp = -signPerp * (0.56 * 0.5 * Math.PI * Math.sin(Math.PI * t)) / rz.halfWidth;
            gradX += dHdp * rz.nx;
            gradZ += dHdp * rz.nz;

            // Steep gravel climb/crest slows tanks to ~0.45x off the level crossings!
            const engage = Math.min(1, t / 0.35);
            const bermMult = 1 - engage * 0.55; // 1.0 -> 0.45x
            speedMult = Math.min(speedMult, bermMult);
            surface = 'railway_berm';
          }
        }
      }
    }

    // 4. Collapsed Anti-Tank Ditch muddy rubble causeway (0.40x speed + realistic trough dip & climb pitch!)
    if (this.atDitchCells && this.atDitchCells.length > 0) {
      for (const cell of this.atDitchCells) {
        if (!cell.collapsed) continue;
        const relX = x - cell.cx;
        const relZ = z - cell.cz;
        const along = relX * cell.ux + relZ * cell.uz;
        if (Math.abs(along) > cell.halfLen + 0.45) continue;
        const perp = relX * cell.nx + relZ * cell.nz;
        const absPerp = Math.abs(perp);
        const troughHalfW = 3.25;
        if (absPerp < troughHalfW) {
          const t = 1 - absPerp / troughHalfW; // 0 at rim -> 1 at trough centerline
          const dip = -0.34 * 0.5 * (1 - Math.cos(Math.PI * t));
          groundY += dip;
          const signPerp = perp >= 0 ? 1 : -1;
          // Derivative of dip wrt perp points OUTWARD (upward toward rims)
          const dHdp = signPerp * (0.34 * 0.5 * Math.PI * Math.sin(Math.PI * t)) / troughHalfW;
          gradX += dHdp * cell.nx;
          gradZ += dHdp * cell.nz;

          const engage = Math.min(1, t / 0.32);
          const ditchMult = 1 - engage * 0.6; // 1.0 -> 0.40x muddy rubble crawl!
          speedMult = Math.min(speedMult, ditchMult);
          surface = 'collapsed_ditch';
          break;
        }
      }
    }

    // Forward pitch slope along hull facing (+Z local forward; negative rotation.x pitches nose UP!)
    const fwdSlope = gradX * fwdX + gradZ * fwdZ;
    const pitchX = Math.max(-0.22, Math.min(0.22, -fwdSlope * 1.65));

    return { speedMult, groundY, pitchX, surface };
  }

  _collidesRock(x, z, r) {
    for (const rock of this.rocks) {
      const dx = x - rock.x;
      const dz = z - rock.z;
      const sum = rock.radius + r;
      if (dx * dx + dz * dz < sum * sum) return true;
    }
    return false;
  }

  resolveTankCollisions(pos, radius) {
    const limit = this.stage.mapHalfSize - radius - 1.5;
    pos.x = Math.max(-limit, Math.min(limit, pos.x));
    pos.z = Math.max(-limit, Math.min(limit, pos.z));

    if (this.stage.hasCreek) {
      const cz = this.stage.creekZ;
      const halfWater = 3.9 + radius;
      if (Math.abs(pos.z - cz) < halfWater) {
        let onBridge = false;
        for (const bx of this.stage.bridgesX) {
          if (Math.abs(pos.x - bx) < 3.45) {
            onBridge = true;
            break;
          }
        }
        if (!onBridge) {
          pos.z = pos.z >= cz ? cz + halfWater : cz - halfWater;
        }
      }
    }

    if (this.stage.riverBarrier) {
      const rb = this.stage.riverBarrier;
      const rz = rb.baseZ + Math.sin(pos.x * rb.freq) * rb.amp;
      const minZ = rz + rb.width * 0.5 + radius + 0.8;
      if (pos.z < minZ) {
        pos.z = minZ;
      }
    }

    for (const seg of this.segmentObstacles) {
      const dx = seg.x2 - seg.x1;
      const dz = seg.z2 - seg.z1;
      const len2 = dx * dx + dz * dz;
      if (len2 < 0.001) continue;
      const t = Math.max(0, Math.min(1, ((pos.x - seg.x1) * dx + (pos.z - seg.z1) * dz) / len2));
      const cx = seg.x1 + dx * t;
      const cz = seg.z1 + dz * t;
      const ox = pos.x - cx;
      const oz = pos.z - cz;
      const minD = seg.halfWidth + radius;
      const d2 = ox * ox + oz * oz;
      if (d2 < minD * minD && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = minD - d;
        pos.x += (ox / d) * push;
        pos.z += (oz / d) * push;
      }
    }

    // Exact OBB collision for intact/cratered Anti-Tank Ditch cells (zero end-cap overhang into collapsed gaps!)
    for (const cell of this.atDitchCells) {
      if (cell.collapsed) continue;
      const relX = pos.x - cell.cx;
      const relZ = pos.z - cell.cz;
      const along = relX * cell.ux + relZ * cell.uz;
      const perp = relX * cell.nx + relZ * cell.nz;
      const cAlong = Math.max(-cell.halfLen, Math.min(cell.halfLen, along));
      const cPerp = Math.max(-cell.halfWidth, Math.min(cell.halfWidth, perp));
      const dAlong = along - cAlong;
      const dPerp = perp - cPerp;
      const d2 = dAlong * dAlong + dPerp * dPerp;
      if (d2 < radius * radius) {
        if (d2 > 0.0001) {
          const d = Math.sqrt(d2);
          const push = radius - d;
          const pAlong = (dAlong / d) * push;
          const pPerp = (dPerp / d) * push;
          pos.x += pAlong * cell.ux + pPerp * cell.nx;
          pos.z += pAlong * cell.uz + pPerp * cell.nz;
        } else {
          // Inside cell interior — push cleanly out the nearest side rim
          const side = perp >= 0 ? 1 : -1;
          const push = cell.halfWidth + radius - Math.abs(perp);
          pos.x += side * push * cell.nx;
          pos.z += side * push * cell.nz;
        }
      }
    }

    if (this.hqPost && this.hqPost.alive) {
      const dx = pos.x - this.hqPost.x;
      const dz = pos.z - this.hqPost.z;
      const minD = this.hqPost.radius + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = minD - d;
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
      }
    }

    for (const rock of this.rocks) {
      if (!rock.alive) continue;
      const dx = pos.x - rock.x;
      const dz = pos.z - rock.z;
      const minD = rock.radius + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = minD - d;
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
      }
    }

    // Anti-tank traps (Czech hedgehogs / timber barricades / sandbags) are SOLID — they block the
    // tank (and enemies) until shot away. Ramming is handled separately (stop + chip damage).
    for (const bar of this.barriers) {
      if (!bar.alive) continue;
      const dx = pos.x - bar.x;
      const dz = pos.z - bar.z;
      const minD = bar.radius + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = minD - d;
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
      }
    }

    // Tank-death wrecks (hulks) are solid obstacles while present (combat keeps wreckColliders in
    // sync; a wreck stops colliding once it begins fading so the AI can never be permanently wedged).
    for (const w of this.wreckColliders) {
      const dx = pos.x - w.x;
      const dz = pos.z - w.z;
      const minD = w.radius + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = minD - d;
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
      }
    }

    // Solid rectangular buildings: push the tank out along the axis of least overlap.
    for (const b of this.buildings) {
      const dx = pos.x - b.x;
      const dz = pos.z - b.z;
      const ox = b.hw + radius - Math.abs(dx);
      const oz = b.hd + radius - Math.abs(dz);
      if (ox > 0 && oz > 0) {
        if (ox < oz) pos.x += dx >= 0 ? ox : -ox;
        else pos.z += dz >= 0 ? oz : -oz;
      }
    }

    for (const op of this.outposts) {
      if (!op.alive) continue;
      const dx = pos.x - op.x;
      const dz = pos.z - op.z;
      const minD = op.radius + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = minD - d;
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
      }
    }
  }

  /**
   * Topples destructible trees & smashes wooden fences, sandbag walls, timber barricades
   * and Czech hedgehogs touched by the 52-ton KV-2 hull OR 152mm HE splash!
   */
  crushEnvironmentAt(x, z, radius, onDebris, opts = {}) {
    let hitCount = 0;
    for (const tree of this.trees) {
      if (!tree.alive) continue;
      const dx = tree.x - x;
      const dz = tree.z - z;
      const sum = tree.radius + radius;
      if (dx * dx + dz * dz < sum * sum) {
        tree.alive = false;
        tree.falling = true;
        this.treesToppledCount++;
        hitCount++;

        const len = Math.hypot(dx, dz) || 1;
        const dirX = dx / len;
        const dirZ = dz / len;
        tree.fallAxis.set(dirZ, 0, -dirX).normalize();

        const stump = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28 * tree.scale, 0.36 * tree.scale, 0.45, 7),
          makeStyledMaterial(this.stage.trunkColor, { roughness: 0.92 })
        );
        stump.position.set(tree.x, 0.22, tree.z);
        this.group.add(stump);

        if (onDebris) onDebris(tree.x, tree.z, tree.leafColor, false);
      }
    }

    for (const fence of this.fences) {
      if (!fence.alive) continue;
      const dx = fence.x - x;
      const dz = fence.z - z;
      const sum = fence.radius + radius;
      if (dx * dx + dz * dz < sum * sum) {
        fence.alive = false;
        this.group.remove(fence.mesh);
        hitCount++;
        if (onDebris) onDebris(fence.x, fence.z, 0x9b6b3e, false);
      }
    }

    // Anti-tank traps are SOLID, not ram-smashable — only shellfire (HE direct/splash) clears them.
    // The ram path passes {barriers:false}; the HE-splash path uses the default to smash them.
    if (opts.barriers !== false) {
      for (const bar of this.barriers) {
        if (!bar.alive) continue;
        const dx = bar.x - x;
        const dz = bar.z - z;
        const sum = bar.radius + radius;
        if (dx * dx + dz * dz < sum * sum) {
          bar.alive = false;
          this.group.remove(bar.mesh);
          hitCount++;
          if (onDebris) onDebris(bar.x, bar.z, bar.debrisColor, bar.isMetal);
        }
      }
    }

    return hitCount;
  }

  // Nearest LIVE barrier the given circle is touching (for the ram-penalty check), else null.
  // Barriers are solid (resolveTankCollisions already stopped the tank at the boundary), so a touch
  // means the tank just rammed it.
  barrierContactAt(x, z, radius) {
    let best = null;
    let bestD2 = Infinity;
    for (const bar of this.barriers) {
      if (!bar.alive) continue;
      const dx = bar.x - x;
      const dz = bar.z - z;
      const sum = bar.radius + radius + 0.2;
      const d2 = dx * dx + dz * dz;
      if (d2 < sum * sum && d2 < bestD2) { bestD2 = d2; best = bar; }
    }
    return best;
  }

  addCrater(x, z, radius = 2.6) {
    // Skip spawning a flat crater disc floating in mid-air over an open intact AT ditch trench
    for (const cell of this.atDitchCells || []) {
      if (cell.collapsed) continue;
      const relX = x - cell.cx;
      const relZ = z - cell.cz;
      const along = Math.abs(relX * cell.ux + relZ * cell.uz);
      const perp = Math.abs(relX * cell.nx + relZ * cell.nz);
      if (along <= cell.halfLen + 0.5 && perp <= cell.halfWidth + 0.4) {
        return;
      }
    }
    const gy = this.getGroundHeight(x, z);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x1e1812,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.craterGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, gy + 0.045, z);
    mesh.scale.set(radius, radius * 0.92, 1);
    this.group.add(mesh);
    this.craters.push(mesh);

    if (this.craters.length > 65) {
      const old = this.craters.shift();
      this.group.remove(old);
      old.material.dispose();
    }
  }

  stampTankTracks(pos, yaw) {
    const dist = pos.distanceTo(this.lastTrackPos);
    if (dist < 1.15) return;
    this.lastTrackPos.copy(pos);

    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const mat = new THREE.MeshBasicMaterial({
      color: this.stage.trackColor,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });

    for (const side of [-1.42, 1.42]) {
      const tx = pos.x + rightX * side;
      const tz = pos.z + rightZ * side;
      const gy = this.getGroundHeight(tx, tz);
      const stamp = new THREE.Mesh(this.trackGeo, mat);
      stamp.rotation.x = -Math.PI / 2;
      stamp.rotation.z = yaw;
      stamp.position.set(tx, gy + 0.038, tz);
      this.group.add(stamp);
      this.tracks.push(stamp);
    }

    while (this.tracks.length > 200) {
      const old = this.tracks.shift();
      this.group.remove(old);
      old.material.dispose();
    }
  }

  destroyOutpost(op) {
    if (!op.alive) return;
    op.alive = false;
    this.group.remove(op.mesh);
    this.addCrater(op.x, op.z, 3.8);
  }

  update(dt, time) {
    for (const tree of this.trees) {
      if (!tree.falling) continue;
      if (tree.fallAngle < Math.PI / 2 - 0.05) {
        tree.fallAngle += dt * 3.2;
        tree.pivot.setRotationFromAxisAngle(tree.fallAxis, Math.min(Math.PI / 2 - 0.04, tree.fallAngle));
      } else {
        tree.sinkTimer += dt;
        if (tree.sinkTimer > 1.8) {
          tree.pivot.position.y -= dt * 1.4;
          if (tree.pivot.position.y < -2.2) {
            tree.falling = false;
            this.group.remove(tree.pivot);
          }
        }
      }
    }

    for (const op of this.outposts) {
      if (!op.alive) continue;
      op.flag.rotation.y = Math.sin(time * 5 + op.id) * 0.25;
      const pulse = 1 + Math.sin(time * 4 + op.id) * 0.06;
      op.ring.scale.set(pulse, pulse, 1);

      if (op.hitFlash > 0) {
        op.hitFlash = Math.max(0, op.hitFlash - dt);
        op.baseMesh.material.emissive.setRGB(op.hitFlash * 2.2, op.hitFlash * 0.8, 0);
      } else {
        op.baseMesh.material.emissive.setRGB(0, 0, 0);
      }
    }

    for (const rock of this.rocks) {
      if (!rock.alive) continue;
      if (rock.hitFlash > 0) {
        rock.hitFlash = Math.max(0, rock.hitFlash - dt);
        const v = rock.hitFlash / 0.22;
        rock.mat.emissive.setRGB(v * 0.55, v * 0.48, v * 0.35);
      } else if (rock.mat.emissive.r > 0.001) {
        rock.mat.emissive.setRGB(0, 0, 0);
      }
    }

    if (this.hqPost && this.hqPost.alive) {
      this.hqPost.flag.rotation.y = Math.sin(time * 4.8) * 0.28;
      if (this.hqPost.hitFlash > 0) {
        this.hqPost.hitFlash = Math.max(0, this.hqPost.hitFlash - dt);
        this.hqPost.bunkerMesh.material.emissive.setRGB(this.hqPost.hitFlash * 2.4, this.hqPost.hitFlash * 0.7, 0);
      } else if (this.hqPost.bunkerMesh.material.emissive.r > 0.001) {
        this.hqPost.bunkerMesh.material.emissive.setRGB(0, 0, 0);
      }
    }

    for (const sec of this.sectors) {
      sec.ringMat.opacity = 0.36 + Math.sin(time * 3.2) * 0.09;
    }

    if (this.snowSystem) {
      const posAttr = this.snowSystem.geometry.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        let y = posAttr.getY(i) - dt * 3.8;
        let x = posAttr.getX(i) + Math.sin(time + i) * dt * 0.8;
        if (y < 0) y = 26;
        posAttr.setXYZ(i, x, y, posAttr.getZ(i));
      }
      posAttr.needsUpdate = true;
    }
  }
}
