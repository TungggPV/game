import type { SkillDef, StatusEffect } from "./heroes";
import type { ArmorCore, CoreRank, SynergyTag } from "../systems/armorCores";

export type CoreSkillSlot = "skill1" | "skill2";
export type CoreFollowup = {
  style: "arc" | "pillar" | "blade" | "burst" | "vortex";
  anchor: "self" | "forward" | "enemy";
  reach: number;
  damage: number;
  radius: number;
  delay?: number;
  status?: StatusEffect;
  launch?: number;
  postureMult?: number;
};

export type CoreSignature = {
  heroId: string;
  slot: CoreSkillSlot;
  ranks: [string, string, string];
  followedBy: CoreFollowup;
  tune: (skill: SkillDef, rank: CoreRank) => SkillDef;
};

type SkillOf<Kind extends SkillDef["kind"]> = Extract<SkillDef, { kind: Kind }>;
type HeroArmorCore = ArmorCore & { signature: CoreSignature };

function signature<Kind extends SkillDef["kind"]>(
  id: string, name: string, heroId: string, slot: CoreSkillSlot, tags: readonly SynergyTag[],
  kind: Kind, ranks: CoreSignature["ranks"], followedBy: CoreFollowup,
  tune: (skill: SkillOf<Kind>, rank: CoreRank) => SkillOf<Kind>,
): HeroArmorCore {
  return {
    id, name, rarity: "epic", tags, desc: ranks[0],
    signature: {
      heroId, slot, ranks, followedBy,
      tune: (skill, rank) => skill.kind === kind ? tune(skill as SkillOf<Kind>, rank) : skill,
    },
  };
}

export const HERO_CORES: readonly HeroArmorCore[] = [
  signature("sig_nova_prism", "Lăng Kính Ion", "nova_blade", "skill1", ["Elemental", "Berserk"], "railbeam",
    ["Ion Piercer rộng hơn 18%.", "Ion Piercer rộng hơn 35%.", "Ion Piercer rộng hơn 55% và phát xung điện tại địch gần nhất phía trước."],
    { style: "arc", anchor: "enemy", reach: 470, radius: 91, damage: 34 },
    (skill, rank) => ({ ...skill, width: Math.round(skill.width * [1.18, 1.35, 1.55][rank - 1]) })),
  signature("sig_nova_dragon", "Long Tâm Thăng Thiên", "nova_blade", "skill2", ["Aerial", "Elemental"], "rising",
    ["Rising Dragon tăng 15% bán kính.", "Rising Dragon tăng 28% bán kính.", "Rising Dragon tăng 42% bán kính và tạo thêm một xung hất tung."],
    { style: "burst", anchor: "forward", reach: 82, radius: 111, damage: 27, delay: 180, launch: 380 },
    (skill, rank) => ({ ...skill, radius: Math.round(skill.radius * [1.15, 1.28, 1.42][rank - 1]) })),
  signature("sig_crimson_piston", "Pít Tông Lam Hỏa", "crimson_flare", "skill1", ["Dash", "Berserk"], "charge",
    ["Blazing Tackle lao xa hơn 12%.", "Blazing Tackle lao xa hơn 24%.", "Blazing Tackle lao xa hơn 36% và nổ lửa ở cuối cú lao."],
    { style: "burst", anchor: "self", reach: 0, radius: 121, damage: 35, delay: 270, status: { kind: "burn", time: 2 } },
    (skill, rank) => ({ ...skill, speed: Math.round(skill.speed * [1.12, 1.24, 1.36][rank - 1]) })),
  signature("sig_crimson_eruption", "Mạch Phun Địa Nham", "crimson_flare", "skill2", ["Elemental", "Aerial"], "eruption_wave",
    ["Volcanic Eruption thêm 1 điểm phun.", "Volcanic Eruption thêm 2 điểm phun.", "Volcanic Eruption thêm 3 điểm phun và một cột nham thạch quanh mục tiêu phía trước."],
    { style: "pillar", anchor: "enemy", reach: 310, radius: 100, damage: 34, delay: 240, status: { kind: "burn", time: 2.5 } },
    (skill, rank) => ({ ...skill, count: skill.count + rank })),
  signature("sig_volt_phase", "Bộ Lệch Pha", "volt_sentinel", "skill1", ["Dash", "Elemental"], "blink_strike",
    ["Volt Blink dịch chuyển xa hơn 15%.", "Volt Blink dịch chuyển xa hơn 30%.", "Volt Blink dịch chuyển xa hơn 45% và giật sét quanh điểm đến."],
    { style: "arc", anchor: "self", reach: 0, radius: 108, damage: 31 },
    (skill, rank) => ({ ...skill, distance: Math.round(skill.distance * [1.15, 1.3, 1.45][rank - 1]) })),
  signature("sig_volt_cage", "Lồng Lôi Cộng Pha", "volt_sentinel", "skill2", ["Elemental", "Fortress"], "field",
    ["Tesla Prison tăng 14 bán kính.", "Tesla Prison tăng 28 bán kính.", "Tesla Prison tăng 42 bán kính và phát xung điện gây choáng ngắn khi mở."],
    { style: "arc", anchor: "forward", reach: 150, radius: 116, damage: 24, status: { kind: "stun", time: 0.28 } },
    (skill, rank) => ({ ...skill, radius: skill.radius + 14 * rank })),
  signature("sig_emerald_chakram", "Chakram Độc Ảnh", "emerald_phantom", "skill1", ["Berserk", "Dash"], "boomerang",
    ["Tempest Chakram xoay lâu hơn 0,12 giây.", "Tempest Chakram xoay lâu hơn 0,22 giây.", "Tempest Chakram xoay lâu hơn 0,32 giây và phóng thêm lưỡi gió tẩm độc."],
    { style: "blade", anchor: "self", reach: 0, radius: 35, damage: 28, status: { kind: "poison", time: 2.4 } },
    (skill, rank) => ({ ...skill, hoverTime: skill.hoverTime + [0.12, 0.22, 0.32][rank - 1] })),
  signature("sig_emerald_cyclone", "Lưỡi Gió Kép", "emerald_phantom", "skill2", ["Aerial", "Elemental"], "moving_cyclone",
    ["Cyclone Ascent tăng 12% bán kính.", "Cyclone Ascent tăng 24% bán kính.", "Cyclone Ascent tăng 36% bán kính và tạo thêm một xoáy hút địch ở phía trước."],
    { style: "vortex", anchor: "enemy", reach: 249, radius: 108, damage: 26, delay: 245, status: { kind: "poison", time: 2 } },
    (skill, rank) => ({ ...skill, radius: Math.round(skill.radius * [1.12, 1.24, 1.36][rank - 1]) })),
  signature("sig_obsidian_shield", "Khiên Địa Tầng", "obsidian_warden", "skill1", ["Fortress", "Elemental"], "aegis_wall",
    ["Aegis Fortress giữ thế thủ thêm 0,5 giây.", "Aegis Fortress giữ thế thủ thêm 0,9 giây.", "Aegis Fortress giữ thế thủ thêm 1,35 giây và nện xung đa mục tiêu lúc dựng khiên."],
    { style: "burst", anchor: "self", reach: 0, radius: 134, damage: 29, launch: 205 },
    (skill, rank) => ({ ...skill, guardTime: skill.guardTime + [0.5, 0.9, 1.35][rank - 1] })),
  signature("sig_obsidian_tectonic", "Mũi Khoan Kiến Tạo", "obsidian_warden", "skill2", ["Fortress", "Aerial"], "fissure_spires",
    ["Tectonic Spires thêm 1 cột đá.", "Tectonic Spires thêm 2 cột đá.", "Tectonic Spires thêm 3 cột đá và dội thêm một cột phá thế thủ mạnh."],
    { style: "pillar", anchor: "enemy", reach: 335, radius: 96, damage: 31, delay: 325, postureMult: 2.25 },
    (skill, rank) => ({ ...skill, count: skill.count + rank })),
  signature("sig_cryo_tri", "Lăng Kính Tam Băng", "cryo_archon", "skill1", ["Elemental", "Berserk"], "fan_volley",
    ["Tri-Frost Volley xuyên thêm 1 mục tiêu.", "Tri-Frost Volley xuyên thêm 2 mục tiêu.", "Tri-Frost Volley xuyên thêm 3 mục tiêu và phóng thêm một lưỡi băng."],
    { style: "blade", anchor: "self", reach: 0, radius: 40, damage: 32, status: { kind: "slow", time: 2.2 } },
    (skill, rank) => ({ ...skill, pierce: skill.pierce + rank })),
  signature("sig_cryo_zero", "Hạch Không Độ", "cryo_archon", "skill2", ["Elemental", "Fortress"], "field",
    ["Absolute Zero tăng 14 bán kính.", "Absolute Zero tăng 28 bán kính.", "Absolute Zero tăng 42 bán kính và phát thêm xung băng làm chậm."],
    { style: "burst", anchor: "forward", reach: 150, radius: 143, damage: 28, status: { kind: "slow", time: 2.6 } },
    (skill, rank) => ({ ...skill, radius: skill.radius + 14 * rank })),
  signature("sig_void_horizon", "Hạch Chân Trời", "void_reaper", "skill1", ["Elemental", "Aerial"], "gravity_well",
    ["Singularity Well tăng 20 bán kính hút.", "Singularity Well tăng 40 bán kính hút.", "Singularity Well tăng 65 bán kính hút và tạo xung nén hút địch gần mục tiêu."],
    { style: "vortex", anchor: "enemy", reach: 310, radius: 131, damage: 32, delay: 270 },
    (skill, rank) => ({ ...skill, pullRadius: skill.pullRadius + [20, 40, 65][rank - 1] })),
  signature("sig_void_step", "Bước Qua Hư Vực", "void_reaper", "skill2", ["Dash", "Berserk"], "shadow_step",
    ["Shadow Step Rift xa hơn 60 điểm.", "Shadow Step Rift xa hơn 110 điểm.", "Shadow Step Rift xa hơn 160 điểm và để lại một nhát chém kéo địch ở điểm đến."],
    { style: "vortex", anchor: "self", reach: 0, radius: 126, damage: 33 },
    (skill, rank) => ({ ...skill, maxRange: skill.maxRange + [60, 110, 160][rank - 1] })),
];
