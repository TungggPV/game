import { ENEMIES, type EnemyDef } from "./content";
import type { BossMaterial } from "./equipment";
import type { FlowKey } from "../systems/CombatFlow";
import type { Palette } from "../systems/Fx";

export const CAMPAIGN_PHASE_GATES = [0.68, 0.34] as const;

export const CAMPAIGN_BOSS_DIFFICULTIES = {
  normal: { name: "Thường", hp: 1, damage: 1, color: 0x7af3f1, coins: 70 },
  nightmare: { name: "Ác Mộng", hp: 1.22, damage: 1.17, color: 0xffa17a, coins: 190 },
} as const;
export type CampaignBossDifficulty = keyof typeof CAMPAIGN_BOSS_DIFFICULTIES;
export const parseCampaignBossDifficulty = (value: unknown): CampaignBossDifficulty => value === "nightmare" ? "nightmare" : "normal";

type Shape = "quake" | "rush" | "pillars" | "eclipse";
type Pair = readonly [FlowKey, FlowKey];
export type CampaignMove = {
  name: string; shape: Shape; reach: number; warning: number; damage: number; count?: number;
  layout?: "side-wall" | "flank" | "mirror" | "retrace" | "offset-wall" | "vents" | "overhead";
};
type CampaignPhase = {
  name: string;
  pair: Pair;
  pattern: CampaignMove;
  signature: readonly [CampaignMove, ...CampaignMove[]];
};
export type CampaignBossDef = {
  enemy: EnemyDef;
  artKey?: string;
  palette: Palette;
  note: number;
  rule: "plating" | "layered" | "channel" | "ordered";
  response?: CampaignResponse;
  phases: readonly [CampaignPhase, CampaignPhase, CampaignPhase];
};

export type CampaignResponse = {
  kind: "neon" | "aegis" | "colossus" | "orbit" | "archon";
  exposed: string;
  pose: { time: number; scaleX: number; scaleY: number; tilt: number; skid: number; lift: number };
  moves: readonly [CampaignMove, CampaignMove];
  nightmare: {
    move: CampaignMove;
    tip: string;
    trophy: string;
    part: BossMaterial;
    pieces: number;
  };
};

const quake = (name: string, reach: number, warning: number, damage: number): CampaignMove =>
  ({ name, reach, warning, damage, shape: "quake" });
const rush = (name: string, reach: number, warning: number, damage: number): CampaignMove =>
  ({ name, reach, warning, damage, shape: "rush" });
const pillars = (name: string, reach: number, count: number, warning: number, damage: number): CampaignMove =>
  ({ name, reach, count, warning, damage, shape: "pillars" });
const eclipse = (name: string, reach: number, warning: number, damage: number): CampaignMove =>
  ({ name, reach, warning, damage, shape: "eclipse" });

export const CAMPAIGN_BOSSES = {
  "neon-warden": {
    enemy: { ...ENEMIES.mutant, name: "Neon Warden", hp: 680, height: 203, speed: 188, score: 1800, tint: 0xff638e },
    palette: { main: 0xff638e, light: 0xffe5a7, dark: 0x8c2349 },
    note: 196,
    rule: "plating",
    response: {
      kind: "neon", exposed: "VỠ MẶT NẠ",
      pose: { time: 0.62, scaleX: 1.16, scaleY: 0.82, tilt: -0.26, skid: -37, lift: 0 },
      moves: [rush("Xé góc Neon", 730, 0.86, 17), { ...rush("Lao ngược", 660, 0.78, 16), layout: "retrace" }],
      nightmare: {
        move: { ...rush("Ảnh Đao Chặn Lối", 810, 0.96, 22), layout: "flank" },
        tip: "Neon đổi sang sườn đối diện. Nhảy qua đường chém khi hắn lao tới.",
        trophy: "Mặt Nạ Đứt Mạch", part: "phase", pieces: 1,
      },
    },
    phases: [
      { name: "Truy đuổi", pair: ["J", "L"], pattern: rush("Truy sát", 520, 0.88, 15), signature: [quake("Đập phá Neon", 300, 2.45, 24)] },
      { name: "Tăng áp", pair: ["J", "L"], pattern: quake("Sóng mặt đất", 355, 0.88, 16), signature: [rush("Xé làn Neon", 760, 2.35, 23), quake("Quật ngược", 285, 0.93, 20)] },
      { name: "Săn đêm", pair: ["J", "L"], pattern: rush("Vồ sườn", 675, 0.73, 17), signature: [pillars("Song trụ Neon", 78, 2, 2.45, 26), rush("Xuyên màn đêm", 930, 0.92, 24)] },
    ],
  },
  "aegis-prime": {
    enemy: { ...ENEMIES.aegis_prime, hp: 1180, speed: 105, score: 3200 },
    palette: { main: 0x53caffe, light: 0xe1fbff, dark: 0x184981 },
    note: 261.63,
    rule: "layered",
    response: {
      kind: "aegis", exposed: "KHIÊN GÃY",
      pose: { time: 0.88, scaleX: 1.21, scaleY: 0.68, tilt: -0.12, skid: -13, lift: 0 },
      moves: [{ ...pillars("Tường xung đôi", 85, 2, 1.15, 16), layout: "side-wall" }, quake("Dội khiên gãy", 390, 0.96, 17)],
      nightmare: {
        move: { ...pillars("Thành Lũy Đảo Áp", 72, 2, 1.31, 22), layout: "offset-wall" },
        tip: "Hai tường áp suất khép lại. Lướt tới khe xanh lệch khỏi vị trí đang đứng.",
        trophy: "Ấn Khiên Vỡ", part: "phase", pieces: 2,
      },
    },
    phases: [
      { name: "Khiên xung", pair: ["J", "K"], pattern: quake("Dội khiên", 310, 0.9, 13), signature: [pillars("Khóa mục tiêu", 88, 2, 2.7, 24)] },
      { name: "Giáp kép", pair: ["J", "K"], pattern: rush("Khiên công thành", 655, 0.87, 15), signature: [pillars("Trận địa xung", 74, 3, 2.75, 25), quake("Dội áp suất", 405, 0.89, 21)] },
      { name: "Thành lũy sụp đổ", pair: ["J", "K"], pattern: quake("Dội khiên quá tải", 445, 0.77, 16), signature: [eclipse("Phong tỏa phòng thí nghiệm", 115, 3.15, 26), pillars("Hồi pháo", 81, 3, 0.96, 23)] },
    ],
  },
  "abyssal-colossus": {
    enemy: { ...ENEMIES.boss, hp: 2000, speed: 100 },
    palette: { main: 0xff6f34, light: 0xffdf8a, dark: 0x952638 },
    note: 130.81,
    rule: "channel",
    response: {
      kind: "colossus", exposed: "VỠ LÒ NHIỆT",
      pose: { time: 0.96, scaleX: 1.32, scaleY: 0.71, tilt: 0.20, skid: 5, lift: 0 },
      moves: [pillars("Van quá nhiệt", 103, 1, 1.00, 16), pillars("Tràn miệng lò", 81, 3, 1.08, 18)],
      nightmare: {
        move: { ...pillars("Cửa Lò Bùng Cháy", 78, 4, 1.14, 23), layout: "vents" },
        tip: "Lửa phụt lên ở những khe giữa các cột của nhịp trước. Đổi chỗ theo vạch cảnh báo.",
        trophy: "Trái Tim Lò Cháy", part: "ember", pieces: 2,
      },
    },
    phases: [
      { name: "Lò luyện", pair: ["K", "L"], pattern: quake("Nện nền", 405, 0.94, 12), signature: [pillars("Ép lò luyện", 94, 2, 3.1, 22)] },
      { name: "Quá nhiệt", pair: ["K", "L"], pattern: pillars("Phun trào", 75, 2, 0.98, 14), signature: [pillars("Lò nung quá áp", 99, 3, 3.15, 24), quake("Vỡ đập", 515, 0.99, 19)] },
      { name: "Dung nham tràn bờ", pair: ["K", "L"], pattern: quake("Địa chấn", 485, 0.86, 17), signature: [eclipse("Thiêu rụi vành đai", 115, 3.35, 25), pillars("Mưa tro núi lửa", 85, 3, 0.97, 23), quake("Dư chấn lò luyện", 620, 0.83, 21)] },
    ],
  },
  "orbit-warden": {
    enemy: { ...ENEMIES.aegis_prime, name: "Orbit Warden", hp: 2140, speed: 165, height: 229, score: 7000, tint: 0xa889ff },
    palette: { main: 0xa889ff, light: 0xeef3ff, dark: 0x403296 },
    note: 329.63,
    rule: "ordered",
    response: {
      kind: "orbit", exposed: "RƠI NEO TRỌNG LỰC",
      pose: { time: 0.78, scaleX: 0.91, scaleY: 1.15, tilt: -0.34, skid: -20, lift: 20 },
      moves: [{ ...rush("Vượt trục", 780, 1.14, 17), layout: "flank" }, pillars("Siết điểm rơi", 80, 2, 0.93, 16)],
      nightmare: {
        move: { ...rush("Quỹ Đạo Sát Đỉnh", 920, 1.14, 22), layout: "overhead" },
        tip: "Vệt chém quét ngang trên cao. Tiếp đất và đứng dưới vệt tím để né.",
        trophy: "Vòng Neo Gãy", part: "star", pieces: 1,
      },
    },
    phases: [
      { name: "Neo trọng lực", pair: ["L", "J"], pattern: pillars("Thả neo", 66, 2, 0.96, 11), signature: [rush("Xuyên quỹ đạo", 845, 2.75, 21)] },
      { name: "Quỹ đạo lệch", pair: ["L", "J"], pattern: rush("Lướt đổi trục", 740, 0.88, 12), signature: [rush("Đảo cực trọng lực", 1020, 2.9, 22), rush("Lướt hồi trục", 965, 0.94, 19)] },
      { name: "Gia tốc vô hạn", pair: ["L", "J"], pattern: pillars("Điểm rơi vệ tinh", 74, 3, 0.83, 15), signature: [eclipse("Siết chặt quỹ đạo", 110, 3.15, 23), rush("Băng qua đường chân trời", 1140, 1.0, 20), pillars("Rơi khỏi quỹ đạo", 82, 3, 0.9, 21)] },
    ],
  },
  "archon-zero": {
    enemy: { ...ENEMIES.archon_zero, name: "Archon Zero", hp: 3200 },
    palette: { main: 0xec6cff, light: 0xeafcff, dark: 0x681d99 },
    note: 110,
    rule: "channel",
    response: {
      kind: "archon", exposed: "NỨT ẤN HƯ KHÔNG",
      pose: { time: 0.97, scaleX: 0.86, scaleY: 1.12, tilt: 0.28, skid: -16, lift: 13 },
      moves: [eclipse("Gương hư không", 122, 1.43, 17), { ...eclipse("Đảo gương", 118, 1.37, 18), layout: "mirror" }],
      nightmare: {
        move: eclipse("Kỳ Dị Hồi Quang", 81, 1.45, 24),
        tip: "Sau khi đảo gương, khe an toàn dời thêm một lần và thu hẹp. Bám theo ô xanh cuối cùng.",
        trophy: "Miện Hư Không", part: "star", pieces: 2,
      },
    },
    phases: [
      { name: "Phong ấn", pair: ["J", "K"], pattern: rush("Lưỡi cắt hư không", 770, 0.96, 12), signature: [pillars("Ấn chú khai vực", 90, 3, 3.3, 21)] },
      { name: "Hai mặt hư không", pair: ["J", "L"], pattern: pillars("Xé kết giới", 75, 3, 0.91, 14), signature: [eclipse("Nhật thực tím", 120, 3.42, 22), rush("Ảnh trảm", 1060, 1.04, 18)] },
      { name: "Điểm kỳ dị", pair: ["K", "L"], pattern: quake("Vỡ thực tại", 570, 0.88, 16), signature: [eclipse("Tuyệt Diệt Hư Không", 112, 3.62, 25), eclipse("Đảo vùng an toàn", 109, 1.4, 20), rush("Kỳ dị sụp đổ", 1180, 0.93, 22)] },
    ],
  },
} as const satisfies Record<string, CampaignBossDef>;

export type CampaignBossId = keyof typeof CAMPAIGN_BOSSES;
export const CAMPAIGN_BOSS_ORDER = Object.keys(CAMPAIGN_BOSSES) as CampaignBossId[];

export function parseCampaignBoss(id: string | null): CampaignBossId | undefined {
  return CAMPAIGN_BOSS_ORDER.find((entry) => entry === id);
}
