import type Phaser from "phaser";
import { GAME_WIDTH, hex } from "../config/constants";
import { ECHO_ACCENT, ECHO_RELAYS } from "../config/echo";
import type { EchoRun } from "../systems/EchoRun";
import { text } from "./widgets";

const WIDTH = 388;
const TRACK = WIDTH - 28;

export class EchoHud {
  private readonly root: Phaser.GameObjects.Container;
  private readonly title: Phaser.GameObjects.Text;
  private readonly hint: Phaser.GameObjects.Text;
  private readonly timer: Phaser.GameObjects.Text;
  private readonly countdown: Phaser.GameObjects.Rectangle;
  private readonly relays: { marker: Phaser.GameObjects.Rectangle; label: Phaser.GameObjects.Text }[];
  private selectedRelay?: number;
  private layout?: EchoRun["hud"]["rails"];

  constructor(scene: Phaser.Scene) {
    this.root = scene.add.container((GAME_WIDTH - WIDTH) / 2, 84).setVisible(false);
    const frame = scene.add.graphics();
    const corners = [
      { x: 0, y: 0 }, { x: WIDTH - 11, y: 0 }, { x: WIDTH, y: 11 },
      { x: WIDTH, y: 74 }, { x: 11, y: 74 }, { x: 0, y: 63 },
    ];
    frame.fillStyle(0x0a1722, 0.93).fillPoints(corners, true);
    frame.lineStyle(1, 0x456b76, 0.8).strokePoints(corners, true);
    frame.lineStyle(2, ECHO_ACCENT, 0.76).lineBetween(0, 0, 38, 0);
    this.title = text(scene, 14, 13, "", 15, "#f1fff5", "900").setOrigin(0, 0.5);
    this.timer = text(scene, WIDTH - 14, 13, "", 16, "#f1fff5", "900").setOrigin(1, 0.5);
    this.hint = text(scene, 14, 36, "", 13, "#cadbdc", "700").setOrigin(0, 0.5);
    const track = scene.add.rectangle(14, 49, TRACK, 3, 0x2d4654).setOrigin(0, 0.5);
    this.countdown = scene.add.rectangle(14, 49, 0, 3, ECHO_ACCENT).setOrigin(0, 0.5);
    this.root.add([frame, this.title, this.timer, this.hint, track, this.countdown]);
    this.relays = ECHO_RELAYS.map(({ color, name }, i) => {
      const x = 14 + i * 123;
      const marker = scene.add.rectangle(x, 63, 7, 7, color, 0.42).setOrigin(0, 0.5).setAngle(45);
      const label = text(scene, x + 13, 63, name.toUpperCase(), 11, "#9ab3c0", "800").setOrigin(0, 0.5);
      this.root.add([marker, label]);
      return { marker, label };
    });
  }

  update(state: EchoRun["hud"], visible: boolean) {
    this.root.setVisible(visible);
    if (!visible) return;
    const active = state.remaining > 0 && state.duration > 0;
    const kind = ECHO_RELAYS.find((relay) => relay.kind === state.kind);
    const color = active && kind ? kind.color : ECHO_ACCENT;
    const title = active && kind ? `TÀN ẢNH ${kind.name.toUpperCase()}` : "GHI TÀN ẢNH";
    this.setText(this.title, title, hex(color));
    this.setText(this.timer, active ? `${(Math.ceil(state.remaining * 10) / 10).toFixed(1).replace(".", ",")}s` : "", hex(color));
    if (this.hint.text !== state.report) {
      this.hint.setScale(1).setText(state.report);
      this.hint.setScale(Math.min(1, TRACK / Math.max(1, this.hint.width)));
    }
    this.countdown.width = active ? TRACK * Math.min(1, state.remaining / state.duration) : 0;
    this.countdown.setFillStyle(color);
    const selected = active && state.redirected ? state.relay : undefined;
    if (this.selectedRelay !== selected || this.layout !== state.rails) {
      this.selectedRelay = selected;
      this.layout = state.rails;
      this.relays.forEach(({ marker, label }, i) => {
        const rail = state.rails[i];
        marker.setFillStyle(rail.color).setAlpha(i === selected ? 1 : 0.56);
        this.setText(label, rail.name.toUpperCase(), i === selected ? hex(rail.color) : "#9ab3c0");
      });
    }
  }

  private setText(target: Phaser.GameObjects.Text, value: string, color: string) {
    if (target.text !== value) target.setText(value);
    if (target.style.color !== color) target.setColor(color);
  }
}
