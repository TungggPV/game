import Phaser from "phaser";
import { DEPTH } from "../config/constants";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import { sfx } from "./sfx";

export const RESONANCE_PAIRS = ["armor", "recharge", "blast"] as const;
export type ResonancePair = (typeof RESONANCE_PAIRS)[number];
export const RESONANCE_COLORS = { armor: 0xffc785, recharge: 0x87f5ca, blast: 0xc49aff } as const;
export const RESONANCE_READY = 8;
export const RESONANCE_WINDOW = 12;
const GOLD = 0xffdfab;

type Charge = { seals: Set<ResonancePair>; window: number; ready: number };

export class Resonance {
  activations = 0;
  private readonly states = new Map<Hero, Charge>();
  private readonly halo: Phaser.GameObjects.Graphics;
  private time = 0;

  constructor(private readonly scene: GameScene) {
    this.halo = scene.add.graphics().setDepth(DEPTH.hero + 1).setBlendMode(Phaser.BlendModes.ADD);
  }

  get enabled() { return this.scene.mode !== "pk"; }
  get(hero: Hero) { return this.states.get(hero); }

  onPair(hero: Hero, kind: ResonancePair) {
    if (!this.enabled || this.scene.phase !== "fight") return;
    let state = this.states.get(hero);
    if (!state) {
      state = { seals: new Set(), window: 0, ready: 0 };
      this.states.set(hero, state);
    }
    if (state.ready > 0 || state.seals.has(kind)) return;
    if (!state.seals.size) state.window = RESONANCE_WINDOW;
    state.seals.add(kind);
    const { fx } = this.scene;
    const color = RESONANCE_COLORS[kind];
    fx.ring(hero.cx, hero.cy, color, 62, 265);
    if (state.seals.size < RESONANCE_PAIRS.length) return;

    state.ready = RESONANCE_READY;
    state.window = 0;
    hero.gainEnergy(22);
    hero.cooldowns.dash = 0;
    fx.ring(hero.x, this.scene.groundY - 3, GOLD, 152, 470, 0.23);
    fx.rimGlow(GOLD, 360, 0.15);
    sfx.resonance("ready");
  }

  spend(hero: Hero, action: "dash" | "ultimate") {
    const state = this.states.get(hero);
    if (!state || state.ready <= 0 || this.scene.phase !== "fight") return false;
    this.states.delete(hero);
    this.activations += 1;
    const { fx } = this.scene;
    const { main, light } = hero.activePal;
    const ultimate = action === "ultimate";
    const [min, max] = this.scene.arenaBounds();
    const x = Phaser.Math.Clamp(hero.x + (ultimate ? 0 : hero.facing * 135), min, max);
    const y = hero.cy;
    const radius = ultimate ? 232 : 190;
    fx.shockRing(x, y, radius, light, 355);
    fx.ring(hero.x, this.scene.groundY - 4, main, radius * 1.25, 420, 0.21);
    fx.ring(x, y, GOLD, radius * 0.8, 370, 0.75);
    if (ultimate) {
      fx.pillar(hero.x, light, 2, 1.2, 395);
      fx.rimGlow(main, 475, 0.23);
      fx.chromaticHit(0.005, 0.16);
    } else {
      hero.cooldowns.skill1 = Math.max(0, hero.cooldowns.skill1 - 1.15);
      hero.cooldowns.skill2 = Math.max(0, hero.cooldowns.skill2 - 1.15);
      fx.lightning(hero.cx, y, x + hero.facing * 90, y - 10, light, 1.05, 2, 240);
      fx.slash(x, y, hero.facing, hero.activePal, { scale: 1.7, tilt: 0.22, duration: 255, cross: true });
      this.scene.areaHit(hero, x, y, radius, { damage: 34, dir: hero.facing, knock: 245, color: main, heavy: true });
    }
    fx.label(hero.x, hero.y - 165, ultimate ? "TUYỆT KỸ CỘNG HƯỞNG" : "LƯỚT BÙNG XUNG", "#fff0bf");
    this.scene.combatSys.addStyle(ultimate ? 140 : 90, "resonance");
    sfx.resonance(action);
    return true;
  }

  update(dt: number) {
    const g = this.halo.clear();
    if (!this.enabled || this.scene.phase === "over") return;
    this.time += dt;
    for (const [hero, state] of this.states) {
      if (this.scene.phase === "fight") {
        if (state.ready > 0) state.ready = Math.max(0, state.ready - dt);
        else state.window = Math.max(0, state.window - dt);
      }
      if (hero.dead || (state.window <= 0 && state.ready <= 0)) {
        this.states.delete(hero);
        continue;
      }
      const full = state.ready > 0;
      const spin = this.time * (full ? 3.1 : 1.4);
      const baseY = hero.y - 8;
      if (full) g.lineStyle(1.5, GOLD, 0.62).strokeEllipse(hero.x, baseY, 108, 21);
      for (let i = 0; i < RESONANCE_PAIRS.length; i += 1) {
        const kind = RESONANCE_PAIRS[i];
        if (!state.seals.has(kind)) continue;
        const a = spin + i * Math.PI * 2 / RESONANCE_PAIRS.length;
        const x = hero.cx + Math.cos(a) * (full ? 58 : 43);
        const y = full ? hero.cy + Math.sin(a) * 41 : baseY + Math.sin(a) * 10;
        const size = full ? 6.5 : 4;
        g.fillStyle(RESONANCE_COLORS[kind], full ? 0.9 : 0.61);
        g.fillTriangle(x, y - size, x + size * 0.68, y, x - size * 0.68, y);
        g.fillTriangle(x, y + size, x + size * 0.68, y, x - size * 0.68, y);
      }
    }
  }

  clear() { this.states.clear(); this.halo.clear(); }
  destroy() { this.halo.destroy(); this.states.clear(); }
}
