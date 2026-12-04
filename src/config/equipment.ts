import type { HeroMods } from "./content";

export type EquipmentSlot = "weapon" | "armor" | "module";
export type Equipment = {
  owned: Record<string, number>;
  equipped: Partial<Record<EquipmentSlot, string>>;
  supplyDate: string;
};

export const EQUIPMENT_SLOTS = { weapon: "Vũ khí", armor: "Giáp", module: "Mô-đun" } as const;
export const MAX_EQUIPMENT_LEVEL = 3;
export const DAILY_SUPPLY = 45;

export const EQUIPMENT_CATALOG = [
  { id: "forge_blade", name: "Lưỡi Nung Tinh", slot: "weapon", set: "forge", price: 60, stat: "damage", amount: 5, icon: "crimson_flare" },
  { id: "forge_plate", name: "Bản Giáp Hỏa Lõi", slot: "armor", set: "forge", price: 55, stat: "hp", amount: 14, icon: "fortress" },
  { id: "forge_module", name: "Tụ Hút Nhiệt", slot: "module", set: "forge", price: 50, stat: "heal", amount: 2, icon: "overdrive" },
  { id: "rift_blade", name: "Lưỡi Cắt Quỹ Đạo", slot: "weapon", set: "rift", price: 60, stat: "crit", amount: 2, icon: "void_reaper" },
  { id: "rift_plate", name: "Áo Giáp Bẻ Hướng", slot: "armor", set: "rift", price: 55, stat: "speed", amount: 4, icon: "aerial" },
  { id: "rift_module", name: "Mô-đun Lướt Pha", slot: "module", set: "rift", price: 50, stat: "dash", amount: 6, icon: "dash" },
] as const;

export type EquipmentItem = typeof EQUIPMENT_CATALOG[number];
export type GearAction = "buy" | "upgrade" | "equip" | "unequip";

export const EQUIPMENT_SETS = {
  forge: { name: "Lò Rèn", bonus: "+5% sát thương khi lắp từ 2 món" },
  rift: { name: "Khe Pha", bonus: "+15% tốc độ nạp năng lượng khi lắp từ 2 món" },
} as const;

const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value)
  ? value as Record<string, unknown> : {};

export function normalizeEquipment(value: unknown): Equipment {
  const raw = record(value);
  const levels = record(raw.owned);
  const slots = record(raw.equipped);
  const owned: Equipment["owned"] = {};
  const equipped: Equipment["equipped"] = {};
  for (const { id, slot } of EQUIPMENT_CATALOG) {
    const rank = levels[id];
    if (typeof rank !== "number" || !Number.isInteger(rank) || rank < 1 || rank > MAX_EQUIPMENT_LEVEL) continue;
    owned[id] = rank;
    if (slots[slot] === id) equipped[slot] = id;
  }
  const date = raw.supplyDate;
  return { owned, equipped, supplyDate: typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "" };
}

export function equipmentCost(item: EquipmentItem, level: number) {
  return level === 0 ? item.price : item.price * (level + 1);
}

export function equipmentBonus(item: EquipmentItem, level: number) {
  const value = item.amount * level;
  switch (item.stat) {
    case "damage": return `+${value}% sát thương`;
    case "hp": return `+${value} HP tối đa`;
    case "heal": return `+${value} HP khi hạ địch`;
    case "crit": return `+${value} điểm % chí mạng`;
    case "speed": return `+${value}% tốc chạy`;
    case "dash": return `−${value}% hồi lướt`;
  }
}

export function equipmentSetCounts(equipment: Equipment) {
  const counts = { forge: 0, rift: 0 };
  for (const item of EQUIPMENT_CATALOG) {
    if (equipment.equipped[item.slot] === item.id) counts[item.set] += 1;
  }
  return counts;
}

export function applyEquipment(mods: HeroMods, equipment: Equipment) {
  const sets = equipmentSetCounts(equipment);
  for (const item of EQUIPMENT_CATALOG) {
    if (equipment.equipped[item.slot] !== item.id) continue;
    const value = item.amount * equipment.owned[item.id];
    switch (item.stat) {
      case "damage": mods.damage *= 1 + value / 100; break;
      case "hp": mods.maxHp += value; break;
      case "heal": mods.healOnKill += value; break;
      case "crit": mods.crit += value / 100; break;
      case "speed": mods.speed *= 1 + value / 100; break;
      case "dash": mods.dashCooldown *= 1 - value / 100; break;
    }
  }
  if (sets.forge >= 2) mods.damage *= 1.05;
  if (sets.rift >= 2) mods.energyGain *= 1.15;
  return mods;
}

export function supplyDay() {
  return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
}
