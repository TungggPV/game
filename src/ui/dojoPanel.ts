import type Phaser from "phaser";
import { hex } from "../config/constants";
import { heroById, SIGNATURE_SKINS, type ArmorSkinId } from "../config/heroes";
import { addImg, hasTex, heroArtKey } from "../systems/assets";
import { Button, text } from "./widgets";

export type DojoDrill = "combo" | "aerial" | "range" | "dodge" | "movement";
export const DOJO_DRILLS = [
  { id: "combo", name: "Cận chiến", accent: 0x87ecef, heroX: 465, dummyX: 595, attacks: false },
  { id: "aerial", name: "Trên không", accent: 0xffd19b, heroX: 432, dummyX: 572, attacks: false },
  { id: "range", name: "Tầm xa", accent: 0x9fb9ff, heroX: 330, dummyX: 840, attacks: false },
  { id: "dodge", name: "Phản xạ né", accent: 0xffb380, heroX: 465, dummyX: 570, attacks: true },
  { id: "movement", name: "Di chuyển", accent: 0xa6d6ff, heroX: 520, dummyX: 930, attacks: false },
] as const;

export class DojoPanel {
  private readonly heroes: Button[];
  private readonly drills: Button[];

  constructor(
    scene: Phaser.Scene,
    selectHero: (index: number) => void,
    selectDrill: (drill: DojoDrill) => void,
    reset: () => void,
  ) {
    scene.add.rectangle(640, 676, 818, 66, 0x090e18, 0.94).setStrokeStyle(1, 0x354552).setDepth(140);
    this.heroes = SIGNATURE_SKINS.map((skin, index) => {
      const hero = heroById(skin.heroId);
      const x = 365 + index * 275;
      const button = new Button(scene, x, 676, 256, 52, "", () => selectHero(index), skin.color, true).setDepth(150);
      const key = heroArtKey(hero.id, skin.id);
      const portrait = addImg(scene, -93, 0, hasTex(scene, key) ? key : heroArtKey(hero.id));
      portrait.setScale(Math.min(44 / portrait.width, 46 / portrait.height));
      const name = text(scene, -61, -10, hero.name, 14, "#f1f8fb", "900").setOrigin(0, 0.5).setStroke("#02070d", 0);
      const label = text(scene, -61, 10, skin.name, 11, hex(skin.light), "700").setOrigin(0, 0.5).setStroke("#02070d", 0);
      const shortcut = text(scene, 107, 0, String(index + 1), 12, hex(skin.color), "900").setOrigin(0.5);
      button.add([portrait, name, label, scene.add.rectangle(107, 0, 24, 23, 0x091522).setStrokeStyle(1, skin.color, 0.5), shortcut]);
      return button;
    });
    this.drills = DOJO_DRILLS.map((drill, index) =>
      new Button(scene, 364 + index * 153, 210, 143, 30, drill.name, () => selectDrill(drill.id), drill.accent, true),
    );
    new Button(scene, 1154, 676, 180, 42, "Đặt lại lượt · R", reset, 0x7af3f1, true).setDepth(150);
  }

  select(heroId: string, skinId: ArmorSkinId, drillId: DojoDrill) {
    this.heroes.forEach((button, index) => {
      const skin = SIGNATURE_SKINS[index];
      button.setSelected(skin.heroId === heroId && skin.id === skinId);
    });
    this.drills.forEach((button, index) => button.setSelected(DOJO_DRILLS[index].id === drillId));
  }
}
