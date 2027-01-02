# Bashful KV-2 — Context

_Living doc. Agents: read on arrival, keep current. A map of what is, not a log._

## Purpose
A 2.5D top-down cartoon WWII tank game (a bashful plush fox commands a Soviet KV-2 vs.
plush-animal "critter" German tanks). Pure static, **zero build step** — Three.js is
vendored, assets are procedural. Runs directly in a browser.

This fork is maintained for George, tuned for an **elderly first-time player (grandpa)**:
**UI fully localized to Simplified Chinese**, a decluttered big-font HUD, and an easy
on-ramp of guided levels before the original combat fronts. Self-hosted at
https://tank.yangyzs.com (also upstream on GitHub Pages).

## Shape
- `index.html` — all HUD/overlay DOM + title screen (now zh-CN). Boots `src/main.js`.
- `src/main.js` — `BashfulKV2Game` orchestrator: input, stage load, boss/ambush spawn,
  combat resolution, HUD updates. Exposed as `window.__foxTankGame` (handy for testing).
- `src/world/stageData.js` — `STAGE_CONFIGS` array: pure data per stage (roads, outposts,
  prepositioned enemies, boss, playerStart). **This is where missions are authored.**
- `src/world/forest.js` — builds a stage from its config (ground, roads, perimeter wall,
  rocks, trees, outposts). Re-exports `STAGE_CONFIGS`. Player is clamped to a **square**
  `mapHalfSize`; rocks + **Dragon's teeth** are impassable + non-destructible; **trees/fences are
  ram-smashable**, but **anti-tank traps (sandbags/timber/hedgehogs) are now SOLID** — they block
  the tank (and enemies) and are cleared only by 152mm HE (see "Solid traps & wrecks" below).
- `src/models/enemies.js` — `ENEMY_SPECS` (stats), model-builder `switch`, armor/weight
  tables. `isBoss` lives on the **spec**, not the stage config.
- `src/ui/hud.js`, `src/gameplay/{combat,supportSystem}.js`, `src/audio/*` — HUD, combat
  math, off-map support (BT-7/Il-2/Katyusha), Web-Audio/MIDI music.
- `server.cjs` — our dependency-free static server on **:4133** (untracked local infra,
  not part of the upstream game). `tank-site-boot.vbs` launches it hidden at logon.
- `src/telemetry.js` — `SessionRecorder`: records play-session **stats + a 2D replay
  stream**, POSTs them to the server. `replay.html` — a dependency-free top-down viewer
  that plays a session back for George. See **Play-session recording** below.

## Run / test
- Local: `node server.cjs` then open http://localhost:4133/ (or upstream `play.bat`).
- Quick logic/visual smoke via Playwright (use `../trip-planner/node_modules` build):
  load the page, `window.__foxTankGame` is the game; `_damageOutpost(op, 1e6)` clears an
  outpost (spawns boss), `_damageEnemy(e, 1e6, {sourceKind:'none'})` kills with full dmg.

## Decisions & constraints
- **7 stages** = an **L-shaped tutorial** (新兵山谷, index 0) + the original combat fronts +
  the **Cologne urban stage** (科隆废墟, index 5; 星形要塞 is index 6). George scrapped the
  extra guided "lane" levels — only the tutorial is a walled lane now. Engine reads
  `STAGE_CONFIGS.length`, so counts auto-adjust. Historic Battles (Prokhorovka) live
  separately in `src/battles/`.
- **The tutorial** is MANUAL WASD/arrow drive, walled by boulder cliffs (built with the
  `wallLine` helper) into an L: drive south, bend east to a light outpost + the weak
  `boss_trainer`. `id:0` = easiest rank. `isTutorial` gives it the "瞄准开炮" prompt.
- **On-rails auto-drive engine still exists but is UNUSED & removable** (`main.js.
  _initRailPath` / `_updateRailMovement`, guarded by `this.railPath`; no stage sets
  `onRails`, `aimMode` is always 'hull'). Left inert to avoid reverting the hot movement
  loop mid-iteration; `throttle/steer/topSpd` are hoisted above the movement branch
  because later code (tread anim, engine SFX) reads them.
- **Accessibility / simplified UI (everyone):** an appended block at the end of
  `styles.css` hides the drive legend, Foxhole-HQ support bar, combo meter, aim-mode pill
  and buff pills (`display:none`) — but KEEPS the minimap (George wants it, so you don't
  get lost) — enlarges core text, and sets a big yellow crosshair `cursor` on
  `#game-canvas`. Title screen = name + control hints + "▶ 开始游戏" plus 🎖️ 历史战役,
  the 3D 坦克陈列馆 gallery link, and the 🎯 选择关卡 mission picker (post-upstream-merge).
  The Field Garage is "升级坦克": effect-named upgrades
  (🔄 装填更快 / 🛡️ 装甲更强 / 💨 跑得更快 / 💥 火力更强), a star-pip level, and one 升级
  button — no descriptions. Gauge labels are 装甲 / 主炮.
- **Off-screen target arrows:** `main.js._updateEdgeMarkers()` (called each frame before
  render; `#edge-markers` div) draws bright red arrows at the screen edge pointing at the
  nearest off-screen enemies — or the remaining outposts once enemies are down — but only
  when ≤1 are already on screen. Shows at most the **3 nearest** off-screen targets (sorted
  by distance). Asymmetric insets keep them clear of the top/bottom HUD.
- **Enemy HP / shots-to-kill:** player shell = 95 base × random 0.85–1.15 (→ 81–109 per
  shot, `_getShellDamage` rolls once at fire). HP is banded by weightClass so, at full
  damage: **light = 1 shot** (≤75 HP: MG nests, scout cars, FlaK/PaK/Nebelwerfer
  emplacements, trucks, Luchs), **medium tanks = 2** (~120–155 HP), **heavy = 3–4**
  (~235–320 HP). Frontal armor on heavies pushes a few to the higher end (angling matters).
  stageScale (×1+id·0.14) still makes later-stage copies tankier.
- **Frontal glancing (probabilistic ricochet):** on a KV-2 152mm HE *front* hit vs an
  armored target, there's a chance the shell glances off for 0 damage (bounce + ricochet
  sparks + "跳弹！" callout). Chance = `FRONTAL_GLANCE_CHANCE[tier]` (medium .22 / heavy .42
  / super .58) × obliquity, where a perpendicular straight-on hit (`dot`→1) ≈ 0% and a
  grazing-angle front hit (`dot`→0.58) hits the full chance; Super-HE halves it. Side/rear
  hits never glance. All in `resolveEnemyDirectionalHit` (`enemies.js`) — rewards flanking.
- **No caching:** `server.cjs` sends `Cache-Control: no-store` so browser/edge always
  fetch the latest build (Cloudflare shows `cf-cache-status: BYPASS`).
- **Hit-location death animations (2026-12-31):** enemy tank deaths differ by where/how they're
  killed. Four types — `cookoff` (turret detached & flung on a ballistic arc, lands & stays;
  fireball + delayed second ammo blast; burning hulk), `burning` (dark smoke column + flames,
  hull chars to near-black, smolders out), `bail` (hull lurch + grey smoke; the tagged plush
  commander is re-parented to the wreck layer, scaled ×1.65, scamper-hops off with
  squash-and-stretch + dust kicks), `breakup` (hull pancaked/tilted/sunk into a scorch crater +
  2–4 persistent charred fragments + chunky debris). **Selection table** =
  `src/models/tankDeath.js` (`chooseTankDeath` + `DEATH_TUNING`: per-zone weights, low-finish
  bail boost, `breakupMargin` on `(finalDamage−hpBefore)/maxHp`). Forced rules: tier none/light
  (soft statics, trucks, scout cars) keep the original instant explosion; bosses & Super-HE
  kills always breakup. Picked in `main.js _damageEnemy` killed-branch (test hook:
  `hitInfo.forceDeathType`); FX + **wreck lifecycle** live in `combat.js` (`spawnTankDeath`,
  `_updateWrecks`, own `wreckGroup`): wrecks are NON-colliding (outside `this.enemies`),
  hard-capped **`MAX_WRECKS = 8`** (oldest disposed first), fade + sink after ~14–17 s, disposed
  in `combat.clear()` (runs on every `_loadStage`). Kill accounting (score, pickups, boss
  stage-clear flow, HQ points) is untouched — death type is purely cosmetic; the telemetry
  `kill` event carries it as `dt`. Verified headless (GPU D3D11): per-type frame audits + full
  stage regression, 0 console errors, ~17 ms/frame with 6 wrecks active.
- **Art-style prototypes (`?art=gritty|weathered|stark`):** a "more serious" tonal pass,
  evaluation-only (default/no-param = **exact stock**, verified pixel-equivalent). **DECIDED
  2026-12-31: George keeps the current vibrant cartoon look** — prototypes stay for reference,
  no retune; style all new FX to the stock palette. The look is
  a single `ART_TREATMENTS` table in `scene.js`; a **module-level active treatment** there is the
  one source of truth. It grades the WHOLE world, not just lights: `gradeArtColor` (hue kept, sat
  ×`sat`, lightness `l*lightMul+lift`, then lerp `tintAmt`→`tint`) is applied inside
  `makeStyledMaterial` (every model/prop/tree/rock/building/shell — diffuse only, emissive left
  alone so hit-flash still works), inside `forest._gradeGroundColors` for the ground canvas +
  graded road hex, in `applyBiomeLighting` for sky/fog/hemi/sun/fill/exposure, and in
  `combat._spawnParticle` + the tracer materials for FX. `main.js` sets the treatment at module
  level **before** the scene/combat/world construct their materials. The three are pushed far
  apart on a value+hue triangle so they survive H.264: gritty = flat grey-olive overcast,
  weathered = bright sun-bleached tan (greens collapse to dust), stark = dark cold steel-blue.
  Corner tag names the active look (`_showArtLabel`). Comparison media in the d09d99bd… deliverable.
- **Cinematic-upgrades demo (`?cine=N`, N=0–12):** a DEMO-ONLY "low-poly → cinematic" transformation
  layer for the **Cologne** stage (`?cine` always force-boots array index 5, 科隆废墟), applying 12
  named rendering techniques cumulatively so a narrated video can name a term and show the scene snap
  up a level. Module: `src/engine/cinematicUpgrades.js` (`CinematicUpgrades`). **Only constructed when
  `?cine` is present** — no param = byte-identical stock (verified: stock title + stages boot 0 errors,
  `window.__foxTankGame.cine` undefined). Wiring in `main.js` is a `?cine` init branch, a one-line
  `this.cine.update(dt)` at the end of `_updatePlaying` (runs after `updateCamera` so its low sunset sun
  wins, before render so the reflection RT is fresh), and a public `setCineLevel(n, showCard)` /
  `showCineCard` / `hideCineCard` exposed on the game for live stepping during recording (applying a
  step at runtime needs no reload). The 12 steps (each with a visible on-screen change + an English
  term for TTS narration, see `CINE_STEPS`): 1 procedural-noise mud/rubble overlay + debris, 2 procedural
  normalMap + pressed road tank-tracks, 3 roughnessMap glossy puddles (+ generated equirect envMap),
  4 AO contact-shade decals at building bases + dynamic blobs under tank/enemies, 5 burning-sunset
  skydome + warm low sun + exposure, 6 4096 soft shadow map + lower sun = long shadows, 7 **hand-rolled
  planar reflector** (RT + mirrored camera + projective UVs + oblique clip; no examples/jsm Reflector)
  on 5 small reflective rain puddles sharing one RT (`PUDDLES` const — round 2 replaced the single big
  flooded square that read as a mirror slab), 8 pooled PointLights flashed on
  muzzle/explosion (combat methods wrapped, self-gated on level), 9 amplified fire/smoke/embers, 10
  additive god-ray slabs, 11 `addShake` ×2.6, 12 filmic teal-orange CSS canvas filter + vignette. All
  steps apply/revert incrementally and dispose cleanly on step-down. Step card is a top-center DOM
  overlay (clear of the bottom ground FX). Deliverables (narrated 12-step MP4 + 30s all-on MP4 +
  before/after PNGs + `cine-harness/`) in the d09d99bd… deliverable.
  - **`?cine=play` now lands on the TITLE (2027-01-01):** `?cine=play` arms the readable preset but
    boots the normal title screen; the cine layer attaches only when a real **Cologne** run starts —
    `开始游戏` routes to Cologne (`startNewCampaign`→`startCampaignAt(5)` when `cinePlayArmed`), or
    mission-select. Arming + (re)attach live in `_loadStage`: it **disposes any existing cine at the
    top of EVERY stage load** (full restore — renderer exposure/shadow-map/toneMapping, scene
    bg/fog/lights, and all cine scene objects + DOM: vignette, grade filter, skydome, god-rays,
    reflector RT, facades, decals) and re-attaches via `_armCinePlayForStage(index)` only when
    re-entering Cologne with cine armed. So Cologne→any other stage / return-to-title is stock (no
    leak), re-entry rebuilds fresh, and retry/restart can't double-apply. `?cine=N` numeric stays the
    instant-demo force-boot (no title, no teardown wiring). Verified across the full transition matrix.
  - **`?cine=play` — "cinematic but readable" playable preset:** all 12 upgrades on, but gameplay-tuned
    so the tank/enemies stay legible mid-combat (George found the `?cine=12` all-on look too dark/smoky
    to actually play). Driven by a `TUNING_PRESETS` table + `applyPreset('play')` (in
    `cinematicUpgrades.js`); main.js's `?cine` branch special-cases `'play'` → `applyPreset('play')`
    then `setCineLevel(12)`. The preset lifts step-5 exposure/sun/hemi + thins the sunset fog, thins &
    shortens step-9 combat smoke, brightens the step-12 grade + eases the vignette; reflections (7),
    god-rays (10), dynamic lights (8), shake (11) are untouched. `applyPreset` must run BEFORE stepping
    (apply methods snapshot `this.tuning` at apply time). Before/after PNGs =
    `before-cine-readable.png` (cine 12) / `after-cine-readable.png` (cine play) in the deliverable.
  - **Desktop-resolution perf + visual fix (2027-01-01):** George played `?cine=play` at ~2514×1238
    logical px @ dpr1.5 and found it laggy + ugly (glittering "lava" ground, flat orange-slab
    buildings, monochrome-red palette, dark decals reading as holes). **Perf cost model** (profiled
    vsync-off on the RTX 5070 at that viewport; `d09d99bd…/cine-profile2.mjs`): steps 1–6 are nearly
    free (≤6.5 ms, 150 fps+); **the dominant cost is step-7 planar reflection — it renders the whole
    scene a second time (~6 ms/frame)**; combat adds ~+11 ms from the step-9 amplified particles. The
    CSS color-grade filter (step 12) and capping `renderer.setPixelRatio` both measured **≈0 ms** here
    — the frame is draw-call/particle-bound, not fill-bound — so **pixel ratio is deliberately left
    uncapped** (capping only blurs the image for no gain). Fixes: reflection now refreshes **every
    other frame** (30 Hz water; the previous projected texture persists between updates) — the main
    perf win; step-9 combat particles scale with new `emberCount`/`muzzleCount` preset knobs (`play`
    halves them). Result: **cine=play combat 41 → 61 fps, idle 58 → 86 fps** at George's resolution
    (≥50 fps target met). Visual fixes (all in `cinematicUpgrades.js`, apply to every cine level):
    ground glitter killed via **anisotropic filtering** on the mud/normal/rough textures (grazing
    top-down angle was aliasing the speckle), far fewer/lower-contrast speckle, normalScale 2.2→0.8,
    mud envMapIntensity 1.1→0.3 (matte mud; puddle decals still shine); palette de-reddened by softer
    sunset lighting (amber sun not pure orange, neutral-warm hemi ground, desaturated fog) + the grade
    filter stripped of its `sepia`/`hue-rotate` (the monochrome-red culprit, now just mild
    contrast/saturate/brightness); **buildings get a procedural window-facade overlay** (`_buildFacades`
    / `_facadeTex`, added in step 2) so they read as ruined structures not slabs; rubble chunks
    lightened (were near-black "holes") + fewer, AO/track decals softened (lower opacity). Before/after
    at George's res = `cine-fix-before.png` / `cine-fix-after.png`.
  - **Purple-patch fix (2027-01-01):** the flooded-square planar reflector mirrored the **purple
    zenith** of the sunset skydome (`_skyTex` top stops were `#3a2b52`/`#844064`) plus the purple
    `scene.background` (`0x4a3a4a`) the reflection RT clears to, then the water shader brightened it
    ×1.85 → a vivid purple blotch mid-avenue. Fix: deep dusk **blue** zenith (not purple) in `_skyTex`
    + the puddle env map, warm-dark `scene.background` (`0x3c352c`), gentler ×1.4 reflection multiplier
    + warmer water tint; the fresh reflector RT is also cleared once + rendered on the first `update`
    so a re-applied cine can't sample uninitialized GPU garbage on a skipped 30 Hz frame.
- **Occluded-target silhouettes (2027-01-01):** gameplay readability (stock AND cine). A tank hidden
  behind a building shows as a flat tinted outline drawn on top of the wall — **hostile red / player
  blue**. `main.js` `_initSilhouettes`/`_attachSilhouette`/`_updateSilhouettes`: each enemy (+ the
  player) gets a material-swapped clone of its root in `silhouetteGroup`; per frame the clone's
  transforms (hull + live turret + parts) copy from the entity root and it shows only when a
  camera→entity segment test (`_occludedByBuilding`, segment-vs-AABB over `stage.buildings`) says a
  building sits between. Material is `depthTest:false` (flat overlay), NOT the depthFunc=GreaterDepth
  depth-fail trick — that self-tints a multi-mesh tank (each sub-mesh is "behind" a sibling). HUD
  subtrees excluded; clones detached on stage clear.
  - **Static-emplacement silhouette = gun subtree only (2027-01-01):** a PaK/FlaK/MG nest clone used
    to alpha-compound its many small parts (gun+shield+carriage+grounded sandbag pit+dirt mound+crew,
    all at 0.45 opacity depthTest-off) into a shapeless red blob. `_attachSilhouette` now restricts a
    **`entity.isStatic` emplacement** clone to the rotating gun/mount subtree (`entity.turret`, found
    via an `inGun` flag threaded through the recursive `pair()`); non-gun meshes are hidden. The gun
    alone reads as a recognizable weapon. Tanks/infantry still clone in full (they read fine).
- **Teardown GPU-resource disposal (2027-01-01):** stage loads used to leak GPU memory — `clear()`
  paths only DETACHED objects. Fixed with an **ownership rule: dispose per-build/per-instance
  resources, protect shared/cached ones.** (a) `ForestWorld.clear()` (`forest.js` `disposeObject3D`)
  disposes each world child's geometry+material+textures, protecting the two reusable decal
  geometries (`craterGeo`/`trackGeo`) and the cached Cologne canvas textures (`_cologneTex.*` — only
  *clones* of those ever enter the group). (b) Enemy/wreck/friendly teardown (`combat.js`
  `disposeSubtreeGeometry`, called from `_clearEnemies`, `_disposeWreck`, `_resetDefendPhase`)
  disposes per-instance **vehicle geometry** (~118 geos/enemy — the dominant leak) but **NOT
  materials** (model materials are shared/cached via plushUtils `_matCache`/`getPlushMaterial` + axis
  camo textures; disposing them would churn the shader cache). Key fact: disposing a geometry a module
  cache still references is SAFE — three.js re-uploads it on next render (dispose frees only the GPU
  buffer; CPU attribute data stays), so shared critter head/ear geometries survive and rebuild cleanly.
  Verified: 6-cycle transition matrix + live-combat Cologne hold a stable per-stage `info.memory`
  baseline (was climbing unbounded), no black/missing textures.
- **Hit-flash: damage-scaled + re-arm cooldown (2027-01-01):** `KV2FoxTank.triggerDamageReaction`
  used to re-pin the warm emissive to FULL on every penetrating hit; sustained MG42 fire (dmg 2) kept
  it pinned and cine exposure blew the whole tank to a white blob. Now `triggerDamageReaction(severity)`
  (severity = `finalDamage/16` from `_damagePlayer`): chip/MG hits (<0.5) give a brief faint flash
  (40% peak, half duration), real shells (≥0.5) the full flash; a flash only re-arms once it has
  mostly decayed OR a stronger hit lands (`damageFlashPeak`/`damageFlashMax` scale the emissive).
  MG pressure is conveyed by the suppression vignette, not the flash. Verified: 0/30 pinned frames
  under sustained MG fire; a dmg-24 shell still flashes full.
- **Prokhorovka localized to zh-CN (2027-01-01):** the historic battle's UI is now Simplified Chinese
  (briefing overlay + 2D map labels, ALLIED COMMAND deck, HQ bar + banners, battleDirector
  phase-objective/radio/warning strings, `prokhorovka.js` cfg strings, garage/victory/defeat). Same
  inline convention as the campaign: model numbers stay Latin (T-34-76/KV-2/PaK 40/Tiger I), F1–F7
  key labels kept, SAPI voice lines stay English (audio untouched).
- **Prokhorovka perf — off-screen vehicle cull (2027-01-01):** the battle (47 enemies + 16 allies,
  each a ~250-mesh model, on a 300×300 map) is **scene-graph/draw-call bound**, NOT shadow- or
  fill-bound (profiled @2514×1238: shadows ~6ms, pixelRatio 1.5→1.0 only ~4ms — so pixelRatio stays
  uncapped, consistent with the cine finding). `_cullOffscreenUnits` (historic only, after
  `updateCamera`) frustum-tests each unit's padded sphere and toggles its ROOT `.visible` so the
  renderer skips the whole subtree's `projectObject` traversal; off-screen units still run AI. Real-GPU
  win: phase-1 spawn 37→40, phase-2 spawn 32→42 fps (p95 24→36) — meets ≥40 for spread-out phases.
  **Honest ceiling:** the phase-3 climax with all armor clustered ON screen stays ~4800 draws /
  draw-call-bound; the cull can't help when units are visible. Reaching 40fps there needs per-vehicle
  geometry merging / detail-LOD or lower unit density (model/balance change, out of scope).
- **Solid traps & wrecks (2027-01-01):** **Anti-tank traps** (`world.barriers`: hedgehogs/timber/
  sandbags) are SOLID — `resolveTankCollisions` blocks them for player + enemies; ramming is a hard
  momentum kill + a 2–4 armor chip (clamped so it never drops you below 10 hp; `barrierRamCd` gates
  one tick per ram) with the metal-crunch + `-N` tick. Cleared only by 152mm HE (the ram-crush call
  passes `{barriers:false}`; the HE-splash `crushEnvironmentAt` default still smashes them).
  `world.barrierContactAt` drives the ram penalty. **Tank wrecks** are solid too: `CombatSystem` keeps
  `solidWreckColliders` (shared by reference with `ForestWorld.wreckColliders`) so tanks collide with
  hulks; a wreck takes 2 standard (1 Super-HE) 152mm hits to collapse (`_collapseWreck`), lifetime
  extended to 22–27 s and it **stops colliding the moment it fades** (`w.solid=false`) so the AI can
  never be wedged (enemy collision is slide-out). Dragon's teeth unchanged. Tutorial now teaches
  SHOOTING the opening gate (stageData comment updated).
- **Objectives tour v2 (2027-01-01 round 2):** `_playObjectiveIntro` now flies ONE continuous sweep
  — objective(s) → boss staging → glide home — with NO spring-back to the player between stops. Each
  intermediate leg uses `keepOnEnd:true` (+`keepLetterbox`) so the camera ends AT its target and the
  next leg pans straight on from there (the old per-leg return was the ping-pong). Clustered
  objective groups (all within ~26 u of their centroid, e.g. Cologne's single plaza) collapse to ONE
  wide establishing shot (zoom ~1.6) instead of separate stops. ≤ ~8 s, Space/Esc aborts to a smooth
  0.6 s hand-back. Runs in patrol starts AND the cine=play title-started flow.
- **CoH deflection VFX (2027-01-01):** `CombatSystem.spawnDeflection(pos, inDir, center)` — on a
  ricochet, a short-lived bright tracer flies along the reflection vector (incoming mirrored across
  the armor normal ≈ impact→center, + upward bias) with a spark streak + white flash, so the eye
  tracks the shell pinging off. Wired into player-HE glance, ally bounce, and the KV-2 bounce in
  `_damagePlayer`. Cheap/pooled; keeps the existing ping + 跳弹 callout.
- **Real-client fps instrumentation + particle pool (2027-01-01):** `session-recorder.frame(ms)`
  samples the real rAF inter-frame time and emits an `{fps avg,p95}` window every ~5 s (gameplay
  only; `_loop` feeds it); `replay.html` shows **Avg fps (client)** + **p95 fps (worst)** so George's
  real sessions report his actual numbers. `CombatSystem._spawnParticle` now **pools** `{mesh,
  material}` (per-entry material keeps per-particle opacity) instead of allocating per particle —
  kills GC-hitch stutter. Cine step-6 shadow map drops to **2048 at dpr>1.25**; cine rubble/debris
  no longer cast shadows (only buildings + tanks). Deliverable videos: `polished-cine-play.mp4`
  (full title→tour→boss→clear), `polished-cine-beats.mp4` (trap/wreck/deflection close-ups),
  `polished-cine-mode-matrix.mp4` (teardown matrix).
- **European masonry palette (2027-01-01 round 3):** Cologne restyled from "mud world" to a ruined
  European town. STOCK (`forest._buildBuilding`, Cologne-only since it's the sole `cfg.buildings` stage):
  grey/white-wash masonry walls with a baked ruined-window facade map (`_masonryWallTex`, cached on
  `this._cologneTex`) + a pitched **terracotta tiled roof** per building (`_buildGableRoof`: two sloped
  tile planes along the longer axis + gable-end triangles + ridge cap; `_roofTileTex`), pale stone
  plinth. Streets paved in grey cobble (`_cobbleTex`, gated on `isUrban` = buildings present, so only
  Cologne — NOT id-keyed, since stage 4 shares `id:3`). CINE (`cinematicUpgrades.js`): the mud overlay
  is greyed + halved to 0.5 opacity (stock cobble reads through), and step-5 lighting rebalanced to
  golden-hour — warm-WHITE sun `0xffd9b0` + COOL dusk-sky hemi `0xc6cfe0` (net neutral → whites read
  white, shadows cool) + desaturated grey fog; `play` preset exposure/saturation lifted. Verified by
  frame audit: reads "ruined European town at dusk" in both stock and cine.
- **Tank-trap readability (2027-01-01 round 3):** Czech hedgehogs get brighter blued steel
  (`0x949ea6`) + warmer rust; timber barricades lifted wood + brighter red stripe. Both get a dark
  flat ground contact-shadow decal (`_addTrapBaseDecal`) so they stop blending into the ground.
  Applies to all stages; no gameplay change.
- **Placement validator (2027-01-01 round 3, item 2):** `<deliverable>/validate-placement.mjs` imports
  `STAGE_CONFIGS` (pure data, no THREE dep) and asserts no authored enemy/prop/infantry/barrier/outpost
  intersects a building AABB and emplacements keep ≥3.5u spacing. All 7 stages PASS (Cologne fixed:
  panther guard + 3 infantry squads relocated out of building footprints, plaza row moved to z=-30).
- **Cologne ruined-city rubble + detail (2027-01-01):** `forest._scatterUrbanRubble` rings each
  building base with concrete chunks + broken timber beams (2 InstancedMeshes). `_scatterUrbanDetail`
  (round 2) adds instanced crates, barrels, burn-mark decals, blown papers and broken lamp posts
  (~6 more draw calls, shared materials, non-colliding, kept off the avenue |x|<7). Both in the stock
  world build, so they show with or without cine.
- **Enemy infantry (2027-01-01 round 2):** `src/models/infantry.js` — plush-critter foot soldiers,
  EnemyEntity-compatible so they join `this.enemies` directly (HE splash, silhouettes, collisions,
  kill accounting, telemetry all apply with zero special-casing). Declarative `INFANTRY_SPECS`.
  Two squad types: **MG42 team** (3 — a gunner laying suppressing tracer bursts at range ≤20, dmg 2,
  + 2 crew) and **Panzerfaust team** (2 — a gunner creeping into ≤12 range via short rushes,
  telegraphing with a red aim beam for 1.2 s, firing a slow caliber-'heavy' rocket (dmg 24,
  front-armour-reducible) then a 6.5 s reload, + 1 assistant that trails the gunner). Fragile:
  HP 30 (×stageScale → ~43 in Cologne), `fragileToSplash`, no directional armour (unknown `type` →
  tier-less 1.0× hit) so one HE splash kills a soldier; the KV-2 can also run them over. Death =
  `combat.spawnInfantryDeath` (fall-over + fade, cloned materials so the shared plush materials are
  untouched; no gore, no wreck). `_damageEnemy` has an `isInfantry` branch (no explosion/wreck, no
  loot drop); telemetry tags the kill `dt:'infantry'`. Prepositioned only — 4 squads in Cologne's
  `cfg.infantrySquads` (2 MG + 2 faust); NOT in the edge-reinforcement pool (that path builds
  EnemyEntity tanks). Squad coordination lives on a shared `squad` object each soldier back-refs.
- **Suppression v2 (2027-01-01 round 3):** MG fire on the tank BLURS + DARKENS the screen EDGES while
  the centre stays sharp. `main.js` `suppression` 0..1 ramps ~0.11 per MG round (`suppress` flag from
  MG infantry + MG42 nests, threaded `fireEnemyShot`→projectile→`onDamagePlayer` hitInfo→
  `_bumpSuppression(amount, originPos)`, fires even on a bounce), decays over ~2 s. `_updateSuppression`
  drives `#suppression-vignette`: a CSS radial **mask** keeps a clear sharp centre; the edge ring takes
  a uniform darken (element background) PLUS a real blur — `backdrop-filter: blur()+brightness()+
  saturate()` set per-frame, ramped with `s` (blur ≤9px, brightness floor 0.5 so it never blinds) and
  dropped to `none` when idle (zero cost out of combat). **Directional:** `_bumpSuppression` accumulates
  the screen-space direction of incoming fire (world→screen is direct; the camera is fixed); the mask
  centre shifts toward the safe side + a directional darken lobe aims at the shooter edge, giving a
  modest (~+35%) hot side — an all-around ring weighted toward the fire, falling back to uniform when
  balanced/origin-unknown. Plus a ≤1.5% camera zoom (`gameScene.suppressionZoom`). **Perf: the blur
  costs ~1ms at George's res** (negligible; the frame is draw/particle-bound, not fill-bound —
  independent runs measured −1.4ms and +1.2ms, i.e. noise-level). `被压制！` callout on first hit.
  Reset each `_loadStage`. Stock + cine; gated during
  cinematics/invuln.
- **Overhang transparency (round 4 — full-volume projection):** with the angled camera a Cologne
  building's ROOF OVERHANG covers the street (and enemies) far beyond its footprint. Two layers:
  (1) **permanent** — since the camera angle is FIXED, whether a building hides play-area is static
  geometry. `_buildingHidesStreet` projects the building's FULL VOLUME (walls + roof ridge height)
  along the fixed view direction (`camOffset.z/y` ratio) onto the ground: the hidden region is the
  footprint swept NORTH by `(h + roofRise)·zRatio`. If ANY sample of that swept strip lands on the
  map and is NOT inside another building footprint (`_pointInAnyBuilding`) — i.e. it's street, plaza,
  or open ground — the building rests at `baseFade` 0.42 from stage start. For Cologne's camera this
  catches **all 10 buildings** (George: "I want to see underneath" — correct & intended); only a
  building whose entire projected shadow falls off-map or onto other buildings stays solid.
  (2) **proximity** — `_buildingOccludesPlayer` (segment cam→player vs AABB) drops an actively-
  occluding building to 0.3, layered on top. Both in `_updateBuildingFades`; per-building unique
  materials (walls+plinth+roof all fade); `_initBuildingFades` rebuilds each stage. Occluded-target
  silhouettes (`depthTest:false` overlays) still paint through the now-translucent buildings — no
  double-dim (the overlay is flat, not multiplied by wall opacity). Stock + cine.
- **Camera shake — critical-moments-only (round 4):** George found the constant shaking nauseating.
  Shake now fires ONLY for: (a) a MEANINGFUL penetrating hit ON the player (`_damagePlayer` gated
  `finalDamage >= 12` — MG/chip hits don't shake; suppression vignette covers that); (b) CRITICAL
  enemy outcomes — cook-off & breakup deaths + boss/star-fort-core kills (`bigBoom`) gated in the
  `_damageEnemy` kill path (`critDeath`); outpost-clear, Katyusha/Il-2 support impacts (`onSupportShake`)
  and AT-ditch collapse stay (rare, dramatic); (c) trap-ram keeps a small bump. REMOVED: own 152mm
  firing recoil (line after `triggerFireRecoil`), our own shell's landing explosion
  (`onPlayerExplosion` now a no-op — it fired every shot), ordinary deaths (burning/bail/instant
  non-boss, infantry), tree/fence crush, enemy-vehicle ram. The cine step-11 amplifier dropped
  **2.6→1.4** (shakes are rare now, so each should be punchy not nauseating). The **ambient mortar
  theater adds ZERO shake** by construction (never calls addShake). Probe table (gameScene.shakeIntensity
  right after each event): ownFire 0, burning/bail/instant/light 0, cookoff 1.4, breakup 1.75,
  playerChip(<12) 0, playerHeavy(≥12) 0.59, ambientMortar 0.
- **Ambient battle theater — Cologne combat only (round 4):** `src/gameplay/ambientBattle.js`
  (`AmbientBattle`). Lazily built in `main._updateAmbientBattle` when the stage is urban (buildings
  present) AND ≥1 group is alerted; `setEmitting(stageClearDelay<=0)` stops new strikes the instant the
  boss is down; disposed in `_loadStage` on every stage change (so it can't leak). Purely atmospheric —
  **zero damage, zero shake**, reuses `combat.spawnExplosion` + `combat._spawnParticle` + `world.addCrater`
  (respects the particle/wreck pools). (a) OFF-PATH mortar strikes every ~6–12 s: a shell whistles in
  (`sfx.playShellWhistle`) + a warning ring + a falling shell streak, then detonates at a point kept
  ≥12 u from the player & ≥8 u from friendlies (`_pickTarget`); (b) distant BARRAGE every ~18–32 s:
  2–3 simultaneous edge impacts with tall smoke columns; (c) 7 drifting HAZE planes over the streets;
  (d) sporadic ambient AUDIO (`sfx.playAmbientArtillery` / `playAmbientMG`), all LOW in the mix. Perf:
  +~3.5 ms under a synthetic 3-barrage + 445-particle load at George's res (64 fps; 83 fps idle) — well
  over the ≥45 fps bar.
- **Cologne textures sharpened (round 4 item 2):** `_masonryWallTex` 256→512 (individual bricks +
  finer mortar courses + grime streaks + window lintel/sill depth + shell-spall patches),
  `_roofTileTex(pal)` 128→1024 with **3 cached colourway variants** (terracotta/brown/slate — picked
  per building by a position hash, terracotta-weighted) + finer rounded pantiles, per-tile jitter,
  overlap drop-shadows, missing/cracked tiles, moss streaks; `_cobbleTex` 128→256 (rounded setts with
  radial highlight/shade, wheel-rut wear, a drain/manhole). All **anisotropy 16**. Per-building wall
  tint + roof variant + ridge colour; `_buildGableRoof` adds an InstancedMesh ridge-cap line (1 draw
  call). Before/after = `r4-art-before/after.png` in the deliverable.
- **Cologne landmark set-dressing (round 4 item 2b):** `forest._buildCologneLandmarks` — drawn from
  WWII Cologne-1945 urban-combat photography (rubble-choked Komödienstrasse, the knocked-out Panther).
  Cheap shared-geometry NON-COLLIDING, ground-level props: a **rubble mound** spilling from a collapsed
  corner into the avenue (InstancedMesh); 2 **burned-out vehicle husks** (charred hull+cab+wheels+
  scorch); a **fallen tram/telegraph pole + sagging wire** (`THREE.Line`).
  - **REMOVED 2027-01-01:** the twin-spire **Kölner Dom ruin** (was z=-62) and the 3 free-standing
    **facade shells** (`ExtrudeGeometry` ruined walls with window holes). Both were flat-colour,
    UNTEXTURED hero props (facade = `0xbcb7aa` with no `.map` on any face; cathedral = plain dark
    `0x6f6b62` stone boxes) audited only at tour/skyline distance. George hit them at close gameplay
    range: the facades read as flat white/grey "random walls" and the cathedral as a giant featureless
    dark block. Diagnosed **cosmetic (H1), NOT a disposal regression** — at fresh load the facades
    already had no map, textures stayed flat across 3 re-entry cycles, every wall kept its map, 0 errors
    (the F06 ownership tagging is sound, no refinement needed). Removed rather than re-textured. A
    properly-built close-range replacement (textured + grounded + damage detail) is a FUTURE option.
- **Cologne small reflective puddles (2027-01-01 round 2):** cine step-7 no longer draws one giant
  flooded-square mirror (it read as a dark slab). `PUDDLES` = 5 small irregular pools scattered on the
  plaza/side-streets, all sharing ONE reflection RT + one water ShaderMaterial. The vertex shader
  derives each fragment's WORLD position from its own `modelMatrix` (so a single world→reflection-UV
  `textureMatrix`, with no trailing per-mesh matrix, projects onto every puddle) and a `vLocal` soft
  radial edge-fade reads them as rain puddles. A coplanar `planeObj` anchors the reflected-camera
  math; all puddle meshes hide during the RT render. Still one 30 Hz reflection pass (same cost).
- **Latent kill-crash fix (2027-01-01 round 2):** `_damageEnemy` referenced `bigBoom` out of its
  block scope (declared `const` inside the INSTANT branch, read in the combo-yip / boss-defeat path) —
  a ReferenceError on every kill. Hoisted to `let bigBoom = false` at kill scope (behaviour-preserving).
- **Wider edge arrows (2027-01-01):** `.edge-marker` font 3.5rem + `scaleX(1.7)` on the glyph in
  `_updateEdgeMarkers` (rotation + HUD insets unchanged).
- **Difficulty rank is `cfg.id` (0–4), NOT array position.** Enemy `stageScale` in
  `main.js._spawnEnemy` reads `world.stage.id` so inserting the tutorial (also `id:0`)
  left stages 2–6 at their exact original balance. Existing stages keep their original
  ids 0–4; the tutorial shares `id:0` (harmless — only `id===1/2/3` trigger feature
  switches, and `id` just scales outpost HP `150 + id*45`).
- **Every stage clears by: destroy all outposts → a boss spawns → kill boss → garage.**
  So the tutorial has 1 outpost + a real `isBoss:true` finale (`boss_trainer`, a weak
  Pz IV reskin, hp 150). A non-boss "finale" would never clear the stage.
- **The valley** is a square map walled into a single N–S lane by two `rockWall(...)`
  boulder cliffs at x=±13 (rocks are impassable). One straight road; a few soft targets
  + smashable barricades teach drive/aim/fire.
- **Localization is inline** (no i18n framework): display strings replaced in place;
  JS identifiers, element ids, `type`/`groupId` values, `${...}` expressions, emoji and
  physical key letters (WASD/SPACE/J/K/R/M/P) are preserved. CJK font fallbacks added to
  the single `font-family` stack in `styles.css`. Vehicle/boss names are full Chinese,
  model-number tokens (PaK 40, KwK 43, KV-2) kept Latin.
- Count-agnostic wording where the added tutorial would make a hardcoded count stale
  (e.g. grand-victory badge is 全线光复！, not "ALL 5 FRONTS").

## Hosting
`tank.yangyzs.com` → Cloudflare tunnel `mission-control` (`~/.cloudflared/config.yml`
ingress → `http://localhost:4133`) → `server.cjs`. **Fully public, no gate.** The tunnel
is shared with family-call etc.; it has no config hot-reload, so adding a hostname needs
a cloudflared process restart (`mission-control-boot.vbs` relaunch) — do it only when no
call is active (`family-call/scripts/callstate.ps1`) and re-verify the other hostnames.

## Play-session recording (telemetry + replay)
Purpose: know whether grandpa (in China) actually plays, for how long, and watch a
reconstruction afterward.
- **Client** `src/session-recorder.js` — `SessionRecorder`, built in the `BashfulKV2Game`
  constructor as `this.telemetry`. Generates a session id (timestamp+random), records
  **stats** (session_start, stage_start, kill, player_death, stage_clear,
  victory/gameover, pickup) and a **replay stream** (player sample `s:[x,z,yaw,turretYaw,hp]`
  at 5 Hz, plus discrete `fire` / `espawn` / `edeath`). Buffers and POSTs every ~10 s;
  final flush on pagehide/tab-hidden via `sendBeacon`. **All failures are silent — telemetry
  must never break or slow the game.** Hooks in `main.js` are one-liners (`this.telemetry.*`):
  stage starts in `_loadStage` (gated on `mode==='playing'` so the **title-screen showcase
  stage-0 build doesn't log a phantom stage_start**) and `startHistoricBattle`; `enemySpawned`
  in `_spawnEnemy` (stamps `enemy.telId`); `enemyKilled` in the `_damageEnemy` kill path;
  `playerDeath`/`gameEnd`/`stageClear`/`pickup`/`fire` at their sites; 5 Hz `sample` at the
  end of `_updatePlaying`. The recorder **dedupes idle frames** (only emits a sample when the
  player moved/turned/changed hp, plus a 2 s heartbeat) so a 30-min session stays well under
  ~500 KB. Endpoint: same-origin `/api/play-log` on tank.yangyzs.com or loopback, else
  absolute `https://tank.yangyzs.com/api/play-log` (so the georgecma.github.io mirror posts
  home too). (`/api/telemetry` trips ad-block lists; the server keeps it as an alias for stale
  cached Pages clients.)
- **Server** `server.cjs` — `POST /api/play-log` (alias `/api/telemetry`) appends each batch as JSONL to
  `data/telemetry/<sid>.jsonl` (sid sanitized to `[A-Za-z0-9_-]`, body capped 512 KB, dir
  capped ~200 MB, all drops silent). Each batch is prefixed with a `_batch` line carrying the
  request's `CF-Connecting-IP` / `CF-IPCountry` (that's how we tell grandpa=CN from George's
  own hits — **blank on loopback**, populated only through the Cloudflare tunnel). CORS allows
  `https://georgecma.github.io` on this route only (incl. OPTIONS preflight). `GET /api/sessions`
  (index) and `GET /api/sessions/<id>` (raw JSONL) are **gated by `?k=<key>`** (timing-safe).
- **Viewer** `replay.html` — static, dependency-free, English. `replay.html?k=<key>` lists
  sessions and plays one back on a 2D top-down canvas: player path + hull/turret heading + HP,
  fire flashes, enemy spawns, a timeline scrubber, 1×/4×/16× speed, and a stats header. Auto-fits
  world bounds; interpolates player state between 5 Hz samples.
  - **Typed death markers:** each enemy death draws a persistent dot + (when fresh) an expanding ring
    & emoji colored by the kill's `dt` (💥 cookoff / 🔥 burning / 🏃 bail / 💢 breakup / ✦ instant). The
    `dt` lives on the `kill` stats record; its paired `edeath` (emitted right after, same enemy) carries
    the position — `parseSession` pairs them FIFO. The legend + a per-type count breakdown in the stats
    row use the same color/emoji table (`DEATH_TYPES`). Verify PNG = `replay-viewer-deaths.png`.
  - **Boot-error sessions:** `boot-err-*` beacons (from the index.html boot watchdog's `boot_error`
    event) render distinctly in the list (⚠ orange entry) and, when opened, show a labeled
    "⚠ Boot error — no playback" panel with the captured error text + URL + UA instead of an empty
    replay. Detected by id prefix in the list (server `summarizeSession` also surfaces `bootError` for
    an inline preview) and by the `boot_error` event in `parseSession`.
- **Key file** (never committed): `C:\Users\georg\.yangyzs\gate\ygate_tank.key` —
  self-provisioned with a random key on first server start; override via `TANK_GATE_KEY`.
  Share a read link as `https://tank.yangyzs.com/replay.html?k=<key>`.
- `data/` is **gitignored** (runtime telemetry only, never committed).

## Gotchas
- **GitHub Pages mixed-version loads can brick the title buttons**: Pages caches
  index.html and every ES module independently (`max-age=600`), so a load near a deploy
  can pair fresh/stale modules → the module graph fails at link time → title renders but
  no listeners bind ("开始游戏 does nothing"). An inline **boot watchdog** in index.html
  (before the module script) detects a missing `window.__foxTankGame` 3 s after
  DOMContentLoaded, auto-reloads once with a `?bust=` query (sessionStorage
  `bk2_boot_retry` prevents loops), then shows a bilingual refresh banner. The
  self-hosted site is immune (`no-store`). Don't rename `__foxTankGame` without
  updating the watchdog.
- `cfg.boss` is required by `forest.buildStage` (reserves its clearing) — every stage
  config must have a `boss`. `boss.hp` in the stage config is **unused**; real boss HP is
  the `ENEMY_SPECS[type].hp`.
- Empty `reinforcementPool` is honored (main.js guards it) → no edge reinforcements; the
  tutorial uses `[]`.
- Map is square; there's no native narrow-rectangle map — "valleys" are faked with rock
  walls inside a square and the player's `mapHalfSize` clamp.
- Headless Chromium runs the game clock slower than wall-time; allow generous timeouts
  when waiting on the ~2.4s stage-clear → garage transition.

## State / open threads
- **Checkpoint respawn:** dying with lives left and hitting 再次出击 (`_retryCurrentStage`)
  keeps the prepositioned defenders you already destroyed **dead** — only the survivors
  respawn (reset to full). Implemented by tagging each spawned enemy with `prepIndex` (its
  index in `cfg.prepositionedEnemies`), snapshotting the dead set on death
  (`lastRunDeadPrep`), and passing it as `_loadStage(idx, true, keepDeadPrep)` which skips
  those indices. The pause-menu 重打本关 and Next-Stage still full-reset (no set).
  NOTE: outposts still fully rebuild on respawn (only enemies are preserved).
- **Cologne (科隆废墟) objective** is ONE large fortified plaza stronghold (中央广场要塞, at z=-50,
  `scale:1.8` / `radius:5.4` / `hpMul:2.0`). Clearing it now triggers the **counterattack defend-phase**
  (`cfg.counterattackDefend`, see below) instead of a quiet boss spawn. The plaza-flanking building row
  was moved up to z=-30 (round 3) so the objective has breathing room. `_createOutpost` honours
  per-outpost `scale`/`radius`/`hpMul`. Placement is headless-validated (item 2, see below).
- **Counterattack defend-phase + friendly arrival (round 3 + round-4 items 6 & 7):** in Cologne,
  `_damageOutpost` routes the plaza kill to the counterattack. **Item 6 gate:** it only fires once the
  plaza is BOTH captured AND cleared of its garrison — `_plazaGarrisonCleared(plaza)` (no living
  non-boss enemy ≤30 u of the plaza; far patrolling stragglers don't block). If defenders still live,
  it sets `_counterattackPending` + shows the interim banner/objective 清剿广场残敌！(and suppresses
  edge reinforcements while pending); a per-frame check in `_updatePlaying` fires `_beginCounterattack`
  the moment the garrison clears. **Item 7 arrival cutscene** (`_beginCounterattack` → sequenced
  `_playCinematicShot` chain, total ≤8s, Space/Esc skips the WHOLE thing via `_defendArrival.aborted`
  → `_defendArrivalFinish` snaps all spawns to final): (1) banner 友军步兵正在赶来 + `_spawnFriendlyDefenders`
  spawns 3 Soviet squads FAR SOUTH (plaza.z+34) that RUN IN to the ring; (2) hold on the southern
  avenue; (3) `_defendArrivalDigIn` → `_digInFriendlies` pops sandbags in sequentially (tiny `_beats`
  scheduler) with dust puffs + plants a red-star **pennant** (`_plantPennant`) per squad; (4)
  `_spawnCounterColumnOnce` (虎王 + 4 escorts at the far south edge, brisk `entrySpeed`) + `反击来袭` banner
  + approach pan. **Legibility (item 7):** friendlies are unmistakably OURS — olive uniforms
  (`faction:'soviet'`), a pulsing GREEN under-ring per squad (`_allyRings`, follows the living centroid),
  a fading 友军 floating label (`_allyLabels`, ~4s), GREEN occlusion silhouettes (`_silMatAlly`, player
  stays blue), and green minimap dots (friendlyInfantry merged into the minimap ally list). **No friendly
  fire** — friendlies live in `friendlyInfantry`, not `this.enemies`, so player HE splash (which iterates
  `this.enemies` + outposts) never touches them; they die only to enemy-TANK overrun. Kill-boss
  clear/retry flow unchanged; all defend + arrival + ally-marker state reset in `_loadStage` via
  `_resetDefendPhase`. Drawn from Cologne-1945 references; evidence/video in the d09d99bd… deliverable
  (`cologne-round4.mp4`, `r4-ev-*`).
- **Mission select:** title screen has a 🎯 选择关卡 button (`btn-mission-select`) that
  expands a 7-button grid (`#mission-list`, one per `STAGE_CONFIGS` stage). Clicking jumps
  straight into that mission via `startCampaignAt(i)`, which pre-fits the tank with
  `min(3, idx)` levels on each upgrade track so later missions (e.g. Cologne, idx 5) are
  playable cold. `startNewCampaign()` is now just `startCampaignAt(0)`.
- **Title showcase camera** is a gentle bounded sway (`Math.sin(clock*0.12)*0.55`), not a
  full continuous orbit — the old `clock*0.25` spin was dizzying.
- Done & live-verified through the public URL: localization, tutorial, 3 on-rails cruises,
  simplified big-font HUD, hosting.
- Changes committed on branch `zh-localization-and-tutorial`; **not pushed** to
  `georgecma/bashful-tank` (pushing main may rebuild its GitHub Pages site) — awaiting
  George's go-ahead.
- Upstream preview pages (`tank-preview.html`, etc.) remain English (secondary 3D gallery).
- Stages 5–9 (the original 5 fronts) keep their original balance/layout; only their HUD
  is simplified and their display numbers shifted.
- Possible follow-ups: on-rails levels could "pause at combat gates" until a group is
  cleared (currently constant-speed with a hold only at the end); support bar is hidden
  rather than removed.
