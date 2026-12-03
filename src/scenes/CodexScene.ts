import Phaser from "phaser";
import { ACHIEVEMENTS } from "../config/achievements";
import { CODEX_ENTRIES } from "../config/codex";
import { FONT, GAME_HEIGHT, GAME_WIDTH, hex } from "../config/constants";
import type { EnemyType } from "../config/content";
import { ENEMY_CORE, resolveEnemyArt } from "../config/enemyArt";
import { heroById } from "../config/heroes";
import { ALL_ARMOR_CORES, CORE_FAMILIES, coreArtKey, RARITY_COLORS } from "../systems/armorCores";
import { addImg, hasTex } from "../systems/assets";
import { isMobileUi, setSceneFlag } from "../systems/controls";
import { loadProgress } from "../systems/progress";
import { sfx } from "../systems/sfx";
import { archiveBackdrop, Button, ButtonGroup, text } from "../ui/widgets";

type TabType = "codex" | "cores" | "reactions" | "achievements";
const TABS: [TabType, string][] = [
  ["codex", "Chiến binh & Quái"], ["cores", "Lõi giáp"],
  ["reactions", "Nguyên tố"], ["achievements", "Thành tựu"],
];

export class CodexScene extends Phaser.Scene {
  private tab: TabType = "codex";
  private listContainer!: Phaser.GameObjects.Container;
  private group!: ButtonGroup;
  private scrollY = 0;
  private maxScroll = 0;
  private scrollTrack!: Phaser.GameObjects.Rectangle;
  private scrollThumb!: Phaser.GameObjects.Rectangle;
  private scrollKeys!: { up: Phaser.Input.Keyboard.Key; down: Phaser.Input.Keyboard.Key; w: Phaser.Input.Keyboard.Key; s: Phaser.Input.Keyboard.Key; esc: Phaser.Input.Keyboard.Key };
  private readonly viewTop = 150;
  private readonly viewHeight = 505;

  constructor() {
    super("codex");
  }

  create() {
    setSceneFlag("subscene");
    this.scrollY = 0;
    this.maxScroll = 0;
    this.cameras.main.fadeIn(220, 8, 13, 23);
    archiveBackdrop(this, "lobby_hangar");
    text(this, 48, 20, "SỔ TAY CHIẾN THUẬT", 42, "#f2f7f9", "900").setStroke("#080d17", 0);

    const buttons = TABS.map(([tab, label], index) =>
      new Button(this, 130 + index * 180, 102, 164, 38, label, () => this.switchTab(tab), 0x7af3f1, true));
    const mobile = isMobileUi();
    buttons.push(new Button(this, GAME_WIDTH - 130, 102, 164, 38, mobile ? "← Về sảnh" : "← Về sảnh · Esc", () => this.backToMenu(), 0x7af3f1, true));

    const maskShape = this.make.graphics({ x: 0, y: 0 }, false);
    maskShape.fillStyle(0xffffff).fillRect(47, this.viewTop - 1, GAME_WIDTH - 94, this.viewHeight + 2);
    this.listContainer = this.add.container(48, this.viewTop);
    this.listContainer.setMask(maskShape.createGeometryMask());

    this.scrollTrack = this.add.rectangle(GAME_WIDTH - 26, this.viewTop + this.viewHeight / 2, 4, this.viewHeight, 0x32445a, 0.7).setVisible(false);
    this.scrollThumb = this.add.rectangle(GAME_WIDTH - 26, this.viewTop, 4, 80, 0x7af3f1, 0.9).setOrigin(0.5, 0).setVisible(false);
    text(this, 48, GAME_HEIGHT - 32, mobile ? "Kéo lên / xuống để xem thêm" : "Kéo, cuộn hoặc dùng ↑ / ↓ để xem thêm", 13, "#a9baca", "600");

    this.renderContent();

    this.group = new ButtonGroup(this, buttons, true);
    this.group.select(TABS.findIndex(([tab]) => tab === this.tab));
    this.group.reset();

    const K = Phaser.Input.Keyboard.KeyCodes;
    this.scrollKeys = this.input.keyboard!.addKeys({
      up: K.UP, down: K.DOWN, w: K.W, s: K.S, esc: K.ESC,
    }) as typeof this.scrollKeys;
    this.scrollKeys.esc.on("down", () => this.backToMenu());

    const onWheel = (_ptr: Phaser.Input.Pointer, _objs: unknown[], _dx: number, dy: number) => {
      this.scrollBy(dy * 0.6);
    };
    this.input.on("wheel", onWheel);
    let dragId = -1;
    let dragY = 0;
    const onDown = (pointer: Phaser.Input.Pointer) => {
      if (pointer.y >= this.viewTop && pointer.y <= this.viewTop + this.viewHeight) {
        dragId = pointer.id;
        dragY = pointer.y;
      }
    };
    const onMove = (pointer: Phaser.Input.Pointer) => {
      if (pointer.id === dragId && pointer.isDown) {
        this.scrollBy(dragY - pointer.y);
        dragY = pointer.y;
      }
    };
    const onUp = (pointer: Phaser.Input.Pointer) => {
      if (pointer.id === dragId) dragId = -1;
    };
    this.input.on("pointerdown", onDown).on("pointermove", onMove).on("pointerup", onUp).on("pointerupoutside", onUp);
    this.events.once("shutdown", () => {
      this.input.off("wheel", onWheel);
      this.input.off("pointerdown", onDown).off("pointermove", onMove).off("pointerup", onUp).off("pointerupoutside", onUp);
      this.scrollKeys.esc.removeAllListeners();
      maskShape.destroy();
    });
  }

  private scrollBy(delta: number) {
    if (this.maxScroll <= 0) return;
    this.scrollY = Phaser.Math.Clamp(this.scrollY + delta, 0, this.maxScroll);
    this.listContainer.y = this.viewTop - this.scrollY;
    const ratio = this.scrollY / this.maxScroll;
    const travel = this.viewHeight - this.scrollThumb.height;
    this.scrollThumb.y = this.viewTop + travel * ratio;
  }

  private switchTab(tab: TabType) {
    this.tab = tab;
    const idx = TABS.findIndex(([tabId]) => tabId === tab);
    if (idx >= 0) this.group?.select(idx);
    sfx.select();
    this.renderContent();
  }

  private renderContent() {
    this.listContainer.removeAll(true);
    this.scrollY = 0;
    this.listContainer.y = this.viewTop;
    let contentHeight = 0;
    const p = loadProgress();

    if (this.tab === "codex") {
      const entries = CODEX_ENTRIES;
      entries.forEach((e, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const x = col * 596;
        const y = row * 115;

        const unlocked = p.codex.includes(e.id) || e.category === "hero";
        const enemyType = e.category === "enemy" ? e.id as EnemyType : null;
        const enemyColor = unlocked && enemyType ? ENEMY_CORE[enemyType] : undefined;
        const card = this.add.container(x, y);
        const bg = this.add.rectangle(0, 0, 579, 104, 0x101927, 0.96).setOrigin(0).setStrokeStyle(1, enemyColor ?? 0x557085, 0.55);
        const bezel = this.add.rectangle(10, 10, 80, 84, 0x0b1422).setOrigin(0).setStrokeStyle(1, enemyColor ?? 0x557085, 0.45);
        card.add([bg, bezel]);

        if (unlocked) {
          const sprite = enemyType ? resolveEnemyArt(this, enemyType) : `${e.id}_art`;
          if (hasTex(this, sprite)) {
            const art = addImg(this, 50, 53, sprite);
            art.setScale(Math.min(70 / art.width, 77 / art.height));
            card.add(art);
          }
          const title = text(this, 107, 13, e.name, 19, "#f2f7f9", "900");
          const tag = text(this, 107, 41, e.elementOrRole, 13, enemyColor ? hex(enemyColor) : "#7af3f1", "700");
          const desc = text(this, 107, 64, e.desc, 12, "#a9baca", "600").setWordWrapWidth(450);
          const stats = text(this, 566, 18, e.stats, 11, "#ffc276", "700").setOrigin(1, 0);
          card.add([title, tag, desc, stats]);
        } else {
          const symbol = text(this, 50, 52, "?", 31, "#7f98ad", "800").setOrigin(0.5);
          const locked = text(this, 107, 35, "Đối thủ chưa gặp", 17, "#a9baca", "700");
          card.add([symbol, locked]);
        }
        this.listContainer.add(card);
      });
      contentHeight = Math.max(0, Math.ceil(entries.length / 2) - 1) * 115 + 104;
    } else if (this.tab === "cores") {
      ALL_ARMOR_CORES.forEach((c, i) => {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const x = col * 397;
        const y = row * 105;
        const rColor = RARITY_COLORS[c.rarity];

        const card = this.add.container(x, y);
        const bg = this.add.rectangle(0, 0, 381, 94, 0x101927, 0.96).setOrigin(0).setStrokeStyle(1, rColor.main, 0.44);
        const icon = this.add.image(45, 47, coreArtKey(c)).setDisplaySize(78, 78);
        const name = text(this, 92, 12, c.name, 15, "#ffffff", "900");
        const rarity = text(this, 369, 14, c.signature ? "LÕI RIÊNG" : rColor.label, 10, hex(rColor.main), "800").setOrigin(1, 0);
        const families = c.signature ? heroById(c.signature.heroId).name : c.tags.map((tag) => CORE_FAMILIES[tag].name).join(" · ");
        const tags = text(this, 92, 34, families, 11, "#7af3f1", "700");
        const desc = this.add.text(92, 53, c.desc, {
          fontFamily: FONT,
          fontSize: "11px",
          color: "#a9baca",
          wordWrap: { width: 276 },
        });

        card.add([bg, icon, name, rarity, tags, desc]);
        this.listContainer.add(card);
      });
      contentHeight = Math.max(0, Math.ceil(ALL_ARMOR_CORES.length / 3) - 1) * 105 + 94;
    } else if (this.tab === "reactions") {
      const reactions = [
        {
          name: "QUÁ TẢI (OVERLOAD)",
          elements: "Hỏa (Pyro) + Lôi (Electro)",
          effect: "Tạo vụ nổ năng lượng diện rộng bán kính 140px gây 70 sát thương cực lớn và hất văng đối thủ.",
          color: 0xff6a1a,
          icon: "💥",
        },
        {
          name: "SIÊU DẪN (SUPERCONDUCT)",
          elements: "Băng (Cryo) + Lôi (Electro)",
          effect: "Phát nổ xung điện diện rộng gây 50 sát thương và làm chậm 50% tốc độ di chuyển của toàn bộ kẻ địch trong 6 giây.",
          color: 0x9fe8ff,
          icon: "⚡",
        },
        {
          name: "TAN CHẢY (MELT)",
          elements: "Hỏa (Pyro) + Băng (Cryo)",
          effect: "Kích hoạt bộc phá nguyên tố gây 95 sát thương cực đại (x2 sát thương phản ứng bộc phá).",
          color: 0xffe45c,
          icon: "🔥",
        },
        {
          name: "KẾT TINH (CRYSTALLIZE)",
          elements: "Nham (Geo) + Hỏa / Băng / Lôi",
          effect: "Gây 140 sát thương Posture làm tụt thanh Phá Giáp cực nhanh, tạo mảnh pha lê hấp thu năng lượng (+15 Energy).",
          color: 0xcca052,
          icon: "💎",
        },
      ];

      reactions.forEach((r, i) => {
        const x = 0;
        const y = i * 125;
        const card = this.add.container(x, y);
        const bg = this.add.rectangle(0, 0, 1175, 110, 0x101927, 0.96).setOrigin(0).setStrokeStyle(1, r.color, 0.52);
        const icon = text(this, 40, 55, r.icon, 36, "#ffffff", "900").setOrigin(0.5);
        const title = text(this, 85, 18, r.name, 22, hex(r.color), "900");
        const formula = text(this, 85, 46, `Nguyên tố kích hoạt: ${r.elements}`, 15, "#ffffff", "800");
        const desc = text(this, 85, 74, `Hiệu ứng: ${r.effect}`, 14, "#c8dcea", "600");

        card.add([bg, icon, title, formula, desc]);
        this.listContainer.add(card);
      });
      contentHeight = Math.max(0, reactions.length - 1) * 125 + 110;
    } else {
      ACHIEVEMENTS.forEach((a, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const x = col * 596;
        const y = row * 82;

        const unlocked = p.achievements.includes(a.id);
        const card = this.add.container(x, y);
        const bg = this.add.rectangle(0, 0, 579, 72, 0x101927, 0.96).setOrigin(0).setStrokeStyle(1, unlocked ? 0xffc276 : 0x557085, 0.55);

        const icon = text(this, 26, 36, unlocked ? a.icon : "🔒", 26, "#ffffff", "900").setOrigin(0.5);
        const title = text(this, 60, 14, a.title, 18, unlocked ? "#ffe45c" : "#6a7d90", "900");
        const desc = text(this, 60, 40, a.desc, 14, unlocked ? "#c8dcea" : "#4a5b6c", "600");
        const status = text(this, 564, 20, unlocked ? "ĐÃ ĐẠT" : "CHƯA ĐẠT", 12, unlocked ? "#7af3f1" : "#a9baca", "800").setOrigin(1, 0.5);

        card.add([bg, icon, title, desc, status]);
        this.listContainer.add(card);
      });
      contentHeight = Math.max(0, Math.ceil(ACHIEVEMENTS.length / 2) - 1) * 82 + 72;
    }

    this.maxScroll = Math.max(0, contentHeight - this.viewHeight);
    const showBar = this.maxScroll > 0;
    this.scrollTrack.setVisible(showBar);
    this.scrollThumb.setVisible(showBar);
    if (showBar) {
      this.scrollThumb.height = Math.max(40, Math.round((this.viewHeight / contentHeight) * this.viewHeight));
      this.scrollThumb.y = this.viewTop;
    }
  }

  private backToMenu() {
    sfx.select();
    this.scene.start("menu");
  }

  update(_t: number, dms: number) {
    this.group.update();
    if (this.scrollKeys.up.isDown || this.scrollKeys.w.isDown) this.scrollBy(-dms * 0.45);
    if (this.scrollKeys.down.isDown || this.scrollKeys.s.isDown) this.scrollBy(dms * 0.45);
  }
}
