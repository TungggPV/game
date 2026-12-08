import Phaser from "phaser";
import { DEPTH, GROUND_Y } from "../config/constants";
import { ENEMIES, type EnemyDef, type EnemyType } from "../config/content";
import { ENEMY_ART_ORIGIN_X, ENEMY_CORE, resolveEnemyArt, riftEnemyTexture } from "../config/enemyArt";
import { anchorX, hasTex, setTex, textureHeight } from "../systems/assets";
import { getDifficultyModifiers } from "../systems/difficulty";
import { EnemyMotion, type EnemyMove as Move, type EnemyState as State } from "../systems/enemyMotion";
import { EnemyRig } from "../systems/enemyRig";
import { BLAST_RADIUS, BOSS_BEAM, CLONE_RADIUS, EnemyWarning, majorEnemyWarning, MELEE_REACH, SAFE_HALF_WIDTH, SNIPE, SUPPORT_RADIUS } from "../systems/enemyWarning";
import { PALETTE } from "../systems/Fx";
import { AfterimageRingBuffer, expDecay } from "../systems/motionSynth";
import { sfx } from "../systems/sfx";
import { isInsideLane, type CameraLane } from "../systems/BossCameraMotion";
import type { GameScene } from "../scenes/GameScene";
import { Actor, type Hit } from "./Actor";
import type { Hero } from "./Hero";

const LEFT_FACING_TEX = new Set(["crawler", "bomber", "boss_slam", "boss_whip", "boss_beam"]);
const ARMOR_FAMILY: Partial<Record<EnemyType, string>> = {
  bomber: "crawler", sniper: "hunter", drone: "hunter", aegis_prime: "aegis", archon_zero: "boss",
};
function enemyArmor(scene: GameScene, type: EnemyType, pose: string) {
  const family = ARMOR_FAMILY[type];
  if (!family || (pose !== family && !pose.startsWith(family + "_"))) return pose;
  const key = type + pose.slice(family.length);
  return hasTex(scene, key) ? key : pose;
}

export type EliteAffix = "vampiric" | "orbit_shield" | "teleporter" | "molten_trail";
type LaneArrival = "outside" | "early" | "late";
const PERFECT_LANE_WINDOW = 0.30;
export const LANE_BREAK_DURATION = 3.2;

export class Enemy extends Actor {
  readonly team = "enemy" as const;
  readonly def: EnemyDef;
  state: State = "idle";
  protected timer = 0.6 + Math.random() * 0.5;
  private windupSerial = 0;
  private laneDodge?: { lane: CameraLane; arrivals: Map<Hero, LaneArrival> };
  private stateDuration = 0.6;
  private fadeAlpha = 0;
  protected move: Move | null = null;
  private moveHit = new Set<Actor>();
  private cooldown = 1 + Math.random();
  private baseScale: number;
  private readonly warning: EnemyWarning;
  private readonly motion?: EnemyMotion;
  private readonly rig?: EnemyRig;
  private readonly customArt: boolean;
  private deathDirection = 1;
  private turnDelay = 0;
  private hoverSeed = Math.random() * 10;
  private attackIndex = 0;
  enraged = false;
  phase: 1 | 2 | 3 = 1;
  shieldHp = 0;
  maxShieldHp = 0;
  readonly afterimages: AfterimageRingBuffer;

  // Elite Affixes
  isElite = false;
  affixes: EliteAffix[] = [];
  eliteAura?: Phaser.GameObjects.Arc;
  orbitSpheres: Phaser.GameObjects.Arc[] = [];
  orbitAngle = 0;
  teleportTimer = 4.5;
  moltenTimer = 0;
  dimensionSafeX?: number;

  private bossMandala?: Phaser.GameObjects.Image;
  private enemyFxGfx: Phaser.GameObjects.Graphics;
  private effectTimer = 0;
  practiceTarget = false;

  constructor(scene: GameScene, type: EnemyType, x: number, hpScale: number, profile?: EnemyDef) {
    const def = profile ?? ENEMIES[type];
    const diff = getDifficultyModifiers(scene.mode === "operation" || scene.mode === "echo" || scene.campaignBossTrial ? "normal" : undefined);
    const finalHpScale = hpScale * diff.hpMult;
    const scaledBody = { w: Math.round(def.body.w * 1.18), h: Math.round(def.body.h * 1.18) };
    const customArt = !!profile && hasTex(scene, profile.sprite);
    const art = customArt ? def.sprite : resolveEnemyArt(scene, type);
    super(scene, x, art, Math.round(def.hp * finalHpScale), scaledBody, DEPTH.enemy);
    this.def = def;
    this.customArt = customArt;
    this.flying = !!def.flying;
    this.warning = new EnemyWarning(scene);
    if (customArt || art === riftEnemyTexture(type)) {
      this.motion = new EnemyMotion();
      const height = customArt ? def.height : Math.min(def.height * (def.scale ?? 1) * 1.18, this.bodyH * 1.15);
      this.baseScale = height / this.sprite.height;
    } else {
      this.baseScale = (def.height / textureHeight(ENEMIES[type].sprite)) * (def.scale ?? 1) * 1.18;
    }
    this.weight = type === "archon_zero" ? 0.05 : type === "boss" ? 0.1 : type === "aegis_prime" ? 0.2 : type === "mutant" ? 0.35 : type === "aegis" ? 0.5 : 1;
    if (type === "aegis_prime") {
      this.shieldHp = this.maxShieldHp = Math.round(300 * finalHpScale);
      this.maxPosture = this.posture = 500;
    } else if (type === "boss") {
      this.maxPosture = this.posture = 1000;
    } else if (type === "archon_zero") {
      this.maxPosture = this.posture = 1500;
    } else {
      const guard = type === "aegis" ? 142 : type === "mutant" ? 118 : type === "drone" ? 94 : 77;
      this.maxPosture = this.posture = guard;
    }
    this.afterimages = new AfterimageRingBuffer(scene, DEPTH.enemy - 1);
    this.enemyFxGfx = scene.add.graphics().setDepth(this.sprite.depth + 1).setBlendMode(Phaser.BlendModes.ADD);
    if (type === "boss" || type === "archon_zero") {
      this.bossMandala = scene.add
        .image(x, this.cy, "boss_mandala")
        .setTint(ENEMY_CORE[type])
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.42)
        .setDepth(this.sprite.depth - 1);
    }

    if (this.flying) this.y = GROUND_Y - 280;
    this.sprite.setOrigin(customArt ? 0.5 : this.motion ? ENEMY_ART_ORIGIN_X[type] : anchorX(ENEMIES[type].sprite), 1).setScale(this.baseScale);
    this.sprite.setPosition(x, this.y);
    // Spawn in from the edge with a short fade so waves read clearly.
    this.sprite.setAlpha(0);
    scene.tweens.add({ targets: this, fadeAlpha: 1, duration: 300 });
    if (this.motion && !customArt && scene.game.renderer.type === Phaser.WEBGL) {
      this.rig = new EnemyRig(scene, this.sprite, type);
    }
  }

  get isBoss() {
    return this.def.type === "boss" || this.def.type === "archon_zero";
  }

  get attackIntent() {
    return this.state === "windup" || this.state === "active" ? this.move : null;
  }

  get windupRemaining() { return this.state === "windup" ? Math.max(0, this.timer) : 0; }
  get windupSequence() { return this.windupSerial; }

  get cameraDanger() {
    const move = this.attackIntent;
    if (!this.isBoss || this.dead || !move) return undefined;
    const [minX, maxX] = this.scene.arenaBounds();
    return majorEnemyWarning(this, move, minX, maxX, this.dimensionSafeX);
  }

  makeElite(affixes?: EliteAffix[]) {
    this.isElite = true;
    const POOL: EliteAffix[] = ["vampiric", "orbit_shield", "teleporter", "molten_trail"];
    if (affixes && affixes.length > 0) {
      this.affixes = affixes;
    } else {
      const count = Math.random() < 0.35 ? 2 : 1;
      Phaser.Utils.Array.Shuffle(POOL);
      this.affixes = POOL.slice(0, count);
    }
    this.baseScale *= 1.22;
    this.maxHp = Math.round(this.maxHp * 1.6);
    this.hp = this.maxHp;
    this.maxPosture = this.posture = 250;
    this.weight *= 0.5;

    // Glowing elite aura
    this.eliteAura = this.scene.add.circle(this.x, this.y, 45, 0xffbb00, 0.25)
      .setStrokeStyle(3, 0xffbb00, 0.8)
      .setDepth(DEPTH.shadow + 1);
    this.scene.tweens.add({
      targets: this.eliteAura,
      scaleX: 1.15,
      scaleY: 1.15,
      alpha: 0.5,
      duration: 600,
      yoyo: true,
      repeat: -1,
    });

    if (this.affixes.includes("orbit_shield")) {
      for (let i = 0; i < 2; i++) {
        const s = this.scene.add.circle(this.x, this.cy, 12, 0x18e6ff, 0.9)
          .setStrokeStyle(2, 0xffffff, 0.9)
          .setDepth(DEPTH.enemy + 1);
        this.orbitSpheres.push(s);
      }
    }
  }

  doTeleport() {
    const target = this.target();
    if (!target) return;
    this.scene.fx.sparks(this.x, this.cy, 0xaa44ff, 1, 14);
    sfx.dash();
    const side = Math.random() < 0.5 ? 1 : -1;
    this.x = Phaser.Math.Clamp(target.x + side * 90, this.scene.arenaMin + 50, this.scene.arenaMax - 50);
    this.facing = this.x < target.x ? 1 : -1;
    this.scene.fx.sparks(this.x, this.cy, 0xaa44ff, 1, 14);
  }

  private target(): Hero | undefined {
    let best: Hero | undefined;
    let bestD = Infinity;
    for (const h of this.scene.heroes) {
      if (h.dead) continue;
      const d = Math.abs(h.x - this.x);
      if (d < bestD) {
        bestD = d;
        best = h;
      }
    }
    return best;
  }

  update(dt: number) {
    this.capturePrevTransform();
    this.afterimages.update(dt);
    this.tickTimers(dt);
    if (this.state === "dying") {
      this.timer -= dt;
      this.physics(dt, 4);
      this.render();
      return;
    }
    this.updateStatus(dt);
    if (this.dead) return;

    const target = this.practiceTarget ? undefined : this.target();
    const modSpeed = this.scene.activeModifier === "fast" ? 1.35 : 1;
    const speedMul = (this.isSlowed() ? 0.5 : 1) * (this.enraged ? 1.35 : 1) * modSpeed;
    this.timer -= dt * (this.isSlowed() ? 0.6 : 1);
    this.cooldown -= dt * speedMul;

    if (this.isStunned() || this.isBroken()) {
      this.clearTelegraph();
      if (this.state === "windup" || this.state === "active") this.setState("recover", 0.3);
    } else if (this.state === "hurt") {
      if (this.hitstun <= 0) this.setState("move", 0);
    } else if (target) {
      this.ai(target, dt, speedMul);
    }

    if (this.isBoss && this.state === "windup" && this.scene.phase === "fight") {
      const safe = this.cameraDanger?.safe;
      if (safe) this.observeSafeLane(safe, this.windupRemaining);
      else this.laneDodge = undefined;
    }

    if (this.flying) {
      const hoverY = GROUND_Y - 270 + Math.sin(this.scene.time.now / 500 + this.hoverSeed) * 30;
      if (this.state !== "active") this.y += (hoverY - this.y) * Math.min(1, dt * 3);
    }
    this.physics(dt, this.state === "active" ? 1 : 8);
    if (!this.flying) this.separate();

    if (this.isElite) {
      this.eliteAura?.setPosition(this.x, this.y);
      if (this.orbitSpheres.length > 0) {
        this.orbitAngle += dt * 3.5;
        for (let i = 0; i < this.orbitSpheres.length; i++) {
          const a = this.orbitAngle + (i * Math.PI * 2) / this.orbitSpheres.length;
          const ox = this.x + Math.cos(a) * 65;
          const oy = this.y - this.bodyH * 0.5 + Math.sin(a) * 35;
          this.orbitSpheres[i].setPosition(ox, oy);

          for (const h of this.scene.heroes) {
            if (!h.dead && Math.hypot(h.x - ox, (h.y - h.bodyH * 0.5) - oy) < 32) {
              this.scene.dealDamage(this, h, { damage: 15, dir: Math.sign(h.x - this.x) || 1, knock: 160, color: 0x18e6ff });
            }
          }
        }
      }

      if (this.affixes.includes("teleporter")) {
        this.teleportTimer -= dt;
        if (this.teleportTimer <= 0) {
          this.teleportTimer = 4.5 + Math.random() * 2;
          this.doTeleport();
        }
      }

      if (this.affixes.includes("molten_trail") && this.onGround && Math.abs(this.vx) > 30) {
        this.moltenTimer -= dt;
        if (this.moltenTimer <= 0) {
          this.moltenTimer = 0.45;
          const mx = this.x;
          this.scene.fx.ring(mx, GROUND_Y - 4, 0xff5511, 40, 1800, 0.4);
          this.scene.time.delayedCall(400, () => {
            for (const h of this.scene.heroes) {
              if (!h.dead && Math.abs(h.x - mx) < 40 && h.onGround) {
                this.scene.dealDamage(this, h, { damage: 10, dir: 1, knock: 50, color: 0xff5511 });
              }
            }
          });
        }
      }
    }

    const disp = Math.hypot(this.x - this.prevX, this.y - this.prevY);
    if (disp > 16 && (this.state === "active" || this.move === "charge" || this.move === "leap")) {
      this.afterimages.emitIntermediate(
        this.prevX,
        this.prevY,
        this.x,
        this.y,
        this.sprite.texture.key,
        this.sprite.frame?.name,
        ENEMY_CORE[this.def.type],
        this.sprite.scaleX,
        this.sprite.scaleY,
        this.sprite.rotation,
        2,
        this.sprite.flipX,
        this.sprite.originX,
        this.sprite.originY,
        this.motion ? 0.21 : 0.33,
        this.motion ? 0.13 : 0.18,
      );
    }

    this.render();
  }

  protected setState(state: State, time: number) {
    if (state === "windup") this.windupSerial += 1;
    this.laneDodge = undefined;
    this.state = state;
    this.timer = time;
    this.stateDuration = Math.max(0.08, time);
  }

  private observeSafeLane(lane: CameraLane, remaining: number) {
    if (!this.laneDodge || this.laneDodge.lane.left !== lane.left || this.laneDodge.lane.right !== lane.right) {
      this.laneDodge = { lane, arrivals: new Map() };
    }
    const { arrivals } = this.laneDodge;
    for (const hero of this.scene.heroes) {
      if (hero.dead) {
        arrivals.delete(hero);
      } else if (!isInsideLane(hero.cx, lane)) {
        arrivals.set(hero, "outside");
      } else {
        const previous = arrivals.get(hero);
        if (previous === "outside") arrivals.set(hero, remaining <= PERFECT_LANE_WINDOW ? "late" : "early");
        else if (previous === undefined) arrivals.set(hero, "early");
      }
    }
    return arrivals;
  }

  protected resolveSafeLaneDodge(lane?: CameraLane) {
    if (!lane || !this.laneDodge || this.state !== "windup" || this.scene.phase !== "fight") return;
    // The hero has already moved on the frame that releases the attack.
    const arrivals = this.observeSafeLane(lane, 0);
    this.laneDodge = undefined;
    for (const hero of this.scene.heroes) {
      if (arrivals.get(hero) === "late") this.scene.onPerfectLaneDodge(hero, this);
    }
    return arrivals;
  }

  get canLaneCounter(): boolean { return this.isBoss && !this.dead && this.invuln <= 0 && !this.isBroken(); }

  onLaneCounter(_hero: Hero): string | undefined {
    if (!this.canLaneCounter) return;
    const interrupted = this.state === "windup";
    this.clearTelegraph();
    this.move = null;
    this.vx = this.vy = 0;
    this.posture = 0;
    this.brokenTimer = LANE_BREAK_DURATION;
    this.setState("recover", this.brokenTimer + 0.15);
    if (interrupted) this.scene.bossInterrupts += 1;
    const label = interrupted ? "BẺ MẠCH · NGẮT CHIÊU" : "BẺ MẠCH · VỠ THẾ THỦ";
    this.scene.fx.label(this.cx, this.y - this.bodyH - 58, label, "#ffe1a8");
    return label;
  }

  private face(target: Hero, dt: number) {
    const want = target.x >= this.x ? 1 : -1;
    if (want === this.facing) {
      this.turnDelay = 0;
      return;
    }
    // Shield bearers and the boss turn slowly so the player can punish from behind.
    const delay = this.def.type === "aegis" ? 0.7 : this.isBoss ? 0.5 : 0.1;
    this.turnDelay += dt;
    if (this.turnDelay >= delay) {
      this.facing = want;
      this.turnDelay = 0;
    }
  }

  protected ai(target: Hero, dt: number, speedMul: number) {
    const dx = target.x - this.x;
    const dist = Math.abs(dx);

    if (this.state === "windup") {
      if (this.timer <= 0) this.release(target);
      return;
    }
    if (this.state === "active") {
      this.activeHits();
      if (this.timer <= 0) {
        this.clearTelegraph();
        this.setState("recover", this.isBoss ? 0.7 : 0.55);
      }
      return;
    }
    if (this.state === "recover") {
      if (this.timer <= 0) this.setState("move", 0);
      return;
    }

    this.face(target, dt);
    const choice = this.cooldown <= 0 ? this.pickMove(dist, target) : null;
    if (choice && this.scene.combatSys.canCommit(this, choice)) {
      this.startWindup(choice, target);
      return;
    }

    const type = this.def.type;
    const ranged = type === "hunter" || type === "sniper" || type === "drone";
    const preferred = type === "sniper" ? 540 : type === "drone" ? 400 : type === "hunter" ? 350 : type === "aegis" ? 205 : this.isBoss ? 230 : 96;
    const speed = this.def.speed * speedMul;
    if (choice && !ranged && dist < 158) {
      this.state = "move";
      this.vx = -Math.sign(dx || this.facing) * speed * 0.56;
      return;
    }
    if (dist > preferred + 20) {
      this.state = "move";
      this.vx = Math.sign(dx) * speed;
    } else if (dist < preferred - 60 && (ranged || type === "aegis")) {
      this.state = "move";
      this.vx = -Math.sign(dx) * speed * 0.7;
    } else {
      this.vx *= 0.8;
      if (Math.abs(this.vx) <= 20 && this.state === "move") this.state = "idle";
    }
  }

  private pickMove(dist: number, target: Hero): Move | null {
    switch (this.def.type) {
      case "crawler":
        return dist < 260 ? "leap" : null;
      case "mutant":
        if (dist < 170) return "punch";
        return dist > 380 && dist < 800 ? "charge" : null;
      case "hunter":
        return dist < 700 ? "shoot" : null;
      case "aegis":
        if (dist < 150) return "bash";
        return dist < 650 ? "shoot" : null;
      case "aegis_prime":
        if (dist < 200) return "bash";
        return dist < 700 ? "shoot" : null;
      case "bomber":
        return dist < 220 ? "explode" : null;
      case "sniper":
        return dist < 950 ? "snipe" : null;
      case "drone":
        return "buff";
      case "archon_zero": {
        const cycle: Move[] = this.phase === 3
          ? ["dimension_slash", "clone_cross", "slam", "dimension_slash"]
          : this.phase === 2
          ? ["clone_cross", "charge", "beam", "whip"]
          : ["charge", "whip", "slam", "beam"];
        const m = cycle[this.attackIndex % cycle.length];
        this.attackIndex += 1;
        void target;
        return m;
      }
      case "boss": {
        const cycle: Move[] = this.phase === 3
          ? ["slam", "charge", "beam", "whip", "summon"]
          : this.phase === 2
          ? ["charge", "slam", "beam", "summon"]
          : this.enraged
          ? ["slam", "beam", "whip", "summon", "beam", "slam"]
          : ["slam", "beam", "whip", "summon"];
        let m = cycle[this.attackIndex % cycle.length];
        this.attackIndex += 1;
        if (m === "whip" && dist > 380) m = "beam";
        if (m === "summon" && this.scene.enemies.filter((e) => !e.dead && !e.isBoss).length > 2) m = "slam";
        void target;
        return m;
      }
    }
  }

  private startWindup(move: Move, target: Hero) {
    this.move = move;
    this.moveHit.clear();
    this.vx = 0;
    this.facing = target.x >= this.x ? 1 : -1;
    const fast = this.enraged ? 0.75 : 1;
    const diff = getDifficultyModifiers(this.scene.mode === "operation" || this.scene.mode === "echo" ? "normal" : undefined);
    const windups: Record<Move, number> = {
      leap: 0.42, punch: 0.55, charge: 0.6, shoot: 0.55, bash: 0.45, slam: 0.95, beam: 1.05, whip: 0.6, summon: 0.6,
      explode: 1.2, snipe: 1.3, buff: 0.8, clone_cross: 0.85, dimension_slash: 1.25,
    };
    this.setState("windup", windups[move] * fast * diff.telegraphMult);
    if (move === "dimension_slash") {
      const [minX, maxX] = this.scene.arenaBounds();
      this.dimensionSafeX = minX + 220 + Math.random() * (maxX - minX - 440);
    }
    if (move === "beam" || move === "slam" || move === "explode" || move === "snipe" || move === "clone_cross" || move === "dimension_slash") sfx.warn();
  }

  private clearTelegraph() {
    this.warning.clear();
  }

  private release(target: Hero) {
    this.impulse(1.16, 0.88);
    this.clearTelegraph();
    const d = Math.round(this.def.damage * getDifficultyModifiers(this.scene.mode === "operation" || this.scene.mode === "echo" ? "normal" : undefined).damageMult);
    switch (this.move) {
      case "leap":
        this.vx = this.facing * 720;
        this.vy = -590;
        this.scene.fx.dust(this.x, this.facing, 1.3);
        sfx.dash();
        this.setState("active", 0.55);
        break;
      case "charge":
        this.vx = this.facing * 830;
        this.scene.fx.dust(this.x, this.facing, 1.6);
        this.scene.fx.ring(this.x, this.cy, 0xff4d6d, 90, 220, 0.45, "shock_wave");
        this.setState("active", 0.65);
        sfx.dash();
        break;
      case "punch":
      case "bash":
      case "whip": {
        const range = MELEE_REACH[this.move];
        const rect = new Phaser.Geom.Rectangle(this.facing > 0 ? this.x : this.x - range, this.y - this.bodyH * 0.9, range, this.bodyH * 0.9);
        this.scene.enemyAttack(this, rect, { damage: this.move === "whip" ? d * 1.1 : d, dir: this.facing, knock: 580, launch: 390, color: 0xff3355, heavy: true });
        this.scene.fx.slash(this.x + this.facing * range * 0.45, this.y - this.bodyH * 0.5, this.facing, this.isBoss ? PALETTE.boss : PALETTE.enemy, { scale: this.move === "whip" ? 2.6 : 1.55, tilt: this.move === "whip" ? 0.3 : 0.42, sweep: 1.55, duration: 250, cross: this.move === "bash" });
        this.scene.fx.dust(this.x, this.facing, 1.25);
        this.scene.fx.shake(this.isBoss ? 0.012 : 0.0055, 110);
        this.vx = this.facing * (this.move === "bash" ? 420 : 340);
        this.impulse(1.26, 0.78);
        sfx.swing();
        this.setState("active", 0.22);
        break;
      }
      case "shoot": {
        const sx = this.x + this.facing * this.bodyW * 0.45;
        const sy = this.flying ? this.y - 20 : this.y - this.bodyH * 0.55;
        const angle = Phaser.Math.Angle.Between(sx, sy, target.x, target.y - 70);
        const speed = 520;
        const aim = this.flying ? angle : this.facing > 0 ? 0 : Math.PI;
        this.scene.spawnProjectile({
          owner: this, x: sx, y: sy, vx: Math.cos(aim) * speed, vy: Math.sin(aim) * speed, size: 16, color: 0xff4d6d, pierce: 1, style: "enemy",
          hit: { damage: d, dir: this.facing, knock: 220, color: 0xff4d6d },
        });
        if (this.scene.activeModifier === "double_shot") {
          const aim2 = aim + (this.flying ? 0.2 : 0.08);
          this.scene.spawnProjectile({
            owner: this, x: sx, y: sy, vx: Math.cos(aim2) * speed, vy: Math.sin(aim2) * speed, size: 14, color: 0xff4d6d, pierce: 1, style: "enemy",
            hit: { damage: Math.round(d * 0.8), dir: this.facing, knock: 200, color: 0xff4d6d },
          });
        }
        sfx.enemyShot();
        this.setState("active", 0.15);
        break;
      }
      case "slam": {
        this.scene.fx.shake(0.018, 280);
        sfx.boom();
        this.scene.fx.flashCore(this.x, GROUND_Y - 20, 2.2, 220);
        this.scene.fx.ring(this.x, GROUND_Y - 4, PALETTE.boss.main, 420, 600, 0.22);
        this.scene.fx.shards(this.x, GROUND_Y - 20, { main: 0x7a86a0, light: 0xcfd8ea, dark: 0x30384a }, 18, 800);
        this.scene.fx.dust(this.x, 1, 2);
        this.scene.fx.dust(this.x, -1, 2);
        for (const dir of [-1, 1]) this.scene.spawnShockwave(this, this.x + dir * 120, dir, this.enraged ? 620 : 520, d);
        this.setState("active", 0.3);
        break;
      }
      case "beam": {
        const [minX, maxX] = this.scene.arenaBounds();
        const x0 = this.facing > 0 ? this.x + BOSS_BEAM.inset : minX;
        const x1 = this.facing > 0 ? maxX : this.x - BOSS_BEAM.inset;
        this.scene.spawnBeam(this, x0, x1, BOSS_BEAM.y, BOSS_BEAM.height, d * 1.2);
        this.setState("active", 0.5);
        break;
      }
      case "summon":
        sfx.warn();
        const summonType = this.phase >= 2 ? "bomber" : "crawler";
        for (let i = 0; i < (this.enraged ? 3 : 2); i += 1) {
          this.scene.time.delayedCall(i * 200, () => this.scene.spawnEnemy(summonType, i % 2 ? "left" : "right"));
        }
        this.setState("active", 0.3);
        break;
      case "explode":
        sfx.boom();
        this.scene.fx.explosion(this.cx, this.cy, { main: 0xff4400, light: 0xffffaa, dark: 0x991100 }, 220);
        this.scene.areaHit(this, this.cx, this.cy, BLAST_RADIUS, { damage: d, dir: this.facing, knock: 550, color: 0xff4400 });
        for (const e of this.scene.enemies) {
          if (e !== this && !e.dead && Phaser.Math.Distance.Between(this.cx, this.cy, e.cx, e.cy) < 220) {
            e.takeHit({ damage: Math.round(d * 0.75), dir: Math.sign(e.x - this.x) || 1, knock: 300, color: 0xff4400 });
          }
        }
        this.die({ damage: 9999, dir: this.facing, color: 0xff4400 });
        break;
      case "snipe": {
        sfx.shoot();
        const [minX, maxX] = this.scene.arenaBounds();
        const aimY = this.y - SNIPE.aboveY;
        const x0 = this.facing > 0 ? this.x : minX;
        const x1 = this.facing > 0 ? maxX : this.x;
        this.scene.spawnBeam(this, x0, x1, aimY, SNIPE.height, d * 1.5);
        this.setState("active", 0.3);
        break;
      }
      case "buff":
        sfx.zap();
        this.scene.fx.ring(this.x, this.y - 20, 0x33ffaa, 260, 400);
        for (const e of this.scene.enemies) {
          if (e !== this && !e.dead && Phaser.Math.Distance.Between(this.x, this.y, e.x, e.y) < SUPPORT_RADIUS) {
            e.vx *= 1.3;
            this.scene.fx.label(e.x, e.y - e.bodyH - 10, "BUFF!", "#33ffaa");
          }
        }
        this.setState("active", 0.4);
        break;
      case "clone_cross": {
        sfx.dash();
        this.scene.fx.shockRing(this.x, this.cy, 220, 0x8844ff);
        const leftX = this.scene.arenaMin + 80;
        const rightX = this.scene.arenaMax - 80;
        this.scene.fx.slash(leftX + 120, this.cy, 1, PALETTE.volt, { scale: 2.8, duration: 300 });
        this.scene.fx.slash(rightX - 120, this.cy, -1, PALETTE.volt, { scale: 2.8, duration: 300 });
        this.scene.areaHit(this, this.x, this.cy, CLONE_RADIUS, { damage: Math.round(d * 0.9), dir: this.facing, knock: 350, color: 0x8844ff });
        this.setState("active", 0.4);
        break;
      }
      case "dimension_slash": {
        this.scene.fx.shake(0.035, 550);
        sfx.boom();
        this.scene.fx.dualImpactFlash(0xd946ef, 0x18e6ff, 350);
        this.scene.fx.shockRing(this.x, this.cy, 450, 0xd946ef);

        const safeX = this.dimensionSafeX ?? this.x;
        const safe = { left: safeX - SAFE_HALF_WIDTH, right: safeX + SAFE_HALF_WIDTH };
        const arrivals = this.resolveSafeLaneDodge(safe);
        for (const h of this.scene.heroes) {
          if (h.dead) continue;
          if (!isInsideLane(h.x, safe)) {
            this.scene.dealDamage(this, h, {
              damage: Math.round(d * 1.4),
              dir: Math.sign(h.x - this.x) || 1,
              knock: 550,
              launch: 300,
              color: 0xd946ef,
            });
            this.scene.fx.slash(h.x, h.cy, 1, PALETTE.boss, { scale: 2.5, duration: 250 });
          } else {
            if (arrivals?.get(h) !== "late") this.scene.fx.label(h.x, h.y - h.bodyH - 30, "NÉ THÀNH CÔNG!", "#7dffb0");
            h.gainEnergy(30);
          }
        }
        this.setState("active", 0.5);
        break;
      }
    }
  }

  /** Contact damage while leaping/charging. */
  private activeHits() {
    if (this.move !== "leap" && this.move !== "charge") return;
    const rect = this.bounds();
    for (const h of this.scene.heroes) {
      if (h.dead || this.moveHit.has(h)) continue;
      if (Phaser.Geom.Intersects.RectangleToRectangle(rect, h.bounds())) {
        this.moveHit.add(h);
        this.scene.dealDamage(this, h, { damage: Math.round(this.def.damage * getDifficultyModifiers(this.scene.mode === "operation" || this.scene.mode === "echo" ? "normal" : undefined).damageMult), dir: this.facing, knock: 420, launch: 300, color: 0xff3355 });
      }
    }
    if (this.move === "leap" && this.onGround && this.timer < 0.4) this.timer = 0;
  }

  /** Aegis and Aegis Prime shield blocks light frontal hits or absorbs shield HP. */
  shieldFactor(hit: Hit): number {
    if (this.def.type === "aegis_prime" && this.shieldHp > 0) {
      this.shieldHp = Math.max(0, this.shieldHp - hit.damage);
      if (this.shieldHp <= 0) {
        this.scene.fx.flashCore(this.cx, this.cy, 1.5);
        this.scene.fx.label(this.x, this.y - this.bodyH - 20, "VỠ KHIÊN!", "#ffdd55");
        sfx.boom();
      }
      return 0.1;
    }
    if ((this.def.type !== "aegis" && this.def.type !== "aegis_prime") || hit.heavy || this.isStunned() || this.state === "hurt") return 1;
    const attackerX = hit.source?.x ?? this.x - hit.dir;
    const fromFront = Math.sign(attackerX - this.x) === this.facing;
    return fromFront ? 0.15 : 1;
  }

  takeHit(hit: Hit) {
    if (this.state === "dying") return 0;
    return super.takeHit(hit);
  }

  juggle(lift: number) {
    if (this.dead || this.flying || this.isBoss || this.def.type === "aegis_prime") return;
    if (this.def.type === "aegis" && !this.isBroken()) return;
    this.vy = Math.min(this.vy, -lift);
    this.hitstun = Math.max(this.hitstun, 0.24);
    this.clearTelegraph();
    this.setState("hurt", 0);
  }

  protected onHurt(hit: Hit, dealt: number) {
    if (hit.launch && !this.flying) {
      this.impulse(0.76, 1.32);
    } else {
      this.impulse(hit.heavy ? 1.34 : 1.22, hit.heavy ? 0.72 : 0.8);
    }
    this.anim.lean = -(hit.dir || this.facing) * (hit.heavy ? 0.3 : 0.2);
    // Light enemies get interrupted; heavy ones only flinch from big hits.
    const threshold = this.isBoss ? Infinity : this.def.type === "mutant" ? 28 : this.def.type === "aegis" ? 20 : 0;
    if (dealt > threshold && this.state !== "dying") {
      this.clearTelegraph();
      this.hitstun = hit.heavy ? 0.42 : 0.32;
      this.setState("hurt", 0);
    }
    if (this.isBoss) {
      if (this.def.type === "archon_zero") {
        if (this.hp < this.maxHp * 0.35 && this.phase < 3) {
          this.phase = 3;
          this.enraged = true;
          if (!this.motion) this.baseTint = 0xd946ef;
          this.scene.onBossEnrage(this);
          this.scene.events.emit("toast", "Archon Zero chuyển dạng: Lõi Hư Không — Trảm Không Gian!");
          this.scene.fx.dualImpactFlash(0xd946ef, 0x18e6ff, 320);
          this.scene.fx.shockRing(this.x, this.cy, 380, 0xd946ef);
        } else if (this.hp < this.maxHp * 0.7 && this.phase < 2) {
          this.phase = 2;
          if (!this.motion) this.baseTint = 0x8844ff;
          this.scene.onBossEnrage(this);
          this.scene.events.emit("toast", "Archon Zero chuyển dạng: Lôi Điện Phân Thân!");
          this.scene.fx.dualImpactFlash(0x8844ff, 0xffe45c, 300);
        }
      } else {
        if (this.hp < this.maxHp * 0.33 && this.phase < 3) {
          this.phase = 3;
          this.enraged = true;
          this.scene.onBossEnrage(this);
          this.scene.events.emit("toast", "Colossus bước vào Pha 3: Nộ Khí Cuồng Nộ!");
        } else if (this.hp < this.maxHp * 0.66 && this.phase < 2) {
          this.phase = 2;
          this.scene.onBossEnrage(this);
          this.scene.events.emit("toast", "Colossus bước vào Pha 2: Thiết Giáp Phá!");
        } else if (!this.enraged && this.hp < this.maxHp * 0.5) {
          this.enraged = true;
          this.scene.onBossEnrage(this);
        }
      }
    }
    void hit;
  }

  protected die(hit: Hit) {
    this.dead = true;
    this.clearTelegraph();
    this.setState("dying", this.isBoss ? 2 : 0.5);
    this.deathDirection = hit.dir || this.facing;
    this.vx = hit.dir * (this.isBoss ? 0 : 380);
    if (!this.flying && !this.isBoss) this.vy = -420;
    this.flying = false;
    this.scene.onEnemyKilled(this, hit);
    this.scene.tweens.add({
      targets: this,
      fadeAlpha: 0,
      delay: this.isBoss ? 1400 : 200,
      duration: this.isBoss ? 600 : 300,
    });
    this.shadow.setVisible(false);
  }

  get removable() {
    return this.state === "dying" && this.timer <= 0;
  }

  private separate() {
    for (const other of this.scene.enemies) {
      if (other === this || other.dead || other.flying) continue;
      const dx = this.x - other.x;
      const min = (this.bodyW + other.bodyW) * 0.3;
      if (Math.abs(dx) < min) this.x += Math.sign(dx || Math.random() - 0.5) * (min - Math.abs(dx)) * 0.1;
    }
  }

  private anim = { sx: 1, sy: 1, vx: 0, vy: 0, lean: 0, turn: 1, stride: 0, bob: 0, wasGround: true, lastTex: "" };

  impulse(sx: number, sy: number) {
    this.anim.sx = sx;
    this.anim.sy = sy;
    this.anim.vx = 0;
    this.anim.vy = 0;
  }

  override applyHitstopShake(dt: number) {
    super.applyHitstopShake(dt);
    this.rig?.syncTransform();
  }

  private resolveEnemyFrame(moving: boolean): { tex: string; nextTex: string; frac: number } {
    const a = this.anim;
    const tNow = this.scene.time.now;
    const step4 = (baseKey: string) => {
      const p = Phaser.Math.Clamp(1 - this.timer / Math.max(0.08, this.stateDuration), 0, 0.999);
      const u = this.state === "windup" ? p : 1 + p * 2;
      const i = Math.min(3, Math.floor(u));
      const j = Math.min(3, i + 1);
      return { tex: `${baseKey}_${i + 1}`, nextTex: `${baseKey}_${j + 1}`, frac: u - i };
    };
    const loop = (baseKey: string, count: number, phase: number) => {
      const i = ((Math.floor(phase) % count) + count) % count;
      const j = (i + 1) % count;
      return { tex: `${baseKey}_${i + 1}`, nextTex: `${baseKey}_${j + 1}`, frac: phase - Math.floor(phase) };
    };
    const single = (k: string) => ({ tex: k, nextTex: k, frac: 0 });

    if (this.isBoss) {
      if (this.state === "windup" || this.state === "active") {
        if (this.move === "slam") return step4("boss_slam");
        if (this.move === "whip" || this.move === "dimension_slash") return step4("boss_whip");
        if (this.move === "beam" || this.move === "clone_cross") return step4("boss_beam");
        if (this.move === "summon") return single("boss_summon");
        return single(this.enraged ? "boss_rage" : "boss");
      }
      if (moving) return loop("boss_run", 12, a.stride);
      if (this.state !== "hurt" && this.state !== "dying") return loop("boss_idle", 6, tNow / 120);
      return single(this.enraged ? "boss_rage" : this.def.sprite);
    }

    if (this.def.type === "crawler" || this.def.type === "bomber") {
      if (this.state === "selfDestruct" || (this.state === "active" && this.move === "explode")) return single("crawler_explode");
      if (this.state === "windup" || (this.state === "active" && this.move === "leap")) return step4("crawler_leap");
      if (moving) return loop(`${this.def.type}_run`, 12, a.stride);
      if (this.state !== "hurt" && this.state !== "dying") return loop(`${this.def.type}_idle`, 6, tNow / 120);
      return single(this.def.sprite);
    }

    if (this.def.type === "mutant") {
      if (this.state === "windup" || this.state === "active") return step4("mutant_punch");
      if (moving) return loop("mutant_run", 12, a.stride);
      if (this.state !== "hurt" && this.state !== "dying") return loop("mutant_idle", 6, tNow / 120);
      return single(this.def.sprite);
    }

    if (this.def.type === "hunter" || this.def.type === "sniper" || this.def.type === "drone") {
      if (this.state === "active" && (this.move === "shoot" || this.move === "snipe")) return single("hunter_fire");
      if (this.state === "windup") return single("hunter_dive");
      if (this.state !== "hurt" && this.state !== "dying") return loop("hunter_idle", 6, tNow / 110);
      return single(this.def.sprite);
    }

    if (this.def.type === "aegis" || this.def.type === "aegis_prime") {
      if (this.isBroken() || this.state === "hurt") return single("aegis_break");
      if ((this.state === "windup" || this.state === "active") && this.move === "bash") return step4("aegis_bash");
      if ((this.state === "windup" || this.state === "active") && this.move === "shoot") return single("aegis_shot");
      if (moving) return loop("aegis_run", 12, a.stride);
      if (this.state !== "dying") return loop("aegis_idle", 6, tNow / 125);
      return single(this.def.sprite);
    }

    return single(this.def.sprite);
  }

  protected poseForState() {}

  private render() {
    const dt = this.scene.dt || 1 / 60;
    const t = this.scene.time.now / 1000;
    const progress = Phaser.Math.Clamp(1 - this.timer / this.stateDuration, 0, 1);
    const a = this.anim;
    if (!this.dead && this.onGround && !a.wasGround) {
      this.impulse(1.2, 0.8);
      this.scene.fx.dust(this.x, 1, this.bodyW / 140);
      this.scene.fx.dust(this.x, -1, this.bodyW / 140);
    }
    a.wasGround = this.onGround;

    const k = 420;
    const c = 22;
    a.vx += ((1 - a.sx) * k - a.vx * c) * dt;
    a.vy += ((1 - a.sy) * k - a.vy * c) * dt;
    a.sx += a.vx * dt;
    a.sy += a.vy * dt;
    a.turn = expDecay(a.turn, this.facing, this.isBoss ? 12 : 20, dt);

    if (this.motion) this.renderRift(this.motion, dt, progress);
    else this.renderLegacy(dt, t);
    this.poseForState();
    this.renderCommon();
    if (!this.motion && this.state === "windup" && this.flashTime <= 0 && !this.isStunned()) {
      const pulse = 0.5 + Math.sin(t * 24) * 0.5;
      this.sprite.setTint(Phaser.Display.Color.GetColor(255, 196 + pulse * 59, 204 + pulse * 51));
    }
    this.sprite.setAlpha(this.fadeAlpha);
    if (this.motion) {
      const movement = this.onGround ? Math.abs(this.vx) / Math.max(1, this.def.speed) : 0;
      this.rig?.update(t + this.hoverSeed, this.motion.gait, movement, this.state, progress, this.visibleInCombat());
    }
    if (this.state === "windup" && this.move && !this.customArt) {
      const [minX, maxX] = this.scene.arenaBounds();
      const target = this.move === "shoot" && this.flying ? this.target() : undefined;
      this.warning.show(this, this.move, progress, minX, maxX, target, this.dimensionSafeX);
    }
    this.drawProceduralEnemyFX(t, dt, progress);
  }

  private renderRift(motion: EnemyMotion, dt: number, progress: number) {
    const a = this.anim;
    const pose = motion.update({
      type: this.def.type,
      state: this.state,
      move: this.move,
      progress,
      dt,
      facing: this.facing,
      speedRatio: Math.abs(this.vx) / Math.max(1, this.def.speed),
      velocityRatio: Phaser.Math.Clamp(this.vx / Math.max(1, this.def.speed), -1.2, 1.2),
      hitDirection: this.dead ? this.deathDirection : this.hitShakeDir,
      airborne: !this.onGround,
      flying: this.flying,
      broken: this.isBroken(),
      seed: this.hoverSeed,
    });
    const direction = this.state === "windup" ? this.facing : a.turn;
    const flip = direction * (this.customArt ? this.def.artFacing : 1) < 0;
    const anchor = this.customArt ? 0.5 : ENEMY_ART_ORIGIN_X[this.def.type];
    const turnCompression = 0.86 + Math.min(1, Math.abs(a.turn)) * 0.14;
    this.sprite
      .setFlipX(flip)
      .setOrigin(flip ? 1 - anchor : anchor, 1)
      .setPosition(this.x + pose.x * this.bodyW, this.y + pose.y * this.bodyH)
      .setScale(
        this.baseScale * pose.width * (1 + (a.sx - 1) * 0.30) * turnCompression,
        this.baseScale * pose.height * (1 + (a.sy - 1) * 0.30),
      )
      .setRotation(pose.tilt);
    if (motion.footStrike && this.bodyH >= 160 && this.visibleInCombat()) {
      this.scene.fx.dust(this.x - this.facing * 12, -this.facing, this.isBoss ? 0.85 : 0.45);
    }
  }

  private renderLegacy(dt: number, t: number) {
    const a = this.anim;
    const moving = (this.state === "move" || this.state === "idle") && Math.abs(this.vx) > 16;
    if (moving) a.stride = (a.stride + Math.max(14.5, Math.abs(this.vx) / (this.isBoss ? 11.2 : 7.4)) * dt) % 12;
    else if (Math.abs(this.vx) < 6) a.stride = 0;
    const resolved = this.resolveEnemyFrame(moving);
    const tex = hasTex(this.scene, resolved.tex) ? resolved.tex : this.def.sprite;

    if (tex !== a.lastTex) {
      if (hasTex(this.scene, tex)) {
        setTex(this.sprite, enemyArmor(this.scene, this.def.type, tex));
        const texH = textureHeight(tex);
        this.baseScale = (this.def.height / texH) * (this.def.scale ?? 1) * 1.18 * (this.isElite ? 1.22 : 1);
      }
      a.lastTex = tex;
    }

    const sign = a.turn >= 0 ? 1 : -1;
    const poseFacing =
      LEFT_FACING_TEX.has(tex) ||
      tex.startsWith("crawler_run_") ||
      tex.startsWith("crawler_idle_") ||
      tex.startsWith("crawler_leap_") ||
      tex.startsWith("bomber_run_") ||
      tex.startsWith("bomber_idle_") ||
      tex.startsWith("boss_slam_") ||
      tex.startsWith("boss_whip_") ||
      tex.startsWith("boss_beam_")
        ? -1
        : this.def.artFacing;
    const flip = sign !== poseFacing;
    const ax = anchorX(tex);
    this.sprite.setFlipX(flip).setOrigin(flip ? 1 - ax : ax, 1);

    const runCycle = (a.stride / 12) * Math.PI * 2;
    const targetBob =
      moving && !this.flying
        ? -Math.abs(Math.sin(runCycle)) *
          (this.def.type === "crawler" || this.def.type === "bomber" ? 2.5 : this.def.type === "mutant" ? 5 : 4.5)
        : 0;
    a.bob = expDecay(a.bob, targetBob, 20, dt);

    let lean = 0;
    let yOff = a.bob;
    let sx = 1;
    let sy = 1;
    if (this.state === "windup") {
      // Deep coiled anticipation crouch before exploding forward
      const p = Math.min(1, 1 - Math.max(0, this.timer) / Math.max(0.18, this.stateDuration));
      lean = -this.facing * 0.16 * p;
      sy = 1 - 0.12 * p;
      sx = 1 + 0.09 * p;
      yOff = 0;
    } else if (this.state === "active") {
      lean = this.facing * 0.18;
      sx = 1.06;
      sy = 0.95;
      yOff = 0;
    } else if (this.state === "hurt") {
      lean = -this.facing * 0.24;
      yOff = 0;
    } else if (moving) {
      sy = 1 + Math.cos(runCycle * 2) * 0.025;
      lean = (this.vx / (this.def.speed * 1.5)) * 0.08;
    } else {
      sy = 1 + Math.sin(t * 2.6 + this.hoverSeed) * 0.015;
    }
    if (this.flying) lean = Phaser.Math.Clamp(this.vx / 900, -0.25, 0.25) + Math.sin(t * 3 + this.hoverSeed) * 0.04;
    if (this.state === "dying") lean = a.lean + (this.isBoss ? 0 : dt * 2 * this.facing);
    a.lean += (lean - a.lean) * Math.min(1, dt * 12);

    const scale = this.baseScale;
    const renderSx = scale * a.sx * sx * Math.max(0.83, Math.abs(a.turn));
    const renderSy = scale * a.sy * sy;
    this.sprite
      .setPosition(this.x, this.y + yOff)
      .setScale(renderSx, renderSy)
      .setRotation(a.lean);
  }

  private visibleInCombat() {
    const view = this.scene.cameras.main.worldView;
    return this.x >= view.x - this.bodyW && this.x <= view.right + this.bodyW;
  }

  private drawProceduralEnemyFX(t: number, dt: number, progress: number) {
    const g = this.enemyFxGfx;
    g.clear();
    if (this.dead || !this.visibleInCombat()) {
      this.bossMandala?.setVisible(false);
      return;
    }

    const type = this.def.type;
    const operationColor = this.scene.operation?.definition.color;
    const energy = this.isBoss ? this.def.tint ?? ENEMY_CORE[type] : operationColor ?? ENEMY_CORE[type];
    const x = this.sprite.x;
    const y = this.sprite.y - this.sprite.displayHeight * 0.43;
    const dir = this.facing;
    const charging = this.state === "windup";
    const striking = this.state === "active";
    const pulse = (1 + Math.sin(t * 6.5 + this.hoverSeed)) / 2;
    if (operationColor && !this.isBoss) {
      const yMark = this.sprite.y - 3;
      const width = this.bodyW * (0.92 + pulse * 0.15);
      g.lineStyle(1.2, energy, 0.21 + pulse * 0.12).strokeEllipse(x, yMark, width, this.flying ? width * 0.30 : width * 0.18);
      g.fillStyle(energy, 0.46 + pulse * 0.25).fillCircle(x + width * 0.46, yMark, 2.4);
    }

    if (this.flying) {
      this.drawAirSystems(g, t, energy, x, y);
    } else if (type === "aegis" || type === "aegis_prime") {
      const intact = type === "aegis" ? !this.isBroken() && this.state !== "hurt" : this.shieldHp > 0;
      if (intact) {
        const sweep = dir > 0 ? 0 : Math.PI;
        const radius = this.sprite.displayHeight * 0.36;
        const shieldX = x + dir * this.sprite.displayWidth * 0.09;
        g.lineStyle(this.hitShake > 0.03 ? 3 : 1.5, energy, this.hitShake > 0.03 ? 0.82 : 0.28 + pulse * 0.12);
        g.beginPath().arc(shieldX, y, radius, sweep - 0.63, sweep + 0.63).strokePath();
        g.lineStyle(1, 0xfff0d7, 0.55);
        g.beginPath().arc(shieldX, y, radius + 6, sweep - 0.24, sweep + 0.24).strokePath();
      }
    } else if (this.isBoss) {
      this.drawBossEnergy(g, t, energy, x, y);
    } else if (type === "bomber") {
      const coreX = x - dir * this.sprite.displayWidth * 0.19;
      const coreY = y - this.sprite.displayHeight * 0.09;
      const beat = charging ? 0.55 + 0.45 * Math.sin(t * (14 + progress * 18)) : pulse;
      g.fillStyle(energy, charging ? 0.33 + 0.30 * beat : 0.14).fillCircle(coreX, coreY, 8 + beat * 6);
      g.fillStyle(0xffeac8, 0.55 + beat * 0.36).fillCircle(coreX, coreY, 2 + beat * 2);
      if (charging) {
        this.effectTimer -= dt;
        if (this.effectTimer <= 0) {
          this.effectTimer = 0.13 - progress * 0.06;
          this.scene.fx.sparks(coreX, coreY, energy, 0.62, 3, 185);
        }
      }
    } else if (type === "mutant" && this.onGround && this.state === "active" && this.move === "charge") {
      this.effectTimer -= dt;
      if (this.effectTimer <= 0) {
        this.effectTimer = 0.085;
        this.scene.fx.dust(this.x - dir * 22, -dir, 0.82);
        this.scene.fx.sparks(this.x - dir * 25, GROUND_Y - 16, energy, 0.65, 4, 160);
      }
    } else if (type === "crawler" && striking && this.move === "leap") {
      const length = 40 + Math.max(0, 1 - progress) * 64;
      g.lineStyle(2.2, energy, 0.35 + 0.2 * pulse);
      g.lineBetween(x - dir * 24, y + 4, x - dir * length, y + 11);
      g.lineBetween(x - dir * 35, y - 10, x - dir * (length + 16), y - 7);
    }

    if (charging) {
      const radius = Math.max(18, this.sprite.displayHeight * 0.35);
      const segment = 0.31 + progress * 0.54;
      const col = this.customArt || this.move === "buff" ? energy : 0xff9279;
      g.lineStyle(1.6, col, 0.32 + progress * 0.32);
      for (let i = 0; i < 2; i++) {
        const angle = t * 4.2 + i * Math.PI;
        g.beginPath().arc(x, y, radius + 12 * (1 - progress), angle, angle + segment).strokePath();
      }
    }
  }

  private drawAirSystems(g: Phaser.GameObjects.Graphics, t: number, energy: number, x: number, y: number) {
    const type = this.def.type;
    if (type === "drone") {
      const baseY = this.sprite.y - 1;
      const width = this.sprite.displayWidth * 0.27;
      g.lineStyle(1.4, energy, 0.42).strokeEllipse(x, baseY, width * 2, 12);
      for (let i = 0; i < 3; i++) {
        const phase = t * 4 + i * Math.PI * 2 / 3;
        g.fillStyle(energy, 0.7).fillCircle(x + Math.cos(phase) * width, baseY + Math.sin(phase) * 7, 2.5);
      }
      if (this.state === "active" && this.move === "buff") {
        const ally = this.scene.enemies.find((e) => e !== this && !e.dead && Math.hypot(e.x - this.x, e.y - this.y) < SUPPORT_RADIUS);
        if (ally) {
          g.lineStyle(2, energy, 0.46).lineBetween(x, baseY, ally.x, ally.cy);
          g.lineStyle(1, 0xe8fff1, 0.7).strokeCircle(ally.x, ally.cy, 13);
        }
      }
      return;
    }
    const dir = this.facing;
    const jetX = x - dir * Math.min(this.sprite.displayWidth * 0.35, 78);
    const firing = this.state === "active";
    const torque = type === "sniper" ? 0.73 : 1.2;
    const flicker = 0.84 + Math.sin(t * 37 + this.hoverSeed) * 0.16;
    const thrust = (18 + Math.min(23, Math.abs(this.vx) * 0.065)) * torque * flicker;
    for (let i = 0; i < (type === "hunter" ? 2 : 1); i += 1) {
      const jetY = y + 7 + i * 11;
      const length = thrust * (1 - i * 0.25) * (firing ? 1.2 : 1);
      g.fillStyle(energy, 0.28).fillTriangle(jetX, jetY - 5, jetX, jetY + 5, jetX - dir * length, jetY + 4);
      g.fillStyle(0xffffff, 0.57).fillTriangle(jetX, jetY - 2, jetX, jetY + 2, jetX - dir * length * 0.45, jetY + 2);
    }
  }

  private drawBossEnergy(g: Phaser.GameObjects.Graphics, t: number, energy: number, x: number, y: number) {
    const isArchon = this.def.type === "archon_zero";
    const color = this.enraged && !this.customArt ? (isArchon ? 0xf39cff : 0xff7462) : energy;
    const rate = this.enraged ? 0.9 : 0.38;
    const pulse = 1 + Math.sin(t * 3.5) * 0.065;
    this.bossMandala
      ?.setPosition(x, y)
      .setTint(color)
      .setRotation(t * rate)
      .setDisplaySize(this.bodyW * 1.52 * pulse, this.bodyH * 1.28 * pulse)
      .setAlpha(this.enraged ? 0.31 : 0.18)
      .setVisible(true);

    const rx = this.bodyW * (isArchon ? 0.64 : 0.51);
    const ry = this.bodyH * (isArchon ? 0.48 : 0.37);
    const count = isArchon ? 4 + this.phase : 4;
    for (let i = 0; i < count; i++) {
      const phase = t * rate + i * Math.PI * 2 / count;
      const px = x + Math.cos(phase) * rx;
      const py = y + Math.sin(phase) * ry;
      const span = 4 + (i % 2) * 3;
      g.fillStyle(color, isArchon ? 0.62 : 0.36).fillTriangle(px, py - span, px + span, py + 5, px - span, py + 7);
      g.fillStyle(0xffeee2, 0.67).fillTriangle(px, py - span, px + 2, py + 4, px - 2, py + 3);
    }
  }

  override destroy() {
    this.rig?.destroy();
    this.bossMandala?.destroy();
    this.enemyFxGfx.destroy();
    this.eliteAura?.destroy();
    this.orbitSpheres.forEach((s) => s.destroy());
    this.orbitSpheres = [];
    this.afterimages.destroy();
    this.warning.destroy();
    super.destroy();
  }
}
