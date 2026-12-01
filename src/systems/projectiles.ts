import Phaser from "phaser";
import { DEPTH, GROUND_Y } from "../config/constants";
import type { Actor, Hit } from "../entities/Actor";
import { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import { addImg, hasTex, setTex } from "./assets";
import { fxSeq, PALETTE } from "./Fx";
import { RibbonTrail } from "./motionSynth";
import { sfx } from "./sfx";

export type ProjectileStyle = "plasma" | "fire" | "volt" | "wind" | "earth" | "cryo" | "void" | "enemy";

export type ProjectileSpec = {
  owner: Actor;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: number;
  pierce: number;
  style: ProjectileStyle;
  explodeRadius?: number;
  chain?: number;
  hit: Hit;
};

export type Projectile = ProjectileSpec & {
  parts: Phaser.GameObjects.Image[];
  spinRates?: number[];
  fxTick?: number;
  animKeys?: string[];
  animFps?: number;
  trail?: Phaser.GameObjects.Particles.ParticleEmitter;
  ribbon?: RibbonTrail;
  crackle?: Phaser.GameObjects.Graphics;
  life: number;
  age: number;
  hitSet: Set<Actor>;
  anchor?: { x: number; y: number };
};

export class ProjectileSystem {
  projectiles: Projectile[] = [];

  constructor(private scene: GameScene) {}

  update(dt: number) {
    for (const p of this.projectiles) {
      p.life -= dt;
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.anchor) {
        p.anchor.x = p.x;
        p.anchor.y = p.y;
      }
      if (p.ribbon && p.style !== "enemy") {
        const pal = this.scene.paletteFor(p.owner);
        p.ribbon.push(p.x, p.y);
        p.ribbon.draw(pal.main, pal.light, Math.max(12, p.size * 0.72), 0.72);
      }
      if (p.animKeys?.length && p.parts[0]) {
        const idx = Math.floor(p.age * (p.animFps ?? 20)) % p.animKeys.length;
        const tk = p.animKeys[idx];
        if (hasTex(this.scene, tk)) setTex(p.parts[0], tk);
      }
      const angle = Math.atan2(p.vy, p.vx);
      const pulse = 1 + Math.sin(p.age * 40) * 0.08;
      const flipVert = p.vx < 0;
      p.parts.forEach((o, i) => {
        o.setPosition(p.x, p.y);
        const spin = p.spinRates?.[i] ?? 0;
        if (spin !== 0) {
          o.setRotation(p.age * spin);
        } else if (i === 0) {
          if (p.style === "void") o.setRotation(p.age * 7.5);
          else if (p.style === "fire" || p.style === "earth") o.setRotation(angle - Math.PI * 0.25);
          else {
            o.setRotation(angle);
            o.setFlipY(flipVert);
          }
          o.setAlpha(0.94 + Math.sin(p.age * 42) * 0.06);
        } else if (p.style === "enemy") {
          o.setRotation(angle);
          if (i === 0) o.setAlpha(0.75 + Math.sin(p.age * 50) * 0.25);
        }
      });
      if (p.style === "enemy") p.parts[2]?.setScale((p.size / 20) * 0.22 * pulse * 1.4);
      if (p.crackle) this.drawProjectileFx(p);

      // Bespoke signature flight behavior per hero element!
      p.fxTick = (p.fxTick ?? 0) - dt;
      if (p.style === "void") {
        // Singularity Orb pulls nearby enemies toward its event horizon while flying!
        for (const t of this.scene.targetsFor(p.owner)) {
          if (!t.dead && Math.hypot(t.cx - p.x, t.cy - p.y) < 175) {
            t.x += Math.sign(p.x - t.x) * 140 * dt;
          }
        }
      } else if (p.style === "earth" && p.fxTick <= 0) {
        // Obsidian Spike erupts trailing rock splinters & ground tremors along the floor!
        p.fxTick = 0.075;
        const spireKeys = fxSeq("fx_earth_spire", 8);
        this.scene.fx.playAnim(p.x, GROUND_Y + 6, spireKeys, {
          originY: 1,
          blendMode: Phaser.BlendModes.NORMAL,
          scale: 0.52,
          endScale: 0.72,
          duration: 280,
        });
        this.scene.fx.dust(p.x, Math.sign(p.vx) || 1, 0.55);
      } else if (p.style === "volt" && p.fxTick <= 0) {
        p.fxTick = 0.065;
        this.scene.fx.lightning(p.x - Math.sign(p.vx) * 28, p.y + (Math.random() - 0.5) * 26, p.x + Math.sign(p.vx) * 22, p.y + (Math.random() - 0.5) * 32, PALETTE.volt.light, 0.85, 1, 110);
      }

      const box = new Phaser.Geom.Rectangle(p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
      for (const t of this.scene.targetsFor(p.owner)) {
        if (t.dead || p.hitSet.has(t) || p.pierce <= 0) continue;
        if (!Phaser.Geom.Intersects.RectangleToRectangle(box, t.bounds())) continue;
        p.hitSet.add(t);
        p.pierce -= 1;
        const dir = Math.sign(p.vx) || 1;
        if (p.explodeRadius) {
          this.explode(p.owner, p.x, p.y, p.explodeRadius, p.hit);
          p.pierce = 0;
        } else {
          if (p.style !== "enemy") sfx.elementImpact(p.style, false);
          this.scene.dealDamage(p.owner, t, { ...p.hit, dir });
        }
        if (p.chain) this.chainFrom(p.owner, t, p.chain, p.hit, p.color);
      }
      const [minX, maxX] = this.scene.arenaBounds();
      if (p.pierce <= 0 || p.life <= 0 || p.x < minX - 60 || p.x > maxX + 60 || p.y > GROUND_Y) {
        if (p.explodeRadius && p.pierce > 0) this.explode(p.owner, p.x, Math.min(p.y, GROUND_Y - 20), p.explodeRadius, p.hit);
        p.life = -1;
        const pal = this.scene.paletteFor(p.owner);
        this.scene.fx.flashCore(p.x, p.y, 0.6);
        this.scene.fx.ring(p.x, p.y, pal.main, 50, 220);
        this.scene.fx.sparks(p.x, p.y, pal.main, -Math.sign(p.vx) || 1, 5, 400, 80);
        p.parts.forEach((o) => o.destroy());
        p.crackle?.destroy();
        p.ribbon?.fadeAndDestroy(this.scene, 180);
        this.scene.fx.stopTrail(p.trail, 700);
      }
    }
    this.projectiles = this.projectiles.filter((p) => p.life > 0);
  }

  clear() {
    this.projectiles.forEach((p) => {
      p.parts.forEach((o) => o.destroy());
      p.crackle?.destroy();
      p.ribbon?.destroy();
      this.scene.fx.stopTrail(p.trail, 100);
    });
    this.projectiles = [];
  }

  deflectAt(rect: Phaser.Geom.Rectangle, hero: Hero): boolean {
    let deflected = false;
    for (const p of this.projectiles) {
      if (p.owner.team !== "hero") {
        const box = new Phaser.Geom.Rectangle(p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
        if (Phaser.Geom.Intersects.RectangleToRectangle(rect, box)) {
          p.owner = hero;
          p.vx = -p.vx * 1.5;
          p.vy = -p.vy;
          p.hit.damage *= 1.8;
          p.hit.color = hero.def.color;
          p.hitSet.clear();
          p.parts.forEach((part) => part.setTint(hero.def.color));
          deflected = true;
          this.scene.fx.clashSpark(p.x, p.y, hero.facing);
        }
      }
    }
    return deflected;
  }

  spawnProjectile(spec: ProjectileSpec) {
    const pal = spec.owner instanceof Hero ? PALETTE[spec.owner.def.element] : PALETTE.enemy;
    const add = (tex: string, tint: number | undefined, sx: number, sy: number, depth = DEPTH.projectile, bm = Phaser.BlendModes.ADD, alpha = 1) => {
      const img = addImg(this.scene, spec.x, spec.y, tex).setBlendMode(bm).setAlpha(alpha).setScale(sx, sy).setDepth(depth);
      if (tint !== undefined) img.setTint(tint);
      return img;
    };
    const s = (spec.size / 20) * 1.15;
    const parts: Phaser.GameObjects.Image[] = [];
    const spinRates: number[] = [];
    let animKeys: string[] | undefined;
    let animFps = 24;
    let trail: Phaser.GameObjects.Particles.ParticleEmitter | undefined;
    const ribbon = spec.style !== "enemy" ? new RibbonTrail(this.scene, 14, DEPTH.projectile - 1) : undefined;
    ribbon?.push(spec.x, spec.y);
    const crackle =
      spec.style === "volt"
        ? this.scene.add.graphics().setDepth(DEPTH.projectile + 2).setBlendMode(Phaser.BlendModes.ADD)
        : undefined;
    const p = { x: spec.x, y: spec.y };

    const pushPart = (img: Phaser.GameObjects.Image, spin = 0) => {
      parts.push(img);
      spinRates.push(spin);
    };
    const pickTex = (keys: string[]) => {
      animKeys = keys;
      return hasTex(this.scene, keys[0]) ? keys[0] : "streak";
    };

    switch (spec.style) {
      case "plasma":
        // Nova Blade: Hand-painted Plasma Rail-Spear + RibbonTrail + ion streak sparks!
        pushPart(add(hasTex(this.scene, "fx_proj_plasma") ? "fx_proj_plasma" : "streak", undefined, 0.72 * s, 0.72 * s, DEPTH.projectile + 2));
        pushPart(add("glow", pal.main, 1.35 * s, 0.9 * s, DEPTH.projectile, Phaser.BlendModes.ADD, 0.24));
        trail = this.scene.fx.trail(p, "streak", {
          speed: 0, lifespan: 250, frequency: 14, scale: { start: 0.78 * s, end: 0 }, alpha: { start: 0.8, end: 0 },
          color: [0xffffff, pal.light, pal.main], blendMode: Phaser.BlendModes.ADD, rotate: Math.atan2(spec.vy, spec.vx) * (180 / Math.PI),
        });
        break;
      case "fire":
        // Crimson Flare: Blazing animated meteor comet + RibbonTrail + volcanic smoke wisps & embers!
        pushPart(add(pickTex(fxSeq("fx_meteor", 8)), undefined, 0.56 * s, 0.56 * s, DEPTH.projectile + 2));
        pushPart(add("glow", pal.main, 1.3 * s, 1.15 * s, DEPTH.projectile, Phaser.BlendModes.ADD, 0.2));
        animFps = 28;
        trail = this.scene.fx.trail(p, "dot", {
          speedX: { min: -spec.vx * 0.22, max: -spec.vx * 0.06 }, speedY: { min: -85, max: 45 },
          lifespan: { min: 220, max: 420 }, frequency: 20, quantity: 1,
          scale: { start: 0.42 * s, end: 0.05 }, alpha: { start: 0.68, end: 0 },
          color: [pal.light, pal.main, pal.dark], blendMode: Phaser.BlendModes.ADD,
        });
        break;
      case "volt":
        // Volt Sentinel: Painted Raijin Thunder Javelin + golden RibbonTrail + crackling lightning!
        pushPart(add(hasTex(this.scene, "fx_proj_volt") ? "fx_proj_volt" : pickTex(fxSeq("fx_volt_bolt", 8)), undefined, 0.72 * s, 0.72 * s, DEPTH.projectile + 2));
        pushPart(add("glow", pal.main, 1.3 * s, 0.85 * s, DEPTH.projectile, Phaser.BlendModes.ADD, 0.24));
        trail = this.scene.fx.trail(p, "streak", {
          speed: { min: 60, max: 190 }, lifespan: { min: 130, max: 240 }, frequency: 12,
          scale: { start: 0.52, end: 0 }, color: [0xffffff, pal.light, pal.main], blendMode: Phaser.BlendModes.ADD,
        });
        break;
      case "wind":
        // Emerald Phantom: Painted Razor Wind Crescent + emerald RibbonTrail + swirling leaves!
        pushPart(add(hasTex(this.scene, "fx_proj_wind") ? "fx_proj_wind" : pickTex(fxSeq("fx_slash_anim", 8)), undefined, 0.74 * s, 0.74 * s, DEPTH.projectile + 2));
        pushPart(add("glow", pal.main, 1.25 * s, 1.15 * s, DEPTH.projectile, Phaser.BlendModes.ADD, 0.22));
        trail = this.scene.fx.trail(p, "leaf", {
          speedX: { min: -spec.vx * 0.22, max: -spec.vx * 0.05 }, speedY: { min: -135, max: 135 },
          lifespan: { min: 280, max: 540 }, frequency: 16, scale: { start: 0.85, end: 0.2 },
          rotate: { start: 0, end: 720 }, color: [0xffffff, pal.light, pal.main], alpha: { start: 0.95, end: 0 },
          blendMode: Phaser.BlendModes.ADD,
        });
        break;
      case "earth":
        // Obsidian Warden: Blazing molten-gold tectonic meteor boulder + upright erupting ground spires below + amber RibbonTrail!
        pushPart(add(pickTex(fxSeq("fx_meteor", 8)), 0xffcf60, 0.56 * s, 0.56 * s, DEPTH.projectile + 2));
        pushPart(add("glow", pal.main, 1.3 * s, 1.15 * s, DEPTH.projectile, Phaser.BlendModes.ADD, 0.24));
        animFps = 26;
        trail = this.scene.fx.trail(p, "fx_crystal_shard", {
          speed: { min: 50, max: 165 }, lifespan: { min: 190, max: 360 }, frequency: 14,
          scale: { start: 0.34 * s, end: 0.04 }, color: [0xffffff, pal.light, pal.main], blendMode: Phaser.BlendModes.ADD,
        });
        break;
      case "cryo":
        // Cryo Archon: Painted Faceted Glacial Crystal Lance + glacial RibbonTrail + translucent frost mist & tiny shards!
        pushPart(add(hasTex(this.scene, "fx_proj_cryo") ? "fx_proj_cryo" : pickTex(fxSeq("fx_ice_monolith", 8)), undefined, 0.76 * s, 0.76 * s, DEPTH.projectile + 2, Phaser.BlendModes.NORMAL));
        pushPart(add("glow", pal.main, 1.3 * s, 0.95 * s, DEPTH.projectile, Phaser.BlendModes.ADD, 0.22));
        trail = this.scene.fx.trail(p, "fx_crystal_shard", {
          speed: { min: 35, max: 140 }, lifespan: { min: 210, max: 390 }, frequency: 14,
          scale: { start: 0.32 * s, end: 0.04 }, rotate: { min: 0, max: 360 }, color: [0xffffff, pal.light, pal.main], blendMode: Phaser.BlendModes.ADD,
        });
        break;
      case "void":
        // Void Reaper: Gravitational Black Hole (NORMAL blend solid obsidian event horizon!) + deep violet RibbonTrail + dark motes!
        pushPart(add(pickTex(fxSeq("fx_void_orb", 8)), undefined, 0.64 * s, 0.64 * s, DEPTH.projectile + 2, Phaser.BlendModes.NORMAL));
        pushPart(add("glow", pal.main, 1.6 * s, 1.6 * s, DEPTH.projectile, Phaser.BlendModes.ADD, 0.24));
        animFps = 28;
        trail = this.scene.fx.trail(p, "dot", {
          speed: { min: 30, max: 155 }, lifespan: { min: 220, max: 420 }, frequency: 10,
          scale: { start: 0.75 * s, end: 0 }, color: [0xfdf4ff, pal.main, pal.dark], blendMode: Phaser.BlendModes.ADD,
        });
        break;
      case "enemy":
        pushPart(add("glow", pal.main, 1.2 * s, 1.2 * s));
        pushPart(add("core", pal.light, 0.6 * s, 0.6 * s, DEPTH.projectile + 1));
        pushPart(add("ring", pal.main, 0.22 * s, 0.22 * s));
        trail = this.scene.fx.trail(p, "dot", {
          speed: 0, lifespan: 220, frequency: 16, scale: { start: 0.9 * s, end: 0 }, color: [pal.light, pal.main], blendMode: Phaser.BlendModes.ADD,
        });
        break;
    }
    const proj: Projectile = { ...spec, parts, spinRates, animKeys, animFps, trail, ribbon, crackle, life: 1.6, age: 0, hitSet: new Set(), anchor: p };
    this.projectiles.push(proj);
  }

  private drawProjectileFx(p: Projectile) {
    if (p.style !== "volt" || !p.crackle) return;
    const g = p.crackle;
    g.clear();
    const pal = this.scene.paletteFor(p.owner);
    for (let k = 0; k < 2; k += 1) {
      let x = p.x;
      let y = p.y;
      const ang = Math.random() * Math.PI * 2;
      const len = 14 + Math.random() * 18;
      g.lineStyle(1.4, k === 0 ? 0xffffff : pal.main, 0.88);
      g.beginPath();
      g.moveTo(x, y);
      for (let step = 0; step < 3; step += 1) {
        x += Math.cos(ang) * (len / 3) + (Math.random() - 0.5) * 8;
        y += Math.sin(ang) * (len / 3) + (Math.random() - 0.5) * 8;
        g.lineTo(x, y);
      }
      g.strokePath();
    }
  }

  explode(attacker: Actor, x: number, y: number, radius: number, hit: Hit) {
    const pal = this.scene.paletteFor(attacker);
    if (attacker instanceof Hero) sfx.elementImpact(attacker.def.element, true);
    this.scene.fx.explosion(x, y, pal, radius * 1.6);
    this.scene.fx.impactBurst(x, y, pal, Math.max(0.85, radius / 115));
    this.scene.fx.ring(x, y, pal.main, radius * 1.4, 340);
    this.scene.fx.flashCore(x, y, 1.2);
    this.scene.areaHit(attacker, x, y, radius, hit);
  }

  chainFrom(attacker: Actor, origin: Actor, remaining: number, hit: Hit, color: number) {
    const next = this.scene
      .targetsFor(attacker)
      .filter((t) => !t.dead && t !== origin && Math.hypot(t.x - origin.x, t.y - origin.y) < 320)
      .sort((a, b) => Math.hypot(a.x - origin.x, a.y - origin.y) - Math.hypot(b.x - origin.x, b.y - origin.y))[0];
    if (!next) return;
    this.scene.fx.lightning(origin.cx, origin.cy, next.cx, next.cy, color, 1.45, 2, 220);
    this.scene.fx.impactBurst(next.cx, next.cy, PALETTE.volt, 0.72);
    sfx.elementImpact("volt", false);
    this.scene.dealDamage(attacker, next, { ...hit, damage: hit.damage * 0.75, knock: 80 });
    if (remaining > 1) {
      this.scene.time.delayedCall(90, () => this.chainFrom(attacker, next, remaining - 1, hit, color));
    }
  }
}
