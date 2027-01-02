/**
 * HISTORIC BATTLE #1: THE BATTLE OF PROKHOROVKA (JULY 12, 1943) — v4 (300 × 300)
 * 5th Guards Tank Army (18th & 29th Tank Corps) vs. II SS Panzer Corps
 *
 * Enlarged 300 × 300 battlefield for true operational pacing:
 *   - North (-Z):  Psel River impassable northern flank (z ≈ -124)
 *   - South/SE:    Traversable Belgorod–Prokhorovka Railway Embankment (0.45x gravel speed bump + 3 paved crossings)
 *   - East (+X):   Prokhorovka Outskirts & Soviet HQ Defense Line (x = +122, must not fall!)
 *   - Center-East: Spacious Oktyabrskiy State Farm Village (x = +24, z = -4, R = 32)
 *   - Mid-West:    48u Open Steppe No-Man's-Land (x = -8 to -56) separating Village from AT Ditch!
 *   - West/NW:     Fortified Anti-Tank Ditch (x = -56, 2 breaches + Dragon's Teeth) & Hill 252.2 Fortress (x = -106, z = -36)
 */

export const PROKHOROVKA_BATTLE = {
  id: 'prokhorovka_1943',
  title: '普罗霍罗夫卡战役',
  date: '1943年7月12日 · 堡垒行动',
  subtitle: '近卫第5坦克集团军 对阵 党卫军第2装甲军',
  difficulty: '残酷 · 诸兵种合成',
  durationEstimate: '10–14 分钟',
  preBattleUpgradeStars: 4,
  maxLives: 3,

  // Battle-themed Foxhole HQ loadout: rapid-response T-70M light tank escort (25 pts, 10s CD, max 3)
  foxholeHq: {
    tier1: {
      unitType: 't70m',
      count: 1,
      maxActive: 3,
      cost: 25,
      cooldown: 10,
      label: 'T-70M',
      sublabel: '轻型护卫',
      banner: '🚩 坦克第29军 T-70M 轻型护卫驰援！',
      camoOverride: 'standard_4bo',
    },
  },

  // Dynamic seasonal theater camo pools (July 1943 Steppe Summer — ZERO winter whitewash!)
  camoTheater: {
    soviet: ['standard_4bo', 'standard_4bo', 'field_4bo_dusty', 'summer_tri'],
    sovietHideMarkings: true,
    axis: ['dunkelgelb_plain', 'kursk_tri', 'kursk_ambush'],
    axisEarlyHoldover: ['kursk_grey', 'dunkelgelb_plain'],
  },

  // Pre-battle intelligence briefing (what Recon knows vs. what stays hidden in Fog of War!)
  briefing: {
    situation:
      '1943年7月12日拂晓。党卫军第2装甲军已将奥克佳布里斯基国营农场村与252.2高地的制高点，沿一条开阔的草原走廊加固设防。罗特米斯特罗夫将军下令于08:30发起三路装甲总攻。预计将遭遇顽强抵抗。',
    alliedPlan: [
      '08:30 开场喀秋莎火箭弹齐射，覆盖奥克佳布里斯基村内的德军固定炮位。',
      '苏军三路宽正面进攻：坦克第18、第29军强攻村庄，随后固守巡逻直至第三阶段。',
      '地形要素：道路 +12% 速度；252.2高地斜坡（上坡约 0.62×）与铁路路堤（约 0.45×）会拖慢装甲。',
      '骑马与砍杀式分队指挥：[F1–F4] 选择 轻型/中型/重型/全部 → [F5] 突击 · [F6] 集结到 KV-2 · [F7] 守卫 HQ。',
    ],
    reconIntel: [
      '已确认：重型固定防御（PaK 40、MG42、捷克刺猬）加固奥克佳布里斯基村；机动装甲可能出击！',
      '已确认：48u 开阔草原将村庄与反坦克壕（1 处设防道路缺口——或用 152mm HE／重型弹药炸开新通道！）及252.2高地隔开。',
      '未确认 (?)：252.2高地后方密集的党卫军重装甲（虎式、黑豹与斐迪南歼击车）及西翼预备队。',
      '未确认 (?)：铁路路堤以南集结着帝国师重型装甲纵队——当心普罗霍罗夫卡 HQ！',
    ],
    objectives: [
      '第一阶段：击破设防的党卫军守军，夺取奥克佳布里斯基国营农场村。',
      '第二阶段：固守村庄，粉碎党卫军两波反击——绝不能让普罗霍罗夫卡 HQ 陷落！',
      '第三阶段：越过反坦克壕，顶住党卫军的拼死预备队，歼灭指挥集群并夺取252.2高地。',
    ],
    defeatConditions: [
      '你的 KV-2 损失全部 3 条命（尚有余命时在普罗霍罗夫卡 HQ 原地复活），或',
      '普罗霍罗夫卡 HQ 指挥地堡被攻陷摧毁。',
    ],
    mapArrows: [
      { kind: 'ally_attack', from: [110, -78], to: [42, -46], label: '普塞尔河北路先锋' },
      { kind: 'ally_attack', from: [98, -16], to: [44, -6], label: '中路近卫突击' },
      { kind: 'ally_reserve', from: [98, 22], to: [42, 18], label: '南路铁路侧翼' },
      { kind: 'ally_arty', from: [128, -42], to: [24, -4], label: '08:30 喀秋莎齐射' },
      { kind: 'enemy_known', from: [12, -4], to: [54, -10], label: '党卫军出击' },
    ],
    fogMarkers: [
      { x: -106, z: -36, label: '要塞高地 (?)' },
      { x: 42, z: 108, label: '帝国师侧翼 (?)' },
    ],
  },

  // =========================================================================
  // MAP & BIOME CONFIGURATION (Spacious 300 × 300 July 1943 Kursk Steppe!)
  // =========================================================================
  map: {
    id: 101,
    title: '普罗霍罗夫卡 · 1943年7月12日',
    shortName: '普罗霍罗夫卡 (1943)',
    isHistoricBattle: true,
    mapHalfSize: 150,
    seed: 1943,
    skyFog: 0xa8b482,
    fogDensity: 0.0033,
    hemiSky: 0xfff3d6,
    hemiGround: 0x5c5a34,
    hemiIntensity: 1.05,
    sunColor: 0xffe9b8,
    sunIntensity: 2.05,
    fillColor: 0x9ec4dc,
    isTwilight: false,
    hasSnow: false,
    hasCreek: false,
    groundBase: '#7c8444',
    groundPatches: ['#6c783b', '#988d4c', '#887b46', '#5e6b36', '#a89652'],
    groundSpecks: ['#53612e', '#b9a65e', '#c6b46a'],
    trackColor: 0x4b3a24,
    treeType: 'birch',
    foliageColors: [0x4b6e34, 0x5c7f3b, 0x3d5c2b, 0x73843e],
    trunkColor: 0x7a654a,
    rockColor: 0x7c786a,
    treeCount: 120,
    rockCount: 24,
    fenceCount: 26,
    roadWidth: 4.5,
    roads: [
      // Main Prokhorovka HQ -> Oktyabrskiy Village -> Open Steppe -> Southern Breach -> Hill 252.2 highway
      [[138, -18], [86, -14], [24, -4], [-56, -16], [-106, -36], [-142, -44]],
      // Northern Psel Corridor road (cut by the AT Ditch at x = -56, z = -54 — prime spot to blast a flank breach with 152mm HE!)
      [[128, -82], [68, -72], [28, -54], [-49, -54]],
      [[-63, -54], [-106, -36]],
      // Eastern Prokhorovka Railway Crossing #3 (t = 0.78 -> x ≈ +80.6, z ≈ +42.5)
      [[122, -18], [94, 14], [81, 42], [72, 88], [62, 138]],
      // Central Railway Crossing #2 south of Village (t = 0.48 -> x ≈ -5.8, z ≈ +67.7)
      [[24, -4], [10, 34], [-6, 68], [-22, 136]],
      // Western Axis Railway Crossing #1 -> Hill 252.2 (t = 0.20 -> x ≈ -86.4, z ≈ +91.2)
      [[-142, 66], [-86, 91], [-88, 28], [-106, -36]],
    ],

    // Impassable northern Psel River channel
    riverBarrier: {
      baseZ: -124,
      amp: 6.0,
      freq: 0.032,
      width: 14.5,
      label: '普塞尔河',
    },

    // Traversable Raised Belgorod–Prokhorovka Railway Embankment (0.45x gravel speed bump + 3 paved crossings!)
    railwayEmbankment: {
      start: [-144, 108],
      end: [144, 24],
      width: 4.5,
      crossings: [
        { t: 0.20, halfGap: 9.0 }, // West crossing (x ≈ -86.4, z ≈ +91.2)
        { t: 0.48, halfGap: 9.5 }, // Central crossing (x ≈ -5.8, z ≈ +67.7)
        { t: 0.78, halfGap: 9.8 }, // East Prokhorovka crossing (x ≈ +80.6, z ≈ +42.5)
      ],
    },

    // Anti-Tank Ditch separating the 48u open steppe from Hill 252.2 (x = -56):
    // 1 fortified main road breach at z = -16; northern road at z = -54 is cut by the ditch
    // (players can blast ANY ~10u section with 3x 152mm HE / 2x Super-HE / Katyusha to open a muddy 0.40x flank crossing!)
    atDitchNav: {
      x: -56,
      breachesZ: [-16],
      zMin: -108,
      zMax: 52,
    },
    atDitches: [
      { start: [-56, -108], end: [-56, -25] }, // North continuous section (8 collapsible ~10.4u cells; cuts northern track at z = -54!)
      { start: [-56, -7], end: [-56, 52] },    // South continuous section toward railway (6 collapsible ~9.8u cells)
    ],

    // Concrete Dragon's Teeth choke points guarding the main AT Ditch road breach & Hill 252.2 flanks!
    // (Un-rammable — requires 152mm HE breaching or careful maneuvering through crossfire!)
    hasDragonsTeeth: true,
    dragonsTeethPoints: [
      // Flanking Main Road Breach throat (z = -16) — heavy fortified killzone!
      { x: -49, z: -26 }, { x: -49, z: -23 }, { x: -49, z: -6 }, { x: -49, z: -3 },
      { x: -52, z: -21 }, { x: -52, z: -11 },
      // Hill 252.2 Mid-Slope Fortified Flank Teeth (channeling armor into Flak 88 kill zones!)
      { x: -78, z: -14 }, { x: -78, z: -18 }, { x: -78, z: -22 },
      { x: -80, z: -34 }, { x: -80, z: -38 }, { x: -80, z: -42 },
      { x: -78, z: -52 }, { x: -78, z: -56 }, { x: -78, z: -60 },
    ],

    // Stepped visual elevation contours for Hill 252.2 (northwest fortress overlook)
    hillContours: [
      { x: -106, z: -36, rx: 38, rz: 28, height: 0.28, color: 0x747d3f },
      { x: -107, z: -36, rx: 26, rz: 19, height: 0.56, color: 0x6b753a },
      { x: -108, z: -36, rx: 15, rz: 11, height: 0.85, color: 0x626c35, hasMarker: true },
    ],

    // Spacious Oktyabrskiy State Farm Village (x = +24, z = -4, ~64u across!)
    farmBuildings: [
      { kind: 'barn', x: 36, z: -22, rotY: 0.1 },
      { kind: 'cottage', x: 12, z: -20, rotY: -0.06 },
      { kind: 'cottage', x: 44, z: -4, rotY: 1.52 },
      { kind: 'barn', x: 6, z: 12, rotY: 1.48 },
      { kind: 'cottage', x: 36, z: 16, rotY: 0.08 },
      { kind: 'shed', x: 22, z: -28, rotY: 0.0 },
      { kind: 'shed', x: 18, z: 20, rotY: 0.15 },
      { kind: 'cottage', x: 2, z: -8, rotY: -0.12 },
    ],

    // Friendly Soviet Prokhorovka HQ Command Bunker (360 HP — must actively defend or it WILL fall!)
    hqPost: {
      x: 122,
      z: -18,
      hp: 360,
      radius: 4.5,
      label: '普罗霍罗夫卡 HQ',
    },

    // Tactical Sectors drawn with crisp ground perimeter rings & minimap overlays
    sectors: [
      { id: 'farm', name: '奥克佳布里斯基村', x: 24, z: -4, radius: 32, initialOwner: 'axis' },
      { id: 'hill', name: '252.2高地', x: -106, z: -36, radius: 28, initialOwner: 'axis' },
      { id: 'hq', name: '普罗霍罗夫卡 HQ', x: 122, z: -18, radius: 20, initialOwner: 'soviet' },
    ],

    outposts: [],
    // Dense Historical Mix: Czech Hedgehogs, Sandbags & Timber Barricades in Village + AT Ditch + Hill 252.2!
    barriers: [
      // Oktyabrskiy Village Eastern Perimeter Fortifications (dense hedgehogs, sandbags & timber!)
      { kind: 'hedgehog', x: 54, z: -24, rotY: 1.4 },
      { kind: 'sandbag', x: 52, z: -18, rotY: 1.52 },
      { kind: 'hedgehog', x: 55, z: -10, rotY: 1.57 },
      { kind: 'timber', x: 53, z: -2, rotY: 1.57 },
      { kind: 'sandbag', x: 52, z: 6, rotY: 1.62 },
      { kind: 'hedgehog', x: 54, z: 14, rotY: 1.72 },
      { kind: 'timber', x: 46, z: -28, rotY: 0.7 },
      { kind: 'hedgehog', x: 44, z: 24, rotY: 2.2 },
      // Village Inner Street & Gunpit Revetments
      { kind: 'sandbag', x: 32, z: -12, rotY: 1.55 },
      { kind: 'sandbag', x: 32, z: 4, rotY: 1.55 },
      { kind: 'hedgehog', x: 24, z: -16, rotY: 1.2 },
      { kind: 'timber', x: 24, z: 10, rotY: 1.8 },
      { kind: 'sandbag', x: 14, z: -26, rotY: 1.2 },
      { kind: 'sandbag', x: 14, z: 18, rotY: 1.9 },
      // Hill 252.2 Belt 1 — Anti-Tank Ditch Breach Overwatch Redoubts!
      { kind: 'hedgehog', x: -63, z: -10, rotY: 1.57 },
      { kind: 'sandbag', x: -64, z: -18, rotY: 1.52 },
      { kind: 'hedgehog', x: -63, z: -25, rotY: 1.57 },
      { kind: 'sandbag', x: -64, z: -34, rotY: 1.57 },
      { kind: 'hedgehog', x: -63, z: -46, rotY: 1.57 },
      { kind: 'sandbag', x: -64, z: -54, rotY: 1.62 },
      { kind: 'hedgehog', x: -63, z: -62, rotY: 1.57 },
      // Hill 252.2 Belt 2 — Mid-Slope Flak 88 & Panzer Breastworks
      { kind: 'sandbag', x: -82, z: -22, rotY: 1.45 },
      { kind: 'hedgehog', x: -83, z: -29, rotY: 1.55 },
      { kind: 'sandbag', x: -84, z: -36, rotY: 1.57 },
      { kind: 'hedgehog', x: -83, z: -44, rotY: 1.62 },
      { kind: 'sandbag', x: -82, z: -52, rotY: 1.68 },
      { kind: 'timber', x: -86, z: -12, rotY: 1.1 },
      { kind: 'timber', x: -86, z: -62, rotY: 2.0 },
      // Soviet forward sandbag defense arc around Prokhorovka HQ
      { kind: 'sandbag', x: 104, z: -30, rotY: 1.35 },
      { kind: 'sandbag', x: 103, z: -18, rotY: 1.57 },
      { kind: 'sandbag', x: 104, z: -6, rotY: 1.78 },
      { kind: 'timber', x: 96, z: 12, rotY: 0.45 },
      { kind: 'hedgehog', x: 106, z: 8, rotY: 0.6 },
    ],
    tacticalRocks: [
      { x: -30, z: -36, r: 2.4 },
      { x: -24, z: 10, r: 2.2 },
      { x: -36, z: -72, r: 2.3 },
      { x: 68, z: -44, r: 2.1 },
      { x: 64, z: 22, r: 2.0 },
    ],
    prepositionedEnemies: [],
    entryPoints: [
      { x: -140, z: -40 },
      { x: -140, z: 12 },
      { x: -18, z: 138 },
      { x: 62, z: 138 },
    ],
    playerStart: { x: 98, z: -18, yaw: -Math.PI / 2 },
    boss: { targetX: -106, targetZ: -36 },
    staticPickups: [
      // Keep clear of the ZiS-3 battery at x≈106-108/z=-28 — at (110,-28) the green
      // crate clipped into the gun and read as an untextured placeholder cube.
      { kind: 'repair', x: 116, z: -34 },
      { kind: 'super_he', x: 76, z: -50 },
      { kind: 'espresso', x: 54, z: 24 },
      { kind: 'shield', x: -28, z: -56 },
      { kind: 'repair', x: -34, z: 14 },
      { kind: 'super_he', x: -84, z: -70 },
    ],
  },

  // =========================================================================
  // INITIAL DEPLOYED FORCES (At T = 0:00 — Broad 3-Lane Prokhorovka Front!)
  // Leaner 5-tank opening push staged abreast of KV-2 so YOU lead the assault!
  // =========================================================================
  initialAllies: [
    // Fortified Prokhorovka HQ Defense Battery
    { type: 'zis3', x: 108, z: -28, yaw: -Math.PI / 2, order: 'static_defense', squad: 'Prokhorovka Defense' },
    { type: 'zis3', x: 108, z: -8, yaw: -Math.PI / 2, order: 'static_defense', squad: 'Prokhorovka Defense' },
    { type: 'zis3', x: 106, z: 8, yaw: -2.2, order: 'static_defense', squad: 'Prokhorovka Defense' },
    { type: 'maxim_nest', x: 112, z: 16, yaw: -2.35, order: 'static_defense', squad: 'Prokhorovka Defense' },
    // NORTHERN PSEL SPEARHEAD (18th Tank Corps right wing)
    { type: 't34_76', x: 102, z: -76, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'farm', squad: '18th Tank Corps (North)' },
    { type: 't70m', x: 96, z: -86, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'farm', squad: '18th Tank Corps (North)' },
    // CENTRAL HIGHWAY SPEARHEAD (29th Tank Corps center flanking your KV-2 at x = 98!)
    { type: 't34_76', x: 96, z: -28, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'farm', squad: '29th Tank Corps (Center)' },
    // SOUTHERN RAIL-FLANK SPEARHEAD (29th Tank Corps left wing along the southern corridor)
    { type: 't34_76', x: 98, z: 14, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'farm', squad: '29th Tank Corps (South)' },
    { type: 'su76m', x: 104, z: 24, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'farm', squad: '29th Tank Corps (South)' },
  ],

  initialEnemies: [
    // =========================================================================
    // FORTIFIED OKTYABRSKIY VILLAGE GARRISON (Dispersed Perimeter + Coordinated Sally-Out!)
    // Mobile panzers disperse at T=0.5s into 3 mutually-supporting teams (x=42..50, outside HQ ZiS-3 range)
    // and static gunpits ring the outer perimeter so the delayed Katyusha doesn't wipe them off-screen!
    // =========================================================================
    // Heavy Static Village AT & MG Perimeter (5x PaK 40 + 4x MG42 dispersed around R=18..30!)
    { type: 'pak40', x: 48, z: -20, yaw: Math.PI / 2, alertRadius: 44, phaseTag: 'farm_garrison' },
    { type: 'pak40', x: 48, z: 8, yaw: Math.PI / 2, alertRadius: 44, phaseTag: 'farm_garrison' },
    { type: 'pak40', x: 30, z: -28, yaw: 1.15, alertRadius: 44, phaseTag: 'farm_garrison' },
    { type: 'pak40', x: 26, z: 22, yaw: 1.95, alertRadius: 44, phaseTag: 'farm_garrison' },
    { type: 'pak40', x: 4, z: -18, yaw: Math.PI / 2, alertRadius: 44, phaseTag: 'farm_garrison' },
    { type: 'mg42_nest', x: 50, z: -28, yaw: Math.PI / 2, alertRadius: 40, phaseTag: 'farm_garrison' },
    { type: 'mg42_nest', x: 50, z: 18, yaw: Math.PI / 2, alertRadius: 40, phaseTag: 'farm_garrison' },
    { type: 'mg42_nest', x: 14, z: -28, yaw: Math.PI / 2, alertRadius: 40, phaseTag: 'farm_garrison' },
    { type: 'mg42_nest', x: 14, z: 20, yaw: Math.PI / 2, alertRadius: 40, phaseTag: 'farm_garrison' },
    // Team North Sally-Out (Pz. IV H + Pz. IV F1 + Sd.Kfz. 222 meeting northern Soviet spearhead at x=44..48!)
    { type: 'sdkfz222', x: 44, z: -30, yaw: 1.5, alertRadius: 44, phaseTag: 'farm_garrison', sallyTarget: [48, -54] },
    { type: 'pz4_h', x: 24, z: -22, yaw: Math.PI / 2, alertRadius: 46, phaseTag: 'farm_garrison', sallyTarget: [44, -46] },
    { type: 'pz4_f1', x: 12, z: -20, yaw: Math.PI / 2, alertRadius: 46, phaseTag: 'farm_garrison', sallyTarget: [40, -52] },
    // Team Center Sally-Out (Pz. IV H + StuG III G + StuH 42 holding eastern village approaches!)
    { type: 'pz4_h', x: 32, z: -8, yaw: Math.PI / 2, alertRadius: 46, phaseTag: 'farm_garrison', sallyTarget: [48, -12] },
    { type: 'stug3_g', x: 18, z: -2, yaw: Math.PI / 2, alertRadius: 46, phaseTag: 'farm_garrison', sallyTarget: [44, -4] },
    { type: 'stuh42', x: 10, z: 4, yaw: Math.PI / 2, alertRadius: 46, phaseTag: 'farm_garrison', sallyTarget: [38, 6] },
    // Team South Sally-Out (Pz. IV H + StuG III G + Pz. III J meeting southern Soviet flankers!)
    { type: 'pz3_j', x: 42, z: 16, yaw: 1.4, alertRadius: 44, phaseTag: 'farm_garrison', sallyTarget: [48, 22] },
    { type: 'pz4_h', x: 28, z: 12, yaw: Math.PI / 2, alertRadius: 46, phaseTag: 'farm_garrison', sallyTarget: [44, 18] },
    { type: 'stug3_g', x: 14, z: 16, yaw: Math.PI / 2, alertRadius: 46, phaseTag: 'farm_garrison', sallyTarget: [40, 26] },
    // Western Village Heavy Anchor (SS Tiger I + Pz. III N reserve holding the village exit!)
    { type: 'tiger1_e', x: -2, z: -8, yaw: Math.PI / 2, alertRadius: 50, phaseTag: 'farm_garrison', camoOverride: 'kursk_tri' },
    { type: 'pz3_n', x: 2, z: 10, yaw: Math.PI / 2, alertRadius: 46, phaseTag: 'farm_garrison' },
    { type: 'opel_supply', x: 4, z: 18, yaw: 0.4, alertRadius: 32, guaranteedPickup: true, phaseTag: 'farm_garrison' },

    // =========================================================================
    // LAYERED 3-BELT HILL 252.2 FORTRESS (Brutal to push solo before Phase 3!)
    // =========================================================================
    // Belt 1: Anti-Tank Ditch Breach Overwatch (3x PaK 40, 3x MG42, 2x StuG III G, 1x StuH 42!)
    { type: 'pak40', x: -67, z: -18, yaw: Math.PI / 2, alertRadius: 50, phaseTag: 'hill_garrison' },
    { type: 'pak40', x: -67, z: -36, yaw: Math.PI / 2, alertRadius: 50, phaseTag: 'hill_garrison' },
    { type: 'pak40', x: -67, z: -54, yaw: Math.PI / 2, alertRadius: 50, phaseTag: 'hill_garrison' },
    { type: 'mg42_nest', x: -66, z: -10, yaw: Math.PI / 2, alertRadius: 44, phaseTag: 'hill_garrison' },
    { type: 'mg42_nest', x: -66, z: -44, yaw: Math.PI / 2, alertRadius: 44, phaseTag: 'hill_garrison' },
    { type: 'mg42_nest', x: -66, z: -62, yaw: Math.PI / 2, alertRadius: 44, phaseTag: 'hill_garrison' },
    { type: 'stug3_g', x: -74, z: -18, yaw: Math.PI / 2, alertRadius: 52, phaseTag: 'hill_garrison' },
    { type: 'stuh42', x: -74, z: -52, yaw: Math.PI / 2, alertRadius: 52, phaseTag: 'hill_garrison' },
    { type: 'stug3_g', x: -76, z: -36, yaw: Math.PI / 2, alertRadius: 52, phaseTag: 'hill_garrison' },
    // Belt 2: Mid-Slope 88mm Flak & Hull-Down Heavy Picket Line (4x Flak 88 + Pz. IV H + Panther G + Tiger I!)
    { type: 'flak88', x: -87, z: -18, yaw: Math.PI / 2, alertRadius: 56, phaseTag: 'hill_garrison' },
    { type: 'flak88', x: -89, z: -30, yaw: Math.PI / 2, alertRadius: 56, phaseTag: 'hill_garrison' },
    { type: 'flak88', x: -89, z: -44, yaw: Math.PI / 2, alertRadius: 56, phaseTag: 'hill_garrison' },
    { type: 'flak88', x: -87, z: -56, yaw: Math.PI / 2, alertRadius: 56, phaseTag: 'hill_garrison' },
    { type: 'pz4_h', x: -96, z: -22, yaw: Math.PI / 2, alertRadius: 54, phaseTag: 'hill_garrison' },
    { type: 'pz4_h', x: -96, z: -50, yaw: Math.PI / 2, alertRadius: 54, phaseTag: 'hill_garrison' },
    { type: 'panther_g', x: -98, z: -36, yaw: Math.PI / 2, alertRadius: 56, phaseTag: 'hill_garrison', camoOverride: 'kursk_tri' },
    { type: 'tiger1_e', x: -104, z: -26, yaw: Math.PI / 2, alertRadius: 56, phaseTag: 'hill_garrison', camoOverride: 'kursk_ambush' },
    // Belt 3: Crest & Reverse-Slope Self-Propelled Artillery (2x Wespe + 1x Hummel!)
    { type: 'wespe', x: -120, z: -22, yaw: Math.PI / 2, alertRadius: 62, phaseTag: 'hill_garrison' },
    { type: 'hummel', x: -124, z: -38, yaw: Math.PI / 2, alertRadius: 62, phaseTag: 'hill_garrison' },
    { type: 'wespe', x: -120, z: -54, yaw: Math.PI / 2, alertRadius: 62, phaseTag: 'hill_garrison' },
  ],

  // =========================================================================
  // 3-PHASE NARRATIVE TIMELINE & BRUTAL KURSK REINFORCEMENT WAVES
  // =========================================================================
  phases: [
    {
      id: 1,
      name: '第一阶段 · 08:30 反突击',
      objective: '击破党卫军守军并夺取奥克佳布里斯基村',
      openingRadio: {
        sender: '📻 近卫第5坦克集团军司令部',
        text: '08:30！喀秋莎火箭弹正扑向奥克佳布里斯基村，德军装甲仓促疏散——三路同时冲锋！',
      },
      // Mobile German panzers scramble to disperse at T=0.7s right as the T=1.2s timed Katyusha rains down!
      sallyEvent: {
        delay: 0.7,
        radio: {
          sender: '⚠️ 前沿侦察观察员',
          text: '德军装甲正冒着火箭弹烟幕撤出奥克佳布里斯基村，分散成 3 个战斗群！',
        },
      },
      // Timed battle-start opening barrage + Beat 1 Cinematic Camera Pan (watches rockets hit as panzers scatter!)
      openingStrike: {
        kind: 'ally_katyusha',
        x: 20,
        z: -4,
        delay: 1.2,
        voiceKey: 'katyusha',
        radio: {
          sender: '🚀 近卫迫击炮连',
          text: '“斯大林管风琴”开火！20 发火箭弹齐射砸向奥克佳布里斯基村广场，党卫军守军乱作一团！',
        },
        cinematic: {
          x: 20,
          z: -4,
          duration: 5.6,
          zoom: 1.24,
          caption: '🚀 08:30 喀秋莎齐射 · 奥克佳布里斯基村',
        },
      },
      alliedWaves: [
        {
          delay: 26,
          radio: { sender: '📻 坦克第29军', text: '第二梯队 T-34-76 与 KV-1 重型支援沿普塞尔河北路推进！' },
          units: [
            { type: 't34_76', x: 116, z: -72, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'farm' },
            { type: 't34_76', x: 118, z: -58, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'farm' },
            { type: 'kv1', x: 114, z: -82, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'farm' },
          ],
        },
      ],
      enemyStrikes: [
        { delay: 22, kind: 'german_artillery', target: 'cluster', radio: '💥 德军 15cm sFH 18 炮兵连瞄准我方坦克密集区——快散开！' },
        { delay: 46, kind: 'german_stuka', target: 'cluster', radio: '✈️ 空袭！Ju-87G“炮鸟”斯图卡正俯冲扑向我方装甲！' },
      ],
    },
    {
      id: 2,
      name: '第二阶段 · 党卫军反突击与帝国师强攻 HQ',
      objective: '固守奥克佳布里斯基村并粉碎帝国师对 HQ 的强攻',
      holdDuration: 110,
      voiceKey: 'phase2',
      openingRadio: {
        sender: '⚠️ 侦察截获',
        text: '奥克佳布里斯基村已夺取！友军正据守村庄外缘——准备迎击：警卫旗队师与帝国师重型纵队来袭！',
      },
      enemyWaves: [
        {
          // Wave 1: Leibstandarte Western & NW Steppe Punch straight into Oktyabrskiy Village!
          // Staged cleanly at the breach aprons & NW Psel road so they arrive fast in a tight fist!
          delay: 4,
          radio: { sender: '⚠️ 西翼警报', text: '警卫旗队师的虎式、Pz. IV H 与突击炮正横越草原东进，扑向奥克佳布里斯基村！' },
          units: [
            { type: 'tiger1_e', x: -64, z: -16, yaw: Math.PI / 2, sectorTarget: [24, -4], alerted: true, unlimitedEngageRange: true, camoOverride: 'kursk_ambush' },
            { type: 'pz4_h', x: -66, z: -22, yaw: Math.PI / 2, sectorTarget: [24, -8], alerted: true, unlimitedEngageRange: true },
            { type: 'stug3_g', x: -64, z: -54, yaw: Math.PI / 2, sectorTarget: [24, -18], alerted: true, unlimitedEngageRange: true },
            { type: 'stuh42', x: -68, z: -12, yaw: Math.PI / 2, sectorTarget: [24, 6], alerted: true, unlimitedEngageRange: true },
            { type: 'pz4_h', x: -46, z: -92, yaw: Math.PI / 2, sectorTarget: [24, -22], alerted: true, unlimitedEngageRange: true },
            { type: 'stug3_g', x: -52, z: -86, yaw: Math.PI / 2, sectorTarget: [24, -14], alerted: true, unlimitedEngageRange: true },
            { type: 'pz3_n', x: -40, z: -96, yaw: Math.PI / 2, sectorTarget: [30, -26], alerted: true, unlimitedEngageRange: true },
          ],
        },
        {
          // Wave 2: MAJOR SOUTHERN DAS REICH ASSAULT ON PROKHOROVKA HQ + Beat 2 Warning Pan!
          delay: 16,
          voiceKey: 'das_reich',
          radio: { sender: '🚨 帝国师大举强攻 HQ！', text: '帝国师重型纵队（黑豹 G、Pz. IV、突击炮与 StuH 42）沿铁路直扑普罗霍罗夫卡 HQ——分兵驰援守卫 HQ！' },
          cinematic: {
            x: 74,
            z: 130,
            duration: 4.0,
            zoom: 1.24,
            caption: '🚨 帝国师侧翼强攻 · 普罗霍罗夫卡 HQ 告急',
          },
          units: [
            { type: 'panther_g', x: 74, z: 136, yaw: Math.PI, sectorTarget: [114, -18], alerted: true, unlimitedEngageRange: true, camoOverride: 'kursk_tri' },
            { type: 'pz4_h', x: 66, z: 138, yaw: Math.PI, sectorTarget: [114, -18], alerted: true, unlimitedEngageRange: true },
            { type: 'pz4_h', x: 82, z: 134, yaw: Math.PI, sectorTarget: [114, -12], alerted: true, unlimitedEngageRange: true },
            { type: 'stug3_g', x: 58, z: 140, yaw: Math.PI, sectorTarget: [114, -22], alerted: true, unlimitedEngageRange: true },
            { type: 'stug3_g', x: 88, z: 138, yaw: Math.PI, sectorTarget: [114, -6], alerted: true, unlimitedEngageRange: true },
            { type: 'stuh42', x: 72, z: 142, yaw: Math.PI, sectorTarget: [114, -18], alerted: true, unlimitedEngageRange: true },
            // Stronger southern village flankers punching up Central Railway Crossing #2
            { type: 'pz4_h', x: -6, z: 136, yaw: Math.PI, sectorTarget: [24, 10], alerted: true, unlimitedEngageRange: true },
            { type: 'stug3_g', x: -14, z: 138, yaw: Math.PI, sectorTarget: [24, 12], alerted: true, unlimitedEngageRange: true },
            { type: 'stug3_g', x: 2, z: 138, yaw: Math.PI, sectorTarget: [28, 6], alerted: true, unlimitedEngageRange: true },
            { type: 'pz3_n', x: -22, z: 140, yaw: Math.PI, sectorTarget: [20, 16], alerted: true, unlimitedEngageRange: true },
            { type: 'opel_supply', x: -4, z: 132, yaw: Math.PI, sectorTarget: [24, 20], alerted: true, guaranteedPickup: true },
          ],
        },
        {
          // Wave 3: Fresh Leibstandarte Mid-Phase Village Hammer (Panther G + Pz. IV Hs + StuGs!)
          delay: 34,
          radio: { sender: '⚠️ 村庄第二波反击！', text: '警卫旗队师生力军——黑豹 G、Pz. IV H 与突击炮正从西北猛攻奥克佳布里斯基村！' },
          units: [
            { type: 'panther_g', x: -64, z: -54, yaw: Math.PI / 2, sectorTarget: [24, -14], alerted: true, unlimitedEngageRange: true, camoOverride: 'kursk_tri' },
            { type: 'pz4_h', x: -66, z: -16, yaw: Math.PI / 2, sectorTarget: [24, -2], alerted: true, unlimitedEngageRange: true },
            { type: 'pz4_h', x: -44, z: -94, yaw: Math.PI / 2, sectorTarget: [26, -24], alerted: true, unlimitedEngageRange: true },
            { type: 'stug3_g', x: -50, z: -88, yaw: Math.PI / 2, sectorTarget: [22, -16], alerted: true, unlimitedEngageRange: true },
            { type: 'stug3_g', x: -68, z: -22, yaw: Math.PI / 2, sectorTarget: [24, 8], alerted: true, unlimitedEngageRange: true },
            { type: 'stuh42', x: -64, z: -48, yaw: Math.PI / 2, sectorTarget: [20, -6], alerted: true, unlimitedEngageRange: true },
          ],
        },
        {
          // Wave 4: Climax Phase 2 Double-Punch (Tiger I + Panzers on HQ AND Tiger I + Panther G on Village!)
          delay: 54,
          radio: { sender: '🚨 第二阶段党卫军最后猛攻！', text: '帝国师虎式猛砸普罗霍罗夫卡 HQ，同时警卫旗队师生力军虎式与黑豹直冲奥克佳布里斯基村！' },
          units: [
            { type: 'tiger1_e', x: 76, z: 138, yaw: Math.PI, sectorTarget: [114, -18], alerted: true, unlimitedEngageRange: true, camoOverride: 'kursk_ambush' },
            { type: 'pz4_h', x: 66, z: 140, yaw: Math.PI, sectorTarget: [114, -18], alerted: true, unlimitedEngageRange: true },
            { type: 'pz4_h', x: 86, z: 138, yaw: Math.PI, sectorTarget: [114, -10], alerted: true, unlimitedEngageRange: true },
            { type: 'stug3_g', x: 58, z: 136, yaw: Math.PI, sectorTarget: [114, -24], alerted: true, unlimitedEngageRange: true },
            // Heavy village climax push
            { type: 'tiger1_e', x: -64, z: -16, yaw: Math.PI / 2, sectorTarget: [24, -4], alerted: true, unlimitedEngageRange: true, camoOverride: 'kursk_tri' },
            { type: 'panther_g', x: -64, z: -54, yaw: Math.PI / 2, sectorTarget: [24, -16], alerted: true, unlimitedEngageRange: true, camoOverride: 'kursk_ambush' },
            { type: 'pz4_h', x: -46, z: -92, yaw: Math.PI / 2, sectorTarget: [26, -22], alerted: true, unlimitedEngageRange: true },
            { type: 'pz4_h', x: -8, z: 136, yaw: Math.PI, sectorTarget: [24, 10], alerted: true, unlimitedEngageRange: true },
          ],
        },
      ],
      enemyStrikes: [
        { delay: 9, kind: 'german_artillery', target: 'cluster', radio: '💥 德军 15cm 炮兵齐射砸向我方坦克编队！快规避！' },
        { delay: 28, kind: 'german_stuka', target: 'cluster', radio: '✈️ 空袭！Ju-87G“炮鸟”斯图卡携双 37mm 穿甲炮俯冲！' },
        { delay: 48, kind: 'german_artillery', target: 'cluster', radio: '💥 德军重炮火力集中打击苏军装甲——保持机动！' },
        { delay: 72, kind: 'german_stuka', target: 'cluster', radio: '✈️ 第二架 Ju-87G 斯图卡出击，掠过村庄上空！' },
      ],
      alliedWaves: [
        {
          delay: 14,
          radio: { sender: '📻 坦克第18军重型预备队', text: 'KV-1、SU-152“动物杀手”与 T-34-76 正从普罗霍罗夫卡赶到！守住走廊！' },
          units: [
            { type: 'kv1', x: 124, z: -72, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'farm' },
            { type: 'su152', x: 126, z: -56, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'farm' },
            { type: 't34_76', x: 122, z: -82, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'farm' },
            { type: 't34_76', x: 120, z: -38, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'farm' },
          ],
        },
        {
          delay: 48,
          radio: { sender: '📻 近卫第5集团军预备队', text: '生力军 SU-152 与 T-34-76 排正从普罗霍罗夫卡 HQ 开出！' },
          units: [
            { type: 'su152', x: 114, z: -12, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'farm' },
            { type: 't34_76', x: 116, z: -26, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'farm' },
          ],
        },
      ],
    },
    {
      id: 3,
      name: '第三阶段 · 强攻252.2高地',
      objective: '突破反坦克壕，歼灭党卫军重型指挥集群并夺取252.2高地',
      triggerBossMusic: true,
      voiceKey: 'phase3',
      openingRadio: {
        sender: '🚨 最高统帅部优先令 — 总攻',
        text: '反击已被粉碎！全体苏军装甲——放手进攻：越过开阔草原，突破反坦克壕，强攻252.2高地！',
      },
      alliedStrike: { kind: 'ally_il2', from: [-24, -24], to: [-112, -36], delay: 4.5 },
      // Beat 3 Cinematic Camera Reveal: glides onto Hill 252.2 as the Command Tiger I, Ferdinand & Il-2 converge!
      cinematic: {
        delay: 4.2,
        x: -108,
        z: -36,
        duration: 5.2,
        zoom: 1.3,
        caption: '⚔️ 党卫军重型指挥集群 · 252.2高地',
      },
      // Beat 4 Victory Finale: sweeping orbit around captured Hill 252.2 before showing Victory screen!
      victoryCinematic: {
        x: -106,
        z: -36,
        duration: 5.0,
        zoom: 1.18,
        orbitSpeed: 0.62,
        caption: '🏆 252.2高地已夺取 · 普罗霍罗夫卡大捷！',
      },
      alliedWaves: [
        {
          delay: 4,
          radio: { sender: '📻 近卫第5坦克集团军', text: '重型突破梯队投入战斗（KV-1、SU-152 与 T-34-76）！跟着 Il-2 的打击越过反坦克壕！' },
          units: [
            { type: 'kv1', x: 112, z: -56, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'hill' },
            { type: 'kv1', x: 110, z: -22, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'hill' },
            { type: 'su152', x: 116, z: -42, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'hill' },
            { type: 'su152', x: 114, z: -12, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'hill' },
            { type: 't34_76', x: 108, z: -68, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'hill' },
            { type: 't34_76', x: 106, z: -32, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'hill' },
            { type: 't34_76', x: 108, z: 2, yaw: -Math.PI / 2, order: 'advance_sector', targetSector: 'hill' },
          ],
        },
      ],
      // The Climax: Lead Command Tiger I as true mini-boss (650 HP, 0.65x roof armor);
      // all other Command vehicles (Ferdinand, Tigers, Panther) at near-normal stats & 1.0x roof armor!
      commandGroup: [
        {
          type: 'tiger1_e',
          x: -134,
          z: -34,
          yaw: Math.PI / 2,
          sectorTarget: [-96, -34],
          nameOverride: '党卫军上尉 · 指挥虎式',
          shortLabelOverride: '指挥虎式',
          hpOverride: 650,
          isBoss: true,
          isCommandUnit: true,
          supportDamageMult: 0.65,
          unlimitedEngageRange: true,
          alerted: true,
          camoOverride: 'kursk_tri',
        },
        {
          type: 'ferdinand',
          x: -138,
          z: -46,
          yaw: Math.PI / 2,
          sectorTarget: [-100, -46],
          nameOverride: '重型歼击车 · 斐迪南（象式）',
          shortLabelOverride: '斐迪南 TD',
          hpOverride: 300,
          isCommandUnit: true,
          unlimitedEngageRange: true,
          alerted: true,
          camoOverride: 'kursk_ambush',
        },
        {
          type: 'tiger1_e',
          x: -134,
          z: -20,
          yaw: Math.PI / 2,
          sectorTarget: [-92, -20],
          nameOverride: '虎式 Ausf. E（战斗群）',
          shortLabelOverride: '虎式 I',
          hpOverride: 275,
          isCommandUnit: true,
          unlimitedEngageRange: true,
          alerted: true,
          camoOverride: 'dunkelgelb_plain',
        },
        {
          type: 'tiger1_e',
          x: -138,
          z: -56,
          yaw: Math.PI / 2,
          sectorTarget: [-96, -54],
          nameOverride: '虎式 Ausf. E（北岭）',
          shortLabelOverride: '虎式 I',
          hpOverride: 275,
          isCommandUnit: true,
          unlimitedEngageRange: true,
          alerted: true,
          camoOverride: 'kursk_tri',
        },
        {
          type: 'panther_g',
          x: -130,
          z: -12,
          yaw: Math.PI / 2,
          sectorTarget: [-82, -16],
          nameOverride: '黑豹 Ausf. G（前锋）',
          shortLabelOverride: '黑豹 G',
          hpOverride: 225,
          isCommandUnit: true,
          alerted: true,
          unlimitedEngageRange: true,
          camoOverride: 'kursk_ambush',
        },
        {
          type: 'pz4_h',
          x: -132,
          z: -52,
          yaw: Math.PI / 2,
          sectorTarget: [-76, -54],
          alerted: true,
          unlimitedEngageRange: true,
        },
        {
          type: 'stug3_g',
          x: -128,
          z: -4,
          yaw: Math.PI / 2,
          sectorTarget: [-78, -14],
          alerted: true,
          unlimitedEngageRange: true,
        },
      ],
      // FINITE RESERVE WAVES (4 waves every 16s = 12 tanks total, then STOPS with a radio callout!):
      // Timed cleanly to arrive throughout the ~48-65s Hill 252.2 summit capture!
      desperateFlood: {
        intervalSec: 16,
        strikeIntervalSec: 26,
        maxTotalUnits: 12,
        maxTotalStrikes: 3,
        maxActiveAxis: 20,
        spawnX: -142,
        target: [-104, -36],
        pools: [
          ['pz4_h', 'stug3_g', 'panther_g'],
          ['pz4_h', 'stuh42', 'stug3_g'],
          ['tiger1_e', 'pz4_h', 'stug3_g'],
          ['tiger1_e', 'panther_g', 'pz4_h'],
        ],
        exhaustedRadio: {
          sender: '📻 侦察截获 — 预备队已耗尽！',
          text: '这是党卫军最后的本地装甲预备队（12/12 已投入）——德军再无增援！解决掉指挥集群，拿下252.2高地！',
        },
      },
      enemyStrikes: [
        { delay: 16, kind: 'german_stuka_pair', target: 'cluster', radio: '✈️✈️ 斯图卡中队！双机 Ju-87G 反坦克机正俯冲我方突击群！' },
        { delay: 36, kind: 'german_artillery', target: 'cluster', radio: '💥 德军 15cm 防御弹幕砸向252.2高地的接近地！' },
        { delay: 62, kind: 'german_stuka', target: 'cluster', radio: '✈️ Ju-87G 斯图卡再次用 37mm 炮扫过山脊！' },
      ],
    },
  ],
};
