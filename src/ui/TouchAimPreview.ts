import type Phaser from "phaser";
import { DEPTH, FONT, GROUND_Y } from "../config/constants";
import type { SkillDef } from "../config/heroes";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import { activeTouchAim } from "../systems/controls";
import {
  aimedSkillSpec, aimPointX, clamp, flightVector, planShadowStep, PROJECTILE_LIFETIME, strikeAimX, WELL_DRAG, type SkillAim,
} from "../systems/skillAim";

const drawDepth = DEPTH.hero + 1;

export class TouchAimPreview {
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;

  constructor(private readonly scene: GameScene) {
    this.graphics = scene.add.graphics().setDepth(drawDepth).setVisible(false);
    this.label = scene.add.text(0, 0, "", {
      fontFamily: FONT, fontSize: "20px", fontStyle: "bold", color: "#f0fbff", stroke: "#071320", strokeThickness: 5,
    }).setOrigin(0.5, 1).setDepth(drawDepth + 1).setVisible(false);
  }

  update(hero: Hero) {
    const input = activeTouchAim();
    if (!input || input.cancelled || hero.locked || hero.dead || hero.isStunned()) {
      this.graphics.setVisible(false);
      this.label.setVisible(false);
      return;
    }
    this.graphics.clear().setVisible(true);
    const { slot, aim } = input;
    const skill = aimedSkillSpec(hero.skill(slot), aim);
    const { aerial, lock } = hero.aimPreview(slot);
    const dir = aim?.direction ?? hero.facing;
    const ready = hero.canUse(slot);
    const color = ready ? hero.activePal.light : 0xffba94;
    const [min, max] = this.scene.arenaBounds();
    let note = "";
    if (lock) {
      this.line(hero.x, hero.cy, lock.cx, lock.cy, 16, color);
      this.zone(lock.cx, lock.cy, Math.max(lock.bodyW * 0.62, 33), color);
      note = "KHÓA COMBO";
    } else if (aerial) {
      const left = dir > 0 ? hero.x - 21 : hero.x - aerial.reach + 21;
      this.box(left, hero.y - hero.bodyH + 8, aerial.reach, hero.bodyH + 23, color);
      this.arrow(hero.x, hero.cy, hero.x + dir * (aerial.reach - 21), hero.cy, color);
    } else {
      note = this.drawSkill(hero, skill, dir, color, min, max, aim);
    }
    const label = !ready ? hero.cooldowns[slot] > 0.05 ? "ĐANG HỒI CHIÊU" : "THIẾU NĂNG LƯỢNG" : note;
    this.label.setVisible(!!label);
    if (label) {
      if (this.label.text !== label) this.label.setText(label);
      this.label.setPosition(clamp(hero.x, this.scene.cameras.main.worldView.left + 110,
        this.scene.cameras.main.worldView.right - 110), Math.max(85, hero.y - hero.bodyH - 18));
    }
  }

  private drawSkill(hero: Hero, skill: SkillDef, dir: number, color: number, min: number, max: number, aim?: SkillAim) {
    const x = hero.x;
    const y = hero.y - 88;
    switch (skill.kind) {
      case "railbeam": {
        const start = x + dir * 48;
        const end = clamp(start + dir * skill.range, min + 20, max - 20);
        this.box(Math.min(start, end), y - skill.width / 2, Math.max(120, Math.abs(end - start)), skill.width, color);
        this.arrow(start, y, end, y, color);
        return "";
      }
      case "projectile":
      case "fan_volley":
      case "gravity_well":
      case "boomerang": {
        const spread = skill.kind === "fan_volley" ? (skill.count - 1) / 2 * skill.spreadDeg * Math.PI / 180 : 0;
        const startX = x + dir * (skill.kind === "boomerang" ? 64 : skill.kind === "fan_volley" ? 70 : 74);
        const startY = skill.kind === "boomerang" ? hero.y - 82 : skill.kind === "gravity_well" ? hero.y - 86 : y;
        for (const edge of spread > 0 ? [-spread, 0, spread] : [0]) {
          const { vx, vy } = flightVector(skill.speed, dir, (skill.kind === "boomerang" ? 0 : aim?.pitch ?? 0) + edge);
          const normal = skill.kind === "projectile" || skill.kind === "fan_volley";
          const life = skill.kind === "gravity_well" ? (1 - Math.exp(-WELL_DRAG * skill.duration)) / WELL_DRAG
            : skill.kind === "boomerang" ? skill.range * (1 - Math.exp(-skill.speed * 0.48 * 0.72 / skill.range)) / (0.72 * skill.speed)
            : Math.min(PROJECTILE_LIFETIME, vy > 0 ? (GROUND_Y - startY) / vy : Infinity,
              Math.max(0, (dir > 0 ? max + 60 - startX : startX - min + 60) / Math.abs(vx)));
          const endX = normal ? startX + vx * life : clamp(startX + vx * life, min + 70, max - 70);
          const endY = startY + vy * life;
          this.line(startX, startY, endX, endY, skill.size * 1.35, color);
          this.arrow(startX, startY, endX, endY, color);
          if (skill.kind === "gravity_well") this.zone(endX, endY, skill.explodeRadius, color);
        }
        return "";
      }
      case "burst":
      case "rising":
      case "field":
      case "moving_cyclone":
      case "aegis_wall": {
        const targetX = x + dir * skill.offset;
        const targetY = skill.kind === "rising" ? hero.y - 108 : skill.kind === "burst" ? hero.y - 75 : GROUND_Y - 70;
        this.zone(targetX, targetY, skill.radius, color);
        if (skill.kind === "moving_cyclone") {
          const end = clamp(targetX + dir * skill.moveSpeed * skill.duration, min, max);
          this.line(targetX, targetY, end, targetY, skill.radius * 0.8, color);
          this.arrow(targetX, targetY, end, targetY, color);
        } else {
          this.arrow(x, targetY, targetX, targetY, color);
        }
        return "";
      }
      case "charge": {
        const end = aimPointX(this.scene, x, dir, skill.speed * 0.25, hero.bodyW * 0.5);
        this.line(x, hero.y - 80, end, hero.y - 80, 145, color);
        this.arrow(x, hero.y - 80, end, hero.y - 80, color);
        this.zone(end + dir * 54, hero.y - 70, skill.radius, color);
        return "";
      }
      case "eruption_wave":
      case "fissure_spires": {
        const fire = skill.kind === "eruption_wave";
        for (let n = 0; n < skill.count; n++) {
          const at = aimPointX(this.scene, x, dir, (fire ? 105 : 95) + n * skill.spacing, 55);
          this.zone(at, GROUND_Y - (fire ? 68 : 75), skill.radius, color, n === skill.count - 1 ? 1 : 0.55);
        }
        this.arrow(x, GROUND_Y - 68, aimPointX(this.scene, x, dir, (fire ? 105 : 95) + (skill.count - 1) * skill.spacing, 55), GROUND_Y - 68, color);
        return "";
      }
      case "blink_strike": {
        const end = aimPointX(this.scene, x, dir, skill.distance, 50);
        this.box(Math.min(x, end) - 30, hero.y - 165, Math.abs(end - x) + 60, 165, color);
        this.arrow(x, hero.cy, end, hero.cy, color);
        return "";
      }
      case "shadow_step": {
        const plan = planShadowStep(this.scene, hero, skill, dir, aim);
        this.line(x, hero.y - 80, plan.landing, hero.y - 80, 22, color);
        this.arrow(x, hero.y - 80, plan.landing, hero.y - 80, color);
        this.zone(plan.impactX, hero.y - 80, skill.radius, color);
        return plan.target ? "KHÓA MỤC TIÊU" : "";
      }
      case "strikes":
      case "permafrost": {
        const major = skill.kind === "strikes" && skill.meteor ? skill.radius * 1.48 : skill.radius;
        const points = aim ? [strikeAimX(this.scene, hero, dir, aim)]
          : this.scene.targetsFor(hero).filter((target) => !target.dead).slice(0, skill.count).map((target) => target.x);
        for (const at of points.length ? points : [aimPointX(this.scene, x, dir, 240, 55)]) {
          this.zone(at, GROUND_Y - 72, major, color);
        }
        if (skill.kind !== "permafrost") return "";
        this.line(min, GROUND_Y - 120, max, GROUND_Y - 120, 20, color);
        return "KẾT CHIÊU TOÀN ĐẤU TRƯỜNG";
      }
      case "orbital_railgun":
      case "worldbreaker":
      case "phantom_cuts":
      case "eclipse":
      case "sweep":
        this.box(min, Math.max(100, hero.y - 215), max - min, 240, color);
        this.arrow(x, hero.cy, dir > 0 ? max : min, hero.cy, color);
        return "TOÀN ĐẤU TRƯỜNG";
    }
  }

  private box(x: number, y: number, width: number, height: number, color: number) {
    this.graphics.fillStyle(color, 0.13).fillRect(x, y, width, height);
    this.graphics.lineStyle(2, color, 0.62).strokeRect(x, y, width, height);
  }

  private line(x: number, y: number, endX: number, endY: number, width: number, color: number) {
    this.graphics.lineStyle(width, color, 0.20).lineBetween(x, y, endX, endY);
  }

  private arrow(x: number, y: number, endX: number, endY: number, color: number) {
    if (Math.hypot(endX - x, endY - y) < 20) return;
    const angle = Math.atan2(endY - y, endX - x);
    const dx = Math.cos(angle) * 20;
    const dy = Math.sin(angle) * 20;
    this.graphics.lineStyle(3, color, 0.78).lineBetween(x, y, endX, endY);
    this.graphics.fillStyle(color, 0.9).fillTriangle(endX, endY,
      endX - dx + dy * 0.65, endY - dy - dx * 0.65, endX - dx - dy * 0.65, endY - dy + dx * 0.65);
  }

  private zone(x: number, y: number, radius: number, color: number, emphasis = 1) {
    this.graphics.fillStyle(color, 0.10 * emphasis).fillCircle(x, y, radius);
    this.graphics.lineStyle(3, color, 0.68 * emphasis).strokeCircle(x, y, radius);
    this.graphics.lineStyle(1, color, 0.9 * emphasis).lineBetween(x - 11, y, x + 11, y).lineBetween(x, y - 11, x, y + 11);
  }

  destroy() {
    this.graphics.destroy();
    this.label.destroy();
  }
}
