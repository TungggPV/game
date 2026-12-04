import Phaser from "phaser";
import { DEPTH, GAME_HEIGHT, GAME_WIDTH, GROUND_Y } from "../config/constants";
import { ARENA_LOOKS, type ArenaThemeId } from "../config/stageThemes";
import { isMobileUi } from "./controls";
import { loadSettings } from "./settings";
import {
  DECK_HEIGHT, DECK_TOP, DECK_WIDTH, MID_HEIGHT, MID_WIDTH, STAGE_BLEED,
  paintStageDeck, paintStageGrade, paintStageMid,
} from "./stageArt";

type Painter = (ctx: CanvasRenderingContext2D, id: ArenaThemeId) => void;
type Strip = { tiles: Phaser.GameObjects.Image[]; key: string; y: number; depth: number; width: number; parallax: number };
type Mote = { image: Phaser.GameObjects.Image; offset: number; x: number; y: number; speed: number };

const fract = (value: number) => value - Math.floor(value);

export class StageBackdrop {
  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  private readonly textures: string[] = [];
  private readonly strips: Strip[] = [];
  private readonly motes: Mote[] = [];
  private readonly trail: Phaser.GameObjects.Image[] = [];
  private readonly haze: Phaser.GameObjects.Image[] = [];
  private vista?: Phaser.GameObjects.Image;
  private wall?: Phaser.GameObjects.Rectangle;
  private grade?: Phaser.GameObjects.Image;
  private viewport = 0;
  private left = 0;

  get reflectionAlpha() { return ARENA_LOOKS[this.theme].reflection; }

  constructor(private readonly scene: Phaser.Scene, private readonly theme: ArenaThemeId, vistaKey: string) {
    const look = ARENA_LOOKS[theme];
    const mobile = isMobileUi();
    if (theme === "dojo" || !scene.textures.exists(vistaKey)) {
      const wall = scene.add.rectangle(
        GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH + 2 * STAGE_BLEED, GAME_HEIGHT + 2 * STAGE_BLEED,
        Phaser.Display.Color.HexStringToColor(look.edge).color,
      );
      this.wall = wall.setScrollFactor(0).setDepth(DEPTH.bg);
      this.objects.push(this.wall);
    } else {
      const centerY = GAME_HEIGHT / 2 + (theme === "void" ? 44 : theme === "rift" ? 23 : 0);
      this.vista = this.image(GAME_WIDTH / 2, centerY, vistaKey, DEPTH.bg);
    }

    if (theme !== "echo") {
      const gradeKey = this.texture("grade", GAME_WIDTH + 2 * STAGE_BLEED, GAME_HEIGHT + 2 * STAGE_BLEED, paintStageGrade);
      this.grade = this.image(-STAGE_BLEED, -STAGE_BLEED, gradeKey, DEPTH.bg + 1).setOrigin(0).setAlpha(mobile ? 0.68 : 1);
      const midKey = this.texture("mid", MID_WIDTH, MID_HEIGHT, paintStageMid);
      this.strip(midKey, MID_WIDTH, -STAGE_BLEED, DEPTH.bg + 2, 0.4);
    }
    const deckKey = this.texture("deck", DECK_WIDTH, DECK_HEIGHT, paintStageDeck);
    this.strip(deckKey, DECK_WIDTH, DECK_TOP, DEPTH.floor, 1);

    const high = loadSettings().graphicsQuality === "high" && !mobile;
    if (theme !== "dojo") {
      for (let i = 0; i < (high ? 3 : 2); i++) {
        const tint = theme === "forge" && i === 0 ? 0x5ad9df : look.particle;
        this.haze.push(this.image(0, DECK_TOP - 6, "glow", DEPTH.bg + 3)
          .setTint(tint).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(520 + i * 143, 98 + i * 17));
      }
    }
    const count = theme === "dojo" ? 8 : high ? 24 : 12;
    const sprite = theme === "city" || theme === "orbit" ? "streak" : "dot";
    for (let i = 0; i < count; i++) {
      const image = this.image(0, 0, sprite, DEPTH.bg + 3)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(look.particle)
        .setScale(theme === "city" ? 0.23 : theme === "orbit" ? 0.18 : 0.24 + i % 3 * 0.06)
        .setRotation(theme === "city" ? 1.78 : -0.34);
      this.motes.push({
        image,
        offset: fract(i * 0.618034),
        x: fract(i * 0.754878 + 0.36) * (GAME_WIDTH + 120),
        y: fract(i * 0.569840) * 260 + 105,
        speed: 0.12 + (i % 6) * 0.017,
      });
    }

    for (let i = 0; i < (high ? 6 : 3); i++) {
      const y = i % 2 === 0 ? 132 + i * 13 : GROUND_Y + 42 + i * 13;
      this.trail.push(this.image(0, y, "streak", DEPTH.floor + 1)
        .setTint(look.particle).setDisplaySize(122, 8).setBlendMode(Phaser.BlendModes.ADD).setVisible(false));
    }
    const camera = scene.cameras.main;
    this.resize(camera.width);
    this.update(camera.clampX(camera.scrollX), scene.time.now / 1000, false);
  }

  private texture(name: string, width: number, height: number, paint: Painter) {
    const key = `arena-${this.scene.scene.key}-${this.theme}-${name}`;
    const texture = this.scene.textures.createCanvas(key, width, height);
    if (!texture) throw new Error(`Arena texture could not be created: ${key}`);
    paint(texture.getContext(), this.theme);
    texture.refresh();
    this.textures.push(key);
    return key;
  }

  private image(x: number, y: number, key: string, depth: number) {
    const image = this.scene.add.image(x, y, key).setScrollFactor(0).setDepth(depth);
    this.objects.push(image);
    return image;
  }

  private strip(key: string, width: number, y: number, depth: number, parallax: number) {
    this.strips.push({ tiles: [], key, y, depth, width, parallax });
  }

  resize(cameraWidth: number, aspect = 1) {
    const width = Math.ceil(cameraWidth * Math.max(1, aspect));
    const left = (cameraWidth - width) / 2;
    if (width === this.viewport && left === this.left) return;
    this.viewport = width;
    this.left = left;
    this.wall?.setX(cameraWidth / 2).setSize(width + 2 * STAGE_BLEED, GAME_HEIGHT + 2 * STAGE_BLEED);
    this.grade?.setX(left - STAGE_BLEED).setDisplaySize(width + 2 * STAGE_BLEED, GAME_HEIGHT + 2 * STAGE_BLEED);
    if (this.vista) {
      const compactTheme = this.theme === "echo" || this.theme === "forge";
      const cover = (width + (compactTheme ? 58 : 220)) / this.vista.width;
      const vertical = (GAME_HEIGHT + 36) / this.vista.height;
      this.vista.setScale(Math.max(cover, vertical, compactTheme ? 0 : 1.34));
    }
    for (const strip of this.strips) {
      const count = Math.ceil((width + 2 * STAGE_BLEED) / strip.width) + 1;
      while (strip.tiles.length < count) {
        strip.tiles.push(this.image(0, strip.y, strip.key, strip.depth).setOrigin(0).setScrollFactor(0, 1));
      }
      strip.tiles.forEach((tile, i) => tile.setVisible(i < count));
    }
  }

  update(scrollX: number, seconds: number, advancing: boolean) {
    const width = this.viewport;
    const left = this.left;
    if (this.vista) {
      const drift = Math.tanh((scrollX - GAME_WIDTH * 0.63) / GAME_WIDTH) * 122;
      this.vista.x = left + width / 2 - (this.theme === "forge" || this.theme === "echo" ? drift * 0.12 : drift * 0.78);
    }

    for (const { tiles, parallax, width } of this.strips) {
      const x = left - fract((scrollX * parallax - STAGE_BLEED + left) / width) * width - STAGE_BLEED;
      for (let i = 0; i < tiles.length; i++) if (tiles[i].visible) tiles[i].x = x + i * width;
    }

    for (const mote of this.motes) {
      const travel = fract(seconds * mote.speed + mote.offset);
      const fade = Math.sin(travel * Math.PI);
      const spread = width + 120;
      const x = mote.x * spread / (GAME_WIDTH + 120) - 60 - scrollX * 0.14;
      if (this.theme === "city") {
        const rain = fract(seconds * mote.speed * 2.4 + mote.offset);
        mote.image.setPosition(left + fract((x - rain * 94) / spread) * spread - 60, 108 + rain * 412)
          .setAlpha(0.11 + Math.sin(rain * Math.PI) * 0.13);
      } else if (this.theme === "orbit") {
        mote.image.setPosition(left + fract((x + travel * 180) / spread) * spread - 60, mote.y - travel * 58)
          .setAlpha(fade * 0.27);
      } else {
        const drift = Math.sin(seconds * 0.9 + mote.x) * 20;
        const startY = this.theme === "lava" ? DECK_TOP + 10 : mote.y + 185;
        mote.image.setPosition(left + fract((x + drift) / spread) * spread - 60, startY - travel * 222)
          .setAlpha(fade * (this.theme === "lava" ? 0.46 : 0.27));
      }
    }

    for (let i = 0; i < this.trail.length; i++) {
      const streak = this.trail[i].setVisible(advancing);
      if (!advancing) continue;
      const progress = fract(seconds * 0.86 + i * 0.173);
      streak.setX(left + width + 135 - progress * (width + 270)).setAlpha(Math.sin(progress * Math.PI) * 0.2);
    }
    this.haze.forEach((haze, i) => {
      haze.x = left + 118 + i * (width - 220) / Math.max(1, this.haze.length - 1) + Math.sin(seconds * 0.29 + i * 1.8) * 122;
      haze.y = DECK_TOP - 7 + Math.cos(seconds * 0.57 + i * 1.7) * 12;
      haze.alpha = (this.theme === "forge" || this.theme === "lava" ? 0.17 : 0.095) + Math.sin(seconds * 0.82 + i) * 0.032;
    });
  }

  destroy() {
    for (const object of this.objects) object.destroy();
    for (const key of this.textures) this.scene.textures.remove(key);
  }
}
