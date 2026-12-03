import type { EnemyType } from "./content";

export type OperationId = "signal" | "foundry" | "orbit";
export type OperationDifficulty = "normal" | "nightmare";
export const OPERATION_DIFFICULTIES = {
  normal: { name: "Thường", color: 0x76e6e8, hp: 1, damage: 1, windup: 1, recovery: 1, secondsOff: 0 },
  nightmare: { name: "Ác Mộng", color: 0xff8ea9, hp: 1.25, damage: 1.22, windup: 0.9, recovery: 0.84, secondsOff: 15 },
};

export function parseOperationDifficulty(value?: string | null): OperationDifficulty {
  return value === "nightmare" ? "nightmare" : "normal";
}

export type OperationReward = { name: string; coins: number; firstClearCoins: number };
export type Medal = "bronze" | "silver" | "gold";
export const MEDALS = {
  bronze: { name: "Đồng", rank: 1, bonus: 0, color: 0xffae83 },
  silver: { name: "Bạc", rank: 2, bonus: 12, color: 0xbbdcff },
  gold: { name: "Vàng", rank: 3, bonus: 25, color: 0xffd077 },
} satisfies Record<Medal, { name: string; rank: number; bonus: number; color: number }>;

export type OperationDef = {
  id: OperationId;
  name: string;
  location: string;
  stageIndex: number;
  description: string;
  objective: { kind: "relays"; positions: readonly number[] }
    | { kind: "boss"; type: EnemyType }
    | { kind: "cores"; required: number };
  waves: readonly { title: string; enemies: readonly EnemyType[]; hpScale: number }[];
  seconds: number;
  rewards: Record<OperationDifficulty, OperationReward>;
  color: number;
};

export const OPERATIONS: readonly OperationDef[] = [
  {
    id: "signal", name: "Thu Hồi Tín Hiệu", location: "THÀNH PHỐ", stageIndex: 0,
    description: "Giữ hai trạm tín hiệu theo thứ tự, hạ Liệp Khuyển Hồ Quang rồi rút lui.",
    objective: { kind: "relays", positions: [420, 825] },
    waves: [
      { title: "Đội tuần tra", enemies: ["crawler", "hunter", "sniper"], hpScale: 0.92 },
      { title: "Liệp Khuyển Hồ Quang", enemies: ["boss"], hpScale: 1 },
    ],
    seconds: 145, color: 0x6bf3ed,
    rewards: {
      normal: { name: "Mạch Hồ Quang", coins: 50, firstClearCoins: 20 },
      nightmare: { name: "Nanh Lôi Ảnh", coins: 100, firstClearCoins: 60 },
    },
  },
  {
    id: "foundry", name: "Phá Khóa Xưởng", location: "NHÀ MÁY DUNG NHAM", stageIndex: 2,
    description: "Vượt lính gác và phá lõi Titan Lò Nham để mở cổng rút lui.",
    objective: { kind: "boss", type: "boss" },
    waves: [
      { title: "Vệ binh lò luyện", enemies: ["aegis", "bomber", "hunter"], hpScale: 1 },
      { title: "Titan Lò Nham", enemies: ["boss"], hpScale: 1 },
    ],
    seconds: 170, color: 0xffa35f,
    rewards: {
      normal: { name: "Mảnh Lõi Nham", coins: 70, firstClearCoins: 25 },
      nightmare: { name: "Ấn Lò Vĩnh Nhiệt", coins: 140, firstClearCoins: 85 },
    },
  },
  {
    id: "orbit", name: "Thu Hồi Lõi Quỹ Đạo", location: "TRẠM QUỸ ĐẠO", stageIndex: 3,
    description: "Thu ba lõi từ đội hộ tống và hạ Hộ Vệ Nhật Thực trước khi rút lui.",
    objective: { kind: "cores", required: 3 },
    waves: [
      { title: "Đội hộ tống", enemies: ["drone", "sniper", "hunter"], hpScale: 1.06 },
      { title: "Hộ Vệ Nhật Thực", enemies: ["boss"], hpScale: 1 },
    ],
    seconds: 160, color: 0xbfb0ff,
    rewards: {
      normal: { name: "Mảnh Trăng Lệch", coins: 65, firstClearCoins: 25 },
      nightmare: { name: "Ấn Nhật Thực", coins: 130, firstClearCoins: 80 },
    },
  },
];

export function operationById(id?: string | null) {
  return OPERATIONS.find((operation) => operation.id === id) ?? OPERATIONS[0];
}

export function operationClock(seconds: number) {
  const remaining = Math.ceil(seconds);
  return `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
}

export type FieldMetric = "enemies" | "dodges" | "riftClears" | "extracts";
export type ContractId = "vanguard" | "reflex" | "seal" | "expedition";
export const FIELD_CONTRACTS: readonly {
  id: ContractId; name: string; description: string; metric: FieldMetric; target: number; reward: number;
}[] = [
  { id: "vanguard", name: "Tiên Phong", description: "Hạ 20 địch trong các trận PvE.", metric: "enemies", target: 20, reward: 45 },
  { id: "reflex", name: "Lách Qua Lằn Đạn", description: "Thực hiện 5 pha né hoàn hảo trong PvE.", metric: "dodges", target: 5, reward: 55 },
  { id: "seal", name: "Người Phong Ấn", description: "Hoàn thành một lượt Khe Nứt.", metric: "riftClears", target: 1, reward: 65 },
  { id: "expedition", name: "Biệt Đội Vành Đai", description: "Rút lui thành công 3 lần trong Đột Kích.", metric: "extracts", target: 3, reward: 85 },
];
