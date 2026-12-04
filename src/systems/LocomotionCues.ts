import type Phaser from "phaser";
import type { LocomotionStyle } from "./heroLocomotion";
import type { Palette } from "./Fx";

type CueKind = "step" | "launch" | "land" | "pivot" | "dash" | "brake";
type Cue = { x: number; y: number; dir: number; age: number; power: number };

const LENGTH = { step: 0.14, launch: 0.28, land: 0.30, pivot: 0.26, dash: 0.22, brake: 0.21 } as const;
const WIDTH = { step: 32, launch: 86, land: 116, pivot: 105, dash: 148, brake: 90 } as const;

function arc(g: Phaser.GameObjects.Graphics, x: number, y: number, dir: number, width: number, lift: number, roll: number) {
  g.beginPath().moveTo(x - dir * width, y);
  for (let i = 1; i <= 8; i++) {
    const t = i / 8;
    g.lineTo(x + dir * width * (2 * t - 1), y - lift * 4 * t * (1 - t) + roll * t);
  }
  g.strokePath();
}

export class LocomotionCues {
  private readonly marks = new Map<CueKind, Cue>();

  get pivot() { return this.marks.get("pivot"); }

  mark(kind: CueKind, x: number, y: number, dir: number, power: number) {
    this.marks.set(kind, { x, y, dir, age: 0, power });
  }

  update(dt: number) {
    for (const [kind, cue] of this.marks) {
      cue.age += dt;
      if (cue.age >= LENGTH[kind]) this.marks.delete(kind);
    }
  }

  clear() { this.marks.clear(); }

  draw(g: Phaser.GameObjects.Graphics, style: LocomotionStyle, palette: Palette) {
    for (const [kind, cue] of this.marks) {
      const { x, y, dir, power, age } = cue;
      const t = age / LENGTH[kind];
      const spread = WIDTH[kind] * (0.46 + 0.76 * t) * (0.65 + 0.35 * power);
      const alpha = power * (1 - t) ** 1.55;
      const { main, light } = palette;
      const step = kind === "step";
      const rising = kind === "launch";
      const dashing = kind === "dash";
      const planted = kind === "land" || kind === "brake";

      if (style === "blade") {
        const center = x - dir * spread * (dashing ? 0.44 : 0.18);
        const lift = dashing ? 28 : rising ? 33 : step || planted ? 5 : 18;
        const roll = rising ? 18 * t : dashing ? -14 : 0;
        g.lineStyle(step ? 3 : 9, main, alpha * 0.33);
        arc(g, center, y + 2, dir, spread * 0.61, lift, roll);
        g.lineStyle(step ? 1.15 : 2.5, light, alpha * 0.94);
        arc(g, center, y, dir, spread * 0.61, lift, roll);
        if (!step) {
          g.lineStyle(1.3, main, alpha * 0.75);
          arc(g, center + dir * 9, y + 6, dir, spread * 0.48, lift * 0.67, roll);
          const tip = center + dir * spread * 0.43;
          g.fillStyle(light, alpha * 0.87).fillTriangle(tip - 8, y - lift + roll * 0.6, tip + 8, y - lift + roll * 0.6, tip, y - lift - 9 + roll * 0.6);
        }
      } else if (style === "furnace") {
        const plume = (rising ? 48 : dashing ? 35 : 19) * (0.5 + t * 1.4);
        const jet = dashing ? spread * 0.95 : spread * (rising || planted ? 0.35 : 0.52);
        g.lineStyle(step ? 1.65 : 4.4, main, alpha * 0.66).strokeEllipse(x, y + 2, spread * 1.32, 6 + t * 19);
        g.lineStyle(1.5, light, alpha * 0.78).strokeEllipse(x, y, spread * 0.88, 5 + t * 10);
        const sparkCount = step ? 2 : 5;
        for (let i = 0; i < sparkCount; i++) {
          const bank = rising || planted ? i / (sparkCount - 1) - 0.5 : -0.17 - i * 0.16;
          const sx = x + dir * jet * bank;
          const rise = (0.49 + (i % 3) * 0.25) * plume;
          const sy = y + (rising ? rise : -rise) * t;
          const length = (step ? 6 : 17) * (1 - t) * (0.8 + i * 0.09);
          g.fillStyle(main, alpha * 0.44).fillTriangle(sx + dir * 5, sy + 2, sx - dir * 3, sy - 3, sx - dir * length, sy + (rising ? 3 : -5));
          g.lineStyle(step ? 1.3 : 2.25, light, alpha * 0.91).lineBetween(sx, sy, sx - dir * length * 0.7, sy + (rising ? 3 : -4));
        }
      } else {
        const center = x - dir * spread * (dashing ? 0.58 : 0.24);
        const crest = rising ? 39 : dashing ? 42 : planted || step ? 9 : 29;
        g.fillStyle(main, alpha * 0.27).fillEllipse(center, y + 1, spread * 1.48, 8 + t * 13);
        const plumes = step ? 2 : 4;
        for (let i = 0; i < plumes; i++) {
          const lift = crest * (i + 1) / plumes * (0.63 + t * 0.60);
          const root = center + dir * spread * (0.55 - i * 0.16);
          const tip = center - dir * spread * (0.50 + i * 0.06);
          g.fillStyle(main, alpha * (0.67 - i * 0.085)).fillTriangle(tip, y - lift, root, y - lift * 0.15, center, y + 4 - lift * 0.42);
          g.lineStyle(step ? 1.4 : 2.4, i < 2 ? light : main, alpha * (0.91 - i * 0.14)).lineBetween(tip, y - lift, root, y - lift * 0.15);
        }
        if (kind === "pivot" || kind === "land") {
          g.lineStyle(2, main, alpha * 0.78);
          arc(g, center, y + 5, dir, spread * 0.7, crest * 0.73, 4);
        }
      }
    }
  }
}
