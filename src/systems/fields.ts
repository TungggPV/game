import Phaser from "phaser";
import { DEPTH, GROUND_Y } from "../config/constants";
import type { Hit } from "../entities/Actor";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import { addImg, hasTex, setTex } from "./assets";
import { fxSeq, PALETTE } from "./Fx";

export type FieldStyle = "cage" | "spiral" | "blizzard";

export type Field = {
  owner: Hero;
  offset: number;
  x: number;
  y: number;
  radius: number;
  time: number;
  tick: number;
  acc: number;
  color: number;
  style: FieldStyle;
  hit: Hit;
  g: Phaser.GameObjects.Graphics;
  sigil?: Phaser.GameObjects.Image;
  sprite?: Phaser.GameObjects.Image;
  blendSprite?: Phaser.GameObjects.Image;
  orbitals?: Phaser.GameObjects.Image[];
  animKeys?: string[];
  animFps?: number;
  age: number;
  particles?: Phaser.GameObjects.Particles.ParticleEmitter;
  anchor?: { x: number; y: number };
};

export class FieldSystem {
  fields: Field[] = [];

  constructor(private scene: GameScene) {}

  update(dt: number) {
    for (const f of this.fields) {
      f.time -= dt;
      f.age += dt;
      f.acc += dt;
      if (f.style === "spiral") {
        f.x = f.owner.x + f.owner.facing * f.offset;
        f.y = f.owner.y - 70;
        if (f.anchor) {
          f.anchor.x = f.x;
          f.anchor.y = f.y;
        }
      }
      if (f.style === "blizzard") {
        for (const t of this.scene.targetsFor(f.owner)) {
          if (!t.dead && Math.abs(t.x - f.x) < f.radius * 1.15) {
            t.x += Math.sign(f.x - t.x) * 85 * dt;
          }
        }
      }
      this.drawField(f);
      if (f.acc >= f.tick) {
        f.acc = 0;
        const count = this.scene.areaHit(f.owner, f.x, f.y, f.radius, f.hit);
        if (count > 0 && f.style === "cage") {
          for (const t of this.scene.targetsFor(f.owner)) {
            if (!t.dead && Math.abs(t.x - f.x) <= f.radius) {
              this.scene.fx.lightning(f.x, GROUND_Y - 78, t.cx, t.cy, f.color, 0.9, 1, 160);
            }
          }
          this.scene.fx.sparks(f.x, f.y, f.color, 1, 6, 360, 60);
        } else if (count > 0 && f.style === "blizzard" && this.scene.textures.exists("shock_wave")) {
          this.scene.fx.ring(f.x, GROUND_Y - 8, 0xe0faff, f.radius * 0.95, 260, 0.28, "shock_wave");
        }
      }
      if (f.time <= 0) {
        f.g.destroy();
        f.sigil?.destroy();
        f.sprite?.destroy();
        f.blendSprite?.destroy();
        f.orbitals?.forEach((o) => o.destroy());
        this.scene.fx.stopTrail(f.particles, 500);
      }
    }
    this.fields = this.fields.filter((f) => f.time > 0);
  }

  clear() {
    this.fields.forEach((f) => {
      f.g.destroy();
      f.sigil?.destroy();
      f.sprite?.destroy();
      f.blendSprite?.destroy();
      f.orbitals?.forEach((o) => o.destroy());
      this.scene.fx.stopTrail(f.particles, 100);
    });
    this.fields = [];
  }

  spawnField(spec: Omit<Field, "g" | "acc" | "time" | "age"> & { duration: number }) {
    const pal = PALETTE[spec.owner.def.element];
    const g = this.scene.add.graphics().setDepth(DEPTH.fx - 1);
    const sigil = this.scene.textures.exists("magic_sigil")
      ? this.scene.add
          .image(spec.x, GROUND_Y - 2, "magic_sigil")
          .setTint(pal.main)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setScale((spec.radius * 1.9) / 384, ((spec.radius * 1.9) / 384) * 0.28)
          .setAlpha(0.72)
          .setDepth(DEPTH.shadow + 2)
      : undefined;
    const animKeys =
      spec.style === "cage"
        ? fxSeq("fx_volt_dome", 8)
        : spec.style === "blizzard"
        ? fxSeq("fx_cryo_blizzard", 8)
        : fxSeq("fx_wind_tornado", 8);
    const animFps = spec.style === "spiral" ? 22 : 20;
    const isBliz = spec.style === "blizzard";
    const mk = (depth: number) =>
      hasTex(this.scene, animKeys[0])
        ? addImg(this.scene, spec.x, isBliz ? GROUND_Y - 12 : GROUND_Y + 6, animKeys[0])
            .setOrigin(0.5, isBliz ? 0.5 : 1)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setDepth(depth)
        : undefined;
    const sprite = mk(DEPTH.fx);
    const blendSprite = mk(DEPTH.fx + 1);
    if (isBliz) {
      sprite?.setScale((spec.radius * 1.65) / 280, ((spec.radius * 1.65) / 280) * 0.42);
      blendSprite?.setScale((spec.radius * 1.65) / 280, ((spec.radius * 1.65) / 280) * 0.42);
    } else if (spec.style === "cage") {
      const sc = Math.max(0.72, (spec.radius * 1.45) / 260);
      sprite?.setScale(sc);
      blendSprite?.setScale(sc);
    } else {
      const sc = Math.max(0.75, (spec.radius * 1.35) / 260);
      sprite?.setScale(sc);
      blendSprite?.setScale(sc);
    }

    let particles: Phaser.GameObjects.Particles.ParticleEmitter | undefined;
    const anchor = { x: spec.x, y: spec.y };
    if (spec.style === "spiral") {
      particles = this.scene.fx.trail(anchor, "leaf", {
        speed: { min: 60, max: 220 },
        lifespan: { min: 260, max: 480 },
        frequency: 18,
        scale: { start: 0.6, end: 0.1 },
        rotate: { start: 0, end: 360 },
        color: [pal.light, pal.main, pal.dark],
        blendMode: Phaser.BlendModes.ADD,
      });
    } else if (spec.style === "blizzard") {
      particles = this.scene.fx.trail(anchor, "shard", {
        emitZone: { type: "random", source: new Phaser.Geom.Circle(0, 0, spec.radius * 0.75) as unknown as Phaser.Types.GameObjects.Particles.RandomZoneSource },
        speedY: { min: 40, max: 160 },
        speedX: { min: -70, max: 70 },
        lifespan: { min: 320, max: 620 },
        frequency: 16,
        scale: { start: 0.7, end: 0.08 },
        rotate: { min: 0, max: 360 },
        color: [0xffffff, 0xe0faff, 0x38bdf8],
        blendMode: Phaser.BlendModes.ADD,
      });
    }
    const orbitals: Phaser.GameObjects.Image[] = [];
    if (spec.style === "spiral" && this.scene.textures.exists("blade_crescent")) {
      for (let i = 0; i < 3; i += 1) {
        orbitals.push(
          this.scene.add
            .image(spec.x, GROUND_Y - 76, "blade_crescent")
            .setTint(i === 0 ? 0xffffff : pal.main)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setScale(0.46)
            .setDepth(DEPTH.fx + 2),
        );
      }
    } else if (spec.style === "blizzard") {
      for (let i = 0; i < 4; i += 1) {
        orbitals.push(
          this.scene.add
            .image(spec.x, GROUND_Y - 70, "shard")
            .setTint(i % 2 === 0 ? 0xffffff : 0x7dd3fc)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setScale(0.9)
            .setDepth(DEPTH.fx + 2),
        );
      }
    }
    this.fields.push({ ...spec, g, sigil, sprite, blendSprite, orbitals, animKeys, animFps, age: 0, particles, anchor, time: spec.duration, acc: 0 });
  }

  private drawField(f: Field) {
    const fade = Math.min(1, f.time * 2);
    if (f.sigil) {
      f.sigil
        .setPosition(f.x, GROUND_Y - 2)
        .setRotation(f.age * (f.style === "spiral" ? 2.4 : 1.15))
        .setAlpha(0.68 * fade);
    }
    if (f.sprite && f.animKeys?.length) {
      const phase = f.age * (f.animFps ?? 14);
      const curIdx = Math.floor(phase) % f.animKeys.length;
      const nextIdx = (curIdx + 1) % f.animKeys.length;
      const frac = phase - Math.floor(phase);
      const kCur = f.animKeys[curIdx];
      const kNext = f.animKeys[nextIdx];
      if (hasTex(this.scene, kCur)) setTex(f.sprite, kCur);
      if (f.style === "blizzard") {
        f.sprite.rotation += 0.03;
        f.blendSprite?.setRotation(f.sprite.rotation);
      } else if (f.style === "spiral") {
        f.sprite.setPosition(f.x, GROUND_Y + 6);
        f.blendSprite?.setPosition(f.x, GROUND_Y + 6);
      }
      const pulse = 1 + Math.sin(f.age * 10) * 0.04;
      const baseSc =
        f.style === "blizzard"
          ? (f.radius * 1.65) / 280
          : Math.max(0.74, (f.radius * 1.4) / 260);
      f.sprite
        .setScale(baseSc * pulse, (f.style === "blizzard" ? baseSc * 0.42 : baseSc) * pulse)
        .setAlpha(0.92 * fade * (1 - frac));
      if (f.blendSprite) {
        if (hasTex(this.scene, kNext)) setTex(f.blendSprite, kNext);
        f.blendSprite
          .setScale(f.sprite.scaleX, f.sprite.scaleY)
          .setAlpha(0.92 * fade * frac);
      }
    }

    const g = f.g;
    g.clear();
    if (f.style === "blizzard") {
      g.lineStyle(2.0, 0x7dd3fc, 0.55 * fade).strokeEllipse(f.x, GROUND_Y - 4, f.radius * 2, f.radius * 0.36);
      // Rotating 6-ray sacred crystalline snowflake geometry on floor!
      for (let i = 0; i < 6; i += 1) {
        const a = f.age * 1.6 + (i * Math.PI) / 3;
        const rx = f.x + Math.cos(a) * f.radius * 0.92;
        const ry = GROUND_Y - 4 + Math.sin(a) * f.radius * 0.17;
        g.lineStyle(2.2, i % 2 === 0 ? 0xffffff : 0x7dd3fc, 0.65 * fade);
        g.lineBetween(f.x, GROUND_Y - 4, rx, ry);
      }
      f.orbitals?.forEach((orb, idx) => {
        const a = f.age * 3.8 + (idx * Math.PI) / 2;
        orb
          .setPosition(f.x + Math.cos(a) * (f.radius * 0.72), GROUND_Y - 68 + Math.sin(a * 2) * 28)
          .setRotation(a + Math.PI * 0.5)
          .setAlpha(0.85 * fade);
      });
    } else if (f.style === "cage") {
      // Hexagonal 6-pillar Tesla Thunder Prison Dome!
      const mainCol = PALETTE.volt.main;
      g.lineStyle(2.4, mainCol, 0.62 * fade).strokeEllipse(f.x, GROUND_Y - 2, f.radius * 1.95, f.radius * 0.34);
      g.lineStyle(1.8, 0xffffff, 0.55 * fade).strokeEllipse(f.x, GROUND_Y - 128, f.radius * 1.5, f.radius * 0.26);
      for (let i = 0; i < 6; i += 1) {
        const a = f.age * 1.4 + (i * Math.PI) / 3;
        const bx = f.x + Math.cos(a) * f.radius * 0.96;
        const by = GROUND_Y - 2 + Math.sin(a) * f.radius * 0.17;
        const tx = f.x + Math.cos(a) * f.radius * 0.75;
        const ty = GROUND_Y - 128 + Math.sin(a) * f.radius * 0.13;
        g.lineStyle(2.6, i % 2 === 0 ? 0xffffff : mainCol, 0.78 * fade);
        g.beginPath();
        g.moveTo(bx, by);
        g.lineTo((bx + tx) * 0.5 + (Math.random() - 0.5) * 10, (by + ty) * 0.5);
        g.lineTo(tx, ty);
        g.strokePath();
        g.fillStyle(0xffffff, 0.9 * fade);
        g.fillCircle(tx, ty, 3.2);
      }
    } else if (f.style === "spiral") {
      f.orbitals?.forEach((orb, idx) => {
        const a = f.age * 9.5 + (idx * Math.PI * 2) / 3;
        orb
          .setPosition(f.x + Math.cos(a) * (f.radius * 0.42), GROUND_Y - 76 + Math.sin(a) * 24)
          .setRotation(a + 0.8)
          .setAlpha(0.82 * fade);
      });
    }
  }
}
