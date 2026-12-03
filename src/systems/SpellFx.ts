import Phaser from "phaser";
import { DEPTH, GROUND_Y } from "../config/constants";
import type { SkillDef } from "../config/heroes";
import type { HeroElement, Palette } from "./Fx";
import { loadSettings } from "./settings";
import { skinUltimateFor, SkinUltimateFx } from "./SkinUltimateFx";

type Phase = "gather" | "release" | "impact" | "finale";
type SkillKind = SkillDef["kind"];
type Form = "rail" | "crescent" | "plume" | "arc" | "cyclone" | "spire" | "crystal" | "rift";

export type SpellRequest = {
  phase: Phase;
  element: HeroElement;
  kind?: SkillKind;
  palette: Palette;
  x: number;
  y: number;
  facing?: number;
  endX?: number;
  endY?: number;
  radius?: number;
  duration?: number;
  ultimate?: boolean;
  skinId?: string;
  follow?: { x: number; y: number };
};

type Spell = SpellRequest & { duration: number; elapsed: number; seed: number; priority: number };
type Graphics = Phaser.GameObjects.Graphics;

const TWO_PI = Math.PI * 2;
const FORM: Record<HeroElement, Form> = {
  plasma: "rail",
  fire: "plume",
  volt: "arc",
  wind: "cyclone",
  earth: "spire",
  cryo: "crystal",
  void: "rift",
};
const SKILL_FORM: Partial<Record<SkillKind, Form>> = {
  rising: "crescent",
  charge: "plume",
  boomerang: "crescent",
  phantom_cuts: "crescent",
};
const SIDES: Record<HeroElement, number> = { plasma: 4, fire: 5, volt: 3, wind: 5, earth: 4, cryo: 6, void: 3 };
const GATHER_SHAPE: Record<HeroElement, { oval: number; spin: number; edge: number }> = {
  plasma: { oval: 0.43, spin: 0.75, edge: 1.1 },
  fire: { oval: 1.12, spin: 1.22, edge: 3.1 },
  volt: { oval: 0.7, spin: 1.26, edge: 1.6 },
  wind: { oval: 0.47, spin: 1.35, edge: 0.9 },
  earth: { oval: 0.65, spin: 0.5, edge: 1.2 },
  cryo: { oval: 0.93, spin: 0.64, edge: 0.6 },
  void: { oval: 0.57, spin: -1.18, edge: 3.5 },
};
const PHASE_DURATION: Record<Phase, number> = { gather: 148, release: 380, impact: 460, finale: 890 };
const PRIORITY: Record<Phase, number> = { gather: 1, release: 2, impact: 1, finale: 4 };

const unitNoise = (seed: number, i: number) => {
  const n = Math.sin(seed * 36.262 + i * 17.733) * 15839.341;
  return n - Math.floor(n);
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const fastOut = (t: number) => 1 - (1 - t) ** 3;
const windowAlpha = (t: number, born = 0.12) => Math.min(1, t / born) * (1 - t) ** 0.75;

export class SpellFx {
  private behind: Graphics;
  private edge: Graphics;
  private skinUltimates: SkinUltimateFx;
  private events: Spell[] = [];
  private nextId = 0;
  private drawClock = 0;
  private cleared = true;
  private detailed = true;

  constructor(private scene: Phaser.Scene) {
    this.updateDetail();
    this.behind = scene.add.graphics().setDepth(DEPTH.shadow + 4);
    this.edge = scene.add.graphics().setDepth(DEPTH.fx + 9).setBlendMode(Phaser.BlendModes.ADD);
    this.skinUltimates = new SkinUltimateFx(this.behind, this.edge, this.ribbon.bind(this));
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.step, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.step, this);
      this.events.length = 0;
    });
  }

  spawn(request: SpellRequest) {
    const duration = request.duration ?? (request.ultimate && request.phase === "gather" ? 590 : PHASE_DURATION[request.phase]);
    const priority = PRIORITY[request.phase] + (request.ultimate ? 2 : 0);
    const cap = this.detailed ? 14 : 9;
    if (this.events.length >= cap) {
      let candidate = -1;
      for (let i = 0; i < this.events.length; i += 1) {
        const prev = this.events[i];
        if (prev.priority > priority) continue;
        if (candidate < 0 || prev.priority < this.events[candidate].priority) candidate = i;
      }
      if (candidate < 0) return;
      this.events.splice(candidate, 1);
    }
    this.events.push({ ...request, duration, priority, elapsed: 0, seed: this.nextId++ });
  }

  private updateDetail() {
    const pacer = (this.scene as Phaser.Scene & { framePacer?: { particleBudgetScale: number } }).framePacer;
    this.detailed = loadSettings().graphicsQuality === "high" && this.scene.scale.displaySize.width >= 720
      && (pacer?.particleBudgetScale ?? 1) >= 0.9 && this.scene.game.renderer.type === Phaser.WEBGL;
  }

  private step(_time: number, delta: number) {
    let alive = 0;
    for (const event of this.events) {
      event.elapsed += delta;
      if (event.elapsed < event.duration) this.events[alive++] = event;
    }
    this.events.length = alive;
    if (alive === 0 && this.cleared) return;
    this.updateDetail();
    this.drawClock += delta;
    if (this.drawClock < (this.detailed ? 14 : 25) && !this.cleared && alive > 0) return;
    this.drawClock = 0;
    this.behind.clear();
    this.edge.clear();
    this.cleared = alive === 0;

    const view = this.scene.cameras.main.worldView;
    for (const event of this.events) {
      if (event.follow) {
        event.x = event.follow.x;
        event.y = event.follow.y;
      }
      const right = Math.max(event.x, event.endX ?? event.x);
      const left = Math.min(event.x, event.endX ?? event.x);
      const range = (event.radius ?? 110) * 2 + 220;
      if (right < view.left - range || left > view.right + range) continue;
      this.draw(event, event.elapsed / event.duration);
    }
  }

  private draw(event: Spell, t: number) {
    const { x, y, palette: pal, element, phase } = event;
    const dir = event.facing === -1 ? -1 : 1;
    const radius = event.radius ?? (phase === "finale" ? 198 : event.ultimate ? 143 : 88);
    const skin = event.ultimate ? skinUltimateFor(element, event.skinId) : undefined;
    if (skin) {
      this.skinUltimates.draw(skin, event, t, radius, dir, this.detailed);
      return;
    }
    if (phase === "gather") {
      this.gather(event, t, radius, dir);
      return;
    }

    const form = (event.kind && SKILL_FORM[event.kind]) ?? FORM[element];
    const fade = windowAlpha(t, phase === "finale" ? 0.068 : 0.09);
    const size = radius * lerp(0.42, 1, fastOut(Math.min(t * 3.2, 1)));
    const ground = phase === "finale" || form === "spire" || event.kind === "field" || event.kind === "eruption_wave";
    if (ground) {
      const floor = form === "spire" || event.kind === "eruption_wave" ? y : GROUND_Y - 6;
      this.floorRing(x, floor, radius, t, pal, fade);
    }

    switch (form) {
      case "rail":
        this.rail(event, t, size, fade, dir);
        break;
      case "crescent":
        this.crescent(event, t, size, fade, dir);
        break;
      case "plume":
        this.plume(event, t, size, fade, dir);
        break;
      case "arc":
        this.electric(event, t, size, fade, dir);
        break;
      case "cyclone":
        this.cyclone(event, t, size, fade, dir);
        break;
      case "spire":
        this.spire(event, t, size, fade, dir);
        break;
      case "crystal":
        this.crystal(event, t, size, fade, dir);
        break;
      case "rift":
        this.rift(event, t, size, fade, dir);
        break;
    }
    this.motes(event, t, radius, dir);
    if (t > 0.4) this.afterglow(event, t, radius, dir);
  }

  private gather(e: Spell, t: number, radius: number, dir: number) {
    const { x, y, palette: p, element } = e;
    const shape = GATHER_SHAPE[element];
    const r = radius * lerp(1.05, 0.22, fastOut(t));
    const fade = Math.min(1, t * 7) * (1 - t ** 7);
    const count = SIDES[element] + (e.ultimate ? 2 : 0);
    const spin = t * (e.ultimate ? 3.3 : 1.8) * dir * shape.spin;
    this.ribbon(this.behind, x, y, r, r * shape.oval, spin - 0.42, spin + Math.PI * 1.68, 12, p.dark, 0.7 * fade, shape.edge);
    this.ribbon(this.edge, x, y, r, r * shape.oval, spin, spin + Math.PI * 1.27, 2.5, p.main, 0.74 * fade, shape.edge);
    for (let i = 0; i < count; i += 1) {
      const angle = i / count * TWO_PI + spin;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const offset = (12 + i % 3 * 6) * (1 - t * 0.62);
      const px = x + c * r;
      const py = y + s * r * shape.oval;
      const flare = (e.ultimate ? 8 : 4.5) * fade;
      this.edge.fillStyle(i % 2 ? p.main : p.light, fade * 0.86);
      this.edge.fillTriangle(px + c * offset, py + s * offset, px - s * flare, py + c * flare, px + s * flare, py - c * flare);
      if (element === "cryo" || element === "earth") {
        const next = angle + TWO_PI / count;
        this.edge.lineStyle(1.3, p.light, fade * 0.58).lineBetween(px, py, x + Math.cos(next) * r, y + Math.sin(next) * r * shape.oval);
      }
    }
    if (element === "volt") this.bolt(e, x - r, y, x, y - r * 0.55, r * 0.42, fade * 0.52, Math.floor(t * 8));
    if (element === "void") this.behind.fillStyle(0x090713, fade * 0.55).fillEllipse(x, y, r * 1.48, r * 0.85, 17);
    if (e.ultimate) {
      this.ribbon(this.edge, x, y, r * 0.66, r * 1.2, -spin * 1.25, -spin * 1.25 + Math.PI * 1.55, 3, p.light, fade * 0.65);
      this.floorRing(x, y + radius * 0.68, radius * 0.84, t * 0.52, p, fade * 0.64);
    }
    this.edge.fillStyle(p.light, Math.max(0, t - 0.31) * 0.9).fillCircle(x, y, 3 + t * (e.ultimate ? 8 : 4));
  }

  private rail(e: Spell, t: number, r: number, alpha: number, dir: number) {
    const { x, y, palette: p } = e;
    const end = e.endX ?? (x + dir * r * (e.phase === "finale" ? 2.35 : 1.3));
    const endY = e.endY ?? y;
    const span = end - x;
    const vertical = endY - y;
    const len = Math.hypot(span, vertical) || 1;
    const nx = -vertical / len;
    const ny = span / len;
    const pulse = (1 - t ** 1.2) * (e.ultimate ? 2 : 1);
    const reveal = Math.min(1, t * 11 + 0.18);
    const ex = x + span * reveal;
    const ey = y + vertical * reveal;
    this.beam(x, y, ex, ey, nx, ny, (r * 0.09 + 4) * pulse, p.dark, alpha * 0.38);
    this.beam(x, y, ex, ey, nx, ny, (r * 0.042 + 3) * pulse, p.main, alpha * 0.85);
    this.beam(x, y, ex, ey, nx, ny, (r * 0.013 + 1.4) * pulse, p.light, alpha * 0.96);
    for (let i = 0; i < (e.ultimate ? 5 : 3); i += 1) {
      const at = (i + 1) / (e.ultimate ? 6 : 4) * reveal;
      const px = x + span * at;
      const py = y + vertical * at;
      const sweep = (1 - at) * 1.2 + t * 2;
      this.ribbon(this.edge, px, py, r * 0.16 * (0.7 + t), r * 0.65 * (0.38 + t), sweep - 1.2, sweep + 2.9, 2.6, p.light, alpha * (0.68 - i * 0.08));
    }
  }

  private crescent(e: Spell, t: number, r: number, alpha: number, dir: number) {
    const { x, y, palette: p } = e;
    const turn = (dir === 1 ? 0 : Math.PI) + (e.kind === "rising" ? -dir * 0.9 : dir * 0.22);
    const sweep = turn + dir * lerp(-1.75, 0.24, fastOut(t));
    const end = sweep + dir * Math.min(2.9, 0.9 + t * 7.8);
    this.ribbon(this.behind, x, y, r * 1.08, r * 0.88, sweep, end, 23, p.dark, alpha * 0.53, 1.9);
    this.ribbon(this.edge, x, y, r * 1.06, r * 0.83, sweep, end, r * 0.14, p.main, alpha * 0.78, 1.5);
    this.ribbon(this.edge, x, y - 3, r * 1.095, r * 0.84, sweep + 0.12 * dir, end, r * 0.055, p.light, alpha * 0.86);
    if (e.ultimate || this.detailed) {
      this.ribbon(this.edge, x - dir * 12, y + 14, r * 1.25, r * 0.98, sweep + dir * 0.17, end - dir * 0.25, 3.5, p.main, alpha * 0.53, 2);
    }
    if (e.endX !== undefined && e.ultimate) {
      const length = Math.abs(e.endX - x);
      this.beam(x - dir * length * 0.72, y + r * 0.18, e.endX, e.endY ?? y, 0, 1, 4.5 * (1 - t), p.light, alpha * 0.64);
    }
  }

  private plume(e: Spell, t: number, r: number, alpha: number, dir: number) {
    const { x, y, palette: p } = e;
    const low = (e.phase === "release" && e.kind === "charge") || e.kind === "projectile";
    const count = e.ultimate ? 5 : 3;
    const height = low ? 0.56 : 1.19;
    for (let i = 0; i < count; i += 1) {
      const ratio = 1 - i / count * 0.64;
      const drift = (i % 2 ? -1 : 1) * (4 + t * 21);
      const px = x + dir * (low ? t * 38 : drift);
      const py = y - r * (0.31 + t * 0.39) * ratio;
      const sweep = -2.62 + i * 0.28 + dir * Math.sin(t * 7 + i) * 0.29;
      this.ribbon(this.edge, px, py, r * ratio * (low ? 1.02 : 0.7), r * ratio * height, sweep, sweep + 2.71, r * (0.18 - i * 0.019) * (1 - t * 0.62), i === count - 1 ? p.light : p.main, alpha * (0.55 + i * 0.08), 4.2);
    }
    const spread = r * (0.37 + t * 0.49);
    this.behind.fillStyle(p.dark, alpha * 0.24).fillEllipse(x + dir * t * 20, y - t * r * 0.84, spread * 2, spread * 1.33);
  }

  private electric(e: Spell, t: number, r: number, alpha: number, dir: number) {
    const { x, y, palette: p } = e;
    const ticks = Math.floor(t * (e.phase === "finale" ? 15 : 8));
    if (e.endX !== undefined) {
      this.bolt(e, x, y, e.endX, e.endY ?? y, r * 0.24, alpha, ticks);
      return;
    }
    if (e.kind === "field") {
      this.ribbon(this.edge, x, y + 10, r, r * 0.86, Math.PI, TWO_PI, 3, p.light, alpha * 0.9, 1);
      this.bolt(e, x - r * 0.86, y - r * 0.28, x + r * 0.89, y - r * 0.28, r * 0.19, alpha * 0.86, ticks);
    } else {
      const height = e.ultimate ? r * 2.2 : r * 0.9;
      this.bolt(e, x - dir * r * 0.39, y - height, x, y, r * 0.16, alpha, ticks);
      this.bolt(e, x, y - r * 0.23, x + dir * r * 0.85, y + r * 0.12, r * 0.12, alpha * 0.68, ticks + 11);
    }
  }

  private cyclone(e: Spell, t: number, r: number, alpha: number, dir: number) {
    const { x, y, palette: p } = e;
    const count = e.ultimate || this.detailed ? 4 : 3;
    for (let i = 0; i < count; i += 1) {
      const q = i / count;
      const width = r * (0.52 + q * 0.79);
      const py = y + r * (0.16 - q * (e.kind === "moving_cyclone" ? 1.4 : 0.76));
      const turn = (q * 2.2 + t * 7.6) * dir;
      const end = turn + dir * (2.5 + q * 0.8);
      this.ribbon(this.behind, x, py, width, width * 0.22, turn + 2.2, end + 2.2, 6, p.dark, alpha * 0.55, 1);
      this.ribbon(this.edge, x, py, width, width * 0.22, turn, end, 4.4 * (1 - q * 0.54), i % 2 ? p.light : p.main, alpha * 0.84, 1.5);
    }
  }

  private spire(e: Spell, t: number, r: number, alpha: number, dir: number) {
    const { x, y, palette: p } = e;
    const count = e.kind === "aegis_wall" ? 5 : e.ultimate ? 7 : 4;
    for (let i = 0; i < count; i += 1) {
      const offset = (i / Math.max(1, count - 1) - 0.5) * r * 1.49;
      const h = (0.51 + (1 - Math.abs(offset / r)) * 0.7 + unitNoise(e.seed, i) * 0.4) * r * (1 - t * 0.54);
      const px = x + offset;
      const w = r * (0.052 + unitNoise(e.seed, i + 11) * 0.052);
      const apexX = px + offset * 0.22 + dir * 7;
      const apexY = y - h;
      this.behind.fillStyle(p.dark, alpha * 0.79).fillTriangle(px - w, y + 4, apexX, apexY, px + w * 1.44, y + 4);
      this.behind.fillStyle(p.main, alpha * 0.62).fillTriangle(px - w, y + 4, apexX, apexY, px + w * 0.16, y);
      this.edge.lineStyle(2.5, p.light, alpha * 0.88).lineBetween(px - w, y - 1, apexX, apexY + h * 0.14);
      this.edge.lineStyle(1.4, p.main, alpha * 0.61).lineBetween(px + w * 0.16, y, px + w * 0.77, y - h * 0.21);
    }
  }

  private crystal(e: Spell, t: number, r: number, alpha: number, dir: number) {
    const { x, y, palette: p } = e;
    const fan = e.kind === "fan_volley";
    const count = fan ? 3 : 6;
    for (let i = 0; i < count; i += 1) {
      const angle = fan ? (dir === 1 ? 0 : Math.PI) + (i - 1) * 0.36 : i * TWO_PI / count - Math.PI * 0.5;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const distance = r * (fan ? 0.91 : 0.48) * (0.35 + t * 0.88);
      const px = x + c * distance;
      const py = y + s * distance * (fan ? 1 : 0.76);
      const length = r * (fan ? 0.65 : 0.48) * (1 - t * 0.55);
      const w = length * 0.18;
      const tipX = px + c * length;
      const tipY = py + s * length;
      this.behind.fillStyle(p.dark, alpha * 0.74).fillTriangle(px - s * w, py + c * w, px + s * w, py - c * w, tipX, tipY);
      this.edge.fillStyle(p.main, alpha * 0.37).fillTriangle(px, py, px + s * w, py - c * w, tipX, tipY);
      this.edge.lineStyle(2.2, p.light, alpha * 0.8).lineBetween(px - s * w, py + c * w, tipX, tipY);
      if (!fan && this.detailed) {
        this.edge.lineStyle(1.1, p.light, alpha * 0.57).lineBetween(px + c * length * 0.5, py + s * length * 0.5, px - s * w * 1.8, py + c * w * 1.8);
      }
    }
    if (!fan) this.ribbon(this.edge, x, y, r * 0.91, r * 0.57, -2.2 + t, 4.07 + t, 2, p.main, alpha * 0.64, 1);
  }

  private rift(e: Spell, t: number, r: number, alpha: number, dir: number) {
    const { x, y, palette: p } = e;
    if (e.endX !== undefined && Math.abs(e.endX - x) > 24) {
      const right = e.endX;
      const w = r * (1 - t) * 0.09;
      const ey = e.endY ?? y;
      this.beam(x, y, right, ey, 0, 1, w + 3, p.dark, alpha * 0.72);
      this.bolt(e, x, y, right, ey, r * 0.38, alpha * 0.8, Math.floor(t * 5));
      return;
    }
    const sway = t * 5.4 * dir;
    const dilation = 1 - Math.max(0, t - 0.52) * 1.2;
    const aperture = r * (e.kind === "shadow_step" ? 0.53 : 0.76) * dilation;
    this.behind.fillStyle(0x070916, alpha * 0.81).fillEllipse(x, y, aperture * 2, aperture * 1.25);
    this.ribbon(this.edge, x, y, aperture, aperture * 0.69, sway, sway + 5.46, 11, p.dark, alpha * 0.8, 4);
    this.ribbon(this.edge, x, y, aperture * 1.21, aperture * 0.74, -sway, -sway + 4.81, 5.5, p.main, alpha * 0.83, 3);
    this.ribbon(this.edge, x, y, aperture * 0.97, aperture * 0.68, sway + 2.74, sway + 4.35, 2.7, p.light, alpha * 0.94);
    if (e.ultimate) {
      this.ribbon(this.edge, x, y, r * 1.28, r * 0.34, -sway - 0.8, -sway + 4.21, 4, p.light, alpha * 0.67, 2);
    }
  }

  private floorRing(x: number, y: number, r: number, t: number, p: Palette, alpha: number) {
    const size = r * (0.3 + fastOut(t) * 0.79);
    this.behind.fillStyle(p.dark, alpha * 0.26).fillEllipse(x, y, size * 2.2, size * 0.46);
    this.ribbon(this.behind, x, y, size, size * 0.22, 0, TWO_PI, 9, p.main, alpha * 0.42);
    this.ribbon(this.edge, x, y, size, size * 0.22, 0, Math.PI, 3.4, p.light, alpha * 0.7, 0.7);
  }

  private motes(e: Spell, t: number, r: number, dir: number) {
    const count = e.phase === "finale" ? (this.detailed ? 21 : 11) : this.detailed ? 11 : 6;
    const gravity = e.element === "earth" || e.element === "cryo" ? r * 0.7 : -r * 0.23;
    const fade = windowAlpha(t, 0.11) * 0.8;
    for (let i = 0; i < count; i += 1) {
      const seed = unitNoise(e.seed + 8, i);
      const angle = unitNoise(e.seed + 2, i + 17) * TWO_PI;
      const spread = fastOut(t) * r * (0.46 + seed * 0.96);
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const x = e.x + dx * spread + dir * t * r * 0.19;
      const y = e.y + dy * spread * 0.72 + gravity * t * t;
      const length = (3 + seed * 15) * (1 - t * 0.67);
      this.edge.fillStyle(i % 3 === 0 ? e.palette.light : e.palette.main, fade * (0.56 + seed * 0.44));
      this.edge.fillTriangle(x, y, x - dx * length - dy * 1.65, y - dy * length + dx * 1.65, x - dx * length * 0.72, y - dy * length * 0.72);
    }
  }

  private afterglow(e: Spell, t: number, r: number, dir: number) {
    const drift = (t - 0.4) / 0.6;
    const decay = Math.sin(drift * Math.PI) * (e.ultimate ? 0.23 : 0.15);
    const warm = e.element === "fire";
    const low = e.element === "earth" || e.element === "cryo";
    for (let i = 0; i < (e.ultimate && this.detailed ? 3 : 2); i += 1) {
      const variation = unitNoise(e.seed + 37, i) - 0.5;
      const x = e.x + r * (variation * 1.5 + dir * drift * 0.35);
      const y = e.y - drift * r * (warm ? 0.83 : low ? 0.07 : 0.34) + r * variation * 0.24;
      const width = r * (0.52 + drift * 0.71);
      this.behind.fillStyle(i === 0 ? e.palette.main : e.palette.dark, decay)
        .fillEllipse(x, y, width, width * (warm ? 0.72 : low ? 0.16 : 0.42), 15);
    }
  }

  private beam(x: number, y: number, ex: number, ey: number, nx: number, ny: number, w: number, color: number, alpha: number) {
    this.edge.fillStyle(color, alpha);
    this.edge.beginPath();
    this.edge.moveTo(x + nx * w * 0.68, y + ny * w * 0.68);
    this.edge.lineTo(ex + nx * w, ey + ny * w);
    this.edge.lineTo(ex - nx * w, ey - ny * w);
    this.edge.lineTo(x - nx * w * 0.68, y - ny * w * 0.68);
    this.edge.closePath();
    this.edge.fillPath();
  }

  private bolt(e: Spell, x: number, y: number, ex: number, ey: number, amount: number, alpha: number, tick: number) {
    const g = this.edge;
    const dx = ex - x;
    const dy = ey - y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const steps = this.detailed ? 9 : 6;
    for (let layer = 0; layer < 2; layer += 1) {
      const outer = layer === 0;
      const width = outer ? e.ultimate ? 8 : 5.5 : e.ultimate ? 3.4 : 2.35;
      g.lineStyle(width * (0.62 + alpha * 0.38), outer ? e.palette.main : e.palette.light, alpha * (outer ? 0.78 : 0.94));
      g.beginPath();
      g.moveTo(x, y);
      for (let i = 1; i < steps; i += 1) {
        const t = i / steps;
        const jitter = (unitNoise(e.seed + tick * 0.81, i) - 0.5) * amount;
        g.lineTo(x + dx * t + nx * jitter, y + dy * t + ny * jitter);
      }
      g.lineTo(ex, ey);
      g.strokePath();
    }
  }

  private ribbon(g: Graphics, x: number, y: number, rx: number, ry: number, start: number, end: number, width: number, color: number, alpha: number, noise = 0) {
    const count = this.detailed ? 15 : 9;
    const ovalScale = ry / Math.max(rx, 1);
    g.fillStyle(color, alpha);
    g.beginPath();
    g.moveTo(x + Math.cos(start) * rx, y + Math.sin(start) * ry);
    for (let i = 1; i <= count; i += 1) {
      const q = i / count;
      const angle = lerp(start, end, q);
      const shape = Math.sin(q * Math.PI) ** 0.72;
      const w = (width + Math.sin(q * 26 + start) * noise) * shape;
      g.lineTo(x + Math.cos(angle) * (rx + w), y + Math.sin(angle) * (ry + w * ovalScale));
    }
    for (let i = count - 1; i > 0; i -= 1) {
      const q = i / count;
      const angle = lerp(start, end, q);
      const shape = Math.sin(q * Math.PI) ** 0.72;
      const w = (width - Math.sin(q * 26 + start) * noise) * shape * 0.63;
      g.lineTo(x + Math.cos(angle) * (rx - w), y + Math.sin(angle) * (ry - w * ovalScale));
    }
    g.closePath();
    g.fillPath();
  }
}
