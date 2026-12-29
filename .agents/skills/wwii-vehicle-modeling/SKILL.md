---
name: wwii-vehicle-modeling
description: >-
  End-to-end research, scale-math, Three.js 3D modeling, recoil rigging, and
  self-review visual QA pipeline for adding or rebuilding historically accurate
  WWII armored vehicles, static emplacements, and support aircraft in Bashful KV-2.
  Use whenever creating, upgrading, or fixing a tank, tank destroyer, SPG,
  artillery emplacement, or WWII aircraft model in this repository.
---

# WWII Vehicle Modeling Pipeline (`Bashful KV-2`)

Follow this 6-stage pipeline whenever adding or rebuilding any WWII armored vehicle, static emplacement, or aircraft in `d:\AGY\fox-tank`. Every rule here comes from real defects encountered and fixed while building the KV-2, Axis roster, StuG III G / StuH 42, FlaK 36 / Karl-Gerät, Il-2M3, and BT-7 Model 1937.

> **Core Principle:** Complete **all self-checks and visual fixes before** asking the user to review. Never present a first-draft model with obvious proportion, barrel, silhouette, or style errors — run the Agent Self-Review Loop (Stage 5) until the rendered screenshots match the real museum photos across all angles.

---

## Stage 1 — Multi-Angle Reference Research & Variant Lock

**Never model from memory or a single photo.**

1. **Lock ONE exact historical variant** before opening code (e.g., `BT-7 Model 1937 conical turret`, `8.8 cm FlaK 36 unshielded`, `StuG III Ausf. G late`). Never blend features across variants (e.g., FlaK 36 recuperators + PaK 43 gun shield).
2. **Collect & visually inspect full-resolution reference views** via browser screenshot + `read_file` (**never rely on tiny Google Image thumbnail grids** — click into the full-res image or blueprint!):
   - **Authoritative 4-View Blueprint** (Side, Top, Front, Rear — e.g., `warhistory.org`, `the-blueprints.com`, `o5m6.de`) to lock exact relative proportions, wheel counts, hatch positions, and engine deck layout.
   - **Dead-on Front Close-Up (Full-Res Museum Photo)** — verifies **H:W stance**, how the tracks meet the frontal armor, glacis/pike-nose planar geometry, driver's hatch visibility under the mantlet, mudguards, and headlamps.
   - **Pure Side Profile** — verifies hull length, road-wheel count/spacing, turret/casemate length-to-height ratio, **exposed barrel overhang past the front nose**, rear deck slope, and exhaust/fuel drum routing.
   - **Top-Down / High 3/4 Overhead** — verifies **true plan-view hull/casemate/turret shape**, obtuse vs. acute nose angles, turret bustle gap ahead of engine deck, radiator grates, and hatch chirality (`+X` Left vs. `-X` Right).
   - **3/4 Rear** — verifies rear transom, bolted access plates, exhaust pipes/mufflers, and stowage.
3. **Cross-check at least 2 museum specimens** (or walkaround + blueprint). Single museum tanks are often missing external parts (e.g., the Khabarovsk BT-7 lacked its twin rear exhaust pipes and arched grille, which Togliatti "112" and Net-Maquettes "781" had).
4. **Go Direct from Reference → 3D Model (Skip 2D SVG Intermediate Drawings):** Drawing manual 2D SVG blueprints introduces double-translation errors and hides 3D compound-angle/shading issues; lock your math table in notes, build directly in Three.js, and verify visually in Chrome.

---

## Stage 2 — Hard Scale & Proportion Math (`1.40 m/u` KV-2 Anchor + Two-Rule Stylized Formula)

Convert real-world millimeter/meter specs into game units **before writing code**. See [references/proportions-and-scale.md](./references/proportions-and-scale.md) for full tables and formulas.

- **Length Anchor (`1.40 m/u`):** Anchored directly to actual `kv2Fox.js` (`6.79 m` hull = `4.85 u`). Normal vehicles & emplacements **must** match true 1:1 length scale relative to the KV-2.
- **The Two-Rule Stylized Scale Formula (IS-2 / IS-3 Rule):**
  1. **Chassis:** Uses the cohesive chunky KV-2 stance (length at `~1.40 m/u`, moderately broadened track/hull width & slightly chunky height so vehicles sit naturally beside KV-2 — while narrow light vehicles like `BT-7`, `T-70M`, and `BA-64B` stay distinctly smaller and sleeker than mediums/heavies!).
  2. **Turret / Casemate:** **ALWAYS preserve the exact historical `L : W : H` ratio** of the real turret or casemate! Never stretch turret width to match a broadened chassis — stretching only width turns teardrop/round turrets (`IS-2`, `IS-3`, `T-34-85`) into unrecognizable sideways pancakes. It is completely fine for `turretL / hullL` to read slightly larger and `turretW / hullW` slightly narrower than reality, just like `IS-2` and `IS-3`.
- **Verify all 5 critical ratios:**
  1. **Front `H : W` Stance** — check hull tub width, track centerline (`trackX`), track width (`trackW`), fender outer width, and belly height (`yBot`). Zero artificial gap between inner hull wall and tracks.
  2. **Hull `L : W` Footprint** — check total hull length vs. width so light/narrow tanks don't look like wide mediums.
  3. **Turret / Casemate `L : H` & Deck Gap** — check turret height vs. length (e.g., BT-7 `~1 : 2.5`) and confirm a realistic deck gap between turret rear and engine grates where historically present.
  4. **Exposed Barrel Length Formula** — **subtract recessed mantlet/cradle length (`~0.40–0.50 m`)** from total `caliber × L` length! Confirm exact muzzle overhang past the front hull nose on a real side profile.
  5. **Gun Shape & Bore** — match stepped/two-section taper (`KwK 43`, `20-K`), muzzle brake style, and **always add a dark recessed hollow bore** (never a flat plugged cylinder).

---

## Stage 3 — Procedural Geometry & Style Cohesion

Build the model in the appropriate ES module (`src/models/axis/*.js` or `src/models/allies/*.js`) starting from [resources/vehicle-model-template.js](./resources/vehicle-model-template.js).

1. **Choose the right geometry primitive & 3D guardrails:**
   - **Flat-sided hulls / tracks / mudguards:** `createSideExtrudeGeo(pointsZY, width)` from `src/models/axis/shared.js`.
   - **Sloped/tapered turrets & casemates:** `createLoftedArmorGeo(bottomXZ, topXZ, height)` from `src/models/axis/shared.js`.
   - **Custom faceted/curved `BufferGeometry` hulls:** Always use an **automatic outward-normal winding helper** (`addOutTri(a, b, c, outHint)` / `addOutQuad` checking `dot((b-a)×(c-a), outHint) >= 0`) so see-through / inverted-normal faces are mathematically impossible!
   - **Compound-sloped flat armor (e.g. IS-3 pike nose, BA-64B faceted armored hull):** Derive all vertices of each flat plate from **one exact plane equation** (`z(x,y) = z0 - kx|x| + ky(y0 - y)`) so plates stay 100% coplanar with zero accidental bend creases.
   - **Integrated cast turret mantlets (`T-34-85`, `IS-2`, `IS-3`):** Sample the mantlet patch **directly from the sculpted turret surface** with crisp dark vertical trunnion shadow slots rather than bolting a protruding box/cylinder onto the forehead.
   - **`ExtrudeGeometry.rotateX(-PI/2)` Z-Sign Gotcha:** Remember `(x, y, z) → (x, z, -y)` — negative 2D shape-`Y` points **forward (`+Z`)**! Always verify forward-pointing hatches/plates!
   - **Continuous curved noses / complex hulls / wings:** Write a dedicated multi-station `BufferGeometry` mesh (like `createBt7FrontNoseGeo` or the structured 35×12 airfoil in `il2.js`) — **never fake a continuous curved glacis with a cylinder** (creates an abrupt step) and **avoid `ExtrudeGeometry` across concave bends** (earcut creates asymmetric triangulation artifacts).
2. **Match the KV-2 Cartoon-Realism Art Bible** — read [references/style-and-materials.md](./references/style-and-materials.md):
   - Use crisp matte/semi-matte `makeStyledMaterial(...)` painted solids and dark recessed `meshMat` vents/slats.
   - **Avoid high-frequency tiled micro-textures** (e.g., fine diamond wire mesh) on small vehicles — they alias in 2.5D top-down view and look busier than the KV-2.
   - **Codebase gotcha:** `makeStyledMaterial()` does **not** forward `map` or `side`. If a material needs a `CanvasTexture` or `THREE.DoubleSide`, construct `new THREE.MeshStandardMaterial(...)` directly (or set `mat.side = THREE.DoubleSide`).
   - Add tactical visual cues for gameplay mechanics (e.g., unmistakable rear blind-spot silhouette on limited-traverse static emplacements like `PaK 40` ±90°).
3. **Never touch `src/models/kv2Fox.js`** — the KV-2 is the finalized scale and style benchmark.

---

## Stage 4 — Rigging, Recoil Physics & Gallery Wiring

1. **Required hierarchy & anchors:**
   - `root` → `hullPivot` / `hullTilt` (pivots at ground/suspension center for 2-axis pitch + roll).
   - `turret` (rotates around `Y` for turreted vehicles; fixed `0` for casemates).
   - `barrelGroup` (child of `turret` or casemate; translates along `-Z` during recoil).
   - `muzzle` (`THREE.Object3D` placed at the **exact** barrel tip, or `twinMuzzles` / `rearMuzzle` for multi-gun vehicles — never fire shells from hull center!).
   - `wheels` array (every road wheel, idler, and sprocket pushed so treads/wheels spin proportionally to movement speed).
2. **Caliber-vs-Weight Recoil & Hit Flinch:**
   - Define `massTons`, `caliberMm`, `barrelKick`, `barrelReturn`, `hullKickVel`, `suspK`, `suspDamp`, and `hitFlinch` scaled to real gun caliber and vehicle weight.
   - Ensure `barrelKick` slides cleanly inside the mantlet without exposing disconnected barrel ends.
   - Collect `flashMats` for warm hit-impact flash **excluding** already-emissive lights (`emissive.getHex() === 0`) so headlights/taillights don't black out after a hit.
3. **Wire the LIVE entity into `tank-preview.html`** (never a stub mock!):
   - Pin the new vehicle near the top of `VEHICLE_ORDER` while under review.
   - Verify `ENEMY_SPECS[key]` guards if the new key is an ally/non-enemy.
   - Confirm **`🔥 Test Fire Recoil`**, **`💥 Test Hit Flinch`**, **`Turret: 0° / 90° Broadside`**, and **`Compare vs KV-2: ON`** all operate on the live entity.

---

## Stage 5 — Mandatory Agent Self-Review Loop (Before Human Review!)

Run this full verification pass **and fix every issue yourself** before presenting the vehicle to the user:

1. **Static Syntax & Sanity Check (Windows PowerShell):**
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File "d:\AGY\fox-tank\.agents\skills\wwii-vehicle-modeling\scripts\check-model-syntax.ps1" -Path "d:\AGY\fox-tank\src\models\..."
   ```
2. **Live Chrome Visual Inspection (`tank-preview.html`, `1440×1050`, Turntable OFF):**
   - Confirm **`0` console errors** and **`0` failed network requests**.
   - Capture and **directly inspect with `read_file`** all 7 shots (comparing side-by-side against your zoomed Stage 1 photos & 4-view blueprint):
     1. **Low/Mid Dead-On Front (Zoomed)** — orbit dead-on to the nose to inspect track-to-glacis junctions, faceted/pike armor flatness, mantlet integration into the turret, driver hatch visibility beneath the mantlet, and **zero see-through faces**.
     2. **3/4 Front** — check frontal armor silhouette, glacis continuity, headlight/hooks, mantlet, open hollow bore, and plush commander seating.
     3. **Side Profile** — compare directly against your Stage 1 side blueprint/photo: check **exposed barrel length past nose**, turret height/length, wheel spacing, fuel drums, and exhaust routing.
     4. **3/4 Rear** — check engine deck grates, exhaust pipes, rear transom, and zero unintended white/untextured patches or see-through backs.
     5. **2.5D Game View** — check top-down casemate/turret `L:W` planform, obtuse vs. acute nose angles, hatch chirality (`+X` Left vs `-X` Right), and gameplay readability.
     6. **`Compare vs KV-2: ON`** (in 2.5D Game View & 3/4 Front) — confirm true 1:1 length scale AND cohesive cartoon-realism art style alongside the KV-2.
     7. **Action Rigging Check** — test **`🔥 Test Fire Recoil`** (at `0°` and `90° Broadside`) and **`💥 Test Hit Flinch`**; verify muzzle flash originates at the exact barrel tip and hull rocks directionally.
3. **Check against [references/lessons-learned-pitfalls.md](./references/lessons-learned-pitfalls.md):**
   - If *any* proportion, barrel length, normal, symmetry, or style mismatch shows up in the screenshots, **fix it immediately and re-shoot** until all 6 checks pass cleanly.

---

## Stage 6 — Human Sign-Off & Gameplay Integration

Only **after** Stage 5 passes completely:
1. Present the user a concise summary of exact dimensions (`m` → game units), key reference features implemented, and the direct link to `http://localhost:8080/tank-preview.html` (with `Compare vs KV-2: ON`).
2. Wait for the user's approval on the preview before wiring the vehicle into `stageData.js`, `main.js`, or `supportSystem.js` (and never commit/push until requested).

---

## Reference Index

- [references/proportions-and-scale.md](./references/proportions-and-scale.md) — Exact `1.65 m/unit` conversion math, exposed barrel formula, benchmark vehicles, and aircraft scale/modeling rules.
- [references/style-and-materials.md](./references/style-and-materials.md) — KV-2 cartoon-realism style guide, approved material/camo patterns, and Three.js gotchas.
- [references/lessons-learned-pitfalls.md](./references/lessons-learned-pitfalls.md) — Historical defect post-mortem checklist from KV-2, German Batch 1, StuG III G, FlaK 88 / Karl-Gerät, BT-7, and Il-2M3.
- [resources/vehicle-spec-sheet.md](./resources/vehicle-spec-sheet.md) — Pre-modeling historical spec template.
- [resources/vehicle-model-template.js](./resources/vehicle-model-template.js) — Starter Three.js vehicle builder + recoil/flinch boilerplate.
- [scripts/check-model-syntax.ps1](./scripts/check-model-syntax.ps1) — Fast Windows PowerShell syntax, brace/paren balance, and material-gotcha checker.
