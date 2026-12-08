import Phaser from "phaser";
import { STAGE_POWER } from "../config/content";
import type { Actor, Hit } from "../entities/Actor";
import { CampaignBoss } from "../entities/CampaignBoss";
import { Enemy } from "../entities/Enemy";
import { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import { CombatFlow } from "./CombatFlow";
import { EchoWarden } from "./EchoRun";
import type { EnemyMove } from "./enemyMotion";
import { PALETTE, type Palette } from "./Fx";
import { unlockEntry } from "./progress";
import { sfx } from "./sfx";
import { voice } from "./voice";
import { BossWeakPoints, weakPointBounds } from "./BossWeakPoints";

const LANE_COUNTER_DURATION = 1.4;
type LaneCounter = { boss: Enemy; phase: number; remaining: number; token: number };

export type StyleRankInfo = {
  rank: "D" | "C" | "B" | "A" | "S" | "SS" | "SSS";
  title: string;
  color: string;
  scoreMult: number;
  energyBonus: number;
  progress: number;
};

const STYLE_TIERS = [
  { rank: "D", title: "KHỞI ĐỘNG", threshold: 0, decay: 18, color: "#7f95a8", scoreMult: 1.0, energyBonus: 0 },
  { rank: "C", title: "TUNG ĐÒN", threshold: 100, decay: 26, color: "#52f08a", scoreMult: 1.15, energyBonus: 0.1 },
  { rank: "B", title: "CUỒNG BẠO", threshold: 240, decay: 36, color: "#3ad6ff", scoreMult: 1.35, energyBonus: 0.2 },
  { rank: "A", title: "ÁP ĐẢO", threshold: 430, decay: 50, color: "#b06cff", scoreMult: 1.6, energyBonus: 0.32 },
  { rank: "S", title: "SIÊU PHÀM", threshold: 660, decay: 68, color: "#ffe45c", scoreMult: 2.0, energyBonus: 0.45 },
  { rank: "SS", title: "HỦY DIỆT", threshold: 920, decay: 88, color: "#ff7838", scoreMult: 2.4, energyBonus: 0.6 },
  { rank: "SSS", title: "THẦN THOẠI", threshold: 1200, decay: 112, color: "#ff3878", scoreMult: 3.0, energyBonus: 0.8 },
] as const;

export class CombatSystem {
  readonly flow: CombatFlow;
  readonly weakPoints: BossWeakPoints;
  combo = 0;
  peakCombo = 0;
  comboTimer = 0;
  hitstop = 0;
  styleMeter = 0;
  styleIdle = 0;
  lastStyleTag = "";
  private readonly laneCounters = new Map<Hero, LaneCounter>();
  private laneCounterSerial = 0;

  constructor(private scene: GameScene) {
    this.flow = new CombatFlow(scene);
    this.weakPoints = new BossWeakPoints(scene);
  }

  update(dt: number) {
    this.flow.update(dt);
    this.weakPoints.update(dt);
    for (const [hero, opening] of this.laneCounters) {
      opening.remaining -= dt;
      if (!this.laneCounterFor(hero)) this.laneCounters.delete(hero);
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
      }
    }
    if (this.styleMeter > 0) {
      this.styleIdle += dt;
      if (this.styleIdle > 1.1) {
        const tier = this.tierForStyle(this.styleMeter);
        this.styleMeter = Math.max(0, this.styleMeter - tier.decay * dt);
      }
    }
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
    }
  }

  clear() {
    this.flow.clear();
    this.weakPoints.clear();
    this.laneCounters.clear();
    this.combo = 0;
    this.comboTimer = 0;
    this.hitstop = 0;
    this.styleMeter = 0;
    this.styleIdle = 0;
    this.lastStyleTag = "";
  }

  armLaneCounter(hero: Hero, boss: Enemy) {
    if (!boss.canLaneCounter) return;
    this.laneCounters.set(hero, { boss, phase: boss.phase, remaining: LANE_COUNTER_DURATION, token: ++this.laneCounterSerial });
  }

  laneCounterFor(hero: Hero): LaneCounter | undefined {
    const opening = this.laneCounters.get(hero);
    if (opening && opening.remaining > 0 && this.scene.phase === "fight" && !hero.dead
      && opening.boss.canLaneCounter && opening.boss.phase === opening.phase && this.scene.enemies.includes(opening.boss)) return opening;
  }

  private resolveLaneCounter(hero: Hero, boss: Enemy, token: number) {
    const opening = this.laneCounterFor(hero);
    if (!opening || opening.boss !== boss || opening.token !== token) return;
    this.laneCounters.delete(hero);
    const interrupted = boss.state === "windup";
    const report = boss.onLaneCounter(hero);
    if (report) {
      this.weakPoints.open(hero, boss, this.flow.lastActionSerial);
      this.flow.reportBossFinisher(hero, report);
      this.scene.onLaneCounterHit(hero, boss, interrupted);
    }
  }

  addStyle(points: number, tag = "") {
    if (points <= 0 || this.scene.mode === "pk") return;
    const varietyMult = !tag ? 1 : tag !== this.lastStyleTag ? 1.25 : 0.78;
    if (tag) this.lastStyleTag = tag;
    this.styleMeter = Math.min(1400, this.styleMeter + points * varietyMult);
    this.styleIdle = 0;
  }

  private tierForStyle(v: number) {
    for (let i = STYLE_TIERS.length - 1; i >= 0; i -= 1) {
      if (v >= STYLE_TIERS[i].threshold) return STYLE_TIERS[i];
    }
    return STYLE_TIERS[0];
  }

  getStyleRank(): StyleRankInfo {
    let idx = 0;
    for (let i = STYLE_TIERS.length - 1; i >= 0; i -= 1) {
      if (this.styleMeter >= STYLE_TIERS[i].threshold) {
        idx = i;
        break;
      }
    }
    const tier = STYLE_TIERS[idx];
    const nextThreshold = STYLE_TIERS[idx + 1]?.threshold ?? 1400;
    const progress = Math.min(1, Math.max(0, (this.styleMeter - tier.threshold) / (nextThreshold - tier.threshold)));
    return {
      rank: tier.rank,
      title: tier.title,
      color: tier.color,
      scoreMult: tier.scoreMult,
      energyBonus: tier.energyBonus,
      progress,
    };
  }

  targetsFor(actor: Actor): Actor[] {
    if (actor instanceof Hero) return this.scene.mode === "pk" ? this.scene.heroes.filter((h) => h !== actor) : this.scene.enemies;
    return this.scene.heroes;
  }

  canCommit(enemy: Enemy, move: EnemyMove) {
    if (enemy.isBoss || enemy.def.type === "aegis_prime" || move === "buff") return true;
    const ranged = move === "shoot" || move === "snipe";
    const slots = this.scene.mode === "coop" ? 2 : ranged || this.scene.stageIndex < 2 ? 1 : 2;
    let active = 0;
    for (const other of this.scene.enemies) {
      if (other === enemy || other.dead || other.isBoss || other.def.type === "aegis_prime") continue;
      const intent = other.attackIntent;
      if (!intent || intent === "buff") continue;
      if ((intent === "shoot" || intent === "snipe") === ranged && ++active >= slots) return false;
    }
    return true;
  }

  paletteFor(actor: Actor | undefined): Palette {
    if (actor instanceof Hero) return actor.activePal;
    if (actor instanceof CampaignBoss) return actor.profile.palette;
    if (actor instanceof Enemy && actor.isBoss) return PALETTE.boss;
    return PALETTE.enemy;
  }

  damagePosture(target: Actor, amount: number) {
    if (target.maxPosture <= 0 || target.isBroken()) return;
    target.posture = Math.max(0, target.posture - amount);
    if (target.posture <= 0) {
      target.brokenTimer = target instanceof Enemy && !target.isBoss && target.def.type !== "aegis_prime" ? 1.65 : 3.5;
      if (target instanceof Enemy) this.addStyle(120, "break");
      sfx.break();
      voice.playAnnouncer("break");
      this.scene.fx.shockRing(target.cx, target.cy, 260, 0xffbb00);
      this.scene.fx.dualImpactFlash(0xffe45c, 0xff5511, 240);
      this.scene.fx.impactFrame(0xffe45c, 60);
      this.scene.fx.label(target.cx, target.y - target.bodyH - 40, "PHÁ GIÁP!", "#ffe45c");
      if (unlockEntry("achievements", "break_master")) {
        this.scene.events.emit("toast", "Thành tựu: Phá Giáp Thần Tốc!");
      }
    }
  }

  private handleElementalReaction(attacker: Hero, target: Actor, element: "pyro" | "cryo" | "electro" | "geo" | "void", campaignPrelude?: Hit["campaignPrelude"]) {
    if (!target.elementalStatus) {
      target.elementalStatus = element;
      target.elementalStatusTimer = 4.5;
      return;
    }

    const prev = target.elementalStatus;
    if (prev === element) {
      target.elementalStatusTimer = 4.5;
      return;
    }

    // Reaction happened!
    target.elementalStatus = undefined;
    target.elementalStatusTimer = 0;
    unlockEntry("achievements", "elemental_master");
    this.addStyle(110, `react_${element}`);

    // 1. Quá Tải (Pyro + Electro)
    if ((prev === "pyro" && element === "electro") || (prev === "electro" && element === "pyro")) {
      this.scene.explode(attacker, target.cx, target.cy, 140, { damage: 70 * attacker.coreEffects.reactionDamage, dir: 1, knock: 450, color: 0xff6a1a, campaignPrelude });
      this.scene.fx.label(target.cx, target.y - target.bodyH - 45, "QUÁ TẢI!", "#ff6a1a");
      sfx.reaction();
      voice.playAnnouncer("reaction");
      return;
    }

    // 2. Siêu Dẫn (Cryo + Electro)
    if ((prev === "cryo" && element === "electro") || (prev === "electro" && element === "cryo")) {
      target.applyStatus({ kind: "slow", time: 6 });
      this.scene.dealDamage(attacker, target, { damage: 50 * attacker.coreEffects.reactionDamage, dir: 1, color: 0x9fe8ff, campaignPrelude });
      this.scene.fx.shockRing(target.cx, target.cy, 140, 0x9fe8ff);
      this.scene.fx.label(target.cx, target.y - target.bodyH - 45, "SIÊU DẪN!", "#9fe8ff");
      sfx.reaction();
      voice.playAnnouncer("reaction");
      return;
    }

    // 3. Tan Chảy (Pyro + Cryo)
    if ((prev === "pyro" && element === "cryo") || (prev === "cryo" && element === "pyro")) {
      this.scene.fx.flashCore(target.cx, target.cy, 1.8, 220);
      this.scene.dealDamage(attacker, target, { damage: 95 * attacker.coreEffects.reactionDamage, dir: 1, color: 0xffe45c, campaignPrelude });
      this.scene.fx.label(target.cx, target.y - target.bodyH - 45, "TAN CHẢY!", "#ffe45c");
      sfx.reaction();
      voice.playAnnouncer("reaction");
      return;
    }

    // 4. Kết Tinh (Geo + Any)
    if (prev === "geo" || element === "geo") {
      this.damagePosture(target, 140);
      this.scene.fx.shards(target.cx, target.cy, PALETTE.earth, 16, 600);
      this.scene.pickupSys.dropLoot({ isBoss: false, x: target.cx, cy: target.cy } as unknown as Enemy);
      attacker.gainEnergy(15);
      this.scene.fx.label(target.cx, target.y - target.bodyH - 45, "KẾT TINH!", "#cca052");
      sfx.reaction();
      voice.playAnnouncer("reaction");
      return;
    }
  }

  dealDamage(attacker: Actor | undefined, target: Actor, hit: Hit): number {
    if (target instanceof Hero && target.invuln > 0 && attacker instanceof Enemy && target.registerPerfectDodge()) {
      this.scene.onPerfectDodge(target, attacker);
    }
    if (target.dead || target.invuln > 0) return 0;
    if (hit.laneCounterToken !== undefined && hit.damage > 0 && attacker instanceof Hero && target instanceof Enemy) {
      this.resolveLaneCounter(attacker, target, hit.laneCounterToken);
    }
    const counter = hit.campaignFinisher;
    if (counter && target === counter.target && attacker instanceof Hero && this.scene.phase === "fight") {
      const report = counter.target.onAerialFinisher(attacker, counter);
      if (report) this.flow.reportBossFinisher(attacker, report);
    }
    const weakStrike = hit.weakPointStrike && hit.damage > 0 && attacker instanceof Hero && target instanceof Enemy
      && this.weakPoints.canImpact(attacker, target, hit.weakPointStrike) ? hit.weakPointStrike : undefined;
    let damage = hit.damage + (weakStrike?.bonus ?? 0);
    let crit = false;
    if (attacker instanceof Hero) {
      damage *= attacker.def.power * attacker.mods.damage;
      damage *= attacker.coreEffects.outgoingDamage(this.combo);
      if (target instanceof Enemy) {
        if (this.flow.exposed(target)) damage *= 1.18;
        damage *= attacker.equipmentEffects.bossDamageScale(target);
      }
      if (hit.shatterBonus && (target.isSlowed() || target.isStunned())) {
        damage *= 1.5;
        this.scene.fx.shards(target.cx, target.cy, PALETTE.cryo, 12, 560);
        this.scene.fx.label(target.cx, target.y - target.bodyH - 28, "PHÁ BĂNG x1.5!", "#7dd3fc");
      }
      if (Math.random() < attacker.mods.crit) {
        damage *= attacker.coreEffects.critDamage;
        crit = true;
      }
      if (this.scene.mode === "pk") damage *= hit.heavy ? 0.6 : 0.65;
    } else if (attacker instanceof Enemy) {
      const pwr = STAGE_POWER[this.scene.stageIndex] ?? 1.75;
      damage *= pwr;
      if (target instanceof Hero) {
        if (target.guardTimer > 0) damage *= 0.35;
        else if (target.superArmor > 0) damage *= 0.5;
      }
      if (attacker.isElite && attacker.affixes.includes("vampiric")) {
        const heal = Math.round(attacker.maxHp * 0.12);
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
        this.scene.fx.label(attacker.x, attacker.y - attacker.bodyH - 20, `+${heal} HP`, "#37ffb0");
      }
    }

    let knock = hit.knock;
    let blocked = false;
    if (target instanceof Enemy) {
      if (target.isElite && target.affixes.includes("teleporter") && Math.random() < 0.28) {
        target.doTeleport();
      }
      const shield = this.flow.exposed(target) ? 1 : target.shieldFactor(hit);
      if (shield < 1) {
        blocked = true;
        damage *= shield;
        knock = (knock ?? 100) * 0.2;
        const sx = target.x + target.facing * target.bodyW * 0.45;
        this.scene.fx.flashCore(sx, target.cy, 0.8);
        this.scene.fx.ring(sx, target.cy, 0x9fe8ff, 60, 220);
        this.scene.fx.sparks(sx, target.cy, 0x9fe8ff, target.facing, 10, 700);
        this.scene.fx.label(target.x, target.y - target.bodyH - 20, "CHẶN", "#9fe8ff");
      }
    }

    const bossWasBroken = target instanceof Enemy && target.isBoss && target.isBroken();
    const coreImpact = weakStrike ? { x: target.cx, y: target.cy, dir: Math.sign(hit.dir) || 1 } : undefined;
    const dealt = target.takeHit({ ...hit, damage, knock, source: attacker });
    if (this.scene.echo && attacker instanceof Hero && target instanceof Enemy && (hit.flow || hit.echoImprint) &&
      (dealt > 0 || (target instanceof EchoWarden && target.railShielded))) {
      this.scene.echo.onContact(attacker, target, hit.flow?.key ?? "U");
    }
    if (dealt <= 0) return 0;

    if (attacker instanceof Hero && target instanceof Enemy) {
      if (coreImpact) {
        this.weakPoints.consume(attacker);
        this.scene.onWeakPointHit(attacker, target, coreImpact);
      } else if (hit.flow && !hit.equipmentEffect) this.weakPoints.noteHit(attacker, target, hit.flow.serial);
    }

    // Posture reduction & bespoke combat markers
    if (attacker instanceof Hero) {
      const basePostureDmg = (hit.heavy ? 45 : 10) * (hit.postureMult ?? 1);
      const isEarth = attacker.def.element === "earth";
      this.damagePosture(target, basePostureDmg * (isEarth ? 2.2 : 1) * attacker.coreEffects.postureDamage);
      attacker.coreEffects.healFromHit(dealt, bossWasBroken);

      if (hit.lifesteal && hit.lifesteal > 0 && attacker.alive) {
        attacker.heal(hit.lifesteal);
        this.scene.fx.label(attacker.x, attacker.y - 165, `+${hit.lifesteal} HP`, "#f0abfc");
      }

      if (hit.ionMark && hit.ionMark > 0 && !target.dead) {
        target.ionMarkTimer = Math.max(target.ionMarkTimer, hit.ionMark);
        this.scene.fx.ring(target.cx, target.cy, 0x35f6ff, 68, 280);
      } else if (target.ionMarkTimer > 0 && attacker.def.element === "plasma" && !target.dead) {
        target.ionMarkTimer = 0;
        const bonus = Math.max(12, Math.round(18 * attacker.def.power * attacker.mods.damage));
        target.takeHit({ damage: bonus, dir: hit.dir, knock: 90, color: 0x35f6ff, source: attacker, campaignPrelude: hit.campaignPrelude });
        this.scene.fx.impactBurst(target.cx, target.cy, PALETTE.plasma, 0.95);
        this.scene.fx.lightning(attacker.cx, attacker.cy, target.cx, target.cy, 0x9ff8ff, 1.15, 1, 160);
        this.scene.fx.number(target.cx, target.y - target.bodyH - 36, bonus, 0x35f6ff, true);
      }

      // Elemental Status & Reactions
      const heroElem = attacker.def.element;
      const mappedElem: "pyro" | "cryo" | "electro" | "geo" | "void" =
        heroElem === "fire" ? "pyro" : heroElem === "volt" ? "electro" : heroElem === "earth" ? "geo" : heroElem === "void" ? "void" : "cryo";
      this.handleElementalReaction(attacker, target, hit.element ?? mappedElem, hit.campaignPrelude);
    }

    const heavy = crit || !!hit.heavy;
    if (!blocked) {
      const hx = target.cx - hit.dir * target.bodyW * 0.12;
      const hy = target.cy - 8;
      this.scene.fx.hit(hx, hy, hit.dir, this.paletteFor(attacker), heavy);
    }
    if (target instanceof Enemy || this.scene.mode === "pk") this.scene.fx.number(target.cx, target.y - target.bodyH - 10, dealt, 0xffffff, crit);
    if (!hit.suppressImpactSound && !coreImpact) {
      if (crit) sfx.crit();
      else if (attacker instanceof Hero && heavy) sfx.elementImpact(attacker.def.element, true);
      else sfx.hit();
    }
    this.hitstop = Math.max(this.hitstop, crit ? 0.075 : heavy ? 0.056 : 0.023);
    if (heavy) {
      this.scene.fx.shake(crit ? 0.011 : 0.009, 145);
      this.scene.fx.zoomPunch(crit ? 0.042 : 0.032, 185);
      this.scene.fx.chromaticHit(crit ? 0.0055 : 0.0038, 0.1);
      if (crit && attacker instanceof Hero) {
        this.scene.fx.impactFrame(this.paletteFor(attacker).light, 50);
      }
    } else if (attacker instanceof Hero && target instanceof Enemy) {
      this.scene.fx.shake(0.0021, 65);
    }

    if (attacker instanceof Hero) {
      const styleRank = this.getStyleRank();
      const tag = hit.heavy ? `${attacker.def.element}_heavy` : `${attacker.def.element}_light`;
      this.addStyle(hit.heavy ? 52 : crit ? 34 : 20, tag);
      this.combo += 1;
      this.peakCombo = Math.max(this.peakCombo, this.combo);
      this.comboTimer = 2.2;
      attacker.gainEnergy(Math.max(1, Math.round(1 * (1 + styleRank.energyBonus))));
      if (this.combo >= 30) {
        attacker.overdriveTimer = 6.0;
      }
      if (this.combo >= 20 && unlockEntry("achievements", "combo_20")) {
        this.scene.events.emit("toast", "Thành tựu: Lưỡi Kiếm Liền Mạch (20 Combo)!");
      }
      if (this.combo >= 50 && unlockEntry("achievements", "combo_50")) {
        this.scene.events.emit("toast", "Thành tựu: Vũ Điệu Hào Quang (50 Combo)!");
      }
      if (target instanceof Enemy) {
        if (hit.flow) this.flow.onHit(attacker, target, hit.flow);
        attacker.equipmentEffects.onHit(target, hit);
      }
    }
    return dealt;
  }

  meleeHit(attacker: Actor, rect: Phaser.Geom.Rectangle, hit: Hit, onContact?: (target: Actor) => void): number {
    if (attacker instanceof Hero && this.scene.projectileSys.deflectAt(rect, attacker)) {
      this.flow.onDefense(attacker);
    }
    let count = 0;
    for (const t of this.targetsFor(attacker)) {
      if (t.dead) continue;
      if (!Phaser.Geom.Intersects.RectangleToRectangle(rect, t.bounds())) continue;
      const strike = hit.weakPointStrike;
      const actual = strike && !Phaser.Geom.Intersects.RectangleToRectangle(rect, weakPointBounds(t))
        ? { ...hit, weakPointStrike: undefined } : hit;
      if (this.scene.dealDamage(attacker, t, actual) > 0) {
        count += 1;
        onContact?.(t);
      }
    }
    return count;
  }

  areaHit(attacker: Actor, cx: number, cy: number, radius: number, hit: Hit, everywhere = false): number {
    const circle = new Phaser.Geom.Circle(cx, cy, radius);
    let count = 0;
    for (const t of this.targetsFor(attacker)) {
      if (t.dead) continue;
      if (everywhere || Phaser.Geom.Intersects.CircleToRectangle(circle, t.bounds())) {
        const dir = Math.sign(t.x - attacker.x) || attacker.facing;
        const weakPointStrike = hit.weakPointStrike && (everywhere || Phaser.Geom.Intersects.CircleToRectangle(circle, weakPointBounds(t)))
          ? hit.weakPointStrike : undefined;
        if (this.scene.dealDamage(attacker, t, { ...hit, dir, weakPointStrike }) > 0) count += 1;
      }
    }
    return count;
  }

  enemyAttack(enemy: Enemy, rect: Phaser.Geom.Rectangle, hit: Hit) {
    // 7.1 Clash / Parry Check
    for (const h of this.scene.heroes) {
      if (h.canClash) {
        if (Phaser.Geom.Intersects.RectangleToRectangle(rect, h.bounds())) {
          // Trigger Parry!
          this.scene.fx.clashSpark(h.cx + h.facing * 35, h.cy, h.facing);
          sfx.parry();
          voice.playAnnouncer("parry");
          this.hitstop = 0.09;
          enemy.vx = -enemy.facing * 380;
          enemy.hitstun = 0.6;
          this.damagePosture(enemy, 140);
          this.addStyle(145, "parry");
          h.gainEnergy(25);
          h.coreEffects.parry();
          this.flow.onDefense(h);
          this.scene.score += 250;
          this.scene.fx.label(h.cx, h.y - h.bodyH - 25, "ĐỠ CHUẨN", "#ffe45c");
          if (unlockEntry("achievements", "parry_master")) {
            this.scene.events.emit("toast", "Thành tựu: Bậc Thầy Giao Kiếm!");
          }
          return;
        }
      }
    }
    this.meleeHit(enemy, rect, { ...hit, source: enemy });
  }
}
