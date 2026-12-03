import type Phaser from "phaser";
import { SIGNATURE_SKINS, type ArmorSkinId } from "../config/heroSkins";
import { hex } from "../config/constants";

export const skinCrestKey = (id: ArmorSkinId) => `skin_ultimate_${id}`;

type Brush = CanvasRenderingContext2D;
type Point = [number, number];

function shape(c: Brush, points: Point[], fill: string, edge?: string) {
  c.beginPath();
  c.moveTo(...points[0]);
  for (const point of points.slice(1)) c.lineTo(...point);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (edge) {
    c.lineWidth = 1.8;
    c.strokeStyle = edge;
    c.stroke();
  }
}

function moon(c: Brush) {
  c.fillStyle = "#a7cbff";
  c.beginPath();
  c.arc(57, 65, 35, -1.42, 1.92);
  c.bezierCurveTo(79, 91, 84, 49, 62, 30);
  c.fill();
  c.strokeStyle = "#e9f7ff";
  c.lineWidth = 2;
  c.stroke();
  c.save();
  c.translate(60, 63);
  c.rotate(-0.62);
  shape(c, [[0, -41], [5, -19], [3, 13], [9, 14], [9, 18], [2, 18], [2, 31], [-2, 31], [-2, 18], [-9, 18], [-9, 14], [-3, 13], [-5, -19]], "#eafaff", "#779afa");
  c.restore();
}

function forge(c: Brush) {
  shape(c, [[64, 20], [96, 38], [104, 74], [83, 100], [45, 100], [24, 74], [32, 38]], "#14242c", "#eabb7b");
  shape(c, [[64, 28], [86, 43], [94, 72], [76, 92], [52, 92], [34, 72], [42, 43]], "#112c36", "#57d7ca");
  c.fillStyle = "#84fff0";
  c.beginPath();
  c.moveTo(66, 36);
  c.bezierCurveTo(56, 54, 86, 62, 80, 76);
  c.bezierCurveTo(76, 95, 43, 84, 45, 67);
  c.bezierCurveTo(46, 62, 51, 61, 53, 52);
  c.bezierCurveTo(51, 71, 70, 63, 66, 36);
  c.fill();
}

function eclipse(c: Brush) {
  const plasma = c.createLinearGradient(20, 24, 104, 107);
  plasma.addColorStop(0, "#ffd5e2");
  plasma.addColorStop(0.48, "#ff426d");
  plasma.addColorStop(1, "#772451");
  c.fillStyle = plasma;
  c.beginPath();
  c.arc(63, 65, 36, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "#211121";
  c.beginPath();
  c.arc(55, 56, 32, 0, Math.PI * 2);
  c.fill();
  shape(c, [[23, 95], [52, 65], [80, 47], [108, 35], [99, 50], [64, 68]], "#ff9bb2", "#ffd3df");
}

export function buildSkinCrests(scene: Phaser.Scene) {
  for (const skin of SIGNATURE_SKINS) {
    const texture = scene.textures.createCanvas(skinCrestKey(skin.id), 128, 128);
    if (!texture) continue;
    const c = texture.getContext();
    const field = c.createRadialGradient(64, 58, 2, 64, 64, 65);
    field.addColorStop(0, hex(skin.dark));
    field.addColorStop(1, "#080b16");
    c.fillStyle = field;
    c.fillRect(0, 0, 128, 128);
    c.strokeStyle = hex(skin.color);
    c.lineWidth = 2;
    for (const [x, y, dx, dy] of [[7, 7, 1, 1], [121, 7, -1, 1], [7, 121, 1, -1], [121, 121, -1, -1]]) {
      c.beginPath();
      c.moveTo(x + dx * 16, y);
      c.lineTo(x, y);
      c.lineTo(x, y + dy * 16);
      c.stroke();
    }
    if (skin.id === "moonsteel") moon(c);
    else if (skin.id === "tideforge") forge(c);
    else eclipse(c);
    texture.refresh();
  }
}
