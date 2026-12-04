import type { HeroMods } from "./content";

export type EquipmentSlot = "weapon" | "armor" | "module";
export type EquipmentRarity = "common" | "rare" | "epic" | "legendary";
export type BossMaterial = "ember" | "phase" | "star";
export type EquipmentMaterial = "alloy" | "prism" | BossMaterial;
export type Equipment = {
  owned: Record<string, number>;
  rarity: Partial<Record<string, EquipmentRarity>>;
  equipped: Partial<Record<EquipmentSlot, string>>;
  materials: Record<EquipmentMaterial, number>;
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
} as const;

export type LegendaryRecipe = {
  base: string;
  bossPart: BossMaterial;
  alloy: number;
  prism: number;
  coins: number;
  effect: string;
  detail: string;
  source: string;
};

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
    },
  },
  {
    id: "rift_legend", name: "Giáp Ảnh Khe Pha", slot: "armor", set: "rift", price: 65, stat: "speed", amount: 4, icon: "aerial",
    craft: {
      base: "rift_plate", bossPart: "phase", alloy: 8, prism: 2, coins: 140, effect: "Khiên Ảnh",
      detail: "Né chuẩn bật khiên trong 2,5 giây, chặn 50% sát thương của đòn kế tiếp. Hồi 7 giây.",
      source: "Người Gác Ga, Liệp Khuyển Hồ Quang hoặc boss Chiến dịch thành phố và phòng thí nghiệm.",
    },
  },
  {
    id: "orbit_legend", name: "Lõi Vệ Tinh Thiên Đỉnh", slot: "module", set: "orbit", price: 65, stat: "skill", amount: 4, icon: "elemental",
    craft: {
      base: "orbit_module", bossPart: "star", alloy: 8, prism: 3, coins: 140, effect: "Tia Thiên Đỉnh",
      detail: "Đòn đánh trúng khi đang trên không gọi tia vệ tinh đánh xuống vị trí đối thủ. Hồi 7 giây.",
      source: "Hộ Vệ Nhật Thực, Vệ Binh Hoàng Hôn hoặc boss Chiến dịch quỹ đạo và hư không.",
    },
  },
] as const satisfies readonly CatalogItem[];

export type EquipmentItem = CatalogItem;
export type GearAction = "buy" | "upgrade" | "equip" | "unequip";
export const LEGENDARY_ITEMS = EQUIPMENT_CATALOG.filter((item) => "craft" in item);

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

const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value)
  ? value as Record<string, unknown> : {};

export function normalizeEquipment(value: unknown): Equipment {
  const raw = record(value);
  const levels = record(raw.owned);
  const oldRarity = record(raw.rarity);
  const slots = record(raw.equipped);
  const rawMaterials = record(raw.materials);
  const owned: Equipment["owned"] = {};
  const rarity: Equipment["rarity"] = {};
  const equipped: Equipment["equipped"] = {};
  for (const item of EQUIPMENT_CATALOG) {
    const { id, slot } = item;
    const rank = levels[id];
    if (typeof rank !== "number" || !Number.isInteger(rank) || rank < 1 || rank > MAX_EQUIPMENT_LEVEL) continue;
    owned[id] = rank;
    const grade = oldRarity[id];
    rarity[id] = "craft" in item ? "legendary"
      : typeof grade === "string" && Object.hasOwn(EQUIPMENT_RARITIES, grade) ? grade as EquipmentRarity : "common";
    if (slots[slot] === id) equipped[slot] = id;
  }
  const date = raw.supplyDate;
  const materials = { alloy: 0, prism: 0, ember: 0, phase: 0, star: 0 };
  for (const key of Object.keys(EQUIPMENT_MATERIALS) as EquipmentMaterial[]) {
    const amount = rawMaterials[key];
    if (typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 0) materials[key] = amount;
  }
  return { owned, rarity, equipped, materials, supplyDate: typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "" };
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
  return !!recipe && !equipment.owned[item.id] && !!equipment.owned[recipe.base] && coins >= recipe.coins
    && equipment.materials.alloy >= recipe.alloy && equipment.materials.prism >= recipe.prism
    && equipment.materials[recipe.bossPart] >= 1;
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
