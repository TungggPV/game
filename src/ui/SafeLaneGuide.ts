import type Phaser from "phaser";
import { DEPTH } from "../config/constants";
import type { Actor } from "../entities/Actor";
import type { Enemy } from "../entities/Enemy";
import type { GameScene } from "../scenes/GameScene";
import { isInsideLane, type CameraLane } from "../systems/BossCameraMotion";
import { sfx } from "../systems/sfx";

const MINT = 0x9effca;
const INK = 0x081d20;
const WARNING_LEAD = 0.5;

export class SafeLaneGuide {
  private readonly route: Phaser.GameObjects.Graphics;
  private readonly laneHighlight: Phaser.GameObjects.Graphics;
  private readonly countdown = document.createElement("div");
  private readonly label = document.createElement("span");
  private readonly time = document.createElement("span");
  private readonly perfectDodge = document.createElement("div");
  private readonly reward = document.createElement("span");
  private perfectDodgeTimer?: Phaser.Time.TimerEvent;
  private readonly warnedWindups = new WeakMap<Enemy, number>();
  private tenths = 0;
  private inside = false;
  private enteredAt = 0;

  constructor(private readonly scene: GameScene) {
    this.route = scene.add.graphics().setDepth(DEPTH.enemy - 0.5).setVisible(false);
    this.laneHighlight = scene.add.graphics().setDepth(DEPTH.enemy - 0.25).setVisible(false);
    this.countdown.className = "touch-boss-countdown";
    this.countdown.hidden = true;
    this.countdown.setAttribute("role", "timer");
    this.label.className = "touch-boss-countdown-label";
    this.label.setAttribute("aria-live", "polite");
    this.label.textContent = "BOSS RA ĐÒN";
    this.time.className = "touch-boss-countdown-time";
    this.countdown.append(this.label, this.time);
    this.perfectDodge.className = "touch-perfect-dodge";
    this.perfectDodge.setAttribute("role", "status");
    this.perfectDodge.hidden = true;
    const title = document.createElement("span");
    title.textContent = "NÉ HOÀN HẢO";
    this.reward.className = "touch-perfect-dodge-energy";
    this.perfectDodge.append(title, this.reward);
    document.querySelector(".touch-controls")?.append(this.countdown, this.perfectDodge);
  }

  update(hero: Actor, boss: Enemy) {
    const remaining = boss.windupRemaining;
    const danger = remaining > 0 ? boss.cameraDanger : undefined;
    if (!danger) {
      this.hide();
      return;
    }

    const urgent = remaining <= WARNING_LEAD;
    const tenths = Math.ceil(remaining * 10);
    if (tenths !== this.tenths) {
      this.tenths = tenths;
      this.time.textContent = `${(tenths / 10).toFixed(1)} s`;
      this.countdown.classList.toggle("is-urgent", urgent);
    }
    if (urgent && this.warnedWindups.get(boss) !== boss.windupSequence) {
      this.warnedWindups.set(boss, boss.windupSequence);
      sfx.safeLaneWarning();
    }
    this.countdown.hidden = false;

    const { safe } = danger;
    const occupied = safe && isInsideLane(hero.cx, safe) ? safe : undefined;
    this.setInside(!!occupied);
    if (occupied) this.drawLaneHighlight(occupied);
    else this.laneHighlight.setVisible(false);
    if (safe && !occupied) this.drawRoute(hero, (safe.left + safe.right) / 2, remaining);
    else this.route.setVisible(false);
  }

  hide() {
    this.countdown.hidden = true;
    this.setInside(false);
    this.route.setVisible(false);
    this.laneHighlight.setVisible(false);
  }

  showPerfectDodge(energy: number) {
    this.perfectDodgeTimer?.remove();
    this.reward.textContent = energy > 0 ? `+${energy} NL` : "";
    this.perfectDodge.hidden = false;
    this.perfectDodgeTimer = this.scene.time.delayedCall(1250, () => {
      this.perfectDodgeTimer = undefined;
      this.perfectDodge.hidden = true;
    });
  }

  hidePerfectDodge() {
    this.perfectDodgeTimer?.remove();
    this.perfectDodgeTimer = undefined;
    this.perfectDodge.hidden = true;
  }

  destroy() {
    this.hidePerfectDodge();
    this.perfectDodge.remove();
    this.countdown.remove();
    this.route.destroy();
    this.laneHighlight.destroy();
  }

  private setInside(inside: boolean) {
    if (this.inside === inside) return;
    this.inside = inside;
    if (inside) this.enteredAt = this.scene.time.now;
    this.label.textContent = inside ? "ĐÃ AN TOÀN" : "BOSS RA ĐÒN";
    this.countdown.classList.toggle("is-safe", inside);
  }

  private drawLaneHighlight({ left, right }: CameraLane) {
    const floor = this.scene.groundY;
    const width = right - left;
    const flare = Math.max(0, 1 - (this.scene.time.now - this.enteredAt) / 300);
    const g = this.laneHighlight.clear().setVisible(true);
    g.fillStyle(MINT, 0.08 + 0.10 * flare).fillRect(left, floor - 94, width, 94);
    g.fillStyle(MINT, 0.11 + 0.10 * flare).fillRect(left, floor - 54, width, 54);
    g.fillStyle(0x43fca3, 0.26 + 0.27 * flare).fillRect(left, floor - 21, width, 21);
    g.lineStyle(3, MINT, 0.94).strokeRect(left, floor - 21, width, 21);
    g.lineStyle(3, MINT, 0.62 + 0.33 * flare)
      .lineBetween(left, floor - 72, left, floor).lineBetween(right, floor - 72, right, floor);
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
