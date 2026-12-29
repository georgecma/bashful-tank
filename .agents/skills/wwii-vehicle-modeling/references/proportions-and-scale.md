# Proportions, Scale Math & Aircraft Modeling Reference

## 1. Global Game Scale (Anchored to ACTUAL `kv2Fox.js` Measurements!)

All normal vehicles and static emplacements in *Bashful KV-2* must be scaled directly to the **actual rendered geometry** of **`src/models/kv2Fox.js`** (the finalized KV-2 hero benchmark), NOT a theoretical number:

- **Actual `kv2Fox.js` KV-2 (real `6.79 m L × 3.32 m W × 3.25 m H`):**
  - **Hull Length:** `4.85 u` (`fenders 4.78 u`, mudguard-to-mudguard `4.92 u` → **`~1.40 m/u`**)
  - **Outer Width:** `3.55 u` (`hull tub 2.52 u`, `trackX = 1.47`, `trackW = 0.58`, fenders `±1.82` → cartoon-realism broad stance!)
  - **Hull Deck Height:** `1.48 u` (`trackTopY = 1.01 u`)
  - **Total Height (Turret Roof):** `3.26 u` (`~1.00 m/u` vertically on KV-2; normal tanks with lower turrets scale `~0.80–0.85×` of KV-2 height → `2.45–2.66 u`!)

Always verify new models directly beside `KV-2` via **`Compare vs KV-2: ON`** in `tank-preview.html`:
- Same-chassis heavies (`KV-1`, `SU-152`, `IS-2`, `ISU-152`, `6.75–6.79 m`) MUST match KV-2's `~4.82–4.85 u` hull length, `~3.28–3.52 u` width, `~1.40–1.48 u` hull deck, and `~0.98–1.01 u` track height!
- Mediums (`T-34-76`, `T-34-85`, `SU-85`, `6.10 m`) MUST be `~90%` of KV-2 (`~4.36 u L × ~3.16 u W × ~2.38–2.64 u H`, hull deck `~1.34 u`).

### Verified Benchmark Reference Table

| Vehicle / Asset | Real L × W × H (m) | Actual Game Units (L × W × H) | Key Silhouette Ratio |
| :--- | :--- | :--- | :--- |
| **KV-2 (M1940)** *(Actual Benchmark)* | `6.79 × 3.32 × 3.25` | `4.85 × 3.55 × 3.26` | Hull deck `1.48 u`, track top `1.01 u`, towering boxy turret |
| **KV-1 (M1941)** | `6.75 × 3.32 × 2.71` | `4.82 × 3.52 × 2.66` | Same chassis as KV-2 (`deck 1.46 u`), lower welded turret |
| **IS-2 (M1944)** | `6.77 × 3.09 × 2.73` | `4.86 × 3.30 × 2.32` | Straight sloped glacis, true-ratio teardrop turret (`2.58 × 2.22`), long 122 mm |
| **IS-3 (M1945)** | `6.90 × 3.15 × 2.45` | `4.90 × 3.28 × 2.06` | Coplanar 2-plate obtuse pike nose, exact-ratio frying-pan dome (`2.70 × 2.36 × 0.73`) |
| **T-34-76 / T-34-85** | `6.10 × 3.00 × 2.60–2.72` | `4.36 × 3.16 × 2.52–2.64` | 90% of KV-2; low bulbous egg-shaped 3-man turret on T-34-85 |
| **Panther Ausf. G** | `6.87 × 3.27 × 2.99` | `4.36 × 2.94 × 2.45` | Hull deck `1.46 u`, steep 55° glacis |
| **BT-7 (Model 1937)** | `5.66 × 2.29 × 2.42` | `3.43 × 1.41 × 1.51` | Tall narrow light cavalry stance (`H:W = 1.07:1`) |
| **Il-2M3 "Shturmovik"** | `11.65 L × 14.60 Span` | `7.05 L × 8.85 Span` | Swept-back arrow-wing, 4.7° dihedral |

> **Two-Rule Stylized Scale Formula (IS-2 / IS-3 Lesson):** Because KV-2's chassis is stylized wider (`~0.95 m/u` width vs `1.40 m/u` length), heavy/medium hulls broaden their chassis slightly to match KV-2's chunky stance — **but turrets and casemates ALWAYS keep their exact real-world `L : W : H` ratio** (e.g., IS-3 turret `2.70 L × 2.36 W × 0.73 H` = exact Okolelov `1.144 : 1.000 : 0.309`) so iconic shapes stay 100% recognizable! Light vehicles (`BT-7`, `T-70M`, `SU-76M`, `ZSU-37`, `BA-64B`) should stay noticeably more compact & nimble beside KV-2 while keeping readable tracks and open-top details.

> **Boss Scaling Exception:** Stage bosses (e.g., Tiger II, Sturmtiger, Maus, E 100, P. 1000 Ratte) may be scaled up modestly to stand out as bosses in gameplay, while keeping `trueScale: true` accurate in `tank-preview.html` and keeping their internal proportions (`L:W:H`, turret-to-hull, barrel-to-hull) historically faithful.

---

## 2. The 5 Critical Proportion Checks

### A. Front Stance (`H : W`) & Track Clearance
- Measure **central hull width** separately from **outer track/fender width**:
  - Example (BT-7): hull `±0.44` (`0.88`), tracks centered at `trackX = 0.56` with `trackW = 0.21` (inner track face `0.455` sits flush to hull `0.44` with zero daylight gap!), fenders `±0.705` (total `W = 1.41`), total height `1.51` → exact `1.07 : 1` tall narrow stance.
- Always check **belly ground clearance** (`yBot`) on a dead-on front photo — Christie tanks (BT-7) sit notably higher off the ground (`yBot = 0.30`) than low-slung German torsion-bar tanks.

### B. Frontal Chassis Profile (Stepped vs. Continuous Slope)
- Distinguish sharply between:
  - **Stepped glacis** (KV-2, Pz. III, Pz. IV, Tiger I): distinct lower nose, horizontal or shallow glacis deck, vertical driver's plate.
  - **Continuous sloped glacis** (Panther, Tiger II, T-34, BT-7): unbroken plane from driver visor down into the prow.
- For curved continuous prows (like BT-7's Christie boat-nose), use a **tangent-continuous multi-station lofted `BufferGeometry`** — never stick a horizontal cylinder onto a sloped box, which leaves an obvious seam/step.

### C. Turret & Casemate Planform + Deck Gap
- **Always inspect a top-down / high overhead photo** before choosing polygon vertices:
  - `StuG III Ausf. G`: **rectangular** top-down superstructure with **angled cheek protrusions** flanking the *Saukopf* mantlet — **NOT** a hexagon!
  - `Tiger II (Henschel)`: long, narrow, steeply sloped sides & wedge front — distinct from the horseshoe-shaped vertical-sided `Tiger I`.
  - `BT-7 Model 1937`: low-profile conical turret (`height 0.41`, `length ~1.03`, `~1 : 2.5` H:L) with a clear visible gap between the turret rear bustle and the rear engine deck grates.

### D. Exposed Barrel Length Formula (Critical!)
A gun's caliber designation (`L/46`, `L/56`, `L/70`, `L/71`) is **total bore + breech length**, NOT the length protruding outside the mantlet!

$$\text{exposedLength (m)} \approx (\text{caliber\_m} \times L) - \text{recessedBreech\_m}$$

Where $\text{recessedBreech\_m} \approx 0.40\text{–}0.55\text{ m}$ for light/medium guns and $0.60\text{–}0.85\text{ m}$ for heavy/long guns.

- **Example (`BT-7` 45 mm 20-K L/46):**
  - Total barrel = $0.045 \times 46 = 2.07\text{ m}$
  - Recessed in mantlet/cradle $\approx 0.45\text{ m}$
  - Exposed ahead of mantlet face $\approx 1.62\text{ m} = 0.98\text{ u}$ (**28.6%** of the `5.66 m` hull) → muzzle stops just `~0.19 u` past the front Christie nose tip!
- **Cross-check relative barrel lengths across tiers:** e.g., verify `E 100` (`15 cm L/38`) vs. `E 75` (`12.8 cm L/55`), `StuH 42` (`10.5 cm L/28` short/stout) vs. `StuG III G` (`7.5 cm L/48` slender/long).
- **Barrel Step & Taper:** Check whether the real gun has a single tapered tube, a heavy recuperator sleeve (`BT-7`), or a distinct **two-section stepped barrel** (`Tiger II` 8.8 cm KwK 43 — not a random raised band in the middle!).

### E. Emplacement & Multi-Gun Orientation Rules
- **Verify firing direction (+Z):** Ensure gun/mortar faces **forward (+Z)** away from the engine deck (`Karl-Gerät` lesson!).
- **Verify exposed mechanisms:** Open gun carriages (`FlaK 36`, `PaK 40`, `Karl-Gerät`) must expose trunnions/elevation gear on the sides rather than burying them in solid boxes.
- **Tactical blind-spot readability:** Static guns with limited traverse (`PaK 40` ±90°, `MG 42` ±135°) should have an unmistakable horseshoe parapet / open rear so players immediately spot safe flanking angles.

---

## 3. Bonus Reference: WWII Aircraft Modeling (Il-2M3 Lessons)

When modeling support aircraft (such as the Ilyushin Il-2M3 *Shturmovik* in `src/models/allies/il2.js`):

1. **1:1 Scale vs. KV-2:** Use the same `1.65 m/unit` conversion so the aircraft feels dramatic and realistic sweeping across the forest (`14.60 m` wingspan = `8.85 u`, `11.65 m` length = `7.05 u`).
2. **Never Use `ExtrudeGeometry` for Swept/Tapered Dihedral Wings:**
   - `THREE.ExtrudeGeometry` uses earcut triangulation, which triangulates left and right concave trailing-edge bends **asymmetrically** — creating a visible polygon step/kink on one wing when dihedral is applied!
   - **Solution:** Build a **structured parametric airfoil grid** (e.g., 35 spanwise stations × 12 chordwise stations mirrored identically across `x = 0`) with smooth C1 elliptical wingtips and exact dihedral lift applied symmetrically to both halves (`0` mirror mismatches).
3. **Top / Bottom Camo Split (Strictly by `Y`, Never `LatheGeometry` Side Split!):**
   - Rotating a `LatheGeometry` around `Z` can accidentally split colors left/right instead of top/bottom!
   - **Solution:** Use a dedicated split helper (`buildTopBottomSplitMesh`) that classifies triangles strictly by post-rotation `y >= splitY` (upper VVS olive/charcoal camo) vs. `y < splitY` (underbelly AMT-7 sky-blue).
4. **Wing Insignia on Dihedral Surfaces:**
   - Floating `PlaneGeometry` decals clip or disappear on curved/dihedral wings.
   - **Solution:** Bake crisp white-bordered insignias (e.g., Soviet Red Stars) directly into a 1:1 UV-mapped upper-wing `CanvasTexture` (`1024×256`), guaranteeing zero z-fighting and exact alignment across dihedral bends.
5. **Cockpit & Silhouette Proportions:**
   - Check overhead + side photos carefully so canopies stay sleek and narrow (not oversized bubble canopies), and include signature underwing silhouettes (teardrop landing gear pods, wing cannons with muzzle flash anchors, underwing rockets, chin radiator, and spinning prop disc).
