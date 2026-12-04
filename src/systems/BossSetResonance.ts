import { GROUND_Y, hex } from "../config/constants";
import { BOSS_SET_RESONANCE, EQUIPMENT_SETS, type EquipmentSet } from "../config/equipment";
import type { Hit } from "../entities/Actor";
import { CampaignBoss } from "../entities/CampaignBoss";
import type { Enemy } from "../entities/Enemy";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import { BossSetUltimate } from "./BossSetUltimate";
import type { FlowKey } from "./CombatFlow";
import { sfx } from "./sfx";

const PALETTES = {
  forge: { main: EQUIPMENT_SETS.forge.color, light: 0xffedb7, dark: 0xa22b1b },
  rift: { main: EQUIPMENT_SETS.rift.color, light: 0xe3ffff, dark: 0x1464aa },
  orbit: { main: EQUIPMENT_SETS.orbit.color, light: 0xf5e9ff, dark: 0x5135aa },
} as const;
const EXPOSE_TIME = 4;
const EXPOSE_MULTIPLIER = 1.22;
const VOLLEY_GAP = 0.29;
const BEAM_DAMAGE = [35, 42, 66] as const;

type BossTimer = { target: Enemy; phase: Enemy["phase"]; time: number };
type Sequence = BossTimer & { keys: Set<FlowKey>; airborne: boolean };

const isBoss = (enemy: Enemy) => enemy.isBoss || enemy.def.type === "aegis_prime";

export class BossSetResonance {
  readonly ultimate: BossSetUltimate;
  private cooldown = 0;
  private sequence?: Sequence;
  private exposure?: BossTimer;
  private volley?: BossTimer & { beat: number };

  constructor(private readonly scene: GameScene, private readonly hero: Hero, private readonly set: EquipmentSet) {
    this.ultimate = new BossSetUltimate(scene, hero, set, (target) => this.expose(target));
  }

  get status() {
    const active = this.scene.boss;
    if (this.scene.phase !== "fight" || this.hero.dead || !active || active.dead) return "";
    const { hud } = BOSS_SET_RESONANCE[this.set];
    if (this.volley) return `${hud} · ${this.volley.beat}/3`;
    if (this.exposure) return `LỘ MẠCH · ${Math.ceil(this.exposure.time)}s`;
    if (this.cooldown > 0) return `${hud} · ${Math.ceil(this.cooldown)}s`;
    if (this.set === "rift") return this.sequence ? `${hud} · ĐÁNH NGAY` : `${hud} · NÉ CHUẨN`;
    if (this.set === "forge") return `${hud} · ${this.sequence?.keys.size ?? 0}/2`;
    const sequence = this.sequence;
    return sequence?.keys.size === 3 && !sequence.airborne ? `${hud} · ĐÁNH TRÊN KHÔNG` : `${hud} · ${sequence?.keys.size ?? 0}/3`;
  }

  update(dt: number) {
    this.ultimate.update(dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.sequence && !this.tick(this.sequence, dt)) this.sequence = undefined;
    if (this.exposure && !this.tick(this.exposure, dt)) this.exposure = undefined;
    const volley = this.volley;
    if (!volley) return;
    if (!this.valid(volley) || volley.target.invuln > 0) {
      this.volley = undefined;
      return;
    }
    volley.time -= dt;
    if (volley.time > 0) return;
    const beat = volley.beat;
    volley.beat += 1;
    volley.time += VOLLEY_GAP;
    if (volley.beat === BEAM_DAMAGE.length) this.volley = undefined;
    this.strikeBeam(volley.target, beat);
  }

  private valid(timer: BossTimer) {
    return this.scene.phase === "fight" && !this.hero.dead && !timer.target.dead
      && timer.target.phase === timer.phase && this.scene.enemies.includes(timer.target);
  }

  private tick(timer: BossTimer, dt: number) {
    timer.time -= dt;
    return timer.time > 0 && this.valid(timer);
  }

  onDodge(attacker?: Enemy) {
    if (this.set !== "rift" || this.cooldown > 0 || !attacker || !isBoss(attacker) || attacker.dead
      || this.scene.phase !== "fight") return;
    this.startSequence(attacker);
    const { fx } = this.scene;
    const pal = PALETTES.rift;
    fx.ring(attacker.cx, attacker.cy, pal.main, 160, 370);
    fx.afterimage(this.hero.sprite, pal.light, 0.66, 460);
    fx.label(attacker.cx, attacker.cy - 104, "PHẢN ẢNH · ĐÁNH NGAY", hex(pal.light));
  }

  damageScale(target: Enemy) {
    const exposure = this.exposure;
    return exposure?.target === target && this.valid(exposure) ? EXPOSE_MULTIPLIER : 1;
  }

  onHit(target: Enemy, hit: Hit) {
    this.ultimate.onHit(target, hit.flow);
    if (this.cooldown > 0 || target.dead || target.invuln > 0 || !isBoss(target) || this.scene.phase !== "fight") return;
    const sequence = this.sequence;
    const matches = sequence && sequence.target === target && this.valid(sequence);
    if (this.set === "rift") {
      if (!matches) return;
      this.consume(target);
      this.counter(target);
      return;
    }
    const flow = hit.flow;
    if (!flow || (this.set === "forge" && flow.key === "J")) return;
    const current = matches ? sequence : this.startSequence(target);
    current.keys.add(flow.key);
    current.airborne ||= flow.aerialFollowup || !this.hero.onGround;
    if (this.set === "forge" && current.keys.size === 2) {
      this.consume(target);
      this.crackArmor(target);
    } else if (this.set === "orbit" && current.keys.size === 3 && current.airborne) {
      this.consume(target);
      this.beginVolley(target);
    }
  }

  private startSequence(target: Enemy) {
    const sequence: Sequence = { target, phase: target.phase, time: BOSS_SET_RESONANCE[this.set].window, keys: new Set(), airborne: false };
    this.sequence = sequence;
    return sequence;
  }

  private consume(target: Enemy) {
    this.sequence = undefined;
    this.cooldown = BOSS_SET_RESONANCE[this.set].cooldown;
    this.ultimate.onResonance(target);
  }

  private hitBoss(target: Enemy, damage: number, heavy: boolean, postureMult = 1) {
    return this.scene.dealDamage(this.hero, target, {
      damage, heavy, postureMult, dir: Math.sign(target.x - this.hero.x) || this.hero.facing, knock: 0,
      color: PALETTES[this.set].main, equipmentEffect: true, suppressImpactSound: true,
    });
  }

  private impact(target: Enemy, strength: number, label: string) {
    const { fx, combatSys } = this.scene;
    const pal = PALETTES[this.set];
    fx.impactBurst(target.cx, target.cy, pal, strength);
    fx.rimGlow(pal.main, 380, 0.24);
    fx.impactFrame(pal.light, 62);
    fx.zoomPunch(0.031, 220);
    fx.shake(0.011, 200);
    fx.label(target.cx, target.cy - 112, label, hex(pal.light));
    combatSys.hitstop = Math.max(combatSys.hitstop, 0.083);
    combatSys.addStyle(95, `boss-set-${this.set}`);
  }

  private crackArmor(target: Enemy) {
    const { fx } = this.scene;
    const pal = PALETTES.forge;
    const { cx: x, cy: y } = target;
    fx.groundScorch(x, pal.main, 2.4, 880);
    fx.pillar(x, pal.light, 1.72, 1.48, 490);
    for (const offset of [-104, 104]) fx.pillar(x + offset, pal.main, 0.66, 0.91, 420);
    fx.shockRing(x, GROUND_Y - 12, 376, pal.main, 540);
    fx.ring(x, GROUND_Y - 3, pal.light, 296, 420, 0.23);
    fx.embers(x, y, pal, 24, 195);
    const chipped = target instanceof CampaignBoss && target.onSetArmorStrike(this.hero);
    this.hitBoss(target, 82, true, chipped ? 1 : 2.6);
    this.impact(target, 1.73, BOSS_SET_RESONANCE.forge.hud);
    sfx.bossSetResonance("forge");
  }

  private counter(target: Enemy) {
    const { fx } = this.scene;
    const pal = PALETTES.rift;
    const { cx: x, cy: y, phase } = target;
    fx.lightning(this.hero.cx, this.hero.cy, x, y, pal.light, 2.4, 2, 320);
    fx.lightning(x - 133, y - 94, x + 99, y + 60, pal.main, 2.2, 2, 320);
    fx.lightning(x + 133, y - 94, x - 99, y + 60, pal.light, 1.7, 1, 290);
    fx.shards(x, y, pal, 22, 580);
    this.hitBoss(target, 50, false);
    if (!target.dead && target.phase === phase) this.expose(target);
    this.impact(target, 1.52, "PHẢN ẢNH · LỘ MẠCH");
    sfx.bossSetResonance("rift");
  }

  private expose(target: Enemy) {
    this.exposure = { target, phase: target.phase, time: EXPOSE_TIME };
  }

  private beginVolley(target: Enemy) {
    const pal = PALETTES.orbit;
    this.volley = { target, phase: target.phase, time: 0.2, beat: 0 };
    this.scene.fx.ring(target.cx, target.cy, pal.main, 224, 460);
    this.scene.fx.label(target.cx, target.cy - 133, BOSS_SET_RESONANCE.orbit.hud, hex(pal.light));
    sfx.bossSetResonance("orbit", -1);
  }

  private strikeBeam(target: Enemy, beat: number) {
    const { fx } = this.scene;
    const pal = PALETTES.orbit;
    const { cx: x, cy: y } = target;
    const sky = Math.max(22, y - 290);
    const offset = [-114, 114, 0][beat];
    const final = beat === BEAM_DAMAGE.length - 1;
    fx.flashCore(x + offset, sky, final ? 1.5 : 0.9, 245);
    fx.lightning(x + offset, sky, x, y, pal.light, final ? 4.3 : 2.8, final ? 4 : 2, 290);
    fx.ring(x, y, pal.main, final ? 247 : 147, 390);
    this.hitBoss(target, BEAM_DAMAGE[beat], final, final ? 2.2 : 1);
    if (final) this.impact(target, 1.7, "TAM ĐIỂM · HỘI TỤ");
    else fx.impactBurst(x, y, pal, 0.92);
    sfx.bossSetResonance("orbit", beat);
  }
}
