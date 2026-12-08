import type Phaser from "phaser";
import { DEPTH, FONT, GROUND_Y } from "../config/constants";
import type { SkillDef } from "../config/heroes";
import type { Actor } from "../entities/Actor";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import { activeTouchAim } from "../systems/controls";
import {
  aimedSkillSpec, aimPointX, clamp, planShadowStep, railbeamSpan, skillFlightPaths, strikeAimX, type SkillAim,
} from "../systems/skillAim";
import { isAimBoss } from "../systems/skillAutoAim";

const drawDepth = DEPTH.hero + 1;
const CORE_COLOR = 0x8fffe0;

export class TouchAimPreview {
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private readonly coreGlow: Phaser.GameObjects.Graphics;

  constructor(private readonly scene: GameScene) {
    this.graphics = scene.add.graphics().setDepth(drawDepth).setVisible(false);
    this.coreGlow = scene.add.graphics().setDepth(DEPTH.fx + 13).setVisible(false);
    this.label = scene.add.text(0, 0, "", {
      fontFamily: FONT, fontSize: "20px", fontStyle: "bold", color: "#f0fbff", stroke: "#071320", strokeThickness: 5,
    }).setOrigin(0.5, 1).setDepth(drawDepth + 1).setVisible(false);
  }

  update(hero: Hero) {
    const input = activeTouchAim();
    this.coreGlow.setVisible(false);
    if (!input || input.cancelled || hero.locked || hero.dead || hero.isStunned()) {
      input?.button.classList.remove("is-core-aligned");
      this.graphics.setVisible(false);
      this.label.setVisible(false);
      return;
    }
    this.graphics.clear().setVisible(true);
    const { slot } = input;
    const { skill: base, aerial, lock, aim, ready, core } = hero.aimPreview(slot, input.aim ?? "auto");
    const skill = aimedSkillSpec(base, aim);
    const dir = aim?.direction ?? hero.facing;
    const aligned = ready && input.aim?.direction ? core : undefined;
    input.button.classList.toggle("is-core-aligned", !!aligned);
    const color = aligned ? CORE_COLOR : ready ? hero.activePal.light : 0xffba94;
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
    if (aim?.target) {
      const t = aim.target;
      if (t === this.scene.lockedTarget) {
        note = "MỤC TIÊU ĐÃ KHÓA";
      } else {
        this.graphics.lineStyle(3, color, 0.9).strokeCircle(t.cx, t.cy, Math.max(32, t.bodyW * 0.58));
        note = isAimBoss(this.scene, t) ? "TỰ NGẮM BOSS" : "TỰ NGẮM";
      }
    }
    if (aligned) {
      this.highlightCore(hero, aligned);
      note = "THẢ ĐỂ ĐÁNH LÕI";
    }
    const label = !ready ? hero.cooldowns[slot] > 0.05 ? "ĐANG HỒI CHIÊU" : "THIẾU NĂNG LƯỢNG" : note;
    this.label.setVisible(!!label);
    if (label) {
      if (this.label.text !== label) this.label.setText(label).setColor(aligned ? "#d6ffec" : "#f0fbff");
      this.label.setPosition(clamp(hero.x, this.scene.cameras.main.worldView.left + 110,
        this.scene.cameras.main.worldView.right - 110), Math.max(85, hero.y - hero.bodyH - 18));
    }
  }

  private highlightCore(hero: Hero, core: Actor) {
    const x = core.cx;
    const y = core.cy;
    this.graphics.lineStyle(14, CORE_COLOR, 0.26).lineBetween(hero.cx, hero.cy, x, y);
    this.graphics.lineStyle(5, CORE_COLOR, 0.94).lineBetween(hero.cx, hero.cy, x, y);
    this.graphics.lineStyle(2, 0xf2fff8, 0.95).lineBetween(hero.cx, hero.cy, x, y);

    const shimmer = 1 + 0.09 * Math.sin(this.scene.time.now * 0.011);
    const r = 26 * shimmer;
    const glow = this.coreGlow.clear().setVisible(true);
    glow.fillStyle(CORE_COLOR, 0.16).fillCircle(x, y, r + 10);
    glow.lineStyle(10, CORE_COLOR, 0.25).strokeCircle(x, y, r);
    glow.lineStyle(3, CORE_COLOR, 0.95).strokeCircle(x, y, r);
    glow.lineStyle(2, 0xf2fff8, 0.95).strokeCircle(x, y, r - 7);
    glow.fillStyle(0xf2fff8, 0.98).fillCircle(x, y, 5);
    glow.lineBetween(x - r - 7, y, x - r + 4, y).lineBetween(x + r - 4, y, x + r + 7, y);
    glow.lineBetween(x, y - r - 7, x, y - r + 4).lineBetween(x, y + r - 4, x, y + r + 7);
  }

  private drawSkill(hero: Hero, skill: SkillDef, dir: number, color: number, min: number, max: number, aim?: SkillAim) {
    const x = hero.x;
    const y = hero.y - 88;
    switch (skill.kind) {
      case "railbeam": {
        const { start, end, left, width } = railbeamSpan(this.scene, x, skill.range, dir);
        this.box(left, y - skill.width / 2, width, skill.width, color);
        this.arrow(start, y, end, y, color);
        return "";
      }
      case "projectile":
      case "fan_volley":
      case "gravity_well":
      case "boomerang": {
        const paths = skillFlightPaths(this.scene, hero, skill, dir, aim?.pitch);
        for (const [index, { x: startX, y: startY, endX, endY }] of paths.entries()) {
          if (index !== 0 && index !== paths.length - 1 && index !== Math.floor(paths.length / 2)) continue;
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
    activeTouchAim()?.button.classList.remove("is-core-aligned");
    this.graphics.destroy();
    this.coreGlow.destroy();
    this.label.destroy();
  }
}
