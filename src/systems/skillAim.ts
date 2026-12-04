import type { SkillSlot } from "../config/constants";
import type { ShadowStepSkill, SkillDef } from "../config/heroes";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";

export type AimSlot = Exclude<SkillSlot, "basic">;
export type SkillAim = { direction?: -1 | 1; pitch: number; distance: number };

export const isAimSlot = (action: string): action is AimSlot =>
  action === "skill1" || action === "skill2" || action === "ultimate";
export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const AIM_GESTURE_RADIUS = 68;
export const AIM_DRAG_THRESHOLD = 8;
export const PROJECTILE_LIFETIME = 1.6;
export const WELL_DRAG = 2.6;

export function aimFromDrag(x: number, y: number, previous?: SkillAim): SkillAim {
  const direction = Math.abs(x) >= AIM_DRAG_THRESHOLD ? (x < 0 ? -1 : 1) : previous?.direction;
  return {
    direction,
    pitch: clamp(Math.atan2(y, Math.max(26, Math.abs(x))), -0.66, 0.58),
    distance: clamp(Math.abs(x) / AIM_GESTURE_RADIUS, 0.23, 1),
  };
}

export function flightVector(speed: number, dir: number, pitch = 0) {
  return { vx: dir * Math.cos(pitch) * speed, vy: Math.sin(pitch) * speed };
}

export function aimPointX(scene: GameScene, origin: number, dir: number, distance: number, inset: number) {
  const [min, max] = scene.arenaBounds();
  return clamp(origin + dir * distance, min + inset, max - inset);
}

export function aimedSkillSpec(skill: SkillDef, aim?: SkillAim): SkillDef {
  if (!aim) return skill;
  switch (skill.kind) {
    case "rising":
    case "burst":
    case "field":
    case "aegis_wall":
    case "moving_cyclone":
      return { ...skill, offset: skill.offset * aim.distance };
    case "blink_strike":
      return { ...skill, distance: skill.distance * aim.distance };
    default:
      return skill;
  }
}

export const strikeAimX = (scene: GameScene, hero: Hero, dir: number, aim: SkillAim) =>
  aimPointX(scene, hero.x, dir, 560 * aim.distance, 55);

export function planShadowStep(scene: GameScene, hero: Hero, skill: ShadowStepSkill, dir: number, aim?: SkillAim) {
  const aimX = aimPointX(scene, hero.x, dir, aim ? skill.maxRange * aim.distance : 240, 55);
  const target = scene.targetsFor(hero).filter((actor) => {
    const gap = actor.x - hero.x;
    return !actor.dead && Math.abs(gap) <= skill.maxRange && (!aim || (dir * gap >= 0 && Math.abs(actor.x - aimX) <= skill.radius));
  }).sort((a, b) => {
    const reference = aim ? aimX : hero.x;
    return Math.abs(a.x - reference) - Math.abs(b.x - reference);
  })[0];
  const approach = target ? Math.sign(target.x - hero.x) || dir : dir;
  const landing = target ? aimPointX(scene, target.x, approach, 78, 55) : aimX;
  const facing = target ? -approach : dir;
  return { target, aimX, landing, facing, impactX: landing + facing * 64 };
}
