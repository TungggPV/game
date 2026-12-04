import Phaser from "phaser";
import { DEPTH, FONT, GROUND_Y, hex } from "../config/constants";
import { EQUIPMENT_MATERIALS, EQUIPMENT_RARITIES, type BossMaterial } from "../config/equipment";
import { rollEquipmentLoot, type EquipmentDrop, type LootSource } from "../config/equipmentLoot";
import type { Enemy } from "../entities/Enemy";
import type { GameScene } from "../scenes/GameScene";
import { addImg } from "./assets";
import { grantEquipmentLoot } from "./progress";
import { sfx } from "./sfx";

type PickupKind = "health" | "energy" | "coin";
type PickupReward = { kind: PickupKind } | EquipmentDrop;
type LootStyle = { color: number; key: string; size: number; shadow: number; label: string };
const isBossPart = (drop: PickupReward) => drop.kind === "material" && drop.material !== "alloy" && drop.material !== "prism";

const LOOT_STYLE: Record<PickupKind, LootStyle> = {
  health: { color: 0x8bf4bc, key: "item_health", size: 45, shadow: 34, label: "+45 HP" },
  energy: { color: 0x85eafa, key: "item_energy", size: 49, shadow: 28, label: "+30 NL" },
  coin: { color: 0xffc276, key: "item_coin", size: 37, shadow: 28, label: "+1 XU" },
};

export type Pickup = {
  reward: PickupReward;
  style: LootStyle;
  img: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
  locator: Phaser.GameObjects.Image;
  beam?: Phaser.GameObjects.Image;
  badge?: Phaser.GameObjects.Text;
  scale: number;
  x: number;
  y: number;
  vy: number;
  life: number;
};

export class PickupSystem {
  pickups: Pickup[] = [];

  constructor(private scene: GameScene) {}

  update(dt: number) {
    const timeNow = this.scene.time.now;
    for (const p of this.pickups) {
      const { style, reward } = p;
      p.life -= dt;
      p.vy += 1800 * dt;
      const restY = GROUND_Y - 22;
      p.y = Math.min(restY, p.y + p.vy * dt);
      if (p.y >= restY) p.vy = 0;

      const resting = p.vy === 0;
      const beat = timeNow / 260 + p.x;
      const pulse = (Math.sin(beat) + 1) / 2;
      const bob = resting ? Math.sin(timeNow / 220 + p.x) * 4.5 : 0;
      const currentY = p.y + bob;
      const alpha = p.life >= 2 ? 1 : Math.max(0, p.life) / 2 * (0.7 + pulse * 0.3);

      const widthPulse = resting && reward.kind === "coin" ? 0.82 + 0.18 * pulse : 1;
      p.img.setPosition(p.x, currentY)
        .setScale(p.scale * widthPulse, p.scale)
        .setRotation(resting ? Math.sin(beat) * 0.075 : p.vy * 0.0004)
        .setAlpha(alpha);
      p.glow.setPosition(p.x, currentY).setAlpha((0.19 + 0.18 * pulse) * alpha);
      p.locator.setAlpha((resting ? 0.28 + pulse * 0.16 : 0.11) * alpha);
      p.beam?.setAlpha((0.22 + pulse * 0.25) * alpha);
      p.badge?.setPosition(p.x, currentY - 35).setAlpha(alpha);

      const hFromGround = Math.max(0, GROUND_Y - currentY);
      const sFactor = Math.max(0.35, 1 - hFromGround / 220);
      p.shadow.setDisplaySize(style.shadow * sFactor, 10 * sFactor).setAlpha(0.75 * sFactor * alpha);

      const hero = this.scene.heroes.find((h) => !h.dead && Math.abs(h.x - p.x) < 60 && Math.abs(h.y - 60 - currentY) < 110);
      const fieldDrop = reward.kind === "gear" || reward.kind === "material";
      if (hero && resting && p.life > 0 && (!fieldDrop || this.scene.phase !== "over")) {
        p.life = -1;
        let label = style.label;
        if (fieldDrop) {
          label = grantEquipmentLoot([reward])[0].label;
          sfx.equipmentLoot(reward.kind === "gear" ? EQUIPMENT_RARITIES[reward.rarity].rank : isBossPart(reward) ? 3 : 0);
        } else if (reward.kind === "health") {
          sfx.pickup(reward.kind);
          hero.heal(45);
        } else if (reward.kind === "energy") {
          sfx.pickup(reward.kind);
          hero.gainEnergy(30);
        } else {
          sfx.pickup(reward.kind);
          this.scene.score += 50;
          hero.score += 50;
          this.scene.pendingCoins += 1;
        }
        this.scene.fx.label(hero.x, hero.y - (fieldDrop ? 198 : 170), label, hex(style.color));
        this.scene.fx.ring(p.x, currentY, style.color, 50, 260, 0.45);
        this.scene.fx.embers(p.x, currentY, { main: style.color, light: 0xffffff, dark: style.color }, 7, 16);
      }
      if (p.life <= 0) this.destroyPickup(p);
    }
    this.pickups = this.pickups.filter((p) => p.life > 0);
  }

  collectFieldLoot() {
    const drops: EquipmentDrop[] = [];
    for (const pickup of this.pickups) {
      if (pickup.reward.kind !== "gear" && pickup.reward.kind !== "material") continue;
      drops.push(pickup.reward);
      this.destroyPickup(pickup);
    }
    if (!drops.length) return;
    this.pickups = this.pickups.filter(({ reward }) => reward.kind !== "gear" && reward.kind !== "material");
    const reports = grantEquipmentLoot(drops);
    const finds = drops.filter((drop) => drop.kind === "gear").length;
    const notable = reports[drops.findIndex((drop) => drop.kind === "gear")];
    const bossParts = reports.filter((_, index) => isBossPart(drops[index])).map(({ label }) => label);
    const labels = notable ? [notable.label, ...bossParts] : reports.map(({ label }) => label);
    if (finds > 1) labels.push(`+${finds - 1} món khác`);
    const text = labels.join(" · ");
    this.scene.events.emit("toast", `Thu gom · ${text}`);
    sfx.equipmentLoot(drops.reduce((rank, drop) => drop.kind === "gear" ? Math.max(rank, EQUIPMENT_RARITIES[drop.rarity].rank) : rank, 0));
  }

  clear() {
    this.pickups.forEach((p) => this.destroyPickup(p));
    this.pickups = [];
  }

  private destroyPickup(p: Pickup) {
    p.img.destroy();
    p.glow.destroy();
    p.shadow.destroy();
    p.locator.destroy();
    p.beam?.destroy();
    p.badge?.destroy();
  }

  dropLoot(enemy: Enemy) {
    const drops: PickupKind[] = ["coin"];
    const r = Math.random();
    const canHeal = this.scene.activeModifier !== "no_heal";
    if (enemy.isBoss) {
      if (canHeal) drops.push("health");
      drops.push("energy", "coin", "coin");
    } else if (r < 0.22 && canHeal) {
      drops.push("health");
    } else if (r < 0.5) {
      drops.push("energy");
    }
    drops.forEach((kind, i) => this.spawn(enemy.x + (i - drops.length / 2) * 40, enemy.cy, { kind }, LOOT_STYLE[kind]));
  }

  dropEquipment(enemy: Enemy, source: LootSource, bossPart?: BossMaterial) {
    const drops = rollEquipmentLoot(source, Math.random, bossPart);
    drops.forEach((drop, i) => {
      const gear = drop.kind === "gear";
      const data = gear ? EQUIPMENT_RARITIES[drop.rarity] : EQUIPMENT_MATERIALS[drop.material];
      const special = isBossPart(drop);
      const style = gear
        ? { color: data.color, key: `core_card_${drop.item.icon}`, size: 55, shadow: 42, label: EQUIPMENT_RARITIES[drop.rarity].label }
        : { color: data.color, key: EQUIPMENT_MATERIALS[drop.material].texture, size: special ? 51 : 38,
          shadow: special ? 36 : 26, label: special ? `${EQUIPMENT_MATERIALS[drop.material].name} ×${drop.amount}` : `×${drop.amount}` };
      const distance = gear ? 32 : special ? -88 : 93 + 47 * i;
      const side = enemy.x > (this.scene.arenaMin + this.scene.arenaMax) / 2 ? -1 : 1;
      const pickup = this.spawn(enemy.x + distance * side, enemy.cy, drop, style);
      if (special || (gear && EQUIPMENT_RARITIES[drop.rarity].rank >= 2)) {
        this.scene.fx.pillar(pickup.x, style.color, 0.7, 0.76, 440);
      }
    });
  }

  private spawn(worldX: number, worldY: number, reward: PickupReward, style: LootStyle) {
    const x = Phaser.Math.Clamp(worldX, this.scene.arenaMin + 40, this.scene.arenaMax - 40);
    const y = Math.min(worldY, GROUND_Y - 40);
    const gear = reward.kind === "gear";
    const fieldDrop = gear || reward.kind === "material";
    const img = addImg(this.scene, x, y, style.key).setDepth(fieldDrop ? DEPTH.projectile + 2 : DEPTH.projectile);
    const scale = style.size / img.height;
    img.setScale(scale);
    const glow = this.scene.add.image(x, y, "glow")
        .setDisplaySize(style.size * 1.7, style.size * 1.5)
        .setTint(style.color)
        .setAlpha(0.18)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(DEPTH.projectile - 1);
    const shadow = this.scene.add.image(x, GROUND_Y, "contact_shadow")
        .setDisplaySize(style.shadow, 10)
        .setDepth(DEPTH.shadow);
    const locator = this.scene.add.image(x, GROUND_Y + 5, "ring")
        .setDisplaySize(style.shadow * 1.8, 16)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(style.color)
        .setAlpha(0.18)
        .setDepth(DEPTH.shadow + 1);
    const beam = gear || isBossPart(reward) ? this.scene.add.image(x, GROUND_Y - 62, "glow")
      .setDisplaySize(32, 153).setTint(style.color).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.projectile - 1) : undefined;
    const badge = fieldDrop ? this.scene.add.text(x, y - 35, style.label, {
      fontFamily: FONT, fontStyle: "900", fontSize: gear ? "17px" : "14px",
      color: hex(style.color), stroke: "#06101c", strokeThickness: 3,
    }).setOrigin(0.5).setDepth(DEPTH.text) : undefined;
    const pickup: Pickup = { reward, style, img, glow, shadow, locator, beam, badge, scale,
      x, y, vy: -420 - Math.random() * 200, life: fieldDrop ? Infinity : 12 };
    this.pickups.push(pickup);
    return pickup;
  }
}
