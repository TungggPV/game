import type Phaser from "phaser";
import { unit, type HeroMotion } from "./heroMotion";
import type { LocomotionPose } from "./heroLocomotion";
import type { FinisherPose } from "./finisherCinematics";

type RigProfile = {
  kind: "blade" | "gauntlet" | "scythe";
  origin: number;
  hips: number;
  rearBoot: number;
  leadBoot: number;
  shoulder: [number, number];
  guard: [number, number];
  cloth: number;
  weapon: number;
};

const RIGS: Record<string, RigProfile> = {
  nova_blade_moonsteel_idle: {
    kind: "blade", origin: 0.39, hips: 0.49, rearBoot: 0.14, leadBoot: 0.51,
    shoulder: [0.25, 0.29], guard: [0.50, 0.33], cloth: 0.48, weapon: 0.71,
  },
  crimson_flare_tideforge_idle: {
    kind: "gauntlet", origin: 0.46, hips: 0.49, rearBoot: 0.14, leadBoot: 0.72,
    shoulder: [0.60, 0.31], guard: [0.35, 0.31], cloth: 0, weapon: 0.73,
  },
  void_reaper_bloodmoon_idle: {
    kind: "scythe", origin: 0.46, hips: 0.51, rearBoot: 0.15, leadBoot: 0.69,
    shoulder: [0.51, 0.39], guard: [0.44, 0.36], cloth: 1, weapon: 0.86,
  },
};

const COLUMNS = [0, 0.12, 0.24, 0.35, 0.45, 0.55, 0.65, 0.76, 0.88, 1];
const ROWS = [0, 0.14, 0.28, 0.42, 0.53, 0.65, 0.77, 0.89, 1];
const STANCE = 0.57;

type Point = {
  u: number;
  v: number;
  leg: number;
  lead: number;
  cloth: number;
  weapon: number;
  guard: number;
  torso: number;
  x: number;
  y: number;
  fromX: number;
  fromY: number;
};

const centered = (value: number, at: number, width: number) => unit(1 - Math.abs(value - at) / width);
const ease = (t: number) => t * t * (3 - 2 * t);
const frac = (n: number) => n - Math.floor(n);

export const heroRigAnchor = (key: string) => RIGS[key]?.origin ?? 0.5;

// Each boot stays on the floor while it moves opposite the body, then lifts during its return.
function bootMotion(phase: number) {
  if (phase < STANCE) return { x: 1 - 2 * phase / STANCE, y: 0 };
  const step = (phase - STANCE) / (1 - STANCE);
  return { x: 2 * ease(step) - 1, y: Math.sin(step * Math.PI) };
}

export class HeroRig {
  private readonly mesh: Phaser.GameObjects.Mesh;
  private readonly points: Point[] = [];
  private readonly indices: number[] = [];
  private readonly profile: RigProfile;
  private tint = 0xffffff;
  private strikeBlend = 0;

  constructor(scene: Phaser.Scene, private readonly sprite: Phaser.GameObjects.Image, skinKey: string) {
    this.profile = RIGS[skinKey] ?? RIGS.nova_blade_moonsteel_idle;
    const { kind, shoulder, guard, leadBoot, rearBoot, hips } = this.profile;
    const verts: number[] = [];
    const uvs: number[] = [];
    const columns = COLUMNS.length;

    for (let row = 0; row < ROWS.length; row++) {
      const v = ROWS[row];
      for (let col = 0; col < columns; col++) {
        const u = COLUMNS[col];
        const leg = Math.pow(unit((v - hips) / (1 - hips)), 1.1);
        const footMix = ease(unit((u - rearBoot) / Math.max(0.075, leadBoot - rearBoot)));
        const cloth = (1 - ease(unit((u - 0.10) / 0.27))) * ease(unit((v - 0.41) / 0.26));
        const armWeight = ease(unit((u - shoulder[0] + 0.10) / 0.24));
        const brace = armWeight * (1 - ease(unit((v - 0.44) / 0.24))) * unit(v * 7);
        const blade = centered(v, 0.475 + u * 0.34, 0.145);
        const scythe = Math.max(centered(v, 0.86 - u * 0.86, 0.15), unit((u - 0.59) / 0.27) * unit((0.64 - v) / 0.18));
        const weapon = kind === "blade" ? Math.max(blade, centered(u, 0.16, 0.20) * centered(v, 0.42, 0.25))
          : kind === "scythe" ? Math.max(brace * 0.45, scythe) : brace;
        const guardX = kind === "blade" ? guard[0] + 0.045 : guard[0] - 0.15;
        this.points.push({
          u, v, leg, lead: footMix, cloth, weapon,
          guard: centered(u, guardX, 0.24) * centered(v, guard[1] + 0.12, 0.37),
          torso: (1 - ease(unit((v - 0.27) / 0.51))) * (1 - cloth * 0.7),
          x: 0, y: 0, fromX: 0, fromY: 0,
        });
        verts.push((u - sprite.originX) * sprite.width, (sprite.originY - v) * sprite.height);
        uvs.push(u, v);
        if (row < ROWS.length - 1 && col < columns - 1) {
          const a = row * columns + col;
          this.indices.push(a, a + columns, a + 1, a + 1, a + columns, a + columns + 1);
        }
      }
    }

    this.mesh = scene.add.mesh(sprite.x, sprite.y, sprite.texture.key, sprite.frame.name, verts, uvs, this.indices)
      .setSize(1, 1)
      .setDepth(sprite.depth)
      .setVisible(false)
      .setActive(false);
    this.mesh.setOrtho(1, 1);
    this.mesh.hideCCW = false;
    this.mesh.ignoreDirtyCache = true;
    sprite.setVisible(false);
  }

  blendIntoStrike() {
    if (!this.mesh.visible) return;
    for (const point of this.points) {
      point.fromX = point.x;
      point.fromY = point.y;
    }
    this.strikeBlend = 0.072;
  }

  update(motion: HeroMotion, phase: number, strideLength: number, t: number, dt: number, shown: boolean, yaw: number, travel?: LocomotionPose, finisher?: FinisherPose) {
    const sprite = this.sprite;
    this.mesh.setVisible(shown && sprite.alpha > 0).setActive(shown && sprite.alpha > 0);
    const blend = motion.impact > 0 ? 0 : ease(this.strikeBlend / 0.072) * 0.80;
    this.strikeBlend = Math.max(0, this.strikeBlend - dt);
    if (!this.mesh.visible) return;
    const { run, anticipation, impact, dash, ascension, fall, apex, hurt, collapse, landing, launch, strikeDirection, attack, cast } = motion;
    const { shoulder, cloth: clothSize, weapon: swingPower } = this.profile;
    const { width, height } = sprite;
    const artRatio = height / width;
    const rear = bootMotion(frac(phase + 0.5));
    const lead = bootMotion(frac(phase));
    const stripe = travel?.stance ?? STANCE;
    const stride = Math.min(0.27, strideLength * stripe / Math.max(1, sprite.displayWidth) * 0.50);
    const gait = Math.sin(phase * Math.PI * 2);
    const lean = motion.lean * (sprite.flipX ? -1 : 1);
    const swing = (attack ? (impact * 0.78 - anticipation * 0.46) * strikeDirection : -anticipation * 0.28 + impact * 0.36)
      * swingPower + (travel?.weapon ?? dash * 0.24) + (finisher?.weapon ?? 0);
    const c = Math.cos(swing), s = Math.sin(swing);
    const flutter = Math.sin(t * 6) * 0.012 + (travel?.cloth ?? run * 0.055 + dash * 0.11);
    const sway = travel ? travel.strideLean + travel.lean * 0.22 : gait * run * 0.026 + dash * 0.12;
    const guardDrive = finisher?.guard ?? travel?.guard ?? gait * run * 0.065;
    const poseDip = (travel?.bodyDip ?? 0) * 0.32;
    const edge = (1 - Math.abs(yaw)) * 0.11;

    for (const point of this.points) {
      const { u, v, leg, lead: front, cloth, weapon, torso, guard } = point;
      let x = u, y = v;
      const boot = leg * (1 - cloth * clothSize * (1 - leg) * 0.68) * (1 - weapon * 0.63);
      if (travel) {
        x += boot * stride * (travel.rearX * (1 - front) + travel.leadX * front);
        y -= boot * (travel.rearY * (1 - front) + travel.leadY * front);
      } else {
        const stepX = rear.x * (1 - front) + lead.x * front;
        const stepY = rear.y * (1 - front) + lead.y * front;
        x += boot * (stepX * stride * run + (front - 0.5) * (dash * 0.35 + ascension * 0.22 + landing * 0.04 + collapse * 0.11));
        y -= boot * (stepY * run * 0.14 + (ascension * 0.23 + apex * 0.10) * (0.38 + 0.62 * front) + launch * 0.06);
      }
      if (finisher) x += boot * (front - 0.5) * finisher.stance;
      y += boot * fall * (1 - front) * 0.023;
      x += (lean * 0.40 + sway + impact * (cast ? -0.044 : 0.05) - hurt * 0.06) * torso;
      y += (landing * 0.044 + poseDip + hurt * 0.03 + Math.cos(t * 3.1) * 0.005) * torso;
      x += (-guardDrive * 0.80 + anticipation * 0.045 - dash * 0.045) * guard;
      y += (guardDrive + impact * 0.025 - apex * 0.045) * guard;

      const localX = u - shoulder[0];
      const localY = (v - shoulder[1]) * artRatio;
      x += (localX * c - localY * s - localX + (attack ? impact * 0.1 : impact * -0.03) - anticipation * 0.04 + (finisher?.reach ?? 0)) * weapon;
      y += ((localY * c + localX * s - localY) / artRatio - (cast ? anticipation * 0.08 : 0) + gait * run * 0.031) * weapon;
      x -= (flutter + impact * 0.055) * cloth * clothSize;
      y += (Math.sin(t * 7.8 + v * 6) * 0.015 + fall * -0.05 + anticipation * 0.02 + dash * 0.025) * cloth * clothSize;

      // Project around the feet while the armor turns through its side profile.
      point.x = ((x - this.profile.origin) * yaw + (v - 1) * edge) * width;
      point.y = (sprite.originY - y) * height;
      point.x += (point.fromX - point.x) * blend;
      point.y += (point.fromY - point.y) * blend;
    }

    for (let i = 0; i < this.indices.length; i++) {
      const point = this.points[this.indices[i]];
      const vertex = this.mesh.vertices[i];
      vertex.x = point.x;
      vertex.y = point.y;
    }
    this.syncTransform();
  }

  syncTransform() {
    if (!this.mesh.visible) return;
    const sprite = this.sprite;
    if (sprite.tintTopLeft !== this.tint) {
      this.tint = sprite.tintTopLeft;
      this.mesh.setTint(this.tint);
    }
    this.mesh.tintFill = sprite.tintFill;
    this.mesh.setPosition(sprite.x, sprite.y)
      .setScale(sprite.scaleX, sprite.scaleY)
      .setRotation(sprite.rotation)
      .setAlpha(sprite.alpha);
  }

  destroy() {
    this.mesh.destroy();
    this.sprite.setVisible(true);
  }
}
