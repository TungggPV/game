import Phaser from "phaser";
import { FONT, GAME_WIDTH, hex } from "../config/constants";
import { addImg } from "../systems/assets";
import { isMobileUi, setSceneFlag } from "../systems/controls";
import { loadProgress, saveProgress, unlockEntry } from "../systems/progress";
import { sfx } from "../systems/sfx";
import { archiveBackdrop, Button, ButtonGroup, text } from "../ui/widgets";
import { openPlayerPanel } from "../ui/playerPanel";
import type { DispatchData } from "./DispatchScene";

type UpgradeBranch = {
  id: "hp" | "energy" | "cooldown" | "damage";
  name: string;
  icon: string;
  desc: string;
  bonusText: (level: number) => string;
};

const BRANCHES: UpgradeBranch[] = [
  {
    id: "hp",
    name: "Sinh Lực",
    icon: "item_health",
    desc: "+15 HP tối đa mỗi cấp",
    bonusText: (lvl) => `+${lvl * 15} HP`,
  },
  {
    id: "energy",
    name: "Năng Lượng",
    icon: "cryo_archon_icon_skill1",
    desc: "+8 Năng lượng khởi đầu & tốc độ nạp mỗi cấp",
    bonusText: (lvl) => `+${lvl * 8} Năng lượng`,
  },
  {
    id: "cooldown",
    name: "Kỹ Thuật",
    icon: "volt_sentinel_icon_skill2",
    desc: "-4% thời gian hồi chiêu mỗi cấp",
    bonusText: (lvl) => `-${lvl * 4}% Hồi chiêu`,
  },
  {
    id: "damage",
    name: "Hỏa Lực",
    icon: "nova_blade_icon_basic",
    desc: "+5% Sát thương đòn đánh & kỹ năng mỗi cấp",
    bonusText: (lvl) => `+${lvl * 5}% Sát thương`,
  },
];

const UPGRADE_COSTS = [150, 300, 500, 800, 1200];
const BRANCH_COLORS = [0xff9aae, 0x7af3f1, 0xb0b7ff, 0xffc276];

export class WorkshopScene extends Phaser.Scene {
  private group!: ButtonGroup;
  private dispatch?: DispatchData;

  constructor() {
    super("workshop");
  }

  init(data?: { dispatch?: DispatchData }) {
    this.dispatch = data?.dispatch;
  }

  create() {
    setSceneFlag("subscene");
    this.cameras.main.fadeIn(220, 8, 13, 23);
    archiveBackdrop(this, "lobby_hangar");
    text(this, 48, 29, "XƯỞNG GIÁP", 47, "#f2f7f9", "900").setStroke("#080d17", 0);
    text(this, 50, 94, "Nâng cấp vĩnh viễn cho tất cả chiến binh.", 16, "#a9baca", "600");

    const p = loadProgress();
    text(this, GAME_WIDTH - 94, 32, "SỐ DƯ", 12, "#a9baca", "800").setLetterSpacing(2).setOrigin(1, 0);
    text(this, GAME_WIDTH - 94, 53, `${new Intl.NumberFormat("vi-VN").format(p.coins)} XU`, 30, "#ffc276", "900").setOrigin(1, 0);
    new Button(this, 855, 62, 218, 46, "Cửa hàng & Kho đồ", () =>
      openPlayerPanel("shop", () => this.scene.restart({ dispatch: this.dispatch })), 0xffc276, true);

    const buttons: Button[] = [];

    BRANCHES.forEach((b, i) => {
      const x = 189 + i * 301;
      const y = 372;
      const color = BRANCH_COLORS[i];
      const root = this.add.container(x, y);
      const bg = this.add.rectangle(0, 0, 282, 404, 0x101927, 0.96).setStrokeStyle(1, color, 0.36);
      const rail = this.add.rectangle(-141, -202, 56, 2, color, 0.95).setOrigin(0);
      const bezel = this.add.rectangle(0, -133, 80, 80, 0x0b1422).setStrokeStyle(1, color, 0.44);
      const icon = addImg(this, 0, -133, b.icon);
      icon.setScale(Math.min(67 / icon.width, 67 / icon.height));
      const name = text(this, 0, -70, b.name, 23, "#f2f7f9", "900").setOrigin(0.5);
      const desc = this.add.text(0, -28, b.desc, {
        fontFamily: FONT,
        fontSize: "14px",
        color: "#a9baca",
        align: "center",
        wordWrap: { width: 220 },
      }).setOrigin(0.5);

      const curLevel = p.upgrades[b.id] ?? 0;
      const cost = curLevel < 5 ? UPGRADE_COSTS[curLevel] : 0;
      const btnText = curLevel >= 5 ? "ĐẠT CẤP TỐI ĐA" : `NÂNG CẤP · ${cost} XU`;
      const level = text(this, -110, 21, `CẤP ${curLevel} / 5`, 12, "#a9baca", "800").setLetterSpacing(1);
      const bonus = text(this, 110, 82, curLevel ? b.bonusText(curLevel) : "—", 14, hex(color), "800").setOrigin(1, 0.5);
      const bonusLabel = text(this, -110, 82, "Hiện tại", 13, "#a9baca", "600").setOrigin(0, 0.5);
      const divider = this.add.rectangle(0, 106, 222, 1, color, 0.24);

      const buyBtn = new Button(this, 0, 145, 222, 43, btnText, () => this.buyUpgrade(b.id), color, true);
      if (curLevel >= 5 || p.coins < cost) {
        buyBtn.setAlpha(0.6);
      }

      const pips = this.add.container(-110, 47);
      for (let s = 0; s < 5; s += 1) {
        const fill = s < curLevel ? color : 0x2d3c50;
        pips.add(this.add.rectangle(s * 45, 0, 40, 6, fill).setOrigin(0));
      }

      root.add([bg, rail, bezel, icon, name, desc, level, pips, bonusLabel, bonus, divider, buyBtn]);
      buttons.push(buyBtn);
    });

    const mobile = isMobileUi();
    const backText = this.dispatch
      ? (mobile ? "← Về điều phối" : "← Về điều phối · Esc")
      : (mobile ? "← Về sảnh" : "← Về sảnh · Esc");
    const backBtn = new Button(this, 150, 619, 204, 42, backText, () => this.backToMenu(), 0x7af3f1, true);
    text(this, 1232, 688, mobile ? "Chạm vào thẻ để nâng cấp giáp" : "A / D hoặc ← / →  Chọn     Enter  Xác nhận", 13, "#a9baca", "600").setOrigin(1, 0);
    buttons.push(backBtn);

    this.group = new ButtonGroup(this, buttons, true);
    this.group.reset();

    const esc = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    esc?.on("down", () => this.backToMenu());
    this.events.once("shutdown", () => esc?.removeAllListeners());
  }

  private buyUpgrade(id: "hp" | "energy" | "cooldown" | "damage") {
    const p = loadProgress();
    const curLevel = p.upgrades[id] ?? 0;
    if (curLevel >= 5) return;
    const cost = UPGRADE_COSTS[curLevel];
    if (p.coins < cost) {
      sfx.warn();
      return;
    }
    p.coins -= cost;
    p.upgrades[id] = curLevel + 1;
    saveProgress(p);
    sfx.confirm();
    if (p.upgrades[id] >= 5) {
      unlockEntry("achievements", "workshop_master");
    }
    this.scene.restart({ dispatch: this.dispatch });
  }

  private backToMenu() {
    sfx.select();
    this.scene.start(this.dispatch ? "dispatch" : "menu", this.dispatch);
  }

  update() {
    this.group.update();
  }
}
