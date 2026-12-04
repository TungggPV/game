import Phaser from "phaser";
import { FONT, GAME_HEIGHT, GAME_WIDTH, hex } from "../config/constants";
import { EXPEDITION_COLOR, EXPEDITION_LENGTH, EXPEDITION_FINISH_BONUS } from "../config/expedition";
import { HEROES, getSelectedSkin, type HeroDef } from "../config/heroes";
import { coreArtKey, heroCores } from "../systems/armorCores";
import { addImg, hasTex, heroArtKey } from "../systems/assets";
import { isMobileUi, setSceneFlag } from "../systems/controls";
import { music } from "../systems/music";
import { loadProgress } from "../systems/progress";
import { sfx } from "../systems/sfx";
import { Button, text } from "../ui/widgets";

export class FrontierScene extends Phaser.Scene {
  private hero = 0;
  private roster: HeroDef[] = [];
  private core = 0;
  private content?: Phaser.GameObjects.Container;
  private leaving = false;

  constructor() { super("frontier"); }

  init(data?: { heroId?: string; starter?: string }) {
    const { unlocks } = loadProgress();
    this.roster = HEROES.filter((hero) => unlocks.includes(hero.id));
    this.hero = Math.max(0, this.roster.findIndex((hero) => hero.id === data?.heroId));
    this.core = Math.max(0, heroCores(this.selected.id).findIndex((core) => core.id === data?.starter));
    this.content = undefined;
    this.leaving = false;
  }

  private get selected(): HeroDef { return this.roster[this.hero]; }

  create() {
    setSceneFlag("subscene");
    music.start("menu");
    const key = this.textures.exists("frontier_vista") ? "frontier_vista" : "bg_orbit_vista";
    const art = this.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, key);
    art.setScale(Math.max(GAME_WIDTH / art.width, GAME_HEIGHT / art.height));
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x040c17, 0.29).setOrigin(0);
    this.add.rectangle(34, 37, 659, 496, 0x080f1c, 0.94).setOrigin(0).setStrokeStyle(1, EXPEDITION_COLOR, 0.50);
    this.add.rectangle(0, 543, GAME_WIDTH, 177, 0x070e19, 0.95).setOrigin(0);
    this.add.rectangle(48, 543, 1184, 1, EXPEDITION_COLOR, 0.62).setOrigin(0);
    text(this, 62, 59, "HÀNH TRÌNH BIÊN GIỚI", 41, "#fff5e8", "900");
    this.add.text(64, 123, "Chọn tuyến và nâng lõi qua bốn chặng. Từ cuối chặng hai, bạn có thể chốt chuyến để giữ xu. Bị hạ trước khi chốt sẽ mất xu đang mang.", {
      fontFamily: FONT, fontSize: "17px", color: "#c9d9e6", lineSpacing: 6, wordWrap: { width: 583, useAdvancedWrap: true },
    });
    this.add.rectangle(64, 210, 597, 1, EXPEDITION_COLOR, 0.30).setOrigin(0);
    text(this, 65, 229, "LÕI XUẤT PHÁT", 13, "#e6c8a7", "900").setLetterSpacing(2);
    text(this, 65, 402, `Chinh phục cả chuyến  ·  Thưởng thêm ${EXPEDITION_FINISH_BONUS} xu`, 15, "#ffcf9a", "700");
    new Button(this, 319, 479, 505, 58, "XUẤT PHÁT", () => this.launch(), EXPEDITION_COLOR).setSelected(true);
    new Button(this, 125, 680, 155, 40, "Về sảnh", () => this.back(), EXPEDITION_COLOR, true);
    if (!isMobileUi()) {
      text(this, 640, 680, "A/D  Đổi chiến binh  ·  1/2  Chọn lõi  ·  Enter  Xuất phát", 13, "#aebfcf", "700").setOrigin(0.5);
    } else {
      text(this, 640, 680, "Chạm chọn chiến binh và lõi khởi đầu, sau đó bấm Xuất phát", 13, "#aebfcf", "700").setOrigin(0.5);
    }
    this.renderSelection();
    this.cameras.main.fadeIn(260, 6, 12, 25);

    const keyboard = this.input.keyboard;
    keyboard?.on("keydown", this.onKey, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => keyboard?.off("keydown", this.onKey, this));
  }

  private renderSelection() {
    this.content?.destroy();
    const root = this.content = this.add.container();
    const selected = this.selected;
    const portraitKey = heroArtKey(selected.id, getSelectedSkin(selected.id));
    const heroArt = addImg(this, 1000, 462, hasTex(this, portraitKey) ? portraitKey : heroArtKey(selected.id));
    heroArt.setOrigin(0.5, 1).setScale(Math.min(385 / heroArt.width, 408 / heroArt.height));
    const light = this.add.image(995, 350, "glow").setTint(selected.color).setScale(2.5).setAlpha(0.35).setBlendMode(Phaser.BlendModes.ADD);
    root.add([light, heroArt]);
    const record = loadProgress().expeditionRecords[selected.id];
    root.add(this.add.rectangle(992, 474, 477, 88, 0x0b1421, 0.96).setStrokeStyle(1, selected.color, 0.54));
    root.add(text(this, 778, 445, selected.name, 24, "#f8fcff", "900"));
    const stats = record
      ? `Xa nhất ${record.farthest}/${EXPEDITION_LENGTH}  ·  Về đích ${record.clears}  ·  Kỷ lục ${record.bestScore.toLocaleString("vi-VN")}\n${record.runs} chuyến  ·  Chốt sớm ${record.withdrawals}`
      : `Chưa chạy Hành Trình  ·  ${selected.role}`;
    root.add(text(this, 779, 478, stats, 14, hex(selected.color), "700").setWordWrapWidth(423).setLineSpacing(1));
    heroCores(selected.id).forEach((core, index) => {
      const x = 210 + index * 301;
      const button = new Button(this, x, 300, 284, 86, "", () => this.pickCore(index), selected.color, true).setSelected(this.core === index);
      const iconKey = coreArtKey(core);
      const icon = this.add.image(-98, 0, this.textures.exists(iconKey) ? iconKey : "item_chip").setDisplaySize(59, 59);
      const slot = core.signature.slot === "skill1" ? "K" : "L";
      button.add([
        icon,
        text(this, -56, -18, core.name, 13, "#f2f7fd", "900").setOrigin(0, 0.5).setWordWrapWidth(176),
        text(this, -56, 15, `${slot}  ·  Cấp I`, 13, hex(selected.color), "800").setOrigin(0, 0.5),
      ]);
      root.add(button);
    });
    const core = heroCores(selected.id)[this.core];
    if (core) root.add(text(this, 65, 358, core.desc, 14, "#b7cbdb", "700"));
    this.roster.forEach((hero, index) => {
      const x = 122 + index * 172.5;
      const card = new Button(this, x, 594, 156, 80, "", () => this.pickHero(index), hero.color, true).setSelected(index === this.hero);
      const icon = addImg(this, -52, 0, heroArtKey(hero.id));
      icon.setScale(Math.min(39 / icon.width, 55 / icon.height));
      card.add([icon, text(this, -24, 0, hero.name, 12, "#eaf6fa", "800").setOrigin(0, 0.5).setWordWrapWidth(94)]);
      root.add(card);
    });
  }

  private pickHero(index: number) {
    this.hero = (index + this.roster.length) % this.roster.length;
    this.core = 0;
    this.renderSelection();
  }

  private pickCore(index: number) {
    if (!heroCores(this.selected.id)[index]) return;
    this.core = index;
    this.renderSelection();
  }

  private onKey(event: KeyboardEvent) {
    if (event.repeat || this.leaving) return;
    if (event.code === "Escape") this.back();
    if (event.code === "Enter") this.launch();
    if (event.code === "KeyA" || event.code === "ArrowLeft") this.pickHero(this.hero - 1);
    if (event.code === "KeyD" || event.code === "ArrowRight") this.pickHero(this.hero + 1);
    if (event.code === "Digit1" || event.code === "Digit2") this.pickCore(event.code === "Digit1" ? 0 : 1);
  }

  private launch() {
    if (this.leaving) return;
    this.leaving = true;
    sfx.unlock();
    this.scene.start("game", {
      mode: "expedition", heroes: [this.selected.id],
      expeditionStarter: heroCores(this.selected.id)[this.core]?.id,
    });
  }

  private back() {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start("menu");
  }
}
