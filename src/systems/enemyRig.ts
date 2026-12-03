import type Phaser from "phaser";
import type { EnemyType } from "../config/content";
import type { EnemyState } from "./enemyMotion";

type LimbStyle = { hips: number; stride: number; lift: number; feet: number[] };

const LEGS: Partial<Record<EnemyType, LimbStyle>> = {
  crawler: { hips: 0.48, stride: 0.085, lift: 0.15, feet: [0.1, 0.29, 0.45, 0.84] },
  bomber: { hips: 0.61, stride: 0.09, lift: 0.19, feet: [0.09, 0.38, 0.63, 0.9] },
  mutant: { hips: 0.56, stride: 0.10, lift: 0.13, feet: [0.19, 0.76] },
  aegis: { hips: 0.59, stride: 0.071, lift: 0.096, feet: [0.34, 0.85] },
  aegis_prime: { hips: 0.55, stride: 0.074, lift: 0.105, feet: [0.28, 0.64] },
  boss: { hips: 0.62, stride: 0.065, lift: 0.11, feet: [0.34, 0.79] },
};

type Joint = {
  u: number;
  v: number;
  legWeight: number;
  stepOffset: number;
  foil: number;
  arm: number;
  reach: number;
  x: number;
  y: number;
};

const COLUMNS = [0, 0.16, 0.32, 0.5, 0.68, 0.84, 1];
const ROWS = [0, 0.2, 0.39, 0.57, 0.73, 0.87, 1];
const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const waveMask = (value: number, center: number, breadth: number) => clamp01(1 - Math.abs(value - center) / breadth);

export class EnemyRig {
  private readonly mesh: Phaser.GameObjects.Mesh;
  private readonly nodes: Joint[] = [];
  private readonly indices: number[] = [];
  private readonly legs?: LimbStyle;
  private tint = 0xffffff;

  constructor(scene: Phaser.Scene, private readonly art: Phaser.GameObjects.Image, private readonly type: EnemyType) {
    this.legs = LEGS[type];
    const positions: number[] = [];
    const uvs: number[] = [];
    const w = COLUMNS.length;
    for (let row = 0; row < ROWS.length; row++) {
      const v = ROWS[row];
      for (let col = 0; col < w; col++) {
        const u = COLUMNS[col];
        const leg = this.legs;
        const legWeight = leg ? Math.pow(clamp01((v - leg.hips) / (1 - leg.hips)), 1.25) : 0;
        let nearest = 0;
        if (leg) {
          for (let i = 1; i < leg.feet.length; i++) {
            if (Math.abs(u - leg.feet[i]) < Math.abs(u - leg.feet[nearest])) nearest = i;
          }
        }
        const wing = Math.pow(clamp01((0.55 - u) / 0.55), 1.35);
        const rearArm = waveMask(u, 0.19, 0.27) * waveMask(v, 0.57, 0.35);
        const leadingArm = waveMask(u, 0.85, 0.35) * waveMask(v, 0.56, 0.39);
        this.nodes.push({
          u, v, legWeight,
          stepOffset: (nearest % 2) * Math.PI + Math.floor(nearest / 2) * 0.51,
          foil: type === "drone" ? Math.pow(1 - v, 2) : wing,
          arm: rearArm - leadingArm,
          reach: leadingArm,
          x: 0,
          y: 0,
        });
        positions.push((u - art.originX) * art.width, (art.originY - v) * art.height);
        uvs.push(u, v);
        if (row < ROWS.length - 1 && col < w - 1) {
          const index = row * w + col;
          this.indices.push(index, index + w, index + 1, index + 1, index + w, index + w + 1);
        }
      }
    }

    this.mesh = scene.add.mesh(art.x, art.y, art.texture.key, art.frame.name, positions, uvs, this.indices)
      .setSize(1, 1)
      .setDepth(art.depth)
      .setVisible(false)
      .setActive(false);
    this.mesh.setOrtho(1, 1);
    this.mesh.hideCCW = false;
    this.mesh.ignoreDirtyCache = true;
    art.setVisible(false);
  }

  update(time: number, stride: number, velocity: number, state: EnemyState, progress: number, shown: boolean) {
    const { art, mesh } = this;
    const visible = shown && art.alpha > 0;
    mesh.setVisible(visible).setActive(visible);
    if (!mesh.visible) return;
    const walk = state === "move" || state === "idle" ? clamp01(velocity) : 0;
    const phase = stride * Math.PI * 2;
    const phaseSin = Math.sin(phase);
    const windup = state === "windup" ? progress : 0;
    const action = state === "active" ? Math.pow(1 - progress, 0.55) : 0;
    const fall = state === "dying" ? progress : 0;
    const flapRate = this.type === "hunter" ? 9.5 : this.type === "sniper" ? 5.6 : 7;
    const flutter = Math.sin(time * flapRate);
    const { legs } = this;

    for (const node of this.nodes) {
      const { u, v, foil, arm, reach, stepOffset, legWeight } = node;
      let x = u;
      let y = v;
      if (legs) {
        const footPhase = phase + stepOffset;
        const slide = Math.sin(footPhase);
        const lift = Math.max(0, Math.cos(footPhase));
        x += walk * legWeight * legs.stride * slide;
        y -= walk * legWeight * legs.lift * lift;
        if (this.type === "crawler" || this.type === "bomber") {
          x += action * legWeight * (u - 0.45) * 0.15;
          y -= (windup * 0.055 + action * 0.11) * legWeight;
        } else {
          x += (phaseSin * walk * 0.04 + windup * 0.032) * arm + action * reach * 0.1;
          y += (phaseSin * walk * 0.035 + action * 0.045) * arm - windup * reach * 0.055;
        }
      } else if (this.type === "archon_zero") {
        const finPhase = Math.sin(time * 5.7 + v * 8);
        x -= (finPhase * 0.05 + windup * 0.07 + action * 0.04) * foil;
        y += (finPhase * 0.074 - windup * 0.04) * foil;
        y += Math.sin(time * 6.2 + u * 4) * waveMask(u, 0.38, 0.38) * Math.max(0, v - 0.62) * 0.15;
        x += action * reach * 0.10;
      } else if (this.type === "drone") {
        x += (flutter * 0.018 + (windup + action) * 0.085) * foil * (u - 0.5);
        y -= (Math.cos(time * 5) * 0.028 + windup * 0.045 + action * 0.065) * foil;
      } else {
        x -= (flutter * 0.039 + windup * 0.047) * foil;
        y += (Math.sin(time * flapRate + v * 3) * 0.123 - windup * 0.1) * foil;
        x -= action * reach * 0.055;
      }

      node.x = ((art.flipX ? 1 - x : x) - art.originX) * art.width;
      node.y = (art.originY - y - fall * reach * 0.11) * art.height;
    }

    for (let i = 0; i < this.indices.length; i++) {
      const node = this.nodes[this.indices[i]];
      const vertex = mesh.vertices[i];
      vertex.x = node.x;
      vertex.y = node.y;
    }
    this.syncTransform();
  }

  syncTransform() {
    const { art, mesh } = this;
    if (!mesh.visible) return;
    const tint = art.tintTopLeft;
    if (tint !== this.tint) {
      this.tint = tint;
      mesh.setTint(tint);
    }
    mesh.tintFill = art.tintFill;
    mesh.setAlpha(art.alpha).setPosition(art.x, art.y).setScale(art.scaleX, art.scaleY).setRotation(art.rotation);
  }

  destroy() {
    this.mesh.destroy();
  }
}
