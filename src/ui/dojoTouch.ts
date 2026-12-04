import { hex } from "../config/constants";
import { SIGNATURE_SKINS, type ArmorSkinId } from "../config/heroes";
import { setTouchOverlayHidden } from "../systems/controls";
import { DOJO_DRILLS, type DojoDrill } from "./dojoPanel";

type DojoActions = {
  kit: (index: number) => void;
  drill: (id: DojoDrill) => void;
  skin: () => void;
  charge: () => void;
  dummy: () => void;
  dummyAttack: () => void;
  energy: () => void;
  cores: () => void;
  reset: () => void;
  menu: () => void;
};

export class DojoTouch {
  private readonly dock = document.getElementById("dojoTouchDock")!;
  private readonly settings = document.getElementById("dojoTouchSettings")!;
  private readonly trigger: HTMLButtonElement;
  private readonly kitButtons: HTMLButtonElement[];
  private readonly dummyAttack: HTMLButtonElement;
  private readonly energy: HTMLButtonElement;

  constructor(currentDrill: DojoDrill, actions: DojoActions) {
    const targetDisabled = currentDrill === "movement" ? "disabled" : "";
    this.dock.innerHTML = `
      ${SIGNATURE_SKINS.map((skin, i) => `
        <button type="button" class="ml-mini-btn" data-dojo-kit="${i}" aria-pressed="false" style="--ml-accent:${hex(skin.color)}">${skin.name}</button>
      `).join("")}
      <button type="button" class="ml-mini-btn" data-dojo-open aria-haspopup="dialog">Tùy chọn</button>
    `;
    this.settings.innerHTML = `
      <div class="ml-sheet dojo-sheet" role="dialog" aria-modal="true" aria-labelledby="dojo-settings-title">
        <div class="ml-sheet-head">
          <h2 id="dojo-settings-title">Võ đường</h2>
          <button type="button" class="ml-close-btn">Đóng</button>
        </div>
        <div class="ml-sheet-body">
          <h3>Bài tập</h3>
          <div class="ml-shortcuts">
            ${DOJO_DRILLS.map((drill) => `
              <button type="button" class="ml-top-btn" data-dojo-drill="${drill.id}" aria-pressed="${drill.id === currentDrill}">${drill.name}</button>
            `).join("")}
          </div>
          <h3>Thiết lập</h3>
          <div class="ml-shortcuts">
            <button type="button" class="ml-top-btn" data-dojo-option="skin">Đổi skin</button>
            <button type="button" class="ml-top-btn" data-dojo-option="charge">Nạp tuyệt kỹ</button>
            <button type="button" class="ml-top-btn" data-dojo-option="dummy" ${targetDisabled}>Đổi bia tập</button>
            <button type="button" class="ml-top-btn" data-dojo-option="dummyAttack" ${targetDisabled}>Bia tập tấn công</button>
            <button type="button" class="ml-top-btn" data-dojo-option="energy">Vô hạn năng lượng</button>
            <button type="button" class="ml-top-btn" data-dojo-option="cores">Lắp lõi giáp</button>
            <button type="button" class="ml-top-btn" data-dojo-option="reset">Đặt lại lượt</button>
            <button type="button" class="ml-top-btn" data-dojo-option="menu">Về sảnh</button>
          </div>
        </div>
      </div>
    `;
    this.trigger = this.dock.querySelector<HTMLButtonElement>("[data-dojo-open]")!;
    this.kitButtons = Array.from(this.dock.querySelectorAll<HTMLButtonElement>("[data-dojo-kit]"));
    const closeButton = this.settings.querySelector<HTMLButtonElement>(".ml-close-btn")!;
    this.trigger.addEventListener("click", () => {
      setTouchOverlayHidden(true);
      this.settings.classList.add("is-open");
      this.settings.removeAttribute("aria-hidden");
      closeButton.focus({ preventScroll: true });
    });
    closeButton.addEventListener("click", () => this.close());
    this.kitButtons.forEach((button, i) => button.addEventListener("click", () => actions.kit(i)));
    DOJO_DRILLS.forEach(({ id }) => {
      this.settings.querySelector(`[data-dojo-drill="${id}"]`)!.addEventListener("click", () => {
        this.close();
        actions.drill(id);
      });
    });
    const options = this.settings.querySelectorAll<HTMLButtonElement>("[data-dojo-option]");
    this.dummyAttack = this.settings.querySelector<HTMLButtonElement>('[data-dojo-option="dummyAttack"]')!;
    this.energy = this.settings.querySelector<HTMLButtonElement>('[data-dojo-option="energy"]')!;
    options.forEach((button) => {
      const key = button.dataset.dojoOption as Exclude<keyof DojoActions, "kit" | "drill">;
      button.addEventListener("click", () => {
        if (button !== this.dummyAttack && button !== this.energy) this.close();
        actions[key]();
      });
    });
  }

  get isOpen() {
    return this.settings.classList.contains("is-open");
  }

  select(skinId: ArmorSkinId) {
    this.kitButtons.forEach((button, i) => button.setAttribute("aria-pressed", String(SIGNATURE_SKINS[i].id === skinId)));
  }

  syncOptions(dummyAttack: boolean, infiniteEnergy: boolean) {
    this.dummyAttack.setAttribute("aria-pressed", String(dummyAttack));
    this.energy.setAttribute("aria-pressed", String(infiniteEnergy));
  }

  close() {
    if (!this.isOpen) return;
    this.settings.classList.remove("is-open");
    this.settings.setAttribute("aria-hidden", "true");
    setTouchOverlayHidden(false);
    this.trigger.focus({ preventScroll: true });
  }

  destroy() {
    this.settings.classList.remove("is-open");
    this.settings.setAttribute("aria-hidden", "true");
    this.settings.replaceChildren();
    this.dock.replaceChildren();
  }
}
