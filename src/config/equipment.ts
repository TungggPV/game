import type { HeroMods } from "./content";
import type { CampaignBossId } from "./campaignBosses";
import { CAMPAIGN_TROPHIES } from "./campaignTrophies";

export type EquipmentSlot = "weapon" | "armor" | "module";
export type EquipmentRarity = "common" | "rare" | "epic" | "legendary";
export type BossMaterial = "ember" | "phase" | "star";
export type EquipmentMaterial = "alloy" | "prism" | BossMaterial | CampaignBossId;
export type LegendaryRank = 1 | 2;
export type Equipment = {
  owned: Record<string, number>;
  rarity: Partial<Record<string, EquipmentRarity>>;
  equipped: Partial<Record<EquipmentSlot, string>>;
  materials: Record<EquipmentMaterial, number>;
  resonance: Partial<Record<string, LegendaryRank>>;
  supplyDate: string;
};

export const EQUIPMENT_SLOTS = { weapon: "Vũ khí", armor: "Giáp", module: "Mô-đun" } as const;
export const MAX_EQUIPMENT_LEVEL = 3;
export const DAILY_SUPPLY = 45;
export const EQUIPMENT_RARITIES = {
  common: { label: "Phổ thông", color: 0xb8d7e4, rank: 0 },
  rare: { label: "Hiếm", color: 0x58c9ff, rank: 1 },
  epic: { label: "Sử thi", color: 0xc992ff, rank: 2 },
  legendary: { label: "Huyền thoại", color: 0xffc65e, rank: 3 },
} as const;
export const EQUIPMENT_MATERIALS = {
  alloy: { name: "Mảnh Hợp Kim", color: 0x8de3c2, texture: "item_chip", icon: "/assets/items/upgrade_chip.png" },
  prism: { name: "Tinh Thể Lõi", color: 0xd3a4ff, texture: "item_energy", icon: "/assets/items/energy_crystal.png" },
  ember: { name: "Tâm Nham", color: 0xff9a56, texture: "core_card_overdrive", icon: "/assets/cores/overdrive.webp" },
  phase: { name: "Mảnh Đảo Pha", color: 0x70f4e5, texture: "core_card_dash", icon: "/assets/cores/dash.webp" },
  star: { name: "Hạch Quỹ Đạo", color: 0xc1a1ff, texture: "core_card_elemental", icon: "/assets/cores/elemental.webp" },
  ...CAMPAIGN_TROPHIES,
} as const;

export const LEGENDARY_UPGRADES = {
  1: { label: "Cộng hưởng I", parts: 2, alloy: 4, prism: 1, coins: 90 },
  2: { label: "Cộng hưởng II", parts: 3, alloy: 7, prism: 2, coins: 160 },
} as const;

type EquipmentEffect = { effect: string; detail: string };

export type LegendaryRecipe = EquipmentEffect & ({
  base: string;
  bossPart: BossMaterial;
} | {
  base?: never;
  bossPart: CampaignBossId;
}) & {
  alloy: number;
  prism: number;
  coins: number;
  source: string;
  resonance: Record<LegendaryRank, EquipmentEffect>;
};

export const CAMPAIGN_GEAR_EFFECTS = {
  "neon-warden": { hud: "ẢNH ĐAO", cooldown: [6.8, 6.2, 5.6], damage: [48, 63, 80] },
  "aegis-prime": { hud: "PHẢN ÁP", cooldown: [8.2, 7.5, 6.8], absorption: [38, 49, 60], energy: [10, 13, 17] },
  "abyssal-colossus": { hud: "MIỆNG LÒ", cooldown: [8.6, 7.8, 7], damage: [28, 39, 50], radius: [83, 96, 108] },
  "orbit-warden": { hud: "ĐẢO QUỸ ĐẠO", cooldown: [8, 7.2, 6.4], energy: [8, 12, 16] },
  "archon-zero": { hud: "ĐIỂM KỲ DỊ", cooldown: [9, 8.1, 7.2], damage: [51, 67, 86], radius: [158, 187, 230] },
} as const satisfies Record<CampaignBossId, object>;

type CatalogItem = {
  id: string;
  name: string;
  slot: EquipmentSlot;
  set: "forge" | "rift" | "orbit";
  price: number;
  stat: "damage" | "hp" | "heal" | "crit" | "speed" | "dash" | "energy" | "skill";
  amount: number;
  icon: string;
  lootOnly?: true;
  craft?: LegendaryRecipe;
};

export const EQUIPMENT_CATALOG = [
  { id: "forge_blade", name: "Lưỡi Nung Tinh", slot: "weapon", set: "forge", price: 60, stat: "damage", amount: 5, icon: "crimson_flare" },
  { id: "forge_plate", name: "Bản Giáp Hỏa Lõi", slot: "armor", set: "forge", price: 55, stat: "hp", amount: 14, icon: "fortress" },
  { id: "forge_module", name: "Tụ Hút Nhiệt", slot: "module", set: "forge", price: 50, stat: "heal", amount: 2, icon: "overdrive" },
  { id: "rift_blade", name: "Lưỡi Cắt Quỹ Đạo", slot: "weapon", set: "rift", price: 60, stat: "crit", amount: 2, icon: "void_reaper" },
  { id: "rift_plate", name: "Áo Giáp Bẻ Hướng", slot: "armor", set: "rift", price: 55, stat: "speed", amount: 4, icon: "aerial" },
  { id: "rift_module", name: "Mô-đun Lướt Pha", slot: "module", set: "rift", price: 50, stat: "dash", amount: 6, icon: "dash" },
  { id: "orbit_blade", name: "Kiếm Trường Quỹ Đạo", slot: "weapon", set: "orbit", price: 65, stat: "energy", amount: 7, icon: "nova_blade", lootOnly: true },
  { id: "orbit_plate", name: "Giáp Vành Phi Tinh", slot: "armor", set: "orbit", price: 60, stat: "hp", amount: 11, icon: "cryo_archon", lootOnly: true },
  { id: "orbit_module", name: "Buồng Lõi Vệ Tinh", slot: "module", set: "orbit", price: 60, stat: "skill", amount: 4, icon: "elemental", lootOnly: true },
  {
    id: "forge_legend", name: "Hỏa Tâm Phá Giáp", slot: "weapon", set: "forge", price: 65, stat: "damage", amount: 5, icon: "crimson_flare",
    craft: {
      base: "forge_blade", bossPart: "ember", alloy: 9, prism: 2, coins: 140, effect: "Vết Nứt Hỏa Tâm",
      detail: "Đòn nặng trúng làm mặt đất phát nổ sau 0,55 giây, gây sát thương và hao thế thủ. Hồi 8 giây.",
      source: "Titan Hỏa Lõi, Titan Lò Nham hoặc boss Chiến dịch vùng dung nham.",
      resonance: {
        1: { effect: "Vết Nứt Dung Nham", detail: "Vụ nổ mở rộng, gây thêm sát thương và bào thế thủ mạnh hơn. Hồi 7 giây." },
        2: { effect: "Hỏa Tâm Song Chấn", detail: "Vụ nổ mạnh hơn và để lại dư chấn thứ hai sau 0,34 giây. Hồi 6 giây." },
      },
    },
  },
  {
    id: "rift_legend", name: "Giáp Ảnh Khe Pha", slot: "armor", set: "rift", price: 65, stat: "speed", amount: 4, icon: "aerial",
    craft: {
      base: "rift_plate", bossPart: "phase", alloy: 8, prism: 2, coins: 140, effect: "Khiên Ảnh",
      detail: "Né chuẩn bật khiên trong 2,5 giây, chặn 50% sát thương của đòn kế tiếp. Hồi 7 giây.",
      source: "Người Gác Ga, Liệp Khuyển Hồ Quang hoặc boss Chiến dịch thành phố và phòng thí nghiệm.",
      resonance: {
        1: { effect: "Khiên Ảnh Cường Hóa", detail: "Khiên tồn tại 3,1 giây và chặn 65% sát thương đòn kế tiếp. Hồi 6,2 giây." },
        2: { effect: "Khiên Ảnh Song Tầng", detail: "Trong 3,6 giây, khiên chặn 75% sát thương đòn đầu và 45% đòn thứ hai. Hồi 5,5 giây." },
      },
    },
  },
  {
    id: "orbit_legend", name: "Lõi Vệ Tinh Thiên Đỉnh", slot: "module", set: "orbit", price: 65, stat: "skill", amount: 4, icon: "elemental",
    craft: {
      base: "orbit_module", bossPart: "star", alloy: 8, prism: 3, coins: 140, effect: "Tia Thiên Đỉnh",
      detail: "Đòn đánh trúng khi đang trên không gọi tia vệ tinh đánh xuống vị trí đối thủ. Hồi 7 giây.",
      source: "Hộ Vệ Nhật Thực, Vệ Binh Hoàng Hôn hoặc boss Chiến dịch quỹ đạo và hư không.",
      resonance: {
        1: { effect: "Tia Thiên Đỉnh Hội Tụ", detail: "Tia vệ tinh gây thêm sát thương trong vùng rộng hơn và làm chậm 1,6 giây. Hồi 6 giây." },
        2: { effect: "Thiên Đỉnh Liên Kích", detail: "Tia chính mạnh hơn, làm chậm 2 giây rồi phóng tia phụ vào một địch khác ở gần. Hồi 5 giây." },
      },
    },
  },
  {
    id: "campaign_neon-warden", name: "Ảnh Đao Neon", slot: "weapon", set: "rift", price: 80, stat: "crit", amount: 2, icon: "dash",
    craft: {
      bossPart: "neon-warden", alloy: 6, prism: 1, coins: 120, effect: "Nhát Chém Tàn Ảnh",
      detail: "Lướt rồi đánh thường trúng để tàn ảnh chém xuyên qua đối thủ. Hồi 6,8 giây.",
      source: "Neon Warden · Boss Chiến dịch Ác Mộng",
      resonance: {
        1: { effect: "Ảnh Đao Xuyên Sườn", detail: "Tàn ảnh gây thêm sát thương, quét rộng hơn. Hồi 6,2 giây." },
        2: { effect: "Ảnh Đao Xé Mạch", detail: "Vệt chém đạt uy lực và tầm quét tối đa. Hồi 5,6 giây." },
      },
    },
  },
  {
    id: "campaign_aegis-prime", name: "Giáp Thành Lũy Đảo Áp", slot: "armor", set: "rift", price: 80, stat: "hp", amount: 13, icon: "fortress",
    craft: {
      bossPart: "aegis-prime", alloy: 6, prism: 1, coins: 120, effect: "Khiên Phản Áp",
      detail: "Né chuẩn dựng khiên trong 3 giây. Chặn 38% đòn kế tiếp và đổi lực va chạm thành 10 năng lượng. Hồi 8,2 giây.",
      source: "Aegis Prime · Boss Chiến dịch Ác Mộng",
      resonance: {
        1: { effect: "Khiên Phản Áp Tụ Điện", detail: "Khiên chặn 49% đòn kế tiếp, nạp 13 năng lượng. Hồi 7,5 giây." },
        2: { effect: "Khiên Phản Áp Cao Thế", detail: "Khiên chặn 60% đòn kế tiếp, nạp 17 năng lượng. Hồi 6,8 giây." },
      },
    },
  },
  {
    id: "campaign_abyssal-colossus", name: "Chùy Tim Lò", slot: "weapon", set: "forge", price: 80, stat: "damage", amount: 4, icon: "overdrive",
    craft: {
      bossPart: "abyssal-colossus", alloy: 7, prism: 1, coins: 135, effect: "Miệng Lò Song Chấn",
      detail: "Chiêu 2 trúng mở hai miệng lò luân phiên phun dung nham ngay dưới vùng giao tranh. Hồi 8,6 giây.",
      source: "Abyssal Colossus · Boss Chiến dịch Ác Mộng",
      resonance: {
        1: { effect: "Miệng Lò Dâng Nhiệt", detail: "Hai cột dung nham đánh rộng hơn và gây thêm sát thương. Hồi 7,8 giây." },
        2: { effect: "Miệng Lò Vỡ Đập", detail: "Vùng phun rộng nhất và dư nhiệt mạnh nhất. Hồi 7 giây." },
      },
    },
  },
  {
    id: "campaign_orbit-warden", name: "Lõi Neo Không Trọng Lực", slot: "module", set: "orbit", price: 80, stat: "dash", amount: 5, icon: "aerial",
    craft: {
      bossPart: "orbit-warden", alloy: 7, prism: 2, coins: 135, effect: "Đảo Quỹ Đạo",
      detail: "Đánh trúng trên không khi Lướt đang hồi để đặt lại hồi Lướt và nạp 8 năng lượng. Hồi 8 giây.",
      source: "Orbit Warden · Boss Chiến dịch Ác Mộng",
      resonance: {
        1: { effect: "Đảo Quỹ Đạo Tiếp Lực", detail: "Đặt lại hồi Lướt và nạp 12 năng lượng. Hồi 7,2 giây." },
        2: { effect: "Đảo Quỹ Đạo Ly Tâm", detail: "Đặt lại hồi Lướt và nạp 16 năng lượng. Hồi 6,4 giây." },
      },
    },
  },
  {
    id: "campaign_archon-zero", name: "Vương Miện Kỳ Dị", slot: "module", set: "orbit", price: 80, stat: "skill", amount: 4, icon: "void_reaper",
    craft: {
      bossPart: "archon-zero", alloy: 8, prism: 2, coins: 150, effect: "Điểm Kỳ Dị",
      detail: "Chiêu 1 và Chiêu 2 trúng cùng địch trong 4 giây tạo hố xoáy, hút quái gần và làm chậm cả boss. Hồi 9 giây.",
      source: "Archon Zero · Boss Chiến dịch Ác Mộng",
      resonance: {
        1: { effect: "Điểm Kỳ Dị Hội Tụ", detail: "Hố xoáy lớn hơn, gây thêm sát thương và làm chậm lâu hơn. Hồi 8,1 giây." },
        2: { effect: "Điểm Kỳ Dị Nuốt Sáng", detail: "Vùng hút, sát thương và thời gian làm chậm đạt mức tối đa. Hồi 7,2 giây." },
      },
    },
  },
] as const satisfies readonly CatalogItem[];

export type EquipmentItem = CatalogItem;
export type GearAction = "buy" | "upgrade" | "equip" | "unequip";
export const LEGENDARY_ITEMS = EQUIPMENT_CATALOG.filter((item) => "craft" in item);
type LegendaryItem = typeof LEGENDARY_ITEMS[number];
type SetLegendaryItem = Extract<LegendaryItem, { craft: { base: string } }>;
export const SET_LEGENDARY_ITEMS = LEGENDARY_ITEMS.filter((item): item is SetLegendaryItem => "base" in item.craft);
export const CAMPAIGN_LEGENDARY_ITEMS = LEGENDARY_ITEMS.filter((item): item is Exclude<LegendaryItem, SetLegendaryItem> => !("base" in item.craft));

export const EQUIPMENT_SETS = {
  forge: {
    name: "Lò Rèn", effect: "Dư Nhiệt", color: 0xff9a56,
    bonus: "+5% sát thương. Đòn nặng trúng tạo sóng lửa mỗi 5 giây.",
    full: "Sóng lửa rộng hơn và mạnh hơn.",
  },
  rift: {
    name: "Khe Pha", effect: "Dấu Pha", color: 0x70f4e5,
    bonus: "+15% tốc nạp năng lượng. Né chuẩn đánh dấu đòn đánh trúng kế tiếp để dội xung.",
    full: "Dấu tồn tại lâu hơn, dội xung mạnh hơn và hồi thêm năng lượng.",
  },
  orbit: {
    name: "Vệ Tinh", effect: "Chùm Hội Tụ", color: 0xc1a1ff,
    bonus: "−4% hồi chiêu. Đánh, Chiêu 1 và Chiêu 2 đều trúng trong 6 giây sẽ gọi vệ tinh bắn.",
    full: "Chùm tia quét rộng hơn và mạnh hơn.",
  },
} as const;
export type EquipmentSet = keyof typeof EQUIPMENT_SETS;

export const BOSS_SET_RESONANCE = {
  forge: {
    title: "Nung Giáp", hud: "NUNG GIÁP", cooldown: 14, window: 5,
    trigger: "Dùng cả Chiêu 1 và Chiêu 2 đánh trúng cùng boss trong 5 giây.",
    detail: "Nổ cột dung nham, bào thế thủ hoặc bóc một lớp giáp của boss Chiến dịch.",
  },
  rift: {
    title: "Phản Ảnh", hud: "PHẢN ẢNH", cooldown: 13, window: 3.5,
    trigger: "Né chuẩn đòn của boss rồi đánh trúng chính boss đó trong 3,5 giây.",
    detail: "Tàn ảnh phản kích làm lộ mạch. Boss nhận thêm 22% sát thương từ bạn trong 4 giây.",
  },
  orbit: {
    title: "Vệ Tinh Tam Điểm", hud: "TAM ĐIỂM", cooldown: 16, window: 6,
    trigger: "Đánh thường, Chiêu 1 và Chiêu 2 cùng trúng một boss trong 6 giây. Thực hiện ít nhất một đòn trên không.",
    detail: "Ba tia liên tiếp bám theo boss. Tia cuối bào thế thủ mạnh hơn.",
  },
} as const;

export const BOSS_SET_ULTIMATES = {
  forge: { name: "Thiên Chùy Dung Nham", detail: "Giáng chùy khi boss giáp đang lấy đà để phá hai lớp giáp Chiến dịch hoặc phá thế thủ boss Đột Kích." },
  rift: { name: "Ảnh Trảm Xuyên Pha", detail: "Nhát chém thứ hai trúng đầu nhịp nạp sẽ ngắt tuyệt kỹ và làm lộ mạch." },
  orbit: { name: "Thiên Phá Vệ Tinh", detail: "Tia hội tụ cuối trúng cuối nhịp nạp sẽ cắt tuyệt kỹ ngay trước khi boss tung đòn." },
} as const;

export type SetCounterWindup = { progress: number; duration: number };
export function inSetCounterWindow(set: EquipmentSet, progress: number) {
  return progress >= 0 && progress < 1 && (set === "forge" || (set === "rift" ? progress < 0.6 : progress >= 0.6));
}

export function bossSetPieces(set: EquipmentSet): EquipmentItem[] {
  const legendary = SET_LEGENDARY_ITEMS.find((item) => item.set === set);
  if (!legendary) return [];
  return EQUIPMENT_CATALOG.filter((item) => item.set === set && item.id !== legendary.craft.base
    && (!("craft" in item) || item.id === legendary.id));
}

export function hasBossSetEquipped(equipment: Equipment, set: EquipmentSet) {
  const pieces = bossSetPieces(set);
  return pieces.length === 3 && pieces.every((piece) => equipment.owned[piece.id] && equipment.equipped[piece.slot] === piece.id);
}

const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value)
  ? value as Record<string, unknown> : {};

export function normalizeEquipment(value: unknown, legacyBossVictories: readonly CampaignBossId[] = []): Equipment {
  const raw = record(value);
  const levels = record(raw.owned);
  const oldRarity = record(raw.rarity);
  const slots = record(raw.equipped);
  const rawMaterials = record(raw.materials);
  const rawResonance = record(raw.resonance);
  const owned: Equipment["owned"] = {};
  const rarity: Equipment["rarity"] = {};
  const equipped: Equipment["equipped"] = {};
  const resonance: Equipment["resonance"] = {};
  for (const item of EQUIPMENT_CATALOG) {
    const { id, slot } = item;
    const rank = levels[id];
    if (typeof rank !== "number" || !Number.isInteger(rank) || rank < 1 || rank > MAX_EQUIPMENT_LEVEL) continue;
    owned[id] = rank;
    const grade = oldRarity[id];
    rarity[id] = "craft" in item ? "legendary"
      : typeof grade === "string" && Object.hasOwn(EQUIPMENT_RARITIES, grade) ? grade as EquipmentRarity : "common";
    const resonanceRank = rawResonance[id];
    if ("craft" in item && (resonanceRank === 1 || resonanceRank === 2)) resonance[id] = resonanceRank;
    if (slots[slot] === id) equipped[slot] = id;
  }
  const date = raw.supplyDate;
  const materials = Object.fromEntries(Object.keys(EQUIPMENT_MATERIALS).map((key) => {
    const amount = rawMaterials[key];
    const fallback = legacyBossVictories.some((id) => id === key) && !Object.hasOwn(rawMaterials, key) ? 1 : 0;
    return [key, typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 0 ? amount : fallback];
  })) as Equipment["materials"];
  return { owned, rarity, equipped, materials, resonance, supplyDate: typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "" };
}

export function equipmentCost(item: EquipmentItem, level: number) {
  return item.price * (level + 1);
}

export function equipmentRecipe(level: number) {
  return level === 1 ? { alloy: 3, prism: 0 } : { alloy: 6, prism: 1 };
}

export function equipmentSalvage(level: number, rarity: EquipmentRarity) {
  const grade = EQUIPMENT_RARITIES[rarity].rank;
  return { alloy: 1 + grade + 2 * (level - 1), prism: Number(grade >= 2) + Number(level === MAX_EQUIPMENT_LEVEL) };
}

export function canCraftEquipment(item: EquipmentItem, equipment: Equipment, coins: number) {
  const recipe = item.craft;
  return !!recipe && !equipment.owned[item.id] && (!recipe.base || !!equipment.owned[recipe.base]) && coins >= recipe.coins
    && equipment.materials.alloy >= recipe.alloy && equipment.materials.prism >= recipe.prism
    && equipment.materials[recipe.bossPart] >= 1;
}

export function nextLegendaryRank(rank?: LegendaryRank): LegendaryRank | undefined {
  if (rank === 2) return undefined;
  return rank === 1 ? 2 : 1;
}

export function canUpgradeLegendary(item: EquipmentItem, equipment: Equipment, coins: number, rank: LegendaryRank) {
  const recipe = LEGENDARY_UPGRADES[rank];
  return !!recipe && !!item.craft && !!equipment.owned[item.id] && nextLegendaryRank(equipment.resonance[item.id]) === rank
    && coins >= recipe.coins && equipment.materials.alloy >= recipe.alloy && equipment.materials.prism >= recipe.prism
    && equipment.materials[item.craft.bossPart] >= recipe.parts;
}

function statValue(item: EquipmentItem, level: number, rarity: EquipmentRarity) {
  return Math.round(item.amount * level * (1 + EQUIPMENT_RARITIES[rarity].rank * 0.22));
}

export function equipmentBonus(item: EquipmentItem, level: number, rarity: EquipmentRarity = "common") {
  const value = statValue(item, level, rarity);
  switch (item.stat) {
    case "damage": return `+${value}% sát thương`;
    case "hp": return `+${value} HP tối đa`;
    case "heal": return `+${value} HP khi hạ địch`;
    case "crit": return `+${value} điểm % chí mạng`;
    case "speed": return `+${value}% tốc chạy`;
    case "dash": return `−${value}% hồi lướt`;
    case "energy": return `+${value}% tốc nạp năng lượng`;
    case "skill": return `−${value}% hồi chiêu`;
  }
}

export function equipmentSetCounts(equipment: Equipment) {
  const counts: Record<EquipmentSet, number> = { forge: 0, rift: 0, orbit: 0 };
  for (const item of EQUIPMENT_CATALOG) {
    if (equipment.equipped[item.slot] === item.id) counts[item.set] += 1;
  }
  return counts;
}

export function applyEquipment(mods: HeroMods, equipment: Equipment) {
  const sets = equipmentSetCounts(equipment);
  for (const item of EQUIPMENT_CATALOG) {
    if (equipment.equipped[item.slot] !== item.id) continue;
    const value = statValue(item, equipment.owned[item.id], equipment.rarity[item.id] ?? "common");
    switch (item.stat) {
      case "damage": mods.damage *= 1 + value / 100; break;
      case "hp": mods.maxHp += value; break;
      case "heal": mods.healOnKill += value; break;
      case "crit": mods.crit += value / 100; break;
      case "speed": mods.speed *= 1 + value / 100; break;
      case "dash": mods.dashCooldown *= 1 - value / 100; break;
      case "energy": mods.energyGain *= 1 + value / 100; break;
      case "skill": mods.cooldown *= 1 - value / 100; break;
    }
  }
  if (sets.forge >= 2) mods.damage *= 1.05;
  if (sets.rift >= 2) mods.energyGain *= 1.15;
  if (sets.orbit >= 2) mods.cooldown *= 0.96;
  return mods;
}

export function supplyDay() {
  return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
}
