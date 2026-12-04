import { CAMPAIGN_BOSSES, type CampaignBossDef } from "./campaignBosses";
import { ENEMIES, type EnemyType, type StageDef } from "./content";

export const FORGE_ACCENT = 0xffad63;
export const FORGE_COOL = 0x9df6e9;
export const FORGE_WAVES: readonly { name: string; enemies: readonly EnemyType[]; coins: number; scale: number }[] = [
  { name: "Đánh thức lò", enemies: ["mutant", "crawler", "hunter", "bomber"], coins: 8, scale: 1.04 },
  { name: "Đảo cực", enemies: ["aegis", "sniper", "bomber", "drone", "mutant"], coins: 12, scale: 1.27 },
  { name: "Nhiệt tới hạn", enemies: ["aegis", "hunter", "sniper", "bomber", "drone", "mutant"], coins: 18, scale: 1.52 },
  { name: "Lò rèn thức tỉnh", enemies: ["boss"], coins: 32, scale: 1 },
];

export const FORGE_STAGE: StageDef = {
  id: "lava",
  name: "Lò Cộng Hưởng",
  subtitle: "Thử thách sinh tồn",
  background: "forge_vista",
  accent: FORGE_ACCENT,
  floor: 0x151b22,
  waves: FORGE_WAVES.map((wave) => [...wave.enemies]),
};

export const FORGE_WARDEN: CampaignBossDef = {
  ...CAMPAIGN_BOSSES["abyssal-colossus"],
  artKey: "forge_titan",
  enemy: { ...ENEMIES.boss, name: "Titan Hỏa Lõi", tint: FORGE_ACCENT, hp: 1720, speed: 130, score: 8200, artFacing: -1 },
  palette: { main: FORGE_ACCENT, light: 0xfff0ce, dark: 0xb84328 },
  note: 146.83,
  rule: "layered",
  phases: [
    {
      name: "Giáp rèn",
      pair: ["J", "L"],
      pattern: { name: "Búa nung", shape: "quake", reach: 345, warning: 0.83, damage: 23 },
      signature: [{ name: "Nén nhiệt", shape: "pillars", reach: 86, count: 2, warning: 2.5, damage: 33 }],
    },
    {
      name: "Van quá áp",
      pair: ["K", "L"],
      pattern: { name: "Phun áp suất", shape: "rush", reach: 620, warning: 0.84, damage: 26 },
      signature: [
        { name: "Dội nhiệt", shape: "pillars", reach: 81, count: 3, warning: 2.8, damage: 35 },
        { name: "Ép sàn", shape: "quake", reach: 408, warning: 0.91, damage: 28 },
      ],
    },
    {
      name: "Mặt trời nhân tạo",
      pair: ["J", "K"],
      pattern: { name: "Nện lò", shape: "quake", reach: 460, warning: 0.83, damage: 29 },
      signature: [
        { name: "Tràn bể plasma", shape: "eclipse", reach: 114, warning: 3.25, damage: 44 },
        { name: "Đảo dòng plasma", shape: "eclipse", reach: 105, warning: 1.38, damage: 38 },
        { name: "Vỡ lòng lò", shape: "rush", reach: 1030, warning: 0.87, damage: 37 },
      ],
    },
  ],
};
