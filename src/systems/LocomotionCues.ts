import type Phaser from "phaser";
import type { LocomotionStyle } from "./heroLocomotion";
import type { Palette } from "./Fx";

type CueKind = "step" | "launch" | "land" | "pivot" | "dash";
type Cue = { x: number; y: number; dir: number; age: number; power: number };

const CUES: readonly CueKind[] = ["step", "launch", "land", "pivot", "dash"];
const LENGTH = { step: 0.12, launch: 0.23, land: 0.25, pivot: 0.25, dash: 0.18 } as const;
const WIDTH = { step: 27, launch: 59, land: 78, pivot: 84, dash: 97 } as const;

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
    for (const kind of CUES) {
      const cue = this.marks.get(kind);
      if (!cue) continue;
      const { x, y, dir, power, age } = cue;
      const t = age / LENGTH[kind];
      const spread = WIDTH[kind] * (0.46 + 0.72 * t) * (0.65 + 0.35 * power);
      const alpha = power * (1 - t) ** 1.7;
      const { main, light } = palette;

      if (style === "blade") {
        const tip = x + dir * spread * 0.5;
        g.fillStyle(main, alpha * 0.25).fillTriangle(x - dir * spread * 0.60, y, tip, y - 6 - 5 * t, x + dir * spread * 0.13, y + 4);
        g.lineStyle(1.45, light, alpha * 0.81).lineBetween(x - dir * spread * 0.47, y + 1, tip, y - 5 - 5 * t);
        g.lineStyle(1, main, alpha * 0.53).lineBetween(x - dir * spread * 0.48, y + 5, x + dir * spread * 0.13, y + 5);
      } else if (style === "furnace") {
        g.lineStyle(3.2, main, alpha * 0.53).strokeEllipse(x, y + 1, spread * 1.27, 8 + t * 15);
        g.lineStyle(1.6, light, alpha * 0.74).strokeEllipse(x, y - 3, spread * 0.83, 5 + t * 7);
        for (let i = 0; i < (kind === "step" ? 2 : 5); i++) {
          const sx = x - dir * spread * (0.10 + i * 0.14);
          const sy = y - (2 + i * 2.6) * (0.52 + t);
          g.lineStyle(1.8, i % 2 ? main : light, alpha * 0.72).lineBetween(sx, sy, sx - dir * (5 + i * 2) * t, sy - 3 - i);
        }
      } else {
        const cx = x - dir * spread * 0.15;
        g.fillStyle(main, alpha * 0.26).fillEllipse(cx, y + 1, spread * 1.25, 9 + t * 11);
        for (let i = 0; i < (kind === "step" ? 2 : 3); i++) {
          const lift = i * 4 + t * (5 + i * 5);
          const from = cx - dir * spread * (0.44 + i * 0.055);
          const to = cx + dir * spread * (0.55 - i * 0.14);
          g.fillStyle(i === 0 ? light : main, alpha * (0.67 - i * 0.12)).fillTriangle(from, y - lift, to, y - lift * 0.25, cx, y + 3 - lift);
        }
      }
    }
  }
}
