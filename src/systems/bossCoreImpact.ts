import { DEPTH } from "../config/constants";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import type { HeroElement } from "./Fx";

export type CoreShatterStyle = "plasma" | "fire" | "void" | "standard";
export type CoreImpactPoint = { x: number; y: number; dir: number };

const PROFILES = {
  plasma: { rate: 0.78, slow: 0.18, duration: 380, count: 10, accent: 0xc6f5ff },
  fire: { rate: 0.68, slow: 0.23, duration: 465, count: 12, accent: 0xffc17a },
  void: { rate: 0.73, slow: 0.20, duration: 440, count: 10, accent: 0xff9fb9 },
  standard: { rate: 0.82, slow: 0.16, duration: 360, count: 8, accent: 0xb7ffde },
} as const;

export function coreShatterStyle(element: HeroElement): CoreShatterStyle {
  return element === "plasma" || element === "fire" || element === "void" ? element : "standard";
}

export function playCoreShatter(scene: GameScene, hero: Hero, { x, y, dir }: CoreImpactPoint, style: CoreShatterStyle) {
  const profile = PROFILES[style];
  const { accent, count, duration } = profile;
  const pal = hero.activePal;
  const g = scene.add.graphics().setDepth(DEPTH.fx + 14).setName(`boss-core-shatter-${style}`);
  const clock = { progress: 0 };
  const fragments = Array.from({ length: count }, (_, i) => {
    const angle = i / count * Math.PI * 2 + (i % 2 ? 0.12 : -0.08);
    return { angle, cos: Math.cos(angle), sin: Math.sin(angle), size: 10 + i % 4 * 2 };
  });

  const draw = () => {
    const t = clock.progress;
    const release = style === "void" ? Math.max(0, (t - 0.16) / 0.84) : t;
    const fly = 1 - (1 - release) ** 2.4;
    const fade = (1 - t) ** 1.25;
    g.clear();

    if (style === "plasma") {
      const reach = 72 + fly * 108;
      g.lineStyle(14 * fade + 2, pal.main, fade * 0.43).lineBetween(x - reach, y + dir * 15, x + reach, y - dir * 15);
      g.lineStyle(4, accent, fade).lineBetween(x - reach, y + dir * 15, x + reach, y - dir * 15);
      g.lineStyle(2, accent, fade * 0.73).strokeEllipse(x, y, 62 + fly * 187, 45 + fly * 36);
    } else if (style === "fire") {
      const rise = 42 + fly * 97;
      g.fillStyle(pal.main, fade * 0.46).fillTriangle(x - 34 - fly * 18, y + 23, x + 34 + fly * 18, y + 23, x + dir * 18, y - rise);
      g.lineStyle(4, accent, fade).strokeEllipse(x, y + 43, 67 + fly * 162, 27 + fly * 31);
      g.lineStyle(2, pal.light, fade).lineBetween(x - dir * 14, y + 20, x + dir * 18, y - rise);
    } else if (style === "void") {
      const radius = t < 0.16 ? 50 - t / 0.16 * 29 : 21 + fly * 74;
      g.fillStyle(pal.dark, fade * 0.77).fillCircle(x, y, radius * 0.64);
      for (let i = 0; i < 3; i++) {
        const angle = i * Math.PI * 2 / 3 + t * 4.2 * dir;
        g.lineStyle(4, i === 1 ? pal.main : accent, fade).beginPath().arc(x, y, radius, angle, angle + 1.28).strokePath();
      }
    } else {
      g.lineStyle(3, accent, fade).strokeCircle(x, y, 26 + fly * 95);
    }

    fragments.forEach(({ angle, cos, sin, size }, i) => {
      const radius = 20 + fly * (49 + i % 4 * 10);
      const twist = style === "void" ? angle + t * dir * 1.25 : angle;
      const dx = style === "void" ? Math.cos(twist) * radius : cos * radius * (style === "plasma" ? 1.57 : 1);
      const dy = style === "fire" ? sin * radius * 0.53 - fly * (32 + i % 4 * 13) + t * t * 36 : Math.sin(twist) * radius;
      const px = x + dx;
      const py = y + dy;
      const scale = size * (0.8 + fade * 0.62);
      const ax = Math.cos(twist) * scale;
      const ay = Math.sin(twist) * scale;
      g.fillStyle(i % 3 === 0 ? accent : pal.main, fade * 0.84)
        .fillTriangle(px + ax, py + ay, px - ax * 0.7 - ay * 0.46, py - ay * 0.7 + ax * 0.46,
          px - ax * 0.47 + ay * 0.64, py - ay * 0.47 - ax * 0.64);
      g.lineStyle(1.8, pal.light, fade * 0.92).lineBetween(px - ax * 0.54, py - ay * 0.54, px + ax, py + ay);
    });
    if (t < 0.23) {
      const flash = 1 - t / 0.23;
      g.fillStyle(accent, flash * 0.88).fillCircle(x, y, 8 + flash * 7);
      g.lineStyle(2.4, 0xffffff, flash).beginPath()
        .moveTo(x - 19, y - 24).lineTo(x - 4, y - 4).lineTo(x + 8, y - 7).lineTo(x + 23, y + 20).strokePath();
    }
  };
  draw();
  scene.fx.flashCore(x, y, style === "fire" ? 1.4 : 1.13, 115);
  scene.fx.shockRing(x, y, style === "fire" ? 216 : 176, accent, duration - 38);
  scene.tweens.add({ targets: clock, progress: 1, duration, onUpdate: draw, onComplete: () => g.destroy() });
  return { rate: profile.rate, remaining: profile.slow };
}
