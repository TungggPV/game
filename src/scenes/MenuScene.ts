import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH, hex, loadBest, type GameMode } from "../config/constants";
import { getDailyDateString } from "../config/daily";
import { HEROES, cycleSelectedSkin, getHeroSkinDisplay, getSelectedSkin } from "../config/heroes";
import { addImg, anchorX, hasTex, heroArtKey, heroKey, setTex, type HeroPose } from "../systems/assets";
import { setSceneFlag } from "../systems/controls";
import { getDifficulty, setDifficulty, type DifficultyLevel } from "../systems/difficulty";
import { getDailyRecord, getEndlessLeaderboard, loadProgress } from "../systems/progress";
import { sfx } from "../systems/sfx";
import { voice } from "../systems/voice";
import { music } from "../systems/music";
import { Button, text } from "../ui/widgets";

const MODES: { id: GameMode; label: string; hint: string }[] = [
  { id: "solo", label: "CHIẾN DỊCH", hint: "Vượt 5 màn phiêu lưu, hạ Cổ Thần Archon Zero" },
  { id: "coop", label: "CO-OP 2P", hint: "Hai người cùng chiến đấu, tương trợ lẫn nhau" },
  { id: "pk", label: "ĐỐI KHÁNG", hint: "Đấu tay đôi 1v1 · Người vs Người hoặc Đấu Bot AI" },
  { id: "endless", label: "VÔ TẬN", hint: "Sóng quái vô hạn, điều kiện môi trường ngẫu nhiên mỗi 5 đợt" },
  { id: "bossrush", label: "BOSS RUSH", hint: "3 Đại Trùm liên tiếp, hồi 30% HP sau mỗi trận thắng" },
  { id: "daily", label: "HẰNG NGÀY", hint: "Thử thách chung theo ngày, cùng hạt giống ngẫu nhiên (seed)" },
];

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
  private cards: {
    heroId: string;
    cardW: number;
    cardH: number;
    root: Phaser.GameObjects.Container;
    frame: Phaser.GameObjects.Rectangle;
    idle: Phaser.GameObjects.Image;
    lastKey: string;
    p1: Phaser.GameObjects.Text;
    p2: Phaser.GameObjects.Text;
  }[] = [];
  private detail!: Phaser.GameObjects.Container;
  private extraOptions!: Phaser.GameObjects.Container;
  private p2Label!: Phaser.GameObjects.Text;
  private art!: Phaser.GameObjects.Image;
  private artSheen!: Phaser.GameObjects.Image;
  private artGlow!: Phaser.GameObjects.Image;
  private showcaseFx!: Phaser.GameObjects.Graphics;
  private lastArtKey = "";
  private menuFpsText!: Phaser.GameObjects.Text;
  private menuFpsAccum = 0;
  private heroFloorSigil?: Phaser.GameObjects.Image;
  private startButton!: Button;
  private skinButton!: Button;
  private modeHint!: Phaser.GameObjects.Text;
  private bg!: Phaser.GameObjects.TileSprite;
  private bgMid?: Phaser.GameObjects.TileSprite;
  private modal?: Phaser.GameObjects.Container;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private transitioning = false;

  // PK & Difficulty options
  private pkBotLevel: "none" | "easy" | "normal" | "hard" = "none";
  private pkHandicap: number = 1.0;
  private pkAllowSameHero = true;

  constructor() {
    super("menu");
  }

  create() {
    setSceneFlag("menu");
    this.transitioning = false;
    this.cards = [];
    this.modeButtons = [];
    this.diffButtons = [];
    this.modal = undefined;
    this.cameras.main.fadeIn(180, 2, 7, 13);

    this.bg = this.add.tileSprite(0, 0, GAME_WIDTH, GAME_HEIGHT, "bg_city_vista").setOrigin(0);
    if (this.textures.exists("bg_city_mid")) {
      this.bgMid = this.add.tileSprite(0, 140, GAME_WIDTH, 580, "bg_city_mid").setOrigin(0).setAlpha(0.75);
    }
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x02070d, 0.42).setOrigin(0);
    // Sleek cyber-hangar left command console backdrop with glowing border rail
    const consoleGfx = this.add.graphics();
    consoleGfx.fillStyle(0x030914, 0.78);
    consoleGfx.fillPoints(
      [
        { x: 0, y: 0 },
        { x: 626, y: 0 },
        { x: 598, y: GAME_HEIGHT },
        { x: 0, y: GAME_HEIGHT },
      ],
      true,
    );
    consoleGfx.lineStyle(2, 0x18e6ff, 0.48);
    consoleGfx.lineBetween(626, 0, 598, GAME_HEIGHT);

    // Floating holographic hangar sparks
    this.add.particles(0, 0, "dot", {
      x: { min: 600, max: GAME_WIDTH },
      y: { min: 60, max: GAME_HEIGHT - 60 },
      speedY: { min: -42, max: -14 },
      speedX: { min: -16, max: 22 },
      lifespan: { min: 2600, max: 4800 },
      scale: { start: 0.55, end: 0.08 },
      alpha: { start: 0, end: 0.42 },
      tint: [0x18e6ff, 0x67e8f9, 0x818cf8],
      blendMode: Phaser.BlendModes.ADD,
      frequency: 180,
      maxAliveParticles: 24,
    });

    text(this, 40, 20, "ELEMENT ARMOR", 16, "#18e6ff", "900").setLetterSpacing(6);
    text(this, 38, 38, "HÀO QUANG GIÁP", 44, "#ffffff", "900");
    const prog = loadProgress();
    // Keep clear of the DOM fullscreen button in the top-right corner.
    this.menuFpsText = text(this, GAME_WIDTH - 100, 12, "⚡ 60 FPS", 13, "#67e8f9", "900").setOrigin(1, 0).setDepth(5);
    this.menuFpsAccum = 0;
    text(this, GAME_WIDTH - 100, 32, `KỶ LỤC ${prog.bestScore || loadBest()}`, 16, "#e2f1ff", "900").setOrigin(1, 0).setDepth(5);
    text(this, GAME_WIDTH - 100, 54, `🪙 ${prog.coins} XU`, 16, "#93e5c7", "900").setOrigin(1, 0).setDepth(5);
    text(this, GAME_WIDTH - 100, 76, `🏆 ${prog.achievements.length} THÀNH TỰU`, 14, "#94b8d4", "700").setOrigin(1, 0).setDepth(5);

    // Mode Buttons: 2 rows of 3 buttons (y = 93..167)
    MODES.forEach((m, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const bx = 117 + col * 165;
      const by = 110 + row * 40;
      const b = new Button(this, bx, by, 155, 34, m.label, () => this.setMode(i));
      this.modeButtons.push(b);
    });
    // Left pane vertical layout (exact bounds, zero overlaps):
    //   title 20..88 · mode buttons 93..167 · hint 174..191 · difficulty 199..225
    //   extraOptions 232..288 · hero detail 242/264/298..580 · action buttons 597..685
    this.modeHint = text(this, 40, 174, "", 13, "#9fb8cc", "700");

    // Difficulty Selector
    const curDiff = getDifficulty();
    text(this, 40, 204, "ĐỘ KHÓ:", 14, "#94b8d4", "800");
    const diffLevels: DifficultyLevel[] = ["easy", "normal", "hard"];
    const diffNames = ["DỄ", "THƯỜNG", "KHÓ"];
    diffLevels.forEach((lvl, idx) => {
      const b = new Button(this, 164 + idx * 96, 212, 88, 26, diffNames[idx], () => {
        setDifficulty(lvl);
        sfx.select();
        this.diffButtons.forEach((btn, j) => btn.setSelected(j === idx));
      });
      if (lvl === curDiff) b.setSelected(true);
      this.diffButtons.push(b);
    });

    this.extraOptions = this.add.container(40, 232);

    this.artGlow = this.add.image(950, 280, "glow").setBlendMode(Phaser.BlendModes.ADD).setScale(4.1).setAlpha(0.26);
    const floorRuneKey = hasTex(this, "fx_arcane_rune") ? "fx_arcane_rune" : "magic_sigil";
    if (hasTex(this, floorRuneKey)) {
      const floorWrap = this.add.container(950, 492).setScale(1, 0.24);
      this.heroFloorSigil = addImg(this, 0, 0, floorRuneKey)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(floorRuneKey === "fx_arcane_rune" ? 0.96 : 1.05)
        .setAlpha(0.45);
      floorWrap.add(this.heroFloorSigil);
    }
    this.art = addImg(this, 950, 266, `${HEROES[0].id}_art`).setScale(0.85);
    this.artSheen = addImg(this, 950, 266, `${HEROES[0].id}_art`)
      .setScale(0.85)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.11);
    this.showcaseFx = this.add.graphics();
    this.lastArtKey = `${HEROES[0].id}_art`;

    this.detail = this.add.container(40, 242);
    this.p2Label = text(this, 690, 514, "", 16, "#ff6a8a", "900").setVisible(false);

    const unlockedHeroes = HEROES.filter((h) => prog.unlocks.includes(h.id));
    const cardW = unlockedHeroes.length > 5 ? 84 : 114;
    const cardH = unlockedHeroes.length > 5 ? 120 : 124;
    const cardSpacing = unlockedHeroes.length > 5 ? 91 : unlockedHeroes.length > 4 ? 112 : 132;
    const cardStartX = unlockedHeroes.length > 5 ? 622 : unlockedHeroes.length > 4 ? 640 : 690;
    unlockedHeroes.forEach((h, i) => {
      const x = cardStartX + i * cardSpacing;
      const root = this.add.container(x, 548);
      const frame = this.add.rectangle(0, 0, cardW, cardH, 0x0a1a2c, 0.95).setOrigin(0).setStrokeStyle(2, h.color, 0.4);
      const idle = addImg(this, cardW / 2, cardH - 6, heroKey(h.id, "idle")).setOrigin(0.5, 1);
      idle.setScale(Math.min((cardH - 22) / idle.height, (cardW - 10) / idle.width));
      const p1 = text(this, 5, 4, "P1", 13, "#18e6ff", "900");
      const p2 = text(this, cardW - 5, 4, "P2", 13, "#ff6a8a", "900").setOrigin(1, 0);
      root.add([frame, idle, p1, p2]);
      frame.setInteractive({ useHandCursor: true }).on("pointerdown", () => this.pick(0, i));
      this.cards.push({ heroId: h.id, cardW, cardH, root, frame, idle, lastKey: heroKey(h.id, "idle"), p1, p2 });
    });
    text(this, 622, 684, "P1: A/D · P2: ←/→ · C: đổi Skin · Tab: chế độ · H: hướng dẫn", 14, "#7f95a8", "700");

    // Row 1: Primary action & gameplay modes (left pane, x <= 580, unified cyber-glass palette)
    this.startButton = new Button(this, 125, 618, 170, 42, "BẮT ĐẦU", () => this.start(), 0x18e6ff).setSelected(true);
    new Button(this, 275, 618, 110, 42, "Võ Đường", () => {
      sfx.confirm();
      const prog = loadProgress();
      const unlocked = HEROES.filter((h) => prog.unlocks.includes(h.id));
      const heroId = (unlocked[this.picks[0]] ?? unlocked[0]).id;
      this.scene.start("training", { mode: "training", heroes: [heroId] });
    }, 0x38bdf8);
    new Button(this, 400, 618, 120, 42, "Xưởng Giáp", () => this.scene.start("workshop"), 0x38bdf8);
    new Button(this, 525, 618, 110, 42, "Sổ Tay", () => this.scene.start("codex"), 0x38bdf8);

    // Row 2: Secondary utilities (y = 651..685, cohesive slate-blue accents)
    new Button(this, 125, 668, 170, 34, "BXH Vô Tận", () => this.openEndlessLeaderboard(), 0x476b8c);
    new Button(this, 275, 668, 110, 34, "Giúp (H)", () => this.toggleHelp(), 0x476b8c);
    const initSkin = getSelectedSkin();
    const initDisp = getHeroSkinDisplay(HEROES[0], initSkin);
    this.skinButton = new Button(
      this,
      464,
      668,
      242,
      34,
      initDisp.isSkin ? `★ ${initDisp.name} (C)` : "Skin: Nguyên Bản (C)",
      () => this.cycleSkin(),
      initDisp.isSkin ? initDisp.color : 0x38bdf8,
    );

    const K = Phaser.Input.Keyboard.KeyCodes;
    this.keys = this.input.keyboard!.addKeys({
      a: K.A, d: K.D, left: K.LEFT, right: K.RIGHT, tab: K.TAB, enter: K.ENTER, j: K.J, space: K.SPACE, h: K.H, esc: K.ESC, c: K.C,
    }) as Record<string, Phaser.Input.Keyboard.Key>;
    this.input.keyboard!.addCapture([K.TAB, K.SPACE]);
    const unlockSound = () => {
      sfx.unlock();
      voice.unlock();
      music.start("menu");
    };
    this.input.once("pointerdown", unlockSound);
    this.input.keyboard!.once("keydown", unlockSound);

    this.setMode(this.mode, true);
    this.refresh();
  }

  update(timeMs: number, dms: number) {
    const dt = Math.min(dms / 1000, 0.05);
    const t = timeMs / 1000;
    this.bg.tilePositionX += dms * 0.009;
    if (this.bgMid) this.bgMid.tilePositionX += dms * 0.025;
    if (this.heroFloorSigil) this.heroFloorSigil.rotation -= dms * 0.00085;

    this.menuFpsAccum += dt;
    if (this.menuFpsAccum >= 0.25) {
      this.menuFpsAccum = 0;
      const fps = Math.max(1, Math.round(this.game.loop.actualFps || 60));
      this.menuFpsText.setText(`⚡ ${fps} FPS`);
    }

    this.animateShowcaseAndCards(t);
    const jd = (k: string) => Phaser.Input.Keyboard.JustDown(this.keys[k]);
    if (this.modal) {
      if (jd("h") || jd("esc") || jd("enter") || jd("j")) this.closeModal();
      return;
    }
    if (jd("a")) this.pick(0, this.picks[0] - 1);
    if (jd("d")) this.pick(0, this.picks[0] + 1);
    if (this.isTwoPlayerOrPk()) {
      if (jd("left")) this.pick(1, this.picks[1] - 1);
      if (jd("right")) this.pick(1, this.picks[1] + 1);
    }
    if (jd("tab")) this.setMode(this.mode + 1);
    if (jd("c")) this.cycleSkin();
    if (jd("h")) this.toggleHelp();
    if (jd("enter") || jd("j") || jd("space")) this.start();
  }

  private animateShowcaseAndCards(t: number) {
    const prog = loadProgress();
    const unlocked = HEROES.filter((h) => prog.unlocks.includes(h.id));
    const hero = unlocked[this.picks[0]] ?? unlocked[0];
    const skinId = getSelectedSkin();
    const skin = getHeroSkinDisplay(hero, skinId);
    const heroCol = skin.color;

    // 1. Live Showcase Character (animated 12-frame base art or HD Legendary Skin art) + 240Hz Breathing & Glow
    let targetArtKey = heroArtKey(hero.id, skinId);
    if (!skin.isSkin) {
      const artIdx = (Math.floor(t * 14) % 12) + 1;
      const animArtKey = `${hero.id}_art_${artIdx}`;
      if (hasTex(this, animArtKey)) targetArtKey = animArtKey;
    }
    if (targetArtKey !== this.lastArtKey && hasTex(this, targetArtKey)) {
      setTex(this.art, targetArtKey);
      setTex(this.artSheen, targetArtKey);
      this.lastArtKey = targetArtKey;
    }
    const breathe = Math.sin(t * 3.2) * 0.014;
    const floatY = 262 + Math.sin(t * 2.4) * 7.5;
    const swayRot = Math.sin(t * 1.8) * 0.012;
    this.art.setY(floatY).setScale(0.85 * (1 - breathe * 0.4), 0.85 * (1 + breathe)).setRotation(swayRot);
    this.artSheen
      .setPosition(this.art.x, floatY)
      .setScale(0.858 * (1 - breathe * 0.4), 0.858 * (1 + breathe))
      .setRotation(swayRot)
      .setAlpha((skin.isSkin ? 0.14 : 0.08) + 0.06 * Math.sin(t * 5.2));
    this.artGlow.setScale((skin.isSkin ? 4.4 : 4.0) + Math.sin(t * 3.8) * 0.3).setAlpha((skin.isSkin ? 0.32 : 0.24) + 0.07 * Math.sin(t * 3.8));

    // Dynamic orbiting energy shards & scan ring around showcase character
    const gfx = this.showcaseFx;
    gfx.clear();
    const orbCount = skin.isSkin ? 6 : 4;
    for (let i = 0; i < orbCount; i += 1) {
      const ang = t * 2.1 + (i * Math.PI * 2) / orbCount;
      const ox = 950 + Math.cos(ang) * 148;
      const oy = 290 + Math.sin(ang) * 44;
      gfx.fillStyle(heroCol, 0.48);
      gfx.fillCircle(ox, oy, 5.5);
      gfx.fillStyle(skin.light, 0.9);
      gfx.fillCircle(ox, oy, 2.3);
    }

    // 2. Live High-FPS Animated Character Cards (transforms ENTIRE roster into Legendary Skins when toggled!)
    const twoPlayer = this.isTwoPlayerOrPk();
    this.cards.forEach((c, i) => {
      const sel = this.picks[0] === i || (twoPlayer && this.picks[1] === i);
      const resolvePose = (p: HeroPose) => {
        const sk = heroKey(c.heroId, p, skinId);
        return hasTex(this, sk) ? sk : heroKey(c.heroId, p, "default");
      };
      const wMax = hasTex(this, heroKey(c.heroId, "walk_24" as HeroPose, skinId))
        ? 24
        : hasTex(this, heroKey(c.heroId, "walk_12" as HeroPose, skinId))
        ? 12
        : 16;
      const cMax = hasTex(this, heroKey(c.heroId, "attack_c1_6" as HeroPose, skinId)) ? 6 : 4;
      const iMax = hasTex(this, heroKey(c.heroId, "idle_16" as HeroPose, skinId)) ? 16 : 8;

      let pose: HeroPose;
      if (sel) {
        const cycle = t % 4.4;
        if (cycle < 1.6) {
          const wf = (Math.floor((cycle / 1.6) * wMax * 2) % wMax) + 1;
          pose = `walk_${wf}` as HeroPose;
        } else if (cycle < 2.25) {
          const cf = Math.min(cMax, Math.floor(((cycle - 1.6) / 0.65) * cMax) + 1);
          pose = `attack_c1_${cf}` as HeroPose;
        } else if (cycle < 2.9) {
          const cf = Math.min(cMax, Math.floor(((cycle - 2.25) / 0.65) * cMax) + 1);
          pose = `attack_c2_${cf}` as HeroPose;
        } else if (cycle < 3.65) {
          const cf = Math.min(cMax, Math.floor(((cycle - 2.9) / 0.75) * cMax) + 1);
          pose = `attack_c3_${cf}` as HeroPose;
        } else {
          const inf = (Math.floor(t * (iMax === 8 ? 8 : 14)) % iMax) + 1;
          pose = `idle_${inf}` as HeroPose;
        }
      } else {
        const inf = (Math.floor(t * (iMax === 8 ? 7 : 12) + i * 2.3) % iMax) + 1;
        pose = `idle_${inf}` as HeroPose;
      }

      const key = resolvePose(pose);
      if (key !== c.lastKey && hasTex(this, key)) {
        setTex(c.idle, key);
        c.lastKey = key;
        const baseIdleKey = resolvePose("idle");
        const refFrame = this.textures.exists(baseIdleKey) ? this.textures.getFrame(baseIdleKey) : c.idle.frame;
        const baseSc = Math.min(
          (c.cardH - 22) / Math.max(1, refFrame?.height || c.idle.height),
          (c.cardW - 10) / Math.max(1, Math.min(138, refFrame?.width || c.idle.width)),
        );
        c.idle.setOrigin(anchorX(key), 1).setScale(baseSc);
      }
    });
  }

  private cycleSkin() {
    cycleSelectedSkin();
    sfx.confirm();
    if (this.textures.exists("shock_wave")) {
      const wave = this.add.image(950, 290, "shock_wave").setTint(0xffffff).setBlendMode(Phaser.BlendModes.ADD).setScale(0.35);
      this.tweens.add({ targets: wave, scale: 1.9, alpha: 0, duration: 360, ease: "Cubic.easeOut", onComplete: () => wave.destroy() });
    }
    this.refresh();
  }

  private isTwoPlayerOrPk() {
    const cur = MODES[this.mode].id;
    return cur === "coop" || cur === "pk";
  }

  private setMode(i: number, silent = false) {
    this.mode = (i + MODES.length) % MODES.length;
    this.modeButtons.forEach((b, j) => b.setSelected(j === this.mode));
    this.modeHint.setText(MODES[this.mode].hint);
    if (!silent) sfx.select();
    this.refreshExtraOptions();
    this.refresh();
  }

  private refreshExtraOptions() {
    this.extraOptions.removeAll(true);
    const mode = MODES[this.mode].id;

    if (mode === "pk") {
      this.extraOptions.add(text(this, 0, 6, "P2 Đối thủ:", 13, "#ff6a8a", "800"));
      const botLevels: ("none" | "easy" | "normal" | "hard")[] = ["none", "easy", "normal", "hard"];
      const botLabels = ["Người", "Bot Dễ", "Bot Thường", "Bot Khó"];
      botLevels.forEach((lvl, idx) => {
        const btn = new Button(this, 135 + idx * 92, 14, 86, 24, botLabels[idx], () => {
          this.pkBotLevel = lvl;
          sfx.select();
          this.refreshExtraOptions();
          this.refresh();
        });
        if (lvl === this.pkBotLevel) btn.setSelected(true);
        this.extraOptions.add(btn);
      });

      this.extraOptions.add(text(this, 0, 36, "Máu P2:", 13, "#ff6a8a", "800"));
      const handicaps = [1.0, 0.85, 0.7];
      const hcLabels = ["100%", "85%", "70%"];
      handicaps.forEach((h, idx) => {
        const btn = new Button(this, 124 + idx * 70, 44, 64, 24, hcLabels[idx], () => {
          this.pkHandicap = h;
          sfx.select();
          this.refreshExtraOptions();
        });
        if (Math.abs(h - this.pkHandicap) < 0.01) btn.setSelected(true);
        this.extraOptions.add(btn);
      });

      const lockLabel = this.pkAllowSameHero ? "Trùng Hero: BẬT" : "Trùng Hero: KHÓA";
      const lockBtn = new Button(this, 374, 44, 138, 24, lockLabel, () => {
        this.pkAllowSameHero = !this.pkAllowSameHero;
        sfx.select();
        this.refreshExtraOptions();
        this.refresh();
      });
      if (!this.pkAllowSameHero) lockBtn.setSelected(true);
      this.extraOptions.add(lockBtn);
    } else if (mode === "daily") {
      const dateStr = getDailyDateString();
      const dailyBest = getDailyRecord(dateStr);
      this.extraOptions.add(text(this, 0, 4, `Hạt giống hôm nay: ${dateStr}  ·  Kỷ lục ngày: ${dailyBest} điểm`, 13, "#67e8f9", "800"));
    } else if (mode === "endless") {
      const top = getEndlessLeaderboard()[0];
      const bestText = top ? `Kỷ lục Vô Tận: Đợt ${top.wave} · ${top.score} điểm (${top.hero})` : "Chưa có kỷ lục Vô Tận. Hãy là người đầu tiên!";
      this.extraOptions.add(text(this, 0, 4, bestText, 13, "#18e6ff", "800"));
    }
  }

  private pick(player: 0 | 1, i: number) {
    const prog = loadProgress();
    const unlocked = HEROES.filter((h) => prog.unlocks.includes(h.id));
    let targetIndex = (i + unlocked.length) % unlocked.length;

    // Prevent same hero pick in PK mode when locked
    if (MODES[this.mode].id === "pk" && !this.pkAllowSameHero) {
      const other = this.picks[player === 0 ? 1 : 0];
      if (targetIndex === other) {
        targetIndex = (targetIndex + 1) % unlocked.length;
      }
    }

    this.picks[player] = targetIndex;
    sfx.select();
    const chosenHero = unlocked[targetIndex];
    if (chosenHero) voice.playSelect(chosenHero.id);
    this.refresh();
  }

  private refresh() {
    const twoPlayer = this.isTwoPlayerOrPk();
    const prog = loadProgress();
    const unlocked = HEROES.filter((h) => prog.unlocks.includes(h.id));
    const skinId = getSelectedSkin();
    this.cards.forEach((c, i) => {
      const sel1 = this.picks[0] === i;
      const sel2 = twoPlayer && this.picks[1] === i;
      const cardHero = unlocked[i];
      const baseCol = cardHero ? getHeroSkinDisplay(cardHero, skinId).color : 0x18e6ff;
      c.frame.setStrokeStyle(sel1 || sel2 ? 3.5 : 1.8, sel1 ? baseCol : sel2 ? 0xff6a8a : baseCol, sel1 || sel2 ? 1 : 0.35);
      c.frame.setFillStyle(sel1 || sel2 ? 0x112a44 : 0x081626, 0.95);
      c.idle.clearTint();
      c.lastKey = "";
      c.p1.setVisible(sel1);
      c.p2.setVisible(sel2);
      c.root.y = sel1 ? 540 : 548;
    });

    const hero = unlocked[this.picks[0]] ?? unlocked[0];
    const skin = getHeroSkinDisplay(hero, skinId);
    const heroCol = skin.color;
    this.startButton.setAccent(skin.isSkin ? heroCol : 0x18e6ff);
    this.skinButton.setCaption(skin.isSkin ? `★ ${skin.name} (C)` : `Skin: Nguyên Bản (C)`);
    this.skinButton.setAccent(skin.isSkin ? heroCol : 0x38bdf8);

    const baseArtKey = hasTex(this, skin.artKey) ? skin.artKey : `${hero.id}_art`;
    setTex(this.art, baseArtKey).setScale(0.85);
    setTex(this.artSheen, baseArtKey).setScale(0.85).setTint(heroCol);
    this.lastArtKey = baseArtKey;
    this.art.clearTint();
    this.artGlow.setTint(heroCol);
    this.heroFloorSigil?.setTint(heroCol);
    if (hasTex(this, "fx_slash_anim_3")) {
      const flashSlash = addImg(this, 950, 275, "fx_slash_anim_3")
        .setTint(heroCol)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setRotation(-0.35)
        .setScale(0.95)
        .setAlpha(0.75);
      this.tweens.add({
        targets: flashSlash,
        rotation: 0.35,
        scale: 1.2,
        alpha: 0,
        duration: 240,
        ease: "Cubic.easeOut",
        onComplete: () => flashSlash.destroy(),
      });
    }
    this.art.setAlpha(0).setX(986);
    this.artSheen.setAlpha(0).setX(986);
    this.tweens.add({ targets: this.art, alpha: 1, x: 950, duration: 210, ease: "Cubic.easeOut" });
    this.tweens.add({ targets: this.artSheen, alpha: 0.12, x: 950, duration: 210, ease: "Cubic.easeOut" });

    const modeId = MODES[this.mode].id;
    this.detail.setY(modeId === "pk" ? 298 : modeId === "daily" || modeId === "endless" ? 264 : 242);
    this.detail.removeAll(true);
    const d = this.detail;
    d.add(text(this, 0, 0, hero.name.toUpperCase(), 28, hex(heroCol), "900"));
    const roleLabel = skin.isSkin ? `★ SKIN: ${skin.name.toUpperCase()} · ${skin.title}` : hero.role;
    d.add(text(this, 0, 32, roleLabel, 13, skin.isSkin ? hex(skin.light) : "#c8dcea", skin.isSkin ? "900" : "700"));
    STAT_LABELS.forEach(([k, label], i) => {
      const y = 54 + i * 17;
      d.add(text(this, 0, y, label, 13, "#9fb8cc", "700"));
      for (let s = 0; s < 5; s += 1) {
        const filled = s < hero.stats[k];
        const bar = this.add.rectangle(75 + s * 28, y + 3, filled ? 2 : 24, 9, filled ? heroCol : 0x1d2b3a).setOrigin(0);
        d.add(bar);
        if (filled) {
          this.tweens.add({ targets: bar, width: 24, duration: 180 + s * 35, ease: "Cubic.easeOut" });
        }
      }
    });
    const skills = [
      { key: "J", slot: "basic", name: hero.basic.name, desc: hero.basic.desc },
      ...(["skill1", "skill2", "ultimate"] as const).map((s, i) => ({ key: ["K", "L", "U"][i], slot: s, name: hero.skills[s].name, desc: hero.skills[s].desc })),
    ];
    skills.forEach((s, i) => {
      const y = 126 + i * 41;
      const isUlt = s.slot === "ultimate";
      const rowBg = this.add
        .rectangle(0, y - 3, 540, 38, isUlt ? 0x0d2138 : 0x071525, 0.85)
        .setOrigin(0)
        .setStrokeStyle(isUlt ? 1.6 : 1, heroCol, isUlt ? 0.72 : 0.3);
      const slotBezel = this.add
        .rectangle(22, y + 16, 36, 36, 0x030913, 0.95)
        .setStrokeStyle(1.5, heroCol, isUlt ? 0.95 : 0.8);
      const iconImg = addImg(this, 22, y + 16, `${hero.id}_icon_${s.slot}`).setDisplaySize(34, 34);
      d.add([rowBg, slotBezel, iconImg]);
      d.add(text(this, 48, y - 1, `${s.key} · ${s.name}`, 14, isUlt ? "#e0faff" : "#ffffff", "800"));
      d.add(text(this, 48, y + 16, s.desc, 12, "#9fb8cc", "600"));
    });
    if (twoPlayer) {
      const p2 = unlocked[this.picks[1]] ?? unlocked[0];
      const botLabel = modeId === "pk" && this.pkBotLevel !== "none" ? ` (Bot ${this.pkBotLevel.toUpperCase()})` : "";
      this.p2Label.setText(`P2: ${p2.name}${botLabel}`).setVisible(true);
    } else {
      this.p2Label.setVisible(false);
    }
  }

  private closeModal() {
    if (this.modal) {
      this.modal.destroy();
      this.modal = undefined;
    }
  }

  private openEndlessLeaderboard() {
    this.closeModal();
    sfx.select();
    const root = this.add.container(0, 0).setDepth(15);
    root.add(this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x02070d, 0.94).setOrigin(0).setInteractive().on("pointerdown", () => this.closeModal()));
    root.add(text(this, GAME_WIDTH / 2, 70, "BẢNG XẾP HẠNG VÔ TẬN", 38, "#18e6ff", "900").setOrigin(0.5));
    root.add(text(this, GAME_WIDTH / 2, 110, "Top 10 Chiến Binh Trụ Vững Lâu Nhất", 17, "#9fb8cc", "700").setOrigin(0.5));

    const board = getEndlessLeaderboard();
    if (board.length === 0) {
      root.add(text(this, GAME_WIDTH / 2, 280, "Chưa có kỷ lục nào. Hãy tham gia Chế độ Vô Tận ngay!", 20, "#ffffff", "700").setOrigin(0.5));
    } else {
      // Table Header
      const y0 = 160;
      root.add(text(this, 240, y0, "HẠNG", 16, "#ffe45c", "900"));
      root.add(text(this, 350, y0, "ANH HÙNG", 16, "#ffe45c", "900"));
      root.add(text(this, 560, y0, "ĐỢT ĐẠT", 16, "#ffe45c", "900"));
      root.add(text(this, 730, y0, "ĐIỂM SỐ", 16, "#ffe45c", "900"));
      root.add(text(this, 930, y0, "NGÀY", 16, "#ffe45c", "900"));

      board.forEach((item, idx) => {
        const rowY = y0 + 36 + idx * 34;
        const color = idx === 0 ? "#ffe45c" : idx === 1 ? "#18e6ff" : idx === 2 ? "#7dffb0" : "#c8dcea";
        root.add(text(this, 240, rowY, `#${idx + 1}`, 16, color, "800"));
        root.add(text(this, 350, rowY, item.hero.toUpperCase(), 16, color, "700"));
        root.add(text(this, 560, rowY, `Đợt ${item.wave}`, 16, color, "700"));
        root.add(text(this, 730, rowY, `${item.score}`, 16, color, "800"));
        root.add(text(this, 930, rowY, item.date, 15, "#7f95a8", "600"));
      });
    }

    const closeBtn = new Button(this, GAME_WIDTH / 2, 630, 200, 48, "Đóng (Esc)", () => this.closeModal(), 0x18e6ff);
    root.add(closeBtn);
    this.modal = root;
  }

  private toggleHelp() {
    if (this.modal) {
      this.closeModal();
      return;
    }
    sfx.select();
    const root = this.add.container(0, 0).setDepth(10);
    root.add(this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x02070d, 0.92).setOrigin(0).setInteractive().on("pointerdown", () => this.closeModal()));
    root.add(text(this, GAME_WIDTH / 2, 70, "HƯỚNG DẪN", 44, "#18e6ff", "900").setOrigin(0.5));
    const col = (x: number, title: string, lines: string[], color: string) => {
      root.add(text(this, x, 130, title, 24, color, "900"));
      lines.forEach((l, i) => root.add(text(this, x, 172 + i * 32, l, 18, "#eaf8ff", "700")));
    };
    col(110, "P1 / 1 NGƯỜI", ["A / D — di chuyển", "W / Space — nhảy (nhảy kép)", "Shift / F — lướt né (bất tử ngắn)", "J — đánh thường (combo 3)", "K / L — kỹ năng 1 / 2", "U hoặc I — tuyệt kỹ (100 năng lượng)", "P / Esc — tạm dừng"], "#18e6ff");
    col(700, "P2", ["← / → — di chuyển", "↑ — nhảy", "↓ hoặc Numpad 0 — lướt", "Numpad 1 hoặc , — đánh thường", "Numpad 2/3 hoặc . / — kỹ năng", "Numpad 4 hoặc ' — tuyệt kỹ"], "#ff6a8a");
    const tips = [
      "• Đánh trúng và nhận đòn đều nạp năng lượng. Kỹ năng tiêu năng lượng.",
      "• Kẻ địch nháy đỏ và hiện dấu ! trước khi tấn công — hãy lướt hoặc nhảy né.",
      "• Né hoàn hảo đúng thời điểm đòn đánh sẽ kích hoạt làm chậm thời gian và hồi lướt.",
      "• Chế độ Vô Tận: thử thách sống sót với các điều kiện khắc nghiệt thay đổi mỗi 5 đợt.",
      "• Boss Rush: chiến đấu 3 trận trùm liên tiếp, chỉ hồi 30% HP sau mỗi trận.",
    ];
    tips.forEach((t, i) => root.add(text(this, 110, 430 + i * 30, t, 17, "#c8dcea", "600")));
    root.add(text(this, GAME_WIDTH / 2, 680, "Nhấn H / Esc hoặc chạm để đóng", 15, "#7f95a8", "700").setOrigin(0.5));
    this.modal = root;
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
    const isSingle = mode === "solo" || mode === "endless" || mode === "bossrush" || mode === "daily";
    const heroes = isSingle ? [h1] : [h1, h2];

    this.cameras.main.fadeOut(250, 2, 7, 13);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start("game", {
        mode,
        heroes,
        botDifficulty: mode === "pk" && this.pkBotLevel !== "none" ? this.pkBotLevel : undefined,
        handicaps: mode === "pk" ? [1.0, this.pkHandicap] : undefined,
        sameHeroAllowed: this.pkAllowSameHero,
      });
    });
  }
}
