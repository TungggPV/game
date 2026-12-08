import Phaser from "phaser";
import { CAMPAIGN_BOSSES, CAMPAIGN_BOSS_DIFFICULTIES, CAMPAIGN_BOSS_ORDER, parseCampaignBossDifficulty, type CampaignBossDifficulty, type CampaignBossId } from "../config/campaignBosses";
import { ARENA_WIDTH, DEPTH, FONT, GAME_HEIGHT, GAME_WIDTH, GROUND_Y, type GameMode } from "../config/constants";
import { STAGES, type EnemyType, type StageDef, type Upgrade } from "../config/content";
import { ENEMY_CORE } from "../config/enemyArt";
import { bossCraftingMaterial } from "../config/equipmentLoot";
import { EXPEDITION_FINISH_BONUS, EXPEDITION_LENGTH } from "../config/expedition";
import { ECHO_DIFFICULTIES, ECHO_STAGE, parseEchoDifficulty, type EchoDifficulty } from "../config/echo";
import { FORGE_STAGE } from "../config/forge";
import { MEDALS, operationById, parseOperationDifficulty, type OperationDifficulty, type OperationId } from "../config/operations";
import { RIFT_ACCENT, RIFT_CONTRACTS, RIFT_STAGE, RIFT_WAVES, type RiftContract } from "../config/rift";
import { ALL_ARMOR_CORES, CORE_RANK_LABEL, heroCores, supportsCore, type ArmorCore, type CoreDraftOptions, type CoreLoadoutEntry, type CoreRank } from "../systems/armorCores";
import { getHeroSkinDisplay, heroById, type ArmorSkinId, type SkillDef } from "../config/heroes";
import type { Actor, Hit } from "../entities/Actor";
import type { Enemy } from "../entities/Enemy";
import { Hero } from "../entities/Hero";
import { EnvironmentProp, type PropType } from "../entities/EnvironmentProp";
import type { AerialFinisher } from "../systems/aerialFinishers";
import { FINISHER_CINEMATICS, FinisherShot } from "../systems/finisherCinematics";
import { STAGE_BLEED } from "../systems/stageArt";
import { BossCameraMotion, dangerFrame, focusSafeLane, trackFrame } from "../systems/BossCameraMotion";
import { EventCallbacks } from "../systems/callbacks";
import { CombatSystem } from "../systems/combat";
import { CampaignCircuit } from "../systems/CampaignCircuit";
import { BotControls, consumeTouch, type Controls, isMobileUi, PlayerControls, setSceneFlag } from "../systems/controls";
import { FieldSystem } from "../systems/fields";
import { Fx, type Palette } from "../systems/Fx";
import { ForgeRun } from "../systems/ForgeRun";
import { EchoRun } from "../systems/EchoRun";
import { EchoStageArt } from "../systems/EchoStageArt";
import { HazardSystem } from "../systems/hazards";
import { expDecay, FramePacer } from "../systems/motionSynth";
import { PickupSystem } from "../systems/pickups";
import { claimCampaignBossReward, getEchoRecord, loadProgress, playableHeroId, recordCampaignBossClear, recordFieldRun, saveDailyRecord, saveEchoRecord, saveEndlessScore, saveExpeditionRecord, saveForgeRecord, saveProgress, saveRiftRecord, unlockEntry, type OperationTrophy } from "../systems/progress";
import { ProjectileSystem, type ProjectileSpec } from "../systems/projectiles";
import { CombatPostFXPipeline, installCombatPostFX, registerVfxShaders } from "../systems/shaders";
import { sfx } from "../systems/sfx";
import { loadSettings } from "../systems/settings";
import { StageBackdrop } from "../systems/StageBackdrop";
import { RiftArena } from "../systems/RiftArena";
import { Resonance } from "../systems/Resonance";
import { OperationRun } from "../systems/OperationRun";
import { ExpeditionRun } from "../systems/ExpeditionRun";
import { voice } from "../systems/voice";
import { music } from "../systems/music";
import { SpawnDirector } from "../systems/spawnDirector";
import { getDailyDateString } from "../config/daily";
import { TouchTargetLock } from "../ui/TouchTargetLock";
import { coreShatterStyle, playCoreShatter, type CoreImpactPoint } from "../systems/bossCoreImpact";

export type GameData = {
  mode: GameMode;
  heroes: string[];
  botDifficulty?: "easy" | "normal" | "hard";
  handicaps?: [number, number];
  sameHeroAllowed?: boolean;
  trialSkin?: ArmorSkinId;
  operationId?: OperationId;
  operationDifficulty?: OperationDifficulty;
  operationStarter?: string;
  expeditionStarter?: string;
  campaignBossTrial?: CampaignBossId;
  campaignBossDifficulty?: CampaignBossDifficulty;
  echoBossTrial?: boolean;
  echoDifficulty?: EchoDifficulty;
};
export type Phase = "intro" | "fight" | "advance" | "stageClear" | "upgrade" | "route" | "extract" | "pkIntro" | "pkFight" | "roundEnd" | "over";
export type ResultData = { win: boolean; title: string; detail: string; score: number; best: number; mode: GameMode; trophy?: OperationTrophy };
type CoreDraftSource = "stage" | "wave" | "timeRift" | "expedition";

export class GameScene extends Phaser.Scene {
  mode: GameMode = "solo";
  heroIds: string[] = [];
  heroes: Hero[] = [];
  enemies: Enemy[] = [];
  fx!: Fx;
  dt = 0;
  phase: Phase = "intro";
  stageIndex = 0;
  waveIndex = 0;
  score = 0;
  pkTimer = 99;
  pkRound = 1;
  pkWins = [0, 0];
  boss?: Enemy;
  campaignBossTrial?: CampaignBossId;
  campaignBossDifficulty: CampaignBossDifficulty = "normal";
  private campaignBossDefeated = false;
  echoBossTrial = false;
  echoDifficulty: EchoDifficulty = "normal";
  timeScale = 1;
  perfectDodges = 0;
  bossInterrupts = 0;
  private timeScaleTimer = 0;
  private finisherShot?: FinisherShot;
  private finisherSlow?: { rate: number; remaining: number };
  private coreImpactSlow?: { rate: number; remaining: number };
  pendingCoins = 0;
  gameStartTime = 0;
  bossStartTime = 0;
  arenaMin = 0;
  arenaMax = ARENA_WIDTH;
  readonly groundY = GROUND_Y;
  botDifficulty?: "easy" | "normal" | "hard";
  handicaps?: [number, number];
  activeModifier: "none" | "fast" | "lava" | "no_heal" | "double_shot" = "none";
  framePacer = new FramePacer();
  viewportAspect = 1;
  private touchTargetLock?: TouchTargetLock;

  get lockedTarget() { return this.touchTargetLock?.target; }

  // Subsystems
  combatSys!: CombatSystem;
  circuit!: CampaignCircuit;
  resonance!: Resonance;
  spawnDirector!: SpawnDirector;
  projectileSys!: ProjectileSystem;
  fieldSys!: FieldSystem;
  hazardSys!: HazardSystem;
  pickupSys!: PickupSystem;
  callbacks!: EventCallbacks;

  private geyserTimer = 4;
  private voidPullTimer = 11;
  private stormTimer = 9;
  private timeRift?: {
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    timeLeft: number;
    container: Phaser.GameObjects.Container;
    bar: Phaser.GameObjects.Rectangle;
    timerText: Phaser.GameObjects.Text;
  };
  private props: EnvironmentProp[] = [];
  private backdrop?: StageBackdrop;
  private riftArena?: RiftArena;
  operation?: OperationRun;
  operationId?: OperationId;
  operationStarter?: string;
  expedition?: ExpeditionRun;
  forge?: ForgeRun;
  echo?: EchoRun;
  private echoArt?: EchoStageArt;
  expeditionStarter?: string;
  private operationDifficulty: OperationDifficulty = "normal";
  private defeatedEnemies = 0;
  riftPacts: RiftContract[] = [];
  private reflectionSprites: Phaser.GameObjects.Image[] = [];
  private dynamicLights: Phaser.GameObjects.Image[] = [];
  private pauseRequested = false;
  private camLookAhead = 0;
  private camAdvance = 0;
  private readonly bossCameraMotion = new BossCameraMotion();
  private bossPeekRestY?: number;
  private bossFollowZoom?: number;
  private bossDangerZoom?: number;
  private stageTransitioning = false;
  private coreDraft?: CoreDraftOptions & { source: CoreDraftSource };
  private nextStageCore?: CoreLoadoutEntry;
  private routePending = false;
  private trialSkin?: ArmorSkinId;
  postFx?: CombatPostFXPipeline;

  constructor(key = "game") {
    super(key);
  }

  get combo() { return this.combatSys?.combo ?? 0; }
  set combo(v: number) { if (this.combatSys) this.combatSys.combo = v; }
  get hitstop() { return this.combatSys?.hitstop ?? 0; }
  set hitstop(v: number) { if (this.combatSys) this.combatSys.hitstop = v; }
  get stage(): StageDef {
    if (this.mode === "rift") return RIFT_STAGE;
    if (this.mode === "forge") return FORGE_STAGE;
    if (this.mode === "echo") return ECHO_STAGE;
    return STAGES[this.mode === "pk" ? 0 : this.stageIndex];
  }
  get campaignBossProfile() {
    if ((this.mode !== "solo" && this.mode !== "coop") || this.waveIndex !== this.stage.waves.length - 1) return;
    return CAMPAIGN_BOSSES[CAMPAIGN_BOSS_ORDER[this.stageIndex]];
  }
  get worldWidth() {
    if (this.mode === "endless") return Math.max(ARENA_WIDTH * 4, this.arenaMin + ARENA_WIDTH * 3);
    if (this.mode === "bossrush") return ARENA_WIDTH * 3;
    if (this.mode === "pk" || this.mode === "training" || this.mode === "rift" || this.mode === "operation" || this.mode === "expedition" || this.mode === "forge" || this.mode === "echo") return ARENA_WIDTH;
    return ARENA_WIDTH * this.stage.waves.length;
  }

  init(data?: Partial<GameData> & { heroId?: string }) {
    this.mode = data?.mode ?? "solo";
    this.heroIds = (data?.heroes?.length ? data.heroes : [data?.heroId]).map(playableHeroId);
    this.botDifficulty = data?.botDifficulty;
    this.handicaps = data?.handicaps;
    this.activeModifier = "none";
    this.heroes = [];
    this.enemies = [];
    const operation = this.mode === "operation" ? operationById(data?.operationId) : undefined;
    this.operationId = operation?.id;
    this.operationStarter = data?.operationStarter;
    this.expeditionStarter = data?.expeditionStarter;
    this.operationDifficulty = parseOperationDifficulty(data?.operationDifficulty);
    this.campaignBossTrial = this.mode === "solo" ? data?.campaignBossTrial : undefined;
    this.campaignBossDifficulty = this.campaignBossTrial ? parseCampaignBossDifficulty(data?.campaignBossDifficulty) : "normal";
    this.campaignBossDefeated = false;
    this.echoBossTrial = this.mode === "echo" && data?.echoBossTrial === true;
    this.echoDifficulty = parseEchoDifficulty(data?.echoDifficulty);
    this.trialSkin = this.mode === "training" || this.mode === "echo" || this.campaignBossTrial ? data?.trialSkin : undefined;
    this.stageIndex = this.campaignBossTrial ? CAMPAIGN_BOSS_ORDER.indexOf(this.campaignBossTrial) : operation?.stageIndex ?? 0;
    this.defeatedEnemies = 0;
    this.waveIndex = 0;
    this.score = 0;
    this.pkRound = 1;
    this.pkWins = [0, 0];
    this.boss = undefined;
    this.timeScale = 1;
    this.timeScaleTimer = 0;
    this.finisherShot = undefined;
    this.finisherSlow = undefined;
    this.coreImpactSlow = undefined;
    this.pauseRequested = false;
    this.perfectDodges = 0;
    this.bossInterrupts = 0;
    this.pendingCoins = 0;
    this.gameStartTime = Date.now();
    this.bossStartTime = 0;
    this.camLookAhead = 0;
    this.camAdvance = 0;
    this.bossPeekRestY = undefined;
    this.bossFollowZoom = undefined;
    this.bossDangerZoom = undefined;
    this.bossCameraMotion.setTarget(undefined);
    this.stageTransitioning = false;
    this.coreDraft = undefined;
    this.nextStageCore = undefined;
    this.routePending = false;
    this.riftPacts = [];
    this.timeRift = undefined;
    this.geyserTimer = 4;
    this.voidPullTimer = 11;
    this.stormTimer = 9;
    this.framePacer = new FramePacer(isMobileUi() ? 0.82 : 1);
  }

  create() {
    setSceneFlag(this.mode === "training" ? "training" : "game");
    this.cameras.main.setScroll(0, isMobileUi() ? 10 : 0);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.fitBattleCamera, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off(Phaser.Scale.Events.RESIZE, this.fitBattleCamera, this));
    registerVfxShaders(this);
    // Preserve the cheaper world-space flashes and trails when the phone fills its wide viewport.
    this.postFx = isMobileUi() ? undefined : installCombatPostFX(this);
    this.fx = new Fx(this, () => this.followZoom, () => this.viewportAspect);
    this.resonance = new Resonance(this);
    this.combatSys = new CombatSystem(this);
    this.circuit = new CampaignCircuit(this);
    this.spawnDirector = new SpawnDirector(this);
    this.projectileSys = new ProjectileSystem(this);
    this.fieldSys = new FieldSystem(this);
    this.hazardSys = new HazardSystem(this);
    this.pickupSys = new PickupSystem(this);
    this.callbacks = new EventCallbacks(this);
    this.touchTargetLock = isMobileUi() && this.mode !== "pk" ? new TouchTargetLock(this, () => !!this.finisherShot) : undefined;

    if (this.mode === "pk" || this.mode === "training") this.buildWorld();

    const count = this.mode === "coop" || this.mode === "pk" ? 2 : 1;
    for (let i = 0; i < count; i += 1) {
      const def = heroById(this.heroIds[i] ?? this.heroIds[0]);
      const x = this.mode === "pk" ? (i === 0 ? 300 : GAME_WIDTH - 300) : 220 + i * 110;
      let ctrl: Controls;
      if (this.mode === "pk" && i === 1 && this.botDifficulty) {
        ctrl = new BotControls(() => this.heroes[1], () => this.heroes[0], this.botDifficulty);
      } else {
        ctrl = new PlayerControls(this, i as 0 | 1);
      }
      const handicap = this.handicaps ? this.handicaps[i] : 1;
      const hpOverride = this.mode === "pk" ? Math.round(360 * handicap) : undefined;
      const hero = new Hero(this, x, def, i as 0 | 1, ctrl, hpOverride, this.trialSkin);
      if (this.mode === "pk") hero.energy = 20;
      if (this.campaignBossTrial) hero.energy = 100;
      this.heroes.push(hero);
    }

    const K = Phaser.Input.Keyboard.KeyCodes;
    if (this.mode !== "training") {
      for (const code of [K.P, K.ESC]) {
        this.input.keyboard?.addKey(code).on("down", () => { this.pauseRequested = true; });
      }
    }
    const musicMode = this.mode === "training" ? "menu" : this.mode === "bossrush" ? "boss" : "stage";
    music.start(musicMode, this.mode === "echo" ? "echo" : this.stage.id);

    // Launch Cyberpunk HUD (Step 4)
    this.scene.launch("ui", { targetScene: this.scene.key });
    this.scene.bringToTop("ui");

    this.events.once("shutdown", () => {
      this.touchTargetLock = undefined;
      music.stop();
      this.scene.stop("ui");
      this.expedition?.destroy();
      this.expedition = undefined;
      this.circuit.destroy();
      this.resonance.destroy();
      this.combatSys.flow.destroy();
      this.combatSys.weakPoints.destroy();
      this.clearWorldFX();
    });
    if (this.mode === "pk") this.startPkRound();
    else if (this.mode === "rift") this.startRift();
    else if (this.mode === "echo") this.startEcho();
    else if (this.mode === "operation") this.startOperation();
    else if (this.mode === "expedition") this.startExpedition();
    else if (this.mode !== "training") this.startStage();
    if (this.scene.key === "game") this.cameras.main.fadeIn(220, 2, 7, 13);
  }

  private clearWorldFX() {
    this.echo?.destroy();
    this.echo = undefined;
    this.echoArt?.destroy();
    this.echoArt = undefined;
    this.forge?.destroy();
    this.forge = undefined;
    this.props.forEach((p) => p.destroy());
    this.props = [];
    this.riftArena?.destroy();
    this.riftArena = undefined;
    this.operation?.destroy();
    this.operation = undefined;
    this.backdrop?.destroy();
    this.backdrop = undefined;
    this.reflectionSprites.forEach((sprite) => sprite.destroy());
    this.reflectionSprites = [];
    this.dynamicLights.forEach((light) => light.destroy());
    this.dynamicLights = [];
  }

  private phaseTimer = 0;

  buildWorld() {
    const stage = this.stage;
    this.clearWorldFX();
    this.circuit.clear();
    this.combatSys.flow.clear();
    this.resonance.clear();
    const theme = this.mode === "training" ? "dojo" : this.mode === "rift" ? "rift" : this.mode === "forge" ? "forge"
      : this.mode === "echo" ? "echo" : stage.id;
    const customVista = this.expedition?.sector.id === "crown" && this.textures.exists("frontier_vista");
    const vista = customVista ? "frontier_vista"
      : this.mode === "rift" && !this.textures.exists(stage.background) ? "bg_void_vista" : stage.background;
    this.backdrop = new StageBackdrop(this, theme, vista);
    if (this.mode === "forge") this.forge = new ForgeRun(this);
    if (this.mode === "echo") {
      this.echo = new EchoRun(this);
      this.echoArt = new EchoStageArt(this);
    }
    this.fitBattleCamera();
    this.cameras.main.setBackgroundColor(stage.floor);
    this.buildFloorLighting();

    if (this.mode === "forge") {
      this.props.push(new EnvironmentProp(this, 382, "crate_energy"));
      this.props.push(new EnvironmentProp(this, 592, "barrel"));
      this.props.push(new EnvironmentProp(this, 786, "crate_health"));
    } else if (this.mode === "operation" || this.mode === "expedition") {
      this.props.push(new EnvironmentProp(this, 590, "crate_health"));
      this.props.push(new EnvironmentProp(this, 1020, "crate_energy"));
    } else if (this.mode !== "training" && this.mode !== "rift" && this.mode !== "echo") {
      const propPatterns: Array<{ offset: number; type: PropType }> = [
        { offset: 420, type: "crate_energy" },
        { offset: 780, type: "barrel" },
        { offset: 920, type: "pylon" },
        { offset: 1140, type: "crate_gold" },
        { offset: 1680, type: "crate_health" },
        { offset: 2040, type: "chest" },
        { offset: 2200, type: "pylon" },
        { offset: 2420, type: "crate_energy" },
        { offset: 2920, type: "barrel" },
        { offset: 3260, type: "chest" },
      ];
      for (const p of propPatterns) {
        if (p.offset < this.worldWidth - 100) {
          this.props.push(new EnvironmentProp(this, p.offset, p.type));
        }
      }
    }
  }

  private get restingZoom() {
    if (this.mode === "coop") return isMobileUi() ? 0.96 : 0.9;
    return isMobileUi() ? 1.17 : 1;
  }

  private get trackingZoom() { return this.bossFollowZoom ?? this.restingZoom; }
  private get followZoom() { return Math.min(this.trackingZoom, this.bossDangerZoom ?? Infinity); }
  private get minimumDangerZoom() { return Math.min(1, this.restingZoom); }

  private minimumFollowZoom(widthAtUnitZoom: number) {
    // Keep the battlefield covered and limit how small both characters become.
    return Math.min(this.restingZoom, Math.max(1, this.restingZoom * 0.86, widthAtUnitZoom / this.worldWidth));
  }

  protected fitBattleCamera() {
    const cam = this.cameras.main;
    this.bossCameraMotion.resetPan();
    const bounds = this.scale.canvasBounds;
    this.viewportAspect = bounds.height > 0 && bounds.width > 0 ? bounds.width * GAME_HEIGHT / (bounds.height * cam.width) : 1;
    if (!this.finisherShot) this.fx.applyCameraZoom();
    const widthAtUnitZoom = cam.width * this.viewportAspect;
    const minZoom = this.touchTargetLock ? this.minimumDangerZoom : this.restingZoom;
    const visibleWidth = widthAtUnitZoom / minZoom;
    const margin = Math.max(0, (visibleWidth - this.worldWidth) / 2);
    const shotMargin = this.finisherShot && isMobileUi() ? STAGE_BLEED * 0.65 : 0;
    cam.setBounds(-margin - shotMargin, 0, this.worldWidth + (margin + shotMargin) * 2, GAME_HEIGHT);
    if (this.mode === "rift" && !this.finisherShot) cam.scrollX = (this.worldWidth - cam.width) / 2;
    this.backdrop?.resize(cam.width, this.viewportAspect);
  }

  private buildFloorLighting() {
    for (let i = 0; i < 10; i++) {
      this.reflectionSprites.push(
        this.add.image(0, GROUND_Y + 4, "glow").setDepth(DEPTH.floor + 1).setVisible(false),
      );
    }
    for (let i = 0; i < 14; i++) {
      this.dynamicLights.push(
        this.add.image(0, GROUND_Y + 2, "glow")
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(DEPTH.floor + 2)
          .setVisible(false),
      );
    }
  }

  arenaBounds(): [number, number] {
    if (this.phase === "advance") {
      const nextEnd = this.arenaMin + ARENA_WIDTH * 2;
      return [this.arenaMin, this.mode === "endless" ? nextEnd : Math.min(this.worldWidth, nextEnd)];
    }
    return [this.arenaMin, this.arenaMax];
  }
  resumeFromPause() {
    this.pauseRequested = false;
    this.input.keyboard?.resetKeys();
  }
  setTimeScaleTimer(t: number) { this.timeScaleTimer = t; }

  beginFinisherShot(hero: Hero, id: AerialFinisher["id"], aim: { x: number; y: number }, dir: number, beat: Phaser.Time.TimerEvent, target?: Actor) {
    if (!loadSettings().shake) return;
    this.touchTargetLock?.endPeek();
    this.finisherShot?.restore();
    this.fx.setFinisherCameraActive(true);
    const coop = this.mode === "coop";
    this.finisherShot = new FinisherShot(this.cameras.main, hero, id, aim, dir, this.restingZoom, coop ? 0.65 : 1,
      () => this.viewportAspect, beat, isMobileUi(), target, this.followZoom);
    this.fitBattleCamera();
  }

  finishFinisherShot(hero: Hero, id: AerialFinisher["id"], aim: { x: number; y: number }, connected: boolean) {
    const shot = this.finisherShot;
    if (shot?.hero === hero && shot.id === id) shot.release(aim, connected);
    if (!connected) return;
    const { slow } = FINISHER_CINEMATICS[id];
    this.finisherSlow = {
      rate: Math.min(this.finisherSlow?.rate ?? 1, slow.rate),
      remaining: Math.max(this.finisherSlow?.remaining ?? 0, slow.duration),
    };
  }

  // Delegate helpers
  startStage() { this.spawnDirector.startStage(); }
  startWave() {
    if (this.anyHeroAlive()) this.pickupSys.collectFieldLoot();
    this.riftArena?.startWave(this.waveIndex);
    this.spawnDirector.startWave();
    this.echo?.startWave(this.waveIndex);
    this.circuit.begin();
    if (!this.circuit.live && !this.expedition && !this.echo && this.mode !== "operation" && ((this.stageIndex >= 1 && this.waveIndex === 1) || (this.mode === "endless" && (this.waveIndex + 1) % 4 === 0))) {
      this.time.delayedCall(5000, () => this.spawnTimeRift());
    }
  }

  private startRift() {
    this.buildWorld();
    this.riftArena = new RiftArena(this);
    this.heroes[0].x = 356;
    this.heroes[0].energy = 55;
    this.lockHeroes(true);
    this.setPhase("intro", 1.15);
  }

  private startEcho() {
    this.buildWorld();
    const hero = this.heroes[0];
    if (this.echoBossTrial) this.waveIndex = ECHO_STAGE.waves.length - 1;
    hero.x = this.echoBossTrial ? 555 : 410;
    hero.energy = this.echoBossTrial ? 100 : 76;
    this.lockHeroes(true);
    this.setPhase("intro", 1.38);
  }

  private startOperation() {
    this.arenaMin = 0;
    this.arenaMax = ARENA_WIDTH;
    this.buildWorld();
    const definition = operationById(this.operationId);
    this.operation = new OperationRun(this, definition, this.operationDifficulty);
    const hero = this.heroes[0];
    hero.x = 190;
    hero.gainEnergy(20);
    const starters = heroCores(hero.def.id);
    const starter = starters.find((core) => core.id === this.operationStarter) ?? starters[0];
    this.operationStarter = starter?.id;
    if (starter) hero.coreEffects.equip(starter);
    this.lockHeroes(true);
    this.setPhase("intro", 1.3);
    this.events.emit("banner", definition.location, definition.name, definition.color);
  }

  private startExpedition() {
    const run = this.expedition = new ExpeditionRun(this);
    const hero = this.heroes[0];
    const starters = heroCores(hero.def.id);
    const starter = starters.find((core) => core.id === this.expeditionStarter) ?? starters[0];
    this.expeditionStarter = starter?.id;
    if (starter) hero.coreEffects.equip(starter);
    hero.gainEnergy(16);
    this.enterExpeditionSector(run);
  }

  private enterExpeditionSector(run: ExpeditionRun) {
    this.stageIndex = run.sector.stageIndex;
    this.waveIndex = run.cleared;
    this.arenaMin = 0;
    this.arenaMax = ARENA_WIDTH;
    this.cameras.main.setScroll(0, isMobileUi() ? 10 : 0);
    this.buildWorld();
    const hero = this.heroes[0];
    hero.x = 192;
    hero.y = this.groundY;
    hero.vx = hero.vy = 0;
    hero.facing = 1;
    this.lockHeroes(true);
    this.setPhase("intro", 1.45);
    music.start("stage", this.stage.id);
    this.events.emit("banner", `CHẶNG ${run.cleared + 1}/${EXPEDITION_LENGTH}`, run.sector.name, run.sector.color);
    if (this.nextStageCore) {
      this.revealCore(this.nextStageCore);
      this.nextStageCore = undefined;
    }
  }

  chooseExpeditionRoute(id: string) {
    const run = this.expedition;
    if (!run || this.phase !== "route" || !this.anyHeroAlive()) return false;
    if (id === "withdraw") {
      if (!run.canWithdraw) return false;
      run.withdrew = true;
      this.finish(true);
      return true;
    }
    if (!run.choose(id)) return false;
    this.spawnDirector.clear();
    this.pickupSys.collectFieldLoot();
    this.pickupSys.clear();
    this.enemies.forEach((enemy) => enemy.destroy());
    this.enemies = [];
    this.boss = undefined;
    this.enterExpeditionSector(run);
    this.cameras.main.fadeIn(310, 2, 7, 13);
    return true;
  }

  private completeExpeditionSector(run: ExpeditionRun) {
    if (!this.anyHeroAlive()) { this.finish(false); return; }
    if (!run.clearSector()) return;
    this.projectileSys.clear();
    this.hazardSys.clear();
    this.fieldSys.clear();
    this.score += run.cleared * 650;
    this.pendingCoins += run.sector.coins;
    const hero = this.heroes[0];
    if (run.sector.heal) hero.heal(Math.round(hero.maxHp * run.sector.heal));
    if (run.sector.energy) hero.gainEnergy(run.sector.energy);
    if (run.completed) this.finish(true);
    else this.offerArmorCores("expedition");
  }

  private openExpeditionRoute() {
    this.setPhase("route", 0);
    this.routePending = true;
    this.lockHeroes(true);
  }

  chooseRiftContract(id: string) {
    if (this.mode !== "rift" || this.phase !== "upgrade") return false;
    const contract = RIFT_CONTRACTS[this.waveIndex]?.find((entry) => entry.id === id);
    if (!contract || !this.anyHeroAlive()) return false;
    for (const hero of this.heroes) {
      contract.apply(hero);
      hero.applyMods();
    }
    this.riftPacts.push(contract);
    this.advanceRift();
    return true;
  }

  private advanceRift() {
    this.waveIndex += 1;
    this.lockHeroes(true);
    this.setPhase("intro", 1.35);
    if (this.waveIndex === 3) music.start("stage", this.stage.id);
  }

  spawnTimeRift() {
    if (this.timeRift || this.phase !== "fight" || this.campaignBossProfile) return;
    const rx = (this.arenaMin + this.arenaMax) / 2;
    const ry = GROUND_Y - 140;
    const container = this.add.container(rx, ry).setDepth(DEPTH.enemy + 1);

    const aura = this.add.circle(0, 0, 45, 0xb06cff, 0.35).setStrokeStyle(3, 0xffbb00, 0.9);
    const crystal = this.add.polygon(0, 0, [
      { x: 0, y: -36 },
      { x: 26, y: 0 },
      { x: 0, y: 36 },
      { x: -26, y: 0 },
    ], 0x18e6ff, 0.9).setStrokeStyle(2, 0xffffff, 0.9);

    const title = this.add.text(0, -56, "CỔNG THỜI GIAN", {
      fontFamily: FONT,
      fontSize: "14px",
      fontStyle: "900",
      color: "#ffe45c",
      stroke: "#000",
      strokeThickness: 3,
    }).setOrigin(0.5);

    const barBg = this.add.rectangle(0, 48, 84, 8, 0x000000, 0.7).setStrokeStyle(1, 0xffffff, 0.5);
    const bar = this.add.rectangle(-40, 48, 80, 6, 0xb06cff, 0.95).setOrigin(0, 0.5);
    const timerText = this.add.text(0, 64, "15s", {
      fontFamily: FONT,
      fontSize: "13px",
      fontStyle: "bold",
      color: "#9ff8ff",
      stroke: "#000",
      strokeThickness: 2,
    }).setOrigin(0.5);

    container.add([aura, crystal, title, barBg, bar, timerText]);

    this.tweens.add({
      targets: [crystal, aura],
      scaleX: 1.15,
      scaleY: 1.15,
      duration: 500,
      yoyo: true,
      repeat: -1,
    });

    this.timeRift = {
      x: rx,
      y: ry,
      hp: 450,
      maxHp: 450,
      timeLeft: 15,
      container,
      bar,
      timerText,
    };

    sfx.warn();
    this.events.emit("banner", "CỔNG THỜI GIAN", "Phá hủy trong 15s để nhận Lõi Giáp!", 0xb06cff);
  }
  spawnEnemy(type: EnemyType, side?: "left" | "right") { return this.spawnDirector.spawnEnemy(type, side); }
  aliveEnemies() { return this.spawnDirector.aliveEnemies(); }
  targetsFor(actor: Actor) { return this.combatSys.targetsFor(actor); }
  paletteFor(actor: Actor | undefined): Palette { return this.combatSys.paletteFor(actor); }
  dealDamage(attacker: Actor | undefined, target: Actor, hit: Hit) { return this.combatSys.dealDamage(attacker, target, hit); }
  meleeHit(attacker: Actor, rect: Phaser.Geom.Rectangle, hit: Hit, onContact?: (target: Actor) => void) {
    return this.combatSys.meleeHit(attacker, rect, hit, onContact);
  }
  areaHit(attacker: Actor, cx: number, cy: number, radius: number, hit: Hit, everywhere = false) { return this.combatSys.areaHit(attacker, cx, cy, radius, hit, everywhere); }
  enemyAttack(enemy: Enemy, rect: Phaser.Geom.Rectangle, hit: Hit) { this.combatSys.enemyAttack(enemy, rect, hit); }
  spawnProjectile(spec: ProjectileSpec) { this.projectileSys.spawnProjectile(spec); }
  explode(attacker: Actor, x: number, y: number, radius: number, hit: Hit) { this.projectileSys.explode(attacker, x, y, radius, hit); }
  spawnField(spec: Parameters<FieldSystem["spawnField"]>[0]) { this.fieldSys.spawnField(spec); }
  spawnShockwave(owner: Enemy, x: number, dir: number, speed: number, damage: number) { this.hazardSys.spawnShockwave(owner, x, dir, speed, damage); }
  spawnBeam(owner: Enemy, x0: number, x1: number, y: number, height: number, damage: number) { this.hazardSys.spawnBeam(owner, x0, x1, y, height, damage); }
  spawnMeteor(owner: Hero, x: number, radius: number, hit: Hit) { this.hazardSys.spawnMeteor(owner, x, radius, hit); }
  dropLoot(enemy: Enemy) { this.pickupSys.dropLoot(enemy); }

  exitCircuitWave() {
    if (this.phase !== "fight" || !this.circuit.exitReady || this.campaignBossProfile) return false;
    if (!this.spawnDirector.spawnQueue.length && this.aliveEnemies().length === 0) return false;
    this.spawnDirector.clear();
    this.enemies.forEach((enemy) => enemy.destroy());
    this.enemies = [];
    this.events.emit("banner", "RÚT QUA LỐI TẮT", "Đi tiếp để vào đấu trường kế", 0x72f3df);
    this.onWaveCleared();
    return true;
  }

  onWaveCleared() {
    if (this.circuit.live) {
      this.projectileSys.clear();
      this.hazardSys.clear();
      this.fieldSys.clear();
    }
    this.circuit.clear();
    if (this.echo) {
      this.echo.onWaveCleared();
      return;
    }
    if (this.forge) {
      this.forge.onWaveCleared();
      return;
    }
    if (this.expedition) {
      this.completeExpeditionSector(this.expedition);
      return;
    }
    if (this.operation) {
      if (!this.anyHeroAlive()) { this.finish(false); return; }
      this.score += 400 * (this.waveIndex + 1);
      if (this.waveIndex + 1 < this.operation.definition.waves.length) {
        this.waveIndex += 1;
        this.projectileSys.clear();
        this.hazardSys.clear();
        this.fieldSys.clear();
        this.offerArmorCores("wave");
      } else {
        this.projectileSys.clear();
        this.hazardSys.clear();
        this.fieldSys.clear();
        this.setPhase("extract", 0);
        this.events.emit("toast", "Đã dọn hết quân địch");
        sfx.confirm();
      }
      return;
    }
    if (this.mode === "rift") {
      this.riftArena?.stopWave();
      if (!this.anyHeroAlive()) { this.finish(false); return; }
      this.score += 450 * (this.waveIndex + 1);
      this.projectileSys.clear();
      this.hazardSys.clear();
      this.fieldSys.clear();
      this.setPhase("stageClear", this.waveIndex === RIFT_WAVES.length - 1 ? 1.75 : 0.85);
      return;
    }

    if (this.mode === "endless") {
      const nextWave = this.waveIndex + 1;
      this.score += 500 + nextWave * 150;
      if (nextWave % 3 === 0) {
        this.waveIndex = nextWave;
        this.offerArmorCores("wave");
      } else {
        this.setPhase("advance", 0);
        this.events.emit("go", true);
        sfx.confirm();
      }
      return;
    }

    if (this.mode === "bossrush") {
      if (!this.anyHeroAlive()) { this.finish(false); return; }
      for (const h of this.heroes) {
        if (!h.dead) h.heal(Math.round(h.maxHp * 0.3));
      }
      if (this.waveIndex >= 2) {
        this.showLootVictory();
      } else {
        this.setPhase("advance", 0);
        this.events.emit("go", true);
        sfx.confirm();
      }
      return;
    }

    const waves = this.stage.waves;
    if (this.waveIndex >= waves.length - 1) {
      if (this.campaignBossProfile && !this.anyHeroAlive()) { this.finish(false); return; }
      this.setPhase("stageClear", 2.2);
      this.lockHeroes(true);
      sfx.win();
      this.events.emit("banner", "QUA MÀN", `Hoàn thành ${this.stage.name}`, this.stage.accent);
    } else {
      this.setPhase("advance", 0);
      this.events.emit("go", true);
      sfx.confirm();
    }
  }

  private afterStageClear() {
    if (this.campaignBossTrial) { this.finish(this.anyHeroAlive()); return; }
    if (this.mode === "bossrush" || this.mode === "echo") {
      this.finish(this.anyHeroAlive());
      return;
    }
    if (this.mode === "rift") {
      this.afterRiftWave();
      return;
    }
    if (this.stageIndex >= STAGES.length - 1) { this.finish(true); return; }
    this.offerArmorCores("stage");
  }

  showLootVictory() {
    this.setPhase("stageClear", 1.35);
    this.lockHeroes(true);
  }

  private afterRiftWave() {
    if (!this.anyHeroAlive()) { this.finish(false); return; }
    if (this.waveIndex === RIFT_WAVES.length - 1) { this.finish(true); return; }
    const hero = this.heroes[0];
    hero.gainEnergy(18);
    const choices = RIFT_CONTRACTS[this.waveIndex];
    if (choices) {
      this.setPhase("upgrade", 0);
      this.lockHeroes(true);
      this.events.emit("riftContract", choices);
    } else {
      hero.heal(Math.round(hero.maxHp * 0.18));
      this.events.emit("toast", "Giáp hồi 18% máu sau đợt");
      this.advanceRift();
    }
    sfx.confirm();
  }

  private offerArmorCores(source: CoreDraftSource) {
    if (this.coreDraft || this.phase === "over") return;
    const equipped = new Map<ArmorCore, CoreRank>();
    for (const hero of this.heroes) {
      for (const { core, rank } of hero.coreEffects.loadout) {
        const previous = equipped.get(core);
        if (previous === undefined || rank < previous) equipped.set(core, rank);
      }
    }
    const upgrades = [...equipped].flatMap(([core, rank]) => rank < 3 ? [{ core, rank }] : []);
    const pool = Phaser.Utils.Array.Shuffle(ALL_ARMOR_CORES.filter((core) => !equipped.has(core)
      && this.heroes.some((hero) => supportsCore(core, hero.def.id))));
    const choices: ArmorCore[] = [];
    const personal = pool.find((core) => core.signature);
    if (personal) choices.push(personal);
    for (const core of pool) {
      if (choices.length === 3) break;
      if (choices.every((choice) => choice.tags[0] !== core.tags[0])) choices.push(core);
    }
    for (const core of pool) {
      if (choices.length === 3) break;
      if (!choices.includes(core)) choices.push(core);
    }
    if (choices.length === 0 && upgrades.length === 0) {
      if (source === "wave") this.startWave();
      if (source === "stage") this.transitionToNextStage();
      if (source === "expedition") this.openExpeditionRoute();
      return;
    }
    if (source !== "timeRift") {
      this.setPhase("upgrade", 0);
      this.lockHeroes(true);
    }
    this.coreDraft = { choices, upgrades, source };
    this.events.emit("coreUpgrade", this.coreDraft);
  }

  chooseArmorCore(core: ArmorCore) {
    return this.takeArmorCore(core, false);
  }

  upgradeArmorCore(core: ArmorCore) {
    return this.takeArmorCore(core, true);
  }

  private takeArmorCore(core: ArmorCore, upgrade: boolean) {
    const draft = this.coreDraft;
    if (!draft || this.phase === "over") return false;
    const available = upgrade ? draft.upgrades.some((entry) => entry.core === core) : draft.choices.includes(core);
    if (!available) return false;
    let rank: CoreRank | undefined;
    for (const hero of this.heroes) {
      const effects = hero.coreEffects;
      const changed = upgrade ? effects.upgrade(core) : effects.equip(core);
      if (changed) rank = effects.rank(core.id);
    }
    if (rank === undefined) return false;
    this.coreDraft = undefined;
    sfx.coreInstall(rank);
    const entry = { core, rank };
    if (draft.source === "stage" || draft.source === "expedition") {
      this.nextStageCore = entry;
      if (draft.source === "expedition") this.openExpeditionRoute();
      else this.transitionToNextStage();
    } else {
      if (draft.source === "wave") this.startWave();
      this.revealCore(entry);
    }
    return true;
  }

  private revealCore({ core, rank }: CoreLoadoutEntry) {
    for (const hero of this.heroes) {
      if (hero.coreEffects.rank(core.id) === rank) hero.coreEffects.showInstall(core, rank);
    }
    this.events.emit("toast", `${rank === 1 ? "Đã lắp" : "Lên cấp " + CORE_RANK_LABEL[rank]} · ${core.name}`);
  }

  chooseUpgrade(upgrade: Upgrade) {
    this.heroes.forEach((h) => { upgrade.apply(h.mods); h.applyMods(); });
    if (this.phase !== "upgrade") return;
    if (this.mode === "endless") this.startWave();
    else this.transitionToNextStage();
  }

  transitionToNextStage() {
    if (this.stageTransitioning) return;
    this.stageTransitioning = true;
    this.lockHeroes(true);
    const cam = this.cameras.main;
    cam.fadeOut(180, 2, 7, 13);
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.projectileSys.clear();
      this.fieldSys.clear();
      this.hazardSys.clear();
      this.pickupSys.collectFieldLoot();
      this.pickupSys.clear();
      this.enemies.forEach((e) => e.destroy());
      this.enemies = [];
      this.boss = undefined;
      if (this.timeRift) {
        this.timeRift.container.destroy();
        this.timeRift = undefined;
      }
      this.stageIndex += 1;
      this.camLookAhead = 0;
      this.camAdvance = 0;
      this.bossPeekRestY = undefined;
      this.bossFollowZoom = undefined;
      this.bossDangerZoom = undefined;
      this.bossCameraMotion.setTarget(undefined);
      music.start(this.mode === "bossrush" ? "boss" : "stage", this.stage.id);
      this.startStage();
      if (this.nextStageCore) {
        this.revealCore(this.nextStageCore);
        this.nextStageCore = undefined;
      }
      this.stageTransitioning = false;
      cam.fadeIn(260, 2, 7, 13);
    });
  }

  finish(win: boolean) {
    if (this.phase === "over") return;
    this.setPhase("over", 0);
    if (win) this.pickupSys.collectFieldLoot();
    this.circuit.clear();
    this.combatSys.flow.clear();
    this.resonance.clear();
    this.riftArena?.stopWave();
    this.lockHeroes(true);
    const solo = this.mode !== "pk";
    if (solo) this.score += win ? 3000 : 0;
    if (this.mode === "rift" && win) this.pendingCoins += 20;
    const operation = this.operation;
    const expedition = this.expedition;
    const forge = this.forge;
    const echo = this.echo;
    echo?.stop();
    forge?.stop();
    expedition?.stopWarning();
    if (win && expedition?.completed) this.pendingCoins += EXPEDITION_FINISH_BONUS;
    if (operation && win) this.pendingCoins += operation.reward.coins + MEDALS[operation.medal].bonus;
    let trophy: OperationTrophy | undefined;
    if (win && this.campaignBossTrial && this.campaignBossDefeated) {
      trophy = claimCampaignBossReward(this.campaignBossTrial, this.campaignBossDifficulty);
    }
    if (!this.campaignBossTrial && !this.echoBossTrial && this.mode !== "pk" && this.mode !== "training") {
      trophy = recordFieldRun({
        enemies: this.defeatedEnemies,
        dodges: this.perfectDodges,
        riftClears: this.mode === "rift" && win ? 1 : 0,
        extracts: operation && win ? 1 : 0,
      }, win ? this.pendingCoins : 0, operation && win ? {
        id: operation.definition.id, time: operation.elapsed, medal: operation.medal, difficulty: operation.difficulty,
      } : undefined);
    }
    const prog = loadProgress();
    if (prog.coins >= 1000 && unlockEntry("achievements", "coin_hoarder")) this.events.emit("toast", "Thành tựu: Triệu Phú Giáp (1000 Xu)!");
    if (win && !this.campaignBossTrial && this.mode !== "rift" && !operation && !expedition && !forge && !echo) {
      if (this.stageIndex === 0) unlockEntry("achievements", "stage1_clear");
      if (this.stageIndex === 1) unlockEntry("achievements", "stage2_clear");
      if (this.stageIndex === 4) unlockEntry("achievements", "archon_zero_slayer");
      if (this.heroes.every((h) => !h.dead && h.hp > 0) && unlockEntry("achievements", "no_death")) this.events.emit("toast", "Thành tựu: Không Gục Ngã!");
    }
    if (echo) {
      if (!this.echoBossTrial) saveEchoRecord(echo.cleared, this.score, win, this.echoDifficulty);
    } else if (forge) {
      if (win && forge.banked) saveForgeRecord(forge.cleared, this.score, forge.final);
    } else if (expedition) {
      saveExpeditionRecord(this.heroIds[0], expedition.cleared, this.score, win && expedition.completed, expedition.withdrew);
      if (win && expedition.completed) unlockEntry("achievements", "frontier_guardian");
    } else if (this.mode === "endless") {
      const heroId = this.heroes[0]?.def.id ?? "nova_blade";
      const dateStr = new Date().toLocaleDateString("vi-VN");
      saveEndlessScore({
        score: this.score,
        wave: this.waveIndex + 1,
        hero: heroId,
        date: dateStr,
      });
    } else if (this.mode === "daily") {
      saveDailyRecord(getDailyDateString(), this.score);
    } else if (this.mode === "rift") {
      saveRiftRecord(this.score, this.waveIndex + 1, win);
      if (win) unlockEntry("achievements", "rift_sealed");
    }
    const dodgeText = this.perfectDodges > 0 ? ` · Né hoàn hảo ×${this.perfectDodges}` : "";
    const coinText = win && this.pendingCoins > 0 ? ` · +${this.pendingCoins} xu` : "";
    let detailText = win ? `Thành phố đã an toàn. Giáp Hào Quang bất bại!${dodgeText}${coinText}` : `Ngã xuống ở ${this.stage.name} — đợt ${this.waveIndex + 1}${dodgeText}`;
    if (this.campaignBossTrial) {
      const bossName = CAMPAIGN_BOSSES[this.campaignBossTrial].enemy.name;
      const level = CAMPAIGN_BOSS_DIFFICULTIES[this.campaignBossDifficulty].name;
      detailText = `${bossName} · ${level}${win && !trophy ? " · Đã nhận thưởng lần đầu" : ""}`;
    } else if (echo) {
      const rules = ECHO_DIFFICULTIES[this.echoDifficulty];
      detailText = this.echoBossTrial ? (win ? "Đã hạ Người Gác Ga" : "Bị Người Gác Ga chặn lại")
        : win ? `${rules.badge}${coinText}` : `Dừng ở lượt ${this.waveIndex + 1}/${ECHO_STAGE.waves.length}`;
    } else if (forge) {
      detailText = win ? `Chốt sau ${forge.cleared}/${FORGE_STAGE.waves.length} đợt${coinText}` : `Gục ở đợt ${this.waveIndex + 1} · Mất số xu đang giữ`;
    } else if (expedition) {
      detailText = `Đã vượt ${expedition.cleared}/${EXPEDITION_LENGTH} chặng${coinText}`;
    } else if (operation) {
      detailText = win
        ? `${operation.definition.name} · Huy chương ${MEDALS[operation.medal].name} · ${operation.elapsed}s${coinText}`
        : `${operation.definition.name} · ${operation.remaining === 0 ? "Hết giờ rút lui" : "Phi công đã gục"}`;
    } else if (this.mode === "endless") {
      detailText = `Trụ được đến đợt ${this.waveIndex + 1}${dodgeText} · Điểm số: ${this.score}`;
    } else if (this.mode === "bossrush") {
      detailText = win ? `Đã hạ gục toàn bộ 3 Trùm!${dodgeText}` : `Ngã xuống ở Trùm ${this.waveIndex + 1}${dodgeText}`;
    } else if (this.mode === "rift") {
      const wave = this.waveIndex + 1;
      detailText = win ? `Khe Nứt đã được phong ấn${coinText}` : `Trụ đến đợt ${wave} / ${RIFT_WAVES.length} của Khe Nứt${dodgeText}`;
    }
    this.events.emit("result", {
      win,
      title: win ? (echo ? "GA ĐÃ MỞ LẠI" : forge ? forge.final ? "ĐÃ TẮT LÒ" : "ĐÃ CHỐT XU" : expedition ? expedition.withdrew ? "ĐÃ CHỐT CHUYẾN" : "CHINH PHỤC BIÊN GIỚI" : operation ? "RÚT LUI THÀNH CÔNG" : this.mode === "rift" ? "ĐÃ PHONG ẤN" : "CHIẾN THẮNG") : "THẤT BẠI",
      detail: detailText,
      score: this.score,
      best: Math.max(this.score, echo ? getEchoRecord(prog, this.echoDifficulty).score : prog.bestScore),
      mode: this.mode,
      trophy,
    } satisfies ResultData);
    if (solo && !this.campaignBossTrial && !operation && !expedition && !forge && !echo && this.score > prog.bestScore) saveProgress({ bestScore: this.score });
    if (win) {
      sfx.win();
      voice.playAnnouncer("victory");
    } else {
      sfx.lose();
      voice.playAnnouncer("defeat");
    }
  }

  private startPkRound() {
    this.arenaMin = 0;
    this.arenaMax = ARENA_WIDTH;
    this.pkTimer = 99;
    this.heroes.forEach((h, i) => {
      h.x = i === 0 ? 300 : GAME_WIDTH - 300;
      h.y = GROUND_Y;
      h.vx = h.vy = 0;
      h.facing = i === 0 ? 1 : -1;
      h.status = {};
      if (h.dead) h.revive(1);
      h.hp = h.maxHp;
      h.energy = 20;
      Object.keys(h.cooldowns).forEach((k) => (h.cooldowns[k as keyof typeof h.cooldowns] = 0));
      h.cooldowns.ultimate = 15;
    });
    this.lockHeroes(true);
    this.setPhase("pkIntro", 2);
    this.events.emit("banner", `HIỆP ${this.pkRound}`, "SẴN SÀNG...", 0xffd93a);
  }

  private endPkRound(winner: number | null) {
    this.setPhase("roundEnd", 2.4);
    this.lockHeroes(true);
    if (winner !== null) this.pkWins[winner] += 1;
    const label = winner === null ? "HÒA" : `P${winner + 1} THẮNG HIỆP`;
    this.events.emit("banner", label, `P1 ${this.pkWins[0]} — ${this.pkWins[1]} P2`, winner === null ? 0xffffff : this.heroes[winner].def.color);
    sfx.confirm();
  }

  private afterPkRound() {
    const [a, b] = this.pkWins;
    if (a >= 2 || b >= 2 || this.pkRound >= 3) {
      this.setPhase("over", 0);
      const title = a === b ? "HÒA" : a > b ? "P1 CHIẾN THẮNG" : "P2 CHIẾN THẮNG";
      this.events.emit("result", { win: a !== b, title, detail: `Tỉ số ${a} — ${b}`, score: 0, best: 0, mode: "pk" } satisfies ResultData);
      sfx.win();
      return;
    }
    this.pkRound += 1;
    this.startPkRound();
  }

  update(_time: number, deltaMs: number) {
    this.framePacer.record(deltaMs);
    const frame = Math.min(deltaMs / 1000, 0.05);
    const baseRate = this.timeScaleTimer > 0 ? this.timeScale : 1;
    let real = frame * baseRate;
    if (this.timeScaleTimer > 0) {
      this.timeScaleTimer -= frame;
      if (this.timeScaleTimer <= 0) this.timeScale = 1;
    }
    this.postFx?.step(real, this.framePacer.particleBudgetScale === 1);
    const touchPause = consumeTouch("pause");
    if (this.pauseRequested || touchPause) {
      this.pauseRequested = false;
      if (this.phase !== "over" && this.phase !== "upgrade" && this.phase !== "route") this.events.emit("pause");
      return;
    }
    const peekCamera = this.bossPeekRestY !== undefined || !!this.touchTargetLock?.isPeeking;
    this.heroes.forEach((hero, index) => {
      const movementPressed = hero.readInput();
      if (index === 0 && this.touchTargetLock && (movementPressed || hero.controls.axisX() !== 0)) this.touchTargetLock.endPeek();
    });
    if (this.hitstop > 0) {
      const freeze = Math.min(this.hitstop, real);
      this.hitstop -= freeze;
      for (const e of this.enemies) e.applyHitstopShake(freeze);
      for (const h of this.heroes) h.applyHitstopShake(freeze);
      real -= freeze;
      if (real <= 0.0001) {
        if (this.finisherShot || peekCamera) this.updateCamera(frame, false);
        return;
      }
    }
    let impactRate = 1;
    if (this.finisherSlow) {
      const slow = this.finisherSlow;
      const fade = Phaser.Math.Clamp(slow.remaining / 0.11, 0, 1);
      impactRate = Phaser.Math.Linear(1, slow.rate, fade * fade);
      slow.remaining -= frame;
      if (slow.remaining <= 0) this.finisherSlow = undefined;
    }
    if (this.coreImpactSlow) {
      const slow = this.coreImpactSlow;
      const fade = Phaser.Math.Clamp(slow.remaining / 0.09, 0, 1);
      const rate = Phaser.Math.Linear(1, slow.rate, fade * fade);
      impactRate = Math.min(impactRate, rate / baseRate);
      slow.remaining -= frame;
      if (slow.remaining <= 0) this.coreImpactSlow = undefined;
    }
    real *= impactRate;
    this.dt = real;

    this.updatePhase(real);
    this.combatSys.update(real);
    this.riftArena?.update(real);
    this.heroes.forEach((h) => h.update(real));
    this.enemies.forEach((e) => e.update(real));
    this.enemies = this.enemies.filter((e) => {
      if (e.removable) e.destroy();
      return !e.removable;
    });

    this.projectileSys.update(real);
    this.fieldSys.update(real);
    this.hazardSys.update(real);
    this.pickupSys.update(real);
    this.echo?.update(real);
    this.circuit.update(real);
    this.spawnDirector.update(real);
    this.operation?.update(real);
    this.expedition?.update(real);
    this.forge?.update(real);
    this.combatSys.flow.draw();
    this.combatSys.weakPoints.draw();
    this.resonance.update(real);

    this.updateCamera(this.finisherShot || peekCamera ? frame : real);
    const camera = this.cameras.main;
    this.backdrop?.update(camera.clampX(camera.scrollX), this.time.now / 1000, this.phase === "advance");
    this.echoArt?.update(real, this.echo);
    this.updateFloorLighting();

    const curRank = this.combatSys.getStyleRank().rank;
    if (this.boss && !this.boss.dead) {
      music.setMode("boss");
      music.setIntensity(3);
    } else if (curRank === "S" || curRank === "SS" || curRank === "SSS") {
      music.setIntensity(3);
    } else if (curRank === "B" || curRank === "A" || this.combo >= 15 || this.heroes.some((h) => !h.dead && h.overdriveTimer > 0)) {
      music.setIntensity(2);
    } else if (this.enemies.some((e) => !e.dead)) {
      music.setIntensity(1);
    } else {
      music.setIntensity(0);
    }

    // Geyser in Lava Fortress (Stage 3) or Endless Lava Modifier
    const bossArena = this.campaignBossProfile;
    if (!bossArena && !this.operation && !this.expedition && (this.stageIndex === 2 || this.activeModifier === "lava") && this.phase === "fight") {
      this.geyserTimer -= real;
      if (this.geyserTimer <= 0) {
        this.geyserTimer = 4;
        const gx = Phaser.Math.Between(this.arenaMin + 120, this.arenaMax - 120);
        this.fx.ring(gx, GROUND_Y - 4, 0xff5511, 100, 1000, 0.35);
        this.time.delayedCall(1000, () => {
          if (this.campaignBossProfile) return;
          this.fx.lavaGeyser(gx);
          for (const h of this.heroes) {
            if (!h.dead && Math.abs(h.x - gx) < 80) {
              this.dealDamage(undefined, h, { damage: 20, dir: 1, launch: 500, color: 0xff5511 });
            }
          }
        });
      }
    }

    // Dynamic Event: Time Rift
    if (this.timeRift) {
      this.timeRift.timeLeft -= real;
      this.timeRift.timerText.setText(`${Math.max(0, Math.ceil(this.timeRift.timeLeft))}s`);
      for (const h of this.heroes) {
        if (!h.dead && (h.state === "attack" || h.state === "cast") && Math.hypot(h.x - this.timeRift.x, (h.y - 70) - this.timeRift.y) < 70) {
          this.timeRift.hp -= h.mods.damage * 65 * real;
          this.fx.clashSpark(this.timeRift.x + (Math.random() - 0.5) * 40, this.timeRift.y + (Math.random() - 0.5) * 40);
          this.timeRift.bar.width = Math.max(0, (this.timeRift.hp / this.timeRift.maxHp) * 80);
        }
      }

      if (this.timeRift.hp <= 0) {
        this.fx.dualImpactFlash(0xb06cff, 0x18e6ff, 350);
        this.fx.shockRing(this.timeRift.x, this.timeRift.y, 400, 0xb06cff);
        sfx.win();
        this.score += 5000;
        this.heroes.forEach((h) => h.gainEnergy(50));
        unlockEntry("achievements", "time_rift_crusher");
        this.events.emit("toast", "ĐÃ PHÁ VỠ CỔNG THỜI GIAN! (+5000 ĐIỂM)");
        
        this.offerArmorCores("timeRift");

        this.timeRift.container.destroy();
        this.timeRift = undefined;
      } else if (this.timeRift.timeLeft <= 0) {
        this.fx.ring(this.timeRift.x, this.timeRift.y, 0xb06cff, 60, 300);
        this.timeRift.container.destroy();
        this.timeRift = undefined;
        this.events.emit("toast", "Cổng Thời Gian đã khép lại!");
      }
    }

    // Gravitational Vortex in Stage 5 (Lõi Hư Không)
    if (!bossArena && !this.expedition && this.stageIndex === 4 && this.phase === "fight") {
      this.voidPullTimer -= real;
      if (this.voidPullTimer <= 0) {
        this.voidPullTimer = 11;
        const cx = (this.arenaMin + this.arenaMax) / 2;
        this.fx.shockRing(cx, GROUND_Y - 140, 500, 0xd946ef);
        this.events.emit("toast", "Lực hút Hố Đen đang kéo mọi vật chất!");
        sfx.warn();
        
        this.time.addEvent({
          delay: 50,
          repeat: 70,
          callback: () => {
            if (this.campaignBossProfile) return;
            for (const h of this.heroes) {
              if (!h.dead) {
                const dir = Math.sign(cx - h.x) || 1;
                h.x += dir * 2.8;
              }
            }
          },
        });
      }
    }

    // Elemental Storm Hazard in Stage 4 & 5
    if (!bossArena && !this.operation && !this.expedition && (this.stageIndex === 3 || this.stageIndex === 4) && this.phase === "fight") {
      this.stormTimer -= real;
      if (this.stormTimer <= 0) {
        this.stormTimer = 8 + Math.random() * 4;
        const hero = this.heroes[0];
        const hx = hero ? hero.x : (this.arenaMin + this.arenaMax) / 2;
        const strikeX = Phaser.Math.Clamp(hx + (Math.random() - 0.5) * 300, this.arenaMin + 60, this.arenaMax - 60);
        const col = this.stageIndex === 4 ? 0xd946ef : 0xaa44ff;
        this.fx.ring(strikeX, GROUND_Y - 4, col, 80, 1100, 0.4);
        this.time.delayedCall(1100, () => {
          if (this.campaignBossProfile) return;
          this.fx.flashCore(strikeX, GROUND_Y - 40, 1.6, 200);
          this.fx.pillar(strikeX, col, 1.2, 1.4, 250);
          sfx.boom();
          for (const h of this.heroes) {
            if (!h.dead && Math.abs(h.x - strikeX) < 55) {
              this.dealDamage(undefined, h, { damage: 24, dir: 1, launch: 420, color: col });
            }
          }
        });
      }
    }

    // Environment Props
    for (const p of this.props) {
      if (p.dead) continue;
      for (const h of this.heroes) {
        if (!h.dead && Math.abs(h.x - p.x) < 55 && (h.state === "attack" || h.state === "cast")) {
          p.takeHit(h);
        }
      }
    }
    this.props = this.props.filter((p) => !p.dead);
  }

  private updatePhase(dt: number) {
    this.phaseTimer -= dt;
    switch (this.phase) {
      case "intro": if (this.phaseTimer <= 0) this.startWave(); break;
      case "route":
        if (this.routePending) {
          this.routePending = false;
          this.events.emit("expeditionRoute");
        }
        break;
      case "advance": {
        const nextMin = this.arenaMin + ARENA_WIDTH;
        const alive = this.heroes.filter((h) => !h.dead);
        if (alive.length && alive.every((h) => h.x > nextMin + 260)) {
          this.arenaMin = nextMin;
          this.arenaMax = nextMin + ARENA_WIDTH;
          if (this.mode === "endless") {
            this.fitBattleCamera();
          }
          this.waveIndex += 1;
          this.events.emit("go", false);
          this.startWave();
        }
        break;
      }
      case "stageClear": if (this.phaseTimer <= 0) this.afterStageClear(); break;
      case "pkIntro":
        if (this.phaseTimer <= 0) {
          this.setPhase("pkFight", 0);
          this.lockHeroes(false);
          this.events.emit("banner", "CHIẾN!", "", 0xff4e3a);
          sfx.confirm();
          voice.playAnnouncer("fight");
        }
        break;
      case "pkFight": {
        this.pkTimer -= dt;
        const [a, b] = this.heroes;
        if (a.dead || b.dead) this.endPkRound(a.dead && b.dead ? null : a.dead ? 1 : 0);
        else if (this.pkTimer <= 0) this.endPkRound(a.hp === b.hp ? null : a.hp > b.hp ? 0 : 1);
        break;
      }
      case "roundEnd": if (this.phaseTimer <= 0) this.afterPkRound(); break;
    }
  }

  private updateCamera(dt: number, adaptZoom = true) {
    const shot = this.finisherShot;
    if (!shot && this.mode === "rift" && !isMobileUi()) return;
    const cam = this.cameras.main;
    const alive = this.heroes.filter((h) => !h.dead);
    const avgVx = alive.length > 0 ? alive.reduce((s, h) => s + h.vx, 0) / alive.length : 0;
    const desiredLead = Phaser.Math.Clamp(avgVx * 0.22, -102, 102);
    const advancing = this.phase === "advance";
    this.camLookAhead = expDecay(this.camLookAhead, desiredLead, 5.4, dt);
    this.camAdvance = expDecay(this.camAdvance, advancing ? 1 : 0, 6, dt);

    const avg = alive.length > 0 ? alive.reduce((s, h) => s + h.x, 0) / alive.length : this.arenaMin + ARENA_WIDTH * 0.5;
    const boss = shot ? undefined : this.touchTargetLock?.trackedBoss;
    if (!shot) this.bossCameraMotion.setTarget(boss);
    let left = avg;
    let right = avg;
    if (boss) {
      left = boss.cx - boss.bodyW / 2;
      right = boss.cx + boss.bodyW / 2;
      for (const hero of alive) {
        left = Math.min(left, hero.cx - hero.bodyW / 2);
        right = Math.max(right, hero.cx + hero.bodyW / 2);
      }
    }
    const span = right - left;
    const widthAtUnitZoom = cam.width * this.viewportAspect;
    const previousZoom = this.followZoom;
    if (!shot && adaptZoom && (boss || this.bossFollowZoom !== undefined)) {
      const resting = this.restingZoom;
      const minimum = this.minimumFollowZoom(widthAtUnitZoom);
      const previous = this.trackingZoom;
      const next = boss
        ? this.bossCameraMotion.zoom(previous, Phaser.Math.Clamp(widthAtUnitZoom * 0.80 / span, minimum, resting), minimum, resting, dt)
        : expDecay(previous, resting, 4.3, dt);
      this.bossFollowZoom = Math.abs(next - resting) < 0.0005 ? undefined : next;
    }

    const danger = boss?.cameraDanger;
    const player = this.heroes[0];
    const heroLeft = player ? player.cx - player.bodyW / 2 : avg;
    const heroRight = player ? player.cx + player.bodyW / 2 : avg;
    const warning = danger && dangerFrame(danger, { left: heroLeft, right: heroRight }, { left, right }, widthAtUnitZoom / this.minimumDangerZoom - 48);
    // Hold the wider lens between beats, including when a later warning covers a shorter lane.
    const warningZoom = warning ? Math.max(this.minimumDangerZoom, Math.min(this.bossDangerZoom ?? Infinity,
      this.trackingZoom * 0.94, widthAtUnitZoom / (warning.right - warning.left + 96))) : this.trackingZoom;
    if (!shot && adaptZoom && (warning || this.bossDangerZoom !== undefined)) {
      const current = this.bossDangerZoom ?? previousZoom;
      const next = expDecay(current, warningZoom, warning ? 9 : 4.5, dt);
      this.bossDangerZoom = !warning && Math.abs(next - warningZoom) < 0.0005 ? undefined : next;
    }
    if (!shot && this.followZoom !== previousZoom) this.fx.applyCameraZoom();

    // Impact pulses change the rendered zoom briefly without changing the tracking frame.
    const halfView = widthAtUnitZoom / (2 * this.followZoom);
    const end = advancing ? Math.min(this.worldWidth, this.arenaMax + ARENA_WIDTH) : this.arenaMax;
    const midpoint = (this.arenaMin + end) / 2;
    const minCenter = Math.min(midpoint, this.arenaMin + halfView);
    const maxCenter = Math.max(midpoint, end - halfView);
    const maxBossLead = Math.min(118, halfView * 0.22);
    const bossLead = boss ? Phaser.Math.Clamp((boss.cx - avg) * 0.20, -maxBossLead, maxBossLead) : 0;
    const desiredCenter = avg + halfView * (0.04 + this.camAdvance * 0.30) + this.camLookAhead + bossLead;
    const peek = shot ? undefined : this.touchTargetLock?.peekBoss;
    const safePeek = shot ? undefined : this.touchTargetLock?.peekSafeLane;
    const isPeeking = !!(peek || safePeek);
    const peekRoom = halfView * 0.60;
    let center = peek ? Phaser.Math.Clamp(desiredCenter, peek.cx - peekRoom, peek.cx + peekRoom) : desiredCenter;
    if (boss) center = trackFrame(center, left, right, halfView, minCenter, maxCenter);
    if (safePeek) center = focusSafeLane(center, safePeek, { left: heroLeft, right: heroRight }, halfView);
    else if (warning && !peek) {
      const warningHalf = Math.max(halfView, widthAtUnitZoom / (2 * warningZoom));
      center = trackFrame(center, warning.left, warning.right, warningHalf, minCenter, maxCenter);
      center = Phaser.Math.Clamp(center, heroRight - halfView + 26, heroLeft + halfView - 26);
    }
    const target = Phaser.Math.Clamp(center, minCenter, maxCenter) - cam.width / 2;
    if (!shot) {
      const chase = peek ? 5.5 : 7.6;
      cam.scrollX = boss
        ? this.bossCameraMotion.pan(cam.scrollX, target, 2 * halfView, isPeeking, dt)
        : expDecay(cam.scrollX, target, chase, dt);
      if (isPeeking) this.bossPeekRestY ??= cam.scrollY;
      if (this.bossPeekRestY !== undefined) {
        const halfHeight = cam.height / 2;
        const restCenterY = this.bossPeekRestY + halfHeight;
        const peekRoomY = halfHeight / this.followZoom * 0.70;
        const centerY = peek ? Phaser.Math.Clamp(restCenterY, peek.cy - peekRoomY, peek.cy + peekRoomY) : restCenterY;
        const scrollY = cam.clampY(centerY - halfHeight);
        cam.scrollY = expDecay(cam.scrollY, scrollY, chase, dt);
        if (!isPeeking && Math.abs(cam.scrollY - scrollY) < 0.2 && Math.abs(cam.scrollX - target) < 0.6) {
          cam.scrollY = scrollY;
          this.bossPeekRestY = undefined;
        }
      }
      return;
    }
    if (this.mode !== "rift" || isMobileUi()) shot.followX = expDecay(shot.followX, target, 7.6, dt);
    if (shot.step(dt)) {
      shot.restore();
      this.finisherShot = undefined;
      this.fx.setFinisherCameraActive(false);
      this.fitBattleCamera();
    }
  }

  // Callbacks
  onHeroHurt(hero: Hero, dealt: number) {
    this.callbacks.onHeroHurt(hero, dealt);
  }
  onHeroDown(hero: Hero) { this.callbacks.onHeroDown(hero); }
  onEnemyKilled(enemy: Enemy, hit: Hit) {
    if (this.phase === "fight" && this.campaignBossTrial && enemy === this.boss) {
      this.campaignBossDefeated = true;
    } else if (this.phase === "fight" && this.campaignBossProfile && enemy === this.boss) {
      const survivors = this.heroes.filter((hero) => !hero.dead).map((hero) => hero.def.id);
      if (survivors.length) {
        const unlocked = recordCampaignBossClear(this.stageIndex, survivors);
        if (unlocked.length) this.events.emit("toast", `Đã mở khóa ${unlocked.map((id) => heroById(id).name).join(", ")}`);
      }
    }
    if (this.phase === "fight" && this.mode !== "training" && !this.campaignBossTrial && !this.echoBossTrial
      && (!this.boss?.dead || this.boss === enemy)) {
      const boss = enemy.isBoss || enemy.def.type === "aegis_prime";
      const nightmare = this.operation?.difficulty === "nightmare" || (this.mode === "echo" && this.echoDifficulty === "nightmare");
      const source = boss ? (nightmare ? "nightmare" : "boss") : enemy.isElite ? "elite" : "enemy";
      const material = boss ? bossCraftingMaterial(this.mode, this.stage.id, enemy.def.type, this.operationId) : undefined;
      this.pickupSys.dropEquipment(enemy, source, material);
    }
    if (this.phase !== "over") {
      this.defeatedEnemies += 1;
      this.operation?.recordKill(enemy);
    }
    this.callbacks.onEnemyKilled(enemy, hit);
  }
  onBossEnrage(boss: Enemy) { this.callbacks.onBossEnrage(boss); }
  onPerfectDodge(hero: Hero, attacker?: Enemy) { this.callbacks.onPerfectDodge(hero, attacker); }

  onPerfectLaneDodge(hero: Hero, boss: Enemy) {
    this.combatSys.armLaneCounter(hero, boss);
    const before = hero.energy;
    hero.gainEnergy(8);
    const gain = Math.round((hero.energy - before) * 10) / 10;
    this.fx.ring(hero.cx, this.groundY - 8, 0xa4ffcc, 96, 420, 0.52);
    if (this.touchTargetLock && hero === this.heroes[0]) {
      this.touchTargetLock.showPerfectDodge(gain);
    } else {
      const label = gain > 0 ? `NÉ HOÀN HẢO · +${gain} NL` : "NÉ HOÀN HẢO";
      this.fx.label(hero.cx, hero.y - hero.bodyH - 38, label, "#a4ffcc");
    }
    sfx.pickup("energy");
  }

  onLaneCounterHit(hero: Hero, boss: Enemy, interrupted: boolean) {
    const { light, main } = hero.activePal;
    this.fx.shockRing(boss.cx, boss.cy, 244, light, 370);
    this.fx.shards(boss.cx, boss.cy, hero.activePal, 13, 430);
    this.fx.lightning(hero.cx, hero.cy, boss.cx, boss.cy, main, 1.15, 2, 180);
    this.fx.shake(0.009, 165);
    sfx.break();
    if (hero === this.heroes[0]) this.touchTargetLock?.showLaneCounterBreak(interrupted);
  }

  onWeakPointHit(hero: Hero, boss: Enemy, impact: CoreImpactPoint) {
    const style = coreShatterStyle(hero.def.element);
    this.coreImpactSlow = playCoreShatter(this, hero, impact, style);
    this.fx.label(impact.x, impact.y - boss.bodyH / 2 - 55, "VỠ LÕI", "#b7ffde");
    sfx.bossCoreImpact(style, impact.dir);
    if (hero === this.heroes[0]) this.touchTargetLock?.showWeakPointHit();
  }

  ultimateIntro(hero: Hero, skill: SkillDef, linked = false, finisher?: AerialFinisher) {
    const pal = hero.activePal;
    const signature = getHeroSkinDisplay(hero.def, hero.skinId).signature;
    sfx.ultimateCharge(hero.def.element);
    music.triggerUltimateDrop(950);
    voice.playUltimate(hero.def.id);
    this.hitstop = Math.max(this.hitstop, linked ? 0.058 : 0.18);
    this.fx.tintScreen(pal.dark, signature ? 0.29 : 0.43, 1050);
    this.fx.rimGlow(pal.main, 950, signature ? 0.2 : 0.31);
    this.fx.zoomPunch(signature ? 0.056 : 0.085, 420);
    if (!signature) {
      this.fx.speedLines(pal.main, 780, 18);
      this.fx.ring(hero.x, GROUND_Y - 4, pal.main, 260, 620, 0.25, "glyph");
    }
    this.events.emit("cutin", hero, skill, linked, finisher);
  }

  private updateFloorLighting() {
    const { left: camLeft, right: camRight } = this.cameras.main.worldView;

    const reflectionAlpha = this.backdrop?.reflectionAlpha ?? 0.1;
    let rIdx = 0;
    for (const h of this.heroes) {
      if (rIdx >= this.reflectionSprites.length) break;
      if (h.dead || h.x < camLeft - 80 || h.x > camRight + 80) continue;
      const dist = Math.max(0, GROUND_Y - h.y);
      const fade = Math.max(0.06, 1 - dist / 280);
      const reflection = this.reflectionSprites[rIdx++];
      if (reflection.frame !== h.sprite.frame) reflection.setTexture(h.sprite.texture.key, h.sprite.frame.name);
      reflection
        .setOrigin(h.sprite.originX, 1 - h.sprite.originY)
        .setPosition(h.sprite.x, GROUND_Y + 4 + dist * 0.12)
        .setFlipX(h.sprite.flipX)
        .setFlipY(true)
        .setTint(h.activePal.light)
        .setScale(Math.abs(h.sprite.scaleX), Math.abs(h.sprite.scaleY) * 0.24)
        .setAlpha(reflectionAlpha * fade)
        .setVisible(true);
    }
    for (const e of this.enemies) {
      if (rIdx >= this.reflectionSprites.length) break;
      if (e.dead || e.x < camLeft - 120 || e.x > camRight + 120) continue;
      const dist = Math.max(0, GROUND_Y - e.y);
      const fade = Math.max(0.05, 1 - dist / 300);
      const reflection = this.reflectionSprites[rIdx++];
      if (reflection.frame !== e.sprite.frame) reflection.setTexture(e.sprite.texture.key, e.sprite.frame.name);
      reflection
        .setOrigin(e.sprite.originX, 1 - e.sprite.originY)
        .setPosition(e.sprite.x, GROUND_Y + 4 + dist * 0.12)
        .setFlipX(e.sprite.flipX)
        .setFlipY(true)
        .setTint(ENEMY_CORE[e.def.type])
        .setScale(Math.abs(e.sprite.scaleX), Math.abs(e.sprite.scaleY) * 0.22)
        .setAlpha(reflectionAlpha * 0.65 * fade)
        .setVisible(true);
    }
    while (rIdx < this.reflectionSprites.length) {
      this.reflectionSprites[rIdx++].setVisible(false);
    }

    let lIdx = 0;
    const emitLight = (lx: number, ly: number, color: number, sx: number, sy: number, alpha: number) => {
      if (lIdx >= this.dynamicLights.length || lx < camLeft - 180 || lx > camRight + 180) return;
      this.dynamicLights[lIdx++]
        .setPosition(lx, ly)
        .setTint(color)
        .setScale(sx, sy)
        .setAlpha(alpha)
        .setVisible(true);
    };
    for (const h of this.heroes) {
      if (h.dead) continue;
      const dist = Math.max(0, GROUND_Y - h.y);
      const reach = Math.max(0.18, 1 - dist / 340);
      const actionBoost = h.state === "attack" || h.state === "cast" || h.state === "dash" || h.overdriveTimer > 0 ? 1.55 : 1.0;
      emitLight(h.x, GROUND_Y + 6, h.activePal.main, 1.45 * actionBoost, 0.36 * actionBoost, 0.22 * reach * actionBoost);
      const charge = this.resonance.get(h)?.ready ?? 0;
      if (charge > 0) emitLight(h.x, GROUND_Y + 5, 0xffdd9c, 2.75, 0.55, 0.26 * reach);
    }
    for (const p of this.projectileSys.projectiles) {
      const dist = Math.max(0, GROUND_Y - p.y);
      if (dist < 260) {
        const reach = 1 - dist / 260;
        emitLight(p.x, GROUND_Y + 4, p.color, 1.55, 0.38, 0.28 * reach);
      }
    }
    for (const f of this.fieldSys.fields) {
      emitLight(f.x, GROUND_Y + 4, f.color, (f.radius / 64) * 1.4, 0.44, 0.32 * Math.min(1, f.time * 2));
    }
    if (this.boss && !this.boss.dead) {
      emitLight(this.boss.x, GROUND_Y + 8, this.boss.enraged ? 0xff2244 : 0xb06cff, 2.2, 0.48, 0.28);
    }
    while (lIdx < this.dynamicLights.length) {
      this.dynamicLights[lIdx++].setVisible(false);
    }

  }

  anyHeroAlive() { return this.heroes.some((h) => !h.dead); }
  setPhase(p: Phase, duration: number) { this.phase = p; this.phaseTimer = duration; }
  lockHeroes(locked: boolean) { this.heroes.forEach((h) => (h.locked = locked)); }
}
