import type { EnemyDef } from "./content";
import type { OperationId } from "./operations";

export const OPERATION_PHASE_GATES = [0.68, 0.34] as const;

export type BossMove = {
  name: string;
  kind: "dash" | "wave" | "pillars" | "crescent" | "eclipse";
  warning: number;
  damage: number;
  reach: number;
  count?: number;
};

export type BossCombo = { kind: "combo"; name: string; beats: readonly [BossMove, BossMove]; nightmareBeat: BossMove };
export type BossAction = BossMove | BossCombo;
type BossPhase = { name: string; moves: readonly BossMove[] };
export type OperationBossDef = {
  id: OperationId;
  enemy: EnemyDef;
  palette: { main: number; light: number; dark: number };
  phases: readonly [BossPhase, BossPhase, BossPhase];
  signature: BossCombo;
};

const charge: BossMove = { name: "Lao Hồ Quang", kind: "dash", warning: 1.0, damage: 23, reach: 590 };
const pulse: BossMove = { name: "Cột Nhiễu Xung", kind: "pillars", warning: 0.97, damage: 19, reach: 66 };
const slam: BossMove = { name: "Chấn Nện Lò Rèn", kind: "wave", warning: 1.12, damage: 19, reach: 280 };
const magma: BossMove = { name: "Mạch Nham Phun", kind: "pillars", warning: 1.1, damage: 18, reach: 74 };
const crescent: BossMove = { name: "Trảm Nguyệt", kind: "crescent", warning: 1.03, damage: 17, reach: 440 };
const gravity: BossMove = { name: "Mưa Trọng Lực", kind: "pillars", warning: 1.03, damage: 16, reach: 62, count: 3 };
const pursuit: BossMove = { ...charge, name: "Lao Truy Kích", warning: 0.78, damage: 24, reach: 925 };
const rupturedCore: BossMove = { ...slam, name: "Nổ Lõi", warning: 1.18, damage: 22, reach: 420 };
const polarity: BossMove = { name: "Đổi Cực", kind: "eclipse", warning: 1.44, damage: 22, reach: 116 };

export const OPERATION_BOSSES: Record<OperationId, OperationBossDef> = {
  signal: {
    id: "signal",
    enemy: { type: "boss", name: "Liệp Khuyển Hồ Quang", sprite: "operation_boss_signal", height: 192, hp: 770, speed: 155, damage: 23, score: 2600, body: { w: 177, h: 140 }, artFacing: 1 },
    palette: { main: 0x41ebff, light: 0xd7ffff, dark: 0x123a62 },
    signature: {
      kind: "combo", name: "Truy Kích Hồ Quang",
      beats: [{ ...pursuit, warning: 1.1 }, pursuit],
      nightmareBeat: { ...pursuit, warning: 0.82, damage: 28 },
    },
    phases: [
      { name: "Dò tín hiệu", moves: [charge, pulse] },
      { name: "Khóa mục tiêu", moves: [{ ...pulse, count: 3 }, { ...charge, warning: 0.86, reach: 680 }] },
      { name: "Quá tải hồ quang", moves: [{ ...charge, name: "Đột Kích Siêu Tốc", warning: 0.8, reach: 835, damage: 30 }, { ...pulse, name: "Lưới Chặn Tín Hiệu", count: 3, reach: 86, damage: 26 }] },
    ],
  },
  foundry: {
    id: "foundry",
    enemy: { type: "boss", name: "Titan Lò Nham", sprite: "operation_boss_foundry", height: 272, hp: 1080, speed: 96, damage: 25, score: 3400, body: { w: 205, h: 257 }, artFacing: 1 },
    palette: { main: 0xff7b37, light: 0xffe1a0, dark: 0x65202c },
    signature: {
      kind: "combo", name: "Vỡ Lõi Dung Nham",
      beats: [rupturedCore, { ...magma, warning: 1.14, count: 3, reach: 62 }],
      nightmareBeat: { ...rupturedCore, warning: 1.1, reach: 520, damage: 24 },
    },
    phases: [
      { name: "Tường lửa", moves: [slam, magma] },
      { name: "Nứt giáp", moves: [{ ...magma, count: 3 }, { ...slam, warning: 1.02, reach: 354 }] },
      { name: "Lò phản ứng hở", moves: [{ ...slam, name: "Búa Tâm Lò", warning: 1.04, reach: 490, damage: 26 }, { ...magma, name: "Vành Đai Nham", count: 5, reach: 67, damage: 23 }] },
    ],
  },
  orbit: {
    id: "orbit",
    enemy: { type: "boss", name: "Hộ Vệ Nhật Thực", sprite: "operation_boss_orbit", height: 264, hp: 955, speed: 117, damage: 23, score: 3650, body: { w: 155, h: 250 }, artFacing: 1 },
    palette: { main: 0xb77aff, light: 0xeee5ff, dark: 0x311d6e },
    signature: {
      kind: "combo", name: "Đảo Cực Nhật Thực",
      beats: [{ ...polarity, warning: 1.63 }, polarity],
      nightmareBeat: { ...polarity, warning: 1.47, reach: 102, damage: 25 },
    },
    phases: [
      { name: "Vành trăng non", moves: [crescent, { ...gravity, count: 1 }] },
      { name: "Quỹ đạo gãy", moves: [gravity, { ...crescent, warning: 0.91, reach: 525 }] },
      { name: "Toàn phần", moves: [{ name: "Nhật Thực Toàn Phần", kind: "eclipse", warning: 1.6, damage: 27, reach: 113 }, { ...gravity, name: "Sụp Quỹ Đạo", count: 5, reach: 60, damage: 21 }, { ...crescent, reach: 590, damage: 21 }] },
    ],
  },
};
