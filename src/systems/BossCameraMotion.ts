import Phaser from "phaser";
import type { Enemy } from "../entities/Enemy";
import { expDecay } from "./motionSynth";

const ZOOM_DEADBAND = 0.012;
const WIDEN_DELAY = 0.12;
const TIGHTEN_DELAY = 0.42;
const PAN_STIFFNESS = 14;

export type CameraLane = { left: number; right: number };
export type BossCameraDanger = { zones: readonly CameraLane[]; safe?: CameraLane };

export function isInsideLane(x: number, { left, right }: CameraLane) {
  return x >= left && x <= right;
}

export function dangerFrame(danger: BossCameraDanger, hero: CameraLane, actors: CameraLane, viewWidth: number) {
  // Show the route to the safe lane first when danger stretches across the whole arena.
  let left = hero.left;
  let right = hero.right;
  for (const lane of danger.safe ? [danger.safe] : danger.zones) {
    left = Math.min(left, lane.left);
    right = Math.max(right, lane.right);
  }
  const half = viewWidth / 2;
  if (right - left > viewWidth) {
    const center = Phaser.Math.Clamp((left + right) / 2, hero.right - half, hero.left + half);
    return { left: center - half, right: center + half };
  }
  const withActors = { left: Math.min(left, actors.left), right: Math.max(right, actors.right) };
  return withActors.right - withActors.left <= viewWidth ? withActors : { left, right };
}

export function trackFrame(center: number, left: number, right: number, halfView: number, minCenter: number, maxCenter: number) {
  const span = right - left;
  const room = Math.max(0, Math.min(56, halfView - span / 2, maxCenter + halfView - right, left + halfView - minCenter));
  const overflow = span - 2 * halfView;
  const midpoint = overflow > 0 ? (left + right) / 2 : Phaser.Math.Clamp(center, right - halfView + room, left + halfView - room);
  return Phaser.Math.Linear(center, midpoint, 1 - Phaser.Math.SmoothStep(overflow, 0, halfView * 0.25));
}

export function focusSafeLane(center: number, lane: CameraLane, hero: CameraLane, halfView: number) {
  const midpoint = (lane.left + lane.right) / 2;
  const room = Math.max(0, halfView * 0.72 - (lane.right - lane.left) / 2);
  const focused = Phaser.Math.Clamp(center, midpoint - room, midpoint + room);
  const left = Math.max(lane.right, hero.right) - halfView + 26;
  const right = Math.min(lane.left, hero.left) + halfView - 26;
  return left <= right ? Phaser.Math.Clamp(focused, left, right) : focused;
}

export class BossCameraMotion {
  private target?: Enemy;
  private zoomTarget?: number;
  private zoomDirection = 0;
  private zoomTime = 0;
  private panVelocity = 0;
  private peeking = false;

  setTarget(target?: Enemy) {
    if (target === this.target) return;
    this.target = target;
    this.zoomTarget = undefined;
    this.zoomDirection = 0;
    this.zoomTime = 0;
    this.resetPan();
  }

  resetPan() {
    this.panVelocity = 0;
    this.peeking = false;
  }

  zoom(current: number, desired: number, minimum: number, resting: number, dt: number) {
    let target = Phaser.Math.Clamp(this.zoomTarget ?? current, minimum, resting);
    const difference = desired - target;
    const threshold = desired === resting || desired === minimum ? 0.0005 : ZOOM_DEADBAND;
    const direction = Math.abs(difference) > threshold ? Math.sign(difference) : 0;
    this.zoomTime = direction !== 0 && direction === this.zoomDirection ? this.zoomTime + dt : 0;
    this.zoomDirection = direction;
    // A quick crossing can change the framing request without changing the lens.
    if (direction !== 0 && this.zoomTime >= (direction < 0 ? WIDEN_DELAY : TIGHTEN_DELAY)) {
      target = desired;
      this.zoomTime = 0;
    }
    this.zoomTarget = target;
    const next = expDecay(current, target, target < current ? 5.8 : 4.3, dt);
    return Math.abs(next - target) < 0.0005 ? target : next;
  }

  pan(current: number, target: number, viewWidth: number, peeking: boolean, dt: number) {
    if (peeking !== this.peeking) this.panVelocity = 0;
    this.peeking = peeking;
    const gap = target - current;
    if (Math.abs(gap) < 0.2) {
      this.panVelocity = 0;
      return target;
    }
    // A damped pan starts gently after a teleport and limits screen travel per frame.
    const maxSpeed = viewWidth * 1.10;
    const maxError = 2 * maxSpeed / PAN_STIFFNESS;
    const displacement = Phaser.Math.Clamp(-gap, -maxError, maxError);
    const impulse = (this.panVelocity + PAN_STIFFNESS * displacement) * dt;
    const decay = Math.exp(-PAN_STIFFNESS * dt);
    const step = Phaser.Math.Clamp((displacement + impulse) * decay - displacement, -maxSpeed * dt, maxSpeed * dt);
    if (step * gap > 0 && Math.abs(step) >= Math.abs(gap)) {
      this.panVelocity = 0;
      return target;
    }
    this.panVelocity = Phaser.Math.Clamp((this.panVelocity - PAN_STIFFNESS * impulse) * decay, -maxSpeed, maxSpeed);
    return current + step;
  }
}
