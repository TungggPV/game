import type Phaser from "phaser";
import { FONT, GAME_WIDTH, hex } from "../config/constants";
import { heroById } from "../config/heroes";
import type { Hero } from "../entities/Hero";
import { calculateSynergies, CORE_FAMILIES, CORE_RANK_LABEL, coreArtKey, coreRankText, nextCoreRank, RARITY_COLORS, SYNERGY_EFFECTS, type ArmorCore, type CoreLoadoutEntry } from "../systems/armorCores";
import { Button, text } from "./widgets";

export function buildCoreDraftCards(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  entries: readonly (ArmorCore | CoreLoadoutEntry)[],
  heroes: readonly Hero[],
  pick: (core: ArmorCore) => void,
) {
  const center = GAME_WIDTH / 2;
  const buttons = entries.map((entry, index) => {
    const core = "core" in entry ? entry.core : entry;
    const rank = "core" in entry ? entry.rank : undefined;
    const next = rank && nextCoreRank(rank);
    const x = center + (index - (entries.length - 1) / 2) * 374;
    const family = CORE_FAMILIES[core.tags[0]];
    const rarity = RARITY_COLORS[core.rarity];
    const accent = next === 3 ? 0xffda91 : rarity.main;
    const card = new Button(scene, x, 418, 346, 445, "", () => pick(core), accent, true);
    const artKey = coreArtKey(core);
    const key = scene.textures.exists(artKey) ? artKey : "item_chip";
    const art = scene.add.image(0, -100, key);
    art.setScale(209 / Math.max(art.width, art.height));
    const frame = scene.add.graphics();
    frame.fillStyle(0x040c18, 0.74).fillRect(-158, -212, 316, 222);
    frame.lineStyle(1, accent, 0.54).lineBetween(-158, 8, 158, 8);
    frame.lineStyle(2, family.color, 0.76).lineBetween(-158, 8, -98, 8);
    frame.lineBetween(98, 8, 158, 8);
    card.add([frame, art]);
    const top = next && rank ? `CẤP ${CORE_RANK_LABEL[rank]} → ${CORE_RANK_LABEL[next]}` : core.signature ? "LÕI RIÊNG" : rarity.label;
    const tag = core.signature
      ? `${heroById(core.signature.heroId).name}  ·  ${core.signature.slot === "skill1" ? "K" : "L"}`
      : core.tags.map((value) => CORE_FAMILIES[value].name).join("  ·  ");
    card.add([
      text(scene, -147, -201, top, 12, hex(accent), "900").setLetterSpacing(1.15),
      text(scene, 147, -201, String(index + 1), 15, "#bed4e4", "800").setOrigin(1, 0),
      text(scene, 0, 26, core.name, 23, "#ffffff", "900").setOrigin(0.5),
      text(scene, 0, 59, tag, 14, hex(family.color), "800").setOrigin(0.5),
      scene.add.text(0, 84, coreRankText(core, next || 1), {
        fontFamily: FONT, fontSize: "16px", color: "#e3edf5", align: "center", lineSpacing: 3,
        wordWrap: { width: 302, useAdvancedWrap: true },
      }).setOrigin(0.5, 0),
    ]);
    const owner = heroes.find((hero) => core.signature?.heroId === hero.def.id) ?? heroes[0];
    const counts = calculateSynergies(owner.equippedCores);
    const newTag = core.tags.find((tag) => counts[tag] === 1 || counts[tag] === 3);
    const synergy = newTag
      ? `Mở cộng hưởng ${CORE_FAMILIES[newTag].name}\n${SYNERGY_EFFECTS[newTag][counts[newTag] === 1 ? 2 : 4]}`
      : core.tags.map((tag) => `${CORE_FAMILIES[tag].name}  ${counts[tag]} → ${counts[tag] + 1}`).join("   ·   ");
    const preview = next === 2 ? `Cấp III · ${coreRankText(core, 3)}` : next === 3 ? "THỨC TỈNH · CẤP TỐI ĐA" : synergy;
    card.add(scene.add.text(0, 179, preview, {
      fontFamily: FONT, fontSize: "13px", color: newTag || next ? "#ffe3a7" : "#a8bbcb",
      fontStyle: newTag || next ? "800" : "600", align: "center", wordWrap: { width: 304, useAdvancedWrap: true },
    }).setOrigin(0.5));
    return card;
  });
  root.add(buttons);
  return buttons;
}
