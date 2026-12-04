import { EQUIPMENT_CATALOG, type BossMaterial, type EquipmentItem, type EquipmentMaterial, type EquipmentRarity } from "./equipment";

export type GearDrop = { kind: "gear"; item: EquipmentItem; rarity: EquipmentRarity };
export type MaterialDrop = { kind: "material"; material: EquipmentMaterial; amount: number };
export type EquipmentDrop = GearDrop | MaterialDrop;
export type LootSource = "enemy" | "elite" | "boss" | "nightmare";

type DropTable = {
  gear: number;
  grades: [number, number, number, number];
  alloy: number;
  alloyChance: number;
  prism: number;
  prismChance: number;
};

const GRADES = ["common", "rare", "epic", "legendary"] as const;
const TABLES: Record<LootSource, DropTable> = {
  enemy: { gear: 0.18, grades: [75, 23, 2, 0], alloy: 1, alloyChance: 0.65, prism: 0, prismChance: 0 },
  elite: { gear: 0.58, grades: [30, 52, 17, 1], alloy: 2, alloyChance: 1, prism: 1, prismChance: 0.25 },
  boss: { gear: 1, grades: [0, 64, 30, 6], alloy: 4, alloyChance: 1, prism: 1, prismChance: 1 },
  nightmare: { gear: 1, grades: [0, 0, 78, 22], alloy: 6, alloyChance: 1, prism: 2, prismChance: 1 },
};

const LOOT_ITEMS = EQUIPMENT_CATALOG.filter((item: EquipmentItem) => !item.craft);
const STARTER_ITEMS = LOOT_ITEMS.filter((item: EquipmentItem) => !item.lootOnly);

export function bossCraftingMaterial(mode: string, stage: string, enemy: string, operation?: string): BossMaterial {
  if (mode === "forge" || operation === "foundry") return "ember";
  if (mode === "echo" || operation === "signal") return "phase";
  if (mode === "expedition" || operation === "orbit") return "star";
  if (mode === "solo" || mode === "coop") {
    if (stage === "lava") return "ember";
    if (stage === "orbit" || stage === "void") return "star";
  }
  if (enemy === "boss") return "ember";
  if (enemy === "archon_zero") return "star";
  return "phase";
}

export function rollEquipmentLoot(source: LootSource, random = Math.random, bossPart?: BossMaterial): EquipmentDrop[] {
  const table = TABLES[source];
  const result: EquipmentDrop[] = [];
  if (random() < table.gear) {
    let roll = random() * 100;
    let rarity: EquipmentRarity = "legendary";
    for (const [i, grade] of GRADES.entries()) {
      roll -= table.grades[i];
      if (roll < 0) {
        rarity = grade;
        break;
      }
    }
    const pool = rarity === "common" ? STARTER_ITEMS : LOOT_ITEMS;
    result.push({ kind: "gear", rarity, item: pool[Math.floor(random() * pool.length)] });
  }
  if (random() < table.alloyChance) result.push({ kind: "material", material: "alloy", amount: table.alloy });
  if (random() < table.prismChance) result.push({ kind: "material", material: "prism", amount: table.prism });
  if (bossPart && (source === "boss" || source === "nightmare")) {
    result.push({ kind: "material", material: bossPart, amount: source === "nightmare" ? 2 : 1 });
  }
  return result;
}
