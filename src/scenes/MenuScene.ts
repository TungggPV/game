import Phaser from "phaser";
import { FONT, GAME_HEIGHT, GAME_WIDTH, hex, type GameMode } from "../config/constants";
import { getDailyDateString } from "../config/daily";
import { resolveEnemyArt } from "../config/enemyArt";
import {
  HEROES, cycleSelectedSkin, getHeroSkinDisplay, getUnlockedHeroSkins, getSelectedSkin, setSelectedSkin,
  type ArmorSkinId, type HeroDef, type HeroSkinDisplay,
} from "../config/heroes";
import { RIFT_WAVES } from "../config/rift";
import { ECHO_ACCENT, ECHO_DIFFICULTIES, type EchoDifficulty } from "../config/echo";
import { addImg, hasTex, heroKey, setTex } from "../systems/assets";
import { isMobileUi, setSceneFlag } from "../systems/controls";
import { getDifficulty, setDifficulty, type DifficultyLevel } from "../systems/difficulty";
import { getDailyRecord, getEchoRecord, getEndlessLeaderboard, loadProgress } from "../systems/progress";
import { sfx } from "../systems/sfx";
import { voice } from "../systems/voice";
import { music } from "../systems/music";
import { mountMobileLobby, unmountMobileLobby } from "../ui/mobileLobby";
import { openCampaignBossPanel, type CampaignBossSelection } from "../ui/campaignBossPanel";
import { openPlayerPanel } from "../ui/playerPanel";
import { skinCrestKey } from "../ui/skinCrests";
import { Button } from "../ui/widgets";

type ModeEntry = { id: GameMode; label: string; hint: string };

const STANDARD_MODES: ModeEntry[] = [
  { id: "solo", label: "CHIẾN DỊCH", hint: "Đảo Mạch · Đổi đòn để nạp xung, lướt qua cổng để hồi giáp hoặc quét địch." },
  { id: "coop", label: "ĐỒNG ĐỘI", hint: "Hai người phối hợp chiến đấu trên cùng một máy." },
  { id: "pk", label: "ĐỐI KHÁNG", hint: "Đấu tay đôi với người chơi khác hoặc với bot." },
  { id: "endless", label: "VÔ TẬN", hint: "Sống sót qua các đợt quái. Địa hình đổi điều kiện mỗi 5 đợt." },
  { id: "bossrush", label: "LIÊN ĐẤU TRÙM", hint: "Hạ 3 trùm liên tiếp. Hồi 30% máu sau mỗi trận." },
  { id: "daily", label: "HẰNG NGÀY", hint: "Thử thách thay đổi mỗi ngày, chung thiết lập cho mọi người." },
];
const RIFT_MODE: ModeEntry = { id: "rift", label: "KHE NỨT", hint: "Chọn chiến binh và độ khó trước khi vào Khe Nứt." };
const RIFT_MODE_INDEX = STANDARD_MODES.length;
const FORGE_MODE: ModeEntry = { id: "forge", label: "LÒ CỘNG HƯỞNG", hint: "Vượt từng đợt rồi chọn chốt xu hoặc nâng nhiệt để đấu Titan." };
const FORGE_MODE_INDEX = RIFT_MODE_INDEX + 1;
const ECHO_MODE: ModeEntry = { id: "echo", label: "GA TÀN ẢNH", hint: "Đánh trúng để ghi tàn ảnh. Lướt qua trạm để đổi thế đánh." };
const ECHO_MODE_INDEX = FORGE_MODE_INDEX + 1;
const MODES = [...STANDARD_MODES, RIFT_MODE, FORGE_MODE, ECHO_MODE];

const INK = "#f2f7f9";
const MUTED = "#a9baca";
const CYAN = 0x7af3f1;
const AMBER = 0xffc276;
const ROSE = 0xff9aae;
const RIFT = 0xd7b5ff;
const SCORE_FORMAT = new Intl.NumberFormat("vi-VN");
const HERO_X = 1038;
const HERO_FLOOR = 518;
const text = (scene: Phaser.Scene, x: number, y: number, value: string, size: number, color = INK, weight = "700") =>
  scene.add.text(x, y, value, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: weight, color });

const sectionLabel = (scene: Phaser.Scene, x: number, y: number, value: string, color = MUTED) =>
  text(scene, x, y, value, 12, color, "800").setLetterSpacing(2);

const STAT_LABELS: [keyof (typeof HEROES)[number]["stats"], string][] = [
  ["atk", "Công"],
  ["def", "Thủ"],
  ["spd", "Tốc"],
  ["skill", "Kỹ năng"],
];

export class MenuScene extends Phaser.Scene {
  private mode = 0;
  private picks: [number, number] = [0, 1];
  private modeButtons: Button[] = [];
  private diffButtons: Button[] = [];
  private echoDiffButtons: Button[] = [];
  private echoDifficulty: EchoDifficulty = "normal";
  private cards: {
    hero: HeroDef;
    root: Phaser.GameObjects.Container;
    frame: Phaser.GameObjects.Rectangle;
    idle: Phaser.GameObjects.Image;
    name: Phaser.GameObjects.Text;
    rail: Phaser.GameObjects.Rectangle;
    p1: Phaser.GameObjects.Text;
    p2: Phaser.GameObjects.Text;
  }[] = [];
  private detail!: Phaser.GameObjects.Container;
  private extraOptions!: Phaser.GameObjects.Container;
  private p2Label!: Phaser.GameObjects.Text;
  private focusLabel!: Phaser.GameObjects.Text;
  private art!: Phaser.GameObjects.Image;
  private artGlow!: Phaser.GameObjects.Image;
  private showcaseFx!: Phaser.GameObjects.Graphics;
  private lastArtKey = "";
  private artScale = 1;
  private selectedSkin!: HeroSkinDisplay;
  private roster: HeroDef[] = [];
  private pickTarget: 0 | 1 = 0;
  private pickButtons: Button[] = [];
  private startButton!: Button;
  private forgeButton!: Button;
  private echoButton!: Button;
  private bossChallengeButton!: Button;
  private bossChallengePanel?: HTMLDialogElement;
  private echoBackdrop?: Phaser.GameObjects.Image;
  private riftFace!: Phaser.GameObjects.Graphics;
  private riftHovered = false;
  private riftBackdrop?: Phaser.GameObjects.Image;
  private riftShade!: Phaser.GameObjects.Rectangle;
  private riftBossLabel!: Phaser.GameObjects.Container;
  private skinButton!: Button;
  private modeHint!: Phaser.GameObjects.Text;
  private modal?: Phaser.GameObjects.Container;
  private skinChoices: { id: ArmorSkinId; button: Button }[] = [];
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private transitioning = false;
  private mobileLobby = false;

  // PK & Difficulty options
  private pkBotLevel: "none" | "easy" | "normal" | "hard" = "none";
  private pkHandicap: number = 1.0;
  private pkAllowSameHero = true;

  constructor() {
    super("menu");
  }

  create(data?: { equipmentPanel?: "craft" | "sets" | "account"; heroId?: string; bossChallenge?: Partial<CampaignBossSelection> }) {
    setSceneFlag("menu");
    this.transitioning = false;
    this.mobileLobby = isMobileUi();
    const progress = loadProgress();
    this.roster = HEROES.filter((hero) => progress.unlocks.includes(hero.id));
    if (data?.bossChallenge) {
      const initial = data.bossChallenge;
      const hero = this.roster.find(({ id }) => id === data.heroId) ?? this.roster[0];
      this.time.delayedCall(0, () => this.openBossChallenge(hero, initial));
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.bossChallengePanel?.close();
      this.bossChallengePanel = undefined;
    });
    if (data?.equipmentPanel) {
      const panel = data.equipmentPanel;
      data.equipmentPanel = undefined;
      this.time.delayedCall(0, () => openPlayerPanel(panel, () => this.scene.restart()));
    }
    if (this.mobileLobby) {
      mountMobileLobby(this, this);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, unmountMobileLobby);
      return;
    }
    this.cards = [];
    this.modeButtons = [];
    this.diffButtons = [];
    this.pickButtons = [];
    this.pickTarget = 0;
    this.riftHovered = false;
    this.lastArtKey = "";
    this.modal = undefined;
    this.skinChoices = [];
    this.cameras.main.fadeIn(260, 8, 13, 23);

    this.buildBackdrop();
    this.buildRiftFeature();

    sectionLabel(this, 40, 25, "ELEMENT ARMOR", hex(CYAN));
    text(this, 38, 48, "HÀO QUANG", 53, INK, "900");
    text(this, 38, 101, "GIÁP", 53, INK, "900");

    [
      ["KỶ LỤC", SCORE_FORMAT.format(progress.bestScore)],
      ["XU", progress.coins >= 1_000_000 ? new Intl.NumberFormat("vi", { notation: "compact", maximumFractionDigits: 1 }).format(progress.coins) : SCORE_FORMAT.format(progress.coins)],
      ["THÀNH TỰU", SCORE_FORMAT.format(progress.achievements.length)],
    ].forEach(([label, value], index) => {
      const x = 898 + index * 115;
      sectionLabel(this, x, 28, label).setOrigin(0.5, 0);
      text(this, x, 45, value, 21, index === 1 ? hex(AMBER) : INK, "800").setOrigin(0.5, 0);
    });
    new Button(this, 306, 126, 122, 36, "Cửa hàng", () => openPlayerPanel("shop", () => this.scene.restart()), AMBER, true);
    new Button(this, 439, 126, 122, 36, "Hồ sơ", () => openPlayerPanel("account", () => this.scene.restart()), CYAN, true);

    sectionLabel(this, 42, 177, "CHẾ ĐỘ CHƠI");
    STANDARD_MODES.forEach((mode, index) => {
      const x = 118 + (index % 3) * 157;
      const y = 208 + Math.floor(index / 3) * 41;
      this.modeButtons.push(new Button(this, x, y, 150, 36, mode.label, () => this.setMode(index), CYAN, true));
    });
    this.echoButton = new Button(this, 273, 290, 462, 37, `${ECHO_MODE.label} · G`, () => this.setMode(ECHO_MODE_INDEX), ECHO_ACCENT);
    this.modeHint = text(this, 42, 314, "", 13, MUTED, "500").setWordWrapWidth(465);
    sectionLabel(this, 42, 348, "ĐỘ KHÓ");
    const difficulty = getDifficulty();
    const levels: DifficultyLevel[] = ["easy", "normal", "hard"];
    const names = ["Dễ", "Thường", "Khó"];
    levels.forEach((level, index) => {
      const button = new Button(this, 179 + index * 107, 354, 98, 31, names[index], () => {
        setDifficulty(level);
        sfx.select();
        this.diffButtons.forEach((choice, choiceIndex) => choice.setSelected(index === choiceIndex));
      }, CYAN, true);
      button.setSelected(level === difficulty);
      this.diffButtons.push(button);
    });
    this.extraOptions = this.add.container(42, 378);
    this.bossChallengeButton = new Button(this, 273, 421, 462, 42, "BOSS CHIẾN DỊCH", () => this.openBossChallenge(this.roster[this.picks[0]] ?? this.roster[0]), 0xffa17a, true);
    this.echoDiffButtons = (["normal", "nightmare"] as const).map((level, index) => {
      const rules = ECHO_DIFFICULTIES[level];
      return new Button(this, 190 + index * 127, 354, 119, 31, rules.name, () => {
        this.echoDifficulty = level;
        this.setMode(ECHO_MODE_INDEX);
      }, rules.color, true);
    });

    this.startButton = new Button(this, 273, 485, 462, 55, "BẮT ĐẦU", () => this.start(), CYAN).setSelected(true);
    text(this, 474, 485, "ENTER ↗", 11, "#173a40", "800").setOrigin(1, 0.5);

    sectionLabel(this, 42, 532, "TRANG BỊ VÀ LUYỆN TẬP");
    new Button(this, 113, 570, 142, 36, "Võ đường", () => this.startTraining(), CYAN, true);
    new Button(this, 272, 570, 142, 36, "Xưởng giáp", () => this.scene.start("workshop"), CYAN, true);
    new Button(this, 432, 570, 142, 36, "Sổ tay", () => this.scene.start("codex"), CYAN, true);
    new Button(this, 119, 619, 154, 36, "Điều phối · M", () => this.openDispatch(), 0xffc276, true);
    new Button(this, 282, 619, 154, 36, "Xếp hạng Vô Tận", () => this.openEndlessLeaderboard(), CYAN, true);
    new Button(this, 445, 619, 154, 36, "Hướng dẫn · H", () => this.toggleHelp(), CYAN, true);
    new Button(this, 154, 662, 224, 38, "BIÊN GIỚI · B", () => this.openFrontier(), AMBER, true);
    this.forgeButton = new Button(this, 392, 662, 228, 38, "LÒ CỘNG HƯỞNG · F", () => this.setMode(FORGE_MODE_INDEX), AMBER, true);

    this.artGlow = this.add.image(HERO_X, 352, "glow").setBlendMode(Phaser.BlendModes.ADD).setScale(3);
    this.showcaseFx = this.add.graphics();
    this.art = addImg(this, HERO_X, HERO_FLOOR, `${this.roster[0].id}_art`).setOrigin(0.5, 1);
    this.riftBossLabel = this.add.container(HERO_X, 516).setVisible(false);
    this.riftBossLabel.add([
      this.add.rectangle(0, 12, 162, 24, 0x141123, 0.94).setStrokeStyle(1, RIFT, 0.5),
      sectionLabel(this, 0, 12, "ARCHON ZERO", hex(RIFT)).setOrigin(0.5),
    ]);
    this.detail = this.add.container(559, 127);
    this.focusLabel = sectionLabel(this, 559, 107, "").setVisible(false);
    this.skinButton = new Button(this, 700, 510, 282, 33, "", () => this.openSkinChooser(), AMBER, true);

    sectionLabel(this, 540, 558, `CHIẾN BINH · ${this.roster.length}/${HEROES.length}`);
    this.p2Label = text(this, 742, 557, "", 12, hex(ROSE), "700");
    (["P1", "P2"] as const).forEach((label, index) => {
      this.pickButtons.push(new Button(this, 1147 + index * 65, 562, 58, 25, label, () => {
        this.pickTarget = index === 0 ? 0 : 1;
        this.refresh();
      }, index === 0 ? CYAN : ROSE, true));
    });

    const cardWidth = Math.min(112, (698 - (this.roster.length - 1) * 8) / this.roster.length);
    const cardHeight = 104;
    this.roster.forEach((hero, index) => {
      const root = this.add.container(540 + index * (cardWidth + 8), 581);
      const frame = this.add.rectangle(0, 0, cardWidth, cardHeight, 0x101927, 0.96).setOrigin(0);
      const rail = this.add.rectangle(8, cardHeight - 2, cardWidth - 16, 2, hero.color).setOrigin(0);
      const idle = addImg(this, cardWidth / 2, 82, heroKey(hero.id, "idle")).setOrigin(0.5, 1);
      const name = text(this, cardWidth / 2, cardHeight - 13, hero.name, 11, MUTED, "700").setOrigin(0.5);
      const p1 = text(this, 5, 4, "P1", 10, hex(CYAN), "800");
      const p2 = text(this, cardWidth - 5, 4, "P2", 10, hex(ROSE), "800").setOrigin(1, 0);
      root.add([frame, rail, idle, name, p1, p2]);
      frame.setInteractive({ useHandCursor: true })
        .on("pointerover", () => name.setColor(INK))
        .on("pointerout", () => {
          const picked = index === this.picks[0] || (this.isTwoPlayerOrPk() && index === this.picks[1]);
          name.setColor(picked ? INK : MUTED);
        })
        .on("pointerdown", () => this.pick(this.pickTarget, index));
      this.cards.push({ hero, root, frame, idle, name, rail, p1, p2 });
    });

    text(this, 42, 692, "Tab  Chế độ     A / D  Chọn P1     ← / →  Chọn P2", 13, MUTED, "600");
    text(this, 1238, 692, "C  Đổi giáp     H  Hướng dẫn", 13, MUTED, "600").setOrigin(1, 0);

    const K = Phaser.Input.Keyboard.KeyCodes;
    if (this.input.keyboard) {
      this.keys = this.input.keyboard.addKeys({
        a: K.A, d: K.D, left: K.LEFT, right: K.RIGHT, tab: K.TAB, enter: K.ENTER,
        j: K.J, space: K.SPACE, h: K.H, esc: K.ESC, c: K.C, r: K.R, m: K.M, b: K.B, f: K.F, g: K.G,
      }) as Record<string, Phaser.Input.Keyboard.Key>;
      this.input.keyboard.addCapture([K.TAB, K.SPACE]);
    }
    const unlockSound = () => {
      sfx.unlock();
      voice.unlock();
      music.start("menu");
    };
    this.input.once("pointerdown", unlockSound);
    this.input.keyboard?.once("keydown", unlockSound);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off("pointerdown", unlockSound);
      this.input.keyboard?.off("keydown", unlockSound);
    });

    this.setMode(this.mode, true);
  }

  update(timeMs: number) {
    if (this.mobileLobby) return;
    const t = timeMs / 1000;
    const bob = Math.sin(t * 2.1) * 2.5;
    this.art.setY(HERO_FLOOR + bob).setScale(this.artScale, this.artScale * (1 + Math.sin(t * 2.1) * 0.003));
    this.artGlow.setAlpha(0.20 + Math.sin(t * 2.4) * 0.04);
    const energy = this.showcaseFx;
    energy.clear();
    const echo = this.mode === ECHO_MODE_INDEX;
    const color = echo ? ECHO_ACCENT : this.mode === RIFT_MODE_INDEX ? RIFT : this.selectedSkin.color;
    energy.lineStyle(1, color, 0.3);
    energy.strokeEllipse(HERO_X, HERO_FLOOR + 3, 310, 48);
    energy.lineStyle(1, color, 0.12);
    energy.strokeEllipse(HERO_X, HERO_FLOOR + 3, 356, 63);
    energy.fillStyle(echo ? ECHO_ACCENT : this.mode === RIFT_MODE_INDEX ? RIFT : this.selectedSkin.light, 0.6);
    for (let i = 0; i < 4; i += 1) {
      const angle = t * 0.85 + i * Math.PI / 2;
      energy.fillCircle(HERO_X + Math.cos(angle) * 155, HERO_FLOOR + 3 + Math.sin(angle) * 24, 1.6);
    }

    if (!this.keys || this.bossChallengePanel?.open) return;
    const pressed = (key: string) => Phaser.Input.Keyboard.JustDown(this.keys[key]);
    if (this.modal) {
      if (this.skinChoices.length > 0 && pressed("c")) this.cycleSkin();
      if (pressed("h") || pressed("esc") || pressed("enter") || pressed("j")) this.closeModal();
      return;
    }
    if (pressed("a")) this.pick(0, this.picks[0] - 1);
    if (pressed("d")) this.pick(0, this.picks[0] + 1);
    if (this.isTwoPlayerOrPk()) {
      if (pressed("left")) this.pick(1, this.picks[1] - 1);
      if (pressed("right")) this.pick(1, this.picks[1] + 1);
    }
    if (pressed("tab")) this.setMode(this.mode + 1);
    if (pressed("r")) this.setMode(RIFT_MODE_INDEX);
    if (pressed("f")) this.setMode(FORGE_MODE_INDEX);
    if (pressed("g")) this.setMode(ECHO_MODE_INDEX);
    if (pressed("c")) this.cycleSkin();
    if (pressed("h")) this.toggleHelp();
    if (pressed("m")) { this.openDispatch(); return; }
    if (pressed("b")) { this.openFrontier(); return; }
    if (pressed("enter") || pressed("j") || pressed("space")) this.start();
  }

  private buildBackdrop() {
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x080d17).setOrigin(0);
    const backdrop = addImg(this, GAME_WIDTH / 2, GAME_HEIGHT / 2, hasTex(this, "forge_vista") ? "forge_vista" : "lobby_hangar");
    backdrop.setScale(Math.max(GAME_WIDTH / backdrop.width, GAME_HEIGHT / backdrop.height)).setAlpha(0.72);
    this.riftBackdrop = hasTex(this, "rift_lobby_art")
      ? addImg(this, GAME_WIDTH / 2, GAME_HEIGHT / 2, "rift_lobby_art")
      : undefined;
    if (this.riftBackdrop) {
      const art = this.riftBackdrop;
      art.setScale(Math.max(GAME_WIDTH / art.width, GAME_HEIGHT / art.height)).setAlpha(0.82).setVisible(false);
    }
    this.echoBackdrop = hasTex(this, "echo_vista") ? addImg(this, GAME_WIDTH / 2, GAME_HEIGHT / 2, "echo_vista") : undefined;
    if (this.echoBackdrop) {
      const art = this.echoBackdrop;
      art.setScale(Math.max(GAME_WIDTH / art.width, GAME_HEIGHT / art.height)).setAlpha(0.9).setVisible(false);
    }
    this.riftShade = this.add.rectangle(521, 86, 759, 462, 0x230835, this.riftBackdrop ? 0.14 : 0.62).setOrigin(0).setVisible(false);
    const panels = this.add.graphics();
    panels.fillStyle(0x080d17, 0.94).fillRect(0, 0, 521, GAME_HEIGHT);
    panels.fillStyle(0x080d17, 0.83).fillRect(521, 0, 759, 86);
    panels.fillStyle(0x080d17, 0.88).fillRect(521, 548, 759, 172);
    panels.fillGradientStyle(0x080d17, 0x080d17, 0x080d17, 0x080d17, 0.98, 0.08, 0.98, 0.08)
      .fillRect(521, 86, 412, 462);
    panels.lineStyle(1, 0x5a758a, 0.42);
    panels.lineBetween(521, 86, 521, 686);
    panels.strokeRect(540, 92, 698, 451);
    panels.lineBetween(42, 161, 504, 161);
    panels.lineBetween(42, 340, 504, 340);
    panels.lineBetween(42, 675, 504, 675);
    panels.lineBetween(521, 685, 1238, 685);
    panels.lineStyle(2, CYAN, 0.76);
    panels.lineBetween(540, 92, 587, 92);
    panels.lineBetween(540, 92, 540, 106);
    panels.lineBetween(1238, 543, 1193, 543);
    panels.lineBetween(1238, 543, 1238, 529);
  }

  private buildRiftFeature() {
    this.riftFace = this.add.graphics({ x: 540, y: 16 });
    text(this, 587, 22, RIFT_MODE.label, 22, "#f5e7ff", "900");
    text(this, 587, 51, "Thử thách đơn · Khế ước", 12, "#d5bae7", "600");
    const key = this.add.rectangle(795, 45, 27, 26, 0x181125).setStrokeStyle(1, RIFT, 0.48);
    text(this, key.x, key.y, "R", 13, hex(RIFT), "800").setOrigin(0.5);

    this.add.rectangle(540, 16, 280, 58, 0x000000, 0).setOrigin(0).setInteractive({ useHandCursor: true })
      .on("pointerover", () => {
        this.riftHovered = true;
        this.drawRiftFeature();
      })
      .on("pointerout", () => {
        this.riftHovered = false;
        this.drawRiftFeature();
      })
      .on("pointerdown", () => this.setMode(RIFT_MODE_INDEX));
  }

  private drawRiftFeature() {
    const selected = this.mode === RIFT_MODE_INDEX;
    const card = this.riftFace;
    const face = [{ x: 0, y: 0 }, { x: 272, y: 0 }, { x: 280, y: 8 }, { x: 280, y: 58 }, { x: 8, y: 58 }, { x: 0, y: 50 }];
    card.clear();
    card.fillStyle(selected ? 0x3e244e : this.riftHovered ? 0x302038 : 0x21172e, 0.98).fillPoints(face, true);
    card.lineStyle(1, RIFT, selected ? 0.92 : 0.53).strokePoints(face, true);
    card.lineStyle(2, RIFT, selected ? 1 : 0.48).lineBetween(0, 0, selected ? 46 : 27, 0);
    const slash = [{ x: 32, y: 12 }, { x: 18, y: 29 }, { x: 28, y: 29 }, { x: 15, y: 46 }];
    card.lineStyle(9, 0xb362f5, selected ? 0.36 : 0.24).strokePoints(slash);
    card.lineStyle(2.5, RIFT, 1).strokePoints(slash);
  }

  private refreshPickButtons() {
    const isTwoPlayer = this.isTwoPlayerOrPk();
    if (!isTwoPlayer) this.pickTarget = 0;
    this.pickButtons.forEach((button, index) => button.setVisible(isTwoPlayer).setSelected(index === this.pickTarget));
  }

  private cycleSkin() {
    cycleSelectedSkin(this.focusedHero().id);
    sfx.confirm();
    this.refresh();
  }

  private focusedHero() {
    return this.roster[this.picks[this.pickTarget]] ?? this.roster[0];
  }

  private openDispatch() {
    this.scene.start("dispatch", { heroId: this.focusedHero().id });
  }

  private openFrontier() {
    this.scene.start("frontier", { heroId: this.focusedHero().id });
  }

  private startTraining(hero = this.focusedHero()) {
    if (this.transitioning) return;
    this.transitioning = true;
    this.scene.start("training", { mode: "training", heroes: [hero.id] });
  }

  private isTwoPlayerOrPk() {
    const cur = MODES[this.mode].id;
    return cur === "coop" || cur === "pk";
  }

  private setMode(i: number, silent = false) {
    this.mode = (i + MODES.length) % MODES.length;
    this.reconcileP2Pick();
    this.modeButtons.forEach((b, j) => b.setSelected(j === this.mode));
    this.drawRiftFeature();
    const rift = this.mode === RIFT_MODE_INDEX;
    const forge = this.mode === FORGE_MODE_INDEX;
    const echo = this.mode === ECHO_MODE_INDEX;
    this.forgeButton.setSelected(forge);
    this.diffButtons.forEach((button) => button.setVisible(!echo));
    this.echoDiffButtons.forEach((button, index) => button.setVisible(echo).setSelected(index === Number(this.echoDifficulty === "nightmare")));
    this.echoButton.setSelected(echo);
    this.bossChallengeButton.setVisible(MODES[this.mode].id === "solo");
    this.riftBackdrop?.setVisible(rift);
    this.echoBackdrop?.setVisible(echo);
    this.riftShade.setVisible(rift);
    this.riftBossLabel.setVisible(rift);
    this.startButton.setAccent(rift ? RIFT : forge ? AMBER : echo ? ECHO_ACCENT : CYAN)
      .setCaption(rift ? "VÀO KHE NỨT" : forge ? "VÀO LÒ CỘNG HƯỞNG" : echo ? "VÀO GA TÀN ẢNH" : "BẮT ĐẦU");
    this.modeHint.setText(MODES[this.mode].hint);
    if (!silent) sfx.select();
    this.refreshExtraOptions();
    this.refresh();
  }

  private reconcileP2Pick() {
    if (MODES[this.mode].id === "pk" && !this.pkAllowSameHero && this.picks[0] === this.picks[1]) {
      this.picks[1] = (this.picks[0] + 1) % this.roster.length;
    }
  }

  private refreshExtraOptions() {
    this.extraOptions.removeAll(true);
    const mode = MODES[this.mode].id;

    if (mode === "pk") {
      this.extraOptions.add(text(this, 0, 6, "Đối thủ", 13, hex(ROSE), "800"));
      const botLevels: ("none" | "easy" | "normal" | "hard")[] = ["none", "easy", "normal", "hard"];
      const botLabels = ["Người", "Bot Dễ", "Bot Thường", "Bot Khó"];
      botLevels.forEach((lvl, idx) => {
        const btn = new Button(this, 135 + idx * 92, 14, 86, 24, botLabels[idx], () => {
          this.pkBotLevel = lvl;
          sfx.select();
          this.refreshExtraOptions();
          this.refresh();
        }, ROSE, true);
        if (lvl === this.pkBotLevel) btn.setSelected(true);
        this.extraOptions.add(btn);
      });

      this.extraOptions.add(text(this, 0, 36, "Máu P2", 13, hex(ROSE), "800"));
      const handicaps = [1.0, 0.85, 0.7];
      const hcLabels = ["100%", "85%", "70%"];
      handicaps.forEach((h, idx) => {
        const btn = new Button(this, 124 + idx * 70, 44, 64, 24, hcLabels[idx], () => {
          this.pkHandicap = h;
          sfx.select();
          this.refreshExtraOptions();
        }, ROSE, true);
        if (Math.abs(h - this.pkHandicap) < 0.01) btn.setSelected(true);
        this.extraOptions.add(btn);
      });

      const lockLabel = this.pkAllowSameHero ? "Cho chọn trùng" : "Cấm chọn trùng";
      const lockBtn = new Button(this, 374, 44, 138, 24, lockLabel, () => {
        this.pkAllowSameHero = !this.pkAllowSameHero;
        this.reconcileP2Pick();
        sfx.select();
        this.refreshExtraOptions();
        this.refresh();
      }, ROSE, true);
      if (!this.pkAllowSameHero) lockBtn.setSelected(true);
      this.extraOptions.add(lockBtn);
    } else if (mode === "daily") {
      const dateStr = getDailyDateString();
      const dailyBest = getDailyRecord(dateStr);
      this.extraOptions.add(text(this, 0, 4, `${dateStr}  ·  Kỷ lục ngày ${dailyBest} điểm`, 13, hex(CYAN), "800"));
    } else if (mode === "endless") {
      const top = getEndlessLeaderboard()[0];
      const bestText = top ? `Kỷ lục Vô Tận · Đợt ${top.wave} · ${top.score} điểm (${top.hero})` : "Chưa có kỷ lục Vô Tận.";
      this.extraOptions.add(text(this, 0, 4, bestText, 13, hex(CYAN), "800"));
    } else if (mode === "forge") {
      const record = loadProgress().forgeRecord;
      if (record.wave > 0) this.extraOptions.add(text(this, 0, 4, `Chốt xa nhất ${record.wave}/4  ·  Kỷ lục ${SCORE_FORMAT.format(record.score)} điểm`, 13, hex(AMBER), "800"));
    } else if (mode === "echo") {
      const rules = ECHO_DIFFICULTIES[this.echoDifficulty];
      const record = getEchoRecord(loadProgress(), this.echoDifficulty);
      const badge = record.clears > 0 ? "✓ " : "";
      this.extraOptions.add(text(this, 0, 4, `${badge}${rules.badge} · Thắng ga +${rules.bonus} xu`, 13, hex(rules.color), "800"));
      if (record.score > 0) this.extraOptions.add(text(this, 0, 25, `Kỷ lục ${rules.name} · ${SCORE_FORMAT.format(record.score)} điểm`, 12, MUTED, "700"));
    } else if (mode === "rift") {
      const { score, wave, clears } = loadProgress().riftRecord;
      if (score > 0) {
        const record = `Kỷ lục ${SCORE_FORMAT.format(score)} điểm  ·  Đợt ${wave}/${RIFT_WAVES.length}  ·  Thắng ${clears} lần`;
        this.extraOptions.add(text(this, 0, 4, record, 13, hex(RIFT), "800"));
      }
    }
  }

  private pick(player: 0 | 1, index: number) {
    const count = this.roster.length;
    const step = index < this.picks[player] ? -1 : 1;
    let targetIndex = (index + count) % count;

    if (MODES[this.mode].id === "pk" && !this.pkAllowSameHero && count > 1) {
      const other = this.picks[player === 0 ? 1 : 0];
      if (targetIndex === other) targetIndex = (targetIndex + step + count) % count;
    }

    const focusChanged = this.pickTarget !== player;
    this.pickTarget = player;
    if (targetIndex === this.picks[player]) {
      if (focusChanged) this.refresh();
      return;
    }
    this.picks[player] = targetIndex;
    sfx.select();
    voice.playSelect(this.roster[targetIndex].id);
    this.refresh();
  }

  private refresh() {
    const twoPlayer = this.isTwoPlayerOrPk();
    const rift = this.mode === RIFT_MODE_INDEX;
    this.refreshPickButtons();
    this.cards.forEach((card, index) => {
      const isP1 = index === this.picks[0];
      const isP2 = twoPlayer && index === this.picks[1];
      const focused = index === this.picks[this.pickTarget];
      const skinId = getSelectedSkin(card.hero.id);
      const skin = getHeroSkinDisplay(card.hero, skinId);
      const color = isP2 && !isP1 ? ROSE : skin.color;
      card.frame.setFillStyle(focused ? 0x182a3b : 0x101927, 0.96);
      card.frame.setStrokeStyle(isP1 || isP2 ? 1.7 : 1, isP1 || isP2 ? color : 0x455b70, isP1 || isP2 ? 0.91 : 0.72);
      card.rail.setFillStyle(color, isP1 || isP2 ? 1 : 0.36);
      card.name.setColor(isP1 || isP2 ? INK : MUTED);
      card.p1.setVisible(isP1);
      card.p2.setVisible(isP2);
      card.root.setY(focused ? 578 : 581);

      const cardKey = heroKey(card.hero.id, "idle", skinId);
      setTex(card.idle, hasTex(this, cardKey) ? cardKey : heroKey(card.hero.id, "idle"));
      card.idle.setScale(Math.min(70 / card.idle.height, (card.frame.width - 14) / card.idle.width));
    });

    const hero = this.focusedHero();
    const skinId = getSelectedSkin(hero.id);
    const skin = getHeroSkinDisplay(hero, skinId);
    this.selectedSkin = skin;
    const skins = getUnlockedHeroSkins(hero.id);
    const number = skins.findIndex((choice) => choice.id === skinId) + 1;
    this.skinButton.setCaption(`SKIN ${number}/${skins.length} · ${skin.name}  [C]`).setAccent(skin.isSkin ? skin.color : CYAN);
    this.skinChoices.forEach(({ id, button }) => button.setSelected(id === skinId));
    this.focusLabel.setText(`ĐANG CHỌN P${this.pickTarget + 1}`).setColor(hex(this.pickTarget === 0 ? CYAN : ROSE)).setVisible(twoPlayer);
    this.artGlow.setTint(this.mode === ECHO_MODE_INDEX ? ECHO_ACCENT : rift ? RIFT : skin.color);
    const heroArt = hasTex(this, skin.artKey) ? skin.artKey : `${hero.id}_art`;
    const artKey = rift ? resolveEnemyArt(this, "archon_zero") : heroArt;
    if (artKey !== this.lastArtKey) {
      setTex(this.art, artKey);
      this.lastArtKey = artKey;
      this.artScale = Math.min(403 / this.art.height, (rift ? 412 : 372) / this.art.width);
      this.art.setScale(this.artScale);
      this.tweens.killTweensOf(this.art);
      this.art.setAlpha(0.16).setX(HERO_X + 14);
      this.tweens.add({ targets: this.art, alpha: 1, x: HERO_X, duration: 280, ease: "Cubic.easeOut" });
    }

    this.detail.removeAll(true);
    const p2 = this.roster[this.picks[1]] ?? this.roster[0];
    const botLabel = MODES[this.mode].id === "pk" && this.pkBotLevel !== "none" ? " · Bot" : "";
    this.p2Label.setText(`P2  ${p2.name}${botLabel}`).setVisible(twoPlayer);
    if (rift) {
      this.renderRiftDetails(hero);
      return;
    }

    const detail = this.detail;
    detail.add(text(this, 0, 0, hero.name.toUpperCase(), 30, INK, "900"));
    const role = skin.isSkin ? skin.title : hero.role;
    detail.add(text(this, 0, 41, role, 14, hex(skin.light), "700").setWordWrapWidth(283));
    STAT_LABELS.forEach(([stat, label], index) => {
      const x = (index % 2) * 142;
      const y = 76 + Math.floor(index / 2) * 22;
      detail.add(text(this, x, y, label, 12, MUTED, "700"));
      for (let bar = 0; bar < 5; bar += 1) {
        detail.add(this.add.rectangle(x + 52 + bar * 13, y + 6, 9, 4, bar < hero.stats[stat] ? skin.light : 0x324252)
          .setOrigin(0));
      }
    });

    const skills = [
      { key: "J", slot: "basic", name: hero.basic.name, desc: hero.basic.desc },
      ...(["skill1", "skill2", "ultimate"] as const).map((slot, index) => ({
        key: ["K", "L", "U"][index], slot, name: hero.skills[slot].name, desc: hero.skills[slot].desc,
      })),
    ];
    skills.forEach((skill, index) => {
      const y = 132 + index * 52;
      const accent = skill.slot === "ultimate" ? AMBER : skin.light;
      const row = this.add.rectangle(0, y, 282, 47, 0x0b1422, 0.84).setOrigin(0).setStrokeStyle(1, accent, 0.22);
      const bezel = this.add.rectangle(19, y + 23, 29, 29, 0x0b1422).setStrokeStyle(1, accent, 0.44);
      const crest = skinCrestKey(skinId);
      const iconKey = skill.slot === "ultimate" && skin.signature && hasTex(this, crest) ? crest : `${hero.id}_icon_${skill.slot}`;
      const icon = addImg(this, 19, y + 23, iconKey).setDisplaySize(27, 27);
      const name = text(this, 40, y + 3, skill.name, 13, hex(accent), "800");
      const key = text(this, 273, y + 3, skill.key, 11, hex(accent), "800").setOrigin(1, 0);
      const description = text(this, 40, y + 18, skill.desc, 10.7, MUTED, "500").setWordWrapWidth(235).setLineSpacing(-2);
      detail.add([row, bezel, icon, name, key, description]);
    });
    if (skin.signature) {
      detail.add(text(this, 0, 342, `Tuyệt kỹ skin · ${skin.signature.name}`, 11.5, hex(skin.light), "800").setWordWrapWidth(282));
    }
  }

  private renderRiftDetails(hero: HeroDef) {
    const detail = this.detail;
    detail.add(text(this, 0, 0, "KHE NỨT", 36, INK, "900"));
    detail.add(text(this, 0, 49, `Thử thách 1 người · ${RIFT_WAVES.length} đợt`, 14, hex(RIFT), "700"));
    const steps = [
      { name: "KHẾ ƯỚC", hint: "Chọn một khế ước sau đợt 1 và đợt 3." },
      { name: "VÙNG AN TOÀN", hint: "Biên đấu trường thu hẹp dần." },
      { name: "TRẬN CUỐI", hint: `Đối đầu Archon Zero ở đợt ${RIFT_WAVES.length}.` },
    ];
    steps.forEach(({ name, hint }, index) => {
      const y = 92 + index * 64;
      detail.add([
        this.add.rectangle(0, y, 282, 55, 0x141122, 0.88).setOrigin(0).setStrokeStyle(1, RIFT, 0.27),
        this.add.rectangle(0, y + 8, 2, 38, RIFT, 0.66).setOrigin(0),
        sectionLabel(this, 13, y + 7, name, hex(RIFT)),
        text(this, 13, y + 28, hint, 12, MUTED, "600").setWordWrapWidth(256),
      ]);
    });
    detail.add(sectionLabel(this, 0, 303, "CHIẾN BINH ĐÃ CHỌN"));
    detail.add(text(this, 0, 327, hero.name, 23, INK, "800"));
  }

  private closeModal() {
    if (this.modal) {
      this.modal.destroy();
      this.modal = undefined;
    }
    this.skinChoices = [];
  }

  private openSkinChooser() {
    const hero = this.focusedHero();
    const root = this.openMenuDialog(`SKIN · ${hero.name.toUpperCase()}`);
    const skins = getUnlockedHeroSkins(hero.id);
    const selected = getSelectedSkin(hero.id);
    const width = skins.length === 3 ? 282 : 318;
    this.skinChoices = skins.map(({ id }, index) => {
      const skin = getHeroSkinDisplay(hero, id);
      const x = GAME_WIDTH / 2 + (index - (skins.length - 1) / 2) * (width + 23);
      const button = new Button(this, x, 365, width, 374, "", () => {
        setSelectedSkin(hero.id, id);
        this.refresh();
      }, skin.color, true);
      const portrait = addImg(this, 0, 55, hasTex(this, skin.artKey) ? skin.artKey : `${hero.id}_art`).setOrigin(0.5, 1);
      portrait.setScale(Math.min(184 / portrait.height, (width - 58) / portrait.width));
      const signatureLabel = skin.signature
        ? sectionLabel(this, 0, 68, "TUYỆT KỸ SKIN", hex(skin.light)).setOrigin(0.5)
        : sectionLabel(this, 0, 68, "TUYỆT KỸ GỐC", hex(skin.light)).setOrigin(0.5);
      const signatureName = text(this, 0, 90, skin.signature?.name ?? hero.skills.ultimate.name, 15, INK, "800").setOrigin(0.5);
      const description = text(this, 0, 117, skin.signature?.description ?? hero.skills.ultimate.desc, 11.5, MUTED, "500")
        .setWordWrapWidth(width - 30).setAlign("center").setOrigin(0.5, 0);
      const name = text(this, 0, -161, skin.name, 18, hex(skin.light), "800").setOrigin(0.5);
      button.add([name, portrait, signatureLabel, signatureName, description]);
      const crest = skinCrestKey(id);
      if (skin.signature && hasTex(this, crest)) button.add(addImg(this, 25 - width / 2, 89, crest).setDisplaySize(26, 26));
      button.setSelected(id === selected);
      root.add(button);
      return { id, button };
    });
    root.add(text(this, 178, 574, `Kỹ năng U · ${hero.skills.ultimate.name}`, 13, MUTED, "700"));
    root.add(new Button(this, 278, 619, 200, 42, "Thử ở Võ đường", () => this.startTraining(hero), CYAN, true));
    root.add(text(this, 640, 619, "Chọn thẻ · C đổi nhanh", 13, MUTED, "600").setOrigin(0.5));
  }

  private openMenuDialog(title: string) {
    this.closeModal();
    sfx.select();
    const root = this.add.container(0, 0).setDepth(20);
    root.add(this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x050810, 0.82).setOrigin(0)
      .setInteractive().on("pointerdown", () => this.closeModal()));
    root.add(this.add.rectangle(140, 60, 1000, 600, 0x101927, 0.99).setOrigin(0).setStrokeStyle(1, 0x557085, 0.85));
    root.add(this.add.rectangle(140, 60, 82, 2, CYAN).setOrigin(0));
    root.add(text(this, 178, 90, title, 36, INK, "900"));
    root.add(this.add.rectangle(178, 148, 924, 1, 0x456274, 0.72).setOrigin(0));
    root.add(new Button(this, 1015, 619, 173, 42, "Đóng · Esc", () => this.closeModal(), CYAN, true));
    this.modal = root;
    return root;
  }

  private openEndlessLeaderboard() {
    const root = this.openMenuDialog("BẢNG XẾP HẠNG VÔ TẬN");
    const board = getEndlessLeaderboard();
    const columns = [
      { x: 194, label: "HẠNG" },
      { x: 296, label: "CHIẾN BINH" },
      { x: 572, label: "ĐỢT ĐẠT" },
      { x: 737, label: "ĐIỂM SỐ" },
      { x: 912, label: "NGÀY" },
    ];
    columns.forEach(({ x, label }) => root.add(sectionLabel(this, x, 170, label)));
    if (board.length === 0) {
      root.add(text(this, 640, 352, "Chưa có kỷ lục Vô Tận.", 20, MUTED, "600").setOrigin(0.5));
      return;
    }

    board.forEach((item, index) => {
      const rowY = 197 + index * 37;
      const first = index === 0;
      root.add(this.add.rectangle(178, rowY, 924, 31, first ? 0x28241e : 0x0d1521, 0.94).setOrigin(0)
        .setStrokeStyle(1, first ? AMBER : 0x456274, first ? 0.45 : 0.25));
      [`#${index + 1}`, item.hero, `Đợt ${item.wave}`, SCORE_FORMAT.format(item.score), item.date].forEach((value, col) => {
        root.add(text(this, columns[col].x, rowY + 6, value, 14, first ? hex(AMBER) : INK, col === 0 || col === 3 ? "800" : "600"));
      });
    });
  }

  private toggleHelp() {
    if (this.modal) {
      this.closeModal();
      return;
    }
    const root = this.openMenuDialog("HƯỚNG DẪN");
    const columns = [
      {
        x: 178, title: "NGƯỜI CHƠI 1", color: hex(CYAN), keys: ["A / D", "W / Space", "Shift / F", "J", "K / L", "U / I", "P / Esc"],
      },
      {
        x: 658, title: "NGƯỜI CHƠI 2", color: hex(ROSE),
        keys: ["← / →", "↑", "↓ hoặc Numpad 0", "Numpad 1 hoặc ,", "Numpad 2/3 hoặc . /", "Numpad 4 hoặc '"],
      },
    ];
    const actions = ["Di chuyển", "Nhảy", "Lướt né", "Đánh thường", "Kỹ năng 1 / 2", "Tuyệt kỹ", "Tạm dừng"];
    columns.forEach(({ x, title, color, keys }) => {
      root.add(sectionLabel(this, x, 175, title, color));
      keys.forEach((key, index) => {
        const y = 203 + index * 32;
        root.add(text(this, x, y, actions[index], 15, INK, "600"));
        root.add(text(this, x + 402, y, key, 14, MUTED, "700").setOrigin(1, 0));
        root.add(this.add.rectangle(x, y + 24, 402, 1, 0x456274, 0.34).setOrigin(0));
      });
    });
    root.add(sectionLabel(this, 178, 449, "TRONG TRẬN", hex(AMBER)));
    [
      "Bẻ Mạch trên cùng một địch: J + K phá giáp, J + L hồi nhịp, K + L dội xung.",
      "Né hoàn hảo hoặc đánh đúng lúc chạm đòn để cường hóa lần Bẻ Mạch kế tiếp.",
      "Bấm J khi đang lướt để lao chém. K và L có thể nối ngay sau khi tung chiêu.",
    ].forEach((tip, index) => root.add(text(this, 178, 475 + index * 30, tip, 15, MUTED, "600")));
    root.add(text(this, 178, 566, "Chiến dịch: Chiếm trạm, chuyển lõi hoặc nạp bộ điều tần trước khi tiến lên.", 15, hex(RIFT), "600"));
  }

  private start() {
    if (this.transitioning) return;
    this.transitioning = true;
    sfx.unlock();
    voice.unlock();
    sfx.confirm();
    const mode = MODES[this.mode].id;
    const prog = loadProgress();
    const unlocked = HEROES.filter((h) => prog.unlocks.includes(h.id));
    const h1 = (unlocked[this.picks[0]] ?? unlocked[0]).id;
    let h2 = (unlocked[this.picks[1]] ?? unlocked[0]).id;
    if (mode === "pk" && !this.pkAllowSameHero && h1 === h2) {
      const alt = unlocked.find((h) => h.id !== h1) ?? unlocked[0];
      h2 = alt.id;
    }
    const heroes = this.isTwoPlayerOrPk() ? [h1, h2] : [h1];

    this.cameras.main.fadeOut(250, 2, 7, 13);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start("game", {
        mode,
        heroes,
        botDifficulty: mode === "pk" && this.pkBotLevel !== "none" ? this.pkBotLevel : undefined,
        handicaps: mode === "pk" ? [1.0, this.pkHandicap] : undefined,
        sameHeroAllowed: this.pkAllowSameHero,
        echoDifficulty: this.echoDifficulty,
      });
    });
  }

  openBossChallenge(hero: HeroDef, initial?: Partial<CampaignBossSelection>) {
    if (this.transitioning || this.bossChallengePanel?.open) return;
    sfx.unlock();
    voice.unlock();
    sfx.select();
    this.bossChallengePanel = openCampaignBossPanel(hero, ({ id, difficulty }) => {
      this.transitioning = true;
      sfx.confirm();
      this.scene.start("game", { mode: "solo", heroId: hero.id, campaignBossTrial: id, campaignBossDifficulty: difficulty });
    }, initial);
  }

  launchFromMobile(opts: {
    mode: GameMode | "dispatch" | "frontier";
    heroId: string;
    botDifficulty?: "easy" | "normal" | "hard";
    echoDifficulty?: EchoDifficulty;
  }) {
    if (this.transitioning) return;
    this.transitioning = true;
    unmountMobileLobby();
    if (opts.mode === "dispatch" || opts.mode === "frontier") {
      this.scene.start(opts.mode, { heroId: opts.heroId });
      return;
    }
    const mode = opts.mode;
    const opp = this.roster.find((h) => h.id !== opts.heroId)?.id ?? opts.heroId;
    const heroes = mode === "pk" ? [opts.heroId, opp] : [opts.heroId];
    this.cameras.main.fadeOut(220, 2, 7, 13);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start("game", {
        mode,
        heroes,
        botDifficulty: mode === "pk" ? opts.botDifficulty ?? "normal" : undefined,
        handicaps: mode === "pk" ? [1.0, 1.0] : undefined,
        sameHeroAllowed: true,
        echoDifficulty: opts.echoDifficulty,
      });
    });
  }

  launchTrainingFromMobile(heroId: string) {
    if (this.transitioning) return;
    this.transitioning = true;
    unmountMobileLobby();
    this.scene.start("training", { mode: "training", heroes: [heroId] });
  }
}
