import Phaser from "phaser";
import { DEPTH, GROUND_Y } from "../config/constants";
import { hasTex, setTex } from "./assets";
import type { Palette } from "./Fx";
import { loadSettings } from "./settings";

/** Frame rate independent exponential decay smoothing */
export const expDecay = (current: number, target: number, decayRate: number, dt: number): number => {
  return target + (current - target) * Math.exp(-decayRate * dt);
};

export const expDecayFactor = (k: number, dt: number): number => {
  return 1 - Math.exp(-k * dt);
};

export type AfterimageSnapshot = {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  texture: string;
  frame?: string;
  tint: number;
  alpha: number;
  life: number;
  maxLife: number;
  flipX: boolean;
  originX: number;
  originY: number;
  active: boolean;
};

/** Pre-allocated Ring Buffer for 12 Afterimages per Actor (Zero-GC, Atlas-Frame Aware) */
export class AfterimageRingBuffer {
  readonly pool: AfterimageSnapshot[] = [];
  private poolSize = 12;
  private head = 0;
  private ghosts: Phaser.GameObjects.Image[] = [];

  constructor(private scene: Phaser.Scene, private depth: number) {
    for (let i = 0; i < this.poolSize; i += 1) {
      this.pool.push({
        x: 0,
        y: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        texture: "",
        frame: undefined,
        tint: 0xffffff,
        alpha: 0,
        life: 0,
        maxLife: 0.18,
        flipX: false,
        originX: 0.5,
        originY: 1,
        active: false,
      });
      const img = this.scene.add.image(0, 0, "__WHITE").setVisible(false).setDepth(this.depth);
      img.setBlendMode(Phaser.BlendModes.ADD);
      this.ghosts.push(img);
    }
  }

  emitIntermediate(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    texture: string,
    frame: string | undefined,
    tint: number,
    scaleX: number,
    scaleY: number,
    rotation: number,
    steps = 2,
    flipX = false,
    originX = 0.5,
    originY = 1,
    startAlpha = 0.42,
    maxLife = 0.18,
  ) {
    for (let s = 1; s <= steps; s += 1) {
      const t = s / (steps + 1);
      const ix = fromX + (toX - fromX) * t;
      const iy = fromY + (toY - fromY) * t;
      this.push(ix, iy, texture, frame, tint, scaleX, scaleY, rotation, startAlpha * (0.65 + 0.35 * t), flipX, originX, originY, maxLife);
    }
  }

  push(
    x: number,
    y: number,
    texture: string,
    frame: string | undefined,
    tint: number,
    scaleX: number,
    scaleY: number,
    rotation: number,
    startAlpha = 0.45,
    flipX = false,
    originX = 0.5,
    originY = 1,
    maxLife = 0.18,
  ) {
    const snap = this.pool[this.head];
    snap.x = x;
    snap.y = y;
    snap.texture = texture;
    snap.frame = frame;
    snap.tint = tint;
    snap.scaleX = scaleX;
    snap.scaleY = scaleY;
    snap.rotation = rotation;
    snap.alpha = startAlpha;
    snap.maxLife = maxLife;
    snap.life = maxLife;
    snap.flipX = flipX;
    snap.originX = originX;
    snap.originY = originY;
    snap.active = true;

    this.head = (this.head + 1) % this.poolSize;
  }

  update(dt: number) {
    for (let i = 0; i < this.poolSize; i += 1) {
      const snap = this.pool[i];
      const ghost = this.ghosts[i];
      if (!snap.active) {
        if (ghost.visible) ghost.setVisible(false);
        continue;
      }
      snap.life -= dt;
      if (snap.life <= 0) {
        snap.active = false;
        ghost.setVisible(false);
        continue;
      }
      const progress = snap.life / snap.maxLife;
      ghost.setVisible(true);
      if (snap.frame !== undefined) {
        if (this.scene.textures.exists(snap.texture)) {
          if (ghost.texture.key !== snap.texture || ghost.frame.name !== snap.frame) {
            ghost.setTexture(snap.texture, snap.frame);
          }
        }
      } else if (hasTex(this.scene, snap.texture)) {
        setTex(ghost, snap.texture);
      }
      ghost.setFlipX(snap.flipX);
      ghost.setOrigin(snap.originX, snap.originY);
      ghost.setPosition(snap.x, snap.y);
      ghost.setScale(snap.scaleX, snap.scaleY);
      ghost.setRotation(snap.rotation);
      ghost.setTint(snap.tint);
      ghost.setAlpha(snap.alpha * progress * progress);
    }
  }

  destroy() {
    this.ghosts.forEach((g) => g.destroy());
    this.ghosts = [];
  }
}

/** Procedural Tapered Anime Crescent Smear Generator with Dark Ink Contrast Rim (Zero-GC) */
export class ProceduralSmearArc {
  private inkGraphics: Phaser.GameObjects.Graphics;
  private graphics: Phaser.GameObjects.Graphics;
  private life = 0;
  private maxLife = 0.14;
  private pal: Palette = { main: 0x18e6ff, light: 0xb5f6ff, dark: 0x054a6b, glow: 0x00f0ff };

  constructor(scene: Phaser.Scene) {
    this.inkGraphics = scene.add.graphics().setDepth(DEPTH.fx + 1);
    this.inkGraphics.setBlendMode(Phaser.BlendModes.NORMAL);
    this.graphics = scene.add.graphics().setDepth(DEPTH.fx + 2);
    this.graphics.setBlendMode(Phaser.BlendModes.ADD);
  }

  private drawCrescentPoly(
    gfx: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    peakThick: number,
    color: number,
    alpha: number,
  ) {
    const steps = 22;
    const outer: { x: number; y: number }[] = [];
    const inner: { x: number; y: number }[] = [];
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const ang = startAngle + (endAngle - startAngle) * t;
      // Skew thickness toward blade-tip end (t ~ 0.68) + subtle sakuga jagged ink ridges
      const skewT = Math.pow(t, 0.74);
      const profile = Math.pow(Math.sin(skewT * Math.PI), 0.72);
      const jagged = peakThick >= 18 ? Math.sin(t * 27) * 2.2 * profile : 0;
      const halfW = peakThick * 0.5 * profile;
      const rMid = radius + profile * 4 + jagged;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      outer.push({ x: cx + cos * (rMid + halfW), y: cy + sin * (rMid + halfW) });
      inner.push({ x: cx + cos * (rMid - halfW), y: cy + sin * (rMid - halfW) });
    }
    gfx.fillStyle(color, alpha);
    gfx.fillPoints([...outer, ...inner.reverse()], true);
  }

  trigger(
    cx: number,
    cy: number,
    facing: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    pal: Palette,
  ) {
    this.pal = pal;
    this.life = this.maxLife;
    const f = facing > 0 ? 1 : -1;

    this.inkGraphics.clear();
    this.graphics.clear();

    // 0. Dark ink contrast rim (NORMAL blend) so the anime slash pops cleanly over bright Neon backgrounds
    this.drawCrescentPoly(this.inkGraphics, cx, cy, radius, startAngle, endAngle, 30, 0x060913, 0.56);

    // 1. Saturated outer elemental crescent
    this.drawCrescentPoly(this.graphics, cx, cy, radius, startAngle, endAngle, 26, this.pal.main, 0.62);

    // 2. Luminous mid-glow crescent
    this.drawCrescentPoly(this.graphics, cx, cy, radius + 3, startAngle, endAngle, 15, this.pal.glow ?? this.pal.light, 0.85);

    // 3. Razor-sharp white-hot leading spine
    this.drawCrescentPoly(this.graphics, cx, cy, radius + 6, startAngle, endAngle, 6, 0xffffff, 0.96);

    // 4. Two kinetic wind-whip wisps streaming off the trailing edge
    for (let k = 0; k < 2; k += 1) {
      const wt = 0.35 + k * 0.3;
      const ang = startAngle + (endAngle - startAngle) * wt;
      const rx = cx + Math.cos(ang) * (radius + 6);
      const ry = cy + Math.sin(ang) * (radius + 6);
      this.graphics.lineStyle(2.2, this.pal.light, 0.72);
      this.graphics.beginPath();
      this.graphics.moveTo(rx, ry);
      this.graphics.lineTo(rx - f * (18 + k * 10), ry + (k === 0 ? -7 : 7));
      this.graphics.strokePath();
    }
  }

  update(dt: number) {
    if (this.life <= 0) {
      this.inkGraphics.clear();
      this.graphics.clear();
      return;
    }
    this.life -= dt;
    const p = Math.max(0, this.life / this.maxLife);
    const alpha = Math.pow(p, 0.72);
    this.inkGraphics.setAlpha(alpha * 0.9);
    this.graphics.setAlpha(alpha);
  }

  destroy() {
    this.inkGraphics.destroy();
    this.graphics.destroy();
  }
}

/** Zero-GC Tapered Energy Ribbon Trail for high-speed projectiles & dashing blades */
export class RibbonTrail {
  private gfx: Phaser.GameObjects.Graphics;
  private readonly capacity: number;
  private xs: Float32Array;
  private ys: Float32Array;
  private count = 0;
  private leftPts: { x: number; y: number }[] = [];
  private rightPts: { x: number; y: number }[] = [];

  constructor(scene: Phaser.Scene, capacity = 14, depth: number = DEPTH.projectile - 1) {
    this.capacity = capacity;
    this.xs = new Float32Array(capacity);
    this.ys = new Float32Array(capacity);
    for (let i = 0; i < capacity; i += 1) {
      this.leftPts.push({ x: 0, y: 0 });
      this.rightPts.push({ x: 0, y: 0 });
    }
    this.gfx = scene.add.graphics().setDepth(depth).setBlendMode(Phaser.BlendModes.ADD);
  }

  push(x: number, y: number) {
    if (this.count > 0 && Math.hypot(x - this.xs[0], y - this.ys[0]) < 4) return;
    const lim = Math.min(this.count, this.capacity - 1);
    for (let i = lim; i > 0; i -= 1) {
      this.xs[i] = this.xs[i - 1];
      this.ys[i] = this.ys[i - 1];
    }
    this.xs[0] = x;
    this.ys[0] = y;
    if (this.count < this.capacity) this.count += 1;
  }

  draw(colorMain: number, colorCore: number, headWidth = 16, alpha = 0.72) {
    if (!this.gfx.scene) return;
    this.gfx.clear();
    if (this.count < 2) return;

    const buildRibbon = (halfMax: number, poly: { x: number; y: number }[]) => {
      for (let i = 0; i < this.count; i += 1) {
        const nextIdx = Math.min(this.count - 1, i + 1);
        const prevIdx = Math.max(0, i - 1);
        let dx = this.xs[prevIdx] - this.xs[nextIdx];
        let dy = this.ys[prevIdx] - this.ys[nextIdx];
        const len = Math.hypot(dx, dy) || 1;
        dx /= len;
        dy /= len;
        const nx = -dy;
        const ny = dx;
        const frac = 1 - i / Math.max(1, this.count - 1);
        const hw = halfMax * Math.pow(frac, 1.35);
        this.leftPts[i].x = this.xs[i] + nx * hw;
        this.leftPts[i].y = this.ys[i] + ny * hw;
        this.rightPts[i].x = this.xs[i] - nx * hw;
        this.rightPts[i].y = this.ys[i] - ny * hw;
      }
      poly.length = 0;
      for (let i = 0; i < this.count; i += 1) poly.push(this.leftPts[i]);
      for (let i = this.count - 1; i >= 0; i -= 1) poly.push(this.rightPts[i]);
    };

    const poly: { x: number; y: number }[] = [];
    buildRibbon(headWidth * 0.5, poly);
    this.gfx.fillStyle(colorMain, alpha * 0.52);
    this.gfx.fillPoints(poly, true);

    buildRibbon(headWidth * 0.22, poly);
    this.gfx.fillStyle(colorCore, alpha * 0.88);
    this.gfx.fillPoints(poly, true);
  }

  fadeAndDestroy(scene: Phaser.Scene, duration = 180) {
    if (!this.gfx.scene) return;
    const g = this.gfx;
    scene.tweens.add({
      targets: g,
      alpha: 0,
      duration,
      ease: "Quad.easeOut",
      onComplete: () => g.destroy(),
    });
  }

  destroy() {
    if (this.gfx.scene) this.gfx.destroy();
  }
}

/** Reduce decorative effects only after frame time stays high for several frames. */
export class FramePacer {
  private averageMs = 1000 / 60;
  private sampleTimer = 0;
  private balanced = false;
  private limited = false;
  particleBudgetScale: number;
  avgFps = 60;

  constructor(private readonly particleCeiling = 1) {
    this.particleBudgetScale = particleCeiling;
  }

  record(deltaMs: number) {
    const delta = Math.min(deltaMs, 55);
    this.averageMs = expDecay(this.averageMs, delta, 4, delta / 1000);
    this.avgFps = 1000 / Math.max(1, this.averageMs);
    this.sampleTimer -= delta;
    if (this.sampleTimer <= 0) {
      this.balanced = loadSettings().graphicsQuality === "balanced";
      this.sampleTimer = 500;
    }
    if (this.averageMs > 21.5) this.limited = true;
    else if (this.averageMs < 18.2) this.limited = false;
    this.particleBudgetScale = this.balanced || this.limited ? Math.min(0.62, this.particleCeiling) : this.particleCeiling;
  }
}
