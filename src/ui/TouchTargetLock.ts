import Phaser from "phaser";
import { DEPTH } from "../config/constants";
import type { Actor } from "../entities/Actor";
import type { Enemy } from "../entities/Enemy";
import type { GameScene } from "../scenes/GameScene";
import { isInsideLane, type CameraLane } from "../systems/BossCameraMotion";
import { isAimBoss } from "../systems/skillAutoAim";
import { SafeLaneGuide } from "./SafeLaneGuide";

const TAP_SLOP = 12;
const TAP_PADDING = 8;
const BOSS_COLOR = 0xffcf76;
const ARROW_LABELS = {
  boss: "Lia camera về boss đang khóa",
  hero: "Đưa camera về hero",
};

type ArrowDestination = keyof typeof ARROW_LABELS;
type CameraPeek = { boss: Enemy; lane?: CameraLane };
type ArrowAction = CameraPeek & { destination: ArrowDestination | "safe" };
type Tap = { pointerId: number; x: number; y: number };
type BattleCamera = Phaser.Cameras.Scene2D.Camera & { matrix: Phaser.GameObjects.Components.TransformMatrix };

const sameLane = (a?: CameraLane, b?: CameraLane) => a?.left === b?.left && a?.right === b?.right;

export class TouchTargetLock {
  private readonly marker: Phaser.GameObjects.Graphics;
  private readonly safeGuide: SafeLaneGuide;
  private readonly canvas: HTMLCanvasElement;
  private readonly camera: BattleCamera;
  private readonly point = new Phaser.Math.Vector2();
  private readonly arrow = document.createElement("button");
  private readonly safeArrow = document.createElement("button");
  private arrowDestination: ArrowDestination = "boss";
  private selected?: Enemy;
  private peeking?: CameraPeek;
  private tap?: Tap & { stage: number; wave: number };
  private arrowTap?: Tap & ArrowAction;

  constructor(private readonly scene: GameScene, private readonly isCinematic: () => boolean) {
    this.marker = scene.add.graphics().setDepth(DEPTH.fx + 9).setVisible(false);
    this.canvas = scene.game.canvas;
    this.camera = scene.cameras.main as BattleCamera;
    this.arrow.className = "touch-camera-arrow touch-boss-arrow";
    this.arrow.type = "button";
    this.arrow.textContent = "BOSS";
    this.arrow.hidden = true;
    this.arrow.setAttribute("aria-label", ARROW_LABELS.boss);
    this.safeArrow.className = "touch-safe-arrow";
    this.safeArrow.type = "button";
    this.safeArrow.textContent = "VÙNG AN TOÀN";
    this.safeArrow.hidden = true;
    this.safeArrow.setAttribute("aria-label", "Lia camera tới vùng an toàn");
    this.safeArrow.addEventListener("keydown", this.isolateArrowKey);
    this.safeArrow.addEventListener("keyup", this.isolateArrowKey);
    for (const button of [this.arrow, this.safeArrow]) {
      button.addEventListener("pointerdown", this.beginArrowTap);
      button.addEventListener("pointermove", this.moveArrowTap);
      button.addEventListener("pointerup", this.endArrowTap);
      button.addEventListener("pointercancel", this.cancelArrowTap);
      button.addEventListener("lostpointercapture", this.cancelArrowTap);
      button.addEventListener("click", this.activateArrow);
    }
    document.querySelector(".touch-controls")?.append(this.arrow, this.safeArrow);
    this.safeGuide = new SafeLaneGuide(scene);
    this.camera.on(Phaser.Cameras.Scene2D.Events.PRE_RENDER, this.drawArrow);
    this.canvas.addEventListener("pointerdown", this.begin);
    this.canvas.addEventListener("pointermove", this.move);
    this.canvas.addEventListener("pointerup", this.end);
    this.canvas.addEventListener("pointercancel", this.cancel);
    this.canvas.addEventListener("lostpointercapture", this.cancel);
    this.canvas.addEventListener("pointerleave", this.cancel);
    window.addEventListener("blur", this.suspend);
    window.addEventListener("orientationchange", this.suspend);
    document.addEventListener("visibilitychange", this.suspend);
    scene.events.on(Phaser.Scenes.Events.PAUSE, this.suspend);
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.draw);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.destroy);
  }

  get target() {
    if (this.selected && (this.selected.dead || !this.scene.enemies.includes(this.selected))) this.selected = undefined;
    return this.selected;
  }

  get trackedBoss() {
    const target = this.target;
    return target && this.canSelect && isAimBoss(this.scene, target) ? target : undefined;
  }

  get peekBoss() {
    const peek = this.activePeek;
    return peek?.lane ? undefined : peek?.boss;
  }

  get peekSafeLane() { return this.activePeek?.lane; }
  get isPeeking() { return !!this.activePeek; }

  showPerfectDodge(energy: number) { this.safeGuide.showPerfectDodge(energy); }
  showLaneCounterBreak(interrupted: boolean) { this.safeGuide.showLaneCounterBreak(interrupted); }
  showWeakPointHit() { this.safeGuide.showWeakPointHit(); }

  private get activePeek() {
    const peek = this.peeking;
    if (peek && (this.trackedBoss !== peek.boss || this.isCinematic()
      || (peek.lane && !sameLane(peek.lane, this.safeLane(peek.boss))))) this.endPeek();
    return this.peeking;
  }

  endPeek() {
    this.peeking = undefined;
    this.arrowTap = undefined;
    if (this.arrowDestination === "hero") this.arrow.hidden = true;
  }

  private get canSelect() {
    const player = this.scene.heroes[0];
    return this.scene.sys.isActive() && this.scene.phase === "fight"
      && !!player && !player.dead && !player.locked && document.body.dataset.overlay !== "open";
  }

  private withinTap(event: PointerEvent, tap: Tap) {
    return Math.hypot(event.clientX - tap.x, event.clientY - tap.y) <= TAP_SLOP;
  }

  private safeLane(boss: Enemy) {
    return boss.state === "windup" ? boss.cameraDanger?.safe : undefined;
  }

  private arrowAction(button: EventTarget | null): ArrowAction | undefined {
    const boss = this.trackedBoss;
    if (!boss || this.isCinematic()) return undefined;
    if (button === this.safeArrow) {
      const lane = this.safeLane(boss);
      return !this.safeArrow.hidden && lane ? { boss, destination: "safe", lane } : undefined;
    }
    if (this.arrow.hidden || (this.arrowDestination === "hero" && !this.activePeek)) return undefined;
    return { boss, destination: this.arrowDestination };
  }

  private useArrow(action: ArrowAction) {
    if (action.destination === "hero") this.endPeek();
    else this.peeking = { boss: action.boss, lane: action.lane };
  }

  private beginArrowTap = (event: PointerEvent) => {
    if (this.arrowTap || event.button !== 0) return;
    const button = event.currentTarget as HTMLButtonElement;
    const action = this.arrowAction(button);
    if (!action) return;
    event.preventDefault();
    this.arrowTap = { ...action, pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    try {
      button.setPointerCapture(event.pointerId);
    } catch {
      // A simulated or already cancelled pointer cannot be captured.
    }
  };

  private moveArrowTap = (event: PointerEvent) => {
    const tap = this.arrowTap;
    if (tap?.pointerId === event.pointerId && !this.withinTap(event, tap)) this.arrowTap = undefined;
  };

  private cancelArrowTap = (event: PointerEvent) => {
    if (this.arrowTap?.pointerId === event.pointerId) this.arrowTap = undefined;
  };

  private endArrowTap = (event: PointerEvent) => {
    const tap = this.arrowTap;
    if (tap?.pointerId !== event.pointerId) return;
    this.arrowTap = undefined;
    const action = this.arrowAction(event.currentTarget);
    if (action && action.boss === tap.boss && action.destination === tap.destination
      && sameLane(action.lane, tap.lane) && this.withinTap(event, tap)) {
      this.useArrow(action);
    }
  };

  private activateArrow = (event: MouseEvent) => {
    // Pointer activation is already handled above, including non-primary touches.
    if (event.detail !== 0) return;
    const action = this.arrowAction(event.currentTarget);
    if (action) this.useArrow(action);
  };

  private isolateArrowKey = (event: KeyboardEvent) => {
    if (event.code === "Space" || event.code === "Enter") event.stopPropagation();
  };

  private begin = (event: PointerEvent) => {
    if (this.tap || event.pointerType !== "touch" || !this.canSelect) return;
    this.tap = {
      pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      stage: this.scene.stageIndex, wave: this.scene.waveIndex,
    };
  };

  private move = (event: PointerEvent) => {
    if (this.tap?.pointerId === event.pointerId && !this.withinTap(event, this.tap)) this.tap = undefined;
  };

  private cancel = (event: PointerEvent) => {
    if (this.tap?.pointerId === event.pointerId) this.tap = undefined;
  };

  private end = (event: PointerEvent) => {
    const tap = this.tap;
    if (tap?.pointerId !== event.pointerId) return;
    this.tap = undefined;
    if (!this.canSelect || !this.withinTap(event, tap) || tap.stage !== this.scene.stageIndex || tap.wave !== this.scene.waveIndex) return;
    const target = this.pick(event.clientX, event.clientY);
    if (!target) return;
    this.selected = this.target === target ? undefined : target;
    this.endPeek();
  };

  private pick(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return;
    const camera = this.camera;
    const scaleX = this.scene.scale.gameSize.width / rect.width;
    const scaleY = this.scene.scale.gameSize.height / rect.height;
    // The render transform maps world coordinates minus camera scroll into the canvas.
    camera.matrix.applyInverse((clientX - rect.left) * scaleX, (clientY - rect.top) * scaleY, this.point);
    const x = this.point.x + camera.scrollX;
    const y = this.point.y + camera.scrollY;
    const padX = TAP_PADDING * scaleX / camera.zoomX;
    const padY = TAP_PADDING * scaleY / camera.zoomY;
    let picked: Enemy | undefined;
    let pickedExact = false;
    let nearest = Infinity;
    for (const enemy of this.scene.enemies) {
      if (enemy.dead) continue;
      const bounds = enemy.bounds();
      if (x < bounds.left - padX || x > bounds.right + padX || y < bounds.top - padY || y > bounds.bottom + padY) continue;
      const exact = bounds.contains(x, y);
      const distance = Math.hypot(x - enemy.cx, y - enemy.cy);
      if ((!pickedExact && exact) || (exact === pickedExact && distance < nearest)) {
        picked = enemy;
        pickedExact = exact;
        nearest = distance;
      }
    }
    return picked;
  }

  private draw = () => {
    const target = this.target;
    const canSelect = this.canSelect;
    const opening = canSelect && !this.isCinematic() ? this.scene.combatSys.laneCounterFor(this.scene.heroes[0]) : undefined;
    const spot = canSelect ? this.scene.combatSys.weakPoints.forHero(this.scene.heroes[0]) : undefined;
    this.safeGuide.updateCounter(opening?.remaining ?? 0);
    this.safeGuide.updateWeakPoint(spot?.remaining ?? 0, spot?.steps, spot?.reserved);
    this.marker.setVisible(!!target && canSelect);
    const boss = target && this.marker.visible && isAimBoss(this.scene, target) ? target : undefined;
    if (boss && !this.isCinematic()) this.safeGuide.update(this.scene.heroes[0], boss);
    else this.safeGuide.hide();
    if (!target || !this.marker.visible) return;
    this.marker.clear();
    const color = target === opening?.boss ? 0xffaf65 : boss ? BOSS_COLOR : 0x8efde9;
    const rx = target.bodyW / 2 + 13;
    const ry = target.bodyH / 2 + 10;
    const x = target.cx;
    const y = target.cy;
    const arm = 17;
    this.marker.lineStyle(2, color, 0.55).strokeEllipse(x, y, rx * 2, ry * 2);
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const cx = x + sx * rx;
        const cy = y + sy * ry;
        for (const [width, stroke] of [[7, 0x071522], [3.5, color]]) {
          this.marker.lineStyle(width, stroke, 0.96).beginPath()
            .moveTo(cx - sx * arm, cy).lineTo(cx, cy).lineTo(cx, cy - sy * arm).strokePath();
        }
      }
    }
    const top = y - ry - 13;
    this.marker.fillStyle(0x071522, 0.95).fillTriangle(x - 12, top - 7, x + 12, top - 7, x, top + 8);
    this.marker.fillStyle(color, 1).fillTriangle(x - 8, top - 5, x + 8, top - 5, x, top + 5);
  };

  private drawArrow = () => {
    const boss = this.trackedBoss;
    if (!boss || this.isCinematic()) {
      this.endPeek();
      this.arrow.hidden = true;
      this.safeArrow.hidden = true;
      return;
    }

    this.drawSafeArrow(boss);
    if (this.activePeek && this.showArrowFor(this.scene.heroes[0], "hero")) return;
    if (!this.showArrowFor(boss, "boss")) this.arrow.hidden = true;
  };

  private drawSafeArrow(boss: Enemy) {
    const safe = this.safeLane(boss);
    const heroX = this.scene.heroes[0].cx;
    if (!safe || isInsideLane(heroX, safe)) {
      if (this.arrowTap?.destination === "safe") this.arrowTap = undefined;
      this.safeArrow.hidden = true;
      return;
    }
    // Keep the pressed button under its pointer if automatic framing reveals the lane mid-tap.
    const tap = this.arrowTap;
    if (tap?.destination === "safe") {
      if (tap.boss === boss && sameLane(tap.lane, safe)) return;
      this.arrowTap = undefined;
    }

    const camera = this.camera;
    // Safety is decided by X. Project the whole lane across the floor where the hero moves.
    const center = (safe.left + safe.right) / 2 - camera.scrollX;
    const ground = this.scene.groundY - 12 - camera.scrollY;
    const { x } = camera.matrix.transformPoint(center, ground, this.point);
    const margin = this.safeArrow.hidden ? 8 : 0;
    const halfWidth = Math.abs(camera.matrix.a) * (safe.right - safe.left) / 2 + margin;
    const edge = x + halfWidth < camera.x ? "left" : x - halfWidth > camera.x + camera.width ? "right" : undefined;
    // In a manual boss peek, the edge can point away from the hero's route to safety.
    const direction = heroX < safe.left ? "right" : "left";
    if (edge === direction && this.safeArrow.dataset.edge !== edge) this.safeArrow.dataset.edge = edge;
    this.safeArrow.hidden = edge !== direction;
  }

  private showArrowFor(actor: Actor, destination: ArrowDestination) {
    const camera = this.camera;
    const { x: left, y: top, width, height, matrix } = camera;
    const { x, y } = matrix.transformPoint(actor.cx - camera.scrollX, actor.cy - camera.scrollY, this.point);
    // Draw only once the projected body has left the view. A small entry margin filters shake at the edge.
    const pad = !this.arrow.hidden && this.arrowDestination === destination ? 0 : 8;
    const rx = (Math.abs(matrix.a) * actor.bodyW + Math.abs(matrix.c) * actor.bodyH) / 2 + pad;
    const ry = (Math.abs(matrix.b) * actor.bodyW + Math.abs(matrix.d) * actor.bodyH) / 2 + pad;
    const outsideX = x + rx < left || x - rx > left + width;
    const outsideY = y + ry < top || y - ry > top + height;
    if (!outsideX && !outsideY) return false;

    if (this.arrowDestination !== destination) {
      if (this.arrowTap?.destination !== "safe") this.arrowTap = undefined;
      this.arrowDestination = destination;
      this.arrow.className = `touch-camera-arrow touch-${destination}-arrow`;
      this.arrow.textContent = destination.toUpperCase();
      this.arrow.setAttribute("aria-label", ARROW_LABELS[destination]);
    }
    this.arrow.hidden = false;

    const u = Phaser.Math.Clamp((x - left) / width, 0, 1);
    const v = Phaser.Math.Clamp((y - top) / height, 0, 1);
    const { width: cssWidth, height: cssHeight } = this.scene.scale.canvasBounds;
    const dx = ((x - left) / width - u) * cssWidth;
    const dy = ((y - top) / height - v) * cssHeight;
    this.arrow.dataset.edge = outsideX ? (x < left ? "left" : "right") : "vertical";
    this.arrow.style.setProperty("--lock-x", `${(u * 100).toFixed(2)}%`);
    this.arrow.style.setProperty("--lock-y", `${(v * 100).toFixed(2)}%`);
    this.arrow.style.setProperty("--lock-angle", `${Math.atan2(dy, dx).toFixed(3)}rad`);
    return true;
  }

  private suspend = () => {
    this.tap = undefined;
    this.endPeek();
    this.marker.setVisible(false);
    this.safeGuide.hide();
    this.safeGuide.hidePerfectDodge();
    this.safeGuide.updateCounter(0);
    this.safeGuide.updateWeakPoint(0);
    this.arrow.hidden = true;
    this.safeArrow.hidden = true;
  };

  private destroy = () => {
    this.tap = this.selected = undefined;
    this.endPeek();
    this.canvas.removeEventListener("pointerdown", this.begin);
    this.canvas.removeEventListener("pointermove", this.move);
    this.canvas.removeEventListener("pointerup", this.end);
    this.canvas.removeEventListener("pointercancel", this.cancel);
    this.canvas.removeEventListener("lostpointercapture", this.cancel);
    this.canvas.removeEventListener("pointerleave", this.cancel);
    window.removeEventListener("blur", this.suspend);
    window.removeEventListener("orientationchange", this.suspend);
    document.removeEventListener("visibilitychange", this.suspend);
    this.scene.events.off(Phaser.Scenes.Events.PAUSE, this.suspend);
    this.scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.draw);
    this.camera.off(Phaser.Cameras.Scene2D.Events.PRE_RENDER, this.drawArrow);
    this.arrow.remove();
    this.safeArrow.remove();
    this.safeGuide.destroy();
    this.marker.destroy();
  };
}
