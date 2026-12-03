import type Phaser from "phaser";
import { FONT, GAME_WIDTH, hex } from "../config/constants";
import { STAGES } from "../config/content";
import { EXPEDITION_LENGTH, EXPEDITION_COLOR } from "../config/expedition";
import type { ExpeditionRun } from "../systems/ExpeditionRun";
import { isMobileUi } from "../systems/controls";
import { Button, text } from "./widgets";

export function buildExpeditionRoute(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  run: ExpeditionRun,
  coinCount: number,
  choose: (id: string) => void,
) {
  const center = GAME_WIDTH / 2;
  root.add(scene.add.rectangle(center, 97, 1030, 136, 0x080f1b, 0.96).setStrokeStyle(1, EXPEDITION_COLOR, 0.36));
  root.add(text(scene, center, 41, "BẢN ĐỒ BIÊN GIỚI", 38, "#fff4e7", "900").setOrigin(0.5, 0));
  root.add(text(scene, center, 99, `Đã vượt ${run.cleared}/${EXPEDITION_LENGTH} chặng  ·  Xu mang theo ${coinCount}`, 16, "#efcba5", "800").setOrigin(0.5));
  for (let i = 0; i < EXPEDITION_LENGTH; i += 1) {
    const x = center - 252 + i * 168;
    const sector = run.history[i];
    const active = i === run.cleared;
    if (i > 0) root.add(scene.add.rectangle(x - 84, 137, 20, 1, EXPEDITION_COLOR, 0.38));
    root.add(scene.add.rectangle(x, 137, 147, 33, sector ? 0x122a2c : 0x111724, 1)
      .setStrokeStyle(1, sector?.color ?? EXPEDITION_COLOR, sector || active ? 0.64 : 0.20));
    root.add(text(scene, x, 137, sector?.name ?? (active ? "Chọn chặng kế" : `Chặng ${i + 1}`),
      11, sector ? "#e2f4ed" : active ? "#ffe3b9" : "#a6b7c8", "800").setOrigin(0.5));
  }
  const cards = run.choices.map((sector, index) => {
    const x = center + (index - (run.choices.length - 1) / 2) * 369;
    const card = new Button(scene, x, 378, 343, 344, "", () => choose(sector.id), sector.color, true);
    const custom = sector.id === "crown" && scene.textures.exists("frontier_vista");
    const tex = custom ? "frontier_vista" : STAGES[sector.stageIndex].background;
    const art = scene.add.image(0, 0, tex);
    const scale = Math.max(319 / art.width, 137 / art.height);
    const cropW = 319 / scale;
    const cropH = 137 / scale;
    const cx = (art.width - cropW) / 2;
    const cy = (art.height - cropH) * 0.43;
    art.setOrigin(0).setPosition(-159.5 - cx * scale, -159 - cy * scale).setCrop(cx, cy, cropW, cropH).setScale(scale);
    card.add([
      art,
      scene.add.rectangle(0, -90.5, 319, 137, 0x050a15, 0.2),
      scene.add.rectangle(0, -22, 319, 2, sector.color, 0.78),
      text(scene, 143, -146, String(index + 1), 14, "#eff2fa", "900").setOrigin(1, 0),
      text(scene, 0, 4, sector.name, 22, "#f4f9ff", "900").setOrigin(0.5),
      scene.add.text(0, 44, sector.summary, {
        fontFamily: FONT, fontSize: "16px", color: "#cbdae6", align: "center", lineSpacing: 4,
        wordWrap: { width: 290, useAdvancedWrap: true },
      }).setOrigin(0.5, 0),
      text(scene, 0, 133, `+${sector.coins} xu qua chặng`, 15, hex(sector.color), "900").setOrigin(0.5),
    ]);
    return card;
  });
  if (run.canWithdraw) {
    cards.push(new Button(scene, center, 600, 350, 45, `Chốt chuyến · Nhận ${coinCount} xu`, () => choose("withdraw"), EXPEDITION_COLOR, true));
  }
  root.add(cards);
  const touch = isMobileUi();
  root.add(text(scene, center, 675, touch ? "Chạm vào tuyến để tiếp tục" : "1–3 chọn tuyến  ·  A/D và Enter để xác nhận", 14, "#aebfcf", "700").setOrigin(0.5));
  return cards;
}
