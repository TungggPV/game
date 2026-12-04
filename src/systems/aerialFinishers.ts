import Phaser from "phaser";
import { DEPTH, GROUND_Y } from "../config/constants";
import type { ArmorSkinId } from "../config/heroes";
import type { Hit } from "../entities/Actor";
import { CampaignBoss } from "../entities/CampaignBoss";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import type { AerialKey, AerialLink } from "./aerialCombo";
import { FINISHER_CINEMATICS } from "./finisherCinematics";
import { fxSeq, type Palette } from "./Fx";
import { sfx } from "./sfx";

const FINISHERS = {
  moonsteel: {
    JKL: { id: "silver-rail", name: "Nguyệt Quang Xuyên Trận", bossHint: "XUYÊN HAI LỚP GIÁP" },
    JLK: { id: "silver-crescents", name: "Vành Trăng Hội Tụ", bossHint: "NGẮT KHI BOSS ĐANG NẠP" },
  },
  tideforge: {
    JKL: { id: "forge-meteor", name: "Thiên Thạch Lam Tâm", bossHint: "NUNG GIÁP HAI NHỊP" },
    JLK: { id: "forge-eruption", name: "Song Trụ Lam Hỏa", bossHint: "CẮT CẢ NHỊP KẾ CỦA TUYỆT KỸ" },
  },
  bloodmoon: {
    JKL: { id: "blood-cross", name: "Huyết Liềm Giao Thoa", bossHint: "CHÉM SAU LƯNG PHÁ HAI LỚP" },
    JLK: { id: "blood-collapse", name: "Huyết Nguyệt Co Sập", bossHint: "NGẮT KHI ĐÃ NẠP NỬA THANH" },
  },
} as const;

type Branches = (typeof FINISHERS)[keyof typeof FINISHERS];
export type AerialFinisher = Branches[keyof Branches];
export type CampaignFinisherHit = { id: AerialFinisher["id"]; target: CampaignBoss; phase: number; rear: boolean };
export type AerialFinisherCast = { link: AerialLink; finisher: AerialFinisher; counter?: CampaignFinisherHit };

export function aerialFinisherFor(skin: ArmorSkinId, route?: readonly AerialKey[]): AerialFinisher | undefined {
  if (skin === "default" || skin === "legendary" || route?.length !== 3 || route[0] !== "J") return;
  if (route[1] === "K" && route[2] === "L") return FINISHERS[skin].JKL;
  if (route[1] === "L" && route[2] === "K") return FINISHERS[skin].JLK;
}

export function campaignFinisherTarget(scene: GameScene, link?: AerialLink): CampaignBoss | undefined {
  const boss = link?.target;
  if (link?.sameTarget && boss instanceof CampaignBoss && boss === scene.boss &&
    (scene.mode === "solo" || scene.mode === "coop")) return boss;
}

export function prepareAerialFinisher(scene: GameScene, hero: Hero, link: AerialLink, finisher: AerialFinisher): AerialFinisherCast {
  const boss = campaignFinisherTarget(scene, link);
  if (!boss) return { link, finisher };
  return { link, finisher, counter: {
    id: finisher.id, target: boss, phase: boss.phase, rear: (hero.cx - boss.cx) * boss.facing < -22,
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
  const nx = -dy / length, ny = dx / length;
  const mx = line.x1 + dx * 0.48, my = line.y1 + dy * 0.48;
  g.fillStyle(pal.dark, alpha * 0.65).fillTriangle(line.x1, line.y1, mx + nx * width * 1.6, my + ny * width * 1.6, line.x2, line.y2);
  g.fillStyle(pal.main, alpha).fillTriangle(line.x1, line.y1, mx - nx * width, my - ny * width, line.x2, line.y2);
  g.fillStyle(pal.light, alpha).fillTriangle(line.x1, line.y1, mx + nx * width * 0.42, my + ny * width * 0.42, line.x2, line.y2);
  g.lineStyle(2, 0xffffff, alpha).lineBetween(line.x1, line.y1, line.x2, line.y2);
}

function crescent(g: Graphic, x: number, y: number, radius: number, angle: number, width: number, pal: Palette, alpha: number) {
  const points: Phaser.Types.Math.Vector2Like[] = [];
  for (let i = 0; i <= 24; i++) {
    const a = angle + i / 24 * Math.PI * 1.14;
    points.push({ x: x + Math.cos(a) * radius, y: y + Math.sin(a) * radius });
  }
  const outer = points.slice();
  for (let i = 24; i >= 0; i--) {
    const a = angle + i / 24 * Math.PI * 1.14;
    const r = radius - Math.sin(i / 24 * Math.PI) * width;
    points.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r });
  }
  g.fillStyle(pal.main, alpha * 0.68).fillPoints(points, true);
  g.lineStyle(3, pal.light, alpha).strokePoints(outer);
}

function strike(scene: GameScene, hero: Hero, hit: Hit, overlaps: (bounds: Rect) => boolean, direction?: (targetX: number) => number) {
  let hits = 0;
  for (const target of scene.targetsFor(hero)) {
    if (target.dead || !overlaps(target.bounds())) continue;
    if (scene.dealDamage(hero, target, { ...hit, dir: direction?.(target.cx) ?? hit.dir }) > 0) hits += 1;
  }
  return hits;
}

function across(lines: readonly Line[], bounds: Rect, width: number) {
  const padded = new Phaser.Geom.Rectangle(bounds.x - width, bounds.y - width, bounds.width + 2 * width, bounds.height + 2 * width);
  return lines.some((line) => Phaser.Geom.Intersects.LineToRectangle(line, padded));
}

function impact(scene: GameScene, hero: Hero, x: number, y: number, power: number, finisher: AerialFinisher, hits: number) {
  scene.finishFinisherShot(hero, finisher.id, { x, y }, hits > 0);
  const slow = hits > 0 ? FINISHER_CINEMATICS[finisher.id].slow.duration : 0;
  sfx.aerialFinisherContact(finisher.id, slow, Math.sign(x - hero.cx) || hero.facing);
  const { fx } = scene;
  const pal = hero.activePal;
  fx.impactFrame(pal.light, 52);
  fx.heavyImpact(x, y, pal, power);
  fx.screenShatter(x, y, pal, 16, 330);
  fx.shake(hits ? 0.013 : 0.006, hits ? 215 : 130);
}

export function scheduleAerialFinisher(scene: GameScene, hero: Hero, cast: AerialFinisherCast, base: Hit, finalBeat: number, release?: () => void) {
  const { id } = cast.finisher;
  const cue = FINISHER_CINEMATICS[id];
  const forgeCast = id === "forge-meteor" || id === "forge-eruption";
  scene.time.delayedCall(forgeCast ? finalBeat : finalBeat - cue.windup, () => {
    if (hero.dead || hero.locked) return;
    const aim = focus(scene, hero, cast.link);
    const forge = forgeCast ? forgeZone(scene, aim.x, id === "forge-eruption") : undefined;
    const dir = Math.sign(aim.x - hero.cx) || base.dir;
    hero.prepareFinisherPose(id, dir);
    scene.beginFinisherShot(hero, id, forge ?? aim, dir);
    sfx.aerialFinisherWindup(id, cue.windup, dir);
    if (forge) forgeTelegraph(scene, hero, forge, cue.windup);
    scene.time.delayedCall(cue.windup, () => {
      if (hero.dead || hero.locked) return;
      release?.();
      hero.releaseFinisherPose(id);
      const hit = { ...base, suppressImpactSound: true, campaignFinisher: cast.counter, echoImprint: true };
      if (forge) forgeImpact(scene, hero, cast.finisher, hit, forge);
      else playAerialFinisher(scene, hero, cast, hit, focus(scene, hero, cast.link));
    });
  });
}

function playAerialFinisher(scene: GameScene, hero: Hero, cast: AerialFinisherCast, base: Hit, { x, y }: { x: number; y: number }) {
  const { fx } = scene;
  const pal = hero.activePal;
  const artHold = FINISHER_CINEMATICS[cast.finisher.id].slow.duration * 550;
  const outward = (targetX: number) => Math.sign(targetX - x) || base.dir;
  switch (cast.finisher.id) {
    case "silver-rail": {
      const line = new Phaser.Geom.Line(x - 380 * base.dir, y, x + 380 * base.dir, y);
      const hits = strike(scene, hero, { ...base, damage: base.damage * 0.42, knock: 720, launch: 170 }, (bounds) => across([line], bounds, 48));
      animate(scene, 490 + (hits ? artHold : 0), (g, t) => {
        const alpha = 1 - t;
        cut(g, line, pal, 18 + 22 * alpha, alpha);
        for (const side of [-1, 1]) {
          const offset = side * (19 + t * 59);
          cut(g, new Phaser.Geom.Line(line.x1 + 52 * base.dir, y + offset, line.x2 - 46 * base.dir, y + offset), pal, 7, alpha * 0.7);
        }
      });
      impact(scene, hero, x, y, 1.35, cast.finisher, hits);
      fx.speedLines(pal.light, 390, 23);
      return;
    }
    case "silver-crescents": {
      const radius = 178;
      const hits = scene.areaHit(hero, x, y, radius, { ...base, damage: base.damage * 0.52, knock: 90, launch: 690 });
      animate(scene, 570 + (hits ? artHold : 0), (g, t) => {
        for (const side of [-1, 1]) {
          const a = side < 0 ? -Math.PI / 2 : Math.PI / 2;
          const offset = side * 88 * (1 - t) ** 3;
          crescent(g, x + offset, y, radius - t * 56, a + side * t * 1.2, 54 - 20 * t, pal, 1 - t);
        }
      });
      impact(scene, hero, x, y, 1.48, cast.finisher, hits);
      fx.shockRing(x, y, radius, pal.light, 460);
      return;
    }
    case "blood-cross": {
      const lines = [-1, 1].map((side) => new Phaser.Geom.Line(x - 245, y + side * 149, x + 245, y - side * 149));
      const hits = strike(scene, hero, { ...base, damage: base.damage * 0.72, knock: 510, launch: 360 }, (bounds) => across(lines, bounds, 52), outward);
      animate(scene, 580 + (hits ? artHold : 0), (g, t) => {
        lines.forEach((line, i) => cut(g, line, pal, (i ? 31 : 46) * (1 - t * 0.7), 1 - t));
      });
      impact(scene, hero, x, y, 1.6, cast.finisher, hits);
      fx.slash(x, y, base.dir, pal, { scale: 1.56, tilt: 0.37, cross: true, duration: 340 });
      return;
    }
    case "blood-collapse": {
      const radius = 266;
      const well = new Phaser.Geom.Circle(x, y, radius);
      const hits = strike(scene, hero, { ...base, damage: base.damage * 0.55, knock: 650, launch: 185, stun: 0.45 },
        (bounds) => Phaser.Geom.Intersects.CircleToRectangle(well, bounds), (targetX) => Math.sign(x - targetX));
      animate(scene, 600 + (hits ? artHold : 0), (g, t) => {
        const rim = 14 + radius * (1 - t) ** 2.5;
        g.fillStyle(pal.dark, (1 - t) * 0.72).fillCircle(x, y, rim);
        g.lineStyle(6 - t * 4, pal.main, 1 - t).strokeCircle(x, y, rim);
        for (let i = 0; i < 3; i++) {
          crescent(g, x, y, rim * 0.98, i * Math.PI * 2 / 3 - t * 5, rim * 0.2, pal, 1 - t);
        }
      });
      impact(scene, hero, x, y, 1.25, cast.finisher, hits);
      fx.charge(x, y, pal, 335, radius, 30);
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
  animate(scene, delay, (g, t) => {
    g.lineStyle(2 + t * 2, pal.main, 0.4 + t * 0.55).strokeEllipse(x, GROUND_Y - 6, radius * 2, split ? 43 : 96);
    for (const vent of vents) {
      const mark = 17 + 24 * (1 - t);
      g.lineStyle(2, pal.light, 0.76).strokeEllipse(vent, GROUND_Y - 8, mark * 2, mark);
    }
    if (!split) {
      const m = 1 - t * t;
      const mx = x - 134 * m, my = y - 405 * m;
      cut(g, new Phaser.Geom.Line(mx - 92, my - 232, mx + 4, my + 22), pal, 29, 0.91);
      g.fillStyle(pal.main, 0.8).fillCircle(mx, my, 24 + 11 * t);
      g.fillStyle(pal.light, 0.9).fillCircle(mx + 4, my + 4, 11 + 7 * t);
    }
  });
}

function forgeImpact(scene: GameScene, hero: Hero, finisher: AerialFinisher, base: Hit, zone: ReturnType<typeof forgeZone>) {
  const { x, y, radius, vents, split } = zone;
  const { fx } = scene;
  const pal = hero.activePal;
  for (const vent of vents) {
    fx.pillar(vent, pal.main, split ? 1.26 : 2.1, split ? 0.91 : 1.35, 550);
    fx.groundScorch(vent, pal.main, split ? 0.96 : 1.46, 1200);
    fx.embers(vent, y, pal, split ? 12 : 23, 275);
  }
  if (split) {
    fx.ring(x, GROUND_Y - 8, pal.light, radius * 2, 565, 0.27);
    fx.lightning(vents[0], y, vents[1], y, pal.light, 2.1, 4, 290);
    const band = new Phaser.Geom.Rectangle(x - radius, GROUND_Y - 415, radius * 2, 415);
    const hits = strike(scene, hero, { ...base, damage: base.damage * 1.2, knock: 245, launch: 620 },
      (bounds) => Phaser.Geom.Intersects.RectangleToRectangle(band, bounds), (targetX) => Math.sign(targetX - x) || base.dir);
    impact(scene, hero, x, y, 1.38, finisher, hits);
  } else {
    const hits = scene.areaHit(hero, x, y, radius, { ...base, damage: base.damage * 1.5, knock: 530, launch: 410, postureMult: 1.4 });
    fx.playAnim(x, y, fxSeq("fx_boom_energy", 8), { scale: 1.2, endScale: 1.7, tint: pal.main, duration: 410 });
    fx.shockRing(x, y, radius, pal.light, 500);
    impact(scene, hero, x, y, 1.7, finisher, hits);
  }
}
