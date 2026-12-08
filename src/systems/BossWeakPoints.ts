import Phaser from "phaser";
import { DEPTH } from "../config/constants";
import type { SkillDef } from "../config/heroes";
import type { Actor } from "../entities/Actor";
import type { Enemy } from "../entities/Enemy";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import { strikeAimX, type SkillAim } from "./skillAim";

export const WEAK_POINT_ACTIONS = 2;
export const WEAK_POINT_CREDIT = 24;
export const WEAK_POINT_BONUS = 0.35;
const WEAK_POINT_RADIUS = 19;
const FLIGHT_LIMIT = 2.7;

type Opening = { boss: Enemy; phase: number; token: number; remaining: number; steps: number; action: number; reserved: boolean };
export type WeakPointStrike = { boss: Enemy; token: number; bonus: number };

export function weakPointBounds(boss: Actor) {
  return new Phaser.Geom.Rectangle(boss.cx - WEAK_POINT_RADIUS, boss.cy - WEAK_POINT_RADIUS, WEAK_POINT_RADIUS * 2, WEAK_POINT_RADIUS * 2);
}

export class BossWeakPoints {
  private readonly openings = new Map<Hero, Opening>();
  private readonly marker: Phaser.GameObjects.Graphics;
  private serial = 0;

  constructor(private readonly scene: GameScene) {
    this.marker = scene.add.graphics().setDepth(DEPTH.fx + 12).setVisible(false);
  }

  open(hero: Hero, boss: Enemy, action: number) {
    this.openings.set(hero, {
      boss, phase: boss.phase, token: ++this.serial, remaining: boss.brokenTimer, steps: 0, action, reserved: false,
    });
  }

  forHero(hero: Hero): Opening | undefined {
    const opening = this.openings.get(hero);
    if (opening && opening.remaining > 0 && this.scene.phase === "fight" && !hero.dead && !opening.boss.dead
      && opening.boss.phase === opening.phase && this.scene.enemies.includes(opening.boss)) return opening;
  }

  update(dt: number) {
    for (const [hero, opening] of this.openings) {
      opening.remaining -= dt;
      if (!this.forHero(hero)) this.openings.delete(hero);
    }
  }

  noteHit(hero: Hero, boss: Enemy, action: number) {
    const opening = this.forHero(hero);
    if (opening?.boss !== boss || opening.reserved || action <= opening.action || opening.steps >= WEAK_POINT_ACTIONS) return;
    opening.action = action;
    opening.steps += 1;
  }

  credit(hero: Hero) {
    const opening = this.forHero(hero);
    return opening?.steps === WEAK_POINT_ACTIONS && !opening.reserved ? WEAK_POINT_CREDIT : 0;
  }

  prepare(hero: Hero, skill: SkillDef, aim?: SkillAim, linkedTarget?: Actor) {
    const opening = this.forHero(hero);
    if (!opening || opening.reserved || opening.steps < WEAK_POINT_ACTIONS) return;
    const { boss, token } = opening;
    if (boss.invuln > 0 || (linkedTarget && linkedTarget !== boss) || (aim?.target && aim.target !== boss)) return;
    const offset = boss.cx - hero.cx;
    const dir = aim?.direction ?? (linkedTarget ? Math.sign(offset) || hero.facing : hero.facing);
    if (offset * dir < -24) return;
    if (!linkedTarget && skill.kind === "strikes" && aim) {
      const x = strikeAimX(this.scene, hero, dir, aim);
      if (Math.abs(x - boss.cx) > skill.radius + WEAK_POINT_RADIUS) return;
    }
    return { boss, token, bonus: skill.damage * WEAK_POINT_BONUS };
  }

  reserve(hero: Hero, strike: WeakPointStrike) {
    const opening = this.forHero(hero);
    if (opening?.token !== strike.token) return;
    opening.reserved = true;
    opening.remaining = FLIGHT_LIMIT;
  }

  canImpact(hero: Hero, boss: Enemy, strike: WeakPointStrike) {
    const opening = this.forHero(hero);
    return opening?.reserved && opening.token === strike.token && opening.boss === boss && strike.boss === boss;
  }

  consume(hero: Hero) { this.openings.delete(hero); }

  draw() {
    const g = this.marker.clear().setVisible(false);
    for (const [hero, opening] of this.openings) {
      if (!this.forHero(hero)) continue;
      const { boss, steps, reserved } = opening;
      const ready = steps === WEAK_POINT_ACTIONS;
      const ring = reserved ? 0xfffbde : ready ? 0x8fffe0 : 0xffc26c;
      const x = boss.cx, y = boss.cy;
      const pulse = 1 + 0.13 * Math.sin(this.scene.time.now * 0.012);
      const r = WEAK_POINT_RADIUS * pulse;
      g.setVisible(true);
      g.fillStyle(0x101424, 0.74).fillCircle(x, y, r);
      g.lineStyle(7, ring, 0.2).strokeCircle(x, y, r + 4);
      g.lineStyle(2.5, ring, 0.98).strokeCircle(x, y, r);
      g.lineBetween(x - r - 8, y, x - r + 3, y).lineBetween(x + r - 3, y, x + r + 8, y);
      g.lineBetween(x, y - r - 8, x, y - r + 3).lineBetween(x, y + r - 3, x, y + r + 8);
      g.fillStyle(ring, 0.94).fillTriangle(x - 6, y, x, y - 8, x + 6, y).fillTriangle(x - 6, y, x, y + 8, x + 6, y);
    }
  }

  clear() { this.openings.clear(); }
  destroy() { this.clear(); this.marker.destroy(); }
}
