import Phaser from "phaser";
import { DEPTH, GROUND_Y, type SkillSlot } from "../config/constants";
import { baseMods, type HeroMods } from "../config/content";
import type { HeroDef, SkillDef } from "../config/heroes";
import { getSelectedSkin, getSkinDef } from "../config/heroes";
import { addImg, anchorX, artFacesLeft, hasTex, heroKey, setTex, textureHeight, type HeroPose } from "../systems/assets";
import { ACTIONS, type Action, type Controls } from "../systems/controls";
import { getDifficultyModifiers } from "../systems/difficulty";
import { PALETTE, type Palette } from "../systems/Fx";
import { AfterimageRingBuffer, expDecay, ProceduralSmearArc } from "../systems/motionSynth";
import type { ArmorCore } from "../systems/armorCores";
import { sfx } from "../systems/sfx";
import { voice } from "../systems/voice";
import { castSkill } from "../systems/skills";
import type { GameScene } from "../scenes/GameScene";
import { Actor, type Hit } from "./Actor";

type State = "free" | "attack" | "cast" | "dash" | "hurt" | "sweep" | "down";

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

const BUFFER = 0.22;
const DASH_TIME = 0.18;
const DASH_SPEED = 1150;
const JUMP_SPEED = 1000;

export class Hero extends Actor {
  readonly team = "hero" as const;
  energy = 30;
  score = 0;
  kills = 0;
  mods: HeroMods = baseMods();
  cooldowns: Record<SkillSlot | "dash", number> = { basic: 0, skill1: 0, skill2: 0, ultimate: 0, dash: 0 };
  equippedCores: ArmorCore[] = [];
  state: State = "free";
  locked = false;
  reviveTimer = 0;
  private stateTime = 0;
  private stateDuration = 0;
  private castPose: HeroPose = "attack_blast";
  private castAnim: "blast" | "ult" = "blast";
  private pendingCast?: { slot: SkillSlot; skill: SkillDef; at: number };
  private comboStep = 0;
  private comboWindow = 0;
  private queuedBasic = false;
  private meleeAt = -1;
  private jumpsLeft: number;
  private buffer = new Map<Action, number>();
  private scaleFactor: number;
  private ghostTimer = 0;
  private readonly pal: Palette;
  private readonly hasWalk: boolean;
  // Procedural animation state: spring-driven squash/stretch, smoothed lean, bob and turn.
  private anim = { sx: 1, sy: 1, vx: 0, vy: 0, lean: 0, turn: 1, stride: 0, bob: 0, dust: 0, wasGround: true, lastKey: "" };
  readonly afterimages: AfterimageRingBuffer;
  readonly smearArc: ProceduralSmearArc;
  private subFrameSprite: Phaser.GameObjects.Image;
  private blendSprite: Phaser.GameObjects.Image;
  private comboAura?: Phaser.GameObjects.Image;
  private hexShield?: Phaser.GameObjects.Image;
  private energyScarf: Phaser.GameObjects.Graphics;
  private armorOverlayGfx: Phaser.GameObjects.Graphics;
  private weaponGlow?: Phaser.GameObjects.Image;
  overdriveTimer = 0;

  constructor(
    scene: GameScene,
    x: number,
    readonly def: HeroDef,
    readonly index: 0 | 1,
    readonly controls: Controls,
    hpOverride?: number,
  ) {
    super(scene, x, heroKey(def.id, "idle"), hpOverride ?? def.hp, HERO_BODY_BY_ID[def.id] ?? { w: 84, h: 168 }, DEPTH.hero + index);
    const targetH = HERO_HEIGHT_BY_ID[def.id] ?? 178;
    this.scaleFactor = targetH / textureHeight(heroKey(def.id, "idle"));
    this.jumpsLeft = def.jumps;
    this.pal = PALETTE[def.element];
    this.hasWalk = hasTex(scene, heroKey(def.id, "walk_1"));
    this.facing = index === 0 ? 1 : -1;
    this.applyMods();
    const upEnergy = (this.mods.energyGain - 1) * 100;
    this.energy = 30 + Math.max(0, Math.round(upEnergy));
    this.afterimages = new AfterimageRingBuffer(scene, DEPTH.hero - 1);
    this.smearArc = new ProceduralSmearArc(scene);
    this.subFrameSprite = addImg(scene, x, this.y, heroKey(def.id, "idle")).setDepth(DEPTH.hero + index).setVisible(false);
    this.blendSprite = addImg(scene, x, this.y, heroKey(def.id, "idle")).setDepth(DEPTH.hero + index).setVisible(false);
    this.comboAura = scene.add.image(0, 0, "glow").setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.hero - 1).setVisible(false);
    this.energyScarf = scene.add.graphics().setDepth(DEPTH.hero + index - 1);
    this.energyScarf.setBlendMode(Phaser.BlendModes.ADD);
    this.armorOverlayGfx = scene.add.graphics().setDepth(DEPTH.hero + index + 1);
    this.armorOverlayGfx.setBlendMode(Phaser.BlendModes.ADD);
    this.weaponGlow = scene.add.image(0, 0, "core").setScale(0.45).setTint(this.pal.main).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.hero + index + 2).setVisible(false);
  }

  get speed() {
    return this.def.speed * this.mods.speed * (this.isSlowed() ? 0.6 : 1);
  }

  get alive() {
    return !this.dead;
  }

  maxHpTotal() {
    return this.def.hp + this.mods.maxHp;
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

  gainEnergy(amount: number) {
    this.energy = Math.min(100, this.energy + amount * this.mods.energyGain);
  }

  heal(amount: number) {
    if (this.dead) return;
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  skill(slot: Exclude<SkillSlot, "basic">) {
    return this.def.skills[slot];
  }

  canUse(slot: Exclude<SkillSlot, "basic">) {
    const s = this.skill(slot);
    return this.cooldowns[slot] <= 0 && this.energy >= s.cost;
  }

  /** Runs every frame, including hitstop frames, so presses during freeze-frames aren't lost. */
  readInput() {
    this.controls.poll();
    if (this.locked || this.dead) return;
    for (const a of ACTIONS) if (this.controls.just(a)) this.buffer.set(a, BUFFER);
  }

  update(dt: number) {
    this.capturePrevTransform();
    this.afterimages.update(dt);
    this.smearArc.update(dt);
    if (this.overdriveTimer > 0) this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);

    this.tickTimers(dt);
    this.stateTime += dt;
    for (const k of Object.keys(this.cooldowns) as (SkillSlot | "dash")[]) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt);
    for (const [a, t] of this.buffer) {
      if (t - dt <= 0) this.buffer.delete(a);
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
      if (this.state !== "hurt") this.setState("free", 0);
      this.vx *= 0.8;
    } else {
      this.think();
    }

    if (this.onGround) this.jumpsLeft = this.def.jumps;
    const friction = this.state === "free" ? 0 : 7;
    this.physics(dt, this.state === "dash" || this.state === "sweep" ? 0 : friction);

    const disp = Math.hypot(this.x - this.prevX, this.y - this.prevY);
    if (disp > 10 && (this.state === "dash" || this.state === "sweep" || this.overdriveTimer > 0)) {
      this.afterimages.emitIntermediate(
        this.prevX,
        this.prevY,
        this.x,
        this.y,
        this.sprite.texture.key,
        this.sprite.frame?.name,
        this.pal.main,
        this.sprite.scaleX,
        this.sprite.scaleY,
        this.sprite.rotation,
        3,
        this.sprite.flipX,
        this.sprite.originX,
        this.sprite.originY,
        0.44,
        0.2,
      );
    } else if (this.state === "free" && Math.abs(this.vx) > this.def.speed * 0.72) {
      this.ghostTimer -= dt;
      if (this.ghostTimer <= 0) {
        this.ghostTimer = 0.052;
        this.afterimages.push(
          this.prevX,
          this.prevY,
          this.sprite.texture.key,
          this.sprite.frame?.name,
          this.pal.main,
          this.sprite.scaleX,
          this.sprite.scaleY,
          this.sprite.rotation,
          0.18,
          this.sprite.flipX,
          this.sprite.originX,
          this.sprite.originY,
          0.13,
        );
        if (this.scene.textures.exists("streak")) {
          const wy = this.y - 34 - Math.random() * 88;
          const wisp = this.scene.add
            .image(this.x - this.facing * 18, wy, "streak")
            .setTint(Math.random() < 0.4 ? 0xffffff : this.pal.light)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setScale(0.44 + Math.random() * 0.25, 0.24)
            .setAlpha(0.48)
            .setDepth(DEPTH.hero - 1);
          this.scene.tweens.add({
            targets: wisp,
            x: wisp.x - this.facing * (46 + Math.random() * 34),
            scaleX: 0.1,
            alpha: 0,
            duration: 180,
            ease: "Quad.easeOut",
            onComplete: () => wisp.destroy(),
          });
        }
      }
    } else {
      this.ghostTimer = 0;
    }

    this.render(dt);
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
  }

  private think() {
    const done = this.stateTime >= this.stateDuration;
    switch (this.state) {
      case "hurt":
        if (this.buffer.has("ultimate")) {
          this.tryCast("ultimate");
        }
        if (this.hitstun <= 0) this.setState("free", 0);
        return;
      case "dash":
        this.vy = 0;
        if (done) {
          this.vx *= 0.3;
          this.setState("free", 0);
        }
        return;
      case "sweep":
        return; // driven by the ultimate timeline in skills.ts
      case "attack":
        if (this.meleeAt >= 0 && this.stateTime >= this.meleeAt) {
          this.meleeAt = -1;
          this.doMelee();
        }
        if (this.meleeAt < 0 && this.stateTime >= 0.09) {
          if (this.take("skill1")) {
            this.tryCast("skill1");
            return;
          }
          if (this.take("skill2")) {
            this.tryCast("skill2");
            return;
          }
        }
        if (this.take("basic")) this.queuedBasic = true;
        if (this.tryDash()) return;
        if (done) {
          if (this.queuedBasic && this.comboStep < 3) this.startBasic();
          else this.setState("free", 0);
        }
        return;
      case "cast":
        if (this.pendingCast && this.stateTime >= this.pendingCast.at) {
          const { slot, skill } = this.pendingCast;
          this.pendingCast = undefined;
          castSkill(this.scene, this, slot, skill);
        }
        if (!this.pendingCast && this.stateTime >= 0.14 && this.take("ultimate")) {
          this.tryCast("ultimate");
          return;
        }
        if (this.stateTime >= 0.15 && this.tryDash()) return;
        if (done) this.setState("free", 0);
        return;
      case "free":
        this.freeMove();
    }
  }

  private freeMove() {
    const dir = (this.controls.down("right") ? 1 : 0) - (this.controls.down("left") ? 1 : 0);
    const target = dir * this.speed;
    const accel = this.onGround ? (dir === 0 ? 17 : 23) : 13;
    if (dir !== 0 && dir !== this.facing && this.onGround && Math.abs(this.vx) > 155) {
      // Crisp kinetic turn-pivot skid spark + echo
      this.scene.fx.dust(this.x, -dir, 0.95);
      if (this.scene.textures.exists("shock_wave")) {
        this.scene.fx.ring(this.x, GROUND_Y - 3, this.pal.light, 64, 180, 0.34, "shock_wave");
      }
      this.afterimages.push(
        this.x,
        this.y,
        this.sprite.texture.key,
        this.sprite.frame?.name,
        this.pal.light,
        this.sprite.scaleX,
        this.sprite.scaleY,
        this.sprite.rotation,
        0.3,
        this.sprite.flipX,
        this.sprite.originX,
        this.sprite.originY,
        0.15,
      );
      this.impulse(0.94, 1.06);
    }
    this.vx += (target - this.vx) * Math.min(1, accel * this.scene.dt);
    if (dir !== 0) this.facing = dir;

    if (this.take("jump") && this.jumpsLeft > 0) {
      const air = !this.onGround;
      this.jumpsLeft -= 1;
      this.vy = -JUMP_SPEED * (air ? 0.86 : 1);
      this.y = Math.min(this.y, GROUND_Y - 1);
      this.impulse(0.84, 1.2);
      sfx.jump();
      this.afterimages.push(
        this.x,
        this.y,
        this.sprite.texture.key,
        this.sprite.frame?.name,
        this.pal.main,
        this.sprite.scaleX,
        this.sprite.scaleY,
        this.sprite.rotation,
        0.34,
        this.sprite.flipX,
        this.sprite.originX,
        this.sprite.originY,
        0.18,
      );
      if (air) {
        this.scene.fx.ring(this.x, this.y - 10, this.pal.light, 96, 260, 0.42, this.scene.textures.exists("magic_sigil") ? "magic_sigil" : "ring");
        if (this.scene.textures.exists("blade_crescent")) {
          const gust = this.scene.add
            .image(this.x, this.y - 18, "blade_crescent")
            .setTint(this.pal.main)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setRotation(Math.PI * 0.5)
            .setScale(0.32, 0.22)
            .setAlpha(0.8)
            .setDepth(DEPTH.fx + 1);
          this.scene.tweens.add({
            targets: gust,
            y: gust.y + 26,
            scaleX: 0.54,
            alpha: 0,
            duration: 210,
            ease: "Cubic.easeOut",
            onComplete: () => gust.destroy(),
          });
        }
        this.scene.fx.particles(this.x, this.y - 10, "streak", {
          speed: { min: 130, max: 280 }, angle: { min: 60, max: 120 }, lifespan: 230,
          scale: { start: 0.52, end: 0 }, color: [0xffffff, this.pal.light, this.pal.main], blendMode: Phaser.BlendModes.ADD, rotate: 90,
        }, 7);
      } else {
        this.scene.fx.dust(this.x, 1, 0.82);
        this.scene.fx.dust(this.x, -1, 0.82);
        if (this.scene.textures.exists("shock_wave")) {
          this.scene.fx.ring(this.x, GROUND_Y - 3, this.pal.main, 78, 210, 0.3, "shock_wave");
        }
      }
    }
    if (this.tryDash()) return;

    this.comboWindow -= this.scene.dt;
    if (this.comboWindow <= 0) this.comboStep = 0;

    if (this.take("ultimate")) this.tryCast("ultimate");
    else if (this.take("skill2")) this.tryCast("skill2");
    else if (this.take("skill1")) this.tryCast("skill1");
    else if (this.take("basic")) {
      if (this.comboStep >= 3) this.comboStep = 0;
      this.startBasic();
    }
  }

  private tryDash() {
    if (!this.take("dash") || this.cooldowns.dash > 0) return false;
    const dir = (this.controls.down("right") ? 1 : 0) - (this.controls.down("left") ? 1 : 0);
    if (dir !== 0) this.facing = dir;
    this.cooldowns.dash = 0.55 * this.mods.dashCooldown;
    this.invuln = Math.max(this.invuln, (DASH_TIME + 0.06) * getDifficultyModifiers().dodgeWindowMult);
    this.vx = this.facing * DASH_SPEED;
    this.vy = 0;
    this.queuedBasic = false;
    this.setState("dash", DASH_TIME);
    this.impulse(1.25, 0.82);
    this.scene.fx.dust(this.x, this.facing, 1.2);
    if (this.scene.textures.exists("shock_wave")) {
      this.scene.fx.ring(this.x, this.cy, this.pal.light, 86, 220, 0.55, "shock_wave");
    }
    if (this.scene.textures.exists("blade_wave")) {
      const wake = this.scene.add
        .image(this.x + this.facing * 26, this.cy, "blade_wave")
        .setTint(this.pal.main)
        .setFlipX(this.facing < 0)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(0.42, 0.36)
        .setAlpha(0.75)
        .setDepth(DEPTH.fx + 2);
      this.scene.tweens.add({
        targets: wake,
        x: this.x + this.facing * 135,
        scaleX: 0.72,
        alpha: 0,
        duration: 180,
        ease: "Cubic.easeOut",
        onComplete: () => wake.destroy(),
      });
    }
    for (const ms of [25, 65, 110]) {
      this.scene.time.delayedCall(ms, () => {
        if (!this.dead && this.state === "dash") {
          this.scene.fx.afterimage(this.sprite, ms === 65 ? this.pal.light : this.pal.main, 0.42, 200);
        }
      });
    }
    sfx.dash();
    return true;
  }

  private startBasic() {
    this.queuedBasic = false;
    this.comboStep += 1;
    this.comboWindow = 0.55;
    const b = this.def.basic;
    this.setState("attack", b.interval + (this.comboStep === 3 ? 0.14 : 0.06));
    this.meleeAt = 0.05;
    if (this.onGround) this.vx = this.facing * (this.comboStep === 3 ? 360 : 180);
    else this.vy = Math.min(this.vy, -120);
    sfx.comboSwing(this.comboStep, this.def.element);
    if (this.comboStep === 3 || (this.comboStep === 1 && Math.random() < 0.35)) {
      voice.playKiai(this.comboStep, this.def.id);
    }
    this.impulse(1.1, 0.94);
  }

  private doMelee() {
    const b = this.def.basic;
    const finisher = this.comboStep === 3;
    const range = b.range * (finisher ? 1.28 : 1.05);
    const rect = new Phaser.Geom.Rectangle(this.facing > 0 ? this.x - 10 : this.x - range + 10, this.y - 150, range, 140);
    const step = this.comboStep;
    const tilt = step === 1 ? -0.24 : step === 2 ? 0.24 : -0.22;
    const fxX = this.x + this.facing * range * 0.46;
    const fxY = this.y - 88;

    // 60-240Hz Procedural Weapon Smear Arc synchronized with every combo strike!
    const smearR = range * (finisher ? 0.72 : 0.6);
    const sAng = this.facing > 0 ? (step === 2 ? 0.68 : -1.05) : (step === 2 ? Math.PI - 0.68 : Math.PI + 1.05);
    const eAng = this.facing > 0 ? (step === 2 ? -0.92 : 0.78) : (step === 2 ? Math.PI + 0.92 : Math.PI - 0.78);
    this.smearArc.trigger(this.x + this.facing * 20, fxY, this.facing, smearR, sAng, eAng, this.pal);

    this.scene.fx.slash(fxX, fxY, this.facing, this.pal, {
      scale: finisher ? 1.72 : step === 2 ? 1.34 : 1.2,
      tilt,
      sweep: finisher ? 0.92 : 0.74,
      duration: finisher ? 280 : 210,
      thin: step === 1,
      cross: finisher,
    });

    // Per-hero bespoke weapon trail accent on every swing (not only finisher!)
    const tipMidX = this.x + this.facing * range * 0.68;
    switch (this.def.element) {
      case "plasma":
        this.scene.fx.sparks(tipMidX, fxY, this.pal.light, this.facing, finisher ? 14 : 7, 560, 42);
        break;
      case "fire":
        this.scene.fx.embers(tipMidX, fxY, this.pal, finisher ? 18 : 8, 36);
        break;
      case "volt":
        this.scene.fx.lightning(this.x + this.facing * 18, fxY - 12, tipMidX, fxY + (step === 2 ? -18 : 16), this.pal.light, finisher ? 1.2 : 0.75, 1, 140);
        break;
      case "wind":
        if (this.scene.textures.exists("blade_wave")) {
          const wArc = this.scene.add
            .image(fxX, fxY, "blade_wave")
            .setTint(this.pal.light)
            .setFlipX(this.facing < 0)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setScale(0.42, 0.36)
            .setRotation(tilt * this.facing)
            .setDepth(DEPTH.fx + 3);
          this.scene.tweens.add({ targets: wArc, x: fxX + this.facing * 55, scaleX: 0.68, alpha: 0, duration: 170, onComplete: () => wArc.destroy() });
        }
        break;
      case "earth":
        if (this.scene.textures.exists("shock_wave")) {
          this.scene.fx.ring(tipMidX, GROUND_Y - 4, this.pal.main, finisher ? 130 : 76, 200, 0.35, "shock_wave");
        }
        break;
      case "cryo":
        this.scene.fx.shards(tipMidX, fxY, this.pal, finisher ? 12 : 5, 420);
        break;
      case "void":
        if (this.scene.textures.exists("blade_crescent")) {
          const vSlash = this.scene.add
            .image(fxX + this.facing * 14, fxY, "blade_crescent")
            .setTint(0xd946ef)
            .setFlipX(this.facing < 0)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setScale(finisher ? 0.62 : 0.46)
            .setRotation(tilt * this.facing)
            .setAlpha(0.75)
            .setDepth(DEPTH.fx + 3);
          this.scene.tweens.add({ targets: vSlash, scale: vSlash.scaleX * 1.25, alpha: 0, duration: 200, onComplete: () => vSlash.destroy() });
        }
        break;
    }

    if (finisher) {
      this.scene.fx.dust(this.x, this.facing, 1.3);
      this.scene.fx.castSigil(this.x, this.cy, this.pal, 0.88, 360, false);
      const tipX = this.x + this.facing * range * 0.82;
      switch (this.def.element) {
        case "plasma":
          this.scene.fx.impactBurst(tipX, fxY, this.pal, 0.82);
          break;
        case "fire":
          this.scene.fx.playAnim(tipX, GROUND_Y + 6, ["fx_fire_vortex_1", "fx_fire_vortex_2", "fx_fire_vortex_3", "fx_fire_vortex_4", "fx_fire_vortex_5", "fx_fire_vortex_6", "fx_fire_vortex_7", "fx_fire_vortex_8"], {
            originY: 1, flipX: this.facing < 0, scale: 1.05, endScale: 1.35, duration: 300,
          });
          this.scene.fx.groundScorch(tipX, this.pal.main, 0.9, 750);
          break;
        case "volt":
          this.scene.fx.lightning(this.cx, fxY, tipX + this.facing * 45, fxY, this.pal.light, 1.15, 2, 190);
          break;
        case "wind":
          this.scene.fx.playAnim(tipX, GROUND_Y + 6, ["fx_wind_tornado_1", "fx_wind_tornado_2", "fx_wind_tornado_3", "fx_wind_tornado_4", "fx_wind_tornado_5", "fx_wind_tornado_6", "fx_wind_tornado_7", "fx_wind_tornado_8"], {
            originY: 1, scale: 0.95, endScale: 1.22, duration: 290,
          });
          break;
        case "earth":
          this.scene.fx.playAnim(tipX, GROUND_Y + 6, ["fx_earth_spire_1", "fx_earth_spire_2", "fx_earth_spire_3", "fx_earth_spire_4", "fx_earth_spire_5", "fx_earth_spire_6", "fx_earth_spire_7", "fx_earth_spire_8"], {
            originY: 1, blendMode: Phaser.BlendModes.NORMAL, scale: 0.96, endScale: 1.15, duration: 420,
          });
          this.scene.fx.groundScorch(tipX, this.pal.main, 1.05, 850);
          break;
        case "cryo":
          this.scene.fx.screenShatter(tipX, fxY, this.pal, 9, 130);
          break;
        case "void":
          this.scene.fx.playAnim(tipX, fxY, ["fx_void_rift_1", "fx_void_rift_2", "fx_void_rift_3", "fx_void_rift_4", "fx_void_rift_5", "fx_void_rift_6", "fx_void_rift_7", "fx_void_rift_8"], {
            scale: 0.95, endScale: 1.25, duration: 280,
          });
          this.scene.fx.screenShatter(tipX, fxY, this.pal, 8, 125);
          break;
      }
      if (!this.onGround) this.vy = Math.max(this.vy, 900);
    }
    const hits = this.scene.meleeHit(this, rect, {
      damage: b.combo[this.comboStep - 1],
      dir: this.facing,
      knock: finisher ? (this.onGround ? 480 : 260) : 140,
      launch: finisher ? (this.onGround ? 420 : 0) : 0,
      color: b.color,
      status: finisher ? b.finisherStatus : undefined,
      source: this,
    });
    if (hits > 0) this.gainEnergy(4 * hits);
    if (this.overdriveTimer > 0) {
      const pStyle = this.def.element === "earth" ? "earth" : this.def.element === "fire" ? "fire" : this.def.element === "volt" ? "volt" : "plasma";
      this.scene.spawnProjectile({
        owner: this,
        x: this.x + this.facing * 40,
        y: this.cy,
        vx: this.facing * 750,
        vy: 0,
        size: 20,
        color: this.pal.main,
        pierce: 2,
        style: pStyle,
        hit: { damage: 28, dir: this.facing, knock: 240, color: this.pal.main, heavy: true },
      });
    }
  }

  private tryCast(slot: Exclude<SkillSlot, "basic">) {
    const skill = this.skill(slot);
    if (this.cooldowns[slot] > 0) return;
    if (this.energy < skill.cost) {
      this.scene.fx.label(this.x, this.y - 170, "Thiếu năng lượng", "#9fb3c8");
      return;
    }
    this.energy -= skill.cost;
    this.cooldowns[slot] = skill.cooldown * (slot === "ultimate" ? 1 : this.mods.cooldown);
    if (slot === "ultimate") this.overdriveTimer = 6.0;
    this.castPose = skill.kind === "projectile" ? "attack_blast" : skill.kind === "sweep" || skill.kind === "burst" ? "attack_slash" : "attack_blast";
    this.castAnim = slot === "ultimate" || skill.kind !== "projectile" ? "ult" : "blast";
    const windup = slot === "ultimate" ? 0.32 : 0.08;
    this.pendingCast = { slot, skill, at: windup };
    this.setState("cast", windup + (slot === "ultimate" ? 0.35 : 0.24));
    this.impulse(0.9, 1.1);
    if (slot === "ultimate") {
      this.invuln = Math.max(this.invuln, 0.9);
      this.scene.ultimateIntro(this, skill);
    } else {
      sfx.skillCast(this.def.element, slot);
      voice.playSkill(this.def.id);
      this.scene.events.emit("skillCast", this, slot, skill);
    }
    if (this.onGround) this.vx = 0;
    else this.vy = Math.min(this.vy, 0);
  }

  /** Used by the Emerald Mirage ultimate. */
  enterSweep(duration: number) {
    this.setState("sweep", duration);
    this.invuln = duration + 0.2;
  }

  endSweep() {
    this.setState("free", 0);
    this.vx = 0;
  }

  protected onHurt(hit: Hit, dealt: number) {
    sfx.hurt();
    voice.playHurt(this.def.id);
    this.scene.fx.number(this.cx, this.y - 160, dealt, 0xff5a6a);
    this.gainEnergy(3);
    this.facing = -hit.dir || this.facing;
    if (this.state !== "cast" || dealt > 20) {
      this.pendingCast = undefined;
      this.hitstun = 0.28;
      this.setState("hurt", 0.28);
    }
    this.invuln = 0.45;
    this.scene.onHeroHurt(this, dealt);
  }

  protected die() {
    this.dead = true;
    this.hp = 0;
    this.state = "down";
    this.reviveTimer = 8;
    this.vy = -500;
    this.status = {};
    this.scene.onHeroDown(this);
  }

  revive(hpRatio: number) {
    this.dead = false;
    this.hp = Math.max(1, Math.round(this.maxHp * hpRatio));
    this.invuln = 2;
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

  private resolveFrame(): { pose: HeroPose; nextPose: HeroPose; frac: number } {
    const pState = Phaser.Math.Clamp(this.stateTime / Math.max(0.05, this.stateDuration), 0, 0.999);
    const stepFrac = (prefix: string, count: number, u: number) => {
      const f = u * Math.max(1, count - 1);
      const i = Math.min(count - 1, Math.floor(f));
      const j = Math.min(count - 1, i + 1);
      return {
        pose: `${prefix}_${i + 1}` as HeroPose,
        nextPose: `${prefix}_${j + 1}` as HeroPose,
        frac: f - i,
      };
    };
    const loopFrac = (prefix: string, count: number, phase: number) => {
      const i = ((Math.floor(phase) % count) + count) % count;
      const j = (i + 1) % count;
      return {
        pose: `${prefix}_${i + 1}` as HeroPose,
        nextPose: `${prefix}_${j + 1}` as HeroPose,
        frac: phase - Math.floor(phase),
      };
    };

    if (this.dead || this.state === "hurt") return stepFrac("hit_reaction", 4, pState);
    if (this.state === "dash") return stepFrac("dash", 6, pState);
    if (this.state === "sweep") return loopFrac("dash", 6, (this.stateTime / 0.24) * 6);
    if (this.state === "attack") {
      const c = Math.min(3, Math.max(1, this.comboStep));
      const cFrames = hasTex(this.scene, heroKey(this.def.id, `attack_c${c}_6` as HeroPose)) ? 6 : 4;
      return stepFrac(`attack_c${c}`, cFrames, pState);
    }
    if (this.state === "cast") {
      const prefix = this.castAnim === "ult" ? "cast_ult" : "attack_blast";
      return stepFrac(prefix, 8, pState);
    }
    if (!this.onGround) {
      const u = Phaser.Math.Clamp((this.vy + 700) / 1450, 0, 0.999);
      const jFrames = hasTex(this.scene, heroKey(this.def.id, "jump_8" as HeroPose)) ? 8 : 6;
      return stepFrac("jump", jFrames, u);
    }
    if (this.hasWalk && Math.abs(this.vx) > 22) {
      const wFrames = hasTex(this.scene, heroKey(this.def.id, "walk_24" as HeroPose)) ? 24 : 16;
      return loopFrac("walk", wFrames, this.anim.stride);
    }
    const iFrames = hasTex(this.scene, heroKey(this.def.id, "idle_16" as HeroPose)) ? 16 : 8;
    return loopFrac("idle", iFrames, this.scene.time.now / 72);
  }

  private pose(): HeroPose {
    return this.resolveFrame().pose;
  }

  /** Kick the squash/stretch spring; it settles back to 1 on its own. */
  impulse(sx: number, sy: number) {
    this.anim.sx = sx;
    this.anim.sy = sy;
    this.anim.vx = 0;
    this.anim.vy = 0;
  }

  private render(dt: number) {
    const a = this.anim;
    const grounded = this.onGround;
    const speed = Math.abs(this.vx);
    const running = grounded && speed > 22 && (this.state === "free" || this.state === "hurt");

    // Landing squash + dust.
    if (grounded && !a.wasGround && !this.dead) {
      this.impulse(1.22, 0.78);
      this.scene.fx.dust(this.x, 1, 0.7);
      this.scene.fx.dust(this.x, -1, 0.7);
      this.scene.fx.ring(this.x, GROUND_Y - 4, this.pal.main, 100, 260, 0.25);
    }
    a.wasGround = grounded;

    // Critically damped-ish spring toward scale 1.
    const k = 520;
    const c = 26;
    a.vx += ((1 - a.sx) * k - a.vx * c) * dt;
    a.vy += ((1 - a.sy) * k - a.vy * c) * dt;
    a.sx += a.vx * dt;
    a.sy += a.vy * dt;

    // Stride advances briskly at high frame cadence from the very first step (never freezes on startup).
    if (running) a.stride += Math.max(19.5, speed / 7.8) * dt;
    else if (speed < 10) a.stride = 0;

    const { pose, nextPose, frac } = this.resolveFrame();
    const key = heroKey(this.def.id, pose);
    if (key !== a.lastKey) {
      if (hasTex(this.scene, key)) setTex(this.sprite, key);
      const prevGroup = a.lastKey.replace(/_\d+$/, "");
      const curGroup = key.replace(/_\d+$/, "");
      if (prevGroup !== curGroup && !pose.startsWith("walk") && !pose.startsWith("idle")) {
        this.impulse(a.sx * 1.04, a.sy * 0.97);
      }
      a.lastKey = key;
    }

    // Crisp turn transition without squashing weapons into paper-thin sticks.
    a.turn = expDecay(a.turn, this.facing, 36, dt);
    const sign = a.turn >= 0 ? 1 : -1;
    const turnScale = Math.max(0.76, Math.abs(a.turn));

    const ax = anchorX(key);
    const flip = (sign < 0) !== artFacesLeft(key);
    this.sprite.setFlipX(flip).setOrigin(flip ? 1 - ax : ax, 1);

    const t = this.scene.time.now / 1000;
    const walkCycle = (a.stride / 24) * Math.PI * 2;
    const sinW = Math.sin(walkCycle);
    const targetBob = running ? -(sinW * sinW) * 2.2 : 0;
    a.bob = expDecay(a.bob, targetBob, 24, dt);
    const yOff = a.bob;

    let leanTarget = 0;
    let breathe = 0;
    if (running) {
      leanTarget = (this.vx / (this.def.speed * 1.15)) * 0.13 + Math.sin(walkCycle) * 0.02 * this.facing;
      breathe = Math.cos(walkCycle * 2) * 0.022;
      a.dust -= dt;
      if (a.dust <= 0) {
        this.scene.fx.dust(this.x - this.facing * 24, this.facing, 0.42);
        a.dust = 0.14;
      }
    } else if (!grounded && !this.dead) {
      leanTarget = Phaser.Math.Clamp(this.vy / 1400, -0.5, 0.5) * 0.25 * this.facing + (this.vx / 2400);
    } else if (pose.startsWith("idle")) {
      breathe = Math.sin(t * 3) * 0.015;
    } else if (this.state === "dash" || this.state === "sweep") {
      leanTarget = this.facing * 0.15;
    } else if (this.state === "hurt") {
      leanTarget = -this.facing * 0.18;
    }
    if (this.dead) leanTarget = -this.facing * 0.3;
    a.lean = expDecay(a.lean, leanTarget, 16, dt);

    const base = this.scaleFactor;
    // Velocity-driven deformation
    const stretchY = 1 + Math.min(0.25, Math.abs(this.vy) * 0.00015);
    const squashX = 1 / Math.sqrt(stretchY);
    const sx = base * a.sx * squashX * (1 - breathe * 0.5) * turnScale;
    const sy = base * a.sy * stretchY * (1 + breathe) * (this.dead ? 0.9 : 1);
    this.sprite.setPosition(this.x, this.y + yOff).setScale(sx, sy).setRotation(a.lean);
    this.renderCommon();

    const baseAlpha =
      this.invuln > 0 && !this.dead && this.state !== "dash" && this.state !== "sweep" && this.state !== "cast"
        ? 0.55 + Math.sin(this.scene.time.now / 35) * 0.35
        : this.dead
        ? 0.55
        : 1;

    // Keep articulated hero body 100% solid & crisp, plus sub-frame 60-240Hz optical pose blending during walk/idle/jump!
    this.sprite.setAlpha(baseAlpha);
    const activeSkin = getSkinDef();
    const hasSkinTint = this.flashTime <= 0 && !this.isStunned() && !this.isSlowed() && activeSkin.tintTop !== undefined && activeSkin.tintBottom !== undefined;
    if (this.flashTime <= 0 && !this.isStunned() && !this.isSlowed()) {
      if (hasSkinTint) {
        this.sprite.setTint(activeSkin.tintTop!, activeSkin.tintTop!, activeSkin.tintBottom!, activeSkin.tintBottom!);
      } else {
        this.sprite.clearTint();
      }
    }

    const nextKey = heroKey(this.def.id, nextPose);
    const canSubBlend =
      !this.dead &&
      this.flashTime <= 0 &&
      nextKey !== key &&
      frac > 0.04 &&
      (pose.startsWith("walk") || pose.startsWith("idle") || pose.startsWith("jump")) &&
      hasTex(this.scene, nextKey);
    if (canSubBlend) {
      setTex(this.subFrameSprite, nextKey);
      const axNext = anchorX(nextKey);
      this.subFrameSprite
        .setVisible(true)
        .setFlipX(flip)
        .setOrigin(flip ? 1 - axNext : axNext, 1)
        .setPosition(this.x, this.y + yOff)
        .setScale(sx, sy)
        .setRotation(a.lean)
        .setAlpha(baseAlpha * frac * 0.38);
      if (hasSkinTint) {
        this.subFrameSprite.setTint(activeSkin.tintTop!, activeSkin.tintTop!, activeSkin.tintBottom!, activeSkin.tintBottom!);
      } else {
        this.subFrameSprite.clearTint();
      }
    } else if (this.subFrameSprite.visible) {
      this.subFrameSprite.setVisible(false);
    }
    if (activeSkin.sheen && !this.dead) {
      if (hasTex(this.scene, key)) setTex(this.blendSprite, key);
      const pulseSheen = 0.16 + 0.08 * Math.sin(this.scene.time.now / 180);
      this.blendSprite
        .setVisible(true)
        .setFlipX(flip)
        .setOrigin(flip ? 1 - ax : ax, 1)
        .setPosition(this.x, this.y + yOff)
        .setScale(sx, sy)
        .setRotation(a.lean)
        .setTint(activeSkin.sheen)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(pulseSheen * baseAlpha);
    } else if (this.blendSprite.visible) {
      this.blendSprite.setVisible(false);
    }

    // 60FPS Procedural Energy Cape + Front/Back Armor Sub-Rig (Sprint Streaks, Thrusters, Visor Glint, Orbiting Motes)
    this.drawProceduralRig(t, yOff, running, grounded);

    // 2. Weapon Glow streak at hand during attack
    if (this.state === "attack" && !this.dead) {
      const wx = this.x + this.facing * 38;
      const wy = this.y - 70;
      this.weaponGlow?.setVisible(true).setPosition(wx, wy).setScale(0.5 + Math.sin(this.scene.time.now / 80) * 0.15);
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
  private drawProceduralRig(t: number, yOff: number, running: boolean, grounded: boolean) {
    const back = this.energyScarf;
    const front = this.armorOverlayGfx;
    back.clear();
    front.clear();
    const camLeft = this.scene.cameras.main.scrollX;
    if (this.dead || this.x < camLeft - 140 || this.x > camLeft + 1420) return;

    const dir = this.facing;
    const skinId = getSelectedSkin();
    const skinDef = getSkinDef(skinId);
    const nebulaShift = Math.sin(t * 3) > 0 ? 0xc084fc : 0x38bdf8;
    const main = skinId === "nebula" ? nebulaShift : (skinDef.accent ?? this.pal.main);
    const light = skinDef.light ?? this.pal.light;

    // 0. Hero & Armor Skin Back Signatures (Ice Wings, Void Tendrils, Seraph Blades, Chakra Ring)
    this.drawHeroAndSkinWings(t, yOff, dir, main, light, skinId);

    // 1. Ground Bounce Rim-Light on the floor deck
    const hRatio = Math.max(0.2, 1 - Math.max(0, GROUND_Y - this.y) / 380);
    const rimPulse = (0.14 + 0.06 * Math.sin(t * 5.2)) * hRatio;
    back.fillStyle(main, rimPulse);
    back.fillEllipse(this.x, GROUND_Y + 2, 74 * hRatio, 10 * hRatio);

    // 2. Silky High-FPS Wind-Slipstream Lines & Luminous Boot Sparks (replaces legacy flat polygon triangles!)
    if (running || this.state === "dash" || this.state === "sweep" || this.overdriveTimer > 0) {
      const spdRatio = this.state === "dash" || this.state === "sweep" ? 1.35 : Math.min(1, Math.abs(this.vx) / Math.max(1, this.def.speed));
      for (const [kIdx, syOff] of [-22, -62, -106, -138].entries()) {
        const phase = (t * 8.2 + kIdx * 0.27) % 1;
        const env = Math.sin(phase * Math.PI);
        const streakLen = (24 + spdRatio * 34) * (0.55 + 0.45 * env);
        const startX = this.x - dir * (16 + phase * 26);
        const startY = this.y + syOff + yOff + Math.sin(t * 14 + kIdx) * 2;
        back.lineStyle(2.2 - kIdx * 0.25, kIdx % 2 === 0 ? light : main, 0.34 * env * Math.min(1, spdRatio));
        back.beginPath();
        back.moveTo(startX, startY);
        back.lineTo(startX - dir * streakLen, startY + 1.5);
        back.strokePath();
      }
      if (grounded && Math.random() < 0.38 * Math.min(1, spdRatio)) {
        const sparkX = this.x - dir * (8 + Math.random() * 18);
        const sparkY = GROUND_Y - 2 - Math.random() * 8;
        back.fillStyle(light, 0.72);
        back.fillCircle(sparkX, sparkY, 2.0);
      }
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

    // 5. Soft Back-Layer Orbiting Elemental Motes (never obscures front limbs/armor)
    const orbitCy = this.y - 112 + yOff;
    for (let i = 0; i < 3; i += 1) {
      const ang = t * 2.8 + (i * Math.PI * 2) / 3;
      const sx = this.x + Math.cos(ang) * 38;
      const sy = orbitCy + Math.sin(ang) * 14;
      const sz = 4.2;
      const alphaScale = 0.48;
      back.fillStyle(main, alphaScale * 0.45);
      back.fillCircle(sx, sy, sz * 1.45);
      back.fillStyle(light, alphaScale);
      back.fillPoints(
        [
          { x: sx, y: sy - sz },
          { x: sx + sz * 0.65, y: sy },
          { x: sx, y: sy + sz },
          { x: sx - sz * 0.65, y: sy },
        ],
        true,
      );
    }
  }

  private drawHeroAndSkinWings(
    t: number,
    yOff: number,
    dir: number,
    main: number,
    light: number,
    skinId: ReturnType<typeof getSelectedSkin>,
  ) {
    const back = this.energyScarf;
    const front = this.armorOverlayGfx;
    const sx = this.x - dir * 18;
    const sy = this.y - 118 + yOff;

    // Equip-able Procedural Armor Skins (painted sprites already carry each hero's native wings/cloaks/shields!)
    if (skinId === "gold") {
      // Golden Seraph Halo Crown cleanly above helmet crest + Twin Golden Cyber Wing Blades
      const hy = this.y - 178 + yOff + Math.sin(t * 4) * 2;
      front.lineStyle(2.4, 0xfbbf24, 0.85);
      front.strokeEllipse(this.x, hy, 38, 10);
      front.lineStyle(1.2, 0xfff8d6, 0.9);
      front.strokeEllipse(this.x, hy, 30, 7);
      for (const side of [-1, 1]) {
        const spread = 32 + Math.sin(t * 4.5 + side) * 5;
        back.fillStyle(0xfbbf24, 0.42);
        back.fillTriangle(sx, sy, sx + side * spread, sy - 38, sx + side * (spread * 0.55), sy - 10);
        back.lineStyle(1.4, 0xfff8d6, 0.8);
        back.strokeTriangle(sx, sy, sx + side * spread, sy - 38, sx + side * (spread * 0.55), sy - 10);
      }
    } else if (skinId === "blood_moon") {
      // Spinning 6-node Crimson Chakra Ring behind Hero
      const cr = 54;
      const cy = this.y - 110 + yOff;
      back.lineStyle(2.2, 0xff2255, 0.48);
      back.strokeCircle(this.x, cy, cr);
      for (let i = 0; i < 6; i += 1) {
        const a = t * 1.9 + (i * Math.PI) / 3;
        const nx = this.x + Math.cos(a) * cr;
        const ny = cy + Math.sin(a) * cr;
        back.fillStyle(0xff2255, 0.7);
        back.fillCircle(nx, ny, 5.5);
        back.fillStyle(0xffc2d1, 0.9);
        back.fillCircle(nx, ny, 2.5);
      }
    } else if (skinId === "nebula") {
      // Prismatic Holographic Hex Wings pulsing across cyan & amethyst
      for (let i = 0; i < 2; i += 1) {
        const col = i === 0 ? main : 0x38bdf8;
        const wx = sx - dir * (22 + i * 14);
        const wy = sy - 16 + i * 16 + Math.sin(t * 4 + i) * 4;
        const r = 18 - i * 4;
        back.lineStyle(2, col, 0.65);
        back.beginPath();
        for (let k = 0; k <= 6; k += 1) {
          const a = t * 1.4 + (k * Math.PI) / 3;
          const px = wx + Math.cos(a) * r;
          const py = wy + Math.sin(a) * r;
          if (k === 0) back.moveTo(px, py);
          else back.lineTo(px, py);
        }
        back.strokePath();
        back.fillStyle(light, 0.2);
        back.fillCircle(wx, wy, r * 0.6);
      }
    } else if (skinId === "cyber_jade") {
      // Floating Emerald Matrix Cyber-Fins + Digital Diamond Crest
      for (let i = 0; i < 3; i += 1) {
        const wy = sy - 22 + i * 16 + Math.sin(t * 5.2 + i) * 4;
        const wx = sx - dir * (18 + i * 10);
        back.fillStyle(0x10b981, 0.44 - i * 0.08);
        back.fillPoints(
          [
            { x: wx, y: wy - 5 },
            { x: wx - dir * 28, y: wy - 12 },
            { x: wx - dir * 36, y: wy },
            { x: wx - dir * 24, y: wy + 6 },
          ],
          true,
        );
        back.lineStyle(1.4, 0x6ee7b7, 0.85);
        back.lineBetween(wx, wy - 3, wx - dir * 34, wy - 2);
      }
    } else if (skinId === "arctic_zero") {
      // Floating Zero-Kelvin Diamond Snowflake Halo behind shoulders
      const cx = sx - dir * 10;
      const cy = sy - 8;
      for (let i = 0; i < 6; i += 1) {
        const a = t * 1.1 + (i * Math.PI) / 3;
        const tx = cx + Math.cos(a) * 34;
        const ty = cy + Math.sin(a) * 34;
        back.lineStyle(2.0, 0x7dd3fc, 0.68);
        back.lineBetween(cx + Math.cos(a) * 12, cy + Math.sin(a) * 12, tx, ty);
        back.fillStyle(0xffffff, 0.82);
        back.fillCircle(tx, ty, 3.0);
      }
    }
  }

  override destroy() {
    this.subFrameSprite.destroy();
    this.blendSprite.destroy();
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
