import type Phaser from "phaser";
import { hex, type GameMode } from "../config/constants";
import { getDailyDateString } from "../config/daily";
import { ECHO_ACCENT, ECHO_DIFFICULTIES, ECHO_VISTA_URL, parseEchoDifficulty, type EchoDifficulty } from "../config/echo";
import { resolveEnemyArt } from "../config/enemyArt";
import {
  HEROES,
  getHeroSkinDisplay,
  getUnlockedHeroSkins,
  getSelectedSkin,
  setSelectedSkin,
  type HeroDef,
} from "../config/heroes";
import { RIFT_WAVES } from "../config/rift";
import { heroKey, texRef } from "../systems/assets";
import { getDifficulty, setDifficulty, type DifficultyLevel } from "../systems/difficulty";
import { music } from "../systems/music";
import { getDailyRecord, getEchoRecord, getEndlessLeaderboard, loadProgress } from "../systems/progress";
import { sfx } from "../systems/sfx";
import { voice } from "../systems/voice";
import { skinCrestKey } from "./skinCrests";
import { openPlayerPanel } from "./playerPanel";

export type MobileLobbyActionHost = {
  scene: Phaser.Scenes.ScenePlugin;
  launchFromMobile(opts: {
    mode: GameMode | "dispatch" | "frontier";
    heroId: string;
    botDifficulty?: "easy" | "normal" | "hard";
    echoDifficulty?: EchoDifficulty;
  }): void;
  launchTrainingFromMobile(heroId: string): void;
  openBossChallenge(hero: HeroDef): void;
};

type MobileModeId = "solo" | "rift" | "frontier" | "dispatch" | "endless" | "bossrush" | "daily" | "pk" | "forge" | "echo";

const MOBILE_MODES: {
  id: MobileModeId;
  label: string;
  cta: string;
  hint: string;
  accent?: string;
}[] = [
  { id: "solo", label: "Chiến Dịch", cta: "BẮT ĐẦU CHIẾN", hint: "Đảo Mạch · Tích xung rồi chọn cổng hồi giáp hoặc quét địch." },
  { id: "echo", label: "Ga Tàn Ảnh", cta: "VÀO GA TÀN ẢNH", hint: "Đánh trúng để ghi tàn ảnh. Lướt qua trạm để đổi thế đánh.", accent: hex(ECHO_ACCENT) },
  { id: "forge", label: "Lò Cộng Hưởng", cta: "VÀO LÒ CỘNG HƯỞNG", hint: "Chọn chốt xu hoặc nâng nhiệt giữa các đợt. Titan chờ ở đợt 4.", accent: "#ffad63" },
  { id: "rift", label: "Khe Nứt", cta: "VÀO KHE NỨT", hint: `Thử thách đơn ${RIFT_WAVES.length} đợt · Ký Khế Ước & vùng an toàn thu hẹp.`, accent: "#d7b5ff" },
  { id: "frontier", label: "Biên Giới", cta: "MỞ BIÊN GIỚI", hint: "Chọn tuyến & Lõi Giáp qua 4 chặng, có thể chốt xu sớm.", accent: "#ffc276" },
  { id: "dispatch", label: "Điều Phối", cta: "MỞ ĐIỀU PHỐI", hint: "Nhiệm vụ săn Boss đặc biệt & hoàn thành hợp đồng nhận Xu.", accent: "#ffc276" },
  { id: "endless", label: "Vô Tận", cta: "VÀO VÔ TẬN", hint: "Sinh tồn qua các đợt quái bất tận, đổi hiệu ứng mỗi 5 đợt." },
  { id: "bossrush", label: "Liên Đấu Trùm", cta: "ĐẤU TRÙM", hint: "Hạ 3 trùm liên tiếp. Hồi 30% máu sau mỗi trận." },
  { id: "daily", label: "Hằng Ngày", cta: "THỬ THÁCH NGÀY", hint: "Thử thách chung mỗi ngày với luật đặc biệt toàn server." },
  { id: "pk", label: "Đấu Bot", cta: "ĐẤU TAY ĐÔI BOT", hint: "Đối kháng 1v1 trực diện với AI theo độ khó tùy chọn.", accent: "#ff9aae" },
];

const STAT_META: [keyof HeroDef["stats"], string][] = [
  ["atk", "Công"],
  ["def", "Thủ"],
  ["spd", "Tốc"],
  ["skill", "Kỹ năng"],
];

const SCORE_FMT = new Intl.NumberFormat("vi-VN");
const MOBILE_SHORTCUTS = [
  { id: "workshop", label: "Xưởng giáp" },
  { id: "codex", label: "Sổ tay" },
  { id: "board", label: "Bảng xếp hạng" },
  { id: "guide", label: "Hướng dẫn cảm ứng" },
] as const;
const textureUrlCache = new Map<string, string>();
let cleanupFn: (() => void) | null = null;

function extractTextureUrl(scene: Phaser.Scene, key: string): string {
  const cached = textureUrlCache.get(key);
  if (cached) return cached;
  const [texKey, frameName] = texRef(key);
  if (!scene.textures.exists(texKey)) return "";
  const tex = scene.textures.get(texKey);
  const frame = frameName ? tex.get(frameName) : tex.get("__BASE");
  const sourceImg = frame?.source?.image as HTMLImageElement | HTMLCanvasElement | undefined;
  if (!sourceImg || !frame || !frame.cutWidth || !frame.cutHeight) return "";

  const canvas = document.createElement("canvas");
  canvas.width = frame.cutWidth;
  canvas.height = frame.cutHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.drawImage(
    sourceImg,
    frame.cutX,
    frame.cutY,
    frame.cutWidth,
    frame.cutHeight,
    0,
    0,
    frame.cutWidth,
    frame.cutHeight,
  );
  const url = canvas.toDataURL("image/png");
  textureUrlCache.set(key, url);
  return url;
}

export function unmountMobileLobby() {
  cleanupFn?.();
  cleanupFn = null;
}

export function mountMobileLobby(scene: Phaser.Scene, host: MobileLobbyActionHost) {
  unmountMobileLobby();
  const root = document.getElementById("mobileLobby");
  const modal = document.getElementById("mobileModal");
  if (!root || !modal) return;

  const progress = loadProgress();
  const roster = HEROES.filter((h) => progress.unlocks.includes(h.id));
  let selectedHeroIdx = 0;
  let selectedModeId: MobileModeId = "solo";
  let botDiff: "easy" | "normal" | "hard" = "normal";
  let echoDifficulty: EchoDifficulty = "normal";
  let audioUnlocked = false;
  let returnFocus: HTMLElement | null = null;

  const ensureAudio = () => {
    if (audioUnlocked) return;
    audioUnlocked = true;
    sfx.unlock();
    voice.unlock();
    music.start("menu");
  };

  const getHero = () => roster[selectedHeroIdx] ?? roster[0];

  const closeModal = (restoreFocus = true) => {
    modal.classList.remove("is-open");
    modal.innerHTML = "";
    modal.setAttribute("aria-hidden", "true");
    root.inert = false;
    if (restoreFocus) returnFocus?.focus({ preventScroll: true });
    returnFocus = null;
  };

  const openModal = (title: string, bodyHtml: string, accentHex = "#7af3f1") => {
    ensureAudio();
    sfx.select();
    if (!modal.classList.contains("is-open")) {
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    modal.innerHTML = `
      <div class="ml-sheet" role="dialog" aria-modal="true" aria-labelledby="ml-sheet-title" style="--ml-accent:${accentHex}">
        <div class="ml-sheet-head">
          <h2 id="ml-sheet-title">${title}</h2>
          <button type="button" class="ml-close-btn" data-ml-close>Đóng</button>
        </div>
        <div class="ml-sheet-body">${bodyHtml}</div>
      </div>
    `;
    modal.classList.add("is-open");
    modal.removeAttribute("aria-hidden");
    root.inert = true;
    const close = modal.querySelector<HTMLButtonElement>("[data-ml-close]");
    close?.addEventListener("click", () => closeModal());
    close?.focus({ preventScroll: true });
  };
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key === "Escape" && modal.classList.contains("is-open")) closeModal();
  };
  modal.addEventListener("keydown", closeOnEscape);

  const showSkinSheet = () => {
    const hero = getHero();
    const skins = getUnlockedHeroSkins(hero.id);
    const activeSkin = getSelectedSkin(hero.id);
    const cardsHtml = skins
      .map(({ id }) => {
        const skin = getHeroSkinDisplay(hero, id);
        const imgUrl = extractTextureUrl(scene, skin.artKey) || extractTextureUrl(scene, `${hero.id}_art`);
        const crestUrl = skin.signature ? extractTextureUrl(scene, skinCrestKey(id)) : "";
        const ultTitle = skin.signature?.name ?? hero.skills.ultimate.name;
        const ultDesc = skin.signature?.description ?? hero.skills.ultimate.desc;
        const selected = id === activeSkin;
        return `
          <button type="button" class="ml-skin-card ${selected ? "is-active" : ""}" data-ml-skin-pick="${id}" aria-pressed="${selected}" style="--card-accent:${hex(skin.color)}">
            <span class="ml-skin-badge">${selected ? "ĐANG DÙNG" : "CHỌN SKIN"}</span>
            <img class="ml-skin-art" src="${imgUrl}" alt="" />
            <span class="ml-skin-name">${skin.name}</span>
            <span class="ml-skin-ult">
              ${crestUrl ? `<img src="${crestUrl}" alt="" />` : "★"}
              <span>${ultTitle}</span>
            </span>
            <span class="ml-skin-desc">${ultDesc}</span>
          </button>
        `;
      })
      .join("");

    openModal(
      `CHỌN SKIN · ${hero.name.toUpperCase()}`,
      `
        <div class="ml-skin-grid">${cardsHtml}</div>
        <div class="ml-sheet-actions">
          <button type="button" class="ml-pill-btn ml-accent-btn" data-ml-try-dojo>Thử ở Võ đường</button>
        </div>
      `,
      hex(getHeroSkinDisplay(hero, activeSkin).color),
    );

    const skinButtons = modal.querySelectorAll<HTMLButtonElement>("[data-ml-skin-pick]");
    skinButtons.forEach((el) => {
      el.addEventListener("click", () => {
        const id = el.dataset.mlSkinPick as ReturnType<typeof getSelectedSkin>;
        setSelectedSkin(hero.id, id);
        sfx.confirm();
        renderLobby();
        returnFocus = root.querySelector("[data-ml-open='skins']");
        modal.querySelector<HTMLElement>(".ml-sheet")?.style.setProperty("--ml-accent", hex(getHeroSkinDisplay(hero, id).color));
        skinButtons.forEach((button) => {
          const selected = button === el;
          button.classList.toggle("is-active", selected);
          button.setAttribute("aria-pressed", String(selected));
          button.querySelector(".ml-skin-badge")!.textContent = selected ? "ĐANG DÙNG" : "CHỌN SKIN";
        });
      });
    });
    modal.querySelector("[data-ml-try-dojo]")?.addEventListener("click", () => {
      closeModal();
      host.launchTrainingFromMobile(hero.id);
    });
  };

  const showSkillsSheet = () => {
    const hero = getHero();
    const skinId = getSelectedSkin(hero.id);
    const skin = getHeroSkinDisplay(hero, skinId);
    const statHtml = STAT_META.map(([stat, label]) => {
      const val = hero.stats[stat];
      const pips = Array.from({ length: 5 }, (_, i) => `<span class="ml-pip ${i < val ? "on" : ""}"></span>`).join("");
      return `<div class="ml-stat-item"><span class="ml-stat-lbl">${label}</span><div class="ml-pips">${pips}</div></div>`;
    }).join("");

    const skillList = [
      { tag: "ĐÁNH THƯỜNG", iconKey: `${hero.id}_icon_basic`, name: hero.basic.name, desc: hero.basic.desc, ult: false },
      { tag: "CHIÊU 1", iconKey: `${hero.id}_icon_skill1`, name: hero.skills.skill1.name, desc: hero.skills.skill1.desc, ult: false },
      { tag: "CHIÊU 2", iconKey: `${hero.id}_icon_skill2`, name: hero.skills.skill2.name, desc: hero.skills.skill2.desc, ult: false },
      {
        tag: "TUYỆT KỸ",
        iconKey: skin.signature ? skinCrestKey(skinId) : `${hero.id}_icon_ultimate`,
        fallbackKey: `${hero.id}_icon_ultimate`,
        name: skin.signature?.name ?? hero.skills.ultimate.name,
        desc: skin.signature?.description ?? hero.skills.ultimate.desc,
        ult: true,
      },
    ];

    const skillsHtml = skillList
      .map((s) => {
        const iconUrl = extractTextureUrl(scene, s.iconKey) || (s.fallbackKey ? extractTextureUrl(scene, s.fallbackKey) : "");
        return `
          <div class="ml-skill-card ${s.ult ? "is-ult" : ""}">
            <img class="ml-skill-icon" src="${iconUrl}" alt="${s.name}" />
            <div class="ml-skill-info">
              <div class="ml-skill-top">
                <span class="ml-skill-name">${s.name}</span>
                <span class="ml-skill-tag">${s.tag}</span>
              </div>
              <div class="ml-skill-desc">${s.desc}</div>
            </div>
          </div>
        `;
      })
      .join("");

    openModal(
      `${hero.name.toUpperCase()} · ${skin.isSkin ? skin.name : hero.role}`,
      `
        <div class="ml-stats-row" style="--ml-accent:${hex(skin.light)}">${statHtml}</div>
        <div class="ml-skills-grid">${skillsHtml}</div>
      `,
      hex(skin.color),
    );
  };

  const showLeaderboardSheet = () => {
    const board = getEndlessLeaderboard();
    const content = board.length === 0
      ? `<div class="ml-empty">Chưa có kỷ lục Vô Tận nào. Hãy thử sức ngay!</div>`
      : `<div class="ml-board-list">${board
          .map(
            (item, idx) => `
          <div class="ml-board-row ${idx === 0 ? "is-first" : ""}">
            <span class="ml-board-rank">#${idx + 1}</span>
            <span class="ml-board-hero">${item.hero}</span>
            <span class="ml-board-wave">Đợt ${item.wave}</span>
            <span class="ml-board-score">${SCORE_FMT.format(item.score)}</span>
            <span class="ml-board-date">${item.date}</span>
          </div>`,
          )
          .join("")}</div>`;
    openModal("BẢNG XẾP HẠNG VÔ TẬN", content, "#7af3f1");
  };

  const showMobileGuideSheet = () => {
    openModal(
      "HƯỚNG DẪN CHƠI TRÊN ĐIỆN THOẠI",
      `
        <div class="ml-guide-grid">
          <div class="ml-guide-col">
            <h3>ĐIỀU KHIỂN CẢM ỨNG</h3>
            <div class="ml-guide-row"><b>Cần gạt trái</b><span>Chạm & trượt Trái / Phải để di chuyển; hất lên trên để nhảy.</span></div>
            <div class="ml-guide-row"><b>⚔ ĐÁNH</b><span>Chạm liên tiếp để tung combo 3 đòn đánh thường.</span></div>
            <div class="ml-guide-row"><b>✦ CHIÊU 1 & ◈ CHIÊU 2</b><span>Tung kỹ năng nguyên tố (thời gian hồi hiện trực tiếp trên nút).</span></div>
            <div class="ml-guide-row"><b>★ TUYỆT KỸ</b><span>Nạp đủ 100% năng lượng nút sẽ phát sáng vàng — chạm để tung Tuyệt kỹ.</span></div>
            <div class="ml-guide-row"><b>⇥ LƯỚT & ▲ NHẢY</b><span>Lướt né đòn kẻ địch (né chuẩn kích hoạt Phản kích!) hoặc nhảy vượt đòn.</span></div>
            <div class="ml-guide-row"><b>Ⅱ TẠM DỪNG</b><span>Ở góc trên bên phải để tạm dừng, chỉnh âm thanh hoặc về sảnh.</span></div>
          </div>
          <div class="ml-guide-col">
            <h3>MẸO CHIẾN ĐẤU</h3>
            <div class="ml-guide-tip">• Đánh trúng hoặc chịu đòn để nạp năng lượng Tuyệt kỹ nhanh hơn.</div>
            <div class="ml-guide-tip">• Quái & Boss luôn phát ánh sáng cảnh báo trước khi ra đòn — hãy bấm <b>Lướt</b> hoặc <b>Nhảy</b> đúng lúc.</div>
            <div class="ml-guide-tip">• Lướt né đúng thời điểm giúp hồi ngay lượt lướt và cường hóa đòn đánh kế tiếp.</div>
            <div class="ml-guide-tip">• <b>Chiến dịch Đảo Mạch:</b> Đổi đòn để nạp xung, hoặc lướt đúng lúc xung nổ. Cổng xanh hồi giáp, cổng cam quét địch. Dẫn trúng hai lần để mở lối tắt.</div>
            <div class="ml-guide-tip">• <b>Khe Nứt:</b> Chọn Khế ước sau đợt 1 & 3, chú ý đứng trong vùng an toàn khi đấu trường thu hẹp.</div>
            <div class="ml-guide-tip">• <b>Biên Giới & Điều Phối:</b> Gom Xu để nâng cấp chỉ số vĩnh viễn tại <b>Xưởng giáp</b>.</div>
          </div>
        </div>
      `,
      "#7af3f1",
    );
  };

  const showModeSheet = () => {
    openModal("Chọn chế độ", `
      <div class="ml-modes-grid">
        ${MOBILE_MODES.map((mode, index) => `
          <button type="button" class="ml-mode-btn ${mode.id === selectedModeId ? "is-active" : ""}"
            data-ml-mode="${mode.id}" aria-pressed="${mode.id === selectedModeId}" style="--mode-accent:${mode.accent ?? "#7af3f1"}">
            <strong>${mode.label}</strong>
            <span>${mode.hint}</span>
          </button>
          ${index === 0 ? `<button type="button" class="ml-mode-btn" data-ml-campaign-boss style="--mode-accent:#ffa17a">
            <strong>Boss Chiến dịch</strong><span>Đấu 5 boss ở mức Thường hoặc Ác Mộng.</span>
          </button>` : ""}
        `).join("")}
      </div>
    `);
    modal.querySelector("[data-ml-campaign-boss]")?.addEventListener("click", () => {
      closeModal();
      host.openBossChallenge(getHero());
    });
    modal.querySelectorAll<HTMLButtonElement>("[data-ml-mode]").forEach((button) => {
      button.addEventListener("click", () => {
        selectedModeId = button.dataset.mlMode as MobileModeId;
        sfx.select();
        renderLobby();
        returnFocus = root.querySelector("[data-ml-open='modes']");
        closeModal();
      });
    });
  };

  const showMoreSheet = () => {
    const p = loadProgress();
    openModal("Tiện ích", `
      <p class="ml-progress">Kỷ lục <b>${SCORE_FMT.format(p.bestScore)}</b> · Thành tựu <b>${p.achievements.length}</b></p>
      <div class="ml-shortcuts">
        ${MOBILE_SHORTCUTS.map(({ id, label }) => `<button type="button" class="ml-top-btn" data-ml-nav="${id}">${label}</button>`).join("")}
      </div>
    `);
    modal.querySelector("[data-ml-nav='board']")?.addEventListener("click", showLeaderboardSheet);
    modal.querySelector("[data-ml-nav='guide']")?.addEventListener("click", showMobileGuideSheet);
    for (const id of ["workshop", "codex"]) {
      modal.querySelector(`[data-ml-nav='${id}']`)?.addEventListener("click", () => {
        closeModal(false);
        host.scene.start(id);
      });
    }
  };

  const renderLobby = () => {
    const p = loadProgress();
    const hero = getHero();
    const skinId = getSelectedSkin(hero.id);
    const skin = getHeroSkinDisplay(hero, skinId);
    const skins = getUnlockedHeroSkins(hero.id);
    const skinNum = skins.findIndex((s) => s.id === skinId) + 1;
    const isRift = selectedModeId === "rift";
    const isEcho = selectedModeId === "echo";
    const activeMode = MOBILE_MODES.find((m) => m.id === selectedModeId) ?? MOBILE_MODES[0];

    const accentColor = isRift || isEcho ? activeMode.accent ?? hex(skin.color) : hex(skin.color);
    const showcaseKey = isRift
      ? resolveEnemyArt(scene, "archon_zero")
      : skin.artKey;
    const showcaseUrl =
      extractTextureUrl(scene, showcaseKey)
      || extractTextureUrl(scene, `${hero.id}_art`);
    const stationBackdrop = isEcho
      ? ` style="background:linear-gradient(180deg, #0b111d29, #080e19a8),url('${ECHO_VISTA_URL}') center/cover"`
      : "";

    let modeMeta = activeMode.hint;
    if (isEcho) {
      const rules = ECHO_DIFFICULTIES[echoDifficulty];
      const record = getEchoRecord(p, echoDifficulty);
      modeMeta = `${record.clears > 0 ? "✓ " : ""}${rules.badge} · Thắng ga +${rules.bonus} xu`;
    } else if (selectedModeId === "daily") {
      const dateStr = getDailyDateString();
      modeMeta = `${dateStr} · Kỷ lục ngày hôm nay: ${SCORE_FMT.format(getDailyRecord(dateStr))} điểm`;
    } else if (selectedModeId === "endless") {
      const top = getEndlessLeaderboard()[0];
      modeMeta = top
        ? `Kỷ lục Vô Tận: Đợt ${top.wave} · ${SCORE_FMT.format(top.score)} điểm (${top.hero})`
        : activeMode.hint;
    } else if (selectedModeId === "forge" && p.forgeRecord.wave > 0) {
      modeMeta = `Chốt xa nhất ${p.forgeRecord.wave}/4 · ${SCORE_FMT.format(p.forgeRecord.score)} điểm`;
    } else if (selectedModeId === "rift" && p.riftRecord.score > 0) {
      modeMeta = `Kỷ lục Khe Nứt: ${SCORE_FMT.format(p.riftRecord.score)} điểm · Đợt ${p.riftRecord.wave}/${RIFT_WAVES.length}`;
    }

    const diffLevels: DifficultyLevel[] = ["easy", "normal", "hard"];
    const diffNames = ["Dễ", "Thường", "Khó"];
    const curDiff = getDifficulty();
    const segItems = isEcho ? (["normal", "nightmare"] as const).map((lvl) => ({
      id: lvl, label: ECHO_DIFFICULTIES[lvl].name, active: echoDifficulty === lvl,
    })) : selectedModeId === "pk"
      ? (["easy", "normal", "hard"] as const).map((lvl, idx) => ({
          id: lvl,
          label: `Bot ${diffNames[idx]}`,
          active: botDiff === lvl,
        }))
      : diffLevels.map((lvl, idx) => ({
          id: lvl,
          label: diffNames[idx],
          active: curDiff === lvl,
        }));

    const oldRosterScroll = root.querySelector(".ml-roster")?.scrollLeft ?? 0;
    root.style.setProperty("--ml-accent", accentColor);
    root.innerHTML = `
      <header class="ml-topbar">
        <div class="ml-brand">
          <span class="ml-title">HÀO QUANG GIÁP</span>
          <span class="ml-stat-pill is-coin"><i>Xu</i><b>${SCORE_FMT.format(p.coins)}</b></span>
        </div>
        <div class="ml-top-actions">
          <button type="button" class="ml-top-btn ml-shop-btn" data-ml-open="shop" aria-haspopup="dialog">Cửa hàng</button>
          <button type="button" class="ml-top-btn" data-ml-open="account" aria-haspopup="dialog">Hồ sơ</button>
          <button type="button" class="ml-top-btn" data-ml-nav="training">Võ đường</button>
          <button type="button" class="ml-top-btn" data-ml-open="more" aria-haspopup="dialog">Tiện ích</button>
        </div>
      </header>

      <div class="ml-main">
        <section class="ml-showcase"${stationBackdrop}>
          <div class="ml-showcase-aura"></div>
          <img class="ml-showcase-art" src="${showcaseUrl}" alt="${isRift ? "Archon Zero" : hero.name}" />
          <div class="ml-hero-card">
            <div class="ml-hero-meta">
              <div class="ml-hero-name">${isRift ? "CỔ THẦN ARCHON ZERO" : hero.name.toUpperCase()}</div>
              <div class="ml-hero-sub">${isRift ? `Trùm cuối Khe Nứt · Đã chọn: ${hero.name}` : skin.isSkin ? `✦ ${skin.name}` : hero.role}</div>
            </div>
            <div class="ml-hero-btns">
              <button type="button" class="ml-mini-btn" data-ml-open="skins" aria-haspopup="dialog">Skin ${skinNum}/${skins.length}</button>
              <button type="button" class="ml-mini-btn" data-ml-open="skills" aria-haspopup="dialog">Kỹ năng</button>
            </div>
          </div>
        </section>

        <section class="ml-play-panel">
          <button type="button" class="ml-mode-select" data-ml-open="modes" aria-haspopup="dialog">
            <span><small>Chế độ</small><strong>${activeMode.label}</strong></span>
            <span class="ml-mode-caret" aria-hidden="true">⌄</span>
          </button>

          <div class="ml-mode-hint">${modeMeta}</div>

          <div class="ml-diff-row">
            <span class="ml-diff-label">${selectedModeId === "pk" ? "ĐỐI THỦ" : "ĐỘ KHÓ"}</span>
            <div class="ml-diff-seg" role="group" aria-label="Độ khó" style="--difficulty-count:${segItems.length}">
              ${segItems.map((s) => `
                <button type="button" class="ml-seg-btn ${s.active ? "is-active" : ""}" data-ml-diff="${s.id}" aria-pressed="${s.active}">${s.label}</button>
              `).join("")}
            </div>
          </div>

          <div class="ml-start-actions">
            <button type="button" class="ml-start-btn" data-ml-start>${activeMode.cta}</button>
            ${selectedModeId === "solo" ? '<button type="button" class="ml-top-btn ml-boss-shortcut" data-ml-campaign-start>Boss Chiến dịch</button>' : ""}
          </div>
        </section>
      </div>

      <footer class="ml-roster" aria-label="Chọn chiến binh">
        ${roster
          .map((h, idx) => {
            const hSkinId = getSelectedSkin(h.id);
            const hSkin = getHeroSkinDisplay(h, hSkinId);
            const thumbKey = heroKey(h.id, "idle", hSkinId);
            const thumbUrl = extractTextureUrl(scene, thumbKey) || extractTextureUrl(scene, heroKey(h.id, "idle"));
            const active = idx === selectedHeroIdx;
            return `
              <button type="button" class="ml-roster-card ${active ? "is-active" : ""}" data-ml-hero="${idx}" aria-pressed="${active}" style="--card-accent:${hex(hSkin.color)}">
                <img src="${thumbUrl}" alt="" />
                <span>${h.name}</span>
              </button>
            `;
          })
          .join("")}
      </footer>
    `;
    root.querySelector(".ml-roster")?.scrollTo({ left: oldRosterScroll });

    root.querySelectorAll<HTMLElement>("[data-ml-hero]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ensureAudio();
        const idx = Number(btn.dataset.mlHero);
        if (idx === selectedHeroIdx) return;
        selectedHeroIdx = idx;
        sfx.select();
        voice.playSelect(roster[idx].id);
        renderLobby();
      });
    });

    root.querySelectorAll<HTMLElement>("[data-ml-diff]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ensureAudio();
        const val = btn.dataset.mlDiff as DifficultyLevel;
        if (selectedModeId === "echo") echoDifficulty = parseEchoDifficulty(btn.dataset.mlDiff);
        else if (selectedModeId === "pk") botDiff = val;
        else setDifficulty(val);
        sfx.select();
        renderLobby();
      });
    });

    root.querySelector("[data-ml-open='skins']")?.addEventListener("click", showSkinSheet);
    root.querySelector("[data-ml-open='skills']")?.addEventListener("click", showSkillsSheet);
    root.querySelector("[data-ml-open='shop']")?.addEventListener("click", () => openPlayerPanel("shop", renderLobby));
    root.querySelector("[data-ml-open='account']")?.addEventListener("click", () => openPlayerPanel("account", renderLobby));
    root.querySelector("[data-ml-open='modes']")?.addEventListener("click", showModeSheet);
    root.querySelector("[data-ml-open='more']")?.addEventListener("click", showMoreSheet);
    root.querySelector("[data-ml-campaign-start]")?.addEventListener("click", () => {
      ensureAudio();
      host.openBossChallenge(getHero());
    });
    root.querySelector("[data-ml-nav='training']")?.addEventListener("click", () => {
      ensureAudio();
      sfx.confirm();
      host.launchTrainingFromMobile(getHero().id);
    });
    root.querySelector("[data-ml-start]")?.addEventListener("click", () => {
      ensureAudio();
      sfx.confirm();
      if (selectedModeId === "frontier" || selectedModeId === "dispatch") {
        host.launchFromMobile({ mode: selectedModeId, heroId: getHero().id });
        return;
      }
      host.launchFromMobile({
        mode: selectedModeId as GameMode,
        heroId: getHero().id,
        botDifficulty: selectedModeId === "pk" ? botDiff : undefined,
        echoDifficulty,
      });
    });
  };

  renderLobby();

  cleanupFn = () => {
    closeModal(false);
    modal.removeEventListener("keydown", closeOnEscape);
    root.innerHTML = "";
    root.style.removeProperty("--ml-accent");
  };
}
