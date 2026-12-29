# Bashful KV-2 — Context

_Living doc. Agents: read on arrival, keep current. A map of what is, not a log._

## Purpose
A 2.5D top-down cartoon WWII tank game (a bashful plush fox commands a Soviet KV-2 vs.
plush-animal "critter" German tanks). Pure static, **zero build step** — Three.js is
vendored, assets are procedural. Runs directly in a browser.

This fork is maintained for George: **UI fully localized to Simplified Chinese** and a
gentle **Rookie Valley** tutorial added as the new first mission. Self-hosted at
https://tank.yangyzs.com (also upstream on GitHub Pages).

## Shape
- `index.html` — all HUD/overlay DOM + title screen (now zh-CN). Boots `src/main.js`.
- `src/main.js` — `BashfulKV2Game` orchestrator: input, stage load, boss/ambush spawn,
  combat resolution, HUD updates. Exposed as `window.__foxTankGame` (handy for testing).
- `src/world/stageData.js` — `STAGE_CONFIGS` array: pure data per stage (roads, outposts,
  prepositioned enemies, boss, playerStart). **This is where missions are authored.**
- `src/world/forest.js` — builds a stage from its config (ground, roads, perimeter wall,
  rocks, trees, outposts). Re-exports `STAGE_CONFIGS`. Player is clamped to a **square**
  `mapHalfSize`; rocks are impassable + non-destructible; trees/fences/sandbags/hedgehogs
  are ram-smashable.
- `src/models/enemies.js` — `ENEMY_SPECS` (stats), model-builder `switch`, armor/weight
  tables. `isBoss` lives on the **spec**, not the stage config.
- `src/ui/hud.js`, `src/gameplay/{combat,supportSystem}.js`, `src/audio/*` — HUD, combat
  math, off-map support (BT-7/Il-2/Katyusha), Web-Audio/MIDI music.
- `server.cjs` — our dependency-free static server on **:4133** (untracked local infra,
  not part of the upstream game). `tank-site-boot.vbs` launches it hidden at logon.

## Run / test
- Local: `node server.cjs` then open http://localhost:4133/ (or upstream `play.bat`).
- Quick logic/visual smoke via Playwright (use `../trip-planner/node_modules` build):
  load the page, `window.__foxTankGame` is the game; `_damageOutpost(op, 1e6)` clears an
  outpost (spawns boss), `_damageEnemy(e, 1e6, {sourceKind:'none'})` kills with full dmg.

## Decisions & constraints
- **6 stages now** = Rookie Valley tutorial (array index 0) + the original 5 combat
  fronts (shifted to 2–6). Engine reads `STAGE_CONFIGS.length`, so counts auto-adjust.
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

## Gotchas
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
- Done & live-verified end-to-end through the public URL: tutorial, localization, hosting.
- Changes committed on branch `zh-localization-and-tutorial`; **not pushed** to
  `georgecma/bashful-tank` (pushing main may rebuild its GitHub Pages site) — awaiting
  George's go-ahead.
- Upstream preview pages (`tank-preview.html`, etc.) remain English (secondary 3D gallery).
- Only the tutorial was added this round; stages 2–6 were intentionally left unchanged.
