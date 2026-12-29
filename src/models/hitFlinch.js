import * as THREE from 'three';

/**
 * Unified Hit-Flinch, Armor Impact Flash & Plush Commander Ducking system shared
 * across all 4 vehicle/emplacement classes:
 *   1. KV2FoxTank (Player hero — keeps signature Bashful Fox ear-flop + ricochet)
 *   2. AlliedBt7Entity (BT-7 cavalry escort)
 *   3. SovietUnitEntity (All 18 Soviet tanks, TDs, SPGs, SPAAGs & emplacements)
 *   4. EnemyEntity (All 31 German vehicles, bosses & fortified emplacements)
 *
 * Design locked with user:
 *   - Universal 3-part hit reaction: Weight-scaled tilt + warm armor flash + commander duck
 *   - Armor/metal ONLY flashes (plush commander fur & headgear stay natural color!)
 *   - Static emplacements keep their dirt/sandbag/concrete pit grounded while only the
 *     gun/carriage jolts & flashes and the gunner ducks cleanly behind the shield.
 */

export const HIT_FLASH_DURATION = 0.22;
export const HIT_FLASH_RGB = [0.9, 0.32, 0.12];
export const COMMANDER_DUCK_DURATION = 0.58;

/**
 * Marks a plush commander root group so armor-flash collection skips its fur/headgear
 * and unified commander-ducking can discover & animate it automatically.
 */
export function tagCommanderRoot(obj) {
  if (obj) {
    obj.userData = obj.userData || {};
    obj.userData.isCommanderHead = true;
  }
  return obj;
}

/**
 * Walks `rootObj` and returns every unique non-emissive armor/metal material,
 * strictly excluding:
 *   - Already-emissive materials (headlamps, taillights, lit beacons)
 *   - Any material used anywhere inside a tagged plush commander subtree
 */
export function collectArmorFlashMaterials(rootObj) {
  if (!rootObj) return [];

  // First pass: collect every material referenced inside any commander subtree
  const excludedMats = new Set();
  const markExcluded = (node, insideCommander) => {
    const isCmd = insideCommander || !!(node.userData && node.userData.isCommanderHead);
    if (isCmd && node.isMesh && node.material) {
      if (Array.isArray(node.material)) {
        for (const m of node.material) excludedMats.add(m);
      } else {
        excludedMats.add(node.material);
      }
    }
    if (node.children) {
      for (const child of node.children) markExcluded(child, isCmd);
    }
  };
  markExcluded(rootObj, false);

  // Second pass: collect non-emissive armor/metal materials outside commander subtrees
  const matSet = new Set();
  const visit = (node) => {
    if (node.userData && node.userData.isCommanderHead) return;
    if (node.isMesh && node.material) {
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of mats) {
        if (m && m.emissive && m.emissive.getHex() === 0 && !excludedMats.has(m)) {
          // makeStyledMaterial defaults emissiveIntensity=0, which mutes emissive.setRGB!
          // Enabling emissiveIntensity=1 with black emissive (0x000000) is a visual no-op at rest
          // and guarantees identical bright armor impact flash across Soviet & German materials.
          if (m.emissiveIntensity === 0) m.emissiveIntensity = 1;
          matSet.add(m);
        }
      }
    }
    if (node.children) {
      for (const child of node.children) visit(child);
    }
  };
  visit(rootObj);
  return Array.from(matSet);
}

/**
 * Discovers all tagged plush commander roots under `rootObj` and snapshots their
 * resting pose so every commander ducks smoothly on hit and sways gently at idle.
 */
export function discoverCommanders(rootObj) {
  const list = [];
  if (!rootObj) return list;
  const visit = (node) => {
    if (node.userData && node.userData.isCommanderHead) {
      const s = node.scale ? Math.max(0.55, Math.min(1.35, node.scale.y || 1)) : 1;
      list.push({
        obj: node,
        baseY: node.position.y,
        baseRotX: node.rotation.x,
        baseRotY: node.rotation.y,
        duckDrop: 0.19 * s,
        phase: list.length * 1.37,
      });
      return; // don't nest commander inside commander
    }
    if (node.children) {
      for (const child of node.children) visit(child);
    }
  };
  visit(rootObj);
  return list;
}

/**
 * Sets up the `hullTilt` pivot group:
 *   - Mobile vehicles (`groundedPit = false`): wraps ALL `root` children so the whole
 *     chassis rocks naturally on its suspension.
 *   - Static emplacements (`groundedPit = true`): leaves dirt/sandbags/concrete grounded
 *     on `root`, and wraps ONLY `turret` inside `hullTilt` so the gun carriage jolts &
 *     flashes while the fortification stays planted firmly on the terrain!
 *
 * Returns `{ hullTilt, flashScope }` where `flashScope` is the subtree whose armor
 * materials should flash on hit.
 */
export function setupUnifiedTiltRig(root, turret, { groundedPit = false } = {}) {
  const hullTilt = new THREE.Group();

  if (groundedPit && turret && turret.parent === root) {
    hullTilt.position.copy(turret.position);
    root.remove(turret);
    turret.position.set(0, 0, 0);
    hullTilt.add(turret);
    root.add(hullTilt);
    return { hullTilt, flashScope: turret };
  }

  while (root.children.length > 0) {
    hullTilt.add(root.children[0]);
  }
  root.add(hullTilt);
  return { hullTilt, flashScope: hullTilt };
}

/**
 * Advances unified warm orange-red armor impact flash (`HIT_FLASH_DURATION`, `HIT_FLASH_RGB`).
 * Returns the remaining flash timer.
 */
export function updateArmorHitFlash(flashMats, hitFlash, dt) {
  if (!flashMats || flashMats.length === 0) return Math.max(0, hitFlash - dt);

  if (hitFlash > 0) {
    const next = Math.max(0, hitFlash - dt);
    const v = next / HIT_FLASH_DURATION;
    const r = v * HIT_FLASH_RGB[0];
    const g = v * HIT_FLASH_RGB[1];
    const b = v * HIT_FLASH_RGB[2];
    for (const m of flashMats) {
      m.emissive.setRGB(r, g, b);
    }
    return next;
  }

  if (flashMats[0].emissive.r > 0.001 || flashMats[0].emissive.g > 0.001 || flashMats[0].emissive.b > 0.001) {
    for (const m of flashMats) {
      m.emissive.setRGB(0, 0, 0);
    }
  }
  return 0;
}

/**
 * Animates every discovered plush commander:
 *   - On hit (`duckTimer > 0`): ducks smoothly downward into hatch / behind shield
 *     and tilts forward (+0.26 rad cringe).
 *   - On fire (`fireTimer > 0`): slight brace recoil lean (-0.14 rad).
 *   - At idle: gentle KV-2-style breathing bob + alert head sway.
 */
export function updateCommandersAnim(commanders, dt, animClock, duckTimer, fireTimer = 0) {
  if (!commanders || commanders.length === 0) return;
  const fLerp = 1 - Math.exp(-15 * dt);
  for (const c of commanders) {
    let targetY = c.baseY + Math.sin(animClock * 2.4 + c.phase) * 0.012;
    let targetPitch = c.baseRotX;
    const targetYaw = c.baseRotY + Math.sin(animClock * 1.45 + c.phase) * 0.11;

    if (duckTimer > 0) {
      targetY = c.baseY - c.duckDrop;
      targetPitch = c.baseRotX + 0.26;
    } else if (fireTimer > 0) {
      targetY = c.baseY - c.duckDrop * 0.22;
      targetPitch = c.baseRotX - 0.14;
    }

    c.obj.position.y += (targetY - c.obj.position.y) * fLerp;
    c.obj.rotation.x += (targetPitch - c.obj.rotation.x) * fLerp;
    c.obj.rotation.y += (targetYaw - c.obj.rotation.y) * fLerp;
  }
}
