import Phaser from "phaser";
import { DEPTH, FONT, GAME_WIDTH, GROUND_Y, hex } from "../config/constants";
import { ECHO_RELAYS, ECHO_SHAPES } from "../config/echo";
import type { GameScene } from "../scenes/GameScene";
import { RAIL_SHIFT_WARNING, type EchoRun } from "./EchoRun";
import { loadSettings } from "./settings";

type EchoArtState = Pick<EchoRun, "activeEcho" | "lastRelease" | "isRelayMarked" | "rails" | "railShiftRemaining">;
type Echo = NonNullable<EchoArtState["activeEcho"]>;
type Gfx = Phaser.GameObjects.Graphics;
type Point = [number, number];

const COPPER = 0xd7a572;
const GLASS = 0x5caeac;
const INK = 0x081519;
const WHITE = 0xd8fff2;
const TAU = Math.PI * 2;
const FLOOR = GROUND_Y - 3;
const WAVE_LIGHT = [0x67d6cd, 0xf2b276, 0xad9ef4];

function polygon(graphic: Gfx, points: readonly Point[], closed = true) {
  const [first, ...rest] = points;
  graphic.beginPath().moveTo(...first);
  for (const point of rest) graphic.lineTo(...point);
  if (closed) graphic.closePath();
  return graphic;
}

function arc(graphic: Gfx, x: number, y: number, radius: number, start: number, span: number) {
  graphic.beginPath().arc(x, y, radius, start, start + span).strokePath();
}

function diamond(graphic: Gfx, x: number, y: number, width: number, height: number) {
  return polygon(graphic, [[x, y - height], [x + width, y], [x, y + height], [x - width, y]]);
}

export class EchoStageArt {
  private readonly structure: Gfx;
  private readonly deck: Gfx;
  private readonly current: Gfx;
  private readonly warning: Gfx;
  private readonly labels: Phaser.GameObjects.Text[];
  private readonly pools: Phaser.GameObjects.Image[];
  private readonly high: boolean;
  private age = 0;
  private pulseAge = 1;
  private lastSerial = 0;
  private rails: readonly (typeof ECHO_RELAYS)[number][] | EchoRun["rails"] = ECHO_RELAYS;

  constructor(private readonly scene: GameScene) {
    this.high = loadSettings().graphicsQuality === "high";
    this.structure = scene.add.graphics().setDepth(DEPTH.bg + 2).setScrollFactor(0.52, 1);
    this.deck = scene.add.graphics().setDepth(DEPTH.floor + 1);
    this.current = scene.add.graphics().setDepth(DEPTH.floor + 3);
    this.warning = scene.add.graphics().setDepth(DEPTH.shadow + 1);
    this.pools = ECHO_RELAYS.map(({ x, color }) =>
      scene.add.image(x, FLOOR - 28, "glow").setTint(color).setDisplaySize(186, 106)
        .setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.floor + 2).setAlpha(0.10),
    );
    this.labels = ECHO_RELAYS.map(({ x, color, name }) =>
      scene.add.text(x, FLOOR + 39, name.toUpperCase(), {
        fontFamily: FONT, fontSize: "13px", fontStyle: "800", color: hex(color),
        stroke: "#071217", strokeThickness: 3, letterSpacing: 1,
      }).setOrigin(0.5).setDepth(DEPTH.floor + 4),
    );
    this.drawStructure();
    this.drawDeck();
    this.update(0);
  }

  update(dt: number, run?: EchoArtState) {
    const rails = run?.rails ?? ECHO_RELAYS;
    if (this.rails !== rails) {
      this.rails = rails;
      this.drawDeck();
      rails.forEach(({ name, color }, index) => {
        this.labels[index].setText(name.toUpperCase()).setColor(hex(color));
        this.pools[index].setTint(color);
      });
    }
    this.age += dt;
    this.pulseAge += dt;
    const pending = run?.activeEcho;
    const released = run?.lastRelease;
    if (released && released.serial !== this.lastSerial) {
      this.lastSerial = released.serial;
      this.pulseAge = 0;
    }
    this.drawCurrent(pending, released, run);
    this.drawWarning(pending);
  }

  private drawStructure() {
    const g = this.structure;
    g.fillStyle(INK, 0.62).fillRect(-90, FLOOR - 61, GAME_WIDTH + 180, 70);
    for (const side of [-1, 1]) {
      const x = GAME_WIDTH / 2 + side * 565;
      const shape: Point[] = [
        [x - side * 23, FLOOR - 37], [x - side * 8, 264],
        [x - side * 92, 136], [x - side * 56, 56],
        [x + side * 22, 130], [x + side * 63, 254], [x + side * 47, FLOOR - 37],
      ];
      g.fillStyle(0x060e12, 0.84);
      polygon(g, shape).fillPath();
      g.lineStyle(2, COPPER, 0.28);
      polygon(g, shape, false).strokePath();
      g.lineStyle(1, GLASS, 0.41);
      polygon(g, [[x - side * 4, FLOOR - 64], [x + side * 8, 273], [x - side * 69, 139]], false).strokePath();
      for (let i = 0; i < 5; i++) {
        const y = 292 + i * 32;
        g.lineStyle(1, COPPER, 0.23).lineBetween(x + side * 12, y, x + side * 43, y - 15);
      }
    }

    g.lineStyle(1, GLASS, 0.26).lineBetween(-64, FLOOR - 61, GAME_WIDTH + 64, FLOOR - 61);
    for (let x = 106; x < GAME_WIDTH; x += 148) {
      g.fillStyle(0x101e23, 0.87);
      polygon(g, [[x - 41, FLOOR - 40], [x - 25, FLOOR - 55], [x + 20, FLOOR - 55], [x + 47, FLOOR - 40]]).fillPath();
      g.lineStyle(1, COPPER, 0.24);
      polygon(g, [[x - 38, FLOOR - 41], [x - 24, FLOOR - 53], [x + 18, FLOOR - 53], [x + 44, FLOOR - 41]], false).strokePath();
      g.fillStyle(GLASS, 0.38).fillRect(x - 10, FLOOR - 49, 25, 2);
    }
  }

  private drawDeck() {
    const g = this.deck.clear();
    g.fillStyle(0x071217, 0.84).fillRect(-70, FLOOR + 9, GAME_WIDTH + 140, 49);
    g.lineStyle(2, 0x0a2023, 0.9).lineBetween(-30, FLOOR - 8, GAME_WIDTH + 30, FLOOR - 8);
    g.lineStyle(2, 0x587a74, 0.69).lineBetween(-30, FLOOR + 12, GAME_WIDTH + 30, FLOOR + 12);
    g.lineStyle(1, COPPER, 0.60).lineBetween(-30, FLOOR + 16, GAME_WIDTH + 30, FLOOR + 16);
    g.lineStyle(1, GLASS, 0.35).lineBetween(-30, FLOOR + 56, GAME_WIDTH + 30, FLOOR + 56);
    for (let x = -24; x < GAME_WIDTH + 100; x += 72) {
      g.fillStyle(0x254149, 0.36);
      polygon(g, [[x, FLOOR + 20], [x + 66, FLOOR + 20], [x + 43, FLOOR + 52], [x - 26, FLOOR + 52]]).fillPath();
      g.lineStyle(1, 0x64857b, 0.25).lineBetween(x + 9, FLOOR + 25, x + 47, FLOOR + 25);
      g.fillStyle(COPPER, 0.42).fillCircle(x + 39, FLOOR + 46, 1.5);
    }
    for (const { x, color } of this.rails) {
      for (const side of [-1, 1]) {
        g.lineStyle(4, 0x122a31, 0.92);
        polygon(g, [
          [x + side * 18, FLOOR - 102], [x + side * 32, FLOOR - 83], [x + side * 32, FLOOR - 24], [x + side * 51, FLOOR + 1],
        ], false).strokePath();
        g.lineStyle(1, COPPER, 0.51);
        polygon(g, [
          [x + side * 19, FLOOR - 102], [x + side * 34, FLOOR - 84], [x + side * 34, FLOOR - 24], [x + side * 53, FLOOR + 1],
        ], false).strokePath();
      }
      g.fillStyle(0x081519, 0.94).fillEllipse(x, FLOOR, 122, 31);
      g.lineStyle(2, COPPER, 0.58).strokeEllipse(x, FLOOR, 122, 31);
      g.lineStyle(1, color, 0.73).strokeEllipse(x, FLOOR, 94, 24);
      g.fillStyle(0x060e15, 0.96);
      polygon(g, [[x - 76, FLOOR + 29], [x + 76, FLOOR + 29], [x + 64, FLOOR + 49], [x - 64, FLOOR + 49]]).fillPath();
      g.lineStyle(1, color, 0.52);
      polygon(g, [[x - 75, FLOOR + 29], [x + 75, FLOOR + 29], [x + 64, FLOOR + 49], [x - 64, FLOOR + 49]]).strokePath();
    }
  }

  private drawCurrent(pending: Echo | undefined, released: EchoArtState["lastRelease"], run?: EchoArtState) {
    const g = this.current.clear();
    const hero = this.scene.heroes[0];
    const light = WAVE_LIGHT[Math.min(this.scene.waveIndex, WAVE_LIGHT.length - 1)];
    const front = this.high ? 5 : 3;
    for (let i = 0; i < front; i++) {
      const x = ((this.age * 154 + i * 283) % (GAME_WIDTH + 160)) - 80;
      g.lineStyle(i % 2 ? 1 : 2, light, 0.47)
        .lineBetween(x - 55, FLOOR + 16 + (i % 2) * 40, x, FLOOR + 16 + (i % 2) * 40);
    }
    const elapsed = pending ? 1 - pending.remaining / pending.duration : 0;
    for (const [index, relay] of this.rails.entries()) {
      const { x, color, kind } = relay;
      const targeted = !!pending?.redirected && pending.x === x;
      const reachable = !!pending && !pending.redirected;
      const nearby = !!hero && !hero.dead && Math.abs(hero.x - x) < 70;
      const marked = run?.isRelayMarked(index);
      const harmonic = 0.5 + 0.5 * Math.sin(this.age * 3 + index * 1.45);
      const afterglow = released?.redirected && released.x === x ? Math.max(0, 1 - this.pulseAge * 1.9) : 0;
      const power = Math.min(1, (targeted ? 0.81 + elapsed * 0.19 : nearby && reachable ? 0.76 : reachable ? 0.50 : 0.27) + afterglow * 0.54);
      const y = FLOOR - 68 + Math.sin(this.age * 2.3 + index * 0.6) * 3;
      this.pools[index].setAlpha(0.055 + power * 0.27 + harmonic * 0.045).setY(y + 30);
      this.labels[index].alpha = 0.72 + power * 0.28;
      g.fillStyle(color, 0.08 + power * 0.13).fillEllipse(x, FLOOR - 1, 90 + harmonic * 10, 14 + harmonic * 3);
      g.lineStyle(targeted ? 2 : 1, color, 0.44 + power * 0.49).strokeEllipse(x, FLOOR - 2, 92 + power * 24, 24 + power * 6);
      g.lineStyle(1, color, 0.30 + power * 0.45).lineBetween(x, y + 18, x, FLOOR - 5);
      g.fillStyle(0x072128, 0.87);
      diamond(g, x, y, 17, 24).fillPath();
      g.lineStyle(2, color, 0.52 + power * 0.42);
      diamond(g, x, y, 17, 24).strokePath();
      g.lineStyle(1, WHITE, 0.44 + power * 0.51);
      this.drawGlyph(g, kind, x, y);

      const turn = this.age * (targeted ? 2.8 : 1.1) + index * 0.78;
      g.lineStyle(targeted ? 2 : 1, color, 0.52 + power * 0.37);
      arc(g, x, y, 31, turn, 1.33);
      arc(g, x, y, 31, turn + Math.PI, 1.33);
      g.lineStyle(1, WHITE, 0.19 + power * 0.37);
      arc(g, x, y, 27, -turn, 0.68);
      g.fillStyle(color, 0.56 + power * 0.38).fillCircle(x + Math.cos(turn) * 31, y + Math.sin(turn) * 31, 2.1);
      if (targeted) {
        g.lineStyle(2.5, WHITE, 0.89);
        arc(g, x, y, 39, -Math.PI / 2, elapsed * TAU);
      }
      if (run && run.railShiftRemaining > 0) {
        const progress = 1 - run.railShiftRemaining / RAIL_SHIFT_WARNING;
        g.lineStyle(3, 0xffa6bc, 0.84);
        arc(g, x, y, 42, -Math.PI / 2, progress * TAU);
        g.lineStyle(2, 0xffa6bc, 0.6).strokeEllipse(x, FLOOR - 1, 116 + harmonic * 14, 33);
      }
      if (marked) {
        const badgeX = x + 44;
        const badgeY = FLOOR + 39;
        g.fillStyle(0x0c282a, 1).fillCircle(badgeX, badgeY, 9);
        g.lineStyle(1, color, 0.86).strokeCircle(badgeX, badgeY, 9);
        g.lineStyle(1.5, WHITE, 0.94);
        polygon(g, [[badgeX - 4, badgeY], [badgeX - 1, badgeY + 3], [badgeX + 5, badgeY - 4]], false).strokePath();
      }
    }
  }

  private drawGlyph(g: Gfx, kind: Echo["kind"], x: number, y: number) {
    if (kind === "cut") {
      g.lineBetween(x - 7, y + 5, x + 8, y - 6).lineBetween(x - 3, y + 7, x + 7, y);
    } else if (kind === "lift") {
      for (const dy of [-3, 4]) polygon(g, [[x - 6, y + dy + 3], [x, y + dy - 3], [x + 6, y + dy + 3]], false).strokePath();
    } else {
      g.strokeCircle(x, y, 5).lineBetween(x - 9, y, x - 6, y).lineBetween(x + 6, y, x + 9, y);
    }
  }

  private drawWarning(pending?: Echo) {
    const g = this.warning.clear();
    if (!pending) return;
    const { x, y, dir, kind } = pending;
    const progress = Phaser.Math.Clamp(1 - pending.remaining / pending.duration, 0, 1);
    const color = ECHO_RELAYS.find((relay) => relay.kind === kind)?.color ?? WHITE;
    const brightness = 0.24 + progress * 0.48;
    if (kind === "burst") {
      const { radius } = ECHO_SHAPES.burst;
      g.fillStyle(color, 0.045 + progress * 0.03).fillCircle(x, y, radius);
      g.lineStyle(1.5, color, brightness).strokeCircle(x, y, radius);
      g.lineStyle(2.5, color, 0.67 + progress * 0.24);
      arc(g, x, y, radius + 4, -Math.PI / 2, progress * TAU);
      for (let i = 0; i < 6; i++) {
        const angle = this.age * -1.5 + i * TAU / 6;
        const r = radius * (0.42 + 0.45 * (1 - progress));
        g.fillStyle(color, brightness).fillCircle(x + Math.cos(angle) * r, y + Math.sin(angle) * r, 2.4);
      }
    } else {
      const [left, top, width, height] = kind === "cut"
        ? [x - (dir > 0 ? ECHO_SHAPES.cut.back : ECHO_SHAPES.cut.reach), y - ECHO_SHAPES.cut.height / 2,
          ECHO_SHAPES.cut.back + ECHO_SHAPES.cut.reach, ECHO_SHAPES.cut.height]
        : [x - ECHO_SHAPES.lift.width / 2, y - ECHO_SHAPES.lift.height, ECHO_SHAPES.lift.width, ECHO_SHAPES.lift.height];
      g.fillStyle(color, 0.038 + progress * 0.03).fillRect(left, top, width, height);
      g.lineStyle(1.5, color, brightness).strokeRect(left, top, width, height);
      if (kind === "cut") {
        g.fillStyle(color, 0.55 + progress * 0.39).fillRect(dir > 0 ? left : left + width * (1 - progress), top + height, width * progress, 3);
        for (let i = 0; i < 4; i++) {
          const cx = left + width * (0.15 + i * 0.23);
          g.lineStyle(1, color, brightness * 0.67);
          polygon(g, [[cx - 8 * dir, y - 8], [cx + 8 * dir, y], [cx - 8 * dir, y + 8]], false).strokePath();
        }
      } else {
        g.fillStyle(color, brightness).fillRect(left, y - height * progress, 3, height * progress);
        g.fillStyle(color, brightness).fillRect(left + width - 3, y - height * progress, 3, height * progress);
        for (let i = 0; i < 3; i++) {
          const ey = y - 18 - ((this.age * 68 + i * 88) % (height - 32));
          g.lineStyle(1, color, brightness * 0.72);
          polygon(g, [[x - 16, ey + 6], [x, ey - 6], [x + 16, ey + 6]], false).strokePath();
        }
      }
    }
  }

  destroy() {
    this.structure.destroy();
    this.deck.destroy();
    this.current.destroy();
    this.warning.destroy();
    this.pools.forEach((pool) => pool.destroy());
    this.labels.forEach((label) => label.destroy());
  }
}
