import Phaser from "phaser";
import { DEPTH, FONT, GAME_WIDTH, hex } from "../config/constants";
import { FORGE_ACCENT, FORGE_COOL, FORGE_WARDEN, FORGE_WAVES } from "../config/forge";
import type { GameScene } from "../scenes/GameScene";
import { sfx } from "./sfx";

type Heat = { left: number; right: number; time: number };
const WARNING = 1.15;
const DWELL = 0.42;
const EXIT_X = 170;
const NEXT_X = GAME_WIDTH - 170;

export class ForgeRun {
  cleared = 0;
  banked = false;
  private time = 0;
  private untilHeat = 6.8;
  private heatPass = 0;
  private heat?: Heat;
  private stand = 0;
  private gate?: "exit" | "next";
  private gateArmed = false;
  private readonly floor: Phaser.GameObjects.Graphics;
  private readonly reactor: Phaser.GameObjects.Graphics;
  private readonly exitLabel: Phaser.GameObjects.Text;
  private readonly nextLabel: Phaser.GameObjects.Text;

  constructor(private readonly scene: GameScene) {
    this.floor = scene.add.graphics().setDepth(DEPTH.floor + 3);
    this.reactor = scene.add.graphics().setDepth(DEPTH.bg + 2).setBlendMode(Phaser.BlendModes.ADD);
    const label = (x: number, color: number) => scene.add.text(x, scene.groundY - 108, "", {
      fontFamily: FONT, fontSize: "14px", color: hex(color), stroke: "#09141a", strokeThickness: 3, fontStyle: "900", align: "center",
    }).setOrigin(0.5).setDepth(DEPTH.text).setVisible(false);
    this.exitLabel = label(EXIT_X, FORGE_COOL);
    this.nextLabel = label(NEXT_X, FORGE_ACCENT);
  }

  get wave() { return FORGE_WAVES[this.scene.waveIndex]; }
  get boss() { return this.scene.waveIndex === FORGE_WAVES.length - 1 ? FORGE_WARDEN : undefined; }
  get final() { return this.cleared === FORGE_WAVES.length; }
  get heatActive() { return !!this.heat; }
  get status() {
    if (this.scene.phase === "extract") return "CỔNG TRÁI CHỐT XU   ·   CỔNG PHẢI NÂNG NHIỆT";
    if (this.heat) return "SÀN QUÁ NHIỆT · NHẢY HOẶC RỜI VÙNG CAM";
    if (this.boss) return "TITAN HỎA LÕI";
    return this.wave.name.toUpperCase();
  }

  begin() {
    this.stop();
    this.untilHeat = 6.8 - this.scene.waveIndex * 0.45;
    this.heatPass = this.scene.waveIndex;
    this.scene.events.emit("banner", `LÒ CỘNG HƯỞNG  ${this.scene.waveIndex + 1}/${FORGE_WAVES.length}`, this.wave.name, FORGE_ACCENT);
  }

  onWaveCleared() {
    const s = this.scene;
    this.stop();
    if (!s.anyHeroAlive()) { s.finish(false); return; }
    this.cleared += 1;
    s.pendingCoins += this.wave.coins;
    s.score += 700 * this.cleared;
    s.projectileSys.clear();
    s.fieldSys.clear();
    s.hazardSys.clear();
    if (this.final) {
      this.bank();
      return;
    }
    for (const hero of s.heroes) {
      if (hero.dead) continue;
      hero.heal(hero.maxHp * 0.13);
      hero.gainEnergy(15);
    }
    this.exitLabel.setText(`CHỐT ${s.pendingCoins} XU`).setVisible(true);
    this.nextLabel.setText("TIẾP TỤC\nNÂNG NHIỆT").setVisible(true);
    const x = s.heroes[0]?.x ?? GAME_WIDTH / 2;
    this.gateArmed = Math.abs(x - EXIT_X) >= 60 && Math.abs(x - NEXT_X) >= 60;
    s.setPhase("extract", 0);
    sfx.confirm();
  }

  update(dt: number) {
    const s = this.scene;
    if (s.phase === "over") return;
    this.time += dt;
    this.drawReactor();
    if (s.phase === "extract") {
      const hero = s.heroes[0];
      const gate = hero?.onGround && !hero.dead && Math.abs(hero.x - EXIT_X) < 60 ? "exit"
        : hero?.onGround && !hero.dead && Math.abs(hero.x - NEXT_X) < 60 ? "next" : undefined;
      if (!gate) this.gateArmed = true;
      this.stand = this.gateArmed && gate && this.gate === gate ? this.stand + dt : 0;
      this.gate = gate;
      this.drawGates();
      if (this.stand >= DWELL) {
        if (gate === "exit") this.bank();
        else this.overclock();
      }
    } else if (s.phase === "fight" && !this.boss) {
      this.updateHeat(dt);
    }
  }

  private bank() {
    this.banked = true;
    this.stop();
    this.scene.finish(true);
  }

  private overclock() {
    const s = this.scene;
    this.stop();
    s.waveIndex += 1;
    for (const hero of s.heroes) {
      hero.x = GAME_WIDTH / 2;
      hero.vx = hero.vy = 0;
    }
    s.lockHeroes(true);
    s.setPhase("intro", 1.16);
    s.fx.pillar(GAME_WIDTH / 2, FORGE_ACCENT, 1.45, 1.05, 470);
    sfx.resonance("ready");
  }

  private updateHeat(dt: number) {
    const s = this.scene;
    if (!this.heat) {
      this.untilHeat -= dt;
      if (this.untilHeat > 0) return;
      const stripe = this.heatPass % 2 === 0 ? "left" : "right";
      const width = 495 + s.waveIndex * 104;
      this.heat = { left: stripe === "left" ? 0 : GAME_WIDTH - width, right: stripe === "left" ? width : GAME_WIDTH, time: WARNING };
      this.heatPass += 1;
      sfx.warn();
    }
    const lane = this.heat;
    lane.time -= dt;
    if (lane.time <= 0) {
      this.floor.clear();
      const width = lane.right - lane.left;
      const x = (lane.left + lane.right) / 2;
      const { fx, groundY } = s;
      for (let i = 0; i < 4; i += 1) fx.pillar(lane.left + width * (i + 0.5) / 4, FORGE_ACCENT, 1.7, 0.48, 375);
      fx.ring(x, groundY - 2, FORGE_ACCENT, width / 2, 480, 0.17);
      fx.shake(0.007, 230);
      sfx.campaignBoss(146.83, "strike");
      for (const h of s.heroes) {
        if (!h.dead && h.x > lane.left && h.x < lane.right && h.y > groundY - 76) {
          s.dealDamage(undefined, h, { damage: 16 + s.waveIndex * 7, dir: h.x < x ? -1 : 1, knock: 230, launch: 235, color: FORGE_ACCENT });
        }
      }
      this.heat = undefined;
      this.untilHeat = 6.9 - s.waveIndex * 0.9;
      return;
    }
    const y = s.groundY;
    const width = lane.right - lane.left;
    const progress = 1 - lane.time / WARNING;
    const g = this.floor.clear();
    g.fillStyle(FORGE_ACCENT, 0.16 + 0.22 * progress).fillRect(lane.left, y - 76, width, 76);
    g.lineStyle(2, FORGE_ACCENT, 0.83).strokeRect(lane.left, y - 76, width, 76);
    g.fillStyle(0xffe1a2, 0.92).fillRect(lane.left, y - 5, width * progress, 5);
    g.lineStyle(1, FORGE_ACCENT, 0.48);
    for (let x = lane.left + 30; x < lane.right - 15; x += 42) g.lineBetween(x - 12, y - 10, x + 11, y - 36);
  }

  private drawGates() {
    const g = this.floor.clear();
    this.drawGate(g, EXIT_X, FORGE_COOL, this.gate === "exit");
    this.drawGate(g, NEXT_X, FORGE_ACCENT, this.gate === "next");
  }

  private drawGate(g: Phaser.GameObjects.Graphics, x: number, color: number, active: boolean) {
    const y = this.scene.groundY - 4;
    const a = 0.38 + Math.sin(this.time * 5) * 0.12;
    const edge = [
      { x: x - 65, y }, { x: x - 65, y: y - 65 }, { x: x - 48, y: y - 87 },
      { x: x + 48, y: y - 87 }, { x: x + 65, y: y - 65 }, { x: x + 65, y },
    ];
    g.fillStyle(color, active ? 0.23 : 0.12).fillPoints(edge, true);
    g.lineStyle(2, color, active ? 1 : 0.68).strokePoints(edge);
    g.lineStyle(1, color, a * 0.57);
    for (let i = 0; i < 4; i++) {
      const lift = (this.time * 26 + i * 21) % 73;
      const spread = Math.min(51, 64 - lift * 0.27);
      g.lineBetween(x - spread, y - 9 - lift, x + spread, y - 9 - lift);
    }
    g.lineStyle(3, color, a + 0.27).lineBetween(x - 64, y - 62, x - 49, y - 87).lineBetween(x + 64, y - 62, x + 49, y - 87);
    g.lineStyle(2, color, a).strokeEllipse(x, y, 154, 25).strokeEllipse(x, y, 179, 33);
    if (active) g.fillStyle(color, 0.98).fillRect(x - 60, y - 9, 120 * Math.min(1, this.stand / DWELL), 4);
  }

  private drawReactor() {
    const g = this.reactor.clear();
    const x = 1064;
    const y = 289;
    const alpha = 0.10 + (this.scene.waveIndex * 0.023) + (this.heat ? 0.12 : 0);
    g.lineStyle(1.7, FORGE_ACCENT, alpha);
    for (let i = 0; i < 3; i += 1) {
      const angle = this.time * 0.54 + i * Math.PI * 2 / 3;
      g.beginPath().arc(x, y, 150 + i * 14, angle, angle + 0.87).strokePath();
    }
  }

  stop() {
    this.heat = undefined;
    this.gate = undefined;
    this.gateArmed = false;
    this.stand = 0;
    this.floor.clear();
    this.exitLabel.setVisible(false);
    this.nextLabel.setVisible(false);
  }

  destroy() {
    this.floor.destroy();
    this.reactor.destroy();
    this.exitLabel.destroy();
    this.nextLabel.destroy();
  }
}
