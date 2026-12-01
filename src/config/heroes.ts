import { PALETTE, type HeroElement, type Palette } from "../systems/Fx";
import { heroArtKey } from "../systems/assets";
import type { SkillSlot } from "./constants";

export type ArmorSkinId = "default" | "legendary";

export type ArmorSkinDef = {
  id: ArmorSkinId;
  name: string;
};

export type HeroSkinDef = {
  name: string;
  title: string;
  color: number;
  light: number;
  dark: number;
};

export const ARMOR_SKINS: ArmorSkinDef[] = [
  { id: "default", name: "Nguyên Bản" },
  { id: "legendary", name: "Huyền Thoại" },
];

const SKIN_STORAGE_KEY = "element-armor.skin.v3";
let cachedSkin: ArmorSkinId | null = null;

export const getSelectedSkin = (): ArmorSkinId => {
  if (cachedSkin) return cachedSkin;
  try {
    const raw = localStorage.getItem(SKIN_STORAGE_KEY) as ArmorSkinId | null;
    if (raw && ARMOR_SKINS.some((s) => s.id === raw)) {
      cachedSkin = raw;
      return cachedSkin;
    }
  } catch {}
  cachedSkin = "default";
  return cachedSkin;
};

export const getSkinDef = (id: ArmorSkinId = getSelectedSkin()): ArmorSkinDef =>
  ARMOR_SKINS.find((s) => s.id === id) ?? ARMOR_SKINS[0];

export const cycleSelectedSkin = (): ArmorSkinDef => {
  const cur = getSelectedSkin();
  const idx = ARMOR_SKINS.findIndex((s) => s.id === cur);
  const next = ARMOR_SKINS[(idx + 1) % ARMOR_SKINS.length];
  cachedSkin = next.id;
  try {
    localStorage.setItem(SKIN_STORAGE_KEY, next.id);
  } catch {}
  return next;
};

export type HeroSkinDisplay = {
  isSkin: boolean;
  skinId: ArmorSkinId;
  name: string;
  title: string;
  color: number;
  light: number;
  dark: number;
  artKey: string;
  palette: Palette;
};

export const getHeroSkinDisplay = (hero: HeroDef, skinId: ArmorSkinId = getSelectedSkin()): HeroSkinDisplay => {
  const basePal = PALETTE[hero.element];
  if (skinId === "legendary") {
    const ls = hero.legendarySkin;
    return {
      isSkin: true,
      skinId,
      name: ls.name,
      title: ls.title,
      color: ls.color,
      light: ls.light,
      dark: ls.dark,
      artKey: heroArtKey(hero.id, skinId),
      palette: { main: ls.color, light: ls.light, dark: ls.dark },
    };
  }
  return {
    isSkin: false,
    skinId: "default",
    name: "Nguyên Bản",
    title: hero.role,
    color: hero.color,
    light: basePal.light,
    dark: basePal.dark,
    artKey: heroArtKey(hero.id, "default"),
    palette: basePal,
  };
};

export type StatusKind = "burn" | "poison" | "slow" | "stun";

export type StatusEffect = { kind: StatusKind; time: number };

type SkillBase = {
  name: string;
  desc: string;
  cooldown: number;
  cost: number;
  damage: number;
  color: number;
  status?: StatusEffect;
  knock?: number;
  launch?: number;
};

export type ProjectileSkill = SkillBase & {
  kind: "projectile";
  speed: number;
  size: number;
  pierce?: number;
  explodeRadius?: number;
  chain?: number;
};
export type BurstSkill = SkillBase & { kind: "burst"; radius: number; offset: number; screen?: boolean };
export type FieldSkill = SkillBase & { kind: "field"; radius: number; offset: number; duration: number; tick: number };
export type StrikesSkill = SkillBase & { kind: "strikes"; count: number; radius: number; interval: number; meteor?: boolean };
export type SweepSkill = SkillBase & { kind: "sweep"; hits: number };
export type RailbeamSkill = SkillBase & { kind: "railbeam"; range: number; width: number; markBonus: number };
export type RisingSkill = SkillBase & { kind: "rising"; radius: number; offset: number; heroLaunch: number };
export type OrbitalRailgunSkill = SkillBase & { kind: "orbital_railgun"; radius: number; offset: number };
export type ChargeSkill = SkillBase & { kind: "charge"; distance: number; speed: number; radius: number };
export type EruptionWaveSkill = SkillBase & { kind: "eruption_wave"; count: number; spacing: number; radius: number };
export type BlinkStrikeSkill = SkillBase & { kind: "blink_strike"; distance: number; width: number; stun: number };
export type BoomerangSkill = SkillBase & { kind: "boomerang"; range: number; speed: number; size: number; hoverTime: number };
export type MovingCycloneSkill = SkillBase & {
  kind: "moving_cyclone";
  radius: number;
  offset: number;
  duration: number;
  tick: number;
  moveSpeed: number;
};
export type PhantomCutsSkill = SkillBase & { kind: "phantom_cuts"; cuts: number };
export type AegisWallSkill = SkillBase & { kind: "aegis_wall"; radius: number; offset: number; guardTime: number };
export type FissureSpiresSkill = SkillBase & { kind: "fissure_spires"; count: number; spacing: number; radius: number };
export type WorldbreakerSkill = SkillBase & { kind: "worldbreaker"; radius: number };
export type FanVolleySkill = SkillBase & {
  kind: "fan_volley";
  count: number;
  spreadDeg: number;
  speed: number;
  size: number;
  pierce: number;
  explodeRadius: number;
};
export type PermafrostSkill = SkillBase & { kind: "permafrost"; count: number; radius: number; interval: number };
export type GravityWellSkill = SkillBase & {
  kind: "gravity_well";
  speed: number;
  size: number;
  pullRadius: number;
  duration: number;
  explodeRadius: number;
};
export type ShadowStepSkill = SkillBase & { kind: "shadow_step"; maxRange: number; radius: number; heal: number };
export type EclipseSkill = SkillBase & { kind: "eclipse"; hits: number; heal: number };

export type SkillDef =
  | ProjectileSkill
  | BurstSkill
  | FieldSkill
  | StrikesSkill
  | SweepSkill
  | RailbeamSkill
  | RisingSkill
  | OrbitalRailgunSkill
  | ChargeSkill
  | EruptionWaveSkill
  | BlinkStrikeSkill
  | BoomerangSkill
  | MovingCycloneSkill
  | PhantomCutsSkill
  | AegisWallSkill
  | FissureSpiresSkill
  | WorldbreakerSkill
  | FanVolleySkill
  | PermafrostSkill
  | GravityWellSkill
  | ShadowStepSkill
  | EclipseSkill;

export type BasicArchetype = "iaido" | "gauntlet" | "flurry" | "kunai" | "warhammer" | "halberd" | "scythe";

export type BasicDef = {
  name: string;
  desc: string;
  archetype: BasicArchetype;
  combo: number[];
  range: number;
  interval: number;
  color: number;
  finisherStatus?: StatusEffect;
};

export type HeroDef = {
  id: string;
  name: string;
  role: string;
  element: HeroElement;
  color: number;
  hp: number;
  speed: number;
  power: number;
  jumps: number;
  stats: { atk: number; def: number; spd: number; skill: number };
  basic: BasicDef;
  skills: Record<Exclude<SkillSlot, "basic">, SkillDef>;
  legendarySkin: HeroSkinDef;
};

export const HEROES: HeroDef[] = [
  {
    id: "nova_blade",
    name: "Nova Blade",
    role: "Kiếm Khách · Plasma",
    element: "plasma",
    color: 0x18e6ff,
    hp: 260,
    speed: 370,
    power: 1,
    jumps: 2,
    stats: { atk: 3, def: 3, spd: 4, skill: 4 },
    legendarySkin: { name: "Thần Kiếm Hoàng Kim", title: "Seraph Sovereign · Ánh Sáng", color: 0xfbbf24, light: 0xfffbeb, dark: 0xb45309 },
    basic: {
      name: "Vô Ảnh Kiếm Đạo",
      desc: "Đòn 2 lướt xuyên ảnh, đòn 3 để lại vết chém Plasma phát nổ sau 0.15s.",
      archetype: "iaido",
      combo: [14, 16, 26],
      range: 135,
      interval: 0.19,
      color: 0x18e6ff,
    },
    skills: {
      skill1: {
        kind: "railbeam",
        name: "Ion Piercer",
        desc: "Bắn tia thương Plasma xuyên thấu tức thì và đánh dấu Ion nổ thêm sát thương.",
        cooldown: 1.1,
        cost: 12,
        damage: 32,
        range: 640,
        width: 58,
        markBonus: 18,
        color: 0x35f6ff,
        knock: 180,
      },
      skill2: {
        kind: "rising",
        name: "Rising Dragon",
        desc: "Hóa rồng Plasma bay vút lên trời cùng kẻ địch để liên hoàn trên không.",
        cooldown: 4.2,
        cost: 24,
        damage: 48,
        radius: 175,
        offset: 78,
        heroLaunch: 740,
        launch: 880,
        color: 0x18e6ff,
      },
      ultimate: {
        kind: "orbital_railgun",
        name: "Nova Overdrive",
        desc: "Pháo Plasma quỹ đạo quét toàn màn hình kèm 7 trụ năng lượng và Trảm Không.",
        cooldown: 1,
        cost: 100,
        damage: 240,
        radius: 9999,
        offset: 0,
        launch: 720,
        color: 0x9ff8ff,
      },
    },
  },
  {
    id: "crimson_flare",
    name: "Crimson Flare",
    role: "Đấu Sĩ · Hỏa Ngục",
    element: "fire",
    color: 0xff4e3a,
    hp: 300,
    speed: 335,
    power: 1.15,
    jumps: 2,
    stats: { atk: 5, def: 4, spd: 2, skill: 3 },
    legendarySkin: { name: "Ma Vương Hắc Diễm", title: "Abyssal Demon King · Ma Hỏa", color: 0xa855f7, light: 0x67e8f9, dark: 0x3b0764 },
    basic: {
      name: "Thiết Quyền Dung Nham",
      desc: "Đấm thẳng phá giáp, đấm móc hất tung, đòn 3 nện đất nổ vòng lửa diện rộng.",
      archetype: "gauntlet",
      combo: [17, 19, 34],
      range: 132,
      interval: 0.23,
      color: 0xff7a24,
      finisherStatus: { kind: "burn", time: 2.8 },
    },
    skills: {
      skill1: {
        kind: "charge",
        name: "Blazing Tackle",
        desc: "Bật giáp lửa lao húc xuyên đội hình, gom địch rồi kích nổ thiên hỏa.",
        cooldown: 1.6,
        cost: 15,
        damage: 38,
        distance: 360,
        speed: 1320,
        radius: 175,
        color: 0xff7a24,
        status: { kind: "burn", time: 3.2 },
        knock: 360,
        launch: 320,
      },
      skill2: {
        kind: "eruption_wave",
        name: "Volcanic Eruption",
        desc: "Đấm nứt sàn, phóng chuỗi 5 cột dung nham phun trào nối tiếp về phía trước.",
        cooldown: 5.0,
        cost: 28,
        damage: 58,
        count: 5,
        spacing: 98,
        radius: 130,
        color: 0xff4e3a,
        status: { kind: "burn", time: 3.5 },
        knock: 280,
        launch: 460,
      },
      ultimate: {
        kind: "strikes",
        name: "Crimson Meteor",
        desc: "Triệu hồi 7 thiên thạch hỏa ngục trút xuống kết thúc bằng Đại Thiên Thạch.",
        cooldown: 1,
        cost: 100,
        damage: 85,
        count: 7,
        radius: 145,
        interval: 0.15,
        meteor: true,
        color: 0xff6a2a,
        status: { kind: "burn", time: 4 },
      },
    },
  },
  {
    id: "volt_sentinel",
    name: "Volt Sentinel",
    role: "Tốc Biến · Lôi Thần",
    element: "volt",
    color: 0xffd93a,
    hp: 240,
    speed: 410,
    power: 0.96,
    jumps: 2,
    stats: { atk: 3, def: 2, spd: 5, skill: 4 },
    legendarySkin: { name: "Bạch Hổ Lôi Đế", title: "Cyber Mecha Shogun · Cực Quang", color: 0x00f5ff, light: 0xe0ffff, dark: 0x0369a1 },
    basic: {
      name: "Liên Hoàn Lôi Trảm",
      desc: "Combo 4 đòn siêu tốc; đòn 2-3 giật sét lan, đòn 4 nổ choáng và lộn ngược né đòn.",
      archetype: "flurry",
      combo: [10, 11, 13, 24],
      range: 126,
      interval: 0.13,
      color: 0xffef72,
    },
    skills: {
      skill1: {
        kind: "blink_strike",
        name: "Volt Blink",
        desc: "Hóa tia sét dịch chuyển tức thời xuyên hàng địch, để lại vệt lôi điện gây choáng.",
        cooldown: 1.0,
        cost: 12,
        damage: 30,
        distance: 340,
        width: 90,
        stun: 0.65,
        color: 0xfff27a,
        knock: 120,
      },
      skill2: {
        kind: "field",
        name: "Tesla Prison",
        desc: "Dựng lồng cao thế giật sét kẻ địch và tiếp thêm năng lượng khi đứng gần.",
        cooldown: 5.5,
        cost: 26,
        damage: 11,
        radius: 175,
        offset: 165,
        duration: 3.2,
        tick: 0.24,
        color: 0xffe14a,
        status: { kind: "slow", time: 1.2 },
      },
      ultimate: {
        kind: "strikes",
        name: "Raijin Judgment",
        desc: "8 lôi trụ thiên phạt giáng xuống chiến trường rồi hợp nhất thành Đại Lôi Đình.",
        cooldown: 1,
        cost: 100,
        damage: 66,
        count: 8,
        radius: 125,
        interval: 0.11,
        color: 0xfff6a0,
        status: { kind: "stun", time: 1.5 },
      },
    },
  },
  {
    id: "emerald_phantom",
    name: "Emerald Phantom",
    role: "Nhẫn Giả · Cuồng Phong",
    element: "wind",
    color: 0x3df2a0,
    hp: 230,
    speed: 435,
    power: 1,
    jumps: 3,
    stats: { atk: 3, def: 2, spd: 5, skill: 5 },
    legendarySkin: { name: "Huyết Nguyệt Nhẫn Giả", title: "Blood Moon Ronin · Huyết Ảnh", color: 0xff2255, light: 0xffd0dc, dark: 0x881337 },
    basic: {
      name: "Song Đao Ám Tiễn",
      desc: "Chém đôi, đá xoáy áp sát, đòn 3 ném quạt 3 phi tiêu gió xuyên giáp gây độc. Nhảy 3 lần.",
      archetype: "kunai",
      combo: [12, 14, 22],
      range: 128,
      interval: 0.16,
      color: 0x4ef3a5,
      finisherStatus: { kind: "poison", time: 3 },
    },
    skills: {
      skill1: {
        kind: "boomerang",
        name: "Tempest Chakram",
        desc: "Ném luân xa gió xoay tít găm giữ tại chỗ rồi bay boomerang kéo địch về.",
        cooldown: 1.3,
        cost: 12,
        damage: 24,
        range: 380,
        speed: 1020,
        size: 30,
        hoverTime: 0.36,
        color: 0x7dffc8,
        status: { kind: "poison", time: 3.2 },
        knock: 110,
      },
      skill2: {
        kind: "moving_cyclone",
        name: "Cyclone Ascent",
        desc: "Triệu hồi cơn lốc tiến về trước cuốn tung kẻ địch lên không trung rút máu độc.",
        cooldown: 5.0,
        cost: 26,
        damage: 11,
        radius: 155,
        offset: 95,
        duration: 2.8,
        tick: 0.22,
        moveSpeed: 170,
        color: 0x3df2a0,
        status: { kind: "poison", time: 2.2 },
      },
      ultimate: {
        kind: "phantom_cuts",
        name: "Phantom Thousand Cuts",
        desc: "Ảo ảnh chém 12 nhát cắt đóng băng không gian rồi kích nổ vỡ vụn đồng loạt.",
        cooldown: 1,
        cost: 100,
        damage: 250,
        cuts: 12,
        color: 0x4ef3a5,
        status: { kind: "poison", time: 3.5 },
      },
    },
  },
  {
    id: "obsidian_warden",
    name: "Obsidian Warden",
    role: "Pháo Đài · Nham Thạch",
    element: "earth",
    color: 0xcca052,
    hp: 325,
    speed: 350,
    power: 1.18,
    jumps: 2,
    stats: { atk: 4, def: 5, spd: 2, skill: 4 },
    legendarySkin: { name: "Chiến Thần Thái Cổ", title: "Astral Cosmic Titan · Tinh Tú", color: 0x60a5fa, light: 0xfde68a, dark: 0x1e3a8a },
    basic: {
      name: "Búa Thần & Thuẫn Chấn",
      desc: "Búa phá giáp mạnh, đòn 2 húc khiên phản đạn & choáng, đòn 3 siêu giáp đập sóng địa chấn.",
      archetype: "warhammer",
      combo: [18, 22, 40],
      range: 160,
      interval: 0.22,
      color: 0xffd07a,
    },
    skills: {
      skill1: {
        kind: "aegis_wall",
        name: "Aegis Fortress",
        desc: "Dựng tường đá phản đạn gấp đôi sát thương, bọc giáp cứng rồi nổ văng đất đá.",
        cooldown: 4.0,
        cost: 20,
        damage: 42,
        radius: 195,
        offset: 86,
        guardTime: 0.9,
        color: 0xcca052,
        knock: 380,
        launch: 480,
        status: { kind: "stun", time: 0.9 },
      },
      skill2: {
        kind: "fissure_spires",
        name: "Tectonic Spires",
        desc: "Giậm nứt sàn triệu hồi 5 trụ nham thạch khổng lồ trồi lên liên hoàn hất tung địch.",
        cooldown: 4.5,
        cost: 26,
        damage: 52,
        count: 5,
        spacing: 92,
        radius: 125,
        color: 0xffcc66,
        knock: 260,
        launch: 520,
        status: { kind: "stun", time: 0.75 },
      },
      ultimate: {
        kind: "worldbreaker",
        name: "Worldbreaker Wrath",
        desc: "Nhảy vọt giáng Búa Hủy Diệt nứt toác đấu trường, phun trào trụ đá & nham thạch toàn màn.",
        cooldown: 1,
        cost: 100,
        damage: 245,
        radius: 9999,
        color: 0xffd07a,
        knock: 640,
        launch: 560,
      },
    },
  },
  {
    id: "cryo_archon",
    name: "Cryo Archon",
    role: "Pháp Sư · Vĩnh Băng",
    element: "cryo",
    color: 0x38bdf8,
    hp: 270,
    speed: 375,
    power: 1.05,
    jumps: 2,
    stats: { atk: 3, def: 4, spd: 4, skill: 5 },
    legendarySkin: { name: "Nữ Hoàng Phượng Hoàng", title: "Solar Valkyrie · Thái Dương", color: 0xff6a1a, light: 0xffe45c, dark: 0x991b1b },
    basic: {
      name: "Băng Kích Trảm",
      desc: "Đâm kích tầm xa, quét băng làm chậm, đòn 3 gọi gai băng trồi ngay dưới chân mục tiêu.",
      archetype: "halberd",
      combo: [14, 16, 26],
      range: 172,
      interval: 0.19,
      color: 0x38bdf8,
      finisherStatus: { kind: "slow", time: 2.5 },
    },
    skills: {
      skill1: {
        kind: "fan_volley",
        name: "Tri-Frost Volley",
        desc: "Phóng quạt 3 ngọn thương băng xuyên địch, phát nổ sương giá (1.5x sát thương Phá Băng).",
        cooldown: 1.1,
        cost: 14,
        damage: 22,
        count: 3,
        spreadDeg: 10,
        speed: 1240,
        size: 18,
        pierce: 2,
        explodeRadius: 95,
        color: 0x7dd3fc,
        status: { kind: "slow", time: 2.6 },
        knock: 170,
      },
      skill2: {
        kind: "field",
        name: "Absolute Zero",
        desc: "Tạo tâm bão tuyết hút quái và đóng băng cứng theo nhịp; kích hoạt Phá Băng x1.5.",
        cooldown: 5.5,
        cost: 28,
        damage: 11,
        radius: 195,
        offset: 135,
        duration: 3.4,
        tick: 0.25,
        color: 0x38bdf8,
        status: { kind: "slow", time: 2.2 },
      },
      ultimate: {
        kind: "permafrost",
        name: "Eternal Permafrost",
        desc: "8 khối băng khổng lồ giáng xuống khóa cứng địch rồi đồng loạt kích nổ Phá Băng toàn sàn.",
        cooldown: 1,
        cost: 100,
        damage: 85,
        count: 8,
        radius: 140,
        interval: 0.11,
        color: 0xe0faff,
        status: { kind: "stun", time: 2.0 },
      },
    },
  },
  {
    id: "void_reaper",
    name: "Void Reaper",
    role: "Tử Thần · Hư Không",
    element: "void",
    color: 0xd946ef,
    hp: 250,
    speed: 435,
    power: 1.18,
    jumps: 3,
    stats: { atk: 5, def: 2, spd: 5, skill: 4 },
    legendarySkin: { name: "Thiên Sứ Hư Vô", title: "Fallen Ivory Seraph · Thánh Quang", color: 0x2dd4bf, light: 0xf0fdfa, dark: 0x115e59 },
    basic: {
      name: "Lưỡi Hái Hút Hồn",
      desc: "Quét lưỡi hái rộng kéo ngược kẻ địch vào trong; đòn 3 gặt chữ thập hồi +4 HP mỗi mục tiêu.",
      archetype: "scythe",
      combo: [15, 17, 30],
      range: 162,
      interval: 0.17,
      color: 0xd946ef,
    },
    skills: {
      skill1: {
        kind: "gravity_well",
        name: "Singularity Well",
        desc: "Thả cầu hố đen trôi chậm, phình to hút mọi kẻ địch vào tâm trước khi nổ sập.",
        cooldown: 1.8,
        cost: 15,
        damage: 18,
        speed: 460,
        size: 26,
        pullRadius: 240,
        duration: 1.45,
        explodeRadius: 175,
        color: 0xe879f9,
        knock: 180,
      },
      skill2: {
        kind: "shadow_step",
        name: "Shadow Step Rift",
        desc: "Thuấn di tức thời ra sau lưng kẻ địch, xé rách không gian chữ X và hút +10 HP.",
        cooldown: 4.0,
        cost: 24,
        damage: 58,
        maxRange: 480,
        radius: 190,
        heal: 10,
        color: 0xd946ef,
        knock: 320,
        launch: 340,
      },
      ultimate: {
        kind: "eclipse",
        name: "Dimension Eclipse",
        desc: "Triệu hồi Nhật Thực Hố Đen hút toàn quân về tâm, 7 nhát trảm đoạt mệnh & bùng nổ sập lõi.",
        cooldown: 1,
        cost: 100,
        damage: 255,
        hits: 7,
        heal: 18,
        color: 0xf0abfc,
      },
    },
  },
];

export const heroById = (id: string) => HEROES.find((h) => h.id === id) ?? HEROES[0];
