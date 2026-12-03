import type Phaser from "phaser";
import { hasTex } from "../systems/assets";
import { ENEMIES, type EnemyType } from "./content";

export const riftEnemyTexture = (type: EnemyType) => `rift_enemy_${type}`;

export const resolveEnemyArt = (scene: Phaser.Scene, type: EnemyType) => {
  const key = riftEnemyTexture(type);
  if (hasTex(scene, key)) return key;
  return hasTex(scene, type) ? type : ENEMIES[type].sprite;
};

export const ENEMY_CORE: Record<EnemyType, number> = {
  crawler: 0x70e7ee,
  mutant: 0xff7656,
  hunter: 0x7ec2ff,
  aegis: 0xffc679,
  boss: 0xff7753,
  bomber: 0xffa454,
  sniper: 0xf382d5,
  drone: 0x84ecb7,
  aegis_prime: 0xa0d6ff,
  archon_zero: 0xd1a4ff,
};

export const ENEMY_ART_ORIGIN_X: Record<EnemyType, number> = {
  crawler: 0.49,
  mutant: 0.46,
  hunter: 0.59,
  aegis: 0.61,
  boss: 0.55,
  bomber: 0.52,
  sniper: 0.41,
  drone: 0.51,
  aegis_prime: 0.47,
  archon_zero: 0.56,
};
