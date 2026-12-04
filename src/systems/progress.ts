import { loadBest, setBestScoreProfile } from "../config/constants";
import { CAMPAIGN_BOSSES, CAMPAIGN_BOSS_DIFFICULTIES, CAMPAIGN_BOSS_ORDER, type CampaignBossDifficulty, type CampaignBossId } from "../config/campaignBosses";
import type { EchoDifficulty } from "../config/echo";
import {
  DAILY_SUPPLY, EQUIPMENT_CATALOG, EQUIPMENT_MATERIALS, EQUIPMENT_RARITIES, MAX_EQUIPMENT_LEVEL,
  bossSetPieces, canCraftEquipment, canUpgradeLegendary, equipmentCost, equipmentRecipe, equipmentSalvage, LEGENDARY_ITEMS, LEGENDARY_UPGRADES,
  normalizeEquipment, supplyDay, type Equipment, type EquipmentSet, type GearAction, type LegendaryRank,
} from "../config/equipment";
import type { EquipmentDrop } from "../config/equipmentLoot";
import { FIELD_CONTRACTS, MEDALS, operationById, type ContractId, type FieldMetric, type Medal, type OperationDifficulty, type OperationId } from "../config/operations";

type OperationRecord = { clears: number; bestTime: number; medal: Medal; trophy?: true };
type CampaignBossRewards = Partial<Record<CampaignBossId, Partial<Record<CampaignBossDifficulty, true>>>>;
export type OperationTrophy = { name: string; coins: number };
export type ExpeditionRecord = { runs: number; clears: number; withdrawals: number; farthest: number; bestScore: number };

export type EndlessScore = {
  score: number;
  wave: number;
  hero: string;
  date: string;
};

export type Progress = {
  v: 1;
  coins: number;
  bestScore: number;
  unlocks: string[];
  rosterVersion: 1;
  campaignClears: number;
  campaignBossRewards: CampaignBossRewards;
  heroBossWins: Record<string, number>;
  upgrades: Record<string, number>;
  equipment: Equipment;
  codex: string[];
  achievements: string[];
  endlessLeaderboard: EndlessScore[];
  dailyRecord: { date: string; score: number };
  riftRecord: { score: number; wave: number; clears: number };
  forgeRecord: { score: number; wave: number; clears: number };
  echoRecord: { score: number; wave: number; clears: number };
  echoNightmareRecord: Progress["echoRecord"];
  operationRecords: Partial<Record<OperationId, OperationRecord>>;
  nightmareRecords: Partial<Record<OperationId, OperationRecord>>;
  expeditionRecords: Record<string, ExpeditionRecord>;
  fieldStats: Record<FieldMetric, number>;
  claimedContracts: ContractId[];
};

const KEY = "element-armor.progress.v1";

export const HERO_UNLOCK_ORDER = [
  "nova_blade",
  "crimson_flare",
  "volt_sentinel",
  "emerald_phantom",
  "obsidian_warden",
  "cryo_archon",
  "void_reaper",
] as const;
const STARTER_COUNT = 2;
const MAX_COINS = 99_999_999;

export const heroUnlockGoal = (hero: string) => Math.max(0, HERO_UNLOCK_ORDER.findIndex((id) => id === hero) - STARTER_COUNT + 1);
const unlockedHeroes = (clears: number) => HERO_UNLOCK_ORDER.filter((_, index) => index < STARTER_COUNT + clears);

const DEFAULT_PROGRESS: Progress = {
  v: 1,
  coins: 0,
  bestScore: 0,
  unlocks: unlockedHeroes(0),
  rosterVersion: 1,
  campaignClears: 0,
  campaignBossRewards: {},
  heroBossWins: {},
  upgrades: {
    hp: 0,
    energy: 0,
    cooldown: 0,
    damage: 0,
  },
  equipment: normalizeEquipment(null),
  codex: [],
  achievements: [],
  endlessLeaderboard: [],
  dailyRecord: { date: "", score: 0 },
  riftRecord: { score: 0, wave: 0, clears: 0 },
  forgeRecord: { score: 0, wave: 0, clears: 0 },
  echoRecord: { score: 0, wave: 0, clears: 0 },
  echoNightmareRecord: { score: 0, wave: 0, clears: 0 },
  operationRecords: {},
  nightmareRecords: {},
  expeditionRecords: {},
  fieldStats: { enemies: 0, dodges: 0, riftClears: 0, extracts: 0 },
  claimedContracts: [],
};

let cachedProgress: Progress | null = null;
let progressKey = KEY;
let progressListener: ((progress: Progress) => void) | undefined;

export function setProgressProfile(name?: string, snapshot?: unknown) {
  progressKey = name ? `${KEY}.${name}` : KEY;
  setBestScoreProfile(name);
  if (snapshot && typeof snapshot === "object") {
    try { localStorage.setItem(progressKey, JSON.stringify(snapshot)); } catch {}
  } else if (snapshot === null) {
    try { localStorage.removeItem(progressKey); } catch {}
  }
  cachedProgress = null;
  return loadProgress();
}

export function onProgressSaved(listener: (progress: Progress) => void) {
  progressListener = listener;
}

export const loadProgress = (): Progress => {
  if (cachedProgress) return { ...cachedProgress };
  try {
    const raw = localStorage.getItem(progressKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        const achievements: string[] = Array.isArray(parsed.achievements) ? parsed.achievements : [];
        const legacyClears = achievements.includes("archon_zero_slayer") ? 5
          : achievements.includes("stage2_clear") ? 2 : Number(achievements.includes("stage1_clear"));
        const campaignClears = Number.isSafeInteger(parsed.campaignClears)
          ? Math.min(5, Math.max(0, parsed.campaignClears)) : legacyClears;
        const heroBossWins = Object.fromEntries(HERO_UNLOCK_ORDER.map((id) => {
          const wins = parsed.heroBossWins?.[id];
          return [id, Number.isSafeInteger(wins) && wins > 0 ? wins : 0];
        }));
        const campaignBossRewards: CampaignBossRewards = {};
        for (const id of CAMPAIGN_BOSS_ORDER) {
          const normal = parsed.campaignBossRewards?.[id]?.normal === true;
          const nightmare = parsed.campaignBossRewards?.[id]?.nightmare === true;
          if (normal || nightmare) campaignBossRewards[id] = { normal: normal || undefined, nightmare: nightmare || undefined };
        }
        const loaded: Progress = {
          ...DEFAULT_PROGRESS,
          ...parsed,
          v: 1,
          unlocks: unlockedHeroes(campaignClears),
          rosterVersion: 1,
          campaignClears,
          campaignBossRewards,
          heroBossWins,
          upgrades: { ...DEFAULT_PROGRESS.upgrades, ...(parsed.upgrades || {}) },
          equipment: normalizeEquipment(parsed.equipment, CAMPAIGN_BOSS_ORDER.filter((id) => campaignBossRewards[id]?.nightmare)),
          codex: Array.isArray(parsed.codex) ? parsed.codex : [],
          achievements,
          endlessLeaderboard: Array.isArray(parsed.endlessLeaderboard) ? parsed.endlessLeaderboard : [],
          dailyRecord: parsed.dailyRecord && typeof parsed.dailyRecord === "object" ? parsed.dailyRecord : { date: "", score: 0 },
          riftRecord: { ...DEFAULT_PROGRESS.riftRecord, ...parsed.riftRecord },
          forgeRecord: { ...DEFAULT_PROGRESS.forgeRecord, ...parsed.forgeRecord },
          echoRecord: { ...DEFAULT_PROGRESS.echoRecord, ...parsed.echoRecord },
          echoNightmareRecord: { ...DEFAULT_PROGRESS.echoNightmareRecord, ...parsed.echoNightmareRecord },
          operationRecords: { ...parsed.operationRecords },
          nightmareRecords: { ...parsed.nightmareRecords },
          expeditionRecords: { ...parsed.expeditionRecords },
          fieldStats: { ...DEFAULT_PROGRESS.fieldStats, riftClears: parsed.riftRecord?.clears ?? 0, ...parsed.fieldStats },
          claimedContracts: Array.isArray(parsed.claimedContracts) ? parsed.claimedContracts : [],
        };
        // sync with old bestScore if available
        const oldBest = progressKey === KEY ? loadBest() : 0;
        if (oldBest > loaded.bestScore) {
          loaded.bestScore = oldBest;
        }
        cachedProgress = loaded;
        return { ...cachedProgress };
      }
    }
  } catch {
    // fallback
  }

  // First time migration from element-armor.best
  const oldBest = progressKey === KEY ? loadBest() : 0;
  cachedProgress = {
    ...DEFAULT_PROGRESS,
    bestScore: oldBest,
  };
  try {
    localStorage.setItem(progressKey, JSON.stringify(cachedProgress));
  } catch {}
  return { ...cachedProgress };
};

export const saveProgress = (patch: Partial<Progress>): Progress => {
  const cur = loadProgress();
  const next: Progress = {
    ...cur,
    ...patch,
    v: 1,
  };
  next.coins = Math.min(next.coins, MAX_COINS);
  cachedProgress = next;
  try {
    localStorage.setItem(progressKey, JSON.stringify(next));
  } catch {}
  progressListener?.(next);
  return { ...next };
};

export function recordCampaignBossClear(stage: number, heroes: string[]) {
  const progress = loadProgress();
  const campaignClears = Math.max(progress.campaignClears, Math.min(5, stage + 1));
  const unlocks = unlockedHeroes(campaignClears);
  const heroBossWins = { ...progress.heroBossWins };
  for (const hero of new Set(heroes)) heroBossWins[hero] = (heroBossWins[hero] ?? 0) + 1;
  saveProgress({ campaignClears, unlocks, heroBossWins });
  return unlocks.filter((id) => !progress.unlocks.includes(id));
}

export function claimCampaignBossReward(id: CampaignBossId, difficulty: CampaignBossDifficulty): OperationTrophy | undefined {
  const { campaignBossRewards, equipment, coins } = loadProgress();
  const firstClear = !campaignBossRewards[id]?.[difficulty];
  const nightmare = difficulty === "nightmare";
  if (!firstClear && !nightmare) return;
  const prize = firstClear ? CAMPAIGN_BOSS_DIFFICULTIES[difficulty].coins : 0;
  const { part, pieces } = CAMPAIGN_BOSSES[id].response.nightmare;
  const name = nightmare ? `1× ${EQUIPMENT_MATERIALS[id].name}${firstClear ? ` · ${pieces}× ${EQUIPMENT_MATERIALS[part].name}` : ""}` : "Thưởng hạ boss lần đầu";
  const nextGear = nightmare ? {
    ...equipment,
    materials: { ...equipment.materials, [id]: equipment.materials[id] + 1, [part]: equipment.materials[part] + (firstClear ? pieces : 0) },
  } : equipment;
  saveProgress({
    campaignBossRewards: { ...campaignBossRewards, [id]: { ...campaignBossRewards[id], [difficulty]: true } },
    equipment: nextGear,
    coins: coins + prize,
  });
  return { name, coins: Math.min(prize, MAX_COINS - coins) };
}

export function playableHeroId(requested?: string) {
  const { unlocks } = loadProgress();
  return requested && unlocks.includes(requested) ? requested : unlocks[0];
}

export function changeEquipment(id: string, action: GearAction) {
  const item = EQUIPMENT_CATALOG.find((entry) => entry.id === id);
  if (!item) return false;
  const { coins, equipment } = loadProgress();
  const level = equipment.owned[id] ?? 0;
  const selected = equipment.equipped[item.slot] === id;
  if (action === "equip" || action === "unequip") {
    if (!level || selected === (action === "equip")) return false;
    const equipped = { ...equipment.equipped };
    if (action === "equip") equipped[item.slot] = id;
    else delete equipped[item.slot];
    saveProgress({ equipment: { ...equipment, equipped } });
    return true;
  }
  if (action === "buy" ? level !== 0 || "lootOnly" in item || "craft" in item
    : level === 0 || level >= MAX_EQUIPMENT_LEVEL) return false;
  const cost = equipmentCost(item, level);
  if (coins < cost) return false;
  const requirements = action === "upgrade" ? equipmentRecipe(level) : { alloy: 0, prism: 0 };
  const { alloy, prism } = equipment.materials;
  if (alloy < requirements.alloy || prism < requirements.prism) return false;
  saveProgress({
    coins: coins - cost,
    equipment: {
      ...equipment,
      owned: { ...equipment.owned, [id]: level + 1 },
      rarity: { ...equipment.rarity, [id]: equipment.rarity[id] ?? "common" },
      materials: { ...equipment.materials, alloy: alloy - requirements.alloy, prism: prism - requirements.prism },
    },
  });
  return true;
}

export function equipBossSet(set: EquipmentSet) {
  const { equipment } = loadProgress();
  const pieces = bossSetPieces(set);
  if (!pieces.length || pieces.some((piece) => !equipment.owned[piece.id])) return false;
  const equipped = { ...equipment.equipped };
  for (const piece of pieces) equipped[piece.slot] = piece.id;
  saveProgress({ equipment: { ...equipment, equipped } });
  return true;
}

export function dismantleEquipment(id: string) {
  const item = EQUIPMENT_CATALOG.find((entry) => entry.id === id);
  const { equipment } = loadProgress();
  const level = equipment.owned[id];
  if (!item || !level || equipment.equipped[item.slot] === id) return;
  const recovered = equipmentSalvage(level, equipment.rarity[id] ?? "common");
  const owned = { ...equipment.owned };
  const rarity = { ...equipment.rarity };
  const materials = { ...equipment.materials };
  const resonance = { ...equipment.resonance };
  delete owned[id];
  delete rarity[id];
  delete resonance[id];
  materials.alloy += recovered.alloy;
  materials.prism += recovered.prism;
  saveProgress({ equipment: { ...equipment, owned, rarity, materials, resonance } });
  return recovered;
}

export function craftEquipment(id: string) {
  const item = LEGENDARY_ITEMS.find((entry) => entry.id === id);
  const { coins, equipment } = loadProgress();
  if (!item || !canCraftEquipment(item, equipment, coins)) return false;
  const { alloy, prism, bossPart } = item.craft;
  const base = "base" in item.craft ? item.craft.base : undefined;
  const owned = { ...equipment.owned };
  const rarity = { ...equipment.rarity };
  const equipped = { ...equipment.equipped };
  const materials = { ...equipment.materials };
  owned[id] = base ? owned[base] : 1;
  rarity[id] = "legendary";
  if (base) {
    delete owned[base];
    delete rarity[base];
    if (equipped[item.slot] === base) equipped[item.slot] = id;
  }
  materials.alloy -= alloy;
  materials.prism -= prism;
  materials[bossPart] -= 1;
  saveProgress({ coins: coins - item.craft.coins, equipment: { ...equipment, owned, rarity, equipped, materials } });
  return true;
}

export function upgradeLegendary(id: string, rank: LegendaryRank) {
  const item = LEGENDARY_ITEMS.find((entry) => entry.id === id);
  const { coins, equipment } = loadProgress();
  if (!item || !canUpgradeLegendary(item, equipment, coins, rank)) return false;
  const recipe = LEGENDARY_UPGRADES[rank];
  const { bossPart } = item.craft;
  const materials = {
    ...equipment.materials,
    alloy: equipment.materials.alloy - recipe.alloy,
    prism: equipment.materials.prism - recipe.prism,
    [bossPart]: equipment.materials[bossPart] - recipe.parts,
  };
  saveProgress({
    coins: coins - recipe.coins,
    equipment: { ...equipment, materials, resonance: { ...equipment.resonance, [id]: rank } },
  });
  return true;
}

export function grantEquipmentLoot(drops: readonly EquipmentDrop[]) {
  if (!drops.length) return [];
  const { equipment } = loadProgress();
  const owned = { ...equipment.owned };
  const rarity = { ...equipment.rarity };
  const materials = { ...equipment.materials };
  const reports = drops.map((drop) => {
    if (drop.kind === "material") {
      materials[drop.material] += drop.amount;
      const { color, name } = EQUIPMENT_MATERIALS[drop.material];
      return { label: `+${drop.amount} ${name}`, color };
    }
    const { id, name } = drop.item;
    const grade = EQUIPMENT_RARITIES[drop.rarity];
    if (!owned[id]) {
      owned[id] = 1;
      rarity[id] = drop.rarity;
      return { label: `${name} · ${grade.label}`, color: grade.color };
    }
    if (grade.rank > EQUIPMENT_RARITIES[rarity[id] ?? "common"].rank) {
      rarity[id] = drop.rarity;
      return { label: `${name} lên ${grade.label}`, color: grade.color };
    }
    const { alloy, prism } = equipmentSalvage(1, drop.rarity);
    materials.alloy += alloy;
    materials.prism += prism;
    return { label: `Đồ trùng · +${alloy} Hợp Kim${prism ? " · +1 Tinh Thể" : ""}`, color: grade.color };
  });
  saveProgress({ equipment: { ...equipment, owned, rarity, materials } });
  return reports;
}

export function claimDailySupply() {
  const { coins, equipment } = loadProgress();
  const day = supplyDay();
  if (equipment.supplyDate >= day) return false;
  saveProgress({
    coins: coins + DAILY_SUPPLY,
    equipment: { ...equipment, supplyDate: day, materials: { ...equipment.materials, alloy: equipment.materials.alloy + 1 } },
  });
  return true;
}

export function recordBestScore(score: number) {
  if (score > loadProgress().bestScore) saveProgress({ bestScore: score });
}

export const addCoins = (amount: number): number => {
  const cur = loadProgress();
  const nextCoins = Math.min(MAX_COINS, Math.max(0, cur.coins + amount));
  saveProgress({ coins: nextCoins });
  return nextCoins;
};

export const unlockEntry = (listKey: "unlocks" | "codex" | "achievements", id: string): boolean => {
  const cur = loadProgress();
  const set = new Set(cur[listKey]);
  if (!set.has(id)) {
    set.add(id);
    saveProgress({ [listKey]: Array.from(set) });
    return true; // newly unlocked
  }
  return false;
};

export const saveEndlessScore = (entry: EndlessScore): EndlessScore[] => {
  const cur = loadProgress();
  const list = [...cur.endlessLeaderboard, entry];
  list.sort((a, b) => b.score - a.score || b.wave - a.wave);
  const top10 = list.slice(0, 10);
  saveProgress({ endlessLeaderboard: top10 });
  return top10;
};

export const getEndlessLeaderboard = (): EndlessScore[] => {
  return loadProgress().endlessLeaderboard;
};

export const getDailyRecord = (dateStr: string): number => {
  const cur = loadProgress();
  if (cur.dailyRecord && cur.dailyRecord.date === dateStr) {
    return cur.dailyRecord.score;
  }
  return 0;
};

export const saveDailyRecord = (dateStr: string, score: number) => {
  const cur = loadProgress();
  const currentBest = cur.dailyRecord?.date === dateStr ? cur.dailyRecord.score : 0;
  if (score > currentBest) {
    saveProgress({ dailyRecord: { date: dateStr, score } });
  }
};

export const saveRiftRecord = (score: number, wave: number, cleared: boolean) => {
  const record = loadProgress().riftRecord;
  return saveProgress({
    riftRecord: {
      score: Math.max(record.score, score),
      wave: Math.max(record.wave, wave),
      clears: record.clears + (cleared ? 1 : 0),
    },
  }).riftRecord;
};

function operationRecordKey(difficulty: OperationDifficulty) {
  return difficulty === "nightmare" ? "nightmareRecords" : "operationRecords";
}

export function getOperationRecord(progress: Progress, id: OperationId, difficulty: OperationDifficulty) {
  return progress[operationRecordKey(difficulty)][id];
}

export function saveExpeditionRecord(id: string, sectors: number, score: number, completed: boolean, withdrew: boolean) {
  const progress = loadProgress();
  const previous = progress.expeditionRecords[id];
  const record: ExpeditionRecord = {
    runs: (previous?.runs ?? 0) + 1,
    clears: (previous?.clears ?? 0) + Number(completed),
    withdrawals: (previous?.withdrawals ?? 0) + Number(withdrew),
    farthest: Math.max(previous?.farthest ?? 0, sectors),
    bestScore: Math.max(previous?.bestScore ?? 0, score),
  };
  return saveProgress({ expeditionRecords: { ...progress.expeditionRecords, [id]: record } });
}

export function saveForgeRecord(wave: number, score: number, wonFinal: boolean) {
  const previous = loadProgress().forgeRecord;
  return saveProgress({ forgeRecord: {
    wave: Math.max(previous.wave, wave),
    score: Math.max(previous.score, score),
    clears: previous.clears + Number(wonFinal),
  } });
}

export function getEchoRecord(progress: Progress, difficulty: EchoDifficulty) {
  return difficulty === "nightmare" ? progress.echoNightmareRecord : progress.echoRecord;
}

export function saveEchoRecord(wave: number, score: number, won: boolean, difficulty: EchoDifficulty) {
  const previous = getEchoRecord(loadProgress(), difficulty);
  const key = difficulty === "nightmare" ? "echoNightmareRecord" : "echoRecord";
  return saveProgress({ [key]: {
    wave: Math.max(previous.wave, wave),
    score: Math.max(previous.score, score),
    clears: previous.clears + Number(won),
  } });
}

export function recordFieldRun(
  stats: Record<FieldMetric, number>,
  coins: number,
  operation?: { id: OperationId; time: number; medal: Medal; difficulty: OperationDifficulty },
) {
  const current = loadProgress();
  const fieldStats = { ...current.fieldStats };
  for (const key of Object.keys(stats) as FieldMetric[]) fieldStats[key] += stats[key];
  const patch: Partial<Progress> = { fieldStats, coins: current.coins + coins };
  let trophy: OperationTrophy | undefined;
  if (operation) {
    const key = operationRecordKey(operation.difficulty);
    const previous = current[key][operation.id];
    if (!previous?.trophy) {
      const reward = operationById(operation.id).rewards[operation.difficulty];
      trophy = { name: reward.name, coins: reward.firstClearCoins };
      patch.coins = current.coins + coins + trophy.coins;
    }
    patch[key] = {
      ...current[key],
      [operation.id]: {
        clears: (previous?.clears ?? 0) + 1,
        bestTime: Math.min(previous?.bestTime ?? Infinity, operation.time),
        medal: previous && MEDALS[previous.medal].rank > MEDALS[operation.medal].rank ? previous.medal : operation.medal,
        trophy: true,
      },
    };
  }
  saveProgress(patch);
  return trophy;
}

export function claimFieldContract(id: ContractId): boolean {
  const contract = FIELD_CONTRACTS.find((entry) => entry.id === id);
  const current = loadProgress();
  if (!contract || current.claimedContracts.includes(id) || current.fieldStats[contract.metric] < contract.target) return false;
  saveProgress({ coins: current.coins + contract.reward, claimedContracts: [...current.claimedContracts, id] });
  return true;
}
