import * as THREE from 'three';

/**
 * Shared lightweight tactical waypoint router for Historic Battles.
 * Guides BOTH Soviet allied tanks and German panzers cleanly through narrow
 * Anti-Tank Ditch assault breaches (and gently prefers nearby paved Railway
 * level crossings when convenient, while allowing direct berm traversal!).
 *
 * Returns `{ point: THREE.Vector3, isRouting: boolean }` so callers always use
 * a tight waypoint arrival threshold when punching through a breach!
 */
export function routeAroundBattleObstacles(pos, destPos, mapCfg, dynamicBreachesZ = null) {
  if (!mapCfg || !destPos) return { point: destPos, isRouting: false };

  // 1. Anti-Tank Ditch breach router (hard impassable barrier with designated + dynamically collapsed breach Z coords)
  //    Stays active all the way across [ditchX - 6.5, ditchX + 6.5] so tanks NEVER steer early
  //    into the solid ditch walls!
  if (mapCfg.atDitchNav) {
    const { x: ditchX, breachesZ: baseBreachesZ, zMin, zMax } = mapCfg.atDitchNav;
    const breachesZ =
      dynamicBreachesZ && dynamicBreachesZ.length > 0 ? dynamicBreachesZ : baseBreachesZ;
    const crossingEtoW = pos.x > ditchX - 6.5 && destPos.x < ditchX - 6.5;
    const crossingWtoE = pos.x < ditchX + 6.5 && destPos.x > ditchX + 6.5;
    const zRelevant =
      (pos.z >= zMin - 10 && pos.z <= zMax + 10) ||
      (destPos.z >= zMin - 10 && destPos.z <= zMax + 10);

    if ((crossingEtoW || crossingWtoE) && zRelevant) {
      let bestZ = breachesZ[0];
      let bestCost = Infinity;
      for (const bz of breachesZ) {
        const cost = Math.abs(pos.z - bz) + Math.abs(destPos.z - bz) * 0.45;
        if (cost < bestCost) {
          bestCost = cost;
          bestZ = bz;
        }
      }
      const onApproachSide = crossingEtoW ? pos.x > ditchX + 5.0 : pos.x < ditchX - 5.0;
      if (onApproachSide && Math.abs(pos.z - bestZ) > 4.2) {
        const approachX = crossingEtoW ? ditchX + 10.0 : ditchX - 10.0;
        return { point: new THREE.Vector3(approachX, 0, bestZ), isRouting: true };
      }
      // Aligned or inside the breach throat — punch straight through to the exit apron!
      const exitX = crossingEtoW ? ditchX - 11.0 : ditchX + 11.0;
      return { point: new THREE.Vector3(exitX, 0, bestZ), isRouting: true };
    }
  }

  // 2. Soft Railway Level Crossing preference: the railway embankment is now a climbable
  //    gravel speed bump (0.45x), so only steer toward a paved level crossing if one is nearby
  //    (< 22u detour) — otherwise tanks can heroically crest right over the embankment!
  if (mapCfg.railwayEmbankment && mapCfg.railwayEmbankment.crossings?.length) {
    const rail = mapCfg.railwayEmbankment;
    const [x1, z1] = rail.start;
    const [x2, z2] = rail.end;
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;
    const sidePos = (pos.x - x1) * nx + (pos.z - z1) * nz;
    const sideDest = (destPos.x - x1) * nx + (destPos.z - z1) * nz;

    if ((sidePos > 4.5 && sideDest < -4.5) || (sidePos < -4.5 && sideDest > 4.5)) {
      const directDist = Math.hypot(destPos.x - pos.x, destPos.z - pos.z);
      let bestCross = null;
      let bestViaDist = Infinity;
      for (const c of rail.crossings) {
        const cx = x1 + dx * c.t;
        const cz = z1 + dz * c.t;
        const viaDist = Math.hypot(pos.x - cx, pos.z - cz) + Math.hypot(destPos.x - cx, destPos.z - cz);
        if (viaDist < bestViaDist) {
          bestViaDist = viaDist;
          bestCross = { x: cx, z: cz, halfGap: c.halfGap || 8 };
        }
      }
      if (bestCross && bestViaDist - directDist < 22) {
        const alongPos = (pos.x - bestCross.x) * ux + (pos.z - bestCross.z) * uz;
        if (Math.abs(alongPos) > bestCross.halfGap * 0.68) {
          const sign = sidePos >= 0 ? 1 : -1;
          return {
            point: new THREE.Vector3(bestCross.x + nx * sign * 8.0, 0, bestCross.z + nz * sign * 8.0),
            isRouting: true,
          };
        }
        const exitSign = sidePos >= 0 ? -1 : 1;
        return {
          point: new THREE.Vector3(bestCross.x + nx * exitSign * 8.0, 0, bestCross.z + nz * exitSign * 8.0),
          isRouting: true,
        };
      }
    }
  }

  return { point: destPos, isRouting: false };
}
