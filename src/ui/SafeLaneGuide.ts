import type Phaser from "phaser";
import { DEPTH } from "../config/constants";
import type { Actor } from "../entities/Actor";
import type { Enemy } from "../entities/Enemy";
import type { GameScene } from "../scenes/GameScene";
import { isInsideLane, type CameraLane } from "../systems/BossCameraMotion";
import { sfx } from "../systems/sfx";
import { WEAK_POINT_ACTIONS } from "../systems/BossWeakPoints";

const MINT = 0x9effca;
const INK = 0x081d20;
const WARNING_LEAD = 0.5;

export class SafeLaneGuide {
  private readonly route: Phaser.GameObjects.Graphics;
  private readonly laneHighlight: Phaser.GameObjects.Graphics;
  private readonly countdown = document.createElement("div");
  private readonly label = document.createElement("span");
  private readonly time = document.createElement("span");
  private readonly feedback = document.createElement("div");
  private readonly perfectDodge = document.createElement("div");
  private readonly perfectTitle = document.createElement("span");
  private readonly reward = document.createElement("span");
  private readonly counter = document.createElement("div");
  private readonly counterTime = document.createElement("span");
  private readonly weakPoint = document.createElement("div");
  private readonly weakPointLabel = document.createElement("span");
  private readonly weakPointTime = document.createElement("span");
  private perfectDodgeTimer?: Phaser.Time.TimerEvent;
  private readonly warnedWindups = new WeakMap<Enemy, number>();
  private tenths = 0;
  private counterTenths = 0;
  private weakPointText = "";
  private weakPointTenths = 0;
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
    this.reward.className = "touch-perfect-dodge-energy";
    this.perfectDodge.append(this.perfectTitle, this.reward);
    this.counter.className = "touch-dodge-counter";
    this.counter.hidden = true;
    this.counter.setAttribute("role", "timer");
    const prompt = document.createElement("span");
    prompt.textContent = "PHẢN CÔNG · CHIÊU 1 / 2";
    this.counterTime.className = "touch-dodge-counter-time";
    this.counter.append(prompt, this.counterTime);
    this.weakPoint.className = "touch-weak-point";
    this.weakPoint.hidden = true;
    this.weakPoint.setAttribute("role", "timer");
    this.weakPointTime.className = "touch-weak-point-time";
    this.weakPoint.append(this.weakPointLabel, this.weakPointTime);
    this.feedback.className = "touch-dodge-feedback";
    this.feedback.append(this.perfectDodge, this.counter, this.weakPoint);
    document.querySelector(".touch-controls")?.append(this.countdown, this.feedback);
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
    this.showDodgeFeedback("NÉ HOÀN HẢO", energy > 0 ? `+${energy} NL` : "", false);
  }

  showLaneCounterBreak(interrupted: boolean) {
    this.updateCounter(0);
    this.showDodgeFeedback("BẺ MẠCH", interrupted ? "NGẮT CHIÊU" : "PHẢN CÔNG TRÚNG", true);
  }

  showWeakPointHit() {
    this.updateWeakPoint(0);
    this.showDodgeFeedback("TRÚNG ĐIỂM YẾU", "TUYỆT KỸ CƯỜNG HÓA", true);
  }

  updateWeakPoint(remaining: number, steps = 0, reserved = false) {
    const ready = steps === WEAK_POINT_ACTIONS;
    const tenths = Math.ceil(remaining * 10);
    const label = reserved ? "ĐIỂM YẾU · ĐANG KẾT LIỄU" : ready ? "NHẮM LÕI · TUYỆT KỸ −24 NL" : `ĐIỂM YẾU · COMBO ${steps}/${WEAK_POINT_ACTIONS}`;
    if (label !== this.weakPointText) {
      this.weakPointText = label;
      this.weakPointLabel.textContent = label;
      this.weakPoint.classList.toggle("is-ready", ready);
      this.weakPoint.classList.toggle("is-reserved", reserved);
    }
    if (tenths === this.weakPointTenths) return;
    this.weakPointTenths = tenths;
    this.weakPoint.hidden = tenths <= 0;
    if (tenths > 0) this.weakPointTime.textContent = `${(tenths / 10).toFixed(1)} s`;
  }

  updateCounter(remaining: number) {
    const tenths = Math.ceil(remaining * 10);
    if (tenths === this.counterTenths) return;
    this.counterTenths = tenths;
    this.counter.hidden = tenths <= 0;
    if (tenths > 0) this.counterTime.textContent = `${(tenths / 10).toFixed(1)} s`;
  }

  private showDodgeFeedback(title: string, detail: string, broke: boolean) {
    this.perfectDodgeTimer?.remove();
    this.perfectTitle.textContent = title;
    this.reward.textContent = detail;
    this.perfectDodge.classList.toggle("is-break", broke);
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
    this.feedback.remove();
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
