import Phaser from "phaser";
import { FONT, GAME_HEIGHT, GAME_WIDTH, hex, loadBest, saveBest, type SkillSlot } from "../config/constants";
import type { Upgrade } from "../config/content";
import { STAGES } from "../config/content";
import { RIFT_ACCENT, RIFT_WAVES, type RiftContract } from "../config/rift";
import { MEDALS, operationClock } from "../config/operations";
import { OPERATION_PHASE_GATES } from "../config/operationBosses";
import { EXPEDITION_COLOR, EXPEDITION_LENGTH } from "../config/expedition";
import { FORGE_ACCENT, FORGE_COOL, FORGE_WAVES } from "../config/forge";
import { ECHO_ACCENT, ECHO_DIFFICULTIES, ECHO_WAVES } from "../config/echo";
import { getHeroSkinDisplay, type SkillDef } from "../config/heroes";
import type { Enemy } from "../entities/Enemy";
import { CAMPAIGN_BOSS_DIFFICULTIES, CAMPAIGN_PHASE_GATES } from "../config/campaignBosses";
import { CIRCUIT_CAPACITY, CIRCUIT_COLOR, CIRCUIT_EXIT_HITS } from "../systems/CampaignCircuit";
import { CampaignBoss } from "../entities/CampaignBoss";
import { OperationBoss } from "../entities/OperationBoss";
import type { Hero } from "../entities/Hero";
import { addImg, hasTex, heroArtKey, textureDataUrl } from "../systems/assets";
import type { AerialFinisher } from "../systems/aerialFinishers";
import { cancelTouchSkillAim, isMobileUi, setSceneFlag, setTouchOverlayHidden, setTouchSkillArt, syncTouchHud } from "../systems/controls";
import { expDecay } from "../systems/motionSynth";
import { getEchoRecord, getOperationRecord, loadProgress, recordBestScore } from "../systems/progress";
import { RESONANCE_COLORS, RESONANCE_PAIRS, RESONANCE_READY, RESONANCE_WINDOW } from "../systems/Resonance";
import { sfx } from "../systems/sfx";
import { loadSettings, saveSettings } from "../systems/settings";
import { voice } from "../systems/voice";
import { type ArmorCore, type CoreDraftOptions, CORE_FAMILIES, CORE_RANK_LABEL, getActiveSynergies } from "../systems/armorCores";
import type { GameScene, ResultData } from "./GameScene";
import { Button, ButtonGroup, text } from "../ui/widgets";
import { skinCrestKey } from "../ui/skinCrests";
import { buildCoreDraftCards } from "../ui/coreDraft";
import { buildExpeditionRoute } from "../ui/expeditionRoute";
import { EchoHud } from "../ui/EchoHud";
import { TouchAimPreview } from "../ui/TouchAimPreview";

const SLOTS: SkillSlot[] = ["basic", "skill1", "skill2", "ultimate"];
const SLOT_KEYS: Record<0 | 1, string[]> = { 0: ["J", "K", "L", "U"], 1: ["1", "2", "3", "4"] };

type Panel = {
  hero: Hero;
  root: Phaser.GameObjects.Container;
  hp: Phaser.GameObjects.Rectangle;
  hpTrail: Phaser.GameObjects.Rectangle;
  hpText: Phaser.GameObjects.Text;
  energy: Phaser.GameObjects.Rectangle;
  energyText: Phaser.GameObjects.Text;
  playerTag: Phaser.GameObjects.Text;
  setTag?: Phaser.GameObjects.Text;
  setMeter?: { track: Phaser.GameObjects.Rectangle; fill: Phaser.GameObjects.Rectangle; label: Phaser.GameObjects.Text };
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

const BAR_W = 224;
const INK = 0x090f19;
const EDGE = 0x354552;
const MINT = 0x7af3f1;
const AMBER = 0xffc276;

function plate(
  graphics: Phaser.GameObjects.Graphics,
  x: number, y: number, width: number, height: number,
  accent = MINT,
) {
  const cut = 12;
  const pts = [
    { x, y }, { x: x + width - cut, y }, { x: x + width, y: y + cut },
    { x: x + width, y: y + height }, { x: x + cut, y: y + height }, { x, y: y + height - cut },
  ];
  graphics.fillStyle(INK, 0.92).fillPoints(pts, true);
  graphics.lineStyle(1, EDGE, 0.9).strokePoints(pts, true);
  graphics.lineStyle(2, accent, 0.75).lineBetween(x, y, x + 32, y);
  return graphics;
}

function mobilePlate(graphics: Phaser.GameObjects.Graphics, x: number, y: number, width: number, height: number, accent: number) {
  graphics.fillStyle(0x091525, 0.88).fillRoundedRect(x, y, width, height, 13);
  graphics.lineStyle(1, accent, 0.55).strokeRoundedRect(x, y, width, height, 13);
  graphics.lineStyle(2, accent, 0.86).lineBetween(x + 14, y + 1, x + 49, y + 1);
  return graphics;
}

export class UIScene extends Phaser.Scene {
  private targetScene = "game";
  private game_!: GameScene;
  private panels: Panel[] = [];
  private scoreText!: Phaser.GameObjects.Text;
  private aimPreview?: TouchAimPreview;
  private scoreShown = 0;
  private stageText!: Phaser.GameObjects.Text;
  private flowHud?: { root: Phaser.GameObjects.Container; label: Phaser.GameObjects.Text; seals: Phaser.GameObjects.Rectangle[] };
  private objectiveHud?: { root: Phaser.GameObjects.Container; label: Phaser.GameObjects.Text; bar: Phaser.GameObjects.Rectangle };
  private circuitHud?: {
    root: Phaser.GameObjects.Container;
    summary: Phaser.GameObjects.Text;
    instruction: Phaser.GameObjects.Text;
    pips: Phaser.GameObjects.Rectangle[];
  };
  private echoHud?: EchoHud;
  private riftHUD?: {
    pips: Phaser.GameObjects.Rectangle[];
    space: Phaser.GameObjects.Text;
    meter: Phaser.GameObjects.Rectangle;
    wave: number;
  };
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
  private comboShown = 0;
  private bossBar?: {
    root: Phaser.GameObjects.Container;
    fill: Phaser.GameObjects.Rectangle;
    trail: Phaser.GameObjects.Rectangle;
    postureFill?: Phaser.GameObjects.Rectangle;
    chargeMidpoint?: Phaser.GameObjects.Rectangle;
    statusTag?: Phaser.GameObjects.Text;
    cueTag?: Phaser.GameObjects.Text;
    boss: Enemy;
    width: number;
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
  private wideHudInset = 0;
  private hudSafeLeft = 0;
  private hudSafeRight = 0;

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
    this.activeCutin = undefined;
    this.skillCallouts = {};
    this.scoreShown = this.game_.score || 0;
    this.lastStyleRank = "D";
    this.overlay = undefined;
    this.bossBar = undefined;
    this.riftHUD = undefined;
    this.flowHud = undefined;
    this.objectiveHud = undefined;
    this.circuitHud = undefined;
    this.echoHud = undefined;
    this.comboShown = 0;
    this.comboBarShown = 1;
    this.styleBarShown = 0;
    this.coopIndicators = [];
    const resizeHud = () => {
      const width = this.scale.gameSize.width;
      const aspect = this.game_.viewportAspect;
      this.wideHudInset = (width * aspect - GAME_WIDTH) / 2;
      this.cameras.main.setZoom(1 / aspect, 1).setScroll((GAME_WIDTH - width) / 2, 0);
      if (isMobileUi()) {
        const style = getComputedStyle(document.body);
        const scale = GAME_HEIGHT / Math.max(1, this.scale.canvasBounds.height);
        this.hudSafeLeft = (parseFloat(style.getPropertyValue("--safe-left")) || 0) * scale;
        this.hudSafeRight = (parseFloat(style.getPropertyValue("--safe-right")) || 0) * scale;
      }
    };
    resizeHud();
    this.scale.on(Phaser.Scale.Events.RESIZE, resizeHud);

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
    this.refreshTouchArt();
    this.aimPreview = isMobileUi() ? new TouchAimPreview(this.game_) : undefined;

    if (this.game_.mode !== "training") {
      const rift = this.game_.mode === "rift";
      const echo = this.game_.mode === "echo";
      const op = this.game_.operation;
      const accent = op?.difficulty === "nightmare" ? op.rules.color
        : op?.definition.color ?? (rift ? RIFT_ACCENT : echo ? ECHO_ACCENT : this.game_.expedition ? EXPEDITION_COLOR : MINT);
      const width = isMobileUi() ? 306 : 388;
      const scorePlate = isMobileUi() ? mobilePlate : plate;
      scorePlate(this.add.graphics(), (GAME_WIDTH - width) / 2, 16, width, rift ? 72 : 59, accent);
      if (rift) this.buildRiftHUD();
      if (echo) this.echoHud = new EchoHud(this);
    }

    this.scoreText = text(this, GAME_WIDTH / 2, 19, "", 27, "#f2fbff", "900").setOrigin(0.5, 0);
    this.stageText = text(this, GAME_WIDTH / 2, 52, "", 12, "#afc0cb", "800").setOrigin(0.5, 0);
    if (this.game_.combatSys.flow.enabled) this.buildCombatTacticsHud();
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
    this.goArrow = this.add.container(GAME_WIDTH - 190, GAME_HEIGHT / 2 + 15).setVisible(false);
    this.goArrow.add([
      plate(this.add.graphics(), 0, -20, 145, 40, MINT),
      text(this, 14, 0, "TIẾN LÊN", 15, "#d3fffa", "800").setOrigin(0, 0.5),
      this.add.triangle(119, 0, 0, 0, 0, 12, 8, 6, MINT).setOrigin(0.5),
    ]);
    this.tweens.add({ targets: this.goArrow, x: GAME_WIDTH - 178, yoyo: true, repeat: -1, duration: 550, ease: "Sine.easeInOut" });

    const ev = this.game_.events;
    const handlers: [string, (...args: never[]) => void][] = [
      ["banner", (t: string, s: string, c: number) => this.banner(t, s, c)],
      ["toast", (t: string) => this.toast(t)],
      ["go", (on: boolean) => this.goArrow.setVisible(on)],
      ["boss", (b: Enemy | null) => this.setBoss(b)],
      ["cutin", (h: Hero, s: SkillDef, linked?: boolean, finisher?: AerialFinisher) => this.cutin(h, s, linked, finisher)],
      ["skillCast", (h: Hero, slot: SkillSlot, s: SkillDef) => this.showSkillCallout(h, slot, s)],
      ["pause", () => this.openPause()],
      ["upgrade", (c: Upgrade[]) => this.openUpgrade(c)],
      ["coreUpgrade", (draft: CoreDraftOptions) => this.openCoreUpgrade(draft)],
      ["expeditionRoute", () => this.openExpeditionRoute()],
      ["riftContract", (c: readonly RiftContract[]) => this.openRiftContract(c)],
      ["skinChanged", () => this.rebuildPanels()],
      ["result", (r: ResultData) => this.openResult(r)],
    ];
    handlers.forEach(([name, fn]) => ev.on(name, fn, this));
    this.events.once("shutdown", () => {
      this.aimPreview?.destroy();
      this.aimPreview = undefined;
      this.scale.off(Phaser.Scale.Events.RESIZE, resizeHud);
      handlers.forEach(([name, fn]) => ev.off(name, fn, this));
      setTouchOverlayHidden(false);
    });

    const K = Phaser.Input.Keyboard.KeyCodes;
    this.pauseKeys = [K.P, K.ESC].map((k) => this.input.keyboard!.addKey(k));

    const isMobileTouch = isMobileUi();
    if (this.game_.mode !== "training" && !isMobileTouch) {
      const pauseX = this.game_.heroes.length > 1 ? 418 : GAME_WIDTH - 96;
      const pauseBtn = this.add.container(pauseX, 34);
      const pBg = this.add.rectangle(0, 0, 36, 36, INK, 0.92).setStrokeStyle(1, EDGE);
      pauseBtn.add([pBg, this.add.rectangle(-3, 0, 2, 12, MINT), this.add.rectangle(3, 0, 2, 12, MINT)]);
      pauseBtn.setSize(36, 36).setInteractive({ useHandCursor: true }).on("pointerdown", () => this.openPause());
    }
  }

  // ---------- HUD ----------

  private rebuildPanels() {
    cancelTouchSkillAim();
    for (const p of this.panels) p.root.destroy();
    this.panels = this.game_.heroes.map((h, i) => this.buildPanel(h, i));
    this.refreshTouchArt();
  }

  private refreshTouchArt() {
    const hero = this.game_.heroes[0];
    if (!isMobileUi() || !hero) return;
    const skin = getHeroSkinDisplay(hero.def, hero.skinId);
    const crest = skinCrestKey(skin.skinId);
    for (const slot of SLOTS) {
      const signature = slot === "ultimate" && hasTex(this, crest) ? skin.signature : undefined;
      const key = signature ? crest : `${hero.def.id}_icon_${slot}`;
      const label = signature ? signature.name : slot === "basic" ? "Đánh thường" : hero.skill(slot).name;
      setTouchSkillArt(slot, textureDataUrl(this, key), label);
    }
  }

  private buildPanel(hero: Hero, index: number): Panel {
    const mobile = isMobileUi();
    const right = index === 1;
    const x = right ? GAME_WIDTH - 76 : 24;
    const dir = right ? -1 : 1;
    const skin = getHeroSkinDisplay(hero.def, hero.skinId);
    const color = skin.color;
    const root = this.add.container(0, 0);

    const px0 = right ? x - 334 : x;
    const frame = this.add.graphics();
    root.add(mobile ? mobilePlate(frame, px0, 16, 334, 96, color) : plate(frame, px0, 16, 334, 132, color));
    const px = x + dir * 47;
    const runeKey = hasTex(this, "fx_arcane_rune") ? "fx_arcane_rune" : "magic_sigil";
    const portraitSigil = hasTex(this, runeKey)
      ? addImg(this, px, 62, runeKey).setTint(color).setBlendMode(Phaser.BlendModes.ADD).setScale(runeKey === "fx_arcane_rune" ? 0.25 : 0.19).setAlpha(0.25)
      : undefined;
    const ring = this.add.circle(px, 62, 31, mobile ? 0x172a44 : 0x101e2b).setStrokeStyle(mobile ? 1.5 : 1, color);
    const portraitKey = hasTex(this, skin.artKey) ? skin.artKey : heroArtKey(hero.def.id, "default");
    const portrait = addImg(this, px, 62, portraitKey).setFlipX(right);
    portrait.setScale(Math.min(65 / portrait.width, 65 / portrait.height));
    const playerTag = text(this, px, mobile ? 98 : 106, `P${index + 1}`, 12, hex(color), "800").setOrigin(0.5);
    root.add([ring, ...(portraitSigil ? [portraitSigil] : []), portrait, playerTag]);

    const bx = right ? px0 + 14 : x + 96;
    const titleStr = (skin.isSkin ? skin.name : hero.def.name).toUpperCase();
    const alignX = right ? bx + BAR_W : bx;
    const title = text(this, alignX, 25, titleStr, mobile ? 19 : 15, "#eaf5f7", "900").setOrigin(right ? 1 : 0, 0);
    title.setScale(Math.min(1, BAR_W / title.width));
    root.add(title);
    const hpH = mobile ? 10 : 6;
    const enH = mobile ? 5 : 3;
    root.add(this.add.rectangle(bx, 49, BAR_W, hpH, 0x273440).setOrigin(0, 0));
    const hpTrail = this.add.rectangle(bx, 49, BAR_W, hpH, 0xff6a73).setOrigin(0, 0);
    const hp = this.add.rectangle(bx, 49, BAR_W, hpH, MINT).setOrigin(0, 0);
    const hpText = text(this, bx, mobile ? 61 : 59, "", mobile ? 17 : 11, "#e0ebf1", "800").setOrigin(0, 0);
    root.add([hpTrail, hp, hpText]);
    root.add(this.add.rectangle(bx, mobile ? 82 : 77, BAR_W, enH, 0x273440).setOrigin(0, 0));
    const energy = this.add.rectangle(bx, mobile ? 82 : 77, BAR_W, enH, color).setOrigin(0, 0);
    const energyText = text(this, bx + BAR_W, mobile ? 61 : 59, "", mobile ? 17 : 11, "#a8c6d8", "800").setOrigin(1, 0);
    root.add([energy, energyText]);

    const coinText = this.game_.mode === "training" || this.game_.mode === "pk"
      ? undefined
      : text(this, px + 7, mobile ? 99 : 126, "0", 11, "#ffc276", "800").setOrigin(0, 0.5);
    if (coinText && !mobile) root.add([addImg(this, px - 8, 126, "item_coin").setDisplaySize(13, 13), coinText]);
    else if (coinText && mobile) {
      coinText.setPosition(bx + 15, 99);
      root.add([addImg(this, bx + 5, 99, "item_coin").setDisplaySize(13, 13), coinText]);
    }

    const slots: Panel["slots"] = [];
    if (!mobile) {
      const runeKeySlot = hasTex(this, "fx_arcane_rune") ? "fx_arcane_rune" : "magic_sigil";
      SLOTS.forEach((slot, i) => {
        const sx = bx + 23 + i * 58;
        const sy = 111;
        const isUlt = slot === "ultimate";
        const ultHalo =
          isUlt && hasTex(this, runeKeySlot)
            ? addImg(this, sx, sy, runeKeySlot)
                .setTint(color)
                .setBlendMode(Phaser.BlendModes.ADD)
                .setScale(runeKeySlot === "fx_arcane_rune" ? 0.24 : 0.17)
                .setAlpha(0)
            : undefined;
        const frame = this.add.rectangle(sx, sy, 45, 45, 0x101d2a, 0.94).setStrokeStyle(1, isUlt ? MINT : EDGE, 0.82);
        const crest = skinCrestKey(skin.skinId);
        const iconKey = isUlt && skin.signature && hasTex(this, crest) ? crest : `${hero.def.id}_icon_${slot}`;
        const icon = addImg(this, sx, sy, iconKey).setDisplaySize(39, 39);
        const baseScaleX = icon.scaleX;
        const baseScaleY = icon.scaleY;
        const cdMask = this.add.rectangle(sx, sy + 21.5, 43, 0, 0x02060e, 0.76).setOrigin(0.5, 1);
        const cdLine = this.add.rectangle(sx, sy + 21.5, 43, 2, color, 0.92).setOrigin(0.5, 0.5).setVisible(false);
        const cd = text(this, sx, sy, "", 15, "#ffffff", "900").setOrigin(0.5);
        const keyBg = this.add.rectangle(sx + 17, sy + 18, 16, 14, INK, 0.97).setStrokeStyle(1, EDGE);
        const keyLabel = text(this, sx + 17, sy + 18, SLOT_KEYS[index as 0 | 1][i], 10, "#e6f7ff", "800").setOrigin(0.5);
        if (ultHalo) root.add(ultHalo);
        root.add([frame, icon, cdMask, cdLine, cd, keyBg, keyLabel]);
        slots.push({ icon, baseScaleX, baseScaleY, sx, sy, cdMask, cdLine, cd, frame, ultHalo, slot });
      });
    }

    const initHpRatio = Math.max(0, hero.hp / hero.maxHp);
    const setTag = hero.equipmentEffects.status ? text(this, bx + BAR_W, mobile ? 100 : 158,
      hero.equipmentEffects.status, mobile ? 13 : 14, hex(hero.equipmentEffects.color), "900").setOrigin(1, 0.5) : undefined;
    if (setTag) root.add(setTag);
    let setMeter: Panel["setMeter"];
    if (hero.equipmentEffects.bossUltimate) {
      const y = mobile ? 126 : 185;
      const track = this.add.rectangle(bx, y, BAR_W, 4, 0x334357).setOrigin(0, 0).setVisible(false);
      const fill = this.add.rectangle(bx, y, 0, 4, hero.equipmentEffects.color).setOrigin(0, 0).setVisible(false);
      const label = text(this, bx + BAR_W, y - 4, "", mobile ? 12 : 13, "#dcecff", "900").setOrigin(1, 1).setVisible(false);
      root.add([track, fill, label]);
      setMeter = { track, fill, label };
    }
    return {
      hero,
      setTag,
      setMeter,
      root,
      hp,
      hpTrail,
      hpText,
      energy,
      energyText,
      playerTag,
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

  private buildRiftHUD() {
    const total = RIFT_WAVES.length;
    const pips = Array.from({ length: total }, (_, i) =>
      this.add.rectangle(580 + i * 30, 76, 25, 3, 0x3a2e50),
    );
    const root = this.add.container(24, 157);
    root.add(plate(this.add.graphics(), 0, 0, 200, 42, RIFT_ACCENT));
    const space = text(this, 12, 6, "", 11, "#e8c5ff", "800");
    const meter = this.add.rectangle(12, 30, 176, 3, RIFT_ACCENT).setOrigin(0, 0.5);
    root.add([space, this.add.rectangle(12, 30, 176, 3, 0x3a2e50).setOrigin(0, 0.5), meter]);
    this.riftHUD = { pips, space, meter, wave: -1 };
  }

  private buildCombatTacticsHud() {
    const echo = this.game_.mode === "echo";
    const mobile = isMobileUi();
    const flow = this.add.container(echo ? 24 : GAME_WIDTH / 2 - 254, echo ? 167 : mobile ? 548 : 583);
    const flowText = text(this, 254, 14, "", 12, "#c6d7e3", "800").setOrigin(0.5);
    const flowPlate = mobile ? mobilePlate : plate;
    flow.add([flowPlate(this.add.graphics(), 0, 0, 508, 35, 0x92d4ff), flowText]);
    const seals = RESONANCE_PAIRS.map((kind, i) => {
      const x = 100 + i * 104;
      const base = this.add.rectangle(x, 27, 100, 3, 0x263847).setOrigin(0, 0.5);
      const fill = this.add.rectangle(x, 27, 0, 3, RESONANCE_COLORS[kind]).setOrigin(0, 0.5);
      flow.add([base, fill]);
      return fill;
    });
    this.flowHud = { root: flow, label: flowText, seals };
    const campaign = (this.game_.mode === "solo" || this.game_.mode === "coop") && !this.game_.campaignBossTrial;
    if (campaign) this.buildCircuitHud();
    if (this.game_.mode !== "forge") return;
    const root = this.add.container(443, 87).setVisible(false);
    const label = text(this, 197, 13, "", 12, "#eafff8", "900").setOrigin(0.5);
    const track = this.add.rectangle(12, 29, 370, 3, 0x294150, 0.88).setOrigin(0, 0.5);
    const bar = this.add.rectangle(12, 29, 0, 3, MINT, 0.96).setOrigin(0, 0.5);
    root.add([plate(this.add.graphics(), 0, 0, 394, 37, MINT), label, track, bar]);
    this.objectiveHud = { root, label, bar };
  }

  private buildCircuitHud() {
    const root = this.add.container(GAME_WIDTH / 2 - 228, 85).setVisible(false);
    root.add(plate(this.add.graphics(), 0, 0, 456, 65, CIRCUIT_COLOR));
    const summary = text(this, 228, 12, "", 15, "#eafff8", "900").setOrigin(0.5);
    const instruction = text(this, 228, 51, "", 13, "#eafff8", "900").setOrigin(0.5);
    const pips = Array.from({ length: CIRCUIT_CAPACITY }, (_, i) =>
      this.add.rectangle(152 + i * 76, 30, 66, 5, 0x2b425a).setOrigin(0.5));
    root.add([summary, instruction, ...pips]);
    this.circuitHud = { root, summary, instruction, pips };
  }

  private updateCombatTacticsHud(game: GameScene, hero: Hero) {
    const flow = this.flowHud;
    if (flow) {
      const live = game.phase === "fight" && !this.overlay;
      flow.root.setVisible(live);
      if (live) {
        const report = game.combatSys.flow.labelFor(hero);
        const charge = game.resonance.get(hero);
        const ready = charge?.ready ?? 0;
        const guide = isMobileUi() ? "ĐÁNH + 1  PHÁ MẠCH    ·    ĐÁNH + 2  HỒI MẠCH    ·    1 + 2  DỘI XUNG"
          : "J + K  PHÁ MẠCH     ·     J + L  HỒI MẠCH     ·     K + L  DỘI XUNG";
        const readyLabel = isMobileUi() ? "CỘNG HƯỞNG · LƯỚT BÙNG XUNG / TUYỆT KỸ +22%" : "CỘNG HƯỞNG · F BÙNG XUNG / U TUYỆT KỸ +22%";
        const air = hero.aerialReadout;
        const route = air.ready ? air.route.map((key) => isMobileUi() ? { J: "ĐÁNH", K: "1", L: "2" }[key] : key).join(" → ") : "";
        const finish = hero.canUse("ultimate") ? isMobileUi() ? "NỐI TUYỆT KỸ" : "NỐI U" : "3 ĐÒN TRÚNG";
        const counter = air.campaignCounter;
        const canBreak = counter?.ready && hero.canUse("ultimate");
        const airLabel = counter ? `${canBreak ? "BẺ MẠCH · " : ""}${counter.text}${counter.ready && !canBreak ? " · THIẾU NL" : ""}`
          : air.ready ? [route, air.finisher?.name.toUpperCase(), finish].filter(Boolean).join(" · ")
            : air.title && air.step ? `${air.title.toUpperCase()} · TRÊN KHÔNG ${air.step}/3 · TRÚNG ${air.hits}/3` : "";
        if (isMobileUi() && (this.bossBar || game.mode === "training") && !airLabel && !report && ready === 0) {
          flow.root.setVisible(false);
        }
        const opening = !isMobileUi() ? game.combatSys.laneCounterFor(hero) : undefined;
        const spot = !isMobileUi() ? game.combatSys.weakPoints.forHero(hero) : undefined;
        const spotHint = spot?.reserved ? "ĐIỂM YẾU · ĐANG KẾT LIỄU" : game.combatSys.weakPoints.credit(hero) && spot
          ? "NHẮM LÕI · U −24 NL" : spot ? `ĐIỂM YẾU · COMBO ${spot.steps}/2` : "";
        const laneHint = opening ? `PHẢN CÔNG · K / L · ${(Math.ceil(opening.remaining * 10) / 10).toFixed(1)} s` : spotHint;
        this.setTextFast(flow.label, laneHint || airLabel || (ready > 0 ? readyLabel : report || guide),
          laneHint ? "#ffe1a8" : canBreak ? "#9dffe0" : airLabel ? hex(hero.activePal.light) : ready > 0 || report ? "#fff1c9" : "#c6d7e3");
        flow.seals.forEach((seal, i) => {
          const ratio = ready > 0 ? ready / RESONANCE_READY : charge?.seals.has(RESONANCE_PAIRS[i]) ? charge.window / RESONANCE_WINDOW : 0;
          seal.width = 100 * ratio;
          seal.setFillStyle(ready > 0 ? 0xffdfab : RESONANCE_COLORS[RESONANCE_PAIRS[i]]);
        });
      }
    }
    const hud = this.objectiveHud;
    const circuitHud = this.circuitHud;
    if (circuitHud) {
      const circuit = game.circuit;
      const shown = circuit.live && !this.overlay;
      circuitHud.root.setVisible(shown);
      if (shown) {
        const hits = game.campaignBossProfile ? "TRÙM" : `LỐI TẮT ${Math.min(circuit.waveHits, CIRCUIT_EXIT_HITS)}/${CIRCUIT_EXIT_HITS}`;
        this.setTextFast(circuitHud.summary, `XUNG ${circuit.charge}/${CIRCUIT_CAPACITY}    ·    ${hits}    ·    NHIỆT ${circuit.heat}/3`);
        this.setTextFast(circuitHud.instruction, circuit.status, hex(circuit.color));
        circuitHud.pips.forEach((pip, i) => pip.setFillStyle(i < circuit.charge ? CIRCUIT_COLOR : 0x2b425a));
      }
    }
    if (hud && game.forge) {
      const shown = game.phase === "fight" || game.phase === "extract";
      hud.root.setVisible(shown);
      if (shown) {
        const forge = game.forge;
        this.setTextFast(hud.label, forge.status, forge.heatActive ? "#ffcf9a" : "#e2fff6");
        hud.bar.width = 370 * forge.cleared / FORGE_WAVES.length;
        hud.bar.setFillStyle(forge.heatActive ? FORGE_ACCENT : FORGE_COOL);
      }
    }
  }

  update(_t: number, deltaMs: number) {
    const dt = deltaMs / 1000;
    const game = this.game_;
    if (!game.heroes.length) return;

    for (const p of this.panels) this.updatePanel(p, dt);

    const p1 = game.heroes[0];
    if (p1) {
      this.updateCombatTacticsHud(game, p1);
    }
    if (p1 && isMobileUi()) {
      this.aimPreview?.update(p1);
      const skinDisp = getHeroSkinDisplay(p1.def, p1.skinId);
      const s1 = p1.skill("skill1");
      const s2 = p1.skill("skill2");
      syncTouchHud({
        accentHex: hex(skinDisp.color),
        energy: p1.energy,
        ultimateReady: p1.canUse("ultimate"),
        ultimateCd: p1.cooldowns.ultimate,
        ultimateMax: p1.skill("ultimate").cooldown,
        ultimateCounterReady: p1.aerialReadout.campaignCounter?.ready,
        setUltimate: p1.equipmentEffects.bossUltimate?.hud,
        skill1Cd: p1.cooldowns.skill1,
        skill1Max: s1.cooldown * p1.mods.cooldown * p1.coreEffects.skillRecovery,
        skill1Ready: p1.canUse("skill1"),
        skill2Cd: p1.cooldowns.skill2,
        skill2Max: s2.cooldown * p1.mods.cooldown * p1.coreEffects.skillRecovery,
        skill2Ready: p1.canUse("skill2"),
        dashCd: p1.cooldowns.dash,
        dashMax: 0.55 * p1.mods.dashCooldown * p1.coreEffects.dashRecovery,
        comboQueue: p1.comboQueue,
      });
    }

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
    const echo = game.echo?.hud;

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
    } else if (game.forge) {
      this.setTextFast(this.scoreText, dispScore, hex(FORGE_ACCENT));
      this.setTextFast(this.stageText, `LÒ CỘNG HƯỞNG · ĐỢT ${game.waveIndex + 1}/${FORGE_WAVES.length} · GIỮ ${game.pendingCoins} XU`);
    } else if (echo) {
      const shield = echo.exposed ? " · LỘ LÕI" : echo.bossGoal > 0 ? ` · BẺ KHÓA ${echo.bossLinks}/${echo.bossGoal}` : "";
      const rules = ECHO_DIFFICULTIES[game.echoDifficulty];
      this.setTextFast(this.scoreText, dispScore, hex(rules.color));
      this.setTextFast(this.stageText, `${rules.name.toUpperCase()} · ĐỢT ${echo.wave}/${echo.total}${shield}`, echo.exposed ? "#a2fbcf" : "#c9dbe8");
      this.echoHud?.update(echo, game.phase === "fight" && !this.overlay);
    } else if (game.expedition) {
      const run = game.expedition;
      this.setTextFast(this.scoreText, dispScore, hex(run.sector.color));
      const label = run.warningText || `CHẶNG ${run.history.length}/${EXPEDITION_LENGTH}  ·  ${run.sector.name}`;
      this.setTextFast(this.stageText, label, run.safeLaneActive ? "#a5ffce" : run.warningText ? "#ffde9b" : "#c9dbe8");
    } else if (game.operation) {
      const operation = game.operation;
      const accent = operation.difficulty === "nightmare" ? operation.rules.color : operation.definition.color;
      this.setTextFast(this.scoreText, operationClock(operation.remaining), operation.remaining <= 20 ? "#ff8390" : hex(accent));
      this.setTextFast(this.stageText, `${operation.rules.name.toUpperCase()}  ·  ${operation.status}`);
    } else if (game.mode === "rift") {
      this.setTextFast(this.scoreText, dispScore);
      this.setTextFast(this.stageText, `KHE NỨT  ·  ĐỢT ${game.waveIndex + 1} / ${RIFT_WAVES.length}`);
      const rift = this.riftHUD;
      if (rift) {
        const safe = (game.arenaMax - game.arenaMin) / GAME_WIDTH;
        rift.meter.width = 176 * safe;
        this.setTextFast(rift.space, `VÙNG AN TOÀN   ${Math.round(safe * 100)}%`);
        if (rift.wave !== game.waveIndex) {
          rift.wave = game.waveIndex;
          rift.pips.forEach((pip, i) => pip.setFillStyle(i < rift.wave ? 0x8655a8 : i === rift.wave ? RIFT_ACCENT : 0x3a2e50));
        }
      }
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
      b.fill.width = b.width * b.hpShown;
      b.t = expDecay(b.t, ratio, 3.2, dt);
      if (b.t < ratio) b.t = ratio;
      b.trail.width = b.width * b.t;
      const encounter = b.boss instanceof OperationBoss ? b.boss : undefined;
      const campaign = b.boss instanceof CampaignBoss ? b.boss : undefined;
      const color = campaign?.profile.palette.main ?? encounter?.profile.palette.main ?? (b.boss.enraged ? 0xff6372 : b.boss.def.type === "archon_zero" ? 0xc168f4 : 0xff936d);
      b.fill.setFillStyle(color);
      if (b.postureFill && campaign) {
        const charging = campaign.signatureWindup;
        b.postureShown = charging ? campaign.castProgress : expDecay(b.postureShown, campaign.meter, 17, dt);
        b.postureFill.width = b.width * b.postureShown;
        b.postureFill.setFillStyle(campaign.isBroken() ? MINT : charging ? 0xffd27e : color);
        b.chargeMidpoint?.setVisible(charging);
      } else if (b.postureFill && b.boss.maxPosture > 0) {
        const pRatio = b.boss.isBroken() ? 0 : Math.max(0, b.boss.posture / b.boss.maxPosture);
        b.postureShown = expDecay(b.postureShown, pRatio, 14, dt);
        b.postureFill.width = b.width * b.postureShown;
        b.postureFill.setFillStyle(b.boss.isBroken() ? 0xff3355 : 0x38bdf8);
      }
      if (b.statusTag) {
        const bossWithPhases = campaign ?? encounter;
        const tagStr = bossWithPhases ? `PHA ${bossWithPhases.phase}/3  ·  ${bossWithPhases.phaseSpec.name.toUpperCase()}` : b.boss.isBroken() ? "VỠ GIÁP" : b.boss.enraged ? "CUỒNG NỘ" : "";
        this.setTextFast(b.statusTag, tagStr, bossWithPhases ? hex(color) : b.boss.isBroken() ? "#7dd3fc" : "#ff4d6d");
      }
      if (b.cueTag && campaign) {
        const tint = campaign.isBroken() ? "#9dffd4" : campaign.counterattacking ? "#ffbd84"
          : campaign.interruptible ? "#ffe1a6" : "#f6edff";
        this.setTextFast(b.cueTag, campaign.cue, tint);
      } else if (b.cueTag && encounter) {
        const cast = encounter.castName;
        const moveName = cast && encounter.castBeat ? `${cast.toUpperCase()}  ·  ${encounter.castBeat}` : cast?.toUpperCase() ?? "";
        const cue = encounter.transforming ? "CHUYỂN GIAI ĐOẠN" : encounter.isBroken() ? "VỠ GIÁP · PHẢN CÔNG" : moveName;
        const hint = cast && encounter.castHint;
        this.setTextFast(b.cueTag, hint ? `${cue}   ·   ${hint}` : cue, encounter.safeLaneActive ? "#a5ffce" : "#f6edff");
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
    const mobile = isMobileUi();
    const ratio = Math.max(0, h.hp / h.maxHp);
    p.hpShown = expDecay(p.hpShown, ratio, 14, dt);
    p.hp.width = BAR_W * p.hpShown;
    const lowHp = !h.dead && ratio < 0.3;
    const pulseWave = 0.5 + 0.5 * Math.sin(this.time.now * 0.0085);
    const skinCol = getHeroSkinDisplay(h.def, h.skinId).color;
    p.hp.setFillStyle(lowHp ? 0xff6678 : ratio < 0.55 ? AMBER : MINT);
    p.portraitRing.setStrokeStyle(lowHp ? 2 : 1, lowHp ? 0xff6678 : skinCol);
    if (p.portraitSigil) {
      p.portraitSigil.rotation += dt * (h.overdriveTimer > 0 ? 2.8 : 0.75);
      p.portraitSigil.setAlpha(h.overdriveTimer > 0 ? 0.62 : 0.23);
    }

    // Silky damped HUD shake recoil when hero takes HP damage
    if (h.hp < p.lastHp - 0.5) {
      p.shakeX = h.index === 0 ? 7 : -7;
      p.shakeY = 3.2;
    }
    p.lastHp = h.hp;
    p.shakeX = expDecay(p.shakeX, 0, 18, dt);
    p.shakeY = expDecay(p.shakeY, 0, 18, dt);
    const edge = !mobile ? 0 : h.index === 0 ? -this.wideHudInset + this.hudSafeLeft
      : GAME_WIDTH * (1 - p.root.scaleX) + this.wideHudInset - this.hudSafeRight;
    p.root.setPosition(edge + p.shakeX, p.shakeY);

    p.trail = expDecay(p.trail, ratio, 3.8, dt);
    if (p.trail < ratio) p.trail = ratio;
    p.hpTrail.width = BAR_W * p.trail;
    this.setTextFast(
      p.hpText,
      h.dead ? (this.game_.mode === "coop" && this.game_.anyHeroAlive() ? `HỒI SINH ${Math.ceil(h.reviveTimer)}s` : "GỤC NGÃ") : `${Math.ceil(h.hp)} / ${h.maxHp}`,
    );

    const ultimateReady = h.canUse("ultimate");
    p.energyShown = expDecay(p.energyShown, h.energy / 100, 14, dt);
    p.energy.width = BAR_W * p.energyShown;
    p.energy.setFillStyle(ultimateReady ? MINT : skinCol);
    this.setTextFast(
      p.energyText,
      ultimateReady ? mobile ? "NL ĐẦY" : "TUYỆT KỸ SẴN SÀNG" : `NL ${Math.floor(h.energy)}%`,
      ultimateReady ? "#7af3f1" : "#a8c6d8",
    );
    this.setTextFast(p.playerTag, h.counterReady ? "PHẢN KÍCH" : `P${h.index + 1}`, h.counterReady ? "#ffc276" : hex(skinCol));
    if (p.setTag) this.setTextFast(p.setTag, h.equipmentEffects.status);
    if (p.setMeter) {
      const meter = p.setMeter;
      const set = h.equipmentEffects.bossUltimate?.hud;
      if (meter.track.visible !== !!set) {
        meter.track.setVisible(!!set);
        meter.fill.setVisible(!!set);
        meter.label.setVisible(!!set);
      }
      if (set) {
        meter.fill.width = BAR_W * set.charge / 100;
        const key = mobile ? "" : h.index === 0 ? " · O" : " · NUM 5";
        const label = set.casting ? "ĐANG TUNG CỘNG HƯỞNG" : set.counterReady ? `BẺ MẠCH · RA ĐÒN${key}`
          : set.ready ? `CỘNG HƯỞNG SẴN SÀNG${key}`
          : `CỘNG HƯỞNG · ${Math.floor(set.charge)}%`;
        this.setTextFast(meter.label, label, set.ready || set.casting ? set.color : "#dcecff");
      }
    }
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
      const skill = h.skill(s.slot);
      const cd = h.cooldowns[s.slot];
      const max = skill.cooldown * (s.slot === "ultimate" ? 1 : h.mods.cooldown);
      const lacking = h.energy < (s.slot === "ultimate" ? h.ultimateCost : skill.cost);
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
        s.frame.setStrokeStyle(ready ? 2 : 1, ready ? MINT : s.slot === "ultimate" ? 0xa4b9c5 : EDGE, ready ? 0.98 : 0.72);
        s.lastReady = ready;
      }
    }
  }

  private setBoss(boss: Enemy | null) {
    this.bossBar?.root.destroy();
    this.bossBar = undefined;
    if (!boss) return;
    const mobile = isMobileUi();
    const y = GAME_HEIGHT - (mobile ? 64 : 44);
    const width = mobile ? 470 : 620;
    const half = width / 2;
    const root = this.add.container(GAME_WIDTH / 2, y);
    const encounter = boss instanceof OperationBoss ? boss : undefined;
    const campaign = boss instanceof CampaignBoss ? boss : undefined;
    const tint = campaign?.profile.palette.main ?? encounter?.profile.palette.main ?? (boss.def.type === "archon_zero" ? 0xc168f4 : 0xff936d);
    const drawFrame = mobile ? mobilePlate : plate;
    const frame = drawFrame(this.add.graphics(), -half - 18, -37, width + 36, 61, tint);
    const track = this.add.rectangle(-half, 1, width, 8, 0x2b2a37).setOrigin(0, 0.5);
    const trail = this.add.rectangle(-half, 1, width, 8, 0xfae0dd, 0.75).setOrigin(0, 0.5);
    const fill = this.add.rectangle(-half, 1, width, 8, tint).setOrigin(0, 0.5);
    const gates = campaign ? CAMPAIGN_PHASE_GATES : encounter ? OPERATION_PHASE_GATES : [0.5];
    const ticks = gates.map((ratio) =>
      this.add.rectangle(-half + width * ratio, 1, campaign || encounter ? 2 : 1, 10, INK, 0.9),
    );
    const postureFill = this.add.rectangle(-half, 12, width, mobile ? 4 : 2, MINT).setOrigin(0, 0.5);
    const name = boss.def.name.toUpperCase();
    const trialRules = campaign && this.game_.campaignBossTrial ? CAMPAIGN_BOSS_DIFFICULTIES[campaign.difficulty] : undefined;
    const nameLbl = text(this, -half, -18, trialRules ? `${name} · ${trialRules.name.toUpperCase()}` : name,
      mobile ? 18 : 15, trialRules ? hex(trialRules.color) : "#f4ebfb", "900").setOrigin(0, 0.5);
    const statusTag = text(this, half, -18, "", mobile ? 15 : 12, "#ff887d", "900").setOrigin(1, 0.5);
    if (mobile) {
      nameLbl.setScale(Math.min(1, half / nameLbl.width));
      statusTag.setWordWrapWidth(half - 4).setAlign("right");
    }
    root.add([frame, track, trail, fill, ...ticks, postureFill, nameLbl, statusTag]);
    const chargeMidpoint = campaign ? this.add.rectangle(0, 12, 2, 7, 0xffe3b5).setVisible(false) : undefined;
    if (chargeMidpoint) root.add(chargeMidpoint);
    const cueTag = campaign || encounter ? text(this, 0, mobile ? -56 : -49, "", mobile ? 19 : 16, "#f6edff", "900").setOrigin(0.5) : undefined;
    if (mobile) cueTag?.setWordWrapWidth(width).setAlign("center").setStroke("#071220", 4);
    if (campaign && !mobile) root.add(plate(this.add.graphics(), -410, -59, 820, 20, tint));
    if (cueTag) root.add(cueTag);
    root.setAlpha(0).setY(y + 20);
    this.tweens.add({ targets: root, alpha: 1, y, duration: 360, ease: "Cubic.easeOut" });
    this.bossBar = { root, fill, trail, postureFill, chargeMidpoint, statusTag, cueTag, boss, width, t: 1, hpShown: 1, postureShown: 1 };
  }

  // ---------- announcements ----------

  banner(title: string, sub: string, color: number) {
    const root = this.add.container(GAME_WIDTH / 2, 206).setDepth(50).setAlpha(0);
    const t = text(this, 0, sub ? -13 : 0, title, 32, "#eef8fb", "900").setOrigin(0.5);
    const s = text(this, 0, 21, sub, 15, "#b7cad5", "700").setOrigin(0.5);
    const width = Math.min(1100, Math.max(402, t.width + 64, s.width + 64));
    const band = plate(this.add.graphics(), -width / 2, -43, width, 86, color);
    root.add([band, t, s]);
    this.tweens.add({ targets: root, alpha: 1, y: 219, duration: 210, ease: "Cubic.easeOut" });
    this.tweens.add({ targets: root, alpha: 0, y: 203, delay: 1350, duration: 220, onComplete: () => root.destroy() });
  }

  toast(message: string) {
    this.activeToasts = this.activeToasts.filter((item) => item.active);
    while (this.activeToasts.length >= 2) {
      this.activeToasts.shift()?.destroy();
    }
    const y = this.game_.mode === "training" ? 604 : 102;
    this.activeToasts.forEach((item, idx) => item.setY(y + (this.activeToasts.length - idx) * 25));
    const t = text(this, GAME_WIDTH / 2, y, message, 16, "#ebf5f7", "800").setOrigin(0.5).setAlpha(0).setDepth(40);
    this.activeToasts.push(t);
    this.tweens.add({ targets: t, alpha: 1, duration: 180 });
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
    const baseY = isMobileUi() ? 150 : 172;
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
    const slotLabel = isMobileUi()
      ? (slot === "skill1" ? "CHIÊU 1" : "CHIÊU 2")
      : `KỸ NĂNG ${slot === "skill1" ? (idx === 0 ? "K" : "2") : idx === 0 ? "L" : "3"}`;
    const sub = text(this, tx, 13, `${slotLabel} · ${hero.def.name.toUpperCase()}`, 10, "#9fe8ff", "900").setOrigin(align, 0.5);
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

  private cutin(hero: Hero, skill: SkillDef, linked = false, finisher?: AerialFinisher) {
    this.activeCutin?.destroy();
    this.skillCallouts[hero.index]?.destroy();
    this.skillCallouts[hero.index] = undefined;
    const left = hero.index === 0;
    const direction = left ? 1 : -1;
    const skin = getHeroSkinDisplay(hero.def, hero.skinId);
    const compact = isMobileUi() && !!finisher;
    const scale = compact ? 0.64 : 1;
    const x = left ? 24 - (compact ? this.wideHudInset - this.hudSafeLeft : 0)
      : GAME_WIDTH - 24 - 580 * scale + (compact ? this.wideHudInset - this.hudSafeRight : 0);
    const root = this.add.container(x - direction * (compact ? 24 : 65), compact ? 109 : 176)
      .setScale(scale).setDepth(65).setAlpha(0);
    this.activeCutin = root;

    const backdrop = plate(this.add.graphics(), 0, 0, 580, 132, skin.color);
    const artX = left ? 82 : 498;
    const glow = this.add.image(artX, 65, "glow")
      .setTint(skin.color).setScale(1.42).setAlpha(0.55).setBlendMode(Phaser.BlendModes.ADD);
    const portraitKey = hasTex(this, skin.artKey) ? skin.artKey : heroArtKey(hero.def.id, "default");
    const art = addImg(this, artX, 62, portraitKey).setFlipX(!left);
    art.setScale(Math.min(164 / art.width, 160 / art.height));
    const labelX = left ? 172 : 408;
    const align = left ? 0 : 1;
    const identity = (skin.signature ? skin.name : hero.def.name).toUpperCase();
    const label = text(this, labelX, 36, `${linked ? "KẾT COMBO TRÊN KHÔNG" : "TUYỆT KỸ"}  /  ${identity}`, 13, hex(skin.light), "800").setOrigin(align, 0.5);
    const name = text(this, labelX, 72, (finisher?.name ?? skin.signature?.name ?? skill.name).toUpperCase(), 31, "#f5fcff", "900").setOrigin(align, 0.5);
    const nameWidth = skin.signature ? 360 : 385;
    name.setScale(Math.min(1, nameWidth / name.width));
    const track = this.add.rectangle(left ? labelX : labelX - 360, 105, 360, 2, EDGE).setOrigin(0, 0.5);
    const line = this.add.rectangle(track.x, 105, 360, 2, skin.color).setOrigin(0, 0.5);
    root.add([backdrop, glow, art, label, name, track, line]);
    if (skin.signature) {
      const crest = skinCrestKey(skin.skinId);
      if (hasTex(this, crest)) {
        const badge = addImg(this, left ? 538 : 42, 36, crest).setDisplaySize(41, 41);
        root.add(badge);
      }
    }

    this.tweens.add({ targets: root, alpha: 1, x, duration: linked ? 92 : 140, ease: "Cubic.easeOut" });
    this.tweens.add({ targets: line, scaleX: 0, duration: compact ? 330 : 700, ease: "Sine.easeOut" });
    this.tweens.add({
      targets: root, x: x + direction * 30, alpha: 0, delay: compact ? 300 : 690, duration: compact ? 130 : 180,
      onComplete: () => {
        if (this.activeCutin === root) this.activeCutin = undefined;
        root.destroy();
      },
    });
  }

  // ---------- overlays ----------

  private dim() {
    return this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, this.scale.gameSize.width * this.game_.viewportAspect,
      GAME_HEIGHT, 0x060b13, 0.85).setInteractive();
  }

  private closeOverlay() {
    this.overlay?.group.destroy();
    this.overlay?.root.destroy();
    this.overlay = undefined;
    setTouchOverlayHidden(false);
  }

  private openPause() {
    if (this.overlay) return;
    setTouchOverlayHidden(true);
    this.scene.pause(this.targetScene);
    const root = this.add.container(0, 0).setDepth(100);
    root.add(this.dim());
    root.add(plate(this.add.graphics(), 188, 91, 904, 518, MINT));
    root.add(text(this, 219, 120, "TẠM DỪNG", 44, "#eff9fc", "900"));
    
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
    const graphicsBtn = new Button(this, bx, 560, 320, 52, "", () => {
      const quality = loadSettings().graphicsQuality === "high" ? "balanced" : "high";
      saveSettings({ graphicsQuality: quality });
      graphicsBtn.setCaption(quality === "high" ? "Hiệu ứng: ĐẦY ĐỦ" : "Hiệu ứng: TỐI ƯU");
    });
    graphicsBtn.setCaption(loadSettings().graphicsQuality === "high" ? "Hiệu ứng: ĐẦY ĐỦ" : "Hiệu ứng: TỐI ƯU");
    const buttons = [
      new Button(this, bx, 260, 320, 52, "Tiếp tục", resume),
      new Button(this, bx, 320, 320, 52, "Chơi lại", () => this.restart()),
      new Button(this, bx, 380, 320, 52, this.game_.expedition ? "Về điểm xuất phát" : this.game_.operation ? "Về bảng điều phối" : "Về menu", () => this.toMenu()),
      mute,
      voiceBtn,
      graphicsBtn,
    ];
    root.add(buttons);

    // Right column: Armor Cores & Active Synergies
    const sx = 840;
    const sy = 220;
    const operation = this.game_.operation;
    const expedition = this.game_.expedition;
    root.add(plate(this.add.graphics(), sx - 240, sy - 29, 450, 336, AMBER));
    root.add(text(this, sx - 218, sy - 8, expedition ? "HÀNH TRÌNH" : operation ? "NHIỆM VỤ" : this.game_.mode === "rift" ? "KHẾ ƯỚC" : "LÕI GIÁP & CỘNG HƯỞNG", 18, "#ffc276", "900"));

    const hero = this.game_.heroes[0];
    if (expedition) {
      const sector = expedition.sector;
      root.add([
        text(this, sx - 218, sy + 43, sector.name, 22, hex(sector.color), "900"),
        text(this, sx - 218, sy + 82, sector.summary, 16, "#d5e4ef", "600").setWordWrapWidth(390, true),
        text(this, sx - 218, sy + 154, `Chặng ${expedition.history.length}/${EXPEDITION_LENGTH}  ·  Xu đã gom ${this.game_.pendingCoins}`, 16, "#ffd3a5", "800"),
      ]);
      const installed = hero.coreEffects.loadout.map(({ core, rank }) => `${core.name} ${CORE_RANK_LABEL[rank]}`).join("  ·  ");
      root.add(text(this, sx - 218, sy + 209, installed, 14, "#aec6d5", "700").setWordWrapWidth(389));
    } else if (operation) {
      const def = operation.definition;
      root.add([
        text(this, sx - 218, sy + 43, def.name, 22, hex(def.color), "900"),
        text(this, sx - 218, sy + 86, def.description, 17, "#d5e4ef", "600").setWordWrapWidth(390, true),
        text(this, sx - 218, sy + 181, operation.status, 15, "#f2f8fa", "700"),
        text(this, sx - 218, sy + 224, `${operation.rules.name}  ·  Còn ${operationClock(operation.remaining)}`, 18, hex(operation.rules.color), "900"),
      ]);
      const core = hero?.equippedCores[0];
      if (core) {
        const rank = hero.coreEffects.rank(core.id) ?? 1;
        const cores = hero.equippedCores.length;
        root.add(text(this, sx - 218, sy + 270, `${core.name}  ·  Cấp ${CORE_RANK_LABEL[rank]}${cores > 1 ? `  ·  +${cores - 1} lõi` : ""}`, 15, hex(CORE_FAMILIES[core.tags[0]].color), "800"));
      }
    } else if (hero && this.game_.mode === "rift") {
      const pacts = this.game_.riftPacts;
      if (!pacts.length) root.add(text(this, sx - 218, sy + 49, "Chọn khế ước sau đợt 1 và đợt 3.", 15, "#a9bdc9", "700"));
      pacts.forEach((pact, index) => {
        const y = sy + 49 + index * 89;
        root.add([
          text(this, sx - 218, y, pact.name, 18, hex(pact.accent), "900"),
          text(this, sx - 218, y + 28, pact.gain, 14, "#eaf5f7", "700"),
          text(this, sx - 218, y + 48, pact.cost, 14, "#ffafbb", "700"),
        ]);
      });
    } else if (hero) {
      const cores = hero.equippedCores;
      if (cores.length === 0) {
        root.add(text(this, sx - 218, sy + 49, "Bạn chưa lắp lõi giáp.\nHoàn thành màn để nhận lõi chiến thuật.", 15, "#a9bdc9", "700"));
      } else {
        const shown = hero.coreEffects.loadout.slice(-5);
        const coreNames = shown.map(({ core, rank }) => `Cấp ${CORE_RANK_LABEL[rank]} · ${core.name}`).join("\n");
        root.add(this.add.text(sx - 220, sy + 20, `Lõi đang lắp · ${cores.length}\n` + coreNames, {
          fontFamily: FONT,
          fontSize: "14px",
          color: "#9ff8ff",
          lineSpacing: 4,
        }));

        const synergies = getActiveSynergies(cores);
        const synText = synergies.length > 0
          ? synergies.map((s) => `${CORE_FAMILIES[s.tag].name} (${s.count}) · ${s.description}`).join("\n\n")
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

    root.add(text(this, GAME_WIDTH / 2, 640, isMobileUi() ? "Chạm Tiếp tục để quay lại trận đấu" : "Nhấn P hoặc Esc để tiếp tục", 16, "#7f95a8", "700").setOrigin(0.5));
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

  private openRiftContract(choices: readonly RiftContract[]) {
    if (this.overlay) return;
    setTouchOverlayHidden(true);
    this.scene.pause(this.targetScene);
    const root = this.add.container(0, 0).setDepth(100);
    root.add(this.dim());
    const wave = this.game_.waveIndex + 1;
    root.add([
      text(this, GAME_WIDTH / 2, 86, `KHE NỨT  /  QUA ĐỢT ${wave}`, 14, "#c888ff", "900").setOrigin(0.5),
      text(this, GAME_WIDTH / 2, 129, "KÝ KHẾ ƯỚC", 50, "#f7ecff", "900").setOrigin(0.5),
      text(this, GAME_WIDTH / 2, 178, "Chọn một lợi thế và chấp nhận cái giá cho phần còn lại của lượt.", 16, "#c7bed9", "700").setOrigin(0.5),
    ]);
    const cards = choices.map((choice, index) => {
      const card = new Button(this, GAME_WIDTH / 2 + (index - 1) * 326, 375, 300, 294, "", () => {
        if (!this.game_.chooseRiftContract(choice.id)) return;
        this.closeOverlay();
        this.scene.resume(this.targetScene);
      }, choice.accent, true);
      const jewel = this.add.graphics();
      jewel.fillStyle(choice.accent, 0.11).fillCircle(0, -79, 42);
      jewel.lineStyle(1, choice.accent, 0.64).strokeCircle(0, -79, 43);
      const icon = addImg(this, 0, -79, choice.icon);
      icon.setScale(Math.min(54 / icon.width, 54 / icon.height));
      card.add([
        jewel, icon,
        text(this, 0, -13, choice.name, 19, "#f4edf8", "900").setOrigin(0.5),
        this.add.rectangle(0, 24, 244, 1, choice.accent, 0.35),
        text(this, -123, 44, "LỢI THẾ", 11, hex(choice.accent), "900"),
        text(this, -123, 62, choice.gain, 13, "#f2f5ff", "800"),
        text(this, -123, 92, "ĐÁNH ĐỔI", 11, "#ff9caa", "900"),
        text(this, -123, 110, choice.cost, 13, "#ffcad3", "700"),
      ]);
      return card;
    });
    root.add(cards);
    root.add(text(this, GAME_WIDTH / 2, 553, isMobileUi() ? "Chạm vào khế ước để chọn" : "A / D chọn   ·   Enter xác nhận", 14, "#c7bed9", "700").setOrigin(0.5));
    const back = new Button(this, GAME_WIDTH / 2, 618, 190, 38, "Rời Khe Nứt", () => this.toMenu(), RIFT_ACCENT, true);
    root.add(back);
    const group = new ButtonGroup(this, cards, true);
    group.reset();
    this.overlay = { root, group };
  }

  private openCoreUpgrade(draft: CoreDraftOptions) {
    this.closeOverlay();
    setTouchOverlayHidden(true);
    this.scene.pause(this.targetScene);
    const root = this.add.container(0, 0).setDepth(100);
    root.add(this.dim().setAlpha(0.89));
    const game = this.game_;
    const caption = game.expedition ? `TRẠM TIẾP TẾ  ·  CHẶNG ${game.expedition.cleared}/${EXPEDITION_LENGTH}`
      : game.operation ? "TRẠM TIẾP TẾ TRƯỚC TRẬN BOSS"
      : game.phase !== "upgrade" ? "THƯỞNG TỪ CỔNG THỜI GIAN"
      : game.mode === "endless" ? "MỐC TIẾP TẾ VÔ TẬN" : "ĐÃ VƯỢT MÀN";
    const center = GAME_WIDTH / 2;
    root.add([
      this.add.rectangle(center, 72, 714, 128, 0x080f1b, 0.98),
      text(this, center, 36, caption, 13, "#a4e0e0", "800").setOrigin(0.5).setLetterSpacing(2),
      text(this, center, 53, "XƯỞNG LÕI GIÁP", 41, "#f0f9ff", "900").setOrigin(0.5, 0),
      text(this, center, 109, "Chọn một nâng cấp cho lượt này   ·   Cộng hưởng ở mốc 2 hoặc 4 lõi cùng hệ", 14, "#b3c6d6", "700").setOrigin(0.5),
    ]);
    let upgrades = draft.choices.length === 0;
    let page = 0;
    let content: Phaser.GameObjects.Container | undefined;
    let buttons: Button[] = [];
    const select = (core: ArmorCore) => {
      if (!(upgrades ? game.upgradeArmorCore(core) : game.chooseArmorCore(core))) return;
      this.closeOverlay();
      game.resumeFromPause();
      this.scene.resume(this.targetScene);
    };
    const setTab = (upgrade: boolean) => {
      if (upgrades === upgrade || (upgrade ? draft.upgrades : draft.choices).length === 0) return;
      upgrades = upgrade;
      page = 0;
      render();
    };
    const addTab = new Button(this, center - 114, 151, 216, 42, `Lắp mới · ${draft.choices.length}`, () => setTab(false), 0x7af3f1, true);
    const upgradeTab = new Button(this, center + 114, 151, 216, 42, `Tăng cấp · ${draft.upgrades.length}`, () => setTab(true), 0xffd58d, true);
    addTab.setAlpha(draft.choices.length ? 1 : 0.55);
    upgradeTab.setAlpha(draft.upgrades.length ? 1 : 0.55);
    root.add([addTab, upgradeTab]);

    const changePage = (offset: number) => {
      const pages = Math.ceil(draft.upgrades.length / 3);
      if (!upgrades || pages < 2) return;
      page = (page + offset + pages) % pages;
      render();
    };
    const render = () => {
      this.overlay?.group.destroy();
      content?.destroy();
      content = this.add.container();
      root.add(content);
      addTab.setSelected(!upgrades);
      upgradeTab.setSelected(upgrades);
      const entries = upgrades ? draft.upgrades.slice(page * 3, page * 3 + 3) : draft.choices;
      buttons = buildCoreDraftCards(this, content, entries, game.heroes, select);
      const group = new ButtonGroup(this, buttons, true);
      group.reset();
      this.overlay = { root, group };
      const touch = isMobileUi();
      const guide = touch ? "Chạm vào lõi để xác nhận" : "Tab đổi lựa chọn   ·   1–3 chọn nhanh   ·   A/D và Enter";
      content.add(text(this, center, 674, guide, 14, "#b2c4d3", "700").setOrigin(0.5));
      const pages = Math.ceil(draft.upgrades.length / 3);
      if (upgrades && pages > 1) {
        content.add([
          new Button(this, 240, 674, 158, 34, "‹ Trang trước", () => changePage(-1), 0xffd58d, true),
          new Button(this, 1040, 674, 158, 34, `Trang ${page + 1}/${pages} ›`, () => changePage(1), 0xffd58d, true),
        ]);
      }
    };
    render();
    root.setAlpha(0);
    this.tweens.add({ targets: root, alpha: 1, duration: 210, ease: "Sine.easeOut" });
    const keyboard = this.input.keyboard;
    const quickPick = (event: KeyboardEvent) => {
      if (event.repeat || this.overlay?.root !== root) return;
      if (event.code === "Tab") {
        event.preventDefault();
        setTab(!upgrades);
        return;
      }
      if (event.code === "PageUp" || event.code === "PageDown") {
        changePage(event.code === "PageUp" ? -1 : 1);
        return;
      }
      const index = ["Digit1", "Digit2", "Digit3"].indexOf(event.code);
      if (index >= 0) buttons[index]?.press();
    };
    keyboard?.on("keydown", quickPick);
    root.once("destroy", () => keyboard?.off("keydown", quickPick));
  }

  private openExpeditionRoute() {
    const game = this.game_;
    const run = game.expedition;
    if (!run) return;
    this.closeOverlay();
    setTouchOverlayHidden(true);
    this.scene.pause(this.targetScene);
    const root = this.add.container(0, 0).setDepth(100);
    root.add(this.dim());
    const buttons = buildExpeditionRoute(this, root, run, game.pendingCoins, (id) => {
      if (!game.chooseExpeditionRoute(id)) return;
      if (this.overlay?.root === root) this.closeOverlay();
      game.resumeFromPause();
      this.scene.resume(this.targetScene);
    });
    const group = new ButtonGroup(this, buttons, true);
    group.reset();
    this.overlay = { root, group };
    const keyboard = this.input.keyboard;
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || this.overlay?.root !== root) return;
      const index = ["Digit1", "Digit2", "Digit3"].indexOf(event.code);
      if (index >= 0 && index < run.choices.length) buttons[index].press();
    };
    keyboard?.on("keydown", onKey);
    root.once("destroy", () => keyboard?.off("keydown", onKey));
  }

  private openUpgrade(choices: Upgrade[]) {
    setTouchOverlayHidden(true);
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
    root.add(text(this, GAME_WIDTH / 2, 600, isMobileUi() ? "Chạm vào thẻ nâng cấp để chọn" : "A/D chọn · J/Enter xác nhận", 16, "#7f95a8", "700").setOrigin(0.5));
    const group = new ButtonGroup(this, buttons, true);
    group.reset();
    this.overlay = { root, group };
  }

  private openResult(r: ResultData) {
    this.closeOverlay();
    setTouchOverlayHidden(true);
    const bossTrial = this.game_.campaignBossTrial;
    const echo = this.game_.echo?.hud;
    if (!bossTrial && r.mode !== "pk" && r.mode !== "operation" && r.mode !== "expedition" && r.mode !== "forge" && r.mode !== "echo") {
      saveBest(r.score);
      recordBestScore(r.score);
    }
    const best = r.mode === "rift" ? loadProgress().riftRecord.score : Math.max(loadBest(), loadProgress().bestScore);
    const root = this.add.container(0, 0).setDepth(100);
    root.add(this.dim().setAlpha(0.85));
    const operation = this.game_.operation;
    const expedition = this.game_.expedition;
    const accent = r.win ? operation ? MEDALS[operation.medal].color : echo ? ECHO_ACCENT : AMBER : 0xff8b96;
    root.add(plate(this.add.graphics(), 218, 113, GAME_WIDTH - 436, 462, accent));
    root.add(text(this, GAME_WIDTH / 2, 170, r.title, operation || expedition ? 44 : 55, hex(accent), "900").setOrigin(0.5));
    root.add(text(this, GAME_WIDTH / 2, 240, r.detail, operation || expedition ? 20 : 22, "#c8dcea", "700").setOrigin(0.5));
    if (r.mode !== "pk") {
      root.add(text(this, GAME_WIDTH / 2, 310, `ĐIỂM  ${r.score}`, 40, "#ffffff", "900").setOrigin(0.5));
      const record = operation && getOperationRecord(loadProgress(), operation.definition.id, operation.difficulty);
      const frontierRecord = expedition && loadProgress().expeditionRecords[this.game_.heroIds[0]];
      const forgeBest = r.mode === "forge" ? loadProgress().forgeRecord : undefined;
      const echoBest = r.mode === "echo" ? getEchoRecord(loadProgress(), this.game_.echoDifficulty) : undefined;
      const recordLine = bossTrial ? "BOSS CHIẾN DỊCH"
        : this.game_.echoBossTrial ? "TRẬN THỬ BOSS"
        : forgeBest ? `Chốt xa nhất ${forgeBest.wave}/4 · Kỷ lục ${forgeBest.score} điểm`
        : echoBest ? `${ECHO_DIFFICULTIES[this.game_.echoDifficulty].name.toUpperCase()} · Xa nhất ${echoBest.wave}/${ECHO_WAVES.length} · Kỷ lục ${echoBest.score} điểm`
        : expedition
        ? `Xa nhất ${frontierRecord?.farthest ?? 0}/${EXPEDITION_LENGTH} chặng  ·  Kỷ lục ${frontierRecord?.bestScore ?? 0}`
        : operation
        ? `${operation.rules.name}  ·  ${record ? `Kỷ lục ${record.bestTime}s` : "Chưa rút lui thành công"}`
        : r.score >= best && r.score > 0 ? "KỶ LỤC MỚI!" : `Kỷ lục: ${best}`;
      root.add(text(this, GAME_WIDTH / 2, 356, recordLine, 20, "#9fe8ff", "800").setOrigin(0.5));
      const campaign = this.circuitHud ? this.game_.circuit : undefined;
      const lines = expedition ? expedition.history.map((sector) => sector.name).join("  →  ")
        : echo ? `Tàn ảnh trúng ${echo.echoHits}  ·  Qua nút trúng ${echo.relayedHits}`
        : campaign ? `HÚT XUNG ${campaign.totalCatches}   ·   DẪN TRÚNG ${campaign.totalHits}   ·   LỐI TẮT ${campaign.shortcuts}`
        : this.game_.heroes.map((h) => `P${h.index + 1} ${h.def.name}: ${h.kills} hạ gục`).join("     ");
      root.add(text(this, GAME_WIDTH / 2, 396, lines, expedition ? 15 : 18, "#9fb8cc", "700").setOrigin(0.5));
      const statsY = r.trophy ? 461 : 435;
      const interrupts = this.game_.bossInterrupts;
      const counterStat = bossTrial || interrupts > 0 ? `    ·    NGẮT TUYỆT KỸ   ${interrupts}` : "";
      const stats = `COMBO   ${this.game_.combatSys.peakCombo}    ·    NÉ CHUẨN   ${this.game_.perfectDodges}    ·    BẺ MẠCH   ${this.game_.combatSys.flow.breaks}    ·    CỘNG HƯỞNG   ${this.game_.resonance.activations}${counterStat}`;
      root.add(text(this, GAME_WIDTH / 2, statsY, stats, 13, "#adbecb", "800").setOrigin(0.5));
      if (r.trophy) {
        const coins = r.trophy.coins ? `  ·  +${r.trophy.coins} xu` : "";
        root.add(text(this, GAME_WIDTH / 2, 435, `CHIẾN LỢI PHẨM  ·  ${r.trophy.name}${coins}`, 17, "#ffd695", "900").setOrigin(0.5));
      }
    }
    const buttons = [
      new Button(this, GAME_WIDTH / 2 - 180, 500, 320, 60, "Chơi lại", () => this.restart()),
      new Button(this, GAME_WIDTH / 2 + 180, 500, 320, 60, bossTrial ? "Chọn boss" : expedition ? "Về điểm xuất phát" : operation ? "Về bảng điều phối" : "Về menu", () => this.toMenu(!!bossTrial)),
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
      setSceneFlag(next === "menu" ? "menu" : next === "dispatch" || next === "frontier" ? "subscene" : "game");
      this.scene.start(next, data);
    });
  }

  private restart() {
    this.switchScene(this.targetScene, {
      mode: this.game_.mode,
      heroes: this.game_.heroIds,
      botDifficulty: this.game_.botDifficulty,
      handicaps: this.game_.handicaps,
      trialSkin: this.game_.mode === "training" || this.game_.mode === "echo" || this.game_.campaignBossTrial ? this.game_.heroes[0]?.skinId : undefined,
      operationId: this.game_.operationId,
      operationDifficulty: this.game_.operation?.difficulty,
      operationStarter: this.game_.operationStarter,
      expeditionStarter: this.game_.expeditionStarter,
      campaignBossTrial: this.game_.campaignBossTrial,
      campaignBossDifficulty: this.game_.campaignBossDifficulty,
      echoBossTrial: this.game_.echoBossTrial,
      echoDifficulty: this.game_.echoDifficulty,
    });
  }

  private toMenu(chooseBoss = false) {
    if (chooseBoss && this.game_.campaignBossTrial) {
      this.switchScene("menu", {
        heroId: this.game_.heroIds[0],
        bossChallenge: { id: this.game_.campaignBossTrial, difficulty: this.game_.campaignBossDifficulty },
      });
    } else if (this.game_.expedition) {
      this.switchScene("frontier", { heroId: this.game_.heroIds[0], starter: this.game_.expeditionStarter });
    } else if (this.game_.operation) {
      this.switchScene("dispatch", {
        heroId: this.game_.heroIds[0],
        operationId: this.game_.operationId,
        difficulty: this.game_.operation.difficulty,
        starter: this.game_.operationStarter,
      });
    } else {
      this.switchScene("menu");
    }
  }
}
