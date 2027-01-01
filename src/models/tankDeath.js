/**
 * Hit-location-dependent tank death selection.
 *
 * George's ask: an enemy tank's death should read differently depending on *where* and
 * *how* it was killed, instead of one universal explosion. Four approved deaths:
 *   - 'cookoff'  — ammunition cook-off: turret blown off & flung, tall fireball, burning hull.
 *   - 'burning'  — engine/fuel fire: hull stops, flames + dark smoke column, chars out, smolders.
 *   - 'bail'     — knocked out, non-catastrophic: lurch + light grey smoke, plush crew scampers off.
 *   - 'breakup'  — overwhelming damage: hull ruptures into chunky debris + persistent fragments.
 *   - 'instant'  — the original one-shot cartoon explosion (soft / unarmored statics keep this).
 *
 * The FX + wreck lifecycle live in combat.js (CombatSystem.spawnTankDeath); THIS module only
 * owns the DECLARATIVE, tunable SELECTION TABLE so weights live in one place.
 */

export const DEATH = {
  COOKOFF: 'cookoff',
  BURNING: 'burning',
  BAIL: 'bail',
  BREAKUP: 'breakup',
  INSTANT: 'instant',
};

/**
 * All tuning in one spot. `weights` are per armor-facing zone (front/side/rear + top/none
 * fallbacks for armored vehicles); each is a relative weight for a weighted random pick.
 * The forced rules (soft target, boss, super-HE, massive/low finish) run before the table.
 *
 * `finishMargin = (finalDamage - hpBeforeHit) / maxHp` — how far the killing blow OVERSHOT
 * the remaining hp, as a fraction of the unit's full health. This matches George's wording
 * ("finalDamage barely exceeded remaining hp" = low margin) and keeps BREAKUP genuinely rare:
 * a normal 2-shot finish overshoots by well under `breakupMargin`, only a single overwhelming
 * blow (or super-HE / boss) ruptures the hull. (Using the raw finalDamage/hp RATIO instead
 * would fire breakup on nearly every multi-shot kill, since the last shot always dwarfs the
 * sliver of hp left — not the rare spectacle we want.)
 */
export const DEATH_TUNING = {
  breakupMargin: 0.55, // killing blow overshoots by >55% of max hp → hull breakup (rare, spectacular)
  lowFinishMargin: 0.12, // barely finished it → favors a knocked-out crew bail
  lowFinishBailBoost: 1.7, // low-margin kills multiply bail weight by this…
  lowFinishCookoffCut: 0.45, // …and scale cookoff down (a weak finisher rarely cooks off ammo)
  weights: {
    rear: { cookoff: 0.4, burning: 0.5, bail: 0.1 }, // rear pens love catastrophic cook-off
    side: { cookoff: 0.18, burning: 0.57, bail: 0.25 },
    front: { cookoff: 0.03, burning: 0.52, bail: 0.45 }, // frontal kills: crew often just bails
    top: { cookoff: 0.12, burning: 0.58, bail: 0.3 }, // off-map air/rocket roof kill
    none: { cookoff: 0.15, burning: 0.55, bail: 0.3 }, // rammed / unzoned armored kill
  },
};

/**
 * Picks a death type for a *killed* enemy. Pure + deterministic given its rng draw.
 *
 * @param {object} info
 * @param {string} info.zone     front|side|rear|top|none (from resolveEnemyDirectionalHit)
 * @param {string} info.tier     none|light|medium|heavy|super
 * @param {number} info.finalDamage  the killing blow's post-armor damage
 * @param {number} info.hpBefore     enemy hp immediately before the killing blow
 * @param {number} info.maxHp        enemy max hp
 * @param {boolean} info.isBoss      boss (or star-fort core) → always breakup (upgraded big death)
 * @param {boolean} info.isSuperHE   super-HE kill → always breakup
 * @param {function} [rng]        injectable RNG for tests (defaults Math.random)
 * @returns {string} one of DEATH.*
 */
export function chooseTankDeath(info, rng = Math.random) {
  const { zone = 'none', tier = 'none', finalDamage = 0, hpBefore = 1, maxHp = 1 } = info || {};

  // Soft / unarmored targets (MG nests, PaK/FlaK, trucks, nebelwerfer, scout cars) keep the
  // original instant explosion — don't over-engineer statics. Bosses override below.
  if (!info.isBoss && (tier === 'none' || tier === 'light')) return DEATH.INSTANT;

  // Overwhelming / scripted spectacles.
  if (info.isBoss) return DEATH.BREAKUP;
  if (info.isSuperHE) return DEATH.BREAKUP;

  const finishMargin = (finalDamage - hpBefore) / Math.max(1, maxHp);
  const T = DEATH_TUNING;
  if (finishMargin >= T.breakupMargin) return DEATH.BREAKUP;

  const base = T.weights[zone] || T.weights.none;
  const w = { cookoff: base.cookoff, burning: base.burning, bail: base.bail };
  if (finishMargin <= T.lowFinishMargin) {
    w.bail *= T.lowFinishBailBoost;
    w.cookoff *= T.lowFinishCookoffCut;
  }

  const total = w.cookoff + w.burning + w.bail;
  let r = rng() * total;
  if ((r -= w.cookoff) < 0) return DEATH.COOKOFF;
  if ((r -= w.burning) < 0) return DEATH.BURNING;
  return DEATH.BAIL;
}
