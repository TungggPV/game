import { GROUND_Y, hex } from "../config/constants";
import { BOSS_SET_ULTIMATES, EQUIPMENT_SETS, inSetCounterWindow, type EquipmentSet } from "../config/equipment";
import { CampaignBoss } from "../entities/CampaignBoss";
import type { Enemy } from "../entities/Enemy";
import type { Hero } from "../entities/Hero";
import { OperationBoss } from "../entities/OperationBoss";
import type { GameScene } from "../scenes/GameScene";
import type { FlowAction, FlowKey } from "./CombatFlow";
import type { FinisherPose } from "./finisherCinematics";
import { unit } from "./heroMotion";
import { sfx } from "./sfx";

const PROFILES = {
  forge: {
    palette: { main: EQUIPMENT_SETS.forge.color, light: 0xffecb8, dark: 0x8f2920 },
    beats: [0.69], damage: [232], end: 1.05,
  },
  rift: {
    palette: { main: EQUIPMENT_SETS.rift.color, light: 0xefffff, dark: 0x174783 },
    beats: [0.31, 0.59], damage: [86, 145], end: 0.93,
  },
  orbit: {
    palette: { main: EQUIPMENT_SETS.orbit.color, light: 0xffedff, dark: 0x48249b },
    beats: [0.40, 0.63, 0.89], damage: [52, 65, 149], end: 1.24,
  },
} as const;

type Cast = {
  target: Enemy;
  phase: Enemy["phase"];
  elapsed: number;
  beat: number;
  x: number;
  y: number;
  targetX: number;
  dir: number;
  trailAt: number;
};

const ease = (progress: number) => {
  const t = unit(progress);
  return t * t * (3 - 2 * t);
};
const stride = (from: number, to: number, t: number) => from + (to - from) * ease(t);

export class BossSetUltimate {
  private boss?: Enemy;
  private charge = 0;
  private cast?: Cast;
  private readonly lastAction = new Map<FlowKey, number>();

  constructor(
    private readonly scene: GameScene,
    private readonly hero: Hero,
    private readonly set: EquipmentSet,
    private readonly onExpose: (target: Enemy) => void,
  ) {}

  get hud() {
    const target = this.activeBoss();
    if (!target) return undefined;
    const charge = target === this.boss ? this.charge : 0;
    const ready = charge >= 100 && !this.cast && target.invuln <= 0;
    const opening = ready && (target instanceof CampaignBoss || target instanceof OperationBoss) ? target.getSetCounterWindup(this.set) : undefined;
    const contact = PROFILES[this.set].beats.at(-1)!;
    const counterReady = !!opening && inSetCounterWindow(this.set, opening.progress + contact / opening.duration);
    return {
      charge, casting: !!this.cast, ready, counterReady,
      name: BOSS_SET_ULTIMATES[this.set].name, color: hex(PROFILES[this.set].palette.main),
    };
  }

  get pose(): FinisherPose | undefined {
    const cast = this.cast;
    if (!cast) return undefined;
    const profile = PROFILES[this.set];
    const time = cast.elapsed;
    const pre = ease(time / profile.beats[0]);
    const since = time - (profile.beats[Math.max(0, cast.beat - 1)] ?? 0);
    const impact = cast.beat ? Math.exp(-Math.max(0, since) * 11) : 0;
    const stance = cast.beat ? impact : pre;
    const face = this.hero.facing;
    if (this.set === "forge") return {
      facing: face, shift: 14 * impact, lift: 0, tilt: -0.23 * pre + 0.58 * impact,
      width: 0.15 * impact, height: 0.12 * pre - 0.26 * impact,
      weapon: -0.96 * pre + 1.75 * impact, reach: 0.28 * impact, guard: 0.2 * pre, stance: 0.16 * stance,
    };
    if (this.set === "rift") return {
      facing: face, shift: 24 * impact, lift: 0, tilt: -0.19 * pre + 0.52 * impact,
      width: 0.18 * impact, height: -0.11 * stance,
      weapon: -0.83 * pre + 1.66 * impact, reach: 0.33 * impact, guard: -0.12 * pre, stance: -0.22 * stance,
    };
    return {
      facing: face, shift: -12 * impact, lift: 0, tilt: -0.14 * stance,
      width: -0.04 * pre + 0.13 * impact, height: 0.18 * stance,
      weapon: -0.55 * pre - 0.6 * impact, reach: 0.17 * stance, guard: 0.34 * stance, stance: 0.09 * stance,
    };
  }

  onHit(target: Enemy, action?: FlowAction) {
    if (!action || this.cast || target !== this.activeBoss()) return;
    this.syncBoss(target);
    if ((this.lastAction.get(action.key) ?? 0) >= action.serial) return;
    this.lastAction.set(action.key, action.serial);
    this.gain(action.key === "J" ? 8 : 12);
  }

  onResonance(target: Enemy) {
    if (this.cast || target !== this.activeBoss()) return;
    this.syncBoss(target);
    this.gain(20);
  }

  private activeBoss() {
    const target = this.scene.boss;
    return this.scene.phase === "fight" && target && !target.dead && !this.hero.dead ? target : undefined;
  }

  private syncBoss(target?: Enemy) {
    if (target === this.boss) return;
    this.boss = target;
    this.charge = 0;
    this.lastAction.clear();
  }

  private gain(amount: number) {
    if (this.charge >= 100) return;
    this.charge = Math.min(100, this.charge + amount);
    if (this.charge !== 100) return;
    const { fx } = this.scene;
    const { palette } = PROFILES[this.set];
    fx.ring(this.hero.cx, this.hero.cy, palette.light, 180, 430);
    sfx.bossSetUltimate(this.set, "ready");
  }

  tryCast() {
    const target = this.activeBoss();
    if (!target || target !== this.boss || target.invuln > 0 || this.charge < 100 || this.cast) return false;
    const { hero, scene } = this;
    const { palette, end, beats } = PROFILES[this.set];
    const dir = Math.sign(target.x - hero.x) || hero.facing;
    this.cast = { target, phase: target.phase, elapsed: 0, beat: 0, x: hero.x, y: hero.y, targetX: target.x, dir, trailAt: 0.08 };
    this.charge = 0;
    hero.beginBossSetCast(end, beats[0], dir);
    scene.events.emit("toast", BOSS_SET_ULTIMATES[this.set].name);
    scene.fx.rimGlow(palette.main, 620, 0.35);
    scene.fx.ring(hero.cx, GROUND_Y - 6, palette.light, 234, 490, 0.32);
    this.windup(target);
    sfx.bossSetUltimate(this.set, "charge");
    return true;
  }

  update(dt: number) {
    const target = this.activeBoss();
    this.syncBoss(target);
    const cast = this.cast;
    if (!cast) return;
    if (target !== cast.target) {
      this.finish();
      return;
    }
    if (this.hero.state !== "setUltimate" || this.hero.locked || this.hero.isStunned()) {
      if (cast.beat === 0) this.charge = 100;
      this.finish();
      return;
    }
    const phaseShifted = target.phase !== cast.phase || target.invuln > 0;
    if (phaseShifted && cast.beat === 0) {
      this.charge = 100;
      this.finish();
      return;
    }
    const profile = PROFILES[this.set];
    cast.elapsed = Math.min(profile.end, cast.elapsed + dt);
    this.hero.invuln = Math.max(this.hero.invuln, dt + 0.075);
    this.move(cast);
    // The movement finishes even if an impact opened a protected phase.
    if (!phaseShifted && cast.beat < profile.beats.length && cast.elapsed >= profile.beats[cast.beat]) {
      this.impact(cast, cast.beat);
      cast.beat += 1;
    }
    if (cast.elapsed >= profile.end) this.finish();
  }

  private finish() {
    this.cast = undefined;
    this.hero.endBossSetCast();
  }

  private move(cast: Cast) {
    const { hero, scene } = this;
    const { palette } = PROFILES[this.set];
    const { elapsed: t, dir } = cast;
    let x: number;
    let y: number;
    if (this.set === "forge") {
      x = stride(cast.x, cast.targetX - dir * 62, (t - 0.11) / 0.53);
      const peak = Math.min(cast.y, GROUND_Y - 208);
      y = t < 0.42 ? stride(cast.y, peak, (t - 0.09) / 0.33)
        : peak + (GROUND_Y - peak) * unit((t - 0.42) / 0.27) ** 2;
    } else if (this.set === "rift") {
      const far = cast.targetX + dir * 110;
      x = t < 0.43 ? stride(cast.x, far, (t - 0.14) / 0.20)
        : stride(far, cast.targetX - dir * 83, (t - 0.43) / 0.19);
      hero.facing = t < 0.34 || t >= 0.64 ? dir : -dir;
      y = stride(cast.y, GROUND_Y - 25, t / 0.31) + 25 * ease((t - 0.67) / 0.21);
    } else {
      x = stride(cast.x, cast.x - dir * 54, t / 0.42);
      const peak = Math.min(cast.y, GROUND_Y - 174);
      y = t < 0.91 ? stride(cast.y, peak, t / 0.37) - 9 * Math.sin(t * 12) * ease(t / 0.28)
        : stride(peak - 9 * Math.sin(0.91 * 12), GROUND_Y, (t - 0.91) / 0.33);
    }
    const edge = hero.bodyW * 0.34;
    hero.x = Math.min(scene.arenaMax - edge, Math.max(scene.arenaMin + edge, x));
    hero.y = y;
    hero.vx = hero.vy = 0;
    if (t < 0.74 && t >= cast.trailAt) {
      cast.trailAt = t + (this.set === "rift" ? 0.050 : 0.10);
      scene.fx.afterimage(hero.sprite, palette.main, this.set === "rift" ? 0.68 : 0.36, 255);
      if (this.set === "orbit") scene.fx.ring(hero.cx, hero.cy, palette.light, 123, 225, 0.38);
    }
  }

  private windup(target: Enemy) {
    const { fx } = this.scene;
    const pal = PROFILES[this.set].palette;
    const { cx: x, cy: y } = target;
    if (this.set === "forge") {
      fx.groundScorch(x, pal.main, 2.2, 745);
      fx.shockRing(x, GROUND_Y - 10, 282, pal.main, 690);
      fx.embers(this.hero.cx, this.hero.cy, pal, 17, 155);
    } else if (this.set === "rift") {
      fx.slash(this.hero.cx, this.hero.cy, this.hero.facing, pal, { scale: 0.94, thin: true, tilt: -0.24, duration: 205 });
      fx.ring(x, y, pal.dark, 181, 380);
      fx.speedLines(pal.main, 375, 11);
    } else {
      fx.ring(x, GROUND_Y - 5, pal.main, 322, 730, 0.38);
      fx.pillar(x, pal.dark, 0.68, 1.55, 570);
      fx.zoomPunch(0.016, 270);
    }
  }

  private impact(cast: Cast, beat: number) {
    const { target } = cast;
    const { fx, combatSys } = this.scene;
    const profile = PROFILES[this.set];
    const pal = profile.palette;
    const final = beat === profile.beats.length - 1;
    const { cx: x, cy: y } = target;
    const counter = final && (target instanceof CampaignBoss || target instanceof OperationBoss)
      ? target.onSetUltimateBreak(this.hero, this.set) : undefined;
    if (this.set === "forge") {
      fx.pillar(x, pal.light, 2.15, 1.8, 555);
      for (const offset of [-151, -82, 82, 151]) fx.pillar(x + offset, pal.main, 0.76, 1.11, 440);
      fx.shockRing(x, GROUND_Y - 16, 535, pal.main, 575);
      fx.embers(x, y, pal, 31, 240);
    } else if (this.set === "rift") {
      const dir = beat === 0 ? cast.dir : -cast.dir;
      fx.slash(x, y, dir, pal, { scale: final ? 2.05 : 1.57, cross: final, tilt: final ? 0.32 : -0.38, duration: 320 });
      fx.lightning(x - 188 * dir, y + 60, x + 188 * dir, y - 88, pal.light, 2.7, 2, 280);
      fx.shards(x, y, pal, 13, 465);
      if (final) this.onExpose(target);
    } else {
      const sky = Math.max(30, y - 335);
      const offset = [-188, 188, 0][beat];
      fx.flashCore(x + offset, sky, final ? 1.8 : 1.15, 245);
      fx.lightning(x + offset, sky, x, y, pal.light, final ? 5.4 : 3.1, final ? 4 : 2, 370);
      fx.ring(x, y, pal.main, final ? 305 : 172, 480);
      if (final) fx.pillar(x, pal.main, 1.51, 1.75, 570);
    }
    this.scene.dealDamage(this.hero, target, {
      damage: profile.damage[beat], dir: cast.dir, knock: 0, heavy: final,
      postureMult: final ? (this.set === "forge" ? 3.1 : 2.25) : 1,
      color: pal.main, suppressImpactSound: true, equipmentEffect: true,
    });
    fx.impactBurst(x, y, pal, final ? 2.12 : 1.32);
    this.hero.impulse(final ? 1.19 : 1.09, final ? 0.84 : 0.93);
    if (final) {
      fx.tintScreen(pal.dark, 0.20, 400);
      fx.impactFrame(pal.light, 70);
      fx.rimGlow(pal.main, 470, 0.42);
      fx.shake(this.set === "forge" ? 0.019 : 0.014, 245);
      fx.zoomPunch(this.set === "orbit" ? 0.066 : 0.051, 360);
      fx.label(x, y - 126, BOSS_SET_ULTIMATES[this.set].name.toUpperCase(), hex(pal.light));
      combatSys.hitstop = Math.max(combatSys.hitstop, 0.123);
      combatSys.addStyle(185, `boss-ultimate-${this.set}`);
      if (counter) {
        combatSys.flow.reportBossFinisher(this.hero, counter);
        fx.shockRing(x, y, 405, pal.light, 500);
        fx.lightning(this.hero.cx, this.hero.cy, x, y, pal.light, 2.3, 3, 285);
        this.scene.events.emit("toast", counter);
        sfx.bossSetResonance(this.set);
      }
    }
    sfx.bossSetUltimate(this.set, beat);
  }
}
