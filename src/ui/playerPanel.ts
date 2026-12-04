import {
  BOSS_SET_RESONANCE, BOSS_SET_ULTIMATES, CAMPAIGN_LEGENDARY_ITEMS, DAILY_SUPPLY, EQUIPMENT_CATALOG, EQUIPMENT_MATERIALS, EQUIPMENT_RARITIES, EQUIPMENT_SETS, EQUIPMENT_SLOTS,
  LEGENDARY_ITEMS, LEGENDARY_UPGRADES, MAX_EQUIPMENT_LEVEL, canCraftEquipment, canUpgradeLegendary,
  bossSetPieces, equipmentBonus, equipmentCost, equipmentRecipe, equipmentSalvage, equipmentSetCounts, hasBossSetEquipped,
  nextLegendaryRank, supplyDay, type Equipment, type EquipmentItem, type EquipmentMaterial, type EquipmentSet, type GearAction, type LegendaryRecipe,
  SET_LEGENDARY_ITEMS,
} from "../config/equipment";
import { parseCampaignBoss } from "../config/campaignBosses";
import { getHeroSkins, HEROES, skinUnlockGoal } from "../config/heroes";
import {
  accountView, authenticateAccount, getPlayers, onAccountChanged, resolveSaveConflict,
  retryAccountSession, setPlayerStatus, signOut, syncProgress, updatePassword, updatePlayerProfile,
} from "../systems/account";
import { changeEquipment, claimDailySupply, craftEquipment, dismantleEquipment, equipBossSet, heroUnlockGoal, loadProgress, upgradeLegendary } from "../systems/progress";
import { sfx } from "../systems/sfx";

type Panel = "shop" | "inventory" | "craft" | "sets" | "account" | "admin";
const SET_IDS = Object.keys(EQUIPMENT_SETS) as EquipmentSet[];
const SCORE = new Intl.NumberFormat("vi-VN");
const SYNC_LABEL = {
  guest: "", checking: "Đang kiểm tra tài khoản…", saved: "Đã đồng bộ",
  pending: "Đang lưu thay đổi…", offline: "Đã lưu trên thiết bị · Chưa đồng bộ", conflict: "Có hai bản lưu khác nhau",
} as const;

let dialog: HTMLDialogElement | undefined;
let body: HTMLElement;
let section: Panel = "shop";
let afterClose: (() => void) | undefined;
let lastUsername: string | undefined;
let busy = false;
let pendingSalvage: string | undefined;
let loginGate = false;
let lastGateStatus = "";

const button = (caption: string, action: string, highlight = false, disabled = false) =>
  `<button type="button" class="player-button${highlight ? " is-primary" : ""}" data-player-action="${action}"${disabled ? " disabled" : ""}>${caption}</button>`;

function ensureDialog() {
  if (dialog) return dialog;
  dialog = document.createElement("dialog");
  dialog.className = "player-dialog";
  dialog.setAttribute("aria-labelledby", "player-panel-title");
  dialog.innerHTML = `
    <header class="player-header">
      <h2 id="player-panel-title"></h2>
      <button type="button" class="player-button" data-player-action="close">Đóng</button>
    </header>
    <div class="player-body"></div>
    <p class="player-message" role="status"></p>
  `;
  body = dialog.querySelector<HTMLElement>(".player-body")!;
  document.body.append(dialog);
  dialog.addEventListener("click", (event) => {
    const control = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-player-action]");
    if (control) handle(control.dataset.playerAction!);
  });
  dialog.addEventListener("submit", submit);
  dialog.addEventListener("keydown", (event) => event.stopPropagation());
  dialog.addEventListener("cancel", (event) => { if (loginGate) event.preventDefault(); });
  dialog.addEventListener("close", () => {
    busy = false;
    const callback = afterClose;
    afterClose = undefined;
    callback?.();
  });
  onAccountChanged(() => {
    if (!dialog?.open || section !== "account") return;
    const view = accountView();
    if (loginGate) {
      if (view.status !== lastGateStatus) render();
    } else if (view.user?.username !== lastUsername) render();
    else updateSync();
  });
  return dialog;
}

export function openLoginGate() {
  if (loginGate && dialog?.open) return;
  const element = ensureDialog();
  loginGate = true;
  element.classList.add("player-login-gate");
  element.querySelector<HTMLButtonElement>('[data-player-action="close"]')!.hidden = true;
  switchPanel("account");
  if (!element.open) element.showModal();
}

export function closeLoginGate() {
  if (!loginGate || !dialog) return;
  loginGate = false;
  dialog.classList.remove("player-login-gate");
  dialog.querySelector<HTMLButtonElement>('[data-player-action="close"]')!.hidden = false;
  dialog.close();
}

export function openPlayerPanel(panel: "shop" | "craft" | "sets" | "account", onClose?: () => void) {
  const el = ensureDialog();
  afterClose = onClose;
  switchPanel(panel);
  if (!el.open) el.showModal();
}

function message(text: string) {
  dialog!.querySelector(".player-message")!.textContent = text;
}

function switchPanel(panel: Panel) {
  section = panel;
  pendingSalvage = undefined;
  render();
  body.scrollTop = 0;
}

function render() {
  const title = {
    shop: "Cửa hàng trang bị", inventory: "Kho trang bị", craft: "Rèn trang bị Huyền thoại", sets: "Cộng hưởng bộ giáp",
    admin: "Quản trị người chơi", account: loginGate ? "Đăng nhập Hào Quang Giáp" : "Hồ sơ chiến binh",
  }[section];
  dialog!.querySelector("#player-panel-title")!.textContent = title;
  message("");
  if (section === "shop" || section === "inventory" || section === "craft" || section === "sets") renderGear();
  else if (section === "account") renderAccount();
  else {
    body.innerHTML = `
      ${button("← Tài khoản", "account")}
      <div class="player-list" aria-label="Danh sách tài khoản"></div>
      <div class="player-list-more"></div>
    `;
    void loadPlayers();
  }
}

function renderGear() {
  const { coins, equipment } = loadProgress();
  const sets = equipmentSetCounts(equipment);
  const today = supplyDay();
  const gear = section === "shop" ? EQUIPMENT_CATALOG.filter((item) => !("craft" in item))
    : EQUIPMENT_CATALOG.filter(({ id }) => equipment.owned[id]);
  const selected = Object.entries(EQUIPMENT_SLOTS).map(([slot, label]) => {
    const item = EQUIPMENT_CATALOG.find(({ id }) => id === equipment.equipped[slot as EquipmentItem["slot"]]);
    return `<div><small>${label}</small><strong>${item ? item.name : "Trống"}</strong></div>`;
  }).join("");
  body.innerHTML = `
    <div class="player-gear-top">
      <nav aria-label="Trang bị">
        ${button("Cửa hàng", "shop", section === "shop")}
        ${button("Kho đồ", "inventory", section === "inventory")}
        ${button("Chế tạo", "craft", section === "craft")}
        ${button("Bộ giáp", "sets", section === "sets")}
      </nav>
      <strong class="player-balance"><img src="/assets/items/credit_coin.png" alt="" /> ${SCORE.format(coins)} xu</strong>
    </div>
    ${section === "inventory" ? `<div class="player-loadout">${selected}</div>` : ""}
    ${section === "sets" ? `
      <p class="player-workshop-note">Lắp đủ ba món trên thẻ. Đánh trúng boss và kích hoạt hiệu ứng bộ giáp để tích Cộng hưởng. Khi đầy, nhấn O hoặc chạm nút Cộng hưởng để tung tuyệt kỹ.</p>
      <div class="player-gear-grid player-boss-sets">${SET_IDS.map((set) => bossSetCard(set, equipment)).join("")}</div>
    ` : `
    <div class="player-materials" aria-label="Nguyên liệu">
      ${(Object.keys(EQUIPMENT_MATERIALS) as EquipmentMaterial[]).filter((key) => !parseCampaignBoss(key) || (section === "inventory" && equipment.materials[key] > 0)).map((key) => {
        const { name, icon } = EQUIPMENT_MATERIALS[key];
        return `<span><img src="${icon}" alt="" /> ${name} <b>${SCORE.format(equipment.materials[key])}</b></span>`;
      }).join("")}
    </div>
    ${section === "craft" ? `
      <h3 class="player-craft-heading">Di vật Ác Mộng</h3>
      <p class="player-workshop-note">Mỗi lần hạ boss Chiến dịch ở mức Ác Mộng nhận 1 di vật riêng để rèn và nâng Cộng hưởng.</p>
      <div class="player-gear-grid player-craft-grid">${CAMPAIGN_LEGENDARY_ITEMS.map((item) => craftCard(item, coins, equipment)).join("")}</div>
      <h3 class="player-craft-heading">Trang bị bộ</h3>
      <div class="player-gear-grid player-craft-grid">${SET_LEGENDARY_ITEMS.map((item) => craftCard(item, coins, equipment)).join("")}</div>
    ` : `
    <div class="player-supply">
      <span>Tiếp tế hằng ngày</span>
      ${button(equipment.supplyDate >= today ? "Đã nhận hôm nay" : `Nhận ${DAILY_SUPPLY} xu + 1 Hợp Kim`, "supply", false, equipment.supplyDate >= today)}
    </div>
    <div class="player-gear-grid">
      ${gear.map((item) => gearCard(item, coins, equipment)).join("")}
    </div>
    ${gear.length ? "" : `<p class="player-empty">Kho đồ còn trống. Mua trang bị hoặc săn quái để tìm đồ.</p>${button("Mở cửa hàng", "shop", true)}`}
    <div class="player-sets">
      ${SET_IDS.map((id) => {
        const set = EQUIPMENT_SETS[id];
        return `<article class="${sets[id] >= 2 ? "is-active" : ""}">
          <h3>${set.name} · ${sets[id]}/3</h3>
          <p><b>2 món · ${set.effect}</b> · ${set.bonus}</p>
          <p><b>3 món</b> · ${set.full}</p>
        </article>`;
      }).join("")}
    </div>
    `}
    `}
  `;
}

function bossSetCard(set: EquipmentSet, equipment: Equipment) {
  const pieces = bossSetPieces(set);
  const owned = pieces.filter((piece) => equipment.owned[piece.id]).length;
  const active = hasBossSetEquipped(equipment, set);
  const { title, trigger, detail, cooldown } = BOSS_SET_RESONANCE[set];
  const ultimate = BOSS_SET_ULTIMATES[set];
  return `
    <article class="player-card player-boss-set player-card--${set}${active ? " is-equipped" : ""}">
      <header><h3>${EQUIPMENT_SETS[set].name}</h3><span>${active ? "Đã lắp đủ bộ" : `${owned}/3 đã sở hữu`}</span></header>
      <ul class="player-set-pieces">
        ${pieces.map((piece) => {
          const equipped = equipment.equipped[piece.slot] === piece.id;
          const status = equipped ? "Đã lắp" : equipment.owned[piece.id] ? "Đã có" : "Còn thiếu";
          return `<li${equipped ? ' class="is-equipped"' : ""}><img src="/assets/cores/${piece.icon}.webp" alt="" /><div>
            <strong>${piece.name}</strong><small>${piece.craft ? "Huyền thoại · " : ""}${status}</small>
          </div></li>`;
        }).join("")}
      </ul>
      <div class="player-craft-effect"><strong>${title}</strong><p>${trigger}</p><p>${detail} Hồi ${cooldown} giây.</p></div>
      <div class="player-craft-effect player-set-ultimate"><strong>${ultimate.name}</strong><p>${ultimate.detail}</p></div>
      <div class="player-card-actions">${button(active ? "Đang lắp" : "Lắp đủ bộ", `equip-set:${set}`, !active, active || owned !== pieces.length)}</div>
    </article>
  `;
}

function salvageText({ alloy, prism }: ReturnType<typeof equipmentSalvage>) {
  return `${alloy} Hợp Kim${prism ? ` + ${prism} Tinh Thể` : ""}`;
}

function craftCard(item: EquipmentItem & { craft: LegendaryRecipe }, coins: number, equipment: Equipment) {
  const { base: baseId, bossPart, alloy, prism, effect, detail, source } = item.craft;
  const base = EQUIPMENT_CATALOG.find((entry) => entry.id === baseId);
  const level = base && equipment.owned[base.id];
  const ready = canCraftEquipment(item, equipment, coins);
  const owned = equipment.owned[item.id];
  const equipped = equipment.equipped[item.slot] === item.id;
  const rank = equipment.resonance[item.id];
  const current = rank ? item.craft.resonance[rank] : { effect, detail };
  const next = nextLegendaryRank(rank);
  const upgrade = owned && next ? LEGENDARY_UPGRADES[next] : undefined;
  return `
    <article class="player-card player-card--craft player-card--${item.set}">
      <div class="player-card-main">
        <img src="/assets/cores/${item.icon}.webp" alt="" />
        <div>
          <small>${EQUIPMENT_SLOTS[item.slot]} · ${EQUIPMENT_SETS[item.set].name}</small>
          <h3>${item.name}</h3>
          <span class="player-grade" style="--grade:#ffc65e">Huyền thoại${rank ? ` · ${LEGENDARY_UPGRADES[rank].label}` : ""}</span>
          ${owned ? `<p>Cấp ${owned}/${MAX_EQUIPMENT_LEVEL}</p>` : ""}
        </div>
      </div>
      <div class="player-craft-effect"><strong>${current.effect}</strong><p>${current.detail}</p></div>
      ${owned ? "" : `<div>
        ${base ? `<p class="player-craft-base${level ? "" : " is-missing"}">${base.name}${level ? ` · Giữ cấp ${level} khi rèn` : " · Chưa có"}</p>` : ""}
        ${workshopMaterials(equipment, [[bossPart, 1], ["alloy", alloy], ["prism", prism]])}
        <small class="player-craft-source"><b>Nguồn linh kiện</b> · ${source}${base ? " Ác Mộng rớt 2." : " · 1 di vật mỗi lần thắng."}</small>
      </div>`}
      ${upgrade && next ? `
        <div class="player-resonance-preview">
          <strong>${upgrade.label} · ${item.craft.resonance[next].effect}</strong>
          <p>${item.craft.resonance[next].detail}</p>
          ${workshopMaterials(equipment, [[bossPart, upgrade.parts], ["alloy", upgrade.alloy], ["prism", upgrade.prism]])}
          <small class="player-craft-source">${source}</small>
        </div>` : ""}
      <div class="player-card-actions">
        ${upgrade && next ? button(`Nâng ${upgrade.label} · ${upgrade.coins} xu`, `resonate:${item.id}:${next}`, true,
          !canUpgradeLegendary(item, equipment, coins, next))
          : owned ? '<span class="player-card-max">Đã đạt Cộng hưởng tối đa</span>'
            : button(`Rèn · ${item.craft.coins} xu`, `craft:${item.id}`, true, !ready)}
        ${owned ? button(equipped ? "Tháo khỏi bộ" : "Lắp", `gear:${equipped ? "unequip" : "equip"}:${item.id}`, !equipped) : ""}
      </div>
    </article>`;
}

function workshopMaterials(equipment: Equipment, requirements: [EquipmentMaterial, number][]) {
  return `<div class="player-materials player-craft-materials">
    ${requirements.map(([key, needed]) => {
      const { name, icon } = EQUIPMENT_MATERIALS[key];
      const stock = equipment.materials[key];
      return `<span class="${stock < needed ? "is-missing" : ""}"><img src="${icon}" alt="" /> ${name} <b>${stock}/${needed}</b></span>`;
    }).join("")}
  </div>`;
}

function gearCard(item: EquipmentItem, coins: number, equipment: Equipment) {
  const level = equipment.owned[item.id] ?? 0;
  const rarity = equipment.rarity[item.id] ?? "common";
  const rank = equipment.resonance[item.id];
  const effect = rank ? item.craft?.resonance[rank] : item.craft;
  const grade = EQUIPMENT_RARITIES[rarity];
  const equipped = equipment.equipped[item.slot] === item.id;
  const cost = equipmentCost(item, level);
  const recipe = level > 0 && level < MAX_EQUIPMENT_LEVEL ? equipmentRecipe(level) : undefined;
  const missing = recipe && (equipment.materials.alloy < recipe.alloy || equipment.materials.prism < recipe.prism);
  const salvage = section === "inventory" && level > 0 && !equipped ? equipmentSalvage(level, rarity) : undefined;
  const upgrade = level >= MAX_EQUIPMENT_LEVEL ? '<span class="player-card-max">Đã đạt cấp tối đa</span>'
    : !level && item.lootOnly ? '<span class="player-card-max">Săn quái hoặc boss để tìm</span>'
      : button(level ? `Nâng cấp · ${cost} xu` : `Mua · ${cost} xu`,
        `gear:${level ? "upgrade" : "buy"}:${item.id}`, !level, coins < cost || !!missing);
  return `
    <article class="player-card player-card--${item.set}">
      <div class="player-card-main">
        <img src="/assets/cores/${item.icon}.webp" alt="" />
        <div>
          <small>${EQUIPMENT_SLOTS[item.slot]} · ${EQUIPMENT_SETS[item.set].name}</small>
          <h3>${item.name}</h3>
          ${level || !item.lootOnly ? `<span class="player-grade" style="--grade:#${grade.color.toString(16)}">${grade.label}${rank ? ` · ${LEGENDARY_UPGRADES[rank].label}` : ""}</span>` : ""}
          <p>${level ? `Cấp ${level}/${MAX_EQUIPMENT_LEVEL} · ` : ""}${equipmentBonus(item, level || 1, rarity)}</p>
        </div>
      </div>
      ${recipe ? `<small class="player-recipe${missing ? " is-missing" : ""}">${recipe.alloy} Hợp Kim${recipe.prism ? ` + ${recipe.prism} Tinh Thể` : ""} · ${equipmentBonus(item, level + 1, rarity)} sau nâng</small>` : ""}
      ${effect ? `<div class="player-craft-effect"><strong>${effect.effect}</strong><p>${effect.detail}</p></div>` : ""}
      <div class="player-card-actions">
        ${upgrade}
        ${level ? button(equipped ? "Tháo khỏi bộ" : "Lắp", `gear:${equipped ? "unequip" : "equip"}:${item.id}`, !equipped) : ""}
        ${salvage && pendingSalvage !== item.id ? button("Phân rã", `salvage:${item.id}`) : ""}
      </div>
      ${salvage && pendingSalvage === item.id ? `
        <div class="player-salvage" role="group" aria-label="Xác nhận phân rã ${item.name}">
          <p>Mất ${item.name}${rank ? ` và ${LEGENDARY_UPGRADES[rank].label} của món này` : ""}. Thu về <b>${salvageText(salvage)}</b>.</p>
          <div class="player-card-actions">${button("Xác nhận phân rã", `confirm-salvage:${item.id}`, true)}${button("Hủy", "cancel-salvage")}</div>
        </div>` : ""}
    </article>
  `;
}

function renderAccount() {
  const { user, verified, status } = accountView();
  lastUsername = user?.username;
  lastGateStatus = status;
  if (!user || !verified) {
    if (status === "checking") {
      body.innerHTML = '<p class="player-lead" role="status">Đang xác thực phiên đăng nhập…</p>';
      return;
    }
    body.innerHTML = `
      <p class="player-lead">Đăng nhập để vào game và dùng chung tiến độ trên web, iPhone.</p>
      ${status === "offline" ? `<p class="player-note">Chưa kết nối được máy chủ tài khoản. ${button("Thử lại phiên", "retry-login")}</p>` : ""}
      <form class="player-form" data-form="auth">
        <label>Tên tài khoản<input name="username" required autocomplete="username" autocapitalize="none" maxlength="24" minlength="3" pattern="[A-Za-z0-9_]+" /></label>
        <label>Mật khẩu<input name="password" required type="password" autocomplete="current-password" minlength="10" maxlength="96" /></label>
        <div class="player-actions">
          <button class="player-button is-primary" type="submit" value="login">Đăng nhập</button>
          <button class="player-button" type="submit" value="register">Tạo tài khoản</button>
        </div>
      </form>
      <p class="player-note">Khi tạo tài khoản, bản lưu hiện tại trên thiết bị sẽ được đưa lên tài khoản mới.</p>
    `;
    return;
  }
  const progress = loadProgress();
  body.innerHTML = `
    <div class="player-identity">
      <div><strong data-player-name></strong><small data-player-handle></small></div>
      <span>${user.role === "admin" ? "Quản trị viên" : "Chiến binh"}</span>
    </div>
    <p class="player-profile-bio" data-player-bio hidden></p>
    <div class="player-loadout player-profile-stats">
      <div><small>Kỷ lục</small><strong>${SCORE.format(progress.bestScore)}</strong></div>
      <div><small>Trang bị</small><strong>${Object.keys(progress.equipment.owned).length}</strong></div>
      <div><small>Xu</small><strong>${SCORE.format(progress.coins)}</strong></div>
    </div>
    <p class="player-note" data-player-created hidden></p>
    <details class="player-password">
      <summary>Chiến binh và skin · ${progress.unlocks.length}/${HEROES.length} chiến binh</summary>
      <ul class="player-roster-progress">${HEROES.map((hero) => {
        const unlocked = progress.unlocks.includes(hero.id);
        const wins = progress.heroBossWins[hero.id] ?? 0;
        return `<li><b>${hero.name}</b> · ${unlocked ? "Đã mở" : `Qua màn ${heroUnlockGoal(hero.id)} Chiến dịch`}
          ${getHeroSkins(hero.id).filter((skin) => skin.id !== "default").map((skin) => {
            const needed = skinUnlockGoal(skin.id);
            return `<small>${skin.name} · ${wins >= needed && unlocked ? "Đã mở" : `${Math.min(wins, needed)}/${needed} boss Chiến dịch bằng ${hero.name}`}</small>`;
          }).join("")}
        </li>`;
      }).join("")}</ul>
    </details>
    <p class="player-lead" data-player-sync></p>
    <div class="player-conflict" hidden>
      <p>Chọn bản lưu muốn giữ. Cả hai thiết bị chưa cùng phiên bản.</p>
      <div class="player-actions">${button("Dùng bản máy chủ", "use-cloud")}${button("Ghi bản trên máy", "use-local")}</div>
    </div>
    <details class="player-password">
      <summary>Sửa hồ sơ</summary>
      <form class="player-form" data-form="profile">
        <label>Tên hiển thị<input name="displayName" autocomplete="nickname" maxlength="32" /></label>
        <label>Giới thiệu<textarea name="bio" rows="3" maxlength="160"></textarea></label>
        <button class="player-button is-primary" type="submit">Lưu hồ sơ</button>
      </form>
    </details>
    <div class="player-actions">
      ${button("Đồng bộ ngay", "sync")}
      ${user.role === "admin" ? button("Quản trị", "admin", true) : ""}
      ${button("Đăng xuất", "logout")}
    </div>
    <details class="player-password">
      <summary>Đổi mật khẩu</summary>
      <form class="player-form" data-form="password">
        <label>Mật khẩu hiện tại<input name="currentPassword" type="password" required autocomplete="current-password" minlength="10" maxlength="96" /></label>
        <label>Mật khẩu mới<input name="password" type="password" required autocomplete="new-password" minlength="10" maxlength="96" /></label>
        <button class="player-button is-primary" type="submit">Lưu mật khẩu</button>
      </form>
    </details>
  `;
  body.querySelector("[data-player-name]")!.textContent = user.displayName || (user.role === "admin" ? "Admin" : user.username);
  body.querySelector("[data-player-handle]")!.textContent = `@${user.role === "admin" && user.username === "hqg_admin" ? "admin" : user.username}`;
  const bio = body.querySelector<HTMLElement>("[data-player-bio]")!;
  bio.textContent = user.bio ?? "";
  bio.hidden = !user.bio;
  const created = body.querySelector<HTMLElement>("[data-player-created]")!;
  if (user.createdAt && Number.isFinite(Date.parse(user.createdAt))) {
    created.textContent = `Tham gia từ ${new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(user.createdAt))}`;
    created.hidden = false;
  }
  body.querySelector<HTMLInputElement>('[name="displayName"]')!.value = user.displayName ?? "";
  body.querySelector<HTMLTextAreaElement>('[name="bio"]')!.value = user.bio ?? "";
  updateSync();
}

function updateSync() {
  const view = accountView();
  const label = body.querySelector("[data-player-sync]");
  if (label) label.textContent = SYNC_LABEL[view.status];
  const conflict = body.querySelector<HTMLElement>(".player-conflict");
  if (conflict) conflict.hidden = !view.conflict;
}

async function loadPlayers(cursor?: string) {
  const list = body.querySelector(".player-list")!;
  const more = body.querySelector(".player-list-more")!;
  if (!cursor) list.textContent = "Đang tải danh sách…";
  more.replaceChildren();
  try {
    const page = await getPlayers(cursor);
    if (!list.isConnected) return;
    if (!cursor) list.replaceChildren();
    for (const player of page.users) {
      const row = document.createElement("div");
      row.className = "player-list-row";
      const name = document.createElement("strong");
      name.textContent = player.username;
      const badge = document.createElement("span");
      badge.textContent = player.role === "admin" ? "Quản trị viên" : player.enabled ? "Hoạt động" : "Đã khóa";
      row.append(name, badge);
      if (player.role !== "admin") {
        const action = document.createElement("button");
        action.type = "button";
        action.className = "player-button";
        action.textContent = player.enabled ? "Khóa" : "Mở khóa";
        action.addEventListener("click", () => {
          void run(async () => {
            await setPlayerStatus(player.username, !player.enabled);
            await loadPlayers();
          });
        });
        row.append(action);
      }
      list.append(row);
    }
    if (page.cursor) {
      const next = document.createElement("button");
      next.type = "button";
      next.className = "player-button";
      next.textContent = "Tải thêm";
      next.addEventListener("click", () => void loadPlayers(page.cursor));
      more.append(next);
    }
  } catch (error) {
    if (list.isConnected) list.textContent = error instanceof Error ? error.message : "Không tải được danh sách.";
  }
}

async function run(action: () => Promise<void>) {
  if (busy) return;
  busy = true;
  dialog?.setAttribute("aria-busy", "true");
  message("Đang xử lý…");
  try {
    await action();
    if (dialog?.querySelector(".player-message")?.textContent === "Đang xử lý…") message("");
  } catch (error) {
    if (dialog?.open) message(error instanceof Error ? error.message : "Thao tác chưa hoàn tất.");
  } finally {
    busy = false;
    dialog?.removeAttribute("aria-busy");
  }
}

function submit(event: SubmitEvent) {
  event.preventDefault();
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  const values = new FormData(form);
  const password = String(values.get("password") ?? "");
  if (form.dataset.form === "auth") {
    const username = String(values.get("username") ?? "");
    const action = (event.submitter as HTMLButtonElement | null)?.value === "register" ? "register" : "login";
    void run(async () => {
      await authenticateAccount(action, username, password);
      if (dialog?.open) switchPanel("account");
    });
  } else if (form.dataset.form === "password") {
    void run(async () => {
      await updatePassword(String(values.get("currentPassword") ?? ""), password);
      form.reset();
      message("Đã đổi mật khẩu và thu hồi phiên trên các thiết bị khác.");
    });
  } else if (form.dataset.form === "profile") {
    void run(async () => {
      await updatePlayerProfile(String(values.get("displayName") ?? ""), String(values.get("bio") ?? ""));
      renderAccount();
      message("Đã lưu hồ sơ.");
    });
  }
}

function handle(action: string) {
  if (action === "close" && !loginGate) dialog?.close();
  else if (action === "retry-login") void run(retryAccountSession);
  else if (action === "shop" || action === "inventory" || action === "craft" || action === "sets" || action === "account" || action === "admin") switchPanel(action);
  else if (action.startsWith("equip-set:")) {
    const set = SET_IDS.find((entry) => entry === action.split(":")[1]);
    if (!set) return;
    const equipped = equipBossSet(set);
    renderGearAtScroll();
    if (equipped) sfx.equipmentLoot(3);
    message(equipped ? `Đã lắp bộ ${EQUIPMENT_SETS[set].name} · Mở ${BOSS_SET_RESONANCE[set].title} khi đánh boss` : "Bạn cần sở hữu đủ ba món để lắp bộ.");
  }
  else if (action.startsWith("salvage:") || action === "cancel-salvage") {
    pendingSalvage = action.split(":")[1];
    renderGearAtScroll();
    if (pendingSalvage) body.querySelector<HTMLButtonElement>('[data-player-action="cancel-salvage"]')?.focus({ preventScroll: true });
  } else if (action.startsWith("confirm-salvage:")) {
    const item = action.split(":")[1];
    if (item !== pendingSalvage) return;
    const recovered = dismantleEquipment(item);
    pendingSalvage = undefined;
    renderGearAtScroll();
    if (recovered) sfx.confirm();
    message(recovered ? `Đã phân rã · +${salvageText(recovered)}` : "Trang bị không thể phân rã.");
  } else if (action.startsWith("craft:")) {
    const item = LEGENDARY_ITEMS.find((entry) => entry.id === action.split(":")[1]);
    const crafted = item && craftEquipment(item.id);
    renderGearAtScroll();
    if (crafted) sfx.equipmentLoot(3);
    message(crafted ? `Đã rèn ${item.name} · Mở ${item.craft.effect}` : "Chưa đủ điều kiện để rèn.");
  } else if (action.startsWith("resonate:")) {
    const [, id, target] = action.split(":");
    const rank = target === "1" ? 1 : target === "2" ? 2 : undefined;
    const item = LEGENDARY_ITEMS.find((entry) => entry.id === id);
    if (!item || !rank) return;
    const upgraded = upgradeLegendary(id, rank);
    renderGearAtScroll();
    if (upgraded) sfx.equipmentLoot(3);
    message(upgraded ? `${LEGENDARY_UPGRADES[rank].label} · Đã mở ${item.craft.resonance[rank].effect}` : "Cần đủ nguyên liệu và nâng đúng bậc.");
  } else if (action === "supply" || action.startsWith("gear:")) {
    const [_, verb, item] = action.split(":");
    const success = action === "supply" ? claimDailySupply() : changeEquipment(item, verb as GearAction);
    if (success) {
      sfx.confirm();
      pendingSalvage = undefined;
      renderGearAtScroll();
      message(action === "supply" ? `Đã nhận ${DAILY_SUPPLY} xu và 1 Hợp Kim.` : "Đã cập nhật kho trang bị.");
    }
  } else if (action === "sync") {
    void run(async () => { await syncProgress(); message(SYNC_LABEL[accountView().status]); });
  } else if (action === "logout") {
    void run(async () => { await signOut(); switchPanel("account"); });
  } else if (action === "use-cloud" || action === "use-local") {
    resolveSaveConflict(action === "use-cloud" ? "cloud" : "local");
  }
}

function renderGearAtScroll() {
  const scroll = body.scrollTop;
  renderGear();
  body.scrollTop = scroll;
}
