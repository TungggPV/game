import Phaser from "phaser";
import { DEPTH, GRAVITY, GROUND_Y, type Team } from "../config/constants";
import type { StatusEffect, StatusKind } from "../config/heroes";
import { addImg } from "../systems/assets";
import type { GameScene } from "../scenes/GameScene";
import type { FlowAction } from "../systems/CombatFlow";
import type { CampaignFinisherHit } from "../systems/aerialFinishers";
import type { WeakPointStrike } from "../systems/BossWeakPoints";

export type Hit = {
  damage: number;
  dir: number;
  knock?: number;
  /** Pulls target horizontally toward hit.source instead of pushing outward. */
  pull?: number;
  launch?: number;
  stun?: number;
  status?: StatusEffect;
  color: number;
  /** Ignore shields and super armour (skills, ultimates). */
  heavy?: boolean;
  /** The skill plays a shared impact cue after resolving all targets. */
  suppressImpactSound?: boolean;
  /** Optional posture break damage multiplier. */
  postureMult?: number;
  /** Optional flat HP healed per hit target. */
  lifesteal?: number;
  /** Applies Nova Blade Ion Mark for bonus plasma detonation. */
  ionMark?: number;
  /** Cryo shatter: 1.5x bonus damage if target is slowed or stunned. */
  shatterBonus?: boolean;
  source?: Actor;
  element?: "pyro" | "cryo" | "electro" | "geo" | "void";
  flow?: FlowAction;
  laneCounterToken?: number;
  weakPointStrike?: WeakPointStrike;
  dashStrike?: boolean;
  campaignFinisher?: CampaignFinisherHit;
  campaignPrelude?: CampaignFinisherHit;
  echoImprint?: boolean;
  equipmentEffect?: boolean;
};

const STATUS_TICK: Record<StatusKind, { every: number; damage: number; color: number }> = {
  burn: { every: 0.4, damage: 5, color: 0xff7a24 },
  poison: { every: 0.35, damage: 4, color: 0x7dff6a },
  slow: { every: 0, damage: 0, color: 0xffe14a },
  stun: { every: 0, damage: 0, color: 0xfff6a0 },
};
const IMPACT_TINT_TIME = 0.072;

export abstract class Actor {
  readonly sprite: Phaser.GameObjects.Image;
  readonly shadow: Phaser.GameObjects.Image;
  x: number;
  y = GROUND_Y;
  vx = 0;
  vy = 0;
  facing = 1;
  hp: number;
  maxHp: number;
  dead = false;
  invuln = 0;
  hitstun = 0;
  bodyW: number;
  bodyH: number;
  flying = false;
  /** Multiplies incoming knockback; heavy foes resist. */
  weight = 1;
  status: Partial<Record<StatusKind, { time: number; acc: number }>> = {};
  protected flashTime = 0;
  private flashColor = 0xffffff;
  protected baseTint: number | null = null;
  hitShake = 0;
  hitShakeDir = 1;
  private statusAura?: Phaser.GameObjects.Image;

  // Sub-Frame Interpolation (GĐ 6)
  prevX: number;
  prevY: number;
  prevScaleX = 1;
  prevScaleY = 1;
  prevRotation = 0;

  // Posture / Break Bar (GĐ 7)
  maxPosture = 0;
  posture = 0;
  brokenTimer = 0;

  // Elemental Status (GĐ 7)
  elementalStatus?: "pyro" | "cryo" | "electro" | "geo" | "void";
  elementalStatusTimer = 0;
  ionMarkTimer = 0;

  abstract readonly team: Team;

  constructor(
    protected scene: GameScene,
    x: number,
    texture: string,
    hp: number,
    body: { w: number; h: number },
    depth: number,
  ) {
    this.x = x;
    this.prevX = x;
    this.prevY = GROUND_Y;
    this.hp = this.maxHp = hp;
    this.bodyW = body.w;
    this.bodyH = body.h;
    this.shadow = scene.add.image(x, GROUND_Y, "contact_shadow").setDisplaySize(body.w * 1.35, 24).setDepth(DEPTH.shadow);
    this.sprite = addImg(scene, x, this.y, texture).setOrigin(0.5, 1).setDepth(depth);
  }

  get onGround() {
    return !this.flying && this.y >= GROUND_Y - 0.5;
  }

  get cx() {
    return this.x;
  }

  get cy() {
    return this.y - this.bodyH / 2;
  }

  isBroken(): boolean {
    return this.brokenTimer > 0;
  }

  bounds() {
    return new Phaser.Geom.Rectangle(this.x - this.bodyW / 2, this.y - this.bodyH, this.bodyW, this.bodyH);
  }

  isSlowed() {
    return (this.status.slow?.time ?? 0) > 0;
  }

  isStunned() {
    return (this.status.stun?.time ?? 0) > 0;
  }

  applyStatus(effect: StatusEffect) {
    const cur = this.status[effect.kind];
    this.status[effect.kind] = { time: Math.max(cur?.time ?? 0, effect.time), acc: cur?.acc ?? 0 };
  }

  capturePrevTransform() {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevScaleX = this.sprite.scaleX;
    this.prevScaleY = this.sprite.scaleY;
    this.prevRotation = this.sprite.rotation;
  }

  /** Returns damage actually dealt (0 if ignored). */
  takeHit(hit: Hit): number {
    if (this.dead || this.invuln > 0) return 0;
    let dealt = Math.max(1, Math.round(hit.damage));
    if (this.isBroken()) {
      // 1.5x damage when broken
      dealt = Math.round(dealt * 1.5);
    }
    dealt = this.capDamage(dealt, hit);
    if (dealt <= 0) return 0;
    this.hp = Math.max(0, this.hp - dealt);
    this.flashTime = IMPACT_TINT_TIME;
    this.flashColor = hit.color;
    this.hitShake = hit.heavy ? 0.16 : 0.09;
    this.hitShakeDir = hit.dir || 1;
    if (hit.pull && hit.source) {
      const pullDir = Math.sign(hit.source.x - this.x);
      this.vx = pullDir * hit.pull * this.weight;
      if (Math.abs(hit.source.x - this.x) > 58) {
        this.x += pullDir * Math.min(28, Math.abs(hit.source.x - this.x) - 52) * this.weight;
      }
    } else {
      const knock = (hit.knock ?? 165) * this.weight;
      this.vx = hit.dir * knock;
    }
    if (hit.launch && !this.flying) {
      const launchMultiplier = this.y < GROUND_Y - 40 ? 0.45 : 1;
      this.vy = -hit.launch * this.weight * launchMultiplier;
    }
    if (hit.status) this.applyStatus(hit.status);
    if (hit.stun) this.applyStatus({ kind: "stun", time: hit.stun });
    this.onHurt(hit, dealt);
    if (this.hp <= 0) this.die(hit);
    return dealt;
  }

  protected capDamage(damage: number, _hit: Hit) { return damage; }
  protected statusDamage(damage: number, color: number) {
    this.hp = Math.max(0, this.hp - damage);
    if (this.hp <= 0) this.die({ damage: 0, dir: this.facing, color });
    return damage;
  }
  protected abstract onHurt(hit: Hit, dealt: number): void;
  protected abstract die(hit: Hit): void;

  protected physics(dt: number, friction: number, gravityScale = 1, horizontalStep?: number, verticalTime = dt) {
    if (!this.flying) {
      const gMultiplier = !this.onGround && this.hitstun > 0 ? 0.55 : 1;
      const gravity = GRAVITY * gMultiplier * gravityScale;
      this.y += (this.vy + gravity * verticalTime * 0.5) * verticalTime;
      this.vy += gravity * verticalTime;
      if (this.y >= GROUND_Y) {
        this.y = GROUND_Y;
        this.vy = 0;
      }
    }
    if (horizontalStep !== undefined) {
      this.x += horizontalStep;
    } else if (friction > 0 && (this.onGround || this.flying)) {
      const drag = Math.exp(-friction * dt);
      this.x += this.vx * (1 - drag) / friction;
      this.vx *= drag;
    } else {
      this.x += this.vx * dt;
    }
    const [minX, maxX] = this.scene.arenaBounds();
    this.x = Phaser.Math.Clamp(this.x, minX + this.bodyW * 0.3, maxX - this.bodyW * 0.3);
  }

  protected updateStatus(dt: number) {
    let auraColor: number | null = null;
    for (const kind of Object.keys(this.status) as StatusKind[]) {
      const s = this.status[kind]!;
      s.time -= dt;
      if (s.time <= 0) {
        delete this.status[kind];
        continue;
      }
      auraColor ??= STATUS_TICK[kind].color;
      const tick = STATUS_TICK[kind];
      if (tick.every > 0) {
        s.acc += dt;
        while (s.acc >= tick.every && !this.dead) {
          s.acc -= tick.every;
          const dealt = this.statusDamage(tick.damage, tick.color);
          if (dealt > 0) this.scene.fx.number(this.cx, this.y - this.bodyH, dealt, tick.color);
        }
      }
    }
    if (auraColor !== null && !this.dead) {
      this.statusAura ??= this.scene.add.image(0, 0, "glow").setBlendMode(Phaser.BlendModes.ADD).setDepth(this.sprite.depth - 1);
      this.statusAura
        .setPosition(this.cx, this.cy)
        .setTint(auraColor)
        .setScale((this.bodyW / 128) * 1.6, (this.bodyH / 128) * 1.3)
        .setAlpha(0.35 + Math.sin(this.scene.time.now / 90) * 0.15)
        .setVisible(true);
    } else {
      this.statusAura?.setVisible(false);
    }
  }

  protected renderCommon() {
    this.shadow.setPosition(this.x, GROUND_Y);
    const height = Math.max(0, GROUND_Y - this.y);
    const shadowScale = Math.max(0.25, 1 - height / 450);
    const shadowAlpha = (this.flying ? 0.35 : 0.85) * Math.max(0.2, 1 - height / 500);
    this.shadow.setScale(
      shadowScale * ((this.bodyW * 1.35) / 128),
      shadowScale * (24 / 64),
    ).setAlpha(shadowAlpha);

    if (this.flashTime > 0) this.tintImpact();
    else if (this.isStunned()) this.sprite.setTint(0xfff6a0);
    else if (this.baseTint !== null) this.sprite.setTint(this.baseTint);
    else this.sprite.clearTint();
  }

  applyHitstopShake(dt: number) {
    if (this.hitShake <= 0 || this.dead) return;
    this.hitShake = Math.max(0, this.hitShake - dt);
    const amp = (this.hitShake > 0.08 ? 7.5 : 4.8) * (this.hitShake / 0.1);
    const osc = Math.sin(performance.now() * 0.11) >= 0 ? 1 : -1;
    this.sprite.x = this.x + osc * amp;
    if (this.flashTime > 0) {
      this.tintImpact();
      this.flashTime = Math.max(0, this.flashTime - dt);
    } else {
      this.sprite.clearTint();
    }
  }

  private tintImpact() {
    const factor = this.flashTime / IMPACT_TINT_TIME * 0.28;
    const channel = (shift: number) => Math.round(255 - (255 - ((this.flashColor >> shift) & 0xff)) * factor);
    this.sprite.setTint(Phaser.Display.Color.GetColor(channel(16), channel(8), channel(0)));
  }

  tickTimers(dt: number) {
    this.flashTime -= dt;
    this.hitShake = Math.max(0, this.hitShake - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.hitstun = Math.max(0, this.hitstun - dt);
    if (this.brokenTimer > 0) {
      this.brokenTimer = Math.max(0, this.brokenTimer - dt);
      if (this.brokenTimer <= 0 && this.maxPosture > 0) {
        this.posture = this.maxPosture;
      }
    }
    if (this.elementalStatusTimer > 0) {
      this.elementalStatusTimer -= dt;
      if (this.elementalStatusTimer <= 0) {
        this.elementalStatus = undefined;
      }
    }
    if (this.ionMarkTimer > 0) {
      this.ionMarkTimer = Math.max(0, this.ionMarkTimer - dt);
    }
  }

  destroy() {
    this.sprite.destroy();
    this.shadow.destroy();
    this.statusAura?.destroy();
  }
}
