import * as THREE from 'three';
import { GameScene, setActiveArtTreatment } from './engine/scene.js';
import { CinematicUpgrades } from './engine/cinematicUpgrades.js';
import { KV2FoxTank } from './models/kv2Fox.js';
import { ForestWorld, STAGE_CONFIGS } from './world/forest.js';
import { CombatSystem, disposeSubtreeGeometry } from './gameplay/combat.js';
import { SupportSystem, getEnemyKillSupportPoints, LIGHT_ALLY_CALIBER_MULT } from './gameplay/supportSystem.js';
import { EnemyEntity, ENEMY_SPECS, resolveEnemyDirectionalHit } from './models/enemies.js';
import { buildInfantrySquad } from './models/infantry.js';
import { AmbientBattle } from './gameplay/ambientBattle.js';
import { chooseTankDeath, DEATH } from './models/tankDeath.js';
import { SoundEngine } from './audio/sfx.js';
import { MusicManager } from './audio/music.js';
import { VoiceManager } from './audio/voiceManager.js';
import { GameHUD, UPGRADE_CATALOG } from './ui/hud.js';
import { TouchController } from './ui/touchControls.js';
import { HISTORIC_BATTLES, getHistoricBattleById } from './battles/catalog.js';
import { HistoricBattleDirector } from './gameplay/battleDirector.js';
import { renderHistoricBriefing } from './ui/briefing.js';
// NOTE: never name recorder files/endpoints "telemetry"/"analytics"/"tracking" — ad
// blockers (EasyPrivacy) block such URLs, which fails the whole ES-module graph and
// deadens every title button. Hence "session-recorder" + /api/play-log.
import { SessionRecorder } from './session-recorder.js';

const BEST_SCORE_KEY = 'bashful_kv2_best_score_v1';

class BashfulKV2Game {
  constructor() {
    // Select the `?art=` treatment at module level FIRST, before the scene, combat FX and world
    // build any materials — the shell/tracer assets and the ground/road palette are graded at
    // construction/build time, so the active treatment must already be set. (The scene's own
    // setArtTreatment call below is idempotent and still drives the corner label.)
    const _artParam = new URLSearchParams(window.location.search).get('art');
    if (_artParam) setActiveArtTreatment(_artParam);

    // Play-session recorder (stats + 2D replay). Best-effort, never throws.
    this.telemetry = new SessionRecorder();
    this.canvas = document.getElementById('game-canvas');
    this.gameScene = new GameScene(this.canvas);
    this.edgeMarkersEl = document.getElementById('edge-markers');
    this.edgeMarkerPool = [];
    this._edgeVec = new THREE.Vector3();
    // Off-map support UI is hidden in the simplified HUD; keep the feature disabled
    // so its click-targeting can't block the cannon (see _triggerSupportSlot).
    this.supportEnabled = false;
    this.sfx = new SoundEngine();
    this.music = new MusicManager();
    this.voice = new VoiceManager({ music: this.music, sfx: this.sfx });
    this.world = new ForestWorld(this.gameScene.scene);
    this.combat = new CombatSystem(this.gameScene.scene, this.sfx);
    // Wrecks are solid obstacles: the world reads their collision circles, the combat system owns &
    // updates them. Share the one array (mutated in place, never reassigned) so both stay in sync.
    this.world.wreckColliders = this.combat.solidWreckColliders;
    this.support = new SupportSystem(this.gameScene.scene, this.combat, this.sfx);
    this.hud = new GameHUD();
    this.hud.setMusicMutedIcon(this.music.muted);
    this.touchSupportPointerId = null;

    this.player = new KV2FoxTank();
    this.gameScene.scene.add(this.player.root);

    // Occluded-target silhouettes (Diablo/LoL style): tanks hidden behind tall buildings still read
    // as a flat tinted outline drawn through the wall. Built once here; enemies attach on spawn.
    this._initSilhouettes();

    // Game mode & progression state
    this.mode = 'title'; // 'title' | 'briefing' | 'playing' | 'paused' | 'garage' | 'victory' | 'gameover'
    this.playMode = 'patrol'; // 'patrol' | 'historic'
    this.activeBattleCfg = null;
    this.battleDirector = null;
    this.preBattleGarage = false;
    this.spawnInvulnTimer = 0;
    this.stageIndex = 0;
    this.maxLives = 3;
    this.lives = this.maxLives;
    this.score = 0;
    this.stageStartScore = 0;
    this.stageStartKills = 0;
    this.stageStartTrees = 0;
    this.stageStartBuffs = { superHe: 0, espressoTimer: 0, shield: false };
    this.bestScore = Number(localStorage.getItem(BEST_SCORE_KEY) || 0);
    this.hud.setBestScore(this.bestScore);
    this.scrapStars = 0;
    this.totalKills = 0;
    this.combo = 1;
    this.comboTimer = 0;

    this.upgrades = { loader: 0, armor: 0, engine: 0, heCharge: 0 };

    // Player physics & combat state
    this.debugGodMode = false;
    this.playerPos = new THREE.Vector3();
    this.playerYaw = Math.PI;
    this.playerSpeed = 0;
    this.playerRadius = 2.05;
    this.hp = 140;
    this.maxHp = 140;
    this.reloadTimer = 0;
    this.wasReloading = false;
    this.exhaustTimer = 0;
    this.ricochetToastCd = 0;
    this.barrierRamCd = 0; // gates the solid-trap ram chip-damage tick (once per ram, not per frame)
    this.enemyArmorToastCd = 0;
    this.allyRicochetSfxCd = 0;

    // Buffs
    this.buffs = {
      superHe: 0,
      espressoTimer: 0,
      shield: false,
    };

    // Controls
    this.keys = new Set();
    this.aimMode = 'hull'; // 'hull' | 'keys' | 'mouse' | 'touch'
    this.mouseGround = new THREE.Vector3();
    this.touch = new TouchController({
      onFirePress: () => {
        this._unlockAudio();
        // Touch fire is the gesture analog of keyboard Space: during the victory
        // cinematic it skips; otherwise it fires the cannon while playing.
        if (this.mode === 'victory_cinematic') {
          this._skipCinematic();
          return;
        }
        if (this.mode === 'playing') {
          this._tryFirePlayer();
        }
      },
      onCenterTurret: () => {
        this._unlockAudio();
        if (this.mode === 'victory_cinematic') {
          this._skipCinematic();
          return;
        }
        if (this.mode === 'playing') {
          this.aimMode = 'hull';
          this.hud.showBanner('炮塔已回正（锁定车体）', 1400);
        }
      },
    });

    // Enemies & Stage Spawning
    this.enemies = [];
    this.boss = null;
    this.bossSpawned = false;
    this.ambushTimer = 5.5;
    this.stageClearDelay = 0;

    // Suppression (item 7): sustained MG fire on the tank narrows the field of vision. 0..1;
    // ramps with hits, decays over ~2s. Drives a DOM edge-vignette + a hair of camera zoom-in.
    this.suppression = 0;
    this._suppressedOnce = false;
    this.suppressionEl = document.getElementById('suppression-vignette');
    // Overhang transparency (item 1): live per-building fade state keyed on the forest's building
    // records, rebuilt each stage load (only stages with buildings use it — Cologne).
    this._buildingFades = null;

    // Counterattack defend-phase (round 3 item 3) + friendly infantry (item 6). Cologne only:
    // clearing the plaza triggers a distant enemy column to roll in to retake it while Soviet
    // infantry dig in at a pulsing defend ring. State reset on every stage load.
    this._defendPhase = false;
    this._defendRing = null;
    this._defendRallies = null;
    this.friendlyInfantry = [];
    this._counterattackPending = null; // plaza outpost awaiting garrison clear before the counterattack
    this._counterattackHintTimer = 0;
    this._defendArrival = null;        // friendly-arrival cutscene state machine
    this._allyRings = [];              // pulsing green under-rings per friendly squad
    this._allyLabels = [];             // fading 友军 floating labels
    this._beats = [];                  // tiny scheduled-beat queue (dig-in pop-ins etc.)
    this.defendIndicatorEl = document.getElementById('defend-indicator');

    this.clock = 0;
    this.lastFrame = performance.now();

    this._bindEvents();
    const urlParams = new URLSearchParams(window.location.search);
    // Art-style prototype selector (?art=gritty|weathered|stark). Applied before any stage
    // loads so the title showcase and every stage render in the chosen serious treatment.
    const artParam = urlParams.get('art');
    if (artParam && this.gameScene.setArtTreatment(artParam)) {
      this._showArtLabel(artParam);
    }
    const screenParam = urlParams.get('screen');
    const stageParam = Number(urlParams.get('stage'));
    const battleParam = urlParams.get('battle');
    const cineParam = urlParams.get('cine');
    if (cineParam === 'play') {
      // `?cine=play` arms the readable cinematic preset but lands on the NORMAL title screen.
      // The cine layer only attaches when a Cologne run actually starts (开始游戏 → Cologne, or
      // mission-select → any stage): see `_armCinePlayForStage` wired into `_loadStage`. This keeps
      // the title stock and guarantees a clean teardown/rebuild on every stage transition.
      this.cinePlayArmed = true;
      this._setupTitleShowcase();
    } else if (cineParam !== null) {
      // `?cine=N` (numeric) = the INSTANT demo mode for recordings: force-boot the Cologne ruins
      // (array index 5 / 第六关 · 科隆废墟) straight into play and layer steps 1..N cumulatively.
      // `setCineLevel(n)` steps them live. No `?cine` param at all = this branch never runs (stock).
      this.stageIndex = 5;
      this.lives = this.maxLives;
      this._snapshotStageStart();
      this.mode = 'playing';
      this._loadStage(this.stageIndex, true);
      this.hud.showScreen('playing');
      this.cine = new CinematicUpgrades(this);
      this.cine.setCineLevel(Number(cineParam));
    } else if (battleParam) {
      const bCfg = getHistoricBattleById(battleParam);
      if (urlParams.get('god') === '1') this.debugGodMode = true;
      if (urlParams.get('briefing') === '1') {
        this.openHistoricBriefing(bCfg.id);
      } else if (urlParams.get('garage') === '1') {
        this.activeBattleCfg = bCfg;
        this.openPreBattleGarage();
      } else {
        this.upgrades = { loader: 1, armor: 1, engine: 1, heCharge: 1 };
        this.startHistoricBattle(bCfg);
        const hqPts = Number(urlParams.get('hqpts'));
        if (hqPts > 0 && !Number.isNaN(hqPts)) this.support.addPoints(hqPts, false);
        if (urlParams.get('stuka') === '1' && this.battleDirector) {
          this.battleDirector._launchGermanStuka(this.playerPos.clone().add(new THREE.Vector3(-4, 0, 0)));
        }
        const phaseParam = Number(urlParams.get('phase'));
        if (phaseParam >= 2 && phaseParam <= 3 && this.battleDirector) {
          this.battleDirector._beginPhase(phaseParam - 1, this.enemies);
        }
        const ditchParam = urlParams.get('ditch');
        if ((ditchParam === '1' || ditchParam === 'ai') && this.battleDirector) {
          this.battleDirector._beginPhase(2, this.enemies);
          this.gameScene.cancelCinematic?.();
          this.hud.hideCinematicLetterbox?.();
          if (ditchParam === 'ai') {
            // Spawn an allied SU-152 right east of the intact northern AT ditch (x = -46, z = -54)
            // with enemies cleared nearby so we can watch it autonomously blast & cross the ditch!
            for (const e of this.enemies) {
              if (!e.alive) continue;
              if (Math.hypot(e.pos.x - -56, e.pos.z - -54) < 34) {
                e.alive = false;
                if (e.root && e.root.parent) e.root.parent.remove(e.root);
              }
            }
            this.battleDirector.spawnAlly({ type: 'su152', x: -46, z: -54, yaw: -Math.PI * 0.5, targetSector: 'hill' });
            this.playerPos.set(-34, 0, -52);
            this.playerYaw = -Math.PI * 0.5;
          } else {
            // Position KV-2 directly east of the cut northern track AT ditch (x = -56, z = -54) facing west!
            this.playerPos.set(-43, 0, -54);
            this.playerYaw = -Math.PI * 0.5;
          }
          this.player.turretYaw = 0;
          this.player.root.position.copy(this.playerPos);
          this.player.root.rotation.y = this.playerYaw;
          this.aimMode = 'mouse';
          this.mouseGround.set(-56, 0, -54);
        }
        if (urlParams.get('victory') === '1' && this.battleDirector) {
          this.battleDirector._beginPhase(2, this.enemies);
          for (const e of this.battleDirector.commandEnemies) {
            e.alive = false;
            if (e.root && e.root.parent) e.root.parent.remove(e.root);
          }
          const hillSec = this.battleDirector.sectorState.hill;
          if (hillSec) {
            for (const e of this.enemies) {
              if (!e.alive) continue;
              if (Math.hypot(e.pos.x - hillSec.x, e.pos.z - hillSec.z) <= (hillSec.radius || 22) + 10) {
                e.alive = false;
                if (e.root && e.root.parent) e.root.parent.remove(e.root);
              }
            }
            hillSec.progress = 1;
            hillSec.owner = 'soviet';
            this.world.setSectorVisual('hill', 'soviet', 1);
          }
        }
      }
    } else if (screenParam === 'garage') {
      this._loadStage(0, true);
      this.scrapStars = 8;
      this.mode = 'garage';
      this.hud.showScreen('garage');
      this._refreshGarageUI();
    } else if (screenParam === 'victory') {
      this._loadStage(4, true);
      this.mode = 'victory';
      this.hud.renderEndScreen({
        victory: true,
        score: 88450,
        kills: 64,
        trees: 112,
        best: Math.max(this.bestScore, 88450),
      });
      this.hud.showScreen('victory');
    } else if (stageParam >= 1 && stageParam <= STAGE_CONFIGS.length) {
      this.stageIndex = stageParam - 1;
      this.lives = this.maxLives;
      this._snapshotStageStart();
      this.mode = 'playing';
      this._loadStage(this.stageIndex, true);
      const px = urlParams.get('px');
      const pz = urlParams.get('pz');
      if (px !== null && pz !== null && !Number.isNaN(Number(px)) && !Number.isNaN(Number(pz))) {
        this.playerPos.set(Number(px), 0, Number(pz));
        this.player.root.position.copy(this.playerPos);
      }
      const hqPts = Number(urlParams.get('hqpts'));
      if (hqPts > 0 && !Number.isNaN(hqPts)) {
        this.support.addPoints(hqPts, false);
      }
      if (urlParams.get('god') === '1') {
        this.debugGodMode = true;
      }
      if (urlParams.get('boss') === '1') {
        for (const op of this.world.outposts) {
          if (op.alive) this.world.destroyOutpost(op);
        }
        this._spawnStageBoss();
      }
      this.hud.showScreen('playing');
      this._playObjectiveIntro(STAGE_CONFIGS[this.stageIndex]);
    } else {
      this._setupTitleShowcase();
    }
    requestAnimationFrame((now) => this._loop(now));
  }

  _unlockAudio() {
    this.sfx.unlock();
    this.music.unlock(this.sfx.ctx);
    this.voice.unlock(this.sfx.ctx);
  }

  _toggleMusic() {
    this._unlockAudio();
    const muted = this.music.toggleMute();
    this.hud.setMusicMutedIcon(muted);
    if (this.mode === 'playing' || this.mode === 'paused') {
      this.hud.showBanner(muted ? '🎵 音乐：关闭' : '🎵 音乐：开启', 1500);
    }
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      this._unlockAudio();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      // Intercept browser F1-F7 defaults (Help / Reload F5 / Focus URL / Caret) during Historic Battles!
      if (
        this.mode === 'playing' &&
        this.playMode === 'historic' &&
        this.battleDirector &&
        ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7'].includes(e.code)
      ) {
        e.preventDefault();
      }
      this.keys.add(e.code);

      if (e.code === 'Escape') {
        if ((this.mode === 'playing' || this.mode === 'victory_cinematic') && this.gameScene.isCinematicActive()) {
          this._skipCinematic();
          return;
        }
        if (this.mode === 'playing' && this.support.isTargeting()) {
          this.support.cancelTargeting();
          this.hud.showBanner('支援目标选择已取消 —— 炮塔控制已恢复。', 1600);
          return;
        }
        if (this.mode === 'playing') this.setPaused(true);
        else if (this.mode === 'paused') this.setPaused(false);
      } else if (e.code === 'KeyP') {
        if (this.mode === 'playing') this.setPaused(true);
        else if (this.mode === 'paused') this.setPaused(false);
      } else if (e.code === 'KeyM') {
        if (this.mode === 'playing' || this.mode === 'paused') {
          this._toggleMusic();
        }
      }

      if (this.mode === 'victory_cinematic' && e.code === 'Space') {
        this._skipCinematic();
        return;
      }

      if (this.mode === 'playing') {
        if (e.code === 'Space' && this.gameScene.isCinematicActive()) {
          this._skipCinematic();
          return;
        }
        if (e.code === 'Digit1' || e.code === 'Numpad1') {
          this._triggerSupportSlot(1);
        } else if (e.code === 'Digit2' || e.code === 'Numpad2') {
          this._triggerSupportSlot(2);
        } else if (e.code === 'Digit3' || e.code === 'Numpad3') {
          this._triggerSupportSlot(3);
        }
        if (e.code === 'KeyJ' || e.code === 'KeyK') {
          this.aimMode = 'keys';
        }
        if (e.code === 'KeyR' || e.code === 'KeyL') {
          this.aimMode = 'hull';
          this.hud.showBanner('炮塔已回正（锁定车体）', 1400);
        }
        if (this.playMode === 'historic' && this.battleDirector) {
          if (e.code === 'F1') this.battleDirector.selectAllyGroup('light');
          else if (e.code === 'F2') this.battleDirector.selectAllyGroup('medium');
          else if (e.code === 'F3') this.battleDirector.selectAllyGroup('heavy');
          else if (e.code === 'F4') this.battleDirector.selectAllyGroup('all');
          else if (e.code === 'F5') this.battleDirector.issueAllyOrder('push');
          else if (e.code === 'F6') this.battleDirector.issueAllyOrder('rally');
          else if (e.code === 'F7') this.battleDirector.issueAllyOrder('defend_hq');
          else if (e.code === 'KeyF') this.battleDirector.cycleAllyStance();
        }
        if (e.code === 'Space') {
          this._tryFirePlayer();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    // Suppress right-click context menu on canvas so RMB cleanly cancels Foxhole HQ targeting!
    this.canvas.addEventListener('contextmenu', (e) => {
      if (this.mode === 'playing') e.preventDefault();
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.mode !== 'playing') return;
      // Mobile touch Il-2 drag targeting
      if (this.touchSupportPointerId !== null && e.pointerId === this.touchSupportPointerId && this.support.isTargeting()) {
        e.preventDefault();
        const pt = this.gameScene.screenToGround(e.clientX, e.clientY);
        if (pt) this.support.updateTargetingCursor(pt);
        return;
      }
      // Ignore touch pointers and never hijack mobile Touch UI with synthetic mouse events!
      if (e.pointerType === 'touch' || this.touch.active) return;
      const pt = this.gameScene.screenToGround(e.clientX, e.clientY);
      if (!pt) return;
      if (this.support.isTargeting()) {
        // Mouse controls Foxhole HQ support cursor instead of turning KV-2 turret!
        this.support.updateTargetingCursor(pt);
        return;
      }
      this.mouseGround.copy(pt);
      this.aimMode = 'mouse';
      this.touch.aimActive = false;
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      this._unlockAudio();
      if (this.mode !== 'playing') return;

      // Mobile touch battlefield tap / drag while Foxhole HQ support targeting is active
      if (e.pointerType === 'touch' || this.touch.active) {
        if (!this.support.isTargeting()) return;
        e.preventDefault();
        const pt = this.gameScene.screenToGround(e.clientX, e.clientY);
        if (!pt) return;
        if (this.support.targetingMode === 'il2_start') {
          this.touchSupportPointerId = e.pointerId;
          this.support.handleTouchIl2DragStart(pt);
        } else {
          const res = this.support.handleTargetingClick(pt);
          if (res && res.launched && res.type) {
            this.music.playSupportStinger(res.type, this.sfx.ctx);
          }
          if (res && res.message) this.hud.showBanner(res.message, 2800);
        }
        return;
      }

      // Desktop PC: Right-click cancels Foxhole HQ targeting and restores turret control!
      if (e.button === 2) {
        if (this.support.isTargeting()) {
          e.preventDefault();
          this.support.cancelTargeting();
          this.hud.showBanner('支援目标选择已取消 —— 炮塔控制已恢复。', 1600);
        }
        return;
      }

      if (e.button === 0) {
        const pt = this.gameScene.screenToGround(e.clientX, e.clientY);
        if (this.support.isTargeting()) {
          if (pt) {
            const res = this.support.handleTargetingClick(pt);
            if (res && res.launched && res.type) {
              this.music.playSupportStinger(res.type, this.sfx.ctx);
            }
            if (res && res.launched && res.message) this.hud.showBanner(res.message, 2800);
          }
          return;
        }
        if (pt) {
          this.mouseGround.copy(pt);
          this.aimMode = 'mouse';
          this.touch.aimActive = false;
        }
        this._tryFirePlayer();
      }
    });

    const endTouchSupportDrag = (e) => {
      if (this.touchSupportPointerId === null || e.pointerId !== this.touchSupportPointerId) return;
      this.touchSupportPointerId = null;
      const pt = this.gameScene.screenToGround(e.clientX, e.clientY);
      const res = this.support.handleTouchIl2DragEnd(pt);
      if (res && res.launched && res.type) {
        this.music.playSupportStinger(res.type, this.sfx.ctx);
      }
      if (res && res.message) this.hud.showBanner(res.message, 2800);
    };
    window.addEventListener('pointerup', endTouchSupportDrag);
    window.addEventListener('pointercancel', endTouchSupportDrag);

    // Foxhole HQ HUD buttons ([1], [2], [3]) & Cancel button (stopPropagation avoids canvas click-through!)
    for (const slot of [1, 2, 3]) {
      const btn = document.getElementById(`fhq-btn-${slot}`);
      if (btn) {
        btn.addEventListener('pointerdown', (e) => e.stopPropagation());
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this._unlockAudio();
          if (this.mode === 'playing') this._triggerSupportSlot(slot);
        });
      }
    }
    const cancelBtn = document.getElementById('btn-cancel-support');
    if (cancelBtn) {
      cancelBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      cancelBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.support.cancelTargeting()) {
          this.hud.showBanner('支援目标选择已取消。', 1500);
        }
      });
    }
    const cinSkipBtn = document.getElementById('btn-cinematic-skip');
    if (cinSkipBtn) {
      cinSkipBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      cinSkipBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this._skipCinematic();
      });
    }

    // UI Buttons
    document.getElementById('btn-start').addEventListener('click', () => {
      this._unlockAudio();
      this.startNewCampaign();
    });
    this._setupMissionSelect();
    const btnHistoric = document.getElementById('btn-historic-battles');
    if (btnHistoric) {
      btnHistoric.addEventListener('click', () => {
        this._unlockAudio();
        this.openHistoricBriefing(HISTORIC_BATTLES[0].id);
      });
    }
    const btnBriefBack = document.getElementById('btn-briefing-back');
    if (btnBriefBack) {
      btnBriefBack.addEventListener('click', () => this._returnToTitle());
    }
    const btnBriefGarage = document.getElementById('btn-briefing-garage');
    if (btnBriefGarage) {
      btnBriefGarage.addEventListener('click', () => {
        this._unlockAudio();
        this.openPreBattleGarage();
      });
    }
    const btnGarageReset = document.getElementById('btn-garage-reset');
    if (btnGarageReset) {
      btnGarageReset.addEventListener('click', () => {
        if (!this.preBattleGarage || !this.activeBattleCfg) return;
        this.upgrades = { loader: 0, armor: 0, engine: 0, heCharge: 0 };
        this.scrapStars = this.activeBattleCfg.preBattleUpgradeStars || 4;
        this.sfx.playPickup();
        this._refreshGarageUI();
      });
    }
    const btnPause = document.getElementById('btn-pause');
    btnPause.addEventListener('pointerdown', (e) => e.stopPropagation());
    btnPause.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.mode === 'playing') this.setPaused(true);
    });
    const btnMute = document.getElementById('btn-mute');
    btnMute.addEventListener('pointerdown', (e) => e.stopPropagation());
    btnMute.addEventListener('click', (e) => {
      e.stopPropagation();
      this._unlockAudio();
      const muted = this.sfx.toggleMute();
      this.voice.setMuted(muted);
      this.hud.setMutedIcon(muted);
    });
    const btnMusic = document.getElementById('btn-music');
    if (btnMusic) {
      btnMusic.addEventListener('pointerdown', (e) => e.stopPropagation());
      btnMusic.addEventListener('click', (e) => {
        e.stopPropagation();
        this._toggleMusic();
      });
    }
    // Mount & Blade Allied Division Command Deck clickable buttons (F1-F4 select -> F5-F7 order)
    for (const btn of document.querySelectorAll('.cmd-grp-btn[data-ally-group]')) {
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.playMode === 'historic' && this.battleDirector) {
          this.battleDirector.selectAllyGroup(btn.dataset.allyGroup);
        }
      });
    }
    for (const btn of document.querySelectorAll('.cmd-ord-btn[data-ally-order]')) {
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.playMode === 'historic' && this.battleDirector) {
          this.battleDirector.issueAllyOrder(btn.dataset.allyOrder);
        }
      });
    }
    document.getElementById('btn-resume').addEventListener('click', () => this.setPaused(false));
    document.getElementById('btn-restart-stage').addEventListener('click', () => {
      this._unlockAudio();
      if (this.playMode === 'historic' && this.activeBattleCfg) {
        this.startHistoricBattle(this.activeBattleCfg);
        return;
      }
      this.score = this.stageStartScore;
      this.totalKills = this.stageStartKills;
      this.world.treesToppledCount = this.stageStartTrees;
      this.combo = 1;
      this.comboTimer = 0;
      this.buffs = { ...this.stageStartBuffs };
      this.mode = 'playing';
      this.music.setPaused(false);
      this._loadStage(this.stageIndex, true);
      this.hud.showScreen('playing');
    });
    document.getElementById('btn-quit-title').addEventListener('click', () => this._returnToTitle());
    document.getElementById('btn-next-stage').addEventListener('click', () => {
      this._unlockAudio();
      if (this.preBattleGarage && this.activeBattleCfg) {
        this.preBattleGarage = false;
        this.startHistoricBattle(this.activeBattleCfg);
        return;
      }
      // Spend any leftover stars for the player before rolling out (so upgrades
      // never go to waste if they skip the garage).
      const autoBought = this._autoSpendStars();
      this.stageIndex++;
      this._snapshotStageStart();
      this.mode = 'playing';
      this._loadStage(this.stageIndex, false);
      this.hud.showScreen('playing');
      if (autoBought > 0) this.hud.showBanner('坦克已自动升级！💪', 2800);
      this._playObjectiveIntro(STAGE_CONFIGS[this.stageIndex]);
    });
    document.getElementById('btn-retry-stage').addEventListener('click', () => {
      this._unlockAudio();
      if (this.playMode === 'historic' && this.activeBattleCfg) {
        this.startHistoricBattle(this.activeBattleCfg);
      } else {
        this._retryCurrentStage();
      }
    });
    document.getElementById('btn-play-again').addEventListener('click', () => {
      this._unlockAudio();
      if (this.playMode === 'historic' && this.activeBattleCfg) {
        this.openHistoricBriefing(this.activeBattleCfg.id);
      } else {
        this.startNewCampaign();
      }
    });
    document.getElementById('btn-end-title').addEventListener('click', () => this._returnToTitle());
  }

  _disposeHistoricBattle() {
    this.voice.stop();
    if (this.battleDirector) {
      this.battleDirector.dispose();
      this.battleDirector = null;
    }
    this.hud.setTier1SupportLabel('2× BT-7', '[1] Call 2× BT-7 Escort Tanks (35 pts · Max 4 active)', 35);
  }

  // Tiny fixed corner tag naming the active art-style prototype, so treatments are easy to
  // tell apart while comparing (?art=gritty|weathered|stark). Prototype-only UI.
  _showArtLabel(id) {
    const tag = document.createElement('div');
    tag.textContent = `美术预览 / art: ${id}`;
    tag.style.cssText =
      'position:fixed;left:8px;bottom:8px;z-index:9999;padding:4px 9px;border-radius:7px;' +
      'font:700 12px system-ui,sans-serif;letter-spacing:.4px;color:#f4ead2;' +
      'background:rgba(20,22,24,.72);border:1px solid rgba(255,255,255,.25);pointer-events:none;';
    document.body.appendChild(tag);
  }

  _setupTitleShowcase() {
    this._disposeHistoricBattle();
    this.playMode = 'patrol';
    this.preBattleGarage = false;
    this._loadStage(0, true);
    this.mode = 'title';
    this.hud.showScreen('title');
  }

  // Builds the title-screen mission picker: one button per stage; clicking jumps straight
  // into that mission. Lets the player replay / practise any level (e.g. Cologne) directly.
  _setupMissionSelect() {
    const toggle = document.getElementById('btn-mission-select');
    const list = document.getElementById('mission-list');
    if (!toggle || !list) return;
    STAGE_CONFIGS.forEach((cfg, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mission-btn';
      b.textContent = `${i + 1} · ${cfg.shortName}`;
      b.addEventListener('click', () => {
        this._unlockAudio();
        this.startCampaignAt(i);
      });
      list.appendChild(b);
    });
    toggle.addEventListener('click', () => list.classList.toggle('open'));
  }

  openHistoricBriefing(battleId) {
    this._disposeHistoricBattle();
    this.playMode = 'historic';
    this.activeBattleCfg = getHistoricBattleById(battleId);
    renderHistoricBriefing(this.activeBattleCfg);
    this.mode = 'briefing';
    this.hud.showScreen('briefing');
    this.voice.preloadKeys();
    this.voice.play('briefing', { force: true });
  }

  openPreBattleGarage() {
    this.voice.stop();
    if (!this.activeBattleCfg) this.activeBattleCfg = HISTORIC_BATTLES[0];
    this.playMode = 'historic';
    this.preBattleGarage = true;
    this.upgrades = { loader: 0, armor: 0, engine: 0, heCharge: 0 };
    this.scrapStars = this.activeBattleCfg.preBattleUpgradeStars || 4;
    this.mode = 'garage';
    this.hud.showScreen('garage');
    this._refreshGarageUI();
  }

  startHistoricBattle(battleCfg) {
    this._disposeHistoricBattle();
    this.playMode = 'historic';
    this.preBattleGarage = false;
    this.activeBattleCfg = battleCfg;

    this._clearEnemies();
    this.combat.clear();
    this.support.resetForStage();
    this.hud.setTier1SupportLabel('2× BT-7', '[1] Call 2× BT-7 Wingmen (35 pts · Max 4 active)', 35);
    this.touchSupportPointerId = null;

    this.maxLives = battleCfg.maxLives || 3;
    this.lives = this.maxLives;
    this.score = 0;
    this.totalKills = 0;
    this.world.treesToppledCount = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.buffs = { superHe: 0, espressoTimer: 0, shield: false };

    const mapCfg = this.world.buildCustomStage(battleCfg.map);
    this.telemetry.stageStart({ mode: 'historic', battleId: battleCfg.id, title: battleCfg.title });
    this.gameScene.applyBiomeLighting(mapCfg);
    this.player.setNightMode(!!mapCfg.isTwilight);

    this.maxHp = 140 + this.upgrades.armor * 35;
    this.hp = this.maxHp;
    this.playerPos.set(mapCfg.playerStart.x, 0, mapCfg.playerStart.z);
    this.playerYaw = mapCfg.playerStart.yaw;
    this.playerSpeed = 0;
    this.player.turretYaw = 0;
    this.aimMode = 'hull';
    this.reloadTimer = 0;
    this.wasReloading = false;
    this.spawnInvulnTimer = 2.0;

    this.player.root.position.copy(this.playerPos);
    this.player.root.rotation.y = this.playerYaw;
    this.player.setShieldVisible(false);

    if (mapCfg.staticPickups) {
      for (const sp of mapCfg.staticPickups) {
        this.combat.spawnPickup(sp.x, sp.z, sp.kind || sp.type, true);
      }
    }

    // Battle-themed Foxhole HQ Tier 1 label & cost
    const t1 = battleCfg.foxholeHq?.tier1;
    if (t1) {
      this.hud.setTier1SupportLabel(
        t1.label || 'T-70M',
        `[1] Call ${t1.label} ${t1.sublabel || 'Escort'} (${t1.cost} pts · Max ${t1.maxActive} active)`,
        t1.cost || 25
      );
    }

    this.battleDirector = new HistoricBattleDirector(battleCfg, {
      scene: this.gameScene.scene,
      world: this.world,
      combat: this.combat,
      support: this.support,
      sfx: this.sfx,
      music: this.music,
      voice: this.voice,
      hud: this.hud,
      playCinematic: (cfg) => this._playCinematicShot(cfg),
    });
    this.voice.preloadKeys();
    this.battleDirector.start(this.enemies);

    this.mode = 'playing';
    this.hud.showScreen('playing');
    this.music.setPaused(false);
    this.music.playRandomPatrol(this.sfx.ctx);
  }

  _playCinematicShot({ x, z, duration = 4.2, zoom = 1.22, orbitSpeed = 0, keepOnEnd = false, keepLetterbox = false, caption = '', onEnd = null }) {
    if (this.mode !== 'playing' && this.mode !== 'victory_cinematic') return;
    this.support.cancelTargeting();
    this.hud.showCinematicLetterbox(caption);
    this.gameScene.playCinematicShot({
      x,
      z,
      duration,
      zoom,
      orbitSpeed,
      keepOnEnd,
      onEnd: () => {
        // Chained tour shots keep the letterbox up so the bars don't flash between stops.
        if (!keepLetterbox) this.hud.hideCinematicLetterbox();
        this.spawnInvulnTimer = Math.max(this.spawnInvulnTimer, 1.0);
        if (onEnd) onEnd();
      },
    });
  }

  _skipCinematic() {
    // Skip aborts the WHOLE objectives tour, not just the current leg.
    if (this._objectiveTour) this._objectiveTour.aborted = true;
    // Skip also aborts the whole friendly-arrival sequence (snap all spawns to final positions).
    if (this._defendArrival) this._defendArrival.aborted = true;
    if (!this.gameScene.isCinematicActive()) return;
    this.gameScene.skipCinematic();
    this.hud.hideCinematicLetterbox();
    this.spawnInvulnTimer = Math.max(this.spawnInvulnTimer, 0.8);
  }

  // Opening fly-to at the start of a patrol mission: pan the camera to the final objective
  // (the boss staging clearing, else the last outpost) so the player sees where they're
  // ultimately headed, then glide back and hand over control. Input stays frozen during the
  // pan via isCinematicActive(). Mirrors how the historic battles open.
  _playObjectiveIntro(cfg) {
    if (!cfg) return;
    // Objectives tour v2: ONE continuous sweep — the camera flies a single smooth path visiting
    // objective 1 → 2 → boss staging WITHOUT returning to the player between stops, then one glide
    // home. Each intermediate leg uses keepOnEnd so the camera never springs back mid-tour (that was
    // the old ping-pong); the next leg simply pans from the current target to the next. If the
    // objective groups are clustered (e.g. Cologne's single plaza stronghold), a single wide
    // establishing shot of the whole area replaces the per-group stops. ≤8s, fully skippable.
    try {
      // Distinct objective-group centres.
      const groups = [];
      const seen = new Set();
      for (const op of cfg.outposts || []) {
        const label = op.groupLabel || '据点';
        if (seen.has(label)) continue;
        seen.add(label);
        groups.push({ x: op.targetX ?? op.x ?? 0, z: op.targetZ ?? op.z ?? 0, label });
      }

      const stops = [];
      if (groups.length > 1) {
        // Are they clustered? (all within ~26u of their collective centroid) → one wide shot.
        const cx = groups.reduce((s, g) => s + g.x, 0) / groups.length;
        const cz = groups.reduce((s, g) => s + g.z, 0) / groups.length;
        const spread = Math.max(...groups.map((g) => Math.hypot(g.x - cx, g.z - cz)));
        if (spread <= 26) {
          stops.push({ x: cx, z: cz, zoom: 1.6, caption: '目标区域：清剿全部据点' });
        } else {
          for (const g of groups) stops.push({ x: g.x, z: g.z, zoom: 1.16, caption: `目标据点：${g.label}` });
        }
      } else if (groups.length === 1) {
        stops.push({ x: groups[0].x, z: groups[0].z, zoom: 1.4, caption: `目标据点：${groups[0].label}` });
      }
      const b = cfg.boss;
      if (b) stops.push({ x: b.targetX ?? b.x ?? 0, z: b.targetZ ?? b.z ?? 0, zoom: 1.2, caption: '首领据守此处 ⚑' });
      if (!stops.length) return;

      // Budget holds so the whole sweep (each leg's ~0.72s pan-in + hold, + a 0.9s glide home) stays
      // ≤ ~8s. With 2–3 stops that's ~1.2s holds.
      const hold = Math.max(0.8, Math.min(1.5, 5.2 / (stops.length + 1)));
      const ps = cfg.playerStart || { x: this.playerPos.x, z: this.playerPos.z };
      const tour = { aborted: false };
      this._objectiveTour = tour;
      let k = 0;
      const playNext = () => {
        if (this.mode !== 'playing') { this._objectiveTour = null; return; }
        if (tour.aborted) {
          // Smooth hand-back: one quick glide home, hide the letterbox, return control.
          this._objectiveTour = null;
          this._playCinematicShot({ x: ps.x, z: ps.z, duration: 0.6, zoom: 1.1, caption: '' });
          return;
        }
        if (k >= stops.length) {
          this._objectiveTour = null;
          this._playCinematicShot({ x: ps.x, z: ps.z, duration: 0.9, zoom: 1.1, caption: '' });
          return;
        }
        const s = stops[k++];
        // keepOnEnd: the leg ends AT its target (no spring back to the player); keepLetterbox: the
        // bars stay up so there's no flicker between legs → one continuous sweep.
        this._playCinematicShot({
          x: s.x, z: s.z, duration: hold, zoom: s.zoom || 1.16,
          caption: s.caption, keepLetterbox: true, keepOnEnd: true, onEnd: playNext,
        });
      };
      playNext();
    } catch {
      /* eye-candy only — swallow so the tour can never break the game */
      this._objectiveTour = null;
    }
  }

  _returnToTitle() {
    this.gameScene.cancelCinematic();
    this.hud.hideCinematicLetterbox();
    this.sfx.updateEngine(0, false);
    this.music.setPaused(false);
    this.music.fadeOutAndStop(0.6);
    this.touch.resetInputs();
    this.support.cancelTargeting();
    this._setupTitleShowcase();
  }

  setPaused(paused) {
    this.mode = paused ? 'paused' : 'playing';
    this.hud.showScreen(this.mode);
    this.music.setPaused(paused);
    if (paused) {
      this.voice.stop();
      this.gameScene.cancelCinematic();
      this.hud.hideCinematicLetterbox();
      this.sfx.updateEngine(0, false);
      this.touch.resetInputs();
      this.support.cancelTargeting();
    }
  }

  _snapshotStageStart() {
    this.stageStartScore = this.score;
    this.stageStartKills = this.totalKills;
    this.stageStartTrees = this.world.treesToppledCount;
    this.stageStartBuffs = {
      superHe: this.buffs.superHe,
      espressoTimer: this.buffs.espressoTimer,
      shield: this.buffs.shield,
    };
  }

  _retryCurrentStage() {
    if (this.lives <= 0) {
      this.startNewCampaign();
      return;
    }
    // Reset score & stats earned during the failed attempt while keeping all prior-level upgrades & power-ups!
    this.score = this.stageStartScore;
    this.totalKills = this.stageStartKills;
    this.world.treesToppledCount = this.stageStartTrees;
    this.combo = 1;
    this.comboTimer = 0;
    this.buffs = { ...this.stageStartBuffs };

    this.mode = 'playing';
    // Keep the defenders already destroyed dead — only the survivors respawn.
    this._loadStage(this.stageIndex, true, this.lastRunDeadPrep);
    this.hud.showScreen('playing');
    this.hud.showBanner(
      `🦊 害羞狐狸找到了一辆备用 KV-2，继续推进！（剩余 ${this.lives} 辆车）`,
      4200
    );
  }

  startNewCampaign() {
    // When `?cine=play` armed the cinematic preset, 开始游戏 drops straight into Cologne (the only
    // stage the cine layer decorates); otherwise it starts the campaign at the tutorial.
    this.startCampaignAt(this.cinePlayArmed ? 5 : 0);
  }

  /**
   * Begins a run at an arbitrary stage (mission select). Resets run state; for a
   * directly-selected later mission (index > 0) it pre-fits the KV-2 with a fair level of
   * upgrades (~matching how far a player would have progressed) so mid/late missions are
   * playable from a cold start rather than brutally under-gunned.
   */
  startCampaignAt(stageIndex) {
    this._disposeHistoricBattle();
    this.playMode = 'patrol';
    this.preBattleGarage = false;
    const idx = Math.max(0, Math.min(STAGE_CONFIGS.length - 1, stageIndex | 0));
    this.stageIndex = idx;
    this.lives = this.maxLives;
    this.score = 0;
    this.scrapStars = 0;
    this.totalKills = 0;
    this.world.treesToppledCount = 0;
    this.combo = 1;
    this.comboTimer = 0;
    const kit = Math.min(3, idx); // pre-fitted upgrades for directly-selected later missions
    this.upgrades = { loader: kit, armor: kit, engine: kit, heCharge: kit };
    this.buffs = { superHe: 0, espressoTimer: 0, shield: false };
    this._snapshotStageStart();

    this.mode = 'playing';
    this._loadStage(idx, true);
    this.hud.showScreen('playing');
    const cfg = STAGE_CONFIGS[idx];
    this.hud.showBanner(`${cfg.title} —— 出击！`, 3200);
    this._playObjectiveIntro(cfg);
  }

  _getReloadDuration() {
    const base = 2.15 * Math.pow(0.85, this.upgrades.loader);
    return this.buffs.espressoTimer > 0 ? base * 0.5 : base;
  }

  _getTopSpeed() {
    // Balanced Heavy Juggernaut (~35% weightier than arcade car speed)
    return 7.4 + this.upgrades.engine * 0.95;
  }

  _getTurnRate() {
    return 1.32 + this.upgrades.engine * 0.16;
  }

  _getShellDamage(isSuperHE) {
    // ±15% random variance per shot so kills feel organic, not perfectly uniform.
    // Rolled once here at fire time (the result is stored on the shell).
    const base = (95 + this.upgrades.heCharge * 22) * (0.85 + Math.random() * 0.3);
    return Math.round(isSuperHE ? base * 1.45 : base);
  }

  _getSplashRadius(isSuperHE) {
    const base = 4.6 + this.upgrades.heCharge * 0.65;
    return isSuperHE ? base * 1.45 : base;
  }

  // Hide vehicles whose model sphere is fully outside the camera frustum so the renderer skips
  // their whole subtree. Historic battles only (big map, many multi-mesh units). Cheap: one sphere
  // test per unit vs. the renderer otherwise traversing every sub-mesh of every unit each frame.
  _cullOffscreenUnits() {
    const cam = this.gameScene.camera;
    if (!this._cullFrustum) {
      this._cullFrustum = new THREE.Frustum();
      this._cullProj = new THREE.Matrix4();
      this._cullSphere = new THREE.Sphere();
    }
    cam.updateMatrixWorld();
    this._cullProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this._cullFrustum.setFromProjectionMatrix(this._cullProj);
    const sph = this._cullSphere;
    const setVis = (u) => {
      if (!u || !u.root) return;
      sph.center.set(u.pos.x, 1.4, u.pos.z);
      sph.radius = (u.radius || 3) + 6; // pad for turret/barrel height + model extent (no pop-in)
      const vis = this._cullFrustum.intersectsSphere(sph);
      if (u.root.visible !== vis) u.root.visible = vis;
    };
    for (const e of this.enemies) if (e.alive) setVis(e);
    if (this.battleDirector && this.battleDirector.allies) {
      for (const a of this.battleDirector.allies) if (a.alive) setVis(a);
    }
  }

  _clearEnemies() {
    for (const e of this.enemies) {
      this.gameScene.scene.remove(e.root);
      this._detachSilhouette(e);
      // Free the enemy's per-instance vehicle geometry (the dominant stage-teardown GPU leak).
      // Dead enemies are NOT here — their root was handed to the wreck system, freed in _disposeWreck.
      disposeSubtreeGeometry(e.root);
    }
    this.enemies = [];
    this.boss = null;
    this.bossSpawned = false;
    this.bossHalfHpWaveSpawned = false;
  }

  // ---- Occluded-target silhouettes -----------------------------------------
  // A gameplay readability feature (works in BOTH stock and cine): a tank hidden behind a tall
  // building still reads as a flat tinted outline drawn ON TOP of the wall — hostile = red, the
  // player = friendly blue. The silhouette clone is a depth-test-OFF flat overlay that is only made
  // visible when a camera→entity occlusion test says a building sits between the camera and the tank.
  // (The classic depthFunc=GreaterDepth "depth-fail" trick self-tints a multi-mesh tank model — every
  // sub-mesh is "behind" a sibling — so it paints the whole tank even in the open; an explicit
  // occlusion gate is both correct and cheaper.) One shared material per team; cheap clones whose
  // transforms (incl. live turret rotation) are copied from the entity roots each frame.
  _initSilhouettes() {
    this.silhouetteGroup = new THREE.Group();
    this.silhouetteGroup.name = 'silhouettes';
    this.silhouetteGroup.renderOrder = 10000;
    this.gameScene.scene.add(this.silhouetteGroup);
    const mk = (hex) =>
      new THREE.MeshBasicMaterial({
        color: hex, transparent: true, opacity: 0.45, depthTest: false, depthWrite: false,
        fog: false, toneMapped: false,
      });
    this._silMatHostile = mk(0xff2a22); // enemies: hostile red
    this._silMatFriendly = mk(0x4db4ff); // (retired for the player — kept for possible future use)
    this._silMatAlly = mk(0x4df27a);     // friendly infantry: OURS green (item 7 legibility)
    this._silhouettes = [];
    // NO self-silhouette on the player: buildings that could hide the tank are translucent
    // (round 4), so the blue overlay just double-drew on top of the visible tank — ugly
    // ghost-tank (George hit it 2s into play). Enemies/allies keep theirs as threat markers.
  }

  // Is the straight line from the camera to (tx,tz) blocked by a building box? Segment vs AABB (slab
  // method), buildings treated as [x±w/2] × [0..h] × [z±d/2]. Cheap: a few boxes × a few tanks/frame.
  _occludedByBuilding(tx, tz) {
    const buildings = this.world.stage && this.world.stage.buildings;
    if (!buildings || !buildings.length) return false;
    const cam = this.gameScene.camera.position;
    const ox = cam.x, oy = cam.y, oz = cam.z;
    const dx = tx - ox, dy = 1.6 - oy, dz = tz - oz; // aim at tank hull height
    for (const b of buildings) {
      const hw = b.w / 2, hd = b.d / 2, h = b.h || 9;
      let t0 = 0, t1 = 0.93; // stop short of the tank so a building it is hugging doesn't count
      let ok = true;
      // x slab
      for (const [o, d, lo, hi] of [
        [ox, dx, b.x - hw, b.x + hw],
        [oy, dy, 0, h],
        [oz, dz, b.z - hd, b.z + hd],
      ]) {
        if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) { ok = false; break; } continue; }
        let ta = (lo - o) / d, tb = (hi - o) / d;
        if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) { ok = false; break; }
      }
      if (ok) return true;
    }
    return false;
  }

  _attachSilhouette(entity, friendly, isPlayer = false) {
    if (!this.silhouetteGroup || !entity || !entity.root) return;
    // Player = blue; friendly infantry = green (ours); enemies = red.
    const mat = friendly ? (isPlayer ? this._silMatFriendly : this._silMatAlly) : this._silMatHostile;
    const clone = entity.root.clone(true);
    const srcNodes = [];
    const dstNodes = [];
    // HUD bits on the real model (hp bar, name label, boss ring) must NOT appear as silhouettes.
    const hudRoots = new Set([entity.hpBarGroup, entity.labelSprite, entity.bossRingGroup].filter(Boolean));
    // Static gun emplacements (PaK/FlaK/MG nests): silhouette ONLY the rotating gun/mount subtree
    // (entity.turret, nested under the tilt rig), NOT the grounded sandbag pit + dirt mound + crew.
    // Those dense clustered parts compound their 0.45 alpha into a shapeless red blob (F02); the gun
    // alone reads as a recognizable weapon. Tanks/infantry clone in full (they already read fine).
    // All nodes stay paired for transform sync; non-gun meshes of a static emplacement are just hidden.
    const restrictToGun = !!(entity.isStatic && entity.turret);
    const pair = (a, b, inGun) => {
      if (hudRoots.has(a)) { b.visible = false; return; } // skip HUD subtrees entirely
      const gunHere = inGun || a === entity.turret;
      srcNodes.push(a);
      dstNodes.push(b);
      if (b.isSprite) { b.visible = false; return; }
      if (b.isMesh) {
        if (restrictToGun && !gunHere) {
          b.visible = false;
        } else {
          b.material = mat;
          b.castShadow = false;
          b.receiveShadow = false;
          b.renderOrder = 10000;
        }
      }
      const ac = a.children, bc = b.children;
      for (let i = 0; i < bc.length; i++) pair(ac[i], bc[i], gunHere);
    };
    pair(entity.root, clone, false);
    clone.visible = false;
    this.silhouetteGroup.add(clone);
    const sil = { entity, clone, srcNodes, dstNodes, friendly, isPlayer };
    entity._sil = sil;
    this._silhouettes.push(sil);
  }

  _detachSilhouette(entity) {
    const sil = entity && entity._sil;
    if (!sil) return;
    this.silhouetteGroup.remove(sil.clone); // shared geo/material kept; clone wrappers are GC'd
    const i = this._silhouettes.indexOf(sil);
    if (i >= 0) this._silhouettes.splice(i, 1);
    entity._sil = null;
  }

  // Sync each silhouette's transforms from its entity root (hull + turret + parts) and show it only
  // for live enemies (capped) + the player. Called each gameplay frame.
  _updateSilhouettes() {
    if (!this.silhouetteGroup) return;
    if (this.mode !== 'playing') {
      if (this.silhouetteGroup.visible) this.silhouetteGroup.visible = false;
      return;
    }
    this.silhouetteGroup.visible = true;
    const CAP = 14; // bound the per-frame work to the nearest active enemies
    let shown = 0;
    for (const sil of this._silhouettes) {
      const e = sil.entity;
      // The player is always "live"; friendly infantry + enemies must be alive (enemies also capped).
      const live = sil.isPlayer ? true : e.alive && (sil.friendly || shown < CAP);
      const px = sil.isPlayer ? this.playerPos.x : e.pos.x;
      const pz = sil.isPlayer ? this.playerPos.z : e.pos.z;
      // Only paint the outline when the entity is actually hidden behind a building.
      const on = live && this._occludedByBuilding(px, pz);
      if (live && !sil.friendly) shown++;
      if (!on) { if (sil.clone.visible) sil.clone.visible = false; continue; }
      sil.clone.visible = true;
      const sn = sil.srcNodes, dn = sil.dstNodes;
      for (let i = 0; i < sn.length; i++) {
        const s = sn[i], d = dn[i];
        d.position.copy(s.position);
        d.quaternion.copy(s.quaternion);
        d.scale.copy(s.scale);
      }
    }
  }

  // ---- Suppression (item 7) -------------------------------------------------
  // Sustained MG fire on the tank narrows the field of vision: a soft dark vignette closes in from
  // the screen edges (DOM overlay, cap ~45% edge opacity, never obscures the HUD centre) plus a
  // hair of camera zoom-in. Intensity ramps with sustained hits, decays over ~2s without hits.
  _resetSuppression() {
    this.suppression = 0;
    this._suppressedOnce = false;
    // Screen-space direction accumulators (+x = right, +y = down; world north (−z) maps to screen up).
    this._suppDirX = 0;
    this._suppDirY = 0;
    if (this.suppressionEl) {
      const el = this.suppressionEl;
      el.style.opacity = '0';
      el.style.backdropFilter = 'none';
      el.style.webkitBackdropFilter = 'none';
      el.style.setProperty('--mx', '50%'); el.style.setProperty('--my', '50%');
      el.style.setProperty('--hx', '50%'); el.style.setProperty('--hy', '50%');
      el.style.setProperty('--hot', '0');
    }
    this.gameScene.suppressionZoom = 1.0;
  }

  _bumpSuppression(amount = 0.11, originPos = null) {
    const announce = this.suppression <= 0.02 && !this._suppressedOnce && this.mode === 'playing';
    this.suppression = Math.min(1, this.suppression + amount);
    // Accumulate the direction the fire is coming FROM (player → shooter), in screen space, weighted
    // by the hit. The fixed camera looks north from above, so world X → screen X and world Z → screen
    // Y directly. Opposing shooters cancel → the ring stays uniform.
    if (originPos) {
      const sx = originPos.x - this.playerPos.x;
      const sz = originPos.z - this.playerPos.z;
      const len = Math.hypot(sx, sz);
      if (len > 0.5) {
        this._suppDirX += (sx / len) * amount;
        this._suppDirY += (sz / len) * amount;
      }
    }
    if (announce) {
      this._suppressedOnce = true;
      this.hud.spawnCallout('被压制！', -7, 'crit');
    }
  }

  _updateSuppression(dt) {
    if (this.suppression > 0) this.suppression = Math.max(0, this.suppression - dt / 1.9);
    // Direction accumulators decay a touch faster (~0.8s) so the hot side tracks the current fire.
    const dd = Math.max(0, 1 - dt / 0.8);
    this._suppDirX *= dd;
    this._suppDirY *= dd;
    const s = this.suppression;
    const el = this.suppressionEl;
    if (el) {
      if (s <= 0.002) {
        // Idle: drop both the darken overlay AND the backdrop-filter so it costs nothing.
        el.style.opacity = '0';
        if (el.style.backdropFilter !== 'none') {
          el.style.backdropFilter = 'none';
          el.style.webkitBackdropFilter = 'none';
        }
      } else {
        // Uniform edge blur + darken + desaturation ramp with pressure; CSS mask keeps the centre
        // sharp. Capped (blur ≤ ~9px, brightness floor 0.5) so heavy fire never fully blinds.
        const blur = (s * 9).toFixed(1);
        const bright = (1 - s * 0.5).toFixed(3);
        const sat = (1 - s * 0.45).toFixed(3);
        const f = `blur(${blur}px) brightness(${bright}) saturate(${sat})`;
        el.style.backdropFilter = f;
        el.style.webkitBackdropFilter = f;
        el.style.opacity = Math.min(1, 0.28 + s * 0.8).toFixed(3);
        // Directional BIAS (modest): shift the mask centre toward the SAFE side so the ring+blur sit
        // thicker on the shooter side, and aim the extra darken lobe at the shooter edge. Strength
        // `hot` = how one-sided the fire is (opposing shooters cancel → 0 → uniform fallback).
        const mag = Math.hypot(this._suppDirX, this._suppDirY);
        if (mag > 0.04) {
          const ux = this._suppDirX / mag, uy = this._suppDirY / mag;
          const hot = Math.min(1, mag); // 0..1 one-sidedness
          el.style.setProperty('--mx', (50 - ux * 8).toFixed(1) + '%');
          el.style.setProperty('--my', (50 - uy * 8).toFixed(1) + '%');
          el.style.setProperty('--hx', (50 + ux * 46).toFixed(1) + '%');
          el.style.setProperty('--hy', (50 + uy * 46).toFixed(1) + '%');
          el.style.setProperty('--hot', (hot * 0.7).toFixed(3));
        } else {
          el.style.setProperty('--mx', '50%'); el.style.setProperty('--my', '50%');
          el.style.setProperty('--hot', '0');
        }
      }
    }
    this.gameScene.suppressionZoom = 1 - s * 0.015; // up to ~1.5% zoom-in at max suppression
    if (s <= 0.001) this._suppressedOnce = false; // re-announce on the next engagement
  }

  // ---- Overhang transparency (item 1) ---------------------------------------
  // With the angled 2.5D camera, Cologne's tall buildings can cover the street/terrain between the
  // camera and the player. Fade any such occluding building to ~0.3 opacity (smooth lerp), restore
  // when it no longer occludes. Each building already owns unique materials, so other buildings
  // stay opaque. Works in stock Cologne AND cine.
  _initBuildingFades() {
    const buildings = (this.world && this.world.buildings) || [];
    this._buildingFades = buildings.filter((b) => b.fadeParts && b.fadeMats);
    const cfg = this.world && this.world.stage;
    // The camera angle is FIXED, so whether a building's roof/volume hides play-area behind it is
    // static geometry: _buildingHidesStreet projects the full building volume (incl. roof ridge)
    // along the fixed view direction onto the ground and checks if that shadow lands on any walkable
    // area (street / plaza / open ground, i.e. anything not inside another building). Such a building
    // is PERMANENTLY semi-transparent (~0.42) from stage start so the ground + enemies behind it
    // always read — the stronger 0.3 proximity fade layers on top when the player drives behind it.
    // Only buildings whose entire projected shadow falls off-map or onto other buildings stay solid.
    const off = this.gameScene.camOffset;
    const zRatio = off && off.y ? off.z / off.y : 0.7;
    for (const b of this._buildingFades) {
      b.streetHider = this._buildingHidesStreet(b, cfg, zRatio);
      b.baseFade = b.streetHider ? 0.42 : 1.0;
      b.fade = b.baseFade;
      const solid = b.fade > 0.985;
      for (const m of b.fadeMats) { m.opacity = b.fade; m.transparent = !solid; m.depthWrite = solid; }
    }
  }

  // Project building `b`'s FULL VOLUME (walls + roof ridge) along the FIXED camera view direction
  // onto the ground, and ask whether that projected "shadow" lands on any walkable/play area. The
  // camera sits above and to +z and looks north (−z), so every point at height y casts its ground
  // shadow to lower z by y·zRatio. The hidden region is therefore the footprint SWEPT NORTH by
  // reach = (wallHeight + roofRise)·zRatio. We sample that swept strip: if ANY sample lands on the
  // map and is NOT inside another building footprint (i.e. it's street, plaza, or open ground), the
  // building's roof overhang is hiding something the player needs to see → it renders translucent.
  // For Cologne's fixed camera this catches essentially every camera-side building — which is
  // exactly what George wants ("I don't want the overhang showing — I want to see underneath").
  _buildingHidesStreet(b, cfg, zRatio) {
    if (!cfg) return false;
    // Roof ridge rise mirrors forest._buildGableRoof: rise = min(2.8, shortSpan·0.3).
    const roofRise = Math.min(2.8, Math.min(b.hw, b.hd) * 2 * 0.3);
    const reach = ((b.h || 9) + roofRise) * zRatio;
    if (reach < 0.5) return false;
    const half = cfg.mapHalfSize || 80;
    const northEdge = b.z - b.hd;                  // footprint's camera-FAR (north) edge
    const zLo = northEdge - reach, zHi = northEdge - 0.4;
    const xStep = Math.max(1.4, (2 * b.hw) / 6);
    const zStep = Math.max(1.4, (zHi - zLo) / 4);
    for (let sx = b.x - b.hw + 0.4; sx <= b.x + b.hw - 0.4 + 0.001; sx += xStep) {
      for (let sz = zLo; sz <= zHi + 0.001; sz += zStep) {
        if (Math.abs(sx) > half || Math.abs(sz) > half) continue;     // off-map → not walkable
        if (this._pointInAnyBuilding(sx, sz, cfg, b)) continue;        // hidden ground is a building
        return true;                                                  // hidden ground is open → occludes
      }
    }
    return false;
  }

  // Is (x,z) inside any building footprint other than `exceptB` (matched by centre)?
  _pointInAnyBuilding(x, z, cfg, exceptB) {
    for (const o of cfg.buildings || []) {
      if (exceptB && Math.abs(o.x - exceptB.x) < 0.5 && Math.abs(o.z - exceptB.z) < 0.5) continue;
      if (Math.abs(x - o.x) <= o.w / 2 && Math.abs(z - o.z) <= o.d / 2) return true;
    }
    return false;
  }

  _updateBuildingFades(dt) {
    if (!this._buildingFades || !this._buildingFades.length || this.mode !== 'playing') return;
    const cam = this.gameScene.camera.position;
    const px = this.playerPos.x, pz = this.playerPos.z;
    for (const b of this._buildingFades) {
      const occ = this._buildingOccludesPlayer(cam.x, cam.y, cam.z, px, pz, b);
      // Proximity occlusion drops to 0.3; otherwise rest at the building's baseline (0.42 if it
      // permanently hides a path, else fully solid 1.0).
      const target = occ ? 0.3 : b.baseFade;
      b.fade += (target - b.fade) * Math.min(1, dt * 8);
      const solid = b.fade > 0.985;
      for (const m of b.fadeMats) {
        m.opacity = b.fade;
        m.transparent = !solid;
        m.depthWrite = solid;
      }
    }
  }

  // Segment (camera → player hull height) vs this building's AABB, expanded by a small margin so a
  // building grazing the sightline — or one the player is hugging on the camera side — also fades.
  _buildingOccludesPlayer(ox, oy, oz, px, pz, b) {
    const margin = 1.8;
    const dx = px - ox, dy = 1.6 - oy, dz = pz - oz;
    const hw = b.hw + margin, hd = b.hd + margin, h = (b.h || 9) + margin;
    let t0 = 0, t1 = 0.97; // stop short of the player so a building it hugs on the far side is ignored
    for (const seg of [
      [ox, dx, b.x - hw, b.x + hw],
      [oy, dy, 0, h],
      [oz, dz, b.z - hd, b.z + hd],
    ]) {
      const o = seg[0], d = seg[1], lo = seg[2], hi = seg[3];
      if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) return false; continue; }
      let ta = (lo - o) / d, tb = (hi - o) / d;
      if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
      if (t0 > t1) return false;
    }
    return true;
  }

  _triggerSupportSlot(slot) {
    // Battle-themed Foxhole HQ Tier 1 (e.g., Prokhorovka Guards T-34-76 Escort!)
    if (slot === 1 && this.playMode === 'historic' && this.battleDirector && this.activeBattleCfg?.foxholeHq?.tier1) {
      const t1 = this.activeBattleCfg.foxholeHq.tier1;
      const cost = t1.cost || 35;
      if (this.support.cooldowns.bt7 > 0) {
        this.hud.showBanner(`${t1.label} recharging (${Math.ceil(this.support.cooldowns.bt7)}s)!`, 1500);
        return;
      }
      if (this.support.points < cost) {
        this.hud.showBanner(`Need ${cost} Foxhole HQ pts for ${t1.label} (have ${Math.floor(this.support.points)})`, 1600);
        return;
      }
      if (this.battleDirector.getActiveEscortCount() >= (t1.maxActive || 3)) {
        this.hud.showBanner(`Max ${t1.maxActive || 3} ${t1.label} escorts already deployed!`, 1600);
        return;
      }
      this.support.points -= cost;
      this.support.cooldowns.bt7 = t1.cooldown || 14;
      this.battleDirector.spawnFoxholeTier1Escort(this.playerPos, this.playerYaw);
      this.player.triggerHappyReaction();
      this.sfx.playFoxYip('happy');
      this.music.playSupportStinger('bt7', this.sfx.ctx);
      this.hud.showBanner(t1.banner || `🚩 ${t1.label} Guards Escort arriving!`, 3200);
      return;
    }

    // Off-map support (BT-7 / Il-2 / Katyusha) is hidden in the simplified patrol UI; it's
    // disabled there so its ground-targeting can never swallow a left-click meant to fire the
    // cannon. Historic battles keep the Foxhole HQ enabled. Flip `supportEnabled` to re-enable.
    if (this.playMode !== 'historic' && !this.supportEnabled) return;
    const initialPt = this.aimMode === 'mouse' ? this.mouseGround : this.playerPos;
    const res = this.support.triggerSlot(slot, this.playerPos, this.world, initialPt);
    const isEnteringTarget = res && (res.action === 'target_il2' || res.action === 'target_katyusha');
    if (res && res.message && !isEnteringTarget) {
      this.hud.showBanner(res.message, res.ok ? 3200 : 1800);
    }
    if (res && res.ok && res.action === 'bt7') {
      this.player.triggerHappyReaction();
      this.sfx.playFoxYip('happy');
      this.music.playSupportStinger('bt7', this.sfx.ctx);
    }
  }

  _loadStage(index, fullHeal, keepDeadPrep = null) {
    // Cinematic layer is Cologne-only. Tear it down completely on EVERY stage load so none of its
    // scene objects / renderer overrides / DOM (vignette, grade filter, skydome, god-rays, reflector
    // RT, facades, decals, exposure, shadow-map size) can leak onto another stage or the title. It is
    // re-attached cleanly at the end of this method only when (re)entering Cologne with cine armed —
    // which also means a retry/restart disposes-then-reapplies, so there is never a double-apply.
    if (this.cine) {
      try { this.cine.dispose(); } catch (e) { console.warn('[cine] dispose', e); }
      this.cine = null;
    }
    // Ambient war theater is Cologne-combat-only — tear it down on EVERY stage load so its haze /
    // craters / pending strikes never leak onto another stage or the title.
    if (this.ambient) {
      try { this.ambient.dispose(); } catch (e) { console.warn('[ambient] dispose', e); }
      this.ambient = null;
    }
    this._clearEnemies();
    this.combat.clear();
    this.support.resetForStage();
    this.hud.setTier1SupportLabel('2× BT-7', '[1] Call 2× BT-7 Wingmen (35 pts · Max 4 active)', 35);
    this.touchSupportPointerId = null;

    const cfg = this.world.buildStage(index);
    // Only a real play start counts; the title-screen showcase also builds stage 0
    // (mode still 'title') and must not log a phantom stage_start.
    if (this.mode === 'playing') this.telemetry.stageStart({ mode: 'patrol', idx: index, id: cfg.id, title: cfg.title });
    this.gameScene.applyBiomeLighting(cfg);
    this.player.setNightMode(cfg.isTwilight);

    this.maxHp = 140 + this.upgrades.armor * 35;
    if (fullHeal) {
      this.hp = this.maxHp;
    } else {
      // Generous between-stage field repair (+50% max HP)
      this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * 0.5));
    }

    this.playerPos.set(cfg.playerStart.x, 0, cfg.playerStart.z);
    this.playerYaw = cfg.playerStart.yaw;
    this.playerSpeed = 0;
    this.player.turretYaw = 0;
    // On-rails stages auto-drive the tank; the player only aims & fires, so default
    // straight to mouse aim (point-and-click) instead of hull-lock.
    this.aimMode = cfg.onRails ? 'mouse' : 'hull';
    this.reloadTimer = 0;
    this.wasReloading = false;
    this.ambushTimer = 14.0;
    this.stageClearDelay = 0;
    this._initRailPath(cfg);

    this.player.root.position.copy(this.playerPos);
    this.player.root.rotation.y = this.playerYaw;
    this.player.setShieldVisible(this.buffs.shield);

    // Preposition ALL stage defenders (outpost garrisons, patrols, static emplacements & Karl-Gerät!)
    // so enemies exist naturally on the battlefield instead of popping out of thin air!
    this.alertedGroups = new Set();
    this.karlAwakened = false;
    cfg.prepositionedEnemies.forEach((def, i) => {
      // On a new-tank respawn, defenders the player already destroyed stay dead — only the
      // survivors come back (reset to full strength). A full restart passes no set -> all spawn.
      if (keepDeadPrep && keepDeadPrep.has(i)) return;
      this._spawnEnemy(def.type, def.x, def.z, {
        yaw: def.yaw,
        alerted: false,
        groupId: def.groupId,
        alertRadius: def.alertRadius,
        range: def.range,
        patrolRoute: def.patrolRoute,
        patrolStartIndex: def.patrolStartIndex,
        patrolSpeed: def.patrolSpeed,
        isStarFortCore: def.isStarFortCore,
        guaranteedPickup: def.guaranteedPickup,
        prepIndex: i,
      });
    });

    // Prepositioned plush INFANTRY squads (Cologne ruins defenders).
    if (cfg.infantrySquads) {
      cfg.infantrySquads.forEach((def, i) => this._spawnInfantrySquad(def, i));
    }

    // Reset suppression, the counterattack/defend phase, & (re)build the overhang fade state.
    this._resetSuppression();
    this._resetDefendPhase();
    this._initBuildingFades();

    // Pre-placed persistent tactical loot crates (e.g. Stage 4 Central Kill-Zone Supply Cache!)
    if (cfg.staticPickups) {
      for (const sp of cfg.staticPickups) {
        this.combat.spawnPickup(sp.x, sp.z, sp.type, true);
      }
    }

    if (this.mode === 'playing') {
      this.music.setPaused(false);
      this.music.playRandomPatrol(this.sfx.ctx);
      // Short, clear prompts so new/elderly players always know what to do.
      const hint = cfg.onRails
        ? '自动前进中 —— 移动鼠标瞄准，点击开炮！'
        : cfg.isTutorial
          ? '移动鼠标瞄准，点击开炮！'
          : '清剿所有据点！';
      this.hud.showBanner(hint, 3600);
    }

    // Re-attach the readable cinematic preset when (re)entering Cologne with `?cine=play` armed.
    // Built fresh each time (the old instance was disposed at the top), so re-entry is clean.
    this._armCinePlayForStage(index);
  }

  // Attaches the `?cine=play` cinematic layer iff this is a real Cologne play start and cine is armed.
  // Cologne is array index 5. Any other stage (incl. the title-screen stage-0 build) stays stock.
  _armCinePlayForStage(index) {
    if (!this.cinePlayArmed || index !== 5 || this.mode !== 'playing') return;
    try {
      this.cine = new CinematicUpgrades(this);
      this.cine.applyPreset('play'); // preset must be selected before stepping (steps 5/9/12 read it)
      this.cine.setCineLevel(12);
    } catch (e) {
      console.warn('[cine] arm', e);
      this.cine = null;
    }
  }

  _awakenStarFortKarl() {
    if (this.karlAwakened || !this.world.stage || !this.world.stage.isStarFort) return;
    const karl = this.enemies.find((e) => e.alive && e.isStarFortCore);
    if (!karl) return;
    this.karlAwakened = true;
    karl.alerted = true;
    this.sfx.playBossWarning();
    this.hud.showBanner('⚠️ 600mm「卡尔」臼炮正从星形要塞中心瞄准！', 4200);
  }

  _alertGroup(groupId, customLabel = null) {
    if (!groupId) return;
    const firstAlert = !this.alertedGroups.has(groupId);
    this.alertedGroups.add(groupId);

    for (const e of this.enemies) {
      if (e.alive && e.groupId === groupId) {
        e.alerted = true;
      }
    }
    let linkedLabel = customLabel;
    for (const op of this.world.outposts) {
      if (op.groupId === groupId) {
        op.triggered = true;
        if (!linkedLabel && op.groupLabel) linkedLabel = op.groupLabel;
      }
    }

    if (firstAlert && linkedLabel) {
      const isPocket = groupId === 'pocket_west' || groupId === 'pocket_east';
      const isConvoy = groupId === 's3_convoy';
      this.hud.showBanner(
        isPocket
          ? `⚠️ ${linkedLabel} 已警觉 —— 两处据点同时迎战！`
          : isConvoy
            ? `⚠️ 寒冬装甲车队已警觉 —— 整列纵队投入战斗！`
            : `${linkedLabel} 已警觉！`,
        3600
      );
    }

    // In Stage 5 Star Fort, attacking any bastion corner wakes the central 600mm Karl-Gerät!
    if (this.world.stage && this.world.stage.isStarFort && groupId.startsWith('sf_') && groupId !== 'sf_center') {
      this._awakenStarFortKarl();
    }
  }

  _spawnEnemy(type, x, z, options = {}) {
    // Difficulty scaling keys off the stage's difficulty rank (stage.id), NOT its
    // array position, so inserting the tutorial as stage 1 leaves stages 2-6 at
    // their original balance. Falls back to array index if a stage lacks an id.
    const scaleRank = this.world.stage?.id ?? this.stageIndex;
    const stageScale = 1 + scaleRank * 0.14;
    const enemy = new EnemyEntity(type, x, z, stageScale, options);
    // Stable index into cfg.prepositionedEnemies (undefined for bosses/escorts/reinforcements),
    // so a respawn can keep already-killed prepositioned defenders dead.
    enemy.prepIndex = options.prepIndex;
    this.gameScene.scene.add(enemy.root);
    this.enemies.push(enemy);
    this._attachSilhouette(enemy, false); // hostile-red occluded outline (readable through buildings)
    this.telemetry.enemySpawned(enemy);
    return enemy;
  }

  // Spawns a plush INFANTRY squad (item 6). Each soldier is an EnemyEntity-compatible entity that
  // joins this.enemies directly, so HE splash, silhouettes, collisions, kill accounting and
  // telemetry all apply with no special casing. Squad coordination lives on the shared squad obj.
  _spawnInfantrySquad(def, squadIndex) {
    const scaleRank = this.world.stage?.id ?? this.stageIndex;
    const stageScale = 1 + scaleRank * 0.14;
    const { soldiers } = buildInfantrySquad(def.type, def.x, def.z, {
      stageScale, yaw: def.yaw || 0, groupId: def.groupId, squadIndex,
    });
    for (const s of soldiers) {
      this.gameScene.scene.add(s.root);
      this.enemies.push(s);
      this._attachSilhouette(s, false);
      this.telemetry.enemySpawned(s);
    }
    return soldiers;
  }

  /**
   * Spawns a mobile reinforcement vehicle just outside a border road entry point
   * so it naturally drives onto the map from the forest edge!
   * ALL static emplacements are strictly barred from mid-stage edge spawning.
   */
  _spawnEdgeReinforcement(type, preferredEntryIndex = null, extraOptions = {}) {
    if (!ENEMY_SPECS[type] || ENEMY_SPECS[type].isStatic) return null;
    const entries = this.world.stage.entryPoints;
    const ep =
      preferredEntryIndex !== null
        ? entries[preferredEntryIndex % entries.length]
        : entries[Math.floor(Math.random() * entries.length)];

    // Start 5 units outside the map edge and drive smoothly inward through the road gap
    const dirX = Math.sign(ep.targetX - ep.x);
    const dirZ = Math.sign(ep.targetZ - ep.z);
    const startX = ep.x - dirX * 5;
    const startZ = ep.z - dirZ * 5;

    return this._spawnEnemy(type, startX, startZ, {
      yaw: ep.yaw,
      alerted: true,
      entryTarget: new THREE.Vector3(ep.targetX, 0, ep.targetZ),
      ...extraOptions,
    });
  }

  _tryFirePlayer() {
    if (this.reloadTimer > 0) return;

    const isSuperHE = this.buffs.superHe > 0;
    if (isSuperHE) this.buffs.superHe--;

    this.reloadTimer = this._getReloadDuration();
    this.wasReloading = true;

    const muzzlePos = this.player.getMuzzleWorldPosition();
    const aimDir = this.player.getTurretWorldDirection();
    const targetDist =
      this.aimMode === 'mouse'
        ? Math.hypot(this.mouseGround.x - muzzlePos.x, this.mouseGround.z - muzzlePos.z)
        : 22;

    this.combat.firePlayerShell(muzzlePos, aimDir, {
      damage: this._getShellDamage(isSuperHE),
      splashRadius: this._getSplashRadius(isSuperHE),
      isSuperHE,
      targetDist,
    });

    this.player.triggerFireRecoil();
    // No camera shake on our own firing recoil — shake is reserved for CRITICAL moments only
    // (penetrating hits on us, catastrophic enemy deaths, boss beats). The recoil is sold by the
    // hull-kick animation + muzzle flash + cannon boom.
    this.telemetry.fire();
  }

  _addScore(basePts) {
    const gained = Math.round(basePts * this.combo);
    this.score += gained;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
      this.hud.setBestScore(this.bestScore);
    }
    return gained;
  }

  _bumpCombo() {
    this.combo = Math.min(5, this.combo + 1);
    this.comboTimer = 5.5;
  }

  _damageEnemy(enemy, amount, hitInfo = null) {
    if (!enemy.alive) return { killed: false, bounced: false, zone: 'none', mult: 1, finalDamage: 0, tier: 'none' };
    if (enemy.groupId) {
      this._alertGroup(enemy.groupId);
    }

    const hit = resolveEnemyDirectionalHit(enemy, amount, hitInfo);
    if (hit.bounced) {
      if (this.allyRicochetSfxCd <= 0) {
        this.sfx.playRicochet();
        this.allyRicochetSfxCd = 0.45;
      }
      // Player 152mm HE glancing off a sloped frontal plate — telegraph "flank them instead!"
      if (hit.glanced && hitInfo?.sourceKind === 'he152' && this.enemyArmorToastCd <= 0) {
        this.hud.spawnCallout('跳弹！正面偏转', -6, 'ricochet');
        this.enemyArmorToastCd = 0.5;
      }
      return { killed: false, bounced: true, zone: hit.zone, mult: 0, finalDamage: 0, tier: hit.tier };
    }

    const finalDmg = hit.finalDamage;
    const hpBefore = enemy.hp; // captured pre-hit, for death-type overkill selection
    const actualDmg = Math.min(Math.max(0, enemy.hp), finalDmg);
    const isOffMapSupport = hitInfo && hitInfo.sourceKind === 'top';
    // Only direct combat damage (KV-2 cannon / BT-7 escorts) generates Boss HQ points —
    // prevents Il-2 & Katyusha strikes from self-refunding back-to-back air/rocket spam!
    if (enemy.isBoss && actualDmg > 0 && !isOffMapSupport) {
      this.support.addBossDamagePoints(actualDmg);
    }
    const killed = enemy.takeDamage(finalDmg);

    // Boss 50% HP dramatic reinforcement wave (Patrol Campaign stage bosses only!)
    if (
      this.playMode !== 'historic' &&
      enemy.isBoss &&
      enemy.alive &&
      !this.bossHalfHpWaveSpawned &&
      enemy.hp <= enemy.maxHp * 0.5
    ) {
      this._spawnBossHalfHpWave();
    }

    // Clear floating armor feedback for player 152mm HE shots & Boss deck/roof armor resistance!
    if (hitInfo && hitInfo.sourceKind === 'he152' && hit.tier !== 'none' && this.enemyArmorToastCd <= 0) {
      if (hit.zone === 'rear') {
        this.hud.spawnCallout(`侧翼后部！-${finalDmg}`, -5, 'normal');
        this.enemyArmorToastCd = 0.5;
      } else if (hit.zone === 'front' && (hit.tier === 'heavy' || hit.tier === 'super')) {
        this.hud.spawnCallout(`敌军正面（-${finalDmg}）`, -5, 'glancing');
        this.enemyArmorToastCd = 0.6;
      }
    } else if (isOffMapSupport && hit.mult < 1.0 && this.enemyArmorToastCd <= 0) {
      const label = enemy.type === 'boss_ratte' ? '舰用甲板装甲！' : '首领顶部装甲！';
      this.hud.spawnCallout(`${label} (${Math.round(hit.mult * 100)}%)`, -6, 'glancing');
      this.enemyArmorToastCd = 1.4;
    }

    if (killed) {
      // Discount ambient scripted Historic Battle ally kills (20%) & off-map air/rocket kills (25%)
      // so Foxhole HQ points stay earned primarily by KV-2 & summoned Foxhole HQ escorts (100%)!
      const baseHqPts = getEnemyKillSupportPoints(enemy.type, enemy.isBoss);
      const hqKillMult = hitInfo?.isScriptedAlly
        ? 0.2
        : isOffMapSupport
          ? 0.25
          : 1.0;
      const awardedHqPts = Math.round(baseHqPts * hqKillMult);
      if (awardedHqPts > 0) {
        this.support.addPoints(awardedHqPts);
      }
      // Hit-location-dependent death: cook-off / burning / crew-bail / breakup, or the original
      // instant explosion for soft unarmored statics. Death type is picked declaratively from the
      // directional-hit result + overkill (see models/tankDeath.js); it is cosmetic on top of the
      // same kill accounting below.
      const isSuperHE = !!(hitInfo && hitInfo.isSuperHE);
      const deathType =
        hitInfo && hitInfo.forceDeathType // test/demo-only deterministic override
          ? hitInfo.forceDeathType
          : chooseTankDeath({
              zone: hit.zone,
              tier: hit.tier,
              finalDamage: finalDmg,
              hpBefore,
              maxHp: enemy.maxHp,
              isBoss: enemy.isBoss || enemy.isStarFortCore,
              isSuperHE,
            });
      let deathShake;
      let bigBoom = false; // hoisted to the kill scope (the combo-yip below reads it)
      if (enemy.isInfantry) {
        // Plush foot soldier: a simple fall-over + fade (no explosion, no wreck). The combat death
        // system takes ownership of the soldier root; no tank death-type applies.
        this.combat.spawnInfantryDeath(enemy);
        deathShake = 0;
      } else if (deathType === DEATH.INSTANT) {
        this.gameScene.scene.remove(enemy.root);
        bigBoom = enemy.isBoss || enemy.isStarFortCore;
        this.combat.spawnExplosion(enemy.pos, bigBoom ? 2.2 : 1.15, bigBoom);
        deathShake = bigBoom ? 1.2 : 0.45;
      } else {
        // The wreck system takes ownership of enemy.root (does NOT remove it from the scene).
        deathShake = this.combat.spawnTankDeath(enemy, deathType, {
          world: this.world,
          playerPos: this.playerPos,
          isSuper: isSuperHE,
        });
      }
      // Shake ONLY on a CRITICAL enemy outcome: catastrophic cook-off / hull breakup, or a boss /
      // star-fort-core kill (bigBoom). Ordinary kills (burning, bail, plain instant statics,
      // infantry) no longer jolt the camera — George found the constant shaking nauseating.
      const critDeath =
        bigBoom || deathType === DEATH.COOKOFF || deathType === DEATH.BREAKUP;
      if (critDeath) this.gameScene.addShake(deathShake, deathShake >= 1 ? 0.55 : 0.28);

      this.totalKills++;
      this.telemetry.enemyKilled(enemy, enemy.isInfantry ? 'infantry' : deathType);
      const pts = this._addScore(enemy.score);
      this._bumpCombo();
      this.player.triggerHappyReaction();
      if (this.combo >= 2 || bigBoom) {
        this.sfx.playFoxYip('happy');
      }

      if (this.battleDirector) {
        this.battleDirector.onEnemyKilled(enemy);
      }

      if (enemy.isBoss && this.playMode !== 'historic') {
        this.hud.spawnCallout(`首领被击败！+${pts}`);
        this.sfx.playVictory();
        const isFinalStage = this.stageIndex >= STAGE_CONFIGS.length - 1;
        if (isFinalStage) {
          this.music.playFinalVictory(this.sfx.ctx);
        } else {
          this.music.playInterstageVictory(this.sfx.ctx);
        }
        this.stageClearDelay = 2.4;
        // Clear remaining minions nicely
        for (const other of this.enemies) {
          if (other.alive && !other.isBoss) {
            other.alive = false;
            this.gameScene.scene.remove(other.root);
            this.combat.spawnExplosion(other.pos, 0.85, false);
          }
        }
      } else if (enemy.isCommandUnit && this.playMode === 'historic') {
        this.hud.spawnCallout(`COMMAND ARMOR DESTROYED! +${pts}`, -8, 'ricochet');
        this.combat.spawnPickup(enemy.pos.x, enemy.pos.z, 'repair');
      } else if (enemy.isStarFortCore) {
        this.hud.spawnCallout(`600mm「卡尔」臼炮已被压制！+${pts}`, -8, 'ricochet');
        this.combat.spawnPickup(enemy.pos.x - 1.8, enemy.pos.z, 'super_he', true);
        this.combat.spawnPickup(enemy.pos.x + 1.8, enemy.pos.z, 'repair', true);
      } else if (enemy.isInfantry) {
        // Plush infantry are flavour + pressure, not loot piñatas — score only, no pickup drop.
        this.hud.spawnCallout(`+${pts}`, -5);
      } else {
        this.hud.spawnCallout(`+${pts}`);
        // Pickup drop chance (Opel Supply Trucks guarantee a Honey-Berry Health Box;
        // Phase 3 Historic Battles boost drop rate to 58% with heavy Health-Kit bias so KV-2 can sustain the ridge fight!)
        const isHistoricPhase3 = this.playMode === 'historic' && this.battleDirector?.phaseIndex === 2;
        const dropChance = isHistoricPhase3 ? 0.58 : 0.38;
        if (enemy.type === 'opel_supply') {
          this.combat.spawnPickup(enemy.pos.x, enemy.pos.z, 'repair');
        } else if (enemy.guaranteedPickup || Math.random() < dropChance) {
          let forceRepair = false;
          if (isHistoricPhase3) {
            const repairBias = this.hp < this.maxHp * 0.65 ? 0.68 : 0.56;
            forceRepair = Math.random() < repairBias;
          } else if (enemy.isBossEscort && this.hp < this.maxHp * 0.6 && Math.random() < 0.75) {
            forceRepair = true;
          }
          this.combat.spawnPickup(enemy.pos.x, enemy.pos.z, forceRepair ? 'repair' : null);
        }
      }
    }
    return { killed, bounced: false, zone: hit.zone, mult: hit.mult, finalDamage: finalDmg, tier: hit.tier };
  }

  _damageOutpost(op, amount) {
    if (!op.alive) return;
    if (op.groupId) {
      this._alertGroup(op.groupId, op.groupLabel);
    }
    op.hp -= amount;
    op.hitFlash = 0.25;
    if (op.hp <= 0) {
      this.world.destroyOutpost(op);
      this.support.addPoints(12);
      this.combat.spawnExplosion(new THREE.Vector3(op.x, 0.6, op.z), 1.65, true);
      this.gameScene.addShake(0.95, 0.38);
      const pts = this._addScore(400);
      this._bumpCombo();
      this.player.triggerHappyReaction();
      this.sfx.playFoxYip('happy');
      this.hud.spawnCallout(`据点已清除！+${pts}`, -6);

      // Guaranteed field pickup from every cleared outpost (guarantees Honey-Berry Health Box when damaged!)
      const outpostLootType = this.hp < this.maxHp * 0.68 ? 'repair' : null;
      this.combat.spawnPickup(op.x, op.z, outpostLootType);

      // Check if all outposts are cleared -> AWAKEN STAGE BOSS (or, in Cologne, a DEFEND-the-plaza
      // counterattack: a distant enemy column rolls in to retake the captured plaza, item 3).
      const remaining = this.world.outposts.filter((o) => o.alive).length;
      if (remaining === 0 && !this.bossSpawned && !this._counterattackPending) {
        if (this.world.stage && this.world.stage.counterattackDefend) {
          // Item 6: the counterattack only starts once the plaza is BOTH captured AND cleared of its
          // garrison. If defenders still live near the plaza, hold the phase and tell the player why.
          const plaza = { x: op.x, z: op.z };
          if (this._plazaGarrisonCleared(plaza)) {
            this._beginCounterattack(op);
          } else {
            this._counterattackPending = op;
            this._counterattackHintTimer = 0; // show the hint immediately in the frame update
          }
        } else {
          this._spawnStageBoss();
        }
      }
    }
  }

  // Is every plaza-garrison enemy dead? (Item 6.) Only enemies NEAR the plaza (≤30u) count — far
  // patrolling stragglers elsewhere must NOT block the phase. The boss/column isn't spawned yet.
  _plazaGarrisonCleared(plaza) {
    for (const e of this.enemies) {
      if (!e.alive || e.isBoss) continue;
      if (Math.hypot(e.pos.x - plaza.x, e.pos.z - plaza.z) <= 30) return false;
    }
    return true;
  }

  // ---- Counterattack defend-phase (item 3) + friendly arrival cutscene (item 7) -----------------
  // Triggered when Cologne's plaza is captured AND its garrison cleared (item 6 gate). Rather than
  // the boss quietly appearing: a DEFEND RING pulses at the plaza, then a short SEQUENCED cutscene
  // plays as ONE flow (≤8s, Space/Esc skips the whole thing, jumping all spawns to final positions):
  //   (1) banner "友军步兵正在赶来" + our Soviet squads spawn far south and RUN IN toward the ring;
  //   (2) a hold showing them run up the avenue;
  //   (3) they DIG IN — sandbags pop in sequentially with dust puffs + a red-star pennant planted;
  //   (4) banner "反击来袭" + the 虎王 column spawns far off-screen and drives in, with a pan.
  _beginCounterattack(plazaOutpost) {
    this.bossSpawned = true;
    this.bossHalfHpWaveSpawned = false;
    this._defendPhase = true;
    const plaza = { x: plazaOutpost?.x ?? 0, z: plazaOutpost?.z ?? -50 };
    this._defendPlaza = plaza;

    // DEFEND RING (reuse the outpost-circle visual, friendly gold-green, pulsing).
    const ringR = 10.5;
    const ringGeo = new THREE.RingGeometry(ringR * 0.8, ringR, 52);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x8df2a6, transparent: true, opacity: 0.5, side: THREE.DoubleSide,
      depthWrite: false, toneMapped: false,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.set(plaza.x, 0.09, plaza.z);
    ringMesh.renderOrder = 50;
    this.gameScene.scene.add(ringMesh);
    this._defendRing = { mesh: ringMesh, mat: ringMat, geo: ringGeo, t: 0, r: ringR };

    if (this.defendIndicatorEl) this.defendIndicatorEl.classList.add('active');

    // --- Arrival cutscene ---
    this._defendArrival = { aborted: false, plaza, columnSpawned: false, dugIn: false };
    this.hud.showBanner('🚩 友军步兵正在赶来！', 3200);
    this.sfx.playRadioReady();
    this._spawnFriendlyDefenders(plaza); // spawn FAR south (running in), with ally markers

    // (2) hold on the southern avenue as our squads run up toward the plaza.
    this._playCinematicShot({
      x: plaza.x, z: plaza.z + 26, duration: 2.8, zoom: 1.18,
      caption: '友军步兵正沿大街赶来增援！（空格跳过）',
      keepOnEnd: true, keepLetterbox: true,
      onEnd: () => this._defendArrivalDigIn(),
    });
  }

  // (3) Dig-in beat: sandbags pop in sequentially with dust + a red-star pennant, then a short hold.
  _defendArrivalDigIn() {
    const a = this._defendArrival;
    if (!a) return;
    if (a.aborted) { this._defendArrivalFinish(); return; }
    this._digInFriendlies(false);
    this._playCinematicShot({
      x: a.plaza.x, z: a.plaza.z + 7, duration: 2.0, zoom: 1.32,
      caption: '友军就地构筑工事，死守中央广场！（空格跳过）',
      keepOnEnd: true, keepLetterbox: true,
      onEnd: () => this._defendArrivalColumn(),
    });
  }

  // (4) The enemy counterattack column rolls in; final skippable pan shows the approach.
  _defendArrivalColumn() {
    const a = this._defendArrival;
    if (!a) return;
    if (a.aborted) { this._defendArrivalFinish(); return; }
    this._spawnCounterColumnOnce(a.plaza);
    this._playCinematicShot({
      x: 0, z: 36, duration: 3.0, zoom: 1.06,
      caption: '反击纵队正沿大街逼近 —— 守住广场！（空格跳过）',
      onEnd: () => { this._defendArrival = null; },
    });
  }

  // Skip path: snap everything to its final state immediately (dig in, friendlies at the ring, enemy
  // column spawned) and hand control straight back.
  _defendArrivalFinish() {
    const a = this._defendArrival;
    if (!a) return;
    if (!a.dugIn) this._digInFriendlies(true);
    for (const s of this.friendlyInfantry) {
      if (s.alive && s._rally) { s.pos.set(s._rally.x, 0, s._rally.z); s.root.position.copy(s.pos); }
    }
    this._spawnCounterColumnOnce(a.plaza);
    this._defendArrival = null;
    this.hud.hideCinematicLetterbox();
    this.spawnInvulnTimer = Math.max(this.spawnInvulnTimer, 0.8);
  }

  _spawnCounterColumnOnce(plaza) {
    if (this._defendArrival && this._defendArrival.columnSpawned) return;
    if (this._defendArrival) this._defendArrival.columnSpawned = true;
    this.hud.showBanner('⚠️ 反击来袭！守住中央广场', 4800);
    this.sfx.playBossWarning();
    this.music.playRandomBoss(this.sfx.ctx);
    this._spawnCounterColumn(plaza);
  }

  _spawnCounterColumn(plaza) {
    const bCfg = this.world.stage.boss;
    const half = this.world.stage.mapHalfSize - 6;
    const edgeZ = Math.min(half, 60);              // far south edge of the avenue (≥60u from plaza)
    const target = { x: 0, z: plaza.z + 12 };      // drive to just south of the plaza, then AI engages
    const APPROACH = 7.0;                            // brisk approach so the long drive-in reads well
    // Boss 虎王 dead-centre on the avenue.
    this.boss = this._spawnEnemy(bCfg.type, 0, edgeZ, {
      yaw: Math.PI, alerted: true,
      entryTarget: new THREE.Vector3(target.x, 0, target.z),
    });
    if (this.boss) this.boss.entrySpeed = APPROACH;
    // 4 escort vehicles in a V/wedge flanking the boss, all driving north in formation.
    const escorts = ['panther_g', 'pz4_h', 'stug3_g', 'pz4_h'];
    escorts.forEach((type, idx) => {
      const side = idx % 2 === 0 ? -1 : 1;
      const rank = Math.floor(idx / 2);
      const lat = 6.5 + rank * 4.5;
      const startX = Math.max(-half, Math.min(half, side * lat));
      const startZ = edgeZ + 4 + rank * 5;
      const tX = Math.max(-half, Math.min(half, side * (lat * 0.9)));
      const esc = this._spawnEnemy(type, startX, startZ, {
        yaw: Math.PI, alerted: true,
        entryTarget: new THREE.Vector3(tX, 0, target.z - 3 - rank * 3),
        escortTarget: this.boss,
        escortSlot: { side, lat: 9 + rank * 3.5, fwd: rank === 0 ? 3 : -5 },
        isBossEscort: true,
      });
      if (esc) esc.entrySpeed = APPROACH;
    });
  }

  _spawnFriendlyDefenders(plaza) {
    // 3 small Soviet squads spawn FAR SOUTH on the avenue (our side) and RUN IN to dig in at the ring
    // facing the incoming column (item 7 — no teleporting; always a transition). Sandbags are planted
    // later, during the dig-in beat. Each squad gets a green under-ring + a fading 友军 label so they
    // read unmistakably as OURS. Low counts, no respawn.
    const scaleRank = this.world.stage?.id ?? this.stageIndex;
    const stageScale = 1 + scaleRank * 0.14;
    const squads = [
      { x: plaza.x - 7, z: plaza.z + 34, rally: { x: plaza.x - 6, z: plaza.z + 6 } },
      { x: plaza.x + 7, z: plaza.z + 34, rally: { x: plaza.x + 6, z: plaza.z + 6 } },
      { x: plaza.x, z: plaza.z + 38, rally: { x: plaza.x, z: plaza.z + 9 } },
    ];
    this._defendRallies = squads.map((s) => s.rally);
    for (let i = 0; i < squads.length; i++) {
      const sq = squads[i];
      const { soldiers } = buildInfantrySquad('mg_infantry', sq.x, sq.z, {
        stageScale, yaw: 0, groupId: 'soviet_defend', squadIndex: i, faction: 'soviet',
      });
      const squadSoldiers = [];
      for (const s of soldiers) {
        s._rally = sq.rally;
        this.gameScene.scene.add(s.root);
        this.friendlyInfantry.push(s);
        squadSoldiers.push(s);
        this._attachSilhouette(s, true, false); // friendly occluded outline (green, ally)
      }
      // Pulsing green under-ring that follows the squad centroid (friendly-ours read).
      this._spawnAllyRing(squadSoldiers);
      // Floating 友军 label above the squad, fades after ~4s.
      this._spawnAllyLabel(sq.x, sq.z);
    }
  }

  // Green pulsing ground ring tracking a squad's living centroid (item 7 legibility).
  _spawnAllyRing(soldiers) {
    const geo = new THREE.RingGeometry(1.5, 2.1, 30);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x58e27a, transparent: true, opacity: 0.55, side: THREE.DoubleSide,
      depthWrite: false, toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.07;
    mesh.renderOrder = 6;
    this.gameScene.scene.add(mesh);
    this._allyRings.push({ mesh, mat, geo, soldiers, t: Math.random() * 3 });
  }

  // Floating bright-green 友军 billboard label that fades out after ~4s.
  _spawnAllyLabel(x, z) {
    if (!this._allyLabelTex) {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 128;
      const g = c.getContext('2d');
      g.font = 'bold 76px "Noto Sans SC", sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,0.85)';
      g.strokeText('友军', 128, 66);
      g.fillStyle = '#7bf29a';
      g.fillText('友军', 128, 66);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      this._allyLabelTex = tex;
    }
    const mat = new THREE.SpriteMaterial({ map: this._allyLabelTex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    const spr = new THREE.Sprite(mat);
    spr.scale.set(5, 2.5, 1);
    spr.position.set(x, 5.5, z);
    spr.renderOrder = 10001;
    this.gameScene.scene.add(spr);
    this._allyLabels.push({ spr, mat, age: 0, life: 4.0 });
  }

  _updateFriendlyInfantry(dt) {
    if (!this.friendlyInfantry.length) return;
    for (const s of this.friendlyInfantry) {
      if (!s.alive) continue;
      const rally = s._rally || this._defendPlaza || { x: 0, z: -44 };
      s.updateFriendly(dt, rally, this.enemies, this.world, this.combat);
      if (!s.alive) {
        this.combat.spawnInfantryDeath(s);
        this._detachSilhouette(s);
      }
    }
  }

  // Drive the green under-rings (follow squad centroids, pulse) + fade the 友军 labels.
  _updateAllyMarkers(dt) {
    for (const r of this._allyRings) {
      const live = r.soldiers.filter((s) => s.alive);
      if (!live.length) { r.mesh.visible = false; continue; }
      r.mesh.visible = true;
      let cx = 0, cz = 0;
      for (const s of live) { cx += s.pos.x; cz += s.pos.z; }
      cx /= live.length; cz /= live.length;
      r.mesh.position.set(cx, 0.07, cz);
      r.t += dt;
      const pulse = 0.5 + 0.5 * Math.sin(r.t * 3.4);
      r.mat.opacity = 0.34 + pulse * 0.3;
      const sc = 1 + pulse * 0.08;
      r.mesh.scale.set(sc, sc, sc);
    }
    for (let i = this._allyLabels.length - 1; i >= 0; i--) {
      const l = this._allyLabels[i];
      l.age += dt;
      l.mat.opacity = l.age < l.life - 1 ? 1 : Math.max(0, (l.life - l.age));
      if (l.age >= l.life) {
        this.gameScene.scene.remove(l.spr);
        l.mat.dispose();
        this._allyLabels.splice(i, 1);
      }
    }
  }

  // ---- Tiny scheduled-beat queue (sequential dig-in pop-ins etc.) -------------------------------
  _scheduleBeat(delay, fn) { this._beats.push({ at: this.clock + delay, fn }); }
  _updateBeats() {
    if (!this._beats.length) return;
    for (let i = this._beats.length - 1; i >= 0; i--) {
      if (this.clock >= this._beats[i].at) {
        const b = this._beats[i];
        this._beats.splice(i, 1);
        try { b.fn(); } catch (e) { console.warn('[beat]', e); }
      }
    }
  }

  // Dig-in beat (item 7c): sandbags pop in sequentially at each rally with a dust puff + a red-star
  // pennant planted. `instant` (skip path) places them all at once with no stagger.
  _digInFriendlies(instant) {
    const a = this._defendArrival;
    if (a) a.dugIn = true;
    const rallies = this._defendRallies || [];
    rallies.forEach((rally, i) => {
      const place = () => {
        if (this.world._spawnSandbagWall) this.world._spawnSandbagWall(rally.x, rally.z + 1.4, 0, true);
        this._plantPennant(rally.x, rally.z);
        // dust puff
        const gy = this.world.getGroundHeight ? this.world.getGroundHeight(rally.x, rally.z) : 0;
        for (let k = 0; k < 6; k++) {
          this.combat._spawnParticle({
            pos: new THREE.Vector3(rally.x + (Math.random() - 0.5) * 2, gy + 0.3, rally.z + 1.4 + (Math.random() - 0.5) * 1.5),
            vel: new THREE.Vector3((Math.random() - 0.5) * 1.5, 1.2 + Math.random() * 1.4, (Math.random() - 0.5) * 1.5),
            color: 0x9a907e, scale: 0.7 + Math.random() * 0.6, life: 0.5 + Math.random() * 0.4, grow: 2.4, gravity: -1.0,
          });
        }
      };
      if (instant) place();
      else this._scheduleBeat(i * 0.45, place);
    });
  }

  // Small Soviet red-star pennant on a pole marking a dug-in friendly position (item 7c).
  _plantPennant(x, z) {
    if (!this._pennantTex) {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 40;
      const g = c.getContext('2d');
      g.fillStyle = '#c0241d'; g.fillRect(0, 0, 64, 40);
      // yellow 5-point star
      g.fillStyle = '#ffd84a';
      g.translate(20, 20); g.beginPath();
      for (let i = 0; i < 5; i++) {
        const a0 = -Math.PI / 2 + i * (Math.PI * 2 / 5);
        const a1 = a0 + Math.PI / 5;
        g.lineTo(Math.cos(a0) * 13, Math.sin(a0) * 13);
        g.lineTo(Math.cos(a1) * 5.5, Math.sin(a1) * 5.5);
      }
      g.closePath(); g.fill();
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      this._pennantTex = tex;
    }
    const gy = this.world.getGroundHeight ? this.world.getGroundHeight(x, z) : 0;
    const group = new THREE.Group();
    group.position.set(x, gy, z);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x6a5436, roughness: 0.9 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6), poleMat);
    pole.position.y = 1.6; group.add(pole);
    const flagMat = new THREE.MeshStandardMaterial({ map: this._pennantTex, roughness: 0.9, side: THREE.DoubleSide });
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.8), flagMat);
    flag.position.set(0.68, 2.7, 0); group.add(flag);
    this.gameScene.scene.add(group);
    this._allyPennants = this._allyPennants || [];
    this._allyPennants.push({ group, flagMat, poleMat });
  }

  _updateDefendRing(dt) {
    const dr = this._defendRing;
    if (!dr) return;
    dr.t += dt;
    const pulse = 0.5 + 0.5 * Math.sin(dr.t * 3.2);
    dr.mat.opacity = 0.32 + pulse * 0.34;
    const sc = 1 + pulse * 0.05;
    dr.mesh.scale.set(sc, sc, sc);
  }

  _resetDefendPhase() {
    this._defendPhase = false;
    this._defendPlaza = null;
    this._defendRallies = null;
    this._counterattackPending = null;
    this._defendArrival = null;
    this._beats = [];
    if (this._defendRing) {
      this.gameScene.scene.remove(this._defendRing.mesh);
      this._defendRing.geo.dispose();
      this._defendRing.mat.dispose();
      this._defendRing = null;
    }
    for (const s of this.friendlyInfantry) {
      this._detachSilhouette(s);
      if (s.root && s.root.parent) s.root.parent.remove(s.root);
      disposeSubtreeGeometry(s.root); // free per-instance soldier geometry (same leak class as enemies)
    }
    this.friendlyInfantry = [];
    // Ally markers (green under-rings, 友军 labels, red-star pennants).
    for (const r of this._allyRings) { this.gameScene.scene.remove(r.mesh); r.geo.dispose(); r.mat.dispose(); }
    this._allyRings = [];
    for (const l of this._allyLabels) { this.gameScene.scene.remove(l.spr); l.mat.dispose(); }
    this._allyLabels = [];
    for (const p of (this._allyPennants || [])) {
      this.gameScene.scene.remove(p.group);
      p.flagMat.dispose(); p.poleMat.dispose();
    }
    this._allyPennants = [];
    if (this.defendIndicatorEl) this.defendIndicatorEl.classList.remove('active');
  }

  _spawnStageBoss() {
    this.bossSpawned = true;
    this.bossHalfHpWaveSpawned = false;
    const bCfg = this.world.stage.boss;
    // Stage Boss drives dramatically onto the battlefield from the North forest border road!
    this.boss = this._spawnEnemy(bCfg.type, bCfg.x, bCfg.z - 5, {
      yaw: 0,
      alerted: true,
      entryTarget: new THREE.Vector3(bCfg.targetX, 0, bCfg.targetZ),
    });

    // Spawn Initial Escort Detachment flanking the Boss in a clean V/wedge formation!
    const escorts = bCfg.escorts || [];
    const half = this.world.stage.mapHalfSize - 6;
    const isRatte = bCfg.type === 'boss_ratte';
    const baseLat = isRatte ? 12.2 : Math.max(8.5, this.boss.radius + 5.2);
    escorts.forEach((escType, idx) => {
      const isOddTrail = idx === escorts.length - 1 && escorts.length % 2 === 1;
      const rank = Math.floor(idx / 2); // 0 = inner wingmen, 1 = outer flankers
      const side = idx % 2 === 0 ? -1 : 1;
      const lat = isOddTrail ? 0 : baseLat + rank * (isRatte ? 6.2 : 4.2);
      const startX = Math.max(-half, Math.min(half, bCfg.x + side * lat));
      const startZ = bCfg.z - (isOddTrail ? 13.5 : 7.5 + rank * 6.0);
      const targetX = Math.max(-half, Math.min(half, bCfg.targetX + side * (lat * 0.92)));
      const targetZ = bCfg.targetZ - (isOddTrail ? 9.5 : 2.5 + rank * 5.0);
      const screenLat = isRatte ? 13.5 + rank * 5.0 : 9.5 + rank * 3.8;
      const screenFwd = rank === 0 ? 3.5 : -6.0;

      this._spawnEnemy(escType, startX, startZ, {
        yaw: 0,
        alerted: true,
        entryTarget: new THREE.Vector3(targetX, 0, targetZ),
        escortTarget: this.boss,
        escortSlot: { side, lat: screenLat, fwd: screenFwd },
        isBossEscort: true,
      });
    });

    this.sfx.playBossWarning();
    this.music.playRandomBoss(this.sfx.ctx);
    const escortSuffix = escorts.length > 0 ? ` + ${escorts.length} 辆护卫` : '';
    this.hud.showBanner(`⚠️ 首领杀到${escortSuffix}：${bCfg.name}！`, 4600);
  }

  _spawnBossHalfHpWave() {
    if (this.bossHalfHpWaveSpawned || !this.boss || !this.boss.alive) return;
    this.bossHalfHpWaveSpawned = true;
    const bCfg = this.world.stage.boss;
    const wave = bCfg.halfHpWave || [];
    if (wave.length === 0) return;

    const entries = this.world.stage.entryPoints || [];
    const isRatte = bCfg.type === 'boss_ratte';
    const flankIndices = entries.length >= 3 ? [1, 2] : [0, 0];

    wave.forEach((escType, idx) => {
      const side = idx % 2 === 0 ? -1 : 1;
      const epIdx = flankIndices[idx % flankIndices.length];
      this._spawnEdgeReinforcement(escType, epIdx, {
        escortTarget: this.boss,
        escortSlot: {
          side,
          lat: isRatte ? 15.0 : 11.0,
          fwd: 4.5,
        },
        isBossEscort: true,
      });
    });

    this.sfx.playBossWarning();
    this.hud.showBanner(`⚠️ 首领血量 50% —— ${wave.length} 辆增援护卫火速赶来！`, 4200);
  }

  /**
   * Directional WWII KV-2 armor model!
   * - Front armor (75mm sloped glacis): IMMUNE to small-caliber 20mm rounds, strongly resists medium AT/75mm.
   * - Side armor: Strong vs small caliber, moderate vs medium/heavy.
   * - Rear engine deck: Vulnerable weak spot!
   * - Top deck: Thin vs arcing Owl mortars (dodge the red ring!).
   */
  _damagePlayer(hitInfo) {
    if (this.mode !== 'playing') return { bounced: false };
    // Full player safety during cinematic camera pans + post-pan grace window!
    if (this.gameScene.isCinematicActive() || this.spawnInvulnTimer > 0) {
      return { bounced: false };
    }

    const { damage, caliber, caliberLabel, originPos, isMortar } =
      typeof hitInfo === 'number'
        ? { damage: hitInfo, caliber: 'medium', caliberLabel: 'Shell', originPos: this.playerPos, isMortar: false }
        : hitInfo;

    // Suppression (item 7): an MG round striking the tank rattles the vision ports — ramp the
    // field-of-vision narrowing even if the round bounces (fires before the bounce return below).
    if (typeof hitInfo === 'object' && hitInfo.suppress) this._bumpSuppression(0.11, originPos);

    // Determine impact facing relative to KV-2 hull orientation
    let zone = 'front';
    if (isMortar || caliber === 'top') {
      zone = 'top';
    } else {
      const toShooterX = originPos.x - this.playerPos.x;
      const toShooterZ = originPos.z - this.playerPos.z;
      const len = Math.hypot(toShooterX, toShooterZ) || 1;
      const fwdX = Math.sin(this.playerYaw);
      const fwdZ = Math.cos(this.playerYaw);
      const dot = (toShooterX / len) * fwdX + (toShooterZ / len) * fwdZ;

      if (dot >= 0.62) zone = 'front';
      else if (dot <= -0.62) zone = 'rear';
      else zone = 'side';
    }

    const armorLvl = this.upgrades.armor;
    const armorFactor = Math.max(0.65, 1 - armorLvl * 0.1);
    let finalDamage = damage;
    let bounced = false;
    let calloutText = '';
    let calloutVariant = 'normal';

    if (caliber === 'small') {
      if (zone === 'front') {
        bounced = true;
        finalDamage = 0;
        calloutText = `跳弹！（${caliberLabel} 正面）`;
        calloutVariant = 'ricochet';
      } else if (zone === 'side') {
        if (armorLvl >= 2) {
          bounced = true;
          finalDamage = 0;
          calloutText = `跳弹！（${caliberLabel} 侧面）`;
          calloutVariant = 'ricochet';
        } else {
          finalDamage = Math.max(1, Math.round(damage * 0.28 * armorFactor));
          calloutText = `侧面擦过（-${finalDamage}）`;
          calloutVariant = 'glancing';
        }
      } else {
        finalDamage = Math.max(2, Math.round(damage * 1.0 * armorFactor));
        calloutText = `后部命中！（-${finalDamage}）`;
        calloutVariant = 'crit';
      }
    } else if (caliber === 'medium') {
      if (zone === 'front') {
        finalDamage = Math.max(2, Math.round(damage * 0.36 * armorFactor));
        calloutText = `正面装甲！（-${finalDamage}）`;
        calloutVariant = 'glancing';
      } else if (zone === 'side') {
        finalDamage = Math.max(4, Math.round(damage * 0.78 * armorFactor));
      } else {
        finalDamage = Math.round(damage * 1.35 * armorFactor);
        calloutText = `后部击穿！（-${finalDamage}）`;
        calloutVariant = 'crit';
      }
    } else if (caliber === 'heavy') {
      if (zone === 'front') {
        finalDamage = Math.max(5, Math.round(damage * 0.6 * armorFactor));
        calloutText = `首上命中（-${finalDamage}）`;
        calloutVariant = 'glancing';
      } else if (zone === 'side') {
        finalDamage = Math.round(damage * 1.0 * armorFactor);
      } else {
        finalDamage = Math.round(damage * 1.35 * armorFactor);
        calloutText = `后部击穿！（-${finalDamage}）`;
        calloutVariant = 'crit';
      }
    } else {
      // Top-down mortar hit
      finalDamage = Math.round(damage * armorFactor);
      calloutText = `顶部命中！（-${finalDamage}）`;
      calloutVariant = 'crit';
    }

    if (bounced) {
      this.sfx.playRicochet();
      this.player.triggerRicochetReaction();
      // Visible shell deflection off the KV-2's armor (CoH-style): impact point toward the shooter at
      // hull height, incoming = shooter→hull, reflected across the armor normal by spawnDeflection.
      const toShooter = new THREE.Vector3(originPos.x - this.playerPos.x, 0, originPos.z - this.playerPos.z);
      if (toShooter.lengthSq() < 1e-4) toShooter.set(0, 0, 1);
      toShooter.normalize();
      const impactPos = new THREE.Vector3(this.playerPos.x + toShooter.x * 2.0, 1.4, this.playerPos.z + toShooter.z * 2.0);
      const incoming = new THREE.Vector3(-toShooter.x, 0, -toShooter.z);
      this.combat.spawnDeflection(impactPos, incoming, this.playerPos);
      if (this.ricochetToastCd <= 0) {
        this.hud.spawnCallout(calloutText, -4, calloutVariant);
        this.ricochetToastCd = 0.55;
      }
      return { bounced: true };
    }

    if (this.buffs.shield) {
      this.buffs.shield = false;
      this.player.setShieldVisible(false);
      this.hud.spawnCallout('橡果护盾已挡下！', -4, 'ricochet');
      this.sfx.playPickup();
      return { bounced: true };
    }

    if (this.debugGodMode || this.spawnInvulnTimer > 0) {
      return { bounced: false };
    }
    this.hp = Math.max(0, this.hp - finalDamage);
    this.support.addPlayerDamagedPoints(finalDamage);
    // Scale the hit-flash by damage: MG chip fire (dmg ~2) gives a faint flicker; real shells a full
    // flash. The re-arm cooldown in triggerDamageReaction keeps sustained MG fire from pinning the
    // tank to a white blob (F05).
    this.player.triggerDamageReaction(finalDamage / 16);
    this.sfx.playFoxYip('eep');
    // Shake only on a MEANINGFUL penetrating hit on us. Small-caliber chip hits and MG fire
    // (finalDamage < 12) never shake — the suppression vignette already conveys that pressure.
    if (finalDamage >= 12) this.gameScene.addShake(zone === 'rear' ? 0.65 : 0.42, 0.22);

    if (calloutText && this.ricochetToastCd <= 0) {
      this.hud.spawnCallout(calloutText, -4, calloutVariant);
      this.ricochetToastCd = 0.45;
    }

    if (this.hp <= 0) {
      this.telemetry.playerDeath();
      this.lives = Math.max(0, this.lives - 1);
      // Snapshot which prepositioned defenders are already dead so the new-tank respawn can
      // leave them dead (keep the player's progress) and only bring back the survivors.
      this.lastRunDeadPrep = new Set(
        this.enemies.filter((e) => !e.alive && e.prepIndex !== undefined).map((e) => e.prepIndex)
      );
      this.combat.spawnExplosion(this.playerPos, 1.8, false);

      // In Historic Battles: respawn replacement KV-2 live at Prokhorovka HQ while lives remain!
      if (this.playMode === 'historic' && this.activeBattleCfg && this.lives > 0) {
        const start = this.activeBattleCfg.map.playerStart;
        this.hp = this.maxHp;
        this.playerPos.set(start.x, 0, start.z);
        this.playerYaw = start.yaw;
        this.playerSpeed = 0;
        this.player.turretYaw = 0;
        this.spawnInvulnTimer = 2.8;
        this.player.root.position.copy(this.playerPos);
        this.player.root.rotation.y = this.playerYaw;
        this.hud.showRadioDispatch(
          '🦊 替补 KV-2 已投入',
          `生力军 KV-2 正从普罗霍罗夫卡 HQ 开出！（剩余 ${this.lives} 辆车）`,
          4.2
        );
        return { bounced: false };
      }

      this.mode = 'gameover';
      this.telemetry.gameEnd(false);
      this.sfx.updateEngine(0, false);
      this.music.fadeOutAndStop(0.8);
      this.touch.resetInputs();
      this.hud.renderEndScreen({
        victory: false,
        canRetryStage: this.playMode === 'historic' ? true : this.lives > 0,
        livesLeft: this.lives,
        stageNumber: this.stageIndex + 1,
        score: this.lives > 0 ? this.stageStartScore : this.score,
        kills: this.totalKills,
        trees: this.world.treesToppledCount,
        best: this.bestScore,
      });
      if (this.playMode === 'historic') {
        this.hud.endBadge.textContent = '3 辆 KV-2 全部损失 · 普罗霍罗夫卡';
        this.hud.endTitle.textContent = '战斗失利';
        this.hud.endDesc.textContent =
          '你的 KV-2 营在普塞尔河—铁路走廊被打垮。重新配置升级，卷土重来！';
      }
      this.hud.showScreen('gameover');
    }
    return { bounced: false };
  }

  _applyPickup(pk) {
    this.telemetry.pickup(pk.type);
    this.player.triggerHappyReaction();
    this.sfx.playFoxYip('happy');
    this.hud.spawnCallout(pk.label);

    if (pk.type === 'repair') {
      this.hp = Math.min(this.maxHp, this.hp + 35);
    } else if (pk.type === 'super_he') {
      this.buffs.superHe += 3;
    } else if (pk.type === 'espresso') {
      this.buffs.espressoTimer = 10;
    } else if (pk.type === 'shield') {
      this.buffs.shield = true;
      this.player.setShieldVisible(true);
    }
  }

  _openGarageOrVictory() {
    this.telemetry.stageClear(this.stageIndex);
    this.sfx.updateEngine(0, false);
    this.touch.resetInputs();
    if (this.stageIndex >= STAGE_CONFIGS.length - 1) {
      this.mode = 'victory';
      this.telemetry.gameEnd(true);
      this.hud.renderEndScreen({
        victory: true,
        score: this.score,
        kills: this.totalKills,
        trees: this.world.treesToppledCount,
        best: this.bestScore,
      });
      this.hud.showScreen('victory');
      return;
    }

    // Award Scrap Stars based on stage clear + score!
    const earnedStars = 4 + Math.min(5, Math.floor(this.score / 1200));
    this.scrapStars += earnedStars;
    this.mode = 'garage';
    this.hud.showScreen('garage');
    this._refreshGarageUI();
  }

  _refreshGarageUI() {
    const resetBtn = document.getElementById('btn-garage-reset');
    const nextBtn = document.getElementById('btn-next-stage');
    if (this.preBattleGarage && this.activeBattleCfg) {
      if (resetBtn) resetBtn.classList.remove('hidden');
      if (nextBtn) nextBtn.textContent = `开赴${this.activeBattleCfg.title} →`;
      this.hud.renderGarage(
        `战前准备 · ${this.activeBattleCfg.title}`,
        this.scrapStars,
        this.upgrades,
        (item, cost) => {
          if (this.scrapStars < cost || this.upgrades[item.id] >= item.maxLevel) return;
          this.scrapStars -= cost;
          this.upgrades[item.id]++;
          this.sfx.playPickup();
          this._refreshGarageUI();
        }
      );
      return;
    }
    if (resetBtn) resetBtn.classList.add('hidden');
    if (nextBtn) nextBtn.textContent = '开往下一关 →';
    const stageName = STAGE_CONFIGS[this.stageIndex].shortName.toUpperCase();
    this.hud.renderGarage(stageName, this.scrapStars, this.upgrades, (item) => {
      if (this._buyUpgrade(item)) {
        this.sfx.playPickup();
        this._refreshGarageUI();
      }
    });
  }

  // Buy one level of an upgrade if affordable & not maxed. Returns true if purchased.
  _buyUpgrade(item) {
    const lvl = this.upgrades[item.id] || 0;
    const cost = item.baseCost + lvl;
    if (lvl >= item.maxLevel || this.scrapStars < cost) return false;
    this.scrapStars -= cost;
    this.upgrades[item.id] = lvl + 1;
    if (item.id === 'armor') {
      this.maxHp = 140 + this.upgrades.armor * 35;
      this.hp = this.maxHp;
    }
    return true;
  }

  // Grandpa-friendly: spend any leftover stars automatically (cheapest upgrade first,
  // which spreads evenly since cost rises with level). Returns how many were bought.
  _autoSpendStars() {
    let bought = 0;
    for (;;) {
      let best = null;
      for (const item of UPGRADE_CATALOG) {
        const lvl = this.upgrades[item.id] || 0;
        if (lvl >= item.maxLevel) continue;
        const cost = item.baseCost + lvl;
        if (cost <= this.scrapStars && (!best || cost < best.cost)) best = { item, cost };
      }
      if (!best || !this._buyUpgrade(best.item)) break;
      bought++;
    }
    return bought;
  }

  // Precompute the on-rails polyline (cumulative segment lengths) for auto-drive stages.
  _initRailPath(cfg) {
    this.railDist = 0;
    this.railPath = null;
    if (!cfg.onRails || !cfg.railRoute || cfg.railRoute.length < 2) return;
    const pts = cfg.railRoute.map(([x, z]) => ({ x, z }));
    const cum = [0];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      cum.push(total);
    }
    this.railPath = { pts, cum, total, speed: cfg.railSpeed || 4.0 };
    // Snap the tank onto the start of the rail, facing down it.
    const p0 = pts[0];
    const p1 = pts[1];
    this.playerPos.set(p0.x, 0, p0.z);
    this.playerYaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);
  }

  // Auto-advance the tank along the rail; returns the position/heading for this frame.
  // Holds at the final point so the player fights the end arena (outpost -> boss) in place.
  _updateRailMovement(dt) {
    const rp = this.railPath;
    // Hold at the end once the final outpost/boss arena is reached.
    const atEnd = this.railDist >= rp.total;
    if (!atEnd) this.railDist = Math.min(rp.total, this.railDist + rp.speed * dt);
    // Walk the polyline to railDist.
    let seg = 1;
    while (seg < rp.cum.length - 1 && rp.cum[seg] < this.railDist) seg++;
    const a = rp.pts[seg - 1];
    const b = rp.pts[seg];
    const segLen = rp.cum[seg] - rp.cum[seg - 1] || 1;
    const t = Math.max(0, Math.min(1, (this.railDist - rp.cum[seg - 1]) / segLen));
    this.playerPos.x = a.x + (b.x - a.x) * t;
    this.playerPos.z = a.z + (b.z - a.z) * t;
    const targetYaw = Math.atan2(b.x - a.x, b.z - a.z);
    // Smoothly steer the hull toward the path heading.
    let dy = targetYaw - this.playerYaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    this.playerYaw += dy * Math.min(1, 4 * dt);
    this.playerSpeed = atEnd ? 0 : rp.speed; // for track/exhaust FX
  }

  _updatePlaying(dt) {
    if (this.ricochetToastCd > 0) {
      this.ricochetToastCd = Math.max(0, this.ricochetToastCd - dt);
    }
    if (this.enemyArmorToastCd > 0) {
      this.enemyArmorToastCd = Math.max(0, this.enemyArmorToastCd - dt);
    }
    if (this.allyRicochetSfxCd > 0) {
      this.allyRicochetSfxCd = Math.max(0, this.allyRicochetSfxCd - dt);
    }

    // 1. Player Movement. On-rails stages auto-drive (player only aims & fires); otherwise the
    // player drives the hefty 52-ton KV-2 with throttle & steering over terrain that slows it
    // on slopes. Cinematics freeze input. throttle/steer are hoisted so the player model's
    // tread animation (player.update) still reads them, and inCinematic gates firing below.
    const inCinematic = this.gameScene.isCinematicActive();
    let throttle = 0;
    let steer = 0;
    const topSpd = this._getTopSpeed();
    if (this.railPath) {
      this._updateRailMovement(dt);
    } else {
      const keyThrottle =
        (this.keys.has('ArrowUp') || this.keys.has('KeyW') ? 1 : 0) -
        (this.keys.has('ArrowDown') || this.keys.has('KeyS') ? 1 : 0);
      const keySteer =
        (this.keys.has('ArrowLeft') || this.keys.has('KeyA') ? 1 : 0) -
        (this.keys.has('ArrowRight') || this.keys.has('KeyD') ? 1 : 0);
      throttle = inCinematic ? 0 : (keyThrottle !== 0 ? keyThrottle : this.touch.throttle);
      steer = inCinematic ? 0 : (keySteer !== 0 ? keySteer : this.touch.steer);

      const fwdX = Math.sin(this.playerYaw);
      const fwdZ = Math.cos(this.playerYaw);
      const moveSign = this.playerSpeed >= -0.05 ? 1 : -1;
      const pTerrain = this.world.getTerrainSample
        ? this.world.getTerrainSample(
            this.playerPos.x,
            this.playerPos.z,
            Math.abs(throttle) > 0.02 || Math.abs(this.playerSpeed) > 0.2 ? fwdX * moveSign : 0,
            Math.abs(throttle) > 0.02 || Math.abs(this.playerSpeed) > 0.2 ? fwdZ * moveSign : 0,
            fwdX,
            fwdZ
          )
        : { speedMult: 1.0, groundY: 0, pitchX: 0 };

      const effTopSpd = topSpd * pTerrain.speedMult;
      const targetSpeed =
        throttle > 0 ? effTopSpd * throttle : throttle < 0 ? effTopSpd * 0.52 * throttle : 0;
      const accelRate = Math.abs(throttle) > 0.02 ? 5.6 : 8.6;
      this.playerSpeed += (targetSpeed - this.playerSpeed) * Math.min(1, accelRate * dt);

      const turnRate = this._getTurnRate();
      const reverseFlip = this.playerSpeed < -0.8 ? -1 : 1;
      this.playerYaw += steer * turnRate * reverseFlip * dt;

      this.playerPos.x += Math.sin(this.playerYaw) * this.playerSpeed * dt;
      this.playerPos.z += Math.cos(this.playerYaw) * this.playerSpeed * dt;
    }

    // Collisions (incl. now-SOLID anti-tank traps + tank wrecks) + crushing soft forest trees/fences.
    this.world.resolveTankCollisions(this.playerPos, this.playerRadius);
    // Trees & wooden fences still crush on ram; anti-tank traps do NOT (barriers:false) — they're solid.
    const crushed = this.world.crushEnvironmentAt(
      this.playerPos.x,
      this.playerPos.z,
      this.playerRadius + 0.35,
      (tx, tz, c) => this.combat.spawnWoodDebris(tx, tz, c),
      { barriers: false }
    );
    if (crushed > 0) {
      this.playerSpeed *= 0.92;
      this.sfx.playTreeCrunch();
      // No shake on routine tree/fence crushing (the crunch SFX + debris sell it).
    }

    // Ramming a solid anti-tank trap: hard momentum kill + small chip damage (can't bulldoze, and
    // trying costs you). Chip 2–4 armor, never lethal — clamps at 10 hp. Shoot them away instead.
    if (this.barrierRamCd > 0) this.barrierRamCd -= dt;
    if (Math.abs(this.playerSpeed) > 1.0) {
      const bar = this.world.barrierContactAt(this.playerPos.x, this.playerPos.z, this.playerRadius);
      if (bar) {
        this.playerSpeed *= 0.1; // dead stop — the trap blocks the 52-ton hull
        if (this.barrierRamCd <= 0) {
          this.barrierRamCd = 0.6; // one tick per ram, not per frame while grinding
          let chip = 2 + Math.floor(Math.random() * 3); // 2–4
          if (this.hp > 10) { chip = Math.min(chip, this.hp - 10); this.hp = Math.max(10, this.hp - chip); }
          else chip = 0;
          this.sfx.playMetalCrunch();
          this.combat.spawnRamSparks(new THREE.Vector3(bar.x, 0.85, bar.z));
          this.gameScene.addShake(0.3, 0.14);
          if (chip > 0) this.hud.spawnCallout(`-${chip}`, -4, 'crit');
        }
      }
    }

    // Stamp mud/snow tank tracks & diesel exhaust puffs
    if (Math.abs(this.playerSpeed) > 0.45) {
      this.world.stampTankTracks(this.playerPos, this.playerYaw);
    }
    this.exhaustTimer -= dt;
    if (this.exhaustTimer <= 0) {
      this.exhaustTimer = Math.abs(this.playerSpeed) > 1.2 ? 0.16 : 0.44;
      const rearX = this.playerPos.x - Math.sin(this.playerYaw) * 2.15;
      const rearZ = this.playerPos.z - Math.cos(this.playerYaw) * 2.15;
      this.combat.spawnExhaustPuff(new THREE.Vector3(rearX, 1.5, rearZ));
    }

    // 2. Turret Aiming (Weightier KV-2 turret traverse!)
    if (this.touch.aimActive) {
      this.aimMode = 'touch';
    }
    let touchTurretError = 0;
    const turretSpeed = 1.75 + this.upgrades.engine * 0.24;
    if (this.aimMode === 'hull') {
      // Gently align to hull forward
      let diff = -this.player.turretYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.player.turretYaw += Math.max(-turretSpeed * dt, Math.min(turretSpeed * dt, diff));
    } else if (this.aimMode === 'keys') {
      const tInput = (this.keys.has('KeyJ') ? 1 : 0) - (this.keys.has('KeyK') ? 1 : 0);
      this.player.turretYaw += tInput * turretSpeed * dt;
    } else if (this.aimMode === 'mouse') {
      const worldTargetYaw = Math.atan2(
        this.mouseGround.x - this.playerPos.x,
        this.mouseGround.z - this.playerPos.z
      );
      let desiredLocal = worldTargetYaw - this.playerYaw;
      while (desiredLocal > Math.PI) desiredLocal -= Math.PI * 2;
      while (desiredLocal < -Math.PI) desiredLocal += Math.PI * 2;
      let delta = desiredLocal - this.player.turretYaw;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      this.player.turretYaw += Math.max(-turretSpeed * 1.4 * dt, Math.min(turretSpeed * 1.4 * dt, delta));
    } else if (this.aimMode === 'touch') {
      // Stabilized compass aim: holds exact world direction regardless of hull turns!
      let desiredLocal = this.touch.aimWorldYaw - this.playerYaw;
      while (desiredLocal > Math.PI) desiredLocal -= Math.PI * 2;
      while (desiredLocal < -Math.PI) desiredLocal += Math.PI * 2;
      let delta = desiredLocal - this.player.turretYaw;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      const step = Math.max(-turretSpeed * 1.45 * dt, Math.min(turretSpeed * 1.45 * dt, delta));
      this.player.turretYaw += step;
      touchTurretError = Math.abs(delta - step);
    }

    // Hold Space, manual FIRE button, OR pull Right Aim Stick into outer fire ring (paused during cinematics!)
    const stickAutoFire = this.touch.aimFireActive && touchTurretError < 0.28;
    if (!inCinematic && (this.keys.has('Space') || this.touch.fireHeld || stickAutoFire) && this.reloadTimer <= 0) {
      this._tryFirePlayer();
      if (stickAutoFire && navigator.vibrate) {
        try { navigator.vibrate(18); } catch (_) {}
      }
    }

    // 3. Reload & Buff Timers
    if (this.reloadTimer > 0) {
      this.reloadTimer = Math.max(0, this.reloadTimer - dt);
      if (this.reloadTimer === 0 && this.wasReloading) {
        this.wasReloading = false;
        this.sfx.playReloadReady();
      }
    }

    if (this.buffs.espressoTimer > 0) {
      this.buffs.espressoTimer = Math.max(0, this.buffs.espressoTimer - dt);
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
      }
    }

    // Sync KV-2 visual transform (including smooth hill/railway elevation & hull pitch tilt) & Bashful Fox animations
    if (this.player.root.rotation.order !== 'YXZ') {
      this.player.root.rotation.order = 'YXZ';
    }
    const postTerrain = this.world.getTerrainSample
      ? this.world.getTerrainSample(this.playerPos.x, this.playerPos.z, 0, 0, Math.sin(this.playerYaw), Math.cos(this.playerYaw))
      : { groundY: 0, pitchX: 0 };
    this.playerTerrainPitch =
      (this.playerTerrainPitch || 0) +
      (postTerrain.pitchX - (this.playerTerrainPitch || 0)) * Math.min(1, dt * 9.0);
    this.playerPos.y = postTerrain.groundY;
    this.player.root.position.copy(this.playerPos);
    this.player.root.rotation.y = this.playerYaw;
    this.player.root.rotation.x = this.playerTerrainPitch;
    this.player.update(dt, this.playerSpeed, throttle, steer);
    this.sfx.updateEngine(this.playerSpeed / topSpd, true);

    // Update 3D aim reticle & diegetic reload ring (elevated cleanly over Hill 252.2 & Railway Berm!)
    const aimDir = this.player.getTurretWorldDirection();
    if (this.aimMode === 'mouse') {
      const rx = this.mouseGround.x;
      const rz = this.mouseGround.z;
      const rY = this.world.getGroundHeight ? this.world.getGroundHeight(rx, rz) : 0;
      this.gameScene.reticleGroup.position.set(rx, rY + 0.16, rz);
    } else {
      const rx = this.playerPos.x + aimDir.x * 16;
      const rz = this.playerPos.z + aimDir.z * 16;
      const rY = this.world.getGroundHeight ? this.world.getGroundHeight(rx, rz) : 0;
      this.gameScene.reticleGroup.position.set(rx, rY + 0.16, rz);
    }
    const reloadRatio = 1 - this.reloadTimer / this._getReloadDuration();
    this.gameScene.updateReloadRing(
      this.playerPos.x,
      this.playerPos.z,
      reloadRatio,
      this.buffs.superHe > 0,
      this.playerPos.y
    );
    this.touch.updateReloadUI(reloadRatio, this.buffs.superHe > 0);

    if (this.spawnInvulnTimer > 0) {
      this.spawnInvulnTimer = Math.max(0, this.spawnInvulnTimer - dt);
    }

    const allAllies = this.battleDirector
      ? [...this.support.allies, ...this.battleDirector.allies]
      : this.support.allies;

    // 4. Patrol Campaign Outpost Alerts & Ambush Timer (skipped in Historic Battles!)
    if (this.playMode !== 'historic') {
      for (const op of this.world.outposts) {
        if (!op.alive || op.triggered) continue;
        const d = Math.hypot(this.playerPos.x - op.x, this.playerPos.z - op.z);
        if (d < (op.alertRadius || 28)) {
          this._alertGroup(op.groupId, op.groupLabel);
        }
      }

      // Mobile reinforcements drive in from map-edge border roads when enemy count drops low.
      // An empty pool (e.g. the tutorial valley) opts a stage out of edge reinforcements.
      const activeNonBoss = this.enemies.filter((e) => e.alive && !e.isBoss).length;
      const reinforcementPool = this.world.stage.reinforcementPool;
      if (!this.bossSpawned && !this._counterattackPending && activeNonBoss < 3 && reinforcementPool && reinforcementPool.length) {
        this.ambushTimer -= dt;
        if (this.ambushTimer <= 0) {
          this.ambushTimer = 18.0 + Math.random() * 8.0;
          const pick = reinforcementPool[Math.floor(Math.random() * reinforcementPool.length)];
          this._spawnEdgeReinforcement(pick);
          this.hud.showBanner('轴心增援从林地边缘进入！', 3600);
        }
      }
    }

    // 5. Update Enemies & Resolve Tank-to-Tank Collisions + 52-ton KV-2 Ramming!
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.alive) {
        this._detachSilhouette(e); // drop the occlusion clone as soon as the entity dies
        this.enemies.splice(i, 1);
        continue;
      }
      e.update(
        dt,
        this.playerPos,
        this.world,
        this.combat,
        (type) => {
          if (this.playMode !== 'historic' && this.enemies.length < 5) {
            this._spawnEdgeReinforcement(type);
          }
        },
        allAllies
      );

      // Prevent tank-to-tank clipping & apply heavy KV-2 ram damage to small vehicles!
      const dx = e.pos.x - this.playerPos.x;
      const dz = e.pos.z - this.playerPos.z;
      const minD = e.radius + this.playerRadius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const overlap = minD - d;
        const nx = dx / d;
        const nz = dz / d;

        // Ramming crush damage when 52-ton KV-2 slams into light/medium foes!
        const spd = Math.abs(this.playerSpeed);
        if (e.ramCooldown <= 0 && spd >= 0.9 && !e.isBoss) {
          const contactPos = new THREE.Vector3(
            this.playerPos.x + nx * this.playerRadius,
            0.9,
            this.playerPos.z + nz * this.playerRadius
          );
          if (e.weightClass === 'light') {
            const ramDmg = Math.round(28 + spd * 5.2); // ~65 dmg at cruise -> crushes Scout Cars in 1-2 solid hits!
            e.ramCooldown = 0.55;
            this.sfx.playMetalCrunch();
            this.combat.spawnRamSparks(contactPos);
            // No shake on ramming an enemy vehicle (crunch + sparks + callout carry it).
            const ramRes = this._damageEnemy(e, ramDmg, { sourceKind: 'ram' });
            if (ramRes.killed) {
              this.hud.spawnCallout('碾压粉碎！', -8, 'ricochet');
            } else {
              this.hud.spawnCallout(`碾压！-${ramDmg}`, -6);
            }
            // Knock light enemy car back on impact
            if (e.alive && e.speed > 0) {
              e.pos.x += nx * 1.65;
              e.pos.z += nz * 1.65;
              this.world.resolveTankCollisions(e.pos, e.radius);
              e.root.position.copy(e.pos);
            }
            this.playerSpeed *= 0.72;
          } else if (e.weightClass === 'medium' && spd >= 3.0) {
            const ramDmg = Math.round(14 + spd * 1.8);
            e.ramCooldown = 0.7;
            this.sfx.playMetalCrunch();
            this.combat.spawnRamSparks(contactPos);
            // No shake on ramming an enemy vehicle (crunch + sparks + callout carry it).
            this._damageEnemy(e, ramDmg, { sourceKind: 'ram' });
            this.hud.spawnCallout(`撞击！-${ramDmg}`, -6);
            this.playerSpeed *= 0.55;
          }
        }

        if (!e.alive) {
          this._detachSilhouette(e);
          this.enemies.splice(i, 1);
          continue;
        }

        if (e.speed === 0 || e.isBoss) {
          this.playerPos.x -= nx * overlap;
          this.playerPos.z -= nz * overlap;
        } else {
          e.pos.x += nx * overlap * 0.85;
          e.pos.z += nz * overlap * 0.85;
          this.playerPos.x -= nx * overlap * 0.15;
          this.playerPos.z -= nz * overlap * 0.15;
          e.root.position.copy(e.pos);
        }
        this.player.root.position.copy(this.playerPos);
      }
    }

    // Enemy-to-enemy separation
    for (let i = 0; i < this.enemies.length; i++) {
      for (let j = i + 1; j < this.enemies.length; j++) {
        const a = this.enemies[i];
        const b = this.enemies[j];
        if (!a.alive || !b.alive) continue;
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const minD = a.radius + b.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD * minD && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          const push = (minD - d) * 0.5;
          const nx = dx / d;
          const nz = dz / d;
          if (a.speed > 0) {
            a.pos.x -= nx * push;
            a.pos.z -= nz * push;
            a.root.position.copy(a.pos);
          }
          if (b.speed > 0) {
            b.pos.x += nx * push;
            b.pos.z += nz * push;
            b.root.position.copy(b.pos);
          }
        }
      }
    }

    // Hard tank-to-tank collisions for Player <-> Allies, Ally <-> Ally, and Ally <-> Enemy
    // (Prevents KV-2 from ever phasing through stationary or moving T-34-76s / ZiS-3s!)
    for (let i = 0; i < allAllies.length; i++) {
      const a = allAllies[i];
      if (!a || !a.alive) continue;
      const aRad = a.radius || 1.8;

      // Player KV-2 <-> Allied unit
      {
        const dx = a.pos.x - this.playerPos.x;
        const dz = a.pos.z - this.playerPos.z;
        const minD = aRad + this.playerRadius;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD * minD && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          const overlap = minD - d;
          const nx = dx / d;
          const nz = dz / d;
          if (a.isStatic || !a.speed) {
            this.playerPos.x -= nx * overlap;
            this.playerPos.z -= nz * overlap;
          } else {
            // 52-ton KV-2 gently nudges lighter allied tanks aside without phasing through!
            a.pos.x += nx * overlap * 0.68;
            a.pos.z += nz * overlap * 0.68;
            this.playerPos.x -= nx * overlap * 0.32;
            this.playerPos.z -= nz * overlap * 0.32;
            this.world.resolveTankCollisions(a.pos, aRad);
            a.root.position.copy(a.pos);
          }
          this.world.resolveTankCollisions(this.playerPos, this.playerRadius);
          this.player.root.position.copy(this.playerPos);
        }
      }

      // Ally <-> Ally hard separation
      for (let j = i + 1; j < allAllies.length; j++) {
        const b = allAllies[j];
        if (!b || !b.alive) continue;
        const bRad = b.radius || 1.8;
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const minD = aRad + bRad + 0.35;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD * minD && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          const overlap = minD - d;
          const nx = dx / d;
          const nz = dz / d;
          const aMov = !a.isStatic && a.speed > 0;
          const bMov = !b.isStatic && b.speed > 0;
          if (aMov && bMov) {
            a.pos.x -= nx * overlap * 0.5;
            a.pos.z -= nz * overlap * 0.5;
            b.pos.x += nx * overlap * 0.5;
            b.pos.z += nz * overlap * 0.5;
          } else if (aMov) {
            a.pos.x -= nx * overlap;
            a.pos.z -= nz * overlap;
          } else if (bMov) {
            b.pos.x += nx * overlap;
            b.pos.z += nz * overlap;
          }
          if (aMov) {
            this.world.resolveTankCollisions(a.pos, aRad);
            a.root.position.copy(a.pos);
          }
          if (bMov) {
            this.world.resolveTankCollisions(b.pos, bRad);
            b.root.position.copy(b.pos);
          }
        }
      }

      // Ally <-> Enemy hard separation
      for (let k = 0; k < this.enemies.length; k++) {
        const e = this.enemies[k];
        if (!e.alive) continue;
        const dx = e.pos.x - a.pos.x;
        const dz = e.pos.z - a.pos.z;
        const minD = aRad + e.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD * minD && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          const overlap = minD - d;
          const nx = dx / d;
          const nz = dz / d;
          const aMov = !a.isStatic && a.speed > 0;
          const eMov = !e.isStatic && e.speed > 0 && !e.isBoss;
          if (aMov && eMov) {
            a.pos.x -= nx * overlap * 0.5;
            a.pos.z -= nz * overlap * 0.5;
            e.pos.x += nx * overlap * 0.5;
            e.pos.z += nz * overlap * 0.5;
          } else if (aMov) {
            a.pos.x -= nx * overlap;
            a.pos.z -= nz * overlap;
          } else if (eMov) {
            e.pos.x += nx * overlap;
            e.pos.z += nz * overlap;
          }
          if (aMov) {
            this.world.resolveTankCollisions(a.pos, aRad);
            a.root.position.copy(a.pos);
          }
          if (eMov) {
            this.world.resolveTankCollisions(e.pos, e.radius);
            e.root.position.copy(e.pos);
          }
        }
      }
    }

    // 6. Update Combat Projectiles, Particles & Pickups (including Allied BT-7 shells & enemy fire vs BT-7s!)
    this.combat.update(
      dt,
      this.world,
      this.playerPos,
      this.playerRadius,
      this.enemies,
      {
        // Our own 152mm shell landing no longer shakes the camera (it fired on every shot —
        // the biggest source of the constant jolt). A penetrating return hit ON us still shakes
        // via onDamagePlayer; a catastrophic enemy death shakes via the kill path.
        onPlayerExplosion: () => {},
        onDamageEnemy: (enemy, dmg, hitInfo) => this._damageEnemy(enemy, dmg, hitInfo),
        onDamageOutpost: (op, dmg) => this._damageOutpost(op, dmg),
        onDamagePlayer: (hitInfo) => this._damagePlayer(hitInfo),
        onDamageHq: (dmg) => {
          if (!this.world.hqPost || !this.world.hqPost.alive) return;
          this.world.damageHqPost(dmg);
          if (this.battleDirector) {
            this.battleDirector.notifyHqDamaged();
            if (this.battleDirector._hqAlertCooldown <= 0) {
              this.battleDirector._hqAlertCooldown = 6.5;
              this.sfx.playBossWarning();
              this.voice.play('hq_attack');
              this.hud.showRadioDispatch(
                '🚨 普罗霍罗夫卡 HQ 遭炮击！',
                '德军装甲正炮击普罗霍罗夫卡 HQ——按 [F1–F4] + [F7] 派出一支分队驰援 HQ！',
                4.8
              );
            }
          }
        },
        onDamageAlly: (ally, hitInfo) => {
          if (ally.isHistoricAlly && this.battleDirector) {
            this.battleDirector.onAllyDamaged(ally, hitInfo);
          }
        },
        onLightArmorAlly: (ally, hitInfo) => {
          if (ally.isHistoricAlly && this.battleDirector) {
            this.battleDirector.onAllyDamaged(ally, hitInfo);
            return;
          }
          const mult = LIGHT_ALLY_CALIBER_MULT[hitInfo.caliber] ?? 1.0;
          const scaledDmg = Math.max(1, Math.round(hitInfo.damage * mult));
          const destroyed = ally.takeDamage(scaledDmg);
          if (destroyed) {
            this.combat.spawnExplosion(ally.pos, 1.0, false);
            this.hud.spawnCallout('BT-7 护卫损失！', -6, 'glancing');
            if (!this.support.allies.some((a) => a && a.alive)) {
              this.music.fadeOutSupportStinger('bt7');
            }
          }
        },
        onPickup: (pk) => this._applyPickup(pk),
        onPlayerHit: () => this.player.triggerHappyReaction(),
        onAtDitchCollapsed: (dx, dz) => this._onAtDitchCollapsed(dx, dz),
        onMultiKill: (count) => {
          const bonus = this._addScore(count * 150);
          this.hud.spawnCallout(`连环击杀 ×${count}！+${bonus}`, -8);
          this.sfx.playFoxYip('happy');
        },
      },
      allAllies
    );

    // 6b. Update Foxhole HQ Support System (Allied BT-7 Escort AI, Il-2M3 Strafes, Katyusha 20-Rocket Barrages!)
    this.support.update(dt, this.world, this.playerPos, this.playerRadius, this.enemies, this.gameScene.camera, {
      onDamageEnemy: (enemy, dmg, hitInfo) => this._damageEnemy(enemy, dmg, hitInfo),
      onDamageOutpost: (op, dmg) => this._damageOutpost(op, dmg),
      onSupportShake: (intensity, dur) => this.gameScene.addShake(intensity, dur),
      onAtDitchCollapsed: (dx, dz) => this._onAtDitchCollapsed(dx, dz),
    });

    // 6c. Update Historic Battle Director (Prokhorovka Waves, Sectors, Enemy Artillery & Ju-87G Stuka!)
    if (this.battleDirector) {
      const bRes = this.battleDirector.update(dt, {
        playerPos: this.playerPos,
        playerRadius: this.playerRadius,
        enemies: this.enemies,
        callbacks: {
          onDamagePlayer: (hitInfo) => this._damagePlayer(hitInfo),
          onAtDitchCollapsed: (dx, dz) => this._onAtDitchCollapsed(dx, dz),
        },
      });
      if (bRes.radioEvent) {
        this.hud.showRadioDispatch(bRes.radioEvent.sender, bRes.radioEvent.text, bRes.radioEvent.duration);
      }
      if (bRes.status === 'victory') {
        this.telemetry.gameEnd(true);
        this.sfx.updateEngine(0, false);
        this.touch.resetInputs();
        this.sfx.playVictory();
        this.music.playFinalVictory(this.sfx.ctx);
        this.voice.play('victory', { force: true });
        const survivingAllies = this.battleDirector.allies.filter((a) => a.alive).length;
        const showHistoricVictoryPanel = () => {
          this.mode = 'victory';
          this.hud.hideCinematicLetterbox();
          this.hud.renderEndScreen({
            victory: true,
            score: this.score,
            kills: this.totalKills,
            trees: this.world.treesToppledCount,
            best: Math.max(this.bestScore, this.score),
          });
          this.hud.endBadge.textContent = `历史性胜利 · ${this.activeBattleCfg.date}`;
          this.hud.endTitle.textContent = '普罗霍罗夫卡已光复！';
          this.hud.endDesc.textContent = `党卫军第2装甲军的攻势已被粉碎！252.2高地与奥克佳布里斯基国营农场重回苏军之手，${survivingAllies} 支友军分队与害羞狐狸并肩屹立。`;
          this.hud.showScreen('victory');
        };

        const phase3 = this.activeBattleCfg?.phases?.[2];
        const vc = phase3?.victoryCinematic;
        // Clear remaining shattered German defenders on the map in celebratory blasts!
        for (const other of this.enemies) {
          if (other.alive) {
            other.alive = false;
            if (other.root && other.root.parent) other.root.parent.remove(other.root);
            this.combat.spawnExplosion(other.pos, 0.9, false);
          }
        }
        if (vc) {
          // Beat 4: Sweeping hero orbit around the captured Hill 252.2 summit before Victory screen!
          this.mode = 'victory_cinematic';
          this.gameScene.reticleGroup.visible = false;
          this.gameScene.reloadRing.group.visible = false;
          this._playCinematicShot({
            x: vc.x,
            z: vc.z,
            duration: vc.duration || 5.0,
            zoom: vc.zoom || 1.18,
            orbitSpeed: vc.orbitSpeed || 0.62,
            keepOnEnd: true,
            caption: vc.caption || '🏆 胜利！',
            onEnd: showHistoricVictoryPanel,
          });
        } else {
          showHistoricVictoryPanel();
        }
        return;
      }
      if (bRes.status === 'defeat_hq') {
        this.telemetry.gameEnd(false);
        this.mode = 'gameover';
        this.sfx.updateEngine(0, false);
        this.music.fadeOutAndStop(0.8);
        this.touch.resetInputs();
        this.hud.renderEndScreen({
          victory: false,
          canRetryStage: true,
          livesLeft: this.lives,
          stageNumber: 1,
          score: this.score,
          kills: this.totalKills,
          trees: this.world.treesToppledCount,
          best: this.bestScore,
        });
        this.hud.endBadge.textContent = '战略失败 · HQ 被突破';
        this.hud.endTitle.textContent = '普罗霍罗夫卡 HQ 陷落';
        this.hud.endDesc.textContent =
          '德军装甲突破了南侧铁路翼侧，摧毁了普罗霍罗夫卡 HQ。下次务必拦住帝国师的纵队！';
        this.hud.showScreen('gameover');
        return;
      }
    }

    // 7. Update Forest World & Camera (suppression zoom must be set BEFORE updateCamera reads it).
    this.world.update(dt, this.clock);
    this._updateSuppression(dt);
    this.gameScene.updateCamera(this.playerPos, aimDir.x, aimDir.z, dt);

    // 7b. Historic-battle perf: whole-vehicle frustum culling. With 47 enemies + 16 allies (each a
    // ~250-mesh model) on a 300x300 map, the renderer's per-frame scene-graph traversal + per-mesh
    // cull test dominates. Toggling each OFF-frustum vehicle's ROOT .visible lets the renderer skip
    // its entire subtree (projectObject early-returns on an invisible node) — thousands of sub-mesh
    // visits saved. Off-screen units still run their AI/movement; only rendering is skipped. Exact
    // frustum test (padded sphere) so nothing pops while on screen.
    if (this.playMode === 'historic') this._cullOffscreenUnits();

    // 8. Stage Clear Countdown -> Field Garage / Victory
    if (this.stageClearDelay > 0) {
      this.stageClearDelay -= dt;
      if (this.stageClearDelay <= 0) {
        this._openGarageOrVictory();
      }
    }

    // 9. Update HUD & Live Minimap
    const outpostsLeft = this.world.outposts.filter((o) => o.alive).length;
    const activeBossBar = this.battleDirector ? this.battleDirector.getActiveBossForBar() : this.boss;
    const hudSupportState = this.support.getHudState();
    if (this.battleDirector && this.activeBattleCfg?.foxholeHq?.tier1) {
      const t1 = this.activeBattleCfg.foxholeHq.tier1;
      hudSupportState.activeBt7 = this.battleDirector.getActiveEscortCount();
      hudSupportState.maxBt7 = t1.maxActive || 3;
      hudSupportState.canUse.bt7 =
        this.support.points >= (t1.cost || 35) &&
        this.support.cooldowns.bt7 <= 0 &&
        hudSupportState.activeBt7 < hudSupportState.maxBt7;
    }
    this.hud.updateStats({
      stageTitle: this.world.stage.title,
      outpostsLeft,
      // While the counterattack is HELD pending a plaza-garrison clear (item 6), the objective line
      // says "clear the remnants" rather than the default "boss approaching" (which would mislead).
      objectiveOverride: this.battleDirector
        ? this.battleDirector.getCurrentObjectiveText()
        : (this._counterattackPending ? '清剿广场残敌，友军即将反击！' : null),
      hqPost: this.battleDirector ? this.world.hqPost : null,
      hqUnderAttack: this.battleDirector ? this.battleDirector.hqUnderAttack : false,
      commandDeck: this.battleDirector ? this.battleDirector.getCommandDeckState() : null,
      boss: activeBossBar,
      lives: this.lives,
      maxLives: this.maxLives,
      score: this.score,
      combo: this.combo,
      hp: this.hp,
      maxHp: this.maxHp,
      reloadRatio,
      buffs: this.buffs,
      aimMode: this.aimMode,
      foxMood: this.player.foxMood,
    });
    this.hud.updateSupportHUD(hudSupportState, this.touch.active);
    // Friendly defend-phase infantry show as green ally dots on the minimap (item 7).
    const minimapAllies = this.friendlyInfantry.length ? allAllies.concat(this.friendlyInfantry) : allAllies;
    this.hud.drawMinimap(
      this.world,
      this.playerPos,
      this.playerYaw,
      this.playerYaw + this.player.turretYaw,
      this.enemies,
      this.combat.pickups,
      minimapAllies,
      this.support,
      this.battleDirector ? this.battleDirector.enemyStrikes : [],
      this.battleDirector ? this.battleDirector.hqUnderAttack : false
    );

    // 10. Replay telemetry — 5 Hz player sample (recorder dedupes idle frames).
    this.telemetry.sample(dt, this.playerPos.x, this.playerPos.z, this.playerYaw, this.player.turretYaw, this.hp);

    // Item 6: once the plaza is captured, hold the counterattack until the plaza garrison is cleared.
    if (this._counterattackPending && !this.bossSpawned) {
      const op = this._counterattackPending;
      if (this._plazaGarrisonCleared({ x: op.x, z: op.z })) {
        this._counterattackPending = null;
        this._beginCounterattack(op);
      } else {
        this._counterattackHintTimer -= dt;
        if (this._counterattackHintTimer <= 0) {
          this._counterattackHintTimer = 6.5;
          this.hud.showBanner('⚠️ 清剿广场残敌！肃清后友军才会反击', 3600);
        }
      }
    }

    // Scheduled cinematic "beats" (friendly dig-in pop-ins etc.).
    this._updateBeats();

    // Counterattack defend-phase: friendly infantry behaviour + pulsing defend ring (items 3 & 6/7).
    this._updateFriendlyInfantry(dt);
    this._updateAllyMarkers(dt);
    this._updateDefendRing(dt);

    // Overhang transparency: fade buildings occluding the street view (after camera moved).
    this._updateBuildingFades(dt);

    // Occluded-target silhouettes: sync outlines through walls (stock + cine). After entities moved.
    this._updateSilhouettes();

    // Ambient war theater (Cologne combat only): sporadic off-path mortar strikes, distant barrages,
    // drifting haze + ambient war audio. Active from the first alert until the boss is down. Purely
    // atmospheric — zero damage, zero shake, respects the particle/wreck pools. Torn down per stage.
    this._updateAmbientBattle(dt);

    // 11. Cinematic-upgrade demo layer (only ever constructed when `?cine` is present). Runs after
    // updateCamera so its low sunset sun overrides the default sun, and before the frame render so
    // the planar-reflection RT is up to date.
    if (this.cine) this.cine.update(dt);
  }

  // Lazily construct / drive / stop the Cologne ambient battle layer. Cologne = the sole urban
  // (buildings) patrol stage; "combat" = at least one group alerted. Emission stops the instant the
  // boss is down (stageClearDelay armed); disposal happens in _loadStage when the stage changes.
  _updateAmbientBattle(dt) {
    const stage = this.world.stage;
    const isCologneCombat =
      this.playMode !== 'historic' && stage && stage.buildings && stage.buildings.length > 0 &&
      this.alertedGroups && this.alertedGroups.size > 0;
    if (isCologneCombat && !this.ambient) {
      this.ambient = new AmbientBattle(this);
    }
    if (this.ambient) {
      this.ambient.setEmitting(this.stageClearDelay <= 0);
      this.ambient.update(dt);
    }
  }

  _onAtDitchCollapsed(dx, dz) {
    this.gameScene.addShake(0.65, 0.35);
    this.sfx.playExplosion(1.15);
    this.hud.showBanner(
      '💥 AT DITCH WALL COLLAPSED! Muddy rubble ramp opened (0.40× speed) — allies can now cross!',
      3800
    );
  }

  // Cinematic-demo live control (exposed via window.__foxTankGame for video recording). Lazily
  // constructs the upgrade layer so it works even without the `?cine` boot param. `showCard`/
  // `hideCard` drive the on-screen step overlay.
  setCineLevel(n, showCard = false) {
    if (!this.cine) this.cine = new CinematicUpgrades(this);
    const lvl = this.cine.setCineLevel(n);
    if (showCard && lvl > 0) this.cine.showStepCard(lvl);
    else if (!showCard) this.cine.hideStepCard();
    return lvl;
  }
  showCineCard(n) { if (this.cine) this.cine.showStepCard(n); }
  hideCineCard() { if (this.cine) this.cine.hideStepCard(); }

  _loop(now) {
    requestAnimationFrame((t) => this._loop(t));
    const rawDt = Math.max(0.001, (now - this.lastFrame) / 1000);
    const dt = Math.min(0.05, rawDt);
    this.lastFrame = now;
    this.clock += dt;

    if (this.mode === 'playing') {
      this._updatePlaying(dt);
    } else if (this.mode === 'victory_cinematic') {
      // Sweeping orbital victory camera around captured Hill 252.2 before the Victory screen!
      // Uses a wider dt clamp (0.2s) so the 5.0s orbit stays true to wall-clock even on low-FPS GPUs!
      const cinDt = Math.min(0.2, rawDt);
      this.player.update(dt, 0, 0, 0);
      this.world.update(dt, this.clock);
      this.gameScene.reticleGroup.visible = false;
      this.gameScene.reloadRing.group.visible = false;
      this.gameScene.updateCamera(this.playerPos, 0, 1, cinDt);
    } else if (this.mode === 'title') {
      // Atmospheric live 3D showcase orbit around Bashful Fox & KV-2 in the pine forest!
      this.player.turretYaw = Math.sin(this.clock * 0.55) * 0.65;
      this.player.update(dt, 0, 0, 0);
      this.world.update(dt, this.clock);
      this.gameScene.reticleGroup.visible = false;
      this.gameScene.reloadRing.group.visible = false;
      // Gentle bounded sway (±0.55 rad, ~52s period) instead of a full continuous orbit —
      // shows the KV-2 in 3D without the dizzying spin.
      const orbitA = Math.sin(this.clock * 0.12) * 0.55;
      this.gameScene.camera.position.set(
        this.playerPos.x + Math.sin(orbitA) * 14,
        10.5,
        this.playerPos.z + Math.cos(orbitA) * 14
      );
      this.gameScene.camera.lookAt(this.playerPos.x, 2.2, this.playerPos.z);
    }

    if (this.mode === 'playing') {
      this.gameScene.reticleGroup.visible = !this.support.isTargeting();
      this.gameScene.reloadRing.group.visible = true;
    }

    this._updateEdgeMarkers();
    this.gameScene.render();

    // Real-client frame-time sample (the rAF inter-frame delta IS the fps the player sees). Gameplay
    // only — the title/victory idle shouldn't skew the numbers George's next real session reports.
    if (this.mode === 'playing') this.telemetry.frame(rawDt * 1000);
  }

  // Draw bright arrows at the screen edge pointing to the nearest off-screen
  // targets (enemies; or the remaining outposts once all enemies are down), but
  // only when few/none are already visible — so you never get lost hunting the
  // last stragglers. Hidden during busy on-screen fights and outside gameplay.
  _updateEdgeMarkers() {
    const el = this.edgeMarkersEl;
    if (!el) return;
    if (this.mode !== 'playing') {
      if (el.style.display !== 'none') el.style.display = 'none';
      return;
    }
    const cam = this.gameScene.camera;
    const W = this.canvas.clientWidth || window.innerWidth;
    const H = this.canvas.clientHeight || window.innerHeight;
    const cx = W / 2;
    const cy = H / 2;

    // Targets: living enemies; if none remain, point at remaining outposts.
    let targets = this.enemies.filter((e) => e.alive).map((e) => e.pos);
    let isObjective = false;
    if (targets.length === 0) {
      targets = this.world.outposts.filter((o) => o.alive);
      isObjective = true;
    }

    const offs = [];
    let onScreen = 0;
    for (const t of targets) {
      const wx = t.x;
      const wz = t.z;
      this._edgeVec.set(wx, 1.6, wz).project(cam);
      const behind = this._edgeVec.z > 1;
      let sx = (this._edgeVec.x * 0.5 + 0.5) * W;
      let sy = (-this._edgeVec.y * 0.5 + 0.5) * H;
      if (behind) { sx = W - sx; sy = H - sy; }
      const visible = !behind && sx >= 0 && sx <= W && sy >= 0 && sy <= H;
      if (visible) { onScreen++; continue; }
      offs.push({ sx, sy, dist: Math.hypot(wx - this.playerPos.x, wz - this.playerPos.z) });
    }

    // Plenty already on screen, or nothing off screen -> no arrows.
    if (onScreen >= 2 || offs.length === 0) {
      if (el.style.display !== 'none') el.style.display = 'none';
      return;
    }
    el.style.display = 'block';
    offs.sort((a, b) => a.dist - b.dist);
    const show = offs.slice(0, 3);

    while (this.edgeMarkerPool.length < show.length) {
      const d = document.createElement('div');
      d.className = 'edge-marker';
      d.innerHTML = '<span class="edge-arrow">➤</span>';
      el.appendChild(d);
      this.edgeMarkerPool.push(d);
    }
    // Asymmetric insets so arrows sit in the clear play area, not over the
    // top (objective/score) or bottom (gauges) HUD bars.
    const padX = 46;
    const padTop = 104;
    const padBottom = 150;
    for (let i = 0; i < this.edgeMarkerPool.length; i++) {
      const m = this.edgeMarkerPool[i];
      if (i >= show.length) { m.style.display = 'none'; continue; }
      const s = show[i];
      let dx = s.sx - cx;
      let dy = s.sy - cy;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      // Walk from center to the inset screen-edge rectangle along (dx, dy).
      const vLimit = cy - (dy < 0 ? padTop : padBottom);
      const scale = Math.min((cx - padX) / Math.max(Math.abs(dx), 1e-4), vLimit / Math.max(Math.abs(dy), 1e-4));
      m.style.display = 'block';
      m.style.left = `${cx + dx * scale}px`;
      m.style.top = `${cy + dy * scale}px`;
      m.classList.toggle('objective', isObjective);
      // scaleX stretches ➤ into a wide chevron (George: "make the arrows wider"); rotation kept.
      m.firstChild.style.transform = `rotate(${Math.atan2(dy, dx)}rad) scaleX(1.7)`;
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__foxTankGame = new BashfulKV2Game();
});
