import type { ArmorSkinId } from "../config/heroes";
import type { Actor } from "../entities/Actor";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import type { CampaignFinisherHit } from "./aerialFinishers";
import { sfx } from "./sfx";

export type AerialStrike = {
  name: string;
  windup: number;
  duration: number;
  reach: number;
  tilt: number;
  push: number;
  lift: number;
};

export type AerialSkillSlot = "skill1" | "skill2";
export type AerialSkill = AerialStrike & { shape: "rail" | "rise" | "rush" | "burst" | "well" | "cross"; scale: number };
export type AerialKey = "J" | "K" | "L";
type Style = "moonsteel" | "tideforge" | "bloodmoon";
const SKILLS: Record<Style, Record<AerialSkillSlot, AerialSkill>> = {
  moonsteel: {
    skill1: { name: "Ion Xuyên Nguyệt", shape: "rail", scale: 0.91, windup: 0.071, duration: 0.215, reach: 308, tilt: -0.15, push: 102, lift: 335 },
    skill2: { name: "Rồng Bạc Thăng Không", shape: "rise", scale: 0.82, windup: 0.092, duration: 0.247, reach: 186, tilt: -0.79, push: 190, lift: 462 },
  },
  tideforge: {
    skill1: { name: "Húc Lam Hỏa", shape: "rush", scale: 0.93, windup: 0.087, duration: 0.233, reach: 196, tilt: 0.12, push: 395, lift: 412 },
    skill2: { name: "Phun Áp Trên Không", shape: "burst", scale: 0.73, windup: 0.104, duration: 0.277, reach: 226, tilt: 0.52, push: 145, lift: 480 },
  },
  bloodmoon: {
    skill1: { name: "Neo Huyết Ảnh", shape: "well", scale: 1.28, windup: 0.080, duration: 0.221, reach: 264, tilt: -0.32, push: 152, lift: 395 },
    skill2: { name: "Ảnh Bộ Huyết Trảm", shape: "cross", scale: 0.77, windup: 0.100, duration: 0.253, reach: 257, tilt: 0.45, push: 190, lift: 360 },
  },
};

const CHAINS: Record<Style, readonly [AerialStrike, AerialStrike, AerialStrike]> = {
  moonsteel: [
    { name: "Thăng Nguyệt", windup: 0.060, duration: 0.200, reach: 156, tilt: -0.63, push: 235, lift: 440 },
    { name: "Xuyên Nguyệt", windup: 0.064, duration: 0.205, reach: 166, tilt: 0.18, push: 285, lift: 355 },
    { name: "Nguyệt Giao", windup: 0.091, duration: 0.310, reach: 181, tilt: -0.38, push: 220, lift: 285 },
  ],
  tideforge: [
    { name: "Móc Lam Hỏa", windup: 0.074, duration: 0.220, reach: 155, tilt: -0.75, push: 195, lift: 485 },
    { name: "Dồn Áp", windup: 0.090, duration: 0.240, reach: 164, tilt: -0.13, push: 236, lift: 390 },
    { name: "Búa Áp Nhiệt", windup: 0.110, duration: 0.350, reach: 175, tilt: 0.60, push: 195, lift: 230 },
  ],
  bloodmoon: [
    { name: "Hái Nghịch", windup: 0.065, duration: 0.205, reach: 182, tilt: 0.42, push: 215, lift: 420 },
    { name: "Kéo Huyết Ảnh", windup: 0.066, duration: 0.210, reach: 190, tilt: -0.27, push: 235, lift: 360 },
    { name: "Huyết Nguyệt Giao", windup: 0.095, duration: 0.315, reach: 208, tilt: 0.24, push: 215, lift: 295 },
  ],
};

export function aerialChain(skin: ArmorSkinId) {
  if (skin === "moonsteel" || skin === "tideforge" || skin === "bloodmoon") return CHAINS[skin];
}

export function aerialSkill(skin: ArmorSkinId, slot: AerialSkillSlot) {
  if (skin === "moonsteel" || skin === "tideforge" || skin === "bloodmoon") return SKILLS[skin][slot];
}

export type AerialLink = { x: number; y: number; target: Actor; time: number; credit: number; route: readonly AerialKey[]; sameTarget: boolean; bossPhase?: number };

export function aerialSkillSwing(scene: GameScene, hero: Hero, move: AerialSkill, x: number, y: number, fromX: number) {
  const { fx } = scene;
  const pal = hero.activePal;
  const dir = hero.facing;
  const cy = hero.cy;
  switch (move.shape) {
    case "rail":
      fx.lightning(hero.cx, cy, x, y, pal.light, 1.7, 3, 220);
      fx.slash(x, y, dir, pal, { scale: 1.4, tilt: -0.17, thin: true, duration: 220 });
      fx.ring(hero.cx, cy, pal.main, 73, 265, 0.73);
      break;
    case "rise":
      fx.slash(x, y + 18, dir, pal, { scale: 1.5, tilt: -0.77, sweep: 1.17, duration: 290 });
      fx.lightning(x - dir * 20, y + 96, x + dir * 15, y - 100, pal.light, 1.15, 2, 230);
      fx.ring(x, y + 36, pal.main, 116, 310, 0.44);
      break;
    case "rush":
      fx.slash(x, y, dir, pal, { scale: 1.53, tilt: 0.15, duration: 245 });
      fx.ring(x, y, pal.light, 120, 265, 0.55);
      fx.embers(hero.cx, cy, pal, 9, 150);
      break;
    case "burst":
      fx.shockRing(x, y, 123, pal.light, 290);
      fx.pillar(x, pal.main, 0.86, 0.84, 290);
      fx.shards(x, y, pal, 10, 460);
      break;
    case "well":
      fx.energyChargeRing(x, y, pal, 250);
      fx.ring(x, y, pal.main, 148, 345, 0.91);
      fx.lightning(hero.cx, cy, x, y, pal.light, 1, 2, 245);
      break;
    case "cross":
      fx.lightning(fromX, cy, hero.cx, cy, pal.main, 1.12, 2, 220);
      fx.slash(x, y, dir, pal, { scale: 1.6, tilt: 0.43, cross: true, duration: 287 });
      fx.ring(x, y, pal.light, 102, 272, 0.75);
      break;
  }
}

export function aerialSwing(scene: GameScene, hero: Hero, move: AerialStrike, step: number, dash: boolean) {
  const { fx } = scene;
  const pal = hero.activePal;
  const dir = hero.facing;
  const finisher = step === 3;
  const x = hero.cx + dir * move.reach * 0.46;
  const y = hero.y - 78;
  const scale = finisher ? 1.62 : dash ? 1.37 : 1.11;
  fx.slash(x, y, dir, pal, {
    scale, tilt: move.tilt, sweep: hero.skinId === "bloodmoon" ? 1.45 : 1.04,
    thin: hero.skinId === "moonsteel" && !finisher, cross: finisher, duration: finisher ? 310 : 215,
  });
  if (hero.skinId === "moonsteel") {
    fx.lightning(hero.cx + dir * 16, y + 14, x + dir * 48, y + move.tilt * 58, pal.light, finisher ? 1.12 : 0.68, 1, 150);
    if (finisher) fx.slash(x, y, -dir, pal, { scale: 1.27, tilt: 0.59, thin: true, duration: 275 });
  } else if (hero.skinId === "tideforge") {
    fx.ring(x, y, pal.light, finisher ? 145 : 76, 280, 0.53);
    fx.embers(x, y, pal, finisher ? 15 : 6, 190);
  } else {
    fx.slash(x - dir * 16, y + 14, dir, pal, { scale: scale * 0.76, tilt: -move.tilt * 0.8, sweep: 1.2, thin: true, duration: 285 });
    if (step > 1) fx.ring(x, y, pal.main, finisher ? 139 : 85, 295, 0.63);
  }
}

export function aerialContact(scene: GameScene, hero: Hero, target: Actor, step: number, dash: boolean) {
  const pal = hero.activePal;
  const { fx } = scene;
  const x = target.cx - hero.facing * target.bodyW * 0.15;
  const y = target.cy;
  if (step === 3) {
    fx.heavyImpact(x, y, pal, 1.15);
    fx.shockRing(x, y, hero.skinId === "tideforge" ? 188 : 146, pal.light, 340);
    fx.shards(x, y, pal, 10, 525);
  } else {
    fx.flashCore(x, y, dash ? 0.83 : 0.61, 125);
    fx.sparks(x, y, pal.light, hero.facing, dash ? 9 : 5, 460, 42);
  }
}

export function aerialUltimate(scene: GameScene, hero: Hero, link: AerialLink, damage: number, campaignPrelude?: CampaignFinisherHit) {
  const x = link.target.dead ? link.x : link.target.cx;
  const y = link.target.dead ? link.y : link.target.cy;
  const pal = hero.activePal;
  const { fx } = scene;
  fx.rimGlow(pal.light, 450, 0.20);
  fx.shockRing(x, y, 195, pal.light, 365);
  if (hero.skinId === "moonsteel") {
    fx.lightning(hero.cx, hero.cy, x, y, pal.light, 1.55, 3, 230);
    fx.slash(x, y, hero.facing, pal, { scale: 1.58, tilt: -0.56, thin: true, duration: 260 });
  } else if (hero.skinId === "tideforge") {
    fx.lightning(x - 24, y - 156, x, y, pal.main, 1.55, 2, 275);
    fx.heavyImpact(x, y, pal, 1.3);
    fx.embers(x, y, pal, 16, 220);
    scene.areaHit(hero, x, y, 105, { damage: damage * 0.34, dir: hero.facing, knock: 110, color: pal.main, heavy: true, campaignPrelude });
  } else {
    fx.slash(x - 24, y, hero.facing, pal, { scale: 1.66, tilt: 0.70, cross: true, duration: 310 });
    fx.slash(x + 24, y + 13, -hero.facing, pal, { scale: 1.31, tilt: -0.56, thin: true, duration: 265 });
  }
  sfx.resonance("ultimate");
}
