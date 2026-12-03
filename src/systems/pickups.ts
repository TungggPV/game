import Phaser from "phaser";
import { DEPTH, GROUND_Y, hex } from "../config/constants";
import type { Enemy } from "../entities/Enemy";
import type { GameScene } from "../scenes/GameScene";
import { addImg } from "./assets";
import { sfx } from "./sfx";

type PickupKind = "health" | "energy" | "coin";

const LOOT_STYLE: Record<PickupKind, { color: number; key: string; size: number; shadow: number; label: string }> = {
  health: { color: 0x8bf4bc, key: "item_health", size: 45, shadow: 34, label: "+45 HP" },
  energy: { color: 0x85eafa, key: "item_energy", size: 49, shadow: 28, label: "+30 NL" },
  coin: { color: 0xffc276, key: "item_coin", size: 37, shadow: 28, label: "+1 XU" },
};

export type Pickup = {
  kind: PickupKind;
  img: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
  locator: Phaser.GameObjects.Image;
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
      const style = LOOT_STYLE[p.kind];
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

      const widthPulse = resting && p.kind === "coin" ? 0.82 + 0.18 * pulse : 1;
      p.img.setPosition(p.x, currentY)
        .setScale(p.scale * widthPulse, p.scale)
        .setRotation(resting ? Math.sin(beat) * 0.075 : p.vy * 0.0004)
        .setAlpha(alpha);
      p.glow.setPosition(p.x, currentY).setAlpha((0.19 + 0.18 * pulse) * alpha);
      p.locator.setAlpha((resting ? 0.28 + pulse * 0.16 : 0.11) * alpha);

      const hFromGround = Math.max(0, GROUND_Y - currentY);
      const sFactor = Math.max(0.35, 1 - hFromGround / 220);
      p.shadow.setDisplaySize(style.shadow * sFactor, 10 * sFactor).setAlpha(0.75 * sFactor * alpha);

      const hero = this.scene.heroes.find((h) => !h.dead && Math.abs(h.x - p.x) < 60 && Math.abs(h.y - 60 - currentY) < 110);
      if (hero && resting) {
        p.life = -1;
        sfx.pickup(p.kind);
        if (p.kind === "health") {
          hero.heal(45);
        } else if (p.kind === "energy") {
          hero.gainEnergy(30);
        } else {
          this.scene.score += 50;
          hero.score += 50;
          this.scene.pendingCoins += 1;
        }
        this.scene.fx.label(hero.x, hero.y - 170, style.label, hex(style.color));
        this.scene.fx.ring(p.x, currentY, style.color, 50, 260, 0.45);
        this.scene.fx.embers(p.x, currentY, { main: style.color, light: 0xffffff, dark: style.color }, 7, 16);
      }
      if (p.life <= 0) this.destroyPickup(p);
    }
    this.pickups = this.pickups.filter((p) => p.life > 0);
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
  }

  dropLoot(enemy: Enemy) {
    const drops: Pickup["kind"][] = ["coin"];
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
    drops.forEach((kind, i) => {
      const x = Phaser.Math.Clamp(enemy.x + (i - drops.length / 2) * 40, this.scene.arenaMin + 40, this.scene.arenaMax - 40);
      const y = Math.min(enemy.cy, GROUND_Y - 40);
      const style = LOOT_STYLE[kind];
      const img = addImg(this.scene, x, y, style.key).setDepth(DEPTH.projectile);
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
      this.pickups.push({
        kind,
        img,
        glow,
        shadow,
        locator,
        scale,
        x,
        y,
        vy: -420 - Math.random() * 200,
        life: 12,
      });
    });
  }
}
