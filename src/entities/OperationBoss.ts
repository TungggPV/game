import Phaser from "phaser";
import { DEPTH, hex } from "../config/constants";
import { inSetCounterWindow, type EquipmentSet, type SetCounterWindup } from "../config/equipment";
import { OPERATION_PHASE_GATES, type BossAction, type BossMove, type OperationBossDef } from "../config/operationBosses";
import { OPERATION_DIFFICULTIES, type OperationDifficulty } from "../config/operations";
import type { GameScene } from "../scenes/GameScene";
import { sfx } from "../systems/sfx";
import type { Hit } from "./Actor";
import { Enemy } from "./Enemy";
import type { Hero } from "./Hero";

type Zone = { left: number; right: number; height: number };
type ComboBeat = { index: number; entrySafeX?: number };
type Cast = {
  move: BossMove;
  zones: Zone[];
  direction: number;
  start: number;
  end: number;
  safe?: Zone;
  combo?: ComboBeat;
  hit: Set<Hero>;
};

const SAFE = 0x85ffbd;
const DASH_TIME = 0.32;
const TRANSITION_TIME = 0.92;

export class OperationBoss extends Enemy {
  private readonly forecast: Phaser.GameObjects.Graphics;
  private cast?: Cast;
  private nextMove = 0;
  private transition = 0;
  private auraTime = 0;
  private readonly finalActions: readonly BossAction[];
  private readonly comboMoves: readonly BossMove[];

  constructor(scene: GameScene, readonly profile: OperationBossDef, x: number, hpScale: number, readonly difficulty: OperationDifficulty) {
    super(scene, "boss", x, hpScale * OPERATION_DIFFICULTIES[difficulty].hp, { ...profile.enemy, tint: profile.palette.main });
    this.maxPosture = this.posture = profile.id === "foundry" ? 525 : 410;
    this.finalActions = [profile.signature, ...profile.phases[2].moves];
    this.comboMoves = difficulty === "nightmare" ? [...profile.signature.beats, profile.signature.nightmareBeat] : profile.signature.beats;
    this.forecast = scene.add.graphics().setDepth(DEPTH.enemy - 1);
    this.setState("recover", 1.22);
  }

  get phaseSpec() { return this.profile.phases[this.phase - 1]; }
  get castName() {
    if (this.state !== "windup" || !this.cast) return undefined;
    return this.cast.combo ? this.profile.signature.name : this.cast.move.name;
  }
  get castBeat() { return this.cast?.combo ? `${this.cast.combo.index + 1}/${this.comboMoves.length}` : undefined; }
  get safeLaneActive() { return this.state === "windup" && !!this.cast?.safe; }
  override get cameraDanger() {
    const cast = this.cast;
    if (!this.attackIntent || !cast || (!cast.combo && !cast.safe)) return undefined;
    return { zones: cast.zones, safe: cast.safe };
  }
  get castHint() {
    if (this.state !== "windup" || !this.cast) return "";
    if (this.cast.safe) return "VÀO VÙNG XANH";
    if (!this.cast.combo) return "";
    return this.cast.move.kind === "pillars" ? "RỜI VÙNG SÁNG" : "NHẢY QUA";
  }
  get transforming() { return this.transition > 0; }
  override get canLaneCounter() { return super.canLaneCounter && !this.transforming; }
  private get rules() { return OPERATION_DIFFICULTIES[this.difficulty]; }

  override onLaneCounter(hero: Hero) {
    const report = super.onLaneCounter(hero);
    if (report) this.cancelCast();
    return report;
  }

  getSetCounterWindup(set: EquipmentSet): SetCounterWindup | undefined {
    if (this.dead || this.transforming || this.isBroken() || this.state !== "windup" || !this.cast) return;
    if (set !== "forge" && !this.cast.combo) return;
    const duration = this.cast.move.warning;
    return { progress: Phaser.Math.Clamp(1 - this.timer / duration, 0, 1), duration };
  }

  onSetUltimateBreak(hero: Hero, set: EquipmentSet) {
    const opening = this.getSetCounterWindup(set);
    if (!opening || !inSetCounterWindow(set, opening.progress)) return;
    this.cancelCast();
    this.vx = this.vy = 0;
    const duration = set === "rift" ? 2.7 : 3.4;
    this.setState("recover", duration);
    if (set === "forge") this.scene.combatSys.damagePosture(this, this.maxPosture);
    else {
      this.scene.bossInterrupts += 1;
      this.brokenTimer = duration;
    }
    const label = set === "forge" ? "THIÊN CHÙY · VỠ THẾ THỦ"
      : set === "rift" ? "ẢNH TRẢM · NGẮT NHỊP NẠP" : "THIÊN PHÁ · CẮT TUYỆT KỸ";
    hero.gainEnergy(18);
    this.scene.fx.shards(this.cx, this.cy, this.profile.palette, 23, 585);
    this.scene.fx.label(this.cx, this.cy - 145, label, hex(this.profile.palette.light));
    return label;
  }

  protected override capDamage(damage: number) {
    const gate = OPERATION_PHASE_GATES[this.phase - 1] ?? 0;
    return Math.min(damage, this.hp - Math.ceil(this.maxHp * gate));
  }

  protected override onHurt(hit: Hit, _dealt: number) {
    const gate = OPERATION_PHASE_GATES[this.phase - 1];
    if (gate === undefined || this.hp > Math.ceil(this.maxHp * gate)) {
      if (hit.heavy) this.impulse(1.08, 0.93);
      return;
    }
    this.phase = this.phase === 1 ? 2 : 3;
    this.enraged = this.phase === 3;
    this.nextMove = 0;
    this.cancelCast();
    this.vx = this.vy = 0;
    this.invuln = this.transition = TRANSITION_TIME;
    this.setState("recover", TRANSITION_TIME);
    this.impulse(1.25, 0.88);
    const { main, light } = this.profile.palette;
    this.scene.events.emit("toast", `Pha ${this.phase}/3 · ${this.phaseSpec.name}`);
    this.scene.fx.rimGlow(main, 620, 0.24);
    this.scene.fx.shockRing(this.x, this.cy, 310, main, 520);
    this.scene.fx.ring(this.x, this.y - 3, light, 255, 650, 0.24, "ring", 0.63);
    this.scene.fx.shards(this.x, this.cy, this.profile.palette, 15, 520);
    this.scene.fx.shake(0.011, 330);
    sfx.operationBoss(this.profile.id, "shift");
  }

  override update(dt: number) {
    if (this.scene.phase === "over" && !this.dead) {
      this.cancelCast();
      return;
    }
    this.auraTime += dt;
    this.transition = Math.max(0, this.transition - dt);
    super.update(dt);
    if (this.cast && this.state !== "windup" && this.state !== "active") this.cancelCast();
    this.drawForecast();
  }

  protected override ai(hero: Hero, dt: number, speed: number) {
    if (this.state === "windup" && this.cast) {
      if (this.timer <= 0) this.releaseCast(this.cast);
      return;
    }
    if (this.state === "active" && this.cast) {
      const cast = this.cast;
      if (cast.move.kind === "dash") {
        const next = Phaser.Math.Linear(cast.start, cast.end, Phaser.Math.Clamp(1 - this.timer / DASH_TIME, 0, 1));
        const lane = cast.zones[0];
        const margin = Math.min(70, this.bodyW * 0.3);
        this.hitHeroes(cast, [{ left: Math.max(lane.left, Math.min(this.x, next) - margin), right: Math.min(lane.right, Math.max(this.x, next) + margin), height: lane.height }]);
        this.x = next;
      }
      if (this.timer <= 0) {
        const nextBeat = cast.combo && this.comboMoves[cast.combo.index + 1];
        if (nextBeat && cast.combo) {
          if (nextBeat.kind === "dash") this.facing = -cast.direction;
          this.beginCast(nextBeat, hero, { index: cast.combo.index + 1, entrySafeX: cast.combo.entrySafeX });
        } else {
          this.cancelCast();
          const recovery = cast.combo ? 1.42 : this.phase === 3 ? 0.96 : 1.24;
          this.setState("recover", recovery * this.rules.recovery);
        }
      }
      return;
    }
    if (this.state === "recover" && this.timer > 0) return;

    const actions = this.phase === 3 ? this.finalActions : this.phaseSpec.moves;
    const action = actions[this.nextMove % actions.length];
    const move = action.kind === "combo" ? this.comboMoves[0] : action;
    this.facing = hero.x >= this.x ? 1 : -1;
    const distance = Math.abs(hero.x - this.x);
    const preferred = move.kind === "wave" ? move.reach * 0.78 : move.kind === "dash" ? move.reach * 0.86 : 340;
    if (distance > preferred && move.kind !== "eclipse") {
      this.state = "move";
      this.vx += (this.facing * this.def.speed * speed - this.vx) * Math.min(1, dt * 12);
      return;
    }

    this.nextMove += 1;
    this.beginCast(move, hero, action.kind === "combo" ? { index: 0 } : undefined);
  }

  private beginCast(move: BossMove, hero: Hero, combo?: ComboBeat) {
    this.vx = 0;
    const castMove = { ...move, warning: move.warning * this.rules.windup };
    this.cast = this.plan(castMove, hero, combo);
    this.move = move.kind === "dash" ? "charge" : move.kind === "wave" ? "slam" : move.kind === "crescent" ? "whip" : "beam";
    this.setState("windup", castMove.warning);
    const { main, light } = this.profile.palette;
    this.scene.fx.ring(this.x, this.y - 3, combo ? light : main, combo ? 188 : 124, 360, 0.26);
    sfx.operationBoss(this.profile.id, combo && combo.index === 0 ? "signature" : "warn");
  }

  private plan(move: BossMove, hero: Hero, combo?: ComboBeat): Cast {
    const direction = this.facing;
    const start = this.x;
    const [min, max] = this.scene.arenaBounds();
    const inset = this.bodyW * 0.3;
    const end = Phaser.Math.Clamp(start + direction * move.reach, min + inset, max - inset);
    const zone = (left: number, right: number, height: number): Zone => ({
      left: Phaser.Math.Clamp(left, min, max), right: Phaser.Math.Clamp(right, min, max), height,
    });
    const cast: Cast = { move, zones: [], start, end, direction, combo, hit: new Set() };
    switch (move.kind) {
      case "dash":
        cast.zones.push(zone(Math.min(start, end) - 70, Math.max(start, end) + 70, 97));
        break;
      case "wave":
        cast.zones.push(zone(start - move.reach, start + move.reach, 82));
        break;
      case "crescent":
        cast.zones.push(zone(Math.min(start, end) - 42, Math.max(start, end) + 42, 178));
        break;
      case "pillars": {
        const count = move.count ?? 1;
        const spacing = move.reach * 2 + 45;
        const radius = (count - 1) * spacing / 2 + move.reach;
        const anchor = Phaser.Math.Clamp(hero.x, min + radius + 12, max - radius - 12);
        for (let i = 0; i < count; i += 1) {
          const x = anchor + (i - (count - 1) / 2) * spacing;
          cast.zones.push(zone(x - move.reach, x + move.reach, 280));
        }
        break;
      }
      case "eclipse": {
        const middle = (min + max) / 2;
        const offset = combo ? 214 : 238;
        let safeX = Phaser.Math.Clamp(hero.x + (hero.x < middle ? offset : -offset), min + 165, max - 165);
        if (combo) {
          combo.entrySafeX ??= safeX;
          const shift = combo.entrySafeX < middle ? 302 : -302;
          safeX = combo.entrySafeX + (combo.index % 2 === 1 ? shift : 0);
        }
        cast.safe = zone(safeX - move.reach, safeX + move.reach, 345);
        cast.zones.push(zone(min, cast.safe.left, 420), zone(cast.safe.right, max, 420));
        break;
      }
    }
    return cast;
  }

  private releaseCast(cast: Cast) {
    const { move, zones, direction } = cast;
    const { fx, groundY: ground } = this.scene;
    const palette = this.profile.palette;
    this.resolveSafeLaneDodge(cast.safe);
    this.setState("active", move.kind === "dash" ? DASH_TIME : 0.35);
    this.impulse(1.11, 0.88);
    sfx.operationBoss(this.profile.id, "strike");
    if (cast.combo) {
      fx.shockRing(this.x, this.cy, 248, palette.light, 370);
      fx.rimGlow(palette.main, 430, 0.2);
    }
    if (move.kind === "dash") {
      fx.flashCore(this.x, this.cy, 1.12, 160);
      fx.lightning(this.x, ground - 55, cast.end, ground - 55, palette.main, 1.1, 4, 290);
      fx.slash(this.x + direction * 45, this.cy, direction, palette, { scale: 1.8, tilt: 0.45, sweep: 1.2, duration: 260 });
      fx.shake(0.008, 180);
      return;
    }

    this.hitHeroes(cast, zones);
    if (move.kind === "wave") {
      fx.explosion(this.x, ground - 14, palette, 138);
      fx.ring(this.x, ground, palette.main, move.reach, 480, 0.20);
      fx.ring(this.x, ground - 8, palette.light, move.reach, 330, 0.14);
    } else if (move.kind === "crescent") {
      fx.slash((zones[0].left + zones[0].right) / 2, ground - 105, direction, palette, { scale: 2.7, tilt: 0.25, sweep: 2.0, duration: 370, cross: true });
      fx.lightning(this.x, ground - 62, cast.end, ground - 100, palette.light, 1.2, 3, 340);
    } else {
      for (const area of zones) {
        const x = (area.left + area.right) / 2;
        fx.pillar(x, palette.main, Math.min(3.7, (area.right - area.left) / 58), move.kind === "eclipse" ? 1.75 : 1.12, 470);
        fx.ring(x, ground - 4, palette.light, Math.min(260, (area.right - area.left) / 2), 420, 0.22);
        if (move.kind === "pillars") fx.shards(x, ground - 14, palette, 8, 510);
      }
      if (move.kind === "eclipse") fx.rimGlow(palette.main, 650, 0.3);
    }
    fx.shake(move.kind === "eclipse" ? 0.016 : 0.009, 260);
  }

  private hitHeroes(cast: Cast, zones: Zone[]) {
    for (const hero of this.scene.heroes) {
      if (hero.dead || cast.hit.has(hero)) continue;
      if (cast.safe && hero.x >= cast.safe.left && hero.x <= cast.safe.right) continue;
      if (!zones.some(({ left, right, height }) => hero.x >= left && hero.x <= right && hero.y > this.scene.groundY - height)) continue;
      cast.hit.add(hero);
      this.scene.dealDamage(this, hero, {
        damage: cast.move.damage * this.rules.damage,
        dir: Math.sign(hero.x - this.x) || cast.direction,
        knock: 340,
        launch: 280,
        color: this.profile.palette.main,
        heavy: true,
      });
    }
  }

  private drawForecast() {
    const g = this.forecast.clear();
    if (this.dead || this.scene.phase === "over") return;
    const ground = this.scene.groundY;
    const { main, light } = this.profile.palette;
    const cast = this.cast;
    if (this.phase > 1) this.drawPhaseAura(g, main, light);
    if (this.transforming) {
      const progress = 1 - this.transition / TRANSITION_TIME;
      g.lineStyle(2, light, (1 - progress) * 0.77).strokeEllipse(this.x, ground - 3, 180 + 180 * progress, 45 + 28 * progress);
    }
    if (!cast) return;
    const ready = this.state === "windup";
    const progress = ready ? Phaser.Math.Clamp(1 - this.timer / cast.move.warning, 0, 1) : 1;
    const impactAlpha = ready ? 0 : Phaser.Math.Clamp(this.timer / 0.35, 0, 1);
    for (const { left, right, height } of cast.zones) {
      const width = right - left;
      const top = ground - height;
      const edge = ready && cast.combo && this.difficulty === "nightmare"
        ? this.rules.color : ready && cast.move.kind === "eclipse" ? 0xf491f9 : light;
      g.fillStyle(main, ready ? 0.08 + progress * 0.16 : 0.32 * impactAlpha).fillRect(left, top, width, height);
      g.lineStyle(ready ? 1.4 : 2.5, edge, ready ? 0.48 + progress * 0.34 : 0.9 * impactAlpha).strokeRect(left, top, width, height);
      g.fillStyle(edge, ready ? 0.85 : 0.7 * impactAlpha).fillRect(left, ground - 5, width * progress, 4);
      for (let x = left + 15; x < right - 9; x += 32) {
        g.lineStyle(1, edge, ready ? 0.35 + progress * 0.27 : 0.5 * impactAlpha);
        g.lineBetween(x - 8, ground - 8, x + 7, ground - 28);
      }
    }
    if (cast.safe) {
      const { left, right, height } = cast.safe;
      g.fillStyle(SAFE, 0.14).fillRect(left, ground - height, right - left, height);
      g.lineStyle(2, SAFE, 0.92).strokeRect(left, ground - height, right - left, height);
      for (let x = left + 26; x < right - 15; x += 33) {
        g.lineBetween(x - 10, ground - 15, x, ground - 5).lineBetween(x, ground - 5, x + 10, ground - 15);
      }
    }
  }

  private drawPhaseAura(g: Phaser.GameObjects.Graphics, main: number, light: number) {
    const surge = this.phase === 3;
    const t = this.auraTime;
    const size = this.bodyW * (surge ? 1.43 : 1.16);
    g.lineStyle(1.3, main, surge ? 0.48 : 0.29).strokeEllipse(this.x, this.y - 4, size, size * 0.19);
    if (this.profile.id === "foundry") {
      for (let i = 0; i < (surge ? 10 : 5); i += 1) {
        const rise = (t * (0.65 + (i % 3) * 0.11) + i * 0.147) % 1;
        const x = this.x + Math.sin(i * 3.17 + rise) * size * 0.39;
        g.fillStyle(i % 3 === 0 ? light : main, (1 - rise) * 0.7).fillRect(x, this.y - rise * 152 - 8, 2.5, 6.5);
      }
    } else {
      const orbit = this.profile.id === "orbit";
      const speed = orbit ? 0.95 : -2.45;
      const radius = Math.min(orbit ? 138 : 113, size * 0.48);
      const centerY = this.y - this.bodyH * (orbit ? 0.56 : 0.37);
      g.lineStyle(surge ? 2.1 : 1.3, surge ? light : main, surge ? 0.52 : 0.33);
      for (let i = 0; i < 3; i += 1) {
        const a = t * speed + i * Math.PI * 2 / 3;
        g.beginPath().arc(this.x, centerY, radius, a, a + (orbit ? 0.76 : 0.35)).strokePath();
      }
    }
  }

  private cancelCast() {
    this.cast = undefined;
    this.move = null;
    this.forecast.clear();
  }

  protected override die(hit: Hit) {
    this.cancelCast();
    const { main, light } = this.profile.palette;
    this.scene.fx.rimGlow(light, 650, 0.27);
    this.scene.fx.shockRing(this.x, this.cy, 360, main, 510);
    this.scene.fx.shards(this.x, this.cy, this.profile.palette, 26, 820);
    super.die(hit);
  }

  override destroy() {
    this.forecast.destroy();
    super.destroy();
  }
}
