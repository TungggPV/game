import type { EnemyType, StageDef } from "./content";
import type { Hero } from "../entities/Hero";

export const RIFT_ACCENT = 0xc888ff;

type RiftWave = {
  title: string;
  enemies: EnemyType[];
  inset: number;
  hpScale: number;
};

export const RIFT_WAVES: RiftWave[] = [
  { title: "Dấu hiệu xâm nhập", enemies: ["crawler", "bomber", "mutant"], inset: 40, hpScale: 0.95 },
  { title: "Thợ săn tầng cao", enemies: ["hunter", "crawler", "sniper", "drone"], inset: 92, hpScale: 1 },
  { title: "Phá tuyến phòng thủ", enemies: ["aegis", "bomber", "drone", "aegis_prime"], inset: 140, hpScale: 1 },
  { title: "Sức ép vực sâu", enemies: ["mutant", "sniper", "bomber", "hunter", "mutant"], inset: 192, hpScale: 1.1 },
  { title: "Cổ thần thức tỉnh", enemies: ["archon_zero"], inset: 260, hpScale: 0.54 },
];

export const RIFT_STAGE: StageDef = {
  id: "void",
  name: "Đền Khe Nứt",
  subtitle: "Khe Nứt",
  background: "rift_lobby_art",
  accent: RIFT_ACCENT,
  floor: 0x110e21,
  waves: RIFT_WAVES.map((wave) => wave.enemies),
};

export type RiftContract = {
  id: string;
  name: string;
  icon: string;
  accent: number;
  gain: string;
  cost: string;
  apply(hero: Hero): void;
};

export const RIFT_CONTRACTS: Readonly<Record<number, readonly RiftContract[]>> = {
  0: [
    {
      id: "furnace", name: "Lò Luyện Hư Không", icon: "crimson_flare_icon_skill1", accent: 0xff8f79,
      gain: "Sát thương +25%", cost: "Máu tối đa −36",
      apply(hero) {
        hero.mods.damage *= 1.25;
        hero.mods.maxHp -= 36;
      },
    },
    {
      id: "bulwark", name: "Giáp Hộ Mệnh", icon: "item_health", accent: 0x80fbc2,
      gain: "Máu tối đa +65", cost: "Sát thương −12%",
      apply(hero) {
        hero.mods.maxHp += 65;
        hero.mods.damage *= 0.88;
      },
    },
    {
      id: "capacitor", name: "Mạch Quá Tải", icon: "item_energy", accent: 0x84daff,
      gain: "Thời gian hồi chiêu K và L −28%", cost: "Thời gian hồi lướt +35%",
      apply(hero) {
        hero.mods.cooldown *= 0.72;
        hero.mods.dashCooldown *= 1.35;
      },
    },
  ],
  2: [
    {
      id: "siphon", name: "Hấp Thu Hào Quang", icon: "item_energy", accent: 0xbc95ff,
      gain: "Năng lượng nhận được +40%", cost: "Tốc chạy −10%",
      apply(hero) {
        hero.mods.energyGain *= 1.4;
        hero.mods.speed *= 0.9;
      },
    },
    {
      id: "overdrive", name: "Động Cơ Cuồng Kích", icon: "volt_sentinel_icon_skill2", accent: 0xffbc70,
      gain: "Tốc chạy +22% · Sát thương +15%", cost: "Tiêu hao 30% máu hiện tại",
      apply(hero) {
        hero.mods.speed *= 1.22;
        hero.mods.damage *= 1.15;
        hero.hp = Math.max(1, Math.round(hero.hp * 0.7));
      },
    },
    {
      id: "mending", name: "Ấn Phục Hồi", icon: "item_health", accent: 0xa3f6c3,
      gain: "Hồi đầy máu tức thì", cost: "Thời gian hồi chiêu K và L +24%",
      apply(hero) {
        hero.mods.healFull = true;
        hero.mods.cooldown *= 1.24;
      },
    },
  ],
};
