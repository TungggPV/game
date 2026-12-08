import type Phaser from "phaser";
import { DEPTH, FONT, hex } from "../config/constants";
import { CampaignBoss } from "../entities/CampaignBoss";
import type { Enemy } from "../entities/Enemy";
import type { Hero } from "../entities/Hero";
import type { GameScene } from "../scenes/GameScene";
import { isMobileUi } from "./controls";
import { sfx } from "./sfx";

export type FlowKey = "J" | "K" | "L";
export type FlowAction = { key: FlowKey; serial: number; aerialFollowup: boolean };

const KEYS: readonly FlowKey[] = ["J", "K", "L"];
const COLORS: Record<FlowKey, number> = { J: 0x83dfff, K: 0xffc779, L: 0xbd91ff };
const TOUCH_LABELS: Record<FlowKey, string> = { J: "ĐÁNH", K: "1", L: "2" };
const PROCS = {
  armor: { label: "PHÁ MẠCH", color: 0xffcb85 },
  recharge: { label: "HỒI MẠCH", color: 0x8af4c1 },
  blast: { label: "DỘI XUNG", color: 0xc19aff },
} as const;

type Mark = {
  seen: number[];
  key?: FlowKey;
  time: number;
  exposed: number;
  label: Phaser.GameObjects.Text;
};
type Pilot = { focus: number; recharge: number; report: string; reportTime: number };
type PendingBossPair = { boss: CampaignBoss; phase: number; previous: FlowKey; current: FlowKey; perfect: boolean; time: number };
const MARK_TIME = 4.6;
const BOSS_LINK_TIME = 0.88;

export class CombatFlow {
  breaks = 0;
  private serial = 0;
  private readonly marks = new Map<Enemy, Mark>();
  private readonly pilots = new Map<Hero, Pilot>();
  private readonly bossPairs = new Map<Hero, PendingBossPair>();
  private readonly graphics: Phaser.GameObjects.Graphics;

  constructor(private readonly scene: GameScene) {
    this.graphics = scene.add.graphics().setDepth(DEPTH.text - 1);
  }

  get enabled() { return this.scene.mode !== "pk"; }
  get lastActionSerial() { return this.serial; }

  action(key: FlowKey, aerialFollowup = false): FlowAction | undefined {
    return this.enabled ? { key, serial: ++this.serial, aerialFollowup } : undefined;
  }

  exposed(target: Enemy) { return (this.marks.get(target)?.exposed ?? 0) > 0; }

  private keyLabel(key: FlowKey) { return isMobileUi() ? TOUCH_LABELS[key] : key; }

  onDefense(hero: Hero) {
    if (!this.enabled) return;
    const pilot = this.pilot(hero);
    pilot.focus = 2.8;
    pilot.reportTime = 0;
  }

  labelFor(hero: Hero) {
    const state = this.pilots.get(hero);
    if (state && state.reportTime > 0) return state.report;
    if (state && state.focus > 0) return "ĐOẠT NHỊP  ·  Bẻ Mạch kế tiếp được cường hóa";
    return "";
  }

  commitBossFinisher(hero: Hero, boss: CampaignBoss) {
    if (this.bossPairs.get(hero)?.boss === boss) this.bossPairs.delete(hero);
  }

  reportBossFinisher(hero: Hero, report: string) {
    const pilot = this.pilot(hero);
    pilot.report = report;
    pilot.reportTime = 2.8;
    this.breaks += 1;
  }

  private pilot(hero: Hero) {
    let state = this.pilots.get(hero);
    if (!state) {
      state = { focus: 0, recharge: 0, report: "", reportTime: 0 };
      this.pilots.set(hero, state);
    }
    return state;
  }

  onHit(hero: Hero, enemy: Enemy, action: FlowAction) {
    if (!this.enabled || hero.dead || this.scene.phase === "over") return;
    let mark = this.marks.get(enemy);
    if (!mark) {
      const label = this.scene.add.text(0, 0, "", {
        fontFamily: FONT, fontStyle: "900", fontSize: "13px",
        color: "#ffffff", stroke: "#07101b", strokeThickness: 2,
      }).setOrigin(0.5).setDepth(DEPTH.text).setVisible(false);
      mark = { seen: [0, 0, 0, 0, 0, 0], time: 0, exposed: 0, label };
      this.marks.set(enemy, mark);
    }
    const index = hero.index * 3 + KEYS.indexOf(action.key);
    if (mark.seen[index] >= action.serial) return;
    mark.seen[index] = action.serial;
    const previous = mark.time > 0 ? mark.key : undefined;
    if (previous === action.key) return;
    mark.key = action.key;
    mark.time = MARK_TIME;
    mark.label.setText(this.keyLabel(action.key)).setColor(hex(COLORS[action.key]));
    if (!previous) return;

    const pair = previous !== "L" && action.key !== "L" ? "armor"
      : previous !== "K" && action.key !== "K" ? "recharge" : "blast";
    const proc = PROCS[pair];
    const pilot = this.pilot(hero);
    const perfect = pilot.focus > 0;
    pilot.focus = 0;
    const boss = enemy instanceof CampaignBoss ? enemy : undefined;
    const linking = boss && action.aerialFollowup && (this.scene.mode === "solo" || this.scene.mode === "coop");
    let deferred = false;
    if (linking) {
      const pending = this.bossPairs.get(hero);
      if (pending?.boss === boss && pending.phase === boss.phase) pending.time = BOSS_LINK_TIME;
      if (boss.canFlow(previous, action.key)) {
        this.bossPairs.set(hero, { boss, phase: boss.phase, previous, current: action.key, perfect, time: BOSS_LINK_TIME });
        deferred = true;
      }
    }
    const bossCounter = deferred ? undefined : boss?.onFlow(previous, action.key, perfect, hero);
    const heldArmor = boss && pair === "armor" && !boss.isBroken();
    const label = deferred ? "NỐI U ĐỂ BẺ MẠCH" : bossCounter ?? (heldArmor ? "GIÁP BOSS CHƯA VỠ" : proc.label);
    pilot.report = `${this.keyLabel(previous)} → ${this.keyLabel(action.key)}   ·   ${perfect ? "ĐOẠT NHỊP  ·  " : ""}${label}`;
    pilot.reportTime = 2.3;
    this.breaks += 1;
    this.scene.resonance.onPair(hero, pair);
    this.scene.circuit.onPair(action.serial);
    this.scene.combatSys.addStyle(perfect ? 105 : 65, "flow-" + pair);
    const fx = this.scene.fx;
    const x = enemy.cx;
    const y = enemy.cy;
    if (pair === "armor") {
      if (!enemy.dead && !boss) {
        mark.exposed = perfect ? 2.6 : 1.75;
        this.scene.combatSys.damagePosture(enemy, perfect ? 96 : 56);
      }
      fx.shards(x, y, { main: proc.color, light: 0xfff2cb, dark: 0x633218 }, 9, 440);
    } else if (pair === "recharge") {
      if (perfect || pilot.recharge <= 0) {
        pilot.recharge = 0.65;
        hero.gainEnergy(perfect ? 15 : 8);
        hero.cooldowns.dash = perfect ? 0 : Math.max(0, hero.cooldowns.dash - 0.35);
        fx.lightning(x, y, hero.cx, hero.cy, proc.color, 1.15, 1, 205);
      }
    } else {
      this.scene.areaHit(hero, x, y, perfect ? 171 : 130, {
        damage: perfect ? 30 : 18, dir: hero.facing, knock: 145, color: proc.color,
      });
    }
    fx.shockRing(x, y, perfect ? 155 : 111, proc.color, 290);
    if (!deferred && !bossCounter && !heldArmor) {
      fx.label(x, enemy.y - enemy.bodyH - 72, label, hex(proc.color));
      sfx.flowPair(pair, perfect);
    }
  }

  update(dt: number) {
    if (!this.enabled) return;
    for (const pilot of this.pilots.values()) {
      pilot.focus = Math.max(0, pilot.focus - dt);
      pilot.recharge = Math.max(0, pilot.recharge - dt);
      pilot.reportTime = Math.max(0, pilot.reportTime - dt);
    }
    for (const [hero, pair] of this.bossPairs) {
      if (hero.dead || pair.boss.dead || pair.boss.phase !== pair.phase || this.scene.phase !== "fight") {
        this.bossPairs.delete(hero);
      } else if (!hero.holdsBossFinisher(pair.boss) && (pair.time -= dt) <= 0) {
        this.bossPairs.delete(hero);
        const report = pair.boss.onFlow(pair.previous, pair.current, pair.perfect, hero);
        if (report) {
          const pilot = this.pilot(hero);
          pilot.report = report;
          pilot.reportTime = 2.3;
        }
      }
    }
    for (const [enemy, mark] of this.marks) {
      if (enemy.dead) {
        mark.label.destroy();
        this.marks.delete(enemy);
      } else {
        mark.time = Math.max(0, mark.time - dt);
        mark.exposed = Math.max(0, mark.exposed - dt);
      }
    }
  }

  draw() {
    const g = this.graphics.clear();
    if (this.scene.phase === "over") return;
    for (const [enemy, mark] of this.marks) {
      const active = mark.time > 0 && mark.key !== undefined && !enemy.dead;
      mark.label.setVisible(active);
      if (!active || !mark.key) continue;
      const x = enemy.x;
      const y = enemy.y - enemy.bodyH - 27;
      const color = COLORS[mark.key];
      const width = Math.max(30, mark.label.width + 12);
      mark.label.setPosition(x, y - 1);
      g.fillStyle(0x081320, 0.95).fillRoundedRect(x - width / 2, y - 11, width, 22, 5);
      g.lineStyle(mark.exposed > 0 ? 2 : 1, mark.exposed > 0 ? PROCS.armor.color : color, 0.83)
        .strokeRoundedRect(x - width / 2, y - 11, width, 22, 5);
      g.fillStyle(color, 0.9).fillRect(x - width / 2 + 3, y + 12, (width - 6) * mark.time / MARK_TIME, 2);
    }
  }

  clear() {
    this.graphics.clear();
    for (const mark of this.marks.values()) mark.label.destroy();
    this.marks.clear();
    this.pilots.clear();
    this.bossPairs.clear();
  }

  destroy() {
    this.clear();
    this.graphics.destroy();
  }
}
