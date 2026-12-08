import Phaser from "phaser";
import { DEPTH, GROUND_Y, type SkillSlot } from "../config/constants";
import { baseMods, type HeroMods } from "../config/content";
import { getHeroSkinDisplay, getSelectedSkin, playableHeroSkin, type ArmorSkinId, type HeroDef, type SkillDef } from "../config/heroes";
import { addImg, anchorX, artFacesLeft, hasTex, heroKey, setTex, textureHeight, type HeroPose } from "../systems/assets";
import { type Action, type Controls } from "../systems/controls";
import { getDifficultyModifiers } from "../systems/difficulty";
import { aerialChain, aerialContact, aerialSkill, aerialSkillSwing, aerialSwing, aerialUltimate, type AerialKey,
  type AerialLink, type AerialSkill, type AerialSkillSlot, type AerialStrike } from "../systems/aerialCombo";
import { aerialFinisherFor, campaignCounterTiming, campaignFinisherTarget, LINKED_ULTIMATE_WINDUP, prepareAerialFinisher, type AerialFinisher, type AerialFinisherCast } from "../systems/aerialFinishers";
import { FINISHER_CINEMATICS, sampleFinisherPose } from "../systems/finisherCinematics";
import { fxSeq, PALETTE, type Palette } from "../systems/Fx";
import { actionFrame, dashSpeedAt, dashTravelBetween, jumpFrame, readHeroMotion, settleScale, unit, type HeroMotionState as State } from "../systems/heroMotion";
import { HeroRig, heroRigAnchor } from "../systems/heroRig";
import { heroLocomotion, readLocomotion } from "../systems/heroLocomotion";
import { LocomotionCues } from "../systems/LocomotionCues";
import { AfterimageRingBuffer, expDecay, ProceduralSmearArc } from "../systems/motionSynth";
import { TravelRibbon } from "../systems/TravelRibbon";
import type { ArmorCore } from "../systems/armorCores";
import { HeroCoreEffects } from "../systems/HeroCoreEffects";
import { HeroEquipmentEffects } from "../systems/HeroEquipmentEffects";
import { sfx } from "../systems/sfx";
import { voice } from "../systems/voice";
import { castSkill } from "../systems/skills";
import { WEAK_POINT_CREDIT, type WeakPointStrike } from "../systems/BossWeakPoints";
import { isAimSlot, type AimSlot, type SkillAim, type SkillAimInput } from "../systems/skillAim";
import { resolveSkillAim } from "../systems/skillAutoAim";
import type { GameScene } from "../scenes/GameScene";
import { Actor, type Hit } from "./Actor";
import { Enemy } from "./Enemy";

const HERO_HEIGHT_BY_ID: Record<string, number> = {
  obsidian_warden: 202,
  void_reaper: 190,
  cryo_archon: 185,
  crimson_flare: 180,
  nova_blade: 178,
  emerald_phantom: 170,
  volt_sentinel: 165,
};

const HERO_BODY_BY_ID: Record<string, { w: number; h: number }> = {
  obsidian_warden: { w: 102, h: 188 },
  void_reaper: { w: 86, h: 178 },
  cryo_archon: { w: 80, h: 174 },
  crimson_flare: { w: 92, h: 168 },
  nova_blade: { w: 84, h: 168 },
  emerald_phantom: { w: 78, h: 160 },
  volt_sentinel: { w: 78, h: 156 },
};

type AerialTechnique = { move: AerialSkill; skill: SkillDef; slot: AerialSkillSlot; laneCounterToken?: number };
const BUFFER = 0.22;
const COMBO_BUFFER = 0.48;
const ULTIMATE_BUFFER = 0.76;
const DASH_TIME = 0.18;
const DASH_SPEED = 1150;
const JUMP_SPEED = 1000;
const TRAIL_SPACING = 28;
const POSE_BLEND = 0.07;
const POSE_FRAME_COUNTS: Readonly<Record<string, readonly number[]>> = {
  idle: [16, 8], walk: [24, 16, 12, 4], jump: [8, 6, 4], dash: [6, 4],
  attack_c1: [6, 4], attack_c2: [6, 4], attack_c3: [6, 4],
  cast_ult: [8, 4], attack_blast: [8, 4], hit_reaction: [4, 2],
};

const skinBody = (scene: GameScene, skin: ReturnType<typeof getHeroSkinDisplay>) =>
  skin.signature && hasTex(scene, skin.artKey) ? skin.artKey : undefined;

export class Hero extends Actor {
  readonly team = "hero" as const;
  energy = 30;
  score = 0;
  kills = 0;
  mods: HeroMods = baseMods(this.scene.mode !== "pk");
  cooldowns: Record<SkillSlot | "dash", number> = { basic: 0, skill1: 0, skill2: 0, ultimate: 0, dash: 0 };
  equippedCores: ArmorCore[] = [];
  readonly coreEffects = new HeroCoreEffects(this, this.scene);
  readonly equipmentEffects = new HeroEquipmentEffects(this.scene, this);
  state: State = "free";
  locked = false;
  reviveTimer = 0;
  private stateTime = 0;
  private stateDuration = 0;
  private motionReleaseAt = 0;
  private castAnim: "blast" | "ult" = "blast";
  private castUltimate = false;
  private castSlot: Exclude<SkillSlot, "basic"> = "skill1";
  private pendingCast?: {
    slot: AimSlot; skill: SkillDef; at: number; link?: AerialLink; finisher?: AerialFinisherCast; aim?: SkillAim; laneCounterToken?: number;
    weakPointStrike?: WeakPointStrike;
  };
  private finisherPose?: { id: AerialFinisher["id"]; dir: number; beat: Phaser.Time.TimerEvent; afterHit?: number };
  private comboStep = 0;
  private comboWindow = 0;
  private queuedBasic = false;
  private dashCut = false;
  private dashEntry = 0;
  private dashLift?: { target: Actor; time: number };
  private sweepBasicAt?: number;
  private meleeAt = -1;
  private jumpsLeft: number;
  private airStep = 0;
  private airConfirmed = 0;
  private airFloat = 0;
  private airStrike?: AerialStrike;
  private airTechnique?: AerialTechnique;
  private airTarget?: Actor;
  private basicTarget?: Actor;
  private aerialLink?: AerialLink;
  private readonly airSkills = new Set<AerialSkillSlot>();
  private readonly airRoute: AerialKey[] = [];
  private airRouteTarget?: Actor;
  private airCredit = 0;
  private readonly baseHp: number;
  private buffer = new Map<Action, number>();
  private readonly bufferedAims = new Map<AimSlot, SkillAimInput>();
  private scaleFactor: number;
  private trailDistance = 0;
  private freeStep?: number;
  private dashStep?: number;
  private dashFlight = 0;
  private dashReleaseAge = Infinity;
  private ribbonStrength = 0;
  private readonly travelRibbon = new TravelRibbon();
  private readonly locomotion: ReturnType<typeof heroLocomotion>;
  private readonly locomotionCues = new LocomotionCues();
  private dodgeRegistered = false;
  private counterWindow = 0;
  skinId: ArmorSkinId;
  private skinPal: Palette;
  private rigSkinKey?: string;
  private skinRig?: HeroRig;
  private readonly hasWalk: boolean;
  private readonly poseKeys: Partial<Record<HeroPose, string>> = {};
  private readonly poseCounts = new Map<string, number>();
  private walking = false;
  private anim = {
    sx: 1, sy: 1, vx: 0, vy: 0, lean: 0, turn: 1, offset: 0, runWeight: 0,
    stride: 0, lastStepHalf: 0, stretchY: 1, wasGround: true, lastKey: "",
    clock: 0, airAge: 0, launchAge: 10, landingAge: 10, landingPower: 0, prePhysicsVy: 0,
    poseFamily: "", poseFade: 0,
  };
  readonly afterimages: AfterimageRingBuffer;
  readonly smearArc: ProceduralSmearArc;
  private blendSprite: Phaser.GameObjects.Image;
  private locomotionBlend: Phaser.GameObjects.Image;
  private comboAura?: Phaser.GameObjects.Image;
  private hexShield?: Phaser.GameObjects.Image;
  private energyScarf: Phaser.GameObjects.Graphics;
  private armorOverlayGfx: Phaser.GameObjects.Graphics;
  private weaponGlow?: Phaser.GameObjects.Image;
  overdriveTimer = 0;
  superArmor = 0;
  guardTimer = 0;

  constructor(
    scene: GameScene,
    x: number,
    readonly def: HeroDef,
    readonly index: 0 | 1,
    readonly controls: Controls,
    hpOverride?: number,
    skinOverride?: ArmorSkinId,
  ) {
    const initSkin = playableHeroSkin(def.id, skinOverride ?? getSelectedSkin(def.id));
    const display = getHeroSkinDisplay(def, initSkin);
    const rigKey = skinBody(scene, display);
    const idleKey = heroKey(def.id, "idle", initSkin);
    const initKey = rigKey ?? (hasTex(scene, idleKey) ? idleKey : heroKey(def.id, "idle"));
    super(scene, x, initKey, hpOverride ?? def.hp, HERO_BODY_BY_ID[def.id] ?? { w: 84, h: 168 }, DEPTH.hero + index);
    this.skinId = display.skinId;
    this.locomotion = heroLocomotion(def.id);
    this.baseHp = hpOverride ?? def.hp;
    this.skinPal = display.palette;
    this.rigSkinKey = rigKey;
    const targetH = HERO_HEIGHT_BY_ID[def.id] ?? 178;
    this.scaleFactor = targetH / (rigKey ? this.sprite.height : textureHeight(initKey));
    this.jumpsLeft = def.jumps;
    this.hasWalk = hasTex(scene, heroKey(def.id, "walk_1", initSkin)) || hasTex(scene, heroKey(def.id, "walk_1"));
    this.facing = index === 0 ? 1 : -1;
    this.anim.turn = this.facing;
    this.applyMods();
    const upEnergy = (this.mods.energyGain - 1) * 100;
    this.energy = 30 + Math.max(0, Math.round(upEnergy));
    this.afterimages = new AfterimageRingBuffer(scene, DEPTH.hero - 1);
    this.smearArc = new ProceduralSmearArc(scene);
    this.blendSprite = addImg(scene, x, this.y, initKey).setDepth(DEPTH.hero + index).setVisible(false);
    this.locomotionBlend = addImg(scene, x, this.y, initKey).setDepth(DEPTH.hero + index - 0.1).setVisible(false);
    this.comboAura = scene.add.image(0, 0, "glow").setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.hero - 1).setVisible(false);
    this.energyScarf = scene.add.graphics().setDepth(DEPTH.hero + index - 1);
    this.energyScarf.setBlendMode(Phaser.BlendModes.ADD);
    this.armorOverlayGfx = scene.add.graphics().setDepth(DEPTH.hero + index + 1);
    this.armorOverlayGfx.setBlendMode(Phaser.BlendModes.ADD);
    this.weaponGlow = scene.add.image(0, 0, "core").setScale(0.45).setTint(this.skinPal.main).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.hero + index + 2).setVisible(false);
    this.installSkinRig();
  }

  get pal(): Palette {
    return this.skinPal;
  }

  get activePal(): Palette {
    return this.skinPal;
  }

  setSkin(id: ArmorSkinId) {
    this.skinId = playableHeroSkin(this.def.id, id);
    if (this.airStrike) this.setState("free", 0);
    this.clearAerial();
    const display = getHeroSkinDisplay(this.def, this.skinId);
    this.skinRig?.destroy();
    this.skinRig = undefined;
    this.rigSkinKey = skinBody(this.scene, display);
    for (const pose of Object.keys(this.poseKeys) as HeroPose[]) delete this.poseKeys[pose];
    this.poseCounts.clear();
    this.anim.stride = 0;
    this.anim.lastStepHalf = 0;
    this.anim.poseFade = 0;
    this.anim.poseFamily = "";
    this.travelRibbon.clear();
    this.locomotionCues.clear();
    this.dashReleaseAge = Infinity;
    this.skinPal = display.palette;
    const idleK = this.poseKey("idle");
    setTex(this.sprite, idleK);
    const targetH = HERO_HEIGHT_BY_ID[this.def.id] ?? 178;
    this.scaleFactor = targetH / (this.rigSkinKey ? this.sprite.height : textureHeight(idleK));
    this.anim.lastKey = "";
    this.installSkinRig();
    this.weaponGlow?.setTint(this.skinPal.main);
    this.scene.fx.ring(this.x, this.cy, this.skinPal.light, 145, 300);
    this.scene.fx.impactBurst(this.x, this.cy, this.skinPal, 0.95);
  }

  private poseKey(pose: HeroPose): string {
    if (this.rigSkinKey) return this.rigSkinKey;
    const cached = this.poseKeys[pose];
    if (cached) return cached;
    const sk = heroKey(this.def.id, pose, this.skinId);
    const key = hasTex(this.scene, sk) ? sk : heroKey(this.def.id, pose);
    this.poseKeys[pose] = key;
    return key;
  }

  private installSkinRig() {
    if (!this.rigSkinKey || this.scene.game.renderer.type !== Phaser.WEBGL) return;
    this.skinRig = new HeroRig(this.scene, this.sprite, this.rigSkinKey);
  }

  get speed() {
    return this.def.speed * this.mods.speed * (this.isSlowed() ? 0.6 : 1);
  }

  get alive() {
    return !this.dead;
  }

  maxHpTotal() {
    return this.baseHp + this.mods.maxHp;
  }

  applyMods() {
    const ratio = this.hp / this.maxHp;
    this.maxHp = this.maxHpTotal();
    this.hp = this.mods.healFull ? this.maxHp : Math.round(this.maxHp * ratio);
    this.mods.healFull = false;
  }

  get dodging() {
    return this.state === "dash";
  }

  get canClash() {
    return !this.dead && !this.locked && this.state === "attack"
      && this.stateTime >= this.motionReleaseAt - 0.048 && this.stateTime <= this.motionReleaseAt + 0.098;
  }

  get counterReady() {
    return this.counterWindow > 0;
  }

  registerPerfectDodge() {
    if (!this.dodging || this.dodgeRegistered) return false;
    this.dodgeRegistered = true;
    this.counterWindow = 1.25;
    return true;
  }

  gainEnergy(amount: number) {
    this.energy = Math.min(100, this.energy + amount * this.mods.energyGain);
  }

  heal(amount: number) {
    if (this.dead) return;
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  skill(slot: Exclude<SkillSlot, "basic">) {
    return this.coreEffects.skill(slot);
  }

  canUse(slot: Exclude<SkillSlot, "basic">) {
    const cost = slot === "ultimate" ? this.ultimateCost : this.skill(slot).cost;
    return this.cooldowns[slot] <= 0 && this.energy >= cost;
  }

  get ultimateCost() {
    const credit = Math.max(this.aerialLink?.credit ?? 0, this.scene.combatSys.weakPoints.credit(this));
    return Math.max(0, this.skill("ultimate").cost - credit);
  }

  private get airChain() { return this.scene.mode !== "pk" ? aerialChain(this.skinId) : undefined; }

  get comboQueue(): ReadonlyMap<Action, number> | undefined { return this.airChain ? this.buffer : undefined; }

  get aerialReadout() {
    const finisher = aerialFinisherFor(this.skinId, this.aerialLink?.route);
    const boss = campaignFinisherTarget(this.scene, this.aerialLink);
    return {
      step: this.airStep, hits: this.airConfirmed, ready: !!this.aerialLink,
      title: this.airStrike?.name, route: this.aerialLink?.route ?? this.airRoute,
      finisher,
      campaignCounter: boss && finisher ? campaignCounterTiming(boss, this, finisher.id) : undefined,
    };
  }

  holdsBossFinisher(target: Actor) {
    return campaignFinisherTarget(this.scene, this.aerialLink) === target && !!aerialFinisherFor(this.skinId, this.aerialLink?.route);
  }

  aimPreview(slot: AimSlot, input: SkillAimInput) {
    const skill = this.skill(slot);
    if (slot === "ultimate") {
      const link = this.state === "hurt" || this.aerialLink?.target.dead ? undefined : this.aerialLink;
      const plan = this.planCast(slot, skill, input, link);
      return {
        skill,
        aerial: undefined,
        lock: plan.link?.target,
        aim: plan.aim,
        core: plan.weakPointStrike?.boss,
        ready: this.cooldowns[slot] <= 0 && this.energy >= plan.cost,
      };
    }
    const aerial = this.airChain && this.airStep < 3 && !this.airSkills.has(slot)
      && (!this.onGround || this.dashLift) ? aerialSkill(this.skinId, slot) : undefined;
    return {
      skill, aerial, aim: resolveSkillAim(this.scene, this, skill, input, aerial),
      ready: this.cooldowns[slot] <= 0 && this.energy >= skill.cost, lock: undefined, core: undefined,
    };
  }

  private takeSkillAim(slot: AimSlot) {
    const aim = this.bufferedAims.get(slot);
    this.bufferedAims.delete(slot);
    return aim;
  }

  /** Runs every frame, including hitstop frames, so presses during freeze-frames aren't lost. */
  readInput() {
    const pressed = this.controls.poll();
    if (this.locked || this.dead) return false;
    const signature = this.airChain;
    let movementPressed = false;
    for (const a of pressed) {
      if (a === "jump" || a === "dash" || a === "left" || a === "right") movementPressed = true;
      if (isAimSlot(a)) {
        const aim = this.controls.takeAim?.(a);
        if (aim) this.bufferedAims.set(a, aim);
        else this.bufferedAims.delete(a);
      }
      const comboInput = a === "basic" || a === "skill1" || a === "skill2";
      this.buffer.set(a, a === "setUltimate" ? 0.32 : signature && a === "ultimate" ? ULTIMATE_BUFFER
        : signature && comboInput ? COMBO_BUFFER : BUFFER);
    }
    return movementPressed;
  }

  update(dt: number) {
    this.capturePrevTransform();
    this.freeStep = undefined;
    this.dashStep = undefined;
    this.dashFlight = 0;
    this.dashEntry = Math.max(0, this.dashEntry - dt);
    if (this.dashLift && (this.dashLift.target.dead || (this.dashLift.time -= dt) <= 0)) this.dashLift = undefined;
    this.afterimages.update(dt);
    this.smearArc.update(dt);
    this.coreEffects.update(dt);
    this.equipmentEffects.update(dt);
    if (this.overdriveTimer > 0) this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
    if (this.superArmor > 0) this.superArmor = Math.max(0, this.superArmor - dt);
    if (this.guardTimer > 0) this.guardTimer = Math.max(0, this.guardTimer - dt);
    this.counterWindow = Math.max(0, this.counterWindow - dt);
    this.airFloat = Math.max(0, this.airFloat - dt);
    if (this.aerialLink) {
      this.aerialLink.time -= dt;
      if (this.aerialLink.time <= 0) this.aerialLink = undefined;
    }

    this.tickTimers(dt);
    this.stateTime += dt;
    for (const k of Object.keys(this.cooldowns) as (SkillSlot | "dash")[]) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt);
    for (const [a, t] of this.buffer) {
      if (t - dt <= 0) {
        this.buffer.delete(a);
        if (isAimSlot(a)) this.bufferedAims.delete(a);
      }
      else this.buffer.set(a, t - dt);
    }

    if (this.dead) {
      this.updateDown(dt);
      this.render(dt);
      return;
    }

    this.energy = Math.min(100, this.energy + dt * (this.scene.mode === "pk" ? 1 : 2) * this.mods.energyGain);
    this.updateStatus(dt);
    if (this.dead) return;

    if (this.isStunned() || this.locked) {
      this.pendingCast = undefined;
      this.buffer.clear();
      this.bufferedAims.clear();
      this.clearAerial();
      this.coreEffects.cancelSlam();
      if (this.state !== "hurt") this.setState("free", 0);
      this.vx = expDecay(this.vx, 0, 13, dt);
    } else {
      this.think();
    }

    if (this.state === "setUltimate") {
      this.render(dt);
      return;
    }
    const airborne = !this.onGround;
    if (!airborne) this.jumpsLeft = this.def.jumps + this.coreEffects.jumpBonus;
    const friction = this.state === "free" ? 0 : 7;
    const dashing = this.state === "dash";
    this.anim.prePhysicsVy = this.vy;
    this.physics(dt, dashing || this.state === "sweep" ? 0 : friction, dashing ? 0 : this.airFloat > 0 ? 0.32 : 1,
      this.dashStep ?? (this.state === "free" ? this.freeStep : undefined), Math.max(0, dt - this.dashFlight));
    if (this.dashFlight > 0) this.coreEffects.dashStep(this.prevX);
    if (airborne && this.onGround && !this.locked) {
      this.coreEffects.land(this.anim.prePhysicsVy);
      if (this.airStrike && this.state === "attack" && this.meleeAt >= 0) {
        this.meleeAt = -1;
        this.setState("free", 0);
      }
      this.clearAerial(true);
    }
    if (this.finisherPose?.afterHit !== undefined) this.finisherPose.afterHit += dt;
    this.render(dt);
    this.updateTrail();
  }

  private updateTrail() {
    const dashed = this.dodging || this.dashFlight > 0;
    if (!dashed && this.state !== "sweep" && this.overdriveTimer <= 0) {
      this.trailDistance = 0;
      return;
    }
    const dx = this.x - this.prevX;
    const dy = this.y - this.prevY;
    const distance = Math.hypot(dx, dy);
    const sprite = this.sprite;
    const trail = dashed ? this.locomotion?.trail : undefined;
    const spacing = trail?.spacing ?? TRAIL_SPACING;
    for (let step = spacing - this.trailDistance % spacing; step <= distance; step += spacing) {
      const progress = step / distance;
      this.afterimages.push(
        this.prevX + dx * progress, this.prevY + dy * progress,
        sprite.texture.key, sprite.frame.name, this.pal.main, sprite.scaleX, sprite.scaleY, sprite.rotation,
        trail?.alpha ?? (dashed ? 0.36 : 0.25), sprite.flipX, sprite.originX, sprite.originY, trail?.life ?? 0.18,
      );
    }
    this.trailDistance = (this.trailDistance + distance) % spacing;
  }

  private take(a: Action) {
    if (!this.buffer.has(a)) return false;
    this.buffer.delete(a);
    return true;
  }

  private setState(state: State, duration: number) {
    this.state = state;
    this.stateTime = 0;
    this.stateDuration = duration;
    this.motionReleaseAt = 0;
    if (state !== "attack") {
      this.airStrike = undefined;
      this.airTechnique = undefined;
    }
  }

  private think() {
    const done = this.stateTime >= this.stateDuration;
    const setCastAllowed = this.state === "free"
      || this.state === "attack" && this.meleeAt < 0 && this.stateTime >= this.motionReleaseAt
      || this.state === "cast" && this.castSlot !== "ultimate" && !this.pendingCast && this.stateTime >= 0.15;
    if (setCastAllowed && this.take("setUltimate") && this.equipmentEffects.bossUltimate?.tryCast()) return;
    switch (this.state) {
      case "setUltimate":
        return;
      case "hurt":
        if (this.buffer.has("ultimate")) {
          this.tryCast("ultimate");
        }
        if (this.hitstun <= 0) this.setState("free", 0);
        return;
      case "dash":
        this.vy = 0;
        if (this.airChain && this.stateTime >= 0.065 && this.tryJump()) {
          this.setState("free", 0);
          this.invuln = Math.min(this.invuln, 0.055);
          this.vx *= 0.56;
          this.dashEntry = 0.18;
          if (this.airStep < 3 && this.take("basic")) this.startBasic();
          return;
        }
        if (this.scene.combatSys.flow.enabled && this.stateTime >= 0.065
          && (this.onGround || !this.airChain || this.airStep < 3) && this.take("basic")) {
          this.invuln = Math.min(this.invuln, 0.055);
          this.comboStep = 0;
          this.startBasic(true);
          return;
        }
        {
          const before = Math.max(0, this.stateTime - this.scene.dt);
          const after = Math.min(DASH_TIME, this.stateTime);
          this.advanceDash(before, after);
        }
        if (done) {
          const traveled = this.dashStep ?? 0;
          const flight = this.dashFlight;
          const tail = Math.max(0, this.scene.dt - flight);
          if (this.locomotion && Math.abs(traveled) > 0.5) {
            this.dashReleaseAge = 0;
            this.locomotionCues.mark("brake", this.x + traveled, this.y - (this.onGround ? 2 : 34), this.facing, this.onGround ? 0.86 : 0.57);
          }
          this.setState("free", 0);
          this.dashEntry = this.airChain ? 0.15 : 0;
          this.dashStep = undefined;
          this.dashFlight = 0;
          this.freeMove(tail);
          this.dashStep = traveled + (this.dashStep ?? this.freeStep ?? this.vx * tail);
          this.dashFlight += flight;
        }
        return;
      case "sweep":
        if (this.sweepBasicAt !== undefined && this.stateTime >= this.sweepBasicAt
          && this.scene.combatSys.flow.enabled && this.take("basic")) {
          this.invuln = Math.min(this.invuln, 0.08);
          this.comboStep = 0;
          this.startBasic();
        }
        return; // driven by the ultimate timeline in skills.ts
      case "attack":
        if (this.meleeAt >= 0 && this.stateTime >= this.meleeAt) {
          this.meleeAt = -1;
          this.doMelee();
        }
        if (this.meleeAt < 0 && this.stateTime >= this.motionReleaseAt + (this.airStrike ? 0.047 : 0.033) && this.airChain) {
          if (this.aerialLink && this.canUse("ultimate") && this.take("ultimate")) {
            this.tryCast("ultimate", this.aerialLink);
            return;
          }
          if (this.tryAerialSkill() || this.tryDashLift()) return;
          if (!this.airStrike && this.onGround && this.basicTarget && !this.basicTarget.dead && this.tryJump(this.basicTarget)) {
            this.setState("free", 0);
            this.comboStep = 0;
            this.queuedBasic = false;
            if (this.take("basic")) this.startBasic();
            return;
          }
        }
        if (this.meleeAt < 0 && this.stateTime >= 0.09 && (!this.airChain || this.onGround)) {
          if (this.canUse("skill1") && this.take("skill1")) {
            this.tryCast("skill1");
            return;
          }
          if (this.canUse("skill2") && this.take("skill2")) {
            this.tryCast("skill2");
            return;
          }
        }
        if (this.take("basic")) this.queuedBasic = true;
        if (this.tryDash()) return;
        if (done) {
          const next = this.airStrike ? this.airStep < 3 && !this.onGround : this.comboStep < this.def.basic.combo.length;
          if (this.queuedBasic && next) this.startBasic();
          else {
            this.setState("free", 0);
            this.freeMove();
          }
        }
        return;
      case "cast":
        if (this.pendingCast && this.stateTime >= this.pendingCast.at) {
          const { slot, skill, link, finisher, aim, laneCounterToken, weakPointStrike } = this.pendingCast;
          this.pendingCast = undefined;
          this.impulse(slot === "ultimate" ? 1.13 : 1.07, slot === "ultimate" ? 0.91 : 0.96);
          if (finisher?.counter) this.scene.combatSys.flow.commitBossFinisher(this, finisher.counter.target);
          const boost = slot === "ultimate" && this.scene.resonance.spend(this, "ultimate");
          if (link) aerialUltimate(this.scene, this, link, skill.damage, finisher?.counter);
          castSkill(this.scene, this, slot, boost ? { ...skill, damage: skill.damage * 1.22 } : skill, finisher, aim, laneCounterToken, weakPointStrike);
          this.coreEffects.releaseSkill(slot);
        }
        const nextSkill = this.castSlot === "skill1" ? "skill2" : "skill1";
        const waitForSkill = this.state === "cast" && this.castSlot !== "ultimate" && this.scene.combatSys.flow.enabled
          && this.buffer.has(nextSkill) && this.canUse(nextSkill);
        if (waitForSkill && !this.pendingCast && this.stateTime >= 0.17 && this.take(nextSkill)) {
          this.tryCast(nextSkill);
          return;
        }
        if (!waitForSkill && !this.pendingCast && this.stateTime >= 0.14 && this.take("ultimate")) {
          this.tryCast("ultimate", this.aerialLink);
          return;
        }
        if (this.stateTime >= 0.15 && this.tryDash()) return;
        if (done) {
          this.setState("free", 0);
          this.freeMove();
        }
        return;
      case "free":
        this.freeMove();
    }
  }

  private freeMove(dt = this.scene.dt) {
    const axis = this.controls.axisX();
    const dir = Math.sign(axis);
    const from = this.vx;
    const target = axis * this.speed;
    const reverse = axis * from < 0;
    const accel = this.onGround ? (reverse ? 35 : dir === 0 ? 23 : 25) : (dir === 0 ? 6 : 15);
    if (dir !== 0 && dir !== this.facing && this.onGround) {
      const power = unit(Math.abs(from) / this.speed);
      if (this.locomotion) this.locomotionCues.mark("pivot", this.x + from * 0.023, GROUND_Y - 2, dir, 0.18 + power * 0.82);
      if (Math.abs(from) > 165) {
        if (!this.locomotion) this.scene.fx.dust(this.x - dir * 10, -dir, 0.95);
        this.impulse(1.04, 0.955);
      }
    }
    this.vx = expDecay(from, target, accel, dt);
    this.freeStep = target * dt + (from - this.vx) / accel;
    if (dir !== 0) this.facing = dir;

    this.tryJump();
    if (this.tryDash(dt)) return;

    this.comboWindow -= dt;
    if (this.comboWindow <= 0) this.comboStep = 0;

    if (this.airChain) {
      if (this.aerialLink && this.canUse("ultimate") && this.take("ultimate")) {
        this.tryCast("ultimate", this.aerialLink);
        return;
      }
      for (const input of this.buffer.keys()) {
        if (input === "basic" && (this.onGround || this.airStep < 3)) {
          this.take(input);
          if (this.comboStep >= this.def.basic.combo.length) this.comboStep = 0;
          this.startBasic();
          return;
        }
        if (input === "skill1" || input === "skill2") {
          if (this.tryDashLift() || this.tryAerialSkill()) return;
          if (!this.onGround) continue;
          this.take(input);
          this.tryCast(input);
          return;
        }
        if (input === "ultimate") {
          this.take(input);
          this.tryCast(input, this.aerialLink);
          return;
        }
      }
      return;
    }

    if (this.take("ultimate")) this.tryCast("ultimate");
    else if (this.take("skill2")) this.tryCast("skill2");
    else if (this.take("skill1")) this.tryCast("skill1");
    else if (this.take("basic")) {
      if (this.comboStep >= this.def.basic.combo.length) this.comboStep = 0;
      this.startBasic();
    }
  }

  private tryJump(follow?: Actor) {
    if (this.jumpsLeft <= 0 || !this.take("jump")) return false;
    this.launchJump(follow);
    return true;
  }

  private launchJump(follow?: Actor) {
    const air = !this.onGround;
    if (this.locomotion) this.locomotionCues.mark("launch", this.x, this.y - 3, this.facing, air ? 0.82 : 1);
    this.jumpsLeft -= 1;
    this.vy = follow ? -610 : -JUMP_SPEED * (air ? 0.86 : 1);
    this.y = Math.min(this.y, GROUND_Y - 1);
    if (follow) {
      this.airTarget = follow;
      if (follow instanceof Enemy) follow.juggle(560);
      this.airFloat = 0.16;
      this.scene.fx.ring(follow.cx, follow.cy, this.activePal.light, 101, 240, 0.61);
    }
    this.anim.airAge = 0;
    this.anim.launchAge = 0;
    const push = this.locomotion?.push ?? 1;
    this.impulse(1 - 0.09 * push, 1 + 0.13 * push);
    sfx.jump();
    this.afterimages.push(
      this.x, this.y, this.sprite.texture.key, this.sprite.frame?.name,
      this.pal.main, this.sprite.scaleX, this.sprite.scaleY, this.sprite.rotation,
      air ? 0.29 : 0.19, this.sprite.flipX, this.sprite.originX, this.sprite.originY, 0.18,
    );
    if (air && !this.locomotion) {
      this.scene.fx.ring(this.x, this.y - 4, this.pal.light, 83, 270, 0.29, "ring", 0.56);
      this.scene.fx.particles(this.x, this.y - 10, "streak", {
        speed: { min: 130, max: 280 }, angle: { min: 60, max: 120 }, lifespan: 230,
        scale: { start: 0.52, end: 0 }, color: [0xffffff, this.pal.light, this.pal.main], blendMode: Phaser.BlendModes.ADD, rotate: 90,
      }, 7);
    } else if (!air && !this.locomotion) {
      this.scene.fx.dust(this.x, 1, 0.85);
      this.scene.fx.dust(this.x, -1, 0.85);
    }
  }

  private advanceDash(from: number, to: number) {
    const speed = this.facing * DASH_SPEED * this.coreEffects.dashSpeed;
    this.dashStep = speed * DASH_TIME * dashTravelBetween(from / DASH_TIME, to / DASH_TIME);
    this.dashFlight = to - from;
    this.vx = speed * dashSpeedAt(to / DASH_TIME);
  }

  private tryDash(dt = this.scene.dt) {
    if (this.cooldowns.dash > 0 || !this.take("dash")) return false;
    const dir = Math.sign(this.controls.axisX());
    if (dir !== 0) this.facing = dir;
    this.cooldowns.dash = 0.55 * this.mods.dashCooldown * this.coreEffects.dashRecovery;
    const dodgeWindow = getDifficultyModifiers(this.scene.mode === "operation" || this.scene.mode === "echo" || this.scene.campaignBossTrial ? "normal" : undefined).dodgeWindowMult;
    this.invuln = Math.max(this.invuln, (DASH_TIME + 0.06) * dodgeWindow + this.coreEffects.dashImmunity);
    this.vy = 0;
    this.dashEntry = 0;
    this.dashLift = undefined;
    this.dodgeRegistered = false;
    this.coreEffects.beginDash();
    this.trailDistance = (this.locomotion?.trail.spacing ?? TRAIL_SPACING) * 0.68;
    this.dashReleaseAge = Infinity;
    this.queuedBasic = false;
    this.setState("dash", DASH_TIME);
    this.stateTime = Math.min(dt, DASH_TIME);
    this.advanceDash(0, this.stateTime);
    if (this.locomotion) this.locomotionCues.mark("dash", this.x - this.facing * 12, this.y - this.locomotion.trail.offset * 0.65, this.facing, 1);
    this.scene.resonance.spend(this, "dash");
    this.impulse(1.16, 0.89);
    if (!this.locomotion) {
      if (this.onGround) this.scene.fx.dust(this.x - this.facing * 15, -this.facing, 0.86);
      this.scene.fx.ring(this.x, this.y - (this.onGround ? 3 : 40), this.pal.light, 91, 240, 0.26, "ring", 0.57);
    }
    sfx.dash();
    return true;
  }

  private startBasic(dashCut = false) {
    dashCut ||= this.dashEntry > 0;
    this.dashLift = undefined;
    this.dashEntry = 0;
    if (dashCut) this.comboStep = 0;
    this.queuedBasic = false;
    this.dashCut = dashCut;
    this.basicTarget = undefined;
    const chain = this.airChain;
    if (!this.onGround && chain) {
      const strike = chain[this.airStep];
      if (strike) this.startAerial(strike, dashCut);
      return;
    }
    this.airStrike = undefined;
    this.airTechnique = undefined;
    this.comboStep += 1;
    const b = this.def.basic;
    const maxCombo = b.combo.length;
    const finisher = this.comboStep === maxCombo;
    this.comboWindow = 0.56;
    const speed = this.coreEffects.attackSpeed;
    this.setState("attack", (b.interval + (finisher ? 0.14 : 0.05)) / speed);
    this.meleeAt = (b.archetype === "warhammer" ? 0.075 : 0.045) / speed;
    this.motionReleaseAt = this.meleeAt;
    this.skinRig?.blendIntoStrike();
    if (b.archetype === "warhammer" && finisher) {
      this.superArmor = Math.max(this.superArmor, 0.34);
    }
    if (this.onGround) {
      const stepVx =
        b.archetype === "flurry"
          ? 145
          : b.archetype === "halberd"
          ? finisher ? 160 : 120
          : b.archetype === "warhammer"
          ? finisher ? 280 : 140
          : b.archetype === "kunai" && this.comboStep === 2
          ? 340
          : finisher
          ? 340
          : 185;
      this.vx = this.facing * (dashCut ? 515 : stepVx);
    } else {
      this.vy = Math.min(this.vy, -125);
    }
    sfx.comboSwing(Math.min(3, this.comboStep), this.def.element);
    if (finisher || (this.comboStep === 1 && Math.random() < 0.35)) {
      voice.playKiai(Math.min(3, this.comboStep), this.def.id);
    }
    this.impulse(1.1, 0.94);
  }

  private doMelee() {
    if (this.airStrike) {
      this.doAerialStrike(this.airStrike);
      return;
    }
    const b = this.def.basic;
    const step = this.comboStep;
    const maxCombo = b.combo.length;
    const finisher = step === maxCombo;
    const range = b.range * (finisher ? 1.25 : this.dashCut ? 1.20 : 1.04);
    const dmg = b.combo[Math.min(step - 1, maxCombo - 1)] ?? b.combo[0];
    const rect = new Phaser.Geom.Rectangle(this.facing > 0 ? this.x - 14 : this.x - range + 14, this.y - 154, range, 144);
    const tilt = step % 2 === 1 ? -0.24 : 0.24;
    const fxX = this.x + this.facing * range * 0.46;
    const fxY = this.y - 88;
    const tipMidX = this.x + this.facing * range * 0.72;
    const [minX, maxX] = this.scene.arenaBounds();
    this.impulse(finisher ? 1.12 : 1.055, finisher ? 0.91 : 0.965);

    // 60-240Hz Procedural Weapon Smear Arc synchronized with every combo strike!
    const smearR = range * (finisher ? 0.74 : 0.62);
    const sAng = this.facing > 0 ? (step % 2 === 0 ? 0.68 : -1.05) : (step % 2 === 0 ? Math.PI - 0.68 : Math.PI + 1.05);
    const eAng = this.facing > 0 ? (step % 2 === 0 ? -0.92 : 0.78) : (step % 2 === 0 ? Math.PI + 0.92 : Math.PI - 0.78);
    this.smearArc.trigger(this.x + this.facing * 20, fxY, this.facing, smearR, sAng, eAng, this.pal);

    this.scene.fx.slash(fxX, fxY, this.facing, this.pal, {
      scale: finisher ? 1.38 : step === 2 ? 1.1 : 0.96,
      tilt,
      sweep: finisher ? 0.92 : 0.76,
      duration: finisher ? 260 : 190,
      thin: step === 1,
      cross: finisher && (b.archetype === "iaido" || b.archetype === "scythe"),
    });

    // Execute primary basic hit with archetype-specific physics & mechanics!
    let hitOpts: Hit = {
      damage: dmg,
      dir: this.facing,
      knock: finisher ? (this.onGround ? 440 : 250) : 135,
      launch: finisher ? (this.onGround ? 360 : 0) : 0,
      color: b.color,
      status: finisher ? b.finisherStatus : undefined,
      source: this,
    };

    if (b.archetype === "iaido") {
      // Nova Blade: Hit 2 blink-steps through targets with cyan ghosts; Hit 3 applies Delayed Judgement Cut!
      this.scene.fx.sparks(tipMidX, fxY, this.pal.light, this.facing, finisher ? 16 : 8, 620, 44);
      if (step === 2) {
        const fromX = this.x;
        this.x = Phaser.Math.Clamp(this.x + this.facing * 115, minX + 45, maxX - 45);
        this.afterimages.emitIntermediate(
          fromX, this.y, this.x, this.y, this.sprite.texture.key, this.sprite.frame?.name,
          this.pal.light, this.sprite.scaleX, this.sprite.scaleY, this.sprite.rotation, 4,
          this.sprite.flipX, this.sprite.originX, this.sprite.originY, 0.45, 0.22,
        );
        rect.setTo(Math.min(fromX, this.x) - 20, this.y - 154, Math.abs(this.x - fromX) + range * 0.7, 144);
      }
      if (finisher) {
        const hitTargets = this.scene.targetsFor(this).filter((t) => !t.dead && Phaser.Geom.Intersects.RectangleToRectangle(rect, t.bounds()));
        const jx = tipMidX;
        this.scene.time.delayedCall(155, () => {
          if (this.dead) return;
          const spots = hitTargets.filter((t) => !t.dead).map((t) => ({ t, x: t.cx, y: t.cy }));
          if (!spots.length) {
            this.scene.fx.slash(jx, fxY, -this.facing, this.pal, { scale: 1.25, tilt: 0.34, cross: true, duration: 210 });
            this.scene.fx.ring(jx, fxY, this.pal.light, 95, 220);
            return;
          }
          for (const sp of spots) {
            this.scene.fx.slash(sp.x, sp.y, -this.facing, this.pal, { scale: 1.25, tilt: 0.34, cross: true, duration: 220 });
            this.scene.fx.heavyImpact(sp.x, sp.y, this.pal, 0.9);
            this.scene.dealDamage(this, sp.t, {
              damage: Math.round(dmg * 0.55),
              dir: this.facing,
              knock: 220,
              launch: 260,
              color: 0x9ff8ff,
              heavy: true,
              source: this,
            });
          }
        });
      }
    } else if (b.archetype === "gauntlet") {
      // Crimson Flare: Hit 1 armor-crack punch, Hit 2 rising flame uppercut, Hit 3 seismic ground slam AoE!
      this.scene.fx.embers(tipMidX, fxY, this.pal, finisher ? 20 : 8, 38);
      hitOpts.postureMult = 1.6;
      if (step === 2) {
        hitOpts.launch = 400;
        hitOpts.knock = 140;
        this.scene.fx.pillar(tipMidX, this.pal.main, 0.55, 0.55, 220);
      } else if (finisher) {
        hitOpts.knock = 320;
        hitOpts.launch = 420;
        this.scene.fx.groundScorch(tipMidX, this.pal.main, 1.15, 920);
        this.scene.fx.explosion(tipMidX, GROUND_Y - 24, this.pal, 115, true);
        this.scene.fx.heavyImpact(tipMidX, GROUND_Y - 30, this.pal, 1.05);
        this.scene.areaHit(this, tipMidX, GROUND_Y - 60, 175, { ...hitOpts, damage: Math.round(dmg * 0.65), heavy: true });
      }
    } else if (b.archetype === "flurry") {
      // Volt Sentinel (4 hits!): Hit 2/3 chain live arcs; Hit 4 electric shock burst + back-vault!
      this.scene.fx.lightning(this.x + this.facing * 18, fxY - 12, tipMidX, fxY + (step % 2 === 0 ? -18 : 16), this.pal.light, finisher ? 1.25 : 0.85, 1, 150);
      hitOpts.knock = finisher ? 280 : 65;
      hitOpts.launch = finisher ? 260 : 0;
      if (step === 2 || step === 3) {
        const hitOne = this.scene.targetsFor(this).find((t) => !t.dead && Phaser.Geom.Intersects.RectangleToRectangle(rect, t.bounds()));
        if (hitOne) this.scene.projectileSys.chainFrom(this, hitOne, step === 3 ? 2 : 1, { ...hitOpts, damage: Math.round(dmg * 0.8) }, b.color);
      }
      if (finisher) {
        hitOpts.stun = 0.42;
        this.scene.fx.heavyImpact(tipMidX, fxY, this.pal, 0.95);
        this.scene.fx.ring(tipMidX, fxY, this.pal.light, 145, 240);
        this.vx = -this.facing * 270;
        this.vy = Math.min(this.vy, -240);
        this.scene.fx.afterimage(this.sprite, this.pal.light, 0.52, 220);
      }
    } else if (b.archetype === "kunai") {
      // Emerald Phantom: Hit 3 fires a fan of 3 short-range piercing wind kunai!
      if (hasTex(this.scene, "fx_proj_wind")) {
        const wArc = addImg(this.scene, fxX, fxY, "fx_proj_wind")
          .setFlipX(this.facing < 0)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setScale(0.48, 0.44)
          .setRotation(tilt * this.facing)
          .setDepth(DEPTH.fx + 3);
        this.scene.tweens.add({ targets: wArc, x: fxX + this.facing * 56, scaleX: 0.68, alpha: 0, duration: 165, onComplete: () => wArc.destroy() });
      }
      if (finisher) {
        for (const deg of [-10, 0, 10]) {
          const rad = Phaser.Math.DegToRad(deg) * this.facing;
          const spd = 980;
          this.scene.spawnProjectile({
            owner: this,
            x: this.x + this.facing * 42,
            y: fxY,
            vx: Math.cos(rad) * spd * this.facing,
            vy: Math.sin(rad) * spd,
            size: 15,
            color: b.color,
            pierce: 2,
            style: "wind",
            life: 0.34,
            hit: { damage: 10, dir: this.facing, knock: 90, color: b.color, status: { kind: "poison", time: 2.5 }, source: this },
          });
        }
      }
    } else if (b.archetype === "warhammer") {
      // Obsidian Warden: Hit 1 posture break, Hit 2 Shield Bash reflect + stun, Hit 3 3-step ground tremor wave!
      hitOpts.postureMult = 2.2;
      hitOpts.knock = finisher ? 420 : 230;
      if (this.scene.textures.exists("shock_wave")) {
        this.scene.fx.ring(tipMidX, GROUND_Y - 4, this.pal.main, finisher ? 135 : 80, 210, 0.34, "shock_wave");
      }
      if (step === 2) {
        this.scene.projectileSys.deflectAt(new Phaser.Geom.Rectangle(this.x + this.facing * 10 - 95, this.y - 170, 190, 175), this);
        hitOpts.stun = 0.55;
        this.scene.fx.clashSpark(tipMidX, fxY, this.facing);
      } else if (finisher) {
        hitOpts.launch = 460;
        this.scene.fx.heavyImpact(tipMidX, GROUND_Y - 24, this.pal, 1.15);
        for (let w = 0; w < 3; w += 1) {
          this.scene.time.delayedCall(w * 65, () => {
            if (this.dead) return;
            const wx = Phaser.Math.Clamp(this.x + this.facing * (105 + w * 82), minX + 40, maxX - 40);
            this.scene.fx.playAnim(wx, GROUND_Y + 6, fxSeq("fx_earth_spire", 8), {
              originY: 1,
              blendMode: Phaser.BlendModes.NORMAL,
              scale: 0.52 - w * 0.05,
              endScale: 0.66 - w * 0.05,
              duration: 320,
            });
            this.scene.fx.groundCrack(wx, 0.65, this.pal.main, 650);
            if (w > 0) {
              this.scene.areaHit(this, wx, GROUND_Y - 50, 95, { damage: Math.round(dmg * 0.45), dir: this.facing, knock: 220, launch: 300, color: b.color, postureMult: 1.8, source: this });
            }
          });
        }
      }
    } else if (b.archetype === "halberd") {
      // Cryo Archon: Long reach thrusts; Hit 2 chills; Hit 3 erupts a solid ice spike directly under target!
      this.scene.fx.shards(tipMidX, fxY, this.pal, finisher ? 14 : 6, 460);
      hitOpts.shatterBonus = true;
      if (step === 2) hitOpts.status = { kind: "slow", time: 2.2 };
      if (finisher) {
        const foe = this.scene
          .targetsFor(this)
          .filter((t) => !t.dead && Math.sign(t.x - this.x || this.facing) === this.facing && Math.abs(t.x - this.x) < 360)
          .sort((a, b2) => Math.abs(a.x - this.x) - Math.abs(b2.x - this.x))[0];
        const gx = foe ? foe.x : Phaser.Math.Clamp(this.x + this.facing * 230, minX + 50, maxX - 50);
        this.scene.fx.playAnim(gx, GROUND_Y + 6, fxSeq("fx_ice_monolith", 8), {
          originY: 1,
          blendMode: Phaser.BlendModes.NORMAL,
          scale: 0.72,
          endScale: 0.88,
          duration: 420,
        });
        this.scene.fx.heavyImpact(gx, GROUND_Y - 35, this.pal, 0.95);
        this.scene.areaHit(this, gx, GROUND_Y - 65, 115, {
          damage: Math.round(dmg * 0.75),
          dir: this.facing,
          knock: 140,
          launch: 390,
          status: { kind: "slow", time: 2.5 },
          shatterBonus: true,
          heavy: true,
          color: b.color,
          source: this,
        });
      }
    } else if (b.archetype === "scythe") {
      // Void Reaper: Wide scythe sweeps PULL targets inward; Hit 3 heals +4 HP per hit!
      this.scene.fx.playAnim(fxX + this.facing * 12, fxY, fxSeq("fx_void_rift", 8), {
        scale: finisher ? 0.66 : 0.44,
        endScale: finisher ? 0.86 : 0.56,
        rotation: tilt * this.facing,
        duration: 210,
        depth: DEPTH.fx + 3,
        alpha: 0.9,
      });
      hitOpts.pull = finisher ? 185 : 135;
      hitOpts.knock = 0;
      if (finisher) {
        hitOpts.lifesteal = 4;
        hitOpts.launch = 260;
        this.scene.fx.heavyImpact(tipMidX, fxY, this.pal, 0.92);
      }
    }

    if (finisher) {
      this.scene.fx.dust(this.x, this.facing, 1.25);
      this.scene.fx.impactBurst(this.x + this.facing * range * 0.82, fxY, this.pal, 0.84);
      if (!this.onGround && (b.archetype !== "flurry" || this.coreEffects.hasSlam)) {
        this.coreEffects.armSlam();
        this.vy = Math.max(this.vy, 760);
      }
    }

    if (finisher) hitOpts.damage *= this.coreEffects.finisherDamage;
    hitOpts.flow = this.scene.combatSys.flow.action("J");
    if (this.dashCut) {
      hitOpts.dashStrike = true;
      hitOpts.heavy = true;
      hitOpts.damage *= 1.24;
      this.scene.fx.impactBurst(fxX, fxY, this.pal, 1.08);
    }
    const counter = this.counterWindow > 0;
    if (counter) {
      hitOpts.damage *= this.coreEffects.counterDamage;
      hitOpts.postureMult = (hitOpts.postureMult ?? 1) * 1.65;
      hitOpts.heavy = true;
    }
    const hits = this.scene.meleeHit(this, rect, hitOpts, this.airChain ? (target) => {
      if (!this.basicTarget || Math.abs(target.x - this.x) < Math.abs(this.basicTarget.x - this.x)) this.basicTarget = target;
    } : undefined);
    if (this.dashCut && this.onGround && this.basicTarget && !this.basicTarget.dead) {
      this.dashLift = { target: this.basicTarget, time: 0.31 };
    }
    if (counter && hits > 0) {
      this.counterWindow = 0;
      this.scene.fx.impactBurst(fxX, fxY, this.pal, 1.05);
      this.scene.fx.label(this.x, this.y - this.bodyH - 18, "PHẢN KÍCH", "#ffc276");
    }
    if (hits > 0) this.gainEnergy((b.archetype === "flurry" ? 5 : 4) * hits);
    this.coreEffects.basic(hits, finisher, !this.onGround);
  }

  private clearAerial(keepLink = false) {
    this.airStep = 0;
    this.airConfirmed = 0;
    this.airFloat = 0;
    this.airTarget = undefined;
    this.basicTarget = undefined;
    this.airSkills.clear();
    this.airRoute.length = 0;
    this.airRouteTarget = undefined;
    this.airCredit = 0;
    if (!keepLink) {
      this.aerialLink = undefined;
      this.dashLift = undefined;
      this.dashEntry = 0;
    }
  }

  private nextAerialSkill() {
    for (const action of this.buffer.keys()) {
      if (action !== "skill1" && action !== "skill2") continue;
      if (this.airSkills.has(action) || !this.canUse(action)) continue;
      const move = aerialSkill(this.skinId, action);
      if (move) return { move, skill: this.skill(action), slot: action };
    }
  }

  private useAerialSkill(technique: AerialTechnique) {
    const { slot, skill, move } = technique;
    this.take(slot);
    this.spendSkill(slot, skill, skill.cost);
    this.airSkills.add(slot);
    const aim = resolveSkillAim(this.scene, this, skill, this.takeSkillAim(slot), move);
    this.startAerial(move, false, { ...technique, laneCounterToken: this.scene.combatSys.laneCounterFor(this)?.token }, aim);
    sfx.skillWindup(this.def.element, slot);
    this.scene.events.emit("skillCast", this, slot, { ...skill, name: move.name });
    return true;
  }

  private tryAerialSkill() {
    if (this.onGround || !this.airChain || this.airStep >= 3) return false;
    const technique = this.nextAerialSkill();
    return !!technique && this.useAerialSkill(technique);
  }

  private tryDashLift() {
    const target = this.dashLift?.target;
    if (!this.onGround || !target || target.dead || this.jumpsLeft <= 0 || Math.abs(target.cx - this.cx) > 230) return false;
    const technique = this.nextAerialSkill();
    if (!technique) return false;
    this.clearAerial();
    this.take("jump");
    this.launchJump(target);
    this.airStep = this.airConfirmed = 1;
    this.airRoute.push("J");
    this.airRouteTarget = target;
    this.scene.fx.ring(target.cx, target.cy, this.activePal.light, 105, 240, 0.68);
    return this.useAerialSkill(technique);
  }

  private startAerial(strike: AerialStrike, dash: boolean, technique?: AerialTechnique, aim?: SkillAim) {
    this.airStep += 1;
    this.comboStep = this.airStep;
    this.airStrike = strike;
    this.airTechnique = technique;
    this.basicTarget = undefined;
    this.queuedBasic = false;
    this.dashCut = dash;
    const speed = this.coreEffects.attackSpeed;
    this.setState("attack", strike.duration / speed);
    this.meleeAt = this.motionReleaseAt = strike.windup / speed;
    if (technique && aim?.target) this.airTarget = aim.target;
    const target = this.airTarget;
    if (aim?.direction) this.facing = aim.direction;
    else if (technique && target && !target.dead && Math.abs(target.x - this.x) > 6) this.facing = target.x < this.x ? -1 : 1;
    const distance = target && !target.dead && (!aim || (target.x - this.x) * this.facing >= -16)
      ? (target.x - this.x) * this.facing : undefined;
    const gap = technique?.move.shape === "rush" ? 44 : 62;
    const force = strike.push + (dash ? 110 : 0);
    const push = distance === undefined ? force : Math.min(force, Math.max(0, distance - gap) / (this.meleeAt + 0.06));
    this.vx = this.facing * push;
    this.skinRig?.blendIntoStrike();
    this.impulse(1.06, 0.94);
    if (!technique) sfx.comboSwing(this.airStep, this.def.element);
  }

  private doAerialStrike(strike: AerialStrike) {
    const step = this.airStep;
    const finisher = step === 3;
    const technique = this.airTechnique;
    const shape = technique?.move.shape;
    const range = strike.reach + (this.dashCut ? 24 : 0);
    const fromX = this.x;
    const focus = this.airTarget;
    const aimed = focus && !focus.dead && (focus.x - fromX) * this.facing >= -16
      && Math.abs(focus.x - fromX) < range && Math.abs(focus.cy - this.cy) < 140 ? focus : undefined;
    if (shape === "cross" && aimed) {
      const [min, max] = this.scene.arenaBounds();
      this.x = Phaser.Math.Clamp(aimed.x + this.facing * 67, min + this.bodyW * 0.5, max - this.bodyW * 0.5);
      this.facing = Math.sign(aimed.x - this.x) || -this.facing;
      this.vx = this.facing * 105;
      this.afterimages.emitIntermediate(fromX, this.y, this.x, this.y, this.sprite.texture.key, this.sprite.frame.name,
        this.activePal.main, this.sprite.scaleX, this.sprite.scaleY, this.sprite.rotation, 3, this.sprite.flipX, this.sprite.originX, 1, 0.38);
    }
    const rect = new Phaser.Geom.Rectangle(
      this.facing > 0 ? this.x - 21 : this.x - range + 21, this.y - this.bodyH + 8, range, this.bodyH + 23,
    );
    if (technique) {
      sfx.skillCast(this.def.element, technique.slot);
      aerialSkillSwing(this.scene, this, technique.move, aimed?.cx ?? this.cx + this.facing * strike.reach * 0.57,
        aimed?.cy ?? this.cy, fromX);
    } else {
      aerialSwing(this.scene, this, strike, step, this.dashCut);
    }
    this.impulse(finisher ? 1.17 : 1.10, finisher ? 0.88 : 0.95);
    const blade = this.def.basic;
    const baseDamage = technique ? technique.skill.damage * technique.move.scale : blade.combo[step - 1];
    const damage = baseDamage * (finisher ? this.coreEffects.finisherDamage * 1.13 : 1)
      * (this.dashCut ? 1.18 : 1) * (this.counterWindow > 0 ? this.coreEffects.counterDamage : 1);
    const key = technique?.slot === "skill1" ? "K" : technique ? "L" : "J";
    const aerialFollowup = key !== "J" && this.airConfirmed === step - 1 && this.airRoute[0] === "J";
    const hits = this.scene.meleeHit(this, rect, {
      damage, dir: this.facing, color: this.activePal.main, heavy: !!technique || finisher || this.dashCut || this.counterWindow > 0,
      knock: finisher ? 110 : 68, pull: shape === "well" ? 178 : this.skinId === "bloodmoon" && step > 1 ? 76 : undefined,
      status: technique?.skill.status ?? (finisher ? blade.finisherStatus : undefined),
      postureMult: this.skinId === "tideforge" ? 1.35 : 1,
      ionMark: shape === "rail" ? 4 : undefined,
      flow: this.scene.combatSys.flow.action(key, aerialFollowup),
      laneCounterToken: technique?.laneCounterToken,
      dashStrike: this.dashCut && key === "J",
    }, (target) => {
      if (!this.basicTarget || target === this.airTarget ||
        (this.basicTarget !== this.airTarget && Math.abs(target.x - this.x) < Math.abs(this.basicTarget.x - this.x))) this.basicTarget = target;
    });
    const target = this.basicTarget;
    if (hits > 0 && target) {
      if (this.airConfirmed === step - 1) {
        if (step === 1) this.airRouteTarget = target;
        else if (this.airRouteTarget !== target) this.airRouteTarget = undefined;
        this.airConfirmed = step;
        this.airRoute.push(key);
        this.airCredit += technique?.skill.cost ?? 0;
      }
      this.airTarget = target;
      this.counterWindow = 0;
      if (!technique) this.gainEnergy(hits * (finisher ? 7 : 4));
      this.airFloat = finisher ? 0.17 : 0.15;
      this.vy = shape === "rise" || shape === "burst" ? -335
        : finisher ? Math.min(this.vy, -190) : Phaser.Math.Clamp(this.vy, -360, -205);
      if (target instanceof Enemy) target.juggle(strike.lift);
      aerialContact(this.scene, this, target, step, this.dashCut);
      if (finisher && this.airConfirmed === 3) {
        this.aerialLink = {
          target, x: target.cx, y: target.cy, time: 0.72, credit: this.airCredit,
          route: [...this.airRoute], sameTarget: this.airRouteTarget === target,
          bossPhase: target === this.scene.boss ? this.scene.boss?.phase : undefined,
        };
        if (this.holdsBossFinisher(target)) this.aerialLink.time = 1.9;
        this.scene.combatSys.addStyle(135, "aerial-combo");
      }
    }
    if (technique) this.coreEffects.releaseSkill(technique.slot);
    else this.coreEffects.basic(hits, finisher, true);
  }

  private planCast(slot: AimSlot, skill: SkillDef, bufferedAim?: SkillAimInput, link?: AerialLink) {
    const weakPoints = this.scene.combatSys.weakPoints;
    const manual = bufferedAim === "auto" ? undefined : bufferedAim;
    if (link && manual?.direction && link.target === weakPoints.forHero(this)?.boss
      && (link.target.cx - this.cx) * manual.direction < -24) link = undefined;
    const aim = link ? undefined : resolveSkillAim(this.scene, this, skill, bufferedAim);
    const weakPointStrike = slot === "ultimate" ? weakPoints.prepare(this, skill, link ? manual : aim, link?.target) : undefined;
    const credit = Math.max(link?.credit ?? 0, weakPointStrike ? WEAK_POINT_CREDIT : 0);
    const cost = Math.max(0, skill.cost - credit);
    return { link, aim, weakPointStrike, cost };
  }

  private tryCast(slot: AimSlot, aerialLink?: AerialLink) {
    const bufferedAim = this.takeSkillAim(slot);
    const skill = this.skill(slot);
    if (this.cooldowns[slot] > 0) return;
    const { link, aim, weakPointStrike, cost } = this.planCast(slot, skill, bufferedAim, aerialLink);
    if (this.energy < cost) {
      this.scene.fx.label(this.x, this.y - 170, "Thiếu năng lượng", "#9fb3c8");
      return;
    }
    this.spendSkill(slot, skill, cost);
    if (weakPointStrike) this.scene.combatSys.weakPoints.reserve(this, weakPointStrike);
    if (aim?.direction) this.facing = aim.direction;
    if (link) {
      this.aerialLink = undefined;
      this.airFloat = 0.26;
      this.vx *= 0.21;
      this.vy = Math.min(this.vy, -72);
    }
    if (slot === "ultimate") this.overdriveTimer = 6.0;
    const isBlastKind =
      skill.kind === "projectile" ||
      skill.kind === "railbeam" ||
      skill.kind === "fan_volley" ||
      skill.kind === "gravity_well" ||
      skill.kind === "boomerang";
    this.castAnim = slot === "ultimate" || !isBlastKind ? "ult" : "blast";
    this.castUltimate = slot === "ultimate";
    this.castSlot = slot;
    const windup = slot === "ultimate" ? link ? LINKED_ULTIMATE_WINDUP : 0.32 : 0.085;
    if (
      skill.kind === "charge" ||
      skill.kind === "eruption_wave" ||
      skill.kind === "aegis_wall" ||
      skill.kind === "fissure_spires" ||
      skill.kind === "worldbreaker"
    ) {
      this.superArmor = Math.max(this.superArmor, 0.24);
    }
    const finisher = slot === "ultimate" ? aerialFinisherFor(this.skinId, link?.route) : undefined;
    this.pendingCast = {
      slot, skill, at: windup, link, aim,
      finisher: link && finisher ? prepareAerialFinisher(this.scene, this, link, finisher) : undefined,
      laneCounterToken: slot === "ultimate" ? undefined : this.scene.combatSys.laneCounterFor(this)?.token,
      weakPointStrike,
    };
    this.setState("cast", windup + (slot === "ultimate" ? 0.35 : 0.24));
    this.motionReleaseAt = windup;
    if (link || this.airChain && slot !== "ultimate") this.skinRig?.blendIntoStrike();
    this.impulse(0.96, 1.045);
    this.scene.fx.spell({
      phase: "gather", element: this.def.element, kind: skill.kind, skinId: this.skinId,
      x: this.cx, y: this.cy, facing: this.facing, palette: this.activePal, ultimate: slot === "ultimate",
      duration: slot === "ultimate" ? 520 : 148,
    });
    if (slot === "ultimate") {
      this.invuln = Math.max(this.invuln, 0.9);
      this.scene.ultimateIntro(this, skill, !!link, finisher);
    } else {
      sfx.skillWindup(this.def.element, slot);
      voice.playSkill(this.def.id);
      this.scene.events.emit("skillCast", this, slot, skill);
    }
    if (this.onGround) this.vx = 0;
    else this.vy = Math.min(this.vy, 0);
  }

  private spendSkill(slot: Exclude<SkillSlot, "basic">, skill: SkillDef, cost: number) {
    this.energy -= cost;
    this.cooldowns[slot] = skill.cooldown * (slot === "ultimate" ? 1 : this.mods.cooldown * this.coreEffects.skillRecovery);
  }

  /** Used by timed motion skills (Phantom Cuts, Charge, Eclipse, Rising, Blink). */
  enterSweep(duration: number, invuln = duration + 0.2, basicAt?: number) {
    this.setState("sweep", duration);
    this.sweepBasicAt = basicAt;
    this.invuln = Math.max(this.invuln, invuln);
  }

  endSweep() {
    this.setState("free", 0);
    this.vx = 0;
  }

  beginBossSetCast(duration: number, impactAt: number, facing: number) {
    this.pendingCast = undefined;
    this.finisherPose = undefined;
    this.clearAerial();
    this.vx = this.vy = 0;
    this.facing = facing;
    this.setState("setUltimate", duration);
    this.motionReleaseAt = impactAt;
    this.invuln = Math.max(this.invuln, 0.1);
  }

  endBossSetCast() {
    if (this.state === "setUltimate") this.setState("free", 0);
  }

  prepareFinisherPose(id: AerialFinisher["id"], dir: number, beat: Phaser.Time.TimerEvent) {
    this.finisherPose = { id, dir, beat };
  }

  releaseFinisherPose(id: AerialFinisher["id"]) {
    if (this.finisherPose?.id !== id) return;
    this.finisherPose.afterHit = 0;
    this.render(0);
  }

  private sampleFinisher() {
    const state = this.finisherPose;
    if (!state) return;
    const cue = FINISHER_CINEMATICS[state.id];
    if (this.dead || this.locked || this.isStunned() || this.state === "hurt" || this.state === "dash" ||
      this.state === "attack" || (this.state === "cast" && !this.castUltimate) ||
      (state.afterHit === undefined ? state.beat.getProgress() >= 1 : state.afterHit >= cue.recovery)) {
      this.finisherPose = undefined;
      return;
    }
    return sampleFinisherPose(cue, state.afterHit === undefined ? state.beat.getProgress() : state.afterHit / cue.recovery,
      state.afterHit !== undefined, state.dir);
  }

  protected override capDamage(damage: number) {
    return this.coreEffects.incomingDamage(this.equipmentEffects.mitigateDamage(damage));
  }

  protected onHurt(hit: Hit, dealt: number) {
    this.coreEffects.afterHurt();
    if (this.guardTimer > 0 || this.superArmor > 0) {
      sfx.parry();
      this.scene.fx.clashSpark(this.cx + this.facing * 24, this.cy, this.facing);
      this.scene.fx.number(this.cx, this.y - 160, dealt, this.pal.light);
      this.gainEnergy(5);
      return;
    }
    sfx.hurt();
    voice.playHurt(this.def.id);
    this.scene.fx.number(this.cx, this.y - 160, dealt, 0xff5a6a);
    this.gainEnergy(3);
    this.coreEffects.cancelSlam();
    this.facing = -hit.dir || this.facing;
    if (this.state !== "cast" || dealt > 20) {
      this.pendingCast = undefined;
      this.clearAerial();
      this.hitstun = 0.28;
      this.setState("hurt", 0.28);
    }
    this.invuln = 0.45;
    this.scene.onHeroHurt(this, dealt);
  }

  protected die() {
    this.dead = true;
    this.hp = 0;
    this.setState("down", 0.34);
    this.counterWindow = 0;
    this.clearAerial();
    this.reviveTimer = 8;
    this.vy = -500;
    this.status = {};
    this.scene.onHeroDown(this);
  }

  revive(hpRatio: number) {
    this.dead = false;
    this.hp = Math.max(1, Math.round(this.maxHp * hpRatio));
    this.invuln = 2;
    this.clearAerial();
    this.setState("free", 0);
    this.scene.fx.ring(this.x, this.y - 70, this.def.color, 140);
    this.scene.fx.label(this.x, this.y - 180, "HỒI SINH!", "#9ff8ff");
  }

  private updateDown(dt: number) {
    this.physics(dt, 6);
    if (this.scene.mode === "coop" && this.scene.anyHeroAlive()) {
      this.reviveTimer -= dt;
      if (this.reviveTimer <= 0) this.revive(0.5);
    }
  }

  private animationFrames(prefix: string) {
    const cached = this.poseCounts.get(prefix);
    if (cached !== undefined) return cached;
    for (const count of POSE_FRAME_COUNTS[prefix]) {
      const key = heroKey(this.def.id, `${prefix}_${count}` as HeroPose, this.skinId);
      if (hasTex(this.scene, key)) {
        this.poseCounts.set(prefix, count);
        return count;
      }
    }
    if (this.skinId !== "default") {
      for (const count of POSE_FRAME_COUNTS[prefix]) {
        if (hasTex(this.scene, heroKey(this.def.id, `${prefix}_${count}` as HeroPose))) {
          this.poseCounts.set(prefix, count);
          return count;
        }
      }
    }
    this.poseCounts.set(prefix, 1);
    return 1;
  }

  private resolvePose(walkFrames: number, touchdown: boolean): HeroPose {
    if (this.rigSkinKey) return "idle";
    const progress = Phaser.Math.Clamp(this.stateTime / Math.max(0.05, this.stateDuration), 0, 0.999);
    const step = (prefix: string, count: number, t = progress): HeroPose =>
      `${prefix}_${1 + Math.min(count - 1, Math.floor(t * count))}` as HeroPose;

    if (this.dead || this.state === "hurt") return step("hit_reaction", this.animationFrames("hit_reaction"));
    if (this.state === "dash") return step("dash", this.animationFrames("dash"), Math.pow(progress, 0.8));
    if (this.state === "sweep") return step("dash", this.animationFrames("dash"), (this.stateTime % 0.24) / 0.24);
    if (this.state === "attack") {
      const prefix = `attack_c${Math.min(3, Math.max(1, this.comboStep))}`;
      const count = this.animationFrames(prefix);
      const impact = count >= 6 ? 3 : 2;
      const hold = this.comboStep === this.def.basic.combo.length ? 0.055 : 0.032;
      return `${prefix}_${actionFrame(this.stateTime, this.stateDuration, this.motionReleaseAt, count, impact, hold)}` as HeroPose;
    }
    if (this.state === "cast" || this.state === "setUltimate") {
      const big = this.castUltimate || this.state === "setUltimate";
      const prefix = big || this.castAnim === "ult" ? "cast_ult" : "attack_blast";
      const count = this.animationFrames(prefix);
      const impact = count >= 8 ? prefix === "cast_ult" ? 5 : 4 : prefix === "cast_ult" ? 3 : 2;
      return `${prefix}_${actionFrame(this.stateTime, this.stateDuration, this.motionReleaseAt, count, impact, big ? 0.072 : 0.042)}` as HeroPose;
    }
    if (!this.onGround || touchdown) {
      const frame = jumpFrame(this.animationFrames("jump"), this.anim.airAge, this.vy, GROUND_Y - this.y, this.onGround);
      return `jump_${frame}` as HeroPose;
    }
    if (this.walking) return step("walk", walkFrames, this.anim.stride);
    const idleFrames = this.animationFrames("idle");
    const cycle = idleFrames * (idleFrames === 8 ? 0.115 : 0.072);
    return step("idle", idleFrames, (this.anim.clock % cycle) / cycle);
  }

  /** Kick the squash/stretch spring; it settles back to 1 on its own. */
  impulse(sx: number, sy: number) {
    this.anim.sx = sx;
    this.anim.sy = sy;
    this.anim.vx = 0;
    this.anim.vy = 0;
  }

  override applyHitstopShake(dt: number) {
    const shaking = this.hitShake > 0 && !this.dead;
    super.applyHitstopShake(dt);
    if (shaking) this.sprite.x += this.anim.offset;
    this.skinRig?.syncTransform();
  }

  private render(dt: number) {
    const a = this.anim;
    const grounded = this.onGround;
    const traveled = dt > 0 ? Math.abs(this.x - this.prevX) : 0;
    const speed = traveled / Math.max(dt, 0.001);
    const running = dt === 0 ? this.walking
      : Boolean(this.rigSkinKey || this.hasWalk) && grounded && this.state === "free" && speed > (this.walking ? 14 : 29);
    this.walking = running;
    a.clock += dt;
    a.launchAge += dt;
    a.landingAge += dt;
    this.dashReleaseAge += dt;
    this.locomotionCues.update(dt);
    if (grounded) a.airAge = 0;
    else a.airAge += dt;

    if (grounded && !a.wasGround && !this.dead) {
      a.landingPower = unit((a.prePhysicsVy - 100) / 850);
      a.landingAge = 0;
      this.impulse(1 + 0.13 * a.landingPower, 1 - 0.13 * a.landingPower);
      if (this.locomotion && a.landingPower > 0.22) {
        this.locomotionCues.mark("land", this.x, GROUND_Y - 2, this.facing, a.landingPower);
      }
      if (a.landingPower >= 0.18 && !this.locomotion) {
        const power = 0.37 + 0.5 * a.landingPower;
        this.scene.fx.dust(this.x, 1, power);
        this.scene.fx.dust(this.x, -1, power);
      }
    }
    a.wasGround = grounded;

    const sxSpring = settleScale(a.sx, a.vx, dt);
    const sySpring = settleScale(a.sy, a.vy, dt);
    a.sx = sxSpring.value;
    a.vx = sxSpring.velocity;
    a.sy = sySpring.value;
    a.vy = sySpring.velocity;

    // Advance the stride by distance traveled, so both a hard stop and the arena edge hold the boots still.
    const strideLength = this.bodyH * (this.locomotion?.stride ?? (this.def.basic.archetype === "warhammer" ? 1.22 : 1.34));
    if (running && traveled > 0) {
      a.stride = (a.stride + traveled / strideLength) % 1;
      const stepHalf = Math.floor(a.stride * 2);
      if (stepHalf !== a.lastStepHalf) {
        a.lastStepHalf = stepHalf;
        const bootX = this.x + this.facing * (stepHalf === 0 ? 21 : 12);
        const power = unit(speed / this.speed);
        if (this.locomotion && power > 0.3) this.locomotionCues.mark("step", bootX, GROUND_Y - 1, this.facing, power * 0.75);
        if (!this.locomotion && power > 0.36) this.scene.fx.dust(bootX, this.facing, 0.42 + 0.24 * power);
        if (this.index === 0 || this.scene.mode !== "pk") sfx.step(this.def.id === "obsidian_warden" || this.locomotion?.style === "furnace");
      }
    }
    a.runWeight = expDecay(a.runWeight, running ? unit(speed / this.speed) : 0, 22, dt);

    const touchdown = this.state === "free" && a.landingAge < 0.056 && a.landingPower > 0.46;
    const frames = this.rigSkinKey ? 1 : this.animationFrames("walk");
    const pose = this.resolvePose(frames, touchdown);
    const key = this.poseKey(pose);
    const poseFamily = this.state === "free" || this.state === "dash" ? pose.replace(/_\d+$/, "") : "";
    const turnTarget = !this.skinRig && this.state === "free" && speed > 50 ? Math.sign(this.vx) || this.facing : this.facing;
    a.turn = expDecay(a.turn, turnTarget, this.skinRig ? this.locomotion?.turnRate ?? 30 : 25, dt);
    const finisher = this.equipmentEffects.bossUltimate?.pose ?? this.sampleFinisher();
    const sign = finisher?.facing ?? (this.state === "free" ? Math.sign(a.turn) || this.facing : this.facing);
    const flip = (sign < 0) !== artFacesLeft(key);

    a.poseFade = Math.max(0, a.poseFade - dt);
    if (this.rigSkinKey || this.dead || !poseFamily) {
      a.poseFade = 0;
    } else if (a.lastKey && a.poseFamily && (a.poseFamily !== poseFamily || this.sprite.flipX !== flip)) {
      this.locomotionBlend.setTexture(this.sprite.texture.key, this.sprite.frame.name)
        .setOrigin(this.sprite.originX, this.sprite.originY).setFlipX(this.sprite.flipX);
      a.poseFade = POSE_BLEND;
    }
    a.poseFamily = poseFamily;

    if (key !== a.lastKey) {
      if (hasTex(this.scene, key)) setTex(this.sprite, key);
      a.lastKey = key;
    }

    const turnScale = 0.88 + 0.12 * Math.abs(a.turn);
    const ax = this.rigSkinKey ? heroRigAnchor(key) : anchorX(key);
    this.sprite.setFlipX(flip).setOrigin(flip ? 1 - ax : ax, 1);

    const t = a.clock;
    const motion = readHeroMotion({
      state: this.state,
      time: this.stateTime,
      length: this.stateDuration,
      releaseAt: this.motionReleaseAt,
      combo: this.comboStep,
      finisher: this.comboStep === this.def.basic.combo.length,
      facing: this.facing,
      run: grounded ? a.runWeight : 0,
      vxFraction: Phaser.Math.Clamp(this.vx / this.speed, -1.4, 1.4),
      vy: this.vy,
      grounded,
      launch: grounded ? 0 : Math.exp(-a.launchAge * 19),
      landing: grounded ? Math.exp(-a.landingAge * 16) * a.landingPower : 0,
      rigged: Boolean(this.rigSkinKey),
      ultimate: this.castUltimate || this.state === "setUltimate",
    });
    const pivot = this.locomotionCues.pivot;
    const travel = this.locomotion && (this.state === "free" || this.state === "dash")
      ? readLocomotion(this.locomotion, motion, a.stride, this.state === "dash" ? this.stateTime / DASH_TIME : undefined,
        this.dashReleaseAge, pivot ? pivot.age / this.locomotion.pivotTime : 1, pivot?.power ?? 0)
      : undefined;
    const striking = motion.attack || motion.cast;
    const travelLean = travel ? travel.lean * this.facing : 0;
    const aerialLean = this.airStrike ? this.airStrike.tilt * this.facing * (motion.impact * 0.22 - motion.anticipation * 0.10) : 0;
    a.lean = expDecay(a.lean, motion.lean + travelLean + aerialLean, striking ? 33 : 18, dt);
    a.offset = expDecay(a.offset, motion.offset, striking ? 38 : 20, dt);
    a.stretchY = expDecay(a.stretchY, 1 + Math.min(0.058, Math.abs(this.vy) * 0.000063), 23, dt);
    const breathe = (running ? Math.cos(a.stride * Math.PI * 4) : Math.sin(t * 3)) * 0.012;
    const yOff = -motion.apex * 1.4 - (travel?.lift ?? 0) * this.bodyH * 0.25 - (finisher?.lift ?? 0);
    const dip = travel?.bodyDip ?? 0;
    const pivotWidth = 1 - (travel?.pivot ?? 0) * 0.16;
    const sx = this.scaleFactor * a.sx * motion.width * (1 - breathe * 0.5 + dip * 0.17 + (finisher?.width ?? 0)) * turnScale * pivotWidth / Math.sqrt(a.stretchY);
    const sy = this.scaleFactor * a.sy * motion.height * (1 + breathe - dip * 0.63 + (finisher?.height ?? 0)) * a.stretchY;
    const groundedTilt = grounded && !this.dead ? this.skinRig ? 0.34 : 0.65 : 1;
    this.sprite
      .setPosition(this.x + a.offset + (finisher?.shift ?? 0) * sign, this.y + yOff)
      .setScale(sx, sy)
      .setRotation(a.lean * groundedTilt + (finisher?.tilt ?? 0) * sign);
    this.renderCommon();

    const baseAlpha =
      this.invuln > 0 && !this.dead && !finisher && this.dashReleaseAge > 0.09 && this.state !== "dash" && this.state !== "sweep" && this.state !== "cast"
        ? 0.55 + Math.sin(this.scene.time.now / 35) * 0.35
        : this.dead
        ? 0.55
        : 1;

    this.sprite.setAlpha(baseAlpha);
    this.locomotionBlend.setVisible(a.poseFade > 0 && this.flashTime <= 0);
    if (this.locomotionBlend.visible) {
      const transition = unit(a.poseFade / POSE_BLEND);
      this.locomotionBlend.setPosition(this.sprite.x, this.sprite.y)
        .setScale(sx, sy).setRotation(this.sprite.rotation).setAlpha(0.32 * transition * transition * baseAlpha);
    }
    if (this.flashTime <= 0 && !this.isStunned() && !this.isSlowed()) {
      this.sprite.clearTint();
    }

    if (this.skinRig) {
      const camera = this.scene.cameras.main.worldView;
      const yaw = !finisher && (this.state === "free" || this.state === "dash")
        ? a.turn * (artFacesLeft(key) ? -1 : 1) : flip ? -1 : 1;
      this.skinRig.update(motion, a.stride, strideLength, t, dt, this.x >= camera.x - 180 && this.x <= camera.right + 180,
        yaw, finisher ? undefined : travel, finisher);
    }

    if (this.skinId === "legendary" && !this.dead && this.flashTime <= 0) {
      if (hasTex(this.scene, key)) setTex(this.blendSprite, key);
      const pulseSheen = 0.08 + 0.05 * Math.sin(this.scene.time.now / 180);
      this.blendSprite
        .setVisible(true)
        .setFlipX(flip)
        .setOrigin(flip ? 1 - ax : ax, 1)
        .setPosition(this.sprite.x, this.sprite.y)
        .setScale(sx, sy)
        .setRotation(this.sprite.rotation)
        .setTint(this.pal.light)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(pulseSheen * baseAlpha);
    } else if (this.blendSprite.visible) {
      this.blendSprite.setVisible(false);
    }

    this.ribbonStrength = this.dead || this.locked ? 0 : this.state === "dash" ? unit(speed / (DASH_SPEED * 0.88))
      : this.state === "free" && !grounded ? 0.52 * Math.exp(-a.launchAge * 6)
        : running ? 0.22 * unit((speed - 110) / 250) : 0;
    const ribbonY = this.y - (this.locomotion?.trail.offset ?? 52);
    this.travelRibbon.update(this.x, ribbonY, this.ribbonStrength, dt);
    this.drawProceduralRig(t, yOff, grounded, ribbonY);

    const activeLight = motion.impact * 0.75 + motion.anticipation * 0.35;
    if (striking && !this.dead && activeLight > 0.12) {
      const wx = this.sprite.x + this.facing * (32 + 11 * motion.impact);
      const wy = this.sprite.y - this.bodyH * (0.43 + 0.09 * motion.anticipation);
      this.weaponGlow?.setVisible(true).setPosition(wx, wy).setScale(0.28 + 0.29 * activeLight).setAlpha(activeLight);
    } else {
      this.weaponGlow?.setVisible(false);
    }

    if (this.scene.combo >= 15 && !this.dead) {
      const pulse = 1.4 + Math.sin(this.scene.time.now / 110) * 0.2;
      this.comboAura
        ?.setVisible(true)
        .setPosition(this.cx, this.cy)
        .setTint(this.pal.main)
        .setScale(pulse * (this.bodyW / 110), pulse * (this.bodyH / 110))
        .setAlpha(0.45);
    } else {
      this.comboAura?.setVisible(false);
    }

    if (this.hexShield) {
      this.hexShield.setPosition(this.x + this.facing * 32, this.y - 84);
      const pulse = 0.52 + 0.14 * Math.sin(this.scene.time.now / 260);
      this.hexShield.setScale(pulse, pulse).setAlpha(this.dead ? 0 : 0.24 + 0.12 * pulse);
    }
  }

  /** Draws continuous 60FPS procedural sub-rig layers behind and in front of the sprite. */
  private drawProceduralRig(t: number, yOff: number, grounded: boolean, ribbonY: number) {
    const back = this.energyScarf;
    const front = this.armorOverlayGfx;
    back.clear();
    front.clear();
    const camLeft = this.scene.cameras.main.scrollX;
    if (this.dead || this.x < camLeft - 140 || this.x > this.scene.cameras.main.worldView.right + 140) return;

    const dir = this.facing;
    const main = this.pal.main;
    const light = this.pal.light;

    // 0. Subtle Floating Legendary Skin Aura Orbs (since real painted skin armor/wings/capes live inside sprites!)
    this.drawHeroAndSkinWings(t, yOff, dir, main, light, this.skinId);

    // 1. Subtle Ambient Ground Rim-Light under boots (softened so wet deck reflection leads cleanly)
    const hRatio = Math.max(0.2, 1 - Math.max(0, GROUND_Y - this.y) / 380);
    const accent = this.counterWindow > 0 ? 0xffc276 : main;
    const rimPulse = (0.16 + 0.04 * Math.sin(t * 4.2)) * hRatio;
    back.fillStyle(accent, rimPulse * 0.38);
    back.fillEllipse(this.x, GROUND_Y + 2, this.bodyW * hRatio, 13 * hRatio);
    back.fillStyle(accent, rimPulse);
    back.fillEllipse(this.x, GROUND_Y + 2, this.bodyW * 0.72 * hRatio, 4 * hRatio);

    const style = this.locomotion?.style;
    this.travelRibbon.draw(back, this.x, ribbonY, this.ribbonStrength, main, light, style);
    if (style) this.locomotionCues.draw(back, style, this.pal);
    else if (grounded && this.anim.landingAge < 0.23 && this.anim.landingPower > 0.22) {
      const progress = this.anim.landingAge / 0.23;
      const radius = this.bodyW * (0.48 + progress * 1.03) * (0.7 + this.anim.landingPower * 0.3);
      const fade = this.anim.landingPower * (1 - progress) ** 2;
      back.lineStyle(5, main, fade * 0.26).strokeEllipse(this.x, GROUND_Y - 2, radius, 7 + progress * 14);
      back.lineStyle(1.45, light, fade * 0.72).strokeEllipse(this.x, GROUND_Y - 2, radius, 7 + progress * 14);
    }

    // 0. Guard / Super-Armor hexagonal shield shimmer
    const coreShield = this.coreEffects.shieldTime > 0;
    if (this.superArmor > 0 || this.guardTimer > 0 || coreShield) {
      front.lineStyle(2.6, coreShield ? 0x9cf0b7 : this.guardTimer > 0 ? 0xffd07a : main, 0.72);
      front.strokeCircle(this.cx, this.cy, this.guardTimer > 0 || coreShield ? 64 : 56);
      if (coreShield) front.lineStyle(1, 0xe3ffef, 0.48).strokeCircle(this.cx, this.cy, 69);
    }

    // 4. Subtle Periodic Diagonal Visor Glint Streak once every ~2.4s
    const glintPhase = (t * 0.42) % 1;
    if (glintPhase < 0.22) {
      const p = glintPhase / 0.22;
      const vx = this.x + dir * 10 + (p - 0.5) * 20 * dir;
      const vy = this.y - 142 + yOff;
      front.lineStyle(2.2, 0xffffff, (1 - Math.abs(p - 0.5) * 2) * 0.85);
      front.beginPath();
      front.moveTo(vx - 5, vy - 4);
      front.lineTo(vx + 5, vy + 4);
      front.strokePath();
    }
  }

  private drawHeroAndSkinWings(
    t: number,
    yOff: number,
    _dir: number,
    main: number,
    light: number,
    skinId: ArmorSkinId,
  ) {
    if (skinId !== "legendary") return;
    const back = this.energyScarf;
    const cy = this.y - 96 + yOff;
    for (let i = 0; i < 4; i += 1) {
      const a = t * 2.3 + (i * Math.PI) / 2;
      const ox = this.x + Math.cos(a) * 44;
      const oy = cy + Math.sin(a * 1.4) * 24;
      back.fillStyle(main, 0.36);
      back.fillCircle(ox, oy, 5.2);
      back.fillStyle(light, 0.85);
      back.fillCircle(ox, oy, 2.2);
    }
  }

  override destroy() {
    this.skinRig?.destroy();
    this.blendSprite.destroy();
    this.locomotionBlend.destroy();
    this.hexShield?.destroy();
    this.energyScarf.destroy();
    this.armorOverlayGfx.destroy();
    this.weaponGlow?.destroy();
    this.afterimages.destroy();
    this.smearArc.destroy();
    this.comboAura?.destroy();
    super.destroy();
  }
}
