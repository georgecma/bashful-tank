/**
 * Renders the Pre-Battle Historical Reconnaissance Briefing UI and draws
 * an annotated WWII Staff Tactical Minimap directly from the battle config.
 */

function drawBriefingArrow(ctx, x1, y1, x2, y2, color, dashed = false) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.6;
  if (dashed) ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);

  const ang = Math.atan2(y2 - y1, x2 - x1);
  const head = 9;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - Math.cos(ang - 0.45) * head, y2 - Math.sin(ang - 0.45) * head);
  ctx.lineTo(x2 - Math.cos(ang + 0.45) * head, y2 - Math.sin(ang + 0.45) * head);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawBriefingTacticalMap(canvas, battleCfg) {
  if (!canvas || !battleCfg) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const map = battleCfg.map;
  const half = map.mapHalfSize;
  const toX = (wx) => ((wx + half) / (half * 2)) * w;
  const toY = (wz) => ((wz + half) / (half * 2)) * h;
  const toR = (wr) => (wr / (half * 2)) * w;

  // Parchment-tinted WWII steppe map backdrop
  ctx.fillStyle = '#3b4228';
  ctx.fillRect(0, 0, w, h);

  // Subtle tactical grid & coordinates
  ctx.strokeStyle = 'rgba(245, 232, 192, 0.1)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const p = (w / 4) * i;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, h);
    ctx.moveTo(0, p);
    ctx.lineTo(w, p);
    ctx.stroke();
  }

  // Hill 252.2 elevation contours
  if (map.hillContours) {
    for (const c of map.hillContours) {
      ctx.fillStyle = 'rgba(136, 146, 74, 0.32)';
      ctx.strokeStyle = 'rgba(222, 206, 142, 0.48)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(toX(c.x), toY(c.z), toR(c.rx), toR(c.rz), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Dirt road network
  if (map.roads) {
    ctx.strokeStyle = 'rgba(218, 192, 138, 0.35)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const poly of map.roads) {
      ctx.beginPath();
      for (let i = 0; i < poly.length; i++) {
        const rx = toX(poly[i][0]);
        const ry = toY(poly[i][1]);
        if (i === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.stroke();
    }
  }

  // Psel River northern flank
  if (map.riverBarrier) {
    const rb = map.riverBarrier;
    ctx.strokeStyle = '#3d86a8';
    ctx.lineWidth = Math.max(8, toR(rb.width));
    ctx.beginPath();
    for (let x = -half; x <= half; x += 6) {
      const rz = rb.baseZ + Math.sin(x * rb.freq) * rb.amp;
      if (x === -half) ctx.moveTo(toX(x), toY(rz));
      else ctx.lineTo(toX(x), toY(rz));
    }
    ctx.stroke();

    ctx.fillStyle = '#c8f0ff';
    ctx.font = '800 10px "Trebuchet MS", sans-serif';
    ctx.fillText('PSEL RIVER', toX(-12), toY(rb.baseZ) + 4);
  }

  // Belgorod–Prokhorovka Railway Embankment
  if (map.railwayEmbankment) {
    const rail = map.railwayEmbankment;
    ctx.save();
    ctx.strokeStyle = '#241e18';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(toX(rail.start[0]), toY(rail.start[1]));
    ctx.lineTo(toX(rail.end[0]), toY(rail.end[1]));
    ctx.stroke();

    ctx.strokeStyle = '#d4c8ae';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(toX(rail.start[0]), toY(rail.start[1]));
    ctx.lineTo(toX(rail.end[0]), toY(rail.end[1]));
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#e8dcc0';
    ctx.font = '800 9.5px "Trebuchet MS", sans-serif';
    ctx.fillText('RAILWAY EMBANKMENT', toX(16), toY(42));
  }

  // Anti-Tank Ditch segments
  if (map.atDitches) {
    ctx.strokeStyle = '#1b140d';
    ctx.lineWidth = 4.2;
    for (const d of map.atDitches) {
      ctx.beginPath();
      ctx.moveTo(toX(d.start[0]), toY(d.start[1]));
      ctx.lineTo(toX(d.end[0]), toY(d.end[1]));
      ctx.stroke();
    }
    ctx.fillStyle = '#d6c294';
    ctx.font = '800 9px "Trebuchet MS", sans-serif';
    ctx.fillText('AT DITCH', toX(-22), toY(-50));
  }

  // Tactical Sector Perimeters
  for (const s of map.sectors || []) {
    const sx = toX(s.x);
    const sy = toY(s.z);
    const sr = toR(s.radius);
    ctx.strokeStyle = s.initialOwner === 'soviet' ? 'rgba(110, 238, 140, 0.85)' : 'rgba(255, 118, 102, 0.8)';
    ctx.fillStyle = s.initialOwner === 'soviet' ? 'rgba(80, 200, 110, 0.14)' : 'rgba(235, 84, 68, 0.14)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Farm buildings cluster
  if (map.farmBuildings) {
    ctx.fillStyle = '#e6d8b8';
    for (const fb of map.farmBuildings) {
      ctx.fillRect(toX(fb.x) - 3.5, toY(fb.z) - 2.5, 7, 5);
    }
  }

  // Briefing Strategic Arrows (Allied Attack, Reserve, Katyusha, Confirmed German)
  for (const arr of battleCfg.briefing?.mapArrows || []) {
    const col =
      arr.kind === 'ally_attack'
        ? '#5be37d'
        : arr.kind === 'ally_reserve'
          ? '#9ef5b4'
          : arr.kind === 'ally_arty'
            ? '#ffd166'
            : '#ff6b5e';
    drawBriefingArrow(
      ctx,
      toX(arr.from[0]),
      toY(arr.from[1]),
      toX(arr.to[0]),
      toY(arr.to[1]),
      col,
      arr.kind === 'ally_reserve' || arr.kind === 'ally_arty'
    );
  }

  // Confirmed Enemy Forward Dots (only farm_garrison — Hill 252.2 heavy armor stays hidden!)
  for (const e of battleCfg.initialEnemies || []) {
    if (e.phaseTag !== 'farm_garrison') continue;
    ctx.fillStyle = '#ff5247';
    ctx.beginPath();
    ctx.arc(toX(e.x), toY(e.z), 3.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fog-of-War "?" Recon Uncertainty Markers!
  for (const fog of battleCfg.briefing?.fogMarkers || []) {
    const fx = toX(fog.x);
    const fy = toY(fog.z);
    ctx.fillStyle = 'rgba(255, 193, 69, 0.24)';
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(fx, fy, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff1b8';
    ctx.font = '900 14px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', fx, fy + 1);

    ctx.font = '800 9.5px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#ffe599';
    ctx.fillText(fog.label, fx, fy + 21);
  }

  // Landmark Labels
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 10px "Trebuchet MS", sans-serif';

  ctx.fillStyle = '#fff4d4';
  const farmSec = (map.sectors || []).find((s) => s.id === 'farm');
  const hillSec = (map.sectors || []).find((s) => s.id === 'hill');
  if (farmSec) ctx.fillText('OKTYABRSKIY VILLAGE', toX(farmSec.x), toY(farmSec.z - farmSec.radius - 7));
  if (hillSec) ctx.fillText('HILL 252.2', toX(hillSec.x), toY(hillSec.z - hillSec.radius - 7));

  if (map.hqPost) {
    const hx = toX(map.hqPost.x);
    const hy = toY(map.hqPost.z);
    ctx.fillStyle = '#ff4b3e';
    ctx.beginPath();
    ctx.arc(hx, hy, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffd97d';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = '#ffd97d';
    ctx.fillText('PROKHOROVKA HQ', hx - 6, hy - 14);
  }

  // Player KV-2 Start Star
  if (map.playerStart) {
    const px = toX(map.playerStart.x);
    const py = toY(map.playerStart.z);
    ctx.fillStyle = '#ff9f43';
    ctx.beginPath();
    ctx.arc(px, py, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 9.5px "Trebuchet MS", sans-serif';
    ctx.fillText('YOU (KV-2)', px, py + 13);
  }
}

export function renderHistoricBriefing(battleCfg) {
  const b = battleCfg.briefing;
  document.getElementById('briefing-badge').textContent = battleCfg.date;
  document.getElementById('briefing-title').textContent = battleCfg.title;
  document.getElementById('briefing-subtitle').textContent = battleCfg.subtitle;
  document.getElementById('briefing-situation').textContent = b.situation;

  const fillList = (id, items) => {
    const ul = document.getElementById(id);
    if (!ul) return;
    ul.innerHTML = items.map((t) => `<li>${t}</li>`).join('');
  };
  fillList('briefing-allied-list', b.alliedPlan);
  fillList('briefing-recon-list', b.reconIntel);
  fillList('briefing-obj-list', b.objectives);
  fillList('briefing-defeat-list', b.defeatConditions);

  const btnDeploy = document.getElementById('btn-briefing-garage');
  if (btnDeploy) {
    btnDeploy.textContent = `CONFIGURE KV-2 (${battleCfg.preBattleUpgradeStars} ★) →`;
  }

  const canvas = document.getElementById('briefing-map-canvas');
  drawBriefingTacticalMap(canvas, battleCfg);
}
