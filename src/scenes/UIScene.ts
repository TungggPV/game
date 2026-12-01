import Phaser from "phaser";
import { FONT, GAME_HEIGHT, GAME_WIDTH, hex, loadBest, saveBest, type SkillSlot } from "../config/constants";
import type { Upgrade } from "../config/content";
import { STAGES } from "../config/content";
import { getHeroSkinDisplay, type SkillDef } from "../config/heroes";
import type { Enemy } from "../entities/Enemy";
import type { Hero } from "../entities/Hero";
import { addImg, hasTex } from "../systems/assets";
import { setSceneFlag } from "../systems/controls";
import { expDecay } from "../systems/motionSynth";
import { sfx } from "../systems/sfx";
import { voice } from "../systems/voice";
import { ArmorCore, RARITY_COLORS, getActiveSynergies } from "../systems/armorCores";
import type { GameScene, ResultData } from "./GameScene";
import { Button, ButtonGroup, text } from "../ui/widgets";

const SLOTS: SkillSlot[] = ["basic", "skill1", "skill2", "ultimate"];
const SLOT_KEYS: Record<0 | 1, string[]> = { 0: ["J", "K", "L", "U"], 1: ["1", "2", "3", "4"] };

type Panel = {
  hero: Hero;
  root: Phaser.GameObjects.Container;
  hp: Phaser.GameObjects.Rectangle;
  hpTrail: Phaser.GameObjects.Rectangle;
  hpText: Phaser.GameObjects.Text;
  energy: Phaser.GameObjects.Rectangle;
  energySheen?: Phaser.GameObjects.Image;
  energyText: Phaser.GameObjects.Text;
  coinText?: Phaser.GameObjects.Text;
  slots: {
    icon: Phaser.GameObjects.Image;
    baseScaleX: number;
    baseScaleY: number;
    sx: number;
    sy: number;
    cdMask: Phaser.GameObjects.Rectangle;
    cdLine: Phaser.GameObjects.Rectangle;
    cd: Phaser.GameObjects.Text;
    frame: Phaser.GameObjects.Rectangle;
    ultHalo?: Phaser.GameObjects.Image;
    slot: SkillSlot;
    hadCd?: boolean;
    lastReady?: boolean;
  }[];
  portrait: Phaser.GameObjects.Image;
  portraitRing: Phaser.GameObjects.Arc;
  portraitSigil?: Phaser.GameObjects.Image;
  lastHp: number;
  hpShown: number;
  energyShown: number;
  shakeX: number;
  shakeY: number;
  wasAttacking?: boolean;
  trail: number;
};

const BAR_W = 250;

export class UIScene extends Phaser.Scene {
  private targetScene = "game";
  private game_!: GameScene;
  private panels: Panel[] = [];
  private visorHeader?: Phaser.GameObjects.Graphics;
  private scoreText!: Phaser.GameObjects.Text;
  private scoreShown = 0;
  private stageText!: Phaser.GameObjects.Text;
  private comboText!: Phaser.GameObjects.Text;
  private comboBarBg!: Phaser.GameObjects.Rectangle;
  private comboBarFill!: Phaser.GameObjects.Rectangle;
  private comboBarShown = 1;
  private styleCrest?: Phaser.GameObjects.Image;
  private styleRankText!: Phaser.GameObjects.Text;
  private styleTitleText!: Phaser.GameObjects.Text;
  private styleBarBg!: Phaser.GameObjects.Rectangle;
  private styleBarFill!: Phaser.GameObjects.Rectangle;
  private styleBarShown = 0;
  private lastStyleRank = "D";
  private fpsText!: Phaser.GameObjects.Text;
  private fpsAccum = 0;
  private comboShown = 0;
  private bossBar?: {
    root: Phaser.GameObjects.Container;
    fill: Phaser.GameObjects.Rectangle;
    trail: Phaser.GameObjects.Rectangle;
    postureFill?: Phaser.GameObjects.Rectangle;
    statusTag?: Phaser.GameObjects.Text;
    boss: Enemy;
    t: number;
    hpShown: number;
    postureShown: number;
  };
  private goArrow!: Phaser.GameObjects.Container;
  private coopIndicators: Phaser.GameObjects.Container[] = [];
  private overlay?: { root: Phaser.GameObjects.Container; group: ButtonGroup; extraKeys?: Phaser.Input.Keyboard.Key[] };
  private pauseKeys: Phaser.Input.Keyboard.Key[] = [];
  private activeToasts: Phaser.GameObjects.Text[] = [];
  private skillCallouts: Record<number, Phaser.GameObjects.Container | undefined> = {};
  public activeCutin?: Phaser.GameObjects.Container;
  private switchingScene = false;

  constructor() {
    super("ui");
  }

  init(data?: { targetScene?: string }) {
    this.targetScene = data?.targetScene ?? "game";
  }

  create() {
    this.switchingScene = false;
    this.game_ = this.scene.get(this.targetScene) as GameScene;
    this.panels = [];
    this.activeToasts = [];
    this.scoreShown = this.game_.score || 0;
    this.lastStyleRank = "D";
    this.overlay = undefined;
    this.bossBar = undefined;
    this.comboShown = 0;
    this.comboBarShown = 1;
    this.styleBarShown = 0;
    this.coopIndicators = [];

    this.game_.heroes.forEach((h, i) => {
      this.panels.push(this.buildPanel(h, i));
      if (this.game_.mode === "coop") {
        const ind = this.add.container(0, 0).setVisible(false).setDepth(90);
        const tri = this.add.triangle(0, 0, 0, 0, 0, 20, 16, 10, h.def.color).setOrigin(0.5);
        const tag = text(this, 0, -18, `P${i + 1}`, 13, hex(h.def.color), "900").setOrigin(0.5);
        ind.add([tri, tag]);
        this.coopIndicators.push(ind);
      }
    });

    // Top-center angled Mecha-Visor Tactical Header
    if (this.game_.mode !== "training") {
      const vh = this.add.graphics();
      vh.fillStyle(0x030a16, 0.78);
      vh.fillPoints(
        [
          { x: GAME_WIDTH / 2 - 178, y: 10 },
          { x: GAME_WIDTH / 2 + 178, y: 10 },
          { x: GAME_WIDTH / 2 + 154, y: 78 },
          { x: GAME_WIDTH / 2 - 154, y: 78 },
        ],
        true,
      );
      vh.lineStyle(1.8, 0x18e6ff, 0.55);
      vh.lineBetween(GAME_WIDTH / 2 - 178, 10, GAME_WIDTH / 2 + 178, 10);
      vh.lineStyle(1.4, 0x18e6ff, 0.35);
      vh.lineBetween(GAME_WIDTH / 2 - 154, 78, GAME_WIDTH / 2 + 154, 78);
      this.visorHeader = vh;
    }

    this.scoreText = text(this, GAME_WIDTH / 2, 16, "", 30, "#ffffff", "900").setOrigin(0.5, 0);
    this.stageText = text(this, GAME_WIDTH / 2, 53, "", 14, "#9fb8cc", "800").setOrigin(0.5, 0);
    const crestKey = hasTex(this, "fx_arcane_rune") ? "fx_arcane_rune" : "magic_sigil";
    if (hasTex(this, crestKey)) {
      this.styleCrest = addImg(this, GAME_WIDTH - 64, 178, crestKey)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(crestKey === "fx_arcane_rune" ? 0.34 : 0.24)
        .setAlpha(0);
    }
    this.styleRankText = text(this, GAME_WIDTH - 40, 176, "D", 46, "#7f95a8", "900").setOrigin(1, 0.5).setAlpha(0);
    this.styleTitleText = text(this, GAME_WIDTH - 40, 206, "KHỞI ĐỘNG", 12, "#9fb8cc", "900").setOrigin(1, 0.5).setAlpha(0);
    this.styleBarBg = this.add.rectangle(GAME_WIDTH - 40, 218, 132, 6, 0x091320, 0.9).setOrigin(1, 0.5).setStrokeStyle(1, 0x1e3a5f, 0.7).setAlpha(0);
    this.styleBarFill = this.add.rectangle(GAME_WIDTH - 40 - 132, 218, 0, 4, 0x7f95a8, 1).setOrigin(0, 0.5).setAlpha(0);
    this.comboText = text(this, GAME_WIDTH - 40, 250, "", 44, "#3ad6ff", "900").setOrigin(1, 0.5).setAlpha(0);
    this.comboBarBg = this.add.rectangle(GAME_WIDTH - 40, 277, 132, 4, 0x091320, 0.85).setOrigin(1, 0.5).setAlpha(0);
    this.comboBarFill = this.add.rectangle(GAME_WIDTH - 40 - 132, 277, 132, 4, 0x3ad6ff, 1).setOrigin(0, 0.5).setAlpha(0);
    const fpsX = this.game_.mode === "training" ? 868 : this.game_.heroes.length > 1 ? 474 : GAME_WIDTH - 132;
    const fpsY = this.game_.mode === "training" ? 26 : 36;
    const fpsOriginX = this.game_.mode === "training" ? 0.5 : this.game_.heroes.length > 1 ? 0 : 1;
    this.fpsText = text(this, fpsX, fpsY, "⚡ 60 FPS", 13, "#7dffb0", "900").setOrigin(fpsOriginX, 0.5);
    this.fpsAccum = 0;

    this.goArrow = this.add.container(GAME_WIDTH - 90, GAME_HEIGHT / 2 - 40).setVisible(false);
    this.goArrow.add([
      text(this, 0, -40, "TIẾN LÊN", 22, "#7dffb0", "900").setOrigin(0.5),
      this.add.triangle(0, 20, 0, 0, 0, 60, 46, 30, 0x7dffb0).setOrigin(0.5),
    ]);
    this.tweens.add({ targets: this.goArrow, x: GAME_WIDTH - 70, yoyo: true, repeat: -1, duration: 350 });

    const ev = this.game_.events;
    const handlers: [string, (...args: never[]) => void][] = [
      ["banner", (t: string, s: string, c: number) => this.banner(t, s, c)],
      ["toast", (t: string) => this.toast(t)],
      ["go", (on: boolean) => this.goArrow.setVisible(on)],
      ["boss", (b: Enemy | null) => this.setBoss(b)],
      ["cutin", (h: Hero, s: SkillDef) => this.cutin(h, s)],
      ["skillCast", (h: Hero, slot: SkillSlot, s: SkillDef) => this.showSkillCallout(h, slot, s)],
      ["pause", () => this.openPause()],
      ["upgrade", (c: Upgrade[]) => this.openUpgrade(c)],
      ["coreUpgrade", (c: ArmorCore[]) => this.openCoreUpgrade(c)],
      ["skinChanged", () => this.rebuildPanels()],
      ["result", (r: ResultData) => this.openResult(r)],
    ];
    handlers.forEach(([name, fn]) => ev.on(name, fn, this));
    this.events.once("shutdown", () => handlers.forEach(([name, fn]) => ev.off(name, fn, this)));

    const K = Phaser.Input.Keyboard.KeyCodes;
    this.pauseKeys = [K.P, K.ESC].map((k) => this.input.keyboard!.addKey(k));

    // Top-right Cyberpunk Pause button (skipped in Training Dojo; offset away from DOM fullscreen button)
    if (this.game_.mode !== "training") {
      const pauseX = this.game_.heroes.length > 1 ? 424 : GAME_WIDTH - 96;
      const pauseBtn = this.add.container(pauseX, 36);
      const pBg = this.add.circle(0, 0, 18, 0x02070d, 0.8).setStrokeStyle(1.5, 0x18e6ff, 0.7);
      const pText = text(this, 0, 0, "⏸", 14, "#18e6ff", "900").setOrigin(0.5);
      pauseBtn.add([pBg, pText]);
      pauseBtn.setSize(36, 36).setInteractive({ useHandCursor: true }).on("pointerdown", () => this.openPause());
    }
  }

  // ---------- HUD ----------

  private rebuildPanels() {
    for (const p of this.panels) p.root.destroy();
    this.panels = this.game_.heroes.map((h, i) => this.buildPanel(h, i));
  }

  private buildPanel(hero: Hero, index: number): Panel {
    const right = index === 1;
    const x = right ? GAME_WIDTH - 76 : 24;
    const dir = right ? -1 : 1;
    const skin = getHeroSkinDisplay(hero.def, hero.skinId);
    const color = skin.color;
    const root = this.add.container(0, 0);

    const plate = this.add.graphics();
    const px0 = right ? x - 374 : x;
    const pw = 374;
    const ph = 146;
    const cut = 16;
    const pts = [
      { x: px0 + cut, y: 12 },
      { x: px0 + pw, y: 12 },
      { x: px0 + pw, y: 12 + ph - cut },
      { x: px0 + pw - cut, y: 12 + ph },
      { x: px0, y: 12 + ph },
      { x: px0, y: 12 + cut },
    ];
    plate.fillStyle(0x030a15, 0.82).fillPoints(pts, true);
    plate.fillStyle(color, 0.12).fillRect(px0 + cut, 13, pw - cut - 2, 20);
    plate.lineStyle(2, color, 0.65).strokePoints(pts, true);
    plate.lineStyle(2.5, 0xffffff, 0.75);
    plate.lineBetween(px0 + cut, 12, px0 + cut + 68, 12);
    root.add(plate);

    const px = x + dir * 52;
    const runeKey = hasTex(this, "fx_arcane_rune") ? "fx_arcane_rune" : "magic_sigil";
    const portraitSigil = hasTex(this, runeKey)
      ? addImg(this, px, 60, runeKey).setTint(color).setBlendMode(Phaser.BlendModes.ADD).setScale(runeKey === "fx_arcane_rune" ? 0.31 : 0.22).setAlpha(0.45)
      : undefined;
    const ring = this.add.circle(px, 60, 38, 0x0a1a2c).setStrokeStyle(3, color);
    // Use the HD painted splash illustration (or Legendary Skin art!) cropped cleanly to a centered bust box
    const artKey = hasTex(this, skin.artKey) ? skin.artKey : `${hero.def.id}_art`;
    const portrait = addImg(this, px, 60, artKey);
    const src = portrait.frame;
    const cropH = Math.max(40, Math.round(src.height * 0.46));
    const cropW = Math.min(src.width, Math.round(cropH * 1.08));
    const cropX = Math.max(0, Math.round((src.width - cropW) * 0.5));
    portrait
      .setCrop(cropX, 0, cropW, cropH)
      .setOrigin(0.5, 0.23)
      .setScale(Math.min(0.45, 82 / Math.max(1, cropH)))
      .setFlipX(right);
    if (portraitSigil) root.add(portraitSigil);
    root.add([ring, portrait]);
    const tag = text(this, px, 106, `P${index + 1}`, 15, hex(color), "900").setOrigin(0.5);
    root.add(tag);

    const bx = right ? x - 112 - BAR_W : x + 112;
    const titleStr = skin.isSkin ? `★ ${skin.name.toUpperCase()}` : hero.def.name.toUpperCase();
    root.add(text(this, right ? bx + BAR_W : bx, 17, titleStr, 15, skin.isSkin ? hex(skin.light) : "#ffffff", "900").setOrigin(right ? 1 : 0, 0));
    root.add(this.add.rectangle(bx, 41, BAR_W, 17, 0x160910).setOrigin(0, 0).setStrokeStyle(1.2, 0xffffff, 0.28));
    const hpTrail = this.add.rectangle(bx, 41, BAR_W, 17, 0xff4d6d).setOrigin(0, 0);
    const hp = this.add.rectangle(bx, 41, BAR_W, 17, 0x52f08a).setOrigin(0, 0);
    const hpGloss = this.add.rectangle(bx, 42, BAR_W, 5, 0xffffff, 0.22).setOrigin(0, 0);
    const hpTicks = this.add.graphics();
    hpTicks.lineStyle(1.2, 0x030a15, 0.55);
    for (let s = 1; s < 5; s += 1) {
      const tx = bx + (BAR_W * s) / 5;
      hpTicks.lineBetween(tx, 41, tx, 58);
    }
    const hpText = text(this, bx + BAR_W / 2, 49.5, "", 12, "#ffffff", "900").setOrigin(0.5);
    root.add([hpTrail, hp, hpGloss, hpTicks, hpText]);
    root.add(this.add.rectangle(bx, 63, BAR_W, 9, 0x081320).setOrigin(0, 0).setStrokeStyle(1, 0x38bdf8, 0.35));
    const energy = this.add.rectangle(bx, 63, BAR_W, 9, 0x3ad6ff).setOrigin(0, 0);
    const energySheen = this.textures.exists("streak")
      ? this.add.image(bx, 67.5, "streak").setBlendMode(Phaser.BlendModes.ADD).setScale(0.55, 0.65).setAlpha(0.55)
      : undefined;
    const energyText = text(this, right ? bx : bx + BAR_W, 79, "", 11, "#9fe8ff", "800").setOrigin(right ? 0 : 1, 0);
    root.add([energy, ...(energySheen ? [energySheen] : []), energyText]);

    // Cyberpunk Coin Counter (y=76..96, clearly separated above skill slots at sy=124)
    const coinBg = this.add.graphics();
    const cx = right ? bx + BAR_W - 85 : bx;
    coinBg.fillStyle(0x02070d, 0.78).fillRoundedRect(cx, 76, 85, 20, 6);
    coinBg.lineStyle(1, 0xfbbf24, 0.55).strokeRoundedRect(cx, 76, 85, 20, 6);
    const coinIcon = addImg(this, cx + 12, 86, "item_coin").setDisplaySize(16, 16);
    const coinText = text(this, cx + 26, 86, "0", 12, "#ffe45c", "900").setOrigin(0, 0.5);
    root.add([coinBg, coinIcon, coinText]);

    const slots: Panel["slots"] = [];
    const runeKeySlot = hasTex(this, "fx_arcane_rune") ? "fx_arcane_rune" : "magic_sigil";
    SLOTS.forEach((slot, i) => {
      const sx = right ? bx + BAR_W - 23 - (3 - i) * 58 : bx + 23 + i * 58;
      const sy = 123;
      const isUlt = slot === "ultimate";
      const ultHalo =
        isUlt && hasTex(this, runeKeySlot)
          ? addImg(this, sx, sy, runeKeySlot)
              .setTint(color)
              .setBlendMode(Phaser.BlendModes.ADD)
              .setScale(runeKeySlot === "fx_arcane_rune" ? 0.24 : 0.17)
              .setAlpha(0)
          : undefined;
      const frame = this.add.rectangle(sx, sy, 46, 46, 0x030a15, 0.94).setStrokeStyle(isUlt ? 2.4 : 2, isUlt ? 0x9ff8ff : color, 0.82);
      const icon = addImg(this, sx, sy, `${hero.def.id}_icon_${slot}`).setDisplaySize(43, 43);
      const baseScaleX = icon.scaleX;
      const baseScaleY = icon.scaleY;
      const cdMask = this.add.rectangle(sx, sy + 21.5, 43, 0, 0x02060e, 0.76).setOrigin(0.5, 1);
      const cdLine = this.add.rectangle(sx, sy + 21.5, 43, 2, color, 0.92).setOrigin(0.5, 0.5).setVisible(false);
      const cd = text(this, sx, sy, "", 15, "#ffffff", "900").setOrigin(0.5);
      const keyBg = this.add.rectangle(sx + 16, sy + 16, 16, 14, 0x02070d, 0.94).setStrokeStyle(1, color, 0.85);
      const keyLabel = text(this, sx + 16, sy + 16, SLOT_KEYS[index as 0 | 1][i], 10, "#e6f7ff", "900").setOrigin(0.5);
      if (ultHalo) root.add(ultHalo);
      root.add([frame, icon, cdMask, cdLine, cd, keyBg, keyLabel]);
      slots.push({ icon, baseScaleX, baseScaleY, sx, sy, cdMask, cdLine, cd, frame, ultHalo, slot });
    });

    const initHpRatio = Math.max(0, hero.hp / hero.maxHp);
    return {
      hero,
      root,
      hp,
      hpTrail,
      hpText,
      energy,
      energySheen,
      energyText,
      coinText,
      slots,
      portrait,
      portraitRing: ring,
      portraitSigil,
      lastHp: hero.hp,
      hpShown: initHpRatio,
      energyShown: hero.energy / 100,
      shakeX: 0,
      shakeY: 0,
      trail: initHpRatio,
    };
  }

  private setTextFast(target: Phaser.GameObjects.Text, value: string, color?: string) {
    if (target.text !== value) target.setText(value);
    if (color && target.style.color !== color) target.setColor(color);
  }

  update(_t: number, deltaMs: number) {
    const dt = deltaMs / 1000;
    const game = this.game_;
    if (!game.heroes.length) return;

    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.25) {
      this.fpsAccum = 0;
      const fps = Math.max(1, Math.round(this.game.loop.actualFps || 60));
      const fpsCol = fps >= 55 ? "#7dffb0" : fps >= 40 ? "#ffe45c" : "#ff5a6a";
      this.setTextFast(this.fpsText, `⚡ ${fps} FPS`, fpsCol);
    }

    for (const p of this.panels) this.updatePanel(p, dt);

    if (game.mode !== "training" && game.mode !== "pk") {
      if (this.scoreShown < game.score) {
        const diff = game.score - this.scoreShown;
        this.scoreShown = Math.min(game.score, this.scoreShown + Math.max(4, Math.ceil(diff * Math.min(1, dt * 14))));
        if (diff >= 150 && this.scoreText.scaleX <= 1.02) {
          this.scoreText.setScale(1.16);
          this.tweens.add({ targets: this.scoreText, scale: 1, duration: 150, ease: "Back.easeOut" });
        }
      } else {
        this.scoreShown = game.score;
      }
    }
    const dispScore = String(Math.round(this.scoreShown)).padStart(6, "0");

    if (game.mode === "training") {
      this.setTextFast(this.scoreText, "");
      this.setTextFast(this.stageText, "");
    } else if (game.mode === "pk") {
      this.setTextFast(
        this.scoreText,
        String(Math.max(0, Math.ceil(game.pkTimer))),
        game.pkTimer < 10 ? "#ff5a6a" : "#ffffff",
      );
      this.setTextFast(
        this.stageText,
        `HIỆP ${game.pkRound}  ·  ${"●".repeat(game.pkWins[0])}${"○".repeat(2 - game.pkWins[0])}  vs  ${"●".repeat(game.pkWins[1])}${"○".repeat(2 - game.pkWins[1])}`,
      );
    } else if (game.mode === "endless") {
      this.setTextFast(this.scoreText, dispScore);
      const modTag = game.activeModifier !== "none" ? ` · [${game.activeModifier.toUpperCase()}]` : "";
      this.setTextFast(this.stageText, `VÔ TẬN · ĐỢT ${game.waveIndex + 1}${modTag}`);
    } else if (game.mode === "bossrush") {
      this.setTextFast(this.scoreText, dispScore);
      this.setTextFast(this.stageText, `BOSS RUSH · TRÙM ${game.waveIndex + 1} / 3`);
    } else if (game.mode === "daily") {
      this.setTextFast(this.scoreText, dispScore);
      this.setTextFast(this.stageText, `THỬ THÁCH NGÀY · MÀN ${game.stageIndex + 1} · ĐỢT ${game.waveIndex + 1} / 3`);
    } else {
      this.setTextFast(this.scoreText, dispScore);
      const stage = STAGES[game.stageIndex];
      this.setTextFast(
        this.stageText,
        `${stage.subtitle.toUpperCase()} · ${stage.name.toUpperCase()} · ĐỢT ${game.waveIndex + 1}/${stage.waves.length}`,
      );
    }

    if (game.combo >= 3 && game.mode !== "pk") {
      if (game.combo !== this.comboShown) {
        const comboCol = game.combo >= 25 ? "#ff3878" : game.combo >= 12 ? "#ff9438" : "#3ad6ff";
        this.comboText.setText(`${game.combo} COMBO`).setColor(comboCol).setAlpha(1).setScale(1.32);
        this.comboBarFill.setFillStyle(game.combo >= 25 ? 0xff3878 : game.combo >= 12 ? 0xff9438 : 0x3ad6ff);
        this.tweens.add({ targets: this.comboText, scale: 1, duration: 140, ease: "Back.easeOut" });
      }
      const cPct = Phaser.Math.Clamp(game.combatSys.comboTimer / 2.2, 0, 1);
      this.comboBarShown = expDecay(this.comboBarShown, cPct, 16, dt);
      this.comboBarBg.setAlpha(0.85);
      this.comboBarFill.setAlpha(1);
      this.comboBarFill.width = 132 * this.comboBarShown;
    } else if (this.comboText.alpha > 0) {
      const ca = Math.max(0, this.comboText.alpha - dt * 3);
      this.comboText.setAlpha(ca);
      this.comboBarBg.setAlpha(ca);
      this.comboBarFill.setAlpha(ca);
    }
    this.comboShown = game.combo;

    const st = game.combatSys.getStyleRank();
    const showStyle = game.mode !== "pk" && game.combatSys.styleMeter > 8;
    const rankNumCol = Phaser.Display.Color.HexStringToColor(st.color).color;
    if (showStyle) {
      const highStyle = st.rank === "S" || st.rank === "SS" || st.rank === "SSS";
      this.styleRankText.setAlpha(1);
      this.styleTitleText.setAlpha(0.95);
      this.styleBarBg.setAlpha(0.9);
      this.styleBarFill.setAlpha(1);
      if (this.styleCrest) {
        this.styleCrest
          .setAlpha(highStyle ? 0.58 : 0.34)
          .setTint(rankNumCol)
          .setRotation(this.styleCrest.rotation + dt * (highStyle ? 2.6 : 1.0));
      }
      this.setTextFast(this.styleRankText, st.rank, st.color);
      this.setTextFast(this.styleTitleText, st.title, st.color);
      this.styleBarShown = expDecay(this.styleBarShown, st.progress, 12, dt);
      this.styleBarFill.width = 132 * this.styleBarShown;
      this.styleBarFill.setFillStyle(rankNumCol);
      if (st.rank !== this.lastStyleRank) {
        const wasHigh = this.lastStyleRank === "S" || this.lastStyleRank === "SS" || this.lastStyleRank === "SSS";
        this.styleRankText.setScale(1.55);
        this.tweens.add({ targets: this.styleRankText, scale: 1, duration: 180, ease: "Back.easeOut" });
        if (st.rank === "SSS") voice.playAnnouncer("style_sss");
        else if (!wasHigh && (st.rank === "S" || st.rank === "SS")) voice.playAnnouncer("style_s");
        if (this.textures.exists("shock_wave")) {
          const ring = this.add.image(GAME_WIDTH - 64, 178, "shock_wave").setTint(rankNumCol).setBlendMode(Phaser.BlendModes.ADD).setScale(0.15);
          this.tweens.add({ targets: ring, scale: 0.78, alpha: 0, duration: 280, ease: "Cubic.easeOut", onComplete: () => ring.destroy() });
        }
        this.lastStyleRank = st.rank;
      }
    } else if (this.styleRankText.alpha > 0) {
      const a = Math.max(0, this.styleRankText.alpha - dt * 3);
      this.styleRankText.setAlpha(a);
      this.styleTitleText.setAlpha(a);
      this.styleBarBg.setAlpha(a);
      this.styleBarFill.setAlpha(a);
      this.styleCrest?.setAlpha(a * 0.3);
      if (a === 0) this.lastStyleRank = "D";
    }

    if (this.bossBar) {
      const b = this.bossBar;
      const ratio = Math.max(0, b.boss.hp / b.boss.maxHp);
      b.hpShown = expDecay(b.hpShown, ratio, 14, dt);
      b.fill.width = 620 * b.hpShown;
      b.t = expDecay(b.t, ratio, 3.2, dt);
      if (b.t < ratio) b.t = ratio;
      b.trail.width = 620 * b.t;
      b.fill.setFillStyle(b.boss.enraged ? 0xff3355 : 0xb06cff);
      if (b.postureFill && b.boss.maxPosture > 0) {
        const pRatio = b.boss.isBroken() ? 0 : Math.max(0, b.boss.posture / b.boss.maxPosture);
        b.postureShown = expDecay(b.postureShown, pRatio, 14, dt);
        b.postureFill.width = 620 * b.postureShown;
        b.postureFill.setFillStyle(b.boss.isBroken() ? 0xff3355 : 0x38bdf8);
      }
      if (b.statusTag) {
        const tagStr = b.boss.isBroken() ? "💥 PHÁ GIÁP!" : b.boss.enraged ? "⚡ CUỒNG NỘ" : "";
        this.setTextFast(b.statusTag, tagStr, b.boss.isBroken() ? "#7dd3fc" : "#ff4d6d");
      }
    }

    if (game.mode === "coop" && this.coopIndicators.length === game.heroes.length) {
      const cam = game.cameras.main;
      const camLeft = cam.scrollX;
      const camRight = cam.scrollX + GAME_WIDTH;
      game.heroes.forEach((h, i) => {
        const ind = this.coopIndicators[i];
        if (!ind) return;
        if (h.dead || (h.x >= camLeft + 40 && h.x <= camRight - 40)) {
          ind.setVisible(false);
        } else {
          ind.setVisible(true);
          const isLeft = h.x < camLeft + 40;
          ind.setPosition(isLeft ? 40 : GAME_WIDTH - 40, Phaser.Math.Clamp(h.y - 80, 80, GAME_HEIGHT - 80));
          ind.setScale(isLeft ? -1 : 1, 1);
        }
      });
    }

    this.overlay?.group.update();
  }

  private updatePanel(p: Panel, dt: number) {
    const h = p.hero;
    const ratio = Math.max(0, h.hp / h.maxHp);
    p.hpShown = expDecay(p.hpShown, ratio, 14, dt);
    p.hp.width = BAR_W * p.hpShown;
    const lowHp = !h.dead && ratio < 0.3;
    const pulseWave = 0.5 + 0.5 * Math.sin(this.time.now * 0.0085);
    const skinCol = getHeroSkinDisplay(h.def, h.skinId).color;
    p.hp.setFillStyle(lowHp ? (pulseWave > 0.55 ? 0xff3858 : 0xff6b7a) : ratio < 0.6 ? 0xf59e0b : 0x34d399);
    p.portraitRing.setStrokeStyle(lowHp ? 3.5 : 3, lowHp && pulseWave > 0.5 ? 0xff3858 : skinCol);
    if (p.portraitSigil) {
      p.portraitSigil.rotation += dt * (h.overdriveTimer > 0 ? 2.8 : 0.75);
      p.portraitSigil.setAlpha(h.overdriveTimer > 0 ? 0.78 : 0.44);
    }

    // Silky damped HUD shake recoil when hero takes HP damage
    if (h.hp < p.lastHp - 0.5) {
      p.shakeX = h.index === 0 ? 7 : -7;
      p.shakeY = 3.2;
    }
    p.lastHp = h.hp;
    p.shakeX = expDecay(p.shakeX, 0, 18, dt);
    p.shakeY = expDecay(p.shakeY, 0, 18, dt);
    p.root.setPosition(p.shakeX, p.shakeY);

    p.trail = expDecay(p.trail, ratio, 3.8, dt);
    if (p.trail < ratio) p.trail = ratio;
    p.hpTrail.width = BAR_W * p.trail;
    this.setTextFast(
      p.hpText,
      h.dead ? (this.game_.mode === "coop" && this.game_.anyHeroAlive() ? `HỒI SINH ${Math.ceil(h.reviveTimer)}s` : "GỤC NGÃ") : `${Math.ceil(h.hp)} / ${h.maxHp}`,
    );

    const full = h.energy >= 100;
    p.energyShown = expDecay(p.energyShown, h.energy / 100, 14, dt);
    const eWidth = BAR_W * p.energyShown;
    p.energy.width = eWidth;
    p.energy.setFillStyle(full ? (pulseWave > 0.5 ? 0x9ff8ff : h.def.color) : 0x3ad6ff);
    if (p.energySheen) {
      if (eWidth > 24) {
        const sweep = (this.time.now * 0.16) % eWidth;
        p.energySheen.setX(p.energy.x + sweep).setVisible(true).setAlpha(full ? 0.78 : 0.45);
      } else {
        p.energySheen.setVisible(false);
      }
    }
    this.setTextFast(
      p.energyText,
      full ? (h.overdriveTimer > 0 ? "⚡ OVERDRIVE + TUYỆT KỸ!" : "⚡ TUYỆT KỸ SẴN SÀNG!") : h.overdriveTimer > 0 ? `⚡ OVERDRIVE · NL ${Math.floor(h.energy)}` : `NĂNG LƯỢNG ${Math.floor(h.energy)}`,
      full || h.overdriveTimer > 0 ? "#9ff8ff" : "#7dd3fc",
    );
    p.portrait.setAlpha(h.dead ? 0.35 : 1);
    if (p.coinText) this.setTextFast(p.coinText, String(this.game_.pendingCoins));

    // Tactile basic slot bounce when swinging
    const attacking = h.state === "attack";
    if (attacking && !p.wasAttacking && p.slots[0]) {
      const bSlot = p.slots[0];
      bSlot.icon.setScale(bSlot.baseScaleX * 1.22, bSlot.baseScaleY * 1.22);
      this.tweens.add({ targets: bSlot.icon, scaleX: bSlot.baseScaleX, scaleY: bSlot.baseScaleY, duration: 130, ease: "Back.easeOut" });
    }
    p.wasAttacking = attacking;

    for (const s of p.slots) {
      if (s.slot === "basic") continue;
      const skill = h.def.skills[s.slot];
      const cd = h.cooldowns[s.slot];
      const max = skill.cooldown * (s.slot === "ultimate" ? 1 : h.mods.cooldown);
      const lacking = h.energy < skill.cost;
      if (cd > 0) {
        if (!s.hadCd) {
          s.icon.setScale(s.baseScaleX * 1.24, s.baseScaleY * 1.24);
          this.tweens.add({ targets: s.icon, scaleX: s.baseScaleX, scaleY: s.baseScaleY, duration: 150, ease: "Back.easeOut" });
        }
        const pct = max > 0 ? Phaser.Math.Clamp(cd / max, 0, 1) : 0;
        const sh = Math.max(1, 43 * pct);
        s.cdMask.setSize(43, sh).setVisible(true);
        s.cdLine.setPosition(s.sx, s.sy + 21.5 - sh).setVisible(true);
        this.setTextFast(s.cd, cd >= 1 ? String(Math.ceil(cd)) : cd.toFixed(1));
        s.hadCd = true;
      } else if (s.hadCd) {
        s.cdMask.setVisible(false);
        s.cdLine.setVisible(false);
        this.setTextFast(s.cd, "");
        s.hadCd = false;
        if (this.textures.exists("shock_wave")) {
          const readyRing = this.add.image(s.sx, s.sy, "shock_wave").setTint(skinCol).setBlendMode(Phaser.BlendModes.ADD).setScale(0.14);
          this.tweens.add({ targets: readyRing, scale: 0.42, alpha: 0, duration: 220, ease: "Cubic.easeOut", onComplete: () => readyRing.destroy() });
        }
      }
      s.icon.setAlpha(lacking ? 0.38 : 1);
      const ready = s.slot === "ultimate" && !lacking && cd <= 0;
      if (s.ultHalo) {
        if (ready) {
          s.ultHalo.setAlpha(0.65 + pulseWave * 0.25).setRotation(s.ultHalo.rotation + dt * 2.2);
        } else {
          s.ultHalo.setAlpha(0);
        }
      }
      if (s.lastReady !== ready) {
        s.frame.setStrokeStyle(ready ? 3 : 2, ready ? 0xffffff : s.slot === "ultimate" ? 0x9ff8ff : skinCol, ready ? 0.98 : 0.72);
        s.lastReady = ready;
      }
    }
  }

  private setBoss(boss: Enemy | null) {
    this.bossBar?.root.destroy();
    this.bossBar = undefined;
    if (!boss) return;
    const y = GAME_HEIGHT - 44;
    const root = this.add.container(GAME_WIDTH / 2, y);
    const frame = this.add.graphics();
    const pts = [
      { x: -326, y: -18 },
      { x: 326, y: -18 },
      { x: 338, y: 0 },
      { x: 326, y: 18 },
      { x: -326, y: 18 },
      { x: -338, y: 0 },
    ];
    frame.fillStyle(0x030812, 0.9).fillPoints(pts, true);
    frame.lineStyle(2.2, 0xb06cff, 0.9).strokePoints(pts, true);
    const trail = this.add.rectangle(-310, -3, 620, 14, 0xffffff, 0.75).setOrigin(0, 0.5);
    const fill = this.add.rectangle(-310, -3, 620, 14, 0xb06cff).setOrigin(0, 0.5);
    const gloss = this.add.rectangle(-310, -8, 620, 4, 0xffffff, 0.2).setOrigin(0, 0.5);
    const midTick = this.add.rectangle(0, -3, 2, 16, 0x02070d, 0.85);
    const postureFill = this.add.rectangle(-310, 9, 620, 4.5, 0xffa500).setOrigin(0, 0.5);
    const nameLbl = text(this, 0, -32, `☠ ${boss.def.name.toUpperCase()}`, 18, "#f0dbff", "900").setOrigin(0.5);
    const statusTag = text(this, 312, -32, "", 14, "#ff4d6d", "900").setOrigin(1, 0.5);
    root.add([frame, trail, fill, gloss, midTick, postureFill, nameLbl, statusTag]);
    root.setAlpha(0).setY(y + 20);
    this.tweens.add({ targets: root, alpha: 1, y, duration: 360, ease: "Cubic.easeOut" });
    this.bossBar = { root, fill, trail, postureFill, statusTag, boss, t: 1, hpShown: 1, postureShown: 1 };
  }

  // ---------- announcements ----------

  banner(title: string, sub: string, color: number) {
    const root = this.add.container(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 60).setDepth(50);
    const band = this.add.rectangle(0, 0, GAME_WIDTH, 150, 0x02070d, 0.75);
    const line1 = this.add.rectangle(0, -75, GAME_WIDTH, 3, color);
    const line2 = this.add.rectangle(0, 75, GAME_WIDTH, 3, color);
    const t = text(this, 0, sub ? -18 : 0, title, 64, hex(color), "900").setOrigin(0.5);
    const s = text(this, 0, 42, sub, 24, "#eaf8ff", "700").setOrigin(0.5);
    root.add([band, line1, line2, t, s]);
    root.setScale(1, 0);
    this.tweens.add({ targets: root, scaleY: 1, duration: 180, ease: "Back.easeOut" });
    this.tweens.add({ targets: t, x: { from: -60, to: 0 }, duration: 400, ease: "Cubic.easeOut" });
    this.tweens.add({ targets: root, alpha: 0, delay: 1600, duration: 300, onComplete: () => root.destroy() });
  }

  toast(message: string) {
    this.activeToasts = this.activeToasts.filter((item) => item.active);
    while (this.activeToasts.length >= 2) {
      this.activeToasts.shift()?.destroy();
    }
    this.activeToasts.forEach((item, idx) => {
      const targetY = 100 + (this.activeToasts.length - idx) * 32;
      this.tweens.add({ targets: item, y: targetY, duration: 150, ease: "Cubic.easeOut" });
    });
    const t = text(this, GAME_WIDTH / 2, 118, message, 24, "#ffffff", "900").setOrigin(0.5).setAlpha(0).setDepth(40);
    this.activeToasts.push(t);
    this.tweens.add({ targets: t, alpha: 1, y: 100, duration: 200 });
    this.tweens.add({
      targets: t,
      alpha: 0,
      delay: 1400,
      duration: 300,
      onComplete: () => {
        this.activeToasts = this.activeToasts.filter((item) => item !== t);
        t.destroy();
      },
    });
  }

  private showSkillCallout(hero: Hero, slot: SkillSlot, skill: SkillDef) {
    const idx = hero.index;
    this.skillCallouts[idx]?.destroy();
    const skin = getHeroSkinDisplay(hero.def, hero.skinId);
    const col = skin.color;
    const fromLeft = idx === 0;
    const dir = fromLeft ? 1 : -1;
    const baseX = fromLeft ? 24 : GAME_WIDTH - 24;
    const baseY = 172;
    const w = 296;
    const h = 56;
    const cut = 12;

    const root = this.add.container(baseX - dir * 120, baseY).setDepth(52).setAlpha(0);
    this.skillCallouts[idx] = root;

    const plate = this.add.graphics();
    const x0 = fromLeft ? 0 : -w;
    const pts = [
      { x: x0 + cut, y: 0 },
      { x: x0 + w, y: 0 },
      { x: x0 + w, y: h - cut },
      { x: x0 + w - cut, y: h },
      { x: x0, y: h },
      { x: x0, y: cut },
    ];
    plate.fillStyle(0x030a16, 0.9).fillPoints(pts, true);
    plate.fillStyle(col, 0.18).fillRect(x0 + 4, 3, w - 8, 18);
    plate.lineStyle(2, col, 0.92).strokePoints(pts, true);
    plate.lineStyle(2.5, 0xffffff, 0.85).lineBetween(x0 + cut, 0, x0 + cut + 76, 0);
    root.add(plate);

    const iconX = fromLeft ? 32 : -32;
    const iconGlow = this.add
      .image(iconX, h / 2, "glow")
      .setTint(col)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.55)
      .setAlpha(0.75);
    const iconFrame = this.add.rectangle(iconX, h / 2, 46, 46, 0x02070d, 0.95).setStrokeStyle(1.8, 0xffffff, 0.8);
    const icon = addImg(this, iconX, h / 2, `${hero.def.id}_icon_${slot}`).setDisplaySize(44, 44);
    root.add([iconGlow, iconFrame, icon]);

    if (this.textures.exists("shock_wave")) {
      const pulse = this.add
        .image(iconX, h / 2, "shock_wave")
        .setTint(col)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(0.14);
      root.add(pulse);
      this.tweens.add({ targets: pulse, scale: 0.48, alpha: 0, duration: 260, ease: "Cubic.easeOut", onComplete: () => pulse.destroy() });
    }

    const tx = fromLeft ? 64 : -64;
    const align = fromLeft ? 0 : 1;
    const slotKey = slot === "skill1" ? (idx === 0 ? "K" : "2") : idx === 0 ? "L" : "3";
    const sub = text(this, tx, 13, `KỸ NĂNG ${slotKey} · ${hero.def.name.toUpperCase()}`, 10, "#9fe8ff", "900").setOrigin(align, 0.5);
    const title = this.add
      .text(tx, 35, skill.name.toUpperCase(), {
        fontFamily: FONT,
        fontSize: "19px",
        fontStyle: "900",
        color: "#ffffff",
        stroke: "#020812",
        strokeThickness: 4,
      })
      .setOrigin(align, 0.5);
    root.add([sub, title]);

    this.tweens.add({ targets: root, x: baseX, alpha: 1, duration: 135, ease: "Back.easeOut" });
    this.tweens.add({
      targets: root,
      x: baseX + dir * 24,
      alpha: 0,
      delay: 760,
      duration: 200,
      ease: "Cubic.easeIn",
      onComplete: () => {
        if (this.skillCallouts[idx] === root) this.skillCallouts[idx] = undefined;
        root.destroy();
      },
    });
  }

  private cutin(hero: Hero, skill: SkillDef) {
    const fromLeft = hero.index === 0;
    this.activeCutin?.destroy();
    const root = this.add.container(0, GAME_HEIGHT / 2).setDepth(65);
    this.activeCutin = root;
    const dir = fromLeft ? 1 : -1;
    const skin = getHeroSkinDisplay(hero.def, hero.skinId);
    const col = skin.color;
    const artKey = hasTex(this, skin.artKey) ? skin.artKey : `${hero.def.id}_art`;

    // Cinematic letterbox bars framing top and bottom of screen
    const topBar = this.add.rectangle(GAME_WIDTH / 2, -GAME_HEIGHT / 2 - 28, GAME_WIDTH, 56, 0x02070d, 0.9).setDepth(64);
    const botBar = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 28, GAME_WIDTH, 56, 0x02070d, 0.9).setDepth(64);
    root.add([topBar, botBar]);
    this.tweens.add({ targets: topBar, y: -GAME_HEIGHT / 2 + 24, duration: 150, ease: "Cubic.easeOut" });
    this.tweens.add({ targets: botBar, y: GAME_HEIGHT / 2 - 24, duration: 150, ease: "Cubic.easeOut" });

    // Dynamic slanted diagonal splash ribbon
    const ribbon = this.add.graphics();
    const skew = 48 * dir;
    ribbon.fillStyle(0x030914, 0.92);
    ribbon.fillPoints(
      [
        { x: -40, y: -118 - skew * 0.25 },
        { x: GAME_WIDTH + 40, y: -118 + skew * 0.25 },
        { x: GAME_WIDTH + 40, y: 118 + skew * 0.25 },
        { x: -40, y: 118 - skew * 0.25 },
      ],
      true,
    );
    ribbon.fillStyle(col, 0.24);
    ribbon.fillPoints(
      [
        { x: -40, y: -96 - skew * 0.25 },
        { x: GAME_WIDTH + 40, y: -96 + skew * 0.25 },
        { x: GAME_WIDTH + 40, y: 96 + skew * 0.25 },
        { x: -40, y: 96 - skew * 0.25 },
      ],
      true,
    );
    ribbon.lineStyle(4, col, 0.98);
    ribbon.lineBetween(-40, -118 - skew * 0.25, GAME_WIDTH + 40, -118 + skew * 0.25);
    ribbon.lineBetween(-40, 118 - skew * 0.25, GAME_WIDTH + 40, 118 + skew * 0.25);
    ribbon.lineStyle(2, 0xffffff, 0.9);
    ribbon.lineBetween(-40, -100 - skew * 0.25, GAME_WIDTH + 40, -100 + skew * 0.25);
    ribbon.lineBetween(-40, 100 - skew * 0.25, GAME_WIDTH + 40, 100 + skew * 0.25);
    root.add(ribbon);

    // High-speed kinetic energy streaks across the ribbon
    for (let i = 0; i < 14; i += 1) {
      const sy = -84 + (i / 13) * 168;
      const sx = fromLeft ? -180 - i * 55 : GAME_WIDTH + 180 + i * 55;
      const streak = this.add
        .image(sx, sy, "streak")
        .setTint(i % 3 === 0 ? 0xffffff : col)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(2.6 + (i % 3) * 0.7, 0.35 + (i % 2) * 0.24);
      root.add(streak);
      this.tweens.add({
        targets: streak,
        x: fromLeft ? GAME_WIDTH + 220 : -220,
        duration: 360 + (i % 4) * 55,
        delay: (i % 4) * 30,
        ease: "Cubic.easeOut",
      });
    }

    // Elemental crest sigil + unclipped HD hero splash (or Legendary Skin splash!) + chromatic echo
    const artX = fromLeft ? 235 : GAME_WIDTH - 235;
    const halo = this.add
      .image(artX, 0, "glow")
      .setTint(col)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(4.4, 3.0)
      .setAlpha(0.8);
    const runeKeyCutin = hasTex(this, "fx_arcane_rune") ? "fx_arcane_rune" : "magic_sigil";
    const sigil = hasTex(this, runeKeyCutin)
      ? addImg(this, artX, 0, runeKeyCutin)
          .setTint(col)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setScale(runeKeyCutin === "fx_arcane_rune" ? 0.98 : 0.72)
          .setAlpha(0.62)
      : undefined;
    if (sigil) this.tweens.add({ targets: sigil, rotation: dir * 1.8, duration: 900 });

    const ghost = addImg(this, artX - 26 * dir, 14, artKey)
      .setScale(0.68)
      .setFlipX(!fromLeft)
      .setTintFill(col)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.45);
    const art = addImg(this, artX, 14, artKey)
      .setScale(0.64)
      .setFlipX(!fromLeft);
    const visH = Math.min(art.height, Math.round(art.height * 0.84));
    art.setCrop(0, 0, art.width, visH);
    ghost.setCrop(0, 0, ghost.width, visH);

    // HD Painted Ultimate Medallion Emblem + Slammed Anime Typography
    const badgeX = fromLeft ? 452 : GAME_WIDTH - 452;
    const ultSigil = hasTex(this, runeKeyCutin)
      ? addImg(this, badgeX, 4, runeKeyCutin).setTint(skin.light).setBlendMode(Phaser.BlendModes.ADD).setScale(runeKeyCutin === "fx_arcane_rune" ? 0.44 : 0.32).setAlpha(0.85)
      : undefined;
    if (ultSigil) this.tweens.add({ targets: ultSigil, rotation: -dir * 2.4, duration: 900 });
    const ultBezel = this.add.rectangle(badgeX, 4, 84, 84, 0x030a16, 0.96).setStrokeStyle(3, col, 0.98);
    const ultIcon = addImg(this, badgeX, 4, `${hero.def.id}_icon_ultimate`).setDisplaySize(78, 78);

    const textX = fromLeft ? 514 : GAME_WIDTH - 514;
    const alignOrigin = fromLeft ? 0 : 1;
    const subLabel = skin.isSkin
      ? `★ ${skin.name.toUpperCase()} · ${hero.def.name.toUpperCase()}`
      : `⚡ TUYỆT KỸ · ${hero.def.name.toUpperCase()}`;
    const sub = text(this, textX + 2 * dir, -54, subLabel, 20, hex(skin.light), "900").setOrigin(alignOrigin, 0.5);
    const name = this.add
      .text(textX, 6, skill.name.toUpperCase(), {
        fontFamily: FONT,
        fontSize: "52px",
        fontStyle: "900",
        color: "#ffffff",
        stroke: "#030710",
        strokeThickness: 8,
      })
      .setOrigin(alignOrigin, 0.5)
      .setScale(1.42)
      .setAlpha(0.1);
    name.setShadow(0, 0, hex(col), 16, true, true);
    const roleTag = text(this, textX + 4 * dir, 60, skill.desc, 16, "#d6eefc", "700").setOrigin(alignOrigin, 0.5);

    root.add([halo, ...(sigil ? [sigil] : []), ghost, art, ...(ultSigil ? [ultSigil] : []), ultBezel, ultIcon, sub, name, roleTag]);
    root.setX(fromLeft ? -480 : 480);
    this.tweens.add({ targets: root, x: 0, duration: 120, ease: "Cubic.easeOut" });
    this.tweens.add({ targets: name, scale: 1, alpha: 1, delay: 45, duration: 160, ease: "Back.easeOut" });
    this.tweens.add({ targets: [ultBezel, ultIcon], scaleX: { from: 1.35, to: 1 }, scaleY: { from: 1.35, to: 1 }, delay: 35, duration: 180, ease: "Back.easeOut" });
    this.tweens.add({ targets: art, x: artX + 38 * dir, scale: 0.7, duration: 880, ease: "Quad.easeOut" });
    this.tweens.add({ targets: ghost, x: artX + 66 * dir, alpha: 0, duration: 540, ease: "Quad.easeOut" });
    this.tweens.add({ targets: topBar, y: -GAME_HEIGHT / 2 - 36, delay: 900, duration: 180 });
    this.tweens.add({ targets: botBar, y: GAME_HEIGHT / 2 + 36, delay: 900, duration: 180 });
    this.tweens.add({
      targets: root,
      alpha: 0,
      delay: 920,
      duration: 190,
      onComplete: () => {
        if (this.activeCutin === root) this.activeCutin = undefined;
        root.destroy();
      },
    });
  }

  // ---------- overlays ----------

  private dim() {
    return this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x02070d, 0.78).setInteractive();
  }

  private closeOverlay() {
    this.overlay?.group.destroy();
    this.overlay?.root.destroy();
    this.overlay = undefined;
  }

  private openPause() {
    if (this.overlay) return;
    this.scene.pause(this.targetScene);
    const root = this.add.container(0, 0).setDepth(100);
    root.add(this.dim());
    root.add(text(this, GAME_WIDTH / 2, 130, "TẠM DỪNG", 56, "#9ff8ff", "900").setOrigin(0.5));
    
    const resume = () => {
      this.closeOverlay();
      this.game_.resumeFromPause();
      this.scene.resume(this.targetScene);
    };

    // Left column: Actions
    const bx = 380;
    const mute = new Button(this, bx, 440, 320, 52, "", () => {
      sfx.toggleMute();
      mute.setCaption(`Âm thanh: ${sfx.isMuted() ? "TẮT" : "BẬT"}`);
    });
    mute.setCaption(`Âm thanh: ${sfx.isMuted() ? "TẮT" : "BẬT"}`);
    const voiceBtn = new Button(this, bx, 500, 320, 52, "", () => {
      voice.toggleEnabled();
      voiceBtn.setCaption(`Giọng nói: ${voice.isEnabled() ? "BẬT" : "TẮT"}`);
    });
    voiceBtn.setCaption(`Giọng nói: ${voice.isEnabled() ? "BẬT" : "TẮT"}`);
    const buttons = [
      new Button(this, bx, 260, 320, 52, "Tiếp tục", resume),
      new Button(this, bx, 320, 320, 52, "Chơi lại", () => this.restart()),
      new Button(this, bx, 380, 320, 52, "Về menu", () => this.toMenu()),
      mute,
      voiceBtn,
    ];
    root.add(buttons);

    // Right column: Armor Cores & Active Synergies
    const sx = 840;
    const sy = 220;
    const bgPlate = this.add.rectangle(sx, sy + 130, 480, 340, 0x061524, 0.88).setStrokeStyle(2, 0x244868);
    root.add(bgPlate);
    root.add(text(this, sx, sy - 15, "LÕI GIÁP & CỘNG HƯỞNG", 22, "#ffe45c", "900").setOrigin(0.5));

    const hero = this.game_.heroes[0];
    if (hero) {
      const cores = hero.equippedCores || [];
      if (cores.length === 0) {
        root.add(text(this, sx, sy + 60, "Chưa trang bị Lõi Giáp nào.\n(Hoàn thành màn chơi để nhận Lõi Chiến Thuật)", 16, "#7f95a8", "700").setOrigin(0.5));
      } else {
        const coreNames = cores.map((c) => `[${c.rarity.toUpperCase()}] ${c.name} (${c.tags.join(",")})`).join("\n");
        root.add(this.add.text(sx - 220, sy + 20, "Lõi đang lắp:\n" + coreNames, {
          fontFamily: FONT,
          fontSize: "14px",
          color: "#9ff8ff",
          lineSpacing: 4,
        }));

        const synergies = getActiveSynergies(cores);
        const synText = synergies.length > 0
          ? synergies.map((s) => `✦ ${s.tag} (${s.count}): ${s.description}`).join("\n\n")
          : "Chưa đủ lõi cùng hệ để kích hoạt Cộng Hưởng (cần ít nhất 2 lõi cùng tag)";

        root.add(this.add.text(sx - 220, sy + 140, "Cộng hưởng kích hoạt:\n" + synText, {
          fontFamily: FONT,
          fontSize: "14px",
          color: synergies.length > 0 ? "#7dffb0" : "#7f95a8",
          wordWrap: { width: 440 },
          lineSpacing: 4,
        }));
      }
    }

    root.add(text(this, GAME_WIDTH / 2, 640, "Nhấn P hoặc Esc để tiếp tục", 16, "#7f95a8", "700").setOrigin(0.5));
    const group = new ButtonGroup(this, buttons);
    group.reset();
    this.overlay = { root, group };
    this.pauseKeys.forEach((k) => k.reset());
    const onKey = () => {
      if (this.overlay?.root === root) resume();
    };
    this.pauseKeys.forEach((k) => k.once("down", onKey));
    root.once("destroy", () => this.pauseKeys.forEach((k) => k.off("down", onKey)));
  }

  private openCoreUpgrade(choices: ArmorCore[]) {
    this.scene.pause(this.targetScene);
    const root = this.add.container(0, 0).setDepth(100);
    root.add(this.dim());
    root.add(text(this, GAME_WIDTH / 2, 110, "CHỌN LÕI GIÁP CHIẾN THUẬT", 46, "#ffe45c", "900").setOrigin(0.5));
    root.add(text(this, GAME_WIDTH / 2, 160, "Ghép các lõi cùng Hệ để kích hoạt Cộng Hưởng (Synergy) cực mạnh!", 18, "#9fb8cc", "700").setOrigin(0.5));

    const hero = this.game_.heroes[0];
    const currentCores = hero ? (hero.equippedCores || []) : [];

    const buttons = choices.map((c, i) => {
      const x = GAME_WIDTH / 2 + (i - 1) * 350;
      const rColor = RARITY_COLORS[c.rarity];
      const card = new Button(this, x, 390, 320, 360, "", () => {
        this.closeOverlay();
        this.scene.resume(this.targetScene);
        this.game_.chooseArmorCore(c);
      }, rColor.main, true);

      // Check current synergy progress for this core's tags
      const tagHints = c.tags.map((tag) => {
        const matchingCount = currentCores.filter((ec) => ec.tags.includes(tag)).length;
        const nextCount = matchingCount + 1;
        if (nextCount >= 4) return `⚡ ${tag}: ĐẠT CẤP MAX (4)`;
        if (nextCount >= 2) return `⚡ ${tag}: KÍCH HOẠT (${nextCount}/4)`;
        return `${tag}: (1/2 để kích hoạt)`;
      }).join("\n");

      card.add([
        text(this, 0, -140, `[ ${c.rarity.toUpperCase()} ]`, 14, hex(rColor.main), "900").setOrigin(0.5),
        text(this, 0, -100, c.name, 22, "#ffffff", "900").setOrigin(0.5),
        text(this, 0, -65, `Hệ: ${c.tags.join(" • ")}`, 15, "#7dffb0", "800").setOrigin(0.5),
        this.add.text(0, 10, c.desc, {
          fontFamily: FONT,
          fontSize: "16px",
          color: "#e0eaf4",
          align: "center",
          wordWrap: { width: 280 },
          lineSpacing: 4,
        }).setOrigin(0.5),
        this.add.text(0, 115, tagHints, {
          fontFamily: FONT,
          fontSize: "13px",
          color: hex(rColor.main),
          align: "center",
          wordWrap: { width: 280 },
          lineSpacing: 2,
        }).setOrigin(0.5),
      ]);
      return card;
    });

    root.add(buttons);
    root.add(text(this, GAME_WIDTH / 2, 640, "A/D chọn · J/Enter xác nhận", 16, "#7f95a8", "700").setOrigin(0.5));
    const group = new ButtonGroup(this, buttons, true);
    group.reset();
    this.overlay = { root, group };
  }

  private openUpgrade(choices: Upgrade[]) {
    this.scene.pause(this.targetScene);
    const root = this.add.container(0, 0).setDepth(100);
    root.add(this.dim());
    root.add(text(this, GAME_WIDTH / 2, 120, "CHỌN NÂNG CẤP GIÁP", 48, "#ffe45c", "900").setOrigin(0.5));
    root.add(text(this, GAME_WIDTH / 2, 170, "Áp dụng cho toàn đội trước khi vào màn tiếp theo", 18, "#9fb8cc", "700").setOrigin(0.5));
    const buttons = choices.map((u, i) => {
      const x = GAME_WIDTH / 2 + (i - 1) * 330;
      const card = new Button(this, x, 390, 300, 320, "", () => {
        this.closeOverlay();
        this.scene.resume(this.targetScene);
        this.game_.chooseUpgrade(u);
      }, 0xffe45c, true);
      card.add([
        addImg(this, 0, -70, u.icon).setScale(1.3),
        text(this, 0, 30, u.name, 26, "#ffffff", "900").setOrigin(0.5),
        this.add.text(0, 90, u.desc, { fontFamily: FONT, fontSize: "18px", color: "#c8dcea", align: "center", wordWrap: { width: 250 } }).setOrigin(0.5),
      ]);
      return card;
    });
    root.add(buttons);
    root.add(text(this, GAME_WIDTH / 2, 600, "A/D chọn · J/Enter xác nhận", 16, "#7f95a8", "700").setOrigin(0.5));
    const group = new ButtonGroup(this, buttons, true);
    group.reset();
    this.overlay = { root, group };
  }

  private openResult(r: ResultData) {
    this.closeOverlay();
    if (r.mode !== "pk") saveBest(r.score);
    const best = loadBest();
    const root = this.add.container(0, 0).setDepth(100);
    root.add(this.dim().setAlpha(0.85));
    const color = r.win ? "#ffe45c" : "#ff5a6a";
    root.add(text(this, GAME_WIDTH / 2, 170, r.title, 76, color, "900").setOrigin(0.5));
    root.add(text(this, GAME_WIDTH / 2, 240, r.detail, 22, "#c8dcea", "700").setOrigin(0.5));
    if (r.mode !== "pk") {
      root.add(text(this, GAME_WIDTH / 2, 310, `ĐIỂM  ${r.score}`, 40, "#ffffff", "900").setOrigin(0.5));
      root.add(text(this, GAME_WIDTH / 2, 356, r.score >= best && r.score > 0 ? "KỶ LỤC MỚI!" : `Kỷ lục: ${best}`, 20, "#9fe8ff", "800").setOrigin(0.5));
      const lines = this.game_.heroes.map((h) => `P${h.index + 1} ${h.def.name}: ${h.kills} hạ gục`).join("     ");
      root.add(text(this, GAME_WIDTH / 2, 396, lines, 18, "#9fb8cc", "700").setOrigin(0.5));
    }
    const buttons = [
      new Button(this, GAME_WIDTH / 2 - 180, 500, 320, 60, "Chơi lại", () => this.restart()),
      new Button(this, GAME_WIDTH / 2 + 180, 500, 320, 60, "Về menu", () => this.toMenu()),
    ];
    root.add(buttons);
    root.setAlpha(0);
    this.tweens.add({ targets: root, alpha: 1, duration: 400 });
    const group = new ButtonGroup(this, buttons, true);
    group.reset();
    this.overlay = { root, group };
  }

  private switchScene(next: string, data?: object) {
    if (this.switchingScene) return;
    this.switchingScene = true;
    const target = this.targetScene;
    this.cameras.main.fadeOut(150, 2, 7, 13);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.closeOverlay();
      this.scene.stop(target);
      setSceneFlag(next === "menu" ? "menu" : "game");
      this.scene.start(next, data);
    });
  }

  private restart() {
    this.switchScene(this.targetScene, {
      mode: this.game_.mode,
      heroes: this.game_.heroIds,
      botDifficulty: this.game_.botDifficulty,
      handicaps: this.game_.handicaps,
    });
  }

  private toMenu() {
    this.switchScene("menu");
  }
}
