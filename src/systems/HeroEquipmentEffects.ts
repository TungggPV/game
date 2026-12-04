import { GROUND_Y } from "../config/constants";
import { EQUIPMENT_SETS, SET_LEGENDARY_ITEMS, equipmentSetCounts, hasBossSetEquipped, type EquipmentSet, type LegendaryRank } from "../config/equipment";
import type { Hit } from "../entities/Actor";
import type { Enemy } from "../entities/Enemy";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import type { FlowKey } from "./CombatFlow";
import { BossSetResonance } from "./BossSetResonance";
import { CampaignRelicEffects } from "./CampaignRelicEffects";
import { loadProgress } from "./progress";
import { sfx } from "./sfx";

const KEYS = Object.keys(EQUIPMENT_SETS) as EquipmentSet[];
const PALETTES = {
  forge: { main: EQUIPMENT_SETS.forge.color, light: 0xffecbb, dark: 0x942920 },
  rift: { main: EQUIPMENT_SETS.rift.color, light: 0xdaffff, dark: 0x174d9a },
  orbit: { main: EQUIPMENT_SETS.orbit.color, light: 0xffedff, dark: 0x5d29ae },
} as const;

const FISSURE = [
  { cooldown: 8, damage: 68, radius: 176, posture: 1.65 },
  { cooldown: 7, damage: 90, radius: 215, posture: 2 },
  { cooldown: 6, damage: 112, radius: 232, posture: 2.25 },
] as const;
const SHIELD = [
  { cooldown: 7, duration: 2.5, absorption: 50, hits: 1 },
  { cooldown: 6.2, duration: 3.1, absorption: 65, hits: 1 },
  { cooldown: 5.5, duration: 3.6, absorption: 75, hits: 2 },
] as const;
const ZENITH = [
  { cooldown: 7, damage: 49, radius: 115, slow: 1.2 },
  { cooldown: 6, damage: 65, radius: 144, slow: 1.6 },
  { cooldown: 5, damage: 83, radius: 156, slow: 2 },
] as const;

export class HeroEquipmentEffects {
  readonly set?: EquipmentSet;
  private readonly full: boolean;
  private readonly bossResonance?: BossSetResonance;
  private readonly campaign?: CampaignRelicEffects;
  private cooldown = 0;
  private armedFor = 0;
  private orbitSerial = 0;
  private readonly orbitKeys = new Set<FlowKey>();
  private readonly legendary = new Map<EquipmentSet, 0 | LegendaryRank>();
  private readonly legendaryCooldown = { forge: 0, rift: 0, orbit: 0 };
  private shieldFor = 0;
  private shieldHits = 0;
  private fissure?: { x: number; time: number; stage: number; wave: number; aftershock?: true };

  constructor(private readonly scene: GameScene, private readonly hero: Hero) {
    const { equipment } = loadProgress();
    const counts = equipmentSetCounts(equipment);
    this.set = scene.mode === "pk" ? undefined : KEYS.find((key) => counts[key] >= 2);
    this.full = !!this.set && counts[this.set] === 3;
    if (this.set && this.full && hasBossSetEquipped(equipment, this.set)) {
      this.bossResonance = new BossSetResonance(scene, hero, this.set);
    }
    if (scene.mode !== "pk") {
      this.campaign = new CampaignRelicEffects(scene, hero, equipment);
      for (const item of SET_LEGENDARY_ITEMS) {
        if (equipment.equipped[item.slot] === item.id) this.legendary.set(item.set, equipment.resonance[item.id] ?? 0);
      }
    }
  }

  get color() {
    if (!this.bossResonance?.status && this.campaign?.color) return this.campaign.color;
    const key = this.set ?? this.legendary.keys().next().value;
    return key ? EQUIPMENT_SETS[key].color : 0xffffff;
  }

  get bossUltimate() { return this.bossResonance?.ultimate; }

  get status() {
    const bossStatus = this.bossResonance?.status;
    if (bossStatus) return bossStatus;
    if (this.shieldFor > 0 && this.shieldHits > 0) {
      return this.legendary.get("rift") === 2 ? `KHIÊN ẢNH · ${this.shieldHits} TẦNG` : "KHIÊN ẢNH · ĐANG BẬT";
    }
    if (this.campaign?.status) return this.campaign.status;
    if (this.set === "forge") return this.cooldown > 0 ? `DƯ NHIỆT · ${Math.ceil(this.cooldown)}s` : "DƯ NHIỆT · ĐÒN NẶNG";
    if (this.set === "rift") return this.armedFor > 0 ? "DẤU PHA · ĐÁNH NGAY" : "DẤU PHA · NÉ CHUẨN";
    if (this.set === "orbit") return `VỆ TINH · ${this.orbitKeys.size}/3`;
    const key = this.legendary.keys().next().value;
    if (key) {
      const rank = this.legendary.get(key);
      const name = { forge: "HỎA TÂM", rift: "KHIÊN ẢNH", orbit: "THIÊN ĐỈNH" }[key] + (rank === 2 ? " II" : rank === 1 ? " I" : "");
      const cooldown = this.legendaryCooldown[key];
      return cooldown > 0 ? `${name} · ${Math.ceil(cooldown)}s` : `${name} · SẴN SÀNG`;
    }
    return "";
  }

  update(dt: number) {
    this.bossResonance?.update(dt);
    this.campaign?.update(dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.armedFor = Math.max(0, this.armedFor - dt);
    if (this.armedFor === 0 && this.orbitKeys.size) this.orbitKeys.clear();
    for (const key of this.legendary.keys()) this.legendaryCooldown[key] = Math.max(0, this.legendaryCooldown[key] - dt);
    this.shieldFor = Math.max(0, this.shieldFor - dt);
    if (this.hero.dead || this.scene.phase !== "fight") {
      this.fissure = undefined;
      this.shieldFor = 0;
      this.shieldHits = 0;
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
      const rank = this.legendary.get("forge") ?? 0;
      this.fissure = rank === 2 && !fissure.aftershock ? { ...fissure, time: 0.34, aftershock: true } : undefined;
      this.erupt(fissure.x, rank, !!fissure.aftershock);
    }
  }

  onDodge(attacker?: Enemy) {
    if (this.scene.phase !== "fight" || this.hero.dead) return;
    this.bossResonance?.onDodge(attacker);
    this.campaign?.onDodge();
    const h = this.hero;
    const { fx } = this.scene;
    const pal = PALETTES.rift;
    if (this.set === "rift") {
      this.armedFor = this.full ? 3.6 : 2.6;
      fx.ring(h.cx, h.cy, pal.main, 142, 360);
      fx.afterimage(h.sprite, pal.main, 0.65, 350);
      fx.label(h.x, h.y - h.bodyH - 68, "DẤU PHA", "#b5fff7");
    }
    const rank = this.legendary.get("rift");
    if (rank !== undefined && this.legendaryCooldown.rift === 0) {
      const shield = SHIELD[rank];
      this.legendaryCooldown.rift = shield.cooldown;
      this.shieldFor = shield.duration;
      this.shieldHits = shield.hits;
      fx.ring(h.cx, h.cy, pal.light, 196 + 27 * rank, 490);
      fx.ring(h.cx, h.cy, pal.main, 110, 590);
      fx.afterimage(h.sprite, pal.light, 0.58, 480);
      if (rank > 0) {
        fx.shards(h.cx, h.cy, pal, 7 + rank * 3, 460);
        fx.ring(h.cx, h.cy, pal.main, rank === 2 ? 151 : 126, 610, 0.72);
      }
      fx.label(h.x, h.y - h.bodyH - 100, rank === 2 ? "KHIÊN ẢNH SONG TẦNG" : "KHIÊN ẢNH", "#b5fff7");
      sfx.equipmentEffect("rift");
    }
  }

  mitigateDamage(damage: number) {
    damage = this.campaign?.mitigateDamage(damage) ?? damage;
    if (damage <= 0 || this.shieldFor <= 0 || this.shieldHits === 0 || this.scene.phase !== "fight") return damage;
    const rank = this.legendary.get("rift") ?? 0;
    const absorption = rank === 2 && this.shieldHits === 1 ? 45 : SHIELD[rank].absorption;
    this.shieldHits -= 1;
    if (this.shieldHits === 0) this.shieldFor = 0;
    const h = this.hero;
    const { fx } = this.scene;
    const pal = PALETTES.rift;
    fx.impactBurst(h.cx, h.cy, pal, this.shieldHits > 0 ? 1.45 : 1.1);
    if (this.shieldHits > 0) fx.ring(h.cx, h.cy, pal.light, 172, 350, 0.7);
    fx.label(h.x, h.y - h.bodyH - 96, `KHIÊN ẢNH −${absorption}%`, "#b5fff7");
    sfx.equipmentEffect("rift");
    return damage * (100 - absorption) / 100;
  }

  onHit(target: Enemy, hit: Hit) {
    if (this.hero.dead || this.scene.phase !== "fight" || hit.equipmentEffect) return;
    this.bossResonance?.onHit(target, hit);
    this.campaign?.onHit(target, hit);
    const forge = this.legendary.get("forge");
    const orbit = this.legendary.get("orbit");
    if (hit.heavy && forge !== undefined && this.legendaryCooldown.forge === 0) this.openFissure(target, forge);
    if (!this.hero.onGround && orbit !== undefined && this.legendaryCooldown.orbit === 0) this.zenith(target, orbit);
    if (this.set === "forge" && hit.heavy && this.cooldown === 0) this.heat(target);
    else if (this.set === "rift" && this.armedFor > 0) this.echo(target);
    else if (this.set === "orbit" && hit.flow && hit.flow.serial > this.orbitSerial) {
      this.orbitSerial = hit.flow.serial;
      this.armSatellite(target, hit.flow.key);
    }
  }

  bossDamageScale(target: Enemy) {
    return this.bossResonance?.damageScale(target) ?? 1;
  }

  private openFissure(enemy: Enemy, rank: 0 | LegendaryRank) {
    const { fx, waveIndex, stageIndex } = this.scene;
    this.legendaryCooldown.forge = FISSURE[rank].cooldown;
    this.fissure = { x: enemy.cx, time: 0.55, stage: stageIndex, wave: waveIndex };
    fx.groundScorch(enemy.cx, PALETTES.forge.main, 1.35 + rank * 0.2, 610);
    fx.shockRing(enemy.cx, GROUND_Y - 12, FISSURE[rank].radius + 34, PALETTES.forge.main, 550);
  }

  private erupt(x: number, rank: 0 | LegendaryRank, aftershock: boolean) {
    const { fx } = this.scene;
    const pal = PALETTES.forge;
    const { damage, radius, posture } = FISSURE[rank];
    if (aftershock) {
      fx.groundScorch(x, pal.dark, 2.0, 660);
      fx.shockRing(x, GROUND_Y - 12, 358, pal.light, 470);
      fx.ring(x, GROUND_Y - 6, pal.main, 268, 430, 0.28);
    } else {
      fx.pillar(x, pal.light, 1.35 + rank * 0.24, 1.12 + rank * 0.12, 490);
      fx.shockRing(x, GROUND_Y - 18, 290 + rank * 28, pal.main, 440);
    }
    fx.impactBurst(x, GROUND_Y - 74, pal, aftershock ? 1.35 : 1.5 + rank * 0.24);
    fx.embers(x, GROUND_Y - 46, pal, aftershock ? 15 : 20 + rank * 4, 145);
    const title = aftershock ? "DƯ CHẤN HỎA TÂM" : ["VẾT NỨT HỎA TÂM", "VẾT NỨT DUNG NHAM", "HỎA TÂM SONG CHẤN"][rank];
    fx.label(x, GROUND_Y - 173, title, "#ffdcaa");
    const h = this.hero;
    this.scene.areaHit(h, x, GROUND_Y - 72, aftershock ? 246 : radius, {
      damage: aftershock ? 46 : damage, dir: h.facing, knock: aftershock ? 92 : 160,
      heavy: true, postureMult: aftershock ? 1.25 : posture,
      color: pal.main, suppressImpactSound: true, equipmentEffect: true,
    });
    sfx.equipmentEffect("forge");
  }

  private zenith(enemy: Enemy, rank: 0 | LegendaryRank) {
    const beam = ZENITH[rank];
    this.legendaryCooldown.orbit = beam.cooldown;
    const { fx } = this.scene;
    const pal = PALETTES.orbit;
    const x = enemy.cx;
    const y = enemy.cy;
    const sky = Math.max(30, y - 300);
    fx.flashCore(x, sky, 1.12, 240);
    fx.lightning(x, sky, x, y, pal.light, 2.6 + rank * 0.5, 3, 360);
    fx.ring(x, y, pal.main, beam.radius + 49, 420);
    fx.impactBurst(x, y, pal, 1.18 + rank * 0.2);
    const title = ["TIA THIÊN ĐỈNH", "THIÊN ĐỈNH HỘI TỤ", "THIÊN ĐỈNH LIÊN KÍCH"][rank];
    fx.label(x, y - 70, title, "#dfc9ff");
    const h = this.hero;
    this.scene.areaHit(h, x, y, beam.radius, {
      damage: beam.damage, dir: h.facing, color: pal.main, status: { kind: "slow", time: beam.slow },
      suppressImpactSound: true, equipmentEffect: true,
    });
    if (rank === 2) this.chainZenith(enemy, x, y);
    sfx.equipmentEffect("orbit");
  }

  private chainZenith(primary: Enemy, x: number, y: number) {
    let nearest: Enemy | undefined;
    let reach = 315 ** 2;
    for (const enemy of this.scene.enemies) {
      if (enemy === primary || enemy.dead || enemy.invuln > 0) continue;
      const distance = (enemy.cx - x) ** 2 + (enemy.cy - y) ** 2;
      if (distance >= reach) continue;
      nearest = enemy;
      reach = distance;
    }
    if (!nearest) return;
    const { fx } = this.scene;
    const pal = PALETTES.orbit;
    fx.lightning(x, y - 25, nearest.cx, nearest.cy, pal.dark, 3.6, 2, 310);
    fx.lightning(x, y - 25, nearest.cx, nearest.cy, pal.light, 1.4, 1, 210);
    fx.impactBurst(nearest.cx, nearest.cy, pal, 1.02);
    this.scene.dealDamage(this.hero, nearest, {
      damage: 45, dir: Math.sign(nearest.cx - x) || this.hero.facing, knock: 85,
      color: pal.main, status: { kind: "slow", time: 2 },
      suppressImpactSound: true, equipmentEffect: true,
    });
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
