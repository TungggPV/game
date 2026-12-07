import { GROUND_Y, type SkillSlot } from "../config/constants";
import type { ShadowStepSkill, SkillDef } from "../config/heroes";
import type { Actor } from "../entities/Actor";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";

export type AimSlot = Exclude<SkillSlot, "basic">;
export type SkillAim = { direction?: -1 | 1; pitch: number; distance: number; target?: Actor | null };
export type SkillAimInput = SkillAim | "auto";
export type FlightSkill = Extract<SkillDef, { kind: "projectile" | "fan_volley" | "boomerang" | "gravity_well" }>;

export const isAimSlot = (action: string): action is AimSlot =>
  action === "skill1" || action === "skill2" || action === "ultimate";
export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const AIM_GESTURE_RADIUS = 68;
export const AIM_DRAG_THRESHOLD = 8;
export const PROJECTILE_LIFETIME = 1.6;
export const WELL_DRAG = 2.6;
export const STRIKE_AIM_RANGE = 560;

export function railbeamSpan(scene: GameScene, x: number, range: number, dir: number) {
  const start = x + dir * 48;
  const end = aimPointX(scene, start, dir, range, 20);
  return { start, end, left: Math.min(start, end), width: Math.max(120, Math.abs(end - start)) };
}

export const aimPitch = (rise: number, run: number) => clamp(Math.atan2(rise, Math.max(26, run)), -0.66, 0.58);

export function aimFromDrag(x: number, y: number, previous?: SkillAim): SkillAim {
  const direction = Math.abs(x) >= AIM_DRAG_THRESHOLD ? (x < 0 ? -1 : 1) : previous?.direction;
  return {
    direction,
    pitch: aimPitch(y, Math.abs(x)),
    distance: clamp(Math.abs(x) / AIM_GESTURE_RADIUS, 0.23, 1),
  };
}

export function flightVector(speed: number, dir: number, pitch = 0) {
  return { vx: dir * Math.cos(pitch) * speed, vy: Math.sin(pitch) * speed };
}

export function flightOrigin(hero: Hero, skill: FlightSkill, dir: number) {
  const offsetX = skill.kind === "boomerang" ? 64 : skill.kind === "fan_volley" ? 70 : 74;
  const offsetY = skill.kind === "boomerang" ? 82 : skill.kind === "gravity_well" ? 86 : 88;
  return { x: hero.x + dir * offsetX, y: hero.y - offsetY };
}

export function skillFlightPaths(scene: GameScene, hero: Hero, skill: FlightSkill, dir: number, pitch = 0) {
  const [min, max] = scene.arenaBounds();
  const { x, y } = flightOrigin(hero, skill, dir);
  const count = skill.kind === "fan_volley" ? skill.count : 1;
  return Array.from({ length: count }, (_, i) => {
    const spread = i - (count - 1) / 2;
    const angle = skill.kind === "fan_volley" ? pitch + spread * skill.spreadDeg * Math.PI / 180 * dir
      : skill.kind === "boomerang" ? 0 : pitch;
    const { vx, vy } = flightVector(skill.speed, dir, angle);
    const startY = y + spread * 10;
    const life = skill.kind === "gravity_well" ? (1 - Math.exp(-WELL_DRAG * skill.duration)) / WELL_DRAG
      : skill.kind === "boomerang" ? skill.range * (1 - Math.exp(-skill.speed * 0.48 * 0.72 / skill.range)) / (0.72 * skill.speed)
      : Math.min(PROJECTILE_LIFETIME, vy > 0 ? (GROUND_Y - startY) / vy : Infinity,
        Math.max(0, (dir > 0 ? max + 60 - x : x - min + 60) / Math.abs(vx)));
    const endX = skill.kind === "gravity_well" ? clamp(x + vx * life, min + 70, max - 70) : x + vx * life;
    return { x, y: startY, endX, endY: startY + vy * life };
  });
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

export function strikeAimX(scene: GameScene, hero: Hero, dir: number, aim: SkillAim) {
  const shift = aim.target && !aim.target.dead
    ? clamp((aim.target.x - hero.x) * dir, 0, STRIKE_AIM_RANGE) : STRIKE_AIM_RANGE * aim.distance;
  return aimPointX(scene, hero.x, dir, shift, 55);
}

export function planShadowStep(scene: GameScene, hero: Hero, skill: ShadowStepSkill, dir: number, aim?: SkillAim) {
  const aimX = aimPointX(scene, hero.x, dir, aim ? skill.maxRange * aim.distance : 240, 55);
  const eligible = (actor: Actor) => {
    const gap = actor.x - hero.x;
    return !actor.dead && Math.abs(gap) <= skill.maxRange && (!aim || (dir * gap >= 0 && Math.abs(actor.x - aimX) <= skill.radius));
  };
  const target = aim && "target" in aim
    ? aim.target && eligible(aim.target) && aim.target.invuln <= 0 ? aim.target : undefined
    : scene.targetsFor(hero).filter(eligible).sort((a, b) => {
    const reference = aim ? aimX : hero.x;
    return Math.abs(a.x - reference) - Math.abs(b.x - reference);
  })[0];
  const approach = target ? Math.sign(target.x - hero.x) || dir : dir;
  const landing = target ? aimPointX(scene, target.x, approach, 78, 55) : aimX;
  const facing = target ? -approach : dir;
  return { target, aimX, landing, facing, impactX: landing + facing * 64 };
}
