import Phaser from "phaser";
import { DEPTH, hex } from "../config/constants";
import { OPERATION_BOSSES } from "../config/operationBosses";
import { OPERATION_DIFFICULTIES, type Medal, type OperationDef, type OperationDifficulty } from "../config/operations";
import type { Enemy } from "../entities/Enemy";
import type { GameScene } from "../scenes/GameScene";
import { text } from "../ui/widgets";
import { sfx } from "./sfx";

const HOLD_SECONDS = 0.8;
const EXIT_X = 1155;
const EXIT_COLOR = 0x79ffbd;

export class OperationRun {
  remaining: number;
  readonly duration: number;
  private completed = 0;
  private hold = 0;
  private cores: number[] = [];
  private pulse = 0;
  private warned = false;
  private exitOpened = false;
  private readonly markers: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;

  constructor(private scene: GameScene, readonly definition: OperationDef, readonly difficulty: OperationDifficulty) {
    this.remaining = this.duration = definition.seconds - this.rules.secondsOff;
    this.markers = scene.add.graphics().setDepth(DEPTH.floor + 2);
    this.label = text(scene, 0, scene.groundY - 100, "", 12).setOrigin(0.5).setDepth(DEPTH.text);
    this.draw();
  }

  get rules() { return OPERATION_DIFFICULTIES[this.difficulty]; }
  get reward() { return this.definition.rewards[this.difficulty]; }
  get elapsed() { return Math.ceil(this.duration - this.remaining); }
  get medal(): Medal {
    const ratio = this.remaining / this.duration;
    return ratio >= 0.5 ? "gold" : ratio >= 0.25 ? "silver" : "bronze";
  }

  get target() {
    const objective = this.definition.objective;
    if (objective.kind === "relays") return objective.positions.length;
    if (objective.kind === "cores") return objective.required;
    return 1;
  }

  get status() {
    if (this.scene.phase === "over") return "Nhiệm vụ đã kết thúc";
    if (this.canExtract) return "Đứng trong cổng xanh để rút lui";
    if (this.completed >= this.target) return "Đã đạt mục tiêu · Dọn hết quân địch";
    const kind = this.definition.objective.kind;
    if (kind === "boss") return `Hạ ${OPERATION_BOSSES[this.definition.id].enemy.name}`;
    return (kind === "relays" ? "Giữ trạm tín hiệu" : "Nhặt lõi rơi") + ` · ${this.completed}/${this.target}`;
  }

  private get canExtract() { return this.scene.phase === "extract" && this.completed >= this.target; }

  recordKill(enemy: Enemy) {
    const objective = this.definition.objective;
    if (objective.kind === "boss" && enemy.def.type === objective.type) {
      this.completeAt(enemy.x, "Đã phá khóa xưởng");
    } else if (objective.kind === "cores" && this.completed + this.cores.length < this.target) {
      const positions = [0, 106, -106, 212, -212].map((offset) => Phaser.Math.Clamp(enemy.x + offset, 85, EXIT_X - 65));
      this.cores.push(positions.find((x) => this.cores.every((current) => Math.abs(current - x) >= 95)) ?? positions[0]);
    }
  }

  update(dt: number) {
    if (this.scene.phase === "over") {
      this.markers.setVisible(false);
      this.label.setVisible(false);
      return;
    }
    this.pulse += dt;
    const hero = this.scene.heroes[0];
    if (this.scene.phase !== "intro" && this.scene.phase !== "upgrade" && hero && !hero.dead) {
      this.remaining = Math.max(0, this.remaining - dt);
      if (this.remaining === 0) {
        this.scene.finish(false);
        return;
      }
      if (!this.warned && this.remaining <= 20) {
        this.warned = true;
        this.scene.events.emit("toast", "Còn 20 giây để rút lui!");
        sfx.warn();
      }
      if (this.scene.phase === "fight" || this.scene.phase === "extract") {
        for (let i = this.cores.length - 1; i >= 0; i -= 1) {
          const x = this.cores[i];
          if (Math.abs(hero.x - x) < 46 && hero.y > this.scene.groundY - 78) {
            this.cores.splice(i, 1);
            this.completeAt(x, "Đã nhặt lõi");
          }
        }
        const isExit = this.canExtract;
        if (isExit && !this.exitOpened) {
          this.exitOpened = true;
          this.scene.events.emit("toast", "Cổng rút lui đã mở ở bên phải");
          this.scene.fx.pillar(EXIT_X, EXIT_COLOR, 1.3, 0.85, 650);
          sfx.extractionReady();
        }
        const holdX = isExit ? EXIT_X : this.relayX;
        if (holdX !== undefined && hero.onGround && Math.abs(hero.x - holdX) < 55) {
          this.hold += dt;
          if (this.hold >= HOLD_SECONDS) {
            this.hold = 0;
            if (isExit) this.scene.finish(true);
            else this.completeAt(holdX, "Đã khôi phục tín hiệu");
          }
        } else {
          this.hold = 0;
        }
      }
    }
    this.draw();
  }

  private get relayX() {
    const objective = this.definition.objective;
    return objective.kind === "relays" ? objective.positions[this.completed] : undefined;
  }

  private completeAt(x: number, caption: string) {
    this.completed += 1;
    const color = this.definition.color;
    this.scene.fx.ring(x, this.scene.groundY - 8, color, 96, 580, 0.42);
    this.scene.fx.label(x, this.scene.groundY - 110, caption, hex(color));
    sfx.objectiveComplete();
  }

  private draw() {
    const g = this.markers.clear();
    const y = this.scene.groundY;
    const color = this.definition.color;
    const shimmer = (Math.sin(this.pulse * 5) + 1) / 2;
    for (const x of this.cores) {
      const cy = y - 32 + Math.sin(this.pulse * 5 + x) * 8;
      g.fillStyle(color, 0.22).fillCircle(x, cy, 20);
      g.lineStyle(1.4, color, 0.76).strokeCircle(x, cy, 15);
      g.fillStyle(0xefffff, 0.95).fillTriangle(x, cy - 12, x + 9, cy, x - 9, cy);
      g.fillStyle(color, 0.96).fillTriangle(x, cy + 12, x + 9, cy, x - 9, cy);
    }
    const exit = this.canExtract;
    const x = exit ? EXIT_X : this.relayX;
    this.label.setVisible(x !== undefined);
    if (x === undefined) return;
    const accent = exit ? EXIT_COLOR : color;
    g.fillStyle(accent, 0.035 + shimmer * 0.06).fillRect(x - 40, y - 88, 80, 88);
    g.lineStyle(1, accent, 0.28).strokeEllipse(x, y - 1, 138, 32);
    for (let i = 0; i < 6; i += 1) {
      const lift = (this.pulse * 30 + i * 15) % 86;
      g.fillStyle(accent, (1 - lift / 86) * 0.45).fillCircle(x - 33 + i * 13, y - lift, exit ? 2.1 : 1.4);
    }
    g.lineStyle(2, accent, 0.5 + shimmer * 0.35).strokeEllipse(x, y - 1, 111, 20);
    g.lineBetween(x - 40, y - 5, x - 40, y - 80).lineBetween(x + 40, y - 5, x + 40, y - 80);
    g.fillStyle(accent, 0.24).fillRect(x - 44, y - 86, 88, 3);
    g.fillStyle(accent, 0.9).fillRect(x - 44, y - 86, 88 * this.hold / HOLD_SECONDS, 3);
    if (this.label.x !== x) {
      this.label.setPosition(x, y - 103).setText(exit ? "RÚT LUI" : `TRẠM ${this.completed + 1}`).setColor(hex(accent));
    }
  }

  destroy() {
    this.markers.destroy();
    this.label.destroy();
  }
}
