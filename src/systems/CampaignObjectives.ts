import Phaser from "phaser";
import { DEPTH, FONT, hex } from "../config/constants";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import { sfx } from "./sfx";

type ObjectiveType = "hold" | "carry" | "tune";
type Objective = { type: ObjectiveType; name: string; color: number };
const BEACON: Objective = { type: "hold", name: "Chiếm trạm", color: 0x72f3d9 };
const PAYLOAD: Objective = { type: "carry", name: "Vận chuyển lõi", color: 0xffc785 };
const TUNER: Objective = { type: "tune", name: "Nạp bộ điều tần", color: 0xc79bff };
const OBJECTIVES: readonly (readonly (Objective | undefined)[])[] = [
  [BEACON], [undefined, PAYLOAD], [undefined, TUNER], [PAYLOAD], [BEACON, TUNER],
];

const HOLD_TIME = 1.8;
const RELAY_RADIUS = 65;

export class CampaignObjectives {
  objective?: Objective;
  done = false;
  arenaClear = false;
  private hold = 0;
  private charges = 0;
  private contest = false;
  private carrier?: Hero;
  private pickupLock = 0;
  private cargoX = 0;
  private socketX = 0;
  private relayX = 0;
  private time = 0;
  private readonly art: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;

  constructor(private readonly scene: GameScene) {
    this.art = scene.add.graphics().setDepth(DEPTH.floor + 2);
    this.label = scene.add.text(0, 0, "", {
      fontFamily: FONT, fontSize: "12px", fontStyle: "900", color: "#ffffff", stroke: "#08101b", strokeThickness: 2,
    }).setOrigin(0.5).setDepth(DEPTH.text).setVisible(false);
  }

  get status() {
    if (!this.objective) return "";
    if (this.done) return "ĐÃ ĐẠT MỤC TIÊU";
    if (this.objective.type === "hold") return this.contest ? "ĐỊCH ĐANG TRANH TRẠM" : "ĐỨNG TRONG TRẠM ĐỂ CHIẾM";
    if (this.objective.type === "carry") return this.carrier ? "MANG LÕI TỚI Ổ CẮM BÊN PHẢI" : "CHẠM LÕI ĐỂ NHẶT";
    return this.arenaClear ? "NẠP PHẦN CÒN LẠI TẠI TRẠM DỰ PHÒNG" : `BẺ MẠCH ${this.charges}/2 ĐỂ NẠP`;
  }

  get progress() {
    if (this.done || !this.objective) return 1;
    if (this.objective.type === "carry") return this.carrier ? 0.5 : 0;
    if (this.objective.type === "tune") return (this.charges + this.hold / HOLD_TIME) / 2;
    return this.hold / HOLD_TIME;
  }

  begin() {
    this.clear();
    const s = this.scene;
    if (s.mode !== "solo" && s.mode !== "coop") return;
    this.objective = OBJECTIVES[s.stageIndex]?.[s.waveIndex];
    if (!this.objective) return;
    this.cargoX = s.arenaMin + 290;
    this.relayX = s.arenaMin + 688;
    this.socketX = s.arenaMax - 169;
    s.events.emit("toast", this.objective.name + "  ·  " + this.status);
  }

  enemiesCleared() {
    if (!this.objective || this.done) return true;
    this.arenaClear = true;
    return false;
  }

  onBreak(x: number, y: number) {
    if (this.objective?.type !== "tune" || this.done || this.scene.phase !== "fight") return;
    this.scene.fx.lightning(x, y, this.relayX, this.scene.groundY - 63, this.objective.color, 0.9, 1, 220);
    this.charges += 1;
    if (this.charges >= 2) this.complete(this.relayX);
    else this.scene.fx.ring(this.relayX, this.scene.groundY - 3, this.objective.color, 103, 360, 0.35);
  }

  onHurt(hero: Hero) {
    if (this.carrier !== hero) return;
    this.carrier = undefined;
    this.cargoX = Phaser.Math.Clamp(hero.x, this.scene.arenaMin + 58, this.scene.arenaMax - 60);
    this.pickupLock = 0.6;
    this.scene.fx.label(this.cargoX, this.scene.groundY - 72, "LÕI ĐÃ RƠI", "#ffd69d");
  }

  update(dt: number) {
    const objective = this.objective;
    if (!objective || this.done || this.scene.phase !== "fight") return;
    this.time += dt;
    const atSite = (hero: Hero, x: number) => !hero.dead && hero.onGround && Math.abs(hero.x - x) < RELAY_RADIUS;
    if (objective.type === "carry") {
      this.pickupLock = Math.max(0, this.pickupLock - dt);
      if (this.carrier?.dead) this.onHurt(this.carrier);
      if (this.carrier && atSite(this.carrier, this.socketX)) this.complete(this.socketX);
      else if (!this.carrier && this.pickupLock <= 0) {
        this.carrier = this.scene.heroes.find((h) => atSite(h, this.cargoX));
        if (this.carrier) sfx.pickup("energy");
      }
    } else if (objective.type === "tune" && !this.arenaClear) {
      this.hold = 0;
    } else {
      this.contest = objective.type === "hold" && this.scene.enemies.some((enemy) =>
        !enemy.dead && !enemy.flying && !enemy.isBroken() && Math.abs(enemy.x - this.relayX) < 98);
      if (!this.contest && this.scene.heroes.some((hero) => atSite(hero, this.relayX))) {
        this.hold += dt;
        if (this.hold >= HOLD_TIME) {
          this.hold = 0;
          if (objective.type === "hold" || ++this.charges >= 2) this.complete(this.relayX);
          else sfx.confirm();
        }
      }
    }
    if (!this.done) this.draw(objective);
  }

  private draw(objective: Objective) {
    const g = this.art.clear();
    const y = this.scene.groundY;
    const color = this.contest ? 0xff8b83 : objective.color;
    const pulse = Math.sin(this.time * 6) * 0.5 + 0.5;
    const pos = objective.type === "carry" ? this.socketX : this.relayX;
    const title = objective.type === "carry" ? "Ổ CẮM" : objective.type === "hold" ? "TRẠM NEON" : this.arenaClear ? "TRẠM DỰ PHÒNG" : "BỘ ĐIỀU TẦN";
    if (this.label.text !== title) this.label.setText(title);
    const tint = hex(color);
    if (this.label.style.color !== tint) this.label.setColor(tint);
    this.label.setPosition(pos, y - 108).setVisible(true);
    g.fillStyle(color, 0.07 + 0.07 * pulse).fillRect(pos - 44, y - 95, 88, 95);
    g.lineStyle(1.5, color, 0.78).strokeEllipse(pos, y - 3, 129, 22);
    g.lineBetween(pos - 43, y - 6, pos - 43, y - 87).lineBetween(pos + 43, y - 6, pos + 43, y - 87);
    g.fillStyle(color, 0.24).fillRect(pos - 44, y - 93, 88, 4);
    g.fillStyle(color, 0.95).fillRect(pos - 44, y - 93, 88 * Math.min(1, this.progress), 4);
    if (objective.type === "carry") {
      const x = this.carrier ? this.carrier.x - this.carrier.facing * 27 : this.cargoX;
      const cy = (this.carrier ? this.carrier.cy : y - 38) + pulse * 7;
      g.fillStyle(color, 0.28).fillCircle(x, cy, 26);
      g.lineStyle(2, color, 0.84).strokeCircle(x, cy, 17 + pulse * 3);
      g.fillStyle(0xfff3cd, 0.96).fillTriangle(x, cy - 16, x + 10, cy, x - 10, cy);
      g.fillStyle(color, 0.96).fillTriangle(x, cy + 16, x + 10, cy, x - 10, cy);
    }
  }

  private complete(x: number) {
    const objective = this.objective;
    if (!objective) return;
    this.done = true;
    this.carrier = undefined;
    this.art.clear();
    this.label.setVisible(false);
    const s = this.scene;
    s.score += 800;
    s.pendingCoins += 8;
    s.fx.pillar(x, objective.color, 1.5, 0.86, 500);
    s.fx.ring(x, s.groundY - 3, objective.color, 208, 460, 0.32);
    s.events.emit("toast", objective.name + " hoàn tất  ·  +8 xu");
    sfx.extractionReady();
  }

  clear() {
    this.objective = undefined;
    this.done = this.arenaClear = this.contest = false;
    this.carrier = undefined;
    this.hold = this.charges = this.pickupLock = 0;
    this.art.clear();
    this.label.setVisible(false);
  }

  destroy() { this.art.destroy(); this.label.destroy(); }
}
