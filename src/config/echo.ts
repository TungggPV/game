import { CAMPAIGN_BOSSES, type CampaignBossDef } from "./campaignBosses";
import { ENEMIES, type EnemyType, type StageDef } from "./content";

export type EchoKind = "cut" | "lift" | "burst";
export type EchoDifficulty = "normal" | "nightmare";

export const ECHO_DIFFICULTIES = {
  normal: { name: "Thường", color: 0x66e6e7, hp: 1, damage: 1, exposure: 0, bonus: 20, badge: "Huy hiệu Đường Ray" },
  nightmare: { name: "Ác Mộng", color: 0xff839c, hp: 1.24, damage: 1.22, exposure: 0.65, bonus: 55, badge: "Huy hiệu Chuyến Tàu Đêm" },
} as const;

export function parseEchoDifficulty(value?: string | null): EchoDifficulty {
  return value === "nightmare" ? "nightmare" : "normal";
}

export const ECHO_ACCENT = 0x66e6e7;
export const ECHO_VISTA_URL = "/assets/revamp/echo-terminal.webp";
export const ECHO_RELAYS = [
  { x: 292, kind: "cut", name: "Cắt", color: 0x65eaff },
  { x: 640, kind: "lift", name: "Nâng", color: 0xc69aff },
  { x: 988, kind: "burst", name: "Nén", color: 0xffb775 },
] as const;
const SWITCHYARD = [[0, 1, 2], [2, 0, 1], [1, 2, 0]] as const;
export function echoRailLayout(phase: number, rotated = false) {
  const order = SWITCHYARD[phase - 1] ?? SWITCHYARD[0];
  return ECHO_RELAYS.map(({ x }, slot) => ({ ...ECHO_RELAYS[order[(slot + (rotated ? 1 : 0)) % order.length]], x }));
}

export const ECHO_SHAPES = {
  cut: { back: 72, reach: 500, height: 124 },
  lift: { width: 420, height: 316 },
  burst: { radius: 194 },
} as const;

export const ECHO_WAVES: readonly { name: string; enemies: readonly EnemyType[]; coins: number; scale: number }[] = [
  { name: "Đánh thức đường ray", enemies: ["crawler", "mutant", "hunter"], coins: 6, scale: 0.9 },
  { name: "Quần công lệch pha", enemies: ["aegis", "bomber", "hunter", "drone"], coins: 11, scale: 0.98 },
  { name: "Người gác ga", enemies: ["archon_zero"], coins: 22, scale: 1 },
];

export const ECHO_STAGE: StageDef = {
  id: "orbit",
  name: "Ga Tàn Ảnh",
  subtitle: "Biến nhịp đánh thành đường ray",
  background: "echo_vista",
  accent: ECHO_ACCENT,
  floor: 0x10252d,
  waves: ECHO_WAVES.map((wave) => [...wave.enemies]),
};

export const ECHO_BOSS: CampaignBossDef = {
  ...CAMPAIGN_BOSSES["archon-zero"],
  artKey: "echo_warden",
  enemy: { ...ENEMIES.archon_zero, name: "Người Gác Ga", hp: 1420, speed: 158, height: 222, score: 7900, tint: ECHO_ACCENT, artFacing: 1 },
  palette: { main: ECHO_ACCENT, light: 0xe7ffea, dark: 0x153c5b },
  note: 174.61,
  rule: "layered",
  phases: [
    {
      name: "Khóa đường ray",
      pair: ["J", "K"],
      pattern: { name: "Cắt ngang đường ray", shape: "rush", reach: 410, warning: 0.88, damage: 12 },
      signature: [{ name: "Tàu Bóng Sát Sàn", shape: "rush", reach: 410, warning: 1.12, damage: 19 }],
    },
    {
      name: "Đảo làn",
      pair: ["J", "L"],
      pattern: { name: "Ép sàn", shape: "quake", reach: 270, warning: 0.85, damage: 15 },
      signature: [{ name: "Vọng Ga Đối Tuyến", shape: "pillars", reach: 270, warning: 1.02, damage: 21 }],
    },
    {
      name: "Chuyến cuối",
      pair: ["K", "L"],
      pattern: { name: "Cắt tầng dưới", shape: "quake", reach: 395, warning: 0.79, damage: 17 },
      signature: [{ name: "Chuyến Cuối Hai Tầng", shape: "rush", reach: 410, warning: 0.98, damage: 23 }],
    },
  ],
};
