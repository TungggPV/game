import Phaser from "phaser";
import { ARENA_WIDTH, DEPTH, FONT, GAME_HEIGHT, GAME_WIDTH, GROUND_Y, hex } from "../config/constants";
import { ENEMIES, type EnemyType } from "../config/content";
import { getHeroSkinDisplay, getUnlockedHeroSkins, setSelectedSkin, SIGNATURE_SKINS } from "../config/heroes";
import type { Actor, Hit } from "../entities/Actor";
import { ARMOR_CORES, type CoreLoadoutEntry, CORE_FAMILIES, CORE_RANK_LABEL, coreArtKey, coreRankText, heroCores, nextCoreRank, RARITY_COLORS } from "../systems/armorCores";
import { Enemy } from "../entities/Enemy";
import { aerialChain } from "../systems/aerialCombo";
import { isMobileUi, setSceneFlag, setTouchOverlayHidden } from "../systems/controls";
import { sfx } from "../systems/sfx";
import { voice } from "../systems/voice";
import { Button, text } from "../ui/widgets";
import { DojoPanel, DOJO_DRILLS, type DojoDrill } from "../ui/dojoPanel";
import { DojoTouch } from "../ui/dojoTouch";
import { GameScene, type GameData } from "./GameScene";

type HitRecord = { time: number; damage: number };
type TrainingData = Partial<GameData> & {
  heroId?: string;
  dojoDrill?: DojoDrill;
  training?: {
    drill: DojoDrill;
    dummyType: EnemyType;
    dummyAttack: boolean;
    infiniteEnergy: boolean;
    cores: CoreLoadoutEntry[];
    records: Map<string, number>;
  };
};

const STRIKE_DELAY = 0.72;

export class TrainingScene extends GameScene {
  private dummy?: Enemy;
  private dummyType: EnemyType = "mutant";
  private dummyTypes: EnemyType[] = ["crawler", "mutant", "aegis", "archon_zero"];
  private dummyTypeIndex = 1;

  // Training options
  private dummyAttack = false;
  private dummyAttackTimer = 2.4;
  private infiniteEnergy = false;
  private coreSelectorOpen = false;
  private corePage = 0;
  private switchingKit = false;
  private enteringPractice = true;
  private drillId: DojoDrill = "combo";
  private trainingCores: CoreLoadoutEntry[] = [];
  private records = new Map<string, number>();
  private warning!: Phaser.GameObjects.Graphics;
  private strike?: { direction: number; remaining: number };
  private dojoPanel?: DojoPanel;
  private dojoTouch?: DojoTouch;

  // Metrics
  private recentHits: HitRecord[] = [];
  private rollingDPS = 0;
  private currentComboDamage = 0;
  private maxComboDamage = 0;
  private lastCombo = 0;

  // UI elements
  private dpsText!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private shortcutText?: Phaser.GameObjects.Text;
  private skinButton?: Button;
  private ultimatePreview!: Phaser.GameObjects.Text;
  private coreModal?: Phaser.GameObjects.Container;
  private dojoHud!: Phaser.GameObjects.Layer;
  private dojoCamera!: Phaser.Cameras.Scene2D.Camera;

  constructor() {
    super("training");
  }

  override init(data?: TrainingData) {
    super.init({ ...data, mode: "training" });
    const training = data?.training;
    this.dummy = undefined;
    this.dummyType = training?.dummyType ?? "mutant";
    this.dummyTypeIndex = this.dummyTypes.indexOf(this.dummyType);
    this.drillId = training?.drill ?? data?.dojoDrill ?? "combo";
    this.dummyAttack = training?.dummyAttack ?? false;
    this.dummyAttackTimer = 1.8;
    this.infiniteEnergy = training?.infiniteEnergy ?? false;
    this.trainingCores = training?.cores ?? [];
    this.records = training?.records ?? new Map();
    this.switchingKit = false;
    this.enteringPractice = !training;
    this.strike = undefined;
    this.coreSelectorOpen = false;
    this.corePage = 0;
    this.coreModal = undefined;
    this.recentHits = [];
    this.rollingDPS = 0;
    this.currentComboDamage = 0;
    this.maxComboDamage = 0;
    this.lastCombo = 0;
  }

  override create() {
    super.create();
    setSceneFlag("training");

    // Replace default stage setup with Dojo
    this.spawnDirector.clear();
    this.enemies.forEach((e) => e.destroy());
    this.enemies = [];

    this.setupDojoArena();
    this.warning = this.add.graphics().setDepth(DEPTH.shadow + 2);
    this.spawnTrainingDummy();
    if (this.drillId === "aerial") this.heroes[0].energy = 100;
    this.drawDrillMarkers();
    for (const { core, rank } of this.trainingCores) this.heroes[0].coreEffects.equip(core, rank);
    this.setupDojoHud();
    this.updateShortcutText();
    this.bindShortcuts();
    this.unlockTrainingAudio();
    this.setPhase("fight", 0);
    this.lockHeroes(false);
    if (this.enteringPractice) this.cameras.main.fadeIn(155, 2, 7, 13);

    this.events.once("shutdown", () => {
      this.dojoTouch?.destroy();
      this.dojoTouch = undefined;
      this.dojoPanel = undefined;
      this.shortcutText = undefined;
      this.skinButton = undefined;
      setTouchOverlayHidden(false);
      if (this.scene.isActive("ui")) this.scene.setVisible(true, "ui");
    });
  }

  private unlockTrainingAudio() {
    const remove = () => {
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("pointerdown", unlock);
    };
    const unlock = () => {
      remove();
      sfx.unlock();
      voice.unlock();
    };
    window.addEventListener("keydown", unlock, { once: true });
    window.addEventListener("pointerdown", unlock, { once: true });
    this.events.once("shutdown", remove);
  }

  private setupDojoArena() {
    // High-tech matrix training background
    this.fitBattleCamera();
    this.arenaMin = 0;
    this.arenaMax = ARENA_WIDTH;

    // Reset Hero position
    const hero = this.heroes[0];
    if (hero) {
      hero.x = this.drill.heroX;
      hero.y = GROUND_Y;
      hero.vx = hero.vy = 0;
      hero.facing = 1;
    }
  }

  private spawnTrainingDummy() {
    if (this.dummy) {
      this.enemies = this.enemies.filter((enemy) => enemy !== this.dummy);
      this.dummy.destroy();
      this.dummy = undefined;
    }
    this.strike = undefined;
    this.warning.clear();
    if (this.drillId === "movement") return;
    this.dummy = new Enemy(this, this.dummyType, this.drill.dummyX, 1);
    this.dummy.practiceTarget = true;
    this.dummy.facing = -1;
    // Immortal Dummy stats
    this.dummy.maxHp = 99999;
    this.dummy.hp = 99999;
    this.dummy.maxPosture = 300;
    this.dummy.posture = 300;
    this.enemies.push(this.dummy);
  }

  private get drill() {
    return DOJO_DRILLS.find((drill) => drill.id === this.drillId) ?? DOJO_DRILLS[0];
  }

  private drawDrillMarkers() {
    const g = this.add.graphics().setDepth(DEPTH.floor + 3);
    const { heroX, dummyX, accent } = this.drill;
    g.fillStyle(accent, 0.09).fillRect(heroX, GROUND_Y + 36, dummyX - heroX, 4);
    g.lineStyle(1, accent, 0.58).lineBetween(heroX, GROUND_Y + 38, dummyX, GROUND_Y + 38);
    for (let x = heroX; x <= dummyX; x += 24) {
      g.lineBetween(x, GROUND_Y + 35, x, GROUND_Y + 41);
    }
    for (const x of [heroX, dummyX]) {
      g.fillStyle(accent, 0.14).fillEllipse(x, GROUND_Y + 3, 84, 24);
      g.lineStyle(1.4, accent, 0.72).strokeEllipse(x, GROUND_Y + 3, 84, 24);
      g.lineBetween(x, GROUND_Y + 16, x, GROUND_Y + 38);
    }
  }

  private setupDojoHud() {
    const world = new Set(this.children.getChildren());
    this.setupTrainingUI();
    this.dojoHud = this.add.layer(this.children.getChildren().filter((object) => !world.has(object)));
    this.cameras.main.ignore(this.dojoHud);
    const fit = () => {
      const width = this.scale.gameSize.width;
      camera.setSize(width, GAME_HEIGHT).setZoom(1 / this.viewportAspect, 1).setScroll((GAME_WIDTH - width) / 2, 0);
    };
    const camera = this.cameras.add(0, 0, this.scale.gameSize.width, GAME_HEIGHT, false, "dojoHud");
    fit();
    this.scale.on(Phaser.Scale.Events.RESIZE, fit);
    this.dojoCamera = camera;
    camera.ignore([...world]);
    const hideWorldObject = (object: Phaser.GameObjects.GameObject) => camera.ignore(object);
    this.events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, hideWorldObject);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, fit);
      this.events.off(Phaser.Scenes.Events.ADDED_TO_SCENE, hideWorldObject);
    });
  }

  private setupTrainingUI() {
    const mobile = isMobileUi();
    this.add.rectangle(670, 57, 465, 84, 0x090f19, 0.92).setStrokeStyle(1, 0x354552);
    text(this, 670, 33, "VÕ ĐƯỜNG", 22, "#eaf5f7", "900").setOrigin(0.5);

    if (mobile) {
      const drill = DOJO_DRILLS.find(({ id }) => id === this.drillId);
      text(this, 670, 57, drill?.name ?? "", 18, "#9fb8cc", "800").setOrigin(0.5);
      this.ultimatePreview = text(this, 670, 79, "", 16, "#eaf5f7", "800").setOrigin(0.5);
      this.dojoTouch = new DojoTouch(this.drillId, {
        kit: (index) => this.selectKit(index),
        drill: (id) => this.selectDrill(id),
        skin: () => this.cycleTrainingSkin(),
        charge: () => this.primeUltimate(),
        dummy: () => this.cycleDummyType(),
        dummyAttack: () => this.toggleDummyAttack(),
        energy: () => this.toggleInfiniteEnergy(),
        cores: () => this.openQuickCoreSelector(),
        reset: () => this.restartPractice(),
        menu: () => this.toMenu(),
      });
    } else {
      new Button(this, 88, 684, 128, 34, "← Về sảnh", () => this.toMenu()).setDepth(150);
      this.shortcutText = text(
        this,
        670,
        57,
        "[F1] Quái đánh: TẮT  ·  [F2] Vô hạn NL: TẮT",
        13,
        "#9fb8cc",
        "700",
      ).setOrigin(0.5);
      text(
        this,
        670,
        77,
        "[F3] Lắp lõi · [F4] Đổi quái · [Esc] Về sảnh",
        12,
        "#9fb8cc",
        "700",
      ).setOrigin(0.5);
      this.skinButton = new Button(this, 548, 126, 220, 38, "", () => this.cycleTrainingSkin(), 0x7af3f1, true);
      new Button(this, 734, 126, 140, 38, "Nạp tuyệt kỹ", () => this.primeUltimate(), 0xffc276, true);
      new Button(this, 864, 126, 108, 38, "Lắp lõi", () => this.openQuickCoreSelector(), 0x9cf0b7, true);
      this.add.rectangle(670, 169, 461, 34, 0x090f19, 0.84).setStrokeStyle(1, 0x354552, 0.7);
      this.ultimatePreview = text(this, 670, 169, "", 12, "#eaf5f7", "700")
        .setWordWrapWidth(440).setAlign("center").setOrigin(0.5);
      this.dojoPanel = new DojoPanel(this, (index) => this.selectKit(index), (drill) => this.selectDrill(drill), () => this.restartPractice());
    }
    if (this.drillId === "aerial") {
      const usesChain = aerialChain(this.heroes[0].skinId);
      const hint = !usesChain ? "Chọn một trong ba skin để tập combo trên không"
        : mobile ? "ĐẨY CẦN LÊN HOẶC LƯỚT → ĐÁNH → 1 → 2 → TUYỆT KỸ"
        : "W HOẶC SHIFT → J → K → L → U";
      const timing = mobile ? "Chạm sớm để giữ chiêu kế · Đảo 1 và 2 để đổi đòn kết"
        : "Bấm sớm để giữ chiêu kế · Đảo K và L để đổi đòn kết";
      const y = mobile ? 110 : 239;
      text(this, 670, y, hint, mobile ? 20 : 14, "#ffdfa9", "800").setOrigin(0.5).setStroke("#0b1420", 3);
      if (usesChain) text(this, 670, y + 24, timing, mobile ? 17 : 12, "#d0e6fa", "700").setOrigin(0.5);
    }
    if (this.drillId === "movement") {
      const hint = mobile ? "Đẩy cần lên để nhảy · Chạm Lướt khi đang ở trên không" : "A / D đổi hướng · W nhảy · Shift lướt trên không";
      text(this, 670, mobile ? 110 : 239, hint, mobile ? 19 : 14, "#c5e1ff", "800").setOrigin(0.5);
    }
    this.refreshTrainingSkin();
    this.maxComboDamage = this.records.get(this.recordKey()) ?? 0;

    // DPS & Combo metrics box at top right (clear of DOM fullscreen button / pause pill)
    const box = this.add.container(mobile ? 1033 : 1065, 52);
    const bg = this.add.rectangle(0, 4, 220, 84, 0x090f19, 0.92).setStrokeStyle(1, 0x354552);
    this.dpsText = text(this, -96, -24, "DPS  0", mobile ? 22 : 18, "#7af3f1", "900");
    this.statusText = text(this, -96, 0, "", mobile ? 16 : 12, "#afc0cb", "700");
    box.add([bg, this.dpsText, this.statusText]);
  }

  private bindShortcuts() {
    const K = Phaser.Input.Keyboard.KeyCodes;
    const keys = this.input.keyboard!.addKeys({
      f1: K.F1,
      f2: K.F2,
      f3: K.F3,
      f4: K.F4,
      f5: K.F5,
      c: K.C,
      one: K.ONE,
      two: K.TWO,
      three: K.THREE,
      reset: K.R,
      esc: K.ESC,
    }) as Record<string, Phaser.Input.Keyboard.Key>;

    keys.f1.on("down", () => this.toggleDummyAttack());
    keys.f2.on("down", () => this.toggleInfiniteEnergy());
    keys.f3.on("down", () => this.openQuickCoreSelector());
    keys.f4.on("down", () => this.cycleDummyType());
    keys.f5.on("down", () => this.cycleTrainingSkin());
    keys.c.on("down", () => this.cycleTrainingSkin());
    [keys.one, keys.two, keys.three].forEach((key, index) => key.on("down", () => this.selectKit(index)));
    keys.reset.on("down", () => this.restartPractice());
    keys.esc.on("down", () => {
      if (this.dojoTouch?.isOpen) this.dojoTouch.close();
      else if (this.coreSelectorOpen) this.closeCoreSelector();
      else this.toMenu();
    });
  }

  private toggleDummyAttack() {
    if (!this.dummy) return;
    this.dummyAttack = !this.dummyAttack;
    this.strike = undefined;
    this.warning.clear();
    this.dummyAttackTimer = 1.0;
    sfx.select();
    this.updateShortcutText();
    this.events.emit("toast", `Dummy Tấn Công: ${this.dummyAttack ? "BẬT" : "TẮT"}`);
  }

  private toggleInfiniteEnergy() {
    this.infiniteEnergy = !this.infiniteEnergy;
    sfx.select();
    this.updateShortcutText();
    this.events.emit("toast", `Vô Hạn Năng Lượng: ${this.infiniteEnergy ? "BẬT" : "TẮT"}`);
  }

  private cycleDummyType() {
    if (!this.dummy) return;
    this.dummyTypeIndex = (this.dummyTypeIndex + 1) % this.dummyTypes.length;
    this.dummyType = this.dummyTypes[this.dummyTypeIndex];
    sfx.confirm();
    this.spawnTrainingDummy();
    this.events.emit("toast", `Đã đổi bia tập: ${ENEMIES[this.dummyType].name}`);
  }

  private cycleTrainingSkin() {
    const hero = this.heroes[0];
    if (!hero || this.coreSelectorOpen || this.switchingKit) return;
    const choices = getUnlockedHeroSkins(hero.def.id);
    const current = choices.findIndex((choice) => choice.id === hero.skinId);
    const skin = setSelectedSkin(hero.def.id, choices[(current + 1) % choices.length].id);
    sfx.confirm();
    this.restartPractice(hero.def.id, skin);
  }

  private selectKit(index: number) {
    const kit = SIGNATURE_SKINS[index];
    const hero = this.heroes[0];
    if (!kit || (hero?.def.id === kit.heroId && hero.skinId === kit.id)) return;
    if (!getUnlockedHeroSkins(kit.heroId).some((skin) => skin.id === kit.id)) {
      this.events.emit("toast", "Hạ ba boss Chiến dịch bằng chiến binh này để mở skin.");
      return;
    }
    this.restartPractice(kit.heroId, kit.id);
  }

  private selectDrill(id: DojoDrill) {
    if (this.coreSelectorOpen || this.switchingKit) return;
    const drill = DOJO_DRILLS.find((entry) => entry.id === id);
    if (!drill) return;
    this.drillId = id;
    this.dummyAttack = drill.attacks;
    this.restartPractice();
  }

  private restartPractice(heroId = this.heroes[0]?.def.id, skin = this.heroes[0]?.skinId) {
    if (!heroId || this.coreSelectorOpen || this.switchingKit) return;
    this.switchingKit = true;
    const data: TrainingData = {
      heroes: [heroId],
      trialSkin: skin,
      training: {
        drill: this.drillId,
        dummyType: this.dummyType,
        dummyAttack: this.dummyAttack,
        infiniteEnergy: this.infiniteEnergy,
        cores: this.heroes[0]?.coreEffects.loadout ?? [],
        records: this.records,
      },
    };
    this.scene.restart(data);
  }

  private refreshTrainingSkin() {
    const hero = this.heroes[0];
    if (!hero) return;
    const skin = getHeroSkinDisplay(hero.def, hero.skinId);
    if (this.dojoTouch) {
      this.dojoTouch.select(hero.skinId);
      this.ultimatePreview.setText(skin.signature?.name ?? hero.def.skills.ultimate.name).setColor(hex(skin.light));
      return;
    }
    this.dojoPanel?.select(hero.def.id, hero.skinId, this.drillId);
    const skins = getUnlockedHeroSkins(hero.def.id);
    const number = skins.findIndex((choice) => choice.id === skin.skinId) + 1;
    this.skinButton?.setCaption(`SKIN ${number}/${skins.length} · ${skin.name} [F5]`).setAccent(skin.color);
    const ultimate = `U / I · ${hero.def.skills.ultimate.name}`;
    const signature = skin.signature ? `  ·  Tuyệt kỹ skin: ${skin.signature.name}` : "";
    this.ultimatePreview.setText(`${ultimate}${signature}`).setColor(hex(skin.light));
  }

  private primeUltimate() {
    const hero = this.heroes[0];
    if (!hero || hero.dead || this.coreSelectorOpen) return;
    hero.energy = 100;
    hero.cooldowns.ultimate = 0;
  }

  private updateShortcutText() {
    this.dojoTouch?.syncOptions(this.dummyAttack, this.infiniteEnergy);
    this.shortcutText?.setText(
      `[F1] Quái đánh: ${this.dummyAttack ? "BẬT" : "TẮT"}  ·  [F2] Vô hạn NL: ${this.infiniteEnergy ? "BẬT" : "TẮT"}`,
    );
  }

  private openQuickCoreSelector() {
    if (this.coreSelectorOpen) {
      this.closeCoreSelector();
      return;
    }
    this.coreSelectorOpen = true;
    setTouchOverlayHidden(true);
    this.scene.setVisible(false, "ui");
    sfx.confirm();

    const root = this.add.container(0, 0).setDepth(200);
    root.add(this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x02070d, 0.88).setInteractive());
    root.add(text(this, GAME_WIDTH / 2, 30, "CHỌN LÕI GIÁP THỬ NGHIỆM", 28, "#ffe45c", "900").setOrigin(0.5));
    root.add(text(this, GAME_WIDTH / 2, 58, "Chạm thẻ để lắp hoặc tháo   ·   Dùng nút Tăng để thử cấp II và III", 14, "#9fb8cc", "700").setOrigin(0.5));

    const hero = this.heroes[0];
    const choices = [...heroCores(hero.def.id), ...ARMOR_CORES];

    const perPage = 18;
    const pages = Math.ceil(choices.length / perPage);
    choices.slice(this.corePage * perPage, (this.corePage + 1) * perPage).forEach((core, i) => {
      const col = i % 6;
      const row = Math.floor(i / 6);
      const x = 127 + col * 205;
      const y = 152 + row * 158;
      const rColor = RARITY_COLORS[core.rarity];
      const rank = hero.coreEffects.rank(core.id);
      const isEquipped = rank !== undefined;
      const next = rank && nextCoreRank(rank);

      const card = this.add.container(x, y);
      const bg = this.add
        .rectangle(0, 0, 195, 144, isEquipped ? 0x14324c : 0x0a1a2c, 0.95)
        .setStrokeStyle(isEquipped ? 3 : 1.5, rColor.main, isEquipped ? 1 : 0.6)
        .setInteractive({ useHandCursor: true });

      const icon = this.add.image(-63, -45, coreArtKey(core)).setDisplaySize(49, 49);
      const family = CORE_FAMILIES[core.tags[0]];
      const name = text(this, -34, -53, core.name, 12, "#ffffff", "900").setOrigin(0, 0.5).setWordWrapWidth(119);
      const tag = core.signature ? `Lõi riêng · ${core.signature.slot === "skill1" ? "K" : "L"}` : family.name;
      const tags = text(this, -34, -29, tag, 11, hex(family.color), "800").setOrigin(0, 0.5);
      const desc = this.add
        .text(0, 10, coreRankText(core, rank ?? 1), {
          fontFamily: FONT,
          fontSize: "11px",
          color: "#c8dcea",
          align: "center",
          wordWrap: { width: 175 },
          lineSpacing: 2,
        })
        .setOrigin(0.5);
      bg.on("pointerdown", () => {
        if (isEquipped) hero.coreEffects.replaceLoadout(hero.coreEffects.loadout.filter((entry) => entry.core !== core));
        else {
          hero.coreEffects.equip(core);
          hero.coreEffects.showInstall(core);
          sfx.coreInstall();
        }
        this.closeCoreSelector();
        this.openQuickCoreSelector();
      });

      card.add([bg, icon, name, tags, desc]);
      if (rank && next) {
        card.add(new Button(this, 0, 54, 154, 26, `Cấp ${CORE_RANK_LABEL[rank]}  →  Tăng ${CORE_RANK_LABEL[next]}`, () => {
          if (!hero.coreEffects.upgrade(core)) return;
          hero.coreEffects.showInstall(core, next);
          sfx.coreInstall(next);
          this.closeCoreSelector();
          this.openQuickCoreSelector();
        }, 0xffd58d, true));
      } else {
        card.add(text(this, 0, 55, rank ? "ĐÃ THỨC TỈNH · CẤP III" : "+ LẮP VÀO", 11, rank ? "#ffe45c" : "#18e6ff", "900").setOrigin(0.5));
      }
      root.add(card);
    });

    const changePage = (offset: number) => {
      this.corePage = (this.corePage + offset + pages) % pages;
      this.closeCoreSelector();
      this.openQuickCoreSelector();
    };
    root.add([
      new Button(this, 420, 668, 180, 44, "‹ Trang trước", () => changePage(-1)),
      new Button(this, 860, 668, 180, 44, "Trang sau ›", () => changePage(1)),
      new Button(this, GAME_WIDTH / 2, 668, 180, 44, isMobileUi() ? "Đóng" : "Đóng (Esc)", () => this.closeCoreSelector()),
      text(this, 76, 666, `Trang ${this.corePage + 1}/${pages}  ·  ${hero.equippedCores.length} lõi đã lắp`, 14, "#a9bed0", "700").setOrigin(0, 0.5),
    ]);

    const showInHud = (object: Phaser.GameObjects.GameObject) => {
      object.cameraFilter &= ~this.dojoCamera.id;
      if (object instanceof Phaser.GameObjects.Container) object.list.forEach(showInHud);
    };
    this.dojoHud.add(root);
    showInHud(root);
    this.coreModal = root;
  }

  private closeCoreSelector() {
    this.coreModal?.destroy();
    this.coreModal = undefined;
    this.coreSelectorOpen = false;
    setTouchOverlayHidden(false);
    this.scene.setVisible(true, "ui");
  }

  private recordKey() {
    const hero = this.heroes[0];
    return `${hero.def.id}/${hero.skinId}`;
  }

  override dealDamage(attacker: Actor | undefined, target: Actor, hit: Hit): number {
    const startsCombo = this.combo === 0;
    const dealt = super.dealDamage(attacker, target, hit);
    if (dealt > 0 && target === this.dummy) {
      if (startsCombo) this.currentComboDamage = 0;
      const now = this.time.now;
      this.recentHits.push({ time: now, damage: dealt });
      this.currentComboDamage += dealt;
      if (this.currentComboDamage > this.maxComboDamage) {
        this.maxComboDamage = this.currentComboDamage;
        this.records.set(this.recordKey(), this.maxComboDamage);
      }
    }
    return dealt;
  }

  override update(time: number, deltaMs: number) {
    if (this.dojoTouch?.isOpen) return;
    super.update(time, deltaMs);
    const real = Math.min(deltaMs / 1000, 1 / 30);
    const hero = this.heroes[0];

    // 1. Infinite Energy
    if (this.infiniteEnergy && hero) {
      hero.energy = 100;
    }

    // 2. Dummy Maintenance
    if (this.dummy) {
      // Dummy never dies
      if (this.dummy.hp < 50000) {
        this.dummy.hp = 99999;
      }
      // Rapid posture recovery for parry practice
      if (this.dummy.isBroken() && this.dummy.brokenTimer < 1.0) {
        this.dummy.brokenTimer = 0;
        this.dummy.posture = this.dummy.maxPosture;
      }

      if (this.dummyAttack && hero && !hero.dead) this.updateDummyAttack(this.dummy, hero.x, real);
      else if (this.strike) {
        this.strike = undefined;
        this.warning.clear();
      }
    }

    // 3. Rolling DPS Calculation (3-second window)
    const cutoff = time - 3000;
    this.recentHits = this.recentHits.filter((h) => h.time >= cutoff);
    const sum = this.recentHits.reduce((acc, h) => acc + h.damage, 0);
    this.rollingDPS = Math.round(sum / 3.0);

    // Combo streak check
    if (this.combo < this.lastCombo && this.combo === 0) {
      this.currentComboDamage = 0;
    }
    this.lastCombo = this.combo;

    // 4. Update HUD only when text changes (avoids 60Hz Canvas re-rasterization)
    const dpsStr = `DPS  ${this.rollingDPS}`;
    if (this.dpsText && this.dpsText.text !== dpsStr) {
      this.dpsText.setText(dpsStr);
    }
    const combo = Math.round(this.currentComboDamage);
    const record = Math.round(this.maxComboDamage);
    const statusStr = this.dojoTouch ? `Combo  ${combo}\nKỷ lục  ${record}` : `Sát thương combo  ${combo}\nKỷ lục bộ này  ${record}`;
    if (this.statusText && this.statusText.text !== statusStr) {
      this.statusText.setText(statusStr);
    }
  }

  private updateDummyAttack(dummy: Enemy, heroX: number, dt: number) {
    if (!this.strike) {
      this.dummyAttackTimer -= dt;
      if (this.dummyAttackTimer > 0) return;
      const direction = Math.sign(heroX - dummy.x) || 1;
      this.strike = { direction, remaining: STRIKE_DELAY };
      dummy.facing = direction;
      sfx.warn();
    }
    const { direction } = this.strike;
    this.strike.remaining -= dt;
    const progress = Phaser.Math.Clamp(1 - this.strike.remaining / STRIKE_DELAY, 0, 1);
    const width = 160;
    const height = 120;
    const x = dummy.x - (direction > 0 ? 20 : 140);
    const y = dummy.y - height;
    const g = this.warning.clear();
    if (progress < 1) {
      g.fillStyle(0xe8574e, 0.09 + progress * 0.16).fillRect(x, y, width, height);
      g.lineStyle(1.4, 0xffae86, 0.52 + 0.4 * progress).strokeRect(x, y, width, height);
      g.fillStyle(0xffae86, 0.88).fillRect(x, y + height + 4, progress * width, 3);
      return;
    }
    this.strike = undefined;
    this.dummyAttackTimer = 2.05;
    this.fx.shockRing(x + width / 2, y + height / 2, 62, 0xff9972, 245);
    this.enemyAttack(dummy, new Phaser.Geom.Rectangle(x, y, width, height), {
      damage: 15, dir: direction, knock: 300, color: 0xff846a,
    });
  }

  private toMenu() {
    this.scene.stop("ui");
    setSceneFlag("menu");
    this.scene.start("menu");
  }
}
