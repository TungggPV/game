import Phaser from "phaser";
import { DEPTH, FONT, GROUND_Y } from "../config/constants";
import type { Hero } from "../entities/Hero";
import type { BossCameraDanger } from "./BossCameraMotion";
import type { EnemyMove } from "./enemyMotion";

export const MELEE_REACH = { punch: 195, bash: 175, whip: 420 };
export const BOSS_BEAM = { inset: 60, y: GROUND_Y - 75, height: 80 };
export const SNIPE = { aboveY: 20, height: 30 };
export const BLAST_RADIUS = 200;
export const CLONE_RADIUS = 360;
export const SUPPORT_RADIUS = 360;
export const SAFE_HALF_WIDTH = 90;

type WarningOwner = { x: number; y: number; cy: number; facing: number; bodyW: number; bodyH: number; flying: boolean };

const DANGER = 0xff846c;
const DANGER_LIGHT = 0xffddbd;
const SAFE = 0x93f4b9;
const SLAM_WARNING_REACH = 340;

const beamWarningStart = (x: number, dir: number, minX: number, maxX: number) =>
  Phaser.Math.Clamp(x + dir * BOSS_BEAM.inset, minX, maxX);

export function majorEnemyWarning(owner: WarningOwner, move: EnemyMove, minX: number, maxX: number, safeX?: number): BossCameraDanger | undefined {
  const { x, facing } = owner;
  switch (move) {
    case "dimension_slash":
      return safeX === undefined ? undefined : {
        zones: [{ left: minX, right: maxX }], safe: { left: safeX - SAFE_HALF_WIDTH, right: safeX + SAFE_HALF_WIDTH },
      };
    case "beam": {
      const source = beamWarningStart(x, facing, minX, maxX);
      return { zones: [facing > 0 ? { left: source, right: maxX } : { left: minX, right: source }] };
    }
    case "slam":
      return { zones: [{ left: Math.max(minX, x - SLAM_WARNING_REACH), right: Math.min(maxX, x + SLAM_WARNING_REACH) }] };
    case "clone_cross":
      return { zones: [{ left: Math.max(minX, x - CLONE_RADIUS), right: Math.min(maxX, x + CLONE_RADIUS) }] };
  }
}

export class EnemyWarning {
  private readonly field: Phaser.GameObjects.Graphics;
  private readonly marker: Phaser.GameObjects.Graphics;
  private safeLabel?: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene) {
    this.field = scene.add.graphics().setDepth(DEPTH.enemy - 2).setVisible(false);
    this.marker = scene.add.graphics().setDepth(DEPTH.fx + 3).setVisible(false);
  }

  show(
    owner: WarningOwner,
    move: EnemyMove,
    progress: number,
    minX: number,
    maxX: number,
    target?: Hero,
    safeX?: number,
  ) {
    const g = this.field.clear().setVisible(true);
    const x = owner.x;
    const dir = owner.facing;
    const y = GROUND_Y - 5;
    const a = 0.43 + progress * 0.45;

    switch (move) {
      case "punch":
      case "bash":
      case "whip":
      case "leap":
      case "charge": {
        const dist = move === "leap" ? 340 : move === "charge" ? 490 : MELEE_REACH[move];
        const edge = dir > 0 ? Math.min(x + dist, maxX) : Math.max(x - dist, minX);
        this.drawRail(x, edge, y, progress);
        break;
      }
      case "slam":
        this.drawRail(x, Math.max(minX, x - SLAM_WARNING_REACH), y, progress);
        this.drawRail(x, Math.min(maxX, x + SLAM_WARNING_REACH), y, progress);
        g.lineStyle(2, DANGER_LIGHT, a * 0.8).strokeEllipse(x, y, 90 + progress * 66, 30);
        break;
      case "shoot": {
        const startX = x + dir * owner.bodyW * 0.45;
        const startY = owner.flying ? owner.y - 20 : owner.y - owner.bodyH * 0.55;
        const angle = owner.flying && target
          ? Math.atan2(target.y - 70 - startY, target.x - startX)
          : dir > 0 ? 0 : Math.PI;
        const length = 68 + 22 * progress;
        g.lineStyle(2, DANGER, a).lineBetween(startX, startY, startX + Math.cos(angle) * length, startY + Math.sin(angle) * length);
        g.lineStyle(2, DANGER_LIGHT, a).strokeCircle(startX, startY, 5 + Math.pow(1 - progress, 2) * 10);
        break;
      }
      case "beam":
      case "snipe": {
        const beamY = move === "beam" ? BOSS_BEAM.y : owner.y - SNIPE.aboveY;
        const height = move === "beam" ? BOSS_BEAM.height : SNIPE.height;
        const source = move === "beam" ? beamWarningStart(x, dir, minX, maxX) : Phaser.Math.Clamp(x, minX, maxX);
        this.drawLaser(source, dir > 0 ? maxX : minX, beamY, height, progress);
        break;
      }
      case "explode":
      case "clone_cross":
      case "buff": {
        const danger = move !== "buff";
        const radius = move === "explode" ? BLAST_RADIUS : move === "clone_cross" ? CLONE_RADIUS : SUPPORT_RADIUS;
        const col = danger ? DANGER : SAFE;
        g.fillStyle(col, (danger ? 0.075 : 0.03) + progress * 0.06).fillCircle(x, owner.cy, radius);
        g.lineStyle(2, col, a * (danger ? 0.9 : 0.58)).strokeCircle(x, owner.cy, radius);
        g.lineStyle(1.5, danger ? DANGER_LIGHT : SAFE, a * 0.76)
          .strokeCircle(x, owner.cy, radius * (0.21 + progress * 0.79));
        break;
      }
      case "summon":
        for (const gateX of [minX + 56, maxX - 56]) {
          g.lineStyle(2, 0xdeacff, a).strokeEllipse(gateX, y - 15, 64 + progress * 32, 29 + progress * 30);
          g.lineStyle(1, 0xdeacff, a * 0.6).lineBetween(gateX, y - 8, gateX, y - 75);
        }
        break;
      case "dimension_slash":
        if (safeX !== undefined) this.drawSafeLane(minX, maxX, safeX, progress);
        break;
    }

    this.drawMarker(owner, progress, move === "buff");
  }

  private drawRail(from: number, to: number, y: number, p: number) {
    const g = this.field;
    const start = Math.min(from, to);
    const width = Math.abs(to - from);
    const dir = Math.sign(to - from) || 1;
    g.fillStyle(DANGER, 0.085 + p * 0.12).fillRect(start, y - 13, width, 16);
    g.lineStyle(1.25, DANGER, 0.55 + p * 0.33).lineBetween(start, y + 3, start + width, y + 3);
    g.lineStyle(2, DANGER_LIGHT, 0.86).lineBetween(from, y + 3, from + width * dir * p, y + 3);
    for (let i = 28; i < width - 10; i += 42) {
      const x = from + i * dir;
      g.lineStyle(1.5, DANGER_LIGHT, i < width * p ? 0.83 : 0.25);
      g.beginPath().moveTo(x - 5 * dir, y - 10).lineTo(x + 1 * dir, y - 5).lineTo(x - 5 * dir, y).strokePath();
    }
    g.lineStyle(2, DANGER, 0.86).lineBetween(to, y - 14, to, y + 4);
  }

  private drawLaser(from: number, to: number, y: number, height: number, p: number) {
    const g = this.field;
    const left = Math.min(from, to);
    const width = Math.abs(to - from);
    const top = y - height / 2;
    const color = height === SNIPE.height ? 0xff91d8 : DANGER;
    g.fillStyle(color, 0.08 + p * 0.09).fillRect(left, top, width, height);
    g.lineStyle(1, color, 0.4 + p * 0.4).strokeRect(left, top, width, height);
    g.lineStyle(2, color, 0.55 + p * 0.4).lineBetween(from, y, to, y);
    g.lineStyle(2, DANGER_LIGHT, 0.8).lineBetween(from, y, from + (to - from) * p, y);
    for (let x = left + 24; x + 12 < left + width; x += 48) {
      g.lineStyle(1, color, 0.28 + p * 0.22).lineBetween(x, top, x + 12, top + 9);
      g.lineBetween(x, top + height, x + 12, top + height - 9);
    }
  }

  private drawSafeLane(minX: number, maxX: number, safeX: number, p: number) {
    const g = this.field;
    const left = safeX - SAFE_HALF_WIDTH;
    const right = safeX + SAFE_HALF_WIDTH;
    const top = 0;
    const height = GROUND_Y - top;
    g.fillStyle(0xf374d4, 0.11 + p * 0.14);
    g.fillRect(minX, top, left - minX, height);
    g.fillRect(right, top, maxX - right, height);
    g.fillStyle(SAFE, 0.075 + p * 0.034).fillRect(left, top, SAFE_HALF_WIDTH * 2, height);
    g.lineStyle(2, SAFE, 0.88).lineBetween(left, top, left, GROUND_Y).lineBetween(right, top, right, GROUND_Y);
    g.lineStyle(2, SAFE, 0.92).lineBetween(left, GROUND_Y - 2, right, GROUND_Y - 2);

    this.safeLabel ??= g.scene.add.text(0, 0, "VÙNG AN TOÀN", {
      fontFamily: FONT, fontSize: "15px", fontStyle: "900", color: "#c8fbe0", stroke: "#0b1420", strokeThickness: 5,
    }).setOrigin(0.5).setDepth(DEPTH.fx + 2);
    this.safeLabel.setPosition(safeX, GROUND_Y - 79).setVisible(true);
  }

  private drawMarker(owner: WarningOwner, p: number, support: boolean) {
    const g = this.marker.clear().setVisible(true);
    const x = owner.x;
    const y = owner.y - owner.bodyH - 20;
    const color = support ? SAFE : DANGER;
    const scale = 10;
    g.fillStyle(0x0b101b, 0.91).fillTriangle(x, y - scale, x + scale, y + 8, x - scale, y + 8);
    g.lineStyle(1.4, color, 0.95).strokeTriangle(x, y - scale, x + scale, y + 8, x - scale, y + 8);
    g.fillStyle(support ? SAFE : DANGER_LIGHT).fillRect(x - 1, y - 4, 2, 5).fillRect(x - 1, y + 3, 2, 2);
    g.fillStyle(0x0b101b, 0.88).fillRoundedRect(x - 13, y + 12, 26, 4, 2);
    g.fillStyle(color).fillRect(x - 12, y + 13, 24 * p, 2);
  }

  clear() {
    this.field.clear().setVisible(false);
    this.marker.clear().setVisible(false);
    this.safeLabel?.setVisible(false);
  }

  destroy() {
    this.field.destroy();
    this.marker.destroy();
    this.safeLabel?.destroy();
  }
}
