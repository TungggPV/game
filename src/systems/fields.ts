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
  vx?: number;
  launchOnTick?: number;
  freezeEvery?: number;
  energyAura?: boolean;
  tickCount: number;
  g: Phaser.GameObjects.Graphics;
  sigil?: Phaser.GameObjects.Image;
  sprite?: Phaser.GameObjects.Image;
  blendSprite?: Phaser.GameObjects.Image;
  orbitals?: Phaser.GameObjects.Image[];
  animKeys?: string[];
  animFps?: number;
  age: number;
  arcTick?: number;
  particles?: Phaser.GameObjects.Particles.ParticleEmitter;
  anchor?: { x: number; y: number };
};

export class FieldSystem {
  fields: Field[] = [];

  constructor(private scene: GameScene) {}

  update(dt: number) {
    const [minX, maxX] = this.scene.arenaBounds();
    for (const f of this.fields) {
      f.time -= dt;
      f.age += dt;
      f.acc += dt;
      if (f.vx) {
        f.x = Phaser.Math.Clamp(f.x + f.vx * dt, minX + 60, maxX - 60);
        if (f.anchor) {
          f.anchor.x = f.x;
          f.anchor.y = f.y;
        }
        for (const t of this.scene.targetsFor(f.owner)) {
          if (!t.dead && Math.abs(t.x - f.x) < f.radius * 1.15) {
            t.x += Math.sign(f.x - t.x) * 115 * dt;
          }
        }
      } else if (f.style === "spiral") {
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
            t.x += Math.sign(f.x - t.x) * 110 * dt;
          }
        }
      }
      this.drawField(f, dt);
      if (f.acc >= f.tick) {
        f.acc = 0;
        f.tickCount += 1;
        const doFreeze = !!f.freezeEvery && f.tickCount % f.freezeEvery === 0;
        const tickHit: Hit = {
          ...f.hit,
          launch: f.launchOnTick ?? f.hit.launch,
          stun: doFreeze ? 0.9 : f.hit.stun,
          shatterBonus: f.style === "blizzard",
        };
        const count = this.scene.areaHit(f.owner, f.x, f.y, f.radius, tickHit);
        const strike = count > 0 && (f.style === "cage" || f.tickCount % 2 === 1);
        if (strike || doFreeze) {
          this.scene.fx.spell({
            phase: "impact", element: f.owner.def.element, kind: f.style === "spiral" ? "moving_cyclone" : "field",
            x: f.x, y: f.y, facing: f.owner.facing, radius: f.radius * (doFreeze ? 0.84 : 0.66), duration: 330, palette: f.owner.activePal,
          });
        }
        if (f.energyAura && !f.owner.dead && Math.abs(f.owner.x - f.x) <= f.radius * 1.45) {
          f.owner.gainEnergy(3);
          this.scene.fx.lightning(f.x, GROUND_Y - 70, f.owner.cx, f.owner.cy, f.color, 0.55, 0, 120);
        }
        if (count > 0 && f.style === "cage") {
          for (const t of this.scene.targetsFor(f.owner)) {
            if (!t.dead && Math.abs(t.x - f.x) <= f.radius) {
              this.scene.fx.lightning(f.x, GROUND_Y - 78, t.cx, t.cy, f.color, 0.95, 1, 160);
            }
          }
          this.scene.fx.sparks(f.x, f.y, f.color, 1, 6, 360, 60);
        } else if (f.style === "blizzard" && (doFreeze || count > 0)) {
          if (this.scene.textures.exists("shock_wave")) {
            this.scene.fx.ring(f.x, GROUND_Y - 8, 0xe0faff, f.radius * (doFreeze ? 1.2 : 0.95), 260, 0.28, "shock_wave");
          }
          if (doFreeze) {
            this.scene.fx.shards(f.x, GROUND_Y - 40, PALETTE.cryo, 14, 520);
          }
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

  spawnField(spec: Omit<Field, "g" | "acc" | "time" | "age" | "tickCount"> & { duration: number }) {
    const pal = spec.owner.activePal;
    const isSkin = spec.owner.skinId !== "default";
    const g = this.scene.add.graphics().setDepth(DEPTH.shadow + 3).setBlendMode(Phaser.BlendModes.ADD);
    const runeKey = hasTex(this.scene, "fx_arcane_rune") ? "fx_arcane_rune" : "magic_sigil";
    const runeDim = runeKey === "fx_arcane_rune" ? 280 : 384;
    const sigil = hasTex(this.scene, runeKey)
      ? addImg(this.scene, spec.x, GROUND_Y - 2, runeKey)
          .setTint(pal.main)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setScale((spec.radius * 1.95) / runeDim, ((spec.radius * 1.95) / runeDim) * 0.24)
          .setAlpha(0.74)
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
            .setTint(isSkin ? pal.main : 0xffffff)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setDepth(depth)
        : undefined;
    const sprite = mk(DEPTH.fx);
    const blendSprite = mk(DEPTH.fx + 1);
    if (isBliz) {
      sprite?.setScale((spec.radius * 1.72) / 260, ((spec.radius * 1.72) / 260) * 0.36);
      blendSprite?.setScale((spec.radius * 1.72) / 260, ((spec.radius * 1.72) / 260) * 0.36);
    } else if (spec.style === "cage") {
      const sc = Math.max(0.76, (spec.radius * 1.55) / 260);
      sprite?.setScale(sc);
      blendSprite?.setScale(sc);
    } else {
      const sc = Math.max(0.8, (spec.radius * 1.42) / 250);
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
      particles = this.scene.fx.trail(anchor, "fx_smoke_plume", {
        emitZone: { type: "random", source: new Phaser.Geom.Circle(0, 18, spec.radius * 0.72) as unknown as Phaser.Types.GameObjects.Particles.RandomZoneSource },
        speedY: { min: -28, max: 18 },
        speedX: { min: -65, max: 65 },
        lifespan: { min: 450, max: 850 },
        frequency: 45,
        scale: { start: 0.38, end: 0.85 },
        alpha: { start: 0.24, end: 0 },
        rotate: { min: 0, max: 360 },
        tint: pal.light,
        blendMode: Phaser.BlendModes.ADD,
      });
    }
    const orbitals: Phaser.GameObjects.Image[] = [];
    if (spec.style === "spiral" && hasTex(this.scene, "fx_proj_wind")) {
      for (let i = 0; i < 2; i += 1) {
        orbitals.push(
          addImg(this.scene, spec.x, GROUND_Y - 78, "fx_proj_wind")
            .setTint(isSkin ? pal.main : 0xffffff)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setScale(0.42)
            .setDepth(DEPTH.fx + 2),
        );
      }
    } else if (spec.style === "blizzard" && hasTex(this.scene, "fx_crystal_shard")) {
      for (let i = 0; i < 5; i += 1) {
        orbitals.push(
          addImg(this.scene, spec.x, GROUND_Y - 68, "fx_crystal_shard")
            .setTint(i % 2 === 0 ? pal.light : pal.main)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setScale(0.32)
            .setDepth(DEPTH.fx + 2),
        );
      }
    }
    this.scene.fx.spell({
      phase: "release", element: spec.owner.def.element, kind: spec.style === "spiral" ? "moving_cyclone" : "field",
      x: spec.x, y: spec.y, facing: spec.owner.facing, radius: spec.radius * 0.84, duration: 460, palette: pal,
    });
    this.fields.push({ ...spec, g, sigil, sprite, blendSprite, orbitals, animKeys, animFps, age: 0, tickCount: 0, arcTick: 0.02, particles, anchor, time: spec.duration, acc: 0 });
  }

  private drawField(f: Field, dt: number) {
    const fade = Math.min(1, f.time * 2);
    if (f.sigil) {
      f.sigil
        .setPosition(f.x, GROUND_Y - 2)
        .setRotation(f.age * (f.style === "spiral" ? 2.4 : 1.15))
        .setAlpha(0.72 * fade);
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
        f.sprite.setRotation(f.age * 1.8);
        f.blendSprite?.setRotation(f.sprite.rotation);
      } else if (f.style === "spiral") {
        f.sprite.setPosition(f.x, GROUND_Y + 6);
        f.blendSprite?.setPosition(f.x, GROUND_Y + 6);
      }
      const pulse = 1 + Math.sin(f.age * 10) * 0.04;
      const baseSc =
        f.style === "blizzard"
          ? (f.radius * 1.72) / 260
          : Math.max(0.78, (f.radius * 1.48) / 260);
      f.sprite
        .setScale(baseSc * pulse, (f.style === "blizzard" ? baseSc * 0.36 : baseSc) * pulse)
        .setAlpha(0.73 * fade * (1 - frac));
      if (f.blendSprite) {
        if (hasTex(this.scene, kNext)) setTex(f.blendSprite, kNext);
        f.blendSprite
          .setScale(f.sprite.scaleX, f.sprite.scaleY)
          .setAlpha(0.73 * fade * frac);
      }
    }

    const g = f.g;
    g.clear();
    const pal = f.owner.activePal;
    const floor = GROUND_Y - 6;
    const r = f.radius;
    const tick = Math.min(1, f.acc / Math.max(0.01, f.tick));
    g.lineStyle(2, pal.main, 0.45 * fade).strokeEllipse(f.x, floor, r * 2, r * 0.34, 24);
    g.lineStyle(1.25, pal.light, (0.1 + tick * 0.36) * fade).strokeEllipse(f.x, floor, r * (1.04 + tick * 0.86), r * 0.23, 20);
    g.lineStyle(2, pal.light, 0.72 * fade);
    for (const side of [-1, 1]) {
      const edge = f.x + r * side;
      g.lineBetween(edge, floor - 8, edge, floor + 5);
      g.lineBetween(edge, floor + 5, edge - side * 12, floor + 8);
    }
    if (f.style === "blizzard") {
      f.orbitals?.forEach((orb, idx) => {
        const a = f.age * 3.6 + (idx * Math.PI * 2) / 5;
        orb
          .setPosition(f.x + Math.cos(a) * (f.radius * 0.7), GROUND_Y - 58 + Math.sin(a * 2) * 26)
          .setRotation(a + Math.PI * 0.5)
          .setAlpha(0.86 * fade);
      });
    } else if (f.style === "cage") {
      f.arcTick = (f.arcTick ?? 0) - dt;
      if (f.arcTick <= 0) {
        f.arcTick = this.scene.framePacer.particleBudgetScale >= 0.9 ? 0.1 : 0.19;
        const a1 = Math.random() * Math.PI;
        const a2 = a1 + (Math.random() - 0.5) * 1.4;
        const r = f.radius * 0.9;
        const sx = f.x + Math.cos(a1) * r;
        const sy = GROUND_Y - 22 - Math.sin(a1) * r * 0.72;
        const ex = f.x + Math.cos(a2) * r;
        const ey = GROUND_Y - 10;
        this.scene.fx.lightning(sx, sy, ex, ey, pal.light, 0.9, 1, 120);
      }
    } else if (f.style === "spiral") {
      f.orbitals?.forEach((orb, idx) => {
        const a = f.age * 8.5 + idx * Math.PI;
        orb
          .setPosition(f.x + Math.cos(a) * (f.radius * 0.44), GROUND_Y - 76 + Math.sin(a) * 22)
          .setRotation(a + Math.PI * 0.5)
          .setAlpha(0.84 * fade);
      });
    }
  }
}
