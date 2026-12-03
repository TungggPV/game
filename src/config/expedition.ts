import type { EnemyType } from "./content";
import { OPERATION_BOSSES, type OperationBossDef } from "./operationBosses";

export const EXPEDITION_COLOR = 0xf6bd7e;
export const EXPEDITION_LENGTH = 4;
export const EXPEDITION_FINISH_BONUS = 75;

export type ExpeditionSector = {
  id: string;
  name: string;
  summary: string;
  stageIndex: number;
  enemies: readonly EnemyType[];
  hpScale: number;
  coins: number;
  color: number;
  heal?: number;
  energy?: number;
  hazard?: "fire" | "storm" | "void";
};

export const EXPEDITION_OPENING: ExpeditionSector = {
  id: "gate", name: "Cổng Biên Giới", stageIndex: 0,
  summary: "Dẹp đội tuần tra để mở bản đồ tuyến đường.",
  enemies: ["crawler", "hunter", "sniper", "aegis"], hpScale: 0.92, coins: 20, color: EXPEDITION_COLOR,
};

const EXPEDITION_END: ExpeditionSector = {
  id: "crown", name: "Cổng Hoàng Hôn", stageIndex: 4,
  summary: "Đối đầu Vệ Binh Hoàng Hôn trong trận boss ba pha.",
  enemies: ["boss"], hpScale: 1, coins: 55, color: EXPEDITION_COLOR,
};

export const EXPEDITION_ROUTES: readonly (readonly ExpeditionSector[])[] = [
  [
    {
      id: "medbay", name: "Trạm Cứu Hộ", stageIndex: 1,
      summary: "Dọn lối vào kho thuốc. Hồi 30% máu tối đa sau trận.",
      enemies: ["crawler", "bomber", "hunter", "aegis"], hpScale: 0.9, coins: 20, color: 0x81e2aa, heal: 0.30,
    },
    {
      id: "smelter", name: "Mạch Lò Nung", stageIndex: 2,
      summary: "Sóng nhiệt sát sàn xuất hiện theo cặp. Nhảy khi ô báo sáng.",
      enemies: ["mutant", "crawler", "bomber", "aegis", "bomber"], hpScale: 1.02, coins: 50, color: 0xff906c, hazard: "fire",
    },
    {
      id: "storm", name: "Trạm Bão Điện", stageIndex: 1,
      summary: "Tránh ba cột điện báo trước. Thắng trận nạp thêm 40 năng lượng.",
      enemies: ["drone", "sniper", "hunter", "aegis", "crawler"], hpScale: 1.04, coins: 38, color: 0x8cddff, hazard: "storm", energy: 40,
    },
  ],
  [
    {
      id: "dock", name: "Bến Quỹ Đạo", stageIndex: 3,
      summary: "Đột phá hàng phòng thủ. Hồi 20% máu và nạp 25 năng lượng sau trận.",
      enemies: ["aegis", "drone", "sniper", "hunter", "aegis"], hpScale: 1.0, coins: 35, color: 0x91cbff, heal: 0.2, energy: 25,
    },
    {
      id: "fault", name: "Cầu Hư Không", stageIndex: 4,
      summary: "Khi cầu cộng hưởng, chạy vào dải xanh để tránh đòn quét toàn sân.",
      enemies: ["hunter", "mutant", "sniper", "bomber", "aegis"], hpScale: 1.09, coins: 66, color: 0xc6a0ff, hazard: "void",
    },
  ],
  [EXPEDITION_END],
];

const orbitBoss = OPERATION_BOSSES.orbit;
export const EXPEDITION_BOSS: OperationBossDef = {
  ...orbitBoss,
  enemy: {
    ...orbitBoss.enemy, name: "Vệ Binh Hoàng Hôn", sprite: "expedition_guardian",
    hp: 1160, speed: 126, score: 4900, height: 280,
  },
  palette: { main: 0xffa633, light: 0xffeac2, dark: 0x713631 },
  signature: {
    ...orbitBoss.signature, name: "Cổng Tàn Quang",
    beats: [orbitBoss.signature.beats[0], { ...orbitBoss.signature.beats[1], reach: 106 }],
  },
  phases: [
    { name: "Khóa thành", moves: [
      { name: "Lưỡi Đao Hoàng Hôn", kind: "crescent", warning: 1.1, damage: 16, reach: 400 },
      { name: "Cột Đồng", kind: "pillars", warning: 1.12, damage: 16, reach: 63, count: 2 },
    ] },
    { name: "Hở lõi nhiệt", moves: [
      { name: "Giáng Lõi", kind: "wave", warning: 1.12, damage: 18, reach: 340 },
      { name: "Mạch Sáng Đứt", kind: "pillars", warning: 1.08, damage: 18, reach: 61, count: 3 },
    ] },
    { name: "Tàn quang", moves: [
      { name: "Đại Chấn", kind: "wave", warning: 1.07, damage: 21, reach: 430 },
      { name: "Trảm Rìa Thành", kind: "crescent", warning: 0.98, damage: 20, reach: 540 },
    ] },
  ],
};
