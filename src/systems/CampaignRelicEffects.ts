import { CAMPAIGN_BOSSES, type CampaignBossId } from "../config/campaignBosses";
import { hex } from "../config/constants";
import { CAMPAIGN_GEAR_EFFECTS, CAMPAIGN_LEGENDARY_ITEMS, type Equipment, type LegendaryRank } from "../config/equipment";
import type { Hit } from "../entities/Actor";
import type { Enemy } from "../entities/Enemy";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import { sfx } from "./sfx";

type Rank = 0 | LegendaryRank;
type Effect = { rank: Rank; remaining: number };
type Mark = { key: "K" | "L"; remaining: number };
type Vent = { x: number; delay: number; rank: Rank };

export class CampaignRelicEffects {
  private readonly effects = new Map<CampaignBossId, Effect>();
  private readonly marks = new Map<Enemy, Mark>();
  private vents: Vent[] = [];
  private shieldFor = 0;
  private shown?: CampaignBossId;

  constructor(private readonly scene: GameScene, private readonly hero: Hero, equipment: Equipment) {
    for (const item of CAMPAIGN_LEGENDARY_ITEMS) {
      if (equipment.equipped[item.slot] === item.id) {
        this.effects.set(item.craft.bossPart, { rank: equipment.resonance[item.id] ?? 0, remaining: 0 });
      }
    }
    this.shown = this.effects.keys().next().value;
  }

  get color() { return this.shown && CAMPAIGN_BOSSES[this.shown].palette.main; }

  get status() {
    const id = this.shown;
    if (!id) return "";
    if (this.shieldFor > 0) return "PHẢN ÁP · ĐANG BẬT";
    const { remaining } = this.effects.get(id)!;
    return `${CAMPAIGN_GEAR_EFFECTS[id].hud} · ${remaining > 0 ? Math.ceil(remaining) + "s" : "SẴN SÀNG"}`;
  }

  private ready(id: CampaignBossId) {
    const effect = this.effects.get(id);
    return effect?.remaining === 0 ? effect : undefined;
  }

  private activate(id: CampaignBossId, effect: Effect) {
    this.shown = id;
    effect.remaining = CAMPAIGN_GEAR_EFFECTS[id].cooldown[effect.rank];
    sfx.campaignGear(id);
  }

  update(dt: number) {
    if (!this.effects.size) return;
    for (const effect of this.effects.values()) effect.remaining = Math.max(0, effect.remaining - dt);
    if (this.hero.dead || this.scene.phase !== "fight") {
      this.vents = [];
      this.marks.clear();
      this.shieldFor = 0;
      return;
    }
    this.shieldFor = Math.max(0, this.shieldFor - dt);
    for (const [enemy, mark] of this.marks) {
      mark.remaining -= dt;
      if (mark.remaining <= 0 || enemy.dead) this.marks.delete(enemy);
    }
    for (const vent of this.vents) {
      vent.delay -= dt;
      if (vent.delay <= 0) this.erupt(vent);
    }
    if (this.vents.length) this.vents = this.vents.filter((vent) => vent.delay > 0);
  }

  onDodge() {
    const id = "aegis-prime";
    const aegis = this.ready(id);
    if (!aegis) return;
    this.activate(id, aegis);
    this.shieldFor = 3;
    const h = this.hero;
    const { fx } = this.scene;
    const pal = CAMPAIGN_BOSSES[id].palette;
    fx.ring(h.cx, h.cy, pal.main, 196, 510);
    fx.afterimage(h.sprite, pal.light, 0.58, 400);
    for (const side of [-1, 1]) {
      fx.lightning(h.cx + side * 68, h.cy - 61, h.cx + side * 94, h.cy + 47, pal.light, 1.9, 2, 440);
    }
    fx.label(h.cx, h.cy - 82, "KHIÊN PHẢN ÁP", hex(pal.light));
  }

  mitigateDamage(damage: number) {
    if (damage <= 0 || this.shieldFor <= 0 || this.scene.phase !== "fight") return damage;
    this.shieldFor = 0;
    const id = "aegis-prime";
    const { rank } = this.effects.get(id)!;
    const { absorption, energy } = CAMPAIGN_GEAR_EFFECTS[id];
    const h = this.hero;
    const { fx } = this.scene;
    const pal = CAMPAIGN_BOSSES[id].palette;
    h.gainEnergy(energy[rank]);
    fx.impactBurst(h.cx, h.cy, pal, 1.4);
    fx.shockRing(h.cx, h.cy, 215, pal.light, 350);
    fx.label(h.cx, h.cy - 87, `PHẢN ÁP · −${absorption[rank]}% · +${energy[rank]} NL`, hex(pal.light));
    sfx.campaignGear(id, true);
    return damage * (100 - absorption[rank]) / 100;
  }

  onHit(target: Enemy, hit: Hit) {
    if (!this.effects.size) return;
    const key = hit.flow?.key;
    const neon = this.ready("neon-warden");
    const abyss = this.ready("abyssal-colossus");
    const orbit = this.ready("orbit-warden");
    const archon = this.ready("archon-zero");
    if (neon && hit.dashStrike) this.shear(target, neon, hit.dir);
    if (abyss && key === "L") this.openVents(target, abyss, hit.dir);
    if (orbit && !this.hero.onGround && this.hero.cooldowns.dash > 0 && key) this.zeroOrbit(orbit);
    if (archon && (key === "K" || key === "L") && !target.dead) this.tryCollapse(target, archon, key);
  }

  private shear(target: Enemy, effect: Effect, dir: number) {
    const id = "neon-warden";
    this.activate(id, effect);
    const { fx } = this.scene;
    const { rank } = effect;
    const pal = CAMPAIGN_BOSSES[id].palette;
    const { cx: x, cy: y } = target;
    fx.afterimage(this.hero.sprite, pal.main, 0.71, 325);
    fx.lightning(x - dir * 118, y + 47, x + dir * 140, y - 48, pal.main, 1.6, 2, 290);
    fx.slash(x + dir * 23, y, -dir, pal, { tilt: -0.62, scale: 1.45 + rank * 0.17, duration: 310 });
    fx.label(x, y - 76, "NHÁT CHÉM TÀN ẢNH", hex(pal.light));
    this.effectHit(x, y, 102 + rank * 23, CAMPAIGN_GEAR_EFFECTS[id].damage[rank], pal.main);
  }

  private openVents(target: Enemy, effect: Effect, dir: number) {
    const id = "abyssal-colossus";
    this.activate(id, effect);
    const { fx, arenaMin, arenaMax, groundY } = this.scene;
    const x = target.cx;
    const next = Math.max(arenaMin + 30, Math.min(arenaMax - 30, x + dir * 108));
    const second = Math.abs(next - x) >= 85 ? next : x - dir * 108;
    this.vents = [{ x, delay: 0.24, rank: effect.rank }, { x: second, delay: 0.61, rank: effect.rank }];
    const pal = CAMPAIGN_BOSSES[id].palette;
    for (const vent of this.vents) fx.groundScorch(vent.x, pal.main, 1.15, vent.delay * 1000 + 260);
    fx.label(x, groundY - 168, "MIỆNG LÒ SONG CHẤN", hex(pal.light));
  }

  private erupt(vent: Vent) {
    const id = "abyssal-colossus";
    const pal = CAMPAIGN_BOSSES[id].palette;
    const { fx, groundY } = this.scene;
    const { x, rank } = vent;
    const { damage, radius } = CAMPAIGN_GEAR_EFFECTS[id];
    fx.pillar(x, pal.main, 1.45 + rank * 0.18, 1.22, 420);
    fx.embers(x, groundY - 33, pal, 13 + rank * 3, 151);
    fx.shockRing(x, groundY - 17, radius[rank] * 1.9, pal.light, 330);
    this.effectHit(x, groundY - 65, radius[rank], damage[rank], pal.main, { status: { kind: "burn", time: 0.8 + rank * 0.3 } });
    sfx.campaignGear(id, true);
  }

  private zeroOrbit(effect: Effect) {
    const id = "orbit-warden";
    this.activate(id, effect);
    const h = this.hero;
    const { fx } = this.scene;
    const pal = CAMPAIGN_BOSSES[id].palette;
    h.cooldowns.dash = 0;
    h.gainEnergy(CAMPAIGN_GEAR_EFFECTS[id].energy[effect.rank]);
    fx.ring(h.cx, h.cy + 35, pal.main, 180, 405, 0.82);
    fx.ring(h.cx, h.cy - 33, pal.light, 138, 330);
    fx.afterimage(h.sprite, pal.main, 0.76, 330);
    fx.shards(h.cx, h.cy, pal, 12 + effect.rank * 2, 450);
    fx.label(h.cx, h.cy - 72, "ĐẢO QUỸ ĐẠO · HỒI LƯỚT", hex(pal.light));
  }

  private tryCollapse(target: Enemy, effect: Effect, key: Mark["key"]) {
    const id = "archon-zero";
    const { fx } = this.scene;
    const pal = CAMPAIGN_BOSSES[id].palette;
    const mark = this.marks.get(target);
    if (!mark) {
      this.marks.set(target, { key, remaining: 4 });
      fx.ring(target.cx, target.cy, pal.main, 105, 410);
      return;
    }
    if (mark.key === key) return;
    this.activate(id, effect);
    this.marks.clear();
    const { rank } = effect;
    const { cx: x, cy: y } = target;
    const { damage, radius } = CAMPAIGN_GEAR_EFFECTS[id];
    this.effectHit(x, y, radius[rank], damage[rank], pal.main, { status: { kind: "slow", time: 1.2 + rank * 0.4 } });
    for (const enemy of this.scene.enemies) {
      if (enemy.dead || enemy.isBoss || (enemy.cx - x) ** 2 + (enemy.cy - y) ** 2 > radius[rank] ** 2) continue;
      enemy.vx = Math.sign(x - enemy.cx) * 470;
      fx.lightning(enemy.cx, enemy.cy, x, y, pal.main, 1.3, 1, 220);
    }
    fx.flashCore(x, y, 1.52 + rank * 0.1, 235);
    fx.ring(x, y, pal.dark, radius[rank] * 1.8, 590, 0.82);
    fx.shockRing(x, y, radius[rank] + 43, pal.light, 445);
    fx.chromaticHit(0.004, 0.16);
    fx.label(x, y - 82, "ĐIỂM KỲ DỊ", hex(pal.light));
  }

  private effectHit(x: number, y: number, radius: number, damage: number, color: number, detail?: Pick<Hit, "status">) {
    this.scene.areaHit(this.hero, x, y, radius, {
      damage, color, dir: this.hero.facing, equipmentEffect: true, suppressImpactSound: true, ...detail,
    });
  }
}
