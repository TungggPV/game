import Phaser from "phaser";
import { FONT, hex } from "../config/constants";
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

export class Button extends Phaser.GameObjects.Container {
  private hitZone: Phaser.GameObjects.Rectangle;
  private bgGfx: Phaser.GameObjects.Graphics;
  private sheen?: Phaser.GameObjects.Image;
  private label: Phaser.GameObjects.Text;
  private readonly bw: number;
  private readonly bh: number;
  selected = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    w: number,
    h: number,
    caption: string,
    readonly onPress: () => void,
    private accent = 0x18e6ff,
    /** Cards keep their dark fill when selected so their content stays readable. */
    private outline = false,
  ) {
    super(scene, x, y);
    this.bw = w;
    this.bh = h;
    this.hitZone = scene.add.rectangle(0, 0, w, h, 0x000000, 0.001);
    this.bgGfx = scene.add.graphics();
    this.label = text(scene, 0, 0, caption, Math.round(h * 0.4)).setOrigin(0.5);
    const items: Phaser.GameObjects.GameObject[] = [this.hitZone, this.bgGfx];
    if (scene.textures.exists("streak")) {
      this.sheen = scene.add
        .image(-w * 0.35, 0, "streak")
        .setTint(0xffffff)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setRotation(-0.45)
        .setScale(Math.max(0.45, h / 46), 0.55)
        .setAlpha(0);
      items.push(this.sheen);
    }
    items.push(this.label);
    this.add(items);
    this.setSize(w, h);
    this.drawFrame(false);

    this.hitZone.setInteractive({ useHandCursor: true });
    this.hitZone.on("pointerover", () => this.emit("hover"));
    this.hitZone.on("pointerdown", () => this.press());
    scene.add.existing(this);
  }

  private drawFrame(on: boolean) {
    const g = this.bgGfx;
    const hw = this.bw / 2;
    const hh = this.bh / 2;
    const cut = Math.min(12, Math.max(5, Math.round(Math.min(this.bw, this.bh) * 0.22)));
    g.clear();

    const fillCol = this.outline ? (on ? 0x10263d : 0x071322) : on ? this.accent : 0x071322;
    const fillAlpha = this.outline ? 0.96 : on ? 0.96 : 0.92;
    const pts = [
      { x: -hw + cut, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: hh - cut },
      { x: hw - cut, y: hh },
      { x: -hw, y: hh },
      { x: -hw, y: -hh + cut },
    ];
    g.fillStyle(fillCol, fillAlpha);
    g.fillPoints(pts, true);

    // Top inner glass highlight strip
    if (!on || this.outline) {
      g.fillStyle(this.accent, on ? 0.16 : 0.06);
      g.fillRect(-hw + cut, -hh + 1, this.bw - cut - 2, Math.max(3, this.bh * 0.24));
    }

    // Main angled border
    g.lineStyle(on ? (this.outline ? 3.2 : 1.8) : 1.4, on ? 0xffffff : this.accent, on ? 0.9 : 0.42);
    g.strokePoints(pts, true);

    // Cyber corner bracket ticks & left energy bar
    const barCol = on && !this.outline ? 0x030a14 : this.accent;
    g.fillStyle(barCol, on ? 1 : 0.72);
    if (!this.outline && this.bh <= 64) {
      g.fillRect(-hw + 3, -hh + cut + 2, 3.5, Math.max(4, this.bh - cut - 8));
    }
    g.lineStyle(1.8, this.accent, on ? 0.95 : 0.58);
    g.beginPath();
    g.moveTo(hw - 12, -hh - 1);
    g.lineTo(hw + 1, -hh - 1);
    g.lineTo(hw + 1, -hh + 11);
    g.moveTo(-hw - 1, hh - 11);
    g.lineTo(-hw - 1, hh + 1);
    g.lineTo(-hw + 12, hh + 1);
    g.strokePath();
  }

  setAccent(accent: number) {
    this.accent = accent;
    this.drawFrame(this.selected);
    if (!this.outline) {
      this.label.setColor(this.selected ? "#030a14" : "#eaf8ff").setStroke(this.selected ? hex(this.accent) : "#02070d", this.selected ? 0 : 4);
    }
    return this;
  }

  setCaption(caption: string) {
    this.label.setText(caption);
    return this;
  }

  setSelected(on: boolean) {
    const changed = this.selected !== on;
    this.selected = on;
    this.drawFrame(on);
    if (!this.outline) {
      this.label.setColor(on ? "#030a14" : "#eaf8ff").setStroke(on ? hex(this.accent) : "#02070d", on ? 0 : 4);
    }
    if (changed && this.scene) {
      this.scene.tweens.killTweensOf(this);
      this.scene.tweens.add({
        targets: this,
        scaleX: on ? 1.045 : 1,
        scaleY: on ? 1.045 : 1,
        duration: 150,
        ease: "Back.easeOut",
      });
      if (on && this.sheen) {
        this.scene.tweens.killTweensOf(this.sheen);
        this.sheen.setX(-this.bw * 0.42).setAlpha(0.65);
        this.scene.tweens.add({
          targets: this.sheen,
          x: this.bw * 0.42,
          alpha: 0,
          duration: 320,
          ease: "Cubic.easeOut",
        });
      }
    } else if (!this.scene) {
      this.setScale(on ? 1.045 : 1);
    }
    return this;
  }

  press() {
    sfx.confirm();
    if (this.scene) {
      this.scene.tweens.add({
        targets: this,
        scaleX: 0.95,
        scaleY: 0.95,
        duration: 55,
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
    const jd = (ks: Phaser.Input.Keyboard.Key[]) => ks.some((k) => Phaser.Input.Keyboard.JustDown(k));
    if (jd(this.keys[0])) this.select(this.index - 1);
    if (jd(this.keys[1])) this.select(this.index + 1);
    if (jd(this.keys[2])) this.buttons[this.index].press();
  }

  /** Clear latched presses so the key that opened a menu does not also activate it. */
  reset() {
    this.keys.flat().forEach((k) => k.reset());
  }

  // Key objects are shared per scene, so they are left registered.
  destroy() {
    this.buttons.forEach((b) => b.destroy());
  }
}
