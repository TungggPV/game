import { CAMPAIGN_BOSSES, CAMPAIGN_BOSS_DIFFICULTIES, CAMPAIGN_BOSS_ORDER, type CampaignBossDifficulty, type CampaignBossId } from "../config/campaignBosses";
import { hex } from "../config/constants";
import { EQUIPMENT_MATERIALS } from "../config/equipment";
import { getHeroSkinDisplay, getSelectedSkin, type HeroDef } from "../config/heroes";
import { loadProgress } from "../systems/progress";
import { sfx } from "../systems/sfx";
import { openPlayerPanel } from "./playerPanel";

export type CampaignBossSelection = { id: CampaignBossId; difficulty: CampaignBossDifficulty };

export function openCampaignBossPanel(
  hero: HeroDef,
  launch: (selection: CampaignBossSelection) => void,
  initial?: Partial<CampaignBossSelection>,
) {
  let id = initial?.id ?? CAMPAIGN_BOSS_ORDER[0];
  let difficulty = initial?.difficulty ?? "normal";
  const { campaignBossRewards } = loadProgress();
  const skin = getHeroSkinDisplay(hero, getSelectedSkin(hero.id));
  const dialog = document.createElement("dialog");
  dialog.className = "player-dialog campaign-boss-dialog";
  dialog.setAttribute("aria-labelledby", "campaign-boss-heading");
  dialog.innerHTML = `
    <header class="player-header">
      <div><h2 id="campaign-boss-heading">Boss Chiến dịch</h2><small>${hero.name} · ${skin.name}</small></div>
      <button type="button" class="player-button" data-campaign-close>Đóng</button>
    </header>
    <div class="player-body campaign-boss-body">
      <div class="campaign-boss-roster" role="group" aria-label="Chọn boss">
        ${CAMPAIGN_BOSS_ORDER.map((bossId) => {
          const boss = CAMPAIGN_BOSSES[bossId];
          const art = boss.rule === "ordered" ? "aegis" : boss.enemy.type;
          return `<button type="button" data-campaign-boss="${bossId}" aria-pressed="false" style="--boss-color:${hex(boss.palette.main)}">
            <img src="/assets/rift/enemies/${art}.webp" alt=""><span>${boss.enemy.name}</span>
          </button>`;
        }).join("")}
      </div>
      <div class="campaign-boss-levels" role="group" aria-label="Độ khó boss">
        ${Object.entries(CAMPAIGN_BOSS_DIFFICULTIES).map(([key, rules]) =>
          `<button type="button" class="player-button" data-campaign-difficulty="${key}" aria-pressed="false" style="--boss-color:${hex(rules.color)}">${rules.name}</button>`,
        ).join("")}
      </div>
      <div class="campaign-boss-info" aria-live="polite"></div>
    </div>
    <footer class="campaign-boss-actions">
      <button type="button" class="player-button" data-campaign-craft>Xem công thức rèn</button>
      <button type="button" class="player-button" data-campaign-start>Đấu boss</button>
    </footer>
  `;
  const bossButtons = dialog.querySelectorAll<HTMLButtonElement>("[data-campaign-boss]");
  const levelButtons = dialog.querySelectorAll<HTMLButtonElement>("[data-campaign-difficulty]");
  const info = dialog.querySelector<HTMLElement>(".campaign-boss-info")!;
  const start = dialog.querySelector<HTMLButtonElement>("[data-campaign-start]")!;
  const render = () => {
    const { nightmare, moves } = CAMPAIGN_BOSSES[id].response;
    const rules = CAMPAIGN_BOSS_DIFFICULTIES[difficulty];
    const harder = difficulty === "nightmare";
    const claimed = campaignBossRewards[id]?.[difficulty];
    const hpBonus = Math.round((rules.hp - 1) * 100);
    const damageBonus = Math.round((rules.damage - 1) * 100);
    bossButtons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.campaignBoss === id)));
    levelButtons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.campaignDifficulty === difficulty)));
    const firstPrize = claimed ? "Đã nhận thưởng đầu" : `Thắng lần đầu · ${rules.coins} xu${harder ? ` + ${nightmare.pieces}× ${EQUIPMENT_MATERIALS[nightmare.part].name}` : ""}`;
    info.style.setProperty("--boss-color", hex(rules.color));
    start.style.setProperty("--boss-color", hex(rules.color));
    info.innerHTML = `
      <strong>${harder ? nightmare.move.name : moves.map((move) => move.name).join(" → ")}</strong>
      <p class="campaign-boss-reward">${harder ? `Mỗi trận thắng · 1× ${EQUIPMENT_MATERIALS[id].name} · ` : ""}${firstPrize}</p>
      <p>${harder ? `${nightmare.tip} Boss có thêm ${hpBonus}% máu và ${damageBonus}% sát thương.` : "Boss phản công hai nhịp sau khi bị ngắt tuyệt kỹ."}</p>
    `;
  };
  bossButtons.forEach((button) => button.addEventListener("click", () => {
    id = button.dataset.campaignBoss as CampaignBossId;
    sfx.select();
    render();
  }));
  levelButtons.forEach((button) => button.addEventListener("click", () => {
    difficulty = button.dataset.campaignDifficulty as CampaignBossDifficulty;
    sfx.select();
    render();
  }));
  start.addEventListener("click", () => {
    dialog.close();
    launch({ id, difficulty });
  });
  dialog.querySelector("[data-campaign-close]")?.addEventListener("click", () => dialog.close());
  dialog.querySelector("[data-campaign-craft]")?.addEventListener("click", () => {
    dialog.close();
    openPlayerPanel("craft");
  });
  dialog.addEventListener("keydown", (event) => event.stopPropagation());
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog);
  render();
  dialog.showModal();
  return dialog;
}
