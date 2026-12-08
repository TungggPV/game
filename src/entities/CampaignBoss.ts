import Phaser from "phaser";
import { CAMPAIGN_BOSS_DIFFICULTIES, CAMPAIGN_PHASE_GATES, type CampaignBossDef, type CampaignBossDifficulty, type CampaignMove } from "../config/campaignBosses";
import { DEPTH, hex } from "../config/constants";
import { riftEnemyTexture } from "../config/enemyArt";
import { inSetCounterWindow, type EquipmentSet, type SetCounterWindup } from "../config/equipment";
import type { StatusEffect } from "../config/heroes";
import type { GameScene } from "../scenes/GameScene";
import { isMobileUi } from "../systems/controls";
import type { FlowKey } from "../systems/CombatFlow";
import type { CampaignFinisherHit, CampaignCounterSound } from "../systems/aerialFinishers";
import { playCampaignCounterFx } from "../systems/campaignCounterFx";
import { drawBossExposure, showBossExposure } from "../systems/campaignBossResponseFx";
import { sfx } from "../systems/sfx";
import type { Hit } from "./Actor";
import { Enemy, LANE_BREAK_DURATION } from "./Enemy";
import type { Hero } from "./Hero";
import type { BossCameraDanger } from "../systems/BossCameraMotion";

type Lane = { left: number; right: number; height: number; clearance?: number };
type Attack = {
  move: CampaignMove;
  beat?: number;
  sequence?: number;
  reprisal?: number;
  entry?: number;
  lanes: Lane[];
  safe?: Lane;
  start: number;
  end: number;
  hit: Set<Hero>;
};

const SHIFT = 0.84;
const RUSH = 0.42;
const IMPACT = 0.3;
const MELT_TIME = 0.48;
const FINISHER_HEALTH_RESERVE = 26;
const SAFE = 0x87ffca;
const NIGHTMARE = CAMPAIGN_BOSS_DIFFICULTIES.nightmare.color;
const OVERHEAD_CLEARANCE = 64;
const OVERHEAD_HEIGHT = 340;
const TOUCH = { J: "ĐÁNH", K: "1", L: "2" } as const;

export class CampaignBoss extends Enemy {
  private readonly floorArt: Phaser.GameObjects.Graphics;
  private readonly coreArt: Phaser.GameObjects.Graphics;
  private attack?: Attack;
  private turn = 0;
  private shift = 0;
  private elapsed = 0;
  private plates = 1;
  private brokenMax = 1;
  private signatureSerial = 0;
  private reprisalPending = false;
  private exposureAge = Infinity;
  private exposureFacing = 1;
  private meltingArmor?: { hero: Hero; time: number; counter: CampaignFinisherHit };
  private readonly responseMoves: readonly CampaignMove[];

  constructor(scene: GameScene, readonly profile: CampaignBossDef, x: number, scale: number, readonly difficulty: CampaignBossDifficulty = "normal") {
    const artwork = profile.artKey && scene.textures.exists(profile.artKey) ? profile.artKey : undefined;
    const sprite = artwork ?? riftEnemyTexture(profile.rule === "ordered" ? "aegis" : profile.enemy.type);
    super(scene, profile.enemy.type, x, scale * CAMPAIGN_BOSS_DIFFICULTIES[difficulty].hp,
      { ...profile.enemy, sprite, artFacing: artwork ? profile.enemy.artFacing : 1 });
    const response = profile.response;
    this.responseMoves = !response ? [] : difficulty === "nightmare" ? [...response.moves, response.nightmare.move] : response.moves;
    this.maxPosture = this.posture = this.maxShieldHp = this.shieldHp = 0;
    this.floorArt = scene.add.graphics().setDepth(DEPTH.floor + 3);
    this.coreArt = scene.add.graphics().setDepth(DEPTH.enemy + 2).setBlendMode(Phaser.BlendModes.ADD);
    this.setState("recover", 0.85);
  }

  override get isBoss() { return true; }
  get phaseSpec() { return this.profile.phases[this.phase - 1]; }
  get transforming() { return this.shift > 0; }
  get counterattacking() { return this.reprisalPending || this.attack?.reprisal !== undefined; }
  private get reprisalGuard() { return this.difficulty === "nightmare" && this.counterattacking; }
  private get armored() { return this.profile.rule === "plating" || this.profile.rule === "layered"; }
  private get plateCount() { return this.profile.rule === "layered" && this.phase > 1 ? 2 : 1; }
  get signatureWindup() { return this.state === "windup" && this.attack?.beat !== undefined; }
  get interruptible() { return this.signatureWindup && this.attack?.beat === 0; }
  override get cameraDanger(): BossCameraDanger | undefined {
    const cast = this.attack;
    if (!this.attackIntent || !cast || (cast.beat === undefined && cast.reprisal === undefined && !cast.safe)) return undefined;
    return { zones: cast.lanes, safe: cast.safe };
  }
  get castProgress() {
    return this.attack && this.state === "windup" ? Phaser.Math.Clamp(1 - this.timer / this.attack.move.warning, 0, 1) : 0;
  }
  get meter() {
    if (this.isBroken()) return this.brokenTimer / this.brokenMax;
    if (this.armored) return this.plates / this.plateCount;
    return this.castProgress;
  }
  get pairLabel() {
    const labels = this.phaseSpec.pair.map((key) => isMobileUi() ? TOUCH[key] : key);
    return labels.join(this.profile.rule === "ordered" ? " → " : " + ");
  }
  get cue() {
    if (this.transforming) return "CHUYỂN PHA";
    if (this.isBroken()) return this.profile.response ? `${this.profile.response.exposed} · LỘ LÕI` : "LỘ LÕI · TẤN CÔNG";
    const reprisal = this.attack?.reprisal;
    if (reprisal !== undefined && this.attack) return `${reprisal + 1}/${this.responseMoves.length} ${this.attack.move.name.toUpperCase()} · ${this.guardHint(this.attack)}`;
    if (this.reprisalPending) return "SẮP PHẢN CÔNG";
    if (this.state !== "windup" || !this.attack) {
      if (this.meltingArmor) return `LAM HỎA ĐANG NUNG GIÁP · ${this.plates}/${this.plateCount} LỚP`;
      return this.armored ? `${this.pairLabel} PHÁ GIÁP · ${this.plates}/${this.plateCount} LỚP`
        : `${this.pairLabel} NGẮT KHI BOSS NẠP`;
    }
    const { move, beat } = this.attack;
    const guard = this.guardHint(this.attack);
    const title = move.name.toUpperCase();
    if (beat === undefined) return `${title} · ${guard}`;
    const counter = this.armored ? `${this.pairLabel} PHÁ GIÁP (${this.plates})` : `${this.pairLabel} NGẮT CHIÊU`;
    const sequence = this.phaseSpec.signature.length > 1 ? ` ${beat + 1}/${this.phaseSpec.signature.length}` : "";
    return `${title}${sequence} · ${beat === 0 || this.armored ? counter + " / " : ""}${guard}`;
  }

  private guardHint(cast: Attack) {
    if (cast.move.layout === "overhead") return "ĐỨNG DƯỚI VỆT CHÉM";
    return cast.safe ? "VÀO Ô XANH" : cast.move.shape === "pillars" ? "RỜI VÙNG SÁNG" : "NHẢY QUA";
  }

  private nightmareStrike(cast: Attack) {
    return this.difficulty === "nightmare" && cast.reprisal === this.responseMoves.length - 1;
  }

  override shieldFactor(_hit: Hit): number {
    if (this.isBroken()) return 1;
    if (this.armored) return this.profile.rule === "layered" ? 0.38 : 0.52;
    return this.interruptible ? 0.62 : 1;
  }

  override applyStatus(effect: StatusEffect) {
    if (effect.kind !== "stun") super.applyStatus(effect);
  }

  canFlow(previous: FlowKey, current: FlowKey) {
    if (this.dead || this.transforming || this.isBroken() || this.reprisalGuard || (!this.armored && !this.interruptible)) return false;
    const [first, second] = this.phaseSpec.pair;
    return previous === first && current === second
      || (this.profile.rule !== "ordered" && previous === second && current === first);
  }

  onFlow(previous: FlowKey, current: FlowKey, perfect: boolean, hero: Hero) {
    if (!this.canFlow(previous, current)) return;
    if (this.armored) return this.chipArmor(hero, perfect ? 2 : 1, "VỠ LỚP KHIÊN NGOÀI");
    return this.openCore(hero, true);
  }

  onCircuitPulse(hero: Hero) {
    if (this.dead || this.transforming || this.isBroken() || this.reprisalGuard) return;
    if (this.armored) return this.chipArmor(hero, 1, "XUNG NGƯỢC · BONG MỘT LỚP GIÁP", "XUNG NGƯỢC · VỠ GIÁP", 2.8);
    if (this.interruptible) return this.openCore(hero, true, "XUNG NGƯỢC · NGẮT TUYỆT KỸ", 2.8);
  }

  override get canLaneCounter() { return super.canLaneCounter && !this.transforming; }

  override onLaneCounter(hero: Hero) {
    if (!this.canLaneCounter) return;
    const interrupted = this.state === "windup";
    return this.openCore(hero, interrupted, interrupted ? "BẺ MẠCH · NGẮT CHIÊU" : "BẺ MẠCH · LỘ LÕI", LANE_BREAK_DURATION);
  }

  onSetArmorStrike(hero: Hero) {
    if (!this.armored || this.dead || this.transforming || this.isBroken() || this.reprisalGuard) return false;
    this.chipArmor(hero, 1, "NUNG GIÁP · BONG MỘT LỚP", "NUNG GIÁP · LỘ LÕI");
    return true;
  }

  getSetCounterWindup(set: EquipmentSet): SetCounterWindup | undefined {
    if (this.dead || this.transforming || this.isBroken() || this.reprisalGuard || this.state !== "windup" || !this.attack) return;
    if (set === "forge" ? !this.armored : !this.signatureWindup) return;
    return { progress: this.castProgress, duration: this.attack.move.warning };
  }

  onSetUltimateBreak(hero: Hero, set: EquipmentSet) {
    const opening = this.getSetCounterWindup(set);
    if (!opening || !inSetCounterWindow(set, opening.progress)) return;
    if (set === "forge") return this.chipArmor(hero, 2, "THIÊN CHÙY · VỠ LỚP NGOÀI", "THIÊN CHÙY · PHÁ GIÁP", 3.5);
    return set === "rift" ? this.openCore(hero, true, "ẢNH TRẢM · NGẮT NHỊP NẠP", 3)
      : this.openCore(hero, true, "THIÊN PHÁ · CẮT TUYỆT KỸ", 3.7);
  }

  behind(hero: Hero) { return (hero.cx - this.cx) * this.facing < -22; }

  aerialOpening(id: CampaignFinisherHit["id"], hero: Hero, lead: number): { ready: boolean; text: string; signature?: number } {
    if (this.dead || this.transforming || this.isBroken() || this.invuln > 0) {
      return { ready: false, text: this.isBroken() ? "LÕI ĐANG LỘ" : "CHỜ BOSS ỔN ĐỊNH" };
    }
    if (this.reprisalGuard) return { ready: false, text: "CHỜ HẾT PHẢN CÔNG" };
    if (id === "silver-rail" || id === "forge-meteor" || id === "blood-cross") {
      if (!this.armored) return { ready: false, text: "CẦN BOSS CÒN GIÁP" };
      if (id === "forge-meteor") return { ready: true, text: "NUNG GIÁP HAI NHỊP" };
      if (id === "blood-cross" && !this.behind(hero)) return { ready: true, text: "PHÁ 1 LỚP · RA SAU ĐỂ PHÁ 2" };
      return { ready: true, text: id === "blood-cross" ? "SAU LƯNG · PHÁ 2 LỚP" : "XUYÊN TỐI ĐA 2 LỚP GIÁP" };
    }
    const cast = this.attack;
    if (!cast || cast.beat === undefined || cast.sequence === undefined) return { ready: false, text: "CHỜ BOSS NẠP TUYỆT KỸ" };
    const next = this.phaseSpec.signature[cast.beat + 1];
    const guardedLead = lead + 0.035;
    if (id === "forge-eruption" && this.state === "active" && next && this.timer + next.warning > guardedLead) {
      return { ready: true, text: "CẮT NHỊP KẾ", signature: cast.sequence };
    }
    if (!this.signatureWindup) return { ready: false, text: "NHỊP NGẮT ĐÃ QUA" };
    if (this.timer <= guardedLead) {
      if (id === "forge-eruption" && next && this.timer + (cast.move.shape === "rush" ? RUSH : IMPACT) + next.warning > guardedLead) {
        return { ready: true, text: "CẮT NHỊP KẾ", signature: cast.sequence };
      }
      return { ready: false, text: "NHỊP NGẮT ĐÃ QUA" };
    }
    if (id === "blood-collapse" && this.castProgress + (lead - 0.025) / cast.move.warning < 0.5) {
      return { ready: false, text: "CHỜ QUA NỬA THANH NẠP" };
    }
    return { ready: true, text: id === "blood-collapse" ? "KHÓA LÕI SAU NỬA THANH" : "NGẮT TUYỆT KỸ", signature: cast.sequence };
  }

  onAerialFinisher(hero: Hero, finisher: CampaignFinisherHit) {
    if (this.dead || this.transforming || this.isBroken() || this.reprisalGuard || this.phase !== finisher.phase) return;
    if (finisher.signature !== undefined && finisher.signature !== this.attack?.sequence) return;
    const cast = this.attack;
    const winding = this.signatureWindup;
    switch (finisher.id) {
      case "silver-rail":
        if (this.armored) return this.chipArmor(hero, 2, "GIÁP THỦNG", "NGUYỆT QUANG · XUYÊN GIÁP", 2.7, finisher);
        break;
      case "silver-crescents":
        if (winding) return this.openCore(hero, true, "HỘI TỤ · NGẮT NHỊP NẠP", 2.7, finisher);
        break;
      case "forge-meteor": {
        if (!this.armored) break;
        const report = this.chipArmor(hero, 1, "LAM HỎA · NUNG LỚP GIÁP CÒN LẠI", "LAM HỎA · GIÁP TAN CHẢY", 3.0, finisher);
        if (!this.isBroken()) this.meltingArmor = { hero, time: MELT_TIME, counter: finisher };
        return report;
      }
      case "forge-eruption": {
        const nextBeat = this.state === "active" && cast?.beat !== undefined && cast.beat + 1 < this.phaseSpec.signature.length;
        if (winding || nextBeat) {
          const cutsChain = nextBeat || (cast?.beat ?? 0) > 0;
          return this.openCore(hero, true, cutsChain ? "SONG TRỤ · CẮT NHỊP KẾ" : "SONG TRỤ · DỘI NGƯỢC XUNG", 3.1, finisher);
        }
        break;
      }
      case "blood-cross":
        if (this.armored) return this.chipArmor(hero, finisher.rear ? 2 : 1, "HUYẾT LIỀM · XÉ MỘT LỚP GIÁP",
          finisher.rear ? "HUYẾT LIỀM · XÉ GIÁP TỪ SAU" : "HUYẾT LIỀM · GIÁP VỠ", finisher.rear ? 3.4 : 2.35, finisher);
        break;
      case "blood-collapse":
        if (winding && this.castProgress >= 0.5) return this.openCore(hero, true, "HUYẾT NGUYỆT · KHÓA LÕI", 4.0, finisher);
        break;
    }
  }

  private finisherFx(hero: Hero, counter: CampaignFinisherHit, kind: CampaignCounterSound) {
    counter.sound = kind;
    playCampaignCounterFx(this.scene, hero, this, counter, kind);
  }

  private chipArmor(hero: Hero, count: number, partial: string, notice?: string, duration?: number, counter?: CampaignFinisherHit) {
    this.plates = Math.max(0, this.plates - count);
    if (this.plates === 0) return this.openCore(hero, this.signatureWindup, notice, duration, counter);
    const { fx } = this.scene;
    const { light } = this.profile.palette;
    if (counter) this.finisherFx(hero, counter, "chip");
    else {
      fx.shards(this.cx, this.cy, this.profile.palette, 12, 440);
      fx.ring(this.x, this.cy, light, 145, 290);
      sfx.campaignBoss(this.profile.note, "break");
    }
    fx.label(this.x, this.y - this.bodyH - 60, partial, hex(light));
    return partial;
  }

  protected openCore(hero: Hero, interrupted: boolean, notice?: string, duration = interrupted ? 3.2 : 2.5, counter?: CampaignFinisherHit) {
    const { fx } = this.scene;
    const { main, light } = this.profile.palette;
    const response = this.profile.response;
    if (response) {
      this.exposureAge = 0;
      this.exposureFacing = Math.sign(hero.cx - this.cx) || this.facing;
      this.reprisalPending ||= interrupted || this.difficulty === "nightmare";
    }
    this.plates = 0;
    this.meltingArmor = undefined;
    if (interrupted) this.scene.bossInterrupts += 1;
    this.cancel();
    this.vx = this.vy = 0;
    this.brokenTimer = this.brokenMax = duration;
    this.setState("recover", this.brokenTimer + 0.28);
    this.impulse(response ? 1.06 : 1.29, response ? 0.94 : 0.73);
    hero.gainEnergy(interrupted ? 22 : 12);
    this.scene.combatSys.addStyle(interrupted ? 240 : 165, "boss-counter");
    this.scene.score += interrupted ? 950 : 400;
    if (counter) this.finisherFx(hero, counter, "counter");
    if (response) {
      showBossExposure(this.scene, this, response.kind, this.exposureFacing);
      sfx.campaignBossResponse(response.kind, "open");
    }
    if (!counter && !response) {
      fx.impactFrame(light, 65);
      fx.shockRing(this.cx, this.cy, interrupted ? 360 : 250, main, 420);
      fx.shards(this.cx, this.cy, this.profile.palette, interrupted ? 26 : 18, 660);
      fx.lightning(hero.cx, hero.cy, this.cx, this.cy, light, 1.3, 3, 240);
      fx.shake(interrupted ? 0.017 : 0.011, 220);
      fx.zoomPunch(0.032, 245);
      sfx.campaignBoss(this.profile.note, "break");
    }
    const label = notice ?? (interrupted ? "ĐÃ NGẮT TUYỆT KỸ" : response?.exposed ?? "GIÁP VỠ · LỘ LÕI");
    fx.label(this.x, this.y - this.bodyH - 67, label, hex(light));
    return label;
  }

  protected override capDamage(damage: number, hit: Hit) {
    const ratio = CAMPAIGN_PHASE_GATES[this.phase - 1] ?? 0;
    const gate = Math.ceil(this.maxHp * ratio);
    const prelude = hit.campaignPrelude;
    // This ultimate's opening hits leave room for its final strike and the burn ticks during its windup.
    const preludeReserve = prelude?.target === this && prelude.phase === this.phase ? FINISHER_HEALTH_RESERVE : 0;
    // Let the second Lam Hỏa beat finish while these plates still exist.
    const reserve = Math.max(preludeReserve, this.meltingArmor ? 1 : 0);
    return Math.max(0, Math.min(damage, this.hp - gate - reserve));
  }

  protected override statusDamage(damage: number, color: number) {
    return this.takeHit({ damage, color, dir: 0, knock: 0 });
  }

  protected override onHurt(hit: Hit, _dealt: number) {
    this.vx = this.vy = 0;
    if (this.phase === 3 || this.hp > Math.ceil(this.maxHp * CAMPAIGN_PHASE_GATES[this.phase - 1])) {
      if (hit.heavy) this.impulse(1.09, 0.92);
      return;
    }
    if (!this.isBroken()) this.exposureAge = Infinity;
    this.phase = this.phase === 1 ? 2 : 3;
    this.enraged = this.phase === 3;
    this.plates = this.plateCount;
    this.meltingArmor = undefined;
    this.brokenTimer = 0;
    this.turn = this.phase === 3 ? 1 : 0;
    this.shift = this.invuln = SHIFT;
    this.cancel();
    this.setState("recover", SHIFT + 0.24);
    this.impulse(1.27, 0.79);
    const { fx } = this.scene;
    const { main, light } = this.profile.palette;
    this.scene.events.emit("toast", `Pha ${this.phase}/3 · ${this.phaseSpec.name}`);
    fx.pillar(this.x, main, 2, 1.35, 510);
    fx.rimGlow(main, 620, 0.23);
    fx.shockRing(this.cx, this.cy, 330, light, 520);
    fx.ring(this.x, this.y - 4, main, 440, 550, 0.24);
    fx.shards(this.cx, this.cy, this.profile.palette, 20, 600);
    fx.shake(0.015, 280);
    sfx.campaignBoss(this.profile.note, "shift");
  }

  override update(dt: number) {
    if (this.scene.phase === "over" && !this.dead) {
      this.cancel();
      this.coreArt.clear();
      return;
    }
    const wasBroken = this.isBroken();
    this.shift = Math.max(0, this.shift - dt);
    this.elapsed += dt;
    this.exposureAge += dt;
    super.update(dt);
    if (wasBroken && !this.isBroken()) this.plates = this.plateCount;
    const melt = this.meltingArmor;
    if (melt && !this.dead && !this.transforming && !this.isBroken()) {
      melt.time -= dt;
      if (melt.time <= 0) {
        this.meltingArmor = undefined;
        const report = this.chipArmor(melt.hero, 1, "LAM HỎA · GIÁP NỨT", "LAM HỎA · GIÁP TAN CHẢY", 3.0, melt.counter);
        sfx.playAerialFinisher("forge-meteor", melt.counter.sound ?? "counter", 1, 0);
        this.scene.combatSys.flow.reportBossFinisher(melt.hero, report);
      }
    }
    if (this.attack && this.state !== "windup" && this.state !== "active") this.cancel();
    this.draw();
  }

  protected override poseForState() {
    const pose = this.profile.response?.pose;
    if (!pose || (!this.isBroken() && !this.transforming) || this.dead || this.exposureAge >= pose.time) return;
    const force = (1 - this.exposureAge / pose.time) ** 1.45;
    const s = this.sprite;
    s.setPosition(s.x + pose.skid * force * this.exposureFacing, s.y - pose.lift * force)
      .setScale(s.scaleX * Phaser.Math.Linear(1, pose.scaleX, force), s.scaleY * Phaser.Math.Linear(1, pose.scaleY, force))
      .setRotation(s.rotation + pose.tilt * force * this.exposureFacing);
  }

  protected override ai(hero: Hero, dt: number, speed: number) {
    if (this.attack) {
      const cast = this.attack;
      if (this.state === "windup") {
        if (cast.entry !== undefined) {
          const drift = Phaser.Math.Clamp(this.castProgress / 0.48, 0, 1);
          this.x = Phaser.Math.Linear(cast.entry, cast.start, Phaser.Math.Easing.Sine.InOut(drift));
          this.vx = 0;
        }
        if (this.timer <= 0) this.resolveAttack(cast);
        return;
      }
      if (this.state === "active") {
        if (cast.move.shape === "rush") {
          const t = Phaser.Math.Clamp(1 - this.timer / RUSH, 0, 1);
          const x = Phaser.Math.Linear(cast.start, cast.end, t);
          this.strike(cast, [this.rushLane(this.x, x, cast.move.layout === "overhead")]);
          this.x = x;
          this.vx = 0;
        }
        if (this.timer <= 0) {
          const reply = cast.reprisal === undefined ? undefined : cast.reprisal + 1;
          const response = reply === undefined ? undefined : this.responseMoves[reply];
          const next = cast.beat === undefined ? undefined : this.phaseSpec.signature[cast.beat + 1];
          if (response && reply !== undefined) this.begin(response, hero, undefined, cast.safe, reply);
          else if (next && cast.beat !== undefined) this.begin(next, hero, cast.beat + 1, cast.safe);
          else {
            this.cancel();
            this.setState("recover", cast.reprisal !== undefined ? 1.07 : cast.beat === undefined ? 0.88 : 1.45);
          }
        }
        return;
      }
    }
    if (this.state === "recover" && this.timer > 0) return;
    if (this.reprisalPending && this.responseMoves.length) {
      this.reprisalPending = false;
      this.begin(this.responseMoves[0], hero, undefined, undefined, 0);
      return;
    }
    const signature = this.turn % 2 === 1;
    const move = signature ? this.phaseSpec.signature[0] : this.phaseSpec.pattern;
    this.facing = hero.x >= this.x ? 1 : -1;
    const preferred = signature ? Math.min(move.reach * 0.76, 270) : Math.min(move.reach * 0.77, 450);
    if ((move.shape === "quake" || move.shape === "rush" || signature) && Math.abs(hero.x - this.x) > Math.max(preferred, 238)) {
      this.state = "move";
      this.vx += (this.facing * this.def.speed * speed - this.vx) * Math.min(1, dt * 11);
      return;
    }
    this.turn += 1;
    if (!signature || !this.startSignature(hero)) this.begin(move, hero, signature ? 0 : undefined);
  }

  protected startSignature(_hero: Hero) { return false; }

  private rushLane(start: number, end: number, overhead: boolean): Lane {
    return {
      left: Math.max(this.scene.arenaMin, Math.min(start, end) - 58),
      right: Math.min(this.scene.arenaMax, Math.max(start, end) + 58),
      height: overhead ? OVERHEAD_HEIGHT : 96,
      clearance: overhead ? OVERHEAD_CLEARANCE : undefined,
    };
  }

  private begin(move: CampaignMove, hero: Hero, beat?: number, lastSafe?: Lane, reprisal?: number) {
    this.facing = hero.x >= this.x ? 1 : -1;
    this.vx = 0;
    const { arenaMin, arenaMax, fx } = this.scene;
    const [min, max] = [arenaMin, arenaMax];
    const lane = (x: number, x2: number, height: number): Lane => ({
      left: Phaser.Math.Clamp(x, min, max), right: Phaser.Math.Clamp(x2, min, max), height,
    });
    const entry = move.layout === "flank" ? this.x : undefined;
    let start = this.x;
    if (entry !== undefined) {
      start = Phaser.Math.Clamp(hero.x + this.facing * 280, min + 86, max - 86);
      if (Math.abs(start - hero.x) < 105) start = Phaser.Math.Clamp(hero.x - this.facing * 260, min + 86, max - 86);
      this.facing = hero.x >= start ? 1 : -1;
    }
    if (move.layout === "retrace" && this.attack) this.facing = Math.sign(this.attack.start - start) || -this.facing;
    const end = Phaser.Math.Clamp(start + this.facing * move.reach, min + this.bodyW * 0.3, max - this.bodyW * 0.3);
    const sequence = beat === 0 ? ++this.signatureSerial : beat === undefined ? undefined : this.attack?.sequence;
    const cast: Attack = { move, start, end, lanes: [], beat, sequence, entry, reprisal, hit: new Set() };
    if (move.shape === "rush") cast.lanes.push(this.rushLane(start, end, move.layout === "overhead"));
    else if (move.shape === "quake") cast.lanes.push(lane(this.x - move.reach, this.x + move.reach, 78));
    else if (move.layout === "side-wall" || move.layout === "offset-wall") {
      const margin = move.reach + 58;
      const aim = move.layout === "offset-wall" ? hero.x + (hero.x > (min + max) / 2 ? -194 : 194) : hero.x;
      const center = Phaser.Math.Clamp(aim, min + margin, max - margin);
      cast.safe = lane(center - move.reach, center + move.reach, 440);
      for (const [left, right] of [[min, cast.safe.left], [cast.safe.right, max]]) {
        if (right > left) cast.lanes.push(lane(left, right, 440));
      }
    } else if (move.layout === "vents" && this.attack?.lanes.length) {
      const last = [...this.attack.lanes].sort((a, b) => a.left - b.left);
      const gaps = [min, ...last.map(({ right }) => right)].map((left, i) => [left, last[i]?.left ?? max]);
      for (const [left, right] of gaps.slice(0, move.count)) {
        if (right - left < 46) continue;
        const x = (left + right) / 2;
        cast.lanes.push(lane(x - move.reach, x + move.reach, 410));
      }
    } else if (move.shape === "pillars") {
      const count = move.count ?? 1;
      const stride = move.reach * 2 + 74;
      const anchor = Phaser.Math.Clamp(hero.x, min + move.reach + 12, max - move.reach - 12);
      const centers = [anchor, anchor - stride, anchor + stride, anchor - 2 * stride, anchor + 2 * stride]
        .filter((x) => x > min + move.reach && x < max - move.reach);
      for (const x of centers.slice(0, count)) cast.lanes.push(lane(x - move.reach, x + move.reach, 375));
    } else {
      const middle = (min + max) / 2;
      const from = lastSafe ? (lastSafe.left + lastSafe.right) / 2 : hero.x;
      const aim = move.layout === "mirror" && lastSafe ? 2 * middle - from : from + (from > middle ? -274 : 274);
      const safeX = Phaser.Math.Clamp(aim, min + 155, max - 155);
      cast.safe = lane(safeX - move.reach, safeX + move.reach, 500);
      cast.lanes.push(lane(min, cast.safe.left, 630), lane(cast.safe.right, max, 630));
    }
    this.attack = cast;
    this.move = this.def.type === "aegis_prime" ? "bash" : move.shape === "rush" ? "charge" : move.shape === "quake" ? "slam" : "beam";
    this.setState("windup", move.warning);
    if (beat === 0) {
      for (const pilot of this.scene.heroes) {
        if (!pilot.dead && pilot.energy < 48) pilot.gainEnergy(48 - pilot.energy);
      }
      fx.ring(this.cx, this.cy, this.profile.palette.light, 190, 540);
      fx.rimGlow(this.profile.palette.main, 440, 0.16);
    }
    if (reprisal === 0 && this.profile.response) {
      sfx.campaignBossResponse(this.profile.response.kind, "reply");
      fx.ring(start, this.cy, this.profile.palette.light, 155, 453, 0.73);
    }
    if (this.nightmareStrike(cast) && this.profile.response) {
      sfx.campaignBossResponse(this.profile.response.kind, "nightmare-warn");
      fx.rimGlow(NIGHTMARE, 610, 0.23);
      fx.ring(start, this.cy, NIGHTMARE, 240, 540, 0.56);
    }
    fx.ring(this.x, this.y - 3, this.profile.palette.main, beat === undefined ? 124 : 208, 480, 0.25);
    sfx.campaignBoss(this.profile.note, beat === 0 ? "signature" : "warn");
  }

  private resolveAttack(cast: Attack) {
    const { move, lanes } = cast;
    const { fx, groundY: ground } = this.scene;
    const nightmare = this.nightmareStrike(cast);
    const palette = nightmare ? { ...this.profile.palette, light: 0xffedbf } : this.profile.palette;
    this.resolveSafeLaneDodge(cast.safe);
    this.setState("active", move.shape === "rush" ? RUSH : IMPACT);
    this.impulse(1.18, 0.85);
    sfx.campaignBoss(this.profile.note, "strike");
    if (nightmare && this.profile.response) {
      sfx.campaignBossResponse(this.profile.response.kind, "nightmare-hit");
      fx.shockRing(this.cx, this.cy, 345, NIGHTMARE, 450);
      fx.rimGlow(NIGHTMARE, 380, 0.20);
    }
    if (move.shape === "rush") {
      const y = move.layout === "overhead" ? ground - 172 : ground - 53;
      fx.lightning(cast.start, y, cast.end, y - 30, palette.main, 1.35, 3, 390);
      fx.slash(this.x + this.facing * 52, move.layout === "overhead" ? y : this.cy, this.facing, palette,
        { scale: 2.05, sweep: 1.55, tilt: 0.32, duration: 300 });
    } else {
      this.strike(cast, lanes);
      if (move.shape === "quake") {
        fx.explosion(this.x, ground - 14, palette, 132);
        fx.ring(this.x, ground - 4, palette.light, move.reach, 460, 0.22);
        fx.ring(this.x, ground - 9, palette.main, move.reach * 0.8, 530, 0.16);
      } else for (const { left, right } of lanes) {
        const x = (left + right) / 2;
        const w = Math.min(5, (right - left) / 59);
        fx.pillar(x, palette.main, w, cast.safe ? 1.85 : 1.2, 500);
        fx.shards(x, ground - 17, palette, cast.safe ? 16 : 9, 670);
        fx.ring(x, ground - 2, palette.light, Math.min(380, (right - left) / 2), 510, 0.24);
        if (move.layout === "side-wall" || move.layout === "offset-wall") {
          fx.lightning(left, ground - 120, right, ground - 120, palette.light, 1.65, 3, 380);
          fx.lightning(left, ground - 278, right, ground - 278, palette.main, 1.4, 2, 350);
        } else if (cast.safe) fx.lightning(left + 18, ground - 15, right - 18, ground - 303, palette.light, 1.3, 2, 350);
      }
    }
    if (cast.beat !== undefined) {
      fx.shockRing(this.cx, this.cy, 280, palette.light, 340);
      fx.chromaticHit(0.005, 0.16);
      fx.rimGlow(palette.main, 530, 0.23);
    }
    fx.shake(cast.safe ? 0.017 : 0.009, 290);
  }

  private strike(cast: Attack, lanes: Lane[]) {
    for (const hero of this.scene.heroes) {
      if (hero.dead || cast.hit.has(hero)) continue;
      if (cast.safe && hero.x >= cast.safe.left && hero.x <= cast.safe.right) continue;
      const altitude = this.scene.groundY - hero.y;
      if (!lanes.some(({ left, right, height, clearance }) => hero.x >= left && hero.x <= right && altitude < height
        && (clearance === undefined || altitude >= clearance))) continue;
      cast.hit.add(hero);
      this.scene.dealDamage(this, hero, {
        damage: Math.round(cast.move.damage * CAMPAIGN_BOSS_DIFFICULTIES[this.difficulty].damage),
        dir: Math.sign(hero.x - this.x) || this.facing, knock: 310,
        launch: 270, color: this.profile.palette.main, heavy: true,
      });
    }
  }

  private draw() {
    const g = this.floorArt.clear();
    const aura = this.coreArt.clear();
    if (this.dead) return;
    const { main, light } = this.profile.palette;
    const { groundY } = this.scene;
    const cast = this.attack;
    const warning = this.state === "windup";
    const progress = this.castProgress;
    if (cast) {
      const alpha = warning ? 0.4 + progress * 0.47 : Math.max(0, this.timer / RUSH) * 0.75;
      const accent = this.nightmareStrike(cast) ? NIGHTMARE : main;
      for (const { left, right, height, clearance = 0 } of cast.lanes) {
        const width = right - left;
        const top = groundY - height;
        const bottom = groundY - clearance;
        g.fillStyle(accent, alpha * 0.25).fillRect(left, top, width, height - clearance);
        g.lineStyle(2, accent, alpha).strokeRect(left, top, width, height - clearance);
        g.fillStyle(light, alpha).fillRect(left, bottom - 6, width * (warning ? progress : 1), 4);
        for (let x = left + 18; x < right - 13; x += 39) {
          g.lineStyle(1.5, light, alpha * 0.57).lineBetween(x - 8, bottom - 11, x + 7, bottom - 30);
        }
      }
      if (cast.safe) {
        const { left, right } = cast.safe;
        g.fillStyle(SAFE, 0.12).fillRect(left, groundY - 175, right - left, 175);
        g.lineStyle(2, SAFE, 0.89).strokeRect(left, groundY - 175, right - left, 175);
        for (let x = left + 28; x < right - 18; x += 40) {
          g.lineBetween(x - 9, groundY - 20, x, groundY - 9).lineBetween(x, groundY - 9, x + 9, groundY - 20);
        }
      }
      if (warning && cast.entry !== undefined) {
        for (let i = 0; i < 6; i++) {
          const from = Phaser.Math.Linear(cast.entry, cast.start, i / 6);
          const to = Phaser.Math.Linear(cast.entry, cast.start, (i + 0.52) / 6);
          g.lineStyle(3, light, alpha * 0.69).lineBetween(from, groundY - 110, to, groundY - 110);
        }
        g.lineStyle(2, main, alpha).strokeEllipse(cast.start, groundY - 3, 102, 23);
      }
    }
    const radius = this.bodyW * (this.isBroken() ? 0.25 : 0.33) * (1 + 0.13 * progress);
    const count = 3 + this.phase;
    const spin = this.elapsed * (this.profile.rule === "ordered" ? -2.8 : 1.5);
    const glow = this.interruptible || (this.armored && !this.isBroken()) ? 0.7 : 0.23;
    if (this.isBroken() && this.profile.response) {
      const age = Number.isFinite(this.exposureAge) ? this.exposureAge : this.elapsed;
      drawBossExposure(aura, this, this.profile.response.kind, age, this.meter, this.exposureFacing);
      return;
    }
    if (this.meltingArmor) {
      const molten = this.meltingArmor.hero.activePal.light;
      aura.lineStyle(3, molten, 0.8).beginPath().arc(this.cx, this.cy, radius * 1.23,
        -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - this.meltingArmor.time / MELT_TIME)).strokePath();
    }
    aura.lineStyle(this.isBroken() ? 2.8 : 1.5, light, glow).strokeCircle(this.cx, this.cy, radius * 0.53);
    for (let i = 0; i < count; i += 1) {
      const angle = spin + i * Math.PI * 2 / count;
      const x = this.cx + Math.cos(angle) * radius;
      const y = this.cy + Math.sin(angle) * radius;
      aura.lineStyle(this.interruptible ? 3.0 : 1.7, main, glow);
      aura.beginPath().arc(this.cx, this.cy, radius, angle, angle + 0.46).strokePath();
      aura.fillStyle(light, glow).fillTriangle(x, y - 5, x - 3, y + 3, x + 3, y + 3);
    }
  }

  private cancel() {
    this.attack = undefined;
    this.move = null;
    this.floorArt.clear();
  }

  protected override die(hit: Hit) {
    this.meltingArmor = undefined;
    this.reprisalPending = false;
    this.cancel();
    this.coreArt.clear();
    super.die(hit);
  }

  override destroy() {
    this.floorArt.destroy();
    this.coreArt.destroy();
    super.destroy();
  }
}
