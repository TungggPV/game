import Phaser from "phaser";
import { DEPTH, GAME_HEIGHT, GAME_WIDTH, GROUND_Y } from "../config/constants";
import { RIFT_ACCENT, RIFT_WAVES } from "../config/rift";
import type { GameScene } from "../scenes/GameScene";
import { sfx } from "./sfx";

const STRIKE_WARNING = 1.3;
const STRIKE_RADIUS = 68;
const STRIKE_HEIGHT = 243;
const FLOOR_Y = GROUND_Y - 1;

export class RiftArena {
  private readonly boundary: Phaser.GameObjects.Graphics;
  private readonly strikeMark: Phaser.GameObjects.Graphics;
  private readonly blooms: [Phaser.GameObjects.Image, Phaser.GameObjects.Image];
  private inset = 20;
  private previousInset = 20;
  private targetInset = 20;
  private elapsed = 0;
  private nextStrike = Infinity;
  private strike?: { x: number; time: number };

  constructor(private readonly scene: GameScene) {
    this.boundary = scene.add.graphics().setDepth(DEPTH.shadow + 1);
    this.strikeMark = scene.add.graphics().setDepth(DEPTH.shadow + 2);
    const bloom = () => scene.add.image(0, 0, "glow").setTint(RIFT_ACCENT)
      .setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.floor + 3).setDisplaySize(156, 285);
    this.blooms = [bloom(), bloom()];
    this.applyBounds();
    this.drawBoundary();
  }

  startWave(index: number) {
    this.previousInset = this.inset;
    this.targetInset = RIFT_WAVES[index].inset;
    this.elapsed = 0;
    this.nextStrike = index >= 2 ? (index === 4 ? 9.5 : 7.5) : Infinity;
    this.clearStrike();
  }

  stopWave() {
    this.clearStrike();
  }

  update(dt: number) {
    if (this.scene.phase !== "fight") return;
    this.elapsed += dt;
    const t = Math.min(1, this.elapsed / 15);
    this.inset = Phaser.Math.Linear(this.previousInset, this.targetInset, t * t * (3 - 2 * t));
    this.applyBounds();
    this.drawBoundary();

    if (this.strike) {
      this.strike.time -= dt;
      if (this.strike.time <= 0) {
        this.releaseStrike(this.strike.x);
        this.clearStrike();
      } else {
        this.drawStrike(this.strike.x, 1 - this.strike.time / STRIKE_WARNING);
      }
      return;
    }

    this.nextStrike -= dt;
    const hero = this.scene.heroes[0];
    if (this.nextStrike > 0 || !hero || hero.dead) return;
    const edge = this.inset + STRIKE_RADIUS + 18;
    const x = Phaser.Math.Clamp(hero.x, edge, GAME_WIDTH - edge);
    this.strike = { x, time: STRIKE_WARNING };
    this.nextStrike = this.scene.waveIndex === 4 ? 11 : 7.6;
    this.drawStrike(x, 0);
    sfx.warn();
  }

  private applyBounds() {
    this.scene.arenaMin = this.inset;
    this.scene.arenaMax = GAME_WIDTH - this.inset;
  }

  private drawBoundary() {
    const art = this.boundary.clear();
    const time = this.elapsed;
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    for (const direction of [1, -1]) {
      const isLeft = direction === 1;
      const x = isLeft ? this.inset : GAME_WIDTH - this.inset;
      art.fillStyle(0x100222, 0.55);
      art.fillRect(isLeft ? 0 : x, 0, this.inset, GAME_HEIGHT);
      art.fillStyle(0x5b22a3, 0.19 + 0.08 * pulse);
      art.fillRect(isLeft ? x - 16 : x, 0, 16, FLOOR_Y + 40);
      art.lineStyle(1, 0xe5b7ff, 0.8).lineBetween(x, 68, x, FLOOR_Y + 18);
      art.lineStyle(2, RIFT_ACCENT, 0.32).lineBetween(x - direction * 6, 118, x - direction * 6, FLOOR_Y + 28);
      for (let i = 0; i < 10; i++) {
        const y = 130 + ((i * 48 - time * 36 + 48000) % 450);
        const jag = (5 + 5 * Math.sin(time * 2 + i * 2.1)) * direction;
        art.fillStyle(0xe0d3ff, i % 3 === 0 ? 0.73 : 0.37)
          .fillTriangle(x, y, x - direction * 13, y + 13, x + jag, y + 4);
      }
      art.fillStyle(RIFT_ACCENT, 0.38).fillEllipse(x, FLOOR_Y + 5, 78, 11);
      art.fillStyle(0xf3d4ff, 0.86).fillEllipse(x, FLOOR_Y + 4, 34, 2);
      this.blooms[isLeft ? 0 : 1].setPosition(x, FLOOR_Y - 92).setAlpha(0.35 + 0.08 * pulse);
    }
  }

  private drawStrike(x: number, progress: number) {
    const art = this.strikeMark.clear();
    art.fillStyle(0xbf428b, 0.13 + progress * 0.1).fillRect(x - STRIKE_RADIUS, FLOOR_Y - STRIKE_HEIGHT, STRIKE_RADIUS * 2, STRIKE_HEIGHT);
    art.fillStyle(0xd45ba8, 0.35).fillEllipse(x, FLOOR_Y + 2, STRIKE_RADIUS * 2, 27);
    art.lineStyle(2, 0xff9fc7, 0.85).strokeEllipse(x, FLOOR_Y + 2, STRIKE_RADIUS * 2, 27);
    art.fillStyle(0xffdef0, 0.9).fillRect(x - STRIKE_RADIUS, FLOOR_Y + 19, STRIKE_RADIUS * 2 * progress, 2);
    const height = STRIKE_HEIGHT * progress;
    art.lineStyle(1 + progress * 2, 0xffd5fb, 0.35 + progress * 0.55).lineBetween(x, FLOOR_Y, x, FLOOR_Y - height);
  }

  private releaseStrike(x: number) {
    const { fx } = this.scene;
    fx.lightning(x - 14, FLOOR_Y - STRIKE_HEIGHT, x, FLOOR_Y, 0xf4adff, 2.2, 3, 270);
    fx.pillar(x, RIFT_ACCENT, 1.05, 1.2, 360);
    fx.ring(x, FLOOR_Y, RIFT_ACCENT, 116, 410, 0.23);
    fx.shake(0.004, 145);
    sfx.boom();
    for (const hero of this.scene.heroes) {
      if (hero.dead || Math.abs(hero.x - x) > STRIKE_RADIUS || hero.y < FLOOR_Y - STRIKE_HEIGHT) continue;
      this.scene.dealDamage(undefined, hero, {
        damage: 22, dir: Math.sign(hero.x - x) || 1, knock: 220, launch: 350, color: RIFT_ACCENT,
      });
    }
  }

  private clearStrike() {
    this.strike = undefined;
    this.strikeMark.clear();
  }

  destroy() {
    this.boundary.destroy();
    this.strikeMark.destroy();
    this.blooms.forEach((image) => image.destroy());
  }
}
