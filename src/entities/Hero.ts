import Phaser from "phaser";
import { DEPTH, GROUND_Y, type SkillSlot } from "../config/constants";
import { baseMods, type HeroMods } from "../config/content";
import type { HeroDef, SkillDef } from "../config/heroes";
import { getSelectedSkin, getSkinDef } from "../config/heroes";
import { addImg, anchorX, artFacesLeft, hasTex, heroKey, setTex, textureHeight, type HeroPose } from "../systems/assets";
import { ACTIONS, type Action, type Controls } from "../systems/controls";
import { getDifficultyModifiers } from "../systems/difficulty";
import { fxSeq, PALETTE, type Palette } from "../systems/Fx";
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
  private anim = { sx: 1, sy: 1, vx: 0, vy: 0, lean: 0, turn: 1, stride: 0, lastStepHalf: 0, bob: 0, stretchY: 1, dust: 0, wasGround: true, lastKey: "" };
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
  superArmor = 0;
  guardTimer = 0;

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
    if (this.superArmor > 0) this.superArmor = Math.max(0, this.superArmor - dt);
    if (this.guardTimer > 0) this.guardTimer = Math.max(0, this.guardTimer - dt);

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
      this.pendingCast = undefined;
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
        0.42,
        0.19,
      );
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
          if (this.queuedBasic && this.comboStep < this.def.basic.combo.length) this.startBasic();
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
    const accel = this.onGround ? (dir === 0 ? 15 : 21) : 12;
    if (dir !== 0 && dir !== this.facing && this.onGround && Math.abs(this.vx) > 165) {
      // Natural physical foot-skid dust kick on sharp direction reversal
      this.scene.fx.dust(this.x - dir * 10, -dir, 0.95);
      this.impulse(0.95, 1.04);
    }
    this.vx = expDecay(this.vx, target, accel, this.scene.dt);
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
        this.scene.fx.ring(this.x, this.y - 10, this.pal.light, 96, 260, 0.42, hasTex(this.scene, "fx_arcane_rune") ? "fx_arcane_rune" : "ring");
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
        this.scene.fx.dust(this.x, 1, 0.85);
        this.scene.fx.dust(this.x, -1, 0.85);
      }
    }
    if (this.tryDash()) return;

    this.comboWindow -= this.scene.dt;
    if (this.comboWindow <= 0) this.comboStep = 0;

    if (this.take("ultimate")) this.tryCast("ultimate");
    else if (this.take("skill2")) this.tryCast("skill2");
    else if (this.take("skill1")) this.tryCast("skill1");
    else if (this.take("basic")) {
      if (this.comboStep >= this.def.basic.combo.length) this.comboStep = 0;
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
        .setScale(0.36, 0.3)
        .setAlpha(0.72)
        .setDepth(DEPTH.fx + 2);
      this.scene.tweens.add({
        targets: wake,
        x: this.x + this.facing * 128,
        scaleX: 0.62,
        alpha: 0,
        duration: 175,
        ease: "Cubic.easeOut",
        onComplete: () => wake.destroy(),
      });
    }
    this.scene.fx.playAnim(this.x + this.facing * 14, this.cy, ["fx_blast_anim_1", "fx_blast_anim_2", "fx_blast_anim_3", "fx_blast_anim_4", "fx_blast_anim_5"], {
      flipX: this.facing < 0,
      tint: this.pal.light,
      scale: 0.42,
      endScale: 0.56,
      alpha: 0.62,
      duration: 165,
      depth: DEPTH.fx + 1,
    });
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
    const b = this.def.basic;
    const maxCombo = b.combo.length;
    const finisher = this.comboStep === maxCombo;
    this.comboWindow = 0.56;
    this.setState("attack", b.interval + (finisher ? 0.14 : 0.05));
    this.meleeAt = b.archetype === "warhammer" ? 0.075 : 0.045;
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
      this.vx = this.facing * stepVx;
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
    const b = this.def.basic;
    const step = this.comboStep;
    const maxCombo = b.combo.length;
    const finisher = step === maxCombo;
    const range = b.range * (finisher ? 1.25 : 1.04);
    const dmg = b.combo[Math.min(step - 1, maxCombo - 1)] ?? b.combo[0];
    const rect = new Phaser.Geom.Rectangle(this.facing > 0 ? this.x - 14 : this.x - range + 14, this.y - 154, range, 144);
    const tilt = step % 2 === 1 ? -0.24 : 0.24;
    const fxX = this.x + this.facing * range * 0.46;
    const fxY = this.y - 88;
    const tipMidX = this.x + this.facing * range * 0.72;
    const [minX, maxX] = this.scene.arenaBounds();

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
      if (!this.onGround && b.archetype !== "flurry") this.vy = Math.max(this.vy, 760);
    }

    const hits = this.scene.meleeHit(this, rect, hitOpts);
    if (hits > 0) this.gainEnergy((b.archetype === "flurry" ? 5 : 4) * hits);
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
    const isBlastKind =
      skill.kind === "projectile" ||
      skill.kind === "railbeam" ||
      skill.kind === "fan_volley" ||
      skill.kind === "gravity_well" ||
      skill.kind === "boomerang";
    this.castPose = isBlastKind ? "attack_blast" : "attack_slash";
    this.castAnim = slot === "ultimate" || !isBlastKind ? "ult" : "blast";
    const windup = slot === "ultimate" ? 0.32 : 0.085;
    if (
      skill.kind === "charge" ||
      skill.kind === "eruption_wave" ||
      skill.kind === "aegis_wall" ||
      skill.kind === "fissure_spires" ||
      skill.kind === "worldbreaker"
    ) {
      this.superArmor = Math.max(this.superArmor, 0.24);
    }
    this.pendingCast = { slot, skill, at: windup };
    this.setState("cast", windup + (slot === "ultimate" ? 0.35 : 0.24));
    this.impulse(0.86, 1.14);
    if (slot === "ultimate") {
      this.invuln = Math.max(this.invuln, 0.9);
      this.scene.ultimateIntro(this, skill);
    } else {
      sfx.skillCast(this.def.element, slot);
      voice.playSkill(this.def.id);
      this.scene.fx.castSigil(this.x, this.cy, this.pal, 0.85, 240, false);
      this.scene.fx.flashCore(this.x + this.facing * 26, this.y - 84, 0.72, 110);
      this.scene.events.emit("skillCast", this, slot, skill);
    }
    if (this.onGround) this.vx = 0;
    else this.vy = Math.min(this.vy, 0);
  }

  /** Used by timed motion skills (Phantom Cuts, Charge, Eclipse, Rising, Blink). */
  enterSweep(duration: number, invuln = duration + 0.2) {
    this.setState("sweep", duration);
    this.invuln = Math.max(this.invuln, invuln);
  }

  endSweep() {
    this.setState("free", 0);
    this.vx = 0;
  }

  protected onHurt(hit: Hit, dealt: number) {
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

    // Natural athletic step cadence (~2.5 steps/sec) with realistic ground-dust kick & foley footstep
    if (running) {
      a.stride += (speed / 22.0) * dt;
      const stepHalf = Math.floor(a.stride / 12);
      if (stepHalf !== a.lastStepHalf) {
        a.lastStepHalf = stepHalf;
        const bootX = this.x + this.facing * 20;
        this.impulse(1.02, 0.98);
        this.scene.fx.dust(bootX, this.facing, 0.72);
        if (this.index === 0 || this.scene.mode !== "pk") {
          sfx.step(this.def.id === "obsidian_warden");
        }
      }
    } else if (speed < 12) {
      a.stride = 0;
      a.lastStepHalf = 0;
    }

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
    a.turn = expDecay(a.turn, this.facing, 34, dt);
    const sign = a.turn >= 0 ? 1 : -1;
    const turnScale = Math.max(0.82, Math.abs(a.turn));

    const ax = anchorX(key);
    const flip = (sign < 0) !== artFacesLeft(key);
    this.sprite.setFlipX(flip).setOrigin(flip ? 1 - ax : ax, 1);

    const t = this.scene.time.now / 1000;
    const walkCycle = (a.stride / 24) * Math.PI * 2;
    // Planted stance boot sole is already IK-locked to GROUND_Y inside walk_1..24 with natural hip vault; keep yOff=0 so boots never float!
    const targetBob = 0;
    a.bob = expDecay(a.bob, targetBob, 24, dt);
    const yOff = a.bob;

    let leanTarget = 0;
    let breathe = 0;
    if (running) {
      // Subtle athletic forward poise (2-leg articulated sprites already carry upright running form!)
      leanTarget = (this.vx / (this.def.speed * 1.15)) * 0.028;
      breathe = Math.cos(walkCycle * 2) * 0.012;
    } else if (!grounded && !this.dead) {
      // Heroic upright jump posture: gaze slightly UPWARD on ascent, stay proud & level on descent (NEVER bow head down!)
      leanTarget = this.vy < -60 ? -0.045 * this.facing : 0.012 * this.facing;
    } else if (pose.startsWith("idle")) {
      breathe = Math.sin(t * 3) * 0.015;
    } else if (this.state === "dash" || this.state === "sweep") {
      leanTarget = this.facing * 0.08;
    } else if (this.state === "hurt") {
      leanTarget = -this.facing * 0.14;
    }
    if (this.dead) leanTarget = -this.facing * 0.28;
    a.lean = expDecay(a.lean, leanTarget, 16, dt);

    const base = this.scaleFactor;
    // Silky smoothed vertical velocity stretch without sudden jump snaps
    const targetStretchY = 1 + Math.min(0.075, Math.abs(this.vy) * 0.000065);
    a.stretchY = expDecay(a.stretchY, targetStretchY, 20, dt);
    const stretchY = a.stretchY;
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
    // Keep walk_1..24 100% razor-sharp without ghost-blending fast-moving boots; only sub-blend slow idle breathing!
    const canSubBlend =
      !this.dead &&
      this.flashTime <= 0 &&
      nextKey !== key &&
      frac > 0.04 &&
      pose.startsWith("idle") &&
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

    // 1. Subtle Ambient Ground Rim-Light under boots (softened so wet deck reflection leads cleanly)
    const hRatio = Math.max(0.2, 1 - Math.max(0, GROUND_Y - this.y) / 380);
    const rimPulse = (0.06 + 0.02 * Math.sin(t * 4.2)) * hRatio;
    back.fillStyle(main, rimPulse);
    back.fillEllipse(this.x, GROUND_Y + 2, 56 * hRatio, 7 * hRatio);

    // 2. Aerodynamic Slipstream Wisps ONLY during high-speed Dash / Sweep / Overdrive (keeps normal walk grounded & natural!)
    if (this.state === "dash" || this.state === "sweep" || this.overdriveTimer > 0) {
      const spdRatio = this.state === "dash" || this.state === "sweep" ? 1.25 : 0.72;
      for (const [kIdx, syOff] of [-36, -84, -128].entries()) {
        const phase = (t * 8.6 + kIdx * 0.33) % 1;
        const env = Math.sin(phase * Math.PI);
        const streakLen = (20 + spdRatio * 28) * (0.55 + 0.45 * env);
        const startX = this.x - dir * (18 + phase * 24);
        const startY = this.y + syOff + yOff + Math.sin(t * 14 + kIdx) * 2;
        back.lineStyle(1.6, kIdx % 2 === 0 ? light : main, 0.24 * env * Math.min(1, spdRatio));
        back.beginPath();
        back.moveTo(startX, startY);
        back.lineTo(startX - dir * streakLen, startY + 1);
        back.strokePath();
      }
    }

    // 0. Guard / Super-Armor hexagonal shield shimmer
    if (this.superArmor > 0 || this.guardTimer > 0) {
      front.lineStyle(2.6, this.guardTimer > 0 ? 0xffd07a : main, 0.72);
      front.strokeCircle(this.cx, this.cy, this.guardTimer > 0 ? 64 : 56);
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
