import Phaser from "phaser";
import { DEPTH, GROUND_Y } from "../config/constants";
import type { GameScene } from "../scenes/GameScene";
import { addImg } from "../systems/assets";
import { PALETTE } from "../systems/Fx";
import { sfx } from "../systems/sfx";
import type { Enemy } from "./Enemy";
import type { Hero } from "./Hero";

export type PropType = "crate_energy" | "crate_health" | "crate_gold" | "crate" | "barrel" | "chest" | "pylon";

type PropDef = {
  texture: string;
  w: number;
  h: number;
  hp: number;
  shadowW: number;
  shadowH: number;
  coreColor?: number;
  shardsColor: { main: number; light: number; dark: number };
};

const PROP_CONFIGS: Record<PropType, PropDef> = {
  crate_energy: {
    texture: "prop_crate",
    w: 78,
    h: 78,
    hp: 2,
    shadowW: 94,
    shadowH: 24,
    coreColor: 0x18e6ff,
    shardsColor: { main: 0x18e6ff, light: 0xbdf7ff, dark: 0x09526b },
  },
  crate_health: {
    texture: "prop_crate",
    w: 78,
    h: 78,
    hp: 2,
    shadowW: 94,
    shadowH: 24,
    coreColor: 0x34d399,
    shardsColor: { main: 0x34d399, light: 0xd1fae5, dark: 0x065f46 },
  },
  crate_gold: {
    texture: "prop_crate",
    w: 78,
    h: 78,
    hp: 2,
    shadowW: 94,
    shadowH: 24,
    coreColor: 0xfbbf24,
    shardsColor: { main: 0xfbbf24, light: 0xfef3c7, dark: 0x78350f },
  },
  crate: {
    texture: "prop_crate",
    w: 78,
    h: 78,
    hp: 2,
    shadowW: 94,
    shadowH: 24,
    coreColor: 0x38bdf8,
    shardsColor: { main: 0x8a9bb0, light: 0xdde6f0, dark: 0x334155 },
  },
  barrel: {
    texture: "prop_barrel",
    w: 54,
    h: 72,
    hp: 1,
    shadowW: 66,
    shadowH: 20,
    coreColor: 0xff5a26,
    shardsColor: { main: 0xff5a26, light: 0xffe4a0, dark: 0x7c1d12 },
  },
  chest: {
    texture: "prop_chest",
    w: 98,
    h: 78,
    hp: 3,
    shadowW: 116,
    shadowH: 26,
    coreColor: 0xc084fc,
    shardsColor: { main: 0xfbbf24, light: 0xfef3c7, dark: 0x581c87 },
  },
  pylon: {
    texture: "prop_pylon",
    w: 74,
    h: 118,
    hp: 2,
    shadowW: 92,
    shadowH: 24,
    coreColor: 0x18e6ff,
    shardsColor: { main: 0x18e6ff, light: 0xffffff, dark: 0x1a55ff },
  },
};

export class EnvironmentProp {
  readonly sprite: Phaser.GameObjects.Image;
  readonly shadow: Phaser.GameObjects.Image;
  readonly coreGlow?: Phaser.GameObjects.Image;
  private hpBarBg?: Phaser.GameObjects.Rectangle;
  private hpBarFill?: Phaser.GameObjects.Rectangle;
  readonly cfg: PropDef;
  readonly maxHp: number;
  hp: number;
  dead = false;
  private lastHitAt = 0;

  constructor(
    private scene: GameScene,
    readonly x: number,
    readonly type: PropType = "crate_energy",
  ) {
    this.cfg = PROP_CONFIGS[type] ?? PROP_CONFIGS.crate_energy;
    this.maxHp = this.cfg.hp;
    this.hp = this.maxHp;

    this.shadow = scene.add
      .image(x, GROUND_Y, "contact_shadow")
      .setDisplaySize(this.cfg.shadowW, this.cfg.shadowH)
      .setAlpha(0.8)
      .setDepth(DEPTH.shadow);

    this.sprite = addImg(scene, x, GROUND_Y, this.cfg.texture)
      .setDisplaySize(this.cfg.w, this.cfg.h)
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.shadow + 2);
    if (type === "crate_health") this.sprite.setTint(0xa7f3d0);
    else if (type === "crate_gold") this.sprite.setTint(0xfde68a);

    if (this.cfg.coreColor) {
      this.coreGlow = scene.add
        .image(x, this.cy, "core")
        .setScale(type === "pylon" ? 0.85 : 0.55)
        .setTint(this.cfg.coreColor)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(type === "pylon" ? 0.9 : 0.75)
        .setDepth(DEPTH.shadow + 3);

      scene.tweens.add({
        targets: this.coreGlow,
        scaleX: type === "pylon" ? 1.15 : 0.68,
        scaleY: type === "pylon" ? 1.15 : 0.68,
        alpha: 0.45,
        duration: 850 + Math.random() * 350,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
    }
  }

  get y() {
    return GROUND_Y;
  }

  get cy() {
    return GROUND_Y - this.cfg.h / 2;
  }

  bounds(): Phaser.Geom.Rectangle {
    return new Phaser.Geom.Rectangle(this.x - this.cfg.w / 2, GROUND_Y - this.cfg.h, this.cfg.w, this.cfg.h);
  }

  takeHit(hero: Hero): boolean {
    if (this.dead) return false;
    const now = this.scene.time.now;
    if (now - this.lastHitAt < 220) return false;
    this.lastHitAt = now;
    this.hp -= 1;

    this.sprite.setTintFill(0xffffff);
    this.scene.time.delayedCall(80, () => {
      if (!this.dead) this.sprite.clearTint();
    });

    sfx.hit();
    this.scene.fx.sparks(this.x, this.cy, this.cfg.coreColor ?? 0x18e6ff, 0.9, 8, 450);

    if (this.hp > 0) {
      this.updateHpBar();
    } else {
      this.breakProp(hero);
      return true;
    }
    return false;
  }

  private updateHpBar() {
    const barW = Math.min(48, this.cfg.w * 0.7);
    const barH = 4;
    const barY = GROUND_Y - this.cfg.h - 10;

    if (!this.hpBarBg) {
      this.hpBarBg = this.scene.add
        .rectangle(this.x, barY, barW, barH, 0x02070d, 0.8)
        .setStrokeStyle(1, 0x475569)
        .setDepth(DEPTH.shadow + 4);
    }
    if (!this.hpBarFill) {
      this.hpBarFill = this.scene.add
        .rectangle(this.x - barW / 2, barY, barW, barH - 1, this.cfg.coreColor ?? 0x18e6ff)
        .setOrigin(0, 0.5)
        .setDepth(DEPTH.shadow + 5);
    }

    const pct = Phaser.Math.Clamp(this.hp / this.maxHp, 0, 1);
    this.hpBarFill.width = (barW - 2) * pct;
  }

  breakProp(hero?: Hero) {
    if (this.dead) return;
    this.dead = true;

    this.scene.fx.shards(this.x, this.cy, this.cfg.shardsColor, 18, 650);
    this.scene.fx.smoke(this.x, this.cy, 8, 70);
    this.scene.fx.ring(this.x, this.cy, this.cfg.coreColor ?? 0x18e6ff, 80, 240, 0.25);

    if (this.type === "pylon") {
      // Tactical Arcane Overcharge Pylon: shock up to 4 nearby enemies + grant 5s Overdrive + 20 Energy
      this.scene.fx.impactBurst(this.x, this.cy, PALETTE.volt, 1.3);
      this.scene.fx.pillar(this.x, 0x18e6ff, 1.4, 1.2, 420);
      sfx.elementImpact("volt", true);
      const targets = this.scene
        .aliveEnemies()
        .filter((e) => !e.dead && Math.abs(e.x - this.x) < 420)
        .slice(0, 4);
      for (const t of targets) {
        this.scene.fx.lightning(this.x, this.cy, t.cx, t.cy, 0x18e6ff, 1.4, 2, 240);
        this.scene.dealDamage(hero, t, { damage: 75, dir: Math.sign(t.x - this.x) || 1, knock: 260, stun: 1.0, heavy: true, color: 0x18e6ff, source: hero });
      }
      if (hero && !hero.dead) {
        hero.overdriveTimer = Math.max(hero.overdriveTimer, 5.0);
        hero.gainEnergy(20);
        this.scene.combatSys.addStyle(95);
        this.scene.fx.label(hero.x, hero.y - 185, "QUÁ TẢI LÕI ĐIỆN!", "#18e6ff");
        this.scene.events.emit("toast", "Phá Trụ Năng Lượng: Quá Tải 5s + Sét Lan!");
      }
    } else {
      this.scene.dropLoot({
        isBoss: this.type === "chest",
        x: this.x,
        cy: this.cy,
      } as unknown as Enemy);
    }

    this.destroy();
  }

  destroy() {
    this.dead = true;
    this.sprite.destroy();
    this.shadow.destroy();
    this.coreGlow?.destroy();
    this.hpBarBg?.destroy();
    this.hpBarFill?.destroy();
  }
}
