import type { EnemyType } from "../config/content";
import { expDecay } from "./motionSynth";

export type EnemyState = "idle" | "move" | "windup" | "active" | "recover" | "hurt" | "dying" | "selfDestruct";
export type EnemyMove = "leap" | "punch" | "charge" | "shoot" | "bash" | "slam" | "beam" | "whip" | "summon" | "explode" | "snipe" | "buff" | "clone_cross" | "dimension_slash";

type Pose = { x: number; y: number; width: number; height: number; tilt: number };
type Style = { stride: number; lift: number; bend: number; compression: number; bank: number };

const STYLE: Record<EnemyType, Style> = {
  crawler: { stride: 3.8, lift: 0.09, bend: 0.19, compression: 0.12, bank: 0.12 },
  bomber: { stride: 3.2, lift: 0.13, bend: 0.18, compression: 0.14, bank: 0.12 },
  mutant: { stride: 1.85, lift: 0.05, bend: 0.16, compression: 0.072, bank: 0.1 },
  aegis: { stride: 1.6, lift: 0.022, bend: 0.075, compression: 0.035, bank: 0.06 },
  aegis_prime: { stride: 1.35, lift: 0.02, bend: 0.09, compression: 0.042, bank: 0.05 },
  hunter: { stride: 2.8, lift: 0.065, bend: 0.09, compression: 0.025, bank: 0.21 },
  sniper: { stride: 1.8, lift: 0.035, bend: 0.075, compression: 0.018, bank: 0.12 },
  drone: { stride: 2.3, lift: 0.085, bend: 0.1, compression: 0.06, bank: 0.15 },
  boss: { stride: 1.2, lift: 0.028, bend: 0.09, compression: 0.043, bank: 0.09 },
  archon_zero: { stride: 1.65, lift: 0.04, bend: 0.12, compression: 0.044, bank: 0.13 },
};

// Horizontal and vertical offsets are fractions of the actor's collision dimensions.
const ATTACKS: Record<EnemyMove, { ready: Pose; strike: Pose }> = {
  leap: { ready: { x: -0.10, y: 0, width: 1.10, height: 0.74, tilt: -0.28 }, strike: { x: 0.08, y: -0.03, width: 1.25, height: 0.85, tilt: 0.23 } },
  punch: { ready: { x: -0.13, y: 0, width: 0.94, height: 0.91, tilt: -0.21 }, strike: { x: 0.16, y: 0.01, width: 1.12, height: 0.94, tilt: 0.24 } },
  charge: { ready: { x: -0.10, y: 0, width: 1.08, height: 0.82, tilt: -0.12 }, strike: { x: 0.14, y: 0, width: 1.14, height: 0.93, tilt: 0.26 } },
  shoot: { ready: { x: -0.04, y: -0.025, width: 1.04, height: 1, tilt: -0.075 }, strike: { x: -0.12, y: -0.01, width: 0.88, height: 1.04, tilt: -0.20 } },
  bash: { ready: { x: -0.07, y: 0, width: 0.98, height: 0.88, tilt: -0.13 }, strike: { x: 0.13, y: 0, width: 1.10, height: 0.97, tilt: 0.21 } },
  slam: { ready: { x: -0.05, y: -0.045, width: 0.96, height: 1.07, tilt: -0.10 }, strike: { x: 0.07, y: 0, width: 1.14, height: 0.81, tilt: 0.10 } },
  beam: { ready: { x: -0.065, y: 0, width: 0.97, height: 1.035, tilt: -0.065 }, strike: { x: -0.075, y: 0, width: 1.08, height: 0.94, tilt: -0.115 } },
  whip: { ready: { x: -0.11, y: 0, width: 0.94, height: 1.02, tilt: -0.12 }, strike: { x: 0.12, y: 0, width: 1.12, height: 0.92, tilt: 0.15 } },
  summon: { ready: { x: 0, y: -0.035, width: 1.05, height: 1.055, tilt: -0.05 }, strike: { x: 0, y: -0.05, width: 1.06, height: 1.07, tilt: 0.05 } },
  explode: { ready: { x: 0, y: -0.04, width: 1.14, height: 1.16, tilt: 0.04 }, strike: { x: 0, y: 0, width: 1.20, height: 0.90, tilt: 0.1 } },
  snipe: { ready: { x: -0.025, y: 0, width: 1.08, height: 0.95, tilt: -0.06 }, strike: { x: -0.18, y: -0.01, width: 0.87, height: 1.08, tilt: -0.16 } },
  buff: { ready: { x: 0, y: -0.06, width: 0.91, height: 1.07, tilt: -0.04 }, strike: { x: 0, y: -0.08, width: 1.15, height: 0.93, tilt: 0.06 } },
  clone_cross: { ready: { x: -0.06, y: -0.05, width: 0.96, height: 1.07, tilt: -0.13 }, strike: { x: 0.11, y: -0.03, width: 1.12, height: 0.94, tilt: 0.22 } },
  dimension_slash: { ready: { x: -0.075, y: -0.065, width: 0.95, height: 1.08, tilt: -0.12 }, strike: { x: 0.10, y: 0, width: 1.11, height: 0.92, tilt: 0.17 } },
};

type AnimationInput = {
  type: EnemyType;
  state: EnemyState;
  move: EnemyMove | null;
  progress: number;
  dt: number;
  facing: number;
  speedRatio: number;
  velocityRatio: number;
  hitDirection: number;
  airborne: boolean;
  flying: boolean;
  broken: boolean;
  seed: number;
};

export class EnemyMotion {
  private clock = 0;
  private step = 0;
  private readonly pose: Pose = { x: 0, y: 0, width: 1, height: 1, tilt: 0 };
  footStrike = false;
  get gait() { return this.step; }

  update(input: AnimationInput): Readonly<Pose> {
    const { type, state, move, progress, dt, facing, speedRatio, velocityRatio, airborne, flying, broken, seed } = input;
    const style = STYLE[type];
    this.clock += dt;
    const age = this.clock + seed;
    const walking = (state === "idle" || state === "move") && speedRatio > 0.13 && !airborne;
    const previousFoot = Math.floor(this.step * 2);
    if (walking) this.step += style.stride * Math.min(1.35, speedRatio) * dt;
    this.footStrike = walking && previousFoot !== Math.floor(this.step * 2);

    const stepWave = Math.sin(this.step * Math.PI * 2);
    const breath = Math.sin(age * (flying ? 6 : 2.7));
    let x = 0;
    let y = -Math.max(0, breath) * style.lift * 0.2;
    let width = 1 - breath * 0.015;
    let height = 1 + breath * 0.025;
    let tilt = stepWave * style.bend * 0.18;

    if (flying) {
      x = Math.sin(age * 4) * 0.027;
      y = breath * style.lift;
      tilt = velocityRatio * style.bank + Math.cos(age * 4.4) * style.bend * 0.42;
    } else if (walking) {
      y = -Math.abs(stepWave) * style.lift;
      width = 1 - Math.cos(this.step * Math.PI * 4) * style.compression * 0.5;
      height = 1 + Math.cos(this.step * Math.PI * 4) * style.compression;
      tilt = velocityRatio * style.bank + stepWave * style.bend * 0.47;
    }

    if (move && (state === "windup" || state === "active")) {
      const ready = state === "windup";
      const attack = ATTACKS[move][ready ? "ready" : "strike"];
      const amount = ready ? progress * progress * (3 - 2 * progress) : 1 - Math.pow(progress, 0.75) * 0.64;
      x = attack.x * facing * amount;
      y = y * 0.4 + attack.y * amount;
      width = 1 + (attack.width - 1) * amount;
      height = 1 + (attack.height - 1) * amount;
      tilt = attack.tilt * facing * amount;
      if (move === "explode" && ready) tilt += Math.sin(age * 46) * progress * 0.1;
    } else if (state === "hurt" || (broken && state !== "dying")) {
      x = input.hitDirection * 0.045;
      width = 1.04;
      height = broken ? 0.8 : 0.90;
      tilt = input.hitDirection * (broken ? 0.14 : 0.25);
    } else if (state === "dying") {
      const falling = Math.min(1, progress * 1.6);
      const massive = type === "boss" || type === "archon_zero";
      x = input.hitDirection * 0.08 * falling;
      y = 0;
      width = 1 + falling * 0.11;
      height = 1 - falling * (massive ? 0.34 : 0.24);
      tilt = input.hitDirection * falling * (massive ? 0.21 : 0.75);
    }

    const speed = state === "active" || state === "hurt" ? 26 : state === "windup" ? 17 : 14;
    const pose = this.pose;
    pose.x = expDecay(pose.x, x, speed, dt);
    pose.y = expDecay(pose.y, y, speed, dt);
    pose.width = expDecay(pose.width, width, speed, dt);
    pose.height = expDecay(pose.height, height, speed, dt);
    pose.tilt = expDecay(pose.tilt, tilt, speed, dt);
    return pose;
  }
}
