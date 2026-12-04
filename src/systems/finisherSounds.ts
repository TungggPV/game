import type { AerialFinisher } from "./aerialFinishers";

type FinisherId = AerialFinisher["id"];

type Layer = {
  level: number;
  attack?: number;
  delay?: number;
  pan?: number;
  panTo?: number;
  wet?: boolean;
};

export type FinisherSynth = {
  tone: (from: number, to: number, seconds: number, layer: Layer & { wave?: OscillatorType; drive?: boolean }) => void;
  noise: (from: number, to: number, seconds: number, layer: Layer & { filter?: BiquadFilterType; q?: number }) => void;
};

export function finisherWindup(synth: FinisherSynth, id: FinisherId, length: number, dir: number) {
  const { tone, noise } = synth;
  switch (id) {
    case "silver-rail":
      noise(660, 4800, length * 0.92, { level: 0.34, attack: length * 0.57, pan: -0.60 * dir, panTo: 0.22 * dir, q: 1.5 });
      tone(270, 1270, length * 0.87, { level: 0.18, attack: length * 0.38, wave: "triangle", pan: -0.3 * dir, panTo: 0.2 * dir });
      tone(2030, 1310, 0.060, { level: 0.13, delay: length * 0.50, pan: 0.28 * dir, wet: true });
      break;
    case "silver-crescents":
      noise(2000, 5000, length * 0.76, { level: 0.21, attack: length * 0.24, pan: -0.73 * dir, panTo: 0, wet: true });
      tone(655, 989, length * 0.82, { level: 0.15, attack: length * 0.19, pan: -0.68 * dir, panTo: 0, wave: "triangle", wet: true });
      tone(919, 1320, length * 0.64, { level: 0.17, attack: length * 0.18, delay: length * 0.29, pan: 0.72 * dir, panTo: 0, wet: true });
      break;
    case "forge-meteor":
      noise(2700, 510, length * 0.95, { level: 0.51, attack: length * 0.71, pan: -0.58 * dir, panTo: 0, q: 1.9 });
      tone(422, 87, length * 0.92, { level: 0.25, attack: length * 0.35, wave: "triangle", drive: true, pan: -0.48 * dir, panTo: 0 });
      noise(820, 130, length * 0.53, { level: 0.30, delay: length * 0.40, attack: length * 0.34, filter: "lowpass" });
      break;
    case "forge-eruption":
      noise(880, 3700, length * 0.73, { level: 0.25, attack: length * 0.11, q: 2.4, pan: -0.7 * dir, wet: true });
      noise(1200, 4650, length * 0.67, { level: 0.28, attack: length * 0.14, delay: length * 0.28, q: 2.1, pan: 0.72 * dir, wet: true });
      tone(61, 123, length * 0.91, { level: 0.15, attack: length * 0.36, wave: "triangle" });
      break;
    case "blood-cross":
      noise(690, 2500, length * 0.62, { level: 0.29, attack: length * 0.26, pan: -0.75 * dir, panTo: 0.23 * dir, q: 1.75 });
      noise(3400, 860, length * 0.61, { level: 0.37, attack: length * 0.18, delay: length * 0.33, pan: 0.75 * dir, panTo: -0.24 * dir, q: 2.25 });
      tone(336, 209, length * 0.83, { level: 0.14, attack: length * 0.25, wave: "triangle", wet: true });
      break;
    case "blood-collapse":
      noise(4300, 410, length * 0.87, { level: 0.43, attack: length * 0.55, pan: -0.7 * dir, panTo: 0, q: 2.4 });
      noise(2000, 310, length * 0.81, { level: 0.27, attack: length * 0.46, pan: 0.65 * dir, panTo: 0, q: 2.1 });
      tone(183, 48, length * 0.87, { level: 0.29, attack: length * 0.38, wave: "triangle", drive: true });
      break;
  }
}

export function finisherContact(synth: FinisherSynth, id: FinisherId, slow: number, dir: number) {
  const { tone, noise } = synth;
  const body = (from: number, to: number, length: number, level: number, delay = 0, pan = 0) => {
    if (slow > 0) tone(from, to, length + slow * 0.52, { level, delay, pan, drive: true, attack: 0.003 });
  };
  const level = slow > 0 ? 1 : 0.46;
  switch (id) {
    case "silver-rail":
      body(155, 43, 0.10, 0.53);
      noise(6200, 1380, 0.124, { level: 0.46 * level, attack: 0.002, pan: -0.27 * dir, panTo: 0.70 * dir, q: 1.4 });
      tone(1770, 1540, 0.22 + slow * 0.58, { level: 0.19 * level, pan: 0.28 * dir, wet: true });
      tone(3180, 2590, 0.095, { level: 0.087 * level, delay: 0.006, pan: 0.55 * dir, wet: true });
      break;
    case "silver-crescents":
      body(113, 47, 0.13, 0.48);
      noise(3100, 1030, 0.15, { level: 0.30 * level, attack: 0.004, q: 1.3, wet: true });
      tone(786, 905, 0.24 + slow * 0.62, { level: 0.19 * level, pan: -0.56 * dir, panTo: 0, wet: true, wave: "triangle" });
      tone(1190, 1318, 0.19 + slow * 0.56, { level: 0.15 * level, delay: 0.034, pan: 0.59 * dir, panTo: 0, wet: true });
      break;
    case "forge-meteor":
      body(117, 32, 0.20, 0.74);
      noise(2850, 170, 0.23 + slow * 0.56, { level: 0.58 * level, attack: 0.003, filter: "lowpass", wet: true });
      tone(243, 68, 0.16 + slow * 0.22, { level: 0.22 * level, wave: "triangle", drive: true, attack: 0.004 });
      noise(1650, 520, 0.17, { level: 0.22 * level, delay: 0.082, pan: 0.27 * dir, panTo: -0.32 * dir, wet: true });
      break;
    case "forge-eruption":
      body(145, 48, 0.13, 0.54, 0, -0.43 * dir);
      noise(2350, 455, 0.18 + slow * 0.34, { level: 0.48 * level, attack: 0.004, pan: -0.72 * dir, wet: true });
      body(181, 53, 0.12, 0.49, 0.047, 0.43 * dir);
      noise(3160, 505, 0.17 + slow * 0.48, { level: 0.51 * level, attack: 0.004, delay: 0.047, pan: 0.72 * dir, wet: true });
      break;
    case "blood-cross":
      body(133, 40, 0.13, 0.47);
      noise(5420, 920, 0.13, { level: 0.42 * level, attack: 0.002, pan: -0.68 * dir, panTo: 0.6 * dir, q: 1.6 });
      noise(3600, 570, 0.18 + slow * 0.30, { level: 0.31 * level, attack: 0.003, delay: 0.039, pan: 0.65 * dir, panTo: -0.54 * dir, wet: true });
      tone(950, 477, 0.13 + slow * 0.32, { level: 0.16 * level, wave: "triangle", wet: true });
      break;
    case "blood-collapse":
      body(95, 30, 0.19, 0.69);
      noise(1780, 180, 0.16 + slow * 0.56, { level: 0.38 * level, attack: 0.002, filter: "lowpass", q: 1.5 });
      tone(396, 65, 0.25 + slow * 0.72, { level: 0.27 * level, attack: 0.009, wave: "triangle", drive: true, wet: true });
      noise(690, 270, 0.19 + slow * 0.45, { level: 0.20 * level, attack: 0.035, delay: 0.064, q: 1.8, wet: true });
      break;
  }
}
