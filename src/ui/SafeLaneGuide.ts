import type Phaser from "phaser";
import { DEPTH } from "../config/constants";
import type { Actor } from "../entities/Actor";
import type { Enemy } from "../entities/Enemy";
import type { GameScene } from "../scenes/GameScene";

const MINT = 0x9effca;
const INK = 0x081d20;

export class SafeLaneGuide {
  private readonly route: Phaser.GameObjects.Graphics;
  private readonly countdown = document.createElement("div");
  private readonly time = document.createElement("span");
  private tenths = 0;

  constructor(private readonly scene: GameScene) {
    this.route = scene.add.graphics().setDepth(DEPTH.enemy - 0.5).setVisible(false);
    this.countdown.className = "touch-boss-countdown";
    this.countdown.hidden = true;
    this.countdown.setAttribute("role", "timer");
    const label = document.createElement("span");
    label.textContent = "BOSS RA ĐÒN";
    this.time.className = "touch-boss-countdown-time";
    this.countdown.append(label, this.time);
    document.querySelector(".touch-controls")?.append(this.countdown);
  }

  update(hero: Actor, boss: Enemy) {
    const remaining = boss.windupRemaining;
    const danger = remaining > 0 ? boss.cameraDanger : undefined;
    if (!danger) {
      this.hide();
      return;
    }

    const tenths = Math.ceil(remaining * 10);
    if (tenths !== this.tenths) {
      this.tenths = tenths;
      this.time.textContent = `${(tenths / 10).toFixed(1)} s`;
      this.countdown.classList.toggle("is-urgent", tenths <= 5);
    }
    this.countdown.hidden = false;

    const { safe } = danger;
    if (!safe || (hero.cx >= safe.left && hero.cx <= safe.right)) {
      this.route.setVisible(false);
      return;
    }

    this.drawRoute(hero, (safe.left + safe.right) / 2, remaining);
  }

  hide() {
    this.countdown.hidden = true;
    this.route.setVisible(false);
  }

  destroy() {
    this.countdown.remove();
    this.route.destroy();
  }

  private drawRoute(hero: Actor, end: number, remaining: number) {
    const start = hero.cx;
    const y = this.scene.groundY - 13;
    const distance = Math.abs(end - start);
    const dir = Math.sign(end - start);
    const spacing = Math.max(34, distance / 36);
    const g = this.route.clear().setVisible(true);
    g.lineStyle(12, INK, 0.8).lineBetween(start, y, end, y);
    g.lineStyle(6, MINT, 0.26).lineBetween(start, y, end, y);
    g.lineStyle(2, MINT, 0.8).lineBetween(start, y, end, y);
    if (hero.y < y - 10) g.lineStyle(2, MINT, 0.55).lineBetween(start, hero.y, start, y);

    for (let step = 18; step < distance - 14; step += spacing) {
      const x = start + dir * step;
      const alpha = 0.78 + 0.22 * Math.cos(remaining * 10 + step / spacing);
      g.lineStyle(4, MINT, alpha).beginPath()
        .moveTo(x - dir * 7, y - 7).lineTo(x, y).lineTo(x - dir * 7, y + 7).strokePath();
    }
    g.fillStyle(INK, 1).fillCircle(start, y, 6).fillCircle(end, y, 12);
    g.fillStyle(MINT, 1).fillCircle(start, y, 3).fillCircle(end, y, 4);
    g.lineStyle(3, MINT, 1).strokeCircle(end, y, 9);
  }
}
