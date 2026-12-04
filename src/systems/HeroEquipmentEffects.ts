import { GROUND_Y } from "../config/constants";
import { EQUIPMENT_SETS, LEGENDARY_ITEMS, equipmentSetCounts, type EquipmentSet } from "../config/equipment";
import type { Actor, Hit } from "../entities/Actor";
import type { Enemy } from "../entities/Enemy";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import type { FlowKey } from "./CombatFlow";
import { loadProgress } from "./progress";
import { sfx } from "./sfx";

const KEYS = Object.keys(EQUIPMENT_SETS) as EquipmentSet[];
const PALETTES = {
  forge: { main: EQUIPMENT_SETS.forge.color, light: 0xffecbb, dark: 0x942920 },
  rift: { main: EQUIPMENT_SETS.rift.color, light: 0xdaffff, dark: 0x174d9a },
  orbit: { main: EQUIPMENT_SETS.orbit.color, light: 0xffedff, dark: 0x5d29ae },
} as const;

export class HeroEquipmentEffects {
  readonly set?: EquipmentSet;
  private readonly full: boolean;
  private cooldown = 0;
  private armedFor = 0;
  private orbitSerial = 0;
  private readonly orbitKeys = new Set<FlowKey>();
  private readonly legendary: EquipmentSet[];
  private readonly legendaryCooldown = { forge: 0, rift: 0, orbit: 0 };
  private shieldFor = 0;
  private fissure?: { x: number; time: number; stage: number; wave: number };

  constructor(private readonly scene: GameScene, private readonly hero: Hero) {
    const { equipment } = loadProgress();
    const counts = equipmentSetCounts(equipment);
    this.set = scene.mode === "pk" ? undefined : KEYS.find((key) => counts[key] >= 2);
    this.full = !!this.set && counts[this.set] === 3;
    this.legendary = scene.mode === "pk" ? [] : LEGENDARY_ITEMS
      .filter((item) => equipment.equipped[item.slot] === item.id)
      .map((item) => item.set);
  }

  get color() {
    const key = this.set ?? this.legendary[0];
    return key ? EQUIPMENT_SETS[key].color : 0xffffff;
  }

  get status() {
    if (this.shieldFor > 0) return "KHIÊN ẢNH · ĐANG BẬT";
    if (this.set === "forge") return this.cooldown > 0 ? `DƯ NHIỆT · ${Math.ceil(this.cooldown)}s` : "DƯ NHIỆT · ĐÒN NẶNG";
    if (this.set === "rift") return this.armedFor > 0 ? "DẤU PHA · ĐÁNH NGAY" : "DẤU PHA · NÉ CHUẨN";
    if (this.set === "orbit") return `VỆ TINH · ${this.orbitKeys.size}/3`;
    const key = this.legendary[0];
    if (key) {
      const name = { forge: "HỎA TÂM", rift: "KHIÊN ẢNH", orbit: "THIÊN ĐỈNH" }[key];
      const cooldown = this.legendaryCooldown[key];
      return cooldown > 0 ? `${name} · ${Math.ceil(cooldown)}s` : `${name} · SẴN SÀNG`;
    }
    return "";
  }

  update(dt: number) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.armedFor = Math.max(0, this.armedFor - dt);
    if (this.armedFor === 0 && this.orbitKeys.size) this.orbitKeys.clear();
    for (const key of this.legendary) this.legendaryCooldown[key] = Math.max(0, this.legendaryCooldown[key] - dt);
    this.shieldFor = Math.max(0, this.shieldFor - dt);
    if (this.hero.dead || this.scene.phase !== "fight") {
      this.fissure = undefined;
      this.shieldFor = 0;
      return;
    }
    const fissure = this.fissure;
    if (!fissure) return;
    if (fissure.stage !== this.scene.stageIndex || fissure.wave !== this.scene.waveIndex) {
      this.fissure = undefined;
      return;
    }
    fissure.time -= dt;
    if (fissure.time <= 0) {
      this.fissure = undefined;
      this.erupt(fissure.x);
    }
  }

  onDodge() {
    if (this.scene.phase !== "fight" || this.hero.dead) return;
    const h = this.hero;
    const { fx } = this.scene;
    const pal = PALETTES.rift;
    if (this.set === "rift") {
      this.armedFor = this.full ? 3.6 : 2.6;
      fx.ring(h.cx, h.cy, pal.main, 142, 360);
      fx.afterimage(h.sprite, pal.main, 0.65, 350);
      fx.label(h.x, h.y - h.bodyH - 68, "DẤU PHA", "#b5fff7");
    }
    if (this.legendary.includes("rift") && this.legendaryCooldown.rift === 0) {
      this.legendaryCooldown.rift = 7;
      this.shieldFor = 2.5;
      fx.ring(h.cx, h.cy, pal.light, 196, 490);
      fx.ring(h.cx, h.cy, pal.main, 110, 590);
      fx.afterimage(h.sprite, pal.light, 0.58, 480);
      fx.label(h.x, h.y - h.bodyH - 100, "KHIÊN ẢNH", "#b5fff7");
      sfx.equipmentEffect("rift");
    }
  }

  mitigateDamage(damage: number) {
    if (damage <= 0 || this.shieldFor <= 0 || this.scene.phase !== "fight") return damage;
    this.shieldFor = 0;
    const h = this.hero;
    const { fx } = this.scene;
    fx.impactBurst(h.cx, h.cy, PALETTES.rift, 1.1);
    fx.label(h.x, h.y - h.bodyH - 96, "KHIÊN ẢNH −50%", "#b5fff7");
    sfx.equipmentEffect("rift");
    return damage * 0.5;
  }

  onHit(target: Enemy, hit: Hit) {
    if (this.hero.dead || this.scene.phase !== "fight" || hit.equipmentEffect) return;
    if (hit.heavy && this.legendary.includes("forge") && this.legendaryCooldown.forge === 0) this.openFissure(target);
    if (!this.hero.onGround && this.legendary.includes("orbit") && this.legendaryCooldown.orbit === 0) this.zenith(target);
    if (this.set === "forge" && hit.heavy && this.cooldown === 0) this.heat(target);
    else if (this.set === "rift" && this.armedFor > 0) this.echo(target);
    else if (this.set === "orbit" && hit.flow && hit.flow.serial > this.orbitSerial) {
      this.orbitSerial = hit.flow.serial;
      this.armSatellite(target, hit.flow.key);
    }
  }

  private openFissure(enemy: Enemy) {
    const { fx, waveIndex, stageIndex } = this.scene;
    this.legendaryCooldown.forge = 8;
    this.fissure = { x: enemy.cx, time: 0.55, stage: stageIndex, wave: waveIndex };
    fx.groundScorch(enemy.cx, PALETTES.forge.main, 1.35, 610);
    fx.shockRing(enemy.cx, GROUND_Y - 12, 210, PALETTES.forge.main, 550);
  }

  private erupt(x: number) {
    const { fx } = this.scene;
    const pal = PALETTES.forge;
    fx.pillar(x, pal.light, 1.35, 1.12, 490);
    fx.shockRing(x, GROUND_Y - 18, 290, pal.main, 440);
    fx.impactBurst(x, GROUND_Y - 74, pal, 1.5);
    fx.embers(x, GROUND_Y - 46, pal, 20, 145);
    fx.label(x, GROUND_Y - 173, "VẾT NỨT HỎA TÂM", "#ffdcaa");
    const h = this.hero;
    this.scene.areaHit(h, x, GROUND_Y - 72, 176, {
      damage: 68, dir: h.facing, knock: 160, heavy: true, postureMult: 1.65,
      color: pal.main, suppressImpactSound: true, equipmentEffect: true,
    });
    sfx.equipmentEffect("forge");
  }

  private zenith(enemy: Enemy) {
    this.legendaryCooldown.orbit = 7;
    const { fx } = this.scene;
    const pal = PALETTES.orbit;
    const x = enemy.cx;
    const y = enemy.cy;
    const sky = Math.max(30, y - 300);
    fx.flashCore(x, sky, 1.12, 240);
    fx.lightning(x, sky, x, y, pal.light, 2.6, 3, 360);
    fx.ring(x, y, pal.main, 164, 420);
    fx.impactBurst(x, y, pal, 1.18);
    fx.label(x, y - 70, "TIA THIÊN ĐỈNH", "#dfc9ff");
    const h = this.hero;
    this.scene.areaHit(h, x, y, 115, {
      damage: 49, dir: h.facing, color: pal.main, status: { kind: "slow", time: 1.2 },
      suppressImpactSound: true, equipmentEffect: true,
    });
    sfx.equipmentEffect("orbit");
  }

  private pulse(enemy: Enemy, damage: number, radius: number, set: EquipmentSet) {
    const h = this.hero;
    this.scene.areaHit(h, enemy.cx, enemy.cy, radius, {
      damage, dir: h.facing, knock: 115, color: EQUIPMENT_SETS[set].color,
      suppressImpactSound: true, equipmentEffect: true,
    });
    this.scene.combatSys.addStyle(this.full ? 52 : 34, `gear-${set}`);
    sfx.equipmentEffect(set);
  }

  private heat(enemy: Enemy) {
    this.cooldown = 5;
    const { fx } = this.scene;
    const radius = this.full ? 186 : 130;
    const pal = PALETTES.forge;
    fx.groundScorch(enemy.x, pal.main, this.full ? 1.4 : 0.9, 580);
    fx.shockRing(enemy.x, enemy.y - 16, radius * 1.4, pal.main, 390);
    fx.embers(enemy.cx, enemy.cy, pal, 15, 66);
    fx.label(enemy.x, enemy.cy - 55, "DƯ NHIỆT", "#ffcc94");
    this.pulse(enemy, this.full ? 52 : 32, radius, "forge");
  }

  private echo(enemy: Enemy) {
    this.armedFor = 0;
    const { fx } = this.scene;
    const h = this.hero;
    const pal = PALETTES.rift;
    fx.lightning(h.cx, h.cy, enemy.cx, enemy.cy, pal.light, 1.7, 2, 270);
    fx.shards(enemy.cx, enemy.cy, pal, 11, 430);
    fx.label(enemy.x, enemy.cy - 57, "DỘI PHA", "#aafff0");
    if (!enemy.dead) this.scene.combatSys.damagePosture(enemy, this.full ? 66 : 40);
    h.gainEnergy(this.full ? 12 : 7);
    this.pulse(enemy, this.full ? 40 : 23, this.full ? 136 : 94, "rift");
  }

  private armSatellite(enemy: Enemy, key: FlowKey) {
    if (this.orbitKeys.has(key)) return;
    if (this.orbitKeys.size === 0) this.armedFor = 6;
    this.orbitKeys.add(key);
    const { fx } = this.scene;
    const pal = PALETTES.orbit;
    if (this.orbitKeys.size < 3) {
      fx.ring(this.hero.cx, this.hero.cy, pal.main, 75 + 16 * this.orbitKeys.size, 220, 0.76);
      return;
    }
    this.orbitKeys.clear();
    this.armedFor = 0;
    const cy = Math.max(36, enemy.cy - 130);
    for (const shift of [-82, 0, 82]) {
      const x = enemy.cx + shift;
      fx.flashCore(x, cy, 0.85, 155);
      fx.lightning(x, cy, enemy.cx, enemy.cy, pal.main, 1.25, 1, 230);
    }
    fx.impactBurst(enemy.cx, enemy.cy, pal, this.full ? 1.28 : 0.88);
    fx.label(enemy.x, enemy.cy - 65, "CHÙM HỘI TỤ", "#dfc9ff");
    this.pulse(enemy, this.full ? 64 : 42, this.full ? 182 : 128, "orbit");
  }
}
