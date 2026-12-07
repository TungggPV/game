import Phaser from "phaser";
import { GROUND_Y } from "../config/constants";
import type { SkillDef } from "../config/heroes";
import type { Actor } from "../entities/Actor";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import type { AerialSkill } from "./aerialCombo";
import {
  aimPitch, aimPointX, clamp, flightOrigin, railbeamSpan, skillFlightPaths, STRIKE_AIM_RANGE,
  type FlightSkill, type SkillAim, type SkillAimInput,
} from "./skillAim";

export function isAimBoss(scene: GameScene, actor: Actor) {
  return actor === scene.boss || ("isBoss" in actor && actor.isBoss === true)
    || ("def" in actor && (actor.def as { type?: string })?.type === "aegis_prime");
}

function circleHits(bounds: Phaser.Geom.Rectangle, x: number, y: number, radius: number) {
  return Math.hypot(x - clamp(x, bounds.left, bounds.right), y - clamp(y, bounds.top, bounds.bottom)) <= radius;
}

function boxHits(bounds: Phaser.Geom.Rectangle, x: number, y: number, width: number, height: number) {
  return bounds.right >= x && bounds.left <= x + width && bounds.bottom >= y && bounds.top <= y + height;
}

function projectileAim(scene: GameScene, hero: Hero, skill: FlightSkill, target: Actor, dir: number) {
  const bounds = target.bounds();
  const well = skill.kind === "gravity_well";
  const origin = flightOrigin(hero, skill, dir);
  const pitch = skill.kind === "boomerang" ? 0 : aimPitch(target.cy - origin.y, (target.cx - origin.x) * dir);
  const shot = new Phaser.Geom.Line();
  const hitSize = skill.size * (well ? 1.65 : 1);
  const envelope = new Phaser.Geom.Rectangle(bounds.x - hitSize, bounds.y - hitSize, bounds.width + 2 * hitSize, bounds.height + 2 * hitSize);
  for (const { x, y, endX, endY } of skillFlightPaths(scene, hero, skill, dir, pitch)) {
    shot.setTo(x, y, endX, endY);
    if (Phaser.Geom.Intersects.LineToRectangle(shot, envelope)
      || (well && circleHits(bounds, endX, endY, skill.explodeRadius))) return pitch;
  }
}

function aimAt(scene: GameScene, hero: Hero, skill: SkillDef, target: Actor, aerial?: AerialSkill): SkillAim | undefined {
  const dx = target.x - hero.x;
  const dir = dx < 0 ? -1 : dx > 0 ? 1 : hero.facing < 0 ? -1 : 1;
  const bounds = target.bounds();
  const x = hero.x;
  const y = hero.y;
  const aim: SkillAim = { direction: dir, pitch: 0, distance: 1, target };
  if (aerial) {
    const left = dir > 0 ? x - 21 : x - aerial.reach + 21;
    return boxHits(bounds, left, y - hero.bodyH + 8, aerial.reach, hero.bodyH + 23) ? aim : undefined;
  }
  switch (skill.kind) {
    case "railbeam": {
      const span = railbeamSpan(scene, x, skill.range, dir);
      return boxHits(bounds, span.left, y - 88 - skill.width / 2, span.width, skill.width) ? aim : undefined;
    }
    case "projectile":
    case "fan_volley":
    case "boomerang":
    case "gravity_well": {
      const pitch = projectileAim(scene, hero, skill, target, dir);
      return pitch === undefined ? undefined : { ...aim, pitch };
    }
    case "rising":
    case "burst":
    case "field":
    case "aegis_wall":
    case "moving_cyclone": {
      const offset = Math.min(Math.abs(dx), skill.offset);
      const centerY = skill.kind === "rising" ? y - 108 : skill.kind === "burst" ? y - 75 : GROUND_Y - 70;
      const centerX = x + dir * offset;
      const travel = skill.kind === "moving_cyclone" ? skill.moveSpeed * skill.duration : 0;
      const bestX = clamp(target.x, Math.min(centerX, centerX + dir * travel), Math.max(centerX, centerX + dir * travel));
      return circleHits(bounds, bestX, centerY, skill.radius) ? { ...aim, distance: skill.offset ? offset / skill.offset : 1 } : undefined;
    }
    case "charge": {
      const end = aimPointX(scene, x, dir, skill.speed * 0.25, hero.bodyW * 0.5);
      return boxHits(bounds, Math.min(x, end) - 70, y - 150, Math.abs(end - x) + 140, 145)
        || circleHits(bounds, end + dir * 54, y - 70, skill.radius) ? aim : undefined;
    }
    case "eruption_wave":
    case "fissure_spires":
      for (let i = 0; i < skill.count; i++) {
        const fire = skill.kind === "eruption_wave";
        const at = aimPointX(scene, x, dir, (fire ? 105 : 95) + i * skill.spacing, 55);
        if (circleHits(bounds, at, GROUND_Y - (fire ? 68 : 75), skill.radius)) return aim;
      }
      return;
    case "blink_strike": {
      const end = aimPointX(scene, x, dir, skill.distance, 50);
      return boxHits(bounds, Math.min(x, end) - 30, y - 165, Math.abs(end - x) + 60, 165) ? aim : undefined;
    }
    case "shadow_step": {
      if (Math.abs(dx) > skill.maxRange) return;
      const end = aimPointX(scene, target.x, dir, 78, 55);
      return circleHits(bounds, end - dir * 64, y - 80, skill.radius)
        ? { ...aim, distance: Math.abs(dx) / skill.maxRange } : undefined;
    }
    case "strikes":
    case "permafrost":
      return Math.abs(dx) <= STRIKE_AIM_RANGE ? { ...aim, distance: Math.abs(dx) / STRIKE_AIM_RANGE } : undefined;
    case "orbital_railgun":
    case "worldbreaker":
    case "phantom_cuts":
    case "eclipse":
    case "sweep":
      return aim;
  }
}

export function autoSkillAim(scene: GameScene, hero: Hero, skill: SkillDef, aerial?: AerialSkill) {
  const [min, max] = scene.arenaBounds();
  const locked = scene.lockedTarget;
  if (locked && locked.invuln <= 0 && locked.x >= min && locked.x <= max) {
    const aimed = aimAt(scene, hero, skill, locked, aerial);
    if (aimed) return aimed;
  }
  let picked: SkillAim | undefined;
  let nearest = Infinity;
  let pickedBoss = false;
  for (const target of scene.targetsFor(hero)) {
    if (target.dead || target.invuln > 0 || target.x < min || target.x > max) continue;
    const boss = isAimBoss(scene, target);
    if (pickedBoss && !boss) continue;
    const distance = Math.hypot(target.cx - hero.cx, target.cy - hero.cy);
    if (boss === pickedBoss && distance >= nearest) continue;
    const aim = aimAt(scene, hero, skill, target, aerial);
    if (!aim) continue;
    picked = aim;
    nearest = distance;
    pickedBoss = boss;
  }
  return picked;
}

export function resolveSkillAim(scene: GameScene, hero: Hero, skill: SkillDef, input?: SkillAimInput, aerial?: AerialSkill): SkillAim | undefined {
  if (input !== "auto") return input;
  const picked = autoSkillAim(scene, hero, skill, aerial);
  // A follow-up can still track the combo target into range as the hero rises.
  if (picked || aerial) return picked;
  return {
    direction: hero.facing < 0 ? -1 : 1,
    pitch: 0,
    distance: skill.kind === "shadow_step" ? Math.min(1, 240 / skill.maxRange) : 1,
    target: null,
  };
}
