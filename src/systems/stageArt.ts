import { GAME_HEIGHT, GAME_WIDTH, GROUND_Y } from "../config/constants";
import { ARENA_LOOKS, type ArenaThemeId } from "../config/stageThemes";

export const STAGE_BLEED = 80;
export const DECK_TOP = GROUND_Y - 62;
export const MID_WIDTH = 1024;
export const MID_HEIGHT = DECK_TOP + STAGE_BLEED + 20;
export const DECK_WIDTH = 768;
export const DECK_HEIGHT = GAME_HEIGHT - DECK_TOP + STAGE_BLEED;

type Brush = CanvasRenderingContext2D;
type Point = [number, number];

function polygon(c: Brush, points: Point[], fill: string | CanvasGradient) {
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) c.lineTo(...points[i]);
  c.closePath();
  c.fill();
}

function line(c: Brush, points: Point[], color: string, width = 1) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) c.lineTo(...points[i]);
  c.stroke();
}

function vertical(c: Brush, y1: number, y2: number, stops: Array<[number, string]>) {
  const gradient = c.createLinearGradient(0, y1, 0, y2);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  return gradient;
}

function glow(c: Brush, x: number, y: number, rx: number, ry: number, color: string) {
  c.save();
  c.translate(x, y);
  c.scale(1, ry / rx);
  const gradient = c.createRadialGradient(0, 0, 0, 0, 0, rx);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, "transparent");
  c.fillStyle = gradient;
  c.fillRect(-rx, -rx, 2 * rx, 2 * rx);
  c.restore();
}

export function paintStageMid(c: Brush, id: ArenaThemeId) {
  const { edge, metal, light, line: accent, glow: bloom } = ARENA_LOOKS[id];
  const floor = MID_HEIGHT - 20;
  c.fillStyle = vertical(c, floor - 26, MID_HEIGHT, [[0, "transparent"], [1, edge]]);
  c.fillRect(0, floor - 26, MID_WIDTH, 46);

  switch (id) {
    case "city":
      for (let x = 108; x < MID_WIDTH; x += 256) {
        const y = x % 3 === 0 ? floor - 167 : floor - 205;
        polygon(c, [[x - 10, floor], [x - 8, y + 11], [x + 10, y - 10], [x + 90, y - 10], [x + 102, y + 2], [x + 20, y + 2], [x + 6, y + 20], [x + 8, floor]], edge);
        line(c, [[x - 9, floor - 7], [x - 6, y + 13], [x + 10, y - 7], [x + 92, y - 7]], metal);
        line(c, [[x + 27, y - 2], [x + 80, y - 2]], accent, 3);
        line(c, [[x + 48, y - 1], [x + 80, y - 1]], light);
        glow(c, x + 59, y + 10, 101, 115, bloom);
        polygon(c, [[x + 46, y + 3], [x + 82, y + 3], [x + 160, floor], [x + 21, floor]],
          vertical(c, y + 3, floor, [[0, "rgba(112,231,250,.14)"], [0.45, "rgba(41,176,214,.06)"], [1, "transparent"]]));
      }
      c.fillStyle = edge;
      c.fillRect(0, floor - 32, MID_WIDTH, 10);
      line(c, [[0, floor - 32], [MID_WIDTH, floor - 32]], metal);
      for (let x = 20; x < MID_WIDTH; x += 64) {
        line(c, [[x, floor - 28], [x + 20, floor]], edge, 4);
      }
      break;

    case "lab":
      line(c, [[0, floor - 65], [MID_WIDTH, floor - 65]], edge, 15);
      line(c, [[0, floor - 67], [MID_WIDTH, floor - 67]], metal, 3);
      for (let x = 76; x < MID_WIDTH; x += 256) {
        const y = floor - 136;
        glow(c, x + 42, floor - 63, 94, 82, bloom);
        polygon(c, [[x, floor], [x, y + 20], [x + 17, y], [x + 72, y], [x + 86, y + 20], [x + 86, floor]], edge);
        polygon(c, [[x + 10, floor - 23], [x + 10, y + 23], [x + 23, y + 9], [x + 65, y + 9], [x + 76, y + 22], [x + 76, floor - 23]], vertical(c, y + 8, floor - 23, [[0, accent], [0.24, edge], [0.65, edge], [1, accent]]));
        polygon(c, [[x + 33, y + 54], [x + 40, y + 41], [x + 55, y + 49], [x + 57, floor - 26], [x + 27, floor - 26]], edge);
        line(c, [[x + 11, floor - 33], [x + 11, y + 24], [x + 24, y + 9], [x + 65, y + 9], [x + 76, y + 23]], metal, 2);
        line(c, [[x + 20, y + 26], [x + 20, floor - 38]], accent, 2);
        c.fillStyle = light;
        c.fillRect(x + 25, floor - 17, 18, 2);
        c.fillStyle = metal;
        c.fillRect(x + 49, floor - 17, 8, 2);
      }
      break;

    case "forge":
      for (let x = 42; x < MID_WIDTH; x += 192) {
        const y = floor - 26;
        glow(c, x + 55, y, 76, 30, bloom);
        polygon(c, [[x, floor], [x + 21, y - 12], [x + 103, y - 12], [x + 136, floor]], edge);
        line(c, [[x + 5, floor - 1], [x + 23, y - 10], [x + 102, y - 10], [x + 131, floor - 2]], metal, 2);
        for (let slot = 0; slot < 4; slot++) {
          c.fillStyle = slot === 0 ? "#8eece4" : accent;
          c.fillRect(x + 32 + slot * 17, y, 10, 3);
        }
      }
      line(c, [[0, floor - 1], [MID_WIDTH, floor - 1]], metal, 3);
      break;

    case "lava":
      for (let x = 84; x < MID_WIDTH; x += 256) {
        const y = floor - 101;
        glow(c, x + 45, floor - 24, 120, 70, bloom);
        polygon(c, [[x - 16, floor], [x + 7, y + 32], [x + 36, y + 23], [x + 50, y - 20], [x + 83, y - 28], [x + 95, y + 25], [x + 130, floor]], edge);
        line(c, [[x - 14, floor - 2], [x + 8, y + 33], [x + 38, y + 24], [x + 51, y - 18], [x + 82, y - 25], [x + 94, y + 27]], metal, 2);
        line(c, [[x + 46, y + 53], [x + 62, y + 38], [x + 58, y + 11], [x + 69, y - 4]], accent, 4);
        line(c, [[x + 47, y + 51], [x + 62, y + 38], [x + 59, y + 12]], light);
      }
      line(c, [[0, floor - 14], [MID_WIDTH, floor - 14]], edge, 8);
      line(c, [[0, floor - 18], [MID_WIDTH, floor - 18]], metal, 2);
      break;

    case "orbit":
      for (let x = 64; x < MID_WIDTH - 90; x += 324) {
        const r = x === 388 ? -1 : 1;
        const y = floor - (r < 0 ? 220 : 170);
        polygon(c, [[x - 24, floor], [x + 25, floor - 70], [x + 46, y + 22], [x + 8 + 54 * r, y], [x + 18 + 60 * r, y - 16], [x + 71, y + 12], [x + 68, floor - 72], [x + 25, floor]], edge);
        line(c, [[x + 7, floor], [x + 50, floor - 69], [x + 59, y + 15], [x + 12 + 55 * r, y - 6]], metal, 3);
        line(c, [[x + 49, floor - 54], [x + 66, floor - 83], [x + 68, y + 44]], accent, 2);
        glow(c, x + 66, y + 43, 70, 36, bloom);
      }
      line(c, [[0, floor - 21], [MID_WIDTH, floor - 21]], edge, 12);
      line(c, [[0, floor - 25], [MID_WIDTH, floor - 25]], metal, 2);
      break;

    case "void":
      for (let x = 94; x < MID_WIDTH; x += 256) {
        const y = floor - 150 - (x * 17) % 94;
        glow(c, x + 28, y + 73, 84, 95, bloom);
        polygon(c, [[x - 28, floor], [x + 7, y + 38], [x + 38, y], [x + 55, y + 49], [x + 42, floor - 45], [x + 104, floor]], edge);
        polygon(c, [[x + 7, y + 38], [x + 38, y], [x + 45, y + 47], [x + 18, floor - 61], [x - 28, floor]], vertical(c, y, floor, [[0, metal], [0.72, edge], [1, edge]]));
        line(c, [[x + 37, y + 8], [x + 42, y + 44], [x + 26, y + 84], [x + 30, y + 111], [x + 13, floor - 58]], accent, 2);
        line(c, [[x + 42, y + 42], [x + 26, y + 84]], light);
      }
      break;

    case "rift":
      for (let x = 20; x < MID_WIDTH; x += 256) {
        const y = floor - 90 - (x * 17) % 75;
        glow(c, x + 23, y + 21, 91, 51, bloom);
        polygon(c, [[x - 25, floor], [x + 13, y + 35], [x + 31, y], [x + 47, y + 26], [x + 47, floor - 31], [x + 91, floor]], edge);
        polygon(c, [[x + 13, y + 36], [x + 31, y], [x + 32, y + 75], [x + 13, floor - 23]], metal);
        line(c, [[x + 32, y + 9], [x + 33, y + 74], [x + 16, floor - 38]], accent, 2);
        line(c, [[x + 32, y + 20], [x + 33, y + 49]], light);
      }
      break;

    case "dojo":
      c.fillStyle = vertical(c, floor - 300, floor, [[0, "transparent"], [0.36, "rgba(7, 21, 32, .68)"], [1, "#0c1724"]]);
      c.fillRect(0, floor - 300, MID_WIDTH, 300);
      line(c, [[0, floor - 286], [MID_WIDTH, floor - 286]], "#172b3c", 6);
      line(c, [[0, floor - 282], [MID_WIDTH, floor - 282]], metal);
      for (let x = 8; x < MID_WIDTH; x += 128) {
        polygon(c, [[x, floor], [x, floor - 253], [x + 17, floor - 271], [x + 110, floor - 271], [x + 120, floor - 257], [x + 120, floor]], edge);
        polygon(c, [[x + 9, floor - 17], [x + 9, floor - 247], [x + 24, floor - 261], [x + 106, floor - 261], [x + 113, floor - 251], [x + 113, floor - 17]],
          vertical(c, floor - 258, floor, [[0, "#142a3a"], [0.4, "#0d1c2a"], [1, "#142533"]]));
        line(c, [[x + 5, floor - 18], [x + 5, floor - 250], [x + 20, floor - 265], [x + 109, floor - 265], [x + 115, floor - 253]], metal, 2);
        for (let y = floor - 236; y <= floor - 30; y += 32) {
          line(c, [[x + 15, y], [x + 47, y], [x + 53, y + 3], [x + 105, y + 3]], "#254253");
          c.fillStyle = "#08121c";
          c.fillRect(x + 94, y + 5, 13, 2);
          c.fillStyle = y % 3 ? "#38596a" : "#619ba4";
          c.fillRect(x + 98, y + 5, 3, 1);
        }
        if (x % 256 === 8) {
          line(c, [[x + 28, floor - 245], [x + 88, floor - 245]], accent, 3);
          glow(c, x + 58, floor - 238, 63, 56, bloom);
        }
      }
      paintDojoTarget(c, floor - 136);
      break;
  }
}

function paintDojoTarget(c: Brush, y: number) {
  const x = 610;
  const { edge, metal, light, line: accent, glow: bloom } = ARENA_LOOKS.dojo;
  polygon(c, [[x - 157, y - 75], [x - 88, y - 119], [x + 85, y - 119], [x + 158, y - 67], [x + 158, y + 60], [x + 84, y + 111], [x - 91, y + 111], [x - 157, y + 61]], edge);
  line(c, [[x - 149, y - 69], [x - 87, y - 109], [x + 84, y - 109], [x + 149, y - 64], [x + 149, y + 53]], metal, 2);
  line(c, [[x - 139, y + 54], [x - 83, y + 100], [x + 77, y + 100], [x + 138, y + 54]], "#152d40", 3);
  glow(c, x, y - 10, 145, 94, bloom);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const px = x + side * (110 + i * 6);
      line(c, [[px, y - 29], [px, y - 18]], i === 0 ? light : accent);
      line(c, [[px, y + 17], [px, y + 26]], accent);
    }
  }
  c.strokeStyle = accent;
  c.lineWidth = 1;
  for (const radius of [22, 52, 86]) {
    c.beginPath();
    c.arc(x, y, radius, 0, Math.PI * 2);
    c.stroke();
  }
  for (let i = 0; i < 12; i++) {
    const theta = i * Math.PI / 6;
    const dx = Math.cos(theta);
    const dy = Math.sin(theta);
    line(c, [[x + 89 * dx, y + 89 * dy], [x + 97 * dx, y + 97 * dy]], i % 3 === 0 ? light : accent);
  }
  line(c, [[x - 70, y], [x - 9, y]], metal);
  line(c, [[x + 70, y], [x + 9, y]], metal);
  line(c, [[x, y - 70], [x, y - 9]], metal);
  line(c, [[x, y + 70], [x, y + 9]], metal);
  line(c, [[x - 5, y], [x + 5, y]], light);
  line(c, [[x, y - 5], [x, y + 5]], light);
}

export function paintStageGrade(c: Brush, id: ArenaThemeId) {
  const width = GAME_WIDTH + 2 * STAGE_BLEED;
  const height = GAME_HEIGHT + 2 * STAGE_BLEED;
  const lower = DECK_TOP + STAGE_BLEED;
  const { haze } = ARENA_LOOKS[id];
  const city = id === "city";
  c.fillStyle = vertical(c, 0, lower, [
    [0, city ? "rgba(4, 11, 20, .68)" : "rgba(3, 7, 15, .79)"],
    [0.27, city ? "rgba(12, 22, 34, .27)" : "rgba(4, 9, 17, .39)"],
    [0.55, "rgba(4, 9, 17, .13)"],
    [0.84, "rgba(4, 9, 17, .21)"],
    [1, haze],
  ]);
  c.fillRect(0, 0, width, height);
  if (id === "dojo") glow(c, width / 2, 250, 620, 240, "rgba(85, 161, 198, .16)");

  c.save();
  c.translate(width / 2, height / 2);
  c.scale(1, 0.76);
  const vignette = c.createRadialGradient(0, 0, width * 0.15, 0, 0, width * 0.57);
  vignette.addColorStop(0, "transparent");
  vignette.addColorStop(1, "rgba(1, 5, 11, .46)");
  c.fillStyle = vignette;
  c.fillRect(-width / 2, -height / 1.52, width, height / 0.76);
  c.restore();
}

export function paintStageDeck(c: Brush, id: ArenaThemeId) {
  const { edge, metal, light, line: accent, glow: bloom } = ARENA_LOOKS[id];
  const contact = GROUND_Y - DECK_TOP;
  const face = contact + 46;

  c.fillStyle = vertical(c, 0, face, [[0, edge], [0.04, metal], [0.11, edge], [0.58, metal], [0.81, edge], [1, edge]]);
  c.fillRect(0, 0, DECK_WIDTH, face);
  c.fillStyle = vertical(c, face, DECK_HEIGHT, [[0, metal], [0.12, edge], [0.55, "#050912"], [1, "#03060c"]]);
  c.fillRect(0, face, DECK_WIDTH, DECK_HEIGHT - face);

  for (let x = -192; x <= DECK_WIDTH; x += 192) {
    polygon(c, [[x + 14, 13], [x + 143, 13], [x + 171, contact - 12], [x + 41, contact - 12]], edge);
    line(c, [[x + 14, 14], [x + 41, contact - 12], [x + 171, contact - 12]], metal);
    line(c, [[x + 13, 0], [x + 74, face]], edge, 3);
    line(c, [[x + 16, 0], [x + 77, face]], metal);
    line(c, [[x + 88, 9], [x + 126, 9], [x + 137, 26]], accent, 2);
    glow(c, x + 114, 12, 70, 10, bloom);
    if (id === "city" || id === "orbit" || id === "forge") {
      const accentLight = id === "city" && x % 384 === 0 ? "rgba(216,99,226,.21)" : bloom;
      glow(c, x + 121, contact - 8, 108, 14, accentLight);
      line(c, [[x + 78, contact - 9], [x + 117, contact - 9]], accent, 1.5);
      line(c, [[x + 82, contact - 9], [x + 102, contact - 9]], light);
      c.globalAlpha = 0.33;
      for (let t = x + 29; t < x + 181; t += 17) line(c, [[t, contact + 31], [t + 6, contact + 31]], metal);
      c.globalAlpha = 1;
    }
    line(c, [[x + 25, contact + 15], [x + 45, contact + 15]], metal, 2);
    line(c, [[x + 32, contact + 23], [x + 54, contact + 23]], metal);
    line(c, [[x + 128, contact + 23], [x + 162, contact + 23]], metal);
    if (id === "lava") {
      for (let t = 0; t < 9; t++) {
        const sx = x + 35 + t * 9;
        line(c, [[sx, 23], [sx + 13, 43]], accent, 2);
      }
      glow(c, x + 84, 36, 70, 14, bloom);
    } else if (id === "rift") {
      const y = contact - 16;
      line(c, [[x + 45, y - 20], [x + 62, y - 16], [x + 54, y - 5], [x + 79, y], [x + 84, y + 21], [x + 119, y + 28]], accent, 2);
      line(c, [[x + 55, y - 5], [x + 79, y], [x + 84, y + 21]], light);
      glow(c, x + 78, y + 4, 45, 25, bloom);
    } else if (id === "dojo") {
      line(c, [[x + 99, contact + 11], [x + 99, contact + 32]], accent, 2);
      line(c, [[x + 88, contact + 21], [x + 110, contact + 21]], accent, 2);
    }

    polygon(c, [[x + 7, face + 11], [x + 181, face + 11], [x + 164, face + 51], [x + 136, face + 60], [x + 49, face + 60], [x + 23, face + 48]], edge);
    line(c, [[x + 7, face + 11], [x + 181, face + 11], [x + 164, face + 51], [x + 136, face + 60]], metal, 2);
    polygon(c, [[x + 27, face + 21], [x + 155, face + 21], [x + 140, face + 44], [x + 44, face + 44]], "#070a12");
    c.fillStyle = accent;
    c.fillRect(x + 56, face + 27, 61, 2);
    c.fillStyle = light;
    c.fillRect(x + 56, face + 27, 17, 1);
    glow(c, x + 91, face + 28, 70, 19, bloom);
    for (let t = 0; t < 5; t++) {
      line(c, [[x + 67 + t * 12, face + 34], [x + 62 + t * 12, face + 42]], metal);
    }
  }
  line(c, [[0, 3], [DECK_WIDTH, 3]], accent);
  line(c, [[0, contact + 3], [DECK_WIDTH, contact + 3]], accent);
  line(c, [[0, face - 1], [DECK_WIDTH, face - 1]], edge, 4);
  line(c, [[0, face + 1], [DECK_WIDTH, face + 1]], metal, 2);

  c.fillStyle = vertical(c, face + 22, DECK_HEIGHT - 20, [[0, "transparent"], [1, "rgba(3, 7, 14, .92)"]]);
  c.fillRect(0, face + 22, DECK_WIDTH, DECK_HEIGHT - face - 22);
}
