import Phaser from "phaser";
import { ARENA_WIDTH } from "../config/constants";
import { type EnemyType } from "../config/content";
import { getDailySeed, mulberry32 } from "../config/daily";
import { ECHO_BOSS, ECHO_WAVES } from "../config/echo";
import { EXPEDITION_BOSS } from "../config/expedition";
import { OPERATION_BOSSES } from "../config/operationBosses";
import { RIFT_ACCENT, RIFT_WAVES } from "../config/rift";
import { Enemy } from "../entities/Enemy";
import { CampaignBoss } from "../entities/CampaignBoss";
import { OperationBoss } from "../entities/OperationBoss";
import type { GameScene } from "../scenes/GameScene";
import { EchoWarden } from "./EchoRun";
import { getDifficultyModifiers } from "./difficulty";
import { unlockEntry } from "./progress";
import { sfx } from "./sfx";
import { voice } from "./voice";

const ENDLESS_MODIFIERS = [
  { id: "fast" as const, label: "⚡ QUÁI NHANH (+35% Tốc độ)" },
  { id: "lava" as const, label: "🔥 SÀN DUNG NHAM (Phun trào định kỳ)" },
  { id: "no_heal" as const, label: "☠️ KHÔNG HỒI MÁU (Không rớt vật phẩm máu)" },
  { id: "double_shot" as const, label: "🎯 ĐẠN ĐÔI (Quái bắn 2 phát đạn)" },
];

export class SpawnDirector {
  spawnQueue: EnemyType[] = [];
  spawnTimer = 0;
  spawnSide = 1;

  constructor(private scene: GameScene) {}

  update(dt: number) {
    if (this.scene.mode === "training") return;
    if (this.scene.phase === "fight") {
      this.spawnTimer -= dt;
      const maxAlive = this.scene.mode === "coop" ? 6 : 4;
      if (this.spawnQueue.length && this.spawnTimer <= 0 && this.aliveEnemies().length < maxAlive) {
        this.spawnEnemy(this.spawnQueue.shift()!);
        this.spawnTimer = 0.75;
      }
      if (!this.spawnQueue.length && this.aliveEnemies().length === 0 && this.scene.campaignObjectives.enemiesCleared()) {
        this.scene.campaignObjectives.clear();
        this.scene.onWaveCleared();
      }
    }
  }

  clear() {
    this.spawnQueue = [];
    this.spawnTimer = 0;
    this.spawnSide = 1;
  }

  aliveEnemies(): Enemy[] {
    return this.scene.enemies.filter((e) => !e.dead);
  }

  startStage() {
    this.scene.waveIndex = this.scene.campaignBossTrial ? this.scene.stage.waves.length - 1 : 0;
    this.scene.arenaMin = ARENA_WIDTH * this.scene.waveIndex;
    this.scene.arenaMax = this.scene.arenaMin + ARENA_WIDTH;
    this.scene.buildWorld();
    this.scene.cameras.main.setScroll(this.scene.arenaMin, 0);
    this.scene.heroes.forEach((h, i) => {
      h.x = this.scene.arenaMin + 200 + i * 110;
      h.y = this.scene.groundY;
      h.vx = h.vy = 0;
      h.facing = 1;
      if (h.dead) h.revive(0.6);
    });
    this.scene.setPhase("intro", 2.2);

    if (this.scene.mode === "endless") {
      this.scene.events.emit("banner", "CHẾ ĐỘ VÔ TẬN", "Chiến đấu đến hơi thở cuối cùng", 0x18e6ff);
    } else if (this.scene.mode === "bossrush") {
      this.scene.events.emit("banner", "BOSS RUSH", "Hạ gục 3 Đại Trùm liên tiếp", 0xff3355);
    } else if (this.scene.mode === "daily") {
      this.scene.events.emit("banner", "THỬ THÁCH NGÀY", this.scene.stage.name, this.scene.stage.accent);
    } else {
      this.scene.events.emit("banner", this.scene.stage.subtitle.toUpperCase(), this.scene.stage.name, this.scene.stage.accent);
    }
    this.scene.lockHeroes(true);
  }

  startWave() {
    this.scene.setPhase("fight", 0);
    this.scene.lockHeroes(false);
    this.spawnTimer = 0.3;
    if (this.scene.waveIndex === 0 && this.scene.mode !== "bossrush") {
      voice.playAnnouncer("fight");
    }

    if (this.scene.forge) {
      this.spawnQueue = [...this.scene.forge.wave.enemies];
      this.scene.forge.begin();
      return;
    }

    if (this.scene.echo) {
      this.spawnQueue = [...ECHO_WAVES[this.scene.waveIndex].enemies];
      return;
    }

    if (this.scene.operation) {
      const operation = this.scene.operation.definition;
      const wave = operation.waves[this.scene.waveIndex];
      this.spawnQueue = [...wave.enemies];
      this.scene.events.emit("banner", `ĐỢT ${this.scene.waveIndex + 1} / ${operation.waves.length}`, wave.title, operation.color);
      return;
    }

    if (this.scene.expedition) {
      this.spawnQueue = [...this.scene.expedition.sector.enemies];
      return;
    }

    if (this.scene.mode === "rift") {
      const wave = RIFT_WAVES[this.scene.waveIndex];
      this.spawnQueue = [...wave.enemies];
      this.scene.events.emit("banner", `ĐỢT ${this.scene.waveIndex + 1} / ${RIFT_WAVES.length}`, wave.title, RIFT_ACCENT);
      return;
    }

    // 1. Boss Rush Mode
    if (this.scene.mode === "bossrush") {
      if (this.scene.waveIndex === 0) {
        this.spawnQueue = ["aegis_prime"];
        this.scene.events.emit("banner", "TRÙM 1 / 3", "Aegis Prime xuất hiện!", 0x33e6ff);
      } else if (this.scene.waveIndex === 1) {
        this.spawnQueue = ["boss"];
        this.scene.events.emit("banner", "TRÙM 2 / 3", "Abyssal Colossus xuất hiện!", 0xff4d6d);
      } else {
        this.spawnQueue = ["archon_zero"];
        this.scene.events.emit("banner", "TRÙM CUỐI (3 / 3)", "Cổ Thần Archon Zero!", 0xd946ef);
      }
      return;
    }

    // 2. Endless Mode
    if (this.scene.mode === "endless") {
      const w = this.scene.waveIndex;
      // Infinite wave scaling: count = 2 + Math.floor(wave / 2)
      const count = 2 + Math.floor(w / 2);

      // Determine mob unlock tier
      let pool: EnemyType[] = ["crawler", "hunter"];
      if (w >= 3) pool = ["crawler", "hunter", "aegis", "bomber"];
      if (w >= 6) pool = ["crawler", "hunter", "aegis", "bomber", "drone", "sniper"];
      if (w >= 9) pool = ["crawler", "hunter", "aegis", "bomber", "drone", "sniper", "mutant"];

      // Check boss wave every 10 waves
      if ((w + 1) % 10 === 0) {
        const bossType: EnemyType = (w + 1) % 20 === 0 ? "boss" : "aegis_prime";
        this.spawnQueue = ["aegis", bossType, "drone"];
        this.scene.events.emit("banner", `ĐỢT ${w + 1}`, `Đại trùm xuất hiện!`, 0xff3355);
      } else {
        const generated: EnemyType[] = [];
        for (let i = 0; i < count; i += 1) {
          const picked = pool[Math.floor(Math.random() * pool.length)];
          generated.push(picked);
        }
        this.spawnQueue = generated;
        this.scene.events.emit("banner", `ĐỢT ${w + 1}`, `${count} Kẻ địch đang tiến đến`, 0x18e6ff);
      }

      // Modifier every 5 waves
      if ((w + 1) % 5 === 0 && (w + 1) % 10 !== 0) {
        const mod = ENDLESS_MODIFIERS[Math.floor(Math.random() * ENDLESS_MODIFIERS.length)];
        this.scene.activeModifier = mod.id;
        this.scene.events.emit("banner", "ĐIỀU KIỆN ĐẶC BIỆT", mod.label, 0xffa500);
      } else if ((w + 1) % 10 === 0) {
        this.scene.activeModifier = "none";
      }
      return;
    }

    // 3. Daily Challenge Mode
    if (this.scene.mode === "daily") {
      const seed = getDailySeed() + this.scene.stageIndex * 100 + this.scene.waveIndex;
      const rng = mulberry32(seed);
      const pool: EnemyType[] = ["crawler", "hunter", "aegis", "bomber", "drone", "sniper", "mutant"];
      const count = 3 + this.scene.stageIndex + Math.floor(rng() * 2);
      const isBoss = this.scene.waveIndex === 2;

      if (isBoss) {
        const bossType: EnemyType = this.scene.stageIndex === 1 ? "aegis_prime" : "boss";
        this.spawnQueue = ["aegis", bossType];
      } else {
        const generated: EnemyType[] = [];
        for (let i = 0; i < count; i += 1) {
          generated.push(pool[Math.floor(rng() * pool.length)]);
        }
        this.spawnQueue = generated;
      }
      return;
    }

    // 4. Standard Solo & Co-op Stages
    const champion = this.scene.campaignBossProfile;
    if (champion) {
      this.spawnQueue = [champion.enemy.type];
      this.scene.events.emit("banner", "TRÙM CHIẾN DỊCH", champion.enemy.name, champion.palette.main);
      return;
    }
    const baseWave = [...this.scene.stage.waves[this.scene.waveIndex]];
    const diff = getDifficultyModifiers();

    if (diff.waveCountDelta > 0 && baseWave.length > 0) {
      const nonBoss = baseWave.filter((e) => e !== "boss" && e !== "aegis_prime");
      if (nonBoss.length > 0) {
        baseWave.push(nonBoss[Math.floor(Math.random() * nonBoss.length)]);
      }
    } else if (diff.waveCountDelta < 0 && baseWave.length > 2) {
      baseWave.pop();
    }

    this.spawnQueue = baseWave;
  }

  spawnEnemy(type: EnemyType, side?: "left" | "right"): Enemy {
    const s = side ? (side === "left" ? -1 : 1) : (this.spawnSide *= -1);
    const x = s > 0 ? this.scene.arenaMax - 70 : this.scene.arenaMin + 70;
    const profile = this.scene.campaignBossProfile ?? this.scene.forge?.boss;
    const champion = profile?.enemy.type === type ? profile : undefined;
    const echoWave = this.scene.echo ? ECHO_WAVES[this.scene.waveIndex] : undefined;
    const echoBoss = echoWave && type === ECHO_BOSS.enemy.type;
    const isBoss = !!champion || type === "boss" || type === "aegis_prime" || type === "archon_zero";
    const operation = this.scene.operation?.definition;
    const expedition = this.scene.expedition?.sector;
    const stageScale = echoWave?.scale ?? this.scene.forge?.wave.scale ?? (expedition ? expedition.hpScale : operation
      ? operation.waves[this.scene.waveIndex].hpScale
      : this.scene.mode === "rift"
      ? RIFT_WAVES[this.scene.waveIndex].hpScale
      : isBoss ? 1 : 1 + this.scene.stageIndex * 0.3);
    const coopScale = this.scene.mode === "coop" ? 1.35 : 1;
    const encounter = type === "boss" ? expedition?.id === "crown" ? EXPEDITION_BOSS : operation && OPERATION_BOSSES[operation.id] : undefined;
    const startX = encounter || champion || echoBoss ? this.customBossSpawnX() : x;
    const e = echoBoss
      ? new EchoWarden(this.scene, startX, stageScale)
      : champion
      ? new CampaignBoss(this.scene, champion, startX, stageScale * coopScale)
      : encounter
      ? new OperationBoss(this.scene, encounter, startX, stageScale, this.scene.operation?.difficulty ?? "normal")
      : new Enemy(this.scene, type, x, stageScale * coopScale);
    e.facing = s > 0 ? -1 : 1;
    this.scene.enemies.push(e);
    if (!encounter && !echoBoss && !this.scene.campaignBossTrial) unlockEntry("codex", type);

    const canBeElite = !isBoss && (this.scene.stageIndex >= 1
      || (this.scene.mode === "endless" && this.scene.waveIndex >= 3)
      || (this.scene.mode === "rift" && this.scene.waveIndex === 3));
    if (canBeElite && Math.random() < 0.22) {
      e.makeElite();
      this.scene.fx.label(e.x, e.y - e.bodyH - 30, `ELITE`, "#ffbb00");
    }

    if (isBoss) {
      this.scene.boss = e;
      this.scene.bossStartTime = Date.now();
      const palette = echoBoss ? ECHO_BOSS.palette : champion?.palette ?? encounter?.palette;
      if (palette) {
        e.facing = (this.scene.heroes[0]?.x ?? 0) < e.x ? -1 : 1;
        this.scene.fx.pillar(e.x, palette.main, 1.65, 1.05, 550);
        this.scene.fx.rimGlow(palette.main, 680, 0.19);
      } else {
        e.x = this.scene.arenaMax - 260;
      }
      this.scene.fx.shake(type === "archon_zero" ? 0.03 : 0.02, 700);
      this.scene.events.emit("boss", e);
      if (echoBoss) sfx.campaignBoss(ECHO_BOSS.note, "shift");
      else if (champion) sfx.campaignBoss(champion.note, "shift");
      else if (encounter) sfx.operationBoss(encounter.id, "shift");
      else sfx.warn();
      voice.playAnnouncer("boss");
      if (echoBoss) {
        this.scene.events.emit("banner", "CỔNG GA KHÓA", ECHO_BOSS.enemy.name.toUpperCase(), ECHO_BOSS.palette.main);
      } else if (!champion && type === "archon_zero" && this.scene.mode !== "rift") {
        this.scene.events.emit("banner", "CẢNH BÁO TỐI CAO", "CỔ THẦN ARCHON ZERO ĐÃ THỨC TỈNH!", 0xd946ef);
      }
    }
    const glow = echoBoss ? ECHO_BOSS.palette.main : champion?.palette.main ?? encounter?.palette.main ?? operation?.color ?? expedition?.color ?? (type === "archon_zero" ? 0xd946ef : 0xff3355);
    this.scene.fx.glow(e.x, e.cy, glow, 3, 400);
    if ((operation || expedition) && !encounter) {
      this.scene.fx.ring(e.x, e.y - 4, glow, 105, 440, e.flying ? 0.55 : 0.25);
      this.scene.fx.sparks(e.x, e.cy, glow, e.facing, 8, 450);
    }
    return e;
  }

  private customBossSpawnX() {
    const { arenaMin, arenaMax, heroes } = this.scene;
    return (heroes[0]?.x ?? arenaMin) < (arenaMin + arenaMax) / 2 ? arenaMax - 355 : arenaMin + 260;
  }
}
