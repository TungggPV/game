import Phaser from "phaser";
import { DEPTH, FONT, hex } from "../config/constants";
import { CampaignBoss } from "../entities/CampaignBoss";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import { isMobileUi } from "./controls";
import { sfx } from "./sfx";

export const CIRCUIT_COLOR = 0x72f3df;
export const CIRCUIT_CAPACITY = 3;
export const CIRCUIT_EXIT_HITS = 2;
const OVERLOAD = { main: 0xffa04d, light: 0xffe5bb, dark: 0x753527 };
const RECOVERY = { main: CIRCUIT_COLOR, light: 0xd4fff3, dark: 0x165556 };
const DANGER = 0xff5d88;
const REACH = 56;
const EXIT_REACH = 92;
const READY_WINDOW = 0.32;
const SURGE_SPLIT = 40;
const PROFILES = [
  { pattern: "floor", interval: 6.8, windup: 1.55, halfWidth: 104 },
  { pattern: "alternate", interval: 6.1, windup: 1.48, halfWidth: 112 },
  { pattern: "twin", interval: 5.9, windup: 1.44, halfWidth: 96 },
  { pattern: "tracking", interval: 5.7, windup: 1.60, halfWidth: 104 },
  { pattern: "cross", interval: 5.4, windup: 1.42, halfWidth: 110 },
] as const;

type Level = typeof PROFILES[number];
type Band = { x: number; aerial: boolean };
type Surge = { remaining: number; duration: number; bands: Band[]; target: Hero; tracks: boolean };
type Discharge = "recovery" | "overload";

export class CampaignCircuit {
  charge = 0;
  heat = 0;
  waveHits = 0;
  totalHits = 0;
  totalCatches = 0;
  shortcuts = 0;
  private active = false;
  private waveHasBoss = false;
  private level: Level = PROFILES[0];
  private age = 0;
  private countdown = 0;
  private surgeCount = 0;
  private surge?: Surge;
  private recoveryX = 0;
  private overloadX = 0;
  private exitX = 0;
  private readonly pairs = new Set<number>();
  private readonly catchingDashes = new Set<Hero>();
  private readonly art: Phaser.GameObjects.Graphics;
  private readonly sparkArt: Phaser.GameObjects.Graphics;
  private readonly recoveryLabel: Phaser.GameObjects.Text;
  private readonly overloadLabel: Phaser.GameObjects.Text;
  private readonly exitLabel: Phaser.GameObjects.Text;
  private readonly warningLabels: Phaser.GameObjects.Text[];

  constructor(private readonly scene: GameScene) {
    this.art = scene.add.graphics().setDepth(DEPTH.floor + 3);
    this.sparkArt = scene.add.graphics().setDepth(DEPTH.fx - 2);
    const label = (caption: string, size = 16) => scene.add.text(0, 0, caption, {
      fontFamily: FONT, fontStyle: "900", fontSize: `${size}px`,
      color: "#f1fff9", stroke: "#080b20", strokeThickness: 4,
    }).setOrigin(0.5).setDepth(DEPTH.text).setVisible(false);
    this.recoveryLabel = label("HỒI GIÁP  −NHIỆT");
    this.overloadLabel = label("QUÁ TẢI  +NHIỆT");
    this.exitLabel = label("LỐI TẮT  →", 20);
    this.warningLabels = [label(""), label("")];
  }

  get live() { return this.active && this.scene.phase === "fight"; }
  get ready() { return this.charge >= CIRCUIT_CAPACITY; }
  get exitReady() { return this.active && !this.waveHasBoss && this.waveHits >= CIRCUIT_EXIT_HITS; }
  get color() { return this.surge ? DANGER : this.ready ? OVERLOAD.main : CIRCUIT_COLOR; }
  get status() {
    if (this.surge) {
      const band = this.surge.bands[0];
      if (this.surge.remaining <= READY_WINDOW) return "LƯỚT TRONG VÙNG SÁNG ĐỂ HÚT XUNG";
      if (this.surge.bands.length > 1) return "XUNG ĐÔI · ĐỌC VÙNG CẢNH BÁO";
      return band.aerial ? "XUNG TRẦN · Ở THẤP ĐỂ NÉ" : "XUNG SÀN · NHẢY HOẶC RA KHỎI VÙNG";
    }
    if (this.exitReady) return "VÀO CỔNG PHẢI ĐỂ RÚT QUA ĐỢT";
    if (this.ready) return "LƯỚT QUA CỔNG XANH HOẶC CAM";
    return isMobileUi() ? "ĐỔI ĐÒN ĐÁNH / CHIÊU 1 / CHIÊU 2 ĐỂ NẠP" : "ĐỔI ĐÒN J / K / L TRÚNG CÙNG MỤC TIÊU ĐỂ NẠP";
  }

  begin() {
    this.clear();
    const s = this.scene;
    if ((s.mode !== "solo" && s.mode !== "coop") || s.campaignBossTrial) return;
    this.active = true;
    this.waveHasBoss = !!s.campaignBossProfile;
    this.level = PROFILES[s.stageIndex];
    this.surgeCount = s.waveIndex;
    this.countdown = s.stageIndex === 0 && s.waveIndex === 0 ? 3.35 : 3.85;
    const reverse = (s.stageIndex + s.waveIndex) % 2 !== 0;
    const left = s.arenaMin + 238;
    const right = s.arenaMax - 253;
    this.recoveryX = reverse ? left : right;
    this.overloadX = reverse ? right : left;
    this.exitX = s.arenaMax - 94;
    if (s.stageIndex === 0 && s.waveIndex === 0) {
      s.events.emit("banner", "ĐẢO MẠCH", "Đổi đòn để nạp · Đầy xung thì lướt qua một cổng", CIRCUIT_COLOR);
    }
  }

  onPair(serial: number) {
    if (!this.live || this.pairs.has(serial)) return;
    this.pairs.add(serial);
    if (this.ready) return;
    this.charge += 1;
    if (this.ready) this.charged();
  }

  private charged() {
    this.scene.events.emit("toast", "Đầy xung · Cổng cam quét địch, nhưng xung sau đến nhanh hơn");
    sfx.circuit("ready");
  }

  update(dt: number) {
    if (!this.live) return;
    if (!this.scene.anyHeroAlive()) {
      this.clear();
      return;
    }
    this.age += dt;
    for (const hero of this.catchingDashes) {
      if (!hero.dodging) this.catchingDashes.delete(hero);
    }
    this.advanceSurge(dt);
    for (const hero of this.scene.heroes) {
      if (!this.ready) break;
      if (hero.dead || !hero.dodging || this.catchingDashes.has(hero) || this.scene.groundY - hero.y > 110) continue;
      if (this.crosses(hero, this.recoveryX)) this.discharge(hero, "recovery");
      else if (this.crosses(hero, this.overloadX)) this.discharge(hero, "overload");
    }
    const survivors = this.scene.heroes.filter((hero) => !hero.dead);
    if (this.exitReady && survivors.length && survivors.every((hero) => this.atExit(hero))) {
      if (this.scene.exitCircuitWave()) {
        this.shortcuts += 1;
        return;
      }
    }
    this.draw();
  }

  private crosses(hero: Hero, x: number) {
    return Math.min(hero.prevX, hero.x) <= x + REACH && Math.max(hero.prevX, hero.x) >= x - REACH;
  }

  private atExit(hero: Hero) {
    return hero.y > this.scene.groundY - 68 && Math.abs(hero.x - this.exitX) <= EXIT_REACH;
  }

  private advanceSurge(dt: number) {
    const surge = this.surge;
    if (surge) {
      surge.remaining -= dt;
      if (surge.tracks && surge.remaining > 0.49 && !surge.target.dead) {
        const primary = surge.bands[0];
        const goal = this.clampX(surge.target.x);
        primary.x = Phaser.Math.Linear(primary.x, goal, Math.min(1, dt * 4.6));
      }
      if (surge.remaining > 0) return;
      this.surge = undefined;
      this.countdown = this.level.interval - this.heat * 0.84;
      this.resolveSurge(surge);
      return;
    }
    this.countdown -= dt;
    if (this.countdown > 0) return;
    const alive = this.scene.heroes.filter((hero) => !hero.dead);
    if (alive.length === 0 || this.scene.aliveEnemies().length === 0) return;
    const target = alive[this.surgeCount % alive.length];
    const { pattern } = this.level;
    const aerial = (pattern === "alternate" || pattern === "cross") && this.surgeCount % 2 === 1;
    const x = this.clampX(target.x);
    const bands: Band[] = [{ x, aerial }];
    if (pattern === "twin" || pattern === "cross" || this.heat === 3) {
      const offset = x < (this.scene.arenaMin + this.scene.arenaMax) / 2 ? 255 : -255;
      bands.push({ x: this.clampX(x + offset), aerial: pattern === "cross" ? !aerial : aerial });
    }
    this.surgeCount += 1;
    const duration = this.level.windup;
    this.surge = { remaining: duration, duration, bands, target, tracks: pattern === "tracking" };
    sfx.circuit("warning");
  }

  private clampX(x: number) {
    const inset = this.level.halfWidth + 20;
    return Phaser.Math.Clamp(x, this.scene.arenaMin + inset, this.scene.arenaMax - inset);
  }

  private resolveSurge({ bands }: Surge) {
    const s = this.scene;
    const { fx } = s;
    let caught = false;
    for (const hero of s.heroes) {
      if (hero.dead) continue;
      const altitude = s.groundY - hero.y;
      const contact = bands.some(({ x, aerial }) =>
        Math.abs(hero.x - x) <= this.level.halfWidth && (aerial ? altitude > SURGE_SPLIT : altitude <= SURGE_SPLIT));
      if (!contact) continue;
      if (hero.dodging) {
        this.catchingDashes.add(hero);
        this.totalCatches += 1;
        if (hero.registerPerfectDodge()) s.onPerfectDodge(hero);
        else hero.cooldowns.dash = 0;
        caught = true;
        fx.shockRing(hero.x, hero.cy, 170, CIRCUIT_COLOR, 360);
        fx.label(hero.x, hero.cy - 67, "HÚT XUNG", "#bcfff2");
      } else {
        s.dealDamage(undefined, hero, {
          damage: 17 + 2 * s.stageIndex, dir: 0, launch: 300, knock: 0, color: DANGER,
        });
      }
    }
    for (const { x, aerial } of bands) {
      const y = s.groundY - (aerial ? 126 : 25);
      fx.lightning(x - this.level.halfWidth, y, x + this.level.halfWidth, y, caught ? CIRCUIT_COLOR : DANGER, 1.25, 2, 220);
      fx.ring(x, y + 10, caught ? CIRCUIT_COLOR : DANGER, this.level.halfWidth * 1.9, 320, 0.29);
    }
    if (!caught) {
      sfx.circuit("strike");
      return;
    }
    const alreadyReady = this.ready;
    this.charge = CIRCUIT_CAPACITY;
    sfx.circuit("catch");
    if (!alreadyReady) this.charged();
  }

  private discharge(hero: Hero, mode: Discharge) {
    const s = this.scene;
    const { fx } = s;
    const overload = mode === "overload";
    const palette = overload ? OVERLOAD : RECOVERY;
    const origin = overload ? this.overloadX : this.recoveryX;
    this.charge = 0;
    this.heat = Phaser.Math.Clamp(this.heat + (overload ? 1 : -1), 0, 3);
    if (overload) {
      fx.lightning(origin, s.groundY - 64, this.recoveryX, s.groundY - 64, palette.light, 2.1, 3, 335);
      fx.lightning(origin, s.groundY - 25, this.recoveryX, s.groundY - 25, palette.main, 1.3, 2, 265);
      fx.dualImpactFlash(palette.light, palette.main, 175);
      fx.shake(0.009, 180);
    } else {
      for (const ally of s.heroes) {
        if (ally.dead || Math.abs(ally.x - origin) > 215) continue;
        ally.heal(Math.round(ally.maxHp * 0.085));
        ally.gainEnergy(9);
      }
      fx.pillar(origin, palette.main, 1.7, 0.65, 480);
    }
    fx.shockRing(origin, s.groundY - 35, overload ? 175 : 245, palette.main, 420);
    sfx.circuit(mode);

    const left = Math.min(this.overloadX, this.recoveryX) - 102;
    const right = Math.max(this.overloadX, this.recoveryX) + 102;
    let connected = false;
    for (const enemy of s.aliveEnemies()) {
      if (enemy.dead || enemy.invuln > 0) continue;
      const inRange = overload
        ? enemy.x >= left && enemy.x <= right && enemy.y >= s.groundY - 180
        : Math.abs(enemy.x - origin) <= 215 && enemy.y >= s.groundY - 140;
      if (!inRange) continue;
      const counter = overload && enemy instanceof CampaignBoss ? enemy.onCircuitPulse(hero) : undefined;
      if (counter) s.combatSys.flow.reportBossFinisher(hero, counter);
      const dealt = s.dealDamage(hero, enemy, {
        damage: overload ? (enemy.isBoss ? 62 : 92) : 28,
        dir: Math.sign(enemy.x - origin) || hero.facing,
        knock: overload ? 260 : 160, heavy: overload, suppressImpactSound: true,
        postureMult: overload ? 1.2 : 1.6, color: palette.main,
      });
      if (dealt > 0 || counter) {
        connected = true;
        fx.shards(enemy.cx, enemy.cy, palette, 7, 470);
      }
    }
    if (!connected) {
      if (overload) s.events.emit("toast", "Quá tải hụt · Dụ địch vào giữa hai cổng");
      return;
    }
    const wasOpen = this.exitReady;
    this.waveHits += 1;
    this.totalHits += 1;
    s.score += overload ? 560 + this.heat * 130 : 300;
    s.pendingCoins += overload ? 4 : 2;
    s.combatSys.addStyle(overload ? 115 : 68, mode);
    if (!wasOpen && this.exitReady) {
      s.events.emit("toast", "Lối tắt mở · Vào cổng bên phải để qua đợt");
      fx.pillar(this.exitX, CIRCUIT_COLOR, 1.5, 0.9, 550);
      sfx.extractionReady();
    }
  }

  private draw() {
    const g = this.art.clear();
    const light = this.sparkArt.clear();
    const y = this.scene.groundY;
    const pulse = 0.5 + Math.sin(this.age * 7) * 0.5;
    this.drawGate(g, this.recoveryLabel, this.recoveryX, RECOVERY.main, pulse);
    this.drawGate(g, this.overloadLabel, this.overloadX, OVERLOAD.main, 1 - pulse);

    if (this.ready) {
      const left = Math.min(this.overloadX, this.recoveryX);
      const right = Math.max(this.overloadX, this.recoveryX);
      g.lineStyle(1, OVERLOAD.main, 0.48).lineBetween(left, y - 13, right, y - 13);
      for (let x = left + 38; x < right; x += 42) g.fillStyle(OVERLOAD.light, 0.55).fillRect(x, y - 17, 9, 3);
      g.lineStyle(2, RECOVERY.main, 0.48).strokeEllipse(this.recoveryX, y - 2, 430, 24);
    }
    this.exitLabel.setVisible(this.exitReady);
    if (this.exitReady) {
      g.fillStyle(CIRCUIT_COLOR, 0.17 + pulse * 0.09).fillRoundedRect(this.exitX - 54, y - 150, 108, 150, 16);
      g.lineStyle(3, CIRCUIT_COLOR, 0.82).strokeRoundedRect(this.exitX - 54, y - 150, 108, 150, 16);
      for (let i = 0; i < 3; i += 1) {
        const x = this.exitX - 38 + 30 * i;
        g.fillStyle(RECOVERY.light, 0.63 + pulse * 0.3).fillTriangle(x, y - 89, x + 22, y - 71, x, y - 53);
      }
      this.exitLabel.setPosition(this.exitX, y - 165);
    }
    this.warningLabels.forEach((label, index) => {
      const surge = this.surge;
      const band = surge?.bands[index];
      label.setVisible(!!band);
      if (!surge || !band) return;
      const time = 1 - surge.remaining / surge.duration;
      const flash = surge.remaining <= READY_WINDOW;
      const color = flash ? 0xffd9ba : DANGER;
      const width = this.level.halfWidth * 2;
      const left = band.x - width / 2;
      const height = band.aerial ? 140 : SURGE_SPLIT;
      const top = y - (band.aerial ? height + SURGE_SPLIT : height);
      g.fillStyle(color, 0.12 + time * 0.23).fillRect(left, top, width, height);
      g.lineStyle(2, color, 0.92).strokeRect(left, top, width, height);
      for (let x = left + 10; x < left + width - 12; x += 22) {
        g.lineStyle(1, color, 0.44).lineBetween(x, top + height - 6, x + 10, top + height - 18);
      }
      light.fillStyle(color, 0.9).fillRect(left, top - 6, width * time, 4);
      const caption = flash ? "LƯỚT !" : band.aerial ? "XUNG TRẦN" : "XUNG SÀN";
      if (label.text !== caption) label.setText(caption);
      label.setPosition(band.x, top - 21);
    });
  }

  private drawGate(g: Phaser.GameObjects.Graphics, label: Phaser.GameObjects.Text, x: number, color: number, pulse: number) {
    const y = this.scene.groundY;
    const intensity = this.ready ? 0.83 + pulse * 0.17 : 0.46;
    g.fillStyle(0x072030, 0.86).fillRoundedRect(x - 30, y - 108, 60, 104, 14);
    g.lineStyle(this.ready ? 3 : 1.5, color, intensity).strokeRoundedRect(x - 30, y - 108, 60, 104, 14);
    g.fillStyle(color, intensity * 0.22).fillRoundedRect(x - 19, y - 97, 38, 80, 7);
    g.lineStyle(1.5, color, intensity).strokeEllipse(x, y - 5, 111, 18);
    const center = y - 67;
    const corners = [{ x, y: center - 19 }, { x: x + 14, y: center }, { x, y: center + 19 }, { x: x - 14, y: center }];
    g.fillStyle(color, intensity).fillPoints(corners, true);
    for (let i = 0; i < CIRCUIT_CAPACITY; i += 1) {
      g.fillStyle(color, i < this.charge ? 0.95 : 0.24).fillRect(x - 18 + i * 13, y - 37, 10, 4);
    }
    label.setPosition(x, y - 126).setColor(hex(color)).setVisible(true);
  }

  clear() {
    this.active = false;
    this.surge = undefined;
    this.charge = this.waveHits = this.surgeCount = this.age = 0;
    this.pairs.clear();
    this.catchingDashes.clear();
    this.art.clear();
    this.sparkArt.clear();
    this.recoveryLabel.setVisible(false);
    this.overloadLabel.setVisible(false);
    this.exitLabel.setVisible(false);
    for (const label of this.warningLabels) label.setVisible(false);
  }

  destroy() {
    this.art.destroy();
    this.sparkArt.destroy();
    this.recoveryLabel.destroy();
    this.overloadLabel.destroy();
    this.exitLabel.destroy();
    this.warningLabels.forEach((label) => label.destroy());
  }
}
