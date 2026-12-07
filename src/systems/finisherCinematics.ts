import Phaser from "phaser";
import type { Actor } from "../entities/Actor";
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
  impact: { artMs: number; accent: number };
  timing: { gather: number; plant: number; follow: number };
  poses: [gather: PoseKey, plant: PoseKey, contact: PoseKey, follow: PoseKey];
  views: [opening: View, charge: View, contact: View, follow: View];
  recoil: Pick<View, "x" | "y" | "zoom" | "roll">;
};

export const FINISHER_CINEMATICS: Record<FinisherId, Cinematic> = {
  "silver-rail": {
    windup: 148, recovery: 0.31, slow: { rate: 0.32, duration: 0.20 },
    impact: { artMs: 490, accent: 0.15 },
    timing: { gather: 0.37, plant: 0.78, follow: 0.28 },
    poses: [
      { shift: -22, tilt: -0.13, height: -0.12, weapon: -0.57, reach: -0.10, guard: 0.07, stance: 0.12 },
      { shift: -30, tilt: -0.23, height: -0.18, weapon: -0.83, reach: -0.16, guard: 0.14, stance: 0.20 },
      { shift: 43, tilt: 0.31, width: 0.15, height: -0.07, weapon: 0.57, reach: 0.25, guard: -0.11, stance: 0.17 },
      { shift: 25, tilt: 0.13, weapon: 0.78, reach: 0.13, stance: 0.12 },
    ],
    views: [
      { focus: 0.15, x: -88, y: 19, zoom: 0.12, roll: -0.028 },
      { focus: 0.28, x: -59, y: 26, zoom: 0.23, roll: -0.016 },
      { focus: 0.73, x: 99, y: 24, zoom: 0.17, roll: 0.024 },
      { focus: 0.82, x: 135, y: 29, zoom: 0.09, roll: 0.008 },
    ],
    recoil: { x: 53, y: 0, zoom: 0.063, roll: 0.012 },
  },
  "silver-crescents": {
    windup: 195, recovery: 0.34, slow: { rate: 0.39, duration: 0.24 },
    impact: { artMs: 570, accent: 0.19 },
    timing: { gather: 0.43, plant: 0.70, follow: 0.47 },
    poses: [
      { shift: -13, lift: 18, tilt: -0.25, width: -0.10, height: 0.05, weapon: -0.91, guard: 0.12, stance: -0.07 },
      { shift: -2, lift: 36, tilt: 0.07, width: -0.05, height: 0.13, weapon: 0.72, reach: 0.05, guard: 0.16, stance: -0.12 },
      { shift: 8, lift: 48, tilt: -0.20, width: -0.06, height: 0.15, weapon: -0.71, reach: 0.15, guard: 0.19, stance: -0.11 },
      { shift: 4, lift: 29, tilt: 0.09, weapon: 0.49, reach: 0.04, guard: 0.07, stance: -0.08 },
    ],
    views: [
      { focus: 0.23, x: -58, y: 15, zoom: 0.13, roll: 0.041 },
      { focus: 0.48, x: -29, y: -42, zoom: 0.25, roll: 0.064 },
      { focus: 0.70, x: 19, y: -76, zoom: 0.29, roll: -0.048 },
      { focus: 0.77, x: 50, y: -99, zoom: 0.18, roll: -0.014 },
    ],
    recoil: { x: 7, y: -35, zoom: 0.040, roll: -0.020 },
  },
  "forge-meteor": {
    windup: 390, recovery: 0.36, slow: { rate: 0.27, duration: 0.23 },
    impact: { artMs: 625, accent: 0.17 },
    timing: { gather: 0.52, plant: 0.80, follow: 0.33 },
    poses: [
      { shift: -12, lift: 31, tilt: -0.25, height: 0.15, weapon: -0.85, reach: 0.12, guard: 0.08, stance: -0.03 },
      { shift: -7, lift: 42, tilt: -0.31, height: 0.18, weapon: -1.04, reach: 0.14, guard: 0.12, stance: 0.08 },
      { shift: 27, lift: -9, tilt: 0.44, width: 0.19, height: -0.23, weapon: 0.86, reach: 0.27, guard: -0.08, stance: 0.20 },
      { shift: 13, lift: -3, tilt: 0.20, width: 0.10, height: -0.10, weapon: 0.56, reach: 0.09, stance: 0.15 },
    ],
    views: [
      { focus: 0.59, x: -49, y: -71, zoom: 0.09, roll: -0.022 },
      { focus: 0.80, x: -88, y: -174, zoom: 0.21, roll: -0.061 },
      { focus: 0.89, x: 11, y: 25, zoom: 0.28, roll: 0.008 },
      { focus: 0.84, x: 25, y: 61, zoom: 0.16, roll: 0.013 },
    ],
    recoil: { x: 15, y: 49, zoom: 0.085, roll: 0.014 },
  },
  "forge-eruption": {
    windup: 390, recovery: 0.34, slow: { rate: 0.40, duration: 0.20 },
    impact: { artMs: 654, accent: 0.079 },
    timing: { gather: 0.32, plant: 0.68, follow: 0.55 },
    poses: [
      { lift: -5, tilt: 0.16, width: 0.19, height: -0.18, weapon: 0.36, reach: -0.14, guard: -0.08, stance: 0.24 },
      { shift: 6, lift: -11, tilt: 0.20, width: 0.21, height: -0.23, weapon: 0.62, reach: -0.17, guard: -0.14, stance: 0.29 },
      { shift: -8, lift: 10, tilt: -0.21, width: 0.17, height: 0.13, weapon: -0.66, reach: 0.22, guard: 0.21, stance: 0.23 },
      { shift: -10, lift: 4, tilt: 0.07, width: 0.11, height: 0.06, weapon: 0.28, guard: -0.01, stance: 0.13 },
    ],
    views: [
      { focus: 0.46, x: -17, y: 42, zoom: 0.16, roll: 0.012 },
      { focus: 0.60, x: 12, y: 72, zoom: 0.21, roll: 0.017 },
      { focus: 0.86, x: 0, y: 5, zoom: -0.04, roll: 0 },
      { focus: 0.83, x: 0, y: -49, zoom: -0.015, roll: 0 },
    ],
    recoil: { x: 0, y: -29, zoom: -0.024, roll: -0.009 },
  },
  "blood-cross": {
    windup: 160, recovery: 0.32, slow: { rate: 0.31, duration: 0.21 },
    impact: { artMs: 580, accent: 0.065 },
    timing: { gather: 0.41, plant: 0.76, follow: 0.31 },
    poses: [
      { shift: -21, lift: 6, tilt: -0.27, height: -0.08, weapon: -0.88, reach: -0.11, guard: 0.08, stance: 0.13 },
      { shift: -30, lift: 17, tilt: -0.34, weapon: -1.05, reach: -0.18, guard: 0.14, stance: 0.19 },
      { shift: 57, lift: 19, tilt: 0.39, width: 0.13, weapon: 1.04, reach: 0.21, guard: -0.13, stance: 0.19 },
      { shift: 21, lift: 4, tilt: -0.18, weapon: -0.78, reach: 0.19, guard: 0.16, stance: 0.07 },
    ],
    views: [
      { focus: 0.30, x: -31, y: -24, zoom: 0.08, roll: 0.048 },
      { focus: 0.48, x: -21, y: -15, zoom: 0.20, roll: 0.083 },
      { focus: 0.77, x: 57, y: -8, zoom: 0.21, roll: -0.071 },
      { focus: 0.57, x: 11, y: 24, zoom: 0.125, roll: 0.048 },
    ],
    recoil: { x: 29, y: -9, zoom: 0.054, roll: -0.029 },
  },
  "blood-collapse": {
    windup: 220, recovery: 0.39, slow: { rate: 0.25, duration: 0.28 },
    impact: { artMs: 600, accent: 0.54 },
    timing: { gather: 0.47, plant: 0.83, follow: 0.46 },
    poses: [
      { shift: -5, lift: 20, tilt: -0.09, width: 0.13, height: 0.10, weapon: -0.66, guard: 0.19, stance: 0.09 },
      { shift: 19, lift: 24, tilt: 0.11, width: 0.17, height: 0.12, weapon: -0.83, reach: 0.15, guard: 0.21, stance: 0.12 },
      { shift: -28, lift: 3, tilt: -0.27, width: -0.16, height: -0.09, weapon: 0.25, reach: -0.21, guard: -0.13, stance: 0.10 },
      { shift: -12, tilt: -0.16, width: -0.07, weapon: 0.57, reach: -0.08, guard: -0.07, stance: 0.06 },
    ],
    views: [
      { focus: 0.65, x: -17, y: 2, zoom: -0.03, roll: -0.015 },
      { focus: 0.78, x: -12, y: 8, zoom: 0.10, roll: -0.023 },
      { focus: 0.98, x: 0, y: -7, zoom: 0.30, roll: 0.022 },
      { focus: 0.90, x: 0, y: 8, zoom: 0.13, roll: 0.008 },
    ],
    recoil: { x: -5, y: 7, zoom: 0.115, roll: 0.021 },
  },
};

export function finisherImpactMs(id: FinisherId, connected: boolean) {
  const cue = FINISHER_CINEMATICS[id];
  const air = id === "forge-meteor" || id === "forge-eruption" ? 0 : cue.slow.duration * 550;
  return cue.impact.artMs + (connected ? air : 0);
}

const lerp = Phaser.Math.Linear;
const smooth = (t: number) => t * t * (3 - 2 * t);

export type FinisherPose = Pose & { facing: number };

export function sampleFinisherPose(cue: Cinematic, progress: number, released: boolean, facing: number): FinisherPose {
  const [gather, plant, contact, follow] = cue.poses;
  const timing = cue.timing;
  let from: PoseKey, to: PoseKey, section: number;
  if (released) {
    const settling = progress > timing.follow;
    from = settling ? follow : contact;
    to = settling ? neutral : follow;
    section = settling ? (progress - timing.follow) / (1 - timing.follow) : progress / timing.follow;
  } else if (progress <= timing.gather) {
    from = neutral;
    to = gather;
    section = progress / timing.gather;
  } else if (progress <= timing.plant) {
    from = gather;
    to = plant;
    section = (progress - timing.gather) / (timing.plant - timing.gather);
  } else {
    from = plant;
    to = contact;
    section = (progress - timing.plant) / (1 - timing.plant);
  }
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
  private connected = false;
  private returnTime = 0.4;

  constructor(
    private readonly camera: Phaser.Cameras.Scene2D.Camera,
    readonly hero: Hero,
    readonly id: FinisherId,
    private aim: { x: number; y: number },
    private readonly dir: number,
    private readonly restingZoom: number,
    private readonly strength: number,
    private readonly aspect: () => number,
    private readonly beat: Phaser.Time.TimerEvent,
    private readonly mobile: boolean,
    private readonly target?: Actor,
    private readonly returnZoom = restingZoom,
  ) {
    this.followX = camera.scrollX;
    this.followY = camera.scrollY;
    this.startingZoom = camera.zoomY;
  }

  release(aim: { x: number; y: number }, connected: boolean) {
    this.aim = aim;
    this.released = true;
    this.connected = connected;
    this.elapsed = 0;
    const cue = FINISHER_CINEMATICS[this.id];
    this.returnTime = connected ? 0.35 + cue.slow.duration : 0.30;
  }

  step(dt: number) {
    const { camera, hero, strength, mobile, target } = this;
    const cue = FINISHER_CINEMATICS[this.id];
    if (!this.released && (hero.dead || hero.locked || this.beat.getProgress() >= 1)) {
      this.release(this.aim, false);
    }
    if (this.released) this.elapsed += dt;
    const progress = this.released ? unit(this.elapsed / this.returnTime) : unit(this.beat.getProgress());
    const weight = this.released ? 1 - smooth(unit((progress - 0.25) / 0.75)) : smooth(unit(progress / 0.78));
    const [opening, charge, contact, follow] = cue.views;
    const gathering = progress <= cue.timing.plant;
    const from = this.released ? contact : gathering ? opening : charge;
    const to = this.released ? follow : gathering ? charge : contact;
    const sweep = smooth(unit(this.released ? progress / 0.75 : gathering ? progress / cue.timing.plant
      : (progress - cue.timing.plant) / (1 - cue.timing.plant)));
    const kickAge = unit(this.elapsed / 0.14);
    const kick = this.connected ? Math.sin(Math.PI * kickAge) * (1 - kickAge) : 0;
    const read = (key: keyof View) => lerp(from[key], to[key], sweep) + (key === "focus" ? 0 : cue.recoil[key] * kick);
    const tracking = !this.released && target && !target.dead;
    const aimX = tracking ? target.cx : this.aim.x;
    const aimY = tracking ? target.cy : this.aim.y;
    const framing = weight * strength;
    const aspect = this.aspect();
    const sideRoom = mobile ? 139 : 104;
    const maxZoom = camera.width * aspect / (Math.abs(hero.cx - aimX) + sideRoom * 2);
    const shotZoom = Math.min(this.restingZoom + read("zoom"), Math.max(this.restingZoom * 0.90, maxZoom));
    const nextZoom = lerp(this.released ? this.returnZoom : this.startingZoom, shotZoom, framing);
    camera.setZoom(nextZoom / aspect, nextZoom);
    camera.setRotation(read("roll") * this.dir * framing * (mobile ? 0.82 : 1));
    const focus = read("focus");
    const x = lerp(hero.cx, aimX, focus) + read("x") * this.dir;
    const y = lerp(hero.cy, aimY, focus) + read("y");
    const halfWidth = Math.max(camera.displayWidth * 0.5 - sideRoom, Math.abs(hero.cx - aimX) * 0.5);
    const centerX = Phaser.Math.Clamp(x, Math.max(hero.cx, aimX) - halfWidth, Math.min(hero.cx, aimX) + halfWidth);
    const verticalRoom = camera.displayHeight * (mobile ? 0.32 : 0.39);
    const centerY = Phaser.Math.Clamp(y, aimY - verticalRoom, aimY + verticalRoom);
    camera.setScroll(
      lerp(this.followX, camera.clampX(centerX - camera.width * 0.5), framing),
      lerp(this.followY, camera.clampY(centerY - camera.height * 0.5), framing),
    );
    return this.released && progress >= 1;
  }

  restore() {
    this.camera.setZoom(this.returnZoom / this.aspect(), this.returnZoom).setRotation(0).setScroll(this.followX, this.followY);
  }
}
