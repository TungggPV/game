import type { Hero } from "../entities/Hero";
import { HERO_CORES, type CoreSignature } from "../config/heroCores";

export type CoreRarity = "common" | "rare" | "epic" | "legendary";
export type SynergyTag = "Dash" | "Aerial" | "Elemental" | "Berserk" | "Fortress";
export type CoreRank = 1 | 2 | 3;

export type ArmorCore = {
  id: string;
  name: string;
  rarity: CoreRarity;
  tags: readonly SynergyTag[];
  desc: string;
  apply?: (hero: Hero) => void;
  signature?: CoreSignature;
};

export type CoreLoadoutEntry = { core: ArmorCore; rank: CoreRank };
export type CoreDraftOptions = { choices: readonly ArmorCore[]; upgrades: readonly CoreLoadoutEntry[] };

export const RARITY_COLORS: Record<CoreRarity, { main: number; str: string; bg: number; label: string }> = {
  common: { main: 0xc5dbe8, str: "#c5dbe8", bg: 0x141f2e, label: "PHỔ THÔNG" },
  rare: { main: 0x63e7ff, str: "#63e7ff", bg: 0x092b45, label: "HIẾM" },
  epic: { main: 0xbc92ff, str: "#bc92ff", bg: 0x2b1045, label: "SỬ THI" },
  legendary: { main: 0xffdc87, str: "#ffdc87", bg: 0x453509, label: "HUYỀN THOẠI" },
};

export const CORE_FAMILIES: Record<SynergyTag, { name: string; art: string; color: number }> = {
  Dash: { name: "Cơ Động", art: "dash", color: 0x67faed },
  Aerial: { name: "Không Chiến", art: "aerial", color: 0xffa35d },
  Elemental: { name: "Nguyên Tố", art: "elemental", color: 0x93ccff },
  Berserk: { name: "Cuồng Kích", art: "berserk", color: 0xff769f },
  Fortress: { name: "Hộ Giáp", art: "fortress", color: 0x9cf0b7 },
};

export const CORE_ART = [
  ...Object.values(CORE_FAMILIES).map((family) => family.art), "overdrive",
  ...new Set(HERO_CORES.map((core) => core.signature.heroId)),
];
export function coreArtKey(core: ArmorCore) {
  return "core_card_" + (core.signature?.heroId ?? (core.rarity === "legendary" ? "overdrive" : CORE_FAMILIES[core.tags[0]].art));
}

export const ARMOR_CORES: readonly ArmorCore[] = [
  // Cơ Động
  {
    id: "core_reflect_lightning", name: "Phản Quang", rarity: "rare", tags: ["Dash", "Elemental"],
    desc: "Lướt xuyên địch giật 35 sát thương và gắn ấn Điện. Hồi lướt nhanh hơn 15%.",
    apply: (h) => { h.mods.dashCooldown *= 0.85; },
  },
  {
    id: "core_time_dilation", name: "Thời Gian Ngưng Đọng", rarity: "epic", tags: ["Dash"],
    desc: "Né hoàn hảo làm chậm chiến trường thêm 0,25 giây. Đòn đánh thường phản kích gây gấp đôi sát thương.",
    apply: (h) => { h.mods.dashCooldown *= 0.8; },
  },
  {
    id: "core_storm_step", name: "Phong Lôi Bộ", rarity: "common", tags: ["Dash"],
    desc: "Lướt xa hơn 25% và giảm 30% hồi chiêu lướt.",
    apply: (h) => { h.mods.dashCooldown *= 0.7; },
  },
  {
    id: "core_echo_thruster", name: "Ảnh Lướt Song Trảm", rarity: "rare", tags: ["Dash", "Berserk"],
    desc: "Né hoàn hảo phóng một lưỡi năng lượng xuyên qua tối đa 3 mục tiêu.",
  },
  {
    id: "core_phase_battery", name: "Pin Pha Xung", rarity: "rare", tags: ["Dash", "Elemental"],
    desc: "Né hoàn hảo nạp thêm 10 năng lượng và rút 1,2 giây hồi chiêu K/L.",
  },
  // Không Chiến
  {
    id: "core_magma_slam", name: "Dung Nham Trụy", rarity: "rare", tags: ["Aerial", "Elemental"],
    desc: "Đòn cuối combo trên không tạo cột nham thạch khi đáp đất, thiêu đốt địch gần đó.",
  },
  {
    id: "core_meteor_drop", name: "Thiên Thạch Giáng", rarity: "common", tags: ["Aerial"],
    desc: "Đòn cuối combo trên không tạo sóng nện 38 sát thương khi đáp đất.",
  },
  {
    id: "core_aerial_dominance", name: "Thống Trị Bầu Trời", rarity: "rare", tags: ["Aerial"],
    desc: "Thêm một lượt nhảy mỗi lần rời đất và tăng 30% sát thương khi ở trên không.",
  },
  {
    id: "core_gravity_boots", name: "Ủng Trọng Lực", rarity: "epic", tags: ["Aerial", "Fortress"],
    desc: "Đáp đất mạnh phát xung kéo địch về gần hero. Hồi 1,4 giây.",
  },
  {
    id: "core_sky_relay", name: "Tiếp Sức Không Trung", rarity: "rare", tags: ["Aerial", "Dash"],
    desc: "Đánh thường trúng địch trên không hồi ngay lượt lướt và nạp 4 năng lượng. Hồi 0,8 giây.",
  },
  // Nguyên Tố
  {
    id: "core_permafrost", name: "Băng Vĩnh Cửu", rarity: "rare", tags: ["Elemental"],
    desc: "Tung K/L gây xung băng gần mục tiêu, làm chậm và gắn ấn Băng.",
    apply: (h) => { h.mods.cooldown *= 0.9; },
  },
  {
    id: "core_elemental_resonance", name: "Cộng Hưởng Nguyên Tố", rarity: "epic", tags: ["Elemental"],
    desc: "Phản ứng nguyên tố gây thêm 50% sát thương. Nạp năng lượng nhanh hơn 25%.",
    apply: (h) => { h.mods.energyGain *= 1.25; },
  },
  {
    id: "core_chain_reactor", name: "Mạch Điện Liên Hoàn", rarity: "epic", tags: ["Elemental", "Berserk"],
    desc: "Tung K/L giật sét lên tối đa 3 kẻ địch gần nhau. Hồi 2 giây.",
  },
  // Cuồng Kích
  {
    id: "core_branching_beam", name: "Kiếm Khí Phân Nhánh", rarity: "epic", tags: ["Berserk"],
    desc: "Đòn cuối combo phóng hai lưỡi năng lượng theo hai góc, xuyên qua địch.",
  },
  {
    id: "core_bloodlust", name: "Hấp Huyết Cuồng Nộ", rarity: "rare", tags: ["Berserk"],
    desc: "Hạ địch hồi 4 HP. Đánh boss đang vỡ giáp cũng hồi 4 HP mỗi 0,4 giây.",
    apply: (h) => { h.mods.healOnKill += 4; },
  },
  {
    id: "core_rage_catalyst", name: "Xúc Tác Cuồng Nộ", rarity: "rare", tags: ["Berserk"],
    desc: "Tăng 20% sát thương và thêm 20 điểm phần trăm tỉ lệ chí mạng.",
    apply: (h) => { h.mods.damage *= 1.2; h.mods.crit += 0.2; },
  },
  {
    id: "core_phantom_strike", name: "Ảo Ảnh Trảm", rarity: "epic", tags: ["Berserk", "Dash"],
    desc: "Đòn chí mạng gây 2,3 lần sát thương. Nạp ngay 20 năng lượng khi lắp.",
    apply: (h) => { h.energy = Math.min(100, h.energy + 20); },
  },
  {
    id: "core_redline", name: "Mạch Vượt Ngưỡng", rarity: "rare", tags: ["Berserk", "Aerial"],
    desc: "Đòn cuối combo trúng địch giảm 1 giây hồi chiêu K/L.",
  },
  // Hộ Giáp
  {
    id: "core_thorn_fortress", name: "Pháo Đài Gai", rarity: "rare", tags: ["Fortress", "Elemental"],
    desc: "Thêm 40 HP tối đa. Chịu đòn hoặc đỡ đòn chuẩn bắn mảnh đá gần hero. Hồi 1 giây.",
    apply: (h) => { h.mods.maxHp += 40; },
  },
  {
    id: "core_iron_will", name: "Ý Chí Sắt Đá", rarity: "common", tags: ["Fortress"],
    desc: "Thêm 120 HP tối đa và hồi đầy máu khi lắp.",
    apply: (h) => { h.mods.maxHp += 120; h.mods.healFull = true; },
  },
  {
    id: "core_hyper_shield", name: "Siêu Khiên Năng Lượng", rarity: "rare", tags: ["Fortress"],
    desc: "Thêm 60 HP tối đa và giảm 15% hồi chiêu K/L.",
    apply: (h) => { h.mods.maxHp += 60; h.mods.cooldown *= 0.85; },
  },
  {
    id: "core_titan_breaker", name: "Diệt Khổng Lồ", rarity: "epic", tags: ["Fortress"],
    desc: "Mỗi đòn đánh gây gấp đôi sát thương lên thanh thế thủ của địch.",
  },
  {
    id: "core_crystal_guard", name: "Khiên Pha Lê", rarity: "epic", tags: ["Fortress", "Elemental"],
    desc: "Tung K/L tạo khiên 2,4 giây, giảm 35% sát thương đòn kế tiếp. Hồi 5 giây.",
  },
  {
    id: "core_guard_repair", name: "Mạch Tự Vá", rarity: "rare", tags: ["Fortress", "Berserk"],
    desc: "Đỡ đòn chuẩn hoặc né hoàn hảo hồi 12 HP.",
  },
  // Overdrive
  {
    id: "core_overdrive_overload", name: "Quá Tải Hào Quang", rarity: "epic", tags: ["Berserk", "Elemental"],
    desc: "Sát thương khi Overdrive tăng thành 1,35 lần. Tốc độ nạp năng lượng tăng 30%.",
    apply: (h) => { h.mods.energyGain *= 1.3; },
  },
  {
    id: "core_astral_ascension", name: "Tinh Vân Thăng Hoa", rarity: "legendary", tags: ["Elemental", "Aerial"],
    desc: "Thêm 100 HP, tăng 35% sát thương và nạp năng lượng, giảm 20% hồi chiêu K/L.",
    apply: (h) => { h.mods.damage *= 1.35; h.mods.maxHp += 100; h.mods.energyGain *= 1.35; h.mods.cooldown *= 0.8; },
  },
  {
    id: "core_nova_capacitor", name: "Tụ Sao Bùng Nổ", rarity: "legendary", tags: ["Elemental", "Berserk"],
    desc: "Tung tuyệt kỹ phát xung 46 sát thương và kéo Overdrive lên ít nhất 8 giây.",
  },
];

export type SynergyCount = Record<SynergyTag, number>;
export const ALL_ARMOR_CORES = [...ARMOR_CORES, ...HERO_CORES];
export const CORE_RANK_LABEL: Record<CoreRank, string> = { 1: "I", 2: "II", 3: "III" };

export function heroCores(heroId: string) {
  return HERO_CORES.filter((core) => core.signature.heroId === heroId);
}

export function supportsCore(core: ArmorCore, heroId: string) {
  return !core.signature || core.signature.heroId === heroId;
}

export function nextCoreRank(rank: CoreRank): CoreRank | undefined {
  return rank === 1 ? 2 : rank === 2 ? 3 : undefined;
}

const SHARED_RANKS: Record<SynergyTag, [string, string]> = {
  Dash: ["Hồi lướt nhanh hơn 10%.", "Hồi lướt nhanh hơn 19%. Lướt xuyên địch phát thêm xung điện."],
  Aerial: ["Tăng 12% sát thương trên không.", "Tăng 24% sát thương trên không. Đáp đất mạnh tạo thêm sóng nện."],
  Elemental: ["Giảm 8% hồi chiêu K/L.", "Giảm 15% hồi chiêu K/L. Tung K/L phát thêm xung nguyên tố."],
  Berserk: ["Tăng 8% sát thương đòn cuối combo.", "Tăng 16% sát thương đòn cuối. Đánh trúng bằng đòn cuối phóng thêm kiếm khí."],
  Fortress: ["Thêm 15 HP tối đa.", "Thêm 30 HP tối đa. Đỡ đòn chuẩn tạo xung phản công."],
};

export function coreRankText(core: ArmorCore, rank: CoreRank) {
  if (core.signature) return core.signature.ranks[rank - 1];
  return rank === 1 ? core.desc : SHARED_RANKS[core.tags[0]][rank - 2];
}

export const SYNERGY_EFFECTS: Record<SynergyTag, { 2: string; 4: string }> = {
  Dash: {
    2: "Lướt xuyên địch giật 45 sát thương.",
    4: "Giảm 40% hồi lướt và thêm 0,1 giây miễn đòn.",
  },
  Aerial: {
    2: "Tăng 25% sát thương khi ở trên không.",
    4: "Thêm một lượt nhảy. Đáp đất mạnh gây sóng chấn động.",
  },
  Elemental: {
    2: "Tăng 30% sát thương phản ứng nguyên tố.",
    4: "Tung K/L gây thêm một vụ nổ nguyên tố.",
  },
  Berserk: {
    2: "Mỗi 10 combo tăng 5% sát thương, tối đa 40%.",
    4: "Dưới 40% HP hoặc trong Overdrive: đánh thường nhanh hơn 25%, hút 5% máu.",
  },
  Fortress: {
    2: "Giảm 25% sát thương nhận vào.",
    4: "Đỡ đòn chuẩn hồi 15% HP và làm choáng địch quanh hero.",
  },
};

export const calculateSynergies = (cores: readonly ArmorCore[]): SynergyCount => {
  const counts: SynergyCount = { Dash: 0, Aerial: 0, Elemental: 0, Berserk: 0, Fortress: 0 };
  for (const core of cores) for (const tag of core.tags) counts[tag] += 1;
  return counts;
};

export const getActiveSynergies = (cores: readonly ArmorCore[]) => {
  const counts = calculateSynergies(cores);
  return (Object.keys(counts) as SynergyTag[]).flatMap((tag) => {
    const count = counts[tag];
    if (count < 2) return [];
    const level = count >= 4 ? 4 : 2;
    return [{ tag, count, level, description: SYNERGY_EFFECTS[tag][level] }];
  });
};
