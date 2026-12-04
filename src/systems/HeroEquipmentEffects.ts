import { EQUIPMENT_SETS, equipmentSetCounts, type EquipmentSet } from "../config/equipment";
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

  constructor(private readonly scene: GameScene, private readonly hero: Hero) {
    const counts = equipmentSetCounts(loadProgress().equipment);
    this.set = scene.mode === "pk" ? undefined : KEYS.find((key) => counts[key] >= 2);
    this.full = !!this.set && counts[this.set] === 3;
  }

  get color() { return this.set ? EQUIPMENT_SETS[this.set].color : 0xffffff; }

  get status() {
    if (this.set === "forge") return this.cooldown > 0 ? `DƯ NHIỆT · ${Math.ceil(this.cooldown)}s` : "DƯ NHIỆT · ĐÒN NẶNG";
    if (this.set === "rift") return this.armedFor > 0 ? "DẤU PHA · ĐÁNH NGAY" : "DẤU PHA · NÉ CHUẨN";
    if (this.set === "orbit") return `VỆ TINH · ${this.orbitKeys.size}/3`;
    return "";
  }

  update(dt: number) {
    if (!this.set) return;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.armedFor = Math.max(0, this.armedFor - dt);
    if (this.armedFor === 0 && this.orbitKeys.size) this.orbitKeys.clear();
  }

  onDodge() {
    if (this.set !== "rift" || this.scene.phase !== "fight") return;
    this.armedFor = this.full ? 3.6 : 2.6;
    const h = this.hero;
    this.scene.fx.ring(h.cx, h.cy, this.color, 142, 360);
    this.scene.fx.afterimage(h.sprite, this.color, 0.65, 350);
    this.scene.fx.label(h.x, h.y - h.bodyH - 68, "DẤU PHA", "#b5fff7");
  }

  onHit(target: Enemy, hit: Hit) {
    if (!this.set || this.hero.dead || this.scene.phase !== "fight" || hit.equipmentEffect) return;
    if (this.set === "forge" && hit.heavy && this.cooldown === 0) this.heat(target);
    else if (this.set === "rift" && this.armedFor > 0) this.echo(target);
    else if (this.set === "orbit" && hit.flow && hit.flow.serial > this.orbitSerial) {
      this.orbitSerial = hit.flow.serial;
      this.armSatellite(target, hit.flow.key);
    }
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
