import Phaser from "phaser";
import { weakPointBounds, type WeakPointStrike } from "./BossWeakPoints";
import { DEPTH, GROUND_Y } from "../config/constants";
import type { ArmorSkinId } from "../config/heroes";
import type { Hit } from "../entities/Actor";
import { CampaignBoss } from "../entities/CampaignBoss";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import type { AerialKey, AerialLink } from "./aerialCombo";
import { FINISHER_CINEMATICS, finisherImpactMs } from "./finisherCinematics";
import type { FinisherSoundKind } from "./finisherSounds";
import { fxSeq, type Palette } from "./Fx";
import { unit } from "./heroMotion";
import { sfx } from "./sfx";

const FINISHERS = {
  moonsteel: {
    JKL: { id: "silver-rail", name: "Nguyệt Quang Xuyên Trận" },
    JLK: { id: "silver-crescents", name: "Vành Trăng Hội Tụ" },
  },
  tideforge: {
    JKL: { id: "forge-meteor", name: "Thiên Thạch Lam Tâm" },
    JLK: { id: "forge-eruption", name: "Song Trụ Lam Hỏa" },
  },
  bloodmoon: {
    JKL: { id: "blood-cross", name: "Huyết Liềm Giao Thoa" },
    JLK: { id: "blood-collapse", name: "Huyết Nguyệt Co Sập" },
  },
} as const;

type Branches = (typeof FINISHERS)[keyof typeof FINISHERS];
export type AerialFinisher = Branches[keyof Branches];
export const LINKED_ULTIMATE_WINDUP = 0.205;
export type CampaignCounterSound = "counter" | "chip";
export type CampaignFinisherHit = {
  id: AerialFinisher["id"]; target: CampaignBoss; phase: number; rear: boolean;
  signature?: number; sound?: CampaignCounterSound;
};
export type AerialFinisherCast = { link: AerialLink; finisher: AerialFinisher; counter?: CampaignFinisherHit; weakPointStrike?: WeakPointStrike };

export function aerialFinisherFor(skin: ArmorSkinId, route?: readonly AerialKey[]): AerialFinisher | undefined {
  if (skin === "default" || skin === "legendary" || route?.length !== 3 || route[0] !== "J") return;
  if (route[1] === "K" && route[2] === "L") return FINISHERS[skin].JKL;
  if (route[1] === "L" && route[2] === "K") return FINISHERS[skin].JLK;
}

export function campaignFinisherTarget(scene: GameScene, link?: AerialLink): CampaignBoss | undefined {
  const boss = link?.target;
  if (link?.sameTarget && boss instanceof CampaignBoss && boss === scene.boss && link.bossPhase === boss.phase &&
    (scene.mode === "solo" || scene.mode === "coop")) return boss;
}

export function campaignCounterTiming(boss: CampaignBoss, hero: Hero, id: AerialFinisher["id"]) {
  return boss.aerialOpening(id, hero, LINKED_ULTIMATE_WINDUP + FINISHER_CINEMATICS[id].windup / 1000);
}

export function prepareAerialFinisher(scene: GameScene, hero: Hero, link: AerialLink, finisher: AerialFinisher): AerialFinisherCast {
  const boss = campaignFinisherTarget(scene, link);
  if (!boss) return { link, finisher };
  return { link, finisher, counter: {
    id: finisher.id, target: boss, phase: boss.phase, rear: boss.behind(hero),
    signature: campaignCounterTiming(boss, hero, finisher.id).signature,
  } };
}

function focus(scene: GameScene, hero: Hero, link: AerialLink) {
  const live = !link.target.dead && scene.targetsFor(hero).includes(link.target);
  const [left, right] = scene.arenaBounds();
  return {
    x: Phaser.Math.Clamp(live ? link.target.cx : link.x, left, right),
    y: live ? link.target.cy : link.y,
  };
}

type Graphic = Phaser.GameObjects.Graphics;
type Rect = Phaser.Geom.Rectangle;
type Line = Phaser.Geom.Line;

function animate(scene: GameScene, duration: number, draw: (g: Graphic, t: number) => void) {
  const g = scene.add.graphics().setDepth(DEPTH.fx + 5);
  const frame = { t: 0 };
  draw(g, 0);
  scene.tweens.add({
    targets: frame, t: 1, duration,
    onUpdate: () => draw(g.clear(), frame.t),
    onComplete: () => g.destroy(),
  });
}

function cut(g: Graphic, line: Line, pal: Palette, width: number, alpha: number) {
  const dx = line.x2 - line.x1, dy = line.y2 - line.y1;
  const length = Math.hypot(dx, dy);
  if (length < 1 || alpha <= 0) return;
  const nx = -dy / length, ny = dx / length;
  const mx = line.x1 + dx * 0.48, my = line.y1 + dy * 0.48;
  g.fillStyle(pal.dark, alpha * 0.61).fillTriangle(line.x1, line.y1, mx + nx * width * 1.65, my + ny * width * 1.65, line.x2, line.y2);
  g.fillStyle(pal.main, alpha).fillTriangle(line.x1, line.y1, mx - nx * width, my - ny * width, line.x2, line.y2);
  g.fillStyle(pal.light, alpha).fillTriangle(line.x1, line.y1, mx + nx * width * 0.42, my + ny * width * 0.42, line.x2, line.y2);
  g.lineStyle(2, pal.light, alpha).lineBetween(line.x1, line.y1, line.x2, line.y2);
}

function crescent(g: Graphic, x: number, y: number, radius: number, angle: number, width: number, pal: Palette, alpha: number) {
  const points: Phaser.Types.Math.Vector2Like[] = [];
  const segments = 18;
  for (let i = 0; i <= segments; i++) {
    const a = angle + i / segments * Math.PI * 1.14;
    points.push({ x: x + Math.cos(a) * radius, y: y + Math.sin(a) * radius });
  }
  const outer = points.slice();
  for (let i = segments; i >= 0; i--) {
    const a = angle + i / segments * Math.PI * 1.14;
    const r = radius - Math.sin(i / segments * Math.PI) * width;
    points.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r });
  }
  g.fillStyle(pal.main, alpha * 0.68).fillPoints(points, true);
  g.lineStyle(3, pal.light, alpha).strokePoints(outer);
}

type FragmentFan = { direction: number; spread: number; range: number; count: number; aspect: number; inward?: boolean };

function fragments(g: Graphic, x: number, y: number, t: number, pal: Palette, fan: FragmentFan, strength = 1) {
  const { direction, spread, range, count, aspect, inward } = fan;
  for (let i = 0; i < count; i++) {
    const age = unit((t - (i % 3) * 0.072) / 0.85);
    if (age <= 0 || age >= 1) continue;
    const phase = range * (0.65 + ((i * 7) % 11) / 17);
    const distance = inward ? phase * (1 - age) ** 1.15 : 9 + phase * (1 - (1 - age) ** 2);
    const a = direction + spread * ((i * 0.618034 % 1) - 0.5);
    const dx = Math.cos(a), dy = Math.sin(a) * aspect;
    const px = x + dx * distance, py = y + dy * distance;
    const length = (7 + (i % 4) * 6) * (1 - age * 0.71) * (inward ? -1 : 1);
    const alpha = (1 - age) ** 1.45 * strength;
    g.fillStyle(i % 3 ? pal.main : pal.light, alpha * 0.86)
      .fillTriangle(px + dx * length, py + dy * length, px - dy * 3.9, py + dx * 3.9, px + dy * 3.9, py - dx * 3.9);
    g.lineStyle(1.35, pal.light, alpha * 0.8).lineBetween(px, py, px + dx * length, py + dy * length);
  }
}

function pressure(g: Graphic, x: number, y: number, rx: number, ry: number, alpha: number, pal: Palette) {
  g.lineStyle(10, pal.main, alpha * 0.37).strokeEllipse(x, y, rx * 2, ry * 2);
  g.lineStyle(2.4, pal.light, alpha).strokeEllipse(x, y, rx * 2, ry * 2);
}

function leadIn(scene: GameScene, hero: Hero, { x, y }: { x: number; y: number }, finisher: AerialFinisher, dir: number) {
  const pal = hero.activePal;
  const duration = FINISHER_CINEMATICS[finisher.id].windup;
  const line = new Phaser.Geom.Line();
  animate(scene, duration, (g, t) => {
    const alpha = t * 0.83;
    switch (finisher.id) {
      case "silver-rail": {
        const bladeX = hero.sprite.x - dir * (22 + t * 16);
        const bladeY = hero.sprite.y - 77;
        cut(g, line.setTo(bladeX - dir * (60 + t * 139), bladeY + 8, bladeX + dir * 50, bladeY - 7), pal, 5 + t * 8, alpha);
        g.lineStyle(1.7, pal.light, alpha * 0.72).lineBetween(bladeX, bladeY, x + dir * 130 * t, y);
        break;
      }
      case "silver-crescents":
        crescent(g, x - 61 * (1 - t), y + 20, 138 - 37 * t, -2.8 + t * 1.55, 16, pal, alpha);
        crescent(g, x + 61 * (1 - t), y - 15, 125 - 29 * t, 0.3 + t * 1.55, 14, pal, alpha * 0.76);
        break;
      case "blood-cross": {
        const spread = 232 - 57 * t;
        g.lineStyle(1.6, pal.light, alpha * 0.58);
        g.lineBetween(x - spread, y + 106, x + spread, y - 106);
        g.lineBetween(x - spread, y - 106, x + spread, y + 106);
        crescent(g, hero.cx, hero.cy - 12, 60 + 40 * t, dir > 0 ? 0.65 : -2.35, 16, pal, alpha * 0.78);
        break;
      }
      case "blood-collapse": {
        const r = 195 - t * 72;
        g.fillStyle(0x08020d, alpha * 0.60).fillCircle(x, y, r * 0.81);
        pressure(g, x, y, r, r * 0.78, alpha, pal);
        fragments(g, x, y, t, pal, { direction: 0, spread: Math.PI * 2, range: 284, count: 13, aspect: 0.88, inward: true }, alpha);
        break;
      }
    }
  });
}

function strike(scene: GameScene, hero: Hero, hit: Hit, overlaps: (bounds: Rect) => boolean, direction?: (targetX: number) => number) {
  let hits = 0;
  for (const target of scene.targetsFor(hero)) {
    if (target.dead || !overlaps(target.bounds())) continue;
    const weakPointStrike = hit.weakPointStrike?.boss === target && overlaps(weakPointBounds(target)) ? hit.weakPointStrike : undefined;
    if (scene.dealDamage(hero, target, { ...hit, dir: direction?.(target.cx) ?? hit.dir, weakPointStrike }) > 0) hits += 1;
  }
  return hits;
}

function across(lines: readonly Line[], bounds: Rect, width: number) {
  const padded = new Phaser.Geom.Rectangle(bounds.x - width, bounds.y - width, bounds.width + 2 * width, bounds.height + 2 * width);
  return lines.some((line) => Phaser.Geom.Intersects.LineToRectangle(line, padded));
}

function playUntil(scene: GameScene, clock: Phaser.Time.TimerEvent, id: AerialFinisher["id"], kind: FinisherSoundKind, dir: number) {
  let fadeOut: (() => void) | undefined;
  const pause = () => {
    fadeOut?.();
    fadeOut = undefined;
  };
  const resume = () => {
    if (!fadeOut && !document.hidden && !scene.scene.isPaused()) {
      fadeOut = sfx.playAerialFinisher(id, kind, dir, clock.getElapsedSeconds());
    }
  };
  const visibility = () => document.hidden ? pause() : resume();
  const dispose = () => {
    pause();
    scene.events.off(Phaser.Scenes.Events.PAUSE, pause);
    scene.events.off(Phaser.Scenes.Events.RESUME, resume);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, dispose);
    document.removeEventListener("visibilitychange", visibility);
  };
  scene.events.on(Phaser.Scenes.Events.PAUSE, pause);
  scene.events.on(Phaser.Scenes.Events.RESUME, resume);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, dispose);
  document.addEventListener("visibilitychange", visibility);
  resume();
  return dispose;
}

function impact(scene: GameScene, hero: Hero, x: number, y: number, finisher: AerialFinisher, hits: number, dir: number, counter?: CampaignFinisherHit) {
  const connected = hits > 0 || !!counter?.sound;
  scene.finishFinisherShot(hero, finisher.id, { x, y }, connected);
  const clock = scene.time.delayedCall(finisherImpactMs(finisher.id, connected) + 180, () => stop());
  const stop = playUntil(scene, clock, finisher.id, counter?.sound ?? (connected ? "hit" : "release"), dir);
  if (connected) scene.fx.flashCore(x, y, finisher.id === "forge-meteor" ? 1.24 : 0.83, 120);
}

export function scheduleAerialFinisher(scene: GameScene, hero: Hero, cast: AerialFinisherCast, base: Hit, finalBeat: number, release?: () => void) {
  const { id } = cast.finisher;
  const cue = FINISHER_CINEMATICS[id];
  const forgeCast = id === "forge-meteor" || id === "forge-eruption";
  const audioDir = forgeCast ? 1 : base.dir;
  sfx.prepareAerialFinisher(id, audioDir, !!cast.counter);
  const delay = cast.counter?.signature !== undefined ? 0 : forgeCast ? finalBeat : finalBeat - cue.windup;
  scene.time.delayedCall(delay, () => {
    if (hero.dead || hero.locked) return;
    const aim = focus(scene, hero, cast.link);
    const forge = forgeCast ? forgeZone(scene, aim.x, id === "forge-eruption") : undefined;
    const dir = Math.sign(aim.x - hero.cx) || base.dir;
    const beat = scene.time.delayedCall(cue.windup, () => {
      stopWindup();
      if (hero.dead || hero.locked) return;
      release?.();
      hero.releaseFinisherPose(id);
      const hit = { ...base, suppressImpactSound: true, campaignFinisher: cast.counter, echoImprint: true, weakPointStrike: cast.weakPointStrike };
      if (forge) forgeImpact(scene, hero, cast.finisher, hit, forge);
      else playAerialFinisher(scene, hero, cast, hit, focus(scene, hero, cast.link));
    });
    hero.prepareFinisherPose(id, dir, beat);
    scene.beginFinisherShot(hero, id, forge ?? aim, dir, beat, forge ? undefined : cast.link.target);
    const stopWindup = playUntil(scene, beat, id, "windup", audioDir);
    if (forge) forgeTelegraph(scene, hero, forge, cue.windup);
    else leadIn(scene, hero, aim, cast.finisher, dir);
  });
}

function playAerialFinisher(scene: GameScene, hero: Hero, cast: AerialFinisherCast, base: Hit, { x, y }: { x: number; y: number }) {
  const pal = hero.activePal;
  const id = cast.finisher.id;
  const accent = FINISHER_CINEMATICS[id].impact.accent;
  const duration = (hits: number) => finisherImpactMs(id, hits > 0);
  const outward = (targetX: number) => Math.sign(targetX - x) || base.dir;
  switch (id) {
    case "silver-rail": {
      const line = new Phaser.Geom.Line(x - 380 * base.dir, y, x + 380 * base.dir, y);
      const hits = strike(scene, hero, { ...base, damage: base.damage * 0.42, knock: 720, launch: 170 }, (bounds) => across([line], bounds, 48));
      const core = new Phaser.Geom.Line();
      const edge = new Phaser.Geom.Line();
      animate(scene, duration(hits), (g, t) => {
        const alpha = (1 - t) ** 1.38;
        const travel = (1 - (1 - unit(t / 0.28)) ** 2);
        const tip = Phaser.Math.Linear(x + base.dir * 160, line.x2 + base.dir * 150, travel);
        core.setTo(line.x1 - base.dir * (1 - t) * 56, y, tip, y - base.dir * 1.5);
        cut(g, core, pal, 5 + 35 * alpha, alpha);
        for (const side of [-1, 1]) {
          const offset = side * (12 + t * 50);
          cut(g, edge.setTo(line.x1 + 34 * base.dir, y + offset, tip - 48 * base.dir, y + offset * 1.4), pal, 4 + 8 * alpha, alpha * 0.82);
        }
        if (hits) {
          pressure(g, x + base.dir * t * 117, y, 13 + t * 59, 24 + t * 99, alpha * 0.80, pal);
          fragments(g, x, y, t, pal, { direction: base.dir > 0 ? 0 : Math.PI, spread: 1.25, range: 390, count: 14, aspect: 0.66 });
        }
      });
      impact(scene, hero, x, y, cast.finisher, hits, base.dir, base.campaignFinisher);
      return;
    }
    case "silver-crescents": {
      const radius = 178;
      const hits = scene.areaHit(hero, x, y, radius, { ...base, damage: base.damage * 0.52, knock: 90, launch: 690 });
      const spine = new Phaser.Geom.Line();
      animate(scene, duration(hits), (g, t) => {
        const turn = 1 - (1 - t) ** 2;
        const alpha = (1 - t) ** 1.23;
        for (const side of [-1, 1]) {
          const a = side < 0 ? -Math.PI / 2 : Math.PI / 2;
          const offset = side * (82 * (1 - turn) ** 2 - 22 * turn);
          crescent(g, x + offset, y - turn * 76, radius - turn * 42, a + side * turn * 1.82, 47 - t * 21, pal, alpha);
        }
        if (hits) {
          cut(g, spine.setTo(x + 17, y + 67 * alpha, x - 21, y - 124 - turn * 129), pal, 9 + 13 * alpha, alpha);
          fragments(g, x, y + 20, t, pal, { direction: -Math.PI / 2, spread: 1.75, range: 224, count: 15, aspect: 1.3 });
        }
      });
      impact(scene, hero, x, y, cast.finisher, hits, base.dir, base.campaignFinisher);
      return;
    }
    case "blood-cross": {
      const lines = [-1, 1].map((side) => new Phaser.Geom.Line(x - 245, y + side * 149, x + 245, y - side * 149));
      const hits = strike(scene, hero, { ...base, damage: base.damage * 0.72, knock: 510, launch: 360 }, (bounds) => across(lines, bounds, 52), outward);
      const seam = new Phaser.Geom.Line();
      animate(scene, duration(hits), (g, t) => {
        g.fillStyle(0x150615, 0.59 * (1 - t)).fillEllipse(x, y, 294, 160);
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          const age = unit((t - i * accent) / 0.92);
          const streak = Math.min(1, 0.66 + age * 6);
          if (i && t < accent) continue;
          const alpha = (1 - age) ** 1.27;
          const side = i ? -base.dir : base.dir;
          const startX = side > 0 ? line.x1 : line.x2;
          const startY = side > 0 ? line.y1 : line.y2;
          const endX = side > 0 ? line.x2 : line.x1;
          const endY = side > 0 ? line.y2 : line.y1;
          cut(g, seam.setTo(startX, startY, Phaser.Math.Linear(startX, endX, streak), Phaser.Math.Linear(startY, endY, streak)),
            pal, (i ? 34 : 48) * (1 - age * 0.78), alpha);
        }
        if (hits) fragments(g, x, y, t, pal, { direction: -0.62, spread: Math.PI * 2, range: 250, count: 17, aspect: 0.87 });
      });
      impact(scene, hero, x, y, cast.finisher, hits, base.dir, base.campaignFinisher);
      return;
    }
    case "blood-collapse": {
      const radius = 266;
      const well = new Phaser.Geom.Circle(x, y, radius);
      const hits = strike(scene, hero, { ...base, damage: base.damage * 0.55, knock: 650, launch: 185, stun: 0.45 },
        (bounds) => Phaser.Geom.Intersects.CircleToRectangle(well, bounds), (targetX) => Math.sign(x - targetX));
      animate(scene, duration(hits), (g, t) => {
        const collapse = unit(t / 0.59);
        const rim = 14 + radius * (1 - collapse) ** 2.25;
        const alpha = (1 - t) ** 1.20;
        g.fillStyle(0x0b0211, alpha * 0.89).fillCircle(x, y, rim * 0.86);
        pressure(g, x, y, rim, rim * (0.75 + t * 0.23), alpha, pal);
        for (let i = 0; i < 3; i++) {
          crescent(g, x, y, rim * (0.95 - i * 0.13), i * Math.PI * 2 / 3 - t * 5.7, rim * 0.19, pal, alpha * (0.96 - i * 0.12));
        }
        if (hits) {
          fragments(g, x, y, collapse, pal, { direction: -0.24, spread: Math.PI * 2, range: 316, count: 17, aspect: 0.86, inward: true });
          const nova = unit((t - accent) / (1 - accent));
          if (nova > 0) pressure(g, x, y, 20 + nova * 108, 10 + nova * 27, (1 - nova) * 0.65, pal);
        }
      });
      impact(scene, hero, x, y, cast.finisher, hits, base.dir, base.campaignFinisher);
      return;
    }
  }
}

function forgeZone(scene: GameScene, x: number, split: boolean) {
  const [left, right] = scene.arenaBounds();
  const y = GROUND_Y - 64;
  const radius = split ? 285 : 195;
  const vents = split ? [Math.max(left + 24, x - 144), Math.min(right - 24, x + 144)] : [x];
  return { x, y, radius, vents, split };
}

function forgeTelegraph(scene: GameScene, hero: Hero, { x, y, radius, vents, split }: ReturnType<typeof forgeZone>, delay: number) {
  const pal = hero.activePal;
  const plume = new Phaser.Geom.Line();
  animate(scene, delay, (g, t) => {
    pressure(g, x, GROUND_Y - 6, radius, split ? 22 : 48, 0.32 + t * 0.46, pal);
    for (const vent of vents) {
      const mark = 17 + 24 * (1 - t);
      pressure(g, vent, GROUND_Y - 8, mark, mark * 0.48, 0.72, pal);
      if (split) {
        cut(g, plume.setTo(vent, GROUND_Y - 8, vent + 12 * Math.sin(t * 11), GROUND_Y - 12 - 138 * t ** 2), pal, 4 + t * 13, 0.74 * t);
        fragments(g, vent, GROUND_Y - 6, t, pal, { direction: -Math.PI / 2, spread: 0.68, range: 90, count: 6, aspect: 1.35 });
      }
    }
    if (!split) {
      const m = 1 - t * t;
      const mx = x - 183 * m, my = y - 430 * m;
      cut(g, plume.setTo(mx - 113, my - 262, mx + 21, my + 31), pal, 28 + 27 * t, 0.90);
      cut(g, plume.setTo(mx - 93, my - 167, mx + 17, my + 21), pal, 18 + 7 * t, 0.95);
      const size = 23 + 14 * t;
      g.fillStyle(pal.main, 0.8).fillCircle(mx, my, size * 1.24);
      g.fillStyle(pal.dark, 0.95).fillTriangle(mx - size, my + size * 0.28, mx - 2, my - size, mx + size * 1.20, my + size * 0.70);
      g.lineStyle(3, pal.light, 0.94).lineBetween(mx - size * 0.55, my, mx + size * 0.9, my + size * 0.48);
      fragments(g, mx - 36, my - 38, t, pal, { direction: -2.03, spread: 0.84, range: 158, count: 9, aspect: 1.32 });
    }
  });
}

function forgeImpact(scene: GameScene, hero: Hero, finisher: AerialFinisher, base: Hit, zone: ReturnType<typeof forgeZone>) {
  const { x, y, radius, vents, split } = zone;
  const { fx } = scene;
  const pal = hero.activePal;
  const accent = FINISHER_CINEMATICS[finisher.id].impact.accent;
  for (const vent of vents) {
    fx.groundScorch(vent, pal.main, split ? 0.96 : 1.46, 1200);
    fx.embers(vent, y, pal, split ? 6 : 15, 275);
  }
  if (split) {
    const band = new Phaser.Geom.Rectangle(x - radius, GROUND_Y - 415, radius * 2, 415);
    const hits = strike(scene, hero, { ...base, damage: base.damage * 1.2, knock: 245, launch: 620 },
      (bounds) => Phaser.Geom.Intersects.RectangleToRectangle(band, bounds), (targetX) => Math.sign(targetX - x) || base.dir);
    const jet = new Phaser.Geom.Line();
    animate(scene, finisherImpactMs(finisher.id, hits > 0), (g, t) => {
      const alpha = (1 - t) ** 1.22;
      const floor = GROUND_Y - 6;
      pressure(g, x, floor, 76 + radius * t * 0.92, 10 + t * 21, alpha * 0.85, pal);
      for (let i = 0; i < vents.length; i++) {
        const v = vents[i];
        const age = unit((t - i * accent) / 0.91);
        const rise = 1 - (1 - unit(0.29 + age * 3.9)) ** 2;
        const power = t < i * accent ? 0.27 : (1 - age) ** 1.3;
        const out = i === 0 ? -1 : 1;
        cut(g, jet.setTo(v, floor, v + out * rise * 27, floor - 423 * rise), pal, 9 + 53 * power, power);
        cut(g, jet.setTo(v + out * 19, floor - 11, v + out * 81, floor - 286 * rise), pal, 17 * power, power * 0.74);
        pressure(g, v, floor, 15 + age * 112, 5 + age * 17, power, pal);
        if (hits) fragments(g, v, floor, age, pal, { direction: -Math.PI / 2 + out * 0.23, spread: 1.03, range: 288, count: 9, aspect: 1.27 });
      }
    });
    impact(scene, hero, x, y, finisher, hits, 1, base.campaignFinisher);
  } else {
    const hits = scene.areaHit(hero, x, y, radius, { ...base, damage: base.damage * 1.5, knock: 530, launch: 410, postureMult: 1.4 });
    fx.playAnim(x, y, fxSeq("fx_boom_energy", 8), { scale: 1.0, endScale: 1.48, tint: pal.main, duration: 370 });
    const burst = new Phaser.Geom.Line();
    animate(scene, finisherImpactMs(finisher.id, hits > 0), (g, t) => {
      const alpha = (1 - t) ** 1.45;
      const floor = GROUND_Y - 6;
      const push = 1 - (1 - t) ** 2.4;
      pressure(g, x, floor, 39 + radius * 1.85 * push, 14 + 40 * push, alpha, pal);
      pressure(g, x, floor - 23, 24 + radius * 1.05 * push, 11 + 23 * push, alpha * 0.81, pal);
      cut(g, burst.setTo(x + 7, floor, x - 67 * alpha, floor - 202 - 90 * alpha), pal, 61 * alpha, alpha * 0.68);
      if (hits) fragments(g, x, y + 30, t, pal, { direction: -Math.PI / 2, spread: 3.13, range: 342, count: 20, aspect: 0.82 });
    });
    impact(scene, hero, x, y, finisher, hits, 1, base.campaignFinisher);
  }
}
