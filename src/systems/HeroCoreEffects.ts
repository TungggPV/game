import type { SkillSlot } from "../config/constants";
import { baseMods } from "../config/content";
import type { CoreFollowup, CoreSkillSlot } from "../config/heroCores";
import type { SkillDef } from "../config/heroes";
import type { Actor, Hit } from "../entities/Actor";
import type { GameScene } from "../scenes/GameScene";
import type { Hero } from "../entities/Hero";
import { calculateSynergies, CORE_FAMILIES, nextCoreRank, supportsCore, type ArmorCore, type CoreLoadoutEntry, type CoreRank } from "./armorCores";
import { PALETTE, type Palette } from "./Fx";
import { sfx } from "./sfx";

const coreTimers = () => ({ sky: 0, gravity: 0, chain: 0, shield: 0, thorn: 0, blood: 0 });
const CORE_TIMER_KEYS = Object.keys(coreTimers()) as Array<keyof ReturnType<typeof coreTimers>>;

export class HeroCoreEffects {
  private readonly owned = new Map<string, CoreRank>();
  private readonly dashHits = new Set<Actor>();
  private readonly tunedSkills = new Map<CoreSkillSlot, { skill: SkillDef; followup?: CoreFollowup }>();
  private ranks = calculateSynergies([]);
  private tuning = calculateSynergies([]);
  private awakened = calculateSynergies([]);
  private timers = coreTimers();
  private slam = false;
  shieldTime = 0;

  constructor(private readonly hero: Hero, private readonly scene: GameScene) {}

  has(id: string) { return this.owned.has(id); }
  rank(id: string) { return this.owned.get(id); }
  get loadout(): CoreLoadoutEntry[] { return this.hero.equippedCores.map((core) => ({ core, rank: this.rank(core.id) ?? 1 })); }
  skill(slot: Exclude<SkillSlot, "basic">) {
    return (slot === "ultimate" ? undefined : this.tunedSkills.get(slot)?.skill) ?? this.hero.def.skills[slot];
  }
  get jumpBonus() { return Number(this.has("core_aerial_dominance")) + Number(this.ranks.Aerial >= 4); }
  get dashSpeed() { return this.has("core_storm_step") ? 1.25 : 1; }
  get dashRecovery() { return 0.9 ** this.tuning.Dash * (this.ranks.Dash >= 4 ? 0.6 : 1); }
  get skillRecovery() { return 0.92 ** this.tuning.Elemental; }
  get finisherDamage() { return 1 + 0.08 * this.tuning.Berserk; }
  get dashImmunity() { return this.ranks.Dash >= 4 ? 0.1 : 0; }
  get hasSlam() { return this.has("core_magma_slam") || this.has("core_meteor_drop"); }
  get counterDamage() { return this.has("core_time_dilation") ? 2 : 1.3; }
  get dodgeSlowTime() { return this.has("core_time_dilation") ? 0.47 : 0.22; }
  get critDamage() { return this.has("core_phantom_strike") ? 2.3 : 2; }
  get postureDamage() { return this.has("core_titan_breaker") ? 2 : 1; }
  get reactionDamage() { return 1 + (this.has("core_elemental_resonance") ? 0.5 : 0) + (this.ranks.Elemental >= 2 ? 0.3 : 0); }
  private get frenzy() { return this.ranks.Berserk >= 4 && (this.hero.hp < this.hero.maxHp * 0.4 || this.hero.overdriveTimer > 0); }
  get attackSpeed() { return this.frenzy ? 1.25 : 1; }

  equip(core: ArmorCore, rank: CoreRank = 1) {
    if (this.has(core.id) || !supportsCore(core, this.hero.def.id)) return false;
    this.hero.equippedCores.push(core);
    this.ranks = calculateSynergies(this.hero.equippedCores);
    core.apply?.(this.hero);
    this.applyRank(core, 1, rank);
    return true;
  }

  upgrade(core: ArmorCore) {
    const rank = this.rank(core.id);
    const next = rank && nextCoreRank(rank);
    if (!rank || !next || !this.hero.equippedCores.includes(core)) return false;
    this.applyRank(core, rank, next);
    return true;
  }

  private applyRank(core: ArmorCore, old: CoreRank, rank: CoreRank) {
    this.owned.set(core.id, rank);
    if (core.signature) {
      const { slot, tune, followedBy } = core.signature;
      this.tunedSkills.set(slot, { skill: tune(this.hero.def.skills[slot], rank), followup: rank === 3 ? followedBy : undefined });
    } else {
      const family = core.tags[0];
      const increase = rank - old;
      this.tuning[family] += increase;
      if (rank === 3 && old < 3) this.awakened[family] += 1;
      if (family === "Fortress") this.hero.mods.maxHp += 15 * increase;
    }
    this.hero.applyMods();
  }

  replaceLoadout(entries: readonly CoreLoadoutEntry[]) {
    this.hero.mods = baseMods(this.scene.mode !== "pk");
    this.hero.equippedCores = [];
    this.owned.clear();
    this.dashHits.clear();
    this.tunedSkills.clear();
    this.ranks = calculateSynergies([]);
    this.tuning = calculateSynergies([]);
    this.awakened = calculateSynergies([]);
    this.timers = coreTimers();
    this.shieldTime = 0;
    this.cancelSlam();
    for (const { core, rank } of entries) this.equip(core, rank);
    this.hero.applyMods();
  }

  showInstall(core: ArmorCore, rank: CoreRank = 1) {
    if (this.hero.dead) return;
    const { x, y, cy } = this.hero;
    const scene = this.scene;
    const color = CORE_FAMILIES[core.tags[0]].color;
    scene.fx.pillar(x, color, 1.15, 0.76, 530);
    scene.fx.ring(x, y - 4, color, 153, 470, 0.22, "ring", 0.7);
    scene.fx.flashCore(x, cy, 0.9, 190);
    scene.fx.sparks(x, cy, color, this.hero.facing, 12, 430);
    if (rank >= 2) scene.fx.ring(x, cy, this.hero.activePal.light, 144, 430, 0.64);
    if (rank === 3) scene.fx.shockRing(x, cy, 195, color, 520);
  }

  update(dt: number) {
    if (!this.owned.size) return;
    this.shieldTime = Math.max(0, this.shieldTime - dt);
    for (const key of CORE_TIMER_KEYS) {
      this.timers[key] = Math.max(0, this.timers[key] - dt);
    }
  }

  outgoingDamage(combo: number) {
    if (!this.owned.size) return this.hero.overdriveTimer > 0 ? 1.25 : 1;
    const aerial = this.hero.onGround ? 0 : 0.12 * this.tuning.Aerial + (this.has("core_aerial_dominance") ? 0.3 : 0) + (this.ranks.Aerial >= 2 ? 0.25 : 0);
    const chain = this.ranks.Berserk >= 2 ? Math.min(0.4, Math.floor(combo / 10) * 0.05) : 0;
    const overdrive = this.hero.overdriveTimer > 0 ? this.has("core_overdrive_overload") ? 1.35 : 1.25 : 1;
    return (1 + aerial + chain) * overdrive;
  }

  incomingDamage(damage: number) {
    let scale = this.ranks.Fortress >= 2 ? 0.75 : 1;
    if (this.shieldTime > 0) {
      this.shieldTime = 0;
      scale *= 0.65;
      this.scene.fx.shockRing(this.hero.x, this.hero.cy, 118, CORE_FAMILIES.Fortress.color, 255);
      sfx.coreResonance("Fortress");
    }
    return Math.max(1, Math.round(damage * scale));
  }

  beginDash() { this.dashHits.clear(); }

  dashStep(fromX: number) {
    const h = this.hero;
    const base = this.ranks.Dash >= 2 ? 45 : this.has("core_reflect_lightning") ? 35 : 0;
    const damage = base + 18 * this.awakened.Dash;
    if (damage === 0 || fromX === h.x) return;
    const left = Math.min(fromX, h.x) - 34;
    const right = Math.max(fromX, h.x) + 34;
    for (const target of this.scene.targetsFor(h)) {
      if (target.dead || this.dashHits.has(target) || target.x < left || target.x > right || Math.abs(target.cy - h.cy) > 105) continue;
      this.dashHits.add(target);
      if (this.scene.dealDamage(h, target, { damage, dir: h.facing, color: PALETTE.volt.main, element: "electro", knock: 90 }) <= 0) continue;
      this.scene.fx.lightning(fromX, h.cy, target.x, target.cy, CORE_FAMILIES.Dash.color, 1.15, 1, 155);
      this.scene.fx.ring(target.x, target.cy, PALETTE.volt.light, 68, 210, 0.7);
      if (this.awakened.Dash) this.scene.fx.shockRing(target.x, target.cy, 112, CORE_FAMILIES.Dash.color, 270);
      sfx.coreResonance("Dash");
    }
  }

  perfectDodge() {
    const h = this.hero;
    if (this.has("core_phase_battery")) {
      h.gainEnergy(10);
      this.shortenSkills(1.2);
      this.scene.fx.ring(h.x, h.cy, CORE_FAMILIES.Dash.color, 124, 270, 0.55);
      sfx.coreResonance("Dash");
    }
    if (this.has("core_echo_thruster")) {
      this.blade(34, 0, 3);
      this.scene.fx.ring(h.x, h.cy, h.activePal.light, 130, 250, 0.45);
      sfx.coreResonance("Dash");
    }
    this.repair();
  }

  armSlam() { this.slam = this.hasSlam; }
  cancelSlam() { this.slam = false; }

  land(velocity: number) {
    const h = this.hero;
    const primed = this.slam;
    this.cancelSlam();
    const heavy = velocity >= 715;
    const gravity = heavy && this.has("core_gravity_boots") && this.timers.gravity === 0;
    const magma = primed && this.has("core_magma_slam");
    const meteor = primed && this.has("core_meteor_drop");
    const resonance = heavy && this.ranks.Aerial >= 4;
    const awakening = heavy ? this.awakened.Aerial : 0;
    if (!gravity && !magma && !meteor && !resonance && !awakening) return;

    const palette = magma ? PALETTE.fire : gravity ? PALETTE.void : h.activePal;
    const radius = meteor || resonance || awakening ? 155 : 116;
    const damage = (magma ? 26 : 0) + (meteor ? 38 : 0) + (resonance ? 30 : 0) + (gravity ? 18 : 0) + 26 * awakening;
    if (gravity) this.timers.gravity = 1.4;
    this.pulse(h.x, this.scene.groundY - 61, radius, damage, palette, {
      heavy: true, launch: 270, knock: gravity ? 0 : 235, pull: gravity ? 420 : undefined,
      status: magma ? { kind: "burn", time: 1.6 } : undefined,
      element: magma ? "pyro" : undefined,
    });
    if (magma) this.scene.fx.pillar(h.x, palette.main, 1.35, 0.72, 480);
    this.scene.fx.shards(h.x, h.y - 12, palette, 14, 520);
    this.scene.fx.shake(0.009, 130);
    sfx.coreResonance("Aerial");
  }

  basic(hits: number, finisher: boolean, airborne: boolean) {
    const h = this.hero;
    if (finisher && this.has("core_branching_beam")) {
      this.blade(25, -130, 3);
      this.blade(22, 125, 3);
      sfx.coreResonance("Berserk");
    }
    if (hits <= 0) return;
    if (finisher && this.awakened.Berserk) {
      this.blade(24 * this.awakened.Berserk, 0, 2);
      sfx.coreResonance("Berserk");
    }
    if (finisher && this.has("core_redline")) {
      this.shortenSkills(1);
      this.scene.fx.ring(h.x, h.cy, CORE_FAMILIES.Berserk.color, 88, 215, 0.56);
    }
    if (airborne && this.has("core_sky_relay") && this.timers.sky === 0) {
      this.timers.sky = 0.8;
      h.cooldowns.dash = 0;
      h.gainEnergy(4);
      this.scene.fx.ring(h.x, h.y - 4, CORE_FAMILIES.Dash.color, 79, 210, 0.28);
    }
  }

  releaseSkill(slot: Exclude<SkillSlot, "basic">) {
    if (!this.owned.size) return;
    const h = this.hero;
    if (slot === "ultimate") {
      if (this.has("core_nova_capacitor")) {
        h.overdriveTimer = Math.max(h.overdriveTimer, 8);
        this.pulse(h.x, h.cy, 188, 46, h.activePal, { heavy: true, knock: 350 });
        this.scene.fx.rimGlow(h.activePal.main, 470, 0.19);
        sfx.coreResonance("Elemental");
      }
      return;
    }
    const followup = this.tunedSkills.get(slot)?.followup;
    if (followup) this.signatureFollowup(followup);
    if (this.has("core_crystal_guard") && this.timers.shield === 0) {
      this.shieldTime = 2.4;
      this.timers.shield = 5;
      this.scene.fx.ring(h.x, h.cy, CORE_FAMILIES.Fortress.color, 108, 330, 0.8);
      sfx.coreResonance("Fortress");
    }
    if (!this.has("core_permafrost") && !this.has("core_chain_reactor") && this.ranks.Elemental < 4 && !this.awakened.Elemental) return;
    const pool = this.scene.targetsFor(h).filter((target) => !target.dead);
    const nearest = pool.reduce<Actor | undefined>((best, target) => {
      const distance = Math.hypot(h.cx - target.cx, h.cy - target.cy);
      return distance < (best ? Math.hypot(h.cx - best.cx, h.cy - best.cy) : 370) ? target : best;
    }, undefined);
    const x = nearest?.cx ?? h.x + h.facing * 112;
    const y = nearest?.cy ?? h.cy;
    if (this.has("core_permafrost")) {
      this.pulse(x, y, 105, 12, PALETTE.cryo, { status: { kind: "slow", time: 2.4 }, element: "cryo", knock: 15 });
      this.scene.fx.shards(x, y, PALETTE.cryo, 11, 300);
    }
    const elementalBurst = 21 * this.awakened.Elemental + (this.ranks.Elemental >= 4 ? 27 : 0);
    if (elementalBurst > 0) {
      this.pulse(x, y, 124, elementalBurst, h.activePal, { knock: 130 });
      sfx.coreResonance("Elemental");
    }
    if (nearest && this.has("core_chain_reactor") && this.timers.chain === 0) {
      this.timers.chain = 2;
      const chain = [nearest, ...pool.filter((target) => target !== nearest && Math.hypot(target.cx - x, target.cy - y) < 187)].slice(0, 3);
      let source: Actor = h;
      for (const target of chain) {
        if (target.dead) continue;
        this.scene.fx.lightning(source.cx, source.cy, target.cx, target.cy, PALETTE.volt.light, 1.3, 1, 190);
        this.scene.dealDamage(h, target, { damage: 23, dir: Math.sign(target.x - source.x) || h.facing, color: PALETTE.volt.main, element: "electro", knock: 70 });
        source = target;
      }
      sfx.coreResonance("Elemental");
    }
  }

  private signatureFollowup(spec: CoreFollowup) {
    const { scene, hero } = this;
    const dir = hero.facing;
    const [min, max] = scene.arenaBounds();
    const ahead = Math.max(min + 32, Math.min(max - 32, hero.x + spec.reach * dir));
    const enemy = spec.anchor === "enemy" ? scene.targetsFor(hero).filter((target) =>
      !target.dead && (target.x - hero.x) * dir >= 0 && Math.abs(target.x - hero.x) <= spec.reach,
    ).sort((a, b) => Math.abs(a.x - hero.x) - Math.abs(b.x - hero.x))[0] : undefined;

    const impact = () => {
      if (hero.dead || (scene.phase !== "fight" && scene.phase !== "advance")) return;
      const x = spec.anchor === "self" ? hero.x : enemy && !enemy.dead ? enemy.cx : ahead;
      const y = enemy && !enemy.dead ? enemy.cy : hero.cy;
      const pal = hero.activePal;
      const hit = { status: spec.status, launch: spec.launch, postureMult: spec.postureMult };
      if (spec.style === "blade") {
        this.blade(spec.damage, 0, 3, spec.radius, hit);
        scene.fx.slash(x + dir * 50, y, dir, pal, { scale: 1.3, duration: 275, thin: true });
      } else {
        if (spec.style === "arc") scene.fx.lightning(hero.x - dir * 48, hero.cy - 105, x, y, pal.light, 1.6, 2, 270);
        if (spec.style === "pillar") scene.fx.pillar(x, pal.main, 1.4, 1.12, 510);
        if (spec.style === "vortex") scene.fx.energyChargeRing(x, y, pal, 320);
        this.pulse(x, y, spec.radius, spec.damage, pal, { ...hit, heavy: true, pull: spec.style === "vortex" ? 220 : undefined, knock: 170 });
      }
      scene.fx.shards(x, y, pal, 10, 410);
      sfx.coreResonance("Elemental");
    };
    if (spec.delay) scene.time.delayedCall(spec.delay, impact);
    else impact();
  }

  healFromHit(dealt: number, bossWasBroken: boolean) {
    if (this.frenzy) this.hero.heal(Math.max(1, Math.round(dealt * 0.05)));
    if (bossWasBroken && this.has("core_bloodlust") && this.timers.blood === 0) {
      this.timers.blood = 0.4;
      this.hero.heal(4);
    }
  }

  afterHurt() {
    const h = this.hero;
    if (h.hp <= 0 || !this.has("core_thorn_fortress") || this.timers.thorn > 0) return;
    this.timers.thorn = 1;
    this.pulse(h.x, h.cy, 122, 22, PALETTE.earth, { knock: 170 });
    this.scene.fx.shards(h.x, h.cy, PALETTE.earth, 11, 430);
    sfx.coreResonance("Fortress");
  }

  parry() {
    const h = this.hero;
    this.afterHurt();
    this.repair();
    if (this.awakened.Fortress) {
      this.pulse(h.x, h.cy, 148, 22 * this.awakened.Fortress, PALETTE.earth, { knock: 205 });
    }
    if (this.ranks.Fortress < 4) return;
    h.heal(Math.round(h.maxHp * 0.15));
    for (const target of this.scene.targetsFor(h)) {
      if (!target.dead && Math.hypot(target.cx - h.cx, target.cy - h.cy) < 290) {
        target.applyStatus({ kind: "stun", time: 0.65 });
      }
    }
    this.scene.fx.shockRing(h.x, h.cy, 275, CORE_FAMILIES.Fortress.color, 375);
  }

  private repair() {
    if (!this.has("core_guard_repair") || this.hero.hp >= this.hero.maxHp) return;
    this.hero.heal(12);
    this.scene.fx.ring(this.hero.x, this.hero.cy, CORE_FAMILIES.Fortress.color, 112, 300, 0.57);
    sfx.coreResonance("Fortress");
  }

  private shortenSkills(seconds: number) {
    const cooldowns = this.hero.cooldowns;
    cooldowns.skill1 = Math.max(0, cooldowns.skill1 - seconds);
    cooldowns.skill2 = Math.max(0, cooldowns.skill2 - seconds);
  }

  private blade(damage: number, vy: number, pierce: number, size = 37, extra?: Partial<Hit>) {
    const h = this.hero;
    this.scene.spawnProjectile({
      owner: h, x: h.x + 48 * h.facing, y: h.cy, vx: 865 * h.facing, vy,
      size, color: h.activePal.main, pierce, life: 0.48, style: h.def.element,
      hit: { damage, dir: h.facing, color: h.activePal.main, knock: 130, ...extra },
    });
  }

  private pulse(x: number, y: number, radius: number, damage: number, palette: Palette, extra: Partial<Hit>) {
    const h = this.hero;
    this.scene.fx.shockRing(x, y, radius, palette.main, 310);
    this.scene.fx.ring(x, y + 40, palette.light, radius * 0.95, 290, 0.24);
    this.scene.fx.impactBurst(x, y, palette, 0.68);
    this.scene.areaHit(h, x, y, radius, { damage, dir: h.facing, color: palette.main, ...extra });
  }
}
