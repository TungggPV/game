import type Phaser from "phaser";
import type { CampaignResponse } from "../config/campaignBosses";
import type { CampaignBoss } from "../entities/CampaignBoss";
import type { GameScene } from "../scenes/GameScene";

type BossKind = CampaignResponse["kind"];

export function showBossExposure(scene: GameScene, boss: CampaignBoss, kind: BossKind, dir: number) {
  const { fx, groundY } = scene;
  const { main, light } = boss.profile.palette;
  const x = boss.cx, y = boss.cy;
  switch (kind) {
    case "neon":
      fx.slash(x - dir * 44, y, -dir, boss.profile.palette, { scale: 1.14, tilt: -0.34, thin: true, duration: 310 });
      fx.sparks(x, groundY - 17, light, -dir, 13, 600, 36);
      fx.dust(x, -dir, 0.75);
      return;
    case "aegis":
      fx.ring(x - 51, groundY - 12, main, 136, 510, 0.24);
      fx.ring(x + 51, groundY - 12, light, 141, 510, 0.24);
      fx.shards(x, y + 5, boss.profile.palette, 16, 390);
      return;
    case "colossus":
      fx.embers(x, y, boss.profile.palette, 16, 275);
      fx.ring(x, groundY - 5, main, 315, 525, 0.30);
      fx.pillar(x, light, 0.75, 0.78, 370);
      return;
    case "orbit":
      fx.ring(x, y - 18, light, 200, 580, 0.64);
      fx.ring(x, y + 11, main, 244, 490, 0.22);
      fx.shards(x, y, boss.profile.palette, 9, 295);
      return;
    case "archon":
      fx.slash(x, y - 10, dir, boss.profile.palette, { scale: 1.36, tilt: -0.59, cross: true, duration: 360 });
      fx.ring(x, y, light, 141, 470, 0.81);
      fx.shards(x, y, boss.profile.palette, 12, 420);
  }
}

export function drawBossExposure(g: Phaser.GameObjects.Graphics, boss: CampaignBoss, kind: BossKind, age: number, remaining: number, dir: number) {
  const { main, light } = boss.profile.palette;
  const x = boss.sprite.x, y = boss.sprite.y - boss.bodyH * 0.53;
  const strength = 0.45 + 0.41 * remaining;
  const spread = Math.min(1, age * 2.4);
  const pulse = Math.sin(age * 13) * 0.5 + 0.5;
  g.lineStyle(2, light, strength).strokeCircle(x, y, 21 + pulse * 6);
  switch (kind) {
    case "neon":
      for (let i = 0; i < 4; i++) {
        const x0 = x - dir * (28 + i * 13 + spread * 27);
        const yy = y + 44 + i * 6;
        g.lineStyle(2, i === 0 ? light : main, strength * (1 - i * 0.16))
          .lineBetween(x0, yy, x0 - dir * (37 + spread * 30), yy + 9);
      }
      break;
    case "aegis":
      for (const side of [-1, 1]) {
        const offset = 36 + spread * 32;
        const px = x + side * offset;
        g.lineStyle(3, side === 1 ? light : main, strength).beginPath().moveTo(px, y - 49 + spread * 45)
          .lineTo(px + side * 31, y - 12 + spread * 45).lineTo(px + side * 15, y + 45 + spread * 30)
          .lineTo(px - side * 5, y + 26 + spread * 29).strokePath();
      }
      break;
    case "colossus":
      for (let i = -1; i <= 1; i++) {
        const height = 52 + 23 * Math.sin(age * 9 + i * 1.7);
        const left = x + i * 27;
        g.fillStyle(main, strength * 0.44).fillTriangle(left - 12, y + 20, left + 12, y + 20, left + i * 13, y - height);
        g.lineStyle(2, light, strength).lineBetween(left - 4, y + 17, left + i * 13, y - height);
      }
      break;
    case "orbit":
      for (let i = 0; i < 3; i++) {
        const angle = age * -2.35 + i * Math.PI * 2 / 3;
        const px = x + Math.cos(angle) * (42 + spread * 21);
        const py = y + Math.sin(angle) * 20 + spread * 25;
        g.lineStyle(1.5, main, strength).lineBetween(x, y, px, py);
        g.fillStyle(light, strength).fillTriangle(px, py - 8, px + 7, py + 4, px - 7, py + 4);
      }
      break;
    case "archon":
      for (const side of [-1, 1]) {
        const px = x + side * (26 + spread * 22);
        g.lineStyle(2.3, light, strength).beginPath().moveTo(px - side * 5, y - 72)
          .lineTo(px + side * 17, y - 23).lineTo(px, y + 2).lineTo(px + side * 22, y + 49).strokePath();
      }
      break;
  }
}
