import Phaser from "phaser";
import { GAME_HEIGHT, GAME_WIDTH, hex } from "../config/constants";
import { STAGES } from "../config/content";
import { heroById } from "../config/heroes";
import { OPERATION_BOSSES } from "../config/operationBosses";
import { FIELD_CONTRACTS, MEDALS, OPERATIONS, OPERATION_DIFFICULTIES, operationById, parseOperationDifficulty, type OperationDifficulty, type OperationId } from "../config/operations";
import { setSceneFlag } from "../systems/controls";
import { music } from "../systems/music";
import { claimFieldContract, getOperationRecord, loadProgress } from "../systems/progress";
import { coreArtKey, heroCores, type ArmorCore } from "../systems/armorCores";
import { sfx } from "../systems/sfx";
import { Button, text } from "../ui/widgets";

const CYAN = 0x76e6e8;
const MUTED = "#aebfcb";

export type DispatchData = { heroId?: string; operationId?: OperationId; difficulty?: OperationDifficulty; contracts?: boolean; starter?: string };

export class DispatchScene extends Phaser.Scene {
  private heroId = "nova_blade";
  private selected: OperationId = "signal";
  private difficulty: OperationDifficulty = "normal";
  private starter?: ArmorCore;
  private contracts = false;
  private content?: Phaser.GameObjects.Container;
  private balance!: Phaser.GameObjects.Text;
  private missionsTab!: Button;
  private contractsTab!: Button;
  private keyboardHint!: Phaser.GameObjects.Text;
  private leaving = false;

  constructor() { super("dispatch"); }

  init(data?: DispatchData) {
    this.heroId = heroById(data?.heroId ?? "nova_blade").id;
    this.selected = operationById(data?.operationId).id;
    this.difficulty = parseOperationDifficulty(data?.difficulty);
    const starters = heroCores(this.heroId);
    this.starter = starters.find((core) => core.id === data?.starter) ?? starters[0];
    this.contracts = data?.contracts ?? false;
    this.content = undefined;
    this.leaving = false;
  }

  create() {
    setSceneFlag("menu");
    music.start("menu");
    const key = this.textures.exists("dispatch_backdrop") ? "dispatch_backdrop" : "lobby_hangar";
    const art = this.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, key);
    art.setScale(Math.max(GAME_WIDTH / art.width, GAME_HEIGHT / art.height));
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x050d17, 0.4).setOrigin(0);
    this.add.graphics().fillGradientStyle(0x070e18, 0x070e18, 0x070e18, 0x070e18, 0.98, 0.38, 0.86, 0.14).fillRect(0, 0, GAME_WIDTH, 142);
    this.add.rectangle(0, 637, GAME_WIDTH, 83, 0x070e18, 0.92).setOrigin(0);
    this.add.rectangle(48, 141, 1184, 1, CYAN, 0.4).setOrigin(0);
    this.add.rectangle(48, 141, 94, 2, CYAN, 0.9).setOrigin(0);

    text(this, 48, 29, "ĐIỀU PHỐI VÀNH ĐAI", 40, "#f3fbff", "900");
    const hero = heroById(this.heroId);
    text(this, 50, 84, `Chiến binh  ·  ${hero.name}`, 16, hex(hero.color), "700");
    this.balance = text(this, 1232, 38, "", 26, "#ffd28a", "900").setOrigin(1, 0);
    this.missionsTab = new Button(this, 143, 171, 190, 42, "Đột kích", () => this.setTab(false), CYAN, true);
    this.contractsTab = new Button(this, 343, 171, 190, 42, "Hợp đồng", () => this.setTab(true), CYAN, true);
    new Button(this, 135, 675, 174, 42, "Về sảnh", () => this.leave("menu"), CYAN, true);
    new Button(this, 1145, 675, 174, 42, "Xưởng Giáp", () => this.leave("workshop"), 0xffc477, true);
    this.keyboardHint = text(this, 640, 674, "", 13, MUTED, "600").setOrigin(0.5);
    this.keyboardHint.setVisible(!window.matchMedia("(pointer: coarse)").matches);
    this.renderContent();
    this.cameras.main.fadeIn(220, 5, 13, 23);

    const keyboard = this.input.keyboard;
    keyboard?.on("keydown", this.onKey, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => keyboard?.off("keydown", this.onKey, this));
  }

  private onKey(event: KeyboardEvent) {
    if (event.repeat || this.leaving) return;
    if (event.code === "Escape") this.leave("menu");
    else if (event.code === "Enter" && !this.contracts) this.launch();
    else if (!this.contracts) {
      const index = ["Digit1", "Digit2", "Digit3"].indexOf(event.code);
      if (index >= 0) this.select(OPERATIONS[index].id);
      if (event.code === "KeyT") this.selectDifficulty("normal");
      if (event.code === "KeyN") this.selectDifficulty("nightmare");
      if (event.code === "KeyC") this.cycleStarter();
    }
  }

  private setTab(contracts: boolean) {
    this.contracts = contracts;
    this.renderContent();
  }

  private select(id: OperationId) {
    this.selected = id;
    this.renderContent();
  }

  private selectDifficulty(difficulty: OperationDifficulty) {
    if (this.difficulty === difficulty) return;
    this.difficulty = difficulty;
    this.renderContent();
  }

  private cycleStarter() {
    const options = heroCores(this.heroId);
    if (!options.length) return;
    const index = options.findIndex((core) => core.id === this.starter?.id);
    this.starter = options[(index + 1) % options.length];
    this.renderContent();
  }

  private renderContent() {
    this.content?.destroy();
    const progress = loadProgress();
    this.balance.setText(`${progress.coins.toLocaleString("vi-VN")} XU`);
    const available = FIELD_CONTRACTS.filter((contract) =>
      !progress.claimedContracts.includes(contract.id) && progress.fieldStats[contract.metric] >= contract.target,
    ).length;
    this.missionsTab.setSelected(!this.contracts);
    this.contractsTab.setSelected(this.contracts).setCaption(available ? `Hợp đồng · ${available}` : "Hợp đồng");
    this.keyboardHint.setText(this.contracts ? "Esc  Về sảnh" : "1–3  Chọn nhiệm vụ    ·    T / N  Độ khó    ·    Enter  Xuất kích    ·    Esc  Về sảnh");
    this.content = this.add.container();
    if (this.contracts) this.renderContracts(this.content, progress);
    else this.renderMissions(this.content, progress);
  }

  private renderMissions(root: Phaser.GameObjects.Container, progress: ReturnType<typeof loadProgress>) {
    const selected = operationById(this.selected);
    const boss = OPERATION_BOSSES[selected.id];
    const rules = OPERATION_DIFFICULTIES[this.difficulty];
    const reward = selected.rewards[this.difficulty];
    const nightmare = this.difficulty === "nightmare";
    const record = getOperationRecord(progress, selected.id, this.difficulty);
    const accent = nightmare ? rules.color : selected.color;
    root.add([
      new Button(this, 531, 171, 154, 42, "Thường", () => this.selectDifficulty("normal"), CYAN, true).setSelected(!nightmare),
      new Button(this, 695, 171, 154, 42, "Ác Mộng", () => this.selectDifficulty("nightmare"), OPERATION_DIFFICULTIES.nightmare.color, true).setSelected(nightmare),
      text(this, 800, 171, nightmare ? "Boss ra đòn nhanh hơn · Pha cuối có 3 nhịp" : "Pha cuối có 2 nhịp báo đòn", 14, hex(accent), "700").setOrigin(0, 0.5),
    ]);
    const list = OPERATIONS.map((operation, i) => {
      const button = new Button(this, 233, 245 + i * 107, 374, 65, operation.name, () => this.select(operation.id), operation.color, true);
      button.setSelected(operation.id === selected.id);
      const stats = getOperationRecord(progress, operation.id, this.difficulty);
      const status = stats ? `${MEDALS[stats.medal].name}  ·  ${stats.bestTime}s  ·  ${stats.clears} lần` : "Chưa hoàn thành";
      root.add(text(this, 55, 283 + i * 107, `${i + 1}   ${operation.location}   ·   ${status}`, 12, MUTED, "700"));
      return button;
    });
    root.add(list);
    const starter = this.starter;
    if (starter?.signature) {
      const key = coreArtKey(starter);
      const slot = starter.signature.slot === "skill1" ? "K" : "L";
      root.add(text(this, 53, 542, "LÕI XUẤT KÍCH · CẤP I", 12, "#bbcad6", "800").setLetterSpacing(1.1));
      const button = new Button(this, 233, 586, 374, 48, `${starter.name}  ·  ${slot}   ↻`, () => this.cycleStarter(), accent, true);
      const icon = this.textures.exists(key) ? this.add.image(-154, 0, key).setDisplaySize(38, 38) : undefined;
      if (icon) button.add(icon);
      root.add(button);
      root.add(text(this, 57, 615, "Chọn lõi ở đây, tăng cấp tại trạm trước boss.", 12, MUTED, "700"));
    }
    const x = 454;
    const y = 213;
    root.add(this.add.rectangle(x, y, 778, 399, 0x0b1522, 0.96).setOrigin(0).setStrokeStyle(1, accent, 0.62));
    const preview = this.add.image(x + 389, y + 67, STAGES[selected.stageIndex].background);
    const scale = 778 / preview.width;
    const cropHeight = 134 / scale;
    preview.setCrop(0, (preview.height - cropHeight) * 0.44, preview.width, cropHeight).setScale(scale).setOrigin(0.5, 0);
    preview.y -= (preview.height - cropHeight) * 0.44 * scale + 67;
    root.add(preview);
    root.add(this.add.rectangle(x, y, 778, 134, 0x06101b, 0.4).setOrigin(0));
    root.add(this.add.rectangle(x, y + 134, 778, 2, accent, 0.75).setOrigin(0));
    root.add(text(this, x + 26, y + 27, selected.location, 13, hex(selected.color), "900").setLetterSpacing(2));
    root.add(text(this, x + 26, y + 59, selected.name, 34, "#f5fbff", "900"));
    if (this.textures.exists(boss.enemy.sprite)) {
      const art = this.add.image(x + 629, y + 366, boss.enemy.sprite).setOrigin(0.5, 1);
      art.setScale(Math.min(245 / art.width, 194 / art.height));
      root.add(this.add.ellipse(x + 629, y + 364, 237, 21, boss.palette.main, 0.12).setStrokeStyle(1, boss.palette.main, 0.42));
      root.add(art);
    }
    const description = text(this, x + 26, y + 156, selected.description, 19, "#dbe9f2", "700");
    description.setWordWrapWidth(465, true);
    root.add(description);
    root.add(text(this, x + 26, y + 216, `${selected.seconds - rules.secondsOff}s  ·  ${reward.coins} xu khi rút lui`, 16, hex(accent), "900"));
    root.add(text(this, x + 26, y + 247, `Pha cuối  ·  ${boss.signature.name}`, 15, "#dfebf6", "700"));
    const trophyStatus = record?.trophy ? "Đã sưu tầm" : `Thưởng lần đầu +${reward.firstClearCoins} xu`;
    root.add(this.add.star(x + 37, y + 286, 4, 4, 10, accent, 0.9));
    root.add(text(this, x + 55, y + 277, `${reward.name}  ·  ${trophyStatus}`, 15, "#ffd695", "800"));
    root.add(new Button(this, x + 146, y + 343, 242, 56, "XUẤT KÍCH", () => this.launch(), accent).setSelected(true));
    root.add(text(this, x + 286, y + 337, "Vàng ≥ 50% giờ · Bạc ≥ 25%", 12, MUTED, "700"));
  }

  private renderContracts(root: Phaser.GameObjects.Container, progress: ReturnType<typeof loadProgress>) {
    for (const [i, contract] of FIELD_CONTRACTS.entries()) {
      const x = 48 + (i % 2) * 600;
      const y = 213 + Math.floor(i / 2) * 192;
      const count = Math.min(contract.target, progress.fieldStats[contract.metric]);
      const claimed = progress.claimedContracts.includes(contract.id);
      const ready = !claimed && count >= contract.target;
      const accent = ready ? 0xffc477 : CYAN;
      root.add(this.add.rectangle(x, y, 584, 178, 0x0b1522, 0.96).setOrigin(0).setStrokeStyle(1, accent, 0.46));
      root.add(text(this, x + 19, y + 14, contract.name, 22, "#f3fbff", "900"));
      root.add(text(this, x + 19, y + 53, contract.description, 15, MUTED, "600"));
      root.add(this.add.rectangle(x + 20, y + 94, 360, 6, 0x2c3a49).setOrigin(0));
      root.add(this.add.rectangle(x + 20, y + 94, 360 * count / contract.target, 6, accent).setOrigin(0));
      root.add(text(this, x + 20, y + 114, `${count}/${contract.target}  ·  ${contract.reward} xu`, 14, hex(accent), "900"));
      if (ready) {
        root.add(new Button(this, x + 483, y + 134, 164, 44, "Nhận thưởng", () => {
          if (claimFieldContract(contract.id)) this.renderContent();
        }, accent).setSelected(true));
      } else {
        root.add(text(this, x + 493, y + 134, claimed ? "Đã nhận" : "Đang làm", 14, MUTED).setOrigin(0.5));
      }
    }
    root.add(text(this, 50, 603, "Tiến độ được ghi khi kết thúc trận PvE. Xu dùng để nâng cấp giáp.", 14, "#d3e1e9", "600"));
  }

  private launch() {
    if (this.leaving) return;
    this.leaving = true;
    sfx.unlock();
    setSceneFlag("game");
    this.scene.start("game", {
      mode: "operation", heroes: [this.heroId], operationId: this.selected,
      operationDifficulty: this.difficulty, operationStarter: this.starter?.id,
    });
  }

  private leave(next: "menu" | "workshop") {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start(next, next === "workshop" ? {
      dispatch: { heroId: this.heroId, operationId: this.selected, difficulty: this.difficulty, contracts: this.contracts, starter: this.starter?.id },
    } : undefined);
  }
}
