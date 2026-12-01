import Phaser from "phaser";
import { DEPTH, GROUND_Y } from "../config/constants";
import type { Actor, Hit } from "../entities/Actor";
import { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import { addImg, hasTex, setTex } from "./assets";
import { fxSeq, PALETTE } from "./Fx";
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
      if (p.animKeys?.length && p.parts[0]) {
        const idx = Math.floor(p.age * (p.animFps ?? 20)) % p.animKeys.length;
        const tk = p.animKeys[idx];
        if (hasTex(this.scene, tk)) setTex(p.parts[0], tk);
      }
      const angle = Math.atan2(p.vy, p.vx);
      const pulse = 1 + Math.sin(p.age * 40) * 0.08;
      p.parts.forEach((o, i) => {
        o.setPosition(p.x, p.y);
        const spin = p.spinRates?.[i] ?? 0;
        if (spin !== 0) {
          o.setRotation(p.age * spin);
        } else if (i === 0 && p.animKeys?.length) {
          if (p.style === "void") o.setRotation(p.age * 7.5);
          else if (p.style === "fire") o.setRotation(angle - Math.PI * 0.25);
          else if (p.style === "volt" || p.style === "earth" || p.style === "cryo") o.setRotation(angle + Math.PI * 0.5);
          else o.setRotation(angle);
          o.setAlpha(0.92 + Math.sin(p.age * 42) * 0.08);
        } else if (o.texture.key === "blade_wave" || o.texture.key === "blade_crescent") {
          o.setRotation(angle).setAlpha(0.8 + Math.sin(p.age * 36) * 0.18);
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
        this.scene.fx.stopTrail(p.trail, 700);
      }
    }
    this.projectiles = this.projectiles.filter((p) => p.life > 0);
  }

  clear() {
    this.projectiles.forEach((p) => {
      p.parts.forEach((o) => o.destroy());
      p.crackle?.destroy();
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
    const crackle =
      spec.style !== "enemy"
        ? this.scene.add.graphics().setDepth(DEPTH.projectile + 2).setBlendMode(Phaser.BlendModes.ADD)
        : undefined;
    const p = { x: spec.x, y: spec.y };
    const dir = Math.sign(spec.vx) || 1;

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
        // Nova Blade: Twin sweeping Odachi plasma crescents + supersonic rail wave!
        pushPart(add(pickTex(fxSeq("fx_blast_anim", 8)), pal.main, 0.56 * s, 0.48 * s, DEPTH.projectile + 1));
        if (this.scene.textures.exists("blade_crescent")) {
          pushPart(add("blade_crescent", pal.main, 0.36 * s, 0.42 * s, DEPTH.projectile + 2));
          pushPart(add("blade_crescent", 0xffffff, 0.24 * s, 0.3 * s, DEPTH.projectile + 3), dir * 16);
        }
        if (this.scene.textures.exists("blade_wave")) {
          pushPart(add("blade_wave", 0xffffff, 0.42 * s, 0.38 * s, DEPTH.projectile + 2));
        }
        pushPart(add("glow", pal.main, 1.45 * s, 0.95 * s, DEPTH.projectile, Phaser.BlendModes.ADD, 0.34));
        animFps = 28;
        trail = this.scene.fx.trail(p, "streak", {
          speed: 0, lifespan: 270, frequency: 10, scale: { start: 1.05 * s, end: 0 }, alpha: { start: 0.88, end: 0 },
          color: [0xffffff, pal.light, pal.main], blendMode: Phaser.BlendModes.ADD, rotate: Math.atan2(spec.vy, spec.vx) * (180 / Math.PI),
        });
        break;
      case "fire":
        // Crimson Flare: Blazing dragon-meteor core + subtle ember wisps (let painted comet tail shine without white blowout!)
        pushPart(add(pickTex(fxSeq("fx_meteor", 8)), undefined, 0.58 * s, 0.58 * s, DEPTH.projectile + 2));
        if (this.scene.textures.exists("blade_crescent")) {
          pushPart(add("blade_crescent", pal.main, 0.34 * s, 0.34 * s, DEPTH.projectile + 2, Phaser.BlendModes.ADD, 0.45), dir * 15);
        }
        pushPart(add("glow", pal.main, 1.35 * s, 1.25 * s, DEPTH.projectile, Phaser.BlendModes.ADD, 0.22));
        animFps = 28;
        trail = this.scene.fx.trail(p, "dot", {
          speedX: { min: -spec.vx * 0.22, max: -spec.vx * 0.06 }, speedY: { min: -90, max: 45 },
          lifespan: { min: 220, max: 420 }, frequency: 22, quantity: 1,
          scale: { start: 0.42 * s, end: 0.05 }, alpha: { start: 0.65, end: 0 },
          color: [pal.light, pal.main, pal.dark], blendMode: Phaser.BlendModes.ADD,
        });
        break;
      case "volt":
        // Volt Sentinel: Supersonic Raijin thunder-lance + crackling plasma spearhead!
        pushPart(add(pickTex(fxSeq("fx_volt_bolt", 8)), undefined, 0.44 * s, 0.52 * s, DEPTH.projectile + 2));
        if (this.scene.textures.exists("blade_wave")) {
          pushPart(add("blade_wave", 0xffffff, 0.46 * s, 0.28 * s, DEPTH.projectile + 3));
          pushPart(add("blade_wave", pal.main, 0.56 * s, 0.36 * s, DEPTH.projectile + 1));
        }
        pushPart(add("glow", pal.main, 1.35 * s, 0.9 * s, DEPTH.projectile, Phaser.BlendModes.ADD, 0.34));
        animFps = 32;
        trail = this.scene.fx.trail(p, "streak", {
          speed: { min: 60, max: 210 }, lifespan: { min: 140, max: 260 }, frequency: 8,
          scale: { start: 0.62, end: 0 }, color: [0xffffff, pal.light, pal.main], blendMode: Phaser.BlendModes.ADD,
        });
        break;
      case "wind":
        // Emerald Phantom: Twin counter-spinning Jade Chakram-Kama blades!
        pushPart(add(pickTex(fxSeq("fx_slash_anim", 8)), pal.main, 0.48 * s, 0.54 * s, DEPTH.projectile + 1));
        if (this.scene.textures.exists("blade_crescent")) {
          pushPart(add("blade_crescent", pal.main, 0.4 * s, 0.4 * s, DEPTH.projectile + 2), dir * 20);
          pushPart(add("blade_crescent", 0xffffff, 0.3 * s, 0.3 * s, DEPTH.projectile + 3), -dir * 24);
        }
        pushPart(add("glow", pal.main, 1.35 * s, 1.5 * s, DEPTH.projectile, Phaser.BlendModes.ADD, 0.32));
        animFps = 28;
        trail = this.scene.fx.trail(p, "leaf", {
          speedX: { min: -spec.vx * 0.22, max: -spec.vx * 0.05 }, speedY: { min: -145, max: 145 },
          lifespan: { min: 300, max: 600 }, frequency: 14, scale: { start: 0.92, end: 0.2 },
          rotate: { start: 0, end: 720 }, color: [0xffffff, pal.light, pal.main], alpha: { start: 1, end: 0 },
          blendMode: Phaser.BlendModes.ADD,
        });
        break;
      case "earth":
        // Obsidian Warden: Tectonic magma boulder + rotating golden rune crest (NORMAL blend solid rock!)
        pushPart(add(pickTex(fxSeq("fx_earth_spire", 8)), undefined, 0.48 * s, 0.48 * s, DEPTH.projectile + 2, Phaser.BlendModes.NORMAL));
        if (this.scene.textures.exists("magic_sigil")) {
          pushPart(add("magic_sigil", pal.light, 0.28 * s, 0.28 * s, DEPTH.projectile + 3), dir * 8);
        }
        pushPart(add("glow", pal.main, 1.4 * s, 1.25 * s, DEPTH.projectile, Phaser.BlendModes.ADD, 0.32));
        animFps = 26;
        trail = this.scene.fx.trail(p, "shard", {
          speed: { min: 50, max: 165 }, lifespan: { min: 190, max: 360 }, frequency: 10,
          scale: { start: 0.76 * s, end: 0 }, color: [0xffffff, pal.light, pal.main], blendMode: Phaser.BlendModes.ADD,
        });
        break;
      case "cryo":
        // Cryo Archon: Crystalline Valkyrie frost-halberd lance + diamond sigil wake (NORMAL blend solid ice!)
        pushPart(add(pickTex(fxSeq("fx_ice_monolith", 8)), undefined, 0.48 * s, 0.52 * s, DEPTH.projectile + 2, Phaser.BlendModes.NORMAL));
        if (this.scene.textures.exists("blade_wave")) {
          pushPart(add("blade_wave", 0xe0faff, 0.48 * s, 0.34 * s, DEPTH.projectile + 3));
        }
        if (this.scene.textures.exists("magic_sigil")) {
          pushPart(add("magic_sigil", 0x7dd3fc, 0.24 * s, 0.24 * s, DEPTH.projectile + 1), dir * 6);
        }
        pushPart(add("glow", pal.main, 1.45 * s, 1.15 * s, DEPTH.projectile, Phaser.BlendModes.ADD, 0.34));
        animFps = 26;
        trail = this.scene.fx.trail(p, "shard", {
          speed: { min: 40, max: 165 }, lifespan: { min: 210, max: 400 }, frequency: 9,
          scale: { start: 0.82 * s, end: 0.05 }, rotate: { min: 0, max: 360 }, color: [0xffffff, pal.light, pal.main], blendMode: Phaser.BlendModes.ADD,
        });
        break;
      case "void":
        // Void Reaper: Gravitational Black Hole (NORMAL blend keeps jet-black center event horizon solid!)
        pushPart(add(pickTex(fxSeq("fx_void_orb", 8)), undefined, 0.62 * s, 0.62 * s, DEPTH.projectile + 2, Phaser.BlendModes.NORMAL));
        if (this.scene.textures.exists("magic_sigil")) {
          pushPart(add("magic_sigil", 0xd946ef, 0.34 * s, 0.34 * s, DEPTH.projectile + 1), dir * 5.5);
        }
        if (this.scene.textures.exists("blade_crescent")) {
          pushPart(add("blade_crescent", 0xf0abfc, 0.38 * s, 0.38 * s, DEPTH.projectile + 3, Phaser.BlendModes.ADD, 0.62), dir * 13);
        }
        pushPart(add("glow", pal.main, 1.7 * s, 1.7 * s, DEPTH.projectile, Phaser.BlendModes.ADD, 0.32));
        animFps = 28;
        trail = this.scene.fx.trail(p, "dot", {
          speed: { min: 30, max: 155 }, lifespan: { min: 220, max: 420 }, frequency: 9,
          scale: { start: 0.9 * s, end: 0 }, color: [0xffffff, pal.light, pal.main], blendMode: Phaser.BlendModes.ADD,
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
    const proj: Projectile = { ...spec, parts, spinRates, animKeys, animFps, trail, crackle, life: 1.6, age: 0, hitSet: new Set(), anchor: p };
    this.projectiles.push(proj);
  }

  private drawProjectileFx(p: Projectile) {
    const g = p.crackle!;
    g.clear();
    const pal = this.scene.paletteFor(p.owner);
    const dir = Math.sign(p.vx) || 1;
    const t = p.age;
    const s = p.size / 20;

    if (p.style === "volt") {
      for (let k = 0; k < 3; k += 1) {
        let x = p.x;
        let y = p.y;
        const ang = Math.random() * Math.PI * 2;
        const len = 14 + Math.random() * 20;
        g.lineStyle(1.5, k === 0 ? 0xffffff : pal.main, 0.9);
        g.beginPath();
        g.moveTo(x, y);
        for (let step = 0; step < 3; step += 1) {
          x += Math.cos(ang) * (len / 3) + (Math.random() - 0.5) * 8;
          y += Math.sin(ang) * (len / 3) + (Math.random() - 0.5) * 8;
          g.lineTo(x, y);
        }
        g.strokePath();
      }
      return;
    }

    if (p.style === "cryo") {
      // Rotating 6-point ice crystal + sharp forward lance triangle
      const r = 16 * s;
      g.lineStyle(2, 0xe0faff, 0.92);
      for (let i = 0; i < 3; i += 1) {
        const a = t * 6 + (i * Math.PI) / 3;
        g.lineBetween(p.x - Math.cos(a) * r, p.y - Math.sin(a) * r, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
      }
      g.fillStyle(0xffffff, 0.9);
      g.fillTriangle(p.x + dir * r * 1.4, p.y, p.x - dir * r * 0.4, p.y - 6 * s, p.x - dir * r * 0.4, p.y + 6 * s);
      return;
    }

    if (p.style === "void") {
      // Black-hole core + rotating magenta accretion rings + orbiting satellites
      const r = 15 * s;
      g.fillStyle(0x050210, 0.95);
      g.fillCircle(p.x, p.y, r * 0.72);
      g.lineStyle(2.4, 0xd946ef, 0.95);
      g.strokeCircle(p.x, p.y, r * 0.85);
      g.lineStyle(1.6, 0xffffff, 0.85);
      g.strokeEllipse(p.x, p.y, r * 2.6, r * 0.85);
      for (let i = 0; i < 3; i += 1) {
        const a = t * 11 + (i * Math.PI * 2) / 3;
        g.fillStyle(0xfdf4ff, 0.9);
        g.fillCircle(p.x + Math.cos(a) * r * 1.15, p.y + Math.sin(a) * r * 0.45, 2.8 * s);
      }
      return;
    }

    if (p.style === "plasma") {
      // Twin phase helix rings trailing along velocity
      for (let i = 0; i < 2; i += 1) {
        const px = p.x - dir * (8 + i * 11) * s;
        g.lineStyle(2, i === 0 ? 0xffffff : pal.main, 0.85 - i * 0.25);
        g.strokeEllipse(px, p.y, 10 * s, (22 - i * 4) * s);
      }
      return;
    }

    if (p.style === "fire") {
      // Spinning 3-blade flame vortex
      for (let i = 0; i < 3; i += 1) {
        const a = t * 14 + (i * Math.PI * 2) / 3;
        const fx = p.x + Math.cos(a) * 14 * s;
        const fy = p.y + Math.sin(a) * 14 * s;
        g.fillStyle(i === 0 ? 0xfff0a0 : pal.main, 0.85);
        g.fillCircle(fx, fy, 5 * s);
      }
      return;
    }

    if (p.style === "wind") {
      g.lineStyle(2.2, 0xffffff, 0.85);
      g.beginPath();
      g.arc(p.x, p.y, 20 * s, dir < 0 ? Math.PI - 0.8 : -0.8, dir < 0 ? Math.PI + 0.8 : 0.8);
      g.strokePath();
      return;
    }

    if (p.style === "earth") {
      const r = 14 * s;
      g.lineStyle(2.2, 0xffe6a8, 0.9);
      g.beginPath();
      for (let i = 0; i <= 6; i += 1) {
        const a = t * 9 + (i * Math.PI) / 3;
        const rx = p.x + Math.cos(a) * r;
        const ry = p.y + Math.sin(a) * r;
        if (i === 0) g.moveTo(rx, ry);
        else g.lineTo(rx, ry);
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
