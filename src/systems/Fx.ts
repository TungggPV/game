import Phaser from "phaser";
import { DEPTH, FONT, GAME_HEIGHT, GROUND_Y, hex } from "../config/constants";
import { addImg, hasTex, setTex, texRef } from "./assets";
import { loadSettings } from "./settings";
import { COMBAT_POST_FX_KEY, CombatPostFXPipeline, isWebGLScene } from "./shaders";
import { SpellFx, type SpellRequest } from "./SpellFx";

export type HeroElement = "plasma" | "fire" | "volt" | "wind" | "earth" | "cryo" | "void";
export type Element = HeroElement | "enemy" | "boss";

export type Palette = { main: number; light: number; dark: number; glow?: number };

export const PALETTE: Record<Element, Palette> = {
  plasma: { main: 0x18e6ff, light: 0xd8feff, dark: 0x1a55ff },
  fire: { main: 0xff6a1a, light: 0xfff0a0, dark: 0xc0142a },
  volt: { main: 0xffd93a, light: 0xfffbe6, dark: 0x8a5cff },
  wind: { main: 0x3df2a0, light: 0xe0fff0, dark: 0x0b8f74 },
  earth: { main: 0xcca052, light: 0xffe6a8, dark: 0x704812 },
  cryo: { main: 0x38bdf8, light: 0xe0faff, dark: 0x0284c7 },
  void: { main: 0xd946ef, light: 0xfdf4ff, dark: 0x6b21a8 },
  enemy: { main: 0xff3355, light: 0xffd0d8, dark: 0x6a0a2a },
  boss: { main: 0x8f6bff, light: 0xeee6ff, dark: 0x2c1690 },
};

type EmitterConfig = Phaser.Types.GameObjects.Particles.ParticleEmitterConfig;

const ADD = Phaser.BlendModes.ADD;
const toDeg = 180 / Math.PI;

/** Rotate streak particles along their velocity every frame. */
const alignToVelocity = {
  onEmit: () => 0,
  onUpdate: (p: Phaser.GameObjects.Particles.Particle) => Math.atan2(p.velocityY, p.velocityX) * toDeg,
};

/** Build a numbered animation key sequence [`prefix_1` .. `prefix_count`]. */
export const fxSeq = (prefix: string, count = 8) => Array.from({ length: count }, (_, i) => `${prefix}_${i + 1}`);

export class Fx {
  private dim?: Phaser.GameObjects.Image;
  private textPool: Phaser.GameObjects.Text[] = [];
  private lastImpactFrameAt = -1000;
  private spellFx: SpellFx;

  constructor(private scene: Phaser.Scene, private readonly baseZoom = () => 1, private readonly aspect = () => 1) {
    this.spellFx = new SpellFx(scene);
    for (let i = 0; i < 40; i += 1) {
      const t = this.scene.add
        .text(0, 0, "", {
          fontFamily: FONT,
          fontSize: "24px",
          fontStyle: "900",
          color: "#ffffff",
          stroke: "#05070c",
          strokeThickness: 5,
        })
        .setOrigin(0.5)
        .setDepth(DEPTH.text)
        .setVisible(false);
      this.textPool.push(t);
    }
  }

  private get viewWidth() { return this.scene.cameras.main.width * Math.max(1, this.aspect()); }
  private get viewCenterX() { return this.scene.cameras.main.width / 2; }

  spell(request: SpellRequest) {
    this.spellFx.spawn(request);
  }

  private postFx(): CombatPostFXPipeline | undefined {
    if (!isWebGLScene(this.scene)) return undefined;
    const p = this.scene.cameras.main.getPostPipeline(COMBAT_POST_FX_KEY);
    return (Array.isArray(p) ? p[0] : p) as CombatPostFXPipeline | undefined;
  }

  shockwaveDistort(worldX: number, worldY: number, strength = 0.024, duration = 0.36) {
    const cam = this.scene.cameras.main;
    const view = cam.worldView;
    const sx = (worldX - view.left) / Math.max(1, view.width);
    const sy = 1 - (worldY - view.top) / Math.max(1, view.height);
    this.postFx()?.triggerShockwave(sx, sy, strength, duration);
  }

  chromaticHit(strength = 0.007, duration = 0.14) {
    this.postFx()?.triggerChroma(strength, duration);
  }

  cinemaGrade(darken = 0.36, tint = 0x0b1636, duration = 0.85) {
    this.postFx()?.triggerCinemaGrade(darken, tint, duration);
  }

  private resolveParticleTex(texture: string): [string, string | undefined] {
    const useKey = hasTex(this.scene, texture)
      ? texture
      : texture === "fx_smoke_plume"
      ? "smoke"
      : texture === "fx_crystal_shard"
      ? "shard"
      : texture;
    return texRef(useKey);
  }

  // ---------- primitives ----------

  /** One-shot particle burst; the emitter cleans itself up (supports both standalone & packed atlas frames). */
  particles(x: number, y: number, texture: string, config: EmitterConfig, count: number, depth: number = DEPTH.fx) {
    const life = config.lifespan;
    const maxLife = typeof life === "number" ? life : typeof life === "object" && life && "max" in life ? Number(life.max) : 800;
    const [tKey, fName] = this.resolveParticleTex(texture);
    const cfg: EmitterConfig = fName !== undefined ? { ...config, frame: fName, emitting: false } : { ...config, emitting: false };
    const em = this.scene.add.particles(x, y, tKey, cfg).setDepth(depth);
    const pacer = (this.scene as Phaser.Scene & { framePacer?: { particleBudgetScale: number } }).framePacer;
    const reduced = this.scene.scale.displaySize.width < 720 || loadSettings().graphicsQuality === "balanced";
    const budget = Math.min(pacer?.particleBudgetScale ?? 1, reduced ? 0.66 : 1);
    em.explode(Math.max(1, Math.round(count * budget)));
    this.scene.time.delayedCall(maxLife + 60, () => em.destroy());
    return em;
  }

  /** Continuous emitter that follows a target (supports packed atlas frames). Call `stopTrail` to let it fade out. */
  trail(target: { x: number; y: number }, texture: string, config: EmitterConfig, depth: number = DEPTH.projectile - 1) {
    const [tKey, fName] = this.resolveParticleTex(texture);
    const cfg: EmitterConfig = fName !== undefined ? { ...config, frame: fName } : config;
    const em = this.scene.add.particles(0, 0, tKey, cfg).setDepth(depth);
    em.startFollow(target as Phaser.Types.Math.Vector2Like);
    return em;
  }

  stopTrail(em: Phaser.GameObjects.Particles.ParticleEmitter | undefined, linger = 600) {
    if (!em) return;
    em.stopFollow();
    em.stop();
    this.scene.time.delayedCall(linger, () => em.destroy());
  }

  glow(x: number, y: number, color: number, scale = 2, duration = 260, depth: number = DEPTH.fx, alpha = 0.55) {
    const g = this.scene.add.image(x, y, "glow").setTint(color).setBlendMode(ADD).setAlpha(alpha).setScale(scale * 0.4).setDepth(depth);
    this.scene.tweens.add({ targets: g, scale, alpha: 0, duration, ease: "Quad.easeOut", onComplete: () => g.destroy() });
    return g;
  }

  /** Expanding ring; `squash` < 1 lays it flat on the ground. */
  ring(x: number, y: number, color: number, radius: number, duration = 420, squash = 1, texture = "ring", alpha = 0.78) {
    const s = radius / 110;
    const r = this.scene.add.image(x, y, texture).setTint(color).setBlendMode(ADD).setAlpha(alpha).setScale(s * 0.15, s * 0.15 * squash).setDepth(DEPTH.fx);
    this.scene.tweens.add({ targets: r, scaleX: s, scaleY: s * squash, alpha: 0, duration, ease: "Cubic.easeOut", onComplete: () => r.destroy() });
    return r;
  }

  flashCore(x: number, y: number, size = 1, duration = 140) {
    const c = this.scene.add.image(x, y, "star").setBlendMode(ADD).setScale(size * 2.2).setRotation(Math.random() * Math.PI).setDepth(DEPTH.fx + 2);
    this.scene.tweens.add({ targets: c, scale: size * 0.4, alpha: 0, duration, ease: "Quad.easeIn", onComplete: () => c.destroy() });
  }

  sparks(x: number, y: number, color: number, dir: number, count = 8, speed = 600, spread = 70) {
    const base = dir > 0 ? 0 : 180;
    this.particles(x, y, "streak", {
      speed: { min: speed * 0.4, max: speed },
      angle: { min: base - spread, max: base + spread },
      lifespan: { min: 160, max: 320 },
      scale: { start: 0.55, end: 0.05 },
      alpha: { start: 1, end: 0 },
      color: [0xffffff, color],
      blendMode: ADD,
      rotate: alignToVelocity,
      gravityY: 900,
    }, count);
  }

  embers(x: number, y: number, palette: Palette, count = 10, radius = 30) {
    this.particles(x, y, "dot", {
      emitZone: { type: "random", source: new Phaser.Geom.Circle(0, 0, radius) as unknown as Phaser.Types.GameObjects.Particles.RandomZoneSource },
      speedY: { min: -220, max: -60 },
      speedX: { min: -60, max: 60 },
      lifespan: { min: 400, max: 900 },
      scale: { start: 0.55, end: 0 },
      color: [palette.light, palette.main, palette.dark],
      blendMode: ADD,
      accelerationY: -120,
    }, count);
  }

  smoke(x: number, y: number, count = 6, radius = 40, color = 0x2a2f3a, rise = 60) {
    this.particles(x, y, "fx_smoke_plume", {
      emitZone: { type: "random", source: new Phaser.Geom.Circle(0, 0, radius) as unknown as Phaser.Types.GameObjects.Particles.RandomZoneSource },
      speedY: { min: -rise * 1.5, max: -rise * 0.3 },
      speedX: { min: -40, max: 40 },
      lifespan: { min: 600, max: 1100 },
      scale: { start: 0.42, end: 1.25 },
      alpha: { start: 0.56, end: 0 },
      rotate: { min: 0, max: 360 },
      tint: color,
    }, count, DEPTH.fx - 2);
  }

  dust(x: number, dir: number, amount = 1) {
    // Ground-skimming volumetric anime smoke puffs + tiny grit specks kicked backward by boots
    this.particles(x, GROUND_Y - 5, "fx_smoke_plume", {
      speedX: { min: -dir * 135, max: -dir * 32 },
      speedY: { min: -52, max: -10 },
      lifespan: { min: 280, max: 520 },
      scale: { start: 0.19 * amount, end: 0.52 * amount },
      alpha: { start: 0.46, end: 0 },
      rotate: { min: -35, max: 35 },
      tint: 0xb8c4d4,
    }, Math.max(3, Math.round(4 * amount)), DEPTH.shadow + 1);
    this.particles(x, GROUND_Y - 3, "dot", {
      speedX: { min: -dir * 185, max: -dir * 55 },
      speedY: { min: -95, max: -25 },
      lifespan: { min: 220, max: 380 },
      scale: { start: 0.28 * amount, end: 0.04 },
      alpha: { start: 0.55, end: 0 },
      gravityY: 520,
      tint: 0xcbd5e1,
    }, Math.max(2, Math.round(3 * amount)), DEPTH.shadow + 2);
  }

  shards(x: number, y: number, palette: Palette, count = 10, speed = 700) {
    this.particles(x, y, "fx_crystal_shard", {
      speed: { min: speed * 0.35, max: speed },
      angle: { min: 0, max: 360 },
      lifespan: { min: 300, max: 600 },
      scale: { start: 0.42, end: 0.06 },
      rotate: { start: 0, end: 540 },
      color: [palette.light, palette.main],
      blendMode: ADD,
      gravityY: 700,
    }, count);
  }

  /** Jagged bolt with optional branches, drawn in glow / colour / white-core layers and re-rolled for flicker. */
  lightning(x1: number, y1: number, x2: number, y2: number, color: number, width = 1, branches = 2, duration = 260) {
    const g = this.scene.add.graphics().setDepth(DEPTH.fx + 1).setBlendMode(ADD);
    const segs = (ax: number, ay: number, bx: number, by: number, jitter: number, depth: number, out: number[][]) => {
      if (depth === 0) {
        out.push([ax, ay, bx, by]);
        return;
      }
      const mx = (ax + bx) / 2 + (Math.random() - 0.5) * jitter;
      const my = (ay + by) / 2 + (Math.random() - 0.5) * jitter * 0.4;
      segs(ax, ay, mx, my, jitter / 2, depth - 1, out);
      segs(mx, my, bx, by, jitter / 2, depth - 1, out);
    };
    const draw = () => {
      g.clear();
      const len = Math.hypot(x2 - x1, y2 - y1);
      const main: number[][] = [];
      segs(x1, y1, x2, y2, Math.min(140, len * 0.35), 5, main);
      const all = [{ lines: main, w: 1 }];
      for (let b = 0; b < branches; b += 1) {
        const start = main[Math.floor(Math.random() * main.length * 0.7)];
        const ang = Math.atan2(y2 - y1, x2 - x1) + (Math.random() > 0.5 ? 1 : -1) * (0.4 + Math.random() * 0.6);
        const bl = len * (0.15 + Math.random() * 0.25);
        const out: number[][] = [];
        segs(start[2], start[3], start[2] + Math.cos(ang) * bl, start[3] + Math.sin(ang) * bl, bl * 0.4, 3, out);
        all.push({ lines: out, w: 0.5 });
      }
      for (const [lw, c, a] of [[20, color, 0.22], [9, color, 0.84], [3.2, 0xffffff, 1]] as const) {
        for (const part of all) {
          g.lineStyle(lw * width * part.w, c, a);
          g.beginPath();
          g.moveTo(part.lines[0][0], part.lines[0][1]);
          for (const s of part.lines) g.lineTo(s[2], s[3]);
          g.strokePath();
        }
      }
    };
    draw();
    this.flashCore(x2, y2, 0.78 * width, Math.min(140, duration * 0.65));
    const flicker = this.scene.time.addEvent({ delay: 48, repeat: 2, callback: draw });
    this.scene.tweens.add({
      targets: g, alpha: 0, delay: duration * 0.4, duration: duration * 0.6,
      onComplete: () => { flicker.remove(); g.destroy(); },
    });
  }

  pillar(x: number, color: number, width = 1, height = 1, duration = 420) {
    const p = this.scene.add.image(x, GROUND_Y + 10, "pillar").setOrigin(0.5, 1).setTint(color).setBlendMode(ADD).setDepth(DEPTH.fx).setScale(width * 0.3, height * 2.6);
    const core = this.scene.add.image(x, GROUND_Y + 10, "pillar").setOrigin(0.5, 1).setBlendMode(ADD).setDepth(DEPTH.fx + 1).setScale(width * 0.12, height * 2.6);
    this.scene.tweens.add({ targets: p, scaleX: width * 1.1, alpha: 0, duration, ease: "Cubic.easeOut", onComplete: () => p.destroy() });
    this.scene.tweens.add({ targets: core, scaleX: 0, alpha: 0, duration: duration * 0.7, ease: "Cubic.easeIn", onComplete: () => core.destroy() });
  }

  /** Particles that rush into a point — used for wind-ups and ultimate charge. */
  charge(x: number, y: number, palette: Palette, duration = 300, radius = 160, count = 24) {
    const em = this.scene.add.particles(x, y, "streak", {
      emitZone: { type: "edge", source: new Phaser.Geom.Circle(0, 0, radius) as unknown as Phaser.Types.GameObjects.Particles.EdgeZoneSource, quantity: count },
      moveToX: 0,
      moveToY: 0,
      lifespan: duration,
      scale: { start: 0.2, end: 0.8 },
      alpha: { start: 0, end: 1 },
      color: [palette.main, palette.light],
      blendMode: ADD,
      rotate: alignToVelocity,
      frequency: 30,
      quantity: 3,
    }).setDepth(DEPTH.fx);
    this.scene.time.delayedCall(duration, () => em.stop());
    this.scene.time.delayedCall(duration * 2 + 50, () => em.destroy());
    this.glow(x, y, palette.main, radius / 40, duration);
  }

  // ---------- composite effects ----------

  /**
   * 60 FPS GPU-batched multi-frame animation player with sub-frame cross-blend interpolation.
   */
  playAnim(
    x: number,
    y: number,
    keys: string[],
    opts: {
      scale?: number;
      endScale?: number;
      scaleX?: number;
      scaleY?: number;
      rotation?: number;
      endRotation?: number;
      tint?: number;
      flipX?: boolean;
      originX?: number;
      originY?: number;
      blendMode?: number;
      alpha?: number;
      depth?: number;
      duration?: number;
      ease?: string;
    } = {},
  ) {
    if (!keys.length) return;
    const validKeys = keys.filter((k) => hasTex(this.scene, k));
    const seq = validKeys.length ? validKeys : keys;
    const ox = opts.originX ?? 0.5;
    const oy = opts.originY ?? 0.5;
    const bm = opts.blendMode ?? ADD;
    const depth = opts.depth ?? DEPTH.fx + 1;
    const baseAlpha = opts.alpha ?? 1;
    const startRot = opts.rotation ?? 0;
    const endRot = opts.endRotation ?? startRot;
    const s0 = opts.scale ?? 1;
    const s1 = opts.endScale ?? s0;
    const sxMul = opts.scaleX ?? 1;
    const syMul = opts.scaleY ?? 1;

    const mk = (k: string) => {
      const img = addImg(this.scene, x, y, k)
        .setOrigin(ox, oy)
        .setScale(s0 * sxMul, s0 * syMul)
        .setRotation(startRot)
        .setFlipX(!!opts.flipX)
        .setBlendMode(bm)
        .setAlpha(baseAlpha)
        .setDepth(depth);
      if (opts.tint !== undefined) img.setTint(opts.tint);
      return img;
    };

    const cur = mk(seq[0]);
    const blend = mk(seq[Math.min(1, seq.length - 1)]).setVisible(seq.length > 1);
    const n = seq.length;
    this.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: opts.duration ?? 280,
      ease: opts.ease ?? "Linear",
      onUpdate: (tw) => {
        if (!cur.scene) return;
        const p = tw.getValue() ?? 0;
        const f = Math.min(Math.max(0, n - 1.0001), p * Math.max(0, n - 1));
        const idx = Math.floor(f);
        const frac = f - idx;
        const fade = p > 0.72 ? Math.max(0, (1 - p) / 0.28) : 1;
        const sc = Phaser.Math.Linear(s0, s1, p);
        const rot = Phaser.Math.Linear(startRot, endRot, p);
        const kCur = seq[idx];
        const kNext = seq[Math.min(n - 1, idx + 1)];
        setTex(cur, kCur);
        cur
          .setScale(sc * sxMul, sc * syMul)
          .setRotation(rot)
          .setAlpha(baseAlpha * fade * (1 - frac));
        if (n > 1 && idx + 1 < n) {
          setTex(blend, kNext);
          blend
            .setScale(sc * sxMul, sc * syMul)
            .setRotation(rot)
            .setAlpha(baseAlpha * fade * frac)
            .setVisible(true);
        } else {
          blend.setVisible(false);
        }
      },
      onComplete: () => {
        cur.destroy();
        blend.destroy();
      },
    });
    return cur;
  }

  /** Animated impact ground crack decal that fades smoothly into the arena floor. */
  groundCrack(x: number, scale = 1, tint = 0x18e6ff, duration = 900) {
    if (!hasTex(this.scene, "fx_ground_crack")) return;
    const crack = addImg(this.scene, x, GROUND_Y + 2, "fx_ground_crack")
      .setOrigin(0.5, 0.5)
      .setTint(tint)
      .setBlendMode(ADD)
      .setScale(scale * 0.56, scale * 0.34)
      .setAlpha(0.92)
      .setDepth(DEPTH.shadow + 1);
    this.scene.tweens.add({
      targets: crack,
      scaleX: scale * 0.72,
      scaleY: scale * 0.42,
      alpha: 0,
      duration,
      ease: "Cubic.easeOut",
      onComplete: () => crack.destroy(),
    });
  }

  /** Painted arcane-tech casting rune projected strictly flat in 2.5D floor perspective + inward focus streaks. */
  castSigil(x: number, y: number, palette: Palette, scale = 1, duration = 480, upright = false) {
    const runeKey = hasTex(this.scene, "fx_arcane_rune") ? "fx_arcane_rune" : "glyph";
    const runeBase = runeKey === "fx_arcane_rune" ? 0.86 : 0.92;
    const ground = addImg(this.scene, x, GROUND_Y - 2, runeKey)
      .setTint(palette.main)
      .setBlendMode(ADD)
      .setScale(scale * 0.24, scale * 0.07)
      .setAlpha(0.92)
      .setDepth(DEPTH.shadow + 2);
    this.scene.tweens.add({
      targets: ground,
      scaleX: scale * runeBase,
      scaleY: scale * runeBase * 0.25,
      rotation: 1.85,
      alpha: 0,
      duration,
      ease: "Cubic.easeOut",
      onComplete: () => ground.destroy(),
    });

    if (upright) {
      this.charge(x, y, palette, Math.min(260, Math.round(duration * 0.6)), 95 * scale, 10);
      this.flashCore(x, y, 0.78 * scale, 130);
    }
  }

  /** Visceral multi-layered heavy impact combining GPU shockwave refraction, chromatic flash, star flare & deck scorch. */
  heavyImpact(x: number, y: number, palette: Palette, power = 1) {
    this.shockwaveDistort(x, y, Math.min(0.036, 0.019 * power), 0.34);
    this.chromaticHit(Math.min(0.009, 0.0055 * power), 0.14);
    this.impactBurst(x, y, palette, 1.15 * power);
    this.ring(x, y, 0xffffff, Math.round(135 * power), 230, 1, this.scene.textures.exists("shock_wave") ? "shock_wave" : "ring", 0.62);
    if (Math.abs(y - GROUND_Y) < 135) {
      this.groundScorch(x, palette.main, 0.85 * power, 820);
    }
  }

  /** Painted crystalline reality / impact shatter burst (ZERO flat white paper diamonds). */
  screenShatter(x: number, y: number, palette: Palette, count = 16, radius = 220) {
    if (this.scene.textures.exists("shock_wave")) {
      this.ring(x, y, palette.light, radius * 1.15, 320, 1, "shock_wave");
    }
    this.particles(
      x,
      y,
      "fx_crystal_shard",
      {
        speed: { min: 280, max: 980 },
        angle: { min: 0, max: 360 },
        lifespan: { min: 320, max: 640 },
        scale: { start: 0.44, end: 0.04 },
        rotate: { start: 0, end: 540 },
        alpha: { start: 0.95, end: 0 },
        color: [0xffffff, palette.light, palette.main],
        blendMode: ADD,
        gravityY: 520,
      },
      count,
      DEPTH.fx + 5,
    );
  }

  /**
   * True 8-frame sakuga katana slash animation layered over a dark ink contrast arc,
   * white-hot apex core highlight, impact cross glint, and tangential spark fountain.
   */
  slash(
    x: number,
    y: number,
    dir: number,
    palette: Palette,
    opts: { scale?: number; tilt?: number; sweep?: number; duration?: number; thin?: boolean; cross?: boolean } = {},
  ) {
    const scale = (opts.scale ?? 1) * 1.18;
    const tilt = Phaser.Math.Clamp(opts.tilt ?? 0, -0.45, 0.45);
    const sweep = Math.min(0.95, opts.sweep ?? 0.72);
    const duration = opts.duration ?? 230;
    const flip = dir < 0;
    const startRot = (tilt - sweep * 0.25) * dir;
    const endRot = (tilt + sweep * 0.25) * dir;
    const syRatio = opts.thin ? 0.72 : 0.96;
    const cx = x + dir * 20 * scale;
    const slashFrames = fxSeq("fx_slash_anim", 8);

    // 0. Dark ink contrast backing (NORMAL blend) so every anime slash cuts razor-sharp against bright Neon skies!
    this.playAnim(cx + dir * 2 * scale, y, slashFrames, {
      scale: scale * 0.88,
      endScale: scale * 1.1,
      scaleY: syRatio,
      rotation: startRot,
      endRotation: endRot,
      tint: 0x040710,
      flipX: flip,
      blendMode: Phaser.BlendModes.NORMAL,
      duration: duration + 20,
      depth: DEPTH.fx + 1,
      alpha: 0.56,
    });

    // 1. Saturated elemental sakuga slash sweep
    this.playAnim(cx + dir * 4 * scale, y, slashFrames, {
      scale: scale * 0.82,
      endScale: scale * 1.02,
      scaleY: syRatio,
      rotation: startRot,
      endRotation: endRot,
      tint: palette.main,
      flipX: flip,
      duration,
      depth: DEPTH.fx + 2,
      alpha: 0.92,
    });

    // 2. Blazing white-hot leading spine core
    this.playAnim(cx + dir * 6 * scale, y, slashFrames, {
      scale: scale * 0.7,
      endScale: scale * 0.86,
      scaleY: syRatio * 0.9,
      rotation: startRot,
      endRotation: endRot,
      tint: 0xffffff,
      flipX: flip,
      duration: Math.round(duration * 0.78),
      depth: DEPTH.fx + 3,
      alpha: 0.56,
    });

    // 3. Apex anime impact cross glint on medium/heavy swings
    if (scale >= 1.1 && this.scene.textures.exists("impact_cross")) {
      const glint = this.scene.add
        .image(cx + dir * 56 * scale, y + tilt * 28, "impact_cross")
        .setTint(palette.light)
        .setBlendMode(ADD)
        .setScale(scale * 0.36)
        .setRotation(Math.random() * 0.6)
        .setDepth(DEPTH.fx + 4);
      this.scene.tweens.add({
        targets: glint,
        scale: scale * 0.08,
        alpha: 0,
        rotation: glint.rotation + 0.8 * dir,
        duration: 165,
        ease: "Quad.easeOut",
        onComplete: () => glint.destroy(),
      });
    }

    const tipA = (flip ? Math.PI : 0) + endRot;
    const tipR = 72 * scale;
    this.particles(
      x + dir * 22 * scale + Math.cos(tipA) * tipR,
      y + Math.sin(tipA) * tipR,
      "streak",
      {
        speed: { min: 220, max: 580 },
        angle: { min: tipA * toDeg - 36, max: tipA * toDeg + 36 },
        lifespan: { min: 140, max: 280 },
        scale: { start: 0.52, end: 0 },
        color: [0xffffff, palette.light, palette.main],
        blendMode: ADD,
        rotate: alignToVelocity,
      },
      Math.round(7 * scale),
    );

    if (opts.cross) {
      this.scene.time.delayedCall(45, () => {
        this.slash(x, y, dir, palette, { ...opts, tilt: -tilt || 0.28, scale: scale * 0.92, cross: false });
      });
    }
  }

  hit(x: number, y: number, dir: number, palette: Palette, heavy = false) {
    // 0. Dark ink backing flash on heavy impacts so white/neon star burst pops with anime contrast
    if (heavy) {
      const inkBacking = this.scene.add
        .image(x, y, "glow")
        .setTint(0x04070f)
        .setBlendMode(Phaser.BlendModes.NORMAL)
        .setScale(1.15)
        .setAlpha(0.55)
        .setDepth(DEPTH.fx + 2);
      this.scene.tweens.add({ targets: inkBacking, scale: 1.55, alpha: 0, duration: 180, onComplete: () => inkBacking.destroy() });
    }
    // 1. Directional diagonal kinetic cut-streak along hit angle
    const cutAng = (Math.random() - 0.5) * 0.9 + (dir < 0 ? Math.PI : 0);
    const cutStreak = this.scene.add
      .image(x, y, "streak")
      .setTint(0xffffff)
      .setBlendMode(ADD)
      .setRotation(cutAng)
      .setScale(heavy ? 2.6 : 1.5, heavy ? 0.85 : 0.48)
      .setDepth(DEPTH.fx + 5);
    this.scene.tweens.add({ targets: cutStreak, scaleX: cutStreak.scaleX * 1.4, scaleY: 0.05, alpha: 0, duration: 150, ease: "Cubic.easeOut", onComplete: () => cutStreak.destroy() });

    if (this.scene.textures.exists("impact_cross")) {
      const cross = this.scene.add
        .image(x, y, "impact_cross")
        .setTint(heavy ? 0xffffff : palette.light)
        .setBlendMode(ADD)
        .setScale(heavy ? 0.88 : 0.52)
        .setRotation((Math.random() - 0.5) * 0.9)
        .setDepth(DEPTH.fx + 4);
      this.scene.tweens.add({
        targets: cross,
        scale: heavy ? 1.28 : 0.78,
        alpha: 0,
        duration: heavy ? 200 : 135,
        ease: "Cubic.easeOut",
        onComplete: () => cross.destroy(),
      });
    }
    this.playAnim(x, y, fxSeq("fx_hit", 8), {
      scale: heavy ? 0.76 : 0.5,
      endScale: heavy ? 1.02 : 0.68,
      rotation: (Math.random() - 0.5) * 0.8,
      tint: palette.main,
      flipX: dir < 0,
      duration: heavy ? 210 : 145,
      depth: DEPTH.fx + 3,
      alpha: 0.94,
    });
    this.glow(x, y, palette.main, heavy ? 1.75 : 0.85, heavy ? 165 : 110, DEPTH.fx, heavy ? 0.58 : 0.36);
    this.sparks(x, y, palette.light, dir, heavy ? 14 : 7, heavy ? 850 : 560, heavy ? 56 : 40);
    if (heavy) {
      this.ring(x, y, palette.main, 108, 215, 0.78, this.scene.textures.exists("shock_wave") ? "shock_wave" : "ring", 0.72);
    }
  }

  explosion(x: number, y: number, palette: Palette, radius = 120, smoky = true) {
    const warm = palette === PALETTE.fire || palette === PALETTE.earth || palette === PALETTE.enemy;
    const boomKeys = warm ? fxSeq("fx_boom_fire", 8) : fxSeq("fx_boom_energy", 8);
    // Layer 0 (NORMAL blend): Painted volumetric anime smoke cushion behind detonation fire!
    if (smoky) {
      this.particles(
        x,
        y - 6,
        "fx_smoke_plume",
        {
          emitZone: { type: "random", source: new Phaser.Geom.Circle(0, 0, radius * 0.36) as unknown as Phaser.Types.GameObjects.Particles.RandomZoneSource },
          speedY: { min: -120, max: -25 },
          speedX: { min: -110, max: 110 },
          lifespan: { min: 450, max: 820 },
          scale: { start: 0.54, end: 1.32 },
          alpha: { start: 0.64, end: 0 },
          rotate: { min: 0, max: 360 },
          tint: 0x151a28,
        },
        7,
        DEPTH.fx + 1,
      );
    }
    this.playAnim(x, y - 10, boomKeys, {
      scale: (radius / 120) * 1.08,
      endScale: (radius / 120) * 1.42,
      tint: warm ? undefined : palette.light,
      alpha: 0.96,
      blendMode: ADD,
      duration: 460,
      depth: DEPTH.fx + 2,
    });
    this.glow(x, y, palette.light, radius / 35, 220, DEPTH.fx + 2, 0.24);
    this.glow(x, y, palette.main, radius / 22, 440, DEPTH.fx + 1, 0.22);
    if (radius >= 95) {
      this.shockwaveDistort(x, y, 0.024, 0.36);
    }
    const waveTex = this.scene.textures.exists("shock_wave") ? "shock_wave" : "ring";
    this.ring(x, y, palette.light, radius * 1.15, 340, 1, waveTex, 0.48);
    this.ring(x, GROUND_Y - 4, palette.main, radius * 1.45, 500, 0.24, waveTex, 0.42);
    if (Math.abs(y - GROUND_Y) < 110) this.groundCrack(x, radius / 140, palette.main);
    this.sparks(x, y, palette.light, 1, 10, 920, 180);
    this.embers(x, y, palette, 12, radius * 0.52);
  }

  afterimage(source: Phaser.GameObjects.Image, color: number, alpha = 0.5, duration = 240) {
    const ghost = this.scene.add
      .image(source.x, source.y, source.texture.key, source.frame?.name)
      .setOrigin(source.originX, source.originY)
      .setScale(source.scaleX, source.scaleY)
      .setFlipX(source.flipX)
      .setRotation(source.rotation)
      .setTintFill(color)
      .setAlpha(alpha)
      .setBlendMode(ADD)
      .setDepth(source.depth - 1);
    this.scene.tweens.add({ targets: ghost, alpha: 0, scaleX: source.scaleX * 1.05, duration, onComplete: () => ghost.destroy() });
  }

  // ---------- screen ----------

  shake(intensity = 0.006, duration = 120) {
    if (this.finisherCameraActive || !loadSettings().shake) return;
    this.scene.cameras.main.shake(duration, intensity);
  }

  flash(color = 0xffffff, duration = 140, alpha = 0.24) {
    const overlay = this.scene.add
      .rectangle(this.viewCenterX, GAME_HEIGHT / 2, this.viewWidth * 1.2, GAME_HEIGHT * 1.2, color, alpha)
      .setScrollFactor(0)
      .setBlendMode(ADD)
      .setDepth(DEPTH.fx + 8);
    this.scene.tweens.add({
      targets: overlay,
      alpha: 0,
      duration,
      ease: "Quad.easeOut",
      onComplete: () => overlay.destroy(),
    });
  }

  /** Anime impact contrast flash + radial chromatic aberration on crits, guard breaks & ultimate finishers (cooldown-gated). */
  impactFrame(accentColor = 0xffffff, duration = 55) {
    if (!loadSettings().shake) return;
    const now = this.scene.time.now;
    if (now - this.lastImpactFrameAt < 450) return;
    this.lastImpactFrameAt = now;
    this.chromaticHit(0.008, 0.16);

    const shade = this.scene.add
      .rectangle(this.viewCenterX, GAME_HEIGHT / 2, this.viewWidth * 1.2, GAME_HEIGHT * 1.2, 0x02040a, 0.32)
      .setScrollFactor(0)
      .setDepth(DEPTH.fx + 8);
    const cut = this.scene.add
      .image(this.viewCenterX, GAME_HEIGHT / 2, "streak")
      .setScrollFactor(0)
      .setTint(accentColor)
      .setBlendMode(ADD)
      .setRotation(-0.24 + (Math.random() - 0.5) * 0.4)
      .setScale(16, 1.35)
      .setAlpha(0.72)
      .setDepth(DEPTH.fx + 9);
    this.scene.tweens.add({ targets: shade, alpha: 0, duration: duration + 25, onComplete: () => shade.destroy() });
    this.scene.tweens.add({ targets: cut, scaleY: 0.08, alpha: 0, duration: duration + 35, onComplete: () => cut.destroy() });
  }

  private finisherCameraActive = false;
  private readonly zoomImpact = { amount: 0 };

  setFinisherCameraActive(active: boolean) {
    this.finisherCameraActive = active;
    if (active) {
      this.scene.tweens.killTweensOf(this.zoomImpact);
      this.zoomImpact.amount = 0;
      this.scene.cameras.main.shakeEffect.reset();
    }
  }

  applyCameraZoom() {
    if (this.finisherCameraActive) return;
    const zoom = this.baseZoom() + this.zoomImpact.amount;
    this.scene.cameras.main.setZoom(zoom / this.aspect(), zoom);
  }

  zoomPunch(amount = 0.04, duration = 160) {
    if (this.finisherCameraActive) return;
    this.scene.tweens.killTweensOf(this.zoomImpact);
    this.zoomImpact.amount = amount;
    this.applyCameraZoom();
    this.scene.tweens.add({
      targets: this.zoomImpact, amount: 0, duration, ease: "Cubic.easeOut",
      onUpdate: () => this.applyCameraZoom(),
    });
  }

  /** Darken/tint the edges of the screen & trigger WebGL cinema grade while an ultimate plays. */
  tintScreen(color: number, alpha = 0.6, duration = 900) {
    this.dim?.destroy();
    this.cinemaGrade(0.36, color, duration / 1000);
    const v = this.scene.add
      .image(this.viewCenterX, GAME_HEIGHT / 2, "vignette")
      .setScrollFactor(0)
      .setDisplaySize(this.viewWidth * 1.1, GAME_HEIGHT * 1.1)
      .setTint(color)
      .setAlpha(0)
      .setDepth(DEPTH.fx - 5);
    const shade = this.scene.add.rectangle(this.viewCenterX, GAME_HEIGHT / 2, this.viewWidth * 1.2, GAME_HEIGHT * 1.2, 0x02040a, 0).setScrollFactor(0).setDepth(DEPTH.enemy - 1);
    this.scene.tweens.add({ targets: v, alpha, duration: 120, yoyo: true, hold: duration, onComplete: () => v.destroy() });
    this.scene.tweens.add({ targets: shade, fillAlpha: 0.45, duration: 120, yoyo: true, hold: duration, onComplete: () => shade.destroy() });
    this.dim = v;
  }

  lavaGeyser(x: number) {
    this.pillar(x, 0xff5511, 2.2, 1.4, 700);
    this.ring(x, GROUND_Y - 4, 0xff7722, 160, 500, 0.25);
    this.shards(x, GROUND_Y - 30, { main: 0xff4400, light: 0xffffaa, dark: 0x991100 }, 20, 800);
    this.smoke(x, GROUND_Y - 40, 6, 80);
    this.shake(0.012, 200);
  }

  debrisFall(x: number) {
    this.shards(x, GROUND_Y - 20, { main: 0x5a4a3a, light: 0x8a7a6a, dark: 0x2a1a0a }, 15, 600);
    this.dust(x, 1, 1.2);
    this.dust(x, -1, 1.2);
  }

  shockRing(x: number, y: number, radius = 220, color = 0x18e6ff, duration = 280) {
    const ring = this.scene.add
      .circle(x, y, 10)
      .setStrokeStyle(4, color, 0.9)
      .setDepth(DEPTH.fx + 4)
      .setBlendMode(ADD);
    this.scene.tweens.add({
      targets: ring,
      radius,
      alpha: 0,
      duration,
      ease: "Cubic.easeOut",
      onComplete: () => ring.destroy(),
    });
  }

  dualImpactFlash(c1 = 0x18e6ff, c2 = 0xff3366, duration = 180) {
    const half = Math.round(duration * 0.5);
    this.flash(c1, half, 0.2);
    this.scene.time.delayedCall(half, () => {
      this.flash(c2, half, 0.24);
    });
  }

  clashSpark(x: number, y: number, dir = 1) {
    this.flashCore(x, y, 1.4, 160);
    this.glow(x, y, 0xffe45c, 3, 220);
    this.sparks(x, y, 0xffffff, dir, 16, 950, 140);
    this.sparks(x, y, 0xffb030, -dir, 16, 950, 140);
    this.shockRing(x, y, 160, 0xffffff, 220);
    this.shake(0.015, 200);
  }

  /** Camera-locked radial anime speed-lines around viewport edges (keeps center clear). */
  speedLines(color = 0x18e6ff, duration = 680, count = 26) {
    const cx = this.viewCenterX;
    const cy = GAME_HEIGHT / 2;
    for (let i = 0; i < count; i += 1) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
      const dist = 420 + Math.random() * 240;
      const sx = cx + Math.cos(ang) * dist;
      const sy = cy + Math.sin(ang) * (dist * 0.62);
      const streak = this.scene.add
        .image(sx, sy, "streak")
        .setScrollFactor(0)
        .setTint(i % 3 === 0 ? 0xffffff : color)
        .setBlendMode(ADD)
        .setRotation(ang)
        .setScale(1.6 + Math.random() * 1.4, 0.32 + Math.random() * 0.28)
        .setAlpha(0)
        .setDepth(DEPTH.fx + 9);
      this.scene.tweens.add({
        targets: streak,
        x: cx + Math.cos(ang) * (dist - 120),
        y: cy + Math.sin(ang) * (dist * 0.62 - 70),
        alpha: 0.72,
        duration: Math.round(duration * 0.25),
        ease: "Quad.easeOut",
        yoyo: true,
        hold: Math.round(duration * 0.35),
        onComplete: () => streak.destroy(),
      });
    }
  }

  /** Additive screen-edge elemental rim pulse without obscuring the arena center. */
  rimGlow(color: number, duration = 800, alpha = 0.42) {
    if (!this.scene.textures.exists("vignette")) return;
    const rim = this.scene.add
      .image(this.viewCenterX, GAME_HEIGHT / 2, "vignette")
      .setScrollFactor(0)
      .setDisplaySize(this.viewWidth * 1.15, GAME_HEIGHT * 1.15)
      .setTint(color)
      .setBlendMode(ADD)
      .setAlpha(0)
      .setDepth(DEPTH.fx + 8);
    this.scene.tweens.add({
      targets: rim,
      alpha,
      duration: Math.min(180, Math.round(duration * 0.24)),
      ease: "Quad.easeOut",
      yoyo: true,
      hold: Math.max(80, Math.round(duration * 0.42)),
      onComplete: () => rim.destroy(),
    });
  }

  /** Spinning glyph + contracting focus ring + inward sparks for skill wind-up. */
  energyChargeRing(x: number, y: number, palette: Palette, duration = 300) {
    if (this.scene.textures.exists("glyph")) {
      const g = this.scene.add
        .image(x, y, "glyph")
        .setTint(palette.main)
        .setBlendMode(ADD)
        .setScale(1.45)
        .setAlpha(0.15)
        .setDepth(DEPTH.fx + 2);
      this.scene.tweens.add({
        targets: g,
        scale: 0.55,
        rotation: 2.2,
        alpha: 0.9,
        duration,
        ease: "Cubic.easeIn",
        onComplete: () => g.destroy(),
      });
    }
    const r = this.scene.add
      .image(x, y, "ring")
      .setTint(palette.light)
      .setBlendMode(ADD)
      .setScale(1.9)
      .setAlpha(0.85)
      .setDepth(DEPTH.fx + 3);
    this.scene.tweens.add({
      targets: r,
      scale: 0.22,
      alpha: 0,
      duration,
      ease: "Quad.easeIn",
      onComplete: () => r.destroy(),
    });
    this.charge(x, y, palette, duration, 150, 18);
  }

  /** Crisp anime star flare + sharp crossed flares + shockwave (no milky ADD blowout). */
  impactBurst(x: number, y: number, palette: Palette, scale = 1.25) {
    if (this.scene.textures.exists("impact_cross")) {
      const flare = this.scene.add
        .image(x, y, "impact_cross")
        .setTint(palette.light)
        .setBlendMode(ADD)
        .setAlpha(0.88)
        .setScale(scale * 0.72)
        .setRotation(Math.random() * 0.5)
        .setDepth(DEPTH.fx + 5);
      this.scene.tweens.add({
        targets: flare,
        scale: scale * 1.18,
        rotation: flare.rotation + 0.4,
        alpha: 0,
        duration: 210,
        ease: "Cubic.easeOut",
        onComplete: () => flare.destroy(),
      });
    } else {
      this.flashCore(x, y, scale * 0.95, 180);
    }
    this.glow(x, y, palette.main, scale * 1.15, 240, DEPTH.fx + 2, 0.36);
    for (const rot of [0, Math.PI / 2]) {
      const beam = this.scene.add
        .image(x, y, "streak")
        .setTint(palette.light)
        .setBlendMode(ADD)
        .setAlpha(0.75)
        .setRotation(rot)
        .setScale(scale * 2.1, scale * 0.34)
        .setDepth(DEPTH.fx + 4);
      this.scene.tweens.add({
        targets: beam,
        scaleX: beam.scaleX * 1.45,
        scaleY: 0.03,
        alpha: 0,
        duration: 200,
        ease: "Cubic.easeOut",
        onComplete: () => beam.destroy(),
      });
    }
    const waveTex = this.scene.textures.exists("shock_wave") ? "shock_wave" : "ring";
    this.ring(x, y, palette.main, Math.round(145 * scale), 250, 1, waveTex, 0.58);
    this.sparks(x, y, palette.light, 1, Math.round(9 * scale), 920, 180);
    this.sparks(x, y, palette.main, -1, Math.round(9 * scale), 920, 180);
  }

  /** Glowing fissure + ground crack decal + lingering floor embers. */
  groundScorch(x: number, color: number, scale = 1.2, duration = 1200) {
    this.groundCrack(x, scale, color, duration);
    const fissure = this.scene.add
      .image(x, GROUND_Y - 2, "glow")
      .setTint(color)
      .setBlendMode(ADD)
      .setScale(scale * 1.75, scale * 0.28)
      .setAlpha(0.85)
      .setDepth(DEPTH.shadow + 2);
    this.scene.tweens.add({
      targets: fissure,
      scaleX: scale * 2.15,
      alpha: 0,
      duration,
      ease: "Quad.easeOut",
      onComplete: () => fissure.destroy(),
    });
    this.embers(x, GROUND_Y - 14, { main: color, light: 0xffffff, dark: color }, 14, Math.round(55 * scale));
  }

  // ---------- text ----------

  number(x: number, y: number, value: number, color: number, crit = false) {
    if (!loadSettings().damageNumbers) return;
    let t = this.textPool.find((item) => !item.visible);
    if (!t) {
      t = this.scene.add
        .text(0, 0, "", {
          fontFamily: FONT,
          fontSize: "24px",
          fontStyle: "900",
          color: "#ffffff",
          stroke: "#05070c",
          strokeThickness: 5,
        })
        .setOrigin(0.5)
        .setDepth(DEPTH.text);
      this.textPool.push(t);
    }
    const spreadX = (Math.random() - 0.5) * 56;
    const startX = x + spreadX * 0.35;
    this.scene.tweens.killTweensOf(t);
    const big = crit || value >= 65;
    t.setPosition(startX, y)
      .setText(crit ? `✦ ${value}!` : String(value))
      .setFontSize(crit ? "38px" : big ? "30px" : "25px")
      .setColor(crit ? "#ffe45c" : color !== 0xffffff ? hex(color) : "#f8fafc")
      .setStroke(crit ? "#6a1208" : "#040812", crit ? 7 : 5)
      .setAlpha(1)
      .setScale(crit ? 1.75 : big ? 1.42 : 1.24)
      .setRotation((Math.random() - 0.5) * 0.12)
      .setVisible(true);

    this.scene.tweens.add({ targets: t, scale: 1, rotation: 0, duration: 170, ease: "Back.easeOut" });
    this.scene.tweens.add({ targets: t, x: startX + spreadX, y: y - (crit ? 82 : 62), duration: 680, ease: "Cubic.easeOut" });
    this.scene.tweens.add({
      targets: t,
      alpha: 0,
      delay: 420,
      duration: 260,
      onComplete: () => {
        t.setVisible(false);
      },
    });
  }

  label(x: number, y: number, text: string, color: string) {
    const t = this.scene.add
      .text(x, y, text, { fontFamily: FONT, fontSize: "20px", fontStyle: "900", color, stroke: "#05070c", strokeThickness: 5 })
      .setOrigin(0.5)
      .setDepth(DEPTH.text)
      .setScale(0.6);
    this.scene.tweens.add({ targets: t, scale: 1, duration: 160, ease: "Back.easeOut" });
    this.scene.tweens.add({ targets: t, y: y - 50, alpha: 0, delay: 300, duration: 700, ease: "Quad.easeOut", onComplete: () => t.destroy() });
  }
}
