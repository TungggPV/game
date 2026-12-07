import Phaser from "phaser";
import { DEPTH } from "../config/constants";
import type { Enemy } from "../entities/Enemy";
import type { GameScene } from "../scenes/GameScene";
import { isAimBoss } from "../systems/skillAutoAim";

const TAP_SLOP = 12;
const TAP_PADDING = 8;

type Tap = { pointerId: number; x: number; y: number; stage: number; wave: number };

export class TouchTargetLock {
  private readonly marker: Phaser.GameObjects.Graphics;
  private readonly canvas: HTMLCanvasElement;
  private readonly world = new Phaser.Math.Vector2();
  private selected?: Enemy;
  private tap?: Tap;

  constructor(private readonly scene: GameScene) {
    this.marker = scene.add.graphics().setDepth(DEPTH.fx + 9).setVisible(false);
    this.canvas = scene.game.canvas;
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

  private get canSelect() {
    const player = this.scene.heroes[0];
    return this.scene.sys.isActive() && this.scene.phase === "fight"
      && !!player && !player.dead && !player.locked && document.body.dataset.overlay !== "open";
  }

  private withinTap(event: PointerEvent, tap: Tap) {
    return Math.hypot(event.clientX - tap.x, event.clientY - tap.y) <= TAP_SLOP;
  }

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
    if (target) this.selected = this.target === target ? undefined : target;
  };

  private pick(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return;
    const camera = this.scene.cameras.main as Phaser.Cameras.Scene2D.Camera & {
      matrix: Phaser.GameObjects.Components.TransformMatrix;
    };
    const scaleX = this.scene.scale.gameSize.width / rect.width;
    const scaleY = this.scene.scale.gameSize.height / rect.height;
    // The render transform maps world coordinates minus camera scroll into the canvas.
    camera.matrix.applyInverse((clientX - rect.left) * scaleX, (clientY - rect.top) * scaleY, this.world);
    const x = this.world.x + camera.scrollX;
    const y = this.world.y + camera.scrollY;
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
    this.marker.setVisible(!!target && this.canSelect);
    if (!target || !this.marker.visible) return;
    this.marker.clear();
    const color = isAimBoss(this.scene, target) ? 0xffcf76 : 0x8efde9;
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

  private suspend = () => {
    this.tap = undefined;
    this.marker.setVisible(false);
  };

  private destroy = () => {
    this.tap = this.selected = undefined;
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
    this.marker.destroy();
  };
}
