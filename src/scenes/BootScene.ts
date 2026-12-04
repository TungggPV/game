import Phaser from "phaser";
import { parseCampaignBoss, parseCampaignBossDifficulty } from "../config/campaignBosses";
import { FONT, GAME_HEIGHT, GAME_WIDTH } from "../config/constants";
import { ENEMIES, type EnemyType } from "../config/content";
import { riftEnemyTexture } from "../config/enemyArt";
import { ECHO_VISTA_URL, parseEchoDifficulty } from "../config/echo";
import { SIGNATURE_SKINS } from "../config/heroSkins";
import { HEROES } from "../config/heroes";
import { loadProgress } from "../systems/progress";
import { playableHeroSkin } from "../config/heroSkins";
import { OPERATION_BOSSES } from "../config/operationBosses";
import { operationById, parseOperationDifficulty } from "../config/operations";
import { STAGE_THEMES } from "../config/stageThemes";
import { ATLAS_NAMES, heroArtKey } from "../systems/assets";
import { CORE_ART } from "../systems/armorCores";
import { buildSkinCrests } from "../ui/skinCrests";

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

const radial = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, stops: [number, number][]) => {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  stops.forEach(([at, a]) => g.addColorStop(at, `rgba(255,255,255,${a})`));
  return g;
};

/** All effect textures are white so they can be tinted per element at runtime. */
const TEXTURES: Record<string, [number, number, Draw]> = {
  glow: [128, 128, (c, w) => {
    c.fillStyle = radial(c, w / 2, w / 2, w / 2, [[0, 1], [0.2, 0.75], [0.5, 0.25], [1, 0]]);
    c.fillRect(0, 0, w, w);
  }],
  core: [64, 64, (c, w) => {
    c.fillStyle = radial(c, w / 2, w / 2, w / 2, [[0, 1], [0.35, 0.95], [0.6, 0.35], [1, 0]]);
    c.fillRect(0, 0, w, w);
  }],
  dot: [16, 16, (c, w) => {
    c.fillStyle = radial(c, w / 2, w / 2, w / 2, [[0, 1], [0.6, 0.9], [1, 0]]);
    c.fillRect(0, 0, w, w);
  }],
  streak: [96, 12, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.7, "rgba(255,255,255,0.9)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(w / 2, h / 2, w / 2, h / 2.4, 0, 0, Math.PI * 2);
    c.fill();
  }],
  ring: [256, 256, (c, w) => {
    c.fillStyle = radial(c, w / 2, w / 2, w / 2, [[0, 0], [0.62, 0], [0.86, 0.95], [0.93, 0.5], [1, 0]]);
    c.fillRect(0, 0, w, w);
  }],
  softring: [256, 256, (c, w) => {
    c.fillStyle = radial(c, w / 2, w / 2, w / 2, [[0, 0], [0.35, 0.05], [0.8, 0.6], [1, 0]]);
    c.fillRect(0, 0, w, w);
  }],
  smoke: [128, 128, (c, w) => {
    const cx = w / 2;
    const cy = w / 2;
    c.fillStyle = radial(c, cx, cy, w * 0.44, [[0, 0.72], [0.45, 0.45], [1, 0]]);
    c.fillRect(0, 0, w, w);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const r = w * (0.22 + (i % 2) * 0.06);
      const x = cx + Math.cos(a) * w * 0.16;
      const y = cy + Math.sin(a) * w * 0.16;
      c.fillStyle = radial(c, x, y, r, [[0, 0.6], [0.55, 0.25], [1, 0]]);
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
  }],
  flame: [96, 128, (c, w, h) => {
    c.fillStyle = radial(c, w / 2, h * 0.68, w * 0.52, [[0, 1], [0.38, 0.75], [0.75, 0.2], [1, 0]]);
    c.beginPath();
    c.moveTo(w / 2, h * 0.04);
    c.bezierCurveTo(w * 0.92, h * 0.36, w * 0.98, h * 0.9, w / 2, h);
    c.bezierCurveTo(w * 0.02, h * 0.9, w * 0.08, h * 0.36, w / 2, h * 0.04);
    c.fill();
    c.fillStyle = radial(c, w / 2, h * 0.72, w * 0.26, [[0, 1], [0.55, 0.8], [1, 0]]);
    c.beginPath();
    c.ellipse(w / 2, h * 0.68, w * 0.2, h * 0.26, 0, 0, Math.PI * 2);
    c.fill();
  }],
  star: [64, 64, (c, w) => {
    c.fillStyle = radial(c, w / 2, w / 2, w * 0.18, [[0, 1], [1, 0]]);
    c.fillRect(0, 0, w, w);
    for (const [sx, sy] of [[1, 0.09], [0.09, 1]]) {
      c.fillStyle = radial(c, w / 2, w / 2, w / 2, [[0, 1], [0.5, 0.5], [1, 0]]);
      c.beginPath();
      c.ellipse(w / 2, w / 2, (w / 2) * sx, (w / 2) * sy, 0, 0, Math.PI * 2);
      c.fill();
    }
  }],
  shard: [24, 40, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(1, "rgba(255,255,255,0.45)");
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(w / 2, 0);
    c.lineTo(w, h * 0.55);
    c.lineTo(w / 2, h);
    c.lineTo(0, h * 0.55);
    c.closePath();
    c.fill();
  }],
  leaf: [40, 20, (c, w, h) => {
    c.fillStyle = "rgba(255,255,255,0.95)";
    c.beginPath();
    c.moveTo(0, h / 2);
    c.quadraticCurveTo(w / 2, -h * 0.3, w, h / 2);
    c.quadraticCurveTo(w / 2, h * 1.3, 0, h / 2);
    c.fill();
    c.strokeStyle = "rgba(255,255,255,0.4)";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(2, h / 2);
    c.lineTo(w - 2, h / 2);
    c.stroke();
  }],
  bubble: [48, 48, (c, w) => {
    c.fillStyle = radial(c, w / 2, w / 2, w / 2, [[0, 0.15], [0.75, 0.35], [0.9, 0.95], [1, 0]]);
    c.fillRect(0, 0, w, w);
    c.fillStyle = "rgba(255,255,255,0.9)";
    c.beginPath();
    c.arc(w * 0.36, w * 0.34, w * 0.08, 0, Math.PI * 2);
    c.fill();
  }],
  // Crescent slash: stacked arcs, brightest on the outer edge, tapered toward both tips.
  arc: [256, 256, (c, w) => {
    const cx = w / 2;
    const cy = w / 2;
    c.lineCap = "round";
    for (let i = 0; i < 26; i += 1) {
      const t = i / 25;
      const r = w * 0.46 - t * w * 0.22;
      const span = Math.PI * (0.8 - t * 0.45);
      c.strokeStyle = `rgba(255,255,255,${(1 - t) ** 1.3 * 0.8})`;
      c.lineWidth = 7;
      c.beginPath();
      c.arc(cx, cy, r, -span / 2, span / 2);
      c.stroke();
    }
    c.strokeStyle = "rgba(255,255,255,1)";
    c.lineWidth = 12;
    c.beginPath();
    c.arc(cx, cy, w * 0.45, -Math.PI * 0.36, Math.PI * 0.36);
    c.stroke();
  }],
  glyph: [256, 256, (c, w) => {
    const r = w / 2;
    c.translate(r, r);
    c.strokeStyle = "rgba(255,255,255,0.95)";
    c.lineWidth = 4;
    c.beginPath();
    c.arc(0, 0, r - 6, 0, Math.PI * 2);
    c.stroke();
    c.lineWidth = 2;
    c.beginPath();
    c.arc(0, 0, r - 26, 0, Math.PI * 2);
    c.stroke();
    for (let i = 0; i < 24; i += 1) {
      c.save();
      c.rotate((i / 24) * Math.PI * 2);
      c.fillStyle = `rgba(255,255,255,${i % 3 === 0 ? 0.95 : 0.5})`;
      c.fillRect(-2, -(r - 10), 4, i % 3 === 0 ? 14 : 8);
      c.restore();
    }
    c.lineWidth = 3;
    for (const rot of [0, Math.PI / 6]) {
      c.beginPath();
      for (let i = 0; i <= 6; i += 1) {
        const a = rot + (i / 6) * Math.PI * 2;
        const px = Math.cos(a) * (r - 32);
        const py = Math.sin(a) * (r - 32);
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.stroke();
    }
    c.fillStyle = radial(c, 0, 0, r * 0.4, [[0, 0.6], [1, 0]]);
    c.fillRect(-r, -r, w, w);
  }],
  pillar: [128, 320, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.28, "rgba(255,255,255,0.45)");
    g.addColorStop(0.42, "rgba(255,255,255,0.92)");
    g.addColorStop(0.5, "rgba(255,255,255,1)");
    g.addColorStop(0.58, "rgba(255,255,255,0.92)");
    g.addColorStop(0.72, "rgba(255,255,255,0.45)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    // Vertical energy striations & helical plasma ribs
    c.strokeStyle = "rgba(255,255,255,0.75)";
    c.lineWidth = 2.2;
    for (const off of [-22, -10, 10, 22]) {
      c.beginPath();
      for (let y = 0; y <= h; y += 16) {
        const px = w / 2 + off + Math.sin(y * 0.055 + off) * 5;
        if (y === 0) c.moveTo(px, y);
        else c.lineTo(px, y);
      }
      c.stroke();
    }
    const fade = c.createLinearGradient(0, 0, 0, h);
    fade.addColorStop(0, "rgba(0,0,0,1)");
    fade.addColorStop(0.24, "rgba(0,0,0,0)");
    c.globalCompositeOperation = "destination-out";
    c.fillStyle = fade;
    c.fillRect(0, 0, w, h);
  }],
  beam: [128, 96, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.22, "rgba(255,255,255,0.42)");
    g.addColorStop(0.42, "rgba(255,255,255,0.92)");
    g.addColorStop(0.5, "rgba(255,255,255,1)");
    g.addColorStop(0.58, "rgba(255,255,255,0.92)");
    g.addColorStop(0.78, "rgba(255,255,255,0.42)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "rgba(255,255,255,0.85)";
    c.lineWidth = 2;
    for (const yOff of [-14, -5, 5, 14]) {
      c.beginPath();
      for (let x = 0; x <= w; x += 12) {
        const py = h / 2 + yOff + Math.sin(x * 0.14 + yOff) * 3.5;
        if (x === 0) c.moveTo(x, py);
        else c.lineTo(x, py);
      }
      c.stroke();
    }
  }],
  vignette: [256, 144, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.62);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(1, "rgba(255,255,255,1)");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }],
  contact_shadow: [128, 64, (c, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, w * 0.48);
    g.addColorStop(0, "rgba(0, 0, 0, 0.72)");
    g.addColorStop(0.35, "rgba(0, 0, 0, 0.52)");
    g.addColorStop(0.7, "rgba(0, 0, 0, 0.18)");
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(cx, cy, w * 0.48, h * 0.44, 0, 0, Math.PI * 2);
    c.fill();
  }],
  crate_metal: [72, 72, (c, w, h) => {
    // Sci-fi chamfered crate body
    c.fillStyle = "#1e293b";
    c.strokeStyle = "#475569";
    c.lineWidth = 3;
    c.beginPath();
    const r = 8;
    c.moveTo(r, 0);
    c.lineTo(w - r, 0);
    c.lineTo(w, r);
    c.lineTo(w, h - r);
    c.lineTo(w - r, h);
    c.lineTo(r, h);
    c.lineTo(0, h - r);
    c.lineTo(0, r);
    c.closePath();
    c.fill();
    c.stroke();

    // Inner plate
    c.fillStyle = "#0f172a";
    c.strokeStyle = "#334155";
    c.lineWidth = 2;
    c.beginPath();
    c.rect(10, 10, w - 20, h - 20);
    c.fill();
    c.stroke();

    // Corner reinforcement brackets
    c.fillStyle = "#64748b";
    for (const [bx, by] of [[4, 4], [w - 14, 4], [4, h - 14], [w - 14, h - 14]]) {
      c.fillRect(bx, by, 10, 10);
    }
    // Rivets
    c.fillStyle = "#94a3b8";
    for (const [rx, ry] of [[8, 8], [w - 8, 8], [8, h - 8], [w - 8, h - 8]]) {
      c.beginPath();
      c.arc(rx, ry, 2, 0, Math.PI * 2);
      c.fill();
    }
  }],
  hex_shield: [64, 64, (c, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const r = w * 0.45;
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const x = cx + r * Math.cos(a);
      const y = cy + r * Math.sin(a);
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.closePath();
    c.fillStyle = "rgba(255, 255, 255, 0.22)";
    c.fill();
    c.strokeStyle = "rgba(255, 255, 255, 0.95)";
    c.lineWidth = 3;
    c.stroke();
    // Inner hex
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const x = cx + r * 0.62 * Math.cos(a);
      const y = cy + r * 0.62 * Math.sin(a);
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.closePath();
    c.strokeStyle = "rgba(255, 255, 255, 0.65)";
    c.lineWidth = 1.5;
    c.stroke();
  }],
  laser_reticle: [32, 32, (c, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    c.strokeStyle = "rgba(255, 255, 255, 0.95)";
    c.lineWidth = 2;
    c.beginPath();
    c.arc(cx, cy, 10, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = "rgba(255, 255, 255, 1)";
    c.beginPath();
    c.arc(cx, cy, 3, 0, Math.PI * 2);
    c.fill();
    // 4 crosshair ticks
    c.beginPath();
    c.moveTo(cx - 14, cy); c.lineTo(cx - 8, cy);
    c.moveTo(cx + 8, cy); c.lineTo(cx + 14, cy);
    c.moveTo(cx, cy - 14); c.lineTo(cx, cy - 8);
    c.moveTo(cx, cy + 8); c.lineTo(cx, cy + 14);
    c.stroke();
  }],
  lamp_cone: [128, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(255, 235, 180, 0.45)");
    g.addColorStop(0.35, "rgba(255, 225, 150, 0.25)");
    g.addColorStop(0.8, "rgba(255, 215, 120, 0.08)");
    g.addColorStop(1, "rgba(255, 200, 100, 0)");
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(w * 0.45, 0);
    c.lineTo(w * 0.55, 0);
    c.lineTo(w, h);
    c.lineTo(0, h);
    c.closePath();
    c.fill();
  }],
  chest_scifi: [96, 64, (c, w, h) => {
    // Ground base shadow & beveled armored chest body
    const bodyGrad = c.createLinearGradient(0, 10, 0, h);
    bodyGrad.addColorStop(0, "#3b4760");
    bodyGrad.addColorStop(0.35, "#232c40");
    bodyGrad.addColorStop(1, "#0f172a");
    c.fillStyle = bodyGrad;
    c.strokeStyle = "#94a3b8";
    c.lineWidth = 2;
    c.beginPath();
    const cut = 10;
    c.moveTo(cut, 10);
    c.lineTo(w - cut, 10);
    c.lineTo(w - 2, 22);
    c.lineTo(w - 2, h - 4);
    c.lineTo(w - 6, h);
    c.lineTo(6, h);
    c.lineTo(2, h - 4);
    c.lineTo(2, 22);
    c.closePath();
    c.fill();
    c.stroke();

    // Beveled armored lid top + horizontal seam
    const lidGrad = c.createLinearGradient(0, 10, 0, 28);
    lidGrad.addColorStop(0, "#64748b");
    lidGrad.addColorStop(1, "#334155");
    c.fillStyle = lidGrad;
    c.beginPath();
    c.moveTo(cut + 2, 12);
    c.lineTo(w - cut - 2, 12);
    c.lineTo(w - 4, 24);
    c.lineTo(4, 24);
    c.closePath();
    c.fill();
    c.fillStyle = "#020617";
    c.fillRect(3, 25, w - 6, 3);

    // Metallic corner brackets & side latches
    c.fillStyle = "#cbd5e1";
    c.fillRect(6, 20, 10, 14);
    c.fillRect(w - 16, 20, 10, 14);
    c.fillStyle = "#475569";
    c.fillRect(10, h - 12, 14, 10);
    c.fillRect(w - 24, h - 12, 14, 10);

    // Glowing violet/gold security core clasp in center
    c.fillStyle = "#0f172a";
    c.fillRect(w / 2 - 14, 20, 28, 22);
    c.strokeStyle = "#facc15";
    c.lineWidth = 2;
    c.strokeRect(w / 2 - 14, 20, 28, 22);
    const lockGlow = c.createRadialGradient(w / 2, 31, 1, w / 2, 31, 11);
    lockGlow.addColorStop(0, "#fef9c3");
    lockGlow.addColorStop(0.5, "#c084fc");
    lockGlow.addColorStop(1, "rgba(168, 85, 247, 0.2)");
    c.fillStyle = lockGlow;
    c.beginPath();
    c.arc(w / 2, 31, 9, 0, Math.PI * 2);
    c.fill();
  }],
  item_chip: [64, 64, (c, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    // Gold connector pins on all 4 sides
    c.fillStyle = "#fbbf24";
    for (let i = -2; i <= 2; i++) {
      const off = i * 7;
      c.fillRect(cx + off - 2, 5, 4, 8);
      c.fillRect(cx + off - 2, h - 13, 4, 8);
      c.fillRect(5, cy + off - 2, 8, 4);
      c.fillRect(w - 13, cy + off - 2, 8, 4);
    }
    // Dark slate outer processor casing
    c.fillStyle = "#0f172a";
    c.strokeStyle = "#64748b";
    c.lineWidth = 2.5;
    c.beginPath();
    c.rect(12, 12, w - 24, h - 24);
    c.fill();
    c.stroke();

    // Inner beveled die + cyan circuit traces
    c.fillStyle = "#1e293b";
    c.strokeStyle = "#18e6ff";
    c.lineWidth = 1.5;
    c.fillRect(19, 19, w - 38, h - 38);
    c.strokeRect(19, 19, w - 38, h - 38);

    // Glowing cyan energy core
    const g = c.createRadialGradient(cx, cy, 1, cx, cy, 12);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.45, "#18e6ff");
    g.addColorStop(1, "rgba(24, 230, 255, 0)");
    c.fillStyle = g;
    c.beginPath();
    c.arc(cx, cy, 12, 0, Math.PI * 2);
    c.fill();
  }],
  boss_mandala: [256, 256, (c, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    c.translate(cx, cy);
    c.strokeStyle = "rgba(255,255,255,0.85)";
    c.lineWidth = 3;
    c.beginPath(); c.arc(0, 0, 112, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 2;
    c.beginPath(); c.arc(0, 0, 78, 0, Math.PI * 2); c.stroke();
    c.beginPath();
    for (let i = 0; i <= 8; i += 1) {
      const a = (i * Math.PI) / 4;
      const px = Math.cos(a) * 90;
      const py = Math.sin(a) * 90;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.stroke();
    c.lineWidth = 1.8;
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3;
      c.beginPath();
      c.moveTo(Math.cos(a) * 78, Math.sin(a) * 78);
      c.lineTo(Math.cos(a) * 124, Math.sin(a) * 124);
      c.stroke();
    }
  }],
  prop_pylon: [64, 108, (c, w, h) => {
    const cx = w / 2;
    // Heavy metallic pylon base pedestal
    c.fillStyle = "#1e293b";
    c.strokeStyle = "#64748b";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(8, h); c.lineTo(14, h - 22); c.lineTo(w - 14, h - 22); c.lineTo(w - 8, h);
    c.closePath(); c.fill(); c.stroke();
    // Pylon twin side ribs
    c.fillStyle = "#0f172a";
    c.fillRect(16, 22, 8, h - 42);
    c.fillRect(w - 24, 22, 8, h - 42);
    c.strokeStyle = "#94a3b8";
    c.strokeRect(16, 22, 8, h - 42);
    c.strokeRect(w - 24, 22, 8, h - 42);
    // Top cap
    c.fillStyle = "#334155";
    c.beginPath();
    c.moveTo(14, 24); c.lineTo(cx, 6); c.lineTo(w - 14, 24);
    c.closePath(); c.fill(); c.stroke();
    // Glowing cyan/gold energy crystal core inside chamber
    const pg = c.createRadialGradient(cx, 54, 2, cx, 54, 18);
    pg.addColorStop(0, "#ffffff");
    pg.addColorStop(0.45, "#18e6ff");
    pg.addColorStop(1, "rgba(24,230,255,0)");
    c.fillStyle = pg;
    c.fillRect(18, 28, w - 36, 54);
    c.fillStyle = "#e0faff";
    c.beginPath();
    c.moveTo(cx, 30); c.lineTo(cx + 9, 54); c.lineTo(cx, 78); c.lineTo(cx - 9, 54);
    c.closePath(); c.fill();
  }],
  blade_crescent: [384, 384, (c, w, h) => {
    const cx = w * 0.44;
    const cy = h * 0.5;
    // Soft outer energy bloom along the crescent belly
    for (let i = 0; i < 18; i += 1) {
      const t = i / 17;
      const r = w * (0.44 - t * 0.14);
      const span = Math.PI * (0.64 - t * 0.26);
      c.strokeStyle = `rgba(255,255,255,${(1 - t) ** 1.7 * 0.34})`;
      c.lineWidth = 14 - t * 8;
      c.lineCap = "round";
      c.beginPath();
      c.arc(cx, cy, r, -span, span);
      c.stroke();
    }
    // Crisp razor crescent body (outer arc minus shifted inner arc -> needle-sharp tips)
    c.save();
    c.beginPath();
    c.arc(cx, cy, w * 0.45, -Math.PI * 0.62, Math.PI * 0.62, false);
    c.arc(cx - w * 0.11, cy, w * 0.425, Math.PI * 0.54, -Math.PI * 0.54, true);
    c.closePath();
    const grad = c.createRadialGradient(cx, cy, w * 0.2, cx + w * 0.06, cy, w * 0.47);
    grad.addColorStop(0, "rgba(255,255,255,0.08)");
    grad.addColorStop(0.68, "rgba(255,255,255,0.85)");
    grad.addColorStop(0.92, "rgba(255,255,255,1)");
    grad.addColorStop(1, "rgba(255,255,255,0.95)");
    c.fillStyle = grad;
    c.fill();
    c.restore();
    // Blazing leading-edge spine
    c.strokeStyle = "rgba(255,255,255,1)";
    c.lineWidth = 5.5;
    c.lineCap = "round";
    c.beginPath();
    c.arc(cx, cy, w * 0.442, -Math.PI * 0.52, Math.PI * 0.52);
    c.stroke();
    // Kinetic trailing speed wisps streaming behind the slash edge
    for (let i = -4; i <= 4; i += 1) {
      const a = i * 0.24;
      const ex = cx + Math.cos(a) * w * 0.43;
      const ey = cy + Math.sin(a) * w * 0.43;
      const len = w * (0.22 - Math.abs(i) * 0.028);
      const wg = c.createLinearGradient(ex - len, ey, ex, ey);
      wg.addColorStop(0, "rgba(255,255,255,0)");
      wg.addColorStop(1, "rgba(255,255,255,0.78)");
      c.strokeStyle = wg;
      c.lineWidth = i === 0 ? 4 : 2.4;
      c.beginPath();
      c.moveTo(ex - len, ey - Math.sin(a) * 6);
      c.lineTo(ex, ey);
      c.stroke();
    }
  }],
  blade_wave: [320, 256, (c, w, h) => {
    const cy = h / 2;
    // Supersonic swept projectile crescent facing right
    const wg = c.createLinearGradient(w * 0.08, cy, w * 0.94, cy);
    wg.addColorStop(0, "rgba(255,255,255,0)");
    wg.addColorStop(0.45, "rgba(255,255,255,0.55)");
    wg.addColorStop(0.85, "rgba(255,255,255,0.98)");
    wg.addColorStop(1, "rgba(255,255,255,1)");
    c.fillStyle = wg;
    c.beginPath();
    c.moveTo(w * 0.96, cy);
    c.quadraticCurveTo(w * 0.68, h * 0.04, w * 0.1, h * 0.08);
    c.quadraticCurveTo(w * 0.56, cy * 0.72, w * 0.64, cy);
    c.quadraticCurveTo(w * 0.56, h - cy * 0.72, w * 0.1, h * 0.92);
    c.quadraticCurveTo(w * 0.68, h * 0.96, w * 0.96, cy);
    c.closePath();
    c.fill();
    // Bright nose lance
    c.fillStyle = radial(c, w * 0.8, cy, w * 0.24, [[0, 1], [0.45, 0.75], [1, 0]]);
    c.fillRect(0, 0, w, h);
  }],
  magic_sigil: [384, 384, (c, w, h) => {
    const r = w / 2;
    c.translate(r, r);
    c.strokeStyle = "rgba(255,255,255,0.92)";
    c.lineWidth = 3.5;
    c.beginPath(); c.arc(0, 0, r - 10, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 2;
    c.beginPath(); c.arc(0, 0, r - 28, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(0, 0, r * 0.56, 0, Math.PI * 2); c.stroke();
    // Outer degree ticks & rune notches
    for (let i = 0; i < 36; i += 1) {
      const a = (i / 36) * Math.PI * 2;
      const major = i % 3 === 0;
      c.lineWidth = major ? 3 : 1.5;
      c.strokeStyle = `rgba(255,255,255,${major ? 0.95 : 0.48})`;
      c.beginPath();
      c.moveTo(Math.cos(a) * (r - 26), Math.sin(a) * (r - 26));
      c.lineTo(Math.cos(a) * (r - (major ? 11 : 17)), Math.sin(a) * (r - (major ? 11 : 17)));
      c.stroke();
    }
    // Inscribed twin counter-rotated triangles (hexagram) + inner diamond star
    c.strokeStyle = "rgba(255,255,255,0.86)";
    c.lineWidth = 2.4;
    for (const offset of [0, Math.PI / 3]) {
      c.beginPath();
      for (let i = 0; i <= 3; i += 1) {
        const a = offset + (i * Math.PI * 2) / 3;
        const px = Math.cos(a) * (r - 30);
        const py = Math.sin(a) * (r - 30);
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.stroke();
    }
    // 6 glowing power nodes around the hexagram vertices
    c.fillStyle = "rgba(255,255,255,0.96)";
    for (let i = 0; i < 6; i += 1) {
      const a = (i * Math.PI) / 3;
      c.beginPath();
      c.arc(Math.cos(a) * (r - 30), Math.sin(a) * (r - 30), 5.5, 0, Math.PI * 2);
      c.fill();
    }
  }],
  impact_cross: [256, 256, (c, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    c.translate(cx, cy);
    c.fillStyle = radial(c, 0, 0, w * 0.22, [[0, 1], [0.45, 0.75], [1, 0]]);
    c.fillRect(-cx, -cy, w, h);
    const spike = (ang: number, len: number, thick: number, alpha: number) => {
      c.save();
      c.rotate(ang);
      c.fillStyle = `rgba(255,255,255,${alpha})`;
      c.beginPath();
      c.moveTo(-len, 0);
      c.quadraticCurveTo(0, -thick, len, 0);
      c.quadraticCurveTo(0, thick, -len, 0);
      c.closePath();
      c.fill();
      c.restore();
    };
    spike(0.14, w * 0.49, 8.5, 1);
    spike(Math.PI / 2 + 0.14, w * 0.44, 7, 0.95);
    spike(Math.PI / 4 + 0.14, w * 0.31, 4.5, 0.8);
    spike(-Math.PI / 4 + 0.14, w * 0.31, 4.5, 0.8);
  }],
  shock_wave: [320, 320, (c, w) => {
    const r = w / 2;
    c.fillStyle = radial(c, r, r, r, [
      [0, 0],
      [0.6, 0],
      [0.7, 0.35],
      [0.76, 0.08],
      [0.88, 0.98],
      [0.95, 0.45],
      [1, 0],
    ]);
    c.fillRect(0, 0, w, w);
    c.translate(r, r);
    c.lineCap = "round";
    for (let i = 0; i < 24; i += 1) {
      const a = (i / 24) * Math.PI * 2;
      const major = i % 2 === 0;
      c.strokeStyle = `rgba(255,255,255,${major ? 0.92 : 0.48})`;
      c.lineWidth = major ? 3 : 1.5;
      c.beginPath();
      c.moveTo(Math.cos(a) * (r * (major ? 0.66 : 0.76)), Math.sin(a) * (r * (major ? 0.66 : 0.76)));
      c.lineTo(Math.cos(a) * (r * (major ? 0.96 : 0.91)), Math.sin(a) * (r * (major ? 0.96 : 0.91)));
      c.stroke();
    }
  }],
  screen_shard: [96, 96, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.5, "rgba(255,255,255,0.68)");
    g.addColorStop(1, "rgba(255,255,255,0.22)");
    c.fillStyle = g;
    c.strokeStyle = "rgba(255,255,255,0.98)";
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(w * 0.14, h * 0.08);
    c.lineTo(w * 0.92, h * 0.28);
    c.lineTo(w * 0.66, h * 0.94);
    c.lineTo(w * 0.08, h * 0.62);
    c.closePath();
    c.fill();
    c.stroke();
    // Specular facet split line
    c.beginPath();
    c.moveTo(w * 0.14, h * 0.08);
    c.lineTo(w * 0.66, h * 0.94);
    c.stroke();
  }],
};

export class BootScene extends Phaser.Scene {
  constructor() {
    super("boot");
  }

  preload() {
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    const mark = this.add.graphics();
    mark.lineStyle(1, 0x7af3f1, 0.4).strokePoints([
      { x: cx, y: cy - 129 }, { x: cx + 24, y: cy - 104 },
      { x: cx, y: cy - 79 }, { x: cx - 24, y: cy - 104 },
    ], true);
    mark.fillStyle(0x7af3f1, 0.9).fillTriangle(cx, cy - 117, cx + 10, cy - 104, cx, cy - 91);
    this.add.text(cx, cy - 65, "ELEMENT ARMOR", {
      fontFamily: FONT, fontStyle: "800", fontSize: "40px", color: "#e7f2f5",
    }).setOrigin(0.5, 0);
    this.add.rectangle(cx, cy + 20, 380, 3, 0x253440);
    const bar = this.add.rectangle(cx - 190, cy + 20, 0, 3, 0x7af3f1).setOrigin(0, 0.5);
    const label = this.add.text(cx, cy + 48, "Đang chuẩn bị giáp", {
      fontFamily: FONT, fontSize: "14px", color: "#9baebb",
    }).setOrigin(0.5);
    this.load.on("progress", (p: number) => {
      bar.width = 380 * p;
      label.setText(`Đang chuẩn bị giáp · ${Math.floor(p * 100)}%`);
    });

    this.load.image("lobby_hangar", "/assets/revamp/lobby_hangar.webp");
    this.load.image("forge_vista", "/assets/revamp/resonance-foundry.webp");
    this.load.image("forge_titan", "/assets/revamp/titan-hoa-loi.webp");
    this.load.image("echo_vista", ECHO_VISTA_URL);
    this.load.image("echo_warden", "/assets/revamp/echo-warden.webp");
    this.load.image("rift_lobby_art", "/assets/rift/temple.webp");
    this.load.image("dispatch_backdrop", "/assets/operations/dispatch.webp");
    this.load.image("frontier_vista", "/assets/expedition/frontier.webp");
    this.load.image("expedition_guardian", "/assets/expedition/guardian.webp");
    for (const art of CORE_ART) this.load.image(`core_card_${art}`, `/assets/cores/${art}.webp`);
    for (const boss of Object.values(OPERATION_BOSSES)) {
      this.load.image(boss.enemy.sprite, `/assets/operations/bosses/${boss.id}.webp`);
    }
    for (const skin of SIGNATURE_SKINS) {
      this.load.image(heroArtKey(skin.heroId, skin.id), `/assets/hero-skins/${skin.id}.webp`);
    }
    for (const type of Object.keys(ENEMIES) as EnemyType[]) {
      this.load.image(riftEnemyTexture(type), `/assets/rift/enemies/${type}.webp`);
    }
    for (const atlas of ATLAS_NAMES) {
      this.load.atlas(atlas, `/assets/atlases/${atlas}.webp`, `/assets/atlases/${atlas}.json`);
    }
    for (const id of STAGE_THEMES) {
      this.load.image(`bg_${id}_vista`, `/assets/backgrounds_hd/bg_${id}_vista.png`);
    }
  }

  create() {
    for (const [key, [w, h, draw]] of Object.entries(TEXTURES)) {
      if (this.textures.exists(key)) this.textures.remove(key);
      const tex = this.textures.createCanvas(key, w, h);
      if (!tex) continue;
      draw(tex.getContext(), w, h);
      tex.refresh();
    }
    buildSkinCrests(this);
    const link = new URLSearchParams(window.location.search);
    const { unlocks } = loadProgress();
    const hero = HEROES.find((entry) => entry.id === link.get("hero") && unlocks.includes(entry.id));
    const skin = SIGNATURE_SKINS.find((choice) => choice.id === link.get("skin")
      && unlocks.includes(choice.heroId) && playableHeroSkin(choice.heroId, choice.id) === choice.id);
    const bossTrial = link.get("mode") === "campaign-boss" ? parseCampaignBoss(link.get("boss")) : undefined;
    if (link.get("mode") === "training") {
      const heroId = skin?.heroId ?? hero?.id;
      const drill = link.get("drill");
      this.scene.start("training", {
        heroes: heroId ? [heroId] : undefined, trialSkin: skin?.id,
        dojoDrill: drill === "aerial" || drill === "movement" ? drill : undefined,
      });
    } else if (link.get("mode") === "echo") {
      this.scene.start("game", {
        mode: "echo", heroId: skin?.heroId ?? hero?.id, trialSkin: skin?.id,
        echoBossTrial: link.get("trial") === "boss", echoDifficulty: parseEchoDifficulty(link.get("difficulty")),
      });
    } else if (link.get("mode") === "forge") {
      this.scene.start("game", { mode: "forge", heroId: hero?.id });
    } else if (link.get("mode") === "campaign") {
      this.scene.start("game", { mode: "solo", heroId: hero?.id });
    } else if (bossTrial) {
      this.scene.start("game", {
        mode: "solo", heroId: skin?.heroId ?? hero?.id, trialSkin: skin?.id,
        campaignBossTrial: bossTrial, campaignBossDifficulty: parseCampaignBossDifficulty(link.get("difficulty")),
      });
    } else if (link.get("mode") === "campaign-boss") {
      this.scene.start("menu", { bossChallenge: { difficulty: parseCampaignBossDifficulty(link.get("difficulty")) }, heroId: skin?.heroId ?? hero?.id });
    } else if (link.get("mode") === "campaign-craft") {
      this.scene.start("menu", { equipmentPanel: "craft" });
    } else if (link.get("mode") === "dispatch") {
      this.scene.start("dispatch", {
        heroId: hero?.id,
        difficulty: parseOperationDifficulty(link.get("difficulty")),
        operationId: operationById(link.get("mission")).id,
      });
    } else if (link.get("mode") === "expedition") {
      this.scene.start("frontier", { heroId: hero?.id });
    } else {
      const panel = link.get("panel");
      this.scene.start("menu", { equipmentPanel: panel === "profile" ? "account" : panel === "craft" || panel === "sets" ? panel : undefined });
    }
  }
}
