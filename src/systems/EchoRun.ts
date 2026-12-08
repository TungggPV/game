import Phaser from "phaser";
import { DEPTH, hex } from "../config/constants";
import { CAMPAIGN_PHASE_GATES } from "../config/campaignBosses";
import type { EquipmentSet, SetCounterWindup } from "../config/equipment";
import { ECHO_ACCENT, ECHO_BOSS, ECHO_DIFFICULTIES, ECHO_RELAYS, ECHO_SHAPES, ECHO_WAVES, echoRailLayout, type EchoKind } from "../config/echo";
import type { Actor, Hit } from "../entities/Actor";
import { CampaignBoss } from "../entities/CampaignBoss";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import { isMobileUi } from "./controls";
import type { FlowKey } from "./CombatFlow";
import type { Palette } from "./Fx";
import { sfx } from "./sfx";
import { WardenEcho } from "./WardenEcho";

export type EchoFootprint = {
  x: number;
  y: number;
  kind: EchoKind;
  dir: number;
  redirected: boolean;
};

type EchoKey = FlowKey | "U";
type PendingEcho = EchoFootprint & {
  owner: Hero;
  relay?: number;
  remaining: number;
  duration: number;
  damage: number;
};

const IMPRINTS = {
  J: { kind: "cut", damage: 27 },
  K: { kind: "lift", damage: 33 },
  L: { kind: "burst", damage: 38 },
  U: { kind: "burst", damage: 62 },
} as const satisfies Record<EchoKey, { kind: EchoKind; damage: number }>;

const PALETTES: Record<EchoKind, Palette> = {
  cut: { main: ECHO_RELAYS[0].color, light: 0xe2fbff, dark: 0x1d759b },
  lift: { main: ECHO_RELAYS[1].color, light: 0xf1dfff, dark: 0x623a9c },
  burst: { main: ECHO_RELAYS[2].color, light: 0xfff3d5, dark: 0x9c5428 },
};

const IMPRINT_DELAY = 1.62;
const HANDOFF_DELAY = 0.44;
const RECAPTURE_DELAY = 0.20;
const RELAY_WIDTH = 38;
const RELAY_HEIGHT = 128;
export const RAIL_SHIFT_WARNING = 1.05;

function covers(echo: EchoFootprint, bounds: Phaser.Geom.Rectangle) {
  if (echo.kind === "burst") {
    return Phaser.Geom.Intersects.CircleToRectangle(new Phaser.Geom.Circle(echo.x, echo.y, ECHO_SHAPES.burst.radius), bounds);
  }
  if (echo.kind === "lift") {
    const { width, height } = ECHO_SHAPES.lift;
    return Phaser.Geom.Intersects.RectangleToRectangle(
      new Phaser.Geom.Rectangle(echo.x - width / 2, echo.y - height, width, height), bounds,
    );
  }
  const { back, reach, height } = ECHO_SHAPES.cut;
  const left = echo.dir > 0 ? echo.x - back : echo.x - reach;
  return Phaser.Geom.Intersects.RectangleToRectangle(
    new Phaser.Geom.Rectangle(left, echo.y - height / 2, back + reach, height), bounds,
  );
}

export class EchoWarden extends CampaignBoss {
  private readonly relayMarks = new Set<number>();
  private readonly shadowTrain: WardenEcho;
  private markedPhase = 1;
  private railShift = 0;
  private shifted = false;

  constructor(scene: GameScene, x: number, scale: number) {
    super(scene, ECHO_BOSS, x, scale * ECHO_DIFFICULTIES[scene.echoDifficulty].hp);
    this.shadowTrain = new WardenEcho(scene, this, (state, time, signal) => {
      if (state === "active" && signal === "collapse") this.resolveSafeLaneDodge(this.cameraDanger?.safe);
      this.setState(state, time);
      this.move = signal === "column" || signal === "collapse" ? "beam" : signal ? "charge" : null;
    });
  }

  get relayGoal() { return this.phase === 1 ? 1 : 2; }
  get relayLinks() { return this.isBroken() ? this.relayGoal : this.phase === this.markedPhase ? this.relayMarks.size : 0; }
  get railShielded() { return !this.transforming && !this.isBroken(); }
  get railShiftRemaining() { return this.railShift; }
  private get railMidpoint() {
    const upper = CAMPAIGN_PHASE_GATES[this.phase - 2] ?? 1;
    const lower = CAMPAIGN_PHASE_GATES[this.phase - 1] ?? 0;
    return Math.floor(this.maxHp * (upper + lower) / 2);
  }
  override get signatureWindup() { return this.shadowTrain.charging || super.signatureWindup; }
  override get castProgress() { return this.shadowTrain.running ? this.shadowTrain.progress : super.castProgress; }
  override get cameraDanger() { return this.shadowTrain.cameraDanger ?? super.cameraDanger; }
  // The train strikes on its own clock, even when a slow modifies the boss timer.
  override get windupRemaining() {
    if (this.state !== "windup") return 0;
    return this.shadowTrain.running ? this.shadowTrain.windupRemaining : super.windupRemaining;
  }

  override getSetCounterWindup(set: EquipmentSet): SetCounterWindup | undefined {
    if (!this.shadowTrain.charging) return super.getSetCounterWindup(set);
    if (set === "forge" || this.dead || this.transforming || this.isBroken()) return;
    return { progress: this.shadowTrain.progress, duration: this.shadowTrain.windupDuration };
  }

  override onSetUltimateBreak(hero: Hero, set: EquipmentSet) {
    const report = super.onSetUltimateBreak(hero, set);
    if (report) {
      this.shadowTrain.clear();
      this.relayMarks.clear();
    }
    return report;
  }

  override onLaneCounter(hero: Hero) {
    if (!this.canLaneCounter) return;
    this.shadowTrain.clear();
    this.relayMarks.clear();
    return super.onLaneCounter(hero);
  }

  hasRelayMark(index: number) { return this.phase === this.markedPhase && this.relayMarks.has(index); }

  override get meter() { return this.isBroken() ? super.meter : this.relayLinks / this.relayGoal; }
  override get cue() {
    if (this.transforming || this.isBroken()) return super.cue;
    const link = `KHÓA ĐƯỜNG RAY · ${this.relayLinks}/${this.relayGoal} NÚT`;
    return this.shadowTrain.warning || link;
  }

  protected override startSignature(hero: Hero) {
    this.shadowTrain.start(hero);
    return true;
  }

  protected override ai(hero: Hero, dt: number, speed: number) {
    if (this.shadowTrain.running) this.shadowTrain.update(dt);
    else super.ai(hero, dt, speed);
  }

  override update(dt: number) {
    if (this.scene.phase !== "fight") {
      if (this.shadowTrain.running) this.shadowTrain.clear();
      this.railShift = 0;
    }
    super.update(dt);
    if (!this.dead && this.railShift > 0) {
      this.railShift = Math.max(0, this.railShift - dt);
      if (this.railShift === 0) {
        this.shifted = true;
        this.scene.echo?.switchRails(this.phase, true);
        sfx.echoRelay("lift", 1);
      }
    }
  }

  protected override onHurt(hit: Hit, dealt: number) {
    const phase = this.phase;
    super.onHurt(hit, dealt);
    if (phase === this.phase) {
      if (this.scene.echoDifficulty === "nightmare" && !this.shifted && this.railShift === 0 && this.hp > 0) {
        if (this.hp <= this.railMidpoint) {
          this.railShift = RAIL_SHIFT_WARNING;
          sfx.campaignBoss(this.profile.note, "warn");
        }
      }
      return;
    }
    this.shadowTrain.clear();
    this.railShift = 0;
    this.shifted = false;
    this.relayMarks.clear();
    this.markedPhase = this.phase;
    this.scene.echo?.switchRails(this.phase, false);
  }

  protected override die(hit: Hit) {
    this.shadowTrain.clear();
    this.railShift = 0;
    super.die(hit);
  }

  override destroy() {
    this.shadowTrain.destroy();
    super.destroy();
  }

  override canFlow(_previous: FlowKey, _current: FlowKey) { return false; }
  override shieldFactor(_hit: Hit) { return this.isBroken() ? 1 : 0.23; }

  protected override capDamage(damage: number, hit: Hit) {
    const cap = this.scene.echoDifficulty === "nightmare" && !this.shifted ? Math.max(0, this.hp - this.railMidpoint) : damage;
    const capped = super.capDamage(Math.min(damage, cap), hit);
    if (this.isBroken()) return capped;
    const healthGate = Math.ceil(this.maxHp * (CAMPAIGN_PHASE_GATES[this.phase - 1] ?? 0));
    return Math.max(0, Math.min(capped, this.hp - healthGate - 1));
  }

  acceptRelay(relay: number, hero: Hero) {
    if (this.dead || this.transforming || this.invuln > 0 || this.isBroken()) return;
    if (this.markedPhase !== this.phase) {
      this.markedPhase = this.phase;
      this.relayMarks.clear();
    }
    if (this.relayMarks.has(relay)) return "NÚT NÀY ĐÃ GHI · DÙNG NÚT KHÁC";
    this.relayMarks.add(relay);
    if (this.relayMarks.size < this.relayGoal) {
      const { color } = (this.scene.echo?.rails ?? ECHO_RELAYS)[relay];
      const { fx } = this.scene;
      fx.shockRing(this.cx, this.cy, 138, color, 390);
      fx.lightning(this.cx - 78, this.cy + 30, this.cx, this.cy - 62, color, 1.55, 2, 320);
      fx.label(this.cx, this.y - this.bodyH - 51, `KHÓA VỠ ${this.relayMarks.size}/${this.relayGoal}`, hex(color));
      sfx.resonance("ready");
      return `ĐÃ GHI ${this.relayMarks.size}/${this.relayGoal} NÚT · ĐỔI ĐƯỜNG RAY`;
    }
    const interrupted = this.signatureWindup;
    this.shadowTrain.clear();
    const { fx, groundY } = this.scene;
    for (const index of this.relayMarks) {
      const { x, color } = (this.scene.echo?.rails ?? ECHO_RELAYS)[index];
      fx.lightning(x, groundY - 12, this.cx, this.cy, color, 2.1, 4, 385);
    }
    this.relayMarks.clear();
    const exposure = (this.phase === 1 ? 5.3 : 5.8) - ECHO_DIFFICULTIES[this.scene.echoDifficulty].exposure;
    this.openCore(hero, interrupted, "GIÁP RAY VỠ · LỘ LÕI", exposure);
    fx.screenShatter(this.cx, this.cy, this.profile.palette, 24, 520);
    fx.heavyImpact(this.cx, this.cy, this.profile.palette, 1.55);
    fx.shockRing(this.cx, this.cy, 394, this.profile.palette.light, 520);
    fx.zoomPunch(0.069, 310);
    this.scene.hitstop = Math.max(this.scene.hitstop, 0.09);
    sfx.ultimateFinisher("earth");
    return "GIÁP RAY VỠ · TẤN CÔNG LÕI";
  }
}

export class EchoRun {
  cleared = 0;
  relayedHits = 0;
  echoHits = 0;
  lastRelease?: EchoFootprint & { serial: number };
  private waveIndex = 0;
  private layout = echoRailLayout(1);
  private pending?: PendingEcho;
  private cooldown = 0;
  private serial = 0;
  private message = "";
  private messageTime = 0;
  private readonly ghost: Phaser.GameObjects.Image;

  constructor(private readonly scene: GameScene) {
    this.ghost = scene.add.image(0, 0, "glow").setDepth(DEPTH.hero - 1)
      .setBlendMode(Phaser.BlendModes.ADD).setVisible(false).setActive(false);
  }

  get activeEcho(): Readonly<EchoFootprint & { remaining: number; duration: number }> | undefined {
    return this.pending;
  }
  get rails() { return this.layout; }

  switchRails(phase: number, rotated: boolean) {
    this.layout = echoRailLayout(phase, rotated);
    this.message = `ĐỔI RAY · ${this.layout.map((relay) => relay.name.toUpperCase()).join(" / ")}`;
    this.messageTime = 2.5;
    if (this.pending && !rotated) {
      this.pending = undefined;
      this.ghost.setVisible(false);
    }
    const { fx, groundY } = this.scene;
    for (const { x, color } of this.layout) {
      fx.pillar(x, color, 0.86, 0.66, 590);
      fx.ring(x, groundY - 6, color, 129, 510, 0.32);
    }
  }

  get railShiftRemaining() {
    return this.scene.boss instanceof EchoWarden ? this.scene.boss.railShiftRemaining : 0;
  }

  isRelayMarked(index: number) {
    const boss = this.scene.boss;
    return boss instanceof EchoWarden && boss.hasRelayMark(index);
  }

  get hud() {
    const echo = this.pending;
    const boss = this.scene.boss instanceof EchoWarden ? this.scene.boss : undefined;
    const dash = isMobileUi() ? "LƯỚT" : "F";
    const shift = this.railShiftRemaining;
    const report = shift > 0 ? `SẮP ĐỔI RAY · ${(Math.ceil(shift * 10) / 10).toFixed(1).replace(".", ",")}s`
      : boss?.transforming ? "CHUYỂN PHA · CHUẨN BỊ GHI ẢNH"
      : boss?.isBroken() ? "LỘ LÕI · TẤN CÔNG"
      : echo ? echo.relay !== undefined ? `ĐÃ KHÓA · ${ECHO_RELAYS.find((relay) => relay.kind === echo.kind)?.name.toUpperCase()}`
        : `${dash} QUA NÚT ĐỂ ĐỔI ĐƯỜNG DỘI`
      : this.messageTime > 0 ? this.message
      : boss ? `ĐÁNH ĐỂ GHI ẢNH · ${boss.relayGoal} NÚT KHÁC NHAU PHẢI ĐÁNH TRÚNG BOSS`
      : "ĐÁNH TRÚNG ĐỂ GHI ẢNH";
    return {
      wave: this.waveIndex + 1, total: ECHO_WAVES.length, remaining: echo?.remaining ?? 0,
      duration: echo?.duration ?? 0, kind: echo?.kind, redirected: echo?.redirected ?? false, relay: echo?.relay,
      report, cleared: this.cleared, relayedHits: this.relayedHits, echoHits: this.echoHits,
      bossLinks: boss?.relayLinks ?? 0, bossGoal: boss?.relayGoal ?? 0, exposed: boss?.isBroken() ?? false, rails: this.rails,
    };
  }

  startWave(index: number) {
    this.stop();
    this.waveIndex = index;
    const name = ECHO_WAVES[index].name;
    const dash = isMobileUi() ? "Lướt" : "F";
    this.scene.events.emit("banner", name.toUpperCase(), index === 0 ? `Đánh trúng để ghi ảnh · ${dash} qua nút đổi đường dội`
      : index === ECHO_WAVES.length - 1 ? "Dội ảnh qua nút rồi đánh trúng giáp boss" : "Dẫn quái vào vùng dội để đánh nhiều mục tiêu", ECHO_ACCENT);
  }

  onContact(hero: Hero, target: Actor, key: EchoKey) {
    const s = this.scene;
    if (s.phase !== "fight" || hero.dead) return;
    if (this.pending) {
      if (key === "U" && this.pending.owner === hero) this.pending.damage = Math.max(this.pending.damage, IMPRINTS.U.damage);
      return;
    }
    if (this.cooldown > 0 && key !== "U") return;
    const { kind, damage } = IMPRINTS[key];
    const dir = Math.sign(target.cx - hero.cx) || hero.facing;
    const [left, right] = s.arenaBounds();
    const x = Phaser.Math.Clamp(target.cx - (kind === "cut" ? dir * 90 : 0), left + 42, right - 42);
    const y = kind === "lift" ? target.y : target.cy;
    this.pending = { owner: hero, kind, x, y, dir, redirected: false, remaining: IMPRINT_DELAY, duration: IMPRINT_DELAY, damage };
    const source = hero.sprite;
    this.ghost.setTexture(source.texture.key, source.frame.name).setOrigin(source.originX, source.originY)
      .setFlipX(source.flipX).setScale(source.scaleX, source.scaleY).setRotation(source.rotation)
      .setTintFill(PALETTES[kind].main).setVisible(true);
    this.drawGhost(this.pending);
    s.fx.ring(x, y, PALETTES[kind].main, 68, 345, 0.66);
  }

  onWaveCleared() {
    const s = this.scene;
    this.stop();
    if (!s.anyHeroAlive()) { s.finish(false); return; }
    this.cleared += 1;
    const final = this.waveIndex === ECHO_WAVES.length - 1;
    if (!s.echoBossTrial) {
      s.pendingCoins += ECHO_WAVES[this.waveIndex].coins + (final ? ECHO_DIFFICULTIES[s.echoDifficulty].bonus : 0);
    }
    s.score += 480 * this.cleared;
    s.projectileSys.clear();
    s.fieldSys.clear();
    s.hazardSys.clear();
    if (final) {
      if (s.echoBossTrial) s.finish(true);
      else s.showLootVictory();
      return;
    }
    for (const hero of s.heroes) {
      if (hero.dead) continue;
      hero.heal(hero.maxHp * 0.24);
      hero.gainEnergy(24);
    }
    s.waveIndex += 1;
    s.lockHeroes(true);
    s.setPhase("intro", 0.95);
    sfx.confirm();
  }

  update(dt: number) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.messageTime = Math.max(0, this.messageTime - dt);
    const echo = this.pending;
    if (!echo) return;
    if (this.scene.phase !== "fight" || echo.owner.dead) {
      this.pending = undefined;
      this.ghost.setVisible(false);
      return;
    }
    if (!echo.redirected && echo.owner.dodging && echo.owner.y >= this.scene.groundY - RELAY_HEIGHT) {
      const start = Math.min(echo.owner.prevX, echo.owner.x);
      const end = Math.max(echo.owner.prevX, echo.owner.x);
      const relay = ECHO_RELAYS.findIndex(({ x }) => x + RELAY_WIDTH > start && x - RELAY_WIDTH < end);
      if (relay >= 0) this.redirect(echo, relay);
    }
    echo.remaining -= dt;
    if (echo.remaining <= 0) this.release(echo);
    else this.drawGhost(echo);
  }

  stop() {
    this.pending = undefined;
    this.lastRelease = undefined;
    this.cooldown = 0;
    this.messageTime = 0;
    this.ghost.setVisible(false);
  }

  destroy() {
    this.stop();
    this.ghost.destroy();
  }

  private redirect(echo: PendingEcho, index: number) {
    const { x, kind, color } = this.rails[index];
    const { groundY, fx } = this.scene;
    const y = groundY - (kind === "cut" ? 73 : kind === "lift" ? 4 : 91);
    fx.lightning(echo.x, echo.y, x, y, color, 1.35, 2, 260);
    fx.pillar(x, color, 0.62, 0.67, 400);
    echo.kind = kind;
    echo.x = x;
    echo.y = y;
    echo.dir = echo.owner.facing;
    echo.relay = index;
    echo.redirected = true;
    echo.remaining = Math.max(echo.remaining, HANDOFF_DELAY);
    this.ghost.setTintFill(color);
    sfx.echoRelay(kind, echo.dir);
  }

  private drawGhost(echo: PendingEcho) {
    const progress = Math.max(0, 1 - echo.remaining / echo.duration);
    const lift = echo.kind === "lift" ? 0 : 74;
    this.ghost.setPosition(echo.x, Math.min(this.scene.groundY, echo.y + lift))
      .setAlpha(0.13 + progress * 0.24 + Math.sin(progress * 24) * 0.045);
  }

  private release(echo: PendingEcho) {
    const s = this.scene;
    const { x, y, dir, kind, relay, owner, redirected } = echo;
    const palette = PALETTES[kind];
    const layout = this.layout;
    this.pending = undefined;
    this.cooldown = RECAPTURE_DELAY;
    this.lastRelease = { x, y, dir, kind, redirected, serial: ++this.serial };
    s.fx.afterimage(this.ghost, palette.light, redirected ? 0.67 : 0.47, 420);
    this.ghost.setVisible(false);
    this.releaseEffect(echo, palette);
    let hits = 0;
    let bossReport: string | undefined;
    for (const target of s.targetsFor(owner)) {
      if (target.dead || target.invuln > 0 || !covers(echo, target.bounds())) continue;
      if (target instanceof EchoWarden && relay !== undefined) bossReport = target.acceptRelay(relay, owner);
      const damage = s.dealDamage(owner, target, {
        damage: echo.damage * (redirected ? 1.72 : 1),
        dir: kind === "cut" ? dir : Math.sign(target.cx - x) || dir,
        knock: kind === "cut" ? 330 : kind === "burst" ? 430 : 75,
        launch: kind === "lift" ? 680 : kind === "burst" ? 190 : 90,
        postureMult: kind === "burst" ? 1.75 : 1,
        color: palette.main, heavy: true,
        suppressImpactSound: true,
      });
      if (damage > 0) hits += 1;
    }
    if (hits > 0 || bossReport) {
      this.echoHits += 1;
      if (redirected) {
        this.relayedHits += 1;
        owner.gainEnergy(8);
        s.score += 100 + hits * 40;
        s.combatSys.addStyle(65, "echo-relay");
      }
    }
    if (layout === this.layout) {
      this.message = bossReport ?? (hits > 0 ? `ẢNH DỘI TRÚNG ${hits} MỤC TIÊU` : "ẢNH DỘI TRƯỢT · DẪN ĐỊCH VÀO VÙNG SÁNG");
      this.messageTime = bossReport ? 1.6 : 0.62;
    }
    sfx.echoRelease(kind, redirected, hits > 0 || !!bossReport, dir);
  }

  private releaseEffect(echo: EchoFootprint, palette: Palette) {
    const { fx, groundY } = this.scene;
    const { x, y, dir, kind, redirected } = echo;
    const intensity = redirected ? 1.18 : 0.78;
    if (kind === "cut") {
      for (let i = 0; i < 3; i += 1) {
        fx.slash(x + dir * (52 + i * 142), y + (i - 1) * 9, dir, palette,
          { scale: intensity * (1.34 - i * 0.12), tilt: -0.08, duration: 260 + i * 28, thin: true });
      }
      fx.lightning(x - dir * 38, y + 27, x + dir * ECHO_SHAPES.cut.reach, y - 20, palette.light, 1.5, 2, 260);
    } else if (kind === "lift") {
      for (const offset of [-130, 0, 130]) fx.pillar(x + offset, palette.main, intensity * 0.63, 1.16, 380);
      fx.ring(x, groundY - 7, palette.light, 255, 390, 0.19);
      fx.charge(x, y - 110, palette, 260, 143, 15);
    } else {
      fx.heavyImpact(x, y, palette, intensity);
      fx.shockRing(x, y, ECHO_SHAPES.burst.radius, palette.main, 430);
      fx.shards(x, y, palette, redirected ? 17 : 10, 420);
    }
    if (redirected) fx.shake(0.0085, 180);
  }
}
