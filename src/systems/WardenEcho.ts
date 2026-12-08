import Phaser from "phaser";
import { DEPTH } from "../config/constants";
import { ECHO_DIFFICULTIES, ECHO_RELAYS } from "../config/echo";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import type { EchoWarden } from "./EchoRun";
import type { BossCameraDanger } from "./BossCameraMotion";
import { sfx } from "./sfx";

type Signal = "low" | "column" | "high" | "collapse";
type Beat = { signal: Signal; x: number; altX?: number; dir: number; windup: number; active: number; damage: number };
const COLORS = { low: 0xffb775, column: 0xf493ec, high: 0x68eaff, collapse: 0xff627e };
const HINT = { low: "NHẢY QUA TÀU BÓNG", column: "RỜI CỘT SÁNG", high: "Ở SÁT SÀN", collapse: "VÀO TRẠM XANH" };
const SAFE_RAIL_HALF_WIDTH = 72;
const BODY = {
  low: { top: 79, bottom: 0, half: 69 },
  column: { top: 480, bottom: 0, half: 104 },
  high: { top: 343, bottom: 211, half: 84 },
  collapse: { top: 540, bottom: 0, half: 146 },
};

export class WardenEcho {
  private readonly hazard: Phaser.GameObjects.Graphics;
  private readonly ghosts: Phaser.GameObjects.Image[];
  private readonly struck = new Set<Hero>();
  private beats: Beat[] = [];
  private elapsed = 0;
  private beatIndex = 0;

  constructor(private readonly scene: GameScene, private readonly boss: EchoWarden,
    private readonly pose: (state: "windup" | "active" | "recover", time: number, signal?: Signal) => void) {
    this.hazard = scene.add.graphics().setDepth(DEPTH.shadow + 2);
    this.ghosts = [0, 1, 2].map((i) =>
      scene.add.image(0, 0, boss.sprite.texture.key).setOrigin(0.5, 1).setDepth(DEPTH.enemy - 2 - i)
        .setBlendMode(Phaser.BlendModes.ADD).setVisible(false),
    );
  }

  private get beat() { return this.beats[this.beatIndex]; }
  get running() { return !!this.beat; }
  get charging() { return !!this.beat && this.elapsed < this.beat.windup; }
  get windupRemaining() { return Math.max(0, this.windupDuration - this.elapsed); }
  get progress() { return this.beat ? Phaser.Math.Clamp(this.elapsed / this.beat.windup, 0, 1) : 0; }
  get windupDuration() { return this.beat?.windup ?? 0; }
  get cameraDanger(): BossCameraDanger | undefined {
    const beat = this.beat;
    if (!beat) return undefined;
    if (beat.signal === "low" || beat.signal === "high") {
      return { zones: [{ left: this.scene.arenaMin, right: this.scene.arenaMax }] };
    }
    const { half } = BODY[beat.signal];
    const zones = [{ left: beat.x - half, right: beat.x + half }];
    if (beat.altX !== undefined) zones.push({ left: beat.altX - half, right: beat.altX + half });
    const safe = this.safeRail(beat);
    return { zones, safe: safe && { left: safe.x - SAFE_RAIL_HALF_WIDTH, right: safe.x + SAFE_RAIL_HALF_WIDTH } };
  }

  private safeRail(beat: Beat) {
    return beat.altX === undefined ? undefined : ECHO_RELAYS.find((rail) => rail.x !== beat.x && rail.x !== beat.altX);
  }

  get warning() {
    if (!this.beat) return "";
    const sequence = this.beats.length > 1 ? ` ${this.beatIndex + 1}/${this.beats.length}` : "";
    const title = this.beat.signal === "collapse" ? "VỌNG ÂM SẬP GA" : this.boss.phaseSpec.signature[0].name.toUpperCase();
    return `${title}${sequence} · ${HINT[this.beat.signal]}`;
  }

  start(hero: Hero) {
    const { boss, scene } = this;
    const dir = boss.cx < (scene.arenaMin + scene.arenaMax) / 2 ? 1 : -1;
    const { warning, damage: baseDamage } = boss.phaseSpec.signature[0];
    const damage = baseDamage * ECHO_DIFFICULTIES[scene.echoDifficulty].damage;
    const sweep = (signal: "low" | "high", direction: number, windup: number): Beat => ({
      signal, x: direction > 0 ? scene.arenaMin : scene.arenaMax, dir: direction, windup, active: 0.72, damage,
    });
    if (boss.phase === 2) {
      const first = ECHO_RELAYS.reduce((best, relay) => Math.abs(relay.x - hero.cx) < Math.abs(best.x - hero.cx) ? relay : best);
      const second = first.x <= 640 ? ECHO_RELAYS[2] : ECHO_RELAYS[0];
      this.beats = [first, second].map((relay, index) => ({
        signal: "column", x: relay.x, dir, windup: index === 0 ? warning : 0.79, active: 0.27, damage,
      }));
    } else {
      this.beats = [sweep("low", dir, warning)];
      if (boss.phase === 3) {
        this.beats.push(sweep("high", -dir, 0.89));
        if (scene.echoDifficulty === "nightmare") this.beats.push({ signal: "collapse", x: 0, dir, windup: 1.28, active: 0.35, damage: damage + 5 });
      }
    }
    this.beatIndex = 0;
    this.beginBeat();
  }

  update(dt: number) {
    const beat = this.beat;
    if (!beat) return;
    const before = this.elapsed;
    this.elapsed += dt;
    if (before < beat.windup && this.elapsed >= beat.windup) {
      this.pose("active", beat.active, beat.signal);
      this.boss.impulse(1.18, 0.83);
      sfx.echoRelease(beat.signal === "low" ? "cut" : beat.signal === "high" ? "lift" : "burst", true, true, beat.dir);
      if (beat.signal === "collapse") {
        for (const x of [beat.x, beat.altX!]) this.scene.fx.pillar(x, COLORS.collapse, 1.8, 1.15, 460);
        this.scene.fx.shake(0.012, 230);
      }
    }
    if (!this.charging) this.strike(beat, this.position(beat, before), this.position(beat, this.elapsed));
    if (this.elapsed >= beat.windup + beat.active) {
      this.beatIndex += 1;
      if (this.beat) this.beginBeat();
      else {
        this.clear();
        this.pose("recover", 1.02);
      }
    } else this.draw(beat);
  }

  private beginBeat() {
    const beat = this.beat;
    if (beat.signal === "collapse") {
      const hero = this.scene.heroes.find((h) => !h.dead);
      const safe = hero && hero.cx < ECHO_RELAYS[1].x ? ECHO_RELAYS[2] : ECHO_RELAYS[0];
      const closed = ECHO_RELAYS.filter((rail) => rail !== safe);
      beat.x = closed[0].x;
      beat.altX = closed[1].x;
    }
    this.elapsed = 0;
    this.struck.clear();
    this.boss.vx = 0;
    this.pose("windup", beat.windup, beat.signal);
    sfx.campaignBoss(this.boss.profile.note, "signature");
    this.draw(beat);
  }

  private position(beat: Beat, time: number) {
    if (beat.signal === "column" || beat.signal === "collapse") return beat.x;
    const { arenaMin, arenaMax } = this.scene;
    const half = BODY[beat.signal].half;
    const progress = Phaser.Math.Clamp((time - beat.windup) / beat.active, 0, 1);
    return beat.x + beat.dir * ((arenaMax - arenaMin + half * 2) * progress - half);
  }

  private strike(beat: Beat, from: number, to: number) {
    const { groundY } = this.scene;
    const { top, bottom, half } = BODY[beat.signal];
    const area = new Phaser.Geom.Rectangle(Math.min(from, to) - half, groundY - top, Math.abs(to - from) + half * 2, top - bottom);
    const second = beat.altX === undefined ? undefined : new Phaser.Geom.Rectangle(beat.altX - half, area.y, half * 2, area.height);
    for (const hero of this.scene.heroes) {
      if (hero.dead || this.struck.has(hero)) continue;
      const bounds = hero.bounds();
      if (!Phaser.Geom.Intersects.RectangleToRectangle(area, bounds) &&
        !(second && Phaser.Geom.Intersects.RectangleToRectangle(second, bounds))) continue;
      this.struck.add(hero);
      this.scene.dealDamage(this.boss, hero, {
        damage: beat.damage, color: COLORS[beat.signal], heavy: true, dir: beat.dir, knock: 360, launch: 220,
      });
    }
  }

  private draw(beat: Beat) {
    const { arenaMin, arenaMax, groundY } = this.scene;
    const { top, bottom, half } = BODY[beat.signal];
    const column = beat.signal === "column" || beat.signal === "collapse";
    const y = groundY - top, h = top - bottom, color = COLORS[beat.signal];
    const x = this.position(beat, this.elapsed);
    const left = column ? x - half : arenaMin;
    const width = column ? half * 2 : arenaMax - arenaMin;
    const g = this.hazard.clear();
    if (beat.altX !== undefined) {
      const safe = this.safeRail(beat);
      if (safe) {
        g.fillStyle(0x60ffd2, 0.15).fillRect(safe.x - SAFE_RAIL_HALF_WIDTH, groundY - 18, SAFE_RAIL_HALF_WIDTH * 2, 18);
        g.lineStyle(2, 0x91ffdf, 0.87).strokeRect(safe.x - SAFE_RAIL_HALF_WIDTH, groundY - 18, SAFE_RAIL_HALF_WIDTH * 2, 18);
      }
      g.fillStyle(color, this.charging ? 0.10 + this.progress * 0.18 : 0.43).fillRect(beat.altX - half, y, half * 2, h);
      g.lineStyle(2, color, 0.84).strokeRect(beat.altX - half, y, half * 2, h);
      g.fillStyle(color, 0.92).fillRect(beat.altX - half, y + h - 6, half * 2 * this.progress, 5);
    }
    if (this.charging) {
      const p = this.progress;
      g.fillStyle(color, 0.065 + p * 0.12).fillRect(left, y, width, h);
      g.lineStyle(2, color, 0.6 + p * 0.36).strokeRect(left, y, width, h);
      g.fillStyle(color, 0.91).fillRect(left, y + h - 6, width * p, 5);
      for (let at = left + 24; at < left + width - 22; at += 50) {
        const base = y + h * 0.54;
        g.lineStyle(2, color, 0.22 + p * 0.40).beginPath()
          .moveTo(at - 10 * beat.dir, base - 9).lineTo(at, base).lineTo(at - 10 * beat.dir, base + 9).strokePath();
      }
    } else {
      const fade = column ? 1 - (this.elapsed - beat.windup) / beat.active : 1;
      g.fillStyle(color, 0.26 * fade).fillRect(x - half, y, half * 2, h);
      g.lineStyle(3, color, 0.82 * fade).strokeRect(x - half, y, half * 2, h);
      g.lineStyle(2, 0xfff7db, 0.65 * fade).lineBetween(x, y, x, y + h);
      if (!column) {
        g.lineStyle(3, color, 0.41).lineBetween(x - beat.dir * 260, y + h * 0.6, x, y + h * 0.6);
        g.lineStyle(2, color, 0.38).lineBetween(x - beat.dir * 185, y + h * 0.82, x, y + h * 0.82);
      }
    }
    const size = this.boss.sprite.displayHeight / this.boss.sprite.height * (column ? 0.84 : 0.71);
    this.ghosts.forEach((ghost, i) => {
      const ghostX = column ? (i === 1 ? beat.altX ?? x : x)
        : this.charging ? beat.x + beat.dir * 72 : x - beat.dir * i * 61;
      ghost.setVisible(!column || i === 0 || (i === 1 && beat.altX !== undefined)).setPosition(ghostX, y + h + (column ? -22 : 56))
        .setTintFill(color).setFlipX(beat.dir < 0).setScale(size * (column ? 1 : 0.95), size)
        .setAlpha(this.charging ? Math.max(0, 0.14 + this.progress * 0.19 - (column ? 0 : i * 0.19)) : 0.69 - i * 0.23);
    });
  }

  clear() {
    this.beats = [];
    this.beatIndex = 0;
    this.hazard.clear();
    this.ghosts.forEach((ghost) => ghost.setVisible(false));
    this.struck.clear();
  }

  destroy() {
    this.hazard.destroy();
    this.ghosts.forEach((ghost) => ghost.destroy());
  }
}
