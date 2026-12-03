import Phaser from "phaser";
import { FONT, GAME_HEIGHT, GAME_WIDTH, hex } from "../config/constants";
import { addImg, hasTex } from "../systems/assets";
import { sfx } from "../systems/sfx";

export const text = (
  scene: Phaser.Scene,
  x: number,
  y: number,
  value: string,
  size: number,
  color = "#eaf8ff",
  weight = "800",
) =>
  scene.add.text(x, y, value, {
    fontFamily: FONT,
    fontSize: `${size}px`,
    fontStyle: weight,
    color,
    stroke: "#02070d",
    strokeThickness: Math.max(2, Math.round(size / 7)),
  });

export const archiveBackdrop = (scene: Phaser.Scene, texture: string) => {
  const key = hasTex(scene, texture) ? texture : "bg_city_vista";
  const bg = addImg(scene, GAME_WIDTH / 2, GAME_HEIGHT / 2, key);
  bg.setScale(Math.max(GAME_WIDTH / bg.width, GAME_HEIGHT / bg.height));
  scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x080d17, 0.85).setOrigin(0);
  const frame = scene.add.graphics();
  frame.lineStyle(1, 0x456274, 0.7).lineBetween(48, 135, GAME_WIDTH - 48, 135);
  frame.lineBetween(48, 671, GAME_WIDTH - 48, 671);
  frame.lineStyle(2, 0x7af3f1, 0.72).lineBetween(48, 135, 108, 135);
};

export class Button extends Phaser.GameObjects.Container {
  private hitZone: Phaser.GameObjects.Rectangle;
  private bgGfx: Phaser.GameObjects.Graphics;
  private label: Phaser.GameObjects.Text;
  private hovered = false;
  selected = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private readonly bw: number,
    private readonly bh: number,
    caption: string,
    readonly onPress: () => void,
    private accent = 0x7af3f1,
    /** Keep the panel dark for grouped options and cards. */
    private outline = false,
  ) {
    super(scene, x, y);
    this.hitZone = scene.add.rectangle(0, 0, bw, bh, 0x000000, 0.001);
    this.bgGfx = scene.add.graphics();
    this.label = text(scene, 0, 0, "", 16).setOrigin(0.5).setStroke("#02070d", 0);
    this.add([this.hitZone, this.bgGfx, this.label]);
    this.setSize(bw, bh);
    this.setCaption(caption);
    this.drawFrame();

    this.hitZone.setInteractive({ useHandCursor: true });
    this.hitZone.on("pointerover", () => {
      this.hovered = true;
      this.drawFrame();
      this.emit("hover");
    });
    this.hitZone.on("pointerout", () => {
      this.hovered = false;
      this.drawFrame();
    });
    this.hitZone.on("pointerdown", () => this.press());
    scene.add.existing(this);
  }

  private drawFrame() {
    const g = this.bgGfx;
    const halfW = this.bw / 2;
    const halfH = this.bh / 2;
    const cut = Math.min(8, halfH * 0.48);
    const solid = this.selected && !this.outline;
    const active = this.selected || this.hovered;
    const fill = solid ? this.accent : active ? 0x182937 : 0x101924;
    const points = [
      { x: -halfW, y: -halfH },
      { x: halfW - cut, y: -halfH },
      { x: halfW, y: -halfH + cut },
      { x: halfW, y: halfH },
      { x: -halfW + cut, y: halfH },
      { x: -halfW, y: halfH - cut },
    ];
    g.clear();
    g.fillStyle(fill, 0.98).fillPoints(points, true);
    g.lineStyle(active ? 1.45 : 1, active ? this.accent : 0x638092, active ? 0.86 : 0.5).strokePoints(points, true);
    if (this.selected) {
      g.fillStyle(solid ? 0x173a40 : this.accent, 0.9).fillRect(-halfW + 9, -1, 3, 3);
    }
    this.label.setColor(solid ? "#091723" : active ? hex(this.accent) : "#eef4f7");
  }

  setAccent(accent: number) {
    this.accent = accent;
    this.drawFrame();
    return this;
  }

  setCaption(caption: string) {
    const size = Math.max(11, Math.min(19, Math.round(this.bh * 0.38)));
    this.label.setScale(1).setFontSize(size).setText(caption);
    if (this.label.width > this.bw - 25) {
      this.label.setFontSize(Math.max(9, Math.floor(size * (this.bw - 25) / this.label.width)));
    }
    return this;
  }

  setSelected(on: boolean) {
    if (this.selected !== on) {
      this.selected = on;
      this.drawFrame();
    }
    return this;
  }

  press() {
    sfx.confirm();
    if (this.scene) {
      this.scene.tweens.killTweensOf(this);
      this.setScale(1);
      this.scene.tweens.add({
        targets: this,
        scale: 0.975,
        duration: 65,
        yoyo: true,
        ease: "Quad.easeOut",
      });
    }
    this.onPress();
  }
}

/** Vertical/horizontal button group with keyboard navigation. */
export class ButtonGroup {
  index = 0;
  private keys: Phaser.Input.Keyboard.Key[][];
  private pending = new Set<number>();
  private listeners: [Phaser.Input.Keyboard.Key, () => void][] = [];

  constructor(
    private scene: Phaser.Scene,
    readonly buttons: Button[],
    private horizontal = false,
  ) {
    const K = Phaser.Input.Keyboard.KeyCodes;
    const kb = scene.input.keyboard!;
    const prev = horizontal ? [K.A, K.LEFT] : [K.W, K.UP];
    const next = horizontal ? [K.D, K.RIGHT] : [K.S, K.DOWN];
    this.keys = [prev, next, [K.ENTER, K.J, K.SPACE]].map((codes) => codes.map((c) => kb.addKey(c, true, false)));
    this.keys.forEach((keys, index) => {
      for (const key of keys) {
        const down = () => { this.pending.add(index); };
        key.on("down", down);
        this.listeners.push([key, down]);
      }
    });
    buttons.forEach((b, i) => b.on("hover", () => this.select(i)));
    this.select(0);
  }

  select(i: number) {
    const n = this.buttons.length;
    const next = ((i % n) + n) % n;
    if (next !== this.index) sfx.select();
    this.index = next;
    this.buttons.forEach((b, j) => b.setSelected(j === this.index));
  }

  update() {
    const prev = this.pending.delete(0);
    const next = this.pending.delete(1);
    const confirm = this.pending.delete(2);
    if (prev) this.select(this.index - 1);
    if (next) this.select(this.index + 1);
    if (confirm) this.buttons[this.index].press();
  }

  /** Clear latched presses so the key that opened a menu does not also activate it. */
  reset() {
    this.pending.clear();
    this.keys.flat().forEach((k) => k.reset());
  }

  // Key objects are shared per scene, so they are left registered.
  destroy() {
    this.listeners.forEach(([key, down]) => key.off("down", down));
    this.listeners = [];
    this.buttons.forEach((b) => b.destroy());
  }
}
