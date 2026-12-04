import { heroArtKey } from "../systems/assets";
import { PALETTE, type Palette } from "../systems/Fx";
import type { HeroDef } from "./heroes";
import { loadProgress } from "../systems/progress";

export type ArmorSkinId = "default" | "legendary" | "moonsteel" | "tideforge" | "bloodmoon";
type StandardSkinId = Extract<ArmorSkinId, "default" | "legendary">;

export type ArmorSkinDef = { id: ArmorSkinId; name: string };
export type HeroSkinDef = { name: string; title: string; color: number; light: number; dark: number };
export type SkinSignature = { name: string; description: string };

type SignatureSkin = HeroSkinDef & {
  id: Exclude<ArmorSkinId, StandardSkinId>;
  heroId: string;
  signature: SkinSignature;
};

export const ARMOR_SKINS: readonly ArmorSkinDef[] = [
  { id: "default", name: "Nguyên Bản" },
  { id: "legendary", name: "Huyền Thoại" },
];

export const SIGNATURE_SKINS: readonly SignatureSkin[] = [
  {
    id: "moonsteel", heroId: "nova_blade", name: "Nguyệt Kiếm Bạc", title: "Kiếm Khách · Nguyệt Quang",
    color: 0x86aeff, light: 0xe7f8ff, dark: 0x282656,
    signature: {
      name: "Nguyệt Quỹ Kiếm Trận",
      description: "Kiếm bạc xoay theo quỹ đạo rồi hội tụ thành lưỡi trăng cắt ngang đấu trường.",
    },
  },
  {
    id: "tideforge", heroId: "crimson_flare", name: "Giáp Lò Lam Hỏa", title: "Đấu Sĩ · Lam Hỏa",
    color: 0x47ead9, light: 0xffe0a4, dark: 0x135967,
    signature: {
      name: "Thiên Thạch Lam Hỏa",
      description: "Thiên thạch lõi lam lao xuống trong vòng áp suất đồng đỏ và phun hơi nóng lúc va chạm.",
    },
  },
  {
    id: "bloodmoon", heroId: "void_reaper", name: "Kỵ Sĩ Huyết Nguyệt", title: "Tử Thần · Huyết Nguyệt",
    color: 0xff456b, light: 0xffdeeb, dark: 0x570e2e,
    signature: {
      name: "Huyết Nguyệt Thực",
      description: "Huyết nguyệt che khuất đấu trường rồi rách ra theo từng nhát lưỡi hái.",
    },
  },
];

const SKIN_STORAGE_KEY = "element-armor.hero-skins.v1";
const LEGACY_KEY = "element-armor.skin.v3";
let legacySkin: StandardSkinId | undefined;
let selected: Map<string, ArmorSkinId> | undefined;

function readLegacySkin(): StandardSkinId {
  if (legacySkin) return legacySkin;
  try {
    legacySkin = localStorage.getItem(LEGACY_KEY) === "legendary" ? "legendary" : "default";
  } catch {
    legacySkin = "default";
  }
  return legacySkin;
}

function readSelected() {
  if (selected) return selected;
  selected = new Map();
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(SKIN_STORAGE_KEY) ?? "{}");
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      for (const [heroId, id] of Object.entries(raw)) {
        const skin = getHeroSkins(heroId).find((entry) => entry.id === id);
        if (skin) selected.set(heroId, skin.id);
      }
    }
  } catch {}
  return selected;
}

export function getHeroSkins(heroId?: string): readonly ArmorSkinDef[] {
  const signature = SIGNATURE_SKINS.find((skin) => skin.heroId === heroId);
  return signature ? [...ARMOR_SKINS, signature] : ARMOR_SKINS;
}

export function resolveHeroSkin(heroId: string, id: ArmorSkinId): ArmorSkinId {
  if (id === "default" || id === "legendary") return id;
  return SIGNATURE_SKINS.some((skin) => skin.heroId === heroId && skin.id === id) ? id : "default";
}

export const skinUnlockGoal = (id: ArmorSkinId) => id === "default" ? 0 : id === "legendary" ? 1 : 3;

export function getUnlockedHeroSkins(heroId?: string): readonly ArmorSkinDef[] {
  const wins = heroId ? loadProgress().heroBossWins[heroId] ?? 0 : 0;
  return getHeroSkins(heroId).filter(({ id }) => wins >= skinUnlockGoal(id));
}

export function playableHeroSkin(heroId: string, id: ArmorSkinId): ArmorSkinId {
  return getUnlockedHeroSkins(heroId).some((skin) => skin.id === id) ? id : "default";
}

export function getSelectedSkin(heroId?: string): ArmorSkinId {
  return heroId ? playableHeroSkin(heroId, readSelected().get(heroId) ?? readLegacySkin()) : "default";
}

export function setSelectedSkin(heroId: string, id: ArmorSkinId): ArmorSkinId {
  const choice = playableHeroSkin(heroId, id);
  const preferences = readSelected();
  preferences.set(heroId, choice);
  try { localStorage.setItem(SKIN_STORAGE_KEY, JSON.stringify(Object.fromEntries(preferences))); } catch {}
  return choice;
}

export function getSkinDef(id: ArmorSkinId = getSelectedSkin()): ArmorSkinDef {
  return ARMOR_SKINS.find((skin) => skin.id === id) ?? SIGNATURE_SKINS.find((skin) => skin.id === id) ?? ARMOR_SKINS[0];
}

export function cycleSelectedSkin(heroId?: string): ArmorSkinDef {
  const choices = getUnlockedHeroSkins(heroId);
  const index = choices.findIndex((skin) => skin.id === getSelectedSkin(heroId));
  const next = choices[(index + 1) % choices.length];
  if (heroId) {
    setSelectedSkin(heroId, next.id);
  } else {
    legacySkin = next.id === "legendary" ? "legendary" : "default";
    try { localStorage.setItem(LEGACY_KEY, legacySkin); } catch {}
  }
  return next;
}

export type HeroSkinDisplay = HeroSkinDef & {
  isSkin: boolean;
  skinId: ArmorSkinId;
  artKey: string;
  palette: Palette;
  signature?: SkinSignature;
};

export function getHeroSkinDisplay(hero: HeroDef, id: ArmorSkinId = getSelectedSkin(hero.id)): HeroSkinDisplay {
  const skinId = resolveHeroSkin(hero.id, id);
  const special = SIGNATURE_SKINS.find((entry) => entry.id === skinId);
  const skin = skinId === "legendary" ? hero.legendarySkin : special;
  const artKey = heroArtKey(hero.id, skinId);
  if (skin) {
    return {
      isSkin: true, skinId, artKey,
      name: skin.name, title: skin.title, color: skin.color, light: skin.light, dark: skin.dark,
      palette: { main: skin.color, light: skin.light, dark: skin.dark },
      signature: special?.signature,
    };
  }
  const palette = PALETTE[hero.element];
  return {
    isSkin: false, skinId, artKey, palette,
    name: "Nguyên Bản", title: hero.role, color: hero.color, light: palette.light, dark: palette.dark,
  };
}
