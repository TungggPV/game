import Phaser from "phaser";
import { DEPTH } from "../config/constants";
import type { CampaignBoss } from "../entities/CampaignBoss";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import type { CampaignCounterSound, CampaignFinisherHit } from "./aerialFinishers";

export function playCampaignCounterFx(scene: GameScene, hero: Hero, boss: CampaignBoss,
  counter: CampaignFinisherHit, sound: CampaignCounterSound) {
  const { fx } = scene;
  const pal = hero.activePal;
  const x = boss.cx, y = boss.cy;
  const dir = Math.sign(x - hero.cx) || hero.facing;
  const shattered = sound === "counter";
  const g = scene.add.graphics().setDepth(DEPTH.fx + 6);
  const clock = { t: 0 };
  const draw = () => {
    const t = clock.t;
    const fade = (1 - t) ** 1.5;
    const push = 1 - (1 - t) ** 3;
    g.clear();
    switch (counter.id) {
      case "silver-rail":
        // Two concentric plates split apart along the horizontal bore.
        for (let i = 0; i < 2; i++) {
          const u = x + dir * (i ? 54 + push * 81 : -20 - push * 33);
          g.lineStyle(6 - i * 2, i ? boss.profile.palette.main : pal.light, fade);
          g.strokeEllipse(u, y, 41 + push * 45, 91 + i * 35 + push * 72);
        }
        g.lineStyle(Math.max(1, 11 * fade), pal.light, fade).lineBetween(x - dir * 98, y, x + dir * (92 + push * 151), y);
        break;
      case "silver-crescents":
        for (const side of [-1, 1]) {
          const r = 112 - push * 60;
          g.lineStyle(5, pal.light, fade).beginPath().arc(x + side * (64 - push * 46), y - push * 57,
            r, -2.34 + side * push * 1.3, 0.45 + side * push * 1.3).strokePath();
        }
        g.lineStyle(3, boss.profile.palette.main, fade * 0.71).strokeEllipse(x, y + 60, 78 + push * 172, 26 + push * 14);
        break;
      case "forge-meteor":
        for (let i = -3; i <= 3; i++) {
          const startX = x + i * (12 + push * 13);
          const startY = y + 17 - Math.abs(i) * 7;
          const rise = 47 + (3 - Math.abs(i)) * 17 + push * (shattered ? 124 : 60);
          g.fillStyle(i % 2 ? pal.main : 0xffc280, fade * 0.65).fillTriangle(startX - 8, startY, startX + 8, startY,
            startX + i * 7, startY - rise);
          g.lineStyle(2.3, pal.light, fade).lineBetween(startX, startY, startX + i * 7, startY - rise);
        }
        g.lineStyle(4, pal.main, fade).strokeEllipse(x, y + 64, 135 + push * 109, 14 + push * 25);
        break;
      case "forge-eruption":
        for (const side of [-1, 1]) {
          const start = x + side * (119 - push * 91);
          g.lineStyle(4, pal.light, fade).beginPath().moveTo(start, y + 86).lineTo(start, y - 72)
            .lineTo(start + side * 28, y - 114 - push * 44).strokePath();
          g.fillStyle(pal.main, fade * 0.38).fillTriangle(start - 20, y + 87, start + 20, y + 87, x, y - 108);
        }
        g.lineStyle(2, 0xffdca0, fade).strokeEllipse(x, y + 84, 62 + push * 180, 22 + push * 17);
        break;
      case "blood-cross":
        for (const side of [-1, 1]) {
          const offset = dir * (counter.rear ? -27 : 19);
          const reach = 69 + push * 89;
          g.lineStyle(shattered ? 7 : 4, side > 0 ? pal.light : pal.main, fade).lineBetween(x - reach + offset,
            y + side * (66 + push * 24), x + reach + offset, y - side * (71 + push * 25));
        }
        break;
      case "blood-collapse": {
        const r = 28 + 111 * (1 - push);
        g.fillStyle(0x110514, fade * 0.66).fillCircle(x, y, r);
        for (let i = 0; i < 5; i++) {
          const a = i / 5 * Math.PI * 2 - t * 4;
          g.lineStyle(3.3, i % 2 ? pal.light : pal.main, fade).beginPath().arc(x, y, r + 7, a, a + 0.92).strokePath();
        }
        break;
      }
    }
  };
  draw();
  fx.flashCore(x, y, shattered ? 1.02 : 0.60, 130);
  fx.sparks(x, y, pal.light, dir, shattered ? 13 : 7, 530, 65);
  scene.tweens.add({ targets: clock, t: 1, duration: shattered ? 460 : 310, onUpdate: draw, onComplete: () => g.destroy() });
}
