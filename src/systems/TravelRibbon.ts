import type Phaser from "phaser";
import type { LocomotionStyle } from "./heroLocomotion";

const SPACING = 13;
const LIFETIME = 0.18;
const CAPACITY = 15;
type Sample = { x: number; y: number; time: number; strength: number };

/** A distance-sampled trail that fades in place when the hero stops. */
export class TravelRibbon {
  private readonly points: Sample[] = Array.from({ length: CAPACITY }, () => ({ x: 0, y: 0, time: 0, strength: 0 }));
  private time = 0;
  private head = 0;
  private count = 0;

  private push(x: number, y: number, time: number, strength: number) {
    const p = this.points[this.head];
    p.x = x;
    p.y = y;
    p.time = time;
    p.strength = strength;
    this.head = (this.head + 1) % CAPACITY;
    this.count = Math.min(CAPACITY, this.count + 1);
  }

  update(x: number, y: number, strength: number, dt: number) {
    this.time += dt;
    while (this.count > 0) {
      const first = this.points[(this.head - this.count + CAPACITY) % CAPACITY];
      if (this.time - first.time <= LIFETIME) break;
      this.count--;
    }
    if (strength <= 0) return;
    const last = this.points[(this.head - 1 + CAPACITY) % CAPACITY];
    const distance = Math.hypot(x - last.x, y - last.y);
    if (!this.count || this.time - last.time > 0.10 || distance > 150) {
      this.clear();
      this.push(x, y, this.time, strength);
      return;
    }
    const fromX = last.x;
    const fromY = last.y;
    const fromTime = last.time;
    for (let step = SPACING; step <= distance; step += SPACING) {
      const amount = step / distance;
      this.push(fromX + (x - fromX) * amount, fromY + (y - fromY) * amount, fromTime + (this.time - fromTime) * amount, strength);
    }
  }

  draw(g: Phaser.GameObjects.Graphics, x: number, y: number, strength: number, main: number, light: number, style?: LocomotionStyle) {
    for (let i = 1; i <= this.count; i++) {
      const head = i === this.count;
      if (head && strength <= 0) break;
      const from = this.points[(this.head - this.count + i - 1 + CAPACITY) % CAPACITY];
      const to = head ? undefined : this.points[(this.head - this.count + i + CAPACITY) % CAPACITY];
      const life = 1 - (this.time - from.time) / LIFETIME;
      const intensity = (from.strength + (to?.strength ?? strength)) * 0.5;
      const width = intensity * (1 + life * 10);
      const opacity = intensity * life * life;
      const endX = to?.x ?? x;
      const endY = to?.y ?? y;
      if (style === "furnace") {
        g.lineStyle(width * 3.4, main, opacity * 0.35).lineBetween(from.x, from.y, endX, endY);
        g.lineStyle(width * 0.88, light, opacity * 0.8).lineBetween(from.x, from.y, endX, endY);
        g.lineStyle(width * 0.54, light, opacity * 0.48).lineBetween(from.x, from.y - 18, endX, endY - 18);
        if (i % 2 === 0) g.fillStyle(light, opacity * 0.78).fillCircle(from.x, from.y + 7 + (1 - life) * 20, Math.max(0.5, width * 0.28));
      } else if (style === "shadow") {
        const wing = (1 - life) * 43;
        const nextWing = to ? (this.time - to.time) / LIFETIME * 43 : 0;
        g.lineStyle(width * 3.4, main, opacity * 0.30).lineBetween(from.x, from.y - wing, endX, endY - nextWing);
        g.lineStyle(width * 0.6, light, opacity * 0.69).lineBetween(from.x, from.y - wing, endX, endY - nextWing);
        g.lineStyle(width * 0.78, main, opacity * 0.48).lineBetween(from.x, from.y + wing * 0.7, endX, endY + nextWing * 0.7);
        if (i % 2 === 0) g.fillStyle(main, opacity * 0.34).fillTriangle(from.x, from.y, from.x, from.y - wing, endX, endY - nextWing);
      } else {
        const narrow = style === "blade" ? 0.70 : 1;
        g.lineStyle(width * 2.7, main, opacity * 0.22).lineBetween(from.x, from.y, endX, endY);
        g.lineStyle(width * narrow, light, opacity * 0.82).lineBetween(from.x, from.y, endX, endY);
        g.lineStyle(width * 0.38, main, opacity * 0.51).lineBetween(from.x, from.y - 13, endX, endY - 13);
      }
    }
  }

  clear() { this.count = 0; }
}
