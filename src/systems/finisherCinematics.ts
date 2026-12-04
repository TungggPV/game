import Phaser from "phaser";
import type { Hero } from "../entities/Hero";
import type { AerialFinisher } from "./aerialFinishers";
import { unit } from "./heroMotion";

type FinisherId = AerialFinisher["id"];
type Pose = {
  shift: number; lift: number; tilt: number; width: number; height: number;
  weapon: number; reach: number; guard: number; stance: number;
};
const neutral: Pose = { shift: 0, lift: 0, tilt: 0, width: 0, height: 0, weapon: 0, reach: 0, guard: 0, stance: 0 };
type PoseKey = Partial<Pose>;
type View = { focus: number; x: number; y: number; zoom: number; roll: number };
type Cinematic = {
  windup: number;
  recovery: number;
  slow: { rate: number; duration: number };
  poses: [charge: PoseKey, contact: PoseKey, follow: PoseKey];
  views: [charge: View, contact: View, follow: View];
};

export const FINISHER_CINEMATICS: Record<FinisherId, Cinematic> = {
  "silver-rail": {
    windup: 148, recovery: 0.31, slow: { rate: 0.32, duration: 0.20 },
    poses: [
      { shift: -18, tilt: -0.20, height: -0.10, weapon: -0.72, reach: -0.12, guard: -0.05, stance: 0.09 },
      { shift: 27, tilt: 0.27, width: 0.1, height: -0.05, weapon: 0.55, reach: 0.19, guard: -0.08, stance: 0.14 },
      { shift: 10, tilt: 0.17, weapon: 0.72, reach: 0.07, stance: 0.10 },
    ],
    views: [
      { focus: 0.29, x: -58, y: 20, zoom: 0.19, roll: -0.02 },
      { focus: 0.75, x: 92, y: 12, zoom: 0.15, roll: 0.034 },
      { focus: 0.86, x: 125, y: 29, zoom: 0.10, roll: 0.013 },
    ],
  },
  "silver-crescents": {
    windup: 195, recovery: 0.34, slow: { rate: 0.39, duration: 0.24 },
    poses: [
      { shift: -3, lift: 13, tilt: -0.19, width: -0.07, height: 0.06, weapon: -1.02, guard: 0.11, stance: -0.06 },
      { shift: 8, lift: 26, tilt: -0.09, width: -0.03, height: 0.10, weapon: -0.61, reach: 0.12, guard: 0.18, stance: -0.10 },
      { shift: 2, lift: 18, tilt: 0.05, weapon: 0.45, reach: 0.02, guard: 0.07, stance: -0.06 },
    ],
    views: [
      { focus: 0.46, x: -48, y: -35, zoom: 0.25, roll: 0.046 },
      { focus: 0.79, x: 12, y: -57, zoom: 0.31, roll: -0.051 },
      { focus: 0.83, x: 40, y: -81, zoom: 0.19, roll: -0.02 },
    ],
  },
  "forge-meteor": {
    windup: 390, recovery: 0.36, slow: { rate: 0.27, duration: 0.23 },
    poses: [
      { shift: -12, lift: 26, tilt: -0.25, height: 0.13, weapon: -0.86, reach: 0.12, guard: 0.05, stance: -0.03 },
      { shift: 20, tilt: 0.39, width: 0.15, height: -0.21, weapon: 0.67, reach: 0.19, guard: -0.03, stance: 0.17 },
      { shift: 14, tilt: 0.23, width: 0.10, height: -0.13, weapon: 0.57, reach: 0.09, stance: 0.14 },
    ],
    views: [
      { focus: 0.77, x: -62, y: -133, zoom: 0.26, roll: -0.044 },
      { focus: 0.96, x: 10, y: 51, zoom: 0.32, roll: 0.007 },
      { focus: 0.90, x: 22, y: 72, zoom: 0.20, roll: 0.01 },
    ],
  },
  "forge-eruption": {
    windup: 390, recovery: 0.34, slow: { rate: 0.40, duration: 0.20 },
    poses: [
      { lift: 2, tilt: 0.12, width: 0.16, height: -0.16, weapon: 0.26, reach: -0.14, guard: -0.07, stance: 0.22 },
      { shift: 3, lift: 7, tilt: -0.15, width: 0.17, height: 0.09, weapon: -0.51, reach: 0.15, guard: 0.18, stance: 0.22 },
      { shift: -4, lift: 6, tilt: -0.09, width: 0.12, height: 0.05, weapon: -0.26, guard: 0.09, stance: 0.16 },
    ],
    views: [
      { focus: 0.56, x: 7, y: 74, zoom: 0.21, roll: 0.012 },
      { focus: 0.85, x: 0, y: -14, zoom: 0.09, roll: 0 },
      { focus: 0.82, x: 0, y: -54, zoom: 0.075, roll: 0 },
    ],
  },
  "blood-cross": {
    windup: 160, recovery: 0.32, slow: { rate: 0.31, duration: 0.21 },
    poses: [
      { shift: -21, lift: 6, tilt: -0.26, height: -0.08, weapon: -0.85, reach: -0.11, guard: 0.08, stance: 0.13 },
      { shift: 42, lift: 14, tilt: 0.35, width: 0.12, weapon: 0.93, reach: 0.19, guard: -0.13, stance: 0.13 },
      { shift: 24, lift: 7, tilt: -0.12, weapon: -0.63, reach: 0.12, guard: 0.11, stance: 0.05 },
    ],
    views: [
      { focus: 0.28, x: 8, y: -28, zoom: 0.20, roll: 0.055 },
      { focus: 0.72, x: 37, y: -13, zoom: 0.21, roll: -0.064 },
      { focus: 0.58, x: 11, y: 21, zoom: 0.15, roll: 0.037 },
    ],
  },
  "blood-collapse": {
    windup: 220, recovery: 0.39, slow: { rate: 0.25, duration: 0.28 },
    poses: [
      { shift: -4, lift: 15, tilt: -0.11, width: 0.05, height: 0.10, weapon: -0.67, guard: 0.19, stance: 0.06 },
      { shift: -13, lift: 5, tilt: -0.24, width: -0.10, height: -0.05, weapon: 0.15, reach: -0.17, guard: -0.13, stance: 0.08 },
      { shift: -9, tilt: -0.15, width: -0.05, weapon: 0.43, reach: -0.09, guard: -0.07, stance: 0.04 },
    ],
    views: [
      { focus: 0.84, x: -18, y: 4, zoom: 0.10, roll: -0.012 },
      { focus: 1, x: 0, y: -9, zoom: 0.37, roll: 0.027 },
      { focus: 0.97, x: 0, y: -6, zoom: 0.24, roll: 0.013 },
    ],
  },
};

const lerp = Phaser.Math.Linear;
const smooth = (t: number) => t * t * (3 - 2 * t);

export type FinisherPose = Pose & { facing: number };

export function sampleFinisherPose(cue: Cinematic, progress: number, released: boolean, facing: number): FinisherPose {
  const [charge, contact, follow] = cue.poses;
  const settle = released && progress > 0.36;
  const releasing = !released && progress > 0.72;
  const [from, to] = released ? settle ? [follow, neutral] : [contact, follow]
    : releasing ? [charge, contact] : [neutral, charge];
  const section = released ? settle ? (progress - 0.36) / 0.64 : progress / 0.36
    : releasing ? (progress - 0.72) / 0.28 : progress / 0.72;
  const t = smooth(unit(section));
  const blend = (key: keyof Pose) => lerp(from[key] ?? 0, to[key] ?? 0, t);
  return {
    facing, shift: blend("shift"), lift: blend("lift"), tilt: blend("tilt"),
    width: blend("width"), height: blend("height"), weapon: blend("weapon"),
    reach: blend("reach"), guard: blend("guard"), stance: blend("stance"),
  };
}

export class FinisherShot {
  followX: number;
  private readonly followY: number;
  private readonly startingZoom: number;
  private elapsed = 0;
  private released = false;
  private returnTime = 0.4;

  constructor(
    private readonly camera: Phaser.Cameras.Scene2D.Camera,
    readonly hero: Hero,
    readonly id: FinisherId,
    private aim: { x: number; y: number },
    private readonly dir: number,
    private readonly restingZoom: number,
    private readonly strength: number,
    private readonly aspect = () => 1,
  ) {
    this.followX = camera.scrollX;
    this.followY = camera.scrollY;
    this.startingZoom = camera.zoomY;
  }

  release(aim: { x: number; y: number }, connected: boolean) {
    this.aim = aim;
    this.released = true;
    this.elapsed = 0;
    const cue = FINISHER_CINEMATICS[this.id];
    this.returnTime = connected ? 0.35 + cue.slow.duration : 0.30;
  }

  step(dt: number) {
    const { camera, hero, aim, strength } = this;
    const cue = FINISHER_CINEMATICS[this.id];
    this.elapsed += dt;
    if (!this.released && (hero.dead || hero.locked || this.elapsed > cue.windup / 1000 + 0.10)) {
      this.release(aim, false);
    }
    const progress = this.released ? unit(this.elapsed / this.returnTime) : unit(this.elapsed / (cue.windup / 1000));
    const weight = this.released ? 1 - smooth(unit((progress - 0.22) / 0.78)) : smooth(progress);
    const [charge, contact, follow] = cue.views;
    const sweep = this.released ? smooth(unit(progress / 0.76)) : smooth(unit((progress - 0.70) / 0.30)) * 0.65;
    const read = (key: keyof View) => this.released ? lerp(contact[key], follow[key], sweep) : lerp(charge[key], contact[key], sweep);
    const framing = weight * strength;
    const zoom = this.released ? this.restingZoom : this.startingZoom;
    const nextZoom = lerp(zoom, this.restingZoom + read("zoom"), framing);
    camera.setZoom(nextZoom / this.aspect(), nextZoom);
    camera.setRotation(read("roll") * this.dir * framing);
    const x = lerp(hero.cx, aim.x, read("focus")) + read("x") * this.dir;
    const y = lerp(hero.cy, aim.y, read("focus")) + read("y");
    const halfWidth = Math.max(camera.displayWidth * 0.5 - 96, Math.abs(hero.cx - aim.x) * 0.5);
    const centerX = Phaser.Math.Clamp(x, Math.max(hero.cx, aim.x) - halfWidth, Math.min(hero.cx, aim.x) + halfWidth);
    camera.setScroll(
      lerp(this.followX, camera.clampX(centerX - camera.width * 0.5), framing),
      lerp(this.followY, camera.clampY(y - camera.height * 0.5), framing),
    );
    return this.released && progress >= 1;
  }

  restore() {
    this.camera.setZoom(this.restingZoom / this.aspect(), this.restingZoom).setRotation(0).setScroll(this.followX, this.followY);
  }
}
