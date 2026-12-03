import type Phaser from "phaser";
import { GROUND_Y } from "../config/constants";
import type { HeroElement } from "./Fx";
import type { SpellRequest } from "./SpellFx";

export type UltimateSkin = "moonsteel" | "tideforge" | "bloodmoon";

const ULTIMATE_SKIN_BY_ELEMENT: Partial<Record<HeroElement, UltimateSkin>> = {
  plasma: "moonsteel",
  fire: "tideforge",
  void: "bloodmoon",
};

export const skinUltimateFor = (element: HeroElement, skinId: string | undefined): UltimateSkin | undefined => {
  const expected = ULTIMATE_SKIN_BY_ELEMENT[element];
  return expected === skinId ? expected : undefined;
};

type Graphics = Phaser.GameObjects.Graphics;
type Arc = (
  brush: Graphics, x: number, y: number, rx: number, ry: number,
  start: number, end: number, width: number, color: number, opacity: number, noise?: number,
) => void;

const TAU = Math.PI * 2;
const SILVER = 0xe3efff;
const COBALT = 0x668aff;
const DEEP_BLUE = 0x1a2857;
const JADE = 0x21f8ce;
const MINT = 0xbbfff2;
const BRASS = 0xeca759;
const FURNACE = 0x13313a;
const BLOOD = 0xda294f;
const VERMILION = 0xff817b;
const ECLIPSE = 0x100713;

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const out = (value: number) => 1 - (1 - clamp(value)) ** 3;
const envelope = (t: number) => clamp(t * 11) * (1 - t) ** 0.66;

export class SkinUltimateFx {
  constructor(private behind: Graphics, private edge: Graphics, private arc: Arc) {}

  draw(skin: UltimateSkin, e: SpellRequest, t: number, radius: number, dir: number, detailed: boolean) {
    switch (skin) {
      case "moonsteel":
        this.moonsteel(e, t, radius, dir, detailed);
        break;
      case "tideforge":
        this.tideforge(e, t, radius, detailed);
        break;
      case "bloodmoon":
        this.bloodmoon(e, t, radius, dir, detailed);
        break;
    }
  }

  private moonsteel(e: SpellRequest, t: number, r: number, dir: number, detailed: boolean) {
    const { x, y, phase } = e;
    const a = envelope(t);
    const count = detailed ? 7 : 5;

    if (phase === "gather") {
      const charge = out(t * 1.4);
      const orbit = r * (0.54 + charge * 0.43);
      const cy = y - r * 0.23;
      this.lunarCrescent(x, cy, orbit * 0.68, dir, a * 0.74);
      this.arc(this.edge, x, y + r * 0.19, orbit, orbit * 0.41, t * 2.4, t * 2.4 + TAU - 0.45, 3.7, COBALT, a * 0.68);
      for (let i = 0; i < count; i += 1) {
        const p = i / count * TAU + dir * (t * 4.2 + 0.23);
        const px = x + Math.cos(p) * orbit;
        const py = cy + Math.sin(p) * orbit * 0.52;
        this.sword(px, py, p + dir * 0.45, r * (0.29 + (i % 3) * 0.045), a * (0.64 + Math.sin(p) * 0.22));
      }
      return;
    }

    const finale = phase === "finale";
    const end = e.endX ?? x + dir * r * 2.8;
    const span = end - x;
    const aperture = r * out(t * 4);
    const centerX = x + span * (finale ? 0.35 : 0.11);
    this.lunarCrescent(centerX, y - r * (finale ? 0.77 : 0.48), aperture * (finale ? 0.82 : 0.6), dir, a);
    const start = dir > 0 ? -2.25 : -0.89;
    const sweep = start + dir * t * (finale ? 0.95 : 1.43);
    this.arc(this.edge, centerX, y - 6, aperture * 1.52, aperture * 0.91, sweep, sweep + 2.8, 11, COBALT, a * 0.67, 1);
    this.arc(this.edge, centerX, y - 8, aperture * 1.53, aperture * 0.93, sweep + 0.16, sweep + 2.64, finale ? 5.9 : 3.5, SILVER, a * 0.86);

    for (let i = 0; i < count; i += 1) {
      const stagger = (t - i * 0.048) / (finale ? 0.53 : 0.58);
      if (stagger <= 0) continue;
      const travel = out(stagger);
      const lane = (i / (count - 1) - 0.5) * 2;
      const pointX = finale ? centerX + lane * r * 1.47 : x + span * travel * (0.68 + i * 0.043);
      const pointY = finale ? y - (1 - travel) * r * 1.63 - Math.abs(lane) * r * 0.23 : y + lane * r * 0.32 - Math.sin(Math.PI * travel) * r * 0.74;
      const lean = finale ? Math.PI * 0.5 + lane * 0.42 : dir > 0 ? lane * 0.35 : Math.PI - lane * 0.35;
      const opacity = a * (1 - clamp(stagger - 0.66) * 0.5);
      const trail = r * (0.26 + Math.sin(travel * Math.PI) * 0.54);
      this.wake(pointX, pointY, lean, trail, 3.8, COBALT, opacity * 0.59);
      this.sword(pointX, pointY, lean, r * (finale ? 0.49 : 0.37), opacity);
    }
  }

  private lunarCrescent(x: number, y: number, r: number, dir: number, alpha: number) {
    if (r < 2) return;
    this.behind.fillStyle(COBALT, alpha * 0.28).fillCircle(x, y, r * 1.07);
    this.behind.fillStyle(SILVER, alpha * 0.75).fillCircle(x, y, r);
    this.behind.fillStyle(DEEP_BLUE, alpha * 0.94).fillCircle(x + dir * r * 0.29, y - r * 0.12, r * 0.92);
    const angle = dir > 0 ? 2.25 : -0.89;
    this.arc(this.edge, x, y, r * 0.97, r * 0.97, angle, angle + Math.PI * 1.1, 2.5, SILVER, alpha * 0.88);
  }

  private sword(x: number, y: number, angle: number, length: number, alpha: number) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const w = length * 0.108;
    const hiltX = x - c * length * 0.34;
    const hiltY = y - s * length * 0.34;
    const tipX = x + c * length * 0.64;
    const tipY = y + s * length * 0.64;
    this.behind.fillStyle(DEEP_BLUE, alpha * 0.82).fillTriangle(hiltX - s * w * 1.2, hiltY + c * w * 1.2, hiltX + s * w * 1.2, hiltY - c * w * 1.2, tipX, tipY);
    this.edge.fillStyle(COBALT, alpha * 0.77).fillTriangle(hiltX + s * w, hiltY - c * w, hiltX, hiltY, tipX, tipY);
    this.edge.fillStyle(SILVER, alpha * 0.88).fillTriangle(hiltX - s * w, hiltY + c * w, hiltX, hiltY, tipX, tipY);
    this.edge.lineStyle(2.7, SILVER, alpha * 0.89).lineBetween(hiltX - s * w * 1.63, hiltY + c * w * 1.63, hiltX + s * w * 1.63, hiltY - c * w * 1.63);
    this.edge.lineStyle(2.3, COBALT, alpha * 0.81).lineBetween(hiltX, hiltY, hiltX - c * length * 0.21, hiltY - s * length * 0.21);
  }

  private tideforge(e: SpellRequest, t: number, r: number, detailed: boolean) {
    const { x, y, phase } = e;
    const a = envelope(t);
    if (e.follow) {
      this.furnaceMeteor(e, t, r, detailed);
      return;
    }

    if (phase === "gather" || phase === "release") {
      const target = y > GROUND_Y - 46;
      const inflate = out(t * (target ? 1.4 : 2));
      const width = r * (0.37 + 0.54 * inflate);
      const baseY = target ? y : Math.min(GROUND_Y - 17, y + width * 0.64);
      this.pressureSeal(x, baseY, width, t, a * 0.91, detailed);
      for (let i = 0; i < (detailed ? 5 : 3); i += 1) {
        const offset = (i - (detailed ? 2 : 1)) * width * 0.26;
        const jetY = baseY - (target ? 1 : 1.6) * (16 + t * width);
        const spread = offset * (0.42 + t);
        this.behind.fillStyle(FURNACE, a * 0.43).fillEllipse(x + spread, jetY, width * 0.27, width * 0.64, 14);
        this.edge.fillStyle(i % 2 ? BRASS : JADE, a * 0.55).fillTriangle(x + offset - 4, baseY, x + offset + 4, baseY, x + spread, jetY - width * 0.23);
      }
      return;
    }
    const finale = phase === "finale";
    const spread = r * (0.27 + out(t * 2.8) * (finale ? 1.09 : 0.82));
    this.pressureSeal(x, GROUND_Y - 7, spread, -t * 1.8, a, detailed);
    const plumes = detailed ? 7 : 5;
    for (let i = 0; i < plumes; i += 1) {
      const lane = (i / (plumes - 1) - 0.5) * 2;
      const base = x + lane * spread * 0.67;
      const nozzle = (1 - Math.abs(lane) * 0.48) * r;
      const lift = (0.31 + out(t * 4) * 1.3) * nozzle;
      const py = y - lift;
      const px = x + lane * spread * (0.51 + t * 0.47);
      const width = nozzle * (0.13 + t * 0.21);
      this.behind.fillStyle(FURNACE, a * 0.68).fillEllipse(px, py, width * 2.6, width * 3, 15);
      this.edge.fillStyle(JADE, a * 0.43).fillTriangle(base - width, y + 8, base + width, y + 8, px, py);
      this.edge.fillStyle(MINT, a * 0.76).fillTriangle(base - width * 0.26, y + 6, base + width * 0.18, y + 6, px, py + lift * 0.13);
      this.arc(this.edge, px, py + width * 0.58, width * 1.15, width * 0.62, i * 0.81 + t * 0.8, i * 0.81 + t * 0.8 + 2.85, 3.2, BRASS, a * 0.67, 0.75);
    }
  }

  private furnaceMeteor(e: SpellRequest, t: number, r: number, detailed: boolean) {
    if (!e.follow || e.endX === undefined || e.endY === undefined) return;
    const { x, y } = e;
    const angle = Math.atan2(e.endY - y, e.endX - x);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const size = r * (0.21 + 0.16 * out(t));
    const a = clamp(t * 5) * clamp((1 - t) * 24);
    const length = r * (0.85 + t * 0.68);
    this.behind.fillStyle(FURNACE, a * 0.72).fillCircle(x - c * 5, y - s * 5, size * 1.26);
    this.behind.fillStyle(0x725437, a * 0.86).fillTriangle(x - s * size, y + c * size, x + c * size, y + s * size, x - c * size, y - s * size);
    this.wake(x, y, angle, length * 1.4, size * 0.91, BRASS, a * 0.51);
    this.wake(x + c * size * 0.12, y + s * size * 0.12, angle, length, size * 0.64, JADE, a * 0.74);
    this.wake(x + c * size * 0.23, y + s * size * 0.23, angle, length * 0.66, size * 0.29, MINT, a * 0.78);
    this.arc(this.edge, x, y, size, size, angle - 1.24, angle + 1.19, 4.7, MINT, a * 0.92, 1.2);
    for (let i = 1; i <= (detailed ? 4 : 2); i += 1) {
      const distance = i * length * 0.21;
      const px = x - c * distance;
      const py = y - s * distance;
      const eta = i * 0.3 + t * 6;
      this.arc(this.edge, px, py, size * (0.62 + i * 0.13), size * 0.49, eta, eta + 4.24, 2.1, BRASS, a * (0.79 - i * 0.1), 0.55);
    }
  }

  private pressureSeal(x: number, y: number, r: number, t: number, alpha: number, detailed: boolean) {
    const count = detailed ? 8 : 5;
    const step = TAU / count;
    this.behind.fillStyle(FURNACE, alpha * 0.48).fillEllipse(x, y, r * 2.1, r * 0.46, 17);
    this.edge.lineStyle(1.7, JADE, alpha * 0.68).strokeEllipse(x, y, r * 1.72, r * 0.34, 20);
    for (let i = 0; i < count; i += 1) {
      const angle = i * step + t * 2.25;
      this.arc(this.edge, x, y, r, r * 0.23, angle, angle + step * 0.66, 4.8, BRASS, alpha * 0.86);
      const px = x + Math.cos(angle) * r;
      const py = y + Math.sin(angle) * r * 0.23;
      this.edge.lineStyle(2, MINT, alpha * 0.76).lineBetween(px, py - 4, px + Math.cos(angle) * 7, py - 4 + Math.sin(angle) * 4);
    }
  }

  private bloodmoon(e: SpellRequest, t: number, r: number, dir: number, detailed: boolean) {
    const { x, y, phase } = e;
    const a = envelope(t);
    if (phase === "impact" && e.endX !== undefined) {
      const dx = e.endX - x;
      const fy = e.endY ?? y;
      const jitter = [0, -0.22, 0.11, -0.18, 0.15, -0.06, 0];
      const layers = detailed ? 3 : 2;
      for (let layer = 0; layer < layers; layer += 1) {
        const width = (layer === 0 ? 10 : layer === 1 ? 4 : 1.5) * (1 - t * 0.65);
        const shade = layer === 0 ? 0x741437 : layer === 1 ? BLOOD : VERMILION;
        this.edge.lineStyle(width, shade, a * (0.58 + layer * 0.16));
        this.edge.beginPath();
        this.edge.moveTo(x, y);
        for (let i = 1; i < jitter.length; i += 1) {
          const p = i / (jitter.length - 1);
          const offset = Math.sin(p * Math.PI) * (layer - 1) * r * 0.08;
          this.edge.lineTo(x + dx * p, y + (fy - y) * p + (jitter[i] * r * (1 - t * 0.44) + offset) * dir);
        }
        this.edge.strokePath();
      }
      this.eclipseDisk(x + dx * 0.45, y - r * 0.28, r * 0.42 * out(t * 4), dir, a * 0.73, t);
      return;
    }

    const finale = phase === "finale";
    const gather = phase === "gather";
    const radius = r * (gather ? 0.45 + out(t) * 0.27 : (finale ? 0.55 : 0.64) * out(t * 3.9));
    const cy = y - (gather ? r * 0.63 : finale ? r * 0.28 : 0);
    this.eclipseDisk(x, cy, radius, dir, a, t);
    const count = detailed ? 4 : 3;
    for (let i = 0; i < count; i += 1) {
      const width = radius * (1.13 + i * 0.22 + (finale ? t * 0.12 : 0));
      const rise = gather ? 0.39 : finale ? 0.63 : 0.36;
      const turn = i * 1.5 + t * 4.45 * dir * (i % 2 ? -1 : 1);
      this.arc(this.edge, x, cy, width, width * rise, turn, turn + Math.PI * (finale ? 1.73 : 1.32), 3.2 - i * 0.37, i === 0 ? VERMILION : BLOOD, a * (0.74 - i * 0.125), 1.2);
    }
    if (finale) {
      for (let i = 0; i < (detailed ? 5 : 3); i += 1) {
        const at = i * TAU / (detailed ? 5 : 3) + t * dir * 1.27;
        const px = x + Math.cos(at) * r * (0.68 + t);
        const py = cy + Math.sin(at) * r * (0.31 + t * 0.48);
        this.wake(px, py, at - 0.27, r * 0.7, 4.3 * (1 - t), BLOOD, a * 0.72);
      }
    }
  }

  private eclipseDisk(x: number, y: number, r: number, dir: number, alpha: number, t: number) {
    if (r < 2) return;
    this.behind.fillStyle(0x391125, alpha * 0.82).fillCircle(x, y, r * 1.1);
    this.behind.fillStyle(0x9c263e, alpha * 0.83).fillCircle(x, y, r);
    this.behind.fillStyle(ECLIPSE, alpha * 0.98).fillCircle(x + dir * r * (0.12 + t * 0.09), y - r * 0.04, r * 0.94);
    const turn = dir > 0 ? 1.3 : -1.82;
    this.arc(this.edge, x, y, r * 1.015, r * 1.015, turn, turn + Math.PI * 1.18, r * 0.027 + 2.1, BLOOD, alpha * 0.91, 1.4);
    this.arc(this.edge, x, y, r, r, turn + 0.15, turn + Math.PI * 0.94, 2.1, VERMILION, alpha * 0.79);
  }

  private wake(x: number, y: number, angle: number, length: number, w: number, color: number, alpha: number) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    this.edge.fillStyle(color, alpha).fillTriangle(x - s * w, y + c * w, x + s * w, y - c * w, x - c * length, y - s * length);
  }
}
