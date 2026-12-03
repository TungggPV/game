import Phaser from "phaser";
import { DEPTH } from "../config/constants";
import { EXPEDITION_LENGTH, EXPEDITION_OPENING, EXPEDITION_ROUTES, type ExpeditionSector } from "../config/expedition";
import type { GameScene } from "../scenes/GameScene";
import { sfx } from "./sfx";

type Zone = { left: number; right: number };
type FieldHazard = { zones: Zone[]; safe?: Zone; seconds: number; duration: number; height: number; damage: number };

export class ExpeditionRun {
  sector: ExpeditionSector = EXPEDITION_OPENING;
  readonly history = [EXPEDITION_OPENING];
  cleared = 0;
  withdrew = false;
  private cooldown = 5.6;
  private warning?: FieldHazard;
  private readonly forecast: Phaser.GameObjects.Graphics;

  constructor(private readonly scene: GameScene) {
    this.forecast = scene.add.graphics().setDepth(DEPTH.enemy - 1);
  }

  get choices() { return EXPEDITION_ROUTES[this.cleared - 1] ?? []; }
  get canWithdraw() { return this.cleared >= 2 && this.cleared < EXPEDITION_LENGTH; }
  get completed() { return this.cleared === EXPEDITION_LENGTH; }
  get safeLaneActive() { return !!this.warning?.safe; }
  get warningText() {
    if (!this.warning) return "";
    if (this.warning.safe) return "VÀO DẢI XANH";
    return this.sector.hazard === "fire" ? "NHẢY QUA SÓNG NHIỆT" : "RỜI Ô BÁO ĐIỆN";
  }

  choose(id: string) {
    const sector = this.choices.find((choice) => choice.id === id);
    if (!sector || !this.cleared || this.history.length !== this.cleared) return false;
    this.sector = sector;
    this.history.push(sector);
    this.cooldown = 5.6;
    return true;
  }

  clearSector() {
    if (this.cleared >= this.history.length) return false;
    this.cleared += 1;
    this.stopWarning();
    return true;
  }

  stopWarning() {
    this.warning = undefined;
    this.forecast.clear();
  }

  update(dt: number) {
    const hazard = this.sector.hazard;
    if (!hazard || this.scene.phase !== "fight") return;
    const hero = this.scene.heroes[0];
    if (!hero || hero.dead) return;
    if (!this.warning) {
      this.cooldown -= dt;
      if (this.cooldown > 0) return;
      this.warning = this.plan(hazard, hero.x);
      sfx.warn();
    }
    const warning = this.warning;
    warning.seconds -= dt;
    if (warning.seconds <= 0) {
      this.strike(warning);
      this.stopWarning();
      this.cooldown = 5.5;
    } else {
      this.draw(warning);
    }
  }

  private plan(kind: NonNullable<ExpeditionSector["hazard"]>, playerX: number): FieldHazard {
    const [min, max] = this.scene.arenaBounds();
    if (kind === "void") {
      const x = Phaser.Math.Clamp(playerX + (playerX < (min + max) / 2 ? 228 : -228), min + 150, max - 150);
      const safe = { left: x - 112, right: x + 112 };
      return { zones: [{ left: min, right: safe.left }, { left: safe.right, right: max }], safe, seconds: 1.48, duration: 1.48, height: 432, damage: 34 };
    }
    const storm = kind === "storm";
    const centers = storm ? [-172, 0, 172] : [0, playerX < (min + max) / 2 ? 235 : -235];
    const x = Phaser.Math.Clamp(playerX, min + (storm ? 245 : 85), max - (storm ? 245 : 85));
    const width = storm ? 57 : 76;
    const zones = centers.map((offset) => ({
      left: Phaser.Math.Clamp(x + offset - width, min, max),
      right: Phaser.Math.Clamp(x + offset + width, min, max),
    }));
    return { zones, seconds: 1.04, duration: 1.04, height: storm ? 275 : 86, damage: storm ? 23 : 26 };
  }

  private draw(warning: FieldHazard) {
    const { groundY } = this.scene;
    const progress = 1 - warning.seconds / warning.duration;
    const g = this.forecast.clear();
    const color = this.sector.color;
    for (const zone of warning.zones) {
      const width = zone.right - zone.left;
      g.fillStyle(color, 0.07 + progress * 0.22).fillRect(zone.left, groundY - warning.height, width, warning.height);
      g.lineStyle(1.7, color, 0.54 + progress * 0.34).strokeRect(zone.left, groundY - warning.height, width, warning.height);
      g.fillStyle(color, 1).fillRect(zone.left, groundY - 5, width * progress, 4);
      for (let x = zone.left + 20; x < zone.right - 10; x += 30) {
        g.lineBetween(x - 8, groundY - 8, x + 8, groundY - 28);
      }
    }
    if (warning.safe) {
      const { left, right } = warning.safe;
      g.fillStyle(0x86ffbc, 0.16).fillRect(left, groundY - 332, right - left, 332);
      g.lineStyle(2, 0x86ffbc, 0.92).strokeRect(left, groundY - 332, right - left, 332);
    }
  }

  private strike(warning: FieldHazard) {
    const { fx, groundY, heroes } = this.scene;
    const color = this.sector.color;
    for (const { left, right } of warning.zones) {
      const x = (left + right) / 2;
      fx.pillar(x, color, Math.min(2.8, (right - left) / 80), warning.height > 100 ? 1.1 : 0.34, 405);
      fx.ring(x, groundY, color, (right - left) / 2, 375, 0.28);
    }
    for (const hero of heroes) {
      if (hero.dead || hero.y <= groundY - warning.height) continue;
      if (warning.safe && hero.x >= warning.safe.left && hero.x <= warning.safe.right) continue;
      if (warning.zones.some(({ left, right }) => hero.x >= left && hero.x <= right)) {
        this.scene.dealDamage(undefined, hero, { damage: warning.damage, dir: 1, launch: 280, color, heavy: true });
      }
    }
    fx.shake(0.008, 180);
    sfx.operationBoss(this.sector.hazard === "fire" ? "foundry" : this.sector.hazard === "storm" ? "signal" : "orbit", "strike");
  }

  destroy() { this.forecast.destroy(); }
}
